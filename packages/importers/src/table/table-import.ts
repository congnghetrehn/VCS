// Importer bảng thuần motor-list/instrument-list/scada-tags —
// @vcs/importers (M6 §7.1, P6.1.2, FR-409). Hàm thuần trên RawGrid +
// TableProfile: gợi ý mapping theo synonym (giải thích được, không ML),
// parse dòng, diff tham số thiết bị (giá trị sửa tay mặc định giữ,
// SRC-W001; tick tường minh mới ghi đè), chuẩn hóa entity SCADA tất định.
// X-012 chưa có mẫu WinCC/Ignition thật: fixture tổng hợp 2 dạng header,
// luôn cảnh báo SRC-W002, không đoán profile mặc định của hãng.

import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  diag,
  tableProfileSchema,
  SRC_CATALOG,
  type Diagnostic,
  type EquipmentInstance,
  type ScadaEntity,
  type SourceKind,
  type TableProfile,
} from '@vcs/schemas';
import { normalizeColumnName } from '../io-list/mapping.js';
import type { CellValue, RawGrid } from '../io-list/read-csv.js';

export type TableKind = 'motor-list' | 'instrument-list' | 'scada-tags';

/** Trường đích theo kind (wizard mapping dùng chung danh sách này). */
export const TABLE_FIELDS: Record<TableKind, readonly string[]> = {
  'motor-list': ['id', 'model', 'description', 'ratedPowerKw', 'ratedCurrentA', 'ratedVoltageV', 'ratedSpeedRpm'],
  'instrument-list': ['id', 'model', 'description', 'engMin', 'engMax', 'unit', 'rangeMin', 'rangeMax'],
  'scada-tags': ['name', 'address', 'type', 'engMin', 'engMax', 'unit', 'description'],
};

export const TABLE_REQUIRED_FIELDS: Record<TableKind, readonly string[]> = {
  'motor-list': ['id'],
  'instrument-list': ['id'],
  'scada-tags': ['name'],
};

/** Synonym header (chuẩn hóa bỏ dấu/ký tự) → trường đích. Thứ tự = ưu tiên. */
const SYNONYMS: Record<string, readonly string[]> = {
  id: ['equipmentid', 'motorid', 'instrumentid', 'tag', 'equipment', 'motor', 'instrument', 'mathietbi', 'madongco', 'matb', 'deviceid', 'name', 'ten'],
  name: ['tagname', 'name', 'tag', 'tentag', 'variable', 'variablename'],
  model: ['model', 'type', 'equipmenttype', 'loai', 'modelthietbi'],
  description: ['description', 'desc', 'comment', 'mota', 'ghichu'],
  ratedPowerKw: ['ratedpowerkw', 'powerkw', 'kw', 'congsuatkw', 'congsuat', 'ratedpower', 'power'],
  ratedCurrentA: ['ratedcurrenta', 'currenta', 'dongdinhmuc', 'dongdinhmuca', 'ratedcurrent', 'current', 'fla'],
  ratedVoltageV: ['ratedvoltagev', 'voltagev', 'diendinhmuc', 'diendinhmucv', 'ratedvoltage', 'voltage'],
  ratedSpeedRpm: ['ratedspeedrpm', 'speedrpm', 'tocdodinhmuc', 'tocdodinhmucrpm', 'ratedspeed', 'rpm'],
  engMin: ['engmin', 'min', 'rangemin', 'lowlimit', 'gioihanthap', 'scaleMin'.toLowerCase(), 'pvmin'],
  engMax: ['engmax', 'max', 'rangemax', 'highlimit', 'gioihancao', 'scalemax', 'pvmax'],
  rangeMin: ['rangemin', 'minrange'],
  rangeMax: ['rangemax', 'maxrange'],
  unit: ['unit', 'units', 'donvi', 'engineeringunit', 'eu'],
  address: ['address', 'plcaddress', 'diachi', 'connectionaddress', 'itemname'],
  type: ['datatype', 'type', 'kieudulieu', 'tagtype'],
};

export interface TableMappingSuggestion {
  mapping: Record<string, string>;
  /** Header không khớp trường nào (wizard cho mapping tay sang param tự do). */
  unmatchedHeaders: string[];
  missingRequired: string[];
}

