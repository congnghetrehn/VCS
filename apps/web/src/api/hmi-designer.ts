// Helper designer HMI thuần (P4.8, §11.7/§12): bản nháp autosave
// (localStorage) + import/export file màn hình (mã HMI-EXPORT-*).
// Thuần, không DOM: localStorage tiêm vào được (test dùng Map giả).
// - HMI-EXPORT-001: file import vượt 2 MB.
// - HMI-EXPORT-002: file import không phải JSON hợp lệ.
// - HMI-EXPORT-003: JSON không đúng schema màn hình/symbol.
// - HMI-EXPORT-004: id trong file khác id đích.
import {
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
