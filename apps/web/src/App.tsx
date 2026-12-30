// App — @vcs/web (P6.0.4): gốc điều hướng khung M6.
// Route mới mặc định `/` (shell + module registry, Phụ lục A); view cũ
// mount nguyên vẹn ở `/legacy/{tags,plc,import,tia,plant,test,ce,comms,
// hmi}` (WS v1 + SimBar v1, song song shell WS v2 một bản — F2).
// Kiosk (?kiosk=1) ở `/` giữ hành vi cũ: Test Center + C&E legacy.

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { fetchTrainingKiosk, type TrainingKioskWire } from './api/training.js';
import { fetchWorkspaceInfo } from './api/workspace.js';
import type { LegacyView } from './LegacyApp.js';
import { LEGACY_ROUTE_SUFFIX, legacyViewRoute } from './views/legacy-routes.js';

const KioskLegacyApp = lazy(async () => {
  const m = await import('./LegacyApp.js');
  return { default: m.LegacyApp };
});
import { t } from './i18n/index.js';
import { createModuleRegistry, createVendorRegistry } from './modules/index.js';
import { wakeLockAvailable } from './pwa.js';
import type { RouteEntry, RouteViewProps } from './registry/registry.js';
import { Router, browserHistory, matchPattern } from './router/router-core.js';
import {
  confirmDiscardLeave,
  dirtyGuards,
  setDirtyConfirmHandler,
} from './router/dirty-guard.js';
import { ConfirmDialog } from './ui/ConfirmDialog.js';
import { Link, useRoute, useRouteFocus } from './router/router-react.js';
import { CommandPalette } from './shell/CommandPalette.js';
import { HelpPanel } from './help/HelpPanel.js';
import { shellShortcutAction } from './help/help-core.js';
import { Dock } from './shell/Dock.js';
import { GlobalSimBar } from './shell/GlobalSimBar.js';
import { PlaceholderView } from './shell/PlaceholderView.js';
import { TokenDialog } from './shell/TokenDialog.js';
import {
  refreshDesignReviewSearch,
  refreshEquipmentSearch,
  refreshSourceSearch,
  refreshTagSearch,
} from './shell/search-providers.js';
import { startShellConnection } from './shell/shell-connection.js';
import { buildMenuGroupCards } from './shell/menu.js';
import { Shell } from './shell/Shell.js';
import { Alert } from './ui/Alert.js';
import { Button } from './ui/Button.js';
import { ToastViewport } from './ui/Toast.js';
import { useShellStore } from './shell/shell-store.js';
import { trainingKioskRedirect } from './shell/training-kiosk.js';
import { applyTheme, initialTheme } from './shell/theme.js';
import { effectiveLang, useSimSnapshot, useSimStore } from './store.js';

export const moduleRegistry = createModuleRegistry();
export const vendorRegistry = createVendorRegistry();
export { dirtyGuards };

let routerSingleton: Router<RouteEntry> | null = null;

/** Router dùng chung của khung (khởi tạo lười ở lần render đầu). */
export function appRouter(): Router<RouteEntry> {
  if (routerSingleton === null) {
    routerSingleton = new Router<RouteEntry>({
      routes: moduleRegistry.routes(),
      history: browserHistory(window),
      dirtyGuards,
      confirmLeave: confirmDiscardLeave,
    });
  }
  return routerSingleton;
}

/** Wake Lock kiosk cho shell (legacy có bản riêng trong LegacyApp). */
function useShellKiosk(kiosk: boolean, active: boolean): void {
  useEffect(() => {
    if (!kiosk || !active) return;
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
        // Bị từ chối: kiosk chạy tiếp không Wake Lock.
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
  }, [kiosk, active]);
}

const loadedRouteCache = new Map<object, ComponentType<RouteViewProps>>();

