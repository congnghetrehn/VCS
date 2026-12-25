// Dashboard summary — @vcs/server (M6 §6.2, P6.0.5): đếm thật từ file
// định nghĩa trên đĩa + DB kết quả (nếu có) + git (nếu có). Baseline/FAT
// là placeholder M6.3: chỉ hiện số đếm thật trong DB (thường 0), không
// bịa % sẵn sàng. Percent chỉ xuất hiện khi có mẫu số thật.

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { parse as parseYaml } from 'yaml';
import type {
  AuditEntry,
  DashboardStage,
  DashboardSummary,
  Diagnostic,
  JobSummary,
  ProjectSummary,
} from '@vcs/schemas';
import { openSqlDriver } from '@vcs/store';
import { ConsistencyService } from './consistency-service.js';
import { DesignReviewService } from './design-review-service.js';

const WALK_CAP = 20_000;

function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function readYaml(path: string): unknown {
  try {
    return parseYaml(readFileSync(path, 'utf8')) as unknown;
  } catch {
    return undefined;
  }
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

/** Đếm file dưới dir theo hậu tố (đệ quy, bỏ .vcs/node_modules/.git, có trần). */
export function countFiles(dir: string, suffixes: readonly string[]): number {
  if (!isDir(dir)) return 0;
  let count = 0;
  let seen = 0;
  const walk = (d: string): void => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      if (seen >= WALK_CAP) return;
      seen += 1;
      if (entry.isDirectory()) {
        if (entry.name === '.vcs' || entry.name === 'node_modules' || entry.name === '.git') {
          continue;
        }
        walk(join(d, entry.name));
      } else if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        if (suffixes.some((s) => lower.endsWith(s))) count += 1;
      }
    }
  };
  walk(dir);
  return count;
}

function insideDir(root: string, rel: string): string | null {
  const abs = resolve(root, rel);
  return abs === root || abs.startsWith(root + sep) ? abs : null;
}

export interface DashboardCounts {
  tags: number;
  tagsAssignedEquipment: number;
  equipment: number;
  controllers: number;
  plcFiles: number;
  testFiles: number;
  hmiScreens: number;
  ioFiles: number;
  commsGateways: number;
}

/** Đếm định nghĩa trên đĩa (thuần đọc, dự án invalid vẫn đếm được phần đọc được). */
export function countProjectDefinitions(dir: string): DashboardCounts {
  const root = resolve(dir);
  const project = asRecord(readYaml(join(root, 'vcs.project.yaml')));
  const files = asRecord(project?.['files']);
  const tagsRel = typeof files?.['tags'] === 'string' ? files['tags'] : 'tags/tags.yaml';
  const plantRel = typeof files?.['plant'] === 'string' ? files['plant'] : 'plant/equipment.yaml';
  const commsRel = typeof files?.['comms'] === 'string' ? files['comms'] : 'comms/comms.yaml';
  const hmiRel = typeof files?.['hmi'] === 'string' ? files['hmi'] : 'hmi/';

  let tags = 0;
  let tagsAssignedEquipment = 0;
  const tagsPath = insideDir(root, tagsRel);
  const tagsDoc = tagsPath === null ? null : asRecord(readYaml(tagsPath));
  if (Array.isArray(tagsDoc?.['tags'])) {
    tags = tagsDoc['tags'].length;
    for (const t of tagsDoc['tags']) {
      const rec = asRecord(t);
      if (typeof rec?.['equipment'] === 'string' && rec['equipment'] !== '') {
        tagsAssignedEquipment += 1;
      }
    }
  }

  let equipment = 0;
  const plantPath = insideDir(root, plantRel);
  const plantDoc = plantPath === null ? undefined : readYaml(plantPath);
  if (Array.isArray(plantDoc)) equipment = plantDoc.length;
  else {
    const rec = asRecord(plantDoc);
    if (Array.isArray(rec?.['equipment'])) equipment = rec['equipment'].length;
  }

  const controllers = Array.isArray(project?.['controllers'])
    ? project['controllers'].length
    : 0;

  let commsGateways = 0;
  const commsPath = insideDir(root, commsRel);
  const commsDoc = commsPath === null ? null : asRecord(readYaml(commsPath));
  if (commsDoc !== null) {
    for (const key of ['gateways', 'modbusServers', 'opcuaServers', 'adapters', 'servers']) {
      if (Array.isArray(commsDoc[key])) commsGateways += commsDoc[key].length;
    }
  }

  const hmiPath = insideDir(root, hmiRel);
  return {
    tags,
    tagsAssignedEquipment,
    equipment,
    controllers,
    plcFiles: countFiles(join(root, 'plc'), ['.scl']),
    testFiles: countFiles(join(root, 'tests'), ['.test.yaml', '.test.yml']),
    hmiScreens: hmiPath === null ? 0 : countFiles(join(hmiPath, 'screens'), ['.json']),
    ioFiles: countFiles(join(root, 'io'), ['.csv', '.xlsx', '.xls', '.yaml', '.yml']),
    commsGateways,
  };
}

