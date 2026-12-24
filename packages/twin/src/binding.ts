// Binding resolution twin node ↔ thiết bị/tag/alarm/modelNode —
// @vcs/twin (P6.6.1 Q2). Catalog dự án thật tiêm từ host (server);
// lõi thuần không đọc plant/tags. Binding hỏng là TWN-E005 vào
// Problems, node không binding không decorative là TWN-W002 —
// không im lặng, không đoán đích từ tên.

import { twinDiag, type Diagnostic, type TwinDef } from '@vcs/schemas';
import { nodeIsBound, TWIN_REL_PATH } from './def.js';
import { MAX_GLB_TRIANGLES, type GlbStats } from './glb.js';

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
        // Không liệt kê tên node GLB trong message: danh sách có thể
        // chứa tên thiết bị internal, diagnostics phục vụ mọi vai.
        diagnostics.push(
          twinDiag(
            'TWN-E005',
            `node twin '${node.id}' modelNode '${node.modelNode}' không có trong scene mặc định của GLB — kiểm tên node trong model (binding theo tên chính xác)`,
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
  if (glbStats !== undefined) {
    const drawn = estimateTwinDrawnTriangles(def, glbStats);
    if (drawn > MAX_GLB_TRIANGLES) {
      diagnostics.push(
        twinDiag(
          'TWN-E004',
          `twin vẽ ước lượng ${String(drawn)} tam giác (scene GLB ${String(glbStats.drawnTriangles ?? glbStats.triangles)} + node twin lặp clone/instance subtree) vượt trần ${String(MAX_GLB_TRIANGLES)} — giảm số node lặp cùng modelNode lớn hoặc decimate model`,
          file,
        ),
      );
    }
  }
  return diagnostics;
}

/**
 * Ước lượng tam giác vẽ thật của twin: scene GLB mặc định (đã nhân
 * bản node lặp trong GLB) + mỗi node twin lặp cùng modelNode thêm
 * một bản subtree (clone hoặc instance đều vẽ thêm; bản gốc trong
 * scene đã đếm) + hộp procedural 12 tam giác/node không modelNode.
 * Node đơn modelNode không cộng (đã nằm trong scene).
 */
export function estimateTwinDrawnTriangles(def: TwinDef, glbStats: GlbStats): number {
  let drawn = glbStats.drawnTriangles ?? glbStats.triangles;
  const groups = new Map<string, number>();
  for (const node of def.nodes) {
    if (node.modelNode === undefined) {
      drawn += 12;
    } else {
      groups.set(node.modelNode, (groups.get(node.modelNode) ?? 0) + 1);
    }
  }
  for (const [modelNode, count] of groups) {
    if (count >= 2) drawn += (count - 1) * (glbStats.nodeTriangles?.[modelNode] ?? 0);
  }
  return drawn;
}
