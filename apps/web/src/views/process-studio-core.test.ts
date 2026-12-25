// Test logic thuần Model Studio canvas (P6.5.3 Q1,
// docs/plans/P6.5.3.md mục 3.1/6): nối cổng kiểm đơn vị ngay khi
// nối, xóa/nhân bản, params validate, undo/redo, auto-layout tất
// định, YAML emitter escape + giữ $param/duration/shadow/layout.
import { describe, expect, it } from 'vitest';
import type { ProcessBlockCatalogDto } from '@vcs/schemas';
import {
  addBlock,
  autoLayout,
  addDeclaredInput,
  addOutput,
  applyAutoLayout,
  connectPort,
  createHistory,
  duplicateBlock,
  emptyStudioDef,
  pushHistory,
  redoHistory,
  removeBlock,
  serializeProcessYaml,
  setBlockUnit,
  undoHistory,
  validateParamText,
  type StudioDef,
} from './process-studio-core.js';

const CATALOG: ProcessBlockCatalogDto[] = [
  {
    type: 'Gain', inputs: ['in'], optionalInputs: [], outputs: ['out'], stateful: false,
    description: 'y=k*x',
    params: [{ name: 'k', kind: 'number', default: 1 }],
  },
  {
    type: 'Sum', inputs: ['a', 'b'], optionalInputs: [], outputs: ['out'], stateful: false,
    description: 'y=a+b', params: [],
  },
  {
    type: 'FirstOrderLag', inputs: ['in'], optionalInputs: [], outputs: ['out'], stateful: true,
    description: 'lag',
    params: [
      { name: 'tau', kind: 'number', default: 1, min: 0, exclusiveMin: true, duration: true },
      { name: 'init', kind: 'number', default: 0 },
    ],
  },
  {
    type: 'Saturation', inputs: ['in'], optionalInputs: [], outputs: ['out'], stateful: false,
    description: 'clamp',
    params: [
      { name: 'lo', kind: 'number', default: 0 },
      { name: 'hi', kind: 'number', default: 100 },
    ],
  },
  {
    type: 'Lookup1D', inputs: ['in'], optionalInputs: [], outputs: ['out'], stateful: false,
    description: 'lookup',
    params: [{ name: 'table', kind: 'table', default: [[0, 0], [100, 100]] }],
  },
  {
    type: 'Hysteresis', inputs: ['in'], optionalInputs: [], outputs: ['out'], stateful: true,
    description: 'hyst',
    params: [
      { name: 'on', kind: 'number', default: 60 },
      { name: 'off', kind: 'number', default: 40 },
      { name: 'init', kind: 'boolean', default: false },
    ],
  },
  {
    type: 'Expr', inputs: [], optionalInputs: [], outputs: ['out'], stateful: false,
    description: 'expr', params: [{ name: 'expr', kind: 'expr' }],
  },
  {
    type: 'StateMachine', inputs: ['in'], optionalInputs: [], outputs: ['out'], stateful: true,
    description: 'sm',
    params: [
      { name: 'states', kind: 'states', required: true },
      { name: 'initState', kind: 'expr' },
    ],
  },
];

function baseDef(): StudioDef {
  return {
    version: 1,
    stepMs: 100,
    inputs: [
      { name: 'feed', unit: 'mbar' },
      { name: 'flow', unit: 't/h' },
    ],
    blocks: [
      { id: 'g1', type: 'Gain', in: 'input:feed', params: { k: 2 }, unit: 'mbar' },
      { id: 'g2', type: 'Gain', in: 'input:flow', params: { k: 1 }, unit: 't/h' },
      { id: 'sum1', type: 'Sum', in: { a: 'g1.out' } },
    ],
    outputs: [{ name: 'pressure', from: 'sum1.out', unit: 'mbar' }],
    layout: { blocks: { g1: { x: 40, y: 40 }, g2: { x: 40, y: 190 }, sum1: { x: 280, y: 40 } } },
  };
}

const UNITS = { g1: { out: 'mbar' }, g2: { out: 't/h' }, sum1: { out: 'mbar' } };

