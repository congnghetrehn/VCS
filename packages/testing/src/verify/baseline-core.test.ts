// Test lõi thuần baseline (P6.3.6 Q1–Q3, docs/plans/P6.3.6.md):
// tính tay definition hash, đối kháng từng thư mục whitelist, dirty
// phân loại, compare, tác động test, khóa flaky baseline/project.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  DEFINITION_DIRS,
  affectedTests,
  baselineAttachment,
  compareBaselines,
  computeDirty,
  definitionHash,
  diffDefinitionFiles,
  diffEntities,
  isDefinitionPath,
  runIdentityKey,
  type DefinitionFile,
} from './baseline-core.js';
import { flakyTests, trendRuns, type RunSnapshot, type RunTestSnapshot } from './runs-core.js';

function file(path: string, content: string): DefinitionFile {
  const bytes = Buffer.from(content, 'utf8');
  return { path, sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length };
}

describe('definition hash tính tay', () => {
  it('sha256 trên "path\\0sha256\\0size\\n" đã sắp xếp, không phụ thuộc thứ tự vào', () => {
    const a = file('vcs.project.yaml', 'name: x\n');
    const b = file('tests/smoke.test.yaml', 'id: SMOKE-1\n');
    const expected = createHash('sha256')
      .update(`tests/smoke.test.yaml\0${b.sha256}\0${String(b.size)}\n`, 'utf8')
      .update(`vcs.project.yaml\0${a.sha256}\0${String(a.size)}\n`, 'utf8')
      .digest('hex');
    expect(definitionHash([a, b])).toBe(expected);
    expect(definitionHash([b, a])).toBe(expected);
    expect(definitionHash([])).toBe(createHash('sha256').digest('hex'));
  });

  it('đổi khi thêm/xóa/đổi tên/1 byte/CRLF', () => {
    const base = [file('tags/tags.yaml', 'a: 1\n'), file('plant/equipment.yaml', 'b: 2\n')];
    const h = definitionHash(base);
    expect(definitionHash([...base, file('io/io.yaml', 'c: 3\n')])).not.toBe(h);
    expect(definitionHash(base.slice(1))).not.toBe(h);
    expect(definitionHash([file('tags/tags2.yaml', 'a: 1\n'), base[1] as DefinitionFile])).not.toBe(h);
    expect(definitionHash([file('tags/tags.yaml', 'a: 2\n'), base[1] as DefinitionFile])).not.toBe(h);
    // CRLF: bytes khác → hash tệp khác → definition hash khác (không chuẩn hóa EOL).
    expect(definitionHash([file('tags/tags.yaml', 'a: 1\r\n'), base[1] as DefinitionFile])).not.toBe(h);
  });

  it('đối kháng: tệp trong từng thư mục whitelist đều thuộc baseline và làm dirty', () => {
    const baseFiles = [file('vcs.project.yaml', 'name: x\n')];
    const baseline = { id: 'b1', label: 'B-1', definitionHash: definitionHash(baseFiles), files: baseFiles };
    for (const dir of DEFINITION_DIRS) {
      const p = `${dir}/probe.yaml`;
      expect(isDefinitionPath(p), p).toBe(true);
      const dirty = computeDirty(baseline, [...baseFiles, file(p, 'x: 1\n')]);
      expect(dirty.state, p).toBe('dirty');
      expect(dirty.added).toEqual([p]);
    }
    expect(isDefinitionPath('vcs.project.yaml')).toBe(true);
    expect(isDefinitionPath('packs.lock.yaml')).toBe(true);
  });

  it('loại .vcs/.git/fixtures-real/bí mật/nguồn gốc sổ nguồn; ngoài whitelist không thuộc', () => {
    for (const p of [
      '.vcs/vcs.db', '.git/config', 'fixtures-real/plc.xml', 'tags/.env',
      'plc/key.pem', 'comms/credentials.yaml', 'README.md', 'docs/notes.md',
      'src/index.ts', 'tests/fixtures-real/x.yaml',
      // Gate P6.3.6: bí mật từng lọt whitelist → chép vào artifact.
      'plc/token.txt', 'plc/password.yaml', 'plc/.envrc', 'plc/id_ed25519',
      'plc/private.key.bak', 'plc/api-key.json', 'plc/auth.json',
      'comms/my-token.yaml', 'plc/.npmrc', 'plc/id_rsa.pub',
    ]) {
      expect(isDefinitionPath(p), p).toBe(false);
    }
    // Ranh giới từ: tên định nghĩa hợp lệ không bị loại oan.
    expect(isDefinitionPath('plc/author.yaml')).toBe(true);
    expect(isDefinitionPath('plc/tokenizer.yaml')).toBe(true);
    expect(isDefinitionPath('sources/files/io-list.xlsx')).toBe(true);
    expect(
      isDefinitionPath('sources/files/io-list.xlsx', {
        sourceOriginals: new Set(['sources/files/io-list.xlsx']),
      }),
    ).toBe(false);
    expect(isDefinitionPath('sources/sources.yaml', {
      sourceOriginals: new Set(['sources/files/io-list.xlsx']),
    })).toBe(true);
  });
});

