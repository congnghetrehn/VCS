// E2E P6.7.4 đợt 2 — journey thật 5 cụm legacy trên crusher-sequence:
// PLC (mở file/build) → Plant (thiết bị) → Comms (gateway/adapter) →
// Test Center (chạy suite) → HMI designer (chrome/panel), assert
// affordance (một primary mỗi vùng chính, select/input có nhãn, header
// bảng), Ctrl+K "C&E" ra ma trận legacy (OQ-704), phím End/Home/Arrow
// ở nav legacy focus không rơi BODY (OQ-709), axe 0 serious/critical
// từng màn chạm. Server riêng bản sao crusher cổng 4223.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const PORT = 4223;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const P = `${BASE}/p/crusher-sequence`;

let server: ChildProcess | undefined;
let root = '';

test.beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'vcs-p674-2-'));
  const dir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), dir, { recursive: true });
  server = spawn(
    'npx',
    ['-y', 'tsx', 'apps/cli/src/index.ts', 'serve', dir, '--port', String(PORT), '--no-comms'],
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
    if (Date.now() > deadline) throw new Error('server journey đợt 2 không lên trong 90s');
    await new Promise((r) => setTimeout(r, 500));
  }
});

test.afterAll(async () => {
  if (server?.pid !== undefined) {
    try {
      process.kill(-server.pid, 'SIGKILL');
    } catch {
      server.kill('SIGKILL');
    }
  }
  await rm(root, { recursive: true, force: true });
});