describe('nối cổng kiểm đơn vị ngay khi nối', () => {
  it('cặp Sum lệch đơn vị bị từ chối, def không đổi; cùng đơn vị nối được', () => {
    const def = baseDef();
    const bad = connectPort(def, CATALOG, UNITS, 'g2', 'out', 'sum1', 'b');
    expect(bad).toEqual({ ok: false, reason: 'unit', fromUnit: 't/h', toUnit: 'mbar' });
    const good = connectPort(def, CATALOG, UNITS, 'g1', 'out', 'sum1', 'b');
    expect(good.ok).toBe(true);
    if (good.ok) {
      expect(good.def.blocks.find((b) => b.id === 'sum1')?.in).toEqual({
        a: 'g1.out',
        b: 'g1.out',
      });
    }
    // Def gốc không bị sửa (pure).
    expect(def.blocks.find((b) => b.id === 'sum1')?.in).toEqual({ a: 'g1.out' });
  });

  it('khối giữ đơn vị lệch unit khai bị từ chối; chưa biết đơn vị cho nối', () => {
    const def = baseDef();
    const bad = connectPort(def, CATALOG, UNITS, 'g2', 'out', 'g1', 'in');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.reason).toBe('unit');
    const unknown = connectPort(def, CATALOG, {}, 'g2', 'out', 'sum1', 'b');
    expect(unknown.ok).toBe(true);
    expect(connectPort(def, CATALOG, UNITS, 'g1', 'nope', 'sum1', 'b')).toEqual({
      ok: false,
      reason: 'port',
    });
    expect(connectPort(def, CATALOG, UNITS, 'g1', 'out', 'sum1', 'nope')).toEqual({
      ok: false,
      reason: 'port',
    });
  });
});

describe('thêm/xóa/nhân bản khối', () => {
  it('addBlock id không trùng + params mặc định; Expr/StateMachine khởi tạo hợp lệ', () => {
    const def = baseDef();
    const added = addBlock(def, CATALOG, 'Gain', { x: 520, y: 40 });
    expect(added.id).toBe('gain1');
    expect(added.def.blocks.find((b) => b.id === 'gain1')?.params).toEqual({ k: 1 });
    expect(added.def.layout?.blocks['gain1']).toEqual({ x: 520, y: 40 });
    const expr = addBlock(def, CATALOG, 'Expr', { x: 0, y: 0 });
    expect(expr.def.blocks.find((b) => b.id === expr.id)?.expr).toBe('0');
    const sm = addBlock(def, CATALOG, 'StateMachine', { x: 0, y: 0 });
    expect(sm.def.blocks.find((b) => b.id === sm.id)?.params?.['states']).toEqual([
      { id: 'S1', output: 0, transitions: [] },
    ]);
  });

  it('removeBlock gỡ nối/output/layout/link liên quan; duplicate sao chép + id mới', () => {
    const def: StudioDef = {
      ...baseDef(),
      links: [{ to: 'PT01.source', from: 'pressure' }],
      shadow: {
        inputs: [{ name: 'feed', source: { kind: 'tag', tag: 'FT01' }, unit: 'mbar' }],
        alarms: [{ id: 'a1', target: 'pressure', op: 'gt', threshold: 1 }],
        trend: { probe: ['sum1', 'g1'] },
      },
    };
    const removed = removeBlock(def, CATALOG, 'sum1');
    expect(removed.blocks.map((b) => b.id)).toEqual(['g1', 'g2']);
    expect(removed.outputs).toBeUndefined();
    expect(removed.links).toBeUndefined();
    expect(removed.layout?.blocks['sum1']).toBeUndefined();
    expect(removed.shadow?.alarms).toEqual([]);
    expect(removed.shadow?.trend?.probe).toEqual(['g1']);

    const dup = duplicateBlock(def, 'g1');
    expect(dup?.id).toBe('gain1');
    const copy = dup?.def.blocks.find((b) => b.id === 'gain1');
    expect(copy?.params).toEqual({ k: 2 });
    expect(copy?.in).toBe('input:feed');
    expect(dup?.def.layout?.blocks['gain1']).toEqual({ x: 72, y: 72 });
  });

  it('addOutput/addDeclaredInput validate tên/đơn vị/trùng; setBlockUnit regex', () => {
    const def = baseDef();
    expect(addOutput(def, 'pressure', 'g1.out', 'mbar')).toBeUndefined();
    expect(addOutput(def, '1bad', 'g1.out', 'mbar')).toBeUndefined();
    expect(addOutput(def, 'p2', 'g1.out', 'mbar')?.outputs).toHaveLength(2);
    expect(addDeclaredInput(def, 'feed', 'mbar')).toBeUndefined();
    expect(addDeclaredInput(def, 'temp', '°C')?.inputs).toHaveLength(3);
    expect(setBlockUnit(def, 'g1', 'mbar; rm -rf')).toBeUndefined();
    expect(setBlockUnit(def, 'g1', '')?.blocks[0]?.unit).toBeUndefined();
  });
});

