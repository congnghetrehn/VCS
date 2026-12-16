// Test CLI `vcs conformance run` (P5.9a §7: ≥10). Gọi trực tiếp, capture console.
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { conformanceRunCommand } from './conformance.js';

const EXP_DIR = join(process.cwd(), 'experiments');
let logs: string[] = [];
let errors: string[] = [];

beforeEach(() => {
  logs = [];
  errors = [];
  vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => { logs.push(a.join(' ')); });
  vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { errors.push(a.join(' ')); });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('vcs conformance run', () => {
  it('thiếu dir → exit 2', async () => {
    expect(await conformanceRunCommand(undefined, {})).toBe(2);
    expect(errors.join('\n')).toContain('thiếu <dir>');
  });
  it('target lạ → exit 2', async () => {
    expect(await conformanceRunCommand(EXP_DIR, { target: 'real' })).toBe(2);
  });
  it('compare lạ → exit 2', async () => {
    expect(await conformanceRunCommand(EXP_DIR, { compare: 'x' })).toBe(2);
  });
  it('plcsim thiếu endpoint → exit 2 không treo', async () => {
    expect(await conformanceRunCommand(EXP_DIR, { target: 'plcsim', instance: 'VCS_2' })).toBe(2);
    expect(errors.join('\n')).toContain('--endpoint');
  });
  it('plcsim thiếu instance → exit 2', async () => {
    expect(await conformanceRunCommand(EXP_DIR, { target: 'plcsim', endpoint: 'tcp://127.0.0.1:4850' })).toBe(2);
  });
  it('experiments id lạ → exit 2', async () => {
    expect(await conformanceRunCommand(EXP_DIR, { experiments: 'E99' })).toBe(2);
  });
  it('dir không tồn tại → exit 2', async () => {
    expect(await conformanceRunCommand('/nonexistent-conf', {})).toBe(2);
  });
  it('fake E01,E03,E05 PASS exit 0', async () => {
    expect(await conformanceRunCommand(EXP_DIR, { experiments: 'E01,E03,E05' })).toBe(0);
    expect(logs.join('\n')).toContain('PASS E01');
    expect(logs.join('\n')).toContain('KHÔNG phải bằng chứng PLCSIM');
  });
  it('fake toàn bộ 14 PASS exit 0', async () => {
    expect(await conformanceRunCommand(EXP_DIR, {})).toBe(0);
    expect(logs.join('\n')).toContain('PASS 14');
  });
  it('--compare builtin PASS', async () => {
    expect(await conformanceRunCommand(EXP_DIR, { experiments: 'E03', compare: 'builtin' })).toBe(0);
  });
  it('--out ghi json + html', async () => {
    const out = await mkdtemp(join(tmpdir(), 'vcs-conf-out-'));
    expect(await conformanceRunCommand(EXP_DIR, { experiments: 'E01', out })).toBe(0);
    const json = JSON.parse(await readFile(join(out, 'conformance.json'), 'utf8')) as { summary: { PASS: number } };
    expect(json.summary.PASS).toBe(1);
    expect(await readFile(join(out, 'conformance.html'), 'utf8')).toContain('Conformance E01–E14');
  });
  it('--write-golden sinh golden spec từ fake', async () => {
    const out = await mkdtemp(join(tmpdir(), 'vcs-conf-golden-'));
    expect(await conformanceRunCommand(EXP_DIR, { experiments: 'E01', writeGolden: out })).toBe(0);
    const text = await readFile(join(out, 'e01-fake.golden.yaml'), 'utf8');
    expect(text).toContain('expectedFrom: spec');
  });
  it('--matrix với fake → exit 2 (A3)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-conf-matrix-'));
    const file = join(dir, 'compat-matrix.md');
    await writeFile(file, '<!-- conformance:start -->\ncũ\n<!-- conformance:end -->\n');
    expect(await conformanceRunCommand(EXP_DIR, { experiments: 'E01', matrix: file })).toBe(2);
  });
});
