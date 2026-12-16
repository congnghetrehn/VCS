// Merge tag import với tags.yaml hiện có / I/O list — @vcs/vendor-siemens (P5.7).
// Nguyên tắc: tag manual và tag I/O list không bao giờ bị ghi đè; xung đột
// → SML-W020, tag import bị loại và ghi vào Compatibility Report.
import { diag, SML_CATALOG, type Diagnostic, type TagDef } from '@vcs/schemas';

/** Chuẩn hóa địa chỉ thành key so sánh: `%` đầu/case cho I/Q/M và DB;
 * `sym:` lấy nguyên chuỗi lowercase. `%MB10` ≠ `%MW10` (khác width). */
export function canonicalAddressKey(address: string): string {
  const t = address.trim();
  if (/^sym:/i.test(t)) return t.toLowerCase();
  const upper = t.toUpperCase().replace(/^%/, '');
  const dbM = /^DB(\d+)\.DB([XBWDL])(\d+)(?:\.(\d+))?$/.exec(upper);
  if (dbM !== null) {
    const bit = dbM[4] !== undefined ? `.${dbM[4]}` : '';
    return `DB${dbM[1] as string}.DB${dbM[2] as string}${dbM[3] as string}${bit}`;
  }
  const areaM = /^([IQM])([BWDL])?(\d+)(?:\.(\d+))?$/.exec(upper);
  if (areaM !== null) {
    const bit = areaM[4] !== undefined ? `.${areaM[4]}` : '';
    return `%${areaM[1] as string}${areaM[2] ?? ''}${areaM[3] as string}${bit}`;
  }
  return upper;
}

export interface TagConflict {
  imported: TagDef;
  kept: TagDef;
  reason: string;
}

export interface MergeResult {
  tags: TagDef[];
  diagnostics: Diagnostic[];
  conflicts: TagConflict[];
}

function smlDiag(code: string, message: string, source: string): Diagnostic {
  return diag(code, SML_CATALOG.get(code)?.severity ?? 'warning', message, { file: source }, SML_CATALOG.get(code)?.hint);
}

function isManual(tag: TagDef): boolean {
  // provenance vắng → coi như manual (không chứng minh được là import-owned).
  return tag.provenance !== 'import';
}

/**
 * Re-import: khớp theo tên (lowercase) rồi địa chỉ chuẩn hóa.
 * - Tên trùng + manual → giữ manual, W020, import bị loại.
 * - Tên trùng + import-owned: địa chỉ đổi → cập nhật tại chỗ (giữ thứ tự);
 *   giống hệt → không đổi (idempotent).
 * - Tên mới nhưng địa chỉ trùng tag đã có → W020, import bị loại.
 * - Còn lại → append cuối (giữ thứ tự import).
 */
export function mergeImportedTags(
  existing: readonly TagDef[],
  imported: readonly TagDef[],
  source: string,
): MergeResult {
  const diagnostics: Diagnostic[] = [];
  const conflicts: TagConflict[] = [];
  const tags: TagDef[] = [...existing];
  const byName = new Map<string, number>();
  const byAddr = new Map<string, number>();
  existing.forEach((tag, i) => {
    byName.set(tag.name.toLowerCase(), i);
    byAddr.set(canonicalAddressKey(tag.address), i);
  });
  for (const tag of imported) {
    const nameIdx = byName.get(tag.name.toLowerCase());
    if (nameIdx !== undefined) {
      const kept = tags[nameIdx] as TagDef;
      if (isManual(kept)) {
        diagnostics.push(
          smlDiag(
            'SML-W020',
            `Tag import '${tag.name}' trùng tên tag manual đã có — giữ tag manual, bỏ tag import`,
            source,
          ),
        );
        conflicts.push({ imported: tag, kept, reason: 'trùng tên tag manual' });
        continue;
      }
      if (canonicalAddressKey(kept.address) !== canonicalAddressKey(tag.address)) {
        tags[nameIdx] = tag;
        byAddr.delete(canonicalAddressKey(kept.address));
        byAddr.set(canonicalAddressKey(tag.address), nameIdx);
      }
      continue;
    }
    const addrIdx = byAddr.get(canonicalAddressKey(tag.address));
    if (addrIdx !== undefined) {
      const kept = tags[addrIdx] as TagDef;
      diagnostics.push(
        smlDiag(
          'SML-W020',
          `Tag import '${tag.name}' (${tag.address}) trùng địa chỉ tag đã có '${kept.name}' (${kept.address}) — giữ tag đã có, bỏ tag import`,
          source,
        ),
      );
      conflicts.push({ imported: tag, kept, reason: 'trùng địa chỉ' });
      continue;
    }
    byName.set(tag.name.toLowerCase(), tags.length);
    byAddr.set(canonicalAddressKey(tag.address), tags.length);
    tags.push(tag);
  }
  return { tags, diagnostics, conflicts };
}

/**
 * Merge với I/O list (đã chuẩn hóa): khớp địa chỉ trước rồi tên.
 * Xung đột → SML-W020, tag I/O list được giữ, tag PLC ghi vào conflicts.
 * Hai tag import trùng địa chỉ nhau → tag sau bị loại (W020).
 */
export function mergeWithIoList(
  imported: readonly TagDef[],
  ioList: readonly TagDef[],
  source: string,
): MergeResult {
  const diagnostics: Diagnostic[] = [];
  const conflicts: TagConflict[] = [];
  const tags: TagDef[] = [...ioList];
  const byName = new Map<string, number>();
  const byAddr = new Map<string, number>();
  ioList.forEach((tag, i) => {
    byName.set(tag.name.toLowerCase(), i);
    byAddr.set(canonicalAddressKey(tag.address), i);
  });
  for (const tag of imported) {
    const addrIdx = byAddr.get(canonicalAddressKey(tag.address));
    if (addrIdx !== undefined) {
      const kept = tags[addrIdx] as TagDef;
      diagnostics.push(
        smlDiag(
          'SML-W020',
          `Tag PLC '${tag.name}' (${tag.address}) trùng địa chỉ tag I/O list '${kept.name}' (${kept.address}) — giữ tag I/O list, bỏ tag PLC`,
          source,
        ),
      );
      conflicts.push({ imported: tag, kept, reason: 'trùng địa chỉ với I/O list' });
      continue;
    }
    const nameIdx = byName.get(tag.name.toLowerCase());
    if (nameIdx !== undefined) {
      const kept = tags[nameIdx] as TagDef;
      diagnostics.push(
        smlDiag(
          'SML-W020',
          `Tag PLC '${tag.name}' trùng tên tag I/O list '${kept.name}' (địa chỉ khác: PLC ${tag.address} vs I/O list ${kept.address}) — giữ tag I/O list, bỏ tag PLC`,
          source,
        ),
      );
      conflicts.push({ imported: tag, kept, reason: 'trùng tên với I/O list' });
      continue;
    }
    byName.set(tag.name.toLowerCase(), tags.length);
    byAddr.set(canonicalAddressKey(tag.address), tags.length);
    tags.push(tag);
  }
  return { tags, diagnostics, conflicts };
}
