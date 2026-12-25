// Test ánh xạ legacy ↔ route mới (P6.0.5 Q3).
import { describe, expect, it } from 'vitest';
import { LEGACY_ROUTE_SUFFIX, legacyViewForRoutePath, legacyViewRoute } from './legacy-routes.js';

describe('legacy routes', () => {
  it('9 view map đúng route brief', () => {
    expect(LEGACY_ROUTE_SUFFIX).toEqual({
      tags: 'data/io',
      import: 'data/import',
      plant: 'model/equipment',
      plc: 'controller/code',
      tia: 'controller/import',
      comms: 'controller/adapters',
      test: 'verify/test-center',
      ce: 'data/ce',
      hmi: 'hmi/screens',
    });
  });
  it('route pattern → view và ngược lại', () => {
    expect(legacyViewForRoutePath('/p/:p/data/io')).toBe('tags');
    expect(legacyViewForRoutePath('/p/:p/verify/test-center')).toBe('test');
    expect(legacyViewForRoutePath('/p/:p/verify/tests')).toBeNull();
    expect(legacyViewForRoutePath('/p/:p/run/overview')).toBeNull();
    expect(legacyViewRoute('ce', 'hello-tags')).toBe('/p/hello-tags/data/ce');
  });
});

describe('legacy routes bổ sung', () => {
  it('mọi view round-trip route pattern → view', () => {
    for (const [view, suffix] of Object.entries(LEGACY_ROUTE_SUFFIX)) {
      expect(legacyViewForRoutePath(`/p/:p/${suffix}`)).toBe(view);
    }
  });
  it('route lạ/wildcard → null', () => {
    expect(legacyViewForRoutePath('/p/:p/data/*')).toBeNull();
    expect(legacyViewForRoutePath('/')).toBeNull();
  });
});
