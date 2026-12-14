"""Pure mirror of plugins/laya-approval/safety.ts; never executes commands."""

import re


_OPTIONS = {
    "ls": frozenset(["-l", "-a", "-h", "-1", "-R", "-t", "-r", "-la", "-al", "-lh", "-lah"]),
    "cat": frozenset(["-n"]),
    "head": frozenset(["-n", "-c"]),
    "tail": frozenset(["-n", "-c"]),
    "wc": frozenset(["-l", "-w", "-c", "-m"]),
    "file": frozenset(["-b", "-i", "-L"]),
    "stat": frozenset(),
    "pwd": frozenset(),
    "grep": frozenset(["-r", "-R", "-n", "-i", "-l", "-L", "-c", "-v", "-w", "-E", "-F", "-H", "-h", "-A", "-B", "-C", "-e"]),
    "rg": frozenset(["-n", "-i", "-l", "-c", "-w", "-F", "-v", "-S", "-A", "-B", "-C", "-t", "-g", "--files", "--hidden", "--no-heading", "--color=never", "--line-number"]),
    "which": frozenset(["-a"]),
    "whoami": frozenset(),
    "uname": frozenset(["-a", "-s", "-m", "-r"]),
    "realpath": frozenset(),
    "tree": frozenset(["-a", "-d", "-L"]),
    "git status": frozenset(["-s", "--short", "-b", "--porcelain"]),
    "git log": frozenset(["--oneline", "--stat", "--graph", "--decorate", "-n"]),
    "git diff": frozenset(["--stat", "--name-only", "--name-status", "--cached", "--staged", "-w", "--no-ext-diff", "--no-textconv"]),
    "git show": frozenset(["--stat", "--name-only", "--oneline", "--no-ext-diff", "--no-textconv"]),
    "git blame": frozenset(["-w", "-L"]),
    "git ls-files": frozenset(["-m", "-o", "-c", "-s", "--others", "--exclude-standard"]),
}


def is_allowlisted(command: str) -> bool:
    """Return whether the command matches the exact Laya command policy."""
    if not isinstance(command, str) or not re.fullmatch(r"[A-Za-z0-9 _./:=@%+,-]+", command):
        return False
    words = command.split(" ")
    if any(not word for word in words) or "/" in words[0] or "=" in words[0]:
        return False
    is_git = words[0] == "git"
    if is_git and len(words) < 2:
        return False
    name = f"git {words[1]}" if is_git else words[0]
    if name not in _OPTIONS:
        return False
    return all(
        not argument.startswith("-")
        or argument in _OPTIONS[name]
        or (name in ("head", "tail", "git log") and re.fullmatch(r"-[0-9]{1,4}", argument) is not None)
        for argument in words[2 if is_git else 1:]
    )
