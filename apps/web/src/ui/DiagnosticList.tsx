// DiagnosticList — @vcs/web (P6.0.4 §5.2): danh sách Diagnostic dùng
// chung (dock Problems + DiagnosticsPanel legacy tách ra dùng chung),
// lọc theo severity, mã + thông điệp + hint hướng sửa.

import { useMemo, useState } from 'react';
import { t, type Lang } from '../i18n/index.js';
import type { ProblemItem } from '../registry/registry.js';
import { StatusBadge, type StatusKind } from './StatusBadge.js';

export type SeverityFilter = 'all' | 'error' | 'warning' | 'info';

export function filterDiagnostics(
  items: readonly ProblemItem[],
  filter: SeverityFilter,
): ProblemItem[] {
  return filter === 'all' ? [...items] : items.filter((d) => d.severity === filter);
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
}

export function DiagnosticList({ items, lang, testId }: DiagnosticListProps) {
  const [filter, setFilter] = useState<SeverityFilter>('all');
  const shown = useMemo(() => filterDiagnostics(items, filter), [items, filter]);
  return (
    <div data-testid={testId ?? 'diagnostic-list'}>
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
      {shown.length === 0 ? (
        <p className="mt-2" data-testid="diag-empty">
          {t(lang, 'ui.diag.empty')}
        </p>
      ) : (
        <ul className="mt-2 space-y-1">
          {shown.map((d, i) => (
            <li
              key={`${d.code}-${String(i)}`}
              className="flex flex-wrap items-baseline gap-2"
              data-testid="diag-item"
            >
              <StatusBadge kind={SEVERITY_KIND[d.severity]} lang={lang} label={d.severity} />
              <strong>{d.code}</strong>
              <span>{d.message}</span>
              {d.hint !== undefined && <span className="text-muted">— {d.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
