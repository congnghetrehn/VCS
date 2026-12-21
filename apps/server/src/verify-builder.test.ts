// Test API builder (M6 §9.3, P6.3.4 commit 4) trên bản sao crusher
// thật: danh sách/mở/lưu manual etag/trùng id/generated chỉ-đọc/copy
// giữ provenance/comment-loss xác nhận/xóa/vai/symlink/tham số hóa.
import { cp, mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { existsSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRoleToken } from './auth.js';
import { createServer, type RunningServer } from './server.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CRUSHER = join(ROOT, 'examples', 'crusher-sequence');
const servers: RunningServer[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
});

async function start() {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-verify-builder-'));
  await cp(CRUSHER, dir, { recursive: true });
  await rm(join(dir, 'run'), { recursive: true, force: true });
  await rm(join(dir, '.vcs'), { recursive: true, force: true });
  const witness = generateRoleToken('witness');
  const instructor = generateRoleToken('instructor');
  const trainee = generateRoleToken('trainee');
  const server = await createServer(dir, {
    config: { port: 0, host: '0.0.0.0' },
    silent: true,
    auth: {
      tokenHashes: {
        witness: witness.hash,
        instructor: instructor.hash,
        trainee: trainee.hash,
      },
    },
  });
  servers.push(server);
  const inject = (opts: {
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    url: string;
    headers?: Record<string, string>;
    payload?: Record<string, unknown>;
  }) => server.fastify.inject(opts);
  return { dir, server, inject, witness, instructor, trainee };
}

interface Summary {
  path: string;
  id: string;
  source: string;
  readOnly: boolean;
  generated?: Record<string, unknown>;
}

