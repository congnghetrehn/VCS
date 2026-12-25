// E2E P6.1.1: rename equipment BIN01 → BIN02 trên bản sao tạm
// crusher-sequence trọn UI (refs → dialog diff → apply → undo),
// axe 0 serious/critical, ảnh bằng chứng acceptance.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4175: 4171 dùng chung nhiều spec và afterAll của spec
// trước (comms) kill bất đồng bộ — health-check có thể trúng server cũ
// của dự án khác trong khi server mới chết EADDRINUSE (flake toàn suite,
// chạy riêng xanh; gate P6.1.1 + CI PR #159 cùng đỏ đúng test này).
const PORT = 4175;
const BASE = `http://127.0.0.1:${String(PORT)}`;

let server: ChildProcess | undefined;
let projectDir = '';
let equipmentBefore = '';
let demoBefore = '';

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-refs-'));
  projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, { recursive: true });
  equipmentBefore = await readFile(join(projectDir, 'plant', 'equipment.yaml'), 'utf8');
  demoBefore = await readFile(join(projectDir, 'tests', 'demo-manual.test.yaml'), 'utf8');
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
    if (Date.now() > deadline) throw new Error('server e2e data-refs không lên trong 90s');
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

test('refs crusher-sequence: where-used BIN01, rename diff/apply/undo trọn UI + axe', async ({
  page,
}) => {
  await page.goto(`${BASE}/p/crusher-sequence/data/refs`);
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('data-refs-view')).toBeVisible();
  await expect(page.getByTestId('refs-entity-equipment-BIN01')).toBeVisible();

  await page.getByTestId('refs-search').fill('BIN01');
  await page.getByTestId('refs-entity-equipment-BIN01').click();
  await expect(page.getByTestId('refs-used-by')).toContainText('demo-manual.test.yaml');

  const axeRefs = await new AxeBuilder({ page }).analyze();
  expect(
    axeRefs.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help}`),
  ).toEqual([]);

  await page.getByTestId('refs-rename').click();
  await expect(page.getByTestId('rename-dialog')).toBeVisible();
  await page.getByTestId('rename-new-id').fill('BIN02');
  await page.getByTestId('rename-preview-btn').click();
  await expect(page.getByTestId('rename-preview')).toBeVisible();
  await expect(page.getByTestId('rename-diff-plant/equipment.yaml')).toContainText('BIN02');
  await expect(page.getByTestId('rename-diff-tests/demo-manual.test.yaml')).toContainText(
    '@BIN02.levelPct',
  );

  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.1.1');
  await mkdir(shotDir, { recursive: true });
  await page.screenshot({ path: join(shotDir, 'refs-rename-dialog.png'), fullPage: true });

  const axeDialog = await new AxeBuilder({ page }).analyze();
  expect(
    axeDialog.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help}`),
  ).toEqual([]);

  await page.getByTestId('rename-apply').click();
  await expect(page.getByTestId('rename-toast')).toBeVisible();
  expect(await readFile(join(projectDir, 'plant', 'equipment.yaml'), 'utf8')).toContain(
    '- id: BIN02',
  );
  expect(await readFile(join(projectDir, 'tests', 'demo-manual.test.yaml'), 'utf8')).toContain(
    '@BIN02.levelPct',
  );

  await page.getByTestId('rename-undo').click();
  await expect(page.getByTestId('rename-toast')).toContainText('Đã hoàn tác');
  expect(await readFile(join(projectDir, 'plant', 'equipment.yaml'), 'utf8')).toBe(
    equipmentBefore,
  );
  expect(await readFile(join(projectDir, 'tests', 'demo-manual.test.yaml'), 'utf8')).toBe(
    demoBefore,
  );
  await page.getByTestId('rename-close').click();
  await expect(page.getByTestId('rename-dialog')).toBeHidden();
});
