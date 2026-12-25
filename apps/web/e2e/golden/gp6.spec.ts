// GP6 — Huấn luyện (P6.7.2, docs/specs/M6-webapp-spec.md/§15.2):
// tiền điều kiện vật lý: motor M01 đang chạy thật (sim run +
// STOP_OK/PERM qua Run/Watch + giữ START trên HMI runtime — lỗi
// overload của plant motor_dol chỉ trip khi STARTING/RUNNING, tiêm
// lúc motor dừng là trơ) → instructor tạo phiên từ kịch bản
// tr_fan_trip → mốc tin nhắn + hướng dẫn tay → kích mốc tiêm lỗi
// overload (motor trip, FAULT_LAMP lên, alarm ALM_FN01_FAULT
// active-unack) → trainee hv1 (token thật) ack alarm thật qua UI
// AlarmList trong kiosk (ngoại lệ hẹp ack đơn P6.4.7; shelve vẫn
// khóa) → sự kiện ack vào phiên, tiêu chí r1 passed 20/20 với
// responseMs ≤ 30s sim → trainee kiosk xem phiên/mục tiêu/tin
// nhắn/rubric, không trạm giảng viên, payload+UI không lộ lệnh kỳ
// vọng/timeline tiêm lỗi (rubric tiêu chí/trọng số trainee thấy là
// thiết kế, khác đáp án lệnh) → instructor kết thúc chấm điểm
// (r1 20 + r3 30 + r4 10 = 60/100, r2 trình tự giảm tải chưa làm
// nên verdict fail — điểm phản ánh đúng thao tác, không chế PASS)
// → nhận xét → debrief sinh/xem/verify khớp hash. Fixture gieo:
// alarms.yaml (ALM_FN01_FAULT từ FAULT_LAMP, tiền lệ GP5) +
// training/actions.yaml + scenarios/tr_fan_trip.yaml (dữ liệu kịch
// bản dự án, tiền lệ training-instructor P6.4.7) + token trainee.
// Ảnh gp6-*.png.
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

const ALARMS_YAML = `classes:
  alarm: { priority: 900, color: "token:alarm" }
alarms:
  - id: ALM_FN01_FAULT
    source: FAULT_LAMP
    type: discrete
    class: alarm
    shelvable: true
    message: { vi: "Quạt FN01 quá tải, đã trip", en: "FN01 overload trip" }
`;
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

// Đáp án lệnh/timeline tiêm lỗi không được lộ cho trainee (payload
// lẫn UI). Rubric (tiêu đề tiêu chí + trọng số, vd "Ack alarm
// trong 30s", "Giảm tải đúng trình tự") trainee thấy theo thiết kế
// — không nằm trong danh sách cấm này.
const FORBIDDEN_FOR_TRAINEE = [
  'start(CR01)',
  'ackAlarm(ALM',
  'setManual(AF01)',
  'stop(AF01)',
  'PS01_LOW_OIL',
  'HMI_START_CR01',
  'HMI_STOP_AF01',
  'ALM_CR01_TEMP_HH',
  'Quạt FN01 trip',
  'overload',
];

