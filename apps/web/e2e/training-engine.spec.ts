// E2E P6.4.6: Training engine TR-01/TR-04 trên bản sao tạm
// motor-interlock gắn training/ (kịch bản trip + action map, chưa
// modelApproved): panel hiện banner chưa duyệt + official khóa → tạo
// phiên practice → ghi sự kiện qua API (action map) → finish critical
// fail 90 điểm → replay khớp hash → axe 0 serious/critical → ảnh
// thật Help/acceptance. Không sửa examples gốc.
import { spawn, type ChildProcess } from 'node:child_process';
import { cp, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Cổng riêng 4206 (4205 hmi-faceplate).
const PORT = 4206;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let server: ChildProcess | undefined;
let projectDir = '';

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
  - { at: 10s, inject: { equipment: FN01, fault: overload }, instructorNote: "Quạt FN01 trip" }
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

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-training-'));
  projectDir = join(root, 'motor-interlock');
  await cp(join(process.cwd(), 'examples', 'motor-interlock'), projectDir, { recursive: true });
  await mkdir(join(projectDir, 'training', 'scenarios'), { recursive: true });
  await writeFile(join(projectDir, 'training', 'actions.yaml'), ACTIONS_YAML, 'utf8');
  await writeFile(join(projectDir, 'training', 'scenarios', 'tr_fan_trip.yaml'), SCENARIO_YAML, 'utf8');
  // Cố ý không có training/model.yaml: chưa modelApproved.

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
    if (Date.now() > deadline) throw new Error('server e2e training không lên trong 90s');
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

test('Training engine TR-01/TR-04 P6.4.6', async ({ page }) => {
  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.4.6');
  const helpDir = join(process.cwd(), 'apps', 'web', 'public', 'help');
  await mkdir(shotDir, { recursive: true });

  await page.goto(`${BASE}/p/motor-interlock/training`);
  await expect(page.getByTestId('training-view')).toBeVisible();
  await expect(page.getByTestId('training-model-banner')).toContainText('modelApproved=false');
  await expect(page.getByTestId('training-scenario-tr_fan_trip')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('training-scenario-tr_fan_trip')).toContainText('critical');
  // Chưa duyệt mô hình: official bị khóa.
  await expect(page.getByTestId('training-create-official')).toBeDisabled();

  // Tạo phiên practice cho hv1.
  await page.getByTestId('training-create-trainee').fill('hv1');
  await page.getByTestId('training-create').click();
  await expect(page.getByTestId('training-detail')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('training-detail')).toContainText('practice');

  // Lấy id phiên qua API rồi ghi sự kiện thô qua action map:
  // ack đúng hạn + sequence đúng + không HH = 90, nhưng start CR01
  // khi dầu thấp vi phạm critical r4 → fail bất kể điểm.
  const listRes = await fetch(`${BASE}/api/v1/training/sessions`);
  const list = (await listRes.json()) as { items: Array<{ id: string }> };
  const sessionId = list.items[0]?.id as string;
  expect(sessionId).toBeTruthy();
  const eventsRes = await fetch(`${BASE}/api/v1/training/sessions/${sessionId}/events`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      events: [
        { kind: 'tag', tag: 'PS01_LOW_OIL', value: true, simMs: 0, eventId: 'e0' },
        { kind: 'alarm', id: 'ALM_FN01_FAULT', state: 'active', simMs: 10_000, eventId: 'e1' },
        { kind: 'ackAlarm', alarmId: 'ALM_FN01_FAULT', simMs: 30_000, eventId: 'e2' },
        { kind: 'faceplate', equipment: 'AF01', command: 'man', simMs: 40_000, eventId: 'e3' },
        { kind: 'tagWrite', tag: 'HMI_STOP_AF01', value: true, simMs: 90_000, eventId: 'e4' },
        { kind: 'tagWrite', tag: 'HMI_START_CR01', value: true, simMs: 300_000, eventId: 'e5' },
      ],
    }),
  });
  expect(eventsRes.ok).toBe(true);

  // Official vẫn bị server chặn 409 TRN-E005 khi chưa duyệt.
  const officialRes = await fetch(`${BASE}/api/v1/training/sessions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ scenarioId: 'tr_fan_trip', trainee: 'hv1', official: true }),
  });
  expect(officialRes.status).toBe(409);
  const officialBody = (await officialRes.json()) as { error: { code: string } };
  expect(officialBody.error.code).toBe('TRN-E005');

  // Tải lại panel, mở phiên, finish → critical fail 90%.
  await page.getByTestId('training-refresh').click();
  await page.getByTestId(`training-open-${sessionId}`).click();
  // Live score: avoid r3 còn pending chưa cộng nên 60/100; r4 đã violated.
  await expect(page.getByTestId('training-detail-score')).toContainText('60/100');
  await expect(page.getByTestId('training-rule-r4')).toContainText('violated');
  await page.getByTestId('training-finish').click();
  await expect(page.getByTestId('training-notice')).toContainText('fail 90%', { timeout: 10_000 });
  await expect(page.getByTestId('training-rule-r4')).toContainText('violated');
  await expect(page.getByTestId(`training-session-${sessionId}`)).toContainText('finished');

  // Replay khớp hash, không nhân đôi.
  await page.getByTestId('training-replay').click();
  await expect(page.getByTestId('training-notice')).toContainText('Replay khớp', { timeout: 10_000 });

  await expectAxeClean(page);
  await page.screenshot({ path: join(shotDir, 'training-engine.png'), fullPage: true });
  // Ảnh Help: đầu panel (banner modelApproved + thẻ kịch bản + form tạo).
  await page.getByTestId('training-model-banner').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(helpDir, 'training-engine-light.png') });
});
