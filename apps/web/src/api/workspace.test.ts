// Test logic thuần danh sách dự án (P6.0.5).
import { describe, expect, it } from 'vitest';
import type { ProjectSummary } from '@vcs/schemas';
import { filterProjects } from './workspace.js';

function p(partial: Partial<ProjectSummary> & { id: string }): ProjectSummary {
  return {
    name: partial.id,
    status: 'ok',
    pinned: false,
    archived: false,
    open: false,
    ...partial,
  };
}

const projects = [
  p({ id: 'alpha', name: 'Alpha', pinned: true }),
  p({ id: 'beta', name: 'Beta', archived: true }),
  p({ id: 'gamma', name: 'Gamma', status: 'invalid' }),
];

describe('filterProjects', () => {
  it('all ẩn archived; archived chỉ hiện archived', () => {
    expect(filterProjects(projects, '', 'all').map((x) => x.id)).toEqual(['alpha', 'gamma']);
    expect(filterProjects(projects, '', 'archived').map((x) => x.id)).toEqual(['beta']);
  });
  it('pinned/invalid lọc đúng', () => {
    expect(filterProjects(projects, '', 'pinned').map((x) => x.id)).toEqual(['alpha']);
    expect(filterProjects(projects, '', 'invalid').map((x) => x.id)).toEqual(['gamma']);
  });
  it('tìm theo id/tên không phân biệt hoa thường', () => {
    expect(filterProjects(projects, 'ALP', 'all').map((x) => x.id)).toEqual(['alpha']);
    expect(filterProjects(projects, 'gamma', 'all').map((x) => x.id)).toEqual(['gamma']);
    expect(filterProjects(projects, 'khong-co', 'all')).toEqual([]);
  });
});

describe('filterProjects bổ sung', () => {
  it('archived + pinned vẫn chỉ hiện ở archived/pinned đúng luật', () => {
    const items = [
      p({ id: 'x', pinned: true, archived: true }),
      p({ id: 'y', pinned: true }),
    ];
    expect(filterProjects(items, '', 'all').map((i) => i.id)).toEqual(['y']);
    expect(filterProjects(items, '', 'archived').map((i) => i.id)).toEqual(['x']);
    expect(filterProjects(items, '', 'pinned').map((i) => i.id)).toEqual(['y']);
  });
  it('query khoảng trắng = không lọc', () => {
    expect(filterProjects(projects, '  ', 'all').map((i) => i.id)).toEqual(['alpha', 'gamma']);
  });
});
