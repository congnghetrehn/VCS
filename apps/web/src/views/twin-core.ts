// Logic hiển thị twin thuần phía web — @vcs/web (P6.6.1 Q2/Q3 +
// P6.6.2 behavior mirror). Web không import @vcs/twin (depcheck
// web-deps: schemas/expr/hmi) nên suy trạng thái/chất lượng/behavior
// ở đây là bản mirror nhỏ của packages/twin/src/state.ts +
// behavior.ts — cùng bảng tính tay, test hai phía khóa cùng kỳ vọng
// (docs/plans/P6.6.2.md mục 3.2, OQ-679). Đổi ngữ nghĩa phải sửa cả
// lõi + file này + test.
import {
  TWIN_ALARM_BLINK_DEFAULT_COLOR,
  type TagValue,
  type TwinBehaviorDef,
  type TwinNodeState,
  type TwinResolvedNodeDto,
  type TwinVec3,
} from '@vcs/schemas';
import type { AlarmViewItem } from '../api/alarms.js';

export type TwinQuality = 'high' | 'medium' | 'low';

export interface TwinNodeLive {
  state: TwinNodeState;
  color: string;
  tagValue?: TagValue;
  alarm?: AlarmViewItem;
}

function ruleMatches(op: string, value: number, threshold: number): boolean {
  switch (op) {
    case 'gt': return value > threshold;
    case 'gte': return value >= threshold;
    case 'lt': return value < threshold;
    case 'lte': return value <= threshold;
    case 'eq': return value === threshold;
    case 'neq': return value !== threshold;
    default: return false;
  }
}

/** Alarm khớp node: alarmId tường minh trước, else equipment. */
export function alarmForTwinNode(
  node: TwinResolvedNodeDto,
  alarms: readonly AlarmViewItem[],
): AlarmViewItem | undefined {
  if (node.alarmId !== undefined) {
    return alarms.find((a) => a.id === node.alarmId);
  }
  if (node.equipment !== undefined) {
    // Alarm active ưu tiên hơn cleared-unack/normal cùng thiết bị.
    const mine = alarms.filter((a) => a.equipment === node.equipment);
    return (
      mine.find((a) => a.state === 'active-unack' || a.state === 'active-ack') ??
      mine.find((a) => a.state === 'cleared-unack')
    );
  }
  return undefined;
}

/** Suy trạng thái + màu node từ tag/alarm live (mirror lõi twin). */
export function twinNodeLive(
  node: TwinResolvedNodeDto,
  tagValues: ReadonlyMap<string, TagValue>,
  alarms: readonly AlarmViewItem[],
): TwinNodeLive {
  const alarm = alarmForTwinNode(node, alarms);
  const tagValue = node.tag !== undefined ? tagValues.get(node.tag) : undefined;
  let state: TwinNodeState;
  if (alarm !== undefined && (alarm.state === 'active-unack' || alarm.state === 'active-ack')) {
    state = 'fault';
  } else if (alarm !== undefined && alarm.state === 'cleared-unack') {
    state = 'warn';
  } else if (!node.bound) {
    state = 'unbound';
  } else if (tagValue === undefined) {
    state = 'unknown';
  } else if (typeof tagValue === 'boolean') {
    state = tagValue ? 'run' : 'stop';
  } else if (typeof tagValue === 'number' && Number.isFinite(tagValue)) {
    state =
      node.stateRule !== undefined
        ? ruleMatches(node.stateRule.op, tagValue, node.stateRule.value)
          ? 'run'
          : 'stop'
        : 'unknown';
  } else {
    state = 'unknown';
  }
  return {
    state,
    color: node.colors[state],
    ...(tagValue !== undefined ? { tagValue } : {}),
    ...(alarm !== undefined ? { alarm } : {}),
  };
}

export function formatTwinValue(value: TagValue | undefined, unit?: string): string {
  if (value === undefined) return '—';
  const text =
    typeof value === 'boolean'
      ? value
        ? 'TRUE'
        : 'FALSE'
      : typeof value === 'number'
        ? Number.isInteger(value)
          ? String(value)
          : value.toFixed(2)
        : value;
  return unit !== undefined && unit !== '-' ? `${text} ${unit}` : text;
}

