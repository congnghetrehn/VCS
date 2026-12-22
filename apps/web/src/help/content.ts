// Nạp lười nội dung Help theo ngôn ngữ — @vcs/web (P6.7.0).
// Nội dung dài không vào bundle shell; panel/trang Help import động.
import type { Lang } from '../i18n/index.js';
import type { HelpContent } from './help-core.js';

const cache = new Map<Lang, Promise<HelpContent>>();

export function loadHelpContent(lang: Lang): Promise<HelpContent> {
  const hit = cache.get(lang);
  if (hit !== undefined) return hit;
  const pending =
    lang === 'vi'
      ? import('./content-vi.js').then((m) => m.HELP_CONTENT_VI)
      : import('./content-en.js').then((m) => m.HELP_CONTENT_EN);
  cache.set(lang, pending);
  return pending;
}
