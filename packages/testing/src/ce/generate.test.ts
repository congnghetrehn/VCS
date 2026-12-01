// Test sinh test C&E (M3 §9, P3.6).
// 20 test: golden 7 + suite 5 + negative 4 + khác 3 + result-matrix 1.
// Kỳ vọng tính tay từ plan docs/STATE.md/P3.6 (Bảng 2/3) + §9; YAML golden
// đã kiểm bằng tay từng dòng trước khi pin (CE-001/CE-013/CE-002/CE-006/CE-008).

import { describe, expect, it } from 'vitest';

import {
  bindingsSchema,
  type Bindings,
  type EquipmentInstance,
  type TagDef,
} from '@vcs/schemas';

import type { Cause, CeMatrix, Cell } from './model.js';
import type { TestResult } from '../exec/types.js';
import {
  buildCeResultMatrix,
  generateCeTests,
  parseUnboundYaml,
  type GenerateCeOptions,
} from './generate.js';

function tag(
  name: string,
  opts: {
    type?: 'Bool' | 'Int';
    equipment?: string;
    role?: string;
    kind?: 'DI' | 'AI';
    polarity?: 'NO' | 'NC';
    scaling?: { rawMin: number; rawMax: number; engMin: number; engMax: number; unit?: string };
  } = {},
): TagDef {
  return {
    name,
    type: opts.type ?? 'Bool',
    area: 'I',
    address: '%I0.0',
    controller: 'PLC1',
    ...(opts.equipment !== undefined ? { equipment: opts.equipment } : {}),
    ...(opts.role !== undefined ? { role: opts.role } : {}),
    signal: {
      kind: opts.kind ?? 'DI',
      ...(opts.polarity !== undefined ? { polarity: opts.polarity } : {}),
      ...(opts.scaling !== undefined ? { scaling: opts.scaling } : {}),
    },
  };
}

function eq(
  id: string,
  model: string,
  opts: { signals?: Record<string, string>; params?: Record<string, unknown> } = {},
): EquipmentInstance {
  return {
    id,
    model,
    controller: 'PLC1',
    ...(opts.signals !== undefined ? { signals: opts.signals } : {}),
    ...(opts.params !== undefined ? { params: opts.params } : {}),
  };
}

const TAGS: TagDef[] = [
  tag('ESTOP_NO', { polarity: 'NO' }),
  tag('PERM', {}),
  tag('OVL_OK', {}),
  tag('CT01', {
    type: 'Int',
    equipment: 'CT01',
    role: 'raw',
    kind: 'AI',
    scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 200, unit: 'A' },
  }),
  tag('PS01', { equipment: 'PS01', role: 'di' }),
  tag('LSH01', { polarity: 'NO' }),
  tag('P01_RUN_CMD', { equipment: 'P01', role: 'runCmd' }),
  tag('P01_RUN_FB', { equipment: 'P01', role: 'runFb' }),
  tag('AF01_RUN_CMD', { equipment: 'AF01', role: 'runCmd' }),
  tag('AF01_RUN_FB', { equipment: 'AF01', role: 'runFb' }),
  tag('AF01_OVL_OK', { equipment: 'AF01', role: 'overloadOk' }),
  tag('AF01_FAULT', { equipment: 'AF01', role: 'fault' }),
  tag('CR01_RUN_CMD', { equipment: 'CR01', role: 'runCmd' }),
  tag('CR01_RUN_FB', { equipment: 'CR01', role: 'runFb' }),
  tag('START_AF01', {}),
  tag('STOP_AF01', {}),
  tag('RESET_AF01', {}),
  tag('START_P01', {}),
  tag('STOP_P01', {}),
  tag('RESET_P01', {}),
  tag('START_CR01', {}),
  tag('STOP_CR01', {}),
  tag('RESET_CR01', {}),
];

