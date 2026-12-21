// Integration F3 witness + cổng/ký lite + delta/retest (P6.3.8
// Q2–Q3=A, docs/plans/P6.3.8.md) trên bản sao crusher thật: witness
// tự xác nhận/phủ-hết phủ khi supersede/rút, checklist cổng, ký hai
// vai cùng content hash + lệch hash chặn + signed bất biến, delta
// chọn bước fail/punch, retest pass → punch verified.
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ArtifactStore, StoreRepo, openStore, type RunStore } from '@vcs/store';
import { FatService } from './fat-service.js';
import { FileService } from './files.js';
import { RunStoreService } from './run-store-service.js';
import { SourceService } from './source-service.js';
import { VerifyService } from './verify-service.js';

const dirs: string[] = [];
const stores: RunStore[] = [];
const ENG = { actor: 'eng', role: 'engineer' as const };
const WIT = { actor: 'wit', role: 'witness' as const };
const INS = { actor: 'ins', role: 'instructor' as const };

interface Setup {
  dir: string;
  repo: StoreRepo;
  fat: FatService;
  baseline: RunStoreService['baseline'];
}

function write(dir: string, rel: string, content: string): void {
  const abs = join(dir, ...rel.split('/'));
  mkdirSync(join(abs, '..'), { recursive: true });
  writeFileSync(abs, content, 'utf8');
}

function setup(): Setup {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-fat-sign-'));
  dirs.push(dir);
  cpSync(join(process.cwd(), 'examples', 'crusher-sequence'), dir, { recursive: true });
  write(dir, 'tests/requirements.yaml', 'requirements:\n  - id: CE-001\n    title: C&E AF01\n');
  write(dir, 'verify/sets.yaml', 'schemaVersion: 1\nsets:\n  - id: fat\n    tagsAny: [ce]\n');
  write(dir, 'verify/verify.yaml', 'schemaVersion: 1\ncoverage:\n  thresholds: {}\n  gate:\n    mode: warn\n');
  const store = openStore(dir);
  stores.push(store);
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
  return { dir, repo, fat, baseline: runStore.baseline };
}

afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const PROCEDURE = {
  kind: 'fat',
  id: 'FAT-SIGN',
  version: 1,
  title: 'FAT sign (fixture tổng hợp)',
  sections: [
    {
      id: '1',
      title: 'Phần cứng',
      steps: [
        { id: '1.1', kind: 'manual', title: 'Kiểm tra CPU', witnessRequired: true },
        { id: '1.2', kind: 'manual', title: 'Kiểm tra nguồn' },
      ],
    },
  ],
};

async function runningSession(s: Setup): Promise<string> {
  s.fat.saveProcedure(PROCEDURE, null, ENG);
  const hash = s.baseline.scan().definitionHash;
  s.repo.insertRun({
    id: 'run-gate-sign', kind: 'test', started: '2026-12-21T09:00:00.000Z',
    status: 'running', actor: 'eng', role: 'engineer', source: 'live',
    selection: { baseline: { state: 'noBaseline', definitionHash: hash } },
  });
  s.repo.closeRun('run-gate-sign', {
    ended: '2026-12-21T09:01:00.000Z', status: 'done', gateVerdict: 'pass',
    projectHash: 'ph-crusher',
    summary: { total: 1, pass: 1, fail: 0, error: 0, skip: 0, unbound: 0, notRun: 0, simMs: 1, wallMs: 1 },
  });
  const created = await s.baseline.create({ label: 'B-SIGN-1' }, ENG);
  const session = await s.fat.createSession(
    { procedureId: 'FAT-SIGN', baselineId: created.id },
    ENG,
  );
  await s.fat.transitionSession(session.id, 'running', ENG);
  return session.id;
}

