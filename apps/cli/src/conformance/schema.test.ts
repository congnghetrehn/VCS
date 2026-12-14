// Test schema/load conformance (P5.9a §7: ≥20).
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { describe, expect, it } from 'vitest';
import { compileExperiment, interfaceTags, loadExperimentDir, loadExperiments } from './load.js';
import {
  EXPERIMENT_IDS,
  expectedTrace,
  parseExperimentYaml,
  type ExperimentDef,
  type LoadedExperiment,
} from './schema.js';

const SCL = [
  'DATA_BLOCK "Exp_IO"',
  'STRUCT',
  '  a : Int;',
  '  q : Int;',
  'END_STRUCT;',
  'BEGIN',
  'END_DATA_BLOCK',
  'ORGANIZATION_BLOCK "Main"',
  'BEGIN',
  '  "Exp_IO".q := "Exp_IO".a + 1;',
  'END_ORGANIZATION_BLOCK',
  '',
].join('\n');

function validYaml(mut = ''): string {
  return [
    'id: E01',
    'title: test',
    'specRef: docs/specs/M1-soft-plc-spec.md/§14 mục 1',
    'kitRef: "#1"',
    'semanticsRef: docs/semantics.md/§15',
    'sclFiles: [main.scl]',
    'interface:',
    '  set: [{name: a, type: Int}]',
    '  observe: [{name: q, type: Int}]',
    'scenario: {scanMs: 10, scans: 1, steps: [{scan: 1, set: {a: 1}}]}',
    'expected: {source: spec, trace: [{scan: 1, values: {q: 2}}]}',
    mut,
  ].join('\n');
}

function parse(text: string): ExperimentDef {
  return parseExperimentYaml(text, 'experiment.yaml', (t) => parseYaml(t) as unknown);
}

describe('parseExperimentYaml', () => {
  it('YAML hợp lệ → def đủ mặc định', () => {
    const def = parse(validYaml());
    expect(def.id).toBe('E01');
    expect(def.requires).toEqual([]);
    expect(def.stopGroup).toBe(false);
    expect(def.approx).toEqual({});
  });
  it('YAML hỏng cú pháp → CONF-001 nêu file', () => {
    expect(() => parse('id: [')).toThrow(/experiment\.yaml: YAML không parse được/);
  });
  it.each([
    ['id lạ', validYaml().replace('id: E01', 'id: E99')],
    ['thiếu title', validYaml().replace('title: test\n', '')],
    ['sclFiles rỗng', validYaml().replace('sclFiles: [main.scl]', 'sclFiles: []')],
    ['observe rỗng', validYaml().replace('observe: [{name: q, type: Int}]', 'observe: []')],
    ['type tag lạ', validYaml().replace('{name: a, type: Int}', '{name: a, type: Foo}')],
    ['tên tag xấu', validYaml().replace('{name: a, type: Int}', '{name: "1a", type: Int}')],
    ['scans 0', validYaml().replace('scans: 1', 'scans: 0')],
    ['expected source plcsim', validYaml().replace('source: spec', 'source: plcsim')],
    ['trường lạ', validYaml('unknownField: 1')],
  ])('schema sai (%s) → lỗi nêu trường', (_name, text) => {
    expect(() => parse(text)).toThrow(/sai schema/);
  });
  it.each([
    ['set trùng tên', validYaml().replace('set: [{name: a, type: Int}]', 'set: [{name: a, type: Int}, {name: a, type: Int}]'), /trùng tên/],
    ['step đặt tag lạ', validYaml().replace('set: {a: 1}', 'set: {zzz: 1}'), /không có trong interface\.set/],
    ['step scan vượt', validYaml().replace('scan: 1, set', 'scan: 9, set'), /vượt scenario\.scans/],
    ['expected tag lạ', validYaml().replace('values: {q: 2}', 'values: {zzz: 2}'), /interface\.observe/],
    ['expected thiếu scan', validYaml().replace('scans: 1', 'scans: 2'), /thiếu scan 2/],
    ['approx tag lạ', validYaml('approx: {zzz: 0.1}'), /approx khai tag/],
  ])('kiểm chéo (%s)', (_name, text, re) => {
    expect(() => parse(text)).toThrow(re);
  });
  it('expectedTrace sắp theo scan + faults mặc định', () => {
    const def = parse(validYaml());
    expect(expectedTrace(def)).toEqual([{ scan: 1, values: { q: 2 }, faults: [] }]);
  });
  it('EXPERIMENT_IDS đủ E01–E14', () => {
    expect(EXPERIMENT_IDS).toHaveLength(14);
    expect(EXPERIMENT_IDS[0]).toBe('E01');
    expect(EXPERIMENT_IDS[13]).toBe('E14');
  });
});

