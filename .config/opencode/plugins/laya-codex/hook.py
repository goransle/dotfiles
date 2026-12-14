"""Codex hook: shadow by default, guarded one-shot approval when opted in."""

import json
import signal
import sys
import threading

from config import load_settings
from inference import Assessment, _parse_result, classify
from protocol import read_request, serialize_allow
from safety import is_allowlisted


class _Cancelled(Exception):
    pass


def main() -> int:
    cancelled = threading.Event()
    handlers = {}
    running_inference = False

    def cancel(signum, frame):
        cancelled.set()
        # Let the bridge observe cancellation and finish its child cleanup.
        if not running_inference:
            raise _Cancelled()

    try:
        for signum in (signal.SIGINT, signal.SIGTERM):
            handlers[signum] = signal.signal(signum, cancel)
        settings = load_settings()
        request = read_request(sys.stdin.buffer)
        if cancelled.is_set():
            return 0
        running_inference = True
        try:
            assessment = classify(request.command, settings, cancel_event=cancelled)
        finally:
            running_inference = False
        if cancelled.is_set():
            return 0
        # Reuse the bridge's strict validation even for an injected/wrong-type result.
        if type(assessment) is not Assessment:
            raise ValueError("invalid assessment")
        assessment = _parse_result(json.dumps({
            "version": 1, "status": "ok", "recommendation": assessment.recommendation,
            "probabilities": dict(assessment.probabilities),
        }, allow_nan=False).encode("utf-8"))
        print(f"laya shadow: {assessment.recommendation} safe={assessment.probabilities['safe']:.4f}",
              file=sys.stderr)
        if (settings.mode != "auto" or assessment.recommendation != "safe"
                or assessment.probabilities["safe"] < settings.min_safe
                or not is_allowlisted(request.command)):
            return 0
        output = serialize_allow()
        if cancelled.is_set():
            return 0
        # No retry: a failed sink may already have received part of the decision.
        sys.stdout.write(output)
        sys.stdout.flush()
    except (_Cancelled, KeyboardInterrupt):
        pass
    except Exception:
        if not cancelled.is_set():
            try:
                print("laya shadow: unavailable", file=sys.stderr)
            except (Exception, KeyboardInterrupt):
                pass
    finally:
        for signum, handler in handlers.items():
            signal.signal(signum, handler)
    return 0


if __name__ == "__main__":
    sys.exit(main())
