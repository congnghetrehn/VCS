// Placeholder trung thực cho module chưa tới phase — @vcs/web
// (P6.0.4): nêu phase + việc tiếp + link legacy tương ứng, không dữ
// liệu giả. Thay bằng màn hình thật ở phase của module.

import { t, type Lang } from '../i18n/index.js';
import type { RouteEntry } from '../registry/registry.js';
import type { Router } from '../router/router-core.js';
import { Link } from '../router/router-react.js';
import { StatusBadge } from '../ui/StatusBadge.js';

export interface PlaceholderViewProps {
  router: Router<RouteEntry>;
  route: RouteEntry;
  lang: Lang;
  /** Phần đường dẫn sau module (wildcard/param) để người dùng biết vị trí. */
  subPath?: string | undefined;
}

export function PlaceholderView({ router, route, lang, subPath }: PlaceholderViewProps) {
  return (
    <section className="mx-auto max-w-2xl px-4 py-10" data-testid="shell-placeholder">
      <h1 data-route-focus className="text-xl font-bold">
        {t(lang, route.title.key)}
        {subPath !== undefined && subPath !== '' ? (
          <span className="text-muted"> / {subPath}</span>
        ) : null}
      </h1>
      <p className="mt-2">{t(lang, 'shell.placeholder.title')}</p>
      {route.phase !== undefined && (
        <p className="mt-2" data-testid="placeholder-phase">
          {t(lang, 'shell.placeholder.phase')}:{' '}
          <StatusBadge kind="info" lang={lang} label={route.phase} />
        </p>
      )}
      {route.next !== undefined && (
        <p className="mt-2">
          {t(lang, 'shell.placeholder.next')}: {t(lang, route.next.key)}
        </p>
      )}
      {route.legacyPath !== undefined && (
        <p className="mt-4">
          <Link router={router} to={route.legacyPath} className="text-accent underline">
            {t(lang, 'shell.placeholder.legacy')} ({route.legacyPath})
          </Link>
        </p>
      )}
    </section>
  );
}
