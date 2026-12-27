// 3D twin read-only service — @vcs/server (M6 §12, P6.6.1 +
// P6.6.2 mapping/scene nhiều model/behaviors + P6.6.3 bookmark
// camera trạng thái xem Q1–Q3=A, docs/plans/P6.6.3.md).
// Đọc/ghi twin/twin.yaml + twin/bookmarks.yaml (vắng
// file = trạng thái hợp lệ, sim/baseline không đổi), model GLB từ
// asset dự án twin/models/*.glb hoặc pack đã bật/built-in qua
// registry P6.5.1, validate GLB+binding trước khi phục vụ byte/
// ghi định nghĩa. TUYỆT ĐỐI không đường ghi tag/journal/operator
// log/lệnh thiết bị ở service này — twin chỉ quan sát; faceplate
// popup phía web là cơ chế HMI hiện có. Node/ghi chú internal lọc
// khỏi DTO theo vai; Problems broadcast mọi vai nên diagnostics()
// lọc sẵn như trainee (engineer xem đầy đủ qua GET /api/v1/twin).
// Quyền ép ở route (viewTwin mọi vai, ghi editDefinitions).

import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { stringify as stringifyYaml } from 'yaml';
import { sanitizeSymbolSvg } from '@vcs/hmi';
import { PACK_COMPAT_VERSION, scanPackRegistry } from '@vcs/packs';
import { validatePackProcessContent } from '@vcs/process';
import {
  MAX_GLB_BYTES,
  MAX_TWIN_YAML_BYTES,
  TWIN_BOOKMARKS_REL_PATH,
  TWIN_REL_PATH,
  applyTwinBehaviorYaml,
  applyTwinMappingYaml,
  canSeeTwinInternal,
  estimateTwinSceneBudget,
  filterTwinDiagnosticsForRole,
  parseTwinBookmarks,
  parseTwinDef,
  parseTwinModelRef,
  resolveTwinBindings,
  resolveTwinScene,
  suggestTwinBehaviors,
  suggestTwinMappings,
  twinBehaviorsForRole,
  twinBookmarksForRole,
  twinModelInstances,
  twinNodesForRole,
  validateGlb,
  validatePackTwinContent,
  validateTwinBookmarks,
  validateTwinMappingAssignment,
  type GlbStats,
  type TwinCatalog,
} from '@vcs/twin';
import {
  twinDiag,
  type Diagnostic,
  type Role,
  type TwinBookmarkDef,
  type TwinBookmarksDto,
  type TwinDef,
  type TwinInstanceStatsDto,
  type TwinMappingAssignment,
  type TwinMappingCatalogDto,
  type TwinBehaviorDef,
  type TwinMappingValidateDto,
  type TwinModelInstanceDef,
  type TwinModelStatsDto,
  type TwinSceneDto,
} from '@vcs/schemas';
import type { AuditSink, AuthContext } from './auth.js';

export class TwinServiceError extends Error {
  readonly diagnostics: Diagnostic[];
  readonly status: number;
  constructor(diagnostics: Diagnostic[], status = 422) {
    super(diagnostics.map((d) => `${d.code}: ${d.message}`).join('; '));
    this.name = 'TwinServiceError';
    this.diagnostics = diagnostics;
    this.status = status;
  }
}

export interface TwinServiceOptions {
  projectDir: string;
  librariesDir?: string;
  audit: AuditSink;
  /** Catalog dự án thật để kiểm binding (tag/thiết bị/alarm). */
  catalog: () => TwinCatalog;
}

interface ReadDef {
  exists: boolean;
  etag?: string;
  yaml?: string;
  def?: TwinDef;
  diagnostics: Diagnostic[];
}

interface ReadBookmarks {
  exists: boolean;
  etag?: string;
  bookmarks?: TwinBookmarkDef[];
  diagnostics: Diagnostic[];
}

interface ResolvedModel {
  bytes?: Buffer;
  /** Etag byte PHỤC VỤ renderer — vắng khi pin lệch/GLB hỏng. */
  etag?: string;
  /**
   * Sha256 byte GLB hiện hành để hiển thị DTO/modelStats, tách
   * khỏi etag: pin lệch vẫn hiện hash mới cạnh pinnedSha256 để
   * engineer xác nhận/cập nhật pin, nhưng bytes/etag bị bỏ nên
   * model byte vẫn 422 (gate P6.6.2).
   */
  sha256?: string;
  stats?: GlbStats;
  diagnostics: Diagnostic[];
  /** 'project' hoặc 'pack:<id>@<version>' bản winner hiện hành. */
  source?: string;
}

function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}
function isMissing(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: string }).code === 'ENOENT'
  );
}

/** Validator nội dung pack hợp nhất process + twin (mọi host tiêm). */
export function validatePackContentAll(
  files: readonly { path: string; data: Buffer }[],
): Diagnostic[] {
  return [...validatePackProcessContent(files), ...validatePackTwinContent(files)];
}

export class TwinService {
  readonly #projectDir: string;
  readonly #librariesDir: string | undefined;
  readonly #audit: AuditSink;
  readonly #catalog: () => TwinCatalog;
  #lastProblems: Diagnostic[] = [];
  #writeQueue: Promise<unknown> = Promise.resolve();
  #modelCache = new Map<string, ResolvedModel>();

  constructor(opts: TwinServiceOptions) {
    this.#projectDir = resolve(opts.projectDir);
    this.#librariesDir = opts.librariesDir;
    this.#audit = opts.audit;
    this.#catalog = opts.catalog;
  }

  /** Diagnostics cho Problems (đã lọc internal như trainee, bỏ W001). */
  diagnostics(): Diagnostic[] {
    return this.#lastProblems;
  }

  async refresh(): Promise<void> {
    await this.readScene('engineer').catch(() => undefined);
  }

  #twinPath(): string {
    return join(this.#projectDir, 'twin', 'twin.yaml');
  }

  #bookmarksPath(): string {
    return join(this.#projectDir, 'twin', 'bookmarks.yaml');
  }

