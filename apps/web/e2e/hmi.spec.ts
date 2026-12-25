// E2E HMI (§13.3, P4.8).
// Spawn server riêng trên bản sao tạm examples/motor-interlock (đã có
// hmi/screens/overview.json) ở cổng 4174.
// #1 runtime: màn hình overview render + nút START momentary ghi START_PB
//   true khi giữ, false khi nhả (quan sát qua tab Tags ở trang thứ 2).
// #2 designer: thêm widget text → sửa nhãn → Publish → runtime thấy widget
//   mới; xóa widget → Publish → runtime không còn widget đó.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const PORT = 4174;
const BASE = `http://127.0.0.1:${String(PORT)}`;

// P6.4.3: designer trong shell bị sidebar/panel bóp canvas ở viewport
// 1280 — kéo 10 đơn vị logic chỉ còn ~4px client, dưới ngưỡng cử chỉ
// tin cậy. Màn hình kỹ thuật rộng là điều kiện vận hành designer.
test.use({ viewport: { width: 1920, height: 1080 } });

let server: ChildProcess | undefined;
let tmpDir: string | undefined;

async function waitForHealth(timeoutMs = 30_000): Promise<void> {
  const start = Date.now();
  for (;;) {
    try {
      const res = await fetch(`${BASE}/api/v1/env/health`);
      if (res.ok) return;
    } catch {
      // Chưa lên — thử lại.
    }
    if (Date.now() - start > timeoutMs) throw new Error('server hmi không lên');
    await new Promise((r) => setTimeout(r, 200));
  }
}

test.beforeAll(async () => {
  tmpDir = await mkdtemp(join(tmpdir(), 'p48-e2e-'));
  await cp('examples/motor-interlock', tmpDir, { recursive: true });
  server = spawn('pnpm', ['vcs', 'serve', tmpDir, '--port', String(PORT)], {
    cwd: process.cwd(),
    stdio: 'ignore',
    detached: true,
  });
  await waitForHealth();
});

test.afterAll(async () => {
  if (server !== undefined && server.pid !== undefined) {
    process.kill(-server.pid, 'SIGTERM');
    server = undefined;
  }
  if (tmpDir !== undefined) {
    await rm(tmpDir, { recursive: true, force: true });
    tmpDir = undefined;
  }
});

// P6.4.3: nav HMI vào workspace; runtime/designer là route riêng
// mở từ thẻ màn hình (không còn toggle mode trong legacy HmiView).
async function openHmiScreen(page: Page, mode: 'runtime' | 'designer'): Promise<void> {
  // Từ legacy: nút nav-hmi; từ runtime/designer/workspace shell: link
  // về workspace (exit designer cũng về workspace, không có nav-hmi).
  // Phải chờ một trong ba mốc hiện rồi mới rẽ nhánh: count() ngay sau
  // designer-exit có thể thấy cả workspace lẫn back chưa render và
  // chọn nhầm nav-hmi (chỉ có ở legacy) → click chờ hết timeout
  // (flake CI PR #203 attempt 1+3, hmi.spec:295).
  await page.waitForFunction(() =>
    ['hmi-workspace-view', 'hmi-back-workspace', 'nav-hmi'].some((id) => {
      const el = document.querySelector(`[data-testid="${id}"]`);
      return el !== null && el.checkVisibility();
    }),
  );
  if ((await page.getByTestId('hmi-workspace-view').count()) === 0) {
    const back = page.getByTestId('hmi-back-workspace');
    if ((await back.count()) > 0) await back.click();
    else await page.getByTestId('nav-hmi').click();
  }
  await expect(page.getByTestId('hmi-workspace-view')).toBeVisible();
  await page.getByTestId(`hmi-open-${mode}-overview`).click();
  await expect(page.getByTestId(`hmi-${mode}-view`)).toBeVisible();
}

