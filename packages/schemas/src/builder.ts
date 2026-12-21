// Schema API scenario builder — @vcs/schemas (M6 §9.3, P6.3.4,
// Q1/Q2/Q3 anh Tiến chốt A 2026-12-21, docs/plans/P6.3.4.md).
// Q1: chỉ ghi tests/manual/**; generated/recorded chỉ-đọc copy sang
// manual giữ provenance. Q2: draft cô lập không bằng chứng. Q3: tham
// số hóa có kiểu tick từng lần, id project.* cấm shadow core.*.

import { z } from 'zod';

import type { Diagnostic } from './common.js';
import { scenarioParamTypeSchema } from './scenario.js';

const scalarSchema = z.union([z.boolean(), z.number(), z.string()]);

/** Document builder truyền qua API: envelope gốc + test đang sửa. */
export const builderDocumentSchema = z.strictObject({
  file: z.string().min(1),
  form: z.enum(['suite', 'single']),
  raw: z.record(z.string(), z.unknown()),
  testIndex: z.number().int().min(-1),
});
export type BuilderDocumentDto = z.infer<typeof builderDocumentSchema>;

export type BuilderSourceKind =
  | 'manual'
  | 'recorded'
  | 'generated'
  | 'other'
  | 'template'
  | 'recording-draft';

export interface BuilderTestSummary {
  /** Đường dẫn file test/template tương đối gốc dự án. */
  path: string;
  id: string;
  title?: string;
  source: BuilderSourceKind;
  /** true khi không ghi trực tiếp được (generated/recorded/template). */
  readOnly: boolean;
  readOnlyReason?: string;
  tags: string[];
  requirement: string[];
  /** Provenance generated gốc (giữ khi copy sang manual). */
  generated?: Record<string, unknown>;
}

export interface BuilderTestsResponse {
  tests: BuilderTestSummary[];
  diagnostics: Diagnostic[];
}

export interface BuilderPickerData {
  tags: string[];
  equipment: { id: string; model: string; roles: string[]; faults: string[] }[];
}

export interface BuilderTestResponse {
  summary: BuilderTestSummary;
  document: BuilderDocumentDto;
  yaml: string;
  etag: string | null;
  diagnostics: Diagnostic[];
  picker: BuilderPickerData;
}

export const builderSaveBodySchema = z.strictObject({
  path: z.string().min(1),
  document: builderDocumentSchema,
  /** etag file hiện tại; null = file chưa tồn tại (tạo mới). */
  etag: z.string().min(1).nullable(),
  /** Xác nhận mất comment/chuẩn hóa định dạng sau khi xem diff. */
  confirmCommentLoss: z.boolean().default(false),
});
export type BuilderSaveBody = z.infer<typeof builderSaveBodySchema>;

export interface BuilderSaveResponse {
  path: string;
  id: string;
  etag: string;
  yaml: string;
  warnings: Diagnostic[];
}

export const builderValidateBodySchema = z.strictObject({
  document: builderDocumentSchema.optional(),
  yaml: z.string().optional(),
  path: z.string().min(1).optional(),
  id: z.string().min(1).optional(),
});
export type BuilderValidateBody = z.infer<typeof builderValidateBodySchema>;

export interface BuilderValidateResponse {
  diagnostics: Diagnostic[];
  /** Document parse lại từ YAML (vắng khi YAML lỗi — UI giữ timeline cuối). */
  document?: BuilderDocumentDto;
  yaml?: string;
}

export const builderRunDraftBodySchema = z.strictObject({
  document: builderDocumentSchema,
  timeoutMs: z.number().int().min(1000).max(600000).default(60000),
  seed: z.number().int().optional(),
});
export type BuilderRunDraftBody = z.infer<typeof builderRunDraftBodySchema>;

export interface BuilderDraftExpectation {
  id: string;
  kind: string;
  expr: string;
  status: string;
  armedAtMs: number;
  deadlineMs?: number;
  resolvedAtMs?: number;
  timeToMs?: number;
}

export interface BuilderDraftResult {
  draft: true;
  evidence: false;
  testId: string;
  status: string;
  simDurationMs: number;
  expectations: BuilderDraftExpectation[];
  steps: { t: number; kind: string; summary: string; ok: boolean }[];
  trace: { t: number; tag: string; value: boolean | number | string }[];
  traceTruncated: boolean;
  warnings: Diagnostic[];
  error?: { code: string; message: string };
}

export const builderParameterSelectionSchema = z.strictObject({
  name: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'tên tham số chỉ gồm chữ/số/_'),
  type: scenarioParamTypeSchema,
  occurrences: z.array(z.string().min(1)).min(1),
  default: scalarSchema.optional(),
  required: z.boolean().default(false),
  min: z.number().optional(),
  max: z.number().optional(),
  enum: z.array(scalarSchema).min(1).optional(),
  description: z
    .strictObject({ vi: z.string().min(1), en: z.string().min(1) })
    .optional(),
});
export type BuilderParameterSelection = z.infer<typeof builderParameterSelectionSchema>;

export const builderParameterizeBodySchema = z.strictObject({
  test: z.record(z.string(), z.unknown()),
  sourceFile: z.string().min(1),
  id: z.string().min(1),
  title: z.strictObject({ vi: z.string().min(1), en: z.string().min(1) }),
  category: z.string().min(1),
  severity: z.enum(['major', 'minor']),
  tags: z.array(z.string()).default([]),
  requirement: z.array(z.string()).default([]),
  equipmentId: z.string().min(1).optional(),
  applicability: z.strictObject({
    models: z.array(z.string().min(1)),
    rolesRequired: z.array(z.string()).default([]),
    faultsRequired: z.array(z.string()).default([]),
    presetsRequired: z.array(z.string()).default([]),
    where: z.string().optional(),
  }),
  parameters: z.array(builderParameterSelectionSchema).default([]),
  /** etag file scenarios/<id>.yaml hiện tại khi ghi đè; null = tạo mới. */
  etag: z.string().min(1).nullable().default(null),
});
export type BuilderParameterizeBody = z.infer<typeof builderParameterizeBodySchema>;

export interface BuilderParameterizePreview {
  templateId: string;
  path: string;
  yaml: string;
  etag: string | null;
  sourceHash: string;
  /** Expand thử: thiết bị gốc + cùng model; so chữ ký với test gốc. */
  expansions: {
    equipmentId: string;
    testIds: string[];
    signatureMatchesSource: boolean | null;
    unbound: { template: string; reason: string; code: string }[];
  }[];
  diagnostics: Diagnostic[];
}

export interface BuilderParameterizeApplyResponse {
  templateId: string;
  path: string;
  etag: string;
  version: number;
  sourceHash: string;
  diagnostics: Diagnostic[];
}
