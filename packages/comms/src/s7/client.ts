// S7 TCP client — @vcs/comms (M5 §7.3).
// Một yêu cầu tại một thời điểm (hàng đợi FIFO, pduRef tăng, timeout mặc định
// 1 000 ms, thử lại có giới hạn). Nối lại là việc của adapter (vòng nền) —
// client chỉ báo lỗi rõ ràng (S7ClientError) để adapter phân loại.
// Kết nối: COTP CR → CC, rồi Setup F0 đàm phán PDU (mặc định xin 960, lấy
// min(đề nghị, đối tác) — B5: mặc định 240 nếu CPU chỉ cho 240).
// Dùng thời gian thật (B10, như Modbus client): setTimeout cho timeout.

import { connect, type Socket } from 'node:net';
import {
  buildConnectRequest,
  buildReadSzlRequest,
  buildReadVarRequest,
  buildSetupCommRequest,
  buildSzlFollowupRequest,
  buildWriteVarRequest,
  parseConnectConfirm,
  parseCpuInfoSzl,
  parseCpuStateSzl,
  parseOrderCodeSzl,
  parseReadSzlResponse,
  parseReadVarResponse,
  parseSetupCommResponse,
  parseWriteVarResponse,
  S7FrameParser,
  S7_MAX_PDU,
  S7_SZL_GROUP,
  S7_SZL_IDS,
  S7_SZL_READ_SUBFUNCTION,
  s7ItemByteLength,
  splitItems,
  unwrapS7Frame,
  type S7CpuInfo,
  type S7CpuState,
  type S7OrderCode,
  type S7ReadItemResult,
  type S7VarItem,
  type S7WriteItem,
} from './codec.js';
import { S7CodecError, S7HeaderError, S7ClientError } from './errors.js';

export interface S7ClientEvent {
  kind: 'connect' | 'disconnect' | 'timeout' | 'refused';
  message: string;
}

export interface S7TcpClientOptions {
  host: string;
  port?: number;
  rack?: number;
  slot?: number;
  /** PDU tối đa xin đàm phán (mặc định 960 — lấy min với đối tác; B5). */
  requestedPdu?: number;
  /** Timeout một lần thử, ms (mặc định 1000). */
  timeoutMs?: number;
  /** Số lần thử lại sau lần đầu thất bại do timeout (mặc định 2). */
  retries?: number;
  /** Sự kiện kết nối/timeout/từ chối — adapter dùng để phát diagnostic. */
  onEvent?: (e: S7ClientEvent) => void;
}

interface Pending {
  build: (pduRef: number) => Uint8Array;
  decode: (frame: Uint8Array) => unknown;
  attemptsLeft: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  pduRef: number;
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

/** Map lỗi codec/header thành S7ClientError (0x81 0x04 → REFUSED). */
export function toS7ClientError(err: unknown, context: string): S7ClientError {
  if (err instanceof S7ClientError) return err;
  if (err instanceof S7HeaderError) {
    if (err.errClass === 0x81 && err.errCode === 0x04) {
      return new S7ClientError('REFUSED', `${context}: ${err.message}`, err.errClass, err.errCode);
    }
    return new S7ClientError('PROTOCOL', `${context}: ${err.message}`, err.errClass, err.errCode);
  }
  if (err instanceof S7CodecError) {
    return new S7ClientError('PROTOCOL', `${context}: ${err.message}`);
  }
  if (err instanceof Error) {
    return new S7ClientError('PROTOCOL', `${context}: ${err.message}`);
  }
  return new S7ClientError('PROTOCOL', `${context}: lỗi không rõ`);
}

export class S7TcpClient {
  readonly #host: string;
  readonly #port: number;
  readonly #rack: number;
  readonly #slot: number;
  readonly #requestedPdu: number;
  readonly #timeoutMs: number;
  readonly #retries: number;
  #onEvent: ((e: S7ClientEvent) => void) | undefined;
  #socket: Socket | undefined;
  #parser = new S7FrameParser();
  #pduRef = 0;
  /** Hàng đợi FIFO; chỉ 1 yêu cầu đang bay (đầu hàng). */
  readonly #queue: Pending[] = [];
  #connected = false;
  #pduSize = 240;
  #requests = 0;
  #timeouts = 0;
  #retried = 0;

