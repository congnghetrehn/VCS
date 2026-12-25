// Alarm engine lõi — @vcs/alarms (M6 §10.2 EN-07, P6.4.1 Q1/Q2=A).
// Máy trạng thái tất định theo sim time (docs/plans/P6.4.1.md mục 4):
// normal → active-unack → active-ack → normal; active-unack →
// cleared-unack →(ack/returned) normal. ack:none bỏ qua chờ ack.
// Engine là SimComponent pha gateways; host cấp đọc/ghi tag + nhận sự
// kiện (ghi lịch sử/audit ở server). Không wall clock/ngẫu nhiên.

import { compileExpr, createMapResolver, type CompiledExpr } from '@vcs/expr';
import type { SimComponent } from '@vcs/kernel';
import {
  ALARM_ID_RE,
  ALM_CATALOG,
  alarmPriority,
  diag,
  type AlarmDef,
  type AlarmsFile,
  type Diagnostic,
  type EquipmentInstance,
  type Role,
  type Scaling,
  type TagDef,
  type TagValue,
} from '@vcs/schemas';

export type AlarmState = 'normal' | 'active-unack' | 'active-ack' | 'cleared-unack';

export type AlarmEventKind =
  | 'activated'
  | 'cleared'
  | 'acknowledged'
  | 'returned'
  | 'shelved'
  | 'unshelved'
  | 'suppressed'
  | 'unsuppressed';

export interface AlarmEvent {
  alarmId: string;
  kind: AlarmEventKind;
  fromState: AlarmState;
  toState: AlarmState;
  simMs: number;
  value?: number | boolean;
  actor?: string;
  role?: Role;
  detail?: string;
}

export interface AlarmView {
  id: string;
  state: AlarmState;
  condition: boolean;
  suppressed: boolean;
  shelvedUntilMs: number | null;
  activeSinceMs: number | null;
  lastValue: number | boolean | null;
  type: AlarmDef['type'];
  class: string;
  priority: number;
  message: { vi: string; en: string };
  ackRequired: boolean;
  shelvable: boolean;
  equipment?: string;
  unit?: string;
  limit?: number;
}

/** Giá trị một trường `@ALM:<id>.<field>` từ view hiện hành (P6.4.2). */
export function alarmExprValue(
  view: Pick<AlarmView, 'state' | 'condition' | 'suppressed' | 'shelvedUntilMs'>,
  field: string,
): TagValue | undefined {
  switch (field) {
    case 'state':
      return view.state;
    case 'active':
      return view.state === 'active-unack' || view.state === 'active-ack';
    case 'unack':
      return view.state === 'active-unack' || view.state === 'cleared-unack';
    case 'condition':
      return view.condition;
    case 'suppressed':
      return view.suppressed;
    case 'shelved':
      return view.shelvedUntilMs !== null;
    default:
      return undefined;
  }
}

export interface AlarmHost {
  /** Đọc tag theo tên (I/Q + M/DB qua broker của host). */
  readTag(name: string): TagValue | undefined;
  /** Ghi ackWriteTag khi ack; ném lỗi → ALM-W002, ack vẫn ghi lịch sử. */
  writeTag?(name: string, value: TagValue): void;
  onEvent?(event: AlarmEvent): void;
}

export class AlarmError extends Error {
  readonly diagnostic: Diagnostic;
  constructor(diagnostic: Diagnostic) {
    super(diagnostic.message);
    this.name = 'AlarmError';
    this.diagnostic = diagnostic;
  }
}

function almError(code: string, message: string): AlarmError {
  return new AlarmError(diag(code, 'error', message, undefined, ALM_CATALOG.get(code)?.hint));
}

interface Runtime {
  def: AlarmDef;
  source: CompiledExpr;
  suppress: CompiledExpr | undefined;
  state: AlarmState;
  condition: boolean;
  suppressed: boolean;
  onSinceMs: number | null;
  offSinceMs: number | null;
  activeSinceMs: number | null;
  shelvedUntilMs: number | null;
  deferred: 'activate' | 'clear' | null;
  lastValue: number | boolean | null;
  prevRate: { value: number; simMs: number } | null;
}

