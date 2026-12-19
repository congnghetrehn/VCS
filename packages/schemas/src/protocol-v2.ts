// Giao thức WebSocket v2 — @vcs/schemas
// (docs/specs/M6-webapp-spec.md/§3.3, AMENDMENTS F2, P6.0.2).
// Song song v1 (protocol.ts) một bản; web cũ không sửa. Bắt tay:
//   client → {type:'hello', protocol:2, token?, actor?}
//   server → {type:'welcome', protocol:2, role, actor, project, sim}
// Sự kiện theo topic: {topic, type, seq, data} — seq tăng đơn điệu theo
// topic; client mất tin gọi {type:'resync', topic, sinceSeq}.
// Lệnh: {cmd, id, args} → {id, ok:true, result} | {id, ok:false, error}.

import { z } from 'zod';
import { diagnosticSchema } from './common.js';
import { simStateSchema } from './protocol.js';
import { roleSchema } from './roles.js';

export const PROTOCOL_V2 = 2;

/**
 * Topic mở theo pattern (phase sau thêm fat:<id>/run:<id>/training:<id>/
 * alarms/history:<sub> không đổi schema): chữ thường, số, `-`, và hậu tố
 * `:selector` tùy ý không khoảng trắng. Topic nền P6.0.2: sim, tags,
 * files, jobs, problems, comms.
 */
export const topicSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]*(:[^\s]+)?$/, 'topic dạng tên hoặc tên:selector');
export type Topic = z.infer<typeof topicSchema>;

export const helloV2Schema = z.object({
  type: z.literal('hello'),
  protocol: z.literal(PROTOCOL_V2),
  /** Token vai trò vcs_<role>_<hex>; vắng mặt + localhost = engineer. */
  token: z.string().min(1).optional(),
  /** Nhãn tự khai (hiển thị/audit; không phải xác thực doanh nghiệp). */
  actor: z.string().min(1).max(100).optional(),
});
export type HelloV2 = z.infer<typeof helloV2Schema>;

export const welcomeV2Schema = z.object({
  type: z.literal('welcome'),
  protocol: z.literal(PROTOCOL_V2),
  /** P6.0.3 additive: id dự án đang mở; đổi dự án = welcome mới. */
  projectId: z.string().optional(),
  role: roleSchema,
  actor: z.string(),
  project: z.object({
    name: z.string(),
    language: z.enum(['vi', 'en']),
    stepMs: z.number().int(),
  }),
  sim: simStateSchema,
});
export type WelcomeV2 = z.infer<typeof welcomeV2Schema>;

export const subscribeV2Schema = z.object({
  type: z.literal('subscribe'),
  topic: topicSchema,
});
export const unsubscribeV2Schema = z.object({
  type: z.literal('unsubscribe'),
  topic: topicSchema,
});
export const resyncV2Schema = z.object({
  type: z.literal('resync'),
  topic: topicSchema,
  /** Seq cuối client đã nhận của topic này; server phát lại phần thiếu. */
  sinceSeq: z.number().int().min(0),
});
export type ResyncV2 = z.infer<typeof resyncV2Schema>;

/** Lệnh v2: id do client chọn (chuỗi/số), args validate theo từng cmd. */
export const commandV2Schema = z.object({
  cmd: z.string().min(1).max(100),
  id: z.union([z.string().min(1), z.number().int()]),
  args: z.unknown().optional(),
});
export type CommandV2 = z.infer<typeof commandV2Schema>;

export const clientMessageV2Schema = z.union([
  helloV2Schema,
  subscribeV2Schema,
  unsubscribeV2Schema,
  resyncV2Schema,
  commandV2Schema,
]);
export type ClientMessageV2 = z.infer<typeof clientMessageV2Schema>;

/** Phong bì sự kiện topic: seq đơn điệu theo topic (bắt đầu 1). */
export const eventV2Schema = z.object({
  topic: topicSchema,
  type: z.string().min(1),
  seq: z.number().int().min(1),
  data: z.unknown(),
});
export type EventV2 = z.infer<typeof eventV2Schema>;

export const resultV2Schema = z.union([
  z.object({
    id: z.union([z.string(), z.number().int()]),
    ok: z.literal(true),
    result: z.unknown(),
  }),
  z.object({
    id: z.union([z.string(), z.number().int()]),
    ok: z.literal(false),
    error: diagnosticSchema,
  }),
]);
export type ResultV2 = z.infer<typeof resultV2Schema>;

/** Lỗi ngoài lệnh (hello sai, message sai schema): Diagnostic đầy đủ. */
export const errorV2Schema = z.object({
  type: z.literal('error'),
  error: diagnosticSchema,
});
export type ErrorV2 = z.infer<typeof errorV2Schema>;

export const serverMessageV2Schema = z.union([
  welcomeV2Schema,
  eventV2Schema,
  resultV2Schema,
  errorV2Schema,
]);
export type ServerMessageV2 = z.infer<typeof serverMessageV2Schema>;
