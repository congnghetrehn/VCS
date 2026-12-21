// Schema sequence nhóm — @vcs/schemas (M6 §9.4, P6.3.2, EN-02;
// Q1/Q2/Q3 anh Tiến chốt A 2026-12-21): file `sequences/*.yaml` v1
// strict (khóa lạ bị từ chối SEQ-E001), start/stop phủ đúng group mỗi
// thiết bị một lần, trip/abort/restart tường minh, `na` GS-01…07 phải
// kèm lý do. Lệnh PLC thật của nhóm nằm ở `tests/bindings.yaml`
// mục `groups` (bindings.ts) — sequence không tự suy lệnh nhóm.
// Engine thuần (loader/validate/serialize) ở @vcs/analysis, generator
// GS-01…07 ở @vcs/testing; schema ở đây chỉ kiểm hình dạng + quan hệ
// nội bộ file, tham chiếu equipment/tag/expr do validate kiểm.

import { z } from 'zod';

import type { Diagnostic } from './common.js';
import { durationSchema, tryParseDuration } from './duration.js';

/** Id sequence: chữ thường/số/gạch dưới/gạch ngang (vd crusher_line). */
export const SEQUENCE_ID_RE = /^[a-z][a-z0-9_-]*$/;

/** Bảy ca test nhóm GS-01…GS-07 (M6 §9.4). */
export const GS_CASES = [
  'GS-01',
  'GS-02',
  'GS-03',
  'GS-04',
  'GS-05',
  'GS-06',
  'GS-07',
] as const;
export const gsCaseSchema = z.enum(GS_CASES);
export type GsCase = z.infer<typeof gsCaseSchema>;

/** Thời lượng dạng nhập cho JSON Schema (không transform). */
const durationInputSchema = z.union([z.number().int(), z.string()]).superRefine((v, ctx) => {
  if (typeof v === 'number') {
    if (v < 0) ctx.addIssue({ code: 'custom', message: 'thời lượng không được âm' });
    return;
  }
  const r = tryParseDuration(v);
  if (!r.ok) ctx.addIssue({ code: 'custom', message: r.error.message });
  else if (r.value < 0) ctx.addIssue({ code: 'custom', message: 'thời lượng không được âm' });
});

