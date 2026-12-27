// LegacyApp — @vcs/web (M0 §8.3; P6.0.4 mount nguyên vẹn ở /legacy/*).
// Khung M6 (shell + registry) ở App.tsx/shell/; P6.7.4 nav 9 tab dùng
// Tabs segmented dùng chung, view cũ giữ nguyên hành vi,
// data-testid nav + SimBar v1 (WS v1 song song WS v2 một bản — F2).
// Khung: header (tên dự án, badge kết nối, đổi ngôn ngữ, dark mode) +
// Sim bar + bảng Tags + Diagnostics panel. WS client nối cùng origin
// (OQ-058); message server → store; lỗi server hiện ở banner lastError.

import { useEffect, useRef, useState } from 'react';
import type { TagValue } from '@vcs/schemas';
import { DiagnosticsPanel } from './components/DiagnosticsPanel.js';
import { Communications } from './components/Communications.js';
import { HmiView } from './components/HmiView.js';
import { EquipmentInspector } from './components/EquipmentInspector.js';
import { EventLog } from './components/EventLog.js';
import { ImportWizard } from './components/ImportWizard.js';
import { TiaImport } from './components/TiaImport.js';
import { PlantDesigner } from './components/PlantDesigner.js';
import { PlcWorkspace } from './components/PlcWorkspace.js';
import { SimBar } from './components/SimBar.js';
import { TagManager } from './components/TagManager.js';
import { TestCenter } from './components/TestCenter.js';
import { CeView } from './components/CeView.js';
import type { RunResultWire } from './api/test.js';
import { effectiveLang, useSimSnapshot, useSimStore, type Theme } from './store.js';
import { t, type Lang } from './i18n/index.js';
import { wakeLockAvailable } from './pwa.js';
import { applyPwaUpdate } from './pwa-register.js';
import { WsClient, type WsSocketLike } from './ws-client.js';
import { loadToken } from './shell/ws-v2-client.js';
import { Button } from './ui/Button.js';
import { Tabs } from './ui/Tabs.js';

const LANG_KEY = 'vcs.lang';
const THEME_KEY = 'vcs.theme';

/** URL WS cùng origin (OQ-058): dev qua Vite proxy /ws, prod cùng Fastify. */
export function wsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

function initialTheme(): Theme {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light' || saved === 'hmi-calm') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function initialLang(): Lang | null {
  try {
    const saved = window.localStorage.getItem(LANG_KEY);
    if (saved === 'vi' || saved === 'en') return saved;
    return null;
  } catch {
    return null;
  }
}

export type LegacyView =
  'tags' | 'plc' | 'import' | 'tia' | 'plant' | 'test' | 'ce' | 'comms' | 'hmi';

export const LEGACY_VIEWS: readonly LegacyView[] = [
  'tags',
  'plc',
  'import',
  'tia',
  'plant',
  'test',
  'ce',
  'comms',
  'hmi',
];

export function isLegacyView(value: string): value is LegacyView {
  return (LEGACY_VIEWS as readonly string[]).includes(value);
}

export interface LegacyAppProps {
  view: LegacyView;
  onNavigate: (view: LegacyView) => void;
  /** Nhúng trong khung M6 (P6.0.5): ẩn header riêng, shell đã có. */
  embedded?: boolean;
}

