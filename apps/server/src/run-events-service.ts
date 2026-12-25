// Projection sự kiện run console — @vcs/server (M6 §8.2 RC-05, P6.2.4 Q2):
// đọc plant ring + audit (DB append-only) + journal (chỉ khi đang ghi) +
// diagnostics ring phiên trong RAM. Không DB/bảng mới. Hai trục tách
// bạch: plant/journal theo sim, audit theo wall, diagnostics cả hai khi
// phát trong phiên (startup: cả hai null — không bịa mốc).
import {
  countRunEvents,
  filterRunEvents,
  projectAlarmEvents,
  projectAuditEvents,
  projectDiagnosticEvents,
  projectJournalEvents,
  projectPlantEvents,
  sortRunEvents,
  type Diagnostic,
  type RunEvent,
  type RunEventsQuery,
} from '@vcs/schemas';
import type { StoreRepo } from '@vcs/store';
import type { SimulationService } from './sim-service.js';

export const DIAGNOSTICS_RING_CAP = 1000;

export interface DiagnosticRingEntry {
  seq: number;
  diagnostic: Diagnostic;
  simTimeMs: number | null;
  wallAt: string | null;
}

/** Ring diagnostics phiên (RAM): cắt cũ nhất, đếm dropped tường minh. */
export class DiagnosticsRing {
  readonly #cap: number;
  #entries: DiagnosticRingEntry[] = [];
  #seq = 0;
  #dropped = 0;

  constructor(cap = DIAGNOSTICS_RING_CAP) {
    this.#cap = cap;
  }

  push(diagnostic: Diagnostic, simTimeMs: number | null, wallAt: string | null): void {
    this.#seq += 1;
    this.#entries.push({ seq: this.#seq, diagnostic, simTimeMs, wallAt });
    if (this.#entries.length > this.#cap) {
      const cut = this.#entries.length - this.#cap;
      this.#entries.splice(0, cut);
      this.#dropped += cut;
    }
  }

  list(): DiagnosticRingEntry[] {
    return [...this.#entries];
  }

  get dropped(): number {
    return this.#dropped;
  }
}

export interface RunEventsResult {
  items: RunEvent[];
  total: number;
  offset: number;
  limit: number;
  truncated: boolean;
  counts: ReturnType<typeof countRunEvents>;
  axis: 'sim' | 'wall';
  dir: 'asc' | 'desc';
  notes: string[];
  sources: {
    plant: { length: number; totalPushed: number; dropped: number };
    audit: { total: number; fetched: number };
    journal: { enabled: boolean; length: number };
    diagnostics: { length: number; dropped: number };
    alarm: { total: number; fetched: number };
  };
}

const AUDIT_FETCH_CAP = 5000;

export class RunEventsService {
  readonly #service: SimulationService;
  readonly #repo: StoreRepo;
  readonly #ring: DiagnosticsRing;

  constructor(opts: {
    service: SimulationService;
    repo: StoreRepo;
    ring: DiagnosticsRing;
  }) {
    this.#service = opts.service;
    this.#repo = opts.repo;
    this.#ring = opts.ring;
  }

  query(q: RunEventsQuery): RunEventsResult {
    const src = this.#service.runEventSources();
    const auditPage = this.#repo.listAudit({ limit: AUDIT_FETCH_CAP, offset: 0 });
    const alarmPage = this.#repo.listAlarmHistory({ limit: AUDIT_FETCH_CAP, offset: 0 });
    const diagnosticItems = this.#ring.list().map((e) => ({
      seq: e.seq,
      diagnostic: e.diagnostic,
      ...(e.simTimeMs !== null ? { simTimeMs: e.simTimeMs } : {}),
      ...(e.wallAt !== null ? { wallAt: e.wallAt } : {}),
    }));
    const all: RunEvent[] = [
      ...projectPlantEvents(src.plantEvents),
      ...projectAuditEvents(auditPage.items),
      ...projectJournalEvents(src.journalEvents),
      ...projectDiagnosticEvents(diagnosticItems),
      ...projectAlarmEvents(alarmPage.items),
    ];
    const filtered = sortRunEvents(
      filterRunEvents(all, {
        ...(q.source !== undefined ? { sources: q.source } : {}),
        ...(q.category !== undefined ? { categories: q.category } : {}),
        ...(q.equipment !== undefined ? { equipment: q.equipment } : {}),
        ...(q.text !== undefined ? { text: q.text } : {}),
        ...(q.severity !== undefined ? { severity: q.severity } : {}),
        ...(q.simFromMs !== undefined ? { simFromMs: q.simFromMs } : {}),
        ...(q.simToMs !== undefined ? { simToMs: q.simToMs } : {}),
        ...(q.wallFrom !== undefined ? { wallFrom: q.wallFrom } : {}),
        ...(q.wallTo !== undefined ? { wallTo: q.wallTo } : {}),
      }),
      q.axis,
      q.dir,
    );
    const page = {
      items: filtered.slice(q.offset, q.offset + q.limit),
      total: filtered.length,
      truncated: q.offset + q.limit < filtered.length,
    };
    const notes = [
      'Hai trục tách bạch: simTimeMs (plant/journal/diagnostics phiên) và wallAt (audit/diagnostics); không suy trục này từ trục kia.',
      src.journalEnabled
        ? 'Journal đang ghi: sự kiện đầu vào ngoài hiện theo sim time.'
        : 'Journal chỉ có dữ liệu khi đang ghi bản ghi (recording) — hiện không ghi nên nguồn journal rỗng.',
      'Alarm lấy từ alarms_history append-only (P6.4.1, cả hai trục sim+wall); assert chưa có nguồn thật — lọc assert cho kết quả rỗng tường minh.',
    ];
    if (src.plantInfo.dropped > 0) {
      notes.push(`Plant ring đã ghi đè ${String(src.plantInfo.dropped)} sự kiện cũ nhất.`);
    }
    if (auditPage.total > auditPage.items.length) {
      notes.push(
        `Audit có ${String(auditPage.total)} dòng, projection đọc ${String(auditPage.items.length)} dòng mới nhất (trần ${String(AUDIT_FETCH_CAP)}).`,
      );
    }
    if (this.#ring.dropped > 0) {
      notes.push(`Diagnostics ring phiên đã cắt ${String(this.#ring.dropped)} mục cũ nhất.`);
    }
    return {
      items: page.items,
      total: page.total,
      offset: q.offset,
      limit: q.limit,
      truncated: page.truncated,
      counts: countRunEvents(filtered),
      axis: q.axis,
      dir: q.dir,
      notes,
      sources: {
        plant: src.plantInfo,
        audit: { total: auditPage.total, fetched: auditPage.items.length },
        journal: { enabled: src.journalEnabled, length: src.journalEvents.length },
        diagnostics: { length: diagnosticItems.length, dropped: this.#ring.dropped },
        alarm: { total: alarmPage.total, fetched: alarmPage.items.length },
      },
    };
  }
}
