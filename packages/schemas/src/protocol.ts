// Schema payload dùng chung cho topic/lệnh WebSocket v2 — @vcs/schemas
// (M6 §3.3; P6.1.1 xóa giao thức WS v1: hello/clientMessage/serverMessage
// v1 không còn tồn tại, phong bì là protocol-v2.ts). File này giữ schema
// payload của các topic sim/tags/problems/jobs/comms/plc để server + web
// validate cùng một nguồn.

import { z } from 'zod';
import { dataTypeSchema, diagnosticSchema, tagValueSchema } from './common.js';

export const simStateSchema = z.object({
  state: z.enum(['IDLE', 'RUNNING', 'PAUSED']),
  simTimeMs: z.number().int().min(0),
  stepCount: z.number().int().min(0),
  timeScale: z.union([z.number(), z.literal('max')]),
  lagging: z.boolean(),
  achievedScale: z.number(),
  /** C5 (M5 §2 hàng 5, OQ-080 đã đóng): khóa điều khiển khi giao dải
   * timeScale adapter ngoài là một điểm duy nhất. Optional, additive —
   * server chỉ gửi khi locked=true. */
  locked: z.boolean().optional(),
  /** P5.9a (M5 §11.2): giao dải timeScale của controller ngoài + lý do
   * khóa — additive, chỉ có khi project có controller ngoài. */
  timeScaleRange: z
    .object({
      min: z.number(),
      max: z.number(),
      locked: z.boolean(),
      reason: z.string().optional(),
    })
    .optional(),
  /** P1.7 (OQ-207): thống kê SoftPlc khi project có plc/ — additive, chỉ
   * có khi có controller introspectable `builtin:siemens`. */
  plc: z
    .object({
      scanCount: z.number().int().min(0),
      faultCount: z.number().int().min(0),
    })
    .optional(),
});

export type SimState = z.infer<typeof simStateSchema>;

const simStateMessageSchema = simStateSchema.extend({ type: z.literal('sim.state') });

const tagsSnapshotSchema = z.object({
  type: z.literal('tags.snapshot'),
  defs: z.array(
    z.object({
      name: z.string(),
      type: dataTypeSchema,
      area: z.enum(['I', 'Q', 'M', 'DB']),
      address: z.string(),
      controller: z.string(),
      description: z.string().optional(),
      owner: z.enum(['plant', 'controller', 'free']),
      writable: z.boolean(),
      /** P6.2.3 additive (watch raw/eng + nhóm thiết bị): scaling AI/AO,
       * equipment/role của tag, kind tín hiệu. Client cũ bỏ qua. */
      scaling: z
        .object({
          rawMin: z.number(),
          rawMax: z.number(),
          engMin: z.number(),
          engMax: z.number(),
          unit: z.string().optional(),
        })
        .optional(),
      equipment: z.string().optional(),
      role: z.string().optional(),
      kind: z.enum(['DI', 'DO', 'AI', 'AO']).nullable().optional(),
    }),
  ),
  values: z.array(tagValueSchema),
  simTimeMs: z.number().int().min(0),
  /** P6.2.3 additive: quality song song values + ref đang force (badge
   * watch). Vắng mặt ở server cũ → client hiện '—', không bịa good. */
  qualities: z.array(z.enum(['good', 'bad', 'uncertain'])).optional(),
  forced: z.array(z.object({ ref: z.string(), value: tagValueSchema })).optional(),
});

const tagsDeltaSchema = z.object({
  type: z.literal('tags.delta'),
  simTimeMs: z.number().int().min(0),
  changes: z.array(z.tuple([z.number().int(), tagValueSchema])),
});

const diagnosticsMessageSchema = z.object({
  type: z.literal('diagnostics'),
  items: z.array(diagnosticSchema),
});

const errorMessageSchema = z.object({
  type: z.literal('error'),
  code: z.string(),
  message: z.string(),
  ref: z.string().optional(),
});

/** P1.7 (OQ-206): giá trị Watch — [vị trí trong danh sách watch, giá trị],
 * gửi ở nhịp 10 Hz, chỉ khi có ref đổi (LWW). */
const plcValuesSchema = z.object({
  type: z.literal('plc.values'),
  simTimeMs: z.number().int().min(0),
  values: z.array(z.tuple([z.number().int(), tagValueSchema])),
});

/**
 * P3.8 (M3 §11.2, B67): tiến độ chạy test — server phát khi chạy suite
 * qua API (`TestRunner.onProgress`). Trạng thái test mirror kiểu
 * `TestStatus` của @vcs/testing (schemas không phụ thuộc testing).
 */
const testProgressSchema = z.object({
  type: z.literal('test.progress'),
  jobId: z.string().min(1),
  done: z.number().int().min(0),
  total: z.number().int().min(0),
  lastId: z.string(),
  lastStatus: z.enum(['PASS', 'FAIL', 'ERROR', 'SKIP', 'UNBOUND', 'NOT_RUN']),
});

export type TestProgressMessage = z.infer<typeof testProgressSchema>;

/** Thống kê gateway (M4 §5.3, nguyên văn). */
export const gatewayStatsSchema = z.object({
  state: z.enum(['stopped', 'starting', 'running', 'error']),
  startedAtWallMs: z.number().int().optional(),
  lastError: z.string().optional(),
  clients: z.number().int().min(0),
  reads: z.number().int().min(0),
  writes: z.number().int().min(0),
  errors: z.number().int().min(0),
  monitoredItems: z.number().int().min(0).optional(),
  subscriptions: z.number().int().min(0).optional(),
});

export type GatewayStats = z.infer<typeof gatewayStatsSchema>;

/** Trạng thái comms (M4 §5.3 + §10.1; envelope đề xuất ở OQ-076 — P0.8 chỉ
 * schema, server chưa phát message này). */
export const commsStatusSchema = z.object({
  type: z.literal('comms.status'),
  gateways: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(['opcua-server', 'modbus-server', 's7-server']),
      stats: gatewayStatsSchema,
      endpoints: z.array(z.string()),
    }),
  ),
});

export type CommsStatus = z.infer<typeof commsStatusSchema>;

/** Một mục RingLog (M4 §5.4; `level` là enum từ P4.1, OQ-411 — thu hẹp từ
 * string vì sender duy nhất là server của mình, chưa client nào phụ thuộc). */
export const commsLogEntrySchema = z.object({
  tWallMs: z.number().int(),
  gateway: z.string(),
  level: z.enum(['debug', 'info', 'warn', 'error']),
  kind: z.enum(['session', 'request', 'write', 'error', 'info']),
  summary: z.string(),
  detail: z.string().optional(),
});

export type CommsLogEntry = z.infer<typeof commsLogEntrySchema>;

/** Log comms (M4 §5.4; envelope đề xuất ở OQ-076 — P0.8 chỉ schema). */
export const commsLogSchema = z.object({
  type: z.literal('comms.log'),
  entries: z.array(commsLogEntrySchema),
});

export type CommsLog = z.infer<typeof commsLogSchema>;

/** Payload sự kiện topic WS v2 sau khi gỡ phong bì {topic,type,seq,data}
 * (welcome/error/result nằm ở protocol-v2.ts). */
export const topicPayloadSchema = z.discriminatedUnion('type', [
  simStateMessageSchema,
  tagsSnapshotSchema,
  tagsDeltaSchema,
  diagnosticsMessageSchema,
  errorMessageSchema,
  plcValuesSchema,
  testProgressSchema,
  commsStatusSchema,
  commsLogSchema,
]);

export type TopicPayload = z.infer<typeof topicPayloadSchema>;
