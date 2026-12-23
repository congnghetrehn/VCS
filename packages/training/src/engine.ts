// Training engine lõi thuần — @vcs/training (M6 §10.5 TR-01/TR-04,
// P6.4.6 Q1/Q3=A, docs/plans/P6.4.6.md mục 4). Chấm điểm tất định
// theo sim time: cùng kịch bản + cùng sự kiện → cùng kết quả
// canonical. Wall-clock không vào scoring. Host (server) lo file
// YAML/DB/quyền/audit; package này không I/O.

import type {
  TrainingActionDef,
  TrainingActionsFile,
  TrainingEvent,
  TrainingRule,
  TrainingScenario,
  TrainingTimelineItem,
} from '@vcs/schemas';

export type TrainingRuleStatus = 'passed' | 'failed' | 'violated' | 'pending';

export interface TrainingRuleResult {
  id: string;
  kind: TrainingRule['kind'];
  critical: boolean;
  weight: number;
  earned: number;
  status: TrainingRuleStatus;
  /** Mã lý do máy đọc được: ok/response-late/no-response/no-trigger/
   * sequence-out-of-order/sequence-incomplete/sequence-late/avoid-violated/pending. */
  reason: string;
  triggerMs: number | null;
  /** response: thời gian phản ứng sim ms; null nếu không có. */
  responseMs: number | null;
  /** avoid/sequence sai thứ tự: simMs vi phạm. */
  violatedMs: number | null;
  /** sequence: các bước đã hoàn thành đúng thứ tự. */
  completedSteps: string[];
  missingSteps: string[];
}

export interface TrainingScoreResult {
  scenarioId: string;
  verdict: 'pass' | 'fail';
  earned: number;
  totalWeight: number;
  /** Làm tròn 2 số thập phân tất định. */
  percent: number;
  passScore: number;
  criticalViolations: Array<{ ruleId: string; simMs: number | null; reason: string }>;
  rules: TrainingRuleResult[];
  eventCount: number;
  /** Sự kiện bị khử trùng theo eventId (replay/journal gửi lại). */
  duplicatesDropped: number;
  /** JSON canonical tất định — host băm sha256 để so replay. */
  canonical: string;
}

/**
 * Chuẩn hóa sự kiện: sắp ổn định theo (simMs, thứ tự ghi), khử trùng
 * eventId (bản đầu theo thứ tự ghi thắng) để replay không nhân đôi.
 */
export function normalizeTrainingEvents(events: readonly TrainingEvent[]): {
  events: TrainingEvent[];
  duplicatesDropped: number;
} {
  const seen = new Set<string>();
  const kept: Array<{ ev: TrainingEvent; seq: number }> = [];
  let duplicatesDropped = 0;
  events.forEach((ev, seq) => {
    if (ev.eventId !== undefined) {
      if (seen.has(ev.eventId)) {
        duplicatesDropped += 1;
        return;
      }
      seen.add(ev.eventId);
    }
    kept.push({ ev, seq });
  });
  kept.sort((a, b) => a.ev.simMs - b.ev.simMs || a.seq - b.seq);
  return { events: kept.map((k) => k.ev), duplicatesDropped };
}

function triggerMsOf(rule: TrainingRule, events: readonly TrainingEvent[]): number | null {
  const t = rule.trigger;
  if (t === undefined) return 0;
  if (t.at !== undefined) return t.at;
  for (const ev of events) {
    if (
      t.alarm !== undefined &&
      ev.kind === 'alarm' &&
      ev.id === t.alarm &&
      ev.state === 'active'
    ) {
      return ev.simMs;
    }
    if (t.action !== undefined && ev.kind === 'action' && ev.name === t.action) return ev.simMs;
  }
  return null;
}

function base(rule: TrainingRule): TrainingRuleResult {
  return {
    id: rule.id,
    kind: rule.kind,
    critical: rule.critical,
    weight: rule.weight,
    earned: 0,
    status: 'pending',
    reason: 'pending',
    triggerMs: null,
    responseMs: null,
    violatedMs: null,
    completedSteps: [],
    missingSteps: [],
  };
}

function scoreResponse(
  rule: TrainingRule,
  events: readonly TrainingEvent[],
  finished: boolean,
): TrainingRuleResult {
  const out = base(rule);
  const triggerMs = triggerMsOf(rule, events);
  out.triggerMs = triggerMs;
  if (triggerMs === null) {
    if (finished) {
      out.status = 'failed';
      out.reason = 'no-trigger';
    }
    return out;
  }
  const expect = typeof rule.expect === 'string' ? rule.expect : '';
  const within = rule.within ?? 0;
  for (const ev of events) {
    if (ev.kind !== 'action' || ev.name !== expect || ev.simMs < triggerMs) continue;
    out.responseMs = ev.simMs - triggerMs;
    if (out.responseMs <= within) {
      out.status = 'passed';
      out.reason = 'ok';
      out.earned = rule.weight;
    } else {
      out.status = 'failed';
      out.reason = 'response-late';
      out.violatedMs = ev.simMs;
    }
    return out;
  }
  if (finished) {
    out.status = 'failed';
    out.reason = 'no-response';
  }
  return out;
}

