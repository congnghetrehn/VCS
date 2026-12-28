// Operator log — @vcs/web (P6.4.3 HM-05): bảng append-only, lọc,
// xuất CSV/JSON, xóa tường minh engineer + lý do (audit phía server).
import { useCallback, useEffect, useState } from 'react';
import { can } from '@vcs/schemas';
import {
  HmiWorkspaceApiError,
  deleteOperatorLog,
  exportOperatorLog,
  fetchOperatorLog,
  type OperatorLogPage,
} from '../api/hmi-workspace.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { Alert } from '../ui/Alert.js';
import { Button } from '../ui/Button.js';
import { ConfirmDialog } from '../ui/ConfirmDialog.js';
import { inputClassName } from '../ui/Field.js';

const KINDS = [
  'tag.write',
  'tag.momentary.press',
  'tag.momentary.release',
  'tag.pulse',
  'tag.release.disconnect',
  'tag.release.pulse-expired',
];
const ROLES = ['engineer', 'witness', 'instructor', 'trainee'];

export default function HmiOperatorLogView(props: RouteViewProps) {
  const lang = props.lang;
  const projectId = props.projectId ?? '';
  const role = useShellStore((s) => s.role);
  const canView = role !== null && can(role, 'viewOperatorLog');
  const canDelete = role !== null && can(role, 'deleteOperatorLog');
  const [page, setPage] = useState<OperatorLogPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actor, setActor] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [kind, setKind] = useState('');
  const [tag, setTag] = useState('');
  const [beforeId, setBeforeId] = useState('');
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    if (!canView) return;
    try {
      setPage(
        await fetchOperatorLog({
          actor: actor.trim(),
          role: roleFilter,
          kind,
          tag: tag.trim(),
          limit: 200,
        }),
      );
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [canView, actor, roleFilter, kind, tag]);
  useEffect(() => {
    void load();
  }, [load]);

  const doExport = async (format: 'csv' | 'json'): Promise<void> => {
    setError(null);
    try {
      const { blob, truncated } = await exportOperatorLog(
        { actor: actor.trim(), role: roleFilter, kind, tag: tag.trim() },
        format,
      );
      if (truncated) setNotice(t(lang, 'hmi.op.truncated'));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `operator-log.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(
        err instanceof HmiWorkspaceApiError ? err.message : String(err),
      );
    }
  };

  const [confirmDelete, setConfirmDelete] = useState(false);
  const doDelete = async (): Promise<void> => {
    const mark = Number(beforeId);
    if (!Number.isInteger(mark) || mark <= 0 || reason.trim() === '') return;
    setConfirmDelete(false);
    setError(null);
    setNotice(null);
    try {
      const result = await deleteOperatorLog({
        beforeId: mark,
        reason: reason.trim(),
        confirm: true,
      });
      setNotice(`${t(lang, 'hmi.op.deleted')}: ${String(result.deleted)}`);
      setBeforeId('');
      setReason('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="hmi-operator-log-view">
      <h1 data-route-focus className="text-xl font-bold">{t(lang, 'hmi.op.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'hmi.op.subtitle')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="ghost" onClick={() => { props.navigate(`/p/${projectId}/hmi/screens`); }}>{t(lang, 'hmi.ws.title')}</Button>
        <Button variant="ghost" onClick={() => { props.navigate(`/p/${projectId}/hmi/symbols`); }}>{t(lang, 'hmi.ws.symbols')}</Button>
      </div>
      {!canView && (
        <div className="mt-3">
          <Alert level="warning" lang={lang} testId="hmi-op-no-access">
            {t(lang, 'hmi.op.noAccess')}
          </Alert>
        </div>
      )}
      {error !== null && (
        <div className="mt-3"><Alert level="error" lang={lang}>{error}</Alert></div>
      )}
      {notice !== null && (
        <div className="mt-3"><Alert level="success" lang={lang}>{notice}</Alert></div>
      )}
      {canView && (
        <>
          <div className="mt-4 flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'hmi.op.actor')}
              <input className={inputClassName} data-testid="hmi-op-actor" value={actor}
                onChange={(e) => { setActor(e.target.value); }} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'hmi.op.role')}
              <select className={inputClassName} data-testid="hmi-op-role" value={roleFilter}
                onChange={(e) => { setRoleFilter(e.target.value); }}>
                <option value="">{t(lang, 'hmi.op.all')}</option>
                {ROLES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'hmi.op.kind')}
              <select className={inputClassName} data-testid="hmi-op-kind" value={kind}
                onChange={(e) => { setKind(e.target.value); }}>
                <option value="">{t(lang, 'hmi.op.all')}</option>
                {KINDS.map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'hmi.op.tag')}
              <input className={inputClassName} data-testid="hmi-op-tag" value={tag}
                onChange={(e) => { setTag(e.target.value); }} />
            </label>
            <Button lang={lang} data-testid="hmi-op-reload" onClick={() => { void load(); }}>
              {t(lang, 'hmi.op.reload')}
            </Button>
            <Button lang={lang} data-testid="hmi-op-export-csv" onClick={() => { void doExport('csv'); }}>
              {t(lang, 'hmi.op.exportCsv')}
            </Button>
            <Button lang={lang} data-testid="hmi-op-export-json" onClick={() => { void doExport('json'); }}>
              {t(lang, 'hmi.op.exportJson')}
            </Button>
          </div>
          {page === null && error === null && <p className="mt-4">{t(lang, 'hmi.op.loading')}</p>}
          {page !== null && (
            <>
              <p className="mt-3 text-sm" data-testid="hmi-op-total">
                {t(lang, 'hmi.op.total')}: {page.total}
                {page.truncated && <> · {t(lang, 'hmi.op.truncated')}</>}
              </p>
              {page.items.length === 0 && <p className="mt-4">{t(lang, 'hmi.op.empty')}</p>}
              {page.items.length > 0 && (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-sm" data-testid="hmi-op-table">
                    <thead>
                      <tr>
                        <th className="px-2 py-1">id</th>
                        <th className="px-2 py-1">{t(lang, 'hmi.op.actor')}</th>
                        <th className="px-2 py-1">{t(lang, 'hmi.op.role')}</th>
                        <th className="px-2 py-1">{t(lang, 'hmi.op.kind')}</th>
                        <th className="px-2 py-1">{t(lang, 'hmi.op.tag')}</th>
                        <th className="px-2 py-1">{t(lang, 'hmi.op.value')}</th>
                        <th className="px-2 py-1">{t(lang, 'hmi.op.screen')}</th>
                        <th className="px-2 py-1">{t(lang, 'hmi.op.simMs')}</th>
                        <th className="px-2 py-1">{t(lang, 'hmi.op.wallAt')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {page.items.map((item) => (
                        <tr key={item.id} className="border-t border-line" data-testid={`hmi-op-row-${String(item.id)}`}>
                          <td className="px-2 py-1">{item.id}</td>
                          <td className="px-2 py-1">{item.actor}</td>
                          <td className="px-2 py-1">{item.role}</td>
                          <td className="px-2 py-1"><code className="font-mono text-xs">{item.kind}</code></td>
                          <td className="px-2 py-1">{item.tag}</td>
                          <td className="px-2 py-1">{String(item.value)}</td>
                          <td className="px-2 py-1">{item.screenId ?? '—'}</td>
                          <td className="px-2 py-1">{item.simMs}</td>
                          <td className="px-2 py-1">{item.wallAt}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
          <h2 className="mt-8 text-lg font-bold">{t(lang, 'hmi.op.deleteTitle')}</h2>
          {!canDelete && <p className="mt-1 text-sm text-muted">{t(lang, 'hmi.op.readonlyDelete')}</p>}
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'hmi.op.beforeId')}
              <input className={inputClassName} data-testid="hmi-op-before-id" value={beforeId}
                disabled={!canDelete} inputMode="numeric"
                onChange={(e) => { setBeforeId(e.target.value); }} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'hmi.op.reason')}
              <input className={inputClassName} data-testid="hmi-op-reason" value={reason}
                disabled={!canDelete} onChange={(e) => { setReason(e.target.value); }} />
            </label>
            <Button
              variant="danger"
              lang={lang}
              data-testid="hmi-op-delete"
              disabled={!canDelete || beforeId.trim() === '' || reason.trim() === ''}
              onClick={() => { if (Number.isInteger(Number(beforeId)) && Number(beforeId) > 0 && reason.trim() !== '') setConfirmDelete(true); }}
            >
              {t(lang, 'hmi.op.delete')}
            </Button>
          </div>
        </>
      )}
      <ConfirmDialog
        open={confirmDelete}
        lang={lang}
        danger
        title={t(lang, 'hmi.op.delete')}
        body={t(lang, 'hmi.op.deleteConfirm')}
        confirmLabel={t(lang, 'hmi.op.delete')}
        onCancel={() => {
          setConfirmDelete(false);
          setNotice(t(lang, 'ui.confirm.cancelled'));
        }}
        onConfirm={() => { void doDelete(); }}
      />
    </section>
  );
}
