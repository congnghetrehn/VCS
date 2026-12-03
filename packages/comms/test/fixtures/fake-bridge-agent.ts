// FakeBridgeAgent — Bridge Agent giả nói VBP/1 trên TCP (@vcs/comms,
// M5 §6.2 + Phụ lục A, P5.1a).
// CHỈ DÙNG CHO TEST — không export từ `index.ts` (như testkit.ts). Nằm ở
// `test/fixtures/` để không dính rule `comms-deps` (chỉ ép `src`).
// Mỗi instance là một SoftPlc THẬT chạy chương trình mẫu (OB1: latch
// START/STOP + đếm scan) nên hành vi step/tag/io là hành vi PLC thật, không
// phải stub trả giá trị cứng:
// - LATCH (%M0.0) := (IN_START %I0.0 OR LATCH) AND NOT IN_STOP %I0.1
// - RUN (%Q0.0) := LATCH; CNT (%MW2, Int) := CNT + 1 mỗi scan.
// Tất định: virtualTime chỉ tăng theo cycles × scanPeriodMs, không dùng
// đồng hồ thật; cổng listen do OS cấp (port 0).
// Lệnh JSON (type 0x01, `{cmd, ...}`) → đáp 0x02 `{ok, ...}`; lỗi → đáp
// 0x02 kèm flags ERROR `{ok:false, code, message}`. Lệnh nhị phân
// (0x10/0x11) lỗi → cũng đáp JSON lỗi 0x02 cùng requestId (mỗi request
// đúng một response). Auth hello sai hoặc lệnh trước hello → BRG-E001 +
// đóng kết nối. Destroy instance đã adopt → BRG-E012 (adopt không thuộc
// sở hữu của agent nên destroy không thấy nó — tier B, OQ-427).

import net from 'node:net';
import { SoftPlc, buildTagAddressMap, type IrProgram, type TagAddressMap } from '@vcs/runtime-iec';
import type { TagDef, TagValue } from '@vcs/schemas';
import {
  VBP_FLAG_ERROR,
  VBP_FRAME_TYPE,
  VbpFrameParser,
  VbpProtocolError,
  decodeIoExchange,
  decodeJsonFrame,
  decodeStepRequest,
  encodeIoExchange,
  encodeJsonFrame,
  encodePing,
  encodeStepResponse,
  encodeVbpFrame,
  verifyHelloAuth,
  type VbpFrame,
} from '../../src/plcsim/vbp.js';

/** Chương trình mẫu của fake instance: tag + OB1 latch/đếm (xem đầu file). */
export const FAKE_TAGS: TagDef[] = [
  { name: 'IN_START', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'IN_STOP', type: 'Bool', area: 'I', address: '%I0.1', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'RUN', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'PLC1', signal: { kind: 'DO' } },
  { name: 'CNT', type: 'Int', area: 'M', address: '%MW2', controller: 'PLC1', signal: { kind: 'AI' } },
];

function buildFakeProgram(): IrProgram {
  const loadBool = (area: 'I' | 'Q' | 'M', byte: number, bit: number): { op: 'load'; type: 'Bool'; ref: { k: 'abs'; area: 'I' | 'Q' | 'M'; byte: number; bit: number; width: 8; type: 'Bool' } } => ({
    op: 'load',
    type: 'Bool',
    ref: { k: 'abs', area, byte, bit, width: 8, type: 'Bool' },
  });
  return {
    blocks: [
      {
        id: 'OB1',
        kind: 'OB',
        name: 'OB1',
        number: 1,
        interface: { input: [], output: [], inout: [], static: [], temp: [] },
        body: [
          {
            op: 'assign',
            target: { k: 'abs', area: 'M', byte: 0, bit: 0, width: 8, type: 'Bool' },
            value: {
              op: 'binary',
              fn: 'and',
              type: 'Bool',
              a: {
                op: 'binary',
                fn: 'or',
                type: 'Bool',
                a: loadBool('I', 0, 0),
                b: loadBool('M', 0, 0),
              },
              b: { op: 'unary', fn: 'not', type: 'Bool', a: loadBool('I', 0, 1) },
            },
          },
          {
            op: 'assign',
            target: { k: 'abs', area: 'Q', byte: 0, bit: 0, width: 8, type: 'Bool' },
            value: loadBool('M', 0, 0),
          },
          {
            op: 'assign',
            target: { k: 'abs', area: 'M', byte: 2, width: 16, type: 'Int' },
            value: {
              op: 'binary',
              fn: 'add',
              type: 'Int',
              a: { op: 'load', type: 'Int', ref: { k: 'abs', area: 'M', byte: 2, width: 16, type: 'Int' } },
              b: { op: 'const', type: 'Int', value: 1 },
            },
          },
        ],
      },
    ],
    dbs: [],
    udts: [],
    organization: [{ ob: 1, block: 'OB1' }],
  };
}

