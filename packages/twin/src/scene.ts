// Ngân sách TỔNG toàn scene nhiều model — @vcs/twin (P6.6.2 Q2).
// Trần một GLB P6.6.1 áp lên tổng mọi instance + clone node twin +
// node procedural, đếm bảo thủ theo lần vẽ/cấp phát: mỗi instance
// của cùng model đếm đủ drawn/primitive/vertex/texture/accessor
// byte; node lặp cùng (instance, modelNode) từ bản thứ hai cộng
// subtree. Cộng/nhân bão hòa tại MAX_SAFE_INTEGER — 1.000 instance
// hay stats khai khổng lồ không tràn thành Infinity/âm để lách trần.

import type { TwinDef } from '@vcs/schemas';
import { twinModelInstances } from './def.js';
import {
  MAX_GLB_BYTES,
  MAX_GLB_DRAWN_VERTICES,
  MAX_GLB_PRIMITIVES,
  MAX_GLB_TEXTURES,
  MAX_GLB_TRIANGLES,
  MAX_TEXTURE_PIXELS_TOTAL,
  type GlbStats,
} from './glb.js';

export const MAX_TWIN_MODEL_INSTANCES = 256;
export const MAX_TWIN_BEHAVIORS = 500;
export const MAX_TWIN_ACCESSOR_BYTES = MAX_GLB_BYTES;

const SAT = Number.MAX_SAFE_INTEGER;

export function saturatingAdd(a: number, b: number): number {
  const x = Number.isFinite(a) && a > 0 ? a : a === Infinity ? SAT : 0;
  const y = Number.isFinite(b) && b > 0 ? b : b === Infinity ? SAT : 0;
  if (x >= SAT || y >= SAT - x) return SAT;
  return x + y;
}

export function saturatingMul(a: number, b: number): number {
  const x = Number.isFinite(a) && a > 0 ? a : a === Infinity ? SAT : 0;
  const y = Number.isFinite(b) && b > 0 ? b : b === Infinity ? SAT : 0;
  if (x === 0 || y === 0) return 0;
  if (x >= SAT / y) return SAT;
  return x * y;
}

export interface TwinSceneBudget {
  instances: number;
  bytes: number;
  triangles: number;
  drawnTriangles: number;
  drawnVertices: number;
  primitives: number;
  textures: number;
  texturePixels: number;
  accessorBytes: number;
  glbNodes: number;
  meshes: number;
  materials: number;
  exceeded: Array<{ metric: string; total: number; limit: number }>;
}

export const TWIN_SCENE_BUDGET_LIMITS: ReadonlyArray<{
  metric: keyof Omit<TwinSceneBudget, 'exceeded'>;
  limit: number;
  label: string;
}> = [
  { metric: 'instances', limit: MAX_TWIN_MODEL_INSTANCES, label: 'instance model' },
  { metric: 'bytes', limit: MAX_GLB_BYTES, label: 'byte GLB tổng' },
  { metric: 'drawnTriangles', limit: MAX_GLB_TRIANGLES, label: 'tam giác vẽ tổng' },
  { metric: 'drawnVertices', limit: MAX_GLB_DRAWN_VERTICES, label: 'đỉnh vẽ points/lines tổng' },
  { metric: 'primitives', limit: MAX_GLB_PRIMITIVES, label: 'primitive tổng (draw call)' },
  { metric: 'textures', limit: MAX_GLB_TEXTURES, label: 'texture tổng' },
  { metric: 'texturePixels', limit: MAX_TEXTURE_PIXELS_TOTAL, label: 'pixel texture tổng' },
  { metric: 'accessorBytes', limit: MAX_TWIN_ACCESSOR_BYTES, label: 'accessor byte tổng' },
];

