// TagBroker — @vcs/kernel (M4 §4).
// Hợp nhất đọc/ghi/subscribe tag I/Q (TagDB) + M/DB (ControllerIntrospection)
// cho SCADA/HMI/gateway. Luật ghi cố định §4.2 (từ chối tag plant/
// controller-owned; ghi xếp hàng qua post(), hiệu lực đầu bước kế hoặc ngay
// khi tạm dừng qua applyIfIdle()).
//
// Đồng hồ wall được TIÊM VÀO qua opts.now (kernel cấm Date.now — M0 §3.6,
// B10; tiền lệ Pacer): caller ở apps/* truyền Date.now, test truyền đồng
// hồ giả. opts.now là bắt buộc (không có đồng hồ wall thì tsWallMs không
// có nghĩa — fail-loud thay vì lặng lẽ dùng sim time).

import {
  COM_CATALOG,
  diag,
  type DataType,
  type Diagnostic,
  type MemArea,
  type Scaling,
  type SignalKind,
  type TagDef,
  type TagOwner,
  type TagValue,
  type Unsub,
} from '@vcs/schemas';
import type { SimulationBundle } from './builder.js';
import type { ControllerAdapter, ControllerIntrospection } from './component.js';
import { isIntrospectable } from './component.js';
import type { ExternalCommand, SimulationOrchestrator } from './orchestrator.js';
import type { Quality, TagChange, TagDB } from './tags.js';
import { validateTagValue } from './tags.js';

export interface BrokerTag {
  name: string;
  type: DataType;
  area: MemArea;
  address: string;
  controller: string;
  description?: string;
  kind: SignalKind | null;
  scaling?: Scaling;
  /** M/DB → 'controller-memory' (không phải owner TagDB). */
  owner: TagOwner | 'controller-memory';
  /** Theo luật §4.2 (tính tại lúc gọi list()/get()). */
  writable: boolean;
}

export type WriteFail = 'NOT_FOUND' | 'DENIED' | 'TYPE' | 'RANGE' | 'UNSUPPORTED';
export type WriteResult = { ok: true } | { ok: false; code: WriteFail; message: string };

export interface BrokerValue {
  value: TagValue;
  quality: Quality;
  tsWallMs: number;
  simTimeMs: number;
}

export interface BrokerChange {
  name: string;
  value: TagValue;
  quality: Quality;
  simTimeMs: number;
}

export interface TagBrokerOptions {
  /** Chu kỳ thăm dò tag M/DB có subscriber, ms wall (mặc định 100). */
  pollMs?: number;
  /**
   * Đồng hồ wall — BẮT BUỘC (xem đầu file). SimulationService truyền
   * đồng hồ wall của nó (mặc định Date.now, test tiêm giả).
   */
  now: () => number;
  /** Timer wall — mặc định setInterval/clearInterval toàn cục; test tiêm scheduler tay. */
  setIntervalFn?: (cb: () => void, ms: number) => unknown;
  clearIntervalFn?: (id: unknown) => void;
}

export interface BrokerHooks {
  post(cmd: ExternalCommand): void;
  applyIfIdle(): void;
  isRunning(): boolean;
  /**
   * Nhận diagnostic khi ghi xếp hàng thất bại lúc thực thi (COM-W030).
   * Vắng → lỗi ném lại trong run() (drain phát SIM-E001, vẫn ồn ào).
   */
  onDiagnostic?: (d: Diagnostic) => void;
}

/** Giá trị mặc định khi TagDef không có initial — cùng quy tắc TagDB. */
function defaultInitial(type: DataType): TagValue {
  if (type === 'Bool') return false;
  if (type === 'String') return '';
  return 0;
}

/** So sánh giá trị tag (NaN coi như bằng NaN để poll M/DB không spam). */
function tagValueChanged(a: TagValue, b: TagValue): boolean {
  if (a === b) return false;
  return !(typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b));
}

interface SubEntry {
  names: '*' | readonly string[];
  nameSet: ReadonlySet<string> | null;
  cb: (c: readonly BrokerChange[]) => void;
}

