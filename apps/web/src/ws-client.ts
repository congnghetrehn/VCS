// WS client cho các view miền (tags/plc/plant/hmi/test/comms) — @vcs/web
// (M6 §3.3; P6.1.1 xóa WS v1). Trên dây chỉ còn giao thức v2: hello
// {protocol:2, token?, actor?}, subscribe topic, lệnh {cmd,id,args}.
// Class này dịch phong bì v2 thành message nội bộ của view (ViewMessage)
// và lệnh nội bộ (ViewCommand) thành lệnh v2, để component/store không
// phải biết phong bì. Tự nối lại với backoff (OQ-059); constructor tiêm
// factory WebSocket + timer để test được trong node (OQ-068).

import {
  PROTOCOL_V2,
  serverMessageV2Schema,
  topicPayloadSchema,
  type FaultRequest,
  type FaultTiming,
  type SimState,
  type SourceSpec,
  type TagValue,
  type TopicPayload,
} from '@vcs/schemas';

export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected';

/** Socket tối thiểu mà WsClient cần — WebSocket native thỏa mãn. */
export interface WsSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

/** readyState của WebSocket khi mở (tránh phụ thuộc kiểu DOM ở file này). */
export const WS_OPEN = 1;

export type WsSocketFactory = (url: string) => WsSocketLike;

export interface WsTimer {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
}

/** Message nội bộ của view miền (payload topic v2 + welcome). */
export type ViewMessage =
  | {
      type: 'welcome';
      protocol: 2;
      projectId?: string;
      role: string;
      actor: string;
      project: { name: string; language: 'vi' | 'en'; stepMs: number };
      sim: SimState;
    }
  | TopicPayload;

/** Lệnh nội bộ của view miền; WsClient dịch sang lệnh WS v2. */
export type ViewCommand =
  | { type: 'sim.command'; cmd: 'run' | 'pause' | 'step' | 'reset'; steps?: number }
  | { type: 'sim.timeScale'; value: number | 'max' }
  | { type: 'tags.subscribe'; names: string[] | '*' }
  | { type: 'tags.unsubscribe' }
  | { type: 'tag.write'; name: string; value: TagValue; momentary?: boolean; pulseMs?: number; screenId?: string }
  | { type: 'plc.watch'; refs: string[] }
  | { type: 'plc.unwatch' }
  | { type: 'plc.write'; ref: string; value: TagValue }
  | { type: 'plc.force'; ref: string; value: TagValue }
  | { type: 'plc.unforce'; ref: string }
  | { type: 'plant.fault.inject'; request: FaultRequest }
  | { type: 'plant.fault.clear'; id: string }
  | { type: 'plant.fault.preset'; equipment: string; preset: string; when?: FaultTiming }
  | { type: 'plant.manual.set'; equipment: string; value: number | boolean; name?: string }
  | { type: 'plant.source.set'; equipment: string; source: SourceSpec; name?: string };

export interface WsClientOptions {
  onMessage: (msg: ViewMessage) => void;
  onConnectionChange: (status: ConnectionStatus) => void;
  /** Message từ server sai JSON/schema → bỏ + báo (không crash, không im lặng). */
  onInvalidMessage?: (reason: string) => void;
  /** Token/actor vai trò (đọc lại mỗi lần nối; sessionStorage của shell). */
  auth?: () => { token?: string; actor?: string };
  /** Ghi đè timer (test); mặc định global setTimeout/clearTimeout. */
  timer?: WsTimer;
}

/** Backoff nối lại (OQ-059): 0.5, 1, 2, 4, 5, 5… s. */
export function backoffMs(attempt: number): number {
  return Math.min(500 * 2 ** attempt, 5000);
}

const DEFAULT_TIMER: WsTimer = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => {
    clearTimeout(id as ReturnType<typeof setTimeout>);
  },
};

