// Integration báo cáo + gói equivalence (P6.3.11 Q3=A
// docs/plans/P6.3.11.md): HTML/XLSX/JSON/JUnit từ run thật, gói
// ZIP bản chính/DRAFT + verify không DB, sai kind, ma trận vai.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { verifyFatPackage } from '@vcs/report';
import { AuthLite, generateRoleToken, type AuthContext } from './auth.js';
import { resolveServerConfig } from './config.js';
import { ProjectSession } from './project-session.js';
import { ReportServiceError } from './report-service.js';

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

describe('báo cáo + gói equivalence (Q3)', () => {
  it('run identical → HTML/XLSX/JSON/JUnit + gói bản chính verify đạt; sửa logic → DRAFT', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-eq-report-'));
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
    const started = session.recordings.start(ENG, 'eq-report');
    expect(session.service.tagWrite('ESTOP_OK', true).ok).toBe(true);
    expect(session.service.tagWrite('STOP_FN01', true).ok).toBe(true);
    expect(session.service.tagWrite('START_FN01', true).ok).toBe(true);
    expect(session.service.step(30).ok).toBe(true);
    await session.recordings.stop(ENG);
    mkdirSync(join(projectDir, 'verify', 'equivalence'), { recursive: true });
    writeFileSync(
      join(projectDir, 'verify', 'equivalence', 'EQ-REPORT.yaml'),
      [
        'id: EQ-REPORT',
        `reference: { kind: recording-trace, recording: ${started.id} }`,
        'candidate: { kind: controller, controller: PLC1 }',
        `inputs: { mode: openLoop, source: { recording: ${started.id} } }`,
        "compare: { tags: ['FN01_RUN_CMD', 'FAULT_FN01'] }",
        '',
      ].join('\n'),
      'utf8',
    );
    const detail = await session.equivalence.runDefinition(ENG, 'EQ-REPORT');
    expect(detail.effectiveVerdict).toBe('pass');

    const eng = { actor: 'eng', role: 'engineer' as const };
    const wit = { actor: 'wit', role: 'witness' as const };
    const tra = { actor: 'tra', role: 'trainee' as const };
    for (const format of ['html', 'xlsx', 'json', 'junit'] as const) {
      const built = await session.reports.build(
        { kind: 'equivalence', format, sourceId: detail.id },
        eng,
      );
      expect(built.draft).toBe(false);
      expect(built.size).toBeGreaterThan(0);
      expect(built.artifactId).toBeDefined();
      if (format === 'html') {
        expect(built.bytes.toString('utf8')).toContain('FN01_RUN_CMD');
        expect(built.bytes.toString('utf8')).toContain('100');
      }
      if (format === 'junit') {
        expect(built.bytes.toString('utf8')).toContain('FN01_RUN_CMD');
      }
    }
    // Witness preview được, sinh thật 403; trainee 403 mọi đường.
    const preview = await session.reports.build(
      { kind: 'equivalence', format: 'html', sourceId: detail.id, preview: true },
      wit,
    );
    expect(preview.html).toContain('FN01_RUN_CMD');
    await expect(
      session.reports.build({ kind: 'equivalence', format: 'html', sourceId: detail.id }, wit),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      session.reports.build(
        { kind: 'equivalence', format: 'html', sourceId: detail.id, preview: true },
        tra,
      ),
    ).rejects.toMatchObject({ status: 403 });
    // Sai kind: recording run id không phải equivalence run.
    await expect(
      session.reports.build(
        { kind: 'equivalence', format: 'html', sourceId: 'run-khong-co' },
        eng,
      ),
    ).rejects.toBeInstanceOf(ReportServiceError);

    const pkg = await session.reports.buildEquivalencePackage(detail.id, {}, eng);
    expect(pkg.draft).toBe(false);
    expect(pkg.filename).toContain('equivalence');
    const verified = await verifyFatPackage(pkg.bytes);
    expect(verified.exitCode).toBe(0);
    expect(verified.sessionId).toBe(detail.id);
    const viaService = await session.reports.verifyPackage(pkg.bytes, pkg.filename, wit);
    expect(viaService.ok).toBe(true);
    const downloaded = await session.reports.download(pkg.artifactId, wit);
    expect(downloaded.bytes.equals(pkg.bytes)).toBe(true);
    expect(session.reports.history().some((h) => h.action === 'equivalence.package.built')).toBe(true);

    // Sửa logic → verdict fail: bản chính chặn, DRAFT đóng dấu verify đạt.
    const ob1 = join(projectDir, 'plc', 'OB1.scl');
    writeFileSync(
      ob1,
      readFileSync(ob1, 'utf8').replace('#mFn01 := "ESTOP_OK";', '#mFn01 := NOT "ESTOP_OK";'),
      'utf8',
    );
    const failed = await session.equivalence.runDefinition(ENG, 'EQ-REPORT');
    expect(failed.effectiveVerdict).toBe('fail');
    await expect(
      session.reports.buildEquivalencePackage(failed.id, {}, eng),
    ).rejects.toMatchObject({ status: 422 });
    const draftPkg = await session.reports.buildEquivalencePackage(
      failed.id,
      { draft: true },
      eng,
    );
    expect(draftPkg.draft).toBe(true);
    expect(draftPkg.filename).toContain('DRAFT');
    const draftVerified = await verifyFatPackage(draftPkg.bytes);
    expect(draftVerified.exitCode).toBe(0);
    expect(draftVerified.draft).toBe(true);
    const draftReport = await session.reports.build(
      { kind: 'equivalence', format: 'html', sourceId: failed.id },
      eng,
    );
    expect(draftReport.draft).toBe(true);
  }, 180000);
});
