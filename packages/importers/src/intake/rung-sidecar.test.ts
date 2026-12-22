// Test schema JSON rung + map diagnostics + runner nền (P6.8.1 commit 3/5).
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  filteredSidecarEnv,
  mapRungDiagnostic,
  mapRungOpen,
  parseSidecarJson,
  runSidecar,
  rungDoctorSchema,
  rungErrorSchema,
  rungOpenSchema,
  type RungOpen,
} from './rung-sidecar.js';
import { FAKE_DOCTOR_JSON, fakeOpenJson } from './test-helpers.js';

function parseOpen(raw: Record<string, unknown>): RungOpen {
  const parsed = parseSidecarJson(Buffer.from(JSON.stringify(raw)), rungOpenSchema, 'test');
  if (!parsed.ok) throw new Error(parsed.diagnostic.message);
  return parsed.value;
}

describe('schema JSON rung chặt', () => {
  it('doctor/open/error đúng dạng S10 qua được', () => {
    expect(rungDoctorSchema.safeParse(FAKE_DOCTOR_JSON).success).toBe(true);
    expect(rungOpenSchema.safeParse(fakeOpenJson()).success).toBe(true);
    expect(
      rungErrorSchema.safeParse({
        error: { kind: 'refused', message: 'damaged', next: null },
        version: 1,
      }).success,
    ).toBe(true);
  });

  it('trường lạ/thiếu/sai kiểu/fingerprint hỏng → INTAKE-E010 nêu vị trí', () => {
    const extra = fakeOpenJson({ truongLa: 1 });
    const r1 = parseSidecarJson(Buffer.from(JSON.stringify(extra)), rungOpenSchema, 'open');
    expect(r1.ok).toBe(false);
    if (!r1.ok) {
      expect(r1.diagnostic.code).toBe('INTAKE-E010');
      expect(r1.diagnostic.message).toContain('truongLa');
    }
    const badCounts = fakeOpenJson();
    (badCounts['counts'] as Record<string, unknown>)['programs'] = 'nhieu';
    const r2 = parseSidecarJson(Buffer.from(JSON.stringify(badCounts)), rungOpenSchema, 'open');
    expect(r2.ok).toBe(false);
    const badFp = fakeOpenJson({ fingerprint: 'xyz' });
    expect(rungOpenSchema.safeParse(badFp).success).toBe(false);
    const notJson = parseSidecarJson(Buffer.from('khong-json'), rungOpenSchema, 'open');
    expect(notJson.ok).toBe(false);
    if (!notJson.ok) expect(notJson.diagnostic.code).toBe('INTAKE-E010');
  });

  it('counts lệch model thật → INTAKE-E010, không vào model', () => {
    const raw = fakeOpenJson();
    (raw['counts'] as Record<string, unknown>)['programs'] = 99;
    const mapped = mapRungOpen(parseOpen(raw));
    expect(mapped.ok).toBe(false);
    if (!mapped.ok) expect(mapped.diagnostic.code).toBe('INTAKE-E010');
    const raw2 = fakeOpenJson();
    ((raw2['counts'] as Record<string, unknown>)['diagnostics'] as Record<string, unknown>)[
      'warning'
    ] = 5;
    expect(mapRungOpen(parseOpen(raw2)).ok).toBe(false);
  });

  it('gate đối kháng: counts tags/rungs/modules/tasks/add_ons giả → INTAKE-E010', () => {
    for (const field of ['tags', 'rungs', 'modules', 'tasks', 'add_ons']) {
      const raw = fakeOpenJson();
      (raw['counts'] as Record<string, unknown>)[field] = 999;
      const mapped = mapRungOpen(parseOpen(raw));
      expect(mapped.ok, field).toBe(false);
      if (!mapped.ok) expect(mapped.diagnostic.message).toContain(field);
    }
  });

  it('gate đối kháng: protectedBlocks đếm routine opaque, không đếm program', () => {
    const raw = fakeOpenJson();
    const project = raw['project'] as Record<string, unknown>;
    const controller = project['controller'] as Record<string, unknown>;
    const programs = controller['programs'] as Record<string, unknown>[];
    const routines = (programs[0] as Record<string, unknown>)['routines'] as Record<
      string,
      unknown
    >[];
    const opaque = {
      opaque: { kind: 'KnowHowProtected', reason: 'protected', text: 'opaque' },
    };
    routines[0] = { ...routines[0], body: opaque };
    routines.push({ ...routines[0], name: 'Protected2' });
    (raw['counts'] as Record<string, unknown>)['routines'] = 2;
    (raw['counts'] as Record<string, unknown>)['rungs'] = 0;
    const mapped = mapRungOpen(parseOpen(raw));
    expect(mapped.ok).toBe(true);
    if (mapped.ok) expect(mapped.value.protectedBlocks).toBe(2);
  });
});

