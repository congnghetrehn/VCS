// DiagnosticList — @vcs/web (P6.0.4 §5.2, P6.1.1 DH-05): danh sách
// Diagnostic dùng chung (dock Problems + DiagnosticsPanel legacy), lọc
// theo severity + text + nguồn file, nhảy tới màn nguồn theo file.

import { useMemo, useState } from 'react';
import { t, type Lang } from '../i18n/index.js';
import type { ProblemItem } from '../registry/registry.js';
import { StatusBadge, type StatusKind } from './StatusBadge.js';

export type SeverityFilter = 'all' | 'error' | 'warning' | 'info';

export function filterDiagnostics(
  items: readonly ProblemItem[],
  filter: SeverityFilter,
  query = '',
  source = 'all',
): ProblemItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((d) => {
    if (filter !== 'all' && d.severity !== filter) return false;
    if (source !== 'all' && (d.file ?? '') !== source) return false;
    if (q === '') return true;
    return `${d.code} ${d.message} ${d.file ?? ''}`.toLowerCase().includes(q);
  });
}

/** Màn đích khi nhảy nguồn theo file diagnostic (DH-05); null = không map được. */
export function problemTarget(item: ProblemItem, projectId: string | null): string | null {
  if (projectId === null || projectId === '' || item.file === undefined) return null;
  const p = encodeURIComponent(projectId);
  const file = item.file;
  if (file.startsWith('tags/')) return `/p/${p}/data/io`;
  if (file.startsWith('plant/')) return `/p/${p}/model/equipment`;
  if (file.startsWith('hmi/')) return `/p/${p}/hmi/screens`;
  if (file.startsWith('plc/')) return `/p/${p}/controller/code`;
  if (file.includes('ce-matrix') || file.startsWith('tests/bindings')) return `/p/${p}/data/ce`;
  if (file.startsWith('tests/')) return `/p/${p}/verify/tests`;
  if (file.startsWith('comms/')) return `/p/${p}/data/refs`;
  return `/p/${p}/data/refs`;
}

const SEVERITY_KIND: Record<ProblemItem['severity'], StatusKind> = {
  error: 'error',
  warning: 'warn',
  info: 'info',
};

export interface DiagnosticListProps {
  items: readonly ProblemItem[];
  lang: Lang;
  testId?: string;
  projectId?: string | null;
  onJump?: (url: string) => void;
}

export function DiagnosticList({ items, lang, testId, projectId, onJump }: DiagnosticListProps) {
  const [filter, setFilter] = useState<SeverityFilter>('all');
  const [query, setQuery] = useState('');
  const [source, setSource] = useState('all');
  const sources = useMemo(
    () => [...new Set(items.map((d) => d.file).filter((f): f is string => f !== undefined))].sort(),
    [items],
  );
  const shown = useMemo(
    () => filterDiagnostics(items, filter, query, source),
    [items, filter, query, source],
  );
  return (
    <div data-testid={testId ?? 'diagnostic-list'}>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2">
          {t(lang, 'ui.diag.filter')}
          <select
            data-testid="diag-filter"
            className="min-h-11 rounded border border-line bg-surface px-2"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value as SeverityFilter);
            }}
          >
            <option value="all">{t(lang, 'ui.diag.all')}</option>
            <option value="error">error</option>
            <option value="warning">warning</option>
            <option value="info">info</option>
          </select>
        </label>
        <label className="flex items-center gap-2">
          {t(lang, 'ui.diag.search')}
          <input
            data-testid="diag-search"
            className="min-h-11 rounded border border-line bg-surface px-2"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
          />
        </label>
        <label className="flex items-center gap-2">
          {t(lang, 'ui.diag.source')}
          <select
            data-testid="diag-source"
            className="min-h-11 rounded border border-line bg-surface px-2"
            value={source}
            onChange={(e) => {
              setSource(e.target.value);
            }}
          >
            <option value="all">{t(lang, 'ui.diag.all')}</option>
            {sources.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </label>
      </div>
      {shown.length === 0 ? (
        <p className="mt-2" data-testid="diag-empty">
          {t(lang, 'ui.diag.empty')}
        </p>
      ) : (
        <ul className="mt-2 space-y-1">
          {shown.map((d, i) => {
            const target = problemTarget(d, projectId ?? null);
            return (
              <li
                key={`${d.code}-${String(i)}`}
                className="flex flex-wrap items-baseline gap-2"
                data-testid="diag-item"
              >
                <StatusBadge kind={SEVERITY_KIND[d.severity]} lang={lang} label={d.severity} />
                <strong>{d.code}</strong>
                <span>{d.message}</span>
                {d.file !== undefined && (
                  <span className="text-muted">
                    {d.file}
                    {d.line !== undefined ? `:${String(d.line)}` : ''}
                    {d.col !== undefined ? `:${String(d.col)}` : ''}
                  </span>
                )}
                {d.hint !== undefined && <span className="text-muted">— {d.hint}</span>}
                {target !== null && onJump !== undefined && (
                  <button
                    type="button"
                    data-testid="diag-jump"
                    className="min-h-11 rounded border border-line px-2 underline"
                    onClick={() => {
                      onJump(target);
                    }}
                  >
                    {t(lang, 'ui.diag.jump')}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
