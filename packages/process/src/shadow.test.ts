// Test shadow read-only lõi + layout canvas compile (P6.5.3 Q1/Q2,
// docs/plans/P6.5.3.md mục 3.1–3.2): binding tồn tại/đơn vị
// PRC-E012/E011, alarm hysteresis tính tay, layout không đổi mẫu.
import { describe, expect, it } from 'vitest';
import type { ProcessGraphDef } from '@vcs/schemas';
import { compileProcessGraph, runProcessGraph } from './graph.js';
import {
  evaluateShadowAlarm,
  resolveShadowTarget,
  shadowTargetUnit,
  validateShadowBindings,
  type ShadowCatalog,
} from './shadow.js';

const CATALOG: ShadowCatalog = {
  tags: [
    { name: 'FT01_PV', unit: 't/h', kind: 'number' },
    { name: 'FT01_KGH', unit: 'kg/h', kind: 'number' },
    { name: 'NAME1', kind: 'string' },
    { name: 'RUN_FB', kind: 'bool' },
  ],
  equipment: [
    {
      id: 'FN01',
      observables: [{ key: 'speedPct', unit: '%' }],
      roles: [{ name: 'source', unit: '%' }],
    },
    {
      id: 'PT01',
      observables: [{ key: 'value', unit: 'mbar' }],
      roles: [
        { name: 'source', unit: 't/h' },
        { name: 'pressureFb', unit: 'mbar' },
      ],
    },
  ],
};

function shadowDef(patch?: Partial<ProcessGraphDef>): ProcessGraphDef {
  return {
    version: 1,
    stepMs: 100,
    inputs: [{ name: 'feed', unit: 't/h' }],
    blocks: [
      { id: 'g1', type: 'Gain', in: 'input:feed', params: { k: 2 }, unit: 't/h' },
      { id: 'spd', type: 'Gain', in: '@FN01.speedPct', params: { k: 1 }, unit: '%' },
    ],
    outputs: [
      { name: 'y', from: 'g1.out', unit: 't/h' },
      { name: 'speed', from: 'spd.out', unit: '%' },
    ],
    links: [{ to: 'PT01.source', from: 'y', scale: 1, offset: 0 }],
    shadow: {
      enabled: true,
      inputs: [
        { name: 'feed', source: { kind: 'tag', tag: 'FT01_PV' }, unit: 't/h' },
        {
          name: 'FN01.speedPct',
          source: { kind: 'equipment', equipment: 'FN01', observable: 'speedPct' },
          unit: '%',
        },
      ],
      alarms: [{ id: 'y_high', target: 'y', op: 'gt', threshold: 12, hysteresis: 0.5 }],
      trend: { probe: ['g1', 'y', 'speed'] },
    },
    ...patch,
  };
}

function compileOk(def: ProcessGraphDef) {
  const r = compileProcessGraph(def, 'plant/process.yaml');
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  if (r.graph === undefined) throw new Error('compile fail');
  return r.graph;
}

const codes = (ds: Array<{ code: string }>): string[] => ds.map((d) => d.code);

