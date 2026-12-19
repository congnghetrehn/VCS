// E2E khung M6 shell (P6.0.4): route Phụ lục A placeholder trung thực,
// menu registry, sim bar WS v2, dock, palette Ctrl+K, phím tắt ?, theme
// 3 giao diện, tablet drawer, kiosk, legacy /legacy/*, axe 0
// serious/critical, chuyển route ≤300ms median cached, token sai AUTH.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function gotoShell(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');
  await expect(page.getByTestId('shell-role')).toContainText('engineer (localhost)');
}

test('shell /: logo, menu registry, placeholder dự án P6.0.5, sim bar, status version', async ({
  page,
}) => {
  await gotoShell(page);
  await expect(page.getByTestId('shell-logo')).toHaveText('VCS');
  await expect(page.getByTestId('menu-data')).toBeVisible();
  await expect(page.getByTestId('menu-settings')).toBeVisible();
  await expect(page.getByTestId('shell-placeholder')).toBeVisible();
  await expect(page.getByTestId('placeholder-phase')).toContainText('P6.0.5');
  await expect(page.getByTestId('btn-run')).toBeVisible();
  await expect(page.getByTestId('status-version')).not.toContainText('—');
  await expect(page.getByTestId('shell-statusbar')).toContainText('engineer (localhost)');
});

test('deep-link + refresh placeholder route con, link legacy tương ứng', async ({ page }) => {
  await gotoShell(page, '/p/hello-tags/data/io');
  await expect(page.getByTestId('placeholder-phase')).toContainText('P6.1.2');
  await page.reload();
  await expect(page.getByTestId('shell-placeholder')).toBeVisible();
  await expect(page.getByTestId('placeholder-phase')).toContainText('P6.1.2');
  await page.getByRole('link', { name: /giao diện cũ/ }).click();
  await expect(page).toHaveURL(/\/legacy\/tags$/);
  await expect(page.getByTestId('tags-count')).toHaveText('12 / 12 tag');
});

test('menu điều hướng + dock Problems/Event/Jobs + palette Ctrl+K + phím tắt ?', async ({
  page,
}) => {
  await gotoShell(page);
  await page.getByTestId('menu-dashboard').click();
  await expect(page).toHaveURL(/\/p\/[^/]+\/dashboard$/);
  await expect(page.getByTestId('placeholder-phase')).toContainText('P6.0.5');

  await page.getByTestId('dock-tab-problems').click();
  await expect(page.getByTestId('dock-problems')).toBeVisible();
  await page.getByTestId('dock-tab-events').click();
  await expect(page.getByTestId('dock-panel')).toBeVisible();
  await page.getByTestId('dock-tab-jobs').click();
  await expect(page.getByTestId('dock-panel')).toBeVisible();

  await page.keyboard.press('Control+k');
  await expect(page.getByTestId('command-palette')).toBeVisible();
  await page.getByTestId('palette-input').fill('verify');
  await expect(page.getByTestId('palette-item').first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/verify\//);

  await page.keyboard.press('?');
  await expect(page.getByTestId('shortcut-help')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('shortcut-help')).toBeHidden();
});

test('theme HMI-calm + ngôn ngữ en', async ({ page }) => {
  await gotoShell(page);
  await page.getByTestId('shell-theme-select').selectOption('hmi-calm');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'hmi-calm');
  await page.getByTestId('shell-theme-select').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByTestId('lang-select').selectOption('en');
  await expect(page.getByTestId('menu-data')).toContainText('Data');
});

test('tablet: menu drawer, không dock, chạm ≥44px', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 1100 });
  await gotoShell(page);
  await expect(page.getByTestId('shell-dock')).toBeHidden();
  await page.getByTestId('shell-drawer-open').click();
  await expect(page.getByTestId('shell-drawer')).toBeVisible();
  const box = await page.getByTestId('menu-data').boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  await page.getByTestId('menu-data').click();
  await expect(page).toHaveURL(/\/data\/io$/);
});

test('kiosk: / giữ legacy Test/C&E; shell kiosk có fullscreen/exit', async ({ page }) => {
  await page.goto('/?kiosk=1');
  await expect(page.getByTestId('nav-test')).toBeVisible();
  await expect(page.getByTestId('nav-ce')).toBeVisible();
  await page.goto('/p/hello-tags/dashboard?kiosk=1');
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('kiosk-fullscreen')).toBeVisible();
  await expect(page.getByTestId('kiosk-exit')).toBeVisible();
});

test('legacy: nav đổi URL /legacy/*, data-testid giữ nguyên', async ({ page }) => {
  await page.goto('/legacy/tags');
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');
  await expect(page.getByTestId('tags-count')).toHaveText('12 / 12 tag');
  await page.getByTestId('nav-plc').click();
  await expect(page).toHaveURL(/\/legacy\/plc$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/legacy\/tags$/);
  await expect(page.getByTestId('tags-count')).toHaveText('12 / 12 tag');
});

test('token sai: lỗi AUTH rõ, không tự hạ vai; xóa token về engineer localhost', async ({
  page,
}) => {
  await gotoShell(page);
  await page.getByTestId('shell-role').click();
  await expect(page.getByTestId('token-dialog')).toBeVisible();
  await page.getByTestId('token-input').fill('token-sai');
  await page.getByTestId('token-submit').click();
  await expect(page.getByTestId('token-dialog')).toBeVisible();
  await expect(page.getByTestId('token-error')).toContainText('AUTH-E001');
  await page.getByTestId('token-clear').click();
  await expect(page.getByTestId('shell-role')).toContainText('engineer (localhost)');
});

test('axe: shell + placeholder 0 serious/critical', async ({ page }) => {
  await gotoShell(page, '/p/hello-tags/data/io');
  const results = await new AxeBuilder({ page }).analyze();
  const bad = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(bad.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

test('chuyển route cached median 5 lần ≤300ms', async ({ page }) => {
  await gotoShell(page);
  // Làm nóng cache route đích.
  await page.getByTestId('menu-data').click();
  await expect(page.getByTestId('placeholder-phase')).toContainText('P6.1.2');
  await page.getByTestId('menu-dashboard').click();
  await expect(page.getByTestId('placeholder-phase')).toContainText('P6.0.5');
  const samples: number[] = [];
  for (let i = 0; i < 5; i += 1) {
    const start = Date.now();
    await page.getByTestId(i % 2 === 0 ? 'menu-data' : 'menu-dashboard').click();
    await expect(page.getByTestId('placeholder-phase')).toContainText(
      i % 2 === 0 ? 'P6.1.2' : 'P6.0.5',
    );
    samples.push(Date.now() - start);
  }
  samples.sort((a, b) => a - b);
  const median = samples[2] as number;
  test.info().annotations.push({ type: 'route-switch-ms', description: `${samples.join(',')} median=${String(median)}` });
  expect(median).toBeLessThanOrEqual(300);
});
