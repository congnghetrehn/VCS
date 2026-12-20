// Bố cục Run console — @vcs/schemas (docs/specs/M6-webapp-spec.md/§8.2,
// P6.2.3 Q3 anh Tiến chốt A 2026-12-20): một file định nghĩa
// `run/layouts.yaml` schema v1 trong git (không DB mới), chứa nhiều bố
// cục đặt tên; mỗi bố cục gồm nhóm watch + tín hiệu scope + trigger.
// Khóa tham chiếu dùng đúng tên cấu trúc `tag`/`equipment`/`expr` để
// reference graph quét rename tag/equipment cùng giao dịch (§7.4).

import { z } from 'zod';
import { diagnosticSchema, type Diagnostic } from './common.js';

export const RUN_LAYOUT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
/** Trần tín hiệu scope một bố cục (spec §8.2: nhiều tín hiệu, ≥8). */
export const SCOPE_MAX_SIGNALS = 16;

const idSchema = z.string().regex(RUN_LAYOUT_ID_RE, 'id bố cục/nhóm không hợp lệ');

/** Một mục watch: tag đơn, thiết bị (mở role+observable), biểu thức. */
export const watchItemSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('tag'), tag: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('equipment'), equipment: z.string().min(1) }).strict(),
  z
    .object({
      kind: z.literal('expr'),
      expr: z.string().min(1),
      label: z.string().min(1).optional(),
    })
    .strict(),
]);
export type WatchItem = z.infer<typeof watchItemSchema>;

export const watchGroupSchema = z
  .object({
    id: idSchema,
    name: z.string().min(1).max(120),
    items: z.array(watchItemSchema).max(500).default([]),
  })
  .strict();
export type WatchGroup = z.infer<typeof watchGroupSchema>;

/** Một tín hiệu scope: tag + trục Y tùy chọn + màu tùy chọn. */
export const scopeSignalSchema = z
  .object({
    tag: z.string().min(1),
    /** Id trục Y (nhiều trục); vắng mặt = trục mặc định theo loại tín hiệu. */
    axis: z.string().min(1).max(32).optional(),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, 'màu dạng #rrggbb')
      .optional(),
  })
  .strict();
export type ScopeSignal = z.infer<typeof scopeSignalSchema>;

/**
 * Trigger scope (§8.2): cạnh/mức trên một tag, hoặc biểu thức bool.
 * preMs/postMs là cửa sổ quanh điểm trigger khi ghim/xem lại.
 */
export const scopeTriggerSchema = z
  .object({
    mode: z.enum(['off', 'edge', 'level', 'expr']).default('off'),
    tag: z.string().min(1).optional(),
    expr: z.string().min(1).optional(),
    edge: z.enum(['rising', 'falling', 'both']).default('rising'),
    /** Mức ngưỡng cho mode level (và cạnh analog khi khai). */
    level: z.number().optional(),
    preMs: z.number().int().min(0).max(600_000).default(1000),
    postMs: z.number().int().min(0).max(600_000).default(4000),
  })
  .strict()
  .superRefine((trigger, ctx) => {
    if ((trigger.mode === 'edge' || trigger.mode === 'level') && trigger.tag === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['tag'],
        message: `trigger mode '${trigger.mode}' phải khai tag`,
      });
    }
    if (trigger.mode === 'expr' && trigger.expr === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['expr'],
        message: "trigger mode 'expr' phải khai expr",
      });
    }
    if (trigger.mode === 'level' && trigger.level === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['level'],
        message: "trigger mode 'level' phải khai level",
      });
    }
  });
export type ScopeTrigger = z.infer<typeof scopeTriggerSchema>;

export const runLayoutSchema = z
  .object({
    id: idSchema,
    name: z.string().min(1).max(120),
    watchGroups: z.array(watchGroupSchema).max(50).default([]),
    scopeSignals: z.array(scopeSignalSchema).max(SCOPE_MAX_SIGNALS).default([]),
    trigger: scopeTriggerSchema.optional(),
    /** Cửa sổ scope cuộn mặc định, ms sim. */
    windowMs: z.number().int().min(100).max(3_600_000).optional(),
  })
  .strict()
  .superRefine((layout, ctx) => {
    const groupIds = new Set<string>();
    layout.watchGroups.forEach((group, i) => {
      if (groupIds.has(group.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['watchGroups', i, 'id'],
          message: `trùng id nhóm watch '${group.id}' trong bố cục '${layout.id}'`,
        });
      }
      groupIds.add(group.id);
    });
    const signalTags = new Set<string>();
    layout.scopeSignals.forEach((signal, i) => {
      if (signalTags.has(signal.tag)) {
        ctx.addIssue({
          code: 'custom',
          path: ['scopeSignals', i, 'tag'],
          message: `trùng tín hiệu scope '${signal.tag}' trong bố cục '${layout.id}'`,
        });
      }
      signalTags.add(signal.tag);
    });
  });
export type RunLayout = z.infer<typeof runLayoutSchema>;

export const runLayoutsFileSchema = z
  .object({
    schemaVersion: z.literal(1),
    layouts: z.array(runLayoutSchema).max(50).default([]),
    activeLayoutId: idSchema.optional(),
  })
  .strict()
  .superRefine((file, ctx) => {
    const ids = new Set<string>();
    file.layouts.forEach((layout, i) => {
      if (ids.has(layout.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['layouts', i, 'id'],
          message: `trùng id bố cục '${layout.id}'`,
        });
      }
      ids.add(layout.id);
    });
    if (file.activeLayoutId !== undefined && !ids.has(file.activeLayoutId)) {
      ctx.addIssue({
        code: 'custom',
        path: ['activeLayoutId'],
        message: `activeLayoutId '${file.activeLayoutId}' không có trong layouts`,
      });
    }
  });
export type RunLayoutsFile = z.infer<typeof runLayoutsFileSchema>;

export const EMPTY_RUN_LAYOUTS: RunLayoutsFile = { schemaVersion: 1, layouts: [] };

export const runLayoutsResponseSchema = z.object({
  /** Đường tương đối của file bố cục trong dự án. */
  path: z.string().min(1),
  exists: z.boolean(),
  /** Lý do trạng thái trống khi chưa có file (không phải lỗi). */
  reason: z.string().optional(),
  layouts: runLayoutsFileSchema,
  diagnostics: z.array(diagnosticSchema),
  /** sha256 nội dung file hiện tại; null khi chưa có file. */
  etag: z.string().nullable(),
});
export type RunLayoutsResponse = Omit<z.infer<typeof runLayoutsResponseSchema>, 'diagnostics'> & {
  diagnostics: Diagnostic[];
};

export const runLayoutsSaveBodySchema = z.object({
  layouts: runLayoutsFileSchema,
  /** Etag đã đọc; null = tạo mới (file chưa tồn tại). Lệch → 409. */
  etag: z.string().nullable(),
});
export type RunLayoutsSaveBody = z.infer<typeof runLayoutsSaveBodySchema>;
