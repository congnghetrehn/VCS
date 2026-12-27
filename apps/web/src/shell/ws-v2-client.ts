// WS v2 client cho shell — @vcs/web (docs/specs/M6-webapp-spec.md/§3.3,
// P6.0.4). Song song client v1 legacy một bản (F2). hello {protocol:2,
// token?, actor?} → welcome {role, actor, project, sim}; topics
// sim/jobs/files/problems/workspace/comms; seq đơn điệu/topic — mất tin
// (gap) tự resync(sinceSeq), snapshot đặt lại mốc seq; lệnh {cmd,id,
// args} → promise. Token sai (AUTH-*) → dừng tự nối lại, báo lỗi rõ,
// không tự hạ vai/ẩn danh.

import {
  PROTOCOL_V2,
  encodeActorHeader,
  serverMessageV2Schema,
  type EventV2,
  type WelcomeV2,
} from '@vcs/schemas';

/** Diagnostic trên dây WS v2 (kiểu suy từ zod; xem ghi chú ở store.ts). */
export interface WireDiagnostic {
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  hint?: string | undefined;
}
import { backoffMs, type WsSocketFactory, type WsSocketLike, type WsTimer } from '../ws-client.js';

export { encodeActorHeader };

export const SHELL_TOPICS = ['sim', 'jobs', 'files', 'problems', 'workspace', 'comms'] as const;

export type WsV2Status = 'connecting' | 'connected' | 'disconnected' | 'auth-error';

export interface WsV2ClientOptions {
  topics?: readonly string[];
  token?: string | undefined;
  actor?: string | undefined;
  onWelcome: (welcome: WelcomeV2, sentToken: boolean) => void;
  onEvent: (event: EventV2) => void;
  onStatus: (status: WsV2Status) => void;
  onAuthError: (diagnostic: WireDiagnostic) => void;
  onInvalidMessage?: (reason: string) => void;
  timer?: WsTimer;
}

const DEFAULT_TIMER: WsTimer = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => {
    clearTimeout(id as ReturnType<typeof setTimeout>);
  },
};

export class WsV2CommandError extends Error {
  readonly diagnostic: WireDiagnostic;
  constructor(diagnostic: WireDiagnostic) {
    super(`${diagnostic.code}: ${diagnostic.message}`);
    this.diagnostic = diagnostic;
  }
}

export class WsV2Client {
  readonly #url: string;
  readonly #factory: WsSocketFactory;
  readonly #opts: WsV2ClientOptions;
  readonly #timer: WsTimer;
  #socket: WsSocketLike | null = null;
  #attempt = 0;
  #stopped = false;
  #authFailed = false;
  #welcomed = false;
  #timerId: unknown = null;
  #nextId = 1;
  readonly #pending = new Map<
    string | number,
    { resolve: (v: unknown) => void; reject: (e: Error) => void }
  >();
  readonly #lastSeq = new Map<string, number>();
  /** Topic đăng ký động (run console tags/plc) — nối lại thì đăng ký lại. */
  readonly #dynamicTopics = new Set<string>();

  constructor(url: string, factory: WsSocketFactory, opts: WsV2ClientOptions) {
    this.#url = url;
    this.#factory = factory;
    this.#opts = opts;
    this.#timer = opts.timer ?? DEFAULT_TIMER;
  }

  get welcomed(): boolean {
    return this.#welcomed;
  }

  /** Seq cuối đã nhận của topic (test/chẩn đoán). */
  lastSeq(topic: string): number {
    return this.#lastSeq.get(topic) ?? 0;
  }

  connect(): void {
    if (this.#stopped || this.#socket !== null) return;
    this.#opts.onStatus('connecting');
    const socket = this.#factory(this.#url);
    this.#socket = socket;
    socket.onopen = () => {
      this.#attempt = 0;
      this.#sendRaw({
        type: 'hello',
        protocol: PROTOCOL_V2,
        ...(this.#opts.token !== undefined && this.#opts.token !== ''
          ? { token: this.#opts.token }
          : {}),
        ...(this.#opts.actor !== undefined && this.#opts.actor !== ''
          ? { actor: this.#opts.actor }
          : {}),
      });
    };
    socket.onmessage = (ev) => {
      this.#handleText(typeof ev.data === 'string' ? ev.data : null);
    };
    socket.onclose = () => {
      this.#socket = null;
      this.#welcomed = false;
      for (const p of this.#pending.values()) {
        p.reject(new Error('WS v2 mất kết nối trước khi lệnh hoàn tất'));
      }
      this.#pending.clear();
      if (this.#stopped) {
        this.#opts.onStatus('disconnected');
        return;
      }
      if (this.#authFailed) {
        // Token sai: không tự nối lại/hạ vai — chờ người dùng nhập lại.
        this.#opts.onStatus('auth-error');
        return;
      }
      this.#opts.onStatus('connecting');
      const delay = backoffMs(this.#attempt);
      this.#attempt += 1;
      this.#timerId = this.#timer.setTimeout(() => {
        this.#timerId = null;
        this.connect();
      }, delay);
    };
    socket.onerror = () => {
      // onclose lo nối lại.
    };
  }

