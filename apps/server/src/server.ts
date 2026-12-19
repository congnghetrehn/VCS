// Server Fastify — @vcs/server (M0 §8.2).
// createServer(dir): loadProject → createSimulation({extensions,
// errorPolicy: 'isolate'}) → Fastify + REST + WS + SimulationService.
// Project có error → ném ProjectInvalidError (serve exit 2, OQ-045).
// Bind mặc định 127.0.0.1; --host 0.0.0.0 in cảnh báo ở lệnh serve.

import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import websocket from '@fastify/websocket';
import fastifyStatic from '@fastify/static';
import type { VerifyClientCallbackAsync } from 'ws';
import { ProjectInvalidError, createSimulation } from '@vcs/kernel';
import {
  GatewayManager,
  RingLog,
  parseCommsFile,
  pkiPaths,
  modbusAdapterExtension,
  plcsimAdapterExtension,
  s7AdapterExtension,
  type CommsFile,
} from '@vcs/comms';
import { loadProject, nodeFS } from '@vcs/project';
import { diag, hasErrors, type Diagnostic, type Role } from '@vcs/schemas';
import { hmiTagTypeOf, type HmiTagInfo } from '@vcs/hmi';
import { isOriginAllowed, resolveServerConfig, type ServerConfigInput } from './config.js';
import { SERVER_EXTENSIONS } from './extensions.js';
import { loadPlcProgram, plcExtension } from './plc.js';
import { registerRestRoutes, type ProjectInfo } from './routes.js';
import { registerCommsRoutes } from './comms-routes.js';
import { registerTiaRoutes } from './tia-routes.js';
import { HmiStore } from './hmi-store.js';
import { registerHmiRoutes } from './hmi-routes.js';
import { ImportSessionStore } from './import-session.js';
import { registerImportRoutes } from './import-routes.js';
import { registerPlantRoutes } from './plant-routes.js';
import { registerCeRoutes } from './ce-routes.js';
import { registerTestRoutes } from './test-routes.js';
import { FileService } from './files.js';
import { registerFilesRoutes } from './routes/v1/files.js';
import type { EventBus } from './event-bus.js';
import { SimulationService } from './sim-service.js';
import { AuthError, AuthLite, authenticateRequest, loadWorkspaceTokenHashes, sendAuthError } from './auth.js';
import { WsHub } from './ws.js';
import { ArtifactStore, StoreRepo, openStore, type RunStore } from '@vcs/store';
import { JobService } from './jobs.js';
import { registerJobsRoutes } from './routes/v1/jobs.js';
import { registerAuditRoutes } from './routes/v1/audit.js';
import { registerEnvRoutes } from './routes/v1/env.js';
import { VERSION } from './version.js';
import type { AuditSink } from './auth.js';

/**
 * Giới hạn cứng của ws cho một message (chỉ chống phình bộ nhớ; không phải
 * giới hạn giao thức). Giới hạn giao thức 64 KB (OQ-037, config.maxPayloadBytes)
 * do WsHub kiểm tra trong #onMessage và đóng bằng close(1009) tường minh —
 * xem OQ-056: nếu để ws tự đóng khi quá maxPayload, frame 1009 đua với
 * socket.end() và client Windows thấy 1006.
 */
const WS_HARD_MAX_PAYLOAD_BYTES = 1024 * 1024;

export interface CreateServerOptions {
  config?: ServerConfigInput;
  /** Đồng hồ wall cho Pacer (mặc định Date.now); test tiêm đồng hồ giả. */
  now?: () => number;
  /** Thư mục web build (mặc định apps/web/dist); test có thể trỏ thư mục tạm. */
  webDistDir?: string;
  /** Thư mục templates/ chứa file mẫu IO list (§35); mặc định tự tìm bằng
   *  walk-up từ vị trí file server; test có thể trỏ thư mục tạm. */
  templatesDir?: string;
  /** Tắt logger (test); mặc định bật pino theo VCS_LOG_LEVEL. */
  silent?: boolean;
  /** Stream nhận log pino (test kiểm nội dung log — OQ-046); mặc định stdout. */
  logStream?: NodeJS.WritableStream;
  /** P4.6: không khởi động comms (manager rỗng — không gateway nào được
   *  tạo; adapter ngoài vẫn chạy vì là controller của mô phỏng). */
  noComms?: boolean;
  /** P6.0.2 AuthLite: băm token vai trò tiêm vào (test/P6.0.3 workspace);
   * vắng mặt → đọc workspace.yaml cạnh project/workspace nếu có. */
  auth?: { tokenHashes?: { [K in Role]?: string | undefined } };
}

