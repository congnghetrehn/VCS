// Sổ nguồn dữ liệu + profile bảng tổng quát — @vcs/schemas
// (docs/specs/M6-webapp-spec.md/§7.1, P6.1.2; Q1–Q3 anh Tiến chốt A
// 2026-12-20: file nguồn chép vào sources/files/<id>-<hash8>.<ext>,
// staging preview rồi commit một giao dịch, profile ở
// sources/profiles/<source-id>.yaml).

import { z } from 'zod';

/** Loại nguồn (tập con §7.1; fat-procedure P6.3.7, plc-archive P6.8.2). */
export const sourceKindSchema = z.enum([
  'io-list',
  'ce-matrix',
  'tia-export',
  'motor-list',
  'instrument-list',
  'scada-tags',
  'fat-procedure',
  'plc-archive',
]);
export type SourceKind = z.infer<typeof sourceKindSchema>;
export const SOURCE_KINDS: readonly SourceKind[] = sourceKindSchema.options;

export const sourceStatusSchema = z.enum(['new', 'imported', 'stale', 'error']);
export type SourceStatus = z.infer<typeof sourceStatusSchema>;

/** Id nguồn: slug an toàn cho tên file sources/files/<id>-<hash8>.<ext>. */
export const SOURCE_ID_RE = /^[a-z0-9][a-z0-9_-]*$/;
export const sourceIdSchema = z.string().regex(SOURCE_ID_RE, 'id nguồn phải là slug [a-z0-9_-]');

export const SHA256_RE = /^[0-9a-f]{64}$/;

/**
 * Đường dẫn tương đối trong dự án (path/profile/targets của sổ): dùng `/`,
 * không tuyệt đối/ổ đĩa Windows/backslash, không đoạn rỗng/`.`/`..` —
 * sổ sửa tay không được trỏ ra ngoài thư mục dự án (traversal).
 */
export function isProjectRelativePath(path: string): boolean {
  if (path.includes('\\') || path.startsWith('/') || /^[A-Za-z]:/.test(path)) return false;
  return path.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..');
}
export const projectRelativePathSchema = z
  .string()
  .min(1)
  .refine(isProjectRelativePath, 'đường dẫn phải tương đối trong dự án (không .., tuyệt đối hay backslash)');


/** Counts intake ghi vào sổ (mirror IntakeCounts của @vcs/importers —
 * schemas không import importers; server map 1-1 khi ghi sổ). */
export const sourceIntakeCountsSchema = z.object({
  programs: z.number().int().min(0),
  dataTypes: z.number().int().min(0),
  tags: z.number().int().min(0),
  routines: z.number().int().min(0),
  rungs: z.number().int().min(0),
  textLines: z.number().int().min(0),
  modules: z.number().int().min(0),
  tasks: z.number().int().min(0),
  addOns: z.number().int().min(0),
  diagnostics: z.object({
    error: z.number().int().min(0),
    warning: z.number().int().min(0),
    info: z.number().int().min(0),
  }),
});
export type SourceIntakeCounts = z.infer<typeof sourceIntakeCountsSchema>;

/**
 * Khối intake của mục kind `plc-archive` (P6.8.2 Q1=A): file gốc +
 * snapshot viewer ở ArtifactStore `.vcs/artifacts/` ngoài git, sổ chỉ
 * giữ hash/fingerprint/counts. `path` của entry trỏ artifact file gốc
 * (`.vcs/artifacts/<2>/<sha256>`), `hash` là sha256 file gốc.
 */
export const sourceIntakeSchema = z.object({
  fingerprint: z.string().regex(SHA256_RE),
  rungVersion: z.string().min(1).optional(),
  modelVersion: z.number().int().min(1),
  fileSizeBytes: z.number().int().min(0),
  archiveEntries: z.number().int().min(0).optional(),
  originalArtifact: z.string().regex(SHA256_RE),
  snapshotArtifact: z.string().regex(SHA256_RE),
  counts: sourceIntakeCountsSchema,
  protectedBlocks: z.number().int().min(0),
});
export type SourceIntake = z.infer<typeof sourceIntakeSchema>;

/**
 * Một mục sổ nguồn (sources/sources.yaml v1).
 * - `hash`: sha256 của file nguồn tại lần import gần nhất; vắng mặt khi
 *   nguồn mới đăng ký/gợi ý legacy chưa import (không bịa hash quá khứ).
 * - `status`: trạng thái lưu; khi đọc server tính lại stale/error theo
 *   hash hiện tại của file (lõi thuần @vcs/analysis computeSourceStatus).
 * - `targets`: file định nghĩa đã ghi ở lần import gần nhất.
 */
