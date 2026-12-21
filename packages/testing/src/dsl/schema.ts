// DSL test + macro — @vcs/testing (M3 §3, P3.2).
// Zod schema cho 2 dạng file test (suite nhiều test / một test ở gốc), loader
// dùng `testFileSchema`; `testFileJsonSchema` xuất JSON Schema cho editor
// (Monaco). Mọi lỗi schema → TS-E006 (trừ TS-E003 trùng id, TS-E004 only
// trong CI — đặt qua `params.diagnosticCode` để loader ánh xạ đúng mã).
//
// Thiết kế (tier B, ghi ở docs/STATE.md/§36 + packages/testing/AGENTS.md):
// - Khóa lạ → lỗi TS-E006 (strictObject): file test sai im lặng nguy hiểm
//   hơn lỗi ồn ào; khác quy ước PRJ-W001 (cảnh báo) của file project.
// - Thời lượng: chuỗi '1m30s'/số ms (A13, durationSchema); âm → TS-E006.
// - Schema xây bằng builder tham số hóa theo duration để JSON Schema không
//   chứa transform (z.toJSONSchema ném lỗi với transform): bản nạp dùng
//   durationSchema (transform → ms), bản editor dùng durationInputSchema.

import { z } from 'zod';
import { durationSchema, tryParseDuration } from '@vcs/schemas';

export const TEST_ID_RE = /^[A-Za-z0-9_.-]+$/;
export const PARAM_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Thời lượng dạng nhập (cho JSON Schema): số nguyên ms hoặc chuỗi '1m30s'. */
const durationInputSchema = z.union([z.number().int(), z.string()]).superRefine((v, ctx) => {
  if (typeof v === 'number') {
    if (v < 0) ctx.addIssue({ code: 'custom', message: 'thời lượng không được âm' });
    return;
  }
  const r = tryParseDuration(v);
  if (!r.ok) ctx.addIssue({ code: 'custom', message: r.error.message });
  else if (r.value < 0) ctx.addIssue({ code: 'custom', message: 'thời lượng không được âm' });
});

/** Thời lượng dạng nạp: durationSchema (A13) + không âm. */
const durationFieldSchema = durationSchema.refine((v) => v >= 0, {
  message: 'thời lượng không được âm',
  params: { diagnosticCode: 'TS-E006' },
});

const setValueSchema = z.union([z.boolean(), z.number(), z.string()]);

/** Kỳ vọng (M3 §4). `within` đặt trước `assert` (cả hai đều có khóa `assert`,
 * strictObject ngăn nhầm lẫn). */
function buildExpectSchema(duration: z.ZodType<number>) {
  const common = {
    message: z.string().optional(),
    requirement: z.array(z.string()).optional(),
    /** Ô C&E mà expectation này chứng minh (M3 §9.1, P3.6). */
    ceCell: z.strictObject({ cause: z.string().min(1), effect: z.string().min(1) }).optional(),
  };
  const withinSchema = z.strictObject({
    ...common,
    within: duration,
    assert: z.string().min(1),
    notBefore: duration.optional(),
  });
  const stableForSchema = z.strictObject({
    ...common,
    stableFor: z.strictObject({
      assert: z.string().min(1),
      duration,
      within: duration.optional(),
    }),
  });
  const neverSchema = z.strictObject({
    ...common,
    never: z.string().min(1),
    for: duration.optional(),
    until: z.string().min(1).optional(),
  });
  const orderedSchema = z.strictObject({
    ...common,
    ordered: z.strictObject({
      events: z.array(z.string().min(1)).min(1),
      within: duration,
      strict: z.boolean().optional(),
    }),
  });
  const assertSchema = z.strictObject({ ...common, assert: z.string().min(1) });
  return z.union([withinSchema, stableForSchema, neverSchema, orderedSchema, assertSchema]);
}

