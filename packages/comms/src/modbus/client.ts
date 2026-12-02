// Modbus TCP client — @vcs/comms (M4 §6.5, P4.3).
// Một yêu cầu tại một thời điểm (hàng đợi FIFO, txId tăng, timeout mặc định
// 1 000 ms, thử lại có giới hạn). Nối lại là việc của adapter (vòng nền) —
// client chỉ báo lỗi rõ ràng (ModbusClientError) để adapter phân loại.
// Dùng thời gian thật (B10, như server): setTimeout cho timeout yêu cầu.

import { connect, type Socket } from 'node:net';
import {
  decodeFrame,
  decodeResponse,
  encodeRequest,
  FrameParser,
  type DecodeResponseResult,
  type ModbusRequest,
} from './codec.js';
import { ModbusClientError } from './errors.js';

/** Giới hạn đọc/ghi một yêu cầu (§6.1: FC1/2 tối đa 2000 bit, FC3/4 tối đa
 * 125 thanh ghi, FC15 tối đa 1968 bit, FC16 tối đa 123 thanh ghi). */
export const MODBUS_MAX_READ_BITS = 2000;
export const MODBUS_MAX_READ_REGISTERS = 125;
export const MODBUS_MAX_WRITE_BITS = 1968;
export const MODBUS_MAX_WRITE_REGISTERS = 123;

export interface ModbusClientEvent {
  kind: 'connect' | 'disconnect' | 'timeout';
  message: string;
}

export interface ModbusTcpClientOptions {
  host: string;
  port: number;
  /** Unit id mặc định cho mọi yêu cầu (1). */
  unitId?: number;
  /** Timeout một lần thử, ms (mặc định 1000, §6.5). */
  timeoutMs?: number;
  /** Số lần thử lại sau lần đầu thất bại do timeout (mặc định 2 — tier B,
   * OQ-413; spec §6.5 chỉ nói "thử lại có giới hạn"). */
  retries?: number;
  /** Sự kiện kết nối/timeout — adapter dùng để phát COM-I001 + nối lại. */
  onEvent?: (e: ModbusClientEvent) => void;
}

interface Pending {
  request: ModbusRequest;
  txId: number;
  attemptsLeft: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  resolve: (pdu: Uint8Array) => void;
  reject: (err: Error) => void;
}

/**
 * Gom các mục (địa chỉ + số word) thành khối đọc/ghi: gộp khi khoảng trống
 * giữa hai mục ≤ gapMax và khối không vượt maxBlock (địa chỉ); mục dài hơn
 * maxBlock → khối riêng (caller phải chia nhỏ hơn nữa hoặc báo lỗi).
 * Thuần, tất định — test trực tiếp không cần mạng.
 */
export function groupBlocks(
  items: readonly { address: number; regs: number }[],
  gapMax: number,
  maxBlock: number,
): { start: number; end: number }[] {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => a.address - b.address);
  const blocks: { start: number; end: number }[] = [];
  let start = sorted[0]?.address as number;
  let end = start + (sorted[0]?.regs as number);
  for (const item of sorted.slice(1)) {
    const itemEnd = item.address + item.regs;
    const gap = item.address - end;
    if (gap <= gapMax && itemEnd - start <= maxBlock) {
      if (itemEnd > end) end = itemEnd;
    } else {
      blocks.push({ start, end });
      start = item.address;
      end = itemEnd;
    }
  }
  blocks.push({ start, end });
  return blocks;
}

export class ModbusTcpClient {
  readonly #host: string;
  readonly #port: number;
  readonly #unitId: number;
  readonly #timeoutMs: number;
  readonly #retries: number;
  readonly #onEvent: ((e: ModbusClientEvent) => void) | undefined;
  #socket: Socket | undefined;
  #parser = new FrameParser();
  #txId = 0;
  /** Hàng đợi FIFO; chỉ 1 yêu cầu đang bay (đầu hàng). */
  readonly #queue: Pending[] = [];
  #connected = false;
  #requests = 0;
  #timeouts = 0;
  #retried = 0;

  constructor(opts: ModbusTcpClientOptions) {
    if (opts.port < 1 || opts.port > 65535 || !Number.isInteger(opts.port)) {
      throw new RangeError(`ModbusTcpClient: port phải là số nguyên 1..65535, nhận ${String(opts.port)}`);
    }
    if (opts.unitId !== undefined && (!Number.isInteger(opts.unitId) || opts.unitId < 0 || opts.unitId > 255)) {
      throw new RangeError(`ModbusTcpClient: unitId phải là số nguyên 0..255, nhận ${String(opts.unitId)}`);
    }
    if (opts.timeoutMs !== undefined && (!Number.isInteger(opts.timeoutMs) || opts.timeoutMs < 1)) {
      throw new RangeError(`ModbusTcpClient: timeoutMs phải là số nguyên ≥ 1, nhận ${String(opts.timeoutMs)}`);
    }
    if (opts.retries !== undefined && (!Number.isInteger(opts.retries) || opts.retries < 0)) {
      throw new RangeError(`ModbusTcpClient: retries phải là số nguyên ≥ 0, nhận ${String(opts.retries)}`);
    }
    this.#host = opts.host;
    this.#port = opts.port;
    this.#unitId = opts.unitId ?? 1;
    this.#timeoutMs = opts.timeoutMs ?? 1000;
    this.#retries = opts.retries ?? 2;
    this.#onEvent = opts.onEvent;
  }

