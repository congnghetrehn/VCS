// E2E HOTFIX 2026-12-24 (Problems triage §3): dock Problems →
// "Tới nguồn" nhảy đúng màn + ngữ cảnh ?src=&line=.
// - DR-008 (file examples/crusher-sequence/io/CE_matrix.xlsx) →
//   /data/ce kèm src nguyên văn + line hàng C&E.
// - REF-E001 dựng trong bản sao tạm (comms/gateway.yaml tag treo) →
//   /data/refs kèm src, banner refs-source-context, entity thuộc file
//   nguồn lọc + chọn sẵn, bỏ lọc được. Không sửa examples gốc.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Cổng riêng 4188 (4171–4210 đã dùng trừ 4188/4190 — bài học cổng
// dùng chung gây flake toàn suite, xem data-refs-rename.spec.ts).
const PORT = 4188;
const BASE = `http://127.0.0.1:${String(PORT)}`;

let server: ChildProcess | undefined;

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-problems-jump-'));
  const projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, { recursive: true });
  // Diagnostic refs thật: gateway tham chiếu tag không tồn tại →
  // REF-E001 file comms/gateway.yaml (graph quét whitelist comms/;
  // file này không phải comms config của dự án nên không chặn mở).
  await mkdir(join(projectDir, 'comms'), { recursive: true });
  await writeFile(
    join(projectDir, 'comms', 'gateway.yaml'),
    'gateways:\n  - id: GW_E2E\n    tag: KHONG_CO_TAG_E2E\n',
    'utf8',
  );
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
    if (Date.now() > deadline) throw new Error('server e2e problems-jump không lên trong 90s');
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

async function openProblemsDock(page: Page): Promise<void> {
  await page.goto(`${BASE}/p/crusher-sequence/dashboard`);
  await expect(page.getByTestId('shell')).toBeVisible();
  await page.getByTestId('dock-tab-problems').click();
  await expect(page.getByTestId('dock-problems')).toBeVisible();
}

test('Tới nguồn DR-008 → /data/ce kèm src CE_matrix.xlsx + line', async ({ page }) => {
  await openProblemsDock(page);
  const item = page
    .getByTestId('diag-item')
    .filter({ hasText: 'DR-008' })
    .filter({ hasText: 'CE_matrix.xlsx' })
    .first();
  await expect(item).toBeVisible();
  await item.getByTestId('diag-jump').click();
  await expect(page).toHaveURL(
    /\/p\/crusher-sequence\/data\/ce\?src=examples%2Fcrusher-sequence%2Fio%2FCE_matrix\.xlsx&line=\d+$/,
  );
  await expect(page.getByTestId('shell')).toBeVisible();
});

test('Tới nguồn REF-E001 comms → /data/refs lọc + chọn sẵn entity file nguồn', async ({ page }) => {
  await openProblemsDock(page);
  const item = page
    .getByTestId('diag-item')
    .filter({ hasText: 'REF-E001' })
    .filter({ hasText: 'KHONG_CO_TAG_E2E' })
    .first();
  await expect(item).toBeVisible();
  await item.getByTestId('diag-jump').click();
  await expect(page).toHaveURL(
    /\/p\/crusher-sequence\/data\/refs\?src=comms%2Fgateway\.yaml&line=3$/,
  );
  await expect(page.getByTestId('data-refs-view')).toBeVisible();
  const banner = page.getByTestId('refs-source-context');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('comms/gateway.yaml:3');
  // Lọc sẵn: chỉ entity định nghĩa trong comms/gateway.yaml (duy nhất
  // gateway GW_E2E; tag treo KHONG_CO_TAG_E2E không phải entity) và
  // GW_E2E được chọn sẵn (impact hiện where-used).
  await expect(page.getByTestId('refs-entity-gateway-GW_E2E')).toBeVisible();
  await expect(page.getByTestId('refs-count')).toContainText(/^1 \//);
  // Impact chỉ hiện khi có entity chọn sẵn; used-by rỗng đúng nghĩa
  // (không gì tham chiếu GW_E2E, nó tham chiếu tag treo) nên chỉ
  // assert gắn DOM, không assert visible của <ul> rỗng.
  await expect(page.getByTestId('refs-impact')).toBeVisible();
  await expect(page.getByTestId('refs-impact')).toContainText('GW_E2E');
  await expect(page.getByTestId('refs-used-by')).toBeAttached();

  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help}`),
  ).toEqual([]);

  // Bỏ lọc: banner biến mất, danh sách entity đầy đủ trở lại.
  await page.getByTestId('refs-source-clear').click();
  await expect(page.getByTestId('refs-source-context')).toHaveCount(0);
  await expect(page.getByTestId('refs-count')).not.toContainText(/^1 \//);
});
