// Test API sequence (M6 §9.4, P6.3.2): CRUD/etag/audit/vai trên bản sao
// crusher thật (GS UNBOUND thiếu bindings groups) + DR-010/011 chạy thật
// (0/0, tổng 7 DR-008) + không sequence → not-run lý do chưa có sequence.

import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync, mkdtempSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRoleToken } from './auth.js';
import { createServer, type RunningServer } from './server.js';
import { DesignReviewService } from './design-review-service.js';
import { SequenceService } from './sequence-service.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CRUSHER = join(ROOT, 'examples', 'crusher-sequence');
const servers: RunningServer[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
});

async function copyCrusher(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-verify-seq-'));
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
  return { dir, server, inject, witness, instructor, trainee };
}

describe('REST /api/v1/verify/sequences (crusher thật)', () => {
  it('list/get/preview UNBOUND + vai witness/instructor xem, trainee 403', async () => {
    const { inject, witness, instructor, trainee } = await start();
    const list = await inject({ method: 'GET', url: '/api/v1/verify/sequences' });
    expect(list.statusCode).toBe(200);
    const lbody = list.json<{
      sequences: { id: string; bound: boolean; group: string[]; materialPath?: string[] }[];
      diagnostics: unknown[];
    }>();
    expect(lbody.sequences.map((s) => s.id)).toEqual(['crusher']);
    expect(lbody.sequences[0]?.bound).toBe(false);
    expect(lbody.sequences[0]?.group).toEqual(['FN01', 'OP01', 'BC03', 'BC02', 'BC01', 'CR01', 'AF01']);
    expect(lbody.sequences[0]?.materialPath).toEqual(['AF01', 'CR01', 'BC01', 'BC02', 'BC03', 'BIN01']);

    const preview = await inject({
      method: 'POST',
      url: '/api/v1/verify/sequences/crusher/preview',
      payload: {},
    });
    expect(preview.statusCode).toBe(200);
    const pbody = preview.json<{
      cases: { case: string; status: string; code?: string; reason?: string }[];
    }>();
    expect(pbody.cases).toHaveLength(7);
    expect(pbody.cases.every((c) => c.status === 'unbound' && c.code === 'SEQ-W001')).toBe(true);
    expect(pbody.cases[0]?.reason).toContain('bindings groups.crusher');

    for (const [token, expected] of [
      [witness.token, 200],
      [instructor.token, 200],
      [trainee.token, 403],
    ] as const) {
      const res = await inject({
        method: 'POST',
        url: '/api/v1/verify/sequences/crusher/preview',
        headers: { authorization: `Bearer ${token}` },
        payload: { case: 'GS-01' },
      });
      expect(res.statusCode, res.body).toBe(expected);
    }
    const missing = await inject({ method: 'GET', url: '/api/v1/verify/sequences/nope' });
    expect(missing.statusCode).toBe(404);
    expect(missing.json<{ error: { code: string } }>().error.code).toBe('SEQ-E006');
  }, 60_000);

  it('PUT etag 409/validate 422 + audit; DELETE etag guard', async () => {
    const { dir, inject, witness } = await start();
    const get = await inject({ method: 'GET', url: '/api/v1/verify/sequences/crusher' });
    const detail = get.json<{ sequence: Record<string, unknown>; etag: string }>();

    // Witness không sửa được.
    const denied = await inject({
      method: 'PUT',
      url: '/api/v1/verify/sequences/crusher',
      headers: { authorization: `Bearer ${witness.token}` },
      payload: { sequence: detail.sequence, etag: detail.etag },
    });
    expect(denied.statusCode).toBe(403);

    // Etag lệch → 409 SEQ-E007.
    const conflict = await inject({
      method: 'PUT',
      url: '/api/v1/verify/sequences/crusher',
      payload: { sequence: detail.sequence, etag: 'deadbeef' },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json<{ error: { code: string } }>().error.code).toBe('SEQ-E007');

    // Validate lỗi (thiết bị không tồn tại) → 422 SEQ-E003, không ghi.
    const bad = structuredClone(detail.sequence) as { group: string[]; start: { eq: string }[]; stop: { eq: string }[] };
    bad.group[0] = 'ZZ99';
    (bad.start[0] as { eq: string }).eq = 'ZZ99';
    (bad.stop[6] as { eq: string }).eq = 'ZZ99';
    const invalid = await inject({
      method: 'PUT',
      url: '/api/v1/verify/sequences/crusher',
      payload: { sequence: bad, etag: detail.etag },
    });
    expect(invalid.statusCode, invalid.body).toBe(422);
    expect(invalid.json<{ error: { code: string } }>().error.code).toBe('SEQ-E003');

    // Lưu hợp lệ (đổi title) → etag mới + audit verify.sequence.saved.
    const edited = { ...detail.sequence, title: 'Dây chuyền nghiền (sửa)' };
    const saved = await inject({
      method: 'PUT',
      url: '/api/v1/verify/sequences/crusher',
      payload: { sequence: edited, etag: detail.etag },
    });
    expect(saved.statusCode).toBe(200);
    const sbody = saved.json<{ etag: string; path: string }>();
    expect(sbody.path).toBe('sequences/crusher.yaml');
    expect(await readFile(join(dir, 'sequences', 'crusher.yaml'), 'utf8')).toContain('sửa');

    const audit = await inject({ method: 'GET', url: '/api/v1/audit?limit=50' });
    expect(audit.body).toContain('verify.sequence.saved');

    // DELETE etag sai → 409; đúng → xóa + audit.
    const delConflict = await inject({
      method: 'DELETE',
      url: '/api/v1/verify/sequences/crusher?etag=deadbeef',
    });
    expect(delConflict.statusCode).toBe(409);
    const del = await inject({
      method: 'DELETE',
      url: `/api/v1/verify/sequences/crusher?etag=${sbody.etag}`,
    });
    expect(del.statusCode).toBe(200);
    expect(existsSync(join(dir, 'sequences', 'crusher.yaml'))).toBe(false);
  }, 60_000);
});

describe('Design review DR-010/011 cấp sequence thật (P6.3.2)', () => {
  it('crusher: DR-010=0 DR-011=0, tổng 7 đều DR-008', async () => {
    const dir = await copyCrusher();
    const report = new DesignReviewService(dir).report();
    const byRule = (rule: string) => report.findings.filter((f) => f.rule === rule);
    expect(byRule('DR-010')).toEqual([]);
    expect(byRule('DR-011')).toEqual([]);
    expect(report.findings).toHaveLength(7);
    expect(report.findings.every((f) => f.rule === 'DR-008')).toBe(true);
    const rules = new Map(report.rules.map((r) => [r.rule, r]));
    expect(rules.get('DR-010')?.status).toBe('ran');
    expect(rules.get('DR-011')?.status).toBe('ran');
    await rm(dir, { recursive: true, force: true });
  });

  it('không sequence → DR-010/011 not-run lý do chưa có sequence; sửa thứ tự gây DR-011', async () => {
    const dir = await copyCrusher();
    await rm(join(dir, 'sequences'), { recursive: true, force: true });
    const empty = new DesignReviewService(dir).report();
    for (const rule of ['DR-010', 'DR-011']) {
      const r = empty.rules.find((x) => x.rule === rule);
      expect(r?.status).toBe('not-run');
      expect(r?.reason).toContain('chưa có sequence');
    }
    // Sequence start xuôi dòng (AF01 trước CR01) → DR-011.
    const svc = new SequenceService(dir);
    const seq = {
      schemaVersion: 1 as const,
      id: 'bad_order',
      group: ['AF01', 'CR01'],
      start: [
        { eq: 'AF01', command: 'start' as const, waitFor: '$AF01.runFb == true', timeout: 15000 },
        { eq: 'CR01', command: 'start' as const, waitFor: '$CR01.runFb == true', timeout: 15000 },
      ],
      stop: [
        { eq: 'AF01', command: 'stop' as const, waitFor: 'not $AF01.runFb', timeout: 15000 },
        { eq: 'CR01', command: 'stop' as const, waitFor: 'not $CR01.runFb', timeout: 15000 },
      ],
      trip: { propagation: 'upstream' as const, downstream: 'runOut' as const },
      permissives: [],
      abortPolicy: 'stopStarted' as const,
      restart: { requiresReset: true, resetScope: 'group' as const },
      na: {},
    };
    svc.save('bad_order', seq as never, null);
    const report = new DesignReviewService(dir).report();
    expect(report.findings.some((f) => f.rule === 'DR-011')).toBe(true);
    await rm(dir, { recursive: true, force: true });
  });

  it('Problems SEQ-*: sequence hỏng lộ SEQ-E001', async () => {
    const dir = await copyCrusher();
    await writeFile(join(dir, 'sequences', 'broken.yaml'), 'id: [khong phai sequence\n', 'utf8');
    const diagnostics = new SequenceService(dir).diagnostics();
    expect(diagnostics.some((d) => d.code === 'SEQ-E001')).toBe(true);
    await rm(dir, { recursive: true, force: true });
  });
});

describe('Gate P6.3.2: bindings hỏng/preview treo/trùng id/symlink', () => {
  it('bindings khóa lạ lộ diagnostic ở list+preview, không UNBOUND che lỗi', async () => {
    const dir = await copyCrusher();
    const bindings = await readFile(join(dir, 'tests', 'bindings.yaml'), 'utf8');
    await writeFile(
      join(dir, 'tests', 'bindings.yaml'),
      `${bindings}\ngroups:\n  crusher:\n    bogusKey: 1\n`,
      'utf8',
    );
    const svc = new SequenceService(dir);
    expect(svc.list().diagnostics.some((d) => d.file === 'tests/bindings.yaml')).toBe(true);
    const preview = svc.preview('crusher');
    expect(preview.diagnostics.some((d) => d.file === 'tests/bindings.yaml' && d.severity === 'error')).toBe(true);
    expect(preview.cases.every((c) => c.status === 'unbound')).toBe(true);
    await rm(dir, { recursive: true, force: true });
  });

  it('waitFor tag treo: preview không trả generated, SEQ-E004 lộ ra', async () => {
    const dir = await copyCrusher();
    const text = await readFile(join(dir, 'sequences', 'crusher.yaml'), 'utf8');
    await writeFile(
      join(dir, 'sequences', 'crusher.yaml'),
      text.replace('$FN01.runFb', 'NOPE_TAG'),
      'utf8',
    );
    // Bindings nhóm đủ để GS-01 vốn sẽ generated nếu không chặn tham chiếu.
    const bindings = await readFile(join(dir, 'tests', 'bindings.yaml'), 'utf8');
    await writeFile(
      join(dir, 'tests', 'bindings.yaml'),
      `${bindings}\ngroups:\n  crusher:\n    start: { set: { ESTOP_OK: true } }\n`,
      'utf8',
    );
    const preview = new SequenceService(dir).preview('crusher', 'GS-01');
    expect(preview.cases[0]?.status).toBe('unbound');
    expect(preview.cases[0]?.tests).toEqual([]);
    expect(preview.diagnostics.some((d) => d.code === 'SEQ-E004')).toBe(true);
    await rm(dir, { recursive: true, force: true });
  });

  it('save không tạo trùng id khi file ở stem khác/.yml', async () => {
    const dir = await copyCrusher();
    renameSync(join(dir, 'sequences', 'crusher.yaml'), join(dir, 'sequences', 'wrongstem.yaml'));
    const svc = new SequenceService(dir);
    const seq = svc.get('crusher').sequence;
    expect(svc.get('crusher').diagnostics.some((d) => d.code === 'SEQ-E002')).toBe(true);
    try {
      svc.save('crusher', seq, null);
      expect.unreachable();
    } catch (err) {
      expect((err as { status?: number }).status).toBe(409);
    }
    expect(existsSync(join(dir, 'sequences', 'crusher.yaml'))).toBe(false);
    await rm(dir, { recursive: true, force: true });
  });

  it('sequences/ symlink thoát dự án: list rỗng + SEQ-E001, save bị chặn không ghi ngoài', async () => {
    const dir = await copyCrusher();
    await rm(join(dir, 'sequences'), { recursive: true, force: true });
    const outside = mkdtempSync(join(tmpdir(), 'vcs-seq-outside-'));
    symlinkSync(outside, join(dir, 'sequences'), 'dir');
    const svc = new SequenceService(dir);
    expect(svc.list().sequences).toEqual([]);
    expect(svc.list().diagnostics.some((d) => d.code === 'SEQ-E001')).toBe(true);
    const seq = {
      schemaVersion: 1 as const,
      id: 'new_line',
      group: ['FN01', 'CR01'],
      start: [
        { eq: 'FN01', command: 'start' as const, waitFor: '$FN01.runFb == true', timeout: 15000, delay: 0, onTimeout: 'abort' as const },
        { eq: 'CR01', command: 'start' as const, waitFor: '$CR01.runFb == true', timeout: 15000, delay: 0, onTimeout: 'abort' as const },
      ],
      stop: [
        { eq: 'CR01', command: 'stop' as const, waitFor: 'not $CR01.runFb', timeout: 15000, delay: 0, onTimeout: 'abort' as const },
        { eq: 'FN01', command: 'stop' as const, waitFor: 'not $FN01.runFb', timeout: 15000, delay: 0, onTimeout: 'abort' as const },
      ],
      trip: { propagation: 'upstream' as const, delay: 0, downstream: 'runOut' as const },
      permissives: [],
      abortPolicy: 'stopStarted' as const,
      restart: { requiresReset: true, resetScope: 'group' as const },
      na: {},
    };
    expect(() => svc.save('new_line', seq, null)).toThrow();
    expect(existsSync(join(outside, 'new_line.yaml'))).toBe(false);
    writeFileSync(join(outside, 'keep.txt'), 'x');
    await rm(dir, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  });
});
