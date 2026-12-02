// Designer HMI ở client (M4 §12, P4.8).
// Sửa/undo, autosave BẢN NHÁP (localStorage, debounce 1,5 s), Publish tường
// minh (PUT với ifMatch; 412 → dialog xung đột: tải lại / ghi đè).
// Màn hình publish và bản nháp tách riêng: designer chỉ sửa bản nháp; runtime
// (xem/chạy) luôn dùng màn hình publish. Canvas là HmiRuntime inert
// (client=null, không ghi) + lớp phủ chọn widget (hit-test theo tọa độ).
// Test mode render HmiRuntime thật với bản nháp (ghi thật qua WS).
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  applyEdit,
  canRedo,
  canUndo,
  computeProblems,
  createDesigner,
  newWidgetId,
  redo,
  selectWidgets,
  snapValue,
  undo,
  type HmiScreen,
  type HmiSymbol,
  type HmiWidget,
  type HmiEquipmentMap,
  type HmiTagInfo,
} from '@vcs/hmi';
import type { TagValue } from '@vcs/schemas';
import { HmiRuntime } from './HmiRuntime.js';
import { createHmiClient, HmiApiError } from '../api/hmi.js';
import {
  absoluteWidgets,
  clearDraft,
  exportHmiScreen,
  hitTestWidget,
  loadDraft,
  parseHmiImport,
  saveDraft,
} from '../api/hmi-designer.js';
import type { WsClient } from '../ws-client.js';
import { t, type Lang } from '../i18n/index.js';

export interface HmiDesignerProps {
  screen: HmiScreen;
  etag: string;
  symbols: Readonly<Record<string, HmiSymbol>>;
  tags: Readonly<Record<string, HmiTagInfo>>;
  equipment: HmiEquipmentMap;
  defs: readonly { name: string }[];
  values: ReadonlyMap<number, TagValue>;
  connected: boolean;
  getClient: () => WsClient | null;
  lang: Lang;
  onPublished: (screen: HmiScreen, etag: string) => void;
  onExit: () => void;
}

const AUTOSAVE_MS = 1500;

function widgetDefaults(type: string, id: string, x: number, y: number): HmiWidget | null {
  switch (type) {
    case 'rect':
      return { id, type: 'rect', x, y, w: 100, h: 50, fill: 'token:bg', stroke: 'token:border', strokeWidth: 1 };
    case 'text':
      return { id, type: 'text', x, y, w: 120, h: 24, text: 'Nhãn', fontSize: 14, align: 'left', fontWeight: 'normal', fill: 'token:fg' };
    case 'lamp':
      return { id, type: 'lamp', x, y, w: 40, h: 40, on: 'true', onColor: 'token:run', offColor: 'token:stop', shape: 'circle' };
    case 'button':
      return { id, type: 'button', x, y, w: 100, h: 40, mode: 'momentary', label: 'Nút' };
    case 'numeric':
      return { id, type: 'numeric', x, y, w: 100, h: 30, value: '0', decimals: 0, mode: 'display', fontSize: 14, align: 'left' };
    case 'bar':
      return { id, type: 'bar', x, y, w: 24, h: 100, value: '0', min: 0, max: 100, orientation: 'vertical', showValue: false };
    default:
      return null;
  }
}

