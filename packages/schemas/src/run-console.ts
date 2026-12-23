// Lõi thuần Run console P6.2.4 — @vcs/schemas (M6 §8.2, RC-04/05/06/09).
// Event projection hợp nhất 4 nguồn sẵn có (plant ring, audit append-only,
// InputJournal khi đang ghi, diagnostics phiên) KHÔNG tạo DB/bảng mới.
// Hai trục thời gian tách bạch: simTimeMs (ms mô phỏng, null khi nguồn chỉ
// có wall) và wallAt (ISO wall, null khi nguồn chỉ có sim) — không bao giờ
// suy trục này từ trục kia. Snapshot index schema v1 cho
// `.vcs/snapshots/index.json` (artifact gzip content-addressed ở
// ArtifactStore, Q1=A); đếm ngược lịch lỗi từ FaultInfo mở rộng (Q3=A:
// lịch là trạng thái phiên FaultManager, journal ghi inject/clear).

import { z } from 'zod';
import type { Diagnostic } from './common.js';
import type { FaultInfo } from './fault.js';
import type { JournalEvent } from './recording.js';

// --- Sự kiện hợp nhất -------------------------------------------------------

export const runEventSourceSchema = z.enum(['plant', 'audit', 'journal', 'diagnostic', 'alarm']);
export type RunEventSource = z.infer<typeof runEventSourceSchema>;

export const runEventCategorySchema = z.enum([
  'state',
  'fault',
  'alarm',
  'write',
  'source',
  'control',
  'snapshot',
  'runtime',
  'assert',
  'audit',
  'diagnostic',
  'info',
]);
export type RunEventCategory = z.infer<typeof runEventCategorySchema>;

export const runEventSchema = z.strictObject({
  /** Id tất định theo nguồn: `plant:<chỉ số ring>`, `audit:<id DB>`,
   * `journal:<seq>`, `diagnostic:<seq phiên>`. */
  id: z.string().min(1),
  source: runEventSourceSchema,
  category: runEventCategorySchema,
  kind: z.string().min(1),
  /** Trục sim (ms nguyên ≥ 0); null = nguồn không có mốc sim. */
  simTimeMs: z.number().int().min(0).nullable(),
  /** Trục wall (ISO 8601); null = nguồn không có mốc wall. */
  wallAt: z.string().min(1).nullable(),
  equipment: z.string().min(1).optional(),
  actor: z.string().min(1).optional(),
  role: z.string().min(1).optional(),
  severity: z.enum(['info', 'warning', 'error']).optional(),
  summary: z.string(),
  detail: z.unknown().optional(),
});
export type RunEvent = z.infer<typeof runEventSchema>;

/** Đầu vào plant ring (hình dạng PlantEvent của @vcs/plant, khai cấu trúc
 * ở đây để schemas không phụ thuộc plant). */
export interface PlantEventInput {
  t: number;
  type: 'state' | 'fault' | 'signal' | 'warn' | 'info';
  equipment?: string;
  key?: string;
  from?: unknown;
  to?: unknown;
  msg?: string;
  data?: Record<string, unknown>;
}

export interface AuditEventInput {
  id: number;
  at: string;
  actor: string;
  role: string;
  action: string;
  entity: string;
  detail?: unknown;
}

export interface DiagnosticEventInput {
  diagnostic: Diagnostic;
  /** Seq phiên do server cấp (ring diagnostics trong RAM, không DB). */
  seq: number;
  simTimeMs?: number;
  wallAt?: string;
}

function valueText(v: unknown): string {
  if (v === undefined) return '—';
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v);
  } catch {
    return typeof v;
  }
}

export function projectPlantEvents(events: readonly PlantEventInput[]): RunEvent[] {
  return events.map((e, i) => {
    const category: RunEventCategory =
      e.type === 'fault'
        ? 'fault'
        : e.type === 'state' || e.type === 'signal'
          ? 'state'
          : e.type === 'warn'
            ? 'runtime'
            : 'info';
    const summary =
      e.msg ??
      (e.key !== undefined
        ? `${e.equipment ?? ''}.${e.key}: ${valueText(e.from)} → ${valueText(e.to)}`
        : `${e.type} ${e.equipment ?? ''}`.trim());
    const out: RunEvent = {
      id: `plant:${String(i)}`,
      source: 'plant',
      category,
      kind: `plant.${e.type}`,
      simTimeMs: e.t,
      wallAt: null,
      summary,
    };
    if (e.equipment !== undefined) out.equipment = e.equipment;
    if (e.type === 'warn') out.severity = 'warning';
    const detail: Record<string, unknown> = {};
    if (e.key !== undefined) detail['key'] = e.key;
    if (e.from !== undefined) detail['from'] = e.from;
    if (e.to !== undefined) detail['to'] = e.to;
    if (e.data !== undefined) detail['data'] = e.data;
    if (Object.keys(detail).length > 0) out.detail = detail;
    return out;
  });
}

