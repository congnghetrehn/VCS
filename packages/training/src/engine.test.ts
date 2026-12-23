// Test training engine lõi (P6.4.6 Q1/Q3=A): ngữ nghĩa tính tay
// docs/plans/P6.4.6.md mục 4 — response/sequence/avoid/critical,
// tất định, khử trùng replay, action map, timeline due.
import { describe, expect, it } from 'vitest';
import {
  parseTrainingActionsYaml,
  parseTrainingModelYaml,
  parseTrainingScenarioYaml,
  trainingReferenceDiagnostics,
  type TrainingEvent,
  type TrainingScenario,
} from '@vcs/schemas';
import { resolveTrainingAction, scoreTraining, trainingTimelineDue } from './engine.js';

const SCENARIO_YAML = `
id: tr_fan_trip
title: { vi: "Xử lý trip quạt", en: "Handle fan trip" }
level: basic
passScore: 70
timeline:
  - { at: 120s, inject: { equipment: FN01, fault: overload }, instructorNote: "Quạt FN01 trip" }
  - { when: { alarm: ALM_FN01_FAULT }, after: 10s, source: { tag: TT01, value: 88 } }
  - { at: 600s, end: true }
objectives:
  - { vi: "Xác nhận alarm", en: "Acknowledge the alarm" }
scoring:
  - { id: r1, title: { vi: "Ack trong 30s", en: "Ack within 30s" }, weight: 20, kind: response,
      trigger: { alarm: ALM_FN01_FAULT }, expect: "ackAlarm(ALM_FN01_FAULT)", within: 30s }
  - { id: r2, title: { vi: "Giảm tải đúng trình tự", en: "Unload in sequence" }, weight: 40,
      kind: sequence, expect: ["setManual(AF01)", "stop(AF01)"], within: 120s }
  - { id: r3, title: { vi: "Không vượt HH", en: "No HH excursion" }, weight: 30, kind: avoid,
      forbid: { alarm: ALM_CR01_TEMP_HH } }
  - { id: r4, title: { vi: "Không start CR01 khi dầu thấp", en: "No CR01 start on low oil" },
      weight: 10, kind: avoid, critical: true, forbid: { action: "start(CR01)" },
      whileTag: { tag: PS01_LOW_OIL, equals: true } }
`;

const ACTIONS_YAML = `
actions:
  - { name: "ackAlarm(ALM_FN01_FAULT)", match: { ackAlarm: ALM_FN01_FAULT } }
  - { name: "setManual(AF01)", match: { faceplate: { equipment: AF01, command: man } } }
  - { name: "stop(AF01)", match: { tag: HMI_STOP_AF01, equals: true } }
  - { name: "start(CR01)", match: { tag: HMI_START_CR01, equals: true } }
`;

function scenario(): TrainingScenario {
  const r = parseTrainingScenarioYaml(SCENARIO_YAML);
  expect(r.diagnostics).toEqual([]);
  if (r.value === undefined) throw new Error('scenario parse failed');
  return r.value;
}

const act = (name: string, simMs: number, eventId?: string): TrainingEvent => ({
  kind: 'action',
  name,
  simMs,
  ...(eventId !== undefined ? { eventId } : {}),
});
const alm = (id: string, simMs: number): TrainingEvent => ({
  kind: 'alarm',
  id,
  state: 'active',
  simMs,
});

