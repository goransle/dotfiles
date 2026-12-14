import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import type { RpcDomain, RpcRegistration } from "@opencode/plugin/promise/rpc";
import { AssessmentRpc, MAX_ASSESSMENTS, parseAssessmentListInput,
  parseAssessmentRecord, type AssessmentRecord } from "./rpc";
import { isAutoApprovable } from "./safety";

// Narrow V2.0.26 Promise interfaces.
export interface Context {
  options?: unknown;
  event: { subscribe(options: { signal: AbortSignal }): AsyncIterable<unknown> };
  permission: {
    get(input: { sessionID: string; requestID: string }): Promise<unknown>;
    reply(input: { sessionID: string; requestID: string; decision: "once" | "always" | "reject"; message?: string }): Promise<void>;
  };
  session: {
    context(input: { sessionID: string }): Promise<unknown>;
    get(input: { sessionID: string }): Promise<unknown>;
  };
  rpc: Pick<RpcDomain, "register">;
}
type ObjectValue = Record<string, unknown>;
type Options = { mode: "shadow" | "auto"; minSafe: number; pythonExecutable: string; modelDir: string; timeoutMs: number };
type Request = {
  id: string; sessionID: string; action: "shell"; resources: string[];
  source: { type: "tool"; messageID: string; id: string };
  fingerprint: string;
};
type Source = { command: string; workdir?: string; fingerprint: string };
const labels = ["safe", "unsafe", "uncertain"] as const;
type Label = typeof labels[number];
type Result = { recommendation: Label; probabilities: Record<Label, number> };
const adapterErrors = new Set([
  "input_invalid", "input_too_large", "model_path_invalid", "source_unverified",
  "runtime_unavailable", "load_failed", "api_incompatible", "context_invalid",
  "predict_failed", "result_invalid", "internal_error",
]);
class Failure extends Error {}
const object = (value: unknown): value is ObjectValue =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const id = (value: unknown, prefix = ""): value is string =>
  typeof value === "string" && value.length <= 128 &&
  /^[A-Za-z0-9_-]+$/.test(value) && value.startsWith(prefix);
const absolute = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 2048 &&
  !value.includes("\0") && isAbsolute(value);
const keys = (value: ObjectValue, expected: string[]) =>
  Object.keys(value).length === expected.length && expected.every(key => Object.hasOwn(value, key));

function options(value: unknown): Options | undefined {
  const input = value === undefined ? {} : value;
  if (!object(input) || Object.keys(input).some(key =>
    !["mode", "pythonExecutable", "modelDir", "timeoutMs", "minSafe"].includes(key)) ||
    (input.mode !== undefined && input.mode !== "shadow" && input.mode !== "auto") ||
    (input.minSafe !== undefined && (typeof input.minSafe !== "number" ||
      !Number.isFinite(input.minSafe) || input.minSafe <= 0.5 || input.minSafe > 1)) ||
    (input.pythonExecutable !== undefined && !absolute(input.pythonExecutable)) ||
    (input.modelDir !== undefined && !absolute(input.modelDir)) ||
    (input.timeoutMs !== undefined && (!Number.isInteger(input.timeoutMs) ||
      (input.timeoutMs as number) < 1 || (input.timeoutMs as number) > 30000))) {
    throw new Failure("options_invalid");
  }
  if (!absolute(input.pythonExecutable) || !absolute(input.modelDir)) return;
  return { mode: input.mode === "auto" ? "auto" : "shadow",
    minSafe: (input.minSafe as number | undefined) ?? 0.8,
    pythonExecutable: input.pythonExecutable, modelDir: input.modelDir,
    timeoutMs: (input.timeoutMs as number | undefined) ?? 15000 };
}

function request(value: unknown): Request | undefined {
  if (!object(value) || !id(value.id, "per") || !id(value.sessionID, "ses_") ||
    value.action !== "shell" || !Array.isArray(value.resources) ||
    value.resources.length > 128 || !value.resources.every(resource =>
      typeof resource === "string" && resource.length <= 4096) ||
    (value.save !== undefined && (!Array.isArray(value.save) || value.save.length > 128 ||
      !value.save.every(item => typeof item === "string" && item.length <= 4096))) ||
    (value.message !== undefined && (typeof value.message !== "string" || value.message.length > 4096)) ||
    (value.metadata !== undefined && !object(value.metadata)) ||
    !object(value.source) || !keys(value.source, ["type", "messageID", "id"]) ||
    value.source.type !== "tool" || !id(value.source.messageID, "msg_") ||
    !id(value.source.id)) return;
  const fingerprint = JSON.stringify(value);
  if (fingerprint.length > 16384) return;
  // Copy the relevant fields so later mutations cannot change our snapshot.
  return { id: value.id, sessionID: value.sessionID, action: "shell",
    resources: [...value.resources], source: { type: "tool",
      messageID: value.source.messageID, id: value.source.id }, fingerprint };
}

