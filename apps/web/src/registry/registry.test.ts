// Test module/vendor registry (P6.0.4 §3.5): trùng id/route, menu theo
// 4 vai, guard route, command/search/problems/inspector providers,
// vendor Siemens mẫu + route Phụ lục A đầy đủ.
import { describe, expect, it } from 'vitest';
import { matchRoutes } from '../router/router-core.js';
import { createModuleRegistry, createVendorRegistry } from '../modules/index.js';
import {
  ModuleRegistry,
  VendorRegistry,
  canAccess,
  i18nText,
  type WorkspaceModule,
} from './registry.js';

function mod(partial: Partial<WorkspaceModule> & { id: string }): WorkspaceModule {
  return {
    title: i18nText('module.data'),
    icon: 'data',
    group: 'design',
    order: 1,
    routes: [{ path: `/${partial.id}`, title: i18nText('module.data') }],
    ...partial,
  };
}

describe('ModuleRegistry đăng ký', () => {
  it('trùng id module → ném lỗi nêu id', () => {
    const r = new ModuleRegistry();
    r.registerModule(mod({ id: 'data' }));
    expect(() => {
      r.registerModule(mod({ id: 'data' }));
    }).toThrow("trùng id module 'data'");
  });

  it('trùng route giữa hai module → ném lỗi nêu route + module', () => {
    const r = new ModuleRegistry();
    r.registerModule(mod({ id: 'a', routes: [{ path: '/x', title: i18nText('module.data') }] }));
    expect(() => {
      r.registerModule(mod({ id: 'b', routes: [{ path: '/x', title: i18nText('module.data') }] }));
    }).toThrow("route '/x'");
  });

  it('modules sắp theo order; routes gắn moduleId', () => {
    const r = new ModuleRegistry();
    r.registerModule(mod({ id: 'b', order: 2 }));
    r.registerModule(mod({ id: 'a', order: 1 }));
    expect(r.modules().map((m) => m.id)).toEqual(['a', 'b']);
    expect(r.routes()[0]?.moduleId).toBe('a');
  });
});

describe('canAccess + menu 4 vai', () => {
  const registry = createModuleRegistry();
  const caps = new Set<string>();
  const menuIds = (role: Parameters<typeof registry.menuModules>[0]): string[] =>
    registry.menuModules(role, caps).map((m) => m.id);

  it('engineer thấy mọi module menu (kể cả settings/libraries)', () => {
    const ids = menuIds('engineer');
    expect(ids).toContain('settings');
    expect(ids).toContain('libraries');
    expect(ids).toContain('fat');
    expect(ids).toContain('train'); // P6.4.6 training engine panel thật
  });

  it('witness: không settings, có libraries xem đầy đủ (P6.5.1 Q3) + fat/verify/reports', () => {
    const ids = menuIds('witness');
    expect(ids).not.toContain('settings');
    expect(ids).toContain('libraries');
    expect(ids).toContain('fat');
    expect(ids).toContain('verify');
  });

  it('instructor: có fat xem giới hạn (P6.3.7 Q3), không settings, có run/data/verify', () => {
    const ids = menuIds('instructor');
    expect(ids).toContain('fat');
    expect(ids).toContain('verify');
    expect(ids).not.toContain('settings');
    expect(ids).toContain('libraries'); // P6.5.1 Q3: instructor xem pack
    expect(ids).toContain('run');
  });

  it('trainee: hmi/libraries/twin/train/legacy/help (P6.6.1 twin read-only mọi vai + P6.5.1 chỉ pack đã bật)', () => {
    expect(menuIds('trainee')).toEqual([
      'hmi',
      'libraries',
      'twin',
      'train',
      'legacy',
      'help',
    ]);
    expect(menuIds('witness')).toContain('twin');
    expect(menuIds('instructor')).toContain('twin');
  });

  it('role chưa biết (null) → module có requires bị ẩn, canAccess pending', () => {
    expect(menuIds(null)).toEqual(['hmi', 'legacy', 'help']);
    expect(canAccess({ roles: ['engineer'] }, null, caps)).toEqual({
      ok: false,
      reason: 'pending',
    });
    expect(canAccess({ roles: ['engineer'] }, 'witness', caps)).toEqual({
      ok: false,
      reason: 'role',
    });
    expect(canAccess({ capabilities: ['twin'] }, 'engineer', caps)).toEqual({
      ok: false,
      reason: 'capability',
    });
    expect(canAccess(undefined, null, caps)).toEqual({ ok: true });
  });

  it('routeAccess: witness vào /settings bị role, engineer qua', () => {
    const route = registry.routes().find((r) => r.path === '/settings');
    expect(route).toBeDefined();
    if (route === undefined) return;
    expect(registry.routeAccess(route, 'witness', caps)).toEqual({
      ok: false,
      reason: 'role',
    });
    expect(registry.routeAccess(route, 'engineer', caps)).toEqual({ ok: true });
  });
});

