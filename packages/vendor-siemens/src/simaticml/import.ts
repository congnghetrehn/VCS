// Điều phối import SimaticML (mode symbols) — @vcs/vendor-siemens (M5 §9, P5.7).
// Pure (không import node:, không Date.now — timestamp do CLI truyền hoặc
// lấy từ manifest.exportedAtUtc).
import { diag, SML_CATALOG, sortDiagnostics, type Diagnostic, type TagDef } from '@vcs/schemas';
import { buildTagAddressMap, type IrLValue, type IrType, type PrimitiveType, type TagAddr } from '@vcs/runtime-iec';
import { parseSimaticXml } from './xml.js';
import { engineeringVersionOf, parseSimaticBlock, type SimaticBlock } from './interface.js';
import { simaticBlocksToLogic, type LogicResult } from './convert.js';
import { dbToTags, MAX_IMPORT_TAGS, tagTableToTags, type DbModel, type OnUnsupported } from './tags.js';
import { mergeImportedTags, mergeWithIoList, type TagConflict } from './merge.js';
import { REPORT_NOTES, type CompatibilityReport, type ReportBlock, type ReportBlockStatus } from './report.js';

export interface SimaticFile {
  /** Đường dẫn hiển thị (manifest-relative khi có, vd `plc/PLC_1/blocks/OB1.xml`). */
  path: string;
  content: string;
}

export interface SimaticManifest {
  tiaVersion?: string;
  exporterVersion?: string;
  exportedAtUtc?: string;
  files: { path: string; sha256: string }[];
}

export type ImportMode = 'symbols' | 'logic' | 'all';

export interface ImportSimaticMLOptions {
  controller: string;
  mode?: ImportMode;
  onUnsupported?: OnUnsupported;
  existingTags?: readonly TagDef[];
  ioListTags?: readonly TagDef[];
  manifest?: SimaticManifest;
  /** SHA-256 (chuẩn hóa BOM/CRLF) theo `SimaticFile.path`. */
  hashes?: ReadonlyMap<string, string>;
  verifyHashes?: boolean;
  /** ISO timestamp cho report; mặc định manifest.exportedAtUtc. */
  generatedAt?: string;
}

export interface ImportSimaticMLResult {
  tags: TagDef[];
  diagnostics: Diagnostic[];
  report: CompatibilityReport;
  dbs: DbModel[];
  organization: { ob: number; block: string }[];
  /** P5.8 (mode logic/all): kết quả convert logic (undefined ở mode symbols). */
  logic?: LogicResult;
}

function smlDiag(code: string, message: string, source: string): Diagnostic {
  return diag(code, SML_CATALOG.get(code)?.severity ?? 'warning', message, { file: source }, SML_CATALOG.get(code)?.hint);
}

function basename(path: string): string {
  const i = path.replace(/\\/g, '/').lastIndexOf('/');
  return i >= 0 ? path.slice(i + 1) : path;
}

/** Kiểm tra hash manifest: thiếu file/hash hoặc sai hash → throw ồn ào. */
function verifyManifestHashes(
  files: readonly SimaticFile[],
  manifest: SimaticManifest,
  hashes: ReadonlyMap<string, string> | undefined,
): void {
  for (const entry of manifest.files) {
    const file = files.find((f) => f.path === entry.path) ?? files.find((f) => basename(f.path) === basename(entry.path));
    if (file === undefined) {
      throw new Error(`importSimaticML: manifest liệt kê '${entry.path}' nhưng không có trong đợt import`);
    }
    const actual = hashes?.get(file.path);
    if (actual === undefined) {
      throw new Error(`importSimaticML: thiếu hash cho '${entry.path}' (cần --verify-hashes với đủ hash)`);
    }
    if (actual !== entry.sha256) {
      throw new Error(`importSimaticML: hash không khớp cho '${entry.path}' (manifest ${entry.sha256}, thực tế ${actual})`);
    }
  }
}

