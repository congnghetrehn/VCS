// P3.8 e2e (M3 §12.4 #9 + 4 hồi quy màn hình).
// Full-flow trên bản sao demo crusher-sequence, server riêng cổng riêng
// (mẫu G2): import C&E → review bindings → generate → run → matrix /
// charts → build report. Ma trận thật: effect E-01..E-09 (E-02 = Stop
// CR01); CE-008 → E-02 ●5 delay 5000 ms (Bảng 2); CE-001 chỉ có 1 ô
// (E-01 Stop AF01). Chạy từ repo root: `pnpm test:e2e` (web dist build
// trước theo ensure-web-dist / CI `pnpm build`).

import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const PORT = 4174;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const ROOT = process.cwd();
const DEMO = join(ROOT, 'examples', 'crusher-sequence');
const XLSX = join(DEMO, 'io', 'CE_matrix.xlsx');

let server: ChildProcess | undefined;
let projectDir = '';

async function waitForHealth(timeoutMs = 30_000): Promise<void> {
  const start = Date.now();
  for (;;) {
    try {
      const res = await fetch(`${BASE}/api/v1/env/health`);
      if (res.ok) return;
    } catch {
      // Chưa lên — thử lại.
    }
    if (Date.now() - start > timeoutMs) throw new Error('server p38 không lên');
    await new Promise((r) => setTimeout(r, 200));
  }
}

test.beforeAll(async () => {
  projectDir = await mkdtemp(join(tmpdir(), 'vcs-p38-e2e-'));
  await cp(DEMO, projectDir, { recursive: true });
  server = spawn('pnpm', ['vcs', 'serve', projectDir, '--port', String(PORT)], {
    cwd: ROOT,
    stdio: 'ignore',
    detached: true,
  });
  await waitForHealth();
});

test.afterAll(async () => {
  if (server !== undefined && server.pid !== undefined) {
    process.kill(-server.pid, 'SIGTERM');
    server = undefined;
  }
  await rm(projectDir, { recursive: true, force: true });
});

test.beforeEach(async ({ page }) => {
  await page.goto(`${BASE}/legacy/tags`);
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');
});

test('full-flow §12.4 #9: import → bindings → generate → run → matrix → report', async ({
  page,
}) => {
  test.setTimeout(120_000);
  // C&E view: ma trận 70 ô, chưa chạy → NOT_RUN.
  await page.getByTestId('nav-ce').click();
  await expect(page.getByTestId('ce-matrix')).toBeVisible();
  await expect(page.getByTestId('ce-summary')).toContainText('70 NOT_RUN');
  // Import file C&E rồi commit.
  await page.getByTestId('ce-import-file').setInputFiles(XLSX);
  await page.getByTestId('ce-import-upload').click();
  await expect(page.getByTestId('ce-import-commit')).toBeVisible();
  await page.getByTestId('ce-import-commit').click();
  await expect(page.getByTestId('ce-summary')).toContainText('70 NOT_RUN');
  // Review bindings: gợi ý + áp dụng.
  await page.getByTestId('ce-show-bindings').click();
  await expect(page.getByTestId('bindings-editor')).toBeVisible();
  await page.getByTestId('bindings-suggest').click();
  await expect(page.getByTestId('bindings-suggest-count')).toBeVisible();
  await page.getByTestId('bindings-apply').click();
  await expect(page.getByTestId('bindings-editor')).toContainText('Đã áp dụng');
  // Generate test từ ma trận.
  await page.getByTestId('ce-generate').click();
  await expect(page.getByTestId('ce-generate-result')).toContainText('26 test · 0 unbound');
  // Chạy demo suite trong Test Center.
  await page.getByTestId('nav-test').click();
  await page.getByTestId('test-run').click();
  await expect(page.getByTestId('test-row-CE-001')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('test-summary')).toContainText('114 test — PASS 114');
  await expect(page.locator('[data-testid^="test-row-"]')).toHaveCount(114);
  // Build báo cáo FAT + mở preview ở trang mới.
  await page.getByTestId('test-report').click();
  const link = page.getByTestId('test-report-link');
  await expect(link).toBeVisible();
  const href = await link.getAttribute('href');
  expect(href).toMatch(/\/api\/v1\/test\/report\//);
  const reportPage = await page.context().newPage();
  await reportPage.goto(`${BASE}${href ?? ''}`);
  await expect(reportPage.locator('h1')).toContainText('FAT');
  await reportPage.close();
  // Matrix sau chạy: 70 ô PASS.
  await page.getByTestId('nav-ce').click();
  await expect(page.getByTestId('ce-summary')).toContainText('70 PASS');
  // Bảng 2: click ô CE-008 → E-02 (Stop CR01, ●5, delay 5 s) → mở test.
  await page.getByTestId('ce-cell-CE-008-E-02').click();
  const detail = page.getByTestId('ce-cell-detail');
  await expect(detail).toBeVisible();
  await expect(detail).toContainText('5 s');
  await page.getByTestId('ce-open-in-test').click();
  await expect(page.getByTestId('test-row-CE-008')).toBeVisible();
  // Lọc "CE-008" khớp 3 test: CE-008 + CE-008_inhibit_CR01 +
  // CE-008_inhibit_CR01_control.
  await expect(page.locator('[data-testid^="test-row-"]')).toHaveCount(3);
});

test('Test Center: chạy demo → 114 test, tự mở chi tiết test đầu (B66)', async ({ page }) => {
  test.setTimeout(120_000);
  await page.getByTestId('nav-test').click();
  await page.getByTestId('test-run').click();
  await expect(page.getByTestId('test-row-CE-001')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('test-summary')).toContainText('PASS 114');
  await expect(page.getByTestId('test-detail')).toBeVisible();
  await expect(page.getByTestId('test-detail')).toContainText('CE-001');
});

test('C&E view: click ô → chi tiết + NOT_RUN khi chưa chạy (B71)', async ({ page }) => {
  await page.getByTestId('nav-ce').click();
  await expect(page.getByTestId('ce-matrix')).toBeVisible();
  await page.getByTestId('ce-cell-CE-001-E-01').click();
  const detail = page.getByTestId('ce-cell-detail');
  await expect(detail).toBeVisible();
  await expect(detail).toContainText('CE-001');
  await expect(detail).toContainText('NOT_RUN');
});

test('Bindings editor: lưu bindings hợp lệ → đã lưu (B72)', async ({ page }) => {
  await page.getByTestId('nav-ce').click();
  await page.getByTestId('ce-show-bindings').click();
  await expect(page.getByTestId('bindings-editor')).toBeVisible();
  await page.getByTestId('bindings-save').click();
  await expect(page.getByTestId('bindings-editor')).toContainText('Đã lưu bindings.yaml');
});

test('YAML editor: YAML hợp lệ → hợp lệ; YAML sai → chưa hợp lệ (B75)', async ({ page }) => {
  test.setTimeout(60_000);
  await page.getByTestId('nav-ce').click();
  await page.getByTestId('ce-show-bindings').click();
  await expect(page.locator('[data-testid="yaml-monaco"] .monaco-editor')).toBeVisible({
    timeout: 15_000,
  });
  // Bindings đang tải sẵn hợp lệ → debounce validate báo hợp lệ.
  await expect(page.getByTestId('yaml-diagnostics')).toContainText('hợp lệ', { timeout: 15_000 });
  // Gõ YAML sai → validate qua server báo chưa hợp lệ.
  await page.locator('[data-testid="yaml-monaco"]').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('causes: [không phải map]\n');
  await expect(page.getByTestId('yaml-diagnostics')).toContainText('chưa hợp lệ', {
    timeout: 15_000,
  });
});
