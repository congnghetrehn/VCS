// Test historian CSV đối chiếu (P6.5.3 Q3, docs/plans/P6.5.3.md
// mục 3.3): parser strict, RMSE/MAE/max/bias tính tay, nội suy,
// chống CSV injection + HTML escape. Fixture tổng hợp — chỉ kiểm cơ
// chế, không chứng minh mô hình đúng hiện trường (X-010 chưa có).
import { describe, expect, it } from 'vitest';
import type { HistorianMappingDto, ProcessGraphDef } from '@vcs/schemas';
import { compileProcessGraph } from './graph.js';
import {
  compareHistorian,
  escapeHtml,
  historianCsvCell,
  historianReportHtml,
  parseHistorianCsv,
} from './historian.js';

function graphOk(def?: ProcessGraphDef) {
  const r = compileProcessGraph(
    def ?? {
      version: 1,
      stepMs: 100,
      inputs: [{ name: 'feed', unit: 'mbar' }],
      blocks: [{ id: 'g1', type: 'Gain', in: 'input:feed', params: { k: 1 }, unit: 'mbar' }],
      outputs: [{ name: 'pressure', from: 'g1.out', unit: 'mbar' }],
    },
    'plant/process.yaml',
  );
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  if (r.graph === undefined) throw new Error('compile fail');
  return r.graph;
}

const MAPPING: HistorianMappingDto = {
  timeColumn: 'time_s',
  timeUnit: 's',
  inputs: [{ column: 'feed', name: 'feed', unit: 'mbar' }],
  probes: [{ column: 'pressure_csv', target: 'pressure', unit: 'mbar' }],
};

const codes = (ds: Array<{ code: string }>): string[] => ds.map((d) => d.code);

describe('parseHistorianCsv strict', () => {
  it('quote RFC4180 + CRLF + BOM + cột note chứa công thức chưa map hợp lệ', () => {
    const text = '\uFEFFtime_s,feed,note\r\n0,21,"=2+2, vẫn là chữ"\r\n0.1,22,"dòng ""kép"""\r\n';
    const r = parseHistorianCsv(text);
    expect(r.diagnostics).toEqual([]);
    expect(r.csv?.headers).toEqual(['time_s', 'feed', 'note']);
    expect(r.csv?.rows[0]).toEqual(['0', '21', '=2+2, vẫn là chữ']);
    expect(r.csv?.rows[1]?.[2]).toBe('dòng "kép"');
  });

  it('trùng header / lệch cột / hàng trống giữa / quote không đóng / trống: PRC-E013', () => {
    for (const text of [
      'a,a\n1,2\n',
      'a,b\n1\n',
      'a,b\n1,2\n\n3,4\n',
      'a,b\n"1,2\n',
      '',
      'a,b\n',
      'a,,c\n1,2,3\n',
    ]) {
      const r = parseHistorianCsv(text);
      expect(r.csv, text).toBeUndefined();
      expect(codes(r.diagnostics), text).toContain('PRC-E013');
    }
  });

  it('trần cột/ô: >64 cột và ô >4096 ký tự bị PRC-E013', () => {
    const manyCols = `${Array.from({ length: 65 }, (_, i) => `c${String(i)}`).join(',')}\n${Array.from({ length: 65 }, () => '1').join(',')}\n`;
    expect(codes(parseHistorianCsv(manyCols).diagnostics)).toContain('PRC-E013');
    const bigCell = `a,b\n${'x'.repeat(4097)},2\n`;
    expect(codes(parseHistorianCsv(bigCell).diagnostics)).toContain('PRC-E013');
  });
});

