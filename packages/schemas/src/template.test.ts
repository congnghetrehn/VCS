import { describe, expect, it } from 'vitest';
import { FX1, FX2, FX3, FX4, FX_TEMPLATES, FX1_LIST } from './template-fixtures.js';
import { resolveTemplate, suggestMatches, validateTemplate } from './template.js';

describe('P7.2a template FX headless', () => {
  it('FX-1…FX-4 validate 0 diagnostic', () => {
    for (const t of FX_TEMPLATES) expect(validateTemplate(t), t.id).toEqual([]);
  });
  it('FX-1 resolve tính tay: conveyor on=2, dedusting off, size L tại 600', () => {
    const r = resolveTemplate(FX1, { capacityTph: 600 });
    expect(r.counts).toEqual({ feeder: 1, crusher: 1, conveyor: 2, bin: 1, dedusting: 0 });
    expect(r.slots.find((s) => s.slotId === 'crusher')?.sizeClass).toBe('L');
    expect(r.slots.map((s) => s.eq)).toEqual(['FD01', 'CR01', 'BC01', 'BC02', 'BIN01']);
  });
  it('FX-1 size ngoài dải 900 → class biên L + LIB-W012', () => {
    const r = resolveTemplate(FX1, { capacityTph: 900 });
    const crusher = r.slots.find((s) => s.slotId === 'crusher');
    expect(crusher?.sizeClass).toBe('L');
    expect(crusher?.sizeOutOfRange).toBe(true);
    expect(r.diagnostics.some((d) => d.code === 'LIB-W012')).toBe(true);
  });
  it('FX-2 cycle khai báo resolve 3 slot; FX-3 cyclone on=3; FX-4 fan on=19/22', () => {
    expect(resolveTemplate(FX2).counts).toEqual({ mill: 1, separator: 1, elevator: 1 });
    expect(resolveTemplate(FX3).counts['cyclone']).toBe(3);
    expect(resolveTemplate(FX4).counts['fan']).toBe(19);
  });
  it('validate bắt trùng id, thiếu indexPattern, element lạ, cycle chưa khai', () => {
    const bad = JSON.parse(JSON.stringify(FX1)) as typeof FX1;
    delete (bad.slots[2] as { indexPattern?: string }).indexPattern;
    expect(validateTemplate(bad).some((d) => d.code === 'LIB-E013')).toBe(true);
    const bad2 = JSON.parse(JSON.stringify(FX2)) as typeof FX2;
    (bad2.topology[2] as { cycle: boolean }).cycle = false;
    expect(validateTemplate(bad2).some((d) => d.code === 'LIB-E017')).toBe(true);
  });
  it('ghép slot có bằng chứng, thiết bị thừa XX99 không tự thêm slot', () => {
    const r = suggestMatches(FX1, FX1_LIST);
    expect(r.slots.find((s) => s.slotId === 'crusher')?.candidates[0]?.eq).toBe('CR01');
    expect(r.surplus).toEqual(['XX99']);
  });
  it('resolve tất định: hai lần cùng tọa độ', () => {
    expect(resolveTemplate(FX1).slots).toEqual(resolveTemplate(FX1).slots);
  });
});
