// Sinh test từ C&E — @vcs/testing (M3 §9, P3.6).
// Hàm thuần, tất định từng byte: CeMatrix + bindings đã resolve → file test
// YAML + `.unbound.yaml`. Expect sinh là expect STEP (B34 — executor arm
// expect cấp test ở bước cuối nên dùng cấp test sẽ pass giả).
//
// Hình dạng file sinh theo Bảng 2 plan docs/STATE.md/P3.6 (suite,
// description, config.defaults, tests theo cause.id; key YAML theo thứ tự
// field của testFileSchema; header GENERATED + sha file nguồn).

import { createHash } from 'node:crypto';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';

import { defaultRegistry, type ModelRegistry } from '@vcs/plant';
import {
  formatDuration,
  tryParseDuration,
  type Bindings,
  type BindingsAction,
  type BindingsStep,
  type EquipmentInstance,
  type TagDef,
} from '@vcs/schemas';

import type { TestExpect, TestStep } from '../dsl/schema.js';
import type { TestResult, TestStatus } from '../exec/types.js';
import type { Cell, CeMatrix, CeResultCell, CeResultMatrix } from './model.js';
import {
  resolveCauseStimulus,
  resolveEffectObserve,
  resolvePreconditions,
  type ResolverContext,
} from './bindings.js';

/** Một bước trong file sinh: bước DSL + bước `run` macro (chưa expand). */
export type GeneratedStep = TestStep | { run: { macro: string; args?: Record<string, unknown> } };

export interface GeneratedTest {
  id: string;
  title: string;
  requirement: string[];
  isolation: 'baseline';
  setup: GeneratedStep[];
  steps: GeneratedStep[];
  teardown: GeneratedStep[];
  generated:
    | { source: 'ce'; matrix: string; row: number; hash: string }
    | { source: 'motor'; equipment: string; template: string; hash: string };
}

export interface GeneratedTestFile {
  suite: string;
  description: string;
  config: {
    defaults: {
      responseWindowMs: number;
      toleranceMs: number;
      maxSimTimeMs: number;
      maxWallTimeMs: number;
    };
  };
  tests: GeneratedTest[];
}

/** Một cause/cell chưa sinh được test (ghi `.unbound.yaml`). */
export interface GeneratedUnbound {
  cause: string;
  effect?: string;
  reason: string;
  hint?: BindingsStep[];
}

/** maxSim/maxWall mặc định của DSL (P3.2) — ghi tường minh vào file sinh (Bảng 2). */
const GENERATED_MAX_SIM_MS = 600000;
const GENERATED_MAX_WALL_MS = 60000;

/** JSON canonical: key object sắp xếp đệ quy (B35 — hash ổn định byte). */
export function canonicalJson(value: unknown): string {
  if (value === undefined) return 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function toMs(v: number | string): number {
  if (typeof v === 'number') return v;
  const r = tryParseDuration(v);
  if (!r.ok) throw new Error(`bindingsStepToTestStep: thời lượng không parse được '${v}'`);
  return r.value;
}

/** Đổi bước bindings (mirror DSL) → bước DSL (đã về ms). */
export function bindingsStepToTestStep(step: BindingsStep): TestStep {
  if ('set' in step) return { set: step.set };
  if ('wait' in step) {
    return {
      wait: {
        until: step.wait.until,
        timeout: toMs(step.wait.timeout),
        ...(step.wait.onTimeout !== undefined ? { onTimeout: step.wait.onTimeout } : {}),
      },
    };
  }
  if ('source' in step) {
    return {
      source: {
        equipment: step.source.equipment,
        ...(step.source.value !== undefined ? { value: step.source.value } : {}),
        ...(step.source.spec !== undefined ? { spec: step.source.spec } : {}),
        ...(step.source.name !== undefined ? { name: step.source.name } : {}),
      },
    };
  }
  const inj = step.inject;
  return {
    inject: {
      equipment: inj.equipment,
      ...(inj.fault !== undefined ? { fault: inj.fault } : {}),
      ...(inj.preset !== undefined ? { preset: inj.preset } : {}),
      ...(inj.signal !== undefined ? { signal: inj.signal } : {}),
      ...(inj.type !== undefined ? { type: inj.type } : {}),
      ...(inj.params !== undefined ? { params: inj.params } : {}),
      ...(inj.at !== undefined ? { at: toMs(inj.at) } : {}),
      ...(inj.duration !== undefined ? { duration: toMs(inj.duration) } : {}),
    },
  };
}

// --- Serializer YAML tất định (khớp Bảng 2) ---

/** Một scalar YAML: số/bool để trần; chuỗi chỉ quote khi cần. */
function scalar(v: unknown): string {
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'string') return needsQuote(v) ? JSON.stringify(v) : v;
  return JSON.stringify(v);
}

