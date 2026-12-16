// So sánh trace conformance — thuần, tất định (M5 §10.3, P5.9a).
// Real so Object.is sau Math.fround như golden M1; approx chỉ khi kịch bản
// khai rõ (A4). Diff hiển thị có giới hạn nhưng đếm đủ (B1/OQ-461).

import type { ConformanceValue, DiffEntry, Trace } from './schema.js';

/** Giới hạn diff liệt kê trong report (đếm vẫn đủ). */
export const DIFF_DISPLAY_LIMIT = 50;

export interface CompareOptions {
  /** eps theo tag cho so xấp xỉ; vắng mặt = so chính xác. */
  approx?: Readonly<Record<string, number>>;
  displayLimit?: number;
}

export interface CompareResult {
  status: 'PASS' | 'DIFF';
  diffs: DiffEntry[];
  diffCount: number;
}

/** Hai giá trị bằng nhau theo luật conformance (Real: fround + Object.is). */
export function valuesEqual(
  a: ConformanceValue | undefined,
  b: ConformanceValue | undefined,
  eps: number | undefined,
): boolean {
  if (a === undefined || b === undefined) return a === b;
  if (typeof a === 'number' && typeof b === 'number') {
    if (eps !== undefined) return Math.abs(a - b) <= eps;
    return Object.is(Math.fround(a), Math.fround(b));
  }
  return Object.is(a, b);
}

/**
 * So trace target với trace builtin/kỳ vọng từng scan/tag.
 * Fault cũng là một "tag" ảo `__faults` (chuỗi mã nối bằng dấu phẩy, đã sắp)
 * để DIFF về fault lộ ra cùng định dạng — không nuốt im lặng.
 */
export function compareTraces(builtin: Trace, target: Trace, opts: CompareOptions = {}): CompareResult {
  const limit = opts.displayLimit ?? DIFF_DISPLAY_LIMIT;
  const diffs: DiffEntry[] = [];
  let diffCount = 0;
  const push = (d: DiffEntry): void => {
    diffCount++;
    if (diffs.length < limit) diffs.push(d);
  };
  const builtinByScan = new Map(builtin.map((s) => [s.scan, s]));
  const targetByScan = new Map(target.map((s) => [s.scan, s]));
  const scans = [...new Set([...builtinByScan.keys(), ...targetByScan.keys()])].sort((a, b) => a - b);
  for (const scan of scans) {
    const b = builtinByScan.get(scan);
    const t = targetByScan.get(scan);
    const tags = [...new Set([...Object.keys(b?.values ?? {}), ...Object.keys(t?.values ?? {})])].sort();
    for (const tag of tags) {
      const bv = b?.values[tag];
      const tv = t?.values[tag];
      if (!valuesEqual(bv, tv, opts.approx?.[tag])) {
        push({ scan, tag, builtin: bv, target: tv });
      }
    }
    const bFaults = [...(b?.faults ?? [])].sort().join(',');
    const tFaults = [...(t?.faults ?? [])].sort().join(',');
    if (bFaults !== tFaults) {
      push({ scan, tag: '__faults', builtin: bFaults, target: tFaults });
    }
  }
  return { status: diffCount === 0 ? 'PASS' : 'DIFF', diffs, diffCount };
}

/** Gợi ý sửa docs/semantics.md cho một DIFF (không tự sửa — B7 M5-plan). */
export function semanticsHint(semanticsRef: string, diffs: readonly DiffEntry[]): string {
  if (diffs.length === 0) return '';
  const first = diffs[0] as DiffEntry;
  return (
    `DIFF đầu tiên scan ${String(first.scan)} tag '${first.tag}': builtin=${formatValue(first.builtin)} ` +
    `target=${formatValue(first.target)}. Đối chiếu ${semanticsRef}; nếu PLCSIM đúng thì sửa ` +
    `docs/semantics.md (đánh dấu VERIFIED + version) và sinh golden expectedFrom: plcsim riêng cho ` +
    `version này qua SCR — không sửa runtime/golden chung im lặng.`
  );
}

export function formatValue(v: ConformanceValue | undefined): string {
  if (v === undefined) return '(thiếu)';
  if (typeof v === 'number' && !Number.isInteger(v)) {
    // Kèm bit pattern fround để diff Real không bị làm tròn hiển thị che (§4).
    const buf = new DataView(new ArrayBuffer(4));
    buf.setFloat32(0, v);
    return `${String(v)} [f32 0x${buf.getUint32(0).toString(16).padStart(8, '0')}]`;
  }
  return String(v);
}

/** E14 live: so tuong doi — scans tang dan, cyclic khong giam va tang >=1. */
export function compareE14Relative(target: Trace): CompareResult {
  const diffs: DiffEntry[] = [];
  let prevScans = -Infinity;
  let prevCyclic = -Infinity;
  let firstCyclic: number | undefined;
  let lastCyclic = 0;
  for (const s of target) {
    const scans = s.values['scans'];
    const cyclic = s.values['cyclic'];
    if (typeof scans !== 'number' || scans <= prevScans) {
      diffs.push({ scan: s.scan, tag: 'scans', builtin: 'tang dan', target: scans });
    }
    if (typeof cyclic !== 'number' || cyclic < prevCyclic) {
      diffs.push({ scan: s.scan, tag: 'cyclic', builtin: 'khong giam', target: cyclic });
    }
    if (typeof scans === 'number') prevScans = scans;
    if (typeof cyclic === 'number') {
      firstCyclic ??= cyclic;
      prevCyclic = cyclic;
      lastCyclic = cyclic;
    }
  }
  if (firstCyclic === undefined || lastCyclic - firstCyclic < 1) {
    diffs.push({ scan: target.length, tag: 'cyclic', builtin: 'tang >=1', target: lastCyclic });
  }
  return { status: diffs.length === 0 ? 'PASS' : 'DIFF', diffs, diffCount: diffs.length };
}
