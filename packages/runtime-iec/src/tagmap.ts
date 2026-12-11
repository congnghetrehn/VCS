// Ánh xạ tag ↔ địa chỉ — @vcs/runtime-iec (M1 §10, A12, P1.4).
// Parser địa chỉ ở đây là bản sao nhỏ của `vendor-siemens` `parseAddress`
// (P1.1) — runtime-iec không import được vendor-siemens (dep-cruiser
// `runtime-iec-deps`), nên giữ hai bản + cross-test bắt lệch (OQ-137,
// tiền lệ P0.8 TYPE_RANGES cross-test). Khác biệt có chủ ý so với P1.1:
// bit → width 8 (quy ước IR, P1.3 lệch #4 — P1.1 dùng width 1); sai cú
// pháp/không tìm thấy → throw `RangeError` nêu ref (không phải Error chung);
// kiểu mặc định cho địa chỉ trần theo OQ-110 (bit→Bool, 8→Byte, 16→Int,
// 32→DInt); thêm chữ `L` cho LReal 64-bit (`%ML10`, `DB1.DBL4`) vì
// canonical cần phân biệt `%MD10` (DInt) với LReal cùng byte — dạng này
// KHÔNG có trong `parseAddress` nên cross-test loại trừ nó.

import type { TagDef, TagValue } from '@vcs/schemas';
import type { IrDb, IrField, PrimitiveType } from './ir.js';
import type { FieldInfo } from './layout.js';
import { sizeOf } from './types.js';

/** Một tag đã phân giải thành vị trí trong bộ nhớ PLC. */
export interface TagAddr {
  area: 'I' | 'Q' | 'M' | 'DB';
  byte: number;
  bit?: number;
  db?: number;
  type: PrimitiveType;
}

/** Ánh xạ tên tag → địa chỉ; key = tên tag giữ nguyên case. */
export type TagAddressMap = ReadonlyMap<string, TagAddr>;

export type ParsedRef =
  | { k: 'abs'; area: 'I' | 'Q' | 'M'; byte: number; bit?: number; width: 8 | 16 | 32 | 64; type: PrimitiveType }
  | { k: 'absDb'; db: number; byte: number; bit?: number; width: 8 | 16 | 32 | 64; type: PrimitiveType }
  | { k: 'dbField'; db: string; path: string[] }
  | { k: 'tag'; name: string };

// --- C2: symbolic DB (P5.7) ---

/** Một lá của cây field DB — đường dẫn dotted + offset trong DB. */
export interface SymbolicLeaf {
  /** Đường dẫn từ gốc DB: `['Motor', 'Speed']` hoặc `['Samples[0]']`. */
  path: string[];
  byteOffset: number;
  bitOffset?: number;
  type: PrimitiveType;
}

/** Một DB đã biết layout (số TIA + các lá) — nguồn phân giải `sym:`. */
export interface SymbolicDbDef {
  name: string;
  /** Số DB theo TIA (vd DB_Config = 1) — KHÔNG phải số theo thứ tự id. */
  number: number;
  leaves: SymbolicLeaf[];
}

/** Dựng địa chỉ symbolic: `sym:"DB_Motor_Inst"."Start"`. */
export function symbolicAddress(db: string, path: readonly string[]): string {
  return `sym:"${db}"${path.map((p) => `."${p}"`).join('')}`;
}

/**
 * Parse `sym:"DB"."field"[."sub"]` → `[DB, field, sub]` (dấu `.` trong
 * ngoặc kép thuộc về tên). Sai cú pháp / không phải `sym:` → `undefined`.
 */
export function parseSymbolicAddress(address: string): string[] | undefined {
  const trimmed = address.trim();
  const m = /^sym:/i.exec(trimmed);
  if (m === null) return undefined;
  const rest = trimmed.slice(m[0].length);
  if (rest === '') return undefined;
  const segments: string[] = [];
  let i = 0;
  while (i < rest.length) {
    if (rest[i] !== '"') return undefined;
    const close = rest.indexOf('"', i + 1);
    if (close < 0) return undefined;
    const seg = rest.slice(i + 1, close);
    if (seg === '') return undefined;
    segments.push(seg);
    i = close + 1;
    if (i === rest.length) break;
    if (rest[i] !== '.') return undefined;
    i += 1;
    if (i === rest.length) return undefined;
  }
  return segments.length > 0 ? segments : undefined;
}

