// Kiểm toán perf chuyển route (P6.7.2, docs/plans/P6.7.2-gp-audit.md
// mục 5, docs/specs/M6-webapp-spec.md/§16: ≤300ms đã cache). Đo tay
// như perf-*.spec.ts khác: VCS_RUN_PERF=1 npx playwright test
// perf-audit — không vào CI thường (playwright.config testIgnore).
// Cách đo kiểm soát tải: server crusher riêng, làm nóng cache hai
// route, 15 mẫu bấm menu dashboard↔data (cùng cặp shell.spec dùng
// cho ngưỡng 300ms), ghi từng mẫu + median + p95 + max ra console/
// annotation; assert median ≤300 — đỏ thì so base cùng cách đo,
// không hạ ngưỡng.
import { expect, test } from '@playwright/test';
import { startGoldenServer, type GoldenServer } from './golden/helpers.js';

const PORT = 4222;
let srv: GoldenServer;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  srv = await startGoldenServer({ port: PORT, example: 'crusher-sequence' });
});

test.afterAll(async () => {
  await srv.stop();
});

test('perf audit: chuyển route cached dashboard↔data median 15 mẫu ≤300ms', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${srv.base}/p/crusher-sequence/dashboard`);
  await expect(page.getByTestId('dashboard-view')).toBeVisible({ timeout: 60_000 });

  // Làm nóng cache cả hai route đích (2 vòng không tính mẫu).
  for (let i = 0; i < 2; i += 1) {
    await page.getByTestId('menu-data').click();
    await expect(page.getByTestId('tags-count')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('menu-dashboard').click();
    await expect(page.getByTestId('dashboard-view')).toBeVisible({ timeout: 30_000 });
  }

  const samples: number[] = [];
  for (let i = 0; i < 15; i += 1) {
    const toData = i % 2 === 0;
    const start = Date.now();
    await page.getByTestId(toData ? 'menu-data' : 'menu-dashboard').click();
    await expect(page.getByTestId(toData ? 'tags-count' : 'dashboard-view')).toBeVisible({
      timeout: 30_000,
    });
    samples.push(Date.now() - start);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] as number;
  const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)] as number;
  const report = { samples, median, p95, max: sorted[sorted.length - 1] };
  console.log(`PERF-ROUTE-AUDIT ${JSON.stringify(report)}`);
  test.info().annotations.push({
    type: 'perf-route-audit',
    description: JSON.stringify(report),
  });
  expect(median, `median chuyển route cached ${String(median)}ms > 300ms`).toBeLessThanOrEqual(300);
});
