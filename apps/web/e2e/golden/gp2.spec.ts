// GP2 — Hồi quy sau đổi logic (P6.7.2, docs/specs/M6-webapp-spec.md/§15.2):
// gate xanh → baseline B-GP2-1 → sửa logic OB1 trên bản sao (AF01_RUN_CMD
// ép TRUE, AF01 tự chạy) → gate đỏ đúng SMOKE-1 → compare run newFail →
// sửa logic lại → gate xanh → baseline B-GP2-2 → compare baseline hiện
// test bị ảnh hưởng. Sửa SCL trên đĩa bản sao là thao tác kỹ sư sửa file
// logic (editor Monaco có e2e riêng e6); các bước gate/compare/baseline
// qua UI thật. Ảnh docs/acceptance/M6/P6.7.2/gp2-*.png.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { axeClean, seedSmokeGate, shot, startGoldenServer, type GoldenServer } from './helpers.js';

const PORT = 4212;
let srv: GoldenServer;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  srv = await startGoldenServer({
    port: PORT,
    example: 'crusher-sequence',
    mutate: seedSmokeGate,
  });
});

test.afterAll(async () => {
  await srv.stop();
});

test('GP2: gate xanh → baseline → đổi logic gate đỏ → compare run → sửa → baseline mới → compare baseline', async ({
  page,
}) => {
  test.setTimeout(420_000);
  const P = `${srv.base}/p/crusher-sequence`;
  await page.setViewportSize({ width: 1280, height: 800 });

  // Gate xanh lần đầu.
  await page.goto(`${P}/verify/dashboard`);
  await expect(page.getByTestId('verify-dashboard-view')).toBeVisible();
  await page.getByTestId('verify-dashboard-run-gate').click();
  await expect(page.getByTestId('verify-dashboard-gate')).toContainText('pass', {
    timeout: 180_000,
  });

  // Baseline trước khi đổi logic.
  await page.goto(`${P}/verify/baselines`);
  await page.getByTestId('baseline-label').fill('B-GP2-1');
  await page.getByTestId('baseline-create').click();
  await expect(page.getByTestId('baseline-row-B-GP2-1')).toContainText('pass', {
    timeout: 60_000,
  });

  // Đổi logic: AF01_RUN_CMD ép TRUE (lỗi hồi quy có chủ đích).
  const ob1Path = join(srv.projectDir, 'plc', 'OB1.scl');
  const ob1 = await readFile(ob1Path, 'utf8');
  const broken = ob1.replace('"AF01_RUN_CMD" := "DB_AF01".qRun;', '"AF01_RUN_CMD" := TRUE;');
  expect(broken).not.toBe(ob1);
  await writeFile(ob1Path, broken, 'utf8');

  // Gate đỏ, nêu đúng SMOKE-1; banner baseline dirty.
  await page.goto(`${P}/verify/dashboard`);
  await expect(page.getByTestId('baseline-banner-dirty')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('verify-dashboard-run-gate').click();
  await expect(page.getByTestId('verify-dashboard-gate')).toContainText('fail', {
    timeout: 180_000,
  });
  await expect(page.getByTestId('verify-dashboard-gate')).toContainText('SMOKE-1');
  await shot(page, 'gp2-01-gate-red.png');

  // Compare hai run gần nhất: newFail 1.
  await page.goto(`${P}/verify/runs`);
  await expect(page.getByTestId('verify-runs-table')).toContainText('smoke');
  const boxes = page.getByTestId('verify-runs-table').locator('input[type="checkbox"]');
  await expect(boxes.first()).toBeVisible();
  const count = await boxes.count();
  expect(count).toBeGreaterThanOrEqual(2);
  // Bảng run mới nhất trước: chọn run cũ (pass) trước, run mới (fail)
  // sau để compare a=cũ → b=mới cho newFail (tiền lệ verify-runs-gate).
  await boxes.nth(1).check();
  await boxes.nth(0).check();
  await page.getByTestId('verify-runs-compare').click();
  await expect(page.getByTestId('verify-compare-counts')).toContainText('newFail: 1', {
    timeout: 60_000,
  });
  await shot(page, 'gp2-02-compare-run.png');

  // Sửa logic lại (khôi phục interlock + ghi chú sửa) → gate xanh.
  await writeFile(
    ob1Path,
    ob1.replace(
      '"AF01_RUN_CMD" := "DB_AF01".qRun;',
      '"AF01_RUN_CMD" := "DB_AF01".qRun; // GP2: khoi phuc interlock AF01',
    ),
    'utf8',
  );
  await page.goto(`${P}/verify/dashboard`);
  await page.getByTestId('verify-dashboard-run-gate').click();
  await expect(page.getByTestId('verify-dashboard-gate')).toContainText('pass', {
    timeout: 180_000,
  });

  // Baseline mới + compare baseline: diff OB1.scl giữa hai baseline
  // phải hiện trong panel (logic đã sửa khác bản gốc ở ghi chú sửa).
  await page.goto(`${P}/verify/baselines`);
  await page.getByTestId('baseline-label').fill('B-GP2-2');
  await page.getByTestId('baseline-create').click();
  await expect(page.getByTestId('baseline-row-B-GP2-2')).toBeVisible({ timeout: 60_000 });
  await page
    .getByTestId('baseline-row-B-GP2-1')
    .locator('input[type="checkbox"]')
    .check();
  await page
    .getByTestId('baseline-row-B-GP2-2')
    .locator('input[type="checkbox"]')
    .check();
  await page.getByTestId('baseline-compare').click();
  await expect(page.getByTestId('baseline-compare-panel')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('baseline-compare-panel')).toContainText(/OB1|SMOKE-1/);
  await shot(page, 'gp2-03-compare-baseline.png');
  await axeClean(page, 'GP2 baselines compare');
});
