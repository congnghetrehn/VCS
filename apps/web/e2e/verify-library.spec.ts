// E2E P6.3.1: thư viện kịch bản trên crusher — lọc danh mục, chọn mẫu
// motor, preview expand cho CR01 thấy YAML/test, sao chép vào
// scenarios/*.yaml (kiểm file + derivedFrom trên đĩa bản sao), mẫu
// sequence perSequence preview theo sequenceId UNBOUND + copy disabled, axe 0
// serious/critical, ảnh acceptance. Không sửa examples gốc.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4186 (4182 run-console, 4184 run-faults, 4185 recording).
const PORT = 4186;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let server: ChildProcess | undefined;
let projectDir = '';

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-verify-library-'));
  projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, {
    recursive: true,
    filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
  });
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
    if (Date.now() > deadline) throw new Error('server e2e verify-library không lên trong 90s');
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

test('thư viện kịch bản crusher P6.3.1', async ({ page }) => {
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.3.1');
  await mkdir(shotDir, { recursive: true });

  await page.goto(`${BASE}/p/crusher-sequence/verify/library`);
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('verify-library-view')).toBeVisible();
  await expect(page.getByTestId('verify-library-table')).toBeVisible();
  await expect(page.getByTestId('verify-template-core.motor.start_stop')).toBeVisible();
  await expect(page.getByTestId('verify-unavailable-core.sequence.group_start')).toHaveCount(0);
  await expect(page.getByTestId('verify-library-sets')).toContainText('fat');
  await page.screenshot({ path: join(shotDir, '01-library.png'), fullPage: true });

  // Lọc danh mục motor → còn mẫu motor.
  await page.getByTestId('verify-filter-category').selectOption('equipment/motor');
  await expect(page.getByTestId('verify-template-core.motor.trip_overload')).toBeVisible();
  await expect(page.getByTestId('verify-template-core.valve.open_close')).toHaveCount(0);
  await page.getByTestId('verify-filter-category').selectOption('');

  // Chọn mẫu motor + preview CR01.
  await page.getByTestId('verify-template-core.motor.start_stop').click();
  await expect(page.getByTestId('verify-library-detail')).toBeVisible();
  await page.getByTestId('verify-equipment').selectOption('CR01');
  await page.getByTestId('verify-preview-button').click();
  await expect(page.getByTestId('verify-preview-result')).toContainText('CR01_start_stop');
  await expect(page.getByTestId('verify-preview-yaml')).toContainText('source: scenario');
  await page.screenshot({ path: join(shotDir, '02-preview.png'), fullPage: true });

  // Sao chép vào scenarios/ + kiểm file trên đĩa bản sao.
  await page.getByTestId('verify-copy-button').click();
  await expect(page.getByTestId('verify-copy-result')).toContainText(
    'scenarios/project.motor.start_stop.yaml',
  );
  const copied = await readFile(
    join(projectDir, 'scenarios', 'project.motor.start_stop.yaml'),
    'utf8',
  );
  expect(copied).toContain('derivedFrom:');
  expect(copied).toContain('core.motor.start_stop');
  await expect(page.getByTestId('verify-template-project.motor.start_stop')).toBeVisible();

  // Mẫu sequence perSequence (P6.3.2): preview theo sequenceId crusher
  // UNBOUND thiếu bindings groups, copy template lõi GS disabled.
  await page.getByTestId('verify-template-core.sequence.group_start').click();
  await expect(page.getByTestId('verify-detail-persequence')).toBeVisible();
  await page.getByTestId('verify-param-sequenceId').fill('crusher');
  await page.getByTestId('verify-preview-button').click();
  await expect(page.getByTestId('verify-preview-result')).toContainText('UNBOUND');
  await expect(page.getByTestId('verify-copy-button')).toBeDisabled();
  await page.screenshot({ path: join(shotDir, '03-sequence-persequence.png'), fullPage: true });

  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 160)}`)),
  ).toEqual([]);
});
