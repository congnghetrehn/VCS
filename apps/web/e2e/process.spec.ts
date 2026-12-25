// E2E P6.5.3: Model Studio + shadow read-only + historian CSV +
// Process Kit/Equipment DSL trên bản sao tạm motor-interlock +
// plant/process.yaml mẫu: canvas thêm/nối kiểm đơn vị/undo-redo/
// sửa param/lưu etag/reload → shadow chạy theo sim, link chỉ gợi ý
// không ghi RUN_FB → historian mapping/RMSE/biểu đồ chồng/duyệt tay
// → step-test/golden → axe 0 serious/critical → ảnh thật Help →
// trainee API 403. Không sửa examples gốc.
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
  '  - { name: feed, unit: mbar, default: 21 }',
  '  - { name: runFb, unit: "-", default: 0 }',
  'blocks:',
  '  - { id: g1, type: Gain, in: "input:feed", params: { k: 2 }, unit: mbar }',
  '  - { id: lag1, type: FirstOrderLag, in: g1.out, params: { tau: "1s" } }',
  '  - { id: noise1, type: SeededNoise, params: { std: 0.1 }, unit: mbar }',
  'outputs:',
  '  - { name: pressure, from: lag1.out, unit: mbar }',
  'links:',
  '  - { to: "M01.runFb", from: pressure, scale: 1, offset: 0 }',
  'shadow:',
  '  enabled: true',
  '  stepMs: 100',
  '  inputs:',
  '    - name: runFb',
  '      source: { kind: tag, tag: RUN_FB }',
  '      unit: "-"',
  '  alarms:',
  '    - { id: pressure_high, target: pressure, op: gt, threshold: 10, hysteresis: 1, severity: warning, message: "pressure shadow cao" }',
  '  trend: { probe: [pressure, g1], maxPoints: 600 }',
  'layout:',
  '  blocks: { g1: { x: 40, y: 40 }, lag1: { x: 280, y: 40 }, noise1: { x: 40, y: 190 } }',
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

