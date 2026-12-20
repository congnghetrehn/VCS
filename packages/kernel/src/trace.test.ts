// Test TraceStore/HistoryStore (P6.2.1 commit 5): LTTB/min-max tính
// tay, trần RAM cắt + REC-W002 callback, Bool→0/1, reset trục thời gian.
import { describe, expect, it } from 'vitest';
import {
  HistoryStore,
  TRACE_POINT_BYTES,
  TraceStore,
  downsampleLttb,
  downsampleMinMax,
} from './index.js';
import type { TracePoint } from './index.js';

function pts(values: number[]): TracePoint[] {
  return values.map((v, i) => ({ t: i * 100, v }));
}

describe('downsample', () => {
  it('LTTB giữ đầu/cuối + đỉnh xung giữa', () => {
    const input = pts([0, 0, 0, 10, 0, 0, 0, 0, 0, 0]);
    const out = downsampleLttb(input, 5);
    expect(out).toHaveLength(5);
    expect(out[0]).toEqual({ t: 0, v: 0 });
    expect(out[out.length - 1]).toEqual({ t: 900, v: 0 });
    expect(out.some((p) => p.v === 10)).toBe(true);
  });

  it('LTTB không downsample khi đủ chỗ; maxPoints<3 lấy đầu/cuối', () => {
    expect(downsampleLttb(pts([1, 2, 3]), 5)).toHaveLength(3);
    expect(downsampleLttb(pts([1, 2, 3, 4]), 2)).toEqual([
      { t: 0, v: 1 }, { t: 300, v: 4 },
    ]);
  });

  it('min-max giữ cực trị từng bucket theo thứ tự thời gian', () => {
    const out = downsampleMinMax(pts([0, 5, 1, 2, 9, 3, 4, 0]), 4);
    // 2 bucket: [0,5,1,2] min0@0 max5@100; [9,3,4,0] max9@400 min0@700.
    expect(out).toEqual([
      { t: 0, v: 0 }, { t: 100, v: 5 }, { t: 400, v: 9 }, { t: 700, v: 0 },
    ]);
  });

  it('min-max không nuốt xung hẹp', () => {
    const values = new Array<number>(100).fill(0);
    values[57] = 99;
    const out = downsampleMinMax(pts(values), 10);
    expect(out.some((p) => p.v === 99)).toBe(true);
    expect(out.length).toBeLessThanOrEqual(10);
  });
});

describe('TraceStore', () => {
  it('Bool→0/1, chuỗi bỏ qua, trùng t+v bỏ qua', () => {
    const trace = new TraceStore();
    trace.record('BTN', 0, true);
    trace.record('BTN', 100, false);
    trace.record('BTN', 100, false);
    trace.record('MSG', 100, 'xin chào');
    expect(trace.points('BTN')).toEqual([{ t: 0, v: 1 }, { t: 100, v: 0 }]);
    expect(trace.points('MSG')).toEqual([]);
    expect(trace.pointCount).toBe(2);
  });

  it('lọc khoảng from/to', () => {
    const trace = new TraceStore();
    for (let i = 0; i < 10; i += 1) trace.record('X', i * 100, i);
    expect(trace.points('X', 200, 400).map((p) => p.v)).toEqual([2, 3, 4]);
  });

  it('vượt trần RAM: cắt cũ nhất + onTrim (REC-W002)', () => {
    const trims: Array<{ dropped: number; bytes: number }> = [];
    const trace = new TraceStore({
      capBytes: 5 * TRACE_POINT_BYTES,
      onTrim: (dropped, bytes) => { trims.push({ dropped, bytes }); },
    });
    for (let i = 0; i < 12; i += 1) trace.record('X', i * 100, i);
    expect(trace.pointCount).toBeLessThanOrEqual(5);
    expect(trace.droppedTotal).toBe(7);
    expect(trace.points('X').map((p) => p.v)).toEqual([7, 8, 9, 10, 11]);
    expect(trims.length).toBeGreaterThan(0);
    expect(trace.bytesEstimate).toBeLessThanOrEqual(5 * TRACE_POINT_BYTES);
  });

  it('thời gian lùi (reset/restore) xóa trace cũ', () => {
    const trace = new TraceStore();
    trace.record('X', 1000, 1);
    trace.record('X', 1100, 2);
    trace.record('X', 0, 3);
    expect(trace.points('X')).toEqual([{ t: 0, v: 3 }]);
  });

  it('HistoryStore query: downsample + totalInRange + droppedTotal', () => {
    const trace = new TraceStore();
    for (let i = 0; i < 100; i += 1) trace.record('X', i * 100, Math.sin(i / 5));
    const history = new HistoryStore(trace);
    const result = history.query('X', { maxPoints: 10, method: 'lttb' });
    expect(result.points).toHaveLength(10);
    expect(result.totalInRange).toBe(100);
    expect(result.downsampled).toBe(true);
    const raw = history.query('X', { from: 0, to: 400, maxPoints: 500 });
    expect(raw.points).toHaveLength(5);
    expect(raw.downsampled).toBe(false);
    expect(history.query('KHONG_CO').points).toEqual([]);
  });
});

