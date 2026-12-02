// Bảng địa chỉ Modbus + tự gán (autoMap) — @vcs/comms (M4 §6.3).
// Gán địa chỉ tất định theo thứ tự catalog trong từng bảng, bắt đầu 0,
// liên tục (thanh ghi nhiều-word chiếm liền kề; không căn chẵn). Tag mới ở
// cuối catalog → địa chỉ cũ không đổi; tag bị xóa → để lỗ khi có file khóa.
// `map:` ghi đè từng tag; trùng/chồng địa chỉ → COM-E011 (báo cả hai tag).

import { diag, type ControllerDef, type DataType, type Diagnostic, type TagDef } from '@vcs/schemas';
import type { BrokerTag } from '@vcs/kernel';
import type { ModbusServerConfig, ModbusTable } from './config.js';
import { MODBUS_TABLES } from './config.js';
import { registersForType } from './encoding.js';
import { ModbusEncodingError } from './errors.js';
import { compareLockAssignments, type ModbusLock, type ModbusLockAssignment } from './lock.js';

export interface ModbusMapEntry {
  tag: string;
  table: ModbusTable;
  /** Địa chỉ 0-based (PDU luôn 0-based; addressBase chỉ ảnh hưởng hiển thị). */
  address: number;
  /** Số thanh ghi (Bool = 1 bit → regs 1 để tính độ phủ địa chỉ bit). */
  regs: number;
  type: DataType;
  controller: string;
  access: 'read' | 'read/write';
  unit?: string;
  scale?: { rawMin: number; rawMax: number; engMin: number; engMax: number };
}

export interface ModbusMapping {
  serverId: string;
  byteOrder: 'ABCD' | 'CDAB' | 'BADC' | 'DCBA';
  addressBase: 0 | 1;
  entries: readonly ModbusMapEntry[];
  /** Lỗ giữ lại từ file khóa cho tag đã xóa khỏi project (địa chỉ không
   * được gán lại; vẫn tính vào maxAddress để SCADA đọc vùng này trả 0). */
  holes: readonly ModbusLockAssignment[];
  /** Địa chỉ lớn nhất đã dùng (entry hoặc lỗ) trong mỗi bảng (-1 nếu rỗng). */
  maxAddress: Record<ModbusTable, number>;
  /** Tra cứu nhanh (table, address) → entry + chỉ số word trong entry. */
  addressIndex: ReadonlyMap<string, { entry: ModbusMapEntry; wordIndex: number }>;
}

export type BuildModbusMappingResult =
  | { ok: true; mapping: ModbusMapping }
  | { ok: false; diagnostics: Diagnostic[] };

/** Glob đơn giản cho `autoMap.include`: `*` = mọi ký tự, `?` = 1 ký tự. */
export function matchGlob(pattern: string, name: string): boolean {
  const re = new RegExp(
    `^${pattern
      .split('')
      .map((c) => {
        if (c === '*') return '.*';
        if (c === '?') return '.';
        return c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('')}$`,
  );
  return re.test(name);
}

/** Bảng tự gán cho một tag (§6.3); null = không đưa vào bảng nào. */
export function tableForTag(tag: BrokerTag): ModbusTable | null {
  if (tag.type === 'String') return null;
  if (tag.type === 'Bool') {
    if (tag.kind === 'DI') return 'discrete';
    if (tag.kind === 'DO') return 'coil';
    if (tag.area === 'M' || tag.area === 'DB') return 'coil';
    if (tag.owner === 'free') return 'coil';
    return null;
  }
  // Số:
  if (tag.kind === 'AI') return 'input';
  if (tag.kind === 'AO') return 'holding';
  if (tag.area === 'M' || tag.area === 'DB') return 'holding';
  if (tag.owner === 'free') return 'holding';
  return null;
}

/** Bảng có chứa kiểu tag không (dùng để kiểm map: ghi đè). */
function tableAcceptsType(table: ModbusTable, type: DataType): boolean {
  if (type === 'Bool') return table === 'coil' || table === 'discrete';
  if (type === 'String') return false;
  return table === 'holding' || table === 'input';
}

