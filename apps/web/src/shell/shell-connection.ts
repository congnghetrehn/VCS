// Nối shell với server qua WS v2 + REST /api/v1 — @vcs/web (P6.0.4).
// Topics sim/jobs/files/problems/workspace/comms → shell store; sim
// state ghi thêm sang store.ts để SimBar dùng chung. REST env/health +
// workspace/projects lấy version/danh sách dự án (Bearer token nếu có;
// 403 vai trò hiện trung thực, không giả dữ liệu).

import {
  envHealthSchema,
  jobSummarySchema,
  projectSummarySchema,
  simStateSchema,
  type EventV2,
  type JobSummary,
  type ProjectSummary,
} from '@vcs/schemas';
import type { ProblemItem } from '../registry/registry.js';
import { useSimStore } from '../store.js';
import type { WsSocketLike } from '../ws-client.js';
import {
  diffCommsState,
  parseCommsState,
  type CommsStateSnapshot,
} from './event-log.js';
import { useShellStore } from './shell-store.js';
import { WsV2Client, loadToken } from './ws-v2-client.js';

let client: WsV2Client | null = null;

/**
 * Baseline trạng thái gateway lần gần nhất (P6.7.1 21:55): comms.status
 * nhịp tim 1s chỉ vào Event log khi diff ra chuyển trạng thái thật.
 * null = chưa có baseline (mới nối/nối lại) → snapshot/status đầu chỉ
 * đặt baseline, không ghi.
 */
let lastCommsState: CommsStateSnapshot | null = null;

/** Xóa baseline comms (nối lại token mới; test regression Event log). */
export function resetCommsEventBaseline(): void {
  lastCommsState = null;
}

/** Listener topic động (run console đăng ký tags/plc khi mount). */
const topicListeners = new Map<string, Set<(event: EventV2) => void>>();

/**
 * Đăng ký nhận sự kiện một topic WS v2 ngoài topics nền của shell
 * (P6.2.3: run console topic `tags`). Trả hàm hủy; listener cuối rời
 * đi thì unsubscribe phía server. Client chưa có (chưa start) vẫn ghi
 * nhận — startShellConnection đăng ký lại khi welcome.
 */
export function onShellTopic(
  topic: string,
  handler: (event: EventV2) => void,
): () => void {
  let set = topicListeners.get(topic);
  if (set === undefined) {
    set = new Set();
    topicListeners.set(topic, set);
    client?.subscribe(topic);
  }
  set.add(handler);
  return () => {
    set.delete(handler);
    if (set.size === 0) {
      topicListeners.delete(topic);
      client?.unsubscribe(topic);
    }
  };
}

/** Gửi lệnh WS v2 bất kỳ qua client shell (lỗi ném cho caller hiện). */
export function shellCommand(cmd: string, args?: unknown): Promise<unknown> {
  if (client === null) return Promise.reject(new Error('WS v2 chưa kết nối'));
  return client.command(cmd, args);
}

export function shellClient(): WsV2Client | null {
  return client;
}

function wsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

function asRecord(data: unknown): Record<string, unknown> | null {
  return typeof data === 'object' && data !== null
    ? (data as Record<string, unknown>)
    : null;
}

function parseProblems(data: unknown): ProblemItem[] {
  const rec = asRecord(data);
  const items = rec?.['items'];
  if (!Array.isArray(items)) return [];
  const out: ProblemItem[] = [];
  for (const item of items) {
    const r = asRecord(item);
    if (r === null) continue;
    const severity = r['severity'];
    out.push({
      code: typeof r['code'] === 'string' ? r['code'] : 'WA-E001',
      severity: severity === 'warning' || severity === 'info' ? severity : 'error',
      message: typeof r['message'] === 'string' ? r['message'] : '',
      ...(typeof r['hint'] === 'string' ? { hint: r['hint'] } : {}),
      ...(typeof r['file'] === 'string' ? { file: r['file'] } : {}),
      ...(typeof r['line'] === 'number' ? { line: r['line'] } : {}),
      ...(typeof r['col'] === 'number' ? { col: r['col'] } : {}),
    });
  }
  return out;
}

