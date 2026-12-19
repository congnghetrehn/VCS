// Test logic thuần components nền (P6.0.4): lọc diagnostic, kind job.
import { describe, expect, it } from 'vitest';
import { filterDiagnostics } from './DiagnosticList.js';
import { jobStatusKind } from './JobPanel.js';

describe('filterDiagnostics', () => {
  const items = [
    { code: 'A-E001', severity: 'error' as const, message: 'x' },
    { code: 'A-W001', severity: 'warning' as const, message: 'y' },
    { code: 'A-E002', severity: 'error' as const, message: 'z' },
  ];
  it('all giữ nguyên, lọc theo severity', () => {
    expect(filterDiagnostics(items, 'all')).toHaveLength(3);
    expect(filterDiagnostics(items, 'error').map((d) => d.code)).toEqual(['A-E001', 'A-E002']);
    expect(filterDiagnostics(items, 'info')).toEqual([]);
  });
});

describe('jobStatusKind', () => {
  it('ánh xạ trạng thái job → badge kind (màu+icon+chữ)', () => {
    expect(jobStatusKind('done')).toBe('ok');
    expect(jobStatusKind('error')).toBe('error');
    expect(jobStatusKind('cancelled')).toBe('warn');
    expect(jobStatusKind('running')).toBe('running');
    expect(jobStatusKind('queued')).toBe('idle');
  });
});
