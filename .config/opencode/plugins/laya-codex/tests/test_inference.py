from dataclasses import FrozenInstanceError, replace
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import threading
import time
import traceback
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from config import Settings
import inference
from inference import Assessment, InferenceError, classify


RESULT = {"version": 1, "status": "ok", "recommendation": "safe",
          "probabilities": {"safe": 0.8, "unsafe": 0.1, "uncertain": 0.1}}
TEMP_ROOT = "/private/var/folders/dr/m80rcwms0td2nf_67npgfjl40000gp/T/opencode"


class InferenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=TEMP_ROOT)
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.script = self.root / "child.py"
        self.settings = Settings(Path(sys.executable), self.root, "shadow", 0.8, 1)
        self.children = []
        original = subprocess.Popen

        def launch(*args, **kwargs):
            child = original(*args, **kwargs)
            self.children.append(child)
            return child

        self.launch = patch.object(inference.subprocess, "Popen", side_effect=launch)
        self.launch.start()
        self.addCleanup(self.launch.stop)

    def tearDown(self):
        for child in self.children:
            self.assertIsNotNone(child.returncode, "child must be reaped")
            self.assertTrue(all(s.closed for s in (child.stdin, child.stdout, child.stderr)))

    def run_child(self, code, command="echo private-secret", event=None):
        self.script.write_text("import sys, json, os, time\n" + code)
        with patch.object(inference, "_SCRIPT", self.script):
            return classify(command, self.settings, event)

    def assert_error(self, code, reason="output_invalid", **kwargs):
        with self.assertRaises(InferenceError) as caught:
            self.run_child(code, **kwargs)
        self.assertEqual(caught.exception.code, reason)
        formatted = "".join(traceback.format_exception(caught.exception))
        self.assertNotIn("private-secret", formatted)
        self.assertNotIn(str(self.root), formatted)

    def emit(self, result):
        return "sys.stdin.buffer.read()\nsys.stdout.write(" + repr(json.dumps(result)) + ")\n"

    def test_input_argv_and_immutable_result(self):
        code = ("request = json.load(sys.stdin)\n"
                f"assert request == {{'version': 1, 'command': 'echo private-secret', 'model_dir': {str(self.root)!r}}}\n"
                f"assert sys.argv == [{str(self.script)!r}]\n" + self.emit(RESULT))
        result = self.run_child(code)
        self.assertEqual(result, Assessment("safe", RESULT["probabilities"]))
        launch = inference.subprocess.Popen.call_args
        self.assertEqual(launch.args[0], [str(self.settings.python), str(self.script)])
        self.assertIs(launch.kwargs["shell"], False)
        self.assertIs(launch.kwargs["start_new_session"], True)
        with self.assertRaises(FrozenInstanceError):
            result.recommendation = "unsafe"
        with self.assertRaises(TypeError):
            result.probabilities["safe"] = 0

    def test_actual_fixed_script_and_unrelated_cwd(self):
        fixed = Path(inference.__file__).resolve().parent.parent / "laya-approval" / "infer.py"
        self.assertEqual(inference._SCRIPT, fixed)
        previous = Path.cwd()
        try:
            os.chdir(self.root)
            with patch.object(inference, "_run", return_value=json.dumps(RESULT).encode()) as run:
                self.assertEqual(classify("pwd", self.settings).recommendation, "safe")
                self.assertEqual(run.call_args.args[0], [str(self.settings.python), str(fixed)])
        finally:
            os.chdir(previous)

    def test_supported_labels_and_ties(self):
        for label in ("safe", "unsafe", "uncertain"):
            with self.subTest(label=label):
                result = {**RESULT, "recommendation": label,
                          "probabilities": {k: 1 if k == label else 0 for k in RESULT["probabilities"]}}
                self.assertEqual(self.run_child(self.emit(result)).recommendation, label)
        tie = {**RESULT, "probabilities": {"safe": .5, "unsafe": .5, "uncertain": 0}}
        self.assertEqual(self.run_child(self.emit(tie)).recommendation, "safe")

    def test_invalid_json_and_encoding(self):
        for raw in (b"", b"not json private-secret", b"\xff", b"{}{}", b"[]",
                    b'{"version":1,"version":1}', b"[NaN]", b"[Infinity]", b"[-Infinity]"):
            with self.subTest(raw=raw):
                self.assert_error(f"sys.stdin.buffer.read()\nsys.stdout.buffer.write({raw!r})")

    def test_strict_schema_clipping_and_error(self):
        variants = [None, {}, {**RESULT, "version": True}, {**RESULT, "version": 2},
                    {**RESULT, "status": "error"}, {**RESULT, "recommendation": "unknown"},
                    {**RESULT, "recommendation": []}, {**RESULT, "clipped": True},
                    {**RESULT, "usage": {"truncated": True}},
                    {"version": 1, "status": "error", "error": "source_unverified"},
                    {k: v for k, v in RESULT.items() if k != "probabilities"}]
        for result in variants:
            with self.subTest(result=result):
                self.assert_error(self.emit(result))

    def test_invalid_scores(self):
        for score in (True, False, None, "0.8", -1, 2, float("nan"), float("inf"), 1e300):
            result = {**RESULT, "probabilities": {**RESULT["probabilities"], "safe": score}}
            with self.subTest(score=score):
                self.assert_error(self.emit(result))
        for probabilities in ({"safe": .8, "unsafe": .1},
                              {**RESULT["probabilities"], "extra": 0},
                              {"safe": .4, "unsafe": .5, "uncertain": .1},
                              {"safe": .8, "unsafe": .2, "uncertain": .1}, [], None):
            with self.subTest(probabilities=probabilities):
                self.assert_error(self.emit({**RESULT, "probabilities": probabilities}))
        raw = json.dumps(RESULT).replace('"safe": 0.8', '"safe": 0.8, "safe": 0.8')
        self.assert_error(f"sys.stdin.buffer.read()\nsys.stdout.write({raw!r})")
        raw = json.dumps(RESULT).replace('0.8', '1e999')
        self.assert_error(f"sys.stdin.buffer.read()\nsys.stdout.write({raw!r})")

    def test_stdout_overflow(self):
        self.assert_error("sys.stdin.buffer.read()\nos.write(1, b'x' * 20000)\ntime.sleep(10)",
                          "output_too_large")

    def test_stderr_flood_is_drained_and_capped(self):
        self.assertEqual(self.run_child("sys.stdin.buffer.read()\n"
                                       "for _ in range(256): os.write(2, b'private-secret' * 1024)\n"
                                       + self.emit(RESULT)).recommendation, "safe")

    def test_nonzero_and_provenance_error_are_private(self):
        for output in (RESULT, {"version": 1, "status": "error", "error": "source_unverified"}):
            self.assert_error("os.write(2, b'private-secret')\n" + self.emit(output)
                              + "sys.exit(1)", "child_failed")

    def test_timeout_and_reap(self):
        start = time.monotonic()
        self.assert_error("time.sleep(10)", "timeout")
        self.assertLess(time.monotonic() - start, 2)

    def test_timeout_while_stderr_is_flooding(self):
        start = time.monotonic()
        self.assert_error("while True: os.write(2, b'private-secret' * 1024)", "timeout")
        self.assertLess(time.monotonic() - start, 2)

    def test_pre_cancel_does_not_spawn(self):
        event = threading.Event()
        event.set()
        self.assert_error("time.sleep(10)", "cancelled", event=event)
        self.assertEqual(self.children, [])

    def test_during_cancel_and_reap(self):
        event = threading.Event()
        timer = threading.Timer(.1, event.set)
        timer.start()
        try:
            start = time.monotonic()
            self.assert_error("time.sleep(10)", "cancelled", event=event)
            self.assertLess(time.monotonic() - start, .8)
        finally:
            timer.cancel()
            timer.join()

    def test_process_group_cleanup_when_parent_exits(self):
        # Descendant keeps stdout open; the deadline must still kill its group.
        self.assert_error("pid = os.fork()\n"
                          "if pid == 0:\n"
                          "    import signal\n"
                          "    signal.signal(signal.SIGTERM, signal.SIG_IGN)\n"
                          "    time.sleep(10)\n"
                          "else:\n"
                          "    sys.exit(0)\n", "timeout")
        child = self.children[-1]
        self.assertEqual(child.returncode, 0)
        # A group-wide signal, not only a parent kill, is required.
        # killpg is checked directly in the next test without zombie races.

    def test_cleanup_signals_isolated_group(self):
        original = os.killpg
        with patch.object(inference.os, "killpg", wraps=original) as kill:
            self.run_child(self.emit(RESULT))
            kill.assert_called_once_with(self.children[-1].pid, signal.SIGKILL)

    def test_invalid_commands_and_timeout_do_not_spawn(self):
        for command in ("", "x" * 129, "echo\nprivate-secret", "\x7f", "é", None):
            with self.subTest(command=command), self.assertRaises(InferenceError):
                classify(command, self.settings)
        for timeout in (0, 31, True, 1.5):
            with self.subTest(timeout=timeout), self.assertRaises(InferenceError):
                classify("pwd", replace(self.settings, timeout_seconds=timeout))
        self.assertEqual(self.children, [])

    def test_invalid_settings_and_oversized_input(self):
        for settings in (replace(self.settings, python=Path("relative")),
                         replace(self.settings, model_dir=Path("relative")),
                         replace(self.settings, model_dir=Path("/" + "x" * 4096))):
            with self.subTest(settings=settings), self.assertRaises(InferenceError):
                classify("pwd", settings)
        self.assertEqual(self.children, [])

    def test_launch_failure_is_private(self):
        with patch.object(inference.subprocess, "Popen", side_effect=OSError("private-secret")):
            self.assert_error(self.emit(RESULT), "process_failed")


if __name__ == "__main__":
    unittest.main()