describe('params validate', () => {
  const tau = CATALOG[2]?.params[0] as ProcessBlockCatalogDto['params'][number];
  const k = CATALOG[0]?.params[0] as ProcessBlockCatalogDto['params'][number];

  it('số hữu hạn/range/duration/$param; NaN/Infinity/chữ bị từ chối', () => {
    expect(validateParamText(k, '2.5')).toEqual({ value: 2.5 });
    expect(validateParamText(k, '$k_bed')).toEqual({ value: '$k_bed' });
    expect(validateParamText(k, 'NaN').error).toBe('finite');
    expect(validateParamText(k, 'Infinity').error).toBe('finite');
    expect(validateParamText(k, '').error).toBe('finite');
    expect(validateParamText(tau, '4s')).toEqual({ value: '4s' });
    expect(validateParamText(tau, '500ms')).toEqual({ value: '500ms' });
    expect(validateParamText(tau, '0').error).toBe('range');
    expect(validateParamText(tau, '-1').error).toBe('range');
    expect(validateParamText(tau, '4x').error).toBe('duration');
  });

  it('boolean/bảng Lookup1D/states/expr', () => {
    const init = CATALOG[5]?.params[2] as ProcessBlockCatalogDto['params'][number];
    expect(validateParamText(init, 'true')).toEqual({ value: true });
    expect(validateParamText(init, 'yes').error).toBe('boolean');
    const table = CATALOG[4]?.params[0] as ProcessBlockCatalogDto['params'][number];
    expect(validateParamText(table, '[[0,0],[10,5]]')).toEqual({
      value: [
        [0, 0],
        [10, 5],
      ],
    });
    expect(validateParamText(table, '[[10,5],[0,0]]').error).toBe('table');
    expect(validateParamText(table, '[[0,0]]').error).toBe('table');
    expect(validateParamText(table, 'không phải json').error).toBe('table');
    const states = CATALOG[7]?.params[0] as ProcessBlockCatalogDto['params'][number];
    expect(
      validateParamText(states, '[{"id":"S1","output":0,"transitions":[{"when":"input>1","to":"S1"}]}]')
        .value,
    ).toBeTruthy();
    expect(validateParamText(states, '[{"id":"1bad","output":0}]').error).toBe('states');
    const expr = CATALOG[6]?.params[0] as ProcessBlockCatalogDto['params'][number];
    expect(validateParamText(expr, 'a * 2')).toEqual({ value: 'a * 2' });
    expect(validateParamText(expr, '').error).toBe('expr');
  });
});

describe('undo/redo + auto-layout', () => {
  it('undo/redo ngăn xếp, sửa mới xóa redo, trần 100', () => {
    let history = createHistory(baseDef());
    const v2 = addBlock(history.present, CATALOG, 'Gain', { x: 0, y: 0 }).def;
    history = pushHistory(history, v2);
    expect(history.present.blocks).toHaveLength(4);
    history = undoHistory(history);
    expect(history.present.blocks).toHaveLength(3);
    history = redoHistory(history);
    expect(history.present.blocks).toHaveLength(4);
    history = undoHistory(history);
    history = pushHistory(history, removeBlock(history.present, CATALOG, 'g2'));
    expect(history.future).toEqual([]);
    expect(redoHistory(history).present.blocks).toHaveLength(2);

    let capped = createHistory(emptyStudioDef());
    for (let i = 0; i < 150; i += 1) {
      capped = pushHistory(capped, { ...capped.present, seed: i });
    }
    expect(capped.past.length).toBeLessThanOrEqual(100);
  });

  it('auto-layout phân lớp theo đường dài nhất, tất định', () => {
    const def = baseDef();
    const laid = applyAutoLayout(def, CATALOG);
    expect(laid.layout?.blocks['g1']).toEqual({ x: 40, y: 40 });
    expect(laid.layout?.blocks['g2']).toEqual({ x: 40, y: 190 });
    expect(laid.layout?.blocks['sum1']).toEqual({ x: 280, y: 40 });
    expect(applyAutoLayout(def, CATALOG).layout).toEqual(laid.layout);
  });
});

