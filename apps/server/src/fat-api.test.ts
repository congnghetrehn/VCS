// Test API FAT (M6 §9.8/§9.10, P6.3.7 Q1–Q3) trên bản sao crusher:
// ma trận vai, procedure→gate→baseline→phiên ready/running→kết quả
// manual/measure/auto→punch witness→export/dashboard.
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRoleToken } from './auth.js';
import { createServer, type RunningServer } from './server.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CRUSHER = join(ROOT, 'examples', 'crusher-sequence');
const servers: RunningServer[] = [];
const dirs: string[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

const SMOKE_PASS = `suite: smoke-manual
tests:
  - id: SMOKE-1
    title: "Smoke AF01 không tự chạy"
    tags: [smoke]
    requirement: []
    isolation: baseline
    setup:
      - set: { ESTOP_OK: true }
    steps:
      - expect:
        - never: $AF01.runFb == true
          for: 500
          message: "AF01 không tự khởi động"
`;

async function start() {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-fat-api-'));
  dirs.push(dir);
  await cp(CRUSHER, dir, { recursive: true });
  await rm(join(dir, 'run'), { recursive: true, force: true });
  await rm(join(dir, '.vcs'), { recursive: true, force: true });
  await mkdir(join(dir, 'tests', 'manual'), { recursive: true });
  await mkdir(join(dir, 'verify'), { recursive: true });
  await writeFile(join(dir, 'tests', 'manual', 'smoke.test.yaml'), SMOKE_PASS, 'utf8');
  await writeFile(
    join(dir, 'tests', 'requirements.yaml'),
    'requirements:\n  - id: FAT-1.1\n    title: Phần cứng\n',
    'utf8',
  );
  await writeFile(
    join(dir, 'verify', 'sets.yaml'),
    'schemaVersion: 1\nsets:\n  - id: smoke\n    tagsAny: [smoke]\n',
    'utf8',
  );
  await writeFile(
    join(dir, 'verify', 'verify.yaml'),
    'schemaVersion: 1\ncoverage:\n  thresholds: {}\n  gate:\n    mode: block\n    requiredSets: [smoke]\n',
    'utf8',
  );
  const witness = generateRoleToken('witness');
  const instructor = generateRoleToken('instructor');
  const trainee = generateRoleToken('trainee');
  const server = await createServer(dir, {
    config: { port: 0, host: '0.0.0.0' },
    silent: true,
    auth: {
      tokenHashes: { witness: witness.hash, instructor: instructor.hash, trainee: trainee.hash },
    },
  });
  servers.push(server);
  const inject = (opts: {
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    url: string;
    headers?: Record<string, string>;
    payload?: Record<string, unknown>;
  }) => server.fastify.inject(opts);
  return { dir, inject, witness, instructor, trainee };
}

type Inject = Awaited<ReturnType<typeof start>>['inject'];

async function pollJob(inject: Inject, jobId: string): Promise<Record<string, unknown>> {
  const deadline = Date.now() + 90_000;
  for (;;) {
    const res = await inject({ method: 'GET', url: `/api/v1/jobs/${jobId}/result` });
    const body = res.json<{ job: { state: string }; result?: Record<string, unknown> }>();
    if (['done', 'error', 'cancelled'].includes(body.job.state)) {
      expect(body.job.state).toBe('done');
      return body.result ?? {};
    }
    if (Date.now() > deadline) throw new Error(`job ${jobId} không xong: ${body.job.state}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

const PROCEDURE = {
  kind: 'fat',
  id: 'FAT-API',
  version: 1,
  title: 'FAT API (fixture tổng hợp)',
  sections: [
    {
      id: '1',
      title: 'Phần cứng',
      steps: [
        { id: '1.1', kind: 'manual', title: 'Kiểm tra CPU', requirement: ['FAT-1.1'] },
        { id: '1.2', kind: 'measure', title: 'Điện áp', quantity: 'voltage', unit: 'V', min: 22.8, max: 25.2 },
        { id: '1.3', kind: 'auto', title: 'Smoke', test: 'SMOKE-1' },
      ],
    },
  ],
};

describe('REST /api/v1/fat/* (crusher thật)', () => {
  it('ma trận vai Q3 + luồng procedure→baseline→phiên→kết quả→punch→export', async () => {
    const { inject, witness, instructor, trainee } = await start();
    const asWitness = { authorization: `Bearer ${witness.token}` };
    const asInstructor = { authorization: `Bearer ${instructor.token}` };
    const asTrainee = { authorization: `Bearer ${trainee.token}` };

    // Trainee 403 mọi FAT; witness/instructor xem được.
    expect((await inject({ method: 'GET', url: '/api/v1/fat/procedures', headers: asTrainee })).statusCode).toBe(403);
    expect((await inject({ method: 'GET', url: '/api/v1/fat/punch', headers: asTrainee })).statusCode).toBe(403);
    expect((await inject({ method: 'GET', url: '/api/v1/fat/procedures', headers: asWitness })).statusCode).toBe(200);
    expect((await inject({ method: 'GET', url: '/api/v1/fat/sessions', headers: asInstructor })).statusCode).toBe(200);
    // Witness/instructor không sửa procedure/session.
    expect((await inject({
      method: 'POST', url: '/api/v1/fat/procedures', headers: asWitness,
      payload: { procedure: PROCEDURE },
    })).statusCode).toBe(403);
    expect((await inject({
      method: 'POST', url: '/api/v1/fat/sessions', headers: asInstructor,
      payload: { procedureId: 'FAT-API' },
    })).statusCode).toBe(403);

    const created = await inject({
      method: 'POST', url: '/api/v1/fat/procedures', payload: { procedure: PROCEDURE },
    });
    expect(created.statusCode).toBe(201);

    const sessionRes = await inject({
      method: 'POST', url: '/api/v1/fat/sessions', payload: { procedureId: 'FAT-API' },
    });
    expect(sessionRes.statusCode).toBe(201);
    const session = sessionRes.json<{ id: string; state: string }>();
    expect(session.state).toBe('draft');

    // Ready trước baseline → FAT-E010.
    const early = await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/ready`, payload: {},
    });
    expect(early.statusCode).toBe(422);
    expect(early.json<{ error: { code: string } }>().error.code).toBe('FAT-E010');

    // Gate xanh → baseline khóa → ready → running.
    const gate = await inject({ method: 'POST', url: '/api/v1/verify/gate/run', payload: {} });
    expect(gate.statusCode).toBe(202);
    await pollJob(inject, gate.json<{ jobId: string }>().jobId);
    const baseline = await inject({
      method: 'POST', url: '/api/v1/baselines', payload: { label: 'B-FAT-API' },
    });
    expect(baseline.statusCode).toBe(201);
    const baselineId = baseline.json<{ id: string }>().id;
    expect((await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/ready`,
      payload: { baselineId },
    })).statusCode).toBe(200);
    expect((await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/running`, payload: {},
    })).statusCode).toBe(200);

    // Witness không ghi kết quả; engineer ghi manual + measure.
    expect((await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/results`,
      headers: asWitness, payload: { stepId: '1.1', status: 'pass' },
    })).statusCode).toBe(403);
    expect((await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/results`,
      payload: { stepId: '1.1', status: 'pass', witness: { name: 'Witness A' } },
    })).statusCode).toBe(201);
    const measure = await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/results`,
      payload: { stepId: '1.2', value: 24.1, unit: 'V' },
    });
    expect(measure.json<{ status: string }>().status).toBe('pass');

    // Auto từ gate run thuộc baseline? Gate run chạy trước baseline nên
    // không gắn baseline_id → FAT-E012 đúng luật; chạy lại set smoke sau
    // baseline để có run gắn baseline.
    const runs = await inject({ method: 'GET', url: '/api/v1/verify/runs?limit=5' });
    const gateRunId = runs.json<{ items: Array<{ id: string }> }>().items[0]?.id as string;
    const autoEarly = await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/results`,
      payload: { stepId: '1.3', runId: gateRunId },
    });
    expect(autoEarly.statusCode).toBe(422);
    expect(autoEarly.json<{ error: { code: string } }>().error.code).toBe('FAT-E012');

    const runRes = await inject({
      method: 'POST', url: '/api/v1/verify/runs', payload: { setIds: ['smoke'] },
    });
    expect(runRes.statusCode).toBe(202);
    const runBody = runRes.json<{ jobId: string; runId: string }>();
    await pollJob(inject, runBody.jobId);
    const runId = runBody.runId;
    const auto = await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/results`,
      payload: { stepId: '1.3', runId },
    });
    expect(auto.statusCode).toBe(201);
    expect(auto.json<{ status: string }>().status).toBe('pass');

    // Witness tạo punch + bình luận; instructor không tạo punch.
    const punch = await inject({
      method: 'POST', url: '/api/v1/fat/punch', headers: asWitness,
      payload: { title: 'Nhãn tủ mờ', severity: 'C', source: { sessionId: session.id, stepId: '1.1' } },
    });
    expect(punch.statusCode).toBe(201);
    const punchId = punch.json<{ id: string }>().id;
    expect((await inject({
      method: 'POST', url: `/api/v1/fat/punch/${punchId}/comment`,
      headers: asWitness, payload: { comment: 'đã chụp ảnh' },
    })).statusCode).toBe(200);
    expect((await inject({
      method: 'POST', url: '/api/v1/fat/punch', headers: asInstructor,
      payload: { title: 'x', severity: 'C' },
    })).statusCode).toBe(403);
    // Witness không transition punch (engineer quản).
    expect((await inject({
      method: 'POST', url: `/api/v1/fat/punch/${punchId}/transition`,
      headers: asWitness, payload: { to: 'in-progress' },
    })).statusCode).toBe(403);

    const detail = await inject({ method: 'GET', url: `/api/v1/fat/sessions/${session.id}` });
    expect(detail.json<{ gate: { canComplete: boolean } }>().gate.canComplete).toBe(true);
    const exported = await inject({
      method: 'GET', url: `/api/v1/fat/sessions/${session.id}/export`,
    });
    expect(exported.json<{ format: string }>().format).toBe('vcs-fat-session-export');
    const dashboard = await inject({ method: 'GET', url: '/api/v1/fat/dashboard' });
    expect(dashboard.json<{ procedures: number; sessions: number }>())
      .toMatchObject({ procedures: 1, sessions: 1 });
  });
});

describe('gate đối kháng P6.3.7 API', () => {
  it('PUT id URL khác procedure id 400; evidence phiên không tồn tại 404', async () => {
    const { inject } = await start();
    const put = await inject({
      method: 'PUT', url: '/api/v1/fat/procedures/FAT-KHAC',
      payload: { procedure: PROCEDURE, etag: null },
    });
    expect(put.statusCode).toBe(400);
    expect((await inject({ method: 'GET', url: '/api/v1/fat/procedures/FAT-API' })).statusCode).toBe(404);
    const ev = await inject({
      method: 'POST', url: '/api/v1/fat/sessions/khong-co/evidence',
      payload: {
        name: 'a.txt', mime: 'text/plain',
        contentBase64: Buffer.from('x').toString('base64'),
      },
    });
    expect(ev.statusCode).toBe(404);
  });
});

describe('REST F2/F3 execute/witness/sign/delta (P6.3.8)', () => {
  it('execute auto 202→kết quả, witness xác nhận, gate/complete/ký hai vai, delta/retest', async () => {
    const { inject, witness, trainee } = await start();
    const asWitness = { authorization: `Bearer ${witness.token}` };
    const asTrainee = { authorization: `Bearer ${trainee.token}` };
    const procedure = {
      kind: 'fat', id: 'FAT-API-38', version: 1, title: 'FAT API P6.3.8',
      sections: [{
        id: '1', title: 'Phần cứng',
        steps: [
          { id: '1.1', kind: 'manual', title: 'Kiểm tra CPU', witnessRequired: true },
          { id: '1.3', kind: 'auto', title: 'Smoke', test: 'SMOKE-1' },
        ],
      }],
    };
    expect((await inject({
      method: 'POST', url: '/api/v1/fat/procedures', payload: { procedure },
    })).statusCode).toBe(201);
    const session = (await inject({
      method: 'POST', url: '/api/v1/fat/sessions', payload: { procedureId: 'FAT-API-38' },
    })).json<{ id: string }>();
    const gate = await inject({ method: 'POST', url: '/api/v1/verify/gate/run', payload: {} });
    await pollJob(inject, gate.json<{ jobId: string }>().jobId);
    const baselineId = (await inject({
      method: 'POST', url: '/api/v1/baselines', payload: { label: 'B-FAT-38' },
    })).json<{ id: string }>().id;
    await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/ready`, payload: { baselineId },
    });
    await inject({ method: 'POST', url: `/api/v1/fat/sessions/${session.id}/running`, payload: {} });

    // Witness/trainee không chạy bước auto; engineer chạy 202 → job done.
    expect((await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/steps/1.3/execute`,
      headers: asWitness, payload: {},
    })).statusCode).toBe(403);
    expect((await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/steps/1.3/execute`,
      headers: asTrainee, payload: {},
    })).statusCode).toBe(403);
    const exec = await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/steps/1.3/execute`, payload: {},
    });
    expect(exec.statusCode).toBe(202);
    const execBody = exec.json<{ jobId: string; runId: string; testId: string }>();
    expect(execBody.testId).toBe('SMOKE-1');
    await pollJob(inject, execBody.jobId);
    const afterExec = (await inject({
      method: 'GET', url: `/api/v1/fat/sessions/${session.id}`,
    })).json<{ results: Array<{ stepId: string; status: string; runId?: string; current: boolean }> }>();
    expect(afterExec.results.find((r) => r.current && r.stepId === '1.3')).toMatchObject({
      status: 'pass', runId: execBody.runId,
    });

    // Capture trace từ run bước auto.
    const capture = await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/steps/1.3/capture`,
      headers: asWitness, payload: { kind: 'trace' },
    });
    expect(capture.statusCode).toBe(201);
    expect(capture.json<{ kind: string; runId: string }>()).toMatchObject({
      kind: 'trace', runId: execBody.runId,
    });

    await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/results`,
      payload: { stepId: '1.1', status: 'pass' },
    });
    // Engineer không xác nhận thay (403 FAT-E022); witness tự xác nhận.
    const engConfirm = await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/witness`,
      payload: { stepId: '1.1' },
    });
    expect(engConfirm.statusCode).toBe(403);
    expect(engConfirm.json<{ error: { code: string } }>().error.code).toBe('FAT-E022');
    expect((await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/witness`,
      headers: asWitness, payload: { stepId: '1.1', comment: 'đã chứng kiến' },
    })).statusCode).toBe(201);

    const gateComplete = await inject({
      method: 'GET', url: `/api/v1/fat/sessions/${session.id}/gate?target=complete`,
    });
    expect(gateComplete.json<{ ok: boolean }>().ok).toBe(true);
    expect((await inject({
      method: 'GET', url: `/api/v1/fat/sessions/${session.id}/gate?target=bogus`,
    })).statusCode).toBe(400);
    expect((await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/complete`, payload: {},
    })).statusCode).toBe(200);
    const gateSign = await inject({
      method: 'GET', url: `/api/v1/fat/sessions/${session.id}/gate?target=sign`,
      headers: asWitness,
    });
    expect(gateSign.json<{ ok: boolean; contentHash: string }>().ok).toBe(true);
    expect(gateSign.json<{ contentHash: string }>().contentHash).toMatch(/^[0-9a-f]{64}$/);

    const signEng = await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/sign`,
      payload: { name: 'Tiến' },
    });
    expect(signEng.statusCode).toBe(201);
    expect(signEng.json<{ signed: boolean }>().signed).toBe(false);
    const signWit = await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/sign`,
      headers: asWitness, payload: { name: 'Lan' },
    });
    expect(signWit.json<{ signed: boolean; sessionState: string }>()).toMatchObject({
      signed: true, sessionState: 'signed',
    });
    const signatures = await inject({
      method: 'GET', url: `/api/v1/fat/sessions/${session.id}/signatures`,
      headers: asWitness,
    });
    expect(signatures.json<{ items: unknown[] }>().items).toHaveLength(2);

    // Delta impact + punch retest qua delta.
    const punch = await inject({
      method: 'POST', url: '/api/v1/fat/punch',
      payload: { title: 'Nhãn mờ', severity: 'B', source: { sessionId: session.id, stepId: '1.1' } },
    });
    const punchId = punch.json<{ id: string }>().id;
    const delta = await inject({
      method: 'POST', url: `/api/v1/fat/sessions/${session.id}/delta`,
      payload: { impactStepIds: ['1.1'] },
    });
    expect(delta.statusCode).toBe(201);
    const deltaBody = delta.json<{ session: { id: string; state: string }; selectedStepIds: string[] }>();
    expect(deltaBody.selectedStepIds).toEqual(['1.1']);
    expect(deltaBody.session.state).toBe('ready');
    const retest = await inject({
      method: 'POST', url: `/api/v1/fat/punch/${punchId}/retest`, payload: {},
    });
    expect(retest.statusCode).toBe(200);
    expect(retest.json<{ sessionId: string; verified: boolean }>()).toMatchObject({
      sessionId: deltaBody.session.id, verified: false,
    });
  }, 180_000);
});
