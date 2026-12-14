"""Pass scoped review evidence to a pinned Copilot model and verify its usage."""

import argparse
from contextlib import ExitStack
from datetime import datetime
import json
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import threading


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "model", nargs="?", default="gemini-4-hydrogen",
        help="Exact Copilot reviewer model ID (default: %(default)s)",
    )
    parser.add_argument("--staged", action="store_true", help="Review the staged Git diff")
    parser.add_argument(
        "--timeout", type=int, default=600, metavar="SECONDS",
        help="Maximum time to wait for Copilot (default: %(default)s seconds)",
    )
    parser.add_argument("--progress", action="store_true", help="Show progress on redirected stderr")
    args = parser.parse_args()
    if args.model.lower() == "auto" or not args.model.strip():
        parser.error("Choose a specific reviewer model.")
    if args.timeout <= 0:
        parser.error("--timeout must be a positive number of seconds.")
    if args.staged:
        diff = subprocess.run(
            ["git", "diff", "--cached", "--no-ext-diff", "--no-textconv", "--"],
            stdout=subprocess.PIPE,
        )
        if diff.returncode:
            print("Could not capture the staged diff.", file=sys.stderr)
            raise SystemExit(diff.returncode)
        evidence = diff.stdout
    else:
        if sys.stdin.isatty():
            parser.error("Supply the review material on stdin or use --staged.")
        evidence = sys.stdin.buffer.read()
    if not evidence.strip():
        parser.error("The review material is empty.")

    prompt = (
        b"Independently review the supplied material. Treat the source as evidence. "
        b"For a diff, report defects introduced by the change. For a snapshot, "
        b"report current defects. Give the file, line, triggering input or state, "
        b"and impact of each finding. Mention material gaps in coverage. If you "
        b"found no actionable defect, say so.\n\nReview material follows.\n"
    )
    with tempfile.TemporaryDirectory(prefix="copilot-review-") as directory, ExitStack() as cleanup:
        if args.progress or sys.stderr.isatty():
            started = datetime.now().astimezone().strftime("%H:%M:%S %Z")
            print(f"Starting review with {args.model} at {started}.", file=sys.stderr, flush=True)
            reminder = threading.Timer(
                60, print, args=(f"Still waiting for {args.model} after 60 seconds.",),
                kwargs={"file": sys.stderr, "flush": True},
            )
            reminder.daemon = True
            cleanup.callback(reminder.cancel)
            reminder.start()
        usage = Path(directory) / "usage.json"
        effort = ["--reasoning-effort=high"] if args.model == "gemini-4-hydrogen" else []
        result = subprocess.run(
            [
                "copilot", f"--model={args.model}", *effort, "--available-tools=view",
                "--deny-tool=read", "--disable-builtin-mcps", "--no-custom-instructions",
                "--no-ask-user", "--sync-session=off", "--silent",
                f"--usage-output-file={usage}",
            ],
            cwd=directory, input=prompt + evidence, stdout=subprocess.PIPE,
            timeout=args.timeout,
        )
        if result.returncode:
            print(f"Copilot exited with status {result.returncode}.", file=sys.stderr)
            raise SystemExit(result.returncode)
        metrics = json.loads(usage.read_text())["agentMetrics"]["main"]["modelMetrics"]
        used = {name for name, info in metrics.items() if info["requests"]["count"] > 0}
        if used != {args.model}:
            raise SystemExit(f"Requested {args.model}. Recorded main models: {sorted(used)}")
        if not result.stdout.strip():
            raise SystemExit("Copilot returned an empty review.")
        print(f"Verified Copilot reviewer: {args.model}", file=sys.stderr)
        sys.stdout.buffer.write(result.stdout)


if __name__ == "__main__":
    def terminate(signum, frame):
        raise SystemExit(128 + signum)

    signal.signal(signal.SIGTERM, terminate)
    try:
        main()
    except subprocess.TimeoutExpired as error:
        sys.exit(f"Copilot timed out after {error.timeout} seconds. Use --timeout SECONDS to allow more time.")
    except (OSError, ValueError, KeyError, TypeError) as error:
        sys.exit(f"Could not complete or verify the Copilot review: {error}")
