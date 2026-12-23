// Test instructor/trainee/debrief server (P6.4.7 Q1–Q3=A,
// docs/plans/P6.4.7.md mục 3/6): trainee không ghi chuẩn hóa + không
// lộ đáp án mọi đường ra, ingest operator/alarm/journal khử trùng +
// simMs tương đối, lệnh instructor qua sim hook tất định/khử trùng,
// freeze/gương/tin nhắn, checkpoint nhánh không sửa gốc + tamper bị
// phát hiện, debrief verify + nhận xét append-only + xóa engineer,
// kiosk state + ack alarm trainee trong phiên.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { StoreRepo, openStore, type RunStore } from '@vcs/store';
import { AuthLite, generateRoleToken } from './auth.js';
import { registerAlarmRoutes } from './routes/v1/alarms.js';
import { registerTrainingRoutes } from './routes/v1/training.js';
import { TrainingService, type TrainingSimHooks } from './training-service.js';
import type { AlarmService } from './alarm-service.js';

const ACTIONS_YAML = `actions:
  - { name: "ackAlarm(ALM_FN01_FAULT)", match: { ackAlarm: ALM_FN01_FAULT } }
  - { name: "setManual(AF01)", match: { faceplate: { equipment: AF01, command: man } } }
  - { name: "stop(AF01)", match: { tag: HMI_STOP_AF01, equals: true } }
  - { name: "start(CR01)", match: { tag: HMI_START_CR01, equals: true } }
`;
const SCENARIO_YAML = `id: tr_fan_trip
title: { vi: "Xử lý trip quạt", en: "Handle fan trip" }
level: basic
passScore: 70
timeline:
  - { at: 10s, inject: { equipment: FN01, fault: overload }, instructorNote: "trip bi mat" }
  - { at: 20s, message: { vi: "Kiểm tra dòng điện", en: "Check current" } }
  - { at: 600s, end: true }
objectives:
  - { vi: "Xác nhận alarm", en: "Acknowledge the alarm" }
scoring:
  - { id: r1, title: { vi: "Ack 30s", en: "Ack 30s" }, weight: 20, kind: response,
      trigger: { alarm: ALM_FN01_FAULT }, expect: "ackAlarm(ALM_FN01_FAULT)", within: 30s }
  - { id: r2, title: { vi: "Trình tự", en: "Sequence" }, weight: 40, kind: sequence,
      expect: ["setManual(AF01)", "stop(AF01)"], within: 120s }
  - { id: r4, title: { vi: "An toàn dầu", en: "Oil safety" }, weight: 10, kind: avoid,
      critical: true, forbid: { action: "start(CR01)" },
      whileTag: { tag: PS01_LOW_OIL, equals: true } }
  - { id: r3, title: { vi: "Không HH", en: "No HH" }, weight: 30, kind: avoid,
      forbid: { alarm: ALM_CR01_TEMP_HH } }
`;

const FORBIDDEN = [
  'ackAlarm(ALM_FN01_FAULT)',
  'setManual(AF01)',
  'start(CR01)',
  'PS01_LOW_OIL',
  'overload',
  'trip bi mat',
  '"critical":true',
  'instructorNote',
  'expect',
  'forbid',
  'whileTag',
];

const dirs: string[] = [];
const stores: RunStore[] = [];
afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

interface FakeSim {
  hooks: TrainingSimHooks;
  calls: string[];
  setNow(ms: number): void;
  now(): number;
}

function fakeSim(startMs = 60_000): FakeSim {
  let now = startMs;
  const calls: string[] = [];
  let faultSeq = 0;
  return {
    calls,
    setNow: (ms) => { now = ms; },
    now: () => now,
    hooks: {
      nowMs: () => now,
      pause: () => { calls.push('pause'); },
      resume: () => { calls.push('resume'); },
      injectFault: (equipment, fault) => {
        calls.push(`inject:${equipment}/${fault}@${String(now)}`);
        if (equipment === 'XX99') return { ok: false, code: 'PL-E001', message: 'không có thiết bị' };
        faultSeq += 1;
        return { ok: true, id: `fault-${String(faultSeq)}` };
      },
      clearFault: (faultId) => {
        calls.push(`clear:${faultId}`);
        return faultId.startsWith('fault-')
          ? { ok: true }
          : { ok: false, code: 'PL-E001', message: 'lỗi không tồn tại' };
      },
      writeTag: (tag, value) => {
        calls.push(`write:${tag}=${JSON.stringify(value)}`);
        return tag === 'TAG_LA'
          ? { ok: false, code: 'NOT_FOUND', message: 'tag không tồn tại' }
          : { ok: true };
      },
      createSnapshot: () => ({
        format: 'vcs-sim-snapshot',
        version: 1,
        simTimeMs: now,
        stepCount: Math.floor(now / 100),
        tags: { values: [now] },
        components: {},
        faulted: [],
      }),
      restoreSnapshot: (snapshot) => {
        const snap = snapshot as { simTimeMs: number };
        calls.push(`restore:${String(snap.simTimeMs)}`);
        now = snap.simTimeMs;
      },
      mirror: () => ({ sim: { simTimeMs: now }, tags: { values: [1] }, alarms: { alarms: [] } }),
    },
  };
}

interface Harness {
  dir: string;
  store: RunStore;
  repo: StoreRepo;
  svc: TrainingService;
  sim: FakeSim;
  audit: string[];
  published: Array<{ topic: string; type: string; data: unknown }>;
  fastify: FastifyInstance;
  tokens: Record<'engineer' | 'witness' | 'instructor' | 'trainee', string>;
}

