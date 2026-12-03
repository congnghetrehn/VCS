// ExternalAdapterBase — khung adapter ngoài (@vcs/comms, M4 §9, P4.3).
// `step()` đồng bộ + cache + vòng nền (poll/write/connect chạy bằng timer
// wall tiêm được — như TagBroker). Adapter KHÔNG ghi TagDB trực tiếp: đọc I
// qua IoPort, ghi Q qua IoPort (source 'plc'); ghi từ SCADA đi qua TagBroker
// (P4.1) — adapter không chạm tới broker.
// Vòng đời (tier B, OQ-413): orchestrator không có hook start cho controller
// không introspectable nên vòng nền tự start ở `step()` đầu tiên; `stop()`
// gọi tường minh khi dọn dẹp (test/service teardown).

import { COM_CATALOG, diag, type Diagnostic, type TagValue } from '@vcs/schemas';
import type {
  AdapterCapabilities,
  AdapterTimeScale,
  ControllerAdapter,
  ControllerConfig,
  ControllerDiagnostics,
  IoBus,
  IoPort,
  Quality,
  StepResult,
  TagHandle,
} from '@vcs/kernel';

/** So sánh giá trị tag (NaN coi như bằng NaN — như TagBroker). */
function valuesEqual(a: TagValue, b: TagValue): boolean {
  if (a === b) return true;
  return typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b);
}

/** Giá trị mặc định khi chưa có giá trị PLC (cùng quy tắc TagDB). */
function defaultValue(type: string): TagValue {
  if (type === 'Bool') return false;
  if (type === 'String') return '';
  return 0;
}

export type AdapterState = 'STOP' | 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED';

export interface AdapterEvent {
  kind: 'connect' | 'disconnect';
  message: string;
}

export interface ExternalAdapterOptions {
  /** Chu kỳ thăm dò Q từ PLC, ms wall (mặc định 50, §6.6). */
  pollMs?: number;
  /** Chu kỳ ghi I đã đổi sang PLC, ms wall (mặc định 20, §6.6). */
  writeMs?: number;
  /** Hành vi khi mất kết nối: 'hold' giữ giá trị cuối, 'zero' về 0 (mặc định 'hold', §6.6). */
  onDisconnect?: 'hold' | 'zero';
  /** Tên tag I/Q đã có trong mapping — tag ngoài mapping → COM-W010 (§6.6). */
  mappedInputs?: ReadonlySet<string>;
  mappedOutputs?: ReadonlySet<string>;
  /** Sự kiện kết nối/ngắt — service/router log hoặc phát COM-I001. */
  onEvent?: (e: AdapterEvent) => void;
  /** Nhận diagnostic (COM-W010/W011/I001/W021) — service đưa lên WS. */
  onDiagnostic?: (d: Diagnostic) => void;
  /** Timer wall — mặc định setInterval/clearInterval toàn cục; test tiêm scheduler tay. */
  setIntervalFn?: (cb: () => void, ms: number) => unknown;
  clearIntervalFn?: (id: unknown) => void;
  /**
   * C5 (M5 §2 hàng 5): dải timeScale adapter cho phép. Vắng = khóa 1×
   * (`{ min: 1, max: 1, locked: true }`, luật M4 §9). `locked: true`
   * yêu cầu `min === max` (khai báo mâu thuẫn → RangeError).
   */
  timeScale?: AdapterTimeScale;
  /**
   * C4 (M5 §2 hàng 4, §6.8): khả năng adapter. Vắng =
   * `{ snapshot: false, deterministic: false }` (hành vi M4).
   */
  capabilities?: AdapterCapabilities;
}

/** Snapshot của adapter ngoài (M4 §9): chỉ `lastSent` — trạng thái PLC
 * ngoài KHÔNG khôi phục được (runner chặn baseline/checkpoint bằng TS-E040). */
export interface ExternalAdapterSnapshot {
  kind: 'external';
  lastSent: Record<string, TagValue>;
}

/**
 * C5 (M5 §2 hàng 5): kiểm tra dải timeScale khai báo. Vắng → khóa 1×
 * (luật M4 §9). `min` phải hữu hạn > 0, `max` hữu hạn ≥ `min`,
 * `locked: true` yêu cầu `min === max` (khai báo mâu thuẫn → RangeError).
 */