/** Luôn double-quote (title/message/log — khớp Bảng 2). */
function q(s: string): string {
  return JSON.stringify(s);
}

/** Ký tự điều khiển (C0 trừ tab/LF/CR + DEL) — YAML phải quote. */
function hasControlChar(s: string): boolean {
  for (const ch of s) {
    const code = ch.charCodeAt(0);
    if (
      (code >= 0x00 && code <= 0x08) ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0x7f
    )
      return true;
  }
  return false;
}

function needsQuote(s: string): boolean {
  if (s === '') return true;
  if (/^(true|false|null|~)$/i.test(s)) return true;
  if (/^-?\d+(\.\d+)?$/.test(s)) return true;
  if (s.includes(': ') || s.endsWith(':') || s.includes(' #')) return true;
  if (hasControlChar(s)) return true;
  if (s.includes('\n')) return true;
  if (/^[@`!&*?|>%'"#,[\]{}]/.test(s)) return true;
  if (/^[-?:] /.test(s) || /^[-?:]$/.test(s)) return true;
  return false;
}

/** Flow map `{k: v, ...}` — thứ tự key = thứ tự chèn (cố định). */
function flowMap(obj: Record<string, unknown>): string {
  const parts = Object.entries(obj)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}: ${flowValue(v)}`);
  return `{ ${parts.join(', ')} }`;
}

function flowValue(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(flowValue).join(', ')}]`;
  if (typeof v === 'object' && v !== null) return flowMap(v as Record<string, unknown>);
  return scalar(v);
}

function serializeExpectItem(e: TestExpect, dash: string, cont: string): string[] {
  const lines: string[] = [];
  const push = (key: string, value: string, first: boolean): void => {
    lines.push(`${first ? dash : cont}${key}: ${value}`);
  };
  if ('within' in e) {
    push('within', String(e.within), true);
    push('assert', scalar(e.assert), false);
    if (e.notBefore !== undefined) push('notBefore', String(e.notBefore), false);
  } else if ('stableFor' in e) {
    push(
      'stableFor',
      flowMap({
        assert: e.stableFor.assert,
        duration: e.stableFor.duration,
        ...(e.stableFor.within !== undefined ? { within: e.stableFor.within } : {}),
      }),
      true,
    );
  } else if ('never' in e) {
    push('never', scalar(e.never), true);
    if (e.for !== undefined) push('for', String(e.for), false);
    if (e.until !== undefined) push('until', q(e.until), false);
  } else if ('ordered' in e) {
    push(
      'ordered',
      flowMap({
        events: e.ordered.events,
        within: e.ordered.within,
        ...(e.ordered.strict !== undefined ? { strict: e.ordered.strict } : {}),
      }),
      true,
    );
  } else {
    push('assert', scalar(e.assert), true);
  }
  if (e.message !== undefined) push('message', q(e.message), false);
  if (e.requirement !== undefined) push('requirement', flowValue(e.requirement), false);
  if (e.ceCell !== undefined) push('ceCell', flowMap(e.ceCell), false);
  return lines;
}

function serializeStep(step: GeneratedStep, dash: string): string[] {
  if ('set' in step) return [`${dash}set: ${flowMap(step.set)}`];
  if ('source' in step) {
    return [
      `${dash}source: ${flowMap({
        equipment: step.source.equipment,
        ...(step.source.value !== undefined ? { value: step.source.value } : {}),
        ...(step.source.spec !== undefined ? { spec: step.source.spec } : {}),
        ...(step.source.name !== undefined ? { name: step.source.name } : {}),
      })}`,
    ];
  }
  if ('inject' in step) {
    const inj = step.inject;
    return [
      `${dash}inject: ${flowMap({
        equipment: inj.equipment,
        ...(inj.fault !== undefined ? { fault: inj.fault } : {}),
        ...(inj.preset !== undefined ? { preset: inj.preset } : {}),
        ...(inj.signal !== undefined ? { signal: inj.signal } : {}),
        ...(inj.type !== undefined ? { type: inj.type } : {}),
        ...(inj.params !== undefined ? { params: inj.params } : {}),
        ...(inj.at !== undefined ? { at: inj.at } : {}),
        ...(inj.duration !== undefined ? { duration: inj.duration } : {}),
      })}`,
    ];
  }
  if ('wait' in step) {
    if (typeof step.wait === 'number') return [`${dash}wait: ${String(step.wait)}`];
    return [
      `${dash}wait: ${flowMap({
        until: step.wait.until,
        timeout: step.wait.timeout,
        ...(step.wait.onTimeout !== undefined ? { onTimeout: step.wait.onTimeout } : {}),
      })}`,
    ];
  }
  if ('expect' in step) {
    const lines: string[] = [`${dash}expect:`];
    // Bước ở indent 6 (`      - expect:`) → item ở indent 8, key tiếp ở indent 10.
    const itemDash = `${dash.slice(0, -2)}  - `;
    const itemCont = `${dash.slice(0, -2)}    `;
    for (const e of step.expect) lines.push(...serializeExpectItem(e, itemDash, itemCont));
    return lines;
  }
  if ('run' in step) {
    return [
      `${dash}run: ${flowMap({
        macro: step.run.macro,
        ...(step.run.args !== undefined ? { args: step.run.args } : {}),
      })}`,
    ];
  }
  if ('log' in step) return [`${dash}log: ${q(step.log)}`];
  if ('clearFault' in step) {
    return [
      `${dash}clearFault: ${typeof step.clearFault === 'string' ? step.clearFault : flowMap(step.clearFault)}`,
    ];
  }
  if ('pulse' in step) {
    return [
      `${dash}pulse: ${flowMap({
        tag: step.pulse.tag,
        ms: step.pulse.ms,
        ...(step.pulse.value !== undefined ? { value: step.pulse.value } : {}),
      })}`,
    ];
  }
  throw new Error(`serializeGeneratedTestFile: bước không hỗ trợ: ${Object.keys(step)[0] ?? '?'}`);
}

/** Serialize file test sinh thành YAML tất định (header GENERATED + key cố định). */
export function serializeGeneratedTestFile(file: GeneratedTestFile, sourceRef: string): string {
  const lines: string[] = [
    `# GENERATED by vcs ce generate — DO NOT EDIT. source: ${sourceRef}`,
    `suite: ${scalar(file.suite)}`,
    `description: ${scalar(file.description)}`,
    'config:',
    '  defaults:',
    `    responseWindowMs: ${String(file.config.defaults.responseWindowMs)}`,
    `    toleranceMs: ${String(file.config.defaults.toleranceMs)}`,
    `    maxSimTimeMs: ${String(file.config.defaults.maxSimTimeMs)}`,
    `    maxWallTimeMs: ${String(file.config.defaults.maxWallTimeMs)}`,
    'tests:',
  ];
  for (const t of file.tests) {
    lines.push(`  - id: ${scalar(t.id)}`);
    lines.push(`    title: ${q(t.title)}`);
    lines.push(`    requirement: ${flowValue(t.requirement)}`);
    lines.push(`    isolation: ${t.isolation}`);
    lines.push(t.setup.length > 0 ? '    setup:' : '    setup: []');
    for (const s of t.setup) lines.push(...serializeStep(s, '      - '));
    lines.push(t.steps.length > 0 ? '    steps:' : '    steps: []');
    for (const s of t.steps) lines.push(...serializeStep(s, '      - '));
    lines.push(t.teardown.length > 0 ? '    teardown:' : '    teardown: []');
    for (const s of t.teardown) lines.push(...serializeStep(s, '      - '));
    lines.push(`    generated: ${flowMap(t.generated)}`);
  }
  return `${lines.join('\n')}\n`;
}

