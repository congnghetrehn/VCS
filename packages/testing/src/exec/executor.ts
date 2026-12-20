// TestExecutor — @vcs/testing (M3 §4 + §6, P3.3).
// Máy trạng thái §6.3 (READY/WAIT_TIME/WAIT_COND/WAIT_EXP/DONE) chạy trên
// hooks beforeExternals/afterStep của orchestrator — KHÔNG patch
// orchestrator (AMENDMENTS D1). Mọi thời điểm trong kết quả là tương đối
// t = T − T0 (§6.2), trừ startSimMs/endSimMs (tuyệt đối).
//
// Pha compile (trước khi chạy): biên dịch mọi biểu thức (wait until,
// expect, `= expr` trong set/source, `${...}` trong log), kiểm kiểu bool
// cho kỳ vọng (E005), kiểm quyền ghi `set`/`pulse` (E010/E011), kiểm
// restore trỏ tới checkpoint đã tạo trước đó, kiểm trace tags. Lỗi compile
// → test ERROR, không chạy.
//
// Quyết định tier B (P3.3, xem packages/testing/AGENTS.md):
// - `set`/`source` nhận giá trị `"= expr"` (M3 §3.2 dòng 191), đánh giá ở
//   đầu bước (beforeExternals); chuỗi bắt đầu bằng `=` luôn là biểu thức
//   (không có cách viết chuỗi literal bắt đầu bằng `=`).
// - `log` nội suy `${expr}` lúc thực thi; `$$` → ký tự `$` (cùng quy ước
//   escape của macro §3.3); `${` không đóng → lỗi E006.
// - `inject.at` = trễ tương đối từ bước inject (`when: {at:'after'}`);
//   `inject.duration` = tự clear sau chừng ấy ms. Preset không hỗ trợ
//   at/duration → lỗi E006 ở pha compile (applyPreset không có thời gian).
// - `clearFault {id}` không tìm thấy / `{equipment}` không có lỗi nào →
//   StepLog ok:false, test tiếp tục (không ERROR — theo host trả boolean).
// - `clearFault {equipment}` dùng host.listFaults() (id lỗi `F-NNNN` do
//   plant sinh, người viết test không đoán được nên `{id}` ít dùng).
// - Giới hạn maxSimTimeMs/maxWallTimeMs kiểm ở ĐẦU afterStep, trước khi
//   đánh giá monitor: vượt ngân sách là ERROR dù kỳ vọng có thể pass ở
//   chính bước đó (ngân sách là giới hạn cứng).
// - Wait timeout `fail` → test FAIL (mã F001), không phải ERROR.
// - Teardown: `expect` bị bỏ qua (chỉ ghi log), `wait` vẫn chờ nhưng
//   onTimeout ép thành `continue`; lỗi trong teardown → ERROR; giới hạn
//   nổ trong teardown → cắt teardown (không treo suite).
// - Checkpoint/restore: restore tua đồng hồ sim về thời điểm checkpoint;
//   executor tính t = T − T0 lại ở mỗi hook nên monitor quan sát đúng
//   timeline đã tua; pulse đang chờ nhả bị hủy khi restore (thuộc timeline
//   đã tua); checkpoint chỉ sống trong một test.
// - Trace: mục `trace.tags` bắt đầu bằng `@` là observable (lấy mẫu theo
//   kỳ), còn lại là tag (delta).
// - Đồng hồ wall do runner tiêm (P3.4); executor KHÔNG chạm wall clock
//   (AGENTS.md §4 cấm Date.now ở package lõi ngoài allow-list). Không
//   tiêm → không giới hạn wall.
// - `wait: d` bắt đầu ở đầu bước Ta → hành động kế ở đầu bước Ta+d (chính
//   xác khi d chia hết stepMs; không thì ở bước đầu tiên ≥ Ta+d).
// - `wait until` đúng ở cuối T → hành động kế ở đầu T+dt (trễ 1 bước,
//   §6.3). `expect` sau `inject` cùng bước thấy hiệu ứng PLC của bước đó.

import { createHash } from 'node:crypto';
import type { SimSnapshot } from '@vcs/kernel';
import {
  diag,
  TS_CATALOG,
  type Diagnostic,
  type SignalFaultType,
  type SourceSpec,
  type TagValue,
} from '@vcs/schemas';
import { compileExpr, type CompiledExpr } from '@vcs/expr';
import type { LoadedTest } from '../dsl/load.js';
import type { TestConfig, TestExpect, TestStep } from '../dsl/schema.js';
import type { TestHost } from './host.js';
import { TestHostError } from './host.js';
import { createMonitor, type ExpectationMonitor, type MonitorDef } from './monitors.js';
import { TraceStore } from './trace.js';
import type { ExpectationResult, StepLog, TestResult, TestStatus } from './types.js';

function execDiag(code: string, message: string): Diagnostic {
  return diag(code, 'error', message, undefined, TS_CATALOG.get(code)?.hint);
}

export interface TestExecutorOptions {
  host: TestHost;
  /** Config suite (trace + defaults: maxSim/maxWall/warmup). */
  config: TestConfig;
  /** Đồng hồ wall do runner tiêm (P3.4); vắng → không giới hạn wall. */
  wallNow?: (() => number) | undefined;
}

interface SetEntry {
  tag: string;
  value: TagValue | CompiledExpr;
}

type LogPart = { kind: 'text'; text: string } | { kind: 'expr'; compiled: CompiledExpr };

type CompiledCommand =
  | { kind: 'set'; entries: SetEntry[] }
  | { kind: 'pulse'; tag: string; ms: number; value: boolean }
  | {
      kind: 'injectFault';
      equipment: string;
      fault: string;
      at: number | undefined;
      duration: number | undefined;
      params: Record<string, unknown> | undefined;
    }
  | { kind: 'injectPreset'; equipment: string; preset: string }
  | {
      kind: 'injectSignal';
      equipment: string;
      signal: string;
      type: SignalFaultType;
      at: number | undefined;
      duration: number | undefined;
      params: Record<string, unknown> | undefined;
    }
  | { kind: 'clearFault'; mode: 'all' | { id?: string | undefined; equipment?: string | undefined } }
  | {
      kind: 'source';
      equipment: string;
      value: TagValue | CompiledExpr | undefined;
      spec: SourceSpec | undefined;
      /** Named source (silo inflow/outflow — B29). */
      name: string | undefined;
    }
  | { kind: 'force'; entries: { tag: string; value: TagValue }[] }
  | { kind: 'plcWrite'; entries: { ref: string; value: TagValue }[] }
  | { kind: 'unforce'; tags: string[] }
  | { kind: 'controller'; id: string | undefined; action: 'start' | 'stop' | 'reset' }
  | { kind: 'waitMs'; ms: number }
  | { kind: 'waitUntil'; compiled: CompiledExpr; source: string; timeoutMs: number; onTimeout: 'fail' | 'continue' }
  | { kind: 'expect'; defs: MonitorDef[] }
  | { kind: 'checkpoint'; name: string }
  | { kind: 'restore'; name: string }
  | { kind: 'log'; parts: LogPart[] };

