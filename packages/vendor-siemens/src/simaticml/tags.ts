// Sinh TagDef từ SimaticBlock — @vcs/vendor-siemens (M5 §9, P5.7).
// - Bảng tag: giữ nguyên địa chỉ tuyệt đối, suy kind tín hiệu (M5 §9.7).
// - DB chuẩn (Standard): lá → địa chỉ tuyệt đối `DB<n>.DBX/DBB/DBW/DBD/DBL`.
// - DB optimized / InstanceDB: lá → `sym:"DB"."path"` (phân giải qua
//   registry lúc compile/load, C2).
// - Kiểu chưa hỗ trợ (SML-U010): `skip` bỏ cả DB; `stub` bỏ cả DB chuẩn
//   (offset sau member bỏ không tính được — OQ-440) nhưng chỉ bỏ member
//   đó ở DB optimized; `fail` dừng import (ném Error).
// - Tên tag phần tử mảng dùng dạng dot (`DB_Array.Samples.0`): `TAG_NAME_RE`
//   cấm `[`/`]`; path leaf và địa chỉ sym: vẫn giữ `Samples[0]`.
import { diag, SML_CATALOG, type DataType, type Diagnostic, type TagDef } from '@vcs/schemas';
import {
  layoutDb,
  layoutFbDb,
  leavesFromFieldInfos,
  symbolicAddress,
  type FieldDecl,
  type FieldInfo,
  type SymbolicLeaf,
} from '@vcs/runtime-iec';
import {
  memberToFieldType,
  parseDatatype,
  parseStartValue,
  udtFieldsMap,
  type MemoryLayoutKind,
  type SimaticBlock,
  type SimaticMember,
} from './interface.js';

/** Tổng số tag tối đa của một đợt import (plan §6/B4). */
export const MAX_IMPORT_TAGS = 20000;

export type OnUnsupported = 'skip' | 'stub' | 'fail';

export interface TagGenOptions {
  controller: string;
  onUnsupported: OnUnsupported;
  /** Tên file nguồn (cho `origin` + diagnostic). */
  source: string;
}

export interface TagGenContext {
  /** UDT đã import (key = tên UDT, giữ nguyên case). */
  udts: ReadonlyMap<string, SimaticBlock>;
  /** FB đã import (key = tên FB lowercase). */
  fbs: ReadonlyMap<string, SimaticBlock>;
}

export interface DbModel {
  name: string;
  number: number;
  kind: 'GlobalDB' | 'InstanceDB';
  memoryLayout?: MemoryLayoutKind;
  size: number;
  leaves: SymbolicLeaf[];
}

export interface DbTagsResult {
  tags: TagDef[];
  diagnostics: Diagnostic[];
  model?: DbModel;
  status: 'OK' | 'PARTIAL' | 'SKIPPED';
}

function smlDiag(code: string, message: string, source: string): Diagnostic {
  return diag(code, SML_CATALOG.get(code)?.severity ?? 'warning', message, { file: source }, SML_CATALOG.get(code)?.hint);
}

/** Kind tín hiệu theo M5 §9.7: I+Bool→DI, I+số→AI, Q+Bool→DO, Q+số→AO, M/DB→null. */
export function signalKindFor(address: string, type: DataType): 'DI' | 'DO' | 'AI' | 'AO' | null {
  const m = /^%?([IQM])/.exec(address.trim());
  if (m === null) return null;
  const area = m[1];
  const isBool = type === 'Bool';
  if (area === 'I') return isBool ? 'DI' : 'AI';
  if (area === 'Q') return isBool ? 'DO' : 'AO';
  return null;
}

function areaOf(address: string): 'I' | 'Q' | 'M' | 'DB' | undefined {
  const trimmed = address.trim();
  if (/^sym:/i.test(trimmed)) return 'DB';
  const m = /^%?([IQM])/.exec(trimmed);
  if (m !== null) return m[1] as 'I' | 'Q' | 'M';
  if (/^DB\d+\./i.test(trimmed)) return 'DB';
  return undefined;
}

