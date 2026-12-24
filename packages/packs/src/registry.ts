// Registry 3 nguồn + diff/impact + tạo pack — @vcs/packs
// (P6.5.1 Q2/Q3=A). Ưu tiên dự án > workspace > built-in, trùng id
// PCK-W002 + bản thua shadowed; lock ghim source+version+hash, lệch
// là hash-mismatch/missing tường minh, không rơi lặng xuống nguồn
// khác. Impact quét định nghĩa dự án tìm tham chiếu id pack + id nội
// dung pack cung cấp.

import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  packDiag,
  type Diagnostic,
  type PackDiffDto,
  type PackImpactHitDto,
  type PackLockEntry,
  type PackManifest,
  type PackProjectFileDto,
  type PackSource,
  type PackStatus,
  type PackSummaryDto,
  type PacksLock,
} from '@vcs/schemas';
import { loadPackDir, readPacksLock, PackError } from './loader.js';
import {
  buildSha256Sums,
  comparePackVersions,
  packExtension,
  packPathProblem,
  sha256Hex,
  validatePackFiles,
  type PackFileInput,
  type ValidatePackOptions,
  type ValidatedPack,
} from './validate.js';
import { writePackZip } from './zip.js';
import { builtinPacks } from './builtin.js';

export interface RegistryEntry {
  id: string;
  version: string;
  source: PackSource;
  status: PackStatus;
  winner: boolean;
  /** Pack đã validate; vắng khi invalid/missing. */
  pack?: ValidatedPack;
  /** Thư mục trên đĩa (workspace/project); builtin không có. */
  dir?: string;
  diagnostics: Diagnostic[];
  lock?: PackLockEntry;
}

export interface PackRegistry {
  entries: RegistryEntry[];
  lock: PacksLock;
  lockDiagnostics: Diagnostic[];
  diagnostics: Diagnostic[];
}

export interface ScanRegistryOptions extends ValidatePackOptions {
  projectDir: string;
  /** Thư mục libraries của workspace; vắng = không nguồn workspace. */
  librariesDir?: string;
  /** Bỏ built-in (test cô lập nguồn). */
  includeBuiltin?: boolean;
}

const SOURCE_PRIORITY: Record<PackSource, number> = {
  builtin: 0,
  workspace: 1,
  project: 2,
};

async function listSubdirs(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const out: string[] = [];
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (entry.name.startsWith('.')) continue;
    const st = await lstat(join(dir, entry.name)).catch(() => null);
    if (st !== null && st.isDirectory() && !st.isSymbolicLink()) out.push(entry.name);
  }
  return out;
}

