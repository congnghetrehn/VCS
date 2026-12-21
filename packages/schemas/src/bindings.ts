// Schema file `tests/bindings.yaml` — @vcs/schemas (M3 §8.1, P3.6).
// Mirror `ce-profile.ts`: profile/bindings là file người dùng, CLI/test
// cùng đọc; schema nạp + JSON Schema cho editor (xây chung một builder
// tham số hóa theo duration — `z.toJSONSchema` ném lỗi với transform, xem
// ghi chú ở `packages/testing/src/dsl/schema.ts`).
//
// Hình dạng theo spec §8.1 + plan docs/STATE.md/P3.6:
// - `global.setup` CHỈ nhận bước `set` (B45 — schema ở @vcs/schemas không
//   được phụ thuộc @vcs/testing nên không dùng được kiểu TestStep).
// - `start`/`stop`/`reset` dùng chung kiểu action `{pulse} | {set}` (B39).
// - stimulus/precondition là union mirror DSL (`set`/`source`/`inject`,
//   cùng hình JSON — test tương thích ở @vcs/testing assert hai phía parse
//   cùng ví dụ).
// - `provenance: 'suggested'` do `vcs ce suggest-bindings
//   --accept-confident` ghi (spec §8.2); tay viết thì không cần trường này.

import { z } from 'zod';

import { durationSchema, tryParseDuration } from './duration.js';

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

const setValueSchema = z.union([z.boolean(), z.number(), z.string()]);

/** Map set của một lệnh: rỗng = không ghi tag nào — không phải lệnh thật,
 *  từ chối thay vì để generator coi như đã bound (gate P6.3.2). */
const setRecordSchema = z
  .record(z.string(), setValueSchema)
  .refine((v) => Object.keys(v).length > 0, 'set không được rỗng — lệnh phải ghi ít nhất một tag');

/** Hành động start/stop/reset của thiết bị (B39): xung tag hoặc set tag. */
export const bindingsActionSchema = z.union([
  z.strictObject({
    pulse: z.strictObject({ tag: z.string().min(1), ms: z.number().int().positive() }),
  }),
  z.strictObject({ set: setRecordSchema }),
]);

export type BindingsAction = z.infer<typeof bindingsActionSchema>;

/** Một bước stimulus/precondition — mirror bước DSL (M3 §3.2), cùng hình
 *  JSON; `run` (macro) KHÔNG có ở đây — generator tự thêm bước start
 *  chuẩn. `wait` chỉ dạng until (silo: đợi levelPct; precondition: đợi
 *  running) — plan docs/STATE.md/P3.6 (Bảng 1). */
function buildBindingsStepSchema(duration: z.ZodType<number>) {
  return z.union([
    z.strictObject({ set: setRecordSchema }),
    z.strictObject({
      wait: z.strictObject({
        until: z.string().min(1),
        timeout: duration,
        onTimeout: z.enum(['fail', 'continue']).optional(),
      }),
    }),
    z.strictObject({
      source: z
        .strictObject({
          equipment: z.string().min(1),
          value: z.unknown().optional(),
          spec: z.record(z.string(), z.unknown()).optional(),
          name: z.string().min(1).optional(),
        })
        .superRefine((v, ctx) => {
          if (v.value === undefined && v.spec === undefined) {
            ctx.addIssue({ code: 'custom', message: 'source cần value hoặc spec' });
          } else if (v.value !== undefined && v.spec !== undefined) {
            ctx.addIssue({ code: 'custom', message: 'source chỉ nhận một trong value/spec' });
          }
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
            });
          } else if (kinds > 1) {
            ctx.addIssue({
              code: 'custom',
              message: 'inject chỉ nhận một trong: fault, preset, hoặc signal+type',
            });
          } else if (v.signal !== undefined || v.type !== undefined) {
            if (v.signal === undefined || v.type === undefined) {
              ctx.addIssue({ code: 'custom', message: 'inject dạng signal cần cả signal và type' });
            }
          }
        }),
    }),
  ]);
}

export type BindingsStep = z.infer<ReturnType<typeof buildBindingsStepSchema>>;

const permissiveSchema = z.strictObject({
  tag: z.string().min(1),
  blockedValue: setValueSchema,
});

/** Lệnh set tường minh (E-stop nhóm/permissive block-restore, P6.3.2):
 *  chỉ dạng set — E-stop không phải xung. */
const setActionSchema = z.strictObject({ set: setRecordSchema });