function RouteContent(props: {
  router: Router<RouteEntry>;
  route: RouteEntry;
  params: Record<string, string>;
  lang: 'vi' | 'en';
}) {
  const { route } = props;
  const role = useShellStore((st) => st.role);
  const routeProjectId = props.params['p'] ?? null;
  const menuGroupCards = useMemo(
    () => buildMenuGroupCards(moduleRegistry, role, new Set(), routeProjectId),
    [role, routeProjectId],
  );
  const [loaded, setLoaded] = useState<ComponentType<RouteViewProps> | null>(() =>
    route.load === undefined ? null : (loadedRouteCache.get(route.load) ?? null),
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    if (route.load === undefined) return;
    const cached = loadedRouteCache.get(route.load);
    if (cached !== undefined) {
      setLoaded(() => cached);
      return;
    }
    setLoaded(null);
    route.load
      .load()
      .then((mod) => {
        if (route.load !== undefined) loadedRouteCache.set(route.load, mod.default);
        if (!cancelled) setLoaded(() => mod.default);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [route, attempt]);
  if (route.load === undefined) {
    return (
      <PlaceholderView
        router={props.router}
        route={route}
        lang={props.lang}
        subPath={props.params['*'] ?? props.params['id'] ?? props.params['session']}
      />
    );
  }
  if (loadError !== null) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-10" data-testid="route-load-error">
        <h1 data-route-focus className="text-xl font-bold">
          {t(props.lang, route.title.key)}
        </h1>
        <Alert level="error" lang={props.lang}>
          {loadError}
        </Alert>
        <Button
          className="mt-4"
          onClick={() => {
            void route.load?.retry().catch(() => undefined);
            setAttempt((a) => a + 1);
          }}
        >
          {t(props.lang, 'projects.retry')}
        </Button>
      </section>
    );
  }
  if (loaded === null) {
    return (
      <section className="mx-auto max-w-2xl px-4 py-10" aria-busy="true">
        <h1 data-route-focus className="text-xl font-bold">
          {t(props.lang, route.title.key)}
        </h1>
        <div className="vcs-skeleton mt-4 h-6 w-2/3" aria-hidden="true" />
      </section>
    );
  }
  const View = loaded;
  return (
    <View
      params={props.params}
      projectId={props.params['p'] ?? null}
      lang={props.lang}
      routePath={props.route.path}
      menuGroupCards={menuGroupCards}
      navigate={(url) => {
        void props.router.navigate(url);
      }}
    />
  );
}

