// Process shadow read-only — lõi thuần @vcs/process (M6 §11.1,
// P6.5.3 Q2=A, docs/plans/P6.5.3.md mục 3.2). Shadow chạy engine
// process cạnh sim chính, nhận đầu vào từ tag/observable thiết bị
// (chỉ đọc), xuất probe/trend/alarm gợi ý + giá trị links[] dạng gợi
// ý. TUYỆT ĐỐI không ghi ngược thiết bị/tag/journal/DB: module này
// không có bất kỳ tham chiếu ghi nào, catalog dự án do host tiêm vào
// dạng dữ liệu thuần để validate tồn tại/đơn vị (PRC-E012/E011).
// Chưa modelApproved (PRC-W001): kết quả shadow không là bằng chứng
// FAT/training official.

import {
  processDiag,
  type Diagnostic,
  type ProcessShadowAlarmDef,
} from '@vcs/schemas';
import { BLOCK_SPECS } from './blocks.js';
import type { CompiledProcessGraph } from './graph.js';

/** Trần bước shadow bắt kịp trong một bước sim (không đuổi theo làm chậm sim). */
export const MAX_SHADOW_CATCHUP_STEPS = 10;
/** Trần công việc shadow mỗi bước sim: workPerStep × bước bắt kịp. */
export const MAX_SHADOW_WORK_PER_SIM_STEP = 50_000;

export interface ShadowCatalogTag {
  name: string;
  /** Đơn vị scaling khi biết; vắng = chưa kiểm được, không khẳng định khớp. */
  unit?: string;
  kind: 'number' | 'bool' | 'string';
}

export interface ShadowCatalogEquipment {
  id: string;
  observables: Array<{ key: string; unit?: string }>;
  roles: Array<{ name: string; unit?: string; kind?: string }>;
}

export interface ShadowCatalog {
  tags: readonly ShadowCatalogTag[];
  equipment: readonly ShadowCatalogEquipment[];
}

export type ShadowTarget =
  | { kind: 'output'; name: string }
  | { kind: 'block'; blockId: string; output: string };

/**
 * Giải target probe/alarm/trend/historian: tên output, blockId
 * (đầu ra chính `out`) hoặc `blockId.output`. Trùng tên output với
 * blockId thì output thắng (khai tường minh ở outputs[]).
 */
export function resolveShadowTarget(
  graph: CompiledProcessGraph,
  target: string,
): ShadowTarget | undefined {
  if (graph.outputs.some((o) => o.name === target)) {
    return { kind: 'output', name: target };
  }
  const dot = target.indexOf('.');
  if (dot > 0) {
    const blockId = target.slice(0, dot);
    const output = target.slice(dot + 1);
    const block = graph.byId.get(blockId);
    if (block !== undefined && BLOCK_SPECS[block.type].outputs.includes(output)) {
      return { kind: 'block', blockId, output };
    }
    return undefined;
  }
  if (graph.byId.has(target)) return { kind: 'block', blockId: target, output: 'out' };
  return undefined;
}

/** Đơn vị biết chắc của target; undefined = chưa suy được, không khẳng định. */
export function shadowTargetUnit(
  graph: CompiledProcessGraph,
  target: string,
): string | undefined {
  const resolved = resolveShadowTarget(graph, target);
  if (resolved === undefined) return undefined;
  if (resolved.kind === 'output') {
    return graph.outputs.find((o) => o.name === resolved.name)?.unit;
  }
  return graph.byId.get(resolved.blockId)?.outputUnits[resolved.output];
}

/**
 * Validate binding shadow + links theo catalog dự án thật. Chỉ kiểm
 * khi có mục `shadow` và không `enabled: false` — đồ thị cũ chỉ có
 * links[] (khai báo P6.5.2, chưa bật shadow) giữ hành vi cũ nguyên
 * vẹn, không lỗi mới lặng. Lỗi là diagnostic gom, không ném.
 */
