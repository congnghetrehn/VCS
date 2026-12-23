// SimulationService — @vcs/server (M0 §8.2).
// Sở hữu SimulationBundle + vòng chạy. Mỗi lát hỏi Pacer.plan() rồi chạy
// stepOnce() đúng số bước trong ngân sách sliceBudgetMs, rồi nhường event
// loop (setImmediate khi 'max'/tụt, setTimeout khi đủ nhanh). Lệnh xếp hàng
// và áp dụng giữa các lát (không chen vào giữa bước). tag.write: checkWrite
// rồi post() (hiệu lực đầu bước kế; tạm dừng thì applyInbox + flush để UI
// thấy ngay, D4). Lỗi trong lát → pause + diagnostics (OQ-052).
// Thời gian thật (Date.now) chỉ ở apps/* — được phép (B10); Pacer nhận
// now() tiêm vào để test dùng đồng hồ giả.

import {
  COM_CATALOG,
  REC_CATALOG,
  RUN_CATALOG,
  RUN_SOURCE_KINDS,
  SIGNAL_FAULT_KINDS,
  SIGNAL_FAULT_PARAMS,
  countLiveFaultSchedules,
  faultScheduleView,
  diag,
  PRJ_CATALOG,
  type ControllerDef,
  type DataType,
  type Diagnostic,
  type EquipmentInstance,
  type FaultInfo,
  type FaultRequest,
  type FaultTiming,
  type FaultScheduleView,
  type JournalEventInput,
  type JournalSource,
  type Scaling,
  type SimState,
  type SourceSpec,
  type TagDef,
  type TagValue,
} from '@vcs/schemas';
import {
  HistoryStore,
  Pacer,
  TagBroker,
  TraceHasher,
  TraceStore,
  isIntrospectable,
  recordingProjectHash,
  type HistoryResult,
  type SimSnapshot,
  type SimulationBundle,
  type TagHandle,
} from '@vcs/kernel';
import { ExternalAdapterBase, PlcsimAdapter } from '@vcs/comms';
import type { ControllerAdapter, ControllerIntrospection } from '@vcs/kernel';
import { defaultRegistry, rawToEng, resolveRange, type PlantEngine, type PlantEvent } from '@vcs/plant';

export type ServiceState = 'IDLE' | 'RUNNING' | 'PAUSED';

export interface ServiceResult {
  ok: boolean;
  code?: string;
  message?: string;
  /** Id lỗi vừa tiêm (plant.fault.inject/preset, P6.2.4). */
  id?: string;
  /** Số lỗi đã gỡ (clear-all) / lịch mất khi reset (P6.2.4 Q3). */
  cleared?: number;
  lostFaultSchedules?: { pending: number; active: number; total: number };
}

export interface SnapshotDef {
  name: string;
  type: DataType;
  area: 'I' | 'Q' | 'M' | 'DB';
  address: string;
  controller: string;
  description?: string;
  owner: 'plant' | 'controller' | 'free';
  writable: boolean;
  /** P6.2.3 additive: watch raw/eng + nhóm thiết bị. */
  scaling?: Scaling;
  equipment?: string;
  role?: string;
  kind?: 'DI' | 'DO' | 'AI' | 'AO';
}

export interface TagsSnapshot {
  defs: SnapshotDef[];
  values: TagValue[];
  simTimeMs: number;
  /** P6.2.3 additive: quality song song values + ref đang force. */
  qualities: Array<'good' | 'bad' | 'uncertain'>;
  forced: Array<{ ref: string; value: TagValue }>;
}

/** Một thiết bị plant trong `GET /api/v1/plant` (P2.4, OQ-318). */
export interface PlantEquipmentSnapshot {
  id: string;
  model: string;
  controller?: string;
  /** Lỗi đã inject (listFaults, lọc theo thiết bị). */
  faults: FaultInfo[];
  /** Snapshot observables qua getObservable (key → giá trị). */
  observables: Record<string, number | boolean | string>;
  /** Lỗi thiết bị model khai báo — panel dùng để Inject. */
  faultDefs: Array<{ id: string; description: string }>;
  /** Preset lỗi của model — panel dùng để áp nhanh (vd noRunFeedback). */
  presets: Array<{ name: string; description: string }>;
  /** Gán role → tag (từ equipment.yaml, P2.8 OQ-385/387). */
  signals: Record<string, string>;
  /** Giá trị hiện tại từng role: raw từ TagDB + eng do server tính bằng
   * adapter (P2.8, OQ-387, Bảng 1 STATE §32). Không resolve được range
   * (không scaling, không params) → chỉ raw, không bịa eng. */
  roleValues: Record<string, RoleValueSnapshot>;
}

/** Giá trị hiện tại của một role (inspector, P2.8 OQ-387). */
export interface RoleValueSnapshot {
  tag: string;
  raw: TagValue;
  /** eng = rawToEng(raw, range) — không clamp (raw ngoài dải vẫn cho eng
   * ngoài dải, kèm overRange — Bảng 1: raw 32511 → eng 117.6). */
  eng?: number;
  unit?: string;
  /** raw ngoài [rawMin, rawMax] của range đã resolve. */
  overRange?: boolean;
}

export interface PlantSnapshotData {
  equipment: PlantEquipmentSnapshot[];
  /** ≤ 100 event mới nhất từ engine (P2.8, OQ-389). */
  events: PlantEvent[];
}

/** Một hành động đặt trạng thái nhanh (P6.2.4): manual/source tường minh. */
export interface QuickStateAction {
  id: string;
  labelKey: string;
  kind: 'manual';
  equipment: string;
  name?: string;
  value: number | boolean;
}

export interface RunFaultsView {
  simTimeMs: number;
  state: ServiceState;
  hasPlant: boolean;
  equipment: Array<{
    id: string;
    model: string;
    controller?: string;
    faultDefs: Array<{ id: string; description: string }>;
    presets: Array<{ name: string; description: string }>;
    roles: Array<{
      role: string;
      kind: string;
      dataType: string;
      description: string;
      tag?: string;
      unit?: string;
      optional: boolean;
      signalFaultTypes: Array<{ type: string; params: readonly string[] }>;
    }>;
    observables: Record<string, number | boolean | string>;
    source: ReturnType<PlantEngine['sourceStates']>[number] | null;
    quickActions: QuickStateAction[];
  }>;
  faults: Array<FaultInfo & { schedule: FaultScheduleView }>;
  counts: { pending: number; active: number; total: number };
  sourceKinds: typeof RUN_SOURCE_KINDS;
  /** RUN-W001 hiện rõ series CSV chưa hỗ trợ. */
  diagnostics: Diagnostic[];
}

export interface SimulationServiceOptions {
  /** Đồng hồ wall cho Pacer (mặc định Date.now); test tiêm đồng hồ giả. */
  now?: () => number;
  /**
   * Đồng hồ wall riêng cho ngân sách lát 'max' (mặc định Date.now).
   * Tách khỏi now() của Pacer: now() giả có thể đứng yên (gây lặp vô hạn
   * nếu dùng chung), còn wallNow giả trong test tiến đều theo mỗi lần
   * hỏi để đo ngân sách tất định, không phụ thuộc tải máy (OQ-055).
   */
  wallNow?: () => number;
  /** Ngân sách wall một lát, ms (mặc định 8). */
  sliceBudgetMs?: number;
  onState?: (s: SimState) => void;
  onDiagnostic?: (d: Diagnostic) => void;
  onReset?: () => void;
}

