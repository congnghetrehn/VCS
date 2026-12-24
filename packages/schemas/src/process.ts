// Schema Process Model Kit + Equipment Model DSL — @vcs/schemas
// (M6 §11.1, P6.5.2 Q1–Q3=A, docs/plans/P6.5.2.md). Chỉ hình dạng strict
// ở đây; ngữ nghĩa (tham chiếu/params từng khối/đơn vị/vòng đại số/
// golden) kiểm ở @vcs/process compile — schemas không import expr.
// Chưa modelApproved: kết quả process không là bằng chứng FAT/training
// official (PRC-W001).

import { z } from 'zod';
import { PRC_CATALOG } from './diagnostics-catalog.js';
import { diag, type Diagnostic } from './common.js';

/** Tên khối/output/input/param/biến DSL: identifier biểu thức an toàn. */
export const PROCESS_NAME_RE = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
/** Id model DSL trong pack (vd motor_dol_dsl, acme-valve). */
export const EQUIPMENT_MODEL_ID_RE = /^[a-z][a-z0-9_-]{1,63}$/;
/** Đơn vị khai báo: chuỗi khớp chặt, engine không đổi đơn vị lặng. */
export const PROCESS_UNIT_RE = /^-$|^[A-Za-z%°][A-Za-z0-9%°/·.*^ -]{0,31}$/;

const localized = z.strictObject({
  vi: z.string().min(1).max(500),
  en: z.string().min(1).max(500),
});
export type ProcessLocalizedText = z.output<typeof localized>;

const finite = z.number();

/** 23 khối catalog process-kit built-in P6.5.1 — không bịa khối ngoài catalog. */
export const processBlockTypeSchema = z.enum([
  'Gain',
  'Bias',
  'Sum',
  'Product',
  'Saturation',
  'RateLimiter',
  'FirstOrderLag',
  'SecondOrderLag',
  'Integrator',
  'Derivative',
  'DeadTime',
  'Hysteresis',
  'Lookup1D',
  'PowerLawResistance',
  'MassBalance',
  'Splitter',
  'Mixer',
  'HeatExchangerEffectiveness',
  'TemperatureMix',
  'Switch',
  'SeededNoise',
  'Expr',
  'StateMachine',
]);
export type ProcessBlockType = z.infer<typeof processBlockTypeSchema>;
export const PROCESS_BLOCK_TYPES: readonly ProcessBlockType[] =
  processBlockTypeSchema.options;

const stateMachineStateSchema = z.strictObject({
  id: z.string().regex(PROCESS_NAME_RE),
  output: finite,
  transitions: z
    .array(
      z.strictObject({
        when: z.string().min(1).max(2000),
        to: z.string().regex(PROCESS_NAME_RE),
      }),
    )
    .max(256)
    .optional(),
});
export type StateMachineStateDef = z.output<typeof stateMachineStateSchema>;

/**
 * Giá trị param khối: số hữu hạn, chuỗi (`$param` toàn cục, duration
 * `4s`, expr), boolean (vd Hysteresis init), bảng Lookup1D
 * `[[x,y],…]`, hoặc states của StateMachine. Khớp param nào hợp lệ
 * với khối nào kiểm ở @vcs/process (PRC-E003).
 */
export const processParamValueSchema = z.union([
  finite,
  z.string().max(4000),
  z.boolean(),
  z.array(z.tuple([finite, finite])).max(1000),
  z.array(stateMachineStateSchema).max(64),
]);
export type ProcessParamValue = z.output<typeof processParamValueSchema>;

const refSchema = z.union([z.string().min(1).max(256), finite]);

export const processBlockSchema = z.strictObject({
  id: z.string().regex(PROCESS_NAME_RE),
  type: processBlockTypeSchema,
  /** Đầu vào chính (chuỗi/số) hoặc map cổng -> tham chiếu/hằng số. */
  in: z
    .union([refSchema, z.record(z.string().regex(PROCESS_NAME_RE), refSchema)])
    .optional(),
  params: z
    .record(z.string().regex(PROCESS_NAME_RE), processParamValueSchema)
    .optional(),
  /** Biểu thức khối Expr (hoặc params.expr). */
  expr: z.string().min(1).max(2000).optional(),
  /** Đơn vị đầu ra chính do kỹ sư khai (kiểm khớp suy được PRC-E011). */
  unit: z.string().regex(PROCESS_UNIT_RE).optional(),
});
export type ProcessBlockDef = z.output<typeof processBlockSchema>;