describe('schema strict training', () => {
  it('parse kịch bản mẫu + đối chiếu action đủ', () => {
    const a = parseTrainingActionsYaml(ACTIONS_YAML);
    expect(a.diagnostics).toEqual([]);
    if (a.value === undefined) throw new Error('actions parse failed');
    expect(trainingReferenceDiagnostics(scenario(), a.value)).toEqual([]);
  });

  it('khóa lạ/sai chính tả là TRN-E001, không bỏ qua lặng', () => {
    const bad = SCENARIO_YAML.replace('passScore: 70', 'passScroe: 70');
    const r = parseTrainingScenarioYaml(bad);
    expect(r.value).toBeUndefined();
    expect(r.diagnostics.some((d) => d.code === 'TRN-E001')).toBe(true);
  });

  it('response thiếu within, sequence 1 bước, avoid thiếu forbid đều lỗi rõ', () => {
    const noWithin = parseTrainingScenarioYaml(SCENARIO_YAML.replace(', within: 30s }', ' }'));
    expect(noWithin.diagnostics.some((d) => d.message.includes('within'))).toBe(true);
    const oneStep = parseTrainingScenarioYaml(
      SCENARIO_YAML.replace('["setManual(AF01)", "stop(AF01)"]', '["stop(AF01)"]'),
    );
    expect(oneStep.diagnostics.some((d) => d.message.includes('sequence'))).toBe(true);
  });

  it('action chưa khai trong actions.yaml → TRN-E002 nêu tên', () => {
    const a = parseTrainingActionsYaml('actions: []\n');
    if (a.value === undefined) throw new Error('actions parse failed');
    const diags = trainingReferenceDiagnostics(scenario(), a.value);
    expect(diags.length).toBeGreaterThan(0);
    expect(diags.every((d) => d.code === 'TRN-E002')).toBe(true);
    expect(diags.some((d) => d.message.includes('ackAlarm(ALM_FN01_FAULT)'))).toBe(true);
  });

  it('trùng tên action / trùng id rule → TRN-E002', () => {
    const dup = parseTrainingActionsYaml(
      ACTIONS_YAML + '  - { name: "stop(AF01)", match: { tag: X, equals: true } }\n',
    );
    expect(dup.diagnostics.some((d) => d.code === 'TRN-E002')).toBe(true);
  });

  it('modelApproved true thiếu approvedBy/approvedAt → TRN-E005', () => {
    const r = parseTrainingModelYaml('modelApproved: true\n');
    expect(r.value).toBeUndefined();
    expect(r.diagnostics.some((d) => d.code === 'TRN-E005')).toBe(true);
    const ok = parseTrainingModelYaml(
      'modelApproved: true\napprovedBy: "Kỹ sư quá trình"\napprovedAt: "2026-12-23"\n',
    );
    expect(ok.value?.modelApproved).toBe(true);
  });
});

