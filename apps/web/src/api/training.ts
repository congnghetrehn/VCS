// Client REST training — @vcs/web (P6.4.6 TR-01/TR-04). UI chỉ qua
// API/WS (guardrail Electron); lỗi server là Diagnostic TRN-E00x.
// Panel tối thiểu chứng minh engine; instructor/trainee đầy đủ P6.4.7.
import type {
  Diagnostic,
  TrainingActionsFile,
  TrainingEvent,
  TrainingModelFile,
  TrainingScenario,
} from '@vcs/schemas';
import { loadToken } from '../shell/ws-v2-client.js';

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

export interface TrainingSessionDetailWire {
  session: TrainingSessionWire;
  events: TrainingEvent[];
  liveScore: TrainingScoreWire;
  timelineDue: Array<{ index: number; dueMs: number }>;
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
      ...(actor !== undefined ? { 'x-vcs-actor': actor } : {}),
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