/** Topic view miền cần: sim/problems/comms/jobs (tags/plc theo lệnh riêng). */
const VIEW_TOPICS = ['sim', 'problems', 'comms', 'jobs'] as const;

export class WsClient {
  readonly #url: string;
  readonly #factory: WsSocketFactory;
  readonly #opts: WsClientOptions;
  readonly #timer: WsTimer;
  #socket: WsSocketLike | null = null;
  #attempt = 0;
  #stopped = false;
  #timerId: unknown = null;
  #status: ConnectionStatus = 'disconnected';
  #nextId = 1;

  constructor(url: string, factory: WsSocketFactory, opts: WsClientOptions) {
    this.#url = url;
    this.#factory = factory;
    this.#opts = opts;
    this.#timer = opts.timer ?? DEFAULT_TIMER;
  }

  get status(): ConnectionStatus {
    return this.#status;
  }

  /** Mở kết nối (lần đầu hoặc nối lại sau khi stop() thì không tự nối). */
  connect(): void {
    if (this.#stopped || this.#socket !== null) return;
    this.#setStatus('connecting');
    const socket = this.#factory(this.#url);
    this.#socket = socket;
    socket.onopen = () => {
      this.#attempt = 0;
      this.#setStatus('connected');
      const auth = this.#opts.auth?.() ?? {};
      this.#sendRaw({
        type: 'hello',
        protocol: PROTOCOL_V2,
        ...(auth.token !== undefined && auth.token !== '' ? { token: auth.token } : {}),
        ...(auth.actor !== undefined && auth.actor !== '' ? { actor: auth.actor } : {}),
      });
    };
    socket.onmessage = (ev) => {
      this.#handleText(typeof ev.data === 'string' ? ev.data : null);
    };
    socket.onclose = () => {
      this.#socket = null;
        if (this.#stopped) {
        this.#setStatus('disconnected');
        return;
      }
      this.#setStatus('connecting');
      const delay = backoffMs(this.#attempt);
      this.#attempt += 1;
      this.#timerId = this.#timer.setTimeout(() => {
        this.#timerId = null;
        this.connect();
      }, delay);
    };
    socket.onerror = () => {
      // Lỗi transport: onclose sẽ lo nối lại; không làm gì thêm ở đây.
    };
  }

  /** Dừng hẳn: đóng socket, hủy timer nối lại, không nối nữa. */
  stop(): void {
    this.#stopped = true;
    if (this.#timerId !== null) {
      this.#timer.clearTimeout(this.#timerId);
      this.#timerId = null;
    }
    if (this.#socket !== null) {
      const socket = this.#socket;
      this.#socket = null;
      socket.onclose = null;
      socket.close();
    }
    this.#setStatus('disconnected');
  }

  #sendRaw(payload: unknown): boolean {
    if (this.#socket === null || this.#socket.readyState !== WS_OPEN) return false;
    this.#socket.send(JSON.stringify(payload));
    return true;
  }

  /**
   * Gửi lệnh nội bộ dưới dạng lệnh WS v2; trả false khi lệnh không hợp lệ
   * tại chỗ (vd plc.watch refs rỗng) hoặc socket chưa mở (OQ-059: write
   * lúc mất kết nối thì bỏ, không xếp hàng).
   */
  send(msg: ViewCommand): boolean {
    if (msg.type === 'plc.watch' && (msg.refs.length === 0 || msg.refs.length > 200)) {
      return false;
    }
    if (msg.type === 'tag.write' && msg.pulseMs !== undefined) {
      if (!Number.isInteger(msg.pulseMs) || msg.pulseMs < 1 || msg.pulseMs > 60_000) return false;
    }
    if (msg.type === 'sim.command' && msg.steps !== undefined) {
      if (!Number.isInteger(msg.steps) || msg.steps < 1 || msg.steps > 10_000) return false;
    }
    if (msg.type === 'plant.manual.set' && typeof msg.value !== 'number' && typeof msg.value !== 'boolean') {
      return false;
    }
    if (msg.type === 'plant.fault.clear' && msg.id === '') return false;
    if (msg.type === 'plant.fault.inject') {
      const target = (msg.request as { target?: unknown }).target;
      if (typeof target !== 'object' || target === null) return false;
    }
    if (this.#socket === null || this.#socket.readyState !== WS_OPEN) return false;
    const { type, ...rest } = msg;
    const args =
      type === 'sim.command'
        ? { action: msg.cmd, ...(msg.steps !== undefined ? { steps: msg.steps } : {}) }
        : rest;
    const id = this.#nextId;
    this.#nextId += 1;
    return this.#sendRaw({ cmd: type, id, args });
  }

  command(cmd: 'run' | 'pause' | 'step' | 'reset', steps?: number): boolean {
    if (steps === undefined) return this.send({ type: 'sim.command', cmd });
    return this.send({ type: 'sim.command', cmd, steps });
  }

  timeScale(value: number | 'max'): boolean {
    return this.send({ type: 'sim.timeScale', value });
  }

  /**
   * P4.8 (§11.6): đổi danh sách subscribe tag — runtime HMI gửi refs của
   * màn hình đang mở; rời màn hình gửi lại '*'. Nối lại: WsClient tự gửi
   * lại '*' sau welcome, runtime gửi lại refs khi thấy connected.
   */
  subscribeTags(names: string[] | '*'): boolean {
    return this.send({ type: 'tags.subscribe', names });
  }

  /** P4.8 (§11.6): ghi tag; momentary/pulseMs — server nhả khi đóng/hết xung. */
  writeTag(name: string, value: TagValue, opts?: { momentary?: boolean; pulseMs?: number; screenId?: string }): boolean {
    return this.send({
      type: 'tag.write',
      name,
      value,
      ...(opts?.momentary !== undefined ? { momentary: opts.momentary } : {}),
      ...(opts?.pulseMs !== undefined ? { pulseMs: opts.pulseMs } : {}),
      ...(opts?.screenId !== undefined ? { screenId: opts.screenId } : {}),
    });
  }

  /** P1.7 — PLC Watch (OQ-206/216). */
  plcWatch(refs: string[]): boolean {
    return this.send({ type: 'plc.watch', refs });
  }

  plcUnwatch(): boolean {
    return this.send({ type: 'plc.unwatch' });
  }

  plcWrite(ref: string, value: TagValue): boolean {
    return this.send({ type: 'plc.write', ref, value });
  }

  plcForce(ref: string, value: TagValue): boolean {
    return this.send({ type: 'plc.force', ref, value });
  }

  plcUnforce(ref: string): boolean {
    return this.send({ type: 'plc.unforce', ref });
  }

  /** P2.4 (OQ-318) — chèn lỗi plant (validate faultRequestSchema ở server). */
  plantFaultInject(request: FaultRequest): boolean {
    return this.send({ type: 'plant.fault.inject', request });
  }

  /** P2.4 (OQ-318) — clear tay lỗi plant (id record). */
  plantFaultClear(id: string): boolean {
    return this.send({ type: 'plant.fault.clear', id });
  }

  /** P2.4 (OQ-318, tier B) — áp preset lỗi của model (vd noRunFeedback). */
  plantFaultPreset(equipment: string, preset: string, when?: FaultTiming): boolean {
    if (when === undefined) {
      return this.send({ type: 'plant.fault.preset', equipment, preset });
    }
    return this.send({ type: 'plant.fault.preset', equipment, preset, when });
  }

  /** P2.8 (OQ-388) — đặt giá trị manual cho source chính của thiết bị. */
  plantManualSet(equipment: string, value: number | boolean): boolean {
    return this.send({ type: 'plant.manual.set', equipment, value });
  }

  /** P2.8 (OQ-388) — đổi spec source chính của thiết bị (const/ramp/...). */
  plantSourceSet(equipment: string, source: SourceSpec): boolean {
    return this.send({ type: 'plant.source.set', equipment, source });
  }

  #handleText(text: string | null): void {
    if (text === null) {
      this.#opts.onInvalidMessage?.('WS: message không phải text');
      return;
    }
    let json: unknown;
    try {
      json = JSON.parse(text) as unknown;
    } catch {
      this.#opts.onInvalidMessage?.('WS: message không phải JSON');
      return;
    }
    const parsed = serverMessageV2Schema.safeParse(json);
    if (!parsed.success) {
      this.#opts.onInvalidMessage?.('WS: message sai schema v2 — đã bỏ qua');
      return;
    }
    const msg = parsed.data;
    if (!('topic' in msg) && 'type' in msg && msg.type === 'welcome') {
      // Sau welcome mới subscribe topic + tags '*' (server từ chối lệnh
      // trước hello bằng WS-E003).
      for (const topic of VIEW_TOPICS) this.#sendRaw({ type: 'subscribe', topic });
      this.send({ type: 'tags.subscribe', names: '*' });
      this.#opts.onMessage({
        type: 'welcome',
        protocol: 2,
        ...(msg.projectId !== undefined ? { projectId: msg.projectId } : {}),
        role: msg.role,
        actor: msg.actor,
        project: msg.project,
        sim: msg.sim,
      });
      return;
    }
    if (!('topic' in msg) && 'type' in msg) {
      this.#opts.onMessage({
        type: 'error',
        code: msg.error.code,
        message: msg.error.message,
      });
      return;
    }
    if ('ok' in msg) {
      if (!msg.ok) {
        this.#opts.onMessage({
          type: 'error',
          code: msg.error.code,
          message: msg.error.message,
        });
      }
      return;
    }
    // Sự kiện topic {topic,type,seq,data} → payload nội bộ của view.
    const payload = topicPayloadFromEvent(msg.topic, msg.type, msg.data);
    if (payload === undefined) return;
    const checked = topicPayloadSchema.safeParse(payload);
    if (!checked.success) {
      this.#opts.onInvalidMessage?.(`WS: payload topic '${msg.topic}' sai schema — đã bỏ qua`);
      return;
    }
    this.#opts.onMessage(checked.data);
  }

  #setStatus(status: ConnectionStatus): void {
    if (this.#status === status) return;
    this.#status = status;
    this.#opts.onConnectionChange(status);
  }
}