describe('providers: commands/search/problems/inspectors', () => {
  it('lọc theo vai + gom từ mọi module', () => {
    const r = new ModuleRegistry();
    r.registerModule(
      mod({
        id: 'a',
        commands: [
          { id: 'a.open', title: i18nText('module.data'), run: () => undefined },
          {
            id: 'a.admin',
            title: i18nText('module.settings'),
            requires: { roles: ['engineer'] },
            run: () => undefined,
          },
        ],
        problemsProviders: [
          {
            id: 'a.problems',
            collect: () => [{ code: 'WA-E001', severity: 'error', message: 'x' }],
          },
        ],
        searchProviders: [{ id: 'a.search', search: (q) => [{ id: 'hit', title: q, url: '/a' }] }],
        inspectors: [{ id: 'a.insp', entityKind: 'tag', title: i18nText('module.data') }],
      }),
    );
    const caps = new Set<string>();
    expect(r.commands('witness', caps).map((c) => c.id)).toEqual(['a.open']);
    expect(r.commands('engineer', caps).map((c) => c.id)).toEqual(['a.open', 'a.admin']);
    expect(r.problems()).toHaveLength(1);
    expect(
      r.search('abc', { navigate: () => undefined, projectId: null }, 'engineer', caps),
    ).toEqual([{ id: 'hit', title: 'abc', url: '/a' }]);
    expect(r.inspectorsFor('tag')).toHaveLength(1);
    expect(r.inspectorsFor('equipment')).toHaveLength(0);
  });
});

describe('route Phụ lục A', () => {
  const routes = createModuleRegistry().routes();
  const paths = [
    '/',
    '/p/x/dashboard',
    '/p/x/data/sources',
    '/p/x/data/io',
    '/p/x/model/process',
    '/p/x/controller/adapters',
    '/p/x/run/watch',
    '/p/x/hmi/designer/main',
    '/p/x/hmi/runtime/main',
    '/p/x/verify/runs/42',
    '/p/x/fat/sessions/7',
    '/p/x/fat/witness/7',
    '/p/x/reports',
    '/p/x/libraries',
    '/p/x/twin/viewer',
    '/train/trainee/s1',
    '/env',
    '/settings',
    '/help',
    '/legacy/tags',
  ];
  it('mọi route Phụ lục A khớp; placeholder có phase, route thật có load (P6.0.5)', () => {
    for (const path of paths) {
      const m = matchRoutes(routes, path);
      expect(m, path).not.toBeNull();
      expect(m?.route.phase ?? m?.route.load, path).toBeTruthy();
    }
  });

  it('route lạ trong module khớp wildcard placeholder, ngoài module thì null', () => {
    expect(matchRoutes(routes, '/p/x/data/khong-co')?.route.path).toBe('/p/:p/data/*');
    expect(matchRoutes(routes, '/khong-he-co')).toBeNull();
  });
});

describe('VendorRegistry', () => {
  it('Siemens mẫu: importer/adapter/language đã có thật', () => {
    const vendors = createVendorRegistry();
    const siemens = vendors.vendor('siemens');
    expect(siemens?.importers.map((i) => i.id)).toEqual(['simaticml']);
    expect(siemens?.adapters.map((a) => a.id)).toEqual(['plcsim-advanced', 's7']);
    expect(siemens?.languages.map((l) => l.id)).toContain('scl');
  });

  it('trùng id vendor → ném lỗi', () => {
    const r = new VendorRegistry();
    const v = {
      id: 'x',
      title: i18nText('vendor.siemens'),
      importers: [],
      adapters: [],
      languages: [],
    };
    r.registerVendor(v);
    expect(() => {
      r.registerVendor(v);
    }).toThrow("trùng id vendor 'x'");
  });
});