export function validateShadowBindings(
  graph: CompiledProcessGraph,
  catalog: ShadowCatalog,
): Diagnostic[] {
  const shadow = graph.def.shadow;
  if (shadow === undefined || shadow.enabled === false) return [];
  const file = graph.file;
  const diagnostics: Diagnostic[] = [];
  const err = (code: string, message: string): void => {
    diagnostics.push(processDiag(code, message, file));
  };
  const unitCheck = (what: string, declared: string, known: string | undefined): void => {
    if (known !== undefined && known !== declared) {
      err(
        'PRC-E011',
        `${what}: đơn vị khai '${declared}' lệch đơn vị thật '${known}' (engine không đổi đơn vị lặng; sửa unit hoặc dùng scale/offset kèm đổi khai báo)`,
      );
    }
  };

  const declaredByName = new Map(graph.declaredInputs.map((i) => [i.name, i]));
  const externalNames = new Set(graph.externalInputs);
  const tagByName = new Map(catalog.tags.map((t) => [t.name, t]));
  const equipmentById = new Map(catalog.equipment.map((e) => [e.id, e]));

  const bound = new Set<string>();
  for (const binding of shadow.inputs ?? []) {
    const what = `shadow.inputs '${binding.name}'`;
    if (bound.has(binding.name)) {
      err('PRC-E012', `${what}: trùng binding cho cùng đầu vào`);
      continue;
    }
    bound.add(binding.name);
    const declared = declaredByName.get(binding.name);
    if (declared === undefined && !externalNames.has(binding.name)) {
      err(
        'PRC-E012',
        `${what}: không phải đầu vào khai (inputs[]) hay đầu vào ngoài @EQ.obs của đồ thị (có: ${[...declaredByName.keys(), ...externalNames].join(', ') || 'không đầu vào nào'})`,
      );
      continue;
    }
    if (declared !== undefined) unitCheck(what, binding.unit, declared.unit);
    if (
      (binding.scale !== undefined && !Number.isFinite(binding.scale)) ||
      (binding.offset !== undefined && !Number.isFinite(binding.offset))
    ) {
      err('PRC-E012', `${what}: scale/offset phải hữu hạn`);
    }
    if (binding.source.kind === 'tag') {
      const tag = tagByName.get(binding.source.tag);
      if (tag === undefined) {
        err('PRC-E012', `${what}: tag nguồn '${binding.source.tag}' không tồn tại trong dự án`);
      } else if (tag.kind === 'string') {
        err(
          'PRC-E012',
          `${what}: tag nguồn '${binding.source.tag}' kiểu String không cấp được đầu vào số shadow`,
        );
      } else {
        unitCheck(`${what} ← tag '${binding.source.tag}'`, binding.unit, tag.unit);
      }
    } else {
      const source = binding.source;
      const equipment = equipmentById.get(source.equipment);
      if (equipment === undefined) {
        err(
          'PRC-E012',
          `${what}: thiết bị nguồn '${source.equipment}' không tồn tại trong plant`,
        );
      } else {
        const observable = equipment.observables.find(
          (o) => o.key === source.observable,
        );
        if (observable === undefined) {
          err(
            'PRC-E012',
            `${what}: thiết bị '${source.equipment}' không có observable '${source.observable}' (có: ${equipment.observables.map((o) => o.key).join(', ') || 'không observable'})`,
          );
        } else {
          unitCheck(
            `${what} ← @${source.equipment}.${source.observable}`,
            binding.unit,
            observable.unit,
          );
        }
      }
    }
  }
  // Đầu vào cần giá trị mà thiếu binding + không default: shadow
  // không chạy, không mặc định 0 lặng.
  for (const input of graph.declaredInputs) {
    if (input.default === undefined && !bound.has(input.name)) {
      err(
        'PRC-E012',
        `shadow thiếu binding cho đầu vào khai '${input.name}' (không có default; thêm shadow.inputs hoặc default)`,
      );
    }
  }
  for (const name of graph.externalInputs) {
    if (!bound.has(name)) {
      err(
        'PRC-E012',
        `shadow thiếu binding cho đầu vào ngoài '@${name}' (thêm shadow.inputs name '${name}')`,
      );
    }
  }

  const alarmIds = new Set<string>();
  for (const alarm of shadow.alarms ?? []) {
    if (alarmIds.has(alarm.id)) {
      err('PRC-E012', `shadow.alarms trùng id '${alarm.id}'`);
      continue;
    }
    alarmIds.add(alarm.id);
    if (resolveShadowTarget(graph, alarm.target) === undefined) {
      err(
        'PRC-E012',
        `shadow.alarms '${alarm.id}': target '${alarm.target}' không phải output/blockId/blockId.output tồn tại`,
      );
    }
    if (!Number.isFinite(alarm.threshold)) {
      err('PRC-E012', `shadow.alarms '${alarm.id}': threshold phải hữu hạn`);
    }
  }

  const trendProbe = shadow.trend?.probe ?? [];
  const seenProbe = new Set<string>();
  for (const target of trendProbe) {
    if (seenProbe.has(target)) {
      err('PRC-E012', `shadow.trend.probe trùng '${target}'`);
      continue;
    }
    seenProbe.add(target);
    if (resolveShadowTarget(graph, target) === undefined) {
      err(
        'PRC-E012',
        `shadow.trend.probe '${target}' không phải output/blockId/blockId.output tồn tại`,
      );
    }
  }

  // Links: đích EQ.role phải tồn tại + đơn vị role khớp output.
  // Giá trị chỉ xuất dạng gợi ý — validate ở đây không tạo đường ghi.
  const linkTargets = new Set<string>();
  for (const link of graph.links) {
    if (linkTargets.has(link.to)) {
      err('PRC-E012', `links trùng đích '${link.to}' (gợi ý mơ hồ từ hai output)`);
      continue;
    }
    linkTargets.add(link.to);
    const dot = link.to.indexOf('.');
    const equipmentId = link.to.slice(0, dot);
    const roleName = link.to.slice(dot + 1);
    const equipment = equipmentById.get(equipmentId);
    if (equipment === undefined) {
      err(
        'PRC-E012',
        `link '${link.from}' → '${link.to}': thiết bị '${equipmentId}' không tồn tại trong plant`,
      );
      continue;
    }
    const role = equipment.roles.find((r) => r.name === roleName);
    if (role === undefined) {
      err(
        'PRC-E012',
        `link '${link.from}' → '${link.to}': thiết bị '${equipmentId}' không có role '${roleName}' (có: ${equipment.roles.map((r) => r.name).join(', ') || 'không role'})`,
      );
      continue;
    }
    const outputUnit = graph.outputs.find((o) => o.name === link.from)?.unit;
    if (role.unit !== undefined && outputUnit !== undefined && role.unit !== outputUnit) {
      err(
        'PRC-E011',
        `link '${link.from}' (${outputUnit}) → '${link.to}' đơn vị role '${role.unit}' lệch (link chỉ gợi ý, không đổi đơn vị lặng; sửa output unit hoặc scale kèm khai báo đúng)`,
      );
    }
  }

  return diagnostics;
}

