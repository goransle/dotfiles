import { describe, expect, test } from "bun:test";
import { isAutoApprovable } from "./safety";

describe("isAutoApprovable", () => {
  test.each([
    "ls", "ls -la src", "cat README.md", "git status", "git log --oneline -5",
    "git diff HEAD", "rg foo src", "pwd",
  ])("allows %j", command => expect(isAutoApprovable(command)).toBe(true));

  const allowedOptions: Record<string, string[]> = {
    ls: ["-l", "-a", "-h", "-1", "-R", "-t", "-r", "-la", "-al", "-lh", "-lah"],
    cat: ["-n"],
    head: ["-n", "-c"],
    tail: ["-n", "-c"],
    wc: ["-l", "-w", "-c", "-m"],
    file: ["-b", "-i", "-L"],
    stat: [],
    pwd: [],
    grep: ["-r", "-R", "-n", "-i", "-l", "-L", "-c", "-v", "-w", "-E", "-F", "-H", "-h", "-A", "-B", "-C", "-e"],
    rg: ["-n", "-i", "-l", "-c", "-w", "-F", "-v", "-S", "-A", "-B", "-C", "-t", "-g", "--files", "--hidden", "--no-heading", "--color=never", "--line-number"],
    which: ["-a"],
    whoami: [],
    uname: ["-a", "-s", "-m", "-r"],
    realpath: [],
    tree: ["-a", "-d", "-L"],
    "git status": ["-s", "--short", "-b", "--porcelain"],
    "git log": ["--oneline", "--stat", "--graph", "--decorate", "-n"],
    "git diff": ["--stat", "--name-only", "--name-status", "--cached", "--staged", "-w", "--no-ext-diff", "--no-textconv"],
    "git show": ["--stat", "--name-only", "--oneline", "--no-ext-diff", "--no-textconv"],
    "git blame": ["-w", "-L"],
    "git ls-files": ["-m", "-o", "-c", "-s", "--others", "--exclude-standard"],
  };
  test.each(Object.entries(allowedOptions).flatMap(([command, flags]) =>
    [command, ...flags.map(flag => `${command} ${flag}`)]
  ))("allows listed command/option %j", command => expect(isAutoApprovable(command)).toBe(true));

  test.each([
    "head -5 file", "tail -9999 file", "git log -9999", "head -n 5 file",
    "tail -c 10 file", "grep -e foo src", "rg -g src/foo -t ts foo .",
    "git blame -L 1,10 file", "cat ./-file", "stat file", "realpath file",
  ])("allows positional values and numeric options %j", command => expect(isAutoApprovable(command)).toBe(true));

  test.each([
    "FOO=x ls", "/bin/ls", "./ls", "env ls", "command ls", "nice ls", "time ls",
    "ls; rm x", "ls && pwd", "ls | cat", "ls $(pwd)", "ls `pwd`", "ls > f", "ls < f",
    "ls *", 'ls "a"', "ls 'a'", "ls \\", "ls\n", "ls\t", "ls é", "ls  src",
    // Tilde is rejected by design.
    "git diff HEAD~1",
    " ls", "ls ", "git -c x=y log", "git push", "git", "git diff --output=f",
    "git log --ext-diff", "rg --pre=x a", "rg --pre x a", "ls -o", "find . -delete",
    "awk x", "sed -i x", "python -c x", "tee f", "rm x", "sudo ls", "curl x",
    "bash x", "", " ",
  ])("rejects %j", command => expect(isAutoApprovable(command)).toBe(false));

  test.each([
    "rg --hostname-bin=./payload --hyperlink-format=file --color=always foo .",
    "git diff --ext", "file -C -m magic", "tree -ao victim.txt .",
    "git diff --ext-d", "git diff --no-index a b", "git log --output=f",
    "git show --ext-diff", "rg --hostname-bin=x foo", "rg --pre x a", "rg -z foo",
    "tree -o f", "tree -ao f .", "file -C", "file -m x", "ls -lR", "ls --all",
    "cat -A", "tail -f x", "--", "-", "ls -", "ls --", "git diff --",
    "head -n5 file", "tail -c10 file", "rg -ni foo", "rg --color=always foo",
    "rg --files=x", "rg --search-zip foo", "rg --config-path x foo",
    "rg --hyperlink-format=file foo", "file -f x", "file -z x", "tree -R",
    "tree -H x", "tree -an .", "git diff --textconv", "git show --patch",
    "git show -p", "git status --porcelain=v1", "git log --decorate=full",
    "git log -10000", "head -10000 file", "tail -10000 file", "ls -5",
    "cat -5 file", "git diff -5", "stat -L file", "pwd -P", "whoami -a",
    "realpath -m file", "constructor", "toString",
  ])("rejects unlisted or attached options %j", command => expect(isAutoApprovable(command)).toBe(false));

  test("rejects non-string runtime inputs", () => {
    expect(isAutoApprovable(undefined as unknown as string)).toBe(false);
  });
});
