// Test VersionSelector (docs/specs/version-framework-spec.md/§4, VF-§10:
// ≥ 8 test, fake registry — P5.1b).
import { describe, expect, it } from 'vitest';
import type { VersionRegistry } from './registry.js';
import { legacyProjectWarning, selectVersion } from './selector.js';

/** Registry giả thu nhỏ, mirror 5 hàng docs/compat-matrix.yaml. */
function fakeRegistry(): VersionRegistry {
  const row = (
    id: string,
    tia: string,
    plcsim: string,
    openness: string,
    supportLevel: 'primary' | 'supported' | 'planned' | 'unsupported',
    plcsimDetail?: string,
  ) => ({
    id,
    vendor: 'siemens',
    tia,
    tiaDetail: tia,
    plcsim,
    plcsimDetail: plcsimDetail ?? plcsim,
    firmware: 'V4.1',
    openness,
    opennessDetail: openness,
    simaticml: 'Engineering V21',
    supportLevel,
    capabilities: [],
    requires: [],
    knownLimitations: [],
    measuredBy: 'fake registry (test)',
  });
  return {
    version: 1,
    entries: [
      row('siemens-tia-21.0-plcsim-8.0', 'V21.0', '8.0', 'V21', 'primary', 'V8.0 Update 1'),
      row('siemens-tia-19-plcsim-6.0', 'V19', '6.0', 'V19', 'supported', 'V6.0 Update 1'),
      row('siemens-tia-21.0-plcsim-6.0', 'V21.0', '6.0', 'V21', 'unsupported'),
      row('siemens-tia-19-plcsim-8.0', 'V19', '8.0', 'V19', 'planned'),
      row('siemens-tia-21.0-openness-19', 'V21.0', '8.0', 'V19', 'unsupported'),
    ],
  };
}

