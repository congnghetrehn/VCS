// Regression OQ-704 (P6.7.4 đợt 2): Ctrl+K tìm "C&E" phải ra ma trận
// C&E legacy (/p/:p/data/ce) với nhãn phân biệt Design review, và mọi
// legacy route có titleKey riêng + keywords (trước đây titleKey chung
// module.* + keywords moduleId/path nên ma trận không được index).
import { describe, expect, it } from 'vitest';
import { t } from '../i18n/index.js';
import { filterPaletteItems, routePaletteKeywords, type PaletteItem } from '../shell/CommandPalette.js';
import { createModuleRegistry } from './index.js';

function routeItems(lang: 'vi' | 'en'): PaletteItem[] {
  const registry = createModuleRegistry();
  return registry
    .routes()
    .filter((r) => r.path.includes(':p') && !r.path.includes('*') && !r.path.includes(':id'))
    .map((route) => ({
      id: `route:${route.path}`,
      title: `${t(lang, route.title.key)} — ${route.path.replace(':p', 'crusher-sequence')}`,
      keywords: routePaletteKeywords(route, t(lang, route.title.key)),
      run: () => undefined,
    }));
}

describe('OQ-704 palette route legacy', () => {
  it('tìm "C&E" ra ma trận legacy kèm nhãn phân biệt Design review (vi + en)', () => {
    for (const lang of ['vi', 'en'] as const) {
      const hits = filterPaletteItems(routeItems(lang), 'C&E');
      const ce = hits.find((h) => h.id === 'route:/p/:p/data/ce');
      expect(ce, lang).toBeDefined();
      expect(ce?.title).toContain(lang === 'vi' ? 'Ma trận C&E' : 'C&E matrix');
      const review = hits.find((h) => h.id === 'route:/p/:p/data/design-review');
      expect(review, lang).toBeDefined();
      expect(review?.title).not.toBe(ce?.title);
    }
  });

  it('tìm "ma tran"/"cause effect" cũng ra ma trận C&E', () => {
    const items = routeItems('vi');
    for (const q of ['ma tran', 'cause effect']) {
      expect(filterPaletteItems(items, q).map((h) => h.id)).toContain('route:/p/:p/data/ce');
    }
  });

  it('mọi legacy route có titleKey riêng legacy.route.* + keywords', () => {
    const registry = createModuleRegistry();
    const legacy = registry.routes().filter((r) => r.title.key.startsWith('legacy.route.'));
    expect(legacy.map((r) => r.path).sort()).toEqual([
      '/p/:p/controller/adapters',
      '/p/:p/controller/code',
      '/p/:p/controller/import',
      '/p/:p/data/ce',
      '/p/:p/data/import',
      '/p/:p/data/io',
      '/p/:p/model/equipment',
      '/p/:p/verify/test-center',
    ]);
    for (const route of legacy) {
      expect(route.keywords?.length ?? 0).toBeGreaterThan(0);
      expect(t('vi', route.title.key)).not.toBe(route.title.key);
      expect(t('en', route.title.key)).not.toBe(route.title.key);
    }
  });
});
