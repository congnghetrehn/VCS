// Lõi thực hiện phiên FAT — @vcs/fat (M6 §9.8/§9.12 F2/F3, P6.3.8
// Q1–Q3=A docs/plans/P6.3.8.md): kiểm chạy bước auto, luật witness
// confirmation (phủ theo result hiện hành, rút supersedes), cổng
// complete/sign dạng checklist chi tiết, content hash ký lite tất
// định, chọn bước delta. Thuần: biên cấp trạng thái/kết quả/punch/
// confirmation/chữ ký hiện tại — lõi không I/O, không đồng hồ.

import { createHash } from 'node:crypto';
import type { Diagnostic, Role } from '@vcs/schemas';
import {
  punchCount,
  type CurrentResult,
  type PunchCounts,
  type ResultStatus,
  type SessionState,
} from './core.js';
import { fatDiag, type ExpandedProcedure, type ExpandedStep } from './procedure.js';

// --- Chạy bước auto (Q1) -------------------------------------------------------

/**
 * Kiểm trước khi chạy bước auto từ F2: phiên running, cây sạch
 * (dirty FAT-E011), bước kind auto có testId. Trả diagnostics chặn;
 * rỗng = chạy được.
 */
export function checkExecuteStep(input: {
  step: ExpandedStep;
  state: SessionState;
  invalidated: boolean;
}): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  if (input.state === 'signed' || input.state === 'closed') {
    diagnostics.push(
      fatDiag('FAT-E026', `phiên đã ${input.state} là bất biến — không chạy bước ${input.step.id} được`),
    );
    return diagnostics;
  }
  if (input.state !== 'running') {
    diagnostics.push(
      fatDiag('FAT-E020', `phiên đang ${input.state} — chỉ chạy bước auto khi running`),
    );
  }
  if (input.invalidated) {
    diagnostics.push(
      fatDiag('FAT-E011', 'cây lệch baseline phiên — phiên vô hiệu, chặn chạy bước auto tới khi cây sạch lại'),
    );
  }
  if (input.step.kind !== 'auto' || input.step.testId === undefined) {
    diagnostics.push(
      fatDiag(
        'FAT-E021',
        `bước ${input.step.id} kind=${input.step.kind} không có testId — chỉ bước auto đã expand mới chạy từ F2 được`,
      ),
    );
  }
  return diagnostics;
}

/**
 * Suy trạng thái FAT từ trạng thái test trong run: chỉ PASS/FAIL/
 * ERROR suy được; SKIP/UNBOUND/NOT_RUN/hủy/lỗi → undefined (không
 * kết quả giả, FAT-E021 ở biên).
 */
export function autoStatusFromRunTest(status: string): 'pass' | 'fail' | undefined {
  if (status === 'PASS') return 'pass';
  if (status === 'FAIL' || status === 'ERROR') return 'fail';
  return undefined;
}

// --- Witness confirmation (Q2) ---------------------------------------------------

export interface WitnessConfirmationState {
  id: string;
  stepId: string;
  resultId: string;
  decision: 'confirmed' | 'withdrawn';
  byName: string;
  supersedesId?: string | undefined;
}

/** Confirmation hiện hành: bản không bị bản nào supersedes. */
export function currentWitnessConfirmations(
  all: readonly WitnessConfirmationState[],
): WitnessConfirmationState[] {
  const superseded = new Set(
    all.flatMap((c) => (c.supersedesId !== undefined ? [c.supersedesId] : [])),
  );
  return all.filter((c) => !superseded.has(c.id));
}

export interface WitnessCoverage {
  /** Bước witnessRequired đã có confirmation phủ result hiện hành. */
  coveredStepIds: string[];
  /** Bước witnessRequired thiếu phủ (chưa xác nhận hoặc result đã supersede). */
  missingStepIds: string[];
  diagnostics: Diagnostic[];
}

/**
 * Phủ witness tính theo result hiện hành: confirmation gắn resultId
 * cũ (đã supersede) hoặc decision withdrawn không phủ bước.
 */
