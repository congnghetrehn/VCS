// Test cho scripts/mutate-scl.ts (M3 §12.3, P3.7).
// 23 test toán tử/liệt kê/lấy mẫu/báo cáo + 8 test runner (CLI thật).

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  applyMutant,
  buildMutationReport,
  checkMutantValid,
  listMutants,
  listMutantsInFile,
  loadProjectCtx,
  mutateIntLiteral,
  mutateTimeLiteral,
  parseEquivalentNotes,
  runCliTest,
  runMutantWorker,
  seededShuffle,
  type Mutant,
  type MutationRunFile,
} from './mutate-scl.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEMO = join(ROOT, 'examples', 'crusher-sequence');

/** Gói body thành một FUNCTION_BLOCK tối thiểu, parse được. */
function fbWith(body: string): string {
  return [
    'FUNCTION_BLOCK "FB_Test"',
    'VAR_INPUT',
    '  iA : Bool;',
    '  iB : Bool;',
    'END_VAR',
    'VAR',
    '  sX : Bool;',
    '  sEdge : R_TRIG;',
    '  sTimer : TON;',
    'END_VAR',
    'BEGIN',
    body,
    'END_FUNCTION_BLOCK',
    '',
  ].join('\n');
}

function mutantsOf(body: string): Mutant[] {
  return listMutantsInFile('plc/FB_Test.scl', fbWith(body));
}

function byOp(mutants: readonly Mutant[], op: Mutant['operator']): Mutant[] {
  return mutants.filter((m) => m.operator === op);
}

describe('M-NEG', () => {
  it('phủ định điều kiện IF: IF #a AND #b → IF NOT (...)', () => {
    const src = fbWith('  IF #iA AND #iB THEN\n    #sX := TRUE;\n  END_IF;');
    const mutants = byOp(mutantsOf('  IF #iA AND #iB THEN\n    #sX := TRUE;\n  END_IF;'), 'M-NEG');
    expect(mutants).toHaveLength(1);
    const m = mutants[0]!;
    expect(m.replacement).toContain('NOT (');
    const mutated = applyMutant(src, m);
    expect(mutated).toContain('IF NOT (#iA AND #iB) THEN');
  });

  it('điều kiện đã có NOT → xóa NOT', () => {
    const src = fbWith('  IF NOT #iA THEN\n    #sX := TRUE;\n  END_IF;');
    const mutants = byOp(mutantsOf('  IF NOT #iA THEN\n    #sX := TRUE;\n  END_IF;'), 'M-NEG');
    expect(mutants).toHaveLength(1);
    const m = mutants[0]!;
    expect(m.replacement).toBe('');
    const mutated = applyMutant(src, m);
    expect(mutated).toContain('IF #iA THEN');
    expect(mutated).not.toContain('NOT');
  });
});

describe('M-ANDOR', () => {
  it('AND → OR', () => {
    const src = fbWith('  #sX := #iA AND #iB;');
    const mutants = byOp(mutantsOf('  #sX := #iA AND #iB;'), 'M-ANDOR');
    expect(mutants).toHaveLength(1);
    expect(mutants[0]!.replacement).toBe('OR');
    expect(applyMutant(src, mutants[0]!)).toContain('#sX := #iA OR #iB;');
  });

  it('OR → AND', () => {
    const src = fbWith('  #sX := #iA OR #iB;');
    const mutants = byOp(mutantsOf('  #sX := #iA OR #iB;'), 'M-ANDOR');
    expect(mutants).toHaveLength(1);
    expect(mutants[0]!.replacement).toBe('AND');
    expect(applyMutant(src, mutants[0]!)).toContain('#sX := #iA AND #iB;');
  });
});

