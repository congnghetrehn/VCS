// Schema định nghĩa + DTO equivalence — @vcs/schemas (M6 §9.7,
// P6.3.11 Q1–Q3=A docs/plans/P6.3.11.md). File
// `verify/equivalence/*.yaml` strict (khóa lạ bị chối EQ-E001);
// lõi parse/validate/so sánh thuần ở @vcs/analysis, chạy/persist ở
// server, web chỉ dùng DTO ở đây.

import { z } from 'zod';
import type { Diagnostic } from './common.js';
import { controllerIdSchema } from './project.js';
import type { Role } from './roles.js';

/** Id định nghĩa equivalence: chữ/số/_/- bắt đầu bằng chữ. */
export const EQUIVALENCE_ID_RE = /^[A-Za-z][A-Za-z0-9_-]*$/;

const finiteNonNegative = z
  .number()
  .refine((v) => Number.isFinite(v) && v >= 0, 'phải là số hữu hạn ≥ 0');

export const equivalenceReferenceSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('recording-trace'),
    /** Recording id trong store dự án (trace output làm reference). */
    recording: z.string().min(1).max(256),
  }),
  z.strictObject({
    kind: z.literal('controller'),
    controller: controllerIdSchema,
  }),
]);
export type EquivalenceReference = z.infer<typeof equivalenceReferenceSchema>;

export const equivalenceCandidateSchema = z.strictObject({
  kind: z.literal('controller'),
  controller: controllerIdSchema,
});
export type EquivalenceCandidate = z.infer<typeof equivalenceCandidateSchema>;

export const equivalenceSourceSchema = z.union([
  z.strictObject({ recording: z.string().min(1).max(256) }),
  z.strictObject({ testSet: z.string().min(1).max(128) }),
]);
export type EquivalenceSource = z.infer<typeof equivalenceSourceSchema>;

export const equivalenceInputsSchema = z.strictObject({
  /** openLoop mặc định (spec §9.7 khuyến nghị); closedLoop tường minh. */
  mode: z.enum(['openLoop', 'closedLoop']).default('openLoop'),
  source: equivalenceSourceSchema,
  /** Trần thời gian sim closed-loop (ms); vắng = trọn nguồn đầu vào. */
  durationMs: z.number().int().positive().optional(),
});
export type EquivalenceInputs = z.infer<typeof equivalenceInputsSchema>;

export const equivalenceCompareSchema = z.strictObject({
  /** Glob tag so sánh (`*`/`?`); mặc định mọi tag I/Q số/bool. */
  tags: z.array(z.string().min(1).max(256)).min(1).default(['*']),
  /** Glob tag bỏ qua: liệt kê riêng, không vào điểm. */
  ignore: z.array(z.string().min(1).max(256)).default([]),
  analogTolerance: z
    .strictObject({
      abs: finiteNonNegative.default(0),
      rel: finiteNonNegative.default(0),
    })
    .default({ abs: 0, rel: 0 }),
  /** Cửa sổ sự kiện bool ±ms (biên inclusive). */
  timeToleranceMs: z.number().int().min(0).default(0),
  /** Bỏ đầu trace (ms tương đối) trước khi so. */
  warmupMs: z.number().int().min(0).default(0),
  /**
   * Ánh xạ tag candidate → tag reference khi hai controller dùng bộ
   * tag riêng (vd FN01_RUN_CMD → FN01_RUN_CMD_OLD của PLC cũ).
   * Vắng = cùng tên hai phía.
   */
  tagMap: z.record(z.string().min(1).max(256), z.string().min(1).max(256)).default({}),
});
export type EquivalenceCompare = z.infer<typeof equivalenceCompareSchema>;

