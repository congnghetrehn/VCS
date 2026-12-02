// Modbus adapter (external:modbus) — @vcs/comms (M4 §6.5–§6.6, §9, P4.3).
// Đọc Q từ PLC (gom khối gapMax, đọc lỗ trả 0 theo gapPolicy zero), ghi I
// khi đổi (gom khối CHỈ các entry liên tục — ghi qua lỗ chưa map sẽ bị server
// P4.2 từ chối cả khối bằng exception 2, §6.4; xem OQ-413). Scale trong
// mapping chỉ ghi nhận, KHÔNG áp dụng (như server P4.2).
// Nối lại + ghi lại toàn bộ do ExternalAdapterBase điều phối.

import { z } from 'zod';
import type { TagValue } from '@vcs/schemas';
import { ModbusEncodingError } from './errors.js';
import {
  decodeValueFromRegisters,
  encodeValueToRegisters,
  type ByteOrder,
} from './encoding.js';
import {
  groupBlocks,
  MODBUS_MAX_READ_BITS,
  MODBUS_MAX_READ_REGISTERS,
  MODBUS_MAX_WRITE_BITS,
  MODBUS_MAX_WRITE_REGISTERS,
  type ModbusTcpClient,
} from './client.js';
import type { ModbusMapEntry, ModbusMapping } from './mapping.js';
import type { ModbusTable } from './config.js';
import { ExternalAdapterBase, type ExternalAdapterOptions } from '../external/adapter.js';

/** Cấu hình adapter trong `ControllerDef.config` (endpoint lấy từ `def.endpoint`). */
export const modbusAdapterConfigSchema = z.object({
  unitId: z.number().int().min(0).max(255).default(1),
  pollMs: z.number().int().min(1).default(50),
  writeMs: z.number().int().min(1).default(20),
  timeoutMs: z.number().int().min(1).default(1000),
  retries: z.number().int().min(0).default(2),
  byteOrder: z.enum(['ABCD', 'CDAB', 'BADC', 'DCBA']).default('ABCD'),
  onDisconnect: z.enum(['hold', 'zero']).default('hold'),
  gapMax: z.number().int().min(0).default(4),
  /** Đường dẫn file mapping (YAML `{map:, autoMap:}`), tương đối projectDir. */
  mapping: z.string().min(1).optional(),
  autoMap: z.object({ enabled: z.boolean().default(true) }).default({ enabled: true }),
});

export type ModbusAdapterConfig = z.infer<typeof modbusAdapterConfigSchema>;

/** Phân tích `endpoint` của controller ngoài thành host/port. Sai → lỗi COM-E001. */
export function parseTcpEndpoint(endpoint: string): { host: string; port: number } {
  const m = /^tcp:\/\/([^:/]+):(\d+)$/.exec(endpoint);
  if (m === null) {
    throw new Error(`COM-E001: endpoint '${endpoint}' phải có dạng tcp://host:port`);
  }
  const port = Number(m[2]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`COM-E001: endpoint '${endpoint}' có port ngoài 1..65535`);
  }
  return { host: m[1] as string, port };
}

interface ReadBlock {
  table: ModbusTable;
  start: number;
  end: number;
  entries: ModbusMapEntry[];
}


export interface ModbusAdapterOptions extends ExternalAdapterOptions {
  client: ModbusTcpClient;
  mapping: ModbusMapping;
  /** area từng tag (từ TagDef) — mapping không mang area. */
  tagAreas: ReadonlyMap<string, 'I' | 'Q' | 'M' | 'DB'>;
  gapMax?: number;
}

export class ModbusAdapter extends ExternalAdapterBase {
  readonly #client: ModbusTcpClient;
  readonly #mapping: ModbusMapping;
  readonly #byteOrder: ByteOrder;
  readonly #gapMax: number;
  readonly #entryByTag = new Map<string, ModbusMapEntry>();
  readonly #readBlocks: ReadBlock[] = [];
  /** Tag đã báo COM-W011 do mã hóa ghi lỗi (báo một lần). */
  readonly #encodeWarned = new Set<string>();

  constructor(id: string, opts: ModbusAdapterOptions) {
    const { client, mapping, tagAreas, gapMax, ...baseOpts } = opts;
    const mappedInputs = new Set<string>();
    const mappedOutputs = new Set<string>();
    for (const e of mapping.entries) {
      const area = tagAreas.get(e.tag);
      if (area === 'I') mappedInputs.add(e.tag);
      else if (area === 'Q') mappedOutputs.add(e.tag);
    }
    super(id, { ...baseOpts, mappedInputs, mappedOutputs });
    this.#client = client;
    this.#mapping = mapping;
    this.#byteOrder = mapping.byteOrder;
    this.#gapMax = gapMax ?? 4;
    for (const e of mapping.entries) this.#entryByTag.set(e.tag, e);
    // Entry tag I vào discrete/input không ghi được → lỗi cấu hình ngay
    // (COM-E001, §6.6: chiều ghi chỉ coil/holding).
    for (const e of mapping.entries) {
      const area = tagAreas.get(e.tag);
      if (area === 'I' && e.table !== 'coil' && e.table !== 'holding') {
        throw new Error(
          `COM-E001: tag I '${e.tag}' map vào bảng '${e.table}' (chỉ đọc) — chiều ghi sang PLC chỉ dùng coil/holding (M4 §6.6)`,
        );
      }
    }
    this.#buildReadBlocks(tagAreas);
  }