/** Địa chỉ tuyệt đối của một lá trong DB chuẩn. */
export function absDbAddress(db: number, leaf: SymbolicLeaf): string {
  const prefix = `DB${String(db)}.DB`;
  switch (leaf.type) {
    case 'Bool':
      return `${prefix}X${String(leaf.byteOffset)}.${String(leaf.bitOffset ?? 0)}`;
    case 'Byte':
    case 'SInt':
    case 'USInt':
      return `${prefix}B${String(leaf.byteOffset)}`;
    case 'Word':
    case 'UInt':
    case 'Int':
      return `${prefix}W${String(leaf.byteOffset)}`;
    case 'DWord':
    case 'UDInt':
    case 'DInt':
    case 'Time':
    case 'Real':
      return `${prefix}D${String(leaf.byteOffset)}`;
    case 'LReal':
      return `${prefix}L${String(leaf.byteOffset)}`;
  }
}

/** Tên tag từ đường dẫn lá: phần tử mảng `Samples[0]` → `Samples.0`. */
export function tagNameForLeaf(dbName: string, leaf: SymbolicLeaf): string {
  const parts = leaf.path.map((p) => {
    const m = /^(.+)\[(\d+)\]$/.exec(p);
    return m !== null ? `${m[1] as string}.${m[2] as string}` : p;
  });
  return `${dbName}.${parts.join('.')}`;
}

interface AddrRange {
  area: string;
  byteStart: number;
  byteEnd: number;
  bit?: number;
}

/** Khoảng byte (nửa mở) + bit của một địa chỉ bảng tag — phục vụ W020. */
function tableAddressRange(address: string): AddrRange | undefined {
  const t = address.trim();
  // Bit: DB1.DBX0.0
  const dbBitM = /^%?DB(\d+)\.DBX(\d+)\.(\d+)$/i.exec(t);
  if (dbBitM !== null) {
    const byte = Number(dbBitM[2]);
    return { area: `DB${dbBitM[1] as string}`, byteStart: byte, byteEnd: byte + 1, bit: Number(dbBitM[3]) };
  }
  // Bit: %I0.0 / %Q0.1 / %M0.2
  const bitM = /^%?(I|Q|M)(\d+)\.(\d+)$/i.exec(t);
  if (bitM !== null) {
    const byte = Number(bitM[2]);
    return { area: (bitM[1] as string).toUpperCase(), byteStart: byte, byteEnd: byte + 1, bit: Number(bitM[3]) };
  }
  // Word: DB1.DBW4 / DB1.DBD4 / DB1.DBL4
  const dbWordM = /^%?DB(\d+)\.DB([BWDL])(\d+)$/i.exec(t);
  if (dbWordM !== null) {
    const byte = Number(dbWordM[3]);
    const letter = (dbWordM[2] as string).toUpperCase();
    const size = letter === 'B' ? 1 : letter === 'W' ? 2 : letter === 'D' ? 4 : 8;
    return { area: `DB${dbWordM[1] as string}`, byteStart: byte, byteEnd: byte + size };
  }
  // Word: %MW20 / %MD20 / %MB10 / %ML10 / %IW4 / %QW2
  const wordM = /^%?(I|Q|M)([BWDL])(\d+)$/i.exec(t);
  if (wordM !== null) {
    const byte = Number(wordM[3]);
    const letter = (wordM[2] as string).toUpperCase();
    const size = letter === 'B' ? 1 : letter === 'W' ? 2 : letter === 'D' ? 4 : 8;
    return { area: (wordM[1] as string).toUpperCase(), byteStart: byte, byteEnd: byte + size };
  }
  return undefined;
}

