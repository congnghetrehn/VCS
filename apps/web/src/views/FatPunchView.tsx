// Màn F4 `/p/:p/fat/punch` — @vcs/web (M6 §9.10, P6.3.7 Q3):
// punch A/B/C, FSM open→in-progress→fixed→verified→closed + waived
// (lý do+hạn), history chỉ-thêm. Witness tạo/bình luận; engineer
// chuyển trạng thái; instructor chỉ-đọc.
import { useCallback, useEffect, useState } from 'react';
import {
  commentFatPunch,
  createFatPunch,
  fetchFatPunch,
  transitionFatPunch,
  type FatPunchDto,
} from '../api/fat.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';

const inputCls = 'min-h-11 rounded border border-line bg-surface px-2';
const btnCls = 'min-h-11 rounded border border-line px-3';
const STATUSES = ['open', 'in-progress', 'fixed', 'verified', 'closed', 'waived'];
const NEXT: Record<string, string[]> = {
  open: ['in-progress', 'waived'],
  'in-progress': ['fixed', 'open', 'waived'],
  fixed: ['verified', 'in-progress', 'waived'],
  verified: ['closed', 'fixed'],
  closed: [],
  waived: ['open'],
};

export default function FatPunchView({ lang, projectId }: RouteViewProps) {
  const role = useShellStore((s) => s.role);
  const canCreate = role === 'engineer' || role === 'witness';
  const canTransition = role === 'engineer';
  const [items, setItems] = useState<FatPunchDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState('B');
  const [assignee, setAssignee] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [waiverReason, setWaiverReason] = useState('');
  const [waiverExpires, setWaiverExpires] = useState('');

  const reload = useCallback(async () => {
    try {
      const page = await fetchFatPunch({ status: statusFilter, severity: severityFilter });
      setItems(page.items);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [statusFilter, severityFilter]);

  useEffect(() => {
    void reload();
  }, [reload, projectId]);

  async function onCreate(): Promise<void> {
    setBusy(true);
    try {
      const created = await createFatPunch({
        title, severity, ...(assignee.trim() !== '' ? { assignee } : {}),
      });
      setNotice(`${created.id} ${created.severity} ${created.status}`);
      setTitle('');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onTransition(item: FatPunchDto, to: string): Promise<void> {
    setBusy(true);
    try {
      const body: Record<string, unknown> = { to };
      if (to === 'waived') {
        body['waiver'] = {
          reason: waiverReason,
          expiresAt: waiverExpires === '' ? '' : new Date(waiverExpires).toISOString(),
        };
      }
      const updated = await transitionFatPunch(item.id, body);
      setNotice(`${updated.id} → ${updated.status}`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onComment(item: FatPunchDto): Promise<void> {
    setBusy(true);
    try {
      await commentFatPunch(item.id, comment);
      setComment('');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }


  return (
    <section className="flex flex-col gap-4 p-4">
      <header>
        <h1 className="text-xl font-bold">{t(lang, 'fat.punch.title')}</h1>
        <p className="text-muted">{t(lang, 'fat.punch.subtitle')}</p>
      </header>
      {notice !== null && (
        <p data-testid="fat-punch-notice" className="rounded border border-line px-3 py-2">{notice}</p>
      )}
      {error !== null && (
        <div role="alert" className="rounded border border-line px-3 py-2">
          <p>{error}</p>
          <button type="button" className="min-h-11 underline" onClick={() => { void reload(); }}>
            {t(lang, 'fat.procedures.retry')}
          </button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <label className="flex flex-col gap-1">
          {t(lang, 'fat.punch.status')}
          <select data-testid="fat-punch-status-filter" className={inputCls} value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); }}>
            <option value="">{t(lang, 'fat.punch.all')}</option>
            {STATUSES.map((s) => (<option key={s} value={s}>{s}</option>))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          {t(lang, 'fat.punch.severity')}
          <select data-testid="fat-punch-severity-filter" className={inputCls} value={severityFilter}
            onChange={(e) => { setSeverityFilter(e.target.value); }}>
            <option value="">{t(lang, 'fat.punch.all')}</option>
            <option value="A">A</option>
            <option value="B">B</option>
            <option value="C">C</option>
          </select>
        </label>
      </div>

      {canCreate && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            {t(lang, 'fat.procedures.titleField')}
            <input data-testid="fat-punch-title" className={inputCls} value={title}
              onChange={(e) => { setTitle(e.target.value); }} />
          </label>
          <label className="flex flex-col gap-1">
            {t(lang, 'fat.punch.severity')}
            <select data-testid="fat-punch-severity" className={inputCls} value={severity}
              onChange={(e) => { setSeverity(e.target.value); }}>
              <option value="A">A</option>
              <option value="B">B</option>
              <option value="C">C</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            {t(lang, 'fat.punch.assignee')}
            <input className={inputCls} value={assignee}
              onChange={(e) => { setAssignee(e.target.value); }} />
          </label>
          <button type="button" data-testid="fat-punch-create" className={btnCls} disabled={busy}
            onClick={() => { void onCreate(); }}>
            {t(lang, 'fat.punch.create')}
          </button>
        </div>
      )}

      {items === null ? (
        <p>{t(lang, 'fat.procedures.loading')}</p>
      ) : items.length === 0 ? (
        <p data-testid="fat-punch-empty">{t(lang, 'fat.punch.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => {
            const waiverExpired = item.waiverExpired;
            const waiver =
              typeof item.waiver === 'object' && item.waiver !== null
                ? (item.waiver as Record<string, unknown>)
                : null;
            return (
              <li key={item.id} className="rounded border border-line p-3">
                <button type="button" className="min-h-11 text-left font-semibold underline"
                  data-testid={`fat-punch-${item.id}`}
                  onClick={() => { setSelected(selected === item.id ? null : item.id); }}>
                  [{item.severity}] {item.title} — {item.status}
                </button>
                <span className="text-muted">
                  {' '}{item.id}
                  {item.assignee !== undefined ? ` · ${item.assignee}` : ''}
                  {item.due !== undefined ? ` · ${t(lang, 'fat.punch.due')} ${item.due}` : ''}
                  {waiverExpired ? ` · ${t(lang, 'fat.punch.waiverExpired')}` : ''}
                </span>
                {selected === item.id && (
                  <div className="mt-2 flex flex-col gap-2">
                    {item.description !== undefined && <p>{item.description}</p>}
                    {waiver !== null && (
                      <p className="text-muted">
                        {t(lang, 'fat.punch.waive')}: {typeof waiver['reason'] === 'string' ? waiver['reason'] : ''} · {typeof waiver['expiresAt'] === 'string' ? waiver['expiresAt'] : ''}
                      </p>
                    )}
                    <h3 className="font-semibold">{t(lang, 'fat.punch.history')}</h3>
                    <ul>
                      {(item.history ?? []).map((h, i) => (
                        <li key={i} className="text-muted">
                          {h.at} {h.actor} ({h.role}): {h.action}
                          {typeof h.detail === 'object' && h.detail !== null &&
                          typeof (h.detail as Record<string, unknown>)['comment'] === 'string'
                            ? ` — ${String((h.detail as Record<string, unknown>)['comment'])}`
                            : ''}
                        </li>
                      ))}
                    </ul>
                    {canTransition && (NEXT[item.status] ?? []).length > 0 && (
                      <div className="flex flex-wrap items-end gap-2">
                        {(NEXT[item.status] ?? []).map((to) => (
                          <button key={to} type="button" className={btnCls} disabled={busy}
                            data-testid={`fat-punch-to-${to}`}
                            onClick={() => { void onTransition(item, to); }}>
                            {t(lang, 'fat.punch.transition')}: {to}
                          </button>
                        ))}
                        <label className="flex flex-col gap-1">
                          {t(lang, 'fat.punch.waiverReason')}
                          <input className={inputCls} value={waiverReason}
                            onChange={(e) => { setWaiverReason(e.target.value); }} />
                        </label>
                        <label className="flex flex-col gap-1">
                          {t(lang, 'fat.punch.waiverExpires')}
                          <input className={inputCls} type="datetime-local" value={waiverExpires}
                            onChange={(e) => { setWaiverExpires(e.target.value); }} />
                        </label>
                      </div>
                    )}
                    {canCreate && (
                      <div className="flex flex-wrap items-end gap-2">
                        <label className="flex flex-col gap-1">
                          {t(lang, 'fat.punch.comment')}
                          <input data-testid="fat-punch-comment" className={inputCls} value={comment}
                            onChange={(e) => { setComment(e.target.value); }} />
                        </label>
                        <button type="button" className={btnCls} disabled={busy}
                          onClick={() => { void onComment(item); }}>
                          {t(lang, 'fat.punch.comment')}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
