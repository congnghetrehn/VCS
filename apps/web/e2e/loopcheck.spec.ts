// E2E GP4 P6.3.10: F5 loop-check tablet (crusher thật, fixture
// tổng hợp X-009) → sinh checklist 63 dòng/0 UNBOUND → phiên +
// baseline → nhập điểm kiểm CT01 pass → lệch fail + punch → bulk
// tick+confirm → báo cáo loopcheck → axe 0 serious/critical.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4197 (4196 reports package).
const PORT = 4197;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const servers: ChildProcess[] = [];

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

async function pollJob(jobId: string): Promise<void> {
  const deadline = Date.now() + 120_000;
  for (;;) {
    const body = await api<{ job: { state: string } }>(`/api/v1/jobs/${jobId}/result`);
    if (body.job.state === 'done') return;
    if (['error', 'cancelled'].includes(body.job.state)) {
      throw new Error(`job ${jobId} ${body.job.state}`);
    }
    if (Date.now() > deadline) throw new Error(`job ${jobId} không xong`);
    await new Promise((r) => setTimeout(r, 300));
  }
}

test.beforeAll(async () => {
  test.setTimeout(300_000);
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-loopcheck-'));
  const projectDir = join(root, 'crusher-sequence');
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
    if (Date.now() > deadline) throw new Error('server e2e loopcheck không lên trong 90s');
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

test('GP4 F5 loop-check tablet: sinh → phiên → điểm kiểm → fail/punch → bulk → báo cáo P6.3.10', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1024, height: 768 });
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.3.10');
  await mkdir(shotDir, { recursive: true });

  await page.goto(`${BASE}/p/crusher-sequence/fat/loopcheck`);
  await expect(page.getByTestId('loop-generate-preview')).toBeVisible();

  // Sinh checklist: preview 63 dòng/0 UNBOUND (AF01 scaling % đã khai) rồi commit.
  await page.getByTestId('loop-generate-id').fill('LOOP-E2E');
  await page.getByTestId('loop-generate-title').fill('Loop check crusher e2e');
  await page.getByTestId('loop-generate-preview').click();
  await expect(page.locator('body')).toContainText('63', { timeout: 30_000 });
  await expect(page.locator('body')).toContainText('0 UNBOUND');
  await page.getByTestId('loop-generate-commit').click();
  await expect(page.getByTestId('loop-procedure-select')).toHaveValue('LOOP-E2E', {
    timeout: 30_000,
  });

  // Tạo phiên draft → gate + baseline qua API → ready/running trên UI.
  await page.getByTestId('loop-create-session').click();
  await expect(page.getByTestId('loop-ready')).toBeVisible({ timeout: 30_000 });
  const gate = await api<{ jobId: string }>('/api/v1/verify/gate/run', {});
  await pollJob(gate.jobId);
  const baseline = await api<{ id: string }>('/api/v1/baselines', { label: 'B-E2E-310' });
  await page.getByTestId('loop-baseline').fill(baseline.id);
  await page.getByTestId('loop-ready').click();
  await expect(page.getByTestId('loop-running')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('loop-running').click();
  await expect(page.getByTestId('loop-row-LC-CT01')).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: join(shotDir, '01-f5-tablet.png'), fullPage: true });

  // Lọc AI + nhập điểm kiểm CT01 (0/101/200 A, dung sai 1% span = 2A).
  await page.getByTestId('loop-filter-kind').selectOption('AI');
  await page.getByTestId('loop-row-LC-CT01').getByRole('button').first().click();
  await page.getByTestId('loop-measured-pct0').fill('0');
  await page.getByTestId('loop-measured-pct50').fill('101');
  await page.getByTestId('loop-measured-pct100').fill('200');
  await page.getByTestId('loop-submit').click();
  await expect(page.getByTestId('loop-row-LC-CT01')).toContainText('pass', { timeout: 30_000 });

  // Lệch fail bắt buộc punch: CT01 ghi lại 150A ở 50% + punch.
  await page.getByTestId('loop-measured-pct50').fill('150');
  await page.getByTestId('loop-punch-title').fill('CT01 lệch 50% e2e');
  await page.getByTestId('loop-submit').click();
  await expect(page.getByTestId('loop-row-LC-CT01')).toContainText('fail', { timeout: 30_000 });
  await page.screenshot({ path: join(shotDir, '02-f5-fail-punch.png'), fullPage: true });

  // Bulk: tick một dòng DI + xác nhận tường minh.
  await page.getByTestId('loop-filter-kind').selectOption('DI');
  const firstTick = page.locator('[data-testid^="loop-tick-"]').first();
  await firstTick.check();
  await page.getByTestId('loop-bulk-confirm').check();
  await page.getByTestId('loop-bulk-submit').click();
  await expect(page.locator('body')).toContainText('pass 1', { timeout: 30_000 });

  // Báo cáo loopcheck ở F6.
  const sessions = await api<{ items: Array<{ id: string; kind: string }> }>(
    '/api/v1/fat/sessions',
  );
  const loopSession = sessions.items.find((s) => s.kind === 'loopcheck');
  expect(loopSession).toBeDefined();
  await page.goto(`${BASE}/p/crusher-sequence/reports`);
  await expect(page.getByTestId('reports-kind')).toBeVisible();
  await page.getByTestId('reports-kind').selectOption('loopcheck');
  await page.getByTestId('reports-source').selectOption(loopSession?.id as string);
  await page.getByTestId('reports-preview-btn').click();
  const frame = page.frameLocator('[data-testid="reports-preview-frame"]');
  await expect(frame.locator('body')).toContainText('CT01', { timeout: 30_000 });
  await expect(frame.locator('body')).toContainText('manual-entry');
  await page.screenshot({ path: join(shotDir, '03-loopcheck-report.png'), fullPage: true });

  const axe = await new AxeBuilder({ page })
    .exclude('[data-testid="shell-inspector"]')
    .analyze();
  expect(
    axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
  ).toEqual([]);
});
