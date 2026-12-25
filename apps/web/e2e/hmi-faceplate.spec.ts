// E2E P6.4.5: Faceplate HM-04 trên bản sao tạm motor-interlock có gắn
// MEM hmiStart/hmiStop + symbol onClick openFaceplate: danh sách →
// popup (lý do khóa thiếu MEM) → Start confirm 2 bước ghi tag →
// operator log có hàng → click symbol runtime + chuột phải Watch mở
// popup → axe 0 serious/critical → ảnh thật Help/acceptance.
// Không sửa examples gốc.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Cổng riêng 4205 (4204 hmi-trends).
const PORT = 4205;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let server: ChildProcess | undefined;
let projectDir = '';

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-hmi-faceplate-'));
  projectDir = join(root, 'motor-interlock');
  await cp(join(process.cwd(), 'examples', 'motor-interlock'), projectDir, { recursive: true });
  // Gắn MEM cho M01 trên bản sao: tag M free + signals + symbol click.
  const tagsPath = join(projectDir, 'tags', 'tags.yaml');
  const tags = await readFile(tagsPath, 'utf8');
  await writeFile(tagsPath, `${tags}  - name: HMI_START
    type: Bool
    area: M
    address: "%M0.0"
    controller: PLC1
    equipment: M01
    role: hmiStart
  - name: HMI_STOP
    type: Bool
    area: M
    address: "%M0.1"
    controller: PLC1
    equipment: M01
    role: hmiStop
`, 'utf8');
  const equipPath = join(projectDir, 'plant', 'equipment.yaml');
  const equip = await readFile(equipPath, 'utf8');
  await writeFile(equipPath, equip.replace(
    '    overloadOk: OVL_OK',
    '    overloadOk: OVL_OK\n    hmiStart: HMI_START\n    hmiStop: HMI_STOP',
  ), 'utf8');
  const screenPath = join(projectDir, 'hmi', 'screens', 'overview.json');
  const screen = JSON.parse(await readFile(screenPath, 'utf8')) as {
    widgets: Array<Record<string, unknown>>;
  };
  for (const widget of screen.widgets) {
    if (widget['id'] === 'motor') widget['onClick'] = { openFaceplate: true };
  }
  await writeFile(screenPath, JSON.stringify(screen, null, 2), 'utf8');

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
    if (Date.now() > deadline) throw new Error('server e2e hmi-faceplate không lên trong 90s');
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

test('Faceplate HM-04 P6.4.5', async ({ page }) => {
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.4.5');
  const helpDir = join(process.cwd(), 'apps', 'web', 'public', 'help');
  await mkdir(shotDir, { recursive: true });

  // Danh sách faceplate: M01 ra lệnh được (có MEM start/stop).
  await page.goto(`${BASE}/p/motor-interlock/hmi/faceplates`);
  await expect(page.getByTestId('hmi-faceplates-view')).toBeVisible();
  await expect(page.getByTestId('faceplate-card-M01')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('faceplate-card-state-M01')).toContainText('Ra lệnh được');

  // Chạy sim vài giây để lịch sử bền có mẫu cho mini trend.
  await page.getByRole('button', { name: 'Chạy', exact: true }).first().click();
  await page.waitForTimeout(3500);

  // Popup: trạng thái + hiển thị + lý do khóa lệnh thiếu MEM (auto).
  await page.getByTestId('faceplate-open-M01').click();
  await expect(page.getByTestId('faceplate-popup')).toBeVisible();
  await expect(page.getByTestId('faceplate-status')).toBeVisible();
  await expect(page.getByTestId('faceplate-display-runFb')).toBeVisible();
  await expect(page.getByTestId('faceplate-cmd-auto')).toBeDisabled();
  await expect(page.getByTestId('faceplate-reason-auto')).toContainText('hmiAuto');
  await expect(page.getByTestId('faceplate-trend')).toBeVisible();

  // Start nguy hiểm: arm → confirm sau 300ms → gửi lệnh pulse MEM.
  await page.getByTestId('faceplate-cmd-start').click();
  await page.waitForTimeout(400);
  await page.getByTestId('faceplate-cmd-start').click();
  await expect(page.getByTestId('faceplate-notice')).toBeVisible({ timeout: 10_000 });
  await expectAxeClean(page);
  await page.screenshot({ path: join(shotDir, 'hmi-faceplate.png') });
  await page.screenshot({ path: join(helpDir, 'hmi-faceplate-light.png') });
  await page.getByTestId('faceplate-close').click();
  await expect(page.getByTestId('faceplate-popup')).toHaveCount(0);

  // Operator log có hàng HMI_START từ faceplate.
  await page.goto(`${BASE}/p/motor-interlock/hmi/operator-log`);
  await expect(page.getByText('HMI_START').first()).toBeVisible({ timeout: 10_000 });

  // Click symbol runtime mở faceplate.
  await page.goto(`${BASE}/p/motor-interlock/hmi/runtime/overview`);
  await expect(page.getByTestId('hmi-runtime-view')).toBeVisible();
  await page.getByTestId('hmi-symbol-click-motor').click();
  await expect(page.getByTestId('faceplate-popup')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('faceplate-close').click();

  // Chuột phải Watch mở faceplate: thêm tag HMI_START vào watch rồi
  // dispatch contextmenu trên hàng.
  await page.goto(`${BASE}/p/motor-interlock/run/watch`);
  await expect(page.getByTestId('run-watch-view')).toBeVisible();
  const addInput = page.locator('[data-testid^="watch-add-tag-"]').first();
  await addInput.fill('HMI_START');
  await page.locator('[data-testid^="watch-add-tag-btn-"]').first().click();
  const row = page.getByTestId('watch-row-HMI_START').first();
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.dispatchEvent('contextmenu');
  await expect(page.getByTestId('faceplate-popup')).toBeVisible({ timeout: 10_000 });
  await expectAxeClean(page);
});
