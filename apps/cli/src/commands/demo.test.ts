// Test nghiệm thu demo crusher-sequence (M3 §12.4, P3.7).
// Chạy CLI thật (`vcs test` qua tsx) trên bản sao demo trong thư mục tạm
// — không ghi vào cây demo đã commit. 4 test: suite xanh 114, resultsHash
// giống hệt 3 lần chạy, wall ≤ 60 s, CeResultMatrix phủ đủ 70 cell
// (§12.4 mục 5 — không bỏ sót im lặng).

import { execFile } from 'node:child_process';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

import { validateRunResult, type RunResult } from '@vcs/testing';

const execFileAsync = promisify(execFile);

const ROOT = join(import.meta.dirname, '..', '..', '..', '..');
const DEMO_DIR = join(ROOT, 'examples', 'crusher-sequence');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'apps', 'cli', 'src', 'index.ts');

interface DemoRun {
  code: number;
  wallMs: number;
  results: RunResult;
}

async function runDemo(): Promise<DemoRun> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-demo-p37-'));
  const demoCopy = join(dir, 'demo');
  const reportDir = join(dir, 'report');
  try {
    await cp(DEMO_DIR, demoCopy, { recursive: true });
    const start = Date.now();
    let code = 0;
    try {
      await execFileAsync(`"${TSX}" "${CLI}" test --report "${reportDir}" --format json`, {
        cwd: demoCopy,
        shell: true,
      });
    } catch (err) {
      const e = err as { code?: number };
      code = typeof e.code === 'number' ? e.code : 1;
    }
    const wallMs = Date.now() - start;
    const validated = validateRunResult(JSON.parse(await readFile(join(reportDir, 'results.json'), 'utf8')) as unknown);
    if (!validated.ok) throw new Error(`results.json không hợp lệ: ${validated.errors.join('; ')}`);
    const results = validated.value as RunResult;
    return { code, wallMs, results };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

describe('demo crusher-sequence — nghiệm thu CLI thật (P3.7)', () => {
  it('suite demo xanh 114/114 (26 C&E + 87 motor + 1 tay), exit 0', async () => {
    const run = await runDemo();
    expect(run.code).toBe(0);
    expect(run.results.summary.total).toBe(114);
    expect(run.results.summary.pass).toBe(114);
    expect(run.results.summary.fail).toBe(0);
    expect(run.results.summary.error).toBe(0);
    expect(run.results.summary.skip).toBe(0);
    expect(run.results.summary.unbound).toBe(0);
    expect(run.results.summary.notRun).toBe(0);
    expect(run.results.summary.simMs).toBe(544500);
    expect(run.results.summary.wallMs).toBeGreaterThan(0);
    expect(run.results.unbound).toEqual([]);
  }, 120_000);

  it('resultsHash giống hệt 3 lần chạy (tất định)', async () => {
    const hashes: string[] = [];
    for (let i = 0; i < 3; i++) {
      const run = await runDemo();
      expect(run.code).toBe(0);
      hashes.push(run.results.resultsHash);
    }
    expect(hashes[0]).toMatch(/^[0-9a-f]{64}$/);
    expect(hashes[1]).toBe(hashes[0]);
    expect(hashes[2]).toBe(hashes[0]);
  }, 180_000);

  it('wall ≤ 60 s (§12.4)', async () => {
    const run = await runDemo();
    expect(run.code).toBe(0);
    expect(run.wallMs).toBeLessThanOrEqual(60_000);
  }, 120_000);

  it('CeResultMatrix phủ đủ 70 cell, tất cả PASS (§12.4 mục 5 — không bỏ sót im lặng)', async () => {
    const run = await runDemo();
    expect(run.code).toBe(0);
    const cells = run.results.ce?.cells ?? [];
    expect(cells).toHaveLength(70);
    for (const cell of cells) {
      expect(cell.status).toBe('PASS');
      expect(cell.tests.length).toBeGreaterThan(0);
    }
  }, 120_000);
});
