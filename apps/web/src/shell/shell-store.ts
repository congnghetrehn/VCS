// Store khung M6 — @vcs/web (P6.0.4). Trạng thái shell: vai trò/kết
// nối WS v2, sim/problems/jobs/events từ topics, dự án/workspace, bố
// cục (dock/inspector/drawer/palette). Dữ liệu tag sống vẫn ở store.ts
// (legacy v1); sim state shell cũng ghi sang store.ts để SimBar dùng
// chung một nguồn sự thật theo route.

import { create } from 'zustand';
import type { JobSummary, ProjectSummary, Role, SimState } from '@vcs/schemas';
import type { ProblemItem } from '../registry/registry.js';

export type ShellConnection = 'connecting' | 'connected' | 'disconnected' | 'auth-error';
export type DockTab = 'problems' | 'events' | 'jobs';

export interface ShellEvent {
  /** Wall time hiển thị (nhãn), không vào logic tất định. */
  atMs: number;
  topic: string;
  type: string;
  summary: string;
}

export interface InspectorEntity {
  kind: string;
  id: string;
  label: string;
}

export interface AuthErrorState {
  code: string;
  message: string;
}

export interface ShellState {
  connection: ShellConnection;
  role: Role | null;
  actor: string | null;
  /** true khi welcome actor=localhost không token (engineer ngầm). */
  viaLocalhost: boolean;
  authError: AuthErrorState | null;
  sim: SimState | null;
  projectId: string | null;
  projectName: string;
  workspaceName: string | null;
  projects: ProjectSummary[] | null;
  projectsError: string | null;
  envVersion: string | null;
  problems: ProblemItem[];
  jobs: JobSummary[];
  events: ShellEvent[];
  commsGatewayCount: number | null;
  filesCount: number | null;
  inspectorEntity: InspectorEntity | null;
  dockOpen: boolean;
  dockTab: DockTab;
  inspectorOpen: boolean;
  drawerOpen: boolean;
  paletteOpen: boolean;
  helpOpen: boolean;
  tokenDialogOpen: boolean;
  /** Thông báo lỗi lệnh gần nhất (banner, đóng được). */
  notice: string | null;

  set: (partial: Partial<ShellState>) => void;
  pushEvent: (event: ShellEvent) => void;
  upsertJob: (job: JobSummary) => void;
  setProblems: (items: ProblemItem[]) => void;
  addProblems: (items: ProblemItem[]) => void;
}

/** Số event log tối đa giữ trong shell. */
export const SHELL_EVENT_CAP = 200;

export const useShellStore = create<ShellState>()((set) => ({
  connection: 'connecting',
  role: null,
  actor: null,
  viaLocalhost: false,
  authError: null,
  sim: null,
  projectId: null,
  projectName: '',
  workspaceName: null,
  projects: null,
  projectsError: null,
  envVersion: null,
  problems: [],
  jobs: [],
  events: [],
  commsGatewayCount: null,
  filesCount: null,
  inspectorEntity: null,
  dockOpen: false,
  dockTab: 'problems',
  inspectorOpen: true,
  drawerOpen: false,
  paletteOpen: false,
  helpOpen: false,
  tokenDialogOpen: false,
  notice: null,

  set(partial) {
    set(partial);
  },
  pushEvent(event) {
    set((s) => {
      const next = [...s.events, event];
      if (next.length > SHELL_EVENT_CAP) next.splice(0, next.length - SHELL_EVENT_CAP);
      return { events: next };
    });
  },
  upsertJob(job) {
    set((s) => {
      const idx = s.jobs.findIndex((j) => j.id === job.id);
      if (idx < 0) return { jobs: [job, ...s.jobs].slice(0, 100) };
      const next = [...s.jobs];
      next[idx] = { ...next[idx], ...job };
      return { jobs: next };
    });
  },
  setProblems(items) {
    set({ problems: [...items] });
  },
  addProblems(items) {
    set((s) => {
      const known = new Set(s.problems.map((d) => `${d.code}\n${d.message}`));
      const fresh = items.filter((d) => !known.has(`${d.code}\n${d.message}`));
      return fresh.length === 0 ? s : { problems: [...s.problems, ...fresh] };
    });
  },
}));

/** Đếm problems theo severity (badge/status bar). */
export function problemCounts(problems: readonly ProblemItem[]): {
  error: number;
  warning: number;
} {
  let error = 0;
  let warning = 0;
  for (const p of problems) {
    if (p.severity === 'error') error += 1;
    else if (p.severity === 'warning') warning += 1;
  }
  return { error, warning };
}

/** Job đang chạy/xếp hàng (chuông thông báo). */
export function activeJobCount(jobs: readonly JobSummary[]): number {
  return jobs.filter((j) => j.state === 'running' || j.state === 'queued' || j.state === 'cancelling')
    .length;
}
