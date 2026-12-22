// DTO/body báo cáo + gói FAT — @vcs/schemas (M6 §9.11, P6.3.9
// Q1–Q3=A docs/plans/P6.3.9.md). Web chỉ import schemas nên DTO ở
// đây; mô hình/render/verify thật ở @vcs/report (server/CLI dùng).

import { z } from 'zod';
import type { Diagnostic } from './common.js';

export const reportKindSchema = z.enum([
  'fat',
  'run',
  'coverage',
  'design-review',
  'consistency',
  'traceability',
  'sat',
  'loopcheck',
  'equivalence',
  'mutation',
  'calibration',
  'training',
]);
export type ReportKind = z.infer<typeof reportKindSchema>;

export const reportFormatSchema = z.enum(['html', 'xlsx', 'json', 'junit', 'pdf']);
export type ReportFormat = z.infer<typeof reportFormatSchema>;

export const reportLanguageSchema = z.enum(['vi', 'en', 'bilingual']);
export type ReportLanguage = z.infer<typeof reportLanguageSchema>;

export interface ReportTemplateDto {
  /** 'core-reports' mặc định hoặc 'reports/template.yaml' của dự án. */
  source: string;
  documentNumber: string;
  revision: string;
  language: ReportLanguage;
  paper: string;
  logoText: string;
  diagnostics: Diagnostic[];
}

export interface ReportKindDto {
  kind: ReportKind;
  /** false = chưa có dữ liệu-phase mở, không báo cáo rỗng giả. */
  available: boolean;
  /** Phase mở loại này khi chưa available. */
  phase?: string;
  /** Nguồn chọn được (phiên FAT/run) khi loại cần nguồn. */
  needsSource: 'fat-session' | 'run' | 'none';
}

export interface ReportTemplatesDto {
  template: ReportTemplateDto;
  kinds: ReportKindDto[];
  formats: ReportFormat[];
  pdf: { available: boolean; detail: string };
  sessions: Array<{ id: string; procedureId: string; state: string }>;
  runs: Array<{ id: string; status: string; started?: string }>;
}

export const reportBuildBodySchema = z.strictObject({
  kind: reportKindSchema,
  format: reportFormatSchema.default('html'),
  /** Phiên FAT (kind=fat) hoặc run id (kind=run). */
  sourceId: z.string().min(1).max(256).optional(),
  language: reportLanguageSchema.optional(),
  /** Chỉ xem trước: không ghi artifact/audit (mọi vai xem được). */
  preview: z.boolean().optional(),
});
export type ReportBuildBody = z.infer<typeof reportBuildBodySchema>;

export interface ReportBuildDto {
  kind: ReportKind;
  format: ReportFormat;
  filename: string;
  mime: string;
  size: number;
  sha256: string;
  /** Hash nội dung báo cáo (loại thời điểm sinh). */
  contentHash: string;
  draft: boolean;
  /** Artifact đã lưu (vắng khi preview). */
  artifactId?: string;
  /** HTML xem trước (chỉ khi preview + format html). */
  html?: string;
  diagnostics: Diagnostic[];
}

export const fatPackageBuildBodySchema = z.strictObject({
  /** true = đóng gói DRAFT tường minh (bắt buộc khi chưa complete). */
  draft: z.boolean().optional(),
  /** Kèm report.pdf khi Chromium có; không có → lỗi tường minh. */
  includePdf: z.boolean().optional(),
  language: reportLanguageSchema.optional(),
});
export type FatPackageBuildBody = z.infer<typeof fatPackageBuildBodySchema>;

export interface FatPackageDto {
  sessionId: string;
  state: string;
  draft: boolean;
  filename: string;
  mime: string;
  size: number;
  sha256: string;
  artifactId: string;
  contentHash?: string;
  fileCount: number;
  diagnostics: Diagnostic[];
}

export const packageVerifyBodySchema = z.strictObject({
  filename: z.string().min(1).max(255),
  contentBase64: z.string().min(1),
});
export type PackageVerifyBody = z.infer<typeof packageVerifyBodySchema>;

export interface PackageVerifyItemDto {
  path: string;
  status: 'ok' | 'mismatch' | 'missing' | 'extra' | 'renamed';
  detail?: string;
}

export interface PackageVerifyDto {
  /** 0 đạt / 2 lệch / 3 hỏng (parity CLI). */
  exitCode: 0 | 2 | 3;
  ok: boolean;
  draft?: boolean;
  sessionId?: string;
  contentHash?: string;
  items: PackageVerifyItemDto[];
  diagnostics: Diagnostic[];
}

export interface ReportHistoryItemDto {
  at: string;
  actor: string;
  role: string;
  action: string;
  entity: string;
  detail?: unknown;
}