/** Gợi ý mapping cột → trường theo synonym; mỗi cột dùng tối đa một trường. */
export function suggestTableMapping(kind: TableKind, headers: readonly string[]): TableMappingSuggestion {
  const mapping: Record<string, string> = {};
  const used = new Set<string>();
  for (const field of TABLE_FIELDS[kind]) {
    const synonyms = SYNONYMS[field] ?? [field.toLowerCase()];
    // Trường tự đặt tên (ratedPowerKw) cũng khớp header trùng tên trường.
    const candidates = [normalizeColumnName(field), ...synonyms];
    for (const header of headers) {
      if (used.has(header)) continue;
      if (candidates.includes(normalizeColumnName(header))) {
        mapping[field] = header;
        used.add(header);
        break;
      }
    }
  }
  return {
    mapping,
    unmatchedHeaders: headers.filter((h) => h.trim() !== '' && !used.has(h)),
    missingRequired: TABLE_REQUIRED_FIELDS[kind].filter((f) => mapping[f] === undefined),
  };
}

/** Header tại dòng headerRow (1-based) của lưới. */
export function gridHeaders(grid: RawGrid, headerRow: number): string[] {
  const row = grid.rows[headerRow - 1] ?? [];
  return row.map((c) => (c === null ? '' : String(c).trim()));
}

function cellText(v: CellValue): string {
  return v === null ? '' : String(v).trim();
}

/** Ép kiểu ô: số (chấm/phẩy thập phân), boolean, còn lại chuỗi đã trim. */
export function coerceCellValue(v: CellValue): string | number | boolean | undefined {
  if (v === null) return undefined;
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  const s = v.trim();
  if (s === '') return undefined;
  if (/^(true|false)$/i.test(s)) return s.toLowerCase() === 'true';
  const numeric = s.replace(/\s/g, '').replace(',', '.');
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(numeric)) {
    const n = Number(numeric);
    if (Number.isFinite(n)) return n;
  }
  return s;
}

export interface TableRecord {
  row: number;
  values: Record<string, string | number | boolean>;
}

export interface ParseTableResult {
  headers: string[];
  records: TableRecord[];
  diagnostics: Diagnostic[];
}

/**
 * Đọc lưới theo profile mapping. Mapping thiếu trường bắt buộc hoặc trỏ
 * cột không tồn tại → SRC-E004 (gợi ý mapping lại), không dùng lén.
 */
export function parseTableGrid(kind: TableKind, grid: RawGrid, profile: TableProfile): ParseTableResult {
  const headerRow = profile.headerRow;
  const firstDataRow = profile.firstDataRow ?? headerRow + 1;
  const headers = gridHeaders(grid, headerRow);
  const diagnostics: Diagnostic[] = [];
  const columnOf = new Map<string, number>();
  for (const [field, column] of Object.entries(profile.mapping)) {
    const idx = headers.findIndex((h) => normalizeColumnName(h) === normalizeColumnName(column));
    if (idx < 0) {
      diagnostics.push(
        diag('SRC-E004', 'error',
          `profile mapping trường '${field}' trỏ cột '${column}' không có trong header (${headers.filter(Boolean).join(', ')})`,
          { file: grid.origin.file }, SRC_CATALOG.get('SRC-E004')?.hint),
      );
    } else {
      columnOf.set(field, idx);
    }
  }
  for (const required of TABLE_REQUIRED_FIELDS[kind]) {
    if (profile.mapping[required] === undefined) {
      diagnostics.push(
        diag('SRC-E004', 'error', `mapping thiếu trường bắt buộc '${required}' cho ${kind}`,
          { file: grid.origin.file }, SRC_CATALOG.get('SRC-E004')?.hint),
      );
    }
  }
  const records: TableRecord[] = [];
  if (diagnostics.some((d) => d.severity === 'error')) return { headers, records, diagnostics };
  for (let r = firstDataRow - 1; r < grid.rows.length; r += 1) {
    const row = grid.rows[r] ?? [];
    if (row.every((c) => cellText(c) === '')) continue;
    const values: Record<string, string | number | boolean> = {};
    for (const [field, idx] of columnOf) {
      const v = coerceCellValue(row[idx] ?? null);
      if (v !== undefined) values[field] = v;
    }
    records.push({ row: grid.rowNumbers?.[r] ?? r + 1, values });
  }
  return { headers, records, diagnostics };
}

