// Integration loop-check server (P6.3.10 Q1/Q3=A
// docs/plans/P6.3.10.md) trên bản sao crusher-sequence thật:
// generate preview/commit, import Excel bổ sung tủ/module/kênh/
// terminal + lỗi từng dòng + sổ nguồn, config dung sai, vai.
// Fixture tổng hợp (X-009 chưa mẫu thật).
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it } from 'vitest';
import { ArtifactStore, StoreRepo, openStore, type RunStore } from '@vcs/store';
import { BaselineService } from './baseline-service.js';
import { FatService, FatServiceError } from './fat-service.js';
import { FileService } from './files.js';
import { SourceService } from './source-service.js';
import { VerifyService } from './verify-service.js';

const dirs: string[] = [];
const stores: RunStore[] = [];
const ENG = { actor: 'eng', role: 'engineer' as const };
const WIT = { actor: 'wit', role: 'witness' as const };
const INS = { actor: 'ins', role: 'instructor' as const };
const TRA = { actor: 'tra', role: 'trainee' as const };

function write(dir: string, rel: string, content: string): void {
  const abs = join(dir, ...rel.split('/'));
  mkdirSync(join(abs, '..'), { recursive: true });
  writeFileSync(abs, content, 'utf8');
}

function setup(): { dir: string; repo: StoreRepo; fat: FatService; baseline: BaselineService } {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-loop-'));
  dirs.push(dir);
  cpSync(join(process.cwd(), 'examples', 'crusher-sequence'), dir, { recursive: true });
  const store = openStore(dir);
  stores.push(store);
  const repo = new StoreRepo(store.driver);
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
  return { dir, repo, fat, baseline };
}