describe('load + compile', () => {
  async function makeExp(id = 'E01', yaml = validYaml(), scl = SCL): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), 'vcs-conf-'));
    const dir = join(root, id);
    await mkdir(dir);
    await writeFile(join(dir, 'experiment.yaml'), yaml.replace('id: E01', `id: ${id}`));
    await writeFile(join(dir, 'main.scl'), scl);
    return root;
  }
  it('loadExperimentDir nạp yaml + scl', async () => {
    const root = await makeExp();
    const exp = await loadExperimentDir(join(root, 'E01'));
    expect(exp.def.id).toBe('E01');
    expect(exp.sources[0]?.path).toBe('main.scl');
  });
  it('thiếu experiment.yaml → lỗi rõ', async () => {
    const root = await mkdtemp(join(tmpdir(), 'vcs-conf-'));
    await expect(loadExperimentDir(root)).rejects.toThrow(/experiment\.yaml/);
  });
  it('thiếu file SCL khai trong sclFiles → lỗi rõ', async () => {
    const root = await makeExp('E01', validYaml().replace('main.scl', 'nope.scl'));
    await expect(loadExperimentDir(join(root, 'E01'))).rejects.toThrow(/nope\.scl/);
  });
  it('loadExperiments lọc --experiments', async () => {
    const root = await makeExp();
    const loaded = await loadExperiments(root, ['E01']);
    expect(loaded.map((e) => e.def.id)).toEqual(['E01']);
  });
  it('loadExperiments id lạ → lỗi', async () => {
    const root = await makeExp();
    await expect(loadExperiments(root, ['E99'])).rejects.toThrow(/không hợp lệ/);
  });
  it('loadExperiments không lọc mà thiếu bộ → lỗi nêu id thiếu', async () => {
    const root = await makeExp();
    await expect(loadExperiments(root)).rejects.toThrow(/thiếu thí nghiệm E02/);
  });
  it('id không khớp tên thư mục → lỗi', async () => {
    const root = await makeExp('E02', validYaml().replace('id: E01','id: E03'));
    await expect(loadExperiments(root, ['E02'])).rejects.toThrow(/không khớp tên thư mục/);
  });
  it('thư mục không tồn tại → lỗi', async () => {
    await expect(loadExperiments('/nonexistent-vcs-conf')).rejects.toThrow(/không phải thư mục/);
  });
  it('compileExperiment ok + interfaceTags sym', async () => {
    const root = await makeExp();
    const exp = await loadExperimentDir(join(root, 'E01'));
    const program = compileExperiment(exp);
    expect(program.dbs.map((d) => d.name)).toContain('Exp_IO');
    expect(interfaceTags(exp.def).map((t) => t.address)).toEqual([
      'sym:"Exp_IO"."a"',
      'sym:"Exp_IO"."q"',
    ]);
  });
  it('compileExperiment SCL lỗi → CONF-002', async () => {
    const root = await makeExp('E01', validYaml(), 'ORGANIZATION_BLOCK "Main"\nBEGIN\n  x := ;\nEND_ORGANIZATION_BLOCK\n');
    const exp = await loadExperimentDir(join(root, 'E01'));
    expect(() => compileExperiment(exp)).toThrow(/không compile được/);
  });
  it('compileExperiment thiếu Exp_IO → lỗi', async () => {
    const root = await makeExp('E01', validYaml(), 'ORGANIZATION_BLOCK "Main"\nBEGIN\nEND_ORGANIZATION_BLOCK\n');
    const exp = await loadExperimentDir(join(root, 'E01'));
    expect(() => compileExperiment(exp)).toThrow(/thiếu DATA_BLOCK "Exp_IO"/);
  });
  it('compileExperiment tag giao diện không có field → lỗi', async () => {
    const yaml = validYaml().replace('{name: q, type: Int}', '{name: zz, type: Int}').replace('values: {q: 2}', 'values: {zz: 2}');
    const root = await makeExp('E01', yaml);
    const exp: LoadedExperiment = await loadExperimentDir(join(root, 'E01'));
    expect(() => compileExperiment(exp)).toThrow(/không có field/);
  });
  it('compileExperiment type lệch field → lỗi', async () => {
    const yaml = validYaml().replace('{name: q, type: Int}', '{name: q, type: Bool}');
    const root = await makeExp('E01', yaml);
    const exp = await loadExperimentDir(join(root, 'E01'));
    expect(() => compileExperiment(exp)).toThrow(/khai type Bool/);
  });
  it('bộ experiments thật đủ 14 + compile hết', async () => {
    const loaded = await loadExperiments(join(process.cwd(), 'experiments'));
    expect(loaded).toHaveLength(14);
    for (const exp of loaded) {
      expect(() => compileExperiment(exp)).not.toThrow();
    }
    // Nhóm STOP chạy cuối (B3).
    expect(loaded.slice(-3).map((e) => e.def.id)).toEqual(['E02', 'E12', 'E13']);
  });
});