// --- Helpers resolve (dùng lại luật resolver, không nhân bản) ---

function modelOf(ctx: ResolverContext, equipment: EquipmentInstance) {
  return (ctx.registry ?? defaultRegistry).get(equipment.model);
}

function findEquipment(ctx: ResolverContext, id: string): EquipmentInstance | undefined {
  return ctx.equipment.find((e) => e.id === id);
}

/** Biểu thức "đang chạy" (lệnh) của thiết bị — inhibit never (§9.3). */
export function runningExprFor(eqId: string, ctx: ResolverContext): string | undefined {
  const b = ctx.bindings?.equipment[eqId];
  if (b?.runningExpr !== undefined) return b.runningExpr;
  const eq = findEquipment(ctx, eqId);
  if (eq === undefined) return undefined;
  const model = modelOf(ctx, eq);
  if (model === undefined || !model.roles.some((r) => r.role === 'runCmd')) return undefined;
  return `$${eqId}.runCmd == true`;
}

/** Biểu thức "có phản hồi chạy" — đối chứng dương (§9.3): runFb nếu có role. */
export function feedbackExprFor(eqId: string, ctx: ResolverContext): string | undefined {
  const eq = findEquipment(ctx, eqId);
  if (eq === undefined) return undefined;
  const model = modelOf(ctx, eq);
  if (model !== undefined && model.roles.some((r) => r.role === 'runFb')) {
    return `$${eqId}.runFb == true`;
  }
  return runningExprFor(eqId, ctx);
}