const DIAG_CODE_RE = /^([A-Z]{2,4}-[EW]\d{3})/;

export class SimulationService {
  readonly #bundle: SimulationBundle;
  readonly #broker: TagBroker;
  /** C5 (M5 §2 hàng 5): true khi có controller ngoài — reset phát COM-W021. */
  readonly #hasExternal: boolean;
  /**
   * C5 (M5 §2 hàng 5): giao dải timeScale các adapter ngoài khai báo.
   * `undefined` = không có adapter ngoài (không ràng buộc). Không khai báo
   * = `{min: 1, max: 1}` (luật M4 §9: khóa 1×). Giao rỗng (khai báo mâu
   * thuẫn) → RangeError ở constructor (fail-loud, không khóa im lặng).
   */
  readonly #timeScaleRange: { min: number; max: number; locked: boolean; reason: string } | undefined;

  /** TagBroker của mô phỏng — GatewayManager (P4.6) dùng để đọc/ghi tag. */
  get broker(): TagBroker {
    return this.#broker;
  }

  /** Ghi đầu vào ngoài vào InputJournal (P6.2.1) — no-op khi không ghi. */
  recordExternal(input: JournalEventInput): void {
    this.#bundle.sim.journal.record(input);
  }

  get journalEnabled(): boolean {
    return this.#bundle.sim.journal.enabled;
  }

  /** History downsample LTTB/min-max (GET /api/v1/run/history). */
  history(
    tag: string,
    opts: { from?: number | undefined; to?: number | undefined; maxPoints?: number | undefined; method?: 'lttb' | 'minmax' | undefined } = {},
  ): HistoryResult {
    return this.#history.query(tag, opts);
  }

  get traceStats(): { pointCount: number; droppedTotal: number; bytesEstimate: number; capBytes: number } {
    return {
      pointCount: this.#trace.pointCount,
      droppedTotal: this.#trace.droppedTotal,
      bytesEstimate: this.#trace.bytesEstimate,
      capBytes: this.#trace.capBytes,
    };
  }
  readonly #pacer: Pacer;
  readonly #now: () => number;
  readonly #wallNow: () => number;
  readonly #sliceBudgetMs: number;
  readonly #onState: ((s: SimState) => void) | undefined;
  readonly #onDiagnostic: ((d: Diagnostic) => void) | undefined;
  readonly #onReset: (() => void) | undefined;
  readonly #defs: SnapshotDef[];
  readonly #catalogDefs: readonly TagDef[];
  readonly #handleToDefIndex = new Map<TagHandle, number>();
  readonly #nameToDefIndex = new Map<string, number>();
  readonly #delta = new Map<number, TagValue>();
  readonly #queue: Array<() => void> = [];
  readonly #unsubscribers: Array<() => void> = [];
  /** P2.4 (OQ-318): băm luồng TagChange cho `GET /api/v1/sim/hash` — 1 hasher
   * cho cả đời server (như CLI `plant run` dùng 1 hasher cho 1 lần chạy);
   * reset() đặt lại về rỗng để hash sau reset khớp hash CLI chạy mới. */
  readonly #hasher: TraceHasher;
  /** Trace vòng + history downsample (M6 §8.4, P6.2.1). */
  readonly #trace: TraceStore;
  readonly #history: HistoryStore;
  /** Mốc wall cảnh báo REC-W002 gần nhất (gộp 60 s); -inf = chưa cảnh báo. */
  #lastTrimWarnMs = Number.NEGATIVE_INFINITY;
  #state: ServiceState = 'IDLE';
  #timeScale: number | 'max' = 1;
  #lagging = false;
  #achievedScale = 0;
  #timer:
    | { kind: 'timeout'; ref: ReturnType<typeof setTimeout> }
    | { kind: 'immediate'; ref: ReturnType<typeof setImmediate> }
    | undefined;
  #inSlice = false;
  #stopped = false;

