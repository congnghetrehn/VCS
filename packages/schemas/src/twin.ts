// Schema 3D twin read-only — @vcs/schemas (M6 §12, P6.6.1 Q1–Q3=A +
// P6.6.2 Q1–Q3=A mapping/scene nhiều model/behaviors + P6.6.3
// Q1–Q3=A tương tác/behaviors mở rộng/rotate tích phân/bookmark,
// docs/plans/P6.6.3.md, docs/skills/SKILL-3d-twin.md). Chỉ hình dạng
// strict ở đây; ngữ nghĩa (GLB validator/ngân sách tổng, binding/
// behavior theo catalog dự án, xung đột behavior, lọc vai internal,
// trạng thái node) kiểm ở @vcs/twin + server. Twin tuyệt đối
// read-only: schema không có trường lệnh/ghi tag; behavior chỉ tính
// transform/màu hiển thị từ sim time/tag, click mở faceplate là cơ
// chế HMI hiện có.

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

/** Transform instance/node: trần hữu hạn strict (P6.6.2 Q2). */
const rotationDeg = z.tuple([
  z.number().min(-3600).max(3600),
  z.number().min(-3600).max(3600),
  z.number().min(-3600).max(3600),
]);
const scaleVec = z.tuple([
  z.number().min(0.000001).max(1000),
  z.number().min(0.000001).max(1000),
  z.number().min(0.000001).max(1000),
]);
export const twinTransformSchema = z.strictObject({
  position: vec3.optional(),
  rotationDeg: rotationDeg.optional(),
  scale: scaleVec.optional(),
});
export type TwinTransformDef = z.output<typeof twinTransformSchema>;

/** Một instance model trong scene nhiều model (P6.6.2 Q2). */
export const twinModelInstanceSchema = z.strictObject({
  id: z.string().regex(TWIN_NODE_ID_RE),
  /**
   * Tham chiếu model: asset dự án dưới `twin/` (vd
   * `twin/models/motor.glb`), `pack:<pack-id>/<path>.glb` từ pack
   * đã bật/built-in, hoặc đường tương đối trong pack khi twin.yaml
   * nằm trong pack. Giải phạm vi ở @vcs/twin/server (TWN-E006).
   */
  model: z.string().min(1).max(512),
  /** Pin sha256 byte GLB: winner/hash đổi lệch pin là TWN-E007. */
  sha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  transform: twinTransformSchema.optional(),
  /** Instance nội bộ: server lọc DTO/model byte cho trainee/witness. */
  internal: z.boolean().optional(),
});
export type TwinModelInstanceDef = z.output<typeof twinModelInstanceSchema>;

export const twinSceneDefSchema = z.strictObject({
  /**
   * Dạng một model P6.6.1 (tương thích ngược, = instance `main`).
   * Khai cả `model` lẫn `models` là TWN-E007 ở lõi; vắng cả hai cũng
   * vậy — scene không model không render được, không đoán.
   */
  model: z.string().min(1).max(512).optional(),
  /** Pin sha256 cho dạng một model `model` (như instance.sha256). */
  modelSha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  /** Scene nhiều model instance (P6.6.2 Q2), trần 256 instance. */
  models: z.array(twinModelInstanceSchema).min(1).max(256).optional(),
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
  /**
   * Tỉ lệ đo khoảng cách (P6.6.3 Q1): 1 đơn vị tọa độ scene =
   * metersPerUnit mét (model mm khai 0.001). Tỉ lệ 0/âm/NaN bị
   * schema chặn; vắng = 1 m/đơn vị, nhãn đơn vị `m`.
   */
  measure: z
    .strictObject({
      metersPerUnit: z.number().min(0.000000001).max(1_000_000),
      unit: z.string().min(1).max(16).optional(),
    })
    .optional(),
});
export type TwinSceneDef = z.output<typeof twinSceneDefSchema>;

