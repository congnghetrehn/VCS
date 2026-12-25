// Test engine expand thư viện kịch bản (M6 §9.1, P6.3.1).
import { describe, expect, it } from 'vitest';
import {
  bindingsSchema,
  type Bindings,
  type EquipmentInstance,
  type TagDef,
} from '@vcs/schemas';

import { loadTestFile } from '../dsl/load.js';
import { expandScenarioTemplate, type ScenarioExpandContext } from './expand.js';
import { buildScenarioLibrary, entryFromYaml, loadScenarioSetsYaml, matchScenarioSet } from './library.js';
import { loadScenarioTemplateYaml, serializeScenarioTemplate } from './template.js';

const TAGS: TagDef[] = [
  { name: 'START_M01', type: 'Bool', area: 'I', address: '%I0.0', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'STOP_M01', type: 'Bool', area: 'I', address: '%I0.1', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'RESET_M01', type: 'Bool', area: 'I', address: '%I0.2', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'ESTOP_OK', type: 'Bool', area: 'I', address: '%I0.3', controller: 'PLC1', signal: { kind: 'DI' } },
  { name: 'RUN_FB', type: 'Bool', area: 'I', address: '%I0.4', controller: 'PLC1', signal: { kind: 'DI' }, equipment: 'M01', role: 'runFb' },
  { name: 'OVL_OK', type: 'Bool', area: 'I', address: '%I0.5', controller: 'PLC1', signal: { kind: 'DI' }, equipment: 'M01', role: 'overloadOk' },
  { name: 'RUN_CMD', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'PLC1', signal: { kind: 'DO' }, equipment: 'M01', role: 'runCmd' },
  { name: 'FAULT_M01', type: 'Bool', area: 'Q', address: '%Q0.1', controller: 'PLC1', signal: { kind: 'DO' } },
];

const M01: EquipmentInstance = {
  id: 'M01',
  model: 'motor_dol',
  controller: 'PLC1',
  signals: { runCmd: 'RUN_CMD', runFb: 'RUN_FB', overloadOk: 'OVL_OK' },
};

const BINDINGS: Bindings = bindingsSchema.parse({
  global: {
    setup: [{ set: { ESTOP_OK: true } }],
    startOrder: ['M01'],
    defaults: { responseWindowMs: 2000, toleranceMs: 500, startTimeout: '15s' },
  },
  equipment: {
    M01: {
      start: { pulse: { tag: 'START_M01', ms: 200 } },
      stop: { pulse: { tag: 'STOP_M01', ms: 200 } },
      reset: { pulse: { tag: 'RESET_M01', ms: 200 } },
      faultTag: 'FAULT_M01',
      feedbackTimeoutMs: 3000,
      permissives: [{ tag: 'ESTOP_OK', blockedValue: false }],
    },
  },
});

const CTX: ScenarioExpandContext = { tags: TAGS, equipment: [M01], bindings: BINDINGS };

const TEMPLATE_YAML = `
kind: template
id: core.motor.trip_overload
version: 1
title: { vi: "Motor trip khi quá tải", en: "Motor trips on overload" }
category: equipment/motor
severity: major
tags: [interlock, fat, regression]
requirement: ["CE-\${eq}"]
applicability:
  models: [motor_dol, motor_vfd, conveyor_simple]
  rolesRequired: [runCmd, runFb]
  faultsRequired: [overload]
parameters:
  - { name: responseMs, type: duration, default: 2s }
testTitle: "Motor \${eq} — quá tải"
setup: []
steps:
  - { action: startEquipment, equipment: "\${eq}" }
  - { inject: { equipment: "\${eq}", fault: overload } }
  - expect:
      - { within: "\${responseMs}", assert: "\${stoppedExpr}", message: "dừng sau quá tải" }
      - if: binding.faultTag
        steps: []
  - if: binding.faultTag
    steps:
      - expect:
          - { within: "\${responseWindowMs}", assert: "\${faultTag} == true" }
teardown: [{ clearFault: all }]
`;

function load(yaml: string) {
  const loaded = loadScenarioTemplateYaml(yaml, 'test.yaml');
  if (loaded.template === undefined) {
    throw new Error(loaded.diagnostics.map((d) => d.message).join('; '));
  }
  return loaded.template;
}