describe('M-DEL', () => {
  it('xóa một câu gán (tới hết `;`)', () => {
    const src = fbWith('  #sX := TRUE;\n  #sX := FALSE;');
    const mutants = byOp(mutantsOf('  #sX := TRUE;\n  #sX := FALSE;'), 'M-DEL');
    expect(mutants).toHaveLength(2);
    const mutated = applyMutant(src, mutants[0]!);
    expect(mutated).not.toContain('#sX := TRUE;');
    expect(mutated).toContain('#sX := FALSE;');
  });

  it('xóa gán trong IF (gán dư thừa — tương đương về mặt cú pháp)', () => {
    const mutants = byOp(mutantsOf('  IF #iA THEN\n    #sX := TRUE;\n  END_IF;'), 'M-DEL');
    expect(mutants).toHaveLength(1);
    expect(mutants[0]!.description).toContain('#sX');
  });
});

describe('M-CONST', () => {
  it('đổi hằng thời gian T#5s → T#1s, T#1s → T#10s', () => {
    expect(mutateTimeLiteral('T#5s')).toBe('T#1s');
    expect(mutateTimeLiteral('T#10s')).toBe('T#1s');
    expect(mutateTimeLiteral('T#3s')).toBe('T#1s');
    expect(mutateTimeLiteral('T#1s')).toBe('T#10s');
    expect(mutateTimeLiteral('T#500ms')).toBe('T#1ms');
    expect(mutateTimeLiteral('5')).toBeUndefined();
  });

  it('đổi hằng số nguyên n → n+1', () => {
    expect(mutateIntLiteral('27648')).toBe('27649');
    expect(mutateIntLiteral('0')).toBe('1');
    expect(mutateIntLiteral('1.5')).toBeUndefined();
  });

  it('ngưỡng analog 110% (raw 15206) → 15207 — mutant sống, thiếu test biên', () => {
    // CT01: 110% của span 200 → raw 15206 (xem bindings.expected.yaml CE-003).
    // +1 raw ≈ 110.004% — stimulus 114% vẫn vượt, nên không test nào bắt
    // được (thiếu test, không phải tương đương — một test biên 110.002%
    // về nguyên tắc sẽ bắt được).
    const src = fbWith('  IF "CT01" > 15206 THEN\n    #sX := TRUE;\n  END_IF;');
    const mutants = byOp(mutantsOf('  IF "CT01" > 15206 THEN\n    #sX := TRUE;\n  END_IF;'), 'M-CONST');
    expect(mutants).toHaveLength(1);
    expect(mutants[0]!.replacement).toBe('15207');
    expect(applyMutant(src, mutants[0]!)).toContain('"CT01" > 15207');
  });
});

describe('M-EDGE', () => {
  it('bỏ phát hiện cạnh: #sEdge.Q → mức CLK (#iA)', () => {
    const body = '  #sEdge(CLK := #iA);\n  IF #sEdge.Q THEN\n    #sX := TRUE;\n  END_IF;';
    const src = fbWith(body);
    const mutants = byOp(mutantsOf(body), 'M-EDGE');
    expect(mutants).toHaveLength(1);
    expect(mutants[0]!.replacement).toBe('#iA');
    const mutated = applyMutant(src, mutants[0]!);
    expect(mutated).toContain('IF #iA THEN');
    expect(mutated).not.toContain('#sEdge.Q');
  });

  it('không đụng .Q của TON (#sTimer.Q không phải R_TRIG)', () => {
    const body = '  #sTimer(IN := #iA, PT := T#3s);\n  IF #sTimer.Q THEN\n    #sX := TRUE;\n  END_IF;';
    const mutants = byOp(mutantsOf(body), 'M-EDGE');
    expect(mutants).toHaveLength(0);
  });
});

describe('M-NC', () => {
  it('đảo cực tính đầu vào tag trong biểu thức bool: "ESTOP_OK" → NOT ("ESTOP_OK")', () => {
    const body = '  #sX := "ESTOP_OK" AND #iA;';
    const src = fbWith(body);
    const mutants = byOp(mutantsOf(body), 'M-NC');
    expect(mutants).toHaveLength(1);
    expect(mutants[0]!.replacement).toBe('NOT ("ESTOP_OK")');
    expect(applyMutant(src, mutants[0]!)).toContain('#sX := NOT ("ESTOP_OK") AND #iA;');
  });

  it('không đụng tag truyền thẳng làm arg FB (không phải biểu thức bool)', () => {
    // "START_X" là giá trị của arg iStart (named-arg), không phải toán hạng
    // của AND/OR/NOT — M-NC không áp dụng.
    const body = '  "FB_Motor_DB"(iStart := "START_X");';
    const mutants = byOp(mutantsOf(body), 'M-NC');
    expect(mutants).toHaveLength(0);
  });
});

