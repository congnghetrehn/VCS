// Integration ReportService (P6.3.9 Q1–Q3, docs/plans/P6.3.9.md)
// trên bản sao crusher thật: phiên FAT signed (manual witness +
// measure + evidence) → báo cáo FAT/run/coverage/design-review/
// consistency/traceability, loại chưa có dữ liệu báo tường minh,
// PDF không Chromium từ chối RPT-E004, đóng gói bản chính/DRAFT +
// verify đạt/lệch, ma trận vai, artifact/audit/lịch sử, restart
// còn tải được. Fixture tổng hợp (X-009 chưa mẫu thật).
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import * as yauzl from 'yauzl';
import * as yazl from 'yazl';
import { ArtifactStore, StoreRepo, openStore, type RunStore } from '@vcs/store';
import { ConsistencyService } from './consistency-service.js';
import { DesignReviewService } from './design-review-service.js';
import { FatService } from './fat-service.js';
import { FileService } from './files.js';
import { ReportService } from './report-service.js';
import { RunStoreService } from './run-store-service.js';
import { SourceService } from './source-service.js';
import { VerifyService } from './verify-service.js';

const dirs: string[] = [];
const stores: RunStore[] = [];
const ENG = { actor: 'eng', role: 'engineer' as const };
const WIT = { actor: 'wit', role: 'witness' as const };
const INS = { actor: 'ins', role: 'instructor' as const };
const TRA = { actor: 'tra', role: 'trainee' as const };

interface Setup {
  dir: string;
  store: RunStore;
  repo: StoreRepo;
  artifacts: ArtifactStore;
  fat: FatService;
  reports: ReportService;
  baseline: RunStoreService['baseline'];
}

function write(dir: string, rel: string, content: string): void {
  const abs = join(dir, ...rel.split('/'));
  mkdirSync(join(abs, '..'), { recursive: true });
  writeFileSync(abs, content, 'utf8');
}

function makeServices(dir: string, store: RunStore): Omit<Setup, 'dir' | 'store'> {
  const repo = new StoreRepo(store.driver);
  const artifacts = new ArtifactStore(store, repo);
  const verify = new VerifyService(dir);
  const runStore = new RunStoreService(dir, repo, artifacts, verify);
  const fat = new FatService(dir, {
    repo,
    artifacts,
    files: new FileService(dir),
    baseline: runStore.baseline,
    verify,
    sources: new SourceService(dir),
  });
  const reports = new ReportService(dir, {
    repo,
    artifacts,
    fat,
    verify,
    designReview: new DesignReviewService(dir),
    consistency: new ConsistencyService(dir),
    chromiumPath: '/nonexistent/chromium-p639',
  });
  return { repo, artifacts, fat, reports, baseline: runStore.baseline };
}

function setup(): Setup {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-report-'));
  dirs.push(dir);
  cpSync(join(process.cwd(), 'examples', 'crusher-sequence'), dir, { recursive: true });
  write(dir, 'tests/requirements.yaml', 'requirements:\n  - id: CE-001\n    title: C&E AF01\n  - id: REQ-9\n    title: Chưa phủ\n');
  write(dir, 'verify/sets.yaml', 'schemaVersion: 1\nsets:\n  - id: fat\n    tagsAny: [ce]\n');
  write(dir, 'verify/verify.yaml', 'schemaVersion: 1\ncoverage:\n  thresholds: {}\n  gate:\n    mode: warn\n');
  // Mẫu dự án trước baseline (đổi sau baseline = dirty phiên).
  write(
    dir,
    'reports/template.yaml',
    'documentNumber: FAT-CRUSHER-001\nrevision: "2"\nlanguage: bilingual\npaper: A4\nlogoText: VCS Test\n',
  );
  const store = openStore(dir);
  stores.push(store);
  return { dir, store, ...makeServices(dir, store) };
}

afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const PROCEDURE = {
  kind: 'fat',
  id: 'FAT-RPT',
  version: 1,
  title: 'FAT report (fixture tổng hợp)',
  sections: [
    {
      id: '1',
      title: 'Phần cứng',
      steps: [
        {
          id: '1.1',
          kind: 'manual',
          title: 'Kiểm tra CPU',
          witnessRequired: true,
          evidenceRequired: true,
          requirement: ['CE-001'],
        },
        {
          id: '1.2',
          kind: 'measure',
          title: 'Điện áp nguồn',
          quantity: 'voltage',
          unit: 'V',
          min: 22.8,
          max: 25.2,
        },
      ],
    },
  ],
};

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('p639-evidence'),
]);

async function signedSession(s: Setup): Promise<string> {
  s.fat.saveProcedure(PROCEDURE, null, ENG);
  const hash = s.baseline.scan().definitionHash;
  s.repo.insertRun({
    id: 'run-gate-rpt', kind: 'test', started: '2026-12-22T09:00:00.000Z',
    status: 'running', actor: 'eng', role: 'engineer', source: 'live',
    selection: { baseline: { state: 'noBaseline', definitionHash: hash } },
  });
  s.repo.closeRun(
    'run-gate-rpt',
    {
      ended: '2026-12-22T09:01:00.000Z', status: 'done', gateVerdict: 'pass',
      projectHash: 'ph-crusher', resultsHash: 'a'.repeat(64),
      summary: { total: 1, pass: 1, fail: 0, error: 0, skip: 0, unbound: 0, notRun: 0, simMs: 1, wallMs: 1 },
    },
    [{ runId: 'run-gate-rpt', testId: 'SMOKE-1', status: 'PASS', simMs: 10, hash: 'b'.repeat(64) }],
  );
  const created = await s.baseline.create({ label: 'B-RPT-1' }, ENG);
  const session = await s.fat.createSession(
    { procedureId: 'FAT-RPT', baselineId: created.id },
    ENG,
  );
  await s.fat.transitionSession(session.id, 'running', ENG);
  await s.fat.writeResult(
    session.id,
    {
      stepId: '1.1',
      status: 'pass',
      evidence: [{ name: 'cpu.png', mime: 'image/png', contentBase64: PNG.toString('base64') }],
    },
    ENG,
  );
  await s.fat.writeResult(session.id, { stepId: '1.2', value: 24.1, unit: 'V' }, ENG);
  await s.fat.confirmWitness(session.id, { stepId: '1.1' }, WIT);
  await s.fat.completeSession(session.id, ENG);
  await s.fat.signSession(session.id, { name: 'Tiến' }, ENG);
  const signed = await s.fat.signSession(session.id, { name: 'Lan' }, WIT);
  expect(signed.signed).toBe(true);
  return session.id;
}

