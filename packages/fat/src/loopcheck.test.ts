// Unit lõi loop-check (P6.3.10 Q1–Q2=A docs/plans/P6.3.10.md):
// kỳ vọng tính tay — AI CT01 raw 0..27648/eng 0..200A: 0% (0,0),
// 50% (13824,100), 100% (27648,200), dung sai mặc định 1% span=2A
// biên inclusive 102 pass/102.01 fail; DI NC đảo OFF→true/ON→false.
import { describe, expect, it } from 'vitest';
import {
  concludeLoopPoints,
  generateLoopcheck,
  loopPointsFor,
  parseLoopcheckConfig,
  parseProcedure,
  resolveLoopTolerance,
  serializeProcedure,
  procedureHash,
  validateProcedure,
  EMPTY_FAT_INDEX,
  type LoopTagInput,
} from './index.js';

const tags: LoopTagInput[] = [
  {
    name: 'CT01', controller: 'PLC1', address: '%IW10', equipment: 'CT01', role: 'raw',
    signal: { kind: 'AI', scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 200, unit: 'A' } },
  },
  {
    name: 'ESTOP_OK', controller: 'PLC1', address: '%I0.7',
    signal: { kind: 'DI', polarity: 'NC' },
  },
  {
    name: 'BC01_RUN_CMD', controller: 'PLC1', address: '%Q0.0', equipment: 'BC01',
    signal: { kind: 'DO' },
  },
  {
    name: 'AF01_SPEED_REF', controller: 'PLC1', address: '%QW2', equipment: 'AF01',
    signal: { kind: 'AO' },
  },
  { name: 'INTERNAL', controller: 'PLC1', address: '%M0.0' },
];
const equipment = [
  { id: 'CT01', model: 'analog_sensor', controller: 'PLC1', signals: { raw: 'CT01' } },
  { id: 'BC01', model: 'conveyor_simple', controller: 'PLC1', signals: { runCmd: 'BC01_RUN_CMD' } },
  { id: 'AF01', model: 'motor_vfd', controller: 'PLC1', signals: { speedRef: 'AF01_SPEED_REF' } },
];

function gen(overrides: Partial<Parameters<typeof generateLoopcheck>[0]> = {}) {
  return generateLoopcheck({
    id: 'LOOP-01', title: 'Loop check crusher', version: 1, kind: 'loopcheck',
    tags, equipment, ...overrides,
  });
}

function stepOf(result: ReturnType<typeof gen>, tag: string) {
  const step = result.procedure?.sections.flatMap((s) => s.steps)
    .find((s) => s.kind === 'loop' && s.loop.tag === tag);
  if (step === undefined || step.kind !== 'loop') throw new Error(`thiếu bước ${tag}`);
  return step;
}