test('E2E HMI runtime: overview render + START momentary giữ/nhả', async ({ page, context }) => {
  await page.goto(`${BASE}/legacy/tags`);
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');

  // Trang thứ 2 quan sát giá trị tag qua tab Tags.
  const tagsPage = await context.newPage();
  await tagsPage.goto(`${BASE}/legacy/tags`);
  await expect(tagsPage.getByTestId('connection-badge')).toHaveText('Đã kết nối');
  await expect(tagsPage.getByTestId('value-START_PB')).toHaveText('FALSE');

  await openHmiScreen(page, 'runtime');
  await expect(page.getByTestId('hmi-runtime')).toBeVisible();
  await expect(page.getByTestId('hmi-runtime').getByText('Motor Interlock — Overview')).toBeVisible();
  const startBtn = page.getByTestId('hmi-button-btn-start');
  await expect(startBtn).toBeVisible();
  await expect(startBtn).toBeEnabled();
  await expect(page.getByTestId('hmi-button-btn-stop')).toBeVisible();
  await expect(page.getByTestId('hmi-button-btn-reset')).toBeVisible();

  // Giữ START → START_PB true; nhả → false (server cũng tự nhả khi WS đóng).
  await startBtn.hover();
  await page.mouse.down();
  await expect(tagsPage.getByTestId('value-START_PB')).toHaveText('TRUE', { timeout: 5000 });
  await page.mouse.up();
  await expect(tagsPage.getByTestId('value-START_PB')).toHaveText('FALSE', { timeout: 5000 });

  await tagsPage.close();
});

test('E2E HMI runtime: momentary nhả khi pointercancel / blur cửa sổ (§11.6)', async ({ page, context }) => {
  await page.goto(`${BASE}/legacy/tags`);
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');

  const tagsPage = await context.newPage();
  await tagsPage.goto(`${BASE}/legacy/tags`);
  await expect(tagsPage.getByTestId('connection-badge')).toHaveText('Đã kết nối');
  await expect(tagsPage.getByTestId('value-START_PB')).toHaveText('FALSE');

  await openHmiScreen(page, 'runtime');
  await expect(page.getByTestId('hmi-runtime')).toBeVisible();
  const startBtn = page.getByTestId('hmi-button-btn-start');
  await expect(startBtn).toBeEnabled();

  // pointercancel (trình duyệt ngắt cử chỉ) cũng phải nhả.
  await startBtn.hover();
  await page.mouse.down();
  await expect(tagsPage.getByTestId('value-START_PB')).toHaveText('TRUE', { timeout: 5000 });
  await startBtn.dispatchEvent('pointercancel');
  await expect(tagsPage.getByTestId('value-START_PB')).toHaveText('FALSE', { timeout: 5000 });

  // Blur cửa sổ khi đang giữ cũng phải nhả (không chờ pointerup).
  await startBtn.hover();
  await page.mouse.down();
  await expect(tagsPage.getByTestId('value-START_PB')).toHaveText('TRUE', { timeout: 5000 });
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(tagsPage.getByTestId('value-START_PB')).toHaveText('FALSE', { timeout: 5000 });
  await page.mouse.up();

  await tagsPage.close();
});

test('E2E HMI designer: thêm text → Publish → runtime thấy; xóa → Publish → hết', async ({ page }) => {
  await page.goto(`${BASE}/legacy/tags`);
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');
  await openHmiScreen(page, 'designer');
  await expect(page.getByTestId('hmi-designer')).toBeVisible();

  await page.getByTestId('hmi-palette-text').click();
  await expect(page.getByTestId('hmi-widget-frame-text')).toBeVisible();
  // Widget mới tự được chọn sau khi thêm từ palette.
  await expect(page.getByTestId('hmi-selection-info')).toContainText('text');
  await page.getByTestId('hmi-prop-text').fill('E2E-DESIGNER');
  await expect(page.getByTestId('hmi-canvas')).toContainText('E2E-DESIGNER');

  const put1 = page.waitForResponse(
    (resp) => resp.url().includes('/api/v1/hmi/screens/overview') && resp.request().method() === 'PUT',
  );
  await page.getByTestId('hmi-publish').click();
  await put1;
  await page.getByTestId('hmi-designer-exit').click();
  await openHmiScreen(page, 'runtime');
  await expect(page.getByTestId('hmi-runtime')).toBeVisible();
  await expect(page.getByText('E2E-DESIGNER')).toBeVisible();

  // Dọn: xóa widget vừa thêm rồi Publish lại.
  await openHmiScreen(page, 'designer');
  await expect(page.getByTestId('hmi-designer')).toBeVisible();
  {
    const canvasEl = page.getByTestId('hmi-canvas');
    await canvasEl.scrollIntoViewIfNeeded();
    const box = await canvasEl.boundingBox();
    if (box === null) throw new Error('không lấy được bounding box canvas');
    await page.mouse.click(box.x + (20 / 1280) * box.width, box.y + (15 / 720) * box.height);
  }
  await expect(page.getByTestId('hmi-selection-info')).toContainText('text');
  await page.getByTestId('hmi-delete').click();
  await expect(page.getByTestId('hmi-widget-frame-text')).toHaveCount(0);
  const put2 = page.waitForResponse(
    (resp) => resp.url().includes('/api/v1/hmi/screens/overview') && resp.request().method() === 'PUT',
  );
  await page.getByTestId('hmi-publish').click();
  await put2;
  await page.getByTestId('hmi-designer-exit').click();
  await expect(page.getByText('E2E-DESIGNER')).toHaveCount(0);
});