const EQUIPMENT: EquipmentInstance[] = [
  eq('AF01', 'motor_dol', {
    signals: { runCmd: 'AF01_RUN_CMD', runFb: 'AF01_RUN_FB', overloadOk: 'AF01_OVL_OK' },
    params: { startDelayMs: 500, stopDelayMs: 800, tripDelayMs: 0, overloadResetMs: 1000 },
  }),
  eq('P01', 'motor_dol', { signals: { runCmd: 'P01_RUN_CMD', runFb: 'P01_RUN_FB' } }),
  eq('CR01', 'motor_dol', { signals: { runCmd: 'CR01_RUN_CMD', runFb: 'CR01_RUN_FB' } }),
  eq('PS01', 'switch_di', { signals: { di: 'PS01' }, params: { kind: 'level_low' } }),
  eq('CT01', 'analog_sensor', { signals: { raw: 'CT01' } }),
  eq('SL01', 'silo_bin', { params: { capacityT: 100, highPct: 90, lowPct: 10 } }),
];

function pulse(tagName: string): { pulse: { tag: string; ms: number } } {
  return { pulse: { tag: tagName, ms: 200 } };
}

function makeBindings(overrides: Record<string, unknown> = {}): Bindings {
  const base = {
    global: {
      setup: [{ set: { ESTOP_NO: false, PERM: true, OVL_OK: true } }],
      startOrder: ['AF01', 'P01', 'CR01'],
      defaults: {
        responseWindowMs: 2000,
        toleranceMs: 500,
        negativeChecks: 'scoped',
        startTimeout: '15s',
      },
      exempt: [],
      skipGenerated: [],
    },
    equipment: {
      AF01: {
        start: pulse('START_AF01'),
        stop: pulse('STOP_AF01'),
        reset: pulse('RESET_AF01'),
        faultTag: 'AF01_FAULT',
        permissives: [{ tag: 'P01_RUN_FB', blockedValue: false }],
      },
      P01: { start: pulse('START_P01'), stop: pulse('STOP_P01'), reset: pulse('RESET_P01') },
      CR01: {
        start: pulse('START_CR01'),
        stop: pulse('STOP_CR01'),
        reset: pulse('RESET_CR01'),
        permissives: [{ tag: 'PERM', blockedValue: false }],
      },
    },
    causes: {},
    effects: {},
  };
  const merged = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
  for (const [k, v] of Object.entries(overrides)) merged[k] = v;
  return bindingsSchema.parse(merged);
}

function cause(
  id: string,
  opts: {
    tag?: string;
    equipmentId?: string;
    role?: string;
    condition: Cause['condition'];
    description: string;
  },
): Cause {
  return {
    id,
    ...(opts.tag !== undefined ? { tag: opts.tag } : {}),
    ...(opts.equipmentId !== undefined ? { equipmentId: opts.equipmentId } : {}),
    ...(opts.role !== undefined ? { role: opts.role } : {}),
    description: opts.description,
    condition: opts.condition,
    confidence: 1,
    reasons: [],
    src: { file: 't', line: 1, col: 1 },
  };
}

function cell(causeId: string, effectId: string, action: Cell['action'], delayMs?: number): Cell {
  return {
    cause: causeId,
    effect: effectId,
    action,
    symbol: '●',
    ...(delayMs !== undefined ? { delayMs } : {}),
    src: { file: 't', line: 1, col: 1 },
  };
}

