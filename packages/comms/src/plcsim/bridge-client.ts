// BridgeClient — client TCP nói VBP/1 với Bridge Agent (M5 §5, §6.2, P5.2).
// Một socket `node:net`, một response cho mỗi request (ghép bằng requestId),
// timeout từng lệnh → BRG-E010. Lỗi agent trả về (JSON `{ok:false, code,
// message}` hoặc frame lỗi) → `BridgeClientError` mang đúng mã BRG-*.
// Lỗi giao thức ở phía client (khung hỏng, hello sai) → BRG-E001;
// hello trả protocol khác 'vbp/1' → BRG-E002.
// Ghi chú: fake agent P5.1a bắt buộc auth hello (kể cả loopback); agent thật
// (P5.3) cho phép loopback không token theo §5.3 — client gửi hello không
// `auth` khi không có token, agent quyết định chấp nhận hay từ chối.
import net from 'node:net';
import type { TagValue } from '@vcs/schemas';
import {
  VBP_FLAG_ERROR,
  VBP_FRAME_TYPE,
  VbpFrameParser,
  VbpProtocolError,
  computeHelloAuth,
  decodeIoExchange,
  decodeJsonFrame,
  decodeStepResponse,
  encodeIoExchange,
  encodeJsonFrame,
  encodePing,
  encodeStepRequest,
  encodeVbpFrame,
  type VbpFrame,
  type VbpSymValue,
} from './vbp.js';

/** Lỗi từ phía agent hoặc giao thức — mang mã BRG-* để adapter map đúng. */
/** Chuỗi từ JSON không tin cậy: chỉ nhận string/number/bigint, còn lại fallback. */
function asStr(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  return fallback;
}

function isInstanceState(v: unknown): v is BridgeInstanceInfo['state'] {
  return v === 'created' || v === 'running' || v === 'stopped';
}

export class BridgeClientError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'BridgeClientError';
    this.code = code;
  }
}

export interface BridgeEvent {
  event: string;
  instance?: string;
  data?: unknown;
}

export interface BridgeClientOptions {
  host: string;
  port: number;
  /** Mặc định 'vcs'. */
  clientId?: string;
  /** Secret HMAC cho hello; undefined = hello không auth (loopback, §5.3). */
  token?: string;
  /** Timeout nối TCP, mặc định 5000 ms. */
  connectTimeoutMs?: number;
  /** Timeout từng lệnh, mặc định 5000 ms. */
  commandTimeoutMs?: number;
  /** Event không xin trước (0x03) từ agent, vd `tagListUpdated`. */
  onEvent?: (event: BridgeEvent) => void;
}

export interface BridgeManagerInfo {
  agentVersion: string;
  backend: string;
  plcsimRuntimeVersion?: string;
  apiVersion: string;
}

export interface BridgeInstanceInfo {
  id: string;
  state: 'created' | 'running' | 'stopped';
  adopted: boolean;
  scanCount: number;
  /** virtualTime dạng chuỗi thập phân (i64 ns — không vừa number an toàn). */
  virtualTimeNs: string;
}

export interface BridgeTagInfo {
  name: string;
  type: string;
  address: string;
}

export interface BridgeIoLayout {
  inputBytes: number;
  outputBytes: number;
}

interface Pending {
  resolve: (frame: VbpFrame) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

const MAX_REQUEST_ID = 0x7fff_ffff;

/** Client VBP/1 — một socket, request/response ghép bằng requestId. */
export class BridgeClient {
  readonly #host: string;
  readonly #port: number;
  readonly #clientId: string;
  readonly #token: string | undefined;
  readonly #connectTimeoutMs: number;
  readonly #commandTimeoutMs: number;
  #onEvent: ((event: BridgeEvent) => void) | undefined;
  #socket: net.Socket | undefined;
  readonly #parser = new VbpFrameParser();
  readonly #pending = new Map<number, Pending>();
  #nextRequestId = 1;
  #connected = false;
  /** Đã hello thành công (agent chấp nhận clientId/auth). */
  #authed = false;

  constructor(opts: BridgeClientOptions) {
    this.#host = opts.host;
    this.#port = opts.port;
    this.#clientId = opts.clientId ?? 'vcs';
    this.#token = opts.token;
    this.#connectTimeoutMs = opts.connectTimeoutMs ?? 5000;
    this.#commandTimeoutMs = opts.commandTimeoutMs ?? 5000;
    this.#onEvent = opts.onEvent;
  }

  get connected(): boolean {
    return this.#connected && this.#authed;
  }