describe('compareHistorian tính tay', () => {
  it('csv [0,2,4] model [0,2,2]: RMSE sqrt(4/3), MAE 2/3, max 2 tại 200ms, bias -2/3', () => {
    const csv = ['time_s,feed,pressure_csv', '0,0,0', '0.1,2,2', '0.2,2,4', ''].join('\n');
    const { result, diagnostics } = compareHistorian(graphOk(), csv, MAPPING);
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(codes(diagnostics)).toContain('PRC-W001');
    if (result === undefined) throw new Error('no result');
    expect(result.modelApproved).toBe(false);
    expect(result.rows).toBe(3);
    expect(result.durationMs).toBe(200);
    expect(result.csvSha256).toMatch(/^[0-9a-f]{64}$/);
    const probe = result.probes[0];
    if (probe === undefined) throw new Error('no probe');
    expect(probe.n).toBe(3);
    expect(probe.rmse).toBeCloseTo(Math.sqrt(4 / 3), 12);
    expect(probe.mae).toBeCloseTo(2 / 3, 12);
    expect(probe.maxAbsError).toBe(2);
    expect(probe.maxAtMs).toBe(200);
    expect(probe.bias).toBeCloseTo(-2 / 3, 12);
    expect(probe.samples.map((s) => s.model)).toEqual([0, 2, 2]);
    // Tất định: cùng CSV+mapping+đồ thị cùng chỉ số/hash.
    const again = compareHistorian(graphOk(), csv, MAPPING).result;
    expect(again?.csvSha256).toBe(result.csvSha256);
    expect(again?.probes[0]?.rmse).toBe(probe.rmse);
  });

  it('nội suy tuyến tính mốc giữa mẫu: step 2000ms, csv t=1s model nội suy 5', () => {
    const csv = ['time_s,feed,pressure_csv', '0,0,0', '1,10,5', ''].join('\n');
    const { result } = compareHistorian(graphOk(), csv, MAPPING, { stepMs: 2000 });
    const probe = result?.probes[0];
    if (probe === undefined) throw new Error('no probe');
    // Mẫu mô hình t=0 -> 0, t=2000 -> 10 (series feed=10 từ t=1000);
    // tại t=1000 nội suy 5, khớp csv 5.
    expect(probe.samples[1]).toMatchObject({ tMs: 1000, csv: 5, model: 5, error: 0 });
    expect(probe.rmse).toBe(0);
  });

  it('thời gian ISO kèm offset hợp lệ, trừ mốc đầu; thiếu offset PRC-E013', () => {
    const mapping: HistorianMappingDto = { ...MAPPING, timeColumn: 'ts', timeUnit: 'iso' };
    const ok = [
      'ts,feed,pressure_csv',
      '2026-12-24T10:00:00+07:00,1,1',
      '2026-12-24T10:00:01+07:00,1,1',
      '',
    ].join('\n');
    const r = compareHistorian(graphOk(), ok, mapping);
    expect(r.result?.durationMs).toBe(1000);
    expect(r.result?.probes[0]?.rmse).toBe(0);

    const bad = ok.replaceAll('+07:00', '');
    const badResult = compareHistorian(graphOk(), bad, mapping);
    expect(badResult.result).toBeUndefined();
    expect(codes(badResult.diagnostics)).toContain('PRC-E013');
  });
});

