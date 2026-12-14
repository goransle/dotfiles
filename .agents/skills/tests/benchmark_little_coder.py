"""Compare local models on the same five review cases."""

import argparse
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time


TESTS = Path(__file__).resolve().parent
REVIEW = TESTS.parent / "little-coder-review" / "scripts" / "review.py"
FIXTURE = TESTS / "little_coder_review_fixture.md"
DEFECTS = set("AC")
CONTROLS = set("BDE")
FINDING = re.compile(r"^\s*(?:[-*] )?(?:\*\*)?\[([A-E])\]", re.MULTILINE)


def labels(ids):
    return ",".join(sorted(ids)) or "-"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", required=True)
    parser.add_argument("--model", action="append", required=True, help="Repeat for each exact model ID.")
    parser.add_argument("--timeout", type=int, default=150, metavar="SECONDS")
    parser.add_argument("--thinking", choices=("on", "off"))
    args = parser.parse_args()
    if args.timeout <= 0:
        parser.error("--timeout must be positive.")

    results = Path(tempfile.mkdtemp(prefix="little-coder-benchmark-"))
    command = [
        sys.executable, str(REVIEW), "--base-url", args.base_url,
        "--timeout", str(args.timeout), "--progress",
    ]
    if args.thinking:
        command.extend(("--thinking", args.thinking))

    print(f"Raw output in {results}", flush=True)
    print(f"Timeout {args.timeout}s, thinking {args.thinking or 'review helper default'}", flush=True)
    print("Run\tModel\tSeconds\tStatus\tDefect IDs\tMissed IDs\tControl IDs", flush=True)
    failed = False
    for index, model in enumerate(args.model, start=1):
        output = results / f"{index}.stdout"
        diagnostics = results / f"{index}.stderr"
        with output.open("wb") as stdout, diagnostics.open("wb") as stderr:
            start = time.monotonic()
            review = subprocess.run(
                [*command, "--model", model, str(FIXTURE)],
                stdout=stdout,
                stderr=stderr,
            )
            elapsed = time.monotonic() - start

        missing = "\t".join(("n/a",) * 3)
        if review.returncode:
            failed = True
            error = diagnostics.read_text(errors="replace")
            status = (
                "timeout" if f"Local review timed out after {args.timeout} seconds." in error.splitlines()
                else f"failed ({review.returncode})"
            )
            findings = missing
        else:
            reported = set(FINDING.findall(output.read_text(errors="replace")))
            status = "check labels" if reported else "manual grading"
            findings = "\t".join((
                labels(DEFECTS & reported), labels(DEFECTS - reported), labels(CONTROLS & reported),
            )) if reported else missing
        print(f"{index}\t{model}\t{elapsed:.2f}\t{status}\t{findings}", flush=True)
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
