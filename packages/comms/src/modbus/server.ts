// Modbus TCP server — @vcs/comms (M4 §6.4).
// `ModbusRequestHandler` xử lý yêu cầu PDU (không mạng — test được trực
// tiếp); `ModbusTcpServer` là vỏ `node:net` (một FrameParser + xử lý tuần
// tự theo thứ tự đến cho mỗi kết nối).
// Đọc qua broker.readMany; ghi tất-cả-hoặc-không đúng §6.4 (unmapped → 2,
// read-only → readOnlyException, partial multi-word → 3, RANGE/TYPE → 3),
// rồi broker.write(..., 'gateway') cho từng tag (xếp hàng — hiệu lực ở đầu
// bước kế hoặc ngay nếu đang tạm dừng).
// `unitId` không thuộc unitIds → không trả lời (mặc định `ignore`) và ghi
// log; `unknownUnit: exception` → trả exception 4 (tier B, OQ-412).

import { createServer, type Server, type Socket } from 'node:net';
import { validateTagValue, type TagBroker } from '@vcs/kernel';
import { diag, type Diagnostic } from '@vcs/schemas';
import {
  decodeFrame,
  decodeRequest,
  encodeException,
  encodeFrame,
  encodeReadCoilsResponse,
  encodeReadRegistersResponse,
  encodeWriteMultipleResponse,
  encodeWriteSingleResponse,
  FrameParser,
  type ModbusRequest,
} from './codec.js';
import type { ModbusExceptionCode } from './errors.js';
import { ModbusEncodingError } from './errors.js';
import { decodeValueFromRegisters, encodeValueToRegisters } from './encoding.js';
import type { ModbusServerConfig, ModbusTable } from './config.js';
import { lookupAddress, type ModbusMapping } from './mapping.js';

/** Lỗi khởi động/chạy server có mã diagnostic (§5.2, §15). */
export class ModbusServerError extends Error {
  readonly code: 'COM-E001' | 'COM-E002';
  readonly hint: string | undefined;
  constructor(code: 'COM-E001' | 'COM-E002', message: string, hint?: string) {
    super(message);
    this.name = 'ModbusServerError';
    this.code = code;
    this.hint = hint;
  }
}

export type ModbusServerEvent =
  | { kind: 'connect'; remote: string }
  | { kind: 'disconnect'; remote: string; reason?: string }
  | { kind: 'unknown-unit'; unitId: number; txId: number }
  | { kind: 'frame-error'; remote: string; reason: string }
  | { kind: 'connection-limit'; remote: string }
  | { kind: 'warning'; diagnostic: Diagnostic }
  /** Một khung yêu cầu đã giải mã xong (P4.6 RingLog verbose — chỉ ghi khi bật verbose). */
  | { kind: 'request'; txId: number; unitId: number; fc: number };

export interface ModbusServerStats {
  requestsByFc: Record<number, number>;
  exceptions: number;
  bytesIn: number;
  bytesOut: number;
  /** Số kết nối đang mở. */
  connections: number;
  totalConnections: number;
  startedAtWallMs: number;
}

const TABLE_BY_FC: Record<number, ModbusTable> = { 1: 'coil', 2: 'discrete', 3: 'holding', 4: 'input' };
const WRITE_TABLE_BY_FC: Record<number, ModbusTable> = { 5: 'coil', 15: 'coil', 6: 'holding', 16: 'holding' };

function remoteOf(socket: Socket): string {
  return `${socket.remoteAddress ?? '?'}:${String(socket.remotePort ?? '?')}`;
}

/** Xử lý một yêu cầu Modbus (PDU) — thuần, không mạng. */
export class ModbusRequestHandler {
  readonly #broker: TagBroker;
  readonly #mapping: ModbusMapping;
  readonly #config: ModbusServerConfig;
  readonly #onEvent: ((e: ModbusServerEvent) => void) | undefined;
  readonly #requestsByFc: Record<number, number> = {};
  #exceptions = 0;

  constructor(opts: {
    broker: TagBroker;
    mapping: ModbusMapping;
    config: ModbusServerConfig;
    onEvent?: (e: ModbusServerEvent) => void;
  }) {
    if (opts.mapping.serverId !== opts.config.id) {
      throw new ModbusServerError(
        'COM-E001',
        `mapping thuộc server '${opts.mapping.serverId}', không khớp cấu hình server '${opts.config.id}'`,
        `Dựng mapping bằng buildModbusMapping với đúng cấu hình của server '${opts.config.id}'.`,
      );
    }
    this.#broker = opts.broker;
    this.#mapping = opts.mapping;
    this.#config = opts.config;
    this.#onEvent = opts.onEvent;
  }

