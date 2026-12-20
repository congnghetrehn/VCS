// Nhất quán A/B/C thuần — @vcs/analysis (docs/specs/M6-webapp-spec.md/§7.3,
// P6.1.3; Q1–Q3 anh Tiến chốt A 2026-12-20). Không I/O, không phụ thuộc
// vendor: địa chỉ cấu trúc {area,byte,bit,width}|sym do adapter server
// dựng; chuỗi địa chỉ C chuẩn hóa dự phòng tại đây (IW64 ≡ %IW64, địa
// chỉ lạ → unknown ⚠ CON-W005). Q1 khóa khớp = tên chuẩn hóa (trim, gộp
// khoảng trắng, không phân biệt hoa/thường, GIỮ gạch dưới/chấm phân biệt);
// cặp trùng địa chỉ+kiểu chỉ gợi ý, không tự gộp. Q2 mô tả/đơn vị lệch =
// warning; error cho hiện diện/địa chỉ/kiểu độ rộng/trùng khóa/range đảo.

import type { ConsistencyAddress } from '@vcs/schemas';

/** Khóa khớp Q1: trim + gộp khoảng trắng + hạ hoa; giữ `_`/`.` phân biệt. */
export function normalizeConsistencyKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

const WIDTH_BY_LETTER: Record<string, 8 | 16 | 32 | 64> = { B: 8, W: 16, D: 32, L: 64 };
const LETTER_BY_WIDTH: Record<number, string> = { 8: 'B', 16: 'W', 32: 'D', 64: 'L' };

/**
 * Chuẩn hóa chuỗi địa chỉ (dự phòng cho C và mọi nguồn dạng chuỗi):
 * `%IW64` ≡ `IW64`, `%I0.0`, `DB1.DBW0`/`DBX0.0`/`DBL0`, `sym:...`.
 * Chuỗi lạ → {kind:'unknown'} (⚠, không đoán).
 */
export function parseConsistencyAddress(raw: string): ConsistencyAddress {
  const text = raw.trim();
  if (/^sym:/i.test(text)) {
    const path = text.slice(4).trim();
    return path === '' ? { kind: 'unknown', raw } : { kind: 'sym', path };
  }
  const compact = text.replace(/\s+/g, '').toUpperCase();
  const db = /^DB(\d+)\.DB([XBWDL])(\d+)(?:\.(\d+))?$/.exec(compact);
  if (db !== null) {
    const letter = db[2] as string;
    const byte = Number(db[3]);
    const bitText = db[4];
    if (letter === 'X') {
      if (bitText === undefined || Number(bitText) > 7) return { kind: 'unknown', raw };
      return { kind: 'abs', area: `DB${db[1] as string}`, byte, bit: Number(bitText), width: 1 };
    }
    if (bitText !== undefined) return { kind: 'unknown', raw };
    return {
      kind: 'abs',
      area: `DB${db[1] as string}`,
      byte,
      width: WIDTH_BY_LETTER[letter] as 8 | 16 | 32 | 64,
    };
  }
  const area = /^%?(I|Q|M)([BWDL])?(\d+)(?:\.(\d+))?$/.exec(compact);
  if (area !== null) {
    const letter = area[2];
    const byte = Number(area[3]);
    const bitText = area[4];
    if (letter === undefined) {
      if (bitText === undefined || Number(bitText) > 7) return { kind: 'unknown', raw };
      return { kind: 'abs', area: area[1] as string, byte, bit: Number(bitText), width: 1 };
    }
    if (bitText !== undefined) return { kind: 'unknown', raw };
    return {
      kind: 'abs',
      area: area[1] as string,
      byte,
      width: WIDTH_BY_LETTER[letter] as 8 | 16 | 32 | 64,
    };
  }
  return { kind: 'unknown', raw };
}

/** Dạng hiển thị chuẩn của địa chỉ cấu trúc (`%IW64`, `DB1.DBW0`, `sym:…`). */
export function formatConsistencyAddress(address: ConsistencyAddress): string {
  if (address.kind === 'sym') return `sym:${address.path}`;
  if (address.kind === 'unknown') return address.raw;
  const isDb = address.area.startsWith('DB');
  if (address.width === 1) {
    return isDb
      ? `${address.area}.DBX${String(address.byte)}.${String(address.bit ?? 0)}`
      : `%${address.area}${String(address.byte)}.${String(address.bit ?? 0)}`;
  }
  const letter = LETTER_BY_WIDTH[address.width] as string;
  return isDb
    ? `${address.area}.DB${letter}${String(address.byte)}`
    : `%${address.area}${letter}${String(address.byte)}`;
}

export type ConsistencyTypeKind = 'bool' | 'signed' | 'unsigned' | 'float' | 'time' | 'string';

