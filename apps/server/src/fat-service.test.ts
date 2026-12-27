// Integration FatService (P6.3.7 Q1–Q3, docs/plans/P6.3.7.md) trên
// bản sao crusher-sequence thật: procedure treo chặn lưu, snapshot bất
// biến, baseline khóa/cây sạch ready, dirty chặn ghi, auto run đúng
// baseline, Fail bắt buộc punch, evidence, deviation, import Excel
// staging, restart còn đúng. Fixture tổng hợp (X-009 chưa mẫu thật).
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it } from 'vitest';
import { ArtifactStore, StoreRepo, openStore, type RunStore } from '@vcs/store';
import { BaselineService } from './baseline-service.js';
import type { FatServiceError } from './fat-service.js';
import { FatService } from './fat-service.js';
import { FileService } from './files.js';
import { SourceService } from './source-service.js';
import { VerifyService } from './verify-service.js';

const dirs: string[] = [];
const stores: RunStore[] = [];
const ENG = { actor: 'eng', role: 'engineer' as const };
const ENG2 = { actor: 'eng2', role: 'engineer' as const };
const WIT = { actor: 'wit', role: 'witness' as const };

interface Setup {
  dir: string;
  store: RunStore;
  repo: StoreRepo;
  fat: FatService;
  baseline: BaselineService;
}

function write(dir: string, rel: string, content: string): void {
  const abs = join(dir, ...rel.split('/'));
  mkdirSync(join(abs, '..'), { recursive: true });
  writeFileSync(abs, content, 'utf8');
}

function makeFat(dir: string, store: RunStore, repo: StoreRepo): { fat: FatService; baseline: BaselineService } {
  const artifacts = new ArtifactStore(store, repo);
  const baseline = new BaselineService(dir, repo, { artifacts });
  const fat = new FatService(dir, {
    repo,
    artifacts,
    files: new FileService(dir),
    baseline,
    verify: new VerifyService(dir),
    sources: new SourceService(dir),
  });
  return { fat, baseline };
}

function setup(): Setup {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-fat-'));
  dirs.push(dir);
  cpSync(join(process.cwd(), 'examples', 'crusher-sequence'), dir, { recursive: true });
  write(dir, 'tests/requirements.yaml', 'requirements:\n  - id: CE-001\n    title: C&E AF01\n  - id: FAT-1.1\n    title: Kiểm tra phần cứng\n');
  write(dir, 'verify/sets.yaml', 'schemaVersion: 1\nsets:\n  - id: fat\n    tagsAny: [ce]\n');
  write(dir, 'verify/verify.yaml', 'schemaVersion: 1\ncoverage:\n  thresholds: {}\n  gate:\n    mode: warn\n');
  const store = openStore(dir);
  stores.push(store);
  const repo = new StoreRepo(store.driver);
  const { fat, baseline } = makeFat(dir, store, repo);
  return { dir, store, repo, fat, baseline };
}

afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const PROCEDURE = {
  kind: 'fat',
  id: 'FAT-CRUSHER',
  version: 1,
  title: 'FAT crusher (fixture tổng hợp)',
  sections: [
    {
      id: '1',
      title: 'Phần cứng',
      steps: [
        { id: '1.1', kind: 'manual', title: 'Kiểm tra CPU', evidenceRequired: true, requirement: ['FAT-1.1'] },
        { id: '1.2', kind: 'measure', title: 'Điện áp nguồn', quantity: 'voltage', unit: 'V', min: 22.8, max: 25.2 },
      ],
    },
    {
      id: '4',
      title: 'Interlock',
      steps: [
        { id: '4.1', kind: 'auto', title: 'C&E AF01', test: 'CE-001', requirement: ['CE-001'] },
        { id: '4.3', kind: 'gate', title: 'Không punch A mở', rule: 'punch.openA == 0' },
      ],
    },
  ],
};