export const sourceEntrySchema = z.object({
  id: sourceIdSchema,
  kind: sourceKindSchema,
  name: z.string().min(1),
  path: projectRelativePathSchema,
  hash: z.string().regex(SHA256_RE).optional(),
  profile: projectRelativePathSchema.optional(),
  lastImportAt: z.string().min(1).optional(),
  lastImportBy: z.string().min(1).optional(),
  status: sourceStatusSchema.default('new'),
  targets: z.array(projectRelativePathSchema).default([]),
  note: z.string().optional(),
  intake: sourceIntakeSchema.optional(),
}).superRefine((entry, ctx) => {
  if (entry.kind === 'plc-archive') {
    if (entry.intake === undefined) {
      ctx.addIssue({ code: 'custom', path: ['intake'], message: 'mục plc-archive phải có khối intake' });
    }
    if (entry.hash === undefined) {
      ctx.addIssue({ code: 'custom', path: ['hash'], message: 'mục plc-archive phải có hash file gốc' });
    }
    if (entry.intake !== undefined && entry.hash !== undefined && entry.intake.originalArtifact !== entry.hash) {
      ctx.addIssue({
        code: 'custom',
        path: ['intake', 'originalArtifact'],
        message: 'originalArtifact phải bằng hash file gốc của mục sổ',
      });
    }
  } else if (entry.intake !== undefined) {
    ctx.addIssue({ code: 'custom', path: ['intake'], message: 'khối intake chỉ dành cho kind plc-archive' });
  }
});
export type SourceEntry = z.infer<typeof sourceEntrySchema>;

/**
 * Baseline tư vấn intake (P6.8.3 Q2=A): tham chiếu một mục plc-archive
 * đã intake + ghim fingerprint/hash tại thời điểm đặt, lưu trong sổ
 * nguồn kèm audit append-only phía server. Không khóa FAT, không sửa
 * bất biến baseline/chữ ký M6.3; archive nguồn bị xóa thì baseline treo
 * hiện rõ và diff báo INTAKE-E018, không làm hỏng cả sổ.
 */
export const intakeBaselineSchema = z.object({
  id: sourceIdSchema,
  name: z.string().min(1).max(200),
  archiveId: sourceIdSchema,
  fingerprint: z.string().regex(SHA256_RE),
  fileSha256: z.string().regex(SHA256_RE),
  rungVersion: z.string().min(1).optional(),
  modelVersion: z.number().int().min(1),
  note: z.string().max(1000).optional(),
  createdAt: z.string().min(1),
  createdBy: z.string().min(1),
});
export type IntakeBaseline = z.infer<typeof intakeBaselineSchema>;

export const sourcesFileSchema = z.object({
  schemaVersion: z.literal(1),
  sources: z.array(sourceEntrySchema).default([]),
  intakeBaselines: z.array(intakeBaselineSchema).optional(),
});
export type SourcesFile = z.infer<typeof sourcesFileSchema>;

/**
 * Profile bảng tổng quát cho motor-list/instrument-list/scada-tags
 * (sources/profiles/<source-id>.yaml). `mapping`: trường đích → tên cột
 * header (hoặc chữ cột A/B…). `headers`: bộ header lúc lưu profile —
 * header hiện tại không khớp thì gợi ý mapping lại (SRC-E004), không
 * dùng lén profile cũ.
 */
export const tableProfileSchema = z.object({
  name: z.string().min(1),
  kind: sourceKindSchema.optional(),
  format: z.enum(['csv', 'xlsx']).optional(),
  sheet: z.string().min(1).optional(),
  headerRow: z.number().int().positive().default(1),
  firstDataRow: z.number().int().positive().optional(),
  delimiter: z.enum(['auto', ',', ';', '\t', '|']).default('auto'),
  encoding: z.enum(['auto', 'utf-8', 'utf-16le', 'utf-16be', 'windows-1252']).default('auto'),
  mapping: z.record(z.string().min(1), z.string().min(1)).default({}),
  headers: z.array(z.string()).optional(),
});
export type TableProfile = z.infer<typeof tableProfileSchema>;

/** Entity SCADA chuẩn hóa (sources/<id>.entities.yaml) — KHÔNG ghi tags.yaml. */
export const scadaEntitySchema = z.object({
  name: z.string().min(1),
  address: z.string().min(1).optional(),
  type: z.string().min(1).optional(),
  engMin: z.number().optional(),
  engMax: z.number().optional(),
  unit: z.string().min(1).optional(),
  description: z.string().optional(),
});
export type ScadaEntity = z.infer<typeof scadaEntitySchema>;

export const scadaEntitiesFileSchema = z.object({
  schemaVersion: z.literal(1),
  source: sourceIdSchema,
  entities: z.array(scadaEntitySchema).default([]),
});
export type ScadaEntitiesFile = z.infer<typeof scadaEntitiesFileSchema>;

/** Giới hạn file nguồn chép vào dự án (Q1=A: 50MB). */
export const SOURCE_FILE_LIMIT_BYTES = 50 * 1024 * 1024;
