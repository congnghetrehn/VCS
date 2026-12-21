// Generator test nhóm GS-01…GS-07 — @vcs/testing (M6 §9.4, P6.3.2;
// Q2/Q3 chốt A): hàm thuần từ sequence + bindings nhóm (lệnh PLC thật)
// → test DSL M3 (ordered/within/notBefore/never/stableFor), kiểm lại
// bằng loader M3 (lỗi → SEQ-E008 + 0 test). Thiếu binding/dữ liệu nào
// thì ca đó UNBOUND (SEQ-W001) kèm lý do cụ thể — không harness tự
// start từng máy, không suy lệnh nhóm từ lệnh thiết bị.

import { createHash } from 'node:crypto';

import { compileExpr, type ExprResolver, type ExprType } from '@vcs/expr';
import { defaultRegistry, type ModelRegistry } from '@vcs/plant';
import {
  GS_CASES,
  SEQ_CATALOG,
  diag,
  type Bindings,
  type BindingsAction,
  type BindingsGroup,
  type Diagnostic,
  type EquipmentInstance,
  type GsCase,
  type SequenceDef,
  type TagDef,
  type TopologyFile,
} from '@vcs/schemas';

import {
  canonicalJson,
  serializeGeneratedTestFile,
  type GeneratedStep,
  type GeneratedTest,
  type GeneratedTestFile,
} from '../ce/generate.js';
import { loadTestFile } from '../dsl/load.js';
import type { TestExpect } from '../dsl/schema.js';

export interface SequenceTemplateProvenance {
  id: string;
  version: number;
  hash: string;
}

export interface SequenceGenerateContext {
  equipment: readonly EquipmentInstance[];
  bindings: Bindings;
  /**
   * Tag của dự án để kiểm tham chiếu (equipment/expr/tag lệnh nhóm)
   * trước khi sinh: lỗi SEQ-E003/E004/E005 → ca generated thành
   * UNBOUND kèm diagnostic, không trả test trên tham chiếu treo.
   * Biên I/O (server/library) bắt buộc cấp; vắng = chỉ kiểm hình dạng
   * (test đơn vị generator thuần).
   */
  tags?: readonly TagDef[];
  /** Topology vật liệu khi sequence không khai materialPath (GS-04). */
  topology?: TopologyFile;
  registry?: ModelRegistry;
  stepMs?: number;
  /** Template lõi sinh test (mặc định core.sequence.group_start v2). */
  template?: SequenceTemplateProvenance;
  /** Hash sequence từ @vcs/analysis; vắng → tự tính canonical tại đây. */
  sequenceHash?: string;
}

export interface SequenceCaseResult {
  case: GsCase;
  status: 'generated' | 'unbound' | 'na';
  code?: string;
  reason?: string;
  tests: GeneratedTest[];
  yaml: string;
}

export interface SequenceGenerateResult {
  sequenceId: string;
  hash: string;
  cases: SequenceCaseResult[];
  /** YAML DSL M3 gộp mọi test generated (rỗng khi không có test). */
  yaml: string;
  diagnostics: Diagnostic[];
}

const DEFAULT_TEMPLATE: SequenceTemplateProvenance = {
  id: 'core.sequence.group_start',
  version: 2,
  hash: '',
};

function seqDiag(code: string, severity: Diagnostic['severity'], message: string): Diagnostic {
  return diag(code, severity, message, undefined, SEQ_CATALOG.get(code)?.hint);
}

function actionSteps(action: BindingsAction | { set: Record<string, boolean | number | string> }): GeneratedStep[] {
  if ('pulse' in action) return [{ pulse: { tag: action.pulse.tag, ms: action.pulse.ms } }];
  return [{ set: { ...action.set } }];
}

interface Env {
  seq: SequenceDef;
  ctx: SequenceGenerateContext;
  group: BindingsGroup | undefined;
  registry: ModelRegistry;
  responseMs: number;
  toleranceMs: number;
  template: SequenceTemplateProvenance;
  hash: string;
}

function equipmentOf(env: Env, id: string): EquipmentInstance | undefined {
  return env.ctx.equipment.find((e) => e.id === id);
}

/** Biểu thức quan sát đang chạy của một thiết bị (bindings hoặc role). */
function eqRunningExpr(env: Env, eq: string): string {
  const b = env.ctx.bindings.equipment[eq];
  if (b?.runningExpr !== undefined) return b.runningExpr;
  const inst = equipmentOf(env, eq);
  if (inst?.signals?.['runFb'] !== undefined) return `$${eq}.runFb == true`;
  return `$${eq}.runCmd == true`;
}

function eqStoppedExpr(env: Env, eq: string): string {
  const b = env.ctx.bindings.equipment[eq];
  if (b?.stoppedExpr !== undefined) return b.stoppedExpr;
  return `$${eq}.runCmd == false`;
}

function groupRunningExpr(env: Env): string {
  if (env.group?.runningExpr !== undefined) return env.group.runningExpr;
  return env.seq.group.map((eq) => `(${eqRunningExpr(env, eq)})`).join(' and ');
}

function groupStoppedExpr(env: Env): string {
  if (env.group?.stoppedExpr !== undefined) return env.group.stoppedExpr;
  return env.seq.group.map((eq) => `(${eqStoppedExpr(env, eq)})`).join(' and ');
}

