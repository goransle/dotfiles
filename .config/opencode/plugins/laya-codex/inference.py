"""Bounded subprocess boundary for the provenance-checked Laya classifier."""

from collections.abc import Mapping
from dataclasses import dataclass
import json
import math
import os
from pathlib import Path
import selectors
import signal
import subprocess
import threading
import time
from types import MappingProxyType
from typing import Literal

from config import Settings
from protocol import MAX_COMMAND_CHARS


_SCRIPT = Path(__file__).resolve().parent.parent / "laya-approval" / "infer.py"
_LABELS = ("safe", "unsafe", "uncertain")
_MAX_STDOUT = 16 * 1024
_MAX_STDERR = 4 * 1024


class InferenceError(Exception):
    """Classifier failure with a fixed, privacy-safe reason code."""

    def __init__(self, code: str):
        self.code = code
        super().__init__(code)


@dataclass(frozen=True)
class Assessment:
    recommendation: Literal["safe", "unsafe", "uncertain"]
    probabilities: Mapping[str, float]

    def __post_init__(self):
        object.__setattr__(self, "probabilities", MappingProxyType(dict(self.probabilities)))


def _unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise InferenceError("output_invalid")
        result[key] = value
    return result


def _reject_constant(value):
    raise InferenceError("output_invalid")


def _parse_result(raw: bytes) -> Assessment:
    try:
        result = json.loads(raw.decode("utf-8", errors="strict"),
                            object_pairs_hook=_unique_object,
                            parse_constant=_reject_constant)
    except (ValueError, UnicodeError, RecursionError):
        raise InferenceError("output_invalid") from None
    if (not isinstance(result, dict)
            or set(result) != {"version", "status", "recommendation", "probabilities"}
            or type(result["version"]) is not int or result["version"] != 1
            or result["status"] != "ok"
            or not isinstance(result["recommendation"], str)
            or result["recommendation"] not in _LABELS):
        raise InferenceError("output_invalid")
    probabilities = result["probabilities"]
    if not isinstance(probabilities, dict) or set(probabilities) != set(_LABELS):
        raise InferenceError("output_invalid")
    if not all(type(p) in (int, float) and 0 <= p <= 1 and math.isfinite(p)
               for p in probabilities.values()):
        raise InferenceError("output_invalid")
    if (abs(sum(probabilities.values()) - 1) > 0.000151
            or probabilities[result["recommendation"]] != max(probabilities.values())):
        raise InferenceError("output_invalid")
    return Assessment(result["recommendation"], {k: float(v) for k, v in probabilities.items()})


def _check_deadline(deadline: float, cancel_event: threading.Event | None):
    if cancel_event is not None and cancel_event.is_set():
        raise InferenceError("cancelled")
    if time.monotonic() >= deadline:
        raise InferenceError("timeout")


def _run(argv: list[str], payload: bytes, deadline: float,
         cancel_event: threading.Event | None) -> bytes:
    """Drain both pipes without accumulating unlimited output or blocking IO."""
    child = None
    stdout = bytearray()
    stderr = bytearray()
    try:
        _check_deadline(deadline, cancel_event)
        child = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                 stderr=subprocess.PIPE, shell=False, start_new_session=True)
        with selectors.DefaultSelector() as selector:
            for stream, event, name in ((child.stdin, selectors.EVENT_WRITE, "stdin"),
                                        (child.stdout, selectors.EVENT_READ, "stdout"),
                                        (child.stderr, selectors.EVENT_READ, "stderr")):
                os.set_blocking(stream.fileno(), False)
                selector.register(stream, event, name)
            written = 0
            while selector.get_map() or child.poll() is None:
                _check_deadline(deadline, cancel_event)
                for key, _ in selector.select(min(0.02, max(0, deadline - time.monotonic()))):
                    stream = key.fileobj
                    if key.data == "stdin":
                        try:
                            written += os.write(stream.fileno(), payload[written:])
                        except BrokenPipeError:
                            raise InferenceError("child_failed") from None
                        except BlockingIOError:
                            continue
                        if written == len(payload):
                            selector.unregister(stream)
                            stream.close()
                        continue
                    try:
                        chunk = os.read(stream.fileno(), 4096)
                    except BlockingIOError:
                        continue
                    if not chunk:
                        selector.unregister(stream)
                        stream.close()
                    elif key.data == "stdout":
                        if len(stdout) + len(chunk) > _MAX_STDOUT:
                            raise InferenceError("output_too_large")
                        stdout.extend(chunk)
                    else:
                        stderr.extend(chunk[:max(0, _MAX_STDERR - len(stderr))])
            _check_deadline(deadline, cancel_event)
            if child.returncode != 0:
                raise InferenceError("child_failed")
        return bytes(stdout)
    except (OSError, ValueError, subprocess.SubprocessError):
        raise InferenceError("process_failed") from None
    finally:
        if child is not None:
            # Kill the entire isolated group, even if the parent exited first.
            try:
                os.killpg(child.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            except OSError:
                raise InferenceError("cleanup_failed") from None
            finally:
                for stream in (child.stdin, child.stdout, child.stderr):
                    if stream is not None:
                        stream.close()
                try:
                    child.wait(timeout=1)
                except (OSError, subprocess.TimeoutExpired):
                    raise InferenceError("cleanup_failed") from None


def classify(command: str, settings: Settings,
             cancel_event: threading.Event | None = None) -> Assessment:
    """Classify command text as data, never as an executable command."""
    if (not isinstance(command, str) or not 0 < len(command) <= MAX_COMMAND_CHARS
            or not command.isascii() or any(ord(c) < 32 or ord(c) == 127 for c in command)):
        raise InferenceError("input_invalid")
    if type(settings.timeout_seconds) is not int or not 1 <= settings.timeout_seconds <= 30:
        raise InferenceError("timeout_invalid")
    deadline = time.monotonic() + settings.timeout_seconds
    _check_deadline(deadline, cancel_event)
    if not settings.python.is_absolute() or not settings.model_dir.is_absolute():
        raise InferenceError("settings_invalid")
    payload = json.dumps({"version": 1, "command": command,
                          "model_dir": str(settings.model_dir)},
                         ensure_ascii=True, allow_nan=False).encode("utf-8")
    if len(payload) > 4096:
        raise InferenceError("input_too_large")
    raw = _run([str(settings.python), str(_SCRIPT)], payload, deadline, cancel_event)
    assessment = _parse_result(raw)
    _check_deadline(deadline, cancel_event)
    return assessment
