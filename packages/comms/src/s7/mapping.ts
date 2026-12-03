// Bảng địa chỉ S7 + image thô — @vcs/comms (M5 §7.6).
// KHÁC Modbus (§6.3): S7 dùng địa chỉ THẬT của tag (từ catalog — area +
// address), không tự gán. Image I/Q/M/DB dựng từ tag của controller;
// byte nào không có tag thì đọc ra 0, ghi theo `unmapped` (store/ignore/error).
// String bị loại khỏi mapping (M1 chưa hỗ trợ String — OQ-087).

import { diag, type DataType, type Diagnostic } from '@vcs/schemas';
import { sizeOf } from '@vcs/runtime-iec';
import type { BrokerTag } from '@vcs/kernel';
import { parseS7Address, type S7Area } from './codec.js';

export interface S7MapEntry {
  tag: string;
  area: S7Area;
  db: number;
  byte: number;
  /** Bit trong byte (Bool); các kiểu khác = 0. */
  bit: number;
  /** Số byte tag chiếm trong image (Bool = 1 byte chứa, chỉ 1 bit có nghĩa). */
  sizeBytes: number;
  type: DataType;
  controller: string;
  writable: boolean;
}

/** Một byte image được phủ bởi entry nào (kèm offset trong entry). */
export interface S7ByteCoverage {
  entry: S7MapEntry;
  offsetInEntry: number;
}

export interface S7Mapping {
  serverId: string;
  entries: readonly S7MapEntry[];
  /** Kích thước image (byte) mỗi vùng I/Q/M; DB → map db → size. */
  imageSizes: { I: number; Q: number; M: number; DB: ReadonlyMap<number, number> };
  /** Tag String bị bỏ qua (M1 chưa hỗ trợ String — OQ-087). */
  skippedStrings: readonly string[];
  /** Tag `sym:` bị bỏ qua (S7 classic không hỗ trợ symbolic — S7-E010 phía client). */
  skippedSymbolic: readonly string[];
  /**
   * Tra cứu nhanh (area, db, byte) → mọi entry phủ byte đó (một byte có thể
   * chứa nhiều tag Bool ở các bit khác nhau).
   */
  byteIndex: ReadonlyMap<string, readonly S7ByteCoverage[]>;
}

export type BuildS7MappingResult =
  | { ok: true; mapping: S7Mapping }
  | { ok: false; diagnostics: Diagnostic[] };

export function s7ByteKey(area: S7Area, db: number, byte: number): string {
  return `${area}:${String(db)}:${String(byte)}`;
}

/**
 * Dựng bảng S7 từ BrokerTag[] + controller của server.
 * Lỗi gom hết vào diagnostics, không ném: địa chỉ tag không parse được
 * (COM-E001), hai tag chồng địa chỉ (COM-E011). Tag String / `sym:` được
 * bỏ qua (ghi vào skippedStrings / skippedSymbolic) thay vì lỗi — chúng là
 * địa chỉ/kiểu hợp lệ trong catalog, chỉ không phục vụ được qua S7 classic.
 */