interface CompiledTest {
  test: LoadedTest;
  /** setup + steps + expect cấp test (bước expect cuối). */
  commands: CompiledCommand[];
  teardown: CompiledCommand[];
  traceTags: string[];
  traceObs: string[];
}

export type CompileTestResult =
  | { ok: true; compiled: CompiledTest }
  | { ok: false; diagnostics: Diagnostic[] };

type ExecState = 'READY' | 'WAIT_TIME' | 'WAIT_COND' | 'WAIT_EXP' | 'DONE';

interface MonitorRecord {
  monitor: ExpectationMonitor;
  result: ExpectationResult | undefined;
}

interface PendingPulse {
  tag: string;
  /** Thời điểm nhả (sim time tuyệt đối T). */
  releaseAtMs: number;
  /** Giá trị nhả = !giá trị xung. */
  value: boolean;
}

interface RunState {
  test: LoadedTest;
  suite: string;
  T0: number;
  startSimMs: number;
  endSimMs: number;
  state: ExecState;
  pc: number;
  tpc: number;
  commands: CompiledCommand[];
  teardown: CompiledCommand[];
  teardownRunning: boolean;
  resumeAtMs: number;
  waitUntil: CompiledExpr | undefined;
  waitSource: string;
  waitDeadlineMs: number;
  waitTimeoutMs: number;
  waitOnTimeout: 'fail' | 'continue';
  monitors: MonitorRecord[];
  steps: StepLog[];
  checkpoints: Map<string, SimSnapshot>;
  pulses: PendingPulse[];
  evaluated: Set<CompiledExpr>;
  errorDiag: Diagnostic | undefined;
  failDiag: Diagnostic | undefined;
  trace: TraceStore;
  wallStart: number | undefined;
}

export class TestExecutor {
  readonly #host: TestHost;
  readonly #config: TestConfig;
  readonly #wallNow: (() => number) | undefined;
  /** Baseline dùng chung cho cả suite (tạo một lần, lười). */
  #baseline: SimSnapshot | undefined;
  #run: RunState | undefined;
  /** Cảnh báo tích lũy trong lần chạy (vd TS-W031) — runner lấy qua `takeWarnings()`. */
  #warnings: Diagnostic[] = [];

  constructor(opts: TestExecutorOptions) {
    this.#host = opts.host;
    this.#config = opts.config;
    this.#wallNow = opts.wallNow;
  }

  /**
   * Lấy + xóa cảnh báo tích lũy (runner đưa vào `RunWarning[]` mức suite).
   * Không đổi TestResult/schema — cảnh báo sống ở mức lần chạy.
   */
  takeWarnings(): Diagnostic[] {
    const out = this.#warnings;
    this.#warnings = [];
    return out;
  }

  // ---------------------------------------------------------------- compile

