"""Show review timing in Rex while keeping both helper streams private."""

import os
from pathlib import Path
import signal
import subprocess
import sys
import time


def main():
    directory, source, helper, *args = sys.argv[1:]
    output = Path(directory)
    os.umask(0o077)
    review = None
    cancelled = False

    def cancel(*_):
        nonlocal cancelled
        cancelled = True
        if review is not None and review.returncode is None:
            try:
                os.killpg(review.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass

    for sig in (signal.SIGHUP, signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, cancel)
    with (
        open(source, "rb") as evidence,
        (output / "stdout").open("xb") as result,
        (output / "stderr").open("xb") as diagnostics,
        os.fdopen(os.dup(sys.stdout.fileno()), "w") as progress,
    ):
        start = time.monotonic()
        print(time.strftime("Review started at %H:%M:%S %Z"), flush=True)
        # Only the helper can emit progress. Its CLI children inherit private streams.
        fd = progress.fileno()
        with subprocess.Popen(
            [sys.executable, helper, *args], stdin=evidence,
            stdout=result, stderr=diagnostics, start_new_session=True,
            pass_fds=(fd,), env={**os.environ, "REX_REVIEW_PROGRESS_FD": str(fd)},
        ) as review:
            if cancelled:
                cancel()
            while True:
                try:
                    status = review.wait(timeout=60)
                    break
                except subprocess.TimeoutExpired:
                    print(f"Review running for {time.monotonic() - start:.0f}s", flush=True)
    if cancelled:
        status = -signal.SIGTERM
    status = status if status >= 0 else 128 - status
    print(f"Review exited with status {status} after {time.monotonic() - start:.0f}s")
    return status


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, subprocess.SubprocessError):
        sys.exit("Could not start the private review.")
