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
  readonly #listeners = new Set<() => void>();

  register(id: string, isDirty: () => boolean, onDiscard?: () => void): () => void {
    const entry: DirtyGuardEntry = onDiscard === undefined ? { isDirty } : { isDirty, onDiscard };
    this.#entries.set(id, entry);
    this.notifyChanged();
    return () => {
      if (this.#entries.get(id) === entry) {
        this.#entries.delete(id);
        this.notifyChanged();
      }
    };
  }

  /**
   * Nghe thay đổi có thể làm `anyDirty` đổi (register/unregister,
   * discard, view báo boolean dirty đổi qua `notifyChanged`) — Router
   * dùng để arm/gỡ history sentinel (OQ-713/P6.7.7). Trả hàm hủy.
   */
  subscribe(fn: () => void): () => void {
    this.#listeners.add(fn);
    return () => {
      this.#listeners.delete(fn);
    };
  }

  /** View báo trạng thái dirty của mình vừa đổi (hook useDirtyGuard). */
  notifyChanged(): void {
    for (const fn of this.#listeners) fn();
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
    this.notifyChanged();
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

/**
 * Dấu đóng trên mọi history entry router tạo (OQ-713/P6.7.7):
 * `vcsIdx` là chỉ số đơn điệu để biết hướng popstate (Back/Forward),
 * `vcsSentinel` đánh dấu entry đệm cùng URL được đẩy khi dirty để
 * Back rơi về entry thật và app kịp hỏi trước khi mất nội dung.
 */
export interface HistoryEntryState {
  vcsIdx: number;
  vcsSentinel?: true;
}

function parseEntryState(state: unknown): HistoryEntryState | null {
  if (typeof state !== 'object' || state === null) return null;
  const idx = (state as { vcsIdx?: unknown }).vcsIdx;
  if (typeof idx !== 'number' || !Number.isInteger(idx)) return null;
  return (state as { vcsSentinel?: unknown }).vcsSentinel === true
    ? { vcsIdx: idx, vcsSentinel: true }
    : { vcsIdx: idx };
}

export interface HistoryAdapter {
  /** URL hiện tại dạng path+search+hash. */
  current(): string;
  /** history.state của entry hiện tại (chưa parse). */
  state(): unknown;
  push(url: string, state: HistoryEntryState): void;
  replace(url: string, state: HistoryEntryState): void;
  /** Đi tới/lui delta entry (history.go); popstate bắn bất đồng bộ. */
  go(delta: number): void;
  /** Đăng ký nghe back/forward kèm state entry đích; trả hàm hủy. */
  listen(fn: (state: unknown) => void): () => void;
}

/** Adapter History API thật của trình duyệt. */
export function browserHistory(win: Window): HistoryAdapter {
  return {
    current: () => `${win.location.pathname}${win.location.search}${win.location.hash}`,
    state: () => win.history.state as unknown,
    push: (url, state) => {
      win.history.pushState(state, '', url);
    },
    replace: (url, state) => {
      win.history.replaceState(state, '', url);
    },
    go: (delta) => {
      win.history.go(delta);
    },
    listen: (fn) => {
      const handler = (e: PopStateEvent): void => {
        fn(e.state as unknown);
      };
      win.addEventListener('popstate', handler);
      return () => {
        win.removeEventListener('popstate', handler);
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

interface PopstateAsk {
  /** Chỉ số entry đang đứng khi hộp thoại mở (entry rơi về). */
  idx: number;
  /** URL của màn dirty trước khi bấm Back/Forward. */
  fromUrl: string;
  /** URL entry rơi về (bằng fromUrl khi rơi khỏi entry đệm). */
  landedUrl: string;
  /** Hướng người dùng đã bấm: -1 Back, +1 Forward. */
  dir: number;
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
  readonly #unsubscribeDirty: (() => void) | undefined;
  /** Dấu của entry hiện tại; null khi entry không do router tạo. */
  #entry: HistoryEntryState | null;
  /** Đang hỏi xác nhận cho một popstate (hộp thoại mở). */
  #ask: PopstateAsk | null = null;
  /** Đang trong navigate(): chưa arm sentinel cho màn đích. */
  #navigating = false;
  /**
   * Đang đi tiếp sau "Bỏ thay đổi" của một popstate: guard draft cục
   * bộ còn đăng ký tới khi view unmount nên anyDirty vẫn true — không
   * arm lại, không hỏi lại trên các entry trung gian cùng URL màn
   * dirty; entry đích khác URL thì đồng bộ và xóa cờ. Chỉ traversal
   * popstate mới đặt cờ này: navigate Bỏ thay đổi KHÔNG đặt (gate
   * delta vòng 1: cờ sót sau navigate chặn arm màn đích dirty-on-mount
   * và làm Back nhảy qua màn cũ, mất draft im lặng).
   */
  #discardTraversal: { fromUrl: string; dir: number } | null = null;
  /** Đang quay về màn dirty sau "Ở lại" (ca arm trượt): popstate đích không hỏi lại. */
  #stayReturnUrl: string | null = null;

  constructor(opts: RouterOptions<R>) {
    this.#routes = opts.routes;
    this.#history = opts.history;
    this.#guards = opts.guards ?? [];
    this.#dirty = opts.dirtyGuards;
    this.#confirmLeave = opts.confirmLeave ?? (() => true);
    this.#location = parseLocation(this.#history.current());
    this.#match = matchRoutes(this.#routes, this.#location.pathname);
    // Deep-link/refresh: đóng dấu entry đầu bằng replaceState — không
    // thêm entry đệm thừa (OQ-713 ca 5). Entry đệm sót sau refresh
    // giữ nguyên dấu sentinel: Back rơi về entry thật cùng URL, sạch
    // thì đi tiếp trong suốt một lần bấm (xem #onPopstate).
    this.#entry = parseEntryState(this.#history.state());
    if (this.#entry === null) {
      this.#entry = { vcsIdx: 0 };
      this.#history.replace(this.#history.current(), this.#entry);
    }
    this.#unlisten = this.#history.listen((state) => {
      this.#onPopstate(state);
    });
    this.#unsubscribeDirty = this.#dirty?.subscribe(() => {
      this.#syncSentinel();
    });
    this.#syncSentinel();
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
    this.#unsubscribeDirty?.();
    this.#listeners.clear();
  }

  #emit(): void {
    for (const fn of this.#listeners) fn();
  }

  #currentUrl(): string {
    return `${this.#location.pathname}${this.#location.search}${this.#location.hash}`;
  }

  /**
   * Arm history sentinel khi dirty (OQ-713/P6.7.7): đẩy entry đệm
   * cùng URL để Back rơi về entry thật và app kịp hỏi ConfirmDialog
   * trước khi nội dung chưa lưu mất. Hết dirty không gỡ entry đệm
   * bằng history.back() (đua với điều hướng ngay sau Apply) — entry
   * đệm sót được đi qua trong suốt khi sạch. Arm cắt forward stack:
   * hệ quả History API, ghi ở docs/plans/P6.7.7.md/mục 8.
   */
  #syncSentinel(): void {
    if (this.#dirty === undefined || this.#ask !== null || this.#navigating) return;
    if (this.#discardTraversal !== null) {
      if (!this.#dirty.anyDirty) this.#discardTraversal = null;
      return;
    }
    if (!this.#dirty.anyDirty) return;
    if (this.#entry?.vcsSentinel === true) return;
    const idx = (this.#entry?.vcsIdx ?? 0) + 1;
    this.#entry = { vcsIdx: idx, vcsSentinel: true };
    this.#history.push(this.#currentUrl(), this.#entry);
  }

  #syncFromHistory(): void {
    this.#location = parseLocation(this.#history.current());
    this.#match = matchRoutes(this.#routes, this.#location.pathname);
    this.#emit();
  }

  #onPopstate(state: unknown): void {
    const landed = parseEntryState(state);
    const landedUrl = this.#history.current();
    const prevEntry = this.#entry;
    const dir =
      landed !== null && prevEntry !== null ? Math.sign(landed.vcsIdx - prevEntry.vcsIdx) : 0;
    this.#entry = landed;

    // Hộp thoại popstate đang mở mà bấm Back/Forward nữa: quay về
    // đúng entry đang hỏi, không xếp hai hộp thoại, không rời màn.
    if (this.#ask !== null) {
      if (landed === null || landed.vcsIdx !== this.#ask.idx) {
        const back = landed === null ? -this.#ask.dir : Math.sign(this.#ask.idx - landed.vcsIdx);
        if (back !== 0) this.#history.go(back);
      }
      return;
    }

    // Quay về màn dirty sau "Ở lại": đồng bộ + arm lại, không hỏi lại.
    if (this.#stayReturnUrl !== null) {
      const returning = landedUrl === this.#stayReturnUrl;
      this.#stayReturnUrl = null;
      if (returning) {
        this.#syncFromHistory();
        this.#syncSentinel();
        return;
      }
    }

    // Đi tiếp sau "Bỏ thay đổi": entry trung gian cùng URL màn dirty
    // thì đi tiếp cùng hướng; entry đích khác URL thì đồng bộ dù
    // guard draft cục bộ chưa kịp unmount.
    if (this.#discardTraversal !== null && this.#dirty?.anyDirty === true) {
      if (landedUrl === this.#discardTraversal.fromUrl) {
        this.#history.go(this.#discardTraversal.dir);
        return;
      }
      this.#discardTraversal = null;
      this.#syncFromHistory();
      return;
    }
    this.#discardTraversal = null;

    const dirty = this.#dirty !== undefined && this.#dirty.anyDirty;
    if (dirty) {
      // Chưa đồng bộ render: editor dirty vẫn nguyên trong lúc hỏi.
      // Rơi khỏi entry đệm thì landedUrl == URL màn dirty; arm trượt
      // (guard dirty không báo) thì đã rơi sang trang khác — vẫn hỏi,
      // Ở lại quay về, Bỏ thay đổi mới đồng bộ trang đích.
      const ask: PopstateAsk = {
        idx: landed?.vcsIdx ?? prevEntry?.vcsIdx ?? 0,
        fromUrl: this.#currentUrl(),
        landedUrl,
        dir: dir === 0 ? -1 : dir,
      };
      this.#ask = ask;
      void this.#settlePopstateAsk(ask);
      return;
    }

    // Sạch mà rời entry đệm về entry thật cùng URL (Apply/Lưu xong
    // rồi Back, hoặc refresh trên entry đệm): đi tiếp cùng hướng
    // trong suốt — một lần bấm tới trang đích, không hỏi oan.
    if (prevEntry?.vcsSentinel === true && landedUrl === this.#currentUrl()) {
      this.#history.go(dir === 0 ? -1 : dir);
      return;
    }
    // Sạch mà rơi vào entry đệm sót (sau discard/navigate qua đệm):
    // đi tiếp cùng hướng trong suốt. Entry đệm ở đỉnh stack thì go()
    // không đi đâu, URL/vị trí vẫn đúng màn hiện tại nên không kẹt.
    if (landed?.vcsSentinel === true) {
      this.#history.go(dir === 0 ? -1 : dir);
      return;
    }
    this.#syncFromHistory();
    this.#syncSentinel();
  }

  async #settlePopstateAsk(ask: PopstateAsk): Promise<void> {
    let discard = false;
    try {
      discard = await this.#confirmLeave();
    } catch {
      // Hỏi xác nhận lỗi → coi như Ở lại: thà giữ nội dung còn hơn
      // mất im lặng (không nuốt lỗi điều hướng thành bỏ thay đổi).
      discard = false;
    }
    if (this.#ask !== ask) return;
    this.#ask = null;
    if (!discard) {
      // Ở lại: nội dung + URL nguyên. Đang đứng entry thật cùng URL
      // (rơi khỏi đệm) → đẩy đệm mới, cắt đệm cũ phía forward. Đã rơi
      // sang trang khác (arm trượt) → quay về màn dirty rồi arm lại
      // qua popstate đồng bộ + #syncSentinel.
      if (ask.landedUrl === ask.fromUrl) {
        this.#syncSentinel();
      } else {
        this.#stayReturnUrl = ask.fromUrl;
        this.#history.go(-ask.dir);
      }
      return;
    }
    // Bỏ thay đổi tường minh mới rời: dọn dirty sống ngoài component
    // rồi đi tiếp đúng hướng đã bấm (rơi khỏi đệm) hoặc đồng bộ trang
    // đã rơi tới (arm trượt).
    this.#discardTraversal = { fromUrl: ask.fromUrl, dir: ask.dir };
    this.#dirty?.discardDirty();
    if (ask.landedUrl === ask.fromUrl) {
      this.#history.go(ask.dir);
    } else {
      this.#discardTraversal = null;
      this.#syncFromHistory();
    }
  }

  /**
   * Điều hướng tới url (path+search+hash). Chạy guard + dirty guard;
   * bị chặn → false, URL không đổi. Cùng URL hiện tại → true, không push.
   */
  async navigate(url: string, opts?: { replace?: boolean }): Promise<boolean> {
    this.#discardTraversal = null;
    const target = parseLocation(url);
    const targetUrl = `${target.pathname}${target.search}${target.hash}`;
    const currentUrl = this.#currentUrl();
    if (targetUrl === currentUrl) return true;
    for (const guard of this.#guards) {
      const ok = await guard({ from: this.#location.pathname, to: target.pathname });
      if (!ok) return false;
    }
    // Dirty guard sau route guard: chỉ hỏi + bỏ thay đổi khi chắc chắn
    // điều hướng được phép, tránh bỏ nội dung rồi vẫn bị guard khác chặn.
    this.#navigating = true;
    try {
      if (this.#dirty !== undefined && this.#dirty.anyDirty) {
        const ok = await this.#dirty.canLeave(this.#confirmLeave);
        if (!ok) return false;
        // Không đặt #discardTraversal ở đây (gate delta vòng 1): cờ
        // chỉ dành cho traversal popstate đang đi tiếp. Sau navigate,
        // màn đích dirty-on-mount phải được arm sentinel bình thường;
        // Back ngay trước khi guard cũ unmount sẽ hỏi lại — an toàn,
        // không nhảy qua màn cũ, không mất draft im lặng.
        this.#dirty.discardDirty();
      }
      // Push/replace đóng dấu chỉ số, không sinh entry đệm; entry đệm
      // cũ (nếu có) nằm dưới entry mới và được đi qua trong suốt.
      const idx =
        opts?.replace === true ? (this.#entry?.vcsIdx ?? 0) : (this.#entry?.vcsIdx ?? 0) + 1;
      this.#entry = { vcsIdx: idx };
      if (opts?.replace === true) this.#history.replace(targetUrl, this.#entry);
      else this.#history.push(targetUrl, this.#entry);
      this.#location = target;
      this.#match = matchRoutes(this.#routes, target.pathname);
      this.#emit();
      return true;
    } finally {
      this.#navigating = false;
    }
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