export function buildS7Mapping(
  tags: readonly BrokerTag[],
  serverId: string,
  controller: string,
): BuildS7MappingResult {
  const diagnostics: Diagnostic[] = [];
  const entries: S7MapEntry[] = [];
  const skippedStrings: string[] = [];
  const skippedSymbolic: string[] = [];
  const imageSizes = { I: 0, Q: 0, M: 0, DB: new Map<number, number>() };
  const byteIndex = new Map<string, S7ByteCoverage[]>();
  const inScope = (t: BrokerTag): boolean => controller === '*' || t.controller === controller;

  for (const tag of tags) {
    if (!inScope(tag)) continue;
    if (tag.type === 'String') {
      skippedStrings.push(tag.name);
      continue;
    }
    if (tag.address.startsWith('sym:')) {
      skippedSymbolic.push(tag.name);
      continue;
    }
    const parsed = parseS7Address(tag.address);
    if (parsed === undefined) {
      diagnostics.push(
        diag(
          'COM-E001',
          'error',
          `tag '${tag.name}' có địa chỉ S7 không hợp lệ ('${tag.address}')`,
          undefined,
          `Sửa address của tag '${tag.name}' trong tags.yaml (dạng %I0.0, %Q1.7, %M0.0, DB1.DBW0).`,
        ),
      );
      continue;
    }
    const size = sizeOf(tag.type);
    if (size === undefined) {
      diagnostics.push(
        diag(
          'COM-E001',
          'error',
          `tag '${tag.name}' kiểu '${tag.type}' không có kích thước S7`,
          undefined,
          `Bỏ tag '${tag.name}' khỏi controller '${controller}' hoặc đổi kiểu.`,
        ),
      );
      continue;
    }
    const entry: S7MapEntry = {
      tag: tag.name,
      area: parsed.area,
      db: parsed.db,
      byte: parsed.byte,
      bit: parsed.bit,
      sizeBytes: size,
      type: tag.type,
      controller: tag.controller,
      writable: tag.writable,
    };
    // Chồng địa chỉ: Bool chỉ chồng khi cùng byte+bit; kiểu khác chồng khi
    // khoảng byte giao nhau.
    let clash: string | undefined;
    for (let b = 0; b < entry.sizeBytes; b += 1) {
      for (const cov of byteIndex.get(s7ByteKey(entry.area, entry.db, entry.byte + b)) ?? []) {
        if (entry.type === 'Bool' && cov.entry.type === 'Bool') {
          if (cov.entry.byte === entry.byte && cov.entry.bit === entry.bit) clash = cov.entry.tag;
        } else {
          clash = cov.entry.tag;
        }
        if (clash !== undefined) break;
      }
      if (clash !== undefined) break;
    }
    if (clash !== undefined) {
      diagnostics.push(
        diag(
          'COM-E011',
          'error',
          `tag '${entry.tag}' (${entry.area}${entry.db > 0 ? String(entry.db) : ''} byte ${String(entry.byte)}${entry.type === 'Bool' ? `.${String(entry.bit)}` : ''}) chồng địa chỉ với tag '${clash}'`,
          undefined,
          `Đổi address của một trong hai tag trong tags.yaml.`,
        ),
      );
      continue;
    }
    entries.push(entry);
    for (let b = 0; b < entry.sizeBytes; b += 1) {
      const key = s7ByteKey(entry.area, entry.db, entry.byte + b);
      const list = byteIndex.get(key) ?? [];
      list.push({ entry, offsetInEntry: b });
      byteIndex.set(key, list);
    }
    if (entry.area === 'DB') {
      const cur = imageSizes.DB.get(entry.db) ?? 0;
      imageSizes.DB.set(entry.db, Math.max(cur, entry.byte + entry.sizeBytes));
    } else {
      imageSizes[entry.area] = Math.max(imageSizes[entry.area], entry.byte + entry.sizeBytes);
    }
  }

  if (diagnostics.length > 0) return { ok: false, diagnostics };
  return {
    ok: true,
    mapping: { serverId, entries, imageSizes, skippedStrings, skippedSymbolic, byteIndex },
  };
}

/** Tra cứu mọi entry phủ một byte image (area, db, byte); [] = chưa map. */
export function lookupS7Bytes(
  mapping: S7Mapping,
  area: S7Area,
  db: number,
  byte: number,
): readonly S7ByteCoverage[] {
  return mapping.byteIndex.get(s7ByteKey(area, db, byte)) ?? [];
}

/** Địa chỉ S7 hiển thị cho một entry mapping (DB1.DBX2.0, %Q0.0, %IW64…). */
export function s7EntryAddress(e: {
  area: string;
  db: number;
  byte: number;
  bit: number;
  type: string;
  sizeBytes: number;
}): string {
  if (e.area === 'DB') {
    if (e.type === 'Bool') return `DB${String(e.db)}.DBX${String(e.byte)}.${String(e.bit)}`;
    const letter = e.sizeBytes === 1 ? 'B' : e.sizeBytes === 2 ? 'W' : 'D';
    return `DB${String(e.db)}.DB${letter}${String(e.byte)}`;
  }
  if (e.type === 'Bool') return `%${e.area}${String(e.byte)}.${String(e.bit)}`;
  const letter = e.sizeBytes === 1 ? 'B' : e.sizeBytes === 2 ? 'W' : 'D';
  return `%${e.area}${letter}${String(e.byte)}`;
}

/**
 * Mapping S7 → CSV (cho exportCsv của GatewayManager; cùng mẫu Modbus/OPC UA).
 * Cột: address,area,db,byte,bit,tag,type,access,controller.
 */
export function s7MappingToCsv(mapping: S7Mapping): string {
  const lines = ['address,area,db,byte,bit,tag,type,access,controller'];
  for (const e of mapping.entries) {
    lines.push(
      [
        s7EntryAddress(e),
        e.area,
        String(e.db),
        String(e.byte),
        String(e.bit),
        e.tag,
        e.type,
        e.writable ? 'read/write' : 'read',
        e.controller,
      ].join(','),
    );
  }
  return lines.join('\n') + '\n';
}
