// Instructor/trainee/debrief lõi thuần — @vcs/training (M6 §10.5
// TR-02/TR-03, P6.4.7 Q1–Q3=A, docs/plans/P6.4.7.md). Không I/O,
// không wall-clock: host (server) lo DB/sim/quyền/audit/hash sha256,
// package này lo ẩn đáp án cho trainee, trạng thái timeline từ lệnh
// append-only, canonical tất định cho checkpoint/debrief và render
// debrief HTML tất định (escape mọi chuỗi người dùng).

import type { TrainingEvent, TrainingScenario } from '@vcs/schemas';
import {
  normalizeTrainingEvents,
  trainingTimelineDueMs,
  type TrainingScoreResult,
} from './engine.js';

/**
 * Kịch bản trả cho trainee: ẩn đáp án (Q1=A). Chỉ giữ id/title/level/
 * passScore/objectives + rule id/title/weight/kind; bỏ expect/forbid/
 * trigger/within/whileTag/critical, bỏ timeline inject/source/
 * instructorNote/start (chỉ còn message/end — nội dung gửi trainee).
 * Hình dạng vẫn là TrainingScenario (trường đáp án là optional trong
 * schema) để wire không đổi, nhưng KHÔNG dùng bản này để chấm.
 */
export function redactScenarioForTrainee(scenario: TrainingScenario): TrainingScenario {
  return {
    id: scenario.id,
    title: scenario.title,
    level: scenario.level,
    passScore: scenario.passScore,
    timeline: scenario.timeline
      .filter((t) => t.message !== undefined || t.end)
      .map((t) => ({
        ...(t.at !== undefined ? { at: t.at } : {}),
        ...(t.when !== undefined
          ? {
              when: {
                ...(t.when.alarm !== undefined ? { alarm: t.when.alarm } : {}),
              },
            }
          : {}),
        after: t.after,
        ...(t.message !== undefined ? { message: t.message } : {}),
        end: t.end,
      }))
      // when chỉ còn action (đáp án) mà không còn alarm -> bỏ item,
      // tránh when rỗng sai schema khi client validate lại.
      .filter((t) => t.at !== undefined || t.when?.alarm !== undefined),
    objectives: scenario.objectives,
    scoring: scenario.scoring.map((r) => ({
      id: r.id,
      title: r.title,
      weight: r.weight,
      kind: r.kind,
      critical: false,
    })),
  };
}

/**
 * Điểm trả cho trainee: percent/verdict/rule status+earned giữ nguyên
 * (điểm trực tiếp Q2), nhưng bỏ completed/missing steps (lộ trình tự
 * sequence = đáp án), cờ critical + criticalViolations (chi tiết
 * critical Q1) và canonical (chứa cả hai thứ trên).
 */
export function redactScoreForTrainee(result: TrainingScoreResult): TrainingScoreResult {
  return {
    ...result,
    criticalViolations: [],
    rules: result.rules.map((r) => ({
      ...r,
      critical: false,
      completedSteps: [],
      missingSteps: [],
    })),
    canonical: '',
  };
}

/** Lệnh instructor tối thiểu để suy trạng thái (host lưu append-only). */
export interface TrainingCommandLike {
  kind: string;
  simMs: number;
  payload: unknown;
}

export type TrainingTimelineStateKind =
  | 'pending'
  | 'due'
  | 'triggered'
  | 'deferred'
  | 'skipped';

export interface TrainingTimelineState {
  index: number;
  state: TrainingTimelineStateKind;
  /** Mốc due gốc từ kịch bản/sự kiện; null = chưa có sự kiện kích hoạt. */
  dueMs: number | null;
  /** Tổng hoãn instructor đã cộng (sim ms). */
  deferredMs: number;
  /** dueMs + deferredMs; null khi dueMs null. */
  effectiveDueMs: number | null;
  /** simMs lệnh trigger/skip gần nhất quyết định trạng thái. */
  decidedMs: number | null;
}

function commandIndex(payload: unknown): number | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const idx = (payload as Record<string, unknown>)['index'];
  return typeof idx === 'number' && Number.isInteger(idx) && idx >= 0 ? idx : null;
}

