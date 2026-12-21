// Banner dirty toàn ứng dụng + trạng thái baseline thanh trạng thái
// — @vcs/web (M6 §9.9, P6.3.6 Q2): kiểm khi mở dự án/đổi route và
// định kỳ; trainee không gọi API (server 403). Bấm xem diff/tạo mới
// đi V10.
import { useEffect, useState } from 'react';
import { fetchBaselineDirty, type BaselineDirtyDto } from '../api/baselines.js';
import { t, type Lang } from '../i18n/index.js';
import { useShellStore } from './shell-store.js';

export function DirtyBanner({
  lang,
  dirty,
  onViewDiff,
  onCreate,
}: {
  lang: Lang;
  dirty: BaselineDirtyDto;
  onViewDiff?: () => void;
  onCreate?: () => void;
}) {
  if (dirty.state === 'clean') {
    return (
      <p data-testid="baseline-banner-clean" className="rounded border border-line bg-surface-2 px-3 py-2">
        {t(lang, 'verify.baselines.clean')} {dirty.baselineLabel ?? ''} ·{' '}
        {dirty.definitionHash.slice(0, 16)}…
      </p>
    );
  }
  if (dirty.state === 'noBaseline') {
    return (
      <p data-testid="baseline-banner-none" className="rounded border border-line bg-surface-2 px-3 py-2">
        {t(lang, 'verify.baselines.noBaseline')}
        {onCreate !== undefined && (
          <button type="button" className="ml-3 min-h-11 underline" onClick={onCreate}>
            {t(lang, 'verify.baselines.createNew')}
          </button>
        )}
      </p>
    );
  }
  const count = dirty.added.length + dirty.removed.length + dirty.changed.length;
  return (
    <div
      data-testid="baseline-banner-dirty"
      role="alert"
      className="rounded border border-line bg-surface-2 px-3 py-2"
    >
      <strong>
        {t(lang, 'verify.baselines.dirty')} {dirty.baselineLabel ?? ''}: {count}{' '}
        {t(lang, 'verify.baselines.dirtyFiles')}
      </strong>{' '}
      (+{dirty.added.length} −{dirty.removed.length} ~{dirty.changed.length})
      {onViewDiff !== undefined && (
        <button type="button" className="ml-3 min-h-11 underline" onClick={onViewDiff}>
          {t(lang, 'verify.baselines.viewDiff')}
        </button>
      )}
      {onCreate !== undefined && (
        <button type="button" className="ml-3 min-h-11 underline" onClick={onCreate}>
          {t(lang, 'verify.baselines.createNew')}
        </button>
      )}
      <ul className="mt-1 text-sm">
        {dirty.added.map((p) => (
          <li key={`a-${p}`}>+ {p}</li>
        ))}
        {dirty.removed.map((p) => (
          <li key={`r-${p}`}>− {p}</li>
        ))}
        {dirty.changed.map((p) => (
          <li key={`c-${p}`}>~ {p}</li>
        ))}
      </ul>
    </div>
  );
}

export function useBaselineDirty(projectId: string | null, pathname: string) {
  const role = useShellStore((s) => s.role);
  const [dirty, setDirty] = useState<BaselineDirtyDto | null>(null);
  useEffect(() => {
    if (projectId === null || role === 'trainee') {
      setDirty(null);
      return;
    }
    let cancelled = false;
    const load = (): void => {
      fetchBaselineDirty()
        .then((d) => {
          if (!cancelled) setDirty(d);
        })
        .catch(() => {
          if (!cancelled) setDirty(null);
        });
    };
    load();
    const timer = window.setInterval(load, 20_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [projectId, pathname, role]);
  return dirty;
}

export function BaselineBanner({
  lang,
  projectId,
  pathname,
  navigate,
}: {
  lang: Lang;
  projectId: string | null;
  pathname: string;
  navigate: (url: string) => void;
}) {
  const dirty = useBaselineDirty(projectId, pathname);
  if (dirty === null || dirty.state === 'clean' || projectId === null) return null;
  if (pathname.endsWith('/verify/baselines')) return null;
  return (
    <div className="px-4 pt-3">
      <DirtyBanner
        lang={lang}
        dirty={dirty}
        onViewDiff={() => { navigate(`/p/${projectId}/verify/baselines`); }}
        onCreate={() => { navigate(`/p/${projectId}/verify/baselines`); }}
      />
    </div>
  );
}

export function BaselineStatus({ lang, projectId, pathname }: {
  lang: Lang;
  projectId: string | null;
  pathname: string;
}) {
  const dirty = useBaselineDirty(projectId, pathname);
  const label =
    dirty === null
      ? '—'
      : dirty.state === 'noBaseline'
        ? t(lang, 'verify.baselines.noBaseline')
        : `${dirty.baselineLabel ?? '—'} (${dirty.state})`;
  return (
    <span data-testid="status-baseline">
      {t(lang, 'shell.status.baseline')}: {label}
    </span>
  );
}
