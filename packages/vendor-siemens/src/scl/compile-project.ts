// `compileProject` — biên dịch toàn bộ chương trình PLC của một project
// (M1 §10, P1.7). Nguồn: `plc/*.scl` + `plc/*.lad.json`, biên dịch theo
// thứ tự tên file tăng dần, LAD sau SCL (DB phải có trước khi LAD tham
// chiếu — OQ-188/202). Mọi file dùng chung một `CompileContext` nên DB/block
// của file trước thấy được ở file sau; bảng tag của project (từ
// `tags.yaml` qua `buildTagAddressMap`) đưa vào ctx để `"NAME"` giải thành
// tag (OQ-198).
//
// Lỗi biên dịch: diagnostics gộp có file/line/col, biên dịch TIẾP các file
// còn lại để thu đủ lỗi (file sau có thể báo thêm T001 do block thiếu —
// đó là lỗi tầng, không phải lỗi giả). Caller kiểm `hasErrors(diagnostics)`
// và dừng ồn ào (CLI exit 2 / server không start), không chạy chương trình
// rỗng. File có đuôi khác bị bỏ qua (OQ-202).

import { diag, hasErrors, LAD_CATALOG, SML_CATALOG, sortDiagnostics, type Diagnostic, type TagDef } from '@vcs/schemas';
import { buildTagAddressMap, symbolicDbsFromProgram, type IrDb, type IrProgram, type IrUdt } from '@vcs/runtime-iec';
import { compileLad } from '../lad/lower.js';
import { parseLadBlock } from '../lad/schema.js';
import { parseScl } from './parser.js';
import { compileSclProgram, createCompileContext, programFromCtx } from './compile.js';
import { parseSimaticXml } from '../simaticml/xml.js';
import { parseSimaticBlock, type SimaticBlock } from '../simaticml/interface.js';
import { simaticBlocksToIr, simaticBlocksToLogic } from '../simaticml/convert.js';
import { buildTagResolveGlobal } from '../simaticml/import.js';

/** Một file nguồn của project: đường dẫn (dùng làm fileName trong
 * diagnostic + sắp xếp thứ tự biên dịch) + nội dung text. */
export interface ProjectSourceFile {
  path: string;
  text: string;
}

export interface CompileProjectOptions {
  /** Tag của project (thứ tự như `tags.yaml`); dùng cho OQ-198. */
  tags: readonly TagDef[];
  /** File SimaticML đã import (`plc/import/*.xml`) — C3 (P5.7): parse
   * TRƯỚC, convert UDT/DB sang IR, inject vào ctx trước khi compile SCL/LAD. */
  simaticFiles?: readonly ProjectSourceFile[];
}

/** Tóm tắt phần SimaticML đã import (tags = số lá symbolic trong registry). */
export interface ImportedSummary {
  blocks: number;
  dbs: number;
  udts: number;
  tags: number;
}

export interface CompileProjectResult {
  /** Chương trình tích lũy (kể cả khi có lỗi — caller phải kiểm
   * diagnostics trước khi dùng). */
  program: IrProgram;
  diagnostics: Diagnostic[];
  imported: ImportedSummary;
}

function smlDiag(code: string, message: string, source: string): Diagnostic {
  return diag(code, SML_CATALOG.get(code)?.severity ?? 'warning', message, { file: source }, SML_CATALOG.get(code)?.hint);
}

/**
 * Quét tên block/DB/UDT viết tay (SCL AST + LAD JSON) TRƯỚC khi inject:
 * SCL compiler bỏ qua lặng lẽ DATA_BLOCK/TYPE/FB đã có trong ctx nên
 * không thể phát hiện trùng sau khi compile bằng identity check (đã thử
 * 2026-12-11: DB viết tay không ghi đè bản import, cũng không báo lỗi).
 * File parse lỗi → bỏ qua ở đây, vòng compile chính sẽ báo lỗi.
 */