  get connected(): boolean {
    return this.#connected;
  }

  get stats(): { requests: number; timeouts: number; retried: number; queued: number } {
    return { requests: this.#requests, timeouts: this.#timeouts, retried: this.#retried, queued: this.#queue.length };
  }

  /** Mở kết nối (một lần thử; nối lại do adapter lặp gọi). */
  connect(): Promise<void> {
    if (this.#connected) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const socket = connect(this.#port, this.#host);
      const timer = setTimeout(() => {
        socket.destroy();
        reject(new ModbusClientError('CONNECTION', `không kết nối được tới ${this.#host}:${String(this.#port)} trong ${String(this.#timeoutMs)} ms`));
      }, this.#timeoutMs);
      socket.once('connect', () => {
        clearTimeout(timer);
        this.#socket = socket;
        this.#connected = true;
        this.#parser = new FrameParser();
        socket.on('data', (chunk: Buffer) => {
          this.#onData(new Uint8Array(chunk));
        });
        socket.on('error', () => {
          this.#onSocketLost('lỗi socket');
        });
        socket.on('close', () => {
          this.#onSocketLost('kết nối đóng');
        });
        this.#onEvent?.({ kind: 'connect', message: `đã kết nối ${this.#host}:${String(this.#port)}` });
        resolve();
      });
      socket.once('error', (err) => {
        clearTimeout(timer);
        reject(new ModbusClientError('CONNECTION', `không kết nối được tới ${this.#host}:${String(this.#port)}: ${err.message}`));
      });
    });
  }

  /** Đóng kết nối; các yêu cầu đang chờ bị từ chối CONNECTION. */
  async disconnect(): Promise<void> {
    const socket = this.#socket;
    this.#socket = undefined;
    if (this.#connected) {
      this.#connected = false;
      this.#onEvent?.({ kind: 'disconnect', message: `đã ngắt kết nối ${this.#host}:${String(this.#port)}` });
    }
    this.#failAll(new ModbusClientError('CONNECTION', 'client đã ngắt kết nối'));
    if (socket !== undefined) {
      socket.destroy();
      await new Promise<void>((resolve) => {
        if (socket.destroyed) {
          resolve();
          return;
        }
        socket.once('close', resolve);
      });
    }
  }

  readCoils(address: number, quantity: number): Promise<boolean[]> {
    return this.#readBits(1, address, quantity);
  }

  readDiscrete(address: number, quantity: number): Promise<boolean[]> {
    return this.#readBits(2, address, quantity);
  }

  readHolding(address: number, quantity: number): Promise<number[]> {
    return this.#readRegisters(3, address, quantity);
  }

  readInput(address: number, quantity: number): Promise<number[]> {
    return this.#readRegisters(4, address, quantity);
  }

  async writeCoil(address: number, value: boolean): Promise<void> {
    const decoded = await this.#request({ kind: 'writeSingle', fc: 5, address, value: value ? 0xff00 : 0x0000 }, 5);
    if (!decoded.ok) {
      throw new ModbusClientError('EXCEPTION', `FC5: ${decoded.reason}`, decoded.code);
    }
  }

  async writeCoils(address: number, values: readonly boolean[]): Promise<void> {
    if (values.length === 0) return;
    const decoded = await this.#request({ kind: 'writeMultiple', fc: 15, address, values: [...values] }, 15);
    if (!decoded.ok) {
      throw new ModbusClientError('EXCEPTION', `FC15: ${decoded.reason}`, decoded.code);
    }
  }

  async writeRegister(address: number, value: number): Promise<void> {
    const decoded = await this.#request({ kind: 'writeSingle', fc: 6, address, value }, 6);
    if (!decoded.ok) {
      throw new ModbusClientError('EXCEPTION', `FC6: ${decoded.reason}`, decoded.code);
    }
  }

  async writeRegisters(address: number, values: readonly number[]): Promise<void> {
    if (values.length === 0) return;
    const decoded = await this.#request({ kind: 'writeMultiple', fc: 16, address, values: [...values] }, 16);
    if (!decoded.ok) {
      throw new ModbusClientError('EXCEPTION', `FC16: ${decoded.reason}`, decoded.code);
    }
  }

  async #readBits(fc: 1 | 2, address: number, quantity: number): Promise<boolean[]> {
    const decoded = await this.#request({ kind: 'read', fc, address, quantity }, fc);
    if (!decoded.ok) {
      throw new ModbusClientError('EXCEPTION', `FC${String(fc)}: ${decoded.reason}`, decoded.code);
    }
    if (decoded.response.kind !== 'readCoils') {
      throw new ModbusClientError('PROTOCOL', `FC${String(fc)}: phản hồi không phải bits`);
    }
    return decoded.response.bits.slice(0, quantity);
  }