describe('sinh checklist loopcheck (Q1)', () => {
  it('AI 0/50/100% kỳ vọng raw+eng tính tay, dung sai mặc định 1% span', () => {
    const result = gen();
    const ct = stepOf(result, 'CT01');
    expect(ct.loop.points).toEqual([
      { id: 'pct0', label: '0%', stimulus: 0, expectedPlc: 0, expectedHmi: 0, expectedRaw: 0, unit: 'A' },
      { id: 'pct50', label: '50%', stimulus: 50, expectedPlc: 100, expectedHmi: 100, expectedRaw: 13824, unit: 'A' },
      { id: 'pct100', label: '100%', stimulus: 100, expectedPlc: 200, expectedHmi: 200, expectedRaw: 27648, unit: 'A' },
    ]);
    expect(ct.loop.tolerancePctSpan).toBe(1);
    expect(ct.loop.toleranceSource).toBe('default');
  });

  it('scaling đảo: raw 27648→0, eng 0→100, 50% raw 13824 eng 50', () => {
    const { points, unbound } = loopPointsFor({
      signalKind: 'AO',
      scaling: { rawMin: 27648, rawMax: 0, engMin: 0, engMax: 100, unit: '%' },
    });
    expect(unbound).toBe(false);
    expect(points.map((p) => [p.expectedRaw, p.expectedHmi])).toEqual([
      [27648, 0], [13824, 50], [0, 100],
    ]);
  });

  it('DI NC đảo kỳ vọng; DO thiếu polarity cảnh báo LOOP-W003 + giả định NO lộ rõ', () => {
    const result = gen();
    expect(stepOf(result, 'ESTOP_OK').loop.points.map((p) => [p.stimulus, p.expectedPlc]))
      .toEqual([[false, true], [true, false]]);
    const doStep = stepOf(result, 'BC01_RUN_CMD');
    expect(doStep.loop.polarityAssumed).toBe(true);
    expect(doStep.loop.warnings).toContain('LOOP-W003');
    expect(doStep.loop.points.map((p) => p.expectedPlc)).toEqual([false, true]);
    expect(result.diagnostics.some((d) => d.code === 'LOOP-W003')).toBe(true);
  });

  it('thiếu tủ/module/kênh/terminal LOOP-W001; AO thiếu scaling UNBOUND LOOP-W002', () => {
    const result = gen();
    expect(stepOf(result, 'CT01').loop.warnings).toContain('LOOP-W001');
    const ao = stepOf(result, 'AF01_SPEED_REF');
    expect(ao.loop.unbound).toBe(true);
    expect(ao.loop.points.every((p) => p.expectedHmi === null)).toBe(true);
    expect(result.unbound).toBe(1);
    expect(result.diagnostics.some((d) => d.code === 'LOOP-W002')).toBe(true);
  });

  it('tag không signal.kind vào skipped LOOP-W005; thiếu equipment LOOP-W006', () => {
    const result = gen();
    expect(result.skipped).toEqual([{ tag: 'INTERNAL', reason: 'không có signal.kind DI/DO/AI/AO' }]);
    expect(stepOf(result, 'ESTOP_OK').loop.warnings).toContain('LOOP-W006');
    expect(result.generated).toBe(4);
  });

  it('trùng địa chỉ LOOP-W004 trên mọi dòng liên quan, không bỏ dòng', () => {
    const result = gen({
      tags: [
        { name: 'A_DI', controller: 'PLC1', address: '%I0.0', signal: { kind: 'DI', polarity: 'NO' } },
        { name: 'B_DI', controller: 'PLC1', address: '%I0.0', signal: { kind: 'DI', polarity: 'NO' } },
      ],
      equipment: [],
    });
    expect(result.generated).toBe(2);
    expect(stepOf(result, 'A_DI').loop.warnings).toContain('LOOP-W004');
    expect(stepOf(result, 'B_DI').loop.warnings).toContain('LOOP-W004');
  });

  it('nhóm controller→loại→equipment, sắp địa chỉ+tên; cùng đầu vào cùng YAML/hash', () => {
    const a = gen();
    const b = gen({ tags: [...tags].reverse(), equipment: [...equipment].reverse() });
    expect(a.procedure?.sections.map((s) => s.id)).toEqual([
      'PLC1-DI-UNASSIGNED', 'PLC1-DO-BC01', 'PLC1-AI-CT01', 'PLC1-AO-AF01',
    ]);
    const yamlA = serializeProcedure(a.procedure as NonNullable<typeof a.procedure>);
    const yamlB = serializeProcedure(b.procedure as NonNullable<typeof b.procedure>);
    expect(yamlB).toBe(yamlA);
    expect(procedureHash(yamlB)).toBe(procedureHash(yamlA));
    const parsed = parseProcedure(yamlA);
    expect(parsed.diagnostics).toEqual([]);
    expect(validateProcedure(parsed.procedure as NonNullable<typeof parsed.procedure>, EMPTY_FAT_INDEX))
      .toEqual([]);
  });

  it('không tag signal nào → LOOP-E002; trùng tên tag → LOOP-E002', () => {
    expect(gen({ tags: [{ name: 'X', controller: 'PLC1', address: '%M0.0' }] })
      .diagnostics.some((d) => d.code === 'LOOP-E002')).toBe(true);
    expect(gen({ tags: [...tags, tags[0] as LoopTagInput] })
      .diagnostics.some((d) => d.code === 'LOOP-E002')).toBe(true);
  });

  it('bước loop trong procedure fat → LOOP-E001; kỳ vọng sửa tay lệch scaling → LOOP-E001', () => {
    const result = gen();
    const proc = result.procedure as NonNullable<typeof result.procedure>;
    expect(validateProcedure({ ...proc, kind: 'fat' }, EMPTY_FAT_INDEX)
      .some((d) => d.code === 'LOOP-E001')).toBe(true);
    const tampered = structuredClone(proc);
    const ct = tampered.sections.flatMap((s) => s.steps)
      .find((s) => s.kind === 'loop' && s.loop.tag === 'CT01');
    if (ct?.kind === 'loop') {
      const point = ct.loop.points[1];
      if (point !== undefined) point.expectedHmi = 999;
    }
    expect(validateProcedure(tampered, EMPTY_FAT_INDEX)
      .some((d) => d.code === 'LOOP-E001')).toBe(true);
  });
});

