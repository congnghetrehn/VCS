// Test `vcs data impact|rename` (M6 §7.4, P6.1.1).
import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoreRepo, openStore } from '@vcs/store';
import {
  dataConsistencyCommand,
  dataImpactCommand,
  dataRenameCommand,
  dataSourcesAddCommand,
  dataSourcesImportCommand,
  dataSourcesListCommand,
} from './data.js';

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


describe('vcs data sources list|add|import|reimport', () => {
  it('add → list → import dry-run/yes → reimport + audit', async () => {
    const dir = await tempProject();
    const { lines } = capture();
    const csvPath = join(dir, 'motors.csv');
    await writeFile(csvPath, 'Equipment ID,Model,Rated Current (A)\nM01,motor_dol,102\n');
    expect(dataSourcesAddCommand(dir, 'motor-list', csvPath, { name: 'Motors' })).toBe(0);
    expect(dataSourcesListCommand(dir)).toBe(0);
    expect(lines.join('\n')).toContain('motors');
    // Chưa --yes → exit 3, chưa ghi.
    expect(await dataSourcesImportCommand(dir, 'motors')).toBe(3);
    expect(await dataSourcesImportCommand(dir, 'motors', { dryRun: true })).toBe(0);
    expect(await dataSourcesImportCommand(dir, 'motors', { yes: true })).toBe(0);
    expect(await readFile(join(dir, 'plant', 'equipment.yaml'), 'utf8')).toContain('ratedCurrentA');
    expect(await dataSourcesImportCommand(dir, 'motors', { yes: true }, true)).toBe(0);
    const store = openStore(dir);
    try {
      const actions = new StoreRepo(store.driver)
        .listAudit({ limit: 50, offset: 0 })
        .items.map((i) => i.action);
      expect(actions).toContain('source.added');
      expect(actions).toContain('source.imported');
      expect(actions).toContain('source.reimported');
    } finally {
      store.close();
    }
  });

  it('reimport nguồn chưa import → exit 2; kind sai → exit 3', async () => {
    const dir = await tempProject();
    capture();
    const csvPath = join(dir, 'motors.csv');
    await writeFile(csvPath, 'Equipment ID,Model\nM01,motor_dol\n');
    expect(dataSourcesAddCommand(dir, 'sai-kind', csvPath)).toBe(3);
    expect(dataSourcesAddCommand(dir, 'motor-list', csvPath, { name: 'Motors' })).toBe(0);
    expect(await dataSourcesImportCommand(dir, 'motors', { yes: true }, true)).toBe(2);
    expect(dataSourcesListCommand(undefined)).toBe(3);
  });
});

describe('vcs data consistency (P6.1.3)', () => {
  it('motor A+F: cảnh báo W006 chưa gán, exit 0 mặc định, --fail-on warning exit 2', async () => {
    const dir = await tempProject();
    const { lines } = capture();
    expect(await dataConsistencyCommand(dir)).toBe(0);
    expect(lines.join('\n')).toContain('CON-W006');
    expect(lines.join('\n')).toContain('Nhất quán A/B/C');
    expect(await dataConsistencyCommand(dir, { failOn: 'warning' })).toBe(2);
    expect(await dataConsistencyCommand(dir, { failOn: 'never' })).toBe(0);
    expect(await dataConsistencyCommand(dir, { failOn: 'sai' })).toBe(3);
    expect(await dataConsistencyCommand(undefined)).toBe(3);
  });

  it('--json + --export csv BOM/xlsx + audit consistency.exported', async () => {
    const dir = await tempProject();
    const { lines } = capture();
    expect(await dataConsistencyCommand(dir, { json: true })).toBe(0);
    const parsed = JSON.parse(lines.join('\n')) as {
      summary: { entities: number; warnings: number };
    };
    expect(parsed.summary.entities).toBe(8);
    expect(parsed.summary.warnings).toBeGreaterThan(0);

    const csvPath = join(dir, 'consistency.csv');
    expect(await dataConsistencyCommand(dir, { export: csvPath })).toBe(0);
    const csv = await readFile(csvPath, 'utf8');
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('CON-W006');

    const xlsxPath = join(dir, 'consistency.xlsx');
    expect(await dataConsistencyCommand(dir, { export: xlsxPath })).toBe(0);
    expect((await readFile(xlsxPath)).subarray(0, 2).toString()).toBe('PK');
    expect(await dataConsistencyCommand(dir, { export: join(dir, 'x.pdf') })).toBe(3);

    const store = openStore(dir);
    try {
      const audit = new StoreRepo(store.driver).listAudit({ limit: 20, offset: 0 });
      const exported = JSON.stringify(audit).match(/consistency\.exported/g) ?? [];
      expect(exported).toHaveLength(2);
    } finally {
      store.close();
    }
  });
});