export const processGraphSchema = z.strictObject({
  kind: z.enum(['processGraph', 'processGraphExample']).optional(),
  version: z.literal(1),
  title: localized.optional(),
  note: z.string().max(2000).optional(),
  stepMs: z.number().int().min(1).max(60_000).optional(),
  seed: z.number().int().min(0).max(4_294_967_295).optional(),
  /** Param toàn cục: số hoặc duration `500ms|4s|2m` (giây). */
  params: z
    .record(
      z.string().regex(PROCESS_NAME_RE),
      z.union([finite, z.string().max(64)]),
    )
    .optional(),
  inputs: z
    .array(
      z.strictObject({
        name: z.string().regex(PROCESS_NAME_RE),
        unit: z.string().regex(PROCESS_UNIT_RE),
        default: finite.optional(),
        description: z.string().max(500).optional(),
      }),
    )
    .max(200)
    .optional(),
  blocks: z.array(processBlockSchema).min(1).max(500),
  outputs: z
    .array(
      z.strictObject({
        name: z.string().regex(PROCESS_NAME_RE),
        from: z.string().min(1).max(256),
        /** Bắt buộc về ngữ nghĩa (PRC-E011) — schema để optional để mã đúng. */
        unit: z.string().regex(PROCESS_UNIT_RE).optional(),
      }),
    )
    .max(200)
    .optional(),
  links: z
    .array(
      z.strictObject({
        to: z.string().min(1).max(256),
        from: z.string().regex(PROCESS_NAME_RE),
        scale: finite.optional(),
        offset: finite.optional(),
      }),
    )
    .max(200)
    .optional(),
});
export type ProcessGraphDef = z.output<typeof processGraphSchema>;

// ---- Equipment Model DSL (data pack, Q2) ----

export const equipmentRoleKindSchema = z.enum(['DI', 'DO', 'AI', 'AO', 'MEM']);
export type EquipmentRoleKind = z.infer<typeof equipmentRoleKindSchema>;

const scalarValue = z.union([finite, z.boolean(), z.string().max(500)]);

export const equipmentModelSchema = z.strictObject({
  // DSL thực thi được; file mô tả catalog P6.5.1 giữ kind
  // 'equipmentModel' (không thực thi, không bắt golden).
  kind: z.literal('equipmentModelDsl'),
  version: z.literal(1),
  id: z.string().regex(EQUIPMENT_MODEL_ID_RE),
  title: localized,
  description: localized.optional(),
  roles: z
    .array(
      z.strictObject({
        name: z.string().regex(PROCESS_NAME_RE),
        kind: equipmentRoleKindSchema,
        dataType: z.enum(['Bool', 'Int', 'Real', 'String']),
        optional: z.boolean().optional(),
        unit: z.string().regex(PROCESS_UNIT_RE).optional(),
        /** Biểu thức đầu ra cho role DI/AI; role đầu vào cấm trường này. */
        output: z.string().min(1).max(2000).optional(),
        description: z.string().max(500).optional(),
      }),
    )
    .min(1)
    .max(64),
  params: z
    .array(
      z.strictObject({
        name: z.string().regex(PROCESS_NAME_RE),
        type: z.enum(['number', 'boolean', 'string']),
        default: scalarValue,
        unit: z.string().regex(PROCESS_UNIT_RE).optional(),
        min: finite.optional(),
        max: finite.optional(),
        description: z.string().max(500).optional(),
      }),
    )
    .max(64)
    .optional(),
  state: z
    .array(
      z.strictObject({
        name: z.string().regex(PROCESS_NAME_RE),
        type: z.enum(['number', 'boolean', 'string']),
        init: scalarValue,
      }),
    )
    .max(64)
    .optional(),
  faults: z
    .array(
      z.strictObject({
        id: z.string().regex(PROCESS_NAME_RE),
        description: z.string().max(500).optional(),
      }),
    )
    .max(64)
    .optional(),
  observables: z
    .array(
      z.strictObject({
        key: z.string().regex(PROCESS_NAME_RE),
        expr: z.string().min(1).max(2000),
        unit: z.string().regex(PROCESS_UNIT_RE).optional(),
        description: z.string().max(500).optional(),
      }),
    )
    .max(64)
    .optional(),
  presets: z
    .record(
      z.string().regex(PROCESS_NAME_RE),
      z.strictObject({
        fault: z.string().regex(PROCESS_NAME_RE).optional(),
        description: z.string().max(500).optional(),
      }),
    )
    .optional(),
  step: z.strictObject({
    transitions: z
      .array(
        z.strictObject({
          when: z.string().min(1).max(2000),
          set: z.record(z.string().regex(PROCESS_NAME_RE), z.string().min(1).max(2000)),
        }),
      )
      .max(256)
      .optional(),
    equations: z
      .array(
        z.strictObject({
          set: z.string().regex(PROCESS_NAME_RE),
          when: z.string().min(1).max(2000).optional(),
          expr: z.string().min(1).max(2000),
        }),
      )
      .max(256)
      .optional(),
  }),
  golden: z.strictObject({
    stepMs: z.number().int().min(1).max(60_000),
    durationMs: z.number().int().min(0).max(86_400_000),
    tolerance: z.number().min(0).max(1).optional(),
    /** Ghi đè param mặc định khi chạy golden (vd ratedCurrentA để kiểm dòng). */
    params: z.record(z.string().regex(PROCESS_NAME_RE), scalarValue).optional(),
    inputs: z
      .array(
        z.strictObject({
          atMs: z.number().int().min(0),
          set: z
            .record(z.string().regex(PROCESS_NAME_RE), scalarValue)
            .optional(),
          faults: z
            .record(z.string().regex(PROCESS_NAME_RE), z.boolean())
            .optional(),
        }),
      )
      .max(10_000)
      .optional(),
    expect: z
      .array(
        z.strictObject({
          atMs: z.number().int().min(0),
          values: z.record(z.string().regex(PROCESS_NAME_RE), scalarValue),
        }),
      )
      .min(1)
      .max(10_000),
    /** SHA-256 canonical của model+golden trừ chính trường hash. */
    hash: z.string().regex(/^[0-9a-f]{64}$/),
  }),
});
export type EquipmentModelDef = z.output<typeof equipmentModelSchema>;

