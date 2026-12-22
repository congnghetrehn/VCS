// Trang Help đầy đủ — @vcs/web (P6.7.0 lớp 2 workflow + lớp 3 overview).
// Tìm kiếm theo từ khóa/module/mã chẩn đoán; mở chủ đề qua ?topic=<id>
// hoặc ?code=<mã chẩn đoán> từ thông báo lỗi.
import { useEffect, useMemo, useState } from 'react';
import { t } from '../i18n/index.js';
import type { RouteViewProps } from '../registry/registry.js';
import { Button } from '../ui/Button.js';
import { inputClassName } from '../ui/Field.js';
import { loadHelpContent } from './content.js';
import {
  HELP_TOPICS,
  resolveHelpRoute,
  searchHelp,
  type HelpContent,
  type HelpLayer,
} from './help-core.js';
import { HelpTopicView, layerLabelKey } from './HelpTopicView.js';

const MODULES = ['shell', 'data', 'run', 'verify', 'fat', 'reports', 'intake'];
const LAYERS: HelpLayer[] = ['overview', 'workflow', 'contextual'];

export default function HelpView({ lang, navigate, projectId }: RouteViewProps) {
  const [content, setContent] = useState<HelpContent>({});
  const [query, setQuery] = useState('');
  const [layer, setLayer] = useState<HelpLayer | 'all'>('all');
  const [loadFailed, setLoadFailed] = useState(false);
  const [selectedId, setSelectedId] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    const topic = params.get('topic');
    if (topic !== null && HELP_TOPICS.some((x) => x.id === topic)) return topic;
    const code = params.get('code');
    if (code !== null) {
      const hit = HELP_TOPICS.find((x) => x.codes.includes(code));
      if (hit !== undefined) return hit.id;
    }
    return 'overview';
  });

  useEffect(() => {
    let alive = true;
    setLoadFailed(false);
    void loadHelpContent(lang)
      .then((c) => {
        if (alive) setContent(c);
      })
      .catch(() => {
        if (alive) setLoadFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [lang]);

  const hits = useMemo(() => {
    const all = searchHelp(HELP_TOPICS, content, query);
    return layer === 'all' ? all : all.filter((h) => h.topic.layer === layer);
  }, [content, query, layer]);
  const selected = HELP_TOPICS.find((x) => x.id === selectedId) ?? HELP_TOPICS[0];

  const select = (id: string) => {
    setSelectedId(id);
    window.history.replaceState(null, '', `/help?topic=${id}`);
  };
  const navigateRoute = (pattern: string) => {
    const url = resolveHelpRoute(pattern, projectId);
    if (url === null) {
      select(selected?.id ?? 'overview');
      return;
    }
    navigate(url);
  };

  return (
    <section className="mx-auto max-w-6xl px-4 py-6" data-testid="help-page">
      <h1 data-route-focus className="text-xl font-bold">{t(lang, 'help.title')}</h1>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="help-search">{t(lang, 'help.searchLabel')}</label>
        <input
          id="help-search"
          data-testid="help-search"
          className={`${inputClassName} min-w-64 flex-1`}
          placeholder={t(lang, 'help.searchPlaceholder')}
          value={query}
          onChange={(e) => { setQuery(e.target.value); }}
        />
        <Button
          variant={layer === 'all' ? 'primary' : 'secondary'}
          aria-pressed={layer === 'all'}
          data-testid="help-layer-all"
          onClick={() => { setLayer('all'); }}
        >
          {t(lang, 'help.allTopics')}
        </Button>
        {LAYERS.map((l) => (
          <Button
            key={l}
            variant={layer === l ? 'primary' : 'secondary'}
            aria-pressed={layer === l}
            data-testid={`help-layer-${l}`}
            onClick={() => { setLayer(l); }}
          >
            {t(lang, layerLabelKey(l))}
          </Button>
        ))}
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-[minmax(220px,320px)_1fr]">
        <nav aria-label={t(lang, 'help.allTopics')} data-testid="help-topic-list">
          {hits.length === 0 && <p className="text-sm">{t(lang, 'help.noResults')}</p>}
          {MODULES.map((mod) => {
            const inModule = hits.filter((h) => h.topic.module === mod);
            if (inModule.length === 0) return null;
            return (
              <div key={mod} className="mb-3">
                <h2 className="text-sm font-bold">{t(lang, `help.module.${mod}`)}</h2>
                <ul>
                  {inModule.map(({ topic }) => (
                    <li key={topic.id}>
                      <Button
                        variant={topic.id === selectedId ? 'primary' : 'ghost'}
                        className="w-full justify-start text-left"
                        data-testid={`help-topic-link-${topic.id}`}
                        aria-current={topic.id === selectedId ? 'page' : undefined}
                        onClick={() => { select(topic.id); }}
                      >
                        {content[topic.id]?.title ?? topic.id}
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </nav>
        <div className="rounded border border-line bg-panel p-4">
          {loadFailed ? (
            <p role="alert" data-testid="help-load-error" className="text-sm font-semibold text-notice-error-fg">
              {t(lang, 'help.loadError')}
            </p>
          ) : selected !== undefined && (
            <HelpTopicView
              topic={selected}
              content={content}
              lang={lang}
              onSelectTopic={select}
              onNavigateRoute={navigateRoute}
            />
          )}
        </div>
      </div>
    </section>
  );
}