function source(value: unknown, req: Request): Source | undefined {
  if (!Array.isArray(value)) return;
  const messages = value.filter(message => object(message) && message.id === req.source.messageID);
  if (messages.length !== 1) return;
  const message = messages[0];
  if (!object(message) || message.type !== "assistant" || !Array.isArray(message.content)) return;
  const parts = message.content.filter(part => object(part) && part.id === req.source.id);
  if (parts.length !== 1) return;
  const part = parts[0];
  if (!object(part) || part.type !== "tool" || part.name !== "shell" ||
    !object(part.state) || part.state.status !== "running" || !object(part.state.input)) return;
  const { command, workdir } = part.state.input;
  if (typeof command !== "string" || command.length < 1 || command.length > 128 ||
    !/^[\x00-\x7f]+$/.test(command) ||
    (workdir !== undefined && (typeof workdir !== "string" || !workdir.length ||
      workdir.length > 4096 || workdir.includes("\0")))) return;
  const fingerprint = JSON.stringify(part.state.input);
  if (fingerprint.length > 16384) return;
  return { command, ...(workdir === undefined ? {} : { workdir: workdir as string }), fingerprint };
}

function result(raw: Buffer, code: number | null, signal: string | null): Result {
  const text = raw.toString("ascii");
  if (signal || raw.some(byte => byte > 127) || !text.endsWith("\n") ||
    text.slice(0, -1).includes("\n")) throw new Failure("output_invalid");
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Failure("output_invalid"); }
  // Schema contains no arbitrary strings: count object keys to reject duplicate JSON keys.
  const keyCount = (text.match(/"(?:[^"\\]|\\.)*"\s*:/g) ?? []).length;
  if (!object(value) || value.version !== 1) throw new Failure("output_invalid");
  if (code === 1 && value.status === "error" && keys(value, ["version", "status", "error"]) &&
    keyCount === 3 && typeof value.error === "string" && adapterErrors.has(value.error)) {
    throw new Failure("adapter_error");
  }
  if (code !== 0 || value.status !== "ok" ||
    !keys(value, ["version", "status", "recommendation", "probabilities"]) || keyCount !== 7 ||
    !labels.includes(value.recommendation as Label) || !object(value.probabilities) ||
    !keys(value.probabilities, [...labels])) throw new Failure("output_invalid");
  const probabilities = value.probabilities;
  if (!labels.every(label => typeof probabilities[label] === "number" &&
    Number.isFinite(probabilities[label]) && (probabilities[label] as number) >= 0 &&
    (probabilities[label] as number) <= 1)) throw new Failure("output_invalid");
  const p = probabilities as Record<Label, number>;
  if (Math.abs(p.safe + p.unsafe + p.uncertain - 1) > 0.000151 ||
    p[value.recommendation as Label] !== Math.max(...labels.map(label => p[label]))) {
    throw new Failure("output_invalid");
  }
  return { recommendation: value.recommendation as Label,
    probabilities: { safe: p.safe, unsafe: p.unsafe, uncertain: p.uncertain } };
}

export type Spawn = (executable: string, argv: string[], options: {
  shell: false; stdio: ["pipe", "pipe", "pipe"];
}) => ChildProcessWithoutNullStreams;

function infer(config: Options, command: string, signal: AbortSignal, launch: Spawn): Promise<Result> {
  const input = JSON.stringify({ version: 1, command, model_dir: config.modelDir });
  if (Buffer.byteLength(input) > 4096) return Promise.reject(new Failure("input_too_large"));
  if (signal.aborted) return Promise.reject(new Failure("cancelled"));
  return new Promise((resolve, reject) => {
    let child: ChildProcessWithoutNullStreams;
    try {
      child = launch(config.pythonExecutable, [fileURLToPath(new URL("./infer.py", import.meta.url))],
        { shell: false, stdio: ["pipe", "pipe", "pipe"] });
    } catch { reject(new Failure("process_error")); return; }
    let failure: string | undefined;
    let stdoutBytes = 0;
    let stderrBytes = 0;
    const chunks: Buffer[] = [];
    const stop = (category: string) => {
      if (failure) return;
      failure = category;
      child.kill("SIGKILL");
    };
    const abort = () => stop("cancelled");
    const error = () => stop("process_error");
    const stdout = (data: Buffer) => {
      stdoutBytes += data.length;
      if (stdoutBytes > 4096) { stop("output_too_large"); return; }
      if (!failure) chunks.push(Buffer.from(data));
    };
    const stderr = (data: Buffer) => {
      stderrBytes += data.length;
      if (stderrBytes > 4096) stop("stderr_too_large");
    };
    const timer = setTimeout(() => stop("timeout"), config.timeoutMs);
    const close = (code: number | null, killed: string | null) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      child.removeListener("error", error);
      child.removeListener("close", close);
      child.stdin.removeListener("error", error);
      child.stdout.removeListener("error", error);
      child.stderr.removeListener("error", error);
      child.stdout.removeListener("data", stdout);
      child.stderr.removeListener("data", stderr);
      child.stdin.destroy(); child.stdout.destroy(); child.stderr.destroy();
      if (failure) { reject(new Failure(failure)); return; }
      try { resolve(result(Buffer.concat(chunks), code, killed)); }
      catch (error) { reject(error instanceof Failure ? error : new Failure("output_invalid")); }
    };
    child.on("error", error).once("close", close);
    child.stdin.on("error", error);
    child.stdout.on("error", error).on("data", stdout);
    child.stderr.on("error", error).on("data", stderr);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    try { child.stdin.end(input); } catch { error(); }
  });
}

