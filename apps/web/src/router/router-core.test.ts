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
  type HistoryEntryState,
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
  stack: { url: string; state: HistoryEntryState | null }[];
  index = 0;
  listeners = new Set<(state: unknown) => void>();
  constructor(initial: string, state: HistoryEntryState | null = null) {
    this.stack = [{ url: initial, state }];
  }
  current(): string {
    return (this.stack[this.index] as { url: string }).url;
  }
  state(): unknown {
    return (this.stack[this.index] as { state: HistoryEntryState | null }).state;
  }
  urls(): string[] {
    return this.stack.map((e) => e.url);
  }
  push(url: string, state: HistoryEntryState): void {
    this.stack = this.stack.slice(0, this.index + 1);
    this.stack.push({ url, state });
    this.index += 1;
  }
  replace(url: string, state: HistoryEntryState): void {
    this.stack[this.index] = { url, state };
  }
  listen(fn: (state: unknown) => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }
  go(delta: number): void {
    const next = this.index + delta;
    if (next < 0 || next >= this.stack.length) return;
    this.index = next;
    const state = this.state();
    // popstate trình duyệt bắn bất đồng bộ sau khi URL đã đổi.
    queueMicrotask(() => {
      for (const fn of this.listeners) fn(state);
    });
  }
  back(): void {
    this.go(-1);
  }
  forward(): void {
    this.go(1);
  }
}