describe('expandScenarioTemplate (P6.3.1)', () => {
  it('expand placeholder/action/if thành DSL M3 qua loader', () => {
    const template = load(TEMPLATE_YAML.replace('      - if: binding.faultTag\n        steps: []\n', ''));
    const result = expandScenarioTemplate(template, M01, CTX);
    expect(result.diagnostics).toEqual([]);
    expect(result.unbound).toEqual([]);
    expect(result.tests).toHaveLength(1);
    const test = result.tests[0];
    expect(test?.id).toBe('M01_trip_overload');
    expect(test?.title).toBe('Motor M01 — quá tải');
    expect(test?.requirement).toEqual(['CE-M01']);
    expect(test?.generated).toMatchObject({ source: 'scenario', template: 'core.motor.trip_overload', version: 1 });
    expect(result.yaml).toContain('pulse: { tag: START_M01, ms: 200 }');
    expect(result.yaml).toContain('within: 2000');
    expect(result.yaml).toContain('assert: $M01.runCmd == false');
    expect(result.yaml).toContain('assert: FAULT_M01 == true');
    const loaded = loadTestFile(result.yaml, 'x.test.yaml', { stepMs: 10 });
    expect(loaded.program).toBeDefined();
  });

  it('tham số ghi đè có kiểu: duration chuỗi/số ok, sai kiểu VF-E003', () => {
    const template = load(TEMPLATE_YAML.replace('      - if: binding.faultTag\n        steps: []\n', ''));
    const ok = expandScenarioTemplate(template, M01, { ...CTX, params: { responseMs: '3s' } });
    expect(ok.yaml).toContain('within: 3000');
    const bad = expandScenarioTemplate(template, M01, { ...CTX, params: { responseMs: 'abc' } });
    expect(bad.tests).toEqual([]);
    expect(bad.diagnostics[0]?.code).toBe('VF-E003');
    const unknown = expandScenarioTemplate(template, M01, { ...CTX, params: { nope: 1 } });
    expect(unknown.diagnostics[0]?.code).toBe('VF-E003');
  });

  it('không áp dụng được → UNBOUND VF-E004 có lý do, 0 test', () => {
    const template = load(TEMPLATE_YAML.replace('      - if: binding.faultTag\n        steps: []\n', ''));
    const valve: EquipmentInstance = { id: 'V01', model: 'valve_onoff', signals: {} };
    const result = expandScenarioTemplate(template, valve, { ...CTX, equipment: [valve] });
    expect(result.tests).toEqual([]);
    expect(result.unbound[0]?.code).toBe('VF-E004');
    expect(result.unbound[0]?.reason).toContain('valve_onoff');
  });

  it('thiếu binding start → UNBOUND VF-E007', () => {
    const template = load(TEMPLATE_YAML.replace('      - if: binding.faultTag\n        steps: []\n', ''));
    const bindings = bindingsSchema.parse({ global: {}, equipment: {} });
    const result = expandScenarioTemplate(template, M01, { ...CTX, bindings });
    expect(result.tests).toEqual([]);
    expect(result.unbound[0]?.code).toBe('VF-E007');
  });

  it('placeholder lạ → VF-E003, không sinh test', () => {
    const template = load(`
kind: template
id: core.motor.bad_placeholder
version: 1
title: { vi: "x", en: "x" }
category: equipment/motor
severity: minor
applicability: { models: [motor_dol] }
steps: [{ log: "\${khongCo}" }]
`);
    const result = expandScenarioTemplate(template, M01, CTX);
    expect(result.tests).toEqual([]);
    expect(result.diagnostics[0]?.code).toBe('VF-E003');
  });

  it('unavailable → VF-W001 + 0 test (không sinh giả)', () => {
    const template = load(`
kind: template
id: core.sequence.group_start
version: 1
title: { vi: "Khởi động nhóm", en: "Group start" }
category: sequence
severity: major
applicability: { models: [motor_dol] }
unavailable: { phase: P6.3.2, reason: { vi: "Chờ sequence model", en: "Waiting for sequence model" } }
`);
    const result = expandScenarioTemplate(template, M01, CTX);
    expect(result.tests).toEqual([]);
    expect(result.yaml).toBe('');
    expect(result.diagnostics[0]?.code).toBe('VF-W001');
    expect(result.diagnostics[0]?.message).toContain('P6.3.2');
  });

  it('test không kỳ vọng (log-only/điều kiện rớt hết expect) → VF-E008, 0 test', () => {
    const mk = (id: string, steps: string) =>
      load(`
kind: template
id: ${id}
version: 1
title: { vi: "x", en: "x" }
category: equipment/motor
severity: minor
applicability: { models: [motor_dol] }
steps:
${steps}
`);
    const logOnly = expandScenarioTemplate(mk('project.probe.log_only', '  - { log: "hello" }'), M01, CTX);
    expect(logOnly.tests).toEqual([]);
    expect(logOnly.yaml).toBe('');
    expect(logOnly.diagnostics[0]?.code).toBe('VF-E008');
    const condOnly = expandScenarioTemplate(
      mk('project.probe.cond_only', [
        '  - expect:',
        '      - if: hasRole(overloadOk)',
        '        expect: [{ assert: "false" }]',
        '      - if: not hasRole(overloadOk)',
        '        expect: [{ assert: "false" }]',
      ].join('\n')),
      M01,
      CTX,
    );
    // M01 có overloadOk nên nhánh đầu còn expect — vẫn sinh test thật.
    expect(condOnly.tests).toHaveLength(1);
    const dropped = expandScenarioTemplate(
      mk('project.probe.dropped', [
        '  - if: binding.faultTag',
        '    steps:',
        '      - expect: [{ assert: "true" }]',
        '  - { log: "done" }',
      ].join('\n')),
      M01,
      { ...CTX, bindings: bindingsSchema.parse({ global: CTX.bindings.global, equipment: { M01: { start: { pulse: { tag: 'START_M01', ms: 200 } } } } }) },
    );
    expect(dropped.tests).toEqual([]);
    expect(dropped.diagnostics[0]?.code).toBe('VF-E008');
  });

  it('điều kiện gõ sai (biến trần/binding/hasRole lạ) → VF-E003, không rớt im lặng', () => {
    const mk = (cond: string) =>
      load(`
kind: template
id: project.probe.typo
version: 1
title: { vi: "x", en: "x" }
category: equipment/motor
severity: minor
applicability: { models: [motor_dol] }
steps:
  - if: ${cond}
    steps:
      - expect: [{ assert: "true" }]
  - expect: [{ assert: "true" }]
`);
    for (const cond of ['bienGoSai', 'binding.faultTagg', 'hasRole(runFbb)', 'hasFault(overloadd)', 'bienGoSai == true']) {
      const result = expandScenarioTemplate(mk(cond), M01, CTX);
      expect(result.tests, cond).toEqual([]);
      expect(result.diagnostics[0]?.code, cond).toBe('VF-E003');
    }
  });

  it('template.expect chung áp cho variants, không bị bỏ qua', () => {
    const template = load(`
kind: template
id: project.probe.variants_expect
version: 1
title: { vi: "x", en: "x" }
category: equipment/motor
severity: minor
applicability: { models: [motor_dol] }
expect:
  - { assert: "$M01.runCmd == false" }
variants:
  - suffix: probe_a
    steps: [{ log: "a" }]
  - suffix: probe_b
    steps: [{ log: "b" }]
`);
    const result = expandScenarioTemplate(template, M01, CTX);
    expect(result.diagnostics).toEqual([]);
    expect(result.tests).toHaveLength(2);
    for (const t of result.tests) {
      expect(t.steps.some((s) => 'expect' in s && s.expect.length === 1)).toBe(true);
    }
  });

  it('serialize bản sao: id mới + derivedFrom, parse lại được, hash đổi', () => {
    const template = load(TEMPLATE_YAML.replace('      - if: binding.faultTag\n        steps: []\n', ''));
    const yaml = serializeScenarioTemplate(template, {
      newId: 'project.motor.trip_overload',
      derivedFrom: { id: template.id, version: 1, hash: 'a'.repeat(64) },
    });
    const copy = load(yaml);
    expect(copy.id).toBe('project.motor.trip_overload');
    expect(copy.derivedFrom?.id).toBe('core.motor.trip_overload');
  });
});

