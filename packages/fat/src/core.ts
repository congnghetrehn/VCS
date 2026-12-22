// Lõi FSM/cổng FAT + punch — @vcs/fat (M6 §9.8/§9.10, P6.3.7
// Q2–Q3=A docs/plans/P6.3.7.md): FSM phiên, cổng hoàn tất/ký, kết
// luận measure, gate-rule tập đóng (không eval), kiểm ghi kết quả,
// FSM punch + waiver, deviation duyệt một lần. Thuần: biên cấp trạng
// thái hiện tại, punch counts, thời gian (ISO string) — lõi không
// đọc đồng hồ.

import type { Diagnostic, Role } from '@vcs/schemas';
import { fatDiag, type ExpandedStep } from './procedure.js';

// --- Phiên -----------------------------------------------------------------

export const SESSION_STATES = [
  'draft',
  'ready',
  'running',
  'completed',
  'signed',
  'closed',
] as const;
export type SessionState = (typeof SESSION_STATES)[number];

const SESSION_NEXT: Readonly<Record<SessionState, readonly SessionState[]>> = {
  draft: ['ready', 'closed'],
  ready: ['running', 'closed'],
  running: ['completed', 'closed'],
  completed: ['signed', 'closed'],
  signed: ['closed'],
  closed: [],
};

export function canTransitionSession(from: SessionState, to: SessionState): boolean {
  return SESSION_NEXT[from].includes(to);
}

export type ResultStatus = 'pass' | 'fail' | 'na' | 'deferred';

export interface CurrentResult {
  stepId: string;
  status: ResultStatus;
  /** Punch liên kết (bắt buộc khi fail). */
  punchId?: string;
}

export interface PunchCounts {
  /** severity → status → count. */
  bySeverityStatus: Readonly<Record<string, Readonly<Record<string, number>>>>;
}

export function punchCount(
  counts: PunchCounts,
  severity: string,
  statuses: readonly string[],
): number {
  const byStatus = counts.bySeverityStatus[severity] ?? {};
  return statuses.reduce((sum, s) => sum + (byStatus[s] ?? 0), 0);
}

const OPEN_PUNCH_STATUSES = ['open', 'in-progress', 'fixed'] as const;

/**
 * Cổng hoàn tất/ký (luật đóng §9.8): completed cần mọi bước bắt buộc
 * (không optional, không note) có kết quả hiện hành, fail phải có
 * punch, deferred chặn; signed cần không punch A mở (open/in-progress/
 * fixed) chưa waived — waived không tính mở, hết hạn waiver do biên
 * cấp qua expiredWaivedA.
 */
export function sessionGate(
  steps: readonly ExpandedStep[],
  current: readonly CurrentResult[],
  counts: PunchCounts,
  opts?: { expiredWaivedA?: number },
): { canComplete: boolean; canSign: boolean; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const byStep = new Map(current.map((r) => [r.stepId, r]));
  for (const step of steps) {
    if (step.kind === 'note' || step.optional) continue;
    const result = byStep.get(step.id);
    if (result === undefined) {
      diagnostics.push(fatDiag('FAT-E016', `bước bắt buộc ${step.id} chưa có kết quả (notrun)`));
    } else if (result.status === 'deferred') {
      diagnostics.push(fatDiag('FAT-E016', `bước ${step.id} đang deferred — chưa hoàn tất được`));
    } else if (result.status === 'fail' && result.punchId === undefined) {
      diagnostics.push(fatDiag('FAT-E015', `bước ${step.id} fail chưa có punch liên kết`));
    }
  }
  const canComplete = diagnostics.length === 0;
  const openA = punchCount(counts, 'A', OPEN_PUNCH_STATUSES) + (opts?.expiredWaivedA ?? 0);
  const signDiagnostics: Diagnostic[] = [];
  if (openA > 0) {
    signDiagnostics.push(
      fatDiag('FAT-E016', `còn ${String(openA)} punch A mở/waiver hết hạn — chưa ký được`),
    );
  }
  return {
    canComplete,
    canSign: canComplete && signDiagnostics.length === 0,
    diagnostics: [...diagnostics, ...signDiagnostics],
  };
}

// --- Measure + gate rule -----------------------------------------------------

/** Kết luận measure: biên inclusive, giá trị phải hữu hạn. */
export function concludeMeasure(
  step: Pick<ExpandedStep, 'min' | 'max'>,
  value: number,
): 'pass' | 'fail' | undefined {
  if (!Number.isFinite(value)) return undefined;
  if (step.min !== undefined && value < step.min) return 'fail';
  if (step.max !== undefined && value > step.max) return 'fail';
  return 'pass';
}