/** Quét registry: built-in + workspace libraries/<id>/<version> + dự án packs/<id>. */
export async function scanPackRegistry(opts: ScanRegistryOptions): Promise<PackRegistry> {
  const entries: RegistryEntry[] = [];
  const diagnostics: Diagnostic[] = [];

  if (opts.includeBuiltin !== false) {
    for (const pack of builtinPacks()) {
      const validated = validatePackFiles(pack.files, opts);
      if (!validated.ok) {
        // Built-in hỏng là lỗi sản phẩm, lộ ồn ào chứ không ẩn pack.
        diagnostics.push(
          packDiag(
            'PCK-E008',
            `pack built-in '${pack.manifest.id}' không validate được: ${validated.diagnostics.map((d) => d.message).join('; ')}`,
          ),
        );
        continue;
      }
      entries.push({
        id: pack.manifest.id,
        version: pack.manifest.version,
        source: 'builtin',
        status: 'available',
        winner: false,
        pack: validated.pack,
        diagnostics: [],
      });
    }
  }

  if (opts.librariesDir !== undefined) {
    for (const id of await listSubdirs(opts.librariesDir)) {
      const idDir = join(opts.librariesDir, id);
      const versions = await listSubdirs(idDir);
      if (versions.length === 0) {
        diagnostics.push(
          packDiag(
            'PCK-E008',
            `libraries/${id} không có thư mục version nào (cấu trúc libraries/<id>/<version>/)`,
          ),
        );
        continue;
      }
      for (const version of versions) {
        const dir = join(idDir, version);
        const loaded = await loadPackDir(dir, opts);
        if (!loaded.ok) {
          entries.push({
            id,
            version,
            source: 'workspace',
            status: 'invalid',
            winner: false,
            dir,
            diagnostics: loaded.diagnostics,
          });
          continue;
        }
        if (loaded.pack.manifest.id !== id || loaded.pack.manifest.version !== version) {
          entries.push({
            id,
            version,
            source: 'workspace',
            status: 'invalid',
            winner: false,
            dir,
            diagnostics: [
              packDiag(
                'PCK-E008',
                `libraries/${id}/${version} chứa pack '${loaded.pack.manifest.id}@${loaded.pack.manifest.version}' lệch thư mục — cài lại đúng cấu trúc`,
              ),
            ],
          });
          continue;
        }
        entries.push({
          id,
          version,
          source: 'workspace',
          status: 'available',
          winner: false,
          pack: loaded.pack,
          dir,
          diagnostics: [],
        });
      }
    }
  }

  const projectPacksDir = join(opts.projectDir, 'packs');
  for (const id of await listSubdirs(projectPacksDir)) {
    const dir = join(projectPacksDir, id);
    const loaded = await loadPackDir(dir, opts);
    if (!loaded.ok) {
      entries.push({
        id,
        version: '0.0.0',
        source: 'project',
        status: 'invalid',
        winner: false,
        dir,
        diagnostics: loaded.diagnostics,
      });
      continue;
    }
    if (loaded.pack.manifest.id !== id) {
      entries.push({
        id,
        version: loaded.pack.manifest.version,
        source: 'project',
        status: 'invalid',
        winner: false,
        dir,
        diagnostics: [
          packDiag(
            'PCK-E008',
            `packs/${id} chứa pack id '${loaded.pack.manifest.id}' lệch thư mục — đổi tên thư mục khớp id`,
          ),
        ],
      });
      continue;
    }
    entries.push({
      id,
      version: loaded.pack.manifest.version,
      source: 'project',
      status: 'available',
      winner: false,
      pack: loaded.pack,
      dir,
      diagnostics: [],
    });
  }

  // Lock đọc trước chọn winner: trong cùng nguồn ưu tiên cao nhất,
  // bản đã ghim lock là bản hiệu lực của dự án (kể cả version cũ hơn
  // bản mới nhất trong libraries — dự án khác có thể đã cài bản mới).
  const { lock, diagnostics: lockDiagnostics } = await readPacksLock(opts.projectDir);
  diagnostics.push(...lockDiagnostics);
  const pinById = new Map(lock.packs.map((pin) => [pin.id, pin]));

  // Ưu tiên: nguồn cao nhất thắng (dự án > workspace > built-in);
  // trùng id khác nguồn → PCK-W002 + bản nguồn thấp shadowed. Nhiều
  // version cùng nguồn workspace là bình thường (giữ bản cũ cho dự án
  // đang ghim) — không cảnh báo, bản không hiệu lực vẫn 'available'.
  const validById = new Map<string, RegistryEntry[]>();
  for (const entry of entries) {
    if (entry.pack === undefined) continue;
    const list = validById.get(entry.id) ?? [];
    list.push(entry);
    validById.set(entry.id, list);
  }
  for (const [id, list] of validById) {
    const topPriority = Math.max(...list.map((e) => SOURCE_PRIORITY[e.source]));
    const topSource = list.filter((e) => SOURCE_PRIORITY[e.source] === topPriority);
    const pin = pinById.get(id);
    const pinned =
      pin !== undefined && SOURCE_PRIORITY[pin.source] === topPriority
        ? topSource.find((e) => e.source === pin.source && e.version === pin.version)
        : undefined;
    const winner =
      pinned ??
      [...topSource].sort((a, b) => comparePackVersions(b.version, a.version))[0];
    if (winner !== undefined) winner.winner = true;
    for (const loser of list) {
      if (loser !== winner && SOURCE_PRIORITY[loser.source] < topPriority) {
        loser.status = 'shadowed';
      }
    }
    const sources = new Set(list.map((e) => e.source));
    if (sources.size > 1 && winner !== undefined) {
      diagnostics.push(
        packDiag(
          'PCK-W002',
          `trùng id pack '${id}' ở ${list.map((e) => `${e.source}@${e.version}`).join(', ')} — chọn ${winner.source}@${winner.version} theo ưu tiên dự án > workspace > built-in, bản nguồn thấp shadowed`,
        ),
      );
    }
  }

  // Lock: đối chiếu ghim source+version+hash, không rơi lặng.
  for (const pin of lock.packs) {
    const exact = entries.find(
      (e) => e.id === pin.id && e.source === pin.source && e.version === pin.version,
    );
    if (exact !== undefined && exact.pack !== undefined) {
      exact.lock = pin;
      if (
        exact.pack.manifestHash === pin.manifestHash &&
        exact.pack.sumsHash === pin.sumsHash
      ) {
        // Chỉ bản thắng mới tính enabled dùng được; bản ghim bị shadow
        // bởi nguồn cao hơn hiện shadowed + cảnh báo riêng.
        if (exact.winner) {
          exact.status = pin.enabled ? 'enabled' : 'disabled';
        } else if (pin.enabled) {
          diagnostics.push(
            packDiag(
              'PCK-W002',
              `pack '${pin.id}' đang ghim ${pin.source}@${pin.version} đã bật nhưng bị bản nguồn cao hơn che (shadowed) — bản thắng chưa được ghim, bật lại tường minh để dùng bản thắng`,
            ),
          );
        }
      } else {
        exact.status = 'hash-mismatch';
        exact.diagnostics = [
          ...exact.diagnostics,
          packDiag(
            'PCK-E007',
            `pack '${pin.id}@${pin.version}' (${pin.source}) hash lệch ghim lock: manifest ${exact.pack.manifestHash.slice(0, 12)}…/${pin.manifestHash.slice(0, 12)}…, SHA256SUMS ${exact.pack.sumsHash.slice(0, 12)}…/${pin.sumsHash.slice(0, 12)}… — không dùng lặng, bật lại tường minh nếu thay đổi có chủ ý`,
          ),
        ];
        diagnostics.push(...exact.diagnostics.slice(-1));
      }
      continue;
    }
    // Không có đúng bản đã ghim: missing tường minh (kể cả khi nguồn
    // khác còn bản cùng id — không tự rơi xuống).
    const missing: RegistryEntry = {
      id: pin.id,
      version: pin.version,
      source: pin.source,
      status: 'missing',
      winner: false,
      diagnostics: [
        packDiag(
          'PCK-W003',
          `pack '${pin.id}@${pin.version}' đã ghim nguồn ${pin.source} không còn tồn tại ở nguồn đó — không tự rơi xuống nguồn khác; khôi phục, bật lại bản còn lại, hoặc gỡ khỏi lock`,
        ),
      ],
      lock: pin,
    };
    entries.push(missing);
    diagnostics.push(...missing.diagnostics);
  }

  entries.sort(
    (a, b) =>
      a.id.localeCompare(b.id) ||
      SOURCE_PRIORITY[b.source] - SOURCE_PRIORITY[a.source] ||
      comparePackVersions(b.version, a.version),
  );
  return { entries, lock, lockDiagnostics, diagnostics };
}