describe('buildScenarioLibrary + sets (P6.3.1)', () => {
  const coreYaml = TEMPLATE_YAML.replace('      - if: binding.faultTag\n        steps: []\n', '');

  it('shadow id core bị loại VF-E002, bản lõi thắng', () => {
    const core = entryFromYaml(coreYaml, 'core').entry;
    const shadow = entryFromYaml(coreYaml, 'project', 'scenarios/core.motor.trip_overload.yaml').entry;
    if (core === undefined || shadow === undefined) throw new Error('entry');
    const lib = buildScenarioLibrary([core], [shadow]);
    expect(lib.entries).toHaveLength(1);
    expect(lib.entries[0]?.source).toBe('core');
    expect(lib.diagnostics[0]?.code).toBe('VF-E002');
  });

  it('derivedFrom lệch hash → VF-W002', () => {
    const core = entryFromYaml(coreYaml, 'core').entry;
    if (core === undefined) throw new Error('entry');
    const copyYaml = serializeScenarioTemplate(core.template, {
      newId: 'project.motor.trip_overload',
      derivedFrom: { id: core.template.id, version: 1, hash: 'b'.repeat(64) },
    });
    const copy = entryFromYaml(copyYaml, 'project', 'scenarios/project.motor.trip_overload.yaml').entry;
    if (copy === undefined) throw new Error('entry');
    const lib = buildScenarioLibrary([core], [copy]);
    expect(lib.entries).toHaveLength(2);
    expect(lib.diagnostics.some((d) => d.code === 'VF-W002')).toBe(true);
  });

  it('set là truy vấn tag; sets.yaml hỏng VF-E009; vắng file dùng mặc định', () => {
    const core = entryFromYaml(coreYaml, 'core').entry;
    if (core === undefined) throw new Error('entry');
    const sets = loadScenarioSetsYaml(undefined);
    expect(sets.fromFile).toBe(false);
    const fat = sets.sets.find((s) => s.id === 'fat');
    if (fat === undefined) throw new Error('fat set');
    expect(matchScenarioSet(fat, [core])).toEqual(['core.motor.trip_overload']);
    const smoke = sets.sets.find((s) => s.id === 'smoke');
    if (smoke === undefined) throw new Error('smoke set');
    expect(matchScenarioSet(smoke, [core])).toEqual([]);
    const bad = loadScenarioSetsYaml('schemaVersion: 2\nsets: []\n');
    expect(bad.diagnostics[0]?.code).toBe('VF-E009');
  });
});
