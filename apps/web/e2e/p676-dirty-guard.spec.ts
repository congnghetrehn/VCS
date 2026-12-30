// E2E P6.7.6 — dirty guard (OQ-712): sửa chưa lưu rồi chuyển màn
// phải hỏi ConfirmDialog "Ở lại" (mặc định an toàn, Esc = ở lại) /
// "Bỏ thay đổi" (tường minh mới rời); không dirty chuyển màn bình
// thường không hộp thoại; Ctrl+K điều hướng lúc dirty cũng bị chặn.
// Journey thật trên bản sao crusher-sequence, cổng 4224.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const PORT = 4224;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const P = `${BASE}/p/crusher-sequence`;

let server: ChildProcess | undefined;
let root = '';

test.beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'vcs-p676-'));
  const dir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), dir, { recursive: true });
  // Topology: xóa topology.yaml mẫu để đi đường EmptyState → gợi ý
  // → draft dirty như data-topology.spec.ts.
  await rm(join(dir, 'plant', 'topology.yaml'), { force: true });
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
    if (Date.now() > deadline) throw new Error('server p676 không lên trong 90s');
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

/** Mở OB1.scl, gõ thêm comment ở cuối → nhãn "chưa lưu" hiện. */
async function makePlcDirty(page: Page, marker: string): Promise<void> {
  await page.goto(`${P}/controller/code`);
  await expect(page.getByTestId('plc-workspace')).toBeVisible();
  await page.getByTestId('plc-file-OB1.scl').click();
  await expect(page.getByTestId('plc-current-file')).toContainText('OB1.scl');
  await expect(page.getByTestId('plc-editor')).toBeVisible();
  await page.getByTestId('plc-editor').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(`\n// ${marker}\n`);
  await expect(page.getByTestId('plc-current-file')).toContainText('Chưa lưu');
  await expect(page.getByTestId('plc-editor')).toContainText(marker);
}

test('PLC dirty: Ở lại/Esc giữ nội dung, Bỏ thay đổi mới rời màn', async ({ page }) => {
  test.setTimeout(240_000);

  // Không dirty: chuyển tab bình thường, không hộp thoại.
  await page.goto(`${P}/controller/code`);
  await expect(page.getByTestId('plc-workspace')).toBeVisible();
  await page.getByTestId('plc-file-OB1.scl').click();
  await expect(page.getByTestId('plc-current-file')).toContainText('OB1.scl');
  await page.getByTestId('nav-plant').click();
  await expect(page.getByTestId('designer-stats')).toBeVisible();
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);

  // Dirty → bấm nav Plant → hộp thoại, focus mặc định "Ở lại".
  await makePlcDirty(page, 'P676-DIRTY-MARKER');
  await page.getByTestId('nav-plant').click();
  const dialog = page.getByTestId('confirm-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('confirm-cancel')).toBeFocused();
  await expect(page.getByTestId('confirm-cancel')).toContainText('Ở lại');
  await expect(page.getByTestId('confirm-ok')).toContainText('Bỏ thay đổi');
  // Vẫn ở PLC trong lúc hộp thoại mở.
  await expect(page.getByTestId('plc-workspace')).toBeVisible();

  // Ở lại → nội dung nguyên vẹn, vẫn dirty.
  await page.getByTestId('confirm-cancel').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('plc-editor')).toContainText('P676-DIRTY-MARKER');
  await expect(page.getByTestId('plc-current-file')).toContainText('Chưa lưu');

  // Esc = ở lại.
  await page.getByTestId('nav-plant').click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('plc-editor')).toContainText('P676-DIRTY-MARKER');

  // Bỏ thay đổi → sang Plant; quay lại PLC nội dung là bản đã lưu.
  await page.getByTestId('nav-plant').click();
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('confirm-ok')).toBeEnabled();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('designer-stats')).toBeVisible();
  await page.getByTestId('nav-plc').click();
  await expect(page.getByTestId('plc-workspace')).toBeVisible();
  await page.getByTestId('plc-file-OB1.scl').click();
  await expect(page.getByTestId('plc-current-file')).toContainText('OB1.scl');
  await expect(page.getByTestId('plc-current-file')).not.toContainText('Chưa lưu');
  await expect(page.getByTestId('plc-editor')).not.toContainText('P676-DIRTY-MARKER');
});

test('PLC dirty: Ctrl+K điều hướng cũng bị chặn', async ({ page }) => {
  test.setTimeout(240_000);
  await makePlcDirty(page, 'P676-CTRLK-MARKER');
  // Monaco nuốt Ctrl+K khi đang focus editor — đưa focus ra nav trước.
  await page.getByTestId('nav-plc').focus();
  await page.keyboard.press('Control+k');
  const palette = page.getByTestId('command-palette');
  await expect(palette).toBeVisible();
  await page.getByTestId('palette-input').fill('Plant');
  const items = page.getByTestId('palette-item');
  await expect(items.first()).toBeVisible();
  await items.first().click();
  // Hộp thoại dirty guard phải hiện, chưa rời PLC.
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await expect(page.getByTestId('plc-workspace')).toBeVisible();
  await page.getByTestId('confirm-cancel').click();
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
  await expect(page.getByTestId('plc-editor')).toContainText('P676-CTRLK-MARKER');
});

test('Plant dirty: sửa signal chưa lưu → chuyển tab bị hỏi', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto(`${P}/model/equipment`);
  await expect(page.getByTestId('designer-stats')).toBeVisible();
  await page.getByTestId('designer-tab-equipment').click();
  await page.locator('[data-testid^="equipment-"]').first().click();
  await expect(page.getByTestId('equipment-params')).toBeVisible();
  const signal = page.locator('[data-testid^="signal-"]').first();
  await expect(signal).toBeVisible();
  await signal.fill('P676_TAG_CHUA_LUU');
  await page.getByTestId('nav-plc').click();
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await page.getByTestId('confirm-cancel').click();
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
  await expect(signal).toHaveValue('P676_TAG_CHUA_LUU');
  // Bỏ thay đổi → rời được.
  await page.getByTestId('nav-plc').click();
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await expect(page.getByTestId('confirm-ok')).toBeEnabled();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('plc-workspace')).toBeVisible();
});

test('Topology dirty (view shell): Ctrl+K rời màn bị hỏi, Ở lại giữ draft', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto(`${P}/data/topology`);
  await expect(page.getByTestId('topology-view')).toBeVisible();
  await page.getByTestId('topology-empty-suggest').click();
  await expect(page.getByTestId('topology-suggest-dialog')).toBeVisible();
  await page.getByTestId('topology-suggest-apply').click();
  await expect(page.getByTestId('topology-dirty')).toBeVisible();
  await page.keyboard.press('Control+k');
  await expect(page.getByTestId('command-palette')).toBeVisible();
  await page.getByTestId('palette-input').fill('Dashboard');
  const items = page.getByTestId('palette-item');
  await expect(items.first()).toBeVisible();
  await items.first().click();
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await expect(page.getByTestId('topology-view')).toBeVisible();
  await page.getByTestId('confirm-cancel').click();
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
  await expect(page.getByTestId('topology-dirty')).toBeVisible();
});
