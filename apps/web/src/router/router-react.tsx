// Binding React cho router tự viết — @vcs/web (P6.0.4 Q1=A).
// useRoute() đọc match hiện tại qua useSyncExternalStore; Link chặn
// click thường (giữ Ctrl/Cmd/middle-click mở tab mới như link thật);
// LazyView hiện skeleton khi nạp, lỗi tường minh + nút thử lại.

import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type AnchorHTMLAttributes,
  type ComponentType,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { dirtyGuards } from './dirty-guard.js';
import {
  focusRouteHeading,
  type LazyLoader,
  type ParsedLocation,
  type RouteDefCore,
  type RouteMatch,
  type Router,
} from './router-core.js';

export interface RouteSnapshot<R extends RouteDefCore> {
  location: ParsedLocation;
  match: RouteMatch<R> | null;
  /** Khóa URL hiện tại (đổi mỗi lần điều hướng). */
  key: string;
}

/** Đọc location+match hiện tại; render lại khi router đổi. */
export function useRoute<R extends RouteDefCore>(router: Router<R>): RouteSnapshot<R> {
  const key = useSyncExternalStore(
    (fn) => router.subscribe(fn),
    () => `${router.location.pathname}${router.location.search}${router.location.hash}`,
  );
  return { location: router.location, match: router.match, key };
}

/**
 * Đưa focus tới tiêu đề route sau mỗi lần pathname đổi.
 * OQ-709 (P6.7.4 đợt 2): màn nạp lười (vd HMI từ nav legacy phím End)
 * chưa có tiêu đề `[data-route-focus]` ngay khi pathname đổi, thử một
 * lần thì trượt và focus rơi BODY. Chưa thấy tiêu đề thì chờ DOM tối
 * đa 3 s, nhưng chỉ focus khi focus đang rơi BODY — không cướp focus
 * khỏi tab/nút đang giữ focus khi chuyển view trong cùng khung.
 */
export function useRouteFocus(pathname: string): void {
  useEffect(() => {
    if (focusRouteHeading(document)) return undefined;
    let done = false;
    const tryFocus = (): boolean => {
      if (done) return true;
      const active = document.activeElement;
      if (active !== null && active !== document.body) return true;
      return focusRouteHeading(document);
    };
    const observer = new MutationObserver(() => {
      if (tryFocus()) {
        done = true;
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const timer = setTimeout(() => {
      done = true;
      observer.disconnect();
    }, 3000);
    return () => {
      done = true;
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [pathname]);
}

export interface LinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  router: Router<RouteDefCore>;
  to: string;
  replace?: boolean;
  children: ReactNode;
}

export function Link({ router, to, replace, onClick, children, ...rest }: LinkProps) {
  const handle = (e: MouseEvent<HTMLAnchorElement>): void => {
    onClick?.(e);
    if (e.defaultPrevented) return;
    // Giữ hành vi link thật: tab mới/cửa sổ mới/tải xuống không chặn.
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    void router.navigate(to, replace === true ? { replace: true } : undefined);
  };
  return (
    <a href={to} onClick={handle} {...rest}>
      {children}
    </a>
  );
}

export interface LazyViewProps<P extends object> {
  loader: LazyLoader<{ default: ComponentType<P> }>;
  props: P;
  /** Nội dung skeleton khi đang nạp. */
  fallback: ReactNode;
  /** Hiện lỗi nạp + nút thử lại (nhãn do caller dịch i18n). */
  renderError: (error: Error, retry: () => void) => ReactNode;
}

/** Render component nạp lười với đủ trạng thái tải/lỗi/dữ liệu. */
export function LazyView<P extends object>({
  loader,
  props,
  fallback,
  renderError,
}: LazyViewProps<P>) {
  const state = useSyncExternalStore(
    (fn) => loader.subscribe(fn),
    () => loader.state,
  );
  useEffect(() => {
    if (loader.state.status === 'idle') {
      void loader.load().catch(() => undefined);
    }
  }, [loader]);
  if (state.status === 'ready') {
    const View = state.value.default;
    return <View {...props} />;
  }
  if (state.status === 'error') {
    return (
      <>
        {renderError(state.error, () => {
          void loader.retry().catch(() => undefined);
        })}
      </>
    );
  }
  return <>{fallback}</>;
}

/**
 * Đăng ký trạng thái chưa lưu của view/editor vào dirty guard dùng
 * chung (OQ-712/P6.7.6): điều hướng rời màn khi `isDirty` sẽ hỏi
 * ConfirmDialog "Ở lại"/"Bỏ thay đổi". Đọc qua ref nên closure luôn
 * mới nhất; hủy đăng ký khi unmount. `onDiscard` chỉ cho trạng thái
 * sống ngoài component (store) cần dọn khi bỏ thay đổi.
 */
export function useDirtyGuard(
  id: string,
  isDirty: boolean | (() => boolean),
  onDiscard?: () => void,
): void {
  const dirtyRef = useRef(isDirty);
  dirtyRef.current = isDirty;
  const discardRef = useRef(onDiscard);
  discardRef.current = onDiscard;
  useEffect(
    () =>
      dirtyGuards.register(
        id,
        () => {
          const current = dirtyRef.current;
          return typeof current === 'function' ? current() : current;
        },
        () => {
          discardRef.current?.();
        },
      ),
    [id],
  );
  // Báo Router mỗi khi boolean dirty đổi để arm history sentinel lúc
  // bắt đầu sửa và thôi hỏi oan sau Lưu/Apply (OQ-713/P6.7.7). Dạng
  // hàm: đánh giá lúc render — hàm dirty phải thuần đọc trạng thái.
  const dirtyValue = typeof isDirty === 'function' ? isDirty() : isDirty;
  useEffect(() => {
    dirtyGuards.notifyChanged();
  }, [dirtyValue]);
}