/** Biểu thức "đã dừng" của thiết bị — negative check (§9.2): observe của
 *  cell stop tổng hợp (tái dùng đúng luật resolver, kể cả van 1/2 cuộn). */
function stoppedExprFor(eqId: string, ctx: ResolverContext): string | undefined {
  const effectId = `__negative_${eqId}`;
  const cell: Cell = {
    cause: '',
    effect: effectId,
    action: 'stop',
    symbol: '',
    src: { file: '', line: 1, col: 1 },
  };
  const matrix: CeMatrix | undefined =
    ctx.matrix === undefined
      ? undefined
      : {
          ...ctx.matrix,
          effects: [
            ...ctx.matrix.effects,
            {
              id: effectId,
              verb: 'stop',
              equipmentId: eqId,
              description: '',
              confidence: 1,
              reasons: [],
            },
          ],
        };
  const r = resolveEffectObserve(cell, { ...ctx, ...(matrix !== undefined ? { matrix } : {}) });
  return r.kind === 'observe' ? r.expr : undefined;
}

function bindingsActionToStep(action: BindingsAction): GeneratedStep {
  if ('pulse' in action) return { pulse: { tag: action.pulse.tag, ms: action.pulse.ms } };
  return { set: action.set };
}

/** Bước khởi động thiết bị: macro chuẩn khi start là xung `START_<EQ>` và
 *  model có role runFb (Bảng 2); nếu không, dùng bindings action + wait
 *  cho tới khi chạy. Motor template luôn dùng bindings action (B38). */
export function startSteps(
  eqId: string,
  ctx: ResolverContext,
  timeoutMs: number,
  useMacro: boolean,
): GeneratedStep[] {
  const action = ctx.bindings?.equipment[eqId]?.start;
  const eq = findEquipment(ctx, eqId);
  const model = eq === undefined ? undefined : modelOf(ctx, eq);
  const hasRunFb = model !== undefined && model.roles.some((r) => r.role === 'runFb');
  if (
    useMacro &&
    action !== undefined &&
    'pulse' in action &&
    action.pulse.tag === `START_${eqId}` &&
    hasRunFb
  ) {
    return [{ run: { macro: 'std.startEquipment', args: { eq: eqId, timeout: formatDuration(timeoutMs) } } }];
  }
  if (action === undefined) return [];
  const steps: GeneratedStep[] = [bindingsActionToStep(action)];
  const running = feedbackExprFor(eqId, ctx) ?? runningExprFor(eqId, ctx);
  if (running !== undefined) steps.push({ wait: { until: running, timeout: timeoutMs } });
  return steps;
}

