// Test TrainingService + route quyền (P6.4.6 Q1–Q3=A): modelApproved
// cổng official, trainee chỉ phiên mình, witness xem không ghi,
// instructor quản trị không duyệt model/xóa, etag/symlink/traversal,
// finish idempotent + replay không nhân đôi, critical fail qua API.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { StoreRepo, openStore, type RunStore } from '@vcs/store';
import { AuthLite, generateRoleToken } from './auth.js';
import { registerTrainingRoutes } from './routes/v1/training.js';
import { TrainingService } from './training-service.js';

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
  - { at: 10s, inject: { equipment: FN01, fault: overload } }
  - { at: 600s, end: true }
scoring:
  - { id: r1, title: { vi: "Ack 30s", en: "Ack 30s" }, weight: 20, kind: response,
      trigger: { alarm: ALM_FN01_FAULT }, expect: "ackAlarm(ALM_FN01_FAULT)", within: 30s }
  - { id: r2, title: { vi: "Trình tự", en: "Sequence" }, weight: 40, kind: sequence,
      expect: ["setManual(AF01)", "stop(AF01)"], within: 120s }
  - { id: r3, title: { vi: "Không HH", en: "No HH" }, weight: 30, kind: avoid,
      forbid: { alarm: ALM_CR01_TEMP_HH } }
  - { id: r4, title: { vi: "An toàn dầu", en: "Oil safety" }, weight: 10, kind: avoid,
      critical: true, forbid: { action: "start(CR01)" },
      whileTag: { tag: PS01_LOW_OIL, equals: true } }
