// E2E P6.3.5: dashboard/gate/runs/compare/V5 trên bản sao crusher —
// Run gate xanh persist → sửa test đỏ gate block fail → waiver waived
// → thu hồi đỏ lại → compare newFail → axe 0 serious/critical → ảnh
// acceptance. Không sửa examples gốc (bản sao tmp).
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4192 (4191 builder).
const PORT = 4192;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const servers: ChildProcess[] = [];
let projectDir = '';

const SMOKE_PASS = `suite: smoke-manual
tests:
  - id: SMOKE-1
    title: "Smoke AF01 không tự chạy"
    tags: [smoke]
    requirement: []
    isolation: baseline
    setup:
      - set: { ESTOP_OK: true }
    steps:
      - expect:
        - never: $AF01.runFb == true
          for: 500
          message: "AF01 không tự khởi động"
`;
const SMOKE_FAIL = SMOKE_PASS.replace(
  'never: $AF01.runFb == true\n          for: 500',
  'within: 500\n          assert: $AF01.runFb == true',
);

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-verify-runs-'));
  projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, {
    recursive: true,
    // .vcs là DB/evidence cục bộ (unit/CLI persist vào examples):
    // copy kèm làm e2e phụ thuộc thứ tự chạy (gate độc lập P6.3.5).
    filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
  });
  await rm(join(projectDir, '.vcs'), { recursive: true, force: true });
  await mkdir(join(projectDir, 'tests', 'manual'), { recursive: true });
  await mkdir(join(projectDir, 'verify'), { recursive: true });
  await writeFile(join(projectDir, 'tests', 'manual', 'smoke.test.yaml'), SMOKE_PASS, 'utf8');
  await writeFile(
    join(projectDir, 'verify', 'sets.yaml'),
    'schemaVersion: 1\nsets:\n  - id: smoke\n    tagsAny: [smoke]\n',
    'utf8',
  );
  await writeFile(
    join(projectDir, 'verify', 'verify.yaml'),
    'schemaVersion: 1\ncoverage:\n  thresholds: {}\n  gate:\n    mode: block\n    requiredSets: [smoke]\n',
    'utf8',
  );
  const server = spawn(
    join(process.cwd(), 'node_modules', '.bin', 'tsx'),
    ['apps/cli/src/index.ts', 'serve', projectDir, '--port', String(PORT), '--no-comms'],
    { cwd: process.cwd(), stdio: 'pipe', detached: true },
  );
  servers.push(server);
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const res = await fetch(`${BASE}/api/v1/env/health`);
      if (res.ok) break;
    } catch {
      // Server chưa lên.
    }
    if (Date.now() > deadline) throw new Error('server e2e verify-runs không lên trong 90s');
    await new Promise((r) => setTimeout(r, 500));
  }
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
});

test('gate xanh → đỏ block → waiver waived → thu hồi đỏ; runs/compare/V5 P6.3.5', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.3.5');
  await mkdir(shotDir, { recursive: true });
  page.on('dialog', (dialog) => {
    void dialog.accept('e2e thu hồi waiver');
  });

  // Dashboard + Run gate xanh.
  await page.goto(`${BASE}/p/crusher-sequence/verify/dashboard`);
  await expect(page.getByTestId('verify-dashboard-view')).toBeVisible();
  await page.getByTestId('verify-dashboard-run-gate').click();
  await expect(page.getByTestId('verify-dashboard-gate')).toContainText('pass', {
    timeout: 90_000,
  });
  // P6.3.12: trend mutation thật thay noData — fixture này chưa có
  // run mutation done nên hiện chưa có dữ liệu tường minh.
  await expect(page.getByTestId('verify-dashboard-mutation')).toContainText(
    'chưa có dữ liệu',
  );
  await page.screenshot({ path: join(shotDir, '01-dashboard-gate-pass.png'), fullPage: true });

  // Runs list persist + chi tiết.
  await page.goto(`${BASE}/p/crusher-sequence/verify/runs`);
  await expect(page.getByTestId('verify-runs-table')).toContainText('smoke');
  await page.screenshot({ path: join(shotDir, '02-runs-list.png'), fullPage: true });
  await page
    .getByTestId('verify-runs-table')
    .getByRole('button', { name: /Mở|Open/ })
    .first()
    .click();
  await expect(page.getByTestId('verify-run-detail-tests')).toContainText('SMOKE-1');
  await expect(page.getByTestId('verify-run-detail-expectations')).toContainText('pass');
  await page.screenshot({ path: join(shotDir, '03-run-detail.png'), fullPage: true });

  // Sửa test đỏ → gate block fail nêu SMOKE-1.
  await writeFile(join(projectDir, 'tests', 'manual', 'smoke.test.yaml'), SMOKE_FAIL, 'utf8');
  await page.goto(`${BASE}/p/crusher-sequence/verify/dashboard`);
  await page.getByTestId('verify-dashboard-run-gate').click();
  await expect(page.getByTestId('verify-dashboard-gate')).toContainText('fail', {
    timeout: 90_000,
  });
  await expect(page.getByTestId('verify-dashboard-gate')).toContainText('SMOKE-1');
  await page.screenshot({ path: join(shotDir, '04-dashboard-gate-fail.png'), fullPage: true });

  // Waiver set smoke → waived.
  await page.getByTestId('verify-waiver-key').fill('smoke');
  await page.getByTestId('verify-waiver-reason').fill('e2e waiver có hạn');
  await page.getByTestId('verify-waiver-create').click();
  await expect(page.getByTestId('verify-dashboard-waiver-list')).toContainText('smoke');
  await page.getByTestId('verify-dashboard-evaluate').click();
  await expect(page.getByTestId('verify-dashboard-gate')).toContainText('waived', {
    timeout: 30_000,
  });
  await page.screenshot({ path: join(shotDir, '05-dashboard-waived.png'), fullPage: true });

  // Thu hồi → đỏ lại.
  await page
    .getByTestId('verify-dashboard-waiver-list')
    .getByRole('button', { name: /Thu hồi|Revoke/ })
    .click();
  await expect(page.getByTestId('verify-dashboard-waiver-list')).toContainText(
    /hết hạn|expired/,
  );
  await page.getByTestId('verify-dashboard-evaluate').click();
  await expect(page.getByTestId('verify-dashboard-gate')).toContainText('fail', {
    timeout: 30_000,
  });

  // Compare hai run gần nhất: newFail.
  await page.goto(`${BASE}/p/crusher-sequence/verify/runs`);
  const boxes = page.getByTestId('verify-runs-table').locator('input[type="checkbox"]');
  await boxes.nth(1).check();
  await boxes.nth(0).check();
  await page.getByTestId('verify-runs-compare').click();
  await expect(page.getByTestId('verify-compare-counts')).toContainText('newFail: 1', {
    timeout: 30_000,
  });
  await page.screenshot({ path: join(shotDir, '06-compare.png'), fullPage: true });

  // V5 tests: kết quả gần nhất FAIL.
  await page.goto(`${BASE}/p/crusher-sequence/verify/tests`);
  await expect(page.getByTestId('verify-tests-table')).toContainText('SMOKE-1');
  await expect(page.getByTestId('verify-tests-table')).toContainText('FAIL');
  await page.screenshot({ path: join(shotDir, '07-tests-v5.png'), fullPage: true });

  // Axe dashboard.
  await page.goto(`${BASE}/p/crusher-sequence/verify/dashboard`);
  await expect(page.getByTestId('verify-dashboard-view')).toBeVisible();
  const axe = await new AxeBuilder({ page }).exclude('[data-testid="shell-inspector"]').analyze();
  const serious = axe.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(serious).toEqual([]);
});
