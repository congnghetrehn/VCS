// E2E P5.9a (M5 §11.2): thẻ PLCSIM/S7 ở Communications + trang TIA Import.
// Chạy trên server chung của suite (examples/hello-tags — không có adapter
// ngoài) nên thẻ phải hiện trạng thái "chưa nối agent" tường minh, không
// số giả. TIA Import dry-run trên fixture export tổng hợp (tags-basic.xml)
// — KHÔNG bấm Commit (sẽ ghi vào examples/hello-tags).
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

test('E2E P5.9a comms: thẻ PLCSIM + S7 hiện trạng thái chưa nối agent', async ({ page }) => {
  await page.goto('/legacy/tags');
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');

  await page.getByTestId('nav-comms').click();
  await expect(page.getByTestId('comms-plcsim-card-plcsim')).toBeVisible();
  await expect(page.getByTestId('comms-plcsim-card-plcsim')).toContainText('PLCSIM Advanced');
  await expect(page.getByTestId('comms-plcsim-agent-plcsim')).toContainText('chưa nối agent');
  await expect(page.getByTestId('comms-s7-card-s7')).toBeVisible();
  await expect(page.getByTestId('comms-s7-agent-s7')).toContainText('chưa nối agent');
});

test('E2E P5.9a TIA Import: dry-run hiện Compatibility Report + diff tag', async ({ page }) => {
  await page.goto('/legacy/tags');
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');

  await page.getByTestId('nav-tia').click();
  await expect(page.getByTestId('tia-no-report')).toBeVisible();
  const exportDir = join(process.cwd(), 'apps', 'web', 'e2e', 'fixtures', 'tia-export');
  await page.getByTestId('tia-dir').fill(exportDir);
  await page.getByTestId('tia-mode').selectOption('symbols');
  await page.getByTestId('tia-dry-run').click();

  await expect(page.getByTestId('tia-report')).toBeVisible();
  await expect(page.getByTestId('tia-report-summary')).toContainText('1 file');
  await expect(page.getByTestId('tia-report')).toContainText('Compatibility Report');
  await expect(page.getByTestId('tia-block-Tags_Fixture')).toBeVisible();
  await expect(page.getByTestId('tia-diff-summary')).toContainText('+2');
  await expect(page.getByTestId('tia-error')).toHaveCount(0);
});