describe('ReportService P6.3.9 (Q1–Q3)', () => {
  it('templates + báo cáo FAT signed đủ mục + artifact/audit/lịch sử', async () => {
    const s = setup();
    const sessionId = await signedSession(s);
    const templates = await s.reports.templates();
    expect(templates.template).toMatchObject({
      source: 'reports/template.yaml',
      documentNumber: 'FAT-CRUSHER-001',
      revision: '2',
    });
    expect(templates.kinds.find((k) => k.kind === 'loopcheck')?.available).toBe(true);
    expect(templates.sessions.some((x) => x.id === sessionId)).toBe(true);

    const preview = await s.reports.build(
      { kind: 'fat', format: 'html', sourceId: sessionId, preview: true },
      WIT,
    );
    expect(preview.html).toContain('FAT-CRUSHER-001');
    expect(preview.html).toContain('Kiểm tra CPU');
    expect(preview.html).toContain('24.1');
    expect(preview.html).toContain('data:image/png;base64,');
    expect(preview.html).toContain('không phải chữ ký PKI pháp lý');
    expect(preview.html).toContain('Ký tay');
    expect(preview.draft).toBe(false);
    expect(preview.artifactId).toBeUndefined();

    const built = await s.reports.build(
      { kind: 'fat', format: 'xlsx', sourceId: sessionId },
      ENG,
    );
    expect(built.artifactId).toMatch(/^[0-9a-f]{64}$/);
    expect(built.bytes.subarray(0, 2).toString('latin1')).toBe('PK');
    const download = await s.reports.download(built.artifactId as string, INS);
    expect(download.bytes.equals(built.bytes)).toBe(true);
    expect(s.reports.history().some((h) => h.action === 'report.built')).toBe(true);
  }, 60_000);

  it('run/coverage/design/consistency/traceability thật; loại chưa có báo tường minh', async () => {
    const s = setup();
    await signedSession(s);
    for (const kind of ['run', 'coverage', 'design-review', 'consistency', 'traceability'] as const) {
      const built = await s.reports.build(
        {
          kind,
          format: 'json',
          ...(kind === 'run' ? { sourceId: 'run-gate-rpt' } : {}),
          preview: true,
        },
        ENG,
      );
      const parsed = JSON.parse(built.bytes.toString('utf8')) as {
        document: { kind: string; summary: unknown[] };
      };
      expect(parsed.document.kind).toBe(kind);
      expect(parsed.document.summary.length).toBeGreaterThan(0);
    }
    const trace = await s.reports.build(
      { kind: 'traceability', format: 'html', preview: true },
      ENG,
    );
    expect(trace.html).toContain('CE-001');
    expect(trace.html).toContain('REQ-9');
    await expect(
      s.reports.build({ kind: 'loopcheck', format: 'html', preview: true }, ENG),
    ).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'RPT-E002' })] });
    // P6.3.11: equivalence mở thật — thiếu sourceId là RPT-E002;
    // calibration chưa tới phase vẫn RPT-W001 không báo cáo giả.
    await expect(
      s.reports.build({ kind: 'equivalence', format: 'html', preview: true }, ENG),
    ).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'RPT-E002' })] });
    await expect(
      s.reports.build({ kind: 'calibration', format: 'html', preview: true }, ENG),
    ).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'RPT-W001' })] });
  }, 60_000);

  it('PDF không Chromium: RPT-E004 + hướng dẫn Ctrl+P, không PDF giả', async () => {
    const s = setup();
    const sessionId = await signedSession(s);
    expect(s.reports.pdfStatus().available).toBe(false);
    await expect(
      s.reports.build({ kind: 'fat', format: 'pdf', sourceId: sessionId }, ENG),
    ).rejects.toMatchObject({
      status: 422,
      diagnostics: [expect.objectContaining({ code: 'RPT-E004' })],
    });
  }, 60_000);

  it('đóng gói bản chính + verify đạt/lệch; DRAFT khi chưa complete; vai', async () => {
    const s = setup();
    const sessionId = await signedSession(s);
    await expect(
      s.reports.buildPackage(sessionId, {}, WIT),
    ).rejects.toMatchObject({ status: 403 });
    const pkg = await s.reports.buildPackage(sessionId, {}, ENG);
    expect(pkg.draft).toBe(false);
    expect(pkg.filename).toContain(sessionId);
    const ok = await s.reports.verifyPackage(pkg.bytes, pkg.filename, WIT);
    expect(ok).toMatchObject({ exitCode: 0, ok: true, sessionId });
    // Sửa 1 byte trong entry report.html (rezip) → verify báo đúng tệp.
    const entries = await new Promise<Map<string, Buffer>>((resolvePromise, reject) => {
      yauzl.fromBuffer(pkg.bytes, { lazyEntries: true }, (err, zf) => {
        if (err) { reject(err); return; }
        const out = new Map<string, Buffer>();
        zf.on('entry', (entry: yauzl.Entry) => {
          zf.openReadStream(entry, (e2, stream) => {
            if (e2) { reject(e2); return; }
            const chunks: Buffer[] = [];
            stream.on('data', (c: Buffer) => { chunks.push(c); });
            stream.on('end', () => {
              out.set(entry.fileName, Buffer.concat(chunks));
              zf.readEntry();
            });
          });
        });
        zf.on('end', () => { resolvePromise(out); });
        zf.readEntry();
      });
    });
    const report = Buffer.from(entries.get('report.html') as Buffer);
    report[20] = (report[20] as number) ^ 0xff;
    entries.set('report.html', report);
    const zip = new yazl.ZipFile();
    for (const path of [...entries.keys()].sort()) {
      zip.addBuffer(entries.get(path) as Buffer, path, { compress: true, compressionLevel: 9 });
    }
    zip.end();
    const chunks: Buffer[] = [];
    for await (const chunk of zip.outputStream) chunks.push(chunk as Buffer);
    const bad = await s.reports.verifyPackage(Buffer.concat(chunks), pkg.filename, ENG);
    expect(bad.exitCode).toBe(2);
    expect(bad.items.find((i) => i.path === 'report.html')?.status).toBe('mismatch');
    await expect(s.reports.verifyPackage(pkg.bytes, pkg.filename, INS)).rejects.toMatchObject({
      status: 403,
    });
    expect(s.reports.history().some((h) => h.action === 'fat.package.built')).toBe(true);
    expect(s.reports.history().some((h) => h.action === 'package.verified')).toBe(true);

    // Phiên mới chưa complete: bản chính chặn, DRAFT đóng dấu.
    const draftSession = await s.fat.createSession({ procedureId: 'FAT-RPT' }, ENG);
    await expect(s.reports.buildPackage(draftSession.id, {}, ENG)).rejects.toMatchObject({
      diagnostics: [expect.objectContaining({ code: 'PKG-E002' })],
    });
    const draftPkg = await s.reports.buildPackage(draftSession.id, { draft: true }, ENG);
    expect(draftPkg.draft).toBe(true);
    expect(draftPkg.filename).toContain('DRAFT');
    const draftVerify = await s.reports.verifyPackage(draftPkg.bytes, draftPkg.filename, ENG);
    expect(draftVerify).toMatchObject({ exitCode: 0, draft: true });
  }, 60_000);

  it('ma trận vai sinh/xem/tải + restart còn tải artifact/gói', async () => {
    const s = setup();
    const sessionId = await signedSession(s);
    await expect(
      s.reports.build({ kind: 'fat', format: 'html', sourceId: sessionId, preview: true }, TRA),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      s.reports.build({ kind: 'fat', format: 'html', sourceId: sessionId }, WIT),
    ).rejects.toMatchObject({ status: 403 });
    const built = await s.reports.build({ kind: 'fat', format: 'html', sourceId: sessionId }, ENG);
    const pkg = await s.reports.buildPackage(sessionId, {}, ENG);

    // Restart: đóng store, mở lại cùng thư mục, tải artifact cũ.
    s.store.close();
    stores.splice(stores.indexOf(s.store), 1);
    const store2 = openStore(s.dir);
    stores.push(store2);
    const again = makeServices(s.dir, store2);
    const dl = await again.reports.download(built.artifactId as string, WIT);
    expect(dl.bytes.equals(built.bytes)).toBe(true);
    const pkgDl = await again.reports.download(pkg.artifactId, INS);
    expect(pkgDl.bytes.equals(pkg.bytes)).toBe(true);
    expect(again.reports.history().length).toBeGreaterThan(0);
  }, 60_000);
});


