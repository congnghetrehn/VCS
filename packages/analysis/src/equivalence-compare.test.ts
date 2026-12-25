// Unit tính tay lõi so sánh equivalence (P6.3.11 Q2): cửa sổ bool
// biên inclusive, analog abs/rel biên, NaN/inf, warmup, ZOH lưới
// lệch, glob/ignore/missing, điểm/verdict/chấp nhận, perf trace dài.
import { describe, expect, it } from 'vitest';
import type { EquivalenceDefinition } from '@vcs/schemas';
import { parseEquivalenceYaml } from './equivalence.js';
import {
  compareEquivalence,
  equivalenceTagSeries,
  equivalenceVerdictView,
  type EquivalenceTraceSide,
} from './equivalence-compare.js';

function defOf(compare: string, acceptance = ''): EquivalenceDefinition {
  const r = parseEquivalenceYaml(
    `
id: eq_test
reference: { kind: recording-trace, recording: rec-1 }
candidate: { kind: controller, controller: PLC1 }
inputs: { mode: openLoop, source: { recording: rec-1 } }
compare: ${compare}
${acceptance}
`,
    'x.yaml',
  );
  if (r.definition === undefined) throw new Error(JSON.stringify(r.diagnostics));
  return r.definition;
}

function side(
  label: string,
  stepMs: number,
  totalSteps: number,
  tags: Array<{ name: string; kind: 'bool' | 'number' }>,
  points: Array<[string, number, boolean | number]>,
  extra: Partial<EquivalenceTraceSide['info']> = {},
): EquivalenceTraceSide {
  return {
    info: {
      label,
      kind: label === 'rec-1' ? 'recording-trace' : 'controller',
      provenance: label === 'rec-1' ? 'recorded' : 'live-run',
      deterministic: true,
      stepMs,
      totalSteps,
      ...extra,
    },
    tags,
    points: points.map(([tag, offset, value]) => ({
      tag,
      offset,
      simTimeMs: offset * stepMs,
      value,
    })),
  };
}

const BOOL = [{ name: 'M_RUN', kind: 'bool' as const }];

describe('compareEquivalence bool', () => {
  it('identical: cùng cạnh cùng mốc → 100%', () => {
    const def = defOf('{ tags: ["*"], timeToleranceMs: 100 }');
    const pts: Array<[string, number, boolean]> = [
      ['M_RUN', 0, false],
      ['M_RUN', 10, true],
      ['M_RUN', 30, false],
    ];
    const r = compareEquivalence(def, side('rec-1', 100, 40, BOOL, pts), side('PLC1', 100, 40, BOOL, pts));
    expect(r.tags[0]?.classification).toBe('identical');
    expect(r.scorePercent).toBe(100);
    expect(r.timeMatchPercent).toBe(100);
    expect(r.verdict).toBe('pass');
    expect(r.firstDiffMs).toBeNull();
  });

  it('time-shift biên inclusive: lệch đúng 100ms = đạt, 200ms = value-diff', () => {
    const def = defOf('{ tags: ["*"], timeToleranceMs: 100 }');
    const ref = side('rec-1', 100, 40, BOOL, [
      ['M_RUN', 0, false],
      ['M_RUN', 10, true],
    ]);
    const candShift = side('PLC1', 100, 40, BOOL, [
      ['M_RUN', 0, false],
      ['M_RUN', 11, true],
    ]);
    const r = compareEquivalence(def, ref, candShift);
    expect(r.tags[0]?.classification).toBe('time-shift');
    expect(r.tags[0]?.maxTimeShiftMs).toBe(100);
    expect(r.verdict).toBe('pass');
    // Điểm lưới trong khoảng shift tính khớp (dung sai thời gian).
    expect(r.timeMatchPercent).toBe(100);

    const candLate = side('PLC1', 100, 40, BOOL, [
      ['M_RUN', 0, false],
      ['M_RUN', 12, true],
    ]);
    const r2 = compareEquivalence(def, ref, candLate);
    expect(r2.tags[0]?.classification).toBe('value-diff');
    expect(r2.tags[0]?.firstDiffMs).toBe(1000);
    expect(r2.verdict).toBe('fail');
  });

  it('cạnh thừa (xung candidate) và trạng thái đầu lệch = value-diff', () => {
    const def = defOf('{ tags: ["*"], timeToleranceMs: 100 }');
    const ref = side('rec-1', 100, 40, BOOL, [['M_RUN', 0, false]]);
    const cand = side('PLC1', 100, 40, BOOL, [
      ['M_RUN', 0, false],
      ['M_RUN', 10, true],
      ['M_RUN', 12, false],
    ]);
    const r = compareEquivalence(def, ref, cand);
    expect(r.tags[0]?.classification).toBe('value-diff');
    expect(r.tags[0]?.firstDiffMs).toBe(1000);
    expect(r.tags[0]?.lastDiffMs).toBe(1100);

    const candInit = side('PLC1', 100, 40, BOOL, [['M_RUN', 0, true]]);
    const r2 = compareEquivalence(def, ref, candInit);
    expect(r2.tags[0]?.classification).toBe('value-diff');
    expect(r2.tags[0]?.firstDiffMs).toBe(0);
  });

  it('warmup bỏ lệch đầu, ghi số điểm bỏ', () => {
    const def = defOf('{ tags: ["*"], timeToleranceMs: 0, warmupMs: 2000 }');
    const ref = side('rec-1', 100, 40, BOOL, [
      ['M_RUN', 0, false],
      ['M_RUN', 30, true],
    ]);
    const cand = side('PLC1', 100, 40, BOOL, [
      ['M_RUN', 0, true],
      ['M_RUN', 5, false],
      ['M_RUN', 30, true],
    ]);
    const r = compareEquivalence(def, ref, cand);
    expect(r.tags[0]?.classification).toBe('identical');
    expect(r.compare.warmupDroppedPoints).toBe(20);
    expect(r.warnings.map((w) => w.code)).toContain('EQ-W005');
  });
});