function symbolicRegistry(dbs: readonly SymbolicDbDef[]): Map<string, { db: number; leaf: SymbolicLeaf }> {
  const reg = new Map<string, { db: number; leaf: SymbolicLeaf }>();
  for (const db of dbs) {
    for (const leaf of db.leaves) {
      reg.set(`${db.name}.${leaf.path.join('.')}`.toLowerCase(), { db: db.number, leaf });
    }
  }
  return reg;
}

/**
 * Các lá của cây `FieldInfo` (layoutDb/layoutFbDb/layoutStruct): offset
 * của field lồng là TUYỆT ĐỐI trong DB gốc; chỉ phần tử array-of-struct
 * mới có offset tương đối (tính từ đầu phần tử) nên cần `baseByte`.
 * Array hiển thị theo `lo + i`; Bool gói bit (phần tử i ở bit i của mảng).
 */
export function leavesFromFieldInfos(
  fields: readonly FieldInfo[],
  path: readonly string[],
  baseByte = 0,
): SymbolicLeaf[] {
  const out: SymbolicLeaf[] = [];
  for (const f of fields) {
    const p = [...path, f.name];
    if (f.type.kind === 'struct') {
      out.push(...leavesFromFieldInfos(f.fields ?? [], p, baseByte));
      continue;
    }
    if (f.type.kind === 'array') {
      const elem = f.elem;
      if (elem === undefined) {
        throw new Error(`leavesFromFieldInfos: array '${f.name}' thiếu elem info`);
      }
      const count = f.count ?? f.type.hi - f.type.lo + 1;
      if (elem.type.kind === 'struct') {
        const elemSize = elem.size;
        for (let j = 0; j < count; j += 1) {
          const elemPath = [...path, `${f.name}[${String(f.type.lo + j)}]`];
          out.push(...leavesFromFieldInfos(elem.fields ?? [], elemPath, baseByte + f.byteOffset + j * elemSize));
        }
        continue;
      }
      if (elem.type.kind === 'elem' && elem.type.type === 'Bool') {
        for (let j = 0; j < count; j += 1) {
          out.push({
            path: [...path, `${f.name}[${String(f.type.lo + j)}]`],
            byteOffset: baseByte + f.byteOffset + (j >> 3),
            bitOffset: j & 7,
            type: 'Bool',
          });
        }
        continue;
      }
      if (elem.type.kind === 'array') {
        // Mảng lồng: mỗi phần tử là một mảng con — đệ quy theo phần tử.
        const elemSize = elem.size;
        for (let j = 0; j < count; j += 1) {
          out.push(
            ...leavesFromFieldInfos(
              [{ ...elem, name: `${f.name}[${String(f.type.lo + j)}]`, byteOffset: baseByte + f.byteOffset + j * elemSize }],
              path,
              0,
            ),
          );
        }
        continue;
      }
      if (elem.type.type === 'String') {
        // layoutDb đã chặn String ở layout time; tới đây là bất biến bị phá.
        throw new Error(`leavesFromFieldInfos: array '${f.name}' chứa String chưa hỗ trợ`);
      }
      const elemSize = elem.size;
      for (let j = 0; j < count; j += 1) {
        out.push({
          path: [...path, `${f.name}[${String(f.type.lo + j)}]`],
          byteOffset: baseByte + f.byteOffset + j * elemSize,
          type: elem.type.type,
        });
      }
      continue;
    }
    if (f.type.type === 'String') {
      // layoutDb đã chặn String ở layout time; tới đây là bất biến bị phá.
      throw new Error(`leavesFromFieldInfos: field '${f.name}' kiểu String chưa hỗ trợ`);
    }
    out.push({
      path: p,
      byteOffset: baseByte + f.byteOffset,
      ...(f.bitOffset !== undefined ? { bitOffset: f.bitOffset } : {}),
      type: f.type.type,
    });
  }
  return out;
}

