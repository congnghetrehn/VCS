// E2E P6.3.4: builder V4 trên bản sao crusher thật — tạo manual
// inject+expect trên timeline, YAML hai chiều, chạy draft cô lập thấy
// dấu kỳ vọng, lưu nạp lại, generated chỉ-đọc copy sang manual, tham
// số hóa thành project.* thấy trong thư viện, axe 0 serious/critical,
// ảnh acceptance. Không sửa examples gốc (bản sao tmp).
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Cổng riêng 4191 (4186 library, 4187/4188 sequences, 4189 generate).
const PORT = 4191;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const servers: ChildProcess[] = [];
let projectDir = '';

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-verify-builder-'));
  projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, {
    recursive: true,
    // .vcs là DB/evidence cục bộ (unit/CLI persist vào examples):
    // copy kèm làm e2e phụ thuộc thứ tự chạy (gate độc lập P6.3.5).
    filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
  });
  const server = spawn(
    join(process.cwd(), 'node_modules', '.bin', 'tsx'),
    [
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
    if (Date.now() > deadline) throw new Error('server e2e verify-builder không lên trong 90s');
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

test('builder V4 tạo manual inject+expect, YAML, draft, copy generated, tham số hóa P6.3.4', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.3.4');
  await mkdir(shotDir, { recursive: true });

  // Danh sách: manual/recorded/generated/template + badge chỉ-đọc.
  await page.goto(`${BASE}/p/crusher-sequence/verify/builder`);
  await expect(page.getByTestId('verify-builder-list')).toBeVisible();
  await expect(page.getByTestId('builder-tests-table')).toContainText('CR01_abort_starting');
  await page.screenshot({ path: join(shotDir, '01-builder-list.png'), fullPage: true });

  // Tạo test thủ công mới → editor timeline.
  await page.getByTestId('builder-create-path').fill('tests/manual/e2e-builder.test.yaml');
  await page.getByTestId('builder-create-id').fill('E2E-BUILDER');
  await page.getByTestId('builder-create').click();
  await expect(page.getByTestId('verify-builder-editor')).toBeVisible();
  await expect(page.getByTestId('builder-timeline')).toBeVisible();

  // Palette inject + thuộc tính equipment/fault qua picker + ô text.
  await page.getByTestId('builder-palette-inject').click();
  await expect(page.getByTestId('builder-card-steps-1')).toContainText('inject');
  await page.getByTestId('builder-card-steps-1').getByRole('button').first().click();
  await expect(page.getByTestId('builder-step-properties')).toBeVisible();
  const equipmentPicker = page.getByTestId('entity-picker-input').first();
  await equipmentPicker.fill('CR01');
  await equipmentPicker.press('Enter');
  await page.getByTestId('builder-prop-fault').fill('overload');

  // Kỳ vọng within $CR01.runFb == false (motor chưa chạy + overload).
  await page.getByTestId('builder-palette-expect-within').click();
  await expect(page.getByTestId('builder-card-expect-0')).toContainText('within');
  await page.getByTestId('builder-card-expect-0').getByRole('button').first().click();
  await page.getByTestId('builder-expr-input').fill('$CR01.runFb == false');
  await expect(page.getByTestId('builder-diagnostics')).toContainText(
    'Không có chẩn đoán — loader M3 sạch.',
    {
      timeout: 10_000,
    },
  );
  await page.screenshot({ path: join(shotDir, '02-builder-timeline.png'), fullPage: true });

  // Lưu + nạp lại: thẻ inject còn nguyên trên đĩa.
  await page.getByTestId('builder-save').click();
  await expect(page.getByTestId('builder-save-ok')).toContainText('e2e-builder.test.yaml');
  expect(existsSync(join(projectDir, 'tests/manual/e2e-builder.test.yaml'))).toBe(true);
  await page.reload();
  await expect(page.getByTestId('builder-card-steps-1')).toContainText('overload');

  // YAML hai chiều: mở tab, áp YAML hiện tại, timeline giữ nguyên.
  await page.getByTestId('builder-tab-yaml').click();
  await expect(page.getByTestId('builder-panel-yaml')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.getByTestId('builder-yaml-apply').click();
  await page.getByTestId('builder-tab-timeline').click();
  await expect(page.getByTestId('builder-card-steps-1')).toContainText('inject');

  // Chạy draft cô lập: dấu kỳ vọng + trạng thái xong, không bằng chứng.
  await page.getByTestId('builder-tab-draft').click();
  await expect(page.getByTestId('builder-panel-draft')).toContainText(
    'Nháp không phải bằng chứng: không ghi test-runs/coverage/FAT, sim đang chạy không bị chạm.',
  );
  await page.getByTestId('builder-draft-run').click();
  await expect(page.getByTestId('builder-draft-state')).toContainText('done', {
    timeout: 60_000,
  });
  await expect(page.getByTestId('builder-draft-marks')).toContainText('within');
  await page.screenshot({ path: join(shotDir, '03-builder-draft.png'), fullPage: true });
  expect(existsSync(join(projectDir, '.vcs/test-runs'))).toBe(false);

  // Tham số hóa: tick within → preview chữ ký khớp → lưu template.
  await page.getByTestId('builder-tab-parameterize').click();
  await expect(page.getByTestId('builder-panel-parameterize')).toBeVisible();
  await page.getByLabel('expect[0].within', { exact: true }).check();
  await page.getByTestId('builder-param-preview').click();
  await expect(page.getByTestId('builder-param-preview-result')).toContainText('CR01', {
    timeout: 15_000,
  });
  await page.getByTestId('builder-param-apply').click();
  await expect(page.getByTestId('builder-param-saved')).toContainText(
    'scenarios/project.manual.my_template.yaml',
    { timeout: 15_000 },
  );
  await page.screenshot({ path: join(shotDir, '04-builder-parameterize.png'), fullPage: true });

  // Template mới thấy trong thư viện V2.
  await page.goto(`${BASE}/p/crusher-sequence/verify/library`);
  await expect(page.locator('body')).toContainText('project.manual.my_template', {
    timeout: 15_000,
  });

  // Generated chỉ-đọc → copy sang manual giữ provenance.
  await page.goto(
    `${BASE}/p/crusher-sequence/verify/builder/CR01_abort_starting?path=${encodeURIComponent('tests/generated/motor/CR01.test.yaml')}`,
  );
  await expect(page.getByTestId('builder-readonly-note')).toBeVisible();
  await expect(page.getByTestId('builder-copy')).toBeVisible();
  await page.getByTestId('builder-copy-apply').click();
  await expect(page.getByTestId('builder-save-ok')).toContainText('copy', { timeout: 15_000 });
  await expect(page.getByTestId('builder-timeline')).toBeVisible();

  const axe = await new AxeBuilder({ page }).exclude('[data-testid="shell-inspector"]').analyze();
  expect(
    axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.html.slice(0, 160)}`)),
  ).toEqual([]);
});
