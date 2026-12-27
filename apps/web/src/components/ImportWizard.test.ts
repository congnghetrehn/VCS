// Test thuần ánh xạ confidence → badge + mapping bước 3 (P6.7.4).
// Gate đợt 1: mapping sửa chưa Áp dụng phải dirty (khóa Tiếp tục),
// field bỏ gán không biến mất khỏi danh sách render cố định.
import { describe, expect, it } from 'vitest';
import { canonicalFieldSchema } from '@vcs/schemas';
import {
  confidenceKind,
  IMPORT_MAPPING_FIELDS,
  isMappingDirty,
  mappingFields,
  normalizedMapping,
} from './ImportWizard.js';

describe('confidenceKind (P6.7.4)', () => {
  it('high = ok, medium = warn, low/khác = error', () => {
    expect(confidenceKind('high')).toBe('ok');
    expect(confidenceKind('medium')).toBe('warn');
    expect(confidenceKind('low')).toBe('error');
    expect(confidenceKind('')).toBe('error');
  });
});

describe('mapping bước 3 cố định + dirty (gate P6.7.4 đợt 1)', () => {
  it('danh sách field cố định khớp canonicalFieldSchema (14 field, đúng thứ tự)', () => {
    expect(IMPORT_MAPPING_FIELDS).toEqual([...canonicalFieldSchema.options]);
    expect(IMPORT_MAPPING_FIELDS).toHaveLength(14);
  });

  it('bỏ gán + Áp dụng: field vẫn còn trong danh sách render để gán lại', () => {
    const applied = { tag: 'Tag', address: 'Address' };
    const fields = mappingFields(applied, { ...applied });
    expect(fields).toContain('description');
    expect(fields).toHaveLength(14);
  });

  it('field lạ server trả nối cuối, không giấu', () => {
    const fields = mappingFields({ tag: 'Tag', customField: 'X' }, {});
    expect(fields.slice(0, 14)).toEqual([...IMPORT_MAPPING_FIELDS]);
    expect(fields[14]).toBe('customField');
  });

  it('dirty khi đổi cột hoặc bỏ gán chưa Áp dụng; sạch khi khớp đã áp', () => {
    const applied = { tag: 'Tag', description: 'Description' };
    expect(isMappingDirty({ ...applied }, applied)).toBe(false);
    expect(isMappingDirty({ tag: 'Tag Name', description: 'Description' }, applied)).toBe(true);
    expect(isMappingDirty({ tag: 'Tag', description: '' }, applied)).toBe(true);
    expect(isMappingDirty({ ...applied, equipment: 'Equipment' }, applied)).toBe(true);
  });

  it("'' và thiếu key đều là chưa gán — không dirty oan sau Áp dụng", () => {
    expect(isMappingDirty({ tag: 'Tag', description: '' }, { tag: 'Tag' })).toBe(false);
    expect(isMappingDirty({ tag: 'Tag' }, { tag: 'Tag', description: '' })).toBe(false);
  });

  it('normalizedMapping bỏ field chưa gán khi gửi server', () => {
    expect(normalizedMapping({ tag: 'Tag', description: '', equipment: 'Equipment' })).toEqual({
      tag: 'Tag',
      equipment: 'Equipment',
    });
  });
});
