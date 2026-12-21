// Unit @vcs/fat core — bảng tính tay từ docs/plans/P6.3.7.md Q2–Q3.
import { describe, expect, it } from 'vitest';
import {
  canTransitionPunch,
  canTransitionSession,
  checkDeviationDecision,
  checkResultWrite,
  checkWaiver,
  concludeMeasure,
  evaluateGateRule,
  parseGateRule,
  sessionGate,
  waiverExpired,
  type PunchCounts,
} from './core.js';
import type { ExpandedStep } from './procedure.js';

function step(partial: Partial<ExpandedStep> & Pick<ExpandedStep, 'id' | 'kind'>): ExpandedStep {
  return {
    sectionId: '1', sectionTitle: 'S', title: partial.id, requirement: [],
    witnessRequired: false, evidenceRequired: false, criticality: 'major', optional: false,
    ...partial,
  };
}

const COUNTS: PunchCounts = {
  bySeverityStatus: {
    A: { open: 1, 'in-progress': 1, fixed: 1, verified: 2, closed: 3, waived: 1 },
    B: { open: 0, closed: 2 },
  },
};

describe('FSM phiên', () => {
  it('đúng thứ tự draft→ready→running→completed→signed→closed, cấm nhảy', () => {
    expect(canTransitionSession('draft', 'ready')).toBe(true);
    expect(canTransitionSession('ready', 'running')).toBe(true);
    expect(canTransitionSession('running', 'completed')).toBe(true);
    expect(canTransitionSession('completed', 'signed')).toBe(true);
    expect(canTransitionSession('signed', 'closed')).toBe(true);
    expect(canTransitionSession('draft', 'running')).toBe(false);
    expect(canTransitionSession('running', 'signed')).toBe(false);
    expect(canTransitionSession('closed', 'draft')).toBe(false);
    expect(canTransitionSession('running', 'ready')).toBe(false);
  });
});

describe('cổng hoàn tất/ký tính tay', () => {
  const steps = [
    step({ id: '1.1', kind: 'manual' }),
    step({ id: '1.2', kind: 'auto', testId: 'CE-001' }),
    step({ id: '1.3', kind: 'note' }),
    step({ id: '1.4', kind: 'manual', optional: true }),
  ];
  it('notrun bước bắt buộc chặn complete; note/optional không chặn', () => {
    const gate = sessionGate(steps, [{ stepId: '1.1', status: 'pass' }], COUNTS);
    expect(gate.canComplete).toBe(false);
    expect(gate.diagnostics.map((d) => d.code)).toContain('FAT-E016');
  });
  it('fail có punch + đủ kết quả → complete được; punch A mở chặn ký', () => {
    const gate = sessionGate(steps, [
      { stepId: '1.1', status: 'fail', punchId: 'p1' },
      { stepId: '1.2', status: 'pass' },
    ], COUNTS);
    expect(gate.canComplete).toBe(true);
    // A mở = open1+in-progress1+fixed1 = 3 → chưa ký
    expect(gate.canSign).toBe(false);
  });
  it('fail thiếu punch FAT-E015, deferred chặn, A sạch mới ký', () => {
    const failNoPunch = sessionGate(steps, [
      { stepId: '1.1', status: 'fail' },
      { stepId: '1.2', status: 'deferred' },
    ], { bySeverityStatus: {} });
    expect(failNoPunch.canComplete).toBe(false);
    expect(failNoPunch.diagnostics.map((d) => d.code)).toEqual(['FAT-E015', 'FAT-E016']);
    const clean = sessionGate(steps, [
      { stepId: '1.1', status: 'pass' },
      { stepId: '1.2', status: 'na' },
    ], { bySeverityStatus: { A: { waived: 1, closed: 2 } } });
    expect(clean).toMatchObject({ canComplete: true, canSign: true });
    const expired = sessionGate(steps, [
      { stepId: '1.1', status: 'pass' },
      { stepId: '1.2', status: 'pass' },
    ], { bySeverityStatus: {} }, { expiredWaivedA: 1 });
    expect(expired.canSign).toBe(false);
  });
});

describe('measure + gate rule đóng', () => {
  it('biên inclusive: 22.8/25.2 pass, 22.79/25.21 fail, NaN undefined', () => {
    const s = { min: 22.8, max: 25.2 };
    expect(concludeMeasure(s, 22.8)).toBe('pass');
    expect(concludeMeasure(s, 25.2)).toBe('pass');
    expect(concludeMeasure(s, 22.79)).toBe('fail');
    expect(concludeMeasure(s, 25.21)).toBe('fail');
    expect(concludeMeasure(s, Number.NaN)).toBeUndefined();
    expect(concludeMeasure({ min: 5 }, 100)).toBe('pass');
  });
  it('parse/evaluate: openA=3 tính tay, ngoài tập đóng undefined', () => {
    const rule = parseGateRule('punch.openA == 0');
    expect(rule).toBeDefined();
    expect(evaluateGateRule(rule as NonNullable<typeof rule>, COUNTS)).toBe(false);
    expect(evaluateGateRule(parseGateRule('punch.openA == 3') as never, COUNTS)).toBe(true);
    expect(evaluateGateRule(parseGateRule('punch.closedB>=2') as never, COUNTS)).toBe(true);
    expect(evaluateGateRule(parseGateRule('punch.waivedA != 0') as never, COUNTS)).toBe(true);
    for (const bad of ['punch.openA === 0', 'eval(1)', 'punch.openD == 0', 'tags.X == true', 'punch.openA == -1', '']) {
      expect(parseGateRule(bad)).toBeUndefined();
    }
  });
});

