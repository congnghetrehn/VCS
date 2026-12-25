// Integration EquivalenceService (P6.3.11 Q1–Q3=A
// docs/plans/P6.3.11.md) trên bản sao crusher-sequence thật:
// recording FN01 chạy → open-loop reference trace identical 100%;
// sửa interlock fixture → đúng tag value-diff + lệch đầu; dirty
// ghi rõ; lane sim bận 409; vai; restart còn nguyên.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthLite, generateRoleToken, type AuthContext } from './auth.js';
import { resolveServerConfig } from './config.js';
import {
  EquivalenceService,
  EquivalenceServiceError,
} from './equivalence-service.js';
import { ProjectSession } from './project-session.js';

const CRUSHER = join(
  fileURLToPath(new URL('../../..', import.meta.url)),
  'examples',
  'crusher-sequence',
);
const ENG: AuthContext = { actor: 'eng', role: 'engineer', via: 'localhost' };
const WIT: AuthContext = { actor: 'wit', role: 'witness', via: 'localhost' };

const sessions: ProjectSession[] = [];
const dirs: string[] = [];

afterEach(async () => {
  for (const s of sessions.splice(0)) await s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function openCrusher(): Promise<{ session: ProjectSession; dir: string }> {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-eq-'));
  dirs.push(dir);
  const projectDir = join(dir, 'crusher-sequence');
  cpSync(CRUSHER, projectDir, { recursive: true });
  const hashes: Record<string, string> = {};
  for (const role of ['engineer', 'witness', 'instructor', 'trainee'] as const) {
    hashes[role] = generateRoleToken(role).hash;
  }
  const session = await ProjectSession.open('crusher-sequence', projectDir, {
    auth: new AuthLite({ bindHost: '127.0.0.1', tokenHashes: hashes }),
    config: resolveServerConfig({ port: 0 }),
    noComms: true,
  });
  sessions.push(session);
  return { session, dir: projectDir };
}

function serviceOf(session: ProjectSession): EquivalenceService {
  return new EquivalenceService(session.dir, {
    repo: session.repo,
    artifacts: session.artifacts,
    verify: session.verify,
    runStore: session.runStore,
    jobs: session.jobs,
    audit: (entry) => {
      session.audit(entry);
    },
  });
}

/** Ghi recording FN01 khởi động 30 bước (3 s sim) qua session thật. */
async function recordFn01(session: ProjectSession): Promise<string> {
  const started = session.recordings.start(ENG, 'eq-fn01');
  expect(session.service.tagWrite('ESTOP_OK', true).ok).toBe(true);
  expect(session.service.tagWrite('STOP_FN01', true).ok).toBe(true);
  // FN01_OVL_OK do plant sở hữu (mặc định OK) — không ghi HMI.
  expect(session.service.tagWrite('START_FN01', true).ok).toBe(true);
  expect(session.service.step(30).ok).toBe(true);
  const stopped = await session.recordings.stop(ENG);
  expect(stopped.totalSteps).toBe(30);
  return started.id;
}

function writeDefinition(dir: string, recordingId: string): void {
  mkdirSync(join(dir, 'verify', 'equivalence'), { recursive: true });
  writeFileSync(
    join(dir, 'verify', 'equivalence', 'EQ-FN01.yaml'),
    [
      'schemaVersion: 1',
      'id: EQ-FN01',
      'title: FN01 interlock không đổi',
      'reference: { kind: recording-trace, recording: ' + recordingId + ' }',
      'candidate: { kind: controller, controller: PLC1 }',
      'inputs:',
      '  mode: openLoop',
      '  source: { recording: ' + recordingId + ' }',
      'compare:',
      "  tags: ['*_RUN_CMD', 'FAULT_*', 'AF01_SPEED_REF']",
      '  analogTolerance: { abs: 0, rel: 0 }',
      '  timeToleranceMs: 0',
      '  warmupMs: 0',
      'acceptance: { minScorePercent: 100 }',
      '',
    ].join('\n'),
    'utf8',
  );
}

describe('EquivalenceService open-loop recording-trace (Q1/Q2)', () => {
  it('crusher recording FN01 → identical 100%, persist run/trace/audit, dirty ghi rõ', async () => {
    const { session, dir } = await openCrusher();
    const recordingId = await recordFn01(session);
    writeDefinition(dir, recordingId);
    const eq = serviceOf(session);

    const list = await eq.listDefinitions();
    expect(list.items).toHaveLength(1);
    expect(list.items[0]?.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(list.controllers.map((c) => c.id)).toContain('PLC1');
    expect(list.recordings.map((r) => r.id)).toContain(recordingId);

    const detail = await eq.runDefinition(ENG, 'EQ-FN01');
    expect(detail.status).toBe('done');
    expect(detail.scorePercent).toBe(100);
    expect(detail.verdict).toBe('pass');
    expect(detail.effectiveVerdict).toBe('pass');
    expect(detail.bestEffort).toBe(false);
    expect(detail.firstDiffMs).toBeNull();
    expect(detail.result?.counts).toEqual({
      identical: 15,
      'time-shift': 0,
      'value-diff': 0,
      missing: 0,
    });
    expect(detail.result?.reference.kind).toBe('recording-trace');
    expect(detail.result?.candidate.label).toBe('PLC1');
    expect(detail.traces.map((t) => t.kind).sort()).toEqual(['eq-candidate', 'eq-reference']);
    // Chưa baseline khóa → EQ-W004 + baselineState ghi rõ, không gắn baseline.
    expect(detail.baselineId).toBeUndefined();
    expect(detail.baselineState).toBeDefined();
    expect(detail.result?.warnings.some((w) => w.code === 'EQ-W004')).toBe(true);

    const runs = await eq.listRuns();
    expect(runs.total).toBe(1);
    expect(runs.items[0]?.id).toBe(detail.id);
    const actions = session.repo
      .listAudit({ limit: 100, offset: 0 })
      .items.map((a) => a.action);
    expect(actions).toContain('equivalence.run.completed');

    // Series đồng bộ FN01_RUN_CMD: cả hai phía lên 1.
    const series = await eq.series(detail.id, 'FN01_RUN_CMD');
    expect(series.classification).toBe('identical');
    expect(series.reference.some((p) => p.value === true)).toBe(true);
    expect(series.candidate.some((p) => p.value === true)).toBe(true);
  }, 120000);

  it('sửa interlock FN01 trong fixture → FN01_RUN_CMD value-diff, lệch đầu đúng bước lên', async () => {
    const { session, dir } = await openCrusher();
    const recordingId = await recordFn01(session);
    writeDefinition(dir, recordingId);
    const eq = serviceOf(session);
    const before = await eq.runDefinition(ENG, 'EQ-FN01');
    expect(before.scorePercent).toBe(100);
    const fn01 = before.result?.tags.find((t) => t.tag === 'FN01_RUN_CMD');
    expect(fn01?.classification).toBe('identical');

    // Sửa logic trên đĩa: mask FN01 đảo ESTOP_OK → FN01 không chạy nữa.
    const ob1 = join(dir, 'plc', 'OB1.scl');
    const source = readFileSync(ob1, 'utf8');
    expect(source).toContain('#mFn01 := "ESTOP_OK";');
    writeFileSync(ob1, source.replace('#mFn01 := "ESTOP_OK";', '#mFn01 := NOT "ESTOP_OK";'), 'utf8');

    const after = await eq.runDefinition(ENG, 'EQ-FN01');
    expect(after.verdict).toBe('fail');
    expect(after.scorePercent).toBeLessThan(100);
    const diff = after.result?.tags.find((t) => t.tag === 'FN01_RUN_CMD');
    expect(diff?.classification).toBe('value-diff');
    expect(diff?.firstDiffMs).not.toBeNull();
    expect(after.firstDiffMs).toBe(diff?.firstDiffMs);
    // Tag không liên quan vẫn identical (không diff lan).
    expect(after.result?.tags.find((t) => t.tag === 'BC01_RUN_CMD')?.classification).toBe(
      'identical',
    );
    expect(after.result?.tags.find((t) => t.tag === 'AF01_SPEED_REF')?.classification).toBe(
      'identical',
    );
  }, 120000);

  it('vai witness chạy bị chặn EQ-E010; lane sim bận EQ-E007 409', async () => {
    const { session, dir } = await openCrusher();
    const recordingId = await recordFn01(session);
    writeDefinition(dir, recordingId);
    const eq = serviceOf(session);
    await expect(eq.runDefinition(WIT, 'EQ-FN01')).rejects.toMatchObject({
      status: 403,
    });
    try {
      await eq.runDefinition(WIT, 'EQ-FN01');
      expect.unreachable();
    } catch (err) {
      expect((err as EquivalenceServiceError).diagnostics[0]?.code).toBe('EQ-E010');
    }
    // Job sim giả đang chạy → submitRun 409 không xếp hàng.
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const job = session.jobs.submit({
      kind: 'test-blocker',
      lane: 'sim',
      handler: async () => {
        await gate;
        return { result: {} };
      },
    });
    try {
      expect(() => eq.submitRun(ENG, 'EQ-FN01')).toThrow(EquivalenceServiceError);
      try {
        eq.submitRun(ENG, 'EQ-FN01');
        expect.unreachable();
      } catch (err) {
        expect((err as EquivalenceServiceError).status).toBe(409);
        expect((err as EquivalenceServiceError).diagnostics[0]?.code).toBe('EQ-E007');
      }
    } finally {
      release();
      await session.jobs.waitFor(job.id, 30000);
    }
  }, 120000);

  it('validate nháp + save engineer; restart session run còn nguyên', async () => {
    const { session, dir } = await openCrusher();
    const recordingId = await recordFn01(session);
    const eq = serviceOf(session);
    const yaml = [
      'id: EQ-DRAFT',
      `reference: { kind: recording-trace, recording: ${recordingId} }`,
      'candidate: { kind: controller, controller: PLC1 }',
      `inputs: { mode: openLoop, source: { recording: ${recordingId} } }`,
      "compare: { tags: ['FN01_RUN_CMD'] }",
      '',
    ].join('\n');
    const validated = await eq.validate(ENG, { yaml, save: true });
    expect(validated.ok).toBe(true);
    expect(validated.resolvedTags).toEqual(['FN01_RUN_CMD']);
    expect(readFileSync(join(dir, 'verify', 'equivalence', 'EQ-DRAFT.yaml'), 'utf8')).toContain(
      'id: EQ-DRAFT',
    );
    await expect(eq.validate(WIT, { yaml, save: true })).rejects.toMatchObject({ status: 403 });

    const detail = await eq.runDefinition(ENG, 'EQ-DRAFT');
    expect(detail.scorePercent).toBe(100);

    // Restart: đóng session, mở lại cùng thư mục — run/kết quả còn.
    await session.close();
    sessions.splice(sessions.indexOf(session), 1);
    const hashes: Record<string, string> = {};
    for (const role of ['engineer', 'witness', 'instructor', 'trainee'] as const) {
      hashes[role] = generateRoleToken(role).hash;
    }
    const reopened = await ProjectSession.open('crusher-sequence', dir, {
      auth: new AuthLite({ bindHost: '127.0.0.1', tokenHashes: hashes }),
      config: resolveServerConfig({ port: 0 }),
      noComms: true,
    });
    sessions.push(reopened);
    const eq2 = serviceOf(reopened);
    const runs = await eq2.listRuns();
    expect(runs.total).toBe(1);
    const again = await eq2.getRun(detail.id);
    expect(again.scorePercent).toBe(100);
    expect(again.result?.tags[0]?.classification).toBe('identical');
  }, 180000);

  it('gate: id định nghĩa trùng hai file → validate/run chặn EQ-E001, không chạy bản đầu', async () => {
    const { session, dir } = await openCrusher();
    const recordingId = await recordFn01(session);
    writeDefinition(dir, recordingId);
    writeFileSync(
      join(dir, 'verify', 'equivalence', 'EQ-FN01-copy.yaml'),
      readFileSync(join(dir, 'verify', 'equivalence', 'EQ-FN01.yaml'), 'utf8'),
      'utf8',
    );
    const eq = serviceOf(session);
    await expect(eq.validate(ENG, { definitionId: 'EQ-FN01' })).rejects.toMatchObject({
      status: 422,
    });
    await expect(eq.runDefinition(ENG, 'EQ-FN01')).rejects.toBeInstanceOf(
      EquivalenceServiceError,
    );
    expect((await eq.listRuns()).total).toBe(0);
  }, 120000);
});

describe('OQ-697 Problems có ctx equivalence (compare pattern treo)', () => {
  it('treo một phần EQ-W006/W007 + khớp 0 EQ-E004 hiện trong session.problems()', async () => {
    const { session, dir } = await openCrusher();
    mkdirSync(join(dir, 'verify', 'equivalence'), { recursive: true });
    const def = (id: string, compare: string): string =>
      [
        'schemaVersion: 1',
        `id: ${id}`,
        'reference: { kind: recording-trace, recording: rec-x }',
        'candidate: { kind: controller, controller: PLC1 }',
        'inputs: { mode: openLoop, source: { recording: rec-x } }',
        `compare: ${compare}`,
        'acceptance: { minScorePercent: 100 }',
        '',
      ].join('\n');
    writeFileSync(
      join(dir, 'verify', 'equivalence', 'EQ-PARTIAL.yaml'),
      def('EQ-PARTIAL', "{ tags: ['FN01_RUN_CMD', 'ZZZ_*'], ignore: ['NOPE_*'] }"),
      'utf8',
    );
    writeFileSync(
      join(dir, 'verify', 'equivalence', 'EQ-EMPTY.yaml'),
      def('EQ-EMPTY', "{ tags: ['QQQ_*'] }"),
      'utf8',
    );
    const eqDiags = session.equivalence
      .diagnostics()
      .filter((d) => d.code.startsWith('EQ-'));
    expect(eqDiags.map((d) => d.code).sort()).toEqual(['EQ-E004', 'EQ-W006', 'EQ-W007']);
    expect(eqDiags.find((d) => d.code === 'EQ-W006')?.message).toContain("'ZZZ_*'");
    expect(eqDiags.find((d) => d.code === 'EQ-W006')?.file).toBe(
      'verify/equivalence/EQ-PARTIAL.yaml',
    );
    expect(eqDiags.find((d) => d.code === 'EQ-W007')?.message).toContain("'NOPE_*'");
    expect(eqDiags.find((d) => d.code === 'EQ-E004')?.file).toBe(
      'verify/equivalence/EQ-EMPTY.yaml',
    );
    // Dock Problems gộp cùng diagnostic (không chỉ màn Equivalence).
    const problems = session.problems().filter((d) => d.code.startsWith('EQ-'));
    expect(problems.map((d) => d.code).sort()).toEqual(['EQ-E004', 'EQ-W006', 'EQ-W007']);
  }, 120000);
});

describe('OQ-697 run mang warning pattern treo, verdict không đổi', () => {
  it('pattern treo một phần: run pass 100% + EQ-W006/W007 trong result.warnings', async () => {
    const { session, dir } = await openCrusher();
    const recordingId = await recordFn01(session);
    mkdirSync(join(dir, 'verify', 'equivalence'), { recursive: true });
    writeFileSync(
      join(dir, 'verify', 'equivalence', 'EQ-PARTIAL-RUN.yaml'),
      [
        'schemaVersion: 1',
        'id: EQ-PARTIAL-RUN',
        'reference: { kind: recording-trace, recording: ' + recordingId + ' }',
        'candidate: { kind: controller, controller: PLC1 }',
        'inputs: { mode: openLoop, source: { recording: ' + recordingId + ' } }',
        "compare: { tags: ['FN01_RUN_CMD', 'ZZZ_*'], ignore: ['NOPE_*'] }",
        'acceptance: { minScorePercent: 100 }',
        '',
      ].join('\n'),
      'utf8',
    );
    const eq = serviceOf(session);
    const validated = await eq.validate(ENG, { definitionId: 'EQ-PARTIAL-RUN' });
    expect(validated.ok).toBe(true);
    expect(validated.diagnostics.map((d) => d.code).sort()).toEqual(['EQ-W006', 'EQ-W007']);
    const detail = await eq.runDefinition(ENG, 'EQ-PARTIAL-RUN');
    expect(detail.verdict).toBe('pass');
    expect(detail.scorePercent).toBe(100);
    const codes = (detail.result?.warnings ?? []).map((w) => w.code);
    expect(codes).toContain('EQ-W006');
    expect(codes).toContain('EQ-W007');
  }, 120000);
});