/**
 * Tổng ngân sách scene. `statsByInstance` thiếu instance nào thì
 * instance đó không đóng góp số (diagnostic model vắng/hỏng ở nơi
 * giải model) — không bịa số. `onlyInstances`/`onlyNodes` cho DTO
 * thống kê theo vai (phần vai được thấy); kiểm ngân sách khi ghi/
 * phục vụ luôn tính toàn bộ def.
 */
export function estimateTwinSceneBudget(
  def: TwinDef,
  statsByInstance: ReadonlyMap<string, GlbStats | undefined>,
  opts?: { onlyInstances?: ReadonlySet<string>; onlyNodes?: ReadonlySet<string> },
): TwinSceneBudget {
  const instances = twinModelInstances(def).filter(
    (inst) => opts?.onlyInstances === undefined || opts.onlyInstances.has(inst.id),
  );
  const budget: TwinSceneBudget = {
    instances: instances.length,
    bytes: 0,
    triangles: 0,
    drawnTriangles: 0,
    drawnVertices: 0,
    primitives: 0,
    textures: 0,
    texturePixels: 0,
    accessorBytes: 0,
    glbNodes: 0,
    meshes: 0,
    materials: 0,
    exceeded: [],
  };
  const add = (metric: keyof Omit<TwinSceneBudget, 'exceeded' | 'instances'>, value: number): void => {
    budget[metric] = saturatingAdd(budget[metric], value);
  };
  for (const inst of instances) {
    const stats = statsByInstance.get(inst.id);
    if (stats === undefined) continue;
    add('bytes', stats.bytes);
    add('triangles', stats.triangles);
    add('drawnTriangles', stats.drawnTriangles ?? stats.triangles);
    add('drawnVertices', stats.drawnVertices ?? 0);
    add('primitives', stats.drawnPrimitives ?? stats.primitives);
    add('textures', stats.textures);
    add('texturePixels', stats.texturePixels);
    add('accessorBytes', stats.accessorBytes ?? 0);
    add('glbNodes', stats.glbNodes);
    add('meshes', stats.meshes);
    add('materials', stats.materials);
  }
  // Clone node twin: nhóm theo (instance, modelNode), bản đầu đã nằm
  // trong scene instance, mỗi bản thêm cộng subtree một lần.
  const visibleInstanceIds = new Set(instances.map((i) => i.id));
  const groups = new Map<string, { instanceId: string; modelNode: string; count: number }>();
  for (const node of def.nodes) {
    if (opts?.onlyNodes !== undefined && !opts.onlyNodes.has(node.id)) continue;
    const instanceId = node.modelInstance ?? instances[0]?.id ?? 'main';
    if (node.modelNode === undefined) {
      // Hộp procedural: 12 tam giác, 1 primitive, accessor hộp ước lượng.
      add('drawnTriangles', 12);
      add('primitives', 1);
      add('accessorBytes', 360);
      continue;
    }
    if (!visibleInstanceIds.has(instanceId)) continue;
    const key = `${instanceId}\u0000${node.modelNode}`;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, { instanceId, modelNode: node.modelNode, count: 1 });
    else group.count += 1;
  }
  for (const group of groups.values()) {
    if (group.count < 2) continue;
    const extra = group.count - 1;
    const stats = statsByInstance.get(group.instanceId);
    const subtree = stats?.nodeStats?.[group.modelNode];
    add(
      'drawnTriangles',
      saturatingMul(extra, subtree?.triangles ?? stats?.nodeTriangles?.[group.modelNode] ?? 0),
    );
    add('drawnVertices', saturatingMul(extra, subtree?.drawnVertices ?? 0));
    add('primitives', saturatingMul(extra, subtree?.primitives ?? 1));
    add('accessorBytes', saturatingMul(extra, subtree?.accessorBytes ?? 0));
  }
  for (const { metric, limit } of TWIN_SCENE_BUDGET_LIMITS) {
    const total = budget[metric];
    if (total > limit) budget.exceeded.push({ metric, total, limit });
  }
  return budget;
}