/** Entry → DTO tóm tắt (manifest vắng ở missing/invalid thì title = id). */
export function entryToSummary(entry: RegistryEntry): PackSummaryDto {
  const manifest = entry.pack?.manifest;
  return {
    id: entry.id,
    version: entry.version,
    title: manifest?.title ?? { vi: entry.id, en: entry.id },
    ...(manifest?.description !== undefined ? { description: manifest.description } : {}),
    source: entry.source,
    status: entry.status,
    winner: entry.winner,
    provides: manifest?.provides ?? {},
    ...(manifest?.requires !== undefined ? { requires: manifest.requires } : {}),
    manifestHash: entry.pack?.manifestHash ?? entry.lock?.manifestHash ?? '',
    sumsHash: entry.pack?.sumsHash ?? entry.lock?.sumsHash ?? '',
    fileCount: entry.pack?.files.length ?? 0,
    totalBytes: entry.pack?.totalBytes ?? 0,
    diagnostics: entry.diagnostics,
  };
}

/** Diff hai bản pack: trường manifest + file thêm/xóa/đổi theo hash. */
export function diffPacks(from: ValidatedPack, to: ValidatedPack): PackDiffDto {
  const flatten = (m: PackManifest): Map<string, string> => {
    const out = new Map<string, string>();
    out.set('id', m.id);
    out.set('version', m.version);
    out.set('title.vi', m.title.vi);
    out.set('title.en', m.title.en);
    out.set('description.vi', m.description?.vi ?? '');
    out.set('description.en', m.description?.en ?? '');
    out.set('author', m.author ?? '');
    out.set('license', m.license ?? '');
    out.set('requires.vcs', m.requires?.vcs ?? '');
    out.set(
      'requires.packs',
      Object.entries(m.requires?.packs ?? {})
        .sort()
        .map(([k, v]) => `${k} ${v}`)
        .join(', '),
    );
    for (const [kind, globs] of Object.entries(m.provides).sort()) {
      out.set(`provides.${kind}`, [...globs].sort().join(', '));
    }
    return out;
  };
  const a = flatten(from.manifest);
  const b = flatten(to.manifest);
  const manifestChanges: PackDiffDto['manifestChanges'] = [];
  for (const field of new Set([...a.keys(), ...b.keys()])) {
    const fromValue = a.get(field) ?? '';
    const toValue = b.get(field) ?? '';
    if (fromValue !== toValue) {
      manifestChanges.push({ field, from: fromValue, to: toValue });
    }
  }
  manifestChanges.sort((x, y) => x.field.localeCompare(y.field));
  const hashOf = (pack: ValidatedPack): Map<string, string> =>
    new Map(pack.files.map((f) => [f.path, sha256Hex(f.data)]));
  const ha = hashOf(from);
  const hb = hashOf(to);
  const added = [...hb.keys()].filter((p) => !ha.has(p)).sort();
  const removed = [...ha.keys()].filter((p) => !hb.has(p)).sort();
  const changed = [...hb.keys()]
    .filter((p) => ha.has(p) && ha.get(p) !== hb.get(p))
    .sort();
  return { manifestChanges, added, removed, changed };
}