function scanHandwrittenNames(files: readonly ProjectSourceFile[]): {
  blocks: Set<string>;
  dbs: Set<string>;
  udts: Set<string>;
} {
  const blocks = new Set<string>();
  const dbs = new Set<string>();
  const udts = new Set<string>();
  for (const file of files) {
    if (file.path.endsWith('.scl')) {
      const parsed = parseScl(file.text, file.path);
      if (hasErrors(parsed.diagnostics)) continue;
      for (const block of parsed.ast.blocks) {
        const name = block.name.toLowerCase();
        if (block.kind === 'DB') dbs.add(name);
        else if (block.kind === 'UDT') udts.add(name);
        else blocks.add(name);
      }
    } else if (file.path.endsWith('.lad.json')) {
      try {
        const { block } = parseLadBlock(JSON.parse(file.text) as unknown, file.path);
        if (block !== undefined) blocks.add(block.name.toLowerCase());
      } catch {
        // JSON hỏng → vòng compile báo LAD-S001.
      }
    }
  }
  return { blocks, dbs, udts };
}

/** Sắp xếp theo tên file tăng dần, không phân biệt hoa/thường (OQ-202):
 * trên Windows/TIA tên file không phân biệt hoa/thường, và thứ tự này
 * đưa `db.scl` lên trước `OB1.scl` để DB tồn tại khi OB biên dịch. */
function byPath(a: ProjectSourceFile, b: ProjectSourceFile): number {
  const pa = a.path.toLowerCase();
  const pb = b.path.toLowerCase();
  return pa < pb ? -1 : pa > pb ? 1 : 0;
}

