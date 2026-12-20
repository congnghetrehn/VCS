// Test schema/catalog design review (P6.1.5, §7.5).
import { describe, expect, it } from 'vitest';
import { DR_CATALOG, DIAGNOSTIC_CODE_RE } from './diagnostics-catalog.js';
import {
  DESIGN_REVIEW_RULES,
  acceptanceKey,
  designReviewFileSchema,
  designReviewKey,
} from './design-review.js';

describe('DR_CATALOG (P6.1.5)', () => {
  it('đủ 12 mã DR-001…012, mỗi mã có title/hint', () => {
    expect(DR_CATALOG.codes()).toEqual([...DESIGN_REVIEW_RULES]);
    for (const [code, info] of DR_CATALOG.entries()) {
      expect(info.title.length, code).toBeGreaterThan(0);
      expect((info.hint ?? '').length, code).toBeGreaterThan(0);
    }
  });

  it('mức: DR-004/006/012 error, còn lại warning', () => {
    for (const code of DESIGN_REVIEW_RULES) {
      const expected = ['DR-004', 'DR-006', 'DR-012'].includes(code) ? 'error' : 'warning';
      expect(DR_CATALOG.get(code)?.severity, code).toBe(expected);
    }
  });

  it('regex quét mã nhận DR-001…012', () => {
    const found = [...'phát DR-008 và DR-012, không phải DR-99'.matchAll(new RegExp(DIAGNOSTIC_CODE_RE.source, 'g'))].map(
      (m) => m[0],
    );
    expect(found).toEqual(['DR-008', 'DR-012']);
  });
});

describe('designReviewKey/acceptance', () => {
  it('khóa tất định theo rule + subject, members sort', () => {
    const a = designReviewKey('DR-006', { members: ['BC01', 'AF01'] });
    const b = designReviewKey('DR-006', { members: ['AF01', 'BC01'] });
    expect(a).toBe(b);
    expect(a).toContain('members=AF01+BC01');
  });

  it('acceptanceKey khớp khóa finding cùng subject', () => {
    const key = acceptanceKey({
      rule: 'DR-008',
      equipment: 'AF01',
      note: 'x',
      acceptedBy: 'eng',
      acceptedAt: '2026-12-20T10:00:00.000Z',
    });
    expect(key).toBe(designReviewKey('DR-008', { equipment: 'AF01' }));
  });

  it('file schema chặn khóa lạ + rule lạ', () => {
    expect(
      designReviewFileSchema.safeParse({ schemaVersion: 1, acceptances: [], extra: 1 }).success,
    ).toBe(false);
    expect(
      designReviewFileSchema.safeParse({
        schemaVersion: 1,
        acceptances: [
          { rule: 'DR-999', note: 'x', acceptedBy: 'eng', acceptedAt: '2026-12-20' },
        ],
      }).success,
    ).toBe(false);
  });
});