describe('compareEquivalence analog', () => {
  const NUM = [{ name: 'CT01', kind: 'number' as const }];

  it('biên abs+rel inclusive: |Δ|=abs+rel·|ref| đạt, hơn là value-diff + maxAbsError', () => {
    const def = defOf('{ tags: ["*"], analogTolerance: { abs: 0.5, rel: 0.01 } }');
    // ref 100 → dung sai 0.5+1=1.5; cand 101.5 biên đạt.
    const ref = side('rec-1', 100, 10, NUM, [['CT01', 0, 100]]);
    const candOk = side('PLC1', 100, 10, NUM, [['CT01', 0, 101.5]]);
    expect(compareEquivalence(def, ref, candOk).tags[0]?.classification).toBe('identical');
    const candBad = side('PLC1', 100, 10, NUM, [
      ['CT01', 0, 100],
      ['CT01', 5, 102],
    ]);
    const r = compareEquivalence(def, ref, candBad);
    expect(r.tags[0]?.classification).toBe('value-diff');
    expect(r.tags[0]?.maxAbsError).toBe(2);
    expect(r.tags[0]?.firstDiffMs).toBe(500);
    expect(r.tags[0]?.lastDiffMs).toBe(1000);
  });

  it('NaN/inf: giống hệt identical + EQ-W003, khác là value-diff', () => {
    const def = defOf('{ tags: ["*"] }');
    const ref = side('rec-1', 100, 10, NUM, [['CT01', 0, Number.NaN]]);
    const candSame = side('PLC1', 100, 10, NUM, [['CT01', 0, Number.NaN]]);
    const r = compareEquivalence(def, ref, candSame);
    expect(r.tags[0]?.classification).toBe('identical');
    expect(r.warnings.map((w) => w.code)).toContain('EQ-W003');
    const candNum = side('PLC1', 100, 10, NUM, [['CT01', 0, 1]]);
    const r2 = compareEquivalence(def, ref, candNum);
    expect(r2.tags[0]?.classification).toBe('value-diff');
    expect(r2.tags[0]?.note).toContain('NaN');
    const refInf = side('rec-1', 100, 10, NUM, [['CT01', 0, Infinity]]);
    const candNegInf = side('PLC1', 100, 10, NUM, [['CT01', 0, -Infinity]]);
    expect(compareEquivalence(def, refInf, candNegInf).tags[0]?.classification).toBe(
      'value-diff',
    );
  });

  it('stepMs lệch lưới: phía thưa ZOH, ghi resampled + EQ-W005', () => {
    const def = defOf('{ tags: ["*"] }');
    const ref = side('rec-1', 100, 10, NUM, [
      ['CT01', 0, 10],
      ['CT01', 5, 20],
    ]);
    // candidate step 50ms, cùng giá trị theo thời gian.
    const cand = side('PLC1', 50, 20, NUM, [
      ['CT01', 0, 10],
      ['CT01', 10, 20],
    ]);
    const r = compareEquivalence(def, ref, cand);
    expect(r.tags[0]?.classification).toBe('identical');
    expect(r.compare.resampled).toBe('zero-order-hold');
    expect(r.warnings.map((w) => w.code)).toContain('EQ-W005');
  });
});