describe('F3 witness + ký lite (Q2–Q3)', () => {
  it('witness phủ/hết phủ/rút, cổng checklist, ký hai vai, lệch hash chặn, signed bất biến', async () => {
    const s = setup();
    const sessionId = await runningSession(s);
    await s.fat.writeResult(sessionId, { stepId: '1.1', status: 'pass' }, ENG);
    await s.fat.writeResult(sessionId, { stepId: '1.2', status: 'pass' }, ENG);

    // Engineer không xác nhận thay; witness tự xác nhận.
    await expect(
      s.fat.confirmWitness(sessionId, { stepId: '1.1' }, ENG),
    ).rejects.toMatchObject({ status: 403 });
    const conf1 = await s.fat.confirmWitness(sessionId, { stepId: '1.1' }, WIT);
    expect(conf1).toMatchObject({ decision: 'confirmed', byName: 'wit', current: true });
    expect((await s.fat.sessionDetail(sessionId)).witnessMissingStepIds).toEqual([]);

    // Ghi lại kết quả (supersede) → confirmation cũ hết phủ.
    await s.fat.writeResult(sessionId, { stepId: '1.1', status: 'pass', comment: 'đo lại' }, ENG);
    expect((await s.fat.sessionDetail(sessionId)).witnessMissingStepIds).toEqual(['1.1']);
    const conf2 = await s.fat.confirmWitness(sessionId, { stepId: '1.1' }, WIT);
    expect((await s.fat.sessionDetail(sessionId)).witnessCoveredStepIds).toEqual(['1.1']);

    // Rút có lý do → hết phủ; xác nhận lại supersedes bản rút.
    const withdrawn = s.fat.withdrawWitness(
      sessionId, { confirmationId: conf2.id, reason: 'chưa xem evidence' }, WIT,
    );
    expect(withdrawn).toMatchObject({ decision: 'withdrawn', supersedesId: conf2.id });
    expect((await s.fat.sessionDetail(sessionId)).witnessMissingStepIds).toEqual(['1.1']);
    const conf3 = await s.fat.confirmWitness(sessionId, { stepId: '1.1' }, WIT);
    expect(conf3.supersedesId).toBe(withdrawn.id);
    expect(s.fat.listWitnessConfirmations(sessionId)).toHaveLength(4);

    // Cổng complete xanh, complete; cổng sign xanh kèm content hash.
    const gateComplete = await s.fat.gate(sessionId, 'complete');
    expect(gateComplete.ok).toBe(true);
    await s.fat.completeSession(sessionId, ENG);
    const gateSign = await s.fat.gate(sessionId, 'sign');
    expect(gateSign.ok).toBe(true);
    expect(gateSign.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(gateSign.statementVersion).toBe(1);

    // Instructor không ký; engineer ký trước.
    await expect(
      s.fat.signSession(sessionId, { name: 'Ins' }, INS),
    ).rejects.toMatchObject({ status: 403 });
    const sign1 = await s.fat.signSession(sessionId, { name: 'Tiến', company: 'VCS' }, ENG);
    expect(sign1).toMatchObject({ signed: false, sessionState: 'completed' });
    expect(sign1.signature).toMatchObject({ role: 'engineer', statementVersion: 1 });

    // Nội dung đổi (punch B mới gắn phiên) → witness ký lệch hash FAT-E025.
    s.fat.createPunch(
      { title: 'Sơn lại tủ', severity: 'B', source: { sessionId, stepId: '1.2' } },
      ENG,
    );
    await expect(
      s.fat.signSession(sessionId, { name: 'Lan' }, WIT),
    ).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'FAT-E025' })] });

    // Engineer ký lại trên hash mới (supersedes), witness ký → signed.
    const sign2 = await s.fat.signSession(sessionId, { name: 'Tiến' }, ENG);
    expect(sign2.signature.supersedesId).toBe(sign1.signature.id);
    expect(sign2.contentHash).not.toBe(sign1.contentHash);
    const sign3 = await s.fat.signSession(sessionId, { name: 'Lan', company: 'Khách' }, WIT);
    expect(sign3).toMatchObject({ signed: true, sessionState: 'signed' });
    expect(sign3.contentHash).toBe(sign2.contentHash);
    expect(s.fat.listSignatures(sessionId).filter((x) => x.current)).toHaveLength(2);

    // Signed bất biến: ghi kết quả/witness/ký thêm đều chặn.
    await expect(
      s.fat.writeResult(sessionId, { stepId: '1.2', status: 'pass' }, ENG),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      s.fat.confirmWitness(sessionId, { stepId: '1.1' }, WIT),
    ).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'FAT-E026' })] });
    await expect(
      s.fat.signSession(sessionId, { name: 'Tiến' }, ENG),
    ).rejects.toBeInstanceOf(Error);
    const closed = await s.fat.transitionSession(sessionId, 'closed', ENG);
    expect(closed.state).toBe('closed');
  }, 60_000);

  it('thiếu witness chặn ký FAT-E023; punch A mở chặn cổng sign', async () => {
    const s = setup();
    const sessionId = await runningSession(s);
    await s.fat.writeResult(sessionId, { stepId: '1.1', status: 'pass' }, ENG);
    await s.fat.writeResult(
      sessionId,
      { stepId: '1.2', status: 'fail', punch: { title: 'Nguồn sụt', severity: 'A' } },
      ENG,
    );
    await s.fat.completeSession(sessionId, ENG);
    const gate = await s.fat.gate(sessionId, 'sign');
    expect(gate.ok).toBe(false);
    expect(gate.items.filter((i) => !i.ok).map((i) => i.id)).toEqual(['punch-a', 'witness']);
    let signCodes: string[] = [];
    try {
      await s.fat.signSession(sessionId, { name: 'Tiến' }, ENG);
    } catch (err) {
      signCodes = (err as { diagnostics: Array<{ code: string }> }).diagnostics.map(
        (d) => d.code,
      );
    }
    expect(signCodes).toContain('FAT-E023');
    expect(signCodes).toContain('FAT-E030');
  }, 60_000);
});

