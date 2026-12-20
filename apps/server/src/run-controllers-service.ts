// View controller run console — @vcs/server (M6 §8.2 RC-09, P6.2.4):
// trạng thái/scan/fault/capability/timeScale từ instance thật;
// RTT/drift/missing chỉ đọc từ diagnostics.info thật của adapter,
// thiếu nguồn đo → null + lý do, không bịa số.
import { isIntrospectable } from '@vcs/kernel';
import type { SimulationService } from './sim-service.js';

export interface ControllerActionView {
  action: 'run' | 'stop' | 'reset';
  available: boolean;
  reason?: string;
}

export interface ControllerView {
  id: string;
  kind: 'builtin' | 'external';
  mode: 'builtin' | 'external';
  vendor?: string;
  model?: string;
  adapter?: string;
  state: string;
  scanCount: number;
  lastScanSimMs: number;
  faults: Array<{ code: string; message: string; count: number }>;
  capabilities: { snapshot: boolean; deterministic: boolean };
  timeScale: { min: number; max: number; locked: boolean } | null;
  metrics: {
    rttMsAvg: number | null;
    rttMsMax: number | null;
    driftMs: number | null;
    missingTags: string[] | null;
    missingReason?: string;
  };
  info: Record<string, unknown>;
  actions: ControllerActionView[];
}

export interface ControllersView {
  simTimeMs: number;
  state: string;
  items: ControllerView[];
}

function numInfo(info: Record<string, unknown>, keys: string[]): number | null {
  for (const k of keys) {
    const v = info[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
}

function sanitizeInfo(info: Record<string, unknown> | undefined): Record<string, unknown> {
  if (info === undefined) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(info)) {
    if (/password|secret|token|credential/i.test(k)) continue;
    if (
      v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ||
      (Array.isArray(v) && v.every((x) => typeof x === 'string' || typeof x === 'number'))
    ) {
      out[k] = v;
    }
  }
  return out;
}

export function controllersView(service: SimulationService): ControllersView {
  const { defs, controllers } = service.controllerData();
  return {
    simTimeMs: service.simTimeMs,
    state: service.state,
    items: controllers.map((c, i) => {
      const def = defs[i];
      const d = c.getDiagnostics();
      const info = sanitizeInfo(d.info);
      const missingRaw = info['missingTags'] ?? info['missingNodes'];
      const missingTags = Array.isArray(missingRaw)
        ? missingRaw.filter((x): x is string => typeof x === 'string')
        : null;
      const rttMsAvg = numInfo(info, ['rttMsAvg', 'rttAvgMs']);
      const rttMsMax = numInfo(info, ['rttMsMax', 'rttMaxMs']);
      const driftMs = numInfo(info, ['driftMs']);
      const metrics: ControllerView['metrics'] = {
        rttMsAvg, rttMsMax, driftMs, missingTags,
      };
      if (rttMsAvg === null && driftMs === null && missingTags === null) {
        metrics.missingReason = 'chưa có nguồn đo RTT/drift/missing cho controller này';
      }
      const isPlcsim = def?.mode === 'external' && def.adapter === 'plcsim-advanced';
      const builtinReady = c.kind === 'builtin' && isIntrospectable(c);
      const actions: ControllerActionView[] = (['run', 'stop', 'reset'] as const).map((action) => {
        if (builtinReady) {
          if (action === 'reset' && service.state === 'RUNNING') {
            return { action, available: false, reason: 'mô phỏng đang RUNNING — tạm dừng trước khi reset' };
          }
          return { action, available: true };
        }
        if (isPlcsim) return { action, available: true };
        return {
          action,
          available: false,
          reason: c.kind === 'external'
            ? 'lệnh CPU chỉ hỗ trợ PLCSIM Advanced; adapter này không có đường run/stop/reset'
            : 'controller builtin không có introspection run/stop',
        };
      });
      const view: ControllerView = {
        id: c.id,
        kind: c.kind,
        mode: def?.mode ?? c.kind,
        state: d.state,
        scanCount: d.scanCount,
        lastScanSimMs: d.lastScanSimMs,
        faults: d.faults,
        capabilities: {
          snapshot: c.capabilities?.snapshot ?? c.kind === 'builtin',
          deterministic: c.capabilities?.deterministic ?? c.kind === 'builtin',
        },
        timeScale: c.timeScale !== undefined ? { ...c.timeScale } : null,
        metrics,
        info,
        actions,
      };
      if (def?.mode === 'builtin') {
        view.vendor = def.vendor;
        if (def.model !== undefined) view.model = def.model;
      }
      if (def?.mode === 'external') view.adapter = def.adapter;
      return view;
    }),
  };
}
