// Logic hiển thị twin thuần phía web — @vcs/web (P6.6.1 Q2/Q3 +
// P6.6.2 behavior mirror + P6.6.3 behaviors mở rộng/rotate tích
// phân/đo). Web không import @vcs/twin (depcheck web-deps:
// schemas/expr/hmi) nên suy trạng thái/chất lượng/behavior/đo ở đây
// là bản mirror của packages/twin/src/state.ts + behavior.ts +
// interaction.ts — cùng bảng tính tay, test hai phía khóa cùng kỳ
// vọng mọi behavior (docs/plans/P6.6.3.md mục 3, OQ-679). Đổi ngữ
// nghĩa phải sửa cả lõi + file này + test hai phía.
import {
  TWIN_ALARM_BLINK_DEFAULT_COLOR,
  type Scaling,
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

/**
 * Giá trị tag cấp cho twin là giá trị KỸ THUẬT (eng) theo unit khai
 * trong behavior/node — cùng hợp đồng đầu vào của lõi
 * packages/twin evaluateTwinBehaviors. Run store giữ raw TagDB
 * (vd AF01_SPEED_FB raw 9527 = 34,46%), nên tag có scaling phải
 * raw→eng tại biên cấp dữ liệu này (cùng công thức Watch/plant
 * adapter, không clamp eng); tag không scaling/Bool/chuỗi giữ
 * nguyên. Thiếu bước này label hiện raw như % và rotate theo tag
 * vượt trần 3600°/s bị cô lập TWN-W004 (hotfix 2026-12-27).
 */
export function twinEngTagValues(
  defs: readonly { name: string; scaling?: Scaling }[],
  values: readonly (TagValue | undefined)[],
  boundTags: ReadonlySet<string>,
): Map<string, TagValue> {
  const out = new Map<string, TagValue>();
  defs.forEach((def, i) => {
    const value = values[i];
    if (!boundTags.has(def.name) || value === undefined) return;
    if (def.scaling !== undefined && typeof value === 'number') {
      const s = def.scaling;
      const span = s.rawMax - s.rawMin;
      out.set(
        def.name,
        span === 0
          ? s.engMin
          : s.engMin + ((value - s.rawMin) / span) * (s.engMax - s.engMin),
      );
    } else {
      out.set(def.name, value);
    }
  });
  return out;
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

// ---- Behavior read-only mirror (P6.6.2 Q3 + P6.6.3 Q2, OQ-679) ----
// Bản mirror của packages/twin/src/behavior.ts + interaction.ts (đo):
// cùng bảng tính tay docs/plans/P6.6.3.md mục 3, test hai phía khóa
// cùng kỳ vọng (lõi twin-p663.test.ts + twin-core.test.ts). Tính thuần
// từ simTimeMs + tag/alarm + lịch sử mẫu tốc độ rotate, không
// Date.now/Math.random; đầu vào hỏng cô lập từng behavior (problem
// TWN-W004), thiếu lịch sử rotate ghi chú TWN-W005, không transform
// NaN. Đổi ngữ nghĩa phải sửa lõi + file này + test hai phía.
export type TwinBehaviorAxis = 'x' | 'y' | 'z';

export interface TwinBehaviorNodeTransform {
  rotationDeg?: Partial<Record<TwinBehaviorAxis, number>>;
  positionOffsetM?: Partial<Record<TwinBehaviorAxis, number>>;
  scaleY?: number;
  blinkColor?: string;
  blinkOn?: boolean;
  visible?: boolean;
  labelText?: string;
  hotspotText?: string;
  hotspotColor?: string;
}

export interface TwinBehaviorResult {
  behaviorId: string;
  node: string;
  kind: TwinBehaviorDef['kind'];
  value?: number;
  accumulatedDeg?: number;
  blinkOn?: boolean;
  visible?: boolean;
  text?: string;
  note?: string;
  problem?: string;
}

export interface TwinBehaviorEvaluation {
  transforms: Map<string, TwinBehaviorNodeTransform>;
  results: TwinBehaviorResult[];
}

export interface TwinRotateSpeedSample {
  simTimeMs: number;
  speedDegPerSec: number | null;
}

export interface TwinRotateIntegration {
  angleDeg: number;
  accumulatedDeg: number;
  gapBeforeFirst: boolean;
  invalidSegments: number;
  invalidSamples: number;
  currentInvalid: boolean;
  problem?: string;
}

const MAX_SPEED = 3600;
const MAX_ACCUMULATED = 1e12;
const MAX_HISTORY_SAMPLES = 100_000;

export function normalizeTwinAngleDeg(angleDeg: number): number {
  const wrapped = (((angleDeg + 180) % 360) + 360) % 360 - 180;
  return wrapped === 0 ? 0 : wrapped;
}

function validSpeed(speed: number | null): speed is number {
  return speed !== null && Number.isFinite(speed) && Math.abs(speed) <= MAX_SPEED;
}

/** Tích phân rotate từng đoạn (mirror lõi, plan mục 3.2 tính tay). */
export function integrateTwinRotate(
  samples: readonly TwinRotateSpeedSample[],
  simTimeMs: number,
  phaseDeg: number,
): TwinRotateIntegration {
  const base: TwinRotateIntegration = {
    angleDeg: normalizeTwinAngleDeg(phaseDeg),
    accumulatedDeg: phaseDeg,
    gapBeforeFirst: false,
    invalidSegments: 0,
    invalidSamples: 0,
    currentInvalid: false,
  };
  if (!Number.isFinite(simTimeMs) || simTimeMs < 0 || !Number.isFinite(phaseDeg)) {
    return { ...base, problem: 'simTime/phase rotate không hữu hạn' };
  }
  if (samples.length > MAX_HISTORY_SAMPLES) {
    return {
      ...base,
      problem: `lịch sử rotate ${String(samples.length)} mẫu vượt trần ${String(MAX_HISTORY_SAMPLES)} mẫu`,
    };
  }
  let invalidSamples = 0;
  const usable: TwinRotateSpeedSample[] = [];
  for (const sample of samples) {
    if (!Number.isFinite(sample.simTimeMs) || sample.simTimeMs < 0) {
      invalidSamples += 1;
      continue;
    }
    usable.push(sample);
  }
  usable.sort((a, b) => a.simTimeMs - b.simTimeMs);
  const deduped: TwinRotateSpeedSample[] = [];
  for (const sample of usable) {
    const last = deduped[deduped.length - 1];
    if (last !== undefined && last.simTimeMs === sample.simTimeMs) {
      deduped[deduped.length - 1] = sample;
    } else {
      deduped.push(sample);
    }
  }
  const relevant = deduped.filter((s) => s.simTimeMs <= simTimeMs);
  if (relevant.length === 0) {
    return { ...base, gapBeforeFirst: true, invalidSamples };
  }
  let accumulated = phaseDeg;
  let invalidSegments = 0;
  for (let i = 0; i < relevant.length; i += 1) {
    const sample = relevant[i] as TwinRotateSpeedSample;
    const next = relevant[i + 1];
    const end = Math.min(next?.simTimeMs ?? simTimeMs, simTimeMs);
    const durationMs = end - sample.simTimeMs;
    if (durationMs <= 0) continue;
    if (!validSpeed(sample.speedDegPerSec)) {
      invalidSegments += 1;
      continue;
    }
    accumulated += (sample.speedDegPerSec * durationMs) / 1000;
    if (!Number.isFinite(accumulated) || Math.abs(accumulated) > MAX_ACCUMULATED) {
      return {
        ...base,
        gapBeforeFirst: (relevant[0]?.simTimeMs ?? 0) > 0,
        invalidSegments,
        invalidSamples,
        problem: `tổng góc tích lũy vượt trần ±${String(MAX_ACCUMULATED)} độ — không modulo mất chính xác lặng`,
      };
    }
  }
  const lastSample = relevant[relevant.length - 1] as TwinRotateSpeedSample;
  return {
    angleDeg: normalizeTwinAngleDeg(accumulated),
    accumulatedDeg: accumulated === 0 ? 0 : accumulated,
    gapBeforeFirst: (relevant[0]?.simTimeMs ?? 0) > 0,
    invalidSegments,
    invalidSamples,
    currentInvalid: !validSpeed(lastSample.speedDegPerSec),
  };
}

/** Định dạng giá trị label tất định (mirror lõi). */
export function formatTwinLabelValue(value: TagValue): string | undefined {
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return undefined;
    if (Number.isInteger(value)) return String(value);
    return value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  }
  let out = '';
  const sliced = value.slice(0, 200);
  for (let i = 0; i < sliced.length; i += 1) {
    const code = sliced.charCodeAt(i);
    out += code < 0x20 || code === 0x7f ? ' ' : sliced.charAt(i);
  }
  return out;
}

/**
 * Đo khoảng cách 2 điểm (mirror lõi interaction.ts): 3-4-5 tỉ lệ 1
 * -> 5 m; điểm/tỉ lệ hỏng -> problem TWN-E009, không số giả.
 */
export function measureTwinDistance(
  a: readonly number[],
  b: readonly number[],
  metersPerUnit: number,
): { distanceUnits?: number; distanceMeters?: number; problem?: string } {
  for (const [label, point] of [
    ['điểm A', a],
    ['điểm B', b],
  ] as const) {
    if (point.length !== 3) {
      return { problem: `TWN-E009 ${label} phải có đúng 3 tọa độ [x, y, z]` };
    }
    for (const coord of point) {
      if (!Number.isFinite(coord) || Math.abs(coord) > 100_000) {
        return {
          problem: `TWN-E009 ${label} tọa độ ${String(coord)} không hữu hạn/vượt trần ±100000`,
        };
      }
    }
  }
  if (!Number.isFinite(metersPerUnit) || metersPerUnit <= 0 || metersPerUnit > 1_000_000) {
    return {
      problem: `TWN-E009 tỉ lệ metersPerUnit ${String(metersPerUnit)} phải trong (0, 1000000]`,
    };
  }
  const dx = (b[0] as number) - (a[0] as number);
  const dy = (b[1] as number) - (a[1] as number);
  const dz = (b[2] as number) - (a[2] as number);
  const distanceUnits = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const distanceMeters = distanceUnits * metersPerUnit;
  if (!Number.isFinite(distanceUnits) || !Number.isFinite(distanceMeters)) {
    return { problem: 'TWN-E009 khoảng cách tính ra không hữu hạn' };
  }
  return { distanceUnits, distanceMeters };
}

/** Parse điểm đo nhập tay "x, y, z" (mirror lõi). */
export function parseTwinMeasurePoint(
  text: string,
): { point?: TwinVec3; problem?: string } {
  const parts = text.split(/[,\s]+/).filter((p) => p !== '');
  const nums = parts.map((p) => Number(p));
  if (parts.length !== 3 || nums.some((n) => !Number.isFinite(n))) {
    return {
      problem: `TWN-E009 điểm đo '${text}' phải là 3 số hữu hạn dạng "x, y, z"`,
    };
  }
  const point: TwinVec3 = [nums[0] as number, nums[1] as number, nums[2] as number];
  const check = measureTwinDistance(point, point, 1);
  if (check.problem !== undefined) return { problem: check.problem };
  return { point };
}

/**
 * Cập nhật lịch sử quan sát tốc độ rotate (web): nén đoạn cùng tốc
 * độ, simTime lùi rồi chạy lại thì cắt nhánh mẫu tương lai từ điểm
 * đó (timeline mới thắng — restart/scrub tất định theo chuỗi quan
 * sát). Trả mảng mới khi đổi, nguyên mảng khi không đổi.
 */
export function observeTwinRotateSpeed(
  history: readonly TwinRotateSpeedSample[],
  simTimeMs: number,
  speedDegPerSec: number | null,
): TwinRotateSpeedSample[] {
  if (!Number.isFinite(simTimeMs) || simTimeMs < 0) return [...history];
  const kept = history.filter((s) => s.simTimeMs < simTimeMs);
  const sameTime = history.find((s) => s.simTimeMs === simTimeMs);
  if (sameTime !== undefined && sameTime.speedDegPerSec === speedDegPerSec) {
    // Cùng mẫu tại thời điểm này và không mẫu tương lai mâu thuẫn:
    // giữ nguyên (scrub về đúng điểm đã ghi).
    if (history.every((s) => s.simTimeMs <= simTimeMs)) return [...history];
    return [...kept, sameTime];
  }
  const last = kept[kept.length - 1];
  if (
    sameTime === undefined &&
    last !== undefined &&
    last.speedDegPerSec === speedDegPerSec &&
    history.every((s) => s.simTimeMs <= simTimeMs)
  ) {
    return [...history];
  }
  return [...kept, { simTimeMs, speedDegPerSec }];
}

/** Behavior rotate cho helper tốc độ hiệu dụng (mirror lõi). */
export type TwinRotateBehaviorDef = Extract<TwinBehaviorDef, { kind: 'rotate' }>;

/**
 * Tốc độ hiệu dụng °/s rotate (mirror lõi P6.6.4 Q1): hằng số hoặc
 * tag × scale (mặc định 1), cổng enableTag Bool (tắt = 0), trần
 * ±3600 sau scale; đầu vào hỏng -> problem (cô lập TWN-W004 / mẫu
 * lịch sử null), không quay đoán.
 */
export function twinRotateEffectiveSpeed(
  behavior: TwinRotateBehaviorDef,
  tagValues: ReadonlyMap<string, TagValue>,
): { speedDegPerSec?: number; problem?: string } {
  const scale = behavior.scaleDegPerSecPerUnit;
  if (scale !== undefined) {
    if (behavior.tag === undefined) {
      return { problem: 'scaleDegPerSecPerUnit chỉ dùng với tag tốc độ' };
    }
    if (!Number.isFinite(scale) || scale === 0 || Math.abs(scale) > MAX_SPEED) {
      return { problem: `scaleDegPerSecPerUnit ${String(scale)} phải khác 0 và |scale| ≤ 3600` };
    }
  }
  if (behavior.enableTag !== undefined) {
    const enabled = tagValues.get(behavior.enableTag);
    if (enabled === undefined) {
      return { problem: `enableTag '${behavior.enableTag}' chưa có giá trị` };
    }
    if (typeof enabled !== 'boolean') {
      return { problem: `enableTag '${behavior.enableTag}' cần Bool` };
    }
    if (!enabled) return { speedDegPerSec: 0 };
  }
  if (behavior.tag !== undefined) {
    const value = tagValues.get(behavior.tag);
    if (value === undefined) return { problem: `tag '${behavior.tag}' chưa có giá trị` };
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return { problem: `tag '${behavior.tag}' không phải số hữu hạn` };
    }
    const effective = value * (scale ?? 1);
    if (!validSpeed(effective)) {
      return {
        problem: `tốc độ hiệu dụng ${String(effective)} °/s vượt trần ±3600 °/s`,
      };
    }
    return { speedDegPerSec: effective === 0 ? 0 : effective };
  }
  const speed = behavior.speedDegPerSec;
  if (speed === undefined || !validSpeed(speed)) {
    return { problem: 'thiếu tốc độ quay hằng hợp lệ' };
  }
  return { speedDegPerSec: speed };
}

