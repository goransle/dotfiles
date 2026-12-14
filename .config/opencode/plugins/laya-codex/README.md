# Laya Codex hook

This is a Codex CLI command hook, not a drop-in OpenCode plugin or a bundled Codex desktop plugin. It assesses pending Bash permission requests with the experimental Laya model. It defaults to `shadow`: it reports a label and score to stderr and leaves the request for you. In opt-in `auto` mode, it can return Codex's one-shot `allow` decision for a narrow set of commands. It never creates a saved permission rule.

## Requirements and runtime

Use Python 3.11 or later. Native MLX inference requires compatible macOS Apple Silicon hardware. The adapter calls the sibling `../laya-approval/infer.py`, so this checkout must retain both directories; copying only `plugins/laya-codex` will not work.

Install the runtime from the exact source commit the inference script verifies:

```sh
python3 -m venv /absolute/path/to/laya-venv
/absolute/path/to/laya-venv/bin/python -m pip install 'laya-mlx @ git+https://github.com/mizorewww/laya-mlx.git@ca5940aa9286dbbdfaacbecbdb7b337295ad36a2'
```

Prepare a model checkpoint separately and keep it in an existing local directory. The hook does not download a model. The [English checkpoint](https://huggingface.co/aac6fef/laya-mlx) is one option; follow its instructions. Runtime and checkpoint installation have not been verified as part of this adapter's tests.

## Configure Codex CLI

Codex discovers user hooks in `~/.codex/hooks.json` or inline `~/.codex/config.toml`. The example below is for `~/.codex/hooks.json`. Preserve any existing configuration and hooks: merge this `PermissionRequest` entry into the existing JSON rather than replacing the file or adding a duplicate registration. Codex loads matching hooks from all active configuration layers; a higher-precedence layer does not replace lower-layer hooks.

Replace both placeholders with absolute paths. The command must name the Python executable and hook file explicitly; quote each path as shown. The 60-second Codex timeout leaves room beyond the adapter's maximum 30-second inference timeout and child-process cleanup.

```json
{
  "hooks": {
    "PermissionRequest": [
      {
        "matcher": "^Bash$",
        "hooks": [
          {
            "type": "command",
            "command": "\"/absolute/path/to/laya-venv/bin/python\" \"/absolute/path/to/repository/plugins/laya-codex/hook.py\"",
            "timeout": 60
          }
        ]
      }
    ]
  }
}
```

The hook needs these variables in the environment inherited by the Codex CLI process (and therefore its hook child). Export them in the shell or launcher used to start Codex; setting them only in an unrelated terminal or virtual-environment activation will not help. Use trusted, explicit absolute paths; the adapter does not discover Python, the model, or the script from `PATH` or the current directory.

```sh
export LAYA_PYTHON='/absolute/path/to/laya-venv/bin/python'
export LAYA_MODEL_DIR='/absolute/path/to/local/model-directory'
# Optional; omit to remain in shadow mode.
export LAYA_MODE='shadow'
```

`LAYA_PYTHON` must be an absolute executable file, and `LAYA_MODEL_DIR` an absolute existing directory. Optional settings are:

| Variable | Default | Accepted values |
| --- | --- | --- |
| `LAYA_MODE` | `shadow` | `shadow` or `auto` |
| `LAYA_MIN_SAFE` | `0.8` | Finite number greater than `0.5` and at most `1` |
| `LAYA_TIMEOUT_SECONDS` | `15` | Integer from `1` to `30` |

Do not switch to `auto` until you have reviewed shadow results. In `auto`, the hook returns `allow` only when the model recommends `safe`, its raw safe score meets the threshold, and the command passes the existing strict command-policy snapshot. Otherwise it returns no decision and the normal prompt remains. Codex applies all matching hook decisions: any matching `deny` wins; absent a deny, an `allow` removes the approval prompt. Review other hooks and configuration layers before enabling auto.

The score is experimental and uncalibrated; it is not a probability or a guarantee of safety. The allowlist checks command syntax, not every repository- or environment-specific side effect. For example, allowed read commands can access files your account can read, and Git reads repository configuration. Use auto only where you trust the repository and environment.

## Review, trust, and limitations

Check that your installed Codex CLI supports hooks and the `PermissionRequest` event before configuring this adapter; no minimum CLI version is specified here. The current [Codex hooks documentation](https://developers.openai.com/codex/hooks) describes the event, `Bash` matcher, command-hook configuration, input/output contract, and trust flow. Hooks can be disabled by local feature configuration or administrator policy. Non-managed hooks must be reviewed and trusted before running; use `/hooks` in the CLI to inspect, trust, or disable them. Adding the configuration does not itself activate or trust the hook.

Codex runs this hook only when it is about to ask permission; commands that do not need approval do not trigger it. The adapter reads the event's `tool_name` and `tool_input.command` snapshot. It has no request lookup or unique request ID, and cannot revalidate that the same request remains pending when inference finishes. This is not equivalent to the OpenCode plugin's post-inference revalidation. The hook handles cancellation signals and cleans up its inference child, but host late responses and cancellation behavior are not universally guaranteed.

## Tests

From the repository root, run the adapter contract tests and the original mocked-model regression tests without a model:

```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s plugins/laya-codex/tests -p 'test_*.py'
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s plugins/laya-approval/tests -p 'test_*.py'
```

These tests check the adapter and mocked inference contracts; they do not exercise a real Codex host, installed MLX runtime, or model inference. No real host/model smoke test or hook activation was performed for this setup guide.
