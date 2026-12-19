// App — @vcs/web (P6.0.4): gốc điều hướng khung M6.
// Route mới mặc định `/` (shell + module registry, Phụ lục A); view cũ
// mount nguyên vẹn ở `/legacy/{tags,plc,import,tia,plant,test,ce,comms,
// hmi}` (WS v1 + SimBar v1, song song shell WS v2 một bản — F2).
// Kiosk (?kiosk=1) ở `/` giữ hành vi cũ: Test Center + C&E legacy.

import { useMemo } from 'react';
import { LegacyApp, isLegacyView, type LegacyView } from './LegacyApp.js';
import { t } from './i18n/index.js';
import { createModuleRegistry } from './modules/index.js';
import type { RouteEntry } from './registry/registry.js';
import { DirtyGuards, Router, browserHistory, matchPattern } from './router/router-core.js';
import { Link, useRoute, useRouteFocus } from './router/router-react.js';
import { effectiveLang, useSimSnapshot } from './store.js';

export const moduleRegistry = createModuleRegistry();
export const dirtyGuards = new DirtyGuards();

let routerSingleton: Router<RouteEntry> | null = null;

/** Router dùng chung của khung (khởi tạo lười ở lần render đầu). */
export function appRouter(): Router<RouteEntry> {
  if (routerSingleton === null) {
    routerSingleton = new Router<RouteEntry>({
      routes: moduleRegistry.routes(),
      history: browserHistory(window),
      dirtyGuards,
      confirmLeave: () => window.confirm(t('vi', 'shell.dirtyConfirm')),
    });
  }
  return routerSingleton;
}

export function App() {
  const router = useMemo(appRouter, []);
  const { location, match } = useRoute(router);
  const s = useSimSnapshot();
  const lang = effectiveLang(s);
  useRouteFocus(location.pathname);

  const legacyParams = matchPattern('/legacy/:view', location.pathname);
  const legacyView =
    legacyParams !== null && isLegacyView(legacyParams['view'] ?? '')
      ? (legacyParams['view'] as LegacyView)
      : null;
  if (legacyView !== null || (s.kiosk && location.pathname === '/')) {
    const view: LegacyView =
      s.kiosk && legacyView !== 'test' && legacyView !== 'ce' ? 'test' : (legacyView ?? 'test');
    return (
      <LegacyApp
        view={view}
        onNavigate={(next) => {
          void router.navigate(`/legacy/${next}`);
        }}
      />
    );
  }

  if (match === null) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10">
        <h1 data-route-focus className="text-xl font-bold">
          {t(lang, 'shell.notFound.title')}
        </h1>
        <p className="mt-2">{t(lang, 'shell.notFound.body')}</p>
        <p className="mt-4">
          <Link router={router} to="/" className="underline">
            {t(lang, 'shell.notFound.home')}
          </Link>
        </p>
      </main>
    );
  }

  const route = match.route;
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, route.title.key)}
      </h1>
      <p className="mt-2">{t(lang, 'shell.placeholder.title')}</p>
      {route.phase !== undefined && (
        <p className="mt-2">
          {t(lang, 'shell.placeholder.phase')}: <strong>{route.phase}</strong>
        </p>
      )}
      {route.next !== undefined && (
        <p className="mt-2">
          {t(lang, 'shell.placeholder.next')}: {t(lang, route.next.key)}
        </p>
      )}
      {route.legacyPath !== undefined && (
        <p className="mt-4">
          <Link router={router} to={route.legacyPath} className="underline">
            {t(lang, 'shell.placeholder.legacy')} ({route.legacyPath})
          </Link>
        </p>
      )}
    </main>
  );
}
