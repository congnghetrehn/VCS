// Test trend thuần (P6.4.4): schema pen/widget/file, validate tag,
// CSV step-fill tính tay, khoảng trục auto/shared/fixed.
import { describe, expect, it } from 'vitest';
import { parseHmiScreen, type HmiTrendPen } from './schemas.js';
import { stringifyScreen } from './stringify.js';
import {
  computeTrendRanges,
  parseTrendsFile,
  stepValueAt,
  trendCsv,
  validateTrendPens,
} from './trend.js';
import { validateScreen } from './validate.js';

const pen = (over: Partial<HmiTrendPen> = {}): HmiTrendPen => ({
  id: 'p1',
  tag: 'TT01_PV',
  label: 'Nhiệt độ',
  color: 'token:accent',
  axis: { kind: 'auto' },
  style: 'line',
  ...over,
});

describe('widget trend schema + validate', () => {
  const screen = {
    schemaVersion: 1,
    id: 'overview',
    title: 'Tổng quan',
    widgets: [
      {
        id: 'tr1', type: 'trend', x: 0, y: 0, w: 600, h: 300, windowMs: 300_000,
        pens: [
          { id: 'pv', tag: 'TT01_PV', label: 'PV', color: 'token:accent', axis: { kind: 'fixed', min: 0, max: 100 }, style: 'line', limitLines: [{ at: 90, label: 'HH', color: 'token:fault' }] },
          { id: 'run', expr: 'M01_RUN', label: 'Run', color: 'token:run', style: 'step' },
        ],
      },
    ],
  };
  const ctx = {
    tags: {
      TT01_PV: { type: 'number' as const },
      M01_RUN: { type: 'bool' as const },
      MSG: { type: 'string' as const },
    },
    equipment: {},
    symbols: {},
  };

  it('màn hình trend hợp lệ qua schema + validate, stringify tất định', () => {
    const parsed = parseHmiScreen(screen);
    expect(parsed.ok).toBe(true);
    const validated = validateScreen(screen, ctx);
    expect(validated.ok).toBe(true);
    if (parsed.ok) {
      const once = stringifyScreen(parsed.screen);
      const reparsed = parseHmiScreen(JSON.parse(once) as unknown);
      expect(reparsed.ok).toBe(true);
      if (reparsed.ok) expect(stringifyScreen(reparsed.screen)).toBe(once);
      expect(once).toContain('"type": "trend"');
    }
  });

  it('pen cả tag+expr / không tag-expr / window ngoài khoảng / trục fixed sai bị từ chối', () => {
    const bad = (pens: unknown, windowMs = 300_000): boolean =>
      parseHmiScreen({
        schemaVersion: 1, id: 's', title: 'S',
        widgets: [{ id: 't', type: 'trend', x: 0, y: 0, w: 100, h: 100, windowMs, pens }],
      }).ok;
    expect(bad([{ id: 'a', tag: 'TT01_PV', expr: '1', label: 'A', color: 'token:accent' }])).toBe(false);
    expect(bad([{ id: 'a', label: 'A', color: 'token:accent' }])).toBe(false);
    expect(bad([{ id: 'a', tag: 'TT01_PV', label: 'A', color: 'token:accent' }], 10_000)).toBe(false);
    expect(bad([{ id: 'a', tag: 'TT01_PV', label: 'A', color: 'token:accent', axis: { kind: 'fixed', min: 10, max: 10 } }])).toBe(false);
    expect(bad(Array.from({ length: 9 }, (_, i) => ({ id: `p${String(i)}`, tag: 'TT01_PV', label: 'A', color: 'token:accent' })))).toBe(false);
  });

  it('tag lạ HMI-E002, tag chuỗi + trùng pen HMI-E008, expr lỗi HMI-E004', () => {
    const codes = (pens: HmiTrendPen[]): string[] =>
      validateScreen(
        { schemaVersion: 1, id: 's', title: 'S', widgets: [{ id: 't', type: 'trend', x: 0, y: 0, w: 100, h: 100, windowMs: 60_000, pens }] },
        ctx,
      ).diagnostics.map((d) => d.code);
    expect(codes([pen({ tag: 'NOPE' })])).toContain('HMI-E002');
    expect(codes([pen({ tag: 'MSG' })])).toContain('HMI-E008');
    expect(codes([pen(), pen()])).toContain('HMI-E008');
    expect(codes([pen({ tag: undefined, expr: 'NOPE_TAG + 1' })])).toContain('HMI-E004');
  });
});

