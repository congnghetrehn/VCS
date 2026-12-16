// WebSocket /ws — @vcs/server (M0 §8.2, §9.2).
// Mỗi kết nối có danh sách subscribe riêng; một subscriber '*' của TagDB
// (trong SimulationService) gom thay đổi vào bộ đệm last-write-wins, hub
// phát tags.delta theo nhịp VCS_UI_RATE_HZ (một setInterval duy nhất).
// Giới hạn: message ≤ 64 KB (đóng 1009), kiểm Origin (403), tối đa 8 kết
// nối (kết nối thừa đóng 1013). Sai schema/trước hello → WS-E003 và giữ
// kết nối; version khác → WS-E001 rồi đóng 1008 (OQ-039).

import type { FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import {
  clientMessageSchema,
  PROTOCOL_VERSION,
  type ClientMessage,
  type CommsLogEntry,
  type Diagnostic,
  type ServerMessage,
  type SimState,
  type TagValue,
  type TestProgressMessage,
} from '@vcs/schemas';
import type { GatewayManager } from '@vcs/comms';
import type { SimulationService, TagsSnapshot } from './sim-service.js';

/** readyState của ws.WebSocket khi mở (tránh import runtime gói `ws`). */
const WS_OPEN = 1;

interface Connection {
  socket: WebSocket;
  greeted: boolean;
  /** Chỉ số defs đã subscribe (vị trí trong snapshot defs của kết nối). */
  sub: { defs: number[]; localIndex: Map<number, number> } | null;
  /** P1.7 (OQ-206): Watch PLC — refs theo thứ tự đăng ký + giá trị đã gửi
   * gần nhất (LWW: chỉ gửi ref đổi). */
  plcWatch: { refs: string[]; last: Map<number, TagValue> } | null;
  /**
   * P4.8 (§11.6): tag momentary đang giữ (đã ghi true lúc nhấn) — nhả
   * (ghi false) khi kết nối đóng. Ghi theo từng kết nối: hai tab cùng giữ
   * một tag thì tab đóng sau nhả tag (ghi chú ở OQ-418).
   */
  heldMomentary: Set<string>;
  /** P4.8 (§11.6): timer nhả pulse (tag → timer wall). */
  pulseTimers: Map<string, ReturnType<typeof setTimeout>>;
}

export interface WsHubOptions {
  /** Nhịp tick, ms (1000 / uiRateHz). */
  tickMs: number;
  maxConnections: number;
  /**
   * Giới hạn giao thức cho một message, byte (OQ-037: 64 KB). WsHub kiểm tra
   * trong #onMessage và đóng bằng close(1009) tường minh — xem OQ-056.
   */
  maxMessageBytes: number;
}

export class WsHub {
  readonly #fastify: FastifyInstance;
  readonly #service: SimulationService;
  readonly #tickMs: number;
  readonly #maxConnections: number;
  readonly #maxMessageBytes: number;
  readonly #connections = new Set<Connection>();
  #interval: ReturnType<typeof setInterval> | undefined;
  #lastBroadcastState: string | undefined;
  /** P4.6: GatewayManager cho comms.status/comms.log (undefined khi --no-comms). */
  #comms: GatewayManager | undefined;
  #lastCommsStatusWallMs = 0;

  constructor(fastify: FastifyInstance, service: SimulationService, opts: WsHubOptions) {
    this.#fastify = fastify;
    this.#service = service;
    this.#tickMs = opts.tickMs;
    this.#maxConnections = opts.maxConnections;
    this.#maxMessageBytes = opts.maxMessageBytes;
  }

  get connectionCount(): number {
    return this.#connections.size;
  }

  /** P4.6: nối GatewayManager — status phát ngay khi đổi + tối đa 1 lần/s ở tick. */
  attachComms(manager: GatewayManager): void {
    this.#comms = manager;
  }

  /** Gửi comms.status hiện tại tới mọi kết nối đã hello. */
  broadcastCommsStatusNow(): void {
    if (this.#comms === undefined) return;
    this.#lastCommsStatusWallMs = Date.now();
    this.#broadcast({ type: 'comms.status', ...this.#comms.statusSnapshot() });
  }

  /** Gửi mục log comms mới tới mọi kết nối đã hello. */
  broadcastCommsLog(entries: CommsLogEntry[]): void {
    if (this.#comms === undefined || entries.length === 0) return;
    this.#broadcast({ type: 'comms.log', entries });
  }

  registerRoutes(): void {
    this.#fastify.get('/ws', { websocket: true }, (socket) => {
      if (this.#connections.size >= this.#maxConnections) {
        // OQ-038: quá giới hạn → đóng ngay với 1013, không xếp hàng.
        this.#fastify.log.warn('ws: vượt tối đa kết nối đồng thời — đóng 1013');
        socket.close(1013, 'too many connections');
        return;
      }
      const conn: Connection = {
        socket,
        greeted: false,
        sub: null,
        plcWatch: null,
        heldMomentary: new Set(),
        pulseTimers: new Map(),
      };
      this.#connections.add(conn);
      this.#fastify.log.info('ws: kết nối mới');
      socket.on('message', (data) => {
        this.#onMessage(conn, data);
      });
      socket.on('close', () => {
        this.#releaseHeld(conn);
        this.#connections.delete(conn);
        this.#fastify.log.info('ws: kết nối đóng');
      });
      socket.on('error', (err) => {
        this.#fastify.log.warn({ err }, 'ws: lỗi kết nối');
      });
    });
  }

  /** Bắt đầu tick 10 Hz (gọi ở start); dừng ở stop. */
  start(): void {
    if (this.#interval !== undefined) return;
    this.#interval = setInterval(() => {
      this.tick();
    }, this.#tickMs);
  }

  stop(): void {
    if (this.#interval !== undefined) {
      clearInterval(this.#interval);
      this.#interval = undefined;
    }
    for (const conn of [...this.#connections]) {
      this.#releaseHeld(conn);
      try {
        conn.socket.close(1001, 'server stopping');
      } catch {
        // socket đã đóng — bỏ qua.
      }
    }
    this.#connections.clear();
  }

  /**
   * P4.8 (§11.6): nhả mọi tag đang giữ của một kết nối — momentary ghi
   * false, pulse đang chờ cũng ghi false ngay (không đợi timer). Best
   * effort: ghi lỗi (tag đã xóa) thì bỏ qua, không làm sập hub.
   */
  #releaseHeld(conn: Connection): void {
    for (const timer of conn.pulseTimers.values()) clearTimeout(timer);
    conn.pulseTimers.clear();
    for (const name of conn.heldMomentary) {
      this.#service.tagWrite(name, false);
    }
    conn.heldMomentary.clear();
  }

  /** Một tick: sim.state (khi RUNNING hoặc khi đổi) + tags.delta (nếu có). */
  tick(): void {
    const state = this.#service.simState();
    const stateJson = JSON.stringify(state);
    if (state.state === 'RUNNING' || stateJson !== this.#lastBroadcastState) {
      this.#broadcastState(state);
      this.#lastBroadcastState = stateJson;
    }
    const changes = this.#service.drainDelta();
    if (changes.length > 0) {
      const simTimeMs = this.#service.simTimeMs;
      for (const conn of this.#connections) {
        if (conn.sub === null) continue;
        const local: Array<[number, TagValue]> = [];
        for (const [g, v] of changes) {
          const l = conn.sub.localIndex.get(g);
          if (l !== undefined) local.push([l, v]);
        }
        if (local.length === 0) continue;
        this.#send(conn, { type: 'tags.delta', simTimeMs, changes: local });
      }
    }
    // P1.7 (OQ-206): plc.values ở nhịp tick, LWW — chỉ gửi ref đổi.
    const plc = this.#service.plc();
    if (plc !== undefined) {
      for (const conn of this.#connections) {
        if (conn.plcWatch === null) continue;
        const values: Array<[number, TagValue]> = [];
        conn.plcWatch.refs.forEach((ref, i) => {
          let v: TagValue;
          try {
            v = plc.read(ref);
          } catch {
            return;
          }
          const prev = conn.plcWatch?.last.get(i);
          if (prev === undefined || !Object.is(prev, v)) {
            values.push([i, v]);
            conn.plcWatch?.last.set(i, v);
          }
        });
        if (values.length > 0) {
          this.#send(conn, {
            type: 'plc.values',
            simTimeMs: this.#service.simTimeMs,
            values,
          });
        }
      }
    }
    // P4.6: comms.status tối đa 1 lần/s ở tick (đổi trạng thái phát ngay
    // qua broadcastCommsStatusNow từ GatewayManager.onStatusChange).
    if (this.#comms !== undefined && Date.now() - this.#lastCommsStatusWallMs >= 1000) {
      this.broadcastCommsStatusNow();
    }
  }

  /** Gửi sim.state hiện tại tới mọi kết nối đã hello (khi service đổi). */
  broadcastStateNow(): void {
    const state = this.#service.simState();
    this.#broadcastState(state);
    this.#lastBroadcastState = JSON.stringify(state);
  }

  /** Gửi snapshot + sim.state tới mọi kết nối đã subscribe (sau reset). */
  broadcastSnapshotNow(): void {
    const snap = this.#service.snapshot();
    for (const conn of this.#connections) {
      if (conn.sub === null) continue;
      this.#sendSnapshot(conn, snap);
    }
    this.broadcastStateNow();
  }

  /** Gửi diagnostics tới mọi kết nối đã hello (khi phát sinh, OQ-053). */
  broadcastDiagnostics(d: Diagnostic): void {
    this.#broadcast({ type: 'diagnostics', items: [d] });
  }

  /** P3.8 (B67): phát tiến độ chạy test tới mọi client đã hello. */
  broadcastTestProgress(
    jobId: string,
    done: number,
    total: number,
    lastId: string,
    lastStatus: TestProgressMessage['lastStatus'],
  ): void {
    this.#broadcast({ type: 'test.progress', jobId, done, total, lastId, lastStatus });
  }

  #broadcastState(state: SimState): void {
    this.#broadcast({ type: 'sim.state', ...state });
  }

  #broadcast(msg: ServerMessage): void {
    for (const conn of this.#connections) {
      if (conn.greeted) this.#send(conn, msg);
    }
  }

  #send(conn: Connection, msg: ServerMessage): void {
    if (conn.socket.readyState !== WS_OPEN) return;
    conn.socket.send(JSON.stringify(msg));
  }

  #sendError(conn: Connection, code: string, message: string): void {
    this.#send(conn, { type: 'error', code, message });
  }

  #sendSnapshot(conn: Connection, snap: TagsSnapshot): void {
    if (conn.sub === null) return;
    const defs = conn.sub.defs.map((i) => snap.defs[i] as TagsSnapshot['defs'][number]);
    const values = conn.sub.defs.map((i) => snap.values[i] as TagValue);
    this.#send(conn, { type: 'tags.snapshot', defs, values, simTimeMs: snap.simTimeMs });
  }

  #onMessage(conn: Connection, data: unknown): void {
    const size = rawByteLength(data);
    if (size !== undefined && size > this.#maxMessageBytes) {
      // OQ-056: đóng 1009 bằng close() tường minh. Không dựa vào maxPayload
      // của ws: khi receiver của ws lỗi quá tải, close() gọi socket.end()
      // ngay (receiver đã lỗi — ws websocket.js, close() kiểm tra
      // receiver.errorEmitted), frame 1009 đua với teardown và client
      // Windows thấy 1006. Đóng tường minh ở đây thì receiver còn tốt nên
      // close() đợi peer trả frame đóng — 1009 tới nơi chắc chắn.
      this.#fastify.log.warn({ size }, 'ws: message vượt giới hạn — đóng 1009');
      conn.socket.close(1009, 'message too big');
      return;
    }
    const text = rawToString(data);
    if (text === undefined) {
      this.#sendError(conn, 'WS-E003', 'thông điệp không phải văn bản UTF-8');
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      this.#sendError(conn, 'WS-E003', 'thông điệp không phải JSON hợp lệ');
      return;
    }
    const result = clientMessageSchema.safeParse(parsed);
    if (!result.success) {
      this.#sendError(conn, 'WS-E003', 'thông điệp không đúng schema giao thức (M0 §9.2)');
      return;
    }
    const msg = result.data;
    if (msg.type === 'hello') {
      this.#onHello(conn, msg);
      return;
    }
    if (!conn.greeted) {
      // OQ-039: gửi trước hello → WS-E003, giữ kết nối.
      this.#sendError(conn, 'WS-E003', 'gửi hello trước khi gửi lệnh khác');
      return;
    }
    switch (msg.type) {
      case 'sim.command':
        this.#onSimCommand(conn, msg);
        break;
      case 'sim.timeScale':
        this.#onTimeScale(conn, msg);
        break;
      case 'tags.subscribe':
        this.#onSubscribe(conn, msg);
        break;
      case 'tags.unsubscribe':
        conn.sub = null;
        break;
      case 'tag.write':
        this.#onTagWrite(conn, msg);
        break;
      case 'plc.watch':
        this.#onPlcWatch(conn, msg);
        break;
      case 'plc.unwatch':
        conn.plcWatch = null;
        break;
      case 'plc.write':
        this.#onPlcWrite(conn, msg);
        break;
      case 'plc.force':
        this.#onPlcForce(conn, msg);
        break;
      case 'plc.unforce':
        this.#onPlcUnforce(conn, msg);
        break;
      case 'plant.fault.inject':
        this.#onPlantFaultInject(conn, msg);
        break;
      case 'plant.fault.clear':
        this.#onPlantFaultClear(conn, msg);
        break;
      case 'plant.fault.preset':
        this.#onPlantFaultPreset(conn, msg);
        break;
      case 'plant.manual.set':
        this.#onPlantManualSet(conn, msg);
        break;
      case 'plant.source.set':
        this.#onPlantSourceSet(conn, msg);
        break;
    }
  }

  #onHello(conn: Connection, msg: Extract<ClientMessage, { type: 'hello' }>): void {
    if (msg.protocolVersion !== PROTOCOL_VERSION) {
      // OQ-039: version khác → WS-E001 rồi đóng 1008.
      this.#sendError(
        conn,
        'WS-E001',
        `phiên bản giao thức không khớp (client ${String(msg.protocolVersion)}, server ${String(PROTOCOL_VERSION)})`,
      );
      conn.socket.close(1008, 'protocol version mismatch');
      return;
    }
    conn.greeted = true;
    const project = this.#service.snapshotProject();
    this.#send(conn, {
      type: 'welcome',
      protocolVersion: PROTOCOL_VERSION,
      project,
      sim: this.#service.simState(),
    });
    // P4.6: trạng thái comms hiện tại gửi ngay sau welcome.
    if (this.#comms !== undefined) {
      this.#send(conn, { type: 'comms.status', ...this.#comms.statusSnapshot() });
    }
    // OQ-053: diagnostics của project (nếu có) gửi ngay sau welcome.
    const items = this.#service.projectDiagnostics;
    if (items.length > 0) {
      this.#send(conn, { type: 'diagnostics', items: [...items] });
    }
  }

  #onSimCommand(conn: Connection, msg: Extract<ClientMessage, { type: 'sim.command' }>): void {
    const service = this.#service;
    switch (msg.cmd) {
      case 'run':
        service.enqueueCommand(() => {
          service.run();
        });
        break;
      case 'pause':
        service.enqueueCommand(() => {
          service.pause();
        });
        break;
      case 'step': {
        if (service.state === 'RUNNING') {
          this.#sendError(
            conn,
            'WS-E002',
            'step bị bỏ qua khi đang RUNNING — pause trước khi step, hoặc dùng run.',
          );
          return;
        }
        // C1 (M5): sim async (adapter lockstep) → step bất đồng bộ; sim
        // đồng bộ giữ đường step() cũ (đồng bộ, test WS dựa vào đó).
        if (service.requiresAsync) {
          void service.stepAsync(msg.steps ?? 1).then((r) => {
            if (!r.ok) {
              this.#sendError(conn, r.code ?? 'SIM-E001', r.message ?? 'step lỗi');
            }
          });
          break;
        }
        const r = service.step(msg.steps ?? 1);
        if (!r.ok) {
          this.#sendError(conn, r.code ?? 'SIM-E001', r.message ?? 'step lỗi');
        }
        break;
      }
      case 'reset':
        service.enqueueCommand(() => {
          service.reset();
        });
        break;
    }
  }

  #onTimeScale(conn: Connection, msg: Extract<ClientMessage, { type: 'sim.timeScale' }>): void {
    const r = this.#service.setTimeScale(msg.value);
    if (!r.ok) {
      // OQ-041: timeScale sai → WS-E003, giữ nguyên giá trị cũ.
      this.#sendError(conn, r.code ?? 'WS-E003', r.message ?? 'timeScale không hợp lệ');
    }
  }

  #onSubscribe(conn: Connection, msg: Extract<ClientMessage, { type: 'tags.subscribe' }>): void {
    const defs = this.#service.subscribeDefs(msg.names);
    const localIndex = new Map<number, number>();
    defs.forEach((g, l) => {
      localIndex.set(g, l);
    });
    conn.sub = { defs, localIndex };
    this.#sendSnapshot(conn, this.#service.snapshot());
  }

  #onTagWrite(conn: Connection, msg: Extract<ClientMessage, { type: 'tag.write' }>): void {
    const r = this.#service.tagWrite(msg.name, msg.value);
    if (!r.ok) {
      this.#sendError(conn, r.code ?? 'TAG-E003', r.message ?? 'tag.write lỗi');
      return;
    }
    // P4.8 (§11.6): momentary — nhớ tag đang giữ để nhả khi WS đóng.
    if (msg.momentary === true) {
      if (msg.value === true) conn.heldMomentary.add(msg.name);
      else conn.heldMomentary.delete(msg.name);
    }
    // P4.8 (§11.6): pulse — hẹn giờ nhả (timer wall); ghi đè pulse cũ
    // của cùng tag (nhấn lại trong lúc đang xung thì đếm lại từ đầu).
    if (msg.pulseMs !== undefined && msg.value === true) {
      const old = conn.pulseTimers.get(msg.name);
      if (old !== undefined) clearTimeout(old);
      conn.pulseTimers.set(
        msg.name,
        setTimeout(() => {
          conn.pulseTimers.delete(msg.name);
          this.#service.tagWrite(msg.name, false);
        }, msg.pulseMs),
      );
    }
  }

  /** P1.7 (OQ-206): đăng ký Watch — đọc thử từng ref, ref lạ → lỗi, không đăng ký. */
  #onPlcWatch(conn: Connection, msg: Extract<ClientMessage, { type: 'plc.watch' }>): void {
    const plc = this.#service.plc();
    if (plc === undefined) {
      this.#sendError(conn, 'SIM-E001', 'plc.watch: project không có PLC (không có plc/)');
      return;
    }
    for (const ref of msg.refs) {
      try {
        plc.read(ref);
      } catch (err) {
        this.#sendError(
          conn,
          plcErrorCode(err),
          `plc.watch: ref '${ref}' không đọc được (${err instanceof Error ? err.message : String(err)})`,
        );
        return;
      }
    }
    conn.plcWatch = { refs: [...msg.refs], last: new Map() };
  }

  /** P1.7 (OQ-206/216): ghi qua introspection; sai kiểu → TAG-E001. */
  #onPlcWrite(conn: Connection, msg: Extract<ClientMessage, { type: 'plc.write' }>): void {
    const plc = this.#service.plc();
    if (plc === undefined) {
      this.#sendError(conn, 'SIM-E001', 'plc.write: project không có PLC (không có plc/)');
      return;
    }
    try {
      plc.write(msg.ref, msg.value);
    } catch (err) {
      this.#sendError(
        conn,
        plcErrorCode(err),
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  #onPlcForce(conn: Connection, msg: Extract<ClientMessage, { type: 'plc.force' }>): void {
    const plc = this.#service.plc();
    if (plc === undefined) {
      this.#sendError(conn, 'SIM-E001', 'plc.force: project không có PLC (không có plc/)');
      return;
    }
    try {
      plc.force(msg.ref, msg.value);
    } catch (err) {
      this.#sendError(
        conn,
        plcErrorCode(err),
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  #onPlcUnforce(conn: Connection, msg: Extract<ClientMessage, { type: 'plc.unforce' }>): void {
    const plc = this.#service.plc();
    if (plc === undefined) {
      this.#sendError(conn, 'SIM-E001', 'plc.unforce: project không có PLC (không có plc/)');
      return;
    }
    try {
      plc.unforce(msg.ref);
    } catch (err) {
      this.#sendError(
        conn,
        plcErrorCode(err),
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  /** P2.4 (OQ-318): chèn lỗi plant — validate faultRequestSchema đã xong ở clientMessageSchema; lỗi engine → mã PL. */
  #onPlantFaultInject(conn: Connection, msg: Extract<ClientMessage, { type: 'plant.fault.inject' }>): void {
    const r = this.#service.plantFaultInject(msg.request);
    if (!r.ok) {
      this.#sendError(conn, r.code ?? 'PL-E001', r.message ?? 'plant.fault.inject lỗi');
    }
  }

  /** P2.4 (OQ-318): clear tay lỗi plant (id record). */
  #onPlantFaultClear(conn: Connection, msg: Extract<ClientMessage, { type: 'plant.fault.clear' }>): void {
    const r = this.#service.plantFaultClear(msg.id);
    if (!r.ok) {
      this.#sendError(conn, r.code ?? 'PL-E001', r.message ?? 'plant.fault.clear lỗi');
    }
  }

  /** P2.4 (OQ-318, tier B): áp preset lỗi của model (vd noRunFeedback). */
  #onPlantFaultPreset(conn: Connection, msg: Extract<ClientMessage, { type: 'plant.fault.preset' }>): void {
    const r = this.#service.plantFaultPreset(
      msg.equipment,
      msg.preset,
      msg.when,
    );
    if (!r.ok) {
      this.#sendError(conn, r.code ?? 'PL-E001', r.message ?? 'plant.fault.preset lỗi');
    }
  }

  /** P2.8 (OQ-388): đặt giá trị manual cho source — lỗi engine → mã PL. */
  #onPlantManualSet(conn: Connection, msg: Extract<ClientMessage, { type: 'plant.manual.set' }>): void {
    const r = this.#service.plantManualSet(msg.equipment, msg.value, msg.name);
    if (!r.ok) {
      this.#sendError(conn, r.code ?? 'PL-E001', r.message ?? 'plant.manual.set lỗi');
    }
  }

  /** P2.8 (OQ-388): đổi spec source — lỗi engine → mã PL. */
  #onPlantSourceSet(conn: Connection, msg: Extract<ClientMessage, { type: 'plant.source.set' }>): void {
    const r = this.#service.plantSourceSet(msg.equipment, msg.source, msg.name);
    if (!r.ok) {
      this.#sendError(conn, r.code ?? 'PL-E001', r.message ?? 'plant.source.set lỗi');
    }
  }
}

