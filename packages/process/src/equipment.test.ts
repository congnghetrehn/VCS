// Test Equipment Model DSL + golden + validator pack (P6.5.2 Q2).
import { describe, expect, it } from 'vitest';
import type { EquipmentModelDef } from '@vcs/schemas';
import {
  EquipmentInstance,
  compileEquipmentModel,
  equipmentGoldenHash,
  runEquipmentGolden,
  validateEquipmentModelYaml,
} from './equipment.js';
import { validatePackProcessContent } from './pack-content.js';

const codes = (ds: Array<{ code: string }>): string[] => ds.map((d) => d.code);

/** Van đơn giản tính tay: pos += dt/50 khi openCmd (100ms -> +2%/bước). */
function demoValve(): EquipmentModelDef {
  const def: EquipmentModelDef = {
    kind: 'equipmentModelDsl',
    version: 1,
    id: 'demo_valve',
    title: { vi: 'Van mẫu', en: 'Demo valve' },
    roles: [
      { name: 'openCmd', kind: 'DO', dataType: 'Bool' },
      { name: 'openLs', kind: 'DI', dataType: 'Bool', output: 'posPct >= 99' },
      { name: 'closedLs', kind: 'DI', dataType: 'Bool', output: 'posPct <= 1' },
    ],
    params: [{ name: 'travelMs', type: 'number', default: 5000, unit: 'ms', min: 1 }],
    state: [
      { name: 'posPct', type: 'number', init: 0 },
      { name: 'dir', type: 'number', init: 0 },
    ],
    faults: [{ id: 'stuck' }],
    observables: [
      { key: 'posPct', expr: 'posPct' },
      { key: 'moving', expr: 'dir != 0' },
    ],
    step: {
      equations: [
        { set: 'dir', when: 'fault_stuck', expr: '0' },
        { set: 'dir', when: '!fault_stuck && openCmd', expr: '1' },
        { set: 'dir', when: '!fault_stuck && !openCmd', expr: '-1' },
        {
          set: 'posPct',
          expr: 'min(100, max(0, posPct + dir * 100 * dtMs / travelMs))',
        },
      ],
    },
    golden: {
      stepMs: 100,
      durationMs: 1000,
      tolerance: 1e-9,
      inputs: [
        { atMs: 0, set: { openCmd: true } },
        { atMs: 500, set: { openCmd: false } },
      ],
      expect: [
        { atMs: 0, values: { posPct: 2, closedLs: false, moving: true } },
        { atMs: 400, values: { posPct: 10 } },
        { atMs: 500, values: { posPct: 8 } },
        { atMs: 900, values: { posPct: 0, closedLs: true } },
      ],
      hash: '0'.repeat(64),
    },
  };
  def.golden.hash = equipmentGoldenHash(def);
  return def;
}

