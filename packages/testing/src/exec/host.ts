// TestHost — @vcs/testing (M3 §6.1–§6.2, P3.3; AMENDMENTS E1, OQ-406).
// Cầu nối duy nhất giữa executor và mô phỏng: executor không chạm TagDB /
// orchestrator / PlantEngine trực tiếp (M3 §12.4 #10).
//
// Định tuyến (E1): I/Q → TagDB (nhanh); M/DB → ControllerIntrospection
// (chậm — đọc 1 lần/pha/tag được tham chiếu, cache theo pha: pha hành động
// ở đầu bước và pha quan sát ở cuối bước là hai thời điểm khác nhau của mô
// phỏng — đọc trước scan và đọc sau scan phải thấy hai giá trị khác nhau,
// nhưng mọi biểu thức trong cùng một pha thấy cùng một giá trị, tất định);
// @EQ.obs → PlantEngine.getObservable (tức thời, đơn vị kỹ thuật).
//
// Ghi từ test: `checkWrite('test')` + `post()` (tag free, hiệu lực cùng
// bước — drain sau beforeExternals, trước pha plant); tag plant-owned →
// lỗi E010; tag controller-owned → lỗi E011; tag M/DB → `controller.write`
// ngay ở đầu bước. `force`/`controller` đi qua ControllerIntrospection.
//
// Quyết định tier B (P3.3, xem packages/testing/AGENTS.md):
// - `resetAll()` của host = `orchestrator.resetAll()` + `startControllers()`
//   (khớp mô tả §6.1 "PLC reset+start"; `resetAll()` thô của orchestrator
//   để PLC ở STOP vì SoftPlc.reset là cold reset).
// - `snapshotAll()`/`restoreAll()` drain hộp thư trước (`applyInbox`) để
//   không ném SIM-E003 khi `set` (qua post) và checkpoint/restore nằm cùng
//   bước; restore sau khi drain nên `set` trước đó bị checkpoint ghi đè
//   đúng thứ tự chương trình.
// - `controller: {action: reset}` = component.reset() rồi start() lại (nếu
//   introspectable) để controller kết thúc ở RUN.
// - Đọc tag chậm thử các controller introspectable theo thứ tự đăng ký,
//   controller đầu tiên đọc được thì thắng; không controller nào đọc được →
//   lỗi E001 (kỳ vọng ERROR, không FAIL).

import type {
  ControllerAdapter,
  ControllerIntrospection,
  SimSnapshot,
  SimulationBundle,
  SimulationOrchestrator,
  StepHooks,
  TagDB,
} from '@vcs/kernel';
import { isIntrospectable } from '@vcs/kernel';
import type { PlantEngine } from '@vcs/plant';
import {
  diag,
  TS_CATALOG,
  type Diagnostic,
  type FaultInfo,
  type FaultRequest,
  type SourceSpec,
  type TagValue,
} from '@vcs/schemas';
import type { ExprType } from '@vcs/expr';
import type { CompiledExpr, ExprRef } from '@vcs/expr';
import {
  createMapResolver,
  type ExprResolver,
  type ResolvedTagInfo,
} from '@vcs/expr';

/** Lỗi host mang theo Diagnostic (executor đổi thành test ERROR). */
export class TestHostError extends Error {
  readonly diagnostic: Diagnostic;
  constructor(diagnostic: Diagnostic) {
    super(diagnostic.message);
    this.name = 'TestHostError';
    this.diagnostic = diagnostic;
  }
}

function hostDiag(code: string, message: string): Diagnostic {
  return diag(code, 'error', message, undefined, TS_CATALOG.get(code)?.hint);
}

/** Mô tả ngắn một FaultTarget cho thông báo lỗi (tránh stringify object). */
function describeTarget(target: FaultRequest['target']): string {
  if ('fault' in target) return `${target.equipment}:${target.fault}`;
  return `${target.equipment}:${target.signal}:${target.type}`;
}

