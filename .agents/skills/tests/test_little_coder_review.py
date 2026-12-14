"""End-to-end checks for the local reviewer, using only a loopback HTTP fixture."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest


REVIEW = Path(__file__).resolve().parents[1] / "little-coder-review/scripts/review.py"
REX_REVIEW = REVIEW.parents[2] / "shared/rex-review.py"
MODEL = "fixture-model"


class FixtureServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, mode="success", served_model=MODEL):
        super().__init__(("127.0.0.1", 0), FixtureHandler)
        self.mode = mode
        self.served_model = served_model
        self.requests = []
        self.request_started = threading.Event()
        self.release = threading.Event()
        self.thread = threading.Thread(target=self.serve_forever, daemon=True)

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *_):
        self.release.set()
        self.shutdown()
        self.server_close()
        self.thread.join(timeout=5)

    @property
    def base_url(self):
        return f"http://127.0.0.1:{self.server_port}/v1"


class FixtureHandler(BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        self.server.requests.append((self.path, {key.lower(): value for key, value in self.headers.items()}, json.loads(body)))
        self.server.request_started.set()
        if self.server.mode == "unavailable":
            self.send_error(503, "fixture unavailable")
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        if self.server.mode == "hold":
            self.server.release.wait(timeout=15)
        deltas = [({"content": "fixture "}, None), ({"content": "finding"}, "stop")]
        if self.server.mode == "thinking":
            deltas.insert(0, ({"reasoning_content": "private reasoning"}, None))
        if self.server.mode in ("length", "empty-length"):
            field = "content" if self.server.mode == "length" else "reasoning_content"
            deltas = [({field: "private partial output"}, None), ({}, "length")]
        for delta, finish in deltas:
            chunk = {
                "id": "fixture-response",
                "object": "chat.completion.chunk",
                "model": self.server.served_model,
                "choices": [{"index": 0, "delta": delta, "finish_reason": finish}],
            }
            if finish:
                chunk["usage"] = {"prompt_tokens": 30, "completion_tokens": 17, "total_tokens": 47}
            self.wfile.write(f"data: {json.dumps(chunk)}\n\n".encode())
            self.wfile.flush()
        self.wfile.write(b"data: [DONE]\n\n")
        self.wfile.flush()

    def log_message(self, *_):
        pass


@unittest.skipUnless(shutil.which("little-coder"), "little-coder executable is missing")
class ReviewIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.evidence = Path(self.temp.name) / "evidence.txt"
        self.evidence.write_text("diff --git a/example.py b/example.py\n+bug\n")

    def command(self, server, *extra):
        return [sys.executable, str(REVIEW), "--base-url", server.base_url,
                "--model", MODEL, *extra, str(self.evidence)]

    def environment(self):
        # Override any real credentials; the fixture is the only reachable endpoint.
        return {**os.environ, "LITTLE_CODER_REVIEW_API_KEY": "fixture-secret"}

    def test_streamed_answer_and_local_auth(self):
        with FixtureServer(mode="hold") as server:
            scratch_root = Path(self.temp.name) / "scratch"
            scratch_root.mkdir()
            env = {**self.environment(), "TMPDIR": str(scratch_root)}
            process = subprocess.Popen(self.command(server, "--progress"), env=env,
                                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
            try:
                self.assertTrue(server.request_started.wait(10), "review never reached fixture")
                scratch = list(scratch_root.glob("little-coder-review-*"))
                self.assertEqual(len(scratch), 1)
                self.assertFalse((scratch[0] / "events.jsonl").exists(),
                                 "review should consume the CLI stream without an event file")
                server.release.set()
                stdout, stderr = process.communicate(timeout=10)
            finally:
                server.release.set()
                if process.poll() is None:
                    process.kill()
                    process.communicate(timeout=5)
            self.assertEqual(process.returncode, 0, stderr)
            self.assertEqual(stdout.strip(), "fixture finding")
            self.assertIn(f"Starting review with {MODEL} at", stderr)
            self.assertIn(f"Local reviewer: {MODEL}", stderr)
            self.assertEqual(len(server.requests), 1)
            path, headers, body = server.requests[0]
            self.assertEqual(path, "/v1/chat/completions")
            self.assertEqual(headers["authorization"], "Bearer fixture-secret")
            self.assertEqual(body["model"], MODEL)
            self.assertTrue(body["stream"])
            self.assertNotIn("chat_template_kwargs", body)

    def test_incomplete_and_transient_failures_make_one_request(self):
        for mode in ("empty-length", "length", "unavailable"):
            with self.subTest(mode=mode), FixtureServer(mode=mode) as server:
                result = subprocess.run(self.command(server, "--timeout", "10"),
                                        env=self.environment(), capture_output=True, text=True, timeout=15)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(result.stdout, "")
                self.assertEqual(len(server.requests), 1, result.stderr)
                if mode.endswith("length"):
                    self.assertIn("incomplete: length", result.stderr)
                self.assertNotIn("private partial output", result.stderr)

    def test_rex_progress_is_separate_from_model_content(self):
        for mode in ("on", "off"):
            with self.subTest(mode=mode), FixtureServer(mode="thinking" if mode == "on" else "success") as server:
                out = Path(self.temp.name) / mode
                out.mkdir()
                command = [sys.executable, str(REX_REVIEW), str(out), os.devnull,
                           *self.command(server, "--thinking", mode)[1:]]
                result = subprocess.run(command, env=self.environment(), capture_output=True,
                                        text=True, timeout=15)
                self.assertEqual(result.returncode, 0, (out / "stderr").read_text())
                self.assertEqual(len(server.requests), 1)
                body = server.requests[0][2]
                self.assertIs(body["chat_template_kwargs"]["enable_thinking"], mode == "on")
                self.assertEqual((out / "stdout").read_text().strip(), "fixture finding")
                self.assertIn(f"Local reviewer: {MODEL}", (out / "stderr").read_text())
                self.assertEqual(result.stderr, "")
                self.assertIn("Writing answer", result.stdout)
                self.assertIn("Generated 17 tokens", result.stdout)
                self.assertEqual("Reasoning" in result.stdout, mode == "on")
                for private in ("fixture", "finding", "private reasoning", str(out), "example.py"):
                    self.assertNotIn(private, result.stdout)

    def test_server_model_mismatch_withholds_answer(self):
        with FixtureServer(served_model="other-model") as server:
            result = subprocess.run(self.command(server), env=self.environment(),
                                    capture_output=True, text=True, timeout=20)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(result.stdout, "")
            self.assertIn(f"Requested {MODEL}, but the server reported other-model", result.stderr)
            self.assertEqual(len(server.requests), 1)


class ReviewCleanupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.evidence = root / "evidence.txt"
        self.evidence.write_text("some review material")
        self.pid_file = root / "child.pid"
        executable = root / "little-coder"
        executable.write_text(
            f"#!{sys.executable}\n"
            "import os, pathlib, time\n"
            "pathlib.Path(os.environ['FAKE_PID_FILE']).write_text(str(os.getpid()))\n"
            "print('{\"type\":\"message_start\"}', flush=True)\n"
            "while True: time.sleep(1)\n"
        )
        executable.chmod(0o755)
        self.env = {**os.environ, "PATH": f"{root}{os.pathsep}{os.environ.get('PATH', '')}",
                    "FAKE_PID_FILE": str(self.pid_file)}
        self.command = [sys.executable, str(REVIEW), "--base-url", "http://127.0.0.1:1/v1",
                        "--model", MODEL]

    def wait_for_pid(self):
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            if self.pid_file.exists():
                return int(self.pid_file.read_text())
            time.sleep(0.01)
        self.fail("fake little-coder did not start")

    def assert_child_gone(self, pid):
        deadline = time.monotonic() + 2
        while time.monotonic() < deadline:
            try:
                os.kill(pid, 0)
            except ProcessLookupError:
                return
            time.sleep(0.01)
        self.fail(f"child {pid} survived helper exit")

    def test_timeout_kills_child(self):
        result = subprocess.run([*self.command, "--progress", "--timeout", "1", str(self.evidence)],
                                env=self.env, capture_output=True, text=True, timeout=5)
        self.assertIn("Local review timed out after 1 seconds", result.stderr)
        self.assertIn("Waiting for model, last activity", result.stderr)
        self.assertEqual(result.stdout, "")
        self.assert_child_gone(self.wait_for_pid())

    def test_blocked_followup_turn_stops_the_cli_without_releasing_output(self):
        executable = self.evidence.parent / "little-coder"
        executable.write_text(
            f"#!{sys.executable}\n"
            "import os, pathlib, time\n"
            "assert os.environ['LITTLE_CODER_MAX_TURNS'] == '1'\n"
            "pathlib.Path(os.environ['FAKE_PID_FILE']).write_text(str(os.getpid()))\n"
            "print('{\"type\":\"turn_start\"}')\n"
            "print('{\"type\":\"turn_start\"}', flush=True)\n"
            "time.sleep(10)\n"
        )
        result = subprocess.run([*self.command, "--progress", str(self.evidence)], env=self.env,
                                capture_output=True, text=True, timeout=5)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, "")
        self.assertIn("turn limit reached", result.stderr)
        self.assert_child_gone(self.wait_for_pid())

    def test_sigterm_kills_child(self):
        self.assertEqual(self.check_cancellation(self.command, signal.SIGTERM), "")

    def test_rex_hangup_kills_child(self):
        command = [sys.executable, str(REX_REVIEW), self.temp.name, os.devnull, *self.command[1:]]
        self.assertIn("Review started", self.check_cancellation(command, signal.SIGHUP))

    def check_cancellation(self, command, sig):
        process = subprocess.Popen([*command, "--timeout", "30", str(self.evidence)],
                                   env=self.env, stdout=subprocess.PIPE,
                                   stderr=subprocess.PIPE, text=True)
        try:
            pid = self.wait_for_pid()
            process.send_signal(sig)
            stdout, stderr = process.communicate(timeout=5)
            self.assertEqual(process.returncode, 128 + signal.SIGTERM, stderr)
            self.assert_child_gone(pid)
            return stdout
        finally:
            if process.poll() is None:
                process.kill()
                process.communicate(timeout=5)


if __name__ == "__main__":
    unittest.main()