describe('dung sai cấu hình (Q2)', () => {
  it('ưu tiên bước > thiết bị > loại > mặc định', () => {
    const config = {
      tolerance: {
        defaultPctSpan: 2,
        bySignalKind: { AI: 1.5 },
        byEquipment: { CT01: 0.5 },
        byStep: { CT01: 0.25 },
      },
    };
    expect(resolveLoopTolerance(config, { tag: 'CT01', equipment: 'CT01', signalKind: 'AI' }))
      .toEqual({ pctSpan: 0.25, source: 'step' });
    expect(resolveLoopTolerance(
      { tolerance: { byEquipment: { CT01: 0.5 }, bySignalKind: { AI: 1.5 } } },
      { tag: 'CT01', equipment: 'CT01', signalKind: 'AI' },
    )).toEqual({ pctSpan: 0.5, source: 'equipment' });
    expect(resolveLoopTolerance(
      { tolerance: { bySignalKind: { AI: 1.5 } } },
      { tag: 'CT01', signalKind: 'AI' },
    )).toEqual({ pctSpan: 1.5, source: 'signal-kind' });
    expect(resolveLoopTolerance(undefined, { tag: 'CT01', signalKind: 'AI' }))
      .toEqual({ pctSpan: 1, source: 'default' });
  });

  it('config strict: trường lạ/% span ngoài (0,100] → LOOP-E006', () => {
    expect(parseLoopcheckConfig('tolerance:\n  defaultPctSpan: 0\n').diagnostics[0]?.code)
      .toBe('LOOP-E006');
    expect(parseLoopcheckConfig('tolerance:\n  la: 1\n').diagnostics[0]?.code).toBe('LOOP-E006');
    expect(parseLoopcheckConfig('tolerance:\n  byEquipment: { CT01: 0.5 }\n').config)
      .toEqual({ tolerance: { byEquipment: { CT01: 0.5 } } });
  });
});