describe('scoreTraining — tính tay docs/plans/P6.4.6.md mục 4', () => {
  it('critical vi phạm = fail bất kể 90/100 điểm', () => {
    const events: TrainingEvent[] = [
      alm('ALM_FN01_FAULT', 120_000),
      act('ackAlarm(ALM_FN01_FAULT)', 140_000), // +20s ≤ 30s → r1 đạt 20
      act('setManual(AF01)', 150_000),
      act('stop(AF01)', 210_000), // đúng thứ tự, 210s ≤ 120s? trigger=0 → 210>120 quá hạn!
    ];
    // Tính tay lại: sequence within tính từ đầu phiên (trigger vắng = 0)
    // nên stop tại 210s là sequence-late. Dùng mốc sớm hơn cho ví dụ 90:
    const events90: TrainingEvent[] = [
      { kind: 'tag', tag: 'PS01_LOW_OIL', value: true, simMs: 0 },
      alm('ALM_FN01_FAULT', 10_000),
      act('ackAlarm(ALM_FN01_FAULT)', 30_000), // +20s → r1 20
      act('setManual(AF01)', 40_000),
      act('stop(AF01)', 90_000), // ≤120s từ 0 → r2 40; r3 không HH → 30
      act('start(CR01)', 300_000), // dầu thấp → r4 critical vi phạm
    ];
    const late = scoreTraining(scenario(), events);
    expect(late.rules.find((r) => r.id === 'r2')?.reason).toBe('sequence-late');
    const r = scoreTraining(scenario(), events90);
    expect(r.earned).toBe(90);
    expect(r.percent).toBe(90);
    expect(r.verdict).toBe('fail');
    expect(r.criticalViolations).toEqual([
      { ruleId: 'r4', simMs: 300_000, reason: 'avoid-violated' },
    ]);
  });

  it('không critical + đủ passScore → pass; response biên bằng within là đạt', () => {
    const r = scoreTraining(scenario(), [
      alm('ALM_FN01_FAULT', 10_000),
      act('ackAlarm(ALM_FN01_FAULT)', 40_000), // đúng +30s
      act('setManual(AF01)', 50_000),
      act('stop(AF01)', 60_000),
    ]);
    expect(r.rules.find((x) => x.id === 'r1')?.responseMs).toBe(30_000);
    expect(r.percent).toBe(100);
    expect(r.verdict).toBe('pass');
  });

  it('response quá hạn sim time / action trước trigger không tính', () => {
    const late = scoreTraining(scenario(), [
      act('ackAlarm(ALM_FN01_FAULT)', 5_000), // trước trigger
      alm('ALM_FN01_FAULT', 10_000),
      act('ackAlarm(ALM_FN01_FAULT)', 41_000), // +31s > 30s
    ]);
    const r1 = late.rules.find((x) => x.id === 'r1');
    expect(r1?.status).toBe('failed');
    expect(r1?.reason).toBe('response-late');
    expect(r1?.responseMs).toBe(31_000);
    const none = scoreTraining(scenario(), [alm('ALM_FN01_FAULT', 10_000)]);
    expect(none.rules.find((x) => x.id === 'r1')?.reason).toBe('no-response');
    const noTrig = scoreTraining(scenario(), []);
    expect(noTrig.rules.find((x) => x.id === 'r1')?.reason).toBe('no-trigger');
  });

  it('sequence sai thứ tự fail ngay tại simMs đó, không làm lại lặng', () => {
    const r = scoreTraining(scenario(), [
      act('stop(AF01)', 10_000),
      act('setManual(AF01)', 20_000),
      act('stop(AF01)', 30_000),
    ]);
    const r2 = r.rules.find((x) => x.id === 'r2');
    expect(r2?.status).toBe('failed');
    expect(r2?.reason).toBe('sequence-out-of-order');
    expect(r2?.violatedMs).toBe(10_000);
    expect(r2?.earned).toBe(0);
  });

  it('sequence thiếu bước khi kết thúc; lặp bước đã xong bị bỏ qua', () => {
    const r = scoreTraining(scenario(), [
      act('setManual(AF01)', 10_000),
      act('setManual(AF01)', 11_000),
    ]);
    const r2 = r.rules.find((x) => x.id === 'r2');
    expect(r2?.reason).toBe('sequence-incomplete');
    expect(r2?.completedSteps).toEqual(['setManual(AF01)']);
    expect(r2?.missingSteps).toEqual(['stop(AF01)']);
  });

  it('avoid alarm HH active vi phạm; whileTag chưa có giá trị không kết tội', () => {
    const hh = scoreTraining(scenario(), [alm('ALM_CR01_TEMP_HH', 5_000)]);
    expect(hh.rules.find((x) => x.id === 'r3')?.status).toBe('violated');
    const unknown = scoreTraining(scenario(), [act('start(CR01)', 5_000)]);
    expect(unknown.rules.find((x) => x.id === 'r4')?.status).toBe('passed');
    const oilOk = scoreTraining(scenario(), [
      { kind: 'tag', tag: 'PS01_LOW_OIL', value: false, simMs: 0 },
      act('start(CR01)', 5_000),
    ]);
    expect(oilOk.rules.find((x) => x.id === 'r4')?.status).toBe('passed');
  });

  it('tất định: hai lần cùng sự kiện (kể cả đảo thứ tự ghi) canonical giống hệt', () => {
    const events: TrainingEvent[] = [
      alm('ALM_FN01_FAULT', 10_000),
      act('ackAlarm(ALM_FN01_FAULT)', 20_000),
      act('setManual(AF01)', 30_000),
      act('stop(AF01)', 40_000),
    ];
    const a = scoreTraining(scenario(), events);
    const b = scoreTraining(scenario(), [...events].reverse());
    expect(b.canonical).toBe(a.canonical);
    expect(scoreTraining(scenario(), events).canonical).toBe(a.canonical);
  });

  it('replay khử trùng eventId: gửi lại không nhân đôi điểm/sự kiện', () => {
    const events: TrainingEvent[] = [
      { kind: 'alarm', id: 'ALM_FN01_FAULT', state: 'active', simMs: 10_000, eventId: 'e1' },
      act('ackAlarm(ALM_FN01_FAULT)', 20_000, 'e2'),
      act('setManual(AF01)', 30_000, 'e3'),
      act('stop(AF01)', 40_000, 'e4'),
    ];
    const once = scoreTraining(scenario(), events);
    const replayed = scoreTraining(scenario(), [...events, ...events]);
    expect(replayed.duplicatesDropped).toBe(4);
    expect(replayed.eventCount).toBe(once.eventCount);
    expect(replayed.earned).toBe(once.earned);
    expect(replayed.verdict).toBe(once.verdict);
  });

  it('điểm trực tiếp finished=false: avoid chưa vi phạm là pending chưa cộng', () => {
    const r = scoreTraining(scenario(), [alm('ALM_FN01_FAULT', 10_000)], { finished: false });
    expect(r.rules.find((x) => x.id === 'r3')?.status).toBe('pending');
    expect(r.rules.find((x) => x.id === 'r1')?.status).toBe('pending');
  });
});

