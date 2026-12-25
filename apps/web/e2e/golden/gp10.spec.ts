// GP10 — 3D twin (P6.7.2, docs/specs/M6-webapp-spec.md/§15.2): nạp
// GLB mẫu synthetic đi kèm motor-interlock (twin/) → viewer canvas
// WebGL headless swiftshader (GPU/tablet thật CHƯA CHẠY) → mapping
// gợi ý tự khớp M01 + chỉnh mapping M02 sang OPEN_PCT, validate/lưu
// etag → chạy sim, behavior spin_shaft đổi theo simTime → click node
// M01 → faceplate → lệnh start arm+confirm → chụp ảnh bằng chứng.
// Fixture gieo: tag số OPEN_PCT trên bản sao (example chỉ tag Bool,
// tiền lệ twin P6.6.3). Ảnh gp10-*.png.
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { axeClean, shot, startGoldenServer, type GoldenServer } from './helpers.js';

const PORT = 4220;
let srv: GoldenServer;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  srv = await startGoldenServer({
    port: PORT,
    example: 'motor-interlock',
    env: (root) => ({ VCS_LIBRARIES_DIR: join(root, 'libraries') }),
    mutate: async (projectDir) => {
      await appendFile(
        join(projectDir, 'tags', 'tags.yaml'),
        [
          '  - name: OPEN_PCT',
          '    type: Real',
          '    area: M',
          '    address: "%MD64"',
          '    controller: PLC1',
          '',
        ].join('\n'),
        'utf8',
      );
      // MEM hmiStart/hmiStop cho M01 (như hmi-faceplate.spec/GP5):
      // thiếu signals này nút start faceplate disabled có lý do.
      await appendFile(join(projectDir, 'tags', 'tags.yaml'), `  - name: HMI_START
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

test('GP10: GLB mẫu → mapping tự khớp + chỉnh lưu → chạy animation → click node lệnh faceplate → ảnh', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const P = `${srv.base}/p/motor-interlock`;
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto(`${P}/twin/viewer`);
  await expect(page.getByTestId('twin-view')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('twin-readonly-banner')).toContainText('synthetic');
  await expect(page.getByTestId('twin-node-M01')).toBeVisible();
  await expect(page.getByTestId('twin-behavior-spin_shaft')).toBeVisible();
  await expect(page.getByTestId('twin-canvas')).toBeVisible();
  await expect(page.getByTestId('twin-stats')).toContainText('FPS', { timeout: 60_000 });
  await shot(page, 'gp10-01-twin-viewer.png');

  // Mapping tự khớp: gợi ý equipment M01 (chưa tự lưu).
  await page.getByTestId('twin-node-M01').click();
  await expect(page.getByTestId('twin-mapping')).toBeVisible();
  await page.getByTestId('twin-suggestion-equipment-M01').click();
  await expect(page.getByTestId('twin-mapping-notice')).toContainText('chưa lưu');

  // Chỉnh mapping M02 → OPEN_PCT: preview/validate/confirm/lưu.
  await page.getByTestId('twin-node-M02').click();
  await page.getByTestId('twin-mapping-search').fill('OPEN');
  await page.getByTestId('twin-mapping-tag').selectOption('OPEN_PCT');
  await expect(page.getByTestId('twin-mapping-preview')).toContainText('OPEN_PCT');
  await page.getByTestId('twin-mapping-validate').click();
  await expect(page.getByTestId('twin-mapping-notice')).toContainText('hợp lệ');
  await page.getByTestId('twin-mapping-confirm').check();
  await page.getByTestId('twin-mapping-save').click();
  await expect(page.getByTestId('twin-mapping-notice')).toContainText('Đã lưu mapping', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('twin-node-list')).toContainText('OPEN_PCT');
  await shot(page, 'gp10-02-mapping-saved.png');

  // Chạy sim: animation spin_shaft đổi theo simTime.
  const before = await page.getByTestId('twin-behavior-spin_shaft').textContent();
  await page.getByTestId('btn-run').click();
  await expect
    .poll(async () => page.getByTestId('twin-behavior-spin_shaft').textContent(), {
      timeout: 30_000,
    })
    .not.toBe(before);
  await page.waitForTimeout(1_500);
  await page.getByTestId('btn-pause').click();

  // Click node M01 → chi tiết RUN_FB → faceplate → lệnh start.
  await page.getByTestId('twin-node-M01').click();
  await expect(page.getByTestId('twin-detail')).toContainText('RUN_FB');
  await page.getByTestId('twin-open-faceplate').click();
  await expect(page.getByTestId('faceplate-popup')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('faceplate-title')).toContainText('M01');
  await expect(page.getByTestId('faceplate-cmd-start')).toBeEnabled({
    timeout: 30_000,
  });
  await page.getByTestId('faceplate-cmd-start').click();
  await page.waitForTimeout(400);
  await page.getByTestId('faceplate-cmd-start').click();
  await expect(page.getByTestId('faceplate-notice')).toBeVisible({ timeout: 30_000 });
  await shot(page, 'gp10-03-faceplate-command.png');
  await page.getByTestId('faceplate-close').click();
  await expect(page.getByTestId('faceplate-popup')).toBeHidden();
  await axeClean(page, 'GP10 twin viewer');
});