describe('TraceStore/HistoryStore — bổ sung P6.2.1', () => {
  it('cắt trần nhiều tag: tag cũ nhất bị cắt trước, tag mới giữ nguyên', () => {
    const trace = new TraceStore({ capBytes: 6 * TRACE_POINT_BYTES });
    for (let i = 0; i < 4; i += 1) trace.record('OLD', i * 100, i);
    for (let i = 0; i < 4; i += 1) trace.record('NEW', 1000 + i * 100, i);
    expect(trace.pointCount).toBeLessThanOrEqual(6);
    expect(trace.points('NEW')).toHaveLength(4);
    expect(trace.points('OLD').length).toBeLessThan(4);
  });

  it('clear() đặt lại điểm + trục thời gian', () => {
    const trace = new TraceStore();
    trace.record('X', 500, 1);
    trace.clear();
    expect(trace.pointCount).toBe(0);
    trace.record('X', 0, 2);
    expect(trace.points('X')).toEqual([{ t: 0, v: 2 }]);
  });

  it('history minmax qua HistoryStore giữ cực trị + method đúng', () => {
    const trace = new TraceStore();
    for (let i = 0; i < 50; i += 1) trace.record('X', i * 100, i === 25 ? 99 : 0);
    const result = new HistoryStore(trace).query('X', { maxPoints: 10, method: 'minmax' });
    expect(result.method).toBe('minmax');
    expect(result.points.some((p) => p.v === 99)).toBe(true);
  });

  it('điểm cùng t khác v giữ cả hai (flush nhiều lần một mốc)', () => {
    const trace = new TraceStore();
    trace.record('X', 100, 1);
    trace.record('X', 100, 2);
    expect(trace.points('X')).toEqual([{ t: 100, v: 1 }, { t: 100, v: 2 }]);
  });
});

describe('TraceStore — hồi quy hiệu năng gate P6.2.1 (CI shell median)', () => {
  it('trần lớn: cắt có khoảng trễ, onTrim không gọi ở mọi điểm ghi', () => {
    const trims: number[] = [];
    const trace = new TraceStore({
      capBytes: 10_000 * TRACE_POINT_BYTES,
      onTrim: (dropped) => { trims.push(dropped); },
    });
    for (let i = 0; i < 30_000; i += 1) trace.record('X', i, i);
    expect(trace.pointCount).toBeLessThanOrEqual(10_000);
    // 30k điểm qua trần 10k: cắt theo đợt ~1k điểm, không phải ~20k lần.
    expect(trims.length).toBeLessThanOrEqual(25);
    expect(trace.droppedTotal + trace.pointCount).toBe(30_000);
    const pts = trace.points('X');
    expect(pts[pts.length - 1]).toEqual({ t: 29_999, v: 29_999 });
    expect(pts[0]?.t).toBe(trace.droppedTotal);
  });

  it('series dài qua nhiều lần nhân đôi/nén: điểm giữ đúng thứ tự + giá trị', () => {
    const trace = new TraceStore({ capBytes: 3_000 * TRACE_POINT_BYTES });
    for (let i = 0; i < 20_000; i += 1) trace.record('Y', i * 10, i % 7);
    const pts = trace.points('Y');
    expect(pts.length).toBe(trace.pointCount);
    for (let i = 1; i < pts.length; i += 1) {
      expect((pts[i] as TracePoint).t).toBeGreaterThan((pts[i - 1] as TracePoint).t);
    }
    expect(pts[pts.length - 1]).toEqual({ t: 199_990, v: 19_999 % 7 });
  });
});
