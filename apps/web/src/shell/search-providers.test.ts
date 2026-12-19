// Test search providers Ctrl+K dự án (P6.0.5).
import { describe, expect, it } from 'vitest';
import { useShellStore } from './shell-store.js';
import { searchProjects, searchTags } from './search-providers.js';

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
