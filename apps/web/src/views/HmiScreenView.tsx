// Runtime/designer HMI trong shell — @vcs/web (P6.4.3): tái dùng
// HmiRuntime/HmiDesigner M4, giá trị tag từ topic tags (run-store),
// ghi tag qua shellCommand kèm screenId cho operator log. Kiosk
// ?kiosk=1 chỉ ẩn khung phụ của trang (chưa khóa shell).
import { useEffect, useMemo, useState } from 'react';
import {
  hmiTagTypeOf,
  type HmiEquipmentMap,
  type HmiScreen,
  type HmiSymbol,
  type HmiTagInfo,
} from '@vcs/hmi';
import type { TagValue } from '@vcs/schemas';
import { createHmiClient } from '../api/hmi.js';
import { createImportClient } from '../api/import.js';
import { fetchHmiWorkspace, type HmiWorkspaceWire } from '../api/hmi-workspace.js';
import { HmiDesigner } from '../components/HmiDesigner.js';
import { FaceplatePopup } from '../components/FaceplatePopup.js';
import { HmiRuntime, type HmiWriteClient } from '../components/HmiRuntime.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { subscribeRunTags, useRunStore } from '../run/run-store.js';
import { shellCommand } from '../shell/shell-connection.js';
import { useShellStore } from '../shell/shell-store.js';
import { Alert } from '../ui/Alert.js';
import { buttonClassName } from '../ui/Button.js';

function shellWriteClient(): HmiWriteClient {
  return {
    writeTag(name, value, opts) {
      void shellCommand('tag.write', {
        name,
        value,
        ...(opts?.momentary !== undefined ? { momentary: opts.momentary } : {}),
        ...(opts?.pulseMs !== undefined ? { pulseMs: opts.pulseMs } : {}),
        ...(opts?.screenId !== undefined ? { screenId: opts.screenId } : {}),
      }).catch(() => {
        // Lỗi lệnh hiện ở banner shell (command error), không nuốt im lặng.
      });
      return true;
    },
    subscribeTags(names) {
      void shellCommand('tags.subscribe', { names }).catch(() => undefined);
      return true;
    },
  };
}