export function witnessCoverage(
  steps: readonly ExpandedStep[],
  current: readonly { stepId: string; resultId: string }[],
  confirmations: readonly WitnessConfirmationState[],
): WitnessCoverage {
  const currentResultByStep = new Map(current.map((r) => [r.stepId, r.resultId]));
  const live = currentWitnessConfirmations(confirmations).filter(
    (c) => c.decision === 'confirmed',
  );
  const covered: string[] = [];
  const missing: string[] = [];
  const diagnostics: Diagnostic[] = [];
  for (const step of steps) {
    if (!step.witnessRequired || step.kind === 'note') continue;
    const resultId = currentResultByStep.get(step.id);
    // Bước optional chưa thực hiện không chặn ký (cổng kết quả bắt
    // buộc cũng bỏ qua optional); đã có kết quả thì vẫn cần phủ.
    if (step.optional && resultId === undefined) continue;
    const ok =
      resultId !== undefined &&
      live.some((c) => c.stepId === step.id && c.resultId === resultId);
    if (ok) {
      covered.push(step.id);
    } else {
      missing.push(step.id);
      diagnostics.push(
        fatDiag(
          'FAT-E023',
          resultId === undefined
            ? `bước ${step.id} witnessRequired chưa có kết quả hiện hành để chứng kiến`
            : `bước ${step.id} witnessRequired chưa có xác nhận chứng kiến phủ kết quả hiện hành ${resultId}`,
        ),
      );
    }
  }
  return { coveredStepIds: covered, missingStepIds: missing, diagnostics };
}

/** Kiểm một lần xác nhận chứng kiến (chỉ witness, result hiện hành). */
export function checkWitnessConfirm(input: {
  step: ExpandedStep;
  currentResultId: string | undefined;
  actor: { name: string; role: Role };
  confirmations: readonly WitnessConfirmationState[];
}): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  if (input.actor.role !== 'witness') {
    diagnostics.push(
      fatDiag(
        'FAT-E022',
        `vai ${input.actor.role} không xác nhận chứng kiến thay được — chỉ tài khoản vai witness tự xác nhận`,
      ),
    );
  }
  if (!input.step.witnessRequired) {
    diagnostics.push(
      fatDiag('FAT-E022', `bước ${input.step.id} không khai witnessRequired — không cần xác nhận chứng kiến`),
    );
  }
  if (input.currentResultId === undefined) {
    diagnostics.push(
      fatDiag('FAT-E022', `bước ${input.step.id} chưa có kết quả hiện hành để chứng kiến`),
    );
  } else {
    const duplicate = currentWitnessConfirmations(input.confirmations).some(
      (c) =>
        c.decision === 'confirmed' &&
        c.stepId === input.step.id &&
        c.resultId === input.currentResultId &&
        c.byName === input.actor.name,
    );
    if (duplicate) {
      diagnostics.push(
        fatDiag(
          'FAT-E022',
          `witness ${input.actor.name} đã xác nhận bước ${input.step.id} trên kết quả hiện hành — rút lại trước nếu muốn xác nhận lại`,
        ),
      );
    }
  }
  return diagnostics;
}

/** Kiểm rút xác nhận: chỉ chính witness đó, lý do bắt buộc, bản supersedes. */
export function checkWitnessWithdraw(input: {
  confirmation: WitnessConfirmationState | undefined;
  actor: { name: string; role: Role };
  reason: string | undefined;
  confirmations: readonly WitnessConfirmationState[];
}): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  if (input.actor.role !== 'witness') {
    diagnostics.push(
      fatDiag('FAT-E022', `vai ${input.actor.role} không rút xác nhận chứng kiến được — chỉ witness`),
    );
  }
  if ((input.reason ?? '').trim() === '') {
    diagnostics.push(fatDiag('FAT-E022', 'rút xác nhận chứng kiến bắt buộc lý do'));
  }
  const target = input.confirmation;
  if (target === undefined) {
    diagnostics.push(fatDiag('FAT-E022', 'không tìm thấy xác nhận chứng kiến để rút'));
  } else {
    if (target.byName !== input.actor.name) {
      diagnostics.push(
        fatDiag(
          'FAT-E022',
          `xác nhận ${target.id} của ${target.byName} — witness khác không rút thay được`,
        ),
      );
    }
    const live = currentWitnessConfirmations(input.confirmations).some(
      (c) => c.id === target.id && c.decision === 'confirmed',
    );
    if (!live) {
      diagnostics.push(
        fatDiag('FAT-E022', `xác nhận ${target.id} không còn hiện hành (đã rút/supersede)`),
      );
    }
  }
  return diagnostics;
}