// Dependency injection is only for tests, never an event or configuration option.
const defaultLog = (record: unknown) => console.log(record);
type AssessmentStore = {
  archive: { record: AssessmentRecord; ancestors: string[] }[];
  live: number;
};

function createStore(): AssessmentStore {
  return { archive: [], live: 0 };
}

function sharedStore(): AssessmentStore {
  try {
    const key = Symbol.for("laya-approval.shared");
    const globals = globalThis as typeof globalThis & Record<symbol, unknown>;
    if (!Object.hasOwn(globals, key)) {
      const store = createStore();
      globals[key] = store;
      return store;
    }
    const store = globals[key];
    if (object(store) && Object.isExtensible(store) &&
      Object.getOwnPropertyDescriptor(store, "live")?.writable === true &&
      Object.getOwnPropertyDescriptor(store, "archive")?.writable === true &&
      Number.isSafeInteger(store.live) && (store.live as number) >= 0 &&
      Array.isArray(store.archive) && store.archive.length <= MAX_ASSESSMENTS &&
      store.archive.every(entry => object(entry) && parseAssessmentRecord(entry.record) &&
        Array.isArray(entry.ancestors) && entry.ancestors.length <= 8 &&
        entry.ancestors.every(ancestor => id(ancestor, "ses_")))) {
      return store as AssessmentStore;
    }
  } catch { /* An unavailable or invalid global store must not prevent import. */ }
  return createStore();
}