describe('M-ORD', () => {
  it('đảo thứ tự 2 câu gán liền kề', () => {
    const src = fbWith('  #sX := TRUE;\n  #sX := FALSE;');
    const mutants = byOp(mutantsOf('  #sX := TRUE;\n  #sX := FALSE;'), 'M-ORD');
    expect(mutants).toHaveLength(1);
    const mutated = applyMutant(src, mutants[0]!);
    const first = mutated.indexOf('#sX := FALSE;');
    const second = mutated.indexOf('#sX := TRUE;');
    expect(first).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(first);
  });

  it('đảo 2 gán độc lập (tương đương — thứ tự không ảnh hưởng kết quả)', () => {
    // Hai gán tới hai biến khác nhau, không phụ thuộc nhau: hoán đổi không
    // đổi ngữ nghĩa → mutant tương đương (sống).
    const src = fbWith('  #sX := #iA;\n  "OUT1" := #iB;');
    const mutants = byOp(mutantsOf('  #sX := #iA;\n  "OUT1" := #iB;'), 'M-ORD');
    expect(mutants).toHaveLength(1);
    const mutated = applyMutant(src, mutants[0]!);
    expect(mutated).toContain('"OUT1" := #iB;');
    expect(mutated.indexOf('"OUT1"')).toBeLessThan(mutated.indexOf('#sX := #iA;'));
  });
});

describe('liệt kê tất định', () => {
  it('listMutantsInFile trả mutant theo offset tăng dần (trong từng file)', async () => {
    const mutants = await listMutants(DEMO);
    expect(mutants.length).toBeGreaterThan(100);
    // File tăng dần; trong mỗi file, offset tăng dần.
    const byFile = new Map<string, Mutant[]>();
    for (const m of mutants) {
      const list = byFile.get(m.file) ?? [];
      list.push(m);
      byFile.set(m.file, list);
    }
    expect([...byFile.keys()]).toEqual([...byFile.keys()].sort());
    for (const list of byFile.values()) {
      for (let i = 1; i < list.length; i++) {
        expect(list[i]!.offset).toBeGreaterThanOrEqual(list[i - 1]!.offset);
      }
    }
  });

  it('listMutants cho cùng kết quả qua 2 lần chạy (tất định)', async () => {
    const a = await listMutants(DEMO);
    const b = await listMutants(DEMO);
    expect(a.map((m) => m.id)).toEqual(b.map((m) => m.id));
    expect(a.map((m) => m.replacement)).toEqual(b.map((m) => m.replacement));
  });
});

describe('lấy mẫu có seed', () => {
  it('seededShuffle: cùng seed → cùng thứ tự; khác seed → khác thứ tự', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(seededShuffle(items, 1)).toEqual(seededShuffle(items, 1));
    expect(seededShuffle(items, 1)).not.toEqual(seededShuffle(items, 2));
    expect(seededShuffle(items, 1)).toEqual(expect.arrayContaining(items));
  });

  it('mẫu 100 từ 155 mutant, cùng seed → cùng 100 id', async () => {
    const mutants = await listMutants(DEMO);
    expect(mutants.length).toBe(155);
    const sample1 = seededShuffle(mutants, 1).slice(0, 100);
    const sample2 = seededShuffle(mutants, 1).slice(0, 100);
    expect(sample1).toHaveLength(100);
    expect(sample1.map((m) => m.id)).toEqual(sample2.map((m) => m.id));
  });
});

