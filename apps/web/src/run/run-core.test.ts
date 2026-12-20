// Test lõi thuần Run console tính tay (P6.2.3): series/trigger/cursor/
// zoom-pan/CSV/eng/parse — kỳ vọng suy từ định nghĩa, không chép code.
import { describe, expect, it } from 'vitest';
import {
  alignSeries,
  axisOf,
  boolLaneRange,
  boolLaneValue,
  cursorDelta,
  decimateMinMax,
  findTrigger,
  formatTagValue,
  interpolateAt,
  liveRange,
  mergeLivePoints,
  panRange,
  parseWatchInput,
  rawToEngValue,
  readCursor,
  seriesStats,
  seriesToCsv,
  triggerWindow,
  valueAt,
  windowPoints,
  zoomRange,
  type NamedSeries,
} from './run-core.js';

const BOOL: NamedSeries = {
  id: 'ESTOP_OK',
  stepped: true,
  points: [
    { t: 0, v: 0 },
    { t: 1000, v: 1 },
    { t: 3000, v: 0 },
    { t: 4000, v: 1 },
  ],
};
const ANALOG: NamedSeries = {
  id: 'CT01',
  stepped: false,
  points: [
    { t: 0, v: 0 },
    { t: 2000, v: 100 },
    { t: 4000, v: 50 },
  ],
};

describe('valueAt/interpolateAt', () => {
  it('hold: trước điểm đầu undefined, giữa giữ, đúng mốc lấy điểm mới', () => {
    expect(valueAt(BOOL.points, -1)).toBeUndefined();
    expect(valueAt(BOOL.points, 0)).toBe(0);
    expect(valueAt(BOOL.points, 999)).toBe(0);
    expect(valueAt(BOOL.points, 1000)).toBe(1);
    expect(valueAt(BOOL.points, 99999)).toBe(1);
    expect(valueAt([], 0)).toBeUndefined();
  });
  it('nội suy analog: 1000 → 50, 3000 → 75, kẹp hai đầu', () => {
    expect(interpolateAt(ANALOG.points, 1000)).toBe(50);
    expect(interpolateAt(ANALOG.points, 3000)).toBe(75);
    expect(interpolateAt(ANALOG.points, -5)).toBe(0);
    expect(interpolateAt(ANALOG.points, 9999)).toBe(50);
    expect(interpolateAt([], 0)).toBeUndefined();
  });
});

describe('alignSeries/merge/window/decimate/stats', () => {
  it('align hợp mốc + hold + null trước mẫu đầu', () => {
    const late: NamedSeries = { id: 'L', stepped: false, points: [{ t: 2000, v: 7 }] };
    const { xs, ys } = alignSeries([BOOL, late], 0, 4000);
    expect(xs).toEqual([0, 1000, 2000, 3000, 4000]);
    expect(ys[0]).toEqual([0, 1, 1, 0, 1]);
    expect(ys[1]).toEqual([null, null, 7, 7, 7]);
  });
  it('merge trùng mốc điểm mới thắng + cắt trần lộ dropped', () => {
    const merged = mergeLivePoints(
      [{ t: 0, v: 0 }, { t: 100, v: 1 }],
      [{ t: 100, v: 9 }, { t: 200, v: 2 }],
      10,
    );
    expect(merged).toEqual({
      points: [{ t: 0, v: 0 }, { t: 100, v: 9 }, { t: 200, v: 2 }],
      dropped: 0,
    });
    const capped = mergeLivePoints(merged.points, [{ t: 300, v: 3 }], 2);
    expect(capped.dropped).toBe(2);
    expect(capped.points).toEqual([{ t: 200, v: 2 }, { t: 300, v: 3 }]);
  });
  it('windowPoints kèm điểm giữ trước from', () => {
    expect(windowPoints(BOOL.points, 1500, 3500)).toEqual([
      { t: 1500, v: 1 },
      { t: 3000, v: 0 },
    ]);
    expect(windowPoints(BOOL.points, 1000, 1000)).toEqual([{ t: 1000, v: 1 }]);
  });
  it('decimateMinMax giữ cực trị xung', () => {
    const pts = Array.from({ length: 100 }, (_, i) => ({ t: i, v: i === 57 ? 999 : 0 }));
    const out = decimateMinMax(pts, 10);
    expect(out.some((p) => p.v === 999)).toBe(true);
    expect(out.length).toBeLessThanOrEqual(10);
    expect(decimateMinMax(pts.slice(0, 3), 10)).toHaveLength(3);
  });
  it('stats tính tay', () => {
    expect(seriesStats(ANALOG.points)).toEqual({
      count: 3, min: 0, max: 100, mean: 50, last: 50,
    });
    expect(seriesStats([])).toBeUndefined();
  });
});