/** Diagnostic process từ catalog (severity/hint một nguồn). */
export function processDiag(
  code: string,
  message: string,
  file?: string,
): Diagnostic {
  const info = PRC_CATALOG.get(code);
  return diag(
    code,
    info?.severity ?? 'error',
    message,
    file !== undefined ? { file } : undefined,
    info?.hint,
  );
}

// ---- DTO API /api/v1/process (P6.5.2 Q3) ----

export interface ProcessBlockDto {
  id: string;
  type: ProcessBlockType;
  /** Cổng -> tham chiếu/hằng số dạng chuỗi hiển thị. */
  inputs: Record<string, string>;
  params: Record<string, unknown>;
  unit?: string;
  stateful: boolean;
}

export interface ProcessGraphDto {
  exists: boolean;
  /** Etag sha256 của plant/process.yaml; vắng khi chưa có file. */
  etag?: string;
  stepMs: number;
  seed: number;
  blocks: ProcessBlockDto[];
  outputs: Array<{ name: string; from: string; unit?: string }>;
  links: Array<{ to: string; from: string; scale: number; offset: number }>;
  declaredInputs: Array<{ name: string; unit: string; default?: number }>;
  /** Đầu vào ngoài `@EQ.obs` cần cấp giá trị khi chạy (PRC-W002). */
  externalInputs: string[];
  diagnostics: Diagnostic[];
  /** Luôn false ở P6.5.2 — chưa phê duyệt mô hình (PRC-W001). */
  modelApproved: false;
}

export interface ProcessRunSampleDto {
  tMs: number;
  outputs: Record<string, number>;
  probe: Record<string, number>;
}

export interface ProcessRunResultDto {
  samples: ProcessRunSampleDto[];
  /** Bước mẫu trả về = stride × stepMs (downsample khai rõ). */
  stride: number;
  stepMs: number;
  seed: number;
  diagnostics: Diagnostic[];
  modelApproved: false;
}

export interface EquipmentModelSummaryDto {
  id: string;
  title: ProcessLocalizedText;
  /** builtin (core-equipment) hoặc id pack đã bật chứa model. */
  source: string;
  roles: Array<{ name: string; kind: EquipmentRoleKind; dataType: string }>;
  observables: string[];
  faults: string[];
  params: Array<{ name: string; type: string; default: unknown; unit?: string }>;
  golden: { stepMs: number; durationMs: number; expectPoints: number; hash: string };
  diagnostics: Diagnostic[];
  modelApproved: false;
}

export interface EquipmentGoldenMismatchDto {
  atMs: number;
  key: string;
  /** Chỉ engineer/instructor nhận kỳ vọng; witness bị lược (đáp án nội bộ). */
  expected?: number | boolean | string;
  actual?: number | boolean | string;
}

export interface EquipmentGoldenResultDto {
  id: string;
  pass: boolean;
  checked: number;
  mismatches: EquipmentGoldenMismatchDto[];
  diagnostics: Diagnostic[];
  modelApproved: false;
}