/** Bước phát lệnh start (không đợi chạy) — inhibit (§9.3). */
export function pressStartSteps(eqId: string, ctx: ResolverContext, useMacro: boolean): GeneratedStep[] {
  const action = ctx.bindings?.equipment[eqId]?.start;
  if (
    useMacro &&
    action !== undefined &&
    'pulse' in action &&
    action.pulse.tag === `START_${eqId}`
  ) {
    return [{ run: { macro: 'std.pressStart', args: { eq: eqId } } }];
  }
  if (action === undefined) return [];
  return [bindingsActionToStep(action)];
}

// --- Sinh test ---

export interface GenerateCeOptions {
  matrixName: string;
  /** `file#sha` của file normalized nguồn (cho header GENERATED). */
  sourceRef: string;
  tags: TagDef[];
  equipment: EquipmentInstance[];
  registry?: ModelRegistry;
  bindings: Bindings;
}

export interface GenerateCeResult {
  testFile: GeneratedTestFile;
  yaml: string;
  unbound: GeneratedUnbound[];
  unboundYaml: string;
  hash: string;
}

const STOP_ACTIONS = new Set(['stop', 'trip', 'close']);

/** Sinh test cho toàn bộ ma trận (M3 §9.1–§9.4). */
export function generateCeTests(matrix: CeMatrix, bindings: Bindings, opts: GenerateCeOptions): GenerateCeResult {
  const ctx: ResolverContext = {
    tags: opts.tags,
    equipment: opts.equipment,
    ...(opts.registry !== undefined ? { registry: opts.registry } : {}),
    bindings,
    matrix,
  };
  const defaults = bindings.global.defaults;
  const responseWindow = defaults.responseWindowMs;
  const tol = defaults.toleranceMs;
  const startTimeout = defaults.startTimeout;
  const negativeMode = defaults.negativeChecks;
  const exempt = new Set(bindings.global.exempt);

  const tests: GeneratedTest[] = [];
  const unbound: GeneratedUnbound[] = [];

  const causes = [...matrix.causes].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const cause of causes) {
    if (bindings.global.skipGenerated.includes(cause.id)) continue;
    const cells = matrix.cells
      .filter((c) => c.cause === cause.id)
      .sort((a, b) => (a.effect < b.effect ? -1 : a.effect > b.effect ? 1 : 0));
    if (cells.length === 0) {
      unbound.push({ cause: cause.id, reason: `hàng ${cause.id} không có cell nào (CE-W001) — bỏ qua` });
      continue;
    }
    const stimulus = resolveCauseStimulus(cause, ctx);
    if (stimulus.kind === 'unbound') {
      unbound.push({
        cause: cause.id,
        reason: stimulus.reason,
        ...(stimulus.hint !== undefined ? { hint: stimulus.hint.steps } : {}),
      });
      continue;
    }
    const pre = resolvePreconditions(cells, cause, ctx);
    if (pre.unbound.length > 0) {
      for (const reason of pre.unbound) unbound.push({ cause: cause.id, reason });
      continue;
    }
    const failedEffects = new Set(pre.failed.map((f) => f.effect));
    for (const f of pre.failed) unbound.push({ cause: cause.id, effect: f.effect, reason: f.reason });

    // Observe từng cell (cell lỗi → UNBOUND, các cell còn lại vẫn sinh).
    const observes: { cell: Cell; expr: string }[] = [];
    const inhibits: { cell: Cell; equipmentId: string }[] = [];
    for (const cell of cells) {
      if (failedEffects.has(cell.effect)) continue;
      const effect = matrix.effects.find((e) => e.id === cell.effect);
      const eqId = effect?.equipmentId;
      if (cell.action === 'inhibit') {
        if (eqId === undefined) {
          unbound.push({
            cause: cause.id,
            effect: cell.effect,
            reason: `effect ${cell.effect} (inhibit) không có equipment trong ma trận — không suy ra được observe`,
          });
          continue;
        }
        if (runningExprFor(eqId, ctx) === undefined) {
          unbound.push({
            cause: cause.id,
            effect: cell.effect,
            reason: `inhibit ${eqId}: model không có role runCmd và không có runningExpr trong bindings — không suy ra được observe`,
          });
          continue;
        }
        inhibits.push({ cell, equipmentId: eqId });
        continue;
      }
      const r = resolveEffectObserve(cell, ctx);
      if (r.kind === 'unbound') {
        unbound.push({ cause: cause.id, effect: cell.effect, reason: r.reason });
        continue;
      }
      if (r.kind === 'observe' && r.expr !== undefined) observes.push({ cell, expr: r.expr });
    }
    if (observes.length === 0 && inhibits.length === 0) continue;

    const started = new Set(pre.started);
    const inhibitedEqs = new Set(inhibits.map((i) => i.equipmentId));
    // STOP-effects của hàng (kể cả cell observe UNBOUND — thiết bị vẫn dừng
    // theo C&E nên không được đưa vào negative check).
    const stopEffects = new Set<string>();
    for (const cell of cells) {
      if (!STOP_ACTIONS.has(cell.action)) continue;
      const eqId = matrix.effects.find((e) => e.id === cell.effect)?.equipmentId;
      if (eqId !== undefined && started.has(eqId)) stopEffects.add(eqId);
    }

    // Negative set (§9.2): scoped = started ∖ STOP-effects ∖ exempt;
    // all = mọi thiết bị có binding start ∖ STOP-effects ∖ exempt.
    let setupStarts: string[];
    if (negativeMode === 'all') {
      const order = bindings.global.startOrder;
      const allWithStart = Object.keys(bindings.equipment)
        .filter((id) => bindings.equipment[id]?.start !== undefined)
        .sort((a, b) => {
          const ia = order.indexOf(a);
          const ib = order.indexOf(b);
          if (ia >= 0 && ib >= 0) return ia - ib;
          if (ia >= 0) return -1;
          if (ib >= 0) return 1;
          return a < b ? -1 : a > b ? 1 : 0;
        });
      setupStarts = allWithStart.filter((id) => !inhibitedEqs.has(id));
    } else {
      setupStarts = [...pre.started];
    }
    const negativeEqs =
      negativeMode === 'off'
        ? []
        : setupStarts.filter((id) => !stopEffects.has(id) && !exempt.has(id));
    const negativeItems: TestExpect[] = [];
    for (const eqId of negativeEqs) {
      const expr = stoppedExprFor(eqId, ctx);
      if (expr === undefined) continue;
      negativeItems.push({
        never: expr,
        message: `Negative check: ${eqId} không bị dừng bởi ${cause.id}`,
        requirement: [cause.id],
      });
    }

    const setup: GeneratedStep[] = [
      ...bindings.global.setup.map((s) => bindingsStepToTestStep(s)),
    ];
    for (const eqId of setupStarts) setup.push(...startSteps(eqId, ctx, startTimeout, true));

    const steps: GeneratedStep[] = [{ log: `Kích cause: ${cause.description}` }];
    if (negativeItems.length > 0) steps.push({ expect: negativeItems });
    steps.push(...stimulus.steps.map((s) => bindingsStepToTestStep(s)));
    for (const { equipmentId } of inhibits) {
      steps.push(...pressStartSteps(equipmentId, ctx, true));
    }
    const observeItems: TestExpect[] = [];
    const observeSpecs: { effect: string; expr: string }[] = [];
    for (const { cell, expr } of observes) {
      const effect = matrix.effects.find((e) => e.id === cell.effect);
      const eqId = effect?.equipmentId ?? '';
      const delay = cell.delayMs ?? 0;
      const within = delay > 0 ? delay + tol : responseWindow;
      observeItems.push({
        within,
        assert: expr,
        ...(delay > 0 ? { notBefore: Math.max(0, delay - tol) } : {}),
        message: `C&E ${cause.id} → E-${eqId} (${cell.symbol})`,
        requirement: [cause.id],
        ceCell: { cause: cause.id, effect: cell.effect },
      });
      observeSpecs.push({ effect: cell.effect, expr });
    }
    for (const { cell, equipmentId } of inhibits) {
      const running = runningExprFor(equipmentId, ctx);
      if (running === undefined) continue;
      observeItems.push({
        never: running,
        for: responseWindow,
        message: `C&E ${cause.id} → E-${equipmentId} (${cell.symbol}): khóa khởi động`,
        requirement: [cause.id],
        ceCell: { cause: cause.id, effect: cell.effect },
      });
      observeSpecs.push({ effect: cell.effect, expr: running });
    }
    if (observeItems.length > 0) steps.push({ expect: observeItems });

    const cellsInTest = cells.filter((c) => !failedEffects.has(c.effect));
    const hashInput = {
      matrix: opts.matrixName,
      cause: cause.id,
      cells: cellsInTest.map((c) => ({
        effect: c.effect,
        action: c.action,
        delayMs: c.delayMs ?? 0,
        symbol: c.symbol,
      })),
      stimulus: stimulus.steps,
      observes: observeSpecs,
      preconditions: [...pre.started],
      defaults: {
        responseWindowMs: responseWindow,
        toleranceMs: tol,
        negativeChecks: negativeMode,
        startTimeout,
      },
    };
    const row = cause.src?.line ?? 1;
    tests.push({
      id: cause.id,
      title: `C&E ${cause.id} — ${cause.description}`,
      requirement: [cause.id],
      isolation: 'baseline',
      setup,
      steps,
      teardown: [{ clearFault: 'all' }],
      generated: { source: 'ce', matrix: opts.matrixName, row, hash: sha256Hex(canonicalJson(hashInput)) },
    });

    // Đối chứng dương cho inhibit (§9.3): bắt buộc kèm, không áp cause.
    if (inhibits.length > 0) {
      const controlSteps: GeneratedStep[] = [];
      const controlItems: TestExpect[] = [];
      for (const { equipmentId } of inhibits) {
        controlSteps.push(...startSteps(equipmentId, ctx, startTimeout, true));
        const feedback = feedbackExprFor(equipmentId, ctx);
        if (feedback !== undefined) {
          controlItems.push({
            within: startTimeout,
            assert: feedback,
            message: `Đối chứng dương ${cause.id}: ${equipmentId} khởi động được khi không có cause`,
            requirement: [cause.id],
          });
        }
      }
      if (controlItems.length > 0) {
        controlSteps.push({ expect: controlItems });
        const controlHash = sha256Hex(
          canonicalJson({
            ...hashInput,
            cells: inhibits.map((i) => ({
              effect: i.cell.effect,
              action: i.cell.action,
              delayMs: i.cell.delayMs ?? 0,
              symbol: i.cell.symbol,
            })),
            stimulus: [],
            observes: controlItems.map((e) => ('assert' in e ? { assert: e.assert } : { assert: '' })),
          }),
        );
        tests.push({
          id: `${cause.id}_control`,
          title: `C&E ${cause.id} — đối chứng dương`,
          requirement: [cause.id],
          isolation: 'baseline',
          setup,
          steps: controlSteps,
          teardown: [{ clearFault: 'all' }],
          generated: { source: 'ce', matrix: opts.matrixName, row, hash: controlHash },
        });
      }
    }
  }

  const testFile: GeneratedTestFile = {
    suite: opts.matrixName,
    description: `Generated from C&E matrix ${opts.matrixName} (${opts.sourceRef.split('#')[0] ?? opts.sourceRef})`,
    config: {
      defaults: {
        responseWindowMs: responseWindow,
        toleranceMs: tol,
        maxSimTimeMs: GENERATED_MAX_SIM_MS,
        maxWallTimeMs: GENERATED_MAX_WALL_MS,
      },
    },
    tests,
  };
  const yaml = serializeGeneratedTestFile(testFile, opts.sourceRef);
  return {
    testFile,
    yaml,
    unbound,
    unboundYaml: serializeUnboundYaml(unbound, opts.matrixName),
    hash: sha256Hex(yaml),
  };
}