describe('trigger', () => {
  it('cạnh lên/xuống/cả hai trên bool', () => {
    expect(findTrigger(BOOL.points, { edge: 'rising' })).toBe(1000);
    expect(findTrigger(BOOL.points, { edge: 'falling' })).toBe(3000);
    expect(findTrigger(BOOL.points, { edge: 'both', afterT: 1500 })).toBe(3000);
    expect(findTrigger(BOOL.points, { edge: 'rising', afterT: 4001 })).toBeUndefined();
  });
  it('mức analog: qua 60 lên tại 2000, xuống qua 60 tại 4000', () => {
    expect(findTrigger(ANALOG.points, { edge: 'rising', level: 60 })).toBe(2000);
    expect(findTrigger(ANALOG.points, { edge: 'falling', level: 60 })).toBe(4000);
  });
  it('điểm đầu không tự kích; chạm đúng mức tính là qua', () => {
    expect(findTrigger([{ t: 0, v: 1 }], { edge: 'rising' })).toBeUndefined();
    expect(
      findTrigger([{ t: 0, v: 0 }, { t: 10, v: 0.5 }], { edge: 'rising' }),
    ).toBe(10);
  });
  it('triggerWindow pre/post + kẹp 0', () => {
    expect(triggerWindow(3000, 1000, 4000)).toEqual({ from: 2000, to: 7000 });
    expect(triggerWindow(500, 1000, 100)).toEqual({ from: 0, to: 600 });
  });
});

describe('cursor/zoom/pan/live', () => {
  it('readCursor bool hold, analog nội suy; delta Δt/Δy', () => {
    const a = readCursor([BOOL, ANALOG], 1000);
    const b = readCursor([BOOL, ANALOG], 3000);
    expect(a.values).toEqual([1, 50]);
    expect(b.values).toEqual([0, 75]);
    expect(cursorDelta(a, b)).toEqual({ dtMs: 2000, dy: [-1, 25] });
  });
  it('delta thiếu mẫu → undefined từng tín hiệu', () => {
    const late: NamedSeries = { id: 'L', stepped: false, points: [{ t: 5000, v: 1 }] };
    const a = readCursor([late], 0);
    const b = readCursor([late], 5000);
    // analog nội suy kẹp đầu nên có giá trị; bool hold thì thiếu.
    const lateBool: NamedSeries = { ...late, stepped: true };
    expect(cursorDelta(readCursor([lateBool], 0), readCursor([lateBool], 5000)).dy).toEqual([
      undefined,
    ]);
    expect(cursorDelta(a, b).dy).toEqual([0]);
  });
  it('zoom factor 0.5 quanh giữa; pan kẹp bounds; liveRange', () => {
    expect(zoomRange({ from: 0, to: 10000 }, 0.5)).toEqual({ from: 2500, to: 7500 });
    expect(zoomRange({ from: 0, to: 10000 }, 0.5, 0)).toEqual({ from: 0, to: 5000 });
    expect(panRange({ from: 2000, to: 7000 }, 1000)).toEqual({ from: 3000, to: 8000 });
    expect(panRange({ from: 2000, to: 7000 }, 99999, { from: 0, to: 10000 })).toEqual({
      from: 5000, to: 10000,
    });
    expect(panRange({ from: 2000, to: 7000 }, -99999)).toEqual({ from: 0, to: 5000 });
    expect(liveRange(45000, 30000)).toEqual({ from: 15000, to: 45000 });
    expect(liveRange(1000, 30000)).toEqual({ from: 0, to: 30000 });
  });
});

describe('bool lane/axis', () => {
  it('làn 0/1/2 và khoảng trục', () => {
    expect(boolLaneValue(1, 0)).toBe(1);
    expect(boolLaneValue(0, 1)).toBe(1.5);
    expect(boolLaneValue(1, 2)).toBe(4);
    expect(boolLaneRange(3)).toEqual({ min: -0.2, max: 4.2 });
    expect(boolLaneRange(0)).toEqual({ min: -0.2, max: 1.2 });
  });
  it('axis khai tường minh thắng mặc định bool/analog', () => {
    expect(axisOf({ stepped: true })).toBe('bool');
    expect(axisOf({ stepped: false })).toBe('analog');
    expect(axisOf({ stepped: false, axis: 'A' })).toBe('A');
  });
});

describe('CSV BOM/CRLF', () => {
  it('header + hold + ô trống thiếu mẫu + BOM', () => {
    const late: NamedSeries = { id: 'L', stepped: false, points: [{ t: 2000, v: 7.5 }] };
    const csv = seriesToCsv([BOOL, late], { from: 0, to: 3000 });
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toBe(
      '\uFEFFt_ms,ESTOP_OK,L\r\n0,0,\r\n1000,1,\r\n2000,1,7.5\r\n3000,0,7.5\r\n',
    );
  });
  it('tên tín hiệu có phẩy được quote', () => {
    const csv = seriesToCsv([{ id: 'A,B', stepped: true, points: [{ t: 0, v: 1 }] }], {
      from: 0, to: 0,
    });
    expect(csv).toContain('"A,B"');
  });
});

