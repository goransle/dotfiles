import {
  parseAssessmentListInput, parseAssessmentSnapshot,
  type AssessmentListInput, type AssessmentRecord,
} from "./rpc";

export interface ComposerDeps {
  on(type: "permission.asked" | "permission.replied", handler: (event: { data: unknown }) => void): () => void;
  family(sessionID: string): string[];
  list(input: AssessmentListInput): Promise<unknown>;
  schedule(fn: () => void, ms: number): () => void;
}

export type ComposerRecord = Readonly<Omit<AssessmentRecord, "probabilities">> & {
  readonly probabilities: Readonly<AssessmentRecord["probabilities"]>;
};
export interface ComposerState {
  readonly requests: readonly Readonly<{ requestID: string; record?: ComposerRecord }>[];
}

function validID(value: unknown, prefix: string): value is string {
  return typeof value === "string" && value.length <= 128 && value.startsWith(prefix) &&
    !/[^A-Za-z0-9_-]/.test(value);
}

export function createComposerState(
  deps: ComposerDeps,
  sessionID: string,
  onState: (state: ComposerState) => void,
): { dispose(): void } {
  const input = parseAssessmentListInput({ sessionID });
  if (!input) throw new TypeError("Invalid composer session ID");
  const pending = new Map<string, { attempts: number; record?: ComposerRecord }>();
  const replied = new Set<string>();
  let disposed = false;
  let inFlight = false;
  let cancel: (() => void) | undefined;
  let stopAsked: (() => void) | undefined;
  let stopReplied: (() => void) | undefined;

  const publish = () => {
    const requests = [...pending].map(([requestID, value]) => Object.freeze({
      requestID, ...(value.record ? { record: value.record } : {}),
    }));
    onState(Object.freeze({ requests: Object.freeze(requests) }));
  };
  const unresolved = () => [...pending.values()].some(value => !value.record && value.attempts < 20);
  const belongsToSession = (id: string) => {
    if (id === sessionID) return true;
    try { return deps.family(sessionID).includes(id); }
    catch { return false; }
  };
  const schedule = () => {
    if (disposed || inFlight || cancel || !unresolved()) return;
    cancel = deps.schedule(() => {
      cancel = undefined;
      void tick();
    }, 500);
  };
  const tick = async () => {
    if (disposed || inFlight || !unresolved()) return;
    inFlight = true;
    for (const value of pending.values()) if (!value.record && value.attempts < 20) value.attempts++;
    try {
      const snapshot = parseAssessmentSnapshot(await deps.list(input));
      if (disposed) return;
      if (snapshot) {
        let changed = false;
        for (const record of snapshot.assessments) {
          const value = pending.get(record.requestID);
          if (!value || value.record) continue;
          value.record = Object.freeze({ ...record, probabilities: Object.freeze({ ...record.probabilities }) });
          changed = true;
        }
        if (changed) publish();
      }
    } catch {
      // Failed polls consume an attempt but expose no transport details.
    } finally {
      inFlight = false;
      schedule();
    }
  };

  stopAsked = deps.on("permission.asked", event => {
    if (disposed || !event || typeof event !== "object" || !event.data || typeof event.data !== "object") return;
    const data = event.data as Record<string, unknown>;
    if (!validID(data.id, "per") || !validID(data.sessionID, "ses_")) return;
    if (!belongsToSession(data.sessionID)) return;
    if (pending.has(data.id) || replied.has(data.id)) return;
    pending.set(data.id, { attempts: 0 });
    publish();
    schedule();
  });
  stopReplied = deps.on("permission.replied", event => {
    if (disposed || !event || typeof event !== "object" || !event.data || typeof event.data !== "object") return;
    const data = event.data as Record<string, unknown>;
    if (!validID(data.requestID, "per") || !validID(data.sessionID, "ses_")) return;
    if (!belongsToSession(data.sessionID)) return;
    replied.add(data.requestID);
    if (!pending.delete(data.requestID)) return;
    publish();
    if (!unresolved() && cancel) { cancel(); cancel = undefined; }
  });

  publish();
  return { dispose() {
    if (disposed) return;
    disposed = true;
    stopAsked?.(); stopReplied?.();
    cancel?.(); cancel = undefined;
  } };
}
