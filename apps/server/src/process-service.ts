// Process Kit + Equipment DSL service — @vcs/server (M6 §11.1,
// P6.5.2 Q1–Q3=A, docs/plans/P6.5.2.md; P6.5.3 Q1–Q3=A
// docs/plans/P6.5.3.md). Đọc/ghi plant/process.yaml (vắng file =
// trạng thái hợp lệ, hành vi sim cũ nguyên vẹn), validate/run
// step-test chỉ-đọc (engine mới mỗi lượt, không rò trạng thái),
// shadow read-only cạnh sim (chỉ hàm đọc tag/observable, tuyệt đối
// không ghi ngược thiết bị/tag/journal, trạng thái transient tách
// snapshot), historian CSV đối chiếu + duyệt tay audit (không tự
// modelApproved/sửa params), equipment DSL từ pack đã bật + built-in
// core-equipment, golden witness chỉ pass/fail + đếm (không lộ
// expect/actual). Chưa modelApproved PRC-W001. Audit
// process.write/run/golden/historian.compare/historian.review.
// Quyền ép ở route.

import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { sanitizeSymbolSvg } from '@vcs/hmi';
import { PACK_COMPAT_VERSION, scanPackRegistry } from '@vcs/packs';
import {
  BLOCK_SPECS,
  MAX_PROCESS_YAML_BYTES,
  compareHistorian,
  compileEquipmentModel,
  compileProcessGraph,
  parseEquipmentModelYaml,
  parseProcessGraphYaml,
  runProcessGraph,
  validateEquipmentModelYaml,
  validateShadowBindings,
  type CompiledProcessGraph,
  type ProcessRunOptions,
  type ShadowCatalog,
} from '@vcs/process';
import {
  PROCESS_BLOCK_TYPES,
  processDiag,
  type Diagnostic,
  type EquipmentGoldenResultDto,
  type EquipmentModelSummaryDto,
  type HistorianCompareResultDto,
  type HistorianMappingDto,
  type HistorianReviewDto,
  type ProcessBlockCatalogDto,
  type ProcessGraphDef,
  type ProcessGraphDto,
  type ProcessRunResultDto,
  type ProcessShadowDto,
  type TagValue,
} from '@vcs/schemas';
import type { AuditSink, AuthContext } from './auth.js';
import { validatePackContentAll } from './twin-service.js';
import { ProcessShadow, type ProcessShadowCurrent } from './process-shadow.js';

export class ProcessServiceError extends Error {
  readonly diagnostics: Diagnostic[];
  readonly status: number;
  constructor(diagnostics: Diagnostic[], status = 422) {
    super(diagnostics.map((d) => `${d.code}: ${d.message}`).join('; '));
    this.name = 'ProcessServiceError';
    this.diagnostics = diagnostics;
    this.status = status;
  }
}

export interface ProcessServiceOptions {
  projectDir: string;
  librariesDir?: string;
  audit: AuditSink;
  /**
   * Nối shadow read-only (P6.5.3 Q2): catalog dự án để validate
   * binding + hàm CHỈ ĐỌC tag/observable. Vắng = không shadow
   * (test/CLI), binding không kiểm theo catalog thật.
   */
  shadow?: {
    catalog: () => ShadowCatalog;
    readTag: (name: string) => TagValue | undefined;
    readObservable: (equipment: string, key: string) => unknown;
    onDiagnostic?: (d: Diagnostic) => void;
  };
}

export interface ProcessRunInput {
  /** YAML đồ thị chạy thử; vắng = đọc plant/process.yaml. */
  yaml?: string;
  durationMs: number;
  stepMs?: number;
  seed?: number;
  inputs?: Record<string, number>;
  series?: Record<string, Array<{ atMs: number; value: number }>>;
  probe?: string[];
}

const PROCESS_REL_PATH = 'plant/process.yaml';

function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

