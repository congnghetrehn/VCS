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

function setup(): { dir: string; repo: StoreRepo; fat: FatService } {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-loop-'));
  dirs.push(dir);
  cpSync(join(process.cwd(), 'examples', 'crusher-sequence'), dir, { recursive: true });
  const store = openStore(dir);
  stores.push(store);
  const repo = new StoreRepo(store.driver);
  const artifacts = new ArtifactStore(store, repo);
  const fat = new FatService(dir, {
    repo,
    artifacts,
    files: new FileService(dir),
    baseline: new BaselineService(dir, repo, { artifacts }),
    verify: new VerifyService(dir),
    sources: new SourceService(dir),
  });
  return { dir, repo, fat };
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
  it('crusher: 63 dòng signal, 2 UNBOUND thiếu scaling, preview không ghi, commit ghi procedure', () => {
    const s = setup();
    const preview = s.fat.loopGeneratePreview(
      { procedureId: 'LOOP-CRUSHER', title: 'Loop check crusher (fixture tổng hợp)' },
      ENG,
    );
    expect(preview.generated).toBe(63);
    expect(preview.unbound).toBe(2);
    expect(preview.diagnostics.some((d) => d.code === 'LOOP-W002')).toBe(true);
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