function eventSummary(event: EventV2): string {
  const rec = asRecord(event.data);
  if (event.topic === 'files' && typeof rec?.['path'] === 'string') {
    return rec['path'];
  }
  if (event.topic === 'jobs' && typeof rec?.['kind'] === 'string') {
    return `${rec['kind']} ${typeof rec['state'] === 'string' ? rec['state'] : ''}`.trim();
  }
  if (event.topic === 'workspace' && typeof rec?.['projectId'] === 'string') {
    return rec['projectId'];
  }
  return '';
}

/** Áp một sự kiện WS v2 vào shell store (export cho test regression). */
export function applyShellEvent(event: EventV2): void {
  const listeners = topicListeners.get(event.topic);
  if (listeners !== undefined) {
    for (const handler of [...listeners]) handler(event);
  }
  const shell = useShellStore.getState();
  const data = event.data;
  switch (event.topic) {
    case 'sim': {
      const parsed = simStateSchema.safeParse(data);
      if (parsed.success) {
        shell.set({ sim: parsed.data });
        useSimStore.getState().applyState(parsed.data);
      }
      return;
    }
    case 'problems': {
      const items = parseProblems(data);
      if (event.type === 'snapshot' || event.type === 'problems.snapshot') shell.setProblems(items);
      else shell.addProblems(items);
      break;
    }
    case 'jobs': {
      const rec = asRecord(data);
      if (event.type === 'snapshot' && Array.isArray(rec?.['items'])) {
        const jobs: JobSummary[] = [];
        for (const item of rec['items']) {
          const parsed = jobSummarySchema.safeParse(item);
          if (parsed.success) jobs.push(parsed.data);
        }
        shell.set({ jobs });
      } else if (event.type === 'job.progress' && rec !== null) {
        const existing = shell.jobs.find((j) => j.id === rec['id']);
        if (existing !== undefined) {
          shell.upsertJob({
            ...existing,
            progress: typeof rec['progress'] === 'number' ? rec['progress'] : existing.progress,
          });
        }
      } else {
        const parsed = jobSummarySchema.safeParse(data);
        if (parsed.success) shell.upsertJob(parsed.data);
      }
      break;
    }
    case 'files': {
      const rec = asRecord(data);
      if (event.type === 'snapshot' && Array.isArray(rec?.['items'])) {
        shell.set({ filesCount: rec['items'].length });
      }
      break;
    }
    case 'workspace': {
      const rec = asRecord(data);
      if (rec !== null) {
        const current = asRecord(rec['currentProject']);
        shell.set({
          ...(typeof rec['name'] === 'string' ? { workspaceName: rec['name'] } : {}),
          ...(current !== null && typeof current['id'] === 'string'
            ? {
                projectId: current['id'],
                projectName: typeof current['name'] === 'string' ? current['name'] : current['id'],
              }
            : {}),
        });
        if (event.type !== 'snapshot') void fetchShellRest();
      }
      break;
    }
    case 'comms': {
      const rec = asRecord(data);
      if (Array.isArray(rec?.['gateways'])) {
        shell.set({ commsGatewayCount: rec['gateways'].length });
      }
      if (event.type === 'snapshot' || event.type === 'comms.status') {
        const next = parseCommsState(data);
        if (next !== null) {
          // Snapshot (nối/nối lại) chỉ đặt baseline; comms.status diff
          // với baseline, chuyển trạng thái thật mới ghi Event log —
          // nhịp tim stats mỗi giây không ghi (P6.7.1 21:55).
          const summaries =
            event.type === 'snapshot' ? [] : diffCommsState(lastCommsState, next);
          lastCommsState = next;
          for (const summary of summaries) {
            shell.pushEvent({
              atMs: Date.now(),
              topic: 'comms',
              type: 'comms.status',
              summary,
            });
          }
        }
      }
      break;
    }
    default:
      break;
  }
  // Topic tags/plc nhịp 10 Hz + comms.status nhịp tim 1s: không đổ
  // thẳng vào Event log (comms đã diff chuyển trạng thái ở trên;
  // trùng liên tiếp còn được gộp ×N ở pushEvent).
  if (
    event.type !== 'snapshot' &&
    event.topic !== 'tags' &&
    event.topic !== 'plc' &&
    event.type !== 'comms.status'
  ) {
    shell.pushEvent({
      atMs: Date.now(),
      topic: event.topic,
      type: event.type,
      summary: eventSummary(event),
    });
  }
}