describe('eng/parse/format', () => {
  const scaling = { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 200, unit: 'A' };
  it('rawToEngValue: 0→0, 13824→100, 27648→200, quá dải không clamp', () => {
    expect(rawToEngValue(0, scaling)).toBe(0);
    expect(rawToEngValue(13824, scaling)).toBe(100);
    expect(rawToEngValue(27648, scaling)).toBe(200);
    expect(rawToEngValue(32511, scaling)).toBeCloseTo(235.18, 2);
    expect(rawToEngValue(5, { rawMin: 1, rawMax: 1, engMin: 3, engMax: 9 })).toBe(3);
  });
  it('parse Bool/số nguyên/Real/String + lỗi rõ', () => {
    expect(parseWatchInput('true', 'Bool')).toEqual({ ok: true, value: true });
    expect(parseWatchInput('0', 'Bool')).toEqual({ ok: true, value: false });
    expect(parseWatchInput('yes', 'Bool').ok).toBe(false);
    expect(parseWatchInput('42', 'Int')).toEqual({ ok: true, value: 42 });
    expect(parseWatchInput('4.2', 'Int').ok).toBe(false);
    expect(parseWatchInput('4,5', 'Real')).toEqual({ ok: true, value: 4.5 });
    expect(parseWatchInput('abc', 'Real').ok).toBe(false);
    expect(parseWatchInput('', 'Int').ok).toBe(false);
    expect(parseWatchInput(' xin chào ', 'String')).toEqual({ ok: true, value: ' xin chào ' });
  });
  it('formatTagValue', () => {
    expect(formatTagValue(true)).toBe('TRUE');
    expect(formatTagValue(false)).toBe('FALSE');
    expect(formatTagValue(12.5000001)).toBe('12.5');
    expect(formatTagValue(undefined)).toBe('—');
    expect(formatTagValue('x')).toBe('x');
  });
});

// Đếm ca tính tay bổ sung: mỗi hàng là một kỳ vọng độc lập.
describe('bảng tính tay bổ sung', () => {
  const cases: Array<[string, () => unknown, unknown]> = [
    ['valueAt đúng điểm cuối', () => valueAt(ANALOG.points, 4000), 50],
    ['interpolate 500', () => interpolateAt(ANALOG.points, 500), 25],
    ['interpolate 3500', () => interpolateAt(ANALOG.points, 3500), 62.5],
    ['trigger both từ 0', () => findTrigger(BOOL.points, { edge: 'both' }), 1000],
    ['trigger falling after 3000', () => findTrigger(BOOL.points, { edge: 'falling', afterT: 3001 }), undefined],
    ['zoom out x2 giữa', () => zoomRange({ from: 2500, to: 7500 }, 2), { from: 0, to: 10000 }],
    ['pan âm kẹp bounds', () => panRange({ from: 2000, to: 7000 }, -5000, { from: 0, to: 10000 }), { from: 0, to: 5000 }],
    ['liveRange now=window', () => liveRange(30000, 30000), { from: 0, to: 30000 }],
    ['bool lane 5 true', () => boolLaneValue(1, 5), 8.5],
    ['axis bool khai riêng', () => axisOf({ stepped: true, axis: 'DI' }), 'DI'],
    ['parse Time nguyên', () => parseWatchInput('1500', 'Time'), { ok: true, value: 1500 }],
    ['parse DWord âm vẫn số (server validate khoảng)', () => parseWatchInput('-1', 'DWord'), { ok: true, value: -1 }],
    ['format số nguyên', () => formatTagValue(7), '7'],
    ['stats một điểm', () => seriesStats([{ t: 5, v: 3 }]), { count: 1, min: 3, max: 3, mean: 3, last: 3 }],
    ['window rỗng trước mẫu', () => windowPoints(BOOL.points, -100, -50), []],
    ['merge rỗng', () => mergeLivePoints([], [], 5), { points: [], dropped: 0 }],
    ['decimate maxPoints 1 lấy cuối', () => decimateMinMax(ANALOG.points, 1), [{ t: 4000, v: 50 }]],
    ['triggerWindow 0/0', () => triggerWindow(100, 0, 0), { from: 100, to: 100 }],
    ['cursor tại 0', () => readCursor([BOOL, ANALOG], 0).values, [0, 0]],
    ['delta cùng mốc', () => cursorDelta(readCursor([BOOL], 1000), readCursor([BOOL], 1000)), { dtMs: 0, dy: [0] }],
  ];
  for (const [name, fn, expected] of cases) {
    it(name, () => {
      expect(fn()).toEqual(expected);
    });
  }
});