describe('serializeProcessYaml', () => {
  it('giữ $param/duration/shadow/layout, escape chuỗi độc, thứ tự trường cố định', () => {
    const def: StudioDef = {
      kind: 'processGraph',
      version: 1,
      title: { vi: '<script>alert(1)</script>', en: '=cmd "x"\ndòng hai' },
      note: 'ghi chú \\ "độc"',
      stepMs: 100,
      seed: 7,
      params: { k_bed: 1.2, tau_p: '4s' },
      inputs: [{ name: 'feed', unit: 'mbar' }],
      blocks: [
        { id: 'g1', type: 'Gain', in: 'input:feed', params: { k: '$k_bed' }, unit: 'mbar' },
        { id: 'lag1', type: 'FirstOrderLag', in: 'g1.out', params: { tau: '$tau_p' } },
      ],
      outputs: [{ name: 'pressure', from: 'lag1.out', unit: 'mbar' }],
      links: [{ to: 'PT01.source', from: 'pressure', scale: 1, offset: 0 }],
      shadow: {
        enabled: true,
        inputs: [{ name: 'feed', source: { kind: 'tag', tag: 'FT01_PV' }, unit: 'mbar' }],
        alarms: [{ id: 'p_high', target: 'pressure', op: 'gt', threshold: 30 }],
        trend: { probe: ['lag1', 'pressure'], maxPoints: 600 },
      },
      layout: { blocks: { g1: { x: 40, y: 40 }, lag1: { x: 280, y: 40 } } },
    };
    const yaml = serializeProcessYaml(def);
    expect(yaml).toContain('k: "$k_bed"');
    expect(yaml).toContain('tau: "$tau_p"');
    expect(yaml).toContain('tau_p: "4s"');
    expect(yaml).toContain('"<script>alert(1)</script>"');
    expect(yaml).toContain('"=cmd \\"x\\"\\ndòng hai"');
    expect(yaml).not.toContain('\ndòng hai');
    expect(yaml).toContain('shadow:');
    expect(yaml).toContain('source: { kind: "tag", tag: "FT01_PV" }');
    expect(yaml).toContain('layout: { blocks: { g1: { x: 40, y: 40 }, lag1: { x: 280, y: 40 } } }');
    expect(yaml.indexOf('blocks:')).toBeLessThan(yaml.indexOf('outputs:'));
    expect(yaml.endsWith('\n')).toBe(true);
    // Tất định: serialize hai lần trùng từng byte.
    expect(serializeProcessYaml(def)).toBe(yaml);
  });

  it('số không hữu hạn trong def -> ném lỗi tường minh, không ghi YAML hỏng', () => {
    const def = baseDef();
    const bad: StudioDef = {
      ...def,
      blocks: [{ id: 'g1', type: 'Gain', in: '1', params: { k: Number.NaN } }],
    };
    expect(() => serializeProcessYaml(bad)).toThrow(/không hữu hạn/);
  });

  it('gate P6.5.3: tọa độ NaN/khổng lồ/biên duplicate/auto-layout 500 khối trong trần layout', () => {
    const def = baseDef();
    const added = addBlock(def, CATALOG, 'Gain', { x: Number.NaN, y: 1e12 });
    const addedPos = added.def.layout?.blocks[added.id];
    expect(Number.isFinite(addedPos?.x)).toBe(true);
    expect(addedPos?.y).toBe(100_000);
    expect(() => serializeProcessYaml(added.def)).not.toThrow();

    const edge: StudioDef = {
      ...baseDef(),
      layout: { blocks: { g1: { x: 100_000, y: 100_000 } } },
    };
    const dup = duplicateBlock(edge, 'g1');
    const dupPos = dup?.def.layout?.blocks[dup.id];
    expect(Math.abs(dupPos?.x ?? 0)).toBeLessThanOrEqual(100_000);
    expect(Math.abs(dupPos?.y ?? 0)).toBeLessThanOrEqual(100_000);

    const chain: StudioDef = {
      version: 1,
      inputs: [{ name: 'feed', unit: 'mbar' }],
      blocks: [{ id: 'b0', type: 'Gain', in: 'input:feed', unit: 'mbar' }],
    };
    for (let i = 1; i < 500; i += 1) {
      chain.blocks.push({ id: `b${String(i)}`, type: 'Gain', in: `b${String(i - 1)}.out` });
    }
    for (const pos of Object.values(autoLayout(chain, CATALOG))) {
      expect(Math.abs(pos.x)).toBeLessThanOrEqual(100_000);
      expect(Math.abs(pos.y)).toBeLessThanOrEqual(100_000);
    }
  });
});
