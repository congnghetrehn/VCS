// Test trace artifact recording (P6.2.5 commit 1).
import { describe, expect, it } from 'vitest';
import {
  buildTraceIndex,
  downsampleTracePoints,
  parseRecordingTrace,
  serializeRecordingTrace,
  traceStateAt,
  traceToCsv,
  type RecordingTraceFile,
} from './recording-trace.js';
import { RecordingFormatError } from './recording.js';

function sample(): RecordingTraceFile {
  return {
    header: {
      schema: 'vcs-recording-trace',
      version: 1,
      recordingId: 'rec-1',
      provenance: 'derived-replay',
      deterministic: true,
      expectedHash: 'a'.repeat(64),
      actualHash: 'a'.repeat(64),
      status: 'matched',
      stepMs: 100,
      startSimTimeMs: 0,
      totalSteps: 10,
      tags: [
        { name: 'RUN_FB', kind: 'bool' },
        { name: 'LEVEL', kind: 'number' },
      ],
      coverage: {
        capturedTags: 2,
        skippedStringTags: ['MSG'],
        skippedMdbTags: ['DB1.X'],
        droppedTotal: 0,
      },
    },
    points: [
      { tag: 'RUN_FB', offset: 0, simTimeMs: 0, value: false },
      { tag: 'LEVEL', offset: 0, simTimeMs: 0, value: 10 },
      { tag: 'LEVEL', offset: 3, simTimeMs: 300, value: 25 },
      { tag: 'RUN_FB', offset: 5, simTimeMs: 500, value: true },
      { tag: 'LEVEL', offset: 8, simTimeMs: 800, value: 40 },
    ],
    footer: {
      schema: 'vcs-recording-trace-footer',
      version: 1,
      pointCount: 5,
      droppedTotal: 0,
    },
  };
}

describe('recording trace JSON-lines', () => {
  it('round-trip serialize/parse', () => {
    expect(parseRecordingTrace(serializeRecordingTrace(sample()))).toEqual(sample());
  });

  it('pointCount lệch → REC-E003', () => {
    const f = sample();
    f.footer.pointCount = 99;
    expect(() => parseRecordingTrace(serializeRecordingTrace(f))).toThrow(RecordingFormatError);
  });

  it('tag lạ trong điểm → REC-E003', () => {
    const f = sample();
    f.points.push({ tag: 'NOPE', offset: 9, simTimeMs: 900, value: 1 });
    f.footer.pointCount = 6;
    expect(() => parseRecordingTrace(serializeRecordingTrace(f))).toThrow(/NOPE/);
  });

  it('offset lùi → REC-E003', () => {
    const f = sample();
    f.points[3] = { tag: 'RUN_FB', offset: 2, simTimeMs: 200, value: true };
    expect(() => parseRecordingTrace(serializeRecordingTrace(f))).toThrow(/offset lùi/);
  });

  it('offset vượt totalSteps → REC-E003', () => {
    const f = sample();
    f.points.push({ tag: 'LEVEL', offset: 11, simTimeMs: 1100, value: 1 });
    f.footer.pointCount = 6;
    expect(() => parseRecordingTrace(serializeRecordingTrace(f))).toThrow(/vượt totalSteps/);
  });

  it('file cắt (thiếu footer) → REC-E003', () => {
    const text = serializeRecordingTrace(sample()).split('\n').slice(0, 3).join('\n');
    expect(() => parseRecordingTrace(text)).toThrow(RecordingFormatError);
  });
});

describe('traceStateAt', () => {
  it('giá trị tại offset giữa các điểm đổi', () => {
    const idx = buildTraceIndex(sample());
    const s = traceStateAt(idx, 4);
    expect(s.values).toEqual([
      { tag: 'RUN_FB', kind: 'bool', value: false, pointOffset: 0, simTimeMs: 0 },
      { tag: 'LEVEL', kind: 'number', value: 25, pointOffset: 3, simTimeMs: 300 },
    ]);
  });

  it('offset cuối + tag chọn lọc + tag lạ liệt kê', () => {
    const idx = buildTraceIndex(sample());
    const s = traceStateAt(idx, 10, ['LEVEL', 'NOPE']);
    expect(s.values[0]?.value).toBe(40);
    expect(s.unknownTags).toEqual(['NOPE']);
  });

  it('1M điểm state query đúng giá trị (đo thời gian ở apps/server perf test)', () => {
    const points = [];
    for (let i = 0; i < 1_000_000; i++) {
      points.push({ tag: 'LEVEL', offset: i, simTimeMs: i * 10, value: i % 100 });
    }
    const file: RecordingTraceFile = {
      header: {
        ...sample().header,
        totalSteps: 1_000_000,
        tags: [{ name: 'LEVEL', kind: 'number' }],
      },
      points,
      footer: { schema: 'vcs-recording-trace-footer', version: 1, pointCount: points.length, droppedTotal: 0 },
    };
    const idx = buildTraceIndex(file);
    expect(traceStateAt(idx, 500_123).values[0]?.value).toBe(23);
  });
});

describe('downsample + csv', () => {
  it('downsample giữ min/max + đầu/cuối, cờ tường minh', () => {
    const points = Array.from({ length: 1000 }, (_, i) => ({
      tag: 'LEVEL',
      offset: i,
      simTimeMs: i * 10,
      value: i === 500 ? 999 : i % 10,
    }));
    const r = downsampleTracePoints(points, 100);
    expect(r.downsampled).toBe(true);
    expect(r.points.length).toBeLessThanOrEqual(102);
    expect(r.points.some((p) => p.value === 999)).toBe(true);
    expect(r.points[0]?.offset).toBe(0);
    expect(r.points[r.points.length - 1]?.offset).toBe(999);
  });

  it('ít điểm hơn trần → nguyên vẹn không downsample', () => {
    const r = downsampleTracePoints(sample().points, 100);
    expect(r.downsampled).toBe(false);
    expect(r.points).toHaveLength(5);
  });

  it('CSV header + lọc tag', () => {
    const csv = traceToCsv(sample(), ['LEVEL']);
    expect(csv.split('\n')[0]).toBe('offset,simTimeMs,tag,value');
    expect(csv).toContain('3,300,LEVEL,25');
    expect(csv).not.toContain('RUN_FB');
  });
});
