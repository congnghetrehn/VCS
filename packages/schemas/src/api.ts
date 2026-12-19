// Schema REST /api/v1 dùng chung — @vcs/schemas
// (docs/specs/M6-webapp-spec.md/§14, P6.0.2: chỉ files/jobs/audit/env;
// các nhóm còn lại thêm ở phase sở hữu). Server validate ở biên bằng
// các schema này; web (P6.0.4+) dùng cùng kiểu, không tự chế.

import { z } from 'zod';
import { diagnosticSchema } from './common.js';
import { roleSchema } from './roles.js';

/** Lỗi API v1: luôn là một Diagnostic đầy đủ (đối tượng/vị trí/hướng sửa). */
export const apiErrorSchema = z.object({ error: diagnosticSchema });
export type ApiError = z.infer<typeof apiErrorSchema>;

/** Phân trang danh sách (jobs/audit): limit 1..200 mặc định 50, offset ≥ 0. */
export const paginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export function pageSchema<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    total: z.number().int().min(0),
    limit: z.number().int().min(1),
    offset: z.number().int().min(0),
  });
}

// --- Files (FileService, §3.2) ------------------------------------------------

export const fileEntrySchema = z.object({
  /** Đường dẫn tương đối gốc dự án, dấu `/`. */
  path: z.string().min(1),
  kind: z.enum(['file', 'dir']),
  /** Byte; thư mục = 0. */
  size: z.number().int().min(0),
  /** sha256 hex của nội dung (file); thư mục không có etag. */
  etag: z.string().regex(/^[0-9a-f]{64}$/).optional(),
});
export type FileEntry = z.infer<typeof fileEntrySchema>;

export const fileReadSchema = z.object({
  path: z.string().min(1),
  etag: z.string().regex(/^[0-9a-f]{64}$/),
  size: z.number().int().min(0),
  /** Nội dung text (UTF-8); file binary trả base64 ở `contentBase64`. */
  content: z.string().optional(),
  contentBase64: z.string().optional(),
});
export type FileRead = z.infer<typeof fileReadSchema>;

/** PUT /api/v1/files?path=… — If-Match ở header; body một trong hai dạng. */
export const fileWriteBodySchema = z
  .object({
    content: z.string().optional(),
    contentBase64: z.string().optional(),
  })
  .refine((b) => (b.content === undefined) !== (b.contentBase64 === undefined), {
    message: 'body phải có đúng một trong content / contentBase64',
  });
export type FileWriteBody = z.infer<typeof fileWriteBodySchema>;

export const fileRenameBodySchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
});
export type FileRenameBody = z.infer<typeof fileRenameBodySchema>;

// --- Jobs (JobService, §3.2/§16) ----------------------------------------------

export const jobLaneSchema = z.enum(['sim', 'cpu', 'io']);
export type JobLane = z.infer<typeof jobLaneSchema>;

export const jobStateSchema = z.enum([
  'queued',
  'running',
  'cancelling',
  'done',
  'error',
  'cancelled',
]);
export type JobState = z.infer<typeof jobStateSchema>;

export const jobSummarySchema = z.object({
  id: z.string().min(1),
  kind: z.string().min(1),
  lane: jobLaneSchema,
  state: jobStateSchema,
  /** 0..100; job chưa chạy = 0, done = 100. */
  progress: z.number().min(0).max(100),
  actor: z.string().optional(),
  role: roleSchema.optional(),
  createdAt: z.string(),
  startedAt: z.string().optional(),
  endedAt: z.string().optional(),
  /** Artifact id (sha256) của log đầy đủ / kết quả khi job kết thúc. */
  logArtifact: z.string().optional(),
  resultArtifact: z.string().optional(),
  error: diagnosticSchema.optional(),
});
export type JobSummary = z.infer<typeof jobSummarySchema>;

// --- Audit (append-only, §3.4) -------------------------------------------------

export const auditEntrySchema = z.object({
  id: z.number().int().min(1),
  /** Wall time ISO — chỉ nhãn hiển thị/audit, không vào logic tất định. */
  at: z.string(),
  /** Nhãn tự khai của người thao tác (không phải xác thực doanh nghiệp). */
  actor: z.string(),
  /** Vai đã xác thực bằng token (hoặc engineer ngầm localhost). */
  role: roleSchema,
  action: z.string().min(1),
  entity: z.string().min(1),
  detail: z.record(z.string(), z.unknown()).optional(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

// --- Env health ----------------------------------------------------------------

export const envHealthSchema = z.object({
  ok: z.boolean(),
  version: z.string(),
  protocol: z.object({ ws: z.array(z.number().int()), rest: z.string() }),
  store: z.object({
    schemaVersion: z.number().int().min(0),
    journalMode: z.string(),
  }),
  /** Vai của kết nối hiện tại (đã xác thực / ngầm localhost). */
  role: roleSchema,
  actor: z.string(),
  /** Nhắc rõ giới hạn: roles-lite không phải xác thực doanh nghiệp. */
  authNote: z.string(),
});
export type EnvHealth = z.infer<typeof envHealthSchema>;

// --- workspace.yaml (AuthLite config, §3.4) --------------------------------------

/**
 * Băm scrypt của token vai trò, tham số nằm trong chuỗi:
 * `scrypt$N$r$p$<salt base64>$<hash base64>`. Token thô không bao giờ
 * nằm trong file này.
 */
export const tokenHashSchema = z
  .string()
  .regex(/^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/, {
    message: 'băm token phải dạng scrypt$N$r$p$salt$hash (base64)',
  });

export const workspaceConfigSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  auth: z
    .object({
      tokens: z
        .object({
          engineer: tokenHashSchema.optional(),
          witness: tokenHashSchema.optional(),
          instructor: tokenHashSchema.optional(),
          trainee: tokenHashSchema.optional(),
        })
        .default({}),
    })
    .optional(),
});
export type WorkspaceConfig = z.infer<typeof workspaceConfigSchema>;
