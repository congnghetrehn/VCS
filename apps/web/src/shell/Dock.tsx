// Dock dưới Problems/Event log/Jobs — @vcs/web (P6.0.4 §5.1).
// Thu/mở, tab có badge đếm; tablet không dock (Shell ẩn <lg).

import { ChevronDown, ChevronUp } from 'lucide-react';
import { t, type Lang } from '../i18n/index.js';
import { DiagnosticList } from '../ui/DiagnosticList.js';
import { JobPanel, JobToast } from '../ui/JobPanel.js';
import { shellClient } from './shell-connection.js';
import { problemCounts, useShellStore, type DockTab } from './shell-store.js';

export function Dock({ lang, onJump }: { lang: Lang; onJump?: (url: string) => void }) {
  const shell = useShellStore();
  const counts = problemCounts(shell.problems);
  const tabs: Array<{ id: DockTab; label: string; badge: number }> = [
    { id: 'problems', label: t(lang, 'shell.dock.problems'), badge: counts.error + counts.warning },
    { id: 'events', label: t(lang, 'shell.dock.events'), badge: shell.events.length },
    { id: 'jobs', label: t(lang, 'shell.dock.jobs'), badge: shell.jobs.length },
  ];
  return (
    <section
      aria-label={t(lang, 'shell.dock.label')}
      data-testid="shell-dock"
      className="border-t border-line bg-surface"
    >
      <div className="flex items-center gap-1 px-2">
        <div role="tablist" aria-label={t(lang, 'shell.dock.label')} className="flex items-center gap-1">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={shell.dockOpen && shell.dockTab === tab.id}
            data-testid={`dock-tab-${tab.id}`}
            className={`min-h-11 rounded px-3 ${
              shell.dockOpen && shell.dockTab === tab.id ? 'bg-surface-3 font-bold' : ''
            }`}
            onClick={() => {
              shell.set({ dockOpen: true, dockTab: tab.id });
            }}
          >
            {tab.label} ({tab.badge})
          </button>
        ))}
        </div>
        <button
          type="button"
          data-testid="dock-collapse"
          aria-label={t(lang, 'shell.dock.toggle')}
          aria-expanded={shell.dockOpen}
          className="ml-auto flex min-h-11 min-w-11 items-center justify-center rounded"
          onClick={() => {
            shell.set({ dockOpen: !shell.dockOpen });
          }}
        >
          {shell.dockOpen ? (
            <ChevronDown aria-hidden="true" size={18} />
          ) : (
            <ChevronUp aria-hidden="true" size={18} />
          )}
        </button>
      </div>
      {shell.dockOpen && (
        <div role="tabpanel" className="max-h-64 overflow-y-auto px-3 pb-3" data-testid="dock-panel">
          {shell.dockTab === 'problems' && (
            <DiagnosticList items={shell.problems} lang={lang} testId="dock-problems" projectId={shell.projectId} {...(onJump !== undefined ? { onJump } : {})} />
          )}
          {shell.dockTab === 'events' &&
            (shell.events.length === 0 ? (
              <p data-testid="dock-events-empty">{t(lang, 'shell.dock.eventsEmpty')}</p>
            ) : (
              <ul data-testid="dock-events" className="space-y-1">
                {[...shell.events].reverse().map((event, i) => (
                  <li key={`${String(event.atMs)}-${String(i)}`} className="flex flex-wrap gap-2">
                    <time className="text-muted">
                      {new Date(event.atMs).toLocaleTimeString()}
                    </time>
                    <strong>
                      {event.topic}/{event.type}
                    </strong>
                    <span>{event.summary}</span>
                  </li>
                ))}
              </ul>
            ))}
          {shell.dockTab === 'jobs' && (
            <JobPanel
              jobs={shell.jobs}
              lang={lang}
              onCancel={(id) => {
                void shellClient()
                  ?.command('jobs.cancel', { id })
                  .catch((err: unknown) => {
                    useShellStore.getState().set({
                      notice: err instanceof Error ? err.message : String(err),
                    });
                  });
              }}
            />
          )}
        </div>
      )}
      <JobToast jobs={shell.jobs} lang={lang} />
    </section>
  );
}