/**
 * Các lá của cây `IrField`: offset của field lồng là TƯƠNG ĐỐI với đầu
 * struct/phần tử cha nên cộng dồn `baseByte`. Array struct: kích thước
 * phần tử = `f.size / count`; array nguyên thủy: `sizeOf(elem)`.
 */
export function leavesFromIrFields(
  fields: readonly IrField[],
  path: readonly string[],
  baseByte = 0,
): SymbolicLeaf[] {
  const out: SymbolicLeaf[] = [];
  for (const f of fields) {
    const p = [...path, f.name];
    const absByte = baseByte + f.byteOffset;
    const t = f.type;
    if (typeof t === 'object' && t.kind === 'struct') {
      out.push(...leavesFromIrFields(t.fields, p, absByte));
      continue;
    }
    if (typeof t === 'object') {
      const count = t.hi - t.lo + 1;
      const elem = t.elem;
      if (typeof elem === 'object' && elem.kind === 'struct') {
        const elemSize = f.size / count;
        for (let j = 0; j < count; j += 1) {
          out.push(
            ...leavesFromIrFields(
              elem.fields,
              [...path, `${f.name}[${String(t.lo + j)}]`],
              absByte + j * elemSize,
            ),
          );
        }
        continue;
      }
      if (elem === 'Bool') {
        for (let j = 0; j < count; j += 1) {
          out.push({
            path: [...path, `${f.name}[${String(t.lo + j)}]`],
            byteOffset: absByte + (j >> 3),
            bitOffset: j & 7,
            type: 'Bool',
          });
        }
        continue;
      }
      if (typeof elem === 'object') {
        // Mảng lồng: mỗi phần tử là một mảng con — đệ quy theo phần tử.
        const elemSize = f.size / count;
        for (let j = 0; j < count; j += 1) {
          out.push(
            ...leavesFromIrFields(
              [{ name: `${f.name}[${String(t.lo + j)}]`, type: elem, byteOffset: absByte + j * elemSize, size: elemSize }],
              path,
              0,
            ),
          );
        }
        continue;
      }
      const elemSize = sizeOf(elem);
      if (elemSize === undefined) {
        throw new Error(`leavesFromIrFields: array '${f.name}' có elem không rõ kích thước`);
      }
      for (let j = 0; j < count; j += 1) {
        out.push({
          path: [...path, `${f.name}[${String(t.lo + j)}]`],
          byteOffset: absByte + j * elemSize,
          type: elem,
        });
      }
      continue;
    }
    out.push({
      path: p,
      byteOffset: absByte,
      ...(f.bitOffset !== undefined ? { bitOffset: f.bitOffset } : {}),
      type: t,
    });
  }
  return out;
}

/**
 * Dựng registry symbolic từ program IR: mỗi DB lấy số TIA từ `dbNumbers`
 * (key = tên DB lowercase). DB thiếu số → throw (không đoán số).
 */
export function symbolicDbsFromProgram(
  program: { dbs: readonly IrDb[] },
  dbNumbers: ReadonlyMap<string, number>,
): SymbolicDbDef[] {
  const defs: SymbolicDbDef[] = [];
  for (const db of program.dbs) {
    const number = dbNumbers.get(db.name.toLowerCase());
    if (number === undefined) {
      throw new Error(`symbolicDbsFromProgram: DB '${db.name}' không có số trong map (cần số TIA)`);
    }
    defs.push({ name: db.name, number, leaves: leavesFromIrFields(db.fields, []) });
  }
  return defs;
}

// --- /C2 ---

const LETTER_WIDTH: Record<string, 8 | 16 | 32 | 64> = { B: 8, W: 16, D: 32, L: 64 };

function typeForWidth(width: 8 | 16 | 32 | 64, bit: boolean): PrimitiveType {
  if (bit) return 'Bool';
  switch (width) {
    case 8:
      return 'Byte';
    case 16:
      return 'Int';
    case 32:
      return 'DInt';
    case 64:
      return 'LReal';
  }
}

function failRange(ref: string, reason: string): never {
  throw new RangeError(`parsePlcRef: ref '${ref}' không hợp lệ (${reason})`);
}

interface AbsParts {
  area: 'I' | 'Q' | 'M';
  byte: number;
  bit?: number;
  width: 8 | 16 | 32 | 64;
}