  #buildReadBlocks(tagAreas: ReadonlyMap<string, 'I' | 'Q' | 'M' | 'DB'>): void {
    const byTable = new Map<ModbusTable, ModbusMapEntry[]>();
    for (const e of this.#mapping.entries) {
      if (tagAreas.get(e.tag) !== 'Q') continue;
      const list = byTable.get(e.table) ?? [];
      list.push(e);
      byTable.set(e.table, list);
    }
    for (const [table, entries] of byTable) {
      const isBits = table === 'coil' || table === 'discrete';
      const maxBlock = isBits ? MODBUS_MAX_READ_BITS : MODBUS_MAX_READ_REGISTERS;
      const blocks = groupBlocks(
        entries.map((e) => ({ address: e.address, regs: e.regs })),
        this.#gapMax,
        maxBlock,
      );
      for (const b of blocks) {
        this.#readBlocks.push({
          table,
          start: b.start,
          end: b.end,
          entries: entries.filter((e) => e.address >= b.start && e.address + e.regs <= b.end),
        });
      }
    }
  }

  protected async connectTransport(): Promise<void> {
    await this.#client.connect();
  }

  protected async disconnectTransport(): Promise<void> {
    await this.#client.disconnect();
  }

  protected async pollOnce(): Promise<void> {
    for (const block of this.#readBlocks) {
      const values = await this.#readBlock(block);
      for (const entry of block.entries) {
        try {
          this.updateQ(entry.tag, this.#decodeEntry(entry, block, values));
        } catch (err) {
          if (err instanceof ModbusEncodingError) {
            this.updateQBad(entry.tag, err.message);
            continue;
          }
          throw err;
        }
      }
    }
  }

  async #readBlock(block: ReadBlock): Promise<boolean[] | number[]> {
    const quantity = block.end - block.start;
    switch (block.table) {
      case 'coil':
        return this.#client.readCoils(block.start, quantity);
      case 'discrete':
        return this.#client.readDiscrete(block.start, quantity);
      case 'holding':
        return this.#client.readHolding(block.start, quantity);
      case 'input':
        return this.#client.readInput(block.start, quantity);
    }
    // Không tới được (bảng đã liệt kê hết) — phòng thủ cho typecheck.
    throw new Error(`ModbusAdapter: bảng '${String(block.table)}' không hỗ trợ đọc`);
  }

  #decodeEntry(entry: ModbusMapEntry, block: ReadBlock, values: boolean[] | number[]): TagValue {
    const off = entry.address - block.start;
    if (entry.type === 'Bool') {
      return (values as boolean[])[off] as boolean;
    }
    const regs = (values as number[]).slice(off, off + entry.regs);
    return decodeValueFromRegisters(entry.type, regs, this.#byteOrder);
  }

  protected async flushOnce(): Promise<void> {
    const dirty = this.takeDirtyInputs();
    if (dirty.length === 0) return;
    // Mã hóa từng entry trước (lỗi mã hóa → COM-W011 một lần, bỏ entry đó
    // khỏi đợt ghi này, KHÔNG coi là lỗi transport).
    const encodable: { entry: ModbusMapEntry; value: TagValue; words: number[] | undefined }[] = [];
    for (const d of dirty) {
      const entry = this.#entryByTag.get(d.name);
      if (entry === undefined) {
        this.confirmSent([d]);
        continue;
      }
      try {
        const words = entry.type === 'Bool' ? undefined : encodeValueToRegisters(entry.type, d.value, this.#byteOrder);
        encodable.push({ entry, value: d.value, words });
      } catch (err) {
        if (err instanceof ModbusEncodingError) {
          if (!this.#encodeWarned.has(d.name)) {
            this.#encodeWarned.add(d.name);
            this.emitWarning('COM-W011', `tag '${d.name}': ${err.message} — bỏ qua lần ghi này, quality 'bad'`);
          }
          continue;
        }
        throw err;
      }
    }
    // Gom khối ghi: chỉ các entry LIÊN TỤC (gapMax không áp cho ghi — xem đầu file).
    const byTable = new Map<'coil' | 'holding', { entry: ModbusMapEntry; value: TagValue; words: number[] | undefined }[]>();
    for (const item of encodable) {
      const table = item.entry.table as 'coil' | 'holding';
      const list = byTable.get(table) ?? [];
      list.push(item);
      byTable.set(table, list);
    }
    for (const [table, items] of byTable) {
      const maxBlock = table === 'coil' ? MODBUS_MAX_WRITE_BITS : MODBUS_MAX_WRITE_REGISTERS;
      const blocks = groupBlocks(
        items.map((i) => ({ address: i.entry.address, regs: i.entry.regs })),
        0,
        maxBlock,
      );
      for (const b of blocks) {
        const inBlock = items.filter((i) => i.entry.address >= b.start && i.entry.address + i.entry.regs <= b.end);
        await this.#writeBlock(table, b.start, b.end, inBlock);
        this.confirmSent(inBlock.map((i) => ({ name: i.entry.tag, value: i.value })));
      }
    }
  }

  async #writeBlock(
    table: 'coil' | 'holding',
    start: number,
    end: number,
    items: { entry: ModbusMapEntry; value: TagValue; words: number[] | undefined }[],
  ): Promise<void> {
    if (table === 'coil') {
      const bits: boolean[] = new Array<boolean>(end - start).fill(false);
      for (const item of items) {
        bits[item.entry.address - start] = item.value === true;
      }
      await this.#client.writeCoils(start, bits);
      return;
    }
    const regs: number[] = new Array<number>(end - start).fill(0);
    for (const item of items) {
      const words = item.words ?? [];
      words.forEach((w, k) => {
        regs[item.entry.address - start + k] = w;
      });
    }
    await this.#client.writeRegisters(start, regs);
  }

  /** Số khối đọc/ghi đã dựng (cho test/diagnostic). */
  get readBlockCount(): number {
    return this.#readBlocks.length;
  }
}