export function resolveTwinLabel(
  node: TwinResolvedNodeDto,
  lang: 'vi' | 'en',
): string {
  if (node.label === undefined) return node.id;
  return typeof node.label === 'string' ? node.label : node.label[lang];
}

/** Chất lượng tự động theo FPS (mirror lõi: hysteresis 20/50). */
export function nextTwinQuality(
  current: TwinQuality,
  fpsSamples: readonly number[],
): TwinQuality {
  const valid = fpsSamples.filter((f) => Number.isFinite(f) && f > 0);
  if (valid.length === 0) return current;
  const avg = valid.reduce((sum, f) => sum + f, 0) / valid.length;
  if (avg < 20) return current === 'high' ? 'medium' : 'low';
  if (avg > 50) return current === 'low' ? 'medium' : 'high';
  return current;
}

export function webglAvailable(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return (
      canvas.getContext('webgl2') !== null || canvas.getContext('webgl') !== null
    );
  } catch {
    return false;
  }
}

// ---- Behavior read-only mirror (P6.6.2 Q3, OQ-679) ----
// Bản mirror của packages/twin/src/behavior.ts: cùng bảng tính tay
// docs/plans/P6.6.2.md mục 3.2, test hai phía khóa cùng kỳ vọng.
// Tính thuần từ simTimeMs + tag/alarm, không Date.now/Math.random;
// đầu vào hỏng cô lập từng behavior (problem TWN-W004), không
// transform NaN. Đổi ngữ nghĩa phải sửa lõi + file này + test.
export type TwinBehaviorAxis = 'x' | 'y' | 'z';

export interface TwinBehaviorNodeTransform {
  rotationDeg?: Partial<Record<TwinBehaviorAxis, number>>;
  scaleY?: number;
  blinkColor?: string;
  blinkOn?: boolean;
}

export interface TwinBehaviorResult {
  behaviorId: string;
  node: string;
  kind: TwinBehaviorDef['kind'];
  value?: number;
  blinkOn?: boolean;
  problem?: string;
}

export interface TwinBehaviorEvaluation {
  transforms: Map<string, TwinBehaviorNodeTransform>;
  results: TwinBehaviorResult[];
}

export function normalizeTwinAngleDeg(angleDeg: number): number {
  const wrapped = (((angleDeg + 180) % 360) + 360) % 360 - 180;
  return wrapped === 0 ? 0 : wrapped;
}

