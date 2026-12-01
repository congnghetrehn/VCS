// Xuất CSV bảng địa chỉ Modbus — @vcs/comms (M4 §6.3).
// File `modbus-map.generated.csv` (tên file theo server: xem CLI):
//   table,address0,addressDisplay(addressBase),fc,tag,type,regs,access,unit,scaleRaw→Eng,controller
// - addressDisplay = address0 + addressBase (addressBase 0|1 — PDU luôn 0-based).
// - fc = FC đọc chính của bảng (coil 1, discrete 2, holding 3, input 4).
// - Hàng sắp theo bảng (discrete, coil, input, holding) rồi địa chỉ tăng.
// - access: read | read/write (theo quyền ghi lúc dựng mapping).

import { TABLE_READ_FC } from './config.js';
import { LOCK_TABLE_ORDER } from './lock.js';
import type { ModbusMapping } from './mapping.js';

export const MODBUS_CSV_HEADER =
  'table,address0,addressDisplay(addressBase),fc,tag,type,regs,access,unit,scaleRaw→Eng,controller';

function csvCell(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n') || value.includes('\r')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** Serialize mapping thành CSV (kết thúc bằng newline, LF). */
export function modbusMappingToCsv(mapping: ModbusMapping): string {
  const rows = [...mapping.entries].sort((a, b) => {
    const ta = LOCK_TABLE_ORDER.indexOf(a.table);
    const tb = LOCK_TABLE_ORDER.indexOf(b.table);
    if (ta !== tb) return ta - tb;
    return a.address - b.address;
  });
  const lines = [MODBUS_CSV_HEADER];
  for (const e of rows) {
    const scale =
      e.scale === undefined
        ? ''
        : `${String(e.scale.rawMin)}-${String(e.scale.rawMax)}→${String(e.scale.engMin)}-${String(e.scale.engMax)}`;
    lines.push(
      [
        e.table,
        String(e.address),
        String(e.address + mapping.addressBase),
        String(TABLE_READ_FC[e.table]),
        e.tag,
        e.type,
        String(e.regs),
        e.access,
        e.unit ?? '',
        scale,
        e.controller,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}