export interface AlarmEngineOptions {
  tags: readonly TagDef[];
  equipment?: readonly EquipmentInstance[];
  host: AlarmHost;
}

export class AlarmEngine implements SimComponent {
  readonly id = 'alarms';
  #file: AlarmsFile;
  readonly #tags: readonly TagDef[];
  readonly #equipment: readonly EquipmentInstance[];
  readonly #host: AlarmHost;
  #runtimes: Runtime[] = [];
  #queue: AlarmEvent[] = [];
  #simMs = 0;

  constructor(file: AlarmsFile, opts: AlarmEngineOptions) {
    this.#file = file;
    this.#tags = opts.tags;
    this.#equipment = opts.equipment ?? [];
    this.#host = opts.host;
    const built = this.#build(file);
    if (built.diagnostics.length > 0) {
      throw new AlarmError(built.diagnostics[0] as Diagnostic);
    }
    this.#runtimes = built.runtimes;
  }

  /** Kiểm định nghĩa (compile source/suppress/ackWriteTag) không dựng engine. */
  static validate(
    file: AlarmsFile,
    tags: readonly TagDef[],
    equipment: readonly EquipmentInstance[] = [],
  ): Diagnostic[] {
    const probe = new AlarmEngine(
      { classes: {}, alarms: [] },
      { tags, equipment, host: { readTag: () => undefined } },
    );
    return probe.#build(file).diagnostics;
  }

  get file(): AlarmsFile {
    return this.#file;
  }

  get simMs(): number {
    return this.#simMs;
  }

