// Search providers Ctrl+K (P6.0.5 §5.1): dự án (shell store) + tag của
// dự án đang mở (cache nạp từ GET /api/v1/tags khi dự án đổi). Provider
// đồng bộ theo registry; cache rỗng thì không bịa kết quả.

import type { SearchHit, SearchProvider } from '../registry/registry.js';
import { useShellStore } from './shell-store.js';

let tagNames: string[] = [];
let tagProjectId: string | null = null;

export async function refreshTagSearch(projectId: string | null): Promise<void> {
  if (projectId === null) {
    tagNames = [];
    tagProjectId = null;
    return;
  }
  if (tagProjectId === projectId && tagNames.length > 0) return;
  try {
    const res = await fetch('/api/v1/tags');
    if (!res.ok) return;
    const body = (await res.json()) as { tags?: Array<{ name?: unknown }> };
    tagNames = (body.tags ?? [])
      .map((tag) => tag.name)
      .filter((name): name is string => typeof name === 'string');
    tagProjectId = projectId;
  } catch {
    // Mất mạng: giữ cache cũ, shell đã hiện stale.
  }
}

export function searchProjects(query: string): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (q === '') return [];
  return (useShellStore.getState().projects ?? [])
    .filter((p) => `${p.id} ${p.name}`.toLowerCase().includes(q))
    .slice(0, 10)
    .map((p) => ({
      id: `project:${p.id}`,
      title: p.name,
      detail: p.id,
      url: `/p/${p.id}/dashboard`,
    }));
}

export function searchTags(query: string, projectId: string | null): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (q === '' || projectId === null || tagProjectId !== projectId) return [];
  return tagNames
    .filter((name) => name.toLowerCase().includes(q))
    .slice(0, 10)
    .map((name) => ({
      id: `tag:${name}`,
      title: name,
      detail: projectId,
      url: `/p/${projectId}/data/io`,
    }));
}

export const projectSearchProvider: SearchProvider = {
  id: 'projects',
  search: (query) => searchProjects(query),
};

export const tagSearchProvider: SearchProvider = {
  id: 'tags',
  search: (query, ctx) => searchTags(query, ctx.projectId),
};