test('E2E HMI designer Phase 1: rubber-band chọn 2 nút → Shift+click → nudge → undo → Delete/undo', async ({ page }) => {
  await page.goto(`${BASE}/legacy/tags`);
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');
  await openHmiScreen(page, 'designer');
  await expect(page.getByTestId('hmi-designer')).toBeVisible();

  // Tọa độ logic màn hình 1280×720 → client theo bounding box canvas.
  const canvas = page.getByTestId('hmi-canvas');
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (box === null) throw new Error('không lấy được bounding box canvas');
  const at = (lx: number, ly: number): { x: number; y: number } => ({
    x: box.x + (lx / 1280) * box.width,
    y: box.y + (ly / 720) * box.height,
  });

  // Kéo khung (50,320)→(370,390): giao btn-start (60,330,140,56) và
  // btn-stop (220,330,140,56); btn-reset bắt đầu x=380 nên không bị chọn.
  const from = at(50, 320);
  const to = at(370, 390);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
  const info = page.getByTestId('hmi-selection-info');
  await expect(info).toContainText('2');
  await expect(info).toContainText('btn-start');
  await expect(info).toContainText('btn-stop');
  await expect(info).toContainText('(60, 330)');
  await expect(page.getByTestId('hmi-props-multi')).toBeVisible();

  // Shift+click tâm btn-reset (450,358) cộng thêm, Shift+click lại bỏ ra.
  const reset = at(450, 358);
  await page.keyboard.down('Shift');
  await page.mouse.click(reset.x, reset.y);
  await page.keyboard.up('Shift');
  await expect(info).toContainText('3');
  await page.keyboard.down('Shift');
  await page.mouse.click(reset.x, reset.y);
  await page.keyboard.up('Shift');
  await expect(info).toContainText('2');

  // Nudge Shift+→ = +10 px: bbox x 60 → 70; Ctrl+Z trả lại 60.
  await page.keyboard.press('Shift+ArrowRight');
  await expect(info).toContainText('(70, 330)');
  await page.keyboard.press('Control+z');
  await expect(info).toContainText('(60, 330)');

  // Delete xóa cả hai, Ctrl+Z khôi phục.
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('hmi-widget-frame-btn-start')).toHaveCount(0);
  await expect(page.getByTestId('hmi-widget-frame-btn-stop')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('hmi-widget-frame-btn-start')).toBeVisible();
  await expect(page.getByTestId('hmi-widget-frame-btn-stop')).toBeVisible();
});

