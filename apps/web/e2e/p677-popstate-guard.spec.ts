// E2E P6.7.7 — popstate dirty guard (OQ-713), spike history sentinel
// 6 ca (docs/plans/P6.7.7.md/mục 3): Back khi dirty hỏi ConfirmDialog
// "Ở lại" (mặc định, Esc = ở lại) / "Bỏ thay đổi" tường minh; Back
// sạch không chặn; Forward sau Ở lại không kẹt; deep-link/refresh
// không entry đệm thừa; đóng/tải lại trang vẫn beforeunload.
// Journey thật trên bản sao crusher-sequence, cổng 4225.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const PORT = 4225;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const P = `${BASE}/p/crusher-sequence`;
const PLC_URL = `${P}/controller/code`;
const PLANT_URL = `${P}/model/equipment`;

let server: ChildProcess | undefined;
let root = '';

test.beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'vcs-p677-'));
  const dir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), dir, { recursive: true });
  server = spawn(
    'npx',
    ['-y', 'tsx', 'apps/cli/src/index.ts', 'serve', dir, '--port', String(PORT), '--no-comms'],
    { cwd: process.cwd(), stdio: 'pipe', detached: true },
  );
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const res = await fetch(`${BASE}/api/v1/env/health`);
      if (res.ok) break;
    } catch {
      // Server chưa lên.
    }
    if (Date.now() > deadline) throw new Error('server p677 không lên trong 90s');
    await new Promise((r) => setTimeout(r, 500));
  }
});

test.afterAll(async () => {
  if (server?.pid !== undefined) {
    try {
      process.kill(-server.pid, 'SIGKILL');
    } catch {
      server.kill('SIGKILL');
    }
  }
  await rm(root, { recursive: true, force: true });
});

/** Plant → nav PLC (push history thật) → mở OB1.scl. */
async function gotoPlcFromPlant(page: Page): Promise<void> {
  await page.goto(PLANT_URL);
  await expect(page.getByTestId('designer-stats')).toBeVisible();
  await page.getByTestId('nav-plc').click();
  await expect(page.getByTestId('plc-workspace')).toBeVisible();
  await expect(page).toHaveURL(PLC_URL);
  await page.getByTestId('plc-file-OB1.scl').click();
  await expect(page.getByTestId('plc-current-file')).toContainText('OB1.scl');
  await expect(page.getByTestId('plc-editor')).toBeVisible();
}

/** Gõ thêm comment ở cuối OB1.scl → nhãn "chưa lưu" hiện. */
async function makePlcDirty(page: Page, marker: string): Promise<void> {
  // Chờ Monaco nạp nội dung OB1.scl xong mới gõ (sau reload model
  // nạp chậm hơn khung editor, gõ sớm bị nuốt).
  await expect(page.getByTestId('plc-editor')).toContainText('FB_Delay');
  await page.getByTestId('plc-editor').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(`\n// ${marker}\n`);
  await expect(page.getByTestId('plc-current-file')).toContainText('Chưa lưu');
  await expect(page.getByTestId('plc-editor')).toContainText(marker);
}

test('ca 1+4: Back dirty hỏi, Ở lại/Esc giữ nội dung+URL, Forward không kẹt, Back hỏi lại', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await gotoPlcFromPlant(page);
  await makePlcDirty(page, 'P677-STAY-MARKER');

  await page.goBack();
  const dialog = page.getByTestId('confirm-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('confirm-cancel')).toBeFocused();
  await expect(page.getByTestId('confirm-cancel')).toContainText('Ở lại');
  await expect(page.getByTestId('confirm-ok')).toContainText('Bỏ thay đổi');
  await expect(page).toHaveURL(PLC_URL);
  await expect(page.getByTestId('plc-editor')).toContainText('P677-STAY-MARKER');

  await page.getByTestId('confirm-cancel').click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(PLC_URL);
  await expect(page.getByTestId('plc-editor')).toContainText('P677-STAY-MARKER');
  await expect(page.getByTestId('plc-current-file')).toContainText('Chưa lưu');

  // Ca 4: Forward sau Ở lại không kẹt — ở nguyên màn dirty.
  await page.goForward();
  await expect(page).toHaveURL(PLC_URL);
  await expect(page.getByTestId('plc-editor')).toContainText('P677-STAY-MARKER');
  await expect(dialog).toHaveCount(0);

  // Back lần nữa hỏi lại; Esc = ở lại.
  await page.goBack();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(PLC_URL);
  await expect(page.getByTestId('plc-editor')).toContainText('P677-STAY-MARKER');
});

