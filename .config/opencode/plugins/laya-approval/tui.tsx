import { Plugin } from "@opencode/plugin/tui";
import type { Context, PanelInput } from "@opencode/plugin/tui/context";
import { createSignal, For, onCleanup, Show } from "solid-js";
import { createAssessmentPanelState, type AssessmentPanelState } from "./panel-state";
import { createComposerState, type ComposerState } from "./composer-state";
import { AssessmentRpc } from "./rpc";
import { setupAssessmentPanel } from "./tui-setup";

function AssessmentHistory(props: { context: Context; panel: PanelInput; sessionID: string }) {
  const [state, setState] = createSignal<AssessmentPanelState>({ status: "loading", records: [] });
  const controller = createAssessmentPanelState(props.context.client.rpc(AssessmentRpc), props.sessionID, setState);
  onCleanup(() => controller.dispose());
  const labels = { safe: "Safe", unsafe: "Unsafe", uncertain: "Uncertain" } as const;
  const percent = (value: number) => `${(value * 100).toFixed(2)}%`;

  return <box width={props.panel.width} height="100%" flexDirection="column" gap={1}>
    <text fg={props.context.theme.text.base} wrapMode="word">Historical Assessments</text>
    <text fg={props.context.theme.text.base} wrapMode="word">Historical experimental assessments only. Not permission decisions or calibrated security judgments.</text>
    <text fg={props.context.theme.text.base} wrapMode="word">History is kept in memory and clears when the server or plugin restarts.</text>
    <scrollbox flexGrow={1} scrollX={false} scrollY={true} focused={props.panel.focused}>
      <box flexDirection="column" gap={1}>
        <Show when={state().status === "loading"}><text wrapMode="word">Loading assessments…</text></Show>
        <Show when={state().status === "unavailable"}><box flexDirection="column">
          <text wrapMode="word">Assessment history is unavailable.</text>
          <Show when={state().detail}><text wrapMode="word">{state().detail}</text></Show>
        </box></Show>
        <Show when={state().status === "ready" && state().records.length === 0}><text wrapMode="word">No assessments in this session.</text></Show>
        <For each={state().records}>{record => <box flexDirection="column" flexShrink={0}>
          <text wrapMode="word">Assessment: {labels[record.label]}</text>
          <text wrapMode="char">Request ID: {record.requestID}</text>
          <text wrapMode="word">Safe: {percent(record.probabilities.safe)}</text>
          <text wrapMode="word">Unsafe: {percent(record.probabilities.unsafe)}</text>
          <text wrapMode="word">Uncertain: {percent(record.probabilities.uncertain)}</text>
        </box>}</For>
      </box>
    </scrollbox>
  </box>;
}

function ComposerBanner(props: { context: Context; sessionID: string }) {
  const [state, setState] = createSignal<ComposerState>({ requests: [] });
  const controller = createComposerState({
    on: (type, handler) => props.context.data.on(type, event => handler({ data: event.data })),
    family: id => props.context.data.session.family(id),
    list: input => props.context.client.rpc(AssessmentRpc).list(input),
    schedule: (fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); },
  }, props.sessionID, setState);
  onCleanup(() => controller.dispose());
  const labels = { safe: "Safe", unsafe: "Unsafe", uncertain: "Uncertain" } as const;
  const percent = (value: number) => Math.round(value * 100);
  return <Show when={state().requests.find(request => request.record)?.record}>
    {record => {
      const otherLabels = (Object.keys(labels) as Array<keyof typeof labels>).filter(label => label !== record().label);
      return <text fg={props.context.theme.text.base}>laya: {labels[record().label]} {percent(record().probabilities[record().label])}% · {otherLabels[0]} {percent(record().probabilities[otherLabels[0]])}% · {otherLabels[1]} {percent(record().probabilities[otherLabels[1]])}%</text>;
    }}
  </Show>;
}

export default Plugin.define({
  id: "laya-approval-shadow.tui",
  setup(context) {
    setupAssessmentPanel(context, panel => <Show when={panel.sessionID} keyed>
      {sessionID => <AssessmentHistory context={context} panel={panel} sessionID={sessionID} />}
    </Show>, input => <Show when={input.sessionID} keyed>
      {sessionID => <ComposerBanner context={context} sessionID={sessionID} />}
    </Show>);
  },
});