describe('equipment DSL compile/step/golden', () => {
  it('golden tính tay đạt + hash khớp', () => {
    const compiled = compileEquipmentModel(demoValve());
    expect(compiled.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    if (compiled.model === undefined) throw new Error('compile fail');
    const golden = runEquipmentGolden(compiled.model);
    expect(golden.pass).toBe(true);
    expect(golden.checked).toBe(7);
    expect(golden.mismatches).toEqual([]);
  });

  it('sửa tay expect không sửa hash -> PRC-E007; sửa cả hash vẫn lệch timeline', () => {
    const tampered = demoValve();
    const first = tampered.golden.expect[0];
    if (first !== undefined) first.values.posPct = 99;
    const c1 = compileEquipmentModel(tampered);
    if (c1.model === undefined) throw new Error('compile fail');
    const g1 = runEquipmentGolden(c1.model);
    expect(g1.pass).toBe(false);
    expect(codes(g1.diagnostics)).toContain('PRC-E007');
    expect(g1.diagnostics.some((d) => d.message.includes('hash lệch'))).toBe(true);

    tampered.golden.hash = equipmentGoldenHash(tampered);
    const c2 = compileEquipmentModel(tampered);
    if (c2.model === undefined) throw new Error('compile fail');
    const g2 = runEquipmentGolden(c2.model);
    expect(g2.pass).toBe(false);
    expect(g2.mismatches[0]).toMatchObject({ atMs: 0, key: 'posPct', expected: 99, actual: 2 });
  });

  it('transition một-chuyển/bước + set đồng thời + fault since/cleared', () => {
    const def: EquipmentModelDef = {
      kind: 'equipmentModelDsl',
      version: 1,
      id: 'demo_motor',
      title: { vi: 'Motor mẫu', en: 'Demo motor' },
      roles: [
        { name: 'runCmd', kind: 'DO', dataType: 'Bool' },
        { name: 'runFb', kind: 'DI', dataType: 'Bool', output: "state == 'RUNNING'" },
      ],
      params: [{ name: 'startDelayMs', type: 'number', default: 500, unit: 'ms' }],
      state: [
        { name: 'state', type: 'string', init: 'STOPPED' },
        { name: 't0', type: 'number', init: 0 },
        { name: 'clearedSeen', type: 'number', init: -1 },
      ],
      faults: [{ id: 'overload' }],
      observables: [
        { key: 'state', expr: 'state' },
        { key: 'clearedSeen', expr: 'clearedSeen' },
      ],
      step: {
        transitions: [
          {
            when: "fault_overload && state == 'RUNNING'",
            set: { state: "'TRIPPED'" },
          },
          {
            when: "state == 'STOPPED' && runCmd && !fault_overload",
            set: { state: "'STARTING'", t0: 'simTimeMs' },
          },
          {
            when: "state == 'STARTING' && simTimeMs - t0 >= startDelayMs",
            set: { state: "'RUNNING'" },
          },
          {
            when: "state == 'TRIPPED' && !fault_overload && faultClearedAt_overload >= 0",
            set: { state: "'STOPPED'", clearedSeen: 'faultClearedAt_overload' },
          },
        ],
      },
      golden: {
        stepMs: 100,
        durationMs: 2000,
        inputs: [
          { atMs: 0, set: { runCmd: true } },
          { atMs: 1000, faults: { overload: true } },
          { atMs: 1500, set: { runCmd: false }, faults: { overload: false } },
        ],
        expect: [
          { atMs: 0, values: { state: 'STARTING', runFb: false } },
          { atMs: 500, values: { state: 'RUNNING', runFb: true } },
          { atMs: 1000, values: { state: 'TRIPPED', runFb: false } },
          { atMs: 1500, values: { state: 'STOPPED', clearedSeen: 1500 } },
        ],
        hash: '0'.repeat(64),
      },
    };
    def.golden.hash = equipmentGoldenHash(def);
    const compiled = compileEquipmentModel(def);
    expect(compiled.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    if (compiled.model === undefined) throw new Error('compile fail');
    expect(runEquipmentGolden(compiled.model).pass).toBe(true);

    const instance = new EquipmentInstance(compiled.model);
    const step = instance.step({ runCmd: true }, new Set(), 100, 0);
    expect(step.ok).toBe(true);
    expect(step.values.state).toBe('STARTING');
  });

  it('ngữ nghĩa sai -> PRC-E008 (role output thiếu, set không phải state, trùng biến, preset treo)', () => {
    const base = demoValve();
    const cases: EquipmentModelDef[] = [
      {
        ...base,
        roles: [
          { name: 'openCmd', kind: 'DO', dataType: 'Bool' },
          { name: 'openLs', kind: 'DI', dataType: 'Bool' },
        ],
      },
      {
        ...base,
        step: { equations: [{ set: 'openCmd', expr: 'true' }] },
      },
      {
        ...base,
        params: [{ name: 'posPct', type: 'number', default: 0 }],
      },
      { ...base, presets: { bad: { fault: 'nope' } } },
      {
        ...base,
        step: { equations: [{ set: 'posPct', expr: "'text'" }] },
      },
    ];
    for (const def of cases) {
      const c = compileEquipmentModel(def);
      expect(c.model).toBeUndefined();
      expect(codes(c.diagnostics)).toContain('PRC-E008');
    }
  });

  it('validateEquipmentModelYaml: YAML độc alias -> PRC-E001', () => {
    const r = validateEquipmentModelYaml(
      'kind: equipmentModelDsl\nversion: 1\nid: &x demo\ntitle: *x\n',
      'equipment-models/demo.yaml',
    );
    expect(r.model).toBeUndefined();
    expect(codes(r.diagnostics)).toContain('PRC-E001');
  });
});

describe('validator nội dung pack', () => {
  const valveYaml = (): string => {
    const def = demoValve();
    // YAML tối thiểu tương đương demoValve qua JSON (YAML là superset JSON)
    return JSON.stringify(def);
  };

  it('pack DSL golden đạt -> không diagnostic lỗi; catalog tra cứu qua', () => {
    const diagnostics = validatePackProcessContent([
      { path: 'equipment-models/demo-valve.yaml', data: valveYaml() },
      {
        path: 'equipment-models/catalog.yaml',
        data: 'kind: equipmentCatalog\nversion: 1\nmodels:\n  - id: motor_dol\n',
      },
      {
        path: 'process/blocks.yaml',
        data: 'kind: processBlockCatalog\nversion: 1\nblocks:\n  - { id: Gain }\n  - { id: FirstOrderLag }\n',
      },
    ]);
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('thiếu golden -> PRC-E009; golden lệch -> PRC-E007; khối catalog lạ -> PRC-E002; kind lạ -> PRC-E001', () => {
    const noGolden = JSON.parse(valveYaml()) as Record<string, unknown>;
    delete noGolden.golden;
    const d1 = validatePackProcessContent([
      { path: 'equipment-models/x.yaml', data: JSON.stringify(noGolden) },
    ]);
    expect(codes(d1)).toContain('PRC-E009');

    const badGolden = JSON.parse(valveYaml()) as {
      golden: { expect: Array<{ values: Record<string, unknown> }> };
    };
    const first = badGolden.golden.expect[0];
    if (first !== undefined) first.values.posPct = 123;
    const d2 = validatePackProcessContent([
      { path: 'equipment-models/x.yaml', data: JSON.stringify(badGolden) },
    ]);
    expect(codes(d2)).toContain('PRC-E007');

    const d3 = validatePackProcessContent([
      {
        path: 'process/blocks.yaml',
        data: 'kind: processBlockCatalog\nversion: 1\nblocks:\n  - { id: PidController }\n',
      },
    ]);
    expect(codes(d3)).toContain('PRC-E002');

    const d4 = validatePackProcessContent([
      { path: 'equipment-models/x.yaml', data: 'kind: somethingElse\nversion: 1\n' },
    ]);
    expect(codes(d4)).toContain('PRC-E001');
  });

  it('file mô tả kind equipmentModel (P6.5.1) qua không cần golden; thiếu id -> PRC-E001', () => {
    const ok = validatePackProcessContent([
      {
        path: 'equipment-models/motor_dol.yaml',
        data: 'kind: equipmentModel\nid: motor_dol\nversion: 1.0.0\n',
      },
    ]);
    expect(ok.filter((d) => d.severity === 'error')).toEqual([]);
    const bad = validatePackProcessContent([
      { path: 'equipment-models/x.yaml', data: 'kind: equipmentModel\nversion: 1.0.0\n' },
    ]);
    expect(codes(bad)).toContain('PRC-E001');
  });

  it('process graph trong pack vòng đại số -> PRC-E010 chặn', () => {
    const diagnostics = validatePackProcessContent([
      {
        path: 'process/graph.yaml',
        data: [
          'kind: processGraph',
          'version: 1',
          'blocks:',
          '  - { id: a, type: Gain, in: b.out }',
          '  - { id: b, type: Gain, in: a.out }',
        ].join('\n'),
      },
    ]);
    expect(codes(diagnostics)).toContain('PRC-E010');
  });
});

describe('gate độc lập P6.5.2 — regression probe đối kháng', () => {
  function minimal(mut: (d: EquipmentModelDef) => void): EquipmentModelDef {
    const def: EquipmentModelDef = {
      kind: 'equipmentModelDsl',
      version: 1,
      id: 'probe_model',
      title: { vi: 'x', en: 'x' },
      roles: [
        { name: 'cmd', kind: 'DO', dataType: 'Bool' },
        { name: 'running', kind: 'DI', dataType: 'Bool', output: 'cmd' },
      ],
      observables: [{ key: 'obs', expr: '1' }],
      step: {},
      golden: {
        stepMs: 100, durationMs: 0,
        expect: [{ atMs: 0, values: { running: false } }],
        hash: '0'.repeat(64),
      },
    };
    mut(def);
    def.golden.hash = equipmentGoldenHash(def);
    return def;
  }

  it('golden expect values rỗng -> PRC-E007, không pass checked=0', () => {
    const def = minimal((d) => { d.golden.expect = [{ atMs: 0, values: {} }]; });
    const c = compileEquipmentModel(def);
    expect(c.model).toBeUndefined();
    expect(codes(c.diagnostics)).toContain('PRC-E007');
  });

  it('observable trùng role đầu ra -> PRC-E008 (không ghi đè values lặng)', () => {
    const def = minimal((d) => {
      d.observables = [{ key: 'running', expr: '999' }];
      d.golden.expect = [{ atMs: 0, values: { running: 999 } }];
    });
    const c = compileEquipmentModel(def);
    expect(c.model).toBeUndefined();
    expect(codes(c.diagnostics)).toContain('PRC-E008');
  });

  it('golden params vượt min/max đã khai -> PRC-E007', () => {
    const def = minimal((d) => {
      d.params = [{ name: 'rated', type: 'number', default: 10, min: 0, max: 20 }];
      d.observables = [{ key: 'obs', expr: 'rated' }];
      d.golden.params = { rated: 99999 };
      d.golden.expect = [{ atMs: 0, values: { obs: 99999 } }];
    });
    const c = compileEquipmentModel(def);
    expect(c.model).toBeUndefined();
    expect(codes(c.diagnostics)).toContain('PRC-E007');
  });

  it('trần công việc golden: 256 equation × 100k bước -> PRC-E006 khi compile', () => {
    const def = minimal((d) => {
      d.state = [{ name: 'n', type: 'number', init: 0 }];
      d.step = {
        equations: Array.from({ length: 256 }, (_, i) => ({
          set: 'n', expr: `n + ${String(i % 7)}`,
        })),
      };
      d.golden.stepMs = 1;
      d.golden.durationMs = 99_999;
      d.golden.expect = [{ atMs: 99_999, values: { running: false } }];
    });
    const c = compileEquipmentModel(def);
    expect(c.model).toBeUndefined();
    expect(codes(c.diagnostics)).toContain('PRC-E006');
  });

  it('instance step đầu vào NaN/sai kiểu -> ok=false; param override lạ ném rõ', () => {
    const c = compileEquipmentModel(minimal(() => undefined));
    const model = c.model;
    if (model === undefined) throw new Error('compile fail');
    const inst = new EquipmentInstance(model);
    const nan = inst.step({ cmd: Number.NaN }, new Set(), 100, 0);
    expect(nan.ok).toBe(false);
    expect(codes(nan.diagnostics)).toContain('PRC-E008');
    const wrong = inst.step({ cmd: 'yes' }, new Set(), 100, 0);
    expect(wrong.ok).toBe(false);
    expect(() => new EquipmentInstance(model, { khongCo: 1 })).toThrow(RangeError);
  });

  it('diagnostic PRC-E007 không nhúng kỳ vọng/thực tế (witness qua packs list)', () => {
    const def = minimal((d) => {
      d.golden.expect = [{ atMs: 0, values: { obs: 424242 } }];
    });
    const c = compileEquipmentModel(def);
    if (c.model === undefined) throw new Error('compile fail');
    const r = runEquipmentGolden(c.model);
    expect(r.pass).toBe(false);
    expect(r.mismatches[0]?.expected).toBe(424242);
    for (const d of r.diagnostics) expect(d.message).not.toContain('424242');
  });

  it('pack path hoa/backslash/dot-slash chứa DSL thiếu golden vẫn bị chặn PRC-E009', () => {
    const bad = 'kind: equipmentModelDsl\nversion: 1\nid: bad_model\n';
    for (const path of [
      'equipment-models/bad.YAML',
      'Equipment-Models/bad.yaml',
      'equipment-models\\bad.yaml',
      './equipment-models/bad.yaml',
    ]) {
      expect(codes(validatePackProcessContent([{ path, data: bad }])), path).toContain('PRC-E009');
    }
  });
});