export function evaluateTwinBehaviors(
  behaviors: readonly TwinBehaviorDef[],
  input: {
    simTimeMs: number;
    tagValues: ReadonlyMap<string, TagValue>;
    alarmActive: ReadonlySet<string>;
    rotateHistory?: ReadonlyMap<string, readonly TwinRotateSpeedSample[]>;
    lang?: 'vi' | 'en';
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
  const boolSource = (
    behavior: TwinBehaviorDef & { alarmId?: string | undefined; tag?: string | undefined },
  ): boolean | undefined => {
    if (behavior.alarmId !== undefined) return input.alarmActive.has(behavior.alarmId);
    if (behavior.tag !== undefined) {
      const value = input.tagValues.get(behavior.tag);
      if (value === undefined) {
        isolate(behavior, `tag '${behavior.tag}' chưa có giá trị`);
        return undefined;
      }
      if (typeof value !== 'boolean') {
        isolate(behavior, `tag '${behavior.tag}' cần Bool`);
        return undefined;
      }
      return value;
    }
    isolate(behavior, `thiếu alarmId/tag nguồn ${behavior.kind}`);
    return undefined;
  };
  for (const behavior of behaviors) {
    switch (behavior.kind) {
      case 'rotate': {
        const phase = behavior.phaseDeg ?? 0;
        const effective = twinRotateEffectiveSpeed(behavior, input.tagValues);
        if (effective.problem !== undefined || effective.speedDegPerSec === undefined) {
          isolate(behavior, effective.problem ?? 'tốc độ hiệu dụng rotate không hợp lệ');
          continue;
        }
        if (behavior.tag === undefined && behavior.enableTag === undefined) {
          const accumulated = phase + (effective.speedDegPerSec * simTimeMs) / 1000;
          if (!Number.isFinite(accumulated) || Math.abs(accumulated) > MAX_ACCUMULATED) {
            isolate(behavior, 'tổng góc quay vượt trần tích lũy');
            continue;
          }
          const angle = normalizeTwinAngleDeg(accumulated);
          const entry = target(behavior.node);
          entry.rotationDeg = { ...entry.rotationDeg, [behavior.axis]: angle };
          results.push({
            behaviorId: behavior.id, node: behavior.node, kind: behavior.kind,
            value: angle, accumulatedDeg: accumulated === 0 ? 0 : accumulated,
          });
          break;
        }
        const history = input.rotateHistory?.get(behavior.id);
        if (history === undefined || history.length === 0) {
          const angle = normalizeTwinAngleDeg(phase);
          const entry = target(behavior.node);
          entry.rotationDeg = { ...entry.rotationDeg, [behavior.axis]: angle };
          results.push({
            behaviorId: behavior.id, node: behavior.node, kind: behavior.kind,
            value: angle, accumulatedDeg: phase,
            note: 'TWN-W005 chưa có lịch sử tốc độ — góc = phase',
          });
          break;
        }
        const integrated = integrateTwinRotate(history, simTimeMs, phase);
        if (integrated.problem !== undefined) {
          isolate(behavior, integrated.problem);
          continue;
        }
        const notes: string[] = [];
        if (integrated.gapBeforeFirst) notes.push('TWN-W005 khoảng trước mẫu đầu tốc độ 0');
        if (integrated.invalidSegments > 0 || integrated.invalidSamples > 0) {
          notes.push(`TWN-W004 ${String(integrated.invalidSegments)} đoạn tốc độ hỏng tính 0`);
        }
        const entry = target(behavior.node);
        entry.rotationDeg = { ...entry.rotationDeg, [behavior.axis]: integrated.angleDeg };
        results.push({
          behaviorId: behavior.id, node: behavior.node, kind: behavior.kind,
          value: integrated.angleDeg, accumulatedDeg: integrated.accumulatedDeg,
          ...(notes.length > 0 ? { note: notes.join('; ') } : {}),
        });
        break;
      }
      case 'valve':
      case 'tankLevel':
      case 'translate': {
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
        } else if (behavior.kind === 'translate') {
          const offsetM = behavior.minOffsetM + fraction * (behavior.maxOffsetM - behavior.minOffsetM);
          if (!Number.isFinite(offsetM) || Math.abs(offsetM) > 1000) {
            isolate(behavior, 'offset translate không hữu hạn/vượt trần 1000 m');
            continue;
          }
          const entry = target(behavior.node);
          entry.positionOffsetM = {
            ...entry.positionOffsetM,
            [behavior.axis]: offsetM === 0 ? 0 : offsetM,
          };
          results.push({
            behaviorId: behavior.id, node: behavior.node, kind: behavior.kind,
            value: offsetM === 0 ? 0 : offsetM,
          });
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
        const active = boolSource(behavior);
        if (active === undefined) continue;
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
      case 'visibility': {
        const active = boolSource(behavior);
        if (active === undefined) continue;
        const visible = (behavior.visibleWhen ?? 'active') === 'active' ? active : !active;
        target(behavior.node).visible = visible;
        results.push({ behaviorId: behavior.id, node: behavior.node, kind: behavior.kind, visible });
        break;
      }
      case 'label': {
        const value = input.tagValues.get(behavior.tag);
        if (value === undefined) {
          isolate(behavior, `tag '${behavior.tag}' chưa có giá trị`);
          continue;
        }
        const formatted = formatTwinLabelValue(value);
        if (formatted === undefined) {
          isolate(behavior, `tag '${behavior.tag}' giá trị không hữu hạn — không nhãn giả`);
          continue;
        }
        const withUnit =
          behavior.unit !== undefined && behavior.unit !== '-'
            ? `${formatted} ${behavior.unit}`
            : formatted;
        const text = behavior.template.replace('{value}', withUnit).slice(0, 500);
        target(behavior.node).labelText = text;
        results.push({ behaviorId: behavior.id, node: behavior.node, kind: behavior.kind, text });
        break;
      }
      case 'hotspot': {
        const active = boolSource(behavior);
        if (active === undefined) continue;
        const entry = target(behavior.node);
        if (!active) {
          delete entry.hotspotText;
          delete entry.hotspotColor;
          results.push({
            behaviorId: behavior.id, node: behavior.node, kind: behavior.kind, visible: false,
          });
          break;
        }
        const rawText =
          typeof behavior.text === 'string' ? behavior.text : behavior.text[input.lang ?? 'vi'];
        const text = (formatTwinLabelValue(rawText) ?? '').slice(0, 500);
        entry.hotspotText = text;
        entry.hotspotColor = behavior.color ?? TWIN_ALARM_BLINK_DEFAULT_COLOR;
        results.push({
          behaviorId: behavior.id, node: behavior.node, kind: behavior.kind,
          visible: true, text,
        });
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
