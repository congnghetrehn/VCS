// VerifyService — @vcs/server (M6 §9.2/§9.5, P6.3.3): biên I/O trình
// sinh test + coverage. Đọc tươi dự án mỗi lần gọi (equipment/tags/
// bindings/template/sequence/C&E/config/manifest/test sẵn có/bằng
// chứng .vcs/test-runs), lõi thuần @vcs/testing. Apply giao dịch:
// token preview + tick ghi đè/xóa đúng danh sách (Q1), manifest ghi
// cuối, lỗi rollback byte cũ. Symlink thoát gốc bị chặn realpath.
// Dùng chung API/CLI parity.

import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
} from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ExcelJS from 'exceljs';
import { stringify as stringifyYaml } from 'yaml';
import {
  parseSequenceYaml,
  parseTopologyFile,
  sequenceHash,
} from '@vcs/analysis';
import {
  DEFAULT_VERIFY_CONFIG,
  VF_CATALOG,
  diag,
  equipmentFileSchema,
  generateOptionsSchema,
  generatedManifestSchema,
  isProjectRelativePath,
  parseYamlWithSchema,
  projectSchema,
  tagsFileSchema,
  TAGS_SHAPE,
  verifyConfigSchema,
  type CoverageResponse,
  type Diagnostic,
  type GenerateApplyResponse,
  type GenerateFilePlan,
  type GenerateOptions,
  type GenerateOptionsResponse,
  type GeneratePreviewResponse,
  type GeneratedManifest,
  type GeneratedManifestEntry,
  type ScenarioSet,
  type TopologyFile,
  type VerifyConfig,
  type VerifyConfigResponse,
} from '@vcs/schemas';
import {
  applicableEquipment,
  buildCandidates,
  buildLegacyMotorCandidate,
  buildScenarioLibrary,
  ceMatrixSchema,
  classifyManifestDrift,
  computeCoverage,
  coreScenarioEntries,
  coverageToCsv,
  emptyBindings,
  entryFromYaml,
  isLegacyPlantScenario,
  generateCeTests,
  loadBindings,
  loadScenarioSetsYaml,
  parseEvidenceResults,
  parseExistingTests,
  parseRequirementsYaml,
  resolveSetTestIds,
  planGeneration,
  regenerateRecipe,
  reserializeCandidate,
  sha256Hex as testingSha256Hex,
  testSignature,
  type CandidateFile,
  type CoverageUniverse,
  type EvidenceTest,
  type ExistingFile,
  type GenerateContext,
  type GenerationPlan,
  type TestBody,
} from '@vcs/testing';
import { sha256Hex, writeAtomicFile } from './data-service.js';

export const VERIFY_CONFIG_PATH = 'verify/verify.yaml';
export const GENERATED_MANIFEST_PATH = 'tests/generated/manifest.yaml';

export class VerifyServiceError extends Error {
  readonly status: number;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    const first = diagnostics[0] ?? diag('VF-E010', 'error', 'lỗi verify service');
    super(`${first.code}: ${first.message}`);
    this.status = status;
    this.diagnostics = diagnostics;
  }
  get diagnostic(): Diagnostic {
    return this.diagnostics[0] as Diagnostic;
  }
}

function vfError(status: number, code: string, message: string, file?: string): VerifyServiceError {
  return new VerifyServiceError(status, [
    diag(code, 'error', message, file !== undefined ? { file } : undefined, VF_CATALOG.get(code)?.hint),
  ]);
}

interface LoadedProject {
  ctx: GenerateContext;
  config: VerifyConfig;
  configEtag: string | null;
  manifest?: GeneratedManifest;
  manifestEtag: string | null;
  existingGenerated: ExistingFile[];
  otherTests: TestBody[];
  allTests: TestBody[];
  requirements: { id: string; title?: string }[];
  diagnostics: Diagnostic[];
}

const MAX_EVIDENCE_FILES = 200;
const MAX_EVIDENCE_BYTES = 20 * 1024 * 1024;
const YAML_PREVIEW_CAP = 20000;

export interface VerifyEvidence {
  tests: EvidenceTest[];
  files: number;
  runs: number;
}

export class VerifyService {
  readonly dir: string;
  readonly #evidenceProvider: (() => VerifyEvidence) | undefined;

  constructor(dir: string, opts?: { evidenceProvider?: () => VerifyEvidence }) {
    this.dir = dir;
    this.#evidenceProvider = opts?.evidenceProvider;
  }