function setup(): Harness {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-training-inst-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'training', 'scenarios'), { recursive: true });
  writeFileSync(join(dir, 'training', 'actions.yaml'), ACTIONS_YAML);
  writeFileSync(join(dir, 'training', 'scenarios', 'tr_fan_trip.yaml'), SCENARIO_YAML);
  const store = openStore(dir);
  stores.push(store);
  const repo = new StoreRepo(store.driver);
  const audit: string[] = [];
  const published: Harness['published'] = [];
  const sim = fakeSim();
  const svc = new TrainingService({
    dir,
    repo,
    audit: (e) => { audit.push(`${e.action}:${e.entity}:${e.role}`); },
    publish: (topic, type, data) => { published.push({ topic, type, data }); },
    sim: sim.hooks,
  });
  const roles = ['engineer', 'witness', 'instructor', 'trainee'] as const;
  const generated = Object.fromEntries(roles.map((r) => [r, generateRoleToken(r)])) as Record<
    (typeof roles)[number],
    ReturnType<typeof generateRoleToken>
  >;
  const fastify = Fastify();
  const auth = new AuthLite({
    bindHost: '127.0.0.1',
    tokenHashes: Object.fromEntries(roles.map((r) => [r, generated[r].hash])),
  });
  registerTrainingRoutes(fastify, { training: svc, auth });
  const fakeAlarms = {
    ack: () => ({ diagnostics: [] }),
    shelve: () => undefined,
    unshelve: () => undefined,
    snapshot: () => ({ alarms: [], counts: {}, simMs: sim.now(), etag: null, diagnostics: [] }),
  } as unknown as AlarmService;
  registerAlarmRoutes(fastify, {
    alarms: fakeAlarms,
    auth,
    traineeInTraining: (actor) => svc.hasRunningSessionForTrainee(actor),
  });
  return {
    dir,
    store,
    repo,
    svc,
    sim,
    audit,
    published,
    fastify,
    tokens: Object.fromEntries(roles.map((r) => [r, generated[r].token])) as Harness['tokens'],
  };
}

function headers(h: Harness, role: keyof Harness['tokens'], actor: string) {
  return { authorization: `Bearer ${h.tokens[role]}`, 'x-vcs-actor': actor };
}

async function createSession(h: Harness, trainee = 'hv1'): Promise<string> {
  const r = await h.fastify.inject({
    method: 'POST',
    url: '/api/v1/training/sessions',
    headers: headers(h, 'instructor', 'gv1'),
    payload: { scenarioId: 'tr_fan_trip', trainee, official: false },
  });
  expect(r.statusCode).toBe(201);
  return r.json<{ session: { id: string } }>().session.id;
}

