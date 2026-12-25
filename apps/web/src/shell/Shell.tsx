// Khung ứng dụng M6 — @vcs/web (docs/specs/M6-webapp-spec.md/§5.1,
// P6.0.4): thanh trên (logo VCS tạm Q2=A/chọn dự án/Ctrl+K/chuông/vai
// trò/vi-en/theme), sim bar toàn cục (slot, WS v2 ở shell/sim-bar),
// menu trái từ registry, nội dung route, inspector phải thu được, dock
// dưới Problems/Event log/Jobs (slot), thanh trạng thái. Tablet: menu
// drawer, không dock, chạm ≥44px; kiosk giữ wake-lock/fullscreen.

import { useEffect, useRef, type ReactNode } from 'react';
import { Bell, CircleHelp, Menu, PanelBottom, PanelRight, Search, X } from 'lucide-react';
import { t, type Lang } from '../i18n/index.js';
import type { ModuleRegistry, RouteEntry, VendorRegistry } from '../registry/registry.js';
import type { Router } from '../router/router-core.js';
import { Link } from '../router/router-react.js';
import { effectiveLang, useSimSnapshot, useSimStore, type Theme } from '../store.js';
import { AlarmBanner } from '../components/AlarmBanner.js';
import { BaselineBanner, BaselineStatus } from './BaselineBanner.js';
import { GROUP_CLASSES, MODULE_ICONS } from './icons.js';
import { buildMenuGroups } from './menu.js';
import { activeJobCount, problemCounts, useShellStore } from './shell-store.js';
import { THEMES, applyTheme, saveTheme } from './theme.js';
import { Button, IconButton } from '../ui/Button.js';
import { inputClassName } from '../ui/Field.js';
import { StatusBadge } from '../ui/StatusBadge.js';

export interface ShellProps {
  router: Router<RouteEntry>;
  registry: ModuleRegistry;
  vendorRegistry: VendorRegistry;
  pathname: string;
  routeProjectId: string | null;
  routeModuleId: string | null;
  simBar: ReactNode;
  dock: ReactNode;
  overlays: ReactNode;
  onKioskFullscreen: () => void;
  onKioskExit: () => void;
  children: ReactNode;
}

const LANG_KEY = 'vcs.lang';

