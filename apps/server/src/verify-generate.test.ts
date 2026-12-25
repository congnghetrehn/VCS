// Test API sinh test + coverage (M6 §9.2/§9.5, P6.3.3 commit 4) trên
// bản sao crusher thật: options/preview/apply token+tick/manifest,
// config etag, coverage hai lớp + export, vai, symlink chặn.
import { cp, mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { existsSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRoleToken } from './auth.js';
import { createServer, type RunningServer } from './server.js';
import { VerifyService } from './verify-service.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CRUSHER = join(ROOT, 'examples', 'crusher-sequence');
const servers: RunningServer[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
});

async function copyCrusher(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-verify-gen-'));
  await cp(CRUSHER, dir, { recursive: true });
  await rm(join(dir, 'run'), { recursive: true, force: true });
  await rm(join(dir, '.vcs'), { recursive: true, force: true });
  return dir;
}

async function start() {
  const dir = await copyCrusher();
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

const MOTOR_OPTIONS = {
  sources: { templates: true, sequences: false, ce: true },
  templateIds: [
    'core.motor.start_stop',
    'core.motor.start_inhibit',
    'core.motor.trip_overload',
    'core.motor.no_feedback',
    'core.motor.local_mode',
    'core.motor.abort_starting',
    'core.motor.contactor_stuck',
  ],
};

describe('REST /api/v1/verify/generate|coverage|config (crusher thật)', () => {
  it('options hiện nguồn chưa khả dụng + drift adoptable legacy', async () => {
    const { inject, witness, trainee } = await start();
    const res = await inject({ method: 'GET', url: '/api/v1/verify/generate/options' });
    expect(res.statusCode).toBe(200);
    const body = res.json<{
      sources: { id: string; available: boolean; phase?: string }[];
      manifest: { exists: boolean; drift: { path: string; status: string }[] };
      ce: { available: boolean; cells: number };
    }>();
    expect(body.sources.find((s) => s.id === 'alarm')).toMatchObject({
      available: false,
      phase: 'sau M6 (chưa xếp phase)',
    });
    expect(body.sources.find((s) => s.id === 'pid')?.phase).toBe('P6.5.5');
    expect(body.ce.available).toBe(true);
    expect(body.manifest.exists).toBe(false);
    expect(
      body.manifest.drift.find((d) => d.path === 'tests/generated/ce.test.yaml')?.status,
    ).toBe('adoptable');
    const witnessRes = await inject({
      method: 'GET',
      url: '/api/v1/verify/generate/options',
      headers: { authorization: `Bearer ${witness.token}` },
    });
    expect(witnessRes.statusCode).toBe(200);
    const traineeRes = await inject({
      method: 'GET',
      url: '/api/v1/verify/generate/options',
      headers: { authorization: `Bearer ${trainee.token}` },
    });
    expect(traineeRes.statusCode).toBe(403);
  }, 60_000);

  it('preview → apply tick xóa superseded, manifest ghi, check sạch, audit', async () => {
    const { dir, inject, witness } = await start();
    const preview = await inject({
      method: 'POST',
      url: '/api/v1/verify/generate/preview',
      payload: MOTOR_OPTIONS,
    });
    expect(preview.statusCode).toBe(200);
    const pbody = preview.json<{
      token: string;
      files: { path: string; status: string }[];
      coverageDelta: { kind: string; beforeProjected: number; afterProjected: number }[];
      diagnostics: { severity: string }[];
    }>();
    expect(pbody.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(
      pbody.files.find((f) => f.path === 'tests/generated/ce.test.yaml')?.status,
    ).toBe('adoptable');
    expect(pbody.files.filter((f) => f.status === 'superseded')).toHaveLength(7);
    expect(
      pbody.files.filter((f) => f.path.includes('/scenario/') && f.status === 'new'),
    ).toHaveLength(7);

    // Witness preview được, apply 403.
    const witnessApply = await inject({
      method: 'POST',
      url: '/api/v1/verify/generate/apply',
      headers: { authorization: `Bearer ${witness.token}` },
      payload: { options: MOTOR_OPTIONS, token: pbody.token },
    });
    expect(witnessApply.statusCode).toBe(403);

    // Token sai → 409.
    const badToken = await inject({
      method: 'POST',
      url: '/api/v1/verify/generate/apply',
      payload: { options: MOTOR_OPTIONS, token: 'sai' },
    });
    expect(badToken.statusCode).toBe(409);

    const superseded = pbody.files
      .filter((f) => f.status === 'superseded')
      .map((f) => f.path);
    const apply = await inject({
      method: 'POST',
      url: '/api/v1/verify/generate/apply',
      payload: { options: MOTOR_OPTIONS, token: pbody.token, delete: superseded },
    });
    expect(apply.statusCode).toBe(200);
    const abody = apply.json<{ written: string[]; deleted: string[]; manifestEtag: string }>();
    expect(abody.written).toHaveLength(7);
    expect(abody.deleted).toHaveLength(7);
    expect(existsSync(join(dir, 'tests/generated/scenario/CR01.test.yaml'))).toBe(true);
    expect(existsSync(join(dir, 'tests/generated/motor/CR01.test.yaml'))).toBe(false);
    const manifest = await readFile(
      join(dir, 'tests/generated/manifest.yaml'),
      'utf8',
    );
    expect(manifest).toContain('tests/generated/ce.test.yaml');
    expect(manifest).toContain('tests/generated/scenario/CR01.test.yaml');

    // --check qua service: mọi file unchanged.
    const check = new VerifyService(dir).check();
    expect(check.drift.every((d) => d.status === 'unchanged')).toBe(true);

    const audit = await inject({ method: 'GET', url: '/api/v1/audit?limit=20' });
    expect(audit.body).toContain('verify.generate.applied');
  }, 60_000);

  it('không tick xóa: legacy motor giữ nguyên + cảnh báo trùng id', async () => {
    const { dir, inject } = await start();
    const preview = await inject({
      method: 'POST',
      url: '/api/v1/verify/generate/preview',
      payload: MOTOR_OPTIONS,
    });
    const token = preview.json<{ token: string }>().token;
    const apply = await inject({
      method: 'POST',
      url: '/api/v1/verify/generate/apply',
      payload: { options: MOTOR_OPTIONS, token },
    });
    expect(apply.statusCode).toBe(200);
    const body = apply.json<{
      deleted: string[];
      skipped: string[];
      diagnostics: { code: string; message: string }[];
    }>();
    expect(body.deleted).toEqual([]);
    expect(body.skipped).toHaveLength(7);
    expect(body.diagnostics.some((d) => d.code === 'VF-W004')).toBe(true);
    expect(existsSync(join(dir, 'tests/generated/motor/CR01.test.yaml'))).toBe(true);
  }, 60_000);

  it('hand-edit không tick ghi đè thì giữ; tick thì thay', async () => {
    const { dir, inject } = await start();
    const options = {
      sources: { templates: true, sequences: false, ce: false },
      templateIds: ['core.motor.start_stop'],
      equipmentIds: ['CR01'],
      deletePaths: ['tests/generated/motor/CR01.test.yaml'],
    };
    const p1 = await inject({
      method: 'POST',
      url: '/api/v1/verify/generate/preview',
      payload: options,
    });
    await inject({
      method: 'POST',
      url: '/api/v1/verify/generate/apply',
      payload: {
        options,
        token: p1.json<{ token: string }>().token,
        delete: ['tests/generated/motor/CR01.test.yaml'],
      },
    });
    const file = join(dir, 'tests/generated/scenario/CR01.test.yaml');
    const original = await readFile(file, 'utf8');
    await writeFile(file, `${original}# sửa tay\n`, 'utf8');

    const p2 = await inject({
      method: 'POST',
      url: '/api/v1/verify/generate/preview',
      payload: options,
    });
    const p2body = p2.json<{ token: string; files: { path: string; status: string }[] }>();
    expect(
      p2body.files.find((f) => f.path.endsWith('scenario/CR01.test.yaml'))?.status,
    ).toBe('hand-edit');
    const a2 = await inject({
      method: 'POST',
      url: '/api/v1/verify/generate/apply',
      payload: { options, token: p2body.token },
    });
    expect(a2.json<{ skipped: string[] }>().skipped).toContain(
      'tests/generated/scenario/CR01.test.yaml',
    );
    expect(await readFile(file, 'utf8')).toContain('# sửa tay');

    const p3 = await inject({
      method: 'POST',
      url: '/api/v1/verify/generate/preview',
      payload: options,
    });
    const a3 = await inject({
      method: 'POST',
      url: '/api/v1/verify/generate/apply',
      payload: {
        options,
        token: p3.json<{ token: string }>().token,
        overwrite: ['tests/generated/scenario/CR01.test.yaml'],
      },
    });
    expect(a3.statusCode).toBe(200);
    expect(await readFile(file, 'utf8')).toBe(original);
  }, 60_000);

  it('config GET/PUT etag + coverage hai lớp + export csv/xlsx + ngưỡng warning', async () => {
    const { dir, inject, trainee } = await start();
    const get = await inject({ method: 'GET', url: '/api/v1/verify/config' });
    expect(get.statusCode).toBe(200);
    const gbody = get.json<{ etag: string | null; exists: boolean }>();
    expect(gbody.exists).toBe(false);

    const put = await inject({
      method: 'PUT',
      url: '/api/v1/verify/config',
      payload: {
        config: {
          schemaVersion: 1,
          generation: { dedupe: 'skipExact', sets: ['fat'] },
          coverage: { thresholds: { ce: 90 }, gate: { mode: 'warn', requiredSets: ['fat'] } },
        },
        etag: null,
      },
    });
    expect(put.statusCode).toBe(200);
    const etag = put.json<{ etag: string }>().etag;
    const stalePut = await inject({
      method: 'PUT',
      url: '/api/v1/verify/config',
      payload: { config: { schemaVersion: 1 }, etag: null },
    });
    expect(stalePut.statusCode).toBe(409);
    expect(etag).toBeTruthy();
    expect(existsSync(join(dir, 'verify/verify.yaml'))).toBe(true);

    const coverage = await inject({ method: 'GET', url: '/api/v1/verify/coverage' });
    expect(coverage.statusCode).toBe(200);
    const cbody = coverage.json<{
      kinds: { kind: string; total: number; projected: number; proven: number; noData: boolean; belowThreshold: boolean }[];
      diagnostics: { code: string }[];
    }>();
    expect(cbody.kinds).toHaveLength(7);
    const ce = cbody.kinds.find((k) => k.kind === 'ce');
    expect(ce?.total).toBeGreaterThan(0);
    expect(ce?.projected).toBe(ce?.total);
    expect(ce?.proven).toBe(0);
    expect(ce?.belowThreshold).toBe(true);
    expect(cbody.diagnostics.some((d) => d.code === 'VF-W003')).toBe(true);
    expect(cbody.kinds.find((k) => k.kind === 'alarm')?.noData).toBe(true);

    const csv = await inject({
      method: 'GET',
      url: '/api/v1/verify/coverage/export?format=csv',
    });
    expect(csv.statusCode).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.body).toContain('kind,id,label');
    const xlsx = await inject({
      method: 'GET',
      url: '/api/v1/verify/coverage/export?format=xlsx',
    });
    expect(xlsx.statusCode).toBe(200);
    expect(xlsx.rawPayload.subarray(0, 2).toString()).toBe('PK');

    const traineeCoverage = await inject({
      method: 'GET',
      url: '/api/v1/verify/coverage',
      headers: { authorization: `Bearer ${trainee.token}` },
    });
    expect(traineeCoverage.statusCode).toBe(403);
  }, 60_000);

  it('bằng chứng PASS khớp hash phủ chứng minh; stale không phủ', async () => {
    const { dir, inject } = await start();
    // Sinh scenario CR01 để có generated.hash thật.
    const options = {
      sources: { templates: true, sequences: false, ce: false },
      templateIds: ['core.motor.trip_overload'],
      equipmentIds: ['CR01'],
      deletePaths: ['tests/generated/motor/CR01.test.yaml'],
    };
    const preview = await inject({
      method: 'POST',
      url: '/api/v1/verify/generate/preview',
      payload: options,
    });
    await inject({
      method: 'POST',
      url: '/api/v1/verify/generate/apply',
      payload: {
        options,
        token: preview.json<{ token: string }>().token,
        delete: ['tests/generated/motor/CR01.test.yaml'],
      },
    });
    const manifestText = await readFile(join(dir, 'tests/generated/manifest.yaml'), 'utf8');
    const { parse: parseYaml } = await import('yaml');
    const manifest = parseYaml(manifestText) as {
      entries: { tests: { id: string; hash: string }[] }[];
    };
    const firstTest = manifest.entries.flatMap((e) => e.tests)[0] as {
      id: string;
      hash: string;
    };
    const hash = firstTest.hash;
    const testId = firstTest.id;
    await mkdir(join(dir, '.vcs/test-runs/run1'), { recursive: true });
    await writeFile(
      join(dir, '.vcs/test-runs/run1/results.json'),
      JSON.stringify({
        tests: [
          {
            id: testId,
            status: 'PASS',
            requirement: [],
            generated: { source: 'scenario', template: 'core.motor.trip_overload', version: 2, hash },
            expectations: [],
            trace: { events: [] },
          },
          {
            id: testId,
            status: 'PASS',
            requirement: [],
            generated: { source: 'scenario', template: 'core.motor.trip_overload', version: 2, hash: 'd'.repeat(64) },
            expectations: [],
            trace: { events: [] },
          },
        ],
      }),
      'utf8',
    );
    const coverage = await inject({ method: 'GET', url: '/api/v1/verify/coverage' });
    const body = coverage.json<{
      kinds: { kind: string; proven: number }[];
      evidence: { passTests: number; staleTests: number };
    }>();
    expect(body.evidence.passTests).toBe(1);
    expect(body.evidence.staleTests).toBe(1);
    expect(
      body.kinds.find((k) => k.kind === 'equipmentFault')?.proven,
    ).toBeGreaterThan(0);
  }, 60_000);

  it('dedupe một phần: manifest excludedTests, --check unchanged (gate P6.3.3)', async () => {
    const dir = await copyCrusher();
    const svc = new VerifyService(dir);
    const options = {
      sources: { templates: true, sequences: false, ce: true },
      templateIds: MOTOR_OPTIONS.templateIds,
      paramsByTemplate: {},
      destination: 'generated' as const,
      deletePaths: [] as string[],
    };
    const p1 = svc.preview(options);
    svc.apply(
      options,
      p1.token,
      [],
      p1.files.filter((f) => f.status === 'superseded').map((f) => f.path),
    );
    // Một test scenario thành bản thủ công trùng chữ ký, xóa file
    // scenario + manifest rồi sinh lại: test đó bị skipExact loại.
    const { parse: parseYaml, stringify: stringifyYaml } = await import('yaml');
    const scen = parseYaml(
      await readFile(join(dir, 'tests/generated/scenario/CR01.test.yaml'), 'utf8'),
    ) as { tests: Record<string, unknown>[] };
    const first = { ...(scen.tests[0] as Record<string, unknown>) };
    delete first['generated'];
    await mkdir(join(dir, 'tests/manual'), { recursive: true });
    await writeFile(
      join(dir, 'tests/manual/dup.test.yaml'),
      stringifyYaml({ tests: [{ ...first, id: 'MANUAL_DUP_1', title: 'dup' }] }),
      'utf8',
    );
    await rm(join(dir, 'tests/generated/scenario/CR01.test.yaml'));
    await rm(join(dir, 'tests/generated/manifest.yaml'));
    const p2 = svc.preview(options);
    expect(p2.tests.some((t) => t.status === 'duplicate-skipped')).toBe(true);
    svc.apply(
      options,
      p2.token,
      p2.files
        .filter((f) => f.status === 'conflict' || f.status === 'hand-edit' || f.status === 'stale')
        .map((f) => f.path),
      p2.files
        .filter((f) => f.status === 'orphan' || f.status === 'superseded')
        .map((f) => f.path),
    );
    const manifest = await readFile(
      join(dir, 'tests/generated/manifest.yaml'),
      'utf8',
    );
    expect(manifest).toContain('excludedTests');
    // Trước sửa gate: CR01 stale vĩnh viễn dù preview unchanged.
    expect(svc.check().drift.every((d) => d.status === 'unchanged')).toBe(true);
  }, 60_000);

  it('symlink tests/generated thoát gốc bị chặn ghi', async () => {
    const dir = await copyCrusher();
    const outside = await mkdtemp(join(tmpdir(), 'vcs-verify-out-'));
    await rm(join(dir, 'tests/generated'), { recursive: true, force: true });
    symlinkSync(outside, join(dir, 'tests/generated'), 'dir');
    const svc = new VerifyService(dir);
    const preview = svc.preview({
      sources: { templates: true, sequences: false, ce: false },
      templateIds: ['core.motor.start_stop'],
      equipmentIds: ['CR01'],
      paramsByTemplate: {},
      destination: 'generated',
      deletePaths: [],
    });
    expect(() =>
      svc.apply(
        {
          sources: { templates: true, sequences: false, ce: false },
          templateIds: ['core.motor.start_stop'],
          equipmentIds: ['CR01'],
          paramsByTemplate: {},
          destination: 'generated',
          deletePaths: [],
        },
        preview.token,
        [],
        [],
      ),
    ).toThrow(/thoát gốc|VF-E010/);
    expect(existsSync(join(outside, 'scenario/CR01.test.yaml'))).toBe(false);
  }, 60_000);
});