/** Cầu nối executor ↔ mô phỏng (M3 §6.1–§6.2). */
export interface TestHost {
  readonly stepMs: number;
  readonly seed: number;
  readonly resolver: ExprResolver;
  nowMs(): number;
  setHooks(hooks: StepHooks | undefined): void;
  stepOnce(): void;
  /**
   * C1 (M5 §2 hàng 1): một bước bất đồng bộ — dùng khi `requiresAsync()`
   * (có controller `asyncStep`, vd adapter lockstep PLCSIM ở P5.2).
   */
  stepOnceAsync(): Promise<void>;
  /** C1: true khi sim cần đường async (có controller `asyncStep`). */
  requiresAsync(): boolean;
  applyInbox(): void;
  snapshotAll(): SimSnapshot;
  restoreAll(s: SimSnapshot): void;
  resetAll(): void;
  /**
   * C1 (M5 §6.8, P5.2): reset bất đồng bộ — dùng khi `requiresAsync()`
   * (adapter lockstep có `reset()` trả Promise; `resetAll()` đồng bộ ném
   * SIM-E002 trong trường hợp đó).
   */
  resetAllAsync(): Promise<void>;
  startControllers(): void;
  /** Đầu bước: xóa cache đọc tag chậm của bước trước. */
  beginStep(): void;
  /** Đầu pha quan sát (afterStep): xóa cache để đọc thấy giá trị sau scan. */
  beginObservation(): void;
  /** Đánh giá biểu thức đã biên dịch với giá trị hiện tại (không commit history). */
  evaluate(compiled: CompiledExpr, nowMs: number): TagValue;
  commit(compiled: CompiledExpr, nowMs: number): void;
  /** Đọc một ref theo định tuyến (fast/slow/plant) — cho observed evidence. */
  readRef(ref: ExprRef): TagValue;
  readTagValue(name: string): TagValue;
  /** Ghi từ test (E010/E011 khi vi phạm quyền sở hữu). */
  setTag(name: string, value: TagValue): void;
  /**
   * Kiểm tra `set` mà không ghi (pha compile của executor): tag tồn tại,
   * kiểu giá trị khớp, quyền sở hữu cho phép ghi từ test (E010/E011).
   * `value: undefined` = chỉ kiểm tồn tại + quyền (giá trị là biểu thức,
   * kiểm kiểu tĩnh ở executor).
   */
  checkSet(name: string, value: TagValue | undefined): void;
  /** Lỗi đang có trên plant (cho `clearFault {equipment}`). */
  listFaults(): FaultInfo[];
  injectFault(req: FaultRequest): string;
  applyPreset(equipment: string, name: string): string;
  clearFault(id: string, atMs: number): boolean;
  clearAllFaults(): void;
  setSource(equipment: string, spec: SourceSpec, name?: string): void;
  setManual(equipment: string, value: number | boolean, name?: string): void;
  getObservable(equipment: string, obs: string): TagValue | undefined;
  force(name: string, value: TagValue): void;
  /** P6.2.5: ghi một lần ref M/DB qua introspection (journal plc.write). */
  plcWrite?(ref: string, value: TagValue): void;
  unforce(name: string): void;
  controllerAction(id: string | undefined, action: 'start' | 'stop' | 'reset'): void;
  hasController(id: string): boolean;
  /**
   * Có controller ngoài (kind 'external', M4 §9) không — executor chặn
   * baseline/checkpoint (TS-E040) vì trạng thái PLC ngoài không khôi phục
   * được; isolation reset/none vẫn chạy.
   */
  hasExternalController(): boolean;
  /**
   * C4 (M5 §2 hàng 4, §6.8): có adapter ngoài KHÔNG tất định
   * (`capabilities.deterministic !== true`) không — chỉ với những adapter
   * này TS-E040 mới chặn baseline/checkpoint. Adapter không khai báo
   * capabilities được coi là không tất định (hành vi M4).
   */
  hasNonDeterministicExternal(): boolean;
  /**
   * C4 (M5 §6.8): có adapter ngoài KHÔNG snapshot
   * (`capabilities.snapshot !== true`) không — adapter tất định nhưng
   * không snapshot + isolation baseline → hạ về reset + cảnh báo TS-W031
   * (không chặn). Adapter không khai báo được coi là không snapshot.
   */
  hasSnapshotlessExternal(): boolean;
  /** Controller introspectable (đọc/ghi/force M/DB) theo thứ tự đăng ký. */
  introspectableControllers(): (ControllerAdapter & ControllerIntrospection)[];
}

export interface OrchestratorHostOptions {
  resolver: ExprResolver;
  /**
   * P6.3.11 equivalence: chỉ controller này được RUN trong host;
   * reset/startControllers không bật lại controller khác (dừng giữ
   * output), bước `controller start/reset` cho phía khác bị chối.
   */
  isolateControllerId?: string;
}