function totalMs(steps: SequenceDef['start']): number {
  return steps.reduce((n, s) => n + s.delay + s.timeout, 0);
}

function cumulativeMs(steps: SequenceDef['start'], index: number): number {
  return steps.slice(0, index + 1).reduce((n, s) => n + s.delay + s.timeout, 0);
}

/** Fault mất feedback chạy (GS-02): preset noRunFeedback ưu tiên. */
function feedbackFaultStep(env: Env, eq: string): GeneratedStep | undefined {
  const inst = equipmentOf(env, eq);
  const model = inst !== undefined ? env.registry.get(inst.model) : undefined;
  if (model === undefined) return undefined;
  if (model.presets?.['noRunFeedback'] !== undefined) {
    return { inject: { equipment: eq, preset: 'noRunFeedback' } };
  }
  if (model.faults.some((f) => f.id === 'failToStart')) {
    return { inject: { equipment: eq, fault: 'failToStart' } };
  }
  return undefined;
}

/** Fault trip chốt (GS-04/GS-07): overload/vfdTrip/pullCordTrip ưu tiên. */
function tripFaultStep(env: Env, eq: string): GeneratedStep | undefined {
  const inst = equipmentOf(env, eq);
  const model = inst !== undefined ? env.registry.get(inst.model) : undefined;
  if (model === undefined) return undefined;
  for (const fault of ['overload', 'vfdTrip', 'pullCordTrip']) {
    if (model.faults.some((f) => f.id === fault)) {
      return { inject: { equipment: eq, fault } };
    }
  }
  return undefined;
}

function upstreamOf(env: Env, eq: string): string[] | undefined {
  const seq = env.seq;
  if (seq.materialPath !== undefined) {
    const idx = seq.materialPath.indexOf(eq);
    if (idx < 0) return undefined;
    return seq.materialPath.slice(0, idx).filter((e) => seq.group.includes(e));
  }
  const topology = env.ctx.topology;
  if (topology !== undefined && topology.edges.some((e) => e.kind === 'material')) {
    const parents = new Map<string, string[]>();
    for (const e of topology.edges) {
      if (e.kind !== 'material') continue;
      const list = parents.get(e.to) ?? [];
      list.push(e.from);
      parents.set(e.to, list);
    }
    const seen = new Set<string>();
    const queue = [...(parents.get(eq) ?? [])];
    while (queue.length > 0) {
      const cur = queue.shift() as string;
      if (seen.has(cur)) continue;
      seen.add(cur);
      queue.push(...(parents.get(cur) ?? []));
    }
    return seq.group.filter((e) => seen.has(e));
  }
  return undefined;
}

function downstreamOf(env: Env, eq: string): string[] | undefined {
  const seq = env.seq;
  if (seq.materialPath !== undefined) {
    const idx = seq.materialPath.indexOf(eq);
    if (idx < 0) return undefined;
    return seq.materialPath.slice(idx + 1).filter((e) => seq.group.includes(e));
  }
  const topology = env.ctx.topology;
  if (topology !== undefined && topology.edges.some((e) => e.kind === 'material')) {
    const children = new Map<string, string[]>();
    for (const e of topology.edges) {
      if (e.kind !== 'material') continue;
      const list = children.get(e.from) ?? [];
      list.push(e.to);
      children.set(e.from, list);
    }
    const seen = new Set<string>();
    const queue = [...(children.get(eq) ?? [])];
    while (queue.length > 0) {
      const cur = queue.shift() as string;
      if (seen.has(cur)) continue;
      seen.add(cur);
      queue.push(...(children.get(cur) ?? []));
    }
    return seq.group.filter((e) => seen.has(e));
  }
  return undefined;
}

/** Thiết bị trip đại diện: giữa materialPath (trong group) hoặc giữa group. */
function tripEquipment(env: Env): string {
  const inPath = (env.seq.materialPath ?? []).filter((e) => env.seq.group.includes(e));
  const list = inPath.length >= 2 ? inPath : env.seq.group;
  return list[Math.floor(list.length / 2)] as string;
}

function setupSteps(env: Env, running: boolean): GeneratedStep[] {
  const steps: GeneratedStep[] = env.ctx.bindings.global.setup.map((s) => ({
    set: { ...s.set },
  }));
  if (running && env.group?.start !== undefined) {
    steps.push(...actionSteps(env.group.start));
    steps.push({
      wait: {
        until: groupRunningExpr(env),
        timeout: totalMs(env.seq.start) + env.toleranceMs,
      },
    });
  }
  return steps;
}

function teardownSteps(env: Env): GeneratedStep[] {
  const steps: GeneratedStep[] = [{ clearFault: 'all' }];
  if (env.group?.estopRestore !== undefined) steps.push(...actionSteps(env.group.estopRestore));
  for (const p of env.group?.permissives ?? []) steps.push(...actionSteps(p.restore));
  if (env.group?.stop !== undefined) steps.push(...actionSteps(env.group.stop));
  return steps;
}