// --- Cổng complete/sign chi tiết (Q3) ----------------------------------------------

export interface GateCheckItem {
  id: 'state' | 'tree-clean' | 'required-results' | 'fail-punch' | 'punch-a' | 'witness';
  ok: boolean;
  diagnostics: Diagnostic[];
}

export interface SessionGateDetail {
  target: 'complete' | 'sign';
  ok: boolean;
  items: GateCheckItem[];
  diagnostics: Diagnostic[];
}

const OPEN_PUNCH_STATUSES = ['open', 'in-progress', 'fixed'] as const;

/**
 * Cổng dạng checklist: complete cần state running + cây sạch + mọi
 * bước bắt buộc có kết quả (không deferred) + fail có punch; sign
 * thêm state completed + không punch A mở/waiver hết hạn + witness
 * đủ. Mỗi mục một item để UI/CLI hiện đúng chỗ đỏ.
 */
export function sessionGateDetail(input: {
  target: 'complete' | 'sign';
  state: SessionState;
  steps: readonly ExpandedStep[];
  current: readonly CurrentResult[];
  counts: PunchCounts;
  expiredWaivedA?: number;
  invalidated: boolean;
  witnessMissingStepIds?: readonly string[];
}): SessionGateDetail {
  const items: GateCheckItem[] = [];
  const wantState = input.target === 'complete' ? 'running' : 'completed';
  items.push({
    id: 'state',
    ok: input.state === wantState,
    diagnostics:
      input.state === wantState
        ? []
        : [
            fatDiag(
              input.state === 'signed' || input.state === 'closed' ? 'FAT-E026' : 'FAT-E030',
              `phiên đang ${input.state} — cổng ${input.target} cần phiên ${wantState}`,
            ),
          ],
  });
  items.push({
    id: 'tree-clean',
    ok: !input.invalidated,
    diagnostics: input.invalidated
      ? [fatDiag('FAT-E011', 'cây lệch baseline phiên — khôi phục cây sạch trước khi qua cổng')]
      : [],
  });
  const byStep = new Map(input.current.map((r) => [r.stepId, r]));
  const resultDiagnostics: Diagnostic[] = [];
  const failDiagnostics: Diagnostic[] = [];
  for (const step of input.steps) {
    if (step.kind === 'note' || step.optional) continue;
    const result = byStep.get(step.id);
    if (result === undefined) {
      resultDiagnostics.push(
        fatDiag('FAT-E016', `bước bắt buộc ${step.id} chưa có kết quả (notrun)`),
      );
    } else if (result.status === 'deferred') {
      resultDiagnostics.push(
        fatDiag('FAT-E016', `bước ${step.id} đang deferred — chưa qua cổng được`),
      );
    } else if (result.status === 'fail' && result.punchId === undefined) {
      failDiagnostics.push(
        fatDiag('FAT-E015', `bước ${step.id} fail chưa có punch liên kết`),
      );
    }
  }
  items.push({
    id: 'required-results',
    ok: resultDiagnostics.length === 0,
    diagnostics: resultDiagnostics,
  });
  items.push({
    id: 'fail-punch',
    ok: failDiagnostics.length === 0,
    diagnostics: failDiagnostics,
  });
  if (input.target === 'sign') {
    const openA =
      punchCount(input.counts, 'A', OPEN_PUNCH_STATUSES) + (input.expiredWaivedA ?? 0);
    items.push({
      id: 'punch-a',
      ok: openA === 0,
      diagnostics:
        openA === 0
          ? []
          : [
              fatDiag(
                'FAT-E030',
                `còn ${String(openA)} punch A mở/waiver hết hạn — sửa/verified hoặc waiver còn hạn trước khi ký`,
              ),
            ],
    });
    const missing = input.witnessMissingStepIds ?? [];
    items.push({
      id: 'witness',
      ok: missing.length === 0,
      diagnostics: missing.map((stepId) =>
        fatDiag('FAT-E023', `bước ${stepId} witnessRequired thiếu xác nhận chứng kiến phủ kết quả hiện hành`),
      ),
    });
  }
  const diagnostics = items.flatMap((i) => i.diagnostics);
  return { target: input.target, ok: items.every((i) => i.ok), items, diagnostics };
}

