// File khóa địa chỉ Modbus — @vcs/comms (M4 §6.3).
// `comms/modbus-<id>.lock.yaml` ghim địa chỉ đã gán: tag bị xóa khỏi project
// vẫn giữ lỗ (địa chỉ không được gán lại cho tag khác), tag thêm mới được
// gán sau địa chỉ lớn nhất. `vcs comms lock` ghi đè/hợp nhất file này
// (xem docs/open-questions.md/OQ-412).
// Định dạng (tất định — không có timestamp để chạy lại cho cùng nội dung):
//   schemaVersion: 1
//   serverId: modbus-plc1
//   assignments:
//     - { tag: BTN_START, table: discrete, address: 0, regs: 1 }

import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { z } from 'zod';
import { diag, type Diagnostic } from '@vcs/schemas';
import { modbusTableSchema, type ModbusTable } from './config.js';

export interface ModbusLockAssignment {
  tag: string;
  table: ModbusTable;
  address: number;
  regs: number;
}

export interface ModbusLock {
  schemaVersion: 1;
  serverId: string;
  assignments: ModbusLockAssignment[];
}

const modbusLockAssignmentSchema = z.object({
  tag: z.string().min(1),
  table: modbusTableSchema,
  address: z.number().int().min(0),
  regs: z.number().int().min(1).max(4),
});

const modbusLockSchema = z.object({
  schemaVersion: z.literal(1),
  serverId: z.string().min(1),
  assignments: z.array(modbusLockAssignmentSchema).default([]),
});

/** Thứ tự bảng dùng khi sắp xếp assignment (ổn định, theo §6.3). */
export const LOCK_TABLE_ORDER: readonly ModbusTable[] = ['discrete', 'coil', 'input', 'holding'];

export function compareLockAssignments(a: ModbusLockAssignment, b: ModbusLockAssignment): number {
  const ta = LOCK_TABLE_ORDER.indexOf(a.table);
  const tb = LOCK_TABLE_ORDER.indexOf(b.table);
  if (ta !== tb) return ta - tb;
  if (a.address !== b.address) return a.address - b.address;
  return a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0;
}

export type ParseModbusLockResult =
  | { ok: true; lock: ModbusLock }
  | { ok: false; diagnostics: Diagnostic[] };

/**
 * Đọc file khóa từ text YAML. Sai schema/sai serverId → COM-E001 (không
 * ném — CLI in diagnostics và exit 2).
 */
export function parseModbusLock(
  text: string,
  expectedServerId: string,
  file?: string,
): ParseModbusLockResult {
  let data: unknown;
  try {
    data = parseYaml(text);
  } catch (err) {
    const line = yamlErrorLine(err);
    // exactOptionalPropertyTypes: chỉ đưa `line` vào loc khi có giá trị.
    const loc = file === undefined ? undefined : line === undefined ? { file } : { file, line };
    return {
      ok: false,
      diagnostics: [
        diag(
          'COM-E001',
          'error',
          `file khóa Modbus${file === undefined ? '' : ` '${file}'`} không phải YAML hợp lệ: ${yamlErrorMessage(err)}`,
          loc,
          'Sửa file khóa theo định dạng ở M4 §6.3, hoặc xóa file để `vcs comms lock` sinh lại.',
        ),
      ],
    };
  }
  const parsed = modbusLockSchema.safeParse(data);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      diagnostics: [
        diag(
          'COM-E001',
          'error',
          `file khóa Modbus${file === undefined ? '' : ` '${file}'`} không hợp lệ: ${first === undefined ? 'schema sai' : `${first.path.join('.')}: ${first.message}`}`,
          file === undefined ? undefined : { file },
          'Sửa file khóa theo định dạng ở M4 §6.3, hoặc xóa file để `vcs comms lock` sinh lại.',
        ),
      ],
    };
  }
  const lock = parsed.data;
  if (lock.serverId !== expectedServerId) {
    return {
      ok: false,
      diagnostics: [
        diag(
          'COM-E001',
          'error',
          `file khóa Modbus${file === undefined ? '' : ` '${file}'`} thuộc server '${lock.serverId}', không phải '${expectedServerId}'`,
          file === undefined ? undefined : { file },
          `Dùng file khóa đúng server, hoặc chạy \`vcs comms lock --server ${expectedServerId}\` để sinh lại.`,
        ),
      ],
    };
  }
  return { ok: true, lock };
}

function yamlErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message.split('\n')[0] as string : String(err);
}

function yamlErrorLine(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'linePos' in err) {
    const pos = (err as { linePos?: Array<{ line: number }> }).linePos;
    const first = pos?.[0];
    if (first !== undefined) return first.line;
  }
  return undefined;
}

/** Serialize lock thành YAML tất định (assignments đã sắp xếp). */
export function modbusLockToYaml(lock: ModbusLock): string {
  const sorted = [...lock.assignments].sort(compareLockAssignments);
  return stringifyYaml({
    schemaVersion: 1,
    serverId: lock.serverId,
    assignments: sorted.map((a) => ({ tag: a.tag, table: a.table, address: a.address, regs: a.regs })),
  });
}