/**
 * Bảng mặc định cho ADAPTER ngoài (M4 §6.6, P4.3 — KHÁC tableForTag của
 * server): tag I = plant → PLC nên GHI bằng coil (Bool) / holding (số);
 * discrete/input chỉ đọc nên không dùng cho chiều ghi. Tag Q = PLC → plant
 * nên ĐỌC theo tableForTag. M/DB giữ tableForTag (adapter bỏ qua khi chạy).
 * Dùng làm `tableFor` cho `buildModbusMapping` ở adapter và fake PLC để hai
 * phía khớp địa chỉ.
 */
export function adapterTableForTag(tag: BrokerTag): ModbusTable | null {
  if (tag.area === 'I') {
    if (tag.type === 'String') return null;
    return tag.type === 'Bool' ? 'coil' : 'holding';
  }
  return tableForTag(tag);
}

function entryAccess(table: ModbusTable, writable: boolean): 'read' | 'read/write' {
  if ((table === 'coil' || table === 'holding') && writable) return 'read/write';
  return 'read';
}

function toEntry(tag: BrokerTag, table: ModbusTable, address: number): ModbusMapEntry {
  const entry: ModbusMapEntry = {
    tag: tag.name,
    table,
    address,
    regs: tag.type === 'Bool' ? 1 : registersForType(tag.type),
    type: tag.type,
    controller: tag.controller,
    access: entryAccess(table, tag.writable),
  };
  if (tag.scaling?.unit !== undefined) entry.unit = tag.scaling.unit;
  if (tag.scaling !== undefined) {
    entry.scale = {
      rawMin: tag.scaling.rawMin,
      rawMax: tag.scaling.rawMax,
      engMin: tag.scaling.engMin,
      engMax: tag.scaling.engMax,
    };
  }
  return entry;
}

/**
 * Dựng BrokerTag[] từ file project (dùng cho CLI export/lock, không có sim
 * đang chạy). Quyền ghi theo owner MẶC ĐỊNH lúc export (TagDB, M0 §6.2:
 * DO/AO → controller, còn lại free; plant gán owner 'plant' lúc chạy —
 * server kiểm quyền LIVE lúc ghi, CSV chỉ tham khảo):
 * - I/Q: owner mặc định theo kind; writable = owner free.
 * - M/DB: owner 'controller-memory'; writable = có controller builtin nào
 *   introspectable (cùng quy ước broker: thử controller sở hữu trước rồi
 *   các controller introspectable khác — SoftPlc builtin có introspection).
 */
export function brokerTagsForExport(defs: readonly TagDef[], controllers: readonly ControllerDef[]): BrokerTag[] {
  const anyBuiltin = controllers.some((c) => c.mode === 'builtin');
  return defs.map((d) => {
    const tag: BrokerTag = {
      name: d.name,
      type: d.type,
      area: d.area,
      address: d.address,
      controller: d.controller,
      kind: d.signal?.kind ?? null,
      owner: 'free',
      writable: false,
    };
    if (d.description !== undefined) tag.description = d.description;
    if (d.signal?.scaling !== undefined) tag.scaling = d.signal.scaling;
    if (d.area === 'I' || d.area === 'Q') {
      const kind = d.signal?.kind ?? null;
      tag.owner = kind === 'DO' || kind === 'AO' ? 'controller' : 'free';
      tag.writable = tag.owner === 'free';
    } else {
      tag.owner = 'controller-memory';
      tag.writable = anyBuiltin;
    }
    return tag;
  });
}

/**
 * Dựng bảng địa chỉ Modbus từ BrokerTag[] + cấu hình server + file khóa
 * (tùy chọn). Thứ tự ưu tiên: map: ghi đè thắng file khóa; file khóa thắng
 * autoMap; autoMap chỉ gán tag chưa có vị trí. Lỗi (COM-E001/E011/E012)
 * gom hết vào diagnostics, không ném.
 * `opts.tableFor` (P4.3): hàm chọn bảng mặc định cho autoMap — mặc định
 * `tableForTag` (server); adapter truyền `adapterTableForTag` (§6.6).
 */
