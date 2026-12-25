// GP7 — Mô hình quá trình (P6.7.2, docs/specs/M6-webapp-spec.md/§15.2):
// historian CSV nạp qua UI → mapping/RMSE so sánh + biểu đồ →
// step-test (bước setpoint feed 21→10) → chart/samples. Phần định
// nghĩa còn lại — hiệu chỉnh (calibration P6.5.4) + tuning workbench
// (P6.5.5) + áp dụng thông số — CHƯA có màn thật (route placeholder
// trung thực): spec assert placeholder hiện đúng phase để bằng chứng
// không tuyên bố GP7 trọn; GP7 ghi FAIL một phần + OQ ở STATE §95 /
// G6.7.md, không hạ định nghĩa. Fixture: plant/process.yaml mẫu
// (tiền lệ process P6.5.3). Ảnh gp7-*.png.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { axeClean, shot, startGoldenServer, type GoldenServer } from './helpers.js';

const PORT = 4217;
let srv: GoldenServer;

const PROCESS_YAML = [
  'kind: processGraph',
  'version: 1',
  'title: { vi: "Áp suất âm mẫu", en: "Sample underpressure" }',
  'stepMs: 100',
  'seed: 7',
  'inputs:',
  '  - { name: feed, unit: mbar, default: 21 }',
  '  - { name: runFb, unit: "-", default: 0 }',
  'blocks:',
  '  - { id: g1, type: Gain, in: "input:feed", params: { k: 2 }, unit: mbar }',
  '  - { id: lag1, type: FirstOrderLag, in: g1.out, params: { tau: "1s" } }',
  '  - { id: noise1, type: SeededNoise, params: { std: 0.1 }, unit: mbar }',
  'outputs:',
  '  - { name: pressure, from: lag1.out, unit: mbar }',
  'links:',
  '  - { to: "M01.runFb", from: pressure, scale: 1, offset: 0 }',
  'shadow:',
  '  enabled: true',
  '  stepMs: 100',
  '  inputs:',
  '    - name: runFb',
  '      source: { kind: tag, tag: RUN_FB }',
  '      unit: "-"',
  '  alarms:',
  '    - { id: pressure_high, target: pressure, op: gt, threshold: 10, hysteresis: 1, severity: warning, message: "pressure shadow cao" }',
  '  trend: { probe: [pressure, g1], maxPoints: 600 }',
  'layout:',
  '  blocks: { g1: { x: 40, y: 40 }, lag1: { x: 280, y: 40 }, noise1: { x: 40, y: 190 } }',
  '',
].join('\n');

test.beforeAll(async () => {
  test.setTimeout(180_000);
  srv = await startGoldenServer({
    port: PORT,
    example: 'motor-interlock',
    mutate: async (projectDir) => {
      await mkdir(join(projectDir, 'plant'), { recursive: true });
      await writeFile(join(projectDir, 'plant', 'process.yaml'), PROCESS_YAML, 'utf8');
    },
  });
});

test.afterAll(async () => {
  await srv.stop();
});

test('GP7 một phần: historian CSV → so sánh RMSE → step-test; calibration/tuning còn placeholder P6.5.4/P6.5.5', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const P = `${srv.base}/p/motor-interlock`;
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto(`${P}/model/process`);
  await expect(page.getByTestId('process-view')).toBeVisible();
  await expect(page.getByTestId('process-historian')).toBeVisible();
  await expect(page.getByTestId('process-not-approved')).toContainText('modelApproved');

  // Historian CSV (tổng hợp, không phải X-010 thật) → so sánh.
  await page.getByTestId('process-historian').scrollIntoViewIfNeeded();
  await page.getByTestId('process-historian-csv').fill(
    [
      'time,feed,runFb,pressure',
      '0,21,0,0',
      '0.5,21,0,16.5',
      '1,21,0,26.6',
      '1.5,21,0,32.6',
      '2,21,0,36.3',
    ].join('\n'),
  );
  await expect(page.getByTestId('process-historian-time-column')).toHaveValue('time');
  await expect(page.getByTestId('process-historian-input-column-feed')).toHaveValue('feed');
  await expect(page.getByTestId('process-historian-probe-target-0')).toHaveValue('pressure');
  await page.getByTestId('process-historian-compare').click();
  await expect(page.getByTestId('process-historian-result')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('process-historian-metric-pressure')).toContainText('pressure');
  await expect(page.getByTestId('process-historian-chart-pressure')).toBeVisible();
  await shot(page, 'gp7-01-historian-compare.png');

  // Step-test: bước feed 21→10 tại 500ms, mẫu pressure tiến về 42→20.
  await page.getByTestId('process-duration').fill('1');
  await page.getByTestId('process-inputs').fill('feed=21\nrunFb=0');
  await page.getByTestId('process-step-at').fill('500');
  await page.getByTestId('process-step-values').fill('feed=10');
  await page.getByTestId('process-run').click();
  await expect(page.getByTestId('process-result')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('process-chart-pressure')).toBeVisible();
  await expect(page.getByTestId('process-samples')).toContainText('42');
  await page.getByTestId('process-result').scrollIntoViewIfNeeded();
  await shot(page, 'gp7-02-step-test.png');
  await axeClean(page, 'GP7 process historian/step-test');

  // Giới hạn thật: calibration/tuning chưa có màn — placeholder
  // trung thực nêu đúng phase, không dữ liệu giả. GP7 chưa trọn.
  await page.goto(`${P}/model/calibration`);
  await expect(page.getByTestId('shell-placeholder')).toBeVisible();
  await expect(page.getByTestId('placeholder-phase')).toContainText('P6.5.4');
  await page.goto(`${P}/model/tuning`);
  await expect(page.getByTestId('shell-placeholder')).toBeVisible();
  await expect(page.getByTestId('placeholder-phase')).toContainText('P6.5.5');
  await shot(page, 'gp7-03-tuning-placeholder.png');
});