  /** Biên dịch test (biểu thức, quyền ghi, checkpoint, trace). Lỗi → ERROR, không chạy. */
  compileTest(test: LoadedTest): CompileTestResult {
    const diags: Diagnostic[] = [];
    const host = this.#host;
    let nextId = test.expect.length + 1;
    const nextExpectId = (): string => `${test.id}#${String(nextId++)}`;

    const compileBool = (source: string, ctx: string): CompiledExpr | undefined => {
      const r = compileExpr(source, host.resolver);
      if (!r.ok) {
        diags.push(...r.diagnostics);
        return undefined;
      }
      if (r.compiled.type !== 'bool') {
        diags.push(
          execDiag('TS-E005', `${ctx}: biểu thức phải là bool, đang là ${r.compiled.type} ('${source}')`),
        );
        return undefined;
      }
      return r.compiled;
    };

    const compileAny = (source: string): CompiledExpr | undefined => {
      const r = compileExpr(source, host.resolver);
      if (!r.ok) {
        diags.push(...r.diagnostics);
        return undefined;
      }
      return r.compiled;
    };

    /** `set` với giá trị literal hoặc `"= expr"` (kiểm kiểu + quyền ở compile). */
    const compileSetValue = (tag: string, v: boolean | number | string): SetEntry | undefined => {
      if (typeof v === 'string' && v.startsWith('=')) {
        const compiled = compileAny(v.slice(1));
        if (compiled === undefined) return undefined;
        const info = host.resolver.resolveTag(tag);
        if (info === undefined) {
          diags.push(execDiag('TS-E001', `tag '${tag}' không tồn tại`));
          return undefined;
        }
        if (compiled.type !== info.type) {
          diags.push(
            execDiag('TS-E005', `set '${tag}': biểu thức kiểu ${compiled.type}, tag kiểu ${info.type}`),
          );
          return undefined;
        }
        try {
          host.checkSet(tag, undefined);
        } catch (err) {
          if (err instanceof TestHostError) {
            diags.push(err.diagnostic);
            return undefined;
          }
          throw err;
        }
        return { tag, value: compiled };
      }
      try {
        host.checkSet(tag, v);
      } catch (err) {
        if (err instanceof TestHostError) {
          diags.push(err.diagnostic);
          return undefined;
        }
        throw err;
      }
      return { tag, value: v };
    };

    const compileExpect = (e: TestExpect, id: string): MonitorDef | undefined => {
      if ('within' in e) {
        const compiled = compileBool(e.assert, `expect '${id}'`);
        if (compiled === undefined) return undefined;
        return {
          id,
          kind: 'within',
          expr: e.assert,
          compiled,
          withinMs: e.within,
          notBeforeMs: e.notBefore,
          message: e.message,
          requirement: e.requirement,
          ceCell: e.ceCell,
        };
      }
      if ('stableFor' in e) {
        const compiled = compileBool(e.stableFor.assert, `expect '${id}'`);
        if (compiled === undefined) return undefined;
        return {
          id,
          kind: 'stableFor',
          expr: e.stableFor.assert,
          compiled,
          stableForDurationMs: e.stableFor.duration,
          stableForWithinMs: e.stableFor.within,
          message: e.message,
          requirement: e.requirement,
          ceCell: e.ceCell,
        };
      }
      if ('never' in e) {
        const compiled = compileBool(e.never, `expect '${id}'`);
        if (compiled === undefined) return undefined;
        let until: CompiledExpr | undefined;
        if (e.until !== undefined) {
          until = compileBool(e.until, `expect '${id}' (until)`);
          if (until === undefined) return undefined;
        }
        return {
          id,
          kind: 'never',
          expr: e.never,
          compiled,
          neverForMs: e.for,
          neverUntil: until,
          message: e.message,
          requirement: e.requirement,
          ceCell: e.ceCell,
        };
      }
      if ('ordered' in e) {
        const events: CompiledExpr[] = [];
        for (const s of e.ordered.events) {
          const c = compileBool(s, `expect '${id}' (ordered)`);
          if (c === undefined) return undefined;
          events.push(c);
        }
        return {
          id,
          kind: 'ordered',
          expr: e.ordered.events.join(' → '),
          events,
          withinMs: e.ordered.within,
          orderedStrict: e.ordered.strict,
          message: e.message,
          requirement: e.requirement,
          ceCell: e.ceCell,
        };
      }
      const compiled = compileBool(e.assert, `expect '${id}'`);
      if (compiled === undefined) return undefined;
      return {
        id,
        kind: 'assert',
        expr: e.assert,
        compiled,
        message: e.message,
        requirement: e.requirement,
        ceCell: e.ceCell,
      };
    };

    const compileLogParts = (message: string): LogPart[] | undefined => {
      const parts: LogPart[] = [];
      let text = '';
      const flush = (): void => {
        if (text !== '') {
          parts.push({ kind: 'text', text });
          text = '';
        }
      };
      let i = 0;
      while (i < message.length) {
        if (message.startsWith('$$', i)) {
          text += '$';
          i += 2;
          continue;
        }
        if (message.startsWith('${', i)) {
          let j = i + 2;
          let inStr = false;
          let closed = -1;
          while (j < message.length) {
            const ch = message[j] as string;
            if (inStr) {
              if (ch === "'") inStr = false;
            } else if (ch === "'") inStr = true;
            else if (ch === '}') {
              closed = j;
              break;
            }
            j += 1;
          }
          if (closed < 0) {
            diags.push(execDiag('TS-E006', `log: thiếu dấu đóng '}' cho '\${...' (message: "${message}")`));
            return undefined;
          }
          const source = message.slice(i + 2, closed);
          if (source.trim() === '') {
            diags.push(execDiag('TS-E006', `log: '\${}' rỗng`));
            return undefined;
          }
          const compiled = compileAny(source);
          if (compiled === undefined) return undefined;
          flush();
          parts.push({ kind: 'expr', compiled });
          i = closed + 1;
          continue;
        }
        text += message[i] as string;
        i += 1;
      }
      flush();
      return parts;
    };

    /** Checkpoint đã thấy (restore phải đứng sau checkpoint trong cùng test). */
    const seenCheckpoints = new Set<string>();

    const compileStep = (step: TestStep): CompiledCommand | undefined => {
      if ('set' in step) {
        const entries: SetEntry[] = [];
        for (const [tag, v] of Object.entries(step.set)) {
          const entry = compileSetValue(tag, v);
          if (entry === undefined) return undefined;
          entries.push(entry);
        }
        return { kind: 'set', entries };
      }
      if ('pulse' in step) {
        const value = step.pulse.value ?? true;
        try {
          host.checkSet(step.pulse.tag, value);
        } catch (err) {
          if (err instanceof TestHostError) {
            diags.push(err.diagnostic);
            return undefined;
          }
          throw err;
        }
        return { kind: 'pulse', tag: step.pulse.tag, ms: step.pulse.ms, value };
      }
      if ('inject' in step) {
        const inj = step.inject;
        if (inj.fault !== undefined) {
          return {
            kind: 'injectFault',
            equipment: inj.equipment,
            fault: inj.fault,
            at: inj.at,
            duration: inj.duration,
            params: inj.params,
          };
        }
        if (inj.preset !== undefined) {
          if (inj.at !== undefined || inj.duration !== undefined) {
            diags.push(
              execDiag(
                'TS-E006',
                `inject preset '${inj.preset}' không hỗ trợ at/duration — dùng wait trước inject, hoặc fault có thời gian`,
              ),
            );
            return undefined;
          }
          return { kind: 'injectPreset', equipment: inj.equipment, preset: inj.preset };
        }
        return {
          kind: 'injectSignal',
          equipment: inj.equipment,
          signal: inj.signal as string,
          type: inj.type as SignalFaultType,
          at: inj.at,
          duration: inj.duration,
          params: inj.params,
        };
      }
      if ('clearFault' in step) {
        if (step.clearFault === 'all') return { kind: 'clearFault', mode: 'all' };
        return {
          kind: 'clearFault',
          mode: { id: step.clearFault.id, equipment: step.clearFault.equipment },
        };
      }
      if ('source' in step) {
        const src = step.source;
        if (src.value !== undefined) {
          if (typeof src.value === 'string' && src.value.startsWith('=')) {
            const compiled = compileAny(src.value.slice(1));
            if (compiled === undefined) return undefined;
            if (compiled.type !== 'number' && compiled.type !== 'bool') {
              diags.push(
                execDiag(
                  'TS-E005',
                  `source của '${src.equipment}': biểu thức phải là số hoặc bool, đang là ${compiled.type}`,
                ),
              );
              return undefined;
            }
            return {
              kind: 'source',
              equipment: src.equipment,
              value: compiled,
              spec: undefined,
              name: src.name,
            };
          }
          if (typeof src.value !== 'number' && typeof src.value !== 'boolean') {
            diags.push(
              execDiag('TS-E005', `source của '${src.equipment}': value phải là số hoặc bool`),
            );
            return undefined;
          }
          return {
            kind: 'source',
            equipment: src.equipment,
            value: src.value,
            spec: undefined,
            name: src.name,
          };
        }
        return {
          kind: 'source',
          equipment: src.equipment,
          value: undefined,
          spec: src.spec as SourceSpec,
          name: src.name,
        };
      }
      if ('force' in step) {
        return {
          kind: 'force',
          entries: Object.entries(step.force).map(([tag, value]) => ({ tag, value })),
        };
      }
      if ('plcWrite' in step) {
        return {
          kind: 'plcWrite',
          entries: Object.entries(step.plcWrite).map(([ref, value]) => ({ ref, value })),
        };
      }
      if ('unforce' in step) {
        return { kind: 'unforce', tags: [...step.unforce] };
      }
      if ('controller' in step) {
        return { kind: 'controller', id: step.controller.id, action: step.controller.action };
      }
      if ('wait' in step) {
        if (typeof step.wait === 'number') return { kind: 'waitMs', ms: step.wait };
        const compiled = compileBool(step.wait.until, 'wait until');
        if (compiled === undefined) return undefined;
        return {
          kind: 'waitUntil',
          compiled,
          source: step.wait.until,
          timeoutMs: step.wait.timeout,
          onTimeout: step.wait.onTimeout ?? 'fail',
        };
      }
      if ('expect' in step) {
        const defs: MonitorDef[] = [];
        for (const e of step.expect) {
          const def = compileExpect(e, nextExpectId());
          if (def === undefined) return undefined;
          defs.push(def);
        }
        return { kind: 'expect', defs };
      }
      if ('checkpoint' in step) {
        const name =
          typeof step.checkpoint === 'string' ? step.checkpoint : step.checkpoint.name;
        seenCheckpoints.add(name);
        return { kind: 'checkpoint', name };
      }
      if ('restore' in step) {
        const name = typeof step.restore === 'string' ? step.restore : step.restore.name;
        if (!seenCheckpoints.has(name)) {
          diags.push(
            execDiag(
              'TS-E001',
              `restore checkpoint '${name}' chưa được tạo (checkpoint phải đứng trước restore trong cùng test)`,
            ),
          );
          return undefined;
        }
        return { kind: 'restore', name };
      }
      // log (bước còn lại duy nhất)
      const parts = compileLogParts(step.log);
      if (parts === undefined) return undefined;
      return { kind: 'log', parts };
    };

    const compileList = (steps: TestStep[]): CompiledCommand[] | undefined => {
      const out: CompiledCommand[] = [];
      for (const step of steps) {
        const c = compileStep(step);
        if (c === undefined) return undefined;
        out.push(c);
      }
      return out;
    };

    const setup = compileList(test.setup);
    if (setup === undefined) return { ok: false, diagnostics: diags };
    const steps = compileList(test.steps);
    if (steps === undefined) return { ok: false, diagnostics: diags };
    const teardown = compileList(test.teardown);
    if (teardown === undefined) return { ok: false, diagnostics: diags };

    // Kỳ vọng cấp test = bước expect cuối (id đã có từ loader, 1-based).
    const testLevelDefs: MonitorDef[] = [];
    for (const e of test.expect) {
      const def = compileExpect(e, e.id);
      if (def === undefined) return { ok: false, diagnostics: diags };
      testLevelDefs.push(def);
    }
    const commands = [...setup, ...steps];
    if (testLevelDefs.length > 0) commands.push({ kind: 'expect', defs: testLevelDefs });

    // Trace tags (tag delta / `@EQ.obs` lấy mẫu).
    const traceTags: string[] = [];
    const traceObs: string[] = [];
    for (const name of this.#config.trace.tags) {
      if (name.startsWith('@')) {
        const body = name.slice(1);
        const dot = body.indexOf('.');
        if (
          dot < 0 ||
          host.resolver.resolveObs(body.slice(0, dot), body.slice(dot + 1)) === undefined
        ) {
          diags.push(execDiag('TS-E001', `trace: observable '${name}' không tồn tại`));
          continue;
        }
        traceObs.push(name);
      } else {
        if (host.resolver.resolveTag(name) === undefined) {
          diags.push(execDiag('TS-E001', `trace: tag '${name}' không tồn tại`));
          continue;
        }
        traceTags.push(name);
      }
    }

    if (diags.length > 0) return { ok: false, diagnostics: diags };
    return { ok: true, compiled: { test, commands, teardown, traceTags, traceObs } };
  }

