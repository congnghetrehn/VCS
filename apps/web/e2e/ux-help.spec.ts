// E2E P6.7.0: nền UX/UI + Help 3 lớp (contextual/workflow/overview,
// bổ sung anh Tiến 16:40 22/12) — panel theo màn bằng nút + phím ?,
// Esc đóng trả tiêu điểm, tìm kiếm không dấu/mã chẩn đoán ra cả 3 lớp,
// ảnh Help hiển thị + alt, axe 0 serious/critical shell/Help/màn chính,
// screenshot acceptance desktop/tablet light/dark/HMI-calm.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Cổng riêng 4200 (4199 mutation, 4198 equivalence, 4197 loopcheck).
const PORT = 4200;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const SHOTS = join(process.cwd(), 'docs/acceptance/M6/P6.7.0');
const servers: ChildProcess[] = [];

test.beforeAll(async () => {
  test.setTimeout(300_000);
  await mkdir(SHOTS, { recursive: true });
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-ux-help-'));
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
    if (Date.now() > deadline) throw new Error('server e2e ux-help không lên trong 90s');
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
});

async function expectAxeClean(page: Page): Promise<void> {
  const axe = await new AxeBuilder({ page }).analyze();
  const bad = axe.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(bad.map((v) => `${v.id}: ${String(v.nodes.length)}`)).toEqual([]);
}

test('Help 3 lớp: panel contextual bằng nút + phím ?, Esc trả tiêu điểm, tìm kiếm, ảnh+alt, axe', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${BASE}/p/crusher-sequence/run/overview`);
  await expect(page.getByTestId('shell-help-open')).toBeVisible();

  // Lớp 1 contextual: nút Trợ giúp mở panel đúng chủ đề màn hiện tại.
  await page.getByTestId('shell-help-open').click();
  await expect(page.getByTestId('help-panel')).toBeVisible();
  await expect(page.getByTestId('help-topic-run-overview')).toBeVisible();
  await expect(page.getByTestId('help-panel-search')).toBeFocused();
  await page.screenshot({ path: join(SHOTS, 'help-panel-desktop-light.png') });

  // Tìm trong panel theo mã chẩn đoán.
  await page.getByTestId('help-panel-search').fill('FAT-E001');
  await expect(page.getByTestId('help-result-fat-procedures')).toBeVisible();
  await page.getByTestId('help-result-fat-procedures').click();
  await expect(page.getByTestId('help-topic-fat-procedures')).toBeVisible();

  // Esc đóng, tiêu điểm trả về nút mở.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('help-panel')).toBeHidden();
  await expect(page.getByTestId('shell-help-open')).toBeFocused();

  // Phím ? mở lại panel (OQ-691): bỏ focus về body trước, ô tìm phải
  // rỗng (không bị chèn dấu ?), chủ đề màn hiện tại hiện; Esc trả
  // tiêu điểm về nút Trợ giúp chứ không về body.
  await page.evaluate(() => {
    const el = document.activeElement;
    if (el instanceof HTMLElement) el.blur();
  });
  await page.keyboard.press('?');
  await expect(page.getByTestId('help-panel')).toBeVisible();
  await expect(page.getByTestId('help-panel-search')).toBeFocused();
  await expect(page.getByTestId('help-panel-search')).toHaveValue('');
  await expect(page.getByTestId('help-topic-run-overview')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('help-panel')).toBeHidden();
  await expect(page.getByTestId('shell-help-open')).toBeFocused();

  // Mở lại bằng ? rồi đi trang Help đầy đủ.
  await page.keyboard.press('?');
  await expect(page.getByTestId('help-panel')).toBeVisible();
  await expect(page.getByTestId('help-panel-search')).toHaveValue('');
  await page.getByTestId('help-open-full').click();
  await expect(page).toHaveURL(/\/help\?topic=/);
  await expect(page.getByTestId('help-page')).toBeVisible();

  // Lớp 3 overview + ảnh thật + alt không rỗng.
  await page.goto(`${BASE}/help?topic=overview`);
  await expect(page.getByTestId('help-topic-overview')).toBeVisible();
  const shot = page.getByTestId('help-shot-help-overview-light').locator('img');
  await expect(shot).toBeVisible();
  expect((await shot.getAttribute('alt'))?.trim().length ?? 0).toBeGreaterThan(0);
  expect(await shot.getAttribute('src')).toContain('/help/');
  await page.screenshot({ path: join(SHOTS, 'help-overview-desktop-light.png') });

  // Tìm không dấu ra cả overview/workflow/contextual.
  await page.getByTestId('help-search').fill('tong quan');
  await expect(page.getByTestId('help-topic-link-overview')).toBeVisible();
  await page.getByTestId('help-search').fill('mutation');
  await expect(page.getByTestId('help-topic-link-verify-mutation')).toBeVisible();
  await page.getByTestId('help-search').fill('phim tat');
  await expect(page.getByTestId('help-topic-link-shortcuts')).toBeVisible();
  await page.getByTestId('help-search').fill('');

  // Lọc lớp workflow rồi mở chủ đề workflow.
  await page.getByTestId('help-layer-workflow').click();
  await page.getByTestId('help-topic-link-fat-sessions').click();
  await expect(page.getByTestId('help-topic-fat-sessions')).toBeVisible();
  await expectAxeClean(page);

  // Mở Help theo mã chẩn đoán từ URL (liên kết từ thông báo lỗi).
  await page.goto(`${BASE}/help?code=LOOP-E001`);
  await expect(page.getByTestId('help-topic-fat-loopcheck')).toBeVisible();
});

test('axe màn chính + screenshot light/dark/HMI-calm/tablet', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${BASE}/p/crusher-sequence/dashboard`);
  await expect(page.getByTestId('dashboard-view')).toBeVisible();
  await expectAxeClean(page);
  await page.screenshot({ path: join(SHOTS, 'dashboard-desktop-light.png') });

  await page.evaluate(() => { localStorage.setItem('vcs.theme', 'dark'); });
  await page.goto(`${BASE}/p/crusher-sequence/dashboard`);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expectAxeClean(page);
  await page.screenshot({ path: join(SHOTS, 'dashboard-desktop-dark.png') });

  await page.evaluate(() => { localStorage.setItem('vcs.theme', 'hmi-calm'); });
  await page.goto(`${BASE}/p/crusher-sequence/run/overview`);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'hmi-calm');
  await expectAxeClean(page);
  await page.screenshot({ path: join(SHOTS, 'run-overview-desktop-hmi-calm.png') });

  await page.evaluate(() => { localStorage.setItem('vcs.theme', 'light'); });
  await page.setViewportSize({ width: 800, height: 1100 });
  await page.goto(`${BASE}/help?topic=overview-fat`);
  await expect(page.getByTestId('help-topic-overview-fat')).toBeVisible();
  await expectAxeClean(page);
  await page.screenshot({ path: join(SHOTS, 'help-overview-tablet-light.png') });
});
