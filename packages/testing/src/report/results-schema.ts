// JSON Schema cho `results.json` (M3 §10.6, P3.4).
// Schema zod mirror kiểu `RunResult` (§3.4); xuất JSON Schema qua
// `z.toJSONSchema` cho editor/CI. Không dùng transform (không biểu diễn
// được trong JSON Schema — xem P3.2).

import { z } from 'zod';

const tagValueSchema = z.union([z.boolean(), z.number(), z.string()]);

const traceEventSchema = z.strictObject({
  t: z.number(),
  ref: z.string(),
  value: tagValueSchema,
});

const traceDataSchema = z.strictObject({
  events: z.array(traceEventSchema),
  truncated: z.boolean(),
  dropped: z.number().int().nonnegative(),
  limit: z.number().int().nonnegative(),
});

const stepLogSchema = z.strictObject({
  t: z.number(),
  kind: z.string(),
  summary: z.string(),
  ok: z.boolean(),
});

const observedSchema = z.strictObject({
  ref: z.string(),
  value: tagValueSchema,
  atMs: z.number(),
});

const expectationResultSchema = z.strictObject({
  id: z.string(),
  kind: z.enum(['assert', 'within', 'never', 'stableFor', 'ordered']),
  expr: z.string(),
  message: z.string().optional(),
  status: z.enum(['pass', 'fail', 'error', 'unresolved']),
  armedAtMs: z.number(),
  resolvedAtMs: z.number().optional(),
  deadlineMs: z.number().optional(),
  timeToMs: z.number().optional(),
  observed: z.array(observedSchema),
  window: z.tuple([z.number(), z.number()]),
  requirement: z.array(z.string()).optional(),
  ceCell: z.strictObject({ cause: z.string(), effect: z.string() }).optional(),
});

const generatedInfoSchema = z.union([
  z.strictObject({
    source: z.literal('ce'),
    matrix: z.string(),
    row: z.number().int().positive(),
    hash: z.string(),
  }),
  z.strictObject({
    source: z.literal('motor'),
    equipment: z.string(),
    template: z.string(),
    hash: z.string(),
  }),
  // P6.3.1/P6.3.2/P6.2.5: provenance scenario/sequence/recording —
  // thiếu ở đây làm results.json của test sinh mới không qua schema
  // (coverage P6.3.3 khớp generated.hash nên phải đủ).
  z.strictObject({
    source: z.literal('scenario'),
    template: z.string(),
    version: z.number().int().positive(),
    hash: z.string(),
    equipment: z.string().optional(),
    params: z.record(z.string(), z.union([z.boolean(), z.number(), z.string()])).optional(),
  }),
  z.strictObject({
    source: z.literal('sequence'),
    template: z.string(),
    version: z.number().int().positive(),
    hash: z.string(),
    sequence: z.string(),
    case: z.string(),
  }),
  z.strictObject({
    source: z.literal('recording'),
    recording: z.string(),
    hash: z.string(),
    projectHash: z.string().optional(),
  }),
]);

const testResultSchema = z.strictObject({
  id: z.string(),
  title: z.string(),
  suite: z.string(),
  status: z.enum(['PASS', 'FAIL', 'ERROR', 'SKIP', 'UNBOUND', 'NOT_RUN']),
  requirement: z.array(z.string()),
  tags: z.array(z.string()),
  generated: generatedInfoSchema.optional(),
  seed: z.number(),
  startSimMs: z.number(),
  endSimMs: z.number(),
  simDurationMs: z.number(),
  wallMs: z.number(),
  steps: z.array(stepLogSchema),
  expectations: z.array(expectationResultSchema),
  error: z
    .strictObject({
      code: z.string(),
      message: z.string(),
      step: z.number().optional(),
    })
    .optional(),
  skipReason: z.string().optional(),
  trace: traceDataSchema,
  hash: z.string(),
});

const runMetaSchema = z.strictObject({
  project: z.string(),
  controller: z
    .strictObject({
      id: z.string(),
      vendor: z.string().optional(),
      model: z.string().optional(),
      mode: z.string().optional(),
    })
    .optional(),
  vcsVersion: z.string(),
  schemaVersion: z.literal('vcs-test-results/1'),
  projectHash: z.string().optional(),
  gitCommit: z.string().optional(),
  gitDirty: z.boolean().optional(),
  runAtUtc: z.string(),
  timezone: z.string(),
  operator: z.string().optional(),
  machine: z.strictObject({ os: z.string(), node: z.string(), cpu: z.string() }),
  seed: z.number(),
  sim: z.strictObject({
    stepMs: z.number(),
    plcScanMs: z.number(),
    timeScale: z.literal('max'),
  }),
  negativeChecks: z.literal('scoped'),
  lang: z.enum(['vi', 'en']),
});

const runSummarySchema = z.strictObject({
  total: z.number().int().nonnegative(),
  pass: z.number().int().nonnegative(),
  fail: z.number().int().nonnegative(),
  error: z.number().int().nonnegative(),
  skip: z.number().int().nonnegative(),
  unbound: z.number().int().nonnegative(),
  notRun: z.number().int().nonnegative(),
  simMs: z.number(),
  wallMs: z.number(),
});

const requirementTraceSchema = z.strictObject({
  id: z.string(),
  title: z.string().optional(),
  source: z.string().optional(),
  tests: z.array(
    z.strictObject({
      id: z.string(),
      status: z.enum(['PASS', 'FAIL', 'ERROR', 'SKIP', 'UNBOUND', 'NOT_RUN']),
    }),
  ),
  covered: z.boolean(),
});

const unboundItemSchema = z.strictObject({
  id: z.string(),
  title: z.string().optional(),
  reason: z.string(),
  test: z.string().optional(),
});

const runWarningSchema = z.strictObject({ code: z.string(), message: z.string() });

const ceResultMatrixSchema = z.strictObject({
  cells: z.array(
    z.strictObject({
      cause: z.string(),
      effect: z.string(),
      action: z.string(),
      delayMs: z.number().int().nonnegative().optional(),
      status: z.enum(['PASS', 'FAIL', 'ERROR', 'SKIP', 'UNBOUND', 'NOT_RUN']),
      tests: z.array(z.string()),
    }),
  ),
});

export const runResultSchema = z.strictObject({
  schema: z.literal('vcs-test-results/1'),
  meta: runMetaSchema,
  summary: runSummarySchema,
  tests: z.array(testResultSchema),
  ce: ceResultMatrixSchema.optional(),
  requirements: z.array(requirementTraceSchema).optional(),
  unbound: z.array(unboundItemSchema),
  warnings: z.array(runWarningSchema),
  resultsHash: z.string(),
});

/** JSON Schema (cho editor/CI) của `results.json` — xuất kèm file. */
export const runResultJsonSchema = {
  $id: 'https://vcs.local/schemas/vcs-test-results-1.json',
  ...z.toJSONSchema(runResultSchema),
};

/** Kiểm tra một giá trị JSON có đúng `RunResult` không. */
export function validateRunResult(
  value: unknown,
): { ok: true; value: unknown } | { ok: false; errors: string[] } {
  const parsed = runResultSchema.safeParse(value);
  if (parsed.success) return { ok: true, value: parsed.data };
  return {
    ok: false,
    errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
  };
}
