// Integration equivalence closed-loop + reference controller thứ
// hai + chấp nhận khác biệt + testSet + best-effort (P6.3.11
// Q1/Q2=A docs/plans/P6.3.11.md) trên bản sao crusher thật.
// Hai builtin cùng chương trình → identical tầm thường (variant
// hai bản nguồn SoftPlc ngoài phạm vi, OQ) — test khóa cơ chế cô
// lập từng phía, không khẳng định logic cũ/mới khác nhau.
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
const TRA: AuthContext = { actor: 'tra', role: 'trainee', via: 'localhost' };

const sessions: ProjectSession[] = [];
const dirs: string[] = [];

afterEach(async () => {
  for (const s of sessions.splice(0)) await s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function openCrusher(
  mutate?: (dir: string) => void,
): Promise<{ session: ProjectSession; dir: string }> {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-eq5-'));
  dirs.push(dir);
  const projectDir = join(dir, 'crusher-sequence');
  cpSync(CRUSHER, projectDir, { recursive: true });
  mutate?.(projectDir);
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

async function recordFn01(session: ProjectSession): Promise<string> {
  const started = session.recordings.start(ENG, 'eq5-fn01');
  expect(session.service.tagWrite('ESTOP_OK', true).ok).toBe(true);
  expect(session.service.tagWrite('STOP_FN01', true).ok).toBe(true);
  expect(session.service.tagWrite('START_FN01', true).ok).toBe(true);
  expect(session.service.step(30).ok).toBe(true);
  await session.recordings.stop(ENG);
  return started.id;
}

function writeDef(dir: string, id: string, yaml: string): void {
  mkdirSync(join(dir, 'verify', 'equivalence'), { recursive: true });
  writeFileSync(join(dir, 'verify', 'equivalence', `${id}.yaml`), yaml, 'utf8');
}

function addSecondController(dir: string): void {
  const path = join(dir, 'vcs.project.yaml');
  const text = readFileSync(path, 'utf8');
  writeFileSync(
    path,
    `${text}  - id: PLC_OLD\n    mode: builtin\n    vendor: siemens\n    config:\n      scanPeriodMs: 100\n`,
    'utf8',
  );
}

/** PLC cũ external + tag output riêng (bộ tag hai phía khác tên). */
function addExternalOldController(dir: string): void {
  const path = join(dir, 'vcs.project.yaml');
  writeFileSync(
    path,
    `${readFileSync(path, 'utf8')}  - id: PLC_OLD\n    mode: external\n    adapter: s7\n    endpoint: tcp://127.0.0.1:1\n    config: { pduSize: 480 }\n`,
    'utf8',
  );
  const tagsPath = join(dir, 'tags', 'tags.yaml');
  writeFileSync(
    tagsPath,
    `${readFileSync(tagsPath, 'utf8')}  - name: FN01_RUN_CMD_OLD\n    type: Bool\n    area: Q\n    address: "%Q9.0"\n    controller: PLC_OLD\n`,
    'utf8',
  );
}

describe('equivalence hai controller + closed-loop (Q1)', () => {
  it('reference PLC_OLD external + tagMap vs candidate PLC1 open/closed: value-diff, không missing, best-effort', async () => {
    const { session, dir } = await openCrusher(addExternalOldController);
    const recordingId = await recordFn01(session);
    const eq = serviceOf(session);
    for (const mode of ['openLoop', 'closedLoop'] as const) {
      const id = mode === 'openLoop' ? 'EQ-TWO-OPEN' : 'EQ-TWO-CLOSED';
      writeDef(
        dir,
        id,
        [
          `id: ${id}`,
          'reference: { kind: controller, controller: PLC_OLD }',
          'candidate: { kind: controller, controller: PLC1 }',
          `inputs: { mode: ${mode}, source: { recording: ${recordingId} } }`,
          'compare:',
          "  tags: ['FN01_RUN_CMD']",
          '  tagMap: { FN01_RUN_CMD: FN01_RUN_CMD_OLD }',
          'acceptance: { minScorePercent: 100 }',
          '',
        ].join('\n'),
      );
      const detail = await eq.runDefinition(ENG, id);
      expect(detail.status).toBe('done');
      // PLC cũ không nối trong fixture: output cũ đứng false,
      // candidate lên true → value-diff qua tagMap (không missing).
      const tag = detail.result?.tags.find((t) => t.tag === 'FN01_RUN_CMD');
      expect(tag?.classification).toBe('value-diff');
      expect(detail.result?.counts.missing).toBe(0);
      expect(detail.bestEffort).toBe(true);
      expect(detail.result?.reference.label).toBe('PLC_OLD');
      expect(detail.result?.mode).toBe(mode);
      const series = await eq.series(detail.id, 'FN01_RUN_CMD');
      expect(series.candidate.some((pt) => pt.value === true)).toBe(true);
      expect(series.reference.every((pt) => pt.value === false)).toBe(true);
    }
  }, 180000);

  it('closed-loop sửa logic → FN01_RUN_CMD value-diff (plant phản hồi theo candidate)', async () => {
    const { session, dir } = await openCrusher();
    const recordingId = await recordFn01(session);
    writeDef(
      dir,
      'EQ-CLOSED-DIFF',
      [
        'id: EQ-CLOSED-DIFF',
        `reference: { kind: recording-trace, recording: ${recordingId} }`,
        'candidate: { kind: controller, controller: PLC1 }',
        `inputs: { mode: closedLoop, source: { recording: ${recordingId} } }`,
        "compare: { tags: ['*_RUN_CMD', 'FAULT_*', 'FN01_RUN_FB'] }",
        'acceptance: { minScorePercent: 100 }',
        '',
      ].join('\n'),
    );
    const eq = serviceOf(session);
    const before = await eq.runDefinition(ENG, 'EQ-CLOSED-DIFF');
    expect(before.scorePercent).toBe(100);

    const ob1 = join(dir, 'plc', 'OB1.scl');
    writeFileSync(
      ob1,
      readFileSync(ob1, 'utf8').replace('#mFn01 := "ESTOP_OK";', '#mFn01 := NOT "ESTOP_OK";'),
      'utf8',
    );
    const after = await eq.runDefinition(ENG, 'EQ-CLOSED-DIFF');
    expect(after.verdict).toBe('fail');
    const cmd = after.result?.tags.find((t) => t.tag === 'FN01_RUN_CMD');
    expect(cmd?.classification).toBe('value-diff');
    expect(cmd?.firstDiffMs).not.toBeNull();
    // Closed-loop: feedback plant cũng khác (FN01 không chạy thật).
    expect(after.result?.tags.find((t) => t.tag === 'FN01_RUN_FB')?.classification).toBe(
      'value-diff',
    );
  }, 180000);
});

describe('chấp nhận khác biệt + ma trận vai (Q2)', () => {
  it('accept lý do → effectiveVerdict pass khi điểm đủ, verdict gốc giữ fail, audit append-only', async () => {
    const { session, dir } = await openCrusher();
    const recordingId = await recordFn01(session);
    writeDef(
      dir,
      'EQ-ACCEPT',
      [
        'id: EQ-ACCEPT',
        `reference: { kind: recording-trace, recording: ${recordingId} }`,
        'candidate: { kind: controller, controller: PLC1 }',
        `inputs: { mode: openLoop, source: { recording: ${recordingId} } }`,
        "compare: { tags: ['*_RUN_CMD', 'FAULT_*', 'AF01_SPEED_REF'] }",
        'acceptance: { minScorePercent: 80 }',
        '',
      ].join('\n'),
    );
    const ob1 = join(dir, 'plc', 'OB1.scl');
    writeFileSync(
      ob1,
      readFileSync(ob1, 'utf8').replace('#mFn01 := "ESTOP_OK";', '#mFn01 := NOT "ESTOP_OK";'),
      'utf8',
    );
    const eq = serviceOf(session);
    const detail = await eq.runDefinition(ENG, 'EQ-ACCEPT');
    expect(detail.verdict).toBe('fail');
    expect(detail.effectiveVerdict).toBe('fail');
    const diffs = (detail.result?.tags ?? []).filter((t) => t.classification === 'value-diff');
    expect(diffs.length).toBeGreaterThan(0);
    expect(detail.scorePercent).toBeGreaterThanOrEqual(80);

    // Vai + lý do rỗng + tag identical bị chặn tường minh.
    await expect(
      eq.accept(WIT, detail.id, { tag: diffs[0]?.tag ?? '', reason: 'wit' }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      eq.accept(TRA, detail.id, { tag: diffs[0]?.tag ?? '', reason: 'tra' }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      eq.accept(ENG, detail.id, { tag: diffs[0]?.tag ?? '', reason: '  ' }),
    ).rejects.toMatchObject({ status: 422 });
    await expect(
      eq.accept(ENG, detail.id, { tag: 'BC01_RUN_CMD', reason: 'không diff' }),
    ).rejects.toMatchObject({ status: 422 });

    // Khoảng không phủ hết lệch: ghi được nhưng không tính đạt.
    const first = diffs[0];
    if (first?.firstDiffMs !== null && first?.firstDiffMs !== undefined) {
      const partial = await eq.accept(ENG, detail.id, {
        tag: first.tag,
        fromMs: first.firstDiffMs + 100000,
        toMs: first.firstDiffMs + 200000,
        reason: 'khoảng thử không phủ',
      });
      expect(partial.effectiveVerdict).toBe('fail');
    }
    let current = detail;
    for (const diff of diffs) {
      current = await eq.accept(ENG, detail.id, {
        tag: diff.tag,
        reason: `interlock FN01 đổi có chủ đích (${diff.tag})`,
      });
    }
    expect(current.verdict).toBe('fail'); // số gốc không sửa
    expect(current.effectiveVerdict).toBe('pass');
    expect(current.accepted.length).toBeGreaterThanOrEqual(diffs.length);
    const accepted = await eq.accepted(detail.id);
    expect(accepted.items.every((a) => a.reason !== '')).toBe(true);
    const actions = session.repo
      .listAudit({ limit: 100, offset: 0, entity: detail.id })
      .items.map((a) => a.action);
    expect(actions).toContain('equivalence.difference.accepted');
  }, 180000);
});

describe('equivalence testSet + best-effort (Q1/Q2)', () => {
  it('testSet hai controller cô lập thật: reference không chạy FN01 (test fail), candidate pass, value-diff', async () => {
    const { session, dir } = await openCrusher((d) => {
      addSecondController(d);
      mkdirSync(join(d, 'tests', 'manual'), { recursive: true });
      mkdirSync(join(d, 'verify'), { recursive: true });
      writeFileSync(
        join(d, 'tests', 'manual', 'eq-smoke.test.yaml'),
        [
          'suite: eq-smoke',
          'tests:',
          '  - id: EQ-SMOKE-1',
          '    title: "FN01 khởi động"',
          '    tags: [eq]',
          '    requirement: []',
          '    isolation: baseline',
          '    setup:',
          '      - set: { ESTOP_OK: true, STOP_FN01: true }',
          '    steps:',
          '      - pulse: { tag: START_FN01, ms: 200 }',
          '      - wait: { until: $FN01.runFb == true, timeout: 5000 }',
          '',
        ].join('\n'),
        'utf8',
      );
      writeFileSync(
        join(d, 'verify', 'sets.yaml'),
        'schemaVersion: 1\nsets:\n  - id: eq-set\n    tagsAny: [eq]\n',
        'utf8',
      );
    });
    writeDef(
      dir,
      'EQ-TESTSET',
      [
        'id: EQ-TESTSET',
        'reference: { kind: controller, controller: PLC_OLD }',
        'candidate: { kind: controller, controller: PLC1 }',
        'inputs: { mode: openLoop, source: { testSet: eq-set } }',
        "compare: { tags: ['*_RUN_CMD', 'FAULT_*'] }",
        'acceptance: { minScorePercent: 100 }',
        '',
      ].join('\n'),
    );
    const eq = serviceOf(session);
    const detail = await eq.runDefinition(ENG, 'EQ-TESTSET');
    expect(detail.status).toBe('done');
    // PLC_OLD builtin không nối bộ tag PLC1 + host cô lập không bật
    // lại PLC1 sau reset: phía reference FN01 không chạy.
    expect(detail.result?.tags.find((t) => t.tag === 'FN01_RUN_CMD')?.classification).toBe(
      'value-diff',
    );
    expect(detail.scorePercent).toBeLessThan(100);
    expect(detail.result?.reference.provenance).toBe('live-run');
    expect(
      detail.result?.warnings.some((w) => w.message.includes('testSet eq-set')),
    ).toBe(true);
  }, 180000);

  it('recording có controller external → bestEffort + EQ-W001 nhãn rõ', async () => {
    const { session, dir } = await openCrusher((d) => {
      const path = join(d, 'vcs.project.yaml');
      writeFileSync(
        path,
        `${readFileSync(path, 'utf8')}  - id: PLC_EXT\n    mode: external\n    adapter: s7\n    endpoint: tcp://127.0.0.1:1\n    config: { pduSize: 480 }\n`,
        'utf8',
      );
    });
    const recordingId = await recordFn01(session);
    writeDef(
      dir,
      'EQ-BEST',
      [
        'id: EQ-BEST',
        `reference: { kind: recording-trace, recording: ${recordingId} }`,
        'candidate: { kind: controller, controller: PLC1 }',
        `inputs: { mode: openLoop, source: { recording: ${recordingId} } }`,
        "compare: { tags: ['FN01_RUN_CMD'] }",
        'acceptance: { minScorePercent: 100 }',
        '',
      ].join('\n'),
    );
    const eq = serviceOf(session);
    const detail = await eq.runDefinition(ENG, 'EQ-BEST');
    expect(detail.bestEffort).toBe(true);
    expect(detail.result?.warnings.some((w) => w.code === 'EQ-W001')).toBe(true);
    expect(detail.result?.reference.deterministic).toBe(false);
  }, 180000);

  it('định nghĩa tự so / glob rỗng validate chặn, không tạo run row', async () => {
    const { session, dir } = await openCrusher();
    const recordingId = await recordFn01(session);
    writeDef(
      dir,
      'EQ-SELF',
      [
        'id: EQ-SELF',
        'reference: { kind: controller, controller: PLC1 }',
        'candidate: { kind: controller, controller: PLC1 }',
        `inputs: { mode: openLoop, source: { recording: ${recordingId} } }`,
        "compare: { tags: ['FN01_RUN_CMD'] }",
        '',
      ].join('\n'),
    );
    const eq = serviceOf(session);
    try {
      await eq.runDefinition(ENG, 'EQ-SELF');
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(EquivalenceServiceError);
      expect(
        (err as EquivalenceServiceError).diagnostics.some((d) => d.code === 'EQ-E003'),
      ).toBe(true);
    }
    expect((await eq.listRuns()).total).toBe(0);
  }, 120000);
});
