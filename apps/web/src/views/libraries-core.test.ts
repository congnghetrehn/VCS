// Test logic thuần Library Manager (P6.5.1): tab Đã cài/Có sẵn, lọc,
// điều kiện bật, format dung lượng.
import { describe, expect, it } from 'vitest';
import type { PackSummaryDto } from '@vcs/schemas';
import { canEnable, filterPacks, formatBytes, packTab } from './libraries-core.js';

function pack(partial: Partial<PackSummaryDto>): PackSummaryDto {
  return {
    id: 'core-hmi',
    version: '1.0.0',
    title: { vi: 'HMI lõi', en: 'Core HMI' },
    source: 'builtin',
    status: 'available',
    winner: true,
    provides: { hmiSymbols: ['symbols/*.svg'] },
    manifestHash: 'a'.repeat(64),
    sumsHash: 'b'.repeat(64),
    fileCount: 3,
    totalBytes: 100,
    diagnostics: [],
    ...partial,
  };
}

describe('libraries-core', () => {
  it('tab: built-in chưa ghim = Có sẵn; đã ghim/workspace/dự án = Đã cài', () => {
    expect(packTab(pack({}))).toBe('builtin');
    expect(packTab(pack({ status: 'shadowed', winner: false }))).toBe('builtin');
    expect(packTab(pack({ status: 'enabled' }))).toBe('installed');
    expect(packTab(pack({ status: 'hash-mismatch' }))).toBe('installed');
    expect(packTab(pack({ source: 'workspace' }))).toBe('installed');
    expect(packTab(pack({ source: 'project', status: 'invalid', winner: false }))).toBe(
      'installed',
    );
  });

  it('lọc theo tab + tìm id/title/provides không phân biệt hoa thường', () => {
    const packs = [
      pack({}),
      pack({ id: 'plant-pack', source: 'workspace', title: { vi: 'Nhà máy', en: 'Plant' } }),
    ];
    expect(filterPacks(packs, 'builtin', '').map((p) => p.id)).toEqual(['core-hmi']);
    expect(filterPacks(packs, 'installed', 'PLANT').map((p) => p.id)).toEqual(['plant-pack']);
    expect(filterPacks(packs, 'builtin', 'hmisymbols').map((p) => p.id)).toEqual(['core-hmi']);
    expect(filterPacks(packs, 'builtin', 'khong-co')).toEqual([]);
  });

  it('canEnable chỉ bản thắng available/disabled/hash-mismatch', () => {
    expect(canEnable(pack({}))).toBe(true);
    expect(canEnable(pack({ status: 'disabled' }))).toBe(true);
    expect(canEnable(pack({ status: 'enabled' }))).toBe(false);
    expect(canEnable(pack({ status: 'shadowed', winner: false }))).toBe(false);
    expect(canEnable(pack({ status: 'invalid', winner: false }))).toBe(false);
    expect(canEnable(pack({ status: 'missing', winner: false }))).toBe(false);
  });

  it('formatBytes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KiB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MiB');
  });
});