test('E2E HMI designer Phase 2: kéo widget → resize góc → kéo tập chọn, mỗi thao tác một undo', async ({ page }) => {
  await page.goto(`${BASE}/legacy/tags`);
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');
  await openHmiScreen(page, 'designer');
  await expect(page.getByTestId('hmi-designer')).toBeVisible();

  const canvas = page.getByTestId('hmi-canvas');
  // Đo lại bounding box trước mỗi lần kéo: layout có thể dịch khi panel/
  // trạng thái nháp đổi, tọa độ logic kỳ vọng vẫn giữ nguyên.
  const drag = async (x1: number, y1: number, x2: number, y2: number): Promise<void> => {
    await canvas.scrollIntoViewIfNeeded();
    await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
    if (box === null) throw new Error('không lấy được bounding box canvas');
    const at = (lx: number, ly: number): { x: number; y: number } => ({
      x: box.x + (lx / 1280) * box.width,
      y: box.y + (ly / 720) * box.height,
    });
    const from = at(x1, y1);
    const to = at(x2, y2);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
  };
  const info = page.getByTestId('hmi-selection-info');

  // Kéo btn-start (60,330,140,56) từ tâm (130,358) thêm (+40,+20) logic;
  // snap lưới 10 giữ nguyên lượng này → (100,350). Một Ctrl+Z trả về.
  await drag(130, 358, 170, 378);
  await expect(info).toContainText('btn-start');
  await expect(info).toContainText('(100, 350)');
  await page.keyboard.press('Control+z');
  await expect(info).toContainText('(60, 330)');

  // Resize tay nắm se tại góc (200,386) kéo (+30,+14): cạnh phải 230 snap
  // 230, cạnh dưới 400 snap 400 → w=170, h=70. Một Ctrl+Z trả 140×56.
  await expect(page.getByTestId('hmi-resize-handle-se')).toBeVisible();
  await drag(200, 386, 230, 400);
  await expect(page.getByTestId('hmi-prop-w')).toHaveValue('170');
  await expect(page.getByTestId('hmi-prop-h')).toHaveValue('70');
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('hmi-prop-w')).toHaveValue('140');
  await expect(page.getByTestId('hmi-prop-h')).toHaveValue('56');

  // Rubber-band chọn btn-start+btn-stop rồi kéo một nút trong tập chọn:
  // cả cụm dịch (+20,0), bbox x 60 → 80; một Ctrl+Z trả lại.
  await drag(45, 315, 370, 390);
  await expect(info).toContainText('2');
  await expect(info).toContainText('(60, 330)');
  await drag(130, 358, 150, 358);
  await expect(info).toContainText('(80, 330)');
  await page.keyboard.press('Control+z');
  await expect(info).toContainText('(60, 330)');
});