export interface DbCounts {
  baselines: number;
  fatSessions: number;
  punchOpen: number;
}

/** Đếm baseline/FAT/punch thật trong DB kết quả; chưa có DB → 0 (không tạo .vcs). */
export function countProjectResults(dir: string): DbCounts {
  const dbPath = join(dir, '.vcs', 'vcs.db');
  if (!existsSync(dbPath)) return { baselines: 0, fatSessions: 0, punchOpen: 0 };
  const driver = openSqlDriver(dbPath);
  try {
    driver.pragma('query_only', 'ON');
    const count = (table: string, where = ''): number => {
      const exists = driver
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?")
        .get(table);
      if (exists === undefined) return 0;
      const row = driver.prepare(`SELECT COUNT(*) AS n FROM ${table} ${where}`).get() as {
        n: number;
      };
      return row.n;
    };
    return {
      baselines: count('baselines'),
      fatSessions: count('fat_sessions'),
      punchOpen: count('punch_items', "WHERE status NOT IN ('closed','done')"),
    };
  } catch {
    // DB hỏng/khóa: dashboard vẫn hiện phần đếm file; problems của dự án
    // mở (nếu có) đã lộ lỗi store ở nơi khác, không nuốt thành số giả ở đây
    // ngoài 0 của placeholder M6.3.
    return { baselines: 0, fatSessions: 0, punchOpen: 0 };
  } finally {
    driver.close();
  }
}

/** Audit/jobs gần nhất đọc thẳng DB (dự án chưa mở); chưa có DB → rỗng, không tạo .vcs. */
export function readRecentActivity(dir: string): {
  recentAudit: AuditEntry[];
  recentJobs: JobSummary[];
} {
  const dbPath = join(dir, '.vcs', 'vcs.db');
  if (!existsSync(dbPath)) return { recentAudit: [], recentJobs: [] };
  const driver = openSqlDriver(dbPath);
  try {
    driver.pragma('query_only', 'ON');
    const has = (table: string): boolean =>
      driver.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table) !==
      undefined;
    const recentAudit: AuditEntry[] = [];
    if (has('audit_log')) {
      const rows = driver
        .prepare('SELECT id,at,actor,role,action,entity,detail_json FROM audit_log ORDER BY id DESC LIMIT 5')
        .all() as Array<Record<string, unknown>>;
      for (const r of rows) {
        let detail: Record<string, unknown> | undefined;
        if (typeof r['detail_json'] === 'string') {
          try {
            const parsed = JSON.parse(r['detail_json']) as unknown;
            if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
              detail = parsed as Record<string, unknown>;
            }
          } catch {
            detail = undefined;
          }
        }
        recentAudit.push({
          id: Number(r['id']),
          at: String(r['at']),
          actor: String(r['actor']),
          role: r['role'] as AuditEntry['role'],
          action: String(r['action']),
          entity: String(r['entity']),
          ...(detail !== undefined ? { detail } : {}),
        });
      }
    }
    const recentJobs: JobSummary[] = [];
    if (has('jobs')) {
      const rows = driver
        .prepare(
          'SELECT id,kind,lane,state,progress,actor,role,created_at,started_at,ended_at,log_artifact,result_artifact FROM jobs ORDER BY created_at DESC LIMIT 5',
        )
        .all() as Array<Record<string, unknown>>;
      for (const r of rows) {
        recentJobs.push({
          id: String(r['id']),
          kind: String(r['kind']),
          lane: r['lane'] as JobSummary['lane'],
          state: r['state'] as JobSummary['state'],
          progress: Number(r['progress']),
          ...(typeof r['actor'] === 'string' ? { actor: r['actor'] } : {}),
          ...(typeof r['role'] === 'string' ? { role: r['role'] as JobSummary['role'] } : {}),
          createdAt: String(r['created_at']),
          ...(typeof r['started_at'] === 'string' ? { startedAt: r['started_at'] } : {}),
          ...(typeof r['ended_at'] === 'string' ? { endedAt: r['ended_at'] } : {}),
          ...(typeof r['log_artifact'] === 'string' ? { logArtifact: r['log_artifact'] } : {}),
          ...(typeof r['result_artifact'] === 'string'
            ? { resultArtifact: r['result_artifact'] }
            : {}),
        });
      }
    }
    return { recentAudit, recentJobs };
  } catch {
    return { recentAudit: [], recentJobs: [] };
  } finally {
    driver.close();
  }
}

