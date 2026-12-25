// E2E P6.1.3: nhất quán A/B/C trọn UI trên bản sao tạm motor-interlock
// có fixture lệch chủ đích — B từ plc/import/*.xml gốc (tag table + DB
// optimized sym:), C entities 2 nguồn SCADA trùng RUN_CMD (CON-E004) +
// nguồn stale banner hash/thời điểm; lọc mã, panel 3 cột, xuất CSV kiểm
// nội dung (BOM + hàng CON-E004), axe 0 serious/critical, ảnh acceptance.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4177 (bài học P6.1.1: cổng dùng chung gây flake toàn suite).
const PORT = 4177;
const BASE = `http://127.0.0.1:${String(PORT)}`;

let server: ChildProcess | undefined;
let projectDir = '';

const TAG_TABLE_XML = `<?xml version="1.0" encoding="utf-8"?>
<Document>
  <Engineering version="V21" />
  <SW.Tags.PlcTagTable ID="0">
    <AttributeList><Name>Tags</Name></AttributeList>
    <ObjectList>
      <SW.Tags.PlcTag ID="1" CompositionName="Tags"><AttributeList>
        <DataTypeName>Bool</DataTypeName><LogicalAddress>%Q0.0</LogicalAddress><Name>RUN_CMD</Name>
      </AttributeList></SW.Tags.PlcTag>
      <SW.Tags.PlcTag ID="2" CompositionName="Tags"><AttributeList>
        <DataTypeName>Bool</DataTypeName><LogicalAddress>%I0.4</LogicalAddress><Name>RUN_FB</Name>
      </AttributeList></SW.Tags.PlcTag>
      <SW.Tags.PlcTag ID="3" CompositionName="Tags"><AttributeList>
        <DataTypeName>Int</DataTypeName><LogicalAddress>%MW20</LogicalAddress><Name>PLC_ONLY</Name>
      </AttributeList></SW.Tags.PlcTag>
    </ObjectList>
  </SW.Tags.PlcTagTable>
</Document>
`;

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-consistency-'));
  projectDir = join(root, 'motor-interlock');
  await cp(join(process.cwd(), 'examples', 'motor-interlock'), projectDir, { recursive: true });
  await mkdir(join(projectDir, 'plc', 'import'), { recursive: true });
  await writeFile(join(projectDir, 'plc', 'import', 'tags.xml'), TAG_TABLE_XML);
  await mkdir(join(projectDir, 'sources', 'files'), { recursive: true });
  await writeFile(join(projectDir, 'sources', 'files', 'scada-a.csv'), 'name\nRUN_CMD\n');
  await writeFile(
    join(projectDir, 'sources', 'sources.yaml'),
    [
      'schemaVersion: 1',
      'sources:',
      '  - id: scada-a',
      '    kind: scada-tags',
      '    name: SCADA A',
      '    path: sources/files/scada-a.csv',
      `    hash: '${'0'.repeat(64)}'`,
      '    lastImportAt: 2026-12-20T00:00:00.000Z',
      '    lastImportBy: engineer',
      '    status: imported',
      '    targets: [sources/scada-a.entities.yaml]',
      '  - id: scada-b',
      '    kind: scada-tags',
      '    name: SCADA B',
      '    path: sources/files/scada-a.csv',
      '    status: new',
      '    targets: [sources/scada-b.entities.yaml]',
      '',
    ].join('\n'),
  );
  await writeFile(
    join(projectDir, 'sources', 'scada-a.entities.yaml'),
    [
      'schemaVersion: 1',
      'source: scada-a',
      'entities:',
      '  - name: RUN_CMD',
      '    address: Q0.0',
      '    type: boolean',
      '  - name: SCADA_ONLY',
      '    address: "%M30.0"',
      '    type: Bool',
      '',
    ].join('\n'),
  );
  await writeFile(
    join(projectDir, 'sources', 'scada-b.entities.yaml'),
    [
      'schemaVersion: 1',
      'source: scada-b',
      'entities:',
      '  - name: run_cmd',
      '    address: "%Q0.0"',
      '    type: Bool',
      '',
    ].join('\n'),
  );
  server = spawn(
    'npx',
    ['-y', 'tsx', 'apps/cli/src/index.ts', 'serve', projectDir, '--port', String(PORT), '--no-comms'],
    { cwd: process.cwd(), stdio: 'pipe', detached: true },
  );
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const res = await fetch(`${BASE}/api/v1/env/health`);
      if (res.ok) break;
    } catch {
      // Server chưa lên.
    }
    if (Date.now() > deadline) throw new Error('server e2e data-consistency không lên trong 90s');
    await new Promise((r) => setTimeout(r, 500));
  }
});

