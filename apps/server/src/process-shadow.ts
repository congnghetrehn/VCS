// Process shadow read-only — @vcs/server (M6 §11.1, P6.5.3 Q2=A,
// docs/plans/P6.5.3.md mục 3.2). SimComponent transient pha
// 'gateways' (sau plant/controllers: đọc tag/observable cùng bước),
// engine process riêng bước theo shadow.stepMs tích lũy dt sim.
// TUYỆT ĐỐI không ghi ngược: constructor chỉ nhận hàm ĐỌC tag/
// observable + catalog + đồ thị hiện tại — không broker.write, không
// journal, không DB, không snapshot sim (transient: snapshot() null,
// restore() mở trục mới, snapshot cũ restore nguyên vẹn). Lỗi/NaN/
// thiếu giá trị/quá trần công việc -> cô lập PRC-W004 dính tới khi
// đồ thị đổi/reset, sim chính chạy tiếp. Chưa modelApproved
// (PRC-W001): probe/trend/alarm/link gợi ý không là bằng chứng FAT.

import type { SimComponent } from '@vcs/kernel';
import {
  MAX_SHADOW_CATCHUP_STEPS,
  MAX_SHADOW_WORK_PER_SIM_STEP,
  ProcessEngine,
  evaluateShadowAlarm,
  resolveShadowTarget,
  validateShadowBindings,
  type CompiledProcessGraph,
  type ShadowAlarmState,
  type ShadowCatalog,
} from '@vcs/process';
import {
  processDiag,
  type Diagnostic,
  type ProcessShadowAlarmDto,
  type ProcessShadowDto,
  type ProcessShadowState,
  type TagValue,
} from '@vcs/schemas';

export interface ProcessShadowCurrent {
  /** Etag process.yaml hiện tại; vắng khi chưa có file. */
  etag?: string;
  graph?: CompiledProcessGraph;
}

export interface ProcessShadowOptions {
  /** Đồ thị đã compile hiện tại (cache phía ProcessService, không I/O). */
  current: () => ProcessShadowCurrent;
  catalog: () => ShadowCatalog;
  /** Chỉ đọc tag. Bool -> 1/0 ở shadow; String/thiếu -> cô lập. */
  readTag: (name: string) => TagValue | undefined;
  /** Chỉ đọc observable thiết bị. */
  readObservable: (equipment: string, key: string) => unknown;
  onDiagnostic?: (d: Diagnostic) => void;
}

const W001 = (): Diagnostic =>
  processDiag(
    'PRC-W001',
    'process shadow chưa modelApproved — probe/trend/alarm/link chỉ gợi ý đọc, không ghi thiết bị/tag/journal, không dùng FAT/training official',
    'plant/process.yaml',
  );

export class ProcessShadow implements SimComponent {
  readonly id = 'process-shadow';
  /** Quan sát viên ngoài trạng thái sim: không vào snapshot (mẫu history P6.4.4). */
  readonly transient = true;

  readonly #opts: ProcessShadowOptions;
  #state: ProcessShadowState = 'absent';
  #engine: ProcessEngine | undefined;
  #graph: CompiledProcessGraph | undefined;
  #graphEtag: string | undefined;
  #startedAtSimMs: number | undefined;
  #lastStepSimMs: number | undefined;
  #stepMs = 100;
  #accumulatorMs = 0;
  #droppedSteps = 0;
  #probe: Record<string, number> = {};
  #outputs: Record<string, number> = {};
  #blockOutputs: Record<string, Record<string, number>> = {};
  #linkSuggestions: ProcessShadowDto['linkSuggestions'] = [];
  #alarmStates = new Map<string, ShadowAlarmState>();
  #alarmValues = new Map<string, number>();
  #trend: Array<{ tMs: number; values: Record<string, number> }> = [];
  #diagnostics: Diagnostic[] = [];

  constructor(opts: ProcessShadowOptions) {
    this.#opts = opts;
  }

  reset(): void {
    this.#engine = undefined;
    this.#graph = undefined;
    this.#graphEtag = undefined;
    this.#state = 'absent';
    this.#startedAtSimMs = undefined;
    this.#lastStepSimMs = undefined;
    this.#accumulatorMs = 0;
    this.#droppedSteps = 0;
    this.#probe = {};
    this.#outputs = {};
    this.#blockOutputs = {};
    this.#linkSuggestions = [];
    this.#alarmStates.clear();
    this.#alarmValues.clear();
    this.#trend = [];
    this.#diagnostics = [];
  }

  /** Transient: không vào snapshot sim; restore mở trục shadow mới. */
  snapshot(): unknown {
    return null;
  }

  restore(): void {
    this.reset();
  }