/** Catalog 23 khối cho Model Studio canvas — một nguồn BLOCK_SPECS (P6.5.3 Q1). */
export function processBlockCatalog(): ProcessBlockCatalogDto[] {
  return PROCESS_BLOCK_TYPES.map((type) => {
    const spec = BLOCK_SPECS[type];
    return {
      type,
      inputs: [...spec.inputs],
      optionalInputs: [...(spec.optionalInputs ?? [])],
      outputs: [...spec.outputs],
      stateful: spec.stateful,
      description: spec.description,
      params: spec.params.map((p) => ({
        name: p.name,
        kind: p.kind,
        ...(p.default !== undefined
          ? {
              default:
                typeof p.default === 'object'
                  ? p.default.map((pair) => [pair[0], pair[1]] as [number, number])
                  : p.default,
            }
          : {}),
        ...(p.required === true ? { required: true } : {}),
        ...(p.min !== undefined ? { min: p.min } : {}),
        ...(p.max !== undefined ? { max: p.max } : {}),
        ...(p.exclusiveMin === true ? { exclusiveMin: true } : {}),
        ...(p.duration === true ? { duration: true } : {}),
      })),
    };
  });
}

function graphDto(
  exists: boolean,
  etag: string | undefined,
  def: ProcessGraphDef | undefined,
  graph: CompiledProcessGraph | undefined,
  diagnostics: Diagnostic[],
): ProcessGraphDto {
  const blocks =
    graph !== undefined
      ? graph.blocks.map((b) => ({
          id: b.id,
          type: b.type,
          inputs: b.inputRefs,
          params: b.params,
          ...(b.declaredUnit !== undefined ? { unit: b.declaredUnit } : {}),
          stateful: b.stateful,
          outputUnits: Object.fromEntries(
            Object.entries(b.outputUnits).filter(
              (entry): entry is [string, string] => entry[1] !== undefined,
            ),
          ),
        }))
      : (def?.blocks ?? []).map((b) => ({
          id: b.id,
          type: b.type,
          inputs: Object.fromEntries(
            Object.entries(
              typeof b.in === 'string' ? { in: b.in } : (b.in ?? {}),
            ).map(([k, v]) => [k, String(v)]),
          ),
          params: b.params ?? {},
          ...(b.unit !== undefined ? { unit: b.unit } : {}),
          stateful: BLOCK_SPECS[b.type].stateful,
          outputUnits: {},
        }));
  return {
    exists,
    ...(etag !== undefined ? { etag } : {}),
    stepMs: graph?.stepMs ?? def?.stepMs ?? 100,
    seed: graph?.seed ?? def?.seed ?? 1,
    blocks,
    outputs:
      graph?.outputs.map((o) => ({
        name: o.name,
        from: `${o.blockId}.${o.output}`,
        unit: o.unit,
      })) ??
      (def?.outputs ?? []).map((o) => ({
        name: o.name,
        from: o.from,
        ...(o.unit !== undefined ? { unit: o.unit } : {}),
      })),
    links: graph?.links ?? def?.links?.map((l) => ({
      to: l.to,
      from: l.from,
      scale: l.scale ?? 1,
      offset: l.offset ?? 0,
    })) ?? [],
    declaredInputs:
      graph?.declaredInputs ??
      (def?.inputs ?? []).map((i) => ({
        name: i.name,
        unit: i.unit,
        ...(i.default !== undefined ? { default: i.default } : {}),
      })),
    externalInputs: graph?.externalInputs ?? [],
    diagnostics,
    ...(def !== undefined ? { def } : {}),
    catalog: processBlockCatalog(),
    modelApproved: false,
  };
}

interface EquipmentModelSource {
  summary: EquipmentModelSummaryDto;
  yaml: string;
  path: string;
}

export class ProcessService {
  readonly #projectDir: string;
  readonly #librariesDir: string | undefined;
  readonly #audit: AuditSink;
  readonly #shadowCatalog: (() => ShadowCatalog) | undefined;
  readonly #shadow: ProcessShadow | undefined;
  #lastDiagnostics: Diagnostic[] = [];
  /** Đồ thị đã compile hiện tại cho shadow đọc mỗi bước sim (không I/O). */
  #current: ProcessShadowCurrent = {};
  /** Hàng đợi ghi process.yaml: hai PUT cùng etag không cùng qua kiểm rồi ghi đè lặng. */
  #writeQueue: Promise<unknown> = Promise.resolve();

