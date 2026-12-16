// Trace chương trình conformance GỘP (experiments/merged/, X-008/P5.9b)
// trên SoftPlc trong tiến trình: từng sel=1..14 chạy đúng scenario của
// experiments/E*/experiment.yaml và so với expected.trace tính tay.
// Đóng khoảng "chưa chạy trace từng sel" của PR #113 (trước đây chương
// trình gộp mới compile sạch + mapping test). Đây là bằng chứng T1
// (SoftPlc), KHÔNG phải bằng chứng PLCSIM live.
//
// Giới hạn khai rõ, không ép xanh:
// - E02/E12/E13 (nhóm STOP): SoftPlc không STOP CPU; test assert trace
//   + mã fault kỳ vọng (DIV_ZERO/CALL_DEPTH/ARRAY_RANGE) như harness
//   builtin. CPU PLCSIM có STOP hay không là kết quả live riêng.
// - E11: chỉ assert giá trị qua sym: như harness T1; offset layout
//   standard KHÔNG assert ở đây (Exp_IO gộp là DB chung; offset đo
//   riêng bằng kit VERIFY #11 — docs/verify-experiments.md/§2).
// - E14: expected.trace ghi cyclic=0 vì SoftPlc trong tiến trình
//   không lập lịch cyclic OB (notes trong experiment.yaml); test khớp
//   kỳ vọng T1 đó. Chu kỳ OB35 100 ms thật là đo live P5.9b, trace
//   live sẽ khác ở tag cyclic — đó là phép đo, không phải lỗi test này.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SoftPlc,
  buildTagAddressMap,
  dbNumbersForProgram,
  symbolicDbsFromProgram,
} from '@vcs/runtime-iec';
import { hasErrors, type TagDef } from '@vcs/schemas';
import { compileProject } from '@vcs/vendor-siemens';
import { compareTraces } from './compare.js';
import { loadExperiments } from './load.js';
import { EXPERIMENT_IDS, expectedTrace, type LoadedExperiment, type Trace } from './schema.js';

const EXP_DIR = join(process.cwd(), 'experiments');
const MERGED_DIR = join(EXP_DIR, 'merged');

/** Compile chương trình gộp đã commit (khớp generator: test scripts/). */
async function compileMerged(): Promise<ReturnType<typeof compileProject>['program']> {
  const names = ['Exp_IO.scl', ...EXPERIMENT_IDS.map((id) => `FC_${id}.scl`), 'Main.scl'];
  const sources = await Promise.all(
    names.map(async (name) => ({
      path: name,
      text: await readFile(join(MERGED_DIR, name), 'utf8'),
    })),
  );
  const { program, diagnostics } = compileProject(sources, { tags: [] });
  const errors = diagnostics.filter((d) => d.severity === 'error');
  expect(errors, JSON.stringify(errors)).toEqual([]);
  expect(hasErrors(diagnostics)).toBe(false);
  return program;
}

/** TagDef symbolic: Exp_IO.sel + tag giao diện tiền tố eXX_<tag>. */
function mergedTags(exp: LoadedExperiment): TagDef[] {
  const prefix = exp.def.id.toLowerCase();
  const byName = new Map<string, TagDef>();
  const add = (field: string, type: TagDef['type']): void => {
    if (!byName.has(field)) {
      byName.set(field, {
        name: `Exp_IO.${field}`,
        type,
        area: 'DB',
        address: `sym:"Exp_IO"."${field}"`,
        controller: 'PLC1',
      });
    }
  };
  add('sel', 'Int');
  for (const t of [...exp.def.interface.set, ...exp.def.interface.observe]) {
    add(`${prefix}_${t.name}`, t.type);
  }
  return [...byName.values()];
}

/** Chạy một sel trên SoftPlc mới (reset lạnh như harness) → trace logic. */
function runMergedSel(
  program: ReturnType<typeof compileProject>['program'],
  exp: LoadedExperiment,
  sel: number,
): Trace {
  const prefix = exp.def.id.toLowerCase();
  const registry = symbolicDbsFromProgram(program, dbNumbersForProgram(program));
  const tagMap = buildTagAddressMap(mergedTags(exp), { symbolicDbs: registry });
  const { scanMs, scans, steps } = exp.def.scenario;
  const plc = new SoftPlc(program, tagMap, { id: 'PLC1', scanPeriodMs: scanMs });
  plc.start();
  try {
    plc.write('Exp_IO.sel', sel);
    const stepsByScan = new Map(steps.map((s) => [s.scan, s.set]));
    const prevFaultCounts = new Map<string, number>();
    const trace: Trace = [];
    for (let scan = 1; scan <= scans; scan++) {
      for (const [name, value] of Object.entries(stepsByScan.get(scan) ?? {})) {
        plc.write(`Exp_IO.${prefix}_${name}`, value);
      }
      plc.step((scan - 1) * scanMs, scanMs);
      const values: Trace[number]['values'] = {};
      for (const t of exp.def.interface.observe) {
        values[t.name] = plc.read(`Exp_IO.${prefix}_${t.name}`);
      }
      const faults: string[] = [];
      for (const f of plc.getDiagnostics().faults) {
        if (f.count > (prevFaultCounts.get(f.code) ?? 0)) faults.push(f.code);
        prevFaultCounts.set(f.code, f.count);
      }
      trace.push({ scan, values, faults });
    }
    return trace;
  } finally {
    plc.stop();
  }
}

describe('chương trình gộp experiments/merged — trace từng sel (SoftPlc T1)', () => {
  it.each(EXPERIMENT_IDS.map((id, i) => [id, i + 1] as const))(
    '%s (sel=%i) trace khớp expected.trace',
    async (id, sel) => {
      const [exp] = await loadExperiments(EXP_DIR, [id]);
      if (exp === undefined) throw new Error(`không nạp được ${id}`);
      const program = await compileMerged();
      const trace = runMergedSel(program, exp, sel);
      const cmp = compareTraces(expectedTrace(exp.def), trace, { approx: exp.def.approx });
      expect(cmp.diffs, `${id} sel=${String(sel)} diffs`).toEqual([]);
      expect(cmp.status).toBe('PASS');
      expect(cmp.diffCount).toBe(0);
    },
  );

  it('sel=0 không chạy thí nghiệm nào (tag quan sát giữ 0)', async () => {
    const [exp] = await loadExperiments(EXP_DIR, ['E01']);
    if (exp === undefined) throw new Error('không nạp được E01');
    const program = await compileMerged();
    const trace = runMergedSel(program, exp, 0);
    expect(trace.map((s) => s.values['q'])).toEqual([0, 0]);
    expect(trace.flatMap((s) => s.faults)).toEqual([]);
  });
});