export interface EquipmentListRow {
  id: string;
  model?: string;
  description?: string;
  params: Record<string, string | number | boolean>;
  row: number;
}

export interface ParseEquipmentListResult {
  rows: EquipmentListRow[];
  diagnostics: Diagnostic[];
}

/** Dòng motor/instrument: id/model/description tách riêng, còn lại → params. */
export function parseEquipmentList(
  kind: 'motor-list' | 'instrument-list',
  grid: RawGrid,
  profile: TableProfile,
): ParseEquipmentListResult {
  const parsed = parseTableGrid(kind, grid, profile);
  const diagnostics = [...parsed.diagnostics];
  const rows: EquipmentListRow[] = [];
  const seen = new Set<string>();
  for (const rec of parsed.records) {
    const id = rec.values['id'];
    if (typeof id !== 'string' || id === '') {
      diagnostics.push(
        diag('SRC-E007', 'error', `dòng ${String(rec.row)} thiếu id thiết bị`,
          { file: grid.origin.file, line: rec.row }, SRC_CATALOG.get('SRC-E007')?.hint),
      );
      continue;
    }
    if (seen.has(id)) {
      diagnostics.push(
        diag('SRC-E003', 'error', `id thiết bị '${id}' trùng ở dòng ${String(rec.row)}`,
          { file: grid.origin.file, line: rec.row }, SRC_CATALOG.get('SRC-E003')?.hint),
      );
      continue;
    }
    seen.add(id);
    const params: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(rec.values)) {
      if (k === 'id' || k === 'model' || k === 'description') continue;
      params[k] = v;
    }
    rows.push({
      id,
      ...(typeof rec.values['model'] === 'string' ? { model: rec.values['model'] } : {}),
      ...(typeof rec.values['description'] === 'string' ? { description: rec.values['description'] } : {}),
      params,
      row: rec.row,
    });
  }
  return { rows, diagnostics };
}

export type ParamChangeAction = 'added' | 'changed' | 'kept-manual' | 'unchanged';

export interface ParamChange {
  equipmentId: string;
  param: string;
  from?: unknown;
  to: string | number | boolean;
  action: ParamChangeAction;
}

export interface EquipmentDiffResult {
  equipment: EquipmentInstance[];
  changes: ParamChange[];
  addedEquipment: string[];
  /** Thiết bị có trong dự án nhưng không có trong list — giữ nguyên, không xóa. */
  missingEquipment: string[];
  diagnostics: Diagnostic[];
}

/**
 * Diff/áp tham số vào equipment hiện có (thuần, không ghi đĩa):
 * - khớp theo id; thiết bị mới cần model (không đoán model im lặng).
 * - param provenance 'import' hoặc chưa có → ghi + đánh dấu import.
 * - param sửa tay (provenance vắng/'manual' và đã có giá trị khác) →
 *   giữ nguyên + SRC-W001, trừ khi `overwriteManual` chứa `EQ:param`
 *   (tick tường minh trong wizard/API).
 */