describe('kết luận điểm kiểm (Q2)', () => {
  const ctLoop = () => stepOf(gen(), 'CT01').loop;
  const measured = (v50: number) => [
    { pointId: 'pct0', measured: 0, unit: 'A', provenance: 'manual-entry' as const },
    { pointId: 'pct50', measured: v50, unit: 'A', provenance: 'manual-entry' as const },
    { pointId: 'pct100', measured: 200, unit: 'A', provenance: 'manual-entry' as const },
  ];

  it('biên inclusive: lệch đúng 2A (1% span 200) pass, 2.01A fail cả dòng', () => {
    expect(concludeLoopPoints(ctLoop(), measured(102)).status).toBe('pass');
    const fail = concludeLoopPoints(ctLoop(), measured(102.01));
    expect(fail.status).toBe('fail');
    expect(fail.points[1]?.status).toBe('fail');
    expect(fail.points[1]?.toleranceAbs).toBe(2);
  });

  it('NaN/inf/sai unit/thiếu điểm → LOOP-E003 không kết luận', () => {
    for (const bad of [
      measured(Number.NaN),
      measured(Number.POSITIVE_INFINITY),
      measured(100).map((m) => ({ ...m, unit: 'mA' })),
      measured(100).slice(0, 2),
    ]) {
      const result = concludeLoopPoints(ctLoop(), bad);
      expect(result.status).toBeUndefined();
      expect(result.diagnostics.some((d) => d.code === 'LOOP-E003')).toBe(true);
    }
  });

  it('provenance live-tag cần sourceRef đúng tag + capturedAt; imported cần sourceRef', () => {
    const di = stepOf(gen(), 'ESTOP_OK').loop;
    const ok = concludeLoopPoints(di, [
      { pointId: 'off', measured: true, provenance: 'live-tag', sourceRef: 'ESTOP_OK', capturedAt: '2026-12-22T08:00:00.000Z' },
      { pointId: 'on', measured: false, provenance: 'imported', sourceRef: 'io-list.xlsx#row19' },
    ]);
    expect(ok.status).toBe('pass');
    const bad = concludeLoopPoints(di, [
      { pointId: 'off', measured: true, provenance: 'live-tag', sourceRef: 'TAG_KHAC' },
      { pointId: 'on', measured: false, provenance: 'imported' },
    ]);
    expect(bad.status).toBeUndefined();
    expect(bad.diagnostics.filter((d) => d.code === 'LOOP-E003').length).toBeGreaterThanOrEqual(2);
  });

  it('UNBOUND không kết luận được', () => {
    const ao = stepOf(gen(), 'AF01_SPEED_REF').loop;
    const result = concludeLoopPoints(ao, [
      { pointId: 'pct0', measured: 0, provenance: 'manual-entry' },
      { pointId: 'pct50', measured: 50, provenance: 'manual-entry' },
      { pointId: 'pct100', measured: 100, provenance: 'manual-entry' },
    ]);
    expect(result.status).toBeUndefined();
    expect(result.diagnostics[0]?.code).toBe('LOOP-E003');
  });
});

