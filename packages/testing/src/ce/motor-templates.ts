// Mẫu test motor — @vcs/testing (M3 §9.5, P3.6).
// Mỗi mẫu là hàm thuần equipment + bindings → GeneratedTest[] (+ UNBOUND
// khi thiếu binding). Mẫu dùng bindings action trực tiếp (pulse/set + wait),
// KHÔNG dùng macro std.startEquipment (B38 — testkit M01 dùng tag START_PB,
// không phải START_M01; quy ước START_<EQ> chỉ kiểm bằng YAML golden).
//
// Mỗi test có `generated: {source: 'motor', equipment, template, hash}`.

import { defaultRegistry, type ModelRegistry } from '@vcs/plant';
import {
  type Bindings,
  type BindingsAction,
  type BindingsEquipment,
  type EquipmentInstance,
  type TagDef,
} from '@vcs/schemas';

import type { TestExpect } from '../dsl/schema.js';
import { canonicalJson } from './generate.js';
import type { ResolverContext } from './bindings.js';
import {
  bindingsStepToTestStep,
  feedbackExprFor,
  pressStartSteps,
  resolveStartChain,
  runningExprFor,
  startSteps,
  type GeneratedStep,
  type GeneratedTest,
  type GeneratedTestFile,
} from './generate.js';
import { createHash } from 'node:crypto';

function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** Model áp dụng mẫu motor (B44). */
const MOTOR_MODELS = new Set(['motor_dol', 'motor_vfd', 'conveyor_simple']);

export interface MotorTemplateResult {
  tests: GeneratedTest[];
  unbound: { template: string; reason: string }[];
}

export interface MotorGenerateContext {
  tags: TagDef[];
  equipment: EquipmentInstance[];
  registry?: ModelRegistry;
}

function numParam(
  params: Record<string, unknown> | undefined,
  defaults: Record<string, unknown> | undefined,
  key: string,
  fallback: number,
): number {
  const v = params?.[key] ?? defaults?.[key];
  return typeof v === 'number' ? v : fallback;
}

function modelParams(ctx: ResolverContext, eq: EquipmentInstance): {
  startDelayMs: number;
  stopDelayMs: number;
  overloadResetMs: number;
} {
  const model = (ctx.registry ?? defaultRegistry).get(eq.model);
  const defaults: Record<string, unknown> =
    (model?.defaultParams as Record<string, unknown> | undefined) ?? {};
  const params = eq.params;
  return {
    startDelayMs: numParam(params, defaults, 'startDelayMs', 500),
    stopDelayMs: numParam(params, defaults, 'stopDelayMs', 800),
    overloadResetMs: numParam(params, defaults, 'overloadResetMs', 1000),
  };
}

function modelOf(ctx: ResolverContext, eq: EquipmentInstance) {
  return (ctx.registry ?? defaultRegistry).get(eq.model);
}

/** Một bindings action → bước DSL (pulse/set). */
function actionSteps(action: BindingsAction): GeneratedStep[] {
  if ('pulse' in action) return [{ pulse: { tag: action.pulse.tag, ms: action.pulse.ms } }];
  return [{ set: action.set }];
}

function stoppedExprFor(eqId: string, ctx: ResolverContext): string | undefined {
  const b = ctx.bindings?.equipment[eqId];
  if (b?.stoppedExpr !== undefined) return b.stoppedExpr;
  const eq = ctx.equipment.find((e) => e.id === eqId);
  if (eq === undefined) return undefined;
  const model = modelOf(ctx, eq);
  if (model === undefined || !model.roles.some((r) => r.role === 'runCmd')) return undefined;
  return `$${eqId}.runCmd == false`;
}