function makeTest(
  env: Env,
  gsCase: GsCase,
  suffix: string,
  title: string,
  setup: GeneratedStep[],
  steps: GeneratedStep[],
): GeneratedTest {
  return {
    id: `GS_${env.seq.id}_${gsCase}${suffix}`,
    title,
    requirement: [gsCase, env.seq.id],
    tags: ['fat', 'sequence'],
    isolation: 'baseline',
    setup,
    steps,
    teardown: teardownSteps(env),
    generated: {
      source: 'sequence',
      template: env.template.id,
      version: env.template.version,
      hash: env.hash,
      sequence: env.seq.id,
      case: gsCase,
    },
  };
}

type CaseBuild =
  | { status: 'generated'; tests: GeneratedTest[] }
  | { status: 'unbound'; reason: string };

function unbound(reasons: string[]): CaseBuild {
  return { status: 'unbound', reason: [...new Set(reasons)].join('; ') };
}

function missingGroup(env: Env, field: 'start' | 'stop' | 'reset' | 'estop' | 'estopRestore' | 'faultExpr'): string | undefined {
  if (env.group === undefined) {
    return `chưa có bindings groups.${env.seq.id} trong tests/bindings.yaml (lệnh PLC thật của nhóm)`;
  }
  const value = env.group[field];
  if (value === undefined) {
    return `bindings groups.${env.seq.id} thiếu ${field}`;
  }
  // Action set rỗng không ghi tag nào — không phải lệnh PLC thật, coi
  // như thiếu binding thay vì sinh test bound giả (gate P6.3.2; schema
  // bindings cũng từ chối set rỗng ở biên nạp file).
  if (typeof value === 'object' && 'set' in value && Object.keys(value.set).length === 0) {
    return `bindings groups.${env.seq.id}.${field} là set rỗng (không ghi tag nào) — khai lệnh PLC thật`;
  }
  if (typeof value === 'string' && value.trim() === '') {
    return `bindings groups.${env.seq.id} thiếu ${field}`;
  }
  return undefined;
}

function missingWaitFor(env: Env, section: 'start' | 'stop'): string[] {
  return env.seq[section]
    .filter((s) => s.waitFor === undefined)
    .map((s) => `sequence ${section}.${s.eq} thiếu waitFor`);
}

function buildGs01(env: Env): CaseBuild {
  const reasons = [
    ...(missingGroup(env, 'start') !== undefined ? [missingGroup(env, 'start') as string] : []),
    ...missingWaitFor(env, 'start'),
  ];
  if (reasons.length > 0) return unbound(reasons);
  const seq = env.seq;
  const total = totalMs(seq.start) + env.toleranceMs;
  const expects: TestExpect[] = [
    {
      ordered: {
        events: seq.start.map((s) => s.waitFor as string),
        within: total,
      },
      message: `GS-01: khởi động đúng thứ tự ${seq.start.map((s) => s.eq).join(' → ')}`,
      requirement: ['GS-01'],
    },
    ...seq.start.map(
      (s, i): TestExpect => ({
        within: cumulativeMs(seq.start, i) + env.toleranceMs,
        assert: s.waitFor as string,
        message: `GS-01: ${s.eq} có feedback trong timeout bước`,
        requirement: ['GS-01'],
      }),
    ),
    {
      stableFor: { assert: groupRunningExpr(env), duration: env.responseMs, within: total + env.responseMs },
      message: 'GS-01: cả nhóm chạy ổn định sau khởi động',
      requirement: ['GS-01'],
    },
  ];
  if (env.group?.faultExpr !== undefined) {
    expects.push({
      never: env.group.faultExpr,
      for: env.responseMs,
      message: 'GS-01: không báo lỗi nhóm khi khởi động bình thường',
      requirement: ['GS-01'],
    });
  }
  return {
    status: 'generated',
    tests: [
      makeTest(env, 'GS-01', '', `Sequence ${seq.id} — GS-01 khởi động nhóm`, setupSteps(env, false), [
        { log: `GS-01: lệnh start nhóm ${seq.id}` },
        ...actionSteps(env.group?.start as BindingsAction),
        { expect: expects },
      ]),
    ],
  };
}

function buildGs02(env: Env): CaseBuild {
  const reasons = [
    ...(missingGroup(env, 'start') !== undefined ? [missingGroup(env, 'start') as string] : []),
    ...(missingGroup(env, 'faultExpr') !== undefined ? [missingGroup(env, 'faultExpr') as string] : []),
    ...missingWaitFor(env, 'start'),
  ];
  const faultIndex = Math.min(1, env.seq.start.length - 1);
  const faultEq = env.seq.start[faultIndex]?.eq as string;
  const inject = feedbackFaultStep(env, faultEq);
  if (inject === undefined) {
    reasons.push(`thiết bị ${faultEq} không có preset noRunFeedback/fault failToStart để gây mất feedback`);
  }
  if (reasons.length > 0) return unbound(reasons);
  const seq = env.seq;
  const started = seq.start.slice(0, faultIndex).map((s) => s.eq);
  const later = seq.start.slice(faultIndex + 1).map((s) => s.eq);
  const deadline = cumulativeMs(seq.start, faultIndex) + env.toleranceMs + env.responseMs;
  const expects: TestExpect[] = [
    {
      within: deadline,
      assert: env.group?.faultExpr as string,
      message: `GS-02: mất feedback ${faultEq} thì nhóm báo lỗi (nguyên nhân)`,
      requirement: ['GS-02'],
    },
  ];
  if (seq.abortPolicy === 'stopStarted') {
    for (const eq of [...started, faultEq]) {
      expects.push({
        within: deadline + env.responseMs,
        assert: eqStoppedExpr(env, eq),
        message: `GS-02: abortPolicy stopStarted dừng ${eq} đã khởi động`,
        requirement: ['GS-02'],
      });
    }
  } else {
    for (const eq of started) {
      expects.push({
        stableFor: { assert: eqRunningExpr(env, eq), duration: env.responseMs, within: deadline + env.responseMs },
        message: `GS-02: abortPolicy leave giữ ${eq} đang chạy`,
        requirement: ['GS-02'],
      });
    }
  }
  for (const eq of later) {
    expects.push({
      never: eqRunningExpr(env, eq),
      for: deadline,
      message: `GS-02: bước sau ${eq} không khởi động khi abort`,
      requirement: ['GS-02'],
    });
  }
  return {
    status: 'generated',
    tests: [
      makeTest(env, 'GS-02', '', `Sequence ${seq.id} — GS-02 mất feedback ${faultEq}`, [
        ...setupSteps(env, false),
        inject as GeneratedStep,
      ], [
        { log: `GS-02: start nhóm khi ${faultEq} mất feedback` },
        ...actionSteps(env.group?.start as BindingsAction),
        { expect: expects },
      ]),
    ],
  };
}