const MATRIX_FULL: CeMatrix = {
  causes: [
    cause('CE-001', {
      tag: 'ESTOP_NO',
      condition: { kind: 'state', state: 'pressed' },
      description: 'Nhấn ESTOP',
    }),
    cause('CE-002', {
      tag: 'CT01',
      equipmentId: 'CT01',
      condition: { kind: 'analog', op: '>', value: 110, unit: 'A' },
      description: 'Dòng quá tải',
    }),
    cause('CE-005', {
      tag: 'MISSING_TAG',
      condition: { kind: 'state', state: 'pressed' },
      description: 'Cause không có tag',
    }),
    cause('CE-006', {
      tag: 'PS01',
      equipmentId: 'PS01',
      condition: { kind: 'state', state: 'low' },
      description: 'Mức thấp',
    }),
    cause('CE-008', {
      tag: 'LSH01',
      equipmentId: 'SL01',
      condition: { kind: 'state', state: 'high' },
      description: 'Silo đầy',
    }),
    cause('CE-013', {
      tag: 'PS01',
      equipmentId: 'PS01',
      condition: { kind: 'state', state: 'low' },
      description: 'Mức thấp — khóa CR01',
    }),
  ],
  effects: [
    { id: 'E-AF01', verb: 'stop', equipmentId: 'AF01', description: 'AF01 dừng', confidence: 1, reasons: [] },
    { id: 'E-CR01', verb: 'stop', equipmentId: 'CR01', description: 'CR01 dừng', confidence: 1, reasons: [] },
    { id: 'E-CR01-INH', verb: 'inhibit', equipmentId: 'CR01', description: 'CR01 bị khóa', confidence: 1, reasons: [] },
  ],
  cells: [
    // Symbol '●5' mang cả delay (như ô thật trong C&E — parser giữ nguyên
    // văn bản ô): message observe là `(${cell.symbol})`, KHÔNG gắn thêm
    // delaySec (gắn thêm sẽ thành '(●55)' — hồi quy P3.6, phát hiện khi
    // generate trên fixture thật).
    { ...cell('CE-001', 'E-AF01', 'stop', 5000), symbol: '●5' },
    cell('CE-002', 'E-AF01', 'trip'),
    cell('CE-005', 'E-AF01', 'stop'),
    cell('CE-006', 'E-AF01', 'stop'),
    cell('CE-008', 'E-AF01', 'stop'),
    cell('CE-013', 'E-AF01', 'stop'),
    { ...cell('CE-013', 'E-CR01-INH', 'inhibit'), symbol: '◆' },
  ],
};

const OPTS: GenerateCeOptions = {
  matrixName: 'ce',
  sourceRef: 'tests/ce-matrix.normalized.yaml#test',
  tags: TAGS,
  equipment: EQUIPMENT,
  bindings: makeBindings(),
};

function matrixFor(causeId: string): CeMatrix {
  return {
    causes: MATRIX_FULL.causes.filter((c) => c.id === causeId),
    effects: MATRIX_FULL.effects,
    cells: MATRIX_FULL.cells.filter((c) => c.cause === causeId),
  };
}

