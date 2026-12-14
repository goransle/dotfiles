import contextlib
import io
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hook
from config import ConfigurationError
from inference import Assessment, InferenceError


ADAPTER = Path(hook.__file__).resolve().parent
TEMP_ROOT = "/private/var/folders/dr/m80rcwms0td2nf_67npgfjl40000gp/T/opencode"


def request(command="echo private-secret"):
    return json.dumps({"hook_event_name": "PermissionRequest", "tool_name": "Bash",
                       "tool_input": {"command": command}}).encode()


def assessment(label):
    return Assessment(label, {key: 1.0 if key == label else 0.0
                              for key in ("safe", "unsafe", "uncertain")})


class HookTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=TEMP_ROOT)
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.env = {**os.environ, "LAYA_PYTHON": sys.executable,
                    "LAYA_MODEL_DIR": str(self.root), "LAYA_MODE": "shadow",
                    "LAYA_MIN_SAFE": "0.8", "LAYA_TIMEOUT_SECONDS": "2",
                    "PYTHONDONTWRITEBYTECODE": "1"}

    def invoke(self, raw=None, result=None, error=None, env=None, side_effect=None,
               approved=False, sink=None):
        stdout, stderr = sink if sink is not None else io.StringIO(), io.StringIO()
        stdin = io.TextIOWrapper(io.BytesIO(request() if raw is None else raw))
        originals = {sig: signal.getsignal(sig) for sig in (signal.SIGINT, signal.SIGTERM)}
        with patch.dict(os.environ, self.env if env is None else env, clear=True), \
                patch.object(sys, "stdin", stdin), \
                contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr), \
                 patch.object(hook, "classify", return_value=assessment("safe") if result is None else result,
                             side_effect=side_effect or error) as classify:
            self.assertEqual(hook.main(), 0)
        self.assertEqual(stdout.getvalue(), hook.serialize_allow() if approved else "")
        for sig, handler in originals.items():
            self.assertIs(signal.getsignal(sig), handler)
        return stderr.getvalue(), classify

    def launcher(self, code):
        path = self.root / "launcher.py"
        path.write_text(f"import sys\nsys.path.insert(0, {str(ADAPTER)!r})\n"
                        "import hook, inference, signal, os\nfrom pathlib import Path\n"
                        + code + "\nsys.exit(hook.main())\n")
        return path

    def test_labels_and_nonallowlisted_auto_remain_quiet(self):
        for mode in ("shadow", "auto"):
            for label in ("safe", "unsafe", "uncertain"):
                with self.subTest(mode=mode, label=label):
                    stderr, classify = self.invoke(result=assessment(label),
                                                  env={**self.env, "LAYA_MODE": mode})
                    self.assertEqual(stderr, f"laya shadow: {label} safe={1 if label == 'safe' else 0:.4f}\n")
                    self.assertEqual(classify.call_args.args[0], "echo private-secret")
                    self.assertFalse(classify.call_args.kwargs["cancel_event"].is_set())

    def test_auto_threshold_and_shadow_default(self):
        for mode in (None, "shadow", "auto"):
            for score in (.79, .8, .81, 1):
                env = {**self.env, "LAYA_MODE": mode}
                if mode is None:
                    del env["LAYA_MODE"]
                result = Assessment("safe", {"safe": score, "unsafe": 1 - score, "uncertain": 0})
                with self.subTest(mode=mode, score=score):
                    stderr, _ = self.invoke(raw=request("git status"), result=result, env=env,
                                            approved=mode == "auto" and score >= .8)
                    self.assertEqual(stderr, f"laya shadow: safe safe={score:.4f}\n")
        self.invoke(raw=request("pwd"), env={**self.env, "LAYA_MODE": "auto", "LAYA_MIN_SAFE": "1"},
                    approved=True)
        self.assertEqual(list(self.root.iterdir()), [])

    def test_auto_requires_valid_safe_assessment(self):
        invalid = [assessment("unsafe"), assessment("uncertain"), object(),
                   {"recommendation": "safe", "probabilities": {"safe": 1}},
                   Assessment("private-secret", {"safe": 1, "unsafe": 0, "uncertain": 0}),
                   Assessment("safe", {}),
                   Assessment("safe", {"safe": 1}),
                   Assessment("safe", {"safe": .8, "unsafe": .8, "uncertain": 0}),
                   Assessment("safe", {"safe": .6, "unsafe": .2, "uncertain": .2, "extra": 0})]
        for score in (float("nan"), float("inf"), -float("inf"), True, False, -1, 1.01,
                      "1", None):
            invalid.append(Assessment("safe", {"safe": score, "unsafe": 0, "uncertain": 0}))
        for result in invalid:
            with self.subTest(result=result):
                stderr, _ = self.invoke(raw=request("git status"), result=result,
                                        env={**self.env, "LAYA_MODE": "auto"})
                self.assertNotIn("private-secret", stderr)

    def test_auto_allowlist_rejections(self):
        for command in ("echo safe", "git status; pwd", "git status && pwd", "$(pwd)",
                        "/bin/ls", "git diff --output=file", "ls --unknown", "git  status"):
            with self.subTest(command=command):
                self.invoke(raw=request(command), env={**self.env, "LAYA_MODE": "auto"})
        for command in ("git log -0", "head -0001 file"):
            with self.subTest(command=command):
                self.invoke(raw=request(command), env={**self.env, "LAYA_MODE": "auto"},
                            approved=True)

    def test_auto_input_config_and_inference_failures(self):
        auto = {**self.env, "LAYA_MODE": "auto"}
        for raw in (b"", b"{}", b"private-secret", request("git status").replace(b"Bash", b"Read"),
                    request("git status").replace(b"PermissionRequest", b"PreToolUse")):
            stderr, classify = self.invoke(raw=raw, env=auto)
            classify.assert_not_called()
            self.assertEqual(stderr, "laya shadow: unavailable\n")
        for override in ({"LAYA_MIN_SAFE": "nan"}, {"LAYA_MODE": "AUTO"},
                         {"LAYA_MODEL_DIR": "/private-secret/missing"}):
            stderr, classify = self.invoke(raw=request("git status"), env={**auto, **override})
            classify.assert_not_called()
            self.assertEqual(stderr, "laya shadow: unavailable\n")
        for error in (InferenceError("private-secret"), OSError("private-secret")):
            stderr, _ = self.invoke(raw=request("git status"), env=auto, error=error)
            self.assertEqual(stderr, "laya shadow: unavailable\n")

    def test_auto_cancellation_after_inference_and_before_output(self):
        for sig in (signal.SIGINT, signal.SIGTERM):
            for boundary in ("is_allowlisted", "serialize_allow"):
                original = getattr(hook, boundary)
                def cancel(*args):
                    os.kill(os.getpid(), sig)
                    return original(*args)
                with self.subTest(sig=sig, boundary=boundary), \
                        patch.object(hook, boundary, side_effect=cancel):
                    self.invoke(raw=request("git status"), env={**self.env, "LAYA_MODE": "auto"})

    def test_auto_final_cancellation_event_check(self):
        event = None
        def classify(command, settings, cancel_event):
            nonlocal event
            event = cancel_event
            return assessment("safe")
        serialize = hook.serialize_allow
        def cancel():
            event.set()
            return serialize()
        with patch.object(hook, "serialize_allow", side_effect=cancel):
            self.invoke(raw=request("git status"), env={**self.env, "LAYA_MODE": "auto"},
                        side_effect=classify)

    def test_failed_output_is_private_and_not_retried(self):
        class FailedSink(io.StringIO):
            def __init__(self, fail_on):
                super().__init__()
                self.fail_on = fail_on
                self.writes = 0
                self.flushes = 0

            def write(self, value):
                self.writes += 1
                if self.fail_on == "write":
                    raise BrokenPipeError("private-secret")
                return super().write(value)

            def flush(self):
                self.flushes += 1
                raise BrokenPipeError("private-secret")

        for fail_on in ("write", "flush"):
            sink = FailedSink(fail_on)
            with self.subTest(fail_on=fail_on):
                stderr, _ = self.invoke(raw=request("git status"), env={**self.env, "LAYA_MODE": "auto"},
                                        sink=sink, approved=fail_on == "flush")
                self.assertEqual(sink.writes, 1)
                self.assertEqual(sink.flushes, int(fail_on == "flush"))
                self.assertEqual(stderr, "laya shadow: safe safe=1.0000\nlaya shadow: unavailable\n")

    def test_unsupported_and_malformed_never_classify(self):
        for raw in (b"", b"private-secret", b"{}", request().replace(b"Bash", b"Read"),
                    request().replace(b"PermissionRequest", b"PreToolUse")):
            with self.subTest(raw=raw):
                stderr, classify = self.invoke(raw=raw)
                classify.assert_not_called()
                self.assertEqual(stderr, "laya shadow: unavailable\n")

    def test_invalid_config_never_classifies_or_logs_paths(self):
        stderr, classify = self.invoke(env={**self.env, "LAYA_MODEL_DIR": "/private-secret/missing"})
        classify.assert_not_called()
        self.assertEqual(stderr, "laya shadow: unavailable\n")

    def test_failures_are_private_and_restore_handlers(self):
        for error in (InferenceError("private-secret"), RuntimeError(str(self.root)),
                      KeyboardInterrupt()):
            with self.subTest(error=type(error).__name__):
                stderr, _ = self.invoke(error=error)
                self.assertEqual(stderr, "" if isinstance(error, KeyboardInterrupt)
                                 else "laya shadow: unavailable\n")
        with patch.object(hook, "load_settings", side_effect=ConfigurationError("private-secret")):
            stderr, classify = self.invoke()
            classify.assert_not_called()
            self.assertEqual(stderr, "laya shadow: unavailable\n")

    def test_signals_cancel_event_suppress_late_result_and_restore(self):
        for sig in (signal.SIGINT, signal.SIGTERM):
            def cancel(command, settings, cancel_event):
                os.kill(os.getpid(), sig)
                self.assertTrue(cancel_event.is_set())
                return assessment("safe")
            with self.subTest(sig=sig):
                stderr, _ = self.invoke(raw=request("git status"), side_effect=cancel,
                                        env={**self.env, "LAYA_MODE": "auto"})
                self.assertEqual(stderr, "")

    def test_signal_during_request_restores_handlers(self):
        for sig in (signal.SIGINT, signal.SIGTERM):
            with self.subTest(sig=sig), patch.object(hook, "read_request",
                                                    side_effect=lambda stream: os.kill(os.getpid(), sig)):
                stderr, classify = self.invoke(raw=request("git status"),
                                                env={**self.env, "LAYA_MODE": "auto"})
                self.assertEqual(stderr, "")
                classify.assert_not_called()

    def test_real_entrypoint_fallback_from_unrelated_cwd(self):
        for env, raw in ((self.env, b"private-secret"),
                         ({k: v for k, v in self.env.items() if not k.startswith("LAYA_")}, request())):
            with self.subTest(raw=raw):
                child = subprocess.run([sys.executable, str(ADAPTER / "hook.py")], input=raw,
                                       capture_output=True, cwd=self.root, env=env, timeout=5)
                self.assertEqual(child.returncode, 0)
                self.assertEqual(child.stdout, b"")
                self.assertEqual(child.stderr, b"laya shadow: unavailable\n")

    def test_subprocess_labels_auto_and_injection_are_data_only(self):
        marker = self.root / "executed"
        command = f"touch {marker}; $(echo injected)"
        self.assertLessEqual(len(command), 128)
        for label in ("safe", "unsafe", "uncertain"):
            launcher = self.launcher(
                "def fake(command, settings, cancel_event=None):\n"
                f"    assert command == {command!r}\n"
                f"    return inference.Assessment({label!r}, "
                f"{{'safe': {1 if label == 'safe' else 0}, 'unsafe': {1 if label == 'unsafe' else 0}, "
                f"'uncertain': {1 if label == 'uncertain' else 0}}})\n"
                "hook.classify = fake")
            child = subprocess.run([sys.executable, str(launcher)], input=request(command),
                                   capture_output=True, cwd=self.root,
                                   env={**self.env, "LAYA_MODE": "auto"}, timeout=5)
            self.assertEqual(child.returncode, 0)
            self.assertEqual(child.stdout, b"")
            self.assertEqual(child.stderr.decode(),
                             f"laya shadow: {label} safe={1 if label == 'safe' else 0:.4f}\n")
            self.assertFalse(marker.exists())

    def test_subprocess_auto_emits_one_record_without_state_or_execution(self):
        launcher = self.launcher(
            "def fake(command, settings, cancel_event=None):\n"
            "    assert command == 'git status'\n"
            "    return inference.Assessment('safe', {'safe': .8, 'unsafe': .2, 'uncertain': 0})\n"
            "hook.classify = fake")
        before = set(self.root.iterdir())
        child = subprocess.run([sys.executable, str(launcher)], input=request("git status"),
                               capture_output=True, cwd=self.root,
                               env={**self.env, "LAYA_MODE": "auto"}, timeout=5)
        self.assertEqual(child.returncode, 0)
        self.assertEqual(child.stdout.decode(), hook.serialize_allow())
        self.assertEqual(len(child.stdout.splitlines()), 1)
        self.assertEqual(child.stderr, b"laya shadow: safe safe=0.8000\n")
        self.assertEqual(set(self.root.iterdir()), before)

    def test_subprocess_signals_reap_bridge_child(self):
        for sig in (signal.SIGINT, signal.SIGTERM):
            with self.subTest(sig=sig):
                child_script = self.root / "child.py"
                ready = self.root / "ready"
                ready.unlink(missing_ok=True)
                child_script.write_text("import sys, time\nsys.stdin.buffer.read()\ntime.sleep(30)\n")
                launcher = self.launcher(
                    f"inference._SCRIPT = Path({str(child_script)!r})\n"
                    "original = inference.subprocess.Popen\n"
                    "def launch(*args, **kwargs):\n"
                    "    child = original(*args, **kwargs)\n"
                    f"    Path({str(ready)!r}).write_text(str(child.pid))\n"
                    "    return child\n"
                    "inference.subprocess.Popen = launch")
                child = subprocess.Popen([sys.executable, str(launcher)], stdin=subprocess.PIPE,
                                         stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                         cwd=self.root, env=self.env)
                try:
                    child.stdin.write(request())
                    child.stdin.close()
                    child.stdin = None
                    deadline = time.monotonic() + 3
                    while not ready.exists() and time.monotonic() < deadline:
                        time.sleep(.01)
                    self.assertTrue(ready.exists(), "bridge child must start")
                    pid = int(ready.read_text())
                    child.send_signal(sig)
                    stdout, stderr = child.communicate(timeout=3)
                    self.assertEqual(child.returncode, 0)
                    self.assertEqual((stdout, stderr), (b"", b""))
                    with self.assertRaises(ProcessLookupError):
                        os.kill(pid, 0)
                finally:
                    if child.poll() is None:
                        child.kill()
                        child.communicate()


if __name__ == "__main__":
    unittest.main()