export interface NormalizedConsistencyType {
  /** Tên kiểu chuẩn (DataType) khi nhận diện được. */
  canonical?: string;
  /** Độ rộng bit; String không có độ rộng cố định. */
  width?: number;
  kind?: ConsistencyTypeKind;
  known: boolean;
}

const TYPE_TABLE: Record<string, { canonical: string; width?: number; kind: ConsistencyTypeKind }> = {
  bool: { canonical: 'Bool', width: 1, kind: 'bool' },
  boolean: { canonical: 'Bool', width: 1, kind: 'bool' },
  bit: { canonical: 'Bool', width: 1, kind: 'bool' },
  byte: { canonical: 'Byte', width: 8, kind: 'unsigned' },
  sint: { canonical: 'SInt', width: 8, kind: 'signed' },
  int8: { canonical: 'SInt', width: 8, kind: 'signed' },
  usint: { canonical: 'USInt', width: 8, kind: 'unsigned' },
  uint8: { canonical: 'USInt', width: 8, kind: 'unsigned' },
  word: { canonical: 'Word', width: 16, kind: 'unsigned' },
  uint: { canonical: 'UInt', width: 16, kind: 'unsigned' },
  uint16: { canonical: 'UInt', width: 16, kind: 'unsigned' },
  int: { canonical: 'Int', width: 16, kind: 'signed' },
  int16: { canonical: 'Int', width: 16, kind: 'signed' },
  dword: { canonical: 'DWord', width: 32, kind: 'unsigned' },
  udint: { canonical: 'UDInt', width: 32, kind: 'unsigned' },
  uint32: { canonical: 'UDInt', width: 32, kind: 'unsigned' },
  dint: { canonical: 'DInt', width: 32, kind: 'signed' },
  int32: { canonical: 'DInt', width: 32, kind: 'signed' },
  real: { canonical: 'Real', width: 32, kind: 'float' },
  float: { canonical: 'Real', width: 32, kind: 'float' },
  float32: { canonical: 'Real', width: 32, kind: 'float' },
  single: { canonical: 'Real', width: 32, kind: 'float' },
  lreal: { canonical: 'LReal', width: 64, kind: 'float' },
  double: { canonical: 'LReal', width: 64, kind: 'float' },
  float64: { canonical: 'LReal', width: 64, kind: 'float' },
  time: { canonical: 'Time', width: 32, kind: 'time' },
  string: { canonical: 'String', kind: 'string' },
};

/**
 * Chuẩn hóa kiểu theo độ rộng/dấu (alias tường minh cho chuỗi C:
 * int16→Int, float→Real…; kiểu lạ → known:false ⚠ CON-W005, không đoán).
 */
export function normalizeConsistencyType(raw: string): NormalizedConsistencyType {
  const key = raw.trim().toLowerCase().replace(/[\s_-]+/g, '');
  const hit = TYPE_TABLE[key];
  if (hit === undefined) return { known: false };
  return {
    canonical: hit.canonical,
    ...(hit.width !== undefined ? { width: hit.width } : {}),
    kind: hit.kind,
    known: true,
  };
}

/**
 * Alias đơn vị TƯỜNG MINH (Q2): degC→°C, m3/h→m³/h…; KHÔNG quy đổi
 * vật lý (kPa ≠ bar). Đơn vị lạ giữ nguyên (so phân biệt hoa/thường).
 */
const UNIT_ALIASES: Record<string, string> = {
  degc: '°C',
  '°c': '°C',
  degf: '°F',
  '°f': '°F',
  'm3/h': 'm³/h',
  'm^3/h': 'm³/h',
  'm³/h': 'm³/h',
  percent: '%',
  bar: 'bar',
  kpa: 'kPa',
  pa: 'Pa',
  mpa: 'MPa',
  a: 'A',
  ma: 'mA',
  v: 'V',
  kv: 'kV',
  kw: 'kW',
  hz: 'Hz',
  rpm: 'rpm',
  'l/min': 'l/min',
  'kg/h': 'kg/h',
  't/h': 't/h',
  mm: 'mm',
  m: 'm',
  kg: 'kg',
};

export function normalizeConsistencyUnit(raw: string): string {
  const text = raw.trim().replace(/\s+/g, ' ');
  return UNIT_ALIASES[text.toLowerCase()] ?? text;
}

/** Token mô tả sau bỏ dấu tiếng Việt + hạ hoa (Q2: Jaccard sau bỏ dấu). */
export function descriptionTokens(text: string): Set<string> {
  const stripped = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
  return new Set(stripped.match(/[a-z0-9]+/g) ?? []);
}

/** Độ giống Jaccard của hai mô tả (tập token); cả hai rỗng → 1. */
export function descriptionSimilarity(a: string, b: string): number {
  const ta = descriptionTokens(a);
  const tb = descriptionTokens(b);
  if (ta.size === 0 && tb.size === 0) return 1;
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const token of ta) if (tb.has(token)) inter += 1;
  return inter / (ta.size + tb.size - inter);
}
