// Pack core-scenarios chạy thật (M6 §9.1, P6.3.1): mỗi template khả dụng
// expand trên fixture 9 model (plant thật + fake PLC generic, xem
// scenario-fixture.ts) phải PASS, và đối chứng FAIL vật lý (bỏ/chặn tác
// nhân gây kỳ vọng) phải FAIL — không ERROR, không kỳ vọng rỗng. Template
// chưa khả dụng không sinh test. Motor equivalence crusher ở file riêng.

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { loadTestFile, type LoadedTest } from '../dsl/load.js';
import { TestExecutor } from '../exec/executor.js';
import type { TestStep } from '../dsl/schema.js';
import { CORE_SCENARIO_YAMLS } from './core-pack.js';
import { coreScenarioEntries } from './core.js';
import { expandScenarioTemplate } from './expand.js';
import { buildScenarioLibrary, loadScenarioSetsYaml, matchScenarioSet } from './library.js';
import {
  SCENARIO_FIXTURE_BINDINGS,
  SCENARIO_FIXTURE_EQUIPMENT,
  SCENARIO_FIXTURE_TAGS,
  makeScenarioFixtureSim,
} from './scenario-fixture.js';

const here = dirname(fileURLToPath(import.meta.url));

interface PackCase {
  template: string;
  equipment: string;
  params?: Record<string, unknown>;
  /** Biến thể test chọn chạy (perPermissive: control). */
  testIdIncludes?: string;
  /** Đối chứng FAIL vật lý: sửa test expand trước khi chạy. */
  counter: (test: LoadedTest) => void;
  /** Bindings riêng cho đối chứng (expand lại) — vd onContactorStuck. */
  counterBindings?: () => typeof SCENARIO_FIXTURE_BINDINGS;
  /** Bindings riêng cho lượt PASS (expand chính). */
  bindings?: () => typeof SCENARIO_FIXTURE_BINDINGS;
  /** Params riêng cho đối chứng (expand lại) — vd I/O check kỳ vọng ngược. */
  counterParams?: Record<string, unknown>;
  counterNote: string;
}

function removeSteps(test: LoadedTest, pred: (s: TestStep) => boolean): void {
  test.steps = test.steps.filter((s) => !pred(s));
}
function isInject(s: TestStep, fault?: string): boolean {
  if (!('inject' in s)) return false;
  return fault === undefined || s.inject.fault === fault || s.inject.preset === fault;
}
function addSetupSet(test: LoadedTest, set: Record<string, boolean>): void {
  test.setup = [...test.setup, { set }];
}
function mutateSourceValue(test: LoadedTest, value: number | boolean): void {
  for (const s of test.steps) {
    if ('source' in s && s.source.name === undefined) s.source.value = value;
  }
}
function mutateSourceSpecValue(test: LoadedTest, value: number): void {
  for (const s of test.steps) {
    if ('source' in s && s.source.spec !== undefined && s.source.spec.kind === 'const') {
      s.source.spec.value = value;
    }
  }
}

