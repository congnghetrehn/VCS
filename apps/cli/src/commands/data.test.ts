// Test `vcs data impact|rename` (M6 §7.4, P6.1.1).
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoreRepo, openStore } from '@vcs/store';
import {
  dataConsistencyCommand,
  dataDesignReviewCommand,
  dataImpactCommand,
  dataRenameCommand,
  dataSourcesAddCommand,
  dataSourcesImportCommand,
  dataSourcesListCommand,
  dataTopologySuggestCommand,
  dataTopologyValidateCommand,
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

describe('vcs data topology validate|suggest (P6.1.4)', () => {
  it('chưa có topology: validate exit 0 trống có lý do; suggest in bằng chứng, không ghi file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-cli-topology-'));
    await cp(join(ROOT, 'examples', 'crusher-sequence'), dir, { recursive: true });
    await rm(join(dir, 'plant', 'topology.yaml'), { force: true });
    const { lines } = capture();
    expect(dataTopologyValidateCommand(dir)).toBe(0);
    expect(lines.join('\n')).toContain('chưa có file');
    expect(dataTopologySuggestCommand(dir)).toBe(0);
    const out = lines.join('\n');
    expect(out).toContain('BC01 -> BC02 [material]');
    expect(out).toContain('C&E');
    expect(out).toContain('điểm cắm');
    await expect(readFile(join(dir, 'plant', 'topology.yaml'), 'utf8')).rejects.toThrow();
  });

  it('topology lỗi TOP-E001 exit 2; cảnh báo chỉ exit 2 khi --fail-on warning; sai tham số exit 3', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-cli-topology-'));
    await cp(join(ROOT, 'examples', 'crusher-sequence'), dir, { recursive: true });
    await rm(join(dir, 'plant', 'topology.yaml'), { force: true });
    capture();
    await writeFile(
      join(dir, 'plant', 'topology.yaml'),
      'schemaVersion: 1\nnodes:\n  - equipment: XX99\nedges: []\n',
    );
    expect(dataTopologyValidateCommand(dir)).toBe(2);
    expect(dataTopologyValidateCommand(dir, { failOn: 'never' })).toBe(0);
    await writeFile(
      join(dir, 'plant', 'topology.yaml'),
      'schemaVersion: 1\nnodes:\n  - equipment: BC01\nedges: []\n',
    );
    // Thiết bị còn lại chưa vào topology = TOP-W002.
    expect(dataTopologyValidateCommand(dir)).toBe(0);
    expect(dataTopologyValidateCommand(dir, { failOn: 'warning' })).toBe(2);
    expect(dataTopologyValidateCommand(undefined)).toBe(3);
    expect(dataTopologySuggestCommand(dir, { failOn: 'sai' })).toBe(3);
  });

  it('--json validate/suggest parse được, parity API', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-cli-topology-'));
    await cp(join(ROOT, 'examples', 'crusher-sequence'), dir, { recursive: true });
    await rm(join(dir, 'plant', 'topology.yaml'), { force: true });
    const { lines } = capture();
    expect(dataTopologyValidateCommand(dir, { json: true })).toBe(0);
    const report = JSON.parse(lines.join('\n')) as { exists: boolean; path: string };
    expect(report).toMatchObject({ exists: false, path: 'plant/topology.yaml' });
    lines.length = 0;
    expect(dataTopologySuggestCommand(dir, { json: true })).toBe(0);
    const suggest = JSON.parse(lines.join('\n')) as {
      suggestions: Array<{ from: string; to: string; evidence: unknown[] }>;
    };
    expect(suggest.suggestions.length).toBeGreaterThan(0);
    expect(suggest.suggestions[0]?.evidence.length).toBeGreaterThan(0);
  });
});