export interface FakeInstanceInfo {
  id: string;
  state: 'created' | 'running' | 'stopped';
  adopted: boolean;
  scanCount: number;
  virtualTimeNs: string;
}

class FakeInstance {
  readonly id: string;
  readonly plc: SoftPlc;
  readonly tagMap: TagAddressMap;
  readonly scanPeriodMs: number;
  /** Kích thước ảnh I/Q = kích thước vùng nhớ thật của PLC (từ snapshot). */
  readonly inputBytes: number;
  readonly outputBytes: number;
  adopted = false;
  powered = false;
  running = false;
  virtualTimeNs = 0n;
  simTimeMs = 0;

  constructor(id: string, scanPeriodMs = 10) {
    this.id = id;
    this.scanPeriodMs = scanPeriodMs;
    this.tagMap = buildTagAddressMap(FAKE_TAGS);
    this.plc = new SoftPlc(buildFakeProgram(), this.tagMap, { id, scanPeriodMs });
    const snap = this.plc.snapshot();
    this.inputBytes = snap.memI.length;
    this.outputBytes = snap.memQ.length;
  }

  get state(): 'created' | 'running' | 'stopped' {
    if (this.running) return 'running';
    if (this.powered) return 'stopped';
    return 'created';
  }

  get scanCount(): number {
    return this.plc.snapshot().scanCount;
  }

  info(): FakeInstanceInfo {
    return {
      id: this.id,
      state: this.state,
      adopted: this.adopted,
      scanCount: this.scanCount,
      virtualTimeNs: this.virtualTimeNs.toString(),
    };
  }

  /** Chạy n scan (mỗi scan đúng 1 × scanPeriodMs); virtualTime tăng đúng n × period. */
  runScans(n: number): void {
    for (let k = 0; k < n; k++) {
      this.plc.step(this.simTimeMs, this.scanPeriodMs);
      this.simTimeMs += this.scanPeriodMs;
      this.virtualTimeNs += BigInt(this.scanPeriodMs) * 1_000_000n;
    }
  }
}

export interface FakeBridgeAgentOptions {
  /** Secret HMAC cho hello (mặc định 'fake-secret'). */
  secret?: string;
}

type JsonResult = Record<string, unknown>;

/** FakeInstanceInfo → JsonResult (literal mới có index signature ngầm —
 * interface không có index signature nên trả trực tiếp sẽ lỗi TS2322). */
function infoJson(info: FakeInstanceInfo): JsonResult {
  return {
    id: info.id,
    state: info.state,
    adopted: info.adopted,
    scanCount: info.scanCount,
    virtualTimeNs: info.virtualTimeNs,
  };
}

/** Lỗi lệnh (đáp JSON lỗi, không đóng kết nối) — khác VbpProtocolError (đóng). */
class CommandError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'CommandError';
    this.code = code;
  }
}

export class FakeBridgeAgent {
  readonly #secret: string;
  readonly #server: net.Server;
  readonly #instances = new Map<string, FakeInstance>();
  #port = 0;
  /** Lỗi giao thức đã đóng kết nối (cho test quan sát). */
  readonly protocolErrors: Error[] = [];