describe('REST /api/v1/verify/builder/* (crusher thật)', () => {
  it('danh sách gồm manual/generated, generated chỉ-đọc, vai trainee 403', async () => {
    const { inject, witness, trainee } = await start();
    const res = await inject({ method: 'GET', url: '/api/v1/verify/builder/tests' });
    expect(res.statusCode).toBe(200);
    const body = res.json<{ tests: Summary[] }>();
    const demo = body.tests.find((t) => t.id === 'DEMO-STARTUP-ORDER');
    expect(demo?.source).toBe('other');
    expect(demo?.readOnly).toBe(true);
    const generated = body.tests.filter((t) => t.source === 'generated');
    expect(generated.length).toBeGreaterThan(0);
    expect(generated.every((t) => t.readOnly)).toBe(true);
    const witnessRes = await inject({
      method: 'GET',
      url: '/api/v1/verify/builder/tests',
      headers: { authorization: `Bearer ${witness.token}` },
    });
    expect(witnessRes.statusCode).toBe(200);
    const traineeRes = await inject({
      method: 'GET',
      url: '/api/v1/verify/builder/tests',
      headers: { authorization: `Bearer ${trainee.token}` },
    });
    expect(traineeRes.statusCode).toBe(403);
  }, 60_000);

  it('tạo manual mới → lưu → nạp lại; etag lệch 409; trùng id chặn; witness không lưu', async () => {
    const { dir, inject, witness, instructor } = await start();
    const document = {
      file: 'tests/manual/builder-demo.test.yaml',
      form: 'suite',
      raw: {
        suite: 'builder-demo',
        tests: [
          {
            id: 'BUILDER-DEMO',
            title: 'Builder demo',
            steps: [
              { inject: { equipment: 'CR01', fault: 'overload' } },
              { expect: [{ within: 2000, assert: '$CR01.runFb == false' }] },
            ],
            teardown: [{ clearFault: 'all' }],
          },
        ],
      },
      testIndex: 0,
    };
    const save = await inject({
      method: 'PUT',
      url: '/api/v1/verify/builder/test',
      payload: { path: 'tests/manual/builder-demo.test.yaml', document, etag: null },
    });
    expect(save.statusCode).toBe(200);
    const saved = save.json<{ etag: string; id: string }>();
    expect(saved.id).toBe('BUILDER-DEMO');
    const onDisk = await readFile(join(dir, 'tests/manual/builder-demo.test.yaml'), 'utf8');
    expect(onDisk).toContain('BUILDER-DEMO');

    const open = await inject({
      method: 'GET',
      url: '/api/v1/verify/builder/test?path=tests%2Fmanual%2Fbuilder-demo.test.yaml&id=BUILDER-DEMO',
    });
    expect(open.statusCode).toBe(200);
    expect(open.json<{ etag: string }>().etag).toBe(saved.etag);

    const stale = await inject({
      method: 'PUT',
      url: '/api/v1/verify/builder/test',
      payload: { path: 'tests/manual/builder-demo.test.yaml', document, etag: null },
    });
    expect(stale.statusCode).toBe(409);

    const dupDoc = structuredClone(document);
    dupDoc.file = 'tests/manual/other.test.yaml';
    const dup = await inject({
      method: 'PUT',
      url: '/api/v1/verify/builder/test',
      payload: { path: 'tests/manual/other.test.yaml', document: dupDoc, etag: null },
    });
    expect(dup.statusCode).toBe(422);
    expect(dup.json<{ error: { code: string } }>().error.code).toBe('VF-E012');

    for (const token of [witness.token, instructor.token]) {
      const forbidden = await inject({
        method: 'PUT',
        url: '/api/v1/verify/builder/test',
        headers: { authorization: `Bearer ${token}` },
        payload: { path: 'tests/manual/x.test.yaml', document, etag: null },
      });
      expect(forbidden.statusCode).toBe(403);
    }

    const audit = await inject({ method: 'GET', url: '/api/v1/audit?limit=50' });
    expect(audit.statusCode).toBe(200);
    expect(JSON.stringify(audit.json())).toContain('verify.builder.saved');
  }, 60_000);

  it('generated ghi trực tiếp bị chặn; copy sang manual giữ provenance', async () => {
    const { dir, inject } = await start();
    const list = await inject({ method: 'GET', url: '/api/v1/verify/builder/tests' });
    const generated = list
      .json<{ tests: Summary[] }>()
      .tests.find((t) => t.source === 'generated' && t.generated !== undefined);
    expect(generated).toBeDefined();
    const open = await inject({
      method: 'GET',
      url: `/api/v1/verify/builder/test?path=${encodeURIComponent(generated?.path ?? '')}&id=${encodeURIComponent(generated?.id ?? '')}`,
    });
    expect(open.statusCode).toBe(200);
    const opened = open.json<{
      document: { file: string; form: string; raw: Record<string, unknown>; testIndex: number };
      etag: string;
      summary: Summary;
    }>();
    expect(opened.summary.readOnly).toBe(true);

    const direct = await inject({
      method: 'PUT',
      url: '/api/v1/verify/builder/test',
      payload: { path: generated?.path, document: opened.document, etag: opened.etag },
    });
    expect(direct.statusCode).toBe(403);

    // Copy: một test duy nhất trong file manual mới, id mới tránh trùng,
    // provenance generated giữ nguyên.
    const raw = opened.document.raw as { tests?: Record<string, unknown>[] };
    const sourceTest: Record<string, unknown> = structuredClone(
      (raw.tests ?? [])[opened.document.testIndex] ?? {},
    );
    sourceTest['id'] = `${String(sourceTest['id'])}-COPY`;
    const copyDoc = {
      file: 'tests/manual/copied.test.yaml',
      form: 'suite',
      raw: { suite: 'copied', tests: [sourceTest] },
      testIndex: 0,
    };
    const copy = await inject({
      method: 'PUT',
      url: '/api/v1/verify/builder/test',
      payload: { path: 'tests/manual/copied.test.yaml', document: copyDoc, etag: null },
    });
    expect(copy.statusCode).toBe(200);
    const onDisk = await readFile(join(dir, 'tests/manual/copied.test.yaml'), 'utf8');
    expect(onDisk).toContain('generated:');
    expect(onDisk).toContain('-COPY');
  }, 60_000);

  it('comment-loss cần xác nhận kèm diff; xóa manual; traversal/symlink chặn', async () => {
    const { dir, inject } = await start();
    await mkdir(join(dir, 'tests/manual'), { recursive: true });
    await writeFile(
      join(dir, 'tests/manual/commented.test.yaml'),
      '# ghi chú quan trọng\nsuite: commented\ntests:\n  - id: COMMENTED\n    steps:\n      - log: hi\n',
      'utf8',
    );
    const open = await inject({
      method: 'GET',
      url: '/api/v1/verify/builder/test?path=tests%2Fmanual%2Fcommented.test.yaml&id=COMMENTED',
    });
    const opened = open.json<{ document: unknown; etag: string }>();
    const save = await inject({
      method: 'PUT',
      url: '/api/v1/verify/builder/test',
      payload: {
        path: 'tests/manual/commented.test.yaml',
        document: opened.document,
        etag: opened.etag,
      },
    });
    expect(save.statusCode).toBe(409);
    expect(save.json<{ error: { code: string } }>().error.code).toBe('VF-W005');
    const confirmed = await inject({
      method: 'PUT',
      url: '/api/v1/verify/builder/test',
      payload: {
        path: 'tests/manual/commented.test.yaml',
        document: opened.document,
        etag: opened.etag,
        confirmCommentLoss: true,
      },
    });
    expect(confirmed.statusCode).toBe(200);
    const etag = confirmed.json<{ etag: string }>().etag;
    const del = await inject({
      method: 'DELETE',
      url: `/api/v1/verify/builder/test?path=tests%2Fmanual%2Fcommented.test.yaml&id=COMMENTED&etag=${etag}`,
    });
    expect(del.statusCode).toBe(200);
    expect(existsSync(join(dir, 'tests/manual/commented.test.yaml'))).toBe(false);

    const traversal = await inject({
      method: 'PUT',
      url: '/api/v1/verify/builder/test',
      payload: {
        path: 'tests/manual/../generated/evil.test.yaml',
        document: opened.document,
        etag: null,
      },
    });
    expect(traversal.statusCode).toBe(403);

    const outside = await mkdtemp(join(tmpdir(), 'vcs-builder-outside-'));
    symlinkSync(outside, join(dir, 'tests/manual/link'));
    const viaLink = await inject({
      method: 'PUT',
      url: '/api/v1/verify/builder/test',
      payload: {
        path: 'tests/manual/link/evil.test.yaml',
        document: opened.document,
        etag: null,
      },
    });
    expect(viaLink.statusCode).toBe(400);
    expect(existsSync(join(outside, 'evil.test.yaml'))).toBe(false);
  }, 60_000);

  it('validate YAML lỗi trả diagnostic không document; tham số hóa preview+apply', async () => {
    const { dir, inject } = await start();
    const bad = await inject({
      method: 'POST',
      url: '/api/v1/verify/builder/validate',
      payload: { yaml: 'suite: [unclosed\n', path: 'tests/manual/x.test.yaml' },
    });
    expect(bad.statusCode).toBe(200);
    const badBody = bad.json<{ diagnostics: { code: string }[]; document?: unknown }>();
    expect(badBody.diagnostics[0]?.code).toBe('TS-E006');
    expect(badBody.document).toBeUndefined();

    const body = {
      test: {
        id: 'CR01-TRIP-CUSTOM',
        title: 'CR01 trip',
        steps: [
          { inject: { equipment: 'CR01', fault: 'overload' } },
          { expect: [{ within: 2000, assert: '$CR01.runFb == false' }] },
        ],
        teardown: [{ clearFault: 'all' }],
      },
      sourceFile: 'tests/manual/cr01.test.yaml',
      id: 'project.motor.trip_custom',
      title: { vi: 'Trip tùy biến', en: 'Custom trip' },
      category: 'equipment/motor',
      severity: 'major',
      equipmentId: 'CR01',
      applicability: {
        models: ['motor_dol'],
        rolesRequired: ['runFb'],
        faultsRequired: ['overload'],
      },
      parameters: [
        {
          name: 'responseMs',
          type: 'duration',
          occurrences: ['steps[1].expect[0].within'],
          default: 2000,
          min: 100,
          max: 10000,
        },
      ],
      etag: null,
    };
    const preview = await inject({
      method: 'POST',
      url: '/api/v1/verify/builder/parameterize/preview',
      payload: body,
    });
    expect(preview.statusCode).toBe(200);
    const pbody = preview.json<{
      yaml: string;
      expansions: { equipmentId: string; testIds: string[]; signatureMatchesSource: boolean | null }[];
    }>();
    expect(pbody.yaml).toContain('${responseMs}');
    const cr01 = pbody.expansions.find((e) => e.equipmentId === 'CR01');
    expect(cr01?.testIds.length).toBeGreaterThan(0);
    expect(cr01?.signatureMatchesSource).toBe(true);
    // Thiết bị cùng model khác cũng expand được.
    expect(pbody.expansions.length).toBeGreaterThan(1);

    const apply = await inject({
      method: 'POST',
      url: '/api/v1/verify/builder/parameterize/apply',
      payload: body,
    });
    expect(apply.statusCode).toBe(200);
    expect(existsSync(join(dir, 'scenarios/project.motor.trip_custom.yaml'))).toBe(true);
    const again = await inject({
      method: 'POST',
      url: '/api/v1/verify/builder/parameterize/apply',
      payload: body,
    });
    expect(again.statusCode).toBe(409);

    const audit = await inject({ method: 'GET', url: '/api/v1/audit?limit=50' });
    expect(JSON.stringify(audit.json())).toContain('verify.builder.parameterized');
  }, 60_000);
});

