// Test importer bảng thuần (P6.1.2 commit 2): mapping 2 dạng header,
// motor diff/giữ sửa tay, SCADA byte-identical, profile khớp/không.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { EquipmentInstance } from '@vcs/schemas';
import { readCsvText } from '../io-list/read-csv.js';
import {
  buildTableProfile,
  coerceCellValue,
  diffEquipmentParams,
  gridHeaders,
  parseEquipmentList,
  parseScadaTags,
  parseTableProfile,
  serializeScadaEntities,
  serializeTableProfile,
  suggestTableMapping,
} from './table-import.js';

function fixture(name: string): string {
  return readFileSync(join(process.cwd(), 'fixtures', 'sources', name), 'utf8');
}

function profileFor(kind: 'motor-list' | 'instrument-list' | 'scada-tags', csv: string, name: string) {
  const grid = readCsvText(csv, { file: name });
  const headers = gridHeaders(grid, 1);
  const suggestion = suggestTableMapping(kind, headers);
  return { grid, headers, suggestion, profile: buildTableProfile(kind, name, headers, suggestion.mapping) };
}

describe('suggestTableMapping', () => {
  it('motor EN: khớp đủ trường chính', () => {
    const { suggestion } = profileFor('motor-list', fixture('motor-list-en.csv'), 'motor-list-en.csv');
    expect(suggestion.missingRequired).toEqual([]);
    expect(suggestion.mapping['id']).toBe('Equipment ID');
    expect(suggestion.mapping['ratedPowerKw']).toBe('Rated Power (kW)');
    expect(suggestion.mapping['ratedCurrentA']).toBe('Rated Current (A)');
  });
  it('motor VI dấu + delimiter ;: khớp id/model/công suất/dòng', () => {
    const { suggestion } = profileFor('motor-list', fixture('motor-list-vi.csv'), 'motor-list-vi.csv');
    expect(suggestion.mapping['id']).toBe('Mã thiết bị');
    expect(suggestion.mapping['ratedPowerKw']).toBe('Công suất (kW)');
    expect(suggestion.mapping['ratedCurrentA']).toBe('Dòng định mức (A)');
  });
  it('SCADA form-a và form-b (tổng hợp) đều gợi ý được name/address/type/range', () => {
    for (const f of ['scada-tags-form-a.csv', 'scada-tags-form-b.csv']) {
      const { suggestion } = profileFor('scada-tags', fixture(f), f);
      expect(suggestion.missingRequired, f).toEqual([]);
      expect(suggestion.mapping['name'], f).toBeTruthy();
      expect(suggestion.mapping['address'], f).toBeTruthy();
      expect(suggestion.mapping['engMin'], f).toBeTruthy();
      expect(suggestion.mapping['unit'], f).toBeTruthy();
    }
  });
  it('header lạ → unmatched + missingRequired lộ ra', () => {
    const s = suggestTableMapping('motor-list', ['Foo', 'Bar']);
    expect(s.missingRequired).toEqual(['id']);
    expect(s.unmatchedHeaders).toEqual(['Foo', 'Bar']);
  });
});

describe('coerceCellValue', () => {
  it('số chấm/phẩy, boolean, chuỗi, rỗng', () => {
    expect(coerceCellValue('28,5')).toBe(28.5);
    expect(coerceCellValue('55')).toBe(55);
    expect(coerceCellValue('true')).toBe(true);
    expect(coerceCellValue(' abc ')).toBe('abc');
    expect(coerceCellValue('')).toBeUndefined();
    expect(coerceCellValue(null)).toBeUndefined();
  });
});

