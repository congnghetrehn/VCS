// Logic thuần thẻ PLCSIM/S7 + sim bar (P5.9a, M5 §11.2) — @vcs/web.
// Tách khỏi component để unit test: suy trạng thái thẻ từ diagnostics wire,
// checklist PUT/GET theo mã lỗi S7, mô tả dải timeScale. Không bịa số:
// field thiếu/không phải số → undefined, UI hiện '—' hoặc trạng thái chưa nối.
import type { CommsAdapterWire } from './api/comms.js';

export type AgentState = 'no-adapter' | 'not-connected' | 'connected';

export interface PlcsimCardState {
  agent: AgentState;
  connected: boolean;
  instanceId: string | undefined;
  endpoint: string | undefined;
  sync: string | undefined;
  operatingMode: string | undefined;
  plcsimVersion: string | undefined;
  apiVersion: string | undefined;
  scaleFactor: number | undefined;
  driftMs: number | undefined;
  rttMsAvg: number | undefined;
  rttMsMax: number | undefined;
  virtualTimeMs: number | undefined;
  cycleCount: number | undefined;
  missingTags: string[];
  /** Chỉ bấm được khi có adapter; stop/reset/tags cần đang nối agent. */
  canRun: boolean;
  canStopReset: boolean;
  canUpdateTags: boolean;
}

export interface S7CardState {
  agent: AgentState;
  connected: boolean;
  pduSize: number | undefined;
  itemCount: number | undefined;
  readRanges: number | undefined;
  watchSize: number | undefined;
  queuedWrites: number | undefined;
  faults: Array<{ code: string; count: number; message: string }>;
  /** Khóa i18n checklist PUT/GET — chỉ khi lỗi S7-E011/0x8104. */
  checklistKeys: string[];
}

function infoOf(a: CommsAdapterWire | undefined): Record<string, unknown> {
  return a?.diagnostics.info ?? {};
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v !== '' ? v : undefined;
}

function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

export function plcsimCardState(a: CommsAdapterWire | undefined): PlcsimCardState {
  const info = infoOf(a);
  const connected = info['connected'] === true;
  return {
    agent: a === undefined ? 'no-adapter' : connected ? 'connected' : 'not-connected',
    connected,
    instanceId: str(info['instanceId']),
    endpoint: str(info['endpoint']),
    sync: str(info['sync']),
    operatingMode: str(info['operatingMode']),
    plcsimVersion: str(info['plcsimVersion']),
    apiVersion: str(info['apiVersion']),
    scaleFactor: num(info['scaleFactor']),
    driftMs: num(info['driftMs']),
    rttMsAvg: num(info['rttMsAvg']),
    rttMsMax: num(info['rttMsMax']),
    virtualTimeMs: num(info['virtualTimeMs']),
    cycleCount: num(info['cycleCount']),
    missingTags: strList(info['missingTags']),
    canRun: a !== undefined,
    canStopReset: a !== undefined && connected,
    canUpdateTags: a !== undefined && connected,
  };
}

/** Checklist PUT/GET (spec §7): chỉ hiện khi CPU từ chối S7-E011/0x81 0x04. */
export function s7ChecklistKeys(
  faults: ReadonlyArray<{ code: string; message: string }>,
): string[] {
  const refused = faults.some(
    (f) => f.code === 'S7-E011' || f.message.includes('0x8104') || f.message.includes('0x81 0x04'),
  );
  if (!refused) return [];
  return [
    'comms.s7.check.putGet',
    'comms.s7.check.optimized',
    'comms.s7.check.download',
    'comms.s7.check.protection',
    'comms.s7.check.rackSlot',
  ];
}

export function s7CardState(a: CommsAdapterWire | undefined): S7CardState {
  const info = infoOf(a);
  const connected = info['connected'] === true;
  const faults = a?.diagnostics.faults ?? [];
  return {
    agent: a === undefined ? 'no-adapter' : connected ? 'connected' : 'not-connected',
    connected,
    pduSize: num(info['pduSize']),
    itemCount: num(info['itemCount']),
    readRanges: num(info['readRanges']),
    watchSize: num(info['watchSize']),
    queuedWrites: num(info['queuedWrites']),
    faults,
    checklistKeys: s7ChecklistKeys(faults),
  };
}

export interface TimeScaleRangeWire {
  min: number;
  max: number;
  locked: boolean;
  reason?: string | undefined;
}

export type SimBarRange =
  | { kind: 'none' }
  | { kind: 'locked'; min: number; max: number; reason: string | undefined }
  | { kind: 'range'; min: number; max: number; reason: string | undefined };

/** Mô tả dải timeScale cho SimBar: không adapter ngoài → không hiện gì. */
export function simBarRange(range: TimeScaleRangeWire | undefined): SimBarRange {
  if (range === undefined) return { kind: 'none' };
  return range.locked || range.min === range.max
    ? { kind: 'locked', min: range.min, max: range.max, reason: range.reason }
    : { kind: 'range', min: range.min, max: range.max, reason: range.reason };
}

/** Số hiển thị: undefined → '—' (không hiện số giả khi chưa nối). */
export function displayNum(v: number | undefined, suffix = ''): string {
  return v === undefined ? '—' : `${String(v)}${suffix}`;
}