/**
 * Id nội dung pack cung cấp: `id:` cấp cao nhất của YAML/JSON nội
 * dung + id symbol trong JSON symbols. Dùng cho impact scan.
 */
export function providedContentIds(pack: ValidatedPack): string[] {
  const ids = new Set<string>();
  for (const file of pack.files) {
    const ext = packExtension(file.path);
    if (ext !== '.yaml' && ext !== '.yml' && ext !== '.json') continue;
    try {
      const text = file.data.toString('utf8');
      const parsed: unknown = ext === '.json' ? JSON.parse(text) : parseYaml(text);
      const collect = (value: unknown): void => {
        if (Array.isArray(value)) {
          for (const item of value) collect(item);
          return;
        }
        if (typeof value !== 'object' || value === null) return;
        const record = value as Record<string, unknown>;
        if (typeof record['id'] === 'string' && record['id'] !== '') {
          ids.add(record['id']);
        }
        for (const key of ['symbols', 'templates', 'models', 'blocks', 'scenarios']) {
          if (key in record) collect(record[key]);
        }
      };
      collect(parsed);
    } catch {
      // Nội dung đã validate parse được; lỗi ở đây chỉ bỏ qua id.
    }
  }
  return [...ids].sort();
}

const PROJECT_SCAN_EXCLUDE_DIRS: ReadonlySet<string> = new Set([
  '.vcs',
  '.git',
  'node_modules',
  'packs',
  'fixtures-real',
  'dist',
  '.turbo',
]);
const PROJECT_TEXT_EXTENSIONS: ReadonlySet<string> = new Set([
  '.yaml',
  '.yml',
  '.json',
  '.md',
  '.txt',
  '.csv',
  '.svg',
]);