/** Một bước (M3 §3.2). Dạng sau expand không còn `run` (raw form giữ steps
 * là `unknown` — xem `rawEnvelopeSchema` — nên không có biến thể `run` ở
 * đây). Các biến thể để dạng const tuple để `z.union` suy ra đúng kiểu
 * hợp (`TestStep`); mảng mở `z.ZodType[]` làm union suy ra `unknown`
 * (P3.3: executor không typecheck được). */
function buildStepSchema(
  duration: z.ZodType<number>,
  expectSchema: ReturnType<typeof buildExpectSchema>,
) {
  const variants = [
    z.strictObject({ set: z.record(z.string(), setValueSchema) }),
    z.strictObject({
      pulse: z.strictObject({
        tag: z.string().min(1),
        ms: duration,
        value: z.boolean().optional(),
      }),
    }),
    z.strictObject({
      inject: z
        .strictObject({
          equipment: z.string().min(1),
          fault: z.string().optional(),
          preset: z.string().optional(),
          signal: z.string().optional(),
          type: z.string().optional(),
          params: z.record(z.string(), z.unknown()).optional(),
          at: duration.optional(),
          duration: duration.optional(),
        })
        .superRefine((v, ctx) => {
          const kinds = [
            v.fault !== undefined,
            v.preset !== undefined,
            v.signal !== undefined || v.type !== undefined,
          ].filter(Boolean).length;
          if (kinds === 0) {
            ctx.addIssue({
              code: 'custom',
              message: "inject cần một trong: fault, preset, hoặc signal+type",
              params: { diagnosticCode: 'TS-E006' },
            });
          } else if (kinds > 1) {
            ctx.addIssue({
              code: 'custom',
              message: 'inject chỉ nhận một trong: fault, preset, hoặc signal+type',
              params: { diagnosticCode: 'TS-E006' },
            });
          } else if (v.signal !== undefined || v.type !== undefined) {
            if (v.signal === undefined || v.type === undefined) {
              ctx.addIssue({
                code: 'custom',
                message: 'inject dạng signal cần cả signal và type',
                params: { diagnosticCode: 'TS-E006' },
              });
            }
          }
        }),
    }),
    z.strictObject({
      clearFault: z.union([
        z.literal('all'),
        z.strictObject({ equipment: z.string().optional(), id: z.string().optional() }),
      ]),
    }),
    z.strictObject({
      source: z
        .strictObject({
          equipment: z.string().min(1),
          value: z.unknown().optional(),
          spec: z.record(z.string(), z.unknown()).optional(),
          /** Named source (silo inflow/outflow — B29, P3.6). */
          name: z.string().min(1).optional(),
        })
        .superRefine((v, ctx) => {
          if (v.value === undefined && v.spec === undefined) {
            ctx.addIssue({
              code: 'custom',
              message: 'source cần value hoặc spec',
              params: { diagnosticCode: 'TS-E006' },
            });
          } else if (v.value !== undefined && v.spec !== undefined) {
            ctx.addIssue({
              code: 'custom',
              message: 'source chỉ nhận một trong value/spec',
              params: { diagnosticCode: 'TS-E006' },
            });
          }
        }),
    }),
    z.strictObject({ force: z.record(z.string(), setValueSchema) }),
    // P6.2.5: ghi thẳng ref PLC (M/DB) như journal plc.write — tối thiểu
    // để recording chuyển thành test không nuốt sự kiện; khác force
    // (force chốt giá trị, plcWrite ghi một lần qua introspection).
    z.strictObject({ plcWrite: z.record(z.string(), setValueSchema) }),
    z.strictObject({ unforce: z.array(z.string().min(1)) }),
    z.strictObject({
      controller: z.strictObject({
        id: z.string().optional(),
        action: z.enum(['start', 'stop', 'reset']),
      }),
    }),
    z.strictObject({
      wait: z.union([
        duration,
        z.strictObject({
          until: z.string().min(1),
          timeout: duration,
          onTimeout: z.enum(['fail', 'continue']).optional(),
        }),
      ]),
    }),
    z.strictObject({ expect: z.array(expectSchema) }),
    z.strictObject({
      checkpoint: z.union([z.string().min(1), z.strictObject({ name: z.string().min(1) })]),
    }),
    z.strictObject({
      restore: z.union([z.string().min(1), z.strictObject({ name: z.string().min(1) })]),
    }),
    z.strictObject({ log: z.string() }),
  ] as const;
  return z.union(variants);
}