  /** twin/ không symlink thoát dự án, twin.yaml không symlink (mẫu process). */
  async #containmentProblem(): Promise<Diagnostic | undefined> {
    return this.#fileContainmentProblem(TWIN_REL_PATH, this.#twinPath());
  }

  /** Containment một file trong twin/ (twin.yaml/bookmarks.yaml). */
  async #fileContainmentProblem(
    relPath: string,
    absPath: string,
  ): Promise<Diagnostic | undefined> {
    const twinDir = join(this.#projectDir, 'twin');
    try {
      const st = await lstat(twinDir);
      if (st.isSymbolicLink()) {
        // Mọi symlink twin/ đều từ chối (kể cả trỏ trong dự án):
        // ghi twin.yaml qua symlink sang thư mục khác là ghi ngoài
        // vị trí khai báo, cùng luật twin.yaml/model không symlink.
        return twinDiag(
          'TWN-E006',
          `'twin/' là symlink — từ chối đọc/ghi ${relPath} qua symlink, dùng thư mục thật trong dự án`,
          relPath,
        );
      } else if (!st.isDirectory()) {
        return twinDiag(
          'TWN-E006',
          `'twin' không phải thư mục — không đọc/ghi được ${relPath}`,
          relPath,
        );
      }
    } catch (err) {
      if (isMissing(err)) return undefined;
      return twinDiag(
        'TWN-E001',
        `không kiểm được 'twin/' (${err instanceof Error ? err.message : 'lỗi không rõ'}) — từ chối đọc/ghi lặng`,
        relPath,
      );
    }
    try {
      const st = await lstat(absPath);
      if (st.isSymbolicLink()) {
        return twinDiag(
          'TWN-E006',
          `'${relPath}' là symlink — từ chối đọc/ghi qua symlink`,
          relPath,
        );
      }
      if (!st.isFile()) {
        return twinDiag(
          'TWN-E001',
          `'${relPath}' không phải file thường — không coi là vắng lặng`,
          relPath,
        );
      }
    } catch (err) {
      if (isMissing(err)) return undefined;
      return twinDiag(
        'TWN-E001',
        `không kiểm được '${relPath}' (${err instanceof Error ? err.message : 'lỗi không rõ'})`,
        relPath,
      );
    }
    return undefined;
  }

  async #readDef(): Promise<ReadDef> {
    const problem = await this.#containmentProblem();
    if (problem !== undefined) return { exists: true, diagnostics: [problem] };
    let size: number;
    try {
      size = (await stat(this.#twinPath())).size;
    } catch (err) {
      if (isMissing(err)) return { exists: false, diagnostics: [] };
      return {
        exists: true,
        diagnostics: [
          twinDiag(
            'TWN-E001',
            `không đọc được '${TWIN_REL_PATH}' (${err instanceof Error ? err.message : 'lỗi không rõ'}) — không coi là vắng lặng`,
            TWIN_REL_PATH,
          ),
        ],
      };
    }
    if (size > MAX_TWIN_YAML_BYTES) {
      return {
        exists: true,
        diagnostics: [
          twinDiag(
            'TWN-E004',
            `'${TWIN_REL_PATH}' ${String(size)} byte vượt trần ${String(MAX_TWIN_YAML_BYTES)} byte`,
            TWIN_REL_PATH,
          ),
        ],
      };
    }
    const data = await readFile(this.#twinPath());
    const yaml = data.toString('utf8');
    const parsed = parseTwinDef(yaml, TWIN_REL_PATH);
    return {
      exists: true,
      etag: sha256Hex(data),
      yaml,
      ...(parsed.def !== undefined ? { def: parsed.def } : {}),
      diagnostics: parsed.diagnostics,
    };
  }

  /** Đọc twin/bookmarks.yaml thô (vắng = hợp lệ, chưa có bookmark). */
  async #readBookmarksFile(): Promise<ReadBookmarks> {
    const problem = await this.#fileContainmentProblem(
      TWIN_BOOKMARKS_REL_PATH,
      this.#bookmarksPath(),
    );
    if (problem !== undefined) return { exists: true, diagnostics: [problem] };
    let size: number;
    try {
      size = (await stat(this.#bookmarksPath())).size;
    } catch (err) {
      if (isMissing(err)) return { exists: false, diagnostics: [] };
      return {
        exists: true,
        diagnostics: [
          twinDiag(
            'TWN-E009',
            `không đọc được '${TWIN_BOOKMARKS_REL_PATH}' (${err instanceof Error ? err.message : 'lỗi không rõ'}) — không coi là vắng lặng`,
            TWIN_BOOKMARKS_REL_PATH,
          ),
        ],
      };
    }
    if (size > MAX_TWIN_YAML_BYTES) {
      return {
        exists: true,
        diagnostics: [
          twinDiag(
            'TWN-E009',
            `'${TWIN_BOOKMARKS_REL_PATH}' ${String(size)} byte vượt trần ${String(MAX_TWIN_YAML_BYTES)} byte`,
            TWIN_BOOKMARKS_REL_PATH,
          ),
        ],
      };
    }
    const data = await readFile(this.#bookmarksPath());
    const parsed = parseTwinBookmarks(data.toString('utf8'), TWIN_BOOKMARKS_REL_PATH);
    return {
      exists: true,
      etag: sha256Hex(data),
      ...(parsed.bookmarks !== undefined ? { bookmarks: parsed.bookmarks } : {}),
      diagnostics: parsed.diagnostics,
    };
  }

  /**
   * Chẩn đoán bookmark theo def + vai: parse + validate ref (khi def
   * hợp lệ). Vai thấp chỉ nhận thông báo chung TWN-E009 — message chi
   * tiết có thể chứa id/tên bookmark internal. Bookmark tồn tại mà
   * twin.yaml vắng/hỏng cũng là chẩn đoán tường minh, không im lặng.
   */
  #bookmarkDiagnostics(
    read: ReadDef,
    file: ReadBookmarks,
    role: Role,
  ): Diagnostic[] {
    const diagnostics = [...file.diagnostics];
    if (file.bookmarks !== undefined && file.bookmarks.length > 0) {
      if (read.def !== undefined) {
        diagnostics.push(
          ...validateTwinBookmarks(file.bookmarks, read.def, TWIN_BOOKMARKS_REL_PATH),
        );
      } else {
        diagnostics.push(
          twinDiag(
            'TWN-E009',
            `'${TWIN_BOOKMARKS_REL_PATH}' có bookmark nhưng chưa có ${TWIN_REL_PATH} hợp lệ để kiểm ref node/instance — tạo/sửa twin.yaml trước`,
            TWIN_BOOKMARKS_REL_PATH,
          ),
        );
      }
    }
    if (diagnostics.length === 0 || canSeeTwinInternal(role)) return diagnostics;
    return [
      twinDiag(
        'TWN-E009',
        'bookmark twin không hợp lệ/không khả dụng cho vai của bạn — chi tiết chỉ engineer/instructor xem (lọc nội dung internal)',
        TWIN_BOOKMARKS_REL_PATH,
      ),
    ];
  }

  /** Model asset dự án: containment realpath dưới twin/, trần byte trước đọc. */
  async #projectModelBytes(path: string): Promise<ResolvedModel> {
    const abs = resolve(this.#projectDir, ...path.split('/'));
    const twinRoot = join(this.#projectDir, 'twin');
    const rel = relative(twinRoot, abs);
    if (rel.startsWith(`..${sep}`) || rel === '..' || rel === '') {
      return {
        diagnostics: [
          twinDiag('TWN-E006', `model '${path}' thoát thư mục twin/ của dự án`, TWIN_REL_PATH),
        ],
      };
    }
    try {
      const st = await lstat(abs);
      if (st.isSymbolicLink() || !st.isFile()) {
        return {
          diagnostics: [
            twinDiag(
              'TWN-E006',
              `model '${path}' là symlink/không phải file thường — từ chối phục vụ qua symlink`,
              TWIN_REL_PATH,
            ),
          ],
        };
      }
      const real = await realpath(abs);
      const realRel = relative(await realpath(twinRoot), real);
      if (realRel.startsWith(`..${sep}`) || realRel === '..') {
        return {
          diagnostics: [
            twinDiag('TWN-E006', `model '${path}' realpath thoát thư mục twin/`, TWIN_REL_PATH),
          ],
        };
      }
      if (st.size > MAX_GLB_BYTES) {
        return {
          diagnostics: [
            twinDiag(
              'TWN-E004',
              `model '${path}' ${String(st.size)} byte vượt trần GLB ${String(MAX_GLB_BYTES)} byte`,
              path,
            ),
          ],
        };
      }
      // ino+ctimeMs: thay file cùng size và reset mtime (touch -r)
      // vẫn đổi ctime/ino — cache không phục vụ byte cũ (OQ-679).
      const cacheKey = `project:${path}:${String(st.ino)}:${String(st.ctimeMs)}:${String(st.mtimeMs)}:${String(st.size)}`;
      const cached = this.#modelCache.get(cacheKey);
      if (cached !== undefined) return cached;
      const bytes = await readFile(abs);
      const validated = validateGlb(bytes, path);
      const hash = sha256Hex(bytes);
      const model: ResolvedModel = {
        ...(validated.ok ? { bytes, etag: hash, sha256: hash } : {}),
        ...(validated.stats !== undefined ? { stats: validated.stats } : {}),
        diagnostics: validated.diagnostics,
        source: 'project',
      };
      if (this.#modelCache.size > 64) this.#modelCache.clear();
      this.#modelCache.set(cacheKey, model);
      return model;
    } catch (err) {
      if (isMissing(err)) {
        return {
          diagnostics: [
            twinDiag(
              'TWN-E006',
              `model '${path}' không tồn tại trong dự án — đặt GLB tự chứa vào twin/models/ hoặc sửa scene.model/scene.models`,
              TWIN_REL_PATH,
            ),
          ],
        };
      }
      return {
        diagnostics: [
          twinDiag(
            'TWN-E006',
            `không đọc được model '${path}' (${err instanceof Error ? err.message : 'lỗi không rõ'})`,
            TWIN_REL_PATH,
          ),
        ],
      };
    }
  }

  /** Model từ pack winner ĐÃ BẬT qua registry (hash ghim lock). Built-in chưa bật cũng TWN-E006 như pack thường (P6.6.3 Q3: trainee chỉ thấy phần đã bật). */
  async #packModelBytes(packId: string, path: string): Promise<ResolvedModel> {
    const registry = await scanPackRegistry({
      projectDir: this.#projectDir,
      ...(this.#librariesDir !== undefined ? { librariesDir: this.#librariesDir } : {}),
      sanitizeSvg: sanitizeSymbolSvg,
      validateContent: validatePackContentAll,
      vcsVersion: PACK_COMPAT_VERSION,
    });
    const entry = registry.entries.find(
      (e) =>
        e.winner &&
        e.pack !== undefined &&
        e.pack.manifest.id === packId &&
        e.status === 'enabled',
    );
    if (entry?.pack === undefined) {
      return {
        diagnostics: [
          twinDiag(
            'TWN-E006',
            `pack '${packId}' chưa bật/không tồn tại (hoặc hash lệch lock) — bật pack trong Library Manager trước khi twin dùng model của nó`,
            TWIN_REL_PATH,
          ),
        ],
      };
    }
    const file = entry.pack.files.find((f) => f.path === path);
    if (file === undefined) {
      return {
        diagnostics: [
          twinDiag(
            'TWN-E006',
            `model '${path}' không có trong pack '${packId}' bản đang hiệu lực ${entry.pack.manifest.version}`,
            TWIN_REL_PATH,
          ),
        ],
      };
    }
    const cacheKey = `pack:${packId}:${entry.pack.manifestHash}:${entry.pack.sumsHash}:${path}`;
    const cached = this.#modelCache.get(cacheKey);
    if (cached !== undefined) return cached;
    const validated = validateGlb(file.data, `pack:${packId}/${path}`);
    const hash = sha256Hex(file.data);
    const model: ResolvedModel = {
      ...(validated.ok ? { bytes: file.data, etag: hash, sha256: hash } : {}),
      ...(validated.stats !== undefined ? { stats: validated.stats } : {}),
      diagnostics: validated.diagnostics,
      source: `pack:${packId}@${entry.pack.manifest.version}`,
    };
    if (this.#modelCache.size > 64) this.#modelCache.clear();
    this.#modelCache.set(cacheKey, model);
    return model;
  }

  /** Giải một instance + kiểm pin sha256 (winner/hash đổi -> E007). */
  async #resolveInstance(inst: TwinModelInstanceDef): Promise<ResolvedModel> {
    const ref = parseTwinModelRef(inst.model, 'project', TWIN_REL_PATH);
    if (ref.modelRef === undefined) return { diagnostics: ref.diagnostics };
    let model: ResolvedModel;
    if (ref.modelRef.kind === 'project') {
      model = await this.#projectModelBytes(ref.modelRef.path);
    } else if (ref.modelRef.kind === 'pack') {
      model = await this.#packModelBytes(ref.modelRef.packId, ref.modelRef.path);
    } else {
      return { diagnostics: ref.diagnostics };
    }
    if (
      inst.sha256 !== undefined &&
      model.etag !== undefined &&
      model.etag !== inst.sha256
    ) {
      return {
        ...(model.stats !== undefined ? { stats: model.stats } : {}),
        ...(model.source !== undefined ? { source: model.source } : {}),
        // Sha256 hiện hành giữ để DTO hiện cạnh pin lệch; bytes/etag
        // bỏ nên modelBytes vẫn 422 — hiển thị không phải phục vụ.
        ...(model.sha256 !== undefined ? { sha256: model.sha256 } : {}),
        // Byte lệch pin không phục vụ renderer; stats giữ để binding/
        // ngân sách vẫn chẩn đoán được, Problems nêu rõ winner đổi.
        diagnostics: [
          ...model.diagnostics,
          twinDiag(
            'TWN-E007',
            `instance '${inst.id}' model '${inst.model}' pin sha256 ${inst.sha256.slice(0, 12)}… lệch byte hiện hành ${model.etag.slice(0, 12)}… (${model.source ?? 'nguồn không rõ'}) — pack winner/model đã đổi, xác nhận bản mới rồi cập nhật pin hoặc khôi phục model cũ`,
            TWIN_REL_PATH,
          ),
        ],
      };
    }
    return model;
  }

  async #resolveModels(
    def: TwinDef,
  ): Promise<Map<string, ResolvedModel>> {
    const out = new Map<string, ResolvedModel>();
    for (const inst of twinModelInstances(def)) {
      out.set(inst.id, await this.#resolveInstance(inst));
    }
    return out;
  }

  #statsMap(
    models: ReadonlyMap<string, ResolvedModel>,
  ): Map<string, GlbStats | undefined> {
    return new Map([...models.entries()].map(([id, m]) => [id, m.stats]));
  }

  async #dto(
    read: ReadDef,
    role: Role,
    updateProblems = true,
  ): Promise<TwinSceneDto> {
    // Chẩn đoán bookmark vào DTO/Problems (đã lọc vai); validate bản
    // nháp YAML (updateProblems=false) không đọc bookmark/Problems.
    const bookmarkFile = updateProblems
      ? await this.#readBookmarksFile()
      : { exists: false, diagnostics: [] };
    const bookmarkDiags = updateProblems
      ? this.#bookmarkDiagnostics(read, bookmarkFile, role)
      : [];
    const bookmarkProblems = updateProblems
      ? this.#bookmarkDiagnostics(read, bookmarkFile, 'trainee')
      : [];
    if (!read.exists) {
      if (updateProblems) this.#lastProblems = bookmarkProblems;
      return {
        exists: false,
        synthetic: false,
        nodes: [],
        behaviors: [],
        diagnostics: bookmarkDiags,
        readOnly: true,
      };
    }
    if (read.def === undefined) {
      const diagnostics = [
        ...filterTwinDiagnosticsForRole(read.diagnostics, undefined, role),
        ...bookmarkDiags,
      ];
      if (updateProblems) {
        // Problems broadcast mọi vai: lọc như trainee (def hỏng ->
        // message chung, không snippet/id internal).
        this.#lastProblems = [
          ...filterTwinDiagnosticsForRole(
            read.diagnostics.filter((d) => d.code !== 'TWN-W001'),
            undefined,
            'trainee',
          ),
          ...bookmarkProblems,
        ];
      }
      return {
        exists: true,
        ...(read.etag !== undefined ? { etag: read.etag } : {}),
        synthetic: false,
        nodes: [],
        behaviors: [],
        diagnostics,
        ...(role === 'engineer' && read.yaml !== undefined ? { yaml: read.yaml } : {}),
        readOnly: true,
      };
    }
    const def = read.def;
    const models = await this.#resolveModels(def);
    const statsMap = this.#statsMap(models);
    const binding = resolveTwinBindings(def, this.#catalog(), statsMap, TWIN_REL_PATH);
    const all = [
      ...[...models.values()].flatMap((m) => m.diagnostics),
      ...binding,
      twinDiag(
        'TWN-W001',
        def.synthetic === true
          ? 'twin fixture synthetic (GLB tổng hợp, X-011 mô hình thật chưa có) — chỉ quan sát read-only, không phải bằng chứng FAT'
          : '3D twin chỉ quan sát read-only — màu node/behavior theo tag/alarm mô phỏng, không phải bằng chứng FAT',
        TWIN_REL_PATH,
      ),
    ];
    if (updateProblems) {
      this.#lastProblems = [
        ...filterTwinDiagnosticsForRole(
          all.filter((d) => d.code !== 'TWN-W001'),
          def,
          'trainee',
        ),
        ...bookmarkProblems,
      ];
    }
    const scene = resolveTwinScene(def, role);
    for (const instDto of scene.models) {
      const resolved = models.get(instDto.id);
      const currentSha = resolved?.sha256 ?? resolved?.etag;
      if (currentSha !== undefined) instDto.sha256 = currentSha;
      if (resolved?.source !== undefined) instDto.source = resolved.source;
    }
    const nodes = twinNodesForRole(def, role);
    const visibleInstances = new Set(scene.models.map((m) => m.id));
    const visibleNodes = new Set(nodes.map((n) => n.id));
    const budget = estimateTwinSceneBudget(def, statsMap, {
      onlyInstances: visibleInstances,
      onlyNodes: visibleNodes,
    });
    const anyStats = scene.models.some((m) => models.get(m.id)?.stats !== undefined);
    const aggregate: TwinModelStatsDto = {
      bytes: budget.bytes,
      triangles: budget.triangles,
      drawnTriangles: budget.drawnTriangles,
      drawnVertices: budget.drawnVertices,
      primitives: budget.primitives,
      accessorBytes: budget.accessorBytes,
      textures: budget.textures,
      texturePixels: budget.texturePixels,
      glbNodes: budget.glbNodes,
      meshes: budget.meshes,
      materials: budget.materials,
      instances: budget.instances,
      drawCallsEstimate: budget.primitives,
    };
    const modelStats: TwinInstanceStatsDto[] = scene.models.flatMap((instDto) => {
      const resolved = models.get(instDto.id);
      const stats = resolved?.stats;
      if (stats === undefined) return [];
      const currentSha = resolved?.sha256 ?? resolved?.etag;
      return [
        {
          instanceId: instDto.id,
          bytes: stats.bytes,
          triangles: stats.triangles,
          drawnTriangles: stats.drawnTriangles ?? stats.triangles,
          drawnVertices: stats.drawnVertices ?? 0,
          primitives: stats.drawnPrimitives ?? stats.primitives,
          accessorBytes: stats.accessorBytes ?? 0,
          textures: stats.textures,
          texturePixels: stats.texturePixels,
          glbNodes: stats.glbNodes,
          meshes: stats.meshes,
          materials: stats.materials,
          instances: 1,
          drawCallsEstimate: stats.drawnPrimitives ?? stats.primitives,
          ...(currentSha !== undefined ? { sha256: currentSha } : {}),
          ...(instDto.pinnedSha256 !== undefined
            ? { pinnedSha256: instDto.pinnedSha256 }
            : {}),
          ...(resolved?.source !== undefined ? { source: resolved.source } : {}),
        },
      ];
    });
    return {
      exists: true,
      ...(read.etag !== undefined ? { etag: read.etag } : {}),
      ...(def.title !== undefined ? { title: def.title } : {}),
      synthetic: def.synthetic === true,
      scene,
      nodes,
      behaviors: twinBehaviorsForRole(def, role),
      diagnostics: [...filterTwinDiagnosticsForRole(all, def, role), ...bookmarkDiags],
      ...(anyStats ? { model: aggregate, modelStats } : {}),
      ...(role === 'engineer' && read.yaml !== undefined ? { yaml: read.yaml } : {}),
      readOnly: true,
    };
  }

  /** DTO scene đã lọc vai; vắng twin.yaml là exists:false hợp lệ. */
  async readScene(role: Role): Promise<TwinSceneDto> {
    return this.#dto(await this.#readDef(), role);
  }

  /** Validate YAML gửi lên (không ghi): schema + model + binding. */
  async validateYaml(yaml: string): Promise<TwinSceneDto> {
    if (Buffer.byteLength(yaml, 'utf8') > MAX_TWIN_YAML_BYTES) {
      throw new TwinServiceError([
        twinDiag(
          'TWN-E004',
          `twin.yaml gửi lên vượt trần ${String(MAX_TWIN_YAML_BYTES)} byte`,
          TWIN_REL_PATH,
        ),
      ]);
    }
    const parsed = parseTwinDef(yaml, TWIN_REL_PATH);
    // Validate bản nháp KHÔNG chạm Problems toàn cục (OQ-679): draft
    // hợp lệ không xóa lỗi thật, draft hỏng không rò snippet/id
    // internal vào Problems broadcast mọi vai.
    return this.#dto(
      {
        exists: true,
        etag: sha256Hex(yaml),
        yaml,
        ...(parsed.def !== undefined ? { def: parsed.def } : {}),
        diagnostics: parsed.diagnostics,
      },
      'engineer',
      false,
    );
  }

  /**
   * Ghi twin/twin.yaml: validate trước (lỗi error -> 422 không ghi
   * một phần; warning unbound được lưu kèm Problems), etag lệch
   * 409, atomic tmp+rename trong twin/, audit twin.write.
   */
  async writeScene(
    yaml: string,
    etag: string | undefined,
    ctx: AuthContext,
  ): Promise<TwinSceneDto> {
    const run = this.#writeQueue.then(() => this.#writeSceneInner(yaml, etag, ctx));
    this.#writeQueue = run.catch(() => undefined);
    return run;
  }

  async #writeSceneInner(
    yaml: string,
    etag: string | undefined,
    ctx: AuthContext,
  ): Promise<TwinSceneDto> {
    const validated = await this.validateYaml(yaml);
    const errors = validated.diagnostics.filter(
      (d) => d.severity === 'error',
    );
    if (validated.scene === undefined || errors.length > 0) {
      throw new TwinServiceError(
        errors.length > 0 ? errors : validated.diagnostics,
        422,
      );
    }
    await this.#checkWriteEtag(etag);
    const newEtag = await this.#atomicWriteYaml(yaml);
    this.#audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'twin.write',
      entity: TWIN_REL_PATH,
      detail: {
        etag: newEtag,
        nodes: validated.nodes.length,
        instances: validated.scene.models.length,
        behaviors: validated.behaviors.length,
        model: validated.scene.model,
      },
    });
    return this.readScene('engineer');
  }

  /** Containment + etag hiện hành khớp etag gửi (409 khi lệch). */
  async #checkWriteEtag(etag: string | undefined): Promise<ReadDef> {
    const problem = await this.#containmentProblem();
    if (problem !== undefined) throw new TwinServiceError([problem], 422);
    const current = await this.#readDef();
    if (current.etag !== undefined && etag !== current.etag) {
      throw new TwinServiceError(
        [
          twinDiag(
            'TWN-E001',
            `${TWIN_REL_PATH} đã đổi trên đĩa (etag lệch) — đọc lại rồi ghi`,
            TWIN_REL_PATH,
          ),
        ],
        409,
      );
    }
    if (current.etag === undefined && current.exists && etag !== undefined) {
      throw new TwinServiceError(
        [
          twinDiag(
            'TWN-E001',
            `${TWIN_REL_PATH} hiện không đọc được etag nhưng etag được gửi — đọc lại rồi ghi`,
            TWIN_REL_PATH,
          ),
        ],
        409,
      );
    }
    if (!current.exists && etag !== undefined) {
      throw new TwinServiceError(
        [
          twinDiag(
            'TWN-E001',
            `${TWIN_REL_PATH} chưa tồn tại nhưng etag được gửi — đọc lại rồi ghi`,
            TWIN_REL_PATH,
          ),
        ],
        409,
      );
    }
    return current;
  }

  async #atomicWriteYaml(yaml: string): Promise<string> {
    const twinDir = join(this.#projectDir, 'twin');
    await mkdir(twinDir, { recursive: true });
    const tmp = join(twinDir, `.twin.yaml.tmp-${randomUUID()}`);
    try {
      await writeFile(tmp, yaml, 'utf8');
      await rename(tmp, this.#twinPath());
    } catch (err) {
      await rm(tmp, { force: true }).catch(() => undefined);
      throw err;
    }
    return sha256Hex(yaml);
  }

  /**
   * Catalog mapping + gợi ý theo node vai được thấy (P6.6.2 Q1).
   * Route ép viewData (trainee 403); service chặn trainee lần nữa.
   * Gợi ý chỉ đề xuất — không đổi trạng thái/YAML.
   */
  async mappingCatalog(role: Role): Promise<TwinMappingCatalogDto> {
    if (role === 'trainee') {
      throw new TwinServiceError(
        [
          twinDiag(
            'TWN-E005',
            'catalog mapping twin chỉ engineer/instructor/witness xem; trainee chỉ xem twin read-only đã lọc internal',
            TWIN_REL_PATH,
          ),
        ],
        403,
      );
    }
    const read = await this.#readDef();
    const catalog = this.#catalog();
    const suggestions: TwinMappingCatalogDto['suggestions'] = {};
    const behaviorSuggestions: TwinMappingCatalogDto['behaviorSuggestions'] = {};
    if (read.def !== undefined) {
      const visibleIds = new Set(twinNodesForRole(read.def, role).map((n) => n.id));
      for (const node of read.def.nodes) {
        if (!visibleIds.has(node.id)) continue;
        suggestions[node.id] = suggestTwinMappings(node, catalog);
        // Gợi ý behavior draft theo vai (P6.6.4): chỉ node vai được
        // thấy; node internal không lộ gợi ý cho witness.
        const drafts = suggestTwinBehaviors(node, catalog, read.def.behaviors ?? []);
        if (drafts.length > 0) behaviorSuggestions[node.id] = drafts;
      }
    }
    return {
      ...(read.etag !== undefined ? { etag: read.etag } : {}),
      equipment: catalog.equipment.map((e) => ({ id: e.id })),
      tags: catalog.tags.map((t) => ({
        name: t.name,
        ...(t.unit !== undefined ? { unit: t.unit } : {}),
        kind: t.kind,
      })),
      alarms: catalog.alarms.map((a) => ({
        id: a.id,
        ...(a.equipment !== undefined ? { equipment: a.equipment } : {}),
      })),
      suggestions,
      behaviorSuggestions,
    };
  }

  /** Preview gán mapping một node (engineer, không ghi/không Problems). */
  async validateMapping(
    nodeId: string,
    assignment: TwinMappingAssignment,
  ): Promise<TwinMappingValidateDto> {
    const read = await this.#readDef();
    if (!read.exists || read.def === undefined) {
      throw new TwinServiceError(
        read.diagnostics.length > 0
          ? read.diagnostics
          : [
              twinDiag(
                'TWN-E006',
                `chưa có ${TWIN_REL_PATH} hợp lệ để gán mapping — tạo twin.yaml trước`,
                TWIN_REL_PATH,
              ),
            ],
        422,
      );
    }
    const models = await this.#resolveModels(read.def);
    const result = validateTwinMappingAssignment(
      read.def,
      nodeId,
      assignment,
      this.#catalog(),
      this.#statsMap(models),
      TWIN_REL_PATH,
    );
    const draftDef: TwinDef | undefined =
      result.draftNode === undefined
        ? undefined
        : {
            ...read.def,
            nodes: read.def.nodes.map((n) =>
              n.id === nodeId && result.draftNode !== undefined ? result.draftNode : n,
            ),
          };
    const draftNodeDto =
      draftDef === undefined
        ? undefined
        : twinNodesForRole(draftDef, 'engineer').find((n) => n.id === nodeId);
    return {
      nodeId,
      diagnostics: result.diagnostics,
      ...(draftNodeDto !== undefined ? { node: draftNodeDto } : {}),
    };
  }

  /**
   * Ghi mapping một node: bắt buộc xác nhận tường minh (gợi ý không
   * tự gán), áp YAML giữ comment, validate toàn bộ def mới trước
   * ghi, etag 409, atomic + audit twin.mapping.write.
   */
  async writeMapping(
    etag: string,
    nodeId: string,
    assignment: TwinMappingAssignment,
    confirmed: boolean,
    ctx: AuthContext,
  ): Promise<TwinSceneDto> {
    const run = this.#writeQueue.then(() =>
      this.#writeMappingInner(etag, nodeId, assignment, confirmed, ctx),
    );
    this.#writeQueue = run.catch(() => undefined);
    return run;
  }

  async #writeMappingInner(
    etag: string,
    nodeId: string,
    assignment: TwinMappingAssignment,
    confirmed: boolean,
    ctx: AuthContext,
  ): Promise<TwinSceneDto> {
    if (!confirmed) {
      throw new TwinServiceError(
        [
          twinDiag(
            'TWN-E005',
            `mapping node '${nodeId}' chưa được xác nhận tường minh — gợi ý theo tên chỉ đề xuất, engineer phải chọn đích và xác nhận mới ghi`,
            TWIN_REL_PATH,
          ),
        ],
        422,
      );
    }
    const current = await this.#checkWriteEtag(etag);
    if (!current.exists || current.def === undefined || current.yaml === undefined) {
      throw new TwinServiceError(
        current.diagnostics.length > 0
          ? current.diagnostics
          : [
              twinDiag(
                'TWN-E006',
                `chưa có ${TWIN_REL_PATH} hợp lệ để gán mapping`,
                TWIN_REL_PATH,
              ),
            ],
        422,
      );
    }
    // Node internal vẫn gán được bởi engineer (route editDefinitions);
    // vai thấp không tới được đây và catalog/DTO đã lọc internal.
    const applied = applyTwinMappingYaml(current.yaml, nodeId, assignment, TWIN_REL_PATH);
    if (applied.yaml === undefined) {
      throw new TwinServiceError(applied.diagnostics, 422);
    }
    const validated = await this.validateYaml(applied.yaml);
    const errors = validated.diagnostics.filter((d) => d.severity === 'error');
    if (validated.scene === undefined || errors.length > 0) {
      throw new TwinServiceError(
        errors.length > 0 ? errors : validated.diagnostics,
        422,
      );
    }
    // Etag kiểm lại ngay trước ghi (validate có thể lâu, đĩa có thể đổi).
    await this.#checkWriteEtag(etag);
    const newEtag = await this.#atomicWriteYaml(applied.yaml);
    this.#audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'twin.mapping.write',
      entity: TWIN_REL_PATH,
      detail: {
        etag: newEtag,
        node: nodeId,
        fields: Object.keys(assignment).sort().join(','),
      },
    });
    return this.readScene('engineer');
  }

  /**
   * Ghi một behavior draft đã xác nhận (P6.6.4 Q2): gợi ý theo vai
   * chỉ là nháp — bắt buộc confirmed tường minh, áp YAML giữ comment,
   * validate toàn bộ def mới trước ghi (đích/loại/đơn vị/xung đột
   * TWN-E008), etag 409, atomic + audit twin.behavior.write. Chỉ ghi
   * định nghĩa twin.yaml, không ghi tag/lệnh.
   */
  async writeBehavior(
    etag: string,
    behavior: TwinBehaviorDef,
    confirmed: boolean,
    ctx: AuthContext,
  ): Promise<TwinSceneDto> {
    const run = this.#writeQueue.then(() =>
      this.#writeBehaviorInner(etag, behavior, confirmed, ctx),
    );
    this.#writeQueue = run.catch(() => undefined);
    return run;
  }

  async #writeBehaviorInner(
    etag: string,
    behavior: TwinBehaviorDef,
    confirmed: boolean,
    ctx: AuthContext,
  ): Promise<TwinSceneDto> {
    if (!confirmed) {
      throw new TwinServiceError(
        [
          twinDiag(
            'TWN-E008',
            `behavior draft '${behavior.id}' chưa được xác nhận tường minh — gợi ý theo vai chỉ đề xuất, engineer phải duyệt/sửa và xác nhận mới ghi`,
            TWIN_REL_PATH,
          ),
        ],
        422,
      );
    }
    const current = await this.#checkWriteEtag(etag);
    if (!current.exists || current.def === undefined || current.yaml === undefined) {
      throw new TwinServiceError(
        current.diagnostics.length > 0
          ? current.diagnostics
          : [
              twinDiag(
                'TWN-E006',
                `chưa có ${TWIN_REL_PATH} hợp lệ để ghi behavior draft`,
                TWIN_REL_PATH,
              ),
            ],
        422,
      );
    }
    const applied = applyTwinBehaviorYaml(current.yaml, behavior, TWIN_REL_PATH);
    if (applied.yaml === undefined) {
      throw new TwinServiceError(applied.diagnostics, 422);
    }
    const validated = await this.validateYaml(applied.yaml);
    const errors = validated.diagnostics.filter((d) => d.severity === 'error');
    if (validated.scene === undefined || errors.length > 0) {
      throw new TwinServiceError(
        errors.length > 0 ? errors : validated.diagnostics,
        422,
      );
    }
    await this.#checkWriteEtag(etag);
    const newEtag = await this.#atomicWriteYaml(applied.yaml);
    this.#audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'twin.behavior.write',
      entity: TWIN_REL_PATH,
      detail: {
        etag: newEtag,
        behavior: behavior.id,
        node: behavior.node,
        kind: behavior.kind,
      },
    });
    return this.readScene('engineer');
  }

  /**
   * Bookmark camera theo dự án đã lọc vai (P6.6.3 Q1): engineer/
   * instructor đủ; witness/trainee bị lọc hẳn bookmark internal/chứa
   * ref internal phía server; def vắng/hỏng vai thấp nhận rỗng.
   * Trạng thái xem read-only — không ghi tag/journal/lệnh.
   */
  async readBookmarks(role: Role): Promise<TwinBookmarksDto> {
    const read = await this.#readDef();
    const file = await this.#readBookmarksFile();
    return {
      ...(file.etag !== undefined ? { etag: file.etag } : {}),
      bookmarks: twinBookmarksForRole(file.bookmarks ?? [], read.def, role),
      diagnostics: this.#bookmarkDiagnostics(read, file, role),
    };
  }

  /**
   * Ghi toàn bộ danh sách bookmark (engineer ở route): validate theo
   * def hiện hành trước ghi (ref ghost/internal không khai internal/
   * trần/id trùng -> TWN-E009 422 không ghi một phần), etag lệch 409,
   * atomic tmp+rename trong twin/, audit twin.bookmarks.write chỉ số
   * lượng + etag (không tên/ref — tên bookmark có thể chứa nội dung
   * internal).
   */
  async writeBookmarks(
    bookmarks: TwinBookmarkDef[],
    etag: string | undefined,
    ctx: AuthContext,
  ): Promise<TwinBookmarksDto> {
    const run = this.#writeQueue.then(() =>
      this.#writeBookmarksInner(bookmarks, etag, ctx),
    );
    this.#writeQueue = run.catch(() => undefined);
    return run;
  }

  async #writeBookmarksInner(
    bookmarks: TwinBookmarkDef[],
    etag: string | undefined,
    ctx: AuthContext,
  ): Promise<TwinBookmarksDto> {
    const read = await this.#readDef();
    if (!read.exists || read.def === undefined) {
      throw new TwinServiceError(
        [
          twinDiag(
            'TWN-E009',
            `chưa có ${TWIN_REL_PATH} hợp lệ để kiểm ref bookmark — tạo/sửa twin.yaml trước khi lưu bookmark`,
            TWIN_BOOKMARKS_REL_PATH,
          ),
        ],
        422,
      );
    }
    const errors = validateTwinBookmarks(bookmarks, read.def, TWIN_BOOKMARKS_REL_PATH);
    if (errors.length > 0) throw new TwinServiceError(errors, 422);
    await this.#checkBookmarksEtag(etag);
    const yaml =
      '# twin/bookmarks.yaml — bookmark camera trạng thái xem twin (P6.6.3).\n' +
      '# Engineer ghi qua API etag atomic; bookmark internal chỉ engineer/instructor đọc.\n' +
      stringifyYaml({ kind: 'twinBookmarks', version: 1, bookmarks });
    // Etag kiểm lại ngay trước ghi (validate/serialize có thể lâu).
    await this.#checkBookmarksEtag(etag);
    const twinDir = join(this.#projectDir, 'twin');
    await mkdir(twinDir, { recursive: true });
    const tmp = join(twinDir, `.bookmarks.yaml.tmp-${randomUUID()}`);
    try {
      await writeFile(tmp, yaml, 'utf8');
      await rename(tmp, this.#bookmarksPath());
    } catch (err) {
      await rm(tmp, { force: true }).catch(() => undefined);
      throw err;
    }
    const newEtag = sha256Hex(yaml);
    this.#audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'twin.bookmarks.write',
      entity: TWIN_BOOKMARKS_REL_PATH,
      detail: { etag: newEtag, bookmarks: bookmarks.length },
    });
    // Cập nhật Problems (bookmark mới hợp lệ -> hết chẩn đoán cũ).
    await this.readScene('engineer').catch(() => undefined);
    return this.readBookmarks('engineer');
  }

  async #checkBookmarksEtag(etag: string | undefined): Promise<void> {
    const problem = await this.#fileContainmentProblem(
      TWIN_BOOKMARKS_REL_PATH,
      this.#bookmarksPath(),
    );
    if (problem !== undefined) throw new TwinServiceError([problem], 422);
    const current = await this.#readBookmarksFile();
    if (current.exists && current.etag === undefined) {
      throw new TwinServiceError(
        current.diagnostics.length > 0
          ? current.diagnostics
          : [
              twinDiag(
                'TWN-E009',
                `'${TWIN_BOOKMARKS_REL_PATH}' hiện không đọc được — sửa file trên đĩa trước khi ghi đè`,
                TWIN_BOOKMARKS_REL_PATH,
              ),
            ],
        422,
      );
    }
    if (current.etag !== undefined && etag !== current.etag) {
      throw new TwinServiceError(
        [
          twinDiag(
            'TWN-E009',
            `'${TWIN_BOOKMARKS_REL_PATH}' đã đổi trên đĩa (etag lệch) — đọc lại rồi ghi`,
            TWIN_BOOKMARKS_REL_PATH,
          ),
        ],
        409,
      );
    }
    if (!current.exists && etag !== undefined) {
      throw new TwinServiceError(
        [
          twinDiag(
            'TWN-E009',
            `'${TWIN_BOOKMARKS_REL_PATH}' chưa tồn tại nhưng etag được gửi — đọc lại rồi ghi`,
            TWIN_BOOKMARKS_REL_PATH,
          ),
        ],
        409,
      );
    }
  }

  /**
   * Byte GLB một instance đã validate cho renderer (không instance =
   * instance đầu, tương thích P6.6.1). Instance internal + vai thấp
   * 403 thông báo chung; ngân sách tổng vượt trần không phục vụ byte
   * nào của scene; pin lệch/không giải được diagnostic tường minh.
   */
  async modelBytes(
    role: Role,
    instanceId?: string,
  ): Promise<{ bytes: Buffer; etag: string }> {
    const read = await this.#readDef();
    if (!read.exists) {
      throw new TwinServiceError(
        [
          twinDiag(
            'TWN-E006',
            `chưa có ${TWIN_REL_PATH} — tạo twin.yaml + model GLB trước khi mở màn 3D`,
            TWIN_REL_PATH,
          ),
        ],
        404,
      );
    }
    if (read.def === undefined) {
      throw new TwinServiceError(
        filterTwinDiagnosticsForRole(read.diagnostics, undefined, role),
        422,
      );
    }
    const instances = twinModelInstances(read.def);
    const target =
      instanceId === undefined
        ? instances[0]
        : instances.find((inst) => inst.id === instanceId);
    if (target === undefined) {
      throw new TwinServiceError(
        [
          twinDiag(
            'TWN-E007',
            instanceId === undefined
              ? 'scene twin không có instance model nào'
              : `instance '${instanceId}' không tồn tại trong scene twin`,
            TWIN_REL_PATH,
          ),
        ],
        404,
      );
    }
    if (target.internal === true && !canSeeTwinInternal(role)) {
      throw new TwinServiceError(
        [
          twinDiag(
            'TWN-E007',
            'instance model không khả dụng cho vai của bạn (lọc internal phía server)',
            TWIN_REL_PATH,
          ),
        ],
        403,
      );
    }
    const models = await this.#resolveModels(read.def);
    const statsMap = this.#statsMap(models);
    if (instances.every((inst) => statsMap.get(inst.id) !== undefined)) {
      const budget = estimateTwinSceneBudget(read.def, statsMap);
      if (budget.exceeded.length > 0) {
        const first = budget.exceeded[0] as { metric: string; total: number; limit: number };
        throw new TwinServiceError(
          filterTwinDiagnosticsForRole(
            [
              twinDiag(
                'TWN-E004',
                `scene twin ${first.metric} tổng ${String(first.total)} vượt trần ${String(first.limit)} (gồm mọi instance/clone) — không phục vụ model cho renderer vẽ vượt ngân sách`,
                TWIN_REL_PATH,
              ),
            ],
            read.def,
            role,
          ),
          422,
        );
      }
    }
    const model = models.get(target.id);
    if (model?.bytes === undefined || model.etag === undefined) {
      throw new TwinServiceError(
        filterTwinDiagnosticsForRole(
          model !== undefined && model.diagnostics.length > 0
            ? model.diagnostics
            : [twinDiag('TWN-E006', 'model twin không giải được', TWIN_REL_PATH)],
          read.def,
          role,
        ),
        422,
      );
    }
    return { bytes: model.bytes, etag: model.etag };
  }

}
