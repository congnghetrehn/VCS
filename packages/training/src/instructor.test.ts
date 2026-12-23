// Test instructor/trainee/debrief lõi thuần (P6.4.7 Q1–Q3=A):
// ẩn đáp án trainee, trạng thái timeline từ lệnh, canonical
// checkpoint/events, debrief HTML tất định + escape.
import { describe, expect, it } from 'vitest';
import { parseTrainingScenarioYaml, type TrainingEvent, type TrainingScenario } from '@vcs/schemas';
import { scoreTraining } from './engine.js';
import {
  redactScenarioForTrainee,
  redactScoreForTrainee,
  renderTrainingDebriefHtml,
  trainingCanonicalJson,
  trainingCheckpointCanonical,
  trainingEventsCanonical,
  trainingFrozen,
  trainingTimelineStates,
  type TrainingDebriefData,
} from './instructor.js';

const SCENARIO_YAML = `
id: tr_fan_trip
title: { vi: "Xử lý trip quạt", en: "Handle fan trip" }
level: basic
passScore: 70
timeline:
  - { at: 120s, inject: { equipment: FN01, fault: overload }, instructorNote: "Quạt FN01 trip bí mật" }
  - { at: 300s, message: { vi: "Kiểm tra dòng điện", en: "Check current" } }
  - { at: 600s, end: true }
objectives:
  - { vi: "Xác nhận alarm", en: "Acknowledge the alarm" }
scoring:
  - { id: r1, title: { vi: "Ack nhanh", en: "Ack fast" }, weight: 20, kind: response,
      trigger: { alarm: ALM_FN01_FAULT }, expect: "ackAlarm(ALM_FN01_FAULT)", within: 30s }
  - { id: r2, title: { vi: "Giảm tải đúng trình tự", en: "Unload in sequence" }, weight: 40,
      kind: sequence, expect: ["setManual(AF01)", "stop(AF01)"], within: 120s }
  - { id: r4, title: { vi: "An toàn dầu", en: "Oil safety" },
      weight: 10, kind: avoid, critical: true, forbid: { action: "start(CR01)" },
      whileTag: { tag: PS01_LOW_OIL, equals: true } }
`;

function scenario(): TrainingScenario {
  const r = parseTrainingScenarioYaml(SCENARIO_YAML);
  expect(r.diagnostics).toEqual([]);
  if (r.value === undefined) throw new Error('scenario parse failed');
  return r.value;
}

const FORBIDDEN = [
  'ackAlarm(ALM_FN01_FAULT)',
  'setManual(AF01)',
  'stop(AF01)',
  'start(CR01)',
  'PS01_LOW_OIL',
  'overload',
  'bí mật',
  '"critical":true',
  'instructorNote',
  'expect',
  'forbid',
  'whileTag',
  'inject',
];

describe('redact trainee (Q1 ẩn đáp án)', () => {
  it('scenario trainee không chứa expect/forbid/critical/inject/note', () => {
    const redacted = redactScenarioForTrainee(scenario());
    const json = JSON.stringify(redacted);
    for (const f of FORBIDDEN) expect(json).not.toContain(f);
    expect(redacted.title.vi).toBe('Xử lý trip quạt');
    expect(redacted.objectives).toHaveLength(1);
    expect(redacted.scoring.map((r) => [r.id, r.weight, r.kind])).toEqual([
      ['r1', 20, 'response'],
      ['r2', 40, 'sequence'],
      ['r4', 10, 'avoid'],
    ]);
    // timeline chỉ còn message + end
    expect(redacted.timeline).toHaveLength(2);
    expect(redacted.timeline[0]?.message?.vi).toBe('Kiểm tra dòng điện');
    expect(redacted.timeline[1]?.end).toBe(true);
  });

  it('score trainee bỏ steps/critical/canonical nhưng giữ điểm', () => {
    const events: TrainingEvent[] = [
      { kind: 'alarm', id: 'ALM_FN01_FAULT', state: 'active', simMs: 10_000 },
      { kind: 'action', name: 'ackAlarm(ALM_FN01_FAULT)', simMs: 20_000 },
      { kind: 'tag', tag: 'PS01_LOW_OIL', value: true, simMs: 25_000 },
      { kind: 'action', name: 'start(CR01)', simMs: 30_000 },
    ];
    const full = scoreTraining(scenario(), events, { finished: true });
    expect(full.criticalViolations).toHaveLength(1);
    const redacted = redactScoreForTrainee(full);
    const json = JSON.stringify(redacted);
    for (const f of ['start(CR01)', 'setManual(AF01)', '"critical":true']) {
      expect(json).not.toContain(f);
    }
    expect(redacted.percent).toBe(full.percent);
    expect(redacted.verdict).toBe('fail');
    expect(redacted.canonical).toBe('');
    expect(redacted.rules.every((r) => r.completedSteps.length === 0)).toBe(true);
  });
});