describe('ReportService loopcheck P6.3.10 (Q3)', () => {
  it('báo cáo loopcheck HTML/XLSX/JSON + sai kind chặn + gói DRAFT manifest loopcheck verify đạt', async () => {
    const s = setup();
    const preview = s.fat.loopGeneratePreview(
      { procedureId: 'LOOP-RPT', title: 'Loop crusher', kind: 'loopcheck' },
      ENG,
    );
    s.fat.loopGenerateCommit(preview.token, null, ENG);
    const hash = s.baseline.scan().definitionHash;
    s.repo.insertRun({
      id: 'run-gate-loop', kind: 'test', started: '2026-12-22T09:00:00.000Z',
      status: 'running', actor: 'eng', role: 'engineer', source: 'live',
      selection: { baseline: { state: 'noBaseline', definitionHash: hash } },
    });
    s.repo.closeRun(
      'run-gate-loop',
      {
        ended: '2026-12-22T09:01:00.000Z', status: 'done', gateVerdict: 'pass',
        projectHash: 'ph-crusher', resultsHash: 'a'.repeat(64),
        summary: { total: 1, pass: 1, fail: 0, error: 0, skip: 0, unbound: 0, notRun: 0, simMs: 1, wallMs: 1 },
      },
      [{ runId: 'run-gate-loop', testId: 'SMOKE-1', status: 'PASS', simMs: 10, hash: 'b'.repeat(64) }],
    );
    const created = await s.baseline.create({ label: 'B-LOOP-1' }, ENG);
    const session = await s.fat.createSession(
      { procedureId: 'LOOP-RPT', baselineId: created.id },
      ENG,
    );
    await s.fat.transitionSession(session.id, 'running', ENG);
    const detail = await s.fat.sessionDetail(session.id);
    const snapshot = detail.snapshot as {
      steps: Array<{ id: string; loop?: { tag: string } }>;
    };
    const ct01 = snapshot.steps.find((step) => step.loop?.tag === 'CT01');
    expect(ct01).toBeDefined();
    await s.fat.writeLoopResult(
      session.id,
      ct01?.id as string,
      {
        points: [
          { pointId: 'pct0', measured: 0, unit: 'A', provenance: 'manual-entry' },
          { pointId: 'pct50', measured: 101, unit: 'A', provenance: 'manual-entry' },
          { pointId: 'pct100', measured: 200, unit: 'A', provenance: 'manual-entry' },
        ],
      },
      ENG,
    );

    const html = await s.reports.build(
      { kind: 'loopcheck', format: 'html', sourceId: session.id, preview: true },
      WIT,
    );
    expect(html.draft).toBe(true);
    expect(html.html).toContain('CT01');
    expect(html.html).toContain('13824');
    expect(html.html).toContain('manual-entry');
    expect(html.html).toContain('UNBOUND');
    expect(html.html).toContain('không tự force DO/AO');

    const xlsx = await s.reports.build(
      { kind: 'loopcheck', format: 'xlsx', sourceId: session.id, preview: true },
      ENG,
    );
    expect(xlsx.bytes.subarray(0, 2).toString('latin1')).toBe('PK');
    const json = await s.reports.build(
      { kind: 'loopcheck', format: 'json', sourceId: session.id, preview: true },
      ENG,
    );
    const parsed = JSON.parse(json.bytes.toString('utf8')) as {
      document: {
        kind: string;
        sections: Array<{
          id: string;
          tables?: Array<{ id: string; rows: Array<Record<string, unknown>> }>;
        }>;
      };
    };
    expect(parsed.document.kind).toBe('loopcheck');
    expect(parsed.document.sections.some((section) => section.id === 'loopcheck')).toBe(true);
    const pointRows = parsed.document.sections
      .find((section) => section.id === 'loopcheck')?.tables
      ?.find((table) => table.id === 'loop-points')?.rows ?? [];
    const ctRows = pointRows.filter((row) => row['tag'] === 'CT01');
    expect(ctRows.map((row) => row['conclusion'])).toEqual(['pass', 'pass', 'pass']);

    await expect(
      s.reports.build({ kind: 'fat', format: 'html', sourceId: session.id, preview: true }, ENG),
    ).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'RPT-E002' })] });
    await expect(
      s.reports.build({ kind: 'sat', format: 'html', sourceId: session.id, preview: true }, ENG),
    ).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'RPT-E002' })] });

    await expect(s.reports.buildPackage(session.id, {}, ENG)).rejects.toMatchObject({
      diagnostics: [expect.objectContaining({ code: 'PKG-E002' })],
    });
    const pkg = await s.reports.buildPackage(session.id, { draft: true }, ENG);
    expect(pkg.filename).toContain('vcs-loopcheck-package-');
    expect(pkg.draft).toBe(true);
    const verified = await s.reports.verifyPackage(pkg.bytes, pkg.filename, WIT);
    expect(verified.exitCode).toBe(0);
    expect(verified.draft).toBe(true);
  }, 60_000);
});
