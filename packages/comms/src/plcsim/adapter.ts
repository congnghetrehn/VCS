// PlcsimAdapter — adapter `external:plcsim-advanced` (M5 §6, P5.2).
// Nói VBP/1 với Bridge Agent qua BridgeClient; ảnh I/O theo vùng byte
// (mã hóa BE cùng bảng M1); 3 chế độ đồng bộ (realtime/scaled/lockstep
// SingleStep_CT); introspection cache M/DB + watch set; lifecycle
// (adopt/create, powerOn, tags.update, xác minh ánh xạ, PSA-W010); drift
// (PSA-W030/PSA-W031); mất kết nối/nối lại; getDiagnostics() (§6.6).
// KHÔNG dùng mã VER-* (OQ-424/D-013, P5.1b).
//
// Lưu ý giao thức: adapter nói codec VBP/1 đã implement
// (packages/comms/src/plcsim/vbp.ts, ADR 0011), KHÔNG dạng nhị phân/JSON
// của Phụ lục A (mâu thuẫn đã ghi docs/open-questions.md/OQ-427).
// Lockstep mỗi scan = 3 frame: io.exchange (ghi input) → step (cycles) →
// io.exchange (đọc output); agent thật trả output trong 1 frame step nên
// P5.3/P5.4 có thể gộp, fake không trả output trong step response.
import { z } from 'zod';
import { PSA_CATALOG, diag, type DataType, type Diagnostic, type TagDef, type TagValue } from '@vcs/schemas';
import type {
  AdapterCapabilities,
  AdapterTimeScale,
  ControllerConfig,
  ControllerDiagnostics,
  ControllerIntrospection,
  IoBus,
  IoPort,
  StepResult,
  TagHandle,
} from '@vcs/kernel';
import { ExternalAdapterBase, type ExternalAdapterOptions } from '../external/adapter.js';
import { IntrospectionCache } from '../external/introspection-cache.js';
import type { BridgeEvent, BridgeInstanceInfo, BridgeManagerInfo, BridgeTagInfo } from './bridge-client.js';
import {
  computeImageDiff,
  decodeTagFromImage,
  encodeTagToImage,
  imageAddressFits,
  parseImageAddress,
  type ImageAddress,
} from './io-image.js';
import { VBP_SYM_TYPE, type VbpSymTypeTag, type VbpSymValue } from './vbp.js';

/** Cấu hình adapter (M5 §6.1; mặc định theo ví dụ spec + §18). */
export const plcsimAdapterConfigSchema = z.object({
  sync: z.enum(['realtime', 'scaled', 'lockstep']).default('realtime'),
  lockstep: z
    .object({
      operatingMode: z.literal('singleStepCT').default('singleStepCT'),
      cyclesPerStep: z.union([z.literal('auto'), z.number().int().min(1).max(1000)]).default('auto'),
    })
    .default({ operatingMode: 'singleStepCT', cyclesPerStep: 'auto' }),
  scaled: z.object({ maxFactor: z.number().min(1).max(100).default(20) }).default({ maxFactor: 20 }),
  io: z
    .object({
      inputBytes: z.number().int().min(1).max(65536).default(1024),
      outputBytes: z.number().int().min(1).max(65536).default(1024),
      transfer: z.enum(['area', 'tags']).default('area'),
    })
    .default({ inputBytes: 1024, outputBytes: 1024, transfer: 'area' }),
  symbolic: z
    .object({ enabled: z.boolean().default(true), watchMax: z.number().int().min(1).max(10000).default(2000) })
    .default({ enabled: true, watchMax: 2000 }),
  instance: z
    .object({
      name: z.string().min(1).default('PLC1'),
      mode: z.enum(['adopt', 'create']).default('adopt'),
      cpuType: z.string().optional(),
      ip: z.string().optional(),
      powerOn: z.boolean().default(true),
      run: z.boolean().default(true),
    })
    .default({ name: 'PLC1', mode: 'adopt', powerOn: true, run: true }),
  onDisconnect: z.enum(['hold', 'zero']).default('hold'),
  timeouts: z
    .object({
      connectMs: z.number().int().min(100).max(60000).default(5000),
      commandMs: z.number().int().min(100).max(60000).default(5000),
      stepMs: z.number().int().min(100).max(60000).default(2000),
    })
    .default({ connectMs: 5000, commandMs: 5000, stepMs: 2000 }),
  tokenEnv: z.string().min(1).optional(),
  pollMs: z.number().int().min(1).max(10000).default(50),
  writeMs: z.number().int().min(1).max(10000).default(20),
});

export type PlcsimAdapterConfig = z.output<typeof plcsimAdapterConfigSchema>;
export type PlcsimSyncMode = PlcsimAdapterConfig['sync'];

/**
 * Giao diện client VBP/1 mà adapter cần — BridgeClient thỏa mãn theo cấu
 * trúc; test tiêm stub. `setOnEvent` để extension nối event agent về adapter
 * sau khi dựng (client cần adapter, adapter cần client — nối vòng sau).
 */
