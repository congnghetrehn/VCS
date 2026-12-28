// Đăng ký module khung M6 — @vcs/web (docs/specs/M6-webapp-spec.md/§3.5,
// Phụ lục A, P6.0.4). Mọi route Phụ lục A có mặt ngay; module chưa tới
// phase hiện placeholder trung thực (phase + việc tiếp + link legacy),
// không stub giả dữ liệu. Màn hình thật thay placeholder ở phase của nó
// (P6.0.5 dự án/dashboard + đưa UI cũ vào khung, M6.1 data hub, …).
// Vendor: đăng ký Siemens hiện có làm mẫu qua vendor registry — shell
// không hard-code tên hãng.

import type { Role } from '@vcs/schemas';
import { LazyLoader } from '../router/router-core.js';
import {
  designReviewSearchProvider,
  equipmentSearchProvider,
  projectSearchProvider,
  sourceSearchProvider,
  tagSearchProvider,
} from '../shell/search-providers.js';
import {
  ModuleRegistry,
  VendorRegistry,
  i18nText,
  type RouteEntry,
  type WorkspaceModule,
} from '../registry/registry.js';

type RouteSpec = Omit<RouteEntry, 'moduleId'>;

function ph(
  path: string,
  titleKey: string,
  phase: string,
  nextKey: string,
  legacyPath?: string,
): RouteSpec {
  return {
    path,
    title: i18nText(titleKey),
    phase,
    next: i18nText(nextKey),
    ...(legacyPath !== undefined ? { legacyPath } : {}),
  };
}

// Một loader dùng chung 9 route legacy: cùng component identity nên
// WS v1 không remount khi chuyển view (P6.0.5).
const legacyLoader = new LazyLoader(() => import('../views/LegacyRouteView.js'));

function legacyRoute(path: string, titleKey: string, keywords: readonly string[]) {
  return { path, title: i18nText(titleKey), keywords, load: legacyLoader };
}

const VIEW_DATA: readonly Role[] = ['engineer', 'witness', 'instructor'];
const reportsLoader = new LazyLoader(() => import('../views/ReportsView.js'));
const ENGINEER: readonly Role[] = ['engineer'];

function projectMenu(segment: string): (projectId: string | null) => string | null {
  return (projectId) => (projectId === null ? null : `/p/${projectId}/${segment}`);
}