export interface GateRule {
  severity: 'A' | 'B' | 'C';
  /** Nhóm trạng thái: open = open|in-progress|fixed. */
  statusGroup: 'open' | 'openOnly' | 'closed' | 'waived' | 'verified';
  op: '==' | '!=' | '<' | '<=' | '>' | '>=';
  value: number;
}

const GATE_RULE_RE =
  /^punch\.(open|closed|waived|verified)([ABC])\s*(==|!=|<=|>=|<|>)\s*(\d{1,6})$/;

/**
 * Parse gate rule tập đóng: `punch.openA == 0`, `punch.closedB >= 2`…
 * open = open|in-progress|fixed (chưa verified/closed/waived).
 * Ngoài dạng này → undefined (FAT-E005 ở validate).
 */
export function parseGateRule(rule: string): GateRule | undefined {
  const m = GATE_RULE_RE.exec(rule.trim());
  if (m === null) return undefined;
  const group = m[1] as string;
  return {
    severity: m[2] as 'A' | 'B' | 'C',
    statusGroup:
      group === 'open' ? 'open' : group === 'closed' ? 'closed' : group === 'waived' ? 'waived' : 'verified',
    op: m[3] as GateRule['op'],
    value: Number(m[4]),
  };
}

export function evaluateGateRule(rule: GateRule, counts: PunchCounts): boolean {
  const statuses =
    rule.statusGroup === 'open'
      ? OPEN_PUNCH_STATUSES
      : rule.statusGroup === 'closed'
        ? ['closed']
        : rule.statusGroup === 'waived'
          ? ['waived']
          : ['verified'];
  const n = punchCount(counts, rule.severity, statuses);
  switch (rule.op) {
    case '==': return n === rule.value;
    case '!=': return n !== rule.value;
    case '<': return n < rule.value;
    case '<=': return n <= rule.value;
    case '>': return n > rule.value;
    case '>=': return n >= rule.value;
  }
}

// --- Ghi kết quả ---------------------------------------------------------------

export interface ResultWriteInput {
  step: ExpandedStep;
  /** Trạng thái người chọn (manual/note/gate tự đánh giá ở biên). */
  status?: ResultStatus | undefined;
  /** manual na / deferred: lý do. */
  reason?: string;
  /** measure: giá trị đo. */
  value?: number;
  unit?: string;
  /** auto: run nguồn + trạng thái hệ thống suy từ run_tests. */
  runId?: string;
  autoStatus?: 'pass' | 'fail';
  /** loop: trạng thái hệ thống kết luận từ điểm kiểm (P6.3.10). */
  loopStatus?: 'pass' | 'fail';
  evidenceCount: number;
  /** Fail: punch mới hoặc liên kết có sẵn. */
  hasPunch: boolean;
}

/**
 * Kiểm một lần ghi kết quả (luật Q2). Trả trạng thái kết luận hoặc
 * diagnostics chặn. Auto không nhận status tay; measure hệ thống
 * kết luận; evidenceRequired thiếu evidence không pass; fail bắt
 * buộc punch; na/deferred bắt buộc lý do.
 */
