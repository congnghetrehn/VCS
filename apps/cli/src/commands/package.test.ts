// Test CLI package/report (P6.3.9 Q1/Q3): verify exit 0/2/3 thuần
// không DB, report build thư mục dự án crusher, tham số sai exit 3.
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildFatPackage } from '@vcs/report';
import { packageBuildCommand, packageVerifyCommand } from './package.js';
import { reportBuildCommand } from './report.js';

const dirs: string[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tmp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-cli-pkg-'));
  dirs.push(dir);
  return dir;
}

describe('vcs package verify / report build (P6.3.9)', () => {
  it('verify đạt 0, hỏng 3, thiếu file/tham số 3', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const dir = tmp();
    const built = await buildFatPackage({
      session: { id: 'SES-CLI', state: 'signed', procedureId: 'FAT-CLI' },
      snapshot: { kind: 'fat', id: 'FAT-CLI', version: 1, title: 'CLI', sections: [] },
      results: {
        format: 'vcs-fat-results', version: 1, draft: false,
        session: { id: 'SES-CLI', state: 'signed', procedureId: 'FAT-CLI' },
        snapshot: { kind: 'fat', id: 'FAT-CLI', version: 1, title: 'CLI', sections: [] },
        snapshotHash: '', baseline: null, results: [], deviations: [],
        witnessConfirmations: [], signatures: [], punch: [], gate: null,
      },
      baseline: null,
      reportHtml: '<!doctype html><html><body>FAT</body></html>',
      punchXlsx: Buffer.from('PK-punch'),
      evidence: [],
      draft: false,
      timestamp: new Date('2026-12-22T00:00:00.000Z'),
    });
    const file = join(dir, 'pkg.zip');
    writeFileSync(file, built.zip);
    expect(await packageVerifyCommand(file, { json: true })).toBe(0);
    const broken = join(dir, 'broken.zip');
    writeFileSync(broken, Buffer.from('not a zip'));
    expect(await packageVerifyCommand(broken)).toBe(3);
    expect(await packageVerifyCommand(join(dir, 'missing.zip'))).toBe(3);
    expect(await packageVerifyCommand(undefined)).toBe(3);
    expect(await packageBuildCommand(undefined, undefined)).toBe(3);
  }, 60_000);

  it('report build thư mục dự án crusher + kind sai exit 3', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const dir = tmp();
    cpSync(join(process.cwd(), 'examples', 'crusher-sequence'), dir, { recursive: true });
    rmSync(join(dir, '.vcs'), { recursive: true, force: true });
    const out = join(dir, 'coverage.html');
    expect(
      await reportBuildCommand(dir, { kind: 'coverage', format: 'html', out }),
    ).toBe(0);
    expect(await reportBuildCommand(dir, { kind: 'khong-co' })).toBe(3);
    expect(await reportBuildCommand(dir, {})).toBe(3);
  }, 60_000);
});