describe('timeline states từ lệnh append-only (Q2)', () => {
  it('pending/due/deferred/triggered/skipped tính tay', () => {
    const s = scenario();
    const noCmd = trainingTimelineStates(s, [], [], 130_000);
    expect(noCmd.map((x) => x.state)).toEqual(['due', 'pending', 'pending']);
    expect(noCmd[0]?.dueMs).toBe(120_000);

    const deferred = trainingTimelineStates(
      s,
      [],
      [{ kind: 'timeline.defer', simMs: 100_000, payload: { index: 0, deferMs: 60_000 } }],
      130_000,
    );
    expect(deferred[0]).toMatchObject({
      state: 'deferred',
      dueMs: 120_000,
      deferredMs: 60_000,
      effectiveDueMs: 180_000,
    });
    // tới mốc hoãn thì due lại
    expect(
      trainingTimelineStates(
        s,
        [],
        [{ kind: 'timeline.defer', simMs: 100_000, payload: { index: 0, deferMs: 60_000 } }],
        180_000,
      )[0]?.state,
    ).toBe('due');

    const decided = trainingTimelineStates(
      s,
      [],
      [
        { kind: 'timeline.defer', simMs: 1, payload: { index: 0, deferMs: 60_000 } },
        { kind: 'timeline.trigger', simMs: 150_000, payload: { index: 0 } },
        { kind: 'timeline.skip', simMs: 160_000, payload: { index: 1 } },
      ],
      700_000,
    );
    expect(decided[0]).toMatchObject({ state: 'triggered', decidedMs: 150_000, deferredMs: 60_000 });
    expect(decided[1]).toMatchObject({ state: 'skipped', decidedMs: 160_000 });
    expect(decided[2]?.state).toBe('due');
  });

  it('frozen suy từ lệnh mới nhất', () => {
    expect(trainingFrozen([])).toBe(false);
    expect(
      trainingFrozen([
        { kind: 'freeze', simMs: 1, payload: {} },
        { kind: 'message', simMs: 2, payload: { text: 'x' } },
      ]),
    ).toBe(true);
    expect(
      trainingFrozen([
        { kind: 'freeze', simMs: 1, payload: {} },
        { kind: 'unfreeze', simMs: 2, payload: {} },
      ]),
    ).toBe(false);
  });
});

