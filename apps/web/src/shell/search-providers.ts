// Search providers Ctrl+K (P6.0.5 §5.1, P6.1.2): dự án (shell store) +
// tag + nguồn dữ liệu của dự án đang mở (cache nạp khi dự án đổi).
// Provider đồng bộ theo registry; cache rỗng thì không bịa kết quả.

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

let sourceEntries: Array<{ id: string; name: string; kind: string; status: string }> = [];
let sourceProjectId: string | null = null;

export async function refreshSourceSearch(projectId: string | null): Promise<void> {
  if (projectId === null) {
    sourceEntries = [];
    sourceProjectId = null;
    return;
  }
  if (sourceProjectId === projectId && sourceEntries.length > 0) return;
  try {
    const res = await fetch('/api/v1/data/sources');
    if (!res.ok) return;
    const body = (await res.json()) as {
      sources?: Array<{ id?: unknown; name?: unknown; kind?: unknown; computedStatus?: unknown }>;
    };
    sourceEntries = (body.sources ?? [])
      .filter((s) => typeof s.id === 'string')
      .map((s) => ({
        id: s.id as string,
        name: typeof s.name === 'string' ? s.name : (s.id as string),
        kind: typeof s.kind === 'string' ? s.kind : '',
        status: typeof s.computedStatus === 'string' ? s.computedStatus : '',
      }));
    sourceProjectId = projectId;
  } catch {
    // Mất mạng: giữ cache cũ, shell đã hiện stale.
  }
}

export function searchSources(query: string, projectId: string | null): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (q === '' || projectId === null || sourceProjectId !== projectId) return [];
  return sourceEntries
    .filter((s) => `${s.id} ${s.name} ${s.kind} ${s.status}`.toLowerCase().includes(q))
    .slice(0, 10)
    .map((s) => ({
      id: `source:${s.id}`,
      title: s.name,
      detail: `${s.kind} · ${s.status}`,
      url: `/p/${projectId}/data/sources`,
    }));
}

export const sourceSearchProvider: SearchProvider = {
  id: 'sources',
  search: (query, ctx) => searchSources(query, ctx.projectId),
};

// Thiết bị (P6.1.4): Ctrl+K mở topology focus node. Cache từ
// /api/v1/plant/equipment (id + model), nạp khi dự án đổi.
let equipmentEntries: Array<{ id: string; model: string }> = [];
let equipmentProjectId: string | null = null;

export async function refreshEquipmentSearch(projectId: string | null): Promise<void> {
  if (projectId === null) {
    equipmentEntries = [];
    equipmentProjectId = null;
    return;
  }
  if (equipmentProjectId === projectId && equipmentEntries.length > 0) return;
  try {
    const res = await fetch('/api/v1/plant/equipment');
    if (!res.ok) return;
    const body = (await res.json()) as {
      equipment?: Array<{ id?: unknown; model?: unknown }>;
    };
    equipmentEntries = (body.equipment ?? [])
      .filter((e) => typeof e.id === 'string')
      .map((e) => ({
        id: e.id as string,
        model: typeof e.model === 'string' ? e.model : '',
      }));
    equipmentProjectId = projectId;
  } catch {
    // Mất mạng: giữ cache cũ, shell đã hiện stale.
  }
}

export function searchEquipment(query: string, projectId: string | null): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (q === '' || projectId === null || equipmentProjectId !== projectId) return [];
  return equipmentEntries
    .filter((e) => `${e.id} ${e.model}`.toLowerCase().includes(q))
    .slice(0, 10)
    .map((e) => ({
      id: `equipment:${e.id}`,
      title: e.id,
      detail: e.model,
      url: `/p/${projectId}/data/topology?focus=${encodeURIComponent(e.id)}`,
    }));
}

export const equipmentSearchProvider: SearchProvider = {
  id: 'equipment',
  search: (query, ctx) => searchEquipment(query, ctx.projectId),
};

// Finding design review (P6.1.5): Ctrl+K tìm theo mã DR/thiết bị, mở
// /data/design-review?focus=<key>. Cache từ API design-review.
let designReviewEntries: Array<{ key: string; rule: string; equipment: string; status: string }> = [];
let designReviewProjectId: string | null = null;

export async function refreshDesignReviewSearch(projectId: string | null): Promise<void> {
  if (projectId === null) {
    designReviewEntries = [];
    designReviewProjectId = null;
    return;
  }
  if (designReviewProjectId === projectId && designReviewEntries.length > 0) return;
  try {
    const res = await fetch('/api/v1/data/design-review');
    if (!res.ok) return;
    const body = (await res.json()) as {
      findings?: Array<{
        key?: unknown;
        rule?: unknown;
        status?: unknown;
        subject?: { equipment?: unknown; members?: unknown };
      }>;
    };
    designReviewEntries = (body.findings ?? [])
      .filter((f) => typeof f.key === 'string' && typeof f.rule === 'string')
      .map((f) => ({
        key: f.key as string,
        rule: f.rule as string,
        equipment:
          typeof f.subject?.equipment === 'string'
            ? f.subject.equipment
            : Array.isArray(f.subject?.members)
              ? f.subject.members.join('+')
              : '',
        status: typeof f.status === 'string' ? f.status : '',
      }));
    designReviewProjectId = projectId;
  } catch {
    // Mất mạng: giữ cache cũ, shell đã hiện stale.
  }
}

export function searchDesignReview(query: string, projectId: string | null): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (q === '' || projectId === null || designReviewProjectId !== projectId) return [];
  return designReviewEntries
    .filter((f) => `${f.rule} ${f.equipment} ${f.status}`.toLowerCase().includes(q))
    .slice(0, 10)
    .map((f) => ({
      id: `design-review:${f.key}`,
      title: `${f.rule} ${f.equipment}`,
      detail: f.status,
      url: `/p/${projectId}/data/design-review?focus=${encodeURIComponent(f.key)}`,
    }));
}

export const designReviewSearchProvider: SearchProvider = {
  id: 'design-review',
  search: (query, ctx) => searchDesignReview(query, ctx.projectId),
};
