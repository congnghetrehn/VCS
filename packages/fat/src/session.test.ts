// Unit @vcs/fat session — bảng tính tay từ docs/plans/P6.3.8.md Q1–Q3.
import { describe, expect, it } from 'vitest';
import {
  autoStatusFromRunTest,
  checkExecuteStep,
  checkSignLite,
  checkWitnessConfirm,
  checkWitnessWithdraw,
  fatContentHash,
  selectDeltaSteps,
  sessionGateDetail,
  witnessCoverage,
  type SignContentInput,
  type WitnessConfirmationState,
} from './session.js';
import type { ExpandedStep } from './procedure.js';

function step(partial: Partial<ExpandedStep> & Pick<ExpandedStep, 'id' | 'kind'>): ExpandedStep {
  return {
    sectionId: '1', sectionTitle: 'S', title: partial.id, requirement: [],
    witnessRequired: false, evidenceRequired: false, criticality: 'major', optional: false,
    ...partial,
  };
}

describe('Q1 chạy bước auto', () => {
  const auto = step({ id: '4.2', kind: 'auto', testId: 'GS-04' });
  it('running + sạch + auto có testId → chạy được', () => {
    expect(checkExecuteStep({ step: auto, state: 'running', invalidated: false })).toEqual([]);
  });
  it('dirty chặn FAT-E011; chưa running FAT-E020; signed bất biến FAT-E026', () => {
    expect(
      checkExecuteStep({ step: auto, state: 'running', invalidated: true }).map((d) => d.code),
    ).toEqual(['FAT-E011']);
    expect(
      checkExecuteStep({ step: auto, state: 'ready', invalidated: false }).map((d) => d.code),
    ).toEqual(['FAT-E020']);
    expect(
      checkExecuteStep({ step: auto, state: 'signed', invalidated: false }).map((d) => d.code),
    ).toEqual(['FAT-E026']);
  });
  it('bước manual/thiếu testId → FAT-E021', () => {
    expect(
      checkExecuteStep({ step: step({ id: '1.1', kind: 'manual' }), state: 'running', invalidated: false })
        .map((d) => d.code),
    ).toEqual(['FAT-E021']);
    expect(
      checkExecuteStep({ step: step({ id: '4.3', kind: 'auto' }), state: 'running', invalidated: false })
        .map((d) => d.code),
    ).toEqual(['FAT-E021']);
  });
  it('suy trạng thái run: PASS/FAIL/ERROR suy được, còn lại không kết quả giả', () => {
    expect(autoStatusFromRunTest('PASS')).toBe('pass');
    expect(autoStatusFromRunTest('FAIL')).toBe('fail');
    expect(autoStatusFromRunTest('ERROR')).toBe('fail');
    expect(autoStatusFromRunTest('SKIP')).toBeUndefined();
    expect(autoStatusFromRunTest('UNBOUND')).toBeUndefined();
    expect(autoStatusFromRunTest('NOT_RUN')).toBeUndefined();
    expect(autoStatusFromRunTest('cancelled')).toBeUndefined();
  });
});

describe('Q2 witness confirmation', () => {
  const steps = [
    step({ id: '1.1', kind: 'manual', witnessRequired: true }),
    step({ id: '1.2', kind: 'auto', testId: 'CE-001' }),
  ];
  const confirmed: WitnessConfirmationState = {
    id: 'w1', stepId: '1.1', resultId: 'r1', decision: 'confirmed', byName: 'Lan',
  };
  it('phủ đúng result hiện hành; result supersede → hết phủ FAT-E023', () => {
    const ok = witnessCoverage(steps, [{ stepId: '1.1', resultId: 'r1' }], [confirmed]);
    expect(ok.coveredStepIds).toEqual(['1.1']);
    expect(ok.missingStepIds).toEqual([]);
    const stale = witnessCoverage(steps, [{ stepId: '1.1', resultId: 'r2' }], [confirmed]);
    expect(stale.coveredStepIds).toEqual([]);
    expect(stale.missingStepIds).toEqual(['1.1']);
    expect(stale.diagnostics.map((d) => d.code)).toEqual(['FAT-E023']);
  });
  it('rút supersedes → hết phủ; chưa có kết quả cũng thiếu phủ', () => {
    const withdrawn: WitnessConfirmationState = {
      id: 'w2', stepId: '1.1', resultId: 'r1', decision: 'withdrawn',
      byName: 'Lan', supersedesId: 'w1',
    };
    expect(
      witnessCoverage(steps, [{ stepId: '1.1', resultId: 'r1' }], [confirmed, withdrawn])
        .missingStepIds,
    ).toEqual(['1.1']);
    expect(witnessCoverage(steps, [], [confirmed]).missingStepIds).toEqual(['1.1']);
  });
  it('gate đối kháng: optional witnessRequired chưa làm không chặn; đã làm thì cần phủ', () => {
    const optional = [step({ id: '1.9', kind: 'manual', witnessRequired: true, optional: true })];
    expect(witnessCoverage(optional, [], []).missingStepIds).toEqual([]);
    expect(
      witnessCoverage(optional, [{ stepId: '1.9', resultId: 'r9' }], []).missingStepIds,
    ).toEqual(['1.9']);
  });
  it('engineer không xác nhận thay; trùng xác nhận cùng result bị chặn', () => {
    const eng = checkWitnessConfirm({
      step: steps[0] as ExpandedStep, currentResultId: 'r1',
      actor: { name: 'Tiến', role: 'engineer' }, confirmations: [],
    });
    expect(eng.map((d) => d.code)).toEqual(['FAT-E022']);
    const dup = checkWitnessConfirm({
      step: steps[0] as ExpandedStep, currentResultId: 'r1',
      actor: { name: 'Lan', role: 'witness' }, confirmations: [confirmed],
    });
    expect(dup.map((d) => d.code)).toEqual(['FAT-E022']);
    const fresh = checkWitnessConfirm({
      step: steps[0] as ExpandedStep, currentResultId: 'r2',
      actor: { name: 'Lan', role: 'witness' }, confirmations: [confirmed],
    });
    expect(fresh).toEqual([]);
  });
  it('rút: chỉ chính witness + lý do; người khác/không lý do bị chặn', () => {
    expect(
      checkWitnessWithdraw({
        confirmation: confirmed, actor: { name: 'Lan', role: 'witness' },
        reason: 'chưa xem đủ evidence', confirmations: [confirmed],
      }),
    ).toEqual([]);
    expect(
      checkWitnessWithdraw({
        confirmation: confirmed, actor: { name: 'Minh', role: 'witness' },
        reason: 'x', confirmations: [confirmed],
      }).map((d) => d.code),
    ).toEqual(['FAT-E022']);
    expect(
      checkWitnessWithdraw({
        confirmation: confirmed, actor: { name: 'Lan', role: 'witness' },
        reason: '  ', confirmations: [confirmed],
      }).map((d) => d.code),
    ).toEqual(['FAT-E022']);
  });
});