// --- `.unbound.yaml` ---

/** Serialize danh sách UNBOUND thành YAML (thứ tự ổn định theo cause/effect). */
export function serializeUnboundYaml(unbound: GeneratedUnbound[], matrixName: string): string {
  const sorted = [...unbound].sort((a, b) =>
    a.cause !== b.cause
      ? a.cause < b.cause
        ? -1
        : 1
      : (a.effect ?? '') < (b.effect ?? '')
        ? -1
        : (a.effect ?? '') > (b.effect ?? '')
          ? 1
          : 0,
  );
  const header =
    `# UNBOUND — C&E ${matrixName}: các cause/cell chưa sinh được test.\n` +
    `# Bổ sung bindings.yaml rồi chạy lại \`vcs ce generate\`.\n`;
  if (sorted.length === 0) return `${header}[]\n`;
  const docs = sorted.map((u) => {
    const out: Record<string, unknown> = { cause: u.cause };
    if (u.effect !== undefined) out.effect = u.effect;
    out.reason = u.reason;
    if (u.hint !== undefined) out.hint = u.hint;
    return out;
  });
  return header + stringifyYaml(docs);
}

/** Đọc lại `.unbound.yaml` (CLI `vcs test` dùng để xây `RunResult.ce`). */
export function parseUnboundYaml(text: string): GeneratedUnbound[] {
  const data: unknown = parseYaml(text);
  if (!Array.isArray(data)) return [];
  const out: GeneratedUnbound[] = [];
  for (const item of data) {
    if (typeof item !== 'object' || item === null) continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec['cause'] !== 'string') continue;
    const entry: GeneratedUnbound = { cause: rec['cause'], reason: '' };
    if (typeof rec['effect'] === 'string') entry.effect = rec['effect'];
    if (typeof rec['reason'] === 'string') entry.reason = rec['reason'];
    out.push(entry);
  }
  return out;
}

