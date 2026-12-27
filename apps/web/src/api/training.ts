// Client REST training — @vcs/web (P6.4.6 TR-01/TR-04 + P6.4.7
// TR-02/TR-03 instructor/trainee/debrief). UI chỉ qua API/WS
// (guardrail Electron); lỗi server là Diagnostic TRN-E00x. Trainee
// nhận bản rút gọn từ server (không expect/forbid/critical).
import type {
  Diagnostic,
  TrainingActionsFile,
  TrainingEvent,
  TrainingModelFile,
  TrainingScenario,
} from '@vcs/schemas';
import { encodeActorHeader, loadToken } from '../shell/ws-v2-client.js';

export interface TrainingScenarioEntryWire {
  scenario: TrainingScenario;
  path: string;
  etag: string;
}

export interface TrainingSnapshotWire {
  model: TrainingModelFile;
  modelEtag: string | null;
  officialAllowed: boolean;
  actions: TrainingActionsFile;
  actionsEtag: string | null;
  scenarios: TrainingScenarioEntryWire[];
  diagnostics: Diagnostic[];
  /** true khi người gọi là trainee: kịch bản đã ẩn đáp án. */
  redacted?: boolean;
}

export interface TrainingSessionWire {
  id: string;
  scenarioId: string;
  scenarioHash: string;
  trainee: string;
  createdBy: string;
  createdRole: string;
  state: 'running' | 'finished' | 'aborted';
  official: boolean;
  modelApproved: boolean;
  startedWallAt: string;
  endedWallAt?: string;
  verdict?: 'pass' | 'fail';
  scorePercent?: number;
  resultHash?: string;
  /** Snapshot kịch bản đóng dấu (trainee nhận bản rút gọn). */
  scenario?: TrainingScenario;
}

export interface TrainingRuleResultWire {
  id: string;
  kind: 'response' | 'sequence' | 'avoid';
  critical: boolean;
  weight: number;
  earned: number;
  status: 'passed' | 'failed' | 'violated' | 'pending';
  reason: string;
  responseMs: number | null;
  violatedMs: number | null;
  completedSteps: string[];
  missingSteps: string[];
}

export interface TrainingScoreWire {
  scenarioId: string;
  verdict: 'pass' | 'fail';
  earned: number;
  totalWeight: number;
  percent: number;
  passScore: number;
  criticalViolations: Array<{ ruleId: string; simMs: number | null; reason: string }>;
  rules: TrainingRuleResultWire[];
  eventCount: number;
}

export interface TrainingCommandWire {
  id: string;
  sessionId: string;
  commandId: string;
  kind: string;
  simMs: number;
  actor: string;
  role: string;
  payload: unknown;
  payloadHash: string;
  createdWallAt: string;
}

export interface TrainingMessageWire {
  commandId: string;
  simMs: number;
  actor: string;
  text: string;
}

export interface TrainingTimelineStateWire {
  index: number;
  state: 'pending' | 'due' | 'deferred' | 'triggered' | 'skipped';
  dueMs: number | null;
  deferredMs: number;
  effectiveDueMs: number | null;
  decidedMs: number | null;
}

export interface TrainingCheckpointWire {
  id: string;
  sessionId: string;
  label: string;
  simMs: number;
  scenarioHash: string;
  eventsHash: string;
  eventCount: number;
  checkpointHash: string;
  createdBy: string;
  createdWallAt: string;
  liveScore?: TrainingScoreWire;
}

export interface TrainingCommentWire {
  id: string;
  sessionId: string;
  actor: string;
  role: string;
  body: string;
  createdWallAt: string;
}

export interface TrainingDebriefSummaryWire {
  id: string;
  sessionId: string;
  lang: 'vi' | 'en';
  payloadHash: string;
  htmlHash: string;
  resultHash: string;
  eventsHash: string;
  commentsCount: number;
  createdBy: string;
  createdWallAt: string;
}

