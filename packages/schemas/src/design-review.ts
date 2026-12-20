// Design review C&E/sequence — @vcs/schemas (docs/specs/
// M6-webapp-spec.md/§7.5, P6.1.5; Q1/Q2 anh Tiến chốt A 2026-12-20):
// 12 quy tắc DR-001…012, finding có bằng chứng hàng/cột C&E + gợi ý
// sửa; chấp nhận rủi ro lưu file định nghĩa `tests/design-review.yaml`
// (không DB/migration), audit append-only ở biên server/CLI.
// DR-010/011 (sequence) lõi đủ nhưng chưa có schema sequences/*.yaml
// (M6.3) nên biên I/O chưa cấp dữ liệu — trạng thái not-run tường minh,
// không bịa định dạng file.

import { z } from 'zod';
import { diagnosticSchema, type Diagnostic } from './common.js';

export const DESIGN_REVIEW_RULES = [
  'DR-001',
  'DR-002',
  'DR-003',
  'DR-004',
  'DR-005',
  'DR-006',
  'DR-007',
  'DR-008',
  'DR-009',
  'DR-010',
  'DR-011',
  'DR-012',
] as const;
export const designReviewRuleSchema = z.enum(DESIGN_REVIEW_RULES);
export type DesignReviewRule = z.infer<typeof designReviewRuleSchema>;

/**
 * Đối tượng của finding — trường cấu trúc riêng (không nhét vào chuỗi
 * key mờ) để rename equipment/tag quét cập nhật `tests/design-review.yaml`
 * cùng giao dịch (reference graph P6.1.1).
 */
export const designReviewSubjectSchema = z.strictObject({
  equipment: z.string().min(1).optional(),
  relatedEquipment: z.string().min(1).optional(),
  cause: z.string().min(1).optional(),
  effect: z.string().min(1).optional(),
  tag: z.string().min(1).optional(),
  sequence: z.string().min(1).optional(),
  /** Thành viên chu trình DR-006 (đã sắp xếp). */
  members: z.array(z.string().min(1)).optional(),
});
export type DesignReviewSubject = z.infer<typeof designReviewSubjectSchema>;

/** Khóa tất định của finding từ rule + subject (khớp acceptance). */
export function designReviewKey(
  rule: DesignReviewRule,
  subject: DesignReviewSubject,
): string {
  const parts = [
    rule,
    `equipment=${subject.equipment ?? ''}`,
    `related=${subject.relatedEquipment ?? ''}`,
    `cause=${subject.cause ?? ''}`,
    `effect=${subject.effect ?? ''}`,
    `tag=${subject.tag ?? ''}`,
    `sequence=${subject.sequence ?? ''}`,
    `members=${[...(subject.members ?? [])].sort().join('+')}`,
  ];
  return parts.join('|');
}

/** Một mục chấp nhận rủi ro trong tests/design-review.yaml (Q1). */
export const designReviewAcceptanceSchema = z.strictObject({
  rule: designReviewRuleSchema,
  equipment: z.string().min(1).optional(),
  relatedEquipment: z.string().min(1).optional(),
  cause: z.string().min(1).optional(),
  effect: z.string().min(1).optional(),
  tag: z.string().min(1).optional(),
  sequence: z.string().min(1).optional(),
  members: z.array(z.string().min(1)).optional(),
  /** Lý do chấp nhận rủi ro (bắt buộc — không chấp nhận im lặng). */
  note: z.string().min(1),
  acceptedBy: z.string().min(1),
  /** ISO wall time nhãn hiển thị/audit (không vào logic tất định). */
  acceptedAt: z.string().min(1),
});
export type DesignReviewAcceptance = z.infer<typeof designReviewAcceptanceSchema>;

export function acceptanceSubject(a: DesignReviewAcceptance): DesignReviewSubject {
  return {
    ...(a.equipment !== undefined ? { equipment: a.equipment } : {}),
    ...(a.relatedEquipment !== undefined ? { relatedEquipment: a.relatedEquipment } : {}),
    ...(a.cause !== undefined ? { cause: a.cause } : {}),
    ...(a.effect !== undefined ? { effect: a.effect } : {}),
    ...(a.tag !== undefined ? { tag: a.tag } : {}),
    ...(a.sequence !== undefined ? { sequence: a.sequence } : {}),
    ...(a.members !== undefined ? { members: a.members } : {}),
  };
}

