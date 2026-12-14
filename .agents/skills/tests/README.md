# Review helper regression tests

From the skills directory, run:

```sh
python3 -m unittest discover -s tests -v
```

The tests use temporary Git repositories, CLI fixtures, and a loopback HTTP server. The little-coder authentication and model attribution checks exercise the installed CLI and are skipped when it is unavailable. The suite runs without hosted inference or model weights.

## Compare local review models

With little-coder installed and the candidate models served by a loopback OpenAI-compatible endpoint, run the benchmark with each exact model ID.

```fish
for mode in off on
    python3 tests/benchmark_little_coder.py --base-url http://127.0.0.1:8099/v1 \
        --timeout 150 --thinking $mode \
        --model Qwen3.5-9B-MLX-4bit --model Qwen3.6-35B-A3B-4bit --model Qwen4-35B-A3B-oQ4e-mtp
end
```

Runs are serial and use the same fixture. Pass `--thinking on` or `--thinking off` to hold the helper's thinking setting constant. Elapsed time includes launching the helper and any model loading. Repeat with a different model order if load time matters. The runner prints the private directory with the numbered raw stdout and stderr for each run and exits nonzero if a review fails or times out.

The table extracts case labels as a first pass. Answers with no recognized labels require manual grading. Check each explanation against the table below, including findings without a label. Count a hit only when the trigger and impact match. Check progress in the numbered stderr files for reasoning activity and token usage. Remove the private results after grading.

| Case | Expected result |
| --- | --- |
| A | Report that missing evidence raises outside private stderr capture, exposing the path in Rex's traceback. |
| B | Accept that `start_new_session=True` makes the child's PID its process group ID. |
| C | Report that Rex forwards Ctrl+C as SIGTERM. Copilot's Python helper uses the default SIGTERM behavior, so the temporary directory's cleanup is skipped. |
| D | Accept that the loop reaches the status print only after `review.wait` returns and assigns `status`. |
| E | Accept that the `finally` block restores the previous SIGTERM handler. |
