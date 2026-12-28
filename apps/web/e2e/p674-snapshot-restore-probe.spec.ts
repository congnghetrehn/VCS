// Regression OQ-708 (P6.7.4 đợt 2): Snapshot "Khôi phục" dùng
// ConfirmDialog trong app thay window.confirm gốc (hộp thoại trình
// duyệt bị nuốt ở phiên từ xa thì handler return im lặng). Spec khóa:
// hủy xác nhận = notice rõ + trạng thái không đổi; xác nhận = khôi
// phục về mốc 0 ms. Kèm xóa snapshot qua cùng dialog (hủy = còn mục).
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

test('khôi phục snapshot từ PAUSED: ConfirmDialog hủy có notice, xác nhận về 0 ms, xóa qua dialog', async ({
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

  // Lần 1: mở ConfirmDialog trong app rồi HỦY → notice rõ (không im
  // lặng như window.confirm bị dismiss), trạng thái không đổi.
  await page.locator('[data-testid^="snapshot-restore-"]').first().click();
  const dialog = page.getByTestId('confirm-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('truoc-khoi-dong');
  await expect(page.getByTestId('confirm-cancel')).toBeFocused();
  await page.getByTestId('confirm-cancel').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('snapshots-notice')).toContainText('Đã hủy xác nhận');
  await expect(page.getByTestId('snapshots-state')).toContainText(`${String(pausedMs)} ms`);
  await expect(page.getByTestId('snapshots-state')).toContainText('PAUSED');

  // Lần 2: xác nhận trong dialog → khôi phục về 0 ms.
  await page.locator('[data-testid^="snapshot-restore-"]').first().click();
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('snapshots-notice')).toContainText('truoc-khoi-dong');
  await expect(page.getByTestId('snapshots-state')).toContainText('0 ms');

  // Xóa: hủy dialog thì mục còn; xác nhận (danger, chờ armed) thì mất.
  await page.locator('[data-testid^="snapshot-delete-"]').first().click();
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
  await expect(page.getByTestId('snapshots-notice')).toContainText('Đã hủy xác nhận');
  await expect(page.getByTestId('snapshots-table')).toContainText('truoc-khoi-dong');
  await page.locator('[data-testid^="snapshot-delete-"]').first().click();
  await expect(page.getByTestId('confirm-ok')).toBeEnabled();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('snapshots-table')).toHaveCount(0);
});