export interface RunningServer {
  fastify: FastifyInstance;
  /** Diagnostic warning lúc khởi động (project/PLC/simulation) — đã log
   *  warn trong createServer; CLI serve in lại cho người dùng (OQ-045). */
  startupWarnings: Diagnostic[];
  service: SimulationService;
  hub: WsHub;
  /** P4.6: GatewayManager (rỗng khi --no-comms hoặc thiếu comms.yaml). */
  manager: GatewayManager;
  /** P6.0.2: AuthLite roles-lite của server này. */
  auth: AuthLite;
  /** P6.0.2: FileService whitelist + watcher. */
  files: FileService;
  /** P6.0.2: EventBus topic cho WS v2 (files/jobs publish vào đây). */
  eventBus: EventBus;
  /** P6.0.2: RunStore SQLite (.vcs/vcs.db) + repo + artifact + jobs. */
  store: RunStore;
  repo: StoreRepo;
  artifacts: ArtifactStore;
  jobs: JobService;
  config: ReturnType<typeof resolveServerConfig>;
  url: string;
  start(): Promise<void>;
  stop(): Promise<void>;
}

/**
 * File tĩnh nào không được HTTP cache giữ (P0.9, OQ-223): sw.js + manifest.
 * `path` là đường dẫn file tuyệt đối trên đĩa do @fastify/static truyền vào
 * setHeaders (metadata.path của @fastify/send — xem send.js normalizePath:
 * `path = normalize(join(root, path))`, dùng dấu phân cách của OS).
 * Trên Windows đường dẫn dùng `\` nên so sánh literal `/sw.js` trượt —
 * lỗi Windows-only (OQ-418 điểm 11); chuẩn hóa về `/` trước khi so sánh
 * (cùng idiom P4.8 ở tests/hmi-json.test.ts:26).
 */
export function isNoCacheStaticPath(path: string): boolean {
  const posixPath = path.split('\\').join('/');
  return posixPath.endsWith('/sw.js') || posixPath.endsWith('/manifest.webmanifest');
}

/** Gom diagnostic warning khởi động, khử trùng lặp (OQ-045, T-OQ-005). */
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

/**
 * Khởi tạo server; ném lỗi giữa chừng (vd comms.yaml sai nội dung —
 * validate sau khi store/watcher/jobs đã mở) phải đóng mọi tài nguyên
 * đã mở trước khi ném lại, nếu không Windows khóa file .vcs/vcs.db
 * (EBUSY khi xóa project — CI windows-latest P6.0.2; Linux unlink file
 * đang mở được nên không lộ). Inner đăng ký closer ngay khi mở từng
 * tài nguyên; ở đây đóng ngược thứ tự mở, lỗi đóng phụ không che lỗi
 * gốc. Các close đều idempotent (store/files/jobs/hub/service/manager).
 */
export async function createServer(
  dir: string,
  opts?: CreateServerOptions,
): Promise<RunningServer> {
  const cleanups: Array<() => void | Promise<void>> = [];
  try {
    return await createServerInner(dir, opts, (close) => {
      cleanups.push(close);
    });
  } catch (err) {
    for (const close of cleanups.reverse()) {
      try {
        await close();
      } catch {
        // Đóng lỗi phụ không được che lỗi khởi tạo gốc.
      }
    }
    throw err;
  }
}