describe('Q3 cổng checklist', () => {
  const steps = [
    step({ id: '1.1', kind: 'manual', witnessRequired: true }),
    step({ id: '1.2', kind: 'auto', testId: 'CE-001' }),
    step({ id: '1.3', kind: 'note' }),
  ];
  const counts = { bySeverityStatus: { A: { open: 1 }, B: { open: 2 } } };
  it('complete: đủ kết quả + fail có punch + sạch → ok từng mục', () => {
    const gate = sessionGateDetail({
      target: 'complete', state: 'running', steps, invalidated: false, counts,
      current: [
        { stepId: '1.1', status: 'pass' },
        { stepId: '1.2', status: 'fail', punchId: 'p1' },
      ],
    });
    expect(gate.ok).toBe(true);
    expect(gate.items.map((i) => [i.id, i.ok])).toEqual([
      ['state', true], ['tree-clean', true], ['required-results', true], ['fail-punch', true],
    ]);
  });
  it('sign: punch A mở + thiếu witness đỏ đúng hai mục, mục khác xanh', () => {
    const gate = sessionGateDetail({
      target: 'sign', state: 'completed', steps, invalidated: false, counts,
      witnessMissingStepIds: ['1.1'],
      current: [
        { stepId: '1.1', status: 'pass' },
        { stepId: '1.2', status: 'pass' },
      ],
    });
    expect(gate.ok).toBe(false);
    expect(gate.items.filter((i) => !i.ok).map((i) => i.id)).toEqual(['punch-a', 'witness']);
    expect(gate.diagnostics.map((d) => d.code)).toEqual(['FAT-E030', 'FAT-E023']);
  });
  it('sign khi còn running/dirty/deferred đỏ state/tree-clean/required-results', () => {
    const gate = sessionGateDetail({
      target: 'sign', state: 'running', steps, invalidated: true,
      counts: { bySeverityStatus: {} }, witnessMissingStepIds: [],
      current: [{ stepId: '1.1', status: 'deferred', punchId: 'p1' }],
    });
    expect(gate.items.filter((i) => !i.ok).map((i) => i.id)).toEqual([
      'state', 'tree-clean', 'required-results',
    ]);
  });
});