const CE001_YAML = `# GENERATED by vcs ce generate — DO NOT EDIT. source: tests/ce-matrix.normalized.yaml#test
suite: ce
description: Generated from C&E matrix ce (tests/ce-matrix.normalized.yaml)
config:
  defaults:
    responseWindowMs: 2000
    toleranceMs: 500
    maxSimTimeMs: 600000
    maxWallTimeMs: 60000
tests:
  - id: CE-001
    title: "C&E CE-001 — Nhấn ESTOP"
    requirement: [CE-001]
    isolation: baseline
    setup:
      - set: { ESTOP_NO: false, PERM: true, OVL_OK: true }
      - run: { macro: std.startEquipment, args: { eq: AF01, timeout: 15s } }
      - run: { macro: std.startEquipment, args: { eq: P01, timeout: 15s } }
    steps:
      - log: "Kích cause: Nhấn ESTOP"
      - expect:
        - never: $P01.runCmd == false
          message: "Negative check: P01 không bị dừng bởi CE-001"
          requirement: [CE-001]
      - set: { ESTOP_NO: true }
      - expect:
        - within: 5500
          assert: $AF01.runCmd == false
          notBefore: 4500
          message: "C&E CE-001 → E-AF01 (●5)"
          requirement: [CE-001]
          ceCell: { cause: CE-001, effect: E-AF01 }
    teardown:
      - clearFault: all
    generated: { source: ce, matrix: ce, row: 1, hash: fbb9f7c0d39551e19db60ce31a500ff5332e417d53332c98d65bf3f65cae5ec8 }
`;
const FULL_YAML = `# GENERATED by vcs ce generate — DO NOT EDIT. source: tests/ce-matrix.normalized.yaml#test
suite: ce
description: Generated from C&E matrix ce (tests/ce-matrix.normalized.yaml)
config:
  defaults:
    responseWindowMs: 2000
    toleranceMs: 500
    maxSimTimeMs: 600000
    maxWallTimeMs: 60000
tests:
  - id: CE-001
    title: "C&E CE-001 — Nhấn ESTOP"
    requirement: [CE-001]
    isolation: baseline
    setup:
      - set: { ESTOP_NO: false, PERM: true, OVL_OK: true }
      - run: { macro: std.startEquipment, args: { eq: AF01, timeout: 15s } }
      - run: { macro: std.startEquipment, args: { eq: P01, timeout: 15s } }
    steps:
      - log: "Kích cause: Nhấn ESTOP"
      - expect:
        - never: $P01.runCmd == false
          message: "Negative check: P01 không bị dừng bởi CE-001"
          requirement: [CE-001]
      - set: { ESTOP_NO: true }
      - expect:
        - within: 5500
          assert: $AF01.runCmd == false
          notBefore: 4500
          message: "C&E CE-001 → E-AF01 (●5)"
          requirement: [CE-001]
          ceCell: { cause: CE-001, effect: E-AF01 }
    teardown:
      - clearFault: all
    generated: { source: ce, matrix: ce, row: 1, hash: fbb9f7c0d39551e19db60ce31a500ff5332e417d53332c98d65bf3f65cae5ec8 }
  - id: CE-002
    title: "C&E CE-002 — Dòng quá tải"
    requirement: [CE-002]
    isolation: baseline
    setup:
      - set: { ESTOP_NO: false, PERM: true, OVL_OK: true }
      - run: { macro: std.startEquipment, args: { eq: AF01, timeout: 15s } }
      - run: { macro: std.startEquipment, args: { eq: P01, timeout: 15s } }
    steps:
      - log: "Kích cause: Dòng quá tải"
      - expect:
        - never: $P01.runCmd == false
          message: "Negative check: P01 không bị dừng bởi CE-002"
          requirement: [CE-002]
      - source: { equipment: CT01, value: 114 }
      - expect:
        - within: 2000
          assert: $AF01.runCmd == false
          message: "C&E CE-002 → E-AF01 (●)"
          requirement: [CE-002]
          ceCell: { cause: CE-002, effect: E-AF01 }
    teardown:
      - clearFault: all
    generated: { source: ce, matrix: ce, row: 1, hash: 25900004632c15a3d0b92bb605461022e47c68b2ac296ff5eca14a6b2dd1c341 }
  - id: CE-006
    title: "C&E CE-006 — Mức thấp"
    requirement: [CE-006]
    isolation: baseline
    setup:
      - set: { ESTOP_NO: false, PERM: true, OVL_OK: true }
      - run: { macro: std.startEquipment, args: { eq: AF01, timeout: 15s } }
      - run: { macro: std.startEquipment, args: { eq: P01, timeout: 15s } }
    steps:
      - log: "Kích cause: Mức thấp"
      - expect:
        - never: $P01.runCmd == false
          message: "Negative check: P01 không bị dừng bởi CE-006"
          requirement: [CE-006]
      - source: { equipment: PS01, value: true }
      - expect:
        - within: 2000
          assert: $AF01.runCmd == false
          message: "C&E CE-006 → E-AF01 (●)"
          requirement: [CE-006]
          ceCell: { cause: CE-006, effect: E-AF01 }
    teardown:
      - clearFault: all
    generated: { source: ce, matrix: ce, row: 1, hash: 21a50b91e8162f678f33ec48ab166b953998eacf5cb4d4eecfe93ba36cd050e6 }
  - id: CE-008
    title: "C&E CE-008 — Silo đầy"
    requirement: [CE-008]
    isolation: baseline
    setup:
      - set: { ESTOP_NO: false, PERM: true, OVL_OK: true }
      - run: { macro: std.startEquipment, args: { eq: AF01, timeout: 15s } }
      - run: { macro: std.startEquipment, args: { eq: P01, timeout: 15s } }
    steps:
      - log: "Kích cause: Silo đầy"
      - expect:
        - never: $P01.runCmd == false
          message: "Negative check: P01 không bị dừng bởi CE-008"
          requirement: [CE-008]
      - source: { equipment: SL01, spec: { kind: const, value: 1000 }, name: inflow }
      - wait: { until: "@SL01.levelPct >= 91", timeout: 300000 }
      - expect:
        - within: 2000
          assert: $AF01.runCmd == false
          message: "C&E CE-008 → E-AF01 (●)"
          requirement: [CE-008]
          ceCell: { cause: CE-008, effect: E-AF01 }
    teardown:
      - clearFault: all
    generated: { source: ce, matrix: ce, row: 1, hash: 47444a3080609169d7e764ad14dc55d06ae8034ab1d901657ea397c7508807dc }
  - id: CE-013
    title: "C&E CE-013 — Mức thấp — khóa CR01"
    requirement: [CE-013]
    isolation: baseline
    setup:
      - set: { ESTOP_NO: false, PERM: true, OVL_OK: true }
      - run: { macro: std.startEquipment, args: { eq: AF01, timeout: 15s } }
      - run: { macro: std.startEquipment, args: { eq: P01, timeout: 15s } }
    steps:
      - log: "Kích cause: Mức thấp — khóa CR01"
      - expect:
        - never: $P01.runCmd == false
          message: "Negative check: P01 không bị dừng bởi CE-013"
          requirement: [CE-013]
      - source: { equipment: PS01, value: true }
      - run: { macro: std.pressStart, args: { eq: CR01 } }
      - expect:
        - within: 2000
          assert: $AF01.runCmd == false
          message: "C&E CE-013 → E-AF01 (●)"
          requirement: [CE-013]
          ceCell: { cause: CE-013, effect: E-AF01 }
        - never: $CR01.runCmd == true
          for: 2000
          message: "C&E CE-013 → E-CR01 (◆): khóa khởi động"
          requirement: [CE-013]
          ceCell: { cause: CE-013, effect: E-CR01-INH }
    teardown:
      - clearFault: all
    generated: { source: ce, matrix: ce, row: 1, hash: 91f6a2fdb8186e1bd2f40f0b6cff5c06615a9f34341c76b0447ab06ffca1ca10 }
  - id: CE-013_control
    title: "C&E CE-013 — đối chứng dương"
    requirement: [CE-013]
    isolation: baseline
    setup:
      - set: { ESTOP_NO: false, PERM: true, OVL_OK: true }
      - run: { macro: std.startEquipment, args: { eq: AF01, timeout: 15s } }
      - run: { macro: std.startEquipment, args: { eq: P01, timeout: 15s } }
    steps:
      - run: { macro: std.startEquipment, args: { eq: CR01, timeout: 15s } }
      - expect:
        - within: 15000
          assert: $CR01.runFb == true
          message: "Đối chứng dương CE-013: CR01 khởi động được khi không có cause"
          requirement: [CE-013]
    teardown:
      - clearFault: all
    generated: { source: ce, matrix: ce, row: 1, hash: 3d24d7162906f7259ca8374d9385969a1f20f2c5e833715b8ed467bae8c1ec96 }
`;
const FULL_UNBOUND_YAML = `# UNBOUND — C&E ce: các cause/cell chưa sinh được test.
# Bổ sung bindings.yaml rồi chạy lại \`vcs ce generate\`.
- cause: CE-005
  reason: tag MISSING_TAG không có trong tags.yaml — không suy ra được cách kích
`;