async function createServerInner(
  dir: string,
  opts: CreateServerOptions | undefined,
  registerCleanup: (close: () => void | Promise<void>) => void,
): Promise<RunningServer> {
  const model = await loadProject(nodeFS(dir));
  if (hasErrors(model.diagnostics)) {
    throw new ProjectInvalidError(model.diagnostics);
  }
  // P1.7 (OQ-217, tier B): plc/ có file → biên dịch; lỗi biên dịch → dừng
  // khởi động như lỗi project (exit 2, in diagnostics) thay vì chạy im
  // lặng không PLC. Không có plc/ → chạy như cũ.
  const plc = await loadPlcProgram(dir, model.catalog.all());
  if (plc !== null && hasErrors(plc.diagnostics)) {
    throw new ProjectInvalidError([...plc.diagnostics]);
  }
  const bundle = await createSimulation(model, {
    // P4.3 (M4 §6.6, §9): adapter external:modbus luôn đăng ký (factory chỉ
    // chạy khi project khai controller external modbus; projectDir để đọc
    // file mapping khi config dùng `mapping:`).
    extensions: [
      ...SERVER_EXTENSIONS,
      modbusAdapterExtension({ projectDir: dir }),
      // P5.2 (M5 §6): adapter external:plcsim-advanced luôn đăng ký (factory
      // chỉ chạy khi project khai controller external plcsim-advanced).
      plcsimAdapterExtension(),
      // P5.5 (M5 §7.3): adapter external:s7 luôn đăng ký (factory chỉ chạy
      // khi project khai controller external s7; projectDir để đọc file
      // mapping khi config dùng `mapping:`).
      s7AdapterExtension({ projectDir: dir }),
      ...(plc !== null ? [plcExtension(plc.program)] : []),
    ],
    errorPolicy: 'isolate',
  });
  const config = resolveServerConfig(opts?.config);
  // P6.0.2 (Q3): AuthLite — token vai trò từ workspace.yaml cạnh
  // project/workspace (hoặc tiêm vào); bind ngoài loopback không token
  // vai nào → AUTH-E003 từ chối khởi động.
  const tokenHashes =
    opts?.auth?.tokenHashes ?? (await loadWorkspaceTokenHashes(dir));
  const auth = new AuthLite({
    tokenHashes,
    ...(config.adminToken !== undefined ? { adminToken: config.adminToken } : {}),
    bindHost: config.host,
  });
  auth.assertCanBind();
  // D-007 (ADR-0009): có VCS_TLS_CERT + VCS_TLS_KEY → HTTPS (mkcert cho LAN,
  // PWA/tablet cần secure context); không cấu hình → HTTP như cũ. Đọc file
  // lỗi → dừng khởi động nêu rõ đường dẫn, không âm thầm rơi về HTTP.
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
  // P6.0.2 (M6 §3.1): RunStore SQLite trong .vcs/ của project; checksum
  // lệch/DB mới hơn code → STO-E001 dừng khởi động ồn ào. Audit append-
  // only qua repo là sink chung cho auth/files/ws/jobs.
  const store = openStore(dir);
  registerCleanup(() => {
    store.close();
  });
  const repo = new StoreRepo(store.driver);
  const artifacts = new ArtifactStore(store, repo);
  const auditSink: AuditSink = (entry) => {
    repo.appendAudit({
      actor: entry.actor,
      role: entry.role,
      action: entry.action,
      entity: entry.entity,
      ...(entry.detail !== undefined ? { detail: entry.detail } : {}),
    });
  };
  auth.setAuditSink(auditSink);
  const fastify = Fastify({
    logger:
      opts?.silent === true
        ? false
        : {
            level: config.logLevel,
            ...(opts?.logStream !== undefined ? { stream: opts.logStream } : {}),
          },
    ...(tls !== undefined ? { https: tls } : {}),
  });
  registerCleanup(() => fastify.close());
  // OQ-045 (T-OQ-005): warning không chặn khởi động nhưng không im lặng —
  // log từng diagnostic (code + message, không giá trị tag).
  const startupWarnings = collectStartupWarnings(
    store.warnings,
    model.diagnostics,
    plc?.diagnostics ?? [],
    bundle.diagnostics,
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
    // OQ-036: Origin lạ → từ chối handshake HTTP 403 + log.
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
  const service = new SimulationService(bundle, {
    ...(opts?.now !== undefined ? { now: opts.now } : {}),
    onState: () => {
      hub.broadcastStateNow();
    },
    onDiagnostic: (d) => {
      hub.broadcastDiagnostics(d);
    },
    onReset: () => {
      hub.broadcastSnapshotNow();
    },
  });
  const hub = new WsHub(fastify, service, {
    auth,
    audit: auditSink,
    tickMs: Math.max(1, Math.round(1000 / config.uiRateHz)),
    maxConnections: config.maxConnections,
    maxMessageBytes: config.maxPayloadBytes,
  });
  registerCleanup(() => {
    service.stop();
  });
  registerCleanup(() => {
    hub.stop();
  });
  hub.registerRoutes();
  // P6.0.2 (M6 §3.2): FileService + REST /api/v1/files; watcher phát
  // files.changed {path,etag} lên topic files, snapshot provider thật.
  const files = new FileService(dir);
  files.startWatching((change) => {
    hub.eventBus.publish('files', 'files.changed', change);
  });
  registerCleanup(() => files.close());
  hub.setSnapshotProvider('files', () => files.snapshot());
  registerFilesRoutes(fastify, { files, auth, audit: auditSink });
  // P6.0.2: JobService lanes + REST jobs/audit/env; snapshot topic jobs;
  // lệnh WS v2 jobs.cancel nối vào đây. Job cũ chưa xong đã bị đánh dấu
  // error JOB-E002 trong constructor (restart không chạy lại im lặng).
  const jobs = new JobService({
    repo,
    artifacts,
    eventBus: hub.eventBus,
    audit: auditSink,
  });
  registerCleanup(() => jobs.close());
  hub.setSnapshotProvider('jobs', () => jobs.snapshot());
  hub.setJobCanceller((id, ctx) => jobs.cancel(id, ctx));
  registerJobsRoutes(fastify, { jobs, auth });
  registerAuditRoutes(fastify, { repo, auth });
  registerEnvRoutes(fastify, {
    auth,
    version: VERSION,
    store: {
      schemaVersion: store.schemaVersion,
      journalMode: (() => { const v = store.driver.pragma('journal_mode'); return typeof v === 'string' ? v : 'unknown'; })(),
    },
  });
  // P4.6 (M4 §5.3/§10): GatewayManager — đọc comms.yaml; thiếu file →
  // manager rỗng (không gateway); sai nội dung → dừng khởi động (exit 2).
  // --no-comms → manager rỗng (adapter ngoài vẫn chạy, là controller sim).
  const commsRel = model.config.files.comms;
  let commsFile: CommsFile | undefined;
  if (opts?.noComms !== true) {
    const commsAbs = join(dir, ...commsRel.split('/'));
    let text: string | undefined;
    try {
      text = await readFile(commsAbs, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw new ProjectInvalidError([
          diag(
            'COM-E001',
            'error',
            `không đọc được file comms '${commsRel}': ${err instanceof Error ? err.message : String(err)}`,
            undefined,
            'Kiểm tra quyền đọc file comms.yaml.',
          ),
        ]);
      }
    }
    if (text !== undefined) {
      const parsed = parseCommsFile(text, commsRel);
      if (!parsed.ok) throw new ProjectInvalidError(parsed.diagnostics);
      commsFile = parsed.file;
    }
  }
  const manager = await GatewayManager.create(commsFile ?? { modbusServers: [], opcuaServers: [], s7Servers: [] }, {
    broker: service.broker,
    bundle,
    log: new RingLog(),
    pki: pkiPaths(join(dir, '.vcs', 'pki')),
    projectDir: dir,
    commsPath: commsRel,
    tagDefs: model.catalog.all(),
    projectHasErrorDiagnostics: hasErrors(model.diagnostics),
    emitDiagnostic: (d) => {
      hub.broadcastDiagnostics(d);
    },
    // SimState → node Objects/VCS/Simulation (§7.1): state chữ thường,
    // timeScale 'max' → achievedScale (0 → 1).
    simState: () => {
      const s = service.simState();
      return {
        state: s.state === 'RUNNING' ? 'running' : s.state === 'PAUSED' ? 'paused' : 'stopped',
        simTimeMs: s.simTimeMs,
        stepCount: s.stepCount,
        timeScale: s.timeScale === 'max' ? (s.achievedScale > 0 ? s.achievedScale : 1) : s.timeScale,
      };
    },
    onStatusChange: () => {
      hub.broadcastCommsStatusNow();
    },
    onLogEntries: (entries) => {
      hub.broadcastCommsLog(entries);
    },
  });
  registerCleanup(() => manager.stopAll());
  hub.attachComms(manager);
  const webDistDir =
    opts?.webDistDir ?? resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'dist');
  const hasWebBuild = existsSync(join(webDistDir, 'index.html'));
  if (hasWebBuild) {
    await fastify.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
      // P0.9 (OQ-223): SW + manifest không được HTTP cache giữ — nếu không
      // bản SW mới đăng ký chậm/mất, cập nhật PWA không tới được user.
      // @fastify/static setHeaders nhận FastifyReply (không phải raw res).
      setHeaders: (reply, path) => {
        if (isNoCacheStaticPath(path)) {
          reply.header('Cache-Control', 'no-cache');
        }
      },
    });
  }
  const projectInfo: ProjectInfo = {
    name: model.config.name,
    language: model.config.language,
    stepMs: model.config.simulation.stepMs,
    controllers: model.config.controllers.map((c) => {
      if (c.mode === 'builtin') {
        const base: ProjectInfo['controllers'][number] = {
          id: c.id,
          mode: c.mode,
          vendor: c.vendor,
        };
        if (c.model !== undefined) base.model = c.model;
        return base;
      }
      return { id: c.id, mode: c.mode };
    }),
    tagCount: model.catalog.all().length,
    diagnostics: model.diagnostics,
    // P2.8 (AMENDMENTS B9, OQ-398): equipment static từ plant/equipment.yaml
    // trên đĩa (model.plant); project không plant → [].
    equipment: (model.plant ?? []).map((inst) => ({
      id: inst.id,
      model: inst.model,
      roles: Object.entries(inst.signals ?? {}).map(([role, tag]) => ({ role, tag })),
    })),
  };
  // P6.0.2 (Q3): đường cũ mutating (POST/PUT/DELETE/PATCH /api/* ngoài
  // /api/v1) bắt vai engineer — localhost không token vẫn là engineer
  // nên web cũ không đổi; ngoài loopback phải có token engineer (hoặc
  // VCS_ADMIN_TOKEN deprecated). GET cũ giữ nguyên bề mặt.
  fastify.addHook('onRequest', async (req, reply) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return;
    const path = req.url.split('?')[0] ?? '';
    if (!path.startsWith('/api/') || path.startsWith('/api/v1/')) return;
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
  registerRestRoutes(fastify, projectInfo, {
    hasWebBuild,
    plc: { dir, tags: model.catalog.all() },
    service,
  });
  // P2.8 (OQ-382): session import trong bộ nhớ — 1 store cho đời server.
  // projectDir cho validate/diff/commit đọc baseline + ghi file (commit 4).
  registerImportRoutes(fastify, new ImportSessionStore(), dir, opts?.templatesDir);
  // P2.8 (commit 5): suggest/apply/tags/models/equipment (Designer).
  registerPlantRoutes(fastify, dir);
  // P3.8 (M3 §11.2): chạy test + lấy kết quả + biểu đồ qua API.
  registerTestRoutes(fastify, dir, { hub, jobService: jobs });
  // P3.8 (M3 §11.2): C&E import/bindings/generate/try/validate qua API.
  registerCeRoutes(fastify, dir);
  // P4.6 (M4 §10.1): REST comms.* qua GatewayManager.
  registerCommsRoutes(fastify, {
    manager,
    ...(config.adminToken !== undefined ? { adminToken: config.adminToken } : {}),
    allowedOrigins: config.allowedOrigins,
  });
  // P5.9a (M5 §11.2): REST TIA Import (dry-run report + commit như CLI).
  registerTiaRoutes(fastify, {
    projectDir: dir,
    ...(config.adminToken !== undefined ? { adminToken: config.adminToken } : {}),
    allowedOrigins: config.allowedOrigins,
  });
  // P4.8 (M4 §11.9): REST HMI.* — màn hình ở <project>/<files.hmi>/screens.
  const hmiEquipment: Record<string, Record<string, string>> = {};
  for (const inst of model.plant ?? []) {
    hmiEquipment[inst.id] = { ...(inst.signals ?? {}) };
  }
  const hmiTags: Record<string, HmiTagInfo> = {};
  for (const t of service.broker.list()) {
    hmiTags[t.name] = {
      type: hmiTagTypeOf(t.type),
      area: t.area,
      ...(t.scaling !== undefined ? { scaling: t.scaling } : {}),
      writable: t.writable,
    };
  }
  registerHmiRoutes(fastify, {
    store: new HmiStore(dir, model.config.files.hmi),
    tags: hmiTags,
    equipment: hmiEquipment,
    ...(config.adminToken !== undefined ? { adminToken: config.adminToken } : {}),
    allowedOrigins: config.allowedOrigins,
    ...(config.hmiReadonly === true ? { hmiReadonly: true } : {}),
  });
  let url = `${scheme}://${config.host}:${String(config.port)}/`;
  let started = false;
  let stopped = false;
  return {
    fastify,
    startupWarnings,
    service,
    hub,
    manager,
    auth,
    files,
    eventBus: hub.eventBus,
    store,
    repo,
    artifacts,
    jobs,
    config,
    get url() {
      return url;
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
        { host: config.host, port: actualPort, project: model.config.name },
        'vcs server đang chạy',
      );
      hub.start();
      // P4.6: khởi động gateway đã enabled; lỗi từng gateway đã cô lập
      // trong startAll (gateway lỗi → error, các gateway khác vẫn chạy).
      const startedGateways = await manager.startAll();
      for (const r of startedGateways.filter((x) => !x.ok)) {
        fastify.log.warn(
          { gateway: r.id, code: r.code },
          `comms: gateway '${r.id}' khởi động lỗi: ${r.message ?? ''}`,
        );
      }
    },
    async stop() {
      if (stopped) return;
      stopped = true;
      await manager.stopAll();
      service.stop();
      hub.stop();
      await files.close();
      await jobs.close();
      store.close();
      await fastify.close();
    },
  };
}