function gitInfo(dir: string): DashboardSummary['git'] {
  if (!existsSync(join(dir, '.git'))) return null;
  const run = (args: string[]): string | null => {
    try {
      return execFileSync('git', ['-C', dir, ...args], {
        encoding: 'utf8',
        timeout: 2_000,
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {
      return null;
    }
  };
  const branch = run(['rev-parse', '--abbrev-ref', 'HEAD']);
  const status = run(['status', '--porcelain']);
  const last = run(['log', '-1', '--format=%h %s']);
  if (branch === null && status === null && last === null) return null;
  return {
    branch: branch === '' ? null : branch,
    dirty: status !== null && status !== '',
    lastCommit: last === '' ? null : last,
    commitUi: 'deferred',
  };
}

export interface DashboardInput {
  project: ProjectSummary;
  dir: string;
  open: boolean;
  /** Problems lúc nạp của session đang mở; dự án chưa mở dùng diagnostics của summary. */
  problems?: readonly Diagnostic[];
  recentAudit?: readonly AuditEntry[];
  recentJobs?: readonly JobSummary[];
}

export function buildDashboardSummary(input: DashboardInput): DashboardSummary {
  const defs = countProjectDefinitions(input.dir);
  const db = countProjectResults(input.dir);
  const problems = input.problems ?? input.project.diagnostics ?? [];
  const problemsError = problems.filter((d) => d.severity === 'error').length;
  const problemsWarning = problems.filter((d) => d.severity === 'warning').length;
  // Đếm CON-* thật từ đĩa (P6.1.3): Problems của session đang mở đã gồm
  // CON, dự án chưa mở thì tính trực tiếp A/B/C/F tại đây.
  let consistencyError = 0;
  let consistencyWarning = 0;
  try {
    const summary = new ConsistencyService(input.dir).report().summary;
    consistencyError = summary.errors;
    consistencyWarning = summary.warnings;
  } catch {
    // Dự án hỏng nặng: phần đếm file vẫn hiện; lỗi nạp dự án đã lộ ở
    // problems/diagnostics, không bịa số CON.
    consistencyError = 0;
    consistencyWarning = 0;
  }
  // Đếm DR-* đang mở thật từ đĩa (P6.1.5): accepted không tính.
  let designReviewOpen = 0;
  let designReviewError = 0;
  let designReviewWarning = 0;
  try {
    const summary = new DesignReviewService(input.dir).report().summary;
    designReviewOpen = summary.open;
    designReviewError = summary.errors;
    designReviewWarning = summary.warnings;
  } catch {
    designReviewOpen = 0;
    designReviewError = 0;
    designReviewWarning = 0;
  }
  const id = input.project.id;

  const stages: DashboardStage[] = [
    {
      id: 'data',
      status: defs.tags > 0 ? 'done' : 'todo',
      counts: { tags: defs.tags, ioFiles: defs.ioFiles, consistencyError, consistencyWarning, designReviewOpen, designReviewError, designReviewWarning },
    },
    {
      id: 'model',
      status:
        defs.equipment > 0 && defs.tagsAssignedEquipment >= defs.tags && defs.tags > 0
          ? 'done'
          : defs.equipment > 0 || defs.tagsAssignedEquipment > 0
            ? 'partial'
            : 'todo',
      counts: {
        equipment: defs.equipment,
        tagsAssignedEquipment: defs.tagsAssignedEquipment,
        tags: defs.tags,
      },
      ...(defs.tags > 0
        ? { percent: Math.round((defs.tagsAssignedEquipment / defs.tags) * 100) }
        : {}),
    },
    {
      id: 'controller',
      status: defs.controllers > 0 ? 'done' : 'todo',
      counts: { controllers: defs.controllers, plcFiles: defs.plcFiles, commsGateways: defs.commsGateways },
    },
    {
      id: 'run',
      status: input.open ? 'partial' : 'todo',
      counts: { hmiScreens: defs.hmiScreens },
      phase: 'M6.2',
    },
    {
      id: 'verify',
      status: defs.testFiles > 0 ? 'partial' : 'todo',
      counts: { testFiles: defs.testFiles },
      phase: 'M6.3',
    },
    {
      id: 'baseline-fat',
      status: db.baselines > 0 || db.fatSessions > 0 ? 'partial' : 'todo',
      counts: { baselines: db.baselines, fatSessions: db.fatSessions, punchOpen: db.punchOpen },
      phase: 'M6.3',
    },
  ];

  const activity =
    input.recentAudit === undefined || input.recentJobs === undefined
      ? readRecentActivity(input.dir)
      : { recentAudit: [], recentJobs: [] };
  const todos: DashboardSummary['todos'] = [];
  if (input.project.status === 'invalid') {
    todos.push({ code: 'project-invalid', count: problemsError, route: `/p/${id}/dashboard` });
  }
  if (defs.tags === 0) todos.push({ code: 'no-tags', route: `/p/${id}/data/sources` });
  const unassigned = defs.tags - defs.tagsAssignedEquipment;
  if (unassigned > 0) {
    todos.push({ code: 'tags-unassigned', count: unassigned, route: `/p/${id}/data/io` });
  }
  if (defs.equipment === 0 && defs.tags > 0) {
    todos.push({ code: 'no-equipment', route: `/p/${id}/model/equipment` });
  }
  if (defs.controllers === 0) {
    todos.push({ code: 'no-controller', route: `/p/${id}/controller/code` });
  }
  if (defs.testFiles === 0) todos.push({ code: 'no-tests', route: `/p/${id}/verify/tests` });
  if (problemsError > 0 && input.project.status !== 'invalid') {
    todos.push({ code: 'problems-error', count: problemsError, route: `/p/${id}/dashboard` });
  }
  if (consistencyError > 0) {
    todos.push({ code: 'consistency-error', count: consistencyError, route: `/p/${id}/data/consistency` });
  }
  if (designReviewOpen > 0) {
    todos.push({ code: 'design-review-open', count: designReviewOpen, route: `/p/${id}/data/design-review` });
  }

  return {
    project: input.project,
    open: input.open,
    stages,
    counts: { ...defs, problemsError, problemsWarning, consistencyError, consistencyWarning, designReviewOpen, designReviewError, designReviewWarning, ...db },
    todos,
    recentAudit: [...(input.recentAudit ?? activity.recentAudit)],
    recentJobs: [...(input.recentJobs ?? activity.recentJobs)],
    git: gitInfo(input.dir),
  };
}