export function HmiDesigner(props: HmiDesignerProps) {
  const { screen, etag, symbols, tags, equipment, lang } = props;
  const api = useMemo(() => createHmiClient(), []);
  const [designer, setDesigner] = useState(() => {
    // Khôi phục bản nháp khi etag gốc chưa đổi (Publish chưa xảy ra).
    const draft = loadDraft(window.localStorage, screen.id);
    if (draft !== null && draft.etag === etag) return createDesigner(draft.screen);
    return createDesigner(screen);
  });
  const [testMode, setTestMode] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [snap, setSnap] = useState(true);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const draftScreen = designer.screen;
  const selectedId = designer.selection[0];
  const selected = useMemo(
    () => absoluteWidgets(draftScreen).find((w) => w.id === selectedId),
    [draftScreen, selectedId],
  );
  const selectedWidget = useMemo(() => {
    const find = (widgets: readonly HmiWidget[]): HmiWidget | undefined => {
      for (const w of widgets) {
        if (w.id === selectedId) return w;
        if (w.type === 'group') {
          const hit = find(w.children);
          if (hit !== undefined) return hit;
        }
      }
      return undefined;
    };
    return selectedId === undefined ? undefined : find(draftScreen.widgets);
  }, [draftScreen, selectedId]);

  const problems = useMemo(
    () => computeProblems(draftScreen, { tags, equipment, symbols }),
    [draftScreen, tags, equipment, symbols],
  );

  // Autosave bản nháp (debounce 1,5 s).
  useEffect(() => {
    const timer = setTimeout(() => {
      const ok = saveDraft(window.localStorage, draftScreen.id, {
        etag,
        screen: draftScreen,
        savedAtWallMs: Date.now(),
      });
      if (ok) setDraftSavedAt(Date.now());
    }, AUTOSAVE_MS);
    return () => { clearTimeout(timer); };
  }, [draftScreen, etag]);

  const apply = (edit: Parameters<typeof applyEdit>[1]): void => {
    setDesigner((d) => applyEdit(d, edit));
  };

  const addWidget = (kind: string): void => {
    const base = kind.startsWith('symbol:') ? kind.slice('symbol:'.length) : kind;
    const id = newWidgetId(draftScreen, base);
    if (kind.startsWith('symbol:')) {
      const symbol = symbols[base];
      if (symbol === undefined) return;
      apply({
        kind: 'add',
        widget: { id, type: 'symbol', x: 10, y: 10, w: symbol.size.w, h: symbol.size.h, symbol: base, inputs: {} },
      });
      return;
    }
    const widget = widgetDefaults(kind, id, 10, 10);
    if (widget !== null) apply({ kind: 'add', widget });
  };

  const publish = async (force: boolean): Promise<void> => {
    setBusy('publish');
    setError(null);
    try {
      const res = await api.putScreen(draftScreen, force ? undefined : etag);
      clearDraft(window.localStorage, draftScreen.id);
      setConflict(null);
      props.onPublished(draftScreen, res.etag);
    } catch (err) {
      if (err instanceof HmiApiError && err.status === 412) {
        setConflict(err.message);
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setBusy(null);
    }
  };

  const reloadPublished = async (): Promise<void> => {
    setBusy('reload');
    try {
      const res = await api.getScreen(draftScreen.id);
      clearDraft(window.localStorage, draftScreen.id);
      setConflict(null);
      setDesigner(createDesigner(res.screen));
      props.onPublished(res.screen, res.etag);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const onImportFile = (file: File): void => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseHmiImport(text, draftScreen.id);
      if (!parsed.ok) {
        setError(`${parsed.code}: ${parsed.message}`);
        return;
      }
      setError(null);
      apply({ kind: 'replace', screen: parsed.screen });
    };
    reader.onerror = () => { setError('HMI-EXPORT-003: không đọc được file import'); };
    reader.readAsText(file);
  };

  const onExport = (): void => {
    try {
      const { filename, text } = exportHmiScreen(draftScreen);
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(`HMI-EXPORT-003: export lỗi (${err instanceof Error ? err.message : String(err)})`);
    }
  };

  const onCanvasClick = (e: React.MouseEvent): void => {
    const el = canvasRef.current;
    if (el === null) return;
    const rect = el.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * draftScreen.size.w;
    const y = ((e.clientY - rect.top) / rect.height) * draftScreen.size.h;
    const hit = hitTestWidget(draftScreen, x, y);
    setDesigner((d) => selectWidgets(d, hit === null ? [] : [hit]));
  };

  const setProp = (patch: Record<string, unknown>): void => {
    if (selectedId === undefined) return;
    apply({ kind: 'setProp', id: selectedId, patch });
  };

  const numField = (
    label: string,
    value: number | undefined,
    onChange: (n: number) => void,
    testId: string,
    snapIt = false,
  ): React.ReactNode => (
    <label>
      {label}
      <input
        type="number"
        data-testid={testId}
        value={value ?? ''}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(snapIt && snap ? snapValue(n, 10, true) : n);
        }}
      />
    </label>
  );

  return (
    <div data-testid="hmi-designer">
      <div>
        <button type="button" data-testid="hmi-designer-exit" onClick={props.onExit}>
          {t(lang, 'hmi.designer.back')}
        </button>
        <strong data-testid="hmi-designer-title">{draftScreen.title}</strong>
        <span data-testid="hmi-draft-status">
          {draftSavedAt === null
            ? t(lang, 'hmi.designer.draft.unsaved')
            : `${t(lang, 'hmi.designer.draft.saved')} ${new Date(draftSavedAt).toLocaleTimeString()}`}
        </span>
        <button type="button" data-testid="hmi-undo" disabled={!canUndo(designer)} onClick={() => { setDesigner((d) => undo(d)); }}>
          {t(lang, 'hmi.designer.undo')}
        </button>
        <button type="button" data-testid="hmi-redo" disabled={!canRedo(designer)} onClick={() => { setDesigner((d) => redo(d)); }}>
          {t(lang, 'hmi.designer.redo')}
        </button>
        <button type="button" data-testid="hmi-test-mode" onClick={() => { setTestMode((v) => !v); }}>
          {testMode ? t(lang, 'hmi.designer.test.off') : t(lang, 'hmi.designer.test.on')}
        </button>
        <button type="button" data-testid="hmi-import" onClick={() => fileRef.current?.click()}>
          {t(lang, 'hmi.designer.import')}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file !== undefined) onImportFile(file);
            e.target.value = '';
          }}
        />
        <button type="button" data-testid="hmi-export" onClick={onExport}>
          {t(lang, 'hmi.designer.export')}
        </button>
        <button type="button" data-testid="hmi-publish" disabled={busy !== null} onClick={() => void publish(false)}>
          {t(lang, 'hmi.designer.publish')}
        </button>
        <label>
          <input type="checkbox" data-testid="hmi-snap" checked={snap} onChange={(e) => { setSnap(e.target.checked); }} />
          {t(lang, 'hmi.designer.snap')}
        </label>
      </div>

      {error !== null ? <div data-testid="hmi-designer-error">{error}</div> : null}
      {conflict !== null ? (
        <div data-testid="hmi-publish-conflict">
          <p>{conflict}</p>
          <button type="button" data-testid="hmi-conflict-reload" disabled={busy !== null} onClick={() => void reloadPublished()}>
            {t(lang, 'hmi.designer.conflict.reload')}
          </button>
          <button type="button" data-testid="hmi-conflict-overwrite" disabled={busy !== null} onClick={() => void publish(true)}>
            {t(lang, 'hmi.designer.conflict.overwrite')}
          </button>
        </div>
      ) : null}

      <div style={{ display: 'flex', gap: 12 }}>
        <div style={{ flexShrink: 0, width: 200 }}>
          <h3>{t(lang, 'hmi.designer.palette')}</h3>
          {['rect', 'text', 'lamp', 'button', 'numeric', 'bar'].map((kind) => (
            <button key={kind} type="button" data-testid={`hmi-palette-${kind}`} onClick={() => { addWidget(kind); }}>
              {t(lang, `hmi.palette.${kind}`)}
            </button>
          ))}
          {Object.values(symbols).map((symbol) => (
            <button key={symbol.id} type="button" data-testid={`hmi-palette-symbol-${symbol.id}`} onClick={() => { addWidget(`symbol:${symbol.id}`); }}>
              {symbol.title}
            </button>
          ))}
          {selectedId !== undefined ? (
            <div>
              <button type="button" data-testid="hmi-duplicate" onClick={() => { apply({ kind: 'duplicate', ids: [selectedId] }); }}>
                {t(lang, 'hmi.designer.duplicate')}
              </button>
              <button type="button" data-testid="hmi-delete" onClick={() => { apply({ kind: 'delete', ids: [selectedId] }); }}>
                {t(lang, 'hmi.designer.delete')}
              </button>
              <button type="button" data-testid="hmi-to-front" onClick={() => { apply({ kind: 'toFront', ids: [selectedId] }); }}>
                {t(lang, 'hmi.designer.toFront')}
              </button>
              <button type="button" data-testid="hmi-to-back" onClick={() => { apply({ kind: 'toBack', ids: [selectedId] }); }}>
                {t(lang, 'hmi.designer.toBack')}
              </button>
            </div>
          ) : null}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          {testMode ? (
            <div data-testid="hmi-test-runtime">
              <HmiRuntime
                screen={draftScreen}
                symbols={symbols}
                tags={tags}
                equipment={equipment}
                defs={props.defs}
                values={props.values}
                connected={props.connected}
                getClient={props.getClient}
                lang={lang}
              />
            </div>
          ) : (
            <div
              ref={canvasRef}
              data-testid="hmi-canvas"
              style={{ position: 'relative' }}
              onClick={onCanvasClick}
            >
              <div style={{ pointerEvents: 'none' }}>
                <HmiRuntime
                  screen={draftScreen}
                  symbols={symbols}
                  tags={tags}
                  equipment={equipment}
                  defs={props.defs}
                  values={props.values}
                  connected
                  getClient={() => null}
                  lang={lang}
                />
              </div>
              {absoluteWidgets(draftScreen).map((w) => (
                <div
                  key={w.id}
                  data-testid={`hmi-widget-frame-${w.id}`}
                  style={{
                    position: 'absolute',
                    left: `${String((w.x / draftScreen.size.w) * 100)}%`,
                    top: `${String((w.y / draftScreen.size.h) * 100)}%`,
                    width: `${String((w.w / draftScreen.size.w) * 100)}%`,
                    height: `${String((w.h / draftScreen.size.h) * 100)}%`,
                    border: w.id === selectedId ? '2px solid var(--hmi-accent)' : '1px dashed transparent',
                    pointerEvents: 'none',
                  }}
                />
              ))}
              {selected !== undefined ? (
                <div data-testid="hmi-selection-info">
                  {selected.id} ({String(Math.round(selected.x))}, {String(Math.round(selected.y))})
                </div>
              ) : null}
            </div>
          )}
        </div>

        <div style={{ flexShrink: 0, width: 280 }}>
          <h3>{t(lang, 'hmi.designer.properties')}</h3>
          {selectedWidget === undefined ? (
            <p>{t(lang, 'hmi.designer.noSelection')}</p>
          ) : (
            <div data-testid="hmi-props">
              <p>{selectedWidget.id} ({selectedWidget.type})</p>
              {numField('x', selectedWidget.x, (n) => { apply({ kind: 'move', ids: [selectedWidget.id], dx: n - selectedWidget.x, dy: 0 }); }, 'hmi-prop-x', true)}
              {numField('y', selectedWidget.y, (n) => { apply({ kind: 'move', ids: [selectedWidget.id], dx: 0, dy: n - selectedWidget.y }); }, 'hmi-prop-y', true)}
              {numField('w', selectedWidget.w, (n) => { apply({ kind: 'resize', id: selectedWidget.id, w: n, h: selectedWidget.h }); }, 'hmi-prop-w', true)}
              {numField('h', selectedWidget.h, (n) => { apply({ kind: 'resize', id: selectedWidget.id, w: selectedWidget.w, h: n }); }, 'hmi-prop-h', true)}
              {selectedWidget.type === 'text' ? (
                <>
                  <label>
                    {t(lang, 'hmi.prop.text')}
                    <input data-testid="hmi-prop-text" value={selectedWidget.text} onChange={(e) => { setProp({ text: e.target.value }); }} />
                  </label>
                  {numField(t(lang, 'hmi.prop.fontSize'), selectedWidget.fontSize, (n) => { setProp({ fontSize: n }); }, 'hmi-prop-fontSize')}
                </>
              ) : null}
              {selectedWidget.type === 'lamp' ? (
                <label>
                  {t(lang, 'hmi.prop.on')}
                  <input data-testid="hmi-prop-on" value={selectedWidget.on} onChange={(e) => { setProp({ on: e.target.value }); }} list="hmi-exprs" />
                </label>
              ) : null}
              {selectedWidget.type === 'button' ? (
                <>
                  <label>
                    {t(lang, 'hmi.prop.label')}
                    <input data-testid="hmi-prop-label" value={selectedWidget.label ?? ''} onChange={(e) => { setProp({ label: e.target.value }); }} />
                  </label>
                  <label>
                    {t(lang, 'hmi.prop.mode')}
                    <select data-testid="hmi-prop-mode" value={selectedWidget.mode} onChange={(e) => { setProp({ mode: e.target.value }); }}>
                      {['momentary', 'toggle', 'set', 'reset', 'pulse', 'navigate'].map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t(lang, 'hmi.prop.tag')}
                    <input data-testid="hmi-prop-tag" value={selectedWidget.tag ?? ''} onChange={(e) => { setProp({ tag: e.target.value === '' ? undefined : e.target.value }); }} list="hmi-tags" />
                  </label>
                  <datalist id="hmi-tags">
                    {Object.keys(tags).map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                  <datalist id="hmi-exprs">
                    {Object.keys(tags).map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </>
              ) : null}
              {selectedWidget.type === 'numeric' ? (
                <>
                  <label>
                    {t(lang, 'hmi.prop.value')}
                    <input data-testid="hmi-prop-value" value={selectedWidget.value} onChange={(e) => { setProp({ value: e.target.value }); }} list="hmi-exprs" />
                  </label>
                  {numField(t(lang, 'hmi.prop.decimals'), selectedWidget.decimals, (n) => { setProp({ decimals: n }); }, 'hmi-prop-decimals')}
                  <label>
                    {t(lang, 'hmi.prop.tag')}
                    <input data-testid="hmi-prop-tag" value={selectedWidget.tag ?? ''} onChange={(e) => { setProp({ tag: e.target.value === '' ? undefined : e.target.value }); }} list="hmi-tags" />
                  </label>
                  <datalist id="hmi-tags">
                    {Object.keys(tags).map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </>
              ) : null}
              {selectedWidget.type === 'symbol' ? (
                <>
                  <label>
                    {t(lang, 'hmi.prop.symbol')}
                    <select data-testid="hmi-prop-symbol" value={selectedWidget.symbol} onChange={(e) => { setProp({ symbol: e.target.value }); }}>
                      {Object.values(symbols).map((s) => (
                        <option key={s.id} value={s.id}>{s.title}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t(lang, 'hmi.prop.equipment')}
                    <select data-testid="hmi-prop-equipment" value={selectedWidget.equipment ?? ''} onChange={(e) => { setProp({ equipment: e.target.value === '' ? undefined : e.target.value }); }}>
                      <option value="">—</option>
                      {Object.keys(equipment).map((id) => (
                        <option key={id} value={id}>{id}</option>
                      ))}
                    </select>
                  </label>
                </>
              ) : null}
            </div>
          )}
          <h3>{t(lang, 'hmi.designer.problems')}</h3>
          <div data-testid="hmi-problems">
            {problems.length === 0 ? (
              <p>{t(lang, 'hmi.designer.problems.empty')}</p>
            ) : (
              problems.map((p, i) => (
                <button
                  key={i}
                  type="button"
                  data-testid={`hmi-problem-${String(i)}`}
                  onClick={() => {
                    if (p.widgetId !== undefined) setDesigner((d) => selectWidgets(d, [p.widgetId as string]));
                  }}
                >
                  {`${p.diagnostic.code}: ${p.diagnostic.message}`}
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
