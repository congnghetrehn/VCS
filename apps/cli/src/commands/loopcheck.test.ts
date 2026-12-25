// Test CLI loopcheck (P6.3.10): generate/validate exit 0/2/3 trên
// bản sao crusher thật. Fixture tổng hợp (X-009 chưa mẫu thật).
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loopcheckGenerateCommand, loopcheckValidateCommand } from './loopcheck.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function setup(): string {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-loop-cli-'));
  dirs.push(dir);
  cpSync(join(process.cwd(), 'examples', 'crusher-sequence'), dir, { recursive: true });
  rmSync(join(dir, '.vcs'), { recursive: true, force: true });
  return dir;
}

describe('vcs loopcheck generate|validate', () => {
  it('generate preview + commit exit 0; validate exit 0', async () => {
    const dir = setup();
    expect(await loopcheckGenerateCommand(dir, {
      id: 'LOOP-CLI', title: 'Loop CLI', preview: true,
    })).toBe(0);
    expect(await loopcheckValidateCommand(dir, 'LOOP-CLI')).toBe(2);
    expect(await loopcheckGenerateCommand(dir, {
      id: 'LOOP-CLI', title: 'Loop CLI',
    })).toBe(0);
    expect(await loopcheckValidateCommand(dir, 'LOOP-CLI')).toBe(0);
    expect(await loopcheckValidateCommand(dir, undefined)).toBe(0);
  });

  it('tham số sai exit 3; procedure không có exit 2', async () => {
    const dir = setup();
    expect(await loopcheckGenerateCommand(dir, {})).toBe(3);
    expect(await loopcheckGenerateCommand(undefined, { id: 'X', title: 'Y' })).toBe(3);
    expect(await loopcheckGenerateCommand(dir, { id: 'X', title: 'Y', kind: 'fat' })).toBe(3);
    expect(await loopcheckValidateCommand(undefined, undefined)).toBe(3);
    expect(await loopcheckValidateCommand(dir, 'KHONG-CO')).toBe(2);
  });
});
