// Server Fastify cấp tiến trình — @vcs/server (M0 §8.2, M6 §3.2 P6.0.3).
// createServer(dir): nhận diện workspace/project (WorkspaceService),
// AuthLite/TLS/static/WS-route cấp tiến trình, một ProjectSession mở
// tại một thời điểm; route dự án delegate qua SessionRef vào Fastify
// nội bộ của session hiện hành (chưa mở → 409 PJ-E005, đang đóng →
// PJ-E011). Serve project trực tiếp giữ nguyên hành vi cũ; serve
// workspace mở lastOpenedProjectId (hoặc --project), không có thì chưa
// mở dự án nào. Project lỗi validate → ProjectInvalidError (exit 2).

import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import websocket from '@fastify/websocket';
import fastifyStatic from '@fastify/static';
import type { VerifyClientCallbackAsync } from 'ws';
import type { GatewayManager } from '@vcs/comms';
import {
  diag,
  type CreateProjectBody,
  type DashboardSummary,
  type DeletedProjectTombstone,
  type Diagnostic,
  type PackageJob,
  type OpenProjectResult,
  type ProjectSummary,
  type Role,
  type WorkspaceInfo,
} from '@vcs/schemas';
import { StoreRepo, openStore, type ArtifactStore, type RunStore } from '@vcs/store';
import { isOriginAllowed, resolveServerConfig, type ServerConfigInput } from './config.js';
import { buildDashboardSummary } from './dashboard.js';
import {
  exportProjectPackage,
  importProjectPackage,
  packageDiagnostic,
} from './project-package.js';
import { EventBus } from './event-bus.js';
import type { FileService } from './files.js';
import type { JobService } from './jobs.js';
import {
  ProjectSession,
  SessionRef,
  validateProject,
  type ProjectSessionDeps,
} from './project-session.js';
import { registerEnvRoutes } from './routes/v1/env.js';
import { registerIntakeRoutes, registerIntakeUploadRoute } from './routes/v1/intake.js';
import type { RungHealthOptions } from '@vcs/importers';
import { registerWorkspaceRoutes } from './routes/v1/workspace.js';
import type { SimulationService } from './sim-service.js';
import {
  AuthError,
  AuthLite,
  authenticateRequest,
  sendAuthError,
  type AuthContext,
} from './auth.js';
import { VERSION } from './version.js';
import type { WsHub } from './ws.js';
import { WorkspaceError, WorkspaceService } from './workspace.js';

const WS_HARD_MAX_PAYLOAD_BYTES = 1024 * 1024;

export interface CreateServerOptions {
  config?: ServerConfigInput;
  now?: () => number;
  webDistDir?: string;
  templatesDir?: string;
  silent?: boolean;
  logStream?: NodeJS.WritableStream;
  noComms?: boolean;
  auth?: { tokenHashes?: { [K in Role]?: string | undefined } };
  /** P6.0.3: mở đích danh dự án trong workspace (vcs serve --project). */
  projectId?: string;
  /** Trần chờ đóng job/adapter (test tiêm nhỏ). */
  closeTimeoutMs?: number;
  /** P6.8.1: cấu hình sidecar rung nội bộ (Electron resources/kit/test). */
  intake?: RungHealthOptions;
}

export interface RunningServer {
  fastify: FastifyInstance;
  startupWarnings: Diagnostic[];
  /** Session hiện hành; truy cập khi chưa mở dự án → WorkspaceError PJ-E005. */
  service: SimulationService;
  hub: WsHub;
  manager: GatewayManager;
  auth: AuthLite;
  files: FileService;
  eventBus: EventBus;
  store: RunStore;
  repo: StoreRepo;
  artifacts: ArtifactStore;
  jobs: JobService;
  config: ReturnType<typeof resolveServerConfig>;
  url: string;
  /** P6.0.3: workspace + session hiện hành (null khi chưa mở). */
  workspace: WorkspaceService;
  session: ProjectSession | null;
  currentProjectId: string | null;
  workspaceBus: EventBus;
  workspaceInfo(): WorkspaceInfo;
  listProjects(opts?: { includeArchived?: boolean }): ProjectSummary[];
  openProject(id: string, ctx: AuthContext): Promise<OpenProjectResult>;
  closeProject(ctx: AuthContext): Promise<{ projectId: string; closeDiagnostics: Diagnostic[] }>;
  reloadProject(ctx: AuthContext): Promise<OpenProjectResult>;
  createProject(input: CreateProjectBody, ctx: AuthContext): ProjectSummary;
  duplicateProject(sourceId: string, newId: string, ctx: AuthContext): ProjectSummary;
  archiveProject(id: string, ctx: AuthContext): ProjectSummary;
  unarchiveProject(id: string, ctx: AuthContext): ProjectSummary;
  pinProject(id: string, ctx: AuthContext): ProjectSummary;
  unpinProject(id: string, ctx: AuthContext): ProjectSummary;
  renameProject(id: string, name: string, ctx: AuthContext): ProjectSummary;
  dashboardSummary(id: string): DashboardSummary;
  exportProject(id: string, includeResults: boolean, ctx: AuthContext): PackageJob;
  packageJob(jobId: string): PackageJob | undefined;
  cancelPackageJob(jobId: string, ctx: AuthContext): PackageJob;
  packageArtifact(jobId: string): { path: string; filename: string } | undefined;
  importProject(zipPath: string, id: string, ctx: AuthContext): Promise<ProjectSummary>;
  deleteProject(id: string, confirmId: string, ctx: AuthContext): DeletedProjectTombstone;
  start(): Promise<void>;
  stop(): Promise<void>;
}

