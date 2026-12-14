---
name: little-coder-review
description: Run an independent, read-only code review with little-coder when the user requests a local model reviewer or names little-coder.
---

# Local review with little-coder

Capture the requested diff or snapshot in a private temporary file. Include file paths, line numbers and the user's focus. For a worktree review, account for staged, unstaged and relevant untracked files. Prefer a focused diff with complete changed functions, their setup and cleanup, and the callers needed to understand them. Label unchanged context. Check that every requested change is present before starting.

Split large reviews by behavior. Keep each control flow intact, including exception handlers and `finally` blocks. Review documentation separately when it can be checked independently. Track which files each batch covers.

Use a locally hosted OpenAI-compatible inference server. Default to `Qwen4-35B-A3B-oQ4e-mtp`. If the user names a different model, pass its exact ID with `--model`. Find the loopback base URL in the local configuration and check the server's `/v1/models`. If the default fails and you use another local model, report the failure and identify the substitute.

If the configured server cannot load a model and the user left model selection open, an installed GGUF can run on a temporary `llama-server`. Choose a free loopback port and use `--offline --host 127.0.0.1 --port PORT --model PATH --alias ID`. For an Ollama cache, its manifest identifies the model-layer blob. Wait for the server to become ready and stop the temporary process after the review.

Run [the helper](scripts/review.py) once per batch in a named background tab using [private reviews in Rex](../shared/rex.md). If Rex or the shared launcher is unavailable, run directly and pass `--progress` in a captured interactive terminal. This direct example uses the default model on the local oMLX server.

```sh
python3 "$HOME/.agents/skills/little-coder-review/scripts/review.py" \
  --base-url http://127.0.0.1:8099/v1 review-material.txt
```

The helper runs one turn with tools disabled. Rex shows timing, activity and reported token counts. Keep the review text and diagnostics private. For authenticated servers supply `LITTLE_CODER_REVIEW_API_KEY` on the direct runner. The helper withholds incomplete reviews and model mismatches.

On failure, record the affected batch and reason. Split oversized batches at a function boundary. Increase `--timeout SECONDS` only if progress shows a slow response. If a Qwen review exhausts its turn while reasoning and the user left the mode open, retry that batch once with `--thinking off` on servers supporting chat template overrides. Honor explicit `--thinking on` or `--thinking off` choices. Otherwise keep the server default. Disclose any substitution or change of mode.

Check each candidate against the complete source at the captured revision. Trace the trigger through setup, control flow and cleanup. Treat omitted evidence as a coverage gap. Report the verified local model, scope and confirmed defects with file, line, trigger and impact. Say when no defects were confirmed. Mark failed or incomplete batches as missing coverage. Remove temporary evidence after verification.