describe('Q3 content hash + ký lite', () => {
  const base: SignContentInput = {
    procedureHash: 'ph1',
    snapshot: {
      kind: 'fat', id: 'FAT-1', version: 1, title: 'FAT',
      steps: [step({ id: '1.1', kind: 'manual', witnessRequired: true })],
    },
    baselineId: 'b1',
    definitionHash: 'dh1',
    results: [{ stepId: '1.1', resultId: 'r1', status: 'pass', evidenceArtifactIds: ['e2', 'e1'] }],
    punch: [{ id: 'p1', severity: 'B', status: 'open' }],
    witness: [{ stepId: '1.1', resultId: 'r1', confirmationId: 'w1', byName: 'Lan' }],
  };
  it('ổn định theo thứ tự evidence; đổi từng thành phần → hash đổi', () => {
    const h = fatContentHash(base);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(
      fatContentHash({
        ...base,
        results: [{ stepId: '1.1', resultId: 'r1', status: 'pass', evidenceArtifactIds: ['e1', 'e2'] }],
      }),
    ).toBe(h);
    expect(fatContentHash({ ...base, definitionHash: 'dh2' })).not.toBe(h);
    expect(fatContentHash({ ...base, baselineId: 'b2' })).not.toBe(h);
    expect(
      fatContentHash({ ...base, results: [{ stepId: '1.1', resultId: 'r2', status: 'pass', evidenceArtifactIds: ['e1', 'e2'] }] }),
    ).not.toBe(h);
    expect(
      fatContentHash({ ...base, punch: [{ id: 'p1', severity: 'B', status: 'verified' }] }),
    ).not.toBe(h);
    expect(fatContentHash({ ...base, witness: [] })).not.toBe(h);
    expect(fatContentHash({ ...base, procedureHash: 'ph2' })).not.toBe(h);
  });
  it('ký đủ hai vai cùng hash → complete; lệch hash FAT-E025; trùng FAT-E024', () => {
    const first = checkSignLite({
      actor: { name: 'Tiến', role: 'engineer' }, contentHash: 'h1', signatures: [],
    });
    expect(first).toEqual({ diagnostics: [], complete: false });
    const eng = { id: 's1', role: 'engineer' as const, name: 'Tiến', contentHash: 'h1' };
    const second = checkSignLite({
      actor: { name: 'Lan', role: 'witness' }, contentHash: 'h1', signatures: [eng],
    });
    expect(second).toEqual({ diagnostics: [], complete: true });
    const drift = checkSignLite({
      actor: { name: 'Lan', role: 'witness' }, contentHash: 'h2', signatures: [eng],
    });
    expect(drift.complete).toBe(false);
    expect(drift.diagnostics.map((d) => d.code)).toEqual(['FAT-E025']);
    const dup = checkSignLite({
      actor: { name: 'Tiến', role: 'engineer' }, contentHash: 'h1', signatures: [eng],
    });
    expect(dup.diagnostics.map((d) => d.code)).toEqual(['FAT-E024']);
    const instructor = checkSignLite({
      actor: { name: 'X', role: 'instructor' }, contentHash: 'h1', signatures: [],
    });
    expect(instructor.diagnostics.map((d) => d.code)).toEqual(['FAT-E024']);
  });
  it('ký lại cùng vai trên hash mới (supersedes) không bị coi trùng', () => {
    const engOld = { id: 's1', role: 'engineer' as const, name: 'Tiến', contentHash: 'h1' };
    const again = checkSignLite({
      actor: { name: 'Tiến', role: 'engineer' }, contentHash: 'h2', signatures: [engOld],
    });
    expect(again.diagnostics).toEqual([]);
    expect(again.complete).toBe(false);
  });
});

describe('Q3 chọn bước delta', () => {
  const candidates = [
    { step: step({ id: '1.1', kind: 'manual' }), currentStatus: 'pass' as const, punchStatuses: [] },
    { step: step({ id: '1.2', kind: 'auto', testId: 'CE-001' }), currentStatus: 'fail' as const, punchStatuses: ['open'] },
    { step: step({ id: '1.3', kind: 'manual' }), currentStatus: 'deferred' as const, punchStatuses: [] },
    { step: step({ id: '1.4', kind: 'manual' }), currentStatus: 'pass' as const, punchStatuses: ['fixed'] },
    { step: step({ id: '1.5', kind: 'manual' }), currentStatus: 'pass' as const, punchStatuses: ['verified'] },
  ];
  it('fail/deferred/punch mở vào delta, pass sạch/verified không; impact cộng thêm', () => {
    const sel = selectDeltaSteps(candidates, ['1.1']);
    expect(sel.diagnostics).toEqual([]);
    expect(sel.stepIds).toEqual(['1.1', '1.2', '1.3', '1.4']);
    expect(sel.reasons['1.2']).toEqual(['fail', 'punch-open']);
    expect(sel.reasons['1.1']).toEqual(['impact']);
  });
  it('gate đối kháng: punch waived hết hạn vào delta, waived còn hạn không', () => {
    const expired = selectDeltaSteps([
      {
        step: step({ id: '1.6', kind: 'manual' }), currentStatus: 'pass' as const,
        punchStatuses: ['waived'], expiredWaivedPunch: true,
      },
    ]);
    expect(expired.stepIds).toEqual(['1.6']);
    expect(expired.reasons['1.6']).toEqual(['punch-waiver-expired']);
    const valid = selectDeltaSteps([
      {
        step: step({ id: '1.6', kind: 'manual' }), currentStatus: 'pass' as const,
        punchStatuses: ['waived'],
      },
    ]);
    expect(valid.stepIds).toEqual([]);
  });
  it('impact lạ FAT-E027; delta rỗng FAT-E027', () => {
    expect(selectDeltaSteps(candidates, ['9.9']).diagnostics.map((d) => d.code)).toEqual(['FAT-E027']);
    const clean = selectDeltaSteps([candidates[0] as (typeof candidates)[number]]);
    expect(clean.stepIds).toEqual([]);
    expect(clean.diagnostics.map((d) => d.code)).toEqual(['FAT-E027']);
  });
});
