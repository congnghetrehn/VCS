// Panel alarm trong màn Events — @vcs/web (P6.4.1 Q1=A, P6.4.2 nối
// sang AlarmList đầy đủ /p/:p/hmi/alarms). Panel đọc/ack/shelve qua
// API, trainee chỉ xem (server ép ackAlarm), trạng thái kèm chữ +
// biểu tượng, không chỉ màu.
import { useCallback, useEffect, useState } from 'react';
import { can } from '@vcs/schemas';
import { ackAlarm, fetchAlarms, shelveAlarm, unshelveAlarm, type AlarmSnapshot } from '../api/alarms.js';
import { t, type Lang } from '../i18n/index.js';
import { useShellStore } from '../shell/shell-store.js';
import { Alert } from '../ui/Alert.js';
import { Button } from '../ui/Button.js';

const STATE_ICON: Record<string, string> = {
  normal: '○',
  'active-unack': '▲',
  'active-ack': '△',
  'cleared-unack': '◆',
};

export function AlarmPanel({ lang, projectId, navigate }: {
  lang: Lang;
  projectId?: string | null;
  navigate?: (url: string) => void;
}) {
  const role = useShellStore((s) => s.role);
  const [snap, setSnap] = useState<AlarmSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canAck = role !== null && can(role, 'ackAlarm');

  const reload = useCallback(async () => {
    try {
      setSnap(await fetchAlarms());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
    const timer = setInterval(() => { void reload(); }, 2000);
    return () => { clearInterval(timer); };
  }, [reload]);

  const act = useCallback(
    async (fn: () => Promise<{ snapshot: AlarmSnapshot }>) => {
      try {
        const r = await fn();
        setSnap(r.snapshot);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [],
  );

  return (
    <section className="mt-6 rounded border border-line p-4" data-testid="alarm-panel">
      <h2 className="text-base font-bold">{t(lang, 'alarm.panel.title')}</h2>
      <p className="mt-1 text-sm text-muted">{t(lang, 'alarm.panel.subtitle')}</p>
      {projectId !== null && projectId !== undefined && navigate !== undefined && (
        <Button
          data-testid="alarm-panel-open-list"
          onClick={() => { navigate(`/p/${projectId}/hmi/alarms`); }}
        >
          {t(lang, 'alarm.panel.openList')}
        </Button>
      )}
      {error !== null && (
        <Alert level="error" lang={lang} testId="alarm-error">
          {error}
        </Alert>
      )}
      {snap === null && error === null && <p className="mt-2">{t(lang, 'alarm.panel.loading')}</p>}
      {snap !== null && (
        <>
          <p className="mt-2 text-sm" data-testid="alarm-counts">
            {t(lang, 'alarm.panel.counts')}: active-unack {snap.counts.activeUnack} · active-ack{' '}
            {snap.counts.activeAck} · cleared-unack {snap.counts.clearedUnack} · shelved{' '}
            {snap.counts.shelved} · suppressed {snap.counts.suppressed} · sim {snap.simMs}ms
          </p>
          {snap.diagnostics.map((d) => (
            <Alert key={`${d.code}-${d.message}`} level="error" lang={lang}>
              {d.code}: {d.message}
            </Alert>
          ))}
          {snap.alarms.length === 0 && <p className="mt-2">{t(lang, 'alarm.panel.empty')}</p>}
          {snap.alarms.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm" data-testid="alarm-table">
                <thead>
                  <tr>
                    <th className="px-2 py-1">{t(lang, 'alarm.panel.col.state')}</th>
                    <th className="px-2 py-1">{t(lang, 'alarm.panel.col.alarm')}</th>
                    <th className="px-2 py-1">{t(lang, 'alarm.panel.col.value')}</th>
                    <th className="px-2 py-1">{t(lang, 'alarm.panel.col.action')}</th>
                  </tr>
                </thead>
                <tbody>
                  {snap.alarms.map((a) => (
                    <tr key={a.id} className="border-t border-line" data-testid={`alarm-row-${a.id}`}>
                      <td className="px-2 py-1">
                        <span aria-hidden="true">{STATE_ICON[a.state] ?? '?'}</span> {a.state}
                        {a.suppressed && <> · suppressed</>}
                        {a.shelvedUntilMs !== null && <> · shelved→{a.shelvedUntilMs}ms</>}
                      </td>
                      <td className="px-2 py-1">
                        <strong>{a.id}</strong> [{a.class}/P{a.priority}] {a.message[lang]}
                        {a.equipment !== undefined && <> · {a.equipment}</>}
                      </td>
                      <td className="px-2 py-1">
                        {a.lastValue === null ? '—' : String(a.lastValue)}
                        {a.unit !== undefined ? ` ${a.unit}` : ''}
                        {a.limit !== undefined ? ` / limit ${String(a.limit)}` : ''}
                      </td>
                      <td className="px-2 py-1">
                        <div className="flex flex-wrap gap-1">
                          {(a.state === 'active-unack' || a.state === 'cleared-unack') && (
                            <Button
                              data-testid={`alarm-ack-${a.id}`}
                              disabled={!canAck}
                              onClick={() => { void act(() => ackAlarm(a.id)); }}
                            >
                              {t(lang, 'alarm.panel.ack')}
                            </Button>
                          )}
                          {a.shelvable && a.shelvedUntilMs === null && (
                            <Button
                              data-testid={`alarm-shelve-${a.id}`}
                              disabled={!canAck}
                              onClick={() => { void act(() => shelveAlarm(a.id, 15 * 60 * 1000)); }}
                            >
                              {t(lang, 'alarm.panel.shelve')}
                            </Button>
                          )}
                          {a.shelvedUntilMs !== null && (
                            <Button
                              data-testid={`alarm-unshelve-${a.id}`}
                              disabled={!canAck}
                              onClick={() => { void act(() => unshelveAlarm(a.id)); }}
                            >
                              {t(lang, 'alarm.panel.unshelve')}
                            </Button>
                          )}
                        </div>
                        {!canAck && (
                          <span className="text-muted">{t(lang, 'alarm.panel.readonly')}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