function auditCategory(action: string): RunEventCategory {
  if (action.startsWith('plant.fault') || action.includes('fault')) return 'fault';
  if (action === 'tag.write' || action === 'plc.write' || action.startsWith('plc.force') || action.startsWith('plc.unforce')) return 'write';
  if (action.includes('source') || action.includes('manual')) return 'source';
  if (action.includes('snapshot')) return 'snapshot';
  if (action.startsWith('sim.') || action.includes('controller') || action.includes('cpu')) return 'control';
  if (action.includes('alarm')) return 'alarm';
  return 'audit';
}

export function projectAuditEvents(items: readonly AuditEventInput[]): RunEvent[] {
  return items.map((a) => {
    const out: RunEvent = {
      id: `audit:${String(a.id)}`,
      source: 'audit',
      category: auditCategory(a.action),
      kind: a.action,
      simTimeMs: null,
      wallAt: a.at,
      actor: a.actor,
      role: a.role,
      summary: `${a.action} ${a.entity}`,
    };
    if (a.detail !== undefined) out.detail = a.detail;
    return out;
  });
}

export interface AlarmEventInput {
  id: number;
  alarmId: string;
  kind: string;
  fromState: string;
  toState: string;
  simMs: number;
  wallAt: string;
  actor?: string | undefined;
  role?: string | undefined;
  value?: number | boolean | undefined;
  detail?: string | undefined;
}

/** Lịch sử alarm append-only → sự kiện hợp nhất (P6.4.1): cả hai trục
 * thật (sim_ms + wall_at cùng hàng DB), category alarm. */
export function projectAlarmEvents(items: readonly AlarmEventInput[]): RunEvent[] {
  return items.map((a) => {
    const out: RunEvent = {
      id: `alarm:${String(a.id)}`,
      source: 'alarm',
      category: 'alarm',
      kind: `alarm.${a.kind}`,
      simTimeMs: a.simMs,
      wallAt: a.wallAt,
      severity: a.kind === 'activated' ? 'warning' : 'info',
      summary: `${a.alarmId} ${a.kind}: ${a.fromState} → ${a.toState}`,
    };
    if (a.actor !== undefined) out.actor = a.actor;
    if (a.role !== undefined) out.role = a.role;
    const detail: Record<string, unknown> = {};
    if (a.value !== undefined) detail['value'] = a.value;
    if (a.detail !== undefined) detail['detail'] = a.detail;
    if (Object.keys(detail).length > 0) out.detail = detail;
    return out;
  });
}

function journalCategory(kind: JournalEvent['kind']): RunEventCategory {
  switch (kind) {
    case 'tag.write':
    case 'plc.write':
    case 'force':
    case 'unforce':
      return 'write';
    case 'fault.inject':
    case 'fault.clear':
    case 'fault.clearAll':
    case 'fault.preset':
      return 'fault';
    case 'source.set':
    case 'manual.set':
      return 'source';
    case 'snapshot.restore':
      return 'snapshot';
    case 'controller.runstop':
    case 'timeScale':
    case 'reset':
      return 'control';
    case 'alarm.ack':
    case 'alarm.shelve':
    case 'alarm.unshelve':
      return 'alarm';
  }
}