export interface ProjectTextFile {
  path: string;
  text: string;
  size: number;
}

/**
 * Quét file định nghĩa text của dự án (impact + chọn tạo pack).
 * Không đi theo symlink, loại .vcs/.git/packs/fixtures-real, trần
 * 5000 file / 1 MiB mỗi file cho bản text (file lớn vẫn liệt kê size
 * ở listProjectFiles nhưng không nạp text).
 */
export async function scanProjectTextFiles(
  projectDir: string,
): Promise<ProjectTextFile[]> {
  const out: ProjectTextFile[] = [];
  const walk = async (absDir: string): Promise<void> => {
    const entries = await readdir(absDir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (out.length >= 5000) return;
      const abs = join(absDir, entry.name);
      const rel = relative(projectDir, abs).split(sep).join('/');
      const st = await lstat(abs).catch(() => null);
      if (st === null || st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        if (!PROJECT_SCAN_EXCLUDE_DIRS.has(entry.name)) await walk(abs);
        continue;
      }
      if (!st.isFile()) continue;
      if (rel === 'packs.lock.yaml') continue;
      if (!PROJECT_TEXT_EXTENSIONS.has(packExtension(rel))) continue;
      if (st.size > 1024 * 1024) continue;
      out.push({ path: rel, text: await readFile(abs, 'utf8'), size: st.size });
    }
  };
  await walk(projectDir);
  return out;
}

