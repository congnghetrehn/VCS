// Lệnh `vcs conformance run` — @vcs/cli (M5 §10.3, P5.9a).
// Exit: 0 PASS đủ, 1 có DIFF/ERROR, 2 lỗi tham số/môi trường (A5; đối
// chiếu golden run 0/1/2). --target fake = T1 (fake agent + SoftPlc qua
// VBP/1); --target plcsim = live P5.9b qua Bridge Agent thật.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadExperiments } from '../conformance/load.js';
import { applyMatrixRegion, conformanceMatrixMarkdown, matrixRegionMatches } from '../conformance/matrix.js';
import { assertGoldenWritable, goldenFromCell } from '../conformance/golden.js';
import { reportToHtml, reportToJson } from '../conformance/report.js';
import { reportExitCode, runConformance, type ConformanceTarget } from '../conformance/runner.js';
import { ConformanceError } from '../conformance/schema.js';
import { BuiltinTarget, FakeTarget } from '../conformance/target-fake.js';
import { PlcsimTarget } from '../conformance/target-plcsim.js';

export interface ConformanceRunOptions {
  experiments?: string;
  target?: string;
  instance?: string;
  endpoint?: string;
  compare?: string;
  out?: string;
  version?: string;
  writeGolden?: string;
  matrix?: string;
  checkMatrix?: boolean;
  capabilities?: string;
}

export async function conformanceRunCommand(
  dir: string | undefined,
  opts: ConformanceRunOptions,
): Promise<number> {
  if (dir === undefined || dir === '') {
    console.error('vcs conformance run: thiếu <dir> — dùng: vcs conformance run experiments --target fake');
    return 2;
  }
  const targetKind = opts.target ?? 'fake';
  if (targetKind !== 'fake' && targetKind !== 'plcsim') {
    console.error(`vcs conformance run: --target '${targetKind}' không hợp lệ — fake|plcsim`);
    return 2;
  }
  if (opts.compare !== undefined && opts.compare !== 'builtin') {
    console.error(`vcs conformance run: --compare '${opts.compare}' không hợp lệ — chỉ builtin`);
    return 2;
  }
  let target: ConformanceTarget;
  try {
    target =
      targetKind === 'fake'
        ? new FakeTarget(opts.instance)
        : new PlcsimTarget({
            endpoint: opts.endpoint,
            instance: opts.instance,
            ...(opts.version !== undefined ? { version: opts.version } : {}),
            ...(process.env['VCS_BRIDGE_TOKEN'] !== undefined
              ? { token: process.env['VCS_BRIDGE_TOKEN'] }
              : {}),
            capabilities: (opts.capabilities ?? '').split(',').map((s) => s.trim()).filter((s) => s !== ''),
          });
  } catch (err) {
    console.error(`vcs conformance run: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
  const builtin = opts.compare === 'builtin' ? new BuiltinTarget() : undefined;
  try {
    const only = opts.experiments?.split(',').map((s) => s.trim()).filter((s) => s !== '');
    const experiments = await loadExperiments(dir, only);
    const report = await runConformance(experiments, target, {
      compareBuiltin: builtin !== undefined,
      ...(builtin !== undefined ? { builtin } : {}),
    });
    for (const cell of report.cells) {
      const extra =
        cell.status === 'DIFF'
          ? ` (${String(cell.diffCount)} diff, đầu tiên scan ${String(cell.diffs[0]?.scan ?? '?')} tag ${cell.diffs[0]?.tag ?? '?'})`
          : cell.reason !== ''
            ? ` — ${cell.reason}`
            : '';
      console.log(`${cell.status} ${cell.experiment} × ${cell.version}${extra}`);
    }
    const s = report.summary;
    console.log(
      `conformance: PASS ${String(s.PASS)}, DIFF ${String(s.DIFF)}, ERROR ${String(s.ERROR)}, NOT_RUN ${String(s.NOT_RUN)} — target ${report.target}`,
    );
    if (opts.out !== undefined) {
      await mkdir(opts.out, { recursive: true });
      await writeFile(join(opts.out, 'conformance.json'), reportToJson(report), 'utf8');
      await writeFile(join(opts.out, 'conformance.html'), reportToHtml(report), 'utf8');
      console.log(`đã ghi ${join(opts.out, 'conformance.json')} + conformance.html`);
    }
    if (opts.writeGolden !== undefined) {
      await mkdir(opts.writeGolden, { recursive: true });
      for (const exp of experiments) {
        const cell = report.cells.find((c) => c.experiment === exp.def.id);
        if (cell === undefined || cell.trace.length === 0) continue;
        const plan = goldenFromCell(exp, cell, targetKind);
        const file = join(opts.writeGolden, plan.filename);
        const existing = await readFile(file, 'utf8').catch(() => undefined);
        assertGoldenWritable(existing, targetKind, file);
        await writeFile(file, plan.text, 'utf8');
        console.log(`golden: ${file}`);
      }
    }
    if (opts.matrix !== undefined) {
      const region = conformanceMatrixMarkdown(report);
      const current = await readFile(opts.matrix, 'utf8');
      if (opts.checkMatrix === true) {
        if (!matrixRegionMatches(current, region)) {
          console.error(`vcs conformance run: ${opts.matrix} lệch conformance.json — chạy lại không --check-matrix để cập nhật`);
          return 1;
        }
        console.log(`matrix khớp: ${opts.matrix}`);
      } else {
        await writeFile(opts.matrix, applyMatrixRegion(current, region), 'utf8');
        console.log(`đã cập nhật matrix: ${opts.matrix}`);
      }
    }
    return reportExitCode(report);
  } catch (err) {
    if (err instanceof ConformanceError) {
      console.error(`vcs conformance run: ${err.code}: ${err.message}`);
      return 2;
    }
    console.error(`vcs conformance run: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  } finally {
    await target.close().catch(() => undefined);
    await builtin?.close().catch(() => undefined);
  }
}
