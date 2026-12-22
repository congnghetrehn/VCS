// Hiển thị một chủ đề Help đủ 7 mục + ảnh + liên kết — @vcs/web (P6.7.0).
import { t, type Lang } from '../i18n/index.js';
import { Button } from '../ui/Button.js';
import { HELP_SCREENSHOTS } from './screenshots.js';
import type { HelpContent, HelpTopicMeta } from './help-core.js';

export function layerLabelKey(layer: HelpTopicMeta['layer']): string {
  return layer === 'overview'
    ? 'help.layer.overview'
    : layer === 'workflow'
      ? 'help.layer.workflow'
      : 'help.layer.contextual';
}

export function HelpTopicView({
  topic,
  content,
  lang,
  onSelectTopic,
  onNavigateRoute,
}: {
  topic: HelpTopicMeta;
  content: HelpContent;
  lang: Lang;
  onSelectTopic: (id: string) => void;
  onNavigateRoute: (pattern: string) => void;
}) {
  const c = content[topic.id];
  if (c === undefined) return <p>{t(lang, 'help.loading')}</p>;
  const shots = HELP_SCREENSHOTS.filter((s) => s.topicId === topic.id);
  const sections: [string, string[]][] = [
    [t(lang, 'help.steps'), c.steps],
    [t(lang, 'help.statuses'), c.statuses],
    [t(lang, 'help.errors'), c.errors],
    [t(lang, 'help.limits'), c.limits],
  ];
  return (
    <article data-testid={`help-topic-${topic.id}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">
        {t(lang, layerLabelKey(topic.layer))} ·{' '}
        {t(lang, `help.module.${topic.module}`)}
      </p>
      <h3 className="mt-1 text-lg font-bold">{c.title}</h3>
      <h4 className="mt-3 font-semibold">{t(lang, 'help.purpose')}</h4>
      <p className="text-sm">{c.purpose}</p>
      <h4 className="mt-3 font-semibold">{t(lang, 'help.when')}</h4>
      <p className="text-sm">{c.when}</p>
      {shots.map((shot) => (
        <figure key={shot.id} className="mt-3" data-testid={`help-shot-${shot.id}`}>
          <img
            src={shot.src}
            alt={lang === 'vi' ? shot.altVi : shot.altEn}
            loading="lazy"
            className="w-full rounded border border-line"
          />
          <figcaption className="mt-1 text-xs text-muted">
            <span className="font-semibold">{t(lang, 'help.screenshot')}:</span>
            <ol className="list-decimal ps-5">
              {(lang === 'vi' ? shot.captionsVi : shot.captionsEn).map((cap, i) => (
                <li key={i}>{cap}</li>
              ))}
            </ol>
          </figcaption>
        </figure>
      ))}
      {sections.map(([title, items]) => (
        <section key={title} className="mt-3">
          <h4 className="font-semibold">{title}</h4>
          <ol className="list-decimal ps-5 text-sm">
            {items.map((item, i) => (
              <li key={i} className="mt-1">{item}</li>
            ))}
          </ol>
        </section>
      ))}
      {topic.codes.length > 0 && (
        <p className="mt-3 text-sm">
          <span className="font-semibold">{t(lang, 'help.codes')}:</span>{' '}
          {topic.codes.map((code) => (
            <code key={code} className="me-2 rounded bg-panel px-1">{code}</code>
          ))}
        </p>
      )}
      {(topic.related.length > 0 || topic.relatedRoutes.length > 0) && (
        <div className="mt-3">
          <h4 className="font-semibold">{t(lang, 'help.related')}</h4>
          <div className="mt-1 flex flex-wrap gap-2">
            {topic.related.map((id) => (
              <Button key={id} variant="ghost" data-testid={`help-related-${id}`}
                onClick={() => { onSelectTopic(id); }}>
                {content[id]?.title ?? id}
              </Button>
            ))}
            {topic.relatedRoutes.map((route) => (
              <Button key={route} variant="secondary" data-testid={`help-route-${route}`}
                onClick={() => { onNavigateRoute(route); }}>
                {route}
              </Button>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}