`;

const dirs: string[] = [];
const stores: RunStore[] = [];
afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

interface Harness {
  dir: string;
  repo: StoreRepo;
  svc: TrainingService;
  audit: string[];
  fastify: FastifyInstance;
  tokens: Record<'engineer' | 'witness' | 'instructor' | 'trainee', string>;
}

function setup(withFiles = true): Harness {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-training-svc-'));
  dirs.push(dir);
  if (withFiles) {
    mkdirSync(join(dir, 'training', 'scenarios'), { recursive: true });
    writeFileSync(join(dir, 'training', 'actions.yaml'), ACTIONS_YAML);
    writeFileSync(join(dir, 'training', 'scenarios', 'tr_fan_trip.yaml'), SCENARIO_YAML);
  }
  const store = openStore(dir);
  stores.push(store);
  const repo = new StoreRepo(store.driver);
  const audit: string[] = [];
  const svc = new TrainingService({
    dir,
    repo,
    audit: (e) => {
      audit.push(`${e.action}:${e.entity}:${e.role}`);
    },
  });
  const roles = ['engineer', 'witness', 'instructor', 'trainee'] as const;
  const generated = Object.fromEntries(roles.map((r) => [r, generateRoleToken(r)])) as Record<
    (typeof roles)[number],
    ReturnType<typeof generateRoleToken>
  >;
  const fastify = Fastify();
  registerTrainingRoutes(fastify, {
    training: svc,
    auth: new AuthLite({
      bindHost: '127.0.0.1',
      tokenHashes: Object.fromEntries(roles.map((r) => [r, generated[r].hash])),
    }),
  });
  return {
    dir,
    repo,
    svc,
    audit,
    fastify,
    tokens: Object.fromEntries(roles.map((r) => [r, generated[r].token])) as Harness['tokens'],
  };
}

function headers(h: Harness, role: keyof Harness['tokens'], actor: string) {
  return { authorization: `Bearer ${h.tokens[role]}`, 'x-vcs-actor': actor };
}

describe('TrainingService + routes', () => {
  it('snapshot: kịch bản nạp, chưa modelApproved → officialAllowed=false', async () => {
    const h = setup();
    const r = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/training',
      headers: headers(h, 'trainee', 'hv1'),
    });
    expect(r.statusCode).toBe(200);
    const body = r.json<{
      officialAllowed: boolean;
      scenarios: Array<{ scenario: { id: string } }>;
      diagnostics: unknown[];
    }>();
    expect(body.officialAllowed).toBe(false);
    expect(body.scenarios.map((s) => s.scenario.id)).toEqual(['tr_fan_trip']);
    expect(body.diagnostics).toEqual([]);
    await h.fastify.close();
  });

  it('official khi chưa duyệt → 409 TRN-E005; practice ghi rõ official=false; duyệt model chỉ engineer', async () => {
    const h = setup();
    const official = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/training/sessions',
      headers: headers(h, 'instructor', 'gv1'),
      payload: { scenarioId: 'tr_fan_trip', trainee: 'hv1', official: true },
    });
    expect(official.statusCode).toBe(409);
    expect(official.json<{ error: { code: string } }>().error.code).toBe('TRN-E005');

    const practice = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/training/sessions',
      headers: headers(h, 'instructor', 'gv1'),
      payload: { scenarioId: 'tr_fan_trip', trainee: 'hv1', official: false },
    });
    expect(practice.statusCode).toBe(201);
    expect(
      practice.json<{ session: { official: boolean; modelApproved: boolean } }>().session,
    ).toMatchObject({ official: false, modelApproved: false });

    // Instructor không duyệt model được (approveTrainingModel chỉ engineer).
    const modelYaml =
      'modelApproved: true\napprovedBy: "Kỹ sư quá trình"\napprovedAt: "2026-12-23"\n';
    const denied = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/training/model',
      headers: headers(h, 'instructor', 'gv1'),
      payload: { expectedEtag: null, content: modelYaml },
    });
    expect(denied.statusCode).toBe(403);
    expect(existsSync(join(h.dir, 'training', 'model.yaml'))).toBe(false);

    const approved = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/training/model',
      headers: headers(h, 'engineer', 'ks1'),
      payload: { expectedEtag: null, content: modelYaml },
    });
    expect(approved.statusCode).toBe(200);
    expect(h.audit).toContain('training.model.approved:training/model.yaml:engineer');

    const official2 = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/training/sessions',
      headers: headers(h, 'instructor', 'gv1'),
      payload: { scenarioId: 'tr_fan_trip', trainee: 'hv1', official: true },
    });
    expect(official2.statusCode).toBe(201);
    expect(
      official2.json<{ session: { official: boolean; modelApproved: boolean } }>().session,
    ).toMatchObject({ official: true, modelApproved: true });
    // Phiên practice cũ không lặng nâng cấp khi model được duyệt sau.
    const list = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/training/sessions',
      headers: headers(h, 'witness', 'w1'),
    });
    const items = list.json<{ items: Array<{ official: boolean }> }>().items;
    expect(items.filter((s) => s.official)).toHaveLength(1);
    expect(items.filter((s) => !s.official)).toHaveLength(1);
    await h.fastify.close();
  });

  it('luồng chấm: sự kiện thô qua action map, critical fail 90 điểm, finish idempotent, replay khớp không nhân đôi', async () => {
    const h = setup();
    const created = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/training/sessions',
      headers: headers(h, 'trainee', 'hv1'),
      payload: { scenarioId: 'tr_fan_trip', official: false },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json<{ session: { id: string; trainee: string } }>().session.id;
    expect(created.json<{ session: { trainee: string } }>().session.trainee).toBe('hv1');

    // P6.4.7 Q1=A nguồn tin cậy: trainee không ghi sự kiện trực
    // tiếp qua API (kể cả thô); instructor ghi hộ/replay qua action
    // map kèm actor trainee, thao tác thật vào qua ingest tự động.
    const systemEvents = [
      { kind: 'tag', tag: 'PS01_LOW_OIL', value: true, simMs: 0, eventId: 'e0' },
      { kind: 'alarm', id: 'ALM_FN01_FAULT', state: 'active', simMs: 10_000, eventId: 'e1' },
    ];
    const sysAppended = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/events`,
      headers: headers(h, 'instructor', 'gv1'),
      payload: { events: systemEvents },
    });
    expect(sysAppended.statusCode).toBe(200);
    const events = [
      { kind: 'ackAlarm', alarmId: 'ALM_FN01_FAULT', simMs: 30_000, eventId: 'e2', actor: 'hv1' },
      { kind: 'faceplate', equipment: 'AF01', command: 'man', simMs: 40_000, eventId: 'e3', actor: 'hv1' },
      { kind: 'tagWrite', tag: 'HMI_STOP_AF01', value: true, simMs: 90_000, eventId: 'e4', actor: 'hv1' },
      { kind: 'tagWrite', tag: 'HMI_START_CR01', value: true, simMs: 300_000, eventId: 'e5', actor: 'hv1' },
    ];
    const appended = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/events`,
      headers: headers(h, 'instructor', 'gv1'),
      payload: { events },
    });
    expect(appended.statusCode).toBe(200);
    expect(appended.json<{ inserted: number; duplicates: number }>()).toMatchObject({
      inserted: 4,
      duplicates: 0,
    });
    // Gửi lại cùng lô (replay/journal) → toàn trùng, không nhân đôi.
    const resent = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/events`,
      headers: headers(h, 'instructor', 'gv1'),
      payload: { events },
    });
    expect(resent.json<{ inserted: number; duplicates: number }>()).toMatchObject({
      inserted: 0,
      duplicates: 4,
    });
    expect(h.repo.listTrainingEvents(id)).toHaveLength(6);

    const finished = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/finish`,
      headers: headers(h, 'trainee', 'hv1'),
    });
    expect(finished.statusCode).toBe(200);
    const fin = finished.json<{
      alreadyFinished: boolean;
      result: { verdict: string; percent: number; criticalViolations: unknown[] };
      session: { resultHash: string };
    }>();
    expect(fin.result.verdict).toBe('fail');
    expect(fin.result.percent).toBe(90);
    // P6.4.7 Q1: trainee không nhận chi tiết critical; instructor
    // finish lại (idempotent) mới thấy criticalViolations đầy đủ.
    expect(fin.result.criticalViolations).toHaveLength(0);

    const finished2 = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/finish`,
      headers: headers(h, 'instructor', 'gv1'),
    });
    expect(finished2.json<{ alreadyFinished: boolean }>().alreadyFinished).toBe(true);
    expect(
      finished2.json<{ result: { criticalViolations: unknown[] } }>().result
        .criticalViolations,
    ).toHaveLength(1);
    expect(finished2.json<{ session: { resultHash: string } }>().session.resultHash).toBe(
      fin.session.resultHash,
    );

    const replay = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/replay`,
      headers: headers(h, 'witness', 'w1'),
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json<{ matches: boolean }>().matches).toBe(true);
    expect(h.repo.listTrainingSessions({ limit: 10, offset: 0 }).total).toBe(1);

    // Phiên đã đóng: ghi thêm sự kiện mới → 409 append-only.
    const late = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/events`,
      headers: headers(h, 'trainee', 'hv1'),
      payload: { events: [{ kind: 'tag', tag: 'X', value: true, simMs: 400_000 }] },
    });
    expect(late.statusCode).toBe(409);
    await h.fastify.close();
  });

  it('quyền: trainee phiên người khác 403 + list chỉ mình; witness ghi 403; trainee ghi kịch bản 403', async () => {
    const h = setup();
    const created = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/training/sessions',
      headers: headers(h, 'instructor', 'gv1'),
      payload: { scenarioId: 'tr_fan_trip', trainee: 'hv1', official: false },
    });
    const id = created.json<{ session: { id: string } }>().session.id;

    const otherView = await h.fastify.inject({
      method: 'GET',
      url: `/api/v1/training/sessions/${id}`,
      headers: headers(h, 'trainee', 'hv2'),
    });
    expect(otherView.statusCode).toBe(403);
    const otherEvents = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/events`,
      headers: headers(h, 'trainee', 'hv2'),
      payload: { events: [{ kind: 'tag', tag: 'X', value: true, simMs: 0 }] },
    });
    expect(otherEvents.statusCode).toBe(403);
    const listOther = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/training/sessions',
      headers: headers(h, 'trainee', 'hv2'),
    });
    expect(listOther.json<{ total: number }>().total).toBe(0);
    const listOwn = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/training/sessions',
      headers: headers(h, 'trainee', 'hv1'),
    });
    expect(listOwn.json<{ total: number }>().total).toBe(1);

    const witnessCreate = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/training/sessions',
      headers: headers(h, 'witness', 'w1'),
      payload: { scenarioId: 'tr_fan_trip', trainee: 'hv1', official: false },
    });
    expect(witnessCreate.statusCode).toBe(403);
    const witnessView = await h.fastify.inject({
      method: 'GET',
      url: `/api/v1/training/sessions/${id}`,
      headers: headers(h, 'witness', 'w1'),
    });
    expect(witnessView.statusCode).toBe(200);

    const traineePut = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/training/scenarios/tr_fan_trip',
      headers: headers(h, 'trainee', 'hv1'),
      payload: { expectedEtag: null, content: SCENARIO_YAML },
    });
    expect(traineePut.statusCode).toBe(403);

    // Xóa: instructor 403, engineer + lý do 200 + audit repo.
    const instrDelete = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/delete`,
      headers: headers(h, 'instructor', 'gv1'),
      payload: { reason: 'nhầm' },
    });
    expect(instrDelete.statusCode).toBe(403);
    const engDelete = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/delete`,
      headers: headers(h, 'engineer', 'ks1'),
      payload: { reason: 'phiên demo tạo nhầm' },
    });
    expect(engDelete.statusCode).toBe(200);
    expect(h.repo.getTrainingSession(id)).toBeUndefined();
    await h.fastify.close();
  });

  it('ghi kịch bản etag: lệch 409 không ghi đè, đúng ghi atomic; id traversal bị chặn', async () => {
    const h = setup();
    const snap = await h.svc.snapshot();
    const etag = snap.scenarios[0]?.etag as string;
    const changed = SCENARIO_YAML.replace('passScore: 70', 'passScore: 80');
    const stale = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/training/scenarios/tr_fan_trip',
      headers: headers(h, 'instructor', 'gv1'),
      payload: { expectedEtag: 'a'.repeat(64), content: changed },
    });
    expect(stale.statusCode).toBe(409);
    expect(
      readFileSync(join(h.dir, 'training', 'scenarios', 'tr_fan_trip.yaml'), 'utf8'),
    ).toContain('passScore: 70');
    const ok = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/training/scenarios/tr_fan_trip',
      headers: headers(h, 'instructor', 'gv1'),
      payload: { expectedEtag: etag, content: changed },
    });
    expect(ok.statusCode).toBe(200);
    expect(
      readFileSync(join(h.dir, 'training', 'scenarios', 'tr_fan_trip.yaml'), 'utf8'),
    ).toContain('passScore: 80');

    const traversal = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/training/scenarios/..%2F..%2Fevil',
      headers: headers(h, 'engineer', 'ks1'),
      payload: { expectedEtag: null, content: SCENARIO_YAML },
    });
    expect([400, 404]).toContain(traversal.statusCode);
    expect(existsSync(join(h.dir, 'evil.yaml'))).toBe(false);

    // YAML khóa lạ → 400 TRN-E001 không ghi.
    const bad = await h.fastify.inject({
      method: 'PUT',
      url: '/api/v1/training/scenarios/tr_fan_trip',
      headers: headers(h, 'engineer', 'ks1'),
      payload: {
        expectedEtag: ok.json<{ etag: string }>().etag,
        content: changed.replace('passScore', 'passScroe'),
      },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json<{ error: { code: string } }>().error.code).toBe('TRN-E001');
    await h.fastify.close();
  });

  it('symlink training/scenarios thoát gốc: snapshot báo TRN-E006, không nạp kịch bản ngoài', async () => {
    const h = setup(false);
    const outside = mkdtempSync(join(tmpdir(), 'vcs-training-outside-'));
    dirs.push(outside);
    writeFileSync(join(outside, 'tr_fan_trip.yaml'), SCENARIO_YAML);
    mkdirSync(join(h.dir, 'training'), { recursive: true });
    writeFileSync(join(h.dir, 'training', 'actions.yaml'), ACTIONS_YAML);
    symlinkSync(outside, join(h.dir, 'training', 'scenarios'), 'junction');
    const snap = await h.svc.snapshot();
    expect(snap.scenarios).toEqual([]);
    expect(snap.diagnostics.some((d) => d.code === 'TRN-E006')).toBe(true);
    await h.fastify.close();
  });

  it('sự kiện action chưa khai / tagWrite không khớp map → 400 TRN-E004, lô không ghi mục nào', async () => {
    const h = setup();
    const created = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/training/sessions',
      headers: headers(h, 'trainee', 'hv1'),
      payload: { scenarioId: 'tr_fan_trip', official: false },
    });
    const id = created.json<{ session: { id: string } }>().session.id;
    // Instructor/system gửi chuẩn hóa được; lô có mục lỗi -> không
    // ghi mục nào. Trainee gửi chuẩn hóa là 403 TRN-E007 (P6.4.7 Q1,
    // test riêng ở training-instructor.test.ts).
    const bad = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/events`,
      headers: headers(h, 'instructor', 'gv1'),
      payload: {
        events: [
          { kind: 'tag', tag: 'PS01_LOW_OIL', value: true, simMs: 0 },
          { kind: 'tagWrite', tag: 'TAG_LA', value: true, simMs: 1000 },
        ],
      },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json<{ error: { code: string } }>().error.code).toBe('TRN-E004');
    expect(h.repo.listTrainingEvents(id)).toEqual([]);
    const badAction = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/events`,
      headers: headers(h, 'instructor', 'gv1'),
      payload: { events: [{ kind: 'action', name: 'start(XX99)', simMs: 0 }] },
    });
    expect(badAction.statusCode).toBe(400);
    await h.fastify.close();
  });

  it('gate probe: symlink training/->.vcs và scenarios/->docs ghi bị chặn, không ghi thoát training/', async () => {
    const h1 = setup(false);
    symlinkSync(join(h1.dir, '.vcs'), join(h1.dir, 'training'), 'junction');
    const putModel = await h1.fastify.inject({
      method: 'PUT',
      url: '/api/v1/training/model',
      headers: headers(h1, 'engineer', 'ks1'),
      payload: {
        expectedEtag: null,
        content: 'modelApproved: true\napprovedBy: "KS"\napprovedAt: "2026-12-23"\n',
      },
    });
    expect(putModel.statusCode).toBe(400);
    expect(putModel.json<{ error: { code: string } }>().error.code).toBe('TRN-E006');
    expect(existsSync(join(h1.dir, '.vcs', 'model.yaml'))).toBe(false);
    await h1.fastify.close();

    const h2 = setup(false);
    mkdirSync(join(h2.dir, 'training'), { recursive: true });
    mkdirSync(join(h2.dir, 'docs'), { recursive: true });
    writeFileSync(join(h2.dir, 'training', 'actions.yaml'), ACTIONS_YAML);
    symlinkSync(join(h2.dir, 'docs'), join(h2.dir, 'training', 'scenarios'), 'junction');
    const putScen = await h2.fastify.inject({
      method: 'PUT',
      url: '/api/v1/training/scenarios/tr_fan_trip',
      headers: headers(h2, 'engineer', 'ks1'),
      payload: { expectedEtag: null, content: SCENARIO_YAML },
    });
    expect(putScen.statusCode).toBe(400);
    expect(existsSync(join(h2.dir, 'docs', 'tr_fan_trip.yaml'))).toBe(false);
    await h2.fastify.close();
  });

  it('gate probe: trainee ghi sự kiện trực tiếp 403; instructor ghi hộ giữ actor khai', async () => {
    const h = setup();
    const created = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/training/sessions',
      headers: headers(h, 'trainee', 'hv1'),
      payload: { scenarioId: 'tr_fan_trip', official: false },
    });
    const id = created.json<{ session: { id: string } }>().session.id;
    const spoof = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/events`,
      headers: headers(h, 'trainee', 'hv1'),
      payload: {
        // P6.4.7 Q1 + gate probe: khai báo thô qua API không phải
        // thao tác thật — trainee bị 403 TRN-E007, không ghi gì.
        events: [
          { kind: 'tagWrite', tag: 'HMI_STOP_AF01', value: true, simMs: 0, actor: 'gv1-gia-mao' },
        ],
      },
    });
    expect(spoof.statusCode).toBe(403);
    expect(spoof.json<{ error: { code: string } }>().error.code).toBe('TRN-E007');
    const byInstructor = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/events`,
      headers: headers(h, 'instructor', 'gv1'),
      payload: {
        events: [
          { kind: 'alarm', id: 'ALM_FN01_FAULT', state: 'active', simMs: 1000, actor: 'he-thong' },
        ],
      },
    });
    expect(byInstructor.statusCode).toBe(200);
    const payloads = h.repo.listTrainingEvents(id).map((e) => e.payload as { actor?: string });
    expect(payloads).toHaveLength(1);
    expect(payloads[0]?.actor).toBe('he-thong');
    await h.fastify.close();
  });

  it('gate probe: snapshot kịch bản hỏng trong DB lỗi TRN có mã, không crash/chấm lặng; abort phiên finished 409', async () => {
    const h = setup();
    h.repo.createTrainingSession({
      id: 'tr-bad-snapshot',
      scenarioId: 'tr_fan_trip',
      scenarioHash: 'x',
      scenario: { id: 'tr_fan_trip' },
      trainee: 'hv1',
      createdBy: 'gv1',
      createdRole: 'instructor',
      official: false,
      modelApproved: false,
    });
    const detail = await h.fastify.inject({
      method: 'GET',
      url: '/api/v1/training/sessions/tr-bad-snapshot',
      headers: headers(h, 'witness', 'w1'),
    });
    expect(detail.statusCode).toBe(500);
    expect(detail.json<{ error: { code: string } }>().error.code).toBe('TRN-E001');
    const finishBad = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/training/sessions/tr-bad-snapshot/finish',
      headers: headers(h, 'instructor', 'gv1'),
    });
    expect(finishBad.statusCode).toBe(500);
    expect(h.repo.getTrainingSession('tr-bad-snapshot')?.state).toBe('running');

    const created = await h.fastify.inject({
      method: 'POST',
      url: '/api/v1/training/sessions',
      headers: headers(h, 'trainee', 'hv1'),
      payload: { scenarioId: 'tr_fan_trip', official: false },
    });
    const id = created.json<{ session: { id: string } }>().session.id;
    const fin = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/finish`,
      headers: headers(h, 'trainee', 'hv1'),
    });
    expect(fin.statusCode).toBe(200);
    const abort = await h.fastify.inject({
      method: 'POST',
      url: `/api/v1/training/sessions/${id}/abort`,
      headers: headers(h, 'instructor', 'gv1'),
    });
    expect(abort.statusCode).toBe(409);
    expect(h.repo.getTrainingSession(id)?.state).toBe('finished');
    await h.fastify.close();
  });
});
