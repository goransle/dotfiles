# Laya approval shadow observer

This OpenCode plugin reports experimental Laya command-risk scores for a narrow set of pending shell permission requests. In the default `shadow` mode, it never replies to permissions. Optional `auto` mode can approve some pending requests with `once`; it never creates a saved rule. Existing ask rules remain in effect. A `safe` label is not approval advice or a guarantee.

## Setup

Requirements: Python 3.11 or later and, for native MLX, a compatible macOS Apple Silicon environment. Python 3.14.8 was available during development, but installation compatibility was not verified. Bun is needed only to run the plugin tests.

Create a virtual environment and install the library from the exact source commit the adapter verifies:

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install 'laya-mlx @ git+https://github.com/mizorewww/laya-mlx.git@ca5940aa9286dbbdfaacbecbdb7b337295ad36a2'
```

The adapter checks installed distribution `direct_url.json` provenance for this Git URL and commit. Installing PyPI version `0.3.0` alone is not sufficient. See the [pinned source](https://github.com/mizorewww/laya-mlx/tree/ca5940aa9286dbbdfaacbecbdb7b337295ad36a2).

Prepare a local model directory separately; the adapter does not download one. For example, the English checkpoint is [`aac6fef/laya-mlx`](https://huggingface.co/aac6fef/laya-mlx). Follow the checkpoint's download instructions and retain its files locally. Checkpoint preparation requires network access and is not performed by the plugin. No command-safety validation or calibration guarantee is provided.

Register the plugin in `opencode.json`, replacing the example paths with absolute paths to the trusted virtual-environment interpreter and existing checkpoint directory:

```json
{
  "plugins": [
    {
      "package": "/Users/you/.config/opencode/plugins/laya-approval",
      "options": {
        "mode": "shadow",
        "minSafe": 0.8,
        "pythonExecutable": "/Users/you/.venv/bin/python",
        "modelDir": "/Users/you/models/laya-mlx"
      }
    }
  ]
}
```

`mode` is `shadow` by default; set it to `auto` to enable opt-in auto-approval. Optional `minSafe` must be greater than 0.5 and at most 1; it defaults to 0.8 and is ignored unless `mode` is `auto`. It is compared with the raw `safe` score, which is an uncalibrated model score, not a probability. `pythonExecutable` and `modelDir` must be absolute paths. Optional `timeoutMs` is an integer from 1 to 30000; it defaults to 15000. Unknown or invalid options are rejected and setup logs `options_invalid`. Without both paths, setup logs `setup_unavailable` and does not observe events.

In `auto` mode, the plugin replies `once` only when the label is `safe`, the raw `safe` score is at least `minSafe`, the command passes the allowlist guard, and the request and its source are unchanged and not already answered when the reply is sent. It never replies `always` or `reject`, and creates no saved rule. Other requests, or a reply error logged as `reply_error`, remain for the user to answer. Existing `ask` rules still decide which requests prompt; the plugin only answers prompts that are raised. Successful auto-approvals log `auto_approved` with the request ID, not the command text.

The auto-approval allowlist is deliberately narrow. Commands may contain only ASCII letters, digits, spaces, and `_ . / : = @ % + , -`, with single spaces only; the first word must not contain `/` or `=`. Allowed commands are `ls`, `cat`, `head`, `tail`, `wc`, `file`, `stat`, `pwd`, `grep`, `rg`, `which`, `whoami`, `uname`, `realpath`, and `tree`. `git` is allowed only with `status`, `log`, `diff`, `show`, `blame`, or `ls-files`. Options must exactly match a small per-command read-only list; other options are rejected. The only exception is `-` followed by 1–4 digits for `head`, `tail`, or `git log`. Bare `-` and `--` are rejected. Commands are limited to 128 ASCII characters. For example, `git diff HEAD~1` is not auto-approved because `~` is not allowed. Git reads repository config, so only use auto mode in repositories you trust; this is an accepted risk. Commands such as `cat` and `head` can still read any file path your account can read.

We recommend running in `shadow` mode first and reviewing scores before switching to `auto`.

## Observing results

When setup succeeds, inspect OpenCode's plugin console output. A completed assessment logs the permission request ID, one label (`safe`, `unsafe`, or `uncertain`), and its probabilities. Logs omit command text and model output. Other records contain fixed categories such as `busy`, `stale`, `timeout`, `source_unverified`, or `load_failed`; they do not include raw diagnostics. Do not copy commands or sensitive model data into logs when troubleshooting.

The observer handles only source-correlated, currently running shell tool requests whose complete command is 1–128 ASCII characters. It does not infer from permission resources as a fallback, truncate commands, or assess other tools. An optional workdir is used only for source correlation, not as an effective working directory. It permits one inference at a time; additional requests are skipped, and inference may take up to the configured timeout. Missing or incompatible runtime, model, checkpoint, or source provenance produces a fixed-category log instead of a result. The adapter also rejects incompatible model APIs, mask-token conflicts, or inputs that would be clipped.

Predictions are experimental scores, not calibrated probabilities. No installed Laya runtime, model inference, or service load was verified during development. See the [OpenCode plugin guide](https://opencode.ai/v2/docs/build/plugins) and [permissions guide](https://opencode.ai/v2/docs/permissions).

## Historical Assessments panel

Open the panel with the `/laya-assessments` slash command or the `Open Historical Assessments` command in the command palette. It stays open until you close it; it does not open automatically or reopen when OpenCode restarts.

The panel shows assessments recorded in the current session and its descendant subagent sessions, newest first. Each record includes the full request ID, its `Safe`, `Unsafe`, or `Uncertain` label, and all three scores as percentages. Session ancestry is looked up when an assessment is recorded, following the parent chain up to 8 levels on a best-effort basis. If a lookup fails or reaches the limit, the assessment still appears in its own session's panel but may be missing from ancestor panels. These are historical experimental assessments, not permission decisions or calibrated security judgments. Auto-approvals are not shown as a separate state; the panel still shows scores only and has no approval controls.

The server keeps up to 50 successful assessments across all sessions in memory. History clears when the server or plugin restarts. The panel refreshes its list whenever a new assessment arrives while it is open. If history cannot be loaded, the panel reports that it is unavailable. Console logs remain available as described above.

## Pending assessment banner

While a permission request is pending, a one-line banner may appear above the session composer, for example `laya: Unsafe 74% · safe 18% · uncertain 8%`. It shows the recommended label and its score first, followed by the other scores. It never shows the command, resources, or request ID, and disappears when the request is answered. The TUI checks for an assessment every 500 ms, up to 20 times per request, including requests from subagent sessions. If the assessment does not arrive within about 10 seconds, no banner is shown.

OpenCode has no banner slot inside the permission dialog, so the banner appears near the prompt and may be hidden while the dialog is open. Assessments are experimental, kept in memory, and cleared on restart; they are not permission decisions. The banner does not approve or deny requests.

To disable auto-approval, set `mode` back to `shadow` or remove the plugin. Existing permission rules continue to determine which requests prompt.

## Focused tests

From the repository root:

```sh
bun test plugins/laya-approval
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s plugins/laya-approval/tests -p 'test_*.py'
```

From the plugin directory, typecheck with:

```sh
bun --bun ./node_modules/typescript/bin/tsc -p tsconfig.json
```
