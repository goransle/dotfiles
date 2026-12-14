import { describe, expect, test } from "bun:test";
import { createAssessmentPanelState, type AssessmentPanelClient, type AssessmentPanelState } from "./panel-state";
import { type AssessmentLabel, type AssessmentRecord } from "./rpc";

function record(requestID = "per_1", label: AssessmentLabel = "safe", sessionID = "ses_1"): AssessmentRecord {
  return { sessionID, requestID, label, probabilities: {
    safe: +(label === "safe"), unsafe: +(label === "unsafe"), uncertain: +(label === "uncertain"),
  }, experimental: true };
}

function fake() {
  const requests: Array<{ resolve(value: unknown): void; reject(error: unknown): void }> = [];
  let handler!: (event: { data: unknown }) => void;
  const calls: string[] = [];
  const inputs: unknown[] = [];
  const client: AssessmentPanelClient = {
    list(input) {
      calls.push("list"); inputs.push(input);
      return new Promise<unknown>((resolve, reject) => { requests.push({ resolve, reject }); });
    },
    events: { on(name, callback) {
      calls.push(name); handler = callback;
      return () => { calls.push("unsubscribe"); };
    } },
  };
  const states: AssessmentPanelState[] = [];
  const open = (sessionID = "ses_1") => createAssessmentPanelState(client, sessionID, state => { states.push(state); });
  return {
    client, calls, inputs, states, open, emit: (data: unknown) => handler({ data }),
    resolve: (value: unknown, index = 0) => requests[index].resolve(value),
    reject: (error: unknown, index = 0) => requests[index].reject(error),
    requestCount: () => requests.length,
  };
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
const latest = (f: ReturnType<typeof fake>) => f.states[f.states.length - 1];

describe("session-scoped historical panel controller", () => {
  test("subscribes before fetching, keeps live updates above snapshot and latest duplicates", async () => {
    const f = fake();
    const panel = f.open();
    expect(f.calls).toEqual(["recorded", "list"]);
    expect(f.inputs).toEqual([{ sessionID: "ses_1" }]);
    expect(latest(f)).toEqual({ status: "loading", records: [] });
    // Each event triggers a refresh; the first two refresh requests coalesce.
    f.emit(record("per_1"));
    f.emit(record("per_2"));
    f.emit(record("per_1", "unsafe"));
    f.resolve({ assessments: [record("per_2", "uncertain"), record("per_3"), record("per_3", "unsafe")] });
    await flush();
    f.resolve({ assessments: [record("per_1", "unsafe"), record("per_2"), record("per_3")] }, 1);
    await flush();
    expect(latest(f).status).toBe("ready");
    expect(latest(f).records.map(r => [r.requestID, r.label])).toEqual([
      ["per_1", "unsafe"], ["per_2", "safe"], ["per_3", "safe"],
    ]);
    f.emit(record("per_3", "uncertain"));
    expect(latest(f).records.map(r => r.requestID)).toEqual(["per_3", "per_1", "per_2"]);
    expect(latest(f).records[0].label).toBe("uncertain");
    panel.dispose();
  });

  test("buffer and ready history stay bounded at 50 newest unique records", async () => {
    const f = fake(); const panel = f.open();
    for (let i = 0; i < 100; i++) f.emit(record(`per_${i}`));
    expect(latest(f).records.length).toBe(50);
    f.resolve({ assessments: Array.from({ length: 50 }, (_, i) => record(`per_old${i}`)) });
    await flush();
    expect(latest(f).records.map(r => r.requestID)).toEqual(Array.from({ length: 50 }, (_, i) => `per_${99 - i}`));
    f.emit(record("per_new"));
    expect(latest(f).records.length).toBe(50);
    expect(latest(f).records[49].requestID).toBe("per_51");
    panel.dispose();
  });

  test("accepts other-session records from both channels and freezes defensive copies", async () => {
    const f = fake(); const panel = f.open();
    f.emit(record("per_foreign", "safe", "ses_other"));
    const live = record("per_live"); f.emit(live); live.probabilities.safe = 0;
    const old = record("per_old");
    f.resolve({ assessments: [record("per_foreign", "safe", "ses_other"), old] });
    await flush(); old.probabilities.safe = 0;
    const state = latest(f);
    f.resolve({ assessments: [record("per_foreign", "safe", "ses_other"), old] }, 1); await flush();
    f.resolve({ assessments: [record("per_foreign", "safe", "ses_other"), old] }, 2); await flush();
    const refreshed = latest(f);
    expect(refreshed.records.map(r => r.requestID)).toEqual(["per_live", "per_foreign", "per_old"]);
    expect(state.records.every(r => r.probabilities.safe === 1)).toBe(true);
    expect(Object.isFrozen(state)).toBe(true);
    expect(Object.isFrozen(state.records)).toBe(true);
    expect(state.records.every(r => Object.isFrozen(r) && Object.isFrozen(r.probabilities))).toBe(true);
    panel.dispose();
  });

  test.each([
    null, {}, { ...record(), sessionID: "ses_bad\n" }, { ...record(), requestID: "per_bad\n" },
    { ...record(), label: "approved" }, { ...record(), probabilities: { safe: NaN, unsafe: 0, uncertain: 0 } },
    { ...record(), probabilities: { safe: 0.1, unsafe: 0.9, uncertain: 0 } },
    { ...record(), probabilities: { safe: 0.4, unsafe: 0, uncertain: 0 } },
    { ...record(), command: "private" }, { ...record(), probabilities: { ...record().probabilities, private: 1 } },
  ].map(value => ({ value })))("ignores malformed live data and rejects malformed snapshots %j", async ({ value }) => {
    const f = fake(); const panel = f.open(); const count = f.states.length;
    f.emit(value); expect(f.states.length).toBe(count);
    f.resolve({ assessments: [value] }); await flush();
    expect(latest(f)).toEqual({ status: "unavailable", records: [], detail: "invalid snapshot" });
    panel.dispose();
  });

  test.each([null, {}, { assessments: [], command: "private" }, { assessments: Array.from({ length: 51 }, () => record()) }])(
    "invalid snapshot has no exception content %j", async snapshot => {
      const f = fake(); const panel = f.open(); f.resolve(snapshot); await flush();
      expect(latest(f)).toEqual({ status: "unavailable", records: [], detail: "invalid snapshot" }); panel.dispose();
    });

  test("rejected fetch preserves live history, exposes no raw error, and accepts later events", async () => {
    const f = fake(); const panel = f.open(); f.emit(record());
    f.reject(new Error("private command and credential")); await flush();
    expect(latest(f)).toEqual({ status: "unavailable", records: [record()], detail: "request failed" });
    f.emit(record("per_2"));
    expect(latest(f).status).toBe("unavailable"); expect(latest(f).records.length).toBe(2);
    expect(JSON.stringify(f.states)).not.toContain("credential"); panel.dispose();
  });

  test("exposes bounded RPC diagnostics and distinguishes invalid snapshots", async () => {
    const f = fake(); const panel = f.open();
    f.reject({ type: "rpc.invalid_input", message: "bad\ninput" }); await flush();
    expect(latest(f).detail).toBe("rpc.invalid_input"); panel.dispose();

    const privateMessage = fake(); const privatePanel = privateMessage.open();
    privateMessage.reject({ type: "rpc.invalid_input", message: "command: secret credential" }); await flush();
    expect(latest(privateMessage).detail).toBe("rpc.invalid_input");
    expect(JSON.stringify(privateMessage.states)).not.toContain("secret"); privatePanel.dispose();

    const invalid = fake(); const invalidPanel = invalid.open(); invalid.resolve({ nope: true }); await flush();
    expect(latest(invalid).detail).toBe("invalid snapshot"); invalidPanel.dispose();
  });

  test("uses generic detail for non-object errors", async () => {
    const f = fake(); const panel = f.open(); f.reject("secret"); await flush();
    expect(latest(f).detail).toBe("request failed"); panel.dispose();
  });

  test("synchronous transport failures become unavailable", async () => {
    for (const failSubscription of [false, true]) {
      const states: AssessmentPanelState[] = [];
      let stops = 0;
      const panel = createAssessmentPanelState({
        list() { throw new Error("private"); },
        events: { on() { if (failSubscription) throw new Error("private"); return () => { stops++; }; } },
      }, "ses_1", state => { states.push(state); });
      await flush(); expect(states.at(-1)).toEqual({ status: "unavailable", records: [], detail: "request failed" });
      panel.dispose(); panel.dispose(); expect(stops).toBe(+!failSubscription);
    }
  });

  test.each([false, true])("dispose suppresses late events and fetch completion (reject=%j)", async rejects => {
    const f = fake(); const panel = f.open(); f.emit(record()); panel.dispose(); panel.dispose();
    const count = f.states.length;
    f.emit(record("per_late"));
    if (rejects) f.reject(new Error("private")); else f.resolve({ assessments: [record("per_old")] });
    await flush(); expect(f.states.length).toBe(count);
    expect(f.calls).toEqual(["recorded", "list", "list", "unsubscribe"]);
  });

  test("session replacement ignores old results and reopening fetches fresh history", async () => {
    const old = fake(); const first = old.open(); first.dispose();
    const next = fake(); const second = next.open("ses_other");
    old.resolve({ assessments: [record()] }); next.resolve({ assessments: [record("per_other", "safe", "ses_other")] });
    await flush(); expect(old.states.length).toBe(1);
    expect(latest(next).records.map(r => r.sessionID)).toEqual(["ses_other"]); second.dispose();
    const reopened = fake(); const third = reopened.open();
    expect(latest(reopened)).toEqual({ status: "loading", records: [] });
    reopened.resolve({ assessments: [record("per_fresh")] }); await flush();
    expect(latest(reopened).records.map(r => r.requestID)).toEqual(["per_fresh"]); third.dispose();
  });

  test("invalid explicit session fails before any RPC or subscription", () => {
    const f = fake(); expect(() => f.open("ses_bad\n")).toThrow("Invalid assessment panel session ID");
    expect(f.calls).toEqual([]); expect(f.states).toEqual([]);
  });

  test("a recorded event refetches and the valid snapshot replaces current records", async () => {
    const f = fake(); const panel = f.open();
    f.resolve({ assessments: [record("per_old")] }); await flush();
    f.emit(record("per_live", "safe", "ses_child"));
    expect(f.requestCount()).toBe(2);
    expect(latest(f).records.map(r => r.requestID)).toEqual(["per_live", "per_old"]);
    f.resolve({ assessments: [record("per_server", "unsafe", "ses_child")] }, 1); await flush();
    expect(latest(f).records.map(r => r.requestID)).toEqual(["per_server"]);
    expect(latest(f).status).toBe("ready"); panel.dispose();
  });

  test("coalesces event bursts to one in-flight and one queued refresh", async () => {
    const f = fake(); const panel = f.open();
    f.resolve({ assessments: [] }); await flush();
    f.emit(record("per_1"));
    for (let i = 2; i <= 10; i++) f.emit(record(`per_${i}`));
    expect(f.requestCount()).toBe(2);
    f.resolve({ assessments: [] }, 1); await flush();
    expect(f.requestCount()).toBe(3);
    f.resolve({ assessments: [] }, 2); await flush();
    expect(f.requestCount()).toBe(3); panel.dispose();
  });

  test.each(["reject", "invalid"])("failed refetch (%s) keeps ready records", async mode => {
    const f = fake(); const panel = f.open();
    f.resolve({ assessments: [record("per_old")] }); await flush();
    f.emit(record("per_live"));
    if (mode === "reject") f.reject(new Error("private"), 1);
    else f.resolve({ assessments: [{ nope: true }] }, 1);
    await flush();
    expect(latest(f).status).toBe("ready");
    expect(latest(f).records.map(r => r.requestID)).toEqual(["per_live", "per_old"]);
    panel.dispose();
  });

  test("dispose during refetch suppresses its result", async () => {
    const f = fake(); const panel = f.open();
    f.resolve({ assessments: [] }); await flush();
    f.emit(record("per_live")); const count = f.states.length; panel.dispose();
    f.resolve({ assessments: [record("per_server")] }, 1); await flush();
    expect(f.states.length).toBe(count);
  });
});
