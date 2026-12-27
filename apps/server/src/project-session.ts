// ProjectSession — @vcs/server (M6 §3.2, P6.0.3 PJ-04).
// Sở hữu mọi thứ per-project: model/PLC/bundle/SimulationService/WsHub+
// EventBus/FileService/JobService/store/repo/artifacts/GatewayManager/
// import sessions/HMI store + route của dự án. close() dọn sạch theo
// thứ tự cố định, idempotent, lỗi từng bước gom thành Diagnostic không
// nuốt — gồm gọi/await stop() controller external (chỗ rò trước
// P6.0.3: server.stop không gọi, socket/vòng nền adapter chỉ chết theo
// tiến trình). Process-level (Fastify nghe cổng, AuthLite,
// WorkspaceService) nằm ở server.ts và delegate qua SessionRef.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  ProjectInvalidError,
  createSimulation,
  type SimSnapshot,
  type SimulationBundle,
} from '@vcs/kernel';
import {
  GatewayManager,
  RingLog,
  modbusAdapterExtension,
  parseCommsFile,
  pkiPaths,
  plcsimAdapterExtension,
  s7AdapterExtension,
  type CommsFile,
} from '@vcs/comms';
import { loadProject, nodeFS, type ProjectModel } from '@vcs/project';
import { defaultRegistry } from '@vcs/plant';
import {
  PJ_CATALOG,
  TRN_CATALOG,
  diag,
  hasErrors,
  type CurrentProject,
  type Diagnostic,
} from '@vcs/schemas';
import { hmiTagTypeOf, type HmiTagInfo, type TrendsFile } from '@vcs/hmi';
import { ArtifactStore, StoreRepo, openStore, type RunStore } from '@vcs/store';
import type { ServerConfig } from './config.js';
import { SERVER_EXTENSIONS } from './extensions.js';
import { loadPlcProgram, plcExtension, type PlcLoadResult } from './plc.js';
import { registerRestRoutes, type ProjectInfo } from './routes.js';
import { registerCommsRoutes } from './comms-routes.js';
import { registerTiaRoutes } from './tia-routes.js';
import { HmiStore } from './hmi-store.js';
import { FaceplateService } from './faceplate-service.js';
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
import type { AuditSink, AuthContext, AuthLite } from './auth.js';
import { WsHub, type WsLogger } from './ws.js';
import { JobService } from './jobs.js';
import { registerJobsRoutes } from './routes/v1/jobs.js';
import { registerAuditRoutes } from './routes/v1/audit.js';
import { registerBaselinesRoutes } from './routes/v1/baselines.js';
import { FatService } from './fat-service.js';
import { ReportService } from './report-service.js';
import { registerFatRoutes } from './routes/v1/fat.js';
import { registerReportRoutes } from './routes/v1/reports.js';
import { DataService, aggregateProblems } from './data-service.js';
import { SourceService } from './source-service.js';
import { ConsistencyService } from './consistency-service.js';
import { TopologyService } from './topology-service.js';
import { EquipmentParamsService } from './equipment-params-service.js';
import { registerTopologyRoutes } from './routes/v1/topology.js';
import { DesignReviewService } from './design-review-service.js';
import { registerDesignReviewRoutes } from './routes/v1/design-review.js';
import { RecordingService } from './recording-service.js';
import { registerRecordingsRoutes } from './routes/v1/recordings.js';
import { RunLayoutsService } from './run-layouts-service.js';
import { registerRunLayoutsRoutes } from './routes/v1/run-layouts.js';
import { registerRunFaultsRoutes } from './routes/v1/run-faults.js';
import { DiagnosticsRing, RunEventsService } from './run-events-service.js';
import { SnapshotService } from './snapshot-service.js';
import { registerRunEventsRoutes } from './routes/v1/run-events.js';
import { registerRunControllersRoutes } from './routes/v1/run-controllers.js';
import { dedupeCeOrphanProblems } from '@vcs/analysis';
import { registerDataRoutes } from './routes/v1/data.js';
import { IntakeService } from './intake-service.js';
import { registerIntakeProjectRoutes } from './routes/v1/intake.js';
import type { InspectArchiveOptions } from '@vcs/importers';
import { ScenarioProjectLibrary } from '@vcs/testing';
import { registerVerifyLibraryRoutes } from './routes/v1/verify-library.js';
import { SequenceService } from './sequence-service.js';
import { registerVerifySequencesRoutes } from './routes/v1/verify-sequences.js';
import { EquivalenceService } from './equivalence-service.js';
import { registerVerifyEquivalenceRoutes } from './routes/v1/verify-equivalence.js';
import { MutationService } from './mutation-service.js';
import { registerVerifyMutationRoutes } from './routes/v1/verify-mutation.js';
import { VerifyService } from './verify-service.js';
import { RunStoreService } from './run-store-service.js';
import { registerVerifyGenerateRoutes } from './routes/v1/verify-generate.js';
import { BuilderService } from './builder-service.js';
import { registerVerifyBuilderRoutes } from './routes/v1/verify-builder.js';
import { registerVerifyRunsRoutes } from './routes/v1/verify-runs.js';
import { WorkspaceError } from './workspace.js';
import { AlarmService, loadAlarmsFile } from './alarm-service.js';
import { registerAlarmRoutes } from './routes/v1/alarms.js';
import { HistoryService, loadTrendsFile } from './history-service.js';
import { registerHistoryRoutes } from './routes/v1/history.js';
import { TrainingService } from './training-service.js';
import { registerTrainingRoutes } from './routes/v1/training.js';
import { PacksService } from './packs-service.js';
import { ProcessService } from './process-service.js';
import { registerPacksRoutes } from './routes/v1/packs.js';
import { registerProcessRoutes } from './routes/v1/process.js';
import { TwinService } from './twin-service.js';
import { registerTwinRoutes } from './routes/v1/twin.js';
import type { AlarmsFile } from '@vcs/schemas';

/** Trần chờ mặc định khi đóng job/adapter (tiêm được khi test). */
export const SESSION_CLOSE_TIMEOUT_MS = 5000;

export interface ProjectSessionDeps {
  auth: AuthLite;
  config: ServerConfig;
  /** Đồng hồ wall cho Pacer (test tiêm đồng hồ giả). */
  now?: () => number;
  noComms?: boolean;
  templatesDir?: string;
  /** EventBus cấp tiến trình cho topic workspace. */
  workspaceBus?: EventBus;
  logger?: WsLogger;
  /** Trần chờ đóng job/adapter, ms (mặc định 5000). */
  closeTimeoutMs?: number;
  /** Cấu hình sidecar rung cho intake (packagedSidecarDir/env/limits). */
  intakeOptions?: InspectArchiveOptions;
  /** libraries/ workspace cho pack (P6.5.1; env VCS_LIBRARIES_DIR). */
  librariesDir?: string;
  /** Gốc workspace (cài pack từ thư mục tương đối). */
  workspaceDir?: string;
}

