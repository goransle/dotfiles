import {
  MAX_ASSESSMENTS, parseAssessmentListInput, parseAssessmentRecord,
  parseAssessmentSnapshot, type AssessmentListInput, type AssessmentRecord,
} from "./rpc";

export interface AssessmentPanelClient {
  list(input: AssessmentListInput): Promise<unknown>;
  events: {
    on(name: "recorded", handler: (event: { data: unknown }) => void): () => void;
  };
}

export type PanelRecord = Readonly<Omit<AssessmentRecord, "probabilities">> & {
  readonly probabilities: Readonly<AssessmentRecord["probabilities"]>;
};
export interface AssessmentPanelState {
  readonly status: "loading" | "ready" | "unavailable";
  readonly records: readonly PanelRecord[];
  readonly detail?: string;
}

function merge(records: readonly PanelRecord[], older: readonly AssessmentRecord[]): readonly PanelRecord[] {
  const result: PanelRecord[] = [];
  const seen = new Set<string>();
  for (const record of [...records, ...older]) {
    if (seen.has(record.requestID)) continue;
    seen.add(record.requestID);
    result.push(Object.freeze({ ...record, probabilities: Object.freeze({ ...record.probabilities }) }));
    if (result.length === MAX_ASSESSMENTS) break;
  }
  return Object.freeze(result);
}

// One controller per mounted session. Dispose before switching; reopen creates a fresh snapshot request.
export function createAssessmentPanelState(
  client: AssessmentPanelClient,
  sessionID: string,
  onState: (state: AssessmentPanelState) => void,
): { dispose(): void } {
  const input = parseAssessmentListInput({ sessionID });
  if (!input) throw new TypeError("Invalid assessment panel session ID");
  let disposed = false;
  let records: readonly PanelRecord[] = Object.freeze([]);
  let status: AssessmentPanelState["status"] = "loading";
  let detail: string | undefined;
  let unsubscribe: (() => void) | undefined;
  let refetching = false;
  let queued = false;
  const publish = () => onState(Object.freeze({ status, records, ...(detail ? { detail } : {}) }));
  const refetch = async () => {
    if (disposed) return;
    if (refetching) { queued = true; return; }
    refetching = true;
    do {
      queued = false;
      try {
        const snapshot = parseAssessmentSnapshot(await client.list(input));
        if (disposed) return;
        if (snapshot) { records = merge([], snapshot.assessments); publish(); }
      } catch {
        // Keep the last known-good panel state when a background refresh fails.
      }
    } while (!disposed && queued);
    refetching = false;
  };
  publish();

  async function load() {
    let snapshot;
    let failureDetail: string | undefined;
    try {
      // The loading records are also the bounded live-event buffer. Newest event wins.
      unsubscribe = client.events.on("recorded", event => {
        if (disposed) return;
        const record = parseAssessmentRecord(event.data);
        if (!record) return;
        records = merge([record], records);
        publish();
        void refetch();
      });
      const response = await client.list(input!);
      snapshot = parseAssessmentSnapshot(response);
      if (!snapshot) failureDetail = "invalid snapshot";
    } catch (error) {
      // Expose only bounded RPC diagnostics; never include arbitrary transport data.
      if (error && typeof error === "object") {
        const { type } = error as { type?: unknown };
        const safeType = typeof type === "string" && /^[A-Za-z0-9_.]{1,64}$/.test(type) ? type : undefined;
        failureDetail = safeType ?? "request failed";
      } else failureDetail = "request failed";
    }
    if (disposed) return;
    if (snapshot) records = merge(records, snapshot.assessments);
    status = snapshot ? "ready" : "unavailable";
    detail = snapshot ? undefined : failureDetail ?? "request failed";
    publish();
  }
  void load();

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      const stop = unsubscribe;
      unsubscribe = undefined;
      records = Object.freeze([]);
      stop?.();
    },
  };
}