/** Độ rộng truy cập tuyệt đối theo kiểu tag (giống scl/lower.ts widthForTagType). */
function widthForTagType(type: PrimitiveType, bit: boolean): 8 | 16 | 32 | 64 {
  if (bit) return 8;
  switch (type) {
    case 'Byte':
    case 'SInt':
    case 'USInt':
      return 8;
    case 'Word':
    case 'Int':
    case 'UInt':
      return 16;
    case 'DWord':
    case 'DInt':
    case 'UDInt':
    case 'Real':
    case 'Time':
      return 32;
    case 'LReal':
      return 64;
    case 'Bool':
      return 8;
  }
}

/** TagAddr → IrLValue tuyệt đối (giống scl/lower.ts tagRefToIr). */
function tagAddrToIr(tag: TagAddr): IrLValue {
  const type: IrType = tag.type;
  const width = widthForTagType(tag.type, tag.bit !== undefined);
  const bit = tag.bit !== undefined ? { bit: tag.bit } : {};
  if (tag.area === 'DB') {
    return { k: 'absDb', db: tag.db as number, byte: tag.byte, ...bit, width, type };
  }
  return { k: 'abs', area: tag.area, byte: tag.byte, ...bit, width, type };
}

/**
 * Dựng resolveGlobal cho logic từ tags đã sinh (P5.8): tag PLC 1 thành phần
 * → abs/absDb; tag `sym:` và kiểu String không phân giải được → undefined
 * (lowerer báo SML-E010 ồn ào). Tên tra không phân biệt hoa/thường.
 */
export function buildTagResolveGlobal(tags: readonly TagDef[]): {
  resolveGlobal: (components: readonly string[]) => { ref: IrLValue; type: IrType } | undefined;
  tagMap: ReadonlyMap<string, TagAddr>;
} {
  const usable = tags.filter((t) => t.type !== 'String' && !/^sym:/i.test(t.address.trim()));
  const tagMap = buildTagAddressMap(usable);
  const byLower = new Map<string, TagAddr>();
  for (const [name, addr] of tagMap) {
    const key = name.toLowerCase();
    if (!byLower.has(key)) byLower.set(key, addr);
  }
  const resolveGlobal = (components: readonly string[]): { ref: IrLValue; type: IrType } | undefined => {
    if (components.length !== 1) return undefined;
    const first = components[0] as string;
    const addr = byLower.get(first.toLowerCase());
    if (addr === undefined) return undefined;
    return { ref: tagAddrToIr(addr), type: addr.type };
  };
  return { resolveGlobal, tagMap };
}