  constructor(opts: FakeBridgeAgentOptions = {}) {
    this.#secret = opts.secret ?? 'fake-secret';
    this.#server = net.createServer((socket) => {
      this.#handleConnection(socket);
    });
  }

  get port(): number {
    return this.#port;
  }

  get instanceIds(): string[] {
    return [...this.#instances.keys()];
  }

  getInstance(id: string): FakeInstanceInfo | undefined {
    return this.#instances.get(id)?.info();
  }

  listen(port = 0): Promise<number> {
    return new Promise((resolve, reject) => {
      this.#server.once('error', reject);
      this.#server.listen(port, '127.0.0.1', () => {
        const addr = this.#server.address();
        this.#port = typeof addr === 'object' && addr !== null ? addr.port : 0;
        resolve(this.#port);
      });
    });
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      this.#server.close(() => {
        resolve();
      });
    });
  }

  #handleConnection(socket: net.Socket): void {
    const parser = new VbpFrameParser();
    let helloDone = false;
    socket.on('data', (chunk: Buffer) => {
      let frames: VbpFrame[];
      try {
        frames = parser.feed(chunk);
      } catch (err) {
        this.protocolErrors.push(err instanceof Error ? err : new Error(String(err)));
        socket.destroy();
        return;
      }
      for (const frame of frames) {
        try {
          const response = this.#handleFrame(frame, () => helloDone, (v) => {
            helloDone = v;
          });
          if (response !== undefined) socket.write(response);
        } catch (err) {
          if (err instanceof VbpProtocolError) {
            this.protocolErrors.push(err);
            socket.destroy();
            return;
          }
          // Lỗi lập trình trong handler — không nuốt im lặng (AGENTS.md §7).
          throw err;
        }
      }
    });
    socket.on('error', () => {
      // Client đóng đột ngột — socket tự dọn; không ném ra ngoài.
    });
  }

  #handleFrame(
    frame: VbpFrame,
    getHello: () => boolean,
    setHello: (v: boolean) => void,
  ): Buffer | undefined {
    if (frame.type === VBP_FRAME_TYPE.PING) {
      return encodePing(frame.requestId);
    }
    if (frame.type === VBP_FRAME_TYPE.REQUEST_JSON) {
      let cmd: Record<string, unknown>;
      try {
        cmd = decodeJsonFrame(frame);
      } catch (err) {
        if (err instanceof VbpProtocolError) throw err;
        throw new VbpProtocolError('BRG-E001', 'payload JSON VBP không hợp lệ');
      }
      const name = cmd['cmd'];
      if (typeof name !== 'string') {
        throw new VbpProtocolError('BRG-E001', 'lệnh JSON thiếu trường cmd (string)');
      }
      if (name !== 'hello' && !getHello()) {
        throw new VbpProtocolError('BRG-E001', 'lệnh trước hello — phải hello trước');
      }
      try {
        const result = this.#handleCommand(name, cmd);
        if (name === 'hello') setHello(true);
        return encodeJsonFrame(VBP_FRAME_TYPE.RESPONSE_JSON, frame.requestId, { ok: true, ...result });
      } catch (err) {
        if (err instanceof CommandError) {
          return encodeJsonFrame(
            VBP_FRAME_TYPE.RESPONSE_JSON,
            frame.requestId,
            { ok: false, code: err.code, message: err.message },
            VBP_FLAG_ERROR,
          );
        }
        throw err;
      }
    }
    if (frame.type === VBP_FRAME_TYPE.IO_EXCHANGE || frame.type === VBP_FRAME_TYPE.STEP) {
      if (!getHello()) {
        throw new VbpProtocolError('BRG-E001', 'lệnh trước hello — phải hello trước');
      }
      try {
        return this.#handleBinary(frame);
      } catch (err) {
        if (err instanceof CommandError) {
          return encodeJsonFrame(
            VBP_FRAME_TYPE.RESPONSE_JSON,
            frame.requestId,
            { ok: false, code: err.code, message: err.message },
            VBP_FLAG_ERROR,
          );
        }
        throw err;
      }
    }
    if (frame.type === VBP_FRAME_TYPE.EVENT_JSON) {
      throw new VbpProtocolError('BRG-E001', 'event JSON chỉ đi từ agent về VCS, không nhận');
    }
    throw new VbpProtocolError('BRG-E001', `type khung không xử lý được: ${String(frame.type)}`);
  }

  #requireInstance(id: unknown): FakeInstance {
    if (typeof id !== 'string' || id.length === 0) {
      throw new CommandError('BRG-E001', 'thiếu id instance (string)');
    }
    const inst = this.#instances.get(id);
    if (inst === undefined) throw new CommandError('BRG-E012', `instance không tồn tại: ${id}`);
    return inst;
  }

  #handleCommand(name: string, cmd: Record<string, unknown>): JsonResult {
    switch (name) {
      case 'hello': {
        const clientId = cmd['clientId'];
        const auth = cmd['auth'];
        if (typeof clientId !== 'string' || typeof auth !== 'string') {
          throw new VbpProtocolError('BRG-E001', 'hello thiếu clientId/auth');
        }
        if (!verifyHelloAuth(this.#secret, clientId, auth)) {
          throw new VbpProtocolError('BRG-E001', 'hello auth sai');
        }
        return { protocol: 'vbp/1' };
      }
      case 'instance.create': {
        const id = cmd['id'];
        if (typeof id !== 'string' || id.length === 0) {
          throw new CommandError('BRG-E001', 'instance.create thiếu id (string)');
        }
        if (this.#instances.has(id)) {
          throw new CommandError('BRG-E001', `instance đã tồn tại: ${id}`);
        }
        const scanPeriodMs = typeof cmd['scanPeriodMs'] === 'number' ? cmd['scanPeriodMs'] : 10;
        const inst = new FakeInstance(id, scanPeriodMs);
        this.#instances.set(id, inst);
        return { id };
      }
      case 'instance.adopt': {
        const id = cmd['id'];
        if (typeof id !== 'string' || id.length === 0) {
          throw new CommandError('BRG-E001', 'instance.adopt thiếu id (string)');
        }
        if (this.#instances.has(id)) {
          throw new CommandError('BRG-E001', `instance đã tồn tại: ${id}`);
        }
        const inst = new FakeInstance(id);
        inst.adopted = true;
        this.#instances.set(id, inst);
        return { id, adopted: true };
      }
      case 'instance.list': {
        return { instances: [...this.#instances.values()].map((i) => infoJson(i.info())) };
      }
      case 'instance.destroy': {
        const inst = this.#requireInstance(cmd['id']);
        if (inst.adopted) {
          throw new CommandError('BRG-E012', `instance đã adopt không thuộc sở hữu của agent: ${inst.id}`);
        }
        this.#instances.delete(inst.id);
        return { id: inst.id };
      }
      case 'instance.state': {
        return infoJson(this.#requireInstance(cmd['id']).info());
      }
      case 'instance.power-on': {
        const inst = this.#requireInstance(cmd['id']);
        inst.powered = true;
        return infoJson(inst.info());
      }
      case 'instance.run': {
        const inst = this.#requireInstance(cmd['id']);
        if (!inst.powered) throw new CommandError('BRG-E011', `instance chưa power-on: ${inst.id}`);
        inst.plc.start();
        inst.running = true;
        return infoJson(inst.info());
      }
      case 'instance.stop': {
        const inst = this.#requireInstance(cmd['id']);
        inst.plc.stop();
        inst.running = false;
        return infoJson(inst.info());
      }
      case 'tags.list': {
        // Chỉ kiểm instance tồn tại (không dùng dữ liệu của nó).
        this.#requireInstance(cmd['id']);
        return {
          tags: FAKE_TAGS.map((t) => ({ name: t.name, type: t.type, address: t.address })),
        };
      }
      case 'tags.update': {
        this.#requireInstance(cmd['id']);
        return {};
      }
      case 'tags.read': {
        const inst = this.#requireInstance(cmd['id']);
        const refs = cmd['refs'];
        if (!Array.isArray(refs) || refs.some((r) => typeof r !== 'string')) {
          throw new CommandError('BRG-E001', 'tags.read cần refs: string[]');
        }
        return {
          values: (refs as string[]).map((ref) => ({ ref, value: this.#readTag(inst, ref) })),
        };
      }
      case 'tags.write': {
        const inst = this.#requireInstance(cmd['id']);
        const writes = cmd['writes'];
        if (!Array.isArray(writes)) throw new CommandError('BRG-E001', 'tags.write cần writes: [{ref, value}]');
        for (const w of writes as { ref?: unknown; value?: unknown }[]) {
          if (typeof w.ref !== 'string' || !('value' in w)) {
            throw new CommandError('BRG-E001', 'tags.write: mỗi mục cần {ref, value}');
          }
          this.#writeTag(inst, w.ref, w.value as TagValue);
        }
        return {};
      }
      case 'mem.read': {
        const inst = this.#requireInstance(cmd['id']);
        const ref = cmd['ref'];
        if (typeof ref !== 'string') throw new CommandError('BRG-E001', 'mem.read cần ref (string)');
        return { ref, value: this.#readTag(inst, ref) };
      }
      case 'mem.write': {
        const inst = this.#requireInstance(cmd['id']);
        const ref = cmd['ref'];
        if (typeof ref !== 'string' || !('value' in cmd)) {
          throw new CommandError('BRG-E001', 'mem.write cần {ref, value}');
        }
        this.#writeTag(inst, ref, cmd['value'] as TagValue);
        return {};
      }
      case 'io.layout': {
        const inst = this.#requireInstance(cmd['id']);
        return { inputBytes: inst.inputBytes, outputBytes: inst.outputBytes };
      }
      default:
        throw new CommandError('BRG-E001', `lệnh không hợp lệ: ${name}`);
    }
  }

  #readTag(inst: FakeInstance, ref: string): TagValue {
    try {
      return inst.plc.read(ref);
    } catch {
      throw new CommandError('BRG-E013', `tag không tồn tại: ${ref}`);
    }
  }

  #writeTag(inst: FakeInstance, ref: string, value: TagValue): void {
    try {
      inst.plc.write(ref, value);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // TagError TAG-E001 = kiểu không khớp → BRG-E014; còn lại (ref lạ) → BRG-E013.
      if (msg.includes('TAG-E001')) throw new CommandError('BRG-E014', `kiểu tag không khớp: ${ref}`);
      throw new CommandError('BRG-E013', `tag không tồn tại: ${ref}`);
    }
  }

  #handleBinary(frame: VbpFrame): Buffer {
    // Khung nhị phân mang instanceId ở 4 byte đầu payload (u32 BE = độ dài
    // id UTF-8, tiếp theo là id, rồi payload riêng của lệnh) — xem ADR 0011.
    if (frame.payload.length < 4) {
      throw new VbpProtocolError('BRG-E001', 'payload nhị phân thiếu instanceId');
    }
    const idLen = frame.payload.readUInt32BE(0);
    if (frame.payload.length < 4 + idLen) {
      throw new VbpProtocolError('BRG-E001', 'payload nhị phân thiếu instanceId');
    }
    const id = frame.payload.subarray(4, 4 + idLen).toString('utf8');
    const rest = frame.payload.subarray(4 + idLen);
    const inst = this.#requireInstance(id);
    if (frame.type === VBP_FRAME_TYPE.IO_EXCHANGE) {
      const { input } = decodeIoExchange(rest);
      // Ghi ảnh I vào PLC (byte ngoài kích thước vùng nhớ thật → BRG-E001).
      if (input.length > inst.inputBytes) {
        throw new CommandError('BRG-E001', `ảnh input ${String(input.length)} byte vượt kích thước vùng I ${String(inst.inputBytes)}`);
      }
      for (let i = 0; i < input.length; i++) {
        inst.plc.write(`%IB${String(i)}`, input[i] as number);
      }
      const out = Buffer.alloc(inst.outputBytes);
      for (let i = 0; i < inst.outputBytes; i++) {
        out[i] = inst.plc.read(`%QB${String(i)}`) as number;
      }
      const inEcho = Buffer.alloc(inst.inputBytes);
      for (let i = 0; i < inst.inputBytes; i++) {
        inEcho[i] = inst.plc.read(`%IB${String(i)}`) as number;
      }
      return encodeVbpFrame(
        VBP_FRAME_TYPE.IO_EXCHANGE,
        frame.requestId,
        0,
        encodeIoExchange(inEcho, out),
      );
    }
    // STEP (0x11).
    const { cycles, writes } = decodeStepRequest(rest);
    if (!inst.running) throw new CommandError('BRG-E011', `instance chưa chạy: ${inst.id}`);
    for (const w of writes) inst.plc.write(w.name, w.value);
    inst.runScans(cycles);
    const reads = writes.map((w) => ({ name: w.name, typeTag: w.typeTag, value: inst.plc.read(w.name) }));
    return encodeVbpFrame(
      VBP_FRAME_TYPE.STEP,
      frame.requestId,
      0,
      encodeStepResponse(inst.virtualTimeNs, reads),
    );
  }
}
