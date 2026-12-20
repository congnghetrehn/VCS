// Test `vcs data impact|rename` (M6 §7.4, P6.1.1).
import { cp, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoreRepo, openStore } from '@vcs/store';
import { dataImpactCommand, dataRenameCommand } from './data.js';

const ROOT = fileURLToPath(new URL('../../../..', import.meta.url));
const MOTOR = join(ROOT, 'examples', 'motor-interlock');

afterEach(() => {
  vi.restoreAllMocks();
});

async function tempProject(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-cli-data-'));
  await cp(MOTOR, dir, { recursive: true });
  return dir;
}

function capture(): { lines: string[] } {
  const lines: string[] = [];
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(' '));
  });
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(' '));
  });
  return { lines };
}

describe('vcs data impact', () => {
  it('in where-used, exit 0; không tìm thấy exit 2; sai kind exit 3', async () => {
    const dir = await tempProject();
    const { lines } = capture();
    expect(dataImpactCommand(dir, 'tag', 'RUN_CMD')).toBe(0);
    expect(lines.join('\n')).toContain('Dùng ở');
    expect(dataImpactCommand(dir, 'tag', 'KHONG_CO')).toBe(2);
    expect(dataImpactCommand(dir, 'sai-kind', 'RUN_CMD')).toBe(3);
    expect(dataImpactCommand(undefined, 'tag', 'RUN_CMD')).toBe(3);
  });

  it('--json in impact JSON', async () => {
    const dir = await tempProject();
    const { lines } = capture();
    expect(dataImpactCommand(dir, 'equipment', 'M01', { json: true })).toBe(0);
    const parsed = JSON.parse(lines.join('\n')) as { entity: { id: string } };
    expect(parsed.entity.id).toBe('M01');
  });
});

describe('vcs data rename', () => {
  it('--dry-run không ghi; thiếu --yes exit 3 không ghi', async () => {
    const dir = await tempProject();
    capture();
    expect(dataRenameCommand(dir, 'tag', 'FAULT_LAMP', 'FAULT_LAMP2', { dryRun: true })).toBe(0);
    expect(await readFile(join(dir, 'tags', 'tags.yaml'), 'utf8')).not.toContain('FAULT_LAMP2');
    expect(dataRenameCommand(dir, 'tag', 'FAULT_LAMP', 'FAULT_LAMP2')).toBe(3);
    expect(await readFile(join(dir, 'tags', 'tags.yaml'), 'utf8')).not.toContain('FAULT_LAMP2');
  });

  it('--yes apply + audit data.renamed trong store', async () => {
    const dir = await tempProject();
    capture();
    expect(dataRenameCommand(dir, 'tag', 'FAULT_LAMP', 'FAULT_LAMP2', { yes: true })).toBe(0);
    expect(await readFile(join(dir, 'tags', 'tags.yaml'), 'utf8')).toContain('FAULT_LAMP2');
    const store = openStore(dir);
    try {
      const audit = new StoreRepo(store.driver).listAudit({ limit: 20, offset: 0 });
      expect(JSON.stringify(audit)).toContain('data.renamed');
    } finally {
      store.close();
    }
  });

  it('tên trùng → exit 2, không ghi', async () => {
    const dir = await tempProject();
    capture();
    expect(dataRenameCommand(dir, 'tag', 'FAULT_LAMP', 'RUN_CMD', { yes: true })).toBe(2);
    expect(await readFile(join(dir, 'tags', 'tags.yaml'), 'utf8')).toContain('name: FAULT_LAMP');
  });
});
