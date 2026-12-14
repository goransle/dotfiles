import { Rpc } from "@opencode/plugin/rpc";

export const MAX_ASSESSMENTS = 50;
export type AssessmentLabel = "safe" | "unsafe" | "uncertain";
export interface AssessmentProbabilities {
  safe: number;
  unsafe: number;
  uncertain: number;
}
export interface AssessmentRecord {
  sessionID: string;
  requestID: string;
  label: AssessmentLabel;
  probabilities: AssessmentProbabilities;
  experimental: true;
}
export interface AssessmentListInput { sessionID: string }
export interface AssessmentSnapshot { assessments: AssessmentRecord[] }

const labels = ["safe", "unsafe", "uncertain"] as const;
// Server schema validation rejects `pattern`; ID shape is enforced by the parsers.
const sessionIDSchema = {
  type: "string", minLength: 4, maxLength: 128,
} as const;
const requestIDSchema = {
  type: "string", minLength: 3, maxLength: 128,
} as const;
const probabilitySchema = { type: "number", minimum: 0, maximum: 1 } as const;
const recordSchema = {
  type: "object", additionalProperties: false,
  required: ["sessionID", "requestID", "label", "probabilities", "experimental"],
  properties: {
    sessionID: sessionIDSchema,
    requestID: requestIDSchema,
    label: { type: "string", enum: labels },
    probabilities: {
      type: "object", additionalProperties: false, required: labels,
      properties: { safe: probabilitySchema, unsafe: probabilitySchema, uncertain: probabilitySchema },
    },
    experimental: { type: "boolean", const: true },
  },
} as const;

// Historical, experimental data only; this definition grants no permission authority.
export const AssessmentRpc = Rpc.define({
  id: "laya.assessment",
  methods: {
    list: {
      input: {
        type: "object", additionalProperties: false, required: ["sessionID"],
        properties: { sessionID: sessionIDSchema },
      },
      output: {
        type: "object", additionalProperties: false, required: ["assessments"],
        properties: { assessments: { type: "array", maxItems: MAX_ASSESSMENTS, items: recordSchema } },
      },
    },
  },
  events: { recorded: { schema: recordSchema } },
});

function exactObject(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Reflect.ownKeys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function identifier(value: unknown, prefix: string): value is string {
  return typeof value === "string" && value.length <= 128 && value.startsWith(prefix) &&
    !/[^A-Za-z0-9_-]/.test(value);
}

export function parseAssessmentRecord(value: unknown): AssessmentRecord | undefined {
  if (!exactObject(value, ["sessionID", "requestID", "label", "probabilities", "experimental"]) ||
    !identifier(value.sessionID, "ses_") || !identifier(value.requestID, "per") ||
    !labels.includes(value.label as AssessmentLabel) || value.experimental !== true ||
    !exactObject(value.probabilities, labels)) return;
  const probabilities = value.probabilities;
  if (!labels.every(label => typeof probabilities[label] === "number" &&
    Number.isFinite(probabilities[label]) && (probabilities[label] as number) >= 0 &&
    (probabilities[label] as number) <= 1)) return;
  const p = probabilities as unknown as AssessmentProbabilities;
  const label = value.label as AssessmentLabel;
  // Match the observer's tolerance for rounded inference output, including ties.
  if (Math.abs(p.safe + p.unsafe + p.uncertain - 1) > 0.000151 ||
    p[label] !== Math.max(p.safe, p.unsafe, p.uncertain)) return;
  return { sessionID: value.sessionID, requestID: value.requestID, label,
    probabilities: { safe: p.safe, unsafe: p.unsafe, uncertain: p.uncertain }, experimental: true };
}

export function parseAssessmentListInput(value: unknown): AssessmentListInput | undefined {
  if (!exactObject(value, ["sessionID"]) || !identifier(value.sessionID, "ses_")) return;
  return { sessionID: value.sessionID };
}

export function parseAssessmentSnapshot(value: unknown): AssessmentSnapshot | undefined {
  if (!exactObject(value, ["assessments"]) || !Array.isArray(value.assessments) ||
    value.assessments.length > MAX_ASSESSMENTS) return;
  const assessments: AssessmentRecord[] = [];
  for (const item of value.assessments) {
    const record = parseAssessmentRecord(item);
    if (!record) return;
    assessments.push(record);
  }
  return { assessments };
}