// --- Ký lite: content hash + luật hai chữ ký (Q3) -----------------------------------

export const FAT_STATEMENT_VERSION = 1;
export const FAT_STATEMENT =
  'Tôi xác nhận đã chứng kiến/thực hiện phiên FAT này trên baseline đã gắn, ' +
  'kết quả và punch hiển thị là đúng tại thời điểm ký. Chữ ký lite trong VCS ' +
  'không phải chữ ký PKI pháp lý (D-018 chưa chốt).';

export interface SignContentInput {
  procedureHash: string;
  snapshot: ExpandedProcedure;
  baselineId: string;
  definitionHash: string;
  results: readonly {
    stepId: string;
    resultId: string;
    status: ResultStatus;
    runId?: string | undefined;
    /** Giá trị kết quả vào hash khi khai (P6.3.10: điểm đo loop). */
    value?: unknown;
    evidenceArtifactIds: readonly string[];
  }[];
  punch: readonly {
    id: string;
    severity: string;
    status: string;
    waiverExpires?: string | undefined;
  }[];
  witness: readonly {
    stepId: string;
    resultId: string;
    confirmationId: string;
    byName: string;
  }[];
}

/** JSON tất định: khóa object sắp xếp đệ quy, mảng giữ nguyên thứ tự đã sắp ở caller. */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

const byKey =
  <T>(key: (item: T) => string) =>
  (a: T, b: T): number =>
    key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;

/**
 * Content hash ký lite: sha256 trên biểu diễn tất định của snapshot +
 * baseline + definition hash + kết quả hiện hành + punch + witness
 * phủ hiện hành. Thứ tự đầu vào không ảnh hưởng (sắp xếp theo id).
 */
export function fatContentHash(input: SignContentInput): string {
  const canonical = {
    v: 1,
    procedureHash: input.procedureHash,
    snapshot: input.snapshot,
    baselineId: input.baselineId,
    definitionHash: input.definitionHash,
    results: [...input.results]
      .sort(byKey((r) => r.stepId))
      .map((r) => ({ ...r, evidenceArtifactIds: [...r.evidenceArtifactIds].sort() })),
    punch: [...input.punch].sort(byKey((p) => p.id)),
    witness: [...input.witness].sort(byKey((w) => `${w.stepId}/${w.confirmationId}`)),
  };
  return createHash('sha256').update(canonicalJson(canonical), 'utf8').digest('hex');
}

export interface SignatureState {
  id: string;
  role: Role;
  name: string;
  contentHash?: string | undefined;
  supersedesId?: string | undefined;
}

/** Chữ ký hiện hành theo vai: bản không bị supersedes. */
export function currentSignatures(all: readonly SignatureState[]): SignatureState[] {
  const superseded = new Set(
    all.flatMap((s) => (s.supersedesId !== undefined ? [s.supersedesId] : [])),
  );
  return all.filter((s) => !superseded.has(s.id));
}

/**
 * Kiểm một lần ký lite: chỉ engineer/witness tự ký vai mình; chữ ký
 * cùng vai còn hiệu lực trên cùng hash = trùng (chặn); chữ ký vai
 * kia còn hiệu lực khác hash = FAT-E025 (nội dung đổi giữa hai lần
 * ký). complete=true khi sau lần ký này đủ engineer+witness cùng hash.
 */
