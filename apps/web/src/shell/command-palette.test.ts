// Test lọc command palette (P6.0.4).
import { describe, expect, it } from 'vitest';
import { filterPaletteItems, type PaletteItem } from './CommandPalette.js';

const items: PaletteItem[] = [
  { id: 'a', title: 'Đi tới Dữ liệu', keywords: 'data io', run: () => undefined },
  { id: 'b', title: 'Đổi giao diện', keywords: 'theme dark', run: () => undefined },
  { id: 'c', title: 'Nhập token', keywords: 'token role', run: () => undefined },
];

describe('filterPaletteItems', () => {
  it('rỗng → tất cả (giới hạn), lọc theo tiêu đề/từ khóa', () => {
    expect(filterPaletteItems(items, '')).toHaveLength(3);
    expect(filterPaletteItems(items, 'theme').map((i) => i.id)).toEqual(['b']);
    expect(filterPaletteItems(items, 'TOKEN').map((i) => i.id)).toEqual(['c']);
    expect(filterPaletteItems(items, 'khong-co')).toEqual([]);
    expect(filterPaletteItems(items, '', 2)).toHaveLength(2);
  });
});