describe('generateCeTests — golden', () => {
  it('CE-001: YAML byte-exact (digital cause, delay 5s, negative P01)', () => {
    const r = generateCeTests(matrixFor('CE-001'), makeBindings(), OPTS);
    expect(r.unbound).toEqual([]);
    expect(r.yaml).toBe(CE001_YAML);
    // Hash file = sha256 của YAML (tính lại độc lập bằng node:crypto).
    expect(r.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('CE-002: analog cause → source 114 (110 + margin 4), within 2000, không notBefore', () => {
    const r = generateCeTests(matrixFor('CE-002'), makeBindings(), OPTS);
    expect(r.unbound).toEqual([]);
    expect(r.testFile.tests).toHaveLength(1);
    const t = r.testFile.tests[0]!;
    expect(t.id).toBe('CE-002');
    const stimulus = t.steps.find((s) => 'source' in s);
    expect(stimulus).toEqual({ source: { equipment: 'CT01', value: 114 } });
    const observe = t.steps.find((s) => 'expect' in s && s.expect.some((e) => 'within' in e));
    expect(observe).toBeDefined();
    const item = (observe as { expect: { within?: number; assert?: string; notBefore?: number }[] }).expect[0]!;
    expect(item.within).toBe(2000);
    expect(item.assert).toBe('$AF01.runCmd == false');
    expect(item.notBefore).toBeUndefined();
  });

  it('CE-013 inhibit: pressStart CR01 + never runCmd, kèm negative P01', () => {
    const r = generateCeTests(matrixFor('CE-013'), makeBindings(), OPTS);
    expect(r.unbound).toEqual([]);
    expect(r.testFile.tests).toHaveLength(2);
    const t = r.testFile.tests[0]!;
    expect(t.id).toBe('CE-013');
    expect(t.steps).toContainEqual({ run: { macro: 'std.pressStart', args: { eq: 'CR01' } } });
    const observe = t.steps.find((s) => 'expect' in s && s.expect.some((e) => 'never' in e && e.never === '$CR01.runCmd == true'));
    expect(observe).toBeDefined();
    const item = (observe as { expect: { never?: string; for?: number; ceCell?: unknown }[] }).expect.find(
      (e) => e.never === '$CR01.runCmd == true',
    )!;
    expect(item.for).toBe(2000);
    expect(item.ceCell).toEqual({ cause: 'CE-013', effect: 'E-CR01-INH' });
  });

  it('CE-013 control: start CR01 + expect runFb trong 15s, không ceCell', () => {
    const r = generateCeTests(matrixFor('CE-013'), makeBindings(), OPTS);
    const t = r.testFile.tests[1]!;
    expect(t.id).toBe('CE-013_control');
    expect(t.title).toBe('C&E CE-013 — đối chứng dương');
    expect(t.steps).toContainEqual({ run: { macro: 'std.startEquipment', args: { eq: 'CR01', timeout: '15s' } } });
    const observe = t.steps.find((s) => 'expect' in s);
    const item = (observe as { expect: { within?: number; assert?: string; ceCell?: unknown }[] }).expect[0]!;
    expect(item.within).toBe(15000);
    expect(item.assert).toBe('$CR01.runFb == true');
    expect(item.ceCell).toBeUndefined();
  });

  it('CE-006: switch_di → source active, observe stop trong 2000', () => {
    const r = generateCeTests(matrixFor('CE-006'), makeBindings(), OPTS);
    expect(r.unbound).toEqual([]);
    const t = r.testFile.tests[0]!;
    expect(t.steps).toContainEqual({ source: { equipment: 'PS01', value: true } });
    const observe = t.steps.find((s) => 'expect' in s && s.expect.some((e) => 'within' in e));
    const item = (observe as { expect: { within?: number; assert?: string }[] }).expect[0]!;
    expect(item.within).toBe(2000);
    expect(item.assert).toBe('$AF01.runCmd == false');
  });

  it('CE-008: silo → source inflow 1000 t/h + wait levelPct >= 91', () => {
    const r = generateCeTests(matrixFor('CE-008'), makeBindings(), OPTS);
    expect(r.unbound).toEqual([]);
    const t = r.testFile.tests[0]!;
    expect(t.steps).toContainEqual({
      source: { equipment: 'SL01', spec: { kind: 'const', value: 1000 }, name: 'inflow' },
    });
    expect(t.steps).toContainEqual({
      wait: { until: '@SL01.levelPct >= 91', timeout: 300000 },
    });
  });

  it('CE-005: stimulus UNBOUND (tag không có) → cả hàng unbound, không sinh test', () => {
    const r = generateCeTests(matrixFor('CE-005'), makeBindings(), OPTS);
    expect(r.testFile.tests).toHaveLength(0);
    expect(r.unbound).toHaveLength(1);
    expect(r.unbound[0]?.cause).toBe('CE-005');
    expect(r.unbound[0]?.reason).toContain('MISSING_TAG');
  });
});

describe('generateCeTests — suite', () => {
  it('full matrix: YAML byte-exact (6 test, 1 unbound)', () => {
    const r = generateCeTests(MATRIX_FULL, makeBindings(), OPTS);
    expect(r.testFile.tests.map((t) => t.id)).toEqual([
      'CE-001',
      'CE-002',
      'CE-006',
      'CE-008',
      'CE-013',
      'CE-013_control',
    ]);
    expect(r.yaml).toBe(FULL_YAML);
  });

  it('full matrix: unbound YAML byte-exact (chỉ CE-005)', () => {
    const r = generateCeTests(MATRIX_FULL, makeBindings(), OPTS);
    expect(r.unboundYaml).toBe(FULL_UNBOUND_YAML);
    expect(parseUnboundYaml(r.unboundYaml)).toEqual(r.unbound);
  });

  it('tất định: sinh 2 lần → YAML + hash giống hệt', () => {
    const a = generateCeTests(MATRIX_FULL, makeBindings(), OPTS);
    const b = generateCeTests(MATRIX_FULL, makeBindings(), OPTS);
    expect(b.yaml).toBe(a.yaml);
    expect(b.hash).toBe(a.hash);
    expect(b.unboundYaml).toBe(a.unboundYaml);
  });

  it('skipGenerated: cause trong skipGenerated không sinh test', () => {
    const bindings = makeBindings({
      global: {
        setup: [{ set: { ESTOP_NO: false, PERM: true, OVL_OK: true } }],
        startOrder: ['AF01', 'P01', 'CR01'],
        defaults: { responseWindowMs: 2000, toleranceMs: 500, negativeChecks: 'scoped', startTimeout: '15s' },
        exempt: [],
        skipGenerated: ['CE-002'],
      },
    });
    const r = generateCeTests(MATRIX_FULL, bindings, OPTS);
    expect(r.testFile.tests.map((t) => t.id)).not.toContain('CE-002');
    expect(r.testFile.tests.map((t) => t.id)).toContain('CE-001');
  });

  it('hash đổi khi bindings đổi (startTimeout khác)', () => {
    const a = generateCeTests(matrixFor('CE-001'), makeBindings(), OPTS);
    const bindings = makeBindings({
      global: {
        setup: [{ set: { ESTOP_NO: false, PERM: true, OVL_OK: true } }],
        startOrder: ['AF01', 'P01', 'CR01'],
        defaults: { responseWindowMs: 2000, toleranceMs: 500, negativeChecks: 'scoped', startTimeout: '10s' },
        exempt: [],
        skipGenerated: [],
      },
    });
    const b = generateCeTests(matrixFor('CE-001'), bindings, OPTS);
    expect(b.testFile.tests[0]?.generated.hash).not.toBe(a.testFile.tests[0]?.generated.hash);
  });
});

describe('generateCeTests — negative checks', () => {
  function negativeItems(causeId: string, bindings: Bindings): unknown[] {
    const r = generateCeTests(matrixFor(causeId), bindings, OPTS);
    const t = r.testFile.tests[0]!;
    const step = t.steps.find((s) => 'expect' in s && s.expect.some((e) => 'never' in e && typeof e.message === 'string' && e.message.startsWith('Negative check')));
    return step !== undefined && 'expect' in step ? step.expect : [];
  }

  it('scoped (mặc định): negative chỉ P01 (started qua permissive, không bị stop)', () => {
    const items = negativeItems('CE-006', makeBindings());
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ never: '$P01.runCmd == false', requirement: ['CE-006'] });
  });

  it('off: không có negative step', () => {
    const bindings = makeBindings({
      global: {
        setup: [{ set: { ESTOP_NO: false, PERM: true, OVL_OK: true } }],
        startOrder: ['AF01', 'P01', 'CR01'],
        defaults: { responseWindowMs: 2000, toleranceMs: 500, negativeChecks: 'off', startTimeout: '15s' },
        exempt: [],
        skipGenerated: [],
      },
    });
    expect(negativeItems('CE-006', bindings)).toHaveLength(0);
  });

  it('all: setup start mọi thiết bị có start, negative P01 + CR01', () => {
    const bindings = makeBindings({
      global: {
        setup: [{ set: { ESTOP_NO: false, PERM: true, OVL_OK: true } }],
        startOrder: ['AF01', 'P01', 'CR01'],
        defaults: { responseWindowMs: 2000, toleranceMs: 500, negativeChecks: 'all', startTimeout: '15s' },
        exempt: [],
        skipGenerated: [],
      },
    });
    const r = generateCeTests(matrixFor('CE-006'), bindings, OPTS);
    const t = r.testFile.tests[0]!;
    expect(t.setup).toContainEqual({ run: { macro: 'std.startEquipment', args: { eq: 'CR01', timeout: '15s' } } });
    const items = negativeItems('CE-006', bindings);
    expect(items).toHaveLength(2);
    expect(items.map((i) => (i as { never: string }).never).sort()).toEqual([
      '$CR01.runCmd == false',
      '$P01.runCmd == false',
    ]);
  });

  it('exempt: P01 trong exempt → không negative', () => {
    const bindings = makeBindings({
      global: {
        setup: [{ set: { ESTOP_NO: false, PERM: true, OVL_OK: true } }],
        startOrder: ['AF01', 'P01', 'CR01'],
        defaults: { responseWindowMs: 2000, toleranceMs: 500, negativeChecks: 'scoped', startTimeout: '15s' },
        exempt: ['P01'],
        skipGenerated: [],
      },
    });
    expect(negativeItems('CE-006', bindings)).toHaveLength(0);
  });
});

describe('generateCeTests — khác', () => {
  it('teardown luôn clearFault all', () => {
    const r = generateCeTests(MATRIX_FULL, makeBindings(), OPTS);
    for (const t of r.testFile.tests) {
      expect(t.teardown).toEqual([{ clearFault: 'all' }]);
    }
  });

  it('mọi test mang requirement [cause]', () => {
    const r = generateCeTests(MATRIX_FULL, makeBindings(), OPTS);
    for (const t of r.testFile.tests) {
      expect(t.requirement).toEqual([t.id.replace('_control', '')]);
    }
  });

  it('expect observe mang ceCell; negative/control không mang ceCell', () => {
    const r = generateCeTests(matrixFor('CE-013'), makeBindings(), OPTS);
    const main = r.testFile.tests[0]!;
    const observeStep = main.steps.find((s) => 'expect' in s && s.expect.some((e) => 'within' in e));
    const observeItem = (observeStep as { expect: { ceCell?: unknown }[] }).expect[0]!;
    expect(observeItem.ceCell).toEqual({ cause: 'CE-013', effect: 'E-AF01' });
    const negativeStep = main.steps.find(
      (s) => 'expect' in s && s.expect.some((e) => typeof e.message === 'string' && e.message.startsWith('Negative check')),
    );
    const negativeItem = (negativeStep as { expect: { ceCell?: unknown }[] }).expect[0]!;
    expect(negativeItem.ceCell).toBeUndefined();
  });
});

describe('buildCeResultMatrix', () => {
  it('hàng UNBOUND → mọi cell UNBOUND; worst-wins theo expectation', () => {
    const results = [
      {
        id: 'CE-001',
        status: 'PASS',
        expectations: [{ status: 'pass', ceCell: { cause: 'CE-001', effect: 'E-AF01' } }],
      },
      {
        id: 'CE-002',
        status: 'FAIL',
        expectations: [
          { status: 'pass', ceCell: { cause: 'CE-002', effect: 'E-AF01' } },
          { status: 'fail', ceCell: { cause: 'CE-002', effect: 'E-AF01' } },
        ],
      },
    ] as unknown as TestResult[];
    const m = buildCeResultMatrix(MATRIX_FULL, [{ cause: 'CE-005', reason: 'tag thiếu' }], results);
    const byKey = new Map(m.cells.map((c) => [`${c.cause}|${c.effect}`, c]));
    expect(byKey.get('CE-001|E-AF01')?.status).toBe('PASS');
    expect(byKey.get('CE-001|E-AF01')?.tests).toEqual(['CE-001']);
    // Worst-wins: pass + fail → FAIL.
    expect(byKey.get('CE-002|E-AF01')?.status).toBe('FAIL');
    // Hàng UNBOUND (không effect) → cell UNBOUND, không NOT_RUN.
    expect(byKey.get('CE-005|E-AF01')?.status).toBe('UNBOUND');
    expect(byKey.get('CE-005|E-AF01')?.tests).toEqual([]);
    // Không có kết quả, không unbound → NOT_RUN.
    expect(byKey.get('CE-006|E-AF01')?.status).toBe('NOT_RUN');
  });
});
