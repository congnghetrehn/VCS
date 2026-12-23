// HMI workspace — @vcs/web (P6.4.3 HM-01): lưới màn hình + thumbnail +
// dùng-ở-đâu + mẫu màn hình + kiosk. Dữ liệu qua API workspace.
import { useCallback, useEffect, useState } from 'react';
import { HMI_SCREEN_TEMPLATES, instantiateScreenTemplate, type HmiScreen, type HmiScreenTemplateId } from '@vcs/hmi';
import { can } from '@vcs/schemas';
import { createHmiClient } from '../api/hmi.js';
import { fetchHmiWorkspace, type HmiWorkspaceWire } from '../api/hmi-workspace.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { Alert } from '../ui/Alert.js';
import { Button, buttonClassName } from '../ui/Button.js';
import { inputClassName } from '../ui/Field.js';
import { ScreenThumbnail } from './hmi-shared.js';

export default function HmiWorkspaceView(props: RouteViewProps) {
  const lang = props.lang;
  const projectId = props.projectId ?? '';
  const role = useShellStore((s) => s.role);
  const canEdit = role !== null && can(role, 'editDefinitions');
  const [data, setData] = useState<HmiWorkspaceWire | null>(null);
  const [screenDetails, setScreenDetails] = useState<Record<string, HmiScreen>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [templateId, setTemplateId] = useState<HmiScreenTemplateId>('blank');
  const [newId, setNewId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [startTag, setStartTag] = useState('');
  const [stopTag, setStopTag] = useState('');
  const [equipment, setEquipment] = useState('');

  const load = useCallback(async () => {
    try {
      const workspace = await fetchHmiWorkspace();
      setData(workspace);
      const client = createHmiClient();
      const details = await Promise.all(
        workspace.screens.map(async (entry) => {
          try {
            const got = await client.getScreen(entry.id);
            return [entry.id, got.screen] as const;
          } catch {
            return null;
          }
        }),
      );
      setScreenDetails(
        Object.fromEntries(details.filter((d) => d !== null)),
      );
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const create = async (): Promise<void> => {
    setError(null);
    setNotice(null);
    try {
      const screen = instantiateScreenTemplate(templateId, {
        id: newId.trim(),
        title: newTitle.trim() === '' ? newId.trim() : newTitle.trim(),
        ...(startTag.trim() !== '' ? { startTag: startTag.trim() } : {}),
        ...(stopTag.trim() !== '' ? { stopTag: stopTag.trim() } : {}),
        ...(equipment.trim() !== '' ? { equipment: equipment.trim() } : {}),
      });
      await createHmiClient().putScreen(screen);
      setNotice(`${t(lang, 'hmi.ws.created')}: ${screen.id}`);
      setNewId('');
      setNewTitle('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const shown = (data?.screens ?? []).filter(
    (s) =>
      search.trim() === '' ||
      s.id.toLowerCase().includes(search.trim().toLowerCase()) ||
      s.title.toLowerCase().includes(search.trim().toLowerCase()),
  );

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid="hmi-workspace-view">
      <h1 data-route-focus className="text-xl font-bold">{t(lang, 'hmi.ws.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t(lang, 'hmi.ws.subtitle')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {/* Điều hướng SPA (không link href reload toàn trang: mất
            clipboard phiên designer + nối lại WS — gate P6.4.3). */}
        <button type="button" className={buttonClassName()} onClick={() => { props.navigate(`/p/${projectId}/hmi/symbols`); }}>{t(lang, 'hmi.ws.symbols')}</button>
        <button type="button" className={buttonClassName()} onClick={() => { props.navigate(`/p/${projectId}/hmi/operator-log`); }}>{t(lang, 'hmi.ws.operatorLog')}</button>
        <button type="button" className={buttonClassName()} onClick={() => { props.navigate(`/p/${projectId}/hmi/alarms`); }}>{t(lang, 'hmi.ws.alarms')}</button>
        <button type="button" className={buttonClassName()} onClick={() => { props.navigate(`/p/${projectId}/hmi/trends`); }}>{t(lang, 'hmi.trend.title')}</button>
        <button type="button" className={buttonClassName()} onClick={() => { props.navigate(`/p/${projectId}/hmi/faceplates`); }}>{t(lang, 'hmi.ws.faceplates')}</button>
      </div>
      {error !== null && (
        <div className="mt-3"><Alert level="error" lang={lang}>{error}</Alert></div>
      )}
      {notice !== null && (
        <div className="mt-3"><Alert level="success" lang={lang}>{notice}</Alert></div>
      )}
      {(data?.errors ?? []).map((d, i) => (
        <div className="mt-3" key={`${d.code}-${String(i)}`}>
          <Alert level={d.severity === 'error' ? 'error' : 'warning'} lang={lang} code={d.code}>
            {d.message}
          </Alert>
        </div>
      ))}
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'hmi.ws.search')}
          <input
            className={inputClassName}
            data-testid="hmi-ws-search"
            value={search}
            onChange={(e) => { setSearch(e.target.value); }}
          />
        </label>
      </div>
      {data === null && error === null && <p className="mt-4">{t(lang, 'hmi.ws.loading')}</p>}
      {data !== null && shown.length === 0 && <p className="mt-4">{t(lang, 'hmi.ws.empty')}</p>}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((s) => (
          <article
            key={s.id}
            className="rounded border border-line p-3"
            data-testid={`hmi-screen-card-${s.id}`}
          >
            {(() => {
              const detail = screenDetails[s.id];
              return detail !== undefined ? (
                <ScreenThumbnail screen={detail} label={s.title} />
              ) : null;
            })()}
            <h2 className="mt-2 font-semibold">
              {s.title} <code className="font-mono text-xs">{s.id}</code>
              {s.isStartScreen && (
                <span className="ml-2 rounded border border-line px-1 text-xs" data-testid={`hmi-start-badge-${s.id}`}>
                  {t(lang, 'hmi.ws.start')}
                </span>
              )}
              {(data?.unreachableScreens.includes(s.id) ?? false) && (
                <span className="ml-2 rounded border border-line px-1 text-xs">
                  {t(lang, 'hmi.ws.unreachable')}
                </span>
              )}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {s.widgetCount} {t(lang, 'hmi.ws.widgets')}
              {s.symbolsUsed.length > 0 && (
                <> · {t(lang, 'hmi.ws.symbolsUsed')}: {s.symbolsUsed.join(', ')}</>
              )}
              {s.navigatedFrom.length > 0 && (
                <> · {t(lang, 'hmi.ws.navigatedFrom')}: {s.navigatedFrom.join(', ')}</>
              )}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className={buttonClassName('primary')} data-testid={`hmi-open-runtime-${s.id}`} onClick={() => { props.navigate(`/p/${projectId}/hmi/runtime/${s.id}`); }}>
                {t(lang, 'hmi.ws.openRuntime')}
              </button>
              <button type="button" className={buttonClassName()} data-testid={`hmi-open-designer-${s.id}`} onClick={() => { props.navigate(`/p/${projectId}/hmi/designer/${s.id}`); }}>
                {t(lang, 'hmi.ws.openDesigner')}
              </button>
              <button type="button" className={buttonClassName('ghost')} onClick={() => { props.navigate(`/p/${projectId}/hmi/runtime/${s.id}?kiosk=1`); }}>
                {t(lang, 'hmi.ws.kiosk')}
              </button>
            </div>
          </article>
        ))}
      </div>

      <h2 className="mt-8 text-lg font-bold">{t(lang, 'hmi.ws.createTitle')}</h2>
      {!canEdit && <p className="mt-1 text-sm text-muted">{t(lang, 'hmi.ws.readonly')}</p>}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'hmi.ws.template')}
          <select
            className={inputClassName}
            data-testid="hmi-ws-template"
            value={templateId}
            disabled={!canEdit}
            onChange={(e) => { setTemplateId(e.target.value as HmiScreenTemplateId); }}
          >
            {HMI_SCREEN_TEMPLATES.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>{t(lang, tpl.titleKey)}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'hmi.ws.screenId')}
          <input
            className={inputClassName}
            data-testid="hmi-ws-new-id"
            value={newId}
            disabled={!canEdit}
            onChange={(e) => { setNewId(e.target.value); }}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t(lang, 'hmi.ws.screenTitle')}
          <input
            className={inputClassName}
            data-testid="hmi-ws-new-title"
            value={newTitle}
            disabled={!canEdit}
            onChange={(e) => { setNewTitle(e.target.value); }}
          />
        </label>
        {templateId === 'motor' && (
          <>
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'hmi.ws.startTag')}
              <input className={inputClassName} value={startTag} disabled={!canEdit}
                onChange={(e) => { setStartTag(e.target.value); }} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'hmi.ws.stopTag')}
              <input className={inputClassName} value={stopTag} disabled={!canEdit}
                onChange={(e) => { setStopTag(e.target.value); }} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t(lang, 'hmi.ws.equipment')}
              <input className={inputClassName} value={equipment} disabled={!canEdit}
                onChange={(e) => { setEquipment(e.target.value); }} />
            </label>
          </>
        )}
        <Button
          variant="primary"
          lang={lang}
          data-testid="hmi-ws-create"
          disabled={!canEdit || newId.trim() === ''}
          onClick={() => { void create(); }}
        >
          {t(lang, 'hmi.ws.create')}
        </Button>
      </div>
      <p className="mt-2 text-sm text-muted">
        {t(lang, HMI_SCREEN_TEMPLATES.find((tpl) => tpl.id === templateId)?.descriptionKey ?? 'hmi.template.blank.desc')}
      </p>
    </section>
  );
}
