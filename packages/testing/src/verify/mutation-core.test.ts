// Unit lõi mutation thuần (P6.3.12 Q1–Q2=A): id/toán tử qua AST
// tay (testing không phụ thuộc vendor-siemens — AST tiêm từ biên),
// seed mulberry32, mẫu, splice, hai score tính tay.
import { describe, expect, it } from 'vitest';
import {
  applyMutant,
  computeMutationScore,
  listMutantsInFile,
  mulberry32,
  mutateIntLiteral,
  mutateTimeLiteral,
  sampleMutants,
  seededShuffle,
  type Mutant,
} from './mutation-core.js';

function loc(src: string, text: string, from = 0) {
  const offset = src.indexOf(text, from);
  if (offset < 0) throw new Error(`không thấy ${text}`);
  const before = src.slice(0, offset);
  const line = before.split('\n').length;
  const col = offset - before.lastIndexOf('\n');
  return {
    offset,
    length: text.length,
    line,
    col,
    endLine: line,
    endCol: col + text.length,
  };
}

describe('listMutantsInFile (AST tiêm)', () => {
  const src = [
    'FUNCTION_BLOCK "FB_Test"',
    'BEGIN',
    '  IF #iA AND #iB THEN',
    '    #sX := TRUE;',
    '    #sY := 5;',
    '  END_IF;',
    'END_FUNCTION_BLOCK',
    '',
  ].join('\n');
  const refA = {
    kind: 'ref',
    loc: loc(src, '#iA'),
    ref: { base: { kind: 'local', name: 'iA', loc: loc(src, '#iA') }, path: [], loc: loc(src, '#iA') },
  };
  const refB = {
    kind: 'ref',
    loc: loc(src, '#iB'),
    ref: { base: { kind: 'local', name: 'iB', loc: loc(src, '#iB') }, path: [], loc: loc(src, '#iB') },
  };
  const cond = {
    kind: 'binary',
    op: 'AND',
    left: refA,
    right: refB,
    loc: loc(src, '#iA AND #iB'),
  };
  const assignX = {
    kind: 'assign',
    target: { base: { kind: 'local', name: 'sX', loc: loc(src, '#sX') }, path: [], loc: loc(src, '#sX') },
    value: { kind: 'literal', literal: { kind: 'bool', raw: 'TRUE', loc: loc(src, 'TRUE') }, loc: loc(src, 'TRUE') },
    loc: loc(src, '#sX := TRUE'),
  };
  const assignY = {
    kind: 'assign',
    target: { base: { kind: 'local', name: 'sY', loc: loc(src, '#sY') }, path: [], loc: loc(src, '#sY') },
    value: { kind: 'literal', literal: { kind: 'int', raw: '5', loc: loc(src, '5') }, loc: loc(src, '5') },
    loc: loc(src, '#sY := 5'),
  };
  const ifNode = {
    kind: 'if',
    cond,
    then: [assignX, assignY],
    elsif: [],
    else: [],
    loc: loc(src, 'IF #iA AND #iB THEN'),
  };
  const block = { kind: 'functionBlock', varSections: [], body: [ifNode], loc: loc(src, 'FUNCTION_BLOCK') };
  const mutants = listMutantsInFile('plc/FB_Test.scl', src, [block]);

  it('sinh M-NEG/M-ANDOR/M-DEL/M-CONST/M-ORD với id M-<OP>-<stem>-<line>-<seq>', () => {
    const ids = mutants.map((m) => m.id);
    expect(ids).toContain('M-NEG-FB_Test-3-1');
    expect(ids).toContain('M-ANDOR-FB_Test-3-1');
    expect(ids).toContain('M-DEL-FB_Test-4-1');
    expect(ids).toContain('M-DEL-FB_Test-5-1');
    expect(ids).toContain('M-CONST-FB_Test-5-1');
    expect(ids).toContain('M-ORD-FB_Test-4-1');
    for (const m of mutants) {
      expect(m.original).toBe(src.slice(m.offset, m.offset + m.length));
    }
  });

  it('splice áp đúng: M-NEG phủ định, M-ANDOR AND→OR, M-CONST 5→6', () => {
    const neg = mutants.find((m) => m.operator === 'M-NEG') as Mutant;
    expect(applyMutant(src, neg)).toContain('IF NOT (#iA AND #iB) THEN');
    const andor = mutants.find((m) => m.operator === 'M-ANDOR') as Mutant;
    expect(applyMutant(src, andor)).toContain('IF #iA OR #iB THEN');
    const konst = mutants.find((m) => m.operator === 'M-CONST') as Mutant;
    expect(applyMutant(src, konst)).toContain('#sY := 6;');
  });

  it('tất định: hai lần liệt kê cùng id theo offset tăng dần', () => {
    const again = listMutantsInFile('plc/FB_Test.scl', src, [block]);
    expect(again.map((m) => m.id)).toEqual(mutants.map((m) => m.id));
    const offsets = mutants.map((m) => m.offset);
    expect([...offsets].sort((a, b) => a - b)).toEqual(offsets);
  });
});