function buildGs03(env: Env): CaseBuild {
  const reasons = [
    ...(missingGroup(env, 'stop') !== undefined ? [missingGroup(env, 'stop') as string] : []),
    ...(missingGroup(env, 'start') !== undefined
      ? [`setup GS-03 cần lệnh start nhóm để đưa nhóm vào chạy: ${missingGroup(env, 'start') as string}`]
      : []),
    ...missingWaitFor(env, 'stop'),
  ];
  if (reasons.length > 0) return unbound(reasons);
  const seq = env.seq;
  const total = totalMs(seq.stop) + env.toleranceMs;
  let delayBefore = 0;
  const expects: TestExpect[] = [
    {
      ordered: { events: seq.stop.map((s) => s.waitFor as string), within: total },
      message: `GS-03: dừng đúng thứ tự ${seq.stop.map((s) => s.eq).join(' → ')}`,
      requirement: ['GS-03'],
    },
  ];
  seq.stop.forEach((s, i) => {
    delayBefore += s.delay;
    expects.push({
      within: cumulativeMs(seq.stop, i) + env.toleranceMs,
      assert: s.waitFor as string,
      ...(delayBefore > env.toleranceMs
        ? { notBefore: delayBefore - env.toleranceMs }
        : {}),
      message: `GS-03: ${s.eq} dừng trong timeout, không sớm hơn delay khai báo`,
      requirement: ['GS-03'],
    });
  });
  expects.push({
    stableFor: { assert: groupStoppedExpr(env), duration: env.responseMs, within: total + env.responseMs },
    message: 'GS-03: cả nhóm dừng ổn định sau lệnh stop',
    requirement: ['GS-03'],
  });
  return {
    status: 'generated',
    tests: [
      makeTest(env, 'GS-03', '', `Sequence ${seq.id} — GS-03 dừng nhóm`, setupSteps(env, true), [
        { log: `GS-03: lệnh stop nhóm ${seq.id}` },
        ...actionSteps(env.group?.stop as BindingsAction),
        { expect: expects },
      ]),
    ],
  };
}

function buildGs04(env: Env): CaseBuild {
  const reasons = [
    ...(missingGroup(env, 'start') !== undefined ? [missingGroup(env, 'start') as string] : []),
  ];
  const eq = tripEquipment(env);
  const inject = tripFaultStep(env, eq);
  if (inject === undefined) {
    reasons.push(`thiết bị ${eq} không có fault trip (overload/vfdTrip/pullCordTrip) để gây trip giữa chừng`);
  }
  const seq = env.seq;
  let stopEqs: string[] = [];
  let runEqs: string[] = [];
  if (seq.trip.propagation === 'upstream') {
    const up = upstreamOf(env, eq);
    const down = downstreamOf(env, eq);
    if (up === undefined || down === undefined) {
      reasons.push(
        'trip.propagation=upstream cần materialPath trong sequence hoặc cạnh material trong plant/topology.yaml để xét thượng/hạ nguồn',
      );
    } else {
      stopEqs = [...up, eq];
      runEqs = seq.trip.downstream === 'runOut' ? down : [];
      if (seq.trip.downstream === 'stop') stopEqs = [...stopEqs, ...down];
    }
  } else if (seq.trip.propagation === 'explicit') {
    stopEqs = [...(seq.trip.explicit ?? [])];
    runEqs = seq.group.filter((e) => !stopEqs.includes(e));
  } else {
    stopEqs = [eq];
    runEqs = seq.group.filter((e) => e !== eq);
  }
  if (reasons.length > 0) return unbound(reasons);
  const window = env.responseMs + seq.trip.delay + env.toleranceMs;
  const expects: TestExpect[] = stopEqs.map((e) => ({
    within: window,
    assert: eqStoppedExpr(env, e),
    ...(seq.trip.delay > env.toleranceMs
      ? { notBefore: seq.trip.delay - env.toleranceMs }
      : {}),
    message: `GS-04: trip ${eq} lan truyền dừng ${e} (${seq.trip.propagation})`,
    requirement: ['GS-04'],
  }));
  for (const e of runEqs) {
    expects.push({
      stableFor: { assert: eqRunningExpr(env, e), duration: env.responseMs, within: window + env.responseMs },
      message: `GS-04: ${e} chạy xả/giữ chạy khi trip ${eq}`,
      requirement: ['GS-04'],
    });
  }
  if (env.group?.faultExpr !== undefined) {
    expects.push({
      within: window,
      assert: env.group.faultExpr,
      message: `GS-04: trip ${eq} báo lỗi nhóm`,
      requirement: ['GS-04'],
    });
  }
  return {
    status: 'generated',
    tests: [
      makeTest(env, 'GS-04', '', `Sequence ${seq.id} — GS-04 trip ${eq}`, setupSteps(env, true), [
        { log: `GS-04: gây trip ${eq} khi nhóm đang chạy` },
        inject as GeneratedStep,
        { expect: expects },
      ]),
    ],
  };
}