describe('checkResultWrite luật Q2', () => {
  it('auto ghi tay / thiếu run → FAT-E012; auto từ run pass', () => {
    const auto = step({ id: '4.1', kind: 'auto', testId: 'CE-001' });
    expect(checkResultWrite({ step: auto, status: 'pass', evidenceCount: 0, hasPunch: false })
      .diagnostics.map((d) => d.code)).toEqual(['FAT-E012', 'FAT-E012']);
    expect(checkResultWrite({ step: auto, runId: 'r1', autoStatus: 'pass', evidenceCount: 0, hasPunch: false }))
      .toEqual({ status: 'pass', diagnostics: [] });
    expect(checkResultWrite({ step: auto, runId: 'r1', autoStatus: 'fail', evidenceCount: 0, hasPunch: false })
      .diagnostics.map((d) => d.code)).toEqual(['FAT-E015']);
  });
  it('manual na thiếu lý do FAT-E013; evidenceRequired pass thiếu evidence FAT-E014', () => {
    const manual = step({ id: '1.1', kind: 'manual', evidenceRequired: true });
    expect(checkResultWrite({ step: manual, status: 'na', evidenceCount: 0, hasPunch: false })
      .diagnostics.map((d) => d.code)).toEqual(['FAT-E013']);
    expect(checkResultWrite({ step: manual, status: 'pass', evidenceCount: 0, hasPunch: false })
      .diagnostics.map((d) => d.code)).toEqual(['FAT-E014']);
    expect(checkResultWrite({ step: manual, status: 'pass', evidenceCount: 1, hasPunch: false }).status).toBe('pass');
    expect(checkResultWrite({ step: manual, status: 'fail', evidenceCount: 0, hasPunch: true }).status).toBe('fail');
  });
  it('measure hệ thống kết luận, sai đơn vị/thiếu giá trị FAT-E013', () => {
    const measure = step({ id: '1.2', kind: 'measure', quantity: 'voltage', unit: 'V', min: 22.8, max: 25.2 });
    expect(checkResultWrite({ step: measure, value: 24, unit: 'V', evidenceCount: 0, hasPunch: false }).status).toBe('pass');
    expect(checkResultWrite({ step: measure, value: 30, evidenceCount: 0, hasPunch: true }).status).toBe('fail');
    expect(checkResultWrite({ step: measure, value: 24, unit: 'mV', evidenceCount: 0, hasPunch: false })
      .diagnostics[0]?.code).toBe('FAT-E013');
    expect(checkResultWrite({ step: measure, evidenceCount: 0, hasPunch: false })
      .diagnostics[0]?.code).toBe('FAT-E013');
  });
});

describe('FSM punch + waiver + deviation', () => {
  it('open→in-progress→fixed→verified→closed; waived nhánh riêng; closed cuối', () => {
    expect(canTransitionPunch('open', 'in-progress')).toBe(true);
    expect(canTransitionPunch('in-progress', 'fixed')).toBe(true);
    expect(canTransitionPunch('fixed', 'verified')).toBe(true);
    expect(canTransitionPunch('verified', 'closed')).toBe(true);
    expect(canTransitionPunch('open', 'closed')).toBe(false);
    expect(canTransitionPunch('open', 'waived')).toBe(true);
    expect(canTransitionPunch('verified', 'waived')).toBe(false);
    expect(canTransitionPunch('closed', 'open')).toBe(false);
    expect(canTransitionPunch('waived', 'open')).toBe(true);
  });
  it('waiver lý do/engineer/hạn tương lai; hết hạn nhận diện', () => {
    const now = '2026-12-21T00:00:00.000Z';
    expect(checkWaiver({ reason: 'chấp nhận', role: 'engineer', expires: '2027-01-01', nowIso: now })).toEqual([]);
    expect(checkWaiver({ role: 'witness', expires: '2020-01-01', nowIso: now })
      .map((d) => d.code)).toEqual(['PUN-E003', 'PUN-E003', 'PUN-E003']);
    expect(waiverExpired('2026-12-20', now)).toBe(true);
    expect(waiverExpired('2027-01-01', now)).toBe(false);
    expect(waiverExpired(undefined, now)).toBe(false);
  });
  it('deviation duyệt một lần, khác người tạo, engineer', () => {
    expect(checkDeviationDecision({ createdBy: 'An' }, { actor: 'Binh', role: 'engineer' })).toEqual([]);
    expect(checkDeviationDecision({ createdBy: 'An', decision: 'approved' }, { actor: 'Binh', role: 'engineer' })
      .map((d) => d.code)).toEqual(['FAT-E017']);
    expect(checkDeviationDecision({ createdBy: 'An' }, { actor: 'An', role: 'witness' })
      .map((d) => d.code)).toEqual(['FAT-E017', 'FAT-E017']);
  });
});
