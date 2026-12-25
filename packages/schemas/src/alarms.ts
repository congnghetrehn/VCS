// Schema `alarms/alarms.yaml` — @vcs/schemas (M6 §10.2, P6.4.1 Q1/Q3=A).
// Strict: khóa lạ là lỗi ALM-E001 (không cảnh báo lặng như khóa lạ
// project thường) vì alarm sai chính tả trường (vd `limt`) mà bị bỏ
// qua sẽ thành alarm không bao giờ kích hoạt — sai im lặng nguy hiểm.
// Thời lượng nhận chuỗi `5s`/`1m30s` hoặc số ms, chuẩn hóa về ms nguyên.

import { z } from 'zod';
import { durationSchema } from './duration.js';
import { parseYamlWithSchema } from './yaml.js';
import { ALM_CATALOG } from './diagnostics-catalog.js';
import type { Diagnostic } from './common.js';

export const ALARM_ID_RE = /^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/;
export const ALARM_CLASS_RE = /^[a-z][a-z0-9-]{0,63}$/;

export const alarmTypeSchema = z.enum([
  'high',
  'highHigh',
  'low',
  'lowLow',
  'deviation',
  'rate',
  'discrete',
  'expr',
]);
export type AlarmType = z.infer<typeof alarmTypeSchema>;

/** Loại cần `limit` số (analog); discrete/expr cấm limit/setpoint. */
export const ANALOG_ALARM_TYPES: readonly AlarmType[] = [
  'high',
  'highHigh',
  'low',
  'lowLow',
  'deviation',
  'rate',
];

export const alarmClassSchema = z.strictObject({
  priority: z.number().int().min(1).max(999),
  color: z.string().regex(/^token:[a-z][a-z0-9-]*$/, 'color phải dạng token:<tên>'),
  description: z.string().min(1).optional(),
});
export type AlarmClass = z.output<typeof alarmClassSchema>;

const nonNegDuration = durationSchema.refine((v) => v >= 0, {
  message: 'thời lượng không được âm',
});

export const alarmDefSchema = z
  .strictObject({
    id: z.string().regex(ALARM_ID_RE, 'id alarm không hợp lệ'),
    /** Biểu thức nguồn: tên tag, `eng(TAG)`, `$EQ.role`, hoặc biểu thức đầy đủ. */
    source: z.string().min(1),
    type: alarmTypeSchema,
    limit: z.number().optional(),
    /** Chỉ deviation: giá trị đặt để tính |value − setpoint|. */
    setpoint: z.number().optional(),
    deadband: z.number().min(0).default(0),
    onDelay: nonNegDuration.default(0),
    offDelay: nonNegDuration.default(0),
    class: z.string().regex(ALARM_CLASS_RE, 'tên lớp alarm không hợp lệ'),
    /** Ghi đè priority của lớp (1 = cao nhất). */
    priority: z.number().int().min(1).max(999).optional(),
    message: z.strictObject({
      vi: z.string().min(1),
      en: z.string().min(1),
    }),
    ack: z.enum(['required', 'none']).default('required'),
    shelvable: z.boolean().default(false),
    /** Biểu thức boolean: đúng thì suppress (không kích hoạt mới). */
    suppressWhen: z.string().min(1).optional(),
    /** Tag Bool ghi true khi ack (xác nhận cho PLC); host ghi qua broker. */
    ackWriteTag: z.string().min(1).optional(),
    equipment: z.string().min(1).optional(),
    unit: z.string().min(1).optional(),
    /** Chỉ discrete: giá trị kích hoạt (mặc định true). */
    discreteValue: z.boolean().optional(),
  })
  .superRefine((a, ctx) => {
    const analog = ANALOG_ALARM_TYPES.includes(a.type);
    if (analog && a.limit === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['limit'],
        message: `alarm ${a.id} loại ${a.type} bắt buộc có limit`,
        params: { diagnosticCode: 'ALM-E001' },
      });
    }
    if (!analog && a.limit !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['limit'],
        message: `alarm ${a.id} loại ${a.type} không dùng limit — bỏ limit hoặc đổi type`,
        params: { diagnosticCode: 'ALM-E001' },
      });
    }
    if (a.type === 'deviation' && a.setpoint === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['setpoint'],
        message: `alarm ${a.id} loại deviation bắt buộc có setpoint`,
        params: { diagnosticCode: 'ALM-E001' },
      });
    }
    if (a.type !== 'deviation' && a.setpoint !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['setpoint'],
        message: `alarm ${a.id} loại ${a.type} không dùng setpoint (chỉ deviation)`,
        params: { diagnosticCode: 'ALM-E001' },
      });
    }
    if (a.type !== 'discrete' && a.discreteValue !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['discreteValue'],
        message: `alarm ${a.id} loại ${a.type} không dùng discreteValue (chỉ discrete)`,
        params: { diagnosticCode: 'ALM-E001' },
      });
    }
    if (a.type === 'rate' && a.limit !== undefined && a.limit <= 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['limit'],
        message: `alarm ${a.id} loại rate cần limit > 0 (đơn vị/giây)`,
        params: { diagnosticCode: 'ALM-E001' },
      });
    }
    if (
      (a.type === 'deviation' || a.type === 'rate') &&
      a.limit !== undefined &&
      a.deadband > a.limit
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['deadband'],
        message: `alarm ${a.id}: deadband ${String(a.deadband)} lớn hơn limit ${String(a.limit)} — alarm không bao giờ xóa được`,
        params: { diagnosticCode: 'ALM-E001' },
      });
    }
  })
  .transform((a) => {
    const { onDelay, offDelay, ...rest } = a;
    return { ...rest, onDelayMs: onDelay, offDelayMs: offDelay };
  });
