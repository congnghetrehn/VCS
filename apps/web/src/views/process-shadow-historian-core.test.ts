// Test logic thuần panel shadow/historian (P6.5.3 Q2/Q3): header
// CSV gợi ý mapping, kiểm draft mapping (trùng cột/thiếu bắt buộc/
// đơn vị), đích probe gồm đầu ra phụ, biểu đồ chồng/trend, tóm tắt
// duyệt tay. Server vẫn kiểm strict PRC-E011/E013 khi compare.
import { describe, expect, it } from 'vitest';
import type { HistorianCompareResultDto } from '@vcs/schemas';
import {
  buildHistorianMapping,
  historianInputDrafts,
  historianReviewSummary,
  historianTargetOptions,
  overlayChart,
  parseCsvHeaders,
  suggestColumn,
  suggestTimeColumn,
  trendChart,
  trendKeys,
  type HistorianGraph,
} from './process-shadow-historian-core.js';

const graph: HistorianGraph = {
  declaredInputs: [
    { name: 'feed', unit: 't/h' },
    { name: 'bias', unit: 'mbar', default: 0 },
  ],
  externalInputs: ['FN01.speedPct'],
  outputs: [{ name: 'pressure', from: 'bed.out', unit: 'mbar' }],
  blocks: [
    {
      id: 'bed',
      type: 'PowerLawResistance',
      inputs: { in: 'input:feed' },
      params: {},
      unit: 'mbar',
      stateful: false,
      outputUnits: { out: 'mbar', pct: '%' },
    },
  ],
  catalog: [
    {
      type: 'PowerLawResistance',
      inputs: ['in'],
      optionalInputs: [],
      outputs: ['out', 'pct'],
      stateful: false,
      description: 'bed',
      params: [],
    },
  ],
};

describe('process-shadow-historian-core', () => {
  it('parseCsvHeaders: BOM/quote/CRLF, quote không đóng thì không gợi ý', () => {
    expect(parseCsvHeaders('\uFEFFtime,feed,"bed,pct"\r\n0,1,2\r\n')).toEqual([
      'time',
      'feed',
      'bed,pct',
    ]);
    expect(parseCsvHeaders('"time\nstamp",pressure\n')).toEqual([
      'time\nstamp',
      'pressure',
    ]);
    expect(parseCsvHeaders('"time,feed\n0,1')).toEqual([]);
    expect(parseCsvHeaders('')).toEqual([]);
  });

  it('gợi ý cột thời gian + cột đích theo tên chuẩn hóa', () => {
    const headers = ['feed', 'timestamp_s', 'bed_pct', 'pressure'];
    expect(suggestTimeColumn(headers)).toBe('timestamp_s');
    expect(suggestTimeColumn(['x', 'y'])).toBe('x');
    expect(suggestColumn(headers, 'bed.pct')).toBe('bed_pct');
    expect(suggestColumn(headers, 'khong-co')).toBe('');
  });

  it('đích probe: output + block + đầu ra phụ kèm đơn vị suy được', () => {
    expect(historianTargetOptions(graph)).toEqual([
      { target: 'pressure', unit: 'mbar' },
      { target: 'bed', unit: 'mbar' },
      { target: 'bed.pct', unit: '%' },
    ]);
    expect(historianInputDrafts(graph, ['feed'])).toEqual([
      { name: 'feed', column: 'feed', unit: 't/h', required: true },
      { name: 'bias', column: '', unit: 'mbar', required: false },
      { name: 'FN01.speedPct', column: '', unit: '', required: true },
    ]);
  });

  it('buildHistorianMapping: hợp lệ bỏ input có default chưa map', () => {
    const built = buildHistorianMapping({
      csv: 'time,feed,speed,pressure\n0,1,2,3',
      headers: ['time', 'feed', 'speed', 'pressure'],
      timeColumn: 'time',
      timeUnit: 's',
      inputs: [
        { name: 'feed', column: 'feed', unit: 't/h', required: true },
        { name: 'bias', column: '', unit: 'mbar', required: false },
        { name: 'FN01.speedPct', column: 'speed', unit: '%', required: true },
      ],
      probes: [{ column: 'pressure', target: 'pressure', unit: 'mbar' }],
    });
    expect(built.errors).toEqual([]);
    expect(built.mapping?.inputs).toHaveLength(2);
    expect(built.mapping?.probes).toEqual([
      { column: 'pressure', target: 'pressure', unit: 'mbar' },
    ]);
  });

  it('buildHistorianMapping: trùng cột/thiếu bắt buộc/thiếu đơn vị bị chặn', () => {
    const built = buildHistorianMapping({
      csv: 'time,feed,pressure\n0,1,2',
      headers: ['time', 'feed', 'pressure'],
      timeColumn: 'time',
      timeUnit: 'ms',
      inputs: [
        { name: 'feed', column: 'feed', unit: 't/h', required: true },
        { name: 'FN01.speedPct', column: '', unit: '', required: true },
      ],
      probes: [{ column: 'feed', target: 'pressure', unit: '' }],
    });
    expect(built.mapping).toBeUndefined();
    expect(built.errors).toEqual(
      expect.arrayContaining(['duplicate', 'required', 'unit']),
    );
    const noProbe = buildHistorianMapping({
      csv: 'time\n0',
      headers: ['time'],
      timeColumn: 'time',
      timeUnit: 'iso',
      inputs: [],
      probes: [],
    });
    expect(noProbe.errors).toContain('probe');
  });

  it('overlayChart/trendChart: cùng thang, một mẫu vẫn hiện điểm', () => {
    const overlay = overlayChart(
      [
        { tMs: 0, csv: 0, model: 1 },
        { tMs: 1000, csv: 10, model: 9 },
      ],
      200,
      100,
    );
    expect(overlay?.min).toBeCloseTo(-0.5);
    expect(overlay?.max).toBeCloseTo(10.5);
    expect(overlay?.csvPoints.split(' ')).toHaveLength(2);
    expect(overlay?.modelPoints.startsWith('0.0,')).toBe(true);
    const single = overlayChart([{ tMs: 5, csv: 2, model: 2 }], 200, 100);
    expect(single?.csvPoints.split(' ')).toHaveLength(2);
    expect(overlayChart([])).toBeUndefined();

    const trend = [
      { tMs: 0, values: { pressure: 1, bed: 2 } },
      { tMs: 100, values: { pressure: 3 } },
    ];
    expect(trendKeys(trend)).toEqual(['pressure', 'bed']);
    const chart = trendChart(trend, 'pressure', 200, 100);
    expect(chart?.last).toBe(3);
    expect(chart?.points.split(' ')).toHaveLength(2);
    expect(trendChart(trend, 'khong-co')).toBeUndefined();
  });

  it('historianReviewSummary: chỉ target/rmse/max/n cho duyệt tay', () => {
    const result = {
      csvSha256: 'a'.repeat(64),
      rows: 2,
      durationMs: 1000,
      stepMs: 100,
      seed: 1,
      probes: [
        {
          target: 'pressure',
          column: 'pressure',
          unit: 'mbar',
          n: 2,
          rmse: 0.5,
          mae: 0.4,
          maxAbsError: 0.7,
          maxAtMs: 1000,
          bias: 0.1,
          samples: [],
          stride: 1,
        },
      ],
      diagnostics: [],
      reportHtml: '<html></html>',
      reportCsv: 'x',
      modelApproved: false,
    } satisfies HistorianCompareResultDto;
    expect(historianReviewSummary(result)).toEqual([
      { target: 'pressure', rmse: 0.5, maxAbsError: 0.7, n: 2 },
    ]);
  });
});
