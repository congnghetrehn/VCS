// WebSocket /ws — @vcs/server (M0 §8.2, §9.2).
// Mỗi kết nối có danh sách subscribe riêng; một subscriber '*' của TagDB
// (trong SimulationService) gom thay đổi vào bộ đệm last-write-wins, hub
// phát tags.delta theo nhịp VCS_UI_RATE_HZ (một setInterval duy nhất).
// Giới hạn: message ≤ 64 KB (đóng 1009), kiểm Origin (403), tối đa 8 kết
// nối (kết nối thừa đóng 1013). Sai schema/trước hello → WS-E003 và giữ
// kết nối; version khác → WS-E001 rồi đóng 1008 (OQ-039).

import type { FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import { z } from 'zod';
import {
  PJ_CATALOG,
  WA_CATALOG,
  clientMessageSchema,
  clientMessageV2Schema,
  diag,
  faultRequestSchema,
  faultTimingSchema,
  sourceSpecSchema,
  tagValueSchema,
  PROTOCOL_V2,
  PROTOCOL_VERSION,
  type Action,
  type ClientMessage,
  type CommandV2,
  type CommsLogEntry,
  type Diagnostic,
  type EventV2,
  type ServerMessage,
  type SimState,
  type TagValue,
  type TestProgressMessage,
} from '@vcs/schemas';
import type { GatewayManager } from '@vcs/comms';
import { AuthError, type AuditSink, type AuthContext, type AuthLite } from './auth.js';
import { EventBus, baseTopic, type SnapshotProvider } from './event-bus.js';
import type { SimulationService, TagsSnapshot } from './sim-service.js';

/** readyState của ws.WebSocket khi mở (tránh import runtime gói `ws`). */
const WS_OPEN = 1;

interface Connection {
  socket: WebSocket;
  greeted: boolean;
  /** Giao thức đã đàm phán ở hello (1 = cũ, 2 = M6); undefined trước hello. */
  protocol: 1 | 2 | undefined;
  /** Ngữ cảnh auth (undefined = ẩn danh chỉ-đọc ngoài loopback, v1). */
  auth: AuthContext | undefined;
  remoteAddress: string | undefined;
  /** Topic v2 đã đăng ký (đã chuẩn hóa) → hàm hủy đăng ký EventBus. */
  topicUnsubs: Map<string, () => void>;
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
  /** P6.0.2 AuthLite; vắng mặt = localhost engineer ngầm cho mọi kết nối. */
  auth?: AuthLite;
  /** P6.0.2 EventBus dùng chung (jobs/files publish vào cùng bus). */
  eventBus?: EventBus;
  /** Audit thao tác thay đổi qua WS (tag/force/fault/cancel/auth fail). */
  audit?: AuditSink;
  /** P6.0.3: id dự án của session (welcome projectId additive). */
  projectId?: string;
  /**
   * P6.0.3: EventBus cấp tiến trình cho topic `workspace` (sống qua
   * chuyển dự án; bus session reset seq theo dự án). Vắng mặt → topic
   * workspace dùng bus session như topic thường.
   */
  workspaceBus?: EventBus;
  /** Logger cấp tiến trình (hub chạy trong session, log chung server). */
  logger?: WsLogger;
}

export interface WsLogger {
  info(objOrMsg: unknown, msg?: string): void;
  warn(objOrMsg: unknown, msg?: string): void;
}

/** Lỗi lệnh WS v2 mang Diagnostic đầy đủ. */
class WsCommandError extends Error {
  readonly diagnostic: Diagnostic;
  constructor(diagnostic: Diagnostic) {
    super(`${diagnostic.code}: ${diagnostic.message}`);
    this.diagnostic = diagnostic;
  }
}

function commandError(code: string, message: string): WsCommandError {
  return new WsCommandError(
    diag(code, 'error', message, undefined, WA_CATALOG.get(code)?.hint),
  );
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
  readonly #auth: AuthLite | undefined;
  readonly #bus: EventBus;
  readonly #audit: AuditSink | undefined;
  /** Hủy job theo id (JobService nối ở P6.0.2 commit jobs). */
  #jobCanceller: ((id: string, ctx: AuthContext) => unknown) | undefined;
  readonly #projectId: string | undefined;
  readonly #workspaceBus: EventBus | undefined;
  readonly #log: WsLogger;
  /** Đang đóng/chuyển dự án: lệnh mới → PJ-E011 (P6.0.3). */
  #closing = false;

  constructor(fastify: FastifyInstance, service: SimulationService, opts: WsHubOptions) {
    this.#fastify = fastify;
    this.#service = service;
    this.#tickMs = opts.tickMs;
    this.#maxConnections = opts.maxConnections;
    this.#maxMessageBytes = opts.maxMessageBytes;
    this.#auth = opts.auth;
    this.#bus = opts.eventBus ?? new EventBus();
    this.#audit = opts.audit;
    this.#projectId = opts.projectId;
    this.#workspaceBus = opts.workspaceBus;
    this.#log = opts.logger ?? fastify.log;
    // Snapshot provider nền (brief P6.0.2): sim/tags/files/jobs/problems/
    // comms ngay; files/jobs được server ghi đè khi service sẵn sàng.
    this.#bus.setSnapshotProvider('sim', () => this.#service.simState());
    this.#bus.setSnapshotProvider('tags', () => {
      const snap = this.#service.snapshot();
      return { defs: snap.defs, values: snap.values, simTimeMs: snap.simTimeMs };
    });
    this.#bus.setSnapshotProvider('problems', () => ({
      items: [...this.#service.projectDiagnostics],
    }));
    this.#bus.setSnapshotProvider('comms', () =>
      this.#comms === undefined ? { gateways: [] } : this.#comms.statusSnapshot(),
    );
    this.#bus.setSnapshotProvider('files', () => ({ items: [] }));
    this.#bus.setSnapshotProvider('jobs', () => ({ items: [] }));
  }

  get eventBus(): EventBus {
    return this.#bus;
  }

  get projectId(): string | undefined {
    return this.#projectId;
  }

  /** Đánh dấu đang đóng dự án: lệnh WS mới bị từ chối PJ-E011. */
  setClosing(): void {
    this.#closing = true;
  }

  get closing(): boolean {
    return this.#closing;
  }

  /** Bus của một topic: workspace là cấp tiến trình, còn lại theo session. */
  #busFor(topic: string): EventBus {
    return baseTopic(topic) === 'workspace' && this.#workspaceBus !== undefined
      ? this.#workspaceBus
      : this.#bus;
  }

  /** Ghi đè snapshot provider một topic nền (files/jobs khi service có). */
  setSnapshotProvider(base: string, provider: SnapshotProvider): void {
    this.#bus.setSnapshotProvider(base, provider);
  }

  /** Nối hàm hủy job cho lệnh v2 jobs.cancel. */
  setJobCanceller(fn: (id: string, ctx: AuthContext) => unknown): void {
    this.#jobCanceller = fn;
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
    const snapshot = this.#comms.statusSnapshot();
    this.#broadcast({ type: 'comms.status', ...snapshot });
    this.#bus.publish('comms', 'comms.status', snapshot);
  }

  /** Gửi mục log comms mới tới mọi kết nối đã hello. */
  broadcastCommsLog(entries: CommsLogEntry[]): void {
    if (this.#comms === undefined || entries.length === 0) return;
    this.#broadcast({ type: 'comms.log', entries });
    this.#bus.publish('comms', 'comms.log', { entries });
  }

  registerRoutes(): void {
    this.#fastify.get('/ws', { websocket: true }, (socket, req) => {
      this.handleConnection(socket, req.socket.remoteAddress);
    });
  }

  /**
   * Xử lý một kết nối WS đã nâng cấp (P6.0.3: route /ws cấp tiến trình
   * delegate vào hub của session hiện hành; đổi dự án = đóng kết nối
   * 1001, client reconnect nhận welcome dự án mới).
   */
  handleConnection(socket: WebSocket, remoteAddress: string | undefined): void {
    {
      if (this.#connections.size >= this.#maxConnections) {
        // OQ-038: quá giới hạn → đóng ngay với 1013, không xếp hàng.
        this.#log.warn('ws: vượt tối đa kết nối đồng thời — đóng 1013');
        socket.close(1013, 'too many connections');
        return;
      }
      const conn: Connection = {
        socket,
        greeted: false,
        protocol: undefined,
        auth: undefined,
        remoteAddress,
        topicUnsubs: new Map(),
        sub: null,
        plcWatch: null,
        heldMomentary: new Set(),
        pulseTimers: new Map(),
      };
      this.#connections.add(conn);
      this.#log.info('ws: kết nối mới');
      socket.on('message', (data) => {
        this.#onMessage(conn, data);
      });
      socket.on('close', () => {
        for (const unsub of conn.topicUnsubs.values()) unsub();
        conn.topicUnsubs.clear();
        this.#releaseHeld(conn);
        this.#connections.delete(conn);
        this.#log.info('ws: kết nối đóng');
      });
      socket.on('error', (err) => {
        this.#log.warn({ err }, 'ws: lỗi kết nối');
      });
    }
  }

  /** Bắt đầu tick 10 Hz (gọi ở start); dừng ở stop. */
  start(): void {
    if (this.#interval !== undefined) return;
    this.#interval = setInterval(() => {
      this.tick();
    }, this.#tickMs);
  }

  stop(reason = 'server stopping'): void {
    this.#closing = true;
    if (this.#interval !== undefined) {
      clearInterval(this.#interval);
      this.#interval = undefined;
    }
    for (const conn of [...this.#connections]) {
      for (const unsub of conn.topicUnsubs.values()) unsub();
      conn.topicUnsubs.clear();
      this.#releaseHeld(conn);
      try {
        conn.socket.close(1001, reason);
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
      // WS v2 topic tags: chỉ số defs toàn cục (snapshot cho defs/values).
      this.#bus.publish('tags', 'tags.delta', { simTimeMs, changes });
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
    this.#bus.publish('problems', 'diagnostics', { items: [d] });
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
    this.#bus.publish('jobs', 'test.progress', { jobId, done, total, lastId, lastStatus });
  }

  #broadcastState(state: SimState): void {
    this.#broadcast({ type: 'sim.state', ...state });
    this.#bus.publish('sim', 'sim.state', state);
  }

  #broadcast(msg: ServerMessage): void {
    for (const conn of this.#connections) {
      if (conn.greeted && conn.protocol === 1) this.#send(conn, msg);
    }
  }

  #sendRaw(conn: Connection, payload: unknown): void {
    if (conn.socket.readyState !== WS_OPEN) return;
    conn.socket.send(JSON.stringify(payload));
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
      this.#log.warn({ size }, 'ws: message vượt giới hạn — đóng 1009');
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
    // Đàm phán giao thức: hello {protocol:2} / subscribe / resync / {cmd}
    // là v2; còn lại là v1 (web cũ không sửa, song song một bản — F2).
    const raw = parsed as Record<string, unknown>;
    if (this.#closing && raw['type'] !== 'hello') {
      const diagnostic = diag(
        'PJ-E011',
        'error',
        'dự án đang đóng/chuyển — lệnh WS mới bị từ chối, kết nối lại sau khi chuyển xong',
        undefined,
        PJ_CATALOG.get('PJ-E011')?.hint,
      );
      if (typeof raw['cmd'] === 'string' && raw['type'] === undefined) {
        this.#sendRaw(conn, { id: raw['id'] as string | number, ok: false, error: diagnostic });
      } else if (conn.protocol === 2) {
        this.#sendErrorV2(conn, diagnostic);
      } else {
        this.#sendError(conn, diagnostic.code, diagnostic.message);
      }
      return;
    }
    const isV2 =
      raw['protocol'] === PROTOCOL_V2 ||
      raw['type'] === 'subscribe' ||
      raw['type'] === 'unsubscribe' ||
      raw['type'] === 'resync' ||
      (typeof raw['cmd'] === 'string' && raw['type'] === undefined);
    if (isV2) {
      this.#onMessageV2(conn, parsed);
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
    if (!conn.greeted || conn.protocol !== 1) {
      // OQ-039: gửi trước hello → WS-E003, giữ kết nối.
      this.#sendError(conn, 'WS-E003', 'gửi hello trước khi gửi lệnh khác');
      return;
    }
    // Q3: lệnh mutating v1 bắt vai theo ma trận §3.4 (localhost ngầm
    // engineer; ẩn danh ngoài loopback chỉ đọc/subscribe).
    const action = V1_MESSAGE_ACTIONS[msg.type];
    if (action !== undefined && !this.#requireV1Action(conn, action)) return;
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

  /** Xác thực hello: token sai → lỗi + đóng; không token ngoài loopback
   * → ẩn danh chỉ-đọc (v1) hoặc lỗi (v2, caller quyết). */
  #authenticateHello(
    conn: Connection,
    token: string | undefined,
    actor: string | undefined,
  ): AuthContext | undefined {
    if (this.#auth === undefined) {
      return { role: 'engineer', actor: actor ?? 'localhost', via: 'localhost' };
    }
    try {
      return this.#auth.authenticate({
        ...(token !== undefined ? { token } : {}),
        ...(actor !== undefined ? { actor } : {}),
        ...(conn.remoteAddress !== undefined ? { remoteAddress: conn.remoteAddress } : {}),
      });
    } catch (err) {
      if (err instanceof AuthError && token === undefined) return undefined;
      throw err;
    }
  }

  #requireV1Action(conn: Connection, action: Action): boolean {
    if (conn.auth === undefined) {
      this.#sendError(
        conn,
        'AUTH-E001',
        'kết nối ngoài loopback chưa xác thực — gửi token vai trò trong hello để thao tác',
      );
      return false;
    }
    try {
      this.#auth?.requireRole(conn.auth, action);
      return true;
    } catch (err) {
      if (err instanceof AuthError) {
        this.#sendError(conn, err.diagnostic.code, err.diagnostic.message);
        return false;
      }
      throw err;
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
    try {
      conn.auth = this.#authenticateHello(conn, msg.token, msg.actor);
    } catch (err) {
      if (err instanceof AuthError) {
        this.#sendError(conn, err.diagnostic.code, err.diagnostic.message);
        conn.socket.close(1008, 'auth failed');
        return;
      }
      throw err;
    }
    conn.greeted = true;
    conn.protocol = 1;
    const project = this.#service.snapshotProject();
    this.#send(conn, {
      type: 'welcome',
      protocolVersion: PROTOCOL_VERSION,
      ...(this.#projectId !== undefined ? { projectId: this.#projectId } : {}),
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

  // --- WS v2 (M6 §3.3) -------------------------------------------------------

  #sendErrorV2(conn: Connection, diagnostic: Diagnostic): void {
    this.#sendRaw(conn, { type: 'error', error: diagnostic });
  }

  #onMessageV2(conn: Connection, parsed: unknown): void {
    const result = clientMessageV2Schema.safeParse(parsed);
    if (!result.success) {
      this.#sendErrorV2(
        conn,
        diag('WA-E001', 'error', 'thông điệp WS v2 không đúng schema protocol-v2', undefined, WA_CATALOG.get('WA-E001')?.hint),
      );
      return;
    }
    const msg = result.data;
    if ('type' in msg && msg.type === 'hello') {
      this.#onHelloV2(conn, msg.token, msg.actor);
      return;
    }
    if (!conn.greeted || conn.protocol !== 2 || conn.auth === undefined) {
      this.#sendErrorV2(
        conn,
        diag('WA-E001', 'error', 'gửi hello {protocol:2} trước khi subscribe/gửi lệnh', undefined, WA_CATALOG.get('WA-E001')?.hint),
      );
      return;
    }
    if ('cmd' in msg) {
      this.#onCommandV2(conn, msg);
      return;
    }
    switch (msg.type) {
      case 'subscribe':
        this.#onSubscribeV2(conn, msg.topic);
        break;
      case 'unsubscribe': {
        const topic = canonicalTopic(msg.topic);
        conn.topicUnsubs.get(topic)?.();
        conn.topicUnsubs.delete(topic);
        break;
      }
      case 'resync':
        this.#onResyncV2(conn, msg.topic, msg.sinceSeq);
        break;
      default:
        break;
    }
  }

  #onHelloV2(conn: Connection, token: string | undefined, actor: string | undefined): void {
    let auth: AuthContext | undefined;
    try {
      auth = this.#authenticateHello(conn, token, actor);
    } catch (err) {
      if (err instanceof AuthError) {
        this.#sendErrorV2(conn, err.diagnostic);
        conn.socket.close(1008, 'auth failed');
        return;
      }
      throw err;
    }
    if (auth === undefined) {
      // v2 ngoài loopback không token: không có chế độ ẩn danh.
      this.#sendErrorV2(
        conn,
        diag('AUTH-E001', 'error', 'kết nối ngoài loopback phải gửi token vai trò trong hello {protocol:2}', undefined, 'Gửi token vcs_<role>_… hợp lệ, hoặc kết nối từ localhost.'),
      );
      conn.socket.close(1008, 'auth required');
      return;
    }
    conn.auth = auth;
    conn.greeted = true;
    conn.protocol = 2;
    this.#sendRaw(conn, {
      type: 'welcome',
      protocol: PROTOCOL_V2,
      ...(this.#projectId !== undefined ? { projectId: this.#projectId } : {}),
      role: auth.role,
      actor: auth.actor,
      project: this.#service.snapshotProject(),
      sim: this.#service.simState(),
    });
  }

  #sendSnapshotV2(conn: Connection, topic: string, warning?: Diagnostic): void {
    const data = this.#busFor(topic).snapshot(topic);
    if (data === undefined) return;
    const event: EventV2 = {
      topic,
      type: 'snapshot',
      seq: Math.max(1, this.#busFor(topic).latestSeq(topic)),
      data: warning === undefined ? data : { snapshot: data, warning },
    };
    this.#sendRaw(conn, event);
  }

  #onSubscribeV2(conn: Connection, rawTopic: string): void {
    const topic = canonicalTopic(rawTopic);
    if (!conn.topicUnsubs.has(topic)) {
      const unsub = this.#busFor(topic).subscribe(topic, (event) => {
        this.#sendRaw(conn, event);
      });
      conn.topicUnsubs.set(topic, unsub);
    }
    this.#sendSnapshotV2(conn, topic);
  }

  #onResyncV2(conn: Connection, rawTopic: string, sinceSeq: number): void {
    const topic = canonicalTopic(rawTopic);
    const res = this.#busFor(topic).resync(topic, sinceSeq);
    if (res.snapshotRequired) {
      this.#sendSnapshotV2(
        conn,
        topic,
        diag(
          'WA-W001',
          'warning',
          `resync topic '${topic}' từ seq ${String(sinceSeq)} vượt buffer ${String(500)} — gửi snapshot thay vì phát lại`,
          undefined,
          WA_CATALOG.get('WA-W001')?.hint,
        ),
      );
      return;
    }
    for (const event of res.events) this.#sendRaw(conn, event);
  }

  #auditWs(ctx: AuthContext, action: string, entity: string, detail?: unknown): void {
    this.#audit?.({ actor: ctx.actor, role: ctx.role, action, entity, detail });
  }

  #onCommandV2(conn: Connection, msg: CommandV2): void {
    const ctx = conn.auth as AuthContext;
    try {
      const result = this.#executeCommandV2(conn, ctx, msg.cmd, msg.args);
      this.#sendRaw(conn, { id: msg.id, ok: true, result: result ?? null });
    } catch (err) {
      if (err instanceof AuthError) {
        this.#sendRaw(conn, { id: msg.id, ok: false, error: err.diagnostic });
      } else if (err instanceof WsCommandError) {
        this.#sendRaw(conn, { id: msg.id, ok: false, error: err.diagnostic });
      } else if (
        err instanceof Error &&
        'diagnostic' in err &&
        typeof (err as { diagnostic: unknown }).diagnostic === 'object'
      ) {
        // Lỗi mang Diagnostic từ service (vd JobError JOB-E001 khi hủy job).
        this.#sendRaw(conn, {
          id: msg.id,
          ok: false,
          error: (err as { diagnostic: Diagnostic }).diagnostic,
        });
      } else if (err instanceof z.ZodError) {
        this.#sendRaw(conn, {
          id: msg.id,
          ok: false,
          error: diag(
            'WA-E001',
            'error',
            `args lệnh '${msg.cmd}' không hợp lệ: ${err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
            undefined,
            WA_CATALOG.get('WA-E001')?.hint,
          ),
        });
      } else {
        this.#sendRaw(conn, {
          id: msg.id,
          ok: false,
          error: diag(
            'WA-E001',
            'error',
            `lệnh '${msg.cmd}' lỗi: ${err instanceof Error ? err.message : String(err)}`,
          ),
        });
      }
    }
  }

  #executeCommandV2(
    conn: Connection,
    ctx: AuthContext,
    cmd: string,
    args: unknown,
  ): unknown {
    const service = this.#service;
    const require = (action: Action): void => {
      this.#auth?.requireRole(ctx, action);
    };
    const serviceResult = (r: { ok: boolean; code?: string; message?: string }): unknown => {
      if (!r.ok) throw commandError(r.code ?? 'WA-E001', r.message ?? `lệnh '${cmd}' lỗi`);
      return { ok: true };
    };
    switch (cmd) {
      case 'sim.command': {
        require('controlSim');
        const a = z
          .object({
            action: z.enum(['run', 'pause', 'step', 'reset']),
            steps: z.number().int().min(1).max(10_000).optional(),
          })
          .parse(args);
        if (a.action === 'step') {
          if (service.state === 'RUNNING') {
            throw commandError('WS-E002', 'step bị bỏ qua khi đang RUNNING — pause trước khi step');
          }
          if (!service.requiresAsync) return serviceResult(service.step(a.steps ?? 1));
          // Async step: kết quả đến qua topic sim; lệnh nhận ngay.
          void service.stepAsync(a.steps ?? 1);
          return { ok: true, async: true };
        }
        service.enqueueCommand(() => {
          if (a.action === 'run') service.run();
          else if (a.action === 'pause') service.pause();
          else service.reset();
        });
        this.#auditWs(ctx, 'sim.command', a.action);
        return { ok: true };
      }
      case 'sim.timeScale': {
        require('controlSim');
        const a = z.object({ value: z.union([z.number(), z.literal('max')]) }).parse(args);
        return serviceResult(service.setTimeScale(a.value));
      }
      case 'tag.write': {
        require('writeTag');
        const a = z
          .object({
            name: z.string().min(1),
            value: tagValueSchema,
            momentary: z.boolean().optional(),
            pulseMs: z.number().int().min(1).max(60_000).optional(),
          })
          .parse(args);
        const r = serviceResult(service.tagWrite(a.name, a.value));
        this.#applyHeld(conn, a.name, a.value, a.momentary, a.pulseMs);
        this.#auditWs(ctx, 'tag.write', a.name, { value: a.value });
        return r;
      }
      case 'plc.write': {
        require('editDefinitions');
        const a = z.object({ ref: z.string().min(1), value: tagValueSchema }).parse(args);
        const plc = this.#requirePlc(cmd);
        try {
          plc.write(a.ref, a.value);
        } catch (err) {
          throw commandError(plcErrorCode(err), err instanceof Error ? err.message : String(err));
        }
        this.#auditWs(ctx, 'plc.write', a.ref, { value: a.value });
        return { ok: true };
      }
      case 'plc.force': {
        require('injectFault');
        const a = z.object({ ref: z.string().min(1), value: tagValueSchema }).parse(args);
        const plc = this.#requirePlc(cmd);
        try {
          plc.force(a.ref, a.value);
        } catch (err) {
          throw commandError(plcErrorCode(err), err instanceof Error ? err.message : String(err));
        }
        this.#auditWs(ctx, 'plc.force', a.ref, { value: a.value });
        return { ok: true };
      }
      case 'plc.unforce': {
        require('injectFault');
        const a = z.object({ ref: z.string().min(1) }).parse(args);
        const plc = this.#requirePlc(cmd);
        try {
          plc.unforce(a.ref);
        } catch (err) {
          throw commandError(plcErrorCode(err), err instanceof Error ? err.message : String(err));
        }
        this.#auditWs(ctx, 'plc.unforce', a.ref);
        return { ok: true };
      }
      case 'plant.fault.inject': {
        require('injectFault');
        const a = z.object({ request: faultRequestSchema }).parse(args);
        const r = serviceResult(service.plantFaultInject(a.request));
        this.#auditWs(ctx, 'plant.fault.inject', a.request.target.equipment);
        return r;
      }
      case 'plant.fault.clear': {
        require('injectFault');
        const a = z.object({ id: z.string().min(1) }).parse(args);
        const r = serviceResult(service.plantFaultClear(a.id));
        this.#auditWs(ctx, 'plant.fault.clear', a.id);
        return r;
      }
      case 'plant.fault.preset': {
        require('injectFault');
        const a = z
          .object({
            equipment: z.string().min(1),
            preset: z.string().min(1),
            when: faultTimingSchema.optional(),
          })
          .parse(args);
        const r = serviceResult(service.plantFaultPreset(a.equipment, a.preset, a.when));
        this.#auditWs(ctx, 'plant.fault.preset', a.equipment, { preset: a.preset });
        return r;
      }
      case 'plant.manual.set': {
        require('controlSim');
        const a = z
          .object({
            equipment: z.string().min(1),
            value: z.union([z.number(), z.boolean()]),
            name: z.string().min(1).optional(),
          })
          .parse(args);
        return serviceResult(service.plantManualSet(a.equipment, a.value, a.name));
      }
      case 'plant.source.set': {
        require('controlSim');
        const a = z
          .object({
            equipment: z.string().min(1),
            source: sourceSpecSchema,
            name: z.string().min(1).optional(),
          })
          .parse(args);
        return serviceResult(service.plantSourceSet(a.equipment, a.source, a.name));
      }
      case 'jobs.cancel': {
        require('cancelJob');
        const a = z.object({ id: z.string().min(1) }).parse(args);
        if (this.#jobCanceller === undefined) {
          throw commandError('WA-E002', 'jobs.cancel chưa nối JobService ở bản này');
        }
        const r = this.#jobCanceller(a.id, ctx);
        this.#auditWs(ctx, 'job.cancel', a.id);
        return r;
      }
      default:
        throw commandError('WA-E002', `lệnh WS v2 '${cmd}' không được hỗ trợ ở bản này`);
    }
  }

  #requirePlc(cmd: string) {
    const plc = this.#service.plc();
    if (plc === undefined) {
      throw commandError('SIM-E001', `${cmd}: project không có PLC (không có plc/)`);
    }
    return plc;
  }

  /** Momentary/pulse giữ-nhả dùng chung v1/v2 (P4.8 §11.6). */
  #applyHeld(
    conn: Connection,
    name: string,
    value: TagValue,
    momentary: boolean | undefined,
    pulseMs: number | undefined,
  ): void {
    if (momentary === true) {
      if (value === true) conn.heldMomentary.add(name);
      else conn.heldMomentary.delete(name);
    }
    if (pulseMs !== undefined && value === true) {
      const old = conn.pulseTimers.get(name);
      if (old !== undefined) clearTimeout(old);
      conn.pulseTimers.set(
        name,
        setTimeout(() => {
          conn.pulseTimers.delete(name);
          this.#service.tagWrite(name, false);
        }, pulseMs),
      );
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
    this.#applyHeld(conn, msg.name, msg.value, msg.momentary, msg.pulseMs);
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
 * Chuẩn hóa topic v2: topic nền có snapshot/provider (sim/tags/files/
 * jobs/problems/comms) bỏ hậu tố selector ở P6.0.2 (tags:* / tags:<tên>
 * nhận delta đầy đủ, client tự lọc); topic phase sau (fat:<id>, run:<id>,
 * training:<id>, history:<sub>) giữ nguyên để publisher riêng phát.
 */
const BASE_TOPICS = new Set(['sim', 'tags', 'files', 'jobs', 'problems', 'comms', 'workspace']);
function canonicalTopic(topic: string): string {
  return BASE_TOPICS.has(baseTopic(topic)) ? baseTopic(topic) : topic;
}

/** Quyền cho lệnh mutating v1 (Q3); vắng mặt = chỉ đọc/subscribe. */
const V1_MESSAGE_ACTIONS: Partial<Record<ClientMessage['type'], Action>> = {
  'sim.command': 'controlSim',
  'sim.timeScale': 'controlSim',
  'tag.write': 'writeTag',
  'plc.write': 'editDefinitions',
  'plc.force': 'injectFault',
  'plc.unforce': 'injectFault',
  'plant.fault.inject': 'injectFault',
  'plant.fault.clear': 'injectFault',
  'plant.fault.preset': 'injectFault',
  'plant.manual.set': 'controlSim',
  'plant.source.set': 'controlSim',
};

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