describe('action map + timeline due', () => {
  it('resolve tagWrite/ackAlarm/faceplate; không khớp → undefined', () => {
    const a = parseTrainingActionsYaml(ACTIONS_YAML);
    if (a.value === undefined) throw new Error('actions parse failed');
    expect(
      resolveTrainingAction(a.value, { kind: 'tagWrite', tag: 'HMI_STOP_AF01', value: true }),
    ).toBe('stop(AF01)');
    expect(
      resolveTrainingAction(a.value, { kind: 'tagWrite', tag: 'HMI_STOP_AF01', value: false }),
    ).toBeUndefined();
    expect(resolveTrainingAction(a.value, { kind: 'ackAlarm', alarmId: 'ALM_FN01_FAULT' })).toBe(
      'ackAlarm(ALM_FN01_FAULT)',
    );
    expect(
      resolveTrainingAction(a.value, { kind: 'faceplate', equipment: 'AF01', command: 'man' }),
    ).toBe('setManual(AF01)');
    expect(
      resolveTrainingAction(a.value, { kind: 'tagWrite', tag: 'TAG_LA', value: true }),
    ).toBeUndefined();
  });

  it('gate probe: đầu vào thô thiếu trường không khớp bừa action loại khác', () => {
    const a = parseTrainingActionsYaml(ACTIONS_YAML);
    if (a.value === undefined) throw new Error('actions parse failed');
    // Host chưa validate gửi thiếu alarmId/equipment: undefined ===
    // undefined từng khớp match tag/faceplate đầu tiên.
    expect(
      resolveTrainingAction(a.value, { kind: 'ackAlarm', alarmId: undefined as never }),
    ).toBeUndefined();
    expect(
      resolveTrainingAction(a.value, {
        kind: 'faceplate',
        equipment: undefined as never,
        command: undefined as never,
      }),
    ).toBeUndefined();
    expect(
      resolveTrainingAction(a.value, { kind: 'tagWrite', tag: '', value: true }),
    ).toBeUndefined();
  });

  it('gate probe: modelApproved approvedBy trắng/approvedAt rác bị chặn; trùng match action bị chặn', () => {
    expect(
      parseTrainingModelYaml('modelApproved: true\napprovedBy: "   "\napprovedAt: "2026-12-23"\n')
        .value,
    ).toBeUndefined();
    expect(
      parseTrainingModelYaml('modelApproved: true\napprovedBy: "KS"\napprovedAt: "banana"\n').value,
    ).toBeUndefined();
    expect(
      parseTrainingModelYaml('modelApproved: true\napprovedBy: "KS"\napprovedAt: "2026-02-30"\n')
        .value,
    ).toBeUndefined();
    expect(
      parseTrainingModelYaml('modelApproved: true\napprovedBy: " KS "\napprovedAt: "2026-12-23"\n')
        .value?.approvedBy,
    ).toBe('KS');
    const dupMatch = parseTrainingActionsYaml(
      'actions:\n  - { name: "stop(AF01)", match: { tag: HMI_STOP, equals: true } }\n  - { name: "halt(AF01)", match: { tag: HMI_STOP, equals: true } }\n',
    );
    expect(dupMatch.value).toBeUndefined();
    expect(dupMatch.diagnostics.some((d) => d.code === 'TRN-E002')).toBe(true);
  });

  it('timeline due: at cố định, when+after từ sự kiện, chưa kích hoạt chưa due', () => {
    const s = scenario();
    expect(trainingTimelineDue(s, [], 200_000).map((d) => d.index)).toEqual([0]);
    const due = trainingTimelineDue(s, [alm('ALM_FN01_FAULT', 120_000)], 200_000);
    expect(due.map((d) => [d.index, d.dueMs])).toEqual([
      [0, 120_000],
      [1, 130_000],
    ]);
    expect(trainingTimelineDue(s, [alm('ALM_FN01_FAULT', 120_000)], 129_999)).toHaveLength(1);
  });
});
