// Test schema pack/lock strict + quyền packs (P6.5.1 Q1–Q3).
import { describe, expect, it } from 'vitest';
import { can } from './roles.js';
import { parsePackManifestYaml, parsePacksLockYaml } from './packs.js';

const VALID = `
id: acme-valves
version: 1.2.3
title: { vi: "Van Acme", en: "Acme valves" }
requires: { vcs: ">=6.0", packs: { core-hmi: "^1.0" } }
provides:
  hmiSymbols: [symbols/*.svg]
  alarmTemplates: [alarms/*.yaml]
checksums: { algorithm: sha256, file: SHA256SUMS }
`;

describe('pack manifest schema strict (PCK-E001)', () => {
  it('manifest hợp lệ parse đủ trường', () => {
    const r = parsePackManifestYaml(VALID);
    expect(r.diagnostics).toEqual([]);
    expect(r.value?.id).toBe('acme-valves');
    expect(r.value?.provides.hmiSymbols).toEqual(['symbols/*.svg']);
  });

  it('khóa lạ, id/version sai, provides rỗng, checksums sai đều PCK-E001', () => {
    for (const bad of [
      VALID.replace('title:', 'titel:'),
      VALID.replace('acme-valves', 'Acme_Valves'),
      VALID.replace('1.2.3', '1.2'),
      VALID.replace('hmiSymbols: [symbols/*.svg]', 'hmiSymbols: []'),
      VALID.replace('algorithm: sha256', 'algorithm: md5'),
      VALID.replace('file: SHA256SUMS', 'file: sums.txt'),
      VALID.replace('symbols/*.svg', '../symbols/*.svg'),
      VALID.replace('symbols/*.svg', 'symbols\\\\*.svg'),
      VALID.replace('core-hmi: "^1.0"', 'core-hmi: "latest"'),
    ]) {
      const r = parsePackManifestYaml(bad);
      expect(r.value).toBeUndefined();
      expect(r.diagnostics.length).toBeGreaterThan(0);
      expect(r.diagnostics.every((d) => d.code === 'PCK-E001')).toBe(true);
    }
  });

  it('YAML hỏng cú pháp là PCK-E001 có vị trí, không ném', () => {
    const r = parsePackManifestYaml('id: [chưa đóng\n');
    expect(r.value).toBeUndefined();
    expect(r.diagnostics[0]?.code).toBe('PCK-E001');
    expect(r.diagnostics[0]?.line).toBeGreaterThan(0);
  });
});

describe('packs.lock.yaml strict', () => {
  const hash = 'a'.repeat(64);
  it('lock hợp lệ + trùng id bị chặn', () => {
    const ok = parsePacksLockYaml(
      `version: 1\npacks:\n  - { id: core-hmi, version: 1.0.0, source: builtin, manifestHash: ${hash}, sumsHash: ${hash}, enabled: true }\n`,
    );
    expect(ok.diagnostics).toEqual([]);
    expect(ok.value?.packs[0]?.enabled).toBe(true);
    const dup = parsePacksLockYaml(
      `version: 1\npacks:\n  - { id: core-hmi, version: 1.0.0, source: builtin, manifestHash: ${hash}, sumsHash: ${hash}, enabled: true }\n  - { id: core-hmi, version: 1.0.0, source: workspace, manifestHash: ${hash}, sumsHash: ${hash}, enabled: false }\n`,
    );
    expect(dup.value).toBeUndefined();
    expect(dup.diagnostics.some((d) => d.code === 'PCK-E001')).toBe(true);
  });

  it('hash không phải sha256 hex bị chặn', () => {
    const r = parsePacksLockYaml(
      `version: 1\npacks:\n  - { id: core-hmi, version: 1.0.0, source: builtin, manifestHash: xyz, sumsHash: ${hash}, enabled: true }\n`,
    );
    expect(r.value).toBeUndefined();
  });
});

describe('quyền packs (Q3=A)', () => {
  it('engineer quản trị+xem, witness/instructor xem, trainee không action nào', () => {
    expect(can('engineer', 'managePacks')).toBe(true);
    expect(can('engineer', 'viewPacks')).toBe(true);
    for (const role of ['witness', 'instructor'] as const) {
      expect(can(role, 'viewPacks')).toBe(true);
      expect(can(role, 'managePacks')).toBe(false);
    }
    expect(can('trainee', 'viewPacks')).toBe(false);
    expect(can('trainee', 'managePacks')).toBe(false);
  });
});