describe('điểm/verdict/missing/ignore/chấp nhận', () => {
  it('missing không tính đạt; ignore liệt kê riêng không vào điểm', () => {
    const def = defOf('{ tags: ["*"], ignore: ["*_DIAG"] }');
    const tags = [
      { name: 'A_RUN', kind: 'bool' as const },
      { name: 'B_RUN', kind: 'bool' as const },
      { name: 'C_DIAG', kind: 'bool' as const },
    ];
    const ref = side('rec-1', 100, 10, tags, [
      ['A_RUN', 0, false],
      ['B_RUN', 0, false],
      ['C_DIAG', 0, true],
    ]);
    const cand = side('PLC1', 100, 10, tags.slice(0, 1), [['A_RUN', 0, false]]);
    const r = compareEquivalence(def, ref, cand);
    expect(r.compare.ignoredTags).toEqual(['C_DIAG']);
    expect(r.tags.map((t) => t.tag)).toEqual(['A_RUN', 'B_RUN']);
    expect(r.tags[1]?.classification).toBe('missing');
    expect(r.scorePercent).toBe(50);
    expect(r.verdict).toBe('fail');
    expect(r.warnings.map((w) => w.code)).toContain('EQ-W002');
  });

  it('minScorePercent + chấp nhận phủ khoảng → verdict hiệu lực pass, số gốc nguyên', () => {
    const def = defOf(
      '{ tags: ["*"], timeToleranceMs: 0 }',
      'acceptance: { minScorePercent: 50 }',
    );
    const tags = [
      { name: 'A_RUN', kind: 'bool' as const },
      { name: 'B_RUN', kind: 'bool' as const },
    ];
    const ref = side('rec-1', 100, 40, tags, [
      ['A_RUN', 0, false],
      ['B_RUN', 0, false],
      ['B_RUN', 10, true],
    ]);
    const cand = side('PLC1', 100, 40, tags, [
      ['A_RUN', 0, false],
      ['B_RUN', 0, false],
    ]);
    const r = compareEquivalence(def, ref, cand);
    expect(r.scorePercent).toBe(50);
    expect(r.verdict).toBe('fail'); // value-diff chưa chấp nhận
    const view = equivalenceVerdictView(r, [
      { tag: 'B_RUN', reason: 'interlock mới cố ý', actor: 'eng', role: 'engineer', at: '2026-12-22T00:00:00.000Z' },
    ]);
    expect(view.verdict).toBe('pass');
    expect(view.acceptedTags).toEqual(['B_RUN']);
    // Chấp nhận khoảng không phủ hết lệch → vẫn fail.
    const partial = equivalenceVerdictView(r, [
      {
        tag: 'B_RUN',
        fromMs: 1000,
        toMs: 2000,
        reason: 'một phần',
        actor: 'eng',
        role: 'engineer',
        at: '2026-12-22T00:00:00.000Z',
      },
    ]);
    expect(partial.verdict).toBe('fail');
    expect(partial.unacceptedValueDiffTags).toEqual(['B_RUN']);
  });

  it('gate: tag 0 điểm hai phía = missing; all-missing minScore 0 vẫn fail', () => {
    const def = defOf('{ tags: ["*"] }', 'acceptance: { minScorePercent: 0 }');
    const empty = compareEquivalence(
      def,
      side('rec-1', 100, 10, BOOL, []),
      side('PLC1', 100, 10, BOOL, []),
    );
    expect(empty.tags[0]?.classification).toBe('missing');
    expect(empty.verdict).toBe('fail');
    const missing = compareEquivalence(
      def,
      side('rec-1', 100, 10, BOOL, [['M_RUN', 0, true]]),
      side('PLC1', 100, 10, [], []),
      { resolvedTags: ['M_RUN'] },
    );
    expect(missing.scorePercent).toBe(0);
    expect(missing.verdict).toBe('fail');
    expect(equivalenceVerdictView(missing, []).verdict).toBe('fail');
  });

  it('gate: chấp nhận lý do rỗng/vai trainee không phủ value-diff; stepMs hỏng fail', () => {
    const def = defOf('{ tags: ["*"] }', 'acceptance: { minScorePercent: 0 }');
    const tags = [
      { name: 'A_RUN', kind: 'bool' as const },
      { name: 'B_RUN', kind: 'bool' as const },
    ];
    const r = compareEquivalence(
      def,
      side('rec-1', 100, 10, tags, [
        ['A_RUN', 0, false],
        ['B_RUN', 0, false],
        ['B_RUN', 2, true],
      ]),
      side('PLC1', 100, 10, tags, [
        ['A_RUN', 0, false],
        ['B_RUN', 0, false],
      ]),
    );
    expect(r.tags[1]?.classification).toBe('value-diff');
    for (const bad of [
      { tag: 'B_RUN', reason: '  ', actor: 'x', role: 'engineer' as const, at: 't' },
      { tag: 'B_RUN', reason: 'ok', actor: 'x', role: 'trainee' as const, at: 't' },
    ]) {
      expect(equivalenceVerdictView(r, [bad]).verdict).toBe('fail');
    }
    const broken = compareEquivalence(
      def,
      side('rec-1', 0, 10, BOOL, [['M_RUN', 0, true]]),
      side('PLC1', 100, 10, BOOL, [['M_RUN', 0, true]]),
    );
    expect(broken.verdict).toBe('fail');
    expect(broken.warnings.map((w) => w.code)).toContain('EQ-E006');
    expect(Number.isNaN(broken.timeMatchPercent)).toBe(false);
  });

  it('best-effort nhãn: phía external không tất định → EQ-W001', () => {
    const def = defOf('{ tags: ["*"] }');
    const pts: Array<[string, number, boolean]> = [['M_RUN', 0, false]];
    const r = compareEquivalence(
      def,
      side('rec-1', 100, 10, BOOL, pts, { provenance: 'derived-replay', status: 'best-effort' }),
      side('PLC1', 100, 10, BOOL, pts, { deterministic: false }),
    );
    expect(r.bestEffort).toBe(true);
    expect(r.warnings.map((w) => w.code)).toContain('EQ-W001');
  });

  it('series + vùng dung sai analog', () => {
    const def = defOf('{ tags: ["*"], analogTolerance: { abs: 1, rel: 0.1 } }');
    const NUM = [{ name: 'CT01', kind: 'number' as const }];
    const s = equivalenceTagSeries(
      def,
      side('rec-1', 100, 10, NUM, [['CT01', 0, 100]]),
      side('PLC1', 100, 10, NUM, [['CT01', 0, 105]]),
      'CT01',
    );
    expect(s.toleranceBand).toEqual([{ tMs: 0, low: 89, high: 111 }]);
    expect(s.reference).toEqual([{ tMs: 0, value: 100 }]);
  });

  it('tagMap: candidate M_RUN so với reference M_RUN_OLD, series đúng phía', () => {
    const def = defOf('{ tags: ["M_RUN"], tagMap: { M_RUN: M_RUN_OLD } }');
    const ref = side('PLC_OLD', 100, 10, [{ name: 'M_RUN_OLD', kind: 'bool' }], [
      ['M_RUN_OLD', 0, false],
      ['M_RUN_OLD', 2, true],
    ]);
    const cand = side('PLC1', 100, 10, BOOL, [
      ['M_RUN', 0, false],
      ['M_RUN', 2, true],
    ]);
    const r = compareEquivalence(def, ref, cand, { resolvedTags: ['M_RUN'] });
    expect(r.tags[0]?.classification).toBe('identical');
    expect(r.scorePercent).toBe(100);
    const s = equivalenceTagSeries(def, ref, cand, 'M_RUN');
    expect(s.reference).toEqual([
      { tMs: 0, value: false },
      { tMs: 200, value: true },
    ]);
  });

  it('perf: trace 1h step10ms × 200 tag so trong ngân sách segment sweep', () => {
    const def = defOf('{ tags: ["*"], analogTolerance: { abs: 0.5, rel: 0.01 }, timeToleranceMs: 100 }');
    const tags = Array.from({ length: 200 }, (_, i) => ({
      name: `TAG_${String(i)}`,
      kind: 'number' as const,
    }));
    // Mỗi tag đổi mỗi 10s trong 1h: 360 điểm/tag/phía.
    const mk = (label: string, delta: number): EquivalenceTraceSide =>
      side(
        label,
        10,
        360_000,
        tags,
        tags.flatMap((t) =>
          Array.from({ length: 360 }, (_, k) => [t.name, k * 1000, k + delta] as [string, number, number]),
        ),
      );
    // Segment sweep: đúng kết quả trên trace dài; số đo thời gian
    // thật ghi STATE §68 (đo ngoài test lõi tất định).
    const r = compareEquivalence(def, mk('rec-1', 0), mk('PLC1', 0));
    expect(r.scorePercent).toBe(100);
    expect(r.tags).toHaveLength(200);
    expect(r.compare.durationMs).toBe(3_600_000);
  });
});
