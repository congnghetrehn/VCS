// GP6 — Huấn luyện (P6.7.2, docs/specs/M6-webapp-spec.md/§15.2):
// instructor tạo phiên từ kịch bản tr_fan_trip → kích mốc tiêm lỗi
// overload + mốc tin nhắn → gửi hướng dẫn → trainee hv1 (token thật)
// vào kiosk xem phiên/mục tiêu/tin nhắn, không thấy trạm giảng viên
// hay đáp án → instructor kết thúc chấm điểm → nhận xét → debrief
// sinh/xem/verify khớp hash. Fixture gieo: training/actions.yaml +
// scenarios/tr_fan_trip.yaml (dữ liệu kịch bản dự án, tiền lệ
// training-instructor P6.4.7) + token trainee. Ảnh gp6-*.png.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  axeClean,
  roleToken,
  setRole,
  shot,
  startGoldenServer,
  type GoldenServer,
} from './helpers.js';

const PORT = 4216;
let srv: GoldenServer;
const traineeToken = roleToken('trainee');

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

test.beforeAll(async () => {
  test.setTimeout(180_000);
  srv = await startGoldenServer({
    port: PORT,
    example: 'motor-interlock',
    tokens: { trainee: traineeToken },
    mutate: async (projectDir) => {
      await mkdir(join(projectDir, 'training', 'scenarios'), { recursive: true });
      await writeFile(join(projectDir, 'training', 'actions.yaml'), ACTIONS_YAML, 'utf8');
      await writeFile(
        join(projectDir, 'training', 'scenarios', 'tr_fan_trip.yaml'),
        SCENARIO_YAML,
        'utf8',
      );
    },
  });
});

test.afterAll(async () => {
  await srv.stop();
});

test('GP6: instructor tạo phiên → tiêm lỗi → trainee kiosk → chấm điểm → debrief', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const P = `${srv.base}/p/motor-interlock`;
  await page.setViewportSize({ width: 1280, height: 800 });

  // Instructor tạo phiên từ kịch bản cho trainee hv1.
  await page.goto(`${P}/training`);
  await expect(page.getByTestId('training-view')).toBeVisible();
  await expect(page.getByTestId('training-scenario-tr_fan_trip')).toBeVisible({
    timeout: 30_000,
  });
  await page.getByTestId('training-create-trainee').fill('hv1');
  await page.getByTestId('training-create').click();
  await expect(page.getByTestId('training-detail')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('training-instructor')).toBeVisible();
  await expect(page.getByTestId('training-objectives')).toContainText('Xác nhận alarm');
  const list = (await (await page.request.get(`${srv.base}/api/v1/training/sessions`)).json()) as {
    items: Array<{ id: string }>;
  };
  const sessionId = list.items[0]?.id as string;
  expect(sessionId).toBeTruthy();

  // Kích mốc tiêm lỗi overload + mốc tin nhắn + hướng dẫn tay.
  await page.getByTestId('training-timeline-trigger-0').click();
  await expect(page.getByTestId('training-timeline-0')).toContainText('triggered', {
    timeout: 30_000,
  });
  await page.getByTestId('training-timeline-trigger-1').click();
  await expect(page.getByTestId('training-messages')).toContainText('Kiểm tra dòng điện quạt', {
    timeout: 30_000,
  });
  await page.getByTestId('training-message-text').fill('Ack alarm trước, rồi giảm tải đúng trình tự nhé');
  await page.getByTestId('training-message-send').click();
  await expect(page.getByTestId('training-messages')).toContainText('Ack alarm trước', {
    timeout: 30_000,
  });
  await shot(page, 'gp6-01-instructor.png');

  // Trainee hv1: kiosk khóa về training, thấy mục tiêu/tin nhắn,
  // không trạm giảng viên, không đáp án chấm.
  await setRole(page, traineeToken, 'hv1');
  await page.goto(`${P}/dashboard`);
  await expect(page).toHaveURL(/\/p\/motor-interlock\/training$/, { timeout: 30_000 });
  await expect(page.getByTestId('training-kiosk-banner')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId(`training-open-${sessionId}`).click();
  await expect(page.getByTestId('training-messages')).toContainText('Ack alarm trước', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('training-instructor')).toHaveCount(0);
  const traineeText = await page.locator('body').innerText();
  for (const forbidden of ['start(CR01)', 'ackAlarm(ALM', 'PS01_LOW_OIL']) {
    expect(traineeText, `trainee lộ ${forbidden}`).not.toContain(forbidden);
  }
  await shot(page, 'gp6-02-trainee-kiosk.png');

  // Instructor kết thúc → chấm điểm → nhận xét → debrief verify.
  await setRole(page, null);
  await page.goto(`${P}/training`);
  await page.getByTestId(`training-open-${sessionId}`).click();
  await expect(page.getByTestId('training-detail')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('training-finish').click();
  await expect(page.getByTestId('training-notice')).toContainText('Đã chấm', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('training-detail')).toContainText(/điểm|score/i);
  await page.getByTestId('training-comment-body').fill('GP6: ack còn chậm, luyện lại trình tự giảm tải.');
  await page.getByTestId('training-comment-add').click();
  await expect(page.getByTestId('training-comments')).toContainText('ack còn chậm', {
    timeout: 30_000,
  });
  await page.getByTestId('training-debrief-generate').click();
  await expect(page.getByTestId('training-debrief-view')).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId('training-debrief-view').click();
  await expect(page.getByTestId('training-debrief-frame')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('training-debrief-verify').click();
  await expect(page.getByTestId('training-verify-result')).toContainText('Khớp hash', {
    timeout: 30_000,
  });
  await shot(page, 'gp6-03-debrief.png');
  await axeClean(page, 'GP6 training debrief');
});