  /** Gắn/đổi handler event (dùng khi adapter dựng sau client — nối vòng). */
  setOnEvent(cb: ((event: BridgeEvent) => void) | undefined): void {
    this.#onEvent = cb;
  }

  /** Nối TCP + hello. Lỗi nối → Error gốc; hello sai → BRG-E001; protocol lạ → BRG-E002. */
  async connect(): Promise<void> {
    if (this.#connected) return;
    const socket = net.createConnection({ host: this.#host, port: this.#port });
    this.#socket = socket;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.destroy();
        reject(new BridgeClientError('BRG-E010', `nối Bridge Agent ${this.#host}:${String(this.#port)} quá ${String(this.#connectTimeoutMs)} ms`));
      }, this.#connectTimeoutMs);
      socket.once('connect', () => {
        clearTimeout(timer);
        resolve();
      });
      socket.once('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    this.#connected = true;
    socket.on('data', (chunk: Buffer) => {
      this.#onData(chunk);
    });
    socket.on('error', () => {
      this.#onSocketLost();
    });
    socket.on('close', () => {
      this.#onSocketLost();
    });
    try {
      const hello = await this.#requestJsonRaw(
        {
          cmd: 'hello',
          clientId: this.#clientId,
          ...(this.#token !== undefined
            ? { auth: computeHelloAuth(this.#token, this.#clientId) }
            : {}),
        },
        this.#commandTimeoutMs,
      );
      if (hello['protocol'] !== 'vbp/1') {
        throw new BridgeClientError(
          'BRG-E002',
          `Bridge Agent báo protocol '${asStr(hello['protocol'])}' — cần 'vbp/1'`,
        );
      }
      this.#authed = true;
    } catch (err) {
      this.close();
      throw err;
    }
  }

  /** Đóng socket; các request đang chờ bị từ chối bằng lỗi 'đã đóng'. */
  close(): void {
    this.#connected = false;
    this.#authed = false;
    const socket = this.#socket;
    this.#socket = undefined;
    socket?.destroy();
    this.#rejectAll(new BridgeClientError('BRG-E001', 'Bridge Client đã đóng'));
  }

  // -- Lệnh JSON -----------------------------------------------------------

  async managerInfo(): Promise<BridgeManagerInfo> {
    const res = await this.#requestJson('manager.info', {});
    return {
      agentVersion: asStr(res['agentVersion']),
      backend: asStr(res['backend']),
      ...(typeof res['plcsimRuntimeVersion'] === 'string'
        ? { plcsimRuntimeVersion: res['plcsimRuntimeVersion'] }
        : {}),
      apiVersion: asStr(res['apiVersion']),
    };
  }

  async instanceCreate(id: string, scanPeriodMs?: number): Promise<string> {
    const res = await this.#requestJson('instance.create', {
      id,
      ...(scanPeriodMs !== undefined ? { scanPeriodMs } : {}),
    });
    return asStr(res['id']) || id;
  }

  async instanceAdopt(id: string): Promise<string> {
    const res = await this.#requestJson('instance.adopt', { id });
    return asStr(res['id']) || id;
  }

  async instanceList(): Promise<BridgeInstanceInfo[]> {
    const res = await this.#requestJson('instance.list', {});
    const list = res['instances'];
    if (!Array.isArray(list)) return [];
    return list.map((i) => parseInstanceInfo(i as Record<string, unknown>));
  }

  async instanceState(id: string): Promise<BridgeInstanceInfo> {
    return parseInstanceInfo(await this.#requestJson('instance.state', { id }));
  }

  async instancePowerOn(id: string): Promise<void> {
    await this.#requestJson('instance.power-on', { id });
  }

  async instancePowerOff(id: string): Promise<void> {
    await this.#requestJson('instance.power-off', { id });
  }

  async instanceRun(id: string): Promise<void> {
    await this.#requestJson('instance.run', { id });
  }

  async instanceStop(id: string): Promise<void> {
    await this.#requestJson('instance.stop', { id });
  }

  async instanceReset(id: string): Promise<void> {
    await this.#requestJson('instance.reset', { id });
  }

  async instanceDestroy(id: string): Promise<void> {
    await this.#requestJson('instance.destroy', { id });
  }

  async tagsList(instanceId: string): Promise<BridgeTagInfo[]> {
    const res = await this.#requestJson('tags.list', { id: instanceId });
    const list = res['tags'];
    if (!Array.isArray(list)) return [];
    return list.map((t) => {
      const row = t as Record<string, unknown>;
      return {
        name: asStr(row['name']),
        type: asStr(row['type']),
        address: asStr(row['address']),
      };
    });
  }

  async tagsUpdate(instanceId: string): Promise<void> {
    await this.#requestJson('tags.update', { id: instanceId });
  }

  async tagsRead(instanceId: string, names: readonly string[]): Promise<Map<string, TagValue>> {
    const res = await this.#requestJson('tags.read', { id: instanceId, refs: [...names] });
    const out = new Map<string, TagValue>();
    const values = res['values'];
    if (Array.isArray(values)) {
      for (const row of values) {
        const item = row as Record<string, unknown>;
        const name = item['ref'];
        const v = item['value'];
        if (
          typeof name === 'string' &&
          (typeof v === 'boolean' || typeof v === 'number' || typeof v === 'string')
        ) {
          out.set(name, v);
        }
      }
    }
    return out;
  }

  async tagsWrite(
    instanceId: string,
    values: Readonly<Record<string, TagValue>>,
  ): Promise<void> {
    await this.#requestJson('tags.write', {
      id: instanceId,
      writes: Object.entries(values).map(([ref, value]) => ({ ref, value })),
    });
  }

  /** Đọc một tag theo ref tuyệt đối hoặc tên (fake: mem.read = đọc 1 tag). */
  async memRead(instanceId: string, ref: string): Promise<TagValue> {
    const res = await this.#requestJson('mem.read', { id: instanceId, ref });
    const v = res['value'];
    if (typeof v === 'boolean' || typeof v === 'number' || typeof v === 'string') return v;
    throw new BridgeClientError('BRG-E013', `mem.read không trả giá trị hợp lệ cho ref ${ref}`);
  }

  async memWrite(instanceId: string, ref: string, value: TagValue): Promise<void> {
    await this.#requestJson('mem.write', { id: instanceId, ref, value });
  }

  async ioLayout(instanceId: string): Promise<BridgeIoLayout> {
    const res = await this.#requestJson('io.layout', { id: instanceId });
    return {
      inputBytes: Number(res['inputBytes'] ?? 0),
      outputBytes: Number(res['outputBytes'] ?? 0),
    };
  }

  async timeSetMode(mode: string): Promise<void> {
    await this.#requestJson('time.setMode', { mode });
  }

  async timeSetScale(factor: number): Promise<void> {
    await this.#requestJson('time.setScale', { factor });
  }

  async timeSetMinCycle(ns: number | bigint): Promise<void> {
    await this.#requestJson('time.setMinCycle', { ns: ns.toString() });
  }

  async timeGetSystemTime(): Promise<bigint> {
    const res = await this.#requestJson('time.getSystemTime', {});
    return BigInt(asStr(res['virtualTimeNs'], '0'));
  }

  // -- Khung nhị phân ------------------------------------------------------

  /**
   * Trao đổi ảnh I/O (0x10): gửi ảnh input, nhận lại ảnh input đã ghi (echo)
   * + ảnh output hiện tại. `input` rỗng = không ghi input, chỉ đọc output.
   */
  async exchangeIo(
    instanceId: string,
    input: Uint8Array,
    timeoutMs?: number,
  ): Promise<{ input: Buffer; output: Buffer }> {
    const idBuf = Buffer.from(instanceId, 'utf8');
    const idPrefix = Buffer.alloc(4);
    idPrefix.writeUInt32BE(idBuf.length, 0);
    const payload = Buffer.concat([idPrefix, idBuf, encodeIoExchange(input, new Uint8Array(0))]);
    const frame = await this.#requestBinary(
      VBP_FRAME_TYPE.IO_EXCHANGE,
      payload,
      timeoutMs ?? this.#commandTimeoutMs,
    );
    return decodeIoExchange(frame.payload);
  }

