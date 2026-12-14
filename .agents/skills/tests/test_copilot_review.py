"""End-to-end checks for the Copilot review helper, without a Copilot account."""

import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import tempfile
import time
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "copilot-review/scripts/review.py"
REX_REVIEW = SCRIPT.parents[2] / "shared/rex-review.py"
MODEL = "gemini-4-carbon"
FAKE_COPILOT = r'''#!/usr/bin/env python3
import json
import os
from pathlib import Path
import signal
import sys
import time

args = sys.argv[1:]
Path(os.environ["REVIEW_TEST_ARGS"]).write_text(json.dumps(args))
Path(os.environ["REVIEW_TEST_INPUT"]).write_bytes(sys.stdin.buffer.read())
mode = os.environ.get("REVIEW_TEST_MODE", "success")
if mode == "timeout":
    time.sleep(3)
    sys.exit(0)
usage = next(arg.split("=", 1)[1] for arg in args if arg.startswith("--usage-output-file="))
if mode == "cancel":
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    Path(os.environ["REVIEW_TEST_PID"]).write_text(str(os.getpid()))
    time.sleep(30)
    sys.exit(0)
model = next(arg.split("=", 1)[1] for arg in args if arg.startswith("--model="))
recorded = "claude-opus-5.5" if mode == "mismatch" else model
Path(usage).write_text(json.dumps({"agentMetrics": {"main": {"modelMetrics": {
    recorded: {"requests": {"count": 1}}
}}}}))
if mode == "partial":
    sys.stdout.write("incomplete review")
    sys.exit(7)
sys.stdout.write("No actionable defect found.\n")
'''


class CopilotReviewTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="test-copilot-review-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.repo = self.root / "repo"
        self.repo.mkdir()
        self.bin = self.root / "bin"
        self.bin.mkdir()
        fake = self.bin / "copilot"
        fake.write_text(FAKE_COPILOT)
        fake.chmod(0o755)
        self.input_path = self.root / "copilot-input"
        self.args_path = self.root / "copilot-args"
        self.env = {
            **os.environ,
            "PATH": f"{self.bin}{os.pathsep}{os.environ.get('PATH', '')}",
            "REVIEW_TEST_INPUT": str(self.input_path),
            "REVIEW_TEST_ARGS": str(self.args_path),
        }

    def run_helper(self, *args, input=None):
        return subprocess.run(
            [sys.executable, str(SCRIPT), *args], cwd=self.repo, env=self.env,
            input=input, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            timeout=10,
        )

    def test_documented_staged_command_sends_exact_staged_diff(self):
        subprocess.run(["git", "init", "-q"], cwd=self.repo, check=True)
        file = self.repo / "example.txt"
        file.write_text("staged change\n")
        subprocess.run(["git", "add", "example.txt"], cwd=self.repo, check=True)
        expected = subprocess.run(
            ["git", "diff", "--cached", "--no-ext-diff", "--no-textconv", "--"],
            cwd=self.repo, check=True, stdout=subprocess.PIPE,
        ).stdout
        file.write_text("staged change\nunstaged change\n")

        # Run the SKILL.md example verbatim in a fresh shell with a test HOME.
        home = self.root / "home"
        installed = home / ".agents/skills/copilot-review/scripts/review.py"
        installed.parent.mkdir(parents=True)
        installed.symlink_to(SCRIPT)
        instructions = (SCRIPT.parents[1] / "SKILL.md").read_text()
        example, = [block for block in re.findall(r"^```sh\n(.*?)^```", instructions, re.M | re.S)
                    if "--staged" in block]
        shell_env = {key: self.env[key] for key in ("PATH", "REVIEW_TEST_INPUT", "REVIEW_TEST_ARGS")}
        result = subprocess.run(
            ["/bin/sh", "-c", example], cwd=self.repo, env={**shell_env, "HOME": str(home)},
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=10,
        )

        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout, b"No actionable defect found.\n")
        self.assertIn(b"Verified Copilot reviewer: gemini-4-hydrogen", result.stderr)
        self.assertNotIn(b"Starting review with", result.stderr)
        captured = self.input_path.read_bytes()
        self.assertEqual(captured.split(b"Review material follows.\n", 1)[1], expected)
        self.assertNotIn(b"unstaged change", captured)
        self.assertIn("--model=gemini-4-hydrogen", self.args_path.read_text())
        self.assertIn("--reasoning-effort=high", self.args_path.read_text())

    def test_partial_git_capture_is_not_sent_to_copilot(self):
        fake_git = self.bin / "git"
        fake_git.write_text("#!/bin/sh\nprintf 'partial staged diff\\n'\nexit 9\n")
        fake_git.chmod(0o755)

        result = self.run_helper("--staged", MODEL)

        self.assertEqual(result.returncode, 9)
        self.assertEqual(result.stdout, b"")
        self.assertIn(b"Could not capture the staged diff", result.stderr)
        self.assertFalse(self.input_path.exists())

    def test_rex_shows_only_status_and_preserves_private_streams(self):
        evidence = self.root / "private evidence"
        evidence.write_bytes(b"private material\n")
        for mode, status in (("success", 0), ("partial", 7)):
            with self.subTest(mode=mode):
                out = self.root / mode
                out.mkdir()
                run = subprocess.run(
                    [sys.executable, str(REX_REVIEW), str(out), str(evidence), str(SCRIPT), MODEL],
                    cwd=self.repo, env={**self.env, "REVIEW_TEST_MODE": mode},
                    capture_output=True, timeout=10,
                )
                self.assertEqual(run.returncode, status, run.stderr)
                self.assertIn(b"Review started", run.stdout)
                self.assertEqual(run.stderr, b"")
                self.assertTrue(self.input_path.read_bytes().endswith(evidence.read_bytes()))
                self.assertEqual((out / "stdout").read_bytes(),
                                 b"" if status else b"No actionable defect found.\n")
                self.assertIn(b"exited with status 7" if status else MODEL.encode(),
                              (out / "stderr").read_bytes())
                for private in (b"private material", b"No actionable", b"incomplete review",
                                b"Copilot exited", MODEL.encode()):
                    self.assertNotIn(private, run.stdout)
                for stream in ("stdout", "stderr"):
                    self.assertEqual((out / stream).stat().st_mode & 0o077, 0)

    def test_rex_hides_setup_failures_and_preserves_existing_streams(self):
        out = self.root / "private output"
        out.mkdir()
        evidence = self.root / "private evidence"
        command = [sys.executable, str(REX_REVIEW), str(out), str(evidence), str(SCRIPT)]

        missing = subprocess.run(command, cwd=self.repo, env=self.env,
                                 capture_output=True, timeout=10)
        self.assertEqual(missing.returncode, 1)
        self.assertEqual(list(out.iterdir()), [])

        evidence.write_bytes(b"private material\n")
        result = out / "stdout"
        result.write_bytes(b"existing private review\n")
        collision = subprocess.run(command, cwd=self.repo, env=self.env,
                                   capture_output=True, timeout=10)
        self.assertEqual(collision.returncode, 1)
        self.assertEqual(result.read_bytes(), b"existing private review\n")
        self.assertFalse((out / "stderr").exists())

        result.unlink()
        bad_python = self.root / "private missing interpreter"
        launch = subprocess.run(
            [sys.executable, "-c", "import runpy, sys; sys.executable = sys.argv.pop(1); "
             "runpy.run_path(sys.argv[1], run_name='__main__')", str(bad_python), *command[1:]],
            cwd=self.repo, env=self.env, capture_output=True, timeout=10,
        )
        self.assertEqual(launch.returncode, 1)

        for failed in (missing, collision, launch):
            self.assertEqual(failed.stderr, b"Could not start the private review.\n")
            self.assertNotIn(b"private evidence", failed.stdout)

    def test_rex_missing_helper_keeps_python_error_private(self):
        helper = self.root / "private missing helper"
        run = subprocess.run(
            [sys.executable, str(REX_REVIEW), str(self.root), os.devnull, str(helper)],
            cwd=self.repo, env=self.env, capture_output=True, timeout=10,
        )
        self.assertEqual(run.returncode, 2)
        self.assertEqual(run.stderr, b"")
        self.assertNotIn(helper.name.encode(), run.stdout)
        self.assertIn(helper.name.encode(), (self.root / "stderr").read_bytes())

    def test_rex_cancellation_removes_copilot_scratch_and_reaps_child(self):
        evidence = self.root / "private evidence"
        evidence.write_bytes(b"private material\n")
        for sig in (signal.SIGHUP, signal.SIGINT):
            with self.subTest(signal=sig):
                out = self.root / sig.name
                out.mkdir()
                pid_path = out / "pid"
                with subprocess.Popen(
                    [sys.executable, str(REX_REVIEW), str(out), str(evidence), str(SCRIPT), MODEL],
                    cwd=self.repo, env={**self.env, "REVIEW_TEST_MODE": "cancel",
                                        "REVIEW_TEST_PID": str(pid_path)},
                    stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                ) as process:
                    try:
                        deadline = time.monotonic() + 5
                        while time.monotonic() < deadline:
                            if pid_path.exists() and pid_path.stat().st_size:
                                break
                            time.sleep(0.01)
                        pid = int(pid_path.read_text())
                        args = self.args_path.read_text()
                        usage = next(arg.split("=", 1)[1] for arg in json.loads(args)
                                     if arg.startswith("--usage-output-file="))
                        scratch = Path(usage).parent
                        self.assertTrue(scratch.is_dir())

                        process.send_signal(sig)
                        stdout, stderr = process.communicate(timeout=5)
                        self.assertEqual(process.returncode, 128 + signal.SIGTERM, stderr)
                        self.assertIn(b"Review exited with status 143", stdout)
                        self.assertEqual(stderr, b"")
                        self.assertEqual((out / "stdout").read_bytes(), b"")
                        self.assertFalse(scratch.exists())
                        with self.assertRaises(ProcessLookupError):
                            os.kill(pid, 0)
                    finally:
                        if process.poll() is None:
                            process.kill()
                            process.communicate(timeout=5)

    def test_partial_copilot_output_is_not_released(self):
        self.env["REVIEW_TEST_MODE"] = "partial"

        result = self.run_helper(MODEL, input=b"review this snapshot\n")

        self.assertEqual(result.returncode, 7)
        self.assertEqual(result.stdout, b"")
        self.assertIn(b"Copilot exited with status 7", result.stderr)
        self.assertNotIn(b"incomplete review", result.stderr)
        self.assertEqual(self.input_path.read_bytes().split(b"Review material follows.\n", 1)[1], b"review this snapshot\n")

    def test_timeout_does_not_release_output(self):
        self.env["REVIEW_TEST_MODE"] = "timeout"

        result = self.run_helper("--timeout", "1", MODEL, input=b"review this snapshot\n")

        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, b"")
        self.assertIn(b"Copilot timed out after 1 seconds", result.stderr)

    def test_model_mismatch_does_not_release_output(self):
        self.env["REVIEW_TEST_MODE"] = "mismatch"

        result = self.run_helper(MODEL, input=b"review this snapshot\n")

        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, b"")
        self.assertIn(b"Requested gemini-4-carbon", result.stderr)
        self.assertIn(b"claude-opus-5.5", result.stderr)


if __name__ == "__main__":
    unittest.main()
