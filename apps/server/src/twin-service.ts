// 3D twin read-only service — @vcs/server (M6 §12, P6.6.1
// Q1–Q3=A, docs/plans/P6.6.1.md). Đọc/ghi twin/twin.yaml (vắng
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
import { sanitizeSymbolSvg } from '@vcs/hmi';
import { PACK_COMPAT_VERSION, scanPackRegistry } from '@vcs/packs';
import { validatePackProcessContent } from '@vcs/process';
import {
  MAX_GLB_BYTES,
  MAX_GLB_TRIANGLES,
  MAX_TWIN_YAML_BYTES,
  TWIN_REL_PATH,
  estimateTwinDrawCalls,
  estimateTwinDrawnTriangles,
  filterTwinDiagnosticsForRole,
  parseTwinDef,
  parseTwinModelRef,
  resolveTwinBindings,
  resolveTwinScene,
  twinNodesForRole,
  validateGlb,
  validatePackTwinContent,
  type GlbStats,
  type TwinCatalog,
} from '@vcs/twin';
import {
  twinDiag,
  type Diagnostic,
  type Role,
  type TwinDef,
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

interface ResolvedModel {
  bytes?: Buffer;
  etag?: string;
  stats?: GlbStats;
  diagnostics: Diagnostic[];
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
  #modelCache: { key: string; model: ResolvedModel } | undefined;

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

  /** twin/ không symlink thoát dự án, twin.yaml không symlink (mẫu process). */
  async #containmentProblem(): Promise<Diagnostic | undefined> {
    const twinDir = join(this.#projectDir, 'twin');
    try {
      const st = await lstat(twinDir);
      if (st.isSymbolicLink()) {
        // Mọi symlink twin/ đều từ chối (kể cả trỏ trong dự án):
        // ghi twin.yaml qua symlink sang thư mục khác là ghi ngoài
        // vị trí khai báo, cùng luật twin.yaml/model không symlink.
        return twinDiag(
          'TWN-E006',
          `'twin/' là symlink — từ chối đọc/ghi ${TWIN_REL_PATH} qua symlink, dùng thư mục thật trong dự án`,
          TWIN_REL_PATH,
        );
      } else if (!st.isDirectory()) {
        return twinDiag(
          'TWN-E006',
          `'twin' không phải thư mục — không đọc/ghi được ${TWIN_REL_PATH}`,
          TWIN_REL_PATH,
        );
      }
    } catch (err) {
      if (isMissing(err)) return undefined;
      return twinDiag(
        'TWN-E001',
        `không kiểm được 'twin/' (${err instanceof Error ? err.message : 'lỗi không rõ'}) — từ chối đọc/ghi lặng`,
        TWIN_REL_PATH,
      );
    }
    try {
      const st = await lstat(this.#twinPath());
      if (st.isSymbolicLink()) {
        return twinDiag(
          'TWN-E006',
          `'${TWIN_REL_PATH}' là symlink — từ chối đọc/ghi qua symlink`,
          TWIN_REL_PATH,
        );
      }
      if (!st.isFile()) {
        return twinDiag(
          'TWN-E001',
          `'${TWIN_REL_PATH}' không phải file thường — không coi là vắng lặng`,
          TWIN_REL_PATH,
        );
      }
    } catch (err) {
      if (isMissing(err)) return undefined;
      return twinDiag(
        'TWN-E001',
        `không kiểm được '${TWIN_REL_PATH}' (${err instanceof Error ? err.message : 'lỗi không rõ'})`,
        TWIN_REL_PATH,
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
      if (this.#modelCache?.key === cacheKey) return this.#modelCache.model;
      const bytes = await readFile(abs);
      const validated = validateGlb(bytes, path);
      const model: ResolvedModel = {
        ...(validated.ok ? { bytes, etag: sha256Hex(bytes) } : {}),
        ...(validated.stats !== undefined ? { stats: validated.stats } : {}),
        diagnostics: validated.diagnostics,
      };
      this.#modelCache = { key: cacheKey, model };
      return model;
    } catch (err) {
      if (isMissing(err)) {
        return {
          diagnostics: [
            twinDiag(
              'TWN-E006',
              `model '${path}' không tồn tại trong dự án — đặt GLB tự chứa vào twin/models/ hoặc sửa scene.model`,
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

  /** Model từ pack đã bật/built-in winner qua registry (hash ghim lock). */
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
        (e.status === 'enabled' || e.source === 'builtin'),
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
    if (this.#modelCache?.key === cacheKey) return this.#modelCache.model;
    const validated = validateGlb(file.data, `pack:${packId}/${path}`);
    const model: ResolvedModel = {
      ...(validated.ok ? { bytes: file.data, etag: sha256Hex(file.data) } : {}),
      ...(validated.stats !== undefined ? { stats: validated.stats } : {}),
      diagnostics: validated.diagnostics,
    };
    this.#modelCache = { key: cacheKey, model };
    return model;
  }

  async #resolveModel(def: TwinDef): Promise<ResolvedModel> {
    const ref = parseTwinModelRef(def.scene.model, 'project', TWIN_REL_PATH);
    if (ref.modelRef === undefined) return { diagnostics: ref.diagnostics };
    if (ref.modelRef.kind === 'project') return this.#projectModelBytes(ref.modelRef.path);
    if (ref.modelRef.kind === 'pack') {
      return this.#packModelBytes(ref.modelRef.packId, ref.modelRef.path);
    }
    return { diagnostics: ref.diagnostics };
  }

  #modelStatsDto(
    def: TwinDef,
    stats: GlbStats,
    role: Role,
  ): TwinModelStatsDto {
    return {
      bytes: stats.bytes,
      triangles: stats.triangles,
      drawnTriangles: estimateTwinDrawnTriangles(def, stats),
      textures: stats.textures,
      texturePixels: stats.texturePixels,
      glbNodes: stats.glbNodes,
      meshes: stats.meshes,
      materials: stats.materials,
      drawCallsEstimate: estimateTwinDrawCalls(
        stats.primitives,
        twinNodesForRole(def, role),
      ),
    };
  }

  async #dto(
    read: ReadDef,
    role: Role,
    updateProblems = true,
  ): Promise<TwinSceneDto> {
    if (!read.exists) {
      if (updateProblems) this.#lastProblems = [];
      return { exists: false, synthetic: false, nodes: [], diagnostics: [], readOnly: true };
    }
    if (read.def === undefined) {
      const diagnostics = filterTwinDiagnosticsForRole(read.diagnostics, undefined, role);
      if (updateProblems) {
        // Problems broadcast mọi vai: lọc như trainee (def hỏng ->
        // message chung, không snippet/id internal).
        this.#lastProblems = filterTwinDiagnosticsForRole(
          read.diagnostics.filter((d) => d.code !== 'TWN-W001'),
          undefined,
          'trainee',
        );
      }
      return {
        exists: true,
        ...(read.etag !== undefined ? { etag: read.etag } : {}),
        synthetic: false,
        nodes: [],
        diagnostics,
        ...(role === 'engineer' && read.yaml !== undefined ? { yaml: read.yaml } : {}),
        readOnly: true,
      };
    }
    const def = read.def;
    const model = await this.#resolveModel(def);
    const binding = resolveTwinBindings(def, this.#catalog(), model.stats, TWIN_REL_PATH);
    const all = [
      ...model.diagnostics,
      ...binding,
      twinDiag(
        'TWN-W001',
        def.synthetic === true
          ? 'twin fixture synthetic (GLB tổng hợp, X-011 mô hình thật chưa có) — chỉ quan sát read-only, không phải bằng chứng FAT'
          : '3D twin chỉ quan sát read-only — màu node theo tag/alarm mô phỏng, không phải bằng chứng FAT',
        TWIN_REL_PATH,
      ),
    ];
    if (updateProblems) {
      this.#lastProblems = filterTwinDiagnosticsForRole(
        all.filter((d) => d.code !== 'TWN-W001'),
        def,
        'trainee',
      );
    }
    return {
      exists: true,
      ...(read.etag !== undefined ? { etag: read.etag } : {}),
      ...(def.title !== undefined ? { title: def.title } : {}),
      synthetic: def.synthetic === true,
      scene: resolveTwinScene(def),
      nodes: twinNodesForRole(def, role),
      diagnostics: filterTwinDiagnosticsForRole(all, def, role),
      ...(model.stats !== undefined
        ? { model: this.#modelStatsDto(def, model.stats, role) }
        : {}),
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
    const newEtag = sha256Hex(yaml);
    this.#audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'twin.write',
      entity: TWIN_REL_PATH,
      detail: {
        etag: newEtag,
        nodes: validated.nodes.length,
        model: validated.scene.model,
      },
    });
    return this.readScene('engineer');
  }

  /** Byte GLB đã validate cho renderer; lỗi/vắng -> diagnostic tường minh. */
  async modelBytes(role: Role): Promise<{ bytes: Buffer; etag: string }> {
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
    const model = await this.#resolveModel(read.def);
    if (
      model.bytes !== undefined &&
      model.stats !== undefined &&
      estimateTwinDrawnTriangles(read.def, model.stats) > MAX_GLB_TRIANGLES
    ) {
      // Ngân sách clone/instance phía twin.yaml: không phục vụ byte
      // cho renderer vẽ vượt trần (diagnostic E004 ở DTO/Problems).
      throw new TwinServiceError(
        [
          twinDiag(
            'TWN-E004',
            `twin vẽ ước lượng ${String(estimateTwinDrawnTriangles(read.def, model.stats))} tam giác vượt trần ${String(MAX_GLB_TRIANGLES)} — giảm node lặp cùng modelNode lớn hoặc decimate model`,
            TWIN_REL_PATH,
          ),
        ],
        422,
      );
    }
    if (model.bytes === undefined || model.etag === undefined) {
      throw new TwinServiceError(
        filterTwinDiagnosticsForRole(
          model.diagnostics.length > 0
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