/** Xung đột trong một bảng tag: một SML-W020 cho mỗi cặp chồng lấn. */
export function detectTableOverlaps(tags: readonly TagDef[], tableName: string, source: string): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const ranges = tags.map((tag) => ({ tag, range: tableAddressRange(tag.address) }));
  for (let i = 0; i < ranges.length; i += 1) {
    const a = ranges[i] as { tag: TagDef; range: AddrRange | undefined };
    if (a.range === undefined) continue;
    for (let j = i + 1; j < ranges.length; j += 1) {
      const b = ranges[j] as { tag: TagDef; range: AddrRange | undefined };
      if (b.range === undefined || a.range.area !== b.range.area) continue;
      const overlap =
        a.range.bit !== undefined && b.range.bit !== undefined
          ? a.range.byteStart === b.range.byteStart && a.range.bit === b.range.bit
          : a.range.byteStart < b.range.byteEnd && b.range.byteStart < a.range.byteEnd;
      if (overlap) {
        diagnostics.push(
          smlDiag(
            'SML-W020',
            `Tag '${a.tag.name}' (${a.tag.address}) và '${b.tag.name}' (${b.tag.address}) chồng lấn địa chỉ trong bảng '${tableName}' — giữ cả hai, kiểm tra lại trong TIA`,
            source,
          ),
        );
      }
    }
  }
  return diagnostics;
}

/** Bảng tag → TagDef (giữ nguyên địa chỉ; overlap → SML-W020). */
export function tagTableToTags(
  block: SimaticBlock,
  opts: TagGenOptions,
): { tags: TagDef[]; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const tags: TagDef[] = [];
  const members = block.sections.flatMap((s) => s.members);
  for (const m of members) {
    if (m.address === undefined || m.address === '') {
      diagnostics.push(
        smlDiag('SML-W001', `Tag '${m.name}' trong bảng '${block.name}' thiếu LogicalAddress — bỏ qua`, opts.source),
      );
      continue;
    }
    const parsed = parseDatatype(m.datatype);
    if (!parsed.ok || parsed.datatype.kind !== 'primitive') {
      diagnostics.push(
        smlDiag(
          'SML-U010',
          `Tag '${m.name}' trong bảng '${block.name}': ${parsed.ok ? `kiểu '${m.datatype}' không phải kiểu nguyên thủy` : parsed.reason} — bỏ qua`,
          opts.source,
        ),
      );
      continue;
    }
    const type = parsed.datatype.type;
    if (type === 'String') {
      diagnostics.push(
        smlDiag('SML-U010', `Tag '${m.name}' trong bảng '${block.name}' kiểu String chưa hỗ trợ — bỏ qua`, opts.source),
      );
      continue;
    }
    const area = areaOf(m.address);
    if (area === undefined) {
      diagnostics.push(
        smlDiag('SML-W001', `Tag '${m.name}' trong bảng '${block.name}' có địa chỉ lạ '${m.address}' — bỏ qua`, opts.source),
      );
      continue;
    }
    const kind = signalKindFor(m.address, type);
    const tag: TagDef = {
      name: m.name,
      type,
      area,
      address: m.address,
      controller: opts.controller,
      ...(kind !== null ? { signal: { kind } } : {}),
      origin: { file: opts.source },
      provenance: 'import',
    };
    tags.push(tag);
  }
  diagnostics.push(...detectTableOverlaps(tags, block.name, opts.source));
  return { tags, diagnostics };
}

interface ExpandResult {
  decls: FieldDecl[];
  /** Member sở hữu mỗi lá (đường dẫn dotted → member có StartValue). */
  owners: Map<string, SimaticMember>;
  /** Member có kiểu chưa hỗ trợ (để báo U010 theo onUnsupported). */
  unsupported: { member: SimaticMember; reason: string }[];
}

