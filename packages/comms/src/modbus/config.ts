// Cấu hình Modbus server — @vcs/comms (M4 §5.1 mục modbusServers, §6.3–§6.4).
// Chỉ phần Modbus của comms.yaml (phần OPC UA do P4.4 thêm). Validate bằng
// zod; lỗi schema → COM-E001 ở CLI/server (file/dòng lấy từ lỗi YAML/zod).

import { z } from 'zod';
import { BYTE_ORDERS, type ByteOrder } from './encoding.js';

export type ModbusTable = 'coil' | 'discrete' | 'holding' | 'input';

export const MODBUS_TABLES: readonly ModbusTable[] = ['discrete', 'coil', 'input', 'holding'];

/** FC đọc chính của mỗi bảng (dùng cho cột `fc` của CSV, §6.3). */
export const TABLE_READ_FC: Record<ModbusTable, 1 | 2 | 3 | 4> = {
  coil: 1,
  discrete: 2,
  holding: 3,
  input: 4,
};

export const modbusTableSchema = z.enum(['coil', 'discrete', 'holding', 'input']);

export const modbusMapOverrideSchema = z.object({
  tag: z.string().min(1),
  table: modbusTableSchema,
  address: z.number().int().min(0),
});

export type ModbusMapOverride = z.output<typeof modbusMapOverrideSchema>;

export const modbusServerConfigSchema = z.object({
  id: z.string().min(1),
  controller: z.string().min(1),
  enabled: z.boolean().default(true),
  host: z.string().default('127.0.0.1'),
  /** Cổng TCP; 0 = hệ điều hành cấp cổng (mẫu §13.2 cho test — server.port đọc lại cổng thật). */
  port: z.number().int().min(0).max(65535).default(1502),
  unitIds: z.array(z.number().int().min(0).max(255)).min(1).default([1]),
  byteOrder: z.enum(BYTE_ORDERS).default('ABCD'),
  addressBase: z.union([z.literal(0), z.literal(1)]).default(0),
  gapPolicy: z.enum(['zero', 'exception']).default('zero'),
  readOnlyException: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3),
  /** unitId không thuộc unitIds → không trả lời (mặc định) hay trả exception 4. */
  unknownUnit: z.enum(['ignore', 'exception']).default('ignore'),
  autoMap: z
    .object({
      include: z.string().default('*'),
      memory: z.boolean().default(true),
    })
    .default({ include: '*', memory: true }),
  map: z.array(modbusMapOverrideSchema).default([]),
  limits: z
    .object({
      maxConnections: z.number().int().min(1).default(16),
      idleTimeoutMs: z.number().int().min(0).default(60000),
    })
    .default({ maxConnections: 16, idleTimeoutMs: 60000 }),
});

export type ModbusServerConfig = z.output<typeof modbusServerConfigSchema>;

/** File comms.yaml — P4.2 chỉ đọc `modbusServers` (khóa OPC UA bị lược bỏ,
 * P4.4 thêm schema đầy đủ). */
export const modbusCommsFileSchema = z.object({
  modbusServers: z.array(modbusServerConfigSchema).default([]),
});

export type ModbusCommsFile = z.output<typeof modbusCommsFileSchema>;

/** Mặc định cho một server Modbus (spec §18: port 1502, bind 127.0.0.1). */
export function defaultModbusServerConfig(id: string, controller: string): ModbusServerConfig {
  return modbusServerConfigSchema.parse({ id, controller });
}

export type { ByteOrder };