describe('compareHistorian lỗi mapping/dữ liệu', () => {
  const csv = ['time_s,feed,pressure_csv', '0,0,0', '0.1,2,2', ''].join('\n');

  it('thời gian trùng/lùi, ô map NaN/rỗng/chữ: PRC-E013 nêu hàng', () => {
    for (const bad of [
      'time_s,feed,pressure_csv\n0,0,0\n0,2,2\n',
      'time_s,feed,pressure_csv\n0.2,0,0\n0.1,2,2\n',
      'time_s,feed,pressure_csv\n0,NaN,0\n0.1,2,2\n',
      'time_s,feed,pressure_csv\n0,,0\n0.1,2,2\n',
      'time_s,feed,pressure_csv\n0,0,Infinity\n0.1,2,2\n',
      'time_s,feed,pressure_csv\n0,0x10,0\n0.1,2,2\n',
    ]) {
      const r = compareHistorian(graphOk(), bad, MAPPING);
      expect(r.result, bad).toBeUndefined();
      expect(codes(r.diagnostics), bad).toContain('PRC-E013');
      expect(r.diagnostics.map((d) => d.message).join(' ')).toContain('hàng');
    }
  });

  it('mapping cột/đích lạ, trùng cột, thiếu đầu vào, đơn vị lệch E011; probe phụ bed.pct chạy', () => {
    const cases: Array<{ mapping: HistorianMappingDto; code: string }> = [
      { mapping: { ...MAPPING, timeColumn: 'nope' }, code: 'PRC-E013' },
      {
        mapping: { ...MAPPING, inputs: [{ column: 'nope', name: 'feed', unit: 'mbar' }] },
        code: 'PRC-E013',
      },
      {
        mapping: { ...MAPPING, inputs: [{ column: 'feed', name: 'bogus', unit: 'mbar' }] },
        code: 'PRC-E013',
      },
      { mapping: { ...MAPPING, inputs: [] }, code: 'PRC-E013' },
      {
        mapping: {
          ...MAPPING,
          probes: [{ column: 'feed', target: 'pressure', unit: 'mbar' }],
        },
        code: 'PRC-E013',
      },
      {
        mapping: {
          ...MAPPING,
          probes: [{ column: 'pressure_csv', target: 'nope', unit: 'mbar' }],
        },
        code: 'PRC-E013',
      },
      {
        mapping: {
          ...MAPPING,
          probes: [{ column: 'pressure_csv', target: 'pressure', unit: 'bar' }],
        },
        code: 'PRC-E011',
      },
      {
        mapping: {
          ...MAPPING,
          inputs: [{ column: 'feed', name: 'feed', unit: 'bar' }],
        },
        code: 'PRC-E011',
      },
    ];
    for (const { mapping, code } of cases) {
      const r = compareHistorian(graphOk(), csv, mapping);
      expect(r.result).toBeUndefined();
      expect(codes(r.diagnostics)).toContain(code);
    }

    const auxGraph = graphOk({
      version: 1,
      stepMs: 100,
      inputs: [{ name: 'feed', unit: 't/h' }],
      blocks: [
        {
          id: 'bed',
          type: 'MassBalance',
          in: { inflow: 'input:feed', outflow: '0' },
          params: { capacity: 40, init: 12 },
        },
      ],
      outputs: [{ name: 'mass', from: 'bed.out', unit: 't' }],
    });
    // Đầu ra phụ bed.pct đối chiếu trực tiếp: mẫu t=0 sau bước đầu
    // dt=100ms: mass 12 + 36*0.1/3600 = 12.001t -> 30.0025%; mẫu
    // t=1000ms sau 11 bước: 12.011t -> 30.0275%.
    const aux = compareHistorian(
      auxGraph,
      'time_s,feed,pct_csv\n0,36,30.0025\n1,36,30.0275\n',
      {
        timeColumn: 'time_s',
        timeUnit: 's',
        inputs: [{ column: 'feed', name: 'feed', unit: 't/h' }],
        probes: [{ column: 'pct_csv', target: 'bed.pct', unit: '%' }],
      },
    );
    expect(aux.result?.probes[0]?.rmse).toBeCloseTo(0, 9);
  });
});