/** Mở rộng member → FieldDecl, ghi nhận owner từng lá + member lỗi kiểu. */
function expandMembers(
  members: readonly SimaticMember[],
  udtFields: ReadonlyMap<string, readonly SimaticMember[]>,
  path: readonly string[],
  out: ExpandResult,
): void {
  for (const m of members) {
    const p = [...path, m.name];
    if (m.children.length > 0) {
      const fields: FieldDecl[] = [];
      const sub: ExpandResult = { decls: [], owners: new Map(), unsupported: [] };
      expandMembers(m.children, udtFields, p, sub);
      for (const [k, v] of sub.owners) out.owners.set(k, v);
      out.unsupported.push(...sub.unsupported);
      // Struct inline: chỉ dùng khi mọi con đều expand được.
      if (sub.unsupported.length === 0) {
        for (const c of m.children) {
          const ft = memberToFieldType(c, udtFields);
          if (ft !== undefined) fields.push({ name: c.name, type: ft });
        }
        out.decls.push({ name: m.name, type: { kind: 'struct', name: m.name, fields } });
        out.owners.set(p.join('.'), m);
      }
      continue;
    }
    const parsed = parseDatatype(m.datatype);
    if (!parsed.ok) {
      out.unsupported.push({ member: m, reason: parsed.reason });
      continue;
    }
    const ft = memberToFieldType(m, udtFields);
    if (ft === undefined) {
      const missingUdt =
        parsed.datatype.kind === 'udt' && !udtFields.has(parsed.datatype.name)
          ? `UDT '${parsed.datatype.name}' không có trong đợt import`
          : `kiểu '${m.datatype}' không map được sang layout`;
      out.unsupported.push({ member: m, reason: missingUdt });
      continue;
    }
    out.decls.push({ name: m.name, type: ft });
    out.owners.set(p.join('.'), m);
    // Ghi nhận owner cho các lá lồng (UDT): đường dẫn lá = p + tên lồng.
    if (parsed.datatype.kind === 'udt') {
      const inner = udtFields.get(parsed.datatype.name);
      if (inner !== undefined) {
        const sub: ExpandResult = { decls: [], owners: new Map(), unsupported: [] };
        expandMembers(inner, udtFields, p, sub);
        for (const [k, v] of sub.owners) out.owners.set(k, v);
      }
    }
  }
}

/** Lá → TagDef (địa chỉ tuyệt đối hoặc sym:, initial từ StartValue). */
function leavesToTags(
  leaves: readonly SymbolicLeaf[],
  blockName: string,
  dbNumber: number | undefined,
  optimized: boolean,
  owners: ReadonlyMap<string, SimaticMember>,
  opts: TagGenOptions,
  diagnostics: Diagnostic[],
): TagDef[] {
  const tags: TagDef[] = [];
  for (const leaf of leaves) {
    const address =
      optimized || dbNumber === undefined
        ? symbolicAddress(blockName, leaf.path)
        : absDbAddress(dbNumber, leaf);
    const tag: TagDef = {
      name: tagNameForLeaf(blockName, leaf),
      type: leaf.type,
      area: 'DB',
      address,
      controller: opts.controller,
      origin: { file: opts.source },
      provenance: 'import',
    };
    const owner = owners.get(leaf.path.join('.'));
    if (owner?.startValue !== undefined) {
      const initial = parseStartValue(owner.startValue, leaf.type);
      if (initial !== undefined) {
        tag.initial = initial;
      } else {
        diagnostics.push(
          smlDiag(
            'SML-W001',
            `StartValue '${owner.startValue}' của '${tag.name}' không parse được theo kiểu ${leaf.type} — bỏ initial`,
            opts.source,
          ),
        );
      }
    }
    tags.push(tag);
  }
  return tags;
}

/**
 * GlobalDB / InstanceDB → TagDef + model (registry). FB thiếu (InstanceDB)
 * → SML-W001 + SKIPPED (không đoán offset). DB thiếu Number → W001 + SKIPPED.
 */
