// e2e nút tải template IO list (§35): nút hiện ở bước 1 wizard,
// click tải thật file .xlsx qua GET /api/v1/import/template.
// Dùng webServer chung của playwright.config (port 4170, `pnpm vcs serve`
// examples/hello-tags — chạy từ source qua tsx, route mới có hiệu lực).

import { expect, test } from '@playwright/test';

test('nút tải template ở bước 1 wizard tải được file .xlsx', async ({ page }) => {
  await page.goto('/legacy/tags');
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');
  await page.getByTestId('nav-import').click();
  const link = page.getByTestId('import-download-template');
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', '/api/v1/import/template');
  await expect(link).toHaveText('Tải template IO list (.xlsx)');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    link.click(),
  ]);
  expect(download.suggestedFilename()).toBe('io-list-template.xlsx');
  const res = await page.request.get('/api/v1/import/template');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  expect(res.headers()['content-disposition']).toContain(
    'attachment; filename="io-list-template.xlsx"',
  );
});
