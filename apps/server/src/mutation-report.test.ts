// Integration báo cáo + gói mutation (P6.3.12 Q3=A
// docs/plans/P6.3.12.md) trên crusher thật: run mẫu 6 → phân loại
// equivalent → báo cáo HTML/XLSX/JSON hai score → gói ZIP verify
// không DB đạt; witness không đóng gói được.
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { verifyFatPackage } from '@vcs/report';
import { AuthLite, generateRoleToken, type AuthContext } from './auth.js';
import { resolveServerConfig } from './config.js';
import { ProjectSession } from './project-session.js';

const CRUSHER = join(
  fileURLToPath(new URL('../../..', import.meta.url)),
  'examples',
  'crusher-sequence',
);
const ENG: AuthContext = { actor: 'eng', role: 'engineer', via: 'localhost' };

const sessions: ProjectSession[] = [];
const dirs: string[] = [];

afterEach(async () => {
  for (const s of sessions.splice(0)) await s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('báo cáo + gói mutation', () => {
  it(
    'run mẫu 6 → HTML/XLSX/JSON hai score → gói ZIP verify đạt',
    { timeout: 240_000 },
    async () => {
      const dir = mkdtempSync(join(tmpdir(), 'vcs-mut-rpt-'));
      dirs.push(dir);
      const projectDir = join(dir, 'crusher-sequence');
      cpSync(CRUSHER, projectDir, { recursive: true });
      rmSync(join(projectDir, '.vcs'), { recursive: true, force: true });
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

      const run = await session.mutation.runMutation(ENG, {
        sample: 6,
        seed: 1,
        workers: 3,
      });
      session.mutation.classify(ENG, run.id, {
        mutantId: 'M-ORD-OB1-64-1',
        kind: 'equivalent',
        reason: 'Hoán đổi 2 gán output độc lập',
      });

      const actor = { actor: 'eng', role: 'engineer' as const };
      const html = await session.reports.build(
        { kind: 'mutation', format: 'html', sourceId: run.id },
        actor,
      );
      const htmlText = html.bytes.toString('utf8');
      expect(htmlText).toContain('M-ORD-OB1-64-1');
      expect(htmlText).toContain('80');
      expect(html.draft).toBe(false);

      const xlsx = await session.reports.build(
        { kind: 'mutation', format: 'xlsx', sourceId: run.id },
        actor,
      );
      expect(xlsx.bytes.length).toBeGreaterThan(1000);

      const json = await session.reports.build(
        { kind: 'mutation', format: 'json', sourceId: run.id },
        actor,
      );
      expect(json.bytes.toString('utf8')).toContain('mutation');

      await expect(
        session.reports.buildMutationPackage(run.id, {}, {
          actor: 'wit',
          role: 'witness',
        }),
      ).rejects.toThrow(/RPT-E005/);

      const pkg = await session.reports.buildMutationPackage(run.id, {}, actor);
      expect(pkg.draft).toBe(false);
      expect(pkg.filename).toContain('vcs-mutation-package-');
      const verified = await verifyFatPackage(pkg.bytes);
      expect(verified.exitCode).toBe(0);
      expect(verified.sessionId).toBe(run.id);

      const history = session.reports.history();
      expect(history.some((h) => h.action === 'mutation.package.built')).toBe(true);
    },
  );
});
