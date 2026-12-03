// S7 server — @vcs/comms (M5 §7.6).
// `S7RequestHandler` xử lý yêu cầu S7 PDU (không mạng — test được trực
// tiếp); `S7TcpServer` là vỏ `node:net` (COTP CR → CC theo rackSlot, rồi
// Setup đàm phán PDU, rồi Job/Userdata qua handler, một FrameParser +
// xử lý tuần tự theo thứ tự đến cho mỗi kết nối).
// Đọc qua broker.readMany (giá trị LIVE) phủ lên image thô (byte chưa map
// hoặc đã ghi `store`); ghi tất-cả-hoặc-không đúng §7.6 + AGENTS.md §4:
// lỗi validation ở item nào → MỌI item trả mã lỗi đầu tiên, không ghi gì.
// Ghi từng tag qua broker.write(..., 'gateway') (xếp hàng — hiệu lực ở đầu
// bước kế hoặc ngay nếu đang tạm dừng).
// Identity SZL nói rõ là mô phỏng, KHÔNG giả danh CPU Siemens thật.

import { createServer, type Server, type Socket } from 'node:net';
import { validateTagValue, type BrokerValue, type TagBroker } from '@vcs/kernel';
import { type Diagnostic, type TagValue } from '@vcs/schemas';
import {
  buildConnectConfirm,
  buildCpuInfoSzlPayload,
  buildCpuStateSzlPayload,
  buildOrderCodeSzlPayload,
  buildReadSzlResponse,
  buildReadVarResponse,
  buildSetupCommResponse,
  buildWriteVarResponse,
  decodeS7Value,
  encodeS7Value,
  parseCotpParams,
  parseReadSzlRequest,
  parseReadVarRequest,
  parseS7Header,
  parseSetupCommRequest,
  parseWriteVarRequest,
  S7FrameParser,
  S7_FUNCTION,
  S7_RETURN,
  S7_ROSCTR,
  S7_SZL_IDS,
  S7_TRANSPORT,
  s7ItemByteLength,
  unwrapS7Frame,
  wrapS7Pdu,
  type S7Area,
  type S7CpuState,
  type S7VarItem,
  type S7WriteItem,
} from './codec.js';
import { S7CodecError, S7ServerError } from './errors.js';
import { lookupS7Bytes, type S7MapEntry, type S7Mapping } from './mapping.js';

/** Identity SZL của server (nói rõ là mô phỏng — không giả danh CPU thật). */
export interface S7ServerIdentity {
  moduleTypeName: string;
  asName: string;
  /** Mặc định = controller id (ghi đè được qua config.identity). */
  moduleName: string;
  copyright: string;
  serialNumber: string;
  orderCode: string;
  firmware: { v1: number; v2: number; v3: number };
  cpuState: S7CpuState;
}

export const DEFAULT_S7_SERVER_IDENTITY: Omit<S7ServerIdentity, 'moduleName'> = {
  moduleTypeName: 'VCS S7 Server',
  asName: 'VCS',
  copyright: 'VCS simulator (not a Siemens CPU)',
  serialNumber: 'VCS-SIM-000001',
  orderCode: 'VCS-S7-SIM-0001',
  firmware: { v1: 0, v2: 1, v3: 0 },
  cpuState: 'run',
};

/**
 * Cấu hình runtime của S7 server (khác `S7ServerConfig` trong
 * gateway/manager.ts — đó là schema file comms.yaml; gateway map sang đây
 * ở bước wiring, kèm `enabled`).
 */
export interface S7ServerRuntimeConfig {
  id: string;
  controller: string;
  host: string;
  port: number;
  /** TSAP chấp nhận (rack, slot) — mặc định [[0, 1]] (PG). */
  rackSlot: readonly (readonly [number, number])[];
  /** Byte chưa map khi ghi: store (lưu vào image thô) | ignore | error (0x0A). */
  unmapped: 'store' | 'ignore' | 'error';
  limits: { maxConnections: number; pduSize: number };
  identity?: Partial<S7ServerIdentity>;
}

