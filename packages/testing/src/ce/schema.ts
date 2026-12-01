// Schema zod cho file C&E normalized (`tests/ce-matrix.normalized.yaml`) —
// @vcs/testing (M3 §7.5, P3.5). Mirror dsl/schema.ts: schema nạp + JSON
// Schema cho editor. Khóa lạ → lỗi (file normalized sai im lặng nguy hiểm
// hơn lỗi ồn ào — cùng quy ước strictObject của file test).
// Thứ tự key trong schema = thứ tự key khi serialize (B26: cùng đầu vào →
// cùng byte); `reasons` vắng → [].

import { z } from 'zod';
import { ceActionSchema, srcRefSchema } from '@vcs/schemas';

export const ceNormalizedConditionSchema = z.strictObject({
  kind: z.enum(['analog', 'state']),
  op: z.enum(['<', '<=', '>', '>=', '==', '!=']).optional(),
  value: z.number().optional(),
  unit: z.string().optional(),
  state: z.string().optional(),
});

export const ceNormalizedCauseSchema = z.strictObject({
  id: z.string().min(1),
  tag: z.string().optional(),
  equipmentId: z.string().optional(),
  role: z.string().optional(),
  description: z.string(),
  condition: ceNormalizedConditionSchema,
  confidence: z.number().min(0).max(1),
  reasons: z.array(z.string()).default([]),
  src: srcRefSchema.optional(),
  provenance: z.enum(['import', 'manual']).optional(),
});

export const ceNormalizedEffectSchema = z.strictObject({
  id: z.string().min(1),
  verb: ceActionSchema,
  equipmentId: z.string().optional(),
  description: z.string(),
  observeExpr: z.string().optional(),
  confidence: z.number().min(0).max(1),
  reasons: z.array(z.string()).default([]),
  src: srcRefSchema.optional(),
  provenance: z.enum(['import', 'manual']).optional(),
});

export const ceNormalizedCellSchema = z.strictObject({
  cause: z.string().min(1),
  effect: z.string().min(1),
  action: ceActionSchema,
  delayMs: z.number().int().nonnegative().optional(),
  symbol: z.string().min(1),
  src: srcRefSchema,
  provenance: z.enum(['import', 'manual']).optional(),
});

/** Toàn bộ file normalized. Id cause/effect phải duy nhất (refine — lỗi
 *  schema PRJ-E003 ở safety net khi file cũ bị sửa tay trùng id). */
export const ceMatrixSchema = z
  .strictObject({
    causes: z.array(ceNormalizedCauseSchema),
    effects: z.array(ceNormalizedEffectSchema),
    cells: z.array(ceNormalizedCellSchema),
  })
  .refine(
    (m) =>
      new Set(m.causes.map((c) => c.id)).size === m.causes.length &&
      new Set(m.effects.map((e) => e.id)).size === m.effects.length,
    { message: 'trùng id cause/effect trong ma trận' },
  );

export type CeMatrixFile = z.output<typeof ceMatrixSchema>;

/** Schema nhập cho editor (không transform — z.toJSONSchema ném lỗi với
 *  transform; xem ghi chú ở dsl/schema.ts). */
export const ceMatrixJsonSchema = z.toJSONSchema(ceMatrixSchema, {
  unrepresentable: 'any',
});
