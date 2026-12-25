// E2E P6.4.7: Instructor station + trainee kiosk + debrief
// (TR-02/TR-03) trên bản sao tạm motor-interlock gắn training/:
// giảng viên (localhost engineer) tạo phiên → hoãn/kích timeline
// tiêm lỗi thật vào sim → tin nhắn → freeze/unfreeze → checkpoint
// verify + khôi phục nhánh + abort nhánh → gương → axe → ảnh Help/
// acceptance. Đổi token trainee hv1: vào dashboard bị kiosk chuyển
// về training + banner, không thấy đáp án, không có trạm giảng
// viên, ghi sự kiện chuẩn hóa trực tiếp bị 403 TRN-E007. Về
// engineer: finish → nhận xét → debrief sinh/xem/verify khớp.
// Trainee vào lại dashboard sau khi phiên xong: kiosk đã mở.
// Không sửa examples gốc.
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, scryptSync } from 'node:crypto';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Cổng riêng 4207 (4206 training-engine).
const PORT = 4207;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let server: ChildProcess | undefined;
let traineeToken = '';

const ACTIONS_YAML = `actions:
  - { name: "ackAlarm(ALM_FN01_FAULT)", match: { ackAlarm: ALM_FN01_FAULT } }
  - { name: "setManual(AF01)", match: { faceplate: { equipment: AF01, command: man } } }
  - { name: "stop(AF01)", match: { tag: HMI_STOP_AF01, equals: true } }
  - { name: "start(CR01)", match: { tag: HMI_START_CR01, equals: true } }
`;
const SCENARIO_YAML = `id: tr_fan_trip
title: { vi: "Xử lý trip quạt làm mát", en: "Handle cooling fan trip" }
level: basic
passScore: 70
timeline:
  - { at: 10s, inject: { equipment: M01, fault: overload }, instructorNote: "Quạt FN01 trip" }
  - { at: 20s, message: { vi: "Kiểm tra dòng điện quạt", en: "Check fan current" } }
  - { at: 600s, end: true }
objectives:
  - { vi: "Xác nhận alarm và giảm tải đúng trình tự", en: "Ack the alarm and unload in sequence" }
scoring:
  - { id: r1, title: { vi: "Ack alarm trong 30s", en: "Ack alarm within 30s" }, weight: 20, kind: response,
      trigger: { alarm: ALM_FN01_FAULT }, expect: "ackAlarm(ALM_FN01_FAULT)", within: 30s }
  - { id: r2, title: { vi: "Giảm tải đúng trình tự", en: "Unload in sequence" }, weight: 40, kind: sequence,
      expect: ["setManual(AF01)", "stop(AF01)"], within: 120s }
  - { id: r3, title: { vi: "Không vượt nhiệt độ HH", en: "No HH temperature excursion" }, weight: 30, kind: avoid,
      forbid: { alarm: ALM_CR01_TEMP_HH } }
  - { id: r4, title: { vi: "Không start CR01 khi dầu thấp", en: "No CR01 start on low oil" }, weight: 10, kind: avoid,
      critical: true, forbid: { action: "start(CR01)" }, whileTag: { tag: PS01_LOW_OIL, equals: true } }
`;

