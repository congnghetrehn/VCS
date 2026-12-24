// E2E P6.5.2: Process Kit + Equipment DSL trên bản sao tạm
// motor-interlock + plant/process.yaml mẫu: banner chưa
// modelApproved → bảng khối → step-test probe/biểu đồ/mẫu →
// equipment DSL built-in + golden PASS → axe 0 serious/critical →
// ảnh thật Help → trainee không vào được màn (route module model
// VIEW_DATA + API 403). Không sửa examples gốc.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, scryptSync } from 'node:crypto';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Cổng riêng 4209 (4208 libraries).
const PORT = 4209;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let server: ChildProcess | undefined;
let traineeToken = '';

function hashToken(token: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(token, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${derived.toString('base64')}`;
}

const PROCESS_YAML = [
  'kind: processGraph',
  'version: 1',
  'title: { vi: "Áp suất âm mẫu", en: "Sample underpressure" }',
  'stepMs: 100',
  'seed: 7',
  'inputs:',
  '  - { name: feed, unit: mbar }',
  'blocks:',
  '  - { id: g1, type: Gain, in: "input:feed", params: { k: 2 }, unit: mbar }',
  '  - { id: lag1, type: FirstOrderLag, in: g1.out, params: { tau: "1s" } }',
  '  - { id: noise1, type: SeededNoise, params: { std: 0.1 }, unit: mbar }',
  'outputs:',
  '  - { name: pressure, from: lag1.out, unit: mbar }',
  'links:',
  '  - { to: "PT01.source", from: pressure, scale: 1, offset: 0 }',
  '',
].join('\n');

test.beforeAll(async () => {
  test.setTimeout(300_000);
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-process-'));
  const projectDir = join(root, 'motor-interlock');
  await cp(join(process.cwd(), 'examples', 'motor-interlock'), projectDir, {
    recursive: true,
    filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
  });
  await rm(join(projectDir, '.vcs'), { recursive: true, force: true });
  await mkdir(join(projectDir, 'plant'), { recursive: true });
  await writeFile(join(projectDir, 'plant', 'process.yaml'), PROCESS_YAML, 'utf8');
  traineeToken = `vcs_trainee_${randomBytes(32).toString('hex')}`;
  await writeFile(
    join(root, 'workspace.yaml'),
    `schemaVersion: 1\nprojects: {}\nauth:\n  tokens:\n    trainee: "${hashToken(traineeToken)}"\n`,
    'utf8',
  );
  server = spawn(
    join(process.cwd(), 'node_modules', '.bin', 'tsx'),
    ['apps/cli/src/index.ts', 'serve', projectDir, '--port', String(PORT), '--no-comms'],
    {
      cwd: process.cwd(),
      stdio: 'pipe',
      detached: true,
      env: { ...process.env, VCS_LIBRARIES_DIR: join(root, 'libraries') },
    },
  );
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const res = await fetch(`${BASE}/api/v1/env/health`);
      if (res.ok) break;
    } catch {
      // Server chưa lên.
    }
    if (Date.now() > deadline) throw new Error('server e2e process không lên trong 90s');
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

async function expectAxeClean(page: Page): Promise<void> {
  const axe = await new AxeBuilder({ page }).analyze();
  const serious = axe.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(serious).toEqual([]);
}

test('Process P6.5.2: đồ thị/step-test/golden/trainee chặn', async ({ page }) => {
  const helpDir = join(process.cwd(), 'apps', 'web', 'public', 'help');
  await page.goto(`${BASE}/p/motor-interlock/model/process`);
  await expect(page.getByTestId('process-view')).toBeVisible();
  await expect(page.getByTestId('process-not-approved')).toContainText('modelApproved');
  await expect(page.getByTestId('process-block-g1')).toContainText('Gain');
  await expect(page.getByTestId('process-block-lag1')).toContainText('FirstOrderLag');
  await expect(page.getByTestId('process-block-noise1')).toContainText('SeededNoise');
  await expect(page.getByTestId('process-model-motor_dol_dsl')).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByTestId('process-model-valve_onoff_dsl')).toBeVisible();
  await page.screenshot({ path: join(helpDir, 'process-light.png') });

  // Step-test: feed=21 -> g1=42, lag tau 1s; bước nhảy feed 21->10 tại 500ms.
  await page.getByTestId('process-duration').fill('1');
  await page.getByTestId('process-inputs').fill('feed=21');
  await page.getByTestId('process-step-at').fill('500');
  await page.getByTestId('process-step-values').fill('feed=10');
  await page.getByTestId('process-run').click();
  await expect(page.getByTestId('process-result')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('process-run-diagnostics')).toContainText('PRC-W001');
  await expect(page.getByTestId('process-chart-pressure')).toBeVisible();
  await expect(page.getByTestId('process-samples')).toContainText('42');
  await page.getByTestId('process-result').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(helpDir, 'process-step-test-light.png') });

  // Golden DSL built-in PASS.
  await page.getByTestId('process-golden-motor_dol_dsl').click();
  await expect(page.getByTestId('process-golden-result-motor_dol_dsl')).toContainText(
    'PASS',
    { timeout: 10_000 },
  );
  await page.getByTestId('process-golden-valve_onoff_dsl').click();
  await expect(page.getByTestId('process-golden-result-valve_onoff_dsl')).toContainText(
    'PASS',
    { timeout: 10_000 },
  );

  await expectAxeClean(page);

  // Trainee: API process 403 (không lộ golden/đồ thị).
  const traineeApi = await fetch(`${BASE}/api/v1/process`, {
    headers: { authorization: `Bearer ${traineeToken}` },
  });
  expect(traineeApi.status).toBe(403);
  const traineeGolden = await fetch(
    `${BASE}/api/v1/process/equipment-models/motor_dol_dsl/golden`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${traineeToken}`,
        'content-type': 'application/json',
      },
      body: '{}',
    },
  );
  expect(traineeGolden.status).toBe(403);
});