export function dbToTags(block: SimaticBlock, ctx: TagGenContext, opts: TagGenOptions): DbTagsResult {
  const diagnostics: Diagnostic[] = [];
  if (block.kind !== 'GlobalDB' && block.kind !== 'InstanceDB') {
    throw new Error(`dbToTags: kind '${block.kind}' không phải DB`);
  }
  if (block.number === undefined) {
    diagnostics.push(
      smlDiag('SML-W001', `DB '${block.name}' thiếu <Number> — không sinh tag (cần số DB cho địa chỉ/registry)`, opts.source),
    );
    return { tags: [], diagnostics, status: 'SKIPPED' };
  }
  const udtFields = udtFieldsMap(ctx.udts);
  let sections: { name: string; members: SimaticMember[] }[];
  let memoryLayout: MemoryLayoutKind | undefined;
  if (block.kind === 'InstanceDB') {
    const fb = block.instanceOfName !== undefined ? ctx.fbs.get(block.instanceOfName.toLowerCase()) : undefined;
    if (fb === undefined) {
      diagnostics.push(
        smlDiag(
          'SML-W001',
          `InstanceDB '${block.name}' tham chiếu FB '${block.instanceOfName ?? '?'}' không có trong đợt import — bỏ qua, không đoán offset`,
          opts.source,
        ),
      );
      return { tags: [], diagnostics, status: 'SKIPPED' };
    }
    memoryLayout = fb.memoryLayout;
    sections = fb.sections.filter((s) => s.name === 'Input' || s.name === 'Output' || s.name === 'InOut' || s.name === 'Static');
  } else {
    memoryLayout = block.memoryLayout;
    sections = block.sections;
  }
  const expanded: ExpandResult = { decls: [], owners: new Map(), unsupported: [] };
  if (block.kind === 'InstanceDB') {
    const perSection: FieldDecl[][] = [[], [], [], []];
    const names = ['Input', 'Output', 'InOut', 'Static'];
    for (const section of sections) {
      const idx = names.indexOf(section.name);
      if (idx < 0) continue;
      const sub: ExpandResult = { decls: [], owners: new Map(), unsupported: [] };
      expandMembers(section.members, udtFields, [], sub);
      perSection[idx] = sub.decls;
      for (const [k, v] of sub.owners) expanded.owners.set(k, v);
      expanded.unsupported.push(...sub.unsupported);
    }
    const laid = layoutFbDb(perSection);
    return finishDb(block, laid.fields, laid.size, memoryLayout, expanded, opts, diagnostics);
  }
  expandMembers(
    sections.flatMap((s) => s.members),
    udtFields,
    [],
    expanded,
  );
  const laid = layoutDb(expanded.decls);
  return finishDb(block, laid.fields, laid.size, memoryLayout, expanded, opts, diagnostics);
}

function finishDb(
  block: SimaticBlock,
  fields: readonly FieldInfo[],
  size: number,
  memoryLayout: MemoryLayoutKind | undefined,
  expanded: ExpandResult,
  opts: TagGenOptions,
  diagnostics: Diagnostic[],
): DbTagsResult {
  const optimized = memoryLayout === 'Optimized';
  if (expanded.unsupported.length > 0) {
    const names = expanded.unsupported.map((u) => `'${u.member.name}' (${u.reason})`).join(', ');
    if (opts.onUnsupported === 'fail') {
      throw new Error(`dbToTags: DB '${block.name}' có member chưa hỗ trợ ${names} — dừng import (--on-unsupported fail)`);
    }
    if (opts.onUnsupported === 'skip' || !optimized) {
      // skip: bỏ cả DB. stub + DB chuẩn: cũng bỏ cả DB (offset sau member
      // bỏ không tính được — OQ-440).
      diagnostics.push(
        smlDiag(
          'SML-U010',
          `DB '${block.name}' có member chưa hỗ trợ ${names} — bỏ cả DB (--on-unsupported ${opts.onUnsupported}${optimized ? '' : ', DB chuẩn'})`,
          opts.source,
        ),
      );
      return { tags: [], diagnostics, status: 'SKIPPED' };
    }
    // stub + DB optimized: chỉ bỏ member đó, phần còn lại vẫn import.
    diagnostics.push(
      smlDiag(
        'SML-U010',
        `DB '${block.name}' có member chưa hỗ trợ ${names} — bỏ member đó, phần còn lại vẫn import (--on-unsupported stub, DB optimized)`,
        opts.source,
      ),
    );
    // Tính lại layout không có member lỗi: expand lại, bỏ member lỗi.
    // (expandMembers đã bỏ member lỗi khỏi decls nên `fields`/`size` ở đây
    // đã là layout sau khi bỏ — xem ghi chú ở dbToTags.)
  }
  const leaves = leavesFromFieldInfos(fields, []);
  const tags = leavesToTags(leaves, block.name, block.number, optimized, expanded.owners, opts, diagnostics);
  const model: DbModel = {
    name: block.name,
    number: block.number as number,
    kind: block.kind as 'GlobalDB' | 'InstanceDB',
    ...(memoryLayout !== undefined ? { memoryLayout } : {}),
    size,
    leaves,
  };
  return {
    tags,
    diagnostics,
    model,
    status: expanded.unsupported.length > 0 ? 'PARTIAL' : 'OK',
  };
}
