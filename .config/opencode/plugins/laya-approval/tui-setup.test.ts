import { describe, expect, test } from "bun:test";
import type { KeymapLayer, PanelInput, SlotClaim, SlotMap } from "@opencode/plugin/tui/context";
import { createRoot, onCleanup } from "solid-js";
import { createAssessmentPanelState, type AssessmentPanelState } from "./panel-state";
import { setupAssessmentPanel } from "./tui-setup";

function fake() {
  let layer!: () => KeymapLayer;
  let slot!: SlotClaim<"session.panel">;
  let composerSlot!: SlotClaim<"session.composer.top">;
  const opened: string[] = [];
  const context = {
    keymap: { layer(factory: () => KeymapLayer) { layer = factory; } },
    ui: {
      slot(claim: SlotClaim) {
        if ("append" in claim && claim.append === "session.composer.top") composerSlot = claim as SlotClaim<"session.composer.top">;
        else slot = claim as SlotClaim<"session.panel">;
        return () => {};
      },
      panel: {
        open(name: string) { opened.push(name); return true; },
        current() { return undefined; },
        close() {},
      },
    },
  };
  return { context, opened, layer: () => layer(), slot: () => slot, composerSlot: () => composerSlot };
}
const panel = (name = "laya.assessments", sessionID = "ses_test"): PanelInput => ({
  name, sessionID, width: 40, presentation: "panel", focused: true,
  focus() {}, close() {}, toggleFullscreen() {},
});
// Solid's client build returns accessors; its server build returns content directly.
const content = (value: unknown): unknown => typeof value === "function" ? content(value()) : value;

describe("historical assessment CLI wiring", () => {
  test("registers the palette/slash command without keyboard bindings and opens the panel", () => {
    const f = fake();
    setupAssessmentPanel(f.context, () => "history");
    expect(f.layer()).toEqual({ mode: "global", commands: [{
      id: "laya.assessments.open", title: "Open Historical Assessments", palette: true,
      slash: { name: "laya-assessments" }, run: expect.any(Function),
    }] });
    f.layer().commands![0].run();
    expect(f.opened).toEqual(["laya.assessments"]);
  });

  test("appends only matching content and passes the original session panel through", () => {
    const f = fake(); const rendered: PanelInput[] = [];
    setupAssessmentPanel(f.context, input => { rendered.push(input); return "history"; });
    expect(f.slot().append).toBe("session.panel");
    createRoot(dispose => {
      expect(content(f.slot().render(panel("other.panel")))).toBeFalsy();
      expect(rendered).toEqual([]);
      const input = panel();
      expect(content(f.slot().render(input))).toBe("history");
      expect(rendered).toEqual([input]);
      expect(rendered[0]).toBe(input);
      expect(rendered[0].sessionID).toBe("ses_test");
      dispose();
    });
  });

  test("registers and renders the session composer banner slot", () => {
    const f = fake(); const rendered: SlotMap["session.composer.top"][] = [];
    setupAssessmentPanel(f.context, () => "history", input => { rendered.push(input); return "banner"; });
    expect(f.composerSlot().append).toBe("session.composer.top");
    const input = { sessionID: "ses_test" };
    expect(f.composerSlot().render(input)).toBe("banner");
    expect(rendered).toEqual([input]);
  });

  test("mounted content disposes its session controller and suppresses late fetches", async () => {
    const f = fake(); const states: AssessmentPanelState[] = [];
    let resolve!: (value: unknown) => void;
    let stops = 0;
    const inputs: unknown[] = [];
    setupAssessmentPanel(f.context, input => {
      const controller = createAssessmentPanelState({
        list(request) { inputs.push(request); return new Promise(done => { resolve = done; }); },
        events: { on() { return () => { stops++; }; } },
      }, input.sessionID, state => { states.push(state); });
      onCleanup(() => controller.dispose());
      return "history";
    });
    const dispose = createRoot(dispose => { content(f.slot().render(panel())); return dispose; });
    expect(inputs).toEqual([{ sessionID: "ses_test" }]);
    expect(states).toEqual([{ status: "loading", records: [] }]);
    dispose();
    expect(stops).toBe(1);
    resolve({ assessments: [] });
    await Promise.resolve(); await Promise.resolve();
    expect(states).toEqual([{ status: "loading", records: [] }]);
  });

  test("needs no permission-authority, inference, or session-action APIs", () => {
    const f = fake();
    // The fake exposes only command, slot and local panel APIs. All other reads fail.
    const context = new Proxy(f.context, { get(target, key) {
      if (key !== "keymap" && key !== "ui") throw new Error(`Forbidden API: ${String(key)}`);
      return Reflect.get(target, key);
    } });
    setupAssessmentPanel(context, () => "history");
    f.layer().commands![0].run();
    createRoot(dispose => { expect(content(f.slot().render(panel()))).toBe("history"); dispose(); });
  });
});