/** Parse `%I0.0` / `%IB10` / `%IW64` / `%ID20` / `%ML10` (có/không có `%`,
 * chữ thường chuẩn hóa hoa, trim — cùng quy ước P1.1 OQ-085). */
function parseAreaRef(ref: string): AbsParts {
  const upper = ref.trim().toUpperCase();
  const m = /^%?(I|Q|M)([BWDL])?(\d+)(?:\.(\d+))?$/.exec(upper);
  if (m === null) failRange(ref, 'dạng phải là %I/%Q/%M<b>.<bit> / %IB/%IW/%ID/%ML<b>');
  const area = m[1] as 'I' | 'Q' | 'M';
  const letter = m[2];
  const byte = Number(m[3]);
  const bitText = m[4];
  if (letter === undefined) {
    if (bitText === undefined) failRange(ref, 'thiếu số bit (dạng %I<b>.<bit>)');
    const bit = Number(bitText);
    if (bit < 0 || bit > 7) failRange(ref, 'bit phải 0..7');
    return { area, byte, bit, width: 8 };
  }
  if (bitText !== undefined) {
    failRange(ref, `dạng %${letter} không có phần bit (chỉ dạng bit mới có .<bit>)`);
  }
  return { area, byte, width: LETTER_WIDTH[letter] as 8 | 16 | 32 | 64 };
}

interface DbParts {
  db: number;
  byte: number;
  bit?: number;
  width: 8 | 16 | 32 | 64;
}

/** Parse `DB<n>.DBX<b>.<bit>` / `DBB` / `DBW` / `DBD` / `DBL` (P1.1). */
function parseDbRef(ref: string): DbParts {
  const upper = ref.trim().toUpperCase();
  if (upper.startsWith('%DB')) failRange(ref, 'địa chỉ DB không có tiền tố %');
  const m = /^DB(\d+)\.DB([XBWDL])(\d+)(?:\.(\d+))?$/.exec(upper);
  if (m === null) {
    failRange(ref, 'dạng DB phải là DB<n>.DBX<b>.<bit> / DBB<b> / DBW<b> / DBD<b> / DBL<b>');
  }
  const db = Number(m[1]);
  if (db === 0) failRange(ref, 'DB0 không phải DB người dùng');
  const letter = m[2] as string;
  const byte = Number(m[3]);
  const bitText = m[4];
  if (letter === 'X') {
    if (bitText === undefined) failRange(ref, 'DBX thiếu số bit (dạng DB<n>.DBX<b>.<bit>)');
    const bit = Number(bitText);
    if (bit < 0 || bit > 7) failRange(ref, 'bit phải 0..7');
    return { db, byte, bit, width: 8 };
  }
  if (bitText !== undefined) {
    failRange(ref, `DB${letter} không có phần bit (chỉ DBX mới có bit)`);
  }
  return { db, byte, width: LETTER_WIDTH[letter] as 8 | 16 | 32 | 64 };
}

/** Parse một địa chỉ TagDef (`%I0.0`, `%MW10`, `DB1.DBW4`, `sym:"DB"."f"`)
 * thành TagAddr; `sym:` phân giải qua registry (thiếu registry/entry hoặc
 * sai cú pháp → throw, không đoán offset). */
function parseTagAddress(
  address: string,
  type: PrimitiveType,
  registry?: ReadonlyMap<string, { db: number; leaf: SymbolicLeaf }>,
): TagAddr {
  const trimmed = address.trim();
  if (/^sym:/i.test(trimmed)) {
    const segments = parseSymbolicAddress(trimmed);
    if (segments === undefined || segments.length < 2) {
      throw new Error(`TagAddressMap: địa chỉ sym: '${address}' sai cú pháp (dạng sym:"DB"."field"[."sub"])`);
    }
    if (registry === undefined) {
      throw new Error(`TagAddressMap: địa chỉ sym: '${address}' không có trong registry (chưa nạp DB symbols)`);
    }
    const hit = registry.get(segments.join('.').toLowerCase());
    if (hit === undefined) {
      throw new Error(`TagAddressMap: địa chỉ sym: '${address}' không có trong registry (DB/field chưa import)`);
    }
    return {
      area: 'DB',
      byte: hit.leaf.byteOffset,
      ...(hit.leaf.bitOffset !== undefined ? { bit: hit.leaf.bitOffset } : {}),
      db: hit.db,
      type,
    };
  }
  const upper = trimmed.toUpperCase();
  if (upper.startsWith('DB') || upper.startsWith('%DB')) {
    const parts = parseDbRef(address);
    return {
      area: 'DB',
      byte: parts.byte,
      ...(parts.bit !== undefined ? { bit: parts.bit } : {}),
      db: parts.db,
      type,
    };
  }
  const parts = parseAreaRef(address);
  return {
    area: parts.area,
    byte: parts.byte,
    ...(parts.bit !== undefined ? { bit: parts.bit } : {}),
    type,
  };
}

