// GP1 đoạn đầu (P6.0.5, G6.0): wizard tạo dự án từ I/O list →
// dashboard đếm thật → import I/O → tags → chạy sim → Test Center →
// xuất zip → nhập id mới → mở. Server workspace riêng port 4173,
// ảnh bằng chứng vào docs/acceptance/M6/G0/.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const PORT = 4173;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const ROOT = process.cwd();
const SHOTS = join(ROOT, 'docs', 'acceptance', 'M6', 'G0');

let server: ChildProcess | undefined;
let workspaceDir = '';
let cleanCsv = '';
let zipPath = '';

async function shot(page: Page, name: string): Promise<void> {
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, name), fullPage: true });
}

test.beforeAll(async () => {
  workspaceDir = await mkdtemp(join(tmpdir(), 'vcs-gp1-ws-'));
  cleanCsv = join(workspaceDir, 'clean.csv');
  zipPath = join(workspaceDir, 'gp1.zip');
  await writeFile(
    cleanCsv,
    ['Tag Name,Type,Address,PLC', 'GP1A,DI,%I1.0,PLC1', 'GP1B,DI,%I1.1,PLC1'].join('\n'),
    'utf8',
  );
  server = spawn(
    process.execPath,
    ['--import', 'tsx', 'apps/cli/src/index.ts', 'serve', workspaceDir, '--port', String(PORT)],
    { cwd: ROOT, stdio: 'ignore', detached: true },
  );
  const start = Date.now();
  for (;;) {
    try {
      const res = await fetch(`${BASE}/api/v1/env/health`);
      if (res.ok) break;
    } catch {
      // Chưa lên — thử lại.
    }
    if (Date.now() - start > 60_000) throw new Error('server GP1 không lên');
    await new Promise((r) => setTimeout(r, 200));
  }
});

test.afterAll(async () => {
  if (server?.pid !== undefined) {
    process.kill(-server.pid, 'SIGTERM');
    server = undefined;
  }
  if (workspaceDir !== '') await rm(workspaceDir, { recursive: true, force: true });
});

test('GP1: wizard → dashboard → import I/O → tags → chạy → test → zip → nhập → mở', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto(`${BASE}/`);
  await expect(page.getByTestId('projects-view')).toBeVisible();
  await shot(page, '01-projects-empty.png');

  await page.getByTestId('projects-create').click();
  await expect(page.getByTestId('project-wizard')).toBeVisible();
  await page.getByTestId('wizard-id').fill('gp1');
  await page.getByTestId('wizard-name').fill('GP1 Project');
  await page.getByTestId('wizard-next').click();
  await page.getByTestId('wizard-template-io-list').click();
  await page.getByTestId('wizard-next').click();
  await expect(page.getByTestId('wizard-controller-demo')).toBeChecked();
  await page.getByTestId('wizard-next').click();
  await expect(page.getByTestId('wizard-pack-disabled')).toBeDisabled();
  await page.getByTestId('wizard-next').click();
  await expect(page.getByTestId('wizard-review')).toContainText('gp1');
  await shot(page, '02-wizard-review.png');
  await page.getByTestId('wizard-finish').click();
  await expect(page).toHaveURL(/\/p\/gp1\/data\/sources$/);
  await expect(page.getByTestId('data-sources-view')).toBeVisible();

  await page.goto(`${BASE}/p/gp1/dashboard`);
  await expect(page.getByTestId('dashboard-view')).toBeVisible();
  await expect(page.getByTestId('dashboard-stage-data')).toContainText('tags');
  await expect(page.getByTestId('dashboard-stage-baseline-fat')).toContainText('M6.3');
  await shot(page, '03-dashboard.png');

  await page.goto(`${BASE}/p/gp1/data/import`);
  await expect(page.getByTestId('import-file-input')).toBeVisible();
  await page.getByTestId('import-file-input').setInputFiles(cleanCsv);
  await expect(page.getByTestId('import-file-name')).toHaveText('clean.csv');
  await page.getByTestId('import-next-1').click();
  await page.getByTestId('import-next-2').click();
  await page.getByTestId('import-next-3').click();
  await page.getByTestId('import-next-4').click();
  await expect(page.getByTestId('import-diff-added')).toHaveText('2');
  await page.getByTestId('import-commit').click();
  await expect(page.getByTestId('import-committed')).toBeVisible();
  await shot(page, '04-import-committed.png');

  const reload = await page.request.post(`${BASE}/api/v1/workspace/projects/gp1/reload`);
  expect(reload.ok()).toBe(true);

  await page.goto(`${BASE}/p/gp1/data/io`);
  await expect(page.getByTestId('connection-badge').first()).toHaveText('Đã kết nối');
  await expect(page.getByTestId('tags-count')).toContainText('2');
  await expect(page.locator('body')).toContainText('GP1A');
  await shot(page, '05-tags.png');

  await page.getByTestId('btn-run').click();
  await expect(page.getByTestId('sim-state')).not.toHaveText('IDLE');
  await page.getByTestId('nav-test').click();
  await expect(page).toHaveURL(/\/p\/gp1\/verify\/test-center$/);
  await shot(page, '06-test-center.png');

  await page.goto(`${BASE}/`);
  await expect(page.getByTestId('project-card-gp1')).toBeVisible();
  await page.getByTestId('project-export-gp1').click();
  await expect(page.getByTestId('project-dialog-export')).toBeVisible();
  await page.getByTestId('project-dialog-submit').click();
  await expect(page.getByTestId('project-export-download')).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('project-export-download').click();
  const download = await downloadPromise;
  await download.saveAs(zipPath);
  await shot(page, '07-export.png');
  await page.getByTestId('project-dialog-cancel').click();

  await page.getByTestId('projects-import-open').click();
  await expect(page.getByTestId('project-dialog-import')).toBeVisible();
  await page.getByTestId('project-dialog-input').fill('gp1-copy');
  await page.getByTestId('project-import-file').setInputFiles(zipPath);
  await page.getByTestId('project-dialog-submit').click();
  await expect(page.getByTestId('project-card-gp1-copy')).toBeVisible();
  await shot(page, '08-imported.png');

  await page.getByTestId('project-open-gp1-copy').click();
  await expect(page).toHaveURL(/\/p\/gp1-copy\/dashboard$/);
  await expect(page.getByTestId('dashboard-view')).toBeVisible();
  await expect(page.getByTestId('dashboard-stage-data')).toContainText('2');
  await shot(page, '09-opened-copy.png');
});
