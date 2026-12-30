// Store Zustand — @vcs/web (M0 §8.3).
// Store thuần (không logic mô phỏng): defs + values theo chỉ số def,
// sim state, diagnostics, lỗi cuối, trạng thái kết nối, bộ lọc, i18n/theme.
// Cập nhật store NGAY khi message tới (OQ-060); React chỉ render lại tối
// đa 1 lần/frame qua rAF (cờ renderTick — component subscribe tick rồi đọc
// getState() lúc render). Ô vừa đổi nằm trong `changed` (nháy 800 ms).

import { create } from 'zustand';
import type { SimState, TagValue } from '@vcs/schemas';
import type { Lang } from './i18n/index.js';
import type { ConnectionStatus, ViewMessage } from './ws-client.js';
import type {
  CommsAdapterWire,
  CommsGatewayWire,
  CommsLogEntryWire,
} from './api/comms.js';

/** Số mục log comms tối đa giữ trong store (hiển thị mới nhất trước). */
export const COMMS_LOG_CAP = 200;

export type SnapshotDef = Extract<
  ViewMessage,
  { type: 'tags.snapshot' }
>['defs'][number];

/**
 * Diagnostic nhận qua WS — kiểu suy ra từ schema zod. Không dùng
 * `Diagnostic` của schemas ở đây: zod suy ra `file?: string | undefined`
 * còn interface `Diagnostic` khai `file?: string`; với
 * `exactOptionalPropertyTypes` hai kiểu không gán được cho nhau.
 */
export type WsDiagnostic = Extract<
  ViewMessage,
  { type: 'diagnostics' }
>['items'][number];

export type SnapshotMessage = Extract<ViewMessage, { type: 'tags.snapshot' }>;
export type DeltaMessage = Extract<ViewMessage, { type: 'tags.delta' }>;
export type DiagnosticsMessage = Extract<ViewMessage, { type: 'diagnostics' }>;

/** Giao diện khung M6 (P6.0.4 Q2=A): sáng/tối/HMI-calm ISA-101-like. */
export type Theme = 'light' | 'dark' | 'hmi-calm';

/** Thời gian ô đổi giữ class flash (ms). */
export const FLASH_MS = 800;

export type PlcValuesMessage = Extract<ViewMessage, { type: 'plc.values' }>;

export type TestProgressMessage = Extract<ViewMessage, { type: 'test.progress' }>;

export type CommsStatusMessage = Extract<ViewMessage, { type: 'comms.status' }>;

export type CommsLogMessage = Extract<ViewMessage, { type: 'comms.log' }>;

export interface SimStoreState {
  defs: SnapshotDef[];
  values: Map<number, TagValue>;
  sim: SimState | null;
  projectName: string;
  projectLanguage: Lang;
  connection: ConnectionStatus;
  diagnostics: WsDiagnostic[];
  lastError: string | null;
  /** Chỉ số def đổi ở delta gần nhất (để nháy ô). */
  changed: Set<number>;
  /** null = chưa chọn: dùng projectLanguage (OQ-063). */
  lang: Lang | null;
  theme: Theme;
  filterQuery: string;
  filterController: string;
  filterArea: string;
  /** Tăng tối đa 1 lần/frame; component subscribe tick để render lại. */
  renderTick: number;
  /** P1.7 — PLC Workspace: file trong plc/ (từ POST /api/v1/plc/build). */
  plcFiles: string[];
  /** File đang mở trong editor (đường dẫn tương đối trong plc/). */
  plcCurrentPath: string | null;
  /** Nội dung editor hiện tại. */
  plcCurrentContent: string;
  /** Nội dung đã lưu trên server của file đang mở (để tính plcDirty). */
  plcSavedContent: string;
  /** true khi nội dung editor khác nội dung đã lưu. */
  plcDirty: boolean;
  /** Diagnostics của lần Build gần nhất (POST /api/v1/plc/build). */
  plcDiagnostics: WsDiagnostic[];
  /** Ref đang Watch theo thứ tự đăng ký (khớp chỉ số plc.values). */
  plcWatchRefs: string[];
  /** Giá trị Watch theo chỉ số (như values nhưng theo thứ tự plcWatchRefs). */
  plcWatchValues: Map<number, TagValue>;
  /** Ref đang bị force (đặt qua UI — badge; server không gửi trạng thái này). */
  plcForced: Set<string>;
  /** P0.9 — PWA: true khi SW mới đang chờ (banner cập nhật). */
  updateAvailable: boolean;
  /** P0.9 — PWA: chế độ kiosk (?kiosk=1). */
  kiosk: boolean;
  /** P0.9 — PWA: thiết bị có Wake Lock API không. */
  wakeLockSupported: boolean;
  /** P0.9 — PWA: Wake Lock đang giữ không. */
  wakeLockHeld: boolean;