/** Gate run pass + baseline khóa thật trên cây hiện tại. */
async function seedBaseline(s: Setup, label = 'B-FAT-1'): Promise<string> {
  const hash = s.baseline.scan().definitionHash;
  const runId = `run-gate-${label}`;
  s.repo.insertRun({
    id: runId, kind: 'test', started: '2026-12-21T09:00:00.000Z', status: 'running',
    actor: 'eng', role: 'engineer', source: 'live',
    selection: { baseline: { state: 'noBaseline', definitionHash: hash } },
  });
  s.repo.closeRun(runId, {
    ended: '2026-12-21T09:01:00.000Z', status: 'done', gateVerdict: 'pass',
    projectHash: 'ph-crusher',
    summary: { total: 1, pass: 1, fail: 0, error: 0, skip: 0, unbound: 0, notRun: 0, simMs: 1, wallMs: 1 },
  });
  const created = await s.baseline.create({ label }, ENG);
  return created.id;
}

function seedRun(s: Setup, id: string, baselineId: string | undefined, status: 'PASS' | 'FAIL'): void {
  s.repo.insertRun({
    id, kind: 'test', started: '2026-12-21T10:00:00.000Z', status: 'running',
    actor: 'eng', role: 'engineer', source: 'live',
    ...(baselineId !== undefined ? { baselineId } : {}),
  });
  s.repo.closeRun(
    id,
    {
      ended: '2026-12-21T10:01:00.000Z', status: 'done',
      summary: { total: 1, pass: status === 'PASS' ? 1 : 0, fail: status === 'FAIL' ? 1 : 0, error: 0, skip: 0, unbound: 0, notRun: 0, simMs: 1, wallMs: 1 },
    },
    [{ runId: id, testId: 'CE-001', status }],
  );
}

