// Validator nội dung process/equipment trong data pack — @vcs/process
// (P6.5.2 Q2). Host server/CLI tiêm hàm này vào
// ValidatePackOptions.validateContent của @vcs/packs (cùng mẫu SVG
// sanitizer): cài/bật/nâng cấp pack đều qua đây, golden fail là chặn.
// Đường dẫn traversal/symlink đã bị loader pack P6.5.1 chặn trước khi
// validator thấy nội dung file.

import { processDiag, type Diagnostic } from '@vcs/schemas';
import { PROCESS_BLOCK_TYPES } from '@vcs/schemas';
import { validateEquipmentModelYaml } from './equipment.js';
import { compileProcessGraph, parseProcessGraphYaml } from './graph.js';
import { parseSafeYaml } from './yaml-safe.js';

export interface PackContentFile {
  path: string;
  data: Uint8Array | string;
}

function textOf(file: PackContentFile): string {
  return typeof file.data === 'string'
    ? file.data
    : Buffer.from(file.data).toString('utf8');
}

function isYaml(path: string): boolean {
  const lower = path.toLowerCase();
  return lower.endsWith('.yaml') || lower.endsWith('.yml');
}

/**
 * Chuẩn hóa đường dẫn để nhận diện thư mục miền: Windows không phân
 * biệt hoa/thường và chấp nhận backslash — `Equipment-Models/x.YAML`
 * hay `equipment-models\x.yaml` không được lách validator golden
 * rồi ghi đè/thay model khi cài trên Windows.
 */
function normalizedPath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/{2,}/g, '/').toLowerCase();
}

/**
 * Kiểm mọi `equipment-models/*.yaml` + `process/*.yaml` trong pack:
 * - equipmentCatalog: danh mục tra cứu (models[].id), không thực thi;
 * - equipmentModel: DSL strict + compile + golden đạt + hash khớp,
 *   thiếu golden -> PRC-E009 chặn;
 * - processBlockCatalog: id khối phải thuộc catalog 23 khối đã biết;
 * - processGraph/processGraphExample (hoặc đồ thị không kind):
 *   compile đầy đủ vòng/đơn vị/tham chiếu;
 * - kind lạ ở hai thư mục này -> PRC-E001, không đoán.
 */
export function validatePackProcessContent(
  files: readonly PackContentFile[],
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const modelIds = new Map<string, string>();
  for (const file of files) {
    const normalized = normalizedPath(file.path);
    const inEquipment = normalized.startsWith('equipment-models/') && isYaml(file.path);
    const inProcess = normalized.startsWith('process/') && isYaml(file.path);
    if (!inEquipment && !inProcess) continue;
    const text = textOf(file);
    const parsed = parseSafeYaml(text, file.path);
    if (parsed.value === undefined) {
      diagnostics.push(...parsed.diagnostics);
      continue;
    }
    const root =
      typeof parsed.value === 'object' && parsed.value !== null && !Array.isArray(parsed.value)
        ? (parsed.value as Record<string, unknown>)
        : undefined;
    if (root === undefined) {
      diagnostics.push(
        processDiag('PRC-E001', `'${file.path}': gốc YAML phải là map có kind`, file.path),
      );
      continue;
    }
    const kind = root.kind;
    if (inEquipment) {
      if (kind === 'equipmentCatalog') {
        const models = root.models;
        if (
          !Array.isArray(models) ||
          models.some(
            (m) =>
              typeof m !== 'object' ||
              m === null ||
              typeof (m as Record<string, unknown>).id !== 'string',
          )
        ) {
          diagnostics.push(
            processDiag(
              'PRC-E001',
              `'${file.path}': equipmentCatalog cần models[] mỗi mục có id chuỗi`,
              file.path,
            ),
          );
        }
        continue;
      }
      if (kind === 'equipmentModel') {
        // File mô tả catalog (P6.5.1): không thực thi, không bắt
        // golden; chỉ kiểm id để tránh file rác lọt vào pack.
        if (typeof root.id !== 'string' || root.id.length === 0) {
          diagnostics.push(
            processDiag(
              'PRC-E001',
              `'${file.path}': equipmentModel mô tả cần id chuỗi không rỗng`,
              file.path,
            ),
          );
        }
        continue;
      }
      if (kind !== 'equipmentModelDsl') {
        diagnostics.push(
          processDiag(
            'PRC-E001',
            `'${file.path}': kind '${typeof kind === 'string' ? kind : typeof kind}' không hợp lệ trong equipment-models/ (equipmentModelDsl, equipmentModel mô tả hoặc equipmentCatalog)`,
            file.path,
          ),
        );
        continue;
      }
      if (root.golden === undefined) {
        diagnostics.push(
          processDiag(
            'PRC-E009',
            `'${file.path}': equipment DSL thiếu golden timeline bắt buộc — chặn cài/bật pack`,
            file.path,
          ),
        );
        continue;
      }
      const result = validateEquipmentModelYaml(text, file.path);
      diagnostics.push(...result.diagnostics);
      if (result.model !== undefined) {
        const previous = modelIds.get(result.model.def.id);
        if (previous !== undefined) {
          diagnostics.push(
            processDiag(
              'PRC-E008',
              `trùng id equipment model '${result.model.def.id}' ở '${previous}' và '${file.path}' trong cùng pack`,
              file.path,
            ),
          );
        } else {
          modelIds.set(result.model.def.id, file.path);
        }
      }
      continue;
    }
    // process/
    if (kind === 'processBlockCatalog') {
      const blocks = root.blocks;
      if (!Array.isArray(blocks)) {
        diagnostics.push(
          processDiag('PRC-E001', `'${file.path}': processBlockCatalog cần blocks[]`, file.path),
        );
        continue;
      }
      const seen = new Set<string>();
      for (const entry of blocks) {
        const id =
          typeof entry === 'object' && entry !== null
            ? (entry as Record<string, unknown>).id
            : undefined;
        if (typeof id !== 'string' || !(PROCESS_BLOCK_TYPES as readonly string[]).includes(id)) {
          diagnostics.push(
            processDiag(
              'PRC-E002',
              `'${file.path}': khối catalog '${String(id)}' ngoài catalog 23 khối process-kit đã biết (khối mới phải vào engine trước)`,
              file.path,
            ),
          );
        } else if (seen.has(id)) {
          diagnostics.push(
            processDiag('PRC-E002', `'${file.path}': catalog trùng khối '${id}'`, file.path),
          );
        } else {
          seen.add(id);
        }
      }
      continue;
    }
    if (kind !== undefined && kind !== 'processGraph' && kind !== 'processGraphExample') {
      diagnostics.push(
        processDiag(
          'PRC-E001',
          `'${file.path}': kind '${typeof kind === 'string' ? kind : typeof kind}' không hợp lệ trong process/ (processBlockCatalog/processGraph/processGraphExample)`,
          file.path,
        ),
      );
      continue;
    }
    const graphParsed = parseProcessGraphYaml(text, file.path);
    if (graphParsed.def === undefined) {
      diagnostics.push(...graphParsed.diagnostics);
      continue;
    }
    const compiled = compileProcessGraph(graphParsed.def, file.path);
    diagnostics.push(...compiled.diagnostics.filter((d) => d.severity === 'error'));
  }
  return diagnostics;
}