export interface ShadowAlarmState {
  active: boolean;
  sinceMs?: number;
}

/**
 * Alarm gợi ý ngưỡng + hysteresis (thuần): gt bật khi value >
 * threshold, tắt khi value <= threshold - hysteresis; gte/lt/lte đối
 * xứng. NaN giữ trạng thái cũ (shadow cô lập ở tầng trên, alarm
 * không tự bật/tắt lặng vì giá trị hỏng).
 */
export function evaluateShadowAlarm(
  def: ProcessShadowAlarmDef,
  value: number,
  prev: ShadowAlarmState,
  tMs: number,
): ShadowAlarmState {
  if (!Number.isFinite(value)) return prev;
  const hyst = def.hysteresis ?? 0;
  let active = prev.active;
  switch (def.op) {
    case 'gt':
      if (!active && value > def.threshold) active = true;
      else if (active && value <= def.threshold - hyst) active = false;
      break;
    case 'gte':
      if (!active && value >= def.threshold) active = true;
      else if (active && value < def.threshold - hyst) active = false;
      break;
    case 'lt':
      if (!active && value < def.threshold) active = true;
      else if (active && value >= def.threshold + hyst) active = false;
      break;
    case 'lte':
      if (!active && value <= def.threshold) active = true;
      else if (active && value > def.threshold + hyst) active = false;
      break;
  }
  if (active && !prev.active) return { active: true, sinceMs: tMs };
  if (active) return { active: true, ...(prev.sinceMs !== undefined ? { sinceMs: prev.sinceMs } : {}) };
  return { active: false };
}