/** `TestHost` trên `SimulationBundle` thật (orchestrator + TagDB + plant). */
export class OrchestratorTestHost implements TestHost {
  readonly stepMs: number;
  readonly seed: number;
  readonly resolver: ExprResolver;
  readonly #sim: SimulationOrchestrator;
  readonly #tags: TagDB;
  readonly #plant: PlantEngine | undefined;
  readonly #controllers: readonly ControllerAdapter[];
  readonly #isolateControllerId: string | undefined;
  /** Cache đọc tag chậm: tag → giá trị trong bước hiện tại. */
  #slowCache = new Map<string, TagValue>();

  constructor(bundle: SimulationBundle, opts: OrchestratorHostOptions) {
    this.#sim = bundle.sim;
    this.#tags = bundle.tags;
    this.stepMs = bundle.project.config.simulation.stepMs;
    this.seed = bundle.project.config.seed;
    this.resolver = opts.resolver;
    this.#controllers = bundle.controllers;
    this.#isolateControllerId = opts.isolateControllerId;
    const plant = bundle.sim.components('plant').find((c) => c.id === 'plant');
    this.#plant = plant as PlantEngine | undefined;
  }

  /** Journal đầu vào test (P6.2.1, nguồn 'test'); tắt = no-op. */
  #record(input: Parameters<SimulationOrchestrator['journal']['record']>[0]): void {
    this.#sim.journal.record(input);
  }

  nowMs(): number {
    return this.#sim.clock.nowMs();
  }

  setHooks(hooks: StepHooks | undefined): void {
    this.#sim.setHooks(hooks);
  }

  stepOnce(): void {
    this.#sim.stepOnce();
  }

  async stepOnceAsync(): Promise<void> {
    await this.#sim.stepOnceAsync();
  }

  requiresAsync(): boolean {
    return this.#sim.requiresAsync();
  }

  applyInbox(): void {
    this.#sim.applyInbox();
  }

  snapshotAll(): SimSnapshot {
    this.#sim.applyInbox();
    return this.#sim.snapshotAll();
  }

  restoreAll(s: SimSnapshot): void {
    this.#sim.applyInbox();
    this.#slowCache.clear();
    this.#sim.restoreAll(s, 'test');
  }

  resetAll(): void {
    this.#slowCache.clear();
    this.#sim.resetAll('test');
    this.startControllers();
  }

  async resetAllAsync(): Promise<void> {
    this.#slowCache.clear();
    await this.#sim.resetAllAsync('test');
    this.startControllers();
  }

  startControllers(): void {
    for (const c of this.#controllers) {
      if (!isIntrospectable(c)) continue;
      if (this.#isolateControllerId !== undefined && c.id !== this.#isolateControllerId) {
        if (c.stopHoldOutputs !== undefined) c.stopHoldOutputs();
        else void c.stop();
        continue;
      }
      const wasRunning = c.getDiagnostics().state === 'RUN';
      c.start();
      if (!wasRunning) {
        this.#record({
          kind: 'controller.runstop', source: 'test', applied: 'immediate',
          controller: c.id, action: 'run',
        });
      }
    }
  }

  introspectableControllers(): (ControllerAdapter & ControllerIntrospection)[] {
    return this.#controllers.filter((c): c is ControllerAdapter & ControllerIntrospection =>
      isIntrospectable(c),
    );
  }

  hasController(id: string): boolean {
    return this.#controllers.some((c) => c.id === id);
  }

  hasExternalController(): boolean {
    return this.#controllers.some((c) => c.kind === 'external');
  }

  hasNonDeterministicExternal(): boolean {
    return this.#controllers.some(
      (c) => c.kind === 'external' && c.capabilities?.deterministic !== true,
    );
  }

  hasSnapshotlessExternal(): boolean {
    return this.#controllers.some(
      (c) => c.kind === 'external' && c.capabilities?.snapshot !== true,
    );
  }

  beginStep(): void {
    this.#slowCache.clear();
  }

  beginObservation(): void {
    this.#slowCache.clear();
  }

  evaluate(compiled: CompiledExpr, nowMs: number): TagValue {
    const values: TagValue[] = new Array<TagValue>(compiled.refs.length);
    for (let i = 0; i < compiled.refs.length; i += 1) {
      values[i] = this.readRef(compiled.refs[i] as ExprRef);
    }
    return compiled.evaluate({ nowMs, values });
  }

  commit(compiled: CompiledExpr, nowMs: number): void {
    compiled.commit(nowMs);
  }

  /** Đọc một ref theo định tuyến B1 (fast/slow/plant). */
  readRef(ref: ExprRef): TagValue {
    // Role ref `$EQ.role` chỉ mang tên hiển thị — đổi sang tên tag thật
    // trước khi tra TagDB/introspection (trước P3.6, host tra thẳng
    // '$M01.runFb' nên lỗi TS-E001; chưa test nào chạy live `$EQ.role`).
    let name = ref.name;
    if (name.startsWith('$')) {
      const body = name.slice(1);
      const dot = body.indexOf('.');
      const tag =
        dot < 0 ? undefined : this.resolver.resolveRoleTag(body.slice(0, dot), body.slice(dot + 1));
      if (tag === undefined) {
        throw new TestHostError(
          hostDiag('TS-E001', `role '${name}' chưa gán tag — không đọc được giá trị`),
        );
      }
      name = tag;
    }
    if (ref.route === 'fast') return this.#readFast(name);
    if (ref.route === 'slow') return this.#readSlow(name);
    if (ref.route === 'alarm') return this.#readAlarm(ref.name);
    // plant: tên dạng `@EQ.obs`.
    const body = ref.name.slice(1);
    const dot = body.indexOf('.');
    const equip = dot < 0 ? body : body.slice(0, dot);
    const obs = dot < 0 ? '' : body.slice(dot + 1);
    const v = this.getObservable(equip, obs);
    if (v === undefined) {
      throw new TestHostError(
        hostDiag('TS-E001', `observable '@${equip}.${obs}' không tồn tại trên thiết bị '${equip}'`),
      );
    }
    return v;
  }

  /** `@ALM:<id>.<field>` từ component alarms của bundle (P6.4.2). */
  #readAlarm(refName: string): TagValue {
    const body = refName.slice('@ALM:'.length);
    const dot = body.lastIndexOf('.');
    const id = dot < 0 ? body : body.slice(0, dot);
    const field = dot < 0 ? '' : body.slice(dot + 1);
    const comp = this.#sim.getComponent('alarms') as
      | { views?: () => Array<Record<string, unknown>> }
      | undefined;
    const view = comp?.views?.().find((v) => v['id'] === id);
    if (view === undefined) {
      throw new TestHostError(
        hostDiag('TS-E001', `alarm '${id}' không có trong engine của bundle test (@ALM:${id}.${field}) — kiểm alarms/alarms.yaml và factory có đăng ký alarm engine`),
      );
    }
    const state = String(view['state']);
    switch (field) {
      case 'state':
        return state;
      case 'active':
        return state === 'active-unack' || state === 'active-ack';
      case 'unack':
        return state === 'active-unack' || state === 'cleared-unack';
      case 'condition':
        return view['condition'] === true;
      case 'suppressed':
        return view['suppressed'] === true;
      case 'shelved':
        return view['shelvedUntilMs'] !== null && view['shelvedUntilMs'] !== undefined;
      default:
        throw new TestHostError(hostDiag('TS-E001', `trường alarm '${field}' không tồn tại (@ALM:${id}.${field})`));
    }
  }

  readTagValue(name: string): TagValue {
    const info = this.resolver.resolveTag(name);
    if (info === undefined) {
      throw new TestHostError(hostDiag('TS-E001', `tag '${name}' không tồn tại`));
    }
    return info.area === 'I' || info.area === 'Q' ? this.#readFast(name) : this.#readSlow(name);
  }

  setTag(name: string, value: TagValue): void {
    const info = this.resolver.resolveTag(name);
    if (info === undefined) {
      throw new TestHostError(hostDiag('TS-E001', `tag '${name}' không tồn tại`));
    }
    this.checkSet(name, value);
    if (info.area === 'I' || info.area === 'Q') {
      this.#sim.post({
        label: `test set ${name}=${String(value)}`,
        run: ({ tags }: { tags: TagDB }) => {
          const handle = tags.handle(name);
          if (handle !== undefined) {
            tags.set(handle, value, 'test');
            this.#record({
              kind: 'tag.write', source: 'test', applied: 'step', name, value,
            });
          }
        },
      });
      return;
    }
    this.#setSlow(name, value);
  }

  checkSet(name: string, value: TagValue | undefined): void {
    const info = this.resolver.resolveTag(name);
    if (info === undefined) {
      throw new TestHostError(hostDiag('TS-E001', `tag '${name}' không tồn tại`));
    }
    if (value !== undefined) this.#checkSetValueType(name, value, info);
    if (info.area !== 'I' && info.area !== 'Q') return;
    const h = this.#tags.handle(name);
    if (h === undefined) {
      throw new TestHostError(hostDiag('TS-E001', `tag '${name}' không tồn tại trong TagDB`));
    }
    if (this.#tags.checkWrite(h, 'test') === 'denied') {
      const owner = this.#tags.owner(h);
      if (owner === 'plant') {
        throw new TestHostError(
          hostDiag('TS-E010', `không được set tag '${name}' do plant sở hữu — dùng inject/source thay vì set`),
        );
      }
      throw new TestHostError(
        hostDiag('TS-E011', `không được set tag '${name}' do PLC sở hữu — dùng force để ghi đè từ test`),
      );
    }
  }

  /** Kiểu giá trị phải khớp kiểu tag (executor đã kiểm ở pha compile;
   * đây là phòng thủ cuối trước khi post). */
  #checkSetValueType(name: string, value: TagValue, info: ResolvedTagInfo): void {
    if (info.type === 'bool' && typeof value !== 'boolean') {
      throw new TestHostError(hostDiag('TS-E005', `giá trị set cho tag '${name}' phải là bool`));
    }
    if (info.type === 'number' && typeof value !== 'number') {
      throw new TestHostError(hostDiag('TS-E005', `giá trị set cho tag '${name}' phải là số`));
    }
    if (info.type === 'string' && typeof value !== 'string') {
      throw new TestHostError(hostDiag('TS-E005', `giá trị set cho tag '${name}' phải là chuỗi`));
    }
  }

  listFaults(): FaultInfo[] {
    const plant = this.#plant;
    if (plant === undefined) return [];
    return plant.listFaults();
  }

  injectFault(req: FaultRequest): string {
    const plant = this.#requirePlant(req.target.equipment);
    try {
      const id = plant.injectFault(req);
      this.#record({
        kind: 'fault.inject', source: 'test', applied: 'immediate', request: req,
      });
      return id;
    } catch (err) {
      throw new TestHostError(
        hostDiag('TS-E001', `inject lỗi '${describeTarget(req.target)}' thất bại: ${err instanceof Error ? err.message : String(err)}`),
      );
    }
  }

  applyPreset(equipment: string, name: string): string {
    const plant = this.#requirePlant(equipment);
    try {
      const id = plant.applyPreset(equipment, name);
      this.#record({
        kind: 'fault.preset', source: 'test', applied: 'immediate',
        equipment, preset: name,
      });
      return id;
    } catch (err) {
      throw new TestHostError(
        hostDiag(
          'TS-E001',
          `preset '${name}' của thiết bị '${equipment}' không tồn tại: ${err instanceof Error ? err.message : String(err)}`,
        ),
      );
    }
  }

  clearFault(id: string, atMs: number): boolean {
    const plant = this.#plant;
    if (plant === undefined) return false;
    const ok = plant.clearFault(id, atMs);
    if (ok) {
      this.#record({ kind: 'fault.clear', source: 'test', applied: 'immediate', id });
    }
    return ok;
  }

  clearAllFaults(): void {
    const plant = this.#plant;
    if (plant === undefined) return;
    let cleared = 0;
    for (const f of plant.listFaults()) {
      if (plant.clearFault(f.id)) cleared += 1;
    }
    if (cleared > 0) {
      this.#record({ kind: 'fault.clearAll', source: 'test', applied: 'immediate' });
    }
  }

  setSource(equipment: string, spec: SourceSpec, name?: string): void {
    const plant = this.#requirePlant(equipment);
    try {
      if (name === undefined) plant.setSource(equipment, spec);
      else plant.setSource(equipment, spec, name);
      this.#record({
        kind: 'source.set', source: 'test', applied: 'immediate', equipment, spec,
        ...(name !== undefined ? { name } : {}),
      });
    } catch (err) {
      throw new TestHostError(
        hostDiag('TS-E001', `source của thiết bị '${equipment}' thất bại: ${err instanceof Error ? err.message : String(err)}`),
      );
    }
  }

  setManual(equipment: string, value: number | boolean, name?: string): void {
    const plant = this.#requirePlant(equipment);
    try {
      if (name === undefined) plant.setManual(equipment, value);
      else plant.setManual(equipment, value, name);
      this.#record({
        kind: 'manual.set', source: 'test', applied: 'immediate', equipment, value,
        ...(name !== undefined ? { name } : {}),
      });
    } catch (err) {
      throw new TestHostError(
        hostDiag('TS-E001', `source (manual) của thiết bị '${equipment}' thất bại: ${err instanceof Error ? err.message : String(err)}`),
      );
    }
  }

  getObservable(equipment: string, obs: string): TagValue | undefined {
    const plant = this.#plant;
    if (plant === undefined) return undefined;
    try {
      return plant.getObservable(equipment, obs);
    } catch {
      return undefined;
    }
  }

  force(name: string, value: TagValue): void {
    const errors: string[] = [];
    for (const c of this.introspectableControllers()) {
      try {
        c.force(name, value);
        // Force đổi giá trị controller thấy → xóa cache để lần đọc sau mới.
        this.#slowCache.delete(name);
        this.#record({
          kind: 'force', source: 'test', applied: 'immediate', ref: name, value,
        });
        return;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }
    throw new TestHostError(
      hostDiag(
        'TS-E001',
        `force tag '${name}' thất bại (không controller nào nhận): ${errors.join('; ')}`,
      ),
    );
  }

  plcWrite(ref: string, value: TagValue): void {
    const errors: string[] = [];
    for (const c of this.introspectableControllers()) {
      try {
        c.write(ref, value);
        this.#slowCache.delete(ref);
        this.#record({
          kind: 'plc.write', source: 'test', applied: 'immediate', ref, value,
        });
        return;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }
    throw new TestHostError(
      hostDiag(
        'TS-E001',
        `plcWrite ref '${ref}' thất bại (không controller nào nhận): ${errors.join('; ')}`,
      ),
    );
  }

  unforce(name: string): void {
    for (const c of this.introspectableControllers()) {
      try {
        c.unforce(name);
        this.#slowCache.delete(name);
        this.#record({ kind: 'unforce', source: 'test', applied: 'immediate', ref: name });
        return;
      } catch {
        // thử controller kế
      }
    }
    // unforce tag chưa từng force: SoftPlc.unforce là no-op theo key;
    // controller không nhận → coi như chưa force, không lỗi.
  }

  controllerAction(id: string | undefined, action: 'start' | 'stop' | 'reset'): void {
    let target: ControllerAdapter | undefined;
    if (id !== undefined) {
      target = this.#controllers.find((c) => c.id === id);
      if (target === undefined) {
        throw new TestHostError(hostDiag('TS-E001', `controller '${id}' không tồn tại`));
      }
    } else {
      if (this.#controllers.length === 0) {
        throw new TestHostError(hostDiag('TS-E001', 'không có controller nào trong project'));
      }
      if (this.#controllers.length > 1) {
        throw new TestHostError(
          hostDiag('TS-E001', 'nhiều controller — bước `controller` phải chỉ rõ id'),
        );
      }
      target = this.#controllers[0];
      if (target === undefined) {
        throw new TestHostError(hostDiag('TS-E001', 'không có controller nào trong project'));
      }
    }
    if (
      this.#isolateControllerId !== undefined &&
      target.id !== this.#isolateControllerId &&
      action !== 'stop'
    ) {
      throw new TestHostError(
        hostDiag(
          'TS-E001',
          `host cô lập controller '${this.#isolateControllerId}' (equivalence) — không ${action} '${target.id}'`,
        ),
      );
    }
    if (action === 'start') {
      if (!isIntrospectable(target)) {
        throw new TestHostError(
          hostDiag('TS-E001', `controller '${target.id}' không hỗ trợ start/stop (không introspectable)`),
        );
      }
      target.start();
      this.#record({
        kind: 'controller.runstop', source: 'test', applied: 'immediate',
        controller: target.id, action: 'run',
      });
      return;
    }
    if (action === 'stop') {
      if (!isIntrospectable(target)) {
        throw new TestHostError(
          hostDiag('TS-E001', `controller '${target.id}' không hỗ trợ start/stop (không introspectable)`),
        );
      }
      void target.stop();
      this.#record({
        kind: 'controller.runstop', source: 'test', applied: 'immediate',
        controller: target.id, action: 'stop',
      });
      return;
    }
    // reset = cold reset rồi start lại (về RUN). Executor P3.3 chỉ chạy
    // đồng bộ: controller reset bất đồng bộ → lỗi rõ ràng (runner async ở P3.4).
    const resetResult = target.reset();
    if (resetResult instanceof Promise) {
      throw new TestHostError(
        hostDiag('TS-E001', `controller '${target.id}' reset bất đồng bộ — executor đồng bộ không hỗ trợ`),
      );
    }
    if (isIntrospectable(target)) target.start();
    this.#record({
      kind: 'controller.runstop', source: 'test', applied: 'immediate',
      controller: target.id, action: 'reset',
    });
  }

  #requirePlant(equipment: string): PlantEngine {
    if (this.#plant === undefined) {
      throw new TestHostError(
        hostDiag('TS-E001', `thiết bị '${equipment}' không tồn tại (project không có plant)`),
      );
    }
    return this.#plant;
  }

  #readFast(name: string): TagValue {
    const h = this.#tags.handle(name);
    if (h === undefined) {
      throw new TestHostError(hostDiag('TS-E001', `tag '${name}' không tồn tại trong TagDB`));
    }
    return this.#tags.get(h);
  }

  #readSlow(name: string): TagValue {
    const cached = this.#slowCache.get(name);
    if (cached !== undefined) return cached;
    const errors: string[] = [];
    for (const c of this.introspectableControllers()) {
      try {
        const v = c.read(name);
        this.#slowCache.set(name, v);
        return v;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }
    throw new TestHostError(
      hostDiag(
        'TS-E001',
        `tag '${name}' (M/DB) không đọc được từ controller nào: ${errors.join('; ')}`,
      ),
    );
  }

  #setSlow(name: string, value: TagValue): void {
    const errors: string[] = [];
    for (const c of this.introspectableControllers()) {
      try {
        c.write(name, value);
        // Ghi đổi giá trị controller giữ → xóa cache để lần đọc sau mới.
        this.#slowCache.delete(name);
        this.#record({
          kind: 'tag.write', source: 'test', applied: 'immediate', name, value,
        });
        return;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }
    throw new TestHostError(
      hostDiag(
        'TS-E001',
        `set tag '${name}' (M/DB) thất bại (không controller nào nhận): ${errors.join('; ')}`,
      ),
    );
  }
}

