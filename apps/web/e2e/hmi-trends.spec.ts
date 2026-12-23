// E2E P6.4.4: Trend + HistoryStore bền trên bản sao tạm
// motor-interlock: thêm pen + lưu hmi/trends.json → step mô phỏng sinh
// mẫu → màn trends live vẽ pen + legend → xuất CSV đạt → axe 0
// serious/critical → ảnh thật Help/acceptance. Không sửa examples gốc.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Cổng riêng 4204 (4203 hmi-workspace).
const PORT = 4204;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let server: ChildProcess | undefined;
let projectDir = '';

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-hmi-trends-'));
  projectDir = join(root, 'motor-interlock');
  await cp(join(process.cwd(), 'examples', 'motor-interlock'), projectDir, { recursive: true });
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
    if (Date.now() > deadline) throw new Error('server e2e hmi-trends không lên trong 90s');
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

async function expectAxeClean(page: Page): Promise<void> {
  const axe = await new AxeBuilder({ page }).analyze();
  const serious = axe.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(serious).toEqual([]);
}

test('Trend/history P6.4.4', async ({ page }) => {
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.4.4');
  const helpDir = join(process.cwd(), 'apps', 'web', 'public', 'help');
  await mkdir(shotDir, { recursive: true });

  // Thêm pen + lưu định nghĩa (engineer mặc định khi chưa đặt token).
  await page.goto(`${BASE}/p/motor-interlock/hmi/trends`);
  await expect(page.getByTestId('hmi-trends-view')).toBeVisible();
  await page.getByTestId('trend-add-pen').click();
  await expect(page.getByTestId('trend-pen-row-pen1')).toBeVisible();
  await page.getByTestId('trend-pen-label-pen1').fill('Motor pen');
  await page.getByTestId('trend-id').fill('trend-1');
  await page.getByTestId('trend-pen-style-pen1').selectOption('step');
  await page.getByTestId('trend-save').click();
  await expect(page.getByTestId('trend-select')).toHaveValue('trend-1', { timeout: 10_000 });
  const saved = JSON.parse(await readFile(join(projectDir, 'hmi', 'trends.json'), 'utf8')) as {
    trends: Array<{ id: string; pens: Array<{ label: string }> }>;
  };
  expect(saved.trends[0]?.pens[0]?.label).toBe('Motor pen');

  // Sinh mẫu lịch sử bền: runtime giữ START (momentary) + chạy thật
  // vài giây sim, nhả ra, chạy tiếp — pen START_PB đổi 0→1→0.
  await page.goto(`${BASE}/p/motor-interlock/hmi/runtime/overview`);
  await expect(page.getByTestId('hmi-runtime-view')).toBeVisible();
  const start = page.getByTestId('hmi-button-btn-start');
  await expect(start).toBeVisible();
  await start.dispatchEvent('pointerdown');
  await page.getByRole('button', { name: 'Chạy', exact: true }).first().click();
  await page.waitForTimeout(3500);
  await start.dispatchEvent('pointerup');
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'Tạm dừng', exact: true }).first().click();

  // Trends live: pen vẽ đường + legend nhãn chữ + stats epoch.
  await page.goto(`${BASE}/p/motor-interlock/hmi/trends`);
  await expect(page.getByTestId('hmi-trends-view')).toBeVisible();
  await expect(page.getByTestId('trend-chart')).toBeVisible();
  await expect(page.getByTestId('trend-legend-pen1')).toContainText('Motor pen', { timeout: 10_000 });
  await expect(page.getByTestId('trend-stats')).toContainText('epoch', { timeout: 10_000 });
  const d = await page.getByTestId('trend-pen-pen1').getAttribute('d');
  expect(d).toBeTruthy();
  expect((d ?? '').length).toBeGreaterThan(2);
  await page.getByTestId('trend-window').selectOption('30000');
  await page.waitForTimeout(2500);
  await expectAxeClean(page);
  await page.getByTestId('trend-chart').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(shotDir, 'hmi-trends.png') });
  await page.screenshot({ path: join(helpDir, 'hmi-trends-light.png') });

  // Xuất CSV đạt (engineer có exportTrend).
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('trend-export-csv').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain('.csv');
  const csvPath = await download.path();
  expect(csvPath).toBeTruthy();
  const csv = await readFile(csvPath, 'utf8');
  expect(csv).toContain('sim_ms');
});