describe('dirty + gắn run (Q2)', () => {
  const files = [file('vcs.project.yaml', 'name: x\n'), file('tests/a.test.yaml', 'id: A\n')];
  const baseline = { id: 'b1', label: 'B-1', definitionHash: definitionHash(files), files };

  it('clean/dirty phân loại added/removed/changed/noBaseline', () => {
    expect(computeDirty(baseline, files).state).toBe('clean');
    const dirty = computeDirty(baseline, [
      file('vcs.project.yaml', 'name: y\n'),
      file('tests/b.test.yaml', 'id: B\n'),
    ]);
    expect(dirty.state).toBe('dirty');
    expect(dirty.added).toEqual(['tests/b.test.yaml']);
    expect(dirty.removed).toEqual(['tests/a.test.yaml']);
    expect(dirty.changed).toEqual(['vcs.project.yaml']);
    const none = computeDirty(undefined, files);
    expect(none.state).toBe('noBaseline');
    expect(none.definitionHash).toBe(definitionHash(files));
  });

  it('chỉ clean mới gắn baseline_id; dirty/none ghi lý do selection', () => {
    const clean = baselineAttachment(computeDirty(baseline, files));
    expect(clean.baselineId).toBe('b1');
    expect(clean.selectionBaseline.state).toBe('clean');
    const dirty = baselineAttachment(computeDirty(baseline, [...files, file('io/x.yaml', 'x')]));
    expect(dirty.baselineId).toBeUndefined();
    expect(dirty.selectionBaseline.state).toBe('dirty');
    expect(dirty.selectionBaseline.baselineLabel).toBe('B-1');
    const none = baselineAttachment(computeDirty(undefined, files));
    expect(none.baselineId).toBeUndefined();
    expect(none.selectionBaseline.state).toBe('noBaseline');
  });
});