describe('parseEquipmentList + diffEquipmentParams', () => {
  it('motor EN: parse 3 dòng, params số', () => {
    const { grid, profile } = profileFor('motor-list', fixture('motor-list-en.csv'), 'm');
    const r = parseEquipmentList('motor-list', grid, profile);
    expect(r.diagnostics).toEqual([]);
    expect(r.rows).toHaveLength(3);
    expect(r.rows[0]?.params['ratedPowerKw']).toBe(55);
  });
  it('thiết bị mới có model → added + provenance import', () => {
    const { grid, profile } = profileFor('motor-list', fixture('motor-list-en.csv'), 'm');
    const rows = parseEquipmentList('motor-list', grid, profile).rows;
    const diff = diffEquipmentParams([], rows);
    expect(diff.addedEquipment).toEqual(['BC01', 'CR01', 'FN01']);
    const bc = diff.equipment.find((e) => e.id === 'BC01');
    expect(bc?.params?.['ratedCurrentA']).toBe(102);
    expect(bc?.paramsProvenance?.['ratedCurrentA']).toBe('import');
  });
  it('giá trị sửa tay mặc định giữ + SRC-W001; tick tường minh mới ghi đè', () => {
    const existing: EquipmentInstance[] = [
      { id: 'BC01', model: 'conveyor_simple', params: { ratedPowerKw: 60 } },
    ];
    const { grid, profile } = profileFor('motor-list', fixture('motor-list-en.csv'), 'm');
    const rows = parseEquipmentList('motor-list', grid, profile).rows.filter((r) => r.id === 'BC01');
    const kept = diffEquipmentParams(existing, rows);
    expect(kept.equipment[0]?.params?.['ratedPowerKw']).toBe(60);
    expect(kept.changes.find((c) => c.param === 'ratedPowerKw')?.action).toBe('kept-manual');
    expect(kept.diagnostics.some((d) => d.code === 'SRC-W001')).toBe(true);
    const overwritten = diffEquipmentParams(existing, rows, {
      overwriteManual: new Set(['BC01:ratedPowerKw']),
    });
    expect(overwritten.equipment[0]?.params?.['ratedPowerKw']).toBe(55);
    expect(overwritten.equipment[0]?.paramsProvenance?.['ratedPowerKw']).toBe('import');
  });
  it('param provenance import được cập nhật khi re-import', () => {
    const existing: EquipmentInstance[] = [
      { id: 'BC01', model: 'conveyor_simple', params: { ratedPowerKw: 50 }, paramsProvenance: { ratedPowerKw: 'import' } },
    ];
    const { grid, profile } = profileFor('motor-list', fixture('motor-list-en.csv'), 'm');
    const rows = parseEquipmentList('motor-list', grid, profile).rows.filter((r) => r.id === 'BC01');
    const diff = diffEquipmentParams(existing, rows);
    expect(diff.equipment[0]?.params?.['ratedPowerKw']).toBe(55);
    expect(diff.changes.find((c) => c.param === 'ratedPowerKw')?.action).toBe('changed');
  });
  it('thiết bị mới thiếu model → SRC-E007, không đoán', () => {
    const diff = diffEquipmentParams([], [{ id: 'XX01', params: { ratedPowerKw: 1 }, row: 2 }]);
    expect(diff.equipment).toEqual([]);
    expect(diff.diagnostics[0]?.code).toBe('SRC-E007');
  });
  it('thiết bị vắng trong list → missingEquipment, giữ nguyên', () => {
    const existing: EquipmentInstance[] = [{ id: 'OLD01', model: 'motor_dol' }];
    const diff = diffEquipmentParams(existing, []);
    expect(diff.missingEquipment).toEqual(['OLD01']);
    expect(diff.equipment).toHaveLength(1);
  });
  it('trùng id trong list → SRC-E003', () => {
    const csv = 'Equipment ID,Model\nBC01,motor_dol\nBC01,motor_dol\n';
    const { grid, profile } = profileFor('motor-list', csv, 'dup');
    const r = parseEquipmentList('motor-list', grid, profile);
    expect(r.rows).toHaveLength(1);
    expect(r.diagnostics.some((d) => d.code === 'SRC-E003')).toBe(true);
  });
  it('instrument: engMin/engMax/unit vào params', () => {
    const { grid, profile } = profileFor('instrument-list', fixture('instrument-list-en.csv'), 'i');
    const r = parseEquipmentList('instrument-list', grid, profile);
    expect(r.rows[0]?.params).toMatchObject({ engMin: 0, engMax: 100, unit: '%' });
  });
  it('mapping trỏ cột không tồn tại → SRC-E004', () => {
    const grid = readCsvText('A,B\n1,2\n', { file: 'x.csv' });
    const profile = buildTableProfile('motor-list', 'x', ['A', 'B'], { id: 'KhongCo' });
    const r = parseEquipmentList('motor-list', grid, profile);
    expect(r.diagnostics.some((d) => d.code === 'SRC-E004')).toBe(true);
    expect(r.rows).toEqual([]);
  });
});

describe('SCADA entities', () => {
  it('form-a parse + SRC-W002 chưa kiểm chứng', () => {
    const { grid, profile } = profileFor('scada-tags', fixture('scada-tags-form-a.csv'), 's');
    const r = parseScadaTags(grid, profile);
    expect(r.entities.map((e) => e.name)).toEqual(['BC01_RUN', 'LT01_PV']);
    expect(r.entities[1]).toMatchObject({ address: '%IW64', engMin: 0, engMax: 100, unit: '%' });
    expect(r.diagnostics.some((d) => d.code === 'SRC-W002')).toBe(true);
  });
  it('serialize byte-identical khi chạy 2 lần + sort name', () => {
    const { grid, profile } = profileFor('scada-tags', fixture('scada-tags-form-b.csv'), 's');
    const entities = parseScadaTags(grid, profile).entities;
    const a = serializeScadaEntities('scada-main', [...entities].reverse());
    const b = serializeScadaEntities('scada-main', entities);
    expect(a).toBe(b);
    expect(a).toContain('source: scada-main');
    expect(a.indexOf('BC01_RUN')).toBeLessThan(a.indexOf('LT01_PV'));
  });
  it('engMin >= engMax → SRC-E007 loại entity', () => {
    const csv = 'Tag Name,Eng Min,Eng Max\nX1,100,0\n';
    const { grid, profile } = profileFor('scada-tags', csv, 's');
    const r = parseScadaTags(grid, profile);
    expect(r.entities).toEqual([]);
    expect(r.diagnostics.some((d) => d.code === 'SRC-E007')).toBe(true);
  });
});

describe('table profile serialize/parse', () => {
  it('round-trip giữ mapping/headers', () => {
    const { profile } = profileFor('motor-list', fixture('motor-list-en.csv'), 'motors');
    const text = serializeTableProfile(profile);
    const back = parseTableProfile(text, 'sources/profiles/motors.yaml');
    expect(back.diagnostics).toEqual([]);
    expect(back.profile?.mapping).toEqual(profile.mapping);
    expect(back.profile?.headers).toEqual(profile.headers);
  });
  it('profile hỏng → SRC-E004', () => {
    expect(parseTableProfile('name: [', 'p.yaml').diagnostics[0]?.code).toBe('SRC-E004');
    expect(parseTableProfile('headerRow: -1\n', 'p.yaml').diagnostics[0]?.code).toBe('SRC-E004');
  });
});
