// Màn `/p/:p/audit` — @vcs/web (M6 §6.2/§9.9, P6.3.6 Q3): sổ audit
// chỉ-đọc lọc action/entity/actor/from/to + xuất CSV/JSON (server
// ghi audit.exported). Engineer/witness xem; instructor/trainee
// server 403 hiện trạng thái lỗi.
import { useCallback, useEffect, useState } from 'react';
import {
  downloadAuditExport,
  fetchAudit,
  type AuditEntryDto,
} from '../api/baselines.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { fmtTime } from './verify-runs-shared.js';

const PAGE = 100;

export default function AuditView({ lang, projectId }: RouteViewProps) {
  const [items, setItems] = useState<AuditEntryDto[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState('');
  const [entity, setEntity] = useState('');
  const [actor, setActor] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const filters = useCallback(
    () => ({
      ...(action.trim() !== '' ? { action: action.trim() } : {}),
      ...(entity.trim() !== '' ? { entity: entity.trim() } : {}),
      ...(actor.trim() !== '' ? { actor: actor.trim() } : {}),
      ...(from.trim() !== '' ? { from: from.trim() } : {}),
      ...(to.trim() !== '' ? { to: to.trim() } : {}),
    }),
    [action, entity, actor, from, to],
  );

  const reload = useCallback(async () => {
    try {
      const page = await fetchAudit({ ...filters(), limit: PAGE, offset: 0 });
      setItems(page.items);
      setTotal(page.total);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setItems(null);
    }
  }, [filters]);

  useEffect(() => {
    void reload();
    // Chỉ nạp lần đầu/đổi dự án; lọc bấm nút Lọc tường minh.
  }, [projectId]);

  async function loadMore(): Promise<void> {
    try {
      const page = await fetchAudit({
        ...filters(),
        limit: PAGE,
        offset: items?.length ?? 0,
      });
      setItems((prev) => [...(prev ?? []), ...page.items]);
      setTotal(page.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function onExport(format: 'csv' | 'json'): Promise<void> {
    try {
      await downloadAuditExport(format, filters());
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const field = (
    label: string,
    value: string,
    set: (v: string) => void,
    testId: string,
  ) => (
    <label className="flex flex-col gap-1">
      {label}
      <input
        data-testid={testId}
        className="min-h-11 rounded border border-line bg-surface px-2"
        value={value}
        onChange={(e) => {
          set(e.target.value);
        }}
      />
    </label>
  );

  return (
    <section className="flex flex-col gap-4 p-4">
      <header>
        <h1 className="text-xl font-bold">{t(lang, 'audit.title')}</h1>
        <p className="text-muted">{t(lang, 'audit.subtitle')}</p>
      </header>

      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void reload();
        }}
      >
        {field(t(lang, 'audit.filterAction'), action, setAction, 'audit-filter-action')}
        {field(t(lang, 'audit.filterEntity'), entity, setEntity, 'audit-filter-entity')}
        {field(t(lang, 'audit.filterActor'), actor, setActor, 'audit-filter-actor')}
        {field(t(lang, 'audit.filterFrom'), from, setFrom, 'audit-filter-from')}
        {field(t(lang, 'audit.filterTo'), to, setTo, 'audit-filter-to')}
        <button
          type="submit"
          data-testid="audit-apply"
          className="min-h-11 rounded border border-line bg-surface-2 px-3 font-semibold"
        >
          {t(lang, 'audit.apply')}
        </button>
        <button
          type="button"
          data-testid="audit-export-csv"
          className="min-h-11 rounded border border-line px-3"
          onClick={() => {
            void onExport('csv');
          }}
        >
          {t(lang, 'audit.exportCsv')}
        </button>
        <button
          type="button"
          data-testid="audit-export-json"
          className="min-h-11 rounded border border-line px-3"
          onClick={() => {
            void onExport('json');
          }}
        >
          {t(lang, 'audit.exportJson')}
        </button>
      </form>

      {error !== null && (
        <div role="alert" className="rounded border border-line px-3 py-2">
          <p>
            {t(lang, 'audit.error')}: {error}
          </p>
          <button
            type="button"
            className="min-h-11 underline"
            onClick={() => {
              void reload();
            }}
          >
            {t(lang, 'audit.retry')}
          </button>
        </div>
      )}

      {items === null && error === null ? (
        <p>{t(lang, 'audit.loading')}</p>
      ) : items !== null && items.length === 0 ? (
        <p data-testid="audit-empty">{t(lang, 'audit.empty')}</p>
      ) : items !== null ? (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th scope="col" className="px-2 py-1">{t(lang, 'audit.colTime')}</th>
                  <th scope="col" className="px-2 py-1">{t(lang, 'audit.colActor')}</th>
                  <th scope="col" className="px-2 py-1">{t(lang, 'audit.colAction')}</th>
                  <th scope="col" className="px-2 py-1">{t(lang, 'audit.colEntity')}</th>
                  <th scope="col" className="px-2 py-1">{t(lang, 'audit.colDetail')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.id} data-testid={`audit-row-${r.action}`} className="border-t border-line">
                    <td className="px-2 py-1">{fmtTime(r.at)}</td>
                    <td className="px-2 py-1">
                      {r.actor} ({r.role})
                    </td>
                    <td className="px-2 py-1">{r.action}</td>
                    <td className="px-2 py-1">{r.entity}</td>
                    <td className="px-2 py-1">
                      <code className="break-all">
                        {r.detail !== undefined ? JSON.stringify(r.detail) : '—'}
                      </code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {items.length < total && (
            <button
              type="button"
              className="min-h-11 self-start rounded border border-line px-3"
              onClick={() => {
                void loadMore();
              }}
            >
              {t(lang, 'audit.loadMore')} ({items.length}/{total})
            </button>
          )}
        </>
      ) : null}
    </section>
  );
}