export interface TrainingSessionDetailWire {
  session: TrainingSessionWire;
  events: TrainingEvent[];
  liveScore: TrainingScoreWire;
  timelineDue: Array<{ index: number; dueMs: number; item?: unknown }>;
  commands: TrainingCommandWire[];
  messages: TrainingMessageWire[];
  timelineStates: TrainingTimelineStateWire[];
  frozen: boolean;
  checkpoints: TrainingCheckpointWire[];
  comments: TrainingCommentWire[];
  debrief: TrainingDebriefSummaryWire | null;
  origin: { parentSessionId: string; checkpointId: string } | null;
}

export interface TrainingKioskWire {
  locked: boolean;
  sessionId: string | null;
  scenarioId: string | null;
  // Server không trả projectId: endpoint thuộc dự án đang mở, shell
  // tự gắn projectId từ route/dự án mở (App.tsx).
}

export interface TrainingMirrorWire {
  session: TrainingSessionWire;
  frozen: boolean;
  timelineStates: TrainingTimelineStateWire[];
  liveScore: TrainingScoreWire;
  messages: TrainingMessageWire[];
  operatorRecent: Array<Record<string, unknown>>;
  lastScreenId: string | null;
  mirrorAvailable: boolean;
  mirror: { sim: unknown; tags: unknown; alarms: unknown; plant: unknown } | null;
}

export type TrainingInstructorKind =
  | 'timeline.trigger'
  | 'timeline.defer'
  | 'timeline.skip'
  | 'fault.inject'
  | 'fault.clear'
  | 'source.set'
  | 'freeze'
  | 'unfreeze'
  | 'message';

export interface TrainingInstructorInput {
  commandId: string;
  kind: TrainingInstructorKind;
  index?: number;
  deferMs?: number;
  equipment?: string;
  fault?: string;
  faultId?: string;
  tag?: string;
  value?: unknown;
  text?: string;
}

