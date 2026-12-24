// Schema 3D twin read-only — @vcs/schemas (M6 §12, P6.6.1 Q1–Q3=A,
// docs/plans/P6.6.1.md, docs/skills/SKILL-3d-twin.md). Chỉ hình dạng
// strict ở đây; ngữ nghĩa (GLB validator/ngân sách, binding theo
// catalog dự án, lọc vai internal, trạng thái node) kiểm ở
// @vcs/twin + server. Twin tuyệt đối read-only: schema không có
// trường lệnh/ghi tag; click mở faceplate là cơ chế HMI hiện có.

import { z } from 'zod';
import { TWN_CATALOG } from './diagnostics-catalog.js';
import { diag, type Diagnostic } from './common.js';

/** Id node twin trong twin.yaml (ổn định để binding/Problems trỏ tới). */
export const TWIN_NODE_ID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
/** Màu trạng thái: hex #rrggbb tường minh, không tên màu CSS tùy ý. */
export const TWIN_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
/** Đơn vị khai báo binding (cùng luật process: khớp chặt, không đổi lặng). */
export const TWIN_UNIT_RE = /^-$|^[A-Za-z%°][A-Za-z0-9%°/·.*^ -]{0,31}$/;

const localized = z.strictObject({
  vi: z.string().min(1).max(500),
  en: z.string().min(1).max(500),
});
export type TwinLocalizedText = z.output<typeof localized>;

const finiteBounded = z.number().min(-100_000).max(100_000);
const vec3 = z.tuple([finiteBounded, finiteBounded, finiteBounded]);
export type TwinVec3 = z.output<typeof vec3>;

const color = z.string().regex(TWIN_COLOR_RE);
const stateColors = z.strictObject({
  run: color.optional(),
  stop: color.optional(),
  fault: color.optional(),
  warn: color.optional(),
  unknown: color.optional(),
  unbound: color.optional(),
});
export type TwinStateColors = z.output<typeof stateColors>;

/** Trạng thái hiển thị node twin (suy thuần ở @vcs/twin). */
export const twinNodeStateSchema = z.enum([
  'run',
  'stop',
  'fault',
  'warn',
  'unknown',
  'unbound',
]);
export type TwinNodeState = z.infer<typeof twinNodeStateSchema>;

export const twinSceneDefSchema = z.strictObject({
  /**
   * Tham chiếu model: asset dự án dưới `twin/` (vd
   * `twin/models/motor.glb`), `pack:<pack-id>/<path>.glb` từ pack
   * đã bật/built-in, hoặc đường tương đối trong pack khi twin.yaml
   * nằm trong pack. Giải phạm vi ở @vcs/twin/server (TWN-E006).
   */
  model: z.string().min(1).max(512),
  background: color.optional(),
  camera: z
    .strictObject({
      position: vec3,
      target: vec3,
      fov: z.number().min(10).max(120).optional(),
    })
    .optional(),
  lights: z
    .strictObject({
      ambient: z.number().min(0).max(3).optional(),
      directional: z.number().min(0).max(5).optional(),
      directionalPosition: vec3.optional(),
    })
    .optional(),
  colors: stateColors.optional(),
});
export type TwinSceneDef = z.output<typeof twinSceneDefSchema>;

