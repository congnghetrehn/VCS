// Điều khiển HMI thuần (M4 §11.6, P4.8).
// Quyết định ghi nào được gửi khi người dùng tác động lên button/numeric.
// Thuần: chỉ tính toán từ widget + giá trị tag hiện tại; việc gửi qua WS
// và nhả momentary phía server nằm ở apps/server (ws.ts) / component web.

import type { TagValue } from '@vcs/schemas';
import type { HmiButtonWidget, HmiNumericWidget } from './schemas.js';

/** Một lệnh ghi tag (momentary/pulse kèm cờ để server theo dõi/nhả). */
export interface ButtonWrite {
  tag: string;
  value: TagValue;
  /** Ghi giữ (momentary): server ghi `false` khi WS đóng nếu chưa nhả. */
  momentary?: boolean | undefined;
  /** Nhả sau pulseMs (ms) ở phía server. */
  pulseMs?: number | undefined;
}

export type ButtonAction =
  | { kind: 'none'; reason: string }
  | { kind: 'write'; writes: ButtonWrite[] }
  | { kind: 'navigate'; target: string };

/** Nhấn giữ momentary < 1 bước có thể PLC không thấy (tier B, OQ-418):
 * hai lệnh ghi ngược nhau trong cùng khoảng giữa-bước triệt tiêu nhau
 * trước khi PLC kịp thấy cạnh lên — xem plan M4 Bảng 1. */
export const MOMENTARY_INVISIBLE_NOTE =
  'Nhấn momentary nhanh hơn 1 bước mô phỏng có thể PLC không thấy (hai lệnh ghi true/false xếp hàng cùng bước).';

/**
 * Hành động khi NHẤN button (pointerdown / click).
 * `currentTagValue`: giá trị hiện tại của `widget.tag` (toggle cần đọc).
 */
export function resolveButtonPress(
  widget: HmiButtonWidget,
  currentTagValue: TagValue | undefined,
): ButtonAction {
  switch (widget.mode) {
    case 'navigate':
      if (widget.target === undefined) return { kind: 'none', reason: `button '${widget.id}': mode navigate nhưng thiếu target` };
      return { kind: 'navigate', target: widget.target };
    case 'momentary':
      if (widget.tag === undefined) return { kind: 'none', reason: `button '${widget.id}': mode momentary nhưng thiếu tag` };
      return { kind: 'write', writes: [{ tag: widget.tag, value: true, momentary: true }] };
    case 'toggle': {
      if (widget.tag === undefined) return { kind: 'none', reason: `button '${widget.id}': mode toggle nhưng thiếu tag` };
      if (currentTagValue === undefined) {
        return { kind: 'none', reason: `button '${widget.id}': chưa có giá trị tag '${widget.tag}' nên không toggle được` };
      }
      // B6: toggle đọc giá trị hiện tại lúc bấm; 2 lần bấm nhanh cùng đọc
      // 1 giá trị → chỉ đổi 1 lần (không khóa/mutex thêm).
      const next: TagValue =
        typeof currentTagValue === 'boolean'
          ? !currentTagValue
          : typeof currentTagValue === 'number'
            ? currentTagValue === 0
              ? 1
              : 0
            : currentTagValue;
      if (typeof currentTagValue === 'string') {
        return { kind: 'none', reason: `button '${widget.id}': toggle chỉ dùng cho tag bool/số, tag '${widget.tag}' là chuỗi` };
      }
      return { kind: 'write', writes: [{ tag: widget.tag, value: next }] };
    }
    case 'set':
      if (widget.tag === undefined) return { kind: 'none', reason: `button '${widget.id}': mode set nhưng thiếu tag` };
      return { kind: 'write', writes: [{ tag: widget.tag, value: widget.value ?? true }] };
    case 'reset':
      if (widget.tag === undefined) return { kind: 'none', reason: `button '${widget.id}': mode reset nhưng thiếu tag` };
      return { kind: 'write', writes: [{ tag: widget.tag, value: false }] };
    case 'pulse': {
      if (widget.tag === undefined) return { kind: 'none', reason: `button '${widget.id}': mode pulse nhưng thiếu tag` };
      // pulseMs thiếu → mặc định 500 ms (tier B, OQ-418).
      const pulseMs = widget.pulseMs ?? 500;
      return { kind: 'write', writes: [{ tag: widget.tag, value: true, pulseMs }] };
    }
  }
}

/**
 * Hành động khi NHẢ button momentary (pointerup/pointercancel/pointerleave/
 * blur/mất WS). Chỉ momentary có nhả; các mode khác → none.
 */
export function resolveButtonRelease(widget: HmiButtonWidget): ButtonAction {
  if (widget.mode !== 'momentary') return { kind: 'none', reason: 'chỉ momentary có nhả' };
  if (widget.tag === undefined) return { kind: 'none', reason: `button '${widget.id}': mode momentary nhưng thiếu tag` };
  return { kind: 'write', writes: [{ tag: widget.tag, value: false, momentary: true }] };
}

export type NumericInputResult = { ok: true; value: number } | { ok: false; reason: string };

/**
 * Kiểm tra giá trị nhập của numeric input trước khi gửi (§11.6):
 * phải là số, trong khoảng [min,max] của widget; tag đích phải là số.
 * `tagType` lấy từ defs của tag (undefined = tag không tồn tại).
 */
export function resolveNumericInput(
  widget: HmiNumericWidget,
  tagType: 'bool' | 'number' | 'string' | undefined,
  raw: string,
): NumericInputResult {
  if (widget.mode !== 'input') return { ok: false, reason: `numeric '${widget.id}': không phải ô nhập (mode display)` };
  if (widget.tag === undefined) return { ok: false, reason: `numeric '${widget.id}': ô nhập nhưng thiếu tag` };
  if (tagType === undefined) return { ok: false, reason: `numeric '${widget.id}': tag '${widget.tag}' không tồn tại` };
  if (tagType !== 'number') {
    return { ok: false, reason: `numeric '${widget.id}': tag '${widget.tag}' không phải số (kiểu ${tagType})` };
  }
  const trimmed = raw.trim();
  if (trimmed === '') return { ok: false, reason: `numeric '${widget.id}': nhập một số` };
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { ok: false, reason: `numeric '${widget.id}': '${raw}' không phải số` };
  if (widget.min !== undefined && value < widget.min) {
    return { ok: false, reason: `numeric '${widget.id}': ${String(value)} nhỏ hơn min ${String(widget.min)}` };
  }
  if (widget.max !== undefined && value > widget.max) {
    return { ok: false, reason: `numeric '${widget.id}': ${String(value)} lớn hơn max ${String(widget.max)}` };
  }
  return { ok: true, value };
}

/** Định dạng số hiển thị: làm tròn theo decimals + đơn vị. */
export function formatNumericValue(value: TagValue, decimals: number, unit?: string): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '?';
  const text = value.toFixed(decimals);
  return unit === undefined || unit === '' ? text : `${text} ${unit}`;
}