  /**
   * Thay định nghĩa (reload file khi đang mở): compile lỗi → giữ bản
   * cũ nguyên trạng + trả diagnostics; đạt → giữ trạng thái runtime
   * của alarm còn tồn tại, alarm mới bắt đầu normal, alarm bị xóa bỏ.
   */
  replace(file: AlarmsFile): Diagnostic[] {
    const built = this.#build(file);
    if (built.diagnostics.length > 0) return built.diagnostics;
    const old = new Map(this.#runtimes.map((r) => [r.def.id, r]));
    for (const rt of built.runtimes) {
      const prev = old.get(rt.def.id);
      if (prev !== undefined) {
        rt.state = prev.state;
        rt.condition = prev.condition;
        rt.suppressed = prev.suppressed;
        rt.onSinceMs = prev.onSinceMs;
        rt.offSinceMs = prev.offSinceMs;
        rt.activeSinceMs = prev.activeSinceMs;
        rt.shelvedUntilMs = prev.shelvedUntilMs;
        rt.deferred = prev.deferred;
        rt.lastValue = prev.lastValue;
        rt.prevRate = prev.prevRate;
      }
    }
    this.#file = file;
    this.#runtimes = built.runtimes;
    return [];
  }

  #build(file: AlarmsFile): { runtimes: Runtime[]; diagnostics: Diagnostic[] } {
    const diagnostics: Diagnostic[] = [];
    const tagMap: Record<
      string,
      { type: 'bool' | 'number' | 'string'; area: TagDef['area']; scaling?: Scaling }
    > = {};
    for (const t of this.#tags) {
      const scaling = t.signal?.scaling;
      tagMap[t.name] = {
        type: t.type === 'Bool' ? 'bool' : t.type === 'String' ? 'string' : 'number',
        area: t.area,
        ...(scaling !== undefined ? { scaling } : {}),
      };
    }
    const roles: Record<string, string> = {};
    for (const inst of this.#equipment) {
      for (const [role, tag] of Object.entries(inst.signals ?? {})) {
        roles[`${inst.id}.${role}`] = tag;
      }
    }
    const resolver = createMapResolver({
      tags: tagMap,
      roles,
      obs: {},
      alarms: file.alarms.map((a) => a.id),
    });
    const runtimes: Runtime[] = [];
    const seenIds = new Set<string>();
    for (const def of file.alarms) {
      // File dựng trong code (commit gợi ý) không qua schema YAML nên
      // validate phải tự chặn id sai/trùng + lớp lạ — nếu không, file
      // ghi ra sẽ không parse lại được ở lần mở sau (gate P6.4.1).
      if (!ALARM_ID_RE.test(def.id)) {
        diagnostics.push(
          diag('ALM-E001', 'error', `id alarm '${def.id}' không hợp lệ`, undefined, ALM_CATALOG.get('ALM-E001')?.hint),
        );
        continue;
      }
      if (seenIds.has(def.id.toLowerCase())) {
        diagnostics.push(
          diag('ALM-E002', 'error', `trùng id alarm '${def.id}' (so không phân biệt hoa/thường)`, undefined, ALM_CATALOG.get('ALM-E002')?.hint),
        );
        continue;
      }
      seenIds.add(def.id.toLowerCase());
      if (file.classes[def.class] === undefined) {
        diagnostics.push(
          diag('ALM-E002', 'error', `alarm ${def.id} tham chiếu lớp '${def.class}' không khai trong classes`, undefined, ALM_CATALOG.get('ALM-E002')?.hint),
        );
        continue;
      }
      const wantBool = def.type === 'discrete' || def.type === 'expr';
      const src = compileExpr(def.source, resolver, 'alarms/alarms.yaml');
      if (!src.ok) {
        for (const d of src.diagnostics) {
          const hint = ALM_CATALOG.get('ALM-E003')?.hint;
          diagnostics.push({
            ...d,
            code: 'ALM-E003',
            message: `alarm ${def.id} source '${def.source}': ${d.message}`,
            ...(hint !== undefined ? { hint } : {}),
          });
        }
        continue;
      }
      if ((src.compiled.type === 'bool') !== wantBool) {
        diagnostics.push(
          diag(
            'ALM-E003',
            'error',
            `alarm ${def.id} loại ${def.type} cần source ra ${wantBool ? 'boolean' : 'số'}, '${def.source}' ra ${src.compiled.type}`,
            undefined,
            ALM_CATALOG.get('ALM-E003')?.hint,
          ),
        );
        continue;
      }
      let suppress: CompiledExpr | undefined;
      if (def.suppressWhen !== undefined) {
        const sup = compileExpr(def.suppressWhen, resolver, 'alarms/alarms.yaml');
        if (!sup.ok || sup.compiled.type !== 'bool') {
          const msgs = sup.ok
            ? [`ra ${sup.compiled.type}, cần boolean`]
            : sup.diagnostics.map((d) => d.message);
          for (const m of msgs) {
            diagnostics.push(
              diag(
                'ALM-E003',
                'error',
                `alarm ${def.id} suppressWhen '${def.suppressWhen}': ${m}`,
                undefined,
                ALM_CATALOG.get('ALM-E003')?.hint,
              ),
            );
          }
          continue;
        }
        suppress = sup.compiled;
      }
      if (def.ackWriteTag !== undefined) {
        const tag = this.#tags.find((t) => t.name === def.ackWriteTag);
        if (tag === undefined || tag.type !== 'Bool') {
          diagnostics.push(
            diag(
              'ALM-E004',
              'error',
              tag === undefined
                ? `alarm ${def.id} ackWriteTag '${def.ackWriteTag}' không có trong catalog tag`
                : `alarm ${def.id} ackWriteTag '${def.ackWriteTag}' kiểu ${tag.type}, cần Bool`,
              undefined,
              ALM_CATALOG.get('ALM-E004')?.hint,
            ),
          );
          continue;
        }
      }
      runtimes.push({
        def,
        source: src.compiled,
        suppress,
        state: 'normal',
        condition: false,
        suppressed: false,
        onSinceMs: null,
        offSinceMs: null,
        activeSinceMs: null,
        shelvedUntilMs: null,
        deferred: null,
        lastValue: null,
        prevRate: null,
      });
    }
    // @ALM trong source/suppressWhen: tự tham chiếu/vòng phụ thuộc là
    // lỗi ALM-E003 (giá trị sẽ phụ thuộc thứ tự khai báo — sai lặng).
    const deps = new Map<string, string[]>();
    for (const rt of runtimes) {
      const refs = [...rt.source.refs, ...(rt.suppress?.refs ?? [])]
        .filter((r) => r.route === 'alarm')
        .map((r) => r.name.slice('@ALM:'.length, r.name.lastIndexOf('.')));
      deps.set(rt.def.id, refs);
    }
    for (const rt of runtimes) {
      const seen = new Set<string>();
      const stack = [...(deps.get(rt.def.id) ?? [])];
      let cycle: string | undefined;
      while (stack.length > 0) {
        const cur = stack.pop() as string;
        if (cur === rt.def.id) {
          cycle = cur;
          break;
        }
        if (seen.has(cur)) continue;
        seen.add(cur);
        stack.push(...(deps.get(cur) ?? []));
      }
      if (cycle !== undefined) {
        diagnostics.push(
          diag(
            'ALM-E003',
            'error',
            `alarm ${rt.def.id} tham chiếu @ALM vòng tròn (tới chính nó qua ${cycle}) — bỏ vòng phụ thuộc trong source/suppressWhen`,
            undefined,
            ALM_CATALOG.get('ALM-E003')?.hint,
          ),
        );
      }
    }
    return { runtimes, diagnostics };
  }