export class TagBroker {
  readonly #tags: TagDB;
  readonly #sim: SimulationOrchestrator;
  readonly #defs: readonly TagDef[];
  readonly #byName = new Map<string, TagDef>();
  readonly #controllers: ControllerAdapter[];
  readonly #pollMs: number;
  readonly #now: () => number;
  readonly #setIntervalFn: (cb: () => void, ms: number) => unknown;
  readonly #clearIntervalFn: (id: unknown) => void;
  #hooks: BrokerHooks | undefined;
  /** Wall time lần đổi giá trị gần nhất theo handle (I/Q) — cập nhật bằng
   * subscriber '*' của TagDB tại flush(). Khởi tạo = now() lúc dựng. */
  readonly #lastWall: number[];
  /** Giá trị M/DB đã gửi cho subscriber (theo tên) — baseline của poll. */
  readonly #sentMDB = new Map<string, TagValue>();
  readonly #subs: SubEntry[] = [];
  /** Tên M/DB đang được thăm dò (có ≥ 1 subscriber). */
  readonly #polledMDB = new Set<string>();
  #timer: unknown = undefined;
  #unsubTags: Unsub | undefined;
  #stopped = false;

  constructor(sim: SimulationBundle, opts: TagBrokerOptions) {
    if (opts.pollMs !== undefined && (!Number.isInteger(opts.pollMs) || opts.pollMs < 1)) {
      throw new RangeError(`TagBroker: pollMs phải là số nguyên ≥ 1, nhận ${String(opts.pollMs)}`);
    }
    this.#tags = sim.tags;
    this.#sim = sim.sim;
    this.#defs = sim.project.catalog.all();
    for (const d of this.#defs) this.#byName.set(d.name, d);
    this.#controllers = sim.controllers;
    this.#pollMs = opts.pollMs ?? 100;
    this.#now = opts.now;
    this.#setIntervalFn =
      opts.setIntervalFn ?? ((cb, ms) => setInterval(cb, ms));
    this.#clearIntervalFn =
      opts.clearIntervalFn ??
      ((id) => {
        clearInterval(id as ReturnType<typeof setInterval>);
      });
    const t0 = this.#now();
    // Chỉ số theo TagDB handle (I/Q); M/DB không có handle.
    this.#lastWall = new Array<number>(this.#tags.size).fill(t0);
    // Subscriber '*' duy nhất: cập nhật lastWall + chuyển tiếp thay đổi I/Q.
    this.#unsubTags = this.#tags.subscribe('*', (batch) => {
      for (const c of batch) {
        this.#lastWall[c.handle] = this.#now();
      }
      this.#forwardIQ(batch);
    });
  }

  /** Thứ tự catalog; owner/writable tính tại lúc gọi (owner TagDB có thể đổi). */
  list(): readonly BrokerTag[] {
    return this.#defs.map((d) => this.#toBrokerTag(d));
  }

  get(name: string): BrokerTag | undefined {
    const d = this.#byName.get(name);
    return d === undefined ? undefined : this.#toBrokerTag(d);
  }

  /** I/Q: TagDB; M/DB: introspection.read (thử controller sở hữu trước,
   * rồi các controller introspectable khác — cùng quy ước TestHost M3).
   * Không đọc được → quality 'bad' + giá trị mặc định kiểu. */
  read(name: string): BrokerValue {
    const def = this.#byName.get(name);
    if (def === undefined) {
      throw new Error(`TagBroker.read: tag '${name}' không tồn tại`);
    }
    const simTimeMs = this.#sim.simTimeMs;
    if (def.area === 'I' || def.area === 'Q') {
      const h = this.#tags.handle(name);
      if (h === undefined) {
        throw new Error(`TagBroker.read: tag '${name}' (I/Q) không có trong TagDB`);
      }
      const tag = this.#tags.read(name);
      return {
        value: tag.value,
        quality: tag.quality,
        tsWallMs: this.#lastWall[h] as number,
        simTimeMs,
      };
    }
    for (const c of this.#candidates(def.controller)) {
      try {
        return { value: c.read(name), quality: 'good', tsWallMs: this.#now(), simTimeMs };
      } catch {
        // Thử controller tiếp theo (quy ước TestHost).
      }
    }
    return {
      value: def.initial !== undefined ? def.initial : defaultInitial(def.type),
      quality: 'bad',
      tsWallMs: this.#now(),
      simTimeMs,
    };
  }

  /** Đọc nhiều tag, từng tag qua read() (chưa có readMany theo lô ở
   * controller — P1; xem AMENDMENTS B8). */
  readMany(names: readonly string[]): BrokerValue[] {
    return names.map((n) => this.read(n));
  }

  /**
   * Ghi theo luật §4.2: tìm tag → validate (TYPE/RANGE) → kiểm quyền
   * (DENIED) → post() xếp hàng; mô phỏng không chạy → applyIfIdle() ngay.
   * Chưa attach hooks → UNSUPPORTED (fail-loud, không ghi lặng).
   */
  write(
    name: string,
    v: TagValue,
    source: 'hmi' | 'gateway',
    opts?: { journalSource?: 'hmi' | 'watch' | 'gateway' },
  ): WriteResult {
    const def = this.#byName.get(name);
    if (def === undefined) {
      return { ok: false, code: 'NOT_FOUND', message: `tag '${name}' không tồn tại` };
    }
    const err = validateTagValue(def.type, v);
    if (err !== undefined) {
      return {
        ok: false,
        code: err.kind,
        message: `tag '${name}': ${err.message}`,
      };
    }
    if (def.area === 'I' || def.area === 'Q') {
      const h = this.#tags.handle(name);
      if (h === undefined) {
        return { ok: false, code: 'NOT_FOUND', message: `tag '${name}' (I/Q) không có trong TagDB` };
      }
      if (this.#tags.checkWrite(h, source) === 'denied') {
        const owner = this.#tags.owner(h);
        return {
          ok: false,
          code: 'DENIED',
          message:
            `tag '${name}' thuộc owner '${owner}', nguồn '${source}' không được ghi ` +
            `(cho phép: ${owner === 'plant' ? 'plant, system' : owner === 'controller' ? 'plc, system' : 'test, hmi, gateway, system'})`,
        };
      }
    } else if (this.#candidates(def.controller).length === 0) {
      return {
        ok: false,
        code: 'DENIED',
        message: `tag '${name}' (M/DB) không ghi được — không có controller introspectable`,
      };
    }
    const hooks = this.#hooks;
    if (hooks === undefined) {
      return {
        ok: false,
        code: 'UNSUPPORTED',
        message: `TagBroker chưa attach hooks (post/applyIfIdle/isRunning) — không xếp hàng được`,
      };
    }
    // applied chốt lúc gọi: đang chạy → xếp hàng hiệu lực trong bước kế
    // ('step'); tạm dừng → applyIfIdle ngay + flush ('immediate'). Replay
    // cần phân biệt này để thứ tự flush/hash trùng (P6.2.1 Q2/Q3).
    const applied = hooks.isRunning() ? 'step' : 'immediate';
    hooks.post({
      label: `broker:write ${name}`,
      run: () => {
        this.#executeWrite(def, v, source, applied, opts?.journalSource ?? source);
      },
    });
    if (!hooks.isRunning()) hooks.applyIfIdle();
    return { ok: true };
  }

  /**
   * Subscribe thay đổi: I/Q chuyển tiếp từ TagDB.flush (đồng bộ, trong
   * bước); M/DB thăm dò theo nhu cầu mỗi pollMs (chỉ tag có subscriber —
   * tag không ai theo dõi chi phí 0).
   */
  subscribe(names: '*' | readonly string[], cb: (c: readonly BrokerChange[]) => void): Unsub {
    const entry: SubEntry = {
      names,
      nameSet: names === '*' ? null : new Set(names),
      cb,
    };
    this.#subs.push(entry);
    if (names === '*') {
      for (const d of this.#defs) {
        if (d.area === 'M' || d.area === 'DB') this.#addPolled(d.name);
      }
    } else {
      for (const n of names) {
        const d = this.#byName.get(n);
        if (d !== undefined && (d.area === 'M' || d.area === 'DB')) this.#addPolled(n);
      }
    }
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const i = this.#subs.indexOf(entry);
      if (i >= 0) this.#subs.splice(i, 1);
      this.#prunePolled();
    };
  }

  attach(hooks: BrokerHooks): void {
    this.#hooks = hooks;
  }

  /** Do SimulationService cung cấp qua attach; chưa attach → false. */
  isRunning(): boolean {
    return this.#hooks?.isRunning() ?? false;
  }

  /** Dừng thăm dò M/DB + hủy subscriber TagDB; idempotent. */
  stop(): void {
    if (this.#stopped) return;
    this.#stopped = true;
    this.#clearTimer();
    this.#unsubTags?.();
    this.#unsubTags = undefined;
    this.#subs.length = 0;
    this.#polledMDB.clear();
    this.#sentMDB.clear();
  }

  #toBrokerTag(def: TagDef): BrokerTag {
    const tag: BrokerTag = {
      name: def.name,
      type: def.type,
      area: def.area,
      address: def.address,
      controller: def.controller,
      kind: def.signal?.kind ?? null,
      owner: 'free',
      writable: false,
    };
    if (def.description !== undefined) tag.description = def.description;
    if (def.signal?.scaling !== undefined) tag.scaling = def.signal.scaling;
    if (def.area === 'I' || def.area === 'Q') {
      const h = this.#tags.handle(def.name);
      // Tag I/Q trong catalog luôn có handle (TagDB dựng từ cùng tập def).
      tag.owner = h === undefined ? 'free' : this.#tags.owner(h);
      tag.writable = tag.owner === 'free';
    } else {
      tag.owner = 'controller-memory';
      tag.writable = this.#candidates(def.controller).length > 0;
    }
    return tag;
  }

  /**
   * Controller introspectable để đọc/ghi tag M/DB: controller sở hữu
   * trước, rồi các controller introspectable khác theo thứ tự đăng ký
   * (quy ước TestHost M3 — controller đầu tiên đọc/ghi được thì thắng).
   */
  #candidates(ownerId: string): (ControllerAdapter & ControllerIntrospection)[] {
    const all = this.#controllers.filter(isIntrospectable);
    all.sort((a, b) => {
      if (a.id === ownerId && b.id !== ownerId) return -1;
      if (b.id === ownerId && a.id !== ownerId) return 1;
      return 0;
    });
    return all;
  }

  /** Thực thi ghi đã xếp hàng (chạy trong drain, đầu bước kế). Lỗi lúc
   * chạy → diagnostic COM-W030 (có sink) hoặc ném lại (drain phát SIM-E001). */
  #executeWrite(
    def: TagDef,
    v: TagValue,
    source: 'hmi' | 'gateway',
    applied: 'step' | 'immediate',
    journalSource: 'hmi' | 'watch' | 'gateway',
  ): void {
    try {
      if (def.area === 'I' || def.area === 'Q') {
        const h = this.#tags.handle(def.name);
        if (h === undefined) {
          throw new Error(`tag '${def.name}' (I/Q) không có trong TagDB`);
        }
        this.#tags.write(h, v, source);
        this.#sim.journal.record({
          kind: 'tag.write', source: journalSource, applied, name: def.name, value: v,
        });
        return;
      }
      const errors: string[] = [];
      for (const c of this.#candidates(def.controller)) {
        try {
          c.write(def.name, v);
          this.#sim.journal.record({
            kind: 'tag.write', source: journalSource, applied, name: def.name, value: v,
          });
          return;
        } catch (err) {
          errors.push(err instanceof Error ? err.message : String(err));
        }
      }
      throw new Error(
        `ghi tag '${def.name}' (M/DB) thất bại (không controller nào nhận): ${errors.join('; ')}`,
      );
    } catch (err) {
      const onDiagnostic = this.#hooks?.onDiagnostic;
      if (onDiagnostic !== undefined) {
        const reason = err instanceof Error ? err.message : String(err);
        onDiagnostic(
          diag(
            'COM-W030',
            'warning',
            `ghi tag '${def.name}' thất bại lúc thực thi — ${reason}`,
            undefined,
            COM_CATALOG.get('COM-W030')?.hint,
          ),
        );
        return;
      }
      throw err;
    }
  }

  /** Chuyển tiếp thay đổi I/Q từ TagDB.flush tới subscriber của broker. */
  #forwardIQ(batch: readonly TagChange[]): void {
    if (this.#subs.length === 0) return;
    const changes: BrokerChange[] = batch.map((c) => ({
      name: c.name,
      value: c.newValue,
      quality: this.#tags.read(c.name).quality,
      simTimeMs: c.ts,
    }));
    for (const sub of this.#subs) {
      if (sub.nameSet === null) {
        sub.cb(changes);
      } else {
        const filtered = changes.filter((c) => (sub.nameSet as ReadonlySet<string>).has(c.name));
        if (filtered.length > 0) sub.cb(filtered);
      }
    }
  }

  #addPolled(name: string): void {
    if (this.#polledMDB.has(name)) return;
    this.#polledMDB.add(name);
    // Baseline: đọc một lần, không phát (chỉ phát khi đổi so với baseline).
    try {
      this.#sentMDB.set(name, this.read(name).value);
    } catch {
      // Tag lạ (không có trong catalog) — read() ném; bỏ qua, không poll.
      this.#polledMDB.delete(name);
      return;
    }
    this.#ensureTimer();
  }

  #prunePolled(): void {
    // Tính lại tập M/DB còn subscriber; dừng timer khi không còn ai theo dõi.
    const wanted = new Set<string>();
    for (const sub of this.#subs) {
      if (sub.nameSet === null) {
        for (const d of this.#defs) {
          if (d.area === 'M' || d.area === 'DB') wanted.add(d.name);
        }
      } else {
        for (const n of sub.nameSet) {
          const d = this.#byName.get(n);
          if (d !== undefined && (d.area === 'M' || d.area === 'DB')) wanted.add(n);
        }
      }
    }
    for (const n of [...this.#polledMDB]) {
      if (!wanted.has(n)) {
        this.#polledMDB.delete(n);
        this.#sentMDB.delete(n);
      }
    }
    if (this.#polledMDB.size === 0) this.#clearTimer();
  }

  #ensureTimer(): void {
    if (this.#timer !== undefined || this.#stopped) return;
    this.#timer = this.#setIntervalFn(() => {
      this.#pollMDB();
    }, this.#pollMs);
  }

  #clearTimer(): void {
    if (this.#timer === undefined) return;
    this.#clearIntervalFn(this.#timer);
    this.#timer = undefined;
  }

  /** Thăm dò M/DB có subscriber: đổi so với baseline → phát BrokerChange. */
  #pollMDB(): void {
    if (this.#subs.length === 0 || this.#polledMDB.size === 0) return;
    const simTimeMs = this.#sim.simTimeMs;
    const changed: BrokerChange[] = [];
    for (const name of this.#polledMDB) {
      const cur = this.read(name);
      const prev = this.#sentMDB.get(name);
      if (prev === undefined || tagValueChanged(prev, cur.value)) {
        this.#sentMDB.set(name, cur.value);
        changed.push({ name, value: cur.value, quality: cur.quality, simTimeMs });
      }
    }
    if (changed.length === 0) return;
    for (const sub of this.#subs) {
      if (sub.nameSet === null) {
        sub.cb(changed);
      } else {
        const filtered = changed.filter((c) => (sub.nameSet as ReadonlySet<string>).has(c.name));
        if (filtered.length > 0) sub.cb(filtered);
      }
    }
  }
}
