// Test search providers Ctrl+K dự án (P6.0.5).
import { describe, expect, it } from 'vitest';
import { useShellStore } from './shell-store.js';
import { refreshSourceSearch, searchProjects, searchSources, searchTags } from './search-providers.js';

describe('searchProjects', () => {
  it('tìm theo tên/id, url dashboard; query rỗng → []', () => {
    useShellStore.getState().set({
      projects: [
        { id: 'alpha', name: 'Alpha Line', status: 'ok', pinned: false, archived: false, open: true },
        { id: 'beta', name: 'Beta', status: 'ok', pinned: false, archived: false, open: false },
      ],
    });
    expect(searchProjects('alp')).toEqual([
      { id: 'project:alpha', title: 'Alpha Line', detail: 'alpha', url: '/p/alpha/dashboard' },
    ]);
    expect(searchProjects('')).toEqual([]);
    expect(searchProjects('khong')).toEqual([]);
  });
  it('tag cache chưa nạp → không bịa kết quả', () => {
    expect(searchTags('BTN', 'alpha')).toEqual([]);
    expect(searchTags('BTN', null)).toEqual([]);
  });
});

describe('searchProjects bổ sung', () => {
  it('không phân biệt hoa thường, giới hạn 10 kết quả', () => {
    useShellStore.getState().set({
      projects: Array.from({ length: 15 }, (_, i) => ({
        id: `p${String(i)}`,
        name: `Line ${String(i)}`,
        status: 'ok' as const,
        pinned: false,
        archived: false,
        open: false,
      })),
    });
    expect(searchProjects('LINE')).toHaveLength(10);
  });
  it('query khoảng trắng → []', () => {
    expect(searchProjects('   ')).toEqual([]);
    expect(searchTags('  ', 'p1')).toEqual([]);
  });
});

describe('searchSources (P6.1.2)', () => {
  it('cache chưa nạp → không bịa; nạp từ API rồi tìm theo tên/kind/status', async () => {
    expect(searchSources('motor', 'alpha')).toEqual([]);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (() =>
      Promise.resolve(new Response(
        JSON.stringify({
          sources: [
            { id: 'motors', name: 'Motor list', kind: 'motor-list', computedStatus: 'stale' },
            { id: 'io-main', name: 'IO chính', kind: 'io-list', computedStatus: 'imported' },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )));
    try {
      await refreshSourceSearch('alpha');
    } finally {
      globalThis.fetch = originalFetch;
    }
    expect(searchSources('motor', 'alpha')).toEqual([
      { id: 'source:motors', title: 'Motor list', detail: 'motor-list · stale', url: '/p/alpha/data/sources' },
    ]);
    expect(searchSources('stale', 'alpha')).toHaveLength(1);
    expect(searchSources('motor', 'beta')).toEqual([]);
    expect(searchSources('', 'alpha')).toEqual([]);
  });
});
