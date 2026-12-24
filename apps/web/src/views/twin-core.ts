// Logic hiển thị twin thuần phía web — @vcs/web (P6.6.1 Q2/Q3).
// Web không import @vcs/twin (depcheck web-deps: schemas/expr/hmi)
// nên suy trạng thái/chất lượng ở đây là bản mirror nhỏ của
// packages/twin/src/state.ts — cùng bảng tính tay, test hai phía
// khóa cùng kỳ vọng (docs/plans/P6.6.1.md mục 3.2). Đổi ngữ nghĩa
// trạng thái phải sửa cả lõi + file này + test.
import type {
  TagValue,
  TwinNodeState,
  TwinResolvedNodeDto,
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
    color: node.colors[state] ?? '#5b7fa6',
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