/** Cấu hình suite (M3 §3.1 + mặc định §16). `.prefault({})` để defaults
 * lồng nhau được điền khi khóa vắng (`.default({})` trả `{}` nguyên vẹn). */
const testConfigSchema = z
  .strictObject({
    baseline: z
      .strictObject({ warmupMs: z.number().int().nonnegative().default(1000) })
      .prefault({}),
    defaults: z
      .strictObject({
        responseWindowMs: z.number().int().nonnegative().default(2000),
        toleranceMs: z.number().int().nonnegative().default(500),
        maxSimTimeMs: z.number().int().positive().default(600000),
        maxWallTimeMs: z.number().int().positive().default(60000),
      })
      .prefault({}),
    trace: z
      .strictObject({
        tags: z.array(z.string()).default([]),
        sampleObservablesMs: z.number().int().positive().default(100),
      })
      .prefault({}),
  })
  .prefault({});

function buildTestSchema(
  stepSchema: ReturnType<typeof buildStepSchema>,
  expectSchema: ReturnType<typeof buildExpectSchema>,
) {
  return z.strictObject({
    id: z.string().regex(TEST_ID_RE, 'id test chỉ gồm chữ/số/_/./-'),
    title: z.string().optional(),
    requirement: z.array(z.string()).default([]),
    tags: z.array(z.string()).default([]),
    isolation: z.enum(['baseline', 'reset', 'none']).default('baseline'),
    setup: z.array(stepSchema).default([]),
    steps: z.array(stepSchema).default([]),
    expect: z.array(expectSchema).default([]),
    teardown: z.array(stepSchema).default([]),
    skip: z.string().min(1, 'lý do skip không được rỗng').optional(),
    only: z.boolean().default(false),
    generated: z
      .union([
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
        // P6.3.1: test expand từ template thư viện kịch bản (VF-01).
        z.strictObject({
          source: z.literal('scenario'),
          template: z.string(),
          version: z.number().int().positive(),
          hash: z.string(),
          equipment: z.string().optional(),
          params: z.record(z.string(), z.union([z.boolean(), z.number(), z.string()])).optional(),
        }),
        // P6.3.2: test nhóm GS sinh từ sequence + template lõi.
        z.strictObject({
          source: z.literal('sequence'),
          template: z.string(),
          version: z.number().int().positive(),
          hash: z.string(),
          sequence: z.string(),
          case: z.string(),
        }),
        // P6.2.5 Q3: test sinh từ recording (tests/recorded/<slug>.test.yaml).
        z.strictObject({
          source: z.literal('recording'),
          recording: z.string(),
          hash: z.string(),
          projectHash: z.string().optional(),
        }),
      ])
      .optional(),
  });
}

/** Định nghĩa macro (M3 §3.3): params + defaults (khóa phải thuộc params) +
 * steps (dạng thô, có thể chứa `run`). */
export const macroDefSchema = z
  .strictObject({
    params: z.array(z.string().regex(PARAM_NAME_RE, 'tên tham số macro chỉ gồm chữ/số/_ và không bắt đầu bằng số')).default([]),
    defaults: z.record(z.string(), z.unknown()).default({}),
    steps: z.array(z.unknown()),
  })
  .superRefine((v, ctx) => {
    for (const key of Object.keys(v.defaults)) {
      if (!v.params.includes(key)) {
        ctx.addIssue({
          code: 'custom',
          message: `mặc định cho tham số '${key}' không có trong params`,
          path: ['defaults', key],
          params: { diagnosticCode: 'TS-E006' },
        });
      }
    }
  });