  /** Đường tuyệt đối trong dự án; chặn symlink thoát gốc (realpath). */
  #abs(rel: string): string | null {
    if (!isProjectRelativePath(rel) && !rel.startsWith('.vcs/')) return null;
    const root = resolve(this.dir);
    const abs = join(root, ...rel.split('/'));
    let probe = abs;
    while (!existsSync(probe) && probe !== root) probe = dirname(probe);
    try {
      const real = realpathSync(probe);
      const rootReal = existsSync(root) ? realpathSync(root) : root;
      const relReal = relative(rootReal, real);
      if (relReal === '..' || relReal.startsWith(`..${sep}`)) return null;
    } catch {
      return null;
    }
    return abs;
  }

  #read(rel: string): string | undefined {
    const abs = this.#abs(rel);
    if (abs === null) return undefined;
    try {
      return readFileSync(abs, 'utf8');
    } catch {
      return undefined;
    }
  }

  #escaped(rel: string): boolean {
    const abs = join(resolve(this.dir), ...rel.split('/'));
    return existsSync(abs) && this.#abs(rel) === null;
  }

  #listYaml(relDir: string): string[] {
    if (this.#abs(relDir) === null) return [];
    try {
      return readdirSync(join(this.dir, ...relDir.split('/')))
        .filter((n) => /\.ya?ml$/i.test(n))
        .sort();
    } catch {
      return [];
    }
  }

  #walkTestFiles(relDir: string, out: string[], depth = 0): void {
    if (depth > 6 || this.#abs(relDir) === null) return;
    let entries;
    try {
      entries = readdirSync(join(this.dir, ...relDir.split('/')), {
        withFileTypes: true,
      });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const rel = `${relDir}/${entry.name}`;
      if (entry.isDirectory()) this.#walkTestFiles(rel, out, depth + 1);
      else if (entry.isFile() && entry.name.endsWith('.test.yaml')) out.push(rel);
    }
  }

  #loadConfig(diagnostics: Diagnostic[]): { config: VerifyConfig; etag: string | null } {
    const text = this.#read(VERIFY_CONFIG_PATH);
    if (text === undefined) {
      if (this.#escaped('verify')) {
        diagnostics.push(
          diag('VF-E010', 'error', 'thư mục verify/ thoát gốc dự án qua symlink — bị chặn', { file: 'verify' }, VF_CATALOG.get('VF-E010')?.hint),
        );
      }
      return { config: DEFAULT_VERIFY_CONFIG, etag: null };
    }
    const parsed = parseYamlWithSchema(VERIFY_CONFIG_PATH, text, verifyConfigSchema);
    if (parsed.value === undefined) {
      diagnostics.push(
        ...parsed.diagnostics.map((d) => ({ ...d, code: 'VF-E010' })),
      );
      return { config: DEFAULT_VERIFY_CONFIG, etag: sha256Hex(text) };
    }
    return { config: parsed.value, etag: sha256Hex(text) };
  }

  #loadManifest(
    diagnostics: Diagnostic[],
  ): { manifest?: GeneratedManifest; etag: string | null } {
    const text = this.#read(GENERATED_MANIFEST_PATH);
    if (text === undefined) return { etag: null };
    const parsed = parseYamlWithSchema(
      GENERATED_MANIFEST_PATH,
      text,
      generatedManifestSchema,
    );
    if (parsed.value === undefined) {
      diagnostics.push(
        ...parsed.diagnostics.map((d) => ({ ...d, code: 'VF-E010' })),
      );
      return { etag: sha256Hex(text) };
    }
    return { manifest: parsed.value, etag: sha256Hex(text) };
  }

  #load(): LoadedProject {
    const diagnostics: Diagnostic[] = [];
    let plantRel = 'plant/equipment.yaml';
    let tagsRel = 'tags/tags.yaml';
    const projectText = this.#read('vcs.project.yaml');
    if (projectText !== undefined) {
      const parsed = parseYamlWithSchema('vcs.project.yaml', projectText, projectSchema);
      if (parsed.value !== undefined) {
        plantRel = parsed.value.files.plant;
        tagsRel = parsed.value.files.tags;
      }
    }
    let equipment: GenerateContext['equipment'] = [];
    const plantText = this.#read(plantRel);
    if (plantText !== undefined) {
      const parsed = parseYamlWithSchema(plantRel, plantText, equipmentFileSchema);
      equipment = parsed.value ?? [];
      diagnostics.push(...parsed.diagnostics.filter((d) => d.severity === 'error'));
    }
    let tags: GenerateContext['tags'] = [];
    const tagsText = this.#read(tagsRel);
    if (tagsText !== undefined) {
      const parsed = parseYamlWithSchema(tagsRel, tagsText, tagsFileSchema, {
        shape: TAGS_SHAPE,
      });
      tags = parsed.value?.tags ?? [];
      diagnostics.push(...parsed.diagnostics.filter((d) => d.severity === 'error'));
    }
    // Ma trận C&E trước bindings (resolver cần matrix).
    let ce: GenerateContext['ce'];
    const cePath = 'tests/ce-matrix.normalized.yaml';
    const ceText = this.#read(cePath);
    if (ceText !== undefined) {
      const parsed = parseYamlWithSchema(cePath, ceText, ceMatrixSchema);
      if (parsed.value !== undefined) {
        ce = {
          matrix: parsed.value as GenerateContext['ce'] extends { matrix: infer M } ? M : never,
          path: cePath,
          hash: sha256Hex(ceText),
        };
      } else {
        diagnostics.push(...parsed.diagnostics.filter((d) => d.severity === 'error'));
      }
    }
    let bindings = emptyBindings();
    const bindingsText = this.#read('tests/bindings.yaml');
    if (bindingsText !== undefined) {
      const loaded = loadBindings(
        bindingsText,
        { tags, equipment, ...(ce !== undefined ? { matrix: ce.matrix } : {}) },
        'tests/bindings.yaml',
      );
      if (loaded.bindings !== undefined) bindings = loaded.bindings;
      else diagnostics.push(...loaded.diagnostics);
    }
    // Template dự án scenarios/*.yaml + pack lõi. Plant scenario M2
    // legacy cùng namespace (name/steps/expects|simulation, không
    // kind) không phải template — bỏ qua không diagnostic (consumer
    // riêng là CLI `vcs plant`); có kind/lai/không khớp hình vẫn parse
    // template và báo VF-E001 như cũ (HOTFIX 2026-12-24 §2.4).
    const projectEntries = [];
    for (const file of this.#listYaml('scenarios')) {
      const rel = `scenarios/${file}`;
      const text = this.#read(rel);
      if (text === undefined) continue;
      if (isLegacyPlantScenario(text)) continue;
      const { entry, diagnostics: diags } = entryFromYaml(text, 'project', rel);
      diagnostics.push(...diags);
      if (entry !== undefined) projectEntries.push(entry);
    }
    const library = buildScenarioLibrary(coreScenarioEntries(), projectEntries);
    diagnostics.push(...library.diagnostics);
    // Sequences.
    const sequences: GenerateContext['sequences'] = [];
    for (const file of this.#listYaml('sequences')) {
      const rel = `sequences/${file}`;
      const text = this.#read(rel);
      if (text === undefined) continue;
      const parsed = parseSequenceYaml(text, rel);
      diagnostics.push(...parsed.diagnostics.filter((d) => d.severity === 'error'));
      if (parsed.sequence !== undefined) {
        sequences.push({ def: parsed.sequence, hash: sequenceHash(parsed.sequence) });
      }
    }
    sequences.sort((a, b) => (a.def.id < b.def.id ? -1 : 1));
    const slash = plantRel.lastIndexOf('/');
    const topologyRel =
      slash >= 0 ? `${plantRel.slice(0, slash)}/topology.yaml` : 'topology.yaml';
    let topology: TopologyFile | undefined;
    const topologyText = this.#read(topologyRel);
    if (topologyText !== undefined) {
      const parsed = parseTopologyFile(topologyText, topologyRel);
      topology = parsed.file;
    }
    const { config, etag: configEtag } = this.#loadConfig(diagnostics);
    const { manifest, etag: manifestEtag } = this.#loadManifest(diagnostics);
    // Test sẵn có: generated riêng, còn lại (manual/recorded/gốc) pool dedupe.
    const testPaths: string[] = [];
    this.#walkTestFiles('tests', testPaths);
    const existingGenerated: ExistingFile[] = [];
    const otherTests: TestBody[] = [];
    const allTests: TestBody[] = [];
    for (const path of testPaths) {
      const text = this.#read(path);
      if (text === undefined) continue;
      const parsed = parseExistingTests(text, path);
      diagnostics.push(...parsed.diagnostics);
      allTests.push(...parsed.tests);
      if (path.startsWith('tests/generated/')) {
        existingGenerated.push({ path, text, tests: parsed.tests });
      } else {
        otherTests.push(...parsed.tests);
      }
    }
    let requirements: { id: string; title?: string }[] = [];
    const reqText = this.#read('tests/requirements.yaml');
    if (reqText !== undefined) {
      const parsed = parseRequirementsYaml(reqText, 'tests/requirements.yaml');
      if (parsed.requirements !== undefined) requirements = parsed.requirements;
      for (const e of parsed.errors) {
        diagnostics.push(diag('VF-E010', 'error', e, { file: 'tests/requirements.yaml' }, VF_CATALOG.get('VF-E010')?.hint));
      }
    }
    return {
      ctx: {
        entries: library.entries,
        equipment,
        tags,
        bindings,
        sequences,
        ...(ce !== undefined ? { ce } : {}),
        ...(topology !== undefined ? { topology } : {}),
      },
      config,
      configEtag,
      ...(manifest !== undefined ? { manifest } : {}),
      manifestEtag,
      existingGenerated,
      otherTests,
      allTests,
      requirements,
      diagnostics,
    };
  }

  /** GET config: verify.yaml + etag (vắng file → mặc định, etag null). */
  getConfig(): VerifyConfigResponse {
    const diagnostics: Diagnostic[] = [];
    const { config, etag } = this.#loadConfig(diagnostics);
    return { config, etag, exists: etag !== null, diagnostics };
  }

  /** PUT config: etag 409 khi lệch; ghi atomic. */
  saveConfig(config: VerifyConfig, etag: string | null): VerifyConfigResponse {
    const parsed = verifyConfigSchema.safeParse(config);
    if (!parsed.success) {
      throw new VerifyServiceError(
        422,
        parsed.error.issues.map((i) =>
          diag('VF-E010', 'error', `verify.yaml sai tại ${i.path.join('.') || '(gốc)'}: ${i.message}`, { file: VERIFY_CONFIG_PATH }, VF_CATALOG.get('VF-E010')?.hint),
        ),
      );
    }
    const current = this.#read(VERIFY_CONFIG_PATH);
    const currentEtag = current === undefined ? null : sha256Hex(current);
    if (etag !== currentEtag) {
      throw vfError(409, 'VF-E010', `etag ${VERIFY_CONFIG_PATH} đã lệch — đọc lại trước khi lưu`, VERIFY_CONFIG_PATH);
    }
    const abs = this.#abs(VERIFY_CONFIG_PATH);
    if (abs === null) throw vfError(400, 'VF-E010', 'đường verify/verify.yaml thoát gốc dự án', VERIFY_CONFIG_PATH);
    const text = stringifyYaml(parsed.data, { lineWidth: 0 });
    writeAtomicFile(abs, Buffer.from(text, 'utf8'));
    return { config: parsed.data, etag: sha256Hex(text), exists: true, diagnostics: [] };
  }

  /** Drift manifest/legacy cho options/check/Problems. */
  #drift(loaded: LoadedProject): { path: string; status: GenerateFilePlan['status']; reason?: string }[] {
    const regenerated = new Map<string, CandidateFile | undefined>();
    for (const entry of loaded.manifest?.entries ?? []) {
      let file = regenerateRecipe(loaded.ctx, entry.recipe, entry.path).file;
      // File ghi sau dedupe skipExact thiếu test trùng chữ ký: tái sinh
      // phải loại đúng excludedTests (id + chữ ký) mới so byte đúng;
      // test mới/chữ ký đổi không bị loại → vẫn lộ stale.
      if (file !== undefined && (entry.excludedTests?.length ?? 0) > 0) {
        const excluded = new Map(
          (entry.excludedTests ?? []).map((e) => [e.id, e.signature]),
        );
        const kept = file.tests.filter(
          (t) => excluded.get(t.id) !== testSignature(t),
        );
        if (kept.length !== file.tests.length) {
          file = reserializeCandidate(loaded.ctx, file, kept);
        }
      }
      regenerated.set(entry.path, file);
    }
    const drift = classifyManifestDrift({
      ...(loaded.manifest !== undefined ? { manifest: loaded.manifest } : {}),
      existingGenerated: loaded.existingGenerated,
      regenerated,
    });
    if (loaded.manifest === undefined) {
      // Nhận nuôi legacy: ce/motor khớp tái sinh → adoptable thay orphan.
      for (const item of drift) {
        if (item.status !== 'orphan') continue;
        const existing = loaded.existingGenerated.find((f) => f.path === item.path);
        if (existing === undefined) continue;
        let candidate: CandidateFile | undefined;
        if (item.path === 'tests/generated/ce.test.yaml' && loaded.ctx.ce !== undefined) {
          candidate = buildCandidates(
            loaded.ctx,
            generateOptionsSchema.parse({ sources: { templates: false, sequences: false, ce: true } }),
            loaded.config,
          ).files[0];
        } else if (/^tests\/generated\/motor\/[^/]+\.test\.yaml$/.test(item.path)) {
          const eqId = item.path.split('/').pop()?.replace('.test.yaml', '') ?? '';
          candidate = buildLegacyMotorCandidate(loaded.ctx, eqId).file;
        }
        if (candidate !== undefined && candidate.yaml === existing.text) {
          item.status = 'adoptable';
          item.reason = 'file legacy khớp tái sinh — nhận nuôi vào manifest qua trình sinh';
        }
      }
    }
    return drift;
  }

  /** Kiểm tra drift (--check): mọi trạng thái khác unchanged là lệch. */
  check(): {
    drift: { path: string; status: GenerateFilePlan['status']; reason?: string }[];
    diagnostics: Diagnostic[];
  } {
    const loaded = this.#load();
    const drift = this.#drift(loaded);
    const diagnostics: Diagnostic[] = [...loaded.diagnostics];
    for (const item of drift) {
      if (item.status === 'unchanged') continue;
      diagnostics.push(
        diag(
          'VF-W004',
          'warning',
          `file generated ${item.path} ${item.status}: ${item.reason ?? ''}`,
          { file: item.path },
          VF_CATALOG.get('VF-W004')?.hint,
        ),
      );
    }
    return { drift, diagnostics };
  }

  /** GET options cho wizard bước 1–2. */
  options(): GenerateOptionsResponse {
    const loaded = this.#load();
    const ctx = loaded.ctx;
    return {
      sources: [
        { id: 'template', available: true },
        { id: 'sequence', available: true },
        {
          id: 'ce',
          available: ctx.ce !== undefined,
          ...(ctx.ce === undefined
            ? { reason: 'chưa có tests/ce-matrix.normalized.yaml — import C&E trước' }
            : {}),
        },
        { id: 'alarm', available: false, phase: 'sau M6 (chưa xếp phase)', reason: 'sinh test từ alarm chưa nối — alarm engine đã có ở Run/HMI (P6.4.1/P6.4.2), nguồn sinh test/coverage alarm chưa làm' },
        { id: 'pid', available: false, phase: 'P6.5.5', reason: 'PID tuning chưa có' },
        { id: 'comms', available: false, phase: 'sau M6 (chưa xếp phase)', reason: 'sinh test comms chưa nối — comms thật cần rig/gateway, không sinh test giả' },
      ],
      templates: ctx.entries.map((entry) => ({
        id: entry.template.id,
        title: entry.template.title,
        category: entry.template.category,
        generates: entry.template.generates,
        ...(entry.template.unavailable !== undefined
          ? { unavailable: entry.template.unavailable }
          : {}),
        applicableEquipment: applicableEquipment(entry.template, {
          tags: ctx.tags,
          equipment: ctx.equipment,
          bindings: ctx.bindings,
        }),
        parameters: entry.template.parameters.map((p) => ({
          name: p.name,
          type: p.type,
          required: p.required,
          ...(p.default !== undefined ? { default: p.default } : {}),
        })),
      })),
      equipment: ctx.equipment.map((e) => ({ id: e.id, model: e.model })),
      sequences: ctx.sequences.map((s) => ({
        id: s.def.id,
        group: [...s.def.group],
        bound: ctx.bindings.groups[s.def.id] !== undefined,
      })),
      ce: {
        available: ctx.ce !== undefined,
        ...(ctx.ce !== undefined ? { path: ctx.ce.path } : {}),
        causes: ctx.ce?.matrix.causes.length ?? 0,
        cells: ctx.ce?.matrix.cells.length ?? 0,
      },
      config: loaded.config,
      configEtag: loaded.configEtag,
      manifest: {
        exists: loaded.manifest !== undefined,
        entries: loaded.manifest?.entries.length ?? 0,
        drift: this.#drift(loaded),
      },
      diagnostics: loaded.diagnostics,
    };
  }

  #evidence(): { tests: EvidenceTest[]; files: number; runs: number } {
    // P6.3.5: adapter RunStore (import legacy lúc mở session) thay quét
    // .vcs/test-runs; không có provider (CLI/test cũ) giữ adapter quét file.
    if (this.#evidenceProvider !== undefined) return this.#evidenceProvider();
    const tests: EvidenceTest[] = [];
    let files = 0;
    const walk = (relDir: string, depth: number): void => {
      if (depth > 5 || files >= MAX_EVIDENCE_FILES) return;
      if (this.#abs(relDir) === null) return;
      let entries;
      try {
        entries = readdirSync(join(this.dir, ...relDir.split('/')), {
          withFileTypes: true,
        });
      } catch {
        return;
      }
      for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
        const rel = `${relDir}/${entry.name}`;
        if (entry.isDirectory()) walk(rel, depth + 1);
        else if (entry.isFile() && entry.name === 'results.json') {
          const abs = this.#abs(rel);
          if (abs === null) continue;
          try {
            if (statSync(abs).size > MAX_EVIDENCE_BYTES) continue;
            const parsed = parseEvidenceResults(
              JSON.parse(readFileSync(abs, 'utf8')) as unknown,
            );
            if (parsed !== null) {
              files++;
              tests.push(...parsed);
            }
          } catch {
            // results.json hỏng: bỏ qua file, không phủ giả.
          }
        }
      }
    };
    walk('.vcs/test-runs', 0);
    return { tests, files, runs: files };
  }

  #coverageOf(
    loaded: LoadedProject,
    tests: TestBody[],
    extraEvidence: EvidenceTest[] = [],
  ): CoverageResponse {
    const ctx = loaded.ctx;
    let ceUnboundCells: Set<string> | undefined;
    if (ctx.ce !== undefined) {
      const r = generateCeTests(ctx.ce.matrix, ctx.bindings, {
        matrixName: 'ce',
        sourceRef: ctx.ce.path,
        tags: ctx.tags,
        equipment: ctx.equipment,
        bindings: ctx.bindings,
      });
      ceUnboundCells = new Set();
      for (const u of r.unbound) {
        if (u.effect !== undefined) ceUnboundCells.add(`${u.cause}×${u.effect}`);
        else {
          for (const cell of ctx.ce.matrix.cells.filter((c) => c.cause === u.cause)) {
            ceUnboundCells.add(`${cell.cause}×${cell.effect}`);
          }
        }
      }
    }
    const universe: CoverageUniverse = {
      tags: ctx.tags,
      equipment: ctx.equipment,
      ...(ctx.ce !== undefined ? { ce: ctx.ce.matrix } : {}),
      ...(ceUnboundCells !== undefined ? { ceUnboundCells } : {}),
      sequences: ctx.sequences.map((s) => ({ id: s.def.id, na: s.def.na })),
      requirements: loaded.requirements,
    };
    const evidence = this.#evidence();
    const result = computeCoverage({
      universe,
      tests,
      evidence: [...evidence.tests, ...extraEvidence],
      config: loaded.config,
    });
    return {
      kinds: result.kinds,
      gate: loaded.config.coverage.gate,
      evidence: {
        files: evidence.files,
        runs: evidence.runs,
        passTests: result.evidence.passTests,
        staleTests: result.evidence.staleTests,
      },
      diagnostics: [...loaded.diagnostics, ...result.diagnostics],
    };
  }

  /** GET coverage hai lớp trên test hiện có. */
  coverage(): CoverageResponse {
    const loaded = this.#load();
    return this.#coverageOf(loaded, loaded.allTests);
  }

  /** Coverage gồm bằng chứng sắp đóng run (snapshot lúc persist, P6.3.5). */
  coverageWith(extraEvidence: EvidenceTest[]): CoverageResponse {
    const loaded = this.#load();
    return this.#coverageOf(loaded, loaded.allTests, extraEvidence);
  }

  /**
   * Đầu vào gate/set (P6.3.5): config + sets verify/sets.yaml + test
   * ứng viên (id/tags/generated/path/chữ ký) + drift generated.
   */
  gateInputs(): {
    config: VerifyConfig;
    sets: ScenarioSet[];
    tests: {
      id: string;
      title: string;
      tags: string[];
      path?: string;
      generated?: { template?: string; hash?: string };
      signature: string;
    }[];
    drift: string[];
    diagnostics: Diagnostic[];
  } {
    const loaded = this.#load();
    const setsText = this.#read('verify/sets.yaml');
    const loadedSets = loadScenarioSetsYaml(setsText);
    const drift = this.#drift(loaded)
      .filter((d) => d.status !== 'unchanged' && d.status !== 'adoptable')
      .map((d) => d.path);
    return {
      config: loaded.config,
      sets: loadedSets.sets,
      tests: loaded.allTests.map((t) => {
        const generated = t.generated as Record<string, unknown> | undefined;
        return {
          id: t.id,
          title: t.title,
          tags: t.tags,
          ...(t.path !== undefined ? { path: t.path } : {}),
          ...(generated !== undefined
            ? {
                generated: {
                  ...(typeof generated['template'] === 'string'
                    ? { template: generated['template'] }
                    : {}),
                  ...(typeof generated['hash'] === 'string'
                    ? { hash: generated['hash'] }
                    : {}),
                },
              }
            : {}),
          signature: testSignature(t),
        };
      }),
      drift,
      diagnostics: [...loaded.diagnostics, ...loadedSets.diagnostics],
    };
  }

  /**
   * Index cho validate procedure FAT (P6.3.7 Q1): test id/tags, set đã
   * resolve, requirement id — đọc tươi như gateInputs.
   */
  fatIndex(): {
    testIds: Set<string>;
    sets: Map<string, string[]>;
    testTags: Map<string, string[]>;
    requirementIds: Set<string>;
    diagnostics: Diagnostic[];
  } {
    const loaded = this.#load();
    const loadedSets = loadScenarioSetsYaml(this.#read('verify/sets.yaml'));
    const candidates = loaded.allTests.map((t) => ({
      id: t.id,
      tags: t.tags,
      ...(t.generated !== undefined
        ? { generated: t.generated as { template?: string } }
        : {}),
    }));
    return {
      testIds: new Set(loaded.allTests.map((t) => t.id)),
      sets: new Map(
        loadedSets.sets.map((set) => [set.id, resolveSetTestIds(set, candidates)]),
      ),
      testTags: new Map(loaded.allTests.map((t) => [t.id, t.tags])),
      requirementIds: new Set(loaded.requirements.map((r) => r.id)),
      diagnostics: [...loaded.diagnostics, ...loadedSets.diagnostics],
    };
  }

  /** Diagnostic cho Problems: config/manifest lỗi + drift + ngưỡng. */
  diagnostics(): Diagnostic[] {
    const loaded = this.#load();
    const out: Diagnostic[] = [...loaded.diagnostics];
    if (loaded.manifest !== undefined) {
      for (const item of this.#drift(loaded)) {
        if (item.status === 'unchanged') continue;
        out.push(
          diag(
            'VF-W004',
            'warning',
            `file generated ${item.path} ${item.status}: ${item.reason ?? ''}`,
            { file: item.path },
            VF_CATALOG.get('VF-W004')?.hint,
          ),
        );
      }
    }
    out.push(
      ...this.#coverageOf(loaded, loaded.allTests).diagnostics.filter(
        (d) => d.code === 'VF-W003',
      ),
    );
    return out;
  }

  /**
   * Hợp nhất ứng viên template một phần vào file scenario sẵn có trong
   * manifest: test template được chọn bị thay, test template khác giữ.
   */
  #mergePartial(
    loaded: LoadedProject,
    candidates: CandidateFile[],
    diagnostics: Diagnostic[],
  ): CandidateFile[] {
    if (loaded.manifest === undefined) return candidates;
    return candidates.map((candidate) => {
      if (candidate.recipe.kind !== 'template') return candidate;
      const entry = loaded.manifest?.entries.find((e) => e.path === candidate.path);
      if (entry === undefined || entry.recipe.kind !== 'template') return candidate;
      const existing = loaded.existingGenerated.find((f) => f.path === candidate.path);
      if (existing === undefined) return candidate;
      const selected = new Set(candidate.recipe.templates.map((t) => t.id));
      const keptBodies = existing.tests.filter((t) => {
        const template = (t.generated as Record<string, unknown> | undefined)?.['template'];
        return typeof template !== 'string' || !selected.has(template);
      });
      if (keptBodies.length === 0) return candidate;
      const keptTests = keptBodies.map((body) => ({
        id: body.id,
        title: body.title,
        requirement: body.requirement,
        ...(body.tags.length > 0 ? { tags: body.tags } : {}),
        isolation: 'baseline' as const,
        setup: body.setup as CandidateFile['tests'][number]['setup'],
        steps: body.steps as CandidateFile['tests'][number]['steps'],
        teardown: body.teardown as CandidateFile['tests'][number]['teardown'],
        generated: body.generated as CandidateFile['tests'][number]['generated'],
      }));
      const recipeTemplates = [
        ...entry.recipe.templates.filter((t) => !selected.has(t.id)),
        ...candidate.recipe.templates,
      ].sort((a, b) => (a.id < b.id ? -1 : 1));
      const merged: CandidateFile = {
        ...candidate,
        recipe: { ...candidate.recipe, templates: recipeTemplates },
        sourceRef: recipeTemplates
          .map((t) => `${t.id}@${String(t.version)}`)
          .join(' '),
      };
      try {
        return reserializeCandidate(loaded.ctx, merged, [
          ...keptTests,
          ...candidate.tests,
        ]);
      } catch (err) {
        diagnostics.push(
          diag(
            'VF-E010',
            'error',
            `không hợp nhất được file ${candidate.path}: ${err instanceof Error ? err.message : String(err)}`,
            { file: candidate.path },
            VF_CATALOG.get('VF-E010')?.hint,
          ),
        );
        return candidate;
      }
    });
  }

  #previewInternal(options: GenerateOptions): {
    loaded: LoadedProject;
    plan: GenerationPlan;
    token: string;
    unbound: GeneratePreviewResponse['unbound'];
    diagnostics: Diagnostic[];
  } {
    const loaded = this.#load();
    const built = buildCandidates(loaded.ctx, options, loaded.config);
    const diagnostics: Diagnostic[] = [...loaded.diagnostics, ...built.diagnostics];
    const candidates =
      options.destination === 'generated'
        ? this.#mergePartial(loaded, built.files, diagnostics)
        : built.files;
    const plan = planGeneration({
      ctx: loaded.ctx,
      candidates,
      existingGenerated: loaded.existingGenerated,
      otherTests: loaded.otherTests,
      ...(loaded.manifest !== undefined ? { manifest: loaded.manifest } : {}),
      dedupe: options.dedupe ?? loaded.config.generation.dedupe,
      destination: options.destination,
      excludePoolPaths: options.deletePaths,
    });
    diagnostics.push(...plan.diagnostics);
    const token = testingSha256Hex(
      JSON.stringify({
        options,
        configEtag: loaded.configEtag,
        manifestEtag: loaded.manifestEtag,
        existing: loaded.existingGenerated.map((f) => [f.path, sha256Hex(f.text)]),
        other: loaded.otherTests.map((t) => [t.path, t.id, testSignature(t)]),
        candidates: candidates.map((c) => [c.path, sha256Hex(c.yaml)]),
      }),
    );
    return { loaded, plan, token, unbound: built.unbound, diagnostics };
  }

  /** POST preview: kế hoạch + coverage dự kiến delta + token. */
  preview(options: GenerateOptions): GeneratePreviewResponse {
    const { loaded, plan, token, unbound, diagnostics } =
      this.#previewInternal(options);
    const before = this.#coverageOf(loaded, loaded.allTests);
    const after = this.#coverageOf(loaded, plan.finalTests);
    const cap = (text: string | undefined): { text?: string; truncated: boolean } => {
      if (text === undefined) return { truncated: false };
      return text.length > YAML_PREVIEW_CAP
        ? { text: text.slice(0, YAML_PREVIEW_CAP), truncated: true }
        : { text, truncated: false };
    };
    const files: GenerateFilePlan[] = plan.files.map((f) => {
      const candidateIds = f.candidate?.tests.map((t) => t.id) ?? [];
      const existingIds = new Set(
        loaded.existingGenerated
          .find((e) => e.path === f.path)
          ?.tests.map((t) => t.id) ?? [],
      );
      const yaml = cap(f.candidate?.yaml);
      const existingYaml = cap(f.existingText);
      return {
        path: f.path,
        status: f.status,
        ...(f.candidate !== undefined ? { recipeKind: f.candidate.recipe.kind } : {}),
        testIds: candidateIds,
        addedTestIds: candidateIds.filter((id) => !existingIds.has(id)),
        removedTestIds: [...existingIds].filter((id) => !candidateIds.includes(id)),
        ...(yaml.text !== undefined ? { yaml: yaml.text } : {}),
        ...(existingYaml.text !== undefined ? { existingYaml: existingYaml.text } : {}),
        ...(yaml.truncated || existingYaml.truncated ? { yamlTruncated: true } : {}),
        ...(f.reason !== undefined ? { reason: f.reason } : {}),
      };
    });
    return {
      token,
      files,
      tests: plan.tests,
      unbound,
      coverageDelta: before.kinds.map((kind, i) => ({
        kind: kind.kind,
        total: kind.total,
        beforeProjected: kind.projected,
        afterProjected: after.kinds[i]?.projected ?? kind.projected,
      })),
      diagnostics,
    };
  }

  /**
   * POST apply: token khớp, lỗi nghiệp vụ chặn, ghi đúng tick, giao
   * dịch rollback, manifest ghi cuối (destination generated).
   */
  apply(
    options: GenerateOptions,
    token: string,
    overwrite: string[],
    deletePaths: string[],
  ): GenerateApplyResponse {
    const { loaded, plan, token: currentToken, diagnostics } =
      this.#previewInternal(options);
    if (token !== currentToken) {
      throw vfError(
        409,
        'VF-E010',
        'token preview đã lệch (trạng thái dự án đổi từ lúc preview) — preview lại rồi apply',
      );
    }
    const errors = diagnostics.filter((d) => d.severity === 'error');
    if (errors.length > 0) throw new VerifyServiceError(422, errors);

    const overwriteSet = new Set(overwrite);
    const deleteSet = new Set(deletePaths);
    const written: string[] = [];
    const deleted: string[] = [];
    const skipped: string[] = [];
    const writes: { path: string; text: string }[] = [];
    const deletes: string[] = [];
    for (const file of plan.files) {
      if (file.write && file.candidate !== undefined) {
        if (file.needsOverwriteTick && !overwriteSet.has(file.path)) {
          skipped.push(file.path);
        } else {
          writes.push({ path: file.path, text: file.candidate.yaml });
          written.push(file.path);
        }
      } else if (file.needsDeleteTick) {
        if (deleteSet.has(file.path)) {
          deletes.push(file.path);
          deleted.push(file.path);
        } else {
          skipped.push(file.path);
        }
      }
    }

    // Manifest sau apply.
    let manifestText: string | null = null;
    if (options.destination === 'generated') {
      const entries = new Map<string, GeneratedManifestEntry>(
        (loaded.manifest?.entries ?? []).map((e) => [e.path, e]),
      );
      for (const path of deletes) entries.delete(path);
      for (const file of plan.files) {
        if (file.candidate === undefined) continue;
        const isWritten = written.includes(file.path);
        const isAdopted = file.status === 'adoptable' || file.status === 'unchanged';
        if (!isWritten && !isAdopted) continue;
        if (file.candidate.tests.length === 0) continue;
        entries.set(file.path, {
          path: file.path,
          recipe: file.candidate.recipe,
          fileHash: testingSha256Hex(file.candidate.yaml),
          tests: file.candidate.tests.map((t) => ({
            id: t.id,
            signature: testSignature(t),
            ...(typeof t.generated.hash === 'string'
              ? { hash: t.generated.hash }
              : {}),
          })),
          ...(file.excludedTests !== undefined && file.excludedTests.length > 0
            ? { excludedTests: file.excludedTests }
            : {}),
        });
      }
      const manifest: GeneratedManifest = {
        schemaVersion: 1,
        entries: [...entries.values()].sort((a, b) => (a.path < b.path ? -1 : 1)),
      };
      manifestText = stringifyYaml(manifest, { lineWidth: 0 });
    }

    // Giao dịch: backup byte cũ, ghi file, xóa, manifest cuối; lỗi rollback.
    const touched = [
      ...writes.map((w) => w.path),
      ...deletes,
      ...(manifestText !== null ? [GENERATED_MANIFEST_PATH] : []),
    ];
    const backup = new Map<string, string | null>();
    for (const path of touched) {
      if (this.#abs(path) === null) {
        throw vfError(400, 'VF-E010', `đường ${path} thoát gốc dự án qua symlink — chặn ghi/xóa`, path);
      }
      backup.set(path, this.#read(path) ?? null);
    }
    try {
      for (const write of writes) {
        const abs = this.#abs(write.path) as string;
        writeAtomicFile(abs, Buffer.from(write.text, 'utf8'));
      }
      for (const path of deletes) {
        rmSync(this.#abs(path) as string, { force: true });
      }
      if (manifestText !== null) {
        const abs = this.#abs(GENERATED_MANIFEST_PATH) as string;
        writeAtomicFile(abs, Buffer.from(manifestText, 'utf8'));
      }
    } catch (err) {
      for (const [path, text] of [...backup.entries()].reverse()) {
        const abs = this.#abs(path);
        if (abs === null) continue;
        try {
          if (text === null) rmSync(abs, { force: true });
          else writeAtomicFile(abs, Buffer.from(text, 'utf8'));
        } catch {
          // Rollback lỗi từng file không che lỗi gốc.
        }
      }
      throw vfError(
        500,
        'VF-E010',
        `apply lỗi giữa chừng đã rollback: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const responseDiagnostics = [...diagnostics];
    const supersededKept = plan.files.filter(
      (f) => f.status === 'superseded' && !deleted.includes(f.path),
    );
    if (supersededKept.length > 0) {
      responseDiagnostics.push(
        diag(
          'VF-W004',
          'warning',
          `legacy motor ${supersededKept.map((f) => f.path).join(', ')} chưa tick xóa — trùng id xuyên file với bản scenario cho tới khi xóa`,
          undefined,
          VF_CATALOG.get('VF-W004')?.hint,
        ),
      );
    }
    return {
      ok: true,
      written,
      deleted,
      skipped,
      manifestPath: manifestText !== null ? GENERATED_MANIFEST_PATH : null,
      manifestEtag: manifestText !== null ? sha256Hex(manifestText) : null,
      diagnostics: responseDiagnostics,
    };
  }
}

/** XLSX coverage: sheet tóm tắt hai lớp + sheet mục drill-down. */
export async function coverageToXlsx(report: CoverageResponse): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'VCS';
  wb.lastModifiedBy = 'VCS';
  wb.created = new Date(Date.UTC(2000, 0, 1));
  wb.modified = new Date(Date.UTC(2000, 0, 1));
  const summary = wb.addWorksheet('Tóm tắt');
  summary.addRows([
    ['Coverage hai lớp (dự kiến tĩnh / chứng minh PASS thật)'],
    ['Loại', 'Tổng', 'Dự kiến', 'Dự kiến %', 'Chứng minh', 'Chứng minh %', 'Ngưỡng %', 'Dưới ngưỡng'],
    ...report.kinds.map((k) => [
      k.kind,
      k.total,
      k.projected,
      k.noData ? 'noData' : (k.projectedPct ?? ''),
      k.proven,
      k.noData ? `noData (${k.unavailablePhase ?? ''})` : (k.provenPct ?? ''),
      k.threshold ?? '',
      k.belowThreshold ? 'có (chỉ cảnh báo P6.3.3)' : '',
    ]),
    [],
    ['Bằng chứng', `file ${String(report.evidence.files)} · PASS khớp ${String(report.evidence.passTests)} · stale ${String(report.evidence.staleTests)}`],
  ]);
  summary.getColumn(1).width = 22;
  for (let i = 2; i <= 8; i++) summary.getColumn(i).width = 16;
  const sheet = wb.addWorksheet('Chi tiết');
  sheet.addRow(['kind', 'id', 'label', 'projected', 'proven', 'detail']);
  for (const line of coverageToCsv(report.kinds)
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split('\r\n')
    .slice(1)) {
    sheet.addRow(line.split(','));
  }
  sheet.getRow(1).font = { bold: true };
  sheet.columns.forEach((col, i) => {
    col.width = [18, 28, 36, 12, 12, 60][i] ?? 16;
  });
  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

