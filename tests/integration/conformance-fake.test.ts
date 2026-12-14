// Integration harness conformance fake đầu-cuối (M5 §10, P5.9a §7: ≥6).
// Đường thật: experiments/E01…E14 → FakeBridgeAgent (SoftPlc) qua VBP/1 TCP
// + BridgeClient lockstep → report/golden/matrix. Fake PASS là điều kiện
// cần của harness, KHÔNG phải bằng chứng PLCSIM.
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { goldenFromCell, assertGoldenWritable } from '../../apps/cli/src/conformance/golden.js';
import { loadExperiments } from '../../apps/cli/src/conformance/load.js';
import { applyMatrixRegion, conformanceMatrixMarkdown } from '../../apps/cli/src/conformance/matrix.js';
import { reportToHtml, reportToJson } from '../../apps/cli/src/conformance/report.js';
import { runConformance, runExperiment } from '../../apps/cli/src/conformance/runner.js';
import { BuiltinTarget, FakeTarget } from '../../apps/cli/src/conformance/target-fake.js';
import type { LoadedExperiment } from '../../apps/cli/src/conformance/schema.js';

const EXP_DIR = join(process.cwd(), 'experiments');
let closables: Array<{ close(): Promise<void> }> = [];
afterEach(async () => {
  for (const c of closables) await c.close().catch(() => undefined);
  closables = [];
});

describe('conformance fake integration', () => {
  it('14/14 PASS qua VBP/1 lockstep', async () => {
    const experiments = await loadExperiments(EXP_DIR);
    const target = new FakeTarget();
    closables.push(target);
    const report = await runConformance(experiments, target);
    expect(report.summary).toEqual({ PASS: 14, DIFF: 0, ERROR: 0, NOT_RUN: 0 });
    expect(report.target).toContain('KHÔNG phải bằng chứng PLCSIM');
  });

  it('DIFF cấy cố ý bị bắt đúng scan/tag', async () => {
    const [exp] = await loadExperiments(EXP_DIR, ['E03']);
    const planted: LoadedExperiment = {
      ...(exp as LoadedExperiment),
      def: {
        ...(exp as LoadedExperiment).def,
        expected: {
          source: 'spec',
          trace: [{ scan: 1, values: { i1: 3, i2: 4, i3: -3 }, faults: [] }],
        },
      },
    };
    const target = new FakeTarget();
    closables.push(target);
    const cell = await runExperiment(planted, target);
    expect(cell.status).toBe('DIFF');
    expect(cell.diffs).toEqual([
      { scan: 1, tag: 'i1', builtin: 3, target: 2 },
      { scan: 1, tag: 'i3', builtin: -3, target: -2 },
    ]);
  });

  it('report json+html sinh từ một lần chạy', async () => {
    const experiments = await loadExperiments(EXP_DIR, ['E01', 'E05']);
    const target = new FakeTarget();
    closables.push(target);
    const report = await runConformance(experiments, target);
    const dir = await mkdtemp(join(tmpdir(), 'vcs-conf-int-'));
    await writeFile(join(dir, 'conformance.json'), reportToJson(report));
    await writeFile(join(dir, 'conformance.html'), reportToHtml(report));
    const json = JSON.parse(await readFile(join(dir, 'conformance.json'), 'utf8')) as {
      cells: Array<{ experiment: string; status: string }>;
    };
    expect(json.cells.map((c) => `${c.experiment}:${c.status}`)).toEqual(['E01:PASS', 'E05:PASS']);
    expect(await readFile(join(dir, 'conformance.html'), 'utf8')).toContain('E05');
  });

  it('golden sinh từ trace fake là spec, không giả plcsim', async () => {
    const [exp] = await loadExperiments(EXP_DIR, ['E01']);
    const target = new FakeTarget();
    closables.push(target);
    const cell = await runExperiment(exp as LoadedExperiment, target);
    const plan = goldenFromCell(exp as LoadedExperiment, cell, 'fake');
    expect(plan.text).toContain('expectedFrom: spec');
    expect(plan.text).not.toContain('expectedFrom: plcsim');
    expect(() => { assertGoldenWritable('expectedFrom: plcsim\n', 'fake', plan.filename); }).toThrow();
  });

  it('matrix từ chối kết quả fake; region apply đúng', async () => {
    const experiments = await loadExperiments(EXP_DIR, ['E01']);
    const target = new FakeTarget();
    closables.push(target);
    const report = await runConformance(experiments, target);
    expect(() => conformanceMatrixMarkdown(report)).toThrow(/chỉ nhận kết quả --target plcsim/);
    const doc = '<!-- conformance:start -->\ncũ\n<!-- conformance:end -->\n';
    expect(applyMatrixRegion(doc, '| E01 | PASS | planned |')).toContain('| E01 | PASS | planned |');
  });

  it('compare builtin: fake khớp SoftPlc toàn bộ tập con an toàn', async () => {
    const experiments = await loadExperiments(EXP_DIR, ['E01', 'E03', 'E04', 'E05', 'E06', 'E07', 'E08']);
    const target = new FakeTarget();
    const builtin = new BuiltinTarget();
    closables.push(target, builtin);
    const report = await runConformance(experiments, target, { compareBuiltin: true, builtin });
    expect(report.summary.PASS).toBe(7);
    expect(report.compare).toBe('builtin');
  });

  it('nhóm STOP chạy cuối và vẫn PASS fake', async () => {
    const experiments = await loadExperiments(EXP_DIR);
    expect(experiments.slice(-3).map((e) => e.def.id)).toEqual(['E02', 'E12', 'E13']);
    const target = new FakeTarget();
    closables.push(target);
    for (const exp of experiments.slice(-3)) {
      const cell = await runExperiment(exp, target);
      expect(cell.status).toBe('PASS');
    }
  });
});