export type MacroDef = z.infer<typeof macroDefSchema>;

/** Envelope thô cho pha parse YAML (trước expand): chỉ kiểm hình dạng ngoài,
 * nội dung steps để `unknown` vì còn chứa `${...}` và `run`. */
export const rawEnvelopeSchema = z.looseObject({
  suite: z.string().optional(),
  description: z.string().optional(),
  tags: z.array(z.string()).optional(),
  config: z.unknown().optional(),
  macros: z.record(z.string(), z.unknown()).optional(),
  tests: z.array(z.unknown()).optional(),
  id: z.string().optional(),
  title: z.string().optional(),
  requirement: z.unknown().optional(),
  isolation: z.unknown().optional(),
  setup: z.array(z.unknown()).optional(),
  steps: z.array(z.unknown()).optional(),
  expect: z.array(z.unknown()).optional(),
  teardown: z.array(z.unknown()).optional(),
  skip: z.unknown().optional(),
  only: z.unknown().optional(),
  generated: z.unknown().optional(),
});

function buildTestFileSchema(
  duration: z.ZodType<number>,
  opts: { ci: boolean },
) {
  const expectSchema = buildExpectSchema(duration);
  const stepSchema = buildStepSchema(duration, expectSchema);
  const testSchema = buildTestSchema(stepSchema, expectSchema);
  const testsSchema = z.array(testSchema).superRefine((tests, ctx) => {
    const seen = new Map<string, number>();
    tests.forEach((t, i) => {
      const prev = seen.get(t.id);
      if (prev !== undefined) {
        ctx.addIssue({
          code: 'custom',
          message: `trùng id test '${t.id}' (đã dùng ở tests[${String(prev)}])`,
          path: [i, 'id'],
          params: { diagnosticCode: 'TS-E003', relatedPath: ['tests', prev, 'id'] },
        });
      } else {
        seen.set(t.id, i);
      }
      if (opts.ci && t.only) {
        ctx.addIssue({
          code: 'custom',
          message: `test '${t.id}' có only: true — không được dùng trong chế độ CI`,
          path: [i, 'only'],
          params: { diagnosticCode: 'TS-E004' },
        });
      }
    });
  });
  return z.strictObject({
    suite: z.string().min(1),
    description: z.string().optional(),
    tags: z.array(z.string()).default([]),
    config: testConfigSchema,
    tests: testsSchema,
  });
}

/** Schema nạp (dạng suite, sau expand macro): thời lượng đã về ms. */
export const testFileSchema = buildTestFileSchema(durationFieldSchema, { ci: false });

/** Schema nạp ở chế độ CI (`only: true` → TS-E004). */
export function testFileSchemaCi(): ReturnType<typeof buildTestFileSchema> {
  return buildTestFileSchema(durationFieldSchema, { ci: true });
}

/** Schema nhập cho editor (không transform — z.toJSONSchema ném lỗi với
 * transform; xem ghi chú đầu file). */
const testFileInputSchema = buildTestFileSchema(
  durationInputSchema as unknown as z.ZodType<number>,
  { ci: false },
);

/** JSON Schema (draft 2020-12) của file test — cho Monaco/editor. */
export const testFileJsonSchema = z.toJSONSchema(testFileInputSchema, {
  unrepresentable: 'any',
});

export type TestFile = z.infer<typeof testFileSchema>;
export type TestDef = z.infer<ReturnType<typeof buildTestSchema>>;
export type TestStep = z.infer<ReturnType<typeof buildStepSchema>>;
export type TestExpect = z.infer<ReturnType<typeof buildExpectSchema>>;
export type TestConfig = z.infer<typeof testConfigSchema>;
