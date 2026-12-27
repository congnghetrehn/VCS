// Binding resolution twin node ↔ thiết bị/tag/alarm/modelNode +
// behavior đích + ngân sách tổng — @vcs/twin (P6.6.1 Q2 + P6.6.2
// Q1–Q3). Catalog dự án thật tiêm từ host (server); lõi thuần không
// đọc plant/tags. Binding hỏng TWN-E005, behavior đích/loại/đơn vị
// hỏng TWN-E008, ngân sách tổng vượt TWN-E004 vào Problems, node
// không binding không decorative là TWN-W002 — không im lặng,
// không đoán đích từ tên.

import { twinDiag, type Diagnostic, type TwinDef } from '@vcs/schemas';
import { nodeIsBound, twinModelInstances, twinNodeInstanceId, TWIN_REL_PATH } from './def.js';
import type { GlbStats } from './glb.js';
import { estimateTwinSceneBudget, TWIN_SCENE_BUDGET_LIMITS } from './scene.js';

export interface TwinCatalogTag {
  name: string;
  unit?: string;
  kind: 'bool' | 'number' | 'string';
}
export interface TwinCatalogEquipment {
  id: string;
  /** Model thiết bị plant (vd motor_dol/conveyor_simple/motor_vfd) — gợi ý behavior P6.6.4. */
  model?: string;
  /** Role model -> tag đã gán (signals plant), vd runFb/speedFb. */
  roles?: Readonly<Record<string, string>>;
}
export interface TwinCatalogAlarm {
  id: string;
  equipment?: string;
}
export interface TwinCatalog {
  tags: readonly TwinCatalogTag[];
  equipment: readonly TwinCatalogEquipment[];
  alarms: readonly TwinCatalogAlarm[];
}

/**
 * Kiểm binding mọi node theo catalog + tên node GLB (nếu đã
 * validate model). Trả diagnostics; node internal vẫn kiểm (lỗi
 * của engineer phải lộ ở Problems vai đủ quyền, lọc khi phục vụ
 * vai thấp ở filterTwinDiagnosticsForRole).
 */
export type TwinStatsByInstance = ReadonlyMap<string, GlbStats | undefined>;

/** Chuẩn hóa stats: Map theo instance, hoặc một GlbStats legacy cho mọi instance. */
export function twinStatsMap(
  def: TwinDef,
  stats: GlbStats | TwinStatsByInstance | undefined,
): Map<string, GlbStats | undefined> {
  if (stats !== undefined && typeof (stats as TwinStatsByInstance).get === 'function') {
    return new Map(stats as TwinStatsByInstance);
  }
  const map = new Map<string, GlbStats | undefined>();
  for (const inst of twinModelInstances(def)) map.set(inst.id, stats as GlbStats | undefined);
  return map;
}