describe('validateShadowBindings', () => {
  it('binding tag/thiết bị + link đúng tồn tại/đơn vị: không diagnostic', () => {
    expect(validateShadowBindings(compileOk(shadowDef()), CATALOG)).toEqual([]);
  });

  it('vắng shadow hoặc enabled:false: không kiểm binding/link (hành vi cũ P6.5.2)', () => {
    const noShadow = shadowDef();
    delete noShadow.shadow;
    noShadow.links = [{ to: 'XX99.source', from: 'y' }];
    expect(validateShadowBindings(compileOk(noShadow), CATALOG)).toEqual([]);
    const disabled = shadowDef({
      shadow: { enabled: false, inputs: [{ name: 'feed', source: { kind: 'tag', tag: 'NOPE' }, unit: 't/h' }] },
    });
    expect(validateShadowBindings(compileOk(disabled), CATALOG)).toEqual([]);
  });

  it('nguồn không tồn tại / tag String / thiết bị-observable lạ: PRC-E012', () => {
    const cases: ProcessGraphDef[] = [
      shadowDef({
        shadow: {
          inputs: [
            { name: 'feed', source: { kind: 'tag', tag: 'NOPE' }, unit: 't/h' },
            { name: 'FN01.speedPct', source: { kind: 'equipment', equipment: 'FN01', observable: 'speedPct' }, unit: '%' },
          ],
        },
      }),
      shadowDef({
        shadow: {
          inputs: [
            { name: 'feed', source: { kind: 'tag', tag: 'NAME1' }, unit: 't/h' },
            { name: 'FN01.speedPct', source: { kind: 'equipment', equipment: 'FN01', observable: 'speedPct' }, unit: '%' },
          ],
        },
      }),
      shadowDef({
        shadow: {
          inputs: [
            { name: 'feed', source: { kind: 'tag', tag: 'FT01_PV' }, unit: 't/h' },
            { name: 'FN01.speedPct', source: { kind: 'equipment', equipment: 'FN99', observable: 'speedPct' }, unit: '%' },
          ],
        },
      }),
      shadowDef({
        shadow: {
          inputs: [
            { name: 'feed', source: { kind: 'tag', tag: 'FT01_PV' }, unit: 't/h' },
            { name: 'FN01.speedPct', source: { kind: 'equipment', equipment: 'FN01', observable: 'nope' }, unit: '%' },
          ],
        },
      }),
    ];
    for (const def of cases) {
      expect(codes(validateShadowBindings(compileOk(def), CATALOG))).toContain('PRC-E012');
    }
  });

  it('đơn vị lệch tag/observable/link role: PRC-E011; khai lệch đầu vào khai: E011', () => {
    const tagUnit = shadowDef({
      shadow: {
        inputs: [
          { name: 'feed', source: { kind: 'tag', tag: 'FT01_KGH' }, unit: 't/h' },
          { name: 'FN01.speedPct', source: { kind: 'equipment', equipment: 'FN01', observable: 'speedPct' }, unit: '%' },
        ],
      },
    });
    expect(codes(validateShadowBindings(compileOk(tagUnit), CATALOG))).toContain('PRC-E011');

    const declaredUnit = shadowDef({
      shadow: {
        inputs: [
          { name: 'feed', source: { kind: 'tag', tag: 'FT01_KGH' }, unit: 'kg/h' },
          { name: 'FN01.speedPct', source: { kind: 'equipment', equipment: 'FN01', observable: 'speedPct' }, unit: '%' },
        ],
      },
    });
    expect(codes(validateShadowBindings(compileOk(declaredUnit), CATALOG))).toContain('PRC-E011');

    const linkUnit = shadowDef({ links: [{ to: 'PT01.pressureFb', from: 'y' }] });
    expect(codes(validateShadowBindings(compileOk(linkUnit), CATALOG))).toContain('PRC-E011');
  });

  it('thiếu binding / trùng binding / binding tên lạ / link đích lạ: PRC-E012', () => {
    const missing = shadowDef({
      shadow: { inputs: [{ name: 'feed', source: { kind: 'tag', tag: 'FT01_PV' }, unit: 't/h' }] },
    });
    const missingDiags = validateShadowBindings(compileOk(missing), CATALOG);
    expect(codes(missingDiags)).toContain('PRC-E012');
    expect(missingDiags.map((d) => d.message).join(' ')).toContain('FN01.speedPct');

    const dup = shadowDef({
      shadow: {
        inputs: [
          { name: 'feed', source: { kind: 'tag', tag: 'FT01_PV' }, unit: 't/h' },
          { name: 'feed', source: { kind: 'tag', tag: 'FT01_PV' }, unit: 't/h' },
          { name: 'FN01.speedPct', source: { kind: 'equipment', equipment: 'FN01', observable: 'speedPct' }, unit: '%' },
        ],
      },
    });
    expect(codes(validateShadowBindings(compileOk(dup), CATALOG))).toContain('PRC-E012');

    const unknownName = shadowDef({
      shadow: {
        inputs: [
          { name: 'feed', source: { kind: 'tag', tag: 'FT01_PV' }, unit: 't/h' },
          { name: 'FN01.speedPct', source: { kind: 'equipment', equipment: 'FN01', observable: 'speedPct' }, unit: '%' },
          { name: 'bogus', source: { kind: 'tag', tag: 'FT01_PV' }, unit: 't/h' },
        ],
      },
    });
    expect(codes(validateShadowBindings(compileOk(unknownName), CATALOG))).toContain('PRC-E012');

    for (const to of ['XX99.source', 'PT01.nope']) {
      const badLink = shadowDef({ links: [{ to, from: 'y' }] });
      expect(codes(validateShadowBindings(compileOk(badLink), CATALOG))).toContain('PRC-E012');
    }
    const dupLink = shadowDef({
      links: [
        { to: 'PT01.source', from: 'y' },
        { to: 'PT01.source', from: 'speed' },
      ],
    });
    expect(codes(validateShadowBindings(compileOk(dupLink), CATALOG))).toContain('PRC-E012');
  });

  it('alarm/trend target lạ + trùng id alarm: PRC-E012', () => {
    const def = shadowDef({
      shadow: {
        inputs: [
          { name: 'feed', source: { kind: 'tag', tag: 'FT01_PV' }, unit: 't/h' },
          { name: 'FN01.speedPct', source: { kind: 'equipment', equipment: 'FN01', observable: 'speedPct' }, unit: '%' },
        ],
        alarms: [
          { id: 'a1', target: 'nope', op: 'gt', threshold: 1 },
          { id: 'a1', target: 'y', op: 'lt', threshold: 1 },
        ],
        trend: { probe: ['g1', 'g1', 'nope.out'] },
      },
    });
    const found = codes(validateShadowBindings(compileOk(def), CATALOG));
    expect(found.filter((c) => c === 'PRC-E012').length).toBeGreaterThanOrEqual(3);
  });
});

