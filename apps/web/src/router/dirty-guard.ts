// Sổ dirty guard dùng chung + kênh xin xác nhận rời màn — @vcs/web
// (OQ-712/P6.7.6). View/editor register trạng thái chưa lưu vào
// `dirtyGuards`; Router hỏi `confirmDiscardLeave` trước khi điều
// hướng, App gắn handler render ConfirmDialog ("Ở lại" mặc định an
// toàn, "Bỏ thay đổi" tường minh). Chưa gắn handler (test/kiosk
// legacy chưa mount App shell) → từ chối rời màn khi dirty: thà ở
// lại còn hơn mất nội dung im lặng.

import { DirtyGuards } from './router-core.js';

/** Sổ guard dùng chung của khung (App tiêm vào Router). */
export const dirtyGuards = new DirtyGuards();

type ConfirmHandler = () => Promise<boolean>;

let confirmHandler: ConfirmHandler | null = null;

/** App gắn handler ConfirmDialog; trả hàm gỡ. */
export function setDirtyConfirmHandler(handler: ConfirmHandler): () => void {
  confirmHandler = handler;
  return () => {
    if (confirmHandler === handler) confirmHandler = null;
  };
}

/**
 * Xin xác nhận bỏ thay đổi chưa lưu. true = người dùng chọn tường
 * minh "Bỏ thay đổi". Dùng cho điều hướng (Router) và chuyển nội bộ
 * trong editor (mở file/thiết bị khác khi đang dirty).
 */
export function confirmDiscardLeave(): Promise<boolean> {
  if (confirmHandler === null) return Promise.resolve(false);
  return confirmHandler();
}
