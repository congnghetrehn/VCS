// E2E toggle theme (OQ-064, T-OQ-019): bấm toggle → class dark trên <html>
// đảo + lưu localStorage vcs.theme; reload giữ lựa chọn đã lưu.
import { expect, test } from '@playwright/test';
import { gotoTags } from './helpers.js';

test('theme shell đảo dark class, lưu localStorage, reload giữ nguyên (P6.0.5)', async ({ page }) => {
  await gotoTags(page);
  const html = page.locator('html');
  const wasDark = (await html.getAttribute('class'))?.includes('dark') ?? false;

  await page.getByTestId('shell-theme-select').selectOption(wasDark ? 'light' : 'dark');
  await expect
    .poll(async () => (await html.getAttribute('class'))?.includes('dark') ?? false)
    .toBe(!wasDark);
  const saved = await page.evaluate(() => window.localStorage.getItem('vcs.theme'));
  expect(saved).toBe(wasDark ? 'light' : 'dark');

  await page.reload();
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');
  await expect
    .poll(async () => (await html.getAttribute('class'))?.includes('dark') ?? false)
    .toBe(!wasDark);
});