function commandDeferMs(payload: unknown): number {
  if (typeof payload !== 'object' || payload === null) return 0;
  const v = (payload as Record<string, unknown>)['deferMs'];
  return typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0;
}

/**
 * Trạng thái timeline suy thuần từ kịch bản + sự kiện + lệnh
 * append-only (Q2=A): trigger/skip là quyết định cuối thắng (lệnh sau
 * ghi đè trạng thái suy ra, lịch sử lệnh không sửa), defer cộng dồn
 * vào effectiveDueMs. Chưa quyết: due khi effectiveDueMs <= nowMs,
 * deferred khi đã hoãn mà chưa tới mốc mới, còn lại pending.
 */
export function trainingTimelineStates(
  scenario: TrainingScenario,
  events: readonly TrainingEvent[],
  commands: readonly TrainingCommandLike[],
  nowMs: number,
): TrainingTimelineState[] {
  const due = trainingTimelineDueMs(scenario, events);
  return scenario.timeline.map((_, index) => {
    let deferredMs = 0;
    let decided: { state: 'triggered' | 'skipped'; simMs: number } | null = null;
    for (const cmd of commands) {
      if (commandIndex(cmd.payload) !== index) continue;
      if (cmd.kind === 'timeline.defer') deferredMs += commandDeferMs(cmd.payload);
      else if (cmd.kind === 'timeline.trigger') decided = { state: 'triggered', simMs: cmd.simMs };
      else if (cmd.kind === 'timeline.skip') decided = { state: 'skipped', simMs: cmd.simMs };
    }
    const dueMs: number | null = due[index] as number | null;
    const effectiveDueMs = dueMs === null ? null : dueMs + deferredMs;
    let state: TrainingTimelineStateKind;
    if (decided !== null) state = decided.state;
    else if (effectiveDueMs !== null && effectiveDueMs <= nowMs) state = 'due';
    else if (deferredMs > 0) state = 'deferred';
    else state = 'pending';
    return {
      index,
      state,
      dueMs,
      deferredMs,
      effectiveDueMs,
      decidedMs: decided?.simMs ?? null,
    };
  });
}

/** Frozen suy từ lệnh freeze/unfreeze mới nhất (Q2=A). */
export function trainingFrozen(commands: readonly TrainingCommandLike[]): boolean {
  let frozen = false;
  for (const cmd of commands) {
    if (cmd.kind === 'freeze') frozen = true;
    else if (cmd.kind === 'unfreeze') frozen = false;
  }
  return frozen;
}

