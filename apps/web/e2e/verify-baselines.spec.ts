// E2E P6.3.6: V10 baseline/audit trên bản sao crusher — Run gate
// xanh → tạo+khóa baseline → banner sạch → sửa tệp dirty nêu tệp →
// gate lại + baseline 2 → compare test ảnh hưởng → witness chỉ-đọc
// audit baseline.created → axe 0 serious/critical → ảnh acceptance.
// Không sửa examples gốc (bản sao tmp).
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, scryptSync } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Cổng riêng 4193 (4192 runs/gate).
const PORT = 4193;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const servers: ChildProcess[] = [];
let projectDir = '';
let witnessToken = '';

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

function hashToken(token: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(token, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${derived.toString('base64')}`;
}

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-verify-baselines-'));
  projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, {
    recursive: true,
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
  // Token witness ở workspace.yaml thư mục cha (Q3 chỉ-đọc audit).
  witnessToken = `vcs_witness_${randomBytes(32).toString('hex')}`;
  await writeFile(
    join(root, 'workspace.yaml'),
    `schemaVersion: 1\nprojects: {}\nauth:\n  tokens:\n    witness: "${hashToken(witnessToken)}"\n`,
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
    if (Date.now() > deadline) throw new Error('server e2e verify-baselines không lên trong 90s');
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

// Chạy gate và chờ job MỚI xong thật: chữ "pass" của gate trước còn
// trên dashboard nên chỉ chờ text sẽ qua ngay, tạo baseline bằng gate
// run cũ (hash lệch cây dirty → VF-E018, gate P6.4.3 bắt ở CI e2e).
async function runGateAndWait(page: Page): Promise<void> {
  const done = page.waitForResponse(
    async (resp) => {
      if (!resp.url().includes('/api/v1/jobs/') || !resp.url().endsWith('/result')) return false;
      const body = (await resp.json().catch(() => null)) as { job?: { state?: string } } | null;
      return body?.job?.state === 'done';
    },
    { timeout: 120_000 },
  );
  await page.getByTestId('verify-dashboard-run-gate').click();
  await done;
  await expect(page.getByTestId('verify-dashboard-run-gate')).toBeEnabled();
  await expect(page.getByTestId('verify-dashboard-gate')).toContainText('pass', {
    timeout: 90_000,
  });
}

test('gate xanh → tạo khóa → banner sạch → sửa dirty → compare → witness audit P6.3.6', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.3.6');
  await mkdir(shotDir, { recursive: true });

  // Run gate xanh từ dashboard.
  await page.goto(`${BASE}/p/crusher-sequence/verify/dashboard`);
  await expect(page.getByTestId('verify-dashboard-view')).toBeVisible();
  await runGateAndWait(page);

  // V10: preview đủ điều kiện → tạo+khóa B-001 → banner sạch.
  await page.goto(`${BASE}/p/crusher-sequence/verify/baselines`);
  await expect(page.getByTestId('baseline-empty')).toBeVisible();
  await page.getByTestId('baseline-label').fill('B-001');
  await page.getByTestId('baseline-preview').click();
  await expect(page.getByTestId('baseline-preview-panel')).toContainText(/pass/);
  await page.screenshot({ path: join(shotDir, '01-baselines-preview.png'), fullPage: true });
  await page.getByTestId('baseline-create').click();
  await expect(page.getByTestId('baseline-notice')).toContainText('B-001');
  await expect(page.getByTestId('baseline-row-B-001')).toContainText('pass');
  await expect(page.getByTestId('baseline-banner-clean')).toContainText('B-001');
  await page.screenshot({ path: join(shotDir, '02-baseline-locked-clean.png'), fullPage: true });

  // Sửa tệp định nghĩa → banner dirty nêu tệp (toàn ứng dụng).
  const smokePath = join(projectDir, 'tests', 'manual', 'smoke.test.yaml');
  await writeFile(smokePath, `${await readFile(smokePath, 'utf8')}# đổi sau baseline\n`, 'utf8');
  await page.goto(`${BASE}/p/crusher-sequence/verify/dashboard`);
  await expect(page.getByTestId('baseline-banner-dirty')).toContainText(
    'tests/manual/smoke.test.yaml',
    { timeout: 30_000 },
  );
  await expect(page.getByTestId('verify-dashboard-baseline')).toContainText('B-001');
  await page.screenshot({ path: join(shotDir, '03-dirty-banner.png'), fullPage: true });

  // Gate lại + baseline B-002 supersede → compare test ảnh hưởng.
  await runGateAndWait(page);
  await page.goto(`${BASE}/p/crusher-sequence/verify/baselines`);
  await page.getByTestId('baseline-label').fill('B-002');
  await page.getByTestId('baseline-create').click();
  await expect(page.getByTestId('baseline-row-B-002')).toBeVisible();
  await page
    .getByTestId('baseline-row-B-001')
    .locator('input[type="checkbox"]')
    .check();
  await page
    .getByTestId('baseline-row-B-002')
    .locator('input[type="checkbox"]')
    .check();
  await page.getByTestId('baseline-compare').click();
  await expect(page.getByTestId('baseline-compare-panel')).toContainText(
    'tests/manual/smoke.test.yaml',
  );
  await expect(page.getByTestId('baseline-affected-tests')).toContainText('SMOKE-1');
  await page.screenshot({ path: join(shotDir, '04-baseline-compare.png'), fullPage: true });

  // Witness chỉ-đọc: audit baseline.created, không form tạo baseline.
  await page.evaluate((token) => {
    window.sessionStorage.setItem('vcs.roleToken', token);
    window.sessionStorage.setItem('vcs.actor', 'witness-e2e');
  }, witnessToken);
  await page.goto(`${BASE}/p/crusher-sequence/audit`);
  await page.getByTestId('audit-filter-action').fill('baseline.created');
  await page.getByTestId('audit-apply').click();
  await expect(page.getByTestId('audit-row-baseline.created').first()).toContainText(
    'baseline.created',
    { timeout: 30_000 },
  );
  await page.screenshot({ path: join(shotDir, '05-witness-audit.png'), fullPage: true });
  await page.goto(`${BASE}/p/crusher-sequence/verify/baselines`);
  await expect(page.getByTestId('baseline-row-B-002')).toBeVisible();
  await expect(page.getByTestId('baseline-create')).toHaveCount(0);

  // Axe V10 (witness).
  const axe = await new AxeBuilder({ page })
    .exclude('[data-testid="shell-inspector"]')
    .analyze();
  const serious = axe.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(serious).toEqual([]);
});