  /**
   * Chạy n chu kỳ (0x11): `writes` là giá trị symbolic ghi trước scan;
   * trả virtualTime sau scan + giá trị symbolic đọc sau scan.
   */
  async step(
    instanceId: string,
    cycles: number,
    writes: readonly VbpSymValue[],
    timeoutMs?: number,
  ): Promise<{ virtualTimeNs: bigint; reads: VbpSymValue[] }> {
    const idBuf = Buffer.from(instanceId, 'utf8');
    const idPrefix = Buffer.alloc(4);
    idPrefix.writeUInt32BE(idBuf.length, 0);
    const payload = Buffer.concat([idPrefix, idBuf, encodeStepRequest(cycles, writes)]);
    const frame = await this.#requestBinary(
      VBP_FRAME_TYPE.STEP,
      payload,
      timeoutMs ?? this.#commandTimeoutMs,
    );
    return decodeStepResponse(frame.payload);
  }

  // -- Nền -----------------------------------------------------------------

  async #requestJson(cmd: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    return this.#requestJsonRaw({ cmd, ...args }, this.#commandTimeoutMs);
  }

  async #requestJsonRaw(
    value: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<Record<string, unknown>> {
    const frame = await this.#sendFrame(
      encodeJsonFrame(VBP_FRAME_TYPE.REQUEST_JSON, this.#takeRequestId(), value),
      timeoutMs,
    );
    return decodeJsonFrame(frame);
  }

  async #requestBinary(
    type: number,
    payload: Buffer,
    timeoutMs: number,
  ): Promise<VbpFrame> {
    return this.#sendFrame(
      encodeVbpFrame(type, this.#takeRequestId(), 0, payload),
      timeoutMs,
    );
  }

  /** Lấy requestId kế tiếp (xoay vòng trước 2^31). */
  #takeRequestId(): number {
    const id = this.#nextRequestId;
    this.#nextRequestId = this.#nextRequestId >= MAX_REQUEST_ID ? 1 : this.#nextRequestId + 1;
    return id;
  }

  /**
   * Gửi một khung đã mã hóa (requestId đã nhúng trong khung), chờ đúng một
   * response cùng requestId. Response JSON lỗi (flags ERROR) →
   * BridgeClientError mang mã agent trả. Quá timeout → BRG-E010.
   */
  async #sendFrame(buf: Buffer, timeoutMs: number): Promise<VbpFrame> {
    const socket = this.#socket;
    if (socket === undefined || socket.destroyed) {
      throw new BridgeClientError('BRG-E001', 'Bridge Client chưa nối (gọi connect() trước)');
    }
    const requestId = buf.readUInt32BE(5);
    const frame = await new Promise<VbpFrame>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(requestId);
        reject(
          new BridgeClientError(
            'BRG-E010',
            `lệnh VBP/1 (requestId ${String(requestId)}) quá ${String(timeoutMs)} ms`,
          ),
        );
      }, timeoutMs);
      // unref để timer chờ response không giữ process test sống thừa.
      timer.unref();
      this.#pending.set(requestId, { resolve, reject, timer });
      socket.write(buf, (err) => {
        if (err !== undefined && err !== null) {
          clearTimeout(timer);
          this.#pending.delete(requestId);
          reject(err);
        }
      });
    });
    if ((frame.flags & VBP_FLAG_ERROR) !== 0) {
      const errJson = decodeJsonFrame(frame);
      const code = typeof errJson['code'] === 'string' ? errJson['code'] : 'BRG-E001';
      const message =
        typeof errJson['message'] === 'string' ? errJson['message'] : 'lỗi không rõ từ Bridge Agent';
      throw new BridgeClientError(code, message);
    }
    return frame;
  }

  #onData(chunk: Buffer): void {
    let frames: VbpFrame[];
    try {
      frames = this.#parser.feed(chunk);
    } catch (err) {
      this.#rejectAll(
        err instanceof VbpProtocolError
          ? new BridgeClientError(err.code, err.diagnostic.message)
          : new BridgeClientError('BRG-E001', err instanceof Error ? err.message : String(err)),
      );
      this.close();
      return;
    }
    for (const frame of frames) {
      if (frame.type === VBP_FRAME_TYPE.EVENT_JSON) {
        const ev = decodeJsonFrame(frame);
        this.#onEvent?.({
          event: asStr(ev['event']),
          ...(typeof ev['instance'] === 'string' ? { instance: ev['instance'] } : {}),
          ...(ev['data'] !== undefined ? { data: ev['data'] } : {}),
        });
        continue;
      }
      if (frame.type === VBP_FRAME_TYPE.PING) {
        // Ping không xin trước → pong lại cùng requestId.
        this.#socket?.write(encodePing(frame.requestId));
        continue;
      }
      const pending = this.#pending.get(frame.requestId);
      if (pending === undefined) continue;
      this.#pending.delete(frame.requestId);
      clearTimeout(pending.timer);
      pending.resolve(frame);
    }
  }

  #onSocketLost(): void {
    if (!this.#connected) return;
    this.#connected = false;
    this.#authed = false;
    this.#rejectAll(new BridgeClientError('BRG-E001', 'mất kết nối tới Bridge Agent'));
  }

  #rejectAll(err: Error): void {
    for (const p of this.#pending.values()) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    this.#pending.clear();
  }
}

function parseInstanceInfo(row: Record<string, unknown>): BridgeInstanceInfo {
  return {
    id: asStr(row['id']),
    state: isInstanceState(row['state']) ? row['state'] : 'created',
    adopted: row['adopted'] === true,
    scanCount: Number(row['scanCount'] ?? 0),
    virtualTimeNs: asStr(row['virtualTimeNs'], '0'),
  };
}