function buildSequenceSchema(duration: z.ZodType<number>) {
  const stepSchema = (command: 'start' | 'stop') =>
    z.strictObject({
      eq: z.string().min(1),
      command: z.literal(command),
      /** Biểu thức @vcs/expr xác nhận bước xong (thiếu → GS UNBOUND). */
      waitFor: z.string().min(1).optional(),
      timeout: duration,
      delay: duration.default(0),
      onTimeout: z.enum(['abort', 'continue']).default('abort'),
    });
  return z
    .strictObject({
      schemaVersion: z.literal(1),
      id: z.string().regex(SEQUENCE_ID_RE, 'id sequence chữ thường/số/_/-'),
      title: z.string().min(1).optional(),
      description: z.string().min(1).optional(),
      /** Thiết bị trong nhóm (≥2, không trùng); thứ tự khai báo giữ nguyên. */
      group: z.array(z.string().min(1)).min(2),
      start: z.array(stepSchema('start')).min(1),
      stop: z.array(stepSchema('stop')).min(1),
      /**
       * Đường vật liệu thượng nguồn → hạ nguồn (tùy chọn; có thể gồm
       * thiết bị ngoài group như silo đích). Nguồn duy nhất để gợi ý
       * cạnh material topology từ sequence — không suy từ start order.
       */
      materialPath: z.array(z.string().min(1)).min(2).optional(),
      trip: z
        .strictObject({
          propagation: z.enum(['upstream', 'explicit', 'none']),
          delay: duration.default(0),
          /** Hạ nguồn khi trip: chạy xả (runOut) hay dừng theo (stop). */
          downstream: z.enum(['runOut', 'stop']).default('runOut'),
          /** Danh sách dừng tường minh — bắt buộc khi explicit, cấm khi khác. */
          explicit: z.array(z.string().min(1)).optional(),
        })
        .prefault({ propagation: 'upstream' }),
      /** Permissive nhóm: expr phải đúng mới cho start; block/restore ở bindings. */
      permissives: z
        .array(
          z.strictObject({
            id: z.string().regex(/^[a-z][a-z0-9_-]*$/, 'id permissive chữ thường/số/_/-'),
            expr: z.string().min(1),
          }),
        )
        .default([]),
      abortPolicy: z.enum(['stopStarted', 'leave']).default('stopStarted'),
      restart: z
        .strictObject({
          requiresReset: z.boolean().default(true),
          resetScope: z.enum(['group', 'equipment', 'none']).default('group'),
        })
        .prefault({}),
      /** Ca GS không áp dụng — lý do bắt buộc, không bỏ qua im lặng. */
      na: z.partialRecord(gsCaseSchema, z.string().min(1)).default({}),
    })
    .superRefine((seq, ctx) => {
      const group = new Set<string>();
      for (const eq of seq.group) {
        if (group.has(eq)) {
          ctx.addIssue({
            code: 'custom',
            message: `group trùng thiết bị '${eq}'`,
            path: ['group'],
          });
        }
        group.add(eq);
      }
      for (const section of ['start', 'stop'] as const) {
        const seen = new Set<string>();
        for (const [i, step] of seq[section].entries()) {
          if (!group.has(step.eq)) {
            ctx.addIssue({
              code: 'custom',
              message: `${section}[${String(i)}] thiết bị '${step.eq}' không thuộc group`,
              path: [section, i, 'eq'],
            });
          }
          if (seen.has(step.eq)) {
            ctx.addIssue({
              code: 'custom',
              message: `${section} trùng thiết bị '${step.eq}' — mỗi thiết bị đúng một bước`,
              path: [section, i, 'eq'],
            });
          }
          seen.add(step.eq);
          if (step.timeout <= 0) {
            ctx.addIssue({
              code: 'custom',
              message: `${section}[${String(i)}] (${step.eq}) timeout phải > 0`,
              path: [section, i, 'timeout'],
            });
          }
          if (step.delay < 0) {
            ctx.addIssue({
              code: 'custom',
              message: `${section}[${String(i)}] (${step.eq}) delay không được âm`,
              path: [section, i, 'delay'],
            });
          }
        }
        for (const eq of seq.group) {
          if (!seen.has(eq)) {
            ctx.addIssue({
              code: 'custom',
              message: `${section} thiếu thiết bị '${eq}' của group — start/stop phải phủ đúng group`,
              path: [section],
            });
          }
        }
      }
      if (seq.materialPath !== undefined) {
        const seen = new Set<string>();
        for (const eq of seq.materialPath) {
          if (seen.has(eq)) {
            ctx.addIssue({
              code: 'custom',
              message: `materialPath trùng thiết bị '${eq}' (chu trình vật liệu)`,
              path: ['materialPath'],
            });
          }
          seen.add(eq);
        }
      }
      if (seq.trip.delay < 0) {
        ctx.addIssue({ code: 'custom', message: 'trip.delay không được âm', path: ['trip', 'delay'] });
      }
      if (seq.trip.propagation === 'explicit') {
        if (seq.trip.explicit === undefined || seq.trip.explicit.length === 0) {
          ctx.addIssue({
            code: 'custom',
            message: 'trip.propagation=explicit bắt buộc khai trip.explicit (danh sách thiết bị dừng)',
            path: ['trip', 'explicit'],
          });
        } else {
          const seen = new Set<string>();
          for (const eq of seq.trip.explicit) {
            if (!group.has(eq)) {
              ctx.addIssue({
                code: 'custom',
                message: `trip.explicit thiết bị '${eq}' không thuộc group`,
                path: ['trip', 'explicit'],
              });
            }
            if (seen.has(eq)) {
              ctx.addIssue({
                code: 'custom',
                message: `trip.explicit trùng thiết bị '${eq}'`,
                path: ['trip', 'explicit'],
              });
            }
            seen.add(eq);
          }
        }
      } else if (seq.trip.explicit !== undefined) {
        ctx.addIssue({
          code: 'custom',
          message: `trip.explicit chỉ khai khi propagation=explicit (đang là ${seq.trip.propagation})`,
          path: ['trip', 'explicit'],
        });
      }
      const permIds = new Set<string>();
      for (const p of seq.permissives) {
        if (permIds.has(p.id)) {
          ctx.addIssue({
            code: 'custom',
            message: `permissives trùng id '${p.id}'`,
            path: ['permissives'],
          });
        }
        permIds.add(p.id);
      }
      if (seq.restart.requiresReset && seq.restart.resetScope === 'none') {
        ctx.addIssue({
          code: 'custom',
          message: 'restart.requiresReset=true thì resetScope phải là group hoặc equipment',
          path: ['restart', 'resetScope'],
        });
      }
      if (!seq.restart.requiresReset && seq.restart.resetScope !== 'none') {
        ctx.addIssue({
          code: 'custom',
          message: 'restart.requiresReset=false thì resetScope phải là none',
          path: ['restart', 'resetScope'],
        });
      }
    });
}