  async #readRegisters(fc: 3 | 4, address: number, quantity: number): Promise<number[]> {
    const decoded = await this.#request({ kind: 'read', fc, address, quantity }, fc);
    if (!decoded.ok) {
      throw new ModbusClientError('EXCEPTION', `FC${String(fc)}: ${decoded.reason}`, decoded.code);
    }
    if (decoded.response.kind !== 'readRegisters') {
      throw new ModbusClientError('PROTOCOL', `FC${String(fc)}: phản hồi không phải registers`);
    }
    return decoded.response.registers.slice(0, quantity);
  }

  /** Đưa yêu cầu vào hàng đợi; trả về PDU phản hồi đã giải mã theo FC yêu cầu. */
  #request(request: ModbusRequest, expectedFc: number): Promise<DecodeResponseResult> {
    if (!this.#connected) {
      return Promise.reject(
        new ModbusClientError('CONNECTION', `chưa kết nối tới ${this.#host}:${String(this.#port)} — yêu cầu không xếp hàng`),
      );
    }
    return new Promise((resolve, reject) => {
      const pending: Pending = {
        request,
        txId: 0,
        attemptsLeft: this.#retries,
        timer: undefined,
        resolve: (pdu) => {
          resolve(decodeResponse(pdu, expectedFc));
        },
        reject,
      };
      this.#queue.push(pending);
      this.#pump();
    });
  }

  /** Gửi yêu cầu đầu hàng nếu chưa có yêu cầu đang bay. */
  #pump(): void {
    if (!this.#connected || this.#socket === undefined) return;
    const head = this.#queue[0];
    if (head === undefined || head.txId !== 0) return;
    this.#send(head);
  }

  #send(pending: Pending): void {
    this.#txId = (this.#txId % 65535) + 1;
    pending.txId = this.#txId;
    this.#requests += 1;
    const frame = encodeRequest(pending.txId, this.#unitId, pending.request);
    pending.timer = setTimeout(() => {
      this.#onTimeout(pending);
    }, this.#timeoutMs);
    (this.#socket as Socket).write(Buffer.from(frame));
  }

  #onTimeout(pending: Pending): void {
    this.#timeouts += 1;
    this.#onEvent?.({ kind: 'timeout', message: `yêu cầu txId ${String(pending.txId)} timeout sau ${String(this.#timeoutMs)} ms` });
    if (pending.attemptsLeft > 0) {
      pending.attemptsLeft -= 1;
      this.#retried += 1;
      pending.txId = 0;
      pending.timer = undefined;
      this.#send(pending);
      return;
    }
    this.#remove(pending);
    pending.reject(
      new ModbusClientError('TIMEOUT', `yêu cầu FC thất bại sau ${String(this.#retries + 1)} lần thử (timeout ${String(this.#timeoutMs)} ms)`),
    );
  }

  #onData(chunk: Uint8Array): void {
    const pushed = this.#parser.push(chunk);
    if (pushed.fatal !== undefined) {
      this.#onSocketLost(`khung lỗi: ${pushed.fatal}`);
      return;
    }
    for (const frame of pushed.frames) {
      let decoded;
      try {
        decoded = decodeFrame(frame);
      } catch {
        continue;
      }
      const head = this.#queue[0];
      if (head === undefined || head.txId === 0 || head.txId !== decoded.txId) {
        // Phản hồi muộn/trùng của lần thử đã timeout — bỏ qua.
        continue;
      }
      this.#remove(head);
      head.resolve(decoded.pdu);
    }
  }

  #onSocketLost(reason: string): void {
    if (!this.#connected && this.#socket === undefined) return;
    this.#connected = false;
    this.#socket = undefined;
    this.#onEvent?.({ kind: 'disconnect', message: `mất kết nối ${this.#host}:${String(this.#port)} (${reason})` });
    this.#failAll(new ModbusClientError('CONNECTION', `mất kết nối tới ${this.#host}:${String(this.#port)} (${reason})`));
  }

  #remove(pending: Pending): void {
    if (pending.timer !== undefined) {
      clearTimeout(pending.timer);
      pending.timer = undefined;
    }
    const i = this.#queue.indexOf(pending);
    if (i >= 0) this.#queue.splice(i, 1);
    this.#pump();
  }

  #failAll(err: Error): void {
    while (this.#queue.length > 0) {
      const pending = this.#queue.shift() as Pending;
      if (pending.timer !== undefined) {
        clearTimeout(pending.timer);
        pending.timer = undefined;
      }
      pending.reject(err);
    }
  }
}