describe('vcs data design-review (P6.1.5)', () => {
  async function crusher(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'vcs-cli-design-review-'));
    await cp(join(ROOT, 'examples', 'crusher-sequence'), dir, { recursive: true });
    return dir;
  }

  it('crusher: 7 DR-008, DR-010/011 chưa chạy M6.3, exit theo --fail-on', async () => {
    const dir = await crusher();
    const { lines } = capture();
    expect(await dataDesignReviewCommand(dir)).toBe(0);
    const out = lines.join('\n');
    expect(out.match(/DR-008 \[open\]/g)).toHaveLength(7);
    expect(out).toContain('DR-010 chưa chạy — M6.3');
    expect(out).toContain('DR-011 chưa chạy — M6.3');
    expect(await dataDesignReviewCommand(dir, { failOn: 'warning' })).toBe(2);
    expect(await dataDesignReviewCommand(dir, { failOn: 'never' })).toBe(0);
    expect(await dataDesignReviewCommand(dir, { failOn: 'sai' })).toBe(3);
    expect(await dataDesignReviewCommand(undefined)).toBe(3);
  });

  it('--json + --export csv/xlsx/json + audit design-review.exported', async () => {
    const dir = await crusher();
    const { lines } = capture();
    expect(await dataDesignReviewCommand(dir, { json: true })).toBe(0);
    const report = JSON.parse(lines.join('\n')) as {
      summary: { total: number };
      findings: Array<{ key: string; rule: string }>;
    };
    expect(report.summary.total).toBe(7);
    expect(report.findings.every((f) => f.rule === 'DR-008')).toBe(true);
    for (const ext of ['csv', 'xlsx', 'json'] as const) {
      const path = join(dir, `design-review.${ext}`);
      expect(await dataDesignReviewCommand(dir, { export: path })).toBe(0);
      const bytes = await readFile(path);
      if (ext === 'csv') expect(bytes.toString('utf8').charCodeAt(0)).toBe(0xfeff);
      if (ext === 'xlsx') expect(bytes.subarray(0, 2).toString()).toBe('PK');
      if (ext === 'json') {
        expect((JSON.parse(bytes.toString('utf8')) as { summary: { total: number } }).summary.total).toBe(7);
      }
    }
    expect(await dataDesignReviewCommand(dir, { export: join(dir, 'x.pdf') })).toBe(3);
    const store = openStore(dir);
    try {
      const audit = new StoreRepo(store.driver).listAudit({ limit: 20, offset: 0 });
      expect(JSON.stringify(audit).match(/design-review\.exported/g)).toHaveLength(3);
    } finally {
      store.close();
    }
  });

  it('--accept/--revoke cần --note + --yes, ghi file + audit actor cli', async () => {
    const dir = await crusher();
    const { lines } = capture();
    expect(await dataDesignReviewCommand(dir, { json: true })).toBe(0);
    const report = JSON.parse(lines.join('\n')) as {
      findings: Array<{ key: string; subject: { equipment?: string } }>;
    };
    const key = report.findings.find((f) => f.subject.equipment === 'AF01')?.key as string;
    expect(await dataDesignReviewCommand(dir, { accept: key, yes: true })).toBe(3);
    expect(await dataDesignReviewCommand(dir, { accept: key, note: 'x' })).toBe(3);
    expect(
      await dataDesignReviewCommand(dir, { accept: key, note: 'reset cứng ngoài C&E', yes: true }),
    ).toBe(0);
    const text = await readFile(join(dir, 'tests', 'design-review.yaml'), 'utf8');
    expect(text).toContain('equipment: AF01');
    expect(text).toContain('acceptedBy: cli');
    expect(await dataDesignReviewCommand(dir, { revoke: key })).toBe(3);
    expect(await dataDesignReviewCommand(dir, { revoke: key, yes: true })).toBe(0);
    expect(await dataDesignReviewCommand(dir, { revoke: key, yes: true })).toBe(2);
    const store = openStore(dir);
    try {
      const audit = JSON.stringify(new StoreRepo(store.driver).listAudit({ limit: 20, offset: 0 }));
      expect(audit).toContain('design-review.accepted');
      expect(audit).toContain('design-review.revoked');
    } finally {
      store.close();
    }
  });
});