export function LegacyApp({ view, onNavigate, embedded = false }: LegacyAppProps) {
  const s = useSimSnapshot();
  const lang = effectiveLang(s);
  const clientRef = useRef<WsClient | null>(null);
  const setView = onNavigate;
  // P3.8 — job test + kết quả gần nhất (C&E view đọc kết quả; Test Center
  // giữ lại khi chuyển view) + grep khởi đầu cho Test Center khi mở test
  // từ một ô C&E.
  const [lastJobId, setLastJobId] = useState<string | null>(null);
  const [lastResults, setLastResults] = useState<RunResultWire | null>(null);
  const [testGrep, setTestGrep] = useState('');

  useEffect(() => {
    const store = useSimStore.getState();
    store.setTheme(initialTheme());
    const savedLang = initialLang();
    if (savedLang !== null) store.setLang(savedLang);
    // boundary: WebSocket DOM thỏa mãn WsSocketLike ở runtime (cùng các
    // thành viên send/close/onopen/onmessage/onclose/onerror); kiểu tĩnh
    // của handler DOM (Event) hẹp hơn unknown nên cần cast.
    const client = new WsClient(wsUrl(), (url) => new WebSocket(url) as unknown as WsSocketLike, {
      auth: () => loadToken(window.sessionStorage),
      onConnectionChange: (status) => {
        useSimStore.getState().setConnection(status);
      },
      onInvalidMessage: (reason) => {
        useSimStore.getState().setLastError(reason);
      },
      onMessage: (msg) => {
        const st = useSimStore.getState();
        switch (msg.type) {
          case 'welcome':
            st.setProject(msg.project.name, msg.project.language);
            st.applyState(msg.sim);
            break;
          case 'sim.state':
            st.applyState(msg);
            break;
          case 'tags.snapshot':
            st.applySnapshot(msg);
            break;
          case 'tags.delta':
            st.applyDelta(msg);
            break;
          case 'diagnostics':
            st.applyDiagnostics(msg);
            break;
          case 'plc.values':
            st.applyPlcValues(msg);
            break;
          case 'test.progress':
            st.setTestProgress(msg);
            break;
          case 'comms.status':
            st.applyCommsStatus(msg);
            break;
          case 'comms.log':
            st.appendCommsLog(msg);
            break;
          case 'error':
            st.setLastError(`${msg.code}: ${msg.message}`);
            break;
        }
      },
    });
    clientRef.current = client;
    client.connect();
    return () => {
      client.stop();
      clientRef.current = null;
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', s.theme === 'dark');
    try {
      window.localStorage.setItem(THEME_KEY, s.theme);
    } catch {
      // localStorage không dùng được (chế độ riêng tư…): theme chỉ giữ trong phiên.
    }
  }, [s.theme]);

  // P0.9 (OQ-229): kiosk chặn zoom/pull-to-refresh ngoài ý muốn bằng viewport
  // maximum-scale + user-scalable=no; chế độ thường giữ zoom (a11y P0.6).
  useEffect(() => {
    const meta = document.querySelector('meta[name="viewport"]');
    if (meta === null) return;
    meta.setAttribute(
      'content',
      s.kiosk
        ? 'width=device-width, initial-scale=1.0, maximum-scale=1, user-scalable=no'
        : 'width=device-width, initial-scale=1.0',
    );
  }, [s.kiosk]);

  // P0.9 (OQ-228): Wake Lock khi vào kiosk, xin lại khi tab hiện lại, nhả
  // khi thoát kiosk. Không hỗ trợ/bị từ chối → kiosk chạy tiếp, ghi chú.
  useEffect(() => {
    if (!s.kiosk) return;
    const store = useSimStore.getState();
    const supported = wakeLockAvailable(window.navigator);
    store.setWakeLock(supported, false);
    if (!supported) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async (): Promise<void> => {
      try {
        sentinel = await window.navigator.wakeLock.request('screen');
        if (!cancelled) useSimStore.getState().setWakeLock(true, true);
      } catch {
        // Bị từ chối (vd trình duyệt chặn): kiosk chạy tiếp không Wake Lock.
      }
    };
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') void acquire();
    };
    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (sentinel !== null) void sentinel.release().catch(() => undefined);
    };
  }, [s.kiosk]);

  /** P0.9 (OQ-227): Fullscreen chỉ từ nút bấm; fail thì kiosk chạy tiếp. */
  const requestFullscreen = async (): Promise<void> => {
    try {
      await document.documentElement.requestFullscreen();
    } catch {
      // Trình duyệt chặn/không hỗ trợ: kiosk chạy tiếp trong cửa sổ.
    }
  };

  /** P0.9 (OQ-226): thoát kiosk + gỡ ?kiosk=1 khỏi URL (reload không vào lại). */
  const exitKiosk = (): void => {
    const url = new URL(window.location.href);
    url.searchParams.delete('kiosk');
    window.history.replaceState(null, '', url);
    useSimStore.getState().setKiosk(false);
  };

  /** P0.9 (OQ-222): bấm "Tải lại" trên banner cập nhật (dirty → hỏi trước). */
  const onReloadUpdate = (): void => {
    if (useSimStore.getState().plcDirty) {
      if (!window.confirm(t(lang, 'pwa.update.confirmDirty'))) return;
    }
    applyPwaUpdate();
  };

  const connectionText = t(lang, `header.connection.${s.connection}`);
  return (
    <div
      className={`flex ${embedded ? 'min-h-full' : 'h-screen'} flex-col bg-app-bg text-ink${
        s.kiosk ? ' overscroll-none touch-manipulation' : ''
      }`}
    >
      {!embedded && (
        <header className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-2">
          <h1 className="text-lg font-bold">{t(lang, 'app.title')}</h1>
          <span>
            {t(lang, 'header.project')}: {s.projectName}
          </span>
          <span data-testid="connection-badge">{connectionText}</span>
          {!s.kiosk && (
            <>
              <label>
                {t(lang, 'header.language')}{' '}
                <select
                  data-testid="lang-select"
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v !== 'vi' && v !== 'en') return;
                    useSimStore.getState().setLang(v);
                    try {
                      window.localStorage.setItem(LANG_KEY, v);
                    } catch {
                      // Bỏ qua: lựa chọn chỉ giữ trong phiên.
                    }
                  }}
                  value={lang}
                >
                  <option value="vi">Tiếng Việt</option>
                  <option value="en">English</option>
                </select>
              </label>
              <Button
                variant="secondary"
                size="desktop"
                data-testid="theme-toggle"
                onClick={() => {
                  useSimStore.getState().setTheme(s.theme === 'dark' ? 'light' : 'dark');
                }}
              >
                {s.theme === 'dark' ? t(lang, 'header.theme.light') : t(lang, 'header.theme.dark')}
              </Button>
            </>
          )}
        </header>
      )}
      {embedded && (
        <div className="flex items-center gap-3 px-4 pt-2">
          <span data-testid="legacy-connection-badge">{connectionText}</span>
          <span className="text-sm">
            {t(lang, 'header.project')}: {s.projectName}
          </span>
        </div>
      )}
      {s.kiosk && (
        <div className="flex flex-wrap items-center gap-3 border-b border-line bg-surface-2 px-4 py-1">
          <Button
            variant="secondary"
            size="desktop"
            data-testid="kiosk-fullscreen"
            onClick={() => {
              void requestFullscreen();
            }}
          >
            {t(lang, 'kiosk.fullscreen')}
          </Button>
          <Button variant="ghost" size="desktop" data-testid="kiosk-exit" onClick={exitKiosk}>
            {t(lang, 'kiosk.exit')}
          </Button>
          {!s.wakeLockSupported && (
            <span data-testid="kiosk-wake-lock-note">{t(lang, 'kiosk.noWakeLock')}</span>
          )}
        </div>
      )}
      {s.lastError !== null && (
        <div className="bg-err-bg px-4 py-1 text-err" role="alert">
          <span data-testid="last-error">
            {t(lang, 'error.title')}: {s.lastError}
          </span>{' '}
          <Button
            variant="ghost"
            size="desktop"
            onClick={() => {
              useSimStore.getState().setLastError(null);
            }}
          >
            {t(lang, 'error.dismiss')}
          </Button>
        </div>
      )}
      {s.updateAvailable && (
        <div className="bg-warn-bg px-4 py-1 text-warn">
          <span data-testid="pwa-update-banner">{t(lang, 'pwa.update.available')}</span>{' '}
          <Button
            variant="secondary"
            size="desktop"
            data-testid="pwa-update-reload"
            onClick={onReloadUpdate}
          >
            {t(lang, 'pwa.update.reload')}
          </Button>
        </div>
      )}
      {!embedded && (
        <SimBar
          lang={lang}
          onCommand={(cmd) => {
            clientRef.current?.command(cmd);
          }}
          onTimeScale={(v) => {
            clientRef.current?.timeScale(v);
          }}
        />
      )}
      <nav aria-label={t(lang, 'nav.ariaLabel')} className="px-4 py-2">
        <Tabs
          variant="segmented"
          ariaLabel={t(lang, 'nav.ariaLabel')}
          testIdPrefix="nav"
          value={view}
          onChange={(id) => {
            if (isLegacyView(id)) setView(id);
          }}
          items={(s.kiosk ? (['test', 'ce'] as const) : LEGACY_VIEWS).map((v) => ({
            id: v,
            label: t(lang, `nav.${v}`),
          }))}
        />
      </nav>
      <div
        role="tabpanel"
        id={`tabpanel-${view}`}
        aria-labelledby={`tab-${view}`}
        className="flex min-h-0 flex-1 flex-col"
      >
        {view === 'tia' ? (
          <TiaImport lang={lang} />
        ) : view === 'import' ? (
          <ImportWizard lang={lang} />
        ) : view === 'test' ? (
          <TestCenter
            lang={lang}
            initialGrep={testGrep}
            initialJobId={lastJobId}
            initialResults={lastResults}
            onJobDone={(jobId, results) => {
              setLastJobId(jobId);
              setLastResults(results);
            }}
          />
        ) : view === 'ce' ? (
          <CeView
            lang={lang}
            lastJobId={lastJobId}
            onOpenTest={(testId) => {
              setTestGrep(testId);
              setView('test');
            }}
          />
        ) : view === 'plant' ? (
          <>
            <PlantDesigner lang={lang} />
            <EquipmentInspector
              lang={lang}
              onPlantManualSet={(equipment, value) => {
                clientRef.current?.plantManualSet(equipment, value);
              }}
              onPlantSourceSet={(equipment, source) => {
                clientRef.current?.plantSourceSet(equipment, source);
              }}
              onPlantFaultClear={(id) => {
                clientRef.current?.plantFaultClear(id);
              }}
              onPlantFaultInject={(request) => {
                clientRef.current?.plantFaultInject(request);
              }}
              onPlantFaultPreset={(equipment, preset, when) => {
                clientRef.current?.plantFaultPreset(equipment, preset, when);
              }}
            />
            <EventLog lang={lang} />
          </>
        ) : view === 'tags' ? (
          <TagManager
            lang={lang}
            onWriteTag={(name: string, value: TagValue) => {
              const sent = clientRef.current?.writeTag(name, value) ?? false;
              if (!sent) {
                // OQ-059: write lúc mất kết nối thì bỏ + hiện trạng thái.
                useSimStore.getState().setLastError(t(lang, 'header.connection.disconnected'));
              }
            }}
          />
        ) : view === 'comms' ? (
          <Communications lang={lang} />
        ) : view === 'hmi' ? (
          <HmiView getClient={() => clientRef.current} lang={lang} />
        ) : (
          <PlcWorkspace
            lang={lang}
            onPlcForce={(ref, value) => {
              clientRef.current?.plcForce(ref, value);
            }}
            onPlcUnforce={(ref) => {
              clientRef.current?.plcUnforce(ref);
            }}
            onPlcUnwatch={() => {
              clientRef.current?.plcUnwatch();
            }}
            onPlcWatch={(refs) => {
              clientRef.current?.plcWatch(refs);
            }}
            onPlcWrite={(ref, value) => {
              clientRef.current?.plcWrite(ref, value);
            }}
            onPlantFaultClear={(id) => {
              clientRef.current?.plantFaultClear(id);
            }}
            onPlantFaultInject={(request) => {
              clientRef.current?.plantFaultInject(request);
            }}
            onPlantFaultPreset={(equipment, preset, when) => {
              clientRef.current?.plantFaultPreset(equipment, preset, when);
            }}
          />
        )}
      </div>
      <DiagnosticsPanel lang={lang} />
    </div>
  );
}