describe('hằng + seed + mẫu', () => {
  it('mutateTimeLiteral/mutateIntLiteral giữ luật script cũ', () => {
    expect(mutateTimeLiteral('T#5s')).toBe('T#1s');
    expect(mutateTimeLiteral('T#1s')).toBe('T#10s');
    expect(mutateTimeLiteral('T#500ms')).toBe('T#1ms');
    expect(mutateTimeLiteral('xyz')).toBeUndefined();
    expect(mutateIntLiteral('41')).toBe('42');
    expect(mutateIntLiteral('-1')).toBe('0');
    expect(mutateIntLiteral('1.5')).toBeUndefined();
  });

  it('mulberry32 cùng seed cùng dãy; seededShuffle không đổi tập', () => {
    const a = mulberry32(1);
    const b = mulberry32(1);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    const items = Array.from({ length: 20 }, (_, i) => i);
    expect(seededShuffle(items, 7)).toEqual(seededShuffle(items, 7));
    expect([...seededShuffle(items, 7)].sort((x, y) => x - y)).toEqual(items);
    expect(seededShuffle(items, 7)).not.toEqual(seededShuffle(items, 8));
  });

  it('sampleMutants lọc toán tử trước lấy mẫu, cùng seed cùng id', () => {
    const pool: Mutant[] = Array.from({ length: 30 }, (_, i) => ({
      id: `M-${i % 2 === 0 ? 'DEL' : 'NEG'}-OB1-${String(i + 1)}-1`,
      operator: i % 2 === 0 ? ('M-DEL' as const) : ('M-NEG' as const),
      file: 'plc/OB1.scl',
      line: i + 1,
      col: 1,
      description: 'x',
      offset: i,
      length: 1,
      replacement: '',
    }));
    const all = sampleMutants(pool, { sample: 10, seed: 1 });
    expect(all).toHaveLength(10);
    expect(sampleMutants(pool, { sample: 10, seed: 1 }).map((m) => m.id)).toEqual(
      all.map((m) => m.id),
    );
    const onlyDel = sampleMutants(pool, { sample: 10, seed: 1, operators: ['M-DEL'] });
    expect(onlyDel.every((m) => m.operator === 'M-DEL')).toBe(true);
    // Mẫu lớn hơn pool: lấy hết pool, không bịa mutant.
    expect(sampleMutants(pool, { sample: 100, seed: 1 })).toHaveLength(30);
  });
});

describe('computeMutationScore (tính tay Q2=A)', () => {
  const results = [
    ...Array.from({ length: 80 }, (_, i) => ({ id: `k${String(i)}`, status: 'killed' as const })),
    ...Array.from({ length: 10 }, (_, i) => ({ id: `a${String(i)}`, status: 'alive' as const })),
    ...Array.from({ length: 5 }, (_, i) => ({ id: `i${String(i)}`, status: 'invalid' as const })),
    ...Array.from({ length: 5 }, (_, i) => ({ id: `e${String(i)}`, status: 'error' as const })),
  ];

  it('thô = killed/(sample-invalid), error vào mẫu số; đã phân loại trừ equivalent alive', () => {
    const score = computeMutationScore(
      results,
      new Map([
        ['a0', 'equivalent'],
        ['a1', 'equivalent'],
        ['a2', 'missing-test'],
        ['k0', 'equivalent'], // trên killed: lõi bỏ qua
      ]),
    );
    expect(score.sample).toBe(100);
    expect(score.equivalent).toBe(2);
    expect(score.rawDenominator).toBe(95);
    expect(score.rawScore).toBeCloseTo(80 / 95, 12);
    expect(score.classifiedDenominator).toBe(93);
    expect(score.classifiedScore).toBeCloseTo(80 / 93, 12);
  });

  it('mẫu số 0 → score null tường minh, không 0/100 giả', () => {
    const allInvalid = computeMutationScore([
      { id: 'i0', status: 'invalid' },
      { id: 'i1', status: 'invalid' },
    ]);
    expect(allInvalid.rawScore).toBeNull();
    expect(allInvalid.classifiedScore).toBeNull();
    const allEquivalent = computeMutationScore(
      [{ id: 'a0', status: 'alive' }],
      new Map([['a0', 'equivalent']]),
    );
    expect(allEquivalent.rawScore).toBe(0);
    expect(allEquivalent.classifiedScore).toBeNull();
    expect(computeMutationScore([]).rawScore).toBeNull();
  });
});