  #isolate(diagnostics: Diagnostic[], reason: string): void {
    this.#state = 'isolated';
    this.#diagnostics = [
      ...diagnostics,
      processDiag(
        'PRC-W004',
        `process shadow bị cô lập: ${reason} — sim chính/tag/journal/snapshot không bị ảnh hưởng; sửa đồ thị/binding (etag mới) hoặc reset sim để shadow dựng lại`,
        'plant/process.yaml',
      ),
    ];
    for (const d of this.#diagnostics) this.#opts.onDiagnostic?.(d);
  }

  /** Dựng lại engine khi etag đồ thị đổi; trả false khi không chạy được. */
  #rebuild(current: ProcessShadowCurrent, simTimeMs: number): boolean {
    this.#graphEtag = current.etag;
    this.#graph = current.graph;
    this.#engine = undefined;
    this.#accumulatorMs = 0;
    this.#droppedSteps = 0;
    this.#probe = {};
    this.#outputs = {};
    this.#blockOutputs = {};
    this.#linkSuggestions = [];
    this.#alarmStates.clear();
    this.#alarmValues.clear();
    this.#trend = [];
    this.#lastStepSimMs = undefined;
    this.#diagnostics = [];
    const graph = current.graph;
    if (graph === undefined || graph.def.shadow === undefined) {
      this.#state = 'absent';
      this.#startedAtSimMs = undefined;
      return false;
    }
    if (graph.def.shadow.enabled === false) {
      this.#state = 'disabled';
      this.#startedAtSimMs = undefined;
      return false;
    }
    const bindingDiags = validateShadowBindings(graph, this.#opts.catalog());
    if (bindingDiags.some((d) => d.severity === 'error')) {
      this.#startedAtSimMs = simTimeMs;
      this.#isolate(bindingDiags, 'binding shadow/links không hợp lệ theo catalog dự án');
      return false;
    }
    this.#stepMs = graph.def.shadow.stepMs ?? graph.stepMs;
    if (graph.workPerStep > MAX_SHADOW_WORK_PER_SIM_STEP) {
      this.#startedAtSimMs = simTimeMs;
      this.#isolate(
        [
          processDiag(
            'PRC-E006',
            `shadow trọng số công việc ${String(graph.workPerStep)}/bước vượt trần ${String(MAX_SHADOW_WORK_PER_SIM_STEP)}/bước sim`,
            graph.file,
          ),
        ],
        'đồ thị quá nặng cho một bước sim',
      );
      return false;
    }
    this.#engine = new ProcessEngine(graph, { stepMs: this.#stepMs, seed: graph.seed });
    this.#state = 'running';
    this.#startedAtSimMs = simTimeMs;
    return true;
  }

  #targetValue(target: string): number | undefined {
    const graph = this.#graph;
    if (graph === undefined) return undefined;
    const resolved = resolveShadowTarget(graph, target);
    if (resolved === undefined) return undefined;
    return resolved.kind === 'output'
      ? this.#outputs[resolved.name]
      : this.#blockOutputs[resolved.blockId]?.[resolved.output];
  }

  step(simTimeMs: number, dtMs: number): void {
    try {
      this.#stepInner(simTimeMs, dtMs);
    } catch (err) {
      // Cô lập mọi lỗi bất ngờ: shadow không bao giờ làm sập bước sim.
      if (this.#state !== 'isolated') {
        this.#isolate(
          [],
          `lỗi nội bộ shadow (${err instanceof Error ? err.message : String(err)})`,
        );
      }
    }
  }

  #stepInner(simTimeMs: number, dtMs: number): void {
    const current = this.#opts.current();
    if (current.etag !== this.#graphEtag || (current.graph === undefined) !== (this.#graph === undefined)) {
      if (!this.#rebuild(current, simTimeMs)) return;
    }
    if (this.#state !== 'running' || this.#engine === undefined || this.#graph === undefined) {
      return;
    }
    const graph = this.#graph;
    const shadow = graph.def.shadow;
    if (shadow === undefined) return;
    if (!Number.isFinite(dtMs) || !Number.isFinite(simTimeMs)) {
      // dt NaN làm accumulator/droppedSteps NaN vĩnh viễn: shadow
      // chết lặng mà state vẫn running — cô lập tường minh thay vì
      // xuất DTO hỏng (null trong JSON).
      this.#isolate(
        [
          processDiag(
            'PRC-E005',
            `shadow nhận dt/simTime không hữu hạn (dt ${String(dtMs)}ms, sim ${String(simTimeMs)}ms)`,
            graph.file,
          ),
        ],
        'dt bước sim không hữu hạn',
      );
      return;
    }
    this.#accumulatorMs += Math.max(0, dtMs);
    const due = Math.floor(this.#accumulatorMs / this.#stepMs);
    if (due <= 0) return;
    const allowed = Math.max(
      1,
      Math.min(
        MAX_SHADOW_CATCHUP_STEPS,
        Math.floor(MAX_SHADOW_WORK_PER_SIM_STEP / Math.max(1, graph.workPerStep)),
      ),
    );
    const runSteps = Math.min(due, allowed);
    this.#droppedSteps += due - runSteps;
    this.#accumulatorMs -= due * this.#stepMs;

    for (let i = 0; i < runSteps; i += 1) {
      const external: Record<string, number> = {};
      for (const input of graph.declaredInputs) {
        if (input.default !== undefined) external[input.name] = input.default;
      }
      for (const binding of shadow.inputs ?? []) {
        const raw =
          binding.source.kind === 'tag'
            ? this.#opts.readTag(binding.source.tag)
            : this.#opts.readObservable(binding.source.equipment, binding.source.observable);
        const numeric =
          typeof raw === 'boolean' ? (raw ? 1 : 0) : typeof raw === 'number' ? raw : undefined;
        if (numeric === undefined || !Number.isFinite(numeric)) {
          this.#isolate(
            [
              processDiag(
                'PRC-E005',
                `shadow đầu vào '${binding.name}' giá trị không hữu hạn/không phải số (${String(raw)}) tại sim ${String(simTimeMs)}ms`,
                graph.file,
              ),
            ],
            `đầu vào '${binding.name}' hỏng`,
          );
          return;
        }
        const value = numeric * (binding.scale ?? 1) + (binding.offset ?? 0);
        if (!Number.isFinite(value)) {
          this.#isolate(
            [
              processDiag(
                'PRC-E005',
                `shadow đầu vào '${binding.name}' sau scale/offset không hữu hạn tại sim ${String(simTimeMs)}ms`,
                graph.file,
              ),
            ],
            `đầu vào '${binding.name}' tràn sau scale/offset`,
          );
          return;
        }
        external[binding.name] = value;
      }
      const result = this.#engine.step(external);
      if (!result.ok) {
        this.#isolate(result.diagnostics, 'engine process lỗi khi bước shadow');
        return;
      }
      this.#probe = result.probe;
      this.#outputs = result.outputs;
      this.#blockOutputs = result.blockOutputs;
      this.#lastStepSimMs = simTimeMs;
      const suggestions = graph.links.map((link) => ({
        to: link.to,
        from: link.from,
        value: (result.outputs[link.from] ?? 0) * link.scale + link.offset,
      }));
      const badSuggestion = suggestions.find((sg) => !Number.isFinite(sg.value));
      if (badSuggestion !== undefined) {
        // Gợi ý tràn Infinity thành null lặng trong JSON DTO — cô lập
        // như đầu vào tràn, không xuất giá trị hỏng dạng gợi ý.
        this.#isolate(
          [
            processDiag(
              'PRC-E005',
              `shadow link gợi ý '${badSuggestion.from}' -> '${badSuggestion.to}' tràn số không hữu hạn sau scale/offset tại sim ${String(simTimeMs)}ms`,
              graph.file,
            ),
          ],
          `link gợi ý '${badSuggestion.to}' tràn số`,
        );
        return;
      }
      this.#linkSuggestions = suggestions;
      for (const alarm of shadow.alarms ?? []) {
        const value = this.#targetValue(alarm.target);
        if (value !== undefined) {
          this.#alarmValues.set(alarm.id, value);
          this.#alarmStates.set(
            alarm.id,
            evaluateShadowAlarm(
              alarm,
              value,
              this.#alarmStates.get(alarm.id) ?? { active: false },
              simTimeMs,
            ),
          );
        }
      }
      const trendTargets = shadow.trend?.probe ?? graph.outputs.map((o) => o.name);
      const values: Record<string, number> = {};
      for (const target of trendTargets) {
        const value = this.#targetValue(target);
        if (value !== undefined && Number.isFinite(value)) values[target] = value;
      }
      this.#trend.push({ tMs: simTimeMs, values });
      const maxPoints = shadow.trend?.maxPoints ?? 600;
      if (this.#trend.length > maxPoints) {
        this.#trend.splice(0, this.#trend.length - maxPoints);
      }
      const warnings = result.diagnostics.filter((d) => d.severity === 'warning');
      if (warnings.length > 0) this.#diagnostics = warnings;
    }
  }

  dto(): ProcessShadowDto {
    const graph = this.#graph;
    const alarms: ProcessShadowAlarmDto[] = (graph?.def.shadow?.alarms ?? []).map((alarm) => {
      const state = this.#alarmStates.get(alarm.id) ?? { active: false };
      const value = this.#alarmValues.get(alarm.id);
      return {
        id: alarm.id,
        target: alarm.target,
        op: alarm.op,
        threshold: alarm.threshold,
        severity: alarm.severity ?? 'warning',
        active: state.active,
        ...(state.sinceMs !== undefined ? { sinceMs: state.sinceMs } : {}),
        ...(value !== undefined ? { value } : {}),
        ...(alarm.message !== undefined ? { message: alarm.message } : {}),
      };
    });
    return {
      state: this.#state,
      ...(this.#graphEtag !== undefined ? { graphEtag: this.#graphEtag } : {}),
      ...(this.#startedAtSimMs !== undefined
        ? { startedAtSimMs: this.#startedAtSimMs }
        : {}),
      ...(this.#lastStepSimMs !== undefined ? { lastStepSimMs: this.#lastStepSimMs } : {}),
      stepMs: this.#stepMs,
      droppedSteps: this.#droppedSteps,
      probe: { ...this.#probe },
      outputs: { ...this.#outputs },
      linkSuggestions: [...this.#linkSuggestions],
      alarms,
      trend: this.#trend.map((p) => ({ tMs: p.tMs, values: { ...p.values } })),
      diagnostics: [W001(), ...this.#diagnostics],
      readOnly: true,
      modelApproved: false,
    };
  }
}