export const twinNodeDefSchema = z.strictObject({
  id: z.string().regex(TWIN_NODE_ID_RE),
  label: z.union([z.string().min(1).max(200), localized]).optional(),
  /** Instance chứa modelNode; nhiều instance thì bắt buộc tường minh. */
  modelInstance: z.string().regex(TWIN_NODE_ID_RE).optional(),
  /** Tên node trong GLB của instance; vắng = node procedural. */
  modelNode: z.string().min(1).max(256).optional(),
  equipment: z.string().min(1).max(128).optional(),
  tag: z.string().min(1).max(256).optional(),
  alarmId: z.string().min(1).max(128).optional(),
  unit: z.string().regex(TWIN_UNIT_RE).optional(),
  /** Tag số: điều kiện đúng -> run, sai -> stop (không rule -> unknown). */
  stateRule: z
    .strictObject({
      op: z.enum(['gt', 'gte', 'lt', 'lte', 'eq', 'neq']),
      value: z.number().min(-1_000_000_000).max(1_000_000_000),
    })
    .optional(),
  transform: twinTransformSchema.optional(),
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

const behaviorBase = {
  id: z.string().regex(TWIN_NODE_ID_RE),
  /** Node twin đích (id duy nhất toàn cục). */
  node: z.string().regex(TWIN_NODE_ID_RE),
  /** Behavior nội bộ: lọc server như node internal. */
  internal: z.boolean().optional(),
};
const behaviorAxis = z.enum(['x', 'y', 'z']);
const behaviorInputBound = z.number().min(-1_000_000).max(1_000_000);
const behaviorUnit = z.string().regex(TWIN_UNIT_RE).optional();

/**
 * Behavior read-only (P6.6.2 Q3): chỉ transform/màu hiển thị tính
 * thuần từ sim time + tag/alarm. Không trường ghi tag/lệnh. Ngữ
 * nghĩa XOR (speed/tag, alarmId/tag), khoảng input, đích tồn tại/
 * loại/đơn vị và xung đột cùng node+property kiểm ở lõi (TWN-E008).
 */
/** Màu nhấp nháy alarm mặc định (một nguồn lõi/web mirror, OQ-679). */
export const TWIN_ALARM_BLINK_DEFAULT_COLOR = '#d64541';

export const twinBehaviorSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...behaviorBase,
    kind: z.literal('rotate'),
    axis: behaviorAxis,
    /** Tốc độ hằng °/s — đúng một trong speedDegPerSec/tag. */
    speedDegPerSec: z.number().min(-3600).max(3600).optional(),
    /** Tag tốc độ (số); tốc độ hiệu dụng = tag × scale, trần ±3600 °/s sau scale. */
    tag: z.string().min(1).max(256).optional(),
    unit: behaviorUnit,
    /**
     * Cổng bật/tắt rotate theo tag Bool (P6.6.4 Q1): vắng = luôn bật
     * (ngữ nghĩa cũ); dùng cho cả hằng số lẫn tag. Tắt = tốc độ hiệu
     * dụng 0; tag hỏng/thiếu/sai kiểu runtime cô lập TWN-W004.
     */
    enableTag: z.string().min(1).max(256).optional(),
    /**
     * Hệ số °/s trên một đơn vị tag tốc độ (P6.6.4 Q1, vd % -> 3.6):
     * chỉ khi có tag, mặc định 1, khác 0, |scale| ≤ 3600 (âm đảo
     * chiều) — khác 0/chỉ-với-tag kiểm ở lõi TWN-E008.
     */
    scaleDegPerSecPerUnit: z.number().min(-3600).max(3600).optional(),
    phaseDeg: z.number().min(-3600).max(3600).optional(),
  }),
  z.strictObject({
    ...behaviorBase,
    kind: z.literal('valve'),
    axis: behaviorAxis,
    tag: z.string().min(1).max(256),
    unit: behaviorUnit,
    inputMin: behaviorInputBound,
    inputMax: behaviorInputBound,
    minDeg: z.number().min(-3600).max(3600),
    maxDeg: z.number().min(-3600).max(3600),
  }),
  z.strictObject({
    ...behaviorBase,
    kind: z.literal('tankLevel'),
    tag: z.string().min(1).max(256),
    unit: behaviorUnit,
    inputMin: behaviorInputBound,
    inputMax: behaviorInputBound,
    minScaleY: z.number().min(0.000001).max(1000),
    maxScaleY: z.number().min(0.000001).max(1000),
  }),
  z.strictObject({
    ...behaviorBase,
    kind: z.literal('alarmBlink'),
    /** Đúng một trong alarmId/tag (tag Bool). */
    alarmId: z.string().min(1).max(128).optional(),
    tag: z.string().min(1).max(256).optional(),
    periodMs: z.number().int().min(100).max(60_000),
    dutyPercent: z.number().min(10).max(90).optional(),
    color: color.optional(),
  }),
  // P6.6.3 Q2 behaviors mở rộng — vẫn chỉ hiển thị read-only.
  z.strictObject({
    ...behaviorBase,
    kind: z.literal('translate'),
    axis: behaviorAxis,
    tag: z.string().min(1).max(256),
    unit: behaviorUnit,
    inputMin: behaviorInputBound,
    inputMax: behaviorInputBound,
    /** Offset mét theo trục tại fraction 0/1, trần |offset| ≤ 1000 m. */
    minOffsetM: z.number().min(-1000).max(1000),
    maxOffsetM: z.number().min(-1000).max(1000),
  }),
  z.strictObject({
    ...behaviorBase,
    kind: z.literal('visibility'),
    /** Đúng một trong alarmId/tag (tag Bool). */
    alarmId: z.string().min(1).max(128).optional(),
    tag: z.string().min(1).max(256).optional(),
    /** Hiện khi nguồn active (mặc định) hay inactive. */
    visibleWhen: z.enum(['active', 'inactive']).optional(),
  }),
  z.strictObject({
    ...behaviorBase,
    kind: z.literal('label'),
    tag: z.string().min(1).max(256),
    unit: behaviorUnit,
    /** Template text thuần chứa đúng một `{value}` (lõi kiểm E008). */
    template: z.string().min(1).max(200),
  }),
  z.strictObject({
    ...behaviorBase,
    kind: z.literal('hotspot'),
    /** Đúng một trong alarmId/tag (tag Bool). */
    alarmId: z.string().min(1).max(128).optional(),
    tag: z.string().min(1).max(256).optional(),
    /** Text điểm nóng khi active (text thuần, escape ở hiển thị). */
    text: z.union([z.string().min(1).max(200), localized]),
    color: color.optional(),
  }),
]);
export type TwinBehaviorDef = z.output<typeof twinBehaviorSchema>;
export type TwinBehaviorKind = TwinBehaviorDef['kind'];