function buildGs05(env: Env): CaseBuild {
  const reasons = [
    ...(missingGroup(env, 'start') !== undefined ? [missingGroup(env, 'start') as string] : []),
  ];
  if (env.seq.permissives.length === 0) {
    reasons.push(`sequence ${env.seq.id} chưa khai permissives nào để kiểm khóa khởi động`);
  }
  for (const p of env.seq.permissives) {
    const bound = env.group?.permissives?.find((b) => b.id === p.id);
    if (bound === undefined) {
      reasons.push(`bindings groups.${env.seq.id}.permissives thiếu block/restore cho permissive '${p.id}'`);
    } else if (
      Object.keys(bound.block.set).length === 0 ||
      Object.keys(bound.restore.set).length === 0
    ) {
      reasons.push(
        `bindings groups.${env.seq.id}.permissives '${p.id}' block/restore là set rỗng (không ghi tag nào)`,
      );
    }
  }
  if (reasons.length > 0) return unbound(reasons);
  const tests = env.seq.permissives.map((p) => {
    const bound = env.group?.permissives?.find((b) => b.id === p.id) as NonNullable<
      BindingsGroup['permissives']
    >[number];
    return makeTest(
      env,
      'GS-05',
      `_${p.id}`,
      `Sequence ${env.seq.id} — GS-05 permissive ${p.id}`,
      setupSteps(env, false),
      [
        { log: `GS-05: khóa permissive ${p.id} rồi start nhóm` },
        ...actionSteps(bound.block),
        // Chờ PLC scan thấy permissive đã khóa trước cạnh start (set +
        // pulse cùng tick có thể bị scan đọc trước khi set kịp).
        { wait: 300 },
        ...actionSteps(env.group?.start as BindingsAction),
        {
          expect: [
            {
              never: groupRunningExpr(env),
              for: env.responseMs,
              message: `GS-05: mất permissive ${p.id} (${p.expr}) thì nhóm không khởi động`,
              requirement: ['GS-05'],
            },
            {
              within: env.responseMs,
              assert: `not (${p.expr})`,
              message: `GS-05: permissive ${p.id} đang bị khóa thật`,
              requirement: ['GS-05'],
            },
          ],
        },
        // Chờ hết cửa sổ never trước khi khôi phục (expect không chặn
        // step kế; khôi phục sớm làm nhóm chạy trong cửa sổ never).
        { wait: env.responseMs },
        { log: `GS-05 đối chứng dương: khôi phục permissive ${p.id} rồi start lại` },
        ...actionSteps(bound.restore),
        { wait: 300 },
        ...actionSteps(env.group?.start as BindingsAction),
        {
          expect: [
            {
              within: totalMs(env.seq.start) + env.toleranceMs,
              assert: groupRunningExpr(env),
              message: `GS-05 đối chứng: permissive ${p.id} mở thì nhóm khởi động được`,
              requirement: ['GS-05'],
            },
          ],
        },
      ],
    );
  });
  return { status: 'generated', tests };
}