describe('alarm gợi ý hysteresis tính tay', () => {
  it('gt threshold=12 hyst=0.5: bật >12, giữ tới <=11.5 mới tắt', () => {
    const def = { id: 'a', target: 'y', op: 'gt' as const, threshold: 12, hysteresis: 0.5 };
    let s = evaluateShadowAlarm(def, 12, { active: false }, 0);
    expect(s.active).toBe(false);
    s = evaluateShadowAlarm(def, 12.1, s, 100);
    expect(s).toEqual({ active: true, sinceMs: 100 });
    s = evaluateShadowAlarm(def, 11.6, s, 200);
    expect(s).toEqual({ active: true, sinceMs: 100 });
    s = evaluateShadowAlarm(def, 11.5, s, 300);
    expect(s.active).toBe(false);
    // NaN giữ trạng thái, không bật/tắt lặng.
    expect(evaluateShadowAlarm(def, Number.NaN, { active: true, sinceMs: 5 }, 400)).toEqual({
      active: true,
      sinceMs: 5,
    });
  });

  it('lt threshold=2 hyst=0.5: bật <2, tắt >=2.5; gte/lte biên khớp', () => {
    const lt = { id: 'a', target: 'y', op: 'lt' as const, threshold: 2, hysteresis: 0.5 };
    let s = evaluateShadowAlarm(lt, 1.9, { active: false }, 0);
    expect(s.active).toBe(true);
    s = evaluateShadowAlarm(lt, 2.4, s, 100);
    expect(s.active).toBe(true);
    s = evaluateShadowAlarm(lt, 2.5, s, 200);
    expect(s.active).toBe(false);
    expect(
      evaluateShadowAlarm({ id: 'a', target: 'y', op: 'gte', threshold: 2 }, 2, { active: false }, 0).active,
    ).toBe(true);
    expect(
      evaluateShadowAlarm({ id: 'a', target: 'y', op: 'lte', threshold: 2 }, 2, { active: false }, 0).active,
    ).toBe(true);
  });
});

describe('resolveShadowTarget + đơn vị', () => {
  it('output thắng blockId trùng tên; blockId/block.output; lạ undefined', () => {
    const graph = compileOk(shadowDef());
    expect(resolveShadowTarget(graph, 'y')).toEqual({ kind: 'output', name: 'y' });
    expect(resolveShadowTarget(graph, 'g1')).toEqual({ kind: 'block', blockId: 'g1', output: 'out' });
    expect(resolveShadowTarget(graph, 'g1.out')).toEqual({ kind: 'block', blockId: 'g1', output: 'out' });
    expect(resolveShadowTarget(graph, 'g1.nope')).toBeUndefined();
    expect(resolveShadowTarget(graph, 'nope')).toBeUndefined();
    expect(shadowTargetUnit(graph, 'y')).toBe('t/h');
    expect(shadowTargetUnit(graph, 'spd')).toBe('%');
  });
});

describe('layout canvas compile (P6.5.3 Q1)', () => {
  it('layout id lạ PRC-E002; layout hợp lệ không đổi chuỗi mẫu', () => {
    const bad = compileProcessGraph(
      shadowDef({ layout: { blocks: { nope: { x: 0, y: 0 } } } }),
      'plant/process.yaml',
    );
    expect(bad.graph).toBeUndefined();
    expect(codes(bad.diagnostics)).toContain('PRC-E002');

    const plain = compileOk(shadowDef());
    const laid = compileOk(
      shadowDef({ layout: { blocks: { g1: { x: 40, y: 40 }, spd: { x: 280, y: 120 } } } }),
    );
    const opts = { durationMs: 300, inputs: { feed: 10, 'FN01.speedPct': 50 } };
    const a = runProcessGraph(plain, opts);
    const b = runProcessGraph(laid, opts);
    expect(b.samples).toEqual(a.samples);
  });
});