test('ca 2: Bỏ thay đổi đi đúng trang trước, Forward về bản đã lưu sạch', async ({ page }) => {
  test.setTimeout(240_000);
  await gotoPlcFromPlant(page);
  await makePlcDirty(page, 'P677-DISCARD-MARKER');

  await page.goBack();
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await expect(page.getByTestId('confirm-ok')).toBeEnabled();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('designer-stats')).toBeVisible();
  await expect(page).toHaveURL(PLANT_URL);

  // Forward: về PLC bản đã lưu, không marker, không hộp thoại.
  await page.goForward();
  await expect(page.getByTestId('plc-workspace')).toBeVisible();
  await expect(page).toHaveURL(PLC_URL);
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
  await page.getByTestId('plc-file-OB1.scl').click();
  await expect(page.getByTestId('plc-current-file')).toContainText('OB1.scl');
  await expect(page.getByTestId('plc-current-file')).not.toContainText('Chưa lưu');
  await expect(page.getByTestId('plc-editor')).not.toContainText('P677-DISCARD-MARKER');
});

test('ca 3: Back/Forward khi không dirty không bị chặn', async ({ page }) => {
  test.setTimeout(240_000);
  await gotoPlcFromPlant(page);
  await page.goBack();
  await expect(page.getByTestId('designer-stats')).toBeVisible();
  await expect(page).toHaveURL(PLANT_URL);
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
  await page.goForward();
  await expect(page.getByTestId('plc-workspace')).toBeVisible();
  await expect(page).toHaveURL(PLC_URL);
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
});

test('ca 5: deep-link không entry đệm thừa; Lưu xong Back một lần bấm rời màn không hỏi', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.goto(PLC_URL);
  await expect(page.getByTestId('plc-workspace')).toBeVisible();
  await page.getByTestId('plc-file-OB1.scl').click();
  await expect(page.getByTestId('plc-editor')).toBeVisible();
  const lengthClean = await page.evaluate(() => window.history.length);

  await makePlcDirty(page, 'P677-DEEPLINK-MARKER');
  // Dirty arm đúng một entry đệm.
  await expect.poll(() => page.evaluate(() => window.history.length)).toBe(lengthClean + 1);

  // Lưu xong hết dirty: Back rời màn một lần bấm, không hộp thoại.
  await page.getByTestId('plc-save').click();
  await expect(page.getByTestId('plc-current-file')).not.toContainText('Chưa lưu');
  await page.goBack();
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
  await expect(page).not.toHaveURL(PLC_URL);
});

test('ca 5b+6: refresh khi dirty vẫn beforeunload; sau tải lại Back một lần bấm về trang trước', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const dialogTypes: string[] = [];
  page.on('dialog', (dialog) => {
    dialogTypes.push(dialog.type());
    void dialog.accept();
  });
  await gotoPlcFromPlant(page);

  // Refresh khi sạch: không beforeunload.
  await page.reload();
  await expect(page.getByTestId('plc-workspace')).toBeVisible();
  expect(dialogTypes).toEqual([]);

  await page.getByTestId('plc-file-OB1.scl').click();
  await expect(page.getByTestId('plc-editor')).toBeVisible();
  await makePlcDirty(page, 'P677-REFRESH-MARKER');

  // Ca 6: tải lại khi dirty → trình duyệt hỏi beforeunload như P6.7.6.
  await page.reload();
  await expect(page.getByTestId('plc-workspace')).toBeVisible();
  expect(dialogTypes).toEqual(['beforeunload']);

  // Ca 5b: entry đệm sót sau refresh không chặn Back thừa.
  await page.goBack();
  await expect(page.getByTestId('designer-stats')).toBeVisible();
  await expect(page).toHaveURL(PLANT_URL);
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
});