export interface BuildTagAddressMapOptions {
  /** Registry DB symbols (từ `symbolicDbsFromProgram`) — bắt buộc nếu có tag `sym:`. */
  symbolicDbs?: readonly SymbolicDbDef[];
}

/**
 * Dựng map từ TagDef: dùng `address` + `type` đã khai báo (không diễn giải
 * lại kiểu theo OQ-110 — tag khai báo kiểu tường minh). Tên tag trùng
 * (đúng case) → throw ồn ào. Tag `sym:` phân giải qua `opts.symbolicDbs`.
 */
export function buildTagAddressMap(
  tags: readonly TagDef[],
  opts?: BuildTagAddressMapOptions,
): TagAddressMap {
  const map = new Map<string, TagAddr>();
  const registry = opts?.symbolicDbs !== undefined ? symbolicRegistry(opts.symbolicDbs) : undefined;
  for (const tag of tags) {
    if (map.has(tag.name)) {
      throw new Error(`TagAddressMap: trùng tên tag '${tag.name}'`);
    }
    map.set(tag.name, parseTagAddress(tag.address, tag.type as PrimitiveType, registry));
  }
  return map;
}

/**
 * Parse một ref: `%I0.0`, `%MW10`, `%MD0`, `%Q0.0`, `%M0.0`, `DB1.DBW4`,
 * `DB1.DBX0.0`, `"DB_Name".field[.sub]`, `sym:"DB".field` (→ tên tag
 * dotted), tên tag symbolic (tra map). `#name` → throw; `sym:` sai cú
 * pháp/không tìm thấy tag → `RangeError` nêu ref.
 */
export function parsePlcRef(ref: string, tagMap: TagAddressMap): ParsedRef {
  const trimmed = ref.trim();
  if (trimmed === '') failRange(ref, 'chuỗi rỗng');
  if (trimmed.startsWith('#')) {
    throw new RangeError(`parsePlcRef: ref '${ref}' dùng #name — dùng tên tag hoặc địa chỉ tuyệt đối`);
  }
  if (/^sym:/i.test(trimmed)) {
    const segments = parseSymbolicAddress(trimmed);
    if (segments === undefined || segments.length < 2) {
      failRange(ref, 'dạng sym: phải là sym:"DB"."field"[."sub"]');
    }
    const dotted = segments.join('.');
    if (tagMap.has(dotted)) {
      return { k: 'tag', name: dotted };
    }
    const lower = dotted.toLowerCase();
    for (const key of tagMap.keys()) {
      if (key.toLowerCase() === lower) {
        return { k: 'tag', name: key };
      }
    }
    failRange(ref, `không tìm thấy tag sym: '${dotted}'`);
  }
  if (trimmed.startsWith('"')) {
    const close = trimmed.indexOf('"', 1);
    if (close < 0) failRange(ref, 'thiếu dấu " đóng tên DB');
    const db = trimmed.slice(1, close);
    const rest = trimmed.slice(close + 1);
    if (!rest.startsWith('.') || rest.length < 2) {
      failRange(ref, 'dạng phải là "DB".field[.sub]');
    }
    const path = rest.slice(1).split('.');
    if (path.some((p) => p === '')) failRange(ref, 'tên field rỗng');
    return { k: 'dbField', db, path };
  }
  const upper = trimmed.toUpperCase();
  // Tên tag symbolic tra TRƯỚC khi parse địa chỉ: tên như 'DB1_VAL' bắt
  // đầu bằng 'DB' nhưng là tag, không phải ref DB ('DB1.DBW4' vẫn về
  // nhánh DB vì chứa '.' nên không phải tên tag).
  if (tagMap.has(trimmed)) {
    return { k: 'tag', name: trimmed };
  }
  if (upper.startsWith('DB') || upper.startsWith('%DB')) {
    const parts = parseDbRef(trimmed);
    return {
      k: 'absDb',
      db: parts.db,
      byte: parts.byte,
      ...(parts.bit !== undefined ? { bit: parts.bit } : {}),
      width: parts.width,
      type: typeForWidth(parts.width, parts.bit !== undefined),
    };
  }
  if (/^%?([IQM])/i.test(trimmed)) {
    const parts = parseAreaRef(trimmed);
    return {
      k: 'abs',
      area: parts.area,
      byte: parts.byte,
      ...(parts.bit !== undefined ? { bit: parts.bit } : {}),
      width: parts.width,
      type: typeForWidth(parts.width, parts.bit !== undefined),
    };
  }
  // Tên tag symbolic — tra map (giữ nguyên case).
  if (!tagMap.has(trimmed)) {
    throw new RangeError(`parsePlcRef: không tìm thấy tag hoặc địa chỉ '${ref}'`);
  }
  return { k: 'tag', name: trimmed };
}

