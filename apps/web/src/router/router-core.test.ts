// Test router lịch sử tự viết (P6.0.4 Q1=A): pattern/param/wildcard,
// specificity, buildPath, guard dirty, lazy lỗi/retry, back/forward.
import { describe, expect, it, vi } from 'vitest';
import {
  DirtyGuards,
  LazyLoader,
  Router,
  buildPath,
  focusRouteHeading,
  matchPattern,
  matchRoutes,
  normalizePathname,
  parseLocation,
  type HistoryAdapter,
} from './router-core.js';

describe('matchPattern', () => {
  it('khớp tĩnh + param', () => {
    expect(matchPattern('/p/:p/dashboard', '/p/hello-tags/dashboard')).toEqual({
      p: 'hello-tags',
    });
    expect(matchPattern('/p/:p/dashboard', '/p/hello-tags/data')).toBeNull();
    expect(matchPattern('/', '/')).toEqual({});
    expect(matchPattern('/env', '/env/')).toEqual({});
  });

  it('param giải mã URI, đoạn rỗng không khớp', () => {
    expect(matchPattern('/p/:p/dashboard', '/p/du%20an/dashboard')).toEqual({ p: 'du an' });
    expect(matchPattern('/p/:p/dashboard', '/p//dashboard')).toBeNull();
  });

  it('wildcard cuối khớp phần còn lại kể cả rỗng', () => {
    expect(matchPattern('/p/:p/data/*', '/p/x/data/io/list')).toEqual({
      p: 'x',
      '*': 'io/list',
    });
    expect(matchPattern('/p/:p/data/*', '/p/x/data')).toEqual({ p: 'x', '*': '' });
    expect(matchPattern('/p/:p/data/*', '/p/x/model')).toBeNull();
  });

  it('normalizePathname bỏ slash cuối, thêm slash đầu', () => {
    expect(normalizePathname('env/')).toBe('/env');
    expect(normalizePathname('')).toBe('/');
    expect(normalizePathname('/')).toBe('/');
  });
});

describe('matchRoutes specificity', () => {
  const routes = [
    { path: '/p/:p/verify/*' },
    { path: '/p/:p/verify/runs/:id' },
    { path: '/p/:p/verify/runs' },
    { path: '/p/:p/:section' },
  ];
  it('tĩnh thắng param thắng wildcard', () => {
    expect(matchRoutes(routes, '/p/x/verify/runs')?.route.path).toBe('/p/:p/verify/runs');
    expect(matchRoutes(routes, '/p/x/verify/runs/42')?.route.path).toBe('/p/:p/verify/runs/:id');
    expect(matchRoutes(routes, '/p/x/verify/khac/sau')?.route.path).toBe('/p/:p/verify/*');
    expect(matchRoutes(routes, '/khong/co')).toBeNull();
  });
});

describe('buildPath + parseLocation', () => {
  it('buildPath mã hóa param, thiếu param ném lỗi nêu tên', () => {
    expect(buildPath('/p/:p/dashboard', { p: 'du an' })).toBe('/p/du%20an/dashboard');
    expect(buildPath('/p/:p/data/*', { p: 'x', '*': 'io/list' })).toBe('/p/x/data/io/list');
    expect(() => buildPath('/p/:p/dashboard', {})).toThrow("thiếu param 'p'");
  });

  it('parseLocation tách pathname/search/hash/query', () => {
    const loc = parseLocation('/legacy/tags?kiosk=1#top');
    expect(loc.pathname).toBe('/legacy/tags');
    expect(loc.query.get('kiosk')).toBe('1');
    expect(loc.hash).toBe('#top');
  });
});

class FakeHistory implements HistoryAdapter {
  stack: string[];
  index = 0;
  listeners = new Set<() => void>();
  constructor(initial: string) {
    this.stack = [initial];
  }
  current(): string {
    return this.stack[this.index] as string;
  }
  push(url: string): void {
    this.stack = this.stack.slice(0, this.index + 1);
    this.stack.push(url);
    this.index += 1;
  }
  replace(url: string): void {
    this.stack[this.index] = url;
  }
  listen(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }
  back(): void {
    if (this.index > 0) this.index -= 1;
    for (const fn of this.listeners) fn();
  }
  forward(): void {
    if (this.index < this.stack.length - 1) this.index += 1;
    for (const fn of this.listeners) fn();
  }
}

const ROUTES = [{ path: '/' }, { path: '/p/:p/dashboard' }, { path: '/env' }];