test('Process P6.5.3: canvas/shadow/historian/step-test/golden/trainee chặn', async ({ page }) => {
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
  await expect(page.getByTestId('process-studio')).toBeVisible();
  await expect(page.getByTestId('process-studio-block-g1')).toBeVisible();
  await expect(page.getByTestId('process-shadow')).toBeVisible();
  await expect(page.getByTestId('process-historian')).toBeVisible();
  await page.screenshot({ path: join(helpDir, 'process-light.png') });

  // Canvas Q1: thêm Sum + nối g1 (mbar); thêm Gain khai t/h rồi nối
  // vào cổng b phải bị từ chối ngay vì lệch đơn vị, def không đổi.
  const beforeSave = (await (
    await page.request.get(`${BASE}/api/v1/process`)
  ).json()) as { etag?: string };
  await page.getByTestId('process-palette-Sum').click();
  await expect(page.getByTestId('process-studio-block-sum1')).toBeVisible();
  await page.getByTestId('process-port-out-g1-out').click();
  await page.getByTestId('process-port-in-sum1-a').click();
  await expect(page.getByTestId('process-port-in-sum1-a')).toContainText('g1.out');
  await page.getByTestId('process-palette-Gain').click();
  await expect(page.getByTestId('process-studio-block-gain1')).toBeVisible();
  await page.getByTestId('process-studio-unit').fill('t/h');
  await page.getByTestId('process-studio-unit').press('Tab');
  await expect(page.getByTestId('process-studio-unit')).toHaveValue('t/h');
  await page.getByTestId('process-port-out-gain1-out').click();
  await page.getByTestId('process-port-in-sum1-b').click();
  await expect(page.getByTestId('process-studio-error')).toBeVisible();
  await expect(page.getByTestId('process-studio-error')).toContainText('t/h');
  await expect(page.getByTestId('process-studio-error')).toContainText('mbar');
  await expect(page.getByTestId('process-port-in-sum1-b')).not.toContainText(
    'gain1.out',
  );
  // Undo/redo đơn vị gain1 (chọn lại gain1 vì bấm cổng sum1 đã
  // chuyển inspector sang sum1), rồi xóa gain1, nối noise1 vào b.
  await page.getByTestId('process-studio-drag-gain1').click();
  await expect(page.getByTestId('process-studio-unit')).toHaveValue('t/h');
  await page.getByTestId('process-studio-undo').click();
  await expect(page.getByTestId('process-studio-unit')).toHaveValue('');
  await page.getByTestId('process-studio-redo').click();
  await expect(page.getByTestId('process-studio-unit')).toHaveValue('t/h');
  await page.getByTestId('process-studio-delete').click();
  await expect(page.getByTestId('process-studio-block-gain1')).toHaveCount(0);
  await page.getByTestId('process-port-out-noise1-out').click();
  await page.getByTestId('process-port-in-sum1-b').click();
  await expect(page.getByTestId('process-port-in-sum1-b')).toContainText(
    'noise1.out',
  );
  // Sửa param có validate + undo/redo, cuối cùng giữ k=2 cho các
  // kiểm chứng shadow/historian/step-test tính tay phía dưới.
  await page.getByTestId('process-studio-drag-g1').click();
  await page.getByTestId('process-param-g1-k').fill('3');
  await page.getByTestId('process-param-g1-k').press('Tab');
  await expect(page.getByTestId('process-param-g1-k')).toHaveValue('3');
  await page.getByTestId('process-studio-undo').click();
  await expect(page.getByTestId('process-param-g1-k')).toHaveValue('2');
  await page.getByTestId('process-studio-redo').click();
  await expect(page.getByTestId('process-param-g1-k')).toHaveValue('3');
  await page.getByTestId('process-studio-undo').click();
  await expect(page.getByTestId('process-param-g1-k')).toHaveValue('2');
  await page.getByTestId('process-studio-validate').click();
  await expect(page.getByTestId('process-studio-message')).toContainText(
    'Validate đạt',
  );
  await page.getByTestId('process-studio-save').click();
  await expect(page.getByTestId('process-studio-message')).toContainText('Đã lưu');
  await expect(page.getByTestId('process-studio-dirty')).toHaveCount(0);
  const afterSave = (await (
    await page.request.get(`${BASE}/api/v1/process`)
  ).json()) as { etag?: string; def?: { blocks: Array<{ id: string }> } };
  expect(afterSave.etag).toBeTruthy();
  expect(afterSave.etag).not.toBe(beforeSave.etag);
  expect(afterSave.def?.blocks.map((b) => b.id)).toContain('sum1');
  await page.reload();
  await expect(page.getByTestId('process-studio-block-sum1')).toBeVisible();
  await expect(page.getByTestId('process-block-sum1')).toContainText('Sum');

  // Shadow Q2: bước sim 15×100ms; feed default 21 -> g1=42, lag
  // tau 1s -> pressure >10, alarm gợi ý bật, link gợi ý tới
  // M01.runFb hiện giá trị nhưng tuyệt đối không ghi RUN_FB.
  for (let i = 1; i <= 15; i += 1) {
    await page.getByTestId('btn-step').click();
    await expect
      .poll(async () => page.getByTestId('step-count').textContent(), {
        timeout: 10_000,
      })
      .toBe(String(i));
  }
  await page.getByTestId('process-shadow-refresh').click();
  await expect(page.getByTestId('process-shadow-state')).toContainText('đang chạy');
  await expect(page.getByTestId('process-shadow-probe')).toContainText('g1 = 42');
  await expect(page.getByTestId('process-shadow-links')).toContainText('M01.runFb');
  await expect(page.getByTestId('process-shadow-alarms')).toContainText(
    'pressure_high',
  );
  await expect(page.getByTestId('process-shadow-alarms')).toContainText('đang bật');
  await expect(page.getByTestId('process-shadow-trend-pressure')).toBeVisible();
  const shadowBody = (await (
    await page.request.get(`${BASE}/api/v1/process/shadow`)
  ).json()) as {
    state: string;
    readOnly: boolean;
    modelApproved: boolean;
    linkSuggestions: Array<{ to: string; value: number }>;
  };
  expect(shadowBody.state).toBe('running');
  expect(shadowBody.readOnly).toBe(true);
  expect(shadowBody.modelApproved).toBe(false);
  expect(
    shadowBody.linkSuggestions.find((l) => l.to === 'M01.runFb')?.value,
  ).toBeGreaterThan(10);
  await page.getByTestId('process-shadow').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(helpDir, 'process-shadow-light.png') });

  // Historian Q3: fixture tổng hợp (giới hạn X-010 ghi trên panel),
  // mapping tự gợi ý theo tên cột; RMSE/biểu đồ chồng + duyệt tay
  // engineer ghi audit nhưng modelApproved vẫn false.
  await page.getByTestId('process-historian-csv').fill(
    [
      'time,feed,runFb,pressure',
      '0,21,0,0',
      '0.5,21,0,16.5',
      '1,21,0,26.6',
      '1.5,21,0,32.6',
      '2,21,0,36.3',
    ].join('\n'),
  );
  await expect(page.getByTestId('process-historian-time-column')).toHaveValue(
    'time',
  );
  await expect(page.getByTestId('process-historian-input-column-feed')).toHaveValue(
    'feed',
  );
  await expect(
    page.getByTestId('process-historian-input-column-runFb'),
  ).toHaveValue('runFb');
  await expect(page.getByTestId('process-historian-probe-column-0')).toHaveValue(
    'pressure',
  );
  await expect(page.getByTestId('process-historian-probe-target-0')).toHaveValue(
    'pressure',
  );
  await expect(page.getByTestId('process-historian-probe-unit-0')).toHaveValue(
    'mbar',
  );
  await page.getByTestId('process-historian-compare').click();
  await expect(page.getByTestId('process-historian-result')).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByTestId('process-historian-metric-pressure')).toContainText(
    'pressure',
  );
  await expect(page.getByTestId('process-historian-chart-pressure')).toBeVisible();
  await expect(page.getByTestId('process-historian-download-html')).toBeVisible();
  await expect(page.getByTestId('process-historian-download-json')).toBeVisible();
  await expect(page.getByTestId('process-historian-download-csv')).toBeVisible();
  await page
    .getByTestId('process-historian-review-note')
    .fill('Fixture tổng hợp e2e P6.5.3; chưa phải historian hiện trường X-010.');
  await page.getByTestId('process-historian-review-submit').click();
  await expect(page.getByTestId('process-historian-review-result')).toContainText(
    'modelApproved=false',
  );
  await page.getByTestId('process-historian-result').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(helpDir, 'process-historian-light.png') });

  // Step-test: feed=21 -> g1=42, lag tau 1s; bước nhảy feed 21->10 tại 500ms.
  await page.getByTestId('process-duration').fill('1');
  await page.getByTestId('process-inputs').fill('feed=21\nrunFb=0');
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

  // Link shadow chỉ là gợi ý: RUN_FB thật vẫn FALSE sau khi shadow
  // đã xuất giá trị pressure >10 tới M01.runFb.
  await page.goto(`${BASE}/legacy/tags`);
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');
  await expect(page.getByTestId('value-text-RUN_FB')).toHaveText('FALSE');

  // Trainee: API process/shadow/historian 403 (không lộ đồ thị).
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

  const traineeShadow = await fetch(`${BASE}/api/v1/process/shadow`, {
    headers: { authorization: `Bearer ${traineeToken}` },
  });
  expect(traineeShadow.status).toBe(403);
  const traineeHistorian = await fetch(
    `${BASE}/api/v1/process/historian/compare`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${traineeToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        csv: 'time,pressure\n0,0',
        mapping: {
          timeColumn: 'time',
          timeUnit: 's',
          inputs: [],
          probes: [{ column: 'pressure', target: 'pressure', unit: 'mbar' }],
        },
      }),
    },
  );
  expect(traineeHistorian.status).toBe(403);
});
