// E2E P6.1.4: topology crusher trọn UI — bản sao tạm xóa topology.yaml
// mẫu để kiểm EmptyState → gợi ý kèm bằng chứng → áp bản nháp → kéo
// node → lưu etag → nạp lại khớp; rồi tab Params hàng loạt sửa
// startDelayMs 3 conveyor → diff → lưu một giao dịch; audit đủ 2 mã;
// axe 0 serious/critical; ảnh acceptance.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4178 (bài học P6.1.1: cổng dùng chung gây flake toàn suite).
const PORT = 4178;
const BASE = `http://127.0.0.1:${String(PORT)}`;

let server: ChildProcess | undefined;
let projectDir = '';

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-topology-'));
  projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, { recursive: true });
  await rm(join(projectDir, 'plant', 'topology.yaml'), { force: true });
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
    if (Date.now() > deadline) throw new Error('server e2e data-topology không lên trong 90s');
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

test('topology crusher: gợi ý → kéo → lưu → nạp lại; params hàng loạt 3 conveyor', async ({
  page,
}) => {
  await page.goto(`${BASE}/p/crusher-sequence/data/topology`);
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('topology-view')).toBeVisible();
  await expect(page.getByTestId('topology-empty-suggest')).toBeVisible();

  await page.getByTestId('topology-empty-suggest').click();
  await expect(page.getByTestId('topology-suggest-dialog')).toBeVisible();
  await expect(page.getByTestId('topology-suggest-tick-BC01-BC02-material')).toBeChecked();
  await expect(page.getByTestId('topology-suggest-dialog')).toContainText('C&E CE-003');
  await page.getByTestId('topology-suggest-apply').click();
  await expect(page.getByTestId('topology-editor')).toBeVisible();
  await expect(page.getByTestId('topology-node-BC01')).toBeVisible();
  await expect(page.getByTestId('topology-dirty')).toBeVisible();

  // Kéo node BC02 một đoạn (React Flow drag thật).
  const node = page.getByTestId('topology-node-BC02');
  await expect(node).toBeVisible();
  const box = await node.boundingBox();
  if (box === null) throw new Error('không lấy được boundingBox node BC02');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 50, { steps: 12 });
  await page.mouse.up();

  await page.getByTestId('topology-save').click();
  await expect(page.getByTestId('topology-notice')).toContainText('topology.yaml');
  const savedText = await readFile(join(projectDir, 'plant', 'topology.yaml'), 'utf8');
  expect(savedText).toContain('equipment: BC01');
  expect(savedText).toContain('from: BC01');
  expect(savedText).toContain('kind: material');

  // Nạp lại khớp bản đã lưu.
  await page.reload();
  await expect(page.getByTestId('topology-editor')).toBeVisible();
  await expect(page.getByTestId('topology-node-BC03')).toBeVisible();
  await expect(page.getByTestId('topology-edges-table')).toContainText('BC01');

  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help}`),
  ).toEqual([]);
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.1.4');
  await mkdir(shotDir, { recursive: true });
  await page.screenshot({ path: join(shotDir, 'topology-editor.png'), fullPage: true });

  // Params hàng loạt: 3 conveyor startDelayMs 500 → 900 một giao dịch.
  await page.goto(`${BASE}/p/crusher-sequence/model/equipment`);
  await expect(page.getByTestId('designer-tab-params')).toBeVisible();
  await page.getByTestId('designer-tab-params').click();
  await expect(page.getByTestId('params-bulk')).toBeVisible();
  await page.getByTestId('params-model').selectOption('conveyor_simple');
  await expect(page.getByTestId('params-cell-BC01-startDelayMs')).toBeVisible();
  for (const id of ['BC01', 'BC02', 'BC03']) {
    await page.getByRole('checkbox', { name: new RegExp(`${id}$`) }).check();
  }
  await page.getByTestId('params-bulk-param').selectOption('startDelayMs');
  await page.getByTestId('params-bulk-value').fill('900');
  await page.getByTestId('params-apply-selected').click();
  await expect(page.getByTestId('params-diff')).toContainText('BC01.startDelayMs');
  await expect(page.getByTestId('params-diff')).toContainText('900');
  await page.screenshot({ path: join(shotDir, 'params-bulk.png'), fullPage: true });
  await page.getByTestId('params-save').click();
  await expect(page.getByTestId('params-notice')).toContainText('OQ-384');
  const equipmentText = await readFile(join(projectDir, 'plant', 'equipment.yaml'), 'utf8');
  expect(equipmentText.match(/startDelayMs: 900/g)).toHaveLength(3);
  expect(equipmentText).toContain('startDelayMs: manual');

  const auditRes = await fetch(`${BASE}/api/v1/audit?limit=50`);
  const audit = (await auditRes.json()) as { items: Array<{ action: string }> };
  const actions = audit.items.map((i) => i.action);
  expect(actions).toContain('topology.saved');
  expect(actions).toContain('equipment.params.updated');
});