/** Schema nạp sequence (thời lượng đã về ms nguyên). */
export const sequenceSchema = buildSequenceSchema(durationSchema);

/** JSON Schema (draft 2020-12) của file sequence — cho editor. */
export const sequenceJsonSchema = z.toJSONSchema(
  buildSequenceSchema(durationInputSchema as unknown as z.ZodType<number>),
  { unrepresentable: 'any' },
);

export type SequenceDef = z.infer<typeof sequenceSchema>;
export type SequenceStep = SequenceDef['start'][number];
export type SequencePermissive = SequenceDef['permissives'][number];

// --- Kiểu API sequence (server + web dùng chung; web chỉ import schemas) ---

export interface SequenceSummary {
  id: string;
  title?: string;
  description?: string;
  /** Đường tương đối sequences/<file>.yaml trong dự án. */
  path: string;
  /** sha256 nội dung file hiện tại (etag ghi/xóa). */
  etag: string;
  /** sha256 canonical của định nghĩa sequence (provenance test GS). */
  hash: string;
  group: string[];
  startOrder: string[];
  stopOrder: string[];
  materialPath?: string[];
  /** Có bindings groups.<id> trong tests/bindings.yaml hay chưa. */
  bound: boolean;
  na: Partial<Record<GsCase, string>>;
}

export interface SequenceListResponse {
  sequences: SequenceSummary[];
  diagnostics: Diagnostic[];
}

export interface SequenceDetailResponse {
  sequence: SequenceDef;
  path: string;
  etag: string;
  hash: string;
  diagnostics: Diagnostic[];
}

/** Body PUT: định nghĩa đầy đủ + etag đã đọc (null = tạo mới). */
export const sequenceSaveBodySchema = z.strictObject({
  sequence: sequenceSchema,
  etag: z.string().min(1).nullable(),
});
export type SequenceSaveBody = z.infer<typeof sequenceSaveBodySchema>;

export interface SequenceSaveResponse {
  ok: true;
  id: string;
  path: string;
  etag: string;
  hash: string;
  diagnostics: Diagnostic[];
}

/** Body POST preview: lọc một ca GS (vắng = cả ma trận GS-01…07). */
export const sequencePreviewBodySchema = z.strictObject({
  case: gsCaseSchema.optional(),
});
export type SequencePreviewBody = z.infer<typeof sequencePreviewBodySchema>;

export interface SequencePreviewCase {
  case: GsCase;
  status: 'generated' | 'unbound' | 'na';
  /** Mã SEQ-* khi unbound (SEQ-W001) — lý do ở `reason`. */
  code?: string;
  reason?: string;
  tests: { id: string; title: string; requirement: string[] }[];
  /** YAML DSL M3 đã sinh (rỗng khi unbound/na). */
  yaml: string;
}

export interface SequencePreviewResponse {
  sequenceId: string;
  hash: string;
  cases: SequencePreviewCase[];
  diagnostics: Diagnostic[];
}
