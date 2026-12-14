import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import plugin, { createObserver, type Context, type Spawn } from "./index";
import { AssessmentRpc, MAX_ASSESSMENTS } from "./rpc";

const ok = { version: 1, status: "ok", recommendation: "safe",
  probabilities: { safe: 1, unsafe: 0, uncertain: 0 } };
const tick = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const req = () => ({ id: "per_123", sessionID: "ses_123", action: "shell",
  resources: ["rm"], source: { type: "tool", messageID: "msg_123", id: "call_123" } });
const messages = (input: Record<string, unknown> = { command: "rm -rf /; echo $(whoami) | cat && :" }) =>
  [{ id: "msg_123", type: "assistant", content: [{ type: "tool", id: "call_123",
    name: "shell", state: { status: "running", input } }] }];

class Child extends EventEmitter {
  stdin = new PassThrough();
  stdout = new PassThrough();
  stderr = new PassThrough();
  killed = false;
  input = "";
  constructor() {
    super();
    this.stdin.on("data", chunk => { this.input += chunk.toString(); });
  }
  kill(signal: string) {
    expect(signal).toBe("SIGKILL");
    this.killed = true;
    queueMicrotask(() => this.emit("close", null, signal));
    return true;
  }
  finish(output: unknown = ok, code = 0) {
    this.stdout.write(typeof output === "string" ? output : JSON.stringify(output) + "\n");
    this.emit("close", code, null);
  }
}

function fixture(options: unknown = { pythonExecutable: "/trusted/python", modelDir: "/private/model" },
  observer?: ReturnType<typeof createObserver>) {
  const logs: any[] = [];
  const children: Child[] = [];
  const launches: any[] = [];
  const queue: unknown[] = [];
  let wake: (() => void) | undefined;
  let aborted = false;
  let subscribed = false;
  let authorityCalls = 0;
  const forbidden = () => { authorityCalls++; throw Error("authority forbidden"); };
  const replies: Parameters<Context["permission"]["reply"]>[0][] = [];
  let replyFailure = false;
  let pending: unknown = req();
  let context: unknown = messages();
  let getCalls = 0;
  let contextCalls = 0;
  let get: (() => Promise<unknown>) | undefined;
  let read: (() => Promise<unknown>) | undefined;
  let sessionGet: Context["session"]["get"] = async () => ({});
  const sessionReads: string[] = [];
  let list!: (input: unknown) => Promise<any>;
  let definition: unknown;
  let registrations = 0;
  let disposals = 0;
  const recorded: unknown[] = [];
  let publish: ((record: unknown) => Promise<void>) | undefined;
  let registerFailure = false;
  let disposeFailure = false;
  const ctx = {
    options,
    event: {
      async *subscribe({ signal }: { signal: AbortSignal }) {
        subscribed = true;
        const abort = () => { aborted = true; wake?.(); };
        signal.addEventListener("abort", abort);
        try {
          while (!aborted) {
            if (!queue.length) await new Promise<void>(resolve => { wake = resolve; });
            if (aborted) return;
            yield queue.shift();
          }
        } finally { signal.removeEventListener("abort", abort); }
      },
    },
    permission: { get: async () => { getCalls++; return get ? get() : pending; },
      reply: async (input: Parameters<Context["permission"]["reply"]>[0]) => {
        authorityCalls++; replies.push(input);
        if (replyFailure) throw Error("SECRET /private/reply");
      }, hook: forbidden, update: forbidden, evaluate: forbidden,
      rule: { create: forbidden, update: forbidden, remove: forbidden } },
    session: { context: async () => { contextCalls++; return read ? read() : context; },
      get: async (input: { sessionID: string }) => { sessionReads.push(input.sessionID); return sessionGet(input); },
      update: forbidden },
    rpc: { register: async (def: unknown, handlers: { list: typeof list }) => {
      registrations++; definition = def; list = handlers.list;
      if (registerFailure) throw Error("SECRET /private/register");
      return {
        events: { emit: async (name: string, record: unknown) => {
          expect(name).toBe("recorded"); recorded.push(record); await publish?.(record);
        } },
        dispose: async () => { disposals++; if (disposeFailure) throw Error("SECRET /private/dispose"); },
      };
    } },
  };
  const launch: Spawn = (executable, argv, settings) => {
    launches.push({ executable, argv, settings });
    const child = new Child(); children.push(child);
    return child as any;
  };
  const cleanup = (observer ?? createObserver(launch, record => logs.push(record))).setup(ctx as Context);
  return {
    logs, children, launches, cleanup, recorded, replies, sessionReads,
    set sessionGet(value: Context["session"]["get"]) { sessionGet = value; },
    set replyFailure(value: boolean) { replyFailure = value; },
    list: (input: unknown) => list(input),
    get definition() { return definition; }, get registrations() { return registrations; },
    get disposals() { return disposals; },
    set publish(value: (record: unknown) => Promise<void>) { publish = value; },
    set registerFailure(value: boolean) { registerFailure = value; },
    set disposeFailure(value: boolean) { disposeFailure = value; },
    get subscribed() { return subscribed; }, get aborted() { return aborted; },
    get authorityCalls() { return authorityCalls; }, get getCalls() { return getCalls; },
    get contextCalls() { return contextCalls; },
    set pending(value: unknown) { pending = value; },
    set context(value: unknown) { context = value; },
    set get(value: () => Promise<unknown>) { get = value; },
    set read(value: () => Promise<unknown>) { read = value; },
    emit(value: unknown = req(), type = "permission.asked") {
      queue.push({ type, data: value }); wake?.();
    },
  };
}

function clean(child: Child) {
  expect(child.listenerCount("error")).toBe(0);
  expect(child.listenerCount("close")).toBe(0);
  expect(child.stdout.listenerCount("data")).toBe(0);
  expect(child.stderr.listenerCount("data")).toBe(0);
  expect(child.stdin.destroyed && child.stdout.destroyed && child.stderr.destroyed).toBe(true);
}

