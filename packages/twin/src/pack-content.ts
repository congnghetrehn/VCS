// Validator nội dung twin trong data pack — @vcs/twin (P6.6.1
// Q1/Q3 + P6.6.2 scene nhiều model/behaviors/mapping hình học).
// Host server/CLI tiêm hàm này hợp nhất với
// validatePackProcessContent vào ValidatePackOptions.validateContent
// của @vcs/packs: cài/bật/nâng cấp/tạo pack đều qua đây, GLB độc/
// vượt ngân sách hoặc twin.yaml ref thoát pack là chặn. Ngân sách
// theo pack: tổng tam giác/byte mọi GLB trong pack cũng theo trần
// cứng (một pack không lách bằng nhiều model nhỏ cộng lại quá tải).

import { createHash } from 'node:crypto';
import { twinDiag, type Diagnostic } from '@vcs/schemas';
import { estimateTwinSceneBudget, TWIN_SCENE_BUDGET_LIMITS } from './scene.js';
import { parseTwinDef, parseTwinModelRef, twinModelInstances, twinNodeInstanceId } from './def.js';
import {
  MAX_GLB_BYTES,
  MAX_GLB_TRIANGLES,
  validateGlb,
} from './glb.js';

export interface TwinPackContentFile {
  path: string;
  data: Uint8Array | string;
}

function bytesOf(file: TwinPackContentFile): Uint8Array {
  return typeof file.data === 'string'
    ? Buffer.from(file.data, 'utf8')
    : file.data;
}
function textOf(file: TwinPackContentFile): string {
  return typeof file.data === 'string'
    ? file.data
    : Buffer.from(file.data).toString('utf8');
}
/** Chuẩn hóa nhận diện thư mục miền (Windows hoa/thường + backslash). */
function normalizedPath(path: string): string {
  return path
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/{2,}/g, '/')
    .toLowerCase();
}

export function validatePackTwinContent(
  files: readonly TwinPackContentFile[],
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const byNormalized = new Map<string, TwinPackContentFile>();
  for (const file of files) byNormalized.set(normalizedPath(file.path), file);

  let totalTriangles = 0;
  let totalGlbBytes = 0;
  const glbStatsByPath = new Map<string, ReturnType<typeof validateGlb>>();
  for (const file of files) {
    if (!normalizedPath(file.path).endsWith('.glb')) continue;
    const bytes = bytesOf(file);
    totalGlbBytes += bytes.byteLength;
    const result = validateGlb(bytes, file.path);
    glbStatsByPath.set(normalizedPath(file.path), result);
    diagnostics.push(...result.diagnostics);
    totalTriangles += result.stats?.triangles ?? 0;
  }
  if (totalTriangles > MAX_GLB_TRIANGLES) {
    diagnostics.push(
      twinDiag(
        'TWN-E004',
        `pack chứa tổng ${String(totalTriangles)} tam giác GLB vượt ngân sách pack ${String(MAX_GLB_TRIANGLES)} — chia pack hoặc đơn giản hóa model`,
      ),
    );
  }
  if (totalGlbBytes > MAX_GLB_BYTES) {
    diagnostics.push(
      twinDiag(
        'TWN-E004',
        `pack chứa tổng ${String(totalGlbBytes)} byte GLB vượt ngân sách pack ${String(MAX_GLB_BYTES)} byte`,
      ),
    );
  }

  for (const file of files) {
    const normalized = normalizedPath(file.path);
    const inTwin = normalized.startsWith('twin/') && (normalized.endsWith('.yaml') || normalized.endsWith('.yml'));
    if (!inTwin) continue;
    const parsed = parseTwinDef(textOf(file), file.path);
    diagnostics.push(...parsed.diagnostics);
    if (parsed.def === undefined) continue;
    // Mọi instance: ref tương đối trong pack, GLB có mặt, pin sha256
    // (nếu khai) khớp byte trong pack — sai là chặn cài/bật/nâng cấp.
    const statsByInstance = new Map<string, ReturnType<typeof validateGlb>['stats']>();
    let allInstancesResolved = true;
    for (const inst of twinModelInstances(parsed.def)) {
      const ref = parseTwinModelRef(inst.model, 'pack', file.path);
      diagnostics.push(...ref.diagnostics);
      if (ref.modelRef?.kind !== 'packRelative') {
        allInstancesResolved = false;
        continue;
      }
      const modelFile = byNormalized.get(normalizedPath(ref.modelRef.path));
      if (modelFile === undefined) {
        allInstancesResolved = false;
        diagnostics.push(
          twinDiag(
            'TWN-E006',
            `'${file.path}' instance '${inst.id}' model '${inst.model}' không có trong pack — đóng gói GLB kèm twin.yaml hoặc sửa ref`,
            file.path,
          ),
        );
        continue;
      }
      if (inst.sha256 !== undefined) {
        const actual = createHash('sha256').update(bytesOf(modelFile)).digest('hex');
        if (actual !== inst.sha256) {
          allInstancesResolved = false;
          diagnostics.push(
            twinDiag(
              'TWN-E007',
              `'${file.path}' instance '${inst.id}' pin sha256 ${inst.sha256.slice(0, 12)}… lệch byte GLB trong pack ${actual.slice(0, 12)}… — model đã đổi, xác nhận bản mới rồi cập nhật pin`,
              file.path,
            ),
          );
          continue;
        }
      }
      const glb = glbStatsByPath.get(normalizedPath(ref.modelRef.path));
      statsByInstance.set(inst.id, glb?.stats);
      if (glb?.stats === undefined) allInstancesResolved = false;
    }
    if (!allInstancesResolved) continue;
    // Ngân sách tổng scene trong pack (instance/clone/procedural).
    const budget = estimateTwinSceneBudget(parsed.def, statsByInstance);
    for (const exceeded of budget.exceeded) {
      const label =
        TWIN_SCENE_BUDGET_LIMITS.find((l) => l.metric === exceeded.metric)?.label ??
        exceeded.metric;
      diagnostics.push(
        twinDiag(
          'TWN-E004',
          `'${file.path}' scene twin ${label} ${String(exceeded.total)} vượt trần tổng ${String(exceeded.limit)} (gồm mọi instance/clone)`,
          file.path,
        ),
      );
    }
    // modelNode phải có trong GLB của đúng instance (binding hình
    // học kiểm ngay khi cài; thiết bị/tag/behavior đích kiểm theo
    // dự án khi mở — behavior cấu trúc/xung đột đã ở parseTwinDef).
    for (const node of parsed.def.nodes) {
      if (node.modelNode === undefined) continue;
      const instanceId = twinNodeInstanceId(parsed.def, node);
      const stats = instanceId !== undefined ? statsByInstance.get(instanceId) : undefined;
      if (stats === undefined) continue;
      const names = new Set(stats.nodeNames);
      const duplicates = new Set(stats.duplicateNodeNames);
      if (!names.has(node.modelNode)) {
        diagnostics.push(
          twinDiag(
            'TWN-E005',
            `'${file.path}' node '${node.id}' modelNode '${node.modelNode}' không có trong GLB instance '${instanceId ?? ''}' của pack`,
            file.path,
          ),
        );
      } else if (duplicates.has(node.modelNode)) {
        diagnostics.push(
          twinDiag(
            'TWN-E005',
            `'${file.path}' node '${node.id}' modelNode '${node.modelNode}' trùng tên trong GLB instance '${instanceId ?? ''}' của pack — binding mơ hồ`,
            file.path,
          ),
        );
      }
    }
  }
  return diagnostics;
}