describe('P6.4.7 Q1 nguồn tin cậy + ẩn đáp án', () => {
  it('trainee ghi sự kiện trực tiếp 403 TRN-E007 kể cả thô backdate; ingest thật vẫn vào', async () => {
    const h = setup();
    const id = await createSession(h);
    for (const events of [
      [{ kind: 'action', name: 'ackAlarm(ALM_FN01_FAULT)', simMs: 1000 }],
      [{ kind: 'alarm', id: 'ALM_FN01_FAULT', state: 'active', simMs: 1000 }],
      [{ kind: 'tag', tag: 'PS01_LOW_OIL', value: true, simMs: 1000 }],
      [
        { kind: 'tagWrite', tag: 'HMI_STOP_AF01', value: true, simMs: 1000 },
        { kind: 'action', name: 'stop(AF01)', simMs: 2000 },
      ],
    ]) {
      const r = await h.fastify.inject({
        method: 'POST',
        url: `/api/v1/training/sessions/${id}/events`,
        headers: headers(h, 'trainee', 'hv1'),
        payload: { events },
      });
      expect(r.statusCode).toBe(403);
      expect(r.json<{ error: { code: string } }>().error.code).toBe('TRN-E007');
    }
    expect(h.repo.listTrainingEvents(id)).toEqual([]);
    // Kind thô cũng là khai báo qua API, không phải thao tác HMI
    // thật: ackAlarm backdate lấy điểm response phải bị chặn.
    for (const events of [
      [{ kind: 'tagWrite', tag: 'HMI_STOP_AF01', value: true, simMs: 5000, eventId: 'operator:41' }],
      [{ kind: 'ackAlarm', alarmId: 'ALM_FN01_FAULT', simMs: 1000 }],
      [{ kind: 'faceplate', equipment: 'AF01', command: 'man', simMs: 1000 }],
    ]) {
      const raw = await h.fastify.inject({
        method: 'POST',
        url: `/api/v1/training/sessions/${id}/events`,
        headers: headers(h, 'trainee', 'hv1'),
        payload: { events },
      });
      expect(raw.statusCode).toBe(403);
      expect(raw.json<{ error: { code: string } }>().error.code).toBe('TRN-E007');
    }
    expect(h.repo.listTrainingEvents(id)).toEqual([]);
    const ingest = await h.svc.ingestOperatorAction({
      id: 41, actor: 'hv1', role: 'trainee', kind: 'tag.write',
      tag: 'HMI_STOP_AF01', value: true, simMs: 65_000,
    });
    expect(ingest.inserted).toBe(2); // tag + action operator:41 từ thao tác thật
    await h.fastify.close();
  });

  it('snapshot/detail/list/create trainee không lộ đáp án; instructor đầy đủ', async () => {
    const h = setup();
    const id = await createSession(h);
    await h.svc.appendEvents(
      id,
      [
        { kind: 'tag', tag: 'PS01_LOW_OIL', value: true, simMs: 0 },
        { kind: 'action', name: 'start(CR01)', simMs: 1000 },
      ],
      { role: 'instructor', actor: 'gv1', via: 'token' },
    );
    for (const url of [
      '/api/v1/training',
      '/api/v1/training/sessions',
      `/api/v1/training/sessions/${id}`,
    ]) {
      const r = await h.fastify.inject({
        method: 'GET',
        url,
        headers: headers(h, 'trainee', 'hv1'),
      });
      expect(r.statusCode, url).toBe(200);
      for (const f of FORBIDDEN) expect(r.body, `${url} lộ ${f}`).not.toContain(f);
    }
    const snapTrainee = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/training',
      headers: headers(h, 'trainee', 'hv1'),
    });
    expect(snapTrainee.json<{ redacted: boolean; actions: { actions: unknown[] } }>())
      .toMatchObject({ redacted: true, actions: { actions: [] } });
    const snapInstructor = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/training',
      headers: headers(h, 'instructor', 'gv1'),
    });
    expect(snapInstructor.body).toContain('ackAlarm(ALM_FN01_FAULT)');
    const detailTrainee = await h.fastify.inject({
      method: 'GET',
      url: `/api/v1/training/sessions/${id}`,
      headers: headers(h, 'trainee', 'hv1'),
    });
    const detail = detailTrainee.json<{
      commands: unknown[];
      timelineStates: unknown[];
      liveScore: { canonical: string; criticalViolations: unknown[] };
    }>();
    expect(detail.commands).toEqual([]);
    expect(detail.timelineStates).toEqual([]);
    expect(detail.liveScore.canonical).toBe('');
    expect(detail.liveScore.criticalViolations).toEqual([]);
    await h.fastify.close();
  });

  it('ingest operator/alarm/journal: simMs tương đối, khử trùng replay, điểm response đúng', async () => {
    const h = setup();
    const id = await createSession(h); // session.start absSimMs=60000
    // Alarm active abs 70000 -> tương đối 10000, mọi phiên running.
    const a1 = await h.svc.ingestAlarmHistory({
      id: 7, alarmId: 'ALM_FN01_FAULT', kind: 'activated', simMs: 70_000,
    });
    expect(a1).toMatchObject({ sessions: 1, inserted: 1 });
    const a1dup = await h.svc.ingestAlarmHistory({
      id: 7, alarmId: 'ALM_FN01_FAULT', kind: 'activated', simMs: 70_000,
    });
    expect(a1dup).toMatchObject({ inserted: 0, duplicates: 1 });
    // Operator faceplate abs 85000 -> action setManual tương đối 25000 + tag.
    const op = {
      id: 41, actor: 'hv1', role: 'trainee' as const, kind: 'tag.pulse',
      tag: 'AF01_HMI_MAN', value: true, simMs: 85_000,
      faceplate: { equipment: 'AF01', command: 'man' },
    };
    expect((await h.svc.ingestOperatorAction(op)).inserted).toBe(2);
    expect((await h.svc.ingestOperatorAction(op)).inserted).toBe(0);
    // Operator của instructor không tính điểm hộ.
    expect(
      (await h.svc.ingestOperatorAction({ ...op, id: 42, actor: 'gv1', role: 'instructor' }))
        .sessionId,
    ).toBeNull();
    // Ack trainee abs 90000 -> alarm ack + action ackAlarm tương đối 30000.
    const ack = await h.svc.ingestAlarmHistory({
      id: 9, alarmId: 'ALM_FN01_FAULT', kind: 'acknowledged', simMs: 90_000,
      actor: 'hv1', role: 'trainee',
    });
    expect(ack.inserted).toBe(2);
    expect(
      (await h.svc.ingestAlarmHistory({
        id: 9, alarmId: 'ALM_FN01_FAULT', kind: 'acknowledged', simMs: 90_000,
        actor: 'hv1', role: 'trainee',
      })).inserted,
    ).toBe(0);
    // Shelve không vào scoring.
    expect(
      (await h.svc.ingestAlarmHistory({
        id: 10, alarmId: 'ALM_FN01_FAULT', kind: 'shelved', simMs: 91_000,
        actor: 'gv1', role: 'instructor',
      })).inserted,
    ).toBe(0);
    // Journal fault.inject hai lần (replay cùng step/simTime) -> 1 lệnh;
    // tag.write journal bỏ qua (operator log đã nối).
    const journalEv = {
      kind: 'fault.inject', seq: 3, step: 700, offset: 5, simTimeMs: 70_000,
      source: 'api', applied: 'immediate',
      request: { target: { equipment: 'FN01', fault: 'overload' }, when: { at: 'now' } },
    };
    expect(h.svc.ingestJournalEvent(journalEv).inserted).toBe(1);
    expect(h.svc.ingestJournalEvent({ ...journalEv, seq: 0, offset: 0 }).inserted).toBe(0);
    expect(
      h.svc.ingestJournalEvent({
        kind: 'tag.write', seq: 4, step: 850, offset: 6, simTimeMs: 85_000,
        source: 'hmi', applied: 'step', name: 'AF01_HMI_MAN', value: true,
      }).inserted,
    ).toBe(0);
    const detail = h.svc.sessionDetail(id, { role: 'instructor', actor: 'gv1', via: 'token' });
    const payloads = detail.events.map((e) => [e.kind, e.simMs]);
    expect(payloads).toContainEqual(['alarm', 10_000]);
    expect(payloads).toContainEqual(['action', 25_000]);
    expect(payloads).toContainEqual(['action', 30_000]);
    // response trigger 10000, ack action 30000 -> 20000 <= 30000 đạt.
    expect(detail.liveScore.rules.find((r) => r.id === 'r1')).toMatchObject({
      status: 'passed',
      responseMs: 20_000,
    });
    expect(detail.commands.filter((c) => c.kind === 'journal')).toHaveLength(1);
    await h.fastify.close();
  });
});

