// Test model intake + giới hạn mặc định (P6.8.1).
import { describe, expect, it } from 'vitest';
import { INTAKE_CATALOG } from '@vcs/schemas';
import { DEFAULT_INTAKE_LIMITS, intakeDiag, resolveIntakeLimits } from './model.js';

describe('giới hạn intake mặc định theo plan', () => {
  it('1 GiB / 100.000 entry / 4 GiB / 100:1 / 120 s / 64 MiB / 1 MiB', () => {
    expect(DEFAULT_INTAKE_LIMITS).toEqual({
      maxFileBytes: 1024 * 1024 * 1024,
      maxEntries: 100_000,
      maxUncompressedBytes: 4 * 1024 * 1024 * 1024,
      maxCompressionRatio: 100,
      timeoutMs: 120_000,
      maxStdoutBytes: 64 * 1024 * 1024,
      maxStderrBytes: 1024 * 1024,
    });
  });

  it('cấu hình từng phần được, giá trị không hợp lệ bị chặn rõ', () => {
    expect(resolveIntakeLimits({ timeoutMs: 5000 }).timeoutMs).toBe(5000);
    expect(resolveIntakeLimits().maxEntries).toBe(100_000);
    expect(() => resolveIntakeLimits({ maxEntries: 0 })).toThrow('maxEntries');
    expect(() => resolveIntakeLimits({ timeoutMs: Number.NaN })).toThrow('timeoutMs');
  });

  it('mọi mã INTAKE-* có severity + title + hint trong catalog', () => {
    expect(INTAKE_CATALOG.codes().length).toBeGreaterThanOrEqual(19);
    for (const [code, info] of INTAKE_CATALOG.entries()) {
      expect(info.title.length, code).toBeGreaterThan(0);
      expect(info.hint?.length, code).toBeGreaterThan(0);
    }
    const d = intakeDiag('INTAKE-W001', 'protected', 'file.zap21');
    expect(d.severity).toBe('warning');
    expect(d.file).toBe('file.zap21');
    expect(d.hint).toContain('Openness');
  });
});