test.beforeAll(async () => {
  test.setTimeout(180_000);
  srv = await startGoldenServer({
    port: PORT,
    example: 'motor-interlock',
    tokens: { trainee: traineeToken },
    mutate: async (projectDir) => {
      await mkdir(join(projectDir, 'alarms'), { recursive: true });
      await writeFile(join(projectDir, 'alarms', 'alarms.yaml'), ALARMS_YAML, 'utf8');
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

test('GP6: motor chạy → instructor tạo phiên/tiêm overload → trainee ack alarm thật → chấm r1 → debrief', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const P = `${srv.base}/p/motor-interlock`;
  await page.setViewportSize({ width: 1280, height: 800 });

  // Tiền điều kiện: motor chạy thật trước khi mở phiên (đường GP5:
  // sim run, STOP_OK/PERM là DI tự do ghi true qua Run/Watch, giữ
  // START trên HMI runtime cho FB_Motor seal, RUN_FB lên).
  await page.goto(`${P}/hmi/runtime/overview`);
  await expect(page.getByTestId('hmi-runtime-view')).toBeVisible();
  await page.getByTestId('btn-run').click();
  await page.goto(`${P}/run/watch`);
  await expect(page.getByTestId('run-watch-view')).toBeVisible();
  for (const tag of ['STOP_OK', 'PERM']) {
    await page.getByTestId('watch-filter').fill(tag);
    await expect(page.getByTestId(`watch-row-${tag}`)).toBeVisible();
    await page.getByTestId(`watch-input-${tag}`).fill('true');
    await page.getByTestId(`watch-write-${tag}`).click();
    await expect(page.getByTestId(`watch-value-${tag}`)).toHaveText('TRUE', {
      timeout: 30_000,
    });
  }
  await page.goto(`${P}/hmi/runtime/overview`);
  const start = page.getByTestId('hmi-button-btn-start');
  await start.dispatchEvent('pointerdown');
  await page.waitForTimeout(2_500);
  await start.dispatchEvent('pointerup');
  await page.goto(`${P}/run/watch`);
  await page.getByTestId('watch-filter').fill('RUN_FB');
  await expect(page.getByTestId('watch-value-RUN_FB')).toHaveText('TRUE', {
    timeout: 30_000,
  });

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

  // Mốc tin nhắn timeline + hướng dẫn tay trước, tiêm lỗi sau cùng
  // để mốc phản ứng r1 (30s sim từ alarm active) dành trọn cho
  // trainee ack, không ăn vào thao tác giảng viên.
  await page.getByTestId('training-timeline-trigger-1').click();
  await expect(page.getByTestId('training-messages')).toContainText('Kiểm tra dòng điện quạt', {
    timeout: 30_000,
  });
  await page.getByTestId('training-message-text').fill('Ack alarm trước, rồi giảm tải đúng trình tự nhé');
  await page.getByTestId('training-message-send').click();
  await expect(page.getByTestId('training-messages')).toContainText('Ack alarm trước', {
    timeout: 30_000,
  });
  await page.getByTestId('training-timeline-trigger-0').click();
  await expect(page.getByTestId('training-timeline-0')).toContainText('triggered', {
    timeout: 30_000,
  });
  await shot(page, 'gp6-01-instructor.png');

  // Trainee hv1: payload phiên + snapshot không lộ đáp án lệnh/
  // timeline tiêm lỗi (kiểm trước ack — sau ack payload chứa sự
  // kiện ack của chính trainee là hợp lệ); rubric tiêu chí thì có.
  await setRole(page, traineeToken, 'hv1');
  const traineeHeaders = {
    Authorization: `Bearer ${traineeToken}`,
    'x-vcs-actor': 'hv1',
  };
  for (const url of [
    `${srv.base}/api/v1/training/sessions/${sessionId}`,
    `${srv.base}/api/v1/training`,
  ]) {
    const res = await page.request.get(url, { headers: traineeHeaders });
    expect(res.status(), `trainee GET ${url}`).toBe(200);
    const payload = await res.text();
    for (const forbidden of FORBIDDEN_FOR_TRAINEE) {
      expect(payload, `payload trainee ${url} lộ ${forbidden}`).not.toContain(forbidden);
    }
    expect(payload, `payload trainee ${url} thiếu rubric r1`).toContain('Ack alarm trong 30s');
    expect(payload, `payload trainee ${url} thiếu rubric r2`).toContain('Giảm tải đúng trình tự');
  }

  // Trainee ack alarm thật qua UI AlarmList (kiosk cho phép
  // /hmi/alarms; ack đơn mở theo ngoại lệ phiên training, shelve
  // vẫn khóa theo ma trận quyền).
  await page.goto(`${P}/hmi/alarms`);
  await expect(page.getByTestId('alarm-list-view')).toBeVisible();
  await expect(page.getByTestId('alarm-row-ALM_FN01_FAULT')).toContainText('active-unack', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('alarm-ack-ALM_FN01_FAULT')).toBeEnabled({
    timeout: 30_000,
  });
  await expect(page.getByTestId('alarm-shelve-ALM_FN01_FAULT')).toBeDisabled();
  await page.getByTestId('alarm-ack-ALM_FN01_FAULT').click();
  await expect(page.getByTestId('alarm-row-ALM_FN01_FAULT')).toContainText('active-ack', {
    timeout: 30_000,
  });

  // Sự kiện ack vào phiên + r1 chấm đúng thao tác: passed 20/20,
  // responseMs ≤ 30_000 sim (đọc detail phía instructor, poll vì
  // ingest alarm-history bất đồng bộ).
  interface RuleWire {
    id: string;
    status: string;
    earned: number;
    weight: number;
    reason: string;
    responseMs: number | null;
  }
  let r1: RuleWire | undefined;
  await expect
    .poll(
      async () => {
        const detail = (await (
          await page.request.get(`${srv.base}/api/v1/training/sessions/${sessionId}`)
        ).json()) as { liveScore: { rules: RuleWire[] } };
        r1 = detail.liveScore.rules.find((r) => r.id === 'r1');
        return r1?.status;
      },
      { timeout: 30_000 },
    )
    .toBe('passed');
  expect(r1?.earned).toBe(20);
  expect(r1?.weight).toBe(20);
  expect(r1?.reason).toBe('ok');
  expect(r1?.responseMs).not.toBeNull();
  expect(r1?.responseMs as number).toBeLessThanOrEqual(30_000);

  // Trainee kiosk: dashboard bị khóa về training, thấy tin nhắn +
  // r1 đã đạt, không trạm giảng viên, UI không lộ đáp án lệnh.
  await page.goto(`${P}/dashboard`);
  await expect(page).toHaveURL(/\/p\/motor-interlock\/training$/, { timeout: 30_000 });
  await expect(page.getByTestId('training-kiosk-banner')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId(`training-open-${sessionId}`).click();
  await expect(page.getByTestId('training-messages')).toContainText('Ack alarm trước', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('training-rule-r1')).toContainText('passed', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('training-rule-r1')).toContainText('20/20');
  await expect(page.getByTestId('training-instructor')).toHaveCount(0);
  const traineeText = await page.locator('body').innerText();
  for (const forbidden of FORBIDDEN_FOR_TRAINEE) {
    expect(traineeText, `UI trainee lộ ${forbidden}`).not.toContain(forbidden);
  }
  await page.getByTestId('training-rule-r1').scrollIntoViewIfNeeded();
  await shot(page, 'gp6-02-trainee-kiosk.png');

  // Instructor kết thúc → chấm điểm cụ thể từng tiêu chí: r1 ack
  // đúng hạn 20/20, r2 trình tự chưa làm 0/40, r3/r4 tránh vi phạm
  // 30/30 + 10/10 → tổng 60/100 (60%) verdict fail dưới passScore
  // 70 — đúng thao tác đã làm, không hạ tiêu chí.
  await setRole(page, null);
  await page.goto(`${P}/training`);
  await page.getByTestId(`training-open-${sessionId}`).click();
  await expect(page.getByTestId('training-detail')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('training-finish').click();
  await expect(page.getByTestId('training-notice')).toContainText('Đã chấm', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('training-detail-score')).toContainText('60/100 (60%)', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('training-rule-r1')).toContainText('passed');
  await expect(page.getByTestId('training-rule-r1')).toContainText('20/20 (ok)');
  const r1Text = await page.getByTestId('training-rule-r1').innerText();
  const responseMs = /(\d+)\s*ms/.exec(r1Text)?.[1];
  expect(responseMs, `r1 thiếu responseMs: ${r1Text}`).toBeTruthy();
  expect(Number(responseMs)).toBeLessThanOrEqual(30_000);
  await expect(page.getByTestId('training-rule-r2')).toContainText('failed');
  await expect(page.getByTestId('training-rule-r2')).toContainText('0/40');
  await expect(page.getByTestId('training-rule-r3')).toContainText('passed');
  await expect(page.getByTestId('training-rule-r3')).toContainText('30/30');
  await expect(page.getByTestId('training-rule-r4')).toContainText('passed');
  await expect(page.getByTestId('training-rule-r4')).toContainText('10/10');
  await page
    .getByTestId('training-comment-body')
    .fill('GP6: ack đúng hạn (r1 đạt), chưa làm trình tự giảm tải (r2) — luyện lại.');
  await page.getByTestId('training-comment-add').click();
  await expect(page.getByTestId('training-comments')).toContainText('ack đúng hạn', {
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
