// Khóa VERSION === apps/server/package.json.version (OQ-051, T-OQ-004):
// bump một nơi quên nơi kia → test đỏ (GET /api/v1/env/health báo sai version).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VERSION } from './version.js';

describe('server VERSION', () => {
  it('khớp apps/server/package.json.version', () => {
    const pkg: unknown = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    );
    const pkgVersion =
      typeof pkg === 'object' && pkg !== null && 'version' in pkg ? pkg.version : undefined;
    expect(typeof pkgVersion).toBe('string');
    expect(VERSION).toBe(pkgVersion);
  });
});