test('E2E HMI designer Phase 3: Group → kéo cụm → vào trong sửa con → copy/paste → Publish → Ungroup', async ({ page }) => {
  await page.goto(`${BASE}/legacy/tags`);
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');
  await openHmiScreen(page, 'designer');
  await expect(page.getByTestId('hmi-designer')).toBeVisible();

  const canvas = page.getByTestId('hmi-canvas');
  const at = async (lx: number, ly: number): Promise<{ x: number; y: number }> => {
    await canvas.scrollIntoViewIfNeeded();
    await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
    if (box === null) throw new Error('không lấy được bounding box canvas');
    return { x: box.x + (lx / 1280) * box.width, y: box.y + (ly / 720) * box.height };
  };
  const drag = async (x1: number, y1: number, x2: number, y2: number): Promise<void> => {
    const from = await at(x1, y1);
    const to = await at(x2, y2);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
  };
  const info = page.getByTestId('hmi-selection-info');

  // Rubber-band chọn btn-start+btn-stop rồi Group: group (60,330) 300×56.
  await drag(45, 315, 370, 390);
  await expect(info).toContainText('2');
  await expect(page.getByTestId('hmi-group')).toBeEnabled();
  await page.getByTestId('hmi-group').click();
  await expect(page.getByTestId('hmi-widget-frame-group')).toBeVisible();
  await expect(info).toContainText('group');
  await expect(info).toContainText('(60, 330)');
  await expect(page.getByTestId('hmi-group')).toBeDisabled();
  await expect(page.getByTestId('hmi-ungroup')).toBeEnabled();

  // Kéo cả cụm +20 → group (80,330), button con đi theo.
  await drag(130, 358, 150, 358);
  await expect(info).toContainText('(80, 330)');

  // Double-click vào group: sửa con btn-start (tuyệt đối 80,330), kéo con
  // +10 → (90,330); Esc thoát ra chọn lại group; undo trả con về chỗ cũ.
  const dbl = await at(150, 358);
  await page.mouse.dblclick(dbl.x, dbl.y);
  await expect(page.getByTestId('hmi-entered-group')).toContainText('group');
  await expect(info).toContainText('btn-start');
  await expect(info).toContainText('(80, 330)');
  await drag(150, 358, 160, 358);
  await expect(info).toContainText('(90, 330)');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('hmi-entered-group')).toHaveCount(0);
  await expect(info).toContainText('group');
  await expect(info).toContainText('(80, 330)');
  await page.keyboard.press('Control+z');

  // Copy/paste group: dán lần 1 group_2 tại (100,350), lần 2 group_3 tại
  // (120,370) — offset dồn, id không trùng. Xóa cả hai bản dán.
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await expect(info).toContainText('group_2');
  await expect(info).toContainText('(100, 350)');
  await page.keyboard.press('Control+v');
  await expect(info).toContainText('group_3');
  await expect(info).toContainText('(120, 370)');
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('hmi-widget-frame-group_3')).toHaveCount(0);
  const pasteClick = await at(110, 360);
  await page.mouse.click(pasteClick.x, pasteClick.y);
  await expect(info).toContainText('group_2');
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('hmi-widget-frame-group_2')).toHaveCount(0);

  // Publish: runtime button trong group đúng vị trí tuyệt đối (80/1280,
  // 240/1280 bề ngang) — khóa lỗi offset htmlControls Phase 0.
  const put1 = page.waitForResponse(
    (resp) => resp.url().includes('/api/v1/hmi/screens/overview') && resp.request().method() === 'PUT',
  );
  await page.getByTestId('hmi-publish').click();
  await put1;
  await page.getByTestId('hmi-designer-exit').click();
  await openHmiScreen(page, 'runtime');
  await expect(page.getByTestId('hmi-runtime')).toBeVisible();
  const runtimeBox = await page.getByTestId('hmi-runtime').boundingBox();
  const startBox = await page.getByTestId('hmi-button-btn-start').boundingBox();
  const stopBox = await page.getByTestId('hmi-button-btn-stop').boundingBox();
  if (runtimeBox === null || startBox === null || stopBox === null) throw new Error('thiếu bounding box runtime');
  expect(Math.abs((startBox.x - runtimeBox.x) / runtimeBox.width - 80 / 1280)).toBeLessThan(0.01);
  expect(Math.abs((stopBox.x - runtimeBox.x) / runtimeBox.width - 240 / 1280)).toBeLessThan(0.01);

  // Dọn: vào lại designer, Ungroup bằng phím tắt, nudge cụm về (60,330),
  // Publish khôi phục màn hình gốc cho test khác.
  await openHmiScreen(page, 'designer');
  await expect(page.getByTestId('hmi-designer')).toBeVisible();
  const groupClick = await at(150, 358);
  await page.mouse.click(groupClick.x, groupClick.y);
  await expect(info).toContainText('group');
  await page.keyboard.press('Control+Shift+g');
  await expect(info).toContainText('2');
  await expect(info).toContainText('btn-start');
  await expect(info).toContainText('(80, 330)');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(info).toContainText('(60, 330)');
  const put2 = page.waitForResponse(
    (resp) => resp.url().includes('/api/v1/hmi/screens/overview') && resp.request().method() === 'PUT',
  );
  await page.getByTestId('hmi-publish').click();
  await put2;
  await page.getByTestId('hmi-designer-exit').click();
  await openHmiScreen(page, 'runtime');
  await expect(page.getByTestId('hmi-runtime')).toBeVisible();
});

