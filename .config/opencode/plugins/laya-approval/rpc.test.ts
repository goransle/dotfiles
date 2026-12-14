import { describe, expect, test } from "bun:test";
import { Rpc } from "@opencode/plugin/rpc";
import {
  AssessmentRpc, MAX_ASSESSMENTS, parseAssessmentRecord, parseAssessmentListInput,
  parseAssessmentSnapshot, type AssessmentLabel, type AssessmentRecord,
} from "./rpc";

const record = (label: AssessmentLabel = "safe"): AssessmentRecord => ({
  sessionID: "ses_123", requestID: "per_123", label,
  probabilities: { safe: +(label === "safe"), unsafe: +(label === "unsafe"),
    uncertain: +(label === "uncertain") }, experimental: true,
});

describe("historical assessment contract", () => {
  test("actual portable Rpc.define shape is strict and contains no handlers", () => {
    expect(Rpc.define(AssessmentRpc)).toBe(AssessmentRpc);
    expect(Object.keys(AssessmentRpc)).toEqual(["id", "methods", "events"]);
    expect(AssessmentRpc.id).toBe("laya.assessment");
    expect(Object.keys(AssessmentRpc.methods)).toEqual(["list"]);
    expect(Object.keys(AssessmentRpc.events)).toEqual(["recorded"]);
    const containsPattern = (value: unknown): boolean => {
      if (Array.isArray(value)) return value.some(containsPattern);
      if (value === null || typeof value !== "object") return false;
      return Object.hasOwn(value, "pattern") || Object.values(value).some(containsPattern);
    };
    expect(containsPattern({ methods: AssessmentRpc.methods, events: AssessmentRpc.events })).toBe(false);
    const { input, output } = AssessmentRpc.methods.list;
    const schema = AssessmentRpc.events.recorded.schema;
    for (const object of [input, output, schema, schema.properties.probabilities]) {
      expect(object.type).toBe("object");
      expect(object.additionalProperties).toBe(false);
      expect([...object.required].sort()).toEqual(Object.keys(object.properties).sort());
    }
    expect(Object.keys(input.properties)).toEqual(["sessionID"]);
    expect(Object.keys(output.properties)).toEqual(["assessments"]);
    expect(Object.keys(schema.properties)).toEqual(Object.keys(record()));
    expect(Object.keys(schema.properties.probabilities.properties)).toEqual(["safe", "unsafe", "uncertain"]);
    expect(schema.properties.label).toEqual({ type: "string", enum: ["safe", "unsafe", "uncertain"] });
    expect(schema.properties.experimental).toEqual({ type: "boolean", const: true });
    for (const probability of Object.values(schema.properties.probabilities.properties)) {
      expect(probability).toEqual({ type: "number", minimum: 0, maximum: 1 });
    }
    expect(output.properties.assessments).toEqual({ type: "array", maxItems: 50, items: schema });
    expect(MAX_ASSESSMENTS).toBe(50);
  });

  test.each(["safe", "unsafe", "uncertain"] as const)("accepts %s with defensive copies", label => {
    const original = record(label);
    const parsed = parseAssessmentRecord(original)!;
    expect(parsed).toEqual(original);
    expect(parsed).not.toBe(original);
    expect(parsed.probabilities).not.toBe(original.probabilities);
    original.probabilities.safe = 0.7;
    expect(parsed.probabilities.safe).toBe(+(label === "safe"));
  });

  test.each([null, [], undefined, {}, { ...record(), label: "approved" },
    { ...record(), experimental: false }, { ...record(), experimental: "true" },
    ...["command", "cwd", "modelDir", "status", "approved", "text"].map(key => ({ ...record(), [key]: "private" })),
    { ...record(), probabilities: null }, { ...record(), probabilities: [] },
    { ...record(), probabilities: { safe: 1, unsafe: 0 } },
    { ...record(), probabilities: { ...record().probabilities, extra: 0 } },
  ].map(value => ({ value })))("rejects malformed records %j", ({ value }) => {
    expect(parseAssessmentRecord(value)).toBeUndefined();
  });

  test.each([NaN, Infinity, -Infinity, -0.1, 1.1, "1", null, undefined])("rejects invalid probability %j", safe => {
    expect(parseAssessmentRecord({ ...record(), probabilities: { safe, unsafe: 0, uncertain: 0 } })).toBeUndefined();
  });

  test("normalization tolerance and maximum-label consistency match observer", () => {
    for (const label of ["safe", "unsafe"] as const) {
      expect(parseAssessmentRecord({ ...record(label), probabilities: { safe: 0.5, unsafe: 0.5, uncertain: 0 } })).toBeDefined();
    }
    expect(parseAssessmentRecord({ ...record(), probabilities: { safe: 0.5, unsafe: 0.3, uncertain: 0.20015 } })).toBeDefined();
    for (const probabilities of [{ safe: 0.5, unsafe: 0.3, uncertain: 0.20016 },
      { safe: 0.5, unsafe: 0.3, uncertain: 0.19984 }, { safe: 0, unsafe: 1, uncertain: 0 }]) {
      expect(parseAssessmentRecord({ ...record(), probabilities })).toBeUndefined();
    }
  });

  test.each(["", "bad", "ses_123\n", "ses_123\0", "ses_é", "ses_ ", "ses_" + "x".repeat(125), 1, null])(
    "rejects session ID %j in records, input, and schema", sessionID => {
      expect(parseAssessmentRecord({ ...record(), sessionID })).toBeUndefined();
      expect(parseAssessmentListInput({ sessionID })).toBeUndefined();
    });

  test.each(["", "ses_123", "per_123\n", "per_123\x7f", "per_é", "per_" + "x".repeat(125), 1, null])(
    "rejects request ID %j in record", requestID => {
      expect(parseAssessmentRecord({ ...record(), requestID })).toBeUndefined();
    });

  test("observer-compatible ID prefixes and maximum lengths", () => {
    for (const sessionID of ["ses_", "ses_" + "x".repeat(124)]) {
      for (const requestID of ["per", "per_" + "x".repeat(124)]) {
        expect(parseAssessmentRecord({ ...record(), sessionID, requestID })).toBeDefined();
      }
      expect(parseAssessmentListInput({ sessionID })).toEqual({ sessionID });
    }
  });

  test.each([null, [], undefined, {}, { sessionID: "ses_123", command: "private" },
    { sessionID: "ses_123", requestID: "per_123" }].map(value => ({ value })))("rejects malformed list input %j", ({ value }) => {
    expect(parseAssessmentListInput(value)).toBeUndefined();
  });

  test("input and snapshots are copied, including every nested record", () => {
    const input = { sessionID: "ses_123" };
    expect(parseAssessmentListInput(input)).not.toBe(input);
    expect(parseAssessmentSnapshot({ assessments: [] })).toEqual({ assessments: [] });
    const original = { assessments: Array.from({ length: 50 }, () => record()) };
    const parsed = parseAssessmentSnapshot(original)!;
    expect(parsed).toEqual(original);
    expect(parsed).not.toBe(original);
    expect(parsed.assessments).not.toBe(original.assessments);
    original.assessments[0].probabilities.safe = 0;
    original.assessments.pop();
    expect(parsed.assessments.length).toBe(50);
    expect(parsed.assessments[0].probabilities.safe).toBe(1);
  });

  test.each([null, [], undefined, {}, { assessments: null }, { assessments: {} },
    { assessments: [record()], cwd: "private" }, { assessments: [record(), null] },
    { assessments: Array.from({ length: 51 }, () => record()) }, { assessments: new Array(1) },
  ].map(value => ({ value })))("rejects malformed snapshots %j", ({ value }) => {
    expect(parseAssessmentSnapshot(value)).toBeUndefined();
  });

  test("rejects hidden own fields, symbol fields, and inherited required fields", () => {
    expect(parseAssessmentRecord({ ...record(), [Symbol("private")]: true })).toBeUndefined();
    expect(parseAssessmentRecord(Object.defineProperty(record(), "private", { value: true }))).toBeUndefined();
    expect(parseAssessmentRecord(Object.create(record()))).toBeUndefined();
  });

  test("safe probability 1 remains experimental history, not permission authority", () => {
    const parsed = parseAssessmentRecord(record())!;
    expect(parsed.experimental).toBe(true);
    expect(parsed.probabilities.safe).toBe(1);
    expect(Object.keys(parsed)).toEqual(["sessionID", "requestID", "label", "probabilities", "experimental"]);
    expect(Object.keys(AssessmentRpc.methods)).toEqual(["list"]);
  });
});