describe('map diagnostics rung → INTAKE-* giữ message gốc', () => {
  it('protected/saved-state/unknown theo severity', () => {
    const loc = { detail: null, file: null, line: null, program: null, routine: null, rung: null };
    expect(
      mapRungDiagnostic({ code: 'protected-routine', severity: 'warning', message: 'opaque', location: loc }).code,
    ).toBe('INTAKE-W001');
    expect(
      mapRungDiagnostic({ code: 'protected-blocks', severity: 'info', message: '1 block', location: loc }).code,
    ).toBe('INTAKE-W001');
    expect(
      mapRungDiagnostic({ code: 'saved-state-only', severity: 'info', message: 'saved', location: loc }).code,
    ).toBe('INTAKE-W002');
    const unknown = mapRungDiagnostic({
      code: 'graph-not-read',
      severity: 'warning',
      message: 'GRAPH not read',
      location: { ...loc, program: 'FB_X', file: 'Program blocks/FB_X.xml' },
    });
    expect(unknown.code).toBe('INTAKE-W004');
    expect(unknown.message).toContain('[rung:graph-not-read] GRAPH not read');
    expect(unknown.message).toContain('FB_X');
    expect(
      mapRungDiagnostic({ code: 'x', severity: 'error', message: 'loi', location: loc }).code,
    ).toBe('INTAKE-E014');
    expect(
      mapRungDiagnostic({ code: 'x', severity: 'info', message: 'tin', location: loc }).code,
    ).toBe('INTAKE-I001');
  });

  it('protected opaque đếm đúng, logic không vào kết quả map', () => {
    const raw = fakeOpenJson();
    const project = raw['project'] as Record<string, unknown>;
    const controller = project['controller'] as Record<string, unknown>;
    const programs = controller['programs'] as Record<string, unknown>[];
    const first = programs[0] as Record<string, unknown>;
    const routines = first['routines'] as Record<string, unknown>[];
    const routine = routines[0] as Record<string, unknown>;
    routine['body'] = { opaque: { kind: 'KnowHowProtected', reason: 'protected', text: 'SECRET-42' } };
    project['diagnostics'] = [
      {
        code: 'protected-routine',
        severity: 'warning',
        message: 'protected opaque',
        location: { detail: null, file: null, line: null, program: 'Main', routine: 'Main', rung: null },
      },
    ];
    ((raw['counts'] as Record<string, unknown>)['diagnostics'] as Record<string, unknown>)[
      'warning'
    ] = 1;
    (raw['counts'] as Record<string, unknown>)['rungs'] = 0;
    const mapped = mapRungOpen(parseOpen(raw));
    expect(mapped.ok).toBe(true);
    if (mapped.ok) {
      expect(mapped.value.protectedBlocks).toBe(1);
      expect(mapped.value.diagnostics[0]?.code).toBe('INTAKE-W001');
      expect(JSON.stringify(mapped.value)).not.toContain('SECRET-42');
    }
  });
});

describe('runner nền', () => {
  it('env lọc: bí mật VCS_* không truyền, NO_COLOR/RUNG_APP=off luôn đặt', () => {
    const env = filteredSidecarEnv(
      { VCS_ADMIN_TOKEN: 'secret', PATH: '/usr/bin', LANG: 'vi_VN.UTF-8', SystemRoot: 'C:\\Windows' },
      { FAKE_RUNG_MODE: 'ok' },
    );
    expect(env['VCS_ADMIN_TOKEN']).toBeUndefined();
    expect(env['PATH']).toBeUndefined();
    expect(env['LANG']).toBe('vi_VN.UTF-8');
    expect(env['NO_COLOR']).toBe('1');
    expect(env['RUNG_APP']).toBe('off');
    expect(env['FAKE_RUNG_MODE']).toBe('ok');
  });

  it('spawn không shell, argument mảng giữ khoảng trắng/Unicode', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vcs intake runner '));
    try {
      const result = await runSidecar(process.execPath, {
        args: ['-e', 'process.stdout.write(JSON.stringify(process.argv.slice(1)))', 'a b', 'tiếng Việt', '$(rm -rf)'],
        cwd: dir,
        timeoutMs: 10_000,
        maxStdoutBytes: 1024 * 1024,
        maxStderrBytes: 1024 * 1024,
      });
      expect(result.kind).toBe('exit');
      expect(result.exitCode).toBe(0);
      expect(JSON.parse(result.stdout.toString('utf8')) as string[]).toEqual([
        'a b',
        'tiếng Việt',
        '$(rm -rf)',
      ]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('binary không tồn tại → spawn-error có message, không ném', async () => {
    const result = await runSidecar(join(tmpdir(), 'vcs-khong-co-binary-rung'), {
      args: ['doctor', '--json'],
      cwd: tmpdir(),
      timeoutMs: 10_000,
      maxStdoutBytes: 1024,
      maxStderrBytes: 1024,
    });
    expect(result.kind).toBe('spawn-error');
    expect(result.errorMessage).toBeTruthy();
  });
});