  #eval(compiled: CompiledExpr, simMs: number): TagValue {
    const values = compiled.refs.map((ref) => {
      if (ref.route === 'alarm') {
        // @ALM:<id>.<field>: đọc trạng thái hiện hành của alarm đích
        // (đã xử lý trong bước này nếu khai trước — tất định theo thứ
        // tự khai báo; vòng phụ thuộc đã bị chặn lúc build).
        const body = ref.name.slice('@ALM:'.length);
        const dot = body.lastIndexOf('.');
        const target = this.#runtimes.find((r) => r.def.id === body.slice(0, dot));
        const v =
          target === undefined
            ? undefined
            : alarmExprValue(
                {
                  state: target.state,
                  condition: target.condition,
                  suppressed: target.suppressed,
                  shelvedUntilMs: target.shelvedUntilMs,
                },
                body.slice(dot + 1),
              );
        return v ?? (ref.type === 'bool' ? false : ref.type === 'string' ? 'normal' : 0);
      }
      let name = ref.name;
      if (name.startsWith('$')) {
        const key = name.slice(1);
        const inst = this.#equipment.find((e) => key.startsWith(`${e.id}.`));
        const role = inst === undefined ? undefined : key.slice(inst.id.length + 1);
        name = (inst !== undefined && role !== undefined ? inst.signals?.[role] : undefined) ?? name;
      }
      const v = this.#host.readTag(name);
      return v ?? (ref.type === 'bool' ? false : ref.type === 'string' ? '' : 0);
    });
    const out = compiled.evaluate({ nowMs: simMs, values });
    compiled.commit(simMs);
    return out;
  }

  #emit(event: AlarmEvent): void {
    this.#queue.push(event);
    this.#host.onEvent?.(event);
  }

  drainEvents(): AlarmEvent[] {
    const out = this.#queue;
    this.#queue = [];
    return out;
  }

  views(): AlarmView[] {
    return this.#runtimes.map((rt) => ({
      id: rt.def.id,
      state: rt.state,
      condition: rt.condition,
      suppressed: rt.suppressed,
      shelvedUntilMs: rt.shelvedUntilMs,
      activeSinceMs: rt.activeSinceMs,
      lastValue: rt.lastValue,
      type: rt.def.type,
      class: rt.def.class,
      priority: alarmPriority(this.#file, rt.def),
      message: rt.def.message,
      ackRequired: rt.def.ack === 'required',
      shelvable: rt.def.shelvable,
      ...(rt.def.equipment !== undefined ? { equipment: rt.def.equipment } : {}),
      ...(rt.def.unit !== undefined ? { unit: rt.def.unit } : {}),
      ...(rt.def.limit !== undefined ? { limit: rt.def.limit } : {}),
    }));
  }

  stateOf(id: string): AlarmState | undefined {
    return this.#runtimes.find((r) => r.def.id === id)?.state;
  }

  counts(): { activeUnack: number; activeAck: number; clearedUnack: number; shelved: number; suppressed: number } {
    const c = { activeUnack: 0, activeAck: 0, clearedUnack: 0, shelved: 0, suppressed: 0 };
    for (const rt of this.#runtimes) {
      if (rt.state === 'active-unack') c.activeUnack += 1;
      else if (rt.state === 'active-ack') c.activeAck += 1;
      else if (rt.state === 'cleared-unack') c.clearedUnack += 1;
      if (rt.shelvedUntilMs !== null) c.shelved += 1;
      if (rt.suppressed) c.suppressed += 1;
    }
    return c;
  }

  #runtime(id: string): Runtime {
    const rt = this.#runtimes.find((r) => r.def.id === id);
    if (rt === undefined) throw almError('ALM-E007', `alarm '${id}' không tồn tại`);
    return rt;
  }

  ack(id: string, actor: string, role: Role): { event: AlarmEvent; diagnostics: Diagnostic[] } {
    const rt = this.#runtime(id);
    if (rt.state !== 'active-unack' && rt.state !== 'cleared-unack') {
      throw almError(
        'ALM-E006',
        `alarm ${id} đang ${rt.state}, chỉ ack được active-unack/cleared-unack`,
      );
    }
    const from = rt.state;
    const returned = from === 'cleared-unack';
    rt.state = returned ? 'normal' : 'active-ack';
    if (returned) rt.activeSinceMs = null;
    const event: AlarmEvent = {
      alarmId: id,
      kind: returned ? 'returned' : 'acknowledged',
      fromState: from,
      toState: rt.state,
      simMs: this.#simMs,
      actor,
      role,
    };
    this.#emit(event);
    const diagnostics: Diagnostic[] = [];
    if (rt.def.ackWriteTag !== undefined && this.#host.writeTag === undefined) {
      diagnostics.push(
        diag(
          'ALM-W002',
          'warning',
          `alarm ${id}: host không cấp writeTag nên ackWriteTag '${rt.def.ackWriteTag}' chưa được ghi`,
          undefined,
          ALM_CATALOG.get('ALM-W002')?.hint,
        ),
      );
    }
    if (rt.def.ackWriteTag !== undefined && this.#host.writeTag !== undefined) {
      try {
        this.#host.writeTag(rt.def.ackWriteTag, true);
      } catch (err) {
        diagnostics.push(
          diag(
            'ALM-W002',
            'warning',
            `alarm ${id}: ghi ackWriteTag '${rt.def.ackWriteTag}' thất bại: ${err instanceof Error ? err.message : String(err)}`,
            undefined,
            ALM_CATALOG.get('ALM-W002')?.hint,
          ),
        );
      }
    }
    return { event, diagnostics };
  }

  shelve(id: string, durationMs: number, actor: string, role: Role): AlarmEvent {
    const rt = this.#runtime(id);
    if (!rt.def.shelvable) {
      throw almError('ALM-E005', `alarm ${id} không khai shelvable: true, không shelve được`);
    }
    if (!Number.isInteger(durationMs) || durationMs <= 0) {
      throw almError('ALM-E005', `shelve alarm ${id}: thời hạn ${String(durationMs)}ms phải là số nguyên dương`);
    }
    rt.shelvedUntilMs = this.#simMs + durationMs;
    const event: AlarmEvent = {
      alarmId: id,
      kind: 'shelved',
      fromState: rt.state,
      toState: rt.state,
      simMs: this.#simMs,
      actor,
      role,
      detail: `shelvedUntilMs=${String(rt.shelvedUntilMs)}`,
    };
    this.#emit(event);
    return event;
  }

  unshelve(id: string, actor: string, role: Role): AlarmEvent {
    const rt = this.#runtime(id);
    if (rt.shelvedUntilMs === null) {
      throw almError('ALM-E005', `alarm ${id} không đang shelve`);
    }
    return this.#doUnshelve(rt, this.#simMs, actor, role);
  }

  #doUnshelve(rt: Runtime, simMs: number, actor?: string, role?: Role): AlarmEvent {
    rt.shelvedUntilMs = null;
    const event: AlarmEvent = {
      alarmId: rt.def.id,
      kind: 'unshelved',
      fromState: rt.state,
      toState: rt.state,
      simMs,
      ...(actor !== undefined ? { actor } : {}),
      ...(role !== undefined ? { role } : {}),
    };
    this.#emit(event);
    // Đang suppress thì không kích hoạt/xóa mới (plan mục 4): giữ
    // deferred, hết suppress bước step sẽ phát transition đã chờ.
    if (rt.suppressed) return event;
    if (rt.deferred === 'activate' && rt.condition) this.#activate(rt, simMs);
    else if (rt.deferred === 'clear' && !rt.condition) this.#clear(rt, simMs);
    rt.deferred = null;
    return event;
  }

  #activate(rt: Runtime, simMs: number): void {
    const from = rt.state;
    rt.state = rt.def.ack === 'none' ? 'active-ack' : 'active-unack';
    rt.activeSinceMs = simMs;
    rt.onSinceMs = null;
    rt.offSinceMs = null;
    this.#emit({
      alarmId: rt.def.id,
      kind: 'activated',
      fromState: from,
      toState: rt.state,
      simMs,
      ...(rt.lastValue !== null ? { value: rt.lastValue } : {}),
    });
  }

  #clear(rt: Runtime, simMs: number): void {
    const from = rt.state;
    rt.state = from === 'active-unack' && rt.def.ack === 'required' ? 'cleared-unack' : 'normal';
    if (rt.state === 'normal') rt.activeSinceMs = null;
    rt.offSinceMs = null;
    rt.onSinceMs = null;
    this.#emit({
      alarmId: rt.def.id,
      kind: 'cleared',
      fromState: from,
      toState: rt.state,
      simMs,
      ...(rt.lastValue !== null ? { value: rt.lastValue } : {}),
    });
  }

  /** Điều kiện sau deadband hysteresis; cập nhật lastValue/rate sample. */
  #condition(rt: Runtime, raw: TagValue, simMs: number): boolean {
    const def = rt.def;
    if (def.type === 'discrete' || def.type === 'expr') {
      const v = raw === true;
      rt.lastValue = v;
      return def.type === 'discrete' ? v === (def.discreteValue ?? true) : v;
    }
    const value = typeof raw === 'number' ? raw : 0;
    rt.lastValue = value;
    const limit = def.limit as number;
    let metric = value;
    if (def.type === 'deviation') metric = Math.abs(value - (def.setpoint as number));
    if (def.type === 'rate') {
      const prev = rt.prevRate;
      rt.prevRate = { value, simMs };
      if (prev === null || simMs <= prev.simMs) return rt.condition;
      metric = Math.abs(value - prev.value) / ((simMs - prev.simMs) / 1000);
      rt.lastValue = metric;
    }
    if (def.type === 'low' || def.type === 'lowLow') {
      if (!rt.condition) return metric < limit;
      return metric < limit + def.deadband;
    }
    if (!rt.condition) return metric > limit;
    return metric > limit - def.deadband;
  }

  step(simTimeMs: number, dtMs: number): void {
    if (dtMs < 0) throw almError('ALM-E001', `bước alarm dtMs âm (${String(dtMs)})`);
    this.#simMs = simTimeMs;
    for (const rt of this.#runtimes) {
      const raw = this.#eval(rt.source, simTimeMs);
      if (rt.suppress !== undefined) {
        const suppressed = this.#eval(rt.suppress, simTimeMs) === true;
        if (suppressed !== rt.suppressed) {
          rt.suppressed = suppressed;
          rt.onSinceMs = null;
          rt.offSinceMs = null;
          this.#emit({
            alarmId: rt.def.id,
            kind: suppressed ? 'suppressed' : 'unsuppressed',
            fromState: rt.state,
            toState: rt.state,
            simMs: simTimeMs,
          });
        }
        if (suppressed) {
          rt.lastValue =
            typeof raw === 'number' || typeof raw === 'boolean' ? raw : rt.lastValue;
          // Shelve hết hạn trong lúc suppress: vẫn unshelve đúng hạn
          // nhưng transition deferred chờ hết suppress (không kích
          // hoạt mới khi đang suppress).
          if (rt.shelvedUntilMs !== null && simTimeMs >= rt.shelvedUntilMs) {
            this.#doUnshelve(rt, simTimeMs);
          }
          continue;
        }
      }
      // Đánh giá điều kiện của bước này TRƯỚC khi xử lý shelve hết
      // hạn: hết hạn đúng bước điều kiện đã mất thì không phát
      // activated+cleared giả từ condition cũ (gate P6.4.1).
      rt.condition = this.#condition(rt, raw, simTimeMs);
      if (rt.shelvedUntilMs !== null && simTimeMs >= rt.shelvedUntilMs) {
        this.#doUnshelve(rt, simTimeMs);
      } else if (rt.deferred !== null && rt.shelvedUntilMs === null) {
        // Deferred còn lại sau unshelve-trong-suppress, nay hết
        // suppress: phát transition đã chờ đủ delay khi shelve.
        const deferred = rt.deferred;
        rt.deferred = null;
        if (deferred === 'activate' && rt.condition) this.#activate(rt, simTimeMs);
        else if (deferred === 'clear' && !rt.condition) this.#clear(rt, simTimeMs);
      }
      const shelved = rt.shelvedUntilMs !== null;
      if (rt.condition && (rt.state === 'normal' || rt.state === 'cleared-unack')) {
        rt.offSinceMs = null;
        if (rt.onSinceMs === null) rt.onSinceMs = simTimeMs;
        if (simTimeMs - rt.onSinceMs >= rt.def.onDelayMs) {
          if (shelved) rt.deferred = 'activate';
          else this.#activate(rt, simTimeMs);
        }
      } else if (!rt.condition && (rt.state === 'active-unack' || rt.state === 'active-ack')) {
        rt.onSinceMs = null;
        if (rt.offSinceMs === null) rt.offSinceMs = simTimeMs;
        if (simTimeMs - rt.offSinceMs >= rt.def.offDelayMs) {
          if (shelved) rt.deferred = 'clear';
          else this.#clear(rt, simTimeMs);
        }
      } else {
        if (!rt.condition) {
          rt.onSinceMs = null;
          if (rt.deferred === 'activate') rt.deferred = null;
        } else {
          rt.offSinceMs = null;
          if (rt.deferred === 'clear') rt.deferred = null;
        }
      }
    }
  }

  reset(): void {
    this.#simMs = 0;
    this.#queue = [];
    for (const rt of this.#runtimes) {
      rt.state = 'normal';
      rt.condition = false;
      rt.suppressed = false;
      rt.onSinceMs = null;
      rt.offSinceMs = null;
      rt.activeSinceMs = null;
      rt.shelvedUntilMs = null;
      rt.deferred = null;
      rt.lastValue = null;
      rt.prevRate = null;
      rt.source.reset();
      rt.suppress?.reset();
    }
  }

  snapshot(): unknown {
    return {
      version: 1,
      simMs: this.#simMs,
      alarms: Object.fromEntries(
        this.#runtimes.map((rt) => [
          rt.def.id,
          {
            state: rt.state,
            condition: rt.condition,
            suppressed: rt.suppressed,
            onSinceMs: rt.onSinceMs,
            offSinceMs: rt.offSinceMs,
            activeSinceMs: rt.activeSinceMs,
            shelvedUntilMs: rt.shelvedUntilMs,
            deferred: rt.deferred,
            lastValue: rt.lastValue,
            prevRate: rt.prevRate,
          },
        ]),
      ),
    };
  }

  restore(s: unknown): void {
    // Validate chặt trước khi chạm runtime: snapshot hỏng (state lạ,
    // simMs âm, kiểu sai) phải lỗi ồn ào, không nhận lặng thành trạng
    // thái không tồn tại (gate P6.4.1). Lỗi → engine giữ nguyên.
    const bad = (why: string): AlarmError =>
      almError('ALM-E001', `snapshot alarm engine không đúng định dạng version 1: ${why}`);
    if (typeof s !== 'object' || s === null) throw bad('không phải object');
    const snap = s as { version?: unknown; simMs?: unknown; alarms?: unknown };
    if (snap.version !== 1) throw bad('version khác 1');
    if (typeof snap.simMs !== 'number' || !Number.isFinite(snap.simMs) || snap.simMs < 0) {
      throw bad('simMs phải là số hữu hạn >= 0');
    }
    if (typeof snap.alarms !== 'object' || snap.alarms === null || Array.isArray(snap.alarms)) {
      throw bad('alarms phải là object');
    }
    const alarms = snap.alarms as Record<string, unknown>;
    const states: readonly string[] = ['normal', 'active-unack', 'active-ack', 'cleared-unack'];
    const numOrNull = (v: unknown): v is number | null =>
      v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);
    type Saved = {
      state: AlarmState; condition: boolean; suppressed: boolean;
      onSinceMs: number | null; offSinceMs: number | null;
      activeSinceMs: number | null; shelvedUntilMs: number | null;
      deferred: 'activate' | 'clear' | null;
      lastValue: number | boolean | null;
      prevRate: { value: number; simMs: number } | null;
    };
    const parsed = new Map<string, Saved>();
    for (const [id, rawSaved] of Object.entries(alarms)) {
      if (!this.#runtimes.some((r) => r.def.id === id)) {
        throw almError('ALM-E007', `snapshot chứa alarm '${id}' không có trong định nghĩa hiện tại`);
      }
      if (typeof rawSaved !== 'object' || rawSaved === null) throw bad(`alarm ${id} không phải object`);
      const v = rawSaved as Record<string, unknown>;
      if (typeof v['state'] !== 'string' || !states.includes(v['state'])) throw bad(`alarm ${id} state lạ`);
      if (typeof v['condition'] !== 'boolean' || typeof v['suppressed'] !== 'boolean') {
        throw bad(`alarm ${id} condition/suppressed phải boolean`);
      }
      for (const k of ['onSinceMs', 'offSinceMs', 'activeSinceMs', 'shelvedUntilMs'] as const) {
        if (!numOrNull(v[k])) throw bad(`alarm ${id} ${k} phải là số >= 0 hoặc null`);
      }
      if (v['deferred'] !== null && v['deferred'] !== 'activate' && v['deferred'] !== 'clear') {
        throw bad(`alarm ${id} deferred lạ`);
      }
      const lastValue = v['lastValue'];
      if (lastValue !== null && typeof lastValue !== 'boolean' &&
          !(typeof lastValue === 'number' && Number.isFinite(lastValue))) {
        throw bad(`alarm ${id} lastValue sai kiểu`);
      }
      const prevRate = v['prevRate'];
      let prevRateParsed: Saved['prevRate'] = null;
      if (prevRate !== null) {
        if (typeof prevRate !== 'object') throw bad(`alarm ${id} prevRate sai kiểu`);
        const pr = prevRate as Record<string, unknown>;
        if (typeof pr['value'] !== 'number' || !Number.isFinite(pr['value']) ||
            typeof pr['simMs'] !== 'number' || !Number.isFinite(pr['simMs']) || pr['simMs'] < 0) {
          throw bad(`alarm ${id} prevRate sai kiểu`);
        }
        prevRateParsed = { value: pr['value'], simMs: pr['simMs'] };
      }
      parsed.set(id, {
        state: v['state'] as AlarmState,
        condition: v['condition'],
        suppressed: v['suppressed'],
        onSinceMs: v['onSinceMs'] as number | null,
        offSinceMs: v['offSinceMs'] as number | null,
        activeSinceMs: v['activeSinceMs'] as number | null,
        shelvedUntilMs: v['shelvedUntilMs'] as number | null,
        deferred: v['deferred'],
        lastValue,
        prevRate: prevRateParsed,
      });
    }
    this.reset();
    this.#simMs = snap.simMs;
    for (const rt of this.#runtimes) {
      const saved = parsed.get(rt.def.id);
      if (saved === undefined) continue;
      rt.state = saved.state;
      rt.condition = saved.condition;
      rt.suppressed = saved.suppressed;
      rt.onSinceMs = saved.onSinceMs;
      rt.offSinceMs = saved.offSinceMs;
      rt.activeSinceMs = saved.activeSinceMs;
      rt.shelvedUntilMs = saved.shelvedUntilMs;
      rt.deferred = saved.deferred;
      rt.lastValue = saved.lastValue;
      rt.prevRate = saved.prevRate;
    }
  }
}