test('E2E HMI designer Phase 3: lock chặn kéo/xóa; clipboard sống qua thoát/vào designer', async ({ page }) => {
  await page.goto(`${BASE}/legacy/tags`);
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');
  await openHmiScreen(page, 'designer');
  await expect(page.getByTestId('hmi-designer')).toBeVisible();

  const canvas = page.getByTestId('hmi-canvas');
  const at = async (lx: number, ly: number): Promise<{ x: number; y: number }> => {
    await canvas.scrollIntoViewIfNeeded();
    await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
    if (box === null) throw new Error('không lấy được bounding box canvas');
    return { x: box.x + (lx / 1280) * box.width, y: box.y + (ly / 720) * box.height };
  };
  const drag = async (x1: number, y1: number, x2: number, y2: number): Promise<void> => {
    const from = await at(x1, y1);
    const to = await at(x2, y2);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
  };
  const info = page.getByTestId('hmi-selection-info');

  // Chọn btn-reset (380,330), khóa: kéo không đi, Delete không xóa.
  const reset = await at(450, 358);
  await page.mouse.click(reset.x, reset.y);
  await expect(info).toContainText('btn-reset');
  await page.getByTestId('hmi-lock').click();
  await expect(page.getByTestId('hmi-lock')).toHaveText('Mở khóa');
  await drag(450, 358, 480, 358);
  await expect(info).toContainText('(380, 330)');
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('hmi-widget-frame-btn-reset')).toBeVisible();

  // Mở khóa: kéo +10 được, undo trả lại; chép rồi thoát designer.
  await page.getByTestId('hmi-lock').click();
  await expect(page.getByTestId('hmi-lock')).toHaveText('Khóa');
  await drag(450, 358, 460, 358);
  await expect(info).toContainText('(390, 330)');
  await page.keyboard.press('Control+z');
  await expect(info).toContainText('(380, 330)');
  await page.keyboard.press('Control+c');
  await page.getByTestId('hmi-designer-exit').click();
  await openHmiScreen(page, 'runtime');
  await expect(page.getByTestId('hmi-runtime')).toBeVisible();

  // Vào lại designer cùng phiên: clipboard còn, dán btn-reset_2 (400,350);
  // Ctrl+D nhân bản tiếp (420,370); xóa cả hai bản sao.
  await openHmiScreen(page, 'designer');
  await expect(page.getByTestId('hmi-designer')).toBeVisible();
  await expect(page.getByTestId('hmi-paste')).toBeEnabled();
  await page.getByTestId('hmi-paste').click();
  await expect(info).toContainText('btn-reset_2');
  await expect(info).toContainText('(400, 350)');
  await page.keyboard.press('Control+d');
  await expect(info).toContainText('btn-reset_2_copy');
  await expect(info).toContainText('(420, 370)');
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('hmi-widget-frame-btn-reset_2_copy')).toHaveCount(0);
  const pasteClick = await at(470, 378);
  await page.mouse.click(pasteClick.x, pasteClick.y);
  await expect(info).toContainText('btn-reset_2');
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('hmi-widget-frame-btn-reset_2')).toHaveCount(0);
});

