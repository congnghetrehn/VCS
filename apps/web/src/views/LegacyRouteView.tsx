// Host 9 view legacy trong khung route mới (P6.0.5 Q3=A): cùng một
// component/loader cho mọi route legacy để WS v1 không remount khi
// chuyển view; banner khi :p khác dự án đang mở (dữ liệu legacy thuộc
// dự án đang mở trên server — nói rõ, không giả).

import { useEffect } from 'react';
import { LegacyApp, type LegacyView } from '../LegacyApp.js';
import { openProject } from '../api/workspace.js';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { useShellStore } from '../shell/shell-store.js';
import { legacyViewForRoutePath, legacyViewRoute } from './legacy-routes.js';

export default function LegacyRouteView(props: RouteViewProps) {
  const view: LegacyView = legacyViewForRoutePath(props.routePath ?? '') ?? 'tags';
  const routeProjectId = props.projectId;
  const openId = useShellStore((s) => s.projectId);
  // View legacy (đặc biệt HMI designer/Plant) cần bề ngang: thu inspector
  // + dock khi vào, người dùng mở lại bằng nút shell khi cần.
  useEffect(() => {
    useShellStore.getState().set({ inspectorOpen: false, dockOpen: false });
  }, []);
  const mismatch = routeProjectId !== null && openId !== null && routeProjectId !== openId;
  const noneOpen = routeProjectId !== null && openId === null;

  return (
    <div data-testid="legacy-route">
      {(mismatch || noneOpen) && (
        <div
          className="flex flex-wrap items-center gap-3 border-b border-line bg-warn-bg px-4 py-2 text-warn"
          role="alert"
          data-testid="legacy-banner"
        >
          <span>
            {mismatch
              ? t(props.lang, 'legacy.banner.other')
              : t(props.lang, 'legacy.banner.none')}
          </span>
          {(
            <button
              type="button"
              data-testid="legacy-banner-open"
              className="min-h-11 rounded border border-line px-3"
              onClick={() => {
                void openProject(routeProjectId).then(() => {
                  window.location.assign((props.routePath ?? '').replace(':p', routeProjectId));
                });
              }}
            >
              {t(props.lang, 'legacy.banner.open')}
            </button>
          )}
        </div>
      )}
      <LegacyApp
        embedded
        view={view}
        onNavigate={(next) => {
          props.navigate(legacyViewRoute(next, routeProjectId ?? openId ?? ''));
        }}
      />
    </div>
  );
}
