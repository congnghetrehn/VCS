// E2E P6.1.2: sổ nguồn trọn UI trên bản sao tạm crusher-sequence —
// thêm motor-list (dialog cảnh báo dữ liệu khách) → wizard mapping/diff/
// tác động → commit; sửa 3 dòng file nguồn → stale → re-import diff đúng
// 3 tham số + tác động ref graph; scada-tags → entities.yaml, tags.yaml
// không đổi; axe 0 serious/critical; ảnh bằng chứng acceptance.
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4176 (bài học P6.1.1: cổng dùng chung gây flake toàn suite).
const PORT = 4176;
const BASE = `http://127.0.0.1:${String(PORT)}`;

let server: ChildProcess | undefined;
let projectDir = '';
let tagsHashBefore = '';

const MOTOR_CSV = [
  'Equipment ID,Model,Description,Rated Power (kW),Rated Current (A)',
  'BC01,conveyor_simple,Belt conveyor,55,102',
  'CR01,motor_dol,Crusher,160,290',
  'FN01,motor_dol,Fan,30,57',
  '',
].join('\n');

const SCADA_CSV = [
  'Tag Name,Address,Data Type,Eng Min,Eng Max,Unit,Description',
  'BC01_RUN_CMD,%Q0.0,Bool,,,,Belt run command',
  'BIN01_LT,%IW64,Real,0,100,%,Silo level',
  '',
].join('\n');

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-sources-'));
  projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, { recursive: true });
  tagsHashBefore = createHash('sha256')
    .update(await readFile(join(projectDir, 'tags', 'tags.yaml')))
    .digest('hex');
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
    if (Date.now() > deadline) throw new Error('server e2e data-sources không lên trong 90s');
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

test('sources crusher: motor commit, sửa 3 dòng stale/re-import diff 3, scada entities, axe', async ({
  page,
}) => {
  await page.goto(`${BASE}/p/crusher-sequence/data/sources`);
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('data-sources-view')).toBeVisible();
  await expect(page.getByTestId('sources-empty')).toBeVisible();

  // Thêm motor-list qua UI: cảnh báo dữ liệu khách + tick xác nhận.
  await page.getByTestId('sources-kind').selectOption('motor-list');
  await page.getByTestId('sources-name').fill('Motors');
  await page.getByTestId('sources-file').setInputFiles({
    name: 'motors.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(MOTOR_CSV),
  });
  await expect(page.getByTestId('sources-upload')).toBeDisabled();
  await page.getByTestId('sources-confirm').check();
  await page.getByTestId('sources-upload').click();
  await expect(page.getByTestId('source-row-motors')).toBeVisible();
  await expect(page.getByTestId('source-status-motors')).toContainText('new');

  // Wizard: mapping gợi ý + diff + tác động, commit.
  await expect(page.getByTestId('source-wizard')).toBeVisible();
  await expect(page.getByTestId('source-mapping-id')).toHaveValue('Equipment ID');
  await expect(page.getByTestId('source-diff')).toContainText('ratedPowerKw');
  await expect(page.getByTestId('source-impact')).toContainText('BC01');
  const axeWizard = await new AxeBuilder({ page }).analyze();
  expect(
    axeWizard.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help}`),
  ).toEqual([]);
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.1.2');
  await mkdir(shotDir, { recursive: true });
  await page.screenshot({ path: join(shotDir, 'sources-wizard.png'), fullPage: true });

  await page.getByTestId('source-commit').click();
  await expect(page.getByTestId('source-wizard-done')).toBeVisible();
  await expect(page.getByTestId('source-status-motors')).toContainText('imported');
  expect(await readFile(join(projectDir, 'plant', 'equipment.yaml'), 'utf8')).toContain(
    'ratedCurrentA: 102',
  );

  // Sửa đúng 3 dòng giá trị trong file nguồn đã chép → stale, diff đúng 3.
  const listRes = await fetch(`${BASE}/api/v1/data/sources`);
  const list = (await listRes.json()) as { sources: Array<{ id: string; path: string }> };
  const motorPath = list.sources.find((s) => s.id === 'motors')?.path as string;
  const absMotor = join(projectDir, ...motorPath.split('/'));
  const edited = (await readFile(absMotor, 'utf8'))
    .replace('55,102', '56,102')
    .replace('160,290', '161,290')
    .replace('30,57', '31,57');
  await writeFile(absMotor, edited);
  await page.reload();
  await expect(page.getByTestId('source-status-motors')).toContainText('stale');
  await page.getByTestId('source-preview-motors').click();
  await expect(page.getByTestId('source-summary')).toContainText('changedParams=3');
  await expect(page.getByTestId('source-impact')).toContainText('BC01');
  await page.getByTestId('source-commit').click();
  await expect(page.getByTestId('source-wizard-done')).toBeVisible();
  await expect(page.getByTestId('source-status-motors')).toContainText('imported');
  expect(await readFile(join(projectDir, 'plant', 'equipment.yaml'), 'utf8')).toContain(
    'ratedPowerKw: 56',
  );

  // SCADA tags: entities.yaml chuẩn hóa, tags.yaml không đổi, cảnh báo X-012.
  await page.getByTestId('sources-kind').selectOption('scada-tags');
  await page.getByTestId('sources-name').fill('SCADA');
  await page.getByTestId('sources-file').setInputFiles({
    name: 'scada.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(SCADA_CSV),
  });
  await page.getByTestId('sources-confirm').check();
  await page.getByTestId('sources-upload').click();
  await expect(page.getByTestId('source-scada-unverified')).toBeVisible();
  await page.getByTestId('source-commit').click();
  await expect(page.getByTestId('source-wizard-done')).toBeVisible();
  const entities = await readFile(join(projectDir, 'sources', 'scada.entities.yaml'), 'utf8');
  expect(entities).toContain('BIN01_LT');
  const tagsHashAfter = createHash('sha256')
    .update(await readFile(join(projectDir, 'tags', 'tags.yaml')))
    .digest('hex');
  expect(tagsHashAfter).toBe(tagsHashBefore);

  const axeFinal = await new AxeBuilder({ page }).analyze();
  expect(
    axeFinal.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help}`),
  ).toEqual([]);
});