function buildGs06(env: Env): CaseBuild {
  const reasons = [
    ...(missingGroup(env, 'start') !== undefined ? [missingGroup(env, 'start') as string] : []),
    ...(missingGroup(env, 'estop') !== undefined ? [missingGroup(env, 'estop') as string] : []),
    ...(missingGroup(env, 'estopRestore') !== undefined
      ? [`khôi phục sau E-stop cần estopRestore: ${missingGroup(env, 'estopRestore') as string}`]
      : []),
  ];
  if (env.seq.restart.requiresReset && missingGroup(env, 'reset') !== undefined) {
    reasons.push(`khôi phục sau E-stop cần reset (restart.requiresReset): ${missingGroup(env, 'reset') as string}`);
  }
  if (reasons.length > 0) return unbound(reasons);
  const steps: GeneratedStep[] = [
    { log: `GS-06: E-stop nhóm ${env.seq.id} khi đang chạy` },
    ...actionSteps(env.group?.estop as { set: Record<string, boolean | number | string> }),
    {
      expect: [
        {
          within: env.responseMs + env.toleranceMs,
          assert: groupStoppedExpr(env),
          message: 'GS-06: E-stop dừng toàn bộ nhóm',
          requirement: ['GS-06'],
        },
        {
          // stableFor stoppedExpr thay vì never runningExpr: feedback
          // còn giữ trong stopDelay của plant sau khi lệnh đã gỡ.
          stableFor: {
            assert: groupStoppedExpr(env),
            duration: env.responseMs,
            within: env.responseMs + env.toleranceMs + env.responseMs,
          },
          message: 'GS-06: nhóm giữ dừng khi E-stop còn tác động',
          requirement: ['GS-06'],
        },
      ],
    },
    { log: 'GS-06 khôi phục: nhả E-stop, reset, start lại' },
    ...actionSteps(env.group?.estopRestore as { set: Record<string, boolean | number | string> }),
  ];
  if (env.seq.restart.requiresReset && env.group?.reset !== undefined) {
    steps.push(...actionSteps(env.group.reset));
  }
  steps.push(...actionSteps(env.group?.start as BindingsAction));
  steps.push({
    expect: [
      {
        within: totalMs(env.seq.start) + env.toleranceMs,
        assert: groupRunningExpr(env),
        message: 'GS-06: khôi phục sau E-stop khởi động lại được',
        requirement: ['GS-06'],
      },
    ],
  });
  return {
    status: 'generated',
    tests: [
      makeTest(env, 'GS-06', '', `Sequence ${env.seq.id} — GS-06 E-stop`, setupSteps(env, true), steps),
    ],
  };
}

function buildGs07(env: Env): CaseBuild {
  const reasons = [
    ...(missingGroup(env, 'start') !== undefined ? [missingGroup(env, 'start') as string] : []),
    ...(missingGroup(env, 'faultExpr') !== undefined
      ? [`kiểm lỗi chốt cần faultExpr: ${missingGroup(env, 'faultExpr') as string}`]
      : []),
  ];
  if (env.seq.restart.requiresReset && missingGroup(env, 'reset') !== undefined) {
    reasons.push(missingGroup(env, 'reset') as string);
  }
  const eq = tripEquipment(env);
  const inject = tripFaultStep(env, eq);
  if (inject === undefined) {
    reasons.push(`thiết bị ${eq} không có fault trip (overload/vfdTrip/pullCordTrip) để chốt lỗi`);
  }
  if (reasons.length > 0) return unbound(reasons);
  const window = env.responseMs + env.toleranceMs;
  const steps: GeneratedStep[] = [
    { log: `GS-07: gây trip ${eq} để chốt lỗi nhóm` },
    inject as GeneratedStep,
    {
      expect: [
        {
          within: window,
          assert: env.group?.faultExpr as string,
          message: `GS-07: trip ${eq} chốt lỗi nhóm`,
          requirement: ['GS-07'],
        },
        {
          stableFor: {
            assert: env.group?.faultExpr as string,
            duration: env.responseMs,
            within: window + env.responseMs,
          },
          message: 'GS-07: lỗi nhóm chốt giữ nguyên',
          requirement: ['GS-07'],
        },
      ],
    },
    { clearFault: { equipment: eq } },
    // Expect không chặn step kế trong executor: chờ plant hồi phục sau
    // clearFault (overloadResetMs) trước khi start/reset, nếu không
    // reset bị PLC từ chối vì overloadOk chưa trở lại.
    { wait: env.responseMs },
  ];
  if (env.seq.restart.requiresReset) {
    steps.push(
      { log: 'GS-07: start khi chưa reset phải bị khóa' },
      ...actionSteps(env.group?.start as BindingsAction),
      {
        expect: [
          {
            never: groupRunningExpr(env),
            for: env.responseMs,
            message: 'GS-07: chưa reset thì nhóm không khởi động lại',
            requirement: ['GS-07'],
          },
        ],
      },
      // Chờ hết cửa sổ never trước reset (expect không chặn step kế).
      { wait: env.responseMs },
      { log: `GS-07: reset (${env.seq.restart.resetScope}) rồi start lại` },
      ...actionSteps(env.group?.reset as BindingsAction),
      // Chờ PLC scan xử lý reset (xóa fault) trước cạnh start.
      { wait: 300 },
    );
  }
  steps.push(...actionSteps(env.group?.start as BindingsAction));
  steps.push({
    expect: [
      {
        within: totalMs(env.seq.start) + env.toleranceMs,
        assert: groupRunningExpr(env),
        message: 'GS-07: sau reset khởi động lại thành công',
        requirement: ['GS-07'],
      },
    ],
  });
  return {
    status: 'generated',
    tests: [
      makeTest(env, 'GS-07', '', `Sequence ${env.seq.id} — GS-07 restart sau trip ${eq}`, setupSteps(env, true), steps),
    ],
  };
}

const BOOL_OBS = new Set(['active', 'di', 'energized', 'moving', 'running']);

/**
 * Resolver expr từ equipment/tags — mirror `sequenceExprResolver` của
 * @vcs/analysis (testing không import analysis theo dep rule); kiểu
 * observable suy theo tên, giới hạn docs/open-questions.md/OQ-549.
 */
