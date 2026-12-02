// Sơ đồ NodeId OPC UA — @vcs/comms (M4 §7.1).
// Thuần (không I/O, không node-opcua): chuỗi nodeId được node-opcua kiểm tra
// lại lúc dựng address space (resolveNodeId). Ghi đè nodeId đến từ tags.yaml
// (opcua.nodeId) hoặc file comms/opcua-overrides.yaml; trùng nodeId → COM-E010.

import { diag, type Diagnostic, type MemArea } from '@vcs/schemas';

export type NodeIdScheme = 's7-1500' | 'vcs';

/** Tên thư mục area trong cây browse (cả 2 scheme, §7.1). */
export const AREA_FOLDER_NAMES: Record<MemArea, string> = {
  I: 'Inputs',
  Q: 'Outputs',
  M: 'Memory',
  DB: 'DataBlocks',
};

/** Đường dẫn browse của một tag trong cây Objects (P4.6, cho UI/CSV):
 * s7-1500 → `PLC1/Outputs/DB_Motor/RUN_CMD`; vcs → `VCS/PLC1/Outputs/START_PB`. */
export function opcuaBrowsePath(
  scheme: NodeIdScheme,
  controller: string,
  area: MemArea,
  tagName: string,
): string {
  const areaFolder = AREA_FOLDER_NAMES[area];
  if (scheme === 's7-1500') return `${controller}/${areaFolder}/${splitTagSegments(tagName).join('/')}`;
  return `VCS/${controller}/${areaFolder}/${tagName}`;
}

/** Tách tên tag thành các đoạn theo '.' (DB_Motor.M01.Start → 3 đoạn). */
export function splitTagSegments(tagName: string): string[] {
  return tagName.split('.');
}

function escapeSegment(seg: string): string {
  return seg.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** s7-1500: `ns=<n>;s="seg1"."seg2"` — mỗi đoạn tên tag đặt trong ngoặc kép. */
export function s71500NodeId(namespaceIndex: number, tagName: string): string {
  const segs = splitTagSegments(tagName);
  return `ns=${String(namespaceIndex)};s=${segs.map((s) => `"${escapeSegment(s)}"`).join('.')}`;
}

/** vcs: `ns=<n>;s=<controller>.<tagName>` (không trích dẫn đoạn). */
export function vcsNodeId(namespaceIndex: number, controller: string, tagName: string): string {
  return `ns=${String(namespaceIndex)};s=${controller}.${tagName}`;
}

/** Node chẩn đoán mô phỏng, thư mục Objects/VCS/Simulation (M4 §7.1). */
export function simulationNodeId(namespaceIndex: number, name: string): string {
  return `ns=${String(namespaceIndex)};s=VCS.Simulation.${name}`;
}

/** Kiểm tra chuỗi nodeId ghi đè: `ns=<n>;s=<chuỗi>` hoặc `ns=<n>;i=<số>`. */
export function isValidNodeIdString(value: string): boolean {
  return /^ns=\d+;(s=.+|i=\d+)$/.test(value);
}

export interface NodeIdEntry {
  tagName: string;
  controller: string;
  /** Ghi đè từ tags.yaml opcua.nodeId hoặc file comms/opcua-overrides.yaml. */
  override?: string;
}

export interface NodeIdMapResult {
  nodeIds: Map<string, string>;
  diagnostics: Diagnostic[];
}

/**
 * Dựng map tag → nodeId cho toàn bộ tag expose. Ghi đè thắng nodeId tự sinh.
 * Trả về diagnostics (COM-E001 nodeId ghi đè/tên tag không hợp lệ, COM-E010
 * trùng nodeId); tag lỗi bị bỏ khỏi map, server từ chối khởi động khi có lỗi.
 */
export function buildNodeIdMap(
  entries: readonly NodeIdEntry[],
  opts: { scheme: NodeIdScheme; namespaceIndex: number },
): NodeIdMapResult {
  const nodeIds = new Map<string, string>();
  const diagnostics: Diagnostic[] = [];
  const seen = new Map<string, string>(); // nodeId -> tên tag đầu tiên dùng nó
  for (const e of entries) {
    let nodeId: string;
    if (e.override !== undefined) {
      if (!isValidNodeIdString(e.override)) {
        diagnostics.push(
          diag(
            'COM-E001',
            'error',
            `NodeId ghi đè của tag '${e.tagName}' không hợp lệ: '${e.override}'`,
            undefined,
            "Cần dạng ns=<n>;s=... hoặc ns=<n>;i=<số> (M4 §7.1).",
          ),
        );
        continue;
      }
      nodeId = e.override;
    } else if (opts.scheme === 's7-1500') {
      const segs = splitTagSegments(e.tagName);
      if (segs.some((s) => s.length === 0)) {
        diagnostics.push(
          diag(
            'COM-E001',
            'error',
            `Tên tag '${e.tagName}' có đoạn rỗng — không dựng được NodeId s7-1500`,
            undefined,
            'Đổi tên tag (không dùng dấu . liên tiếp hoặc ở đầu/cuối).',
          ),
        );
        continue;
      }
      nodeId = s71500NodeId(opts.namespaceIndex, e.tagName);
    } else {
      nodeId = vcsNodeId(opts.namespaceIndex, e.controller, e.tagName);
    }
    const first = seen.get(nodeId);
    if (first !== undefined) {
      diagnostics.push(
        diag(
          'COM-E010',
          'error',
          `NodeId '${nodeId}' trùng giữa tag '${first}' và '${e.tagName}'`,
          undefined,
          'Đổi nodeId ghi đè của một trong hai tag (M4 §7.1).',
        ),
      );
      continue;
    }
    seen.set(nodeId, e.tagName);
    nodeIds.set(e.tagName, nodeId);
  }
  return { nodeIds, diagnostics };
}