export function App() {
  const router = useMemo(appRouter, []);
  const { location, match } = useRoute(router);
  const s = useSimSnapshot();
  const lang = effectiveLang(s);
  const role = useShellStore((st) => st.role);
  const openProjectId = useShellStore((st) => st.projectId);
  const notice = useShellStore((st) => st.notice);
  // Kiosk trainee P6.4.7: poll trạng thái phiên của chính trainee;
  // locked thì khóa shell trong vùng training/HMI/alarm/help của dự
  // án phiên, phiên xong/abort server báo locked=false là mở khóa.
  const [trainingKiosk, setTrainingKiosk] = useState<(TrainingKioskWire & { projectId: string }) | null>(null);
  useRouteFocus(location.pathname);

  // Dirty guard (OQ-712/P6.7.6): điều hướng lúc có thay đổi chưa lưu
  // hỏi ConfirmDialog — "Ở lại" mặc định an toàn (focus nút hủy, Esc
  // = ở lại), "Bỏ thay đổi" tường minh mới rời. Đang mở hộp thoại mà
  // có điều hướng nữa thì từ chối lần sau, không xếp hai hộp thoại.
  const [dirtyConfirmOpen, setDirtyConfirmOpen] = useState(false);
  const dirtyResolveRef = useRef<((ok: boolean) => void) | null>(null);
  const requestDirtyConfirm = useCallback((): Promise<boolean> => {
    if (dirtyResolveRef.current !== null) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      dirtyResolveRef.current = resolve;
      setDirtyConfirmOpen(true);
    });
  }, []);
  const settleDirtyConfirm = useCallback((ok: boolean): void => {
    const resolve = dirtyResolveRef.current;
    dirtyResolveRef.current = null;
    setDirtyConfirmOpen(false);
    resolve?.(ok);
  }, []);
  useEffect(() => setDirtyConfirmHandler(requestDirtyConfirm), [requestDirtyConfirm]);
  // Đóng/refresh trang khi dirty: trình duyệt hiện hộp thoại gốc của
  // nó (không tùy biến được) — hết mất nội dung im lặng. Phủ cả các
  // đường window.location.assign còn lại trong app.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent): void => {
      if (!dirtyGuards.anyDirty) return;
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);
  const dirtyDialog = (
    <ConfirmDialog
      open={dirtyConfirmOpen}
      lang={lang}
      danger
      title={t(lang, 'shell.dirtyTitle')}
      body={t(lang, 'shell.dirtyConfirm')}
      cancelLabel={t(lang, 'shell.dirtyStay')}
      confirmLabel={t(lang, 'shell.dirtyDiscard')}
      onCancel={() => {
        settleDirtyConfirm(false);
      }}
      onConfirm={() => {
        settleDirtyConfirm(true);
      }}
    />
  );

  const legacyParams = matchPattern('/legacy/:view', location.pathname);
  const legacyViewRaw = legacyParams?.['view'] ?? '';
  const legacyView =
    legacyViewRaw in LEGACY_ROUTE_SUFFIX ? (legacyViewRaw as LegacyView) : null;
  const isKioskLegacy = s.kiosk && location.pathname === '/';
  const isLegacy = isKioskLegacy;

  // Q3=A (P6.0.5): /legacy/* redirect sang route mới của dự án đang mở;
  // chưa mở dự án nào thì về danh sách dự án.
  useEffect(() => {
    if (legacyView === null || isKioskLegacy) return;
    let cancelled = false;
    void fetchWorkspaceInfo()
      .then((info) => {
        if (cancelled) return;
        const target =
          info.currentProject !== null
            ? legacyViewRoute(legacyView, info.currentProject.id)
            : '/';
        void router.navigate(target);
      })
      .catch(() => {
        if (!cancelled) void router.navigate('/');
      });
    return () => {
      cancelled = true;
    };
  }, [legacyView, isKioskLegacy, router]);
  useShellKiosk(s.kiosk, !isLegacy);

  useEffect(() => {
    if (role !== 'trainee' || isLegacy) {
      setTrainingKiosk(null);
      return;
    }
    let alive = true;
    const poll = (): void => {
      fetchTrainingKiosk()
        .then((k) => {
          if (!alive) return;
          // projectId từ dự án đang mở hoặc route hiện tại; chưa biết
          // dự án thì chưa khóa (tránh redirect /p/undefined).
          const fromPath = /^\/p\/([^/]+)\//.exec(window.location.pathname)?.[1];
          const projectId = openProjectId ?? fromPath;
          setTrainingKiosk(
            k.locked && projectId !== undefined ? { ...k, projectId } : null,
          );
        })
        .catch(() => {
          if (alive) setTrainingKiosk(null);
        });
    };
    poll();
    const timer = window.setInterval(poll, 5000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [role, isLegacy, location.pathname, openProjectId]);

  useEffect(() => {
    const target = trainingKioskRedirect(location.pathname, trainingKiosk);
    if (target !== null) void router.navigate(target);
  }, [location.pathname, trainingKiosk, router]);

  // Phím tắt shell: Ctrl+K palette, ? trợ giúp (không khi đang gõ).
  // Quyết định thuần ở shellShortcutAction (help-core, OQ-691): action
  // khác null thì preventDefault — nhánh ? thiếu preventDefault sẽ
  // chèn ký tự ? vào ô tìm Help vừa được focus. HMI designer có trợ
  // giúp '?' riêng: không mở chồng HelpPanel (panel cướp focus vào ô
  // tìm kiếm, Esc không đóng được dialog HMI).
  useEffect(() => {
    if (isLegacy) return;
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null;
      const action = shellShortcutAction({
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        targetTagName: target?.tagName ?? null,
        targetContentEditable: target?.isContentEditable === true,
        targetInHmiDesigner:
          target !== null && target.closest('[data-testid="hmi-designer"]') !== null,
      });
      if (action === null) return;
      e.preventDefault();
      if (action === 'palette') {
        useShellStore.getState().set({ paletteOpen: true });
      } else {
        useShellStore.getState().set({ helpOpen: true });
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [isLegacy]);

  useEffect(() => {
    void refreshTagSearch(openProjectId);
    void refreshSourceSearch(openProjectId);
    void refreshEquipmentSearch(openProjectId);
    void refreshDesignReviewSearch(openProjectId);
  }, [openProjectId]);

  // Chưa mở dự án thì WS v2 chưa có session để welcome vai trò; lấy vai
  // qua REST workspace để danh sách dự án/wizard dùng được (P6.0.5).
  useEffect(() => {
    if (role !== null || isLegacy) return;
    void fetchWorkspaceInfo()
      .then((info) => {
        if (info.auth !== undefined && useShellStore.getState().role === null) {
          useShellStore.getState().set({
            role: info.auth.role,
            actor: info.auth.actor,
            viaLocalhost: info.auth.via === 'localhost',
          });
        }
      })
      .catch(() => undefined);
  }, [role, isLegacy]);

  // WS v2 shell (legacy dùng WS v1 riêng trong LegacyApp).
  useEffect(() => {
    if (!isLegacy) startShellConnection();
  }, [isLegacy]);

  // Theme khởi tạo cho shell (legacy tự áp trong LegacyApp).
  useEffect(() => {
    if (isLegacy) return;
    const theme = initialTheme(window);
    useSimStore.getState().setTheme(theme);
    applyTheme(theme, document);
    const savedLang = window.localStorage.getItem('vcs.lang');
    if (savedLang === 'vi' || savedLang === 'en') useSimStore.getState().setLang(savedLang);
  }, [isLegacy]);

  if (legacyView !== null && !isKioskLegacy) {
    return (
      <p className="px-4 py-6" role="status" data-testid="legacy-redirect">
        {t(lang, 'ui.state.loading')}
      </p>
    );
  }
  if (isLegacy) {
    return (
      <Suspense fallback={<p role="status">{t(lang, 'ui.state.loading')}</p>}>
        {dirtyDialog}
        <KioskLegacyApp
          view="test"
          onNavigate={(next) => {
            void router.navigate(legacyViewRoute(next, openProjectId ?? ''));
          }}
        />
      </Suspense>
    );
  }

  const requestFullscreen = (): void => {
    void document.documentElement.requestFullscreen().catch(() => undefined);
  };
  const exitKiosk = (): void => {
    const url = new URL(window.location.href);
    url.searchParams.delete('kiosk');
    window.history.replaceState(null, '', url);
    useSimStore.getState().setKiosk(false);
  };

  let content: React.ReactNode;
  if (match === null) {
    content = (
      <section className="mx-auto max-w-2xl px-4 py-10" data-testid="shell-notfound">
        <h1 data-route-focus className="text-xl font-bold">
          {t(lang, 'shell.notFound.title')}
        </h1>
        <p className="mt-2">{t(lang, 'shell.notFound.body')}</p>
        <p className="mt-4">
          <Link router={router} to="/" className="text-accent underline">
            {t(lang, 'shell.notFound.home')}
          </Link>
        </p>
      </section>
    );
  } else {
    const access = moduleRegistry.routeAccess(match.route, role, new Set());
    if (!access.ok && access.reason === 'pending') {
      content = (
        <section className="mx-auto max-w-2xl px-4 py-10" aria-busy="true">
          <h1 data-route-focus className="text-xl font-bold">
            {t(lang, match.route.title.key)}
          </h1>
          <div className="vcs-skeleton mt-4 h-6 w-2/3" aria-hidden="true" />
          <div className="vcs-skeleton mt-2 h-6 w-1/2" aria-hidden="true" />
          <p className="mt-4" role="status">
            {t(lang, 'shell.guard.pending')}
          </p>
        </section>
      );
    } else if (!access.ok) {
      content = (
        <section className="mx-auto max-w-2xl px-4 py-10" data-testid="shell-forbidden">
          <h1 data-route-focus className="text-xl font-bold">
            {t(lang, 'shell.forbidden.title')}
          </h1>
          <p className="mt-2">{t(lang, 'shell.forbidden.body')}</p>
        </section>
      );
    } else {
      content = (
        <RouteContent router={router} route={match.route} params={match.params} lang={lang} />
      );
    }
  }

  return (
    <Shell
      router={router}
      registry={moduleRegistry}
      vendorRegistry={vendorRegistry}
      pathname={location.pathname}
      routeProjectId={match?.params['p'] ?? null}
      routeModuleId={match?.route.moduleId ?? null}
      simBar={<GlobalSimBar lang={lang} />}
      dock={<Dock lang={lang} onJump={(url) => { void router.navigate(url); }} />}
      overlays={
        <>
          {dirtyDialog}
          <TokenDialog lang={lang} />
          <CommandPalette
            router={router}
            registry={moduleRegistry}
            lang={lang}
            projectId={match?.params['p'] ?? useShellStore.getState().projectId}
          />
          <HelpPanel lang={lang} pathname={location.pathname} navigate={(url) => { void router.navigate(url); }} />
          <ToastViewport lang={lang} />
        </>
      }
      onKioskFullscreen={requestFullscreen}
      onKioskExit={exitKiosk}
    >
      {trainingKiosk?.locked === true && (
        <div className="px-4 pt-3" data-testid="training-kiosk-banner">
          <Alert level="warning" lang={lang}>
            {t(lang, 'training.kioskBanner')}{' '}
            <Link router={router} to={`/p/${trainingKiosk.projectId}/training`} className="underline">
              {t(lang, 'training.title')}
            </Link>{' '}
            <Link router={router} to={`/p/${trainingKiosk.projectId}/hmi/screens`} className="underline">
              {t(lang, 'training.kioskHmi')}
            </Link>{' '}
            <Link router={router} to={`/p/${trainingKiosk.projectId}/hmi/alarms`} className="underline">
              {t(lang, 'training.kioskAlarms')}
            </Link>
          </Alert>
        </div>
      )}
      {notice !== null && (
        <Alert level="warning" lang={lang} testId="shell-notice">
          {notice}{' '}
          <Button variant="ghost"
            
            onClick={() => {
              useShellStore.getState().set({ notice: null });
            }}
          >
            {t(lang, 'shell.notice.dismiss')}
          </Button>
        </Alert>
      )}
      {content}
    </Shell>
  );
}