function journalSummary(e: JournalEvent): string {
  switch (e.kind) {
    case 'tag.write':
      return `${e.source} ghi ${e.name} = ${valueText(e.value)}`;
    case 'plc.write':
      return `${e.source} ghi PLC ${e.ref} = ${valueText(e.value)}`;
    case 'force':
      return `force ${e.ref} = ${valueText(e.value)}`;
    case 'unforce':
      return `unforce ${e.ref}`;
    case 'fault.inject': {
      const target = e.request.target;
      return 'signal' in target
        ? `tiêm lỗi tín hiệu ${target.type} ${target.equipment}.${target.signal}`
        : `tiêm lỗi thiết bị ${target.equipment}.${target.fault}`;
    }
    case 'fault.clear':
      return `gỡ lỗi ${e.id}`;
    case 'fault.clearAll':
      return 'gỡ mọi lỗi';
    case 'fault.preset':
      return `preset lỗi ${e.preset} cho ${e.equipment}`;
    case 'source.set':
      return `đổi source ${e.equipment}${e.name !== undefined ? `.${e.name}` : ''} → ${e.spec.kind}`;
    case 'manual.set':
      return `đặt manual ${e.equipment}${e.name !== undefined ? `.${e.name}` : ''} = ${valueText(e.value)}`;
    case 'controller.runstop':
      return `controller ${e.controller ?? ''} ${e.action}`.trim();
    case 'timeScale':
      return `timeScale → ${String(e.value)}`;
    case 'reset':
      return 'reset mô phỏng';
    case 'snapshot.restore':
      return 'khôi phục snapshot (journal nhúng snapshot)';
    case 'alarm.ack':
      return `ack alarm ${e.alarmId} (${e.actor}/${e.role})`;
    case 'alarm.shelve':
      return `shelve alarm ${e.alarmId} ${String(e.durationMs)}ms (${e.actor}/${e.role})`;
    case 'alarm.unshelve':
      return `unshelve alarm ${e.alarmId} (${e.actor}/${e.role})`;
  }
}

function journalEquipment(e: JournalEvent): string | undefined {
  switch (e.kind) {
    case 'fault.inject':
      return e.request.target.equipment;
    case 'fault.preset':
    case 'source.set':
    case 'manual.set':
      return e.equipment;
    default:
      return undefined;
  }
}

export function projectJournalEvents(events: readonly JournalEvent[]): RunEvent[] {
  return events.map((e) => {
    const out: RunEvent = {
      id: `journal:${String(e.seq)}`,
      source: 'journal',
      category: journalCategory(e.kind),
      kind: e.kind,
      simTimeMs: e.simTimeMs,
      wallAt: null,
      actor: e.source,
      summary: journalSummary(e),
      // Snapshot nhúng có thể rất lớn: projection chỉ nêu kích thước bước,
      // không nhân bản toàn bộ snapshot vào event log/xuất file.
      detail:
        e.kind === 'snapshot.restore'
          ? { step: e.step, offset: e.offset, applied: e.applied, snapshotEmbedded: true }
          : { step: e.step, offset: e.offset, applied: e.applied },
    };
    const equipment = journalEquipment(e);
    if (equipment !== undefined) out.equipment = equipment;
    return out;
  });
}

export function projectDiagnosticEvents(items: readonly DiagnosticEventInput[]): RunEvent[] {
  return items.map((d) => ({
    id: `diagnostic:${String(d.seq)}`,
    source: 'diagnostic',
    category: d.diagnostic.severity === 'error' ? 'runtime' : 'diagnostic',
    kind: d.diagnostic.code,
    simTimeMs: d.simTimeMs ?? null,
    wallAt: d.wallAt ?? null,
    severity: d.diagnostic.severity,
    summary: `${d.diagnostic.code}: ${d.diagnostic.message}`,
    detail: d.diagnostic,
  }));
}

export interface RunEventProjectionInput {
  plant?: readonly PlantEventInput[];
  audit?: readonly AuditEventInput[];
  journal?: readonly JournalEvent[];
  diagnostics?: readonly DiagnosticEventInput[];
}

/** Gộp 4 nguồn; thứ tự mặc định theo trục sim (mục không có sim xuống cuối,
 * tie-break wall rồi id) — xem sortRunEvents. */
export function projectRunEvents(input: RunEventProjectionInput): RunEvent[] {
  return sortRunEvents(
    [
      ...projectPlantEvents(input.plant ?? []),
      ...projectAuditEvents(input.audit ?? []),
      ...projectJournalEvents(input.journal ?? []),
      ...projectDiagnosticEvents(input.diagnostics ?? []),
    ],
    'sim',
    'asc',
  );
}

export type RunEventAxis = 'sim' | 'wall';