describe('P6.4.7 Q2 instructor station + kiosk + gương', () => {
  it('timeline trigger/defer/skip + fault/freeze/message khử trùng commandId, quyền vai', async () => {
    const h = setup();
    const id = await createSession(h);
    const instructor = headers(h, 'instructor', 'gv1');
    const post = (payload: unknown, hdrs = instructor) =>
      h.fastify.inject({
        method: 'POST',
        url: `/api/v1/training/sessions/${id}/instructor`,
        headers: hdrs,
        payload: payload as Record<string, unknown>,
      });
    // Trainee/witness không điều khiển.
    for (const [role, actor] of [['trainee', 'hv1'], ['witness', 'w1']] as const) {
      const r = await post(
        { commandId: 'x1', kind: 'freeze' },
        headers(h, role, actor),
      );
      expect(r.statusCode).toBe(403);
    }
    // Defer timeline[0] +60s rồi trigger: tiêm lỗi đúng một lần.
    const defer = await post({ commandId: 'd1', kind: 'timeline.defer', index: 0, deferMs: 60_000 });
    expect(defer.statusCode).toBe(200);
    expect(
      defer.json<{ timelineStates: Array<{ state: string; effectiveDueMs: number }> }>()
        .timelineStates[0],
    ).toMatchObject({ state: 'deferred', effectiveDueMs: 70_000 });
    h.sim.setNow(70_000);
    const trig = await post({ commandId: 't1', kind: 'timeline.trigger', index: 0 });
    expect(trig.statusCode).toBe(200);
    expect(h.sim.calls).toContain('inject:FN01/overload@70000');
    // Cùng commandId + payload: không tiêm lại.
    const trigDup = await post({ commandId: 't1', kind: 'timeline.trigger', index: 0 });
    expect(trigDup.json<{ inserted: boolean }>().inserted).toBe(false);
    expect(h.sim.calls.filter((c) => c.startsWith('inject:FN01'))).toHaveLength(1);
    // Cùng commandId khác payload -> 409; trigger lại index đã quyết -> 409.
    expect((await post({ commandId: 't1', kind: 'freeze' })).statusCode).toBe(409);
    expect((await post({ commandId: 't2', kind: 'timeline.trigger', index: 0 })).statusCode)
      .toBe(409);
    // Timeline message -> trainee thấy tin nhắn, không thấy commands.
    expect((await post({ commandId: 't3', kind: 'timeline.trigger', index: 1 })).statusCode)
      .toBe(200);
    expect((await post({ commandId: 't4', kind: 'timeline.skip', index: 2 })).statusCode)
      .toBe(200);
    const msg = await post({ commandId: 'm1', kind: 'message', text: 'Bình tĩnh xử lý nhé' });
    expect(msg.statusCode).toBe(200);
    const detailTrainee = h.svc.sessionDetail(id, {
      role: 'trainee', actor: 'hv1', via: 'token',
    });
    expect(detailTrainee.messages.map((m) => m.text)).toEqual([
      'Kiểm tra dòng điện',
      'Bình tĩnh xử lý nhé',
    ]);
    expect(detailTrainee.commands).toEqual([]);
    // WS publish không mang fault/overload, chỉ kind + text tin nhắn.
    const publishedJson = JSON.stringify(h.published);
    expect(publishedJson).not.toContain('overload');
    expect(publishedJson).toContain('Bình tĩnh xử lý nhé');
    // Fault thủ công + clear + source.set + lỗi sim nêu rõ không ghi lệnh.
    const fault = await post({
      commandId: 'f1', kind: 'fault.inject', equipment: 'FN01', fault: 'overload',
    });
    expect(fault.statusCode).toBe(200);
    const faultId = (
      fault.json<{ command: { payload: { result: { faultId: string } } } }>()
        .command.payload.result.faultId
    );
    expect((await post({ commandId: 'f2', kind: 'fault.clear', faultId })).statusCode).toBe(200);
    expect(
      (await post({ commandId: 'f3', kind: 'fault.inject', equipment: 'XX99', fault: 'x' }))
        .statusCode,
    ).toBe(409);
    expect(h.repo.listTrainingCommands(id).some((c) => c.commandId === 'f3')).toBe(false);
    expect(
      (await post({ commandId: 's1', kind: 'source.set', tag: 'TT01', value: 88 })).statusCode,
    ).toBe(200);
    expect(h.sim.calls).toContain('write:TT01=88');
    // Freeze/unfreeze: unfreeze khi chưa freeze bị chặn.
    expect((await post({ commandId: 'u0', kind: 'unfreeze' })).statusCode).toBe(409);
    const freeze = await post({ commandId: 'z1', kind: 'freeze' });
    expect(freeze.json<{ frozen: boolean }>().frozen).toBe(true);
    expect(h.sim.calls).toContain('pause');
    const unfreeze = await post({ commandId: 'u1', kind: 'unfreeze' });
    expect(unfreeze.json<{ frozen: boolean }>().frozen).toBe(false);
    expect(h.sim.calls).toContain('resume');
    expect(h.audit.some((a) => a.startsWith('training.instructor.timeline.trigger'))).toBe(true);
    await h.fastify.close();
  });

  it('gương read-only: witness xem, trainee 403; kiosk khóa khi running, mở khi xong', async () => {
    const h = setup();
    const id = await createSession(h);
    await h.svc.ingestOperatorAction({
      id: 1, actor: 'hv1', role: 'trainee', kind: 'tag.write',
      tag: 'HMI_STOP_AF01', value: true, simMs: 61_000, screenId: 'scr-main',
    });
    // Operator log bền cho gương (ingest không tự ghi operator_actions).
    h.repo.appendOperatorAction({
      actor: 'hv1', role: 'trainee', kind: 'tag.write', tag: 'HMI_STOP_AF01',
      value: true, screenId: 'scr-main', simMs: 61_000,
    });
    const mirrorWitness = await h.fastify.inject({
      method: 'GET',
      url: `/api/v1/training/sessions/${id}/mirror`,
      headers: headers(h, 'witness', 'w1'),
    });
    expect(mirrorWitness.statusCode).toBe(200);
    expect(
      mirrorWitness.json<{ mirrorAvailable: boolean; lastScreenId: string }>(),
    ).toMatchObject({ mirrorAvailable: true, lastScreenId: 'scr-main' });
    const mirrorTrainee = await h.fastify.inject({
      method: 'GET',
      url: `/api/v1/training/sessions/${id}/mirror`,
      headers: headers(h, 'trainee', 'hv1'),
    });
    expect(mirrorTrainee.statusCode).toBe(403);
    const kiosk = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/training/kiosk',
      headers: headers(h, 'trainee', 'hv1'),
    });
    expect(kiosk.json<{ locked: boolean; sessionId: string }>()).toMatchObject({
      locked: true,
      sessionId: id,
    });
    // Ack alarm trainee trong phiên được, shelve vẫn 403.
    const ack = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/alarms/ALM_FN01_FAULT/ack',
      headers: headers(h, 'trainee', 'hv1'),
      payload: {},
    });
    expect(ack.statusCode).toBe(200);
    const shelve = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/alarms/ALM_FN01_FAULT/shelve',
      headers: headers(h, 'trainee', 'hv1'),
      payload: { durationMs: 60_000 },
    });
    expect(shelve.statusCode).toBe(403);
    // Kết thúc phiên -> kiosk mở, ack trainee lại 403 như P6.4.1.
    await h.svc.finishSession(id, { role: 'instructor', actor: 'gv1', via: 'token' });
    const kioskAfter = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/training/kiosk',
      headers: headers(h, 'trainee', 'hv1'),
    });
    expect(kioskAfter.json<{ locked: boolean }>().locked).toBe(false);
    const ackAfter = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/alarms/ALM_FN01_FAULT/ack',
      headers: headers(h, 'trainee', 'hv1'),
      payload: {},
    });
    expect(ackAfter.statusCode).toBe(403);
    await h.fastify.close();
  });
});