test.afterAll(async () => {
  if (server?.pid !== undefined) {
    try {
      process.kill(-server.pid, 'SIGTERM');
    } catch {
      server.kill('SIGTERM');
    }
  }
  await new Promise((r) => setTimeout(r, 500));
  if (server?.pid !== undefined) {
    try {
      process.kill(-server.pid, 'SIGKILL');
    } catch {
      // Nhóm tiến trình đã chết.
    }
  }
});

test('consistency motor: ma trận lệch + stale banner + lọc/panel 3 cột + CSV + axe', async ({
  page,
}) => {
  await page.goto(`${BASE}/p/motor-interlock/data/consistency`);
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('data-consistency-view')).toBeVisible();
  await expect(page.getByTestId('consistency-summary')).toContainText('A=8');
  await expect(page.getByTestId('consistency-summary')).toContainText('B=3');
  await expect(page.getByTestId('consistency-summary')).toContainText('C=3');

  // Banner nguồn stale kèm hash/thời điểm.
  await expect(page.getByTestId('consistency-stale-banner')).toBeVisible();
  await expect(page.getByTestId('consistency-stale-scada-a')).toContainText('stale');
  await expect(page.getByTestId('consistency-stale-scada-a')).toContainText('2026-12-20');

  // Lọc mã CON-E004 → chỉ RUN_CMD (C trùng 2 nguồn), panel 3 cột.
  await page.getByTestId('consistency-filter-code').selectOption('CON-E004');
  await expect(page.getByTestId('consistency-row-run_cmd')).toBeVisible();
  await page.getByTestId('consistency-row-run_cmd').click();
  await expect(page.getByTestId('consistency-detail')).toBeVisible();
  await expect(page.getByTestId('consistency-detail-A')).toContainText('%Q0.0');
  await expect(page.getByTestId('consistency-detail-B')).toContainText('tags.xml');
  await expect(page.getByTestId('consistency-detail-C')).toContainText('scada-a');
  await expect(page.getByTestId('consistency-detail-C')).toContainText('scada-b');
  await expect(page.getByTestId('consistency-detail-findings')).toContainText('CON-E004');

  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help}`),
  ).toEqual([]);
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.1.3');
  await mkdir(shotDir, { recursive: true });
  await page.screenshot({ path: join(shotDir, 'consistency-matrix.png'), fullPage: true });

  // Xuất CSV: kiểm nội dung thật (BOM + hàng CON-E004 + CON-E001).
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('consistency-export-csv').click();
  const download = await downloadPromise;
  const csvPath = join(projectDir, 'downloaded-consistency.csv');
  await download.saveAs(csvPath);
  const csv = await readFile(csvPath, 'utf8');
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv).toContain('code,severity,entity');
  expect(csv).toContain('CON-E004');
  expect(csv).toContain('CON-E001');
  expect(csv).toContain('PLC_ONLY');

  // Audit consistency.exported đã ghi.
  const auditRes = await fetch(`${BASE}/api/v1/audit?limit=50`);
  const audit = (await auditRes.json()) as { items: Array<{ action: string }> };
  expect(audit.items.map((i) => i.action)).toContain('consistency.exported');
});
