// Integration MutationService (P6.3.12 Q1/Q2=A
// docs/plans/P6.3.12.md) trên bản sao crusher-sequence thật: liệt
// kê 155 mutant, chạy mẫu 6 seed 1 qua worker CLI process riêng
// (bản sao tạm), hai score + mẫu số, phân loại alive-only +
// supersedes + restart còn nguyên, trend thật, vai, baseline fail
// dừng MUT-E003, hủy sạch không rác tạm.
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthLite, generateRoleToken, type AuthContext } from './auth.js';
import { resolveServerConfig } from './config.js';
import { MutationService, MutationServiceError } from './mutation-service.js';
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

async function openCrusher(): Promise<{ session: ProjectSession; dir: string }> {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-mut-'));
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

function serviceOf(session: ProjectSession): MutationService {
  return new MutationService(session.dir, {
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

function mutantTmpDirs(projectDir: string): string[] {
  try {
    return readdirSync(join(projectDir, '.vcs', 'mutation-tmp'));
  } catch {
    return [];
  }
}

describe('MutationService crusher (Q1/Q2)', () => {
  it(
    'liệt kê 155, mẫu 6 seed 1 hai score, phân loại alive + supersedes, trend, vai',
    { timeout: 240_000 },
    async () => {
      const { session, dir } = await openCrusher();
      const mut = serviceOf(session);

      const list = await mut.listMutants();
      expect(list.total).toBe(155);
      expect(list.byOperator['M-ORD']).toBe(47);
      expect(list.controllers).toEqual([
        { id: 'PLC1', mode: 'builtin', vendor: 'siemens', mutatable: true },
      ]);
      expect(list.diagnostics).toEqual([]);

      // Vai: witness/trainee không chạy/phân loại được.
      await expect(mut.runMutation(WIT, { sample: 6, seed: 1 })).rejects.toMatchObject({
        status: 403,
      });
      expect(() => mut.classify(TRA, 'x', { mutantId: 'y', kind: 'equivalent', reason: 'abc' }))
        .toThrow(MutationServiceError);

      const before = mutantTmpDirs(dir);
      const run = await mut.runMutation(ENG, { sample: 6, seed: 1, workers: 3 });
      expect(run.status).toBe('done');
      // Mẫu seed 1 khóa bởi lõi sampleMutants (khớp CLI cũ).
      expect(run.results.map((r) => r.id)).toEqual([
        'M-NEG-FB_Motor-39-1',
        'M-DEL-FB_Motor-40-1',
        'M-ANDOR-OB1-33-2',
        'M-ORD-OB1-64-1',
        'M-CONST-OB1-24-1',
        'M-NEG-FB_Motor-26-1',
      ]);
      // Hai mutant sống đã biết (docs/mutation-notes.md): ORD-64
      // equivalent, CONST-24 thiếu test; còn lại bị giết.
      const byId = new Map(run.results.map((r) => [r.id, r.status]));
      expect(byId.get('M-ORD-OB1-64-1')).toBe('alive');
      expect(byId.get('M-CONST-OB1-24-1')).toBe('alive');
      expect(run.score?.killed).toBe(4);
      expect(run.score?.alive).toBe(2);
      expect(run.score?.rawDenominator).toBe(6);
      expect(run.score?.rawScorePercent).toBeCloseTo(66.666, 2);
      expect(run.score?.classifiedDenominator).toBe(6);
      expect(run.baseline?.total).toBeGreaterThan(0);
      expect(run.baseline?.failed).toBe(0);
      // Worker bản sao tạm đã dọn sạch.
      expect(mutantTmpDirs(dir)).toEqual(before);

      // Phân loại mutant killed bị từ chối MUT-E005.
      expect(() =>
        mut.classify(ENG, run.id, {
          mutantId: 'M-NEG-FB_Motor-39-1',
          kind: 'equivalent',
          reason: 'thử phân loại sai',
        }),
      ).toThrow(/MUT-E005/);

      const classified = mut.classify(ENG, run.id, {
        mutantId: 'M-ORD-OB1-64-1',
        kind: 'equivalent',
        reason: 'Hoán đổi 2 gán output độc lập RUN_CMD/FAULT',
      });
      expect(classified.score?.equivalent).toBe(1);
      expect(classified.score?.classifiedDenominator).toBe(5);
      expect(classified.score?.classifiedScorePercent).toBeCloseTo(80, 5);
      expect(classified.score?.rawScorePercent).toBeCloseTo(66.666, 2);

      // Supersedes: đổi phân loại, lịch sử giữ cả hai bản.
      const reclassified = mut.classify(ENG, run.id, {
        mutantId: 'M-ORD-OB1-64-1',
        kind: 'accepted-risk',
        reason: 'Chấp nhận rủi ro tạm thời chờ G6.3',
      });
      expect(reclassified.score?.equivalent).toBe(0);
      expect(reclassified.score?.classifiedDenominator).toBe(6);
      expect(reclassified.classifications).toHaveLength(2);
      expect(reclassified.classifications.filter((c) => c.current)).toHaveLength(1);
      expect(
        reclassified.classifications.find((c) => c.current)?.kind,
      ).toBe('accepted-risk');

      // Trend thật từ DB.
      const trend = mut.trend();
      expect(trend.points).toHaveLength(1);
      expect(trend.latest?.runId).toBe(run.id);
      expect(trend.latest?.killed).toBe(4);
      expect(session.runStore.trend().mutation.latest?.runId).toBe(run.id);
      expect(session.runStore.dashboard().mutation.latest?.runId).toBe(run.id);

      // Restart session: run + phân loại còn nguyên.
      await session.close();
      sessions.splice(sessions.indexOf(session), 1);
      const reopened = await ProjectSession.open('crusher-sequence', session.dir, {
        auth: new AuthLite({ bindHost: '127.0.0.1', tokenHashes: {} }),
        config: resolveServerConfig({ port: 0 }),
        noComms: true,
      });
      sessions.push(reopened);
      const again = serviceOf(reopened).getRun(run.id);
      expect(again.results).toHaveLength(6);
      expect(again.classifications).toHaveLength(2);
      expect(again.score?.classifiedDenominator).toBe(6);
    },
  );

  it(
    'baseline đỏ dừng MUT-E003, không chạy mutant; external hiện rõ không mutate',
    { timeout: 240_000 },
    async () => {
      const { session, dir } = await openCrusher();
      // Thêm controller external vào fixture: hiện rõ mutatable=false.
      const yamlPath = join(dir, 'vcs.project.yaml');
      const yaml = readFileSync(yamlPath, 'utf8');
      writeFileSync(
        yamlPath,
        yaml.replace(
          'controllers:',
          'controllers:' + String.fromCharCode(10) + '  - id: EXT1' + String.fromCharCode(10) + '    mode: external' + String.fromCharCode(10) + '    adapter: opcua' + String.fromCharCode(10) + '    endpoint: opc.tcp://127.0.0.1:4840',
        ),
        'utf8',
      );
      const mut = serviceOf(session);
      const list = await mut.listMutants();
      expect(list.controllers.find((c) => c.id === 'EXT1')?.mutatable).toBe(false);
      expect(list.diagnostics.some((d) => d.code === 'MUT-W001')).toBe(true);
      expect(list.total).toBe(155);

      // Làm baseline đỏ: đảo interlock ESTOP trong OB1.
      const ob1 = join(dir, 'plc', 'OB1.scl');
      const src = readFileSync(ob1, 'utf8');
      writeFileSync(ob1, src.replace('"ESTOP_OK"', 'NOT "ESTOP_OK"'), 'utf8');
      await expect(
        mut.runMutation(ENG, { sample: 4, seed: 1, workers: 2 }),
      ).rejects.toThrow(/MUT-E003/);
      const runs = mut.listRuns();
      expect(runs.items).toHaveLength(1);
      expect(runs.items[0]?.status).toBe('error');
      expect(mut.getRun(runs.items[0]?.id ?? '').results).toEqual([]);
    },
  );

  it(
    'sample yêu cầu lớn hơn pool: sample hiệu dụng = pool, requestedSample giữ gốc',
    { timeout: 240_000 },
    async () => {
      const { session } = await openCrusher();
      const mut = serviceOf(session);
      // M-EDGE pool crusher = 1 mutant; yêu cầu 10 → chạy thật 1.
      const run = await mut.runMutation(ENG, {
        sample: 10,
        seed: 1,
        operators: ['M-EDGE'],
        workers: 1,
      });
      expect(run.status).toBe('done');
      expect(run.results).toHaveLength(1);
      expect(run.sample).toBe(1);
      expect(run.score?.sample).toBe(1);
      const selection = run.selection as {
        mutation: { sample: number; requestedSample: number; sampleIds: string[] };
      };
      expect(selection.mutation.sample).toBe(1);
      expect(selection.mutation.requestedSample).toBe(10);
      expect(selection.mutation.sampleIds).toHaveLength(1);
      expect(mut.trend().latest?.sample).toBe(1);
    },
  );

  it(
    'hủy giữa chừng: run cancelled, kết quả đã ghi giữ, không rác tạm',
    { timeout: 240_000 },
    async () => {
      const { session, dir } = await openCrusher();
      const mut = serviceOf(session);
      const before = mutantTmpDirs(dir);
      const submitted = mut.submitRun(ENG, { sample: 60, seed: 1, workers: 2 });
      // Chờ run xuất hiện rồi hủy qua service.
      let runId: string | undefined;
      for (let i = 0; i < 200 && runId === undefined; i += 1) {
        runId = mut.listRuns().items.find((r) => r.status === 'running')?.id;
        if (runId === undefined) {
          await new Promise((r) => setTimeout(r, 250));
        }
      }
      expect(runId).toBeDefined();
      const cancelled = mut.cancelRun(ENG, runId ?? '');
      expect(cancelled.cancelling).toBe(true);
      const job = await session.jobs.waitFor(submitted.id, 120_000);
      expect(['cancelled', 'error']).toContain(job?.state);
      const run = mut.getRun(runId ?? '');
      expect(run.status).toBe('cancelled');
      expect(mutantTmpDirs(dir)).toEqual(before);
    },
  );
});