export const twinDefSchema = z.strictObject({
  kind: z.literal('twinScene').optional(),
  version: z.literal(1),
  title: localized.optional(),
  note: z.string().max(2000).optional(),
  /** Fixture tổng hợp/procedural: UI/Help ghi rõ synthetic (X-011). */
  synthetic: z.boolean().optional(),
  scene: twinSceneDefSchema,
  nodes: z.array(twinNodeDefSchema).min(1).max(2000),
  behaviors: z.array(twinBehaviorSchema).max(500).optional(),
});
export type TwinDef = z.output<typeof twinDefSchema>;

// ---- Bookmark camera theo dự án (P6.6.3 Q1) ----
// Trạng thái XEM lưu twin/bookmarks.yaml: camera + selection/isolate/
// ẩn kèm theo. Engineer ghi etag atomic validate-trước-ghi; đọc lọc
// vai phía server (bookmark internal/ref internal bị lọc hẳn cho
// witness/trainee). Không trường lệnh/ghi tag nào ở đây.

export const TWIN_BOOKMARK_ID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
export const MAX_TWIN_BOOKMARKS = 100;

export const twinBookmarkSchema = z.strictObject({
  id: z.string().regex(TWIN_BOOKMARK_ID_RE),
  name: z.string().min(1).max(120),
  camera: z.strictObject({
    position: vec3,
    target: vec3,
    fov: z.number().min(10).max(120).optional(),
  }),
  selectedNodeId: z.string().regex(TWIN_NODE_ID_RE).optional(),
  isolatedNodeIds: z.array(z.string().regex(TWIN_NODE_ID_RE)).max(2000).optional(),
  hiddenNodeIds: z.array(z.string().regex(TWIN_NODE_ID_RE)).max(2000).optional(),
  isolatedInstanceId: z.string().regex(TWIN_NODE_ID_RE).optional(),
  /** Bookmark nội bộ: chỉ engineer/instructor đọc; bắt buộc khi chứa ref internal. */
  internal: z.boolean().optional(),
});
export type TwinBookmarkDef = z.output<typeof twinBookmarkSchema>;