/** Kết quả validate trước khi mở (chưa mở store/gateway/cổng). */
export interface ValidatedProject {
  model: ProjectModel;
  plc: PlcLoadResult | null;
  commsFile: CommsFile | undefined;
  /** alarms/alarms.yaml đã validate (P6.4.1); vắng file = rỗng. */
  alarmsFile: AlarmsFile;
  alarmsEtag: string | null;
  /** hmi/trends.json đã parse (P6.4.4); hỏng không chặn mở, vào Problems. */
  trendsFile: TrendsFile;
  trendsEtag: string | null;
  trendsDiagnostics: Diagnostic[];
  diagnostics: Diagnostic[];
}

/**
 * Validate dự án mà chưa chạm tài nguyên: loadProject + biên dịch PLC +
 * parse comms.yaml. Lỗi → ProjectInvalidError; caller chuyển dự án giữ
 * nguyên session cũ đang chạy khi validate dự án mới thất bại.
 */
export async function validateProject(
  dir: string,
  opts?: { noComms?: boolean },
): Promise<ValidatedProject> {
  const model = await loadProject(nodeFS(dir));
  if (hasErrors(model.diagnostics)) {
    throw new ProjectInvalidError(model.diagnostics);
  }
  const plc = await loadPlcProgram(dir, model.catalog.all());
  if (plc !== null && hasErrors(plc.diagnostics)) {
    throw new ProjectInvalidError([...plc.diagnostics]);
  }
  let commsFile: CommsFile | undefined;
  if (opts?.noComms !== true) {
    const commsRel = model.config.files.comms;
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
  // Alarm definitions (P6.4.1 Q1/Q3): hỏng = chặn mở như comms —
  // alarm sai lặng nguy hiểm hơn không mở được dự án.
  const alarms = await loadAlarmsFile(dir, model.catalog.all(), model.plant ?? []);
  if (alarms.diagnostics.length > 0) {
    throw new ProjectInvalidError(alarms.diagnostics);
  }
  // Trend definitions (P6.4.4 Q1): hỏng không chặn mở như alarm —
  // trend sai không phải bằng chứng FAT, nhưng hiện Problems ồn ào
  // và giữ mặc định, không dùng định nghĩa hỏng lặng.
  const trends = await loadTrendsFile(
    dir,
    model.catalog.all(),
    model.plant ?? [],
    alarms.file.alarms.map((a) => a.id),
  );
  return {
    model,
    plc,
    commsFile,
    alarmsFile: alarms.file,
    alarmsEtag: alarms.etag,
    trendsFile: trends.file,
    trendsEtag: trends.etag,
    trendsDiagnostics: trends.diagnostics,
    diagnostics: [...model.diagnostics, ...(plc?.diagnostics ?? [])],
  };
}

export interface CloseSessionOptions {
  /** Người thao tác đóng (audit project.closed); vắng → system. */
  ctx?: AuthContext;
  reason?: string;
  timeoutMs?: number;
}

export class ProjectSession {
  readonly id: string;
  readonly dir: string;
  readonly model: ProjectModel;
  readonly bundle: SimulationBundle;
  readonly service: SimulationService;
  readonly hub: WsHub;
  readonly manager: GatewayManager;
  readonly files: FileService;
  readonly jobs: JobService;
  readonly store: RunStore;
  readonly repo: StoreRepo;
  readonly artifacts: ArtifactStore;
  readonly eventBus: EventBus;
  readonly importSessions: ImportSessionStore;
  readonly hmiStore: HmiStore;
  readonly data: DataService;
  readonly sources: SourceService;
  readonly intake: IntakeService;
  readonly consistency: ConsistencyService;
  readonly topology: TopologyService;
  readonly designReview: DesignReviewService;
  readonly recordings: RecordingService;
  readonly runLayouts: RunLayoutsService;
  readonly runEvents: RunEventsService;
  readonly scenarioLibrary: ScenarioProjectLibrary;
  readonly sequences: SequenceService;
  readonly equivalence: EquivalenceService;
  readonly mutation: MutationService;
  readonly verify: VerifyService;
  readonly runStore: RunStoreService;
  readonly fat: FatService;
  readonly reports: ReportService;
  readonly builder: BuilderService;
  readonly snapshots: SnapshotService;
  readonly diagnosticsRing: DiagnosticsRing;
  readonly alarms: AlarmService;
  readonly history: HistoryService;
  readonly faceplates: FaceplateService;
  readonly training: TrainingService;
  readonly packs: PacksService;
  readonly process: ProcessService;
  readonly twin: TwinService;
  readonly projectInfo: ProjectInfo;
  /** Diagnostic lúc nạp (model/PLC/bundle/store) — Problems sau khi mở. */
  readonly startupDiagnostics: Diagnostic[];
  /** Fastify nội bộ chứa route của dự án; server delegate qua inject. */
  readonly routes: FastifyInstance;
  readonly #deps: ProjectSessionDeps;
  #closing = false;
  #closePromise: Promise<Diagnostic[]> | undefined;
  #started = false;

  private constructor(
    id: string,
    dir: string,
    deps: ProjectSessionDeps,
    parts: {
      model: ProjectModel;
      bundle: SimulationBundle;
      service: SimulationService;
      hub: WsHub;
      manager: GatewayManager;
      files: FileService;
      jobs: JobService;
      store: RunStore;
      repo: StoreRepo;
      artifacts: ArtifactStore;
      importSessions: ImportSessionStore;
      hmiStore: HmiStore;
      data: DataService;
      sources: SourceService;
      intake: IntakeService;
      consistency: ConsistencyService;
      topology: TopologyService;
      designReview: DesignReviewService;
      recordings: RecordingService;
      runLayouts: RunLayoutsService;
      runEvents: RunEventsService;
      scenarioLibrary: ScenarioProjectLibrary;
      sequences: SequenceService;
      equivalence: EquivalenceService;
      mutation: MutationService;
      verify: VerifyService;
      runStore: RunStoreService;
      fat: FatService;
      reports: ReportService;
      builder: BuilderService;
      snapshots: SnapshotService;
      diagnosticsRing: DiagnosticsRing;
      alarms: AlarmService;
      history: HistoryService;
      faceplates: FaceplateService;
      training: TrainingService;
      packs: PacksService;
      process: ProcessService;
      twin: TwinService;
      projectInfo: ProjectInfo;
      startupDiagnostics: Diagnostic[];
      routes: FastifyInstance;
    },
  ) {
    this.id = id;
    this.dir = dir;
    this.#deps = deps;
    this.model = parts.model;
    this.bundle = parts.bundle;
    this.service = parts.service;
    this.hub = parts.hub;
    this.manager = parts.manager;
    this.files = parts.files;
    this.jobs = parts.jobs;
    this.store = parts.store;
    this.repo = parts.repo;
    this.artifacts = parts.artifacts;
    this.eventBus = parts.hub.eventBus;
    this.importSessions = parts.importSessions;
    this.hmiStore = parts.hmiStore;
    this.data = parts.data;
    this.sources = parts.sources;
    this.intake = parts.intake;
    this.consistency = parts.consistency;
    this.topology = parts.topology;
    this.designReview = parts.designReview;
    this.recordings = parts.recordings;
    this.runLayouts = parts.runLayouts;
    this.runEvents = parts.runEvents;
    this.scenarioLibrary = parts.scenarioLibrary;
    this.sequences = parts.sequences;
    this.equivalence = parts.equivalence;
    this.mutation = parts.mutation;
    this.verify = parts.verify;
    this.runStore = parts.runStore;
    this.fat = parts.fat;
    this.reports = parts.reports;
    this.builder = parts.builder;
    this.snapshots = parts.snapshots;
    this.diagnosticsRing = parts.diagnosticsRing;
    this.alarms = parts.alarms;
    this.history = parts.history;
    this.faceplates = parts.faceplates;
    this.training = parts.training;
    this.packs = parts.packs;
    this.process = parts.process;
    this.twin = parts.twin;
    this.projectInfo = parts.projectInfo;
    this.startupDiagnostics = parts.startupDiagnostics;
    this.routes = parts.routes;
  }

  get closing(): boolean {
    return this.#closing;
  }

  get started(): boolean {
    return this.#started;
  }

  /** Audit sink của session này (ghi vào DB dự án, append-only). */
  audit(entry: Parameters<AuditSink>[0]): void {
    this.repo.appendAudit({
      actor: entry.actor,
      role: entry.role,
      action: entry.action,
      entity: entry.entity,
      ...(entry.detail !== undefined ? { detail: entry.detail } : {}),
    });
  }

  /** Problems gộp mọi nguồn (DH-05): startup + runtime + graph + CON-* +
   * TOP-* + DR-* mở; CE-W001/W003 khử trùng với DR-001/002 (P6.1.5). */
  problems(): Diagnostic[] {
    return dedupeCeOrphanProblems(
      aggregateProblems([
        this.startupDiagnostics,
        this.service.projectDiagnostics,
        this.data.graph().diagnostics,
        this.consistency.diagnostics(),
        this.topology.diagnostics(),
        this.designReview.diagnostics(),
        this.runLayouts.diagnostics(),
        this.scenarioLibrary.diagnostics(),
        this.sequences.diagnostics(),
        this.equivalence.diagnostics(),
        this.mutation.diagnostics(),
        this.verify.diagnostics(),
        this.fat.diagnostics(),
        this.reports.diagnostics(),
        this.alarms.diagnostics(),
        this.history.diagnostics(),
        this.packs.diagnostics(),
        this.process.diagnostics(),
        this.twin.diagnostics(),
      ]),
      this.designReview.suppressedOrphans(),
    );
  }

  publishProblems(): void {
    this.data.invalidate();
    this.consistency.invalidate();
    this.topology.invalidate();
    this.designReview.invalidate();
    this.hub.eventBus.publish('problems', 'problems.snapshot', { items: this.problems() });
  }

  currentProject(): CurrentProject {
    const sim = this.service.simState();
    return {
      id: this.id,
      name: this.model.config.name,
      language: this.model.config.language,
      stepMs: this.model.config.simulation.stepMs,
      simState: sim.state,
      simTimeMs: sim.simTimeMs,
    };
  }

  /**
   * Mở session: validate (nếu chưa) → bundle → store → service/hub →
   * files/jobs → gateway manager → route. Lỗi giữa chừng đóng ngược
   * thứ tự mở (bài học EBUSY Windows P6.0.2), lỗi đóng phụ không che
   * lỗi gốc.
   */
  static async open(
    id: string,
    dir: string,
    deps: ProjectSessionDeps,
    validated?: ValidatedProject,
  ): Promise<ProjectSession> {
    const cleanups: Array<() => void | Promise<void>> = [];
    const registerCleanup = (close: () => void | Promise<void>): void => {
      cleanups.push(close);
    };
    try {
      return await ProjectSession.#openInner(id, dir, deps, validated, registerCleanup);
    } catch (err) {
      for (const close of cleanups.reverse()) {
        try {
          await close();
        } catch {
          // Đóng lỗi phụ không được che lỗi mở gốc.
        }
      }
      throw err;
    }
  }

  static async #openInner(
    id: string,
    dir: string,
    deps: ProjectSessionDeps,
    validated: ValidatedProject | undefined,
    registerCleanup: (close: () => void | Promise<void>) => void,
  ): Promise<ProjectSession> {
    const { model, plc, commsFile, alarmsFile, alarmsEtag, trendsFile, trendsEtag, trendsDiagnostics } =
      validated ?? (await validateProject(dir, { noComms: deps.noComms ?? false }));
    const bundle = await createSimulation(model, {
      extensions: [
        ...SERVER_EXTENSIONS,
        modbusAdapterExtension({ projectDir: dir }),
        plcsimAdapterExtension(),
        s7AdapterExtension({ projectDir: dir }),
        ...(plc !== null ? [plcExtension(plc.program)] : []),
      ],
      errorPolicy: 'isolate',
    });
    registerCleanup(async () => {
      await stopControllers(bundle, SESSION_CLOSE_TIMEOUT_MS);
    });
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
    // Fastify nội bộ: route dự án đăng ký ở đây, server cấp tiến trình
    // delegate request qua inject theo session hiện hành (SessionRef).
    const routes = Fastify({
      logger: false,
      // Import session base64 20 MB file ≈ 27 MB body (route tự đặt 30 MB).
      bodyLimit: 30 * 1024 * 1024,
    });
    registerCleanup(() => routes.close());
    const hubRef: { current: WsHub | undefined } = { current: undefined };
    const diagnosticsRing = new DiagnosticsRing();
    // Startup diagnostics không có mốc sim/wall thật → cả hai null (Q2).
    for (const d of [...store.warnings, ...model.diagnostics, ...(plc?.diagnostics ?? []), ...bundle.diagnostics]) {
      diagnosticsRing.push(d, null, null);
    }
    const service = new SimulationService(bundle, {
      ...(deps.now !== undefined ? { now: deps.now } : {}),
      onState: () => {
        hubRef.current?.broadcastStateNow();
      },
      onDiagnostic: (d) => {
        hubRef.current?.broadcastDiagnostics(d);
      },
      onReset: () => {
        hubRef.current?.broadcastSnapshotNow();
      },
    });
    const sequences = new SequenceService(dir);
    const faceplates = new FaceplateService({
      dir,
      plant: () => model.plant ?? [],
      catalog: () => model.catalog.all(),
      brokerTags: () => service.broker.list(),
      sequences: () => sequences.list().sequences,
    });
    // Training nối tự động (P6.4.7 Q1): hub/alarms tạo trước training
    // nên dùng holder late-binding; lỗi nối lộ diagnostic TRN-E004 +
    // audit, không hủy thao tác HMI/alarm đã thành công.
    const trainingHolder: { current?: TrainingService } = {};
    const reportTrainingIngestError = (source: string, err: unknown): void => {
      const message = `nối ${source} vào phiên training lỗi: ${err instanceof Error ? err.message : String(err)}`;
      diagnosticsRing.push(
        diag('TRN-E004', 'error', message, undefined, TRN_CATALOG.get('TRN-E004')?.hint),
        service.simTimeMs,
        new Date().toISOString(),
      );
      try {
        auditSink({
          actor: 'system',
          role: 'engineer',
          action: 'training.ingest.failed',
          entity: source,
          detail: { message },
        });
      } catch {
        // Audit cũng hỏng (DB): diagnostic trên đã lộ lỗi.
      }
    };
    const hub = new WsHub(routes, service, {
      auth: deps.auth,
      audit: auditSink,
      operatorLog: (entry) => {
        const record = repo.appendOperatorAction(entry);
        const training = trainingHolder.current;
        if (training !== undefined) {
          void training
            .ingestOperatorAction({ ...entry, id: record.id })
            .catch((err: unknown) => { reportTrainingIngestError('operator log', err); });
        }
      },
      faceplateCommand: (args) => faceplates.validateCommand(args),
      tickMs: Math.max(1, Math.round(1000 / deps.config.uiRateHz)),
      maxConnections: deps.config.maxConnections,
      maxMessageBytes: deps.config.maxPayloadBytes,
      projectId: id,
      ...(deps.logger !== undefined ? { logger: deps.logger } : {}),
      ...(deps.workspaceBus !== undefined ? { workspaceBus: deps.workspaceBus } : {}),
      onDiagnostic: (d) => {
        diagnosticsRing.push(d, service.simTimeMs, new Date().toISOString());
      },
    });
    hubRef.current = hub;
    registerCleanup(() => {
      service.stop();
    });
    registerCleanup(() => {
      hub.stop('project closing');
    });
    const alarms = new AlarmService({
      dir,
      tags: model.catalog.all(),
      equipment: model.plant ?? [],
      repo,
      audit: auditSink,
      publish: (topic, type, data) => {
        hub.eventBus.publish(topic, type, data);
      },
      readTag: (name) => {
        try {
          return service.broker.read(name).value;
        } catch {
          return undefined;
        }
      },
      writeTag: (name, value) => {
        const r = service.broker.write(name, value, 'gateway', { journalSource: 'gateway' });
        if (!r.ok) throw new Error(r.message);
      },
      initialFile: alarmsFile,
      initialEtag: alarmsEtag,
      recordJournal: (input) => {
        bundle.sim.journal.record({ ...input, source: 'api', applied: 'immediate' });
      },
      onHistory: (record) => {
        const training = trainingHolder.current;
        if (training !== undefined) {
          void training
            .ingestAlarmHistory(record)
            .catch((err: unknown) => { reportTrainingIngestError('alarm history', err); });
        }
      },
    });
    bundle.sim.register('gateways', alarms.engine);
    hub.setSnapshotProvider('alarms', () => alarms.snapshot());
    const history = new HistoryService({
      dir,
      tags: model.catalog.all(),
      equipment: model.plant ?? [],
      repo,
      audit: auditSink,
      readTag: (name) => {
        try {
          return service.broker.read(name).value;
        } catch {
          return undefined;
        }
      },
      onDiagnostic: (d) => {
        diagnosticsRing.push(d, service.simTimeMs, new Date().toISOString());
        hub.broadcastDiagnostics(d);
      },
      alarmIds: () => alarms.engine.file.alarms.map((a) => a.id),
      initialFile: trendsFile,
      initialEtag: trendsEtag,
      initialDiagnostics: trendsDiagnostics,
    });
    bundle.sim.register('gateways', history);
    const training = new TrainingService({
      dir,
      repo,
      audit: auditSink,
      publish: (topic, type, data) => {
        hub.eventBus.publish(topic, type, data);
      },
      // Sim hooks thật P6.4.7 Q2: tiêm lỗi qua journal plant
      // (plantFaultInject tự ghi fault.inject), freeze pause/run,
      // checkpoint SimSnapshot kernel, gương tag/alarm/plant đọc.
      sim: {
        nowMs: () => service.simTimeMs,
        pause: () => { service.pause(); },
        resume: () => { service.run(); },
        injectFault: (equipment, fault) => {
          const r = service.plantFaultInject(
            { target: { equipment, fault }, when: { at: 'now' } },
            'api',
          );
          return r.ok
            ? { ok: true, ...(r.id !== undefined ? { id: r.id } : {}) }
            : { ok: false, code: r.code ?? 'PL-E001', message: r.message ?? 'tiêm lỗi thất bại' };
        },
        clearFault: (faultId) => {
          const r = service.plantFaultClear(faultId, 'api');
          return r.ok
            ? { ok: true }
            : { ok: false, code: r.code ?? 'PL-E001', message: r.message ?? 'clear lỗi thất bại' };
        },
        writeTag: (tag, value) => {
          const r = service.broker.write(tag, value, 'gateway', { journalSource: 'gateway' });
          return r.ok ? { ok: true } : { ok: false, code: r.code, message: r.message };
        },
        createSnapshot: () => service.createSimSnapshot(),
        restoreSnapshot: (snapshot) => {
          const snap = snapshot as Partial<SimSnapshot> | null;
          if (
            snap === null ||
            typeof snap !== 'object' ||
            snap.format !== 'vcs-sim-snapshot' ||
            snap.version !== 1 ||
            typeof snap.simTimeMs !== 'number'
          ) {
            throw new Error('snapshot checkpoint không phải SimSnapshot v1 của kernel');
          }
          service.restoreSimSnapshot(snap as SimSnapshot);
        },
        mirror: () => ({
          sim: service.simState(),
          tags: service.snapshot(),
          alarms: alarms.snapshot(),
          plant: service.plantSnapshot() ?? null,
        }),
      },
    });
    trainingHolder.current = training;
    const packs = new PacksService({
      projectDir: dir,
      ...(deps.librariesDir !== undefined ? { librariesDir: deps.librariesDir } : {}),
      ...(deps.workspaceDir !== undefined ? { workspaceDir: deps.workspaceDir } : {}),
      audit: auditSink,
    });
    // Quét registry lúc mở để Problems có PCK-* ngay (pack hỏng/lock
    // lệch không chặn mở dự án — chỉ diagnostic).
    await packs.refresh().catch(() => undefined);
    const process = new ProcessService({
      projectDir: dir,
      ...(deps.librariesDir !== undefined ? { librariesDir: deps.librariesDir } : {}),
      audit: auditSink,
      // Shadow read-only (P6.5.3 Q2): catalog tag/plant thật để
      // validate binding tồn tại/đơn vị + hàm CHỈ ĐỌC. Không truyền
      // bất kỳ đường ghi nào (broker.write/journal/DB) vào shadow.
      shadow: {
        catalog: () => ({
          tags: model.catalog.all().map((tag) => ({
            name: tag.name,
            ...(tag.signal?.scaling?.unit !== undefined
              ? { unit: tag.signal.scaling.unit }
              : {}),
            kind:
              tag.type === 'Bool'
                ? ('bool' as const)
                : tag.type === 'String'
                  ? ('string' as const)
                  : ('number' as const),
          })),
          equipment: (model.plant ?? []).map((inst) => {
            const eqModel = defaultRegistry.get(inst.model);
            return {
              id: inst.id,
              observables: (eqModel?.observables ?? []).map((o) => ({
                key: o.key,
                ...(o.unit !== undefined ? { unit: o.unit } : {}),
              })),
              roles: (eqModel?.roles ?? []).map((r) => ({
                name: r.role,
                ...(r.unit !== undefined ? { unit: r.unit } : {}),
                kind: r.kind,
              })),
            };
          }),
        }),
        readTag: (name) => {
          try {
            return service.broker.read(name).value;
          } catch {
            return undefined;
          }
        },
        readObservable: (equipment, key) =>
          service.plant()?.getObservable(equipment, key),
        onDiagnostic: (d) => {
          diagnosticsRing.push(d, service.simTimeMs, new Date().toISOString());
          hub.broadcastDiagnostics(d);
        },
      },
    });
    // Đọc process.yaml lúc mở để Problems có PRC-* ngay; vắng file là
    // hợp lệ, hỏng chỉ diagnostic không chặn mở dự án.
    await process.refresh().catch(() => undefined);
    // Shadow transient pha gateways: vắng process.yaml/shadow thì
    // step là no-op rẻ, baseline/hash sim không đổi; trạng thái tách
    // snapshot (transient như history sampler P6.4.4).
    const shadowComponent = process.shadowComponent();
    if (shadowComponent !== undefined) {
      bundle.sim.register('gateways', shadowComponent);
    }
    // 3D twin read-only (P6.6.1): catalog tag/thiết bị/alarm thật để
    // kiểm binding; không nối sim component/ghi tag nào — trạng thái
    // sống phía web đọc WS tags + alarm snapshot hiện có.
    const twin = new TwinService({
      projectDir: dir,
      ...(deps.librariesDir !== undefined ? { librariesDir: deps.librariesDir } : {}),
      audit: auditSink,
      catalog: () => ({
        tags: model.catalog.all().map((tag) => ({
          name: tag.name,
          ...(tag.signal?.scaling?.unit !== undefined
            ? { unit: tag.signal.scaling.unit }
            : {}),
          kind:
            tag.type === 'Bool'
              ? ('bool' as const)
              : tag.type === 'String'
                ? ('string' as const)
                : ('number' as const),
        })),
        equipment: (model.plant ?? []).map((inst) => ({
          id: inst.id,
          model: inst.model,
          ...(inst.signals !== undefined ? { roles: inst.signals } : {}),
        })),
        alarms: alarms.snapshot().alarms.map((alarm) => ({
          id: alarm.id,
          ...(alarm.equipment !== undefined ? { equipment: alarm.equipment } : {}),
        })),
      }),
    });
    await twin.refresh().catch(() => undefined);
    // Journal tap P6.4.7 Q1: fault/source/force/alarm.*/snapshot/
    // reset nối vào phiên running (tag.write bỏ qua ở service —
    // operator log đã nối kèm actor). Lọc nhanh tại đây để đường ghi
    // tag nóng không chạm DB training.
    bundle.sim.journal.setListener((event) => {
      if (event.kind === 'tag.write' || event.kind === 'plc.write') return;
      try {
        training.ingestJournalEvent(event);
      } catch (err) {
        reportTrainingIngestError('journal', err);
      }
    });
    const data = new DataService(dir);
    const sources = new SourceService(dir, { data });
    const consistency = new ConsistencyService(dir);
    const topology = new TopologyService(dir);
    const designReview = new DesignReviewService(dir);
    const runLayouts = new RunLayoutsService(dir, () => ({
      tags: new Set(model.catalog.all().map((t) => t.name)),
      equipment: new Set((model.plant ?? []).map((inst) => inst.id)),
    }));
    const scenarioLibrary = new ScenarioProjectLibrary(dir);
    // P6.3.5: coverage evidence từ RunStore; import .vcs/test-runs cũ
    // idempotent lúc mở (không xóa thư mục cũ, hỏng → diagnostic).
    const runStoreHolder: { current?: RunStoreService } = {};
    const verify = new VerifyService(dir, {
      evidenceProvider: () => (runStoreHolder.current as RunStoreService).evidence(),
    });
    const runStore = new RunStoreService(dir, repo, artifacts, verify, { audit: auditSink });
    runStoreHolder.current = runStore;
    const legacyImport = await runStore.importLegacy();
    for (const d of legacyImport.diagnostics) diagnosticsRing.push(d, null, null);
    const builder = new BuilderService(dir);
    const files = new FileService(dir);
    // Jobs tạo trước FatService: F2 execute chạy bước auto qua job
    // lane sim + run engine chính thức (P6.3.8 Q1=A).
    const jobs = new JobService({ repo, artifacts, eventBus: hub.eventBus, audit: auditSink });
    registerCleanup(async () => { await jobs.close(); });
    const intake = new IntakeService({
      dir,
      artifacts,
      audit: auditSink,
      inspectOptions: {
        ...(deps.intakeOptions ?? {}),
        ...(deps.config.rungSidecarDir !== undefined
          ? { packagedSidecarDir: deps.config.rungSidecarDir }
          : {}),
        ...(deps.config.intakeMaxUploadBytes !== undefined
          ? { limits: { maxFileBytes: deps.config.intakeMaxUploadBytes } }
          : {}),
      },
      onChanged: () => { data.invalidate(); },
    });
    const fat = new FatService(dir, {
      repo, artifacts, files, baseline: runStore.baseline, verify, sources,
      runStore, jobs,
      publish: (topic, type, data) => {
        hub.eventBus.publish(topic, type, data);
      },
    });
    const equivalence = new EquivalenceService(dir, {
      repo, artifacts, verify, runStore, jobs, audit: auditSink,
      // OQ-697: ctx đồng bộ cho Problems từ model đã nạp (cùng cách
      // EquivalenceService.#context dựng tags/controllers cho
      // validate/run đọc tươi; ở đây snapshot model lúc mở session).
      problemsContext: () => ({
        controllers: model.config.controllers.map((c) => c.id),
        tags: model.catalog
          .all()
          .filter((t) => (t.area === 'I' || t.area === 'Q') && t.type !== 'String')
          .map((t) => t.name)
          .sort(),
      }),
    });
    const mutation = new MutationService(dir, {
      repo, artifacts, verify, runStore, jobs, audit: auditSink,
    });
    const reports = new ReportService(dir, {
      repo, artifacts, fat, equivalence, mutation, verify, designReview, consistency,
    });
    hub.setSnapshotProvider('fat', (topic) => ({
      sessionId: topic.slice('fat:'.length),
      hint: 'snapshot phiên qua GET /api/v1/fat/sessions/:id; WS fat:<sessionId> phát fat.session/fat.result/fat.punch/fat.deviation/fat.execute/fat.evidence/fat.witness/fat.sign/fat.delta',
    }));
    const publishWatcherProblems = (): void => {
      // Refresh async (twin/process/…) có thể resolve sau khi session
      // đóng watcher + store: Problems lúc đó vô nghĩa và verify
      // evidence chạm DB đã đóng → unhandled rejection. Guard lifecycle.
      if (files.closed) return;
      hub.eventBus.publish('problems', 'problems.snapshot', {
        items: dedupeCeOrphanProblems(
          aggregateProblems([
            model.diagnostics,
            service.projectDiagnostics,
            data.graph().diagnostics,
            consistency.diagnostics(),
            topology.diagnostics(),
            designReview.diagnostics(),
            runLayouts.diagnostics(),
            scenarioLibrary.diagnostics(),
            sequences.diagnostics(),
            equivalence.diagnostics(),
            mutation.diagnostics(),
            verify.diagnostics(),
            fat.diagnostics(),
            reports.diagnostics(),
            alarms.diagnostics(),
            history.diagnostics(),
            packs.diagnostics(),
            process.diagnostics(),
            twin.diagnostics(),
          ]),
          designReview.suppressedOrphans(),
        ),
      });
    };
    files.startWatching((change) => {
      hub.eventBus.publish('files', 'files.changed', change);
      if (change.path === 'hmi/trends.json') {
        void history.reload().then(() => {
          hub.eventBus.publish('problems', 'problems.snapshot', {
            items: dedupeCeOrphanProblems(
              aggregateProblems([
                model.diagnostics,
                service.projectDiagnostics,
                alarms.diagnostics(),
                history.diagnostics(),
              ]),
              designReview.suppressedOrphans(),
            ),
          });
        });
      }
      if (change.path === 'plant/process.yaml') {
        // Sửa tay ngoài UI: nạp lại đồ thị cho Problems + shadow
        // (etag mới -> shadow dựng lại ở bước sim kế, hỏng binding
        // thì cô lập PRC-W004, sim không sập).
        void process.refresh().then(() => {
          hub.eventBus.publish('problems', 'problems.snapshot', {
            items: dedupeCeOrphanProblems(
              aggregateProblems([
                model.diagnostics,
                service.projectDiagnostics,
                alarms.diagnostics(),
                history.diagnostics(),
                process.diagnostics(),
              ]),
              designReview.suppressedOrphans(),
            ),
          });
        });
      }
      if (change.path.startsWith('alarms/')) {
        void alarms.reload().then(() => {
          hub.eventBus.publish('problems', 'problems.snapshot', {
            items: dedupeCeOrphanProblems(
              aggregateProblems([
                model.diagnostics,
                service.projectDiagnostics,
                alarms.diagnostics(),
                history.diagnostics(),
              ]),
              designReview.suppressedOrphans(),
            ),
          });
        });
      }
      if (change.path.startsWith('twin/')) {
        // Sửa tay twin.yaml/model ngoài UI: nạp lại binding/GLB cho
        // Problems (DTO vốn đọc tươi mỗi GET, Problems thì không).
        void twin.refresh().then(publishWatcherProblems);
      }
      data.invalidate();
      runStore.baseline.invalidate();
      consistency.invalidate();
      topology.invalidate();
      designReview.invalidate();
      publishWatcherProblems();
    });
    registerCleanup(() => files.close());
    hub.setSnapshotProvider('files', () => files.snapshot());
    hub.setSnapshotProvider('jobs', () => jobs.snapshot());
    hub.setJobCanceller((jobId, ctx) => jobs.cancel(jobId, ctx));
    const manager = await GatewayManager.create(
      commsFile ?? { modbusServers: [], opcuaServers: [], s7Servers: [] },
      {
        broker: service.broker,
        bundle,
        log: new RingLog(),
        pki: pkiPaths(join(dir, '.vcs', 'pki')),
        projectDir: dir,
        commsPath: model.config.files.comms,
        tagDefs: model.catalog.all(),
        projectHasErrorDiagnostics: hasErrors(model.diagnostics),
        emitDiagnostic: (d) => {
          hub.broadcastDiagnostics(d);
        },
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
      },
    );
    registerCleanup(() => manager.stopAll());
    hub.attachComms(manager);
    const recordings = new RecordingService({
      bundle, repo, artifacts, audit: auditSink, service, jobs,
      cpuCommand: (cpuId, action) => manager.cpuCommand(cpuId, action),
      files, projectDir: dir,
      baselineAttachment: () => runStore.baseline.attachment(),
      suspendAlarmHistory: () => {
        const resumeAlarms = alarms.suspendHistory();
        const resumeHistory = history.suspendHistory();
        return () => {
          resumeHistory();
          resumeAlarms();
        };
      },
    });
    const runEvents = new RunEventsService({ service, repo, ring: diagnosticsRing });
    const snapshots = new SnapshotService({ dir, service, artifacts, audit: auditSink });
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
      equipment: (model.plant ?? []).map((inst) => ({
        id: inst.id,
        model: inst.model,
        roles: Object.entries(inst.signals ?? {}).map(([role, tag]) => ({ role, tag })),
      })),
    };
    const importSessions = new ImportSessionStore();
    const hmiStore = new HmiStore(dir, model.config.files.hmi);
    const session = new ProjectSession(id, dir, deps, {
      model,
      bundle,
      service,
      hub,
      manager,
      files,
      jobs,
      store,
      repo,
      artifacts,
      importSessions,
      hmiStore,
      data,
      sources,
      intake,
      consistency,
      topology,
      designReview,
      recordings,
      runLayouts,
      runEvents,
      scenarioLibrary,
      sequences,
      equivalence,
      mutation,
      verify,
      runStore,
      fat,
      reports,
      builder,
      snapshots,
      diagnosticsRing,
      alarms,
      history,
      faceplates,
      training,
      packs,
      process,
      twin,
      projectInfo,
      startupDiagnostics: [
        ...store.warnings,
        ...model.diagnostics,
        ...(plc?.diagnostics ?? []),
        ...bundle.diagnostics,
      ],
      routes,
    });
    hub.setSnapshotProvider('problems', () => ({ items: session.problems() }));
    session.#registerRoutes(auditSink);
    await routes.ready();
    return session;
  }

  /** Đăng ký toàn bộ route per-project lên Fastify nội bộ của session. */
  #registerRoutes(auditSink: AuditSink): void {
    const fastify = this.routes;
    const { auth, config } = this.#deps;
    registerFilesRoutes(fastify, { files: this.files, auth, audit: auditSink });
    registerAlarmRoutes(fastify, {
      alarms: this.alarms,
      auth,
      traineeInTraining: (actor) => this.training.hasRunningSessionForTrainee(actor),
      allowedOrigins: config.allowedOrigins,
      onChanged: () => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', {
          path: 'alarms/alarms.yaml',
          etag: null,
        });
      },
    });
    registerHistoryRoutes(fastify, {
      history: this.history,
      auth,
      allowedOrigins: config.allowedOrigins,
      ...(config.hmiReadonly === true ? { hmiReadonly: true } : {}),
      onChanged: () => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', {
          path: 'hmi/trends.json',
          etag: null,
        });
      },
    });
    registerTrainingRoutes(fastify, {
      training: this.training,
      auth,
      allowedOrigins: config.allowedOrigins,
      onChanged: () => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', { path: 'training', etag: null });
      },
    });
    registerPacksRoutes(fastify, {
      packs: this.packs,
      auth,
      allowedOrigins: config.allowedOrigins,
      onChanged: () => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', { path: 'packs', etag: null });
      },
    });
    registerProcessRoutes(fastify, {
      process: this.process,
      auth,
      allowedOrigins: config.allowedOrigins,
      onChanged: () => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', {
          path: 'plant/process.yaml',
          etag: null,
        });
      },
    });
    registerTwinRoutes(fastify, {
      twin: this.twin,
      auth,
      allowedOrigins: config.allowedOrigins,
      onChanged: () => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', {
          path: 'twin/twin.yaml',
          etag: null,
        });
      },
    });
    registerJobsRoutes(fastify, { jobs: this.jobs, auth });
    registerAuditRoutes(fastify, { repo: this.repo, auth });
    registerBaselinesRoutes(fastify, {
      baseline: this.runStore.baseline,
      auth,
      allowedOrigins: config.allowedOrigins,
    });
    registerFatRoutes(fastify, {
      fat: this.fat,
      auth,
      allowedOrigins: config.allowedOrigins,
      onChanged: () => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', { path: 'fat/procedures', etag: null });
      },
    });
    registerReportRoutes(fastify, {
      reports: this.reports,
      auth,
      allowedOrigins: config.allowedOrigins,
    });
    registerDataRoutes(fastify, {
      data: this.data,
      sources: this.sources,
      consistency: this.consistency,
      jobs: this.jobs,
      auth,
      audit: auditSink,
      allowedOrigins: config.allowedOrigins,
      onChanged: () => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', { path: '', etag: null });
      },
    });
    registerIntakeProjectRoutes(fastify, {
      intake: this.intake,
      auth,
      allowedOrigins: config.allowedOrigins,
      onChanged: () => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', { path: '', etag: null });
      },
    });
    registerTopologyRoutes(fastify, {
      topology: this.topology,
      equipmentParams: new EquipmentParamsService(this.dir),
      auth,
      audit: auditSink,
      allowedOrigins: config.allowedOrigins,
      onChanged: () => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', {
          path: this.topology.topologyPath,
          etag: this.topology.get().etag,
        });
      },
    });
    registerDesignReviewRoutes(fastify, {
      designReview: this.designReview,
      auth,
      audit: auditSink,
      allowedOrigins: config.allowedOrigins,
      onChanged: () => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', {
          path: this.designReview.report().acceptancePath,
          etag: this.designReview.report().acceptanceEtag,
        });
      },
    });
    registerRecordingsRoutes(fastify, {
      recordings: this.recordings,
      history: (q) => this.service.history(q.tag, q),
      auth,
      allowedOrigins: config.allowedOrigins,
    });
    registerRunLayoutsRoutes(fastify, {
      layouts: this.runLayouts,
      auth,
      audit: auditSink,
      allowedOrigins: config.allowedOrigins,
      onChanged: () => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', {
          path: this.runLayouts.layoutsPath,
          etag: this.runLayouts.get().etag,
        });
      },
    });
    registerVerifyLibraryRoutes(fastify, {
      library: this.scenarioLibrary,
      auth,
      audit: auditSink,
      allowedOrigins: config.allowedOrigins,
      onChanged: (path, etag) => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', { path, etag });
      },
    });
    registerVerifySequencesRoutes(fastify, {
      sequences: this.sequences,
      auth,
      audit: auditSink,
      allowedOrigins: config.allowedOrigins,
      onChanged: (path, etag) => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', { path, etag });
      },
    });
    registerVerifyEquivalenceRoutes(fastify, {
      equivalence: this.equivalence,
      auth,
      allowedOrigins: config.allowedOrigins,
      onChanged: () => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', {
          path: 'verify/equivalence',
          etag: null,
        });
      },
    });
    registerVerifyMutationRoutes(fastify, {
      mutation: this.mutation,
      auth,
      allowedOrigins: config.allowedOrigins,
      onChanged: () => {
        this.publishProblems();
      },
    });
    registerVerifyGenerateRoutes(fastify, {
      verify: this.verify,
      auth,
      audit: auditSink,
      allowedOrigins: config.allowedOrigins,
      onChanged: (path, etag) => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', { path, etag });
      },
    });
    registerVerifyBuilderRoutes(fastify, {
      builder: this.builder,
      auth,
      jobs: this.jobs,
      projectDir: this.dir,
      audit: auditSink,
      allowedOrigins: config.allowedOrigins,
      onChanged: (path, etag) => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', { path, etag });
      },
    });
    registerVerifyRunsRoutes(fastify, {
      runStore: this.runStore,
      auth,
      jobs: this.jobs,
      allowedOrigins: config.allowedOrigins,
    });
    registerRunFaultsRoutes(fastify, {
      service: this.service,
      auth,
      audit: auditSink,
      allowedOrigins: config.allowedOrigins,
    });
    registerRunEventsRoutes(fastify, {
      events: this.runEvents,
      snapshots: this.snapshots,
      auth,
      allowedOrigins: config.allowedOrigins,
    });
    registerRunControllersRoutes(fastify, {
      service: this.service,
      auth,
      audit: auditSink,
      allowedOrigins: config.allowedOrigins,
      cpuCommand: (id, action) => this.manager.cpuCommand(id, action),
    });
    registerRestRoutes(fastify, this.projectInfo, {
      // GET / do server cấp tiến trình phục vụ (static/web build).
      hasWebBuild: true,
      plc: { dir: this.dir, tags: this.model.catalog.all() },
      service: this.service,
    });
    registerImportRoutes(fastify, this.importSessions, this.dir, this.#deps.templatesDir);
    registerPlantRoutes(fastify, this.dir);
    registerTestRoutes(fastify, this.dir, { hub: this.hub, jobService: this.jobs, runStore: this.runStore });
    registerCeRoutes(fastify, this.dir);
    registerCommsRoutes(fastify, {
      manager: this.manager,
      onCpuCommand: (id, action) => {
        this.service.recordExternal({
          kind: 'controller.runstop', source: 'api', applied: 'immediate',
          controller: id, action,
        });
      },
      ...(config.adminToken !== undefined ? { adminToken: config.adminToken } : {}),
      allowedOrigins: config.allowedOrigins,
    });
    registerTiaRoutes(fastify, {
      projectDir: this.dir,
      ...(config.adminToken !== undefined ? { adminToken: config.adminToken } : {}),
      allowedOrigins: config.allowedOrigins,
    });
    const hmiEquipment: Record<string, Record<string, string>> = {};
    for (const inst of this.model.plant ?? []) {
      hmiEquipment[inst.id] = { ...(inst.signals ?? {}) };
    }
    const hmiTags: Record<string, HmiTagInfo> = {};
    for (const t of this.service.broker.list()) {
      hmiTags[t.name] = {
        type: hmiTagTypeOf(t.type),
        area: t.area,
        ...(t.scaling !== undefined ? { scaling: t.scaling } : {}),
        writable: t.writable,
      };
    }
    registerHmiRoutes(fastify, {
      faceplates: this.faceplates,
      store: this.hmiStore,
      tags: hmiTags,
      equipment: hmiEquipment,
      auth,
      repo: this.repo,
      audit: auditSink,
      onChanged: (path, etag) => {
        this.publishProblems();
        this.hub.eventBus.publish('files', 'files.changed', { path, etag });
      },
      alarmIds: () => this.alarms.engine.file.alarms.map((a) => a.id),
      ...(config.adminToken !== undefined ? { adminToken: config.adminToken } : {}),
      allowedOrigins: config.allowedOrigins,
      ...(config.hmiReadonly === true ? { hmiReadonly: true } : {}),
    });
  }

  /** Bắt đầu tick WS + gateway (khi server đã listen / mở lúc đang chạy). */
  async start(): Promise<Diagnostic[]> {
    if (this.#started || this.#closing) return [];
    this.#started = true;
    this.hub.start();
    const startedGateways = await this.manager.startAll();
    return startedGateways
      .filter((r) => !r.ok)
      .map((r) =>
        diag(
          r.code ?? 'COM-E001',
          'warning',
          `comms: gateway '${r.id}' khởi động lỗi: ${r.message ?? ''}`,
        ),
      );
  }

  /**
   * Đóng session không rò, thứ tự cố định (plan P6.0.3 mục 3.3):
   * closing+audit → jobs (trần chờ) → hub (nhả held, đóng WS 1001) →
   * gateway → service/broker → controller external stop (trần chờ) →
   * watcher → import/HMI cache → store cuối cùng. Idempotent; lỗi từng
   * bước thành Diagnostic PJ-W001, không nuốt, không chặn bước sau.
   */
  close(opts?: CloseSessionOptions): Promise<Diagnostic[]> {
    if (this.#closePromise !== undefined) return this.#closePromise;
    this.#closing = true;
    this.#closePromise = this.#closeInner(opts);
    return this.#closePromise;
  }

  async #closeInner(opts?: CloseSessionOptions): Promise<Diagnostic[]> {
    const timeoutMs = opts?.timeoutMs ?? this.#deps.closeTimeoutMs ?? SESSION_CLOSE_TIMEOUT_MS;
    const diagnostics: Diagnostic[] = [];
    const step = async (name: string, fn: () => void | Promise<void>): Promise<void> => {
      try {
        await fn();
      } catch (err) {
        diagnostics.push(
          diag(
            'PJ-W001',
            'warning',
            `đóng dự án '${this.id}': bước ${name} lỗi: ${err instanceof Error ? err.message : String(err)} — đóng tiếp tục`,
            undefined,
            PJ_CATALOG.get('PJ-W001')?.hint,
          ),
        );
      }
    };
    // 1. Đánh dấu closing (request/job/lệnh WS mới → PJ-E011) + audit
    //    project.closed trước khi đóng store.
    this.hub.setClosing();
    await step('audit project.closed', () => {
      this.audit({
        actor: opts?.ctx?.actor ?? 'system',
        role: opts?.ctx?.role ?? 'engineer',
        action: 'project.closed',
        entity: this.id,
        detail: { reason: opts?.reason ?? 'close' },
      });
    });
    // 2. Jobs: hủy queued, abort running, trần chờ.
    await step('jobs.close', async () => {
      diagnostics.push(...(await this.jobs.close(timeoutMs)));
    });
    // 3. Hub: dừng tick, nhả held momentary/pulse, đóng WS 1001.
    await step('hub.stop', () => {
      this.hub.stop('project switching/closing');
    });
    // 4. Gateway Modbus/OPC UA/S7: giải phóng cổng nghe.
    await step('manager.stopAll', () => this.manager.stopAll());
    // 4b. Bản ghi dở: dừng + lưu artifact trước khi tắt sim/store.
    await step('recordings.stop', async () => {
      await this.recordings.stopIfActive({
        actor: opts?.ctx?.actor ?? 'system',
        role: opts?.ctx?.role ?? 'engineer',
        via: 'localhost',
      });
    });
    // 5. Sim vòng chạy + broker.
    await step('service.stop', () => {
      this.service.stop();
    });
    // 6. Controller external stop() + await, trần chờ từng cái.
    await step('controllers.stop', async () => {
      diagnostics.push(...(await stopControllers(this.bundle, timeoutMs)));
    });
    // 7. Watcher file.
    await step('files.close', () => this.files.close());
    // 8. Import sessions/HMI cache là in-memory theo session: bỏ theo
    //    session (chuyển dự án mất session import dở — API nêu rõ).
    // 9. Store đóng cuối cùng: DB đổi tên/xóa được ngay cả trên Windows.
    await step('routes.close', () => this.routes.close());
    await step('store.close', () => {
      this.store.close();
    });
    return diagnostics;
  }
}