export function createObserver(launch: Spawn = spawn, log = defaultLog, store = createStore()) {
  return {
    id: "laya-approval-shadow",
    setup(ctx: Context) {
      const report = (category: string) => log({ plugin: "laya-approval-shadow", category });
      let config: Options | undefined;
      try { config = options(ctx.options); }
      catch { report("options_invalid"); return; }
      if (!config) { report("setup_unavailable"); return; }
      store.live++;
      let disposed = false;
      const trusted = config;
      const controller = new AbortController();
      let registration: RpcRegistration<typeof AssessmentRpc> | undefined;
      let publishing = false;
      let pendingEmit: AssessmentRecord | undefined;
      const registered = Promise.resolve().then(() => ctx.rpc.register(AssessmentRpc, {
        list: async input => {
          const parsed = parseAssessmentListInput(input);
          // The framework validates the schema; direct/internal calls fail closed.
          if (!parsed) return { assessments: [] };
          return { assessments: store.archive.filter(({ record, ancestors }) =>
            record.sessionID === parsed.sessionID || ancestors.includes(parsed.sessionID))
            .map(({ record }) => parseAssessmentRecord(record)!) };
        },
      })).then(value => { registration = value; }).catch(() => {
        if (!controller.signal.aborted) report("rpc_register_error");
      });
      const emitRecord = (record: AssessmentRecord) => {
        if (!registration || controller.signal.aborted) return;
        if (publishing) { pendingEmit = record; return; }
        publishing = true;
        void Promise.resolve().then(() => {
          if (!controller.signal.aborted) return registration!.events.emit("recorded", { ...parseAssessmentRecord(record)! });
        }).catch(() => {
          if (!controller.signal.aborted) report("rpc_emit_error");
        }).finally(() => {
          publishing = false;
          const pending = pendingEmit;
          pendingEmit = undefined;
          if (pending && !controller.signal.aborted) emitRecord(pending);
        });
      };
      const recordAssessment = async (req: Request, assessment: Result) => {
        const record = parseAssessmentRecord({ sessionID: req.sessionID, requestID: req.id,
          label: assessment.recommendation, probabilities: assessment.probabilities, experimental: true });
        if (!record) { report("record_invalid"); return; }
        const ancestors: string[] = [];
        const seen = new Set([req.sessionID]);
        let sessionID = req.sessionID;
        try {
          for (let depth = 0; depth < 8 && !controller.signal.aborted; depth++) {
            const session = await ctx.session.get({ sessionID });
            if (!object(session) || !id(session.parentID, "ses_") || seen.has(session.parentID)) break;
            sessionID = session.parentID;
            seen.add(sessionID);
            ancestors.push(sessionID);
          }
        } catch { /* A failed lookup keeps the ancestors already collected. */ }
        if (controller.signal.aborted) return;
        store.archive = [{ record, ancestors }, ...store.archive.filter(({ record: item }) =>
          item.sessionID !== record.sessionID || item.requestID !== record.requestID)]
          .slice(0, MAX_ASSESSMENTS);
        // One in-flight delivery and one newest pending record; teardown awaits neither.
        emitRecord(record);
      };
      let busy = false;
      let inference: Promise<Result> | undefined;
      let active: Request | undefined;
      let resolved = false;
      let lastRequest: string | undefined;
      const assess = async (req: Request) => {
        let assessment: Result | undefined;
        try {
          const pending = request(await ctx.permission.get({ sessionID: req.sessionID, requestID: req.id }));
          if (!pending || JSON.stringify(pending) !== JSON.stringify(req)) { report("stale"); return; }
          const initial = source(await ctx.session.context({ sessionID: req.sessionID }), req);
          if (!initial) { report("source_invalid"); return; }
          if (controller.signal.aborted || resolved) return;
          inference = infer(trusted, initial.command, controller.signal, launch);
          const experimental = await inference;
          inference = undefined;
          const currentSource = source(await ctx.session.context({ sessionID: req.sessionID }), req);
          const current = request(await ctx.permission.get({ sessionID: req.sessionID, requestID: req.id }));
          if (controller.signal.aborted || resolved || !current ||
            JSON.stringify(current) !== JSON.stringify(req) ||
            JSON.stringify(currentSource) !== JSON.stringify(initial)) { report("stale"); return; }
          log({ plugin: "laya-approval-shadow", category: "experimental", requestID: req.id,
            ...experimental });
          assessment = experimental;
          if (controller.signal.aborted || resolved ||
            active?.id !== req.id || active.sessionID !== req.sessionID ||
            current.fingerprint !== req.fingerprint ||
            JSON.stringify(currentSource) !== JSON.stringify(initial) ||
            trusted.mode !== "auto" || experimental.recommendation !== "safe" ||
            experimental.probabilities.safe < trusted.minSafe ||
            !isAutoApprovable(initial.command)) return;
          try {
            await ctx.permission.reply({ sessionID: req.sessionID, requestID: req.id, decision: "once" });
          } catch { report("reply_error"); return; }
          log({ plugin: "laya-approval-shadow", category: "auto_approved", requestID: req.id });
        } catch (error) {
          if (!controller.signal.aborted) report(error instanceof Failure ? error.message : "context_error");
        } finally {
          busy = false; active = undefined; inference = undefined;
          // Lookup starts after the reply decision and never holds the observer busy.
          if (assessment && !controller.signal.aborted) void recordAssessment(req, assessment);
        }
      };
      const consume = async () => {
        try {
          for await (const event of ctx.event.subscribe({ signal: controller.signal })) {
            if (controller.signal.aborted) break;
            if (!object(event)) continue;
            if (event.type === "permission.replied" && object(event.data) && active &&
              event.data.requestID === active.id && event.data.sessionID === active.sessionID) {
              resolved = true;
            }
            if (event.type !== "permission.asked") continue;
            const req = request(event.data);
            if (!req) { report("request_invalid"); continue; }
            if (busy) { report("busy"); continue; }
            const key = `${req.sessionID}:${req.id}`;
            if (key === lastRequest) { report("duplicate"); continue; }
            // One volatile ID only: no durable history or growing request cache.
            lastRequest = key;
            busy = true; active = req; resolved = false;
            void assess(req);
          }
        } catch { if (!controller.signal.aborted) report("event_error"); }
      };
      void consume();
      return async () => {
        if (disposed) return;
        disposed = true;
        controller.abort();
        if (--store.live === 0) store.archive = [];
        pendingEmit = undefined;
        // Reap the child before unload completes; context reads have no authority.
        await Promise.all([
          inference?.catch(() => {}),
          registered.then(() => registration?.dispose()).catch(() => { report("rpc_dispose_error"); }),
        ]);
      };
    },
  };
}

export default createObserver(spawn, defaultLog, sharedStore());