describe('selectVersion (VF-§4)', () => {
  it('thứ tự hàng trong registry không đổi kết quả: hàng unsupported (21, 8.0, Openness V19) đứng trước hàng primary vẫn chọn hàng primary', () => {
    const reordered: VersionRegistry = {
      version: 1,
      entries: [...fakeRegistry().entries].reverse(),
    };
    const sel = selectVersion({ tiaVersion: '21', plcsimApiVersion: 8 }, reordered);
    expect(sel.ok).toBe(true);
    if (!sel.ok) return;
    expect(sel.entry.id).toBe('siemens-tia-21.0-plcsim-8.0');
    expect(sel.entry.supportLevel).toBe('primary');
  });

  it('mặc định V21 khi tiaVersion bỏ trống + cảnh báo project cũ (VF-4.3/4.4)', () => {
    const sel = selectVersion({}, fakeRegistry());
    expect(sel.ok).toBe(true);
    if (!sel.ok) return;
    expect(sel.entry.id).toBe('siemens-tia-21.0-plcsim-8.0');
    expect(sel.warnings).toEqual([legacyProjectWarning()]);
    expect(sel.warnings[0]).toContain('tiaVersion: "19"');
  });

  it('tiaVersion "21" tường minh → hàng 1, không cảnh báo', () => {
    const sel = selectVersion({ tiaVersion: '21' }, fakeRegistry());
    expect(sel.ok).toBe(true);
    if (!sel.ok) return;
    expect(sel.entry.id).toBe('siemens-tia-21.0-plcsim-8.0');
    expect(sel.warnings).toEqual([]);
  });

  it('tiaVersion "V21.0" → hàng 1', () => {
    const sel = selectVersion({ tiaVersion: 'V21.0' }, fakeRegistry());
    expect(sel.ok).toBe(true);
    if (sel.ok) expect(sel.entry.supportLevel).toBe('primary');
  });

  it('tiaVersion "19" → hàng 2 supported', () => {
    const sel = selectVersion({ tiaVersion: '19' }, fakeRegistry());
    expect(sel.ok).toBe(true);
    if (!sel.ok) return;
    expect(sel.entry.id).toBe('siemens-tia-19-plcsim-6.0');
    expect(sel.entry.supportLevel).toBe('supported');
  });

  it('tiaVersion "20" (không có trong registry) → VER-E001', () => {
    const sel = selectVersion({ tiaVersion: '20' }, fakeRegistry());
    expect(sel.ok).toBe(false);
    if (sel.ok) return;
    expect(sel.diagnostic.code).toBe('VER-E001');
    expect(sel.diagnostic.severity).toBe('error');
    expect(sel.diagnostic.message).toContain('"20"');
    expect(sel.diagnostic.message).toContain('19, 21');
  });

  it('tiaVersion "V21.1" → VER-E001 (không có hàng matrix; VF-§1.3 ghi planned nhưng VF-§3.2 không có hàng)', () => {
    const sel = selectVersion({ tiaVersion: 'V21.1' }, fakeRegistry());
    expect(sel.ok).toBe(false);
    if (!sel.ok) expect(sel.diagnostic.code).toBe('VER-E001');
  });

  it('tiaVersion sai dạng "abc" → VER-E001', () => {
    const sel = selectVersion({ tiaVersion: 'abc' }, fakeRegistry());
    expect(sel.ok).toBe(false);
    if (!sel.ok) expect(sel.diagnostic.code).toBe('VER-E001');
  });

  it('vendor "abb" (chưa có adapter) → VER-E001 + liệt kê vendor có sẵn', () => {
    const sel = selectVersion({ vendor: 'abb' }, fakeRegistry());
    expect(sel.ok).toBe(false);
    if (sel.ok) return;
    expect(sel.diagnostic.code).toBe('VER-E001');
    expect(sel.diagnostic.message).toContain('siemens');
  });

  it('TIA V21 + PLCSIM API 6 (hàng 3 unsupported) → VER-E002', () => {
    const sel = selectVersion({ tiaVersion: '21', plcsimApiVersion: 6 }, fakeRegistry());
    expect(sel.ok).toBe(false);
    if (sel.ok) return;
    expect(sel.diagnostic.code).toBe('VER-E002');
    expect(sel.diagnostic.message).toContain('V21');
    expect(sel.diagnostic.message).toContain('6');
    expect(sel.diagnostic.message).toContain('V8.0');
  });

  it('TIA V21 + Openness V19 (hàng 5 unsupported) → VER-E002', () => {
    const sel = selectVersion({ tiaVersion: '21', opennessVersion: 'V19' }, fakeRegistry());
    expect(sel.ok).toBe(false);
    if (sel.ok) return;
    expect(sel.diagnostic.code).toBe('VER-E002');
    expect(sel.diagnostic.message).toContain('V19');
  });

  it('TIA V19 + PLCSIM API 8 (hàng 4 planned) → VER-E001', () => {
    const sel = selectVersion({ tiaVersion: '19', plcsimApiVersion: 8 }, fakeRegistry());
    expect(sel.ok).toBe(false);
    if (sel.ok) return;
    expect(sel.diagnostic.code).toBe('VER-E001');
    expect(sel.diagnostic.message).toContain('planned');
  });

  it('TIA V19 + PLCSIM API 7 (không có hàng nào) → VER-E001', () => {
    const sel = selectVersion({ tiaVersion: '19', plcsimApiVersion: 7 }, fakeRegistry());
    expect(sel.ok).toBe(false);
    if (sel.ok) return;
    expect(sel.diagnostic.code).toBe('VER-E001');
    expect(sel.diagnostic.message).toContain('6.0');
  });

  it('TIA đang chạy V19 khác cấu hình V21 → VER-E002 (VF-4.8)', () => {
    const sel = selectVersion({ tiaVersion: '21' }, fakeRegistry(), { tiaVersion: 'V19' });
    expect(sel.ok).toBe(false);
    if (sel.ok) return;
    expect(sel.diagnostic.code).toBe('VER-E002');
    expect(sel.diagnostic.message).toContain('V19');
    expect(sel.diagnostic.message).toContain('V21');
  });

  it('auto + runtime đã cài [6, 8] + tiaVersion 19 → hàng 2 (không chọn hàng 4 planned)', () => {
    const sel = selectVersion({ tiaVersion: '19', plcsimApiVersion: 'auto' }, fakeRegistry(), {
      plcsimApiVersions: [6, 8],
    });
    expect(sel.ok).toBe(true);
    if (sel.ok) expect(sel.entry.id).toBe('siemens-tia-19-plcsim-6.0');
  });

  it('auto + máy chỉ cài API 6 + tiaVersion 21 → VER-E002', () => {
    const sel = selectVersion({ tiaVersion: '21' }, fakeRegistry(), { plcsimApiVersions: [6] });
    expect(sel.ok).toBe(false);
    if (sel.ok) return;
    expect(sel.diagnostic.code).toBe('VER-E002');
    expect(sel.diagnostic.message).toContain('6');
  });

  it('diagnostic nêu controllerId khi có (VF-8.2: đối tượng + vị trí + hướng sửa)', () => {
    const sel = selectVersion({ controllerId: 'PLC1', tiaVersion: '20' }, fakeRegistry());
    expect(sel.ok).toBe(false);
    if (sel.ok) return;
    expect(sel.diagnostic.message).toContain('controller PLC1');
    expect(sel.diagnostic.hint?.length).toBeGreaterThan(0);
  });
});
