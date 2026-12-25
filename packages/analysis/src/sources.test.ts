// Test lõi sổ nguồn thuần (P6.1.2 commit 1): stale 1 byte, file mất,
// serialize tất định, slug, khớp header, diff.
import { describe, expect, it } from 'vitest';
import type { SourceEntry } from '@vcs/schemas';
import {
  computeSourceStatus,
  headersMatch,
  lineDiffText,
  parseSourcesFile,
  removeIntakeBaseline,
  removeSource,
  serializeSourcesFile,
  slugifySourceId,
  sourceFilePath,
  sourceProfilePath,
  uniqueSourceId,
  upsertIntakeBaseline,
  upsertSource,
} from './sources.js';

const H1 = 'a'.repeat(64);
const H2 = `${'a'.repeat(63)}b`; // khác đúng 1 ký tự hex ~ đổi 1 byte file

function entry(patch: Partial<SourceEntry> = {}): SourceEntry {
  return {
    id: 'io-main', kind: 'io-list', name: 'IO chính',
    path: 'sources/files/io-main-aaaaaaaa.csv', hash: H1,
    lastImportAt: '2026-12-20T00:00:00.000Z', lastImportBy: 'engineer',
    status: 'imported', targets: ['tags/tags.yaml'], ...patch,
  };
}

describe('computeSourceStatus', () => {
  it('hash khớp → imported, không chẩn đoán', () => {
    const r = computeSourceStatus(entry(), H1);
    expect(r.status).toBe('imported');
    expect(r.diagnostics).toEqual([]);
  });
  it('đổi 1 byte (hash khác) → stale + SRC-W004', () => {
    const r = computeSourceStatus(entry(), H2);
    expect(r.status).toBe('stale');
    expect(r.diagnostics[0]?.code).toBe('SRC-W004');
  });
  it('file mất → error + SRC-E001', () => {
    const r = computeSourceStatus(entry(), null);
    expect(r.status).toBe('error');
    expect(r.diagnostics[0]?.code).toBe('SRC-E001');
  });
  it('chưa import (không hash) → new', () => {
    const e = entry(); delete e.hash; delete e.lastImportAt;
    expect(computeSourceStatus(e, H1).status).toBe('new');
  });
  it('chưa import nhưng file mất → error (không new)', () => {
    const e = entry(); delete e.hash; delete e.lastImportAt;
    expect(computeSourceStatus(e, null).status).toBe('error');
  });
  it('có hash nhưng chưa lastImportAt → new (không bịa quá khứ)', () => {
    const e = entry(); delete e.lastImportAt;
    expect(computeSourceStatus(e, H1).status).toBe('new');
  });
});

describe('parse/serialize sources.yaml', () => {
  it('thiếu file → sổ rỗng không lỗi', () => {
    const r = parseSourcesFile(undefined);
    expect(r.file.sources).toEqual([]);
    expect(r.diagnostics).toEqual([]);
  });
  it('round-trip tất định: serialize 2 lần byte-identical + sort id', () => {
    const file = { schemaVersion: 1 as const, sources: [entry({ id: 'b-src' }), entry({ id: 'a-src' })] };
    const text1 = serializeSourcesFile(file);
    const parsed = parseSourcesFile(text1);
    expect(parsed.diagnostics).toEqual([]);
    expect(serializeSourcesFile(parsed.file)).toBe(text1);
    expect(text1.indexOf('a-src')).toBeLessThan(text1.indexOf('b-src'));
  });
  it('YAML hỏng → SRC-E003 + sổ rỗng', () => {
    const r = parseSourcesFile('sources: [');
    expect(r.diagnostics[0]?.code).toBe('SRC-E003');
  });
  it('schema sai → SRC-E003', () => {
    const r = parseSourcesFile('schemaVersion: 2\nsources: []\n');
    expect(r.diagnostics[0]?.code).toBe('SRC-E003');
  });
  it('trùng id → SRC-E003', () => {
    const text = serializeSourcesFile({ schemaVersion: 1, sources: [entry(), entry()] });
    const r = parseSourcesFile(text);
    expect(r.diagnostics.some((d) => d.code === 'SRC-E003')).toBe(true);
  });
  it('upsert thay mục cũ, remove chỉ xóa mục sổ', () => {
    let file = upsertSource({ schemaVersion: 1, sources: [] }, entry());
    file = upsertSource(file, entry({ name: 'Tên mới' }));
    expect(file.sources).toHaveLength(1);
    expect(file.sources[0]?.name).toBe('Tên mới');
    expect(removeSource(file, 'io-main').sources).toEqual([]);
    expect(removeSource(file, 'khong-co').sources).toHaveLength(1);
  });
});