export interface PlcsimBridgeClient {
  readonly connected: boolean;
  connect(): Promise<void>;
  close(): void;
  setOnEvent(cb: ((event: BridgeEvent) => void) | undefined): void;
  managerInfo(): Promise<BridgeManagerInfo>;
  instanceList(): Promise<BridgeInstanceInfo[]>;
  instanceCreate(id: string, scanPeriodMs?: number): Promise<string>;
  instanceAdopt(id: string): Promise<string>;
  instanceState(id: string): Promise<BridgeInstanceInfo>;
  instancePowerOn(id: string): Promise<void>;
  instancePowerOff(id: string): Promise<void>;
  instanceRun(id: string): Promise<void>;
  instanceStop(id: string): Promise<void>;
  instanceReset(id: string): Promise<void>;
  tagsList(instanceId: string): Promise<BridgeTagInfo[]>;
  tagsUpdate(instanceId: string): Promise<void>;
  tagsRead(instanceId: string, names: readonly string[]): Promise<Map<string, TagValue>>;
  tagsWrite(instanceId: string, values: Readonly<Record<string, TagValue>>): Promise<void>;
  ioLayout(instanceId: string): Promise<{ inputBytes: number; outputBytes: number }>;
  timeSetMode(mode: string): Promise<void>;
  timeSetScale(factor: number): Promise<void>;
  timeSetMinCycle(ns: number | bigint): Promise<void>;
  timeGetSystemTime(): Promise<bigint>;
  exchangeIo(
    instanceId: string,
    input: Uint8Array,
    timeoutMs?: number,
  ): Promise<{ input: Buffer; output: Buffer }>;
  step(
    instanceId: string,
    cycles: number,
    writes: readonly VbpSymValue[],
    timeoutMs?: number,
  ): Promise<{ virtualTimeNs: bigint; reads: VbpSymValue[] }>;
}

export interface PlcsimAdapterOptions extends ExternalAdapterOptions {
  /** Client VBP/1 (extension tạo BridgeClient thật; test tiêm stub). */
  client: PlcsimBridgeClient;
  /** Cấu hình đã parse (zod). */
  config: PlcsimAdapterConfig;
  /** Endpoint hiển thị (vd tcp://127.0.0.1:4850) — cho diagnostic. */
  endpoint?: string;
  /** Mọi tag của controller này (để tính mapped set + bản đồ địa chỉ lúc dựng). */
  tags: readonly TagDef[];
}

export type PsaCode = 'PSA-E003' | 'PSA-W010' | 'PSA-W030' | 'PSA-W031' | 'PSA-I010';

/** Ngưỡng drift chế độ scaled (M5 §6.4b, mặc định). */
export const PSA_SCALED_DRIFT_THRESHOLD_MS = 200;

/**
 * `cyclesPerStep: auto` (docs/open-questions.md/OQ-429, tier B — thay mặc định
 * B3 của plan): liên hệ 1 lần mỗi plcScanMs thời gian sim, 1 cycle/lần liên
 * hệ. Công thức plan `round(plcScanMs/stepMs)` làm số cycle/bước là ngược
 * (cho virtualTime chạy nhanh hơn sim `plcScanMs/stepMs` lần); cách này cho
 * virtualTime bám sim 1:1 đúng §6.4(c) ở mọi tỉ lệ stepMs/plcScanMs (nhiều
 * lần liên hệ/bước khi stepMs > plcScanMs). Số = số cycle mỗi bước sim.
 */
export function resolveCyclesPerStep(
  cyclesPerStep: 'auto' | number,
  stepMs: number,
  plcScanMs: number,
): { cyclesPerContact: number; contactEveryMs: number } {
  if (cyclesPerStep === 'auto') return { cyclesPerContact: 1, contactEveryMs: plcScanMs };
  return { cyclesPerContact: cyclesPerStep, contactEveryMs: stepMs };
}

/**
 * Phát hiện chu kỳ vượt quá chu kỳ ghi đè (M5 §6.4c): virtualTime tăng nhiều
 * hơn `cycles × plcScanMs` trong một lần liên hệ → chương trình nặng hơn
 * chu kỳ ghi đè (PSA-W031). Adapter không tự bù.
 */
export function detectCycleOverrun(
  deltaVirtualNs: bigint,
  cycles: number,
  plcScanMs: number,
): boolean {
  return deltaVirtualNs > BigInt(cycles * plcScanMs) * 1_000_000n;
}

/** typeTag sym nhị phân cho một giá trị (theo kiểu tag đã khai, không thì theo giá trị). */
export function symTypeTagForValue(type: string | undefined, value: TagValue): VbpSymTypeTag {
  switch (type) {
    case 'Bool':
      return VBP_SYM_TYPE.BOOL;
    case 'Int':
    case 'Word':
    case 'DWord':
    case 'SInt':
    case 'USInt':
    case 'UInt':
    case 'UDInt':
    case 'DInt':
    case 'Time':
      return VBP_SYM_TYPE.INT;
    case 'Real':
    case 'LReal':
      return VBP_SYM_TYPE.REAL;
    case 'String':
      return VBP_SYM_TYPE.STRING;
    default:
      if (typeof value === 'boolean') return VBP_SYM_TYPE.BOOL;
      if (typeof value === 'string') return VBP_SYM_TYPE.STRING;
      return Number.isInteger(value) ? VBP_SYM_TYPE.INT : VBP_SYM_TYPE.REAL;
  }
}

interface ImageTagEntry {
  name: string;
  type: DataType;
  addr: ImageAddress;
}

/** Adapter PLCSIM Advanced qua Bridge Agent (VBP/1). */
export class PlcsimAdapter extends ExternalAdapterBase implements ControllerIntrospection {
  override readonly asyncStep: boolean;
  readonly #client: PlcsimBridgeClient;
  readonly #cfg: PlcsimAdapterConfig;
  readonly #endpoint: string | undefined;
  readonly #cache: IntrospectionCache;
  readonly #inTags: ImageTagEntry[] = [];
  readonly #outTags: ImageTagEntry[] = [];
  readonly #mTags: { name: string; type: DataType }[] = [];
  readonly #tagTypes = new Map<string, string>();
  #port: IoPort | undefined;
  #inBuf: TagValue[] = [];
  #outBuf: TagValue[] = [];
  #inputImage: Uint8Array;
  #lastSentImage: Uint8Array;
  #outputImage: Uint8Array;
  #plcScanMs = 10;
  #stepMs = 10;
  #instanceId: string;
  #connected = false;
  #wasConnected = false;
  #instanceRunning = false;
  #connecting = false;
  #plcsimVersion = 'unknown';
  #apiVersion = 'vbp/1';
  #operatingMode = 'default';
  #scaleFactor = 1;
  #virtualTimeMs = 0;
  #prevVirtualTimeNs = 0n;
  #driftMs = 0;
  #cycleCount = 0;
  #lastScanSimMs = 0;
  #accumMs = 0;
  #rttCount = 0;
  #rttMsAvg = 0;
  #rttMsMax = 0;
  #missingTags: string[] = [];
  #pendingLifecycle: 'run' | 'stop' | undefined;
  /** CPU có được muốn chạy không — stop() đặt false, start() đặt true; (re)connect chỉ run khi true. */
  #wantRun: boolean;
  #lastStateCheckWallMs = 0;
  #lastInstanceState: 'created' | 'running' | 'stopped' = 'created';
  #overDrift = false;
  readonly #faults = new Map<string, { message: string; count: number }>();