  /** P3.8 — tiến độ chạy test gần nhất qua WS `test.progress`. */
  testProgress: TestProgressMessage | null;
  setTestProgress(msg: TestProgressMessage): void;

  /** P4.6 — danh sách gateway đầy đủ (REST GET /api/v1/comms/gateways). */
  commsGateways: CommsGatewayWire[];
  /** P4.6 — adapter ngoài (REST GET /api/v1/comms/gateways). */
  commsAdapters: CommsAdapterWire[];
  /** P4.6 — log comms (mới nhất cuối, tối đa COMMS_LOG_CAP mục). */
  commsLog: CommsLogEntryWire[];
  setCommsList(list: { gateways: CommsGatewayWire[]; adapters: CommsAdapterWire[] }): void;
  /** WS `comms.status`: cập nhật state/stats/endpoints của gateway đã biết. */
  applyCommsStatus(msg: CommsStatusMessage): void;
  /** WS `comms.log`: thêm mục mới, cắt cũ nhất khi vượt COMMS_LOG_CAP. */
  appendCommsLog(msg: CommsLogMessage): void;
  /** Xóa toàn bộ log comms trong store (sau POST /api/v1/comms/log/clear). */
  clearCommsLog(): void;

  setUpdateAvailable(value: boolean): void;
  setKiosk(value: boolean): void;
  setWakeLock(supported: boolean, held: boolean): void;

  applySnapshot(msg: SnapshotMessage): void;
  applyDelta(msg: DeltaMessage): void;
  applyState(sim: SimState): void;
  setPlcFiles(files: string[]): void;
  openPlcFile(path: string, content: string): void;
  setPlcContent(content: string): void;
  markPlcSaved(): void;
  /** Bỏ sửa chưa lưu (dirty guard OQ-712): nội dung về bản đã lưu. */
  discardPlcEdits(): void;
  setPlcDiagnostics(items: WsDiagnostic[]): void;
  setPlcWatch(refs: string[]): void;
  applyPlcValues(msg: PlcValuesMessage): void;
  markPlcForced(ref: string, forced: boolean): void;
  applyDiagnostics(msg: DiagnosticsMessage): void;
  setConnection(status: ConnectionStatus): void;
  setProject(name: string, language: Lang): void;
  setLastError(message: string | null): void;
  setLang(lang: Lang): void;
  setTheme(theme: Theme): void;
  setFilter(partial: {
    query?: string;
    controller?: string;
    area?: string;
  }): void;
  clearChanged(): void;
}

let rafId: number | null = null;
let flashTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleRender(): void {
  if (typeof requestAnimationFrame === 'function') {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      useSimStore.setState((s) => ({ renderTick: s.renderTick + 1 }));
    });
    return;
  }
  // Môi trường không có rAF (test node): tăng tick đồng bộ.
  useSimStore.setState((s) => ({ renderTick: s.renderTick + 1 }));
}