describe('slug/path/header/diff', () => {
  it('slug khử dấu + bỏ đuôi file', () => {
    expect(slugifySourceId('Danh sách động cơ.xlsx')).toBe('danh-sach-dong-co');
    expect(slugifySourceId('IO List (Rev 3).csv')).toBe('io-list-rev-3');
  });
  it('slug rỗng → kind', () => {
    expect(slugifySourceId('!!!.csv', 'motor-list')).toBe('motor-list');
  });
  it('uniqueSourceId thêm hậu tố', () => {
    expect(uniqueSourceId('io', new Set(['io', 'io-2']))).toBe('io-3');
    expect(uniqueSourceId('io', new Set())).toBe('io');
  });
  it('sourceFilePath theo Q1 <id>-<hash8>.<ext>', () => {
    expect(sourceFilePath('io-main', H1, 'IO.XLSX')).toBe('sources/files/io-main-aaaaaaaa.xlsx');
    expect(sourceFilePath('x', H1, 'khong-duoi')).toBe('sources/files/x-aaaaaaaa.bin');
  });
  it('sourceProfilePath theo Q3', () => {
    expect(sourceProfilePath('io-main')).toBe('sources/profiles/io-main.yaml');
  });
  it('headersMatch không kể thứ tự/hoa-thường', () => {
    expect(headersMatch(['Tag', 'Address'], [' address ', 'TAG'])).toBe(true);
    expect(headersMatch(['Tag'], ['Tag', 'Address'])).toBe(false);
    expect(headersMatch(undefined, ['Tag'])).toBe(false);
  });
  it('lineDiffText: giống hệt → rỗng; đổi 1 dòng hiện -/+', () => {
    expect(lineDiffText('a.yaml', 'x\n', 'x\n')).toBe('');
    const d = lineDiffText('a.yaml', 'x\ny\n', 'x\nz\n');
    expect(d).toContain('-y');
    expect(d).toContain('+z');
    expect(d).toContain(' x');
  });
  it('plc-archive serialize/parse roundtrip giữ khối intake (P6.8.2)', () => {
    const e = entry({
      id: 's3', kind: 'plc-archive', name: 'x.zap21',
      path: `.vcs/artifacts/aa/${H1}`, hash: H1, status: 'imported',
      lastImportAt: '2026-12-22T16:00:00.000Z', lastImportBy: 'engineer',
      intake: {
        fingerprint: 'b'.repeat(64), rungVersion: '0.1.0', modelVersion: 1,
        fileSizeBytes: 10, archiveEntries: 1, originalArtifact: H1,
        snapshotArtifact: 'c'.repeat(64),
        counts: { programs: 8, dataTypes: 1, tags: 33, routines: 4, rungs: 6, textLines: 3, modules: 0, tasks: 0, addOns: 0, diagnostics: { error: 0, warning: 0, info: 1 } },
        protectedBlocks: 0,
      },
    });
    const text = serializeSourcesFile({ schemaVersion: 1, sources: [e] });
    const parsed = parseSourcesFile(text);
    expect(parsed.diagnostics).toEqual([]);
    expect(parsed.file.sources[0]).toEqual(e);
    expect(serializeSourcesFile(parsed.file)).toBe(text);
  });
  it('baseline tư vấn intake roundtrip + upsert/remove giữ sources (P6.8.3)', () => {
    const baseline = {
      id: 'baseline-s3', name: 'Baseline S3', archiveId: 's3',
      fingerprint: 'b'.repeat(64), fileSha256: H1, rungVersion: '0.1.0',
      modelVersion: 1, note: 'tu van', createdAt: '2026-12-23T00:00:00.000Z',
      createdBy: 'engineer',
    };
    let file = upsertIntakeBaseline({ schemaVersion: 1, sources: [entry()] }, baseline);
    file = upsertSource(file, entry({ id: 'io-2' }));
    expect(file.intakeBaselines).toEqual([baseline]);
    const text = serializeSourcesFile(file);
    expect(text).toContain('intakeBaselines:');
    const parsed = parseSourcesFile(text);
    expect(parsed.diagnostics).toEqual([]);
    expect(parsed.file.intakeBaselines).toEqual([baseline]);
    expect(serializeSourcesFile(parsed.file)).toBe(text);
    const removed = removeIntakeBaseline(parsed.file, 'baseline-s3');
    expect(removed.intakeBaselines).toEqual([]);
    expect(serializeSourcesFile(removed)).not.toContain('intakeBaselines');
    const dup = parseSourcesFile(serializeSourcesFile({
      schemaVersion: 1, sources: [], intakeBaselines: [baseline, baseline],
    }));
    expect(dup.diagnostics.map((d) => d.code)).toEqual(['SRC-E003']);
    const collide = parseSourcesFile(serializeSourcesFile({
      schemaVersion: 1,
      sources: [entry()],
      intakeBaselines: [{ ...baseline, id: entry().id }],
    }));
    expect(collide.diagnostics.map((d) => d.code)).toEqual(['SRC-E003']);
  });
});
