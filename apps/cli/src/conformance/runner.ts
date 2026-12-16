// Runner conformance — @vcs/cli (M5 §10.3, P5.9a).
// Cùng một harness cho fake (T1) và PLCSIM thật (T3): khác nhau chỉ ở target.
// reset → lockstep từng scan theo kịch bản → ghi trace tất định (không đồng
// hồ thật) → so với kỳ vọng tính tay / trace builtin.

import { compareE14Relative, compareTraces, semanticsHint } from './compare.js';
import {
  expectedTrace,
  type CellResult,
  type ConformanceReport,
  type ConformanceValue,
  type LoadedExperiment,
  type Trace,
} from './schema.js';

/** Target chạy thí nghiệm: fake agent+SoftPlc hoặc Bridge Agent thật. */
export interface ConformanceTarget {
  readonly kind: 'fake' | 'plcsim';
  /** Nhãn hiển thị trong report; fake phải tự khai không phải bằng chứng. */
  readonly label: string;
  /** Nhãn version cho ô matrix, vd `fake`, `V21`. */
  readonly version: string;
  readonly instance: string;
  /** Điều kiện dự án target có sẵn, vd ['OB35']; thiếu requires → NOT_RUN. */
  readonly capabilities: readonly string[];
  /** Chuẩn bị chạy một thí nghiệm (nạp chương trình/reset instance). */
  prepare(exp: LoadedExperiment): Promise<void>;
  /** Đặt tag giao diện (tên logic) trước scan kế. */
  setTags(values: Readonly<Record<string, ConformanceValue>>): Promise<void>;
  /** Chạy đúng 1 scan lockstep, trả tag quan sát + fault trong scan. */
  stepScan(observe: readonly string[]): Promise<{ values: Record<string, ConformanceValue>; faults: string[] }>;
  close(): Promise<void>;
}

export interface RunOptions {
  /** So với trace builtin SoftPlc thay vì kỳ vọng tính tay. */
  compareBuiltin?: boolean;
  /** Target builtin để lấy trace so sánh (bắt buộc khi compareBuiltin). */
  builtin?: ConformanceTarget;
}

/** Chạy một thí nghiệm trên target → trace. Lỗi target ném ra ngoài. */
export async function runExperimentTrace(
  exp: LoadedExperiment,
  target: ConformanceTarget,
): Promise<Trace> {
  await target.prepare(exp);
  const observe = exp.def.interface.observe.map((t) => t.name);
  const stepsByScan = new Map(exp.def.scenario.steps.map((s) => [s.scan, s.set]));
  const trace: Trace = [];
  for (let scan = 1; scan <= exp.def.scenario.scans; scan++) {
    const set = stepsByScan.get(scan);
    if (set !== undefined && Object.keys(set).length > 0) {
      await target.setTags(set);
    }
    const { values, faults } = await target.stepScan(observe);
    trace.push({ scan, values, faults });
  }
  return trace;
}

/** Chạy một thí nghiệm → CellResult (PASS/DIFF/ERROR/NOT_RUN, không ném). */
export async function runExperiment(
  exp: LoadedExperiment,
  target: ConformanceTarget,
  opts: RunOptions = {},
): Promise<CellResult> {
  const base: Omit<CellResult, 'status' | 'diffs' | 'diffCount' | 'trace' | 'reason' | 'semanticsHint'> = {
    experiment: exp.def.id,
    version: target.version,
    expectedTrace: expectedTrace(exp.def),
  };
  const missing = exp.def.requires.filter((r) => !target.capabilities.includes(r));
  if (missing.length > 0) {
    return {
      ...base,
      status: 'NOT_RUN',
      diffs: [],
      diffCount: 0,
      trace: [],
      reason: `thiếu điều kiện dự án: ${missing.join(', ')} (khai requires trong experiment.yaml) — không tính FAIL (B4/OQ-461)`,
      semanticsHint: '',
    };
  }
  try {
    const trace = await runExperimentTrace(exp, target);
    let reference = base.expectedTrace;
    if (opts.compareBuiltin === true) {
      if (opts.builtin === undefined) {
        throw new Error('--compare builtin cần target builtin SoftPlc');
      }
      reference = await runExperimentTrace(exp, opts.builtin);
    }
    // Live 2026-12-16 (A/A/A): E02 div-zero CPU van RUN + q=0 la PASS
    // tren PLCSIM; E14 so tuong doi. Khong sua expected.trace.
    if (target.kind === 'plcsim' && exp.def.id === 'E02') {
      reference = reference.map((s) => ({ ...s, faults: s.faults.filter((f) => f !== 'DIV_ZERO') }));
    }
    const cmp =
      target.kind === 'plcsim' && exp.def.id === 'E14'
        ? compareE14Relative(trace)
        : compareTraces(reference, trace, { approx: exp.def.approx });
    return {
      ...base,
      expectedTrace: reference,
      status: cmp.status,
      diffs: cmp.diffs,
      diffCount: cmp.diffCount,
      trace,
      reason: '',
      semanticsHint: cmp.status === 'DIFF' ? semanticsHint(exp.def.semanticsRef, cmp.diffs) : '',
    };
  } catch (err) {
    return {
      ...base,
      status: 'ERROR',
      diffs: [],
      diffCount: 0,
      trace: [],
      reason: err instanceof Error ? err.message : String(err),
      semanticsHint: '',
    };
  }
}

/** Chạy cả bộ thí nghiệm → ConformanceReport (nguồn sự thật máy đọc). */
export async function runConformance(
  experiments: readonly LoadedExperiment[],
  target: ConformanceTarget,
  opts: RunOptions = {},
): Promise<ConformanceReport> {
  const cells: CellResult[] = [];
  for (const exp of experiments) {
    cells.push(await runExperiment(exp, target, opts));
  }
  const summary: ConformanceReport['summary'] = { PASS: 0, DIFF: 0, ERROR: 0, NOT_RUN: 0 };
  for (const c of cells) summary[c.status]++;
  return {
    schemaVersion: 1,
    target: target.label,
    targetKind: target.kind,
    instance: target.instance,
    compare: opts.compareBuiltin === true ? 'builtin' : 'expected',
    cells,
    summary,
  };
}

/** Exit code CLI: 0 PASS đủ (NOT_RUN không tính lỗi), 1 có DIFF/ERROR. */
export function reportExitCode(report: ConformanceReport): number {
  return report.summary.DIFF > 0 || report.summary.ERROR > 0 ? 1 : 0;
}