function letterForWidth(width: 8 | 16 | 32 | 64): 'B' | 'W' | 'D' | 'L' {
  switch (width) {
    case 8:
      return 'B';
    case 16:
      return 'W';
    case 32:
      return 'D';
    case 64:
      return 'L';
  }
}

function absString(area: 'I' | 'Q' | 'M', byte: number, bit: number | undefined, width: 8 | 16 | 32 | 64): string {
  if (bit !== undefined) return `%${area}${String(byte)}.${String(bit)}`;
  return `%${area}${letterForWidth(width)}${String(byte)}`;
}

function absDbString(db: number, byte: number, bit: number | undefined, width: 8 | 16 | 32 | 64): string {
  if (bit !== undefined) return `DB${String(db)}.DBX${String(byte)}.${String(bit)}`;
  return `DB${String(db)}.DB${letterForWidth(width)}${String(byte)}`;
}

function widthForType(type: PrimitiveType): 8 | 16 | 32 | 64 {
  switch (type) {
    case 'Bool':
      return 8;
    case 'Byte':
    case 'SInt':
    case 'USInt':
      return 8;
    case 'Word':
    case 'UInt':
    case 'Int':
      return 16;
    case 'DWord':
    case 'UDInt':
    case 'DInt':
    case 'Time':
      return 32;
    case 'Real':
      return 32;
    case 'LReal':
      return 64;
  }
}

/**
 * Chuẩn hóa mọi dạng ref về một key (OQ-142 — force bằng tên tag và bằng
 * địa chỉ là cùng một force; `%MB10` ≠ `%MW10` vì khác width). Dạng chuẩn:
 * abs → `%I0.0`/`%MW10`, absDb → `DB1.DBW4`, dbField → `"DB".field`,
 * tag → dạng abs tương ứng (tra map; không có trong map → throw).
 */
export function canonicalRef(parsed: ParsedRef, tagMap: TagAddressMap): string {
  switch (parsed.k) {
    case 'abs':
      return absString(parsed.area, parsed.byte, parsed.bit, parsed.width);
    case 'absDb':
      return absDbString(parsed.db, parsed.byte, parsed.bit, parsed.width);
    case 'dbField':
      return `"${parsed.db}".${parsed.path.join('.')}`;
    case 'tag': {
      const addr = tagMap.get(parsed.name);
      if (addr === undefined) {
        throw new RangeError(`canonicalRef: không tìm thấy tag '${parsed.name}'`);
      }
      if (addr.area === 'DB') {
        return absDbString(addr.db as number, addr.byte, addr.bit, widthForType(addr.type));
      }
      return absString(addr.area, addr.byte, addr.bit, widthForType(addr.type));
    }
  }
}

/** Giá trị mặc định của một tag theo kiểu (dùng khi latch/output thiếu). */
export function defaultTagValue(type: PrimitiveType): TagValue {
  return type === 'Bool' ? false : 0;
}