// --- Ma trận kết quả ---

const EXP_RANK: Record<TestStatus, number> = {
  PASS: 0,
  SKIP: 1,
  UNBOUND: 2,
  NOT_RUN: 3,
  FAIL: 4,
  ERROR: 5,
};

function expStatusToTestStatus(s: string): TestStatus {
  if (s === 'pass') return 'PASS';
  if (s === 'fail') return 'FAIL';
  if (s === 'error') return 'ERROR';
  return 'NOT_RUN';
}

/** Xây `CeResultMatrix` từ kết quả chạy (thuần — CLI `vcs test` gọi, B36). */
export function buildCeResultMatrix(
  matrix: CeMatrix,
  unbound: GeneratedUnbound[],
  results: TestResult[],
): CeResultMatrix {
  const unboundKeys = new Set(unbound.map((u) => `${u.cause}|${u.effect ?? ''}`));
  // Ô → trạng thái xấu nhất trong các expectation mang ceCell đó.
  const byCell = new Map<string, { status: TestStatus; tests: Set<string> }>();
  for (const test of results) {
    for (const exp of test.expectations) {
      if (exp.ceCell === undefined) continue;
      const key = `${exp.ceCell.cause}|${exp.ceCell.effect}`;
      const status = expStatusToTestStatus(exp.status);
      const cur = byCell.get(key);
      if (cur === undefined) {
        byCell.set(key, { status, tests: new Set([test.id]) });
      } else {
        if (EXP_RANK[status] > EXP_RANK[cur.status]) cur.status = status;
        cur.tests.add(test.id);
      }
    }
  }
  const byTestId = new Map(results.map((t) => [t.id, t]));
  const cells: CeResultCell[] = [...matrix.cells]
    .sort((a, b) =>
      a.cause !== b.cause ? (a.cause < b.cause ? -1 : 1) : a.effect < b.effect ? -1 : a.effect > b.effect ? 1 : 0,
    )
    .map((cell) => {
      const key = `${cell.cause}|${cell.effect}`;
      const base: CeResultCell = {
        cause: cell.cause,
        effect: cell.effect,
        action: cell.action,
        ...(cell.delayMs !== undefined ? { delayMs: cell.delayMs } : {}),
        status: 'NOT_RUN',
        tests: [],
      };
      // UNBOUND theo cell, hoặc theo cả hàng (unbound không có effect).
      if (unboundKeys.has(key) || unboundKeys.has(`${cell.cause}|`)) {
        base.status = 'UNBOUND';
        return base;
      }
      const hit = byCell.get(key);
      if (hit !== undefined) {
        base.status = hit.status;
        base.tests = [...hit.tests].sort();
        return base;
      }
      const test = byTestId.get(cell.cause);
      if (test !== undefined) {
        base.status = test.status;
        base.tests = [test.id];
        return base;
      }
      return base;
    });
  return { cells };
}
