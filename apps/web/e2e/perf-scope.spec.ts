// Perf scope 8 tín hiệu (P6.2.3) — CHẠY TAY, không vào CI:
// VCS_RUN_PERF=1 npx playwright test perf-scope. Crusher thật, chạy
// sim 10× một lúc, thêm 8 tín hiệu (bool+analog nhiều trục), đo thời
// gian tới chart + FPS rAF 3 s khi sống, in số thật.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const PORT = 4183;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let server: ChildProcess | undefined;

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const root = await mkdtemp(join(tmpdir(), 'vcs-perf-scope-'));
  const projectDir = join(root, 'crusher-sequence');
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
    if (Date.now() > deadline) throw new Error('server perf-scope không lên trong 90s');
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

test('perf scope 8 tín hiệu crusher sống 10x', async ({ page }) => {
  await page.goto(`${BASE}/p/crusher-sequence/run/overview`);
  await expect(page.getByTestId('run-overview-view')).toBeVisible();
  await page.getByTestId('run-timescale').selectOption('10');
  await page.getByTestId('run-btn-run').click();
  await page.waitForTimeout(3000);

  await page.getByTestId('run-tab-scope').click();
  await expect(page.getByTestId('run-scope-view')).toBeVisible();
  const tags = [
    'ESTOP_OK', 'CR01_OVL_OK', 'CT01', 'TT01',
    'AF01_SPEED_FB', 'LSH01', 'BC01_RUN_FB', 'CR01_RUN_FB',
  ];
  const started = Date.now();
  for (const tag of tags) {
    await page.getByTestId('scope-add-signal').fill(tag);
    await page.getByTestId('scope-add-signal-btn').click();
    await expect(page.getByTestId(`scope-signal-${tag}`)).toBeVisible();
  }
  await expect(page.getByTestId('scope-signal-count')).toHaveText('8/16');
  await expect(page.getByTestId('scope-chart-wrap')).toBeVisible();
  const chartMs = Date.now() - started;

  const fps = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let frames = 0;
        const t0 = performance.now();
        const tick = (): void => {
          frames += 1;
          if (performance.now() - t0 < 3000) requestAnimationFrame(tick);
          else resolve(frames / ((performance.now() - t0) / 1000));
        };
        requestAnimationFrame(tick);
      }),
  );
  console.log(
    `perf-scope: 8 tín hiệu, thêm+vẽ ${String(chartMs)} ms, FPS sống ${fps.toFixed(1)}`,
  );
  expect(fps).toBeGreaterThan(10);
});
