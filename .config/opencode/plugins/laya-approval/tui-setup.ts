import type { Context, PanelInput, SlotMap } from "@opencode/plugin/tui/context";
import type { JSX } from "@opentui/solid";
import { createComponent, Show } from "solid-js";

type SetupContext = {
  keymap: Pick<Context["keymap"], "layer">;
  ui: Pick<Context["ui"], "slot" | "panel">;
};

export function setupAssessmentPanel(context: SetupContext, render: (panel: PanelInput) => JSX.Element, renderComposer?: (input: SlotMap["session.composer.top"]) => JSX.Element): void {
  context.keymap.layer(() => ({
    mode: "global",
    commands: [{
      id: "laya.assessments.open",
      title: "Open Historical Assessments",
      palette: true,
      slash: { name: "laya-assessments" },
      run() { context.ui.panel.open("laya.assessments"); },
    }],
  }));
  // The host owns registration cleanup; Show owns the selected content's lifetime.
  context.ui.slot({
    append: "session.panel",
    render: panel => createComponent(Show, {
      keyed: true,
      get when() { return panel.name === "laya.assessments"; },
      get children() { return render(panel); },
    }),
  });
  if (renderComposer) context.ui.slot({
    append: "session.composer.top",
    render: input => renderComposer(input),
  });
}