export const twinNodeDefSchema = z.strictObject({
  id: z.string().regex(TWIN_NODE_ID_RE),
  label: z.union([z.string().min(1).max(200), localized]).optional(),
  /** Tên node trong GLB; vắng = node procedural (hộp tại transform). */
  modelNode: z.string().min(1).max(256).optional(),
  equipment: z.string().min(1).max(128).optional(),
  tag: z.string().min(1).max(256).optional(),
  alarmId: z.string().min(1).max(128).optional(),
  unit: z.string().regex(TWIN_UNIT_RE).optional(),
  /** Tag số: điều kiện đúng -> run, sai -> stop (không rule -> unknown). */
  stateRule: z
    .strictObject({
      op: z.enum(['gt', 'gte', 'lt', 'lte', 'eq', 'neq']),
      value: z.number(),
    })
    .optional(),
  transform: z
    .strictObject({
      position: vec3.optional(),
      rotationDeg: vec3.optional(),
      scale: z
        .tuple([
          z.number().positive().max(1000),
          z.number().positive().max(1000),
          z.number().positive().max(1000),
        ])
        .optional(),
    })
    .optional(),
  colors: stateColors.optional(),
  /** Node trang trí không binding: khai tường minh để tắt TWN-W002. */
  decorative: z.boolean().optional(),
  /** Node nội bộ: server lọc khỏi DTO cho trainee/witness. */
  internal: z.boolean().optional(),
  note: z.string().max(2000).optional(),
  /** Ghi chú nội bộ: chỉ engineer/instructor nhận qua DTO. */
  internalNote: z.string().max(2000).optional(),
});
export type TwinNodeDef = z.output<typeof twinNodeDefSchema>;

export const twinDefSchema = z.strictObject({
  kind: z.literal('twinScene').optional(),
  version: z.literal(1),
  title: localized.optional(),
  note: z.string().max(2000).optional(),
  /** Fixture tổng hợp/procedural: UI/Help ghi rõ synthetic (X-011). */
  synthetic: z.boolean().optional(),
  scene: twinSceneDefSchema,
  nodes: z.array(twinNodeDefSchema).min(1).max(2000),
});
export type TwinDef = z.output<typeof twinDefSchema>;

/** Diagnostic twin từ catalog (severity/hint một nguồn). */
export function twinDiag(
  code: string,
  message: string,
  file?: string,
): Diagnostic {
  const info = TWN_CATALOG.get(code);
  return diag(
    code,
    info?.severity ?? 'error',
    message,
    file !== undefined ? { file } : undefined,
    info?.hint,
  );
}

// ---- DTO API /api/v1/twin (P6.6.1 Q2) ----

/** Màu trạng thái đã giải đủ 6 khóa phía server (không undefined). */
export type TwinResolvedColors = { [K in TwinNodeState]: string };

export interface TwinResolvedSceneDto {
  model: string;
  background: string;
  camera: { position: TwinVec3; target: TwinVec3; fov: number };
  lights: {
    ambient: number;
    directional: number;
    directionalPosition: TwinVec3;
  };
  colors: TwinResolvedColors;
}

export interface TwinResolvedNodeDto {
  id: string;
  label?: string | TwinLocalizedText;
  modelNode?: string;
  equipment?: string;
  tag?: string;
  alarmId?: string;
  unit?: string;
  stateRule?: { op: 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq'; value: number };
  transform?: {
    position?: TwinVec3;
    rotationDeg?: TwinVec3;
    scale?: TwinVec3;
  };
  colors: TwinResolvedColors;
  decorative: boolean;
  /** Chỉ xuất hiện khi vai được thấy node internal. */
  internal?: boolean;
  note?: string;
  internalNote?: string;
  /** Có binding thiết bị/tag/alarm hay không (unbound hiện tường minh). */
  bound: boolean;
}

export interface TwinModelStatsDto {
  bytes: number;
  triangles: number;
  /** Tam giác vẽ ước lượng gồm nhân bản node/clone twin (ngân sách). */
  drawnTriangles?: number;
  textures: number;
  texturePixels: number;
  glbNodes: number;
  meshes: number;
  materials: number;
  /** Ước lượng draw call sau instancing plan (node twin + mesh GLB). */
  drawCallsEstimate: number;
}

export interface TwinSceneDto {
  exists: boolean;
  etag?: string;
  title?: TwinLocalizedText;
  synthetic: boolean;
  scene?: TwinResolvedSceneDto;
  nodes: TwinResolvedNodeDto[];
  diagnostics: Diagnostic[];
  model?: TwinModelStatsDto;
  /** YAML gốc chỉ cho engineer (editor); vai khác không nhận. */
  yaml?: string;
  readOnly: true;
}
