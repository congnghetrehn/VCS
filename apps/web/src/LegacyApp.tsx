// LegacyApp — @vcs/web (M0 §8.3; P6.0.4 mount nguyên vẹn ở /legacy/*).
// Khung M6 (shell + registry) ở App.tsx/shell/; view cũ giữ nguyên hành vi,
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
      className={`flex ${embedded ? 'min-h-full' : 'h-screen'} flex-col bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100${
        s.kiosk ? ' overscroll-none touch-manipulation' : ''
      }`}
    >
      {!embedded && (
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-300 px-4 py-2 dark:border-gray-700">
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
            <button
              data-testid="theme-toggle"
              onClick={() => {
                useSimStore.getState().setTheme(s.theme === 'dark' ? 'light' : 'dark');
              }}
              type="button"
            >
              {s.theme === 'dark' ? t(lang, 'header.theme.light') : t(lang, 'header.theme.dark')}
            </button>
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
        <div className="flex flex-wrap items-center gap-3 border-b border-gray-300 bg-gray-100 px-4 py-1 dark:border-gray-700 dark:bg-gray-800">
          <button
            data-testid="kiosk-fullscreen"
            onClick={() => {
              void requestFullscreen();
            }}
            type="button"
          >
            {t(lang, 'kiosk.fullscreen')}
          </button>
          <button data-testid="kiosk-exit" onClick={exitKiosk} type="button">
            {t(lang, 'kiosk.exit')}
          </button>
          {!s.wakeLockSupported && (
            <span data-testid="kiosk-wake-lock-note">{t(lang, 'kiosk.noWakeLock')}</span>
          )}
        </div>
      )}
      {s.lastError !== null && (
        <div
          className="bg-red-100 px-4 py-1 text-red-800 dark:bg-red-900 dark:text-red-100"
          role="alert"
        >
          <span data-testid="last-error">
            {t(lang, 'error.title')}: {s.lastError}
          </span>{' '}
          <button
            onClick={() => {
              useSimStore.getState().setLastError(null);
            }}
            type="button"
          >
            {t(lang, 'error.dismiss')}
          </button>
        </div>
      )}
      {s.updateAvailable && (
        <div className="bg-amber-100 px-4 py-1 text-amber-900 dark:bg-amber-900 dark:text-amber-100">
          <span data-testid="pwa-update-banner">{t(lang, 'pwa.update.available')}</span>{' '}
          <button data-testid="pwa-update-reload" onClick={onReloadUpdate} type="button">
            {t(lang, 'pwa.update.reload')}
          </button>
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
      {!s.kiosk ? (
        <nav
          aria-label="views"
          className="flex gap-2 border-b border-gray-300 px-4 py-1 dark:border-gray-700"
        >
          <button
            data-testid="nav-tags"
            onClick={() => {
              setView('tags');
            }}
            type="button"
            className={view === 'tags' ? 'font-bold underline' : undefined}
          >
            {t(lang, 'nav.tags')}
          </button>
          <button
            data-testid="nav-plc"
            onClick={() => {
              setView('plc');
            }}
            type="button"
            className={view === 'plc' ? 'font-bold underline' : undefined}
          >
            {t(lang, 'nav.plc')}
          </button>
          <button
            data-testid="nav-import"
            onClick={() => {
              setView('import');
            }}
            type="button"
            className={view === 'import' ? 'font-bold underline' : undefined}
          >
            {t(lang, 'nav.import')}
          </button>
          <button
            data-testid="nav-tia"
            onClick={() => {
              setView('tia');
            }}
            type="button"
            className={view === 'tia' ? 'font-bold underline' : undefined}
          >
            {t(lang, 'nav.tia')}
          </button>
          <button
            data-testid="nav-plant"
            onClick={() => {
              setView('plant');
            }}
            type="button"
            className={view === 'plant' ? 'font-bold underline' : undefined}
          >
            {t(lang, 'nav.plant')}
          </button>
          <button
            data-testid="nav-test"
            onClick={() => {
              setView('test');
            }}
            type="button"
            className={view === 'test' ? 'font-bold underline' : undefined}
          >
            {t(lang, 'nav.test')}
          </button>
          <button
            data-testid="nav-ce"
            onClick={() => {
              setView('ce');
            }}
            type="button"
            className={view === 'ce' ? 'font-bold underline' : undefined}
          >
            {t(lang, 'nav.ce')}
          </button>
          <button
            data-testid="nav-comms"
            onClick={() => {
              setView('comms');
            }}
            type="button"
            className={view === 'comms' ? 'font-bold underline' : undefined}
          >
            {t(lang, 'nav.comms')}
          </button>
          <button
            data-testid="nav-hmi"
            onClick={() => {
              setView('hmi');
            }}
            type="button"
            className={view === 'hmi' ? 'font-bold underline' : undefined}
          >
            {t(lang, 'nav.hmi')}
          </button>
        </nav>
      ) : (
        // B77 — kiosk chỉ hiện Test Center + C&E view.
        <nav
          aria-label="views"
          className="flex gap-2 border-b border-gray-300 px-4 py-1 dark:border-gray-700"
        >
          <button
            data-testid="nav-test"
            onClick={() => {
              setView('test');
            }}
            type="button"
            className={view === 'test' ? 'font-bold underline' : undefined}
          >
            {t(lang, 'nav.test')}
          </button>
          <button
            data-testid="nav-ce"
            onClick={() => {
              setView('ce');
            }}
            type="button"
            className={view === 'ce' ? 'font-bold underline' : undefined}
          >
            {t(lang, 'nav.ce')}
          </button>
        </nav>
      )}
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
      <DiagnosticsPanel lang={lang} />
    </div>
  );
}
