// Test lõi Run console P6.2.4: projection 4 nguồn, hai trục tách, lọc,
// xuất CSV/JSON, đếm ngược lịch lỗi, snapshot index/capability.
import { describe, expect, it } from 'vitest';
import type { FaultInfo } from './fault.js';
import type { JournalEvent } from './recording.js';
import {
  EMPTY_SNAPSHOT_INDEX,
  RUN_SOURCE_KINDS,
  SnapshotIndexError,
  countLiveFaultSchedules,
  countRunEvents,
  faultScheduleView,
  filterRunEvents,
  parseSnapshotIndex,
  projectAuditEvents,
  projectDiagnosticEvents,
  projectJournalEvents,
  projectPlantEvents,
  projectRunEvents,
  removeSnapshotEntry,
  runEventsQuerySchema,
  runEventsToCsv,
  runEventsToJson,
  serializeSnapshotIndex,
  snapshotCapability,
  sortRunEvents,
  upsertSnapshotEntry,
  type RunEvent,
  type SnapshotEntry,
} from './run-console.js';

const plant = [
  { t: 1000, type: 'state' as const, equipment: 'CR01', key: 'state', from: 'STOPPED', to: 'RUNNING' },
  { t: 2000, type: 'fault' as const, equipment: 'CR01', msg: 'Lỗi F-0001 bật.' },
  { t: 3000, type: 'warn' as const, equipment: 'BC01', msg: 'cảnh báo plant' },
  { t: 4000, type: 'info' as const, msg: 'thông tin' },
  { t: 5000, type: 'signal' as const, equipment: 'CT01', key: 'raw', from: 0, to: 10 },
];
const audit = [
  { id: 7, at: '2026-12-20T16:00:00.000Z', actor: 'An', role: 'engineer', action: 'tag.write', entity: 'START_CR01', detail: { value: true } },
  { id: 8, at: '2026-12-20T16:01:00.000Z', actor: 'Bình', role: 'instructor', action: 'plant.fault.inject', entity: 'CR01' },
  { id: 9, at: '2026-12-20T16:02:00.000Z', actor: 'An', role: 'engineer', action: 'snapshot.created', entity: 'snap-1' },
];
const journal: JournalEvent[] = [
  { seq: 0, step: 10, offset: 10, simTimeMs: 100, source: 'hmi', applied: 'immediate', kind: 'tag.write', name: 'START_CR01', value: true },
  { seq: 1, step: 20, offset: 20, simTimeMs: 200, source: 'watch', applied: 'immediate', kind: 'force', ref: 'M0.0', value: false },
  { seq: 2, step: 30, offset: 30, simTimeMs: 300, source: 'api', applied: 'immediate', kind: 'fault.inject', request: { target: { equipment: 'CR01', fault: 'overload' }, when: { at: 'after', afterMs: 5000 }, durationMs: 2000 } },
  { seq: 3, step: 40, offset: 40, simTimeMs: 400, source: 'api', applied: 'immediate', kind: 'source.set', equipment: 'CT01', spec: { kind: 'ramp', from: 0, to: 100, durationMs: 1000 } },
  { seq: 4, step: 50, offset: 50, simTimeMs: 500, source: 'api', applied: 'immediate', kind: 'snapshot.restore', snapshot: { big: 'x'.repeat(100) } },
  { seq: 5, step: 60, offset: 60, simTimeMs: 600, source: 'gateway', applied: 'step', kind: 'reset' },
];
const diagnostics = [
  { seq: 0, simTimeMs: 1500, wallAt: '2026-12-20T16:00:30.000Z', diagnostic: { code: 'SIM-E001', severity: 'error' as const, message: 'lỗi runtime' } },
  { seq: 1, diagnostic: { code: 'PL-W001', severity: 'warning' as const, message: 'role chưa gán' } },
];

