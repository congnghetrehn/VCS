// E2E P6.2.4: faults/events/snapshots/controller trên crusher —
// tiêm lỗi có lịch after+duration thấy pending/đếm ngược, step tới
// active, clear; preset; manual quick; series-csv disabled RUN-W001;
// events lọc fault/equipment + đổi trục + xuất CSV/JSON; snapshot tạo
// → step → restore về mốc cũ; controller builtin stop/run; audit; axe
// 0 serious/critical; ảnh acceptance. Không sửa examples gốc.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Cổng riêng 4184 (4182 run-console, 4183 perf-scope).
const PORT = 4184;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let server: ChildProcess | undefined;

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-run-faults-'));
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
    if (Date.now() > deadline) throw new Error('server e2e run-faults không lên trong 90s');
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

async function stepFromOverview(page: Page, steps: number): Promise<void> {
  await page.getByTestId('run-tab-overview').click();
  await expect(page.getByTestId('run-overview-view')).toBeVisible();
  await page.getByTestId('run-step-count').fill(String(steps));
  await page.getByTestId('run-btn-step').click();
  await page.waitForTimeout(400);
}

test('faults/events/snapshots/controller crusher P6.2.4', async ({ page }) => {
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.2.4');
  await mkdir(shotDir, { recursive: true });
  page.on('dialog', (dialog) => { void dialog.accept(); });

  await page.goto(`${BASE}/p/crusher-sequence/run/overview`);
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('run-overview-view')).toBeVisible();
  await stepFromOverview(page, 10);

  // Faults: CR01 overload lịch after 1000ms + duration 5000ms.
  await page.getByTestId('run-tab-faults').click();
  await expect(page.getByTestId('run-faults-view')).toBeVisible();
  await expect(page.getByTestId('faults-counts')).toContainText('1000 ms');
  await page.getByTestId('fault-equipment').selectOption('CR01');
  await page.getByTestId('fault-def').selectOption('overload');
  await page.getByTestId('fault-when').selectOption('after');
  await page.getByTestId('fault-when-value').fill('1000');
  await page.getByTestId('fault-duration').fill('5000');
  await page.getByTestId('fault-inject').click();
  await expect(page.getByTestId('faults-notice')).toContainText('F-');
  await expect(page.getByTestId('faults-table')).toContainText('CR01');
  await expect(page.getByTestId('faults-table')).toContainText('chờ kích hoạt');
  await expect(page.getByTestId('faults-table')).toContainText(/kích hoạt sau \d+ ms/);
  // series-csv disabled + RUN-W001 hiện rõ.
  const seriesOption = page.locator('[data-testid="fault-source-kind"] option[value="series-csv"]');
  await expect(seriesOption).toBeDisabled();
  await expect(page.getByTestId('run-faults-view')).toContainText('RUN-W001');
  await page.screenshot({ path: join(shotDir, 'faults.png') });

  // Step 20 × 100ms = 2000ms: qua mốc kích hoạt → active + đếm tự gỡ.
  await stepFromOverview(page, 20);
  await page.getByTestId('run-tab-faults').click();
  await expect(page.getByTestId('faults-table')).toContainText('đang hoạt động');
  await expect(page.getByTestId('faults-table')).toContainText('tự gỡ sau');

  // Preset BC01? conveyor preset có thể không có — dùng CR01 overloadTrip
  // khi đã có overload active: preset tạo thêm một lịch; rồi clear-all.
  await page.getByTestId('fault-equipment').selectOption('CR01');
  await page.getByTestId('fault-preset').selectOption('overloadTrip');
  await page.getByTestId('fault-when').selectOption('now');
  await page.getByTestId('fault-duration').fill('');
  await page.getByTestId('fault-preset-apply').click();
  await expect(page.getByTestId('faults-notice')).toContainText('F-');

  // Quick manual: LSH01 switch on.
  await page.getByTestId('fault-equipment').selectOption('LSH01');
  await page.getByTestId('fault-quick-switch-on').click();
  await expect(page.getByTestId('faults-notice')).toContainText('true');

  // Source ramp CT01.
  await page.getByTestId('fault-equipment').selectOption('CT01');
  await page.getByTestId('fault-source-kind').selectOption('ramp');
  await page.getByTestId('fault-source-name').fill('');
  await page.getByTestId('fault-source-value').fill('0,100,5000');
  await page.getByTestId('fault-source-set').click();
  await expect(page.getByTestId('faults-notice')).toBeVisible();

  // Clear-all → counts 0.
  await page.getByTestId('fault-clear-all').click();
  await expect(page.getByTestId('faults-counts')).toContainText('0 chờ kích hoạt, 0 đang hoạt động');

  // Events: lọc fault + CR01, đổi trục wall, xuất CSV/JSON.
  await page.getByTestId('run-tab-events').click();
  await expect(page.getByTestId('run-events-view')).toBeVisible();
  await expect(page.getByTestId('events-table')).toBeVisible();
  await page.getByTestId('events-category').selectOption('fault');
  await page.getByTestId('events-equipment').fill('CR01');
  await page.getByTestId('events-apply').click();
  await expect(page.getByTestId('events-table')).toContainText('CR01');
  await page.getByTestId('events-axis').selectOption('wall');
  await page.getByTestId('events-apply').click();
  await expect(page.getByTestId('events-total')).toBeVisible();
  await page.screenshot({ path: join(shotDir, 'events.png') });

  const csvDownload = page.waitForEvent('download');
  await page.getByTestId('events-export-csv').click();
  const csv = await csvDownload;
  const csvPath = await csv.path();
  expect(csvPath).not.toBeNull();
  const csvBytes = await readFile(csvPath);
  expect([...csvBytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(csvBytes.toString('utf8')).toContain('sim_time_ms,wall_at');

  const jsonDownload = page.waitForEvent('download');
  await page.getByTestId('events-export-json').click();
  const json = await jsonDownload;
  const jsonPath = await json.path();
  expect(jsonPath).not.toBeNull();
  const parsed = JSON.parse((await readFile(jsonPath)).toString('utf8')) as {
    schema: string; count: number; items: unknown[];
  };
  expect(parsed.schema).toBe('vcs-run-events');
  expect(parsed.count).toBe(parsed.items.length);
  expect(parsed.count).toBeGreaterThan(0);

  // Snapshots: tạo tại mốc hiện tại, step tiếp, restore về mốc cũ.
  await page.getByTestId('run-tab-snapshots').click();
  await expect(page.getByTestId('run-snapshots-view')).toBeVisible();
  const stateText = await page.getByTestId('snapshots-state').textContent();
  const simMatch = /(\d+) ms/.exec(stateText ?? '');
  expect(simMatch).not.toBeNull();
  const simAtSnapshot = Number(simMatch?.[1]);
  await page.getByTestId('snapshot-name').fill('e2e-moc');
  await page.getByTestId('snapshot-create').click();
  await expect(page.getByTestId('snapshots-table')).toContainText('e2e-moc');
  await page.screenshot({ path: join(shotDir, 'snapshots.png') });
  await stepFromOverview(page, 10);
  await page.getByTestId('run-tab-snapshots').click();
  await expect(page.getByTestId('snapshots-state')).toContainText(`${String(simAtSnapshot + 1000)} ms`);
  await page.locator('[data-testid^="snapshot-restore-"]').first().click();
  // OQ-708: xác nhận trong app (ConfirmDialog) thay window.confirm.
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('snapshots-notice')).toContainText('e2e-moc');
  await expect(page.getByTestId('snapshots-state')).toContainText(`${String(simAtSnapshot)} ms`);

  // Controller: builtin PLC1 capability + stop/run.
  await page.getByTestId('run-tab-controller').click();
  await expect(page.getByTestId('run-controller-view')).toBeVisible();
  await expect(page.getByTestId('controller-PLC1')).toContainText('snapshot=true');
  await expect(page.getByTestId('controller-PLC1')).toContainText('chưa có nguồn đo');
  await page.getByTestId('controller-PLC1-stop').click();
  await expect(page.getByTestId('controller-PLC1')).toContainText('STOP');
  await page.getByTestId('controller-PLC1-run').click();
  await expect(page.getByTestId('controller-PLC1')).toContainText('RUN');
  await page.screenshot({ path: join(shotDir, 'controller.png') });

  // Audit chứa các action phase này.
  const auditRes = await fetch(`${BASE}/api/v1/audit?limit=200`);
  expect(auditRes.ok).toBe(true);
  const auditText = await auditRes.text();
  for (const action of [
    'plant.fault.inject', 'plant.fault.preset', 'plant.fault.clearAll',
    'plant.manual.set', 'plant.source.set',
    'snapshot.created', 'snapshot.restored', 'controller.command',
  ]) {
    expect(auditText).toContain(action);
  }

  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 160)}`)),
  ).toEqual([]);
});