export function diffEquipmentParams(
  existing: readonly EquipmentInstance[],
  rows: readonly EquipmentListRow[],
  opts: { overwriteManual?: ReadonlySet<string> } = {},
): EquipmentDiffResult {
  const overwrite = opts.overwriteManual ?? new Set<string>();
  const diagnostics: Diagnostic[] = [];
  const changes: ParamChange[] = [];
  const addedEquipment: string[] = [];
  const byId = new Map(existing.map((e) => [e.id, structuredClone(e)]));
  const seen = new Set<string>();
  for (const row of rows) {
    seen.add(row.id);
    let inst = byId.get(row.id);
    if (inst === undefined) {
      if (row.model === undefined || row.model === '') {
        diagnostics.push(
          diag('SRC-E007', 'error',
            `thiết bị '${row.id}' chưa có trong dự án và list không có cột model — không đoán model`,
            undefined, 'Thêm cột model vào list/mapping, hoặc tạo thiết bị trước rồi import lại.'),
        );
        continue;
      }
      inst = { id: row.id, model: row.model, params: {}, paramsProvenance: {} };
      byId.set(row.id, inst);
      addedEquipment.push(row.id);
    }
    inst.params = { ...(inst.params ?? {}) };
    inst.paramsProvenance = { ...(inst.paramsProvenance ?? {}) };
    for (const [param, to] of Object.entries(row.params).sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      const from = inst.params[param];
      if (from !== undefined && from === to) {
        changes.push({ equipmentId: row.id, param, from, to, action: 'unchanged' });
        continue;
      }
      const provenance = inst.paramsProvenance[param];
      const isManual = from !== undefined && provenance !== 'import';
      if (isManual && !overwrite.has(`${row.id}:${param}`)) {
        changes.push({ equipmentId: row.id, param, from, to, action: 'kept-manual' });
        diagnostics.push(
          diag('SRC-W001', 'warning',
            `giữ giá trị sửa tay ${row.id}.params.${param}=${JSON.stringify(from)} (list: ${JSON.stringify(to)})`,
            undefined, SRC_CATALOG.get('SRC-W001')?.hint),
        );
        continue;
      }
      changes.push({
        equipmentId: row.id, param, ...(from !== undefined ? { from } : {}), to,
        action: from === undefined ? 'added' : 'changed',
      });
      inst.params[param] = to;
      inst.paramsProvenance[param] = 'import';
    }
  }
  const equipment = [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  // Dọn provenance rỗng để YAML gọn/tất định.
  for (const inst of equipment) {
    if (inst.paramsProvenance !== undefined && Object.keys(inst.paramsProvenance).length === 0) {
      delete inst.paramsProvenance;
    }
    if (inst.params !== undefined && Object.keys(inst.params).length === 0) delete inst.params;
  }
  return {
    equipment,
    changes,
    addedEquipment: addedEquipment.sort(),
    missingEquipment: existing.filter((e) => !seen.has(e.id)).map((e) => e.id).sort(),
    diagnostics,
  };
}

export interface ParseScadaResult {
  entities: ScadaEntity[];
  diagnostics: Diagnostic[];
}

/** SCADA tags → entity chuẩn hóa sort theo name; luôn SRC-W002 (X-012). */
export function parseScadaTags(grid: RawGrid, profile: TableProfile): ParseScadaResult {
  const parsed = parseTableGrid('scada-tags', grid, profile);
  const diagnostics: Diagnostic[] = [
    diag('SRC-W002', 'warning',
      'scada-tags chưa kiểm chứng với mẫu thật WinCC/Ignition (X-012) — fixture/profile gợi ý là tổng hợp',
      { file: grid.origin.file }, SRC_CATALOG.get('SRC-W002')?.hint),
    ...parsed.diagnostics,
  ];
  const entities: ScadaEntity[] = [];
  const seen = new Set<string>();
  for (const rec of parsed.records) {
    const name = rec.values['name'];
    if (typeof name !== 'string' || name === '') {
      diagnostics.push(
        diag('SRC-E007', 'error', `dòng ${String(rec.row)} thiếu tên tag SCADA`,
          { file: grid.origin.file, line: rec.row }, SRC_CATALOG.get('SRC-E007')?.hint),
      );
      continue;
    }
    if (seen.has(name)) {
      diagnostics.push(
        diag('SRC-E003', 'error', `tên tag SCADA '${name}' trùng ở dòng ${String(rec.row)}`,
          { file: grid.origin.file, line: rec.row }, SRC_CATALOG.get('SRC-E003')?.hint),
      );
      continue;
    }
    seen.add(name);
    const num = (k: string): number | undefined =>
      typeof rec.values[k] === 'number' ? (rec.values[k]) : undefined;
    const str = (k: string): string | undefined =>
      typeof rec.values[k] === 'string' && rec.values[k] !== '' ? (rec.values[k]) : undefined;
    const engMin = num('engMin');
    const engMax = num('engMax');
    if (engMin !== undefined && engMax !== undefined && engMin >= engMax) {
      diagnostics.push(
        diag('SRC-E007', 'error', `tag SCADA '${name}' có engMin >= engMax (${String(engMin)} >= ${String(engMax)})`,
          { file: grid.origin.file, line: rec.row }, SRC_CATALOG.get('SRC-E007')?.hint),
      );
      continue;
    }
    entities.push({
      name,
      ...(str('address') !== undefined ? { address: str('address') } : {}),
      ...(str('type') !== undefined ? { type: str('type') } : {}),
      ...(engMin !== undefined ? { engMin } : {}),
      ...(engMax !== undefined ? { engMax } : {}),
      ...(str('unit') !== undefined ? { unit: str('unit') } : {}),
      ...(str('description') !== undefined ? { description: str('description') } : {}),
    });
  }
  entities.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { entities, diagnostics };
}

/** Serialize sources/<id>.entities.yaml tất định từng byte. */
export function serializeScadaEntities(sourceId: string, entities: readonly ScadaEntity[]): string {
  const sorted = [...entities]
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map((e) => {
      const out: Record<string, unknown> = { name: e.name };
      if (e.address !== undefined) out['address'] = e.address;
      if (e.type !== undefined) out['type'] = e.type;
      if (e.engMin !== undefined) out['engMin'] = e.engMin;
      if (e.engMax !== undefined) out['engMax'] = e.engMax;
      if (e.unit !== undefined) out['unit'] = e.unit;
      if (e.description !== undefined) out['description'] = e.description;
      return out;
    });
  return stringifyYaml({ schemaVersion: 1, source: sourceId, entities: sorted }, { lineWidth: 0 });
}

/** Dựng profile từ mapping wizard đã chốt (lưu sources/profiles/<id>.yaml). */
export function buildTableProfile(
  kind: TableKind,
  name: string,
  headers: readonly string[],
  mapping: Record<string, string>,
  headerRow = 1,
): TableProfile {
  return tableProfileSchema.parse({
    name,
    kind,
    headerRow,
    firstDataRow: headerRow + 1,
    mapping,
    headers: headers.filter((h) => h.trim() !== ''),
  });
}

export function serializeTableProfile(profile: TableProfile): string {
  const out: Record<string, unknown> = { name: profile.name };
  if (profile.kind !== undefined) out['kind'] = profile.kind;
  if (profile.format !== undefined) out['format'] = profile.format;
  if (profile.sheet !== undefined) out['sheet'] = profile.sheet;
  out['headerRow'] = profile.headerRow;
  if (profile.firstDataRow !== undefined) out['firstDataRow'] = profile.firstDataRow;
  out['delimiter'] = profile.delimiter;
  out['encoding'] = profile.encoding;
  out['mapping'] = Object.fromEntries(
    Object.entries(profile.mapping).sort((a, b) => (a[0] < b[0] ? -1 : 1)),
  );
  if (profile.headers !== undefined) out['headers'] = profile.headers;
  return stringifyYaml(out, { lineWidth: 0 });
}

export function parseTableProfile(
  text: string,
  file: string,
): { profile?: TableProfile; diagnostics: Diagnostic[] } {
  let raw: unknown;
  try {
    raw = parseYaml(text);
  } catch (err) {
    return {
      diagnostics: [
        diag('SRC-E004', 'error', `profile '${file}' không parse được: ${err instanceof Error ? err.message : String(err)}`,
          { file }, SRC_CATALOG.get('SRC-E004')?.hint),
      ],
    };
  }
  const parsed = tableProfileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      diagnostics: parsed.error.issues.map((i) =>
        diag('SRC-E004', 'error', `profile '${file}' sai schema tại ${i.path.join('.')}: ${i.message}`,
          { file }, SRC_CATALOG.get('SRC-E004')?.hint),
      ),
    };
  }
  return { profile: parsed.data, diagnostics: [] };
}

/** Kind bảng hay không (server/CLI rẽ nhánh). */
export function isTableKind(kind: SourceKind): kind is TableKind {
  return kind === 'motor-list' || kind === 'instrument-list' || kind === 'scada-tags';
}