/** Kiểu dữ liệu của một tag theo DataType của schema. */
function exprTypeOfDataType(t: string): ExprType {
  if (t === 'Bool') return 'bool';
  if (t === 'String') return 'string';
  return 'number';
}

/**
 * Dựng ExprResolver từ project của bundle (tag + role từ `signals` của
 * equipment + kiểu observable do caller cung cấp — host không biết model
 * plant, runner/testkit cung cấp bảng kiểu observable).
 */
export function createHostResolver(
  bundle: SimulationBundle,
  obsTypes: Readonly<Record<string, ExprType>>,
  alarmIds?: readonly string[],
): ExprResolver {
  const tags: Record<string, ResolvedTagInfo> = {};
  for (const t of bundle.project.tags) {
    const info: ResolvedTagInfo = {
      type: exprTypeOfDataType(t.type),
      area: t.area,
      ...(t.signal?.scaling !== undefined ? { scaling: t.signal.scaling } : {}),
    };
    tags[t.name] = info;
  }
  const roles: Record<string, string> = {};
  for (const eq of bundle.project.plant ?? []) {
    for (const [role, tag] of Object.entries(eq.signals ?? {})) {
      roles[`${eq.id}.${role}`] = tag;
    }
  }
  // @ALM: id lấy từ engine đã đăng ký trong bundle khi caller không cấp.
  const comp = bundle.sim.getComponent('alarms') as
    | { views?: () => Array<{ id: string }> }
    | undefined;
  const alarms = alarmIds ?? comp?.views?.().map((v) => v.id);
  return createMapResolver({
    tags,
    roles,
    obs: obsTypes,
    ...(alarms !== undefined ? { alarms } : {}),
  });
}