export function validateTimeScale(ts: AdapterTimeScale | undefined): AdapterTimeScale {
  if (ts === undefined) return { min: 1, max: 1, locked: true };
  if (!Number.isFinite(ts.min) || ts.min <= 0) {
    throw new RangeError(`timeScale.min phải là số hữu hạn > 0, nhận ${String(ts.min)}`);
  }
  if (!Number.isFinite(ts.max) || ts.max < ts.min) {
    throw new RangeError(
      `timeScale.max phải là số hữu hạn ≥ min (${String(ts.min)}), nhận ${String(ts.max)}`,
    );
  }
  if (ts.locked && ts.min !== ts.max) {
    throw new RangeError(
      `timeScale.locked yêu cầu min === max, nhận min=${String(ts.min)}, max=${String(ts.max)}`,
    );
  }
  return { min: ts.min, max: ts.max, locked: ts.locked };
}

export abstract class ExternalAdapterBase implements ControllerAdapter {
  readonly kind = 'external' as const;
  /**
   * C1 (M5 §6.4): subclass lockstep ghi đè thành `true` (bước async).
   * Khai báo kiểu `boolean` thay vì literal `false` để subclass override
   * được (P5.2 — `readonly asyncStep = false` suy ra literal type `false`,
   * subclass gán `true` sẽ lỗi TS2420).
   */
  readonly asyncStep: boolean = false;
  /**
   * C5 (M5 §2 hàng 5): dải timeScale khai báo — mặc định khóa 1×
   * (luật M4 §9: mọi adapter ngoài đều khóa 1× cho tới khi khai báo khác).
   */
  readonly timeScale: AdapterTimeScale;
  /**
   * C4 (M5 §2 hàng 4): khả năng adapter — mặc định không snapshot/không
   * tất định (hành vi M4: trạng thái PLC ngoài không khôi phục được).
   */
  readonly capabilities: AdapterCapabilities;
  readonly id: string;
  readonly #pollMs: number;
  readonly #writeMs: number;
  readonly #onDisconnect: 'hold' | 'zero';
  readonly #mappedInputs: ReadonlySet<string>;
  readonly #mappedOutputs: ReadonlySet<string>;
  readonly #onEvent: ((e: AdapterEvent) => void) | undefined;
  #onDiagnostic: ((d: Diagnostic) => void) | undefined;
  readonly #setIntervalFn: (cb: () => void, ms: number) => unknown;
  readonly #clearIntervalFn: (id: unknown) => void;

  #port: IoPort | undefined;
  #inBuf: TagValue[] = [];
  #outBuf: TagValue[] = [];
  /** Giá trị Q mới nhất từ PLC + đã có giá trị poll hay chưa. */
  #qCache: TagValue[] = [];
  #qFresh: boolean[] = [];
  #qQuality: Quality[] = [];
  #qQualityWritten: Quality[] = [];
  /** Kiểu Q theo index (cho giá trị mặc định khi zero). */
  #qTypes: string[] = [];
  /** Giá trị I đã xác nhận gửi sang PLC (theo index). */
  #lastSent: TagValue[] = [];
  /** Thay đổi I chưa gửi: index → giá trị lúc phát hiện. */
  readonly #dirtyValues = new Map<number, TagValue>();
  #state: AdapterState = 'STOP';
  #started = false;
  /** stop() tường minh đã gọi — step() không tự start lại sau đó. */
  #stopped = false;
  #pollTimer: unknown;
  #writeTimer: unknown;
  #connectTimer: unknown;
  #polling = false;
  #flushing = false;
  #connecting = false;
  #scanCount = 0;
  #lastScanSimMs = 0;
  /** Tag đã báo COM-W011 (giải mã lỗi) — báo một lần cho tới khi khỏi. */
  readonly #decodeWarned = new Set<string>();

  constructor(id: string, opts: ExternalAdapterOptions = {}) {
    if (opts.pollMs !== undefined && (!Number.isInteger(opts.pollMs) || opts.pollMs < 1)) {
      throw new RangeError(`ExternalAdapterBase: pollMs phải là số nguyên ≥ 1, nhận ${String(opts.pollMs)}`);
    }
    if (opts.writeMs !== undefined && (!Number.isInteger(opts.writeMs) || opts.writeMs < 1)) {
      throw new RangeError(`ExternalAdapterBase: writeMs phải là số nguyên ≥ 1, nhận ${String(opts.writeMs)}`);
    }
    this.timeScale = validateTimeScale(opts.timeScale);
    this.capabilities = opts.capabilities ?? { snapshot: false, deterministic: false };
    this.id = id;
    this.#pollMs = opts.pollMs ?? 50;
    this.#writeMs = opts.writeMs ?? 20;
    this.#onDisconnect = opts.onDisconnect ?? 'hold';
    this.#mappedInputs = opts.mappedInputs ?? new Set<string>();
    this.#mappedOutputs = opts.mappedOutputs ?? new Set<string>();
    this.#onEvent = opts.onEvent;
    this.#onDiagnostic = opts.onDiagnostic;
    this.#setIntervalFn = opts.setIntervalFn ?? ((cb, ms) => setInterval(cb, ms));
    this.#clearIntervalFn =
      opts.clearIntervalFn ??
      ((timerId) => {
        clearInterval(timerId as ReturnType<typeof setInterval>);
      });
  }

