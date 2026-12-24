// Validator nội dung twin trong data pack — @vcs/twin (P6.6.1
// Q1/Q3). Host server/CLI tiêm hàm này hợp nhất với
// validatePackProcessContent vào ValidatePackOptions.validateContent
// của @vcs/packs: cài/bật/nâng cấp/tạo pack đều qua đây, GLB độc/
// vượt ngân sách hoặc twin.yaml ref thoát pack là chặn. Ngân sách
// theo pack: tổng tam giác/byte mọi GLB trong pack cũng theo trần
// cứng (một pack không lách bằng nhiều model nhỏ cộng lại quá tải).

import { twinDiag, type Diagnostic } from '@vcs/schemas';
import { estimateTwinDrawnTriangles } from './binding.js';
import { parseTwinDef, parseTwinModelRef } from './def.js';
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
    const ref = parseTwinModelRef(parsed.def.scene.model, 'pack', file.path);
    diagnostics.push(...ref.diagnostics);
    if (ref.modelRef?.kind !== 'packRelative') continue;
    const modelFile = byNormalized.get(normalizedPath(ref.modelRef.path));
    if (modelFile === undefined) {
      diagnostics.push(
        twinDiag(
          'TWN-E006',
          `'${file.path}' model '${parsed.def.scene.model}' không có trong pack — đóng gói GLB kèm twin.yaml hoặc sửa ref`,
          file.path,
        ),
      );
      continue;
    }
    // modelNode phải có trong GLB của pack (binding hình học kiểm
    // ngay khi cài; binding thiết bị/tag kiểm theo dự án khi mở).
    const glb = glbStatsByPath.get(normalizedPath(ref.modelRef.path));
    const names = new Set(glb?.stats?.nodeNames ?? []);
    const duplicates = new Set(glb?.stats?.duplicateNodeNames ?? []);
    if (glb?.stats !== undefined) {
      const drawn = estimateTwinDrawnTriangles(parsed.def, glb.stats);
      if (drawn > MAX_GLB_TRIANGLES) {
        diagnostics.push(
          twinDiag(
            'TWN-E004',
            `'${file.path}' twin vẽ ước lượng ${String(drawn)} tam giác (node lặp clone/instance subtree) vượt trần ${String(MAX_GLB_TRIANGLES)}`,
            file.path,
          ),
        );
      }
      for (const node of parsed.def.nodes) {
        if (node.modelNode === undefined) continue;
        if (!names.has(node.modelNode)) {
          diagnostics.push(
            twinDiag(
              'TWN-E005',
              `'${file.path}' node '${node.id}' modelNode '${node.modelNode}' không có trong GLB '${ref.modelRef.path}' của pack`,
              file.path,
            ),
          );
        } else if (duplicates.has(node.modelNode)) {
          diagnostics.push(
            twinDiag(
              'TWN-E005',
              `'${file.path}' node '${node.id}' modelNode '${node.modelNode}' trùng tên trong GLB của pack — binding mơ hồ`,
              file.path,
            ),
          );
        }
      }
    }
  }
  return diagnostics;
}
