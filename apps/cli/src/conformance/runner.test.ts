// Test runner + target fake/builtin/plcsim (P5.9a §7: ≥24).
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadExperiments } from './load.js';
import { reportExitCode, runConformance, runExperiment, runExperimentTrace, type ConformanceTarget } from './runner.js';
import type { ConformanceValue, LoadedExperiment } from './schema.js';
import { BuiltinTarget, FakeTarget, symWrite } from './target-fake.js';
import { PlcsimTarget, parseEndpoint } from './target-plcsim.js';

const EXP_DIR = join(process.cwd(), 'experiments');
let closables: Array<{ close(): Promise<void> }> = [];
afterEach(async () => {
  for (const c of closables) await c.close().catch(() => undefined);
  closables = [];
});

async function loadOne(id: string): Promise<LoadedExperiment> {
  const [exp] = await loadExperiments(EXP_DIR, [id]);
  return exp as LoadedExperiment;
}

describe('builtin target', () => {
  it('E01 trace khớp kỳ vọng tính tay', async () => {
    const exp = await loadOne('E01');
    const target = new BuiltinTarget();
    closables.push(target);
    const trace = await runExperimentTrace(exp, target);
    expect(trace).toEqual([
      { scan: 1, values: { q: -32768 }, faults: [] },
      { scan: 2, values: { q: 32767 }, faults: [] },
    ]);
  });
  it('E03 half-even 2/4/-2', async () => {
    const exp = await loadOne('E03');
    const target = new BuiltinTarget();
    closables.push(target);
    const [scan] = await runExperimentTrace(exp, target);
    expect(scan?.values).toEqual({ i1: 2, i2: 4, i3: -2 });
  });
  it('E05 TON PT=0 trace 5 scan', async () => {
    const exp = await loadOne('E05');
    const target = new BuiltinTarget();
    closables.push(target);
    const trace = await runExperimentTrace(exp, target);
    expect(trace.map((s) => [s.values['q'], s.values['et']])).toEqual([
      [true, 0], [true, 0], [true, 0], [true, 0], [true, 0],
    ]);
  });
  it('trace tất định: 2 lần chạy bằng nhau', async () => {
    const exp = await loadOne('E08');
    const a = new BuiltinTarget();
    const b = new BuiltinTarget();
    closables.push(a, b);
    expect(await runExperimentTrace(exp, a)).toEqual(await runExperimentTrace(exp, b));
  });
  it('chưa prepare mà setTags → lỗi rõ', () => {
    expect(() => new BuiltinTarget().setTags({ a: 1 })).toThrow(/chưa prepare/);
  });
});

describe('fake target qua VBP/1', () => {
  it('E01 PASS qua fake agent + BridgeClient', async () => {
    const exp = await loadOne('E01');
    const target = new FakeTarget();
    closables.push(target);
    const cell = await runExperiment(exp, target);
    expect(cell.status).toBe('PASS');
    expect(cell.version).toBe('fake');
    expect(target.label).toContain('KHÔNG phải bằng chứng PLCSIM');
  });
  it('14/14 PASS fake (điều kiện cần harness, plan §5)', async () => {
    const experiments = await loadExperiments(EXP_DIR);
    const target = new FakeTarget();
    closables.push(target);
    const report = await runConformance(experiments, target);
    expect(report.summary).toEqual({ PASS: 14, DIFF: 0, ERROR: 0, NOT_RUN: 0 });
    expect(report.targetKind).toBe('fake');
    expect(reportExitCode(report)).toBe(0);
  });
  it('input áp đúng scan (E06 TP)', async () => {
    const exp = await loadOne('E06');
    const target = new FakeTarget();
    closables.push(target);
    const trace = await runExperimentTrace(exp, target);
    expect(trace.map((s) => s.values['et'])).toEqual([0, 10, 20, 30, 30, 0]);
  });
  it('fault delta qua fake (E02 DIV_ZERO scan1)', async () => {
    const exp = await loadOne('E02');
    const target = new FakeTarget();
    closables.push(target);
    const trace = await runExperimentTrace(exp, target);
    expect(trace[0]?.faults).toEqual(['DIV_ZERO']);
    expect(trace[1]?.faults).toEqual([]);
  });
  it('symWrite typeTag theo kiểu', () => {
    expect(symWrite('q', 'Bool', true).name).toBe('Exp_IO.q');
    expect(symWrite('i', 'Int', 3).value).toBe(3);
    expect(symWrite('r', 'Real', 1.5).value).toBe(1.5);
  });
});