function scoreSequence(
  rule: TrainingRule,
  events: readonly TrainingEvent[],
  finished: boolean,
): TrainingRuleResult {
  const out = base(rule);
  const steps = Array.isArray(rule.expect) ? rule.expect : [];
  const triggerMs = triggerMsOf(rule, events);
  out.triggerMs = triggerMs;
  if (triggerMs === null) {
    out.missingSteps = [...steps];
    if (finished) {
      out.status = 'failed';
      out.reason = 'no-trigger';
    }
    return out;
  }
  let next = 0;
  let lastMs: number | null = null;
  for (const ev of events) {
    if (ev.kind !== 'action' || ev.simMs < triggerMs || next >= steps.length) continue;
    const idx = steps.indexOf(ev.name);
    if (idx === -1 || idx < next) continue; // action ngoài chuỗi / lặp bước đã xong
    if (idx > next) {
      out.status = 'failed';
      out.reason = 'sequence-out-of-order';
      out.violatedMs = ev.simMs;
      out.completedSteps = steps.slice(0, next);
      out.missingSteps = steps.slice(next);
      return out;
    }
    next += 1;
    lastMs = ev.simMs;
  }
  out.completedSteps = steps.slice(0, next);
  out.missingSteps = steps.slice(next);
  if (next === steps.length) {
    if (rule.within !== undefined && lastMs !== null && lastMs - triggerMs > rule.within) {
      out.status = 'failed';
      out.reason = 'sequence-late';
      out.violatedMs = lastMs;
      out.responseMs = lastMs - triggerMs;
    } else {
      out.status = 'passed';
      out.reason = 'ok';
      out.earned = rule.weight;
      out.responseMs = lastMs === null ? null : lastMs - triggerMs;
    }
    return out;
  }
  if (finished) {
    out.status = 'failed';
    out.reason = 'sequence-incomplete';
  }
  return out;
}

function scoreAvoid(
  rule: TrainingRule,
  events: readonly TrainingEvent[],
  finished: boolean,
): TrainingRuleResult {
  const out = base(rule);
  const tagValues = new Map<string, boolean | number | string>();
  for (const ev of events) {
    if (ev.kind === 'tag') {
      tagValues.set(ev.tag, ev.value);
      continue;
    }
    const forbid = rule.forbid;
    if (forbid === undefined) break;
    const hitAction =
      forbid.action !== undefined && ev.kind === 'action' && ev.name === forbid.action;
    const hitAlarm =
      forbid.alarm !== undefined &&
      ev.kind === 'alarm' &&
      ev.id === forbid.alarm &&
      ev.state === 'active';
    if (!hitAction && !hitAlarm) continue;
    if (rule.whileTag !== undefined) {
      // Chưa có giá trị tag = điều kiện chưa chứng minh → không kết tội.
      if (tagValues.get(rule.whileTag.tag) !== rule.whileTag.equals) continue;
    }
    out.status = 'violated';
    out.reason = 'avoid-violated';
    out.violatedMs = ev.simMs;
    return out;
  }
  if (finished) {
    out.status = 'passed';
    out.reason = 'ok';
    out.earned = rule.weight;
  }
  return out;
}

/**
 * Chấm một phiên. `finished=false` = điểm trực tiếp (rule chưa quyết
 * là pending, avoid chưa vi phạm chưa cộng điểm); `finished=true` =
 * kết quả đóng dấu. Critical fail/violated → verdict fail bất kể điểm.
 */