describe('projection từng nguồn', () => {
  it('plant state: category/kind/trục sim, wall null', () => {
    const [e] = projectPlantEvents(plant);
    expect(e).toMatchObject({ id: 'plant:0', source: 'plant', category: 'state', kind: 'plant.state', simTimeMs: 1000, wallAt: null, equipment: 'CR01' });
    expect(e?.summary).toContain('STOPPED → RUNNING');
  });
  it('plant fault → category fault', () => {
    expect(projectPlantEvents(plant)[1]?.category).toBe('fault');
  });
  it('plant warn → runtime + severity warning', () => {
    expect(projectPlantEvents(plant)[2]).toMatchObject({ category: 'runtime', severity: 'warning' });
  });
  it('plant info → info, không equipment', () => {
    const e = projectPlantEvents(plant)[3];
    expect(e?.category).toBe('info');
    expect(e?.equipment).toBeUndefined();
  });
  it('plant signal → state', () => {
    expect(projectPlantEvents(plant)[4]?.category).toBe('state');
  });
  it('audit tag.write → write, sim null, actor/role giữ', () => {
    expect(projectAuditEvents(audit)[0]).toMatchObject({ id: 'audit:7', category: 'write', simTimeMs: null, actor: 'An', role: 'engineer' });
  });
  it('audit fault → fault; snapshot → snapshot', () => {
    const items = projectAuditEvents(audit);
    expect(items[1]?.category).toBe('fault');
    expect(items[2]?.category).toBe('snapshot');
  });
  it('journal tag.write/force → write + nguồn actor', () => {
    const items = projectJournalEvents(journal);
    expect(items[0]).toMatchObject({ category: 'write', actor: 'hmi', simTimeMs: 100, wallAt: null });
    expect(items[1]?.summary).toContain('force M0.0');
  });
  it('journal fault.inject nêu equipment + fault', () => {
    const e = projectJournalEvents(journal)[2];
    expect(e).toMatchObject({ category: 'fault', equipment: 'CR01' });
    expect(e?.summary).toContain('overload');
  });
  it('journal source.set → source', () => {
    expect(projectJournalEvents(journal)[3]?.category).toBe('source');
  });
  it('journal snapshot.restore không nhân bản snapshot vào detail', () => {
    const e = projectJournalEvents(journal)[4];
    expect(e?.category).toBe('snapshot');
    expect(JSON.stringify(e?.detail)).not.toContain('xxxx');
    expect(e?.detail).toMatchObject({ snapshotEmbedded: true });
  });
  it('journal reset → control', () => {
    expect(projectJournalEvents(journal)[5]?.category).toBe('control');
  });
  it('diagnostic error → runtime, đủ hai trục khi server cấp', () => {
    expect(projectDiagnosticEvents(diagnostics)[0]).toMatchObject({ category: 'runtime', simTimeMs: 1500, wallAt: '2026-12-20T16:00:30.000Z' });
  });
  it('diagnostic startup không mốc → cả hai trục null, không bịa', () => {
    expect(projectDiagnosticEvents(diagnostics)[1]).toMatchObject({ simTimeMs: null, wallAt: null, category: 'diagnostic' });
  });
});

describe('gộp + sắp xếp hai trục', () => {
  const all = projectRunEvents({ plant, audit, journal, diagnostics });
  it('đủ 5+3+6+2=16 mục', () => {
    expect(all).toHaveLength(16);
  });
  it('mặc định trục sim tăng, mục thiếu sim xuống cuối', () => {
    const sims = all.map((e) => e.simTimeMs);
    const firstNull = sims.indexOf(null);
    expect(firstNull).toBeGreaterThan(0);
    expect(sims.slice(firstNull).every((s) => s === null)).toBe(true);
    expect(sims.slice(0, firstNull)).toEqual([...sims.slice(0, firstNull)].sort((a, b) => (a ?? 0) - (b ?? 0)));
  });
  it('trục wall: audit/diagnostic có wall lên trước theo wall, thiếu wall cuối', () => {
    const sorted = sortRunEvents(all, 'wall', 'asc');
    expect(sorted[0]?.id).toBe('audit:7');
    expect(sorted[1]?.id).toBe('diagnostic:0');
    expect(sorted.at(-1)?.wallAt).toBeNull();
  });
  it('desc trục sim đảo thứ tự có sim nhưng thiếu sim vẫn cuối', () => {
    const sorted = sortRunEvents(all, 'sim', 'desc');
    expect(sorted[0]?.simTimeMs).toBe(5000);
    expect(sorted.at(-1)?.simTimeMs).toBeNull();
  });
  it('count theo nguồn/category', () => {
    const c = countRunEvents(all);
    expect(c.bySource).toEqual({ plant: 5, audit: 3, journal: 6, diagnostic: 2, alarm: 0 });
    expect(c.byCategory['fault']).toBe(3);
    expect(c.total).toBe(16);
  });
  it('nguồn rỗng → projection rỗng', () => {
    expect(projectRunEvents({})).toEqual([]);
  });
});