function asRecord(data: unknown): Record<string, unknown> | null {
  return typeof data === 'object' && data !== null && !Array.isArray(data)
    ? (data as Record<string, unknown>)
    : null;
}

/** Gỡ phong bì topic v2 thành payload nội bộ; topic lạ → undefined (bỏ). */
export function topicPayloadFromEvent(
  topic: string,
  type: string,
  data: unknown,
): TopicPayload | undefined {
  const rec = asRecord(data);
  if (rec === null) return undefined;
  switch (topic) {
    case 'sim':
      return { type: 'sim.state', ...rec } as TopicPayload;
    case 'problems':
      return { type: 'diagnostics', items: rec['items'] } as TopicPayload;
    case 'comms':
      if (type === 'comms.log') return { type: 'comms.log', entries: rec['entries'] } as TopicPayload;
      return { type: 'comms.status', gateways: rec['gateways'] } as TopicPayload;
    case 'jobs':
      if (type !== 'test.progress') return undefined;
      return { type: 'test.progress', ...rec } as TopicPayload;
    case 'tags':
      if (type === 'tags.snapshot' || type === 'tags.delta') {
        return { type, ...rec } as TopicPayload;
      }
      // Snapshot topic tags (chỉ số toàn cục) không dùng ở view miền —
      // view dùng lệnh tags.subscribe (chỉ số cục bộ).
      return undefined;
    case 'plc':
      if (type === 'plc.values') return { type, ...rec } as TopicPayload;
      return undefined;
    default:
      return undefined;
  }
}