describe('gate độc lập P6.3.10 — đối kháng biên', () => {
  it('scaling cực lớn/không hữu hạn → UNBOUND, không kỳ vọng NaN/Infinity, không pass giả', () => {
    for (const scaling of [
      { rawMin: 0, rawMax: 27648, engMin: -1e308, engMax: 1e308, unit: 'A' },
      { rawMin: 0, rawMax: Number.POSITIVE_INFINITY, engMin: 0, engMax: 100, unit: 'A' },
    ]) {
      const result = gen({
        tags: [{ name: 'AI1', controller: 'PLC1', address: '%IW0', signal: { kind: 'AI', scaling } }],
        equipment: [],
      });
      const step = stepOf(result, 'AI1');
      expect(step.loop.unbound).toBe(true);
      expect(step.loop.scaling).toBeUndefined();
      expect(step.loop.points.every((p) => p.expectedHmi === null)).toBe(true);
      expect(validateProcedure(result.procedure as never, EMPTY_FAT_INDEX)
        .filter((d) => d.severity === 'error')).toEqual([]);
    }
  });

  it('sai unit khi kỳ vọng không đơn vị + capturedAt không ISO → LOOP-E003', () => {
    const result = gen({
      tags: [{ name: 'AI1', controller: 'PLC1', address: '%IW0', signal: { kind: 'AI', scaling: { rawMin: 0, rawMax: 10, engMin: 0, engMax: 100 } } }],
      equipment: [],
    });
    const loop = stepOf(result, 'AI1').loop;
    const wrongUnit = concludeLoopPoints(loop, [
      { pointId: 'pct0', measured: 0, unit: 'bar', provenance: 'manual-entry' },
      { pointId: 'pct50', measured: 50, unit: 'bar', provenance: 'manual-entry' },
      { pointId: 'pct100', measured: 100, unit: 'bar', provenance: 'manual-entry' },
    ]);
    expect(wrongUnit.status).toBeUndefined();
    const badTime = concludeLoopPoints(loop, [
      { pointId: 'pct0', measured: 0, provenance: 'live-tag', sourceRef: 'AI1', capturedAt: 'Jan 1 2999' },
      { pointId: 'pct50', measured: 50, provenance: 'manual-entry' },
      { pointId: 'pct100', measured: 100, provenance: 'manual-entry' },
    ]);
    expect(badTime.status).toBeUndefined();
    expect(badTime.diagnostics.some((d) => d.code === 'LOOP-E003')).toBe(true);
  });

  it('trùng equipment id chặn sinh; equipment lệch controller + trùng địa chỉ khác case cảnh báo', () => {
    const dupEq = gen({ equipment: [...equipment, { id: 'CT01', model: 'x', controller: 'PLC1' }] });
    expect(dupEq.procedure).toBeUndefined();
    expect(dupEq.diagnostics.some((d) => d.code === 'LOOP-E002')).toBe(true);
    const mismatch = gen({
      tags: [
        { name: 'DI1', controller: 'PLC1', address: '%I0.0', signal: { kind: 'DI', polarity: 'NO' } },
        { name: 'DI2', controller: 'PLC1', address: '%i0.0', signal: { kind: 'DI', polarity: 'NO' } },
      ],
      equipment: [{ id: 'EQ1', model: 'm', controller: 'OTHER', signals: { run: 'DI1' } }],
    });
    expect(mismatch.diagnostics.some((d) => d.code === 'LOOP-W006' && d.message.includes('OTHER'))).toBe(true);
    expect(mismatch.diagnostics.filter((d) => d.code === 'LOOP-W004')).toHaveLength(2);
  });

  it('procedure thủ công: trùng tag loop, loopcheck rỗng, warnings giả/thiếu, trường thừa → LOOP-E001', () => {
    const loopStep = (id: string) => ({
      id, kind: 'loop' as const, title: id,
      loop: {
        tag: 'DI1', controller: 'PLC1', signalKind: 'DI' as const, address: '%I0.0',
        polarity: 'NC' as const, warnings: ['LOOP-W001', 'LOOP-W006'],
        points: loopPointsFor({ signalKind: 'DI', polarity: 'NC' }).points,
      },
    });
    const dup = validateProcedure(
      { kind: 'loopcheck', id: 'L-DUP', version: 1, title: 't', sections: [{ id: 'S1', title: 's', steps: [loopStep('LC-A'), loopStep('LC-B')] }] },
      EMPTY_FAT_INDEX,
    );
    expect(dup.some((d) => d.code === 'LOOP-E001' && d.message.includes('trùng'))).toBe(true);
    const empty = validateProcedure(
      { kind: 'loopcheck', id: 'L-EMPTY', version: 1, title: 't', sections: [{ id: 'S1', title: 's', steps: [{ id: 'N1', kind: 'note', title: 'n' }] }] },
      EMPTY_FAT_INDEX,
    );
    expect(empty.some((d) => d.code === 'LOOP-E001')).toBe(true);
    const fake = loopStep('LC-A');
    fake.loop.warnings = ['LOOP-W999'];
    const fakeDiags = validateProcedure(
      { kind: 'loopcheck', id: 'L-FAKE', version: 1, title: 't', sections: [{ id: 'S1', title: 's', steps: [fake] }] },
      EMPTY_FAT_INDEX,
    );
    expect(fakeDiags.filter((d) => d.code === 'LOOP-E001').length).toBeGreaterThanOrEqual(2);
  });
});