export const twinBookmarksFileSchema = z.strictObject({
  kind: z.literal('twinBookmarks').optional(),
  version: z.literal(1),
  bookmarks: z.array(twinBookmarkSchema).max(MAX_TWIN_BOOKMARKS),
});
export type TwinBookmarksFile = z.output<typeof twinBookmarksFileSchema>;

export interface TwinBookmarksDto {
  etag?: string;
  /** Đã lọc theo vai phía server (internal không lộ vai thấp). */
  bookmarks: TwinBookmarkDef[];
  diagnostics: Diagnostic[];
}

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

// ---- DTO API /api/v1/twin (P6.6.1 Q2 + P6.6.2 Q1–Q3) ----

/** Màu trạng thái đã giải đủ 6 khóa phía server (không undefined). */
export type TwinResolvedColors = { [K in TwinNodeState]: string };

export interface TwinResolvedTransformDto {
  position: TwinVec3;
  rotationDeg: TwinVec3;
  scale: TwinVec3;
}

export interface TwinResolvedModelInstanceDto {
  id: string;
  model: string;
  /** Pin sha256 khai trong twin.yaml (nếu có). */
  pinnedSha256?: string;
  /**
   * Sha256 byte GLB hiện hành server giải được (winner đổi là
   * thấy, kể cả khi lệch pinnedSha256 — byte phục vụ vẫn bị chặn
   * 422 tới khi pin được xác nhận/cập nhật).
   */
  sha256?: string;
  /** Nguồn giải: 'project' hoặc 'pack:<id>@<version>'. */
  source?: string;
  transform: TwinResolvedTransformDto;
  /** Chỉ xuất hiện khi vai được thấy instance internal. */
  internal?: boolean;
}

export interface TwinResolvedSceneDto {
  /** Model instance đầu/main — tương thích client P6.6.1. */
  model: string;
  /** Mọi instance vai được thấy (đã lọc internal phía server). */
  models: TwinResolvedModelInstanceDto[];
  background: string;
  camera: { position: TwinVec3; target: TwinVec3; fov: number };
  lights: {
    ambient: number;
    directional: number;
    directionalPosition: TwinVec3;
  };
  colors: TwinResolvedColors;
  /** Tỉ lệ đo đã giải mặc định: 1 đơn vị scene = metersPerUnit mét. */
  measure: { metersPerUnit: number; unit: string };
}

export interface TwinResolvedNodeDto {
  id: string;
  label?: string | TwinLocalizedText;
  /** Instance chứa modelNode (đã giải mặc định main khi một model). */
  modelInstance?: string;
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
  /** Tam giác vẽ gồm nhân bản instance/clone twin (ngân sách tổng). */
  drawnTriangles?: number;
  drawnVertices?: number;
  primitives?: number;
  accessorBytes?: number;
  textures: number;
  texturePixels: number;
  glbNodes: number;
  meshes: number;
  materials: number;
  /** Số instance vai được thấy đóng góp vào thống kê tổng này. */
  instances?: number;
  /** Ước lượng draw call sau instancing plan (node twin + mesh GLB). */
  drawCallsEstimate: number;
}

