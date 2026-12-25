// Helper designer HMI thuần (P4.8, §11.7/§12): bản nháp autosave
// (localStorage) + import/export file màn hình (mã HMI-EXPORT-*).
// Thuần, không DOM: localStorage tiêm vào được (test dùng Map giả).
// - HMI-EXPORT-001: file import vượt 2 MB.
// - HMI-EXPORT-002: file import không phải JSON hợp lệ.
// - HMI-EXPORT-003: JSON không đúng schema màn hình/symbol.
// - HMI-EXPORT-004: id trong file khác id đích.
import {
  DUPLICATE_OFFSET,
  parseHmiScreen,
  parseScreenJson,
  stringifyScreen,
  type HmiScreen,
  type HmiWidget,
} from '@vcs/hmi';

export const HMI_MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export interface HmiDraft {
  etag: string;
  screen: HmiScreen;
  savedAtWallMs: number;
}

export function hmiDraftKey(screenId: string): string {
  return `vcs.hmi.draft.${screenId}`;
}

export interface DraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function loadDraft(storage: DraftStorage, screenId: string): HmiDraft | null {
  let raw: string | null;
  try {
    raw = storage.getItem(hmiDraftKey(screenId));
  } catch {
    return null;
  }
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return null;
    const obj = parsed as { etag?: unknown; screen?: unknown; savedAtWallMs?: unknown };
    if (typeof obj['etag'] !== 'string' || typeof obj['savedAtWallMs'] !== 'number') return null;
    const screen = parseHmiScreen(obj['screen']);
    if (!screen.ok) return null;
    return { etag: obj['etag'], screen: screen.screen, savedAtWallMs: obj['savedAtWallMs'] };
  } catch {
    return null;
  }
}

