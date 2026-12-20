// Nhất quán A/B/C thuần — @vcs/analysis (docs/specs/M6-webapp-spec.md/§7.3,
// P6.1.3; Q1–Q3 anh Tiến chốt A 2026-12-20). Không I/O, không phụ thuộc
// vendor: địa chỉ cấu trúc {area,byte,bit,width}|sym do adapter server
// dựng; chuỗi địa chỉ C chuẩn hóa dự phòng tại đây (IW64 ≡ %IW64, địa
// chỉ lạ → unknown ⚠ CON-W005). Q1 khóa khớp = tên chuẩn hóa (trim, gộp
// khoảng trắng, không phân biệt hoa/thường, GIỮ gạch dưới/chấm phân biệt);
// cặp trùng địa chỉ+kiểu chỉ gợi ý, không tự gộp. Q2 mô tả/đơn vị lệch =
// warning; error cho hiện diện/địa chỉ/kiểu độ rộng/trùng khóa/range đảo.

import {
  CON_CATALOG,
  diag,
  type ConsistencyAddress,
  type ConsistencyCell,
  type ConsistencyEntity,
  type ConsistencyEquipment,
  type ConsistencyFinding,
  type ConsistencyResult,
  type ConsistencyRow,
  type ConsistencySetId,
} from '@vcs/schemas';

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

// --- Khớp + so sánh (commit 2) -------------------------------------------

export interface ConsistencyInput {
  A?: readonly ConsistencyEntity[];
  B?: readonly ConsistencyEntity[];
  C?: readonly ConsistencyEntity[];
  /** Tập có mặt trong dự án (mặc định: mảng được cấp và không rỗng).
   * Tập vắng mặt hẳn (chưa có plc/import, chưa nguồn SCADA) không kiểm
   * hiện diện — ô ma trận 'absent', không báo thiếu hàng loạt. */
  present?: Partial<Record<ConsistencySetId, boolean>>;
  /** F: equipment.yaml rút gọn (CON-W006 + range/đơn vị instrument). */
  equipment?: readonly ConsistencyEquipment[];
}

const SETS: readonly ConsistencySetId[] = ['A', 'B', 'C'];
/** Dung sai so range (Q2). */
export const CONSISTENCY_RANGE_TOLERANCE = 1e-9;
/** Ngưỡng Jaccard mô tả (Q2): < 0,5 → CON-W004. */
export const CONSISTENCY_DESCRIPTION_THRESHOLD = 0.5;

function entityValue(e: ConsistencyEntity): string {
  const parts: string[] = [];
  if (e.type !== undefined) parts.push(e.type);
  if (e.address !== undefined) parts.push(formatConsistencyAddress(e.address));
  else if (e.addressRaw !== undefined) parts.push(e.addressRaw);
  if (e.engMin !== undefined || e.engMax !== undefined) {
    parts.push(`${e.engMin !== undefined ? String(e.engMin) : '?'}..${e.engMax !== undefined ? String(e.engMax) : '?'}`);
  }
  if (e.unit !== undefined) parts.push(e.unit);
  if (e.origin !== undefined) parts.push(`[${e.origin}]`);
  return parts.join(' ');
}

function valuesOf(
  first: Partial<Record<ConsistencySetId, ConsistencyEntity>>,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const set of SETS) {
    const e = first[set];
    if (e !== undefined) values[set] = entityValue(e);
  }
  return values;
}

/**
 * Kiểm nhất quán A/B/C (+F) thuần, tất định: hàng sắp theo khóa chuẩn
 * hóa, phát hiện sắp theo (khóa, mã). Mỗi loại sai khác tối đa một
 * phát hiện/hàng (trừ trùng khóa theo từng tập) để danh sách thay đổi
 * xuất ra đọc được: 1 hàng CSV/XLSX = 1 finding.
 */
