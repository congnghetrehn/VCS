// Unit thuần wizard recording→test (P6.2.5): yamlDiff.
import { describe, expect, it } from 'vitest';
import { yamlDiff } from './RecordingToTestWizard.js';

describe('yamlDiff', () => {
  it('prev rỗng trả nguyên YAML mới', () => {
    expect(yamlDiff('', 'a: 1\nb: 2')).toBe('a: 1\nb: 2');
  });

  it('không đổi báo rõ', () => {
    expect(yamlDiff('a: 1', 'a: 1')).toBe('(không đổi)');
  });

  it('dòng thêm mang dấu +, dòng mất mang dấu −', () => {
    const diff = yamlDiff('a: 1\nb: 2', 'a: 1\nc: 3');
    expect(diff).toContain('+ c: 3');
    expect(diff).toContain('- b: 2');
    expect(diff).not.toContain('a: 1');
  });

  it('expectation mới tick hiện trong diff', () => {
    const prev = 'steps:\n  - set: { ESTOP_OK: true }';
    const next = `${prev}\n  - expect: { within: { expr: "RUN == true" } }`;
    expect(yamlDiff(prev, next)).toContain('+   - expect:');
  });
});