/**
 * Gọi stop() mọi controller có stop (external adapter teardown socket/
 * vòng nền; builtin SoftPlc STOP CPU), await từng cái với trần chờ.
 * Lỗi/quá trần cô lập thành PJ-W001, không chặn controller khác.
 */
export async function stopControllers(
  bundle: SimulationBundle,
  timeoutMs: number,
): Promise<Diagnostic[]> {
  const diagnostics: Diagnostic[] = [];
  for (const controller of bundle.controllers) {
    const stop = (controller as { stop?: unknown }).stop;
    if (typeof stop !== 'function') continue;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timedOut = await Promise.race([
        Promise.resolve((stop as () => void | Promise<void>).call(controller)).then(() => false),
        new Promise<boolean>((resolveRace) => {
          timer = setTimeout(() => { resolveRace(true); }, timeoutMs);
        }),
      ]);
      if (timedOut) {
        diagnostics.push(
          diag(
            'PJ-W001',
            'warning',
            `đóng dự án: controller '${controller.id}' stop() quá trần ${String(timeoutMs)} ms — đóng tiếp tục`,
            undefined,
            PJ_CATALOG.get('PJ-W001')?.hint,
          ),
        );
      }
    } catch (err) {
      diagnostics.push(
        diag(
          'PJ-W001',
          'warning',
          `đóng dự án: controller '${controller.id}' stop() lỗi: ${err instanceof Error ? err.message : String(err)} — đóng tiếp tục`,
          undefined,
          PJ_CATALOG.get('PJ-W001')?.hint,
        ),
      );
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
  return diagnostics;
}

/**
 * Tham chiếu session hiện hành cấp tiến trình: route/WS resolve tại
 * thời điểm request, chưa mở dự án → PJ-E005 409, đang đóng → PJ-E011.
 */
export class SessionRef {
  current: ProjectSession | null = null;

  require(): ProjectSession {
    if (this.current === null) {
      throw new WorkspaceError(
        'PJ-E005',
        409,
        'chưa mở dự án nào trong workspace — mở dự án trước (POST /api/v1/workspace/projects/:id/open)',
      );
    }
    if (this.current.closing) {
      throw new WorkspaceError('PJ-E011', 409, 'dự án đang đóng/chuyển — thử lại sau');
    }
    return this.current;
  }
}
