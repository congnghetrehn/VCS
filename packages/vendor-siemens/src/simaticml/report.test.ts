// Test Compatibility Report — @vcs/vendor-siemens (P5.7, M5 §9.8).
import { describe, expect, it } from 'vitest';
import { REPORT_NOTES, reportToHtml, reportToJson, type CompatibilityReport } from './report.js';

function sampleReport(): CompatibilityReport {
  return {
    generatedAt: '2026-12-11T06:05:29Z',
    tiaVersion: 'V21',
    exporterVersion: '1.4.0',
    blocks: [
      { name: 'Main', number: 1, kind: 'OB', language: 'LAD', memoryLayout: 'Optimized', status: 'OK', source: 'ob-main.xml', tags: 0, notes: [] },
      { name: 'DB_Settings', number: 1, kind: 'GlobalDB', language: 'DB', memoryLayout: 'Standard', status: 'OK', source: 'db-settings.xml', tags: 7, notes: [] },
    ],
    metrics: { files: 2, blocks: 2, tags: 7, skipped: 0, partial: 0, warnings: 0, errors: 0 },
    conflicts: [],
    warnings: [],
    notes: [...REPORT_NOTES],
    organization: [{ ob: 1, block: 'Main' }],
    files: [{ path: 'ob-main.xml', sha256: 'abc' }],
  };
}

describe('reportToJson', () => {
  it('tat dinh: cung report -> cung chuoi; parse lai dung', () => {
    const report = sampleReport();
    expect(reportToJson(report)).toBe(reportToJson(sampleReport()));
    expect(JSON.parse(reportToJson(report))).toEqual(report);
  });
});

describe('reportToHtml', () => {
  it('escape HTML trong ten block (khong co <script> tho)', () => {
    const report = sampleReport();
    report.blocks[0] = { ...report.blocks[0] as CompatibilityReport['blocks'][number], name: '<script>alert(1)</script>' };
    const html = reportToHtml(report);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('chua metrics + notes', () => {
    const html = reportToHtml(sampleReport());
    expect(html).toContain('Tags: 7');
    expect(html).toContain('Main');
    expect(html).toContain('DB_Settings');
  });

  it('metrics logic -> section Logic + bang U003 (P5.8)', () => {
    const report = sampleReport();
    report.metrics = {
      ...report.metrics,
      logicBlocks: 4,
      logicConverted: 4,
      logicNetworks: 6,
      logicNetworksEmpty: 2,
      logicSclLines: 42,
      logicRate: 1,
      logicUnsupported: ['Call TON_X'],
    };
    const html = reportToHtml(report);
    expect(html).toContain('<h2>Logic</h2>');
    expect(html).toContain('Blocks: 4');
    expect(html).toContain('Empty networks: 2');
    expect(html).toContain('Rate: 1');
    expect(html).toContain('Unsupported (SML-U003)');
    expect(html).toContain('Call TON_X');
  });

  it('khong co metrics logic -> khong co section Logic', () => {
    expect(reportToHtml(sampleReport())).not.toContain('<h2>Logic</h2>');
  });
});

describe('REPORT_NOTES', () => {
  it('4 gioi han: E11 + OQ-435 + P5.8 + F-007', () => {
    expect(REPORT_NOTES).toHaveLength(4);
    expect(REPORT_NOTES.join(' ')).toMatch(/E11/);
    expect(REPORT_NOTES.join(' ')).toMatch(/OQ-435/);
    expect(REPORT_NOTES.join(' ')).toMatch(/P5\.8/);
    expect(REPORT_NOTES.join(' ')).toMatch(/F-007/);
  });
});