describe('P6.4.7 Q3 checkpoint nhánh + debrief verify', () => {
  it('checkpoint/khôi phục nhánh mới không sửa gốc; tamper snapshot bị phát hiện; xóa engineer', async () => {
    const h = setup();
    const id = await createSession(h);
    const instructor = headers(h, 'instructor', 'gv1');
    await h.svc.appendEvents(
      id,
      [
        { kind: 'alarm', id: 'ALM_FN01_FAULT', state: 'active', simMs: 10_000, eventId: 'e1' },
        { kind: 'ackAlarm', alarmId: 'ALM_FN01_FAULT', simMs: 20_000, eventId: 'e2' },
      ],
      { role: 'instructor', actor: 'gv1', via: 'token' },
    );
    h.sim.setNow(90_000); // tương đối 30000
    const created = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/checkpoints`,
      headers: instructor,
      payload: { label: 'sau ack' },
    });
    expect(created.statusCode).toBe(201);
    const cp = created.json<{
      checkpoint: { id: string; simMs: number; eventCount: number };
    }>().checkpoint;
    expect(cp).toMatchObject({ simMs: 30_000, eventCount: 2 });
    // Sự kiện thêm sau checkpoint không vào nhánh khôi phục.
    await h.svc.appendEvents(
      id,
      [{ kind: 'tagWrite', tag: 'HMI_STOP_AF01', value: true, simMs: 40_000, eventId: 'e3' }],
      { role: 'instructor', actor: 'gv1', via: 'token' },
    );
    const parentEventsBefore = h.repo.listTrainingEvents(id).length;
    h.sim.setNow(200_000);
    const restored = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/checkpoints/${cp.id}/restore`,
      headers: instructor,
      payload: {},
    });
    expect(restored.statusCode).toBe(201);
    const branch = restored.json<{
      session: { id: string; official: boolean; state: string };
      origin: { parentSessionId: string; checkpointId: string };
      copiedEvents: number;
    }>();
    expect(branch.copiedEvents).toBe(2);
    expect(branch.session.official).toBe(false);
    expect(branch.session.state).toBe('running');
    expect(branch.origin).toMatchObject({ parentSessionId: id, checkpointId: cp.id });
    expect(h.repo.listTrainingEvents(branch.session.id)).toHaveLength(2);
    expect(h.repo.listTrainingEvents(id)).toHaveLength(parentEventsBefore);
    expect(h.repo.getTrainingSession(id)?.state).toBe('running');
    expect(h.sim.calls).toContain('restore:90000');
    expect(h.sim.now()).toBe(90_000);
    // Verify khớp; sửa snapshot trong DB (bỏ trigger như kẻ có file DB)
    // -> verify lệch + restore bị chặn TRN-E009.
    const verifyOk = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/checkpoints/${cp.id}/verify`,
      headers: instructor,
      payload: {},
    });
    expect(verifyOk.json<{ matches: boolean }>().matches).toBe(true);
    h.store.driver.exec('DROP TRIGGER trg_training_checkpoints_no_update');
    h.store.driver
      .prepare("UPDATE training_checkpoints SET snapshot_json='{\"simTimeMs\":1}' WHERE id=?")
      .run(cp.id);
    const verifyBad = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/checkpoints/${cp.id}/verify`,
      headers: instructor,
      payload: {},
    });
    expect(verifyBad.json<{ matches: boolean; hashMatches: boolean }>()).toMatchObject({
      matches: false,
      hashMatches: false,
    });
    const restoreBad = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/checkpoints/${cp.id}/restore`,
      headers: instructor,
      payload: {},
    });
    expect(restoreBad.statusCode).toBe(409);
    expect(restoreBad.json<{ error: { code: string } }>().error.code).toBe('TRN-E009');
    // Xóa checkpoint: instructor 403, engineer thiếu lý do 400, có lý do 200.
    const delInstructor = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/checkpoints/${cp.id}/delete`,
      headers: instructor,
      payload: { reason: 'thử' },
    });
    expect(delInstructor.statusCode).toBe(403);
    const delNoReason = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/checkpoints/${cp.id}/delete`,
      headers: headers(h, 'engineer', 'ks1'),
      payload: { reason: ' ' },
    });
    expect(delNoReason.statusCode).toBe(400);
    const del = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/checkpoints/${cp.id}/delete`,
      headers: headers(h, 'engineer', 'ks1'),
      payload: { reason: 'checkpoint đã bị sửa, giữ audit' },
    });
    expect(del.statusCode).toBe(200);
    expect(h.repo.getTrainingCheckpoint(cp.id)).toBeUndefined();
    // Origin nhánh vẫn giữ vết checkpoint đã xóa.
    expect(h.repo.getTrainingSessionOrigin(branch.session.id)?.checkpointId).toBe(cp.id);
    await h.fastify.close();
  });

  it('debrief sinh/verify/nhận xét append-only/stale/tamper/xóa engineer; trainee bản rút gọn', async () => {
    const h = setup();
    const id = await createSession(h);
    const instructor = headers(h, 'instructor', 'gv1');
    await h.svc.appendEvents(
      id,
      [
        { kind: 'tag', tag: 'PS01_LOW_OIL', value: true, simMs: 0, eventId: 'e0' },
        { kind: 'alarm', id: 'ALM_FN01_FAULT', state: 'active', simMs: 10_000, eventId: 'e1' },
        { kind: 'ackAlarm', alarmId: 'ALM_FN01_FAULT', simMs: 20_000, eventId: 'e2' },
        { kind: 'tagWrite', tag: 'HMI_START_CR01', value: true, simMs: 30_000, eventId: 'e3' },
      ],
      { role: 'instructor', actor: 'gv1', via: 'token' },
    );
    // Debrief trước finish -> 409; nhận xét trainee/witness 403.
    const early = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/debrief`,
      headers: instructor,
      payload: {},
    });
    expect(early.statusCode).toBe(409);
    for (const [role, actor] of [['trainee', 'hv1'], ['witness', 'w1']] as const) {
      const c = await h.fastify.inject({
        method: 'POST',
        url: `/api/v1/training/sessions/${id}/comments`,
        headers: headers(h, role, actor),
        payload: { body: 'nhận xét lậu' },
      });
      expect(c.statusCode).toBe(403);
    }
    await h.svc.finishSession(id, { role: 'instructor', actor: 'gv1', via: 'token' });
    const comment = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/comments`,
      headers: instructor,
      payload: { body: 'Ack tốt, nhưng start khi dầu thấp là lỗi critical.' },
    });
    expect(comment.statusCode).toBe(201);
    const gen = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/debrief`,
      headers: instructor,
      payload: {},
    });
    expect(gen.statusCode).toBe(201);
    const genBody = gen.json<{
      debrief: { id: string; commentsCount: number; commentsStale: boolean };
      html: string;
    }>();
    expect(genBody.debrief).toMatchObject({ commentsCount: 1, commentsStale: false });
    expect(genBody.html).toContain('Critical vi phạm');
    expect(genBody.html).toContain('Ack tốt');
    // Trainee đọc bản rút gọn: không critical/lệnh tiêm, có nhận xét.
    const traineeDebrief = await h.fastify.inject({
      method: 'GET',
      url: `/api/v1/training/sessions/${id}/debrief`,
      headers: headers(h, 'trainee', 'hv1'),
    });
    expect(traineeDebrief.statusCode).toBe(200);
    const td = traineeDebrief.json<{ html: string; redacted: boolean }>();
    expect(td.redacted).toBe(true);
    expect(td.html).not.toContain('Critical vi phạm');
    expect(td.html).not.toContain('[critical]');
    expect(td.html).toContain('Ack tốt');
    // HTML export instructor.
    const htmlExport = await h.fastify.inject({
      method: 'GET',
      url: `/api/v1/training/sessions/${id}/debrief?format=html`,
      headers: instructor,
    });
    expect(htmlExport.headers['content-type']).toContain('text/html');
    expect(htmlExport.body).toContain('Báo cáo debrief');
    // Verify khớp; nhận xét mới -> stale; sinh lại bản mới append-only.
    const verify = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/debrief/verify`,
      headers: headers(h, 'trainee', 'hv1'),
      payload: {},
    });
    expect(verify.json<{ matches: boolean }>().matches).toBe(true);
    await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/comments`,
      headers: instructor,
      payload: { body: 'Ôn lại quy trình dầu bôi trơn.' },
    });
    const verifyStale = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/debrief/verify`,
      headers: instructor,
      payload: {},
    });
    expect(verifyStale.json<{ matches: boolean; commentsStale: boolean }>()).toMatchObject({
      matches: true,
      commentsStale: true,
    });
    const gen2 = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/debrief`,
      headers: instructor,
      payload: {},
    });
    expect(gen2.json<{ debrief: { id: string; commentsCount: number } }>().debrief)
      .toMatchObject({ commentsCount: 2 });
    expect(h.repo.listTrainingDebriefs(id)).toHaveLength(2);
    // Sửa HTML bản mới nhất trong DB -> verify htmlMatches=false.
    const latestId = gen2.json<{ debrief: { id: string } }>().debrief.id;
    h.store.driver.exec('DROP TRIGGER trg_training_debriefs_no_update');
    h.store.driver
      .prepare("UPDATE training_debriefs SET html='<html>gia</html>' WHERE id=?")
      .run(latestId);
    const verifyTamper = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/debrief/verify`,
      headers: instructor,
      payload: {},
    });
    expect(
      verifyTamper.json<{ matches: boolean; htmlMatches: boolean; resultMatches: boolean }>(),
    ).toMatchObject({ matches: false, htmlMatches: false, resultMatches: true });
    // Xóa debrief: instructor 403, engineer + lý do 200, bản cũ còn.
    const delInstructor = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/debriefs/${latestId}/delete`,
      headers: instructor,
      payload: { reason: 'bản bị sửa' },
    });
    expect(delInstructor.statusCode).toBe(403);
    const del = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/debriefs/${latestId}/delete`,
      headers: headers(h, 'engineer', 'ks1'),
      payload: { reason: 'bản debrief bị sửa ngoài append-only' },
    });
    expect(del.statusCode).toBe(200);
    expect(h.repo.listTrainingDebriefs(id)).toHaveLength(1);
    expect(h.audit.some((a) => a.startsWith('training.debrief.generated'))).toBe(true);
    expect(h.audit.some((a) => a.startsWith('training.comment.added'))).toBe(true);
    await h.fastify.close();
  });
  it('gate probe: nhận xét ẩn với trainee khi running, hiện sau finish; debrief đúng lang xin', async () => {
    const h = setup();
    const id = await createSession(h);
    const instructor = headers(h, 'instructor', 'gv1');
    await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/comments`,
      headers: instructor,
      payload: { body: 'ghi chú đáp án bí mật' },
    });
    const runningDetail = await h.fastify.inject({
      method: 'GET',
      url: `/api/v1/training/sessions/${id}`,
      headers: headers(h, 'trainee', 'hv1'),
    });
    expect(runningDetail.body).not.toContain('ghi chú đáp án bí mật');
    expect(runningDetail.json<{ comments: unknown[] }>().comments).toEqual([]);
    await h.svc.finishSession(id, { role: 'instructor', actor: 'gv1', via: 'token' });
    const finishedDetail = await h.fastify.inject({
      method: 'GET',
      url: `/api/v1/training/sessions/${id}`,
      headers: headers(h, 'trainee', 'hv1'),
    });
    expect(finishedDetail.body).toContain('ghi chú đáp án bí mật');
    // Sinh debrief tiếng Việt, xin bản English phải ra English.
    await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/debrief`,
      headers: instructor,
      payload: { lang: 'vi' },
    });
    const en = await h.fastify.inject({
      method: 'GET',
      url: `/api/v1/training/sessions/${id}/debrief?lang=en`,
      headers: instructor,
    });
    expect(en.json<{ html: string }>().html).toContain('Training debrief report');
    expect(en.json<{ html: string }>().html).not.toContain('Báo cáo debrief huấn luyện');
    await h.fastify.close();
  });

  it('gate probe: timeline trigger source fail không tiêm lỗi, retry không tiêm hai lần', async () => {
    const h = setup();
    const instructor = headers(h, 'instructor', 'gv1');
    const put = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/training/scenarios/tr_partial',
      headers: instructor,
      payload: {
        expectedEtag: null,
        content: [
          'id: tr_partial',
          'title: { vi: "Partial", en: "Partial" }',
          'timeline:',
          '  - { at: 10s, inject: { equipment: FN01, fault: overload }, source: { tag: TAG_LA, value: true } }',
          'objectives: []',
          'scoring:',
          '  - { id: r1, title: { vi: "An toàn", en: "Safe" }, weight: 100, kind: avoid, forbid: { alarm: ALM_X } }',
          '',
        ].join('\n'),
      },
    });
    expect(put.statusCode).toBe(200);
    const created = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/training/sessions',
      headers: instructor,
      payload: { scenarioId: 'tr_partial', trainee: 'hv1', official: false },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json<{ session: { id: string } }>().session.id;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const r = await h.fastify.inject({
        method: 'POST',
        url: `/api/v1/training/sessions/${id}/instructor`,
        headers: instructor,
        payload: { commandId: 'partial-1', kind: 'timeline.trigger', index: 0 },
      });
      expect(r.statusCode).toBe(409);
    }
    expect(h.sim.calls.filter((c) => c.startsWith('inject:'))).toEqual([]);
    expect(h.repo.listTrainingCommands(id).filter((c) => c.kind === 'timeline.trigger')).toEqual([]);
    await h.fastify.close();
  });

  it('gate probe: finish drain ingest đang bay; ingest sau finish bỏ qua êm không ném trigger', async () => {
    const h = setup();
    const id = await createSession(h);
    await h.svc.ingestAlarmHistory({
      id: 7, alarmId: 'ALM_FN01_FAULT', kind: 'activated', simMs: 70_000,
    });
    // Thao tác ack của trainee xảy ra trước finish nhưng ingest chưa
    // await (còn chờ đọc snapshot): finish phải chờ nó vào điểm.
    const ingestP = h.svc.ingestAlarmHistory({
      id: 9, alarmId: 'ALM_FN01_FAULT', kind: 'acknowledged', simMs: 90_000,
      actor: 'hv1', role: 'trainee',
    });
    const finished = await h.svc.finishSession(id, {
      role: 'instructor', actor: 'gv1', via: 'token',
    });
    expect((await ingestP).inserted).toBe(2);
    expect(finished.result.rules.find((r) => r.id === 'r1')).toMatchObject({
      status: 'passed',
      responseMs: 20_000,
    });
    // Ingest đến sau khi phiên đóng: không ghi, không ném lỗi trigger.
    const late = await h.svc.ingestOperatorAction({
      id: 99, actor: 'hv1', role: 'trainee', kind: 'tag.pulse',
      tag: 'AF01_HMI_MAN', value: true, simMs: 95_000,
      faceplate: { equipment: 'AF01', command: 'man' },
    });
    expect(late.inserted).toBe(0);
    const lateAlarm = await h.svc.ingestAlarmHistory({
      id: 11, alarmId: 'ALM_FN01_FAULT', kind: 'cleared', simMs: 96_000,
    });
    expect(lateAlarm.inserted).toBe(0);
    await h.fastify.close();
  });

  it('gate probe 2: trainee không tự official/bulk ack; WS không lộ kind/điểm; simMs lệnh server đóng dấu', async () => {
    const h = setup();
    const official = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/training/sessions',
      headers: headers(h, 'trainee', 'hv1'),
      payload: { scenarioId: 'tr_fan_trip', official: true },
    });
    expect(official.statusCode).toBe(403);
    expect(official.json<{ error: { code: string } }>().error.code).toBe('TRN-E005');
    const id = await createSession(h);
    const singleAck = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/alarms/ALM_FN01_FAULT/ack',
      headers: headers(h, 'trainee', 'hv1'),
      payload: {},
    });
    expect(singleAck.statusCode).toBe(200);
    const bulkAck = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/alarms/bulk/ack',
      headers: headers(h, 'trainee', 'hv1'),
      payload: { ids: ['ALM_FN01_FAULT'] },
    });
    expect(bulkAck.statusCode).toBe(403);
    const msg = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/instructor`,
      headers: headers(h, 'instructor', 'gv1'),
      payload: { commandId: 'msg-backdate', kind: 'message', text: 'chào', simMs: 999_999 },
    });
    expect(msg.statusCode).toBe(200);
    expect(msg.json<{ command: { simMs: number } }>().command.simMs).toBe(0);
    const cmdPub = h.published.find((x) => x.type === 'training.instructor.command');
    expect(cmdPub?.data).toMatchObject({ sessionId: id, simMs: 0, text: 'chào' });
    expect(cmdPub?.data).not.toHaveProperty('kind');
    const createdPub = h.published.find((x) => x.type === 'training.session.created');
    expect(Object.keys(createdPub?.data as object).sort()).toEqual(['sessionId', 'state']);
    await h.fastify.close();
  });

  it('gate probe 2: ingest trước mốc phiên/lúc freeze không tính điểm; source.set vào whileTag', async () => {
    const h = setup();
    const id = await createSession(h); // start abs 60000
    const early = await h.svc.ingestOperatorAction({
      id: 1, actor: 'hv1', role: 'trainee', kind: 'tag.pulse',
      tag: 'AF01_HMI_MAN', value: true, simMs: 59_000,
      faceplate: { equipment: 'AF01', command: 'man' },
    });
    expect(early.inserted).toBe(0);
    const earlyAlarm = await h.svc.ingestAlarmHistory({
      id: 2, alarmId: 'ALM_FN01_FAULT', kind: 'activated', simMs: 59_500,
    });
    expect(earlyAlarm.inserted).toBe(0);
    const instructor = headers(h, 'instructor', 'gv1');
    await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/instructor`,
      headers: instructor,
      payload: { commandId: 'freeze-1', kind: 'freeze' },
    });
    const frozenOp = await h.svc.ingestOperatorAction({
      id: 3, actor: 'hv1', role: 'trainee', kind: 'tag.pulse',
      tag: 'AF01_HMI_MAN', value: true, simMs: 60_000,
      faceplate: { equipment: 'AF01', command: 'man' },
    });
    expect(frozenOp.inserted).toBe(0);
    await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/instructor`,
      headers: instructor,
      payload: { commandId: 'unfreeze-1', kind: 'unfreeze' },
    });
    // Instructor đặt source dầu thấp -> tag event; trainee start sau
    // đó phải vi phạm avoid whileTag critical r4.
    h.sim.setNow(65_000);
    const src = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/instructor`,
      headers: instructor,
      payload: { commandId: 'src-oil', kind: 'source.set', tag: 'PS01_LOW_OIL', value: true },
    });
    expect(src.statusCode).toBe(200);
    const start = await h.svc.ingestOperatorAction({
      id: 4, actor: 'hv1', role: 'trainee', kind: 'tag.write',
      tag: 'HMI_START_CR01', value: true, simMs: 70_000,
    });
    expect(start.inserted).toBe(2);
    const detail = h.svc.sessionDetail(id, { role: 'instructor', actor: 'gv1', via: 'token' });
    expect(detail.events).toContainEqual(
      expect.objectContaining({ kind: 'tag', tag: 'PS01_LOW_OIL', value: true, simMs: 5_000 }),
    );
    expect(detail.liveScore.rules.find((r) => r.id === 'r4')).toMatchObject({
      status: 'violated',
      violatedMs: 10_000,
    });
    await h.fastify.close();
  });

  it('gate probe 2: restore tiếp trục simMs checkpoint, frozen nhất quán, unfreeze chạy tiếp', async () => {
    const h = setup();
    const id = await createSession(h);
    const instructor = headers(h, 'instructor', 'gv1');
    await h.svc.appendEvents(
      id,
      [
        { kind: 'alarm', id: 'ALM_FN01_FAULT', state: 'active', simMs: 10_000, eventId: 'e1' },
        { kind: 'ackAlarm', alarmId: 'ALM_FN01_FAULT', simMs: 20_000, eventId: 'e2' },
      ],
      { role: 'instructor', actor: 'gv1', via: 'token' },
    );
    h.sim.setNow(90_000); // checkpoint tương đối 30000
    const created = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/checkpoints`,
      headers: instructor,
      payload: { label: 'mốc 30s' },
    });
    const cpId = created.json<{ checkpoint: { id: string } }>().checkpoint.id;
    h.sim.setNow(200_000);
    const restored = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/checkpoints/${cpId}/restore`,
      headers: instructor,
      payload: {},
    });
    expect(restored.statusCode).toBe(201);
    const branchId = restored.json<{ session: { id: string } }>().session.id;
    const branchDetail = h.svc.sessionDetail(branchId, {
      role: 'instructor', actor: 'gv1', via: 'token',
    });
    expect(branchDetail.frozen).toBe(true);
    const unfreeze = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${branchId}/instructor`,
      headers: instructor,
      payload: { commandId: 'branch-unfreeze', kind: 'unfreeze' },
    });
    expect(unfreeze.statusCode).toBe(200);
    // Sim sau restore ở abs 90000; thao tác abs 95000 phải là
    // tương đối 35000 của nhánh, không phải 5000.
    const op = await h.svc.ingestOperatorAction({
      id: 43, actor: 'hv1', role: 'trainee', kind: 'tag.pulse',
      tag: 'AF01_HMI_MAN', value: true, simMs: 95_000,
      faceplate: { equipment: 'AF01', command: 'man' },
    });
    expect(op.sessionId).toBe(branchId);
    expect(op.inserted).toBe(2);
    const events = h.repo.listTrainingEvents(branchId);
    expect(events[events.length - 1]?.payload).toMatchObject({ kind: 'action', simMs: 35_000 });
    await h.fastify.close();
  });

  it('gate probe 2: verify debrief phát hiện tráo payload/html/hash từ phiên khác', async () => {
    const h = setup();
    const instructor = headers(h, 'instructor', 'gv1');
    const ids: string[] = [];
    for (const trainee of ['hv1', 'hv2']) {
      const sid = await createSession(h, trainee);
      await h.svc.finishSession(sid, { role: 'instructor', actor: 'gv1', via: 'token' });
      const gen = await h.fastify.inject({
        method: 'POST',
        url: `/api/v1/training/sessions/${sid}/debrief`,
        headers: instructor,
        payload: {},
      });
      expect(gen.statusCode).toBe(201);
      ids.push(sid);
    }
    const [first, second] = ids as [string, string];
    const other = h.repo.listTrainingDebriefs(second)[0] as unknown as Record<string, unknown>;
    const mine = h.repo.listTrainingDebriefs(first)[0] as unknown as { id: string };
    h.store.driver.exec('DROP TRIGGER trg_training_debriefs_no_update');
    h.store.driver
      .prepare(
        'UPDATE training_debriefs SET payload_json=?, payload_hash=?, html=?, html_hash=? WHERE id=?',
      )
      .run(
        JSON.stringify(other['payload']),
        String(other['payloadHash']),
        String(other['html']),
        String(other['htmlHash']),
        mine.id,
      );
    const verify = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${first}/debrief/verify`,
      headers: instructor,
      payload: {},
    });
    expect(
      verify.json<{ matches: boolean; payloadMatches: boolean }>(),
    ).toMatchObject({ matches: false, payloadMatches: false });
    await h.fastify.close();
  });

});