export type S7ServerEvent =
  | { kind: 'connect'; remote: string }
  | { kind: 'disconnect'; remote: string; reason?: string }
  | { kind: 'rejected-tsap'; remote: string; rack: number; slot: number }
  | { kind: 'frame-error'; remote: string; reason: string }
  | { kind: 'connection-limit'; remote: string }
  | { kind: 'warning'; diagnostic: Diagnostic }
  /** Một yêu cầu đã xử lý xong (P4.6 RingLog verbose — chỉ ghi khi bật verbose). */
  | { kind: 'request'; pduRef: number; rosctr: number; fn: number };

export interface S7ServerStats {
  requestsByFn: Record<number, number>;
  errors: number;
  bytesIn: number;
  bytesOut: number;
  /** Số kết nối đang mở. */
  connections: number;
  totalConnections: number;
  startedAtWallMs: number;
}

function remoteOf(socket: Socket): string {
  return `${socket.remoteAddress ?? '?'}:${String(socket.remotePort ?? '?')}`;
}

interface PendingWrite {
  name: string;
  value: TagValue;
}

interface StoreByte {
  area: S7Area;
  db: number;
  byte: number;
  value: number;
}

interface StoreBit {
  area: S7Area;
  db: number;
  byte: number;
  bit: number;
  value: boolean;
}

/** Xử lý một yêu cầu S7 (PDU đã unwrap) — thuần, không mạng. */
export class S7RequestHandler {
  readonly #broker: TagBroker;
  readonly #mapping: S7Mapping;
  readonly #config: S7ServerRuntimeConfig;
  readonly #identity: S7ServerIdentity;
  readonly #onEvent: ((e: S7ServerEvent) => void) | undefined;
  readonly #requestsByFn: Record<number, number> = {};
  #errors = 0;
  /** Image thô: byte chưa map (đọc ra 0) + byte ghi `store`. */
  readonly #raw: { I: Uint8Array; Q: Uint8Array; M: Uint8Array; DB: Map<number, Uint8Array> };

