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

test('shell /: logo, menu registry, danh sách dự án thật P6.0.5, sim bar, status version', async ({
  page,
}) => {
  await gotoShell(page);
  // Mark "V" trang trí aria-hidden; tên truy cập của logo là "VCS".
  await expect(page.getByTestId('shell-logo')).toHaveAccessibleName('VCS');
  await expect(page.getByTestId('menu-data')).toBeVisible();
  await expect(page.getByTestId('menu-settings')).toBeVisible();
  // P6.7.1 Q1: menu 6 nhóm workflow đúng thứ tự; libraries ở Thiết kế
  // & dữ liệu, twin ở Điều khiển & mô phỏng (chốt A bổ sung 24/12).
  const groupIds = ['overview', 'design', 'control', 'verify', 'training', 'system'];
  for (const g of groupIds) {
    await expect(page.getByTestId(`menu-group-title-${g}`)).toBeVisible();
  }
  await expect(page.getByTestId('menu-group-design').getByTestId('menu-libraries')).toBeVisible();
  await expect(page.getByTestId('menu-group-control').getByTestId('menu-twin')).toBeVisible();
  await expect(page.getByTestId('menu-group-verify').getByTestId('menu-audit')).toBeVisible();
  // Route lồng sáng đúng một mục menu (aria-current).
  await page.goto('/p/hello-tags/fat/sessions');
  await expect(page.getByTestId('menu-fat')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('[data-testid^="menu-"][aria-current="page"]')).toHaveCount(1);
  await page.goto('/');
  await expect(page.getByTestId('projects-view')).toBeVisible();
  await expect(page.getByTestId('project-card-hello-tags')).toBeVisible();
  await expect(page.getByTestId('btn-run')).toBeVisible();
  await expect(page.getByTestId('status-version')).not.toContainText('—');
  await expect(page.getByTestId('shell-statusbar')).toContainText('engineer (localhost)');
});

test('deep-link + refresh route legacy trong khung, /legacy/* redirect route mới', async ({ page }) => {
  await gotoShell(page, '/p/hello-tags/data/io');
  await expect(page.getByTestId('tags-count')).toHaveText('12 / 12 tag');
  await page.reload();
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('tags-count')).toHaveText('12 / 12 tag');
  await page.goto('/legacy/tags');
  await expect(page).toHaveURL(/\/p\/hello-tags\/data\/io$/);
  await expect(page.getByTestId('tags-count')).toHaveText('12 / 12 tag');
});

test('menu điều hướng + dock Problems/Event/Jobs + palette Ctrl+K + phím tắt ?', async ({
  page,
}) => {
  await gotoShell(page);
  await page.getByTestId('menu-dashboard').click();
  await expect(page).toHaveURL(/\/p\/[^/]+\/dashboard$/);
  await expect(page.getByTestId('dashboard-view')).toBeVisible();
  await expect(page.getByTestId('dashboard-stage-baseline-fat')).toContainText('M6.3');

  await page.getByTestId('dock-tab-problems').click();
  await expect(page.getByTestId('dock-problems')).toBeVisible();
  await page.getByTestId('dock-tab-events').click();
  await expect(page.getByTestId('dock-panel')).toBeVisible();
  // P6.7.1 bổ sung 21:55: comms.status nhịp tim 1s không vào Event
  // log — chờ hơn 2 nhịp, không dòng comms/comms.status summary trống.
  await page.waitForTimeout(2600);
  await expect(page.getByTestId('dock-panel')).not.toContainText('comms/comms.status');
  await page.getByTestId('dock-tab-jobs').click();
  await expect(page.getByTestId('dock-panel')).toBeVisible();

  await page.keyboard.press('Control+k');
  await expect(page.getByTestId('command-palette')).toBeVisible();
  await page.getByTestId('palette-input').fill('verify');
  await expect(page.getByTestId('palette-item').first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/verify\//);

  await page.keyboard.press('?');
  await expect(page.getByTestId('help-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('help-panel')).toBeHidden();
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

test('legacy trong khung: nav đổi URL route mới, data-testid giữ nguyên', async ({ page }) => {
  await page.goto('/legacy/tags');
  await expect(page).toHaveURL(/\/p\/hello-tags\/data\/io$/);
  await expect(page.getByTestId('connection-badge').first()).toHaveText('Đã kết nối');
  await expect(page.getByTestId('tags-count')).toHaveText('12 / 12 tag');
  await page.getByTestId('nav-plc').click();
  await expect(page).toHaveURL(/\/p\/hello-tags\/controller\/code$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/p\/hello-tags\/data\/io$/);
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

test('axe: shell + màn mới 0 serious/critical', async ({ page }) => {
  await gotoShell(page, '/');
  await expect(page.getByTestId('projects-view')).toBeVisible();
  const home = await new AxeBuilder({ page }).analyze();
  expect(
    home.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help}`),
  ).toEqual([]);
  await gotoShell(page, '/p/hello-tags/dashboard');
  await expect(page.getByTestId('dashboard-view')).toBeVisible();
  const dash = await new AxeBuilder({ page }).analyze();
  expect(
    dash.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help}`),
  ).toEqual([]);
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
  await expect(page.getByTestId('tags-count')).toHaveText('12 / 12 tag');
  await page.getByTestId('menu-dashboard').click();
  await expect(page.getByTestId('dashboard-view')).toBeVisible();
  const samples: number[] = [];
  for (let i = 0; i < 5; i += 1) {
    const start = Date.now();
    await page.getByTestId(i % 2 === 0 ? 'menu-data' : 'menu-dashboard').click();
    await expect(
      page.getByTestId(i % 2 === 0 ? 'tags-count' : 'dashboard-view'),
    ).toBeVisible();
    samples.push(Date.now() - start);
  }
  samples.sort((a, b) => a - b);
  const median = samples[2] as number;
  test.info().annotations.push({ type: 'route-switch-ms', description: `${samples.join(',')} median=${String(median)}` });
  expect(median).toBeLessThanOrEqual(300);
});
