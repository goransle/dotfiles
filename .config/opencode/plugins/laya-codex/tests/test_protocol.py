import dataclasses
import importlib.util
import io
import json
from pathlib import Path
import sys
import unittest


SPEC = importlib.util.spec_from_file_location(
    "codex_protocol", Path(__file__).resolve().parents[1] / "protocol.py"
)
protocol = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = protocol
SPEC.loader.exec_module(protocol)


FIXTURE = {
    "session_id": "session-1",
    "cwd": "/work/repo",
    "hook_event_name": "PermissionRequest",
    "turn_id": "turn-1",
    "tool_name": "Bash",
    "tool_input": {"command": "git status", "description": None},
}


def encoded(snapshot):
    return json.dumps(snapshot).encode("utf-8")


class ProtocolTests(unittest.TestCase):
    def test_allow_is_exactly_one_current_request_record(self):
        output = protocol.serialize_allow()
        self.assertEqual(output, '{"hookSpecificOutput":{"hookEventName":"PermissionRequest",'
                         '"decision":{"behavior":"allow"}}}\n')
        self.assertEqual(len(output.splitlines()), 1)
        self.assertEqual(json.loads(output), {"hookSpecificOutput": {
            "hookEventName": "PermissionRequest", "decision": {"behavior": "allow"}}})

    def test_documented_fixture_and_frozen_request(self):
        request = protocol.read_request(io.BytesIO(encoded(FIXTURE)))
        self.assertEqual(request, protocol.Request("git status"))
        with self.assertRaises(dataclasses.FrozenInstanceError):
            request.command = "different"

    def test_optional_metadata_and_description_are_not_authority(self):
        snapshot = {key: FIXTURE[key] for key in (
            "hook_event_name", "tool_name", "tool_input"
        )}
        snapshot["metadata"] = [None, {"arbitrary": True}]
        snapshot["tool_input"] = {
            "command": "git status", "description": {"command": "ignored"}
        }
        self.assertEqual(protocol.parse_request(encoded(snapshot)).command, "git status")

    def test_invalid_json_and_nonobjects(self):
        for raw in (b"", b"{", b"[]", b"null", b"true", b"1", b'"text"',
                    b"{} {}", b"\xff", b"\xef\xbb\xbf{}",
                    b'{"unused":"\xff"}', b"[" * 1500 + b"]" * 1500):
            with self.subTest(raw=raw[:20]), self.assertRaises(protocol.RequestError):
                protocol.parse_request(raw)

    def test_duplicate_keys_rejected_at_every_depth(self):
        for raw in (
            b'{"tool_name":"Bash","tool_name":"Bash"}',
            b'{"tool_input":{"command":"a","command":"b"}}',
            b'{"unused":[{"key":1,"key":2}]}',
            b'{"key":1,"\\u006bey":2}',
        ):
            with self.subTest(raw=raw), self.assertRaises(protocol.RequestError):
                protocol.parse_request(raw)

    def test_nonfinite_numbers_rejected_even_in_metadata(self):
        for value in ("NaN", "Infinity", "-Infinity", "1e999", "-1e999"):
            raw = encoded(FIXTURE)[:-1] + b',"unused":' + value.encode() + b"}"
            with self.subTest(value=value), self.assertRaises(protocol.RequestError):
                protocol.parse_request(raw)

    def test_required_event_and_tool(self):
        for key, values in (
            ("hook_event_name", (None, "PreToolUse", "permissionrequest", [], 1)),
            ("tool_name", (None, "bash", "Read", {}, True)),
        ):
            for value in values:
                snapshot = dict(FIXTURE, **{key: value})
                with self.subTest(key=key, value=value), self.assertRaises(protocol.RequestError):
                    protocol.parse_request(encoded(snapshot))
            snapshot = dict(FIXTURE)
            del snapshot[key]
            with self.assertRaises(protocol.RequestError):
                protocol.parse_request(encoded(snapshot))

    def test_required_tool_input_object_and_command(self):
        for value in (None, [], "command", 1, {}, {"command": None},
                      {"command": True}, {"command": 1}, {"command": []},
                      {"command": ""}):
            with self.subTest(value=value), self.assertRaises(protocol.RequestError):
                protocol.parse_request(encoded(dict(FIXTURE, tool_input=value)))
        snapshot = dict(FIXTURE)
        del snapshot["tool_input"]
        with self.assertRaises(protocol.RequestError):
            protocol.parse_request(encoded(snapshot))

    def test_command_bound_and_ascii(self):
        for command in ("a", "x" * 128, " ~!$;&|`'\\\""):
            snapshot = dict(FIXTURE, tool_input={"command": command})
            self.assertEqual(protocol.parse_request(encoded(snapshot)).command, command)
        for command in ("x" * 129, "x" * 4096, "caf\u00e9", "\ud800"):
            with self.subTest(command=command[:10]), self.assertRaises(protocol.RequestError):
                protocol.parse_request(encoded(dict(FIXTURE, tool_input={"command": command})))

    def test_all_ascii_controls_rejected(self):
        for code in (*range(32), 127):
            command = "git" + chr(code) + "status"
            with self.subTest(code=code), self.assertRaises(protocol.RequestError):
                protocol.parse_request(encoded(dict(FIXTURE, tool_input={"command": command})))

    def test_request_size_boundary(self):
        raw = encoded(FIXTURE)
        at_limit = raw + b" " * (protocol.MAX_REQUEST_BYTES - len(raw))
        self.assertEqual(protocol.read_request(io.BytesIO(at_limit)).command, "git status")
        with self.assertRaises(protocol.RequestError):
            protocol.parse_request(at_limit + b" ")

    def test_stream_overflow_stops_without_another_read(self):
        class OverflowStream:
            def __init__(self):
                self.calls = []

            def read(self, size):
                self.calls.append(size)
                if len(self.calls) > 1:
                    raise AssertionError("read after overflow")
                return b"x" * size

        stream = OverflowStream()
        with self.assertRaises(protocol.RequestError):
            protocol.read_request(stream)
        self.assertEqual(stream.calls, [16385])

    def test_short_reads_remain_bounded(self):
        class ShortStream(io.BytesIO):
            def __init__(self, raw):
                super().__init__(raw)
                self.calls = []

            def read(self, size):
                self.calls.append(size)
                return super().read(min(size, 7))

        stream = ShortStream(encoded(FIXTURE))
        self.assertEqual(protocol.read_request(stream).command, "git status")
        self.assertEqual(stream.calls[0], 16385)
        self.assertTrue(all(0 < size <= 16385 for size in stream.calls))
        overflow = ShortStream(b"x" * 20000)
        with self.assertRaises(protocol.RequestError):
            protocol.read_request(overflow)
        self.assertEqual(overflow.tell(), 16385)

    def test_privacy_safe_parse_and_read_errors(self):
        secret = "PRIVATE-COMMAND"
        with self.assertRaises(protocol.RequestError) as result:
            protocol.parse_request(encoded(dict(FIXTURE, tool_name=secret)))
        self.assertNotIn(secret, str(result.exception))

        class FailedStream:
            def read(self, size):
                raise OSError(secret)

        with self.assertRaises(protocol.RequestError) as result:
            protocol.read_request(FailedStream())
        self.assertNotIn(secret, str(result.exception))
        self.assertTrue(result.exception.__suppress_context__)


if __name__ == "__main__":
    unittest.main()
