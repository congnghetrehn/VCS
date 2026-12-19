// WorkspaceService — @vcs/server (M6 §3.2/§6, P6.0.3 Q1/Q2/Q3=A).
// Nhận diện workspace (nhiều dự án, một cấp thư mục con) vs project
// (serve trực tiếp một dự án — workspace ngầm một dự án), đọc/ghi
// workspace.yaml (auth P6.0.2 + chỉ mục pinned/archived/lastOpened,
// ghi atomic, giữ nguyên auth.tokens + field lạ), list/create/
// duplicate/archive. KHÔNG hard-delete (Q2=A: chỉ archive đảo ngược),
// KHÔNG zip (Q3=A: hoãn P6.0.5). Thuần fs, không nối session ở đây.

import { randomUUID } from 'node:crypto';
import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  AUTH_CATALOG,
  PJ_CATALOG,
  WA_CATALOG,
  diag,
  projectIdSchema,
  projectSchema,
  workspaceConfigSchema,
  type CreateProjectBody,
  type Diagnostic,
  type ProjectSummary,
  type Role,
  type WorkspaceConfig,
  type WorkspaceKind,
} from '@vcs/schemas';

export class WorkspaceError extends Error {
  readonly diagnostic: Diagnostic;
  readonly status: number;
  constructor(code: string, status: number, message: string) {
    super(`${code}: ${message}`);
    this.name = 'WorkspaceError';
    this.status = status;
    const hint =
      PJ_CATALOG.get(code)?.hint ?? AUTH_CATALOG.get(code)?.hint ?? WA_CATALOG.get(code)?.hint;
    this.diagnostic = diag(code, 'error', message, undefined, hint);
  }
}

const PROJECT_FILE = 'vcs.project.yaml';
const WORKSPACE_FILE = 'workspace.yaml';
/** Thư mục scaffold tối thiểu khi tạo dự án (whitelist FileService). */
export const SCAFFOLD_DIRS = ['tags', 'plant', 'plc', 'tests', 'hmi', 'io', 'comms'] as const;

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** Id dự án ngầm khi serve project trực tiếp: tên thư mục, slug hóa nếu cần. */
export function implicitProjectId(root: string): string {
  const base = basename(resolve(root));
  if (projectIdSchema.safeParse(base).success) return base;
  const slug = base.replace(/[^A-Za-z0-9._-]/g, '-').replace(/\.{2,}/g, '-');
  const trimmed = slug.replace(/^[^A-Za-z0-9]+/, '');
  return trimmed === '' ? 'project' : trimmed.slice(0, 100);
}

interface RawConfig {
  /** Đối tượng YAML thô (giữ field lạ khi ghi lại). */
  raw: Record<string, unknown>;
  parsed: WorkspaceConfig;
}