export function evaluateTwinBehaviors(
  behaviors: readonly TwinBehaviorDef[],
  input: {
    simTimeMs: number;
    tagValues: ReadonlyMap<string, TagValue>;
    alarmActive: ReadonlySet<string>;
  },
): TwinBehaviorEvaluation {
  const transforms = new Map<string, TwinBehaviorNodeTransform>();
  const results: TwinBehaviorResult[] = [];
  const { simTimeMs } = input;
  if (!Number.isFinite(simTimeMs) || simTimeMs < 0) {
    for (const behavior of behaviors) {
      results.push({
        behaviorId: behavior.id,
        node: behavior.node,
        kind: behavior.kind,
        problem: 'TWN-W004 simTime không hợp lệ',
      });
    }
    return { transforms, results };
  }
  const isolate = (behavior: TwinBehaviorDef, problem: string): void => {
    results.push({
      behaviorId: behavior.id,
      node: behavior.node,
      kind: behavior.kind,
      problem: `TWN-W004 ${problem}`,
    });
  };
  const target = (node: string): TwinBehaviorNodeTransform => {
    let entry = transforms.get(node);
    if (entry === undefined) {
      entry = {};
      transforms.set(node, entry);
    }
    return entry;
  };
  const numericTag = (behavior: TwinBehaviorDef, tag: string): number | undefined => {
    const value = input.tagValues.get(tag);
    if (value === undefined) {
      isolate(behavior, `tag '${tag}' chưa có giá trị`);
      return undefined;
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      isolate(behavior, `tag '${tag}' không phải số hữu hạn`);
      return undefined;
    }
    return value;
  };
  for (const behavior of behaviors) {
    switch (behavior.kind) {
      case 'rotate': {
        let speed = behavior.speedDegPerSec;
        if (behavior.tag !== undefined) {
          speed = numericTag(behavior, behavior.tag);
          if (speed === undefined) continue;
        }
        if (speed === undefined || !Number.isFinite(speed) || Math.abs(speed) > 3600) {
          isolate(behavior, 'tốc độ quay thiếu/vượt trần ±3600 °/s');
          continue;
        }
        const rawAngle = (behavior.phaseDeg ?? 0) + (speed * simTimeMs) / 1000;
        if (!Number.isFinite(rawAngle)) {
          isolate(behavior, 'góc quay không hữu hạn');
          continue;
        }
        const angle = normalizeTwinAngleDeg(rawAngle);
        const entry = target(behavior.node);
        entry.rotationDeg = { ...entry.rotationDeg, [behavior.axis]: angle };
        results.push({ behaviorId: behavior.id, node: behavior.node, kind: behavior.kind, value: angle });
        break;
      }
      case 'valve':
      case 'tankLevel': {
        const value = numericTag(behavior, behavior.tag);
        if (value === undefined) continue;
        if (!(behavior.inputMax > behavior.inputMin)) {
          isolate(behavior, 'khoảng input không hợp lệ');
          continue;
        }
        const fraction = Math.min(
          1,
          Math.max(0, (value - behavior.inputMin) / (behavior.inputMax - behavior.inputMin)),
        );
        if (behavior.kind === 'valve') {
          const angle = behavior.minDeg + fraction * (behavior.maxDeg - behavior.minDeg);
          if (!Number.isFinite(angle)) {
            isolate(behavior, 'góc van không hữu hạn');
            continue;
          }
          const entry = target(behavior.node);
          entry.rotationDeg = { ...entry.rotationDeg, [behavior.axis]: angle };
          results.push({ behaviorId: behavior.id, node: behavior.node, kind: behavior.kind, value: angle });
        } else {
          const scaleY = behavior.minScaleY + fraction * (behavior.maxScaleY - behavior.minScaleY);
          if (!Number.isFinite(scaleY) || scaleY <= 0) {
            isolate(behavior, 'scaleY mức tank không hợp lệ');
            continue;
          }
          target(behavior.node).scaleY = scaleY;
          results.push({ behaviorId: behavior.id, node: behavior.node, kind: behavior.kind, value: scaleY });
        }
        break;
      }
      case 'alarmBlink': {
        let active: boolean;
        if (behavior.alarmId !== undefined) {
          active = input.alarmActive.has(behavior.alarmId);
        } else if (behavior.tag !== undefined) {
          const value = input.tagValues.get(behavior.tag);
          if (value === undefined) {
            isolate(behavior, `tag '${behavior.tag}' chưa có giá trị`);
            continue;
          }
          if (typeof value !== 'boolean') {
            isolate(behavior, `tag '${behavior.tag}' cần Bool`);
            continue;
          }
          active = value;
        } else {
          isolate(behavior, 'thiếu alarmId/tag');
          continue;
        }
        const duty = (behavior.dutyPercent ?? 50) / 100;
        const phase = (simTimeMs % behavior.periodMs) / behavior.periodMs;
        const blinkOn = active && phase < duty;
        const entry = target(behavior.node);
        entry.blinkOn = blinkOn;
        if (blinkOn) entry.blinkColor = behavior.color ?? TWIN_ALARM_BLINK_DEFAULT_COLOR;
        else delete entry.blinkColor;
        results.push({ behaviorId: behavior.id, node: behavior.node, kind: behavior.kind, blinkOn });
        break;
      }
    }
  }
  return { transforms, results };
}

/** Quaternion [x,y,z,w] đơn vị (cùng quy ước Three.js). */
export type TwinQuaternion = readonly [number, number, number, number];

/** Transform TRS thuần cho instancing renderer (không Three.js). */
export interface TwinTrs {
  position: TwinVec3;
  quaternion: TwinQuaternion;
  scale: TwinVec3;
}

