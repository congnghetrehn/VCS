// E2E P6.4.1: alarm engine lõi trên bản sao tạm hello-tags + alarms.yaml
// (discrete LAMP_HEARTBEAT blink 500ms): panel trong Run → Sự kiện hiện
// normal → step mô phỏng → active-unack → ack UI → active-ack; lịch sử
// nguồn alarm trong bảng sự kiện; axe 0 serious/critical; ảnh thật
// Help/acceptance. Không sửa examples gốc.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4202 (4201 data-intake).
const PORT = 4202;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let server: ChildProcess | undefined;

const ALARMS_YAML = `classes:
  warning: { priority: 500, color: "token:warning" }
alarms:
  - id: ALM_HEARTBEAT
    source: LAMP_HEARTBEAT
    type: discrete
    class: warning
    shelvable: true
    message: { vi: "Đèn heartbeat đang sáng", en: "Heartbeat lamp is on" }
  - id: ALM_PT01_H
    source: eng(PT01)
    type: high
    limit: 9
    deadband: 0.5
    class: warning
    unit: bar
    message: { vi: "Áp suất PT01 cao", en: "PT01 pressure high" }
`;

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-run-alarms-'));
  const projectDir = join(root, 'hello-tags');
  await cp(join(process.cwd(), 'examples', 'hello-tags'), projectDir, { recursive: true });
  await mkdir(join(projectDir, 'alarms'), { recursive: true });
  await writeFile(join(projectDir, 'alarms', 'alarms.yaml'), ALARMS_YAML);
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
    if (Date.now() > deadline) throw new Error('server e2e run-alarms không lên trong 90s');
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

test('alarm panel: kích hoạt theo sim time, ack qua UI, lịch sử nguồn alarm P6.4.1', async ({ page }) => {
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.4.1');
  await mkdir(shotDir, { recursive: true });
  await page.goto(`${BASE}/p/hello-tags/run/events`);
  await expect(page.getByTestId('alarm-panel')).toBeVisible();
  await expect(page.getByTestId('alarm-row-ALM_HEARTBEAT')).toContainText('normal');
  await expect(page.getByTestId('alarm-row-ALM_PT01_H')).toContainText('normal');

  // Step 60 bước 10ms = 600ms sim: heartbeat blink bật → alarm kích hoạt.
  await page.getByTestId('run-tab-overview').click();
  await expect(page.getByTestId('run-overview-view')).toBeVisible();
  await page.getByTestId('run-step-count').fill('60');
  await page.getByTestId('run-btn-step').click();
  await page.waitForTimeout(600);
  await page.getByTestId('run-tab-events').click();
  await expect(page.getByTestId('alarm-row-ALM_HEARTBEAT')).toContainText('active-unack', { timeout: 10_000 });
  await expect(page.getByTestId('alarm-counts')).toContainText('active-unack 1');

  const axe = await new AxeBuilder({ page }).analyze();
  const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious).toEqual([]);

  await page.screenshot({ path: join(shotDir, 'run-alarms.png'), fullPage: true });
  await page.screenshot({ path: join(process.cwd(), 'apps', 'web', 'public', 'help', 'alarm-engine-light.png'), fullPage: true });

  // Ack qua UI (vai mặc định engineer) → active-ack, lịch sử có alarm.activated.
  await page.getByTestId('alarm-ack-ALM_HEARTBEAT').click();
  await expect(page.getByTestId('alarm-row-ALM_HEARTBEAT')).toContainText('active-ack', { timeout: 10_000 });
  await expect(page.getByText('alarm.activated').first()).toBeVisible();
});

test('AlarmList P6.4.2: banner, bulk ack, lịch sử/thống kê/cấu hình/gợi ý', async ({ page }) => {
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.4.2');
  await mkdir(shotDir, { recursive: true });

  // Step tiếp 120 bước (1,2s sim): heartbeat tắt rồi bật lại → active-unack mới.
  await page.goto(`${BASE}/p/hello-tags/run/overview`);
  await expect(page.getByTestId('run-overview-view')).toBeVisible();
  await page.getByTestId('run-step-count').fill('120');
  await page.getByTestId('run-btn-step').click();
  await page.waitForTimeout(600);

  // Banner toàn shell hiện active-unack, mở AlarmList từ banner.
  await expect(page.getByTestId('alarm-banner')).toContainText('ALM_HEARTBEAT', { timeout: 10_000 });
  await page.getByTestId('alarm-banner-open').click();
  await expect(page.getByTestId('alarm-list-view')).toBeVisible();
  await expect(page.getByTestId('alarm-row-ALM_HEARTBEAT')).toContainText('active-unack', { timeout: 10_000 });
  await expect(page.getByTestId('alarm-banner')).toHaveCount(0);

  // Lọc trạng thái + chọn + bulk ack → active-ack, kết quả 1/1.
  await page.getByTestId('alarm-filter-state').selectOption('active-unack');
  await page.getByTestId('alarm-select-ALM_HEARTBEAT').check();
  await expect(page.getByTestId('alarm-selected-count')).toContainText('1');
  await page.getByTestId('alarm-bulk-ack').click();
  await expect(page.getByTestId('alarm-list-notice')).toContainText('1/1 ok', { timeout: 10_000 });
  await page.getByTestId('alarm-filter-state').selectOption('');
  await expect(page.getByTestId('alarm-row-ALM_HEARTBEAT')).toContainText('active-ack', { timeout: 10_000 });

  // Lịch sử + thống kê.
  await page.getByTestId('alarm-history-load').click();
  await expect(page.getByTestId('alarm-history-table')).toContainText('ALM_HEARTBEAT', { timeout: 10_000 });
  await page.getByTestId('alarm-stats-load').click();
  await expect(page.getByTestId('alarm-stats-body')).toContainText('chattering', { timeout: 10_000 });
  await expect(page.getByTestId('alarm-stats-table')).toContainText('ALM_HEARTBEAT');

  // Cấu hình: tải, sửa message vi dòng đầu, lưu etag atomic.
  await page.getByTestId('alarm-config-load').click();
  await expect(page.getByTestId('alarm-config-table')).toBeVisible({ timeout: 10_000 });
  const firstRowInputs = page.getByTestId('alarm-config-table').locator('tbody tr').first().locator('input');
  await firstRowInputs.nth(6).fill('Đèn heartbeat đang sáng (đã sửa P6.4.2)');
  await page.getByTestId('alarm-config-save').click();
  await expect(page.getByTestId('alarm-list-notice')).toContainText('etag', { timeout: 10_000 });

  // Gợi ý preview hiện danh sách (tick được mục không conflict nếu có).
  await page.getByTestId('alarm-suggest-load').click();
  await expect(page.getByTestId('alarm-suggest-list')).toBeVisible({ timeout: 10_000 });

  const axe = await new AxeBuilder({ page }).analyze();
  const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious).toEqual([]);

  // Ảnh Help/acceptance phải thấy đầu trang AlarmList (gate P6.4.2:
  // bản đầu chụp giữa trang, bảng cấu hình bị cắt trái).
  await page.getByTestId('alarm-list-view').evaluate((el) => {
    el.scrollIntoView({ block: 'start' });
    let node: HTMLElement | null = el.parentElement;
    while (node !== null) { node.scrollTop = 0; node = node.parentElement; }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(shotDir, 'alarm-list.png'), fullPage: true });
  await page.screenshot({
    path: join(process.cwd(), 'apps', 'web', 'public', 'help', 'alarm-list-light.png'),
    fullPage: true,
  });
});