/** JSON canonical tất định: khóa object sắp xếp đệ quy, mảng giữ thứ tự. */
export function trainingCanonicalJson(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => trainingCanonicalJson(v)).join(',')}]`;
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec)
    .filter((k) => rec[k] !== undefined)
    .sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${trainingCanonicalJson(rec[k])}`)
    .join(',')}}`;
}

/** Canonical của danh sách sự kiện đã chuẩn hóa (khử trùng + sắp simMs). */
export function trainingEventsCanonical(events: readonly TrainingEvent[]): string {
  return trainingCanonicalJson(normalizeTrainingEvents(events).events);
}

export interface TrainingCheckpointCanonicalInput {
  sessionId: string;
  scenarioHash: string;
  simMs: number;
  snapshot: unknown;
  eventsHash: string;
  eventCount: number;
}

/** Canonical checkpoint (Q3=A): host băm sha256 thành checkpoint hash. */
export function trainingCheckpointCanonical(input: TrainingCheckpointCanonicalInput): string {
  return trainingCanonicalJson({ kind: 'training-checkpoint', version: 1, ...input });
}

export interface TrainingDebriefComment {
  author: string;
  role: string;
  body: string;
  wallAt: string;
}

export interface TrainingDebriefData {
  sessionId: string;
  scenarioId: string;
  scenarioTitle: { vi: string; en: string };
  trainee: string;
  official: boolean;
  modelApproved: boolean;
  verdict: 'pass' | 'fail';
  percent: number;
  passScore: number;
  resultHash: string;
  eventsHash: string;
  /** true = bản trainee rút gọn (không chi tiết critical/đáp án). */
  redacted: boolean;
  rules: Array<{
    id: string;
    title: { vi: string; en: string };
    kind: string;
    critical: boolean;
    weight: number;
    earned: number;
    status: string;
    reason: string;
    responseMs: number | null;
    violatedMs: number | null;
  }>;
  criticalViolations: Array<{ ruleId: string; simMs: number | null; reason: string }>;
  events: TrainingEvent[];
  commands: Array<{ kind: string; simMs: number; actor: string; summary: string }>;
  messages: Array<{ simMs: number; actor: string; text: string }>;
  comments: TrainingDebriefComment[];
}

/** Canonical payload debrief (Q3=A): host băm sha256, verify so lại. */
export function trainingDebriefCanonical(data: TrainingDebriefData): string {
  return trainingCanonicalJson({ kind: 'training-debrief', version: 1, ...data });
}

export function escapeTrainingHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function eventSummary(ev: TrainingEvent): string {
  if (ev.kind === 'action') return `action ${ev.name}`;
  if (ev.kind === 'alarm') return `alarm ${ev.id} ${ev.state}`;
  return `tag ${ev.tag} = ${JSON.stringify(ev.value)}`;
}

/**
 * Debrief HTML tất định từ dữ liệu đóng dấu (Q2/Q3=A): cùng dữ liệu
 * → cùng byte. Không asset ngoài, không script; mọi chuỗi người dùng
 * escape. Bản redacted không in critical/criticalViolations và sự
 * kiện action vẫn hiện tên action trainee đã làm (hành vi của chính
 * họ, không phải đáp án kỳ vọng).
 */
export function renderTrainingDebriefHtml(
  data: TrainingDebriefData,
  lang: 'vi' | 'en' = 'vi',
): string {
  const e = escapeTrainingHtml;
  const L =
    lang === 'vi'
      ? {
          title: 'Báo cáo debrief huấn luyện',
          scenario: 'Kịch bản',
          trainee: 'Học viên',
          verdict: 'Kết quả',
          score: 'Điểm',
          official: 'Chính thức (official)',
          practice: 'Luyện tập (practice) — không phải bằng chứng chính thức',
          rules: 'Rule chấm điểm',
          rule: 'Rule',
          kind: 'Loại',
          weight: 'Trọng số',
          earned: 'Đạt',
          status: 'Trạng thái',
          critical: 'Critical vi phạm',
          events: 'Sự kiện (sim time)',
          commands: 'Lệnh instructor',
          messages: 'Tin nhắn instructor',
          comments: 'Nhận xét giảng viên',
          none: 'Không có',
          hashNote:
            'Hash kết quả/sự kiện để verify tính lại từ dữ liệu phiên; debrief không phải chứng chỉ pháp lý (không chữ ký PKI).',
          redactedNote: 'Bản rút gọn cho học viên: chi tiết đáp án/critical đã ẩn.',
        }
      : {
          title: 'Training debrief report',
          scenario: 'Scenario',
          trainee: 'Trainee',
          verdict: 'Verdict',
          score: 'Score',
          official: 'Official',
          practice: 'Practice — not official evidence',
          rules: 'Scoring rules',
          rule: 'Rule',
          kind: 'Kind',
          weight: 'Weight',
          earned: 'Earned',
          status: 'Status',
          critical: 'Critical violations',
          events: 'Events (sim time)',
          commands: 'Instructor commands',
          messages: 'Instructor messages',
          comments: 'Instructor comments',
          none: 'None',
          hashNote:
            'Result/events hashes verify by recomputing from session data; this debrief is not a legal certificate (no PKI signature).',
          redactedNote: 'Trainee redacted copy: answer/critical details are hidden.',
        };
  const title = lang === 'vi' ? data.scenarioTitle.vi : data.scenarioTitle.en;
  const ruleRows = data.rules
    .map((r) => {
      const crit = !data.redacted && r.critical ? ' [critical]' : '';
      const rt = lang === 'vi' ? r.title.vi : r.title.en;
      return `<tr><td>${e(r.id)}${crit}</td><td>${e(rt)}</td><td>${e(r.kind)}</td><td>${String(r.earned)}/${String(r.weight)}</td><td>${e(r.status)} (${e(r.reason)})</td></tr>`;
    })
    .join('\n');
  const critBlock =
    !data.redacted && data.criticalViolations.length > 0
      ? `<h2>${e(L.critical)}</h2><ul>${data.criticalViolations
          .map(
            (c) =>
              `<li>${e(c.ruleId)} @ ${c.simMs === null ? '—' : `${String(c.simMs)} ms`} (${e(c.reason)})</li>`,
          )
          .join('')}</ul>`
      : '';
  const eventRows = data.events
    .map(
      (ev) =>
        `<tr><td>${String(ev.simMs)}</td><td>${e(eventSummary(ev))}</td><td>${e(ev.actor ?? '')}</td></tr>`,
    )
    .join('\n');
  const commandRows = data.commands
    .map(
      (c) =>
        `<tr><td>${String(c.simMs)}</td><td>${e(c.kind)}</td><td>${e(c.summary)}</td><td>${e(c.actor)}</td></tr>`,
    )
    .join('\n');
  const messageItems = data.messages
    .map((m) => `<li>[${String(m.simMs)} ms] ${e(m.actor)}: ${e(m.text)}</li>`)
    .join('');
  const commentItems = data.comments
    .map(
      (c) =>
        `<li><strong>${e(c.author)}</strong> (${e(c.role)}, ${e(c.wallAt)}): ${e(c.body)}</li>`,
    )
    .join('');
  return [
    '<!DOCTYPE html>',
    `<html lang="${lang}"><head><meta charset="utf-8">`,
    `<title>${e(L.title)} — ${e(title)}</title>`,
    '<style>body{font-family:system-ui,sans-serif;margin:2rem;color:CanvasText;background:Canvas}table{border-collapse:collapse;margin:1rem 0}th,td{border:1px solid GrayText;padding:.3rem .6rem;text-align:left}code{word-break:break-all}</style>',
    '</head><body>',
    `<h1>${e(L.title)}</h1>`,
    data.redacted ? `<p>${e(L.redactedNote)}</p>` : '',
    `<p>${e(L.scenario)}: <strong>${e(title)}</strong> (${e(data.scenarioId)})<br>`,
    `${e(L.trainee)}: ${e(data.trainee)}<br>`,
    `${e(L.verdict)}: <strong>${e(data.verdict)}</strong> — ${e(L.score)} ${String(data.percent)}% (≥ ${String(data.passScore)}%)<br>`,
    `${data.official ? e(L.official) : e(L.practice)}; modelApproved=${String(data.modelApproved)}</p>`,
    `<h2>${e(L.rules)}</h2>`,
    `<table><thead><tr><th>${e(L.rule)}</th><th></th><th>${e(L.kind)}</th><th>${e(L.earned)}/${e(L.weight)}</th><th>${e(L.status)}</th></tr></thead><tbody>`,
    ruleRows,
    '</tbody></table>',
    critBlock,
    `<h2>${e(L.events)}</h2>`,
    `<table><thead><tr><th>simMs</th><th></th><th>actor</th></tr></thead><tbody>`,
    eventRows,
    '</tbody></table>',
    `<h2>${e(L.commands)}</h2>`,
    data.commands.length > 0
      ? `<table><thead><tr><th>simMs</th><th>kind</th><th></th><th>actor</th></tr></thead><tbody>\n${commandRows}\n</tbody></table>`
      : `<p>${e(L.none)}</p>`,
    `<h2>${e(L.messages)}</h2>`,
    data.messages.length > 0 ? `<ul>${messageItems}</ul>` : `<p>${e(L.none)}</p>`,
    `<h2>${e(L.comments)}</h2>`,
    data.comments.length > 0 ? `<ul>${commentItems}</ul>` : `<p>${e(L.none)}</p>`,
    `<p>${e(L.hashNote)}<br>resultHash: <code>${e(data.resultHash)}</code><br>eventsHash: <code>${e(data.eventsHash)}</code><br>session: <code>${e(data.sessionId)}</code></p>`,
    '</body></html>',
    '',
  ]
    .filter((line) => line !== '')
    .join('\n');
}