function HmiScreenView(props: RouteViewProps & { mode: 'runtime' | 'designer' }) {
  const lang = props.lang;
  const projectId = props.projectId ?? '';
  const screenId = props.params['id'] ?? '';
  const kiosk =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('kiosk') === '1';
  const connection = useShellStore((s) => s.connection);
  const defs = useRunStore((s) => s.defs);
  const values = useRunStore((s) => s.values);
  const [data, setData] = useState<HmiWorkspaceWire | null>(null);
  const [equipment, setEquipment] = useState<HmiEquipmentMap>({});
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState<{ screen: HmiScreen; etag: string } | null>(null);
  const [loaded, setLoaded] = useState<{ screen: HmiScreen; etag: string } | null>(null);
  const [faceplateId, setFaceplateId] = useState<string | null>(null);

  useEffect(() => subscribeRunTags(), []);
  useEffect(() => {
    const state = { alive: true };
    void (async () => {
      try {
        const [workspace, plant, got] = await Promise.all([
          fetchHmiWorkspace(),
          createImportClient().getPlant(),
          createHmiClient().getScreen(screenId).catch(() => null),
        ]);
        if (got !== null) setLoaded(got);
        if (!state.alive) return;
        setData(workspace);
        setEquipment(
          Object.fromEntries(plant.equipment.map((e) => [e.id, e.signals])),
        );
      } catch (err) {
        if (state.alive) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      state.alive = false;
    };
  }, [screenId]);

  const entry = data?.screens.find((s) => s.id === screenId);
  const symbols = useMemo(() => {
    const out: Record<string, HmiSymbol> = {};
    for (const s of data?.symbols ?? []) out[s.id] = s;
    return out;
  }, [data]);
  const tags = useMemo(() => {
    const out: Record<string, HmiTagInfo> = {};
    for (const def of defs) {
      out[def.name] = {
        type: hmiTagTypeOf(def.type),
        area: def.area,
        writable: def.writable,
      };
    }
    return out;
  }, [defs]);
  const valuesMap = useMemo(() => {
    const out = new Map<number, TagValue>();
    values.forEach((value, i) => {
      out.set(i, value);
    });
    return out;
  }, [values]);
  const client = useMemo(() => shellWriteClient(), []);
  const getClient = useMemo(() => () => client, [client]);

  const screen = published?.screen ?? loaded?.screen;
  const etag = published?.etag ?? loaded?.etag ?? '';

  return (
    <section className="mx-auto max-w-7xl px-4 py-6" data-testid={`hmi-${props.mode}-view`}>
      {!kiosk && (
        <>
          <h1 data-route-focus className="text-xl font-bold">
            {screen?.title ?? screenId}
          </h1>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={buttonClassName()} data-testid="hmi-back-workspace" onClick={() => { props.navigate(`/p/${projectId}/hmi/screens`); }}>
              {t(lang, 'hmi.runtime.back')}
            </button>
            <button type="button" className={buttonClassName()} onClick={() => { props.navigate(`/p/${projectId}/hmi/operator-log`); }}>
              {t(lang, 'hmi.ws.operatorLog')}
            </button>
            <button type="button" className={buttonClassName()} onClick={() => { props.navigate(`/p/${projectId}/hmi/alarms`); }}>
              {t(lang, 'hmi.ws.alarms')}
            </button>
          </div>
        </>
      )}
      {kiosk && (
        <p className="mb-3 text-sm text-muted" data-testid="hmi-kiosk-note">
          {t(lang, 'hmi.runtime.kioskNote')}
        </p>
      )}
      {error !== null && (
        <div className="mt-3">
          <Alert level="error" lang={lang}>{error}</Alert>
        </div>
      )}
      {data !== null && entry === undefined && (
        <div className="mt-3">
          <Alert level="error" lang={lang} code="HMI-E003">
            {screenId}
          </Alert>
        </div>
      )}
      {data === null && error === null && <p className="mt-4">{t(lang, 'hmi.loading')}</p>}
      {screen !== undefined && props.mode === 'runtime' && (
        <div className="mt-4" data-testid="hmi-runtime-host">
          <HmiRuntime
            screen={screen}
            symbols={symbols}
            tags={tags}
            equipment={equipment}
            defs={defs}
            values={valuesMap}
            connected={connection === 'connected'}
            getClient={getClient}
            lang={lang}
            onNavigate={(target) => {
              props.navigate(
                `/p/${projectId}/hmi/runtime/${target}${kiosk ? '?kiosk=1' : ''}`,
              );
            }}
            standard={data?.config?.standard}
            onOpenFaceplate={(equipmentId) => { setFaceplateId(equipmentId); }}
          />
        </div>
      )}
      {faceplateId !== null && (
        <FaceplatePopup
          equipmentId={faceplateId}
          lang={lang}
          projectId={projectId}
          navigate={props.navigate}
          onClose={() => { setFaceplateId(null); }}
        />
      )}
      {screen !== undefined && props.mode === 'designer' && (
        <div className="mt-4" data-testid="hmi-designer-host">
          <HmiDesigner
            screen={screen}
            etag={etag}
            symbols={symbols}
            tags={tags}
            equipment={equipment}
            defs={defs}
            values={valuesMap}
            connected={connection === 'connected'}
            getClient={getClient}
            lang={lang}
            onPublished={(next, nextEtag) => {
              setPublished({ screen: next, etag: nextEtag });
            }}
            onExit={() => {
              props.navigate(`/p/${projectId}/hmi/screens`);
            }}
          />
        </div>
      )}
    </section>
  );
}

export function HmiRuntimeView(props: RouteViewProps) {
  return <HmiScreenView {...props} mode="runtime" />;
}

export function HmiDesignerView(props: RouteViewProps) {
  return <HmiScreenView {...props} mode="designer" />;
}