async function expectAxeClean(page: Page, screen: string): Promise<void> {
  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${screen}: ${v.id}: ${v.help}`),
  ).toEqual([]);
}

/** Mọi select/input/textarea đang hiện trong vùng đều có nhãn (label
 * bọc, label[for], aria-label hoặc aria-labelledby). */
async function expectControlsLabelled(page: Page, scopeTestId: string): Promise<void> {
  const unlabelled = await page.evaluate((scope) => {
    const rootEl = document.querySelector(`[data-testid="${scope}"]`) ?? document.body;
    const out: string[] = [];
    for (const el of rootEl.querySelectorAll<HTMLElement>('select, input, textarea')) {
      const input = el as HTMLInputElement;
      if (input.type === 'hidden' || input.type === 'file') continue;
      if (el.getAttribute('aria-hidden') === 'true') continue; // textarea IME của Monaco
      if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') continue;
      const labelled =
        (el.getAttribute('aria-label') ?? '') !== '' ||
        el.getAttribute('aria-labelledby') !== null ||
        el.closest('label') !== null ||
        (el.id !== '' && document.querySelector(`label[for="${el.id}"]`) !== null);
      if (!labelled) out.push(el.getAttribute('data-testid') ?? el.tagName);
    }
    return out;
  }, scopeTestId);
  expect(unlabelled).toEqual([]);
}

test('journey 5 cụm legacy: PLC → Plant → Comms → Test → HMI designer', async ({ page }) => {
  test.setTimeout(420_000);

  // --- PLC: build trạng thái, mở file, một primary (Lưu), nhãn đủ ---
  await page.goto(`${P}/controller/code`);
  await expect(page.getByTestId('plc-workspace')).toBeVisible();
  await expect(page.getByTestId('nav-plc')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('plc-build-status')).toContainText('Build OK');
  await page.getByTestId('plc-file-OB1.scl').click();
  await expect(page.getByTestId('plc-current-file')).toContainText('OB1.scl');
  await expect(page.getByTestId('plc-editor')).toBeVisible();
  await expect(page.getByRole('textbox', { name: /PLC/ })).toHaveCount(1);
  await expect(
    page.getByTestId('plc-workspace').locator('button[data-variant="primary"]'),
  ).toHaveCount(1);
  await expectControlsLabelled(page, 'plc-workspace');
  await expectAxeClean(page, 'plc');

  // --- Plant: gợi ý + thiết bị, primary duy nhất từng tab ---
  await page.goto(`${P}/model/equipment`);
  await expect(page.getByTestId('designer-stats')).toBeVisible();
  await expect(page.getByTestId('nav-plant')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('button[data-variant="primary"]:visible')).toHaveCount(1);
  await page.getByTestId('designer-tab-equipment').click();
  await expect(page.locator('[data-testid^="equipment-"]').first()).toBeVisible();
  await expect(page.getByTestId('equipment-add-id')).toBeVisible();
  await expectControlsLabelled(page, 'legacy-route');
  await expectAxeClean(page, 'plant');

  // --- Comms: trạng thái gateway/adapter, không primary lạc ---
  await page.goto(`${P}/controller/adapters`);
  await expect(page.getByTestId('comms-adapters')).toBeVisible();
  await expect(page.getByTestId('comms-adapters')).toContainText('PLCSIM');
  await expect(page.getByTestId('nav-comms')).toHaveAttribute('aria-selected', 'true');
  await expectControlsLabelled(page, 'legacy-route');
  await expectAxeClean(page, 'comms');

  // --- Test Center: chạy suite thật, bảng kết quả header + mật độ ---
  await page.goto(`${P}/verify/test-center`);
  await expect(page.getByTestId('test-center')).toBeVisible();
  await expect(page.getByTestId('test-run')).toHaveAttribute('data-variant', 'primary');
  await expectControlsLabelled(page, 'test-center');
  await page.getByTestId('test-run').click();
  await expect(page.getByTestId('test-summary')).toContainText('PASS', { timeout: 90_000 });
  await expect(page.locator('[data-testid="test-center"] table thead th')).toHaveCount(3);
  await expect(page.getByTestId('test-density-comfortable')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByTestId('test-density-compact').click();
  await expect(page.getByTestId('test-density-compact')).toHaveAttribute('aria-pressed', 'true');
  await expectAxeClean(page, 'test');

  // --- HMI: workspace → designer chrome/panel, một primary Publish ---
  await page.goto(`${P}/hmi/screens`);
  await expect(page.getByTestId('hmi-workspace-view')).toBeVisible();
  // Crusher mẫu chưa có màn HMI: tạo màn thật qua form workspace.
  await page.getByTestId('hmi-ws-new-id').fill('journey-screen');
  await page.getByTestId('hmi-ws-new-title').fill('Journey Screen');
  await page.getByTestId('hmi-ws-create').click();
  await expect(page.getByTestId('hmi-screen-card-journey-screen')).toBeVisible();
  await page.getByTestId('hmi-open-designer-journey-screen').click();
  await expect(page.getByTestId('hmi-designer')).toBeVisible();
  await expect(page.getByTestId('hmi-publish')).toHaveAttribute('data-variant', 'primary');
  await expect(
    page.getByTestId('hmi-designer').locator('button[data-variant="primary"]'),
  ).toHaveCount(1);
  await expect(page.locator('[data-testid^="hmi-palette-"]').first()).toBeVisible();
  await expectControlsLabelled(page, 'hmi-designer');
  await expectAxeClean(page, 'hmi-designer');
});

test('OQ-704 Ctrl+K "C&E" ra ma trận legacy phân biệt Design review', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`${P}/dashboard`);
  await expect(page.getByTestId('shell')).toBeVisible();
  await page.keyboard.press('Control+k');
  await expect(page.getByTestId('command-palette')).toBeVisible();
  await page.getByTestId('palette-input').fill('C&E');
  const items = page.getByTestId('palette-item');
  await expect(items.filter({ hasText: 'Ma trận C&E (legacy)' })).toHaveCount(1);
  await expect(items.filter({ hasText: 'Design review C&E' })).toHaveCount(1);
  await items.filter({ hasText: 'Ma trận C&E (legacy)' }).click();
  await expect(page).toHaveURL(/\/p\/crusher-sequence\/data\/ce$/);
  await expect(page.getByTestId('ce-matrix')).toBeVisible();
});

test('OQ-709 End/Home/Arrow ở nav legacy: focus không rơi BODY', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`${P}/data/io`);
  await expect(page.getByTestId('nav-tags')).toBeVisible();
  await page.getByTestId('nav-tags').focus();
  // ArrowRight: Tags → PLC, focus ở tab PLC.
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/\/controller\/code$/);
  await expect(page.getByTestId('nav-plc')).toBeFocused();
  // Home: về tab đầu Tags, focus ở tab Tags.
  await page.keyboard.press('Home');
  await expect(page).toHaveURL(/\/data\/io$/);
  await expect(page.getByTestId('nav-tags')).toBeFocused();
  // End: tab cuối HMI là shell riêng — focus phải vào tiêu đề màn HMI,
  // không rơi BODY (lỗi OQ-709).
  await page.keyboard.press('End');
  await expect(page).toHaveURL(/\/hmi\/screens$/);
  await expect(page.getByTestId('hmi-workspace-view')).toBeVisible();
  await expect
    .poll(async () =>
      page.evaluate(() => document.activeElement?.tagName ?? 'NONE'),
    )
    .not.toBe('BODY');
  const focused = await page.evaluate(() => ({
    tag: document.activeElement?.tagName ?? '',
    text: (document.activeElement?.textContent ?? '').trim(),
    routeFocus: document.activeElement?.hasAttribute('data-route-focus') ?? false,
  }));
  expect(focused.routeFocus).toBe(true);
  expect(focused.tag).toBe('H1');
});
