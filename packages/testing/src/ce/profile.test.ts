// Test profile + schema C&E (M3 §7.2/§7.5, P3.5).

import { describe, expect, it } from 'vitest';
import { ceProfileSchema } from '@vcs/schemas';
import { loadCeProfile, saveCeProfile } from './profile.js';
import { ceMatrixJsonSchema, ceMatrixSchema } from './schema.js';

const MINIMAL_YAML = `name: test
causeColumns:
  id: "No."
  tag: "Tag"
  description: "Cause"
  condition: "Condition"
  delay: null
effectHeaderRows:
  equipment: 5
  action: 6
firstCauseRow: 7
firstEffectColumn: "F"
`;

describe('loadCeProfile', () => {
  it('áp mặc định: orientation rows, symbols §7.2+B16, delayPattern, maxSimTimeMs 600000', () => {
    const p = loadCeProfile(MINIMAL_YAML);
    expect(p.orientation).toBe('causesInRows');
    expect(p.symbols['●']).toBe('stop');
    expect(p.symbols['◆']).toBe('inhibit');
    expect(p.ignoreSymbols).toEqual(['', '-', 'n/a', 'NA']);
    expect(p.delayPattern).toBe('(\\d+(?:[.,]\\d+)?)\\s*(ms|s|sec|m|min)?');
    expect(p.maxSimTimeMs).toBe(600000);
    expect(p.fillDownColumns).toEqual([]);
  });

  it('từ chối orientation lạ', () => {
    expect(() => loadCeProfile(MINIMAL_YAML.replace('causeColumns', 'orientation: sideways\ncauseColumns'))).toThrow(/không hợp lệ/);
  });

  it('từ chối YAML cú pháp hỏng', () => {
    expect(() => loadCeProfile('name: [unclosed')).toThrow(/không parse được/);
  });

  it('save/load round-trip giữ nguyên profile (đã áp mặc định)', () => {
    const p = loadCeProfile(MINIMAL_YAML);
    expect(loadCeProfile(saveCeProfile(p))).toEqual(p);
  });
});

describe('ceMatrixSchema', () => {
  it('chấp nhận ma trận tối thiểu, từ chối trùng id cause (refine)', () => {
    const ok = {
      causes: [{ id: 'CE-001', description: '', condition: { kind: 'state', state: 'low' }, confidence: 1, reasons: [] }],
      effects: [{ id: 'E-01', verb: 'stop', description: 'Stop AF01', confidence: 1, reasons: [] }],
      cells: [],
    };
    expect(ceMatrixSchema.safeParse(ok).success).toBe(true);
    const dup = { ...ok, causes: [...ok.causes, { ...ok.causes[0] }] };
    expect(ceMatrixSchema.safeParse(dup).success).toBe(false);
    expect(ceMatrixSchema.parse(ok).causes[0]?.reasons).toEqual([]);
  });

  it('JSON Schema cho editor có đủ 3 mảng causes/effects/cells', () => {
    const schema = ceMatrixJsonSchema as { properties?: Record<string, unknown> };
    expect(Object.keys(schema.properties ?? {}).sort()).toEqual(['causes', 'cells', 'effects']);
  });
});

describe('ceProfileSchema', () => {
  it('chấp nhận profile transposed (B27): causeColumns là số hàng, firstCauseRow là cột', () => {
    const p = ceProfileSchema.parse({
      name: 'transposed',
      orientation: 'causesInColumns',
      causeColumns: { id: 1, tag: 2, description: 3, condition: 4, delay: null },
      effectHeaderRows: { equipment: 5, action: 6 },
      firstCauseRow: 7,
      firstEffectColumn: 'F',
    });
    expect(p.orientation).toBe('causesInColumns');
    expect(p.causeColumns.id).toBe(1);
  });
});