export function isNoCacheStaticPath(path: string): boolean {
  const posixPath = path.split('\\').join('/');
  return posixPath.endsWith('/sw.js') || posixPath.endsWith('/manifest.webmanifest');
}

export function collectStartupWarnings(
  ...lists: readonly (readonly Diagnostic[])[]
): Diagnostic[] {
  const seen = new Set<string>();
  const out: Diagnostic[] = [];
  for (const list of lists) {
    for (const d of list) {
      if (d.severity !== 'warning') continue;
      const key = [d.code, d.message, d.file ?? '', String(d.line ?? ''), String(d.col ?? '')].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(d);
    }
  }
  return out;
}

export async function createServer(
  dir: string,
  opts?: CreateServerOptions,
): Promise<RunningServer> {
  const workspace = new WorkspaceService(dir);
  const config = resolveServerConfig(opts?.config);
  const tokenHashes = opts?.auth?.tokenHashes ?? workspace.tokenHashes();
  const auth = new AuthLite({
    tokenHashes,
    ...(config.adminToken !== undefined ? { adminToken: config.adminToken } : {}),
    bindHost: config.host,
  });
  auth.assertCanBind();
  let tls: { cert: Buffer; key: Buffer } | undefined;
  if (config.tlsCertPath !== undefined && config.tlsKeyPath !== undefined) {
    try {
      tls = {
        cert: await readFile(config.tlsCertPath),
        key: await readFile(config.tlsKeyPath),
      };
    } catch (err) {
      throw new Error(
        `VCS_TLS_CERT/VCS_TLS_KEY: không đọc được cert '${config.tlsCertPath}' / key '${config.tlsKeyPath}': ` +
          `${err instanceof Error ? err.message : String(err)} — kiểm tra đường dẫn file mkcert đã tạo.`,
      );
    }
  }
  const scheme = tls !== undefined ? 'https' : 'http';
  const fastify = Fastify({
    logger:
      opts?.silent === true
        ? false
        : {
            level: config.logLevel,
            ...(opts?.logStream !== undefined ? { stream: opts.logStream } : {}),
          },
    ...(tls !== undefined ? { https: tls } : {}),
    // Import session base64 20 MB file ≈ 27 MB body; route nội bộ tự
    // đặt giới hạn riêng, tầng delegate không được chặn sớm hơn.
    bodyLimit: 30 * 1024 * 1024,
  });
  const sessionRef = new SessionRef();
  const workspaceBus = new EventBus();
  // Job xuất gói cấp workspace (P6.0.5): artifact zip ở thư mục tạm của
  // tiến trình, job trong bộ nhớ (không DB workspace — tầng C). Server
  // dừng là artifact hết hạn; UI tải ngay sau khi job done.
  interface PackageJobState {
    job: PackageJob;
    artifactPath: string;
    controller: AbortController;
  }
  const packageJobs = new Map<string, PackageJobState>();
  const packageDir = mkdtempSync(join(tmpdir(), 'vcs-packages-'));
  // Audit auth (fail/forbidden): vào DB dự án đang mở; chưa mở dự án thì
  // chỉ log server — giới hạn lộ rõ ở env/health (plan mục 3.5).
  auth.setAuditSink((entry) => {
    const session = sessionRef.current;
    if (session !== null && !session.closing) {
      session.audit(entry);
    } else {
      fastify.log.warn(
        { action: entry.action, entity: entry.entity, role: entry.role },
        'audit khi chưa mở dự án — chỉ ghi log server (không có DB dự án)',
      );
    }
  });

  const sessionDeps: ProjectSessionDeps = {
    auth,
    config,
    ...(opts?.now !== undefined ? { now: opts.now } : {}),
    ...(opts?.noComms !== undefined ? { noComms: opts.noComms } : {}),
    ...(opts?.templatesDir !== undefined ? { templatesDir: opts.templatesDir } : {}),
    workspaceBus,
    // P6.5.1: libraries workspace (env VCS_LIBRARIES_DIR ghi đè —
    // Electron data-dir tách thư mục cài); dự án đơn = cạnh thư mục
    // dự án, không ghi vào trong dự án.
    librariesDir:
      config.librariesDir ??
      (workspace.kind === 'workspace'
        ? join(workspace.root, 'libraries')
        : join(dirname(workspace.root), 'libraries')),
    ...(workspace.kind === 'workspace' ? { workspaceDir: workspace.root } : {}),
    ...(opts?.intake !== undefined ? { intakeOptions: opts.intake } : {}),
    logger: fastify.log,
    ...(opts?.closeTimeoutMs !== undefined ? { closeTimeoutMs: opts.closeTimeoutMs } : {}),
  };

  let started = false;
  let stopped = false;
  let lifecycle: Promise<unknown> = Promise.resolve();
  const runExclusive = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = lifecycle.then(fn, fn);
    lifecycle = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };

  const workspaceInfo = (): WorkspaceInfo => ({
    kind: workspace.kind,
    name: workspace.name,
    projectCount: workspace.list({ includeArchived: true }).length,
    currentProject: sessionRef.current?.currentProject() ?? null,
  });
  workspaceBus.setSnapshotProvider('workspace', () => workspaceInfo());
  const publishWorkspace = (type: string, projectId: string): void => {
    workspaceBus.publish('workspace', type, {
      projectId,
      currentProject: sessionRef.current?.currentProject() ?? null,
    });
  };

  /** Audit vào DB một dự án không mở session (mở store ngắn hạn). */
  const auditToProject = (
    projectDir: string,
    ctx: AuthContext,
    action: string,
    entity: string,
    detail?: unknown,
    onlyIfStoreExists = false,
  ): void => {
    if (onlyIfStoreExists && !existsSync(join(projectDir, '.vcs', 'vcs.db'))) return;
    const store = openStore(projectDir);
    try {
      new StoreRepo(store.driver).appendAudit({
        actor: ctx.actor,
        role: ctx.role,
        action,
        entity,
        ...(detail !== undefined ? { detail } : {}),
      });
    } finally {
      store.close();
    }
  };

  /** Audit vòng đời vào DB dự án (session đang mở thì dùng session). */
  const auditLifecycle = (
    id: string,
    ctx: AuthContext,
    action: string,
    detail?: unknown,
  ): void => {
    const session = sessionRef.current;
    if (session?.id === id && !session.closing) {
      session.audit({
        actor: ctx.actor,
        role: ctx.role,
        action,
        entity: id,
        ...(detail !== undefined ? { detail } : {}),
      });
      return;
    }
    auditToProject(workspace.resolveProjectDir(id), ctx, action, id, detail);
  };

  const openProjectInner = async (
    id: string,
    ctx: AuthContext,
    auditAction = 'project.opened',
  ): Promise<OpenProjectResult> => {
    const projectDir = workspace.resolveProjectDir(id);
    if (workspace.kind === 'workspace' && workspace.isArchived(id)) {
      throw new WorkspaceError(
        'PJ-E007',
        409,
        `dự án '${id}' đã lưu trữ — bỏ lưu trữ trước khi mở`,
      );
    }
    if (sessionRef.current?.id === id && !sessionRef.current.closing) {
      return {
        project: sessionRef.current.currentProject(),
        diagnostics: sessionRef.current.startupDiagnostics,
      };
    }
    // Validate B trước khi đóng A: B lỗi → A chạy nguyên vẹn.
    const validated = await validateProject(projectDir, {
      noComms: opts?.noComms ?? false,
    });
    let closeDiagnostics: Diagnostic[] = [];
    if (sessionRef.current !== null) {
      const old = sessionRef.current;
      closeDiagnostics = await old.close({ ctx, reason: 'switch' });
      sessionRef.current = null;
      publishWorkspace('project.closed', old.id);
    }
    // Qua điểm không quay lại: B lỗi runtime khi mở → không dự án nào
    // mở + lỗi ồn ào, không tự mở lại A im lặng.
    const session = await ProjectSession.open(id, projectDir, sessionDeps, validated);
    sessionRef.current = session;
    if (started) {
      for (const d of await session.start()) {
        fastify.log.warn({ code: d.code }, d.message);
      }
    }
    workspace.touchOpened(id);
    session.audit({ actor: ctx.actor, role: ctx.role, action: auditAction, entity: id });
    publishWorkspace(auditAction === 'project.reloaded' ? 'project.reloaded' : 'project.opened', id);
    return {
      project: session.currentProject(),
      diagnostics: session.startupDiagnostics,
      ...(closeDiagnostics.length > 0 ? { closeDiagnostics } : {}),
    };
  };

  // Dự án mở lúc khởi động: --project đích danh / project ngầm /
  // lastOpened; workspace không có lastOpened → chưa mở dự án nào.
  const initialId =
    opts?.projectId ??
    (workspace.kind === 'project' ? workspace.implicitId : workspace.lastOpenedProjectId);
  if (initialId !== undefined) {
    const projectDir = workspace.resolveProjectDir(initialId);
    if (workspace.kind === 'workspace' && workspace.isArchived(initialId)) {
      throw new WorkspaceError(
        'PJ-E007',
        409,
        `dự án '${initialId}' đã lưu trữ — bỏ lưu trữ trước khi mở`,
      );
    }
    const validated = await validateProject(projectDir, { noComms: opts?.noComms ?? false });
    sessionRef.current = await ProjectSession.open(initialId, projectDir, sessionDeps, validated);
    workspace.touchOpened(initialId);
    sessionRef.current.audit({
      actor: 'system',
      role: 'engineer',
      action: 'project.opened',
      entity: initialId,
      detail: { via: opts?.projectId !== undefined ? '--project' : 'startup' },
    });
  }

  const startupWarnings = collectStartupWarnings(
    sessionRef.current?.startupDiagnostics ?? [],
    config.adminToken !== undefined
      ? [
          diag(
            'AUTH-W001',
            'warning',
            'VCS_ADMIN_TOKEN đã deprecated — ánh xạ sang vai engineer; chuyển sang token vai trò trong workspace.yaml',
          ),
        ]
      : [],
  );
  for (const d of startupWarnings) {
    fastify.log.warn(
      { code: d.code, file: d.file, line: d.line, col: d.col },
      `diagnostic warning lúc khởi động: ${d.code}: ${d.message}`,
    );
  }

  const verifyClient: VerifyClientCallbackAsync = (info, cb) => {
    const origin = info.origin;
    if (!isOriginAllowed(origin, config.allowedOrigins)) {
      fastify.log.warn({ origin }, 'ws: từ chối Origin không cho phép');
      cb(false, 403, 'Forbidden');
      return;
    }
    cb(true);
  };
  await fastify.register(websocket, {
    options: { maxPayload: WS_HARD_MAX_PAYLOAD_BYTES, verifyClient },
  });

  // Route cấp tiến trình: health/env/workspace/static/WS.
  // P6.1.1: health REST cũ đã xóa — health duy nhất /api/v1/env/health.
  registerEnvRoutes(fastify, {
    auth,
    version: VERSION,
    store: () => {
      const session = sessionRef.current;
      if (session === null) return { schemaVersion: 0, journalMode: 'none' };
      const v = session.store.driver.pragma('journal_mode');
      return {
        schemaVersion: session.store.schemaVersion,
        journalMode: typeof v === 'string' ? v : 'unknown',
      };
    },
    workspace: () => ({
      kind: workspace.kind,
      name: workspace.name,
      projectCount: workspace.list({ includeArchived: true }).length,
    }),
    currentProject: () => {
      const session = sessionRef.current;
      return session === null
        ? null
        : { id: session.id, name: session.model.config.name };
    },
  });
  // P6.8.1 health + P6.8.2 upload stream cấp tiến trình (không qua
  // delegation/inject); route JSON intake ở session dự án.
  registerIntakeRoutes(fastify, {
    auth,
    healthOptions: {
      ...(opts?.intake ?? {}),
      ...(config.rungSidecarDir !== undefined
        ? { packagedSidecarDir: config.rungSidecarDir }
        : {}),
    },
  });
  registerIntakeUploadRoute(fastify, {
    auth,
    allowedOrigins: config.allowedOrigins,
    ...(config.intakeMaxUploadBytes !== undefined
      ? { maxUploadBytes: config.intakeMaxUploadBytes }
      : {}),
    session: () => {
      const session = sessionRef.current;
      if (session === null || session.closing) return null;
      return { intake: session.intake, dir: session.dir, jobs: session.jobs };
    },
  });

  const api: RunningServer = {
    fastify,
    startupWarnings,
    get service() {
      return sessionRef.require().service;
    },
    get hub() {
      return sessionRef.require().hub;
    },
    get manager() {
      return sessionRef.require().manager;
    },
    auth,
    get files() {
      return sessionRef.require().files;
    },
    get eventBus() {
      return sessionRef.require().eventBus;
    },
    get store() {
      return sessionRef.require().store;
    },
    get repo() {
      return sessionRef.require().repo;
    },
    get artifacts() {
      return sessionRef.require().artifacts;
    },
    get jobs() {
      return sessionRef.require().jobs;
    },
    config,
    get url() {
      return url;
    },
    workspace,
    get session() {
      return sessionRef.current;
    },
    get currentProjectId() {
      return sessionRef.current?.id ?? null;
    },
    workspaceBus,
    workspaceInfo,
    listProjects: (listOpts) =>
      workspace.list({
        includeArchived: listOpts?.includeArchived ?? false,
        openId: sessionRef.current?.id ?? null,
      }),
    openProject: (id, ctx) => runExclusive(() => openProjectInner(id, ctx)),
    closeProject: (ctx) =>
      runExclusive(async () => {
        const session = sessionRef.current;
        if (session === null) {
          throw new WorkspaceError('PJ-E005', 409, 'chưa mở dự án nào để đóng');
        }
        const closeDiagnostics = await session.close({ ctx, reason: 'close' });
        sessionRef.current = null;
        workspace.clearLastOpened();
        publishWorkspace('project.closed', session.id);
        return { projectId: session.id, closeDiagnostics };
      }),
    reloadProject: (ctx) =>
      runExclusive(async () => {
        const session = sessionRef.current;
        if (session === null) {
          throw new WorkspaceError('PJ-E005', 409, 'chưa mở dự án nào để nạp lại');
        }
        const id = session.id;
        // Validate bản mới trên đĩa trước: lỗi → session cũ chạy tiếp.
        const validated = await validateProject(session.dir, {
          noComms: opts?.noComms ?? false,
        });
        const closeDiagnostics = await session.close({ ctx, reason: 'reload' });
        sessionRef.current = null;
        publishWorkspace('project.closed', id);
        const next = await ProjectSession.open(id, session.dir, sessionDeps, validated);
        sessionRef.current = next;
        if (started) {
          for (const d of await next.start()) fastify.log.warn({ code: d.code }, d.message);
        }
        workspace.touchOpened(id);
        next.audit({
          actor: ctx.actor,
          role: ctx.role,
          action: 'project.reloaded',
          entity: id,
          detail: { simReset: true },
        });
        publishWorkspace('project.reloaded', id);
        return {
          project: next.currentProject(),
          diagnostics: next.startupDiagnostics,
          ...(closeDiagnostics.length > 0 ? { closeDiagnostics } : {}),
        };
      }),
    createProject: (input, ctx) => {
      const summary = workspace.create(input);
      auditToProject(workspace.resolveProjectDir(input.id), ctx, 'project.created', input.id, {
        name: input.name,
      });
      publishWorkspace('project.created', input.id);
      return summary;
    },
    duplicateProject: (sourceId, newId, ctx) => {
      const summary = workspace.duplicate(sourceId, newId);
      auditToProject(
        workspace.resolveProjectDir(newId),
        ctx,
        'project.duplicatedFrom',
        newId,
        { sourceId },
      );
      const sourceSession = sessionRef.current;
      if (sourceSession?.id === sourceId && !sourceSession.closing) {
        sourceSession.audit({
          actor: ctx.actor,
          role: ctx.role,
          action: 'project.duplicatedTo',
          entity: sourceId,
          detail: { newId },
        });
      } else {
        // Nguồn chưa từng mở (chưa có .vcs) → chỉ ghi phía bản sao.
        auditToProject(
          workspace.resolveProjectDir(sourceId),
          ctx,
          'project.duplicatedTo',
          sourceId,
          { newId },
          true,
        );
      }
      publishWorkspace('project.duplicated', newId);
      return summary;
    },
    archiveProject: (id, ctx) => {
      const summary = workspace.archive(id, sessionRef.current?.id ?? null);
      auditToProject(workspace.resolveProjectDir(id), ctx, 'project.archived', id);
      publishWorkspace('project.archived', id);
      return summary;
    },
    unarchiveProject: (id, ctx) => {
      const summary = workspace.unarchive(id, sessionRef.current?.id ?? null);
      auditToProject(workspace.resolveProjectDir(id), ctx, 'project.unarchived', id);
      publishWorkspace('project.unarchived', id);
      return summary;
    },
    pinProject: (id, ctx) => {
      const summary = workspace.setPinned(id, true, sessionRef.current?.id ?? null);
      auditLifecycle(id, ctx, 'project.pinned');
      publishWorkspace('project.pinned', id);
      return summary;
    },
    unpinProject: (id, ctx) => {
      const summary = workspace.setPinned(id, false, sessionRef.current?.id ?? null);
      auditLifecycle(id, ctx, 'project.unpinned');
      publishWorkspace('project.unpinned', id);
      return summary;
    },
    renameProject: (id, name, ctx) => {
      const before = workspace.get(id, sessionRef.current?.id ?? null).name;
      const summary = workspace.rename(id, name, sessionRef.current?.id ?? null);
      auditLifecycle(id, ctx, 'project.renamed', { from: before, to: name });
      publishWorkspace('project.renamed', id);
      return summary;
    },
    dashboardSummary: (id) => {
      const openId = sessionRef.current?.id ?? null;
      const project = workspace.get(id, openId);
      const dir = workspace.resolveProjectDir(id);
      const session = sessionRef.current;
      if (session?.id === id && !session.closing) {
        return buildDashboardSummary({
          project,
          dir,
          open: true,
          problems: session.problems(),
          recentAudit: session.repo.listAudit({ limit: 5, offset: 0 }).items.map((r) => ({
            id: r.id,
            at: r.at,
            actor: r.actor,
            role: r.role,
            action: r.action,
            entity: r.entity,
            ...(r.detail !== undefined && typeof r.detail === 'object' && r.detail !== null
              ? { detail: r.detail as Record<string, unknown> }
              : {}),
          })),
          recentJobs: session.jobs.list({ limit: 5, offset: 0 }).items,
        });
      }
      return buildDashboardSummary({ project, dir, open: false });
    },
    exportProject: (id, includeResults, ctx) => {
      const dir = workspace.resolveProjectDir(id);
      const summary = workspace.get(id, sessionRef.current?.id ?? null);
      const jobId = `pkg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const artifactPath = join(packageDir, `${jobId}.zip`);
      const controller = new AbortController();
      const state: PackageJobState = {
        job: {
          id: jobId,
          kind: 'project.export',
          state: 'queued',
          progress: 0,
          projectId: id,
          includeResults,
          createdAt: new Date().toISOString(),
        },
        artifactPath,
        controller,
      };
      packageJobs.set(jobId, state);
      publishWorkspace('project.export.queued', id);
      void (async () => {
        state.job = { ...state.job, state: 'running' };
        try {
          const result = await exportProjectPackage({
            projectDir: dir,
            projectId: id,
            projectName: summary.name,
            includeResults,
            outPath: artifactPath,
            signal: controller.signal,
            onProgress: (pct) => {
              state.job = { ...state.job, progress: pct };
            },
          });
          state.job = {
            ...state.job,
            state: 'done',
            progress: 100,
            endedAt: new Date().toISOString(),
            size: result.size,
            fileCount: result.fileCount,
            excludedCount: result.excludedCount,
            filename: `${id}.zip`,
            sha256: result.sha256,
            manifestSha256: result.manifestSha256,
          };
          auditLifecycle(id, ctx, 'project.exported', {
            includeResults,
            filename: `${id}.zip`,
            sha256: result.sha256,
            manifestSha256: result.manifestSha256,
            fileCount: result.fileCount,
            size: result.size,
            excludedCount: result.excludedCount,
            ...(result.excludedCount > 0
              ? { warning: 'PJ-W002', excludedSample: result.excludedSample }
              : {}),
          });
          publishWorkspace('project.exported', id);
        } catch (err) {
          const cancelled = controller.signal.aborted;
          state.job = {
            ...state.job,
            state: cancelled ? 'cancelled' : 'error',
            endedAt: new Date().toISOString(),
            error:
              err instanceof WorkspaceError
                ? err.diagnostic
                : packageDiagnostic(
                    'PJ-E012',
                    `xuất gói dự án '${id}' thất bại: ${err instanceof Error ? err.message : String(err)}`,
                  ),
          };
          publishWorkspace('project.export.failed', id);
        }
      })();
      return state.job;
    },
    packageJob: (jobId) => packageJobs.get(jobId)?.job,
    cancelPackageJob: (jobId) => {
      const state = packageJobs.get(jobId);
      if (state === undefined) {
        throw new WorkspaceError('JOB-E001', 404, `job xuất gói '${jobId}' không tồn tại`);
      }
      if (state.job.state === 'queued' || state.job.state === 'running') {
        state.controller.abort();
      }
      return state.job;
    },
    packageArtifact: (jobId) => {
      const state = packageJobs.get(jobId);
      if (state === undefined || state.job.state !== 'done' || !existsSync(state.artifactPath)) {
        return undefined;
      }
      return { path: state.artifactPath, filename: `${state.job.projectId}.zip` };
    },
    importProject: async (zipPath, id, ctx) => {
      if (workspace.kind === 'project') {
        throw new WorkspaceError(
          'PJ-E008',
          409,
          'nhập dự án không dùng được khi serve trực tiếp một dự án — serve thư mục workspace',
        );
      }
      const result = await importProjectPackage({ zipPath, workspaceRoot: workspace.root, id });
      const summary = workspace.registerImported(id);
      auditToProject(workspace.resolveProjectDir(id), ctx, 'project.imported', id, {
        fromProjectId: result.manifest.projectId,
        includeResults: result.manifest.includeResults,
        fileCount: result.fileCount,
      });
      publishWorkspace('project.imported', id);
      return summary;
    },
    deleteProject: (id, confirmId, ctx) => {
      const tombstone = workspace.deleteProject(
        id,
        confirmId,
        ctx.actor,
        ctx.role,
        sessionRef.current?.id ?? null,
      );
      publishWorkspace('project.deleted', id);
      return tombstone;
    },
    async start() {
      if (started) return;
      started = true;
      await fastify.listen({ port: config.port, host: config.host });
      const address = fastify.server.address();
      const actualPort =
        typeof address === 'object' && address !== null ? address.port : config.port;
      url = `${scheme}://${config.host}:${String(actualPort)}/`;
      fastify.log.info(
        {
          host: config.host,
          port: actualPort,
          workspace: workspace.name,
          kind: workspace.kind,
          project: sessionRef.current?.model.config.name ?? null,
        },
        'vcs server đang chạy',
      );
      if (sessionRef.current !== null) {
        for (const d of await sessionRef.current.start()) {
          fastify.log.warn({ code: d.code }, d.message);
        }
      }
    },
    async stop() {
      if (stopped) return;
      stopped = true;
      await runExclusive(async () => {
        if (sessionRef.current !== null) {
          const session = sessionRef.current;
          await session.close({
            ctx: { actor: 'system', role: 'engineer', via: 'localhost' },
            reason: 'server-stop',
          });
          sessionRef.current = null;
        }
      });
      await fastify.close();
      rmSync(packageDir, { recursive: true, force: true });
    },
  };

  registerWorkspaceRoutes(fastify, { server: api, auth, allowedOrigins: config.allowedOrigins });

  const webDistDir =
    opts?.webDistDir ?? resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'dist');
  const hasWebBuild = existsSync(join(webDistDir, 'index.html'));
  if (hasWebBuild) {
    await fastify.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
      setHeaders: (reply, path) => {
        if (isNoCacheStaticPath(path)) {
          reply.header('Cache-Control', 'no-cache');
        }
      },
    });
  } else {
    fastify.get('/', (_req, reply) => {
      void reply.status(404).send({ error: 'web build chưa có (P0.6)' });
    });
  }

  // SPA fallback (P6.0.4): khung M6 có URL routing thật (Phụ lục A) nên
  // deep-link/refresh phải trả index.html. Chỉ GET/HEAD không thuộc
  // /api|/ws và đoạn cuối không có đuôi file (asset thiếu vẫn 404 tường
  // minh, không trả HTML che lỗi — OQ-486). Thay quyết định OQ-057 cũ
  // (chưa routing thì 404 đường lạ).
  fastify.setNotFoundHandler((req, reply) => {
    const path = req.url.split('?')[0] ?? '';
    const lastSegment = path.split('/').pop() ?? '';
    const isSpaRoute =
      (req.method === 'GET' || req.method === 'HEAD') &&
      hasWebBuild &&
      !path.startsWith('/api/') &&
      path !== '/api' &&
      path !== '/ws' &&
      !lastSegment.includes('.');
    if (isSpaRoute) {
      void reply
        .header('Cache-Control', 'no-cache')
        .type('text/html; charset=utf-8')
        .sendFile('index.html');
      return;
    }
    void reply.status(404).send({
      error: diag('WA-E001', 'error', `route '${req.method} ${path}' không tồn tại`),
    });
  });

  // WS cấp tiến trình delegate vào hub session hiện hành.
  fastify.get('/ws', { websocket: true }, (socket, req) => {
    const session = sessionRef.current;
    if (session === null || session.closing) {
      const code = session === null ? 'PJ-E005' : 'PJ-E011';
      socket.send(
        JSON.stringify({
          type: 'error',
          error: diag(
            code,
            'error',
            session === null
              ? 'chưa mở dự án nào trong workspace — mở dự án rồi kết nối lại'
              : 'dự án đang đóng/chuyển — kết nối lại sau',
          ),
        }),
      );
      socket.close(1011, code);
      return;
    }
    session.hub.handleConnection(socket, req.socket.remoteAddress);
  });

  // Guard route miền mutating bắt engineer (Q3 P6.0.2, giữ nguyên khi
  // P6.1.1 chuyển REST cũ vào /api/v1/*); route v1 tự ép quyền theo hành
  // động (workspace/files/jobs/audit/env/data/run/verify — run/* tự ép
  // injectFault/controlSim/editDefinitions theo §3.4, P6.2.4; verify/*
  // preview viewData cho witness/instructor, sửa editDefinitions,
  // P6.3.2; baselines/fat/reports/packages tự ép vai theo Q3 P6.3.6/P6.3.7/P6.3.9 — witness
  // tạo punch/bình luận, preview baseline) không qua guard này.
  // alarms/history/training cũng tự ép quyền từng handler (P6.4.7:
  // trainee ack trong phiên + ghi sự kiện thô phải tới được route,
  // instructor/trainee không có editDefinitions). Chưa
  // mở dự án thì để delegation trả 409 PJ-E005 thay vì 403.
  fastify.addHook('onRequest', async (req, reply) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return;
    const path = req.url.split('?')[0] ?? '';
    if (!path.startsWith('/api/v1/')) return;
    if (/^\/api\/v1\/(workspace|files|jobs|audit|env|data|run|verify|baselines|fat|reports|packages|intake|alarms|history|training)(\/|$)/.test(path)) return;
    if (sessionRef.current === null || sessionRef.current.closing) return;
    try {
      const ctx = authenticateRequest(auth, req);
      auth.requireRole(ctx, 'editDefinitions');
    } catch (err) {
      if (err instanceof AuthError) {
        sendAuthError(reply, err);
        return;
      }
      throw err;
    }
  });

  // Delegation route dự án qua SessionRef (resolve tại thời điểm
  // request; session đổi không còn handler giữ tham chiếu dự án cũ).
  fastify.all('/api/v1/*', async (req, reply) => {
    // Route workspace lạ (vd DELETE dự án — Q2=A không hard-delete)
    // không delegate xuống session: 404 tường minh.
    const reqPath = req.url.split('?')[0] ?? '';
    if (reqPath.startsWith('/api/v1/workspace')) {
      return reply.status(404).send({
        error: diag(
          'WA-E001',
          'error',
          `route '${req.method} ${reqPath}' không tồn tại — workspace API: list/create/open/close/reload/duplicate/archive/unarchive/pin/unpin/rename/dashboard/export/import/delete`,
        ),
      });
    }
    let session: ProjectSession;
    try {
      session = sessionRef.require();
    } catch (err) {
      if (err instanceof WorkspaceError) {
        return reply.status(err.status).send({ error: err.diagnostic });
      }
      throw err;
    }
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      if (name === 'host' || name === 'content-length' || name === 'connection') continue;
      headers[name] = Array.isArray(value) ? value.join(', ') : value;
    }
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD' && req.body !== undefined;
    const res = await session.routes.inject({
      method: req.method as 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH',
      url: req.url,
      headers,
      ...(hasBody ? { payload: req.body as Record<string, unknown> } : {}),
      // Giữ địa chỉ nguồn thật: auth localhost/ngoài loopback không bị
      // inject mặc định 127.0.0.1 làm sai lệch.
      remoteAddress: req.ip,
    });
    void reply.status(res.statusCode);
    for (const [name, value] of Object.entries(res.headers)) {
      if (value === undefined) continue;
      if (name === 'content-length' || name === 'connection' || name === 'transfer-encoding') {
        continue;
      }
      void reply.header(name, value);
    }
    return reply.send(res.rawPayload);
  });

  let url = `${scheme}://${config.host}:${String(config.port)}/`;
  return api;
}