/** Sinh 7 mẫu motor cho một thiết bị (M3 §9.5). */
export function generateMotorTests(
  equipment: EquipmentInstance,
  bindings: Bindings,
  ctx: MotorGenerateContext,
): MotorTemplateResult {
  const rctx: ResolverContext = {
    tags: ctx.tags,
    equipment: ctx.equipment,
    ...(ctx.registry !== undefined ? { registry: ctx.registry } : {}),
    bindings,
  };
  const tests: GeneratedTest[] = [];
  const unbound: MotorTemplateResult['unbound'] = [];
  if (!MOTOR_MODELS.has(equipment.model)) {
    unbound.push({
      template: '(motor)',
      reason: `model ${equipment.model} của ${equipment.id} không phải motor (motor_dol/motor_vfd/conveyor_simple) — không sinh mẫu motor`,
    });
    return { tests, unbound };
  }
  const model = modelOf(rctx, equipment);
  const eqId = equipment.id;
  const b: BindingsEquipment | undefined = bindings.equipment[eqId];
  const defaults = bindings.global.defaults;
  const responseWindow = defaults.responseWindowMs;
  const tol = defaults.toleranceMs;
  const startTimeout = defaults.startTimeout;
  const feedbackTimeout = b?.feedbackTimeoutMs ?? 3000;
  const params = modelParams(rctx, equipment);
  const setupBase: GeneratedStep[] = bindings.global.setup.map((s) => bindingsStepToTestStep(s));

  const hashFor = (template: string, extra: Record<string, unknown>): string =>
    sha256Hex(
      canonicalJson({
        equipment: eqId,
        template,
        bindings: {
          start: b?.start,
          stop: b?.stop,
          reset: b?.reset,
          permissives: b?.permissives,
          runningExpr: b?.runningExpr,
          stoppedExpr: b?.stoppedExpr,
          faultTag: b?.faultTag,
          feedbackTimeoutMs: b?.feedbackTimeoutMs,
          onContactorStuck: b?.onContactorStuck,
        },
        defaults: { responseWindowMs: responseWindow, toleranceMs: tol, startTimeout },
        ...extra,
      }),
    );

  const base = (
    id: string,
    title: string,
    template: string,
    steps: GeneratedStep[],
    setup: GeneratedStep[] = setupBase,
  ): GeneratedTest => ({
    id,
    title,
    requirement: [],
    isolation: 'baseline',
    setup,
    steps,
    teardown: [{ clearFault: 'all' }],
    generated: { source: 'motor', equipment: eqId, template, hash: hashFor(template, { id }) },
  });

  // B49 — chuỗi khởi động (permissive chuỗi): startAction khởi động các
  // thiết bị tiền điều kiện TRƯỚC (theo startOrder), rồi mới tới thiết bị
  // đang xét. Không có chuỗi thì seal không đóng được (iPermissive sai) →
  // test pass giả / fail khó hiểu. Chuỗi không xác định được (chu trình /
  // thiếu start / permissive tự do vắng trong setup) → mọi mẫu cần start
  // đi UNBOUND có lý do (không khởi động thiếu tiền điều kiện im lặng).
  const chain = resolveStartChain(eqId, rctx);
  const chainUnbound =
    chain.unbound.length > 0 ? chain.unbound.join('; ') : undefined;
  const chainUnboundReason = (template: string): string =>
    `chuỗi khởi động của ${eqId} không xác định được — ${chainUnbound ?? ''} (mẫu ${template} cần start đủ tiền điều kiện)`;

  // Motor template dùng bindings action trực tiếp (B38) — KHÔNG macro
  // std.startEquipment (quy ước START_<EQ> chỉ kiểm bằng YAML golden).
  const startAction = (): GeneratedStep[] => {
    const steps: GeneratedStep[] = [];
    for (const id of chain.chain) steps.push(...startSteps(id, rctx, startTimeout, false));
    steps.push(...startSteps(eqId, rctx, startTimeout, false));
    return steps;
  };
  // Start KHÔNG chờ phản hồi — dùng khi motor cố tình không chạy (no_feedback,
  // local_mode, abort_starting): chờ `wait until runFb` sẽ timeout và fail test.
  // Chuỗi tiền điều kiện VẪN khởi động đủ và chờ phản hồi (chúng chạy bình
  // thường) — chỉ riêng thiết bị đang xét là không chờ.
  const startActionNoWait = (): GeneratedStep[] => {
    const steps: GeneratedStep[] = [];
    for (const id of chain.chain) steps.push(...startSteps(id, rctx, startTimeout, false));
    steps.push(...pressStartSteps(eqId, rctx, false));
    return steps;
  };
  const running = runningExprFor(eqId, rctx);
  const feedback = feedbackExprFor(eqId, rctx);
  const stopped = stoppedExprFor(eqId, rctx);
  // runFb == false suy từ role (không replace chuỗi trên feedbackExpr).
  const runFbFalse =
    model !== undefined && model.roles.some((r) => r.role === 'runFb')
      ? `$${eqId}.runFb == false`
      : undefined;

  // M.start_stop — cần start + stop.
  if (chainUnbound === undefined && b?.start !== undefined && b.stop !== undefined && running !== undefined && stopped !== undefined) {
    const steps: GeneratedStep[] = [
      { log: `Start ${eqId} rồi stop` },
      ...startAction(),
      {
        expect: [
          {
            within: startTimeout,
            assert: running,
            message: `M.start_stop: ${eqId} khởi động được`,
          } satisfies TestExpect,
        ],
      },
      ...actionSteps(b.stop),
    ];
    const stopItems: TestExpect[] = [
      {
        within: responseWindow,
        assert: stopped,
        message: `M.start_stop: ${eqId} dừng sau stop`,
      },
    ];
    if (runFbFalse !== undefined) {
      stopItems.push({
        within: params.stopDelayMs + tol,
        assert: runFbFalse,
        message: `M.start_stop: ${eqId} mất phản hồi chạy sau stop`,
      });
    }
    steps.push({ expect: stopItems });
    tests.push(base(`${eqId}_start_stop`, `Motor ${eqId} — start/stop`, 'M.start_stop', steps));
  } else {
    unbound.push({
      template: 'M.start_stop',
      reason: chainUnbound !== undefined ? chainUnboundReason('M.start_stop') : `M.start_stop cần binding start + stop (+ runningExpr/stoppedExpr suy ra được) cho ${eqId}`,
    });
  }

  // M.start_inhibit_<perm> — cần start + permissives[] (mỗi permissive 1 test + control).
  if (chainUnbound === undefined && b?.start !== undefined && (b.permissives ?? []).length > 0 && running !== undefined) {
    for (const perm of b.permissives ?? []) {
      const template = `M.start_inhibit_${perm.tag}`;
      const id = `${eqId}_start_inhibit_${perm.tag}`;
      // B49 — khóa permissive theo LOẠI tag (không `set` bừa — `set` vào
      // tag plant-owned thì TS-E010):
      // - tag tự do (không equipment: STOP_<EQ>, ESTOP_OK): `set` về
      //   blockedValue trong setup (đường cũ).
      // - tag chuỗi (equipment khác: vd OP01 của CR01): KHÔNG set —
      //   setup giữ nguyên global.setup, thiết bị tiền điều kiện đơn
      //   giản không bao giờ được khởi động.
      // - tag tự thân (equipment chính nó: vd BC01_PC của BC01): tag do
      //   chính model phát ra — lái nó về blockedValue bằng fault của
      //   plant (pullCord → inject pullCordTrip); role khác chưa có cách
      //   lái → UNBOUND có lý do.
      const permTag = rctx.tags.find((t) => t.name === perm.tag);
      const permEq = permTag?.equipment;
      let setup: GeneratedStep[] = bindings.global.setup.map((s) => bindingsStepToTestStep(s));
      if (permEq === undefined) {
        setup = setup.map((step) => {
          if ('set' in step && perm.tag in step.set) {
            return { set: { ...step.set, [perm.tag]: perm.blockedValue } };
          }
          return step;
        });
        if (!setup.some((s) => 'set' in s && perm.tag in s.set)) {
          setup.unshift({ set: { [perm.tag]: perm.blockedValue } });
        }
      } else if (permEq === eqId) {
        if (
          permTag?.role === 'pullCord' &&
          model?.faults.some((f) => f.id === 'pullCordTrip') === true
        ) {
          setup.unshift({ inject: { equipment: eqId, fault: 'pullCordTrip' } });
        } else {
          unbound.push({
            template,
            reason: `M.start_inhibit_${perm.tag}: permissive tự thân ${perm.tag} (role ${permTag?.role ?? '?'}) không lái được về ${String(perm.blockedValue)} từ test — chưa có fault/source tương ứng`,
          });
          continue;
        }
      }
      // (permEq khác eqId: chuỗi — setup giữ nguyên, tiền điều kiện không start.)
      const steps: GeneratedStep[] = [
        { log: `Start ${eqId} khi ${perm.tag} bị khóa` },
        ...pressStartSteps(eqId, rctx, false),
        {
          expect: [
            {
              never: running,
              for: responseWindow,
              message: `${template}: ${eqId} không khởi động khi ${perm.tag} bị khóa`,
            } satisfies TestExpect,
          ],
        },
      ];
      tests.push(base(id, `Motor ${eqId} — mất permissive ${perm.tag}`, template, steps, setup));
      // Đối chứng dương: permissive mở → khởi động được (ưu tiên feedbackExpr,
      // không có runFb role thì dùng runningExpr).
      const controlExpr = feedback ?? running;
      const controlSteps: GeneratedStep[] = [...startAction()];
      controlSteps.push({
        expect: [
          {
            within: startTimeout,
            assert: controlExpr,
            message: `${template} đối chứng: ${eqId} khởi động được khi ${perm.tag} mở`,
          } satisfies TestExpect,
        ],
      });
      tests.push(
        base(`${id}_control`, `Motor ${eqId} — đối chứng ${perm.tag}`, template, controlSteps),
      );
    }
  } else if (chainUnbound !== undefined || b?.start === undefined) {
    unbound.push({
      template: 'M.start_inhibit_<perm>',
      reason: chainUnbound !== undefined ? chainUnboundReason('M.start_inhibit_<perm>') : `M.start_inhibit_<perm> cần binding start cho ${eqId}`,
    });
  } else if ((b.permissives ?? []).length === 0) {
    unbound.push({
      template: 'M.start_inhibit_<perm>',
      reason: `M.start_inhibit_<perm> cần ít nhất một permissive cho ${eqId} — không có gì để kiểm`,
    });
  }

  // M.trip_overload — cần start + reset + fault overload.
  const hasOverload = model !== undefined && model.faults.some((f) => f.id === 'overload');
  if (chainUnbound === undefined && b?.start !== undefined && b.reset !== undefined && hasOverload && stopped !== undefined) {
    const steps: GeneratedStep[] = [
      { log: `Chạy ${eqId} rồi gây quá tải` },
      ...startAction(),
      { inject: { equipment: eqId, fault: 'overload' } },
    ];
    const tripItems: TestExpect[] = [
      {
        within: responseWindow,
        assert: stopped,
        message: `M.trip_overload: PLC thôi cấp lệnh chạy sau quá tải`,
      },
    ];
    if (b.faultTag !== undefined) {
      tripItems.push({
        stableFor: { assert: `${b.faultTag} == true`, duration: 2000 },
        message: `M.trip_overload: lỗi chốt giữ 2s`,
      });
    }
    steps.push({ expect: tripItems });
    // Reset flow: gỡ lỗi → đợi plant hết TRIPPED (overloadOk lên lại sau
    // overloadResetMs) → reset → start lại thành công. Không đợi thì xung
    // reset tới khi OVL_OK còn false nên qFault không gỡ được.
    steps.push({ clearFault: { equipment: eqId } });
    const hasOverloadOk = model.roles.some((r) => r.role === 'overloadOk');
    if (hasOverloadOk) {
      steps.push({
        wait: { until: `$${eqId}.overloadOk == true`, timeout: params.overloadResetMs + tol },
      });
    } else {
      steps.push({ wait: params.overloadResetMs + tol });
    }
    steps.push(
      ...actionSteps(b.reset),
    );
    steps.push(...startAction());
    if (feedback !== undefined) {
      steps.push({
        expect: [
          {
            within: startTimeout,
            assert: feedback,
            message: `M.trip_overload: start lại thành công sau reset`,
          } satisfies TestExpect,
        ],
      });
    }
    tests.push(base(`${eqId}_trip_overload`, `Motor ${eqId} — quá tải`, 'M.trip_overload', steps));
  } else {
    unbound.push({
      template: 'M.trip_overload',
      reason: chainUnbound !== undefined
        ? chainUnboundReason('M.trip_overload')
        : hasOverload
          ? `M.trip_overload cần binding start + reset cho ${eqId}`
        : `model ${equipment.model} không có fault overload — mẫu M.trip_overload không áp dụng cho ${eqId}`,
    });
  }

  // M.no_feedback — cần start + preset noRunFeedback.
  const hasNoRunFeedback =
    model !== undefined && model.presets !== undefined && 'noRunFeedback' in model.presets;
  if (chainUnbound === undefined && b?.start !== undefined && hasNoRunFeedback && stopped !== undefined) {
    const steps: GeneratedStep[] = [
      { log: `Chạy ${eqId} với preset noRunFeedback` },
      { inject: { equipment: eqId, preset: 'noRunFeedback' } },
      ...startActionNoWait(),
    ];
    const items: TestExpect[] = [
      {
        within: feedbackTimeout + tol,
        assert: stopped,
        notBefore: Math.max(0, feedbackTimeout - tol),
        message: `M.no_feedback: PLC dừng lệnh sau timeout phản hồi`,
      },
    ];
    if (b.faultTag !== undefined) {
      items.push({
        within: feedbackTimeout + tol,
        assert: `${b.faultTag} == true`,
        message: `M.no_feedback: lỗi phản hồi được báo`,
      });
    }
    steps.push({ expect: items });
    tests.push(base(`${eqId}_no_feedback`, `Motor ${eqId} — mất phản hồi chạy`, 'M.no_feedback', steps));
  } else {
    unbound.push({
      template: 'M.no_feedback',
      reason: chainUnbound !== undefined
        ? chainUnboundReason('M.no_feedback')
        : hasNoRunFeedback
          ? `M.no_feedback cần binding start cho ${eqId}`
        : `model ${equipment.model} không có preset noRunFeedback — mẫu M.no_feedback không áp dụng cho ${eqId}`,
    });
  }

  // M.local_mode — cần start + fault localMode.
  const hasLocalMode = model !== undefined && model.faults.some((f) => f.id === 'localMode');
  if (chainUnbound === undefined && b?.start !== undefined && hasLocalMode && feedback !== undefined) {
    const steps: GeneratedStep[] = [
      { log: `Chuyển ${eqId} sang chế độ local rồi start` },
      { inject: { equipment: eqId, fault: 'localMode' } },
      ...startActionNoWait(),
    ];
    const items: TestExpect[] = [
      {
        never: feedback,
        for: feedbackTimeout + tol,
        message: `M.local_mode: motor không chạy ở chế độ local`,
      },
    ];
    if (b.faultTag !== undefined) {
      items.push({
        within: feedbackTimeout + tol,
        assert: `${b.faultTag} == true`,
        message: `M.local_mode: lỗi phản hồi được báo sau timeout`,
      });
    }
    steps.push({ expect: items });
    tests.push(base(`${eqId}_local_mode`, `Motor ${eqId} — chế độ local`, 'M.local_mode', steps));
  } else {
    unbound.push({
      template: 'M.local_mode',
      reason: chainUnbound !== undefined
        ? chainUnboundReason('M.local_mode')
        : hasLocalMode
          ? `M.local_mode cần binding start cho ${eqId}`
        : `model ${equipment.model} không có fault localMode — mẫu M.local_mode không áp dụng cho ${eqId}`,
    });
  }

  // M.abort_starting — cần start + stop.
  if (chainUnbound === undefined && b?.start !== undefined && b.stop !== undefined && stopped !== undefined && feedback !== undefined) {
    const steps: GeneratedStep[] = [
      { log: `Start ${eqId} rồi stop ngay trước khi hút` },
      ...startActionNoWait(),
      ...actionSteps(b.stop),
      {
        expect: [
          {
            never: feedback,
            for: responseWindow,
            message: `M.abort_starting: motor không hút khi stop ngay sau start`,
          } satisfies TestExpect,
          {
            within: responseWindow,
            assert: stopped,
            message: `M.abort_starting: lệnh chạy đã gỡ`,
          } satisfies TestExpect,
        ],
      },
    ];
    tests.push(base(`${eqId}_abort_starting`, `Motor ${eqId} — stop ngay sau start`, 'M.abort_starting', steps));
  } else {
    unbound.push({
      template: 'M.abort_starting',
      reason: chainUnbound !== undefined ? chainUnboundReason('M.abort_starting') : `M.abort_starting cần binding start + stop cho ${eqId}`,
    });
  }

  // M.contactor_stuck — cần start + stop + fault contactorStuck.
  const hasContactorStuck =
    model !== undefined && model.faults.some((f) => f.id === 'contactorStuck');
  if (chainUnbound === undefined && b?.start !== undefined && b.stop !== undefined && hasContactorStuck && stopped !== undefined) {
    const steps: GeneratedStep[] = [
      { log: `Chạy ${eqId}, kẹt contactor rồi stop` },
      ...startAction(),
      { inject: { equipment: eqId, fault: 'contactorStuck' } },
      ...actionSteps(b.stop),
    ];
    if (b.onContactorStuck === 'expectFault') {
      if (b.faultTag === undefined) {
        unbound.push({
          template: 'M.contactor_stuck',
          reason: `M.contactor_stuck với onContactorStuck expectFault cần faultTag cho ${eqId}`,
        });
      } else {
        steps.push({
          expect: [
            {
              within: responseWindow,
              assert: `${b.faultTag} == true`,
              message: `M.contactor_stuck: PLC báo lỗi contactor kẹt`,
            } satisfies TestExpect,
          ],
        });
        tests.push(
          base(`${eqId}_contactor_stuck`, `Motor ${eqId} — contactor kẹt`, 'M.contactor_stuck', steps),
        );
      }
    } else {
      // Mặc định (B42): expect stoppedExpr — contactor kẹt chỉ ghi nhận.
      steps.push({
        expect: [
          {
            within: responseWindow,
            assert: stopped,
            message: `M.contactor_stuck: PLC thôi cấp lệnh chạy (contactor kẹt — ghi nhận)`,
          } satisfies TestExpect,
        ],
      });
      tests.push(
        base(`${eqId}_contactor_stuck`, `Motor ${eqId} — contactor kẹt`, 'M.contactor_stuck', steps),
      );
    }
  } else {
    unbound.push({
      template: 'M.contactor_stuck',
      reason: chainUnbound !== undefined
        ? chainUnboundReason('M.contactor_stuck')
        : hasContactorStuck
          ? `M.contactor_stuck cần binding start + stop cho ${eqId}`
        : `model ${equipment.model} không có fault contactorStuck — mẫu M.contactor_stuck không áp dụng cho ${eqId}`,
    });
  }

  return { tests, unbound };
}

/** Ghép các test motor thành file sinh (suite `motor-<EQ>`). */
export function buildMotorTestFile(
  equipmentId: string,
  tests: GeneratedTest[],
  bindings: Bindings,
): GeneratedTestFile {
  const defaults = bindings.global.defaults;
  return {
    suite: `motor-${equipmentId}`,
    description: `Generated motor tests for ${equipmentId}`,
    config: {
      defaults: {
        responseWindowMs: defaults.responseWindowMs,
        toleranceMs: defaults.toleranceMs,
        maxSimTimeMs: 600000,
        maxWallTimeMs: 60000,
      },
    },
    tests: [...tests].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  };
}