export const MODULES: readonly WorkspaceModule[] = [
  {
    id: 'projects',
    title: i18nText('module.projects'),
    icon: 'projects',
    group: 'overview',
    order: 10,
    requires: { roles: VIEW_DATA },
    menuPath: () => '/',
    searchProviders: [projectSearchProvider, tagSearchProvider],
    routes: [
      {
        path: '/',
        title: i18nText('module.projects'),
        load: new LazyLoader(() => import('../views/ProjectsView.js')),
      },
      {
        path: '/projects/new',
        title: i18nText('wizard.title'),
        load: new LazyLoader(() => import('../views/WizardView.js')),
      },
    ],
  },
  {
    id: 'dashboard',
    title: i18nText('module.dashboard'),
    icon: 'dashboard',
    group: 'overview',
    order: 20,
    requires: { roles: VIEW_DATA },
    menuPath: projectMenu('dashboard'),
    routes: [
      {
        path: '/p/:p/dashboard',
        title: i18nText('module.dashboard'),
        load: new LazyLoader(() => import('../views/DashboardView.js')),
      },
    ],
  },
  {
    id: 'data',
    title: i18nText('module.data'),
    icon: 'data',
    group: 'design',
    order: 30,
    requires: { roles: VIEW_DATA },
    menuPath: projectMenu('data/io'),
    searchProviders: [sourceSearchProvider, equipmentSearchProvider, designReviewSearchProvider],
    routes: [
      {
        path: '/p/:p/data/sources',
        title: i18nText('module.data'),
        load: new LazyLoader(() => import('../views/DataSourcesView.js')),
      },
      {
        path: '/p/:p/data/intake',
        title: i18nText('intake.title'),
        load: new LazyLoader(() => import('../views/DataIntakeView.js')),
      },
      legacyRoute('/p/:p/data/io', 'legacy.route.tags', ['tags', 'io list', 'danh sach tag', 'legacy']),
      legacyRoute('/p/:p/data/import', 'legacy.route.import', ['import', 'io list', 'nhap du lieu', 'legacy']),
      ph('/p/:p/data/equipment', 'module.data', 'P6.1.2', 'shell.next.data', '/legacy/plant'),
      {
        path: '/p/:p/data/topology',
        title: i18nText('topology.title'),
        load: new LazyLoader(() => import('../views/DataTopologyView.js')),
      },
      legacyRoute('/p/:p/data/ce', 'legacy.route.ce', ['c&e', 'ma tran', 'cause', 'effect', 'cause effect', 'legacy']),
      ph('/p/:p/data/requirements', 'module.data', 'P6.1.2', 'shell.next.data'),
      {
        path: '/p/:p/data/consistency',
        title: i18nText('consistency.title'),
        load: new LazyLoader(() => import('../views/DataConsistencyView.js')),
      },
      {
        path: '/p/:p/data/design-review',
        title: i18nText('designReview.title'),
        load: new LazyLoader(() => import('../views/DataDesignReviewView.js')),
      },
      {
        path: '/p/:p/data/refs',
        title: i18nText('module.data'),
        load: new LazyLoader(() => import('../views/DataRefsView.js')),
      },
      ph('/p/:p/data/*', 'module.data', 'M6.1', 'shell.next.data', '/legacy/tags'),
    ],
  },
  {
    id: 'model',
    title: i18nText('module.model'),
    icon: 'model',
    group: 'design',
    order: 40,
    requires: { roles: VIEW_DATA },
    menuPath: projectMenu('model/equipment'),
    commands: [
      {
        id: 'process.open',
        title: i18nText('process.command.open'),
        keywords: ['process', 'qua trinh', 'process kit', 'equipment dsl', 'golden', 'step test', 'khoi'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/model/process`);
        },
      },
    ],
    routes: [
      legacyRoute('/p/:p/model/equipment', 'legacy.route.plant', ['plant', 'equipment', 'thiet bi', 'mo hinh', 'legacy']),
      {
        path: '/p/:p/model/process',
        title: i18nText('process.title'),
        load: new LazyLoader(() => import('../views/ProcessView.js')),
      },
      ph('/p/:p/model/studio', 'module.model', 'P6.5.3', 'shell.next.model'),
      ph('/p/:p/model/calibration', 'module.model', 'P6.5.4', 'shell.next.model'),
      ph('/p/:p/model/tuning', 'module.model', 'P6.5.5', 'shell.next.model'),
      ph('/p/:p/model/*', 'module.model', 'M6.5', 'shell.next.model', '/legacy/plant'),
    ],
  },
  {
    id: 'controller',
    title: i18nText('module.controller'),
    icon: 'controller',
    group: 'control',
    order: 50,
    requires: { roles: VIEW_DATA },
    menuPath: projectMenu('controller/code'),
    routes: [
      legacyRoute('/p/:p/controller/code', 'legacy.route.plc', ['plc', 'scl', 'code', 'chuong trinh', 'legacy']),
      ph(
        '/p/:p/controller/viewer',
        'module.controller',
        'P6.5.7',
        'shell.next.controller',
        '/legacy/plc',
      ),
      legacyRoute('/p/:p/controller/import', 'legacy.route.tia', ['tia', 'import', 'simaticml', 'legacy']),
      legacyRoute('/p/:p/controller/adapters', 'legacy.route.comms', ['comms', 'gateway', 'opc ua', 'modbus', 's7', 'adapter', 'legacy']),
      ph('/p/:p/controller/capabilities', 'module.controller', 'P6.5.7', 'shell.next.controller'),
      ph('/p/:p/controller/*', 'module.controller', 'M6.5', 'shell.next.controller', '/legacy/plc'),
    ],
  },
  {
    id: 'run',
    title: i18nText('module.run'),
    icon: 'run',
    group: 'control',
    order: 60,
    requires: { roles: VIEW_DATA },
    menuPath: projectMenu('run/overview'),
    commands: [
      {
        id: 'run.overview',
        title: i18nText('run.command.overview'),
        keywords: ['run', 'console', 'overview', 'tong quan'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/run/overview`);
        },
      },
      {
        id: 'run.watch',
        title: i18nText('run.command.watch'),
        keywords: ['run', 'watch', 'force', 'tag'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/run/watch`);
        },
      },
      {
        id: 'run.faults',
        title: i18nText('run.command.faults'),
        keywords: ['run', 'fault', 'loi', 'inject', 'preset'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/run/faults`);
        },
      },
      {
        id: 'run.events',
        title: i18nText('run.command.events'),
        keywords: ['run', 'event', 'su kien', 'audit', 'journal'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/run/events`);
        },
      },
      {
        id: 'run.snapshots',
        title: i18nText('run.command.snapshots'),
        keywords: ['run', 'snapshot', 'restore'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/run/snapshots`);
        },
      },
      {
        id: 'run.controller',
        title: i18nText('run.command.controller'),
        keywords: ['run', 'controller', 'plc', 'cpu'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/run/controller`);
        },
      },
      {
        id: 'run.recordings',
        title: i18nText('run.command.recordings'),
        keywords: ['run', 'recording', 'scrub', 'replay', 'to-test', 'ban ghi'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/run/recordings`);
        },
      },
      {
        id: 'run.scope',
        title: i18nText('run.command.scope'),
        keywords: ['run', 'scope', 'trace', 'trigger', 'cursor'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/run/scope`);
        },
      },
    ],
    routes: [
      {
        path: '/p/:p/run/overview',
        title: i18nText('run.overview.title'),
        load: new LazyLoader(() => import('../views/RunOverviewView.js')),
      },
      {
        path: '/p/:p/run/watch',
        title: i18nText('run.watch.title'),
        load: new LazyLoader(() => import('../views/RunWatchView.js')),
      },
      {
        path: '/p/:p/run/scope',
        title: i18nText('run.scope.title'),
        load: new LazyLoader(() => import('../views/RunScopeView.js')),
      },
      {
        path: '/p/:p/run/faults',
        title: i18nText('run.faults.title'),
        load: new LazyLoader(() => import('../views/RunFaultsView.js')),
      },
      {
        path: '/p/:p/run/events',
        title: i18nText('run.events.title'),
        load: new LazyLoader(() => import('../views/RunEventsView.js')),
      },
      {
        path: '/p/:p/run/recordings',
        title: i18nText('recordings.title'),
        load: new LazyLoader(() => import('../views/RunRecordingsView.js')),
      },
      {
        path: '/p/:p/run/snapshots',
        title: i18nText('run.snapshots.title'),
        load: new LazyLoader(() => import('../views/RunSnapshotsView.js')),
      },
      {
        path: '/p/:p/run/controller',
        title: i18nText('run.controller.title'),
        load: new LazyLoader(() => import('../views/RunControllerView.js')),
      },
      ph('/p/:p/run/*', 'module.run', 'M6.2', 'shell.next.run', '/legacy/tags'),
    ],
  },
  {
    id: 'hmi',
    title: i18nText('module.hmi'),
    icon: 'hmi',
    group: 'control',
    order: 70,
    // Trainee thao tác HMI runtime (§3.4) nên module mở cho mọi vai.
    menuPath: projectMenu('hmi/screens'),
    commands: [
      {
        id: 'hmi.workspace',
        title: i18nText('hmi.command.workspace'),
        keywords: ['hmi', 'screen', 'man hinh', 'workspace', 'kiosk'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/hmi/screens`);
        },
      },
      {
        id: 'hmi.symbols',
        title: i18nText('hmi.command.symbols'),
        keywords: ['symbol', 'svg', 'import', 'bieu tuong'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/hmi/symbols`);
        },
      },
      {
        id: 'hmi.operator-log',
        title: i18nText('hmi.command.operatorLog'),
        keywords: ['operator', 'log', 'nhat ky', 'van hanh'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/hmi/operator-log`);
        },
      },
      {
        id: 'hmi.trends',
        title: i18nText('hmi.command.trends'),
        keywords: ['trend', 'history', 'lich su', 'do thi', 'pen'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/hmi/trends`);
        },
      },
      {
        id: 'hmi.faceplates',
        title: i18nText('hmi.command.faceplates'),
        keywords: ['faceplate', 'motor', 'valve', 'pid', 'mem', 'thiet bi'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/hmi/faceplates`);
        },
      },
      {
        id: 'hmi.alarms',
        title: i18nText('alarm.command.list'),
        keywords: ['alarm', 'alarmlist', 'canh bao', 'ack', 'shelve'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/hmi/alarms`);
        },
      },
    ],
    routes: [
      {
        path: '/p/:p/hmi/screens',
        title: i18nText('hmi.ws.title'),
        keywords: ['hmi', 'legacy', 'man hinh', 'screen', 'designer'],
        load: new LazyLoader(() => import('../views/HmiWorkspaceView.js')),
      },
      {
        path: '/p/:p/hmi/designer/:id',
        title: i18nText('module.hmi'),
        load: new LazyLoader(async () => ({
          default: (await import('../views/HmiScreenView.js')).HmiDesignerView,
        })),
      },
      {
        path: '/p/:p/hmi/runtime/:id',
        title: i18nText('module.hmi'),
        load: new LazyLoader(async () => ({
          default: (await import('../views/HmiScreenView.js')).HmiRuntimeView,
        })),
      },
      {
        path: '/p/:p/hmi/symbols',
        title: i18nText('hmi.sym.title'),
        load: new LazyLoader(() => import('../views/HmiSymbolsView.js')),
      },
      {
        path: '/p/:p/hmi/operator-log',
        title: i18nText('hmi.op.title'),
        load: new LazyLoader(() => import('../views/HmiOperatorLogView.js')),
      },
      {
        path: '/p/:p/hmi/alarms',
        title: i18nText('alarm.list.title'),
        load: new LazyLoader(() => import('../views/AlarmListView.js')),
      },
      {
        path: '/p/:p/hmi/faceplates',
        title: i18nText('hmi.faceplate.title'),
        load: new LazyLoader(() => import('../views/HmiFaceplatesView.js')),
      },
      {
        path: '/p/:p/hmi/trends',
        title: i18nText('hmi.trend.title'),
        load: new LazyLoader(() => import('../views/HmiTrendsView.js')),
      },
      ph('/p/:p/hmi/*', 'module.hmi', 'M6.4', 'shell.next.hmi', '/legacy/hmi'),
    ],
  },
  {
    id: 'verify',
    title: i18nText('module.verify'),
    icon: 'verify',
    group: 'verify',
    order: 80,
    requires: { roles: ['engineer', 'witness', 'instructor'] },
    menuPath: projectMenu('verify/dashboard'),
    commands: [
      {
        id: 'verify.library',
        title: i18nText('verify.library.title'),
        keywords: ['verify', 'scenario', 'library', 'kich ban', 'thu vien', 'template'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/verify/library`);
        },
      },
      {
        id: 'verify.generate',
        title: i18nText('verify.generate.title'),
        keywords: ['verify', 'generate', 'sinh test', 'wizard', 'dedupe', 'manifest'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/verify/generate`);
        },
      },
      {
        id: 'verify.coverage',
        title: i18nText('verify.coverage.title'),
        keywords: ['verify', 'coverage', 'do phu', 'gauge', 'chung minh'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/verify/coverage`);
        },
      },
      {
        id: 'verify.builder',
        title: i18nText('verify.builder.title'),
        keywords: ['verify', 'builder', 'scenario', 'timeline', 'draft', 'kich ban', 'tham so hoa'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/verify/builder`);
        },
      },
      {
        id: 'verify.runs',
        title: i18nText('verify.runs.title'),
        keywords: ['verify', 'runs', 'gate', 'compare', 'trend', 'flaky', 'hoi quy'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/verify/runs`);
        },
      },
      {
        id: 'verify.dashboard',
        title: i18nText('verify.dashboard.title'),
        keywords: ['verify', 'dashboard', 'gate', 'waiver', 'trend', 'cong hoi quy'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/verify/dashboard`);
        },
      },
      {
        id: 'verify.baselines',
        title: i18nText('verify.baselines.title'),
        keywords: ['verify', 'baseline', 'dirty', 'phat hanh', 'khoa', 'compare'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/verify/baselines`);
        },
      },
      {
        id: 'verify.equivalence',
        title: i18nText('verify.equivalence.title'),
        keywords: ['verify', 'equivalence', 'logic cu moi', 'so sanh', 'trace', 'regression'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/verify/equivalence`);
        },
      },
      {
        id: 'verify.mutation',
        title: i18nText('verify.mutation.title'),
        keywords: ['verify', 'mutation', 'mutant', 'score', 'scl', 'kiem chung'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/verify/mutation`);
        },
      },
      {
        id: 'verify.sequences',
        title: i18nText('verify.sequences.title'),
        keywords: ['verify', 'sequence', 'group', 'gs', 'khoi dong nhom'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/verify/sequences`);
        },
      },
    ],
    routes: [
      {
        path: '/p/:p/verify/dashboard',
        title: i18nText('verify.dashboard.title'),
        load: new LazyLoader(() => import('../views/VerifyDashboardView.js')),
      },
      {
        path: '/p/:p/verify/library',
        title: i18nText('verify.library.title'),
        load: new LazyLoader(() => import('../views/VerifyLibraryView.js')),
      },
      {
        path: '/p/:p/verify/generate',
        title: i18nText('verify.generate.title'),
        load: new LazyLoader(() => import('../views/VerifyGenerateView.js')),
      },
      {
        path: '/p/:p/verify/builder',
        title: i18nText('verify.builder.title'),
        load: new LazyLoader(() => import('../views/VerifyBuilderView.js')),
      },
      {
        path: '/p/:p/verify/builder/:id',
        title: i18nText('verify.builder.title'),
        load: new LazyLoader(() => import('../views/VerifyBuilderView.js')),
      },
      legacyRoute('/p/:p/verify/test-center', 'legacy.route.test', ['test center', 'test', 'suite', 'legacy']),
      {
        path: '/p/:p/verify/tests',
        title: i18nText('verify.tests.title'),
        load: new LazyLoader(() => import('../views/VerifyTestsView.js')),
      },
      {
        path: '/p/:p/verify/runs',
        title: i18nText('verify.runs.title'),
        load: new LazyLoader(() => import('../views/VerifyRunsView.js')),
      },
      {
        path: '/p/:p/verify/runs/:id',
        title: i18nText('verify.runDetail.title'),
        load: new LazyLoader(() => import('../views/VerifyRunDetailView.js')),
      },
      {
        path: '/p/:p/verify/compare',
        title: i18nText('verify.compare.title'),
        load: new LazyLoader(() => import('../views/VerifyCompareView.js')),
      },
      {
        path: '/p/:p/verify/coverage',
        title: i18nText('verify.coverage.title'),
        load: new LazyLoader(() => import('../views/VerifyCoverageView.js')),
      },
      {
        path: '/p/:p/verify/sequences',
        title: i18nText('verify.sequences.title'),
        load: new LazyLoader(() => import('../views/VerifySequencesView.js')),
      },
      {
        path: '/p/:p/verify/equivalence',
        title: i18nText('verify.equivalence.title'),
        load: new LazyLoader(() => import('../views/VerifyEquivalenceView.js')),
      },
      {
        path: '/p/:p/verify/mutation',
        title: i18nText('verify.mutation.title'),
        load: new LazyLoader(() => import('../views/VerifyMutationView.js')),
      },
      {
        path: '/p/:p/verify/baselines',
        title: i18nText('verify.baselines.title'),
        load: new LazyLoader(() => import('../views/VerifyBaselinesView.js')),
      },
      ph('/p/:p/verify/*', 'module.verify', 'M6.3', 'shell.next.verify', '/legacy/test'),
    ],
  },
  {
    id: 'audit',
    title: i18nText('module.audit'),
    icon: 'audit',
    group: 'verify',
    order: 85,
    requires: { roles: ['engineer', 'witness'] },
    menuPath: projectMenu('audit'),
    commands: [
      {
        id: 'audit.open',
        title: i18nText('audit.title'),
        keywords: ['audit', 'so audit', 'lich su', 'export', 'xuat'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/audit`);
        },
      },
    ],
    routes: [
      {
        path: '/p/:p/audit',
        title: i18nText('audit.title'),
        load: new LazyLoader(() => import('../views/AuditView.js')),
      },
    ],
  },
  {
    id: 'fat',
    title: i18nText('module.fat'),
    icon: 'fat',
    group: 'verify',
    order: 90,
    requires: { roles: VIEW_DATA },
    menuPath: projectMenu('fat/procedures'),
    commands: [
      {
        id: 'fat.procedures',
        title: i18nText('fat.procedures.title'),
        keywords: ['fat', 'procedure', 'quy trinh', 'nghiem thu'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/fat/procedures`);
        },
      },
      {
        id: 'fat.punch',
        title: i18nText('fat.punch.title'),
        keywords: ['punch', 'fat', 'loi', 'waiver'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/fat/punch`);
        },
      },
      {
        id: 'fat.execute',
        title: i18nText('fat.f2.title'),
        keywords: ['fat', 'f2', 'execute', 'chay', 'phien'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/fat/sessions`);
        },
      },
      {
        id: 'fat.witness',
        title: i18nText('fat.f3.title'),
        keywords: ['fat', 'f3', 'witness', 'chung kien', 'tablet'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/fat/sessions`);
        },
      },
      {
        id: 'fat.sign',
        title: i18nText('fat.sign.title'),
        keywords: ['fat', 'sign', 'ky', 'gate', 'delta', 'retest'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/fat/sessions`);
        },
      },
      {
        id: 'fat.loopcheck',
        title: i18nText('fat.loop.title'),
        keywords: ['loopcheck', 'loop', 'sat', 'f5', 'diem kiem', 'tu module kenh'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/fat/loopcheck`);
        },
      },
      {
        id: 'fat.sessions',
        title: i18nText('fat.sessions.title'),
        keywords: ['fat', 'session', 'phien', 'nghiem thu'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/fat/sessions`);
        },
      },
    ],
    routes: [
      {
        path: '/p/:p/fat/procedures',
        title: i18nText('fat.procedures.title'),
        load: new LazyLoader(() => import('../views/FatProceduresView.js')),
      },
      {
        path: '/p/:p/fat/procedures/:id',
        title: i18nText('fat.procedures.title'),
        load: new LazyLoader(() => import('../views/FatProceduresView.js')),
      },
      {
        path: '/p/:p/fat/sessions',
        title: i18nText('fat.sessions.title'),
        load: new LazyLoader(() => import('../views/FatSessionsView.js')),
      },
      {
        path: '/p/:p/fat/sessions/:id',
        title: i18nText('fat.sessions.title'),
        load: new LazyLoader(() => import('../views/FatSessionsView.js')),
      },
      {
        path: '/p/:p/fat/witness/:id',
        title: i18nText('fat.f3.title'),
        load: new LazyLoader(() => import('../views/FatWitnessView.js')),
      },
      {
        path: '/p/:p/fat/sessions/:id/witness',
        title: i18nText('fat.f3.title'),
        load: new LazyLoader(() => import('../views/FatWitnessView.js')),
      },
      {
        path: '/p/:p/fat/punch',
        title: i18nText('fat.punch.title'),
        load: new LazyLoader(() => import('../views/FatPunchView.js')),
      },
      {
        path: '/p/:p/fat/loopcheck',
        title: i18nText('fat.loop.title'),
        load: new LazyLoader(() => import('../views/FatLoopcheckView.js')),
      },
      {
        path: '/p/:p/fat/packages',
        title: i18nText('reports.title'),
        load: reportsLoader,
      },
      ph('/p/:p/fat/*', 'module.fat', 'M6.3', 'shell.next.fat'),
    ],
  },
  {
    id: 'reports',
    title: i18nText('module.reports'),
    icon: 'reports',
    group: 'verify',
    order: 100,
    requires: { roles: VIEW_DATA },
    menuPath: projectMenu('reports'),
    commands: [
      {
        id: 'reports.open',
        title: i18nText('reports.title'),
        keywords: ['report', 'bao cao', 'fat', 'package', 'goi', 'verify', 'pdf', 'xlsx'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/reports`);
        },
      },
    ],
    routes: [
      {
        path: '/p/:p/reports',
        title: i18nText('reports.title'),
        load: reportsLoader,
      },
    ],
  },
  {
    id: 'libraries',
    title: i18nText('module.libraries'),
    icon: 'libraries',
    group: 'design',
    order: 110,
    // P6.5.1: Library Manager thật; engineer quản trị, witness/
    // instructor xem, trainee chỉ pack đã bật (ép ở server).
    requires: { roles: ['engineer', 'witness', 'instructor', 'trainee'] },
    menuPath: projectMenu('libraries'),
    commands: [
      {
        id: 'libraries.open',
        title: i18nText('libraries.command.open'),
        keywords: ['libraries', 'thu vien', 'pack', 'library manager', 'cai pack', 'nang cap pack'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/libraries`);
        },
      },
    ],
    routes: [
      {
        path: '/p/:p/libraries',
        title: i18nText('libraries.title'),
        load: new LazyLoader(() => import('../views/LibrariesView.js')),
      },
    ],
  },
  {
    id: 'twin',
    title: i18nText('module.twin'),
    icon: 'twin',
    group: 'control',
    order: 120,
    // P6.6.1+P6.6.2: twin read-only + mapping editor + scene nhiều
    // model + behaviors thật; mọi vai xem (server lọc internal khỏi
    // DTO cho witness/trainee), chỉ engineer sửa mapping/twin.yaml.
    requires: { roles: ['engineer', 'witness', 'instructor', 'trainee'] },
    menuPath: projectMenu('twin/viewer'),
    commands: [
      {
        id: 'twin.open',
        title: i18nText('twin.command.open'),
        keywords: ['twin', '3d', 'mo hinh 3d', 'digital twin', 'glb', 'quan sat 3d'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/twin/viewer`);
        },
      },
    ],
    routes: [
      {
        path: '/p/:p/twin/viewer',
        title: i18nText('twin.title'),
        load: new LazyLoader(() => import('../views/TwinView.js')),
      },
      {
        path: '/p/:p/twin/mapping',
        title: i18nText('twin.mapping.title'),
        load: new LazyLoader(() => import('../views/TwinView.js')),
      },
      {
        path: '/p/:p/twin/behaviors',
        title: i18nText('twin.behaviors.title'),
        load: new LazyLoader(() => import('../views/TwinView.js')),
      },
      ph('/p/:p/twin/*', 'module.twin', 'M6.6', 'shell.next.twin'),
    ],
  },
  {
    id: 'train',
    title: i18nText('module.train'),
    icon: 'train',
    group: 'training',
    order: 130,
    // P6.4.6: panel training engine; witness xem, trainee chỉ phiên mình
    // (ép ở server). Instructor/trainee đầy đủ P6.4.7.
    requires: { roles: ['engineer', 'witness', 'instructor', 'trainee'] },
    menuPath: projectMenu('training'),
    commands: [
      {
        id: 'training.open',
        title: i18nText('training.command.open'),
        keywords: ['training', 'huan luyen', 'scenario', 'kich ban', 'scoring', 'cham diem', 'trainee', 'instructor'],
        run: (ctx) => {
          if (ctx.projectId !== null) ctx.navigate(`/p/${ctx.projectId}/training`);
        },
      },
    ],
    routes: [
      {
        path: '/p/:p/training',
        title: i18nText('training.title'),
        load: new LazyLoader(() => import('../views/TrainingView.js')),
      },
      ph('/train/instructor/:session', 'module.train', 'P6.4.7', 'shell.next.train'),
      ph('/train/trainee/:session', 'module.train', 'P6.4.7', 'shell.next.train'),
    ],
  },
  {
    id: 'env',
    title: i18nText('module.env'),
    icon: 'env',
    group: 'system',
    order: 140,
    requires: { roles: VIEW_DATA },
    menuPath: () => '/env',
    routes: [ph('/env', 'module.env', 'P6.5.6', 'shell.next.env')],
  },
  {
    id: 'settings',
    title: i18nText('module.settings'),
    icon: 'settings',
    group: 'system',
    order: 150,
    requires: { roles: ENGINEER },
    menuPath: () => '/settings',
    routes: [ph('/settings', 'module.settings', 'P6.5.6', 'shell.next.settings')],
  },
  {
    id: 'legacy',
    title: i18nText('module.legacy'),
    icon: 'legacy',
    group: 'system',
    order: 160,
    menuPath: () => '/legacy/tags',
    routes: [
      // View cũ mount nguyên vẹn (LegacyApp) — route khai ở đây để menu/
      // palette biết đường; App.tsx nhận diện /legacy/* trước shell.
      ph('/legacy/:view', 'module.legacy', 'P6.0.5', 'shell.next.projects'),
    ],
  },
  {
    id: 'help',
    title: i18nText('module.help'),
    icon: 'help',
    group: 'system',
    order: 170,
    menuPath: () => '/help',
    routes: [
      {
        path: '/help',
        title: i18nText('module.help'),
        load: new LazyLoader(() => import('../help/HelpView.js')),
      },
    ],
  },
];

/** Registry module dùng chung của khung (đăng ký một lần lúc khởi động). */
export function createModuleRegistry(): ModuleRegistry {
  const registry = new ModuleRegistry();
  for (const mod of MODULES) registry.registerModule(mod);
  return registry;
}

/**
 * Vendor hiện có đăng ký làm mẫu (M10+ thêm hãng khác cùng cách này).
 * Chỉ khai năng lực đã có thật trong sản phẩm M0–M5.
 */
export function createVendorRegistry(): VendorRegistry {
  const registry = new VendorRegistry();
  registry.registerVendor({
    id: 'siemens',
    title: i18nText('vendor.siemens'),
    importers: [{ id: 'simaticml', title: i18nText('vendor.siemens.importer.simaticml') }],
    adapters: [
      { id: 'plcsim-advanced', title: i18nText('vendor.siemens.adapter.plcsim') },
      { id: 's7', title: i18nText('vendor.siemens.adapter.s7') },
    ],
    languages: [
      { id: 'scl', title: i18nText('vendor.siemens.language.scl') },
      { id: 'lad', title: i18nText('vendor.siemens.language.lad') },
    ],
  });
  return registry;
}
