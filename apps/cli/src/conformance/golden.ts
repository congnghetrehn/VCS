// Sinh golden YAML từ trace conformance — @vcs/cli (M5 §10.1/§10.3, P5.9a).
// Golden theo schema M1 (expectedFrom + version). Không bao giờ ghi đè file
// expectedFrom: plcsim bằng kết quả fake; T1 fake ghi expectedFrom: spec
// kèm ghi chú fake — không giả danh plcsim (plan §3 mục 4).

import { stringify } from 'yaml';
import { interfaceTags } from './load.js';
import { ConformanceError, type CellResult, type LoadedExperiment } from './schema.js';

export interface GoldenVersion {
  tiaVersion?: string;
  plcsimVersion?: string;
  firmware?: string;
}

export interface GoldenWritePlan {
  filename: string;
  text: string;
}

/**
 * Dựng nội dung golden cho một cell. `source` quyết expectedFrom:
 * fake → 'spec' (+ mô tả ghi rõ fake), plcsim → 'plcsim' + version.
 */
export function goldenFromCell(
  exp: LoadedExperiment,
  cell: CellResult,
  source: 'fake' | 'plcsim',
  version?: GoldenVersion,
): GoldenWritePlan {
  if (cell.trace.length === 0) {
    throw new ConformanceError(
      'CONF-004',
      `${exp.def.id}: không sinh golden từ cell ${cell.status} không có trace`,
    );
  }
  const expectedFrom = source === 'plcsim' ? 'plcsim' : 'spec';
  const stepsByScan = new Map(exp.def.scenario.steps.map((s) => [s.scan, s.set]));
  const steps = cell.trace.map((scan) => {
    const set: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(stepsByScan.get(scan.scan) ?? {})) {
      set[`Exp_IO.${name}`] = value;
    }
    const expect: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(scan.values)) {
      expect[`Exp_IO.${name}`] = value;
    }
    return {
      t: scan.scan * exp.def.scenario.scanMs,
      ...(Object.keys(set).length > 0 ? { set } : {}),
      expect,
      ...(scan.faults.length > 0 ? { faults: scan.faults } : {}),
    };
  });
  const doc: Record<string, unknown> = {
    id: `conformance-${exp.def.id.toLowerCase()}-${cell.version.toLowerCase()}`,
    description:
      source === 'plcsim'
        ? `${exp.def.title} — đo live PLCSIM ${cell.version} (P5.9b)`
        : `${exp.def.title} — sinh từ fake (SoftPlc) T1, KHÔNG phải bằng chứng PLCSIM`,
    expectedFrom,
    ...(source === 'plcsim' && version !== undefined ? { version } : {}),
    config: { scanPeriodMs: exp.def.scenario.scanMs },
    sources: exp.sources.map((s) => ({ file: s.path, text: s.text })),
    tags: interfaceTags(exp.def),
    steps,
  };
  return {
    filename: `${exp.def.id.toLowerCase()}-${cell.version.toLowerCase()}.golden.yaml`,
    text: stringify(doc),
  };
}

/**
 * Kiểm ghi đè: file đích đã có expectedFrom: plcsim mà nguồn mới là fake →
 * từ chối (không ghi đè bằng chứng live bằng fake).
 */
export function assertGoldenWritable(existingText: string | undefined, source: 'fake' | 'plcsim', file: string): void {
  if (existingText === undefined) return;
  if (source === 'fake' && /expectedFrom:\s*plcsim/.test(existingText)) {
    throw new ConformanceError(
      'CONF-004',
      `${file}: đã là golden expectedFrom: plcsim — từ chối ghi đè bằng kết quả fake`,
    );
  }
}
