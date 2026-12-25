// GP5 — HMI vận hành (P6.7.2, docs/specs/M6-webapp-spec.md/§15.2):
// workspace màn hình → designer → runtime overview → trend pen RUN_FB
// lưu → faceplate M01 lệnh start (arm+confirm) → runtime START giữ +
// chạy sim (RUN_FB lên) → tiêm lỗi overload M01 ở Run/Faults → alarm
// list ALM_M01_FAULT/ALM_M01_RUN active → ack qua UI → trend lịch sử
// có đường pen + legend + stats. Fixture gieo: alarms.yaml (định nghĩa
// alarm là dữ liệu dự án; thao tác vận hành qua UI). Ảnh gp5-*.png.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { axeClean, shot, startGoldenServer, type GoldenServer } from './helpers.js';

const PORT = 4215;
let srv: GoldenServer;

const ALARMS_YAML = `classes:
  warning: { priority: 500, color: "token:warning" }
  alarm: { priority: 900, color: "token:alarm" }
alarms:
  - id: ALM_M01_RUN
    source: RUN_FB
    type: discrete
    class: warning
    shelvable: true
    message: { vi: "M01 đang chạy", en: "M01 running" }
  - id: ALM_M01_FAULT
    source: FAULT_LAMP
    type: discrete
    class: alarm
    shelvable: true
    message: { vi: "M01 lỗi overload", en: "M01 overload fault" }
`;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  srv = await startGoldenServer({
    port: PORT,
    example: 'motor-interlock',
    mutate: async (projectDir) => {
      await mkdir(join(projectDir, 'alarms'), { recursive: true });
      await writeFile(join(projectDir, 'alarms', 'alarms.yaml'), ALARMS_YAML, 'utf8');
      // MEM hmiStart/hmiStop cho M01 (như hmi-faceplate.spec): thiếu
      // signals này faceplate chỉ đọc, nút start disabled có lý do.
      const tagsPath = join(projectDir, 'tags', 'tags.yaml');
      const tags = await readFile(tagsPath, 'utf8');
      await writeFile(tagsPath, `${tags}  - name: HMI_START
    type: Bool
    area: M
    address: "%M0.0"
    controller: PLC1
    equipment: M01
    role: hmiStart
  - name: HMI_STOP
    type: Bool
    area: M
    address: "%M0.1"
    controller: PLC1
    equipment: M01
    role: hmiStop
`, 'utf8');
      const equipPath = join(projectDir, 'plant', 'equipment.yaml');
      const equip = await readFile(equipPath, 'utf8');
      await writeFile(equipPath, equip.replace(
        '    overloadOk: OVL_OK',
        '    overloadOk: OVL_OK\n    hmiStart: HMI_START\n    hmiStop: HMI_STOP',
      ), 'utf8');
    },
  });
});

test.afterAll(async () => {
  await srv.stop();
});

