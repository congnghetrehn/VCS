// E2E P6.2.3: run console crusher — overview thanh thời gian/step,
// watch ghi inline + force/unforce + biểu thức + lưu bố cục nạp lại,
// scope tín hiệu/trigger/cursor Δt/Δy/xuất CSV BOM/PNG, audit, axe 0
// serious/critical, ảnh acceptance. Không sửa examples gốc.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Cổng riêng 4182 (4180 design-review, 4181 recordings).
const PORT = 4182;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let server: ChildProcess | undefined;

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-run-console-'));
  const projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, { recursive: true });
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
    if (Date.now() > deadline) throw new Error('server e2e run-console không lên trong 90s');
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

async function stepFromOverview(page: Page): Promise<void> {
  await page.getByTestId('run-tab-overview').click();
  await expect(page.getByTestId('run-overview-view')).toBeVisible();
  await page.getByTestId('run-step-count').fill('20');
  await page.getByTestId('run-btn-step').click();
  await page.waitForTimeout(300);
}

async function gotoWatchEstop(page: Page): Promise<void> {
  await page.getByTestId('run-tab-watch').click();
  await expect(page.getByTestId('run-watch-view')).toBeVisible();
  await page.getByTestId('watch-filter').fill('ESTOP_OK');
  await expect(page.getByTestId('watch-row-ESTOP_OK')).toBeVisible();
}