test('E2E HMI designer Phase 4: lưới + trợ giúp + zoom/pan, kéo/chọn/resize đúng tọa độ dưới viewport', async ({ page }) => {
  await page.goto(`${BASE}/legacy/tags`);
  await expect(page.getByTestId('connection-badge')).toHaveText('Đã kết nối');
  await openHmiScreen(page, 'designer');
  await expect(page.getByTestId('hmi-designer')).toBeVisible();

  const canvas = page.getByTestId('hmi-canvas');
  const stage = page.getByTestId('hmi-stage');
  const info = page.getByTestId('hmi-selection-info');
  // Logic → client qua bounding box stage (đã gồm pan/zoom): đúng ở mọi
  // viewport, không tự chế công thức riêng trong test.
  const at = async (lx: number, ly: number): Promise<{ x: number; y: number }> => {
    await canvas.scrollIntoViewIfNeeded();
    const box = await stage.boundingBox();
    if (box === null) throw new Error('không lấy được bounding box stage');
    return { x: box.x + (lx / 1280) * box.width, y: box.y + (ly / 720) * box.height };
  };
  const dragLogic = async (x1: number, y1: number, x2: number, y2: number): Promise<void> => {
    const from = await at(x1, y1);
    const to = await at(x2, y2);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
  };

  // Lưới hiện khi snap bật, tắt snap thì lưới ẩn.
  await expect(page.getByTestId('hmi-grid')).toBeVisible();
  await page.getByTestId('hmi-snap').uncheck();
  await expect(page.getByTestId('hmi-grid')).toHaveCount(0);
  await page.getByTestId('hmi-snap').check();
  await expect(page.getByTestId('hmi-grid')).toBeVisible();

  // Trợ giúp '?': mở bằng phím, Esc đóng; nút trợ giúp cũng mở được.
  await canvas.press('?');
  await expect(page.getByTestId('hmi-help-dialog')).toBeVisible();
  await expect(page.getByTestId('hmi-help-dialog')).toContainText('Ctrl+cuộn chuột');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('hmi-help-dialog')).toHaveCount(0);
  await page.getByTestId('hmi-help').click();
  await expect(page.getByTestId('hmi-help-dialog')).toBeVisible();
  await page.getByTestId('hmi-help-close').click();
  await expect(page.getByTestId('hmi-help-dialog')).toHaveCount(0);

  // Vừa khung ban đầu 100%. Ctrl+cuộn lên 5 nấc tại tâm btn-start:
  // hệ số 1,1^5 ≈ 1,61 → 161%.
  await expect(page.getByTestId('hmi-zoom-level')).toHaveText('100%');
  const startCenter = await at(130, 358);
  await page.mouse.move(startCenter.x, startCenter.y);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -500);
  await page.keyboard.up('Control');
  await expect(page.getByTestId('hmi-zoom-level')).toHaveText('161%');

  // Kéo btn-start thêm đúng +20 px logic dưới zoom: snap đưa bbox
  // 60 → 80; một Ctrl+Z trả lại. (Tọa độ client lấy qua stage box.)
  await dragLogic(130, 358, 150, 358);
  await expect(info).toContainText('btn-start');
  await expect(info).toContainText('(80, 330)');
  await page.keyboard.press('Control+z');
  await expect(info).toContainText('(60, 330)');

  // Space+kéo pan +60/+30 px client: stage dịch đúng lượng đó, mức zoom
  // giữ nguyên; nút Vừa khung reset về 100% và stage khớp canvas.
  const stageBefore = await stage.boundingBox();
  const canvasBox = await canvas.boundingBox();
  if (stageBefore === null || canvasBox === null) throw new Error('thiếu bounding box pan');
  await canvas.focus();
  await page.keyboard.down('Space');
  await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(canvasBox.x + canvasBox.width / 2 + 60, canvasBox.y + canvasBox.height / 2 + 30, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up('Space');
  const stageAfter = await stage.boundingBox();
  if (stageAfter === null) throw new Error('thiếu bounding box stage sau pan');
  expect(Math.abs(stageAfter.x - stageBefore.x - 60)).toBeLessThan(2);
  expect(Math.abs(stageAfter.y - stageBefore.y - 30)).toBeLessThan(2);
  await expect(page.getByTestId('hmi-zoom-level')).toHaveText('161%');
  await page.getByTestId('hmi-zoom-fit').click();
  await expect(page.getByTestId('hmi-zoom-level')).toHaveText('100%');
  const stageFit = await stage.boundingBox();
  if (stageFit === null) throw new Error('thiếu bounding box stage vừa khung');
  expect(Math.abs(stageFit.x - canvasBox.x)).toBeLessThan(2);
  expect(Math.abs(stageFit.width - canvasBox.width)).toBeLessThan(2);

  // Zoom nút ×1,25 quanh tâm → 125%: rubber-band vẫn chọn đúng 2 nút,
  // resize tay nắm se vẫn ra w=170/h=70 như ở vừa khung.
  await page.getByTestId('hmi-zoom-in').click();
  await expect(page.getByTestId('hmi-zoom-level')).toHaveText('125%');
  // Bắt đầu khung ở (180,320): điểm trống còn trong vùng nhìn khi zoom
  // quanh tâm (mép trái logic đã ra ngoài khung); khung tới (370,390)
  // vẫn giao btn-start + btn-stop, không giao btn-reset (x=380).
  await dragLogic(180, 320, 370, 390);
  await expect(info).toContainText('2');
  await expect(info).toContainText('btn-start');
  await expect(info).toContainText('btn-stop');
  // Click nền trống bỏ chọn nhiều trước (click widget trong tập chọn giữ
  // nguyên tập để kéo cả cụm), rồi chọn đơn btn-start để resize.
  const emptyClick = await at(640, 600);
  await page.mouse.click(emptyClick.x, emptyClick.y);
  const startClick = await at(130, 358);
  await page.mouse.click(startClick.x, startClick.y);
  await expect(info).toContainText('btn-start');
  await expect(page.getByTestId('hmi-prop-w')).toHaveValue('140');
  await dragLogic(200, 386, 230, 400);
  await expect(page.getByTestId('hmi-prop-w')).toHaveValue('170');
  await expect(page.getByTestId('hmi-prop-h')).toHaveValue('70');
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('hmi-prop-w')).toHaveValue('140');
  await page.getByTestId('hmi-zoom-fit').click();
  await expect(page.getByTestId('hmi-zoom-level')).toHaveText('100%');
});