export class TrainingApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'TrainingApiError';
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(path: string, init?: { method: string; body?: unknown }): Promise<T> {
  const { token, actor } =
    typeof window === 'undefined'
      ? { token: undefined, actor: undefined }
      : loadToken(window.sessionStorage);
  const res = await fetch(path, {
    method: init?.method ?? 'GET',
    headers: {
      ...(token !== undefined ? { Authorization: `Bearer ${token}` } : {}),
      ...(actor !== undefined ? { 'x-vcs-actor': encodeActorHeader(actor) } : {}),
      ...(init?.body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
  const text = await res.text();
  let body: unknown;
  try {
    body = text === '' ? {} : (JSON.parse(text) as unknown);
  } catch {
    body = {};
  }
  if (!res.ok) {
    const rec =
      typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
    const err =
      typeof rec['error'] === 'object' && rec['error'] !== null
        ? (rec['error'] as Record<string, unknown>)
        : {};
    throw new TrainingApiError(
      res.status,
      typeof err['code'] === 'string' ? err['code'] : 'TRN-E004',
      typeof err['message'] === 'string' ? err['message'] : res.statusText,
    );
  }
  return body as T;
}

export function fetchTraining(): Promise<TrainingSnapshotWire> {
  return requestJson<TrainingSnapshotWire>('/api/v1/training');
}

export function fetchTrainingSessions(): Promise<{
  items: TrainingSessionWire[];
  total: number;
}> {
  return requestJson('/api/v1/training/sessions?limit=100&offset=0');
}

export function createTrainingSession(input: {
  scenarioId: string;
  trainee?: string;
  official: boolean;
}): Promise<{ session: TrainingSessionWire }> {
  return requestJson('/api/v1/training/sessions', { method: 'POST', body: input });
}

export function fetchTrainingSession(id: string): Promise<TrainingSessionDetailWire> {
  return requestJson(`/api/v1/training/sessions/${encodeURIComponent(id)}`);
}

export function finishTrainingSession(
  id: string,
): Promise<{ session: TrainingSessionWire; result: TrainingScoreWire; alreadyFinished: boolean }> {
  return requestJson(`/api/v1/training/sessions/${encodeURIComponent(id)}/finish`, {
    method: 'POST',
    body: {},
  });
}

export function abortTrainingSession(id: string): Promise<{ session: TrainingSessionWire }> {
  return requestJson(`/api/v1/training/sessions/${encodeURIComponent(id)}/abort`, {
    method: 'POST',
    body: {},
  });
}

export function replayTrainingSession(
  id: string,
): Promise<{ matches: boolean | null; replayHash: string; storedHash: string | null }> {
  return requestJson(`/api/v1/training/sessions/${encodeURIComponent(id)}/replay`, {
    method: 'POST',
    body: {},
  });
}

export function fetchTrainingKiosk(): Promise<TrainingKioskWire> {
  return requestJson('/api/v1/training/kiosk');
}

export function instructorCommand(
  sessionId: string,
  input: TrainingInstructorInput,
): Promise<{
  command: TrainingCommandWire;
  inserted: boolean;
  frozen: boolean;
  timelineStates: TrainingTimelineStateWire[];
  liveScore: TrainingScoreWire;
}> {
  return requestJson(`/api/v1/training/sessions/${encodeURIComponent(sessionId)}/instructor`, {
    method: 'POST',
    body: input,
  });
}

export function fetchTrainingMirror(sessionId: string): Promise<TrainingMirrorWire> {
  return requestJson(`/api/v1/training/sessions/${encodeURIComponent(sessionId)}/mirror`);
}

export function createTrainingCheckpoint(
  sessionId: string,
  label: string,
): Promise<{ checkpoint: TrainingCheckpointWire }> {
  return requestJson(`/api/v1/training/sessions/${encodeURIComponent(sessionId)}/checkpoints`, {
    method: 'POST',
    body: { label },
  });
}

export function restoreTrainingCheckpoint(
  checkpointId: string,
  official: boolean,
): Promise<{
  session: TrainingSessionWire;
  origin: { parentSessionId: string; checkpointId: string };
  copiedEvents: number;
}> {
  return requestJson(`/api/v1/training/checkpoints/${encodeURIComponent(checkpointId)}/restore`, {
    method: 'POST',
    body: { official },
  });
}

export function verifyTrainingCheckpoint(checkpointId: string): Promise<{
  matches: boolean;
  eventsMatches: boolean;
  hashMatches: boolean;
}> {
  return requestJson(`/api/v1/training/checkpoints/${encodeURIComponent(checkpointId)}/verify`, {
    method: 'POST',
    body: {},
  });
}

export function deleteTrainingCheckpoint(
  checkpointId: string,
  reason: string,
): Promise<{ deleted: boolean }> {
  return requestJson(`/api/v1/training/checkpoints/${encodeURIComponent(checkpointId)}/delete`, {
    method: 'POST',
    body: { reason },
  });
}

export function addTrainingComment(
  sessionId: string,
  body: string,
): Promise<{ comment: TrainingCommentWire }> {
  return requestJson(`/api/v1/training/sessions/${encodeURIComponent(sessionId)}/comments`, {
    method: 'POST',
    body: { body },
  });
}

export function generateTrainingDebrief(
  sessionId: string,
  lang: 'vi' | 'en',
): Promise<{ debrief: TrainingDebriefSummaryWire }> {
  return requestJson(`/api/v1/training/sessions/${encodeURIComponent(sessionId)}/debrief`, {
    method: 'POST',
    body: { lang },
  });
}

export function fetchTrainingDebrief(
  sessionId: string,
  lang: 'vi' | 'en',
): Promise<{ debrief: TrainingDebriefSummaryWire; html: string; redacted: boolean }> {
  return requestJson(
    `/api/v1/training/sessions/${encodeURIComponent(sessionId)}/debrief?format=json&lang=${lang}`,
  );
}

export function verifyTrainingDebrief(sessionId: string): Promise<{
  matches: boolean;
  resultMatches: boolean;
  eventsMatches: boolean;
  payloadMatches: boolean;
  htmlMatches: boolean;
  commentsStale: boolean;
}> {
  return requestJson(`/api/v1/training/sessions/${encodeURIComponent(sessionId)}/debrief/verify`, {
    method: 'POST',
    body: {},
  });
}

export function deleteTrainingDebrief(
  debriefId: string,
  reason: string,
): Promise<{ deleted: boolean }> {
  return requestJson(`/api/v1/training/debriefs/${encodeURIComponent(debriefId)}/delete`, {
    method: 'POST',
    body: { reason },
  });
}