  constructor(id: string, opts: PlcsimAdapterOptions) {
    const cfg = opts.config;
    const sync = cfg.sync;
    const timeScale: AdapterTimeScale =
      sync === 'realtime'
        ? { min: 1, max: 1, locked: true }
        : { min: 0.1, max: cfg.scaled.maxFactor, locked: false };
    const capabilities: AdapterCapabilities =
      sync === 'lockstep'
        ? { snapshot: false, deterministic: true }
        : { snapshot: false, deterministic: false };
    const mappedInputs = new Set<string>();
    const mappedOutputs = new Set<string>();
    for (const t of opts.tags) {
      if (t.area === 'I') mappedInputs.add(t.name);
      else if (t.area === 'Q') mappedOutputs.add(t.name);
    }
    super(id, {
      ...opts,
      timeScale,
      capabilities,
      mappedInputs,
      mappedOutputs,
      pollMs: cfg.pollMs,
      writeMs: cfg.writeMs,
      onDisconnect: cfg.onDisconnect,
    });
    this.asyncStep = sync === 'lockstep';
    this.#client = opts.client;
    this.#cfg = cfg;
    this.#endpoint = opts.endpoint;
    this.#cache = new IntrospectionCache({ watchMax: cfg.symbolic.watchMax });
    this.#instanceId = cfg.instance.name;
    this.#wantRun = cfg.instance.run;
    this.#inputImage = new Uint8Array(cfg.io.inputBytes);
    this.#lastSentImage = new Uint8Array(cfg.io.inputBytes);
    this.#outputImage = new Uint8Array(cfg.io.outputBytes);
    // Bản đồ địa chỉ I/Q + kiểm tra vừa ảnh (PSA-E003 — fail-loud lúc dựng).
    for (const t of opts.tags) {
      this.#tagTypes.set(t.name, t.type);
      if (t.area === 'I' || t.area === 'Q') {
        let addr: ImageAddress;
        try {
          addr = parseImageAddress(t.address);
        } catch (err) {
          throw new Error(
            `PSA-E003: tag '${t.name}' của adapter '${id}' có địa chỉ '${t.address}' không parse được: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
        const image = t.area === 'I' ? this.#inputImage : this.#outputImage;
        if (!imageAddressFits(image, addr, t.type)) {
          throw new Error(
            `PSA-E003: tag '${t.name}' (${t.address}, kiểu ${t.type}) vượt khỏi ảnh ${t.area === 'I' ? 'input' : 'output'} ${String(image.length)} byte của adapter '${id}' — tăng io.${t.area === 'I' ? 'inputBytes' : 'outputBytes'} hoặc sửa địa chỉ tag`,
          );
        }
        const entry: ImageTagEntry = { name: t.name, type: t.type, addr };
        if (t.area === 'I') this.#inTags.push(entry);
        else this.#outTags.push(entry);
      } else {
        this.#mTags.push({ name: t.name, type: t.type });
      }
    }
  }

  // ------------------------------------------------------------ vòng đời base

  override async init(cfg: ControllerConfig, io: IoBus): Promise<void> {
    await super.init(cfg, io);
    this.#port = io.port(cfg.id);
    this.#plcScanMs = cfg.scanPeriodMs;
    this.#stepMs = cfg.stepMs;
    this.#inBuf = new Array<TagValue>(this.#port.inputNames.length).fill(false);
    this.#outBuf = new Array<TagValue>(this.#port.outputNames.length).fill(false);
    // cfg.tags phải khớp bản đồ đã dựng lúc constructor (cùng catalog).
    for (const t of cfg.tags) {
      if (!this.#tagTypes.has(t.name)) {
        throw new Error(
          `COM-E001: tag '${t.name}' trong cfg của adapter '${this.id}' không có trong bản đồ lúc dựng`,
        );
      }
    }
    if (this.#cfg.symbolic.enabled) {
      this.#cache.watch(this.#mTags.map((t) => t.name));
    }
  }

  /**
   * Bước (M5 §6.4): lockstep → trao đổi bất đồng bộ; realtime/scaled → bước
   * đồng bộ của khung (vòng nền poll/flush làm I/O).
   */
  override step(simTimeMs: number, dtMs: number): StepResult {
    if (this.asyncStep) {
      return this.#lockstepStep(simTimeMs, dtMs);
    }
    this.#lastScanSimMs = simTimeMs;
    void super.step(simTimeMs, dtMs);
    return undefined;
  }

  /** Reset (M5 §6.8): instance.reset qua agent + xóa cache/bộ đếm (async). */
  override async reset(): Promise<void> {
    await super.reset();
    this.#cache.clear();
    if (this.#cfg.symbolic.enabled) {
      this.#cache.watch(this.#mTags.map((t) => t.name));
    }
    this.#accumMs = 0;
    this.#overDrift = false;
    this.#wantRun = true;
    if (!this.#connected) return;
    try {
      await this.#timed(() => this.#client.instanceReset(this.#instanceId));
      this.#instanceRunning = true;
      this.#prevVirtualTimeNs = 0n;
      this.#virtualTimeMs = 0;
      this.#cycleCount = 0;
      await this.#refreshTags();
      this.#lastSentImage = new Uint8Array(this.#inputImage.length);
    } catch (err) {
      this.#recordFault('BRG-E001', `reset instance '${this.#instanceId}' lỗi: ${err instanceof Error ? err.message : String(err)}`);
      this.#connected = false;
      this.#instanceRunning = false;
    }
  }

  override getDiagnostics(): ControllerDiagnostics {
    const state: ControllerDiagnostics['state'] = this.#connected
      ? this.#instanceRunning
        ? 'RUN'
        : 'STOP'
      : this.#wasConnected
        ? 'DISCONNECTED'
        : 'STOP';
    return {
      state,
      scanCount: this.#cycleCount,
      lastScanSimMs: this.#lastScanSimMs,
      faults: [...this.#faults.entries()].map(([code, f]) => ({
        code,
        message: f.message,
        count: f.count,
      })),
      info: {
        connected: this.#connected,
        adapterState: state,
        endpoint: this.#endpoint ?? '',
        sync: this.#cfg.sync,
        operatingMode: this.#operatingMode,
        scaleFactor: this.#scaleFactor,
        plcsimVersion: this.#plcsimVersion,
        apiVersion: this.#apiVersion,
        virtualTimeMs: this.#virtualTimeMs,
        driftMs: this.#driftMs,
        cycleCount: this.#cycleCount,
        rttMsAvg: this.#rttCount === 0 ? 0 : Math.round(this.#rttMsAvg * 100) / 100,
        rttMsMax: this.#rttMsMax,
        watchSize: this.#cache.watchedRefs().length,
        missingTags: [...this.#missingTags],
        instanceId: this.#instanceId,
        inputBytes: this.#inputImage.length,
        outputBytes: this.#outputImage.length,
      },
    };
  }

  // ------------------------------------------------------- transport (khung)

  protected override async connectTransport(): Promise<void> {
    await this.#ensureConnected();
  }

  protected override disconnectTransport(): Promise<void> {
    this.#connected = false;
    this.#instanceRunning = false;
    this.#client.close();
    return Promise.resolve();
  }

  protected override async pollOnce(): Promise<void> {
    if (!this.#connected) return;
    try {
      await this.#processPendingLifecycle();
      const image = this.#buildInputImageFromPort();
      const diff = computeImageDiff(this.#lastSentImage, image);
      const ex = await this.#timed(() =>
        this.#client.exchangeIo(
          this.#instanceId,
          diff.length > 0 ? image : new Uint8Array(0),
          this.#cfg.timeouts.commandMs,
        ),
      );
      if (diff.length > 0) {
        this.#lastSentImage = image.slice();
        this.confirmSent(this.takeDirtyInputs());
      }
      this.#applyOutputs(ex.output);
      await this.#refreshWatchCache();
      await this.#periodicStateCheck();
    } catch (err) {
      // Transport chết → hạ cờ để #ensureConnected nối lại thật ở tick kế
      // (không hạ thì early-return khiến base flap DISCONNECTED mãi — P5.2).
      this.#connected = false;
      this.#instanceRunning = false;
      throw err;
    }
  }

  protected override async flushOnce(): Promise<void> {
    if (!this.#connected) return;
    try {
      const dirty = this.takeDirtyInputs();
      if (dirty.length === 0) return;
      const image = this.#buildInputImageFromPort();
      const ex = await this.#timed(() =>
        this.#client.exchangeIo(this.#instanceId, image, this.#cfg.timeouts.commandMs),
      );
      this.#lastSentImage = image.slice();
      this.confirmSent(dirty);
      this.#applyOutputs(ex.output);
    } catch (err) {
      this.#connected = false;
      this.#instanceRunning = false;
      throw err;
    }
  }

  // ------------------------------------------------------------- introspection

  read(ref: string): TagValue {
    const cached = this.#cache.read(ref);
    if (cached !== undefined) return cached.value;
    throw new Error(
      `PlcsimAdapter '${this.id}': tag '${ref}' chưa có giá trị cache — chờ vòng đọc kế tiếp (watch set) rồi đọc lại`,
    );
  }

  write(ref: string, v: TagValue): void {
    const known = this.#mTags.find((t) => t.name === ref);
    if (known === undefined) {
      if (this.#tagTypes.has(ref)) {
        throw new Error(
          `PlcsimAdapter '${this.id}': tag I/Q '${ref}' ghi qua TagDB, không qua introspection write()`,
        );
      }
      throw new Error(`PlcsimAdapter '${this.id}': không biết tag M/DB '${ref}'`);
    }
    this.#cache.queueWrite(ref, v);
  }

  force(ref: string, v: TagValue): void {
    throw new Error(
      `PlcsimAdapter '${this.id}': force '${ref}'=${String(v)} không hỗ trợ qua PLCSIM API (M5 §6.5) — dùng bảng force của TIA`,
    );
  }

  unforce(ref: string): void {
    throw new Error(
      `PlcsimAdapter '${this.id}': unforce '${ref}' không hỗ trợ qua PLCSIM API (M5 §6.5) — dùng bảng force của TIA`,
    );
  }

  listForces(): { ref: string; value: TagValue }[] {
    return [];
  }

  /**
   * Đổi scale factor ở chế độ scaled (M5 §6.4b): người dùng đổi timeScale →
   * service gọi → adapter gửi `time.setScale` (hiệu lực ở cycle control
   * point). Chưa nối → chỉ lưu, `#selectTimeMode` gửi lúc nối. Factor kẹp
   * vào [0.1, scaled.maxFactor] (dải adapter đã khai). Realtime khóa 1× nên
   * không gửi.
   */
  setTimeScale(factor: number): void {
    if (!(factor > 0) || !Number.isFinite(factor)) return;
    const clamped = Math.min(Math.max(factor, 0.1), this.#cfg.scaled.maxFactor);
    this.#scaleFactor = clamped;
    if (this.#cfg.sync !== 'scaled' || !this.#connected) return;
    void this.#timed(() => this.#client.timeSetScale(clamped)).catch((err: unknown) => {
      this.#recordFault(
        'BRG-E001',
        `time.setScale(${String(clamped)}) lỗi: ${err instanceof Error ? err.message : String(err)}`,
      );
    });
  }

  /**
   * RUN CPU (§6.5) + khởi động lại vòng nền nếu đã teardown (realtime/scaled).
   * Lệnh run thực hiện ở bước async / tick nền kế tiếp (qua #pendingLifecycle);
   * lockstep thì bước kế tự nối lại nếu cần.
   */
  override start(): void {
    this.#wantRun = true;
    this.#pendingLifecycle = 'run';
    if (!this.asyncStep) {
      super.start();
    }
  }

  /**
   * STOP CPU (§6.5) + teardown (ghi đè `stop()` của khung — cùng tên với
   * teardown nên một phương thức làm cả hai: dừng CPU ngay nếu còn nối, đọc
   * output lần cuối để TagDB không kẹt giá trị cũ, rồi dọn vòng nền +
   * transport. `start()` sau đó chạy lại được (vòng nền khởi động lại,
   * lockstep nối lại ở bước kế, CPU chỉ run khi #wantRun).
   */
  override async stop(): Promise<void> {
    this.#wantRun = false;
    this.#pendingLifecycle = undefined;
    if (this.#connected) {
      try {
        await this.#timed(() => this.#client.instanceStop(this.#instanceId));
        this.#instanceRunning = false;
        // Đọc output lần cuối: CPU dừng thường zero output — TagDB phải thấy.
        const ex = await this.#timed(() =>
          this.#client.exchangeIo(this.#instanceId, new Uint8Array(0), this.#cfg.timeouts.commandMs),
        );
        this.#applyOutputs(ex.output);
      } catch {
        // Best effort — teardown vẫn tiếp tục.
      }
    }
    // Lockstep không gọi super.start() nên base #started=false và super.stop()
    // return sớm không ngắt transport — gọi trực tiếp để socket không còn mở
    // (server.close() của agent chờ socket đóng → afterEach treo 10s).
    try {
      await this.disconnectTransport();
    } catch {
      // Best effort — teardown vẫn tiếp tục.
    }
    await super.stop();
  }

  watch(refs: readonly string[]): void {
    this.#cache.watch(refs);
  }

  /**
   * Lệnh CPU từ UI (P5.9a, M5 §11.2): run/stop KHÔNG teardown adapter
   * (khác stop() của khung). Chưa nối agent: run khởi động vòng nền để
   * nối lại; stop/reset ném lỗi tường minh — không báo thành công giả.
   */
  async cpuCommand(action: 'run' | 'stop' | 'reset'): Promise<void> {
    if (action === 'run') {
      this.#wantRun = true;
      if (!this.#connected) {
        this.start();
        return;
      }
      await this.#timed(() => this.#client.instanceRun(this.#instanceId));
      await this.#waitForState('running', this.#cfg.timeouts.connectMs);
      this.#instanceRunning = true;
      await this.#refreshTags();
      return;
    }
    if (!this.#connected) {
      throw new Error(
        `adapter PLCSIM '${this.id}' chưa nối Bridge Agent — không ${action === 'stop' ? 'STOP' : 'RESET'} được CPU instance '${this.#instanceId}'`,
      );
    }
    if (action === 'stop') {
      this.#wantRun = false;
      this.#pendingLifecycle = undefined;
      await this.#timed(() => this.#client.instanceStop(this.#instanceId));
      this.#instanceRunning = false;
      const ex = await this.#timed(() =>
        this.#client.exchangeIo(this.#instanceId, new Uint8Array(0), this.#cfg.timeouts.commandMs),
      );
      this.#applyOutputs(ex.output);
      return;
    }
    await this.reset();
    if (this.getDiagnostics().info?.['connected'] !== true) {
      throw new Error(`RESET instance '${this.#instanceId}' lỗi — xem fault BRG-E001 của adapter '${this.id}'`);
    }
  }

  /** Cập nhật tag list theo yêu cầu UI (P5.9a): chưa nối → lỗi tường minh. */
  async refreshTagList(): Promise<{ missingTags: string[] }> {
    if (!this.#connected) {
      throw new Error(
        `adapter PLCSIM '${this.id}' chưa nối Bridge Agent — không cập nhật được tag list của instance '${this.#instanceId}'`,
      );
    }
    await this.#refreshTags();
    return { missingTags: [...this.#missingTags] };
  }

  /**
   * Event từ Bridge Agent (nối qua client.setOnEvent ở extension).
   * `tagListUpdated` → tags.update + xóa cache + PSA-I010 (B9).
   */
  handleBridgeEvent(ev: BridgeEvent): Promise<void> {
    if (ev.event !== 'tagListUpdated') return Promise.resolve();
    if (ev.instance !== undefined && ev.instance !== this.#instanceId) return Promise.resolve();
    return this.#refreshTags().catch((err: unknown) => {
      this.#recordFault(
        'BRG-E001',
        `tags.update sau event tagListUpdated lỗi: ${err instanceof Error ? err.message : String(err)}`,
      );
    });
  }

  // ------------------------------------------------------------- lockstep

  async #lockstepStep(simTimeMs: number, dtMs: number): Promise<void> {
    if (dtMs === 0) return;
    this.#lastScanSimMs = simTimeMs;
    try {
      if (!this.#connected) {
        await this.#ensureConnected();
      }
      await this.#processPendingLifecycle();
      this.#accumMs += dtMs;
      const { cyclesPerContact, contactEveryMs } = resolveCyclesPerStep(
        this.#cfg.lockstep.cyclesPerStep,
        this.#stepMs,
        this.#plcScanMs,
      );
      while (this.#accumMs >= contactEveryMs) {
        this.#accumMs -= contactEveryMs;
        await this.#lockstepContact(cyclesPerContact);
      }
    } catch (err) {
      // Lỗi tag (BRG-E013/E014) không phải lỗi transport — kết nối vẫn sống,
      // bước kế thử lại mà không nối lại. Lỗi khác → hạ cờ để bước kế nối lại
      // thật (bước này vẫn ném — lỗi ồn, không giấu).
      if (!isBridgeError(err, 'BRG-E013') && !isBridgeError(err, 'BRG-E014')) {
        this.#connected = false;
        this.#instanceRunning = false;
      }
      throw err;
    }
    // Drift đo ở CUỐI bước: contact đã đẩy virtual time thêm các cycle của
    // bước này, còn sim time chỉ tới simTimeMs+dtMs sau clock.advance() cuối
    // bước — so với simTimeMs (đầu bước) lệch hệ thống +dtMs.
    this.#driftMs = this.#virtualTimeMs - (simTimeMs + dtMs);
  }

  async #lockstepContact(cycles: number): Promise<void> {
    const port = this.#port;
    if (port === undefined) return;
    // 1. Ghi ảnh input (full image — scan latch input đầu chu kỳ).
    const image = this.#buildInputImageFromPort();
    await this.#timed(() =>
      this.#client.exchangeIo(this.#instanceId, image, this.#cfg.timeouts.stepMs),
    );
    this.#lastSentImage = image.slice();
    this.confirmSent(this.takeDirtyInputs());
    // 2. Step frame: ghi symbolic xếp hàng trước scan, rồi chạy cycles.
    const queued = this.#cache.takeQueuedWrites();
    const writes: VbpSymValue[] = queued.map((w) => ({
      name: w.ref,
      typeTag: symTypeTagForValue(this.#tagTypes.get(w.ref), w.value),
      value: w.value,
    }));
    let res: { virtualTimeNs: bigint; reads: VbpSymValue[] };
    try {
      res = await this.#timed(() =>
        this.#client.step(this.#instanceId, cycles, writes, this.#cfg.timeouts.stepMs),
      );
    } catch (err) {
      if (isBridgeError(err, 'BRG-E013') || isBridgeError(err, 'BRG-E014')) {
        // Tag list đổi sau download (§5.6): update rồi thử lại 1 lần, không
        // kèm ghi lỗi (ghi đã xếp hàng bị bỏ cho lần liên hệ này).
        await this.#refreshTags();
        this.#recordFault(
          bridgeCode(err) ?? 'BRG-E013',
          `ghi symbolic ở step frame lỗi (${writes.map((w) => w.name).join(', ')}) — đã tags.update và chạy scan không kèm ghi`,
        );
        res = await this.#timed(() =>
          this.#client.step(this.#instanceId, cycles, [], this.#cfg.timeouts.stepMs),
        );
      } else {
        throw err;
      }
    }
    // 3. Kiểm tra trôi chu kỳ (PSA-W031): Δv > cycles × plcScanMs.
    const deltaNs = res.virtualTimeNs - this.#prevVirtualTimeNs;
    if (detectCycleOverrun(deltaNs, cycles, this.#plcScanMs)) {
      this.#emitPsa(
        'PSA-W031',
        `chu kỳ PLC vượt quá plcScanMs: Δv=${String(deltaNs)} ns sau ${String(cycles)} cycle (plcScanMs=${String(this.#plcScanMs)} ms) — adapter không tự bù`,
      );
    }
    this.#prevVirtualTimeNs = res.virtualTimeNs;
    this.#virtualTimeMs = Number(res.virtualTimeNs / 1_000_000n);
    this.#cycleCount += cycles;
    // Cập nhật cache bằng giá trị symbolic đọc sau scan.
    if (res.reads.length > 0) {
      this.#cache.update(res.reads.map((r) => ({ ref: r.name, value: r.value })));
    }
    // 4. Đọc output (input rỗng = không ghi thêm, chỉ đọc).
    const ex = await this.#timed(() =>
      this.#client.exchangeIo(this.#instanceId, new Uint8Array(0), this.#cfg.timeouts.stepMs),
    );
    this.#applyOutputs(ex.output);
    // 5. Đọc nền watch set M/DB (theo lô).
    await this.#refreshWatchCache();
  }

  // ------------------------------------------------------------- nối / nối lại

  /**
   * Nối đầy đủ (§6.6): connect → manager.info → adopt/create → powerOn →
   * run → chờ running → io.layout → tags.update → xác minh ánh xạ → chọn chế
   * độ thời gian → điền cache M/DB. Lỗi → ném (khung lockstep / connectTick
   * thử lại tới hết connectMs).
   */
  async #ensureConnected(): Promise<void> {
    if (this.#connected) return;
    if (this.#connecting) return;
    this.#connecting = true;
    try {
      const deadline = Date.now() + this.#cfg.timeouts.connectMs;
      let lastErr: unknown;
      for (;;) {
        try {
          await this.#connectOnce();
          break;
        } catch (err) {
          lastErr = err;
          if (Date.now() >= deadline) throw lastErr;
          await new Promise((r) => setTimeout(r, 100));
        }
      }
    } finally {
      this.#connecting = false;
    }
  }

  async #connectOnce(): Promise<void> {
    await this.#client.connect();
    let info: BridgeManagerInfo | undefined;
    try {
      info = await this.#timed(() => this.#client.managerInfo());
    } catch {
      // manager.info chỉ là thông tin — agent cũ không có cũng nối được.
      info = undefined;
    }
    if (info !== undefined) {
      this.#apiVersion = info.apiVersion;
      this.#plcsimVersion = info.plcsimRuntimeVersion ?? info.backend;
    }
    // Instance đã tồn tại (vd lần nối trước tạo rồi chết giữa chừng) → adopt
    // lại thay vì create trùng (BRG-E001); adopt mode mà chưa có → lỗi (đúng
    // ý đồ adopt: instance phải có sẵn do TIA/Control Panel tạo).
    const existing = await this.#timed(() => this.#client.instanceList());
    if (existing.some((i) => i.id === this.#instanceId)) {
      await this.#timed(() => this.#client.instanceAdopt(this.#instanceId));
    } else if (this.#cfg.instance.mode === 'create') {
      await this.#timed(() =>
        this.#client.instanceCreate(this.#instanceId, this.#plcScanMs),
      );
    } else {
      await this.#timed(() => this.#client.instanceAdopt(this.#instanceId));
    }
    if (this.#cfg.instance.powerOn) {
      await this.#timed(() => this.#client.instancePowerOn(this.#instanceId));
    }
    if (this.#wantRun) {
      await this.#timed(() => this.#client.instanceRun(this.#instanceId));
      await this.#waitForState('running', this.#cfg.timeouts.connectMs);
    }
    const layout = await this.#timed(() => this.#client.ioLayout(this.#instanceId));
    if (layout.inputBytes <= 0 || layout.outputBytes <= 0) {
      throw new Error(
        `COM-E001: Bridge Agent báo io.layout không hợp lệ cho instance '${this.#instanceId}' (inputBytes=${String(layout.inputBytes)}, outputBytes=${String(layout.outputBytes)})`,
      );
    }
    const effIn = Math.min(this.#inputImage.length, layout.inputBytes);
    const effOut = Math.min(this.#outputImage.length, layout.outputBytes);
    if (effIn !== this.#inputImage.length || effOut !== this.#outputImage.length) {
      this.#inputImage = new Uint8Array(effIn);
      this.#lastSentImage = new Uint8Array(effIn);
      this.#outputImage = new Uint8Array(effOut);
    }
    // Tag I/Q phải vừa ảnh hiệu lực (đã kiểm lúc dựng với ảnh cấu hình —
    // kiểm lại với ảnh agent báo, PSA-E003).
    for (const e of [...this.#inTags, ...this.#outTags]) {
      const image = e.addr.area === 'I' ? this.#inputImage : this.#outputImage;
      if (!imageAddressFits(image, e.addr, e.type)) {
        throw new Error(
          `PSA-E003: tag '${e.name}' (${e.addr.area}${String(e.addr.byte)}) vượt khỏi ảnh ${e.addr.area === 'I' ? 'input' : 'output'} hiệu lực ${String(image.length)} byte do agent báo — tăng io.${e.addr.area === 'I' ? 'inputBytes' : 'outputBytes'} hoặc sửa địa chỉ tag`,
        );
      }
    }
    await this.#refreshTags();
    await this.#selectTimeMode();
    this.#connected = true;
    this.#wasConnected = true;
    this.#instanceRunning = this.#lastInstanceState === 'running';
    const st = await this.#timed(() => this.#client.instanceState(this.#instanceId));
    this.#lastInstanceState = st.state;
    this.#instanceRunning = st.state === 'running';
    this.#prevVirtualTimeNs = BigInt(st.virtualTimeNs);
    this.#virtualTimeMs = Number(this.#prevVirtualTimeNs / 1_000_000n);
    this.#cycleCount = st.scanCount;
    this.markAllInputsDirty();
  }

  async #waitForState(
    want: 'running' | 'stopped',
    timeoutMs: number,
  ): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const st = await this.#timed(() => this.#client.instanceState(this.#instanceId));
      this.#lastInstanceState = st.state;
      if (st.state === want) return;
      if (Date.now() >= deadline) {
        throw new Error(
          `COM-E001: instance '${this.#instanceId}' không về trạng thái '${want}' sau ${String(timeoutMs)} ms (đang '${st.state}')`,
        );
      }
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  async #selectTimeMode(): Promise<void> {
    if (this.#cfg.sync === 'lockstep') {
      this.#operatingMode = this.#cfg.lockstep.operatingMode;
      await this.#timed(() => this.#client.timeSetMode(this.#operatingMode));
      await this.#timed(() =>
        this.#client.timeSetMinCycle(BigInt(this.#plcScanMs) * 1_000_000n),
      );
    } else {
      this.#operatingMode = 'default';
      await this.#timed(() => this.#client.timeSetMode('default'));
      await this.#timed(() => this.#client.timeSetScale(this.#scaleFactor));
    }
  }

  /** tags.update + xác minh M/DB + điền cache (dùng ở connect, B9, retry). */
  async #refreshTags(): Promise<void> {
    await this.#reloadTagList();
    if (this.#mTags.length > 0) {
      await this.#refreshWatchCache();
    }
    this.#emitPsa(
      'PSA-I010',
      `đã tải lại tag list của instance '${this.#instanceId}'`,
    );
  }

  /** tags.update + tags.list + xác minh M/DB (thiếu → PSA-W010) + xóa cache, re-watch. */
  async #reloadTagList(): Promise<void> {
    await this.#timed(() => this.#client.tagsUpdate(this.#instanceId));
    const list = await this.#timed(() => this.#client.tagsList(this.#instanceId));
    const names = new Set(list.map((t) => t.name));
    const missing: string[] = [];
    for (const t of this.#mTags) {
      if (!names.has(t.name)) missing.push(t.name);
    }
    if (missing.length > 0) {
      this.#missingTags = missing;
      this.#emitPsa(
        'PSA-W010',
        `tag M/DB không có trong tag list của PLCSIM: ${missing.join(', ')} — quality 'bad' khi đọc`,
      );
    } else {
      this.#missingTags = [];
    }
    this.#cache.clear();
    if (this.#cfg.symbolic.enabled) {
      this.#cache.watch(this.#mTags.map((t) => t.name));
    }
  }

  /** Đọc nền watch set M/DB theo lô (§6.5); tag thiếu → update rồi đọc lại 1 lần. */
  async #refreshWatchCache(): Promise<void> {
    if (!this.#cfg.symbolic.enabled) return;
    const refs = this.#cache.watchedRefs();
    if (refs.length === 0) return;
    let values: Map<string, TagValue>;
    try {
      values = await this.#timed(() => this.#client.tagsRead(this.#instanceId, refs));
    } catch (err) {
      if (isBridgeError(err, 'BRG-E013') || isBridgeError(err, 'BRG-E014')) {
        // Một ref trong watch set không còn tồn tại — update rồi đọc lại 1 lần;
        // vẫn lỗi thì ghi fault, không đệ quy.
        try {
          await this.#reloadTagList();
          values = await this.#timed(() => this.#client.tagsRead(this.#instanceId, refs));
        } catch (err2) {
          this.#recordFault(
            bridgeCode(err2) ?? 'BRG-E013',
            `đọc watch set M/DB lỗi sau tags.update: ${err2 instanceof Error ? err2.message : String(err2)}`,
          );
          return;
        }
      } else {
        throw err;
      }
    }
    this.#cache.update(values);
  }

  /** Xử lý yêu cầu RUN đã xếp hàng (start()). STOP thực hiện ngay trong stop(). */
  async #processPendingLifecycle(): Promise<void> {
    if (this.#pendingLifecycle !== 'run' || !this.#connected) return;
    this.#pendingLifecycle = undefined;
    if (!this.#instanceRunning) {
      await this.#timed(() => this.#client.instanceRun(this.#instanceId));
      await this.#waitForState('running', this.#cfg.timeouts.connectMs);
      this.#instanceRunning = true;
      await this.#refreshTags();
    }
  }

  /**
   * Kiểm tra trạng thái định kỳ (realtime/scaled, tối đa 1 lần/s wall — B9):
   * Stop→Run → tags.update + PSA-I010; drift scaled → PSA-W030.
   */
  async #periodicStateCheck(): Promise<void> {
    const now = Date.now();
    if (now - this.#lastStateCheckWallMs < 1000) return;
    this.#lastStateCheckWallMs = now;
    const st = await this.#timed(() => this.#client.instanceState(this.#instanceId));
    const prev = this.#lastInstanceState;
    this.#lastInstanceState = st.state;
    this.#instanceRunning = st.state === 'running';
    this.#virtualTimeMs = Number(BigInt(st.virtualTimeNs) / 1_000_000n);
    this.#driftMs = this.#virtualTimeMs - this.#lastScanSimMs;
    if (prev === 'stopped' && st.state === 'running') {
      await this.#refreshTags();
    }
    if (this.#cfg.sync === 'scaled') {
      const over = Math.abs(this.#driftMs) > PSA_SCALED_DRIFT_THRESHOLD_MS;
      if (over && !this.#overDrift) {
        this.#overDrift = true;
        this.#emitPsa(
          'PSA-W030',
          `trôi thời gian ở chế độ scaled: |drift|=${String(Math.abs(this.#driftMs))} ms > ${String(PSA_SCALED_DRIFT_THRESHOLD_MS)} ms (virtualTime=${String(this.#virtualTimeMs)} ms, simTime=${String(this.#lastScanSimMs)} ms)`,
        );
      } else if (!over) {
        this.#overDrift = false;
      }
    }
  }

  // ------------------------------------------------------------- ảnh I/O

  /** Xây ảnh input hiện tại từ port (giá trị TagDB lúc gọi). */
  #buildInputImageFromPort(): Uint8Array {
    const port = this.#port;
    const image = new Uint8Array(this.#inputImage.length);
    if (port === undefined) return image;
    port.readInputsInto(this.#inBuf);
    for (let i = 0; i < this.#inTags.length; i += 1) {
      const e = this.#inTags[i] as ImageTagEntry;
      const idx = port.inputNames.indexOf(e.name);
      if (idx < 0) continue;
      encodeTagToImage(image, e.addr, e.type, this.#inBuf[idx] as TagValue);
    }
    return image;
  }

  /** Giải mã ảnh output → ghi TagDB (source 'plc') + quality 'good'. */
  #applyOutputs(output: Uint8Array): void {
    const port = this.#port;
    if (port === undefined) return;
    this.#outputImage = Uint8Array.from(output.slice(0, this.#outputImage.length));
    for (let i = 0; i < this.#outTags.length; i += 1) {
      const e = this.#outTags[i] as ImageTagEntry;
      const idx = port.outputNames.indexOf(e.name);
      if (idx < 0) continue;
      this.#outBuf[idx] = decodeTagFromImage(this.#outputImage, e.addr, e.type);
    }
    port.writeOutputsFrom(this.#outBuf);
    for (let i = 0; i < port.outputHandles.length; i += 1) {
      port.setQuality(port.outputHandles[i] as TagHandle, 'good');
    }
  }

  // ------------------------------------------------------------- tiện ích

  async #timed<T>(fn: () => Promise<T>): Promise<T> {
    const t0 = Date.now();
    try {
      return await fn();
    } finally {
      const dt = Date.now() - t0;
      this.#rttCount += 1;
      this.#rttMsAvg += (dt - this.#rttMsAvg) / this.#rttCount;
      if (dt > this.#rttMsMax) this.#rttMsMax = dt;
    }
  }

  #emitPsa(code: PsaCode, message: string): void {
    const info = PSA_CATALOG.get(code);
    const d: Diagnostic = diag(code, info?.severity ?? 'warning', message, undefined, info?.hint);
    this.emitDiagnostic(d);
    if (info?.severity === 'error' || info?.severity === 'warning') {
      this.#recordFault(code, message);
    }
  }

  #recordFault(code: string, message: string): void {
    const prev = this.#faults.get(code);
    this.#faults.set(code, { message, count: (prev?.count ?? 0) + 1 });
  }
}

function isBridgeError(err: unknown, code: string): boolean {
  return bridgeCode(err) === code;
}

/** Mã BRG-* của lỗi (nếu có). */
function bridgeCode(err: unknown): string | undefined {
  if (err !== null && typeof err === 'object' && 'code' in err) {
    const code = err.code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}