describe('xuất chống injection + escape', () => {
  it('historianCsvCell: = + - @ tab/CR tiền tố nháy, quote RFC4180, số âm là số', () => {
    expect(historianCsvCell('=2+2')).toBe("'=2+2");
    expect(historianCsvCell('+cmd')).toBe("'+cmd");
    expect(historianCsvCell('-cmd')).toBe("'-cmd");
    expect(historianCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(historianCsvCell('  =2+2')).toBe("'  =2+2");
    expect(historianCsvCell('\t=2+2')).toBe("'\t=2+2");
    expect(historianCsvCell('a,b')).toBe('"a,b"');
    expect(historianCsvCell('a"b')).toBe('"a""b"');
    expect(historianCsvCell(-2.5)).toBe('-2.5');
    expect(historianCsvCell('bình thường')).toBe('bình thường');
  });

  it('báo cáo CSV header cột độc bị tiền tố; HTML escape script/nhận xét', () => {
    const csv = ['time_s,feed,=cmd', '0,1,1', '0.1,1,1', ''].join('\n');
    const mapping: HistorianMappingDto = {
      ...MAPPING,
      probes: [{ column: '=cmd', target: 'pressure', unit: 'mbar' }],
    };
    const { result } = compareHistorian(graphOk(), csv, mapping);
    if (result === undefined) throw new Error('no result');
    // Header bắt đầu bằng tên probe an toàn; cột độc nằm trong ngoặc,
    // không ở đầu ô nên spreadsheet không thực thi như công thức.
    expect(result.reportCsv.split('\n')[0]).toContain('pressure_csv(=cmd)');
    expect(result.reportHtml).not.toContain('<script');
    expect(escapeHtml('<script>alert("x")</script>')).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;',
    );
    const html = historianReportHtml({
      csvSha256: 'a'.repeat(64),
      rows: 1,
      durationMs: 0,
      stepMs: 100,
      seed: 1,
      mapping: {
        timeColumn: '<img src=x onerror=alert(1)>',
        timeUnit: 's',
        inputs: [{ column: '<b>feed</b>', name: 'feed', unit: 'mbar' }],
        probes: [],
      },
      probes: [],
      note: '<script>alert(1)</script> & "duyệt"',
    });
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;duyệt&quot;');
    expect(html).toContain('PRC-W001');
    expect(html).toContain('X-010');
  });

  it('gate P6.5.3: ISO ngày ma bị PRC-E013, không chuẩn hoá lặng; nhuận đúng qua', () => {
    const isoMapping: HistorianMappingDto = { ...MAPPING, timeUnit: 'iso' };
    for (const csv of [
      'time_s,feed,pressure_csv\n2026-02-30T00:00:00Z,1,1\n2026-03-03T00:00:00Z,1,1\n',
      'time_s,feed,pressure_csv\n2026-02-29T00:00:00Z,1,1\n2026-03-02T00:00:00Z,1,1\n',
      'time_s,feed,pressure_csv\n2026-01-01T24:00:00Z,1,1\n2026-01-03T00:00:00Z,1,1\n',
      'time_s,feed,pressure_csv\n2026-01-01T00:00:00+99:99,1,1\n2026-01-02T00:00:00Z,1,1\n',
    ]) {
      const out = compareHistorian(graphOk(), csv, isoMapping);
      expect(out.result, csv).toBeUndefined();
      expect(codes(out.diagnostics), csv).toContain('PRC-E013');
    }
    const leap = compareHistorian(
      graphOk(),
      'time_s,feed,pressure_csv\n2024-02-29T00:00:00+07:00,1,1\n2024-02-29T01:00:00+07:00,2,2\n',
      isoMapping,
    );
    expect(leap.result?.probes[0]?.rmse).toBe(0);
  });

  it('gate P6.5.3: RMSE lệch ~1e308 hữu hạn theo thang; diff tràn bị PRC-E013', () => {
    const big = compareHistorian(
      graphOk(),
      'time_s,feed,pressure_csv\n0,1,1e308\n1,1,-1e308\n',
      MAPPING,
    );
    expect(big.result).toBeDefined();
    const probe = big.result?.probes[0];
    expect(Number.isFinite(probe?.rmse)).toBe(true);
    expect(probe?.rmse).toBeCloseTo(1e308, -300);
    expect(Number.isFinite(probe?.mae)).toBe(true);
    expect(big.result?.reportHtml).not.toContain('Infinity');
    expect(JSON.stringify(big.result?.probes)).not.toContain('null');
    // model 1e308 - csv -1e308: lệch không biểu diễn được -> lỗi rõ.
    const diffOverflow = compareHistorian(
      graphOk(),
      'time_s,feed,pressure_csv\n0,1e308,-1e308\n1,1,1\n',
      MAPPING,
    );
    expect(diffOverflow.result).toBeUndefined();
    expect(codes(diffOverflow.diagnostics)).toContain('PRC-E013');
  });
});
