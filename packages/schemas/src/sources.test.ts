// Test schema sổ nguồn/profile bảng/SCADA entities (P6.1.2 commit 1).
import { describe, expect, it } from 'vitest';
import { SRC_CATALOG } from './diagnostics-catalog.js';
import {
  scadaEntitiesFileSchema,
  sourceEntrySchema,
  sourcesFileSchema,
  tableProfileSchema,
} from './sources.js';

const HASH = 'a'.repeat(64);

describe('sources schema', () => {
  it('mục sổ tối thiểu: status/targets mặc định', () => {
    const e = sourceEntrySchema.parse({ id: 'io-main', kind: 'io-list', name: 'IO', path: 'sources/files/io-main-aaaaaaaa.csv' });
    expect(e.status).toBe('new');
    expect(e.targets).toEqual([]);
    expect(e.hash).toBeUndefined();
  });
  it('đủ 6 kind P6.1.2', () => {
    for (const kind of ['io-list', 'ce-matrix', 'tia-export', 'motor-list', 'instrument-list', 'scada-tags']) {
      expect(sourceEntrySchema.parse({ id: 'x', kind, name: 'x', path: 'p' }).kind).toBe(kind);
    }
  });
  it('kind lạ bị từ chối', () => {
    expect(sourceEntrySchema.safeParse({ id: 'x', kind: 'historian-csv', name: 'x', path: 'p' }).success).toBe(false);
  });
  it('id không slug bị từ chối', () => {
    for (const id of ['../x', 'A B', '-x', 'x/y', '']) {
      expect(sourceEntrySchema.safeParse({ id, kind: 'io-list', name: 'x', path: 'p' }).success).toBe(false);
    }
  });
  it('path/profile/targets traversal bị từ chối (gate P6.1.2)', () => {
    for (const path of ['../outside.csv', 'a/../../outside.csv', '/abs.csv', 'C:/abs.csv', 'a\\b.csv', './a.csv', 'a//b.csv', 'a/']) {
      expect(sourceEntrySchema.safeParse({ id: 'x', kind: 'io-list', name: 'x', path }).success, path).toBe(false);
    }
    expect(sourceEntrySchema.safeParse({
      id: 'x', kind: 'io-list', name: 'x', path: 'sources/files/x.csv', profile: '../p.yaml',
    }).success).toBe(false);
    expect(sourceEntrySchema.safeParse({
      id: 'x', kind: 'io-list', name: 'x', path: 'sources/files/x.csv', targets: ['../tags.yaml'],
    }).success).toBe(false);
    expect(sourceEntrySchema.safeParse({
      id: 'x', kind: 'io-list', name: 'x', path: 'io/io-list.csv',
      profile: 'sources/profiles/x.yaml', targets: ['tags/tags.yaml'],
    }).success).toBe(true);
  });
  it('hash phải sha256 hex 64', () => {
    expect(sourceEntrySchema.safeParse({ id: 'x', kind: 'io-list', name: 'x', path: 'p', hash: HASH }).success).toBe(true);
    expect(sourceEntrySchema.safeParse({ id: 'x', kind: 'io-list', name: 'x', path: 'p', hash: 'abc' }).success).toBe(false);
  });
  it('status ngoài tập bị từ chối', () => {
    expect(sourceEntrySchema.safeParse({ id: 'x', kind: 'io-list', name: 'x', path: 'p', status: 'ok' }).success).toBe(false);
  });
  it('sourcesFile schemaVersion phải 1', () => {
    expect(sourcesFileSchema.parse({ schemaVersion: 1 }).sources).toEqual([]);
    expect(sourcesFileSchema.safeParse({ schemaVersion: 2, sources: [] }).success).toBe(false);
  });
  it('tableProfile mặc định headerRow/delimiter/encoding/mapping', () => {
    const p = tableProfileSchema.parse({ name: 'motors' });
    expect(p.headerRow).toBe(1);
    expect(p.delimiter).toBe('auto');
    expect(p.mapping).toEqual({});
  });
  it('tableProfile mapping giữ nguyên cột', () => {
    const p = tableProfileSchema.parse({ name: 'm', kind: 'motor-list', mapping: { id: 'Motor Tag', ratedPowerKw: 'kW' }, headers: ['Motor Tag', 'kW'] });
    expect(p.mapping['ratedPowerKw']).toBe('kW');
  });
  it('scadaEntitiesFile parse + entity tối thiểu chỉ name', () => {
    const f = scadaEntitiesFileSchema.parse({ schemaVersion: 1, source: 'scada-main', entities: [{ name: 'BC01_RUN' }] });
    expect(f.entities[0]?.name).toBe('BC01_RUN');
  });
  it('catalog SRC đăng ký đủ E001–E007/W001–W004', () => {
    for (const code of ['SRC-E001', 'SRC-E002', 'SRC-E003', 'SRC-E004', 'SRC-E005', 'SRC-E006', 'SRC-E007', 'SRC-W001', 'SRC-W002', 'SRC-W003', 'SRC-W004']) {
      expect(SRC_CATALOG.has(code), code).toBe(true);
      expect(SRC_CATALOG.get(code)?.hint).toBeTruthy();
    }
  });
  it('plc-archive: bắt buộc khối intake + hash khớp originalArtifact (P6.8.2)', () => {
    const intake = {
      fingerprint: 'b'.repeat(64), rungVersion: '0.1.0', modelVersion: 1,
      fileSizeBytes: 10, archiveEntries: 1, originalArtifact: HASH,
      snapshotArtifact: 'c'.repeat(64),
      counts: { programs: 8, dataTypes: 1, tags: 33, routines: 4, rungs: 6, textLines: 3, modules: 0, tasks: 0, addOns: 0, diagnostics: { error: 0, warning: 0, info: 1 } },
      protectedBlocks: 0,
    };
    const base = { id: 's3', kind: 'plc-archive', name: 'x.zap21', path: `.vcs/artifacts/aa/${HASH}`, hash: HASH, status: 'imported', targets: [] };
    expect(sourceEntrySchema.safeParse({ ...base, intake }).success).toBe(true);
    expect(sourceEntrySchema.safeParse(base).success).toBe(false);
    expect(sourceEntrySchema.safeParse({ ...base, intake: { ...intake, originalArtifact: 'd'.repeat(64) } }).success).toBe(false);
    expect(sourceEntrySchema.safeParse({ id: 'x', kind: 'io-list', name: 'x', path: 'p', intake }).success).toBe(false);
  });
});
