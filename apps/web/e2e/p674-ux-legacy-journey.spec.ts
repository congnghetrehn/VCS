// E2E P6.7.4 đợt 1 — journey người học thật: workspace trống → tạo
// tutorial-import bằng wizard → import io-list-mau.csv đủ 5 bước →
// diff Thêm 3/Xóa 2/Đổi 0 → commit; assert nav Tabs segmented,
// Stepper, một primary duy nhất mỗi bước (nhãn nêu bước đích), badge
// confidence. Kèm C&E crusher 20 cause/9 effect/70 ô + chip tổng hợp
// + chuyển mật độ. Server riêng: workspace trống cổng 4218, bản sao
// crusher cổng 4219 (cổng dùng chung gây flake toàn suite).
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const WS_PORT = 4218;
const CRUSHER_PORT = 4219;
const WS = `http://127.0.0.1:${String(WS_PORT)}`;
const CRUSHER = `http://127.0.0.1:${String(CRUSHER_PORT)}`;
const IO_LIST = join(process.cwd(), 'docs', 'tutorial', 'training-data', 'ch03', 'io-list-mau.csv');

let servers: ChildProcess[] = [];
let roots: string[] = [];

async function waitHealth(base: string): Promise<void> {
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const res = await fetch(`${base}/api/v1/env/health`);
      if (res.ok) return;
    } catch {
      // Server chưa lên.
    }
    if (Date.now() > deadline) throw new Error(`server ${base} không lên trong 90s`);
    await new Promise((r) => setTimeout(r, 500));
  }
}

function serve(dir: string, port: number): ChildProcess {
  return spawn(
    'npx',
    ['-y', 'tsx', 'apps/cli/src/index.ts', 'serve', dir, '--port', String(port), '--no-comms'],
    { cwd: process.cwd(), stdio: 'pipe', detached: true },
  );
}

test.beforeAll(async () => {
  const wsRoot = await mkdtemp(join(tmpdir(), 'vcs-p674-ws-'));
  const crusherRoot = await mkdtemp(join(tmpdir(), 'vcs-p674-crusher-'));
  const crusherDir = join(crusherRoot, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), crusherDir, {
    recursive: true,
  });
  roots = [wsRoot, crusherRoot];
  servers = [serve(wsRoot, WS_PORT), serve(crusherDir, CRUSHER_PORT)];
  await waitHealth(WS);
  await waitHealth(CRUSHER);
});

test.afterAll(async () => {
  for (const server of servers) {
    if (server.pid !== undefined) {
      try {
        process.kill(-server.pid, 'SIGTERM');
      } catch {
        server.kill('SIGTERM');
      }
    }
  }
  await new Promise((r) => setTimeout(r, 500));
  for (const server of servers) {
    if (server.pid !== undefined) {
      try {
        process.kill(-server.pid, 'SIGKILL');
      } catch {
        // Nhóm tiến trình đã chết.
      }
    }
  }
  for (const root of roots) await rm(root, { recursive: true, force: true });
});

/** Một primary duy nhất trong thanh hành động + nhãn nêu bước đích. */
async function expectOnePrimary(page: Page, labelPart: string): Promise<void> {
  const bar = page.getByTestId('import-action-bar');
  await expect(bar).toBeVisible();
  await expect(bar.locator('button[data-variant="primary"]')).toHaveCount(1);
  await expect(bar.locator('button[data-variant="primary"]')).toContainText(labelPart);
  await expect(page.getByTestId('import-cancel')).toHaveAttribute('data-variant', 'danger-outline');
}