/** Danh sách file định nghĩa chọn được để tạo pack (engineer). */
export async function listProjectPackFiles(
  projectDir: string,
): Promise<PackProjectFileDto[]> {
  const files = await scanProjectTextFiles(projectDir);
  return files
    .filter((f) => createPackPathProblem(f.path) === null)
    .map((f) => ({
      path: f.path,
      size: f.size,
      group: f.path.includes('/') ? (f.path.split('/')[0] ?? '') : '(gốc)',
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

/** Phân tích tác động: file dự án nào tham chiếu pack/id nội dung. */
export function packImpact(
  pack: ValidatedPack,
  projectFiles: readonly ProjectTextFile[],
): PackImpactHitDto[] {
  const references = [pack.manifest.id, ...providedContentIds(pack)];
  const hits: PackImpactHitDto[] = [];
  for (const file of projectFiles) {
    const lines = file.text.split('\n');
    lines.forEach((line, index) => {
      for (const reference of references) {
        // Khớp theo ranh giới token để id ngắn không khớp substring lạ.
        const re = new RegExp(
          `(^|[^A-Za-z0-9_.-])${reference.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Za-z0-9_.-]|$)`,
        );
        if (re.test(line)) {
          hits.push({ file: file.path, line: index + 1, reference });
          break;
        }
      }
    });
  }
  return hits.slice(0, 500);
}

// ---- Tạo pack từ dự án (Q3: loại secret cứng) ----

const FORBIDDEN_CREATE_SEGMENTS: ReadonlySet<string> = new Set([
  '.vcs',
  '.git',
  'fixtures-real',
  'node_modules',
]);
const FORBIDDEN_CREATE_NAME =
  /(^\.env($|\.)|secret|credential|\.pem$|\.key$|^id_rsa|^id_ed25519|\.p12$|\.pfx$|workspace\.yaml$|packs\.lock\.yaml$)/i;

/** Lý do một đường dự án không được đưa vào pack tạo ra, hoặc null. */
export function createPackPathProblem(path: string): string | null {
  const problem = packPathProblem(path);
  if (problem !== null) return problem;
  for (const segment of path.split('/')) {
    if (FORBIDDEN_CREATE_SEGMENTS.has(segment)) {
      return `file '${path}' nằm trong '${segment}/' bị loại cứng khỏi pack`;
    }
  }
  const base = path.split('/').pop() ?? '';
  if (FORBIDDEN_CREATE_NAME.test(base)) {
    return `file '${path}' thuộc loại secret/cấu hình workspace bị loại cứng khỏi pack`;
  }
  return null;
}

/**
 * Đọc một file dự án để tạo pack với guard symlink đầy đủ (server +
 * CLI dùng chung): đường khai phải qua createPackPathProblem, file
 * không symlink/hardlink, và realpath phải nằm trong realpath dự án
 * mà không rơi vào đoạn cấm (.vcs/.git/fixtures-real/secret) — symlink
 * thư mục cha trỏ ra ngoài hoặc vào .vcs đều bị từ chối, không rò
 * nội dung ngoài dự án vào zip pack.
 */
export async function readProjectFileForCreate(
  projectDir: string,
  path: string,
): Promise<PackFileInput> {
  const problem = createPackPathProblem(path);
  if (problem !== null) throw new PackError('PCK-E006', problem);
  const abs = resolve(projectDir, ...path.split('/'));
  if (!abs.startsWith(resolve(projectDir) + sep)) {
    throw new PackError('PCK-E006', `file '${path}' nằm ngoài dự án`);
  }
  const st = await lstat(abs).catch(() => null);
  if (st === null || !st.isFile() || st.isSymbolicLink()) {
    throw new PackError(
      'PCK-E006',
      `file '${path}' không tồn tại hoặc là symlink/không phải file`,
      404,
    );
  }
  if (st.nlink > 1) {
    throw new PackError('PCK-E006', `file '${path}' là hardlink bị từ chối`, 404);
  }
  const [realFile, realProject] = await Promise.all([
    realpath(abs),
    realpath(projectDir),
  ]);
  const rel = relative(realProject, realFile);
  if (rel === '' || rel.startsWith(`..${sep}`) || rel === '..' || isAbsolute(rel)) {
    throw new PackError(
      'PCK-E006',
      `file '${path}' thoát dự án qua symlink thư mục cha — từ chối tạo pack`,
    );
  }
  const relPosix = rel.split(sep).join('/');
  const realProblem = createPackPathProblem(relPosix);
  if (realProblem !== null) {
    throw new PackError(
      'PCK-E006',
      `file '${path}' trỏ qua symlink tới '${relPosix}' bị loại cứng khỏi pack`,
    );
  }
  return { path, data: await readFile(realFile) };
}

const SECRET_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: 'token vai trò VCS', re: /vcs_(engineer|witness|instructor|trainee)_[0-9a-f]{64}/ },
  { label: 'khóa riêng PEM', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  {
    label: 'mật khẩu/khóa API khai giá trị',
    re: /\b(password|passwd|api[_-]?key|secret|token)\s*[:=]\s*['"]?(?!\s*$|\$\{|<|changeme|example|xxx|\*\*\*)[^\s'"]{4,}/i,
  },
  { label: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: 'GitHub token', re: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/ },
];

/** Quét mẫu secret trong text; trả nhãn loại mẫu (không trả giá trị). */
export function secretPatternLabel(text: string): string | null {
  for (const { label, re } of SECRET_PATTERNS) {
    if (re.test(text)) return label;
  }
  return null;
}

export interface CreatePackInput {
  id: string;
  version: string;
  title: { vi: string; en: string };
  description?: { vi: string; en: string };
  author?: string;
  /** File đã chọn: đường trong pack = đường dự án giữ nguyên. */
  files: PackFileInput[];
  /** provides khai tường minh; vắng = suy từ thư mục gốc từng file. */
  provides?: PackManifest['provides'];
}

/** Suy provides từ nhóm thư mục: alarms→alarmTemplates, training→… */
const GROUP_TO_KIND: Record<string, keyof PackManifest['provides']> = {
  alarms: 'alarmTemplates',
  training: 'trainingScenarios',
  sequences: 'sequenceTemplates',
  scenarios: 'scenarioTemplates',
  symbols: 'hmiSymbols',
  faceplates: 'faceplates',
  screens: 'hmiScreens',
  hmi: 'hmiScreens',
  reports: 'reportTemplates',
  'equipment-models': 'equipmentModels',
  process: 'processBlocks',
  naming: 'namingConventions',
  twin: 'twinBehaviors',
  ce: 'ceTemplates',
  profiles: 'importProfiles',
  docs: 'docs',
  assets: 'assets',
};

function inferProvides(files: readonly PackFileInput[]): PackManifest['provides'] {
  const byKind = new Map<string, Set<string>>();
  for (const file of files) {
    const segments = file.path.split('/');
    const group = segments.length > 1 ? (segments[0] ?? '') : '';
    const ext = packExtension(file.path);
    let kind: string = GROUP_TO_KIND[group] ?? 'docs';
    if (ext === '.svg') kind = 'hmiSymbols';
    if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.glb'].includes(ext)) kind = 'assets';
    const glob = segments.length > 1 ? `${group}/**` : file.path;
    const set = byKind.get(kind) ?? new Set<string>();
    set.add(glob);
    byKind.set(kind, set);
  }
  const provides: Record<string, string[]> = {};
  for (const [kind, globs] of [...byKind.entries()].sort()) {
    provides[kind] = [...globs].sort();
  }
  return provides;
}

/**
 * Dựng pack từ file dự án đã chọn: kiểm đường cấm + quét secret +
 * sinh pack.yaml/SHA256SUMS + validate trọn + zip tất định.
 * Secret khớp → PackError PCK-E006 nêu file + loại mẫu, không sinh zip.
 */
export function createPackZip(
  input: CreatePackInput,
  opts?: ValidatePackOptions,
): { zip: Buffer; pack: ValidatedPack } {
  if (input.files.length === 0) {
    throw new PackError('PCK-E006', 'tạo pack cần chọn ít nhất một file định nghĩa');
  }
  for (const file of input.files) {
    const problem = createPackPathProblem(file.path);
    if (problem !== null) throw new PackError('PCK-E006', problem);
    if (file.path === 'pack.yaml' || file.path === 'SHA256SUMS') {
      throw new PackError(
        'PCK-E006',
        `file '${file.path}' sẽ được sinh khi tạo pack — bỏ khỏi lựa chọn`,
      );
    }
    const ext = packExtension(file.path);
    if (['.yaml', '.yml', '.json', '.md', '.txt', '.csv', '.svg'].includes(ext)) {
      const label = secretPatternLabel(file.data.toString('utf8'));
      if (label !== null) {
        throw new PackError(
          'PCK-E006',
          `file '${file.path}' chứa mẫu ${label} — từ chối tạo pack để không rò secret (giá trị không được in ra)`,
        );
      }
    }
  }
  const manifest: PackManifest = {
    id: input.id,
    version: input.version,
    title: input.title,
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.author !== undefined ? { author: input.author } : {}),
    provides: input.provides ?? inferProvides(input.files),
    checksums: { algorithm: 'sha256', file: 'SHA256SUMS' },
  };
  const manifestFile: PackFileInput = {
    path: 'pack.yaml',
    data: Buffer.from(stringifyYaml(manifest), 'utf8'),
  };
  const withManifest = [...input.files, manifestFile];
  const sumsFile: PackFileInput = {
    path: 'SHA256SUMS',
    data: Buffer.from(buildSha256Sums(withManifest), 'utf8'),
  };
  const all = [...withManifest, sumsFile];
  const validated = validatePackFiles(all, opts);
  if (!validated.ok) {
    const first = validated.diagnostics.find((d) => d.severity === 'error');
    throw new PackError(
      first?.code ?? 'PCK-E001',
      `pack tạo ra không validate được: ${validated.diagnostics.map((d) => d.message).join('; ')}`,
    );
  }
  return { zip: writePackZip(validated.pack.files), pack: validated.pack };
}