export function buildModbusMapping(
  tags: readonly BrokerTag[],
  config: ModbusServerConfig,
  lock?: ModbusLock,
  opts?: { tableFor?: (tag: BrokerTag) => ModbusTable | null },
): BuildModbusMappingResult {
  const diagnostics: Diagnostic[] = [];
  const byName = new Map<string, BrokerTag>();
  for (const t of tags) byName.set(t.name, t);
  const inScope = (t: BrokerTag): boolean => config.controller === '*' || t.controller === config.controller;

  // Vị trí đã chiếm trong mỗi bảng: { start, end, tag } (end độc quyền).
  const used = new Map<ModbusTable, Array<{ start: number; end: number; tag: string }>>();
  for (const table of MODBUS_TABLES) used.set(table, []);
  const overlaps = (table: ModbusTable, start: number, end: number): string | undefined => {
    for (const r of used.get(table) as Array<{ start: number; end: number; tag: string }>) {
      if (start < r.end && r.start < end) return r.tag;
    }
    return undefined;
  };
  const reserve = (table: ModbusTable, start: number, end: number, tag: string): void => {
    (used.get(table) as Array<{ start: number; end: number; tag: string }>).push({ start, end, tag });
  };
  const entries: ModbusMapEntry[] = [];
  const holes: ModbusLockAssignment[] = [];
  const placed = new Set<string>();

  const fail = (code: 'COM-E001' | 'COM-E011' | 'COM-E012', message: string, hint: string): void => {
    diagnostics.push(diag(code, 'error', message, undefined, hint));
  };

  // 1. File khóa: tag còn trong project + đúng kiểu → giữ vị trí; tag đã
  //    xóa → giữ lỗ; kiểu không tương thích → COM-E001.
  const lockedByTag = new Map<string, ModbusLockAssignment>();
  if (lock !== undefined) {
    for (const a of [...lock.assignments].sort(compareLockAssignments)) {
      const tag = byName.get(a.tag);
      if (tag === undefined || !inScope(tag)) {
        reserve(a.table, a.address, a.address + a.regs, a.tag);
        holes.push(a);
        continue;
      }
      if (!tableAcceptsType(a.table, tag.type)) {
        fail(
          'COM-E001',
          `file khóa: tag '${a.tag}' (kiểu '${tag.type}') không tương thích bảng '${a.table}'`,
          `Sửa file khóa comms/modbus-${config.id}.lock.yaml hoặc xóa file để \`vcs comms lock\` sinh lại.`,
        );
        continue;
      }
      const clash = overlaps(a.table, a.address, a.address + a.regs);
      if (clash !== undefined) {
        fail(
          'COM-E011',
          `file khóa: địa chỉ ${a.table}[${String(a.address)}..${String(a.address + a.regs - 1)}] của tag '${a.tag}' chồng với tag '${clash}'`,
          `Sửa file khóa comms/modbus-${config.id}.lock.yaml (đổi địa chỉ một trong hai tag) rồi chạy lại.`,
        );
        continue;
      }
      // Tag có thể đổi kiểu sau khi khóa: giữ vùng max(regs khóa, regs
      // hiện tại) để word cũ không bị gán lại cho tag khác.
      const currentRegs = tag.type === 'Bool' ? 1 : registersForType(tag.type);
      reserve(a.table, a.address, a.address + Math.max(a.regs, currentRegs), a.tag);
      lockedByTag.set(a.tag, a);
      entries.push(toEntry(tag, a.table, a.address));
      placed.add(a.tag);
    }
  }

  // 2. map: ghi đè — thắng file khóa (địa chỉ khóa cũ thành lỗ).
  const overrideTags = new Set<string>();
  for (const o of config.map) {
    if (overrideTags.has(o.tag)) {
      fail('COM-E001', `map: tag '${o.tag}' ghi đè 2 lần`, `Chỉ giữ một mục map: cho tag '${o.tag}'.`);
      continue;
    }
    overrideTags.add(o.tag);
    const tag = byName.get(o.tag);
    if (tag === undefined || !inScope(tag)) {
      fail(
        'COM-E001',
        `map: tag '${o.tag}' không tồn tại (hoặc không thuộc controller '${config.controller}')`,
        `Sửa map: trong comms.yaml — tag phải có trong tags.yaml và thuộc controller của server '${config.id}'.`,
      );
      continue;
    }
    if (tag.type === 'String') {
      fail(
        'COM-E012',
        `map: tag '${o.tag}' kiểu 'String' không ánh xạ được sang Modbus`,
        `Bỏ tag '${o.tag}' khỏi map: (String không có bảng Modbus, M4 §6.2).`,
      );
      continue;
    }
    if (!tableAcceptsType(o.table, tag.type)) {
      fail(
        'COM-E001',
        `map: tag '${o.tag}' (kiểu '${tag.type}') không tương thích bảng '${o.table}'`,
        `Bool chỉ vào coil/discrete, số chỉ vào holding/input (M4 §6.3).`,
      );
      continue;
    }
    let regs: number;
    try {
      regs = tag.type === 'Bool' ? 1 : registersForType(tag.type);
    } catch (err) {
      if (err instanceof ModbusEncodingError) {
        fail('COM-E012', `map: tag '${o.tag}': ${err.message}`, `Bỏ tag '${o.tag}' khỏi map: (M4 §6.2).`);
        continue;
      }
      throw err;
    }
    // Ghi đè thắng khóa: gỡ entry khóa cũ của tag (địa chỉ cũ thành lỗ).
    const locked = lockedByTag.get(o.tag);
    if (locked !== undefined) {
      const idx = entries.findIndex((e) => e.tag === o.tag);
      if (idx >= 0) entries.splice(idx, 1);
      holes.push(locked);
      lockedByTag.delete(o.tag);
      placed.delete(o.tag);
      // Vị trí khóa cũ vẫn nằm trong `used` → thành lỗ, không gán lại.
    }
    const clash = overlaps(o.table, o.address, o.address + regs);
    if (clash !== undefined) {
      fail(
        'COM-E011',
        `map: địa chỉ ${o.table}[${String(o.address)}..${String(o.address + regs - 1)}] của tag '${o.tag}' chồng với tag '${clash}'`,
        `Đổi address của tag '${o.tag}' trong map: (comms.yaml) sang vùng trống.`,
      );
      continue;
    }
    reserve(o.table, o.address, o.address + regs, o.tag);
    entries.push(toEntry(tag, o.table, o.address));
    placed.add(o.tag);
  }

  // 3. autoMap: tag còn lại, theo thứ tự catalog, sau địa chỉ lớn nhất.
  for (const tag of tags) {
    if (!inScope(tag) || placed.has(tag.name)) continue;
    if (!matchGlob(config.autoMap.include, tag.name)) continue;
    if (!config.autoMap.memory && (tag.area === 'M' || tag.area === 'DB')) continue;
    const table = (opts?.tableFor ?? tableForTag)(tag);
    if (table === null) continue;
    let regs: number;
    try {
      regs = tag.type === 'Bool' ? 1 : registersForType(tag.type);
    } catch (err) {
      if (err instanceof ModbusEncodingError) continue; // String đã bị loại ở tableForTag.
      throw err;
    }
    const ranges = used.get(table) as Array<{ start: number; end: number; tag: string }>;
    let max = -1;
    for (const r of ranges) max = Math.max(max, r.end - 1);
    const address = max + 1;
    reserve(table, address, address + regs, tag.name);
    entries.push(toEntry(tag, table, address));
    placed.add(tag.name);
  }

  if (diagnostics.length > 0) return { ok: false, diagnostics };

  const maxAddress = {} as Record<ModbusTable, number>;
  for (const table of MODBUS_TABLES) {
    let max = -1;
    for (const r of used.get(table) as Array<{ start: number; end: number; tag: string }>) {
      max = Math.max(max, r.end - 1);
    }
    maxAddress[table] = max;
  }
  const addressIndex = new Map<string, { entry: ModbusMapEntry; wordIndex: number }>();
  for (const e of entries) {
    for (let w = 0; w < e.regs; w += 1) {
      addressIndex.set(`${e.table}:${String(e.address + w)}`, { entry: e, wordIndex: w });
    }
  }
  return {
    ok: true,
    mapping: {
      serverId: config.id,
      byteOrder: config.byteOrder,
      addressBase: config.addressBase,
      entries,
      holes,
      maxAddress,
      addressIndex,
    },
  };
}

/** Tra cứu entry phủ địa chỉ trong bảng (kèm chỉ số word trong entry). */
export function lookupAddress(
  mapping: ModbusMapping,
  table: ModbusTable,
  address: number,
): { entry: ModbusMapEntry; wordIndex: number } | undefined {
  return mapping.addressIndex.get(`${table}:${String(address)}`);
}

/** Các assignment của mapping (entry + lỗ) để ghi file khóa. */
export function mappingAssignments(mapping: ModbusMapping): ModbusLockAssignment[] {
  const fromEntries: ModbusLockAssignment[] = mapping.entries.map((e) => ({
    tag: e.tag,
    table: e.table,
    address: e.address,
    regs: e.regs,
  }));
  return [...fromEntries, ...mapping.holes].sort(compareLockAssignments);
}