function axisValue(e: RunEvent, axis: RunEventAxis): number | null {
  if (axis === 'sim') return e.simTimeMs;
  if (e.wallAt === null) return null;
  const parsed = Date.parse(e.wallAt);
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * Sắp xếp theo MỘT trục tường minh; mục thiếu trục đó luôn xuống cuối bất kể
 * chiều sắp (không bịa mốc từ trục còn lại). Tie-break: trục còn lại tăng
 * dần (thiếu = cuối), rồi id — tất định.
 */
export function sortRunEvents(
  events: readonly RunEvent[],
  axis: RunEventAxis = 'sim',
  dir: 'asc' | 'desc' = 'asc',
): RunEvent[] {
  const other: RunEventAxis = axis === 'sim' ? 'wall' : 'sim';
  const sign = dir === 'asc' ? 1 : -1;
  return [...events].sort((a, b) => {
    const av = axisValue(a, axis);
    const bv = axisValue(b, axis);
    if (av === null && bv !== null) return 1;
    if (av !== null && bv === null) return -1;
    if (av !== null && bv !== null && av !== bv) return sign * (av - bv);
    const ao = axisValue(a, other);
    const bo = axisValue(b, other);
    if (ao === null && bo !== null) return 1;
    if (ao !== null && bo === null) return -1;
    if (ao !== null && bo !== null && ao !== bo) return ao - bo;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export interface RunEventFilter {
  sources?: readonly RunEventSource[];
  categories?: readonly RunEventCategory[];
  equipment?: string;
  /** Tìm không phân biệt hoa/thường trong summary/kind/id/equipment/actor. */
  text?: string;
  simFromMs?: number;
  simToMs?: number;
  wallFrom?: string;
  wallTo?: string;
  severity?: 'info' | 'warning' | 'error';
}

/**
 * Lọc sự kiện. Khoảng sim chỉ khớp mục CÓ simTimeMs trong khoảng; khoảng
 * wall chỉ khớp mục CÓ wallAt trong khoảng (hai trục không thay nhau).
 */
export function filterRunEvents(
  events: readonly RunEvent[],
  filter: RunEventFilter,
): RunEvent[] {
  const text = filter.text?.trim().toLowerCase();
  const wallFrom = filter.wallFrom !== undefined ? Date.parse(filter.wallFrom) : undefined;
  const wallTo = filter.wallTo !== undefined ? Date.parse(filter.wallTo) : undefined;
  return events.filter((e) => {
    if (filter.sources !== undefined && filter.sources.length > 0 && !filter.sources.includes(e.source)) return false;
    if (filter.categories !== undefined && filter.categories.length > 0 && !filter.categories.includes(e.category)) return false;
    if (filter.equipment !== undefined && filter.equipment !== '' && e.equipment !== filter.equipment) return false;
    if (filter.severity !== undefined && e.severity !== filter.severity) return false;
    if (filter.simFromMs !== undefined && (e.simTimeMs === null || e.simTimeMs < filter.simFromMs)) return false;
    if (filter.simToMs !== undefined && (e.simTimeMs === null || e.simTimeMs > filter.simToMs)) return false;
    if (wallFrom !== undefined && !Number.isNaN(wallFrom)) {
      const w = axisValue(e, 'wall');
      if (w === null || w < wallFrom) return false;
    }
    if (wallTo !== undefined && !Number.isNaN(wallTo)) {
      const w = axisValue(e, 'wall');
      if (w === null || w > wallTo) return false;
    }
    if (text !== undefined && text !== '') {
      const hay = `${e.id} ${e.kind} ${e.summary} ${e.equipment ?? ''} ${e.actor ?? ''}`.toLowerCase();
      if (!hay.includes(text)) return false;
    }
    return true;
  });
}

export function countRunEvents(events: readonly RunEvent[]): {
  total: number;
  bySource: Record<RunEventSource, number>;
  byCategory: Partial<Record<RunEventCategory, number>>;
} {
  const bySource: Record<RunEventSource, number> = { plant: 0, audit: 0, journal: 0, diagnostic: 0, alarm: 0 };
  const byCategory: Partial<Record<RunEventCategory, number>> = {};
  for (const e of events) {
    bySource[e.source] += 1;
    byCategory[e.category] = (byCategory[e.category] ?? 0) + 1;
  }
  return { total: events.length, bySource, byCategory };
}

function csvCell(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** CSV xuất sự kiện: BOM UTF-8 + CRLF (Excel VN), hai cột thời gian tách. */
export function runEventsToCsv(events: readonly RunEvent[]): string {
  const header = 'id,source,category,kind,sim_time_ms,wall_at,equipment,actor,role,severity,summary,detail_json';
  const rows = events.map((e) =>
    [
      e.id,
      e.source,
      e.category,
      e.kind,
      e.simTimeMs === null ? '' : String(e.simTimeMs),
      e.wallAt ?? '',
      e.equipment ?? '',
      e.actor ?? '',
      e.role ?? '',
      e.severity ?? '',
      e.summary,
      e.detail === undefined ? '' : valueText(e.detail),
    ]
      .map(csvCell)
      .join(','),
  );
  return `\uFEFF${[header, ...rows].join('\r\n')}\r\n`;
}

export function runEventsToJson(events: readonly RunEvent[]): string {
  return `${JSON.stringify(
    {
      schema: 'vcs-run-events',
      version: 1,
      note: 'simTimeMs và wallAt là hai trục tách biệt; null = nguồn không có mốc ở trục đó.',
      count: events.length,
      items: events,
    },
    null,
    2,
  )}\n`;
}

// --- Đếm ngược lịch lỗi (Q3) ------------------------------------------------

export interface FaultScheduleView {
  id: string;
  state: FaultInfo['state'];
  /** ms sim còn tới lúc kích hoạt (pending); null khi không pending. */
  activateInMs: number | null;
  /** ms sim còn tới lúc hết duration (active có duration); null nếu không. */
  expiresInMs: number | null;
  /** ms sim đã active; null khi chưa active. */
  activeForMs: number | null;
  /** true khi pending đã quá giờ kích hoạt nhưng chưa có bước advance. */
  overdue: boolean;
}

export function faultScheduleView(fault: FaultInfo, simTimeMs: number): FaultScheduleView {
  const activateAt = fault.activateAtMs ?? fault.sinceMs;
  if (fault.state === 'pending') {
    return {
      id: fault.id,
      state: fault.state,
      activateInMs: Math.max(0, activateAt - simTimeMs),
      expiresInMs: null,
      activeForMs: null,
      overdue: activateAt <= simTimeMs,
    };
  }
  if (fault.state === 'active') {
    return {
      id: fault.id,
      state: fault.state,
      activateInMs: null,
      expiresInMs:
        fault.durationMs !== undefined
          ? Math.max(0, fault.sinceMs + fault.durationMs - simTimeMs)
          : null,
      activeForMs: Math.max(0, simTimeMs - fault.sinceMs),
      overdue: false,
    };
  }
  return {
    id: fault.id,
    state: fault.state,
    activateInMs: null,
    expiresInMs: null,
    activeForMs: null,
    overdue: false,
  };
}

/** Số lịch lỗi sẽ mất khi reset (pending + active; cleared là lịch sử). */
export function countLiveFaultSchedules(faults: readonly FaultInfo[]): {
  pending: number;
  active: number;
  total: number;
} {
  let pending = 0;
  let active = 0;
  for (const f of faults) {
    if (f.state === 'pending') pending += 1;
    else if (f.state === 'active') active += 1;
  }
  return { pending, active, total: pending + active };
}

// --- Source: series CSV chưa hỗ trợ hiện rõ ---------------------------------

/** Loại source UI liệt kê; `series-csv` có trong spec §8.2 nhưng engine
 * chưa hỗ trợ — hiện rõ RUN-W001, không giả lập im lặng. */
export const RUN_SOURCE_KINDS = [
  { kind: 'manual', supported: true },
  { kind: 'const', supported: true },
  { kind: 'ramp', supported: true },
  { kind: 'sine', supported: true },
  { kind: 'link', supported: true },
  { kind: 'series-csv', supported: false },
] as const;
export type RunSourceKind = (typeof RUN_SOURCE_KINDS)[number]['kind'];

// --- Snapshot index (Q1) -----------------------------------------------------

export const snapshotControllerSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.enum(['builtin', 'external']),
  snapshot: z.boolean(),
  deterministic: z.boolean(),
});
export type SnapshotController = z.infer<typeof snapshotControllerSchema>;

export const snapshotEntrySchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  /** sha256 của artifact gzip (content-addressed, ArtifactStore). */
  artifactId: z.string().regex(/^[0-9a-f]{64}$/),
  createdAt: z.string().min(1),
  createdBy: z.string().min(1).optional(),
  simTimeMs: z.number().int().min(0),
  stepCount: z.number().int().min(0),
  stepMs: z.number().int().min(1),
  seed: z.number().int().optional(),
  projectHash: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  sizeBytes: z.number().int().min(0),
  controllers: z.array(snapshotControllerSchema),
  note: z.string().max(500).optional(),
});
export type SnapshotEntry = z.infer<typeof snapshotEntrySchema>;

export const snapshotIndexSchema = z
  .strictObject({
    schema: z.literal('vcs-snapshot-index'),
    version: z.literal(1),
    items: z.array(snapshotEntrySchema),
  })
  .superRefine((idx, ctx) => {
    const seen = new Set<string>();
    idx.items.forEach((item, i) => {
      if (seen.has(item.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['items', i, 'id'],
          message: `snapshot id '${item.id}' trùng trong index`,
        });
      }
      seen.add(item.id);
    });
  });