function exprResolver(
  equipment: readonly EquipmentInstance[],
  tags: readonly TagDef[],
): ExprResolver {
  const tagByName = new Map(tags.map((t) => [t.name, t]));
  const eqById = new Map(equipment.map((e) => [e.id, e]));
  const typeOf = (tag: TagDef): ExprType =>
    tag.type === 'Bool' ? 'bool' : tag.type === 'String' ? 'string' : 'number';
  const roleTag = (equip: string, role: string): string | undefined =>
    eqById.get(equip)?.signals?.[role];
  const resolved = (tag: TagDef | undefined) =>
    tag === undefined
      ? undefined
      : {
          type: typeOf(tag),
          area: tag.area,
          ...(tag.signal?.scaling !== undefined ? { scaling: tag.signal.scaling } : {}),
        };
  return {
    resolveTag: (name) => resolved(tagByName.get(name)),
    resolveRole: (equip, role) => {
      const name = roleTag(equip, role);
      return name === undefined ? undefined : resolved(tagByName.get(name));
    },
    resolveRoleTag: roleTag,
    resolveObs: (equip, obs) => {
      if (!eqById.has(equip)) return undefined;
      if (obs === 'state') return { type: 'string' };
      return { type: BOOL_OBS.has(obs) ? 'bool' : 'number' };
    },
    hasEquipment: (equip) => eqById.has(equip),
    tagNames: () => [...tagByName.keys()].sort(),
    equipmentNames: () => [...eqById.keys()].sort(),
    roleNames: (equip) => Object.keys(eqById.get(equip)?.signals ?? {}).sort(),
    obsNames: () => [],
  };
}

/**
 * Kiểm tham chiếu sequence + bindings nhóm với equipment/tags dự án
 * (SEQ-E003/E004/E005, cùng ngữ nghĩa validateSequence của analysis):
 * preview không được trả test generated trên thiết bị/tag/expr treo.
 */
function validateRefs(env: Env): Diagnostic[] {
  const tags = env.ctx.tags;
  if (tags === undefined) return [];
  const out: Diagnostic[] = [];
  const equipmentIds = new Set(env.ctx.equipment.map((e) => e.id));
  const tagNames = new Set(tags.map((t) => t.name));
  for (const eq of env.seq.group) {
    if (!equipmentIds.has(eq)) {
      out.push(seqDiag('SEQ-E003', 'error', `sequence ${env.seq.id} group thiết bị '${eq}' không có trong plant/equipment.yaml`));
    }
  }
  for (const eq of env.seq.materialPath ?? []) {
    if (!equipmentIds.has(eq)) {
      out.push(seqDiag('SEQ-E003', 'error', `sequence ${env.seq.id} materialPath thiết bị '${eq}' không có trong plant/equipment.yaml`));
    }
  }
  const resolver = exprResolver(env.ctx.equipment, tags);
  const checkExpr = (expr: string, label: string): void => {
    const r = compileExpr(expr, resolver, `sequences/${env.seq.id}.yaml`);
    if (!r.ok) {
      for (const d of r.diagnostics) {
        out.push(seqDiag('SEQ-E004', 'error', `${label} '${expr}': ${d.code}: ${d.message}`));
      }
    }
  };
  for (const section of ['start', 'stop'] as const) {
    for (const step of env.seq[section]) {
      if (step.waitFor !== undefined) {
        checkExpr(step.waitFor, `sequence ${env.seq.id} ${section}.${step.eq}.waitFor`);
      }
    }
  }
  for (const p of env.seq.permissives) {
    checkExpr(p.expr, `sequence ${env.seq.id} permissive ${p.id}.expr`);
  }
  for (const eq of env.seq.group) {
    const b = env.ctx.bindings.equipment[eq];
    if (b?.runningExpr !== undefined) checkExpr(b.runningExpr, `bindings equipment.${eq}.runningExpr`);
    if (b?.stoppedExpr !== undefined) checkExpr(b.stoppedExpr, `bindings equipment.${eq}.stoppedExpr`);
  }
  const group = env.group;
  if (group !== undefined) {
    for (const field of ['start', 'stop', 'reset', 'estop', 'estopRestore'] as const) {
      const action = group[field];
      if (action === undefined) continue;
      const actionTagNames = 'pulse' in action ? [action.pulse.tag] : Object.keys(action.set);
      for (const tag of actionTagNames) {
        if (!tagNames.has(tag)) {
          out.push(seqDiag('SEQ-E005', 'error', `bindings groups.${env.seq.id}.${field} tham chiếu tag '${tag}' không tồn tại`));
        }
      }
    }
    for (const field of ['runningExpr', 'stoppedExpr', 'faultExpr'] as const) {
      const expr = group[field];
      if (expr !== undefined) checkExpr(expr, `bindings groups.${env.seq.id}.${field}`);
    }
    const declared = new Set(env.seq.permissives.map((p) => p.id));
    const seen = new Set<string>();
    for (const p of group.permissives ?? []) {
      if (seen.has(p.id)) {
        out.push(seqDiag('SEQ-E005', 'error', `bindings groups.${env.seq.id}.permissives trùng id '${p.id}'`));
      }
      seen.add(p.id);
      if (!declared.has(p.id)) {
        out.push(seqDiag('SEQ-E005', 'error', `bindings groups.${env.seq.id}.permissives id '${p.id}' không khai trong sequence ${env.seq.id}`));
      }
      for (const field of ['block', 'restore'] as const) {
        for (const tag of Object.keys(p[field].set)) {
          if (!tagNames.has(tag)) {
            out.push(seqDiag('SEQ-E005', 'error', `bindings groups.${env.seq.id}.permissives.${p.id}.${field} tham chiếu tag '${tag}' không tồn tại`));
          }
        }
      }
    }
  }
  return out;
}

