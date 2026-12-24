// Binding resolution twin node ↔ thiết bị/tag/alarm/modelNode —
// @vcs/twin (P6.6.1 Q2). Catalog dự án thật tiêm từ host (server);
// lõi thuần không đọc plant/tags. Binding hỏng là TWN-E005 vào
// Problems, node không binding không decorative là TWN-W002 —
// không im lặng, không đoán đích từ tên.

import { twinDiag, type Diagnostic, type TwinDef } from '@vcs/schemas';
import { nodeIsBound, TWIN_REL_PATH } from './def.js';
import type { GlbStats } from './glb.js';

export interface TwinCatalogTag {
  name: string;
  unit?: string;
  kind: 'bool' | 'number' | 'string';
}
export interface TwinCatalogEquipment {
  id: string;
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
export function resolveTwinBindings(
  def: TwinDef,
  catalog: TwinCatalog,
  glbStats: GlbStats | undefined,
  file: string = TWIN_REL_PATH,
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const tags = new Map(catalog.tags.map((t) => [t.name, t]));
  const equipment = new Set(catalog.equipment.map((e) => e.id));
  const alarms = new Map(catalog.alarms.map((a) => [a.id, a]));
  const glbNames = glbStats === undefined ? undefined : new Set(glbStats.nodeNames);
  const duplicateNames = new Set(glbStats?.duplicateNodeNames ?? []);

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
    if (node.modelNode !== undefined && glbNames !== undefined) {
      if (!glbNames.has(node.modelNode)) {
        diagnostics.push(
          twinDiag(
            'TWN-E005',
            `node twin '${node.id}' modelNode '${node.modelNode}' không có trong GLB (tên node GLB: ${[...glbNames].slice(0, 12).join(', ') || '(không node đặt tên)'})`,
            file,
          ),
        );
      } else if (duplicateNames.has(node.modelNode)) {
        diagnostics.push(
          twinDiag(
            'TWN-E005',
            `node twin '${node.id}' modelNode '${node.modelNode}' trùng tên nhiều node trong GLB — binding mơ hồ, đổi tên node trong model hoặc tách model`,
            file,
          ),
        );
      }
    }
  }
  return diagnostics;
}
