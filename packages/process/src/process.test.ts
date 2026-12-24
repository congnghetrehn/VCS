// Test engine đồ thị process — tính tay theo docs/plans/P6.5.2.md mục 3.
import { describe, expect, it } from 'vitest';
import type { ProcessGraphDef } from '@vcs/schemas';
import {
  ProcessEngine,
  compileProcessGraph,
  parseProcessGraphYaml,
  runProcessGraph,
} from './graph.js';

function compile(def: ProcessGraphDef) {
  const r = compileProcessGraph(def, 'plant/process.yaml');
  return r;
}
function runOk(def: ProcessGraphDef, opts?: Parameters<typeof runProcessGraph>[1]) {
  const c = compile(def);
  expect(c.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  if (c.graph === undefined) throw new Error('compile fail');
  const r = runProcessGraph(c.graph, opts);
  expect(r.ok).toBe(true);
  return r;
}
const codes = (ds: Array<{ code: string }>): string[] => ds.map((d) => d.code);

describe('khối đại số tính tay', () => {
  it('Gain/Bias/Sum/Product/Saturation/Splitter/Mixer/Switch/Lookup1D', () => {
    const r = runOk(
      {
        version: 1,
        blocks: [
          { id: 'g', type: 'Gain', in: '10', params: { k: 2.5 } },
          { id: 'b', type: 'Bias', in: 'g.out', params: { b: -5 } },
          { id: 's', type: 'Sum', in: { a: 'b.out', b: '30' } },
          { id: 'p', type: 'Product', in: { a: 's.out', b: '0.5' } },
          { id: 'sat', type: 'Saturation', in: 'p.out', params: { lo: 0, hi: 20 } },
          { id: 'sp', type: 'Splitter', in: 'sat.out', params: { ratio: 0.25 } },
          { id: 'mx', type: 'Mixer', in: { a: 'sp.out', b: 'sp.rest' } },
          { id: 'sw', type: 'Switch', in: { a: '1', b: 'mx.out', sel: '1' } },
          {
            id: 'lk', type: 'Lookup1D', in: 'sw.out',
            params: { table: [[0, 0], [10, 100], [20, 300]] },
          },
        ],
        outputs: [{ name: 'y', from: 'lk.out', unit: '-' }],
      },
      { durationMs: 0 },
    );
    // g=25, b=20, s=50, p=25, sat=20, sp=5/15, mx=20, sw=20, lk=300
    expect(r.samples[0]?.outputs.y).toBe(300);
    expect(r.samples[0]?.probe.sp).toBe(5);
  });

  it('PowerLawResistance dấu âm + bed hệ số; TemperatureMix; HeatExchanger', () => {
    const r = runOk(
      {
        version: 1,
        blocks: [
          { id: 'dp', type: 'PowerLawResistance', in: { flow: '-10', bed: '0.5' }, params: { k: 1.2, n: 2 } },
          {
            id: 'tm', type: 'TemperatureMix',
            in: { flowA: '30', tempA: '100', flowB: '10', tempB: '20' },
          },
          {
            id: 'hx', type: 'HeatExchangerEffectiveness',
            in: { hotIn: '200', coldIn: '50' }, params: { effectiveness: 0.8 },
          },
          {
            id: 'tm0', type: 'TemperatureMix',
            in: { flowA: '0', tempA: '100', flowB: '0', tempB: '20' },
          },
        ],
        outputs: [
          { name: 'dp', from: 'dp.out', unit: 'mbar' },
          { name: 'tm', from: 'tm.out', unit: 'degC' },
          { name: 'cold', from: 'hx.out', unit: 'degC' },
          { name: 'hot', from: 'hx.hotOut', unit: 'degC' },
          { name: 'tm0', from: 'tm0.out', unit: 'degC' },
        ],
      },
      { durationMs: 0 },
    );
    expect(r.samples[0]?.outputs.dp).toBe(-60); // 1.2 * -100 * 0.5
    expect(r.samples[0]?.outputs.tm).toBe(80); // (3000+200)/40
    expect(r.samples[0]?.outputs.cold).toBe(170); // 50+0.8*150
    expect(r.samples[0]?.outputs.hot).toBe(80); // 200-0.8*150
    expect(r.samples[0]?.outputs.tm0).toBe(60); // trung bình khi tổng dòng 0
  });

  it('Expr với cổng biến + params hằng + @EQ.obs ngoài', () => {
    const def: ProcessGraphDef = {
      version: 1,
      blocks: [
        {
          id: 'flow1', type: 'Expr', expr: '@FN01.speedPct/100 * q_nom + trim',
          in: { trim: '2' }, params: { q_nom: 60 },
        },
      ],
      outputs: [{ name: 'flow', from: 'flow1.out', unit: 'm3/h' }],
    };
    const c = compile(def);
    expect(codes(c.diagnostics)).toContain('PRC-W002');
    if (c.graph === undefined) throw new Error('compile fail');
    expect(c.graph.externalInputs).toEqual(['FN01.speedPct']);
    const r = runProcessGraph(c.graph, {
      durationMs: 0,
      inputs: { 'FN01.speedPct': 50 },
    });
    expect(r.ok).toBe(true);
    expect(r.samples[0]?.outputs.flow).toBe(32);
    // Thiếu đầu vào ngoài: lỗi rõ, không mặc định 0 lặng
    const missing = runProcessGraph(c.graph, { durationMs: 0 });
    expect(missing.ok).toBe(false);
    expect(codes(missing.diagnostics)).toContain('PRC-E002');
  });

  it('Expr cấm history/eng/$role -> PRC-E004', () => {
    for (const expr of ['prev(x)', 'eng(x)', '$FN01.runCmd', 'rose(x)']) {
      const c = compile({
        version: 1,
        blocks: [{ id: 'e', type: 'Expr', expr, in: { x: '1' } }],
      });
      expect(c.graph, expr).toBeUndefined();
      expect(codes(c.diagnostics), expr).toContain('PRC-E004');
    }
  });
});

describe('khối trạng thái tính tay', () => {
  it('FirstOrderLag tau=1 dt=0.1 bước 0->100: y(0.1s), y(1s) chính xác', () => {
    const r = runOk(
      {
        version: 1, stepMs: 100,
        blocks: [{ id: 'lag', type: 'FirstOrderLag', in: '100', params: { tau: 1 } }],
        outputs: [{ name: 'y', from: 'lag.out', unit: '%' }],
      },
      { durationMs: 1000 },
    );
    expect(r.samples).toHaveLength(11);
    expect(r.samples[0]?.outputs.y).toBeCloseTo(100 * (1 - Math.exp(-0.1)), 12);
    expect(r.samples[9]?.outputs.y).toBeCloseTo(100 * (1 - Math.exp(-1)), 10);
  });

  it('DeadTime delay=0.3 dt=0.1: init x3 rồi đầu vào trễ 3 bước', () => {
    const r = runOk(
      {
        version: 1, stepMs: 100,
        inputs: [{ name: 'x', unit: '-' }],
        blocks: [{ id: 'dt1', type: 'DeadTime', in: 'input:x', params: { delay: 0.3, init: -1 } }],
        outputs: [{ name: 'y', from: 'dt1.out', unit: '-' }],
      },
      {
        durationMs: 500,
        series: {
          x: [
            { atMs: 0, value: 0 }, { atMs: 100, value: 10 }, { atMs: 200, value: 20 },
            { atMs: 300, value: 30 }, { atMs: 400, value: 40 }, { atMs: 500, value: 50 },
          ],
        },
      },
    );
    expect(r.samples.map((s) => s.outputs.y)).toEqual([-1, -1, -1, 0, 10, 20]);
  });

  it('Integrator kẹp + reset; RateLimiter; Hysteresis; Derivative bước đầu 0', () => {
    const r = runOk(
      {
        version: 1, stepMs: 100,
        inputs: [{ name: 'rst', unit: '-', default: 0 }],
        blocks: [
          { id: 'int1', type: 'Integrator', in: { in: '10', reset: 'input:rst' }, params: { lo: 0, hi: 2.5, init: 0 } },
          { id: 'rl', type: 'RateLimiter', in: '100', params: { ratePerS: 50, init: 0 } },
          { id: 'hy', type: 'Hysteresis', in: 'rl.out', params: { on: 12, off: 8 } },
          { id: 'der', type: 'Derivative', in: 'rl.out', params: { tau: 0.5 } },
        ],
        outputs: [
          { name: 'i', from: 'int1.out', unit: '-' },
          { name: 'r', from: 'rl.out', unit: '-' },
          { name: 'h', from: 'hy.out', unit: '-' },
          { name: 'd', from: 'der.out', unit: '-' },
        ],
      },
      {
        durationMs: 400,
        series: { rst: [{ atMs: 0, value: 0 }, { atMs: 300, value: 1 }, { atMs: 400, value: 0 }] },
      },
    );
    // int: +1/bước kẹp 2.5, reset tại 300 -> 0, rồi 1
    expect(r.samples.map((s) => s.outputs.i)).toEqual([1, 2, 2.5, 0, 1]);
    // rl: +5/bước
    expect(r.samples.map((s) => s.outputs.r)).toEqual([5, 10, 15, 20, 25]);
    // hy nhận đầu ra rl bước trước (stateful->stateful explicit coupling,
    // plan mục 3.1): thấy 0,5,10,15,20 -> bật tại bước 3, giữ
    expect(r.samples.map((s) => s.outputs.h)).toEqual([0, 0, 0, 1, 1]);
    expect(r.samples[0]?.outputs.d).toBe(0);
    expect(r.samples[1]?.outputs.d).toBeGreaterThan(0);
  });

  it('SecondOrderLag zeta=1 hội tụ về đầu vào, không vọt lố đáng kể', () => {
    const r = runOk(
      {
        version: 1, stepMs: 10,
        blocks: [{ id: 'lag2', type: 'SecondOrderLag', in: '100', params: { tau: 0.5, zeta: 1 } }],
        outputs: [{ name: 'y', from: 'lag2.out', unit: '%' }],
      },
      { durationMs: 5000 },
    );
    const last = r.samples[r.samples.length - 1]?.outputs.y ?? 0;
    expect(last).toBeGreaterThan(99);
    expect(last).toBeLessThanOrEqual(100.01);
    const max = Math.max(...r.samples.map((s) => s.outputs.y ?? 0));
    expect(max).toBeLessThanOrEqual(100.01);
  });

  it('MassBalance t/h -> t, chạm capacity kẹp + PRC-W003 một lần', () => {
    const r = runOk(
      {
        version: 1, stepMs: 60_000,
        blocks: [
          {
            id: 'bed', type: 'MassBalance',
            in: { inflow: '60', outflow: '0' },
            params: { capacity: 40, init: 38 },
          },
        ],
        outputs: [
          { name: 'mass', from: 'bed.out', unit: 't' },
          { name: 'pct', from: 'bed.pct', unit: '%' },
        ],
      },
      { durationMs: 180_000 },
    );
    // +60 t/h * 60s = +1t/bước: 39, 40, kẹp 40, kẹp 40
    expect(r.samples.map((s) => s.outputs.mass)).toEqual([39, 40, 40, 40]);
    expect(r.samples[1]?.outputs.pct).toBe(100);
    expect(r.diagnostics.filter((d) => d.code === 'PRC-W003')).toHaveLength(1);
    expect(codes(r.diagnostics)).toContain('PRC-W001');
  });

  it('StateMachine một chuyển/bước theo input + stateTimeS', () => {
    const r = runOk(
      {
        version: 1, stepMs: 100,
        inputs: [{ name: 'x', unit: '-', default: 0 }],
        blocks: [
          {
            id: 'sm', type: 'StateMachine', in: 'input:x',
            params: {
              states: [
                { id: 'idle', output: 0, transitions: [{ when: 'input > 50', to: 'run' }] },
                { id: 'run', output: 100, transitions: [{ when: 'stateTimeS >= 0.3', to: 'idle' }] },
              ],
            },
          },
        ],
        outputs: [{ name: 'y', from: 'sm.out', unit: '-' }],
      },
      {
        durationMs: 600,
        series: { x: [{ atMs: 0, value: 0 }, { atMs: 100, value: 80 }, { atMs: 200, value: 0 }] },
      },
    );
    // t0 idle, t100 run (stateTime 0), 200:0.1, 300:0.2, 400:0.3 -> idle
    expect(r.samples.map((s) => s.outputs.y)).toEqual([0, 100, 100, 100, 0, 0, 0]);
  });
});

describe('vòng đại số PRC-E010 + vòng qua trạng thái', () => {
  it('vòng Gain->Sum->Gain đại số bị chặn liệt kê chu trình', () => {
    const c = compile({
      version: 1,
      blocks: [
        { id: 'a', type: 'Gain', in: 'b.out', params: { k: 0.5 } },
        { id: 'b', type: 'Sum', in: { a: 'a.out', b: '10' } },
      ],
    });
    expect(c.graph).toBeUndefined();
    const d = c.diagnostics.find((x) => x.code === 'PRC-E010');
    expect(d?.message).toContain('a');
    expect(d?.message).toContain('b');
  });

  it('tự vòng đại số E010; chèn FirstOrderLag vào vòng chạy hội tụ', () => {
    const self = compile({
      version: 1,
      blocks: [{ id: 'a', type: 'Gain', in: 'a.out' }],
    });
    expect(codes(self.diagnostics)).toContain('PRC-E010');

    const r = runOk(
      {
        version: 1, stepMs: 100,
        blocks: [
          { id: 'lag', type: 'FirstOrderLag', in: 'fb.out', params: { tau: 0.5 } },
          { id: 'fb', type: 'Sum', in: { a: '10', b: 'g.out' } },
          { id: 'g', type: 'Gain', in: 'lag.out', params: { k: -0.5 } },
        ],
        outputs: [{ name: 'y', from: 'lag.out', unit: '-' }],
      },
      { durationMs: 10_000 },
    );
    // Điểm cố định: y = 10 - 0.5y -> y = 6.666…
    const last = r.samples[r.samples.length - 1]?.outputs.y ?? 0;
    expect(last).toBeCloseTo(20 / 3, 3);
  });
});

describe('đơn vị PRC-E011', () => {
  it('output thiếu unit; Sum lệch đơn vị; output khai lệch suy được', () => {
    const missing = compile({
      version: 1,
      blocks: [{ id: 'a', type: 'Gain', in: '1' }],
      outputs: [{ name: 'y', from: 'a.out' }],
    });
    expect(codes(missing.diagnostics)).toContain('PRC-E011');

    const mismatch = compile({
      version: 1,
      inputs: [
        { name: 'p', unit: 'mbar' },
        { name: 'q', unit: 'bar' },
      ],
      blocks: [{ id: 's', type: 'Sum', in: { a: 'input:p', b: 'input:q' } }],
      outputs: [{ name: 'y', from: 's.out', unit: 'mbar' }],
    });
    expect(codes(mismatch.diagnostics)).toContain('PRC-E011');

    const declared = compile({
      version: 1,
      inputs: [{ name: 'p', unit: 'mbar' }],
      blocks: [{ id: 'g', type: 'Gain', in: 'input:p', params: { k: 0.001 } }],
      outputs: [{ name: 'y', from: 'g.out', unit: 'bar' }],
    });
    expect(codes(declared.diagnostics)).toContain('PRC-E011');
  });
});

describe('tham chiếu/params PRC-E002/E003', () => {
  it('trùng id, cổng lạ/thiếu, param lạ/range, $param treo, đầu ra treo', () => {
    const cases: Array<[ProcessGraphDef, string]> = [
      [{ version: 1, blocks: [{ id: 'a', type: 'Gain', in: '1' }, { id: 'a', type: 'Gain', in: '2' }] }, 'PRC-E002'],
      [{ version: 1, blocks: [{ id: 'a', type: 'Gain', in: 'nope.out' }] }, 'PRC-E002'],
      [{ version: 1, blocks: [{ id: 'a', type: 'Gain', in: { zz: '1' } }] }, 'PRC-E002'],
      [{ version: 1, blocks: [{ id: 'a', type: 'Sum', in: { a: '1' } }] }, 'PRC-E002'],
      [{ version: 1, blocks: [{ id: 'a', type: 'Gain', in: '1', params: { bogus: 1 } }] }, 'PRC-E003'],
      [{ version: 1, blocks: [{ id: 'a', type: 'FirstOrderLag', in: '1', params: { tau: 0 } }] }, 'PRC-E003'],
      [{ version: 1, blocks: [{ id: 'a', type: 'FirstOrderLag', in: '1', params: { tau: '$missing' } }] }, 'PRC-E003'],
      [{ version: 1, blocks: [{ id: 'a', type: 'Saturation', in: '1', params: { lo: 10, hi: 5 } }] }, 'PRC-E003'],
      [{ version: 1, blocks: [{ id: 'a', type: 'Lookup1D', in: '1', params: { table: [[0, 0], [0, 1]] } }] }, 'PRC-E003'],
      [
        {
          version: 1,
          blocks: [{ id: 'a', type: 'Gain', in: '1' }],
          outputs: [{ name: 'y', from: 'a.nope', unit: '-' }],
        },
        'PRC-E002',
      ],
    ];
    for (const [def, code] of cases) {
      const c = compile(def);
      expect(c.graph, JSON.stringify(def)).toBeUndefined();
      expect(codes(c.diagnostics), JSON.stringify(def)).toContain(code);
    }
  });

  it('params toàn cục + duration $tau_p như mẫu §11.1', () => {
    const r = runOk(
      {
        version: 1, stepMs: 1000,
        params: { k_bed: 1.2, n: 1.8, tau_p: '4s' },
        blocks: [
          { id: 'dp1', type: 'PowerLawResistance', in: { flow: '2', bed: '1' }, params: { k: '$k_bed', n: '$n' } },
          { id: 'p1', type: 'FirstOrderLag', in: 'dp1.out', params: { tau: '$tau_p' } },
        ],
        outputs: [{ name: 'underPressure1', from: 'p1.out', unit: 'mbar' }],
        links: [{ to: 'PT01.source', from: 'underPressure1', scale: 1, offset: 0 }],
      },
      { durationMs: 0 },
    );
    const dp = 1.2 * Math.pow(2, 1.8);
    expect(r.samples[0]?.outputs.underPressure1).toBeCloseTo(
      dp * (1 - Math.exp(-1 / 4)),
      12,
    );
  });
});

describe('seed/noise/snapshot/không rò trạng thái', () => {
  const noiseDef: ProcessGraphDef = {
    version: 1, stepMs: 100, seed: 42,
    blocks: [
      { id: 'n1', type: 'SeededNoise', params: { std: 1 } },
      { id: 'int1', type: 'Integrator', in: '1', params: { lo: -1000, hi: 1000 } },
    ],
    outputs: [
      { name: 'noise', from: 'n1.out', unit: '-' },
      { name: 'integ', from: 'int1.out', unit: '-' },
    ],
  };

  it('cùng seed cùng chuỗi, khác seed khác chuỗi; chạy lại không rò integrator', () => {
    const a = runOk(noiseDef, { durationMs: 2000 });
    const b = runOk(noiseDef, { durationMs: 2000 });
    expect(b.samples).toEqual(a.samples);
    const c = runOk(noiseDef, { durationMs: 2000, seed: 43 });
    expect(c.samples.map((s) => s.outputs.noise)).not.toEqual(
      a.samples.map((s) => s.outputs.noise),
    );
    // Integrator bắt đầu lại từ init mỗi lượt (không kế thừa lượt trước)
    expect(a.samples[0]?.outputs.integ).toBeCloseTo(0.1, 12);
    expect(b.samples[0]?.outputs.integ).toBeCloseTo(0.1, 12);
  });

  it('snapshot/restore giữa chừng cho chuỗi trùng khớp không snapshot', () => {
    const compiled = compile(noiseDef);
    if (compiled.graph === undefined) throw new Error('compile fail');
    const whole = new ProcessEngine(compiled.graph);
    const wholeOut: number[] = [];
    for (let i = 0; i < 20; i += 1) wholeOut.push(whole.step({}).outputs.noise ?? 0);

    const part = new ProcessEngine(compiled.graph);
    const partOut: number[] = [];
    for (let i = 0; i < 10; i += 1) partOut.push(part.step({}).outputs.noise ?? 0);
    const snap = part.snapshot();
    const restored = new ProcessEngine(compiled.graph);
    expect(restored.restore(snap)).toEqual([]);
    for (let i = 0; i < 10; i += 1) partOut.push(restored.step({}).outputs.noise ?? 0);
    expect(partOut).toEqual(wholeOut);
    // Snapshot JSON serializable
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
  });
});

describe('an toàn: overflow/trần/YAML độc', () => {
  it('overflow Product -> PRC-E005 dừng, mẫu trước giữ nguyên', () => {
    const c = compile({
      version: 1, stepMs: 100,
      inputs: [{ name: 'x', unit: '-' }],
      blocks: [{ id: 'p', type: 'Product', in: { a: 'input:x', b: 'input:x' } }],
      outputs: [{ name: 'y', from: 'p.out', unit: '-' }],
    });
    if (c.graph === undefined) throw new Error('compile fail');
    const r = runProcessGraph(c.graph, {
      durationMs: 200,
      series: { x: [{ atMs: 0, value: 2 }, { atMs: 100, value: 1e200 }] },
    });
    expect(r.ok).toBe(false);
    expect(codes(r.diagnostics)).toContain('PRC-E005');
    expect(r.samples).toHaveLength(1);
    expect(r.samples[0]?.outputs.y).toBe(4);
  });

  it('trần bước/khối×bước -> PRC-E006', () => {
    const c = compile({
      version: 1, stepMs: 1,
      blocks: [{ id: 'a', type: 'Gain', in: '1' }],
    });
    if (c.graph === undefined) throw new Error('compile fail');
    const r = runProcessGraph(c.graph, { durationMs: 200_000 });
    expect(r.ok).toBe(false);
    expect(codes(r.diagnostics)).toContain('PRC-E006');
  });

  it('YAML alias bomb/anchor/custom tag/trùng key/__proto__/.inf bị từ chối PRC-E001', () => {
    const cases = [
      'version: 1\nblocks: &b [{id: a, type: Gain, in: "1"}]\nother: *b\n',
      'version: 1\nblocks: [{id: a, type: Gain, in: !evil "1"}]\n',
      'version: 1\nversion: 1\nblocks: [{id: a, type: Gain, in: "1"}]\n',
      'version: 1\nblocks: [{id: a, type: Gain, in: "1", params: {__proto__: 1}}]\n',
      'version: 1\nparams: {k: .inf}\nblocks: [{id: a, type: Gain, in: "1"}]\n',
      'version: 1\nparams: {k: .nan}\nblocks: [{id: a, type: Gain, in: "1"}]\n',
      'version: 1\nblocks: [{id: a, type: Gain, in: "1", bogusKey: 2}]\n',
    ];
    for (const text of cases) {
      const r = parseProcessGraphYaml(text);
      expect(r.def, text).toBeUndefined();
      expect(codes(r.diagnostics), text).toContain('PRC-E001');
    }
  });

  it('YAML đồ thị mẫu §11.1 parse + compile đạt (W002 đầu vào ngoài)', () => {
    const text = [
      'kind: processGraphExample',
      'version: 1',
      'params: { k_bed: 1.2, n: 1.8, tau_p: "4s" }',
      'blocks:',
      '  - { id: flow1, type: Expr, expr: "@FN01.speedPct/100 * q_nom", params: { q_nom: 60 } }',
      '  - { id: bed1, type: MassBalance, in: { inflow: "@KILN.dischargeTph", outflow: "@GR1.transportTph" }, params: { capacity: 40, init: 12 } }',
      '  - { id: dp1, type: PowerLawResistance, in: { flow: flow1.out, bed: "1" }, params: { k: "$k_bed", n: "$n" } }',
      '  - { id: p1, type: FirstOrderLag, in: dp1.out, params: { tau: "$tau_p" } }',
      'outputs:',
      '  - { name: underPressure1, from: p1.out, unit: mbar }',
      'links:',
      '  - { to: "PT01.source", from: underPressure1, scale: 1, offset: 0 }',
    ].join('\n');
    const parsed = parseProcessGraphYaml(text, 'process/example.yaml');
    expect(parsed.def).toBeDefined();
    if (parsed.def === undefined) return;
    const c = compileProcessGraph(parsed.def, 'process/example.yaml');
    expect(c.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(c.graph?.externalInputs).toEqual([
      'FN01.speedPct',
      'GR1.transportTph',
      'KILN.dischargeTph',
    ]);
  });
});

describe('gate độc lập P6.5.2 — regression probe đối kháng', () => {
  it('input tên constructor thiếu giá trị -> PRC-E002, không rò Object.prototype thành 100 lặng', () => {
    const def = {
      version: 1 as const,
      inputs: [{ name: 'constructor', unit: '-' }],
      blocks: [
        { id: 'lk', type: 'Lookup1D' as const, in: 'input:constructor', params: { table: [[0, 0], [10, 100]] as Array<[number, number]> } },
      ],
      outputs: [{ name: 'y', from: 'lk.out', unit: '-' }],
    };
    const c = compile(def);
    if (c.graph === undefined) throw new Error('compile fail');
    const missing = runProcessGraph(c.graph, { durationMs: 0 });
    expect(missing.ok).toBe(false);
    expect(codes(missing.diagnostics)).toContain('PRC-E002');
    const provided = runProcessGraph(c.graph, {
      durationMs: 0,
      inputs: Object.fromEntries([['constructor', 5]]),
    });
    expect(provided.ok).toBe(true);
    expect(provided.samples[0]?.outputs.y).toBe(50);
  });

  it('NaN đầu vào ngoài vào Lookup/Hysteresis -> PRC-E005 dừng, không giữ/trả cuối bảng lặng', () => {
    const c = compile({
      version: 1,
      inputs: [{ name: 'x', unit: '-' }],
      blocks: [
        { id: 'lk', type: 'Lookup1D', in: 'input:x', params: { table: [[0, 0], [10, 100]] } },
        { id: 'h', type: 'Hysteresis', in: 'input:x', params: { on: 60, off: 40, init: true } },
      ],
      outputs: [{ name: 'y', from: 'lk.out', unit: '-' }],
    });
    if (c.graph === undefined) throw new Error('compile fail');
    const engine = new ProcessEngine(c.graph);
    const r = engine.step({ x: Number.NaN });
    expect(r.ok).toBe(false);
    expect(codes(r.diagnostics)).toContain('PRC-E005');
  });

  it('bước lỗi không commit trạng thái: retry không tích phân hai lần', () => {
    const c = compile({
      version: 1,
      stepMs: 1000,
      blocks: [
        { id: 'itg', type: 'Integrator', in: '10', params: { lo: 0, hi: 1000, init: 0 } },
        { id: 'big', type: 'Gain', in: 'itg.out', params: { k: 1e308 } },
      ],
      outputs: [{ name: 'y', from: 'itg.out', unit: '-' }],
    });
    if (c.graph === undefined) throw new Error('compile fail');
    const engine = new ProcessEngine(c.graph);
    expect(engine.step({}).ok).toBe(false);
    expect(engine.snapshot().blocks.itg?.y).toBe(0);
    expect(engine.step({}).ok).toBe(false);
    expect(engine.snapshot().blocks.itg?.y).toBe(0);
    expect(engine.snapshot().stepIndex).toBe(0);
  });

  it('MassBalance đơn vị suy từ inflow: t/h khai kg -> PRC-E011; kg/h khai kg đạt', () => {
    const mk = (flowUnit: string) => ({
      version: 1 as const,
      inputs: [
        { name: 'fin', unit: flowUnit, default: 36 },
        { name: 'fout', unit: flowUnit, default: 0 },
      ],
      blocks: [
        {
          id: 'mb', type: 'MassBalance' as const,
          in: { inflow: 'input:fin', outflow: 'input:fout' },
          params: { capacity: 40, init: 12 }, unit: 'kg',
        },
      ],
      outputs: [{ name: 'm', from: 'mb.out', unit: 'kg' }],
    });
    expect(codes(compile(mk('t/h')).diagnostics)).toContain('PRC-E011');
    const okRun = runOk(mk('kg/h'), { durationMs: 0 });
    expect(okRun.samples[0]?.outputs.m).toBeCloseTo(12.001, 9);
  });

  it('Expr lồng 900 ngoặc -> PRC-E004 diagnostic, không ném RangeError', () => {
    const c = compile({
      version: 1,
      blocks: [{ id: 'e', type: 'Expr', expr: `${'('.repeat(900)}1${')'.repeat(900)}` }],
      outputs: [{ name: 'y', from: 'e.out', unit: '-' }],
    });
    expect(c.graph).toBeUndefined();
    expect(codes(c.diagnostics)).toContain('PRC-E004');
  });

  it('seed ngoài miền -> PRC-E006; ProcessEngine seed NaN ném RangeError rõ', () => {
    const c = compile({
      version: 1,
      blocks: [{ id: 'n', type: 'SeededNoise', params: { std: 1, mean: 0 } }],
      outputs: [{ name: 'y', from: 'n.out', unit: '-' }],
    });
    if (c.graph === undefined) throw new Error('compile fail');
    for (const seed of [Number.NaN, -1, 1.5, 2 ** 40]) {
      const r = runProcessGraph(c.graph, { durationMs: 0, seed });
      expect(r.ok).toBe(false);
      expect(codes(r.diagnostics)).toContain('PRC-E006');
    }
    expect(() => new ProcessEngine(c.graph as never, { seed: Number.NaN })).toThrow(RangeError);
  });

  it('restore snapshot hỏng (stepIndex âm/stateId lạ) bị từ chối, engine giữ nguyên', () => {
    const c = compile({
      version: 1,
      blocks: [
        {
          id: 'sm', type: 'StateMachine', in: '0',
          params: {
            states: [
              { id: 'A', output: 1, transitions: [{ when: 'input > 0', to: 'B' }] },
              { id: 'B', output: 2 },
            ],
            initState: 'A',
          },
        },
      ],
      outputs: [{ name: 'y', from: 'sm.out', unit: '-' }],
    });
    if (c.graph === undefined) throw new Error('compile fail');
    const engine = new ProcessEngine(c.graph);
    const bad = engine.restore({
      stepIndex: -5, stepMs: 100, seed: 1,
      blocks: { sm: { stateId: 'NOPE', stateTimeS: 0, y: 999 } },
      outputs: { sm: { out: 999 } },
    });
    expect(codes(bad)).toContain('PRC-E002');
    const r = engine.step({});
    expect(r.ok).toBe(true);
    expect(r.tMs).toBe(0);
    expect(r.outputs.y).toBe(1);
  });

  it('series con trỏ: 10.000 điểm tại t=0 + điểm đổi giữa chừng cho giá trị đúng', () => {
    const c = compile({
      version: 1,
      stepMs: 1,
      inputs: [{ name: 'x', unit: '-' }],
      blocks: [{ id: 'g', type: 'Gain', in: 'input:x' }],
      outputs: [{ name: 'y', from: 'g.out', unit: '-' }],
    });
    if (c.graph === undefined) throw new Error('compile fail');
    const points = Array.from({ length: 10_000 }, () => ({ atMs: 0, value: 1 }));
    points.push({ atMs: 5000, value: 7 });
    const r = runProcessGraph(c.graph, { durationMs: 10_000, series: { x: points } });
    expect(r.ok).toBe(true);
    expect(r.samples.at(-1)?.outputs.y).toBe(7);
  });

  it('trần công việc chạy tính cả biểu thức dài -> PRC-E006 thay vì chặn hàng chục giây', () => {
    const expr = `x${'+x'.repeat(899)}`;
    const blocks: Array<Record<string, unknown>> = [{ id: 'src', type: 'Gain', in: '1' }];
    for (let i = 0; i < 10; i += 1) {
      blocks.push({ id: `e${String(i)}`, type: 'Expr', in: { x: 'src.out' }, expr });
    }
    const c = compile({
      version: 1, stepMs: 1,
      blocks: blocks as never,
      outputs: [{ name: 'y', from: 'e0.out', unit: '-' }],
    });
    if (c.graph === undefined) throw new Error('compile fail');
    const r = runProcessGraph(c.graph, { durationMs: 9999 });
    expect(r.ok).toBe(false);
    expect(codes(r.diagnostics)).toContain('PRC-E006');
  });

  it('DeadTime buffer dài (delay 5s/dt 10ms) ra đúng tại t=5000ms', () => {
    const r = runOk(
      {
        version: 1, stepMs: 10,
        blocks: [{ id: 'd', type: 'DeadTime', in: '7', params: { delay: 5, init: 0 } }],
        outputs: [{ name: 'y', from: 'd.out', unit: '-' }],
      },
      { durationMs: 6000 },
    );
    expect(r.samples.find((smp) => smp.tMs === 4990)?.outputs.y).toBe(0);
    expect(r.samples.find((smp) => smp.tMs === 5000)?.outputs.y).toBe(7);
  });
});