describe('delta + retest (Q3)', () => {
  it('delta chọn bước fail/punch, retest tạo delta, pass trong delta → punch verified', async () => {
    const s = setup();
    const sessionId = await runningSession(s);
    await s.fat.writeResult(sessionId, { stepId: '1.1', status: 'pass' }, ENG);
    await s.fat.confirmWitness(sessionId, { stepId: '1.1' }, WIT);
    await s.fat.writeResult(
      sessionId,
      { stepId: '1.2', status: 'fail', punch: { title: 'Nguồn sụt', severity: 'A' } },
      ENG,
    );
    await s.fat.completeSession(sessionId, ENG);
    const punch = s.fat.listPunch().find((p) => p.title === 'Nguồn sụt');
    expect(punch).toBeDefined();

    // Retest tạo delta chứa bước 1.2, chưa pass → chưa verified.
    const retest1 = await s.fat.retestPunch(punch?.id as string, {}, ENG);
    expect(retest1).toMatchObject({ stepId: '1.2', verified: false });
    const delta = await s.fat.sessionDetail(retest1.sessionId);
    expect(delta.parentSessionId).toBe(sessionId);
    expect(delta.state).toBe('ready');
    expect((delta.snapshot as { steps: Array<{ id: string }> }).steps.map((x) => x.id)).toEqual([
      '1.2',
    ]);

    // Chạy delta pass → punch verified tự động cùng giao dịch ghi kết quả.
    await s.fat.transitionSession(retest1.sessionId, 'running', ENG);
    await s.fat.writeResult(retest1.sessionId, { stepId: '1.2', status: 'pass' }, ENG);
    expect(s.fat.getPunch(punch?.id as string).status).toBe('verified');
    expect(
      s.fat.getPunch(punch?.id as string).history?.some((h) => h.action === 'retest-verified'),
    ).toBe(true);
    await expect(
      s.fat.retestPunch(punch?.id as string, {}, ENG),
    ).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'FAT-E028' })] });
  }, 60_000);

  it('delta impact lạ FAT-E027; cha chưa completed FAT-E027', async () => {
    const s = setup();
    const sessionId = await runningSession(s);
    await expect(
      s.fat.createDelta(sessionId, { impactStepIds: ['1.1'] }, ENG),
    ).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'FAT-E027' })] });
    await s.fat.writeResult(sessionId, { stepId: '1.1', status: 'pass' }, ENG);
    await s.fat.writeResult(sessionId, { stepId: '1.2', status: 'pass' }, ENG);
    await s.fat.completeSession(sessionId, ENG);
    await expect(
      s.fat.createDelta(sessionId, { impactStepIds: ['9.9'] }, ENG),
    ).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'FAT-E027' })] });
    const delta = await s.fat.createDelta(sessionId, { impactStepIds: ['1.2'] }, ENG);
    expect(delta.selectedStepIds).toEqual(['1.2']);
    expect(delta.reasons['1.2']).toEqual(['impact']);
  }, 60_000);

  it('gate đối kháng: punch waived hết hạn vào delta + retest pass verified; ký tên trắng chặn', async () => {
    const s = setup();
    const sessionId = await runningSession(s);
    await s.fat.writeResult(sessionId, { stepId: '1.1', status: 'pass' }, ENG);
    await s.fat.confirmWitness(sessionId, { stepId: '1.1' }, WIT);
    await s.fat.writeResult(
      sessionId,
      { stepId: '1.2', status: 'fail', punch: { title: 'Nguồn sụt', severity: 'A' } },
      ENG,
    );
    const punch = s.fat.listPunch().find((p) => p.title === 'Nguồn sụt');
    expect(punch).toBeDefined();
    // Waiver đã cấp rồi hết hạn theo thời gian (ghi thẳng trạng thái
    // quá khứ như đồng hồ đã trôi qua hạn).
    s.repo.updatePunchItem(
      punch?.id as string,
      {
        status: 'waived',
        waiver: { reason: 'chờ linh kiện', expires: '2020-01-01', by: 'eng', role: 'engineer' },
      },
      'eng', 'engineer', 'waived',
    );
    await s.fat.completeSession(sessionId, ENG);
    // Ký tên toàn khoảng trắng bị chặn FAT-E024.
    await expect(
      s.fat.signSession(sessionId, { name: '   ' }, ENG),
    ).rejects.toMatchObject({ diagnostics: [expect.objectContaining({ code: 'FAT-E024' })] });
    // Delta mặc định gồm bước punch waived hết hạn dù không khai impact.
    const delta = await s.fat.createDelta(sessionId, {}, ENG);
    expect(delta.selectedStepIds).toEqual(['1.2']);
    expect(delta.reasons['1.2']).toContain('punch-waiver-expired');
    // Retest qua delta đó, pass → punch verified (waived hết hạn mở lại theo FSM).
    await s.fat.transitionSession(delta.session.id, 'running', ENG);
    await s.fat.writeResult(delta.session.id, { stepId: '1.2', status: 'pass' }, ENG);
    expect(s.fat.getPunch(punch?.id as string).status).toBe('verified');
  }, 60_000);
});