export const equivalenceDefinitionSchema = z.strictObject({
  schemaVersion: z.literal(1).default(1),
  id: z.string().regex(EQUIVALENCE_ID_RE, 'id equivalence chữ/số/_/-'),
  title: z.string().min(1).max(256).optional(),
  reference: equivalenceReferenceSchema,
  candidate: equivalenceCandidateSchema,
  inputs: equivalenceInputsSchema,
  compare: equivalenceCompareSchema.default({
    tags: ['*'],
    ignore: [],
    analogTolerance: { abs: 0, rel: 0 },
    timeToleranceMs: 0,
    warmupMs: 0,
    tagMap: {},
  }),
  acceptance: z
    .strictObject({
      minScorePercent: z
        .number()
        .refine((v) => Number.isFinite(v) && v >= 0 && v <= 100, 'minScorePercent trong 0–100')
        .default(100),
    })
    .default({ minScorePercent: 100 }),
});
export type EquivalenceDefinition = z.infer<typeof equivalenceDefinitionSchema>;

// --- Kết quả so sánh (lõi @vcs/analysis sinh, server persist) ---------------

export const equivalenceClassificationSchema = z.enum([
  'identical',
  'time-shift',
  'value-diff',
  'missing',
]);
export type EquivalenceClassification = z.infer<typeof equivalenceClassificationSchema>;

export interface EquivalenceTagResult {
  tag: string;
  kind: 'bool' | 'number' | 'unknown';
  classification: EquivalenceClassification;
  /** Điểm lưới đã so (sau warmup). */
  comparedPoints: number;
  matchedPoints: number;
  /** Điểm lưới lệch (comparedPoints - matchedPoints). */
  diffSteps: number;
  /** Mốc lệch đầu/cuối (ms tương đối từ đầu trace); null khi khớp/thiếu. */
  firstDiffMs: number | null;
  lastDiffMs: number | null;
  /** Sai số tuyệt đối lớn nhất (analog); null cho bool/missing. */
  maxAbsError: number | null;
  /** Lệch thời gian cạnh lớn nhất đã ghép cặp (bool); null khi không có. */
  maxTimeShiftMs: number | null;
  refPoints: number;
  candPoints: number;
  /** Lý do missing/cảnh báo ngắn, hiện tường minh. */
  note?: string;
}

export interface EquivalenceSideInfo {
  /** Nhãn hiển thị: recording id hoặc controller id. */
  label: string;
  kind: 'recording-trace' | 'controller';
  /** recorded | derived-replay | live-run (chạy tươi testSet/closed-loop). */
  provenance: string;
  deterministic: boolean;
  /** matched | best-effort | mismatch (derived-replay). */
  status?: string;
  stepMs: number;
  totalSteps: number;
  /** Độ phủ trace: tag chuỗi/M-DB bị bỏ, điểm bị cắt trần capture. */
  coverage?: {
    capturedTags: number;
    skippedStringTags: string[];
    skippedMdbTags: string[];
    droppedTotal: number;
  };
}

export interface EquivalenceResult {
  schema: 'vcs-equivalence-result';
  version: 1;
  definitionId: string;
  definitionHash: string;
  mode: 'openLoop' | 'closedLoop';
  reference: EquivalenceSideInfo;
  candidate: EquivalenceSideInfo;
  compare: {
    tags: string[];
    ignoredTags: string[];
    analogTolerance: { abs: number; rel: number };
    timeToleranceMs: number;
    warmupMs: number;
    /** Điểm lưới bị bỏ do warmup (mọi tag). */
    warmupDroppedPoints: number;
    /** 'zero-order-hold' khi stepMs hai phía lệch; null khi cùng lưới. */
    resampled: 'zero-order-hold' | null;
    durationMs: number;
  };
  tags: EquivalenceTagResult[];
  counts: Record<EquivalenceClassification, number>;
  /** % tag đạt (identical+time-shift)/tổng tag so sánh. */
  scorePercent: number;
  /** % điểm lưới khớp trên mọi tag so sánh. */
  timeMatchPercent: number;
  minScorePercent: number;
  /** Verdict gốc (chưa chấp nhận khác biệt). */
  verdict: 'pass' | 'fail';
  firstDiffMs: number | null;
  /** true khi một phía không tất định/derived-replay best-effort. */
  bestEffort: boolean;
  warnings: Diagnostic[];
}

/** Chấp nhận khác biệt (audit append-only, không sửa kết quả gốc). */
export interface EquivalenceAccepted {
  tag: string;
  fromMs?: number;
  toMs?: number;
  reason: string;
  actor: string;
  role: Role;
  at: string;
}