  constructor(opts: ProcessServiceOptions) {
    this.#projectDir = resolve(opts.projectDir);
    this.#librariesDir = opts.librariesDir;
    this.#audit = opts.audit;
    this.#shadowCatalog = opts.shadow?.catalog;
    this.#shadow =
      opts.shadow === undefined
        ? undefined
        : new ProcessShadow({
            current: () => this.#current,
            catalog: opts.shadow.catalog,
            readTag: opts.shadow.readTag,
            readObservable: opts.shadow.readObservable,
            ...(opts.shadow.onDiagnostic !== undefined
              ? { onDiagnostic: opts.shadow.onDiagnostic }
              : {}),
          });
  }

  /** Component shadow để project-session đăng ký pha gateways; vắng khi không nối. */
  shadowComponent(): ProcessShadow | undefined {
    return this.#shadow;
  }

  /** Trạng thái shadow read-only (absent khi chưa nối/chưa có đồ thị). */
  shadowDto(): ProcessShadowDto {
    if (this.#shadow !== undefined) return this.#shadow.dto();
    return {
      state: 'absent',
      stepMs: this.#current.graph?.stepMs ?? 100,
      droppedSteps: 0,
      probe: {},
      outputs: {},
      linkSuggestions: [],
      alarms: [],
      trend: [],
      diagnostics: [
        processDiag(
          'PRC-W001',
          'process shadow chưa modelApproved — probe/trend/alarm/link chỉ gợi ý đọc, không ghi thiết bị/tag/journal, không dùng FAT/training official',
          PROCESS_REL_PATH,
        ),
      ],
      readOnly: true,
      modelApproved: false,
    };
  }

  /** Diagnostics process.yaml lần đọc gần nhất (Problems hợp nhất). */
  diagnostics(): Diagnostic[] {
    return this.#lastDiagnostics;
  }

  async refresh(): Promise<void> {
    await this.readGraph().catch(() => undefined);
  }

  #processPath(): string {
    return join(this.#projectDir, 'plant', 'process.yaml');
  }

  /**
   * Kiểm containment: plant/ không phải symlink trỏ ra ngoài dự án,
   * process.yaml không phải symlink. Trả diagnostic khi vi phạm.
   */
  async #containmentProblem(): Promise<Diagnostic | undefined> {
    const plantDir = join(this.#projectDir, 'plant');
    const isMissing = (err: unknown): boolean =>
      typeof err === 'object' && err !== null && (err as { code?: string }).code === 'ENOENT';
    try {
      const st = await lstat(plantDir);
      if (st.isSymbolicLink()) {
        const real = await realpath(plantDir);
        const rel = relative(this.#projectDir, real);
        if (rel.startsWith(`..${sep}`) || rel === '..') {
          return processDiag(
            'PRC-E001',
            `'plant/' là symlink trỏ ra ngoài dự án — từ chối đọc/ghi ${PROCESS_REL_PATH}`,
            PROCESS_REL_PATH,
          );
        }
      } else if (!st.isDirectory()) {
        return processDiag(
          'PRC-E001',
          `'plant' không phải thư mục — không đọc/ghi được ${PROCESS_REL_PATH}`,
          PROCESS_REL_PATH,
        );
      }
    } catch (err) {
      if (isMissing(err)) return undefined; // plant/ chưa có -> process.yaml vắng
      return processDiag(
        'PRC-E001',
        `không kiểm được 'plant/' (${err instanceof Error ? err.message : 'lỗi không rõ'}) — từ chối đọc/ghi ${PROCESS_REL_PATH} lặng`,
        PROCESS_REL_PATH,
      );
    }
    try {
      const st = await lstat(this.#processPath());
      if (st.isSymbolicLink()) {
        return processDiag(
          'PRC-E001',
          `'${PROCESS_REL_PATH}' là symlink — từ chối đọc/ghi qua symlink`,
          PROCESS_REL_PATH,
        );
      }
      if (!st.isFile()) {
        return processDiag(
          'PRC-E001',
          `'${PROCESS_REL_PATH}' không phải file thường (thư mục/thiết bị) — không coi là vắng lặng`,
          PROCESS_REL_PATH,
        );
      }
    } catch (err) {
      if (isMissing(err)) return undefined;
      return processDiag(
        'PRC-E001',
        `không kiểm được '${PROCESS_REL_PATH}' (${err instanceof Error ? err.message : 'lỗi không rõ'})`,
        PROCESS_REL_PATH,
      );
    }
    return undefined;
  }

  async #readYaml(): Promise<{
    yaml?: string;
    etag?: string;
    exists?: boolean;
    diagnostics: Diagnostic[];
  }> {
    const problem = await this.#containmentProblem();
    if (problem !== undefined) return { exists: true, diagnostics: [problem] };
    try {
      // Kiểm kích thước trước khi đọc: file vài GB trên đĩa không được
      // nạp hết vào bộ nhớ rồi mới báo vượt trần.
      const st = await stat(this.#processPath());
      if (st.size > MAX_PROCESS_YAML_BYTES) {
        return {
          exists: true,
          diagnostics: [
            processDiag(
              'PRC-E006',
              `'${PROCESS_REL_PATH}' ${String(st.size)} byte vượt trần ${String(MAX_PROCESS_YAML_BYTES)} byte`,
              PROCESS_REL_PATH,
            ),
          ],
        };
      }
    } catch (err) {
      if (
        typeof err === 'object' && err !== null &&
        (err as { code?: string }).code === 'ENOENT'
      ) {
        return { diagnostics: [] };
      }
      return {
        exists: true,
        diagnostics: [
          processDiag(
            'PRC-E001',
            `không đọc được '${PROCESS_REL_PATH}' (${err instanceof Error ? err.message : 'lỗi không rõ'}) — không coi là vắng lặng`,
            PROCESS_REL_PATH,
          ),
        ],
      };
    }
    let data: Buffer;
    try {
      data = await readFile(this.#processPath());
    } catch (err) {
      return {
        exists: true,
        diagnostics: [
          processDiag(
            'PRC-E001',
            `không đọc được '${PROCESS_REL_PATH}' (${err instanceof Error ? err.message : 'lỗi không rõ'})`,
            PROCESS_REL_PATH,
          ),
        ],
      };
    }
    if (data.length > MAX_PROCESS_YAML_BYTES) {
      return {
        etag: sha256Hex(data),
        diagnostics: [
          processDiag(
            'PRC-E006',
            `'${PROCESS_REL_PATH}' ${String(data.length)} byte vượt trần ${String(MAX_PROCESS_YAML_BYTES)} byte`,
            PROCESS_REL_PATH,
          ),
        ],
      };
    }
    return { yaml: data.toString('utf8'), etag: sha256Hex(data), exists: true, diagnostics: [] };
  }

  #compile(yaml: string): {
    def?: ProcessGraphDef;
    graph?: CompiledProcessGraph;
    diagnostics: Diagnostic[];
  } {
    const parsed = parseProcessGraphYaml(yaml, PROCESS_REL_PATH);
    if (parsed.def === undefined) return { diagnostics: parsed.diagnostics };
    const compiled = compileProcessGraph(parsed.def, PROCESS_REL_PATH);
    const diagnostics = [...compiled.diagnostics];
    // Shadow binding/links kiểm theo catalog dự án thật (P6.5.3 Q2):
    // lỗi binding hiện ở DTO/Problems + chặn ghi, nhưng đồ thị vẫn
    // xem/step-test được và shadow tự cô lập lúc chạy.
    if (compiled.graph !== undefined && this.#shadowCatalog !== undefined) {
      diagnostics.push(
        ...validateShadowBindings(compiled.graph, this.#shadowCatalog()),
      );
    }
    return {
      def: parsed.def,
      ...(compiled.graph !== undefined ? { graph: compiled.graph } : {}),
      diagnostics,
    };
  }

  async readGraph(): Promise<ProcessGraphDto> {
    const read = await this.#readYaml();
    if (read.yaml === undefined) {
      const dto = graphDto(
        read.exists === true,
        read.etag,
        undefined,
        undefined,
        read.diagnostics,
      );
      this.#lastDiagnostics = read.diagnostics;
      this.#current = read.etag !== undefined ? { etag: read.etag } : {};
      return dto;
    }
    const compiled = this.#compile(read.yaml);
    this.#lastDiagnostics = compiled.diagnostics;
    this.#current = {
      ...(read.etag !== undefined ? { etag: read.etag } : {}),
      ...(compiled.graph !== undefined ? { graph: compiled.graph } : {}),
    };
    return graphDto(true, read.etag, compiled.def, compiled.graph, compiled.diagnostics);
  }

  /** Validate YAML gửi lên (không ghi đĩa). */
  validateYaml(yaml: string): ProcessGraphDto {
    const compiled = this.#compile(yaml);
    return graphDto(true, sha256Hex(yaml), compiled.def, compiled.graph, compiled.diagnostics);
  }

  /**
   * Ghi plant/process.yaml: validate trước (lỗi -> 422 không ghi một
   * phần), etag lệch -> 409, ghi atomic tmp+rename trong plant/.
   */
  async writeGraph(
    yaml: string,
    etag: string | undefined,
    ctx: AuthContext,
  ): Promise<ProcessGraphDto> {
    // Tuần tự hóa trong tiến trình: kiểm etag + ghi là một đoạn tới
    // hạn, PUT thứ hai cùng etag cũ phải thấy etag mới và nhận 409.
    const run = this.#writeQueue.then(() => this.#writeGraphInner(yaml, etag, ctx));
    this.#writeQueue = run.catch(() => undefined);
    return run;
  }

  async #writeGraphInner(
    yaml: string,
    etag: string | undefined,
    ctx: AuthContext,
  ): Promise<ProcessGraphDto> {
    if (Buffer.byteLength(yaml, 'utf8') > MAX_PROCESS_YAML_BYTES) {
      throw new ProcessServiceError([
        processDiag(
          'PRC-E006',
          `process.yaml gửi lên vượt trần ${String(MAX_PROCESS_YAML_BYTES)} byte`,
          PROCESS_REL_PATH,
        ),
      ]);
    }
    const compiled = this.#compile(yaml);
    if (
      compiled.graph === undefined ||
      compiled.diagnostics.some((d) => d.severity === 'error')
    ) {
      throw new ProcessServiceError(compiled.diagnostics, 422);
    }
    const problem = await this.#containmentProblem();
    if (problem !== undefined) throw new ProcessServiceError([problem], 422);
    const current = await this.#readYaml();
    if (current.etag !== undefined && etag !== current.etag) {
      throw new ProcessServiceError(
        [
          processDiag(
            'PRC-E001',
            `${PROCESS_REL_PATH} đã đổi trên đĩa (etag lệch) — đọc lại rồi ghi`,
            PROCESS_REL_PATH,
          ),
        ],
        409,
      );
    }
    if (current.etag === undefined && etag !== undefined) {
      throw new ProcessServiceError(
        [
          processDiag(
            'PRC-E001',
            `${PROCESS_REL_PATH} chưa tồn tại nhưng etag được gửi — đọc lại rồi ghi`,
            PROCESS_REL_PATH,
          ),
        ],
        409,
      );
    }
    const plantDir = join(this.#projectDir, 'plant');
    await mkdir(plantDir, { recursive: true });
    const tmp = join(plantDir, `.process.yaml.tmp-${randomUUID()}`);
    try {
      await writeFile(tmp, yaml, 'utf8');
      await rename(tmp, this.#processPath());
    } catch (err) {
      await rm(tmp, { force: true }).catch(() => undefined);
      throw err;
    }
    const newEtag = sha256Hex(yaml);
    this.#lastDiagnostics = compiled.diagnostics;
    // Shadow nhận đồ thị mới ở bước sim kế (etag đổi -> dựng lại).
    this.#current = { etag: newEtag, graph: compiled.graph };
    this.#audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'process.write',
      entity: PROCESS_REL_PATH,
      detail: { etag: newEtag, blocks: compiled.graph.blocks.length },
    });
    return graphDto(true, newEtag, compiled.def, compiled.graph, compiled.diagnostics);
  }

  /** Step-test/run chỉ-đọc; audit process.run. */
  async run(input: ProcessRunInput, ctx: AuthContext): Promise<ProcessRunResultDto> {
    let yaml = input.yaml;
    if (yaml === undefined) {
      const read = await this.#readYaml();
      if (read.yaml === undefined) {
        throw new ProcessServiceError(
          read.diagnostics.length > 0
            ? read.diagnostics
            : [
                processDiag(
                  'PRC-E002',
                  `chưa có ${PROCESS_REL_PATH} — tạo đồ thị process trước khi chạy`,
                  PROCESS_REL_PATH,
                ),
              ],
          422,
        );
      }
      yaml = read.yaml;
    }
    const compiled = this.#compile(yaml);
    if (compiled.graph === undefined) {
      throw new ProcessServiceError(compiled.diagnostics, 422);
    }
    const opts: ProcessRunOptions = {
      durationMs: input.durationMs,
      ...(input.stepMs !== undefined ? { stepMs: input.stepMs } : {}),
      ...(input.seed !== undefined ? { seed: input.seed } : {}),
      ...(input.inputs !== undefined ? { inputs: input.inputs } : {}),
      ...(input.series !== undefined ? { series: input.series } : {}),
      ...(input.probe !== undefined ? { probe: input.probe } : {}),
    };
    const result = runProcessGraph(compiled.graph, opts);
    this.#audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'process.run',
      entity: PROCESS_REL_PATH,
      detail: {
        durationMs: input.durationMs,
        stepMs: result.stepMs,
        seed: result.seed,
        samples: result.samples.length,
        ok: result.ok,
      },
    });
    return {
      samples: result.samples,
      stride: result.stride,
      stepMs: result.stepMs,
      seed: result.seed,
      diagnostics: result.diagnostics,
      modelApproved: false,
    };
  }