export type SnapshotIndex = z.infer<typeof snapshotIndexSchema>;

export const EMPTY_SNAPSHOT_INDEX: SnapshotIndex = {
  schema: 'vcs-snapshot-index',
  version: 1,
  items: [],
};

export class SnapshotIndexError extends Error {
  readonly code = 'RUN-E003';
  constructor(message: string) {
    super(`RUN-E003: ${message}`);
    this.name = 'SnapshotIndexError';
  }
}

/** Parse index từ đĩa; sai bất kỳ đâu → RUN-E003 nêu vị trí, không trả một phần. */
export function parseSnapshotIndex(text: string): SnapshotIndex {
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    throw new SnapshotIndexError(
      'index snapshot .vcs/snapshots/index.json không phải JSON hợp lệ — kiểm tra file có bị cắt/sửa tay không, hoặc xóa index để bắt đầu lại (artifact còn trong .vcs/artifacts)',
    );
  }
  const parsed = snapshotIndexSchema.safeParse(raw);
  if (!parsed.success) {
    throw new SnapshotIndexError(
      `index snapshot sai schema: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  }
  return parsed.data;
}

/** Serialize tất định: items sắp theo createdAt rồi id, LF cuối file. */
export function serializeSnapshotIndex(index: SnapshotIndex): string {
  const items = [...index.items].sort((a, b) =>
    a.createdAt === b.createdAt
      ? a.id < b.id
        ? -1
        : a.id > b.id
          ? 1
          : 0
      : a.createdAt < b.createdAt
        ? -1
        : 1,
  );
  return `${JSON.stringify({ schema: index.schema, version: index.version, items }, null, 2)}\n`;
}

export function upsertSnapshotEntry(index: SnapshotIndex, entry: SnapshotEntry): SnapshotIndex {
  const items = index.items.filter((i) => i.id !== entry.id);
  items.push(entry);
  return { ...index, items };
}

export function removeSnapshotEntry(
  index: SnapshotIndex,
  id: string,
): { index: SnapshotIndex; removed: SnapshotEntry | undefined } {
  const removed = index.items.find((i) => i.id === id);
  return { index: { ...index, items: index.items.filter((i) => i.id !== id) }, removed };
}

/**
 * Capability khóa snapshot (Q1): có controller ngoài mà
 * capabilities.snapshot=false → chặn tạo/khôi phục (trạng thái PLC ngoài
 * không khôi phục được, hiện rõ thay vì snapshot một phần trông như đủ).
 * Không controller nào / toàn builtin → cho phép.
 */
export function snapshotCapability(controllers: readonly SnapshotController[]): {
  allowed: boolean;
  blockers: string[];
  deterministic: boolean;
} {
  const blockers = controllers
    .filter((c) => c.kind === 'external' && !c.snapshot)
    .map((c) => c.id);
  return {
    allowed: blockers.length === 0,
    blockers,
    deterministic: controllers.every((c) => c.deterministic),
  };
}

export const snapshotCreateBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(200),
  note: z.string().trim().max(500).optional(),
});
export type SnapshotCreateBody = z.infer<typeof snapshotCreateBodySchema>;

// --- Query API sự kiện -------------------------------------------------------

export const runEventsQuerySchema = z.strictObject({
  source: z
    .union([runEventSourceSchema, z.array(runEventSourceSchema)])
    .optional()
    .transform((v) => (v === undefined ? undefined : Array.isArray(v) ? v : [v])),
  category: z
    .union([runEventCategorySchema, z.array(runEventCategorySchema)])
    .optional()
    .transform((v) => (v === undefined ? undefined : Array.isArray(v) ? v : [v])),
  equipment: z.string().min(1).optional(),
  text: z.string().max(200).optional(),
  severity: z.enum(['info', 'warning', 'error']).optional(),
  simFromMs: z.coerce.number().int().min(0).optional(),
  simToMs: z.coerce.number().int().min(0).optional(),
  wallFrom: z.string().min(1).optional(),
  wallTo: z.string().min(1).optional(),
  axis: z.enum(['sim', 'wall']).default('sim'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  limit: z.coerce.number().int().min(1).max(5000).default(500),
  offset: z.coerce.number().int().min(0).default(0),
  format: z.enum(['json', 'csv', 'json-export']).default('json'),
});
export type RunEventsQuery = z.infer<typeof runEventsQuerySchema>;
