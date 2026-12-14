const options: Readonly<Record<string, ReadonlySet<string>>> = {
  ls: new Set(["-l", "-a", "-h", "-1", "-R", "-t", "-r", "-la", "-al", "-lh", "-lah"]),
  cat: new Set(["-n"]),
  head: new Set(["-n", "-c"]),
  tail: new Set(["-n", "-c"]),
  wc: new Set(["-l", "-w", "-c", "-m"]),
  file: new Set(["-b", "-i", "-L"]),
  stat: new Set(),
  pwd: new Set(),
  grep: new Set(["-r", "-R", "-n", "-i", "-l", "-L", "-c", "-v", "-w", "-E", "-F", "-H", "-h", "-A", "-B", "-C", "-e"]),
  rg: new Set(["-n", "-i", "-l", "-c", "-w", "-F", "-v", "-S", "-A", "-B", "-C", "-t", "-g", "--files", "--hidden", "--no-heading", "--color=never", "--line-number"]),
  which: new Set(["-a"]),
  whoami: new Set(),
  uname: new Set(["-a", "-s", "-m", "-r"]),
  realpath: new Set(),
  tree: new Set(["-a", "-d", "-L"]),
  "git status": new Set(["-s", "--short", "-b", "--porcelain"]),
  "git log": new Set(["--oneline", "--stat", "--graph", "--decorate", "-n"]),
  "git diff": new Set(["--stat", "--name-only", "--name-status", "--cached", "--staged", "-w", "--no-ext-diff", "--no-textconv"]),
  "git show": new Set(["--stat", "--name-only", "--oneline", "--no-ext-diff", "--no-textconv"]),
  "git blame": new Set(["-w", "-L"]),
  "git ls-files": new Set(["-m", "-o", "-c", "-s", "--others", "--exclude-standard"]),
};

export function isAutoApprovable(command: string): boolean {
  if (typeof command !== "string" || !/^[A-Za-z0-9 _./:=@%+,-]+$/.test(command)) return false;
  const words = command.split(" ");
  if (words.some(word => !word) || words[0].includes("/") || words[0].includes("=")) return false;
  const name = words[0] === "git" ? `git ${words[1]}` : words[0];
  if (!Object.hasOwn(options, name)) return false;
  return words.slice(words[0] === "git" ? 2 : 1).every(argument =>
    !argument.startsWith("-") || options[name].has(argument) ||
    ((name === "head" || name === "tail" || name === "git log") && /^-\d{1,4}$/.test(argument)));
}