describe("read-only V2 observer", () => {
  test("default export and absent setup prerequisites", () => {
    expect(plugin.id).toBe("laya-approval-shadow");
    expect(typeof plugin.setup).toBe("function");
    for (const options of [{}, undefined, { modelDir: "/private/model" }]) {
      const f = fixture(options === undefined ? {} : options);
      expect(f.logs).toEqual([{ plugin: plugin.id, category: "setup_unavailable" }]);
      expect(f.subscribed).toBe(false);
      expect(f.children.length).toBe(0);
    }
  });

  test.each([
    { mode: "live" }, { mode: "approve" }, { mode: "enforce" }, { mode: 1 }, { mode: null }, { threshold: 0.9 }, { approve: true },
    { minSafe: 0.5 }, { minSafe: 0 }, { minSafe: 1.01 }, { minSafe: NaN }, { minSafe: "0.8" }, { minSafe: null },
    { pythonExecutable: "python3" }, { modelDir: "relative" }, { timeoutMs: 30001 },
    { timeoutMs: 0 }, { timeoutMs: 1.5 }, { modelDir: "/bad\0path" }, null,
  ])("rejects unsupported options %j", options => {
    const f = fixture(options);
    expect(f.logs[0].category).toBe("options_invalid");
    expect(f.subscribed).toBe(false);
  });

  test.each([
    [{ mode: "shadow", minSafe: 0.8 }, "shadow", 0.8],
    [{ mode: "auto", minSafe: 0.51 }, "auto", 0.51],
    [{ mode: "auto", minSafe: 1 }, "auto", 1],
    [{}, "shadow", 0.8],
    [{ mode: "shadow", minSafe: 1 }, "shadow", 1],
  ])("accepts modes and minSafe options %j", (options, mode, minSafe) => {
    const f = fixture({ ...options as object, pythonExecutable: "/trusted/python", modelDir: "/private/model" });
    expect(f.logs).toEqual([]);
    expect(f.subscribed).toBe(true);
    void f.cleanup?.();
    expect(mode).toBeDefined(); expect(minSafe).toBeDefined();
  });

  test("operators remain stdin data; certain safe output has zero authority; cleanup and privacy", async () => {
    const f = fixture(); f.emit(); await tick();
    expect(f.children.length).toBe(1);
    const call = f.launches[0];
    expect(call.executable).toBe("/trusted/python");
    expect(call.argv).toEqual([new URL("./infer.py", import.meta.url).pathname]);
    expect(call.settings).toEqual({ shell: false, stdio: ["pipe", "pipe", "pipe"] });
    expect(JSON.parse(f.children[0].input)).toEqual({ version: 1,
      command: "rm -rf /; echo $(whoami) | cat && :", model_dir: "/private/model" });
    f.children[0].stderr.write("sensitive diagnostic /private/model");
    f.children[0].finish(); await tick();
    expect(f.logs).toEqual([{ plugin: plugin.id, category: "experimental", requestID: "per_123",
      recommendation: "safe", probabilities: ok.probabilities }]);
    expect(f.getCalls).toBe(2); expect(f.contextCalls).toBe(2);
    expect(f.authorityCalls).toBe(0); clean(f.children[0]);
    expect(f.recorded).toEqual([{ sessionID: "ses_123", requestID: "per_123", label: "safe",
      probabilities: ok.probabilities, experimental: true }]);
    await f.cleanup?.(); await tick(); expect(f.aborted).toBe(true);
    expect(JSON.stringify(f.logs)).not.toMatch(/private|python|rm -rf|diagnostic|whoami/);
  });

  test.each([undefined, "/private/work", "relative/work"])("optional workdir %j is context only", async workdir => {
    const f = fixture(); f.context = messages({ command: "pwd", ...(workdir ? { workdir } : {}) });
    f.emit(); await tick(); f.children[0].finish(); await tick();
    expect(Object.keys(JSON.parse(f.children[0].input))).toEqual(["version", "command", "model_dir"]);
    expect(f.logs[0].category).toBe("experimental"); await f.cleanup?.();
  });

  test.each(["", 42, null, "/bad\0dir", "x".repeat(4097)])("malformed workdir %j", async workdir => {
    const f = fixture(); f.context = messages({ command: "pwd", workdir });
    f.emit(); await tick(); expect(f.children.length).toBe(0);
    expect(f.logs[0].category).toBe("source_invalid"); await f.cleanup?.();
  });

  test.each(["", "x".repeat(129), "é", undefined, 1])("command bounds reject %j without resource fallback", async command => {
    const f = fixture(); f.context = messages({ command }); f.emit(); await tick();
    expect(f.children.length).toBe(0); expect(f.logs[0].category).toBe("source_invalid");
    await f.cleanup?.();
  });

  test.each(["x", "x".repeat(128), "echo\nhi", "echo\0hi"])("complete ASCII bound accepted %j", async command => {
    const f = fixture(); f.context = messages({ command }); f.emit(); await tick();
    expect(JSON.parse(f.children[0].input).command).toBe(command);
    f.children[0].finish(); await tick(); await f.cleanup?.();
  });

  test.each([
    { ...req(), action: "bash" }, { ...req(), source: undefined },
    { ...req(), source: { ...req().source, type: "unknown" } },
    { ...req(), id: "per_secret\n" }, { ...req(), sessionID: "bad" },
    { ...req(), resources: [1] }, { ...req(), source: { ...req().source, id: "" } },
  ])("invalid request %j", async request => {
    const f = fixture(); f.emit(request); await tick();
    expect(f.getCalls).toBe(0); expect(f.children.length).toBe(0);
    expect(f.logs[0].category).toBe("request_invalid"); await f.cleanup?.();
  });

  test.each(["message", "tool", "name", "state", "role", "duplicate"])("source identity rejects %s", async kind => {
    const f = fixture(); const m = messages();
    if (kind === "message") m[0].id = "msg_other";
    if (kind === "tool") m[0].content[0].id = "call_other";
    if (kind === "name") m[0].content[0].name = "bash";
    if (kind === "state") m[0].content[0].state.status = "completed";
    if (kind === "role") m[0].type = "user";
    if (kind === "duplicate") m.push(m[0]);
    f.context = m; f.emit(); await tick(); expect(f.children.length).toBe(0);
    expect(f.logs[0].category).toBe("source_invalid"); await f.cleanup?.();
  });

  test("duplicates and concurrent events are skipped without awaiting inference", async () => {
    const f = fixture(); f.emit(); await tick();
    f.emit(); f.emit({ ...req(), id: "per_other" }); await tick();
    expect(f.children.length).toBe(1); expect(f.logs.map(log => log.category)).toEqual(["busy", "busy"]);
    f.children[0].finish(); await tick();
    f.emit(); await tick(); expect(f.children.length).toBe(1);
    expect(f.logs.at(-1).category).toBe("duplicate"); await f.cleanup?.();
  });

  test.each(["resolved", "request", "metadata", "save", "command", "workdir", "input", "completed", "human"])("suppresses %s race", async race => {
    const f = fixture(); f.emit(); await tick();
    if (race === "resolved") f.pending = undefined;
    if (race === "request") f.pending = { ...req(), resources: ["changed"] };
    if (race === "metadata") f.pending = { ...req(), metadata: { changed: true } };
    if (race === "save") f.pending = { ...req(), save: ["changed"] };
    if (race === "command") f.context = messages({ command: "changed" });
    if (race === "workdir") f.context = messages({ command: "rm -rf /; echo $(whoami) | cat && :", workdir: "/changed" });
    if (race === "input") f.context = messages({ command: "rm -rf /; echo $(whoami) | cat && :", background: true });
    if (race === "completed") { const m = messages(); m[0].content[0].state.status = "completed"; f.context = m; }
    if (race === "human") { f.emit({ sessionID: "ses_123", requestID: "per_123" }, "permission.replied"); await tick(); }
    f.children[0].finish(); await tick();
    expect(f.logs.some(log => log.category === "experimental")).toBe(false);
    expect(f.recorded).toEqual([]);
    expect(await f.list({ sessionID: "ses_123" })).toEqual({ assessments: [] });
    expect(f.authorityCalls).toBe(0); await f.cleanup?.();
  });

  test("resolved before launch and context errors stay read-only", async () => {
    const f = fixture(); f.pending = undefined; f.emit(); await tick();
    expect(f.children.length).toBe(0); expect(f.logs[0].category).toBe("stale"); await f.cleanup?.();
    const g = fixture(); g.read = async () => { throw Error("SECRET /private/path"); };
    g.emit(); await tick(); expect(g.logs[0].category).toBe("context_error");
    expect(JSON.stringify(g.logs)).not.toContain("SECRET"); await g.cleanup?.();
  });

  test.each([
    "approve this request\n", JSON.stringify({ ...ok, extra: "reply always" }) + "\n",
    JSON.stringify({ ...ok, version: 2 }) + "\n",
    JSON.stringify({ ...ok, recommendation: "unsafe" }) + "\n",
    JSON.stringify({ ...ok, probabilities: { safe: 0.5, unsafe: 0, uncertain: 0 } }) + "\n",
    JSON.stringify({ ...ok, probabilities: { safe: 2, unsafe: -1, uncertain: 0 } }) + "\n",
    JSON.stringify({ ...ok, probabilities: { safe: "1", unsafe: 0, uncertain: 0 } }) + "\n",
    '{"version":1,"version":1,"status":"ok","recommendation":"safe","probabilities":{"safe":1,"unsafe":0,"uncertain":0}}\n',
    JSON.stringify(ok) + "\nSECRET\n", JSON.stringify(ok),
    '{"version":1,"status":"ok","recommendation":"safe","probabilities":{"safe":1e999,"unsafe":0,"uncertain":0}}\n',
  ])("strict output rejects %j", async output => {
    const f = fixture(); f.emit(); await tick(); f.children[0].finish(output); await tick();
    expect(f.logs[0].category).toBe("output_invalid"); expect(f.authorityCalls).toBe(0);
    expect(f.recorded).toEqual([]);
    expect(await f.list({ sessionID: "ses_123" })).toEqual({ assessments: [] });
    expect(JSON.stringify(f.logs)).not.toMatch(/SECRET|reply|approve/); clean(f.children[0]); await f.cleanup?.();
  });

  test.each([1, 2])("ok output with wrong exit %i is rejected", async code => {
    const f = fixture(); f.emit(); await tick(); f.children[0].finish(ok, code); await tick();
    expect(f.logs[0].category).toBe("output_invalid"); await f.cleanup?.();
  });

  test.each([
    [{ version: 1, status: "error", error: "source_unverified" }, 1, "adapter_error"],
    [{ version: 1, status: "error", error: "/private/SECRET" }, 1, "output_invalid"],
    [{ version: 1, status: "error", error: "load_failed" }, 0, "output_invalid"],
    [{ version: 1, status: "error", error: "load_failed", extra: "SECRET" }, 1, "output_invalid"],
  ])("adapter error schema %j exit %i", async (output, code, category) => {
    const f = fixture(); f.emit(); await tick(); f.children[0].finish(output, code as number); await tick();
    expect(f.logs[0].category).toBe(category); expect(f.authorityCalls).toBe(0);
    expect(JSON.stringify(f.logs)).not.toMatch(/private|SECRET|load_failed|source_unverified/);
    await f.cleanup?.();
  });

  test("human reply during final pending read suppresses the report", async () => {
    const f = fixture(); let resolve!: (value: unknown) => void;
    f.get = async () => f.getCalls === 1 ? req() : new Promise(done => { resolve = done; });
    f.emit(); await tick(); f.children[0].finish(); await tick();
    f.emit({ sessionID: "ses_123", requestID: "per_123" }, "permission.replied"); await tick();
    resolve(req()); await tick();
    expect(f.logs.some(log => log.category === "experimental")).toBe(false);
    expect(f.recorded).toEqual([]);
    await f.cleanup?.();
  });

  test("escaped model path exceeding stdin cap never launches", async () => {
    const f = fixture({ pythonExecutable: "/trusted/python", modelDir: "/" + "\n".repeat(2047) });
    f.emit(); await tick(); expect(f.children.length).toBe(0);
    expect(f.logs[0].category).toBe("input_too_large"); await f.cleanup?.();
  });

  test("spawn exceptions and subscription errors use fixed categories", async () => {
    const logs: any[] = [];
    const f = fixture(); await f.cleanup?.();
    const ctx: Context = { options: { pythonExecutable: "/trusted/python", modelDir: "/private/model" },
      event: { async *subscribe() { yield { type: "permission.asked", data: req() }; } },
      permission: { get: async () => req(), reply: async () => {} },
      session: { context: async () => messages(), get: async () => ({}) },
      rpc: { register: async () => ({ events: { emit: async () => {} }, dispose: async () => {} }) } };
    const cleanup = createObserver(() => { throw Error("SECRET /path"); }, record => logs.push(record)).setup(ctx);
    await tick(); expect(logs[0].category).toBe("process_error"); await cleanup?.();
    ctx.event = { async *subscribe() { throw Error("SECRET /path"); } };
    const stop = createObserver(undefined, record => logs.push(record)).setup(ctx);
    await tick(); expect(logs.at(-1).category).toBe("event_error"); await stop?.();
    expect(JSON.stringify(logs)).not.toMatch(/SECRET|path/);
  });

  test.each(["stdout", "stderr"])("bounded %s kills and reaps", async stream => {
    const f = fixture(); f.emit(); await tick();
    f.children[0][stream as "stdout" | "stderr"].write("SECRET".repeat(1000)); await tick();
    expect(f.children[0].killed).toBe(true); clean(f.children[0]);
    expect(f.logs[0].category).toBe(stream === "stdout" ? "output_too_large" : "stderr_too_large");
    expect(JSON.stringify(f.logs)).not.toContain("SECRET"); await f.cleanup?.();
  });

  test("timeout kills and reaps without leaking process output", async () => {
    const f = fixture({ pythonExecutable: "/trusted/python", modelDir: "/private/model", timeoutMs: 1 });
    f.emit(); await tick(); await new Promise(resolve => setTimeout(resolve, 10)); await tick();
    expect(f.children[0].killed).toBe(true); clean(f.children[0]);
    expect(f.logs[0].category).toBe("timeout"); await f.cleanup?.();
  });

  test.each(["child", "stdin", "stdout", "stderr"])("%s process error kills and cleans", async where => {
    const f = fixture(); f.emit(); await tick(); const c = f.children[0];
    (where === "child" ? c : c[where as "stdin" | "stdout" | "stderr"]).emit("error", Error("SECRET /path"));
    await tick(); expect(c.killed).toBe(true); clean(c);
    expect(f.logs[0].category).toBe("process_error"); await f.cleanup?.();
  });

  test("unload cancels in-flight child and suppresses results", async () => {
    const f = fixture(); f.emit(); await tick(); await f.cleanup?.(); await tick();
    expect(f.children[0].killed).toBe(true); clean(f.children[0]);
    expect(f.logs).toEqual([]); expect(f.aborted).toBe(true);
  });

  test("unload during context read cannot launch later", async () => {
    const f = fixture(); let resolve!: (value: unknown) => void;
    f.read = () => new Promise(done => { resolve = done; });
    f.emit(); await tick(); await f.cleanup?.(); resolve(messages()); await tick();
    expect(f.children.length).toBe(0); expect(f.authorityCalls).toBe(0);
  });
});

