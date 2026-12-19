// Test defs std block — bảng O (STATE §20), tính tay từ M1 §3.4/§9.
// P5.0 (OQ-400, probe FB_Probe 2026-11-30): TON/TOF/TP 16 byte,
// CTU/CTD/CTUD 6 byte; R_TRIG/SR/RS 1 byte. TONR 16 byte (T-OQ-021,
// đo rig TIA V21 2026-12-18: tonr1 @88, PT+4, ET+8, IN+12.1, Q+12.2,
// field kế @+16 — không có `_accum` riêng).
// expectedFrom: 'spec' (OQ-174) — riêng offset/bit TIA lấy từ probe.

import { describe, expect, it } from 'vitest';
import type { IrField } from '../ir.js';
import { getStdBlockDef, stdBlockInterface, STD_BLOCKS } from './defs.js';

/** Dạng gọn để deep-equal layout: [tên, kiểu, byteOffset, bitOffset|null, size, hidden?]. */
function compact(fields: IrField[]): [string, string, number, number | null, number, boolean][] {
  return fields.map((f) => [
    f.name,
    f.type as string,
    f.byteOffset,
    f.bitOffset ?? null,
    f.size,
    f.hidden ?? false,
  ]);
}

describe('std defs — layout bảng O (M1 §3.4)', () => {
  it('đủ 11 block', () => {
    expect([...STD_BLOCKS.keys()].sort()).toEqual([
      'CTD',
      'CTU',
      'CTUD',
      'F_TRIG',
      'RS',
      'R_TRIG',
      'SR',
      'TOF',
      'TON',
      'TONR',
      'TP',
    ]);
  });

  it('R_TRIG: CLK@0.0, Q@0.1, _m@0.2 (ẩn), size 2 (giữ nguyên P5.0 — không có bằng chứng probe)', () => {
    const def = getStdBlockDef('R_TRIG');
    expect(def).toBeDefined();
    expect(compact(def?.layout ?? [])).toEqual([
      ['CLK', 'Bool', 0, 0, 1, false],
      ['Q', 'Bool', 0, 1, 1, false],
      ['_m', 'Bool', 0, 2, 1, true],
    ]);
    expect(def?.size).toBe(2);
  });

  it('F_TRIG: CLK@0.0, Q@0.1, _m@0.2 (ẩn), size 2 (giữ nguyên P5.0 — không có bằng chứng probe)', () => {
    const def = getStdBlockDef('F_TRIG');
    expect(def).toBeDefined();
    expect(compact(def?.layout ?? [])).toEqual([
      ['CLK', 'Bool', 0, 0, 1, false],
      ['Q', 'Bool', 0, 1, 1, false],
      ['_m', 'Bool', 0, 2, 1, true],
    ]);
    expect(def?.size).toBe(2);
  });

  it('SR: S1@0.0, R@0.1, Q1@0.2, size 2 (giữ nguyên P5.0; không hidden)', () => {
    const def = getStdBlockDef('SR');
    expect(def).toBeDefined();
    expect(compact(def?.layout ?? [])).toEqual([
      ['S1', 'Bool', 0, 0, 1, false],
      ['R', 'Bool', 0, 1, 1, false],
      ['Q1', 'Bool', 0, 2, 1, false],
    ]);
    expect(def?.size).toBe(2);
    expect(def?.hidden).toEqual([]);
  });

  it('RS: S@0.0, R1@0.1, Q1@0.2, size 2 (giữ nguyên P5.0; không hidden)', () => {
    const def = getStdBlockDef('RS');
    expect(def).toBeDefined();
    expect(compact(def?.layout ?? [])).toEqual([
      ['S', 'Bool', 0, 0, 1, false],
      ['R1', 'Bool', 0, 1, 1, false],
      ['Q1', 'Bool', 0, 2, 1, false],
    ]);
    expect(def?.size).toBe(2);
    expect(def?.hidden).toEqual([]);
  });

  it('TON: _start@0, PT@4, ET@8, _running@12.0, IN@12.1, Q@12.2, _prevIn@12.3, _reserved0..2@13..15, size 16 (P5.0/OQ-400)', () => {
    const def = getStdBlockDef('TON');
    expect(def).toBeDefined();
    expect(compact(def?.layout ?? [])).toEqual([
      ['_start', 'DInt', 0, null, 4, true],
      ['PT', 'Time', 4, null, 4, false],
      ['ET', 'Time', 8, null, 4, false],
      ['_running', 'Bool', 12, 0, 1, true],
      ['IN', 'Bool', 12, 1, 1, false],
      ['Q', 'Bool', 12, 2, 1, false],
      ['_prevIn', 'Bool', 12, 3, 1, true],
      ['_reserved0', 'Byte', 13, null, 1, true],
      ['_reserved1', 'Byte', 14, null, 1, true],
      ['_reserved2', 'Byte', 15, null, 1, true],
    ]);
    expect(def?.size).toBe(16);
  });

  it('TOF: layout như TON, size 16 (P5.0)', () => {
    const def = getStdBlockDef('TOF');
    expect(def).toBeDefined();
    expect(compact(def?.layout ?? [])).toEqual(compact(getStdBlockDef('TON')?.layout ?? []));
    expect(def?.size).toBe(16);
  });

  it('TP: layout như TON, size 16 (P5.0)', () => {
    const def = getStdBlockDef('TP');
    expect(def).toBeDefined();
    expect(compact(def?.layout ?? [])).toEqual(compact(getStdBlockDef('TON')?.layout ?? []));
    expect(def?.size).toBe(16);
  });

  it('TONR: lõi như TON + R@12.3 (chưa đo), không _accum, size 16 (T-OQ-021, đo rig 2026-12-18)', () => {
    const def = getStdBlockDef('TONR');
    expect(def).toBeDefined();
    expect(compact(def?.layout ?? [])).toEqual([
      ['_start', 'DInt', 0, null, 4, true],
      ['PT', 'Time', 4, null, 4, false],
      ['ET', 'Time', 8, null, 4, false],
      ['_running', 'Bool', 12, 0, 1, true],
      ['IN', 'Bool', 12, 1, 1, false],
      ['Q', 'Bool', 12, 2, 1, false],
      ['R', 'Bool', 12, 3, 1, false],
      ['_prevIn', 'Bool', 12, 4, 1, true],
      ['_reserved0', 'Byte', 13, null, 1, true],
      ['_reserved1', 'Byte', 14, null, 1, true],
      ['_reserved2', 'Byte', 15, null, 1, true],
    ]);
    expect(def?.size).toBe(16);
  });

  it('CTU: CU@0.0, CD@0.1(ẩn), R@0.2, LD@0.3(ẩn), QU@0.4, QD@0.5(ẩn), _prevCU@0.6, PV@2, CV@4, size 6 (P5.0/OQ-400)', () => {
    const def = getStdBlockDef('CTU');
    expect(def).toBeDefined();
    expect(compact(def?.layout ?? [])).toEqual([
      ['CU', 'Bool', 0, 0, 1, false],
      ['CD', 'Bool', 0, 1, 1, true],
      ['R', 'Bool', 0, 2, 1, false],
      ['LD', 'Bool', 0, 3, 1, true],
      ['QU', 'Bool', 0, 4, 1, false],
      ['QD', 'Bool', 0, 5, 1, true],
      ['_prevCU', 'Bool', 0, 6, 1, true],
      ['PV', 'Int', 2, null, 2, false],
      ['CV', 'Int', 4, null, 2, false],
    ]);
    expect(def?.size).toBe(6);
  });

  it('CTD: CU@0.0(ẩn), CD@0.1, R@0.2(ẩn), LD@0.3, QU@0.4(ẩn), QD@0.5, _prevCD@0.6, PV@2, CV@4, size 6 (P5.0/OQ-425)', () => {
    const def = getStdBlockDef('CTD');
    expect(def).toBeDefined();
    expect(compact(def?.layout ?? [])).toEqual([
      ['CU', 'Bool', 0, 0, 1, true],
      ['CD', 'Bool', 0, 1, 1, false],
      ['R', 'Bool', 0, 2, 1, true],
      ['LD', 'Bool', 0, 3, 1, false],
      ['QU', 'Bool', 0, 4, 1, true],
      ['QD', 'Bool', 0, 5, 1, false],
      ['_prevCD', 'Bool', 0, 6, 1, true],
      ['PV', 'Int', 2, null, 2, false],
      ['CV', 'Int', 4, null, 2, false],
    ]);
    expect(def?.size).toBe(6);
  });

  it('CTUD: CU@0.0, CD@0.1, R@0.2, LD@0.3, QU@0.4, QD@0.5, _prevCU@0.6, _prevCD@0.7, PV@2, CV@4, size 6 (P5.0/OQ-400)', () => {
    const def = getStdBlockDef('CTUD');
    expect(def).toBeDefined();
    expect(compact(def?.layout ?? [])).toEqual([
      ['CU', 'Bool', 0, 0, 1, false],
      ['CD', 'Bool', 0, 1, 1, false],
      ['R', 'Bool', 0, 2, 1, false],
      ['LD', 'Bool', 0, 3, 1, false],
      ['QU', 'Bool', 0, 4, 1, false],
      ['QD', 'Bool', 0, 5, 1, false],
      ['_prevCU', 'Bool', 0, 6, 1, true],
      ['_prevCD', 'Bool', 0, 7, 1, true],
      ['PV', 'Int', 2, null, 2, false],
      ['CV', 'Int', 4, null, 2, false],
    ]);
    expect(def?.size).toBe(6);
  });

  it("stdBlockInterface('TON'): input/output đúng, không IN_OUT/temp", () => {
    const iface = stdBlockInterface('TON');
    expect(iface).toEqual({
      input: [
        { name: 'IN', type: 'Bool' },
        { name: 'PT', type: 'Time' },
      ],
      output: [
        { name: 'Q', type: 'Bool' },
        { name: 'ET', type: 'Time' },
      ],
      inout: [],
      static: [],
      temp: [],
    });
  });

  it("R/LD mang init: false (tùy chọn, OQ-181) ở TONR/CTU/CTD/CTUD", () => {
    expect(stdBlockInterface('TONR')?.input).toEqual([
      { name: 'IN', type: 'Bool' },
      { name: 'R', type: 'Bool', init: false },
      { name: 'PT', type: 'Time' },
    ]);
    expect(stdBlockInterface('CTU')?.input).toEqual([
      { name: 'CU', type: 'Bool' },
      { name: 'R', type: 'Bool', init: false },
      { name: 'PV', type: 'Int' },
    ]);
    expect(stdBlockInterface('CTD')?.input).toEqual([
      { name: 'CD', type: 'Bool' },
      { name: 'LD', type: 'Bool', init: false },
      { name: 'PV', type: 'Int' },
    ]);
    expect(stdBlockInterface('CTUD')?.input).toEqual([
      { name: 'CU', type: 'Bool' },
      { name: 'CD', type: 'Bool' },
      { name: 'R', type: 'Bool', init: false },
      { name: 'LD', type: 'Bool', init: false },
      { name: 'PV', type: 'Int' },
    ]);
  });

  it("getStdBlockDef('nope') → undefined; tra cứu không phân biệt hoa/thường", () => {
    expect(getStdBlockDef('nope')).toBeUndefined();
    expect(getStdBlockDef('ton')?.name).toBe('TON');
    expect(getStdBlockDef('CtUd')?.name).toBe('CTUD');
    expect(stdBlockInterface('nope')).toBeUndefined();
  });
});
