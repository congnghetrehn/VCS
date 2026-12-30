// Router lịch sử tự viết nhỏ — @vcs/web (P6.0.4 Q1=A: không thêm
// dependency router). Lõi thuần, test được trong node: khớp pattern
// (`/p/:p/data/:tab`, wildcard cuối `/*`), specificity (tĩnh > param >
// wildcard), buildPath, guard (dirty), lazy loader có retry, history
// adapter tiêm được (browser History API hoặc fake trong test).

export interface RouteDefCore {
  /** Pattern đường dẫn, vd `/p/:p/dashboard`, `/p/:p/data/*`. */
  path: string;
}

export interface RouteMatch<R extends RouteDefCore = RouteDefCore> {
  route: R;
  params: Record<string, string>;
  pathname: string;
}

export interface ParsedLocation {
  pathname: string;
  search: string;
  hash: string;
  query: URLSearchParams;
}

/** Chuẩn hóa pathname: bỏ `/` cuối (trừ gốc), đảm bảo bắt đầu bằng `/`. */
export function normalizePathname(pathname: string): string {
  let p = pathname === '' ? '/' : pathname;
  if (!p.startsWith('/')) p = `/${p}`;
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  return p;
}

function segments(path: string): string[] {
  const n = normalizePathname(path);
  return n === '/' ? [] : n.slice(1).split('/');
}