  constructor(opts: S7TcpClientOptions) {
    if (opts.port !== undefined && (!Number.isInteger(opts.port) || opts.port < 1 || opts.port > 65535)) {
      throw new RangeError(`S7TcpClient: port phải là số nguyên 1..65535, nhận ${String(opts.port)}`);
    }
    if (opts.rack !== undefined && (!Number.isInteger(opts.rack) || opts.rack < 0 || opts.rack > 7)) {
      throw new RangeError(`S7TcpClient: rack phải là số nguyên 0..7, nhận ${String(opts.rack)}`);
    }
    if (opts.slot !== undefined && (!Number.isInteger(opts.slot) || opts.slot < 0 || opts.slot > 31)) {
      throw new RangeError(`S7TcpClient: slot phải là số nguyên 0..31, nhận ${String(opts.slot)}`);
    }
    if (
      opts.requestedPdu !== undefined &&
      (!Number.isInteger(opts.requestedPdu) || opts.requestedPdu < 240 || opts.requestedPdu > S7_MAX_PDU)
    ) {
      throw new RangeError(`S7TcpClient: requestedPdu phải là số nguyên 240..960, nhận ${String(opts.requestedPdu)}`);
    }
    if (opts.timeoutMs !== undefined && (!Number.isInteger(opts.timeoutMs) || opts.timeoutMs < 1)) {
      throw new RangeError(`S7TcpClient: timeoutMs phải là số nguyên ≥ 1, nhận ${String(opts.timeoutMs)}`);
    }
    if (opts.retries !== undefined && (!Number.isInteger(opts.retries) || opts.retries < 0)) {
      throw new RangeError(`S7TcpClient: retries phải là số nguyên ≥ 0, nhận ${String(opts.retries)}`);
    }
    this.#host = opts.host;
    this.#port = opts.port ?? 102;
    this.#rack = opts.rack ?? 0;
    this.#slot = opts.slot ?? 1;
    this.#requestedPdu = opts.requestedPdu ?? S7_MAX_PDU;
    this.#timeoutMs = opts.timeoutMs ?? 1000;
    this.#retries = opts.retries ?? 2;
    this.#onEvent = opts.onEvent;
  }

  get connected(): boolean {
    return this.#connected;
  }

  /** PDU đã đàm phán (240 mặc định cho tới khi Setup xong). */
  get pduSize(): number {
    return this.#pduSize;
  }

  get stats(): { requests: number; timeouts: number; retried: number; queued: number } {
    return { requests: this.#requests, timeouts: this.#timeouts, retried: this.#retried, queued: this.#queue.length };
  }

  /** Gắn/đổi kênh sự kiện (adapter nối sau khi dựng — như BridgeClient.setOnEvent). */
  setOnEvent(cb: ((e: S7ClientEvent) => void) | undefined): void {
    this.#onEvent = cb;
  }

  /**
   * Mở kết nối: COTP CR → chờ CC → Setup F0 đàm phán PDU.
   * CPU từ chối Setup (0x81 0x04) → S7ClientError REFUSED (adapter phát S7-E011).
   */
  async connect(): Promise<void> {
    if (this.#connected) return;
    const socket = await this.#openSocket();
    this.#socket = socket;
    this.#parser = new S7FrameParser();
    try {
      await this.#handshake(socket);
      this.#connected = true;
      socket.on('data', (chunk: Buffer) => {
        this.#onData(new Uint8Array(chunk));
      });
      socket.on('error', () => {
        this.#onSocketLost('lỗi socket');
      });
      socket.on('close', () => {
        this.#onSocketLost('kết nối đóng');
      });
      this.#onEvent?.({ kind: 'connect', message: `đã kết nối ${this.#host}:${String(this.#port)} (rack ${String(this.#rack)} slot ${String(this.#slot)})` });
      const setup = await this.#request(
        (pduRef) =>
          buildSetupCommRequest(
            { maxAmqCaller: 1, maxAmqCallee: 1, pduLength: this.#requestedPdu },
            pduRef,
          ),
        (frame) => parseSetupCommResponse(frame),
      );
      this.#pduSize = Math.min(this.#requestedPdu, setup.pduLength);
    } catch (err) {
      await this.disconnect();
      throw toS7ClientError(err, 'kết nối S7');
    }
  }

  /** Đóng kết nối; các yêu cầu đang chờ bị từ chối CONNECTION. */
  async disconnect(): Promise<void> {
    const socket = this.#socket;
    this.#socket = undefined;
    if (this.#connected) {
      this.#connected = false;
      this.#onEvent?.({ kind: 'disconnect', message: `đã ngắt kết nối ${this.#host}:${String(this.#port)}` });
    }
    this.#failAll(new S7ClientError('CONNECTION', 'client đã ngắt kết nối'));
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

  /** Đọc nhiều biến (tự chia nhóm vừa PDU đã đàm phán). */
  async readVar(items: readonly S7VarItem[]): Promise<S7ReadItemResult[]> {
    if (items.length === 0) return [];
    const groups = splitItems(
      items.map((i) => ({ requestDataBytes: 0, responseDataBytes: s7ItemByteLength(i) })),
      this.#pduSize,
      'read',
    );
    const out: S7ReadItemResult[] = [];
    for (const g of groups) {
      const groupItems = g.map((i) => items[i] as S7VarItem);
      const res = await this.#request(
        (pduRef) => buildReadVarRequest(groupItems, pduRef),
        (frame) => parseReadVarResponse(frame, groupItems.length),
      );
      out.push(...res.items);
    }
    return out;
  }

  /** Ghi nhiều biến (tự chia nhóm vừa PDU; data mỗi item phải khớp độ dài item). */
  async writeVar(items: readonly S7WriteItem[]): Promise<number[]> {
    if (items.length === 0) return [];
    const groups = splitItems(
      items.map((i) => ({ requestDataBytes: s7ItemByteLength(i), responseDataBytes: 1 })),
      this.#pduSize,
      'write',
    );
    const out: number[] = [];
    for (const g of groups) {
      const groupItems = g.map((i) => items[i] as S7WriteItem);
      const res = await this.#request(
        (pduRef) => buildWriteVarRequest(groupItems, pduRef),
        (frame) => parseWriteVarResponse(frame, groupItems.length),
      );
      out.push(...res.returnCodes);
    }
    return out;
  }

  /** Đọc SZL (tự theo follow-up khi CPU chia nhiều mảnh, tối đa 100 mảnh). */
  async readSzl(szlId: number, index = 0): Promise<Uint8Array> {
    let sequenceNumber = 0;
    const fragments: Uint8Array[] = [];
    let total = 0;
    for (let frag = 0; frag < 100; frag += 1) {
      const resp =
        frag === 0
          ? await this.#request(
              (pduRef) => buildReadSzlRequest(szlId, index, pduRef),
              (frame) => parseReadSzlResponse(frame),
            )
          : await this.#request(
              (pduRef) =>
                buildSzlFollowupRequest(S7_SZL_GROUP, S7_SZL_READ_SUBFUNCTION, sequenceNumber, pduRef),
              (frame) => parseReadSzlResponse(frame),
            );
      sequenceNumber = resp.sequenceNumber;
      fragments.push(resp.data);
      total += resp.data.length;
      if (resp.lastDataUnit === 0) break;
      if (frag === 99) {
        throw new S7ClientError('PROTOCOL', `SZL 0x${szlId.toString(16)} quá nhiều mảnh (> 100)`);
      }
    }
    const out = new Uint8Array(total);
    let off = 0;
    for (const f of fragments) {
      out.set(f, off);
      off += f.length;
    }
    return out;
  }

