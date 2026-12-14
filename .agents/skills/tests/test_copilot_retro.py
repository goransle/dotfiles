"""Checks for the Copilot retro helper without a Copilot account."""

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "copilot-retro/scripts/retro.py"
FAKE_COPILOT = r'''#!/usr/bin/env python3
import json
import os
from pathlib import Path
import sys
import time

args = sys.argv[1:]
Path(os.environ["RETRO_TEST_ARGS"]).write_text(json.dumps(args))
Path(os.environ["RETRO_TEST_INPUT"]).write_bytes(sys.stdin.buffer.read())
mode = os.environ.get("RETRO_TEST_MODE", "success")
if mode == "timeout":
    time.sleep(3)
    sys.exit(0)
if mode == "failure":
    print("partial output")
    sys.exit(7)
usage = next(arg.split("=", 1)[1] for arg in args if arg.startswith("--usage-output-file="))
model = next(arg.split("=", 1)[1] for arg in args if arg.startswith("--model="))
recorded = "other-model" if mode == "mismatch" else ("chosen-model" if model == "auto" else model)
Path(usage).write_text(json.dumps({"agentMetrics": {"main": {"modelMetrics": {
    recorded: {"requests": {"count": 1}}
}}}}))
if mode != "empty":
    print("E1: Retrospective finding.")
'''


class CopilotRetroTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="test-copilot-retro-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        bin_dir = self.root / "bin"
        bin_dir.mkdir()
        fake = bin_dir / "copilot"
        fake.write_text(FAKE_COPILOT)
        fake.chmod(0o755)
        self.input_path = self.root / "input"
        self.args_path = self.root / "args"
        self.env = {
            **os.environ,
            "PATH": f"{bin_dir}{os.pathsep}{os.environ.get('PATH', '')}",
            "RETRO_TEST_INPUT": str(self.input_path),
            "RETRO_TEST_ARGS": str(self.args_path),
        }

    def run_helper(self, *args, brief=b"E1: A check failed once.\n"):
        return subprocess.run(
            [sys.executable, str(SCRIPT), *args], input=brief, env=self.env,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=10,
        )

    def test_default_model_is_hydrogen(self):
        result = self.run_helper()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("--model=gemini-4-hydrogen", json.loads(self.args_path.read_text()))
        self.assertIn("--reasoning-effort=high", json.loads(self.args_path.read_text()))

    def test_auto_sends_brief_and_reports_actual_model(self):
        result = self.run_helper("--model", "auto")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout, b"E1: Retrospective finding.\n")
        self.assertIn(b"Copilot model(s): chosen-model", result.stderr)
        self.assertTrue(self.input_path.read_bytes().endswith(b"E1: A check failed once.\n"))
        args = json.loads(self.args_path.read_text())
        self.assertIn("--model=auto", args)
        self.assertIn("--deny-tool=read", args)
        self.assertIn("--sync-session=off", args)

    def test_specified_model_must_match(self):
        self.env["RETRO_TEST_MODE"] = "mismatch"
        result = self.run_helper("--model", "requested-model")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, b"")
        self.assertIn(b"recorded main models: ['other-model']", result.stderr)

    def test_rejects_empty_brief_before_launch(self):
        result = self.run_helper(brief=b" \n")
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse(self.input_path.exists())

    def test_failures_do_not_release_partial_output(self):
        for mode in ("failure", "empty", "timeout"):
            with self.subTest(mode=mode):
                self.env["RETRO_TEST_MODE"] = mode
                result = self.run_helper("--timeout", "1")
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(result.stdout, b"")


if __name__ == "__main__":
    unittest.main()
