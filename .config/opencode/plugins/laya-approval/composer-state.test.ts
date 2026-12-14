import { describe, expect, test } from "bun:test";
import { createComposerState, type ComposerDeps, type ComposerState } from "./composer-state";
import type { AssessmentRecord } from "./rpc";

function record(requestID: string): AssessmentRecord {
  return { sessionID: "ses_1", requestID, label: "safe", probabilities: { safe: 1, unsafe: 0, uncertain: 0 }, experimental: true };
}

function fake(family: string[] = []) {
  const handlers = new Map<string, (event: { data: unknown }) => void>();
  const timers: Array<{ fn: () => void; cancelled: boolean }> = [];
  const lists: Array<{ resolve(value: unknown): void; reject(error: unknown): void }> = [];
  const states: ComposerState[] = [];
  let subscriptions = 0;
  const deps: ComposerDeps = {
    on(type, handler) { handlers.set(type, handler); subscriptions++; return () => { handlers.delete(type); subscriptions--; }; },
    family: () => family,
    list: () => new Promise((resolve, reject) => lists.push({ resolve, reject })),
    schedule(fn, ms) { expect(ms).toBe(500); const timer = { fn, cancelled: false }; timers.push(timer); return () => { timer.cancelled = true; }; },
  };
  const controller = createComposerState(deps, "ses_1", state => states.push(state));
  return {
    states, controller, handlers, lists, timers, get subscriptions() { return subscriptions; },
    emit(type: string, data: unknown) { handlers.get(type)?.({ data }); },
    fire() { const timer = timers.find(item => !item.cancelled); if (!timer) throw Error("no timer"); timer.cancelled = true; timer.fn(); },
    activeTimers: () => timers.filter(timer => !timer.cancelled).length,
  };
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
const latest = (f: ReturnType<typeof fake>) => f.states.at(-1)!;
const asked = (id: string, sessionID = "ses_1") => ({ id, sessionID });
const replied = (requestID: string, sessionID = "ses_1") => ({ requestID, sessionID });

describe("composer state", () => {
  test("tracks pending then attaches matching assessment", async () => {
    const f = fake(); f.emit("permission.asked", asked("per_1"));
    expect(latest(f).requests.map(r => r.requestID)).toEqual(["per_1"]);
    f.fire(); f.lists[0].resolve({ assessments: [record("per_1")] }); await flush();
    expect(latest(f).requests[0].record?.requestID).toBe("per_1");
    expect(Object.isFrozen(latest(f)) && Object.isFrozen(latest(f).requests)).toBe(true);
  });

  test("filters sessions and matches dynamically included family sessions", () => {
    const members = ["ses_child"]; const f = fake(members);
    f.emit("permission.asked", asked("per_out", "ses_other"));
    f.emit("permission.asked", asked("per_child", "ses_child"));
    expect(latest(f).requests.map(r => r.requestID)).toEqual(["per_child"]);
  });

  test("preserves order and reply removes only matching request", () => {
    const f = fake(); f.emit("permission.asked", asked("per_1")); f.emit("permission.asked", asked("per_2"));
    f.emit("permission.replied", replied("per_1"));
    expect(latest(f).requests.map(r => r.requestID)).toEqual(["per_2"]);
  });

  test("reply before asked does not restore; late results after reply are ignored", async () => {
    const f = fake(); f.emit("permission.replied", replied("per_1"));
    f.emit("permission.asked", asked("per_1"));
    expect(latest(f).requests).toEqual([]);
    f.emit("permission.asked", asked("per_2")); f.fire(); f.emit("permission.replied", replied("per_2"));
    f.lists[0].resolve({ assessments: [record("per_2")] }); await flush();
    expect(latest(f).requests).toEqual([]);
  });

  test("invalid and rejected polls continue through the twentieth attempt", async () => {
    const f = fake(); f.emit("permission.asked", asked("per_1"));
    for (let i = 0; i < 20; i++) {
      f.fire();
      if (i % 2) f.lists[i].reject("private text"); else f.lists[i].resolve({ invalid: true });
      await flush();
    }
    expect(f.lists).toHaveLength(20); expect(f.activeTimers()).toBe(0);
  });

  test("dispose unsubscribes, cancels scheduled work, and ignores in-flight results", async () => {
    const f = fake(); f.emit("permission.asked", asked("per_1")); f.fire();
    const count = f.states.length; f.controller.dispose(); f.controller.dispose();
    expect(f.subscriptions).toBe(0); expect(f.activeTimers()).toBe(0);
    f.lists[0].resolve({ assessments: [record("per_1")] }); await flush();
    expect(f.states).toHaveLength(count);
  });

  test("ignores malformed events and duplicate asks", () => {
    const f = fake();
    for (const data of [null, {}, { id: "bad", sessionID: "ses_1" }, asked("per_bad\n"), asked("per_x", "bad")]) f.emit("permission.asked", data);
    f.emit("permission.asked", asked("per_1")); const count = f.states.length;
    f.emit("permission.asked", asked("per_1"));
    expect(f.states).toHaveLength(count); expect(latest(f).requests).toHaveLength(1);
  });

  test("does not overlap list calls", async () => {
    const f = fake(); f.emit("permission.asked", asked("per_1")); f.fire();
    f.emit("permission.asked", asked("per_2"));
    expect(f.lists).toHaveLength(1); expect(f.activeTimers()).toBe(0);
    f.lists[0].resolve({ assessments: [] }); await flush();
    expect(f.activeTimers()).toBe(1);
  });
});