test('run console crusher: overview/watch ghi+force/scope trigger cursor CSV', async ({ page }) => {
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.2.3');
  await mkdir(shotDir, { recursive: true });

  // Overview: thanh thời gian + step.
  await page.goto(`${BASE}/p/crusher-sequence/run/overview`);
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('run-overview-view')).toBeVisible();
  await expect(page.getByTestId('run-timeline')).toBeVisible();
  await stepFromOverview(page);
  await expect(page.getByTestId('run-sim-time')).not.toHaveText('0:00.000');
  await page.screenshot({ path: join(shotDir, 'overview.png') });

  // Watch: ghi inline false rồi true (journal source=watch) → cặp
  // điểm 0→1 trong TraceStore cho trigger cạnh lên ở scope.
  await gotoWatchEstop(page);
  await page.getByTestId('watch-input-ESTOP_OK').fill('false');
  await page.getByTestId('watch-write-ESTOP_OK').click();
  await expect(page.getByTestId('watch-value-ESTOP_OK')).toHaveText('FALSE');
  await stepFromOverview(page);
  await gotoWatchEstop(page);
  await page.getByTestId('watch-input-ESTOP_OK').fill('true');
  await page.getByTestId('watch-write-ESTOP_OK').click();
  await expect(page.getByTestId('watch-value-ESTOP_OK')).toHaveText('TRUE');
  await stepFromOverview(page);

  // Force true → badge; step; unforce → badge mất.
  await gotoWatchEstop(page);
  await page.getByTestId('watch-input-ESTOP_OK').fill('true');
  await page.getByTestId('watch-force-ESTOP_OK').click();
  await expect(page.getByTestId('watch-forced-ESTOP_OK')).toBeVisible();
  await stepFromOverview(page);
  await gotoWatchEstop(page);
  await page.getByTestId('watch-unforce-ESTOP_OK').click();
  await expect(page.getByTestId('watch-forced-ESTOP_OK')).toHaveCount(0);
  await stepFromOverview(page);

  // START_CR01 (DI tự do, plant không lái): ghi true rồi false tạo
  // cặp điểm history 1→0 cho trigger cạnh xuống ở scope.
  await page.getByTestId('run-tab-watch').click();
  await page.getByTestId('watch-filter').fill('START_CR01');
  await expect(page.getByTestId('watch-row-START_CR01')).toBeVisible();
  await page.getByTestId('watch-input-START_CR01').fill('true');
  await page.getByTestId('watch-write-START_CR01').click();
  await expect(page.getByTestId('watch-value-START_CR01')).toHaveText('TRUE');
  await stepFromOverview(page);
  await page.getByTestId('run-tab-watch').click();
  await page.getByTestId('watch-filter').fill('START_CR01');
  await page.getByTestId('watch-input-START_CR01').fill('false');
  await page.getByTestId('watch-write-START_CR01').click();
  await expect(page.getByTestId('watch-value-START_CR01')).toHaveText('FALSE');
  await stepFromOverview(page);

  // Thêm biểu thức vào nhóm đầu + lưu bố cục + nạp lại trang.
  await page.getByTestId('run-tab-watch').click();
  await expect(page.getByTestId('run-watch-view')).toBeVisible();
  await page.getByTestId('watch-filter').fill('');
  const exprInput = page.locator('[data-testid^="watch-add-expr-"]').first();
  await exprInput.fill('ESTOP_OK and CR01_OVL_OK');
  await page.locator('[data-testid^="watch-add-expr-btn-"]').first().click();
  await expect(page.getByTestId('watch-row-expr').first()).toBeVisible();
  await page.getByTestId('layout-save').click();
  await expect(page.getByTestId('layout-dirty')).toHaveText('Đã lưu');
  await page.reload();
  await expect(page.getByTestId('run-watch-view')).toBeVisible();
  await expect(page.getByTestId('watch-row-expr').first()).toBeVisible();
  await page.screenshot({ path: join(shotDir, 'watch.png') });

  // Scope: 3 tín hiệu bool/analog, trigger cạnh lên ESTOP_OK, cursor.
  await page.getByTestId('run-tab-scope').click();
  await expect(page.getByTestId('run-scope-view')).toBeVisible();
  for (const tag of ['ESTOP_OK', 'CT01', 'TT01']) {
    await page.getByTestId('scope-add-signal').fill(tag);
    await page.getByTestId('scope-add-signal-btn').click();
    await expect(page.getByTestId(`scope-signal-${tag}`)).toBeVisible();
  }
  await expect(page.getByTestId('scope-signal-count')).toHaveText('3/16');
  await expect(page.getByTestId('scope-chart-wrap')).toBeVisible();
  await page.getByTestId('scope-refresh-history').click();
  await page.waitForTimeout(500);
  await page.getByTestId('scope-trigger-mode').selectOption('edge');
  await page.getByTestId('scope-trigger-tag').fill('START_CR01');
  await page.getByTestId('scope-trigger-edge').selectOption('falling');
  await page.getByTestId('scope-trigger-find').click();
  await expect(page.getByTestId('scope-trigger-at')).toBeVisible();
  await page.getByTestId('scope-cursor-a').fill('0');
  await page.getByTestId('scope-cursor-b').fill('1000');
  await expect(page.getByTestId('scope-delta-t')).toContainText('1000');
  await expect(page.getByTestId('scope-cursor-table')).toBeVisible();
  await page.screenshot({ path: join(shotDir, 'scope.png') });

  // Xuất CSV: BOM UTF-8 + header + cột tín hiệu.
  const csvDownload = page.waitForEvent('download');
  await page.getByTestId('scope-export-csv').click();
  const csv = await csvDownload;
  const csvPath = await csv.path();
  expect(csvPath).not.toBeNull();
  const csvBytes = await readFile(csvPath);
  expect([...csvBytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const csvText = csvBytes.toString('utf8');
  expect(csvText).toContain('t_ms,ESTOP_OK,CT01,TT01');

  // Xuất PNG: chữ ký PNG + kích thước > 0.
  const pngDownload = page.waitForEvent('download');
  await page.getByTestId('scope-export-png').click();
  const png = await pngDownload;
  const pngPath = await png.path();
  expect(pngPath).not.toBeNull();
  const pngBytes = await readFile(pngPath);
  expect(pngBytes.length).toBeGreaterThan(100);
  expect([...pngBytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);

  // Audit: layouts saved + ghi/force/unforce qua watch.
  const auditRes = await fetch(`${BASE}/api/v1/audit?limit=100`);
  expect(auditRes.ok).toBe(true);
  const auditText = await auditRes.text();
  expect(auditText).toContain('run.layouts.saved');
  expect(auditText).toContain('tag.write');
  expect(auditText).toContain('plc.force');
  expect(auditText).toContain('plc.unforce');

  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 160)}`)),
  ).toEqual([]);
});
