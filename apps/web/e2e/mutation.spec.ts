// E2E P6.3.12: mutation V11 (crusher thật) → liệt kê 155 mutant →
// chạy mẫu 100 seed 1 qua UI (worker process riêng, baseline 100%
// PASS) → hai score kèm mẫu số → phân loại mutant sống equivalent
// qua UI → trend score thật → báo cáo HTML + gói ZIP verify đạt
// qua API → axe 0 serious/critical.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4199 (4198 equivalence, 4197 loopcheck).
const PORT = 4199;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const servers: ChildProcess[] = [];
let projectDir = '';

async function api<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = (await res.json()) as T;
  if (!res.ok) throw new Error(`${path} ${String(res.status)}: ${JSON.stringify(json)}`);
  return json;
}

test.beforeAll(async () => {
  test.setTimeout(600_000);
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-mutation-'));
  projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, {
    recursive: true,
    filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
  });
  await rm(join(projectDir, '.vcs'), { recursive: true, force: true });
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
    if (Date.now() > deadline) throw new Error('server e2e mutation không lên trong 90s');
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

test('mutation V11: liệt kê 155 → mẫu 100 seed 1 → phân loại alive → trend → báo cáo + gói verify', async ({
  page,
}) => {
  // Mẫu 100 = 101 lượt worker process riêng chạy trọn suite crusher;
  // máy chia sẻ CPU (VM 1,5 CPU) đo thật >480s nên trần chờ phải rộng
  // hơn thời gian chạy thật, không hạ mẫu.
  test.setTimeout(1_200_000);
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.3.12');
  await mkdir(shotDir, { recursive: true });

  await page.goto(`${BASE}/p/crusher-sequence/verify/mutation`);
  await expect(page.getByTestId('mut-view')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('mut-total')).toContainText('155');
  await expect(page.getByTestId('mut-controllers')).toContainText('PLC1');
  await page.screenshot({ path: join(shotDir, '01-list.png'), fullPage: true });

  // Cấu hình mẫu 100 seed 1 (mặc định) + chạy qua UI.
  await expect(page.getByTestId('mut-sample')).toHaveValue('100');
  await expect(page.getByTestId('mut-seed')).toHaveValue('1');
  await page.getByTestId('mut-run').click();
  await expect(page.getByTestId('mut-score')).toBeVisible({ timeout: 1_020_000 });
  await expect(page.getByTestId('mut-score')).toContainText('/100');
  await expect(page.getByTestId('mut-baseline')).toContainText('PASS');
  await page.screenshot({ path: join(shotDir, '02-results.png'), fullPage: true });

  // Đối chiếu API: 100 kết quả, mẫu seed 1 chứa mutant sống đã biết.
  const runs = await api<{ items: Array<{ id: string; status: string }> }>(
    '/api/v1/verify/mutation/runs',
  );
  expect(runs.items).toHaveLength(1);
  expect(runs.items[0]?.status).toBe('done');
  const runId = runs.items[0]?.id as string;
  const detail = await api<{
    results: Array<{ id: string; status: string }>;
    score: { killed: number; rawDenominator: number; classifiedDenominator: number };
  }>(`/api/v1/verify/mutation/runs/${runId}`);
  expect(detail.results).toHaveLength(100);
  expect(detail.score.rawDenominator).toBe(100);
  const alive = detail.results.find((r) => r.id === 'M-ORD-OB1-87-1');
  expect(alive?.status).toBe('alive');

  // Phân loại mutant sống equivalent qua UI (diff splice hiện).
  await page.getByTestId('mut-filter-status').selectOption('alive');
  await page.getByTestId('mut-select-M-ORD-OB1-87-1').click();
  await expect(page.getByTestId('mut-diff')).toContainText('M-ORD-OB1-87-1');
  await page.getByTestId('mut-classify-kind').selectOption('equivalent');
  await page
    .getByTestId('mut-classify-reason')
    .fill('Hoán đổi 2 gán output độc lập AF01_RUN_CMD/FAULT_AF01');
  await page.getByTestId('mut-classify-save').click();
  await expect(page.getByTestId('mut-score')).toContainText('/99', {
    timeout: 60_000,
  });
  await page.screenshot({ path: join(shotDir, '03-classified.png'), fullPage: true });

  // Trend score thật qua API + dashboard.
  const trend = await api<{
    latest?: { runId: string; classifiedDenominator: number };
  }>('/api/v1/verify/mutation/trend');
  expect(trend.latest?.runId).toBe(runId);
  expect(trend.latest?.classifiedDenominator).toBe(99);
  await expect(page.getByTestId('mut-trend')).toContainText('/99');

  // Báo cáo HTML tải thật + gói ZIP verify đạt qua API.
  const [reportDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 60_000 }),
    page.getByTestId('mut-report-html').click(),
  ]);
  const reportPath = await reportDownload.path();
  expect(reportPath).toBeTruthy();
  const reportHtml = await readFile(reportPath, 'utf8');
  expect(reportHtml).toContain('M-ORD-OB1-87-1');

  const [packageDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 60_000 }),
    page.getByTestId('mut-package').click(),
  ]);
  const packagePath = await packageDownload.path();
  expect(packagePath).toBeTruthy();
  const zipBytes = await readFile(packagePath);
  const verifyRes = await fetch(`${BASE}/api/v1/packages/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: 'mutation.zip',
      contentBase64: zipBytes.toString('base64'),
    }),
  });
  const verified = (await verifyRes.json()) as { ok: boolean; exitCode: number };
  expect(verifyRes.ok).toBe(true);
  expect(verified.ok).toBe(true);
  expect(verified.exitCode).toBe(0);

  const axe = await new AxeBuilder({ page })
    .exclude('[data-testid="shell-inspector"]')
    .analyze();
  expect(
    axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
  ).toEqual([]);
});