  // ------------------------------------------------------------------- run

  runTest(test: LoadedTest, suite: string): TestResult {
    const prep = this.#prepareRun(test, suite);
    if (!prep.ok) return prep.result;
    const run = this.#startRun(prep.compiled, test, suite);
    try {
      while (run.state !== 'DONE') {
        this.#host.stepOnce();
      }
    } finally {
      this.#endRun();
    }
    return this.#assembleResult(run);
  }

  /**
   * Như `runTest` nhưng lái bước bằng `stepOnceAsync` (C1, M5 §2 hàng 1):
   * dùng khi host `requiresAsync()` (có controller asyncStep, vd adapter
   * lockstep PLCSIM ở P5.2). Hook trước/sau bước vẫn đồng bộ như đường sync.
   */
  async runTestAsync(test: LoadedTest, suite: string): Promise<TestResult> {
    const prep = await this.#prepareRunAsync(test, suite);
    if (!prep.ok) return prep.result;
    const run = this.#startRun(prep.compiled, test, suite);
    try {
      while (run.state !== 'DONE') {
        await this.#host.stepOnceAsync();
      }
    } finally {
      this.#endRun();
    }
    return this.#assembleResult(run);
  }

  /** Compile + chặn TS-E040 + cô lập (đồng bộ). Lỗi → kết quả ERROR, không chạy. */
  #prepareRun(
    test: LoadedTest,
    suite: string,
  ): { ok: true; compiled: CompiledTest } | { ok: false; result: TestResult } {
    if (test.skip !== undefined) return { ok: false, result: this.#emptyResult(test, suite, 'SKIP') };
    const compiled = this.compileTest(test);
    if (!compiled.ok) {
      const first = compiled.diagnostics[0] as Diagnostic;
      return { ok: false, result: this.#emptyResult(test, suite, 'ERROR', first) };
    }
    const blocked = this.#snapshotBlockReason(test, compiled.compiled);
    if (blocked !== undefined) {
      return { ok: false, result: this.#emptyResult(test, suite, 'ERROR', blocked) };
    }
    this.#prepareIsolation(test);
    return { ok: true, compiled: compiled.compiled };
  }

  /** Như `#prepareRun` nhưng warmup cô lập chạy async. */
  async #prepareRunAsync(
    test: LoadedTest,
    suite: string,
  ): Promise<{ ok: true; compiled: CompiledTest } | { ok: false; result: TestResult }> {
    if (test.skip !== undefined) return { ok: false, result: this.#emptyResult(test, suite, 'SKIP') };
    const compiled = this.compileTest(test);
    if (!compiled.ok) {
      const first = compiled.diagnostics[0] as Diagnostic;
      return { ok: false, result: this.#emptyResult(test, suite, 'ERROR', first) };
    }
    const blocked = this.#snapshotBlockReason(test, compiled.compiled);
    if (blocked !== undefined) {
      return { ok: false, result: this.#emptyResult(test, suite, 'ERROR', blocked) };
    }
    await this.#prepareIsolationAsync(test);
    return { ok: true, compiled: compiled.compiled };
  }

  /**
   * TS-E040 (M4 §9, thu hẹp ở M5 §6.8/C4): chỉ adapter ngoài KHÔNG tất
   * định mới chặn baseline/checkpoint. Adapter tất định chạy được cả hai
   * (checkpoint/restore với snapshot=false vẫn cho chạy — restore ồn qua
   * COM-W021 của adapter, không chặn ở đây).
   */
  #snapshotBlockReason(test: LoadedTest, c: CompiledTest): Diagnostic | undefined {
    if (!this.#host.hasNonDeterministicExternal()) return undefined;
    const usesSnapshot =
      test.isolation === 'baseline' ||
      c.commands.some((cmd) => cmd.kind === 'checkpoint' || cmd.kind === 'restore') ||
      c.teardown.some((cmd) => cmd.kind === 'checkpoint' || cmd.kind === 'restore');
    if (!usesSnapshot) return undefined;
    return execDiag(
      'TS-E040',
      `test '${test.id}' dùng baseline/checkpoint với controller ngoài không tất định — trạng thái PLC ngoài không khôi phục được (M4 §9, M5 §6.8)`,
    );
  }

  /** Dựng RunState + gắn hooks (dùng chung cho runTest/runTestAsync). */
  #startRun(c: CompiledTest, test: LoadedTest, suite: string): RunState {
    const T0 = this.#host.nowMs();
    const run: RunState = {
      test,
      suite,
      T0,
      startSimMs: T0,
      endSimMs: T0,
      state: 'READY',
      pc: 0,
      tpc: 0,
      commands: c.commands,
      teardown: c.teardown,
      teardownRunning: false,
      resumeAtMs: 0,
      waitUntil: undefined,
      waitSource: '',
      waitDeadlineMs: 0,
      waitTimeoutMs: 0,
      waitOnTimeout: 'fail',
      monitors: [],
      steps: [],
      checkpoints: new Map(),
      pulses: [],
      evaluated: new Set(),
      errorDiag: undefined,
      failDiag: undefined,
      trace: new TraceStore({
        tags: c.traceTags,
        observables: c.traceObs,
        sampleMs: this.#config.trace.sampleObservablesMs,
      }),
      wallStart: this.#wallNow?.(),
    };
    this.#run = run;
    this.#host.setHooks({
      beforeExternals: (T) => {
        this.#onBeforeExternals(T);
      },
      afterStep: (T) => {
        this.#onAfterStep(T);
      },
    });
    return run;
  }

  /** Gỡ hooks + xóa run đang chạy (dùng chung cho runTest/runTestAsync). */
  #endRun(): void {
    this.#host.setHooks(undefined);
    this.#run = undefined;
  }

  #prepareIsolation(test: LoadedTest): void {
    if (test.isolation === 'baseline') {
      if (this.#isSnapshotlessDeterministic()) {
        this.#fallbackBaselineToReset(test);
        return;
      }
      if (this.#baseline === undefined) {
        this.#host.resetAll();
        this.#warmup();
        this.#baseline = this.#host.snapshotAll();
      }
      this.#host.restoreAll(this.#baseline);
      return;
    }
    if (test.isolation === 'reset') {
      this.#host.resetAll();
      this.#warmup();
      return;
    }
    // 'none': giữ nguyên trạng thái test trước.
  }

  /** Như `#prepareIsolation` nhưng warmup chạy async (cho runTestAsync). */
  async #prepareIsolationAsync(test: LoadedTest): Promise<void> {
    if (test.isolation === 'baseline') {
      if (this.#isSnapshotlessDeterministic()) {
        this.#recordBaselineFallback(test);
        await this.#host.resetAllAsync();
        await this.#warmupAsync();
        return;
      }
      if (this.#baseline === undefined) {
        await this.#host.resetAllAsync();
        await this.#warmupAsync();
        this.#baseline = this.#host.snapshotAll();
      }
      this.#host.restoreAll(this.#baseline);
      return;
    }
    if (test.isolation === 'reset') {
      await this.#host.resetAllAsync();
      await this.#warmupAsync();
      return;
    }
    // 'none': giữ nguyên trạng thái test trước.
  }

  /**
   * Adapter ngoài tất định nhưng không snapshot (C4, M5 §6.8): baseline
   * không khôi phục được trạng thái PLC ngoài nên hạ về reset.
   */
  #isSnapshotlessDeterministic(): boolean {
    return this.#host.hasSnapshotlessExternal() && !this.#host.hasNonDeterministicExternal();
  }

  /** Hạ baseline về reset + ghi TS-W031 (đồng bộ). */
  #fallbackBaselineToReset(test: LoadedTest): void {
    this.#recordBaselineFallback(test);
    this.#host.resetAll();
    this.#warmup();
  }

  /** Ghi cảnh báo TS-W031 (baseline hạ về reset — dùng chung 2 đường). */
  #recordBaselineFallback(test: LoadedTest): void {
    this.#warnings.push(
      execDiag(
        'TS-W031',
        `test '${test.id}': isolation baseline hạ về reset — adapter ngoài tất định nhưng không snapshot (M5 §6.8)`,
      ),
    );
  }

  /** Chạy warmupMs (không hooks — hooks chỉ đặt cho test + teardown). */
  #warmup(): void {
    const n = Math.ceil(this.#config.baseline.warmupMs / this.#host.stepMs);
    for (let i = 0; i < n; i += 1) this.#host.stepOnce();
  }

  /** Như `#warmup` nhưng bước async (cho runTestAsync). */
  async #warmupAsync(): Promise<void> {
    const n = Math.ceil(this.#config.baseline.warmupMs / this.#host.stepMs);
    for (let i = 0; i < n; i += 1) await this.#host.stepOnceAsync();
  }

  // ------------------------------------------------------------- step hooks

  #onBeforeExternals(T: number): void {
    const run = this.#run;
    if (run === undefined) return;
    try {
      this.#host.beginStep();
      this.#releasePulses(run, T);
      if (run.state === 'WAIT_TIME' && T >= run.resumeAtMs) run.state = 'READY';
      if (run.teardownRunning) this.#consumeTeardown(run, T);
      else if (run.state === 'READY') this.#consumeMain(run, T);
    } catch (err) {
      if (err instanceof TestHostError) this.#failWithError(run, err.diagnostic);
      else throw err;
    }
  }

  #onAfterStep(T: number): void {
    const run = this.#run;
    if (run === undefined) return;
    const t = T - run.T0;
    run.endSimMs = T;
    try {
      if (run.state === 'DONE') {
        this.#recordTrace(run, t);
        return;
      }
      this.#recordTrace(run, t);
      if (t > this.#config.defaults.maxSimTimeMs) {
        throw new TestHostError(
          execDiag(
            'TS-R001',
            `test vượt maxSimTimeMs ${String(this.#config.defaults.maxSimTimeMs)}ms (t=${String(t)}ms)`,
          ),
        );
      }
      if (run.wallStart !== undefined && this.#wallNow !== undefined) {
        const wallMs = this.#wallNow() - run.wallStart;
        if (wallMs > this.#config.defaults.maxWallTimeMs) {
          throw new TestHostError(
            execDiag(
              'TS-R002',
              `test vượt maxWallTimeMs ${String(this.#config.defaults.maxWallTimeMs)}ms (wall=${String(wallMs)}ms)`,
            ),
          );
        }
      }
      try {
        this.#evaluateMonitors(run, t);
        this.#evaluateWaitCond(run, T, t);
        this.#checkFinish(run, t);
      } finally {
        this.#commitEvaluated(run, t);
      }
    } catch (err) {
      if (err instanceof TestHostError) this.#failWithError(run, err.diagnostic);
      else throw err;
    }
  }

  #releasePulses(run: RunState, T: number): void {
    if (run.pulses.length === 0) return;
    const due = run.pulses.filter((p) => p.releaseAtMs <= T);
    if (due.length === 0) return;
    run.pulses = run.pulses.filter((p) => p.releaseAtMs > T);
    for (const p of due) this.#host.setTag(p.tag, p.value);
  }

  #consumeMain(run: RunState, T: number): void {
    while (run.state === 'READY' && run.pc < run.commands.length) {
      const cmd = run.commands[run.pc] as CompiledCommand;
      run.pc += 1;
      this.#execCommand(run, cmd, T, false);
    }
    if (
      run.state === 'READY' &&
      run.pc >= run.commands.length &&
      !run.monitors.some((r) => r.result === undefined)
    ) {
      this.#beginTeardown(run);
      this.#consumeTeardown(run, T);
    }
  }

  #consumeTeardown(run: RunState, T: number): void {
    while (run.state === 'READY' && run.tpc < run.teardown.length) {
      const cmd = run.teardown[run.tpc] as CompiledCommand;
      run.tpc += 1;
      this.#execCommand(run, cmd, T, true);
    }
    if (run.tpc >= run.teardown.length && run.state === 'READY') run.state = 'DONE';
  }

  /** Bắt đầu teardown (hủy wait đang chờ; teardown rỗng → DONE ngay). */
  #beginTeardown(run: RunState): void {
    if (run.teardownRunning || run.state === 'DONE') return;
    run.teardownRunning = true;
    run.waitUntil = undefined;
    run.state = 'READY';
    if (run.teardown.length === 0) run.state = 'DONE';
  }

  /** Lỗi test (ERROR): ghi diagnostic rồi chạy teardown (đang teardown → cắt). */
  #failWithError(run: RunState, diagnostic: Diagnostic): void {
    if (run.errorDiag === undefined) run.errorDiag = diagnostic;
    if (run.teardownRunning) {
      run.state = 'DONE';
      return;
    }
    this.#beginTeardown(run);
  }

  // ------------------------------------------------------------ exec command

  #execCommand(run: RunState, cmd: CompiledCommand, T: number, inTeardown: boolean): void {
    const t = T - run.T0;
    const log = (kind: string, summary: string, ok = true): void => {
      run.steps.push({ t, kind, summary, ok });
    };
    switch (cmd.kind) {
      case 'set': {
        const parts: string[] = [];
        for (const entry of cmd.entries) {
          const value =
            typeof entry.value === 'object'
              ? this.#evalExpr(run, entry.value, t)
              : entry.value;
          this.#host.setTag(entry.tag, value);
          parts.push(`${entry.tag}=${String(value)}`);
        }
        // Drain ngay để lệnh sau trong cùng beforeExternals thấy giá trị mới
        // (post() chỉ được orchestrator drain sau beforeExternals).
        this.#host.applyInbox();
        log('set', `set ${parts.join(', ')}`);
        return;
      }
      case 'pulse': {
        this.#host.setTag(cmd.tag, cmd.value);
        this.#host.applyInbox();
        run.pulses.push({ tag: cmd.tag, releaseAtMs: T + cmd.ms, value: !cmd.value });
        log('pulse', `pulse ${cmd.tag}=${String(cmd.value)} ${String(cmd.ms)}ms`);
        return;
      }
      case 'injectFault': {
        // `at` tính từ bước inject (T): plant lấy nowMs = thời gian bước cuối
        // nó đã chạy (T − stepMs) nên phải bù +stepMs, không thì kích sớm 1 bước.
        const afterMs = cmd.at === undefined ? undefined : cmd.at + this.#host.stepMs;
        const id = this.#host.injectFault({
          target: { equipment: cmd.equipment, fault: cmd.fault },
          when: afterMs !== undefined ? { at: 'after', afterMs } : { at: 'now' },
          ...(cmd.duration !== undefined ? { durationMs: cmd.duration } : {}),
          ...(cmd.params !== undefined ? { params: cmd.params } : {}),
        });
        log('inject', `inject ${cmd.equipment} fault ${cmd.fault} (${id})`);
        return;
      }
      case 'injectPreset': {
        this.#host.applyPreset(cmd.equipment, cmd.preset);
        log('inject', `inject ${cmd.equipment} preset ${cmd.preset}`);
        return;
      }
      case 'injectSignal': {
        // Như injectFault: `at` tính từ bước inject, bù +stepMs (xem trên).
        const afterMs = cmd.at === undefined ? undefined : cmd.at + this.#host.stepMs;
        const id = this.#host.injectFault({
          target: { equipment: cmd.equipment, signal: cmd.signal, type: cmd.type },
          when: afterMs !== undefined ? { at: 'after', afterMs } : { at: 'now' },
          ...(cmd.duration !== undefined ? { durationMs: cmd.duration } : {}),
          ...(cmd.params !== undefined ? { params: cmd.params } : {}),
        });
        log('inject', `inject ${cmd.equipment} signal ${cmd.signal}:${cmd.type} (${id})`);
        return;
      }
      case 'clearFault': {
        if (cmd.mode === 'all') {
          this.#host.clearAllFaults();
          log('clearFault', 'clearFault all');
          return;
        }
        if (cmd.mode.id !== undefined) {
          const ok = this.#host.clearFault(cmd.mode.id, T);
          log(
            'clearFault',
            ok ? `clearFault ${cmd.mode.id}` : `clearFault ${cmd.mode.id} — không tồn tại`,
            ok,
          );
          return;
        }
        if (cmd.mode.equipment !== undefined) {
          const equipment = cmd.mode.equipment;
          const ids = this.#host
            .listFaults()
            .filter((f) => f.target.equipment === equipment)
            .map((f) => f.id);
          for (const id of ids) this.#host.clearFault(id, T);
          log(
            'clearFault',
            ids.length > 0
              ? `clearFault ${equipment} (${String(ids.length)} lỗi)`
              : `clearFault ${equipment} — không có lỗi nào`,
            ids.length > 0,
          );
          return;
        }
        this.#host.clearAllFaults();
        log('clearFault', 'clearFault all');
        return;
      }
      case 'source': {
        if (cmd.value !== undefined) {
          const value =
            typeof cmd.value === 'object' ? this.#evalExpr(run, cmd.value, t) : cmd.value;
          if (typeof value !== 'number' && typeof value !== 'boolean') {
            throw new TestHostError(
              execDiag('TS-E005', `source của '${cmd.equipment}': giá trị phải là số hoặc bool`),
            );
          }
          this.#host.setManual(cmd.equipment, value, cmd.name);
          log('source', `source ${cmd.equipment} = ${String(value)}`);
          return;
        }
        this.#host.setSource(cmd.equipment, cmd.spec as SourceSpec, cmd.name);
        log('source', `source ${cmd.equipment} (spec)`);
        return;
      }
      case 'force': {
        for (const entry of cmd.entries) this.#host.force(entry.tag, entry.value);
        log(
          'force',
          `force ${cmd.entries.map((e) => `${e.tag}=${String(e.value)}`).join(', ')}`,
        );
        return;
      }
      case 'plcWrite': {
        if (this.#host.plcWrite === undefined) {
          throw new Error('plcWrite: host không hỗ trợ ghi ref PLC (không controller introspectable)');
        }
        for (const entry of cmd.entries) this.#host.plcWrite(entry.ref, entry.value);
        log('plcWrite', `plcWrite ${cmd.entries.map((e) => `${e.ref}=${String(e.value)}`).join(', ')}`);
        return;
      }
      case 'unforce': {
        for (const tag of cmd.tags) this.#host.unforce(tag);
        log('unforce', `unforce ${cmd.tags.join(', ')}`);
        return;
      }
      case 'controller': {
        this.#host.controllerAction(cmd.id, cmd.action);
        log('controller', `controller ${cmd.id ?? '(duy nhất)'} ${cmd.action}`);
        return;
      }
      case 'waitMs': {
        run.resumeAtMs = T + cmd.ms;
        run.state = 'WAIT_TIME';
        log('wait', `wait ${String(cmd.ms)}ms`);
        return;
      }
      case 'waitUntil': {
        run.waitUntil = cmd.compiled;
        run.waitSource = cmd.source;
        run.waitDeadlineMs = T + cmd.timeoutMs;
        run.waitTimeoutMs = cmd.timeoutMs;
        run.waitOnTimeout = inTeardown ? 'continue' : cmd.onTimeout;
        run.state = 'WAIT_COND';
        log('wait', `wait until ${cmd.source} (timeout ${String(cmd.timeoutMs)}ms)`);
        return;
      }
      case 'expect': {
        if (inTeardown) {
          log('expect', 'bỏ qua expect trong teardown (không đánh giá)');
          return;
        }
        for (const def of cmd.defs) {
          const monitor = createMonitor(def, t);
          run.monitors.push({ monitor, result: undefined });
          if (monitor.blocking) run.state = 'WAIT_EXP';
        }
        log(
          'expect',
          `expect ${cmd.defs.map((d) => `${d.kind} (${d.expr})`).join(', ')}`,
        );
        return;
      }
      case 'checkpoint': {
        run.checkpoints.set(cmd.name, this.#host.snapshotAll());
        log('checkpoint', `checkpoint ${cmd.name}`);
        return;
      }
      case 'restore': {
        const snap = run.checkpoints.get(cmd.name);
        if (snap === undefined) {
          throw new TestHostError(
            execDiag('TS-E001', `checkpoint '${cmd.name}' không tồn tại`),
          );
        }
        this.#host.restoreAll(snap);
        run.pulses = [];
        log('restore', `restore ${cmd.name}`);
        return;
      }
      case 'log': {
        let message = '';
        for (const part of cmd.parts) {
          message += part.kind === 'text' ? part.text : String(this.#evalExpr(run, part.compiled, t));
        }
        log('log', message);
        return;
      }
    }
  }

  /** Đánh giá biểu thức ở pha hành động (ghi lại để commit cuối bước). */
  #evalExpr(run: RunState, compiled: CompiledExpr, t: number): TagValue {
    const v = this.#host.evaluate(compiled, t);
    run.evaluated.add(compiled);
    return v;
  }

  // ---------------------------------------------------------- afterStep eval

  #evaluateMonitors(run: RunState, t: number): void {
    for (const rec of run.monitors) {
      if (rec.result !== undefined) continue;
      const m = rec.monitor;
      for (const e of m.compiledExprs()) run.evaluated.add(e);
      let outcome;
      try {
        outcome = m.evaluateEndOfStep(t, this.#host);
      } catch (err) {
        if (err instanceof TestHostError) {
          rec.result = m.toResult({ status: 'error' });
          if (run.errorDiag === undefined) run.errorDiag = err.diagnostic;
          continue;
        }
        throw err;
      }
      if (outcome !== undefined) rec.result = m.toResult(outcome);
    }
    if (
      run.state === 'WAIT_EXP' &&
      !run.monitors.some((r) => r.result === undefined && r.monitor.blocking)
    ) {
      run.state = 'READY';
    }
    if (run.errorDiag !== undefined) this.#beginTeardown(run);
  }

  #evaluateWaitCond(run: RunState, T: number, t: number): void {
    if (run.state !== 'WAIT_COND' || run.waitUntil === undefined) return;
    const compiled = run.waitUntil;
    run.evaluated.add(compiled);
    let v: TagValue;
    try {
      v = this.#host.evaluate(compiled, t);
    } catch (err) {
      if (err instanceof TestHostError) {
        if (run.errorDiag === undefined) run.errorDiag = err.diagnostic;
        this.#beginTeardown(run);
        return;
      }
      throw err;
    }
    if (typeof v !== 'boolean') {
      if (run.errorDiag === undefined) {
        run.errorDiag = execDiag('TS-E005', `wait until: biểu thức phải là bool, đang là ${typeof v}`);
      }
      this.#beginTeardown(run);
      return;
    }
    if (v) {
      run.state = 'READY';
      run.waitUntil = undefined;
      return;
    }
    if (T >= run.waitDeadlineMs) {
      const label = `wait until ${run.waitSource} timeout sau ${String(run.waitTimeoutMs)}ms`;
      run.waitUntil = undefined;
      if (run.waitOnTimeout === 'fail') {
        run.steps.push({ t, kind: 'wait', summary: `${label} — fail`, ok: false });
        if (run.failDiag === undefined) {
          run.failDiag = execDiag('TS-F001', label);
        }
        this.#beginTeardown(run);
      } else {
        run.steps.push({ t, kind: 'wait', summary: `${label} — tiếp tục`, ok: false });
        run.state = 'READY';
      }
    }
  }

  #checkFinish(run: RunState, t: number): void {
    if (run.teardownRunning || run.state !== 'READY') return;
    if (run.pc < run.commands.length) return;
    if (run.monitors.some((r) => r.result === undefined && r.monitor.blocking)) return;
    if (
      run.monitors.some(
        (r) => r.result === undefined && r.monitor.background && r.monitor.extendsTest(t),
      )
    ) {
      return;
    }
    for (const rec of run.monitors) {
      if (rec.result !== undefined) continue;
      try {
        rec.result = rec.monitor.toResult(rec.monitor.finishAtEndOfTest(t, this.#host));
      } catch (err) {
        if (err instanceof TestHostError) {
          rec.result = rec.monitor.toResult({ status: 'error' });
          if (run.errorDiag === undefined) run.errorDiag = err.diagnostic;
        } else throw err;
      }
    }
    this.#beginTeardown(run);
  }

  #recordTrace(run: RunState, t: number): void {
    run.trace.recordStep(
      t,
      (name) => this.#host.readTagValue(name),
      (ref) => this.#readTraceObs(ref),
    );
  }

  #readTraceObs(ref: string): TagValue | undefined {
    if (!ref.startsWith('@')) return undefined;
    const body = ref.slice(1);
    const dot = body.indexOf('.');
    if (dot < 0) return undefined;
    return this.#host.getObservable(body.slice(0, dot), body.slice(dot + 1));
  }

  #commitEvaluated(run: RunState, t: number): void {
    for (const e of run.evaluated) this.#host.commit(e, t);
    run.evaluated.clear();
  }

  // --------------------------------------------------------------- kết quả

  #assembleResult(run: RunState): TestResult {
    for (const rec of run.monitors) {
      if (rec.result === undefined) {
        rec.result = rec.monitor.toResult({ status: 'unresolved' });
      }
    }
    const expectations = run.monitors.map((r) => r.result as ExpectationResult);
    const anyFail = expectations.some((e) => e.status === 'fail');
    const status: TestStatus =
      run.errorDiag !== undefined
        ? 'ERROR'
        : run.failDiag !== undefined || anyFail
          ? 'FAIL'
          : 'PASS';
    const errorDiag = run.errorDiag ?? run.failDiag;
    const hash = createHash('sha256')
      .update(
        JSON.stringify({
          id: run.test.id,
          status,
          expectations,
          steps: run.steps,
        }),
      )
      .digest('hex');
    return {
      id: run.test.id,
      title: run.test.title ?? run.test.id,
      suite: run.suite,
      status,
      requirement: [...run.test.requirement],
      tags: [...run.test.tags],
      ...(run.test.generated !== undefined ? { generated: run.test.generated } : {}),
      seed: this.#host.seed,
      startSimMs: run.startSimMs,
      endSimMs: run.endSimMs,
      simDurationMs: run.endSimMs - run.startSimMs,
      wallMs: 0,
      steps: run.steps,
      expectations,
      ...(errorDiag !== undefined
        ? { error: { code: errorDiag.code, message: errorDiag.message } }
        : {}),
      trace: run.trace.data(),
      hash,
    };
  }

  #emptyResult(
    test: LoadedTest,
    suite: string,
    status: TestStatus,
    errorDiag?: Diagnostic,
  ): TestResult {
    const now = this.#host.nowMs();
    const expectations: ExpectationResult[] = [];
    const steps: StepLog[] = [];
    const hash = createHash('sha256')
      .update(JSON.stringify({ id: test.id, status, expectations, steps }))
      .digest('hex');
    return {
      id: test.id,
      title: test.title ?? test.id,
      suite,
      status,
      requirement: [...test.requirement],
      tags: [...test.tags],
      ...(test.generated !== undefined ? { generated: test.generated } : {}),
      seed: this.#host.seed,
      startSimMs: now,
      endSimMs: now,
      simDurationMs: 0,
      wallMs: 0,
      steps,
      expectations,
      ...(errorDiag !== undefined
        ? { error: { code: errorDiag.code, message: errorDiag.message } }
        : {}),
      // P3.4: lý do skip đi vào báo cáo (§10.3 mục 7).
      ...(status === 'SKIP' && test.skip !== undefined ? { skipReason: test.skip } : {}),
      trace: new TraceStore().data(),
      hash,
    };
  }
}