describe('chạy draft cô lập (Q2: không bằng chứng)', () => {
  const draftDoc = {
    file: 'tests/manual/draft-demo.test.yaml',
    form: 'suite',
    raw: {
      suite: 'draft-demo',
      tests: [
        {
          id: 'DRAFT-DEMO',
          title: 'Draft demo',
          setup: [{ set: { ESTOP_OK: true, STOP_CR01: true } }],
          steps: [
            { inject: { equipment: 'CR01', fault: 'overload' } },
            { expect: [{ within: 2000, assert: '$CR01.runFb == false' }] },
          ],
          teardown: [{ clearFault: 'all' }],
        },
      ],
    },
    testIndex: 0,
  };

  async function pollJob(
    inject: Awaited<ReturnType<typeof start>>['inject'],
    jobId: string,
  ): Promise<{ state: string; result?: Record<string, unknown> }> {
    const deadline = Date.now() + 90_000;
    for (;;) {
      const res = await inject({ method: 'GET', url: `/api/v1/jobs/${jobId}/result` });
      const body = res.json<{
        job: { state: string };
        result?: Record<string, unknown>;
      }>();
      if (['done', 'error', 'cancelled'].includes(body.job.state)) {
        return {
          state: body.job.state,
          ...(body.result !== undefined ? { result: body.result } : {}),
        };
      }
      if (Date.now() > deadline) {
        throw new Error(`job draft ${jobId} không xong: ${body.job.state}`);
      }
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  it('draft PASS có dấu kỳ vọng, không test-runs, coverage/sim sống không đổi, vai', async () => {
    const { dir, inject, witness, instructor, trainee } = await start();
    const hashBefore = (await inject({ method: 'GET', url: '/api/v1/sim/hash' })).json<Record<string, unknown>>();
    const coverageBefore = (await inject({ method: 'GET', url: '/api/v1/verify/coverage' })).json<{
      evidence: { files: number; passTests: number };
    }>();

    for (const token of [witness.token, trainee.token]) {
      const forbidden = await inject({
        method: 'POST',
        url: '/api/v1/verify/builder/run-draft',
        headers: { authorization: `Bearer ${token}` },
        payload: { document: draftDoc, timeoutMs: 30000 },
      });
      expect(forbidden.statusCode).toBe(403);
    }

    const run = await inject({
      method: 'POST',
      url: '/api/v1/verify/builder/run-draft',
      headers: { authorization: `Bearer ${instructor.token}` },
      payload: { document: draftDoc, timeoutMs: 30000 },
    });
    expect(run.statusCode).toBe(200);
    const { jobId, draft, evidence } = run.json<{ jobId: string; draft: boolean; evidence: boolean }>();
    expect(draft).toBe(true);
    expect(evidence).toBe(false);
    const done = await pollJob(inject, jobId);
    expect(done.state).toBe('done');
    const result = done.result as unknown as {
      status: string;
      draft: boolean;
      evidence: boolean;
      expectations: { status: string; armedAtMs: number; deadlineMs?: number; resolvedAtMs?: number }[];
    };
    expect(result.draft).toBe(true);
    expect(result.evidence).toBe(false);
    expect(result.status).toBe('PASS');
    expect(result.expectations[0]?.status).toBe('pass');
    expect(result.expectations[0]?.deadlineMs).toBeDefined();
    expect(result.expectations[0]?.resolvedAtMs).toBeDefined();

    expect(existsSync(join(dir, '.vcs/test-runs'))).toBe(false);
    const coverageAfter = (await inject({ method: 'GET', url: '/api/v1/verify/coverage' })).json<{
      evidence: { files: number; passTests: number };
    }>();
    expect(coverageAfter.evidence).toEqual(coverageBefore.evidence);
    const hashAfter = (await inject({ method: 'GET', url: '/api/v1/sim/hash' })).json<Record<string, unknown>>();
    expect(hashAfter).toEqual(hashBefore);
  }, 120_000);

  it('draft lỗi loader bị chặn 422 trong job; timeout wall-clock lộ rõ', async () => {
    const { inject } = await start();
    const badDoc = structuredClone(draftDoc);
    (badDoc.raw.tests[0] as Record<string, unknown>)['steps'] = [
      { inject: { equipment: 'CR01' } },
    ];
    const bad = await inject({
      method: 'POST',
      url: '/api/v1/verify/builder/run-draft',
      payload: { document: badDoc, timeoutMs: 30000 },
    });
    expect(bad.statusCode).toBe(200);
    const badJob = await pollJob(inject, bad.json<{ jobId: string }>().jobId);
    expect(badJob.state).toBe('error');

    const slowDoc = structuredClone(draftDoc);
    (slowDoc.raw.tests[0] as Record<string, unknown>)['steps'] = [
      { wait: { until: '$CR01.runFb == true', timeout: 600000 } },
    ];
    const slow = await inject({
      method: 'POST',
      url: '/api/v1/verify/builder/run-draft',
      payload: { document: slowDoc, timeoutMs: 1000 },
    });
    const slowJob = await pollJob(inject, slow.json<{ jobId: string }>().jobId);
    expect(slowJob.state).toBe('done');
    const result = slowJob.result as unknown as { status: string; error?: { code: string } };
    expect(['TIMEOUT', 'ERROR', 'FAIL']).toContain(result.status);
  }, 120_000);
});