function hashToken(token: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(token, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${derived.toString('base64')}`;
}

test.beforeAll(async () => {
  test.setTimeout(300_000);
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-training-instructor-'));
  const projectDir = join(root, 'motor-interlock');
  await cp(join(process.cwd(), 'examples', 'motor-interlock'), projectDir, {
    recursive: true,
    filter: (src) => !src.split(/[\\/]/).includes('.vcs'),
  });
  await rm(join(projectDir, '.vcs'), { recursive: true, force: true });
  await mkdir(join(projectDir, 'training', 'scenarios'), { recursive: true });
  await writeFile(join(projectDir, 'training', 'actions.yaml'), ACTIONS_YAML, 'utf8');
  await writeFile(join(projectDir, 'training', 'scenarios', 'tr_fan_trip.yaml'), SCENARIO_YAML, 'utf8');
  traineeToken = `vcs_trainee_${randomBytes(32).toString('hex')}`;
  await writeFile(
    join(root, 'workspace.yaml'),
    `schemaVersion: 1\nprojects: {}\nauth:\n  tokens:\n    trainee: "${hashToken(traineeToken)}"\n`,
    'utf8',
  );

  server = spawn(
    join(process.cwd(), 'node_modules', '.bin', 'tsx'),
    ['apps/cli/src/index.ts', 'serve', projectDir, '--port', String(PORT), '--no-comms'],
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
    if (Date.now() > deadline) throw new Error('server e2e training-instructor không lên trong 90s');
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

test('Instructor/trainee/debrief TR-02/TR-03 P6.4.7', async ({ page }) => {
  test.setTimeout(300_000);
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.4.7');
  const helpDir = join(process.cwd(), 'apps', 'web', 'public', 'help');
  await mkdir(shotDir, { recursive: true });

  // Giảng viên tạo phiên practice cho hv1, trạm giảng viên hiện.
  await page.goto(`${BASE}/p/motor-interlock/training`);
  await expect(page.getByTestId('training-view')).toBeVisible();
  await expect(page.getByTestId('training-scenario-tr_fan_trip')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('training-create-trainee').fill('hv1');
  await page.getByTestId('training-create').click();
  await expect(page.getByTestId('training-detail')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('training-instructor')).toBeVisible();
  await expect(page.getByTestId('training-objectives')).toContainText('Xác nhận alarm');

  const listRes = await fetch(`${BASE}/api/v1/training/sessions`);
  const list = (await listRes.json()) as { items: Array<{ id: string }> };
  const sessionId = list.items[0]?.id as string;
  expect(sessionId).toBeTruthy();

  // Hoãn rồi kích mốc timeline 0: tiêm lỗi M01/overload thật của plant motor-interlock vào sim thật.
  await page.getByTestId('training-timeline-defer-0').click();
  await expect(page.getByTestId('training-timeline-0')).toContainText('deferred', {
    timeout: 10_000,
  });
  await page.getByTestId('training-timeline-trigger-0').click();
  await expect(page.getByTestId('training-timeline-0')).toContainText('triggered', {
    timeout: 10_000,
  });
  // Kích mốc tin nhắn timeline + gửi tin nhắn tay.
  await page.getByTestId('training-timeline-trigger-1').click();
  await expect(page.getByTestId('training-messages')).toContainText('Kiểm tra dòng điện quạt', {
    timeout: 10_000,
  });
  await page.getByTestId('training-message-text').fill('Giữ bình tĩnh, ack alarm trước nhé');
  await page.getByTestId('training-message-send').click();
  await expect(page.getByTestId('training-messages')).toContainText('Giữ bình tĩnh', {
    timeout: 10_000,
  });

  // Freeze/unfreeze sim thật.
  await page.getByTestId('training-freeze').click();
  await expect(page.getByTestId('training-frozen')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('training-unfreeze').click();
  await expect(page.getByTestId('training-frozen')).toHaveCount(0, { timeout: 10_000 });

  // Checkpoint: tạo + verify hash + khôi phục nhánh mới + abort nhánh.
  await page.getByTestId('training-checkpoint-label').fill('Mốc sau trip');
  await page.getByTestId('training-checkpoint-create').click();
  await expect(page.getByTestId('training-checkpoints')).toContainText('Mốc sau trip', {
    timeout: 10_000,
  });
  await page.locator('[data-testid^="training-checkpoint-verify-"]').first().click();
  await expect(page.getByTestId('training-verify-result')).toContainText('Khớp hash', {
    timeout: 10_000,
  });
  await page.locator('[data-testid^="training-checkpoint-restore-"]').first().click();
  await expect(page.getByTestId('training-origin')).toContainText(sessionId, { timeout: 10_000 });
  await page.getByTestId('training-abort').click();
  await expect(page.getByTestId('training-detail')).toContainText('aborted', { timeout: 10_000 });
  // Mở lại phiên gốc (lịch sử không bị nhánh sửa).
  await page.getByTestId(`training-open-${sessionId}`).click();
  await expect(page.getByTestId('training-instructor')).toBeVisible({ timeout: 10_000 });

  // Gương HMI chỉ xem.
  await page.getByTestId('training-mirror-load').click();
  await expect(page.getByTestId('training-mirror')).toBeVisible({ timeout: 10_000 });

  await expectAxeClean(page);
  await page.screenshot({ path: join(shotDir, 'training-instructor.png'), fullPage: true });
  await page.getByTestId('training-instructor').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(helpDir, 'training-instructor-light.png') });

  // Trainee hv1: kiosk khóa shell, không đáp án, không trạm giảng viên.
  await page.evaluate((token) => {
    window.sessionStorage.setItem('vcs.roleToken', token);
    window.sessionStorage.setItem('vcs.actor', 'hv1');
  }, traineeToken);
  await page.goto(`${BASE}/p/motor-interlock/dashboard`);
  await expect(page).toHaveURL(/\/p\/motor-interlock\/training$/, { timeout: 15_000 });
  await expect(page.getByTestId('training-kiosk-banner')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('training-redacted-note')).toBeVisible({ timeout: 10_000 });
  const traineeText = await page.locator('body').innerText();
  for (const forbidden of ['start(CR01)', 'ackAlarm(ALM', 'PS01_LOW_OIL', 'Quạt FN01 trip']) {
    expect(traineeText, `trainee lộ ${forbidden}`).not.toContain(forbidden);
  }
  await page.getByTestId(`training-open-${sessionId}`).click();
  await expect(page.getByTestId('training-messages')).toContainText('Giữ bình tĩnh', {
    timeout: 10_000,
  });
  await expect(page.getByTestId('training-instructor')).toHaveCount(0);
  await expect(page.getByTestId('training-mirror-section')).toHaveCount(0);
  const detailText = await page.getByTestId('training-detail').innerText();
  for (const forbidden of ['start(CR01)', 'PS01_LOW_OIL', 'overload']) {
    expect(detailText, `detail trainee lộ ${forbidden}`).not.toContain(forbidden);
  }
  await page.screenshot({ path: join(shotDir, 'training-trainee-kiosk.png'), fullPage: true });

  // Trainee ghi sự kiện chuẩn hóa trực tiếp: 403 TRN-E007.
  const directRes = await fetch(`${BASE}/api/v1/training/sessions/${sessionId}/events`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${traineeToken}`,
      'x-vcs-actor': 'hv1',
    },
    body: JSON.stringify({
      events: [{ kind: 'action', name: 'ackAlarm(ALM_FN01_FAULT)', simMs: 1000, eventId: 'fake1' }],
    }),
  });
  expect(directRes.status).toBe(403);
  const directBody = (await directRes.json()) as { error: { code: string } };
  expect(directBody.error.code).toBe('TRN-E007');

  // Về engineer: finish → nhận xét → debrief sinh/xem/verify.
  await page.evaluate(() => {
    window.sessionStorage.removeItem('vcs.roleToken');
    window.sessionStorage.removeItem('vcs.actor');
  });
  await page.goto(`${BASE}/p/motor-interlock/training`);
  await page.getByTestId(`training-open-${sessionId}`).click();
  await expect(page.getByTestId('training-detail')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('training-finish').click();
  await expect(page.getByTestId('training-notice')).toContainText('Đã chấm', { timeout: 10_000 });
  await page.getByTestId('training-comment-body').fill('Ack còn chậm, luyện lại trình tự giảm tải.');
  await page.getByTestId('training-comment-add').click();
  await expect(page.getByTestId('training-comments')).toContainText('Ack còn chậm', {
    timeout: 10_000,
  });
  await page.getByTestId('training-debrief-generate').click();
  await expect(page.getByTestId('training-debrief-view')).toBeEnabled({ timeout: 10_000 });
  await page.getByTestId('training-debrief-view').click();
  await expect(page.getByTestId('training-debrief-frame')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('training-debrief-verify').click();
  await expect(page.getByTestId('training-verify-result')).toContainText('Khớp hash', {
    timeout: 10_000,
  });
  await expectAxeClean(page);
  await page.screenshot({ path: join(shotDir, 'training-debrief.png'), fullPage: true });

  // Phiên đã xong: trainee vào dashboard không còn bị kiosk khóa.
  await page.evaluate((token) => {
    window.sessionStorage.setItem('vcs.roleToken', token);
    window.sessionStorage.setItem('vcs.actor', 'hv1');
  }, traineeToken);
  await page.goto(`${BASE}/p/motor-interlock/dashboard`);
  await page.waitForTimeout(2500);
  await expect(page).toHaveURL(/\/p\/motor-interlock\/dashboard$/);
  await expect(page.getByTestId('training-kiosk-banner')).toHaveCount(0);
});