export interface TwinInstanceStatsDto extends TwinModelStatsDto {
  instanceId: string;
  /** Sha256 byte hiện hành (kể cả pin lệch; byte vẫn chặn 422). */
  sha256?: string;
  /** Pin sha256 khai trong twin.yaml (nếu có), cạnh sha256 hiện hành. */
  pinnedSha256?: string;
  source?: string;
}

export interface TwinSceneDto {
  exists: boolean;
  etag?: string;
  title?: TwinLocalizedText;
  synthetic: boolean;
  scene?: TwinResolvedSceneDto;
  nodes: TwinResolvedNodeDto[];
  /** Behavior đã lọc vai (internal/node internal/instance internal). */
  behaviors: TwinBehaviorDef[];
  diagnostics: Diagnostic[];
  /** Thống kê tổng toàn scene phần vai được thấy (tương thích cũ). */
  model?: TwinModelStatsDto;
  /** Thống kê từng instance vai được thấy. */
  modelStats?: TwinInstanceStatsDto[];
  /** YAML gốc chỉ cho engineer (editor); vai khác không nhận. */
  yaml?: string;
  readOnly: true;
}

// ---- DTO mapping editor (P6.6.2 Q1) ----

export interface TwinMappingSuggestionDto {
  kind: 'equipment' | 'tag';
  target: string;
  /** 100 exact / 80 prefix / 60 token / 40 partial (tất định). */
  score: number;
  reason: 'exact' | 'prefix' | 'token' | 'partial';
}

export interface TwinMappingCatalogDto {
  etag?: string;
  equipment: Array<{ id: string }>;
  tags: Array<{ name: string; unit?: string; kind: 'bool' | 'number' | 'string' }>;
  alarms: Array<{ id: string; equipment?: string }>;
  /** Gợi ý theo node vai được thấy — chỉ đề xuất, không tự gán. */
  suggestions: Record<string, TwinMappingSuggestionDto[]>;
  /** Gợi ý behavior rotate draft theo node (P6.6.4) — chỉ đề xuất. */
  behaviorSuggestions: Record<string, TwinBehaviorSuggestionDto[]>;
}

/** Gán mapping một node: vắng = giữ, null = xóa trường, giá trị = đặt. */
export interface TwinMappingAssignment {
  equipment?: string | null | undefined;
  tag?: string | null | undefined;
  alarmId?: string | null | undefined;
  unit?: string | null | undefined;
  stateRule?: { op: 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq'; value: number } | null | undefined;
  modelInstance?: string | null | undefined;
  modelNode?: string | null | undefined;
}

/**
 * Gợi ý behavior rotate draft theo vai thiết bị (P6.6.4 Q2): chỉ là
 * nháp tất định từ model + role→tag của equipment node đã gắn; ghi
 * vào twin.yaml chỉ khi engineer xác nhận (confirmed) qua đường ghi
 * behavior draft. `note` giải thích scale/đơn vị cho user sửa.
 */
export interface TwinBehaviorSuggestionDto {
  nodeId: string;
  equipment: string;
  model: string;
  /** Behavior rotate đề xuất (id sinh tất định, trục z mặc định). */
  behavior: Extract<TwinBehaviorDef, { kind: 'rotate' }>;
  /** Lý do máy: runFb hằng số hay speedFb theo tag. */
  reason: 'runFb' | 'speedFb';
  note?: string;
}

export interface TwinMappingValidateDto {
  nodeId: string;
  diagnostics: Diagnostic[];
  /** Node nháp đã giải màu/binding để xem trước màu + tooltip. */
  node?: TwinResolvedNodeDto;
}