test('journey import tutorial-import 5 bước: tab segmented, stepper, 1 primary/bước, diff 3/2/0, commit', async ({
  page,
}) => {
  test.setTimeout(120_000);
  // Tạo tutorial-import bằng wizard trên workspace trống (chương 2).
  await page.goto(`${WS}/projects/new`);
  await expect(page.getByTestId('project-wizard')).toBeVisible();
  await page.getByTestId('wizard-id').fill('tutorial-import');
  await page.getByTestId('wizard-name').fill('Tutorial Import');
  await page.getByTestId('wizard-next').click();
  await page.getByTestId('wizard-template-empty').check();
  await page.getByTestId('wizard-next').click();
  await page.getByTestId('wizard-controller-demo').check();
  await page.getByTestId('wizard-next').click();
  await page.getByTestId('wizard-next').click();
  await expect(page.getByTestId('wizard-review')).toContainText('tutorial-import');
  await page.getByTestId('wizard-finish').click();
  await expect(page).toHaveURL(/tutorial-import/);

  // Vào Import: nav segmented 9 tab, tab Import được chọn.
  await page.goto(`${WS}/p/tutorial-import/data/import`);
  const tablist = page.getByRole('tablist', { name: 'Màn hình dữ liệu legacy' });
  await expect(tablist).toHaveAttribute('data-variant', 'segmented');
  await expect(tablist.getByRole('tab')).toHaveCount(9);
  await expect(page.getByTestId('nav-import')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('nav-tags')).toHaveAttribute('aria-selected', 'false');

  // Bước 1: stepper current=1, primary nêu bước đích.
  await expect(page.getByTestId('import-step-1')).toHaveAttribute('data-step-state', 'current');
  await expect(page.getByTestId('import-step-3')).toHaveAttribute('data-step-state', 'todo');
  await expectOnePrimary(page, 'Tiếp tục: Header & xem trước');
  await page.getByTestId('import-file-input').setInputFiles(IO_LIST);
  await expect(page.getByTestId('import-file-name')).toHaveText('io-list-mau.csv');
  await page.getByTestId('import-next-1').click();

  // Bước 2: header 1, 3 dòng, stepper done/current.
  await expect(page.getByTestId('import-header-row')).toHaveText('1');
  await expect(page.getByTestId('import-total-rows')).toHaveText('3');
  await expect(page.getByTestId('import-step-1')).toHaveAttribute('data-step-state', 'done');
  await expect(page.getByTestId('import-step-2')).toHaveAttribute('data-step-state', 'current');
  await expectOnePrimary(page, 'Tiếp tục: Mapping cột');
  await page.getByTestId('import-next-2').click();

  // Bước 3: bảng đủ 14 field cố định (6 gợi ý high của file mẫu +
  // 8 field chưa gán hiện select rỗng), badge confidence, Áp dụng
  // secondary (gate đợt 1: field bỏ gán không biến mất).
  await expect(page.getByTestId('import-mapping-tag')).toHaveValue('Tag');
  await expect(page.getByTestId('import-confidence-tag')).toContainText('high');
  await expect(page.getByTestId('import-mapping-table').locator('tbody tr')).toHaveCount(14);
  await expect(page.getByTestId('import-mapping-engMin')).toHaveValue('');
  await expect(page.getByTestId('import-mapping-unassigned-engMin')).toBeVisible();
  await expect(page.getByTestId('import-apply-mapping')).toHaveAttribute(
    'data-variant',
    'secondary',
  );
  await expect(page.getByTestId('import-back-3')).toHaveAttribute('data-variant', 'ghost');
  await expectOnePrimary(page, 'Tiếp tục: Kiểm tra');
  await expect(page.getByTestId('import-next-3')).toBeEnabled();
  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help}`),
  ).toEqual([]);

  // Probe gate đợt 1 — sửa mapping chưa Áp dụng: Tiếp tục khóa kèm
  // lý do nhìn thấy được, không validate mapping cũ im lặng.
  await page.getByTestId('import-mapping-description').selectOption('');
  await expect(page.getByTestId('import-next-3')).toBeDisabled();
  await expect(page.getByTestId('import-mapping-dirty')).toBeVisible();
  await expect(page.getByTestId('import-mapping-dirty')).toContainText('chưa áp dụng');
  await expect(page.getByTestId('import-next-3')).toHaveAttribute(
    'aria-describedby',
    'import-mapping-dirty-reason',
  );
  // Áp dụng bỏ gán: hàng description VẪN còn, select rỗng + trạng
  // thái chưa gán, Tiếp tục mở lại.
  await page.getByTestId('import-apply-mapping').click();
  await expect(page.getByTestId('import-mapping-description')).toHaveValue('');
  await expect(page.getByTestId('import-mapping-unassigned-description')).toBeVisible();
  await expect(page.getByTestId('import-mapping-table').locator('tbody tr')).toHaveCount(14);
  await expect(page.getByTestId('import-mapping-dirty')).toHaveCount(0);
  await expect(page.getByTestId('import-next-3')).toBeEnabled();
  // Gán lại được ngay tại hàng đó; dirty lại tới khi Áp dụng.
  await page.getByTestId('import-mapping-description').selectOption('Description');
  await expect(page.getByTestId('import-next-3')).toBeDisabled();
  await page.getByTestId('import-apply-mapping').click();
  await expect(page.getByTestId('import-mapping-description')).toHaveValue('Description');
  await expect(page.getByTestId('import-mapping-unassigned-description')).toHaveCount(0);
  await expect(page.getByTestId('import-next-3')).toBeEnabled();
  await page.getByTestId('import-next-3').click();

  // Bước 4: 0 lỗi, 1 cảnh báo IO-W001.
  await expect(page.getByTestId('import-stats-errors')).toHaveText('0');
  await expect(page.getByTestId('import-stats-warnings')).toHaveText('1');
  await expectOnePrimary(page, 'Tiếp tục: Diff & Commit');
  await page.getByTestId('import-next-4').click();

  // Bước 5: diff Thêm 3/Xóa 2/Đổi 0 rồi commit.
  await expect(page.getByTestId('import-diff-added')).toHaveText('3');
  await expect(page.getByTestId('import-diff-removed')).toHaveText('2');
  await expect(page.getByTestId('import-diff-changed')).toHaveText('0');
  await expectOnePrimary(page, 'Commit');
  await page.getByTestId('import-commit').click();
  await expect(page.getByTestId('import-committed')).toBeVisible();
  await expect(page.getByTestId('import-files-written')).toContainText('tags/tags.yaml');
});

test('C&E crusher 20/9/70: chip tổng hợp, mật độ gọn/vừa, Tags mật độ', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`${CRUSHER}/p/crusher-sequence/data/ce`);
  await expect(page.getByTestId('ce-matrix')).toBeVisible();
  await expect(page.getByTestId('ce-summary')).toContainText('0 PASS');
  await expect(page.getByTestId('ce-summary')).toContainText('70 NOT_RUN');
  // 20 cause (hàng) × 9 effect (cột), 70 ô có ký hiệu.
  await expect(page.locator('[data-testid^="ce-cell-"]')).toHaveCount(70);
  const matrix = page.getByTestId('ce-matrix');
  await expect(matrix.locator('tbody tr')).toHaveCount(20);
  await expect(matrix.locator('thead th')).toHaveCount(10);
  await expect(page.getByTestId('nav-ce')).toHaveAttribute('aria-selected', 'true');
  // Mật độ: mặc định vừa, chuyển gọn aria-pressed đổi.
  await expect(page.getByTestId('ce-density-comfortable')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('ce-density-compact').click();
  await expect(page.getByTestId('ce-density-compact')).toHaveAttribute('aria-pressed', 'true');
  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help}`),
  ).toEqual([]);

  // Tags crusher 63/63 + mật độ.
  await page.goto(`${CRUSHER}/p/crusher-sequence/data/io`);
  await expect(page.getByTestId('tags-count')).toHaveText('63 / 63 tag');
  await expect(page.getByTestId('nav-tags')).toHaveAttribute('aria-selected', 'true');
  // Vùng cuộn bảng focus được bằng bàn phím (axe
  // scrollable-region-focusable, gate đợt 1).
  const tagsBody = page.getByTestId('tags-body');
  await expect(tagsBody).toHaveAttribute('tabindex', '0');
  await tagsBody.focus();
  await expect(tagsBody).toBeFocused();
  // Nút "Ghi thử" một dòng, vừa hàng ở cả hai mật độ (gate đợt 1:
  // trước đây cao 50px > hàng vừa 48/gọn 36, chữ 2 dòng tràn hàng).
  const measureTryWrite = async (): Promise<{
    btnH: number;
    rowH: number;
    withinRow: boolean;
    text: string;
  }> =>
    page.evaluate(() => {
      const btn = document.querySelector<HTMLElement>('[data-testid^="try-write-"]');
      if (btn === null) throw new Error('không thấy nút Ghi thử');
      const row = btn.closest<HTMLElement>('[role="row"]');
      if (row === null) throw new Error('nút Ghi thử không nằm trong hàng');
      const b = btn.getBoundingClientRect();
      const r = row.getBoundingClientRect();
      return {
        btnH: b.height,
        rowH: r.height,
        withinRow: b.top >= r.top - 0.5 && b.bottom <= r.bottom + 0.5,
        text: btn.textContent.trim(),
      };
    });
  await expect(page.locator('[data-testid^="try-write-"]').first()).toBeVisible();
  const comfortable = await measureTryWrite();
  expect(comfortable.text).toBe('Ghi thử');
  expect(comfortable.rowH).toBe(48);
  expect(comfortable.btnH).toBeLessThanOrEqual(48);
  expect(comfortable.withinRow).toBe(true);
  await page.getByTestId('tags-density-compact').click();
  await expect(page.getByTestId('tags-density-compact')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('tags-count')).toHaveText('63 / 63 tag');
  await expect(page.locator('[data-testid^="try-write-"]').first()).toBeVisible();
  const compact = await measureTryWrite();
  expect(compact.rowH).toBe(36);
  expect(compact.btnH).toBeLessThanOrEqual(36);
  expect(compact.withinRow).toBe(true);
});