function parseConfigText(path: string, text: string): RawConfig {
  let raw: unknown;
  try {
    raw = parseYaml(text) as unknown;
  } catch (err) {
    throw new WorkspaceError(
      'PJ-E009',
      500,
      `'${path}' sai cú pháp YAML: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const obj: Record<string, unknown> =
    typeof raw === 'object' && raw !== null && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  if (raw !== null && raw !== undefined && obj !== raw) {
    throw new WorkspaceError('PJ-E009', 500, `'${path}' phải là một mapping YAML`);
  }
  const checked = workspaceConfigSchema.safeParse(obj);
  if (!checked.success) {
    const issues = checked.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    // Lỗi phần auth giữ mã AUTH-E004 như P6.0.2; phần chỉ mục là PJ-E009.
    const authIssue = checked.error.issues.some((i) => i.path[0] === 'auth');
    throw new WorkspaceError(
      authIssue ? 'AUTH-E004' : 'PJ-E009',
      500,
      `'${path}' sai schema workspace: ${issues}`,
    );
  }
  return { raw: obj, parsed: checked.data };
}

export interface WorkspaceListOptions {
  includeArchived?: boolean;
  /** Id dự án đang mở (đánh dấu open trong summary). */
  openId?: string | null;
}

export class WorkspaceService {
  readonly root: string;
  readonly kind: WorkspaceKind;
  /** Tên hiển thị gốc (tên thư mục, không lộ đường tuyệt đối). */
  readonly name: string;
  /** Id dự án ngầm khi kind='project'. */
  readonly implicitId: string | undefined;
  #config: RawConfig;

  constructor(root: string) {
    this.root = resolve(root);
    if (!isDir(this.root)) {
      throw new WorkspaceError('PJ-E004', 404, `thư mục '${root}' không tồn tại`);
    }
    this.name = basename(this.root);
    const hasProject = isFile(join(this.root, PROJECT_FILE));
    if (hasProject) {
      // Cả vcs.project.yaml lẫn workspace.yaml → ưu tiên project (P6.0.2).
      this.kind = 'project';
      this.implicitId = implicitProjectId(this.root);
      this.#config = this.#readConfigIfExists() ?? {
        raw: { schemaVersion: 1 },
        parsed: { schemaVersion: 1 },
      };
      return;
    }
    this.kind = 'workspace';
    this.implicitId = undefined;
    const existing = this.#readConfigIfExists();
    if (existing !== undefined) {
      this.#config = existing;
    } else {
      // Workspace (có dự án con) hoặc thư mục trống/không nhận diện được:
      // tạo workspace.yaml tối thiểu — lộ rõ qua banner, không im lặng.
      this.#config = {
        raw: { schemaVersion: 1, projects: {} },
        parsed: { schemaVersion: 1, projects: {} },
      };
      this.#writeConfig();
    }
  }

  #configPath(): string {
    return join(this.root, WORKSPACE_FILE);
  }

  #readConfigIfExists(): RawConfig | undefined {
    const path = this.#configPath();
    if (!isFile(path)) return undefined;
    return parseConfigText(path, readFileSync(path, 'utf8'));
  }

  /** Đọc lại config từ đĩa (thay đổi ngoài tiến trình được thấy). */
  reloadConfig(): WorkspaceConfig {
    const fresh = this.#readConfigIfExists();
    if (fresh !== undefined) this.#config = fresh;
    return this.#config.parsed;
  }

  get config(): WorkspaceConfig {
    return this.#config.parsed;
  }

  /**
   * Băm token vai trò: workspace → workspace.yaml của workspace;
   * project → cạnh project, không có thì thư mục cha (như P6.0.2).
   */
  tokenHashes(): { [K in Role]?: string | undefined } {
    if (this.kind === 'workspace') {
      return this.reloadConfig().auth?.tokens ?? {};
    }
    if (isFile(this.#configPath())) {
      return this.reloadConfig().auth?.tokens ?? {};
    }
    const parentPath = join(dirname(this.root), WORKSPACE_FILE);
    if (isFile(parentPath)) {
      return parseConfigText(parentPath, readFileSync(parentPath, 'utf8')).parsed.auth?.tokens ?? {};
    }
    return {};
  }

  /** Ghi workspace.yaml atomic temp→fsync→rename, giữ auth + field lạ. */
  #writeConfig(): void {
    const checked = workspaceConfigSchema.safeParse(this.#config.raw);
    if (!checked.success) {
      throw new WorkspaceError(
        'PJ-E009',
        500,
        `workspace.yaml sắp ghi sai schema: ${checked.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      );
    }
    this.#config.parsed = checked.data;
    const path = this.#configPath();
    const tmp = join(this.root, `.workspace.yaml.tmp-${String(process.pid)}-${randomUUID()}`);
    const fd = openSync(tmp, 'w');
    try {
      writeFileSync(fd, stringifyYaml(this.#config.raw), 'utf8');
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, path);
  }

  #mutateIndex(fn: (raw: Record<string, unknown>) => void): void {
    this.reloadConfig();
    fn(this.#config.raw);
    this.#writeConfig();
  }

  #indexOf(id: string): { pinned: boolean; archived: boolean; lastOpenedAt?: string } {
    const entry = this.#config.parsed.projects?.[id];
    return {
      pinned: entry?.pinned ?? false,
      archived: entry?.archived ?? false,
      ...(entry?.lastOpenedAt !== undefined ? { lastOpenedAt: entry.lastOpenedAt } : {}),
    };
  }

  get lastOpenedProjectId(): string | undefined {
    return this.reloadConfig().lastOpenedProjectId;
  }

  /** Kiểm id + realpath nằm trong root; trả thư mục dự án tuyệt đối. */
  resolveProjectDir(id: string): string {
    if (!projectIdSchema.safeParse(id).success) {
      throw new WorkspaceError('PJ-E006', 400, `id dự án '${id}' không hợp lệ`);
    }
    if (this.kind === 'project') {
      if (id !== this.implicitId) {
        throw new WorkspaceError(
          'PJ-E008',
          409,
          `đang serve trực tiếp dự án '${this.implicitId ?? ''}' — không mở dự án '${id}' qua workspace API`,
        );
      }
      return this.root;
    }
    const dir = join(this.root, id);
    if (!existsSync(dir)) {
      throw new WorkspaceError('PJ-E004', 404, `dự án '${id}' không tồn tại trong workspace`);
    }
    const rootReal = realpathSync(this.root);
    const dirReal = realpathSync(dir);
    if (dirReal !== rootReal && !dirReal.startsWith(rootReal + sep)) {
      throw new WorkspaceError(
        'PJ-E006',
        400,
        `dự án '${id}' là symlink thoát khỏi gốc workspace — bị từ chối`,
      );
    }
    if (!isDir(dir) || !isFile(join(dir, PROJECT_FILE))) {
      throw new WorkspaceError('PJ-E004', 404, `dự án '${id}' không có ${PROJECT_FILE}`);
    }
    return dir;
  }

  #summaryFor(id: string, dir: string, openId: string | null | undefined): ProjectSummary {
    const index = this.#indexOf(id);
    const projectPath = join(dir, PROJECT_FILE);
    let name = id;
    let language: 'vi' | 'en' | undefined;
    let status: 'ok' | 'invalid' = 'ok';
    const diagnostics: Diagnostic[] = [];
    let modifiedAt: string | undefined;
    try {
      modifiedAt = statSync(projectPath).mtime.toISOString();
      const raw = parseYaml(readFileSync(projectPath, 'utf8')) as unknown;
      if (typeof raw === 'object' && raw !== null) {
        const rec = raw as Record<string, unknown>;
        if (typeof rec['name'] === 'string' && rec['name'] !== '') name = rec['name'];
        if (rec['language'] === 'vi' || rec['language'] === 'en') language = rec['language'];
      }
      const checked = projectSchema.safeParse(raw);
      if (!checked.success) {
        status = 'invalid';
        diagnostics.push(
          diag(
            'PRJ-E003',
            'error',
            `dự án '${id}' vi phạm schema vcs.project.yaml: ${checked.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
            { file: PROJECT_FILE },
          ),
        );
      } else {
        name = checked.data.name;
        language = checked.data.language;
      }
    } catch (err) {
      status = 'invalid';
      diagnostics.push(
        diag(
          'PRJ-E002',
          'error',
          `dự án '${id}' không đọc/parse được ${PROJECT_FILE}: ${err instanceof Error ? err.message : String(err)}`,
          { file: PROJECT_FILE },
        ),
      );
    }
    return {
      id,
      name,
      ...(language !== undefined ? { language } : {}),
      status,
      ...(diagnostics.length > 0 ? { diagnostics } : {}),
      pinned: index.pinned,
      archived: index.archived,
      ...(index.lastOpenedAt !== undefined ? { lastOpenedAt: index.lastOpenedAt } : {}),
      ...(modifiedAt !== undefined ? { modifiedAt } : {}),
      open: openId === id,
    };
  }

  /**
   * Danh sách dự án + metadata. Không mở store (không tạo .vcs/ chỉ vì
   * liệt kê); dự án invalid/symlink thoát root là entry lỗi, không sập list.
   */
  list(opts?: WorkspaceListOptions): ProjectSummary[] {
    this.reloadConfig();
    const openId = opts?.openId ?? null;
    if (this.kind === 'project') {
      const id = this.implicitId as string;
      return [this.#summaryFor(id, this.root, openId)];
    }
    const rootReal = realpathSync(this.root);
    const out: ProjectSummary[] = [];
    for (const entry of readdirSync(this.root, { withFileTypes: true })) {
      const id = entry.name;
      if (!projectIdSchema.safeParse(id).success) continue;
      const dir = join(this.root, id);
      if (!isDir(dir) || !isFile(join(dir, PROJECT_FILE))) continue;
      const dirReal = realpathSync(dir);
      if (dirReal !== rootReal && !dirReal.startsWith(rootReal + sep)) {
        const index = this.#indexOf(id);
        out.push({
          id,
          name: id,
          status: 'invalid',
          diagnostics: [
            diag(
              'PJ-E006',
              'error',
              `dự án '${id}' là symlink thoát khỏi gốc workspace — bị từ chối`,
              undefined,
              PJ_CATALOG.get('PJ-E006')?.hint,
            ),
          ],
          pinned: index.pinned,
          archived: index.archived,
          open: openId === id,
        });
        continue;
      }
      out.push(this.#summaryFor(id, dir, openId));
    }
    out.sort((a, b) =>
      a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : a.id.localeCompare(b.id),
    );
    return opts?.includeArchived === true ? out : out.filter((p) => !p.archived);
  }

  get(id: string, openId?: string | null): ProjectSummary {
    const dir = this.resolveProjectDir(id);
    this.reloadConfig();
    return this.#summaryFor(id, dir, openId ?? null);
  }

  isArchived(id: string): boolean {
    this.reloadConfig();
    return this.#indexOf(id).archived;
  }

  #assertWorkspaceMutable(op: string): void {
    if (this.kind === 'project') {
      throw new WorkspaceError(
        'PJ-E008',
        409,
        `${op} không dùng được khi serve trực tiếp một dự án — serve thư mục workspace để quản lý nhiều dự án`,
      );
    }
  }

  /** Tạo dự án scaffold tối thiểu; id trùng/thư mục có sẵn → PJ-E010. */
  create(input: CreateProjectBody): ProjectSummary {
    this.#assertWorkspaceMutable('tạo dự án');
    if (!projectIdSchema.safeParse(input.id).success) {
      throw new WorkspaceError('PJ-E006', 400, `id dự án '${input.id}' không hợp lệ`);
    }
    const plcScanMs = input.plcScanMs ?? input.stepMs;
    if (plcScanMs < input.stepMs) {
      throw new WorkspaceError(
        'WA-E001',
        400,
        `plcScanMs (${String(plcScanMs)}) phải ≥ stepMs (${String(input.stepMs)})`,
      );
    }
    const dir = join(this.root, input.id);
    if (existsSync(dir)) {
      throw new WorkspaceError('PJ-E010', 409, `dự án/thư mục '${input.id}' đã tồn tại — không ghi đè`);
    }
    mkdirSync(dir);
    try {
      for (const sub of SCAFFOLD_DIRS) mkdirSync(join(dir, sub));
      const controllers =
        input.controller === 'demo-loopback'
          ? [
              {
                id: 'PLC1',
                mode: 'builtin',
                vendor: 'demo',
                model: 'loopback',
                config: { loopback: [{ in: 'BTN_START', out: 'LAMP_RUN' }] },
              },
            ]
          : [];
      writeFileSync(
        join(dir, PROJECT_FILE),
        stringifyYaml({
          schemaVersion: 1,
          name: input.name,
          language: input.language,
          seed: input.seed,
          simulation: { stepMs: input.stepMs, plcScanMs },
          controllers,
        }),
        'utf8',
      );
      writeFileSync(
        join(dir, 'tags', 'tags.yaml'),
        input.controller === 'demo-loopback'
          ? stringifyYaml({
              tags: [
                {
                  name: 'BTN_START',
                  type: 'Bool',
                  area: 'I',
                  address: '%I0.0',
                  controller: 'PLC1',
                  signal: { kind: 'DI' },
                },
                {
                  name: 'LAMP_RUN',
                  type: 'Bool',
                  area: 'Q',
                  address: '%Q0.0',
                  controller: 'PLC1',
                  signal: { kind: 'DO' },
                },
              ],
            })
          : 'tags: []\n',
        'utf8',
      );
    } catch (err) {
      // Chỉ xóa thư mục scaffold do chính lần tạo này sinh ra.
      rmSync(dir, { recursive: true, force: true });
      throw err;
    }
    this.#mutateIndex((raw) => {
      const projects = (raw['projects'] ??= {}) as Record<string, unknown>;
      projects[input.id] ??= {};
    });
    return this.get(input.id);
  }

  /**
   * Nhân bản cây định nghĩa, loại trừ .vcs/ (kết quả/FAT/chữ ký không
   * nhân bản) và fixtures-real/; symlink bị bỏ qua (không theo ra ngoài).
   */
  duplicate(sourceId: string, newId: string): ProjectSummary {
    this.#assertWorkspaceMutable('nhân bản dự án');
    if (!projectIdSchema.safeParse(newId).success) {
      throw new WorkspaceError('PJ-E006', 400, `id dự án mới '${newId}' không hợp lệ`);
    }
    const sourceDir = this.resolveProjectDir(sourceId);
    const destDir = join(this.root, newId);
    if (existsSync(destDir)) {
      throw new WorkspaceError('PJ-E010', 409, `dự án/thư mục '${newId}' đã tồn tại — không ghi đè`);
    }
    cpSync(sourceDir, destDir, {
      recursive: true,
      dereference: false,
      filter: (src) => {
        const rel = src.slice(sourceDir.length).split(sep).filter(Boolean);
        if (rel.includes('.vcs') || rel.includes('fixtures-real')) return false;
        try {
          return !lstatSync(src).isSymbolicLink();
        } catch {
          return false;
        }
      },
    });
    // cpSync với dereference:false vẫn copy symlink thành symlink; xóa mọi
    // symlink trong bản sao để không trỏ ra ngoài workspace.
    const stripSymlinks = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isSymbolicLink()) rmSync(path, { force: true });
        else if (entry.isDirectory()) stripSymlinks(path);
      }
    };
    stripSymlinks(destDir);
    this.#mutateIndex((raw) => {
      const projects = (raw['projects'] ??= {}) as Record<string, unknown>;
      projects[newId] ??= {};
    });
    return this.get(newId);
  }

  archive(id: string, openId?: string | null): ProjectSummary {
    this.#assertWorkspaceMutable('lưu trữ dự án');
    this.resolveProjectDir(id);
    if (openId === id) {
      throw new WorkspaceError(
        'PJ-E007',
        409,
        `dự án '${id}' đang mở — đóng dự án trước khi lưu trữ`,
      );
    }
    this.#setArchived(id, true);
    return this.get(id, openId);
  }

  unarchive(id: string, openId?: string | null): ProjectSummary {
    this.#assertWorkspaceMutable('bỏ lưu trữ dự án');
    this.resolveProjectDir(id);
    this.#setArchived(id, false);
    return this.get(id, openId);
  }

  #setArchived(id: string, archived: boolean): void {
    this.#mutateIndex((raw) => {
      const projects = (raw['projects'] ??= {}) as Record<string, Record<string, unknown>>;
      const entry = (projects[id] ??= {});
      entry['archived'] = archived;
    });
  }

  /** Ghi lastOpenedProjectId + lastOpenedAt khi mở thành công. */
  touchOpened(id: string, at = new Date()): void {
    if (this.kind === 'project') return;
    this.#mutateIndex((raw) => {
      raw['lastOpenedProjectId'] = id;
      const projects = (raw['projects'] ??= {}) as Record<string, Record<string, unknown>>;
      const entry = (projects[id] ??= {});
      entry['lastOpenedAt'] = at.toISOString();
    });
  }

  clearLastOpened(): void {
    if (this.kind === 'project') return;
    this.#mutateIndex((raw) => {
      delete raw['lastOpenedProjectId'];
    });
  }
}
