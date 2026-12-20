// Test schema nhất quán A/B/C + catalog CON (P6.1.3 commit 1).
import { describe, expect, it } from 'vitest';
import {
  consistencyAddressSchema,
  consistencyEntitySchema,
  consistencyResultSchema,
} from './consistency.js';
import { CON_CATALOG } from './diagnostics-catalog.js';

describe('CON_CATALOG', () => {
  it('đủ CON-E001…E005 + CON-W001…W006, severity đúng Q2', () => {
    expect(CON_CATALOG.codes()).toEqual([
      'CON-E001', 'CON-E002', 'CON-E003', 'CON-E004', 'CON-E005',
      'CON-W001', 'CON-W002', 'CON-W003', 'CON-W004', 'CON-W005', 'CON-W006',
    ]);
    for (const code of CON_CATALOG.codes()) {
      expect(CON_CATALOG.get(code)?.severity, code).toBe(
        code.includes('-E') ? 'error' : 'warning',
      );
      expect(CON_CATALOG.get(code)?.hint, code).toBeTruthy();
    }
  });
});

describe('consistency schemas', () => {
  it('địa chỉ cấu trúc abs/sym/unknown', () => {
    expect(
      consistencyAddressSchema.parse({ kind: 'abs', area: 'I', byte: 64, width: 16 }),
    ).toEqual({ kind: 'abs', area: 'I', byte: 64, width: 16 });
    expect(consistencyAddressSchema.parse({ kind: 'sym', path: '"DB"."Val"' }).kind).toBe('sym');
    expect(consistencyAddressSchema.parse({ kind: 'unknown', raw: 'Node=5' }).kind).toBe('unknown');
    expect(() =>
      consistencyAddressSchema.parse({ kind: 'abs', area: 'I', byte: 0, bit: 8, width: 1 }),
    ).toThrow();
  });

  it('entity C tối thiểu chỉ name (thiếu địa chỉ/kiểu là dữ liệu, lõi báo W005)', () => {
    const e = consistencyEntitySchema.parse({ set: 'C', name: 'TT01', origin: 'scada-1' });
    expect(e.address).toBeUndefined();
    expect(e.type).toBeUndefined();
  });

  it('result rỗng hợp lệ', () => {
    const r = consistencyResultSchema.parse({
      rows: [],
      findings: [],
      summary: {
        entities: 0, ok: 0, errors: 0, warnings: 0, byCode: {},
        sets: {
          A: { present: false, count: 0 },
          B: { present: false, count: 0 },
          C: { present: false, count: 0 },
        },
      },
      diagnostics: [],
    });
    expect(r.summary.entities).toBe(0);
  });
});