export function importSimaticML(files: readonly SimaticFile[], opts: ImportSimaticMLOptions): ImportSimaticMLResult {
  const mode = opts.mode ?? 'symbols';
  const onUnsupported = opts.onUnsupported ?? 'skip';
  if (opts.verifyHashes === true && opts.manifest !== undefined) {
    verifyManifestHashes(files, opts.manifest, opts.hashes);
  }
  const diagnostics: Diagnostic[] = [];
  const reportBlocks: ReportBlock[] = [];
  const conflicts: TagConflict[] = [];
  const dbs: DbModel[] = [];
  const organization: { ob: number; block: string }[] = [];
  const importedTags: TagDef[] = [];
  let tiaVersion: string | undefined;

  // 1. Parse từng file (lỗi file → SML-W001 + bỏ file, import tiếp).
  const parsed: { block: SimaticBlock; file: SimaticFile }[] = [];
  for (const file of files) {
    try {
      const doc = parseSimaticXml(file.content, file.path);
      if (tiaVersion === undefined) tiaVersion = engineeringVersionOf(doc);
      const { block, diagnostics: blockDiags } = parseSimaticBlock(doc);
      diagnostics.push(...blockDiags);
      parsed.push({ block, file });
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      diagnostics.push(
        smlDiag('SML-W001', `File '${file.path}' không đọc được (${detail}) — bỏ qua file`, file.path),
      );
      reportBlocks.push({
        name: basename(file.path),
        kind: 'unknown',
        status: 'SKIPPED',
        source: file.path,
        tags: 0,
        notes: [detail],
      });
    }
  }

  // 2. Trùng tên block (không phân biệt hoa/thường; tag-table không tham gia).
  const seenNames = new Map<string, string>();
  const kept: { block: SimaticBlock; file: SimaticFile }[] = [];
  for (const item of parsed) {
    if (item.block.kind === 'PlcTagTable') {
      kept.push(item);
      continue;
    }
    const key = item.block.name.toLowerCase();
    const first = seenNames.get(key);
    if (first !== undefined) {
      diagnostics.push(
        smlDiag(
          'SML-E020',
          `Block '${item.block.name}' trùng tên với block '${first}' (file '${item.file.path}') — chỉ giữ block đầu tiên`,
          item.file.path,
        ),
      );
      reportBlocks.push({
        name: item.block.name,
        ...(item.block.number !== undefined ? { number: item.block.number } : {}),
        kind: item.block.kind,
        ...(item.block.language !== undefined ? { language: item.block.language } : {}),
        ...(item.block.memoryLayout !== undefined ? { memoryLayout: item.block.memoryLayout } : {}),
        status: 'SKIPPED',
        source: item.file.path,
        tags: 0,
        notes: [`trùng tên với '${first}'`],
      });
      continue;
    }
    seenNames.set(key, item.block.name);
    kept.push(item);
  }

  // 3. Map UDT/FB cho DB (UDT: đúng case; FB: lowercase).
  const udts = new Map<string, SimaticBlock>();
  const fbs = new Map<string, SimaticBlock>();
  for (const { block } of kept) {
    if (block.kind === 'PlcStruct') udts.set(block.name, block);
    if (block.kind === 'FB') fbs.set(block.name.toLowerCase(), block);
  }

  // 4. Sinh tag theo từng block (giữ thứ tự file).
  for (const { block, file } of kept) {
    const source = file.path;
    const base: Omit<ReportBlock, 'status' | 'tags' | 'notes'> = {
      name: block.name,
      ...(block.number !== undefined ? { number: block.number } : {}),
      kind: block.kind,
      ...(block.language !== undefined ? { language: block.language } : {}),
      ...(block.memoryLayout !== undefined ? { memoryLayout: block.memoryLayout } : {}),
      source,
    };
    if (block.kind === 'PlcTagTable') {
      const { tags, diagnostics: diags } = tagTableToTags(block, { controller: opts.controller, onUnsupported, source });
      diagnostics.push(...diags);
      importedTags.push(...tags);
      const status: ReportBlockStatus = tags.length === 0 && diags.length > 0 ? 'SKIPPED' : diags.length > 0 ? 'PARTIAL' : 'OK';
      reportBlocks.push({ ...base, status, tags: tags.length, notes: [] });
      continue;
    }
    if (block.kind === 'GlobalDB' || block.kind === 'InstanceDB') {
      const result = dbToTags(block, { udts, fbs }, { controller: opts.controller, onUnsupported, source });
      diagnostics.push(...result.diagnostics);
      importedTags.push(...result.tags);
      if (result.model !== undefined) dbs.push(result.model);
      reportBlocks.push({ ...base, status: result.status, tags: result.tags.length, notes: [] });
      continue;
    }
    if (block.kind === 'OB' && block.number !== undefined) {
      organization.push({ ob: block.number, block: block.name });
    }
    reportBlocks.push({ ...base, status: 'OK', tags: 0, notes: [] });
  }
  organization.sort((a, b) => a.ob - b.ob);

  // 5. Merge với tags.yaml hiện có rồi với I/O list.
  let finalTags = importedTags;
  if (opts.existingTags !== undefined) {
    const merged = mergeImportedTags(opts.existingTags, finalTags, 'tags.yaml');
    finalTags = merged.tags;
    diagnostics.push(...merged.diagnostics);
    conflicts.push(...merged.conflicts);
  }
  if (opts.ioListTags !== undefined) {
    const merged = mergeWithIoList(finalTags, opts.ioListTags, 'io-list');
    finalTags = merged.tags;
    diagnostics.push(...merged.diagnostics);
    conflicts.push(...merged.conflicts);
  }
  if (finalTags.length > MAX_IMPORT_TAGS) {
    throw new Error(`importSimaticML: ${String(finalTags.length)} tag vượt giới hạn ${String(MAX_IMPORT_TAGS)} — thu hẹp đợt import`);
  }

  // 6. Logic (mode logic/all, P5.8): convert FB/FC/OB → IrBlock.
  let logic: LogicResult | undefined;
  if (mode === 'logic' || mode === 'all') {
    const { resolveGlobal, tagMap } = buildTagResolveGlobal(finalTags);
    logic = simaticBlocksToLogic(
      kept.map((k) => k.block),
      { onUnsupported, resolveGlobal, tags: tagMap },
    );
    diagnostics.push(...logic.diagnostics);
    // Cập nhật report blocks FB/FC/OB theo kết quả logic (symbols mode giữ OK).
    const logicByName = new Map(logic.blocks.map((b) => [b.block.toLowerCase(), b]));
    for (const rb of reportBlocks) {
      if (rb.kind !== 'FB' && rb.kind !== 'FC' && rb.kind !== 'OB') continue;
      const lr = logicByName.get(rb.name.toLowerCase());
      if (lr === undefined) continue;
      rb.status = lr.status === 'converted' ? 'OK' : lr.status === 'partial' ? 'PARTIAL' : 'SKIPPED';
      rb.notes = [
        `logic: ${String(lr.networksConverted)}/${String(lr.networksTotal)} networks`,
        ...(lr.networksEmpty > 0 ? [`empty networks: ${String(lr.networksEmpty)}`] : []),
        ...lr.unsupported.map((u) => `unsupported: ${u}`),
      ];
    }
  }

  const sortedDiagnostics = sortDiagnostics(diagnostics);
  const metrics = {
    files: files.length,
    blocks: reportBlocks.length,
    tags: finalTags.length,
    skipped: reportBlocks.filter((b) => b.status === 'SKIPPED').length,
    partial: reportBlocks.filter((b) => b.status === 'PARTIAL').length,
    warnings: sortedDiagnostics.filter((d) => d.severity === 'warning').length,
    errors: sortedDiagnostics.filter((d) => d.severity === 'error').length,
    ...(logic !== undefined
      ? {
          logicBlocks: logic.metrics.blocksTotal,
          logicConverted: logic.metrics.blocksConverted + logic.metrics.blocksPartial,
          logicNetworks: logic.metrics.networksConverted,
          logicNetworksEmpty: logic.metrics.networksEmpty,
          logicSclLines: logic.metrics.sclLines,
          logicRate:
            logic.metrics.blocksTotal > 0
              ? Math.round(((logic.metrics.blocksConverted + logic.metrics.blocksPartial) / logic.metrics.blocksTotal) * 100) / 100
              : 0,
          logicUnsupported: logic.metrics.unsupported,
        }
      : {}),
  };
  const report: CompatibilityReport = {
    generatedAt: opts.generatedAt ?? opts.manifest?.exportedAtUtc ?? '',
    ...(tiaVersion !== undefined ? { tiaVersion } : {}),
    ...(opts.manifest?.exporterVersion !== undefined ? { exporterVersion: opts.manifest.exporterVersion } : {}),
    blocks: reportBlocks,
    metrics,
    conflicts: conflicts.map((c) => ({ imported: c.imported.name, kept: c.kept.name, reason: c.reason })),
    warnings: sortedDiagnostics.filter((d) => d.severity === 'warning'),
    notes: [...REPORT_NOTES],
    organization,
    files:
      opts.manifest !== undefined
        ? opts.manifest.files.map((f) => ({ path: f.path, sha256: f.sha256 }))
        : files.map((f) => ({ path: f.path, sha256: opts.hashes?.get(f.path) ?? '' })),
  };
  return {
    tags: finalTags,
    diagnostics: sortedDiagnostics,
    report,
    dbs,
    organization,
    ...(logic !== undefined ? { logic } : {}),
  };
}