describe('compare + entities + affected tests', () => {
  it('compare tệp/gate/coverage/program/tool', () => {
    const a = {
      id: 'b1', label: 'B-1', definitionHash: 'h1', gateVerdict: 'pass', gateRunId: 'r1',
      files: [file('tags/a.yaml', '1'), file('tags/b.yaml', '2')],
      programId: { declared: true, programCode: 'v1' },
      toolVersions: { vcs: '1', bridge: null },
      coverage: { ce: 80, tag: null },
    };
    const b = {
      id: 'b2', label: 'B-2', definitionHash: 'h2', gateVerdict: 'warn', gateRunId: 'r2',
      files: [file('tags/a.yaml', '1x'), file('tags/c.yaml', '3')],
      programId: { declared: true, programCode: 'v2' },
      toolVersions: { vcs: '1', bridge: null },
      coverage: { ce: 90, equipment: 50 },
    };
    const cmp = compareBaselines(a, b);
    expect(cmp.files.added.map((f) => f.path)).toEqual(['tags/c.yaml']);
    expect(cmp.files.removed.map((f) => f.path)).toEqual(['tags/b.yaml']);
    expect(cmp.files.changed.map((c) => c.path)).toEqual(['tags/a.yaml']);
    expect(cmp.gate).toEqual({ a: 'pass', b: 'warn', changed: true });
    expect(cmp.coverage).toContainEqual({ kind: 'ce', a: 80, b: 90, delta: 10 });
    expect(cmp.coverage).toContainEqual({ kind: 'tag', a: null, b: null, delta: null });
    expect(cmp.programChanged).toBe(true);
    expect(cmp.toolChanged).toBe(false);
    expect(diffDefinitionFiles(a.files, a.files)).toEqual({ added: [], removed: [], changed: [] });
  });

  it('diffEntities + affectedTests qua chỉ mục tệp phụ thuộc', () => {
    expect(diffEntities({ T1: 'a', T2: 'b' }, { T2: 'b2', T3: 'c' })).toEqual({
      added: ['T3'], removed: ['T1'], changed: ['T2'],
    });
    const index = [
      { testId: 'SMOKE-1', files: ['tests/smoke.test.yaml', 'tags/tags.yaml'] },
      { testId: 'GS-01', files: ['tests/gs.test.yaml', 'sequences/crusher.yaml'] },
    ];
    expect(affectedTests(['tags/tags.yaml'], index)).toEqual(['SMOKE-1']);
    expect(affectedTests(['sequences/crusher.yaml', 'tests/smoke.test.yaml'], index)).toEqual([
      'GS-01', 'SMOKE-1',
    ]);
    expect(affectedTests(['hmi/screen.yaml'], index)).toEqual([]);
  });
});

describe('flaky/trend khóa baseline (Q2 không trộn)', () => {
  const run = (patch: Partial<RunSnapshot>): RunSnapshot => ({
    id: 'r', kind: 'test', status: 'done', started: '2026-12-21T00:00:00.000Z',
    ended: '2026-12-21T00:01:00.000Z', seed: 1, controllerMode: 'builtin',
    summary: { total: 1, pass: 1, fail: 0, error: 0, skip: 0, unbound: 0, notRun: 0, simMs: 1, wallMs: 1 },
    ...patch,
  });
  const test = (runId: string, status: 'PASS' | 'FAIL'): RunTestSnapshot => ({
    runId, testId: 'T1', status, hash: 'th1',
  });

  it('runIdentityKey ưu tiên baseline, tiền tố phân biệt project', () => {
    expect(runIdentityKey({ baselineId: 'b1', projectHash: 'ph' })).toBe('baseline:b1');
    expect(runIdentityKey({ projectHash: 'ph' })).toBe('project:ph');
    expect(runIdentityKey({})).toBeUndefined();
  });

  it('flaky cùng baseline dù projectHash khác; baseline vs không-baseline không trộn', () => {
    const runs = [
      run({ id: 'r1', baselineId: 'b1', projectHash: 'ph1' }),
      run({ id: 'r2', baselineId: 'b1', projectHash: 'ph2', ended: '2026-12-21T00:02:00.000Z' }),
      // Cùng projectHash ph1 nhưng không baseline: nhóm riêng, một mình không flaky.
      run({ id: 'r3', projectHash: 'ph1', ended: '2026-12-21T00:03:00.000Z' }),
    ];
    const items = flakyTests(runs, [test('r1', 'PASS'), test('r2', 'FAIL'), test('r3', 'FAIL')]);
    expect(items).toHaveLength(1);
    expect(items[0]?.baselineId).toBe('b1');
    expect(items[0]?.runIds.sort()).toEqual(['r1', 'r2']);
  });

  it('trend point mang baselineId', () => {
    const { points } = trendRuns([run({ id: 'r1', baselineId: 'b1' }), run({ id: 'r2' })]);
    expect(points[0]?.baselineId).toBe('b1');
    expect(points[1]?.baselineId).toBeUndefined();
  });
});
