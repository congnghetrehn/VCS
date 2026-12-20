// Tab Run console — @vcs/web (M6 §8.1, P6.2.3): Tổng quan/Watch/
// Scope/Lỗi/Ghi-Phát lại (P6.2.4 thêm Lỗi; Sự kiện/Snapshot/
// Controller nối ở commit UI kế, chưa hiện giả).

import { t, type Lang } from '../i18n/index.js';

export type RunTab = 'overview' | 'watch' | 'scope' | 'faults' | 'events' | 'recordings' | 'snapshots' | 'controller';

const TABS: Array<{ id: RunTab; labelKey: string }> = [
  { id: 'overview', labelKey: 'run.tabs.overview' },
  { id: 'watch', labelKey: 'run.tabs.watch' },
  { id: 'scope', labelKey: 'run.tabs.scope' },
  { id: 'faults', labelKey: 'run.tabs.faults' },
  { id: 'recordings', labelKey: 'run.tabs.recordings' },
];

export function RunTabs({
  lang,
  projectId,
  active,
  navigate,
}: {
  lang: Lang;
  projectId: string | null;
  active: RunTab;
  navigate: (url: string) => void;
}) {
  if (projectId === null) return null;
  return (
    <nav aria-label="Run console" className="mt-3 flex flex-wrap gap-1">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          data-testid={`run-tab-${tab.id}`}
          aria-current={tab.id === active ? 'page' : undefined}
          className={
            tab.id === active
              ? 'min-h-11 rounded bg-accent px-3 font-semibold text-accent-ink'
              : 'min-h-11 rounded border border-line px-3'
          }
          onClick={() => { navigate(`/p/${projectId}/run/${tab.id}`); }}
        >
          {t(lang, tab.labelKey)}
        </button>
      ))}
    </nav>
  );
}
