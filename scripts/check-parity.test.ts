// Test scripts/check-parity.mjs (P6.0.1): ma trận thật khớp code → exit 0;
// ma trận cố ý lệch (token CLI sai) trên bản sao tạm → exit 1 + nêu đối tượng.
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = resolve(HERE, 'check-parity.mjs');
const MATRIX = resolve(HERE, '..', 'docs/parity-matrix.md');

function runParity(matrix?: string): { status: number; out: string } {
  const argv = matrix === undefined ? [SCRIPT] : [SCRIPT, '--matrix', matrix];
  const r = spawnSync(process.execPath, argv, { encoding: 'utf8' });
  return { status: r.status ?? 1, out: `${r.stdout}${r.stderr}` };
}

describe('check-parity (P6.0.1 + API v1/WS v2 P6.0.2)', () => {
  it('ma trận thật khớp code CLI/API/WS/view → exit 0', () => {
    const r = runParity();
    expect(r.status).toBe(0);
    expect(r.out).toContain('KHỚP');
  });

  it('token CLI cố ý sai trên bản sao tạm → exit 1, nêu token lệch', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-parity-'));
    const bad = join(dir, 'parity-matrix.md');
    const text = await readFile(MATRIX, 'utf8');
    await writeFile(bad, text.replace('`vcs version`', '`vcs versionx`'), 'utf8');
    const r = runParity(bad);
    expect(r.status).toBe(1);
    expect(r.out).toContain('vcs versionx');
    expect(r.out).toContain('chưa khai trong ma trận: `vcs version`');
  });

  it('xóa một hàng năng lực → exit 1 vì token trong code chưa được khai', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-parity-'));
    const bad = join(dir, 'parity-matrix.md');
    const text = await readFile(MATRIX, 'utf8');
    const kept = text
      .split('\n')
      .filter((line) => !line.startsWith('| Probe S7 |'))
      .join('\n');
    await writeFile(bad, kept, 'utf8');
    const r = runParity(bad);
    expect(r.status).toBe(1);
    expect(r.out).toContain('vcs s7 probe');
  });

  it('xóa hàng API v1 → exit 1 vì route routes/v1 chưa được khai (P6.0.2)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-parity-'));
    const bad = join(dir, 'parity-matrix.md');
    const text = await readFile(MATRIX, 'utf8');
    const kept = text
      .split('\n')
      .filter((line) => !line.startsWith('| Jobs/audit/env qua API v1 |'))
      .join('\n');
    await writeFile(bad, kept, 'utf8');
    const r = runParity(bad);
    expect(r.status).toBe(1);
    expect(r.out).toContain('GET /api/v1/jobs');
    expect(r.out).toContain('GET /api/v1/env/health');
  });
});
