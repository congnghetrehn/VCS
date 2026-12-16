// Test registry YAML (docs/specs/version-framework-spec.md/§3, P5.1b):
// parse + validate schema (VF-3.1/3.2/3.3).
import { describe, expect, it } from 'vitest';
import {
  parseRegistryYaml,
  parseTiaVersion,
  plcsimApiMajor,
  tiaVersionsMatch,
} from './registry.js';

const VALID_YAML = `version: 1
entries:
  - id: siemens-tia-21.0-plcsim-8.0
    vendor: siemens
    tia: V21.0
    tiaDetail: V21.0 (bản gốc, 21.0.0.0)
    plcsim: "8.0"
    plcsimDetail: V8.0 Update 1
    firmware: V4.1
    openness: V21
    opennessDetail: V21 (16 assembly, token mới)
    simaticml: Engineering V21
    supportLevel: primary
    capabilities: [export, lockstep]
    requires: [TIA Portal V21.0]
    knownLimitations: []
    measuredBy: "đo 2026-12-04"
`;

describe('parseRegistryYaml', () => {
  it('YAML hợp lệ → value có 1 hàng primary, không diagnostic', () => {
    const { value, diagnostics } = parseRegistryYaml('compat-matrix.yaml', VALID_YAML);
    expect(diagnostics).toEqual([]);
    expect(value?.version).toBe(1);
    expect(value?.entries).toHaveLength(1);
    expect(value?.entries[0]?.supportLevel).toBe('primary');
    expect(value?.entries[0]?.capabilities).toEqual(['export', 'lockstep']);
  });

  it('thiếu capabilities/requires/knownLimitations → default []', () => {
    const minimal = VALID_YAML.replace(
      '    capabilities: [export, lockstep]\n    requires: [TIA Portal V21.0]\n    knownLimitations: []\n',
      '',
    );
    const { value, diagnostics } = parseRegistryYaml('compat-matrix.yaml', minimal);
    expect(diagnostics).toEqual([]);
    expect(value?.entries[0]?.capabilities).toEqual([]);
    expect(value?.entries[0]?.requires).toEqual([]);
    expect(value?.entries[0]?.knownLimitations).toEqual([]);
  });

  it('khóa lạ → diagnostic lỗi (registry strict, không nuốt typo)', () => {
    const { diagnostics } = parseRegistryYaml(
      'compat-matrix.yaml',
      VALID_YAML.replace('supportLevel: primary', 'supportLevel: primary\n    supporLevel: primary'),
    );
    expect(diagnostics.length).toBeGreaterThan(0);
    expect(diagnostics[0]?.severity).toBe('error');
  });

  it('supportLevel sai giá trị → diagnostic lỗi', () => {
    const { value, diagnostics } = parseRegistryYaml(
      'compat-matrix.yaml',
      VALID_YAML.replace('supportLevel: primary', 'supportLevel: beta'),
    );
    expect(value).toBeUndefined();
    expect(diagnostics.length).toBeGreaterThan(0);
  });

  it('tia sai dạng ("21.0.0.0") → diagnostic lỗi', () => {
    const { value, diagnostics } = parseRegistryYaml(
      'compat-matrix.yaml',
      VALID_YAML.replace('tia: V21.0', 'tia: 21.0.0.0'),
    );
    expect(value).toBeUndefined();
    expect(diagnostics.length).toBeGreaterThan(0);
  });

  it('entries rỗng → diagnostic lỗi', () => {
    const { value, diagnostics } = parseRegistryYaml('compat-matrix.yaml', 'version: 1\nentries: []\n');
    expect(value).toBeUndefined();
    expect(diagnostics.length).toBeGreaterThan(0);
  });

  it('YAML cú pháp hỏng → diagnostic PRJ-E002', () => {
    const { diagnostics } = parseRegistryYaml('compat-matrix.yaml', 'version: [1\nentries: {\n');
    expect(diagnostics.length).toBeGreaterThan(0);
    expect(diagnostics[0]?.code).toBe('PRJ-E002');
  });
});

describe('parseTiaVersion / tiaVersionsMatch / plcsimApiMajor', () => {
  it.each([
    ['21', { major: 21 }],
    ['V21', { major: 21 }],
    ['V21.0', { major: 21, minor: 0 }],
    ['V19', { major: 19 }],
    ['  V21  ', { major: 21 }],
  ])('parseTiaVersion("%s") → %j', (raw, expected) => {
    expect(parseTiaVersion(raw)).toEqual(expected);
  });

  it.each([['abc'], ['21.0.0.0'], ['V'], ['']])('parseTiaVersion("%s") → undefined', (raw) => {
    expect(parseTiaVersion(raw)).toBeUndefined();
  });

  it('"21" khớp "V21.0"; "V21.1" không khớp "V21.0"; "19" không khớp "V21.0"', () => {
    const row = parseTiaVersion('V21.0');
    expect(row).toBeDefined();
    if (row === undefined) return;
    expect(tiaVersionsMatch(parseTiaVersion('21') ?? { major: -1 }, row)).toBe(true);
    expect(tiaVersionsMatch(parseTiaVersion('V21.1') ?? { major: -1 }, row)).toBe(false);
    expect(tiaVersionsMatch(parseTiaVersion('19') ?? { major: -1 }, row)).toBe(false);
  });

  it('plcsimApiMajor("8.0") = 8; ("6.0") = 6', () => {
    expect(plcsimApiMajor('8.0')).toBe(8);
    expect(plcsimApiMajor('6.0')).toBe(6);
  });
});