export function checkConsistency(input: ConsistencyInput): ConsistencyResult {
  const bySet: Record<ConsistencySetId, readonly ConsistencyEntity[]> = {
    A: input.A ?? [],
    B: input.B ?? [],
    C: input.C ?? [],
  };
  const present: Record<ConsistencySetId, boolean> = {
    A: input.present?.A ?? bySet.A.length > 0,
    B: input.present?.B ?? bySet.B.length > 0,
    C: input.present?.C ?? bySet.C.length > 0,
  };
  const equipment = input.equipment ?? [];

  // Gom theo khóa Q1.
  interface Bucket {
    key: string;
    name: string;
    entities: Record<ConsistencySetId, ConsistencyEntity[]>;
  }
  const buckets = new Map<string, Bucket>();
  for (const set of SETS) {
    for (const e of bySet[set]) {
      const key = normalizeConsistencyKey(e.name);
      let bucket = buckets.get(key);
      if (bucket === undefined) {
        bucket = { key, name: e.name, entities: { A: [], B: [], C: [] } };
        buckets.set(key, bucket);
      }
      bucket.entities[set].push(e);
    }
  }
  const sorted = [...buckets.values()].sort((a, b) => (a.key < b.key ? -1 : 1));

  const assignedTags = new Set<string>();
  for (const eq of equipment) {
    for (const tag of eq.signalTags) assignedTags.add(normalizeConsistencyKey(tag));
  }
  const equipmentByKey = new Map(equipment.map((eq) => [normalizeConsistencyKey(eq.id), eq]));

  const rows: ConsistencyRow[] = [];
  const standalone: ConsistencyFinding[] = [];

  for (const bucket of sorted) {
    const first: Partial<Record<ConsistencySetId, ConsistencyEntity>> = {};
    for (const set of SETS) {
      const e = bucket.entities[set][0];
      if (e !== undefined) first[set] = e;
    }
    const presentSets = SETS.filter((s) => present[s]);
    const inSets = SETS.filter((s) => first[s] !== undefined);
    const findings: ConsistencyFinding[] = [];
    const add = (
      code: string,
      sets: ConsistencySetId[],
      message: string,
      values: Record<string, string> = valuesOf(first),
    ): void => {
      findings.push({
        code,
        severity: code.includes('-E') ? 'error' : 'warning',
        key: bucket.key,
        name: bucket.name,
        sets,
        message,
        values,
      });
    };

    // Trùng khóa trong từng tập (C: kể cả trùng giữa các nguồn SCADA).
    for (const set of SETS) {
      const list = bucket.entities[set];
      if (list.length > 1) {
        add(
          'CON-E004',
          [set],
          `'${bucket.name}' trùng khóa '${bucket.key}' ${String(list.length)} lần trong tập ${set}` +
            ` (${list.map((e) => e.origin ?? e.name).join(', ')})`,
          { [set]: list.map(entityValue).join(' | ') },
        );
      }
    }

    // Hiện diện chéo: chỉ với tập có mặt trong dự án.
    const missingSets = presentSets.filter((s) => first[s] === undefined);
    if (missingSets.length > 0 && inSets.length > 0) {
      add(
        'CON-E001',
        presentSets,
        `'${bucket.name}' có ở ${inSets.join('/')} nhưng thiếu ở ${missingSets.join('/')}`,
      );
    }

    // Địa chỉ: so vị trí tuyệt đối; sym/unknown/thiếu → W005 gộp lý do.
    const reasons: string[] = [];
    const absAddresses: Array<{ set: ConsistencySetId; address: Extract<ConsistencyAddress, { kind: 'abs' }> }> = [];
    for (const set of inSets) {
      const e = first[set] as ConsistencyEntity;
      if (e.address === undefined) {
        reasons.push(`${set} thiếu địa chỉ`);
      } else if (e.address.kind === 'unknown') {
        reasons.push(`${set} địa chỉ lạ '${e.address.raw}'`);
      } else if (e.address.kind === 'sym') {
        if (inSets.length > 1) {
          reasons.push(`${set} địa chỉ symbolic ${formatConsistencyAddress(e.address)} không so địa chỉ tuyệt đối`);
        }
      } else {
        absAddresses.push({ set, address: e.address });
      }
      if (e.type === undefined) {
        reasons.push(`${set} thiếu kiểu`);
      } else if (!normalizeConsistencyType(e.type).known) {
        reasons.push(`${set} kiểu lạ '${e.type}'`);
      }
    }
    if (reasons.length > 0) {
      add('CON-W005', inSets, `'${bucket.name}': ${reasons.join('; ')}`);
    }

    // Kiểu: độ rộng khác → E003; cùng độ rộng khác dấu/loại → W001.
    const types = inSets
      .map((set) => ({ set, raw: (first[set] as ConsistencyEntity).type }))
      .filter((t): t is { set: ConsistencySetId; raw: string } => t.raw !== undefined)
      .map((t) => ({ ...t, norm: normalizeConsistencyType(t.raw) }))
      .filter((t) => t.norm.known);
    let typeWidthDiffers = false;
    if (types.length > 1) {
      const canonicals = new Set(types.map((t) => t.norm.canonical));
      if (canonicals.size > 1) {
        const widths = new Set(types.map((t) => t.norm.width));
        const hasString = types.some((t) => t.norm.kind === 'string');
        if (hasString || widths.size > 1) {
          typeWidthDiffers = true;
          add(
            'CON-E003',
            types.map((t) => t.set),
            `'${bucket.name}' kiểu khác độ rộng: ${types.map((t) => `${t.set}=${t.raw}`).join(', ')}`,
          );
        } else if (new Set(types.map((t) => t.norm.kind)).size > 1) {
          add(
            'CON-W001',
            types.map((t) => t.set),
            `'${bucket.name}' kiểu cùng độ rộng khác dấu/loại: ${types.map((t) => `${t.set}=${t.raw}`).join(', ')}`,
          );
        }
      }
    }

    // Địa chỉ tuyệt đối khác vị trí → E002. Khác độ rộng địa chỉ mà
    // kiểu đã khác độ rộng (E003) thì không báo trùng gốc rễ.
    if (absAddresses.length > 1) {
      const locations = new Set(
        absAddresses.map(({ address }) => `${address.area}:${String(address.byte)}:${String(address.bit ?? '')}`),
      );
      const widths = new Set(absAddresses.map(({ address }) => address.width));
      if (locations.size > 1 || (widths.size > 1 && !typeWidthDiffers)) {
        add(
          'CON-E002',
          absAddresses.map((a) => a.set),
          `'${bucket.name}' địa chỉ khác nhau: ${absAddresses
            .map((a) => `${a.set}=${formatConsistencyAddress(a.address)}`)
            .join(', ')}`,
        );
      }
    }

    // Range/đơn vị: A vs C (+ F khi thiết bị chính là instrument này).
    const instrument = equipmentByKey.get(bucket.key);
    const rangeOf = (e: ConsistencyEntity | undefined): { min: number; max: number } | undefined =>
      e !== undefined && e.engMin !== undefined && e.engMax !== undefined
        ? { min: e.engMin, max: e.engMax }
        : undefined;
    const ranges: Array<{ from: string; min: number; max: number }> = [];
    for (const set of ['A', 'C'] as const) {
      const r = rangeOf(first[set]);
      if (r !== undefined) ranges.push({ from: set, ...r });
    }
    if (instrument !== undefined && instrument.engMin !== undefined && instrument.engMax !== undefined) {
      ranges.push({ from: 'F', min: instrument.engMin, max: instrument.engMax });
    }
    const inverted = ranges.filter((r) => r.min > r.max + CONSISTENCY_RANGE_TOLERANCE);
    const numeric = types.some((t) => ['signed', 'unsigned', 'float'].includes(t.norm.kind ?? ''));
    if (inverted.length > 0) {
      add(
        'CON-E005',
        inSets,
        `'${bucket.name}' range đảo: ${inverted.map((r) => `${r.from}=${String(r.min)}..${String(r.max)}`).join(', ')}`,
        {
          ...valuesOf(first),
          ...(ranges.some((r) => r.from === 'F')
            ? { F: `${String(instrument?.engMin)}..${String(instrument?.engMax)}${instrument?.unit !== undefined ? ` ${instrument.unit}` : ''}` }
            : {}),
        },
      );
    } else if (ranges.length > 1) {
      const head = ranges[0] as { min: number; max: number };
      const differs = ranges.some(
        (r) =>
          Math.abs(r.min - head.min) > CONSISTENCY_RANGE_TOLERANCE ||
          Math.abs(r.max - head.max) > CONSISTENCY_RANGE_TOLERANCE,
      );
      if (differs) {
        add(
          'CON-W003',
          inSets,
          `'${bucket.name}' range lệch: ${ranges.map((r) => `${r.from}=${String(r.min)}..${String(r.max)}`).join(', ')}`,
          {
            ...valuesOf(first),
            ...(ranges.some((r) => r.from === 'F')
              ? { F: `${String(instrument?.engMin)}..${String(instrument?.engMax)}${instrument?.unit !== undefined ? ` ${instrument.unit}` : ''}` }
              : {}),
          },
        );
      }
    } else if (numeric && present.A && present.C && first.A !== undefined && first.C !== undefined) {
      // Thiếu range khi đối chiếu A/C: một bên có một bên không, hoặc
      // cả hai cùng thiếu với tín hiệu số.
      add(
        'CON-W003',
        ['A', 'C'],
        ranges.length === 1
          ? `'${bucket.name}' thiếu range ở ${ranges[0]?.from === 'A' ? 'C' : 'A'} (bên kia ${String(ranges[0]?.min)}..${String(ranges[0]?.max)})`
          : `'${bucket.name}' tín hiệu số thiếu range ở cả A và C`,
      );
    }

    const units: Array<{ from: string; raw: string; norm: string }> = [];
    for (const set of ['A', 'C'] as const) {
      const unit = first[set]?.unit;
      if (unit !== undefined && unit.trim() !== '') {
        units.push({ from: set, raw: unit, norm: normalizeConsistencyUnit(unit) });
      }
    }
    if (instrument?.unit !== undefined && instrument.unit.trim() !== '') {
      units.push({ from: 'F', raw: instrument.unit, norm: normalizeConsistencyUnit(instrument.unit) });
    }
    if (units.length > 1 && new Set(units.map((u) => u.norm)).size > 1) {
      add(
        'CON-W002',
        inSets,
        `'${bucket.name}' đơn vị lệch: ${units.map((u) => `${u.from}=${u.raw}`).join(', ')} (không tự quy đổi)`,
        {
          ...valuesOf(first),
          ...(units.some((u) => u.from === 'F') ? { F: instrument?.unit as string } : {}),
        },
      );
    } else if (
      units.length === 1 &&
      ranges.length > 1 &&
      present.A && present.C && first.A !== undefined && first.C !== undefined
    ) {
      add(
        'CON-W002',
        ['A', 'C'],
        `'${bucket.name}' thiếu đơn vị ở ${units[0]?.from === 'A' ? 'C' : 'A'} (bên kia ${units[0]?.raw ?? ''})`,
      );
    }

    // Mô tả: cặp giống nhất thấp nhất < 0,5 → W004 (chỉ khi ≥2 mô tả).
    const descriptions = inSets
      .map((set) => ({ set, text: (first[set] as ConsistencyEntity).description }))
      .filter((d): d is { set: ConsistencySetId; text: string } =>
        d.text !== undefined && d.text.trim() !== '',
      );
    if (descriptions.length > 1) {
      let minSim = 1;
      for (let i = 0; i < descriptions.length; i += 1) {
        for (let j = i + 1; j < descriptions.length; j += 1) {
          minSim = Math.min(
            minSim,
            descriptionSimilarity(
              (descriptions[i] as { text: string }).text,
              (descriptions[j] as { text: string }).text,
            ),
          );
        }
      }
      if (minSim < CONSISTENCY_DESCRIPTION_THRESHOLD) {
        add(
          'CON-W004',
          descriptions.map((d) => d.set),
          `'${bucket.name}' mô tả lệch (Jaccard ${minSim.toFixed(2)} < 0,5): ${descriptions
            .map((d) => `${d.set}="${d.text}"`)
            .join(', ')}`,
        );
      }
    }

    // Chưa gán thiết bị (chỉ khi có F để đối chiếu).
    if (equipment.length > 0 && first.A !== undefined) {
      const assigned =
        (first.A.equipment !== undefined && first.A.equipment.trim() !== '') ||
        assignedTags.has(bucket.key);
      if (!assigned) {
        add('CON-W006', ['A'], `'${bucket.name}' chưa gán thiết bị (equipment/signals)`);
      }
    }

    findings.sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
    const cells: Record<ConsistencySetId, ConsistencyCell> = { A: 'ok', B: 'ok', C: 'ok' };
    for (const set of SETS) {
      if (!present[set]) cells[set] = 'absent';
      else if (first[set] === undefined) cells[set] = 'missing';
    }
    for (const f of findings) {
      for (const set of f.sets) {
        if (cells[set] === 'missing' || cells[set] === 'absent') continue;
        if (f.severity === 'error') cells[set] = 'error';
        else if (cells[set] === 'ok') cells[set] = 'warning';
      }
    }
    rows.push({
      key: bucket.key,
      name: bucket.name,
      present: { A: first.A !== undefined, B: first.B !== undefined, C: first.C !== undefined },
      cells,
      entities: bucket.entities,
      findings,
      suggestions: [],
    });
  }

  // Gợi ý cặp trùng địa chỉ+kiểu (Q1: chỉ gợi ý, không tự gộp): hàng
  // thiếu ở tập này khớp địa chỉ+kiểu với hàng thiếu ở tập kia.
  const signature = (row: ConsistencyRow): string | undefined => {
    for (const set of SETS) {
      const e = row.entities[set][0];
      if (e?.address?.kind === 'abs' && e.type !== undefined) {
        const norm = normalizeConsistencyType(e.type);
        if (!norm.known) return undefined;
        return `${e.address.area}:${String(e.address.byte)}:${String(e.address.bit ?? '')}:${String(e.address.width)}:${norm.canonical as string}`;
      }
    }
    return undefined;
  };
  for (const row of rows) {
    const sig = signature(row);
    if (sig === undefined) continue;
    const missingHere = SETS.filter((s) => present[s] && !row.present[s]);
    if (missingHere.length === 0) continue;
    for (const other of rows) {
      if (other === row || signature(other) !== sig) continue;
      const complementary = missingHere.some((s) => other.present[s]) &&
        SETS.some((s) => present[s] && row.present[s] && !other.present[s]);
      if (!complementary) continue;
      const text = `có thể là '${other.name}' (trùng địa chỉ+kiểu, chỉ gợi ý — không tự gộp)`;
      if (!row.suggestions.includes(text)) row.suggestions.push(text);
      for (const f of row.findings) {
        if (f.code === 'CON-E001' && f.suggestion === undefined) f.suggestion = text;
      }
    }
  }

  // Thiết bị không có tín hiệu (F).
  if (equipment.length > 0) {
    const taggedEquipment = new Set<string>();
    for (const e of bySet.A) {
      if (e.equipment !== undefined && e.equipment.trim() !== '') {
        taggedEquipment.add(normalizeConsistencyKey(e.equipment));
      }
    }
    for (const eq of equipment) {
      const key = normalizeConsistencyKey(eq.id);
      if (eq.signalTags.length === 0 && !taggedEquipment.has(key)) {
        standalone.push({
          code: 'CON-W006',
          severity: 'warning',
          key,
          name: eq.id,
          sets: [],
          message: `Thiết bị '${eq.id}' không có tín hiệu nào (signals rỗng, không tag nào gán)`,
          values: { F: eq.id },
        });
      }
    }
  }

  const findings = [...rows.flatMap((r) => r.findings), ...standalone].sort(
    (a, b) =>
      (a.key < b.key ? -1 : a.key > b.key ? 1 : 0) ||
      (a.code < b.code ? -1 : a.code > b.code ? 1 : 0),
  );
  const byCode: Record<string, number> = {};
  for (const f of findings) byCode[f.code] = (byCode[f.code] ?? 0) + 1;
  const fileOf = (f: ConsistencyFinding): string | undefined => {
    const row = rows.find((r) => r.key === f.key);
    if (row === undefined) return undefined;
    for (const set of SETS) {
      const file = row.entities[set][0]?.file;
      if (file !== undefined) return file;
    }
    return undefined;
  };
  return {
    rows,
    findings,
    summary: {
      entities: rows.length,
      ok: rows.filter((r) => r.findings.length === 0).length,
      errors: findings.filter((f) => f.severity === 'error').length,
      warnings: findings.filter((f) => f.severity === 'warning').length,
      byCode,
      sets: {
        A: { present: present.A, count: bySet.A.length },
        B: { present: present.B, count: bySet.B.length },
        C: { present: present.C, count: bySet.C.length },
      },
    },
    diagnostics: findings.map((f) => {
      const file = fileOf(f);
      return diag(
        f.code,
        f.severity,
        f.message,
        file !== undefined ? { file } : undefined,
        CON_CATALOG.get(f.code)?.hint,
      );
    }),
  };
}