function multiplyQuaternion(a: TwinQuaternion, b: TwinQuaternion): TwinQuaternion {
  // a ⊗ b: áp b trước, a sau (R = Ra·Rb, như THREE.Quaternion.multiply).
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

/** Euler XYZ độ -> quaternion, khớp THREE.Euler mặc định 'XYZ'. */
export function twinQuaternionFromEulerDeg(rotationDeg: TwinVec3): TwinQuaternion {
  const half = rotationDeg.map((deg) => (deg * Math.PI) / 360);
  const qx: TwinQuaternion = [Math.sin(half[0] ?? 0), 0, 0, Math.cos(half[0] ?? 0)];
  const qy: TwinQuaternion = [0, Math.sin(half[1] ?? 0), 0, Math.cos(half[1] ?? 0)];
  const qz: TwinQuaternion = [0, 0, Math.sin(half[2] ?? 0), Math.cos(half[2] ?? 0)];
  return multiplyQuaternion(multiplyQuaternion(qx, qy), qz);
}

function rotateByQuaternion(q: TwinQuaternion, v: TwinVec3): TwinVec3 {
  // v' = v + 2·(qxyz × (qxyz × v + w·v)), q đơn vị.
  const cx = q[1] * v[2] - q[2] * v[1] + q[3] * v[0];
  const cy = q[2] * v[0] - q[0] * v[2] + q[3] * v[1];
  const cz = q[0] * v[1] - q[1] * v[0] + q[3] * v[2];
  return [
    v[0] + 2 * (q[1] * cz - q[2] * cy),
    v[1] + 2 * (q[2] * cx - q[0] * cz),
    v[2] + 2 * (q[0] * cy - q[1] * cx),
  ];
}

/**
 * Transform LOCAL của một clone node lặp, đúng ngữ nghĩa đường
 * clone đơn trong renderer: node.transform ghi đè từng thành phần,
 * vắng thì giữ transform local của node GLB nguồn, clone thứ
 * index>0 không khai position thì dịch +index·2.5 theo x local.
 * InstancedMesh phải dùng cùng local này rồi compose với world
 * transform của cha nguồn (instance group) — dùng thẳng
 * node.transform.position làm world là lệch vị trí khi instance
 * có transform (INFO gate P6.6.2).
 */
export function twinCloneLocalTransform(
  transform: TwinResolvedNodeDto['transform'],
  source: TwinTrs,
  index: number,
): TwinTrs {
  return {
    position:
      transform?.position !== undefined
        ? [...transform.position]
        : [
            source.position[0] + (index > 0 ? index * 2.5 : 0),
            source.position[1],
            source.position[2],
          ],
    quaternion:
      transform?.rotationDeg !== undefined
        ? twinQuaternionFromEulerDeg(transform.rotationDeg)
        : [...source.quaternion],
    scale: transform?.scale !== undefined ? [...transform.scale] : [...source.scale],
  };
}

/**
 * Compose world = parent ∘ local (TRS). Scale cha không đều +
 * local xoay sinh shear mà TRS không biểu diễn được (clone theo
 * hierarchy giữ shear, instanced xấp xỉ bỏ shear) — scale instance
 * đều là trường hợp đúng tuyệt đối.
 */
export function twinComposeTransform(parent: TwinTrs, local: TwinTrs): TwinTrs {
  const scaled: TwinVec3 = [
    local.position[0] * parent.scale[0],
    local.position[1] * parent.scale[1],
    local.position[2] * parent.scale[2],
  ];
  const rotated = rotateByQuaternion(parent.quaternion, scaled);
  return {
    position: [
      parent.position[0] + rotated[0],
      parent.position[1] + rotated[1],
      parent.position[2] + rotated[2],
    ],
    quaternion: multiplyQuaternion(parent.quaternion, local.quaternion),
    scale: [
      parent.scale[0] * local.scale[0],
      parent.scale[1] * local.scale[1],
      parent.scale[2] * local.scale[2],
    ],
  };
}

/** Lọc catalog mapping theo tìm kiếm (chuẩn hóa bỏ dấu, chứa chuỗi). */
export function twinCatalogMatches(query: string, value: string): boolean {
  const normalize = (text: string): string =>
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
  const q = normalize(query.trim());
  return q === '' || normalize(value).includes(q);
}