export interface EquivalenceVerdictView {
  verdict: 'pass' | 'fail';
  scorePercent: number;
  minScorePercent: number;
  /** Tag value-diff chưa được chấp nhận phủ hết khoảng lệch. */
  unacceptedValueDiffTags: string[];
  acceptedTags: string[];
}

// --- DTO API ------------------------------------------------------------------

export interface EquivalenceDefinitionDto {
  id: string;
  title?: string;
  /** Đường dẫn tương đối verify/equivalence/<file>.yaml. */
  path: string;
  hash: string;
  definition?: EquivalenceDefinition;
  diagnostics: Diagnostic[];
}

export interface EquivalenceDefinitionsDto {
  items: EquivalenceDefinitionDto[];
  /** Controller khai trong dự án (chọn reference/candidate). */
  controllers: Array<{ id: string; mode: string; deterministic: boolean }>;
  recordings: Array<{ id: string; label?: string; deterministic: boolean; ended?: string }>;
  testSets: string[];
  diagnostics: Diagnostic[];
}

export const equivalenceValidateBodySchema = z.strictObject({
  /** YAML định nghĩa nháp để validate (không ghi file). */
  yaml: z.string().min(1).max(256 * 1024).optional(),
  /** Hoặc id định nghĩa đã có trong verify/equivalence/. */
  definitionId: z.string().min(1).max(128).optional(),
  /** Lưu YAML thành verify/equivalence/<id>.yaml (chỉ engineer). */
  save: z.boolean().optional(),
});
export type EquivalenceValidateBody = z.infer<typeof equivalenceValidateBodySchema>;

export interface EquivalenceValidateDto {
  ok: boolean;
  definition?: EquivalenceDefinition;
  hash?: string;
  path?: string;
  /** Tag glob resolve được (khi có ngữ cảnh dự án). */
  resolvedTags?: string[];
  ignoredTags?: string[];
  diagnostics: Diagnostic[];
}

export const equivalenceRunBodySchema = z.strictObject({
  definitionId: z.string().min(1).max(128),
});
export type EquivalenceRunBody = z.infer<typeof equivalenceRunBodySchema>;

export interface EquivalenceRunDto {
  id: string;
  definitionId?: string;
  definitionHash?: string;
  mode?: string;
  status: string;
  started?: string;
  ended?: string;
  actor?: string;
  baselineId?: string;
  /** attached | dirty | no-baseline (ghi rõ, không gắn giả). */
  baselineState?: string;
  scorePercent?: number;
  timeMatchPercent?: number;
  verdict?: 'pass' | 'fail';
  /** Verdict sau chấp nhận khác biệt (tính lại khi đọc). */
  effectiveVerdict?: 'pass' | 'fail';
  bestEffort?: boolean;
  firstDiffMs?: number | null;
  counts?: Record<EquivalenceClassification, number>;
  error?: string;
}

export interface EquivalenceRunDetailDto extends EquivalenceRunDto {
  result?: EquivalenceResult;
  accepted: EquivalenceAccepted[];
  verdictView?: EquivalenceVerdictView;
  selection?: unknown;
  traces: Array<{ kind: string; artifactId: string }>;
}

export const equivalenceAcceptBodySchema = z.strictObject({
  tag: z.string().min(1).max(256),
  fromMs: z.number().int().min(0).optional(),
  toMs: z.number().int().min(0).optional(),
  reason: z.string().min(1).max(2000),
});
export type EquivalenceAcceptBody = z.infer<typeof equivalenceAcceptBodySchema>;

export interface EquivalenceSeriesDto {
  tag: string;
  kind: 'bool' | 'number' | 'unknown';
  classification?: EquivalenceClassification;
  firstDiffMs: number | null;
  analogTolerance: { abs: number; rel: number };
  timeToleranceMs: number;
  reference: Array<{ tMs: number; value: boolean | number }>;
  candidate: Array<{ tMs: number; value: boolean | number }>;
  /** Vùng dung sai analog quanh reference (ref±(abs+rel·|ref|)). */
  toleranceBand: Array<{ tMs: number; low: number; high: number }>;
  downsampled: boolean;
}
