// HmiView (M4 §11.6–§11.8, P4.8): màn hình HMI — danh sách màn hình, runtime
// (xem/chạy, client-only) và designer (sửa bản nháp, Publish tường minh).
// Dữ liệu tag lấy từ store (WS snapshot hiện hữu); equipment từ GET /api/v1/plant.
import { useEffect, useMemo, useState } from 'react';
import { hmiTagTypeOf, type HmiConfig, type HmiEquipmentMap, type HmiScreen, type HmiSymbol, type HmiTagInfo } from '@vcs/hmi';
import { useSimSnapshot, useSimStore } from '../store.js';
import type { WsClient } from '../ws-client.js';
import { createHmiClient, type HmiScreenEntryWire } from '../api/hmi.js';
import { createImportClient } from '../api/import.js';
import { HmiRuntime } from './HmiRuntime.js';
import { HmiDesigner } from './HmiDesigner.js';
import { t, type Lang } from '../i18n/index.js';
import { Button } from '../ui/Button.js';
import {
  inputClassName,
  labelClassName,
  pageTitleClassName,
  selectClassName,
  toolbarClassName,
} from '../ui/Field.js';

export interface HmiViewProps {
  getClient: () => WsClient | null;
  lang: Lang;
}

export function HmiView({ getClient, lang }: HmiViewProps) {
  const snap = useSimSnapshot();
  const api = useMemo(() => createHmiClient(), []);
  const importApi = useMemo(() => createImportClient(), []);
  const [list, setList] = useState<ReadonlyArray<HmiScreenEntryWire> | null>(null);
  const [config, setConfig] = useState<HmiConfig | null>(null);
  const [symbols, setSymbols] = useState<Readonly<Record<string, HmiSymbol>> | null>(null);
  const [equipment, setEquipment] = useState<HmiEquipmentMap>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [screen, setScreen] = useState<{ screen: HmiScreen; etag: string } | null>(null);
  const [mode, setMode] = useState<'run' | 'design'>('run');
  const [error, setError] = useState<string | null>(null);
  const [newId, setNewId] = useState('');
  const [deleteArmed, setDeleteArmed] = useState(false);

  const tags = useMemo(() => {
    const out: Record<string, HmiTagInfo> = {};
    for (const def of snap.defs) {
      out[def.name] = { type: hmiTagTypeOf(def.type), area: def.area, writable: def.writable };
    }
    return out;
  }, [snap.defs]);

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      try {
        const [listRes, configRes, symbolsRes, plant] = await Promise.all([
          api.listScreens(),
          api.getConfig(),
          api.listSymbols(),
          importApi.getPlant(),
        ]);
        if (cancelled) return;
        setList(listRes.screens);
        setConfig(configRes.config);
        // hmi.yaml theme (OQ-418 điểm 3): light/dark áp ngay; auto giữ
        // lựa chọn hiện tại của người dùng.
        if (configRes.config !== null && configRes.config.theme !== 'auto') {
          useSimStore.getState().setTheme(configRes.config.theme);
        }
        setSymbols(Object.fromEntries(symbolsRes.symbols.map((s) => [s.id, s])));
        setEquipment(Object.fromEntries(plant.equipment.map((e) => [e.id, e.signals])));
        setError(null);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [api, importApi]);

  useEffect(() => {
    if (selectedId === null && list !== null && list.length > 0) {
      // startScreen từ hmi.yaml thắng màn hình đầu danh sách (nếu có).
      const start = config?.startScreen;
      setSelectedId(
        start !== undefined && list.some((s) => s.id === start) ? start : (list[0]?.id ?? null),
      );
    }
  }, [list, selectedId, config]);

  useEffect(() => {
    if (selectedId === null) {
      setScreen(null);
      return;
    }
    let cancelled = false;
    async function load(id: string): Promise<void> {
      try {
        const res = await api.getScreen(id);
        if (!cancelled) {
          setScreen(res);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setScreen(null);
          setError(err instanceof Error ? err.message : String(err));
        }
      }
    }
    void load(selectedId);
    return () => {
      cancelled = true;
    };
  }, [api, selectedId]);

  const createScreen = async (): Promise<void> => {
    const id = newId.trim();
    if (id === '') return;
    try {
      const blank: HmiScreen = { schemaVersion: 1, id, title: id, size: { w: 1280, h: 720 }, widgets: [] };
      const res = await api.putScreen(blank);
      setList((prev) => [...(prev ?? []), { id, title: id, etag: res.etag }]);
      setSelectedId(id);
      setScreen({ screen: blank, etag: res.etag });
      setMode('design');
      setNewId('');
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const deleteScreen = async (): Promise<void> => {
    if (selectedId === null) return;
    try {
      await api.deleteScreen(selectedId);
      setList((prev) => (prev ?? []).filter((s) => s.id !== selectedId));
      setSelectedId(null);
      setScreen(null);
      setDeleteArmed(false);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div data-testid="hmi-view" className="flex flex-col gap-3 p-4">
      <h2 className={pageTitleClassName}>{t(lang, 'hmi.title')}</h2>
      {error !== null ? <div data-testid="hmi-error" role="alert" className="rounded-lg border border-notice-error-border bg-notice-error-bg p-3 font-semibold text-notice-error-fg">{error}</div> : null}
      {list === null ? (
        <p>{t(lang, 'hmi.loading')}</p>
      ) : list.length === 0 ? (
        <p data-testid="hmi-empty" className="text-muted">{t(lang, 'hmi.empty')}</p>
      ) : (
        <div className={`${toolbarClassName} rounded-xl border border-line bg-surface p-3 shadow-sm`}>
          <label className={labelClassName} htmlFor="hmi-screen-select">
            {t(lang, 'hmi.title')}
          </label>
          <select className={selectClassName}
            id="hmi-screen-select"
            data-testid="hmi-screen-select"
            value={selectedId ?? ''}
            onChange={(e) => {
              setSelectedId(e.target.value);
              setMode('run');
            }}
          >
            {list.map((s) => (
              <option key={s.id} value={s.id}>{`${s.title} (${s.id})`}</option>
            ))}
          </select>
          <Button variant={mode === 'run' ? 'secondary' : 'ghost'} aria-pressed={mode === 'run'} data-testid="hmi-mode-run" onClick={() => { setMode('run'); }}>
            {t(lang, 'hmi.run')}
          </Button>
          <Button variant={mode === 'design' ? 'secondary' : 'ghost'} aria-pressed={mode === 'design'} data-testid="hmi-mode-design" onClick={() => { setMode('design'); }}>
            {t(lang, 'hmi.design')}
          </Button>
          <span className="ml-auto"><Button variant="danger-outline"
            data-testid="hmi-delete-screen"
            onClick={() => {
              if (deleteArmed) void deleteScreen();
              else setDeleteArmed(true);
            }}
          >
            {deleteArmed ? t(lang, 'hmi.delete.sure') : t(lang, 'hmi.delete')}
          </Button></span>
        </div>
      )}
      <div className={`${toolbarClassName} rounded-xl border border-line bg-surface p-3 shadow-sm`}>
        <label className={labelClassName} htmlFor="hmi-new-id">
          {t(lang, 'hmi.create')}
        </label>
        <input className={inputClassName}
          id="hmi-new-id"
          data-testid="hmi-new-id"
          value={newId}
          placeholder={t(lang, 'hmi.create.placeholder')}
          onChange={(e) => { setNewId(e.target.value); }}
        />
        <Button variant="primary" data-testid="hmi-create-screen" disabled={newId.trim() === ''} onClick={() => void createScreen()}>
          {t(lang, 'hmi.create')}
        </Button>
      </div>
      {screen !== null && symbols !== null ? (
        mode === 'run' ? (
          <HmiRuntime
            screen={screen.screen}
            symbols={symbols}
            tags={tags}
            equipment={equipment}
            defs={snap.defs}
            values={snap.values}
            connected={snap.connection === 'connected'}
            getClient={getClient}
            lang={lang}
            standard={config?.standard}
            onNavigate={(id) => {
              if (list?.some((s) => s.id === id) === true) setSelectedId(id);
            }}
          />
        ) : (
          <HmiDesigner
            key={`${screen.screen.id}:${screen.etag}`}
            screen={screen.screen}
            etag={screen.etag}
            symbols={symbols}
            tags={tags}
            equipment={equipment}
            defs={snap.defs}
            values={snap.values}
            connected={snap.connection === 'connected'}
            getClient={getClient}
            lang={lang}
            onPublished={(next, nextEtag) => {
              setScreen({ screen: next, etag: nextEtag });
              setList((prev) => (prev ?? []).map((s) => (s.id === next.id ? { ...s, title: next.title, etag: nextEtag } : s)));
            }}
            onExit={() => { setMode('run'); }}
          />
        )
      ) : null}
    </div>
  );
}