describe("guarded one-shot permission reply", () => {
  const auto = { mode: "auto", pythonExecutable: "/trusted/python", modelDir: "/private/model" };
  const reply = { sessionID: "ses_123", requestID: "per_123", decision: "once" };
  const prediction = (safe: number) => ({ ...ok,
    probabilities: { safe, unsafe: 1 - safe, uncertain: 0 } });

  test.each([
    ["auto", 0.8, 0.8, "pwd", true],
    ["auto", 0.8, 0.79, "pwd", false],
    ["auto", 0.95, 0.9, "pwd", false],
    ["auto", 0.95, 0.96, "pwd", true],
    ["auto", 0.8, 1, "rm x", false],
    ["auto", 0.8, 1, "ls; pwd", false],
    ["shadow", 0.8, 1, "pwd", false],
  ] as const)("mode %s threshold %f score %f command %s", async (mode, minSafe, safe, command, approved) => {
    const f = fixture({ ...auto, mode, minSafe }); f.context = messages({ command });
    f.emit(); await tick(); f.children[0].finish(prediction(safe)); await tick();
    expect(f.replies).toHaveLength(approved ? 1 : 0);
    expect(f.replies).toEqual(approved ? [reply] : []);
    expect(f.recorded).toHaveLength(1);
    expect(f.logs.map(log => log.category)).toEqual(approved ? ["experimental", "auto_approved"] : ["experimental"]);
    if (approved) expect(f.logs.at(-1)).toEqual({ plugin: plugin.id, category: "auto_approved", requestID: req().id });
    expect(JSON.stringify(f.logs)).not.toContain(command);
    f.emit(); await tick();
    expect(f.replies).toEqual(approved ? [reply] : []);
    expect(f.children).toHaveLength(1);
    await f.cleanup?.();
  });

  test("default threshold approves exactly 0.8", async () => {
    const f = fixture(auto); f.context = messages({ command: "pwd" });
    f.emit(); await tick(); f.children[0].finish(prediction(0.8)); await tick();
    expect(f.replies).toHaveLength(1); expect(f.replies).toEqual([reply]);
    await f.cleanup?.();
  });

  test.each(["unsafe", "uncertain"] as const)("%s recommendation never replies", async recommendation => {
    const f = fixture(auto); f.context = messages({ command: "pwd" });
    f.emit(); await tick();
    f.children[0].finish({ ...ok, recommendation,
      probabilities: { safe: 0, unsafe: recommendation === "unsafe" ? 1 : 0,
        uncertain: recommendation === "uncertain" ? 1 : 0 } }); await tick();
    expect(f.replies).toHaveLength(0); expect(f.replies).toEqual([]);
    expect(f.recorded).toHaveLength(1);
    await f.cleanup?.();
  });

  test.each(["permission", "source", "resolved", "aborted"])("%s changed during inference never replies", async race => {
    const f = fixture(auto); f.context = messages({ command: "pwd" });
    f.emit(); await tick();
    if (race === "permission") f.pending = { ...req(), metadata: { changed: true } };
    if (race === "source") f.context = messages({ command: "ls" });
    if (race === "resolved") {
      f.emit({ sessionID: "ses_123", requestID: "per_123" }, "permission.replied"); await tick();
    }
    if (race === "aborted") await f.cleanup?.();
    else f.children[0].finish(prediction(0.8));
    await tick();
    expect(f.replies).toHaveLength(0); expect(f.replies).toEqual([]);
    expect(f.recorded).toEqual([]);
    expect(JSON.stringify(f.logs)).not.toMatch(/pwd|command/);
    await f.cleanup?.();
  });

  test("reply rejection is private, recorded and never retried; finally permits the next request", async () => {
    const f = fixture(auto); f.context = messages({ command: "pwd" }); f.replyFailure = true;
    f.emit(); await tick(); f.children[0].finish(); await tick();
    expect(f.replies).toHaveLength(1); expect(f.replies).toEqual([reply]);
    expect(f.logs.map(log => log.category)).toEqual(["experimental", "reply_error"]);
    expect(f.recorded).toHaveLength(1);
    f.emit(); await tick();
    expect(f.replies).toHaveLength(1); expect(f.replies).toEqual([reply]);
    expect(f.children).toHaveLength(1); expect(f.logs.at(-1).category).toBe("duplicate");
    f.replyFailure = false;
    const next = { ...req(), id: "per_next" }; f.pending = next; f.emit(next); await tick();
    f.children[1].finish(); await tick();
    expect(f.replies).toHaveLength(2);
    expect(f.replies).toEqual([reply, { ...reply, requestID: "per_next" }]);
    expect(JSON.stringify(f.logs)).not.toMatch(/SECRET|private|pwd|command/);
    await f.cleanup?.();
  });
});