function scheduleClearChanged(): void {
  if (flashTimer !== null) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    flashTimer = null;
    useSimStore.getState().clearChanged();
  }, FLASH_MS);
}

export const useSimStore = create<SimStoreState>()((set) => ({
  defs: [],
  values: new Map(),
  sim: null,
  projectName: '',
  projectLanguage: 'vi',
  connection: 'disconnected',
  diagnostics: [],
  lastError: null,
  changed: new Set(),
  lang: null,
  theme: 'light',
  filterQuery: '',
  filterController: 'all',
  filterArea: 'all',
  renderTick: 0,
  plcFiles: [],
  plcCurrentPath: null,
  plcCurrentContent: '',
  plcSavedContent: '',
  plcDirty: false,
  plcDiagnostics: [],
  plcWatchRefs: [],
  plcWatchValues: new Map(),
  plcForced: new Set(),
  updateAvailable: false,
  kiosk: false,
  wakeLockSupported: false,
  wakeLockHeld: false,
  testProgress: null,
  commsGateways: [],
  commsAdapters: [],
  commsLog: [],

  applySnapshot(msg) {
    const values = new Map<number, TagValue>();
    msg.values.forEach((v, i) => {
      values.set(i, v);
    });
    set({ defs: msg.defs, values, changed: new Set() });
    scheduleRender();
  },

  applyDelta(msg) {
    const state = useSimStore.getState();
    const changed = new Set<number>();
    for (const [index, value] of msg.changes) {
      if (state.values.get(index) !== value) {
        state.values.set(index, value);
        changed.add(index);
      }
    }
    if (changed.size === 0) return;
    set({ changed });
    scheduleClearChanged();
    scheduleRender();
  },

  applyState(sim) {
    set({ sim });
    scheduleRender();
  },

  applyDiagnostics(msg) {
    const state = useSimStore.getState();
    const known = new Set(state.diagnostics.map((d) => `${d.code}\n${d.message}`));
    const fresh = msg.items.filter((d) => !known.has(`${d.code}\n${d.message}`));
    if (fresh.length === 0) return;
    set({ diagnostics: [...state.diagnostics, ...fresh] });
    scheduleRender();
  },

  setConnection(status) {
    set({ connection: status });
    scheduleRender();
  },

  setProject(name, language) {
    set({ projectName: name, projectLanguage: language });
    scheduleRender();
  },

  setLastError(message) {
    set({ lastError: message });
    scheduleRender();
  },

  setLang(lang) {
    set({ lang });
    scheduleRender();
  },

  setTheme(theme) {
    set({ theme });
    scheduleRender();
  },

  setFilter(partial) {
    set((s) => ({
      filterQuery: partial.query ?? s.filterQuery,
      filterController: partial.controller ?? s.filterController,
      filterArea: partial.area ?? s.filterArea,
    }));
    scheduleRender();
  },

  clearChanged() {
    set({ changed: new Set() });
    scheduleRender();
  },

  // P1.7 — PLC Workspace (state thuần, không gọi mạng/WS ở đây).
  setPlcFiles(files) {
    set({ plcFiles: [...files] });
    scheduleRender();
  },

  openPlcFile(path, content) {
    set({ plcCurrentPath: path, plcCurrentContent: content, plcSavedContent: content, plcDirty: false });
    scheduleRender();
  },

  setPlcContent(content) {
    const s = useSimStore.getState();
    set({ plcCurrentContent: content, plcDirty: content !== s.plcSavedContent });
    scheduleRender();
  },

  markPlcSaved() {
    const s = useSimStore.getState();
    set({ plcSavedContent: s.plcCurrentContent, plcDirty: false });
    scheduleRender();
  },

  discardPlcEdits() {
    const s = useSimStore.getState();
    set({ plcCurrentContent: s.plcSavedContent, plcDirty: false });
    scheduleRender();
  },

  setPlcDiagnostics(items) {
    set({ plcDiagnostics: [...items] });
    scheduleRender();
  },

  setPlcWatch(refs) {
    set({ plcWatchRefs: [...refs], plcWatchValues: new Map() });
    scheduleRender();
  },

  applyPlcValues(msg) {
    const state = useSimStore.getState();
    for (const [index, value] of msg.values) {
      state.plcWatchValues.set(index, value);
    }
    scheduleRender();
  },

  markPlcForced(ref, forced) {
    const state = useSimStore.getState();
    const next = new Set(state.plcForced);
    if (forced) next.add(ref);
    else next.delete(ref);
    set({ plcForced: next });
    scheduleRender();
  },

  // P0.9 — PWA (state thuần, không gọi mạng ở đây).
  setUpdateAvailable(value) {
    set({ updateAvailable: value });
    scheduleRender();
  },

  // P3.8 — tiến độ chạy test qua WS (chỉ quan sát, không chạm kết quả).
  setTestProgress(msg) {
    set({ testProgress: msg });
    scheduleRender();
  },

  // P4.6 — comms: danh sách REST + cập nhật trạng thái/log qua WS.
  setCommsList(list) {
    set({ commsGateways: list.gateways, commsAdapters: list.adapters });
    scheduleRender();
  },

  applyCommsStatus(msg) {
    const byId = new Map(msg.gateways.map((g) => [g.id, g]));
    set((s) => ({
      commsGateways: s.commsGateways.map((g) => {
        const fresh = byId.get(g.id);
        if (fresh === undefined) return g;
        return { ...g, state: fresh.stats.state, stats: fresh.stats, endpoints: fresh.endpoints };
      }),
    }));
    scheduleRender();
  },

  appendCommsLog(msg) {
    set((s) => {
      // Dedupe theo (tWallMs, gateway, summary): mục đã có từ REST history
      // không hiện 2 lần khi WS đẩy lại cùng mục.
      const seen = new Set(s.commsLog.map((e) => `${String(e.tWallMs)}|${e.gateway}|${e.summary}`));
      const fresh = msg.entries.filter((e) => {
        const key = `${String(e.tWallMs)}|${e.gateway}|${e.summary}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      if (fresh.length === 0) return s;
      const next = [...s.commsLog, ...fresh];
      if (next.length > COMMS_LOG_CAP) next.splice(0, next.length - COMMS_LOG_CAP);
      return { commsLog: next };
    });
    scheduleRender();
  },

  clearCommsLog() {
    set({ commsLog: [] });
    scheduleRender();
  },

  setKiosk(value) {
    set({ kiosk: value });
    scheduleRender();
  },

  setWakeLock(supported, held) {
    set({ wakeLockSupported: supported, wakeLockHeld: held });
    scheduleRender();
  },
}));

/** Ngôn ngữ hiệu dụng: lựa chọn đã lưu thắng project.language (OQ-063). */
export function effectiveLang(state: SimStoreState): Lang {
  return state.lang ?? state.projectLanguage;
}

/**
 * Đăng ký render lại tối đa 1 lần/frame (renderTick); đọc state qua
 * getState() lúc render (OQ-060).
 */
export function useSimSnapshot(): SimStoreState {
  useSimStore((s) => s.renderTick);
  return useSimStore.getState();
}

/**
 * Chỉ số def sau lọc (OQ-070): chuỗi lọc khớp tên hoặc mô tả, substring
 * không phân biệt hoa/thường; controller/vùng đơn chọn; kết hợp AND.
 */
export function selectFilteredIndices(state: SimStoreState): number[] {
  const q = state.filterQuery.trim().toLowerCase();
  const out: number[] = [];
  state.defs.forEach((def, i) => {
    if (state.filterController !== 'all' && def.controller !== state.filterController) return;
    if (state.filterArea !== 'all' && def.area !== state.filterArea) return;
    if (q !== '') {
      const hay = `${def.name} ${def.description ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return;
    }
    out.push(i);
  });
  return out;
}
