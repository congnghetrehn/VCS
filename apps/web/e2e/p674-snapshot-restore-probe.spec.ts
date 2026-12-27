// Regression probe P6.7.4 (tutorial chương 8–9 máy anh Tiến): nút
// Snapshot "Khôi phục" truoc-khoi-dong bấm nhiều lần từ PAUSED bước
// >0 không thấy thay đổi; Đặt lại về 0 rồi Khôi phục mới thấy 0/IDLE.
// Gốc: RunSnapshotsView dùng window.confirm gốc — phiên trình duyệt
// điều khiển từ xa không hiện/nuốt hộp thoại thì confirm trả false và
// handler return im lặng (không notice/error). Spec này khóa hành vi
// hiện hành: dismiss = không đổi + không thông báo; accept = khôi
// phục về mốc. Sửa thật (ConfirmDialog trong app) thuộc màn
// Chạy/Snapshot, ngoài đợt 1 P6.7.4 — OQ-708, phase sau sửa thì cập
// nhật spec này theo hộp thoại trong app.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const PORT = 4221;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let server: ChildProcess | undefined;
let root = '';

test.beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'vcs-p674-snap-'));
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
    if (Date.now() > deadline) throw new Error('server probe snapshot không lên trong 90s');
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

test('khôi phục snapshot từ PAUSED: confirm dismiss im lặng, accept về 0 ms', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto(`${BASE}/p/crusher-sequence/run/snapshots`);
  await expect(page.getByTestId('run-snapshots-view')).toBeVisible();
  await expect(page.getByTestId('snapshots-state')).toContainText('0 ms');
  await page.getByTestId('snapshot-name').fill('truoc-khoi-dong');
  await page.getByTestId('snapshot-create').click();
  await expect(page.getByTestId('snapshots-table')).toContainText('truoc-khoi-dong');

  // Chạy tự do rồi tạm dừng ở bước > 0 (PAUSED như máy anh Tiến).
  await page.getByTestId('btn-run').click();
  await page.waitForTimeout(1200);
  await page.getByTestId('btn-pause').click();
  await expect(page.getByTestId('snapshots-state')).toContainText('PAUSED');
  const pausedText = (await page.getByTestId('snapshots-state').textContent()) ?? '';
  const pausedMs = Number(/(\d+) ms/.exec(pausedText)?.[1] ?? '0');
  expect(pausedMs).toBeGreaterThan(0);

  // Lần 1: hộp xác nhận bị dismiss (mô phỏng phiên từ xa nuốt dialog)
  // → trạng thái không đổi, không notice/error (im lặng — OQ-708).
  let dialogSeen = '';
  page.once('dialog', (dialog) => {
    dialogSeen = dialog.message();
    void dialog.dismiss();
  });
  await page.locator('[data-testid^="snapshot-restore-"]').first().click();
  await page.waitForTimeout(600);
  expect(dialogSeen).toContain('truoc-khoi-dong');
  await expect(page.getByTestId('snapshots-state')).toContainText(`${String(pausedMs)} ms`);
  await expect(page.getByTestId('snapshots-state')).toContainText('PAUSED');

  // Lần 2: accept hộp xác nhận → khôi phục về 0 ms.
  page.once('dialog', (dialog) => {
    void dialog.accept();
  });
  await page.locator('[data-testid^="snapshot-restore-"]').first().click();
  await expect(page.getByTestId('snapshots-notice')).toContainText('truoc-khoi-dong');
  await expect(page.getByTestId('snapshots-state')).toContainText('0 ms');
});