export function saveDraft(
  storage: DraftStorage,
  screenId: string,
  draft: HmiDraft,
): boolean {
  try {
    storage.setItem(hmiDraftKey(screenId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(storage: DraftStorage, screenId: string): void {
  try {
    storage.removeItem(hmiDraftKey(screenId));
  } catch {
    // localStorage không dùng được — bản nháp đã mất, không chặn.
  }
}

export type HmiImportResult =
  | { ok: true; screen: HmiScreen }
  | { ok: false; code: 'HMI-EXPORT-001' | 'HMI-EXPORT-002' | 'HMI-EXPORT-003' | 'HMI-EXPORT-004'; message: string };

/**
 * Import file màn hình từ chuỗi text. `targetId` (khi có) là id đích:
 * id trong file khác đích → HMI-EXPORT-004.
 */
export function parseHmiImport(text: string, targetId?: string): HmiImportResult {
  if (new TextEncoder().encode(text).length > HMI_MAX_IMPORT_BYTES) {
    return { ok: false, code: 'HMI-EXPORT-001', message: 'File import vượt giới hạn 2 MB' };
  }
  const parsed = parseScreenJson(text);
  if (!parsed.ok) {
    // JSON hỏng (parse lỗi) vs schema sai: phân biệt bằng message đầu.
    const first = parsed.diagnostics[0];
    const isJsonError = first?.message.startsWith('JSON màn hình không parse được') ?? false;
    return {
      ok: false,
      code: isJsonError ? 'HMI-EXPORT-002' : 'HMI-EXPORT-003',
      message: first?.message ?? 'File import không hợp lệ',
    };
  }
  if (targetId !== undefined && parsed.screen.id !== targetId) {
    return {
      ok: false,
      code: 'HMI-EXPORT-004',
      message: `Id trong file '${parsed.screen.id}' khác id đích '${targetId}'`,
    };
  }
  return { ok: true, screen: parsed.screen };
}

/** Export màn hình ra file: tên file + nội dung JSON tất định. */
export function exportHmiScreen(screen: HmiScreen): { filename: string; text: string } {
  return { filename: `${screen.id}.json`, text: stringifyScreen(screen) };
}

export interface WidgetHit {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Cờ locked của chính widget (preview kéo: locked đứng yên). */
  locked: boolean;
  /** Id group cha trực tiếp; undefined ở cấp cao nhất. */
  parentId?: string | undefined;
}

/** Vị trí tuyệt đối của mọi widget (group cộng dồn offset), theo thứ tự vẽ. */
export function absoluteWidgets(screen: HmiScreen): WidgetHit[] {
  const out: WidgetHit[] = [];
  const walk = (widgets: readonly HmiWidget[], ox: number, oy: number, parentId?: string): void => {
    for (const w of widgets) {
      out.push({ id: w.id, x: ox + w.x, y: oy + w.y, w: w.w, h: w.h, locked: w.locked === true, parentId });
      if (w.type === 'group') walk(w.children, ox + w.x, oy + w.y, w.id);
    }
  };
  walk(screen.widgets, 0, 0);
  return out;
}

/**
 * Widget trên cùng tại điểm (x, y) tuyệt đối (theo thứ tự vẽ — widget sau
 * đè widget trước). Trả null khi không trúng widget nào.
 */
export function hitTestWidget(screen: HmiScreen, x: number, y: number): string | null {
  const hits = absoluteWidgets(screen).filter(
    (w) => x >= w.x && x <= w.x + w.w && y >= w.y && y <= w.y + w.h,
  );
  return hits.length > 0 ? (hits[hits.length - 1]?.id ?? null) : null;
}

/**
 * Gom widget cho clipboard (Phase 3, Q2 A): clone sâu theo tập chọn, tọa độ
 * đổi sang TUYỆT ĐỐI để dán ở cấp cao nhất màn hình khác vẫn đúng vị trí
 * nhìn thấy (con trong group chép riêng không nhảy về gốc tọa độ tương
 * đối). Chọn cả tổ tiên lẫn con thì chỉ lấy tổ tiên.
 */
export function collectClipboardWidgets(screen: HmiScreen, ids: readonly string[]): HmiWidget[] {
  const wanted = new Set(ids);
  const out: HmiWidget[] = [];
  const walk = (widgets: readonly HmiWidget[], ox: number, oy: number, ancestorPicked: boolean): void => {
    for (const w of widgets) {
      const picked = !ancestorPicked && wanted.has(w.id);
      if (picked) {
        out.push({ ...structuredClone(w), x: ox + w.x, y: oy + w.y });
      } else if (w.type === 'group') {
        walk(w.children, ox + w.x, oy + w.y, ancestorPicked);
      }
    }
  };
  walk(screen.widgets, 0, 0, false);
  return out;
}

// Clipboard nội bộ phiên trình duyệt (Q2 A): sống trong module nên qua
// được chuyển màn hình/designer trong cùng phiên, đóng tab là mất. Không
// đọc/ghi clipboard hệ thống, không xin quyền.
let sessionClipboard: HmiWidget[] | null = null;
let pasteSerial = 0;

/** Chép tập chọn vào clipboard phiên; trả số widget đã chép (0 = giữ cũ). */
export function copySelectionToClipboard(screen: HmiScreen, ids: readonly string[]): number {
  const widgets = collectClipboardWidgets(screen, ids);
  if (widgets.length === 0) return 0;
  sessionClipboard = widgets;
  pasteSerial = 0;
  return widgets.length;
}

export function hasDesignerClipboard(): boolean {
  return sessionClipboard !== null && sessionClipboard.length > 0;
}

/**
 * Lấy nội dung dán kế tiếp: clone sâu (sửa bản dán không đụng clipboard)
 * + offset tăng dần 20/40/60… khi dán liên tiếp cùng một lần chép.
 */
export function designerClipboardPaste(): { widgets: HmiWidget[]; offset: number } | null {
  if (!hasDesignerClipboard() || sessionClipboard === null) return null;
  pasteSerial += 1;
  return {
    widgets: structuredClone(sessionClipboard),
    offset: DUPLICATE_OFFSET * pasteSerial,
  };
}

/** Xóa clipboard phiên (test cách ly; UI không gọi). */
export function clearDesignerClipboard(): void {
  sessionClipboard = null;
  pasteSerial = 0;
}
