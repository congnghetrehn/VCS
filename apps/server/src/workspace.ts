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
import { fileURLToPath } from 'node:url';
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
  type DeletedProjectTombstone,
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

/**
 * File/thư mục không bao giờ vào gói dự án/mẫu sao chép (Q2=A): bí mật,
 * .git, node_modules, fixtures-real, workspace.yaml (chứa băm token).
 * `relPath` dùng dấu `/`, tương đối gốc dự án.
 */
export function isExcludedPackagePath(relPath: string): boolean {
  const parts = relPath.split('/').filter(Boolean);
  if (parts.length === 0) return false;
  if (parts.some((part) => part === '.git' || part === 'node_modules' || part === 'fixtures-real')) {
    return true;
  }
  const base = (parts[parts.length - 1] as string).toLowerCase();
  if (parts.length === 1 && base === 'workspace.yaml') return true;
  if (base === '.env' || base.startsWith('.env.') || base.endsWith('.env')) return true;
  if (base.includes('token') || base.includes('secret')) return true;
  if (base.endsWith('.pem') || base.endsWith('.key') || base.endsWith('.p12') || base.endsWith('.pfx')) {
    return true;
  }
  return false;
}

/** Thư mục examples/ chứa mẫu dự án (wizard P6.0.5). */
export function findExamplesDir(explicit?: string): string | undefined {
  if (explicit !== undefined) {
    return isDir(join(explicit, 'hello-tags')) ? resolve(explicit) : undefined;
  }
  const candidates = [
    process.env['VCS_EXAMPLES_DIR'],
    join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'examples'),
    join(process.cwd(), 'examples'),
    join(process.cwd(), '..', 'examples'),
  ];
  for (const c of candidates) {
    if (c !== undefined && c !== '' && isDir(join(c, 'hello-tags'))) return resolve(c);
  }
  return undefined;
}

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
  create(input: CreateProjectBody, opts?: { examplesDir?: string }): ProjectSummary {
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
    const template = input.template;
    if (template !== 'empty' && template !== 'io-list') {
      this.#createFromTemplate(input, dir, template, opts?.examplesDir);
      this.#mutateIndex((raw) => {
        const projects = (raw['projects'] ??= {}) as Record<string, unknown>;
        projects[input.id] ??= {};
      });
      return this.get(input.id);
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
   * Sao chép mẫu examples/<template> thành dự án mới (wizard P6.0.5):
   * loại .vcs/fixtures-real/bí mật/symlink, ghi đè name/language/seed/
   * simulation từ wizard, giữ controllers/files của mẫu.
   */
  #createFromTemplate(
    input: CreateProjectBody,
    dir: string,
    template: string,
    examplesDir?: string,
  ): void {
    const examples = findExamplesDir(examplesDir);
    const sourceDir = examples === undefined ? undefined : join(examples, template);
    if (sourceDir === undefined || !isFile(join(sourceDir, PROJECT_FILE))) {
      throw new WorkspaceError(
        'PJ-E018',
        500,
        `mẫu dự án '${template}' không tìm thấy (examples/ cạnh bản cài hoặc VCS_EXAMPLES_DIR)`,
      );
    }
    try {
      cpSync(sourceDir, dir, {
        recursive: true,
        dereference: false,
        filter: (src) => {
          const rel = src.slice(sourceDir.length).split(sep).filter(Boolean).join('/');
          if (rel === '') return true;
          if (rel.split('/').includes('.vcs') || isExcludedPackagePath(rel)) return false;
          try {
            return !lstatSync(src).isSymbolicLink();
          } catch {
            return false;
          }
        },
      });
      const projectPath = join(dir, PROJECT_FILE);
      const raw = parseYaml(readFileSync(projectPath, 'utf8')) as unknown;
      const rec =
        typeof raw === 'object' && raw !== null && !Array.isArray(raw)
          ? (raw as Record<string, unknown>)
          : {};
      rec['name'] = input.name;
      rec['language'] = input.language;
      rec['seed'] = input.seed;
      rec['simulation'] = {
        stepMs: input.stepMs,
        plcScanMs: input.plcScanMs ?? input.stepMs,
      };
      const checked = projectSchema.safeParse(rec);
      if (!checked.success) {
        throw new WorkspaceError(
          'PJ-E018',
          500,
          `mẫu '${template}' sau khi áp thông số wizard không hợp lệ: ${checked.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        );
      }
      writeFileSync(projectPath, stringifyYaml(rec), 'utf8');
    } catch (err) {
      rmSync(dir, { recursive: true, force: true });
      throw err;
    }
  }

  /** Ghim/bỏ ghim dự án trong chỉ mục workspace (P6.0.5). */
  setPinned(id: string, pinned: boolean, openId?: string | null): ProjectSummary {
    this.#assertWorkspaceMutable(pinned ? 'ghim dự án' : 'bỏ ghim dự án');
    this.resolveProjectDir(id);
    this.#mutateIndex((raw) => {
      const projects = (raw['projects'] ??= {}) as Record<string, Record<string, unknown>>;
      const entry = (projects[id] ??= {});
      entry['pinned'] = pinned;
    });
    return this.get(id, openId);
  }

  /**
   * Đổi tên hiển thị (P6.0.5, tầng B): chỉ sửa `name` trong
   * vcs.project.yaml — id/thư mục không đổi. Ghi lại YAML mất comment
   * (như workspace.yaml OQ-483), giữ mọi field dữ liệu.
   */
  rename(id: string, name: string, openId?: string | null): ProjectSummary {
    if (name.trim() === '' || name.trim().length > 200) {
      throw new WorkspaceError('PJ-E006', 400, `tên hiển thị dự án '${id}' phải 1–200 ký tự`);
    }
    const dir = this.resolveProjectDir(id);
    const projectPath = join(dir, PROJECT_FILE);
    let raw: unknown;
    try {
      raw = parseYaml(readFileSync(projectPath, 'utf8')) as unknown;
    } catch (err) {
      throw new WorkspaceError(
        'PJ-E009',
        422,
        `dự án '${id}' không parse được ${PROJECT_FILE} để đổi tên: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new WorkspaceError('PJ-E009', 422, `dự án '${id}' ${PROJECT_FILE} phải là mapping YAML`);
    }
    (raw as Record<string, unknown>)['name'] = name.trim();
    const tmp = join(dir, `.vcs.project.yaml.tmp-${String(process.pid)}-${randomUUID()}`);
    writeFileSync(tmp, stringifyYaml(raw), 'utf8');
    renameSync(tmp, projectPath);
    return this.get(id, openId);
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

  /** Đăng ký dự án vừa nhập zip vào chỉ mục workspace (P6.0.5). */
  registerImported(id: string): ProjectSummary {
    this.#assertWorkspaceMutable('nhập dự án');
    this.resolveProjectDir(id);
    this.#mutateIndex((raw) => {
      const projects = (raw['projects'] ??= {}) as Record<string, unknown>;
      projects[id] ??= {};
    });
    return this.get(id);
  }

  /**
   * Xóa cứng dự án (P6.0.5 Q1=A): chỉ dự án đã archive, không đang mở,
   * confirmId gõ đúng id. Xóa thư mục (kể cả .vcs/bằng chứng — UI bắt
   * buộc dialog có nút xuất zip dự phòng trước), gỡ chỉ mục, ghi
   * tombstone vào workspace.yaml làm vết audit còn lại.
   */
  deleteProject(
    id: string,
    confirmId: string,
    actor: string,
    role: Role,
    openId?: string | null,
  ): DeletedProjectTombstone {
    this.#assertWorkspaceMutable('xóa dự án');
    const dir = this.resolveProjectDir(id);
    if (confirmId !== id) {
      throw new WorkspaceError(
        'PJ-E017',
        400,
        `xác nhận xóa không khớp: phải gõ đúng id '${id}'`,
      );
    }
    if (openId === id) {
      throw new WorkspaceError('PJ-E017', 409, `dự án '${id}' đang mở — đóng trước khi xóa`);
    }
    if (!this.isArchived(id)) {
      throw new WorkspaceError(
        'PJ-E017',
        409,
        `dự án '${id}' chưa lưu trữ — lưu trữ trước khi xóa cứng`,
      );
    }
    const name = this.get(id, openId).name;
    if (lstatSync(dir).isSymbolicLink()) {
      rmSync(dir, { force: true });
    } else {
      rmSync(dir, { recursive: true, force: true });
    }
    const tombstone: DeletedProjectTombstone = {
      id,
      name,
      deletedAt: new Date().toISOString(),
      deletedBy: actor,
      role,
    };
    this.#mutateIndex((raw) => {
      const projects = (raw['projects'] ??= {}) as Record<string, unknown>;
      raw['projects'] = Object.fromEntries(
        Object.entries(projects).filter(([key]) => key !== id),
      );
      if (raw['lastOpenedProjectId'] === id) delete raw['lastOpenedProjectId'];
      const deleted = (raw['deletedProjects'] ??= []) as unknown[];
      deleted.push(tombstone);
    });
    return tombstone;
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