afterEach(() => {
  for (const s of stores.splice(0)) s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function xlsxBase64(rows: string[][]): Promise<string> {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet('Loop');
  for (const row of rows) sheet.addRow(row);
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf).toString('base64');
}

describe('loopcheck generate (Q1)', () => {
  it('crusher: 63 dòng signal, 0 UNBOUND (AF01 FB/REF đã khai scaling % — hotfix 2026-12-27), preview không ghi, commit ghi procedure', () => {
    const s = setup();
    const preview = s.fat.loopGeneratePreview(
      { procedureId: 'LOOP-CRUSHER', title: 'Loop check crusher (fixture tổng hợp)' },
      ENG,
    );
    expect(preview.generated).toBe(63);
    expect(preview.unbound).toBe(0);
    expect(preview.diagnostics.some((d) => d.code === 'LOOP-W002')).toBe(false);
    expect(preview.diagnostics.some((d) => d.code === 'LOOP-W001')).toBe(true);
    expect(s.fat.listProcedures()).toHaveLength(0);

    const saved = s.fat.loopGenerateCommit(preview.token, null, ENG);
    expect(saved).toMatchObject({ id: 'LOOP-CRUSHER', kind: 'loopcheck', version: 1, stepCount: 63 });
    const detail = s.fat.getProcedure('LOOP-CRUSHER');
    const proc = detail.procedure as {
      sections: Array<{ steps: Array<{ kind: string; loop?: { tag: string; points: unknown[] } }> }>;
    };
    const ct = proc.sections.flatMap((x) => x.steps).find((x) => x.loop?.tag === 'CT01');
    expect(ct?.loop?.points).toHaveLength(3);
    // Audit generate preview + commit.
    const actions = s.repo.listAudit({ limit: 50, offset: 0 }).items.map((a) => a.action);
    expect(actions).toContain('fat.loopcheck.generate_preview');
    expect(actions).toContain('fat.loopcheck.generate_committed');
  });

  it('sinh lại cùng đầu vào cùng yaml; commit token hết hiệu lực LOOP-E002', () => {
    const s = setup();
    const a = s.fat.loopGeneratePreview({ procedureId: 'LOOP-A', title: 'A' }, ENG);
    const b = s.fat.loopGeneratePreview({ procedureId: 'LOOP-A', title: 'A' }, ENG);
    expect(b.yaml).toBe(a.yaml);
    expect(() => s.fat.loopGenerateCommit('token-khong-co', null, ENG))
      .toThrow(FatServiceError);
    try {
      s.fat.loopGenerateCommit('token-khong-co', null, ENG);
    } catch (err) {
      expect((err as FatServiceError).diagnostics[0]?.code).toBe('LOOP-E002');
    }
  });

  it('config fat/loopcheck.yaml đổi dung sai theo thiết bị; config sai LOOP-E006 vào Problems', () => {
    const s = setup();
    write(s.dir, 'fat/loopcheck.yaml', 'tolerance:\n  byEquipment: { CT01: 0.5 }\n');
    const preview = s.fat.loopGeneratePreview({ procedureId: 'LOOP-CFG', title: 'Cfg' }, ENG);
    const proc = preview.procedure as {
      sections: Array<{ steps: Array<{ loop?: { tag: string; tolerancePctSpan?: number; toleranceSource?: string } }> }>;
    };
    const ct = proc.sections.flatMap((x) => x.steps).find((x) => x.loop?.tag === 'CT01');
    expect(ct?.loop?.tolerancePctSpan).toBe(0.5);
    expect(ct?.loop?.toleranceSource).toBe('equipment');

    write(s.dir, 'fat/loopcheck.yaml', 'tolerance:\n  defaultPctSpan: 0\n');
    expect(s.fat.diagnostics().map((d) => d.code)).toContain('LOOP-E006');
    expect(() => s.fat.loopGeneratePreview({ procedureId: 'LOOP-X', title: 'X' }, ENG))
      .toThrow(FatServiceError);
  });

  it('vai: witness/instructor/trainee sinh bị chặn LOOP-E007', () => {
    const s = setup();
    for (const actor of [WIT, INS, TRA]) {
      try {
        s.fat.loopGeneratePreview({ procedureId: 'LOOP-V', title: 'V' }, actor);
        expect.unreachable();
      } catch (err) {
        expect((err as FatServiceError).status).toBe(403);
        expect((err as FatServiceError).diagnostics[0]?.code).toBe('LOOP-E007');
      }
    }
  });
});

describe('loopcheck import Excel (Q3)', () => {
  it('bổ sung tủ/module/kênh/terminal + scaling AO hết UNBOUND, commit tăng version, tệp vào sổ nguồn', async () => {
    const s = setup();
    const preview = s.fat.loopGeneratePreview(
      { procedureId: 'LOOP-IMP', title: 'Loop import' }, ENG,
    );
    const saved = s.fat.loopGenerateCommit(preview.token, null, ENG);
    const contentBase64 = await xlsxBase64([
      ['Tag', 'Tủ', 'Module', 'Kênh', 'Terminal', 'RawMin', 'RawMax', 'EngMin', 'EngMax', 'Unit'],
      ['CT01', 'MCC1', 'AI-1', '0', 'X1:1', '', '', '', '', ''],
      ['AF01_SPEED_REF', 'MCC1', 'AO-1', '0', 'X1:2', '0', '27648', '0', '100', '%'],
    ]);
    const imported = await s.fat.loopImportPreview(
      {
        filename: 'loop.xlsx',
        contentBase64,
        procedureId: 'LOOP-IMP',
        mapping: {
          columns: {
            tag: 'Tag', cabinet: 'Tủ', module: 'Module', channel: 'Kênh', terminal: 'Terminal',
            rawMin: 'RawMin', rawMax: 'RawMax', engMin: 'EngMin', engMax: 'EngMax', unit: 'Unit',
          },
        },
      },
      ENG,
    );
    expect(imported.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(imported.updatedTags).toEqual(['CT01', 'AF01_SPEED_REF']);
    expect(imported.sourceId).not.toBe('');
    const committed = s.fat.loopImportCommit(imported.token, saved.etag, ENG);
    expect(committed.version).toBe(2);
    const detail = s.fat.getProcedure('LOOP-IMP');
    const proc = detail.procedure as {
      sections: Array<{ steps: Array<{ loop?: Record<string, unknown> }> }>;
    };
    const steps = proc.sections.flatMap((x) => x.steps);
    const ct = steps.find((x) => x.loop?.['tag'] === 'CT01');
    expect(ct?.loop?.['cabinet']).toBe('MCC1');
    expect((ct?.loop?.['warnings'] as string[] | undefined) ?? []).not.toContain('LOOP-W001');
    const ao = steps.find((x) => x.loop?.['tag'] === 'AF01_SPEED_REF');
    expect(ao?.loop?.['unbound']).toBeUndefined();
    expect(ao?.loop?.['tolerancePctSpan']).toBe(1);
  });

  it('lỗi từng dòng: tag lạ/trùng/polarity sai → LOOP-E005, không staging commit được', async () => {
    const s = setup();
    const preview = s.fat.loopGeneratePreview(
      { procedureId: 'LOOP-ERR', title: 'Loop err' }, ENG,
    );
    s.fat.loopGenerateCommit(preview.token, null, ENG);
    const contentBase64 = await xlsxBase64([
      ['Tag', 'Polarity'],
      ['TAG_KHONG_CO', 'NO'],
      ['ESTOP_OK', 'SAI'],
      ['ESTOP_OK', 'NC'],
    ]);
    const imported = await s.fat.loopImportPreview(
      {
        filename: 'loop.xlsx', contentBase64, procedureId: 'LOOP-ERR',
        mapping: { columns: { tag: 'Tag', polarity: 'Polarity' } },
      },
      ENG,
    );
    expect(imported.procedure).toBeNull();
    const errors = imported.diagnostics.filter((d) => d.code === 'LOOP-E005');
    expect(errors.length).toBeGreaterThanOrEqual(3);
    expect(errors.map((d) => d.message).join(' ')).toContain('dòng 2');
    expect(() => s.fat.loopImportCommit(imported.token, null, ENG)).toThrow(FatServiceError);
  });
});

describe('loopcheck ghi kết quả điểm kiểm (Q2)', () => {
  async function runningSession(opts: { witnessRequired?: boolean; evidenceRequired?: boolean } = {}) {
    const s = setup();
    const preview = s.fat.loopGeneratePreview(
      {
        procedureId: 'LOOP-SMALL', title: 'Loop small',
        ...(opts.witnessRequired === true ? { witnessRequired: true } : {}),
        ...(opts.evidenceRequired === true ? { evidenceRequired: true } : {}),
      },
      ENG,
    );
    const proc = preview.procedure as {
      sections: Array<{ id: string; title: string; steps: Array<{ id: string; loop?: { tag: string } }> }>;
    };
    const sections = proc.sections
      .map((sec) => ({
        ...sec,
        steps: sec.steps.filter((st) => st.loop?.tag === 'CT01' || st.loop?.tag === 'ESTOP_OK'),
      }))
      .filter((sec) => sec.steps.length > 0);
    s.fat.saveProcedure({ ...proc, sections }, null, ENG);
    const hash = s.baseline.scan().definitionHash;
    s.repo.insertRun({
      id: 'run-gate-loop', kind: 'test', started: '2026-12-22T08:00:00.000Z', status: 'running',
      actor: 'eng', role: 'engineer', source: 'live',
      selection: { baseline: { state: 'noBaseline', definitionHash: hash } },
    });
    s.repo.closeRun('run-gate-loop', {
      ended: '2026-12-22T08:01:00.000Z', status: 'done', gateVerdict: 'pass',
      projectHash: 'ph-crusher',
      summary: { total: 1, pass: 1, fail: 0, error: 0, skip: 0, unbound: 0, notRun: 0, simMs: 1, wallMs: 1 },
    });
    const created = await s.baseline.create({ label: 'B-LOOP-1' }, ENG);
    const session = await s.fat.createSession(
      { procedureId: 'LOOP-SMALL', baselineId: created.id }, ENG,
    );
    await s.fat.transitionSession(session.id, 'running', ENG);
    return { ...s, sessionId: session.id, baselineId: created.id };
  }

  const ctPoints = (v50: number) => [
    { pointId: 'pct0', measured: 0, unit: 'A', provenance: 'manual-entry' as const },
    { pointId: 'pct50', measured: v50, unit: 'A', provenance: 'manual-entry' as const },
    { pointId: 'pct100', measured: 200, unit: 'A', provenance: 'live-tag' as const, sourceRef: 'CT01', capturedAt: new Date(Date.now() - 60_000).toISOString() },
  ];
  const estopPoints = [
    { pointId: 'off', measured: true, provenance: 'manual-entry' as const },
    { pointId: 'on', measured: false, provenance: 'imported' as const, sourceRef: 'io-list.xlsx#row19' },
  ];

  it('pass hệ thống kết luận + value_json điểm kiểm; supersedes chỉ-thêm', async () => {
    const s = await runningSession();
    const first = await s.fat.writeLoopResult(s.sessionId, 'LC-CT01', { points: ctPoints(102) }, ENG);
    expect(first.status).toBe('pass');
    const value = first.value as { kind: string; points: Array<{ pointId: string; status: string; provenance: string }> };
    expect(value.kind).toBe('loop');
    expect(value.points.map((p) => p.status)).toEqual(['pass', 'pass', 'pass']);
    expect(value.points[2]?.provenance).toBe('live-tag');
    const second = await s.fat.writeLoopResult(s.sessionId, 'LC-CT01', { points: ctPoints(100) }, ENG);
    expect(second.supersedesId).toBe(first.id);
    const detail = await s.fat.sessionDetail(s.sessionId);
    expect(detail.results.filter((r) => r.stepId === 'LC-CT01')).toHaveLength(2);
    expect(detail.results.filter((r) => r.current)).toHaveLength(1);
  });

  it('fail bắt buộc punch; có punch thì ghi + punch gắn bước', async () => {
    const s = await runningSession();
    await expect(s.fat.writeLoopResult(s.sessionId, 'LC-CT01', { points: ctPoints(110) }, ENG))
      .rejects.toMatchObject({ status: 422 });
    const failed = await s.fat.writeLoopResult(
      s.sessionId, 'LC-CT01',
      { points: ctPoints(110), punch: { title: 'CT01 lệch 10A tại 50%', severity: 'B' } },
      ENG,
    );
    expect(failed.status).toBe('fail');
    const punch = s.fat.listPunch();
    expect(punch).toHaveLength(1);
    expect((punch[0]?.source as { stepId?: string }).stepId).toBe('LC-CT01');
  });

  it('na bắt buộc lý do; sai unit/NaN chặn LOOP-E003; ghi thường cho bước loop bị chặn', async () => {
    const s = await runningSession();
    await expect(s.fat.writeLoopResult(s.sessionId, 'LC-ESTOP_OK', { status: 'na' }, ENG))
      .rejects.toMatchObject({ status: 422 });
    const na = await s.fat.writeLoopResult(
      s.sessionId, 'LC-ESTOP_OK', { status: 'na', reason: 'chưa đấu E-stop hiện trường' }, ENG,
    );
    expect(na.status).toBe('na');
    await expect(s.fat.writeLoopResult(
      s.sessionId, 'LC-CT01',
      { points: ctPoints(100).map((p) => ({ ...p, unit: 'mA' })) }, ENG,
    )).rejects.toMatchObject({ status: 422 });
    await expect(s.fat.writeResult(
      s.sessionId, { stepId: 'LC-CT01', status: 'pass' }, ENG,
    )).rejects.toMatchObject({ status: 422 });
  });

  it('evidenceRequired không pass khi thiếu evidence', async () => {
    const s = await runningSession({ evidenceRequired: true });
    await expect(s.fat.writeLoopResult(s.sessionId, 'LC-CT01', { points: ctPoints(100) }, ENG))
      .rejects.toMatchObject({ status: 422 });
    const ok = await s.fat.writeLoopResult(
      s.sessionId, 'LC-CT01',
      {
        points: ctPoints(100),
        evidence: [{
          name: 'ct01.txt', mime: 'text/plain',
          contentBase64: Buffer.from('CT01 100A').toString('base64'),
        }],
      },
      ENG,
    );
    expect(ok.status).toBe('pass');
  });

  it('bulk chỉ dòng tick + confirm; thiếu confirm LOOP-E004, dòng không tick không đổi', async () => {
    const s = await runningSession();
    await expect(s.fat.writeLoopResultsBulk(
      s.sessionId,
      { confirm: false as never, entries: [{ stepId: 'LC-CT01', result: { points: ctPoints(100) } }] },
      ENG,
    )).rejects.toMatchObject({ status: 422 });
    const bulk = await s.fat.writeLoopResultsBulk(
      s.sessionId,
      { confirm: true, entries: [{ stepId: 'LC-CT01', result: { points: ctPoints(100) } }] },
      ENG,
    );
    expect(bulk.results).toHaveLength(1);
    const detail = await s.fat.sessionDetail(s.sessionId);
    expect(detail.results.map((r) => r.stepId)).toEqual(['LC-CT01']);
  });

  it('vai: witness/instructor/trainee không ghi kết quả loop LOOP-E007', async () => {
    const s = await runningSession();
    for (const actor of [WIT, INS, TRA]) {
      await expect(s.fat.writeLoopResult(
        s.sessionId, 'LC-CT01', { points: ctPoints(100) }, actor,
      )).rejects.toMatchObject({ status: 403 });
    }
  });

  it('cổng complete/sign + witness dùng engine FAT', async () => {
    const s = await runningSession({ witnessRequired: true });
    await s.fat.writeLoopResult(s.sessionId, 'LC-CT01', { points: ctPoints(100) }, ENG);
    await s.fat.writeLoopResult(s.sessionId, 'LC-ESTOP_OK', { points: estopPoints }, ENG);
    const gateComplete = await s.fat.gate(s.sessionId, 'complete');
    expect(gateComplete.ok).toBe(true);
    await s.fat.completeSession(s.sessionId, ENG);
    const gateSignBefore = await s.fat.gate(s.sessionId, 'sign');
    expect(gateSignBefore.ok).toBe(false);
    expect(gateSignBefore.witnessMissingStepIds.sort()).toEqual(['LC-CT01', 'LC-ESTOP_OK']);
    await s.fat.confirmWitness(s.sessionId, { stepId: 'LC-CT01' }, WIT);
    await s.fat.confirmWitness(s.sessionId, { stepId: 'LC-ESTOP_OK' }, WIT);
    const gateSign = await s.fat.gate(s.sessionId, 'sign');
    expect(gateSign.ok).toBe(true);
  });
});

describe('gate độc lập P6.3.10 — bulk/import đối kháng', () => {
  it('bulk dòng sau sai (na kèm points) → không ghi dòng đầu', async () => {
    const s = setup();
    const preview = s.fat.loopGeneratePreview({ procedureId: 'LOOP-BULK-GATE', title: 'Bulk gate' }, ENG);
    s.fat.loopGenerateCommit(preview.token, null, ENG);
    const hash = s.baseline.scan().definitionHash;
    s.repo.insertRun({
      id: 'run-bulk-gate', kind: 'test', started: '2026-12-22T08:00:00.000Z', status: 'running',
      actor: 'eng', role: 'engineer', source: 'live',
      selection: { baseline: { state: 'noBaseline', definitionHash: hash } },
    });
    s.repo.closeRun('run-bulk-gate', {
      ended: '2026-12-22T08:01:00.000Z', status: 'done', gateVerdict: 'pass', projectHash: 'ph',
      summary: { total: 1, pass: 1, fail: 0, error: 0, skip: 0, unbound: 0, notRun: 0, simMs: 1, wallMs: 1 },
    });
    const created = await s.baseline.create({ label: 'B-BULK-GATE' }, ENG);
    const session = await s.fat.createSession({ procedureId: 'LOOP-BULK-GATE', baselineId: created.id }, ENG);
    await s.fat.transitionSession(session.id, 'running', ENG);
    await expect(s.fat.writeLoopResultsBulk(session.id, {
      confirm: true,
      entries: [
        {
          stepId: 'LC-CT01',
          result: {
            points: [
              { pointId: 'pct0', measured: 0, unit: 'A', provenance: 'manual-entry' },
              { pointId: 'pct50', measured: 100, unit: 'A', provenance: 'manual-entry' },
              { pointId: 'pct100', measured: 200, unit: 'A', provenance: 'manual-entry' },
            ],
          },
        },
        {
          stepId: 'LC-ESTOP_OK',
          result: {
            status: 'na', reason: 'chưa đấu',
            points: [{ pointId: 'off', measured: true, provenance: 'manual-entry' }],
          },
        },
      ],
    }, ENG)).rejects.toMatchObject({ status: 422 });
    const detail = await s.fat.sessionDetail(session.id);
    expect(detail.results).toEqual([]);
  });

  it('import equipment lạ giữ LOOP-W006; unit-only cập nhật scaling; ô formula không cache lỗi dòng', async () => {
    const s = setup();
    const preview = s.fat.loopGeneratePreview({ procedureId: 'LOOP-IMP-GATE', title: 'Import gate' }, ENG);
    s.fat.loopGenerateCommit(preview.token, null, ENG);
    const contentBase64 = await xlsxBase64([
      ['Tag', 'Equipment', 'Unit'],
      ['CT01', 'BOGUS_EQ', 'mA'],
    ]);
    const imported = await s.fat.loopImportPreview({
      filename: 'loop.xlsx', contentBase64, procedureId: 'LOOP-IMP-GATE',
      mapping: { columns: { tag: 'Tag', equipment: 'Equipment', unit: 'Unit' } },
    }, ENG);
    expect(imported.diagnostics.some((d) => d.code === 'LOOP-W006')).toBe(true);
    const proc = imported.procedure as {
      sections: Array<{ steps: Array<{ loop?: { tag: string; warnings?: string[]; scaling?: { unit?: string }; points: Array<{ unit?: string }> } }> }>;
    };
    const ct = proc.sections.flatMap((x) => x.steps).find((x) => x.loop?.tag === 'CT01');
    expect(ct?.loop?.warnings).toContain('LOOP-W006');
    expect(ct?.loop?.scaling?.unit).toBe('mA');
    expect(ct?.loop?.points[0]?.unit).toBe('mA');

    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('Loop');
    sheet.addRow(['Tag', 'Tủ']);
    sheet.addRow(['CT01', 'MCC1']);
    sheet.getCell('A2').value = { formula: '"CT01"' };
    const formulaB64 = Buffer.from(await wb.xlsx.writeBuffer()).toString('base64');
    const formulaImport = await s.fat.loopImportPreview({
      filename: 'loop.xlsx', contentBase64: formulaB64, procedureId: 'LOOP-IMP-GATE',
      mapping: { columns: { tag: 'Tag', cabinet: 'Tủ' } },
    }, ENG);
    expect(formulaImport.procedure).toBeNull();
    expect(formulaImport.diagnostics.some((d) => d.code === 'LOOP-E005' && d.message.includes('công thức'))).toBe(true);
  });
});