describe('canonical checkpoint/events (Q3)', () => {
  it('canonicalJson sắp khóa đệ quy, tất định', () => {
    expect(trainingCanonicalJson({ b: 1, a: { d: [2, { f: 3, e: 4 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[2,{"e":4,"f":3}]},"b":1}',
    );
  });

  it('events canonical khử trùng eventId + sắp simMs; đổi sự kiện là đổi canonical', () => {
    const a: TrainingEvent[] = [
      { kind: 'action', name: 'stop(AF01)', simMs: 2000, eventId: 'x1' },
      { kind: 'alarm', id: 'ALM_A', state: 'active', simMs: 1000, eventId: 'x0' },
      { kind: 'action', name: 'stop(AF01)', simMs: 2000, eventId: 'x1' },
    ];
    const b: TrainingEvent[] = [a[1] as TrainingEvent, a[0] as TrainingEvent];
    expect(trainingEventsCanonical(a)).toBe(trainingEventsCanonical(b));
    const c: TrainingEvent[] = [
      { kind: 'alarm', id: 'ALM_A', state: 'active', simMs: 1001, eventId: 'x0' },
      a[0] as TrainingEvent,
    ];
    expect(trainingEventsCanonical(c)).not.toBe(trainingEventsCanonical(a));
  });

  it('checkpoint canonical đổi khi snapshot/eventsHash đổi', () => {
    const base = {
      sessionId: 'tr-1',
      scenarioHash: 'abc',
      simMs: 180_000,
      snapshot: { simTimeMs: 240_000, tags: { values: [1, 2] } },
      eventsHash: 'def',
      eventCount: 12,
    };
    expect(trainingCheckpointCanonical(base)).toBe(trainingCheckpointCanonical({ ...base }));
    expect(trainingCheckpointCanonical({ ...base, eventCount: 13 })).not.toBe(
      trainingCheckpointCanonical(base),
    );
    expect(
      trainingCheckpointCanonical({ ...base, snapshot: { simTimeMs: 240_001, tags: { values: [1, 2] } } }),
    ).not.toBe(trainingCheckpointCanonical(base));
  });
});

function debriefData(redacted: boolean): TrainingDebriefData {
  return {
    sessionId: 'tr-1',
    scenarioId: 'tr_fan_trip',
    scenarioTitle: { vi: 'Xử lý <trip> quạt', en: 'Handle fan trip' },
    trainee: 'hv1<script>alert(1)</script>',
    official: false,
    modelApproved: false,
    verdict: 'fail',
    percent: 90,
    passScore: 70,
    resultHash: 'a'.repeat(64),
    eventsHash: 'b'.repeat(64),
    redacted,
    rules: [
      {
        id: 'r4',
        title: { vi: 'An toàn dầu', en: 'Oil safety' },
        kind: 'avoid',
        critical: !redacted,
        weight: 10,
        earned: 0,
        status: 'violated',
        reason: 'avoid-violated',
        responseMs: null,
        violatedMs: 30_000,
      },
    ],
    criticalViolations: redacted ? [] : [{ ruleId: 'r4', simMs: 30_000, reason: 'avoid-violated' }],
    events: [{ kind: 'action', name: 'start(CR01)', simMs: 30_000, actor: 'hv1' }],
    commands: [{ kind: 'fault.inject', simMs: 120_000, actor: 'gv1', summary: 'FN01 overload' }],
    messages: [{ simMs: 121_000, actor: 'gv1', text: 'Bình tĩnh <b>xử lý</b>' }],
    comments: [
      { author: 'gv1', role: 'instructor', body: 'Cần ôn <i>quy trình</i>', wallAt: '2026-12-23T15:00:00.000Z' },
    ],
  };
}

describe('debrief HTML (Q2/Q3)', () => {
  it('tất định hai lần giống byte, escape chuỗi người dùng, không script', () => {
    const a = renderTrainingDebriefHtml(debriefData(false));
    const b = renderTrainingDebriefHtml(debriefData(false));
    expect(a).toBe(b);
    expect(a).not.toContain('<script>alert(1)</script>');
    expect(a).toContain('&lt;script&gt;');
    expect(a).toContain('Xử lý &lt;trip&gt; quạt');
    expect(a).toContain('[critical]');
    expect(a).toContain('Critical vi phạm');
    expect(a).toContain('không phải chứng chỉ pháp lý');
  });

  it('bản redacted không in critical/criticalViolations', () => {
    const html = renderTrainingDebriefHtml(debriefData(true));
    expect(html).not.toContain('[critical]');
    expect(html).not.toContain('Critical vi phạm');
    expect(html).toContain('Bản rút gọn cho học viên');
    // hành vi của chính trainee vẫn hiện trong bảng sự kiện
    expect(html).toContain('start(CR01)');
  });
});
