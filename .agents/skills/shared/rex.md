# Visible CLI jobs

Use [`$rex`](../rex/SKILL.md) for the long-running jobs named in the calling skill. Keep short checks, pipelines, exact-output assertions and commands that might expose private data on the normal runner. Use that runner if Rex is unavailable, the user opts out, or Rex cannot preserve the required environment or execution permissions. Never use Rex to bypass a restriction. Keep secrets out of arguments, labels, scrollback and saved `--env` values.

## One session per project

Honor an explicit target. Otherwise use the canonical project or worktree root as `$project`, even when the command runs in a temporary consumer. Match the exact label `Codex $project` in `rex --autostart=false ls --json` under `.sessions`. Reuse the unique match's full `.session_id`. If absent, create it once with `rex new "Codex $project" -c "$project" --json` and save `.session_id`. Share that ID before starting parallel jobs. On ambiguous matches use the normal runner. Never infer a target from focus, `REX_BLOCK` or `whoami`.

Open a named background tab per job. Set `$cwd` to the actual existing working directory, and pass the command as separate arguments. For example, in fish:

```fish
rex window new -s "$session" Tests -c "$cwd" --focus=false --keep-open --json -- npm test
```

Save `.block_ids[0]` as `$block`. Tell the user the session and tab name. Finish independent work, then wait on the same job:

```fish
rex wait -s "$session" "$block" --for 60s --json
rex capture -s "$session" -b "$block" --trim --unwrap
```

Read the child's `exit_code` from wait's JSON stdout, separate from CLI errors on stderr. Capture is for human-readable logs only. On a timeout or interrupted launch, inspect the session and `rex block call -s "$session" -b "$block" process` when the ID is known. Keep waiting if running. Never relaunch or fall back after a possible start without establishing what happened.

For a **development server**, open a named shell tab without `--keep-open` or a command. Submit the start command to that new block with `rex send -s "$session" -b "$block" --submit "$start_command"`. Check the served URL for readiness. Leave it running for the user, and target only that block when stopping it.

## Private reviews

Run the existing helper through [rex-review.py](rex-review.py). The tab shows timing and exit status. Little-coder also reports activity and token counts when available. Keep raw output in the private files. Resolve `$skills` from the loaded skill's parent directory. Use a distinct tab name and fresh private directory per pass. Save the directory path alongside the block ID. This example uses an absolute path to saved Copilot evidence.

```fish
set out (mktemp -d); or exit 1
echo "$out" >&2
rex window new -s "$session" "Copilot review" -c "$cwd" --focus=false --keep-open --json -- \
    python3 "$skills/shared/rex-review.py" "$out" "$evidence" "$skills/copilot-review/scripts/review.py"
```

The arguments are the output directory, stdin file, helper path and original helper arguments. For staged Copilot use `/dev/null` as stdin and append `--staged` in the target repo. For little-coder use `/dev/null` as stdin, the little-coder helper and its usual `--base-url`, model options and evidence path. Keep each helper's timeout and model selection. If credentials would need forwarding, run directly instead.

After exit, check `$out/stderr` privately for verification or errors. Use `$out/stdout` only on verified success. Remove the private files and directory when finished. If the shared launcher is missing, use the original helper directly.
