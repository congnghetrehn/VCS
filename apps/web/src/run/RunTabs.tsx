// Tab Run console — @vcs/web (M6 §8.1, P6.2.3): Tổng quan/Watch/
// Scope/Lỗi/Sự kiện/Ghi-Phát lại/Snapshot/Controller (P6.2.4 đủ 8).

import { t, type Lang } from '../i18n/index.js';
import { Button } from '../ui/Button.js';

export type RunTab = 'overview' | 'watch' | 'scope' | 'faults' | 'events' | 'recordings' | 'snapshots' | 'controller';

const TABS: Array<{ id: RunTab; labelKey: string }> = [
  { id: 'overview', labelKey: 'run.tabs.overview' },
  { id: 'watch', labelKey: 'run.tabs.watch' },
  { id: 'scope', labelKey: 'run.tabs.scope' },
  { id: 'faults', labelKey: 'run.tabs.faults' },
  { id: 'events', labelKey: 'run.tabs.events' },
  { id: 'recordings', labelKey: 'run.tabs.recordings' },
  { id: 'snapshots', labelKey: 'run.tabs.snapshots' },
  { id: 'controller', labelKey: 'run.tabs.controller' },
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
        <Button
          key={tab.id}
          variant={tab.id === active ? 'primary' : 'secondary'}
          data-testid={`run-tab-${tab.id}`}
          aria-current={tab.id === active ? 'page' : undefined}
          onClick={() => { navigate(`/p/${projectId}/run/${tab.id}`); }}
        >
          {t(lang, tab.labelKey)}
        </Button>
      ))}
    </nav>
  );
}
