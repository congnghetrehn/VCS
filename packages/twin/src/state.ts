// Trạng thái node + instancing plan + chất lượng tự động +
// fallback thuần — @vcs/twin (P6.6.1 Q2/Q3). Web renderer dùng
// đúng các hàm này (qua DTO + bản sao logic hiển thị tối thiểu ở
// twin-core nếu cần) để màu node tính tay kiểm được bằng unit test,
// không phụ thuộc GPU.

import type {
  TagValue,
  TwinNodeDef,
  TwinNodeState,
  TwinResolvedNodeDto,
} from '@vcs/schemas';
import { nodeIsBound } from './def.js';

export interface TwinNodeLiveInput {
  tagValue?: TagValue;
  /** Alarm của node/equipment đang active (unack hoặc ack). */
  alarmActive?: boolean;
  /** Alarm cleared-unack: cảnh báo vàng, chưa fault. */
  alarmClearedUnack?: boolean;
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

/**
 * Suy trạng thái hiển thị (docs/plans/P6.6.1.md mục 3.2): alarm
 * active -> fault; cleared-unack -> warn; tag Bool -> run/stop;
 * tag số + stateRule -> run/stop; tag số không rule/có giá trị
 * chuỗi -> unknown; không binding -> unbound; binding mà chưa có
 * giá trị -> unknown (không đoán stop).
 */
export function deriveTwinNodeState(
  node: TwinNodeDef | TwinResolvedNodeDto,
  live: TwinNodeLiveInput,
): TwinNodeState {
  if (live.alarmActive === true) return 'fault';
  if (live.alarmClearedUnack === true) return 'warn';
  const bound =
    'bound' in node ? node.bound : nodeIsBound(node);
  if (!bound) return 'unbound';
  const value = live.tagValue;
  if (value === undefined) return 'unknown';
  if (typeof value === 'boolean') return value ? 'run' : 'stop';
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (node.stateRule !== undefined) {
      return ruleMatches(node.stateRule.op, value, node.stateRule.value)
        ? 'run'
        : 'stop';
    }
    return 'unknown';
  }
  return 'unknown';
}

export interface InstancingGroup {
  /** Khóa geometry dùng chung: modelNode hoặc 'procedural-box'. */
  key: string;
  nodeIds: string[];
  /** true khi >=2 node lặp cùng geometry -> một InstancedMesh. */
  instanced: boolean;
}

/**
 * Kế hoạch instancing: node lặp cùng modelNode (thiết bị lặp) hoặc
 * node procedural không modelNode gộp nhóm; nhóm >=2 render bằng
 * InstancedMesh (màu theo instance), nhóm đơn clone material.
 * Thứ tự nhóm/node tất định theo thứ tự khai twin.yaml.
 */
export function planTwinInstancing(
  nodes: ReadonlyArray<{ id: string; modelNode?: string }>,
): InstancingGroup[] {
  const groups = new Map<string, string[]>();
  for (const node of nodes) {
    const key = node.modelNode ?? 'procedural-box';
    const list = groups.get(key);
    if (list === undefined) groups.set(key, [node.id]);
    else list.push(node.id);
  }
  return [...groups.entries()].map(([key, nodeIds]) => ({
    key,
    nodeIds,
    instanced: nodeIds.length >= 2,
  }));
}

/**
 * Ước lượng draw call: primitive GLB nền (model tĩnh) + mỗi nhóm
 * instancing 1 draw call thay N node; node đơn đã nằm trong model
 * nền nếu có modelNode, node procedural đơn +1. Chỉ là ước lượng
 * ngân sách (spec <=500), renderer thật đo ở e2e/HUD.
 */
export function estimateTwinDrawCalls(
  glbPrimitives: number,
  nodes: ReadonlyArray<{ id: string; modelNode?: string }>,
): number {
  const plan = planTwinInstancing(nodes);
  let extra = 0;
  for (const group of plan) {
    if (group.key === 'procedural-box') extra += 1;
    else if (group.instanced) extra += group.nodeIds.length - 1;
  }
  return glbPrimitives + extra;
}

export type TwinQuality = 'high' | 'medium' | 'low';

export interface TwinQualitySettings {
  pixelRatioCap: number;
  shadows: boolean;
  antialiasHint: boolean;
}

export const TWIN_QUALITY_SETTINGS: Record<TwinQuality, TwinQualitySettings> = {
  high: { pixelRatioCap: 2, shadows: true, antialiasHint: true },
  medium: { pixelRatioCap: 1.25, shadows: false, antialiasHint: true },
  low: { pixelRatioCap: 1, shadows: false, antialiasHint: false },
};

/**
 * Chất lượng tự động theo FPS đo: trung bình mẫu gần nhất <20 ->
 * xuống một bậc; >50 và đang dưới high -> lên một bậc (hysteresis
 * 20..50 giữ nguyên chống dao động). Mẫu rỗng/không hữu hạn giữ
 * nguyên — không đoán máy yếu/mạnh khi chưa đo.
 */
export function nextTwinQuality(
  current: TwinQuality,
  fpsSamples: readonly number[],
): TwinQuality {
  const valid = fpsSamples.filter((f) => Number.isFinite(f) && f > 0);
  if (valid.length === 0) return current;
  const avg = valid.reduce((sum, f) => sum + f, 0) / valid.length;
  if (avg < 20) {
    return current === 'high' ? 'medium' : 'low';
  }
  if (avg > 50) {
    return current === 'low' ? 'medium' : 'high';
  }
  return current;
}

export interface TwinFallbackDecision {
  fallback: boolean;
  reason?: 'no-webgl' | 'context-lost' | 'model-error';
}

/** Fallback 2D/list khi không WebGL/context lost/model lỗi render. */
export function twinFallbackDecision(input: {
  webglAvailable: boolean;
  contextLost?: boolean;
  modelError?: boolean;
}): TwinFallbackDecision {
  if (!input.webglAvailable) return { fallback: true, reason: 'no-webgl' };
  if (input.contextLost === true) return { fallback: true, reason: 'context-lost' };
  if (input.modelError === true) return { fallback: true, reason: 'model-error' };
  return { fallback: false };
}