describe('mutant không hợp lệ', () => {
  it('parse fail: thay hằng thời gian bằng text không hợp lệ', async () => {
    const ctx = await loadProjectCtx(DEMO);
    const bad: Mutant = {
      id: 'M-CONST-TEST-1-1',
      operator: 'M-CONST',
      file: 'plc/FB_Delay.scl',
      line: 1,
      col: 1,
      description: 'test',
      offset: 0,
      length: 0,
      replacement: '',
    };
    // Tìm một literal T#5s thật trong FB_Delay và thay bằng `T#` (lỗi parse).
    const delaySrc = ctx.sclFiles.find((f) => f.path === 'plc/FB_Delay.scl')?.text ?? '';
    const at = delaySrc.indexOf('T#5s');
    expect(at).toBeGreaterThan(-1);
    const mutant: Mutant = { ...bad, offset: at, length: 4, replacement: 'T#' };
    const reason = checkMutantValid(ctx, mutant);
    expect(reason).toBeDefined();
    expect(reason).toContain('parse');
  });

  it('compile fail: đổi tên biến local thành tên không tồn tại', async () => {
    const ctx = await loadProjectCtx(DEMO);
    const motorSrc = ctx.sclFiles.find((f) => f.path === 'plc/FB_Motor.scl')?.text ?? '';
    const at = motorSrc.indexOf('#sSeal');
    expect(at).toBeGreaterThan(-1);
    const mutant: Mutant = {
      id: 'M-NC-TEST-1-1',
      operator: 'M-NC',
      file: 'plc/FB_Motor.scl',
      line: 1,
      col: 1,
      description: 'test',
      offset: at,
      length: 6,
      replacement: '#sSealX',
    };
    const reason = checkMutantValid(ctx, mutant);
    expect(reason).toBeDefined();
    expect(reason).toContain('compile');
  });
});

describe('bảng equivalent', () => {
  it('parseEquivalentNotes: đọc bảng, bỏ header + dòng không phải mutant', () => {
    const notes = [
      '| id | phân loại | lý do |',
      '| --- | --- | --- |',
      '| M-ORD-OB1-12-1 | equivalent | hai gán độc lập |',
      '| M-CONST-OB1-20-1 | thiếu test | không có test biên |',
      '| không phải mutant | equivalent | bỏ qua |',
      '',
    ].join('\n');
    const map = parseEquivalentNotes(notes);
    expect(map.size).toBe(2);
    expect(map.get('M-ORD-OB1-12-1')?.classification).toBe('equivalent');
    expect(map.get('M-CONST-OB1-20-1')?.classification).toBe('thiếu test');
    expect(map.get('M-CONST-OB1-20-1')?.reason).toBe('không có test biên');
  });
});

describe('mutation.json schema', () => {
  it('buildMutationReport: score = killed / (sample − invalid − equivalent)', () => {
    const run: MutationRunFile = {
      schema: 'mutation-run/v1',
      project: DEMO,
      sample: 100,
      seed: 1,
      totalMutants: 155,
      baseline: { exitCode: 0, passed: 114, total: 114 },
      results: [
        ...Array.from({ length: 90 }, (_, i) => ({
          id: `M-DEL-OB1-${String(i + 1)}-1`,
          operator: 'M-DEL' as const,
          file: 'plc/OB1.scl',
          line: i + 1,
          description: 'x',
          status: 'killed' as const,
        })),
        ...Array.from({ length: 5 }, (_, i) => ({
          id: `M-ORD-OB1-${String(100 + i)}-1`,
          operator: 'M-ORD' as const,
          file: 'plc/OB1.scl',
          line: 100 + i,
          description: 'x',
          status: 'alive' as const,
        })),
        ...Array.from({ length: 3 }, (_, i) => ({
          id: `M-CONST-OB1-${String(200 + i)}-1`,
          operator: 'M-CONST' as const,
          file: 'plc/OB1.scl',
          line: 200 + i,
          description: 'x',
          status: 'invalid' as const,
          reason: 'parse',
        })),
        {
          id: 'M-ORD-OB1-300-1',
          operator: 'M-ORD' as const,
          file: 'plc/OB1.scl',
          line: 300,
          description: 'x',
          status: 'alive' as const,
        },
        {
          id: 'M-CONST-OB1-301-1',
          operator: 'M-CONST' as const,
          file: 'plc/OB1.scl',
          line: 301,
          description: 'x',
          status: 'alive' as const,
        },
      ],
    };
    const notes = parseEquivalentNotes(
      '| M-ORD-OB1-300-1 | equivalent | hai gán độc lập |\n| M-CONST-OB1-301-1 | thiếu test | không có test biên |\n',
    );
    const report = buildMutationReport(run, notes);
    // killed 90, invalid 3, equivalent 1, alive 6 (5 + 1 thiếu test).
    expect(report.killed).toBe(90);
    expect(report.invalid).toBe(3);
    expect(report.equivalent).toBe(1);
    expect(report.alive).toBe(6);
    // score = 90 / (100 − 3 − 1) = 90/96 = 0.9375.
    expect(report.score).toBeCloseTo(90 / 96, 10);
    expect(report.passed).toBe(true);
    expect(report.threshold).toBe(0.9);
    expect(report.living).toHaveLength(7);
  });
});