/** Chờ chuỗi popstate bất đồng bộ (kể cả đi qua entry đệm) lắng xuống. */
async function tick(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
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
    await tick();
    expect(router.location.pathname).toBe('/p/hello-tags/dashboard');
    history.back();
    await tick();
    expect(router.location.pathname).toBe('/');
    history.forward();
    await tick();
    expect(router.location.pathname).toBe('/p/hello-tags/dashboard');
    router.dispose();
  });

  it('navigate cùng URL không push thêm; replace không thêm stack', async () => {
    const history = new FakeHistory('/');
    const router = new Router({ routes: ROUTES, history });
    await router.navigate('/');
    expect(history.stack).toHaveLength(1);
    await router.navigate('/env', { replace: true });
    expect(history.urls()).toEqual(['/env']);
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

describe('Router popstate dirty guard — history sentinel (OQ-713/P6.7.7)', () => {
  function setup(answer: { value: boolean }) {
    const dirty = new DirtyGuards();
    const flags = { a: false, b: false };
    const onDiscard = vi.fn(() => {
      flags.a = false;
    });
    dirty.register('editor-a', () => flags.a, onDiscard);
    dirty.register('editor-b', () => flags.b);
    const history = new FakeHistory('/');
    const confirm = vi.fn(() => Promise.resolve(answer.value));
    const router = new Router({
      routes: ROUTES,
      history,
      dirtyGuards: dirty,
      confirmLeave: confirm,
    });
    const setDirty = (a: boolean, b = false): void => {
      flags.a = a;
      flags.b = b;
      dirty.notifyChanged();
    };
    return { dirty, flags, onDiscard, history, confirm, router, setDirty };
  }

  it('ca 1+2: Back dirty hỏi, Ở lại giữ URL+dirty và hỏi lại, Bỏ thay đổi đi đúng trang trước', async () => {
    const answer = { value: false };
    const { history, confirm, router, setDirty, flags, onDiscard } = setup(answer);
    await router.navigate('/env');
    setDirty(true);
    // Arm: entry đệm cùng URL.
    expect(history.urls()).toEqual(['/', '/env', '/env']);
    history.back();
    await tick();
    expect(confirm).toHaveBeenCalledTimes(1);
    // Ở lại: vẫn /env, vẫn dirty, đệm mới đã arm lại.
    expect(router.location.pathname).toBe('/env');
    expect(flags.a).toBe(true);
    expect(history.urls()).toEqual(['/', '/env', '/env']);
    expect(history.index).toBe(2);
    // Back lần nữa hỏi lại; Bỏ thay đổi → trang trước, onDiscard chạy.
    answer.value = true;
    history.back();
    await tick();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(router.location.pathname).toBe('/');
    // Forward sau Bỏ thay đổi: về /env sạch, không kẹt ở đệm.
    history.forward();
    await tick();
    expect(router.location.pathname).toBe('/env');
    history.forward();
    await tick();
    expect(router.location.pathname).toBe('/env');
    history.back();
    await tick();
    expect(router.location.pathname).toBe('/');
    router.dispose();
  });

  it('ca 3+4: Back sạch không chặn; Forward sau Ở lại không kẹt', async () => {
    const answer = { value: false };
    const { history, confirm, router, setDirty } = setup(answer);
    await router.navigate('/env');
    history.back();
    await tick();
    expect(confirm).not.toHaveBeenCalled();
    expect(router.location.pathname).toBe('/');
    history.forward();
    await tick();
    expect(router.location.pathname).toBe('/env');
    // Dirty → Back → Ở lại → Forward không đi đâu nhưng không kẹt:
    // Back vẫn hỏi được.
    setDirty(true);
    history.back();
    await tick();
    expect(confirm).toHaveBeenCalledTimes(1);
    history.forward();
    await tick();
    expect(router.location.pathname).toBe('/env');
    history.back();
    await tick();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(router.location.pathname).toBe('/env');
    router.dispose();
  });

  it('ca 5: deep-link không sinh entry đệm; Apply hết dirty Back một lần bấm tới trang trước', async () => {
    const answer = { value: false };
    const dirty = new DirtyGuards();
    let isDirty = false;
    dirty.register('editor', () => isDirty);
    const history = new FakeHistory('/env');
    history.stack.unshift({ url: '/', state: { vcsIdx: -1 } });
    history.index = 1;
    const confirm = vi.fn(() => Promise.resolve(answer.value));
    const router = new Router({
      routes: ROUTES,
      history,
      dirtyGuards: dirty,
      confirmLeave: confirm,
    });
    // Nạp thẳng màn editor chưa dirty: không entry thừa.
    expect(history.urls()).toEqual(['/', '/env']);
    isDirty = true;
    dirty.notifyChanged();
    expect(history.urls()).toEqual(['/', '/env', '/env']);
    // Apply/Lưu xong hết dirty: Back không hỏi oan, một lần bấm về '/'.
    isDirty = false;
    dirty.notifyChanged();
    history.back();
    await tick();
    expect(confirm).not.toHaveBeenCalled();
    expect(router.location.pathname).toBe('/');
    router.dispose();
  });

  it('ca 5b: refresh trên entry đệm — router mới không thêm entry, Back một lần bấm rời màn', async () => {
    const dirty = new DirtyGuards();
    dirty.register('editor', () => false);
    const history = new FakeHistory('/');
    history.push('/env', { vcsIdx: 1 });
    history.push('/env', { vcsIdx: 2, vcsSentinel: true });
    const router = new Router({
      routes: ROUTES,
      history,
      dirtyGuards: dirty,
      confirmLeave: () => Promise.resolve(false),
    });
    expect(history.urls()).toEqual(['/', '/env', '/env']);
    history.back();
    await tick();
    expect(router.location.pathname).toBe('/');
    router.dispose();
  });

  it('nhiều guard: một guard sạch một guard dirty vẫn hỏi; cả hai sạch đi thẳng', async () => {
    const answer = { value: false };
    const { history, confirm, router, setDirty } = setup(answer);
    await router.navigate('/env');
    setDirty(true, true);
    setDirty(false, true);
    history.back();
    await tick();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(router.location.pathname).toBe('/env');
    setDirty(false, false);
    history.back();
    await tick();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(router.location.pathname).toBe('/');
    router.dispose();
  });

  it('hộp thoại đang mở mà Back nữa: quay về entry đang hỏi, không rời màn', async () => {
    const dirty = new DirtyGuards();
    let isDirty = false;
    dirty.register('editor', () => isDirty);
    const history = new FakeHistory('/');
    const pending: { resolve: ((ok: boolean) => void) | null } = { resolve: null };
    const confirm = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          pending.resolve = resolve;
        }),
    );
    const router = new Router({
      routes: ROUTES,
      history,
      dirtyGuards: dirty,
      confirmLeave: confirm,
    });
    await router.navigate('/env');
    isDirty = true;
    dirty.notifyChanged();
    history.back();
    await tick();
    expect(confirm).toHaveBeenCalledTimes(1);
    // Back nữa trong lúc hộp thoại mở → bị đưa về /env, vẫn một hộp thoại.
    history.back();
    await tick();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(history.current()).toBe('/env');
    pending.resolve?.(false);
    await tick();
    expect(router.location.pathname).toBe('/env');
    expect(history.urls()).toEqual(['/', '/env', '/env']);
    router.dispose();
  });

  it('navigate bỏ thay đổi qua entry đệm: Back/Forward qua đệm trong suốt', async () => {
    const answer = { value: true };
    const { history, router, setDirty } = setup(answer);
    await router.navigate('/env');
    setDirty(true);
    expect(await router.navigate('/p/x/dashboard')).toBe(true);
    expect(history.urls()).toEqual(['/', '/env', '/env', '/p/x/dashboard']);
    history.back();
    await tick();
    expect(router.location.pathname).toBe('/env');
    history.forward();
    await tick();
    expect(router.location.pathname).toBe('/p/x/dashboard');
    router.dispose();
  });

  it('arm trượt (dirty không báo): Back sang trang khác vẫn hỏi, Ở lại quay về + arm, Bỏ thì đi', async () => {
    const answer = { value: false };
    const { history, confirm, router, flags } = setup(answer);
    await router.navigate('/env');
    flags.a = true; // không notifyChanged — sentinel chưa arm
    expect(history.urls()).toEqual(['/', '/env']);
    history.back();
    await tick();
    expect(confirm).toHaveBeenCalledTimes(1);
    // Ở lại: quay về /env, sentinel arm lại, không hỏi vòng lặp.
    expect(router.location.pathname).toBe('/env');
    expect(history.urls()).toEqual(['/', '/env', '/env']);
    answer.value = true;
    history.back();
    await tick();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(router.location.pathname).toBe('/');
    router.dispose();
  });

  it('replace ngay trên entry đệm: entry mới không còn dấu sentinel', async () => {
    const answer = { value: true };
    const { history, router, setDirty } = setup(answer);
    await router.navigate('/env');
    setDirty(true);
    expect(await router.navigate('/p/x/dashboard', { replace: true })).toBe(true);
    expect(history.urls()).toEqual(['/', '/env', '/p/x/dashboard']);
    history.back();
    await tick();
    expect(router.location.pathname).toBe('/env');
    router.dispose();
  });
  it('regression gate delta vòng 1: màn đích dirty-on-mount sau navigate Bỏ thay đổi vẫn được arm + Back hỏi', async () => {
    const dirty = new DirtyGuards();
    let aDirty = false;
    dirty.register(
      'editor-a',
      () => aDirty,
      () => {
        aDirty = false;
      },
    );
    const history = new FakeHistory('/');
    const confirm = vi.fn(() => Promise.resolve(true));
    const router = new Router({
      routes: ROUTES,
      history,
      dirtyGuards: dirty,
      confirmLeave: confirm,
    });
    await router.navigate('/env');
    aDirty = true;
    dirty.notifyChanged();
    expect(history.urls()).toEqual(['/', '/env', '/env']);
    // Navigate Bỏ thay đổi sang màn đích; màn đích đăng ký guard dirty
    // ngay khi mount (draft khôi phục) — phải được arm sentinel.
    expect(await router.navigate('/p/x/dashboard')).toBe(true);
    const bDirty = true;
    dirty.register('editor-b', () => bDirty);
    expect(history.urls()).toEqual(['/', '/env', '/env', '/p/x/dashboard', '/p/x/dashboard']);
    // Back hỏi (lần 2), Ở lại giữ draft màn đích.
    confirm.mockResolvedValue(false);
    history.back();
    await tick();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(router.location.pathname).toBe('/p/x/dashboard');
    expect(bDirty).toBe(true);
    router.dispose();
  });

  it('regression gate delta vòng 1: Back ngay sau navigate Bỏ (guard cũ chưa unmount) không nhảy qua màn cũ', async () => {
    const dirty = new DirtyGuards();
    // Draft cục bộ: onDiscard không dọn được, guard còn đăng ký tới unmount.
    let aDirty = false;
    dirty.register('editor-a', () => aDirty);
    const history = new FakeHistory('/');
    let answer = true;
    const confirm = vi.fn(() => Promise.resolve(answer));
    const router = new Router({
      routes: ROUTES,
      history,
      dirtyGuards: dirty,
      confirmLeave: confirm,
    });
    await router.navigate('/env');
    aDirty = true;
    dirty.notifyChanged();
    expect(await router.navigate('/p/x/dashboard')).toBe(true);
    // Back ngay: hỏi lại (an toàn) thay vì nhảy qua /env về '/'.
    answer = false;
    history.back();
    await tick();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(router.location.pathname).toBe('/p/x/dashboard');
    // Bỏ thay đổi ở hộp thoại này: đáp đúng /env, không overshoot '/'.
    answer = true;
    history.back();
    await tick();
    expect(confirm).toHaveBeenCalledTimes(3);
    expect(router.location.pathname).toBe('/env');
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
      setAttribute: (n: string, v: string) => {
        busy.attrs.set(n, v);
      },
      focus: () => {
        busy.focused = true;
      },
      closest: () => ({}) as Element,
    };
    const busyDoc = { querySelectorAll: () => [busy] } as unknown as Document;
    expect(focusRouteHeading(busyDoc)).toBe(false);
    expect(busy.focused).toBe(false);
  });
});