export function Shell(props: ShellProps) {
  const { router, registry, pathname } = props;
  const sim = useSimSnapshot();
  const lang: Lang = effectiveLang(sim);
  const shell = useShellStore();
  const set = useShellStore.getState().set;
  const projectId = props.routeProjectId ?? shell.projectId;
  const menuGroups = buildMenuGroups(registry, shell.role, new Set(), projectId, pathname);
  const counts = problemCounts(shell.problems);
  const bellCount = activeJobCount(shell.jobs) + counts.error;
  const stale = shell.connection !== 'connected';
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const drawerOpenButtonRef = useRef<HTMLButtonElement | null>(null);

  // Drawer tablet (OQ-689, P6.7.2): khi mở ở viewport < lg, Escape
  // đóng + trả focus về nút mở, Tab/Shift+Tab bẫy trong drawer
  // (chuẩn dialog), mở thì focus nút đóng. Desktop (lg+) menu là
  // sidebar thường trực nên không bẫy focus.
  useEffect(() => {
    if (!shell.drawerOpen) return;
    if (!window.matchMedia('(max-width: 1023px)').matches) return;
    const drawer = drawerRef.current;
    if (drawer === null) return;
    const focusables = (): HTMLElement[] =>
      Array.from(
        drawer.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), select:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null);
    drawer
      .querySelector<HTMLElement>('[data-testid="shell-drawer-close"]')
      ?.focus();
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        set({ drawerOpen: false });
        drawerOpenButtonRef.current?.focus();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0] as HTMLElement;
      const last = items[items.length - 1] as HTMLElement;
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !drawer.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !drawer.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [shell.drawerOpen, set]);

  // Menu gom 6 nhóm workflow (P6.7.1 Q1=A): tiêu đề nhóm i18n, icon
  // tile màu nhóm 32px, active nền tile + vạch trái 3px màu nhóm +
  // chữ đậm + aria-current (không chỉ đổi màu). Nhóm rỗng theo vai
  // đã ẩn ở buildMenuGroups.
  const menuNav = (
    <nav aria-label={t(lang, 'shell.menu.label')} data-testid="shell-menu" className="pb-3">
      {menuGroups.map((group) => (
        <div key={group.group} data-testid={`menu-group-${group.group}`}>
          <h2
            data-testid={`menu-group-title-${group.group}`}
            className="px-4 pt-4 pb-1 text-[11px] font-bold tracking-wider text-muted uppercase first:pt-3"
          >
            {t(lang, group.titleKey)}
          </h2>
          <ul className="flex flex-col gap-0.5 px-2">
            {group.items.map((item) => {
              const Icon = MODULE_ICONS[item.icon];
              const classes = GROUP_CLASSES[item.group];
              const inner = (
                <>
                  <span
                    aria-hidden="true"
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${classes.tile}${
                      item.url === null ? ' opacity-60' : ''
                    }`}
                  >
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0">{t(lang, item.titleKey)}</span>
                </>
              );
              return (
                <li key={item.moduleId}>
                  {item.url !== null ? (
                    <Link
                      router={router}
                      to={item.url}
                      aria-current={item.active ? 'page' : undefined}
                      data-testid={`menu-${item.moduleId}`}
                      className={`flex min-h-11 items-center gap-2.5 rounded-lg border-l-[3px] px-2 py-1 ${
                        item.active
                          ? `${classes.activeBg} ${classes.activeBar} font-bold`
                          : 'border-l-transparent hover:bg-row-hover'
                      }`}
                      onClick={() => {
                        set({ drawerOpen: false });
                      }}
                    >
                      {inner}
                    </Link>
                  ) : (
                    // OQ-689: nhãn disabled không giảm opacity (tương
                    // phản hiệu dụng cũ 2,91–2,92:1) — chỉ tile icon
                    // trang trí mờ; chữ text-muted đạt AA theo
                    // check-contrast. Focus được + lý do qua
                    // aria-describedby cho bàn phím/screen-reader.
                    <span
                      aria-disabled="true"
                      tabIndex={0}
                      aria-describedby={`menu-${item.moduleId}-reason`}
                      data-testid={`menu-${item.moduleId}`}
                      title={t(lang, item.disabledReasonKey ?? '')}
                      className="flex min-h-11 cursor-not-allowed items-center gap-2.5 rounded-lg border-l-[3px] border-l-transparent px-2 py-1 text-muted"
                    >
                      {inner}
                      <span id={`menu-${item.moduleId}-reason`} className="sr-only">
                        {t(lang, item.disabledReasonKey ?? '')}
                      </span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <div
      className={`flex h-screen flex-col bg-app-bg text-ink${
        sim.kiosk ? ' overscroll-none touch-manipulation' : ''
      }`}
      data-testid="shell"
    >
      <a
        href="#shell-main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-surface focus:px-3 focus:py-2"
      >
        {t(lang, 'shell.skipToContent')}
      </a>
      <header className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-1">
        {!sim.kiosk && (
          <IconButton variant="ghost"
            ref={drawerOpenButtonRef}
            className="lg:hidden"
            aria-label={t(lang, 'shell.menu.open')}
            title={t(lang, 'shell.menu.open')}
            aria-expanded={shell.drawerOpen}
            data-testid="shell-drawer-open"
            onClick={() => {
              set({ drawerOpen: true });
            }}
          >
            <Menu aria-hidden="true" size={20} />
          </IconButton>
        )}
        <Link
          router={router}
          to="/"
          className="flex min-h-11 items-center gap-2 px-2 text-lg font-bold tracking-wide"
          title={t(lang, 'shell.brand.subtitle')}
          data-testid="shell-logo"
        >
          <span
            aria-hidden="true"
            className="grid h-9 w-9 place-items-center rounded-lg bg-action-primary-bg text-base font-extrabold text-action-primary-text"
          >
            V
          </span>
          {t(lang, 'shell.logo')}
        </Link>
        <label className="flex items-center gap-1">
          <span className="sr-only">{t(lang, 'shell.project.select')}</span>
          <select
            data-testid="shell-project-select"
            className={inputClassName}
            value={projectId ?? ''}
            onChange={(e) => {
              const id = e.target.value;
              if (id !== '') void router.navigate(`/p/${id}/dashboard`);
            }}
          >
            <option value="">{t(lang, 'shell.project.none')}</option>
            {(shell.projects ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.open ? ` (${t(lang, 'shell.project.current')})` : ''}
              </option>
            ))}
            {shell.projects === null && shell.projectId !== null && (
              <option value={shell.projectId}>{shell.projectName}</option>
            )}
          </select>
        </label>
        <span data-testid="connection-badge" role="status">
          <StatusBadge
            lang={lang}
            kind={
              shell.connection === 'connected'
                ? 'passed'
                : shell.connection === 'connecting'
                  ? 'running'
                  : 'failed'
            }
            label={`${t(lang, `header.connection.${shell.connection === 'auth-error' ? 'disconnected' : shell.connection}`)}${
              stale && shell.connection === 'disconnected'
                ? ` — ${t(lang, 'shell.status.stale')}`
                : ''
            }`}
          />
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {!sim.kiosk && (
            <>
              <Button
                data-testid="shell-search"
                
                onClick={() => {
                  set({ paletteOpen: true });
                }}
              >
                <Search aria-hidden="true" size={16} />
                {t(lang, 'shell.search')}
                <kbd aria-hidden="true">Ctrl+K</kbd>
              </Button>
              <IconButton variant="ghost"
                data-testid="shell-bell"
                aria-label={`${t(lang, 'shell.bell')}: ${String(bellCount)}`}
                title={t(lang, 'shell.bell')}
                className="relative"
                onClick={() => {
                  set({
                    dockOpen: true,
                    dockTab: activeJobCount(shell.jobs) > 0 ? 'jobs' : 'problems',
                    inspectorOpen: true,
                  });
                }}
              >
                <Bell aria-hidden="true" size={20} />
                {bellCount > 0 && (
                  <span
                    data-testid="shell-bell-count"
                    className="absolute -top-0.5 -right-0.5 rounded-full bg-action-danger-bg px-1 text-xs font-bold text-action-danger-text"
                  >
                    {bellCount}
                  </span>
                )}
              </IconButton>
            </>
          )}
          <Button
            data-testid="shell-role"
            
            title={t(lang, 'shell.role.token')}
            onClick={() => {
              set({ tokenDialogOpen: true });
            }}
          >
            {t(lang, 'shell.role.label')}:{' '}
            {shell.role === null
              ? t(lang, 'shell.role.unknown')
              : `${shell.role}${shell.viaLocalhost ? ` (${t(lang, 'shell.role.localhost')})` : shell.actor !== null ? ` · ${shell.actor}` : ''}`}
          </Button>
          {!sim.kiosk && (
            <>
              <label className="flex items-center gap-1">
                <span className="sr-only">{t(lang, 'header.language')}</span>
                <select
                  data-testid="lang-select"
                  className={inputClassName}
                  value={lang}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v !== 'vi' && v !== 'en') return;
                    useSimStore.getState().setLang(v);
                    try {
                      window.localStorage.setItem(LANG_KEY, v);
                    } catch {
                      // Chỉ giữ trong phiên.
                    }
                  }}
                >
                  <option value="vi">Tiếng Việt</option>
                  <option value="en">English</option>
                </select>
              </label>
              <label className="flex items-center gap-1">
                <span className="sr-only">{t(lang, 'shell.theme.label')}</span>
                <select
                  data-testid="shell-theme-select"
                  className={inputClassName}
                  value={sim.theme}
                  onChange={(e) => {
                    const v = e.target.value as Theme;
                    useSimStore.getState().setTheme(v);
                    applyTheme(v, document);
                    saveTheme(v, window);
                  }}
                >
                  {THEMES.map((theme) => (
                    <option key={theme} value={theme}>
                      {t(
                        lang,
                        theme === 'light'
                          ? 'shell.theme.light'
                          : theme === 'dark'
                            ? 'shell.theme.dark'
                            : 'shell.theme.hmiCalm',
                      )}
                    </option>
                  ))}
                </select>
              </label>
              <Button variant="ghost"
                data-testid="shell-help-open"
                aria-label={t(lang, 'help.open')}
                title={t(lang, 'help.open')}
                onClick={() => { set({ helpOpen: true }); }}
              >
                <CircleHelp aria-hidden="true" size={20} />
                <span className="hidden sm:inline">{t(lang, 'help.title')}</span>
              </Button>
              <IconButton variant="ghost"
                data-testid="shell-inspector-toggle"
                aria-label={t(lang, 'shell.inspector.toggle')}
                title={t(lang, 'shell.inspector.toggle')}
                aria-expanded={shell.inspectorOpen}
                
                onClick={() => {
                  set({ inspectorOpen: !shell.inspectorOpen });
                }}
              >
                <PanelRight aria-hidden="true" size={20} />
              </IconButton>
              <IconButton variant="ghost"
                data-testid="shell-dock-toggle"
                aria-label={t(lang, 'shell.dock.toggle')}
                title={t(lang, 'shell.dock.toggle')}
                aria-expanded={shell.dockOpen}
                className="hidden lg:flex"
                onClick={() => {
                  set({ dockOpen: !shell.dockOpen });
                }}
              >
                <PanelBottom aria-hidden="true" size={20} />
              </IconButton>
            </>
          )}
        </div>
      </header>

      {sim.kiosk && (
        <div className="flex flex-wrap items-center gap-3 border-b border-line bg-panel px-4 py-1">
          <Button variant="ghost"
            data-testid="kiosk-fullscreen"
            
            onClick={props.onKioskFullscreen}
          >
            {t(lang, 'kiosk.fullscreen')}
          </Button>
          <Button variant="ghost"
            data-testid="kiosk-exit"
            
            onClick={props.onKioskExit}
          >
            {t(lang, 'kiosk.exit')}
          </Button>
          {!sim.wakeLockSupported && (
            <span data-testid="kiosk-wake-lock-note">{t(lang, 'kiosk.noWakeLock')}</span>
          )}
        </div>
      )}

      {props.simBar}

      <div className="flex min-h-0 flex-1">
        {!sim.kiosk && shell.drawerOpen && (
          <button
            type="button"
            aria-label={t(lang, 'shell.menu.close')}
            className="fixed inset-0 z-30 h-full w-full bg-scrim/40 lg:hidden"
            onClick={() => {
              set({ drawerOpen: false });
            }}
          />
        )}
        {!sim.kiosk && (
          <div
            ref={drawerRef}
            data-testid={shell.drawerOpen ? 'shell-drawer' : undefined}
            className={
              shell.drawerOpen
                ? 'fixed inset-y-0 left-0 z-40 w-72 max-w-[85vw] shrink-0 overflow-y-auto bg-panel-raised shadow-xl lg:static lg:w-60 lg:shadow-none'
                : 'hidden w-60 shrink-0 overflow-y-auto border-r border-line bg-panel lg:block'
            }
          >
            {shell.drawerOpen && (
              <IconButton variant="ghost"
                data-testid="shell-drawer-close"
                aria-label={t(lang, 'shell.menu.close')}
                title={t(lang, 'shell.menu.close')}
                className="lg:hidden"
                onClick={() => {
                  set({ drawerOpen: false });
                }}
              >
                <X aria-hidden="true" size={20} />
              </IconButton>
            )}
            {menuNav}
          </div>
        )}

        <main id="shell-main" className="min-w-0 flex-1 overflow-y-auto" data-testid="shell-main">
          <BaselineBanner
            lang={lang}
            projectId={projectId}
            pathname={pathname}
            navigate={(url) => {
              void router.navigate(url);
            }}
          />
          <AlarmBanner
            lang={lang}
            projectId={projectId}
            pathname={pathname}
            navigate={(url) => {
              void router.navigate(url);
            }}
          />
          {props.children}
        </main>

        {shell.inspectorOpen && !sim.kiosk && (
          <aside
            aria-label={t(lang, 'shell.inspector.title')}
            data-testid="shell-inspector"
            // Vùng cuộn phải focus được bằng bàn phím kể cả khi nội
            // dung inspector không có phần tử focus (axe
            // scrollable-region-focusable, gate hotfix Problems).
            tabIndex={0}
            className="hidden w-72 shrink-0 overflow-y-auto border-l border-line p-3 md:block"
          >
            <h2 className="font-bold">{t(lang, 'shell.inspector.title')}</h2>
            {shell.inspectorEntity !== null ? (
              <p data-testid="inspector-entity">
                {shell.inspectorEntity.kind}: {shell.inspectorEntity.label}
              </p>
            ) : (
              <p className="text-muted">{t(lang, 'shell.inspector.empty')}</p>
            )}
            <dl className="mt-3 space-y-1">
              <div>
                <dt className="inline font-semibold">{t(lang, 'shell.inspector.route')}: </dt>
                <dd className="inline">{pathname}</dd>
              </div>
              <div>
                <dt className="inline font-semibold">{t(lang, 'shell.inspector.module')}: </dt>
                <dd className="inline">{props.routeModuleId ?? '—'}</dd>
              </div>
              <div>
                <dt className="inline font-semibold">{t(lang, 'shell.inspector.project')}: </dt>
                <dd className="inline">{shell.projectName || projectId || '—'}</dd>
              </div>
              <div>
                <dt className="inline font-semibold">{t(lang, 'shell.dock.problems')}: </dt>
                <dd className="inline">
                  {counts.error} error · {counts.warning} warning
                </dd>
              </div>
              <div>
                <dt className="inline font-semibold">{t(lang, 'shell.dock.jobs')}: </dt>
                <dd className="inline">{activeJobCount(shell.jobs)}</dd>
              </div>
            </dl>
            <h3 className="mt-4 font-semibold">{t(lang, 'shell.inspector.vendors')}</h3>
            <ul>
              {props.vendorRegistry.vendors().map((vendor) => (
                <li key={vendor.id}>
                  {t(lang, vendor.title.key)}:{' '}
                  {[...vendor.importers, ...vendor.adapters, ...vendor.languages]
                    .map((cap) => t(lang, cap.title.key))
                    .join(' · ')}
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>

      {!sim.kiosk && <div className="hidden lg:block">{props.dock}</div>}

      <footer
        aria-label={t(lang, 'shell.status.label')}
        data-testid="shell-statusbar"
        className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-panel px-3 py-1 text-sm"
      >
        <span>
          {t(lang, 'shell.status.controller')}: {shell.sim?.state ?? '—'}
          {stale ? ` (${t(lang, 'shell.status.stale')})` : ''}
        </span>
        <span>
          {t(lang, 'shell.status.comms')}: {shell.commsGatewayCount ?? '—'}
        </span>
        <span data-testid="status-problems">
          {t(lang, 'shell.status.problems')}: {counts.error} error · {counts.warning} warning
        </span>
        <span>
          {t(lang, 'header.project')}: {shell.projectName || projectId || '—'}
        </span>
        <BaselineStatus lang={lang} projectId={projectId} pathname={pathname} />
        <span data-testid="status-version">
          {t(lang, 'shell.status.version')}: {shell.envVersion ?? '—'}
        </span>
        <span className="ml-auto">
          {shell.role ?? t(lang, 'shell.role.unknown')}
          {shell.viaLocalhost ? ` (${t(lang, 'shell.role.localhost')})` : ''}
        </span>
      </footer>

      {props.overlays}
    </div>
  );
}
