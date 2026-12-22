// Command palette Ctrl+K + trợ giúp phím tắt ? — @vcs/web (P6.0.4
// §5.1/§5.3): lệnh từ module registry (commands + route navigation +
// search providers) + lệnh shell (theme/lang/dock/token/help).

import { useEffect, useMemo, useRef, useState } from 'react';
import { t, type Lang } from '../i18n/index.js';
import type { ModuleRegistry, RouteEntry } from '../registry/registry.js';
import { buildPath, type Router } from '../router/router-core.js';
import { useSimStore } from '../store.js';
import { Kbd } from '../ui/Kbd.js';
import { buildMenu } from './menu.js';
import { useShellStore } from './shell-store.js';
import { THEMES, applyTheme, saveTheme } from './theme.js';

export interface PaletteItem {
  id: string;
  title: string;
  detail?: string;
  keywords: string;
  run: () => void;
}

/** Lọc palette theo chuỗi (tiêu đề + từ khóa), không phân biệt hoa/thường. */
export function filterPaletteItems(
  items: readonly PaletteItem[],
  query: string,
  limit = 30,
): PaletteItem[] {
  const q = query.trim().toLowerCase();
  const matched =
    q === ''
      ? [...items]
      : items.filter((item) =>
          `${item.title} ${item.keywords}`.toLowerCase().includes(q),
        );
  return matched.slice(0, limit);
}

export interface CommandPaletteProps {
  router: Router<RouteEntry>;
  registry: ModuleRegistry;
  lang: Lang;
  projectId: string | null;
}