describe('runExperiment trạng thái', () => {
  function stubTarget(over: Partial<ConformanceTarget>): ConformanceTarget {
    return {
      kind: 'fake',
      label: 'stub',
      version: 'fake',
      instance: 'stub',
      capabilities: [],
      prepare: () => Promise.resolve(),
      setTags: () => Promise.resolve(),
      stepScan: () => Promise.resolve({ values: { q: 2 }, faults: [] }),
      close: () => Promise.resolve(),
      ...over,
    };
  }
  it('requires thiếu → NOT_RUN có lý do, không FAIL (B4)', async () => {
    const exp = await loadOne('E14');
    const cell = await runExperiment(exp, stubTarget({ capabilities: [] }));
    expect(cell.status).toBe('NOT_RUN');
    expect(cell.reason).toContain('OB35');
  });
  it('target ném lỗi → ERROR có reason', async () => {
    const exp = await loadOne('E01');
    const cell = await runExperiment(exp, stubTarget({
      prepare: () => Promise.reject(new Error('BRG-E010 timeout')),
    }));
    expect(cell.status).toBe('ERROR');
    expect(cell.reason).toContain('BRG-E010');
  });
  it('DIFF cấy cố ý bắt đúng scan/tag', async () => {
    const exp = await loadOne('E01');
    let scan = 0;
    const cell = await runExperiment(exp, stubTarget({
      stepScan: () => {
        scan++;
        return Promise.resolve({ values: { q: scan === 1 ? -32767 : 32767 }, faults: [] });
      },
    }));
    expect(cell.status).toBe('DIFF');
    expect(cell.diffs).toEqual([{ scan: 1, tag: 'q', builtin: -32768, target: -32767 }]);
    expect(cell.semanticsHint).toContain('docs/semantics.md/§15');
  });
  it('compare builtin: fake vs builtin PASS', async () => {
    const exp = await loadOne('E03');
    const target = new FakeTarget();
    const builtin = new BuiltinTarget();
    closables.push(target, builtin);
    const cell = await runExperiment(exp, target, { compareBuiltin: true, builtin });
    expect(cell.status).toBe('PASS');
  });
  it('compareBuiltin thiếu builtin → ERROR', async () => {
    const exp = await loadOne('E01');
    const cell = await runExperiment(exp, stubTarget({}), { compareBuiltin: true });
    expect(cell.status).toBe('ERROR');
  });
  it('reportExitCode: DIFF/ERROR → 1, PASS/NOT_RUN → 0', async () => {
    const exp = await loadOne('E14');
    const report = await runConformance([exp], stubTarget({ capabilities: [] }));
    expect(report.summary.NOT_RUN).toBe(1);
    expect(reportExitCode(report)).toBe(0);
  });
  it('setTags nhận đúng giá trị kịch bản', async () => {
    const exp = await loadOne('E01');
    const seen: Array<Record<string, ConformanceValue>> = [];
    const cell = await runExperiment(exp, stubTarget({
      setTags: (v) => { seen.push({ ...v }); return Promise.resolve(); },
      stepScan: () => Promise.resolve({ values: { q: -32768 }, faults: [] }),
    }));
    expect(seen[0]).toEqual({ a: 32767 });
    expect(cell.status).toBe('DIFF'); // scan2 q sai cố ý
  });
});

describe('plcsim target (không live)', () => {
  it('thiếu endpoint → lỗi rõ không treo', () => {
    expect(() => new PlcsimTarget({ endpoint: undefined, instance: 'VCS_2' })).toThrow(/--endpoint/);
  });
  it('thiếu instance → lỗi rõ', () => {
    expect(() => new PlcsimTarget({ endpoint: 'tcp://127.0.0.1:4850', instance: undefined })).toThrow(/--instance/);
  });
  it('endpoint sai dạng → lỗi', () => {
    expect(() => parseEndpoint('127.0.0.1:4850')).toThrow(/sai dạng/);
    expect(() => parseEndpoint('tcp://127.0.0.1:99999')).toThrow(/port/);
  });
  it('parseEndpoint đúng', () => {
    expect(parseEndpoint('tcp://192.168.0.1:4850')).toEqual({ host: '192.168.0.1', port: 4850 });
  });
  it('label/version/capabilities mặc định V21', () => {
    const t = new PlcsimTarget({ endpoint: 'tcp://127.0.0.1:4850', instance: 'VCS_2' });
    expect(t.version).toBe('V21');
    expect(t.label).toContain('VCS_2');
    expect(t.capabilities).toEqual([]);
  });
  it('E14 trên plcsim thiếu OB35 → NOT_RUN', async () => {
    const exp = await loadOne('E14');
    const t = new PlcsimTarget({ endpoint: 'tcp://127.0.0.1:4850', instance: 'VCS_2' });
    const cell = await runExperiment(exp, t);
    expect(cell.status).toBe('NOT_RUN');
  });
});