  /** Số request theo FC + số exception (phục vụ thống kê §6.4). */
  getStats(): { requestsByFc: Record<number, number>; exceptions: number } {
    return { requestsByFc: { ...this.#requestsByFc }, exceptions: this.#exceptions };
  }

  /**
   * Xử lý một khung đã tách: trả khung MBAP phản hồi, hoặc null khi không
   * trả lời (unitId lạ với `unknownUnit: ignore`).
   */
  handle(txId: number, unitId: number, pdu: Uint8Array): Uint8Array | null {
    const decoded = decodeRequest(pdu);
    const fc = decoded.ok ? decoded.request.fc : decoded.fc;
    if (decoded.ok) {
      this.#requestsByFc[decoded.request.fc] = (this.#requestsByFc[decoded.request.fc] ?? 0) + 1;
      this.#onEvent?.({ kind: 'request', txId, unitId, fc });
    }
    if (!this.#config.unitIds.includes(unitId)) {
      this.#onEvent?.({ kind: 'unknown-unit', unitId, txId });
      if (this.#config.unknownUnit === 'ignore') return null;
      if (pdu.length === 0) return null; // Không có FC để trả exception.
      return this.#exception(txId, unitId, fc, 4);
    }
    if (!decoded.ok) {
      return this.#exception(txId, unitId, decoded.fc, decoded.code);
    }
    const request = decoded.request;
    const result = request.kind === 'read' ? this.#executeRead(request) : this.#executeWrite(request);
    if (!result.ok) {
      return this.#exception(txId, unitId, request.fc, result.code);
    }
    return encodeFrame(txId, unitId, result.pdu);
  }

  #exception(txId: number, unitId: number, fc: number, code: ModbusExceptionCode): Uint8Array {
    this.#exceptions += 1;
    return encodeFrame(txId, unitId, encodeException(fc, code));
  }

  #executeRead(
    request: Extract<ModbusRequest, { kind: 'read' }>,
  ): { ok: true; pdu: Uint8Array } | { ok: false; code: ModbusExceptionCode } {
    const table = TABLE_BY_FC[request.fc] as ModbusTable;
    const max = this.#mapping.maxAddress[table];
    const isBits = request.fc === 1 || request.fc === 2;
    // Thu thập tag phủ lên khoảng yêu cầu (đọc một lần qua readMany).
    const namesSet = new Set<string>();
    for (let a = request.address; a < request.address + request.quantity; a += 1) {
      const hit = lookupAddress(this.#mapping, table, a);
      if (hit !== undefined) namesSet.add(hit.entry.tag);
    }
    const names = [...namesSet];
    // readMany trả theo đúng thứ tự names (§6.4).
    const readValues = this.#broker.readMany(names);
    const byName = new Map(names.map((n, i) => [n, readValues[i] as ReturnType<TagBroker['read']>]));
    const bits: boolean[] = [];
    const regs: number[] = [];
    for (let a = request.address; a < request.address + request.quantity; a += 1) {
      const hit = lookupAddress(this.#mapping, table, a);
      if (hit === undefined) {
        // Vùng trống: ngoài phạm vi đã ánh xạ → exception 2; trong phạm vi
        // với gapPolicy zero → 0 (tier B: đọc vượt maxMapped một phần cũng
        // exception 2 toàn bộ — xem OQ-412).
        if (a > max || this.#config.gapPolicy === 'exception') {
          return { ok: false, code: 2 };
        }
        if (isBits) bits.push(false);
        else regs.push(0);
        continue;
      }
      const current = byName.get(hit.entry.tag);
      if (current === undefined) return { ok: false, code: 4 };
      if (isBits) {
        if (typeof current.value !== 'boolean') return { ok: false, code: 4 };
        bits.push(current.value);
      } else {
        let words: number[];
        try {
          words = encodeValueToRegisters(hit.entry.type, current.value, this.#mapping.byteOrder);
        } catch (err) {
          if (err instanceof ModbusEncodingError) return { ok: false, code: 4 };
          throw err;
        }
        regs.push(words[hit.wordIndex] as number);
      }
    }
    return {
      ok: true,
      pdu: isBits
        ? encodeReadCoilsResponse(request.fc as 1 | 2, bits)
        : encodeReadRegistersResponse(request.fc as 3 | 4, regs),
    };
  }

  #executeWrite(
    request: Extract<ModbusRequest, { kind: 'writeSingle' | 'writeMultiple' }>,
  ): { ok: true; pdu: Uint8Array } | { ok: false; code: ModbusExceptionCode } {
    const table = WRITE_TABLE_BY_FC[request.fc] as ModbusTable;
    const addresses: number[] =
      request.kind === 'writeSingle'
        ? [request.address]
        : Array.from({ length: request.values.length }, (_, i) => request.address + i);
    // (1) Mọi địa chỉ phải được ánh xạ (không → exception 2).
    interface Touched {
      entry: NonNullable<ReturnType<typeof lookupAddress>>['entry'];
      wordIndex: number;
      raw: number | boolean;
    }
    const touched: Touched[] = [];
    for (const a of addresses) {
      const hit = lookupAddress(this.#mapping, table, a);
      if (hit === undefined) return { ok: false, code: 2 };
      let raw: number | boolean;
      if (request.kind === 'writeSingle') {
        raw = request.value;
      } else {
        const v = request.values[a - request.address];
        // Không xảy ra: decodeRequest đã kiểm values.length khớp quantity.
        if (v === undefined) return { ok: false, code: 2 };
        raw = v;
      }
      touched.push({ entry: hit.entry, wordIndex: hit.wordIndex, raw });
    }
    // (2) Mọi tag chạm tới phải writable (không → readOnlyException).
    const touchedTags = [...new Map(touched.map((t) => [t.entry.tag, t.entry])).values()];
    for (const entry of touchedTags) {
      const brokerTag = this.#broker.get(entry.tag);
      if (brokerTag === undefined || !brokerTag.writable) {
        return { ok: false, code: this.#config.readOnlyException };
      }
    }
    // (3) Ghi một phần tag nhiều-word → exception 3.
    const byTagName = new Map<string, Touched[]>();
    for (const t of touched) {
      const list = byTagName.get(t.entry.tag) ?? [];
      list.push(t);
      byTagName.set(t.entry.tag, list);
    }
    for (const list of byTagName.values()) {
      const entry = (list[0] as Touched).entry;
      if (list.length !== entry.regs) {
        return { ok: false, code: 3 };
      }
    }
    // (4) Giải mã + validate giá trị (RANGE/TYPE → exception 3).
    const writes: Array<{ name: string; value: boolean | number | string }> = [];
    for (const [name, list] of byTagName) {
      const entry = (list[0] as Touched).entry;
      let value: boolean | number | string;
      if (entry.type === 'Bool') {
        // FC5 đưa raw là số 0xFF00/0x0000; FC15 đưa raw là boolean.
        const raw = (list[0] as Touched).raw;
        value = typeof raw === 'number' ? raw === 0xff00 : raw;
      } else {
        const sorted = [...list].sort((x, y) => x.wordIndex - y.wordIndex);
        const words = sorted.map((t) => t.raw as number);
        try {
          value = decodeValueFromRegisters(entry.type, words, this.#mapping.byteOrder);
        } catch (err) {
          if (err instanceof ModbusEncodingError) return { ok: false, code: 3 };
          throw err;
        }
      }
      const err = validateTagValue(entry.type, value);
      if (err !== undefined) return { ok: false, code: 3 };
      writes.push({ name, value });
    }
    // Ghi từng tag qua broker (xếp hàng — hiệu lực đầu bước kế / ngay khi tạm dừng).
    for (const w of writes) {
      const result = this.#broker.write(w.name, w.value, 'gateway');
      if (!result.ok) {
        if (result.code === 'DENIED') return { ok: false, code: this.#config.readOnlyException };
        if (result.code === 'NOT_FOUND') return { ok: false, code: 2 };
        if (result.code === 'TYPE' || result.code === 'RANGE') return { ok: false, code: 3 };
        return { ok: false, code: 4 };
      }
    }
    const pdu =
      request.kind === 'writeSingle'
        ? encodeWriteSingleResponse(request.fc, request.address, request.value)
        : encodeWriteMultipleResponse(request.fc, request.address, request.values.length);
    return { ok: true, pdu };
  }
}

export interface ModbusTcpServerOptions {
  broker: TagBroker;
  mapping: ModbusMapping;
  config: ModbusServerConfig;
  onEvent?: (e: ModbusServerEvent) => void;
  /** Đồng hồ wall — mặc định Date.now (comms được dùng thời gian thật, B10). */
  now?: () => number;
}

/** Modbus TCP server — vỏ `node:net` quanh ModbusRequestHandler (§6.4). */
export class ModbusTcpServer {
  readonly #handler: ModbusRequestHandler;
  readonly #config: ModbusServerConfig;
  readonly #onEvent: ((e: ModbusServerEvent) => void) | undefined;
  readonly #now: () => number;
  #server: Server | undefined;
  readonly #sockets = new Set<Socket>();
  #bytesIn = 0;
  #bytesOut = 0;
  #totalConnections = 0;
  #startedAtWallMs: number | undefined;

  constructor(opts: ModbusTcpServerOptions) {
    this.#handler = new ModbusRequestHandler(opts);
    this.#config = opts.config;
    this.#onEvent = opts.onEvent;
    this.#now = opts.now ?? Date.now;
  }

  get listening(): boolean {
    return this.#server?.listening ?? false;
  }

  /** Cổng thực tế đang lắng nghe (0 khi chưa start; dùng khi config port 0). */
  get port(): number {
    const addr = this.#server?.address();
    return typeof addr === 'object' && addr !== null ? addr.port : 0;
  }

  /** Thống kê §6.4: request theo FC, exception, byte vào/ra, kết nối. */
  getStats(): ModbusServerStats {
    const handlerStats = this.#handler.getStats();
    return {
      requestsByFc: handlerStats.requestsByFc,
      exceptions: handlerStats.exceptions,
      bytesIn: this.#bytesIn,
      bytesOut: this.#bytesOut,
      connections: this.#sockets.size,
      totalConnections: this.#totalConnections,
      startedAtWallMs: this.#startedAtWallMs ?? 0,
    };
  }

  /** Mở cổng. Cổng bị chiếm/không quyền → ModbusServerError COM-E002. */
  start(): Promise<void> {
    if (this.#server?.listening === true) return Promise.resolve();
    const config = this.#config;
    return new Promise<void>((resolve, reject) => {
      const server = createServer((socket) => {
        if (this.#sockets.size >= config.limits.maxConnections) {
          this.#onEvent?.({ kind: 'connection-limit', remote: remoteOf(socket) });
          socket.destroy();
          return;
        }
        this.#totalConnections += 1;
        this.#sockets.add(socket);
        this.#onEvent?.({ kind: 'connect', remote: remoteOf(socket) });
        socket.setKeepAlive(true);
        if (config.limits.idleTimeoutMs > 0) {
          socket.setTimeout(config.limits.idleTimeoutMs);
          socket.on('timeout', () => {
            this.#onEvent?.({ kind: 'disconnect', remote: remoteOf(socket), reason: 'idle-timeout' });
            socket.destroy();
          });
        }
        const parser = new FrameParser();
        socket.on('data', (chunk: Buffer) => {
          const pushed = parser.push(chunk);
          if (pushed.fatal !== undefined) {
            this.#onEvent?.({ kind: 'frame-error', remote: remoteOf(socket), reason: pushed.fatal });
            socket.destroy();
            return;
          }
          for (const frame of pushed.frames) {
            this.#bytesIn += frame.length;
            let decoded;
            try {
              decoded = decodeFrame(frame);
            } catch (err) {
              this.#onEvent?.({
                kind: 'frame-error',
                remote: remoteOf(socket),
                reason: err instanceof Error ? err.message : String(err),
              });
              socket.destroy();
              return;
            }
            const reply = this.#handler.handle(decoded.txId, decoded.unitId, decoded.pdu);
            if (reply !== null) {
              this.#bytesOut += reply.length;
              socket.write(reply);
            }
          }
        });
        socket.on('error', () => {
          // Lỗi socket (reset...) — dọn ở 'close', không ném.
        });
        socket.on('close', () => {
          this.#sockets.delete(socket);
          this.#onEvent?.({ kind: 'disconnect', remote: remoteOf(socket) });
        });
      });
      server.on('error', (err: NodeJS.ErrnoException) => {
        if (this.#server === undefined) {
          reject(
            new ModbusServerError(
              'COM-E002',
              `không mở được cổng Modbus ${config.host}:${String(config.port)} (${err.code ?? 'unknown'}: ${err.message})`,
              'Đổi port trong comms.yaml (modbusServers[].port) hoặc dừng tiến trình đang chiếm cổng.',
            ),
          );
        }
      });
      server.listen({ host: config.host, port: config.port }, () => {
        this.#server = server;
        this.#startedAtWallMs = this.#now();
        if (!['127.0.0.1', '::1', 'localhost'].includes(config.host)) {
          this.#onEvent?.({
            kind: 'warning',
            diagnostic: diag(
              'COM-W002',
              'warning',
              `Modbus server '${config.id}' bind ngoài localhost (${config.host})`,
              undefined,
              'Chỉ bind ngoài localhost khi SCADA ở máy khác thực sự cần; kiểm tra firewall (M4 §5.2).',
            ),
          });
        }
        resolve();
      });
    });
  }

  /** Đóng sạch: listener + mọi socket; idempotent. */
  stop(): Promise<void> {
    const server = this.#server;
    if (server === undefined) return Promise.resolve();
    this.#server = undefined;
    for (const socket of this.#sockets) socket.destroy();
    this.#sockets.clear();
    return new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  }
}
