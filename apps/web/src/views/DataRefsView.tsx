// Màn `/p/:p/data/refs` — @vcs/web (M6 §7.4, P6.1.1): reference graph,
// where-used/impact, chẩn đoán REF-*, rename (engineer) qua dialog diff.
// Đủ 4 trạng thái loading/error/empty/data; server ép quyền viewData.

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchImpact,
  fetchRefs,
  type ImpactResponse,
  type RefEntity,
  type RefsResponse,
  type RenameKind,
} from '../api/data.js';
import { RenameDialog } from '../components/RenameDialog.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';

const RENAME_KINDS: RenameKind[] = ['tag', 'equipment', 'hmiScreen', 'test'];

export default function DataRefsView({ lang, projectId }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canRename = role === 'engineer';
  const [data, setData] = useState<RefsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState('all');
  const [selected, setSelected] = useState<RefEntity | null>(null);
  const [impact, setImpact] = useState<ImpactResponse | null>(null);
  const [renaming, setRenaming] = useState<RefEntity | null>(null);

  const reload = useCallback(async () => {
    try {
      const fresh = await fetchRefs();
      setData(fresh);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  const kinds = useMemo(
    () => [...new Set((data?.entities ?? []).map((e) => e.kind))].sort(),
    [data],
  );
  const entities = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.entities ?? []).filter(
      (e) =>
        (kindFilter === 'all' || e.kind === kindFilter) &&
        (q === '' || `${e.kind} ${e.id} ${e.file}`.toLowerCase().includes(q)),
    );
  }, [data, query, kindFilter]);

  async function select(entity: RefEntity): Promise<void> {
    setSelected(entity);
    setImpact(null);
    try {
      setImpact(await fetchImpact(entity.kind, entity.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-6" data-testid="data-refs-view">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, 'refs.title')}
        {projectId !== null ? ` — ${projectId}` : ''}
      </h1>
      {data === null && error === null && (
        <p role="status" data-testid="refs-loading" className="mt-3">
          {t(lang, 'refs.loading')}
        </p>
      )}
      {error !== null && (
        <div data-testid="refs-error" className="mt-3">
          <p role="alert">
            {t(lang, 'refs.error')}: {error}
          </p>
          <button
            type="button"
            className="mt-2 min-h-11 rounded border border-line px-4"
            onClick={() => void reload()}
          >
            {t(lang, 'refs.retry')}
          </button>
        </div>
      )}
      {data !== null && data.entities.length === 0 && (
        <p data-testid="refs-empty" className="mt-3">
          {t(lang, 'refs.empty')}
        </p>
      )}
      {data !== null && data.entities.length > 0 && (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2">
              {t(lang, 'refs.search')}
              <input
                data-testid="refs-search"
                className="min-h-11 rounded border border-line bg-surface px-2"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                }}
              />
            </label>
            <select
              aria-label={t(lang, 'refs.kind.all')}
              data-testid="refs-kind"
              className="min-h-11 rounded border border-line bg-surface px-2"
              value={kindFilter}
              onChange={(e) => {
                setKindFilter(e.target.value);
              }}
            >
              <option value="all">{t(lang, 'refs.kind.all')}</option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <span data-testid="refs-count">
              {String(entities.length)} / {String(data.entities.length)}
            </span>
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <ul data-testid="refs-entities" className="space-y-1">
              {entities.map((e) => (
                <li key={`${e.kind}:${e.id}`}>
                  <button
                    type="button"
                    data-testid={`refs-entity-${e.kind}-${e.id}`}
                    className={`min-h-11 w-full rounded border border-line px-2 text-left ${
                      selected?.kind === e.kind && selected.id === e.id ? 'bg-surface-3 font-semibold' : ''
                    }`}
                    onClick={() => void select(e)}
                  >
                    <span className="text-muted">{e.kind}</span>{' '}
                    <span className="font-mono">{e.id}</span>{' '}
                    <span className="text-muted">
                      {e.file}:{String(e.line)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div data-testid="refs-impact">
              {selected === null ? (
                <p>{t(lang, 'refs.select')}</p>
              ) : (
                <>
                  <h2 className="font-bold">
                    {selected.kind} <span className="font-mono">{selected.id}</span>
                  </h2>
                  <p className="text-muted">
                    {t(lang, 'refs.definition')}: {selected.file}:{String(selected.line)}
                  </p>
                  {canRename && (RENAME_KINDS as string[]).includes(selected.kind) && (
                    <button
                      type="button"
                      data-testid="refs-rename"
                      className="mt-2 min-h-11 rounded border border-line px-4"
                      onClick={() => {
                        setRenaming(selected);
                      }}
                    >
                      {t(lang, 'refs.rename')}
                    </button>
                  )}
                  {impact !== null && (
                    <>
                      <h3 className="mt-3 font-semibold">
                        {t(lang, 'refs.usedBy')} ({String(impact.usedBy.length)})
                      </h3>
                      <ul data-testid="refs-used-by" className="space-y-1">
                        {impact.usedBy.map((e, i) => (
                          <li key={i} className="font-mono text-sm">
                            {e.file}:{String(e.line)} {e.from.kind} {e.from.id} ({e.via})
                          </li>
                        ))}
                      </ul>
                      <h3 className="mt-3 font-semibold">
                        {t(lang, 'refs.uses')} ({String(impact.uses.length)})
                      </h3>
                      <ul data-testid="refs-uses" className="space-y-1">
                        {impact.uses.map((e, i) => (
                          <li key={i} className="font-mono text-sm">
                            {e.to.kind} {e.to.id} ({e.via})
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
          {data.diagnostics.length > 0 && (
            <div data-testid="refs-diagnostics" className="mt-4">
              <h2 className="font-bold">{t(lang, 'refs.diagnostics')}</h2>
              <ul className="mt-1 space-y-1">
                {data.diagnostics.map((d, i) => (
                  <li key={`${d.code}-${String(i)}`}>
                    <strong>{d.code}</strong> {d.message}
                    {d.file !== undefined
                      ? ` (${d.file}${d.line !== undefined ? `:${String(d.line)}` : ''})`
                      : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      {renaming !== null && (
        <RenameDialog
          lang={lang}
          kind={renaming.kind as RenameKind}
          oldId={renaming.id}
          onClose={() => {
            setRenaming(null);
          }}
          onApplied={() => {
            void reload();
          }}
        />
      )}
    </section>
  );
}