  constructor(opts: {
    broker: TagBroker;
    mapping: S7Mapping;
    config: S7ServerRuntimeConfig;
    onEvent?: (e: S7ServerEvent) => void;
  }) {
    this.#broker = opts.broker;
    this.#mapping = opts.mapping;
    this.#config = opts.config;
    this.#identity = {
      ...DEFAULT_S7_SERVER_IDENTITY,
      moduleName: opts.config.controller,
      ...(opts.config.identity ?? {}),
    };
    this.#onEvent = opts.onEvent;
    this.#raw = {
      I: new Uint8Array(opts.mapping.imageSizes.I),
      Q: new Uint8Array(opts.mapping.imageSizes.Q),
      M: new Uint8Array(opts.mapping.imageSizes.M),
      DB: new Map(
        [...opts.mapping.imageSizes.DB.entries()].map(([db, size]) => [db, new Uint8Array(size)] as const),
      ),
    };
  }

  getStats(): { requestsByFn: Record<number, number>; errors: number } {
    return { requestsByFn: { ...this.#requestsByFn }, errors: this.#errors };
  }

  /** Xử lý một S7 PDU → frame TPKT đầy đủ, hoặc null (không trả lời). */
  handle(pdu: Uint8Array): Uint8Array | null {
    const h = parseS7Header(pdu);
    const fn = h.rosctr === S7_ROSCTR.JOB || h.rosctr === S7_ROSCTR.USERDATA ? (pdu[10] as number) : 0;
    this.#requestsByFn[fn] = (this.#requestsByFn[fn] ?? 0) + 1;
    this.#onEvent?.({ kind: 'request', pduRef: h.pduRef, rosctr: h.rosctr, fn });
    try {
      if (h.rosctr === S7_ROSCTR.JOB) {
        if (fn === S7_FUNCTION.SETUP_COMMUNICATION) return this.#handleSetup(pdu, h.pduRef);
        if (fn === S7_FUNCTION.READ_VAR) return this.#handleRead(pdu, h.pduRef);
        if (fn === S7_FUNCTION.WRITE_VAR) return this.#handleWrite(pdu, h.pduRef);
        return this.#ackError(h.pduRef, 0x81, 0x04);
      }
      if (h.rosctr === S7_ROSCTR.USERDATA) return this.#handleSzl(pdu, h.pduRef);
      return this.#ackError(h.pduRef, 0x81, 0x04);
    } catch (err) {
      this.#errors += 1;
      if (err instanceof S7CodecError) throw err;
      throw err;
    }
  }

  #ackError(pduRef: number, errClass: number, errCode: number): Uint8Array {
    const pdu = new Uint8Array(12);
    pdu[0] = 0x32;
    pdu[1] = S7_ROSCTR.ACK;
    pdu[4] = (pduRef >> 8) & 0xff;
    pdu[5] = pduRef & 0xff;
    pdu[10] = errClass & 0xff;
    pdu[11] = errCode & 0xff;
    return wrapS7Pdu(pdu);
  }

  #handleSetup(pdu: Uint8Array, pduRef: number): Uint8Array {
    const req = parseSetupCommRequest(pdu);
    return buildSetupCommResponse(pduRef, {
      maxAmqCaller: 1,
      maxAmqCallee: 1,
      pduLength: Math.min(req.pduLength, this.#config.limits.pduSize),
    });
  }

  #handleRead(pdu: Uint8Array, pduRef: number): Uint8Array {
    const { items } = parseReadVarRequest(pdu);
    const values = this.#readLiveValues(items);
    const results = items.map((item) => {
      if (this.#isUnknownDb(item)) {
        return { returnCode: S7_RETURN.OBJECT_NOT_FOUND, data: new Uint8Array(0) };
      }
      return { returnCode: S7_RETURN.OK, data: this.#readItemBytes(item, values) };
    });
    return buildReadVarResponse(pduRef, results, items);
  }

  /** Đọc giá trị LIVE của mọi tag phủ bất kỳ item nào (1 lần readMany). */
  #readLiveValues(items: readonly S7VarItem[]): ReadonlyMap<string, BrokerValue> {
    const names = new Set<string>();
    for (const item of items) {
      if (item.transportSize === S7_TRANSPORT.BIT) {
        for (let j = 0; j < item.length; j += 1) {
          const bitAddr = item.byte * 8 + item.bit + j;
          for (const cov of lookupS7Bytes(this.#mapping, item.area, item.db, Math.floor(bitAddr / 8))) {
            names.add(cov.entry.tag);
          }
        }
      } else {
        const n = s7ItemByteLength(item);
        for (let b = 0; b < n; b += 1) {
          for (const cov of lookupS7Bytes(this.#mapping, item.area, item.db, item.byte + b)) {
            names.add(cov.entry.tag);
          }
        }
      }
    }
    if (names.size === 0) return new Map();
    const list = [...names];
    const vals = this.#broker.readMany(list);
    return new Map(list.map((name, i) => [name, vals[i] as BrokerValue] as const));
  }

  #readItemBytes(item: S7VarItem, values: ReadonlyMap<string, BrokerValue>): Uint8Array {
    if (item.transportSize === S7_TRANSPORT.BIT) {
      const out = new Uint8Array(Math.ceil(item.length / 8));
      for (let j = 0; j < item.length; j += 1) {
        const bitAddr = item.byte * 8 + item.bit + j;
        if (this.#bitValue(item.area, item.db, Math.floor(bitAddr / 8), bitAddr % 8, values)) {
          out[Math.floor(j / 8)] = (out[Math.floor(j / 8)] as number) | (1 << (j % 8));
        }
      }
      return out;
    }
    const n = s7ItemByteLength(item);
    const out = new Uint8Array(n);
    for (let b = 0; b < n; b += 1) {
      out[b] = this.#byteValue(item.area, item.db, item.byte + b, values);
    }
    return out;
  }

  #bitValue(
    area: S7Area,
    db: number,
    byte: number,
    bit: number,
    values: ReadonlyMap<string, BrokerValue>,
  ): boolean {
    for (const cov of lookupS7Bytes(this.#mapping, area, db, byte)) {
      const v = values.get(cov.entry.tag);
      if (v === undefined) continue;
      if (cov.entry.type === 'Bool') {
        if (cov.entry.bit === bit) return v.value === true;
        continue;
      }
      const encoded = encodeS7Value(cov.entry.type, v.value);
      return ((encoded[cov.offsetInEntry] as number) & (1 << bit)) !== 0;
    }
    return (this.#rawByte(area, db, byte) & (1 << bit)) !== 0;
  }

  #byteValue(
    area: S7Area,
    db: number,
    byte: number,
    values: ReadonlyMap<string, BrokerValue>,
  ): number {
    let out = this.#rawByte(area, db, byte);
    for (const cov of lookupS7Bytes(this.#mapping, area, db, byte)) {
      const v = values.get(cov.entry.tag);
      if (v === undefined) continue;
      if (cov.entry.type === 'Bool') {
        if (v.value === true) out |= 1 << cov.entry.bit;
        else out &= ~(1 << cov.entry.bit);
        continue;
      }
      const encoded = encodeS7Value(cov.entry.type, v.value);
      out = encoded[cov.offsetInEntry] as number;
    }
    return out;
  }

  #rawByte(area: S7Area, db: number, byte: number): number {
    const img = area === 'DB' ? this.#raw.DB.get(db) : this.#raw[area];
    if (img === undefined || byte >= img.length) return 0;
    return img[byte] as number;
  }

  #storeByte(area: S7Area, db: number, byte: number, value: number): void {
    let img = area === 'DB' ? this.#raw.DB.get(db) : this.#raw[area];
    if (img === undefined) {
      img = new Uint8Array(0);
      if (area === 'DB') this.#raw.DB.set(db, img);
      else this.#raw[area] = img;
    }
    if (byte >= img.length) {
      const grown = new Uint8Array(byte + 1);
      grown.set(img, 0);
      if (area === 'DB') this.#raw.DB.set(db, grown);
      else this.#raw[area] = grown;
      img = grown;
    }
    img[byte] = value & 0xff;
  }

  #storeBit(area: S7Area, db: number, byte: number, bit: number, value: boolean): void {
    const cur = this.#rawByte(area, db, byte);
    this.#storeByte(area, db, byte, value ? cur | (1 << bit) : cur & ~(1 << bit));
  }

  #isUnknownDb(item: S7VarItem): boolean {
    return (
      item.area === 'DB' &&
      !this.#mapping.imageSizes.DB.has(item.db) &&
      !this.#raw.DB.has(item.db)
    );
  }

  #handleWrite(pdu: Uint8Array, pduRef: number): Uint8Array {
    const { items } = parseWriteVarRequest(pdu);
    // parseWriteVarRequest trả {item, data} — gộp thành S7WriteItem.
    const writeItems: S7WriteItem[] = items.map(({ item, data }) => ({ ...item, data }));
    // (1) Validate tất cả item trước — lỗi ở item nào thì MỌI item trả mã
    // lỗi đầu tiên, không ghi gì (bất biến §7.6 / AGENTS.md §4).
    const validated = writeItems.map((item) => this.#validateWriteItem(item));
    const firstFailure = validated.find((v) => v.code !== S7_RETURN.OK);
    if (firstFailure !== undefined) {
      return buildWriteVarResponse(pduRef, writeItems.map(() => firstFailure.code));
    }
    // (2) Áp dụng từng item; broker.write lỗi giữa chừng (owner đổi lúc
    // chạy — hiếm) → item đó + các item sau trả mã lỗi, item đã ghi giữ 0xFF
    // (cùng cách Modbus server xử lý — xem modbus/server.ts).
    const codes: number[] = [];
    for (const v of validated) {
      let code: number = S7_RETURN.OK;
      for (const w of v.writes) {
        const res = this.#broker.write(w.name, w.value, 'gateway');
        if (!res.ok) {
          code = res.code === 'DENIED' ? S7_RETURN.ACCESS_DENIED : S7_RETURN.INVALID_ADDRESS;
          break;
        }
      }
      if (code === S7_RETURN.OK) {
        for (const s of v.storeBytes) this.#storeByte(s.area, s.db, s.byte, s.value);
        for (const s of v.storeBits) this.#storeBit(s.area, s.db, s.byte, s.bit, s.value);
      }
      codes.push(code);
    }
    return buildWriteVarResponse(pduRef, codes);
  }

  #validateWriteItem(item: S7WriteItem): {
    code: number;
    writes: PendingWrite[];
    storeBytes: StoreByte[];
    storeBits: StoreBit[];
  } {
    const fail = (code: number): { code: number; writes: []; storeBytes: []; storeBits: [] } => ({
      code,
      writes: [],
      storeBytes: [],
      storeBits: [],
    });
    const writes: PendingWrite[] = [];
    const storeBytes: StoreByte[] = [];
    const storeBits: StoreBit[] = [];

    if (item.transportSize === S7_TRANSPORT.BIT) {
      for (let j = 0; j < item.length; j += 1) {
        const bitAddr = item.byte * 8 + item.bit + j;
        const byte = Math.floor(bitAddr / 8);
        const bit = bitAddr % 8;
        const bitVal = ((item.data[Math.floor(j / 8)] as number) & (1 << (j % 8))) !== 0;
        const covs = lookupS7Bytes(this.#mapping, item.area, item.db, byte);
        const boolMatch = covs.find((c) => c.entry.type === 'Bool' && c.entry.bit === bit);
        const multi = covs.find((c) => c.entry.type !== 'Bool');
        if (boolMatch !== undefined) {
          if (!boolMatch.entry.writable) return fail(S7_RETURN.ACCESS_DENIED);
          writes.push({ name: boolMatch.entry.tag, value: bitVal });
        } else if (multi !== undefined) {
          // Ghi bit vào giữa tag nhiều byte → ghi một phần tag → 0x05.
          return fail(S7_RETURN.INVALID_ADDRESS);
        } else {
          // Bit chưa map (kể cả khi byte chứa tag Bool ở bit khác).
          // DB chưa có tag VÀ chưa có byte store: ở chế độ store/ignore vẫn
          // theo unmapped (store tạo DB thô mới — cần cho writeInputsTo=db:N);
          // chỉ chế độ error mới trả 0x0A.
          if (this.#config.unmapped === 'error') return fail(S7_RETURN.OBJECT_NOT_FOUND);
          if (this.#config.unmapped === 'store') {
            storeBits.push({ area: item.area, db: item.db, byte, bit, value: bitVal });
          }
        }
      }
      return { code: S7_RETURN.OK, writes, storeBytes, storeBits };
    }

    const n = s7ItemByteLength(item);
    const touched = new Map<string, { entry: S7MapEntry }>();
    for (let b = 0; b < n; b += 1) {
      const covs = lookupS7Bytes(this.#mapping, item.area, item.db, item.byte + b);
      if (covs.length === 0) {
        // Byte chưa map: theo unmapped (xem chú thích ở nhánh ghi bit).
        if (this.#config.unmapped === 'error') return fail(S7_RETURN.OBJECT_NOT_FOUND);
        if (this.#config.unmapped === 'store') {
          storeBytes.push({ area: item.area, db: item.db, byte: item.byte + b, value: item.data[b] as number });
        }
        continue;
      }
      for (const cov of covs) {
        if (!touched.has(cov.entry.tag)) touched.set(cov.entry.tag, { entry: cov.entry });
      }
    }
    for (const { entry } of touched.values()) {
      if (entry.type !== 'Bool') {
        // Tag nhiều byte phải được phủ TRỌN (ghi một phần → 0x05).
        if (item.byte > entry.byte || item.byte + n < entry.byte + entry.sizeBytes) {
          return fail(S7_RETURN.INVALID_ADDRESS);
        }
      }
      if (!entry.writable) return fail(S7_RETURN.ACCESS_DENIED);
    }
    for (const { entry } of touched.values()) {
      if (entry.type === 'Bool') {
        const byteInWrite = entry.byte - item.byte;
        const bitVal = ((item.data[byteInWrite] as number) & (1 << entry.bit)) !== 0;
        writes.push({ name: entry.tag, value: bitVal });
        continue;
      }
      const off = entry.byte - item.byte;
      const slice = item.data.slice(off, off + entry.sizeBytes);
      let value: TagValue;
      try {
        value = decodeS7Value(entry.type, slice);
      } catch {
        return fail(S7_RETURN.INVALID_ADDRESS);
      }
      if (validateTagValue(entry.type, value) !== undefined) return fail(S7_RETURN.INVALID_ADDRESS);
      writes.push({ name: entry.tag, value });
    }
    return { code: S7_RETURN.OK, writes, storeBytes, storeBits };
  }

  #handleSzl(pdu: Uint8Array, pduRef: number): Uint8Array {
    const { szlId, index } = parseReadSzlRequest(pdu);
    let payload: Uint8Array = new Uint8Array(0);
    let errorCode = 0;
    if (index !== 0) {
      errorCode = 1;
    } else if (szlId === S7_SZL_IDS.MODULE_IDENTIFICATION) {
      payload = buildOrderCodeSzlPayload({
        orderCode: this.#identity.orderCode,
        v1: this.#identity.firmware.v1,
        v2: this.#identity.firmware.v2,
        v3: this.#identity.firmware.v3,
      });
    } else if (szlId === S7_SZL_IDS.COMPONENT_IDENTIFICATION) {
      payload = buildCpuInfoSzlPayload({
        asName: this.#identity.asName,
        moduleName: this.#identity.moduleName,
        copyright: this.#identity.copyright,
        serialNumber: this.#identity.serialNumber,
        moduleTypeName: this.#identity.moduleTypeName,
      });
    } else if (szlId === S7_SZL_IDS.CPU_STATE) {
      payload = buildCpuStateSzlPayload(this.#identity.cpuState);
    } else {
      // SZL không hỗ trợ → param error (tier B: mã 0x0001 chung).
      errorCode = 1;
    }
    return buildReadSzlResponse(pduRef, 0, szlId, index, payload, errorCode);
  }
}

export interface S7TcpServerOptions {
  broker: TagBroker;
  mapping: S7Mapping;
  config: S7ServerRuntimeConfig;
  onEvent?: (e: S7ServerEvent) => void;
  /** Đồng hồ wall — mặc định Date.now (comms được dùng thời gian thật, B10). */
  now?: () => number;
}

/** S7 TCP server — vỏ `node:net` quanh S7RequestHandler (§7.6). */
export class S7TcpServer {
  readonly #handler: S7RequestHandler;
  readonly #config: S7ServerRuntimeConfig;
  readonly #onEvent: ((e: S7ServerEvent) => void) | undefined;
  readonly #now: () => number;
  #server: Server | undefined;
  readonly #sockets = new Set<Socket>();
  #bytesIn = 0;
  #bytesOut = 0;
  #totalConnections = 0;
  #startedAtWallMs: number | undefined;

  constructor(opts: S7TcpServerOptions) {
    this.#handler = new S7RequestHandler(opts);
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

  getStats(): S7ServerStats {
    const handlerStats = this.#handler.getStats();
    return {
      requestsByFn: handlerStats.requestsByFn,
      errors: handlerStats.errors,
      bytesIn: this.#bytesIn,
      bytesOut: this.#bytesOut,
      connections: this.#sockets.size,
      totalConnections: this.#totalConnections,
      startedAtWallMs: this.#startedAtWallMs ?? 0,
    };
  }

  /** Bắt đầu lắng nghe; lỗi bind → S7ServerError COM-E002. */
  start(): Promise<number> {
    if (this.#server?.listening === true) return Promise.resolve(this.port);
    return new Promise((resolve, reject) => {
      const server = createServer((socket) => {
        this.#onSocket(socket);
      });
      server.once('error', (err) => {
        reject(
          new S7ServerError(
            'COM-E002',
            `không mở được cổng S7 ${this.#config.host}:${String(this.#config.port)}: ${err.message}`,
            `Đổi port trong comms.yaml (s7Servers) hoặc dừng tiến trình đang giữ cổng ${String(this.#config.port)}.`,
          ),
        );
      });
      server.listen(this.#config.port, this.#config.host, () => {
        this.#server = server;
        this.#startedAtWallMs = this.#now();
        resolve(this.port);
      });
    });
  }

  /** Dừng lắng nghe + đóng mọi kết nối. */
  async stop(): Promise<void> {
    for (const socket of [...this.#sockets]) socket.destroy();
    this.#sockets.clear();
    const server = this.#server;
    this.#server = undefined;
    if (server === undefined) return;
    await new Promise<void>((resolve) => {
      server.close(() => { resolve(); });
    });
  }

  #onSocket(socket: Socket): void {
    const remote = remoteOf(socket);
    if (this.#sockets.size >= this.#config.limits.maxConnections) {
      this.#onEvent?.({ kind: 'connection-limit', remote });
      socket.destroy();
      return;
    }
    this.#sockets.add(socket);
    this.#totalConnections += 1;
    this.#onEvent?.({ kind: 'connect', remote });
    const parser = new S7FrameParser();
    let phase: 'cotp' | 'ready' = 'cotp';
    socket.on('data', (chunk: Buffer) => {
      this.#bytesIn += chunk.length;
      const pushed = parser.push(new Uint8Array(chunk));
      if (pushed.fatal !== undefined) {
        this.#onEvent?.({ kind: 'frame-error', remote, reason: pushed.fatal });
        socket.destroy();
        return;
      }
      for (const frame of pushed.frames) {
        if (phase === 'cotp') {
          phase = this.#handleCotp(socket, frame, remote);
          if (phase === 'cotp') return; // TSAP bị từ chối → socket đã đóng.
          continue;
        }
        let pdu: Uint8Array | null;
        try {
          pdu = unwrapS7Frame(frame);
        } catch (err) {
          this.#onEvent?.({
            kind: 'frame-error',
            remote,
            reason: err instanceof Error ? err.message : 'khung S7 lỗi',
          });
          socket.destroy();
          return;
        }
        if (pdu === null) continue; // FastAck — bỏ qua.
        let response: Uint8Array | null;
        try {
          response = this.#handler.handle(pdu);
        } catch (err) {
          this.#onEvent?.({
            kind: 'frame-error',
            remote,
            reason: err instanceof Error ? err.message : 'PDU S7 lỗi',
          });
          socket.destroy();
          return;
        }
        if (response !== null) {
          this.#bytesOut += response.length;
          socket.write(Buffer.from(response));
        }
      }
    });
    socket.on('error', () => {
      this.#onSocketClosed(socket, remote, 'lỗi socket');
    });
    socket.on('close', () => {
      this.#onSocketClosed(socket, remote);
    });
  }

  /**
   * COTP CR → CC (kiểm tra dst TSAP theo rackSlot; TSAP không chấp nhận →
   * đóng kết nối không trả lời — như CPU thật). Trả phase tiếp theo.
   */
  #handleCotp(socket: Socket, frame: Uint8Array, remote: string): 'cotp' | 'ready' {
    if (frame.length < 18 || frame[5] !== 0xe0) {
      this.#onEvent?.({ kind: 'frame-error', remote, reason: 'khung đầu tiên không phải COTP CR' });
      socket.destroy();
      return 'cotp';
    }
    // Dst TSAP lấy bằng quét tham số TLV (thứ tự thay đổi theo client —
    // snap7 để C2 ở giữa, không phải cuối; đọc vị trí cố định sai → từ chối).
    const { dstTsap } = parseCotpParams(frame);
    if (dstTsap === undefined) {
      this.#onEvent?.({ kind: 'frame-error', remote, reason: 'COTP CR thiếu tham số dst TSAP (C2)' });
      socket.destroy();
      return 'cotp';
    }
    const rack = ((dstTsap - 0x100) >> 5) & 0x07;
    const slot = (dstTsap - 0x100) & 0x1f;
    const accepted = this.#config.rackSlot.some(([r, s]) => r === rack && s === slot);
    if (dstTsap < 0x100 || !accepted) {
      this.#onEvent?.({ kind: 'rejected-tsap', remote, rack, slot });
      socket.destroy();
      return 'cotp';
    }
    const cc = buildConnectConfirm(frame, 1024);
    this.#bytesOut += cc.length;
    socket.write(Buffer.from(cc));
    return 'ready';
  }

  #onSocketClosed(socket: Socket, remote: string, reason?: string): void {
    if (!this.#sockets.delete(socket)) return;
    this.#onEvent?.({ kind: 'disconnect', remote, ...(reason !== undefined ? { reason } : {}) });
  }
}