describe('lọc', () => {
  const all = projectRunEvents({ plant, audit, journal, diagnostics });
  it('theo nguồn', () => {
    expect(filterRunEvents(all, { sources: ['audit'] })).toHaveLength(3);
  });
  it('theo category fault gồm plant+audit+journal', () => {
    expect(filterRunEvents(all, { categories: ['fault'] }).map((e) => e.source).sort()).toEqual(['audit', 'journal', 'plant']);
  });
  it('theo equipment CR01', () => {
    const items = filterRunEvents(all, { equipment: 'CR01' });
    expect(items.length).toBeGreaterThanOrEqual(3);
    expect(items.every((e) => e.equipment === 'CR01')).toBe(true);
  });
  it('text không phân biệt hoa/thường', () => {
    expect(filterRunEvents(all, { text: 'start_cr01' }).length).toBeGreaterThanOrEqual(2);
  });
  it('khoảng sim loại mục thiếu sim (audit không lọt)', () => {
    const items = filterRunEvents(all, { simFromMs: 0, simToMs: 100000 });
    expect(items.some((e) => e.source === 'audit')).toBe(false);
  });
  it('khoảng sim [1000,2000] tính tay', () => {
    const items = filterRunEvents(all, { simFromMs: 1000, simToMs: 2000 });
    expect(items.map((e) => e.simTimeMs).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([1000, 1500, 2000]);
  });
  it('khoảng wall loại mục thiếu wall (plant/journal không lọt)', () => {
    const items = filterRunEvents(all, { wallFrom: '2026-12-20T16:00:00.000Z', wallTo: '2026-12-20T16:00:59.000Z' });
    expect(items.map((e) => e.id).sort()).toEqual(['audit:7', 'diagnostic:0']);
  });
  it('severity error chỉ diagnostic runtime', () => {
    expect(filterRunEvents(all, { severity: 'error' })).toHaveLength(1);
  });
  it('category alarm/assert chưa nguồn → rỗng tường minh, không lỗi', () => {
    expect(filterRunEvents(all, { categories: ['alarm'] })).toEqual([]);
    expect(filterRunEvents(all, { categories: ['assert'] })).toEqual([]);
  });
});

describe('xuất CSV/JSON', () => {
  const items: RunEvent[] = [
    { id: 'plant:0', source: 'plant', category: 'state', kind: 'plant.state', simTimeMs: 1000, wallAt: null, equipment: 'CR01', summary: 'a, "b"\nc', detail: { x: 1 } },
    { id: 'audit:1', source: 'audit', category: 'write', kind: 'tag.write', simTimeMs: null, wallAt: '2026-12-20T16:00:00.000Z', summary: 'ghi' },
  ];
  it('CSV BOM + CRLF + header hai cột thời gian', () => {
    const csv = runEventsToCsv(items);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('sim_time_ms,wall_at');
    expect(csv).toContain('\r\n');
  });
  it('CSV escape dấu phẩy/nháy/xuống dòng', () => {
    expect(runEventsToCsv(items)).toContain('"a, ""b""\nc"');
  });
  it('CSV trục thiếu để trống, không điền trục kia', () => {
    const lines = runEventsToCsv(items).split('\r\n');
    expect(lines[1]).toContain(',1000,,CR01,');
    expect(lines[2]).toContain(',,2026-12-20T16:00:00.000Z,');
  });
  it('JSON schema + count + note hai trục', () => {
    const parsed = JSON.parse(runEventsToJson(items)) as { schema: string; count: number; note: string };
    expect(parsed.schema).toBe('vcs-run-events');
    expect(parsed.count).toBe(2);
    expect(parsed.note).toContain('hai trục');
  });
  it('CSV rỗng chỉ header', () => {
    expect(runEventsToCsv([]).split('\r\n')).toHaveLength(2);
  });
});

function fault(partial: Partial<FaultInfo>): FaultInfo {
  return {
    id: 'F-0001',
    target: { equipment: 'CR01', fault: 'overload' },
    state: 'pending',
    sinceMs: 0,
    params: {},
    ...partial,
  };
}

describe('đếm ngược lịch lỗi', () => {
  it('pending activate 10000, now 4000 → còn 6000', () => {
    expect(faultScheduleView(fault({ activateAtMs: 10000 }), 4000)).toMatchObject({ activateInMs: 6000, overdue: false });
  });
  it('pending quá giờ chưa advance → 0 + overdue', () => {
    expect(faultScheduleView(fault({ activateAtMs: 1000 }), 4000)).toMatchObject({ activateInMs: 0, overdue: true });
  });
  it('active since 2000 duration 5000, now 4500 → hết hạn còn 2500, đã active 2500', () => {
    const v = faultScheduleView(fault({ state: 'active', sinceMs: 2000, activateAtMs: 2000, durationMs: 5000 }), 4500);
    expect(v).toMatchObject({ expiresInMs: 2500, activeForMs: 2500, activateInMs: null });
  });
  it('active không duration → expires null', () => {
    expect(faultScheduleView(fault({ state: 'active', sinceMs: 0 }), 100).expiresInMs).toBeNull();
  });
  it('active quá duration chưa advance → expires 0 không âm', () => {
    expect(faultScheduleView(fault({ state: 'active', sinceMs: 0, durationMs: 100 }), 999).expiresInMs).toBe(0);
  });
  it('cleared mọi đếm null', () => {
    expect(faultScheduleView(fault({ state: 'cleared', clearedAtMs: 10 }), 100)).toMatchObject({ activateInMs: null, expiresInMs: null, activeForMs: null });
  });
  it('đếm lịch sống pending+active, cleared không tính', () => {
    const list = [fault({ state: 'pending' }), fault({ state: 'active' }), fault({ state: 'active' }), fault({ state: 'cleared' })];
    expect(countLiveFaultSchedules(list)).toEqual({ pending: 1, active: 2, total: 3 });
  });
  it('series-csv hiện rõ chưa hỗ trợ', () => {
    expect(RUN_SOURCE_KINDS.find((s) => s.kind === 'series-csv')?.supported).toBe(false);
    expect(RUN_SOURCE_KINDS.filter((s) => s.supported)).toHaveLength(5);
  });
});

const entry: SnapshotEntry = {
  id: 'snap-1',
  name: 'trước FAT',
  artifactId: 'a'.repeat(64),
  createdAt: '2026-12-20T16:00:00.000Z',
  simTimeMs: 12000,
  stepCount: 1200,
  stepMs: 10,
  sizeBytes: 1234,
  controllers: [{ id: 'PLC1', kind: 'builtin', snapshot: true, deterministic: true }],
};

describe('snapshot index + capability', () => {
  it('serialize→parse vòng tròn', () => {
    const idx = upsertSnapshotEntry(EMPTY_SNAPSHOT_INDEX, entry);
    expect(parseSnapshotIndex(serializeSnapshotIndex(idx))).toEqual(idx);
  });
  it('serialize sắp theo createdAt rồi id tất định', () => {
    const later = { ...entry, id: 'snap-2', createdAt: '2026-12-20T17:00:00.000Z' };
    const text = serializeSnapshotIndex({ ...EMPTY_SNAPSHOT_INDEX, items: [later, entry] });
    expect(text.indexOf('snap-1')).toBeLessThan(text.indexOf('snap-2'));
  });
  it('upsert cùng id thay thế, không trùng', () => {
    const idx = upsertSnapshotEntry(upsertSnapshotEntry(EMPTY_SNAPSHOT_INDEX, entry), { ...entry, name: 'đổi tên' });
    expect(idx.items).toHaveLength(1);
    expect(idx.items[0]?.name).toBe('đổi tên');
  });
  it('remove trả entry đã gỡ; gỡ id lạ removed undefined', () => {
    const idx = upsertSnapshotEntry(EMPTY_SNAPSHOT_INDEX, entry);
    expect(removeSnapshotEntry(idx, 'snap-1').removed?.id).toBe('snap-1');
    expect(removeSnapshotEntry(idx, 'snap-404').removed).toBeUndefined();
  });
  it('JSON hỏng → RUN-E003', () => {
    expect(() => parseSnapshotIndex('{hỏng')).toThrow(SnapshotIndexError);
    expect(() => parseSnapshotIndex('{hỏng')).toThrow(/RUN-E003/);
  });
  it('schema sai (artifactId không sha) → RUN-E003 nêu đường dẫn', () => {
    const bad = JSON.stringify({ schema: 'vcs-snapshot-index', version: 1, items: [{ ...entry, artifactId: 'xyz' }] });
    expect(() => parseSnapshotIndex(bad)).toThrow(/items\.0\.artifactId/);
  });
  it('id trùng trong index → RUN-E003', () => {
    const bad = JSON.stringify({ schema: 'vcs-snapshot-index', version: 1, items: [entry, entry] });
    expect(() => parseSnapshotIndex(bad)).toThrow(/trùng/);
  });
  it('khóa lạ strict → RUN-E003', () => {
    const bad = JSON.stringify({ schema: 'vcs-snapshot-index', version: 1, items: [], extra: 1 });
    expect(() => parseSnapshotIndex(bad)).toThrow(SnapshotIndexError);
  });
  it('capability: toàn builtin → allowed + deterministic', () => {
    expect(snapshotCapability(entry.controllers)).toEqual({ allowed: true, blockers: [], deterministic: true });
  });
  it('capability: external snapshot=false → khóa, nêu blocker', () => {
    const cap = snapshotCapability([
      { id: 'PLC1', kind: 'builtin', snapshot: true, deterministic: true },
      { id: 'PLCSIM1', kind: 'external', snapshot: false, deterministic: true },
    ]);
    expect(cap.allowed).toBe(false);
    expect(cap.blockers).toEqual(['PLCSIM1']);
  });
  it('capability: external snapshot=true nhưng không tất định → allowed, deterministic false', () => {
    const cap = snapshotCapability([{ id: 'EXT1', kind: 'external', snapshot: true, deterministic: false }]);
    expect(cap).toEqual({ allowed: true, blockers: [], deterministic: false });
  });
  it('capability: không controller → allowed', () => {
    expect(snapshotCapability([]).allowed).toBe(true);
  });
});

describe('runEventsQuerySchema', () => {
  it('mặc định axis sim dir desc limit 500 format json', () => {
    expect(runEventsQuerySchema.parse({})).toMatchObject({ axis: 'sim', dir: 'desc', limit: 500, offset: 0, format: 'json' });
  });
  it('source đơn → mảng; coerce số', () => {
    const q = runEventsQuerySchema.parse({ source: 'plant', simFromMs: '100', limit: '50' });
    expect(q.source).toEqual(['plant']);
    expect(q.simFromMs).toBe(100);
    expect(q.limit).toBe(50);
  });
  it('limit vượt trần 5000 → lỗi', () => {
    expect(() => runEventsQuerySchema.parse({ limit: 99999 })).toThrow();
  });
});
