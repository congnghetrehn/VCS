// Hook bố cục Run console — @vcs/web (P6.2.3 Q3): nạp
// run/layouts.yaml qua API, bố cục mặc định theo dự án khi chưa có
// file, sửa tại chỗ (dirty) + lưu tường minh etag (409 hiện rõ).
// Chỉ engineer lưu được (editDefinitions); vai khác sửa xem thử
// trong phiên, nút lưu khóa kèm lý do ở RunLayoutBar.

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { RunLayout, RunLayoutsFile } from '@vcs/schemas';
import { fetchRunLayouts, saveRunLayouts } from '../api/run-layouts.js';
import type { RunTagDef } from './run-store.js';

/** Bố cục mặc định: nhóm theo thiết bị + nhóm còn lại; scope rỗng. */
export function defaultLayout(defs: readonly RunTagDef[]): RunLayout {
  const byEquipment = new Map<string, string[]>();
  const rest: string[] = [];
  for (const def of defs) {
    if (def.equipment !== undefined) {
      const list = byEquipment.get(def.equipment) ?? [];
      list.push(def.name);
      byEquipment.set(def.equipment, list);
    } else {
      rest.push(def.name);
    }
  }
  const groups = [...byEquipment.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([equipment, tags]) => ({
      id: `eq-${equipment}`,
      name: equipment,
      items: tags.map((tag) => ({ kind: 'tag' as const, tag })),
    }));
  if (rest.length > 0) {
    groups.push({
      id: 'other',
      name: '—',
      items: rest.map((tag) => ({ kind: 'tag' as const, tag })),
    });
  }
  return { id: 'default', name: 'Default', watchGroups: groups, scopeSignals: [] };
}

export interface RunLayoutsState {
  loading: boolean;
  error: string | null;
  exists: boolean;
  reason: string | undefined;
  diagnostics: Array<{ code: string; message: string }>;
  file: RunLayoutsFile;
  etag: string | null;
  dirty: boolean;
  saving: boolean;
  activeLayout: RunLayout;
  setActiveLayout: (id: string) => void;
  updateActiveLayout: (mutate: (layout: RunLayout) => RunLayout) => void;
  addLayout: (name: string) => void;
  renameActiveLayout: (name: string) => void;
  deleteActiveLayout: () => void;
  save: () => Promise<void>;
  reload: () => Promise<void>;
}

function slugify(name: string, taken: ReadonlySet<string>): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'layout';
  let id = base;
  let n = 2;
  while (taken.has(id)) {
    id = `${base}-${String(n)}`;
    n += 1;
  }
  return id;
}

export function useRunLayouts(
  projectId: string | null,
  defs: readonly RunTagDef[],
): RunLayoutsState {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exists, setExists] = useState(false);
  const [reason, setReason] = useState<string | undefined>(undefined);
  const [diagnostics, setDiagnostics] = useState<Array<{ code: string; message: string }>>([]);
  const [file, setFile] = useState<RunLayoutsFile>({ schemaVersion: 1, layouts: [] });
  const [etag, setEtag] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeId, setActiveId] = useState<string | undefined>(undefined);

  const reload = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      const res = await fetchRunLayouts();
      setExists(res.exists);
      setReason(res.reason);
      setDiagnostics(res.diagnostics);
      setFile(res.layouts);
      setEtag(res.etag);
      setActiveId(res.layouts.activeLayoutId ?? res.layouts.layouts[0]?.id);
      setDirty(false);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  const fallback = useMemo(() => defaultLayout(defs), [defs]);
  const activeLayout = useMemo<RunLayout>(() => {
    const found = file.layouts.find((l) => l.id === activeId) ?? file.layouts[0];
    return found ?? fallback;
  }, [file, activeId, fallback]);

  const replaceFile = useCallback((next: RunLayoutsFile): void => {
    setFile(next);
    setDirty(true);
  }, []);

  const updateActiveLayout = useCallback(
    (mutate: (layout: RunLayout) => RunLayout): void => {
      const current = file.layouts.find((l) => l.id === activeLayout.id);
      const base = current ?? activeLayout;
      const next = mutate(structuredClone(base));
      const layouts =
        current === undefined
          ? [...file.layouts, next]
          : file.layouts.map((l) => (l.id === next.id ? next : l));
      replaceFile({ ...file, layouts, activeLayoutId: next.id });
      setActiveId(next.id);
    },
    [file, activeLayout, replaceFile],
  );

  const setActiveLayout = useCallback(
    (id: string): void => {
      setActiveId(id);
      if (file.layouts.some((l) => l.id === id)) {
        replaceFile({ ...file, activeLayoutId: id });
      }
    },
    [file, replaceFile],
  );

  const addLayout = useCallback(
    (name: string): void => {
      const taken = new Set(file.layouts.map((l) => l.id));
      const id = slugify(name, taken);
      const layout: RunLayout = {
        id,
        name,
        watchGroups: structuredClone(activeLayout.watchGroups),
        scopeSignals: structuredClone(activeLayout.scopeSignals),
        ...(activeLayout.trigger !== undefined
          ? { trigger: structuredClone(activeLayout.trigger) }
          : {}),
        ...(activeLayout.windowMs !== undefined ? { windowMs: activeLayout.windowMs } : {}),
      };
      replaceFile({ ...file, layouts: [...file.layouts, layout], activeLayoutId: id });
      setActiveId(id);
    },
    [file, activeLayout, replaceFile],
  );

  const renameActiveLayout = useCallback(
    (name: string): void => {
      updateActiveLayout((layout) => ({ ...layout, name }));
    },
    [updateActiveLayout],
  );

  const deleteActiveLayout = useCallback((): void => {
    const layouts = file.layouts.filter((l) => l.id !== activeLayout.id);
    const nextActive = layouts[0]?.id;
    replaceFile({
      schemaVersion: 1,
      layouts,
      ...(nextActive !== undefined ? { activeLayoutId: nextActive } : {}),
    });
    setActiveId(nextActive);
  }, [file, activeLayout, replaceFile]);

  const save = useCallback(async (): Promise<void> => {
    setSaving(true);
    setError(null);
    try {
      // Bố cục mặc định chưa từng sửa vẫn lưu được thành file thật.
      const toSave: RunLayoutsFile =
        file.layouts.length === 0
          ? { schemaVersion: 1, layouts: [activeLayout], activeLayoutId: activeLayout.id }
          : file;
      const res = await saveRunLayouts(toSave, etag);
      setFile(res.layouts);
      setEtag(res.etag);
      setExists(true);
      setReason(undefined);
      setDiagnostics(res.diagnostics);
      setDirty(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }, [file, etag, activeLayout]);

  return {
    loading,
    error,
    exists,
    reason,
    diagnostics,
    file,
    etag,
    dirty,
    saving,
    activeLayout,
    setActiveLayout,
    updateActiveLayout,
    addLayout,
    renameActiveLayout,
    deleteActiveLayout,
    save,
    reload,
  };
}