describe('FatService procedure (Q1)', () => {
  it('lưu/đọc/list; treo test/requirement chặn lưu FAT-E002/E004; version không tăng khi đổi nội dung FAT-E007', () => {
    const s = setup();
    const saved = s.fat.saveProcedure(PROCEDURE, null, ENG);
    expect(saved).toMatchObject({ id: 'FAT-CRUSHER', version: 1, stepCount: 4 });
    expect(s.fat.listProcedures()).toHaveLength(1);

    const dangling = structuredClone(PROCEDURE) as typeof PROCEDURE & {
      sections: Array<{ steps: Array<Record<string, unknown>> }>;
    };
    dangling.id = 'FAT-BAD';
    (dangling.sections[1]?.steps[0] as Record<string, unknown>)['test'] = 'NOPE-1';
    (dangling.sections[0]?.steps[0] as Record<string, unknown>)['requirement'] = ['XX-9'];
    let codes: string[] = [];
    try {
      s.fat.saveProcedure(dangling, null, ENG);
    } catch (err) {
      codes = (err as FatServiceError).diagnostics.map((d) => d.code);
    }
    expect(codes).toContain('FAT-E002');
    expect(codes).toContain('FAT-E004');

    const edited = { ...PROCEDURE, title: 'FAT crusher sửa' };
    expect(() => s.fat.saveProcedure(edited, saved.etag, ENG)).toThrow(/FAT-E007/);
    const v2 = s.fat.saveProcedure({ ...edited, version: 2 }, saved.etag, ENG);
    expect(v2.version).toBe(2);
  });

  it('import Excel staging preview→commit; mapping sai FAT-E006 không ghi procedure', async () => {
    const s = setup();
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('FAT');
    sheet.addRow(['Mục', 'Hạng mục', 'Hướng dẫn', 'Tiêu chí', 'Yêu cầu']);
    sheet.addRow(['1.1', 'Kiểm tra CPU', 'Xem firmware', 'Khớp phiếu', 'FAT-1.1']);
    sheet.addRow(['1.2', 'Kiểm tra nguồn', 'Đo điện áp', '24VDC', '']);
    const bytes = Buffer.from(await wb.xlsx.writeBuffer());
    const preview = await s.fat.importPreview(
      {
        filename: 'fat-mau.xlsx',
        contentBase64: bytes.toString('base64'),
        mapping: {
          columns: {
            stepId: 'Mục', title: 'Hạng mục', instruction: 'Hướng dẫn',
            acceptance: 'Tiêu chí', requirement: 'Yêu cầu',
          },
        },
        procedureId: 'FAT-IMPORT',
        title: 'FAT import (fixture tổng hợp)',
      },
      ENG,
    );
    expect(preview.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(preview.rowCount).toBe(2);
    expect(preview.yaml).toContain('FAT-IMPORT');
    const committed = s.fat.importCommit(preview.token, null, ENG);
    expect(committed.stepCount).toBe(2);

    const bad = await s.fat.importPreview(
      {
        filename: 'fat-mau.xlsx',
        contentBase64: bytes.toString('base64'),
        mapping: { columns: { stepId: 'KhôngCó', title: 'Hạng mục' } },
        procedureId: 'FAT-BAD-IMPORT',
        title: 'Bad',
      },
      ENG,
    );
    expect(bad.diagnostics.map((d) => d.code)).toContain('FAT-E006');
    expect(() => s.fat.getProcedure('FAT-BAD-IMPORT')).toThrow(/FAT-E007/);
  });
});

describe('FatService phiên/kết quả (Q2)', () => {
  it('snapshot bất biến, ready cần baseline khóa + sạch, dirty chặn ghi, auto/measure/evidence/Fail punch/deviation', async () => {
    const s = setup();
    s.fat.saveProcedure(PROCEDURE, null, ENG);
    const session = await s.fat.createSession({ procedureId: 'FAT-CRUSHER' }, ENG);
    expect(session.state).toBe('draft');
    expect(session.progress.total).toBe(4);

    // Chưa baseline → ready chặn FAT-E010
    await expect(s.fat.readySession(session.id, undefined, ENG)).rejects.toMatchObject({
      diagnostics: [{ code: 'FAT-E010' }],
    });

    const baselineId = await seedBaseline(s);
    const ready = await s.fat.readySession(session.id, baselineId, ENG);
    expect(ready.state).toBe('ready');
    await s.fat.transitionSession(session.id, 'running', ENG);

    // Snapshot bất biến: sửa procedure v2 sau tạo phiên không đổi snapshot
    const detailBefore = await s.fat.sessionDetail(session.id);
    const etag = s.fat.getProcedure('FAT-CRUSHER').etag;
    // (sửa file sẽ làm cây dirty — kiểm snapshot trước, khôi phục sau)
    s.fat.saveProcedure({ ...PROCEDURE, version: 2, title: 'Bản mới' }, etag, ENG);
    const detailAfter = await s.fat.sessionDetail(session.id);
    expect(JSON.stringify(detailAfter.snapshot)).toBe(JSON.stringify(detailBefore.snapshot));
    expect(detailAfter.invalidated).toBe(true);

    // Dirty → chặn ghi kết quả FAT-E011
    await expect(
      s.fat.writeResult(session.id, { stepId: '1.2', value: 24, unit: 'V' }, ENG),
    ).rejects.toMatchObject({ diagnostics: [{ code: 'FAT-E011' }] });

    // Khôi phục cây về baseline như git checkout: ghi lại đúng bytes v1
    // qua FileService (saveProcedure chặn giảm version là đúng luật).
    const { serializeProcedure } = await import('@vcs/fat');
    const etag2 = s.fat.getProcedure('FAT-CRUSHER').etag;
    new FileService(s.dir).write(
      'fat/procedures/FAT-CRUSHER.yaml',
      Buffer.from(serializeProcedure(PROCEDURE as never), 'utf8'),
      etag2,
    );
    expect((await s.fat.sessionDetail(session.id)).invalidated).toBe(false);

    // evidenceRequired pass thiếu evidence FAT-E014; có evidence pass
    await expect(
      s.fat.writeResult(session.id, { stepId: '1.1', status: 'pass' }, ENG),
    ).rejects.toMatchObject({ diagnostics: [{ code: 'FAT-E014' }] });
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64');
    const r11 = await s.fat.writeResult(
      session.id,
      { stepId: '1.1', status: 'pass', evidence: [{ name: 'cpu.png', mime: 'image/png', contentBase64: png }] },
      ENG,
    );
    expect(r11.status).toBe('pass');

    // measure hệ thống kết luận fail + bắt buộc punch
    await expect(
      s.fat.writeResult(session.id, { stepId: '1.2', value: 30, unit: 'V' }, ENG),
    ).rejects.toMatchObject({ diagnostics: [{ code: 'FAT-E015' }] });
    const r12 = await s.fat.writeResult(
      session.id,
      {
        stepId: '1.2', value: 30, unit: 'V',
        punch: { title: 'Điện áp nguồn cao', severity: 'A' },
      },
      ENG,
    );
    expect(r12.status).toBe('fail');
    expect(s.fat.listPunch({ severity: 'A' })).toHaveLength(1);

    // auto ghi tay chặn; run sai baseline chặn; run đúng baseline pass
    await expect(
      s.fat.writeResult(session.id, { stepId: '4.1', status: 'pass' }, ENG),
    ).rejects.toMatchObject({
      diagnostics: [expect.objectContaining({ code: 'FAT-E012' }), expect.objectContaining({ code: 'FAT-E012' })],
    });
    seedRun(s, 'run-sai-baseline', undefined, 'PASS');
    await expect(
      s.fat.writeResult(session.id, { stepId: '4.1', runId: 'run-sai-baseline' }, ENG),
    ).rejects.toMatchObject({ diagnostics: [{ code: 'FAT-E012' }] });
    seedRun(s, 'run-dung', baselineId, 'PASS');
    const r41 = await s.fat.writeResult(session.id, { stepId: '4.1', runId: 'run-dung' }, ENG);
    expect(r41.status).toBe('pass');

    // gate punch.openA == 0 → fail vì còn punch A mở (kèm punch B)
    const r43 = await s.fat.writeResult(
      session.id,
      { stepId: '4.3', punch: { title: 'Gate chưa đạt', severity: 'B' } },
      ENG,
    );
    expect(r43.status).toBe('fail');

    // deviation trên kết quả fail, người tạo không tự duyệt, eng2 duyệt
    const dev = s.fat.createDeviation(session.id, '1.2', 'Đồng hồ đo lệch, đo lại bằng thiết bị chuẩn', ENG);
    expect(() => s.fat.decideDeviation(dev.id, 'approved', undefined, ENG)).toThrow(/FAT-E017/);
    const decided = s.fat.decideDeviation(dev.id, 'approved', 'đã xem biên bản đo lại', ENG2);
    expect(decided.decision).toBe('approved');
    // Trạng thái gốc không đổi
    const detail = await s.fat.sessionDetail(session.id);
    expect(detail.results.find((r) => r.stepId === '1.2' && r.current)?.status).toBe('fail');
    expect(detail.gate.canComplete).toBe(true);
    expect(detail.gate.canSign).toBe(false);
  });

  it('restart: đóng/mở store còn session/result/punch; export có baseline+punch', async () => {
    const s = setup();
    s.fat.saveProcedure(PROCEDURE, null, ENG);
    const baselineId = await seedBaseline(s);
    const session = await s.fat.createSession({ procedureId: 'FAT-CRUSHER', baselineId }, ENG);
    expect(session.state).toBe('ready');
    await s.fat.transitionSession(session.id, 'running', ENG);
    await s.fat.writeResult(
      session.id,
      { stepId: '1.2', value: 24, unit: 'V' },
      WIT,
    );
    s.store.close();
    stores.splice(stores.indexOf(s.store), 1);
    const store2 = openStore(s.dir);
    stores.push(store2);
    const repo2 = new StoreRepo(store2.driver);
    const { fat: fat2 } = makeFat(s.dir, store2, repo2);
    const detail = await fat2.sessionDetail(session.id);
    expect(detail.state).toBe('running');
    expect(detail.results).toHaveLength(1);
    const exported = await fat2.exportSession(session.id);
    expect(exported['format']).toBe('vcs-fat-session-export');
    expect((exported['baseline'] as { id: string }).id).toBe(baselineId);
  });
});

describe('FatService tiến độ phiên (OQ-711)', () => {
  it('6 bước pass gồm note 1.3: total/done bắt buộc 5/5, stepsTotal/stepsDone 6/6, pass 6', async () => {
    const s = setup();
    s.fat.saveProcedure({
      kind: 'fat', id: 'FAT-PROGRESS', version: 1, title: 'Tiến độ (fixture)',
      sections: [{
        id: '1', title: 'Mục 1',
        steps: [
          { id: '1.1', kind: 'manual', title: 'A' },
          { id: '1.2', kind: 'manual', title: 'B' },
          { id: '1.3', kind: 'note', title: 'Ghi chú điều kiện' },
          { id: '2.1', kind: 'manual', title: 'C' },
          { id: '2.2', kind: 'manual', title: 'D' },
          { id: '2.3', kind: 'manual', title: 'E' },
        ],
      }],
    }, null, ENG);
    const session = await s.fat.createSession({ procedureId: 'FAT-PROGRESS' }, ENG);
    expect(session.progress).toMatchObject({
      total: 5, done: 0, stepsTotal: 6, stepsDone: 0, pass: 0, notrun: 5,
    });
    for (const stepId of ['1.1', '1.2', '1.3', '2.1', '2.2', '2.3']) {
      s.repo.insertFatResult({
        id: `r-${stepId}`, sessionId: session.id, stepId, status: 'pass',
        byName: 'eng', byRole: 'engineer', at: '2026-12-27T00:00:00.000Z',
      });
    }
    const detail = await s.fat.sessionDetail(session.id);
    expect(detail.progress).toEqual({
      total: 5, done: 5, stepsTotal: 6, stepsDone: 6,
      pass: 6, fail: 0, na: 0, deferred: 0, notrun: 0,
    });
  });
});

describe('FatService punch (Q3)', () => {
  it('FSM + waiver lý do/engineer/hạn + comment/evidence/history; config sai PUN-E001', () => {
    const s = setup();
    const punch = s.fat.createPunch({ title: 'Rò dầu', severity: 'B' }, WIT);
    expect(punch.status).toBe('open');
    expect(() => s.fat.transitionPunch(punch.id, { to: 'closed' }, ENG)).toThrow(/PUN-E002/);
    s.fat.transitionPunch(punch.id, { to: 'in-progress' }, ENG);
    s.fat.transitionPunch(punch.id, { to: 'fixed' }, ENG);
    s.fat.transitionPunch(punch.id, { to: 'verified' }, WIT);
    const closed = s.fat.transitionPunch(punch.id, { to: 'closed' }, ENG);
    expect(closed.closed).toBeDefined();
    expect(closed.history?.map((h) => h.action)).toEqual([
      'created', 'in-progress', 'fixed', 'verified', 'closed',
    ]);

    const p2 = s.fat.createPunch({ title: 'Nhãn mờ', severity: 'C' }, ENG);
    expect(() => s.fat.transitionPunch(p2.id, { to: 'waived' }, ENG)).toThrow(/PUN-E003/);
    expect(() =>
      s.fat.transitionPunch(p2.id, { to: 'waived', reason: 'chấp nhận', expires: '2099-01-01' }, WIT),
    ).toThrow(/PUN-E003/);
    // OQ-711: thiếu riêng lý do / riêng hạn / hạn quá khứ đều PUN-E003.
    expect(() =>
      s.fat.transitionPunch(p2.id, { to: 'waived', expires: '2099-01-01' }, ENG),
    ).toThrow(/PUN-E003/);
    expect(() =>
      s.fat.transitionPunch(p2.id, { to: 'waived', reason: 'chấp nhận' }, ENG),
    ).toThrow(/PUN-E003/);
    expect(() =>
      s.fat.transitionPunch(p2.id, { to: 'waived', reason: 'chấp nhận', expires: '2000-01-01' }, ENG),
    ).toThrow(/PUN-E003/);
    const waived = s.fat.transitionPunch(
      p2.id, { to: 'waived', reason: 'chấp nhận', expires: '2099-01-01' }, ENG,
    );
    expect(waived.waiverExpired).toBe(false);
    expect(waived.waiver).toMatchObject({ reason: 'chấp nhận', expires: '2099-01-01' });
    const commented = s.fat.commentPunch(p2.id, 'witness ghi nhận', WIT);
    expect(commented.history?.at(-1)?.action).toBe('comment');

    write(s.dir, 'fat/punch.yaml', 'severities:\n  - { id: A, label: A, order: 0 }\n  - { id: A, label: A2, order: 0 }\n');
    expect(() => s.fat.punchConfig()).toThrow(/PUN-E001/);
    expect(s.fat.diagnostics().map((d) => d.code)).toContain('PUN-E001');
  });

  it('perf: procedure 500 bước save/validate + dashboard punch', () => {
    const s = setup();
    const big = {
      kind: 'fat', id: 'FAT-BIG', version: 1, title: 'Big',
      sections: [{
        id: '1', title: 'S',
        steps: Array.from({ length: 500 }, (_, i) => ({
          id: `1.${String(i + 1)}`, kind: 'manual', title: `Bước ${String(i + 1)}`,
        })),
      }],
    };
    const t0 = performance.now();
    const saved = s.fat.saveProcedure(big, null, ENG);
    const ms = performance.now() - t0;
    expect(saved.stepCount).toBe(500);
    expect(ms).toBeLessThan(5000);
    expect(s.fat.dashboard().procedures).toBe(1);
  });
});

describe('gate đối kháng P6.3.7 (hồi quy)', () => {
  it('dirty chặn complete; signed không chữ ký chặn; evidenceRef giả chặn; punch đóng/không nguồn chặn', async () => {
    const s = setup();
    s.fat.saveProcedure(PROCEDURE, null, ENG);
    const baselineId = await seedBaseline(s);
    const session = await s.fat.createSession({ procedureId: 'FAT-CRUSHER', baselineId }, ENG);
    expect(session.started).toBeUndefined();
    await s.fat.transitionSession(session.id, 'running', ENG);
    expect((await s.fat.sessionDetail(session.id)).started).toBeDefined();

    // evidenceRef trỏ snapshot artifact + metadata giả → FAT-E018
    const snapshotArtifact = s.repo.getFatSession(session.id)?.snapshotArtifact as string;
    await expect(s.fat.writeResult(session.id, {
      stepId: '1.1', status: 'pass',
      evidenceRefs: [{ artifactId: snapshotArtifact, name: 'gia.png', mime: 'image/png', size: 999 }],
    }, ENG)).rejects.toMatchObject({ diagnostics: [{ code: 'FAT-E018' }] });
    // evidence mime giả nội dung → FAT-E018
    await expect(s.fat.writeResult(session.id, {
      stepId: '1.1', status: 'pass',
      evidence: [{ name: 'gia.png', mime: 'image/png', contentBase64: Buffer.from('khong phai png').toString('base64') }],
    }, ENG)).rejects.toMatchObject({ diagnostics: [{ code: 'FAT-E018' }] });

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64');
    await s.fat.writeResult(session.id, {
      stepId: '1.1', status: 'pass',
      evidence: [{ name: 'cpu.png', mime: 'image/png', contentBase64: png }],
    }, ENG);
    // fail liên kết punch đóng không nguồn → FAT-E015
    const old = s.fat.createPunch({ title: 'Cũ', severity: 'C' }, ENG);
    s.fat.transitionPunch(old.id, { to: 'in-progress' }, ENG);
    s.fat.transitionPunch(old.id, { to: 'fixed' }, ENG);
    s.fat.transitionPunch(old.id, { to: 'verified' }, ENG);
    s.fat.transitionPunch(old.id, { to: 'closed' }, ENG);
    await expect(s.fat.writeResult(session.id, {
      stepId: '1.2', value: 30, unit: 'V', punch: { punchId: old.id },
    }, ENG)).rejects.toMatchObject({ diagnostics: [{ code: 'FAT-E015' }] });
    await s.fat.writeResult(session.id, { stepId: '1.2', value: 24, unit: 'V' }, ENG);
    seedRun(s, 'run-auto-ok', baselineId, 'PASS');
    await s.fat.writeResult(session.id, { stepId: '4.1', runId: 'run-auto-ok' }, ENG);
    await s.fat.writeResult(session.id, { stepId: '4.3' }, ENG);

    // Cây dirty → complete chặn FAT-E011; sạch lại → complete được
    write(s.dir, 'fat/procedures/EXTRA.yaml', 'kind: fat\n');
    await expect(s.fat.transitionSession(session.id, 'completed', ENG))
      .rejects.toMatchObject({ diagnostics: [{ code: 'FAT-E011' }] });
    rmSync(join(s.dir, 'fat', 'procedures', 'EXTRA.yaml'));
    await s.fat.transitionSession(session.id, 'completed', ENG);
    // Signed trần không chữ ký → chặn FAT-E024 (P6.3.8 ký lite hai
    // vai), trạng thái giữ completed
    await expect(s.fat.transitionSession(session.id, 'signed', ENG))
      .rejects.toMatchObject({ diagnostics: [{ code: 'FAT-E024' }] });
    expect((await s.fat.sessionDetail(session.id)).state).toBe('completed');
    expect(s.repo.listSignatures(session.id)).toHaveLength(0);
    // Deviation sau closed chặn
    await s.fat.transitionSession(session.id, 'closed', ENG);
    expect(() => s.fat.createDeviation(session.id, '1.2', 'muộn', ENG)).toThrow(/FAT-E017/);
  });

  it('createSession baseline dirty không để phiên mồ côi; config punch giới hạn severity fail; auto run cancelled chặn', async () => {
    const s = setup();
    write(s.dir, 'fat/punch.yaml', 'severities:\n  - { id: B, label: B, order: 0 }\n');
    s.fat.saveProcedure(PROCEDURE, null, ENG);
    const baselineId = await seedBaseline(s);
    write(s.dir, 'fat/procedures/EXTRA.yaml', 'kind: fat\n');
    await expect(s.fat.createSession({ procedureId: 'FAT-CRUSHER', baselineId }, ENG)).rejects.toBeTruthy();
    expect(s.repo.listFatSessions()).toHaveLength(0);
    rmSync(join(s.dir, 'fat', 'procedures', 'EXTRA.yaml'));
    const session = await s.fat.createSession({ procedureId: 'FAT-CRUSHER', baselineId }, ENG);
    await s.fat.transitionSession(session.id, 'running', ENG);
    await expect(s.fat.writeResult(session.id, {
      stepId: '1.2', value: 30, unit: 'V', punch: { title: 'X', severity: 'A' },
    }, ENG)).rejects.toMatchObject({ diagnostics: [{ code: 'PUN-E004' }] });
    // Run test cancelled (đã đóng nhưng không done) không suy auto
    s.repo.insertRun({
      id: 'run-cancel', kind: 'test', started: '2026-12-21T10:00:00.000Z', status: 'running',
      actor: 'eng', role: 'engineer', source: 'live', baselineId,
    });
    s.repo.closeRun('run-cancel', {
      ended: '2026-12-21T10:01:00.000Z', status: 'cancelled',
      summary: { total: 1, pass: 1, fail: 0, error: 0, skip: 0, unbound: 0, notRun: 0, simMs: 1, wallMs: 1 },
    }, [{ runId: 'run-cancel', testId: 'CE-001', status: 'PASS' }]);
    await expect(s.fat.writeResult(session.id, { stepId: '4.1', runId: 'run-cancel' }, ENG))
      .rejects.toMatchObject({ diagnostics: [{ code: 'FAT-E012' }] });
  });

  it('ghi kết quả đang bay không lọt vào phiên đã completed', async () => {
    const s = setup();
    s.fat.saveProcedure(PROCEDURE, null, ENG);
    const baselineId = await seedBaseline(s);
    const session = await s.fat.createSession({ procedureId: 'FAT-CRUSHER', baselineId }, ENG);
    await s.fat.transitionSession(session.id, 'running', ENG);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64');
    await s.fat.writeResult(session.id, {
      stepId: '1.1', status: 'pass',
      evidence: [{ name: 'cpu.png', mime: 'image/png', contentBase64: png }],
    }, ENG);
    await s.fat.writeResult(session.id, { stepId: '1.2', value: 24, unit: 'V' }, ENG);
    seedRun(s, 'run-race', baselineId, 'PASS');
    await s.fat.writeResult(session.id, { stepId: '4.1', runId: 'run-race' }, ENG);
    await s.fat.writeResult(session.id, { stepId: '4.3' }, ENG);
    const big = Buffer.alloc(8 * 1024 * 1024, 7).toString('base64');
    const writePromise = s.fat.writeResult(session.id, {
      stepId: '1.2', status: 'deferred', reason: 'đổi ý', value: 24, unit: 'V',
      evidence: [{ name: 'big.txt', mime: 'text/plain', contentBase64: big }],
    }, ENG).then(() => 'written', () => 'rejected');
    await s.fat.transitionSession(session.id, 'completed', ENG);
    expect(await writePromise).toBe('rejected');
    const detail = await s.fat.sessionDetail(session.id);
    expect(detail.results.find((r) => r.stepId === '1.2' && r.current)?.status).toBe('pass');
  });
});
