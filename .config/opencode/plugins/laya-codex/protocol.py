"""Bounded parsing of Codex PermissionRequest/Bash stdin snapshots."""

from dataclasses import dataclass
import json
import math
from typing import BinaryIO


MAX_REQUEST_BYTES = 16 * 1024
# Match the existing laya-approval inference boundary without importing it.
MAX_COMMAND_CHARS = 128


class RequestError(ValueError):
    """Invalid or unsupported snapshot; messages never include input data."""


@dataclass(frozen=True)
class Request:
    command: str


def _unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise RequestError("duplicate JSON key")
        result[key] = value
    return result


def _reject_constant(value):
    raise RequestError("nonfinite JSON number")


def _finite_float(value):
    number = float(value)
    if not math.isfinite(number):
        raise RequestError("nonfinite JSON number")
    return number


def parse_request(raw: bytes) -> Request:
    """Parse a bounded UTF-8 JSON snapshot, retaining only its command."""
    if len(raw) > MAX_REQUEST_BYTES:
        raise RequestError("request too large")
    try:
        snapshot = json.loads(
            raw.decode("utf-8", errors="strict"),
            object_pairs_hook=_unique_object,
            parse_constant=_reject_constant,
            parse_float=_finite_float,
        )
    except RequestError:
        raise
    except (ValueError, UnicodeError, RecursionError):
        raise RequestError("invalid JSON snapshot") from None
    if not isinstance(snapshot, dict):
        raise RequestError("snapshot must be an object")
    if snapshot.get("hook_event_name") != "PermissionRequest":
        raise RequestError("unsupported hook event")
    if snapshot.get("tool_name") != "Bash":
        raise RequestError("unsupported tool")
    tool_input = snapshot.get("tool_input")
    if not isinstance(tool_input, dict):
        raise RequestError("tool input must be an object")
    command = tool_input.get("command")
    if not isinstance(command, str) or not 0 < len(command) <= MAX_COMMAND_CHARS:
        raise RequestError("invalid command")
    if not command.isascii() or any(ord(char) < 32 or ord(char) == 127 for char in command):
        raise RequestError("command must be printable ASCII")
    return Request(command=command)


def read_request(stream: BinaryIO) -> Request:
    """Read at most the size limit plus one byte, including on short reads."""
    raw = bytearray()
    try:
        while len(raw) <= MAX_REQUEST_BYTES:
            chunk = stream.read(MAX_REQUEST_BYTES + 1 - len(raw))
            if not chunk:
                break
            raw.extend(chunk)
    except OSError:
        raise RequestError("request read failed") from None
    return parse_request(bytes(raw))


def serialize_allow() -> str:
    """Serialize a one-shot decision for the current PermissionRequest only."""
    return json.dumps({"hookSpecificOutput": {
        "hookEventName": "PermissionRequest", "decision": {"behavior": "allow"}
    }}, separators=(",", ":")) + "\n"
