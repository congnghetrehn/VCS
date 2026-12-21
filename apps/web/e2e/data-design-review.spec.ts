// E2E P6.1.5: design review crusher trọn UI — đúng 7 finding DR-008
// tính tay (trip chốt không reset trong C&E), DR-010/011 "chưa chạy —
// M6.3" tường minh, lọc quy tắc/thiết bị, chi tiết bằng chứng hàng/cột,
// chấp nhận rủi ro kèm lý do → file tests/design-review.yaml bản sao
// tạm + summary đổi, thu hồi, xuất CSV, audit đủ 3 mã, axe 0
// serious/critical, ảnh acceptance. Không sửa examples gốc.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4180 (bài học P6.1.1: cổng dùng chung gây flake toàn suite).
const PORT = 4180;
const BASE = `http://127.0.0.1:${String(PORT)}`;

let server: ChildProcess | undefined;
let projectDir = '';

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-design-review-'));
  projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, { recursive: true });
  server = spawn(
    'npx',
    ['-y', 'tsx', 'apps/cli/src/index.ts', 'serve', projectDir, '--port', String(PORT), '--no-comms'],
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
    if (Date.now() > deadline) throw new Error('server e2e data-design-review không lên trong 90s');
    await new Promise((r) => setTimeout(r, 500));
  }
});

test.afterAll(async () => {
  if (server?.pid !== undefined) {
    try {
      process.kill(-server.pid, 'SIGTERM');
    } catch {
      server.kill('SIGTERM');
    }
  }
  await new Promise((r) => setTimeout(r, 500));
  if (server?.pid !== undefined) {
    try {
      process.kill(-server.pid, 'SIGKILL');
    } catch {
      // Nhóm tiến trình đã chết.
    }
  }
});

test('design review crusher: 7 DR-008 + DR-010/011 chạy thật trên sequence P6.3.2 + accept/revoke/export', async ({
  page,
}) => {
  await page.goto(`${BASE}/p/crusher-sequence/data/design-review`);
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('data-design-review-view')).toBeVisible();
  await expect(page.getByTestId('design-review-summary')).toContainText('7 finding');
  await expect(page.getByTestId('design-review-summary')).toContainText('mở 7');
  // P6.3.2: crusher có sequences/crusher.yaml → DR-010/011 chạy thật
  // (0 finding), không còn not-run; sequenceNote hiện rõ nguồn dữ liệu.
  await expect(page.getByTestId('design-review-not-run-DR-010')).toHaveCount(0);
  await expect(page.getByTestId('design-review-not-run-DR-011')).toHaveCount(0);
  await expect(page.getByTestId('design-review-sequence-note')).toContainText(
    'DR-010/011 chạy trên 1 sequence',
  );
  for (const eq of ['AF01', 'BC01', 'BC02', 'BC03', 'CR01', 'FN01', 'OP01']) {
    await expect(page.getByTestId(`design-review-row-DR-008-${eq}`)).toBeVisible();
  }

  // Ảnh tổng quan: summary + DR-010/011 chạy thật + bảng 7 DR-008.
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.1.5');
  await mkdir(shotDir, { recursive: true });
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await page.screenshot({ path: join(shotDir, 'design-review.png') });

  // Lọc theo thiết bị + chi tiết bằng chứng hàng/cột C&E của BC03.
  await page.getByTestId('design-review-filter-equipment').selectOption('BC03');
  await page.getByTestId('design-review-row-DR-008-BC03').click();
  await expect(page.getByTestId('design-review-detail')).toContainText('DR-008');
  await expect(page.getByTestId('design-review-evidence')).toContainText('hàng 11');
  await expect(page.getByTestId('design-review-evidence')).toContainText('cột 10');
  await page.getByTestId('design-review-filter-equipment').selectOption('all');

  // Chấp nhận rủi ro BC03 kèm lý do → file định nghĩa + summary đổi.
  await page.getByTestId('design-review-note').fill('Reset bằng nút cứng ngoài C&E, review tại FAT');
  await page.getByTestId('design-review-accept').click();
  await expect(page.getByTestId('design-review-summary')).toContainText('mở 6');
  await expect(page.getByTestId('design-review-acceptance')).toContainText('nút cứng');
  const acceptanceText = await readFile(join(projectDir, 'tests', 'design-review.yaml'), 'utf8');
  expect(acceptanceText).toContain('rule: DR-008');
  expect(acceptanceText).toContain('equipment: BC03');

  // Ảnh chi tiết finding đã chấp nhận kèm bằng chứng hàng/cột.
  await page.getByTestId('design-review-detail').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(shotDir, 'design-review-detail.png') });

  // Xuất CSV qua nút UI (download thật).
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('design-review-export-csv').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('design-review.csv');

  // Thu hồi → mở lại 7.
  await page.getByTestId('design-review-revoke').click();
  await expect(page.getByTestId('design-review-summary')).toContainText('mở 7');

  const auditRes = await fetch(`${BASE}/api/v1/audit?limit=50`);
  expect(auditRes.ok).toBe(true);
  const auditText = await auditRes.text();
  expect(auditText).toContain('design-review.accepted');
  expect(auditText).toContain('design-review.revoked');
  expect(auditText).toContain('design-review.exported');

  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help}`),
  ).toEqual([]);
});