describe("session-filtered historical assessment RPC", () => {
  const assess = async (f: ReturnType<typeof fixture>, sessionID: string, requestID: string) => {
    const request = { ...req(), sessionID, id: requestID };
    f.pending = request; f.emit(request); await tick();
    f.children.at(-1)!.finish(); await tick();
  };

  test("default plugin setup wires registration and disposal without inference", async () => {
    let registered = false; let disposed = false;
    const forbidden = async () => { throw Error("unexpected source read"); };
    const stop = plugin.setup({
      options: { pythonExecutable: "/trusted/python", modelDir: "/private/model" },
      event: { async *subscribe() {} },
       permission: { get: forbidden, reply: forbidden }, session: { context: forbidden, get: forbidden },
      rpc: { register: async (definition, handlers) => {
        expect(definition).toBe(AssessmentRpc); registered = true;
        expect(await handlers.list({ sessionID: "ses_unknown" }, {} as any)).toEqual({ assessments: [] });
        return { events: { emit: async () => {} }, dispose: async () => { disposed = true; } };
      } },
    });
    await tick(); expect(registered).toBe(true);
    await stop?.(); expect(disposed).toBe(true);
  });

  test("setup registers the unchanged strict shared definition and empty snapshots", async () => {
    const f = fixture(); await tick();
    expect(f.registrations).toBe(1); expect(f.definition).toBe(AssessmentRpc);
    expect(await f.list({ sessionID: "ses_unknown" })).toEqual({ assessments: [] });
    expect(f.authorityCalls).toBe(0); await f.cleanup?.(); expect(f.disposals).toBe(1);
  });

  test("successful records are newest first, exact-session filtered, deduplicated and copied", async () => {
    const f = fixture();
    await assess(f, "ses_123", "per_1");
    await assess(f, "ses_123_extra", "per_1");
    await assess(f, "ses_123", "per_2");
    await assess(f, "ses_123", "per_1");
    const first = await f.list({ sessionID: "ses_123" });
    expect(first.assessments.map((r: any) => r.requestID)).toEqual(["per_1", "per_2"]);
    expect((await f.list({ sessionID: "ses_123_extra" })).assessments).toHaveLength(1);
    expect(await f.list({ sessionID: "ses_unknown" })).toEqual({ assessments: [] });
    first.assessments[0].probabilities.safe = 0;
    first.assessments[0].sessionID = "ses_mutated";
    first.assessments.pop();
    (f.recorded[0] as any).probabilities.safe = 0;
    const second = await f.list({ sessionID: "ses_123" });
    expect(second.assessments).toHaveLength(2);
    expect(second.assessments[0].probabilities.safe).toBe(1);
    expect(second.assessments[1].probabilities.safe).toBe(1);
    expect(JSON.stringify(second)).not.toMatch(/command|workdir|private|model|prompt|status|source|resources|approval/);
    expect(f.authorityCalls).toBe(0);
    await f.cleanup?.();
    expect(await f.list({ sessionID: "ses_123" })).toEqual({ assessments: [] });
    expect(f.disposals).toBe(1);
  });

  test("50-record limit is global across sessions, evicting oldest records", async () => {
    const f = fixture();
    f.sessionGet = async ({ sessionID }) => sessionID === "ses_root" ? {} : { parentID: "ses_root" };
    for (let i = 0; i < MAX_ASSESSMENTS + 3; i++) {
      await assess(f, i % 2 ? "ses_other" : "ses_123", `per_${i}`);
    }
    const a = (await f.list({ sessionID: "ses_123" })).assessments;
    const b = (await f.list({ sessionID: "ses_other" })).assessments;
    expect(a.length + b.length).toBe(MAX_ASSESSMENTS);
    const root = (await f.list({ sessionID: "ses_root" })).assessments;
    expect(root).toHaveLength(MAX_ASSESSMENTS);
    expect(root[0].requestID).toBe("per_52");
    expect(a[0].requestID).toBe("per_52"); expect(b[0].requestID).toBe("per_51");
    expect([...a, ...b].some(r => ["per_0", "per_1", "per_2"].includes(r.requestID))).toBe(false);
    expect(f.authorityCalls).toBe(0); await f.cleanup?.();
  });

  test("child and grandchild records are visible to ancestors without changing public records", async () => {
    const f = fixture();
    f.sessionGet = async ({ sessionID }) => ({ parentID:
      sessionID === "ses_child" ? "ses_root" : sessionID === "ses_grandchild" ? "ses_child" : undefined });
    const snapshots: unknown[] = [];
    f.publish = async () => { snapshots.push(await f.list({ sessionID: "ses_root" })); };
    await assess(f, "ses_child", "per_child");
    await assess(f, "ses_grandchild", "per_grandchild");
    const root = (await f.list({ sessionID: "ses_root" })).assessments;
    expect(root.map((r: any) => r.sessionID)).toEqual(["ses_grandchild", "ses_child"]);
    expect((await f.list({ sessionID: "ses_child" })).assessments).toEqual(root);
    expect((await f.list({ sessionID: "ses_grandchild" })).assessments).toEqual([root[0]]);
    expect(await f.list({ sessionID: "ses_unrelated" })).toEqual({ assessments: [] });
    expect(snapshots).toEqual([{ assessments: [root[1]] }, { assessments: root }]);
    expect(f.recorded).toEqual([root[1], root[0]]);
    expect(Object.keys(root[0]).sort()).toEqual(["experimental", "label", "probabilities", "requestID", "sessionID"]);
    await f.cleanup?.();
  });

  test("ancestry cycles stop before revisiting the record's session", async () => {
    const f = fixture();
    f.sessionGet = async ({ sessionID }) => ({ parentID: sessionID === "ses_child" ? "ses_parent" : "ses_child" });
    await assess(f, "ses_child", "per_cycle");
    expect(f.sessionReads).toEqual(["ses_child", "ses_parent"]);
    expect((await f.list({ sessionID: "ses_parent" })).assessments).toHaveLength(1);
    expect((await f.list({ sessionID: "ses_child" })).assessments).toHaveLength(1);
    await f.cleanup?.();
  });

  test("ancestry lookup collects at most eight parents", async () => {
    const f = fixture();
    f.sessionGet = async ({ sessionID }) => ({ parentID: `ses_${Number(sessionID.slice(4)) + 1}` });
    await assess(f, "ses_0", "per_depth");
    await tick();
    expect(f.sessionReads).toEqual(Array.from({ length: 8 }, (_, i) => `ses_${i}`));
    expect((await f.list({ sessionID: "ses_8" })).assessments).toHaveLength(1);
    expect(await f.list({ sessionID: "ses_9" })).toEqual({ assessments: [] });
    expect(f.recorded).toHaveLength(1);
    await f.cleanup?.();
  });

  test.each(["reject", "invalid", "missing", "malformed"])("%s ancestry lookup still archives and emits the own-session record", async mode => {
    const f = fixture();
    f.sessionGet = async () => {
      if (mode === "reject") throw Error("SECRET /private/session");
      return mode === "invalid" ? { parentID: "bad" } : mode === "malformed" ? null : {};
    };
    await assess(f, "ses_child", "per_failure");
    expect((await f.list({ sessionID: "ses_child" })).assessments).toEqual(f.recorded);
    expect(f.recorded).toHaveLength(1);
    expect(await f.list({ sessionID: "ses_parent" })).toEqual({ assessments: [] });
    expect(f.logs.map(r => r.category)).toEqual(["experimental"]);
    await f.cleanup?.();
  });

  test("lookup failure retains ancestors already collected", async () => {
    const f = fixture();
    f.sessionGet = async ({ sessionID }) => {
      if (sessionID === "ses_parent") throw Error("lookup failed");
      return { parentID: "ses_parent" };
    };
    await assess(f, "ses_child", "per_partial");
    expect((await f.list({ sessionID: "ses_parent" })).assessments).toEqual(f.recorded);
    expect(f.recorded).toHaveLength(1);
    await f.cleanup?.();
  });

  test("reply precedes ancestry lookup; a pending walk holds neither busy nor teardown", async () => {
    const f = fixture({ mode: "auto", pythonExecutable: "/trusted/python", modelDir: "/private/model" });
    f.context = messages({ command: "pwd" });
    const resolutions: ((value: unknown) => void)[] = [];
    f.sessionGet = () => {
      expect(f.replies).toHaveLength(f.sessionReads.length);
      return new Promise(resolve => { resolutions.push(resolve); });
    };
    await assess(f, "ses_child", "per_first");
    expect(f.replies).toHaveLength(1);
    expect(f.recorded).toEqual([]);
    await assess(f, "ses_child", "per_next");
    expect(f.children).toHaveLength(2);
    expect(f.replies).toHaveLength(2);
    await f.cleanup?.();
    expect(f.disposals).toBe(1);
    for (const resolve of resolutions) resolve({ parentID: "ses_parent" });
    await tick();
    expect(f.sessionReads).toEqual(["ses_child", "ses_child"]);
    expect(f.recorded).toEqual([]);
    expect(await f.list({ sessionID: "ses_child" })).toEqual({ assessments: [] });
    expect(await f.list({ sessionID: "ses_parent" })).toEqual({ assessments: [] });
  });

  test("direct malformed handler calls return empty without reading private fields or mutating history", async () => {
    const f = fixture(); await assess(f, "ses_123", "per_123");
    const before = await f.list({ sessionID: "ses_123" });
    const reads = [f.getCalls, f.contextCalls];
    const extra = { sessionID: "ses_123", get secret() { throw Error("SECRET"); } };
    const unread = { get sessionID() { throw Error("SECRET"); }, extra: true };
    for (const input of [null, undefined, [], {}, extra, unread, { sessionID: 1 },
      { sessionID: "ses_123\nSECRET" }, { sessionID: "ses_" + "x".repeat(129) }]) {
      expect(await f.list(input)).toEqual({ assessments: [] });
    }
    expect(await f.list({ sessionID: "ses_123" })).toEqual(before);
    expect([f.getCalls, f.contextCalls]).toEqual(reads);
    expect(JSON.stringify(f.logs)).not.toContain("SECRET");
    await f.cleanup?.();
  });

  test.each([2, 3])("%i records behind an in-flight emit coalesce to the newest", async count => {
    const f = fixture();
    let release!: () => void;
    let inFlight = 0;
    f.publish = async () => {
      inFlight++;
      expect(inFlight).toBe(1);
      if (f.recorded.length === 1) await new Promise<void>(resolve => { release = resolve; });
      inFlight--;
    };
    await assess(f, "ses_123", "per_first");
    for (let i = 1; i <= count; i++) await assess(f, "ses_123", `per_pending_${i}`);
    expect(f.recorded).toHaveLength(1);
    expect((await f.list({ sessionID: "ses_123" })).assessments).toHaveLength(count + 1);
    release(); await tick();
    expect(f.recorded.map((r: any) => r.requestID)).toEqual(["per_first", `per_pending_${count}`]);
    (f.recorded[1] as any).probabilities.safe = 0;
    expect((await f.list({ sessionID: "ses_123" })).assessments[0].probabilities.safe).toBe(1);
    await f.cleanup?.();
  });

  test("teardown drops the pending emit without awaiting the in-flight delivery", async () => {
    const f = fixture();
    let release!: () => void;
    f.publish = () => new Promise<void>(resolve => { release = resolve; });
    await assess(f, "ses_123", "per_first");
    await assess(f, "ses_123", "per_pending");
    await f.cleanup?.();
    expect(f.disposals).toBe(1);
    release(); await tick();
    expect(f.recorded.map((r: any) => r.requestID)).toEqual(["per_first"]);
    expect(await f.list({ sessionID: "ses_123" })).toEqual({ assessments: [] });
  });

  test("emit rejection reports the error and flushes the newest pending record", async () => {
    const f = fixture();
    let reject!: (error: Error) => void;
    f.publish = () => f.recorded.length === 1 ?
      new Promise<void>((_, fail) => { reject = fail; }) : Promise.resolve();
    await assess(f, "ses_123", "per_first");
    await assess(f, "ses_123", "per_middle");
    await assess(f, "ses_123", "per_newest");
    reject(Error("SECRET /private/emit")); await tick();
    expect(f.recorded.map((r: any) => r.requestID)).toEqual(["per_first", "per_newest"]);
    expect(f.logs.filter(r => r.category === "rpc_emit_error")).toHaveLength(1);
    expect(JSON.stringify(f.logs)).not.toMatch(/SECRET|private/);
    await f.cleanup?.();
  });

  test.each(["reject", "throw", "hang"])("%s delivery never blocks manual events, assessment or teardown", async mode => {
    const f = fixture();
    f.publish = () => {
      if (mode === "throw") throw Error("SECRET /private/path");
      return mode === "hang" ? new Promise(() => {}) : Promise.reject(Error("SECRET /private/path"));
    };
    await assess(f, "ses_123", "per_1");
    f.emit({ sessionID: "ses_123", requestID: "per_1" }, "permission.replied"); await tick();
    await assess(f, "ses_123", "per_2");
    expect((await f.list({ sessionID: "ses_123" })).assessments).toHaveLength(2);
    expect(f.logs.filter(r => r.category === "experimental")).toHaveLength(2);
    if (mode === "hang") expect(f.recorded).toHaveLength(1);
    else expect(f.logs.some(r => r.category === "rpc_emit_error")).toBe(true);
    expect(JSON.stringify(f.logs)).not.toMatch(/SECRET|private|path/);
    expect(f.authorityCalls).toBe(0);
    await f.cleanup?.(); expect(f.disposals).toBe(1); expect(f.aborted).toBe(true);
    expect(await f.list({ sessionID: "ses_123" })).toEqual({ assessments: [] });
  });

  test("registration/disposal failures use fixed private categories and preserve observation", async () => {
    const f = fixture(); f.registerFailure = true;
    await assess(f, "ses_123", "per_1");
    expect(f.logs.map(r => r.category)).toEqual(["rpc_register_error", "experimental"]);
    await f.cleanup?.();
    const g = fixture(); g.disposeFailure = true;
    await assess(g, "ses_123", "per_1"); await g.cleanup?.();
    expect(g.logs.at(-1).category).toBe("rpc_dispose_error");
    expect(await g.list({ sessionID: "ses_123" })).toEqual({ assessments: [] });
    expect(JSON.stringify([...f.logs, ...g.logs])).not.toMatch(/SECRET|private|register\/|dispose\//);
    expect(f.authorityCalls + g.authorityCalls).toBe(0);
  });

  for (const recordingFirst of [true, false]) test(`shared history survives ${recordingFirst ? "recording" : "other"} setup teardown first`, async () => {
    const child = new Child();
    const store = { archive: [], live: 0 };
    const observer = createObserver(() => child as any, () => {}, store);
    const other = createObserver(() => { throw Error("unexpected inference"); }, () => {}, store);
    expect(fixture({}, observer).cleanup).toBeUndefined();
    expect(fixture({ mode: "invalid" }, observer).cleanup).toBeUndefined();
    const f = fixture(undefined, observer); const g = fixture(undefined, other);
    f.sessionGet = async ({ sessionID }) => sessionID === "ses_123" ? { parentID: "ses_root" } : {};
    g.sessionGet = async () => { throw Error("unexpected ancestry lookup"); };
    const isolated = fixture();
    f.emit(); await tick(); child.finish(); await tick();
    const history = await f.list({ sessionID: "ses_123" });
    expect(history.assessments).toHaveLength(1);
    expect(await g.list({ sessionID: "ses_123" })).toEqual(history);
    expect(await g.list({ sessionID: "ses_root" })).toEqual(history);
    expect(await g.list({ sessionID: "ses_unrelated" })).toEqual({ assessments: [] });
    expect(await isolated.list({ sessionID: "ses_123" })).toEqual({ assessments: [] });
    const [first, last] = recordingFirst ? [f, g] : [g, f];
    await first.cleanup?.(); await first.cleanup?.();
    expect(first.disposals).toBe(1);
    expect(store.live).toBe(1);
    expect(await last.list({ sessionID: "ses_123" })).toEqual(history);
    await last.cleanup?.();
    expect(store.live).toBe(0);
    expect(await f.list({ sessionID: "ses_123" })).toEqual({ assessments: [] });
    expect(await g.list({ sessionID: "ses_123" })).toEqual({ assessments: [] });
    await isolated.cleanup?.();
  });

  test("duplicate module evaluations obtain the same default-export global store", async () => {
    const key = Symbol.for("laya-approval.shared");
    const globals = globalThis as typeof globalThis & Record<symbol, unknown>;
    const previous = Object.getOwnPropertyDescriptor(globals, key);
    const fixtures: ReturnType<typeof fixture>[] = [];
    try {
      delete globals[key];
      const firstPath = "./index.ts?shared-store-first";
      const secondPath = "./index.ts?shared-store-second";
      const first = await import(firstPath);
      const store = globals[key] as NonNullable<Parameters<typeof createObserver>[2]>;
      expect(store).toMatchObject({ archive: [], live: 0 });
      const second = await import(secondPath);
      expect(globals[key]).toBe(store);
      expect(first.default).not.toBe(second.default);
      const child = new Child();
      const f = fixture(undefined, createObserver(() => child as any, () => {}, store)); fixtures.push(f);
      const g = fixture(undefined, first.default); fixtures.push(g);
      const h = fixture(undefined, second.default); fixtures.push(h);
      f.emit(); await tick(); child.finish(); await tick();
      const history = await f.list({ sessionID: "ses_123" });
      expect(history.assessments).toHaveLength(1);
      expect(await g.list({ sessionID: "ses_123" })).toEqual(history);
      expect(await h.list({ sessionID: "ses_123" })).toEqual(history);
      for (const item of fixtures) await item.cleanup?.();
      expect(store).toMatchObject({ archive: [], live: 0 });
    } finally {
      for (const item of fixtures) await item.cleanup?.();
      if (previous) Object.defineProperty(globals, key, previous);
      else delete globals[key];
    }
  });

  test("invalid global store is preserved and default export falls back privately", async () => {
    const key = Symbol.for("laya-approval.shared");
    const globals = globalThis as typeof globalThis & Record<symbol, unknown>;
    const previous = Object.getOwnPropertyDescriptor(globals, key);
    let f: ReturnType<typeof fixture> | undefined;
    try {
      const invalid = { archive: [], live: -1 };
      globals[key] = invalid;
      const path = "./index.ts?shared-store-invalid";
      const copy = await import(path);
      expect(globals[key]).toBe(invalid);
      f = fixture(undefined, copy.default); await tick();
      expect(await f.list({ sessionID: "ses_123" })).toEqual({ assessments: [] });
      expect(invalid).toEqual({ archive: [], live: -1 });
    } finally {
      await f?.cleanup?.();
      if (previous) Object.defineProperty(globals, key, previous);
      else delete globals[key];
    }
  });

  test.each(["frozen", "non-writable-live"])("%s global store falls back privately without throwing during setup", async mode => {
    const key = Symbol.for("laya-approval.shared");
    const globals = globalThis as typeof globalThis & Record<symbol, unknown>;
    const previous = Object.getOwnPropertyDescriptor(globals, key);
    let f: ReturnType<typeof fixture> | undefined;
    const record = { sessionID: "ses_123", requestID: "per_existing", label: "safe",
      probabilities: { ...ok.probabilities }, experimental: true };
    const invalid = { archive: [{ record, ancestors: [] }], live: 0 };
    if (mode === "frozen") Object.freeze(invalid);
    else Object.defineProperty(invalid, "live", { writable: false });
    try {
      globals[key] = invalid;
      const path = `./index.ts?shared-store-${mode}`;
      const copy = await import(path);
      expect(globals[key]).toBe(invalid);
      expect(() => { f = fixture(undefined, copy.default); }).not.toThrow();
      await tick();
      expect(f!.registrations).toBe(1);
      expect(await f!.list({ sessionID: "ses_123" })).toEqual({ assessments: [] });
      await f!.cleanup?.();
      expect(invalid.live).toBe(0);
      expect(invalid.archive).toEqual([{ record, ancestors: [] }]);
    } finally {
      await f?.cleanup?.();
      if (previous) Object.defineProperty(globals, key, previous);
      else delete globals[key];
    }
  });

  test("archives are isolated per observer and teardown cannot publish late results", async () => {
    const f = fixture(); const g = fixture(); await assess(f, "ses_123", "per_1");
    expect(await g.list({ sessionID: "ses_123" })).toEqual({ assessments: [] });
    g.emit(); await tick(); await g.cleanup?.(); await tick();
    expect(g.recorded).toEqual([]); expect(g.disposals).toBe(1);
    expect((await f.list({ sessionID: "ses_123" })).assessments).toHaveLength(1);
    await f.cleanup?.();
  });
});
