// E2E P6.4.3: HMI workspace + symbol manager + operator log trên bản
// sao tạm motor-interlock: workspace thấy overview/start badge →
// runtime START momentary → operator log có press/release → import
// SVG đạt + SVG độc bị từ chối → axe 0 serious/critical → ảnh thật
// Help/acceptance. Không sửa examples gốc.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Cổng riêng 4203 (4202 run-alarms).
const PORT = 4203;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let server: ChildProcess | undefined;

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-hmi-workspace-'));
  const projectDir = join(root, 'motor-interlock');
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
    if (Date.now() > deadline) throw new Error('server e2e hmi-workspace không lên trong 90s');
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

test('HMI workspace/symbol/operator log P6.4.3', async ({ page }) => {
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.4.3');
  const helpDir = join(process.cwd(), 'apps', 'web', 'public', 'help');
  await mkdir(shotDir, { recursive: true });

  // Workspace: thẻ overview + badge màn bắt đầu + symbol dùng.
  await page.goto(`${BASE}/p/motor-interlock/hmi/screens`);
  await expect(page.getByTestId('hmi-workspace-view')).toBeVisible();
  await expect(page.getByTestId('hmi-screen-card-overview')).toBeVisible();
  await expect(page.getByTestId('hmi-start-badge-overview')).toBeVisible();
  await expect(page.getByTestId('hmi-screen-card-overview')).toContainText('motor');
  await expectAxeClean(page);
  await page.screenshot({ path: join(shotDir, 'hmi-workspace.png'), fullPage: true });
  await page.screenshot({ path: join(helpDir, 'hmi-workspace-light.png'), fullPage: true });

  // Runtime: giữ START (momentary) rồi nhả → operator log press+release.
  await page.goto(`${BASE}/p/motor-interlock/hmi/runtime/overview`);
  await expect(page.getByTestId('hmi-runtime-view')).toBeVisible();
  const start = page.getByTestId('hmi-button-btn-start');
  await expect(start).toBeVisible();
  await start.dispatchEvent('pointerdown');
  await page.waitForTimeout(400);
  await start.dispatchEvent('pointerup');
  await page.waitForTimeout(400);

  await page.goto(`${BASE}/p/motor-interlock/hmi/operator-log`);
  await expect(page.getByTestId('hmi-operator-log-view')).toBeVisible();
  await expect(page.getByTestId('hmi-op-table')).toContainText('START_PB', { timeout: 10_000 });
  await expect(page.getByTestId('hmi-op-table')).toContainText('tag.momentary.press');
  await expect(page.getByTestId('hmi-op-table')).toContainText('tag.momentary.release');
  await expect(page.getByTestId('hmi-op-table')).toContainText('overview');
  await expectAxeClean(page);
  await page.screenshot({ path: join(shotDir, 'operator-log.png'), fullPage: true });
  await page.screenshot({ path: join(helpDir, 'operator-log-light.png'), fullPage: true });

  // Symbol manager: import SVG đạt, SVG độc bị từ chối ồn ào.
  await page.goto(`${BASE}/p/motor-interlock/hmi/symbols`);
  await expect(page.getByTestId('hmi-symbols-view')).toBeVisible();
  await expect(page.getByTestId('hmi-symbol-card-motor')).toContainText('overview');
  await page.getByTestId('hmi-sym-import-id').fill('my_pump');
  await page.getByTestId('hmi-sym-import-title').fill('Bơm riêng');
  await page.getByTestId('hmi-sym-import-category').fill('pumps');
  await page.getByTestId('hmi-sym-import-svg').fill(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="20" fill="token:bg"/></svg>',
  );
  await page.getByTestId('hmi-sym-import').click();
  await expect(page.getByTestId('hmi-symbol-card-my_pump')).toBeVisible({ timeout: 10_000 });

  await page.getByTestId('hmi-sym-import-id').fill('evil_pump');
  // Form import xóa sau lần import thành công (P6.7.6 dirty guard):
  // điền lại title/category để lỗi còn lại đúng là SVG độc HMI-E005.
  await page.getByTestId('hmi-sym-import-title').fill('Bơm độc');
  await page.getByTestId('hmi-sym-import-category').fill('pumps');
  await page.getByTestId('hmi-sym-import-svg').fill('<g><script>alert(1)</script></g>');
  await page.getByTestId('hmi-sym-import').click();
  await expect(page.getByTestId('alert-error')).toContainText('HMI-E005', { timeout: 10_000 });
  await expect(page.getByTestId('hmi-symbol-card-evil_pump')).toHaveCount(0);
  await expectAxeClean(page);
  await page.screenshot({ path: join(shotDir, 'symbol-manager.png'), fullPage: true });
  await page.screenshot({ path: join(helpDir, 'hmi-symbols-light.png'), fullPage: true });
});