export type AlarmDef = z.output<typeof alarmDefSchema>;

const posDuration = durationSchema.refine((v) => v > 0, {
  message: 'thời lượng ngưỡng thống kê phải dương',
});

/**
 * Ngưỡng thống kê alarm (P6.4.2 Q2=A, HM-06): tùy chọn, khóa lạ là
 * lỗi; vắng trường = mặc định `DEFAULT_ALARM_STATISTICS` (nêu rõ là
 * mặc định chưa hợp lý hóa trên dữ liệu thật, OQ-637).
 */
export const alarmStatisticsSchema = z
  .strictObject({
    chatteringWindow: posDuration.optional(),
    chatteringTransitions: z.number().int().positive().max(100_000).optional(),
    standingAfter: posDuration.optional(),
    floodWindow: posDuration.optional(),
    floodActivations: z.number().int().positive().max(1_000_000).optional(),
  })
  .transform((v) => ({
    ...(v.chatteringWindow !== undefined ? { chatteringWindowMs: v.chatteringWindow } : {}),
    ...(v.chatteringTransitions !== undefined
      ? { chatteringTransitions: v.chatteringTransitions }
      : {}),
    ...(v.standingAfter !== undefined ? { standingAfterMs: v.standingAfter } : {}),
    ...(v.floodWindow !== undefined ? { floodWindowMs: v.floodWindow } : {}),
    ...(v.floodActivations !== undefined ? { floodActivations: v.floodActivations } : {}),
  }));
export type AlarmStatisticsPartial = z.output<typeof alarmStatisticsSchema>;

export interface AlarmStatisticsConfig {
  chatteringWindowMs: number;
  chatteringTransitions: number;
  standingAfterMs: number;
  floodWindowMs: number;
  floodActivations: number;
}

/** Mặc định Q2: chattering >3 chuyển/10m, standing >24h, flood >10 kích hoạt/10m. */
export const DEFAULT_ALARM_STATISTICS: AlarmStatisticsConfig = {
  chatteringWindowMs: 10 * 60 * 1000,
  chatteringTransitions: 3,
  standingAfterMs: 24 * 3600 * 1000,
  floodWindowMs: 10 * 60 * 1000,
  floodActivations: 10,
};

export const alarmsFileSchema = z
  .strictObject({
    classes: z.record(z.string().regex(ALARM_CLASS_RE), alarmClassSchema).default({}),
    alarms: z.array(alarmDefSchema).default([]),
    statistics: alarmStatisticsSchema.optional(),
  })
  .superRefine((f, ctx) => {
    const seen = new Map<string, number>();
    f.alarms.forEach((a, i) => {
      const prev = seen.get(a.id.toLowerCase());
      if (prev !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['alarms', i, 'id'],
          message: `trùng id alarm '${a.id}' (đã khai ở alarms[${String(prev)}], so không phân biệt hoa/thường)`,
          params: { diagnosticCode: 'ALM-E002' },
        });
      } else {
        seen.set(a.id.toLowerCase(), i);
      }
      if (f.classes[a.class] === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['alarms', i, 'class'],
          message: `alarm ${a.id} tham chiếu lớp '${a.class}' không khai trong classes`,
          params: { diagnosticCode: 'ALM-E002' },
        });
      }
    });
  });
export type AlarmsFile = z.output<typeof alarmsFileSchema>;

/** File rỗng hợp lệ (dự án chưa có alarm). */
export const EMPTY_ALARMS_FILE: AlarmsFile = { classes: {}, alarms: [] };

export interface ParseAlarmsResult {
  file?: AlarmsFile;
  diagnostics: Diagnostic[];
}

/**
 * Parse `alarms.yaml` strict. Mọi lỗi schema mang mã ALM-E001/E002
 * (kể cả khóa lạ — strictObject) kèm dòng/cột; YAML hỏng giữ PRJ-E002.
 */
export function parseAlarmsYaml(text: string, file = 'alarms/alarms.yaml'): ParseAlarmsResult {
  const r = parseYamlWithSchema(file, text, alarmsFileSchema);
  const diagnostics: Diagnostic[] = r.diagnostics.map((d) => {
    const code = d.code === 'PRJ-E003' ? 'ALM-E001' : d.code;
    if (!code.startsWith('ALM-')) return d;
    const hint = ALM_CATALOG.get(code)?.hint;
    const out: Diagnostic = { ...d, code };
    if (hint !== undefined) out.hint = hint;
    else delete out.hint;
    return out;
  });
  const out: ParseAlarmsResult = { diagnostics };
  if (r.value !== undefined) out.file = r.value;
  return out;
}

/** Ngưỡng thống kê hiệu lực: trường khai trong file ghi đè mặc định. */
export function alarmStatistics(file: AlarmsFile): AlarmStatisticsConfig {
  return { ...DEFAULT_ALARM_STATISTICS, ...(file.statistics ?? {}) };
}

/** Priority hiệu lực: ghi đè của alarm, không thì của lớp. */
export function alarmPriority(file: AlarmsFile, def: AlarmDef): number {
  return def.priority ?? file.classes[def.class]?.priority ?? 999;
}
