// E2E P6.3.3: wizard sinh test V3 + coverage V7 trên bản sao crusher
// thật — preview scenario new / CE adoptable / motor legacy superseded,
// tick xóa đúng 7 file motor rồi apply, kiểm đĩa manifest; coverage
// gauge hai lớp + alarm noData + export CSV, axe 0 serious/critical,
// ảnh acceptance. Không sửa examples gốc (bản sao tmp).
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4189 (4186 library, 4187/4188 sequences).
const PORT = 4189;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const servers: ChildProcess[] = [];
let projectDir = '';

const MOTOR_TEMPLATES = [
  'core.motor.start_stop',
  'core.motor.start_inhibit',
  'core.motor.trip_overload',
  'core.motor.no_feedback',
  'core.motor.local_mode',
  'core.motor.abort_starting',
  'core.motor.contactor_stuck',
];
const MOTOR_EQUIPMENT = ['AF01', 'BC01', 'BC02', 'BC03', 'CR01', 'FN01', 'OP01'];

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-verify-gen-'));
  projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, {
    recursive: true,
    // .vcs là DB/evidence cục bộ (unit/CLI persist vào examples):
    // copy kèm làm e2e phụ thuộc thứ tự chạy (gate độc lập P6.3.5).
    filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
  });
  const server = spawn(
    'npx',
    [
      '-y',
      'tsx',
      'apps/cli/src/index.ts',
      'serve',
      projectDir,
      '--port',
      String(PORT),
      '--no-comms',
    ],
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
    if (Date.now() > deadline) throw new Error('server e2e verify-generate không lên trong 90s');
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

test('wizard V3 sinh motor+CE tick xóa legacy, coverage V7 P6.3.3', async ({ page }) => {
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.3.3');
  await mkdir(shotDir, { recursive: true });

  await page.goto(
    `${BASE}/p/crusher-sequence/verify/generate?template=${MOTOR_TEMPLATES.join(',')}`,
  );
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('verify-generate-view')).toBeVisible();
  await expect(page.getByTestId('verify-generate-step1')).toBeVisible();
  // Nguồn chưa khả dụng hiện rõ phase, checkbox disabled.
  await expect(page.getByTestId('verify-source-unavailable-alarm')).toContainText('P6.4.2');
  await expect(page.getByTestId('verify-source-alarm')).toBeDisabled();
  await expect(page.getByTestId('verify-source-unavailable-pid')).toContainText('P6.5.5');
  await page.getByTestId('verify-source-sequence').uncheck();
  await page.screenshot({ path: join(shotDir, '01-wizard-sources.png'), fullPage: true });

  await page.getByTestId('verify-generate-next').click();
  await expect(page.getByTestId('verify-generate-step2')).toBeVisible();
  await expect(
    page.getByTestId('verify-gen-template-core.motor.start_stop'),
  ).toBeChecked();

  await page.getByTestId('verify-generate-next').click();
  await expect(page.getByTestId('verify-generate-files')).toBeVisible();
  await expect(
    page.getByTestId('verify-gen-file-tests/generated/ce.test.yaml'),
  ).toContainText('adoptable');
  await expect(
    page.getByTestId('verify-gen-file-tests/generated/scenario/CR01.test.yaml'),
  ).toContainText('new');
  await expect(
    page.getByTestId('verify-gen-file-tests/generated/motor/CR01.test.yaml'),
  ).toContainText('superseded');
  await expect(page.getByTestId('verify-generate-coverage-delta')).toContainText('ce');
  await page.screenshot({ path: join(shotDir, '02-wizard-preview.png'), fullPage: true });

  // Tick xóa đúng 7 file motor legacy (mặc định không xóa — Q1).
  for (const eq of MOTOR_EQUIPMENT) {
    const tick = page.getByTestId(
      `verify-gen-delete-tests/generated/motor/${eq}.test.yaml`,
    );
    await tick.check();
    await expect(tick).toBeChecked();
  }
  await expect(page.getByTestId('verify-generate-files')).toBeVisible();

  await page.getByTestId('verify-generate-next').click();
  await expect(page.getByTestId('verify-generate-step4')).toBeVisible();
  await page.getByTestId('verify-generate-apply').click();
  await expect(page.getByTestId('verify-generate-result')).toContainText(
    'written tests/generated/scenario/CR01.test.yaml',
  );
  await expect(page.getByTestId('verify-generate-result')).toContainText(
    'deleted tests/generated/motor/CR01.test.yaml',
  );
  await page.screenshot({ path: join(shotDir, '03-wizard-applied.png'), fullPage: true });

  // Kiểm đĩa: scenario + manifest có, motor legacy đã mất.
  expect(existsSync(join(projectDir, 'tests/generated/scenario/CR01.test.yaml'))).toBe(true);
  expect(existsSync(join(projectDir, 'tests/generated/motor/CR01.test.yaml'))).toBe(false);
  const manifest = await readFile(
    join(projectDir, 'tests/generated/manifest.yaml'),
    'utf8',
  );
  expect(manifest).toContain('tests/generated/ce.test.yaml');
  expect(manifest).toContain('tests/generated/scenario/CR01.test.yaml');

  const axeWizard = await new AxeBuilder({ page }).analyze();
  expect(
    axeWizard.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 160)}`)),
  ).toEqual([]);

  // Coverage V7: gauge CE dự kiến đầy, chứng minh 0 (chưa chạy test),
  // alarm noData + phase, drill-down, export CSV tải thật.
  await page.goto(`${BASE}/p/crusher-sequence/verify/coverage`);
  await expect(page.getByTestId('verify-coverage-view')).toBeVisible();
  await expect(page.getByTestId('verify-coverage-ce')).toContainText('100%');
  await expect(page.getByTestId('verify-coverage-nodata-alarm')).toContainText('P6.4.2');
  await expect(page.getByTestId('verify-coverage-evidence')).toContainText('0');
  await page.getByTestId('verify-coverage-drill-ce').click();
  await expect(page.getByTestId('verify-coverage-items-ce')).toBeVisible();
  await page.screenshot({ path: join(shotDir, '04-coverage.png'), fullPage: true });

  const downloadPromise = page.waitForEvent('download', { timeout: 15_000 });
  await page.getByTestId('verify-coverage-export-csv').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('coverage.csv');

  const axeCoverage = await new AxeBuilder({ page }).analyze();
  expect(
    axeCoverage.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 160)}`)),
  ).toEqual([]);
});