export function resolveTwinBindings(
  def: TwinDef,
  catalog: TwinCatalog,
  glbStats: GlbStats | TwinStatsByInstance | undefined,
  file: string = TWIN_REL_PATH,
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const tags = new Map(catalog.tags.map((t) => [t.name, t]));
  const equipment = new Set(catalog.equipment.map((e) => e.id));
  const alarms = new Map(catalog.alarms.map((a) => [a.id, a]));
  const statsByInstance = twinStatsMap(def, glbStats);

  for (const node of def.nodes) {
    if (!nodeIsBound(node) && node.decorative !== true) {
      diagnostics.push(
        twinDiag(
          'TWN-W002',
          `node twin '${node.id}' không có binding equipment/tag/alarmId — gán binding hoặc khai decorative: true nếu chỉ trang trí`,
          file,
        ),
      );
    }
    if (node.equipment !== undefined && !equipment.has(node.equipment)) {
      diagnostics.push(
        twinDiag(
          'TWN-E005',
          `node twin '${node.id}' binding equipment '${node.equipment}' không tồn tại trong plant dự án`,
          file,
        ),
      );
    }
    if (node.tag !== undefined) {
      const tag = tags.get(node.tag);
      if (tag === undefined) {
        diagnostics.push(
          twinDiag(
            'TWN-E005',
            `node twin '${node.id}' binding tag '${node.tag}' không tồn tại trong catalog tag dự án`,
            file,
          ),
        );
      } else {
        if (
          node.unit !== undefined &&
          tag.unit !== undefined &&
          node.unit !== tag.unit
        ) {
          diagnostics.push(
            twinDiag(
              'TWN-E005',
              `node twin '${node.id}' khai unit '${node.unit}' lệch unit catalog '${tag.unit}' của tag '${node.tag}' — twin không đổi đơn vị lặng`,
              file,
            ),
          );
        }
        if (node.stateRule !== undefined && tag.kind !== 'number') {
          diagnostics.push(
            twinDiag(
              'TWN-E005',
              `node twin '${node.id}' stateRule trên tag '${node.tag}' kiểu ${tag.kind} — stateRule chỉ cho tag số`,
              file,
            ),
          );
        }
      }
    } else {
      if (node.stateRule !== undefined) {
        diagnostics.push(
          twinDiag(
            'TWN-E005',
            `node twin '${node.id}' khai stateRule nhưng không binding tag`,
            file,
          ),
        );
      }
      if (node.unit !== undefined) {
        diagnostics.push(
          twinDiag(
            'TWN-E005',
            `node twin '${node.id}' khai unit '${node.unit}' nhưng không binding tag`,
            file,
          ),
        );
      }
    }
    if (node.alarmId !== undefined) {
      const alarm = alarms.get(node.alarmId);
      if (alarm === undefined) {
        diagnostics.push(
          twinDiag(
            'TWN-E005',
            `node twin '${node.id}' binding alarmId '${node.alarmId}' không tồn tại trong alarms dự án`,
            file,
          ),
        );
      } else if (
        node.equipment !== undefined &&
        alarm.equipment !== undefined &&
        alarm.equipment !== node.equipment
      ) {
        diagnostics.push(
          twinDiag(
            'TWN-E005',
            `node twin '${node.id}' equipment '${node.equipment}' lệch equipment '${alarm.equipment}' của alarm '${node.alarmId}'`,
            file,
          ),
        );
      }
    }
    if (node.modelNode !== undefined) {
      const instanceId = twinNodeInstanceId(def, node);
      const stats = instanceId !== undefined ? statsByInstance.get(instanceId) : undefined;
      if (stats !== undefined) {
        const glbNames = new Set(stats.nodeNames);
        const duplicateNames = new Set(stats.duplicateNodeNames);
        if (!glbNames.has(node.modelNode)) {
          // Không liệt kê tên node GLB trong message: danh sách có thể
          // chứa tên thiết bị internal, diagnostics phục vụ mọi vai.
          diagnostics.push(
            twinDiag(
              'TWN-E005',
              `node twin '${node.id}' modelNode '${node.modelNode}' không có trong scene mặc định của GLB instance '${instanceId ?? ''}' — kiểm tên node trong model (binding theo tên chính xác)`,
              file,
            ),
          );
        } else if (duplicateNames.has(node.modelNode)) {
          diagnostics.push(
            twinDiag(
              'TWN-E005',
              `node twin '${node.id}' modelNode '${node.modelNode}' trùng tên nhiều node trong GLB instance '${instanceId ?? ''}' — binding mơ hồ, đổi tên node trong model hoặc tách model`,
              file,
            ),
          );
        }
      }
    }
  }
  // Behavior đích/loại/đơn vị theo catalog thật (TWN-E008): tag số
  // cho rotate/valve/tankLevel, Bool cho alarmBlink, alarm tồn tại.
  for (const behavior of def.behaviors ?? []) {
    const checkTag = (
      tagName: string,
      kind: 'bool' | 'number',
      unit: string | undefined,
    ): void => {
      const tag = tags.get(tagName);
      if (tag === undefined) {
        diagnostics.push(
          twinDiag(
            'TWN-E008',
            `behavior '${behavior.id}' trên node '${behavior.node}' tag '${tagName}' không tồn tại trong catalog tag dự án`,
            file,
          ),
        );
        return;
      }
      if (tag.kind !== kind) {
        diagnostics.push(
          twinDiag(
            'TWN-E008',
            `behavior '${behavior.id}' trên node '${behavior.node}' tag '${tagName}' kiểu ${tag.kind}, behavior ${behavior.kind} cần tag ${kind === 'number' ? 'số' : 'Bool'}`,
            file,
          ),
        );
      }
      if (unit !== undefined && tag.unit !== undefined && unit !== tag.unit) {
        diagnostics.push(
          twinDiag(
            'TWN-E008',
            `behavior '${behavior.id}' trên node '${behavior.node}' khai unit '${unit}' lệch unit catalog '${tag.unit}' của tag '${tagName}' — twin không đổi đơn vị lặng`,
            file,
          ),
        );
      }
    };
    if (behavior.kind === 'rotate') {
      if (behavior.tag !== undefined) checkTag(behavior.tag, 'number', behavior.unit);
      if (behavior.enableTag !== undefined) {
        checkTag(behavior.enableTag, 'bool', undefined);
      }
    }
    if (
      behavior.kind === 'valve' ||
      behavior.kind === 'tankLevel' ||
      behavior.kind === 'translate'
    ) {
      checkTag(behavior.tag, 'number', behavior.unit);
    }
    if (behavior.kind === 'label') {
      // Label nhận mọi loại tag; chỉ kiểm tồn tại + đơn vị khai khớp.
      const tag = tags.get(behavior.tag);
      if (tag === undefined) {
        diagnostics.push(
          twinDiag(
            'TWN-E008',
            `behavior '${behavior.id}' trên node '${behavior.node}' tag '${behavior.tag}' không tồn tại trong catalog tag dự án`,
            file,
          ),
        );
      } else if (
        behavior.unit !== undefined &&
        tag.unit !== undefined &&
        behavior.unit !== tag.unit
      ) {
        diagnostics.push(
          twinDiag(
            'TWN-E008',
            `behavior '${behavior.id}' trên node '${behavior.node}' khai unit '${behavior.unit}' lệch unit catalog '${tag.unit}' của tag '${behavior.tag}' — twin không đổi đơn vị lặng`,
            file,
          ),
        );
      }
    }
    if (
      behavior.kind === 'alarmBlink' ||
      behavior.kind === 'visibility' ||
      behavior.kind === 'hotspot'
    ) {
      if (behavior.tag !== undefined) checkTag(behavior.tag, 'bool', undefined);
      if (behavior.alarmId !== undefined && !alarms.has(behavior.alarmId)) {
        diagnostics.push(
          twinDiag(
            'TWN-E008',
            `behavior '${behavior.id}' trên node '${behavior.node}' alarmId '${behavior.alarmId}' không tồn tại trong alarms dự án`,
            file,
          ),
        );
      }
    }
  }
  // Ngân sách TỔNG toàn scene (instance + clone + procedural) khi
  // mọi instance đã có stats; instance thiếu stats đã có diagnostic
  // model ở nơi giải, không cộng số bịa.
  const instances = twinModelInstances(def);
  if (instances.every((inst) => statsByInstance.get(inst.id) !== undefined)) {
    const budget = estimateTwinSceneBudget(def, statsByInstance);
    for (const exceeded of budget.exceeded) {
      const label =
        TWIN_SCENE_BUDGET_LIMITS.find((l) => l.metric === exceeded.metric)?.label ??
        exceeded.metric;
      diagnostics.push(
        twinDiag(
          'TWN-E004',
          `scene twin ${label} ${String(exceeded.total)} vượt trần tổng ${String(exceeded.limit)} (gồm mọi instance/clone node lặp) — giảm số instance/node lặp, decimate model hoặc chia scene`,
          file,
        ),
      );
    }
  }
  return diagnostics;
}

/**
 * Tam giác vẽ tổng toàn scene (tương thích P6.6.1): scene mọi
 * instance + clone node lặp subtree + hộp procedural, bão hòa.
 */
export function estimateTwinDrawnTriangles(
  def: TwinDef,
  glbStats: GlbStats | TwinStatsByInstance,
): number {
  return estimateTwinSceneBudget(def, twinStatsMap(def, glbStats)).drawnTriangles;
}