  get state(): AdapterState {
    return this.#state;
  }

  get pollMs(): number {
    return this.#pollMs;
  }

  get writeMs(): number {
    return this.#writeMs;
  }

  /** Diagnostic phát trước khi sink được nối (vd COM-W010 ở init) — giữ lại để flush khi nối sink, không mất im lặng. */
  #pendingDiags: Diagnostic[] = [];

  /**
   * Gắn kênh diagnostic sau khi dựng (service nối vào WS, CLI in ra console).
   * Adapter phát COM-W010/W011/I001/W021 qua kênh này; diagnostic phát trước
   * khi nối (vd COM-W010 ở init) được flush ngay khi nối.
   */
  setDiagnosticSink(cb: (d: Diagnostic) => void): void {
    this.#onDiagnostic = cb;
    for (const d of this.#pendingDiags.splice(0)) cb(d);
  }

  init(cfg: ControllerConfig, io: IoBus): Promise<void> {
    if (cfg.id !== this.id) {
      throw new Error(`adapter '${this.id}' nhận cfg của controller '${cfg.id}'`);
    }
    const port = io.port(cfg.id);
    this.#port = port;
    this.#inBuf = new Array<TagValue>(port.inputNames.length).fill(false);
    this.#outBuf = new Array<TagValue>(port.outputNames.length).fill(false);
    port.readOutputsInto(this.#outBuf);
    this.#qCache = [...this.#outBuf];
    this.#qFresh = new Array<boolean>(port.outputNames.length).fill(false);
    this.#qQuality = new Array<Quality>(port.outputNames.length).fill('bad');
    this.#qQualityWritten = new Array<Quality>(port.outputNames.length).fill('bad');
    // TagDB khởi tạo quality 'good' — adapter chưa poll nên phải đặt 'bad'
    // ngay (mô hình quality §9: chưa có giá trị PLC → bad).
    for (let i = 0; i < port.outputHandles.length; i += 1) {
      port.setQuality(port.outputHandles[i] as TagHandle, 'bad');
    }
    this.#qTypes = cfg.tags
      .filter((t) => t.area === 'Q')
      .map((t) => t.type);
    // Thứ tự Q trong cfg.tags khớp thứ tự handle của port (cùng catalog).
    port.readInputsInto(this.#inBuf);
    this.#lastSent = [...this.#inBuf];
    // Tag không có mapping → COM-W010 (§6.6), giữ quality 'bad'.
    for (const name of port.inputNames) {
      if (!this.#mappedInputs.has(name)) {
        this.#emitDiag('COM-W010', `tag '${name}' không có mapping — không trao đổi qua adapter '${this.id}', giữ quality 'bad'`);
      }
    }
    for (const name of port.outputNames) {
      if (!this.#mappedOutputs.has(name)) {
        this.#emitDiag('COM-W010', `tag '${name}' không có mapping — không trao đổi qua adapter '${this.id}', giữ quality 'bad'`);
      }
    }
    return Promise.resolve();
  }

  /**
   * Bước đồng bộ (§9): đọc I → ghi nhận thay đổi; ghi Q từ cache (chỉ khi
   * đổi); đặt quality Q. Vòng nền tự start ở bước đầu tiên (xem đầu file).
   * Kiểu trả StepResult (như SimComponent): adapter lockstep (P5.2) trả
   * Promise, adapter đồng bộ trả void.
   */
  step(simTimeMs: number, dtMs: number): StepResult {
    const port = this.#port;
    if (port === undefined) return;
    if (dtMs === 0) return;
    if (!this.#started && !this.#stopped) this.start();
    if (this.#state === 'STOP') return;
    port.readInputsInto(this.#inBuf);
    for (let i = 0; i < this.#inBuf.length; i += 1) {
      // Tag I chưa map không trao đổi qua adapter — không ghi nhận đổi.
      if (!this.#mappedInputs.has(port.inputNames[i] as string)) continue;
      const v = this.#inBuf[i] as TagValue;
      if (!valuesEqual(v, this.#lastSent[i] as TagValue)) {
        this.#dirtyValues.set(i, v);
      }
    }
    // Đọc lại giá trị output HIỆN TẠI từ TagDB mỗi bước rồi mới so sánh với
    // cache: giá trị trong TagDB có thể đổi sau lưng adapter (ghi trực tiếp,
    // restore, reset của thành phần khác) — so với shadow cũ sẽ tưởng "đã có"
    // và bỏ qua ghi (lỗi đã bắt bằng test reset(): OUT1 kẹt false).
    port.readOutputsInto(this.#outBuf);
    let changed = false;
    for (let i = 0; i < this.#qCache.length; i += 1) {
      if (!this.#qFresh[i]) continue;
      const v = this.#qCache[i] as TagValue;
      if (!valuesEqual(v, this.#outBuf[i] as TagValue)) {
        this.#outBuf[i] = v;
        changed = true;
      }
    }
    if (changed) port.writeOutputsFrom(this.#outBuf);
    for (let i = 0; i < this.#qQuality.length; i += 1) {
      const q = this.#qQuality[i] as Quality;
      if (q !== this.#qQualityWritten[i]) {
        port.setQuality(port.outputHandles[i] as TagHandle, q);
        this.#qQualityWritten[i] = q;
      }
    }
    this.#lastScanSimMs = simTimeMs;
    this.#scanCount += 1;
  }

  /**
   * Reset mô phỏng KHÔNG đặt lại PLC ngoài (§9): chỉ vô hiệu cache Q (đợi
   * poll mới) và hủy ghi I đang chờ (bước kế phát hiện lại thay đổi so với
   * lastSent). Cảnh báo COM-W021 do SimulationService phát (nó có kênh WS).
   */
  reset(): StepResult {
    this.#qFresh.fill(false);
    this.#qQuality.fill('bad');
    this.#dirtyValues.clear();
  }

  snapshot(): ExternalAdapterSnapshot {
    const port = this.#port;
    const lastSent: Record<string, TagValue> = {};
    if (port !== undefined) {
      for (let i = 0; i < port.inputNames.length; i += 1) {
        lastSent[port.inputNames[i] as string] = this.#lastSent[i] as TagValue;
      }
    }
    return { kind: 'external', lastSent };
  }

  restore(s: unknown): void {
    // Kiểm tra runtime (snapshot có thể là object lạ từ caller): ép kiểu hẹp
    // rồi mới đọc — `s as ExternalAdapterSnapshot` khiến TS coi kind luôn là
    // 'external' nên phép so sánh bị lint bắt là thừa.
    const snap = s as { kind?: unknown; lastSent?: unknown } | undefined;
    if (
      snap === undefined ||
      snap.kind !== 'external' ||
      typeof snap.lastSent !== 'object' ||
      snap.lastSent === null
    ) {
      throw new TypeError(`adapter '${this.id}': snapshot không phải của adapter ngoài`);
    }
    const lastSent = snap.lastSent as Record<string, TagValue>;
    const port = this.#port;
    if (port !== undefined) {
      for (let i = 0; i < port.inputNames.length; i += 1) {
        const name = port.inputNames[i] as string;
        const v = lastSent[name];
        if (v !== undefined) this.#lastSent[i] = v;
      }
    }
    this.#emitDiag(
      'COM-W021',
      `khôi phục checkpoint chỉ nạp lại lastSent của adapter '${this.id}' — trạng thái PLC ngoài không khôi phục được`,
    );
  }

  getDiagnostics(): ControllerDiagnostics {
    return {
      state: this.#state === 'CONNECTED' ? 'RUN' : this.#state === 'STOP' ? 'STOP' : 'DISCONNECTED',
      scanCount: this.#scanCount,
      lastScanSimMs: this.#lastScanSimMs,
      faults: [],
      info: { connected: this.#state === 'CONNECTED', adapterState: this.#state },
    };
  }

  /** Start vòng nền (idempotent). `step()` gọi khi cần. */
  start(): void {
    if (this.#started) return;
    this.#started = true;
    this.#stopped = false;
    if (this.#state === 'STOP') this.#state = 'CONNECTING';
    this.#pollTimer = this.#setIntervalFn(() => {
      void this.#pollTick();
    }, this.#pollMs);
    this.#writeTimer = this.#setIntervalFn(() => {
      void this.#flushTick();
    }, this.#writeMs);
    this.#connectTimer = this.#setIntervalFn(() => {
      void this.#connectTick();
    }, this.#pollMs);
    void this.#connectTick();
  }

  /** Stop vòng nền + ngắt transport (idempotent). */
  async stop(): Promise<void> {
    if (!this.#started) return;
    this.#started = false;
    this.#stopped = true;
    this.#state = 'STOP';
    if (this.#pollTimer !== undefined) this.#clearIntervalFn(this.#pollTimer);
    if (this.#writeTimer !== undefined) this.#clearIntervalFn(this.#writeTimer);
    if (this.#connectTimer !== undefined) this.#clearIntervalFn(this.#connectTimer);
    this.#pollTimer = undefined;
    this.#writeTimer = undefined;
    this.#connectTimer = undefined;
    try {
      await this.disconnectTransport();
    } catch {
      // Stop không ném (dọn dẹp) — lỗi đã báo qua onDiagnostic/onEvent.
    }
  }

  // ------------------------------------------------------------- subclass API

  /** Mở kết nối transport (một lần thử; vòng nền lặp gọi khi lỗi). */
  protected abstract connectTransport(): Promise<void>;
  /** Ngắt kết nối transport. */
  protected abstract disconnectTransport(): Promise<void>;
  /** Một vòng thăm dò Q từ PLC → cập nhật cache qua `updateQ`/`updateQBad`. */
  protected abstract pollOnce(): Promise<void>;
  /** Một vòng ghi I đã đổi sang PLC (lấy qua `takeDirtyInputs`, xác nhận qua `confirmSent`). */
  protected abstract flushOnce(): Promise<void>;

  /** Tên input theo index (cho subclass đối chiếu mapping). */
  protected inputName(i: number): string {
    return this.#port?.inputNames[i] ?? '';
  }

  /** Tên output theo index. */
  protected outputName(i: number): string {
    return this.#port?.outputNames[i] ?? '';
  }

  /** Giá trị input mới nhất (bước gần nhất) — dùng để lấp lỗ khi gom khối ghi. */
  protected inputValue(name: string): TagValue | undefined {
    const port = this.#port;
    if (port === undefined) return undefined;
    const i = port.inputNames.indexOf(name);
    if (i < 0) return undefined;
    return this.#inBuf[i];
  }

  /** Cập nhật cache Q sau poll thành công (quality 'good'). */
  protected updateQ(name: string, value: TagValue): void {
    const port = this.#port;
    if (port === undefined) return;
    const i = port.outputNames.indexOf(name);
    if (i < 0) return;
    this.#qCache[i] = value;
    this.#qFresh[i] = true;
    this.#qQuality[i] = 'good';
    this.#decodeWarned.delete(name);
  }

  /** Đánh dấu Q giải mã lỗi (giữ giá trị cũ, quality 'bad', COM-W011 một lần). */
  protected updateQBad(name: string, reason: string): void {
    const port = this.#port;
    if (port === undefined) return;
    const i = port.outputNames.indexOf(name);
    if (i < 0) return;
    this.#qQuality[i] = 'bad';
    if (!this.#decodeWarned.has(name)) {
      this.#decodeWarned.add(name);
      this.#emitDiag('COM-W011', `tag '${name}': ${reason} — giữ giá trị cũ, quality 'bad'`);
    }
  }

  /** Thay đổi I chưa gửi (tên + giá trị lúc phát hiện). Không xóa — `confirmSent` xóa. */
  protected takeDirtyInputs(): { name: string; value: TagValue }[] {
    const port = this.#port;
    if (port === undefined) return [];
    const out: { name: string; value: TagValue }[] = [];
    for (const [i, v] of this.#dirtyValues) {
      out.push({ name: port.inputNames[i] as string, value: v });
    }
    return out;
  }

  /** Xác nhận đã gửi: chỉ xóa mục mà giá trị chờ vẫn đúng (giá trị mới hơn thì giữ lại để gửi tiếp). */
  protected confirmSent(sent: readonly { name: string; value: TagValue }[]): void {
    const port = this.#port;
    if (port === undefined) return;
    for (const entry of sent) {
      const i = port.inputNames.indexOf(entry.name);
      if (i < 0) continue;
      if (this.#dirtyValues.get(i) === entry.value) {
        this.#lastSent[i] = entry.value;
        this.#dirtyValues.delete(i);
      }
    }
  }

  /** Đánh dấu mọi input ĐÃ MAP chưa gửi (dùng sau khi nối lại: ghi lại toàn bộ, §6.6). */
  protected markAllInputsDirty(): void {
    const port = this.#port;
    for (let i = 0; i < this.#inBuf.length; i += 1) {
      if (port !== undefined && !this.#mappedInputs.has(port.inputNames[i] as string)) continue;
      this.#dirtyValues.set(i, this.#inBuf[i] as TagValue);
    }
  }

  /** Đặt quality cho tag I (vd ghi sang PLC bị chặn — M4 §8.2.4). */
  protected setInputQuality(name: string, q: Quality): void {
    const port = this.#port;
    if (port === undefined) return;
    const i = port.inputNames.indexOf(name);
    if (i < 0) return;
    port.setQuality(port.inputHandles[i] as TagHandle, q);
  }

  /** Phát diagnostic cảnh báo/thông tin (subclass dùng cho lỗi mã hóa ghi...). */
  protected emitWarning(code: 'COM-W010' | 'COM-W011' | 'COM-I001' | 'COM-W021', message: string): void {
    this.#emitDiag(code, message);
  }

  /**
   * Subclass gọi khi transport lỗi (poll/flush ném hoặc socket đóng): chuyển
   * DISCONNECTED, áp onDisconnect, phát COM-I001, vòng nối lại tiếp tục.
   * Idempotent — chỉ tác động khi đang CONNECTED.
   */
  protected transportFailed(err: Error): void {
    if (this.#state !== 'CONNECTED') return;
    this.#state = 'DISCONNECTED';
    if (this.#onDisconnect === 'zero') {
      for (let i = 0; i < this.#qCache.length; i += 1) {
        this.#qCache[i] = defaultValue(this.#qTypes[i] ?? 'Bool');
        this.#qFresh[i] = true;
        this.#qQuality[i] = 'bad';
      }
    } else {
      this.#qQuality.fill('uncertain');
    }
    this.#emitDiag('COM-I001', `mất kết nối PLC (adapter '${this.id}'): ${err.message} — sẽ tự nối lại`);
    this.#onEvent?.({ kind: 'disconnect', message: `mất kết nối PLC: ${err.message}` });
  }

  // ------------------------------------------------------------------ vòng nền

  async #pollTick(): Promise<void> {
    if (this.#state !== 'CONNECTED' || this.#polling) return;
    this.#polling = true;
    try {
      await this.pollOnce();
    } catch (err) {
      this.transportFailed(err instanceof Error ? err : new Error(String(err)));
    } finally {
      this.#polling = false;
    }
  }

  async #flushTick(): Promise<void> {
    if (this.#state !== 'CONNECTED' || this.#flushing) return;
    this.#flushing = true;
    try {
      await this.flushOnce();
    } catch (err) {
      this.transportFailed(err instanceof Error ? err : new Error(String(err)));
    } finally {
      this.#flushing = false;
    }
  }

  async #connectTick(): Promise<void> {
    if (this.#state === 'CONNECTED' || this.#state === 'STOP' || this.#connecting) return;
    this.#connecting = true;
    try {
      await this.connectTransport();
      // stop() có thể đã gọi trong lúc nối — không hồi sinh adapter đã dừng.
      if (!this.#started) return;
      this.#state = 'CONNECTED';
      this.markAllInputsDirty();
      this.#emitDiag('COM-I001', `đã kết nối PLC (adapter '${this.id}') — ghi lại toàn bộ input`);
      this.#onEvent?.({ kind: 'connect', message: 'đã kết nối PLC' });
    } catch {
      // Ở lại DISCONNECTED/CONNECTING — tick sau thử lại (nối lại bền bỉ, OQ-413).
    } finally {
      this.#connecting = false;
    }
  }

  /**
   * Phát một Diagnostic bất kỳ qua sink (hoặc giữ vào hàng chờ nếu chưa có
   * sink — flush ở `setDiagnosticSink`). Subclass dùng cho mã ngoài họ COM-*
   * (vd PSA-* của PlcsimAdapter, M5 §6.8); mã COM-* vẫn đi qua `#emitDiag`.
   */
  protected emitDiagnostic(d: Diagnostic): void {
    if (this.#onDiagnostic !== undefined) {
      this.#onDiagnostic(d);
    } else {
      this.#pendingDiags.push(d);
    }
  }

  #emitDiag(code: 'COM-W010' | 'COM-W011' | 'COM-I001' | 'COM-W021', message: string): void {
    const info = COM_CATALOG.get(code);
    this.emitDiagnostic(
      diag(code, info?.severity ?? 'warning', message, undefined, info?.hint),
    );
  }
}