function decodeSegment(seg: string): string {
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

/**
 * Khớp một pattern với pathname. `:param` khớp đúng một đoạn (giải mã
 * URI), `*` ở cuối khớp phần còn lại (kể cả rỗng, lưu ở params['*']).
 * Không khớp → null.
 */
export function matchPattern(pattern: string, pathname: string): Record<string, string> | null {
  const pat = segments(pattern);
  const act = segments(pathname);
  const params: Record<string, string> = {};
  for (let i = 0; i < pat.length; i += 1) {
    const p = pat[i] as string;
    if (p === '*') {
      params['*'] = act.slice(i).map(decodeSegment).join('/');
      return params;
    }
    const a = act[i];
    if (a === undefined) return null;
    if (p.startsWith(':')) {
      if (a === '') return null;
      params[p.slice(1)] = decodeSegment(a);
    } else if (p !== a) {
      return null;
    }
  }
  return act.length === pat.length ? params : null;
}

/** Điểm đặc hiệu: đoạn tĩnh 2, param 1, wildcard 0; dài hơn thắng khi hòa. */
export function patternSpecificity(pattern: string): number {
  let score = 0;
  for (const seg of segments(pattern)) {
    score += seg === '*' ? 0 : seg.startsWith(':') ? 2 : 4;
  }
  return score + segments(pattern).length / 100;
}

/** Tìm route khớp nhất (specificity cao nhất; hòa → khai trước thắng). */
export function matchRoutes<R extends RouteDefCore>(
  routes: readonly R[],
  pathname: string,
): RouteMatch<R> | null {
  const normalized = normalizePathname(pathname);
  let best: RouteMatch<R> | null = null;
  let bestScore = -1;
  for (const route of routes) {
    const params = matchPattern(route.path, normalized);
    if (params === null) continue;
    const score = patternSpecificity(route.path);
    if (score > bestScore) {
      bestScore = score;
      best = { route, params, pathname: normalized };
    }
  }
  return best;
}

/** Dựng đường dẫn từ pattern + params (mã hóa URI từng đoạn). */
export function buildPath(pattern: string, params: Record<string, string>): string {
  const out: string[] = [];
  for (const seg of segments(pattern)) {
    if (seg === '*') {
      const rest = params['*'];
      if (rest !== undefined && rest !== '') {
        out.push(...rest.split('/').map((s) => encodeURIComponent(s)));
      }
    } else if (seg.startsWith(':')) {
      const value = params[seg.slice(1)];
      if (value === undefined || value === '') {
        throw new Error(`buildPath: thiếu param '${seg.slice(1)}' cho pattern '${pattern}'`);
      }
      out.push(encodeURIComponent(value));
    } else {
      out.push(seg);
    }
  }
  return `/${out.join('/')}`;
}

/** Tách URL (path+search+hash) thành ParsedLocation. */
export function parseLocation(url: string): ParsedLocation {
  const hashIdx = url.indexOf('#');
  const hash = hashIdx >= 0 ? url.slice(hashIdx) : '';
  const beforeHash = hashIdx >= 0 ? url.slice(0, hashIdx) : url;
  const qIdx = beforeHash.indexOf('?');
  const search = qIdx >= 0 ? beforeHash.slice(qIdx) : '';
  const pathname = normalizePathname(qIdx >= 0 ? beforeHash.slice(0, qIdx) : beforeHash);
  return { pathname, search, hash, query: new URLSearchParams(search) };
}

// --- Guard -------------------------------------------------------------------

export interface GuardContext {
  from: string;
  to: string;
}

/** Guard trả false (hoặc Promise<false>) → hủy điều hướng. */
export type RouteGuard = (ctx: GuardContext) => boolean | Promise<boolean>;

export interface DirtyGuardEntry {
  isDirty: () => boolean;
  /**
   * Người dùng đã chọn tường minh "Bỏ thay đổi": dọn trạng thái dirty
   * sống ngoài component (vd store PLC) để lần điều hướng sau không
   * hỏi lại oan. Draft cục bộ tự mất khi unmount, không cần khai.
   */
  onDiscard?: () => void;
}

/**
 * Sổ guard "dirty" (form/editor chưa lưu, OQ-712/P6.7.6): điều hướng
 * hỏi xác nhận qua hàm confirm bất đồng bộ tiêm vào (ConfirmDialog ở
 * tầng React, "Ở lại" mặc định an toàn). Không dirty → cho qua im
 * lặng; dirty + từ chối → ở lại trang, nội dung nguyên vẹn.
 */
export class DirtyGuards {
  readonly #entries = new Map<string, DirtyGuardEntry>();

  register(id: string, isDirty: () => boolean, onDiscard?: () => void): () => void {
    const entry: DirtyGuardEntry = onDiscard === undefined ? { isDirty } : { isDirty, onDiscard };
    this.#entries.set(id, entry);
    return () => {
      if (this.#entries.get(id) === entry) this.#entries.delete(id);
    };
  }

  get anyDirty(): boolean {
    for (const entry of this.#entries.values()) {
      if (entry.isDirty()) return true;
    }
    return false;
  }

  /** true = được đi tiếp. confirm chỉ gọi khi có dirty. */
  async canLeave(confirm: () => boolean | Promise<boolean>): Promise<boolean> {
    if (!this.anyDirty) return true;
    return confirm();
  }

  /** Gọi onDiscard của mọi guard đang dirty (sau khi đã xác nhận bỏ). */
  discardDirty(): void {
    for (const entry of this.#entries.values()) {
      if (entry.isDirty()) entry.onDiscard?.();
    }
  }
}

// --- Lazy loader ---------------------------------------------------------------

export type LazyState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'error'; error: Error };

/**
 * Nạp lười một module route: cache promise, lỗi giữ trạng thái error
 * tường minh + retry() nạp lại (không stub giả, không nuốt lỗi).
 */
export class LazyLoader<T> {
  readonly #loader: () => Promise<T>;
  #state: LazyState<T> = { status: 'idle' };
  #promise: Promise<T> | null = null;
  readonly #listeners = new Set<() => void>();

  constructor(loader: () => Promise<T>) {
    this.#loader = loader;
  }

  get state(): LazyState<T> {
    return this.#state;
  }

  subscribe(fn: () => void): () => void {
    this.#listeners.add(fn);
    return () => {
      this.#listeners.delete(fn);
    };
  }

  #set(state: LazyState<T>): void {
    this.#state = state;
    for (const fn of this.#listeners) fn();
  }

  load(): Promise<T> {
    if (this.#state.status === 'ready') return Promise.resolve(this.#state.value);
    if (this.#promise !== null) return this.#promise;
    this.#set({ status: 'loading' });
    this.#promise = this.#loader().then(
      (value) => {
        this.#set({ status: 'ready', value });
        return value;
      },
      (err: unknown) => {
        this.#promise = null;
        const error = err instanceof Error ? err : new Error(String(err));
        this.#set({ status: 'error', error });
        throw error;
      },
    );
    return this.#promise;
  }

  /** Nạp lại sau lỗi (xóa cache lỗi). */
  retry(): Promise<T> {
    this.#promise = null;
    if (this.#state.status === 'error') this.#set({ status: 'idle' });
    return this.load();
  }
}

// --- History adapter + Router --------------------------------------------------

export interface HistoryAdapter {
  /** URL hiện tại dạng path+search+hash. */
  current(): string;
  push(url: string): void;
  replace(url: string): void;
  /** Đăng ký nghe back/forward; trả hàm hủy. */
  listen(fn: () => void): () => void;
}

/** Adapter History API thật của trình duyệt. */
export function browserHistory(win: Window): HistoryAdapter {
  return {
    current: () => `${win.location.pathname}${win.location.search}${win.location.hash}`,
    push: (url) => {
      win.history.pushState(null, '', url);
    },
    replace: (url) => {
      win.history.replaceState(null, '', url);
    },
    listen: (fn) => {
      win.addEventListener('popstate', fn);
      return () => {
        win.removeEventListener('popstate', fn);
      };
    },
  };
}

export interface RouterOptions<R extends RouteDefCore> {
  routes: readonly R[];
  history: HistoryAdapter;
  guards?: readonly RouteGuard[];
  dirtyGuards?: DirtyGuards;
  /** Hỏi xác nhận khi dirty (mặc định: luôn cho đi — tầng React tiêm ConfirmDialog). */
  confirmLeave?: () => boolean | Promise<boolean>;
}

export class Router<R extends RouteDefCore> {
  readonly #routes: readonly R[];
  readonly #history: HistoryAdapter;
  readonly #guards: readonly RouteGuard[];
  readonly #dirty: DirtyGuards | undefined;
  readonly #confirmLeave: () => boolean | Promise<boolean>;
  readonly #listeners = new Set<() => void>();
  #location: ParsedLocation;
  #match: RouteMatch<R> | null;
  readonly #unlisten: () => void;

  constructor(opts: RouterOptions<R>) {
    this.#routes = opts.routes;
    this.#history = opts.history;
    this.#guards = opts.guards ?? [];
    this.#dirty = opts.dirtyGuards;
    this.#confirmLeave = opts.confirmLeave ?? (() => true);
    this.#location = parseLocation(this.#history.current());
    this.#match = matchRoutes(this.#routes, this.#location.pathname);
    this.#unlisten = this.#history.listen(() => {
      this.#syncFromHistory();
    });
  }

  get location(): ParsedLocation {
    return this.#location;
  }

  get match(): RouteMatch<R> | null {
    return this.#match;
  }

  get routes(): readonly R[] {
    return this.#routes;
  }

  subscribe(fn: () => void): () => void {
    this.#listeners.add(fn);
    return () => {
      this.#listeners.delete(fn);
    };
  }

  dispose(): void {
    this.#unlisten();
    this.#listeners.clear();
  }

  #emit(): void {
    for (const fn of this.#listeners) fn();
  }

  #syncFromHistory(): void {
    // Back/forward: trình duyệt đã đổi URL — guard dirty không chặn được
    // popstate (giới hạn History API), chỉ đồng bộ trạng thái + báo render.
    this.#location = parseLocation(this.#history.current());
    this.#match = matchRoutes(this.#routes, this.#location.pathname);
    this.#emit();
  }

  /**
   * Điều hướng tới url (path+search+hash). Chạy guard + dirty guard;
   * bị chặn → false, URL không đổi. Cùng URL hiện tại → true, không push.
   */
  async navigate(url: string, opts?: { replace?: boolean }): Promise<boolean> {
    const target = parseLocation(url);
    const targetUrl = `${target.pathname}${target.search}${target.hash}`;
    const currentUrl = `${this.#location.pathname}${this.#location.search}${this.#location.hash}`;
    if (targetUrl === currentUrl) return true;
    for (const guard of this.#guards) {
      const ok = await guard({ from: this.#location.pathname, to: target.pathname });
      if (!ok) return false;
    }
    // Dirty guard sau route guard: chỉ hỏi + bỏ thay đổi khi chắc chắn
    // điều hướng được phép, tránh bỏ nội dung rồi vẫn bị guard khác chặn.
    if (this.#dirty !== undefined && this.#dirty.anyDirty) {
      const ok = await this.#dirty.canLeave(this.#confirmLeave);
      if (!ok) return false;
      this.#dirty.discardDirty();
    }
    if (opts?.replace === true) this.#history.replace(targetUrl);
    else this.#history.push(targetUrl);
    this.#location = target;
    this.#match = matchRoutes(this.#routes, target.pathname);
    this.#emit();
    return true;
  }
}

/**
 * Sau khi đổi route, đưa focus tới tiêu đề chính (a11y: người dùng bàn
 * phím/screen reader biết đã sang màn hình mới). Trả true nếu tìm thấy.
 */
export function focusRouteHeading(doc: Document): boolean {
  // Bỏ qua tiêu đề skeleton aria-busy (màn nạp lười): focus vào đó rồi
  // skeleton gỡ ra là focus rơi BODY (OQ-709) — chờ tiêu đề thật.
  const el = [...doc.querySelectorAll<HTMLElement>('[data-route-focus]')].find(
    (candidate) => candidate.closest('[aria-busy="true"]') === null,
  );
  if (el === undefined) return false;
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
  return true;
}