const BUILDERS: Record<GsCase, (env: Env) => CaseBuild> = {
  'GS-01': buildGs01,
  'GS-02': buildGs02,
  'GS-03': buildGs03,
  'GS-04': buildGs04,
  'GS-05': buildGs05,
  'GS-06': buildGs06,
  'GS-07': buildGs07,
};

function serializeCase(env: Env, tests: GeneratedTest[]): string {
  const file: GeneratedTestFile = {
    suite: `sequence-${env.seq.id}`,
    description: `GS group tests for sequence ${env.seq.id} (template ${env.template.id} v${String(env.template.version)})`,
    config: {
      defaults: {
        responseWindowMs: env.responseMs,
        toleranceMs: env.toleranceMs,
        maxSimTimeMs: 600000,
        maxWallTimeMs: 60000,
      },
    },
    tests,
  };
  return serializeGeneratedTestFile(
    file,
    `${env.template.id}@${String(env.template.version)} sequence ${env.seq.id}#${env.hash.slice(0, 12)}`,
    'vcs verify sequences preview',
  );
}

/**
 * Sinh ma trận GS-01…07 cho một sequence: từng ca generated/UNBOUND/N/A.
 * YAML sinh được kiểm bằng loader DSL M3; loader lỗi → SEQ-E008 + 0 test.
 */
export function generateSequenceTests(
  seq: SequenceDef,
  ctx: SequenceGenerateContext,
  onlyCase?: GsCase,
): SequenceGenerateResult {
  const hash =
    ctx.sequenceHash ??
    createHash('sha256').update(canonicalJson(seq), 'utf8').digest('hex');
  const env: Env = {
    seq,
    ctx,
    group: ctx.bindings.groups[seq.id],
    registry: ctx.registry ?? defaultRegistry,
    responseMs: ctx.bindings.global.defaults.responseWindowMs,
    toleranceMs: ctx.bindings.global.defaults.toleranceMs,
    template: ctx.template ?? DEFAULT_TEMPLATE,
    hash,
  };
  const diagnostics: Diagnostic[] = [];
  const cases: SequenceCaseResult[] = [];
  const wanted = onlyCase !== undefined ? [onlyCase] : [...GS_CASES];
  for (const gsCase of wanted) {
    const naReason = seq.na[gsCase];
    if (naReason !== undefined) {
      cases.push({ case: gsCase, status: 'na', reason: naReason, tests: [], yaml: '' });
      continue;
    }
    const built = BUILDERS[gsCase](env);
    if (built.status === 'unbound') {
      cases.push({
        case: gsCase,
        status: 'unbound',
        code: 'SEQ-W001',
        reason: built.reason,
        tests: [],
        yaml: '',
      });
      diagnostics.push(
        seqDiag('SEQ-W001', 'warning', `${gsCase} sequence ${seq.id} UNBOUND: ${built.reason}`),
      );
    } else {
      cases.push({
        case: gsCase,
        status: 'generated',
        tests: built.tests,
        yaml: serializeCase(env, built.tests),
      });
    }
  }
  // Tham chiếu treo (equipment/tag/expr) → không trả test generated:
  // ca generated thành UNBOUND kèm mã SEQ-E003/E004/E005 + diagnostic.
  const refErrors = validateRefs(env);
  if (refErrors.length > 0) {
    diagnostics.push(...refErrors);
    const first = refErrors[0] as Diagnostic;
    for (const c of cases) {
      if (c.status === 'generated') {
        c.status = 'unbound';
        c.code = first.code;
        c.reason = `sequence/bindings nhóm có lỗi tham chiếu ${first.code}: ${first.message}`;
        c.tests = [];
        c.yaml = '';
      }
    }
  }
  // Kiểm loader DSL M3 trên toàn bộ test sinh ra (một file).
  const allTests = cases.flatMap((c) => c.tests);
  if (allTests.length > 0) {
    const yaml = serializeCase(env, allTests);
    const loaded = loadTestFile(yaml, `sequence-${seq.id}.test.yaml`, {
      stepMs: ctx.stepMs ?? 10,
    });
    const errors = loaded.diagnostics.filter((d) => d.severity === 'error');
    if (errors.length > 0) {
      diagnostics.push(
        seqDiag(
          'SEQ-E008',
          'error',
          `test GS sinh cho sequence ${seq.id} không qua loader DSL M3: ${errors.map((d) => `${d.code}: ${d.message}`).join('; ')}`,
        ),
      );
      diagnostics.push(...loaded.diagnostics);
      for (const c of cases) {
        if (c.status === 'generated') {
          c.status = 'unbound';
          c.code = 'SEQ-E008';
          c.reason = 'test sinh ra không qua loader DSL M3 (xem diagnostic SEQ-E008/TS-*)';
          c.tests = [];
          c.yaml = '';
        }
      }
    }
  }
  const remaining = cases.flatMap((c) => c.tests);
  return {
    sequenceId: seq.id,
    hash,
    cases,
    yaml: remaining.length > 0 ? serializeCase(env, remaining) : '',
    diagnostics,
  };
}