/**
 * Bindings lệnh PLC thật của một sequence nhóm (P6.3.2, Q2=A): khóa là
 * sequence id; start/stop/reset pulse|set, estop/estopRestore set,
 * biểu thức quan sát nhóm, permissive block/restore theo id khai trong
 * sequence. Thiếu mục nào thì ca GS tương ứng UNBOUND có lý do —
 * generator không suy lệnh nhóm từ lệnh từng máy.
 */
export const bindingsGroupSchema = z.strictObject({
  start: bindingsActionSchema.optional(),
  stop: bindingsActionSchema.optional(),
  reset: bindingsActionSchema.optional(),
  estop: setActionSchema.optional(),
  estopRestore: setActionSchema.optional(),
  runningExpr: z.string().min(1).optional(),
  stoppedExpr: z.string().min(1).optional(),
  faultExpr: z.string().min(1).optional(),
  permissives: z
    .array(
      z.strictObject({
        id: z.string().min(1),
        block: setActionSchema,
        restore: setActionSchema,
      }),
    )
    .optional(),
  provenance: z.enum(['manual', 'suggested']).optional(),
}).superRefine((group, ctx) => {
  const seen = new Set<string>();
  for (const p of group.permissives ?? []) {
    if (seen.has(p.id)) {
      ctx.addIssue({
        code: 'custom',
        message: `permissives trùng id '${p.id}'`,
        path: ['permissives'],
      });
    }
    seen.add(p.id);
  }
});
export type BindingsGroup = z.infer<typeof bindingsGroupSchema>;

function buildBindingsSchema(duration: z.ZodType<number>) {
  const stepSchema = buildBindingsStepSchema(duration);
  return z.strictObject({
    global: z
      .strictObject({
        /** Chỉ bước `set` (B45). */
        setup: z.array(z.strictObject({ set: setRecordSchema })).default([]),
        startOrder: z.array(z.string().min(1)).default([]),
        defaults: z
          .strictObject({
            responseWindowMs: z.number().int().nonnegative().default(2000),
            toleranceMs: z.number().int().nonnegative().default(500),
            negativeChecks: z.enum(['off', 'scoped', 'all']).default('scoped'),
            startTimeout: duration.default(15000),
          })
          .prefault({}),
        /** Thiết bị loại khỏi negative check (M3 §9.2). */
        exempt: z.array(z.string().min(1)).default([]),
        /** Cause không sinh test (M3 §9.4). */
        skipGenerated: z.array(z.string().min(1)).default([]),
      })
      .prefault({}),
    equipment: z
      .record(
        z.string(),
        z.strictObject({
          start: bindingsActionSchema.optional(),
          stop: bindingsActionSchema.optional(),
          reset: bindingsActionSchema.optional(),
          runningExpr: z.string().min(1).optional(),
          stoppedExpr: z.string().min(1).optional(),
          faultTag: z.string().min(1).optional(),
          permissives: z.array(permissiveSchema).optional(),
          feedbackTimeoutMs: z.number().int().positive().optional(),
          /** Số cuộn van (B30): mặc định 'one'. */
          coils: z.enum(['one', 'two']).optional(),
          onContactorStuck: z.enum(['expectFault']).optional(),
          /** Fault đã chọn cho valve (B31): ghi đè gợi ý 0.3. */
          faultChoice: z.string().min(1).optional(),
          provenance: z.enum(['manual', 'suggested']).optional(),
        }),
      )
      .default({}),
    /** Bindings nhóm sequence theo sequence id (P6.3.2, M6 §9.4). */
    groups: z.record(z.string(), bindingsGroupSchema).default({}),
    causes: z
      .record(
        z.string(),
        z.strictObject({
          stimulus: z.array(stepSchema).optional(),
          provenance: z.enum(['manual', 'suggested']).optional(),
        }),
      )
      .default({}),
    effects: z
      .record(
        z.string(),
        z.strictObject({
          observe: z.string().min(1).optional(),
          precondition: z.array(stepSchema).optional(),
          provenance: z.enum(['manual', 'suggested']).optional(),
        }),
      )
      .default({}),
  });
}

/** Schema nạp (thời lượng đã về ms). */
export const bindingsSchema = buildBindingsSchema(durationSchema);

/** Schema nhập cho editor (không transform). */
const bindingsInputSchema = buildBindingsSchema(
  durationInputSchema as unknown as z.ZodType<number>,
);

/** JSON Schema (draft 2020-12) của file bindings — cho Monaco/editor. */
export const bindingsJsonSchema = z.toJSONSchema(bindingsInputSchema, {
  unrepresentable: 'any',
});

export type Bindings = z.infer<typeof bindingsSchema>;
export type BindingsEquipment = NonNullable<Bindings['equipment'][string]>;
export type BindingsPermissive = z.infer<typeof permissiveSchema>;