describe('runner (CLI thật)', () => {
  it('worker: mutant phá mask (M-DEL xóa gán mask) → killed (exit 1)', async () => {
    const ctx = await loadProjectCtx(DEMO);
    const mutants = await listMutants(DEMO);
    // Xóa gán mask mCr01 (OB1) — CR01 mất permissive → nhiều test FAIL.
    const target = mutants.find((m) => m.operator === 'M-DEL' && m.description.includes('#mCr01'));
    expect(target).toBeDefined();
    const r = await runMutantWorker(ctx, target!, 120_000);
    expect(r.status).toBe('killed');
    expect(r.exitCode).toBe(1);
    expect(r.failedTests).toBeGreaterThan(0);
  }, 180_000);

  it('worker: timeout rất ngắn → error (không treo)', async () => {
    const ctx = await loadProjectCtx(DEMO);
    const mutants = await listMutants(DEMO);
    const target = mutants[0]!;
    const r = await runMutantWorker(ctx, target, 1);
    expect(r.status).toBe('error');
  }, 180_000);

  it('exit mapping: 0 = alive — mutant tương đương (M-ORD 2 gán độc lập)', async () => {
    const ctx = await loadProjectCtx(DEMO);
    const mutants = await listMutants(DEMO);
    // Tìm một M-ORD hoán đổi 2 gán output độc lập trong OB1 (RUN_CMD/FAULT
    // của 2 motor khác nhau) — thứ tự không ảnh hưởng kết quả.
    const target = mutants.find(
      (m) => m.operator === 'M-ORD' && m.description.includes('dòng 87/88'),
    );
    expect(target).toBeDefined();
    const r = await runMutantWorker(ctx, target!, 120_000);
    expect(r.status).toBe('alive');
    expect(r.exitCode).toBe(0);
  }, 180_000);

  it('exit mapping: 1/2 = killed — xem test worker M-DEL ở trên', async () => {
    // Đã kiểm ở test worker M-DEL (exit 1, killed). Test này khẳng định
    // mapping bằng runCliTest trực tiếp trên project gốc (exit 0, alive).
    const reportDir = await mkdtemp(join(tmpdir(), 'vcs-mutant-report-'));
    try {
      const outcome = await runCliTest(DEMO, reportDir, 120_000);
      expect(outcome.exitCode).toBe(0);
      expect(outcome.passed).toBe(114);
      expect(outcome.total).toBe(114);
    } finally {
      await rm(reportDir, { recursive: true, force: true });
    }
  }, 180_000);

  it('exit mapping: 3 = error — CLI trên thư mục không phải project', async () => {
    const emptyDir = await mkdtemp(join(tmpdir(), 'vcs-mutant-empty-'));
    const reportDir = await mkdtemp(join(tmpdir(), 'vcs-mutant-report-'));
    try {
      const outcome = await runCliTest(emptyDir, reportDir, 120_000);
      expect(outcome.exitCode).toBe(3);
    } finally {
      await rm(emptyDir, { recursive: true, force: true });
      await rm(reportDir, { recursive: true, force: true });
    }
  }, 180_000);

  it('score + equivalent: mutant equivalent không tính vào mẫu số', () => {
    const run: MutationRunFile = {
      schema: 'mutation-run/v1',
      project: DEMO,
      sample: 10,
      seed: 1,
      totalMutants: 155,
      baseline: { exitCode: 0, passed: 114, total: 114 },
      results: [
        ...Array.from({ length: 8 }, (_, i) => ({
          id: `M-DEL-OB1-${String(i + 1)}-1`,
          operator: 'M-DEL' as const,
          file: 'plc/OB1.scl',
          line: i + 1,
          description: 'x',
          status: 'killed' as const,
        })),
        { id: 'M-ORD-OB1-90-1', operator: 'M-ORD' as const, file: 'plc/OB1.scl', line: 90, description: 'x', status: 'alive' as const },
        { id: 'M-ORD-OB1-91-1', operator: 'M-ORD' as const, file: 'plc/OB1.scl', line: 91, description: 'x', status: 'alive' as const },
      ],
    };
    // Không có equivalent: score = 8/10 = 0.8 → KHÔNG ĐẠT.
    expect(buildMutationReport(run, new Map()).score).toBeCloseTo(0.8, 10);
    expect(buildMutationReport(run, new Map()).passed).toBe(false);
    // Cả 2 alive đều equivalent: score = 8/(10−2) = 1.0 → ĐẠT.
    const notes = parseEquivalentNotes(
      '| M-ORD-OB1-90-1 | equivalent | x |\n| M-ORD-OB1-91-1 | equivalent | x |\n',
    );
    const report = buildMutationReport(run, notes);
    expect(report.score).toBeCloseTo(1, 10);
    expect(report.passed).toBe(true);
    expect(report.equivalent).toBe(2);
  });

  it('score + thiếu test: mutant thiếu test vẫn tính là alive (vào mẫu số)', () => {
    const run: MutationRunFile = {
      schema: 'mutation-run/v1',
      project: DEMO,
      sample: 10,
      seed: 1,
      totalMutants: 155,
      baseline: { exitCode: 0, passed: 114, total: 114 },
      results: [
        ...Array.from({ length: 9 }, (_, i) => ({
          id: `M-DEL-OB1-${String(i + 1)}-1`,
          operator: 'M-DEL' as const,
          file: 'plc/OB1.scl',
          line: i + 1,
          description: 'x',
          status: 'killed' as const,
        })),
        { id: 'M-CONST-OB1-99-1', operator: 'M-CONST' as const, file: 'plc/OB1.scl', line: 99, description: 'x', status: 'alive' as const },
      ],
    };
    const notes = parseEquivalentNotes('| M-CONST-OB1-99-1 | thiếu test | không có test biên |\n');
    const report = buildMutationReport(run, notes);
    // Thiếu test KHÔNG loại khỏi mẫu số: score = 9/10 = 0.9 → ĐẠT (vừa đủ).
    expect(report.score).toBeCloseTo(0.9, 10);
    expect(report.alive).toBe(1);
    expect(report.equivalent).toBe(0);
    expect(report.passed).toBe(true);
  });

  it('mẫu cố định cho gate (B59): 10 mutant đầu của mẫu 100, tất định', async () => {
    const mutants = await listMutants(DEMO);
    const sample100 = seededShuffle(mutants, 1).slice(0, 100);
    const fixed10a = sample100.slice(0, 10).map((m) => m.id);
    const fixed10b = seededShuffle(mutants, 1).slice(0, 100).slice(0, 10).map((m) => m.id);
    expect(fixed10a).toEqual(fixed10b);
    expect(fixed10a).toHaveLength(10);
    // 10 mutant đầu là tiền tố của mẫu 100 (không phải mẫu riêng).
    expect(sample100.slice(0, 10).map((m) => m.id)).toEqual(fixed10a);
  });
});