const CASES: PackCase[] = [
  {
    template: 'core.motor.start_stop', equipment: 'M01',
    counter: (t) => { addSetupSet(t, { ESTOP_OK: false }); },
    counterNote: 'chặn permissive ESTOP thì không chạy được',
  },
  {
    template: 'core.motor.start_inhibit', equipment: 'M01', testIdIncludes: '_control',
    counter: (t) => { addSetupSet(t, { ESTOP_OK: false }); },
    counterNote: 'control cũng bị chặn khi ESTOP khóa',
  },
  {
    template: 'core.motor.trip_overload', equipment: 'M01',
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'overload')); },
    counterNote: 'không gây quá tải thì motor không dừng',
  },
  {
    template: 'core.motor.no_feedback', equipment: 'M01',
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'noRunFeedback')); },
    counterNote: 'không mất phản hồi thì PLC không dừng lệnh',
  },
  {
    template: 'core.motor.local_mode', equipment: 'M01',
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'localMode')); },
    counterNote: 'không local thì motor chạy bình thường',
  },
  {
    template: 'core.motor.abort_starting', equipment: 'M01',
    counter: (t) => { removeSteps(t, (s) => 'pulse' in s && s.pulse.tag === 'STOP_M01'); },
    counterNote: 'không abort thì phản hồi chạy xuất hiện',
  },
  {
    template: 'core.motor.contactor_stuck', equipment: 'M01',
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'contactorStuck')); },
    counterBindings: () => {
      const b = structuredClone(SCENARIO_FIXTURE_BINDINGS);
      const m01 = b.equipment.M01 as { onContactorStuck?: string };
      m01.onContactorStuck = 'expectFault';
      return b;
    },
    counterNote: 'kỳ vọng fault (onContactorStuck=expectFault) mà contactor không kẹt thì không fault',
  },
  {
    template: 'core.motor.contactor_stuck', equipment: 'M01',
    bindings: () => {
      const b = structuredClone(SCENARIO_FIXTURE_BINDINGS);
      (b.equipment.M01 as { onContactorStuck?: string }).onContactorStuck = 'expectFault';
      return b;
    },
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'contactorStuck')); },
    counterNote: 'không kẹt thì PLC không báo fault contactor',
  },
  {
    template: 'core.valve.open_close', equipment: 'V01',
    counter: (t) => { t.setup = [...t.setup, { inject: { equipment: 'V01', fault: 'stuckClosed' } }]; },
    counterNote: 'van kẹt đóng thì không đạt LS mở',
  },
  {
    template: 'core.valve.travel_timeout', equipment: 'V01',
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'travelTimeout')); },
    counterNote: 'không fault thì van mở đạt LS',
  },
  {
    template: 'core.valve.ls_open_fail', equipment: 'V01',
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'lsOpenFail')); },
    counterNote: 'LS khỏe thì openLs lên',
  },
  {
    template: 'core.valve.stuck_closed', equipment: 'V01',
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'stuckClosed')); },
    counterNote: 'không kẹt thì van mở được',
  },
  {
    template: 'core.valve_ctrl.track_setpoint', equipment: 'VC01',
    counter: (t) => { t.setup = [...t.setup, { inject: { equipment: 'VC01', fault: 'stuck' } }]; },
    counterNote: 'van kẹt thì không bám setpoint',
  },
  {
    template: 'core.valve_ctrl.track_setpoint', equipment: 'DM01',
    counter: (t) => { t.setup = [...t.setup, { inject: { equipment: 'DM01', fault: 'stuck' } }]; },
    counterNote: 'damper kẹt thì không bám setpoint',
  },
  {
    template: 'core.valve_ctrl.stuck', equipment: 'VC01',
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'stuck')); },
    counterNote: 'không kẹt thì bám setpoint',
  },
  {
    template: 'core.valve_ctrl.signal_loss_hold', equipment: 'VC01',
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'signalLoss')); },
    counterNote: 'không mất tín hiệu thì không báo fault',
  },
  {
    template: 'core.vfd.ramp_to_speed', equipment: 'AF01',
    counter: (t) => { t.setup = [...t.setup, { inject: { equipment: 'AF01', fault: 'vfdTrip' } }]; },
    counterNote: 'biến tần trip sẵn thì không ramp',
  },
  {
    template: 'core.vfd.trip', equipment: 'AF01',
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'vfdTrip')); },
    counterNote: 'không trip thì vfdFaultOk giữ nguyên',
  },
  {
    template: 'core.vfd.speed_deviation', equipment: 'AF01',
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'speedDeviation')); },
    counterNote: 'không lệch thì tốc độ đúng đặt',
  },
  {
    template: 'core.analog.high_value', equipment: 'TT01',
    params: { sourceValue: 80, threshold: 70 },
    counter: (t) => { mutateSourceValue(t, 10); },
    counterNote: 'nguồn thấp thì không vượt ngưỡng cao',
  },
  {
    template: 'core.analog.low_value', equipment: 'TT01',
    params: { sourceValue: 20, threshold: 30 },
    counter: (t) => { mutateSourceValue(t, 90); },
    counterNote: 'nguồn cao thì không dưới ngưỡng thấp',
  },
  {
    template: 'core.analog.wire_break', equipment: 'TT01',
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'wireBreak')); },
    counterNote: 'không đứt dây thì raw bình thường',
  },
  {
    template: 'core.analog.out_of_range', equipment: 'TT01',
    params: { sourceValue: 120 },
    counter: (t) => { mutateSourceValue(t, 50); },
    counterNote: 'trong range thì raw không bão hòa',
  },
  {
    template: 'core.switch.active_on', equipment: 'LS01',
    counter: (t) => { mutateSourceValue(t, false); },
    counterNote: 'nguồn không active thì DI không lên',
  },
  {
    template: 'core.switch.stuck_inactive', equipment: 'LS01',
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'stuckInactive')); },
    counterNote: 'không kẹt thì công tắc active',
  },
  {
    template: 'core.conveyor.zero_speed', equipment: 'BC01',
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'beltSlip')); },
    counterNote: 'băng không trượt thì zeroSpeed không tác động',
  },
  {
    template: 'core.conveyor.pull_cord', equipment: 'BC01',
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'pullCordTrip')); },
    counterNote: 'không giật dây thì PLC không dừng',
  },
  {
    template: 'core.conveyor.belt_blocked', equipment: 'BC01',
    counter: (t) => { removeSteps(t, (s) => isInject(s, 'beltBlocked')); },
    counterNote: 'băng không kẹt thì deliveredTph > 0',
  },
  {
    template: 'core.silo.high_high', equipment: 'BIN01',
    params: { inflowTph: 10000, timeoutMs: '60s' },
    counter: (t) => { mutateSourceSpecValue(t, 0); },
    counterNote: 'không nạp thì không đạt cao-cao',
  },
  {
    template: 'core.silo.low_level', equipment: 'BIN01',
    params: { outflowTph: 10000, timeoutMs: '60s' },
    counter: (t) => { mutateSourceSpecValue(t, 0); },
    counterNote: 'không xả thì không đạt mức thấp',
  },
  {
    template: 'core.io.di_do_check', equipment: 'M01',
    params: { diTag: 'START_M01', expectedExpr: '$M01.runCmd == true' },
    counter: () => undefined,
    counterParams: { diTag: 'START_M01', expectedExpr: '$M01.runCmd == false' },
    counterNote: 'kỳ vọng ánh xạ ngược thì FAIL (DO lên thật)',
  },
];

