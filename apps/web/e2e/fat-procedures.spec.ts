// E2E P6.3.7: F1 builder tạo procedure → sessions tạo phiên
// snapshot draft → F4 punch tạo + chuyển trạng thái → axe 0
// serious/critical. Bản sao crusher tmp, không sửa examples gốc.
// Mẫu FAT công ty thật chưa có (X-009) — procedure tổng hợp.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4194 (4193 baselines).
const PORT = 4194;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const servers: ChildProcess[] = [];

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-fat-'));
  const projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, {
    recursive: true,
    filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
  });
  await rm(join(projectDir, '.vcs'), { recursive: true, force: true });
  const server = spawn(
    join(process.cwd(), 'node_modules', '.bin', 'tsx'),
    ['apps/cli/src/index.ts', 'serve', projectDir, '--port', String(PORT), '--no-comms'],
    { cwd: process.cwd(), stdio: 'pipe', detached: true },
  );
  servers.push(server);
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const res = await fetch(`${BASE}/api/v1/env/health`);
      if (res.ok) break;
    } catch {
      // Server chưa lên.
    }
    if (Date.now() > deadline) throw new Error('server e2e fat không lên trong 90s');
    await new Promise((r) => setTimeout(r, 500));
  }
});

test.afterAll(async () => {
  for (const server of servers) {
    if (server.pid !== undefined) {
      try {
        process.kill(-server.pid, 'SIGTERM');
      } catch {
        server.kill('SIGTERM');
      }
    }
  }
  await new Promise((r) => setTimeout(r, 500));
  for (const server of servers) {
    if (server.pid !== undefined) {
      try {
        process.kill(-server.pid, 'SIGKILL');
      } catch {
        // Nhóm tiến trình đã chết.
      }
    }
  }
});

test('F1 builder → phiên snapshot → F4 punch P6.3.7', async ({ page }) => {
  test.setTimeout(240_000);
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.3.7');
  await mkdir(shotDir, { recursive: true });

  // F1: trống → builder tạo procedure manual 1 bước → validate → lưu.
  await page.goto(`${BASE}/p/crusher-sequence/fat/procedures`);
  await expect(page.getByTestId('fat-procedures-empty')).toBeVisible();
  await page.getByTestId('fat-proc-id').fill('fat-crush');
  await page.getByTestId('fat-proc-title').fill('FAT nghiền tổng hợp');
  await page.getByTestId('fat-section-title-0').fill('An toàn');
  await page.getByTestId('fat-step-title-0-0').fill('Kiểm tra E-stop');
  await page.getByTestId('fat-validate').click();
  await expect(page.getByTestId('fat-notice')).toBeVisible();
  await page.getByTestId('fat-save').click();
  await expect(page.getByTestId('fat-procedure-fat-crush')).toBeVisible();
  await page.screenshot({ path: join(shotDir, '01-procedures-builder.png'), fullPage: true });

  // Sessions: tạo phiên snapshot từ procedure → draft.
  await page.goto(`${BASE}/p/crusher-sequence/fat/sessions`);
  await expect(page.getByTestId('fat-sessions-empty')).toBeVisible();
  await page.getByTestId('fat-session-procedure').selectOption('fat-crush');
  await page.getByTestId('fat-session-create').click();
  await expect(page.getByTestId('fat-session-detail')).toContainText('draft');
  await expect(page.getByTestId('fat-session-detail')).toContainText('Kiểm tra E-stop');
  await page.screenshot({ path: join(shotDir, '02-session-snapshot.png'), fullPage: true });

  // F4 punch: tạo → mở chi tiết → chuyển in-progress.
  await page.goto(`${BASE}/p/crusher-sequence/fat/punch`);
  await expect(page.getByTestId('fat-punch-empty')).toBeVisible();
  await page.getByTestId('fat-punch-title').fill('Nhãn AF01 mờ');
  await page.getByTestId('fat-punch-create').click();
  await expect(page.getByTestId('fat-punch-notice')).toBeVisible();
  const punchButton = page.getByRole('button', { name: /Nhãn AF01 mờ/ });
  await expect(punchButton).toBeVisible();
  await punchButton.click();
  await page.getByTestId('fat-punch-to-in-progress').click();
  await expect(page.getByTestId('fat-punch-notice')).toContainText('in-progress');
  await page.screenshot({ path: join(shotDir, '03-punch.png'), fullPage: true });

  // Dashboard thẻ FAT/punch.
  await page.goto(`${BASE}/p/crusher-sequence/dashboard`);
  await expect(page.getByTestId('dashboard-fat')).toBeVisible();

  // Axe F4.
  await page.goto(`${BASE}/p/crusher-sequence/fat/punch`);
  const axe = await new AxeBuilder({ page })
    .exclude('[data-testid="shell-inspector"]')
    .analyze();
  const serious = axe.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(serious).toEqual([]);
});