  /**
   * Historian CSV đối chiếu chỉ-đọc (P6.5.3 Q3): replay đồ thị đã
   * lưu bằng series đầu vào từ CSV, chỉ số RMSE/MAE/max/bias + báo
   * cáo HTML/CSV đã escape/chống injection. Không sửa params, không
   * modelApproved. Audit process.historian.compare.
   */
  async historianCompare(
    input: {
      csv: string;
      mapping: HistorianMappingDto;
      stepMs?: number;
      seed?: number;
    },
    ctx: AuthContext,
  ): Promise<HistorianCompareResultDto> {
    const read = await this.#readYaml();
    if (read.yaml === undefined) {
      throw new ProcessServiceError(
        read.diagnostics.length > 0
          ? read.diagnostics
          : [
              processDiag(
                'PRC-E002',
                `chưa có ${PROCESS_REL_PATH} — tạo đồ thị process trước khi đối chiếu historian`,
                PROCESS_REL_PATH,
              ),
            ],
        422,
      );
    }
    const compiled = this.#compile(read.yaml);
    if (compiled.graph === undefined) {
      throw new ProcessServiceError(compiled.diagnostics, 422);
    }
    const outcome = compareHistorian(compiled.graph, input.csv, input.mapping, {
      ...(input.stepMs !== undefined ? { stepMs: input.stepMs } : {}),
      ...(input.seed !== undefined ? { seed: input.seed } : {}),
    });
    if (outcome.result === undefined) {
      throw new ProcessServiceError(outcome.diagnostics, 422);
    }
    this.#audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'process.historian.compare',
      entity: PROCESS_REL_PATH,
      detail: {
        csvSha256: outcome.result.csvSha256,
        rows: outcome.result.rows,
        probes: outcome.result.probes.map((probe) => ({
          target: probe.target,
          rmse: probe.rmse,
          maxAbsError: probe.maxAbsError,
          n: probe.n,
        })),
      },
    });
    return outcome.result;
  }

  /**
   * Duyệt tay historian (chỉ engineer, ép ở route): ghi audit nhận
   * xét + hash CSV + chỉ số tóm tắt. TUYỆT ĐỐI không đổi
   * modelApproved, không sửa params/process.yaml.
   */
  historianReview(
    input: {
      csvSha256: string;
      note: string;
      summary: HistorianReviewDto['summary'];
    },
    ctx: AuthContext,
  ): HistorianReviewDto {
    this.#audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'process.historian.review',
      entity: PROCESS_REL_PATH,
      detail: {
        csvSha256: input.csvSha256,
        note: input.note,
        summary: input.summary,
        modelApproved: false,
      },
    });
    return {
      csvSha256: input.csvSha256,
      note: input.note,
      summary: input.summary,
      reviewedBy: ctx.actor,
      modelApproved: false,
    };
  }

  async #equipmentSources(): Promise<EquipmentModelSource[]> {
    const registry = await scanPackRegistry({
      projectDir: this.#projectDir,
      ...(this.#librariesDir !== undefined ? { librariesDir: this.#librariesDir } : {}),
      sanitizeSvg: sanitizeSymbolSvg,
      validateContent: validatePackContentAll,
      vcsVersion: PACK_COMPAT_VERSION,
    });
    // Pack đã bật (winner) trước, built-in sau; trùng id lấy bản đầu
    // (pack dự án/workspace đã bật ghi đè built-in cùng model id).
    const entries = registry.entries.filter(
      (e) =>
        e.winner &&
        e.pack !== undefined &&
        (e.status === 'enabled' || e.source === 'builtin'),
    );
    entries.sort((a, b) =>
      a.source === 'builtin' ? 1 : b.source === 'builtin' ? -1 : 0,
    );
    const out: EquipmentModelSource[] = [];
    const seen = new Set<string>();
    for (const entry of entries) {
      for (const file of entry.pack?.files ?? []) {
        if (!/^equipment-models\/[^/]+\.ya?ml$/.test(file.path)) continue;
        const yaml = file.data.toString('utf8');
        const parsed = parseEquipmentModelYaml(yaml, file.path);
        if (parsed.def === undefined) continue; // mô tả catalog/không phải DSL
        if (seen.has(parsed.def.id)) continue;
        seen.add(parsed.def.id);
        const compiled = compileEquipmentModel(parsed.def, file.path);
        out.push({
          yaml,
          path: file.path,
          summary: {
            id: parsed.def.id,
            title: parsed.def.title,
            source: `${entry.source}:${entry.id}@${entry.version}`,
            roles: parsed.def.roles.map((r) => ({
              name: r.name,
              kind: r.kind,
              dataType: r.dataType,
            })),
            observables: (parsed.def.observables ?? []).map((o) => o.key),
            faults: (parsed.def.faults ?? []).map((f) => f.id),
            params: (parsed.def.params ?? []).map((p) => ({
              name: p.name,
              type: p.type,
              default: p.default,
              ...(p.unit !== undefined ? { unit: p.unit } : {}),
            })),
            golden: {
              stepMs: parsed.def.golden.stepMs,
              durationMs: parsed.def.golden.durationMs,
              expectPoints: parsed.def.golden.expect.length,
              hash: parsed.def.golden.hash,
            },
            diagnostics: compiled.diagnostics,
            modelApproved: false,
          },
        });
      }
    }
    return out;
  }

  async equipmentModels(): Promise<{ models: EquipmentModelSummaryDto[] }> {
    const sources = await this.#equipmentSources();
    return { models: sources.map((s) => s.summary) };
  }

  /** Chạy golden một model; witness chỉ nhận pass/fail + vị trí lệch. */
  async runGolden(id: string, ctx: AuthContext): Promise<EquipmentGoldenResultDto> {
    const sources = await this.#equipmentSources();
    const found = sources.find((s) => s.summary.id === id);
    if (found === undefined) {
      throw new ProcessServiceError(
        [
          processDiag(
            'PRC-E002',
            `không thấy equipment model DSL '${id}' trong pack đã bật/built-in`,
          ),
        ],
        404,
      );
    }
    const result = validateEquipmentModelYaml(found.yaml, found.path);
    const golden = result.golden;
    const witness = ctx.role === 'witness';
    this.#audit({
      actor: ctx.actor,
      role: ctx.role,
      action: 'process.golden',
      entity: id,
      detail: { pass: golden?.pass ?? false, checked: golden?.checked ?? 0 },
    });
    return {
      id,
      pass: golden?.pass ?? false,
      checked: golden?.checked ?? 0,
      mismatches: (golden?.mismatches ?? []).map((m) =>
        witness
          ? { atMs: m.atMs, key: m.key }
          : {
              atMs: m.atMs,
              key: m.key,
              expected: m.expected,
              ...(m.actual !== undefined ? { actual: m.actual } : {}),
            },
      ),
      // Witness: diagnostic PRC-E007 gốc chứa kỳ vọng/thực tế điểm
      // lệch đầu tiên — lược giá trị như mismatches, chỉ giữ mã +
      // thông điệp chung (đáp án nội bộ không rò qua diagnostics).
      diagnostics: witness
        ? result.diagnostics.map((d) =>
            d.code === 'PRC-E007'
              ? { ...d, message: `model '${id}' golden lệch (chi tiết kỳ vọng/thực tế chỉ engineer/instructor)` }
              : d,
          )
        : result.diagnostics,
      modelApproved: false,
    };
  }
}