describe('Router navigate/back/forward', () => {
  it('navigate push + match param; back/forward đồng bộ', async () => {
    const history = new FakeHistory('/');
    const router = new Router({ routes: ROUTES, history });
    expect(router.match?.route.path).toBe('/');
    await router.navigate('/p/hello-tags/dashboard');
    expect(router.match?.params).toEqual({ p: 'hello-tags' });
    await router.navigate('/env');
    history.back();
    expect(router.location.pathname).toBe('/p/hello-tags/dashboard');
    history.back();
    expect(router.location.pathname).toBe('/');
    history.forward();
    expect(router.location.pathname).toBe('/p/hello-tags/dashboard');
    router.dispose();
  });

  it('navigate cùng URL không push thêm; replace không thêm stack', async () => {
    const history = new FakeHistory('/');
    const router = new Router({ routes: ROUTES, history });
    await router.navigate('/');
    expect(history.stack).toHaveLength(1);
    await router.navigate('/env', { replace: true });
    expect(history.stack).toEqual(['/env']);
    router.dispose();
  });

  it('guard trả false → hủy điều hướng, URL không đổi', async () => {
    const history = new FakeHistory('/');
    const router = new Router({
      routes: ROUTES,
      history,
      guards: [({ to }) => to !== '/env'],
    });
    expect(await router.navigate('/env')).toBe(false);
    expect(router.location.pathname).toBe('/');
    expect(await router.navigate('/p/x/dashboard')).toBe(true);
    router.dispose();
  });

  it('dirty guard: dirty + từ chối confirm → ở lại; đồng ý → đi', async () => {
    const dirty = new DirtyGuards();
    let isDirty = true;
    dirty.register('editor', () => isDirty);
    const history = new FakeHistory('/');
    let confirmResult = false;
    const router = new Router({
      routes: ROUTES,
      history,
      dirtyGuards: dirty,
      confirmLeave: () => confirmResult,
    });
    expect(await router.navigate('/env')).toBe(false);
    confirmResult = true;
    expect(await router.navigate('/env')).toBe(true);
    isDirty = false;
    confirmResult = false;
    expect(await router.navigate('/')).toBe(true);
    router.dispose();
  });
});

describe('DirtyGuards', () => {
  it('hủy đăng ký thì hết dirty; confirm chỉ hỏi khi dirty', async () => {
    const dirty = new DirtyGuards();
    const off = dirty.register('a', () => true);
    const confirm = vi.fn(() => true);
    expect(dirty.anyDirty).toBe(true);
    expect(await dirty.canLeave(confirm)).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
    off();
    expect(dirty.anyDirty).toBe(false);
    expect(await dirty.canLeave(confirm)).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('confirm bất đồng bộ (ConfirmDialog): từ chối → ở lại; đồng ý → discardDirty gọi onDiscard đúng guard dirty', async () => {
    const dirty = new DirtyGuards();
    let plcDirty = true;
    const onDiscard = vi.fn(() => {
      plcDirty = false;
    });
    dirty.register('plc', () => plcDirty, onDiscard);
    const cleanDiscard = vi.fn();
    dirty.register('clean', () => false, cleanDiscard);
    const history = new FakeHistory('/');
    let answer = false;
    const router = new Router({
      routes: ROUTES,
      history,
      dirtyGuards: dirty,
      confirmLeave: () => Promise.resolve(answer),
    });
    expect(await router.navigate('/env')).toBe(false);
    expect(router.location.pathname).toBe('/');
    expect(onDiscard).not.toHaveBeenCalled();
    expect(plcDirty).toBe(true);
    answer = true;
    expect(await router.navigate('/env')).toBe(true);
    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(cleanDiscard).not.toHaveBeenCalled();
    expect(plcDirty).toBe(false);
    router.dispose();
  });
});

describe('LazyLoader', () => {
  it('nạp thành công + cache (loader chạy một lần)', async () => {
    const loader = vi.fn(() => Promise.resolve({ default: 'view' }));
    const lazy = new LazyLoader(loader);
    expect(lazy.state.status).toBe('idle');
    await expect(lazy.load()).resolves.toEqual({ default: 'view' });
    await lazy.load();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(lazy.state.status).toBe('ready');
  });

  it('lỗi nạp → trạng thái error tường minh, retry nạp lại được', async () => {
    let attempt = 0;
    const lazy = new LazyLoader(() => {
      attempt += 1;
      return attempt === 1
        ? Promise.reject(new Error('chunk 404'))
        : Promise.resolve({ default: 'ok' });
    });
    await expect(lazy.load()).rejects.toThrow('chunk 404');
    expect(lazy.state).toMatchObject({ status: 'error' });
    await expect(lazy.retry()).resolves.toEqual({ default: 'ok' });
    expect(lazy.state.status).toBe('ready');
  });
});

describe('focusRouteHeading', () => {
  it('focus phần tử [data-route-focus], không có → false', () => {
    const el = { attrs: new Map<string, string>(), focused: false } as unknown as HTMLElement & {
      attrs: Map<string, string>;
      focused: boolean;
    };
    el.hasAttribute = (n: string) => el.attrs.has(n);
    el.setAttribute = (n: string, v: string) => {
      el.attrs.set(n, v);
    };
    el.focus = () => {
      el.focused = true;
    };
    el.closest = () => null;
    const doc = { querySelectorAll: () => [el] } as unknown as Document;
    expect(focusRouteHeading(doc)).toBe(true);
    expect(el.focused).toBe(true);
    expect(el.attrs.get('tabindex')).toBe('-1');
    const empty = { querySelectorAll: () => [] } as unknown as Document;
    expect(focusRouteHeading(empty)).toBe(false);
    // OQ-709: tiêu đề skeleton aria-busy không nhận focus.
    const busy = {
      attrs: new Map<string, string>(),
      focused: false,
      hasAttribute: (n: string) => busy.attrs.has(n),
      setAttribute: (n: string, v: string) => { busy.attrs.set(n, v); },
      focus: () => { busy.focused = true; },
      closest: () => ({}) as Element,
    };
    const busyDoc = { querySelectorAll: () => [busy] } as unknown as Document;
    expect(focusRouteHeading(busyDoc)).toBe(false);
    expect(busy.focused).toBe(false);
  });
});