function parseProjects(data: unknown): ProjectSummary[] | null {
  const rec = asRecord(data);
  if (rec === null || !Array.isArray(rec['items'])) return null;
  const out: ProjectSummary[] = [];
  for (const item of rec['items']) {
    const parsed = projectSummarySchema.safeParse(item);
    if (!parsed.success) return null;
    out.push(parsed.data);
  }
  return out;
}

/** REST env + projects; lỗi vai trò/mạng ghi rõ vào store. */
export async function fetchShellRest(): Promise<void> {
  const shell = useShellStore.getState();
  const { token } = loadToken(window.sessionStorage);
  const headers: Record<string, string> = {};
  if (token !== undefined) headers['Authorization'] = `Bearer ${token}`;
  try {
    const envRes = await fetch('/api/v1/env/health', { headers });
    if (envRes.ok) {
      const parsed = envHealthSchema.safeParse(await envRes.json());
      if (parsed.success) {
        shell.set({
          envVersion: parsed.data.version,
          ...(parsed.data.workspace !== undefined
            ? { workspaceName: parsed.data.workspace.name }
            : {}),
          ...(parsed.data.currentProject !== undefined &&
          parsed.data.currentProject !== null
            ? {
                projectId: parsed.data.currentProject.id,
                projectName: parsed.data.currentProject.name,
              }
            : {}),
        });
      }
    }
  } catch {
    // Mất mạng: WS status đã hiện stale; version giữ giá trị cũ.
  }
  try {
    const res = await fetch('/api/v1/workspace/projects', { headers });
    if (!res.ok) {
      shell.set({
        projects: null,
        projectsError: `HTTP ${String(res.status)}`,
      });
      return;
    }
    const items = parseProjects(await res.json());
    if (items !== null) {
      shell.set({ projects: items, projectsError: null });
    } else {
      shell.set({ projects: null, projectsError: 'WA-E001' });
    }
  } catch (err) {
    shell.set({
      projects: null,
      projectsError: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Khởi động kết nối shell (idempotent; token đổi → restartShellConnection). */
export function startShellConnection(): void {
  if (client !== null) return;
  const { token, actor } = loadToken(window.sessionStorage);
  const shell = useShellStore.getState();
  client = new WsV2Client(
    wsUrl(),
    (url) => new WebSocket(url) as unknown as WsSocketLike,
    {
      token,
      actor,
      onStatus: (status) => {
        useShellStore.getState().set({ connection: status });
      },
      onWelcome: (welcome, sentToken) => {
        useShellStore.getState().set({
          role: welcome.role,
          actor: welcome.actor,
          viaLocalhost: !sentToken && welcome.actor === 'localhost',
          authError: null,
          projectId: welcome.projectId ?? useShellStore.getState().projectId,
          projectName: welcome.project.name,
          sim: welcome.sim,
        });
        for (const topic of topicListeners.keys()) client?.subscribe(topic);
        useSimStore.getState().setProject(welcome.project.name, welcome.project.language);
        useSimStore.getState().applyState(welcome.sim);
        void fetchShellRest();
      },
      onEvent: applyShellEvent,
      onAuthError: (diagnostic) => {
        useShellStore.getState().set({
          authError: { code: diagnostic.code, message: diagnostic.message },
          role: null,
          tokenDialogOpen: true,
        });
      },
      onInvalidMessage: (reason) => {
        useShellStore.getState().pushEvent({
          atMs: Date.now(),
          topic: 'ws',
          type: 'invalid',
          summary: reason,
        });
      },
    },
  );
  shell.set({ connection: 'connecting' });
  client.connect();
}

/** Nối lại với token mới (sau khi nhập/xóa token). */
export function restartShellConnection(): void {
  client?.stop();
  client = null;
  resetCommsEventBaseline();
  useShellStore.getState().set({ role: null, actor: null, viaLocalhost: false });
  startShellConnection();
}

/** Gửi lệnh sim qua WS v2; lỗi hiện notice, không nuốt. */
export async function shellSimCommand(
  cmd: 'sim.command' | 'sim.timeScale',
  args: unknown,
): Promise<void> {
  const c = client;
  if (c === null) return;
  try {
    await c.command(cmd, args);
  } catch (err) {
    useShellStore.getState().pushEvent({
      atMs: Date.now(),
      topic: 'sim',
      type: 'command-error',
      summary: err instanceof Error ? err.message : String(err),
    });
    useShellStore.getState().set({
      notice: err instanceof Error ? err.message : String(err),
    });
  }
}