export function scoreTraining(
  scenario: TrainingScenario,
  rawEvents: readonly TrainingEvent[],
  opts?: { finished?: boolean },
): TrainingScoreResult {
  const finished = opts?.finished ?? true;
  const { events, duplicatesDropped } = normalizeTrainingEvents(rawEvents);
  const rules = scenario.scoring.map((rule) => {
    if (rule.kind === 'response') return scoreResponse(rule, events, finished);
    if (rule.kind === 'sequence') return scoreSequence(rule, events, finished);
    return scoreAvoid(rule, events, finished);
  });
  const totalWeight = rules.reduce((n, r) => n + r.weight, 0);
  const earned = rules.reduce((n, r) => n + r.earned, 0);
  const percent = totalWeight === 0 ? 0 : Math.round((earned / totalWeight) * 10000) / 100;
  const criticalViolations = rules
    .filter((r) => r.critical && (r.status === 'failed' || r.status === 'violated'))
    .map((r) => ({ ruleId: r.id, simMs: r.violatedMs, reason: r.reason }));
  const verdict: 'pass' | 'fail' =
    criticalViolations.length > 0 || percent < scenario.passScore ? 'fail' : 'pass';
  const core = {
    scenarioId: scenario.id,
    verdict,
    earned,
    totalWeight,
    percent,
    passScore: scenario.passScore,
    criticalViolations,
    rules,
    eventCount: events.length,
    duplicatesDropped,
  };
  return { ...core, canonical: JSON.stringify(core) };
}

/** Đầu vào thô qua action map: ghi tag / ack alarm / lệnh faceplate. */
export type TrainingRawInput =
  | { kind: 'tagWrite'; tag: string; value: boolean | number | string }
  | { kind: 'ackAlarm'; alarmId: string }
  | { kind: 'faceplate'; equipment: string; command: string };

/**
 * Ánh xạ đầu vào thô → tên action đã khai; không khớp action nào →
 * undefined (host báo TRN-E004, không tự bịa tên action từ tên tag).
 */
export function resolveTrainingAction(
  actions: TrainingActionsFile,
  input: TrainingRawInput,
): string | undefined {
  for (const def of actions.actions) {
    if (matches(def, input)) return def.name;
  }
  return undefined;
}

function matches(def: TrainingActionDef, input: TrainingRawInput): boolean {
  const m = def.match;
  // Đầu vào thô thiếu trường (host chưa validate) không được khớp bừa
  // qua so sánh undefined === undefined với match loại khác.
  if (input.kind === 'tagWrite') {
    return (
      typeof input.tag === 'string' &&
      input.tag !== '' &&
      m.tag !== undefined &&
      m.tag === input.tag &&
      m.equals === input.value
    );
  }
  if (input.kind === 'ackAlarm') {
    return (
      typeof input.alarmId === 'string' && input.alarmId !== '' && m.ackAlarm === input.alarmId
    );
  }
  return (
    typeof input.equipment === 'string' &&
    input.equipment !== '' &&
    typeof input.command === 'string' &&
    input.command !== '' &&
    m.faceplate !== undefined &&
    m.faceplate.equipment === input.equipment &&
    m.faceplate.command === input.command
  );
}

export interface TrainingTimelineDue {
  index: number;
  dueMs: number;
  item: TrainingTimelineItem;
}

/**
 * Timeline due tất định từ sự kiện đã ghi: `at` cố định; `when` =
 * sự kiện alarm-active/action đầu tiên khớp + `after`. Item chưa có
 * sự kiện kích hoạt thì chưa due (không đoán). Thực thi inject vào
 * sim đang chạy: instructor kích tay ở P6.4.7 (tự tiêm đúng due
 * chưa làm, ghi OQ).
 */
/**
 * Mốc due từng timeline item theo index (null = when chưa có sự kiện
 * kích hoạt). Instructor station P6.4.7 suy trạng thái trigger/defer/
 * skip từ đây + lệnh append-only.
 */
export function trainingTimelineDueMs(
  scenario: TrainingScenario,
  rawEvents: readonly TrainingEvent[],
): Array<number | null> {
  const { events } = normalizeTrainingEvents(rawEvents);
  return scenario.timeline.map((item) => {
    if (item.at !== undefined) return item.at;
    if (item.when !== undefined) {
      for (const ev of events) {
        const hitAlarm =
          item.when.alarm !== undefined &&
          ev.kind === 'alarm' &&
          ev.id === item.when.alarm &&
          ev.state === 'active';
        const hitAction =
          item.when.action !== undefined && ev.kind === 'action' && ev.name === item.when.action;
        if (hitAlarm || hitAction) return ev.simMs + item.after;
      }
    }
    return null;
  });
}

export function trainingTimelineDue(
  scenario: TrainingScenario,
  rawEvents: readonly TrainingEvent[],
  upToMs: number,
): TrainingTimelineDue[] {
  const out: TrainingTimelineDue[] = [];
  trainingTimelineDueMs(scenario, rawEvents).forEach((dueMs, index) => {
    const item = scenario.timeline[index];
    if (dueMs !== null && dueMs <= upToMs && item !== undefined) {
      out.push({ index, dueMs, item });
    }
  });
  out.sort((a, b) => a.dueMs - b.dueMs || a.index - b.index);
  return out;
}
