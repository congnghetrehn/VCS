// GP1 đoạn đầu (P6.0.5, G6.0): wizard tạo dự án từ I/O list →
// dashboard đếm thật → import I/O → tags → chạy sim → Test Center →
// xuất zip → nhập id mới → mở. Server workspace riêng port 4173,
// ảnh bằng chứng vào docs/acceptance/M6/G0/.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  axeClean,
  roleToken,
  seedSmokeGate,
  setRole,
  shot as gpShot,
  startGoldenServer,
} from './helpers.js';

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

// GP1 trọn gói (P6.7.2, docs/specs/M6-webapp-spec.md/§15.2): trên
// crusher-sequence mẫu — dữ liệu I/O+C&E → topology gợi ý thiết bị →
// controller SoftPlc build → chạy thử → sinh test (C&E + mẫu motor,
// sequence hiện ở verify/sequences) → regression gate → baseline →
// quy trình FAT builder (auto gắn set fat/SMOKE-1 + manual witness)
// → phiên auto + thủ công + punch + retest → ký witness + engineer
// → xuất gói FAT → verify ĐẠT qua UI. Mọi bước qua UI, không CLI;
// fixture duy nhất gieo trước: test smoke + set/gate (helpers) và
// token witness. Ảnh docs/acceptance/M6/P6.7.2/gp1-*.png.
test('GP1 trọn: crusher I/O→topology→controller→chạy→sinh test→gate→baseline→FAT→ký→gói verify', async ({
  page,
}) => {
  test.setTimeout(420_000);
  const witnessToken = roleToken('witness');
  const srv = await startGoldenServer({
    port: 4211,
    example: 'crusher-sequence',
    tokens: { witness: witnessToken },
    // Xóa topology + test đã sinh sẵn trên bản sao để đi đúng hành
    // trình từ trống: gán thiết bị (gợi ý C&E → áp → lưu, như
    // data-topology.spec) và sinh test ghi file mới thật (không phải
    // adoptable/superseded của bộ mẫu đã sinh trước).
    mutate: async (projectDir) => {
      await seedSmokeGate(projectDir);
      await rm(join(projectDir, 'plant', 'topology.yaml'), { force: true });
      await rm(join(projectDir, 'tests', 'generated'), {
        recursive: true,
        force: true,
      });
    },
  });
  const P = `${srv.base}/p/crusher-sequence`;
  try {
    await page.setViewportSize({ width: 1280, height: 800 });

    // Dashboard + dữ liệu I/O thật của dự án mẫu.
    await page.goto(`${P}/dashboard`);
    await expect(page.getByTestId('dashboard-view')).toBeVisible();
    await gpShot(page, 'gp1-01-dashboard.png');
    await page.goto(`${P}/data/io`);
    await expect(page.getByTestId('connection-badge').first()).toHaveText('Đã kết nối');
    await expect(page.getByTestId('tags-count')).toContainText(/\d+/);

    // Gán thiết bị: topology gợi ý từ C&E → áp → lưu.
    await page.goto(`${P}/data/topology`);
    await expect(page.getByTestId('topology-view')).toBeVisible();
    await expect(page.getByTestId('topology-empty-suggest')).toBeVisible({
      timeout: 30_000,
    });
    await page.getByTestId('topology-empty-suggest').click();
    await expect(page.getByTestId('topology-suggest-dialog')).toBeVisible();
    await expect(page.getByTestId('topology-suggest-dialog')).toContainText('C&E');
    await page.getByTestId('topology-suggest-apply').click();
    await expect(page.getByTestId('topology-editor')).toBeVisible();
    await expect(page.getByTestId('topology-node-BC01')).toBeVisible();
    await page.getByTestId('topology-save').click();
    await expect(page.getByTestId('topology-notice')).toContainText('topology.yaml');

    // Controller SoftPlc + logic mẫu: mở OB1, build OK.
    await page.goto(`${P}/controller/code`);
    await expect(page.getByTestId('plc-workspace')).toBeVisible();
    await page.getByTestId('plc-file-OB1.scl').click();
    await expect(page.getByTestId('plc-current-file')).toContainText('OB1.scl');
    await page.getByTestId('plc-build').click();
    await expect(page.getByTestId('plc-build-status')).toHaveText('Build OK', {
      timeout: 60_000,
    });

    // Chạy thử sim rồi tạm dừng.
    await page.goto(`${P}/run/overview`);
    await expect(page.getByTestId('run-overview-view')).toBeVisible();
    await page.getByTestId('btn-run').click();
    await expect(page.getByTestId('sim-state')).not.toHaveText('IDLE');
    await page.waitForTimeout(1_000);
    await page.getByTestId('btn-pause').click();

    // Sinh test: wizard C&E + mẫu motor (sequence kiểm ở màn riêng).
    await page.goto(`${P}/verify/generate?template=core.motor.start_stop`);
    await expect(page.getByTestId('verify-generate-step1')).toBeVisible();
    await page.getByTestId('verify-source-sequence').uncheck();
    await page.getByTestId('verify-generate-next').click();
    await expect(page.getByTestId('verify-generate-step2')).toBeVisible();
    await page.getByTestId('verify-generate-next').click();
    await expect(page.getByTestId('verify-generate-files')).toBeVisible();
    await expect(
      page.getByTestId('verify-gen-file-tests/generated/ce.test.yaml'),
    ).toBeVisible();
    await page.getByTestId('verify-generate-next').click();
    await expect(page.getByTestId('verify-generate-step4')).toBeVisible();
    await page.getByTestId('verify-generate-apply').click();
    await expect(page.getByTestId('verify-generate-result')).toContainText(
      /Đã ghi: [1-9]/,
      { timeout: 60_000 },
    );
    await expect(page.getByTestId('verify-generate-result')).toContainText(
      'written tests/generated/ce.test.yaml',
    );
    await page.goto(`${P}/verify/sequences`);
    await expect(page.locator('body')).toContainText(/GS|sequence/i);

    // Quy trình FAT từ builder: 1.1 manual witness + 1.2 auto SMOKE-1 set fat.
    await page.goto(`${P}/fat/procedures`);
    await page.getByTestId('fat-proc-id').fill('fat-gp1');
    await page.getByTestId('fat-proc-title').fill('FAT GP1 crusher');
    await page.getByTestId('fat-section-title-0').fill('Nghiệm thu');
    await page.getByTestId('fat-step-title-0-0').fill('Kiểm tra E-stop');
    await page.getByLabel('Bắt buộc chứng kiến').first().check();
    await page.getByRole('button', { name: 'Thêm bước' }).click();
    await page.getByTestId('fat-step-title-0-1').fill('Smoke AF01 không tự chạy');
    await page.getByLabel('Loại bước').nth(1).selectOption('auto');
    await page.getByLabel('Test id (auto)').fill('SMOKE-1');
    await page.getByLabel('Set id (auto)').fill('fat');
    await page.getByTestId('fat-validate').click();
    await expect(page.getByTestId('fat-notice')).toBeVisible();
    await page.getByTestId('fat-save').click();
    await expect(page.getByTestId('fat-procedure-fat-gp1')).toBeVisible({ timeout: 30_000 });


    // Regression gate xanh.
    await page.goto(`${P}/verify/dashboard`);
    await expect(page.getByTestId('verify-dashboard-view')).toBeVisible();
    await page.getByTestId('verify-dashboard-run-gate').click();
    await expect(page.getByTestId('verify-dashboard-gate')).toContainText('pass', {
      timeout: 180_000,
    });
    await gpShot(page, 'gp1-02-gate-pass.png');

    // Baseline khóa: gate run hash + cây sạch phải phủ cả
    // fat/procedures/fat-gp1.yaml (VF-E018/FAT-E010) nên quy trình
    // FAT soạn trước gate.
    await page.goto(`${P}/verify/baselines`);
    await page.getByTestId('baseline-label').fill('B-GP1');
    await page.getByTestId('baseline-preview').click();
    await expect(page.getByTestId('baseline-preview-panel')).toContainText(/pass/);
    await page.getByTestId('baseline-create').click();
    await expect(page.getByTestId('baseline-row-B-GP1')).toContainText('pass');
    const baselines = (await (
      await page.request.get(`${srv.base}/api/v1/baselines`)
    ).json()) as { items: Array<{ id: string; label: string }> };
    const baselineId = baselines.items.find((b) => b.label === 'B-GP1')?.id;
    expect(baselineId).toBeTruthy();


    // Phiên: tạo → ready(baseline) → start.
    await page.goto(`${P}/fat/sessions`);
    await page.getByTestId('fat-session-procedure').selectOption('fat-gp1');
    await page.getByTestId('fat-session-create').click();
    await expect(page.getByTestId('fat-session-detail')).toContainText('draft');
    const sessionId = page.url().split('/').pop() as string;
    expect(sessionId).toBeTruthy();
    await page.getByTestId('fat-session-baseline').fill(baselineId as string);
    await page.getByTestId('fat-session-ready').click();
    await expect(page.getByTestId('fat-session-detail')).toContainText('ready', {
      timeout: 30_000,
    });
    await page.getByTestId('fat-session-start').click();
    await expect(page.getByTestId('fat-session-detail')).toContainText('running', {
      timeout: 30_000,
    });

    // Bước auto chạy thật → pass + timeline.
    await page.getByTestId('fat-step-1.2').click();
    await expect(page.getByTestId('fat-step-panel')).toContainText('SMOKE-1');
    await page.getByTestId('fat-execute-run').click();
    await expect(page.getByTestId('fat-session-notice')).toContainText('pass', {
      timeout: 180_000,
    });
    await expect(page.getByTestId('fat-timeline')).toBeVisible();

    // Bước thủ công pass + tạo punch B từ bước.
    await page.getByTestId('fat-step-1.1').click();
    await page.getByTestId('fat-result-record').click();
    await expect(page.getByTestId('fat-session-notice')).toContainText('1.1: pass', {
      timeout: 30_000,
    });
    await page.getByTestId('fat-step-comment').fill('Nhãn E-stop mờ, cần thay nhãn');
    await page.getByTestId('fat-step-punch').click();
    await expect(page.getByTestId('fat-session-notice')).toContainText(/punch/i, {
      timeout: 30_000,
    });

    // Complete trước retest: phiên delta chỉ tạo từ phiên
    // completed/signed/closed (FAT-E027). Cổng ký chưa đạt vì
    // witness chưa xác nhận 1.1.
    await page.getByTestId('fat-session-complete').click();
    await expect(page.getByTestId('fat-session-detail')).toContainText('completed', {
      timeout: 30_000,
    });
    await expect(page.getByTestId('fat-gate-sign')).toContainText('CHƯA ĐẠT');

    // Retest lần 1 tạo phiên delta chứa bước 1.1 (ready, gắn baseline).
    const retestBtn = page.locator('[data-testid^="fat-retest-"]').first();
    await expect(retestBtn).toBeVisible({ timeout: 30_000 });
    await retestBtn.click();
    await expect(page.getByTestId('fat-session-notice')).toContainText(/delta \S+ 1\.1/, {
      timeout: 60_000,
    });
    const deltaNotice =
      (await page.getByTestId('fat-session-notice').textContent()) ?? '';
    const deltaId = /delta (\S+) 1\.1/.exec(deltaNotice)?.[1];
    expect(deltaId).toBeTruthy();
    await gpShot(page, 'gp1-03-fat-session.png');

    // Chạy lại bước 1.1 trong phiên delta → pass.
    await page.goto(`${P}/fat/sessions/${deltaId as string}`);
    await expect(page.getByTestId('fat-session-detail')).toContainText('ready');
    await page.getByTestId('fat-session-start').click();
    await expect(page.getByTestId('fat-session-detail')).toContainText('running', {
      timeout: 30_000,
    });
    await page.getByTestId('fat-step-1.1').click();
    await page.getByTestId('fat-result-record').click();
    await expect(page.getByTestId('fat-session-notice')).toContainText('1.1: pass', {
      timeout: 30_000,
    });

    // Ghi pass ở phiên delta tự verified punch liên quan: phiên cha
    // hiện [B] verified và nút Retest biến mất.
    await page.goto(`${P}/fat/sessions/${sessionId}`);
    await expect(page.getByTestId('fat-session-detail')).toContainText('completed');
    await page.getByTestId('fat-step-1.1').click();
    await expect(page.getByTestId('fat-session-detail')).toContainText(
      '[B] verified — 1.1 Kiểm tra E-stop',
      { timeout: 30_000 },
    );
    await expect(page.locator('[data-testid^="fat-retest-"]')).toHaveCount(0);

    // Đóng punch đã verified qua màn Punch.
    await page.goto(`${P}/fat/punch`);
    await expect(page.locator('body')).toContainText('1.1 Kiểm tra E-stop');
    // Nút chuyển trạng thái + mô tả chỉ hiện khi chọn punch.
    await page.getByRole('button', { name: /1\.1 Kiểm tra E-stop/ }).first().click();
    await expect(page.locator('body')).toContainText('Nhãn E-stop mờ');
    // Punch đã verified: chỉ còn chuyển closed (không có nút fixed —
    // server FSM từ chối verified→fixed PUN-E002).
    await expect(page.getByTestId('fat-punch-to-fixed')).toHaveCount(0);
    await page.getByTestId('fat-punch-to-closed').click();
    await expect(page.getByTestId('fat-punch-notice')).toContainText('closed', {
      timeout: 30_000,
    });
    await expect(page.locator('body')).toContainText('— closed');

    // Witness xác nhận + ký → engineer ký → signed.
    await page.goto(`${P}/fat/sessions/${sessionId}`);
    await expect(page.getByTestId('fat-gate-sign')).toContainText('CHƯA ĐẠT');
    await setRole(page, witnessToken);
    await page.goto(`${P}/fat/witness/${sessionId}`);
    await expect(page.getByTestId('fat-witness')).toBeVisible();
    await page.getByTestId('fat-witness-confirm-1.1').click();
    await expect(page.getByTestId('fat-witness-coverage-1.1')).toContainText('Đã chứng kiến', {
      timeout: 30_000,
    });
    await expect(page.getByTestId('fat-gate-sign')).toContainText('ĐẠT');
    await page.getByTestId('fat-sign-name').fill('Lan Witness');
    await page.getByTestId('fat-sign-submit').click();
    await expect(page.getByTestId('fat-sign-notice')).toContainText('chờ', { timeout: 30_000 });
    await setRole(page, null);
    await page.goto(`${P}/fat/sessions/${sessionId}`);
    await expect(page.getByTestId('fat-gate-sign')).toContainText('ĐẠT');
    await page.getByTestId('fat-sign-name').fill('Tiến Engineer');
    await page.getByTestId('fat-sign-submit').click();
    await expect(page.getByTestId('fat-signed')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('fat-session-detail')).toContainText('signed');

    // Xuất gói FAT + verify ĐẠT qua UI Reports.
    await page.goto(`${P}/reports`);
    await expect(page.getByTestId('reports-kind')).toBeVisible();
    await page.getByTestId('reports-source').selectOption(sessionId);
    await expect(page.getByTestId('reports-package-draft')).not.toBeChecked();
    const pkgPromise = page.waitForEvent('download', { timeout: 120_000 });
    await page.getByTestId('reports-package-btn').click();
    const pkg = await pkgPromise;
    const pkgPath = join(srv.root, 'gp1-package.zip');
    await pkg.saveAs(pkgPath);
    await expect(page.getByTestId('reports-history')).toContainText('fat.package.built', {
      timeout: 30_000,
    });
    await page.getByTestId('reports-verify-file').setInputFiles(pkgPath);
    await expect(page.getByTestId('reports-verify-result')).toContainText('ĐẠT', {
      timeout: 60_000,
    });
    await gpShot(page, 'gp1-04-package-verify.png');
    await axeClean(page, 'GP1 reports/package verify');
  } finally {
    await srv.stop();
  }
});