export function checkResultWrite(
  input: ResultWriteInput,
): { status?: ResultStatus | undefined; diagnostics: Diagnostic[] } {
  const { step } = input;
  const diagnostics: Diagnostic[] = [];
  let status: ResultStatus | undefined;
  if (step.kind === 'auto') {
    if (input.status !== undefined) {
      diagnostics.push(
        fatDiag('FAT-E012', `bước auto ${step.id}: người không ghi tay trạng thái — dùng run thuộc baseline`),
      );
    }
    if (input.runId === undefined || input.autoStatus === undefined) {
      diagnostics.push(
        fatDiag('FAT-E012', `bước auto ${step.id}: cần run đã đóng thuộc baseline phiên để hệ thống suy kết quả`),
      );
    }
    status = input.autoStatus;
  } else if (step.kind === 'measure') {
    if (input.value === undefined || !Number.isFinite(input.value)) {
      diagnostics.push(fatDiag('FAT-E013', `bước measure ${step.id}: cần giá trị đo số hữu hạn`));
    } else if (input.unit !== undefined && step.unit !== undefined && input.unit !== step.unit) {
      diagnostics.push(
        fatDiag('FAT-E013', `bước measure ${step.id}: đơn vị '${input.unit}' khác khai báo '${step.unit}'`),
      );
    } else {
      status = concludeMeasure(step, input.value);
    }
    if (input.status === 'na' || input.status === 'deferred') {
      status = input.status;
    }
  } else if (step.kind === 'loop') {
    if (input.status !== undefined && input.status !== 'na' && input.status !== 'deferred') {
      diagnostics.push(
        fatDiag('LOOP-E003', `bước loop ${step.id}: người không chọn pass/fail — hệ thống kết luận từ điểm kiểm`),
      );
    }
    if (input.status === 'na' || input.status === 'deferred') {
      status = input.status;
    } else if (input.loopStatus === undefined) {
      diagnostics.push(
        fatDiag('LOOP-E003', `bước loop ${step.id}: cần giá trị đo từng điểm kiểm để hệ thống kết luận (POST loop-results)`),
      );
    } else {
      status = input.loopStatus;
    }
  } else if (step.kind === 'gate') {
    status = input.status;
    if (status === undefined) {
      diagnostics.push(fatDiag('FAT-E013', `bước gate ${step.id}: hệ thống chưa đánh giá được rule`));
    }
  } else {
    status = input.status;
    if (status === undefined) {
      diagnostics.push(fatDiag('FAT-E013', `bước ${step.id}: cần chọn trạng thái pass/fail/na/deferred`));
    }
  }
  if ((status === 'na' || status === 'deferred') && (input.reason ?? '').trim() === '') {
    diagnostics.push(fatDiag('FAT-E013', `bước ${step.id}: ${status} bắt buộc lý do`));
  }
  if (status === 'pass' && step.evidenceRequired && input.evidenceCount === 0) {
    diagnostics.push(fatDiag('FAT-E014', `bước ${step.id}: evidenceRequired nhưng chưa có evidence`));
  }
  if (status === 'fail' && !input.hasPunch) {
    diagnostics.push(fatDiag('FAT-E015', `bước ${step.id}: fail bắt buộc tạo/liên kết punch`));
  }
  return diagnostics.length > 0 ? { diagnostics } : { status, diagnostics };
}

// --- Punch ---------------------------------------------------------------------

export const PUNCH_STATUSES = [
  'open',
  'in-progress',
  'fixed',
  'verified',
  'closed',
  'waived',
] as const;
export type PunchStatus = (typeof PUNCH_STATUSES)[number];
export type PunchSeverity = 'A' | 'B' | 'C';

const PUNCH_NEXT: Readonly<Record<PunchStatus, readonly PunchStatus[]>> = {
  open: ['in-progress', 'waived'],
  'in-progress': ['fixed', 'waived', 'open'],
  fixed: ['verified', 'in-progress', 'waived'],
  verified: ['closed', 'in-progress'],
  closed: [],
  waived: ['open'],
};

export function canTransitionPunch(from: PunchStatus, to: PunchStatus): boolean {
  return PUNCH_NEXT[from].includes(to);
}

export interface WaiverInput {
  reason?: string;
  /** ISO date/datetime hết hạn. */
  expires?: string;
  role: Role;
  /** ISO hiện tại do biên cấp. */
  nowIso: string;
}

/** Waiver punch: lý do + engineer + hạn tương lai (Q3=A). */
export function checkWaiver(input: WaiverInput): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  if ((input.reason ?? '').trim() === '') {
    diagnostics.push(fatDiag('PUN-E003', 'waiver punch bắt buộc lý do'));
  }
  if (input.role !== 'engineer') {
    diagnostics.push(fatDiag('PUN-E003', `vai ${input.role} không waiver punch được — chỉ engineer`));
  }
  if (input.expires === undefined || Number.isNaN(Date.parse(input.expires))) {
    diagnostics.push(fatDiag('PUN-E003', 'waiver punch bắt buộc hạn hợp lệ (ISO date)'));
  } else if (Date.parse(input.expires) <= Date.parse(input.nowIso)) {
    diagnostics.push(fatDiag('PUN-E003', `hạn waiver ${input.expires} phải ở tương lai`));
  }
  return diagnostics;
}

export function waiverExpired(expires: string | undefined, nowIso: string): boolean {
  return expires !== undefined && Date.parse(expires) <= Date.parse(nowIso);
}

// --- Deviation -------------------------------------------------------------------

export interface DeviationState {
  createdBy: string;
  decision?: 'approved' | 'rejected' | undefined;
}

/** Duyệt deviation một lần, engineer khác người tạo (Q2=A). */
export function checkDeviationDecision(
  deviation: DeviationState,
  decider: { actor: string; role: Role },
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  if (deviation.decision !== undefined) {
    diagnostics.push(fatDiag('FAT-E017', 'deviation đã được quyết một lần — không duyệt lại'));
  }
  if (decider.role !== 'engineer') {
    diagnostics.push(fatDiag('FAT-E017', `vai ${decider.role} không duyệt deviation được — chỉ engineer`));
  }
  if (decider.actor === deviation.createdBy) {
    diagnostics.push(fatDiag('FAT-E017', 'người tạo deviation không tự duyệt được'));
  }
  return diagnostics;
}