  stop(): void {
    this.#stopped = true;
    if (this.#timerId !== null) this.#timer.clearTimeout(this.#timerId);
    this.#timerId = null;
    this.#socket?.close();
    this.#socket = null;
  }

  /** Đăng ký topic động (P6.2.3 run console); chưa welcome thì chờ nối lại. */
  subscribe(topic: string): void {
    if (this.#dynamicTopics.has(topic)) return;
    this.#dynamicTopics.add(topic);
    if (this.#welcomed) this.#sendRaw({ type: 'subscribe', topic });
  }

  unsubscribe(topic: string): void {
    if (!this.#dynamicTopics.delete(topic)) return;
    if (this.#welcomed) this.#sendRaw({ type: 'unsubscribe', topic });
    this.#lastSeq.delete(topic);
  }

  /** Gửi lệnh v2; server lỗi → reject WsV2CommandError mang Diagnostic. */
  command(cmd: string, args?: unknown): Promise<unknown> {
    if (this.#socket === null || !this.#welcomed) {
      return Promise.reject(new Error('WS v2 chưa kết nối (chưa welcome)'));
    }
    const id = this.#nextId;
    this.#nextId += 1;
    return new Promise<unknown>((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      this.#sendRaw({ cmd, id, ...(args !== undefined ? { args } : {}) });
    });
  }

  #sendRaw(msg: unknown): void {
    this.#socket?.send(JSON.stringify(msg));
  }

  #handleText(text: string | null): void {
    if (text === null) {
      this.#opts.onInvalidMessage?.('WS v2: thông điệp không phải văn bản');
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      this.#opts.onInvalidMessage?.('WS v2: thông điệp không phải JSON hợp lệ');
      return;
    }
    const result = serverMessageV2Schema.safeParse(parsed);
    if (!result.success) {
      this.#opts.onInvalidMessage?.('WS v2: thông điệp không đúng schema protocol-v2');
      return;
    }
    const msg = result.data;
    if ('topic' in msg) {
      this.#handleEvent(msg);
      return;
    }
    if ('type' in msg && msg.type === 'welcome') {
      this.#welcomed = true;
      this.#authFailed = false;
      this.#opts.onStatus('connected');
      this.#opts.onWelcome(
        msg,
        this.#opts.token !== undefined && this.#opts.token !== '',
      );
      for (const topic of this.#opts.topics ?? SHELL_TOPICS) {
        this.#sendRaw({ type: 'subscribe', topic });
      }
      for (const topic of this.#dynamicTopics) {
        this.#sendRaw({ type: 'subscribe', topic });
      }
      return;
    }
    if ('type' in msg) {
      if (msg.error.code.startsWith('AUTH-')) {
        this.#authFailed = true;
        this.#opts.onAuthError(msg.error);
        this.#opts.onStatus('auth-error');
      } else {
        this.#opts.onInvalidMessage?.(`${msg.error.code}: ${msg.error.message}`);
      }
      return;
    }
    // Kết quả lệnh {id, ok, result|error}.
    if (!('id' in msg) || !('ok' in msg)) return;
    const pending = this.#pending.get(msg.id);
    if (pending === undefined) return;
    this.#pending.delete(msg.id);
    if (msg.ok) pending.resolve(msg.result);
    else pending.reject(new WsV2CommandError(msg.error));
  }

  #handleEvent(event: EventV2): void {
    const last = this.#lastSeq.get(event.topic) ?? 0;
    if (event.type === 'snapshot') {
      // Snapshot đặt lại mốc seq (kể cả khi seq nhỏ hơn do đổi dự án).
      this.#lastSeq.set(event.topic, event.seq);
      this.#opts.onEvent(event);
      return;
    }
    if (event.seq <= last) return; // trùng/cũ: bỏ, không áp hai lần.
    if (last > 0 && event.seq > last + 1) {
      // Mất tin: xin phát lại từ seq cuối; sự kiện hiện tại vẫn áp
      // (resync sẽ gửi phần thiếu, seq trùng bị lọc ở trên).
      this.#sendRaw({ type: 'resync', topic: event.topic, sinceSeq: last });
    }
    this.#lastSeq.set(event.topic, event.seq);
    this.#opts.onEvent(event);
  }
}

// --- Token storage (sessionStorage, KHÔNG localStorage) ----------------------

export const TOKEN_KEY = 'vcs.roleToken';
export const ACTOR_KEY = 'vcs.actor';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function loadToken(storage: StorageLike): { token?: string; actor?: string } {
  try {
    const token = storage.getItem(TOKEN_KEY) ?? undefined;
    const actor = storage.getItem(ACTOR_KEY) ?? undefined;
    return {
      ...(token !== undefined && token !== '' ? { token } : {}),
      ...(actor !== undefined && actor !== '' ? { actor } : {}),
    };
  } catch {
    return {};
  }
}

export function saveToken(storage: StorageLike, token: string, actor: string): void {
  storage.setItem(TOKEN_KEY, token.trim());
  if (actor.trim() === '') storage.removeItem(ACTOR_KEY);
  else storage.setItem(ACTOR_KEY, actor.trim());
}

export function clearToken(storage: StorageLike): void {
  storage.removeItem(TOKEN_KEY);
  storage.removeItem(ACTOR_KEY);
}