describe('pack core-scenarios', () => {
  it('30 khả dụng (gồm sequence perSequence) + 3 chưa khả dụng, phủ 9 model, id/hash duy nhất', () => {
    const entries = coreScenarioEntries();
    const available = entries.filter((e) => e.template.unavailable === undefined);
    const unavailable = entries.filter((e) => e.template.unavailable !== undefined);
    expect(available).toHaveLength(30);
    expect(unavailable.map((e) => e.template.id).sort()).toEqual([
      'core.alarm.trigger_ack',
      'core.comms.smoke',
      'core.pid.step_response',
    ]);
    const models = new Set(available.flatMap((e) => e.template.applicability.models));
    expect([...models].sort()).toEqual([
      'analog_sensor', 'conveyor_simple', 'damper', 'motor_dol', 'motor_vfd',
      'silo_bin', 'switch_di', 'valve_ctrl', 'valve_onoff',
    ]);
    expect(new Set(entries.map((e) => e.template.id)).size).toBe(entries.length);
    for (const e of entries) {
      expect(e.hash).toMatch(/^[0-9a-f]{64}$/);
      expect(e.template.version).toBeGreaterThanOrEqual(1);
    }
    // Mọi template perEquipment khả dụng đều có case PASS/FAIL (trừ
    // track_setpoint chạy cả valve_ctrl lẫn damper + contactor 2 biến
    // thể — 31 case cho 29 template); sequence perSequence có fixture
    // SoftPlc group-line riêng (P6.3.2), không expand theo thiết bị.
    const covered = new Set(CASES.map((c) => c.template));
    for (const e of available.filter((x) => x.template.generates !== 'perSequence')) {
      expect(covered.has(e.template.id)).toBe(true);
    }
    const seq = available.find((e) => e.template.id === 'core.sequence.group_start');
    expect(seq?.template.generates).toBe('perSequence');
    expect(seq?.template.version).toBe(2);
  });

  it('bản nhúng core-pack khớp YAML trên đĩa (drift-check)', () => {
    const dir = join(here, 'core');
    const files = readdirSync(dir).filter((f) => f.endsWith('.yaml')).sort();
    expect(CORE_SCENARIO_YAMLS.map((e) => e.file)).toEqual(files);
    for (const e of CORE_SCENARIO_YAMLS) {
      expect(readFileSync(join(dir, e.file), 'utf8')).toBe(e.text);
    }
  });

  it('set mặc định khớp theo tag, set rỗng không nuốt toàn bộ', () => {
    const lib = buildScenarioLibrary(coreScenarioEntries(), []);
    const { sets, diagnostics } = loadScenarioSetsYaml(undefined);
    expect(diagnostics).toEqual([]);
    const byId = new Map(sets.map((s) => [s.id, s]));
    const smoke = matchScenarioSet(byId.get('smoke') as never, lib.entries);
    expect(smoke.length).toBeGreaterThan(0);
    const byTemplateId = new Map(lib.entries.map((e) => [e.template.id, e.template]));
    expect(smoke.every((id) => byTemplateId.get(id)?.tags.includes('smoke'))).toBe(true);
    const fat = matchScenarioSet(byId.get('fat') as never, lib.entries);
    expect(fat.length).toBeGreaterThan(smoke.length);
    expect(matchScenarioSet({ id: 'x', tagsAny: [], tagsAll: [], categories: [], templates: [] }, lib.entries)).toEqual([]);
  });

  it('template chưa khả dụng: VF-W001 + 0 test, không sinh giả', () => {
    const eq = SCENARIO_FIXTURE_EQUIPMENT[0] as never;
    for (const entry of coreScenarioEntries().filter((e) => e.template.unavailable !== undefined)) {
      const r = expandScenarioTemplate(entry.template, eq, {
        equipment: SCENARIO_FIXTURE_EQUIPMENT,
        tags: SCENARIO_FIXTURE_TAGS,
        bindings: SCENARIO_FIXTURE_BINDINGS,
      });
      expect(r.tests).toEqual([]);
      expect(r.yaml).toBe('');
      expect(r.diagnostics[0]?.code).toBe('VF-W001');
      expect(r.diagnostics[0]?.message).toContain(entry.template.unavailable?.phase as string);
    }
  });

  it.each(CASES.map((c) => [`${c.template} @ ${c.equipment}`, c] as const))(
    'PASS thật + đối chứng FAIL thật: %s',
    async (_name, c) => {
      const entry = coreScenarioEntries().find((e) => e.template.id === c.template);
      expect(entry).toBeDefined();
      const eq = SCENARIO_FIXTURE_EQUIPMENT.find((e) => e.id === c.equipment);
      expect(eq).toBeDefined();
      const expanded = expandScenarioTemplate(entry?.template as never, eq as never, {
        equipment: SCENARIO_FIXTURE_EQUIPMENT,
        tags: SCENARIO_FIXTURE_TAGS,
        bindings: c.bindings?.() ?? SCENARIO_FIXTURE_BINDINGS,
        ...(c.params !== undefined ? { params: c.params as Record<string, boolean | number | string> } : {}),
      });
      expect(expanded.unbound, JSON.stringify(expanded.diagnostics)).toEqual([]);
      expect(expanded.tests.length).toBeGreaterThan(0);
      const loaded = loadTestFile(expanded.yaml, 'pack.test.yaml', { stepMs: 10 });
      expect(loaded.program, JSON.stringify(loaded.diagnostics)).toBeDefined();
      const program = loaded.program as NonNullable<typeof loaded.program>;
      const pick = (tests: LoadedTest[]): LoadedTest => {
        const t = c.testIdIncludes === undefined
          ? tests[0]
          : tests.find((x) => x.id.includes(c.testIdIncludes as string));
        expect(t).toBeDefined();
        return t as LoadedTest;
      };
      const sim = await makeScenarioFixtureSim();
      const executor = new TestExecutor({ host: sim.host, config: program.config });
      const passResult = executor.runTest(pick(program.tests), program.suite);
      expect(
        passResult.status,
        `${c.template}: ${JSON.stringify(passResult.expectations)} ${JSON.stringify(passResult.error)}`,
      ).toBe('PASS');
      // Đối chứng FAIL: nạp lại bản sạch rồi can thiệp vật lý.
      const counterYaml = c.counterBindings === undefined && c.counterParams === undefined
        ? expanded.yaml
        : expandScenarioTemplate(entry?.template as never, eq as never, {
            equipment: SCENARIO_FIXTURE_EQUIPMENT,
            tags: SCENARIO_FIXTURE_TAGS,
            bindings: c.counterBindings?.() ?? c.bindings?.() ?? SCENARIO_FIXTURE_BINDINGS,
            ...((c.counterParams ?? c.params) !== undefined
              ? { params: (c.counterParams ?? c.params) as Record<string, boolean | number | string> }
              : {}),
          }).yaml;
      const loaded2 = loadTestFile(counterYaml, 'pack.test.yaml', { stepMs: 10 });
      const program2 = loaded2.program as NonNullable<typeof loaded2.program>;
      const counterTest = pick(program2.tests);
      c.counter(counterTest);
      const sim2 = await makeScenarioFixtureSim();
      const executor2 = new TestExecutor({ host: sim2.host, config: program2.config });
      const failResult = executor2.runTest(counterTest, program2.suite);
      expect(
        failResult.status,
        `${c.template} đối chứng (${c.counterNote}): ${JSON.stringify(failResult.error)}`,
      ).toBe('FAIL');
      // FAIL có bằng chứng: kỳ vọng fail, hoặc wait timeout TS-F001
      // (startEquipment chờ feedback không tới khi bị chặn/trip sẵn).
      expect(
        failResult.expectations.some((e) => e.status === 'fail') ||
          failResult.error?.code === 'TS-F001',
      ).toBe(true);
    },
    60_000,
  );
});
