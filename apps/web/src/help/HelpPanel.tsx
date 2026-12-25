// Panel Help trượt phải theo ngữ cảnh màn hiện tại — @vcs/web (P6.7.0 lớp 1).
// Mở bằng nút Trợ giúp hoặc phím ?; Esc đóng, trả tiêu điểm về nút mở;
// tìm kiếm trong panel; liên kết trang Help đầy đủ.
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { t, type Lang } from '../i18n/index.js';
import { useShellStore } from '../shell/shell-store.js';
import { Button, IconButton } from '../ui/Button.js';
import { inputClassName } from '../ui/Field.js';
import { loadHelpContent } from './content.js';
import {
  HELP_TOPICS,
  helpFocusRestore,
  resolveHelpRoute,
  searchHelp,
  topicForPath,
  type HelpContent,
} from './help-core.js';
import { HelpTopicView } from './HelpTopicView.js';

export function HelpPanel({
  lang,
  pathname,
  navigate,
}: {
  lang: Lang;
  pathname: string;
  navigate: (url: string) => void;
}) {
  const open = useShellStore((s) => s.helpOpen);
  const [content, setContent] = useState<HelpContent>({});
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement;
    setSelectedId(topicForPath(HELP_TOPICS, pathname)?.id ?? 'overview');
    setQuery('');
    let alive = true;
    setLoadFailed(false);
    void loadHelpContent(lang)
      .then((c) => {
        if (alive) setContent(c);
      })
      .catch(() => {
        if (alive) setLoadFailed(true);
      });
    searchRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') useShellStore.getState().set({ helpOpen: false });
    };
    document.addEventListener('keydown', onKey);
    return () => {
      alive = false;
      document.removeEventListener('keydown', onKey);
      // OQ-691: mở bằng phím ? khi focus ở body thì opener là body —
      // trả tiêu điểm về nút Trợ giúp thay vì body; opener thật còn
      // trong DOM thì trả về đúng opener.
      const opener = openerRef.current;
      if (
        opener instanceof HTMLElement &&
        helpFocusRestore({ tagName: opener.tagName, isConnected: opener.isConnected }) ===
          'opener'
      ) {
        opener.focus();
      } else {
        document.querySelector<HTMLElement>('[data-testid="shell-help-open"]')?.focus();
      }
    };
  }, [open, lang, pathname]);

  if (!open) return null;
  const hits = searchHelp(HELP_TOPICS, content, query);
  const selected = HELP_TOPICS.find((x) => x.id === selectedId) ?? HELP_TOPICS[0];
  const projectId = /^\/p\/([^/]+)/.exec(pathname)?.[1];
  const navigateRoute = (pattern: string) => {
    const url = resolveHelpRoute(pattern, projectId ?? null);
    if (url === null) {
      navigate(`/help?topic=${selected?.id ?? 'overview'}`);
    } else {
      navigate(url);
    }
    useShellStore.getState().set({ helpOpen: false });
  };
  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={t(lang, 'help.title')}
      data-testid="help-panel"
      className="fixed inset-y-0 end-0 z-50 flex w-full max-w-md flex-col border-s border-line bg-panel-raised shadow-xl"
    >
      <div className="flex items-center gap-2 border-b border-line p-3">
        <h2 className="flex-1 text-base font-bold">{t(lang, 'help.title')}</h2>
        <IconButton
          aria-label={t(lang, 'help.close')}
          title={t(lang, 'help.close')}
          data-testid="help-panel-close"
          onClick={() => { useShellStore.getState().set({ helpOpen: false }); }}
        >
          <X aria-hidden className="h-5 w-5" />
        </IconButton>
      </div>
      <div className="border-b border-line p-3">
        <label className="sr-only" htmlFor="help-panel-search">
          {t(lang, 'help.searchLabel')}
        </label>
        <input
          id="help-panel-search"
          ref={searchRef}
          data-testid="help-panel-search"
          className={inputClassName}
          placeholder={t(lang, 'help.searchPlaceholder')}
          value={query}
          onChange={(e) => { setQuery(e.target.value); }}
        />
        {query.trim() !== '' && (
          <ul className="mt-2 max-h-48 overflow-auto" data-testid="help-panel-results">
            {hits.length === 0 && <li className="text-sm">{t(lang, 'help.noResults')}</li>}
            {hits.map(({ topic }) => (
              <li key={topic.id}>
                <Button
                  variant="ghost"
                  className="w-full justify-start text-left"
                  data-testid={`help-result-${topic.id}`}
                  onClick={() => { setSelectedId(topic.id); }}
                >
                  {content[topic.id]?.title ?? topic.id}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex-1 overflow-auto p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
          {t(lang, 'help.currentScreen')}: {pathname}
        </p>
        {loadFailed && (
          <p role="alert" data-testid="help-load-error" className="mb-2 text-sm font-semibold text-notice-error-fg">
            {t(lang, 'help.loadError')}
          </p>
        )}
        {selected !== undefined && !loadFailed && (
          <HelpTopicView
            topic={selected}
            content={content}
            lang={lang}
            onSelectTopic={setSelectedId}
            onNavigateRoute={navigateRoute}
          />
        )}
      </div>
      <div className="border-t border-line p-3">
        <Button
          variant="primary"
          className="w-full"
          data-testid="help-open-full"
          onClick={() => {
            navigate(`/help?topic=${selected?.id ?? 'overview'}`);
            useShellStore.getState().set({ helpOpen: false });
          }}
        >
          {t(lang, 'help.openFullPage')}
        </Button>
      </div>
    </div>
  );
}