export function checkSignLite(input: {
  actor: { name: string; role: Role };
  contentHash: string;
  signatures: readonly SignatureState[];
}): { diagnostics: Diagnostic[]; complete: boolean } {
  const diagnostics: Diagnostic[] = [];
  if (input.actor.role !== 'engineer' && input.actor.role !== 'witness') {
    diagnostics.push(
      fatDiag('FAT-E024', `vai ${input.actor.role} không ký FAT được — chỉ engineer và witness`),
    );
    return { diagnostics, complete: false };
  }
  const live = currentSignatures(input.signatures);
  const sameRole = live.find((s) => s.role === input.actor.role);
  const otherRole = live.find(
    (s) => s.role !== input.actor.role && (s.role === 'engineer' || s.role === 'witness'),
  );
  if (sameRole !== undefined && sameRole.contentHash === input.contentHash) {
    diagnostics.push(
      fatDiag(
        'FAT-E024',
        `vai ${input.actor.role} (${sameRole.name}) đã ký trên content hash hiện tại — không ký trùng`,
      ),
    );
  }
  if (otherRole !== undefined && otherRole.contentHash !== input.contentHash) {
    diagnostics.push(
      fatDiag(
        'FAT-E025',
        `content hash hiện tại khác hash ${otherRole.role} (${otherRole.name}) đã ký — nội dung đổi giữa hai lần ký, ký lại từ đầu trên hash mới`,
      ),
    );
  }
  const complete =
    diagnostics.length === 0 &&
    otherRole !== undefined &&
    otherRole.contentHash === input.contentHash;
  return { diagnostics, complete };
}

// --- Chọn bước delta (Q3) -------------------------------------------------------------

export interface DeltaStepCandidate {
  step: ExpandedStep;
  currentStatus?: ResultStatus | undefined;
  /** Trạng thái punch liên kết bước này trong phiên cha. */
  punchStatuses: readonly string[];
  /** Có punch waived đã hết hạn waiver (biên tính theo đồng hồ). */
  expiredWaivedPunch?: boolean;
}

export interface DeltaSelection {
  stepIds: string[];
  reasons: Record<string, string[]>;
  diagnostics: Diagnostic[];
}

/**
 * Bước delta mặc định: fail/deferred + bước có punch chưa
 * verified/closed/waived-còn-hạn (waived hết hạn vẫn vào delta,
 * docs/plans/P6.3.8.md/Q3); cộng bước impact khai tường minh (phải
 * thuộc snapshot cha, lạ → FAT-E027). Giữ thứ tự snapshot.
 */
export function selectDeltaSteps(
  candidates: readonly DeltaStepCandidate[],
  impactStepIds: readonly string[] = [],
): DeltaSelection {
  const diagnostics: Diagnostic[] = [];
  const known = new Set(candidates.map((c) => c.step.id));
  for (const id of impactStepIds) {
    if (!known.has(id)) {
      diagnostics.push(
        fatDiag('FAT-E027', `bước impact '${id}' không thuộc snapshot phiên cha`),
      );
    }
  }
  const impact = new Set(impactStepIds);
  const stepIds: string[] = [];
  const reasons: Record<string, string[]> = {};
  for (const candidate of candidates) {
    const stepReasons: string[] = [];
    if (candidate.currentStatus === 'fail') stepReasons.push('fail');
    if (candidate.currentStatus === 'deferred') stepReasons.push('deferred');
    if (
      candidate.punchStatuses.some((s) => (OPEN_PUNCH_STATUSES as readonly string[]).includes(s))
    ) {
      stepReasons.push('punch-open');
    }
    if (candidate.expiredWaivedPunch === true) {
      stepReasons.push('punch-waiver-expired');
    }
    if (impact.has(candidate.step.id)) stepReasons.push('impact');
    if (stepReasons.length > 0) {
      stepIds.push(candidate.step.id);
      reasons[candidate.step.id] = stepReasons;
    }
  }
  if (stepIds.length === 0 && diagnostics.length === 0) {
    diagnostics.push(
      fatDiag(
        'FAT-E027',
        'delta rỗng: phiên cha không còn bước fail/deferred/punch mở và không khai bước impact nào',
      ),
    );
  }
  return { stepIds, reasons, diagnostics };
}