export function compileProject(
  files: readonly ProjectSourceFile[],
  opts: CompileProjectOptions,
): CompileProjectResult {
  const diagnostics: Diagnostic[] = [];
  // 1. SimaticML front-end (C3, P5.7): parse XML TRƯỚC — XML lỗi cú pháp
  // → throw ồn ào (không phải warning diagnostic).
  const simaticBlocks: SimaticBlock[] = [];
  for (const file of opts.simaticFiles ?? []) {
    if (!file.path.toLowerCase().endsWith('.xml')) continue;
    const doc = parseSimaticXml(file.text, file.path);
    const { block, diagnostics: blockDiags } = parseSimaticBlock(doc);
    diagnostics.push(...blockDiags);
    simaticBlocks.push(block);
  }
  const converted = simaticBlocksToIr(simaticBlocks);
  diagnostics.push(...converted.diagnostics);
  // 1b. Logic (C3, P5.8): convert FB/FC/OB import → IrBlock (resolve global
  // từ tags.yaml; DB resolve từ dbs đã convert trong simaticBlocksToLogic).
  const { resolveGlobal, tagMap } = buildTagResolveGlobal(opts.tags);
  const logic = simaticBlocksToLogic(simaticBlocks, { onUnsupported: 'skip', resolveGlobal, tags: tagMap });
  diagnostics.push(...logic.diagnostics);
  // 2. E020 (pre-scan): tên import trùng viết tay → viết tay thắng, KHÔNG
  // inject bản import (registry cũng chỉ xây từ bản được inject, để tag
  // sym: không trỏ vào layout đã bị loại). SML-E020 là error nên caller
  // dừng ồn ào (hasErrors) — chương trình không tới được runtime.
  const handwritten = scanHandwrittenNames(files);
  const blockSource = new Map(simaticBlocks.map((b) => [b.name.toLowerCase(), b.source]));
  const excludedLogic = new Set<string>();
  for (const block of simaticBlocks) {
    // P5.8: FC/OB logic cũng tham gia E020 (P5.7 chỉ FB — interface FB
    // import dùng layout InstanceDB). Block logic trùng viết tay → bỏ
    // IrBlock import, giữ bản viết tay.
    if (
      (block.kind === 'FB' || block.kind === 'FC' || block.kind === 'OB') &&
      handwritten.blocks.has(block.name.toLowerCase())
    ) {
      diagnostics.push(
        smlDiag(
          'SML-E020',
          `Block '${block.name}' import trùng block viết tay — giữ bản viết tay, bỏ bản import`,
          block.source,
        ),
      );
      excludedLogic.add(block.name.toLowerCase());
    }
  }
  const injectedDbs: IrDb[] = [];
  const injectedUdts: IrUdt[] = [];
  for (const db of converted.dbs) {
    if (handwritten.dbs.has(db.name.toLowerCase())) {
      diagnostics.push(
        smlDiag('SML-E020', `DB '${db.name}' import trùng DB viết tay — giữ bản viết tay, bỏ bản import`, blockSource.get(db.name.toLowerCase()) ?? db.name),
      );
      continue;
    }
    injectedDbs.push(db);
  }
  for (const udt of converted.udts) {
    if (handwritten.udts.has(udt.name.toLowerCase())) {
      diagnostics.push(
        smlDiag('SML-E020', `UDT '${udt.name}' import trùng UDT viết tay — giữ bản viết tay, bỏ bản import`, blockSource.get(udt.name.toLowerCase()) ?? udt.name),
      );
      continue;
    }
    injectedUdts.push(udt);
  }
  const dbNumbers = new Map<string, number>();
  for (const db of injectedDbs) {
    if (db.number !== undefined) dbNumbers.set(db.name.toLowerCase(), db.number);
  }
  const registry = symbolicDbsFromProgram({ dbs: injectedDbs }, dbNumbers);
  const ctx = createCompileContext();
  ctx.tags = buildTagAddressMap(opts.tags, { symbolicDbs: registry });
  // 3. Inject DB/UDT đã import vào ctx TRƯỚC khi compile SCL/LAD.
  for (const db of injectedDbs) {
    ctx.dbs.set(db.name.toLowerCase(), db);
  }
  for (const udt of injectedUdts) {
    ctx.udts.set(udt.name.toLowerCase(), udt);
  }
  // 3b. Inject IrBlock logic đã import (P5.8, C3) — trước SCL/LAD viết tay
  // để block viết tay gọi được block import; trùng tên (E020) thì bỏ.
  for (const irBlock of logic.irBlocks) {
    if (excludedLogic.has(irBlock.name.toLowerCase())) continue;
    ctx.blocks.set(irBlock.name.toLowerCase(), irBlock);
  }
  const sclFiles = files.filter((f) => f.path.endsWith('.scl')).sort(byPath);
  const ladFiles = files.filter((f) => f.path.endsWith('.lad.json')).sort(byPath);
  for (const file of sclFiles) {
    const result = compileSclProgram(file.text, file.path, ctx);
    diagnostics.push(...result.diagnostics);
  }
  for (const file of ladFiles) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(file.text) as unknown;
    } catch {
      diagnostics.push(
        diag(
          'LAD-S001',
          'error',
          `file LAD không phải JSON hợp lệ: '${file.path}'`,
          { file: file.path, line: 1, col: 1, endLine: 1, endCol: 2 },
          LAD_CATALOG.get('LAD-S001')?.hint,
        ),
      );
      continue;
    }
    const result = compileLad(parsed, { ctx, tags: [...opts.tags], fileName: file.path });
    diagnostics.push(...result.diagnostics);
  }
  const program = programFromCtx(ctx);
  // 4. OB đã import: append vào organization (programFromCtx chỉ lấy
  // organization từ IrBlock OB, mà OB import không sinh IrBlock).
  for (const block of simaticBlocks) {
    if (block.kind === 'OB' && block.number !== undefined) {
      const exists = program.organization.some((o) => o.ob === block.number || o.block === block.name);
      if (!exists) program.organization.push({ ob: block.number, block: block.name });
    }
  }
  program.organization.sort((a, b) => a.ob - b.ob);
  return {
    program,
    diagnostics: sortDiagnostics(diagnostics),
    imported: { blocks: simaticBlocks.length, dbs: injectedDbs.length, udts: injectedUdts.length, tags: registry.reduce((n, d) => n + d.leaves.length, 0) },
  };
}
