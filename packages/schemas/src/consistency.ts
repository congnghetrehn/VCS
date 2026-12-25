// Nhất quán A/B/C — @vcs/schemas (docs/specs/M6-webapp-spec.md/§7.3,
// P6.1.3; Q1–Q3 anh Tiến chốt A 2026-12-20): A=I/O tags.yaml,
// B=tag PLC từ SimaticML gốc, C=tag SCADA (entities mọi nguồn scada-tags).
// Kiểu dùng chung lõi thuần @vcs/analysis + API + CLI; địa chỉ cấu trúc
// do adapter server dựng (lõi không phụ thuộc vendor), chuỗi địa chỉ C
// chuẩn hóa dự phòng trong lõi (IW64 ≡ %IW64, địa chỉ lạ → unknown ⚠).

import { z } from 'zod';
import { diagnosticSchema, type Diagnostic } from './common.js';

export const consistencySetIdSchema = z.enum(['A', 'B', 'C']);
export type ConsistencySetId = z.infer<typeof consistencySetIdSchema>;
export const CONSISTENCY_SETS: readonly ConsistencySetId[] = consistencySetIdSchema.options;

/**
 * Địa chỉ cấu trúc: tuyệt đối {area, byte, bit?, width} (area 'I'|'Q'|'M'
 * hoặc 'DB<n>'; width bit 1/8/16/32/64), symbolic `sym:` (DB optimized —
 * không so địa chỉ tuyệt đối), hoặc unknown (chuỗi lạ, ⚠ CON-W005).
 */
export const consistencyAddressSchema = z.union([
  z.object({
    kind: z.literal('abs'),
    area: z.string().min(1),
    byte: z.number().int().min(0),
    bit: z.number().int().min(0).max(7).optional(),
    width: z.union([z.literal(1), z.literal(8), z.literal(16), z.literal(32), z.literal(64)]),
  }),
  z.object({ kind: z.literal('sym'), path: z.string().min(1) }),
  z.object({ kind: z.literal('unknown'), raw: z.string() }),
]);
export type ConsistencyAddress = z.infer<typeof consistencyAddressSchema>;

/** Một thực thể trong một tập A/B/C (đầu vào lõi thuần). */
export const consistencyEntitySchema = z.object({
  set: consistencySetIdSchema,
  name: z.string().min(1),
  /** Nguồn gốc trong tập: file XML (B), id nguồn SCADA (C), tags.yaml (A). */
  origin: z.string().optional(),
  file: z.string().optional(),
  address: consistencyAddressSchema.optional(),
  /** Chuỗi địa chỉ gốc để hiển thị/xuất (giữ nguyên nguồn). */
  addressRaw: z.string().optional(),
  /** Kiểu gốc (A/B: DataType; C: chuỗi tự do từ SCADA). */
  type: z.string().min(1).optional(),
  engMin: z.number().optional(),
  engMax: z.number().optional(),
  unit: z.string().optional(),
  description: z.string().optional(),
  /** Thiết bị gán (A: TagDef.equipment) — phục vụ CON-W006. */
  equipment: z.string().optional(),
});
export type ConsistencyEntity = z.infer<typeof consistencyEntitySchema>;

/** Thiết bị F (equipment.yaml) rút gọn cho CON-W006 + range/đơn vị params. */
export const consistencyEquipmentSchema = z.object({
  id: z.string().min(1),
  /** Tag gán qua signals role→tag (ngoài TagDef.equipment). */
  signalTags: z.array(z.string()).default([]),
  engMin: z.number().optional(),
  engMax: z.number().optional(),
  unit: z.string().optional(),
});
export type ConsistencyEquipment = z.infer<typeof consistencyEquipmentSchema>;

export const consistencyFindingSchema = z.object({
  code: z.string(),
  severity: z.enum(['error', 'warning']),
  /** Khóa khớp chuẩn hóa (Q1) hoặc id thiết bị cho CON-W006 phía F. */
  key: z.string(),
  name: z.string(),
  /** Tập liên quan tới phát hiện (ô ma trận bị tô). */
  sets: z.array(consistencySetIdSchema),
  message: z.string(),
  /** Giá trị từng tập để panel 3 cột/xuất file (A/B/C/F). */
  values: z.record(z.string(), z.string()).default({}),
  /** Gợi ý khớp cặp trùng địa chỉ+kiểu (Q1: chỉ gợi ý, không tự gộp). */
  suggestion: z.string().optional(),
});
export type ConsistencyFinding = z.infer<typeof consistencyFindingSchema>;

export const consistencyCellSchema = z.enum(['ok', 'warning', 'error', 'missing', 'absent']);
export type ConsistencyCell = z.infer<typeof consistencyCellSchema>;

export const consistencyRowSchema = z.object({
  key: z.string(),
  name: z.string(),
  present: z.object({ A: z.boolean(), B: z.boolean(), C: z.boolean() }),
  cells: z.object({
    A: consistencyCellSchema,
    B: consistencyCellSchema,
    C: consistencyCellSchema,
  }),
  /** Thực thể theo tập (>1 khi trùng khóa CON-E004). */
  entities: z.object({
    A: z.array(consistencyEntitySchema),
    B: z.array(consistencyEntitySchema),
    C: z.array(consistencyEntitySchema),
  }),
  findings: z.array(consistencyFindingSchema),
  suggestions: z.array(z.string()).default([]),
});
export type ConsistencyRow = z.infer<typeof consistencyRowSchema>;

export const consistencySummarySchema = z.object({
  entities: z.number().int().min(0),
  ok: z.number().int().min(0),
  errors: z.number().int().min(0),
  warnings: z.number().int().min(0),
  byCode: z.record(z.string(), z.number().int().min(0)),
  sets: z.object({
    A: z.object({ present: z.boolean(), count: z.number().int().min(0) }),
    B: z.object({ present: z.boolean(), count: z.number().int().min(0) }),
    C: z.object({ present: z.boolean(), count: z.number().int().min(0) }),
  }),
});
export type ConsistencySummary = z.infer<typeof consistencySummarySchema>;

export const consistencyResultSchema = z.object({
  rows: z.array(consistencyRowSchema),
  findings: z.array(consistencyFindingSchema),
  summary: consistencySummarySchema,
  diagnostics: z.array(diagnosticSchema),
});
export type ConsistencyResult = Omit<z.infer<typeof consistencyResultSchema>, 'diagnostics'> & {
  diagnostics: Diagnostic[];
};