/**
 * Mã lỗi cho thao tác PLC qua WS (P1.7): TagError mang mã ở đầu message
 * (`TAG-E001: ...`); ref không parse được (RangeError `parsePlcRef: ...`)
 * → TAG-E003 (không tồn tại, cùng quy ước tag.write); còn lại SIM-E001.
 */
function plcErrorCode(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const m = /^([A-Z]{2,4}-[EW]\d{3})/.exec(message);
  if (m?.[1] !== undefined) return m[1];
  if (message.startsWith('parsePlcRef:')) return 'TAG-E003';
  return 'SIM-E001';
}

function rawToString(data: unknown): string | undefined {
  if (typeof data === 'string') return data;
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  if (Array.isArray(data) && data.every((b) => Buffer.isBuffer(b))) {
    return Buffer.concat(data).toString('utf8');
  }
  return undefined;
}

/** Số byte của RawData (undefined nếu không nhận dạng được — để rawToString xử lý). */
function rawByteLength(data: unknown): number | undefined {
  if (typeof data === 'string') return Buffer.byteLength(data, 'utf8');
  if (Buffer.isBuffer(data)) return data.length;
  if (data instanceof ArrayBuffer) return data.byteLength;
  if (Array.isArray(data) && data.every((b) => Buffer.isBuffer(b))) {
    return data.reduce((n, b) => n + b.length, 0);
  }
  return undefined;
}