test('GP5: designer/runtime → trend → faceplate start → kích lỗi overload → alarm ack → trend lịch sử', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const P = `${srv.base}/p/motor-interlock`;
  await page.setViewportSize({ width: 1280, height: 800 });

  // Thiết kế: workspace → designer màn overview → runtime.
  await page.goto(`${P}/hmi/screens`);
  await expect(page.getByTestId('hmi-workspace-view')).toBeVisible();
  await expect(page.getByTestId('hmi-screen-card-overview')).toBeVisible();
  await page.getByTestId('hmi-open-designer-overview').click();
  await expect(page.getByTestId('hmi-designer-view')).toBeVisible({ timeout: 30_000 });
  await shot(page, 'gp5-01-designer.png');
  await page.goto(`${P}/hmi/runtime/overview`);
  await expect(page.getByTestId('hmi-runtime-view')).toBeVisible();
  await expect(page.getByTestId('hmi-button-btn-start')).toBeVisible();

  // Trend: thêm pen RUN_FB + lưu định nghĩa.
  await page.goto(`${P}/hmi/trends`);
  await expect(page.getByTestId('hmi-trends-view')).toBeVisible();
  await page.getByTestId('trend-add-pen').click();
  await expect(page.getByTestId('trend-pen-row-pen1')).toBeVisible();
  await page.getByTestId('trend-pen-tag-0').selectOption('RUN_FB');
  await page.getByTestId('trend-pen-label-pen1').fill('M01 RUN_FB');
  await page.getByTestId('trend-id').fill('trend-gp5');
  await page.getByTestId('trend-pen-style-pen1').selectOption('step');
  await page.getByTestId('trend-save').click();
  await expect(page.getByTestId('trend-select')).toHaveValue('trend-gp5', { timeout: 30_000 });

  // Faceplate M01: chạy sim, mở popup, lệnh start arm+confirm.
  await page.goto(`${P}/hmi/faceplates`);
  await expect(page.getByTestId('faceplate-card-M01')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('btn-run').click();
  await page.getByTestId('faceplate-open-M01').click();
  await expect(page.getByTestId('faceplate-popup')).toBeVisible();
  await expect(page.getByTestId('faceplate-display-runFb')).toBeVisible();
  await expect(page.getByTestId('faceplate-cmd-start')).toBeEnabled({
    timeout: 30_000,
  });
  await page.getByTestId('faceplate-cmd-start').click();
  await page.waitForTimeout(400);
  await page.getByTestId('faceplate-cmd-start').click();
  await expect(page.getByTestId('faceplate-notice')).toBeVisible({ timeout: 30_000 });
  await shot(page, 'gp5-02-faceplate.png');
  await page.getByTestId('faceplate-close').click();

  // Điều kiện chạy: STOP_OK/PERM là DI tự do (plant không lái, mặc
  // định false) — kỹ sư ghi true qua Run/Watch, nếu không FB_Motor
  // không seal được và RUN_FB không bao giờ lên.
  await page.goto(`${P}/run/watch`);
  await expect(page.getByTestId('run-watch-view')).toBeVisible();
  for (const tag of ['STOP_OK', 'PERM']) {
    await page.getByTestId('watch-filter').fill(tag);
    await expect(page.getByTestId(`watch-row-${tag}`)).toBeVisible();
    await page.getByTestId(`watch-input-${tag}`).fill('true');
    await page.getByTestId(`watch-write-${tag}`).click();
    await expect(page.getByTestId(`watch-value-${tag}`)).toHaveText('TRUE', {
      timeout: 30_000,
    });
  }

  // Runtime START giữ (momentary) trong lúc sim chạy → RUN_FB lên.
  await page.goto(`${P}/hmi/runtime/overview`);
  const start = page.getByTestId('hmi-button-btn-start');
  await start.dispatchEvent('pointerdown');
  await page.waitForTimeout(4_000);
  await start.dispatchEvent('pointerup');

  // Alarm chạy active trong lúc motor đang chạy (trước khi trip).
  await page.goto(`${P}/hmi/alarms`);
  await expect(page.getByTestId('alarm-list-view')).toBeVisible();
  await expect(page.getByTestId('alarm-row-ALM_M01_RUN')).toContainText(/active/, {
    timeout: 30_000,
  });

  // Kích lỗi overload M01 ngay → motor trip, RUN_FB mất.
  await page.goto(`${P}/run/faults`);
  await expect(page.getByTestId('run-faults-view')).toBeVisible();
  await page.getByTestId('fault-equipment').selectOption('M01');
  await page.getByTestId('fault-def').selectOption('overload');
  await page.getByTestId('fault-when').selectOption('now');
  await page.getByTestId('fault-inject').click();
  await expect(page.getByTestId('faults-notice')).toContainText('F-', { timeout: 30_000 });
  await page.waitForTimeout(2_000);

  // Alarm lỗi active + alarm chạy cleared-unack (FSM alarm) → ack
  // cả hai qua UI → lịch sử.
  await page.goto(`${P}/hmi/alarms`);
  await expect(page.getByTestId('alarm-list-view')).toBeVisible();
  await expect(page.getByTestId('alarm-row-ALM_M01_FAULT')).toContainText(/active/, {
    timeout: 30_000,
  });
  await expect(page.getByTestId('alarm-row-ALM_M01_RUN')).toContainText(
    'cleared-unack',
    { timeout: 30_000 },
  );
  await shot(page, 'gp5-03-alarm-active.png');
  await page.getByTestId('alarm-ack-ALM_M01_RUN').click();
  await expect(page.getByTestId('alarm-row-ALM_M01_RUN')).toContainText('normal', {
    timeout: 30_000,
  });
  await page.getByTestId('alarm-ack-ALM_M01_FAULT').click();
  await expect(page.getByTestId('alarm-row-ALM_M01_FAULT')).toContainText('active-ack', {
    timeout: 30_000,
  });
  await page.getByTestId('alarm-history-load').click();
  await expect(page.getByTestId('alarm-history-table')).toContainText('ALM_M01_FAULT', {
    timeout: 30_000,
  });

  // Trend lịch sử: pen vẽ + legend + stats.
  await page.goto(`${P}/hmi/trends`);
  await expect(page.getByTestId('trend-chart')).toBeVisible();
  await expect(page.getByTestId('trend-legend-pen1')).toContainText('M01 RUN_FB', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('trend-stats')).toContainText('epoch', { timeout: 30_000 });
  const d = await page.getByTestId('trend-pen-pen1').getAttribute('d');
  expect((d ?? '').length).toBeGreaterThan(2);
  await page.getByTestId('btn-pause').click();
  await shot(page, 'gp5-04-trend-history.png');
  await axeClean(page, 'GP5 trends');
});