  /** CPU info (SZL 0x001C) — như Snap7 `GetCpuInfo`. */
  async getCpuInfo(): Promise<S7CpuInfo> {
    return parseCpuInfoSzl(await this.readSzl(S7_SZL_IDS.COMPONENT_IDENTIFICATION, 0));
  }

  /** CPU state (SZL 0x0424) — như Snap7 `GetPlcStatus`. */
  async getCpuState(): Promise<S7CpuState> {
    return parseCpuStateSzl(await this.readSzl(S7_SZL_IDS.CPU_STATE, 0));
  }

  /** Order code + firmware (SZL 0x0011) — như Snap7 `GetCpuInfo` (phần order code). */
  async getOrderCode(): Promise<S7OrderCode> {
    return parseOrderCodeSzl(await this.readSzl(S7_SZL_IDS.MODULE_IDENTIFICATION, 0));
  }

  #openSocket(): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const socket = connect(this.#port, this.#host);
      const timer = setTimeout(() => {
        socket.destroy();
        reject(
          new S7ClientError(
            'CONNECTION',
            `không kết nối được tới ${this.#host}:${String(this.#port)} trong ${String(this.#timeoutMs)} ms`,
          ),
        );
      }, this.#timeoutMs);
      socket.once('connect', () => {
        clearTimeout(timer);
        resolve(socket);
      });
      socket.once('error', (err) => {
        clearTimeout(timer);
        reject(
          new S7ClientError(
            'CONNECTION',
            `không kết nối được tới ${this.#host}:${String(this.#port)}: ${err.message}`,
          ),
        );
      });
    });
  }

  /** Gửi CR, chờ CC (một khung TPKT đầy đủ). */
  #handshake(socket: Socket): Promise<void> {
    return new Promise((resolve, reject) => {
      const parser = new S7FrameParser();
      const timer = setTimeout(() => {
        socket.off('data', onData);
        socket.off('close', onClose);
        reject(new S7ClientError('CONNECTION', `không nhận được COTP CC từ ${this.#host}:${String(this.#port)} trong ${String(this.#timeoutMs)} ms`));
      }, this.#timeoutMs);
      const onData = (chunk: Buffer): void => {
        const pushed = parser.push(new Uint8Array(chunk));
        if (pushed.fatal !== undefined) {
          clearTimeout(timer);
          socket.off('data', onData);
          socket.off('close', onClose);
          reject(new S7ClientError('PROTOCOL', `COTP handshake lỗi: ${pushed.fatal}`));
          return;
        }
        const frame = pushed.frames[0];
        if (frame === undefined) return;
        clearTimeout(timer);
        socket.off('data', onData);
        socket.off('close', onClose);
        try {
          parseConnectConfirm(frame);
          resolve();
        } catch (err) {
          reject(toS7ClientError(err, 'COTP handshake'));
        }
      };
      const onClose = (): void => {
        clearTimeout(timer);
        socket.off('data', onData);
        reject(new S7ClientError('CONNECTION', `kết nối tới ${this.#host}:${String(this.#port)} bị đóng trong lúc handshake (TSAP bị từ chối hoặc quá số kết nối)`));
      };
      socket.on('data', onData);
      socket.once('close', onClose);
      socket.once('error', (err) => {
        clearTimeout(timer);
        socket.off('data', onData);
        socket.off('close', onClose);
        reject(new S7ClientError('CONNECTION', `COTP handshake lỗi socket: ${err.message}`));
      });
      socket.write(Buffer.from(buildConnectRequest(this.#rack, this.#slot)));
    });
  }

  /** Đưa yêu cầu vào hàng đợi; trả về kết quả đã giải mã. */
  #request<T>(build: (pduRef: number) => Uint8Array, decode: (frame: Uint8Array) => T): Promise<T> {
    if (!this.#connected) {
      return Promise.reject(
        new S7ClientError(
          'CONNECTION',
          `chưa kết nối tới ${this.#host}:${String(this.#port)} — yêu cầu không xếp hàng`,
        ),
      );
    }
    return new Promise((resolve, reject) => {
      const pending: Pending = {
        build,
        decode: decode as (frame: Uint8Array) => unknown,
        attemptsLeft: this.#retries,
        timer: undefined,
        pduRef: 0,
        resolve: (value) => {
          resolve(value as T);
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
    if (head === undefined || head.pduRef !== 0) return;
    this.#send(head);
  }

  #send(pending: Pending): void {
    this.#pduRef = (this.#pduRef % 65535) + 1;
    pending.pduRef = this.#pduRef;
    this.#requests += 1;
    let frame: Uint8Array;
    try {
      frame = pending.build(pending.pduRef);
    } catch (err) {
      this.#remove(pending);
      pending.reject(toS7ClientError(err, 'build yêu cầu S7'));
      return;
    }
    pending.timer = setTimeout(() => {
      this.#onTimeout(pending);
    }, this.#timeoutMs);
    (this.#socket as Socket).write(Buffer.from(frame));
  }

  #onTimeout(pending: Pending): void {
    this.#timeouts += 1;
    this.#onEvent?.({ kind: 'timeout', message: `yêu cầu pduRef ${String(pending.pduRef)} timeout sau ${String(this.#timeoutMs)} ms` });
    if (pending.attemptsLeft > 0) {
      pending.attemptsLeft -= 1;
      this.#retried += 1;
      pending.pduRef = 0;
      pending.timer = undefined;
      this.#send(pending);
      return;
    }
    this.#remove(pending);
    pending.reject(
      new S7ClientError(
        'TIMEOUT',
        `yêu cầu S7 thất bại sau ${String(this.#retries + 1)} lần thử (timeout ${String(this.#timeoutMs)} ms)`,
      ),
    );
  }

  #onData(chunk: Uint8Array): void {
    const pushed = this.#parser.push(chunk);
    if (pushed.fatal !== undefined) {
      this.#onSocketLost(`khung lỗi: ${pushed.fatal}`);
      return;
    }
    for (const frame of pushed.frames) {
      const pdu = unwrapS7Frame(frame);
      if (pdu === null) continue; // FastAck — bỏ qua (nodes7 `checkRFCData`).
      const head = this.#queue[0];
      if (head === undefined || head.pduRef === 0) continue;
      let value: unknown;
      try {
        value = head.decode(frame);
      } catch (err) {
        this.#remove(head);
        const clientErr = toS7ClientError(err, 'phản hồi S7');
        if (clientErr.kind === 'REFUSED') {
          this.#onEvent?.({ kind: 'refused', message: clientErr.message });
        }
        head.reject(clientErr);
        continue;
      }
      this.#remove(head);
      head.resolve(value);
    }
  }

  #onSocketLost(reason: string): void {
    if (!this.#connected && this.#socket === undefined) return;
    this.#connected = false;
    this.#socket = undefined;
    this.#onEvent?.({ kind: 'disconnect', message: `mất kết nối ${this.#host}:${String(this.#port)} (${reason})` });
    this.#failAll(
      new S7ClientError('CONNECTION', `mất kết nối tới ${this.#host}:${String(this.#port)} (${reason})`),
    );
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