  constructor(bundle: SimulationBundle, opts?: SimulationServiceOptions) {
    this.#bundle = bundle;
    this.#now = opts?.now ?? Date.now;
    this.#wallNow = opts?.wallNow ?? Date.now;
    this.#sliceBudgetMs = opts?.sliceBudgetMs ?? 8;
    this.#onState = opts?.onState;
    this.#onDiagnostic = opts?.onDiagnostic;
    this.#onReset = opts?.onReset;
    this.#pacer = new Pacer(this.#now, {
      timeScale: 1,
      sliceBudgetMs: this.#sliceBudgetMs,
    });
    // Broker (M4 §4): defs + đọc/ghi/subscribe qua broker; đồng hồ wall
    // của service (mặc định Date.now, test tiêm giả) làm tsWallMs.
    this.#broker = new TagBroker(bundle, { now: this.#now });
    this.#broker.attach({
      post: (cmd) => {
        this.#bundle.sim.post(cmd);
      },
      applyIfIdle: () => {
        if (this.#state !== 'RUNNING') {
          this.#bundle.sim.applyInbox();
          this.#bundle.tags.flush();
        }
      },
      isRunning: () => this.#state === 'RUNNING',
      onDiagnostic: (d) => {
        this.#onDiagnostic?.(d);
      },
    });
    // C5 (M5 §2 hàng 5): giao dải timeScale các adapter ngoài. Không có
    // adapter ngoài → không ràng buộc; adapter không khai báo → khóa 1×
    // (luật M4 §9, B3/OQ-080).
    const externals = bundle.controllers.filter((c) => c.kind === 'external');
    this.#hasExternal = externals.length > 0;
    if (externals.length > 0) {
      let min = 0;
      let max = Number.POSITIVE_INFINITY;
      for (const c of externals) {
        const ts = c.timeScale ?? { min: 1, max: 1, locked: true };
        min = Math.max(min, ts.min);
        max = Math.min(max, ts.max);
      }
      if (min > max) {
        throw new RangeError(
          `timeScale các adapter ngoài mâu thuẫn (giao rỗng: min=${String(min)} > max=${String(max)}) — kiểm tra khai báo timeScale của controller ngoài`,
        );
      }
      const locked = min === max;
      const ids = externals.map((c) => c.id).join(', ');
      this.#timeScaleRange = {
        min,
        max,
        locked,
        reason: locked
          ? `timeScale bị khóa ${String(min)}× bởi controller ngoài (${ids})`
          : `dải timeScale giao nhau của controller ngoài (${ids})`,
      };
    } else {
      this.#timeScaleRange = undefined;
    }
    // P4.3 (M4 §9): adapter ngoài phát diagnostic qua sink riêng (factory
    // không có kênh WS lúc build) — nối vào #onDiagnostic của service để
    // COM-W010/W011/I001 (và COM-W021 khi restore) tới được WS.
    for (const c of bundle.controllers) {
      if (c instanceof ExternalAdapterBase) {
        c.setDiagnosticSink((d) => {
          this.#onDiagnostic?.(d);
        });
      }
    }
    // defs: mọi tag trong catalog, thứ tự khai báo (OQ-033/034). Owner/
    // writable theo broker (§4.2): M/DB → owner 'controller-memory' của
    // broker, map về 'controller' cho SnapshotDef (schema WS chỉ có 3 owner).
    const catalog = bundle.project.catalog.all();
    this.#catalogDefs = catalog;
    this.#defs = this.#broker.list().map((t, i) => {
      const h = bundle.tags.handle(t.name);
      if (h !== undefined) this.#handleToDefIndex.set(h, i);
      this.#nameToDefIndex.set(t.name, i);
      const d: SnapshotDef = {
        name: t.name,
        type: t.type,
        area: t.area,
        address: t.address,
        controller: t.controller,
        owner: t.owner === 'controller-memory' ? 'controller' : t.owner,
        writable: t.writable,
      };
      if (t.description !== undefined) d.description = t.description;
      const catalogDef = catalog[i];
      if (catalogDef?.signal?.scaling !== undefined) d.scaling = catalogDef.signal.scaling;
      if (catalogDef?.equipment !== undefined) d.equipment = catalogDef.equipment;
      if (catalogDef?.role !== undefined) d.role = catalogDef.role;
      if (catalogDef?.signal?.kind !== undefined && catalogDef.signal.kind !== null) {
        d.kind = catalogDef.signal.kind;
      }
      return d;
    });
    // Một subscriber '*' duy nhất gom thay đổi I/Q vào bộ đệm
    // last-write-wins theo CHỈ SỐ DEFS (M0 §8.2); hub phát theo nhịp 10 Hz.
    this.#unsubscribers.push(
      bundle.tags.subscribe('*', (batch) => {
        for (const c of batch) {
          const idx = this.#handleToDefIndex.get(c.handle);
          if (idx !== undefined) this.#delta.set(idx, c.newValue);
        }
      }),
    );
    // Thay đổi M/DB từ broker.subscribe('*') (thăm dò theo nhu cầu §4.3)
    // cũng vào cùng bộ đệm delta, theo chỉ số defs.
    this.#unsubscribers.push(
      this.#broker.subscribe('*', (changes) => {
        for (const c of changes) {
          const idx = this.#nameToDefIndex.get(c.name);
          if (idx !== undefined) this.#delta.set(idx, c.value);
        }
      }),
    );
    this.#hasher = new TraceHasher(bundle.tags);
    this.#trace = new TraceStore({
      onTrim: (dropped, bytes) => {
        // Gộp cảnh báo REC-W002 tối đa 1 lần/60 s wall: sim chạy max cắt
        // trần lặp lại, diagnostic từng lần cắt làm ngập event log/WS.
        // Tổng đã cắt vẫn lộ qua droppedTotal ở history/traceStats.
        const nowMs = this.#wallNow();
        if (nowMs - this.#lastTrimWarnMs < 60_000) return;
        this.#lastTrimWarnMs = nowMs;
        this.#onDiagnostic?.(
          diag(
            'REC-W002', 'warning',
            `trace vượt trần RAM: đã cắt ${String(dropped)} điểm cũ nhất, còn ${String(bytes)} byte ước lượng`,
            undefined, REC_CATALOG.get('REC-W002')?.hint,
          ),
        );
      },
    });
    this.#history = new HistoryStore(this.#trace);
    this.#unsubscribers.push(
      bundle.tags.subscribe('*', (batch) => {
        for (const c of batch) {
          const idx = this.#handleToDefIndex.get(c.handle);
          const def = idx !== undefined ? this.#defs[idx] : undefined;
          if (def !== undefined) this.#trace.record(def.name, c.ts, c.newValue);
        }
      }),
    );
    this.#unsubscribers.push(() => {
      this.#hasher.dispose();
    });
    this.#unsubscribers.push(
      bundle.sim.on('diagnostic', (d) => {
        this.#onDiagnostic?.(d);
      }),
    );
  }

  get state(): ServiceState {
    return this.#state;
  }

  get timeScale(): number | 'max' {
    return this.#timeScale;
  }

  get lagging(): boolean {
    return this.#lagging;
  }

  get achievedScale(): number {
    return this.#achievedScale;
  }

  get simTimeMs(): number {
    return this.#bundle.sim.simTimeMs;
  }

  get stepCount(): number {
    return this.#bundle.sim.stepCount;
  }

  /** sha256 hex của luồng TagChange từ lần reset/khởi động gần nhất. */
  simHash(): string {
    return this.#hasher.hash();
  }

  /** Diagnostics của project (loadProject) — gửi sau welcome (OQ-053). */
  get projectDiagnostics(): readonly Diagnostic[] {
    return this.#bundle.project.diagnostics;
  }

  /** Thông tin project cho `welcome` (M0 §9.2). */
  snapshotProject(): { name: string; language: 'vi' | 'en'; stepMs: number } {
    const c = this.#bundle.project.config;
    return { name: c.name, language: c.language, stepMs: c.simulation.stepMs };
  }

  simState(): SimState {
    const base: SimState = {
      state: this.#state,
      simTimeMs: this.#bundle.sim.simTimeMs,
      stepCount: this.#bundle.sim.stepCount,
      timeScale: this.#timeScale,
      lagging: this.#lagging,
      achievedScale: this.#achievedScale,
    };
    // P1.7 (OQ-207): thống kê PLC khi có controller introspectable.
    const plc = this.plc();
    if (plc !== undefined) {
      const d = plc.getDiagnostics();
      base.plc = {
        scanCount: d.scanCount,
        faultCount: d.faults.reduce((n, f) => n + f.count, 0),
      };
    }
    // C5 (M5 §2 hàng 5): locked khi dải timeScale là một điểm duy nhất
    // (vd khóa 1× của M4). Chỉ gửi khi locked (optional, additive — client
    // cũ bỏ qua). Không có adapter ngoài → không locked.
    if (this.#timeScaleRange !== undefined) {
      base.timeScaleRange = { ...this.#timeScaleRange };
      if (this.#timeScaleRange.locked) base.locked = true;
    }
    return base;
  }

  /** C1 (M5): true khi sim cần đường async (có controller asyncStep). */
  get requiresAsync(): boolean {
    return this.#bundle.sim.requiresAsync();
  }

  /**
   * Controller PLC introspectable đầu tiên (OQ-206/207) — undefined khi
   * project không có plc/ (không có controller `builtin:siemens`).
   */
  plc(): (ControllerAdapter & ControllerIntrospection) | undefined {
    for (const c of this.#bundle.controllers) {
      if (isIntrospectable(c)) return c;
    }
    return undefined;
  }

  /**
   * PlantEngine của project (P2.4, OQ-318) — undefined khi project không
   * có plant/ (plantExtension no-op). Cùng cách CLI `plant run` lấy engine
   * (`sim.getComponent('plant')`).
   */
  plant(): PlantEngine | undefined {
    return this.#bundle.sim.getComponent('plant') as PlantEngine | undefined;
  }

  /**
   * Snapshot plant cho `GET /api/v1/plant` (P2.4, OQ-318): danh sách equipment
   * (từ project.plant) + lỗi đã inject (`listFaults()`) + snapshot
   * observables (`getObservable`) + fault/preset model khai báo (panel
   * dùng để Inject/áp preset). undefined khi project không có plant.
   * P2.8 (OQ-387/389): thêm signals, roleValues raw/eng, events ≤ 100.
   */
  plantSnapshot(): PlantSnapshotData | undefined {
    const engine = this.plant();
    const instances = this.#bundle.project.plant;
    if (engine === undefined || instances === undefined) return undefined;
    const allFaults = engine.listFaults();
    return {
      events: engine.events().slice(-100),
      equipment: instances.map((inst) => {
        const model = defaultRegistry.get(inst.model);
        const observables: Record<string, number | boolean | string> = {};
        if (model !== undefined) {
          for (const obs of model.observables) {
            const v = engine.getObservable(inst.id, obs.key);
            if (v !== undefined) observables[obs.key] = v;
          }
        }
        const out: PlantEquipmentSnapshot = {
          id: inst.id,
          model: inst.model,
          faults: allFaults.filter((f) => f.target.equipment === inst.id),
          observables,
          faultDefs: (model?.faults ?? []).map((f) => ({ id: f.id, description: f.description })),
          presets: Object.entries(model?.presets ?? {}).map(([name, p]) => ({
            name,
            description: p.description,
          })),
          signals: { ...(inst.signals ?? {}) },
          roleValues: this.#roleValues(inst),
        };
        if (inst.controller !== undefined) out.controller = inst.controller;
        return out;
      }),
    };
  }

  /**
   * Giá trị hiện tại từng role của một thiết bị (P2.8, OQ-387): raw đọc
   * từ TagDB; eng tính bằng adapter khi resolve được range (params
   * engMin/engMax → scaling tag → mặc định %); không resolve được →
   * chỉ raw, không bịa eng. Tag không có trong catalog → bỏ qua.
   */
  #roleValues(inst: EquipmentInstance): Record<string, RoleValueSnapshot> {
    const model = defaultRegistry.get(inst.model);
    const out: Record<string, RoleValueSnapshot> = {};
    for (const [role, tagName] of Object.entries(inst.signals ?? {})) {
      const h = this.#bundle.tags.handle(tagName);
      if (h === undefined) continue;
      const raw = this.#bundle.tags.get(h);
      const entry: RoleValueSnapshot = { tag: tagName, raw };
      if (typeof raw === 'number') {
        const defIdx = this.#nameToDefIndex.get(tagName);
        const def = defIdx !== undefined ? this.#catalogDefs[defIdx] : undefined;
        const roleDef = model?.roles.find((r) => r.role === role);
        const range = resolveRange(inst.params, def?.signal?.scaling, roleDef?.unit);
        if (range !== undefined) {
          entry.eng = rawToEng(raw, range);
          // Đơn vị (theo thứ tự ưu tiên): params instance (analog_sensor
          // giữ unit trong params) → scaling của tag → role def → range.
          const paramUnit = inst.params?.['unit'];
          if (typeof paramUnit === 'string' && paramUnit !== '') entry.unit = paramUnit;
          else if (def?.signal?.scaling?.unit !== undefined) entry.unit = def.signal.scaling.unit;
          else if (range.unit !== undefined) entry.unit = range.unit;
          else if (roleDef?.unit !== undefined) entry.unit = roleDef.unit;
          if (raw < range.rawMin || raw > range.rawMax) entry.overRange = true;
        }
      }
      out[role] = entry;
    }
    return out;
  }

  /** Chèn lỗi plant qua WS `plant.fault.inject` (OQ-318): lỗi → mã PL. */
  plantFaultInject(req: FaultRequest, journalSource: JournalSource = 'hmi'): ServiceResult {
    const engine = this.plant();
    if (engine === undefined) {
      return {
        ok: false,
        code: 'PL-E001',
        message: 'plant.fault.inject: project không có plant',
      };
    }
    try {
      const id = engine.injectFault(req);
      this.recordExternal({
        kind: 'fault.inject', source: journalSource, applied: 'immediate', request: req,
      });
      return { ok: true, id };
    } catch (err) {
      return { ok: false, code: plCodeOf(err), message: messageOf(err) };
    }
  }

  /** Clear tay lỗi plant qua WS `plant.fault.clear` (OQ-318). */
  plantFaultClear(id: string, journalSource: JournalSource = 'hmi'): ServiceResult {
    const engine = this.plant();
    if (engine === undefined) {
      return {
        ok: false,
        code: 'PL-E001',
        message: 'plant.fault.clear: project không có plant',
      };
    }
    // atMs tường minh = simTime orchestrator (T): clearFault không atMs lấy
    // #simTimeMs của engine (= T−dt trước bước T) → clearedAtMs lệch 1 bước
    // so với runner (scenario.ts truyền atMs=T tường minh) — OVL_OK hồi sớm
    // 1 bước, expects T=2990 sai (P2.4 commit 11, e2e A).
    const cleared = engine.clearFault(id, this.simTimeMs);
    if (cleared) {
      this.recordExternal({ kind: 'fault.clear', source: journalSource, applied: 'immediate', id });
    }
    if (!cleared) {
      return {
        ok: false,
        code: 'PL-E001',
        message: `plant.fault.clear: lỗi '${id}' không tồn tại hoặc đã clear`,
      };
    }
    return { ok: true };
  }

  /** Clear mọi lỗi plant (replay fault.clearAll, P6.2.1). */
  plantFaultClearAll(journalSource: JournalSource = 'hmi'): ServiceResult {
    const engine = this.plant();
    if (engine === undefined) return { ok: true, cleared: 0 };
    let cleared = 0;
    for (const f of engine.listFaults()) {
      if (f.state !== 'cleared' && engine.clearFault(f.id, this.simTimeMs)) cleared += 1;
    }
    if (cleared > 0) {
      this.recordExternal({ kind: 'fault.clearAll', source: journalSource, applied: 'immediate' });
    }
    return { ok: true, cleared };
  }

  /**
   * Áp preset lỗi qua WS `plant.fault.preset` (OQ-318, tier B — kịch bản B
   * chỉ lái tay được qua preset `noRunFeedback`). `when` mặc định
   * {at:'now'} (panel truyền {at:'time', timeMs: simTimeMs} như inject).
   */
  plantFaultPreset(equipment: string, preset: string, when?: FaultTiming, journalSource: JournalSource = 'hmi'): ServiceResult {
    const engine = this.plant();
    if (engine === undefined) {
      return {
        ok: false,
        code: 'PL-E001',
        message: 'plant.fault.preset: project không có plant',
      };
    }
    try {
      const id = engine.applyPreset(equipment, preset, when);
      this.recordExternal({
        kind: 'fault.preset', source: journalSource, applied: 'immediate', equipment, preset,
        ...(when !== undefined ? { when } : {}),
      });
      return { ok: true, id };
    } catch (err) {
      return { ok: false, code: plCodeOf(err), message: messageOf(err) };
    }
  }

  /**
   * Đặt giá trị manual cho source qua WS `plant.manual.set` (P2.8, OQ-388):
   * value chỉ number | boolean (schema đã chặn string). Lỗi engine (thiết
   * bị không có / model không có source) đều là lỗi cấu hình plant → mã
   * PL-E001 (engine ném Error trần không mang mã, khác fault có mã nhúng
   * trong message nên fault dùng plCodeOf).
   */
  plantManualSet(equipment: string, value: number | boolean, name?: string, journalSource: JournalSource = 'hmi'): ServiceResult {
    const engine = this.plant();
    if (engine === undefined) {
      return {
        ok: false,
        code: 'PL-E001',
        message: 'plant.manual.set: project không có plant',
      };
    }
    try {
      engine.setManual(equipment, value, name);
      this.recordExternal({
        kind: 'manual.set', source: journalSource, applied: 'immediate', equipment, value,
        ...(name !== undefined ? { name } : {}),
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, code: 'PL-E001', message: messageOf(err) };
    }
  }

  /**
   * Đổi spec source qua WS `plant.source.set` (P2.8, OQ-388): spec đã
   * validate bằng sourceSpecSchema ở protocol; lỗi engine → mã PL-E001
   * (lý do như plantManualSet).
   */
  plantSourceSet(equipment: string, spec: SourceSpec, name?: string, journalSource: JournalSource = 'hmi'): ServiceResult {
    const engine = this.plant();
    if (engine === undefined) {
      return {
        ok: false,
        code: 'PL-E001',
        message: 'plant.source.set: project không có plant',
      };
    }
    try {
      engine.setSource(equipment, spec, name);
      this.recordExternal({
        kind: 'source.set', source: journalSource, applied: 'immediate', equipment, spec,
        ...(name !== undefined ? { name } : {}),
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, code: 'PL-E001', message: messageOf(err) };
    }
  }
  /** Catalog lỗi/source/trạng thái nhanh cho /run/faults (P6.2.4 RC-04). */
  runFaultsView(): RunFaultsView {
    const engine = this.plant();
    const instances = this.#bundle.project.plant ?? [];
    const sources = new Map((engine?.sourceStates() ?? []).map((x) => [x.equipment, x]));
    const faults = (engine?.listFaults() ?? []).map((f) => ({
      ...f,
      schedule: faultScheduleView(f, this.simTimeMs),
    }));
    const numParam = (inst: EquipmentInstance, key: string): number | undefined => {
      const v = inst.params?.[key];
      return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
    };
    return {
      simTimeMs: this.simTimeMs,
      state: this.#state,
      hasPlant: engine !== undefined,
      equipment: instances.map((inst) => {
        const model = defaultRegistry.get(inst.model);
        const observables: Record<string, number | boolean | string> = {};
        if (engine !== undefined && model !== undefined) {
          for (const obs of model.observables) {
            const v = engine.getObservable(inst.id, obs.key);
            if (v !== undefined) observables[obs.key] = v;
          }
        }
        const quickActions: QuickStateAction[] = [];
        if (inst.model === 'switch_di') {
          quickActions.push(
            { id: 'switch-on', labelKey: 'run.faults.quick.switchOn', kind: 'manual', equipment: inst.id, value: true },
            { id: 'switch-off', labelKey: 'run.faults.quick.switchOff', kind: 'manual', equipment: inst.id, value: false },
          );
        } else if (inst.model === 'analog_sensor') {
          const lo = numParam(inst, 'engMin');
          const hi = numParam(inst, 'engMax');
          if (lo !== undefined && hi !== undefined) {
            quickActions.push(
              { id: 'analog-min', labelKey: 'run.faults.quick.analogMin', kind: 'manual', equipment: inst.id, value: lo },
              { id: 'analog-mid', labelKey: 'run.faults.quick.analogMid', kind: 'manual', equipment: inst.id, value: (lo + hi) / 2 },
              { id: 'analog-max', labelKey: 'run.faults.quick.analogMax', kind: 'manual', equipment: inst.id, value: hi },
            );
          }
        } else if (inst.model === 'silo_bin') {
          quickActions.push(
            { id: 'inflow-off', labelKey: 'run.faults.quick.inflowOff', kind: 'manual', equipment: inst.id, name: 'inflow', value: 0 },
            { id: 'outflow-off', labelKey: 'run.faults.quick.outflowOff', kind: 'manual', equipment: inst.id, name: 'outflow', value: 0 },
          );
        } else if (inst.model === 'conveyor_simple') {
          quickActions.push(
            { id: 'load-off', labelKey: 'run.faults.quick.loadOff', kind: 'manual', equipment: inst.id, name: 'load', value: 0 },
          );
          const load = numParam(inst, 'loadTph');
          if (load !== undefined && load > 0) {
            quickActions.push({ id: 'load-on', labelKey: 'run.faults.quick.loadOn', kind: 'manual', equipment: inst.id, name: 'load', value: load });
          }
        }
        const out: RunFaultsView['equipment'][number] = {
          id: inst.id,
          model: inst.model,
          faultDefs: (model?.faults ?? []).map((f) => ({ id: f.id, description: f.description })),
          presets: Object.entries(model?.presets ?? {}).map(([name, preset]) => ({
            name,
            description: preset.description,
          })),
          roles: (model?.roles ?? []).flatMap((r) => {
            if (r.kind === 'MEM') return [];
            const kind = r.kind;
            const role: RunFaultsView['equipment'][number]['roles'][number] = {
              role: r.role,
              kind,
              dataType: r.dataType,
              description: r.description,
              optional: r.optional === true,
              signalFaultTypes: (Object.keys(SIGNAL_FAULT_KINDS) as Array<keyof typeof SIGNAL_FAULT_KINDS>)
                .filter((type) => SIGNAL_FAULT_KINDS[type].includes(kind))
                .map((type) => ({ type, params: SIGNAL_FAULT_PARAMS[type] })),
            };
            const tag = inst.signals?.[r.role];
            if (tag !== undefined) role.tag = tag;
            if (r.unit !== undefined) role.unit = r.unit;
            return [role];
          }),
          observables,
          source: sources.get(inst.id) ?? null,
          quickActions,
        };
        if (inst.controller !== undefined) out.controller = inst.controller;
        return out;
      }),
      faults,
      counts: countLiveFaultSchedules(faults),
      sourceKinds: RUN_SOURCE_KINDS,
      diagnostics: [
        diag(
          'RUN-W001', 'warning',
          'source series CSV chưa được engine hỗ trợ (chỉ manual/const/ramp/sine/link)',
          undefined, RUN_CATALOG.get('RUN-W001')?.hint,
        ),
      ],
    };
  }

  /** Nguồn projection sự kiện (P6.2.4 Q2): plant ring + journal phiên ghi. */
  runEventSources(): {
    plantEvents: PlantEvent[];
    plantInfo: { length: number; totalPushed: number; dropped: number };
    journalEvents: ReturnType<SimulationBundle['sim']['journal']['events']>;
    journalEnabled: boolean;
  } {
    const engine = this.plant();
    return {
      plantEvents: engine?.events() ?? [],
      plantInfo: engine?.eventsInfo() ?? { length: 0, totalPushed: 0, dropped: 0 },
      journalEvents: this.#bundle.sim.journal.events(),
      journalEnabled: this.#bundle.sim.journal.enabled,
    };
  }

  /** Định nghĩa + instance controller (P6.2.4 RC-06/RC-09). */
  controllerData(): { defs: ControllerDef[]; controllers: ControllerAdapter[] } {
    return {
      defs: [...this.#bundle.project.config.controllers],
      controllers: [...this.#bundle.controllers],
    };
  }

  /** Metadata snapshot: hash dự án/seed/stepMs thật từ bundle (Q1). */
  snapshotMeta(): { projectHash: string; seed: number; stepMs: number } {
    return {
      projectHash: recordingProjectHash(this.#bundle),
      seed: this.#bundle.project.config.seed,
      stepMs: this.#bundle.project.config.simulation.stepMs,
    };
  }

  /** Chụp snapshot toàn sim; caller kiểm RUNNING/capability trước. */
  createSimSnapshot(): SimSnapshot {
    return this.#bundle.sim.snapshotAll();
  }

  /**
   * Khôi phục snapshot (journal nhúng snapshot nguyên trạng qua
   * restoreAll source=api). Dọn trace/delta/hasher như reset để UI/hash
   * không trộn hai trục; trả lịch lỗi trước/sau để nêu RUN-W002.
   */
  restoreSimSnapshot(snapshot: SimSnapshot): {
    before: { pending: number; active: number; total: number };
    after: { pending: number; active: number; total: number };
  } {
    const before = this.liveFaultSchedules();
    this.#bundle.sim.restoreAll(snapshot, 'api');
    this.#hasher.reset();
    this.#trace.clear();
    this.#delta.clear();
    this.#state = 'IDLE';
    this.#lagging = false;
    this.#achievedScale = 0;
    this.#emitState();
    this.#onReset?.();
    return { before, after: this.liveFaultSchedules() };
  }

  /**
   * Lệnh controller builtin (P6.2.4 RC-09): run=start, stop=stop qua
   * introspection; reset chỉ khi sim không RUNNING, reset riêng
   * component controller (tag/plant giữ nguyên — nêu rõ ở UI/audit).
   * External đi qua GatewayManager.cpuCommand (PLCSIM) ở route.
   */
  controllerCommand(id: string, action: 'run' | 'stop' | 'reset'): ServiceResult {
    const controller = this.#bundle.controllers.find((c) => c.id === id);
    if (controller === undefined) {
      return { ok: false, code: 'RUN-E005', message: `không có controller '${id}'` };
    }
    if (controller.kind !== 'builtin' || !isIntrospectable(controller)) {
      return {
        ok: false, code: 'RUN-E005',
        message: `controller '${id}' (${controller.kind}) không nhận lệnh run/stop/reset qua đường builtin`,
      };
    }
    if (action === 'reset' && this.#state === 'RUNNING') {
      return {
        ok: false, code: 'RUN-E005',
        message: `không reset controller '${id}' khi mô phỏng đang RUNNING — tạm dừng trước`,
      };
    }
    try {
      if (action === 'run') controller.start();
      else if (action === 'stop') void controller.stop();
      else void controller.reset();
    } catch (err) {
      return {
        ok: false, code: 'RUN-E005',
        message: `lệnh ${action} controller '${id}' lỗi: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
    this.recordExternal({
      kind: 'controller.runstop', source: 'api', applied: 'immediate',
      controller: id, action,
    });
    this.#emitState();
    return { ok: true };
  }

  snapshot(): TagsSnapshot {
    // Giá trị qua broker (§4.1): I/Q từ TagDB, M/DB từ introspection
    // (không đọc được → bad + initial/mặc định — cùng giá trị cũ khi
    // demo không introspectable, nhưng live khi có controller thật).
    const reads = this.#defs.map((d) => this.#broker.read(d.name));
    const plc = this.plc();
    return {
      defs: this.#defs,
      values: reads.map((r) => r.value),
      simTimeMs: this.#bundle.sim.simTimeMs,
      qualities: reads.map((r) => r.quality),
      forced: plc === undefined ? [] : plc.listForces(),
    };
  }

  /**
   * Lấy và xóa bộ đệm delta: [chỉ số defs, giá trị], xếp theo chỉ số tăng
   * dần. Trả [] khi không có thay đổi (OQ-048: không gửi delta rỗng).
   */
  drainDelta(): Array<readonly [number, TagValue]> {
    if (this.#delta.size === 0) return [];
    const out: Array<readonly [number, TagValue]> = [...this.#delta.entries()];
    out.sort((a, b) => a[0] - b[0]);
    this.#delta.clear();
    return out;
  }

  /**
   * Chỉ số defs cho một subscription (OQ-034/049): '*' → mọi defs; mảng
   * tên → chỉ số theo thứ tự catalog, tên lạ bị bỏ qua (không báo lỗi).
   */
  subscribeDefs(names: '*' | readonly string[]): number[] {
    if (names === '*') return this.#defs.map((_, i) => i);
    const wanted = new Set(names);
    const out: number[] = [];
    for (const [name, i] of this.#nameToDefIndex) {
      if (wanted.has(name)) out.push(i);
    }
    out.sort((a, b) => a - b);
    return out;
  }

  /** Xếp lệnh, áp dụng ngay nếu không ở giữa lát, nếu không chờ hết lát. */
  enqueueCommand(fn: () => void): void {
    if (this.#inSlice) {
      this.#queue.push(fn);
      return;
    }
    fn();
  }

  /** Chạy một lát đồng bộ (public để test điều khiển; vòng tự động gọi nó). */
  runSlice(): void {
    if (this.#state !== 'RUNNING') return;
    this.#inSlice = true;
    try {
      const stepMs = this.#bundle.project.config.simulation.stepMs;
      const plan = this.#pacer.plan(this.#bundle.sim.simTimeMs, stepMs);
      this.#setLagging(plan.lagging);
      if (plan.steps === Number.POSITIVE_INFINITY) {
        // 'max': chạy tới khi hết ngân sách lát, đo bằng wallNow (mặc
        // định Date.now thật; test tiêm đồng hồ tiến đều — xem options).
        const started = this.#wallNow();
        while (this.#wallNow() - started < this.#sliceBudgetMs) {
          this.#bundle.sim.stepOnce();
        }
      } else if (plan.steps > 0) {
        this.#bundle.sim.runSteps(plan.steps);
      }
      // achievedScale trong sim.state tính SAU lát (S1 ghi chú): hỏi lại
      // plan() với sim time mới (due ≈ 0 nên không đặt lại mốc). Chỉ lấy
      // achievedScale ở lần hỏi này — lagging lấy từ lần plan đầu (lần
      // hỏi lại sau khi đặt lại mốc luôn trả lagging=false).
      const after = this.#pacer.plan(this.#bundle.sim.simTimeMs, stepMs);
      this.#achievedScale = after.achievedScale;
    } catch (err) {
      this.#handleSliceError(err);
    } finally {
      this.#inSlice = false;
      this.#drainQueue();
    }
  }

  /** Chạy một lát bất đồng bộ (C1, M5): như runSlice nhưng await từng bước. */
  async runSliceAsync(): Promise<void> {
    if (this.#state !== 'RUNNING') return;
    this.#inSlice = true;
    try {
      const stepMs = this.#bundle.project.config.simulation.stepMs;
      const plan = this.#pacer.plan(this.#bundle.sim.simTimeMs, stepMs);
      this.#setLagging(plan.lagging);
      if (plan.steps === Number.POSITIVE_INFINITY) {
        // 'max': như runSlice — ngân sách lát đo bằng wallNow.
        const started = this.#wallNow();
        while (this.#wallNow() - started < this.#sliceBudgetMs) {
          await this.#bundle.sim.stepOnceAsync();
        }
      } else if (plan.steps > 0) {
        await this.#bundle.sim.runStepsAsync(plan.steps);
      }
      // achievedScale trong sim.state tính SAU lát (S1 ghi chú): hỏi lại
      // plan() với sim time mới (due ≈ 0 nên không đặt lại mốc). Chỉ lấy
      // achievedScale ở lần hỏi này — lagging lấy từ lần plan đầu (lần
      // hỏi lại sau khi đặt lại mốc luôn trả lagging=false).
      const after = this.#pacer.plan(this.#bundle.sim.simTimeMs, stepMs);
      this.#achievedScale = after.achievedScale;
    } catch (err) {
      this.#handleSliceError(err);
    } finally {
      this.#inSlice = false;
      this.#drainQueue();
    }
  }

  /**
   * Start PLC (STOP→RUN) là đầu vào ngoài phải vào journal (P6.2.1):
   * replay khôi phục snapshot STOP rồi áp runstop đúng bước. Đã RUN thì
   * start() no-op và không ghi sự kiện thừa.
   */
  #startPlcJournaled(): void {
    for (const c of this.#bundle.controllers) {
      if (!isIntrospectable(c)) continue;
      const wasRunning = c.getDiagnostics().state === 'RUN';
      c.start();
      if (!wasRunning) {
        this.recordExternal({
          kind: 'controller.runstop', source: 'hmi', applied: 'immediate',
          controller: c.id, action: 'run',
        });
      }
    }
  }

  run(): void {
    if (this.#state === 'RUNNING') return; // no-op (OQ-040)
    this.#state = 'RUNNING';
    // P1.7: PLC nạp ở STOP — start trước khi chạy (no-op nếu đã RUN).
    this.#startPlcJournaled();
    this.#pacer.start(this.#bundle.sim.simTimeMs);
    this.#emitState();
    this.#schedule();
  }

  pause(): void {
    if (this.#state !== 'RUNNING') return; // no-op (OQ-040)
    this.#state = 'PAUSED';
    this.#pacer.pause();
    this.#clearTimer();
    this.#emitState();
  }

  /** step(n) khi RUNNING → WS-E002 (OQ-040); khi dừng thì chạy ngay. */
  step(n = 1): ServiceResult {
    if (this.#state === 'RUNNING') {
      return {
        ok: false,
        code: 'WS-E002',
        message: 'step bị bỏ qua khi đang RUNNING — pause trước khi step, hoặc dùng run.',
      };
    }
    if (!Number.isInteger(n) || n < 1) {
      return {
        ok: false,
        code: 'WS-E003',
        message: `step: steps phải là số nguyên ≥ 1, nhận '${String(n)}'`,
      };
    }
    try {
      // P1.7: step khi dừng cũng phải scan PLC (start trước, no-op nếu đã RUN).
      this.#startPlcJournaled();
      this.#bundle.sim.runSteps(n);
    } catch (err) {
      this.#handleSliceError(err);
      return {
        ok: false,
        code: codeOf(err),
        message: err instanceof Error ? err.message : String(err),
      };
    }
    return { ok: true };
  }

  /** step(n) bất đồng bộ (C1, M5): như step nhưng await từng bước. */
  async stepAsync(n = 1): Promise<ServiceResult> {
    if (this.#state === 'RUNNING') {
      return {
        ok: false,
        code: 'WS-E002',
        message: 'step bị bỏ qua khi đang RUNNING — pause trước khi step, hoặc dùng run.',
      };
    }
    if (!Number.isInteger(n) || n < 1) {
      return {
        ok: false,
        code: 'WS-E003',
        message: `step: steps phải là số nguyên ≥ 1, nhận '${String(n)}'`,
      };
    }
    try {
      // P1.7: step khi dừng cũng phải scan PLC (start trước, no-op nếu đã RUN).
      this.#startPlcJournaled();
      await this.#bundle.sim.runStepsAsync(n);
    } catch (err) {
      this.#handleSliceError(err);
      return {
        ok: false,
        code: codeOf(err),
        message: err instanceof Error ? err.message : String(err),
      };
    }
    return { ok: true };
  }

  /** Số lịch lỗi sống sẽ mất khi reset (Q3: nêu trước khi reset). */
  liveFaultSchedules(): { pending: number; active: number; total: number } {
    const engine = this.plant();
    return engine === undefined
      ? { pending: 0, active: 0, total: 0 }
      : countLiveFaultSchedules(engine.listFaults());
  }

  /** reset được gọi ở mọi trạng thái (OQ-040): dừng vòng chạy rồi reset.
   * Trả số lịch lỗi đã mất (RUN-W002 phía caller/audit, Q3). */
  reset(): { pending: number; active: number; total: number } {
    const lostFaultSchedules = this.liveFaultSchedules();
    this.#clearTimer();
    this.#pacer.pause();
    this.#bundle.sim.resetAll('hmi');
    // M4 §9 (P4.3, COM-W021): reset mô phỏng KHÔNG đặt lại PLC ngoài —
    // cảnh báo (adapter chỉ vô hiệu cache Q, PLC vẫn giữ trạng thái).
    if (this.#hasExternal) {
      this.#onDiagnostic?.(
        diag(
          'COM-W021',
          'warning',
          'Reset mô phỏng không đặt lại PLC ngoài — PLC vẫn giữ trạng thái, cache Q của adapter đã vô hiệu (M4 §9)',
          undefined,
          COM_CATALOG.get('COM-W021')?.hint,
        ),
      );
    }
    // P2.4: resetAll() flush thay đổi restore vào luồng băm — đặt hasher
    // lại SAU resetAll để hash sau reset khớp hash CLI chạy mới từ T=0.
    this.#hasher.reset();
    this.#trace.clear();
    this.#state = 'IDLE';
    this.#lagging = false;
    this.#achievedScale = 0;
    this.#delta.clear();
    this.#emitState();
    this.#onReset?.();
    return lostFaultSchedules;
  }

  setTimeScale(x: number | 'max'): ServiceResult {
    if (x !== 'max' && !(typeof x === 'number' && Number.isFinite(x) && x > 0)) {
      return {
        ok: false,
        code: 'WS-E003',
        message: `timeScale phải là số > 0 hoặc 'max', nhận '${String(x)}'`,
      };
    }
    // C5 (M5 §2 hàng 5): số phải nằm trong giao dải [min, max] của các
    // adapter ngoài (không có adapter ngoài → không ràng buộc). 'max' chỉ
    // chấp nhận khi dải có độ rộng (min < max) và quy về max (số).
    // Ngoài dải → từ chối (WS-E003) + diagnostic COM-W020.
    const range = this.#timeScaleRange;
    if (range !== undefined) {
      if (x === 'max') {
        if (range.min === range.max) {
          this.#emitTimeScaleRejected(x, `mô phỏng có controller ngoài nên timeScale bị khóa ${String(range.min)}×`);
          return {
            ok: false,
            code: 'WS-E003',
            message: `timeScale bị khóa ${String(range.min)}× khi có controller ngoài`,
          };
        }
        this.#timeScale = range.max;
        this.#pacer.setTimeScale(range.max);
        this.#notifyPlcsimTimeScale(range.max);
        this.recordExternal({
          kind: 'timeScale', source: 'hmi', applied: 'immediate', value: x,
        });
        this.#emitState();
        return { ok: true };
      }
      if (x < range.min || x > range.max) {
        this.#emitTimeScaleRejected(
          x,
          `ngoài dải cho phép [${String(range.min)}, ${String(range.max)}] của controller ngoài`,
        );
        return {
          ok: false,
          code: 'WS-E003',
          message: `timeScale ${String(x)} ngoài dải cho phép [${String(range.min)}, ${String(range.max)}] của controller ngoài`,
        };
      }
    }
    this.#timeScale = x;
    this.#pacer.setTimeScale(x);
    this.recordExternal({ kind: 'timeScale', source: 'hmi', applied: 'immediate', value: x });
    // P5.2 (M5 §6.4b): báo factor số cho adapter PLCSIM (scaled); 'max'
    // không có factor số nên adapter giữ factor cũ (trôi sẽ cảnh báo W030).
    if (typeof x === 'number') this.#notifyPlcsimTimeScale(x);
    this.#emitState();
    return { ok: true };
  }

  /** P5.2 (M5 §6.4b): báo factor mới cho mọi adapter PLCSIM (chế độ scaled). */
  #notifyPlcsimTimeScale(factor: number): void {
    for (const c of this.#bundle.controllers) {
      if (c instanceof PlcsimAdapter) c.setTimeScale(factor);
    }
  }

  /** Từ chối timeScale → diagnostic COM-W020 (dùng chung các nhánh). */
  #emitTimeScaleRejected(x: number | 'max', message: string): void {
    this.#onDiagnostic?.(
      diag(
        'COM-W020',
        'warning',
        `timeScale ${x === 'max' ? "'max'" : String(x)} bị từ chối — ${message}`,
        undefined,
        COM_CATALOG.get('COM-W020')?.hint,
      ),
    );
  }

  /**
   * Ghi tag từ UI (M4 §4.2, qua TagBroker): luật ghi §4.2, validate
   * kiểu/khoảng đồng bộ (TAG-E001 — P0.8 validateTagValue đã chốt, không
   * còn chờ drain như OQ-021); hiệu lực đầu bước kế, tạm dừng thì
   * applyInbox + flush để UI thấy ngay (D4). M/DB không introspection →
   * DENIED (TAG-E002) — OQ-033 cũ ("M/DB không ghi được → TAG-E003") bị
   * M4 §2 hàng 4 thay thế: writable theo broker, lỗi là từ chối quyền.
   */
  tagWrite(
    name: string,
    value: TagValue,
    journalSource: 'hmi' | 'watch' = 'hmi',
  ): ServiceResult {
    const r = this.#broker.write(name, value, 'hmi', { journalSource });
    if (r.ok) return { ok: true };
    switch (r.code) {
      case 'NOT_FOUND':
        return { ok: false, code: 'TAG-E003', message: r.message };
      case 'DENIED':
        return { ok: false, code: 'TAG-E002', message: r.message };
      case 'TYPE':
      case 'RANGE':
        return { ok: false, code: 'TAG-E001', message: r.message };
      case 'UNSUPPORTED':
        // Không tới được (broker attach ở constructor) — lỗi nội bộ, ồn ào.
        return { ok: false, code: 'SIM-E001', message: r.message };
    }
  }

  /** Dừng vòng chạy + hủy subscriber + dừng broker (timer thăm dò M/DB); idempotent. */
  stop(): void {
    if (this.#stopped) return;
    this.#stopped = true;
    this.#clearTimer();
    this.#pacer.pause();
    this.#broker.stop();
    for (const unsub of this.#unsubscribers) unsub();
    this.#unsubscribers.length = 0;
  }

  #schedule(): void {
    if (this.#state !== 'RUNNING' || this.#stopped) return;
    this.#clearTimer();
    const ts = this.#timeScale;
    if (ts === 'max' || this.#lagging) {
      const ref = setImmediate(() => {
        this.#timer = undefined;
        this.#loop();
      });
      this.#timer = { kind: 'immediate', ref };
    } else {
      const stepMs = this.#bundle.project.config.simulation.stepMs;
      const waitMs = Math.max(1, Math.round(stepMs / ts));
      const ref = setTimeout(() => {
        this.#timer = undefined;
        this.#loop();
      }, waitMs);
      this.#timer = { kind: 'timeout', ref };
    }
  }

  #loop(): void {
    if (this.#state !== 'RUNNING' || this.#stopped) return;
    // C1 (M5): sim async → lát chạy bất đồng bộ (không chặn timer).
    if (this.#bundle.sim.requiresAsync()) {
      void this.#loopAsync();
      return;
    }
    this.runSlice();
    this.#schedule();
  }

  /** Như #loop nhưng await lát async rồi mới đặt timer kế. */
  async #loopAsync(): Promise<void> {
    if (this.#state !== 'RUNNING' || this.#stopped) return;
    await this.runSliceAsync();
    this.#schedule();
  }

  #drainQueue(): void {
    while (this.#queue.length > 0) {
      const fn = this.#queue.shift() as () => void;
      fn();
    }
  }

  #clearTimer(): void {
    if (this.#timer === undefined) return;
    if (this.#timer.kind === 'timeout') clearTimeout(this.#timer.ref);
    else clearImmediate(this.#timer.ref);
    this.#timer = undefined;
  }

  #setLagging(v: boolean): void {
    if (this.#lagging === v) return;
    this.#lagging = v;
    this.#emitState();
  }

  #emitState(): void {
    this.#onState?.(this.simState());
  }

  /**
   * Lỗi trong lát (VD SIM-E002): dừng vòng chạy → PAUSED, phát diagnostics
   * + sim.state, server vẫn chạy, client reset/run lại được (OQ-052).
   */
  #handleSliceError(err: unknown): void {
    const code = codeOf(err);
    const message = err instanceof Error ? err.message : String(err);
    this.#clearTimer();
    this.#pacer.pause();
    if (this.#state === 'RUNNING') this.#state = 'PAUSED';
    const d = diag(code, 'error', message, undefined, PRJ_CATALOG.get(code)?.hint);
    this.#onDiagnostic?.(d);
    this.#emitState();
  }
}

function codeOf(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const m = DIAG_CODE_RE.exec(message);
  return m?.[1] ?? 'SIM-E001';
}

/** Mã PL trong message lỗi engine (vd `(PL-E001)`) — codeOf chỉ bắt mã ở đầu message. */
function plCodeOf(err: unknown): string {
  const message = messageOf(err);
  const m = /PL-[EW]\d{3}/.exec(message);
  return m?.[0] ?? 'SIM-E001';
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