describe('parseTrendsFile + validateTrendPens', () => {
  it('mặc định retention giữ vô hạn, trends rỗng', () => {
    const r = parseTrendsFile({ schemaVersion: 1 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.file.retention).toEqual({ sampleMs: 1000, maxAgeMs: null, maxPointsPerTag: null });
      expect(r.file.trends).toEqual([]);
    }
  });

  it('trùng id trend/pen, khóa lạ, sampleMs ngoài khoảng → HMI-E008', () => {
    const trend = { id: 'a', title: 'A', windowMs: 60_000, pens: [{ id: 'p', tag: 'T', label: 'P', color: 'token:accent' }] };
    for (const value of [
      { schemaVersion: 1, trends: [trend, trend] },
      { schemaVersion: 1, trends: [{ ...trend, pens: [trend.pens[0], trend.pens[0]] }] },
      { schemaVersion: 1, bogus: true },
      { schemaVersion: 1, retention: { sampleMs: 50 } },
    ]) {
      const r = parseTrendsFile(value);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.diagnostics.every((d) => d.code === 'HMI-E008')).toBe(true);
    }
  });

  it('validateTrendPens: expr pen không kiểm tag', () => {
    expect(validateTrendPens([pen({ tag: undefined, expr: '1+1' })], {}, 'trend')).toEqual([]);
  });
});

describe('trendCsv + stepValueAt (tính tay)', () => {
  it('step-fill hợp mốc, trống trước mẫu đầu, BOM, chống formula injection', () => {
    const { csv, rows, truncated } = trendCsv([
      { label: '=PV', points: [{ t: 0, v: 20 }, { t: 1000, v: 20.5 }, { t: 2000, v: 21 }] },
      { label: 'Run', points: [{ t: 0, v: 0 }, { t: 2000, v: 1 }, { t: 3000, v: 0 }] },
    ]);
    expect(rows).toBe(4);
    expect(truncated).toBe(false);
    expect(csv).toBe("﻿sim_ms,'=PV,Run\n0,20,0\n1000,20.5,0\n2000,21,1\n3000,21,0\n");
    expect(stepValueAt([{ t: 1000, v: 5 }], 999)).toBeUndefined();
    expect(stepValueAt([{ t: 1000, v: 5 }], 1000)).toBe(5);
  });

  it('gate P6.4.4: formula có khoảng trắng đầu bị chặn; anchor chỉ step-fill không sinh hàng', () => {
    const { csv, rows } = trendCsv([
      { label: ' =PV', points: [{ t: 2000, v: 21 }], anchor: { t: 0, v: 20 } },
      { label: 'Run', points: [{ t: 1000, v: 1 }] },
    ]);
    expect(rows).toBe(2);
    expect(csv).toBe("﻿sim_ms,' =PV,Run\n1000,20,1\n2000,21,1\n");
  });

  it('trần hàng + truncated lộ rõ', () => {
    const points = Array.from({ length: 10 }, (_, i) => ({ t: i * 1000, v: i }));
    const r = trendCsv([{ label: 'A', points }], { maxRows: 3 });
    expect(r.rows).toBe(3);
    expect(r.truncated).toBe(true);
  });
});

describe('computeTrendRanges', () => {
  it('fixed giữ nguyên, auto đệm 5% + limit, shared hợp, rỗng [0,1], hằng ±0,5', () => {
    const pens = [
      pen({ id: 'f', axis: { kind: 'fixed', min: 0, max: 100 } }),
      pen({ id: 'a', limitLines: [{ at: 90, color: 'token:fault' }] }),
      pen({ id: 's1', axis: { kind: 'shared' } }),
      pen({ id: 's2', axis: { kind: 'shared' } }),
      pen({ id: 'e' }),
      pen({ id: 'c' }),
    ];
    const ranges = computeTrendRanges(pens, {
      f: [{ t: 0, v: 50 }],
      a: [{ t: 0, v: 10 }, { t: 1, v: 50 }],
      s1: [{ t: 0, v: 0 }, { t: 1, v: 10 }],
      s2: [{ t: 0, v: 20 }, { t: 1, v: 30 }],
      c: [{ t: 0, v: 7 }],
    });
    expect(ranges['f']).toEqual([0, 100]);
    expect(ranges['a']).toEqual([6, 94]); // [10,90] đệm 4
    expect(ranges['s1']).toEqual([-1.5, 31.5]);
    expect(ranges['s2']).toEqual([-1.5, 31.5]);
    expect(ranges['e']).toEqual([0, 1]);
    expect(ranges['c']).toEqual([6.5, 7.5]);
  });
});