export function acceptanceKey(a: DesignReviewAcceptance): string {
  return designReviewKey(a.rule, acceptanceSubject(a));
}

/** File định nghĩa chấp nhận rủi ro v1 (Q1: file/git, không DB). */
export const designReviewFileSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    acceptances: z.array(designReviewAcceptanceSchema).default([]),
  })
  .refine(
    (f) => new Set(f.acceptances.map(acceptanceKey)).size === f.acceptances.length,
    { message: 'trùng mục chấp nhận rủi ro (cùng rule + đối tượng)' },
  );
export type DesignReviewFile = z.infer<typeof designReviewFileSchema>;

/** Bằng chứng của finding: hàng/cột C&E, cạnh topology, sequence… */
export const designReviewEvidenceSchema = z.object({
  source: z.enum(['ce', 'topology', 'equipment', 'tag', 'sequence']),
  detail: z.string().min(1),
  cause: z.string().min(1).optional(),
  effect: z.string().min(1).optional(),
  /** Hàng/cột trong file C&E gốc (src của cell/cause/effect). */
  row: z.number().int().min(1).optional(),
  col: z.number().int().min(1).optional(),
  file: z.string().min(1).optional(),
});
export type DesignReviewEvidence = z.infer<typeof designReviewEvidenceSchema>;

export const designReviewFindingSchema = z.object({
  key: z.string().min(1),
  rule: designReviewRuleSchema,
  severity: z.enum(['error', 'warning']),
  status: z.enum(['open', 'accepted']),
  subject: designReviewSubjectSchema,
  message: z.string().min(1),
  /** Gợi ý sửa (hướng sửa cụ thể, §7.5). */
  suggestion: z.string().min(1),
  evidence: z.array(designReviewEvidenceSchema).min(1),
  acceptance: designReviewAcceptanceSchema.optional(),
});
export type DesignReviewFinding = z.infer<typeof designReviewFindingSchema>;

/** Trạng thái chạy từng rule: not-run phải có lý do tường minh (Q2). */
export const designReviewRuleStatusSchema = z.object({
  rule: designReviewRuleSchema,
  status: z.enum(['ran', 'not-run']),
  findings: z.number().int().min(0),
  reason: z.string().min(1).optional(),
});
export type DesignReviewRuleStatus = z.infer<typeof designReviewRuleStatusSchema>;

export const designReviewSummarySchema = z.object({
  total: z.number().int().min(0),
  open: z.number().int().min(0),
  accepted: z.number().int().min(0),
  /** Đếm finding mở theo mức (accepted không tính vào Problems). */
  errors: z.number().int().min(0),
  warnings: z.number().int().min(0),
  byRule: z.record(z.string(), z.number().int().min(0)),
});
export type DesignReviewSummary = z.infer<typeof designReviewSummarySchema>;

export const designReviewResultSchema = z.object({
  findings: z.array(designReviewFindingSchema),
  rules: z.array(designReviewRuleStatusSchema),
  summary: designReviewSummarySchema,
  /** Acceptance không khớp finding nào (đã sửa/xóa nguyên nhân) — lộ ra, không xóa im lặng. */
  staleAcceptances: z.array(designReviewAcceptanceSchema),
  diagnostics: z.array(diagnosticSchema),
});
export type DesignReviewResult = Omit<z.infer<typeof designReviewResultSchema>, 'diagnostics'> & {
  diagnostics: Diagnostic[];
};

/** Body accept/revoke qua API (engineer, audit design-review.*). */
export const designReviewAcceptBodySchema = z.object({
  key: z.string().min(1),
  note: z.string().min(1),
});
export type DesignReviewAcceptBody = z.infer<typeof designReviewAcceptBodySchema>;

export const designReviewRevokeBodySchema = z.object({
  key: z.string().min(1),
});
export type DesignReviewRevokeBody = z.infer<typeof designReviewRevokeBodySchema>;