export function CommandPalette({ router, registry, lang, projectId }: CommandPaletteProps) {
  const open = useShellStore((s) => s.paletteOpen);
  const role = useShellStore((s) => s.role);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const items = useMemo<PaletteItem[]>(() => {
    const shell = useShellStore.getState();
    const out: PaletteItem[] = [];
    const ctx = {
      navigate: (url: string) => {
        void router.navigate(url);
      },
      projectId,
    };
    // Lệnh đăng ký từ module.
    for (const cmd of registry.commands(role, new Set())) {
      out.push({
        id: `cmd:${cmd.id}`,
        title: t(lang, cmd.title.key),
        keywords: (cmd.keywords ?? []).join(' '),
        run: () => {
          cmd.run(ctx);
        },
      });
    }
    // Điều hướng module (menu) + route con theo dự án.
    for (const item of buildMenu(registry, role, new Set(), projectId, '')) {
      if (item.url === null) continue;
      const url = item.url;
      out.push({
        id: `menu:${item.moduleId}`,
        title: `${t(lang, 'shell.command.go')} ${t(lang, item.titleKey)}`,
        detail: url,
        keywords: item.moduleId,
        run: () => {
          void router.navigate(url);
        },
      });
    }
    for (const route of registry.routes()) {
      if (!route.path.includes(':p') || projectId === null) continue;
      if (route.path.includes('*') || route.path.includes(':id')) continue;
      if (!registry.routeAccess(route, role, new Set()).ok) continue;
      const url = buildPath(route.path, { p: projectId });
      out.push({
        id: `route:${route.path}`,
        title: `${t(lang, route.title.key)} — ${url}`,
        ...(route.phase !== undefined ? { detail: route.phase } : {}),
        keywords: `${route.moduleId} ${route.path}`,
        run: () => {
          void router.navigate(url);
        },
      });
    }
    // Search providers của module.
    if (query.trim() !== '') {
      for (const hit of registry.search(query, ctx, role, new Set())) {
        out.push({
          id: `search:${hit.id}`,
          title: hit.title,
          ...(hit.detail !== undefined ? { detail: hit.detail } : {}),
          keywords: query,
          run: () => {
            void router.navigate(hit.url);
          },
        });
      }
    }
    // Lệnh shell.
    out.push(
      {
        id: 'shell:theme',
        title: t(lang, 'shell.command.theme'),
        keywords: 'theme dark light hmi-calm',
        run: () => {
          const current = useSimStore.getState().theme;
          const next = THEMES[(THEMES.indexOf(current) + 1) % THEMES.length] ?? 'light';
          useSimStore.getState().setTheme(next);
          applyTheme(next, document);
          saveTheme(next, window);
        },
      },
      {
        id: 'shell:lang',
        title: t(lang, 'shell.command.lang'),
        keywords: 'language vi en',
        run: () => {
          useSimStore.getState().setLang(lang === 'vi' ? 'en' : 'vi');
        },
      },
      {
        id: 'shell:dock',
        title: t(lang, 'shell.command.dock'),
        keywords: 'problems events jobs dock',
        run: () => {
          shell.set({ dockOpen: !useShellStore.getState().dockOpen });
        },
      },
      {
        id: 'shell:token',
        title: t(lang, 'shell.command.token'),
        keywords: 'token role auth',
        run: () => {
          shell.set({ tokenDialogOpen: true });
        },
      },
      {
        id: 'shell:help',
        title: t(lang, 'shell.command.help'),
        keywords: 'help shortcut ?',
        run: () => {
          shell.set({ helpOpen: true });
        },
      },
    );
    return out;
  }, [registry, role, lang, projectId, router, query]);

  const shown = useMemo(() => filterPaletteItems(items, query), [items, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setHighlight(0);
      inputRef.current?.focus();
    }
  }, [open ]);

  if (!open) return null;
  const close = (): void => {
    useShellStore.getState().set({ paletteOpen: false });
  };
  const runItem = (item: PaletteItem): void => {
    close();
    item.run();
  };
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-scrim/40 p-4 pt-20"
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, 'shell.palette.label')}
      data-testid="command-palette"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="w-full max-w-xl rounded bg-surface p-3 text-ink shadow-xl">
        <input
          ref={inputRef}
          data-testid="palette-input"
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={
            shown[highlight] !== undefined ? `palette-item-${shown[highlight].id}` : undefined
          }
          className="min-h-11 w-full rounded border border-line bg-surface px-3"
          placeholder={t(lang, 'shell.palette.placeholder')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlight(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setHighlight((h) => Math.min(h + 1, Math.max(0, shown.length - 1)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHighlight((h) => Math.max(0, h - 1));
            } else if (e.key === 'Enter') {
              const item = shown[highlight];
              if (item !== undefined) runItem(item);
            } else if (e.key === 'Escape') {
              close();
            }
          }}
        />
        <ul id="palette-list" role="listbox" data-testid="palette-list" className="mt-2 max-h-80 overflow-y-auto">
          {shown.length === 0 ? (
            <li className="px-3 py-2 text-muted">{t(lang, 'shell.palette.empty')}</li>
          ) : (
            shown.map((item, i) => (
              <li
                key={item.id}
                id={`palette-item-${item.id}`}
                role="option"
                aria-selected={i === highlight}
                data-testid="palette-item"
                className={`flex min-h-11 cursor-pointer items-center gap-2 rounded px-3 ${
                  i === highlight ? 'bg-surface-3' : ''
                }`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  runItem(item);
                }}
              >
                <span>{item.title}</span>
                {item.detail !== undefined && (
                  <span className="ml-auto text-sm text-muted">{item.detail}</span>
                )}
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}

/** Hộp thoại phím tắt (phím ?). */
export function ShortcutHelp({ lang }: { lang: Lang }) {
  const open = useShellStore((s) => s.helpOpen);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') useShellStore.getState().set({ helpOpen: false });
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [open ]);
  if (!open) return null;
  const close = (): void => {
    useShellStore.getState().set({ helpOpen: false });
  };
  const rows: Array<{ keys: string; labelKey: string }> = [
    { keys: 'Ctrl+K', labelKey: 'shell.help.palette' },
    { keys: '?', labelKey: 'shell.help.help' },
    { keys: 'Esc', labelKey: 'shell.help.close' },
    { keys: 'Tab', labelKey: 'shell.help.menu' },
  ];
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcut-help-title"
      data-testid="shortcut-help"
      onKeyDown={(e) => {
        if (e.key === 'Escape') close();
      }}
    >
      <div className="w-full max-w-md rounded bg-surface p-4 text-ink shadow-xl">
        <h2 id="shortcut-help-title" className="text-lg font-bold">
          {t(lang, 'shell.help.title')}
        </h2>
        <ul className="mt-3 space-y-2">
          {rows.map((row) => (
            <li key={row.keys} className="flex items-center gap-3">
              <Kbd>{row.keys}</Kbd>
              <span>{t(lang, row.labelKey)}</span>
            </li>
          ))}
        </ul>
        <button
          type="button"
          data-testid="shortcut-help-close"
          className="mt-4 min-h-11 rounded bg-accent px-4 font-semibold text-accent-ink"
          onClick={close}
        >
          {t(lang, 'ui.help.close')}
        </button>
      </div>
    </div>
  );
}
