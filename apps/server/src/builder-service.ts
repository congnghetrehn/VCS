// BuilderService — @vcs/server (M6 §9.3, P6.3.4 Q1/Q3=A): biên I/O
// scenario builder. Chỉ ghi tests/manual/**/*.test.yaml (generated/
// recorded chỉ-đọc, copy sang manual giữ provenance), etag 409, trùng
// id toàn dự án chặn VF-E012, mất comment cần xác nhận VF-W005, symlink
// thoát gốc chặn realpath. Tham số hóa ghi scenarios/<id>.yaml, preview
// expand thiết bị gốc + cùng model so chữ ký P6.3.3. Dùng chung API/CLI.

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
} from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { defaultRegistry } from '@vcs/plant';
import {
  VF_CATALOG,
  diag,
  equipmentFileSchema,
  isProjectRelativePath,
  parseYamlWithSchema,
  projectSchema,
  tagsFileSchema,
  TAGS_SHAPE,
  type BuilderDocumentDto,
  type BuilderParameterizeApplyResponse,
  type BuilderParameterizeBody,
  type BuilderParameterizePreview,
  type BuilderPickerData,
  type BuilderSaveBody,
  type BuilderSaveResponse,
  type BuilderSourceKind,
  type BuilderTestResponse,
  type BuilderTestSummary,
  type BuilderTestsResponse,
  type BuilderValidateBody,
  type BuilderValidateResponse,
  type Diagnostic,
  type EquipmentInstance,
  type TagDef,
} from '@vcs/schemas';
import {
  builderTest,
  builderTestId,
  diffLines,
  emptyBindings,
  expandScenarioTemplate,
  isLegacyPlantScenario,
  hasYamlComments,
  loadBindings,
  parameterizeTest,
  parseBuilderDocument,
  serializeBuilderDocument,
  testSignature,
  validateBuilderDocument,
  type BuilderDocument,
  type BuilderRefContext,
  type RawRecord,
} from '@vcs/testing';
import { sha256Hex, writeAtomicFile } from './data-service.js';

export class BuilderServiceError extends Error {
  readonly status: number;
  readonly diagnostics: Diagnostic[];
  readonly detail?: unknown;
  constructor(status: number, diagnostics: Diagnostic[], detail?: unknown) {
    const first = diagnostics[0] ?? diag('VF-E012', 'error', 'lỗi builder service');
    super(`${first.code}: ${first.message}`);
    this.status = status;
    this.diagnostics = diagnostics;
    if (detail !== undefined) this.detail = detail;
  }
  get diagnostic(): Diagnostic {
    return this.diagnostics[0] as Diagnostic;
  }
}

function vfError(
  status: number,
  code: string,
  message: string,
  file?: string,
  detail?: unknown,
): BuilderServiceError {
  return new BuilderServiceError(
    status,
    [diag(code, 'error', message, file !== undefined ? { file } : undefined, VF_CATALOG.get(code)?.hint)],
    detail,
  );
}

export const MANUAL_TEST_RE =
  /^tests\/manual\/(?:(?!\.{1,2}\/)[A-Za-z0-9_.-]+\/)*(?!\.{1,2}\.test\.yaml$)[A-Za-z0-9_.-]+\.test\.yaml$/;

export function builderSourceOf(path: string, text?: string): BuilderSourceKind {
  if (path.startsWith('tests/manual/')) return 'manual';
  if (path.startsWith('tests/recorded/')) return 'recorded';
  if (path.startsWith('tests/generated/')) return 'generated';
  if (path.startsWith('scenarios/')) {
    // Plant scenario M2 legacy cùng namespace không phải verify
    // template (HOTFIX 2026-12-24 §2.4) — phân biệt bằng nội dung khi
    // điểm đọc có text; không có text giữ nhãn template theo đường dẫn.
    if (text !== undefined && isLegacyPlantScenario(text)) return 'other';
    return 'template';
  }
  return 'other';
}

function readOnlyReason(source: BuilderSourceKind): string | undefined {
  switch (source) {
    case 'generated':
      return 'test sinh tự động (tests/generated) không sửa tay — copy sang manual để sửa, giữ provenance';
    case 'recorded':
      return 'test từ recording chỉ-đọc trong builder — copy sang manual để sửa, giữ provenance';
    case 'template':
      return 'template kịch bản sửa qua thư viện/tham số hóa, không sửa như test';
    case 'other':
      return 'builder chỉ ghi tests/manual/** — copy sang manual để sửa';
    default:
      return undefined;
  }
}

interface ProjectContext {
  equipment: EquipmentInstance[];
  tags: TagDef[];
  bindingsEquipment: Set<string>;
  bindings: ReturnType<typeof emptyBindings>;
  refContext: BuilderRefContext;
  picker: BuilderPickerData;
  diagnostics: Diagnostic[];
}

export class BuilderService {
  readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  /** Đường tuyệt đối trong dự án; chặn symlink thoát gốc (realpath). */
  #abs(rel: string): string | null {
    if (!isProjectRelativePath(rel)) return null;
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

  #walk(relDir: string, suffix: string, out: string[], depth = 0): void {
    if (depth > 6 || this.#abs(relDir) === null) return;
    let entries;
    try {
      entries = readdirSync(join(this.dir, ...relDir.split('/')), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const rel = `${relDir}/${entry.name}`;
      if (entry.isDirectory()) this.#walk(rel, suffix, out, depth + 1);
      else if (entry.isFile() && entry.name.endsWith(suffix)) out.push(rel);
    }
  }

  #context(): ProjectContext {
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
    let equipment: EquipmentInstance[] = [];
    const plantText = this.#read(plantRel);
    if (plantText !== undefined) {
      const parsed = parseYamlWithSchema(plantRel, plantText, equipmentFileSchema);
      equipment = parsed.value ?? [];
      diagnostics.push(...parsed.diagnostics.filter((d) => d.severity === 'error'));
    }
    let tags: TagDef[] = [];
    const tagsText = this.#read(tagsRel);
    if (tagsText !== undefined) {
      const parsed = parseYamlWithSchema(tagsRel, tagsText, tagsFileSchema, { shape: TAGS_SHAPE });
      tags = parsed.value?.tags ?? [];
      diagnostics.push(...parsed.diagnostics.filter((d) => d.severity === 'error'));
    }
    let bindings = emptyBindings();
    const bindingsText = this.#read('tests/bindings.yaml');
    if (bindingsText !== undefined) {
      const loaded = loadBindings(bindingsText, { tags, equipment }, 'tests/bindings.yaml');
      if (loaded.bindings !== undefined) bindings = loaded.bindings;
      else diagnostics.push(...loaded.diagnostics);
    }
    const equipmentMap = new Map<string, { model: string; roles: Set<string>; faults: Set<string>; presets: Set<string> }>();
    for (const eq of equipment) {
      const model = defaultRegistry.get(eq.model);
      equipmentMap.set(eq.id, {
        model: eq.model,
        roles: new Set(Object.keys(eq.signals ?? {})),
        faults: new Set((model?.faults ?? []).map((f) => f.id)),
        presets: new Set(Object.keys(model?.presets ?? {})),
      });
    }
    return {
      equipment,
      tags,
      bindings,
      bindingsEquipment: new Set(Object.keys(bindings.equipment)),
      refContext: {
        tags: new Set(tags.map((t) => t.name)),
        equipment: equipmentMap,
        bindingsEquipment: new Set(Object.keys(bindings.equipment)),
      },
      picker: {
        tags: tags.map((t) => t.name).sort(),
        equipment: equipment
          .map((eq) => ({
            id: eq.id,
            model: eq.model,
            roles: [...(equipmentMap.get(eq.id)?.roles ?? [])].sort(),
            faults: [...(equipmentMap.get(eq.id)?.faults ?? [])].sort(),
          }))
          .sort((a, b) => (a.id < b.id ? -1 : 1)),
      },
      diagnostics,
    };
  }

  #summaries(): { summaries: BuilderTestSummary[]; diagnostics: Diagnostic[] } {
    const diagnostics: Diagnostic[] = [];
    const summaries: BuilderTestSummary[] = [];
    const testPaths: string[] = [];
    this.#walk('tests', '.test.yaml', testPaths);
    for (const path of testPaths) {
      const text = this.#read(path);
      if (text === undefined) continue;
      const source = builderSourceOf(path);
      const first = parseBuilderDocument(text, path);
      if (first.document === undefined) {
        diagnostics.push(...first.diagnostics);
        continue;
      }
      for (const id of first.testIds) {
        const parsed = parseBuilderDocument(text, path, id);
        if (parsed.document === undefined) continue;
        const test = builderTest(parsed.document);
        const generated = test['generated'];
        summaries.push({
          path,
          id,
          ...(typeof test['title'] === 'string' ? { title: test['title'] } : {}),
          source,
          readOnly: source !== 'manual',
          ...(readOnlyReason(source) !== undefined
            ? { readOnlyReason: readOnlyReason(source) as string }
            : {}),
          tags: Array.isArray(test['tags'])
            ? test['tags'].filter((t): t is string => typeof t === 'string')
            : [],
          requirement: Array.isArray(test['requirement'])
            ? test['requirement'].filter((t): t is string => typeof t === 'string')
            : [],
          ...(typeof generated === 'object' && generated !== null
            ? { generated: generated as Record<string, unknown> }
            : {}),
        });
      }
    }
    const templatePaths: string[] = [];
    this.#walk('scenarios', '.yaml', templatePaths);
    for (const path of templatePaths) {
      const text = this.#read(path);
      if (text === undefined) continue;
      // Plant scenario legacy không phải template/test của builder —
      // không liệt kê (HOTFIX 2026-12-24 §2.4).
      if (builderSourceOf(path, text) !== 'template') continue;
      const idMatch = /^id:\s*(\S+)\s*$/m.exec(text);
      const id = idMatch?.[1] ?? path;
      summaries.push({
        path,
        id,
        source: 'template',
        readOnly: true,
        readOnlyReason: readOnlyReason('template') as string,
        tags: [],
        requirement: [],
      });
    }
    summaries.sort((a, b) =>
      a.source === b.source
        ? a.path === b.path
          ? a.id < b.id
            ? -1
            : 1
          : a.path < b.path
            ? -1
            : 1
        : a.source < b.source
          ? -1
          : 1,
    );
    return { summaries, diagnostics };
  }

  listTests(): BuilderTestsResponse {
    const { summaries, diagnostics } = this.#summaries();
    return { tests: summaries, diagnostics };
  }

  getTest(path: string, id: string): BuilderTestResponse {
    if (this.#abs(path) === null) {
      throw vfError(400, 'VF-E012', `đường dẫn '${path}' không hợp lệ hoặc thoát gốc dự án qua symlink`, path);
    }
    const text = this.#read(path);
    if (text === undefined) {
      throw vfError(404, 'VF-E012', `không tìm thấy file test '${path}'`, path);
    }
    const parsed = parseBuilderDocument(text, path, id);
    if (parsed.document === undefined) {
      throw new BuilderServiceError(422, parsed.diagnostics);
    }
    const ctx = this.#context();
    const source = builderSourceOf(path, text);
    const test = builderTest(parsed.document);
    const generated = test['generated'];
    return {
      summary: {
        path,
        id,
        ...(typeof test['title'] === 'string' ? { title: test['title'] } : {}),
        source,
        readOnly: source !== 'manual',
        ...(readOnlyReason(source) !== undefined
          ? { readOnlyReason: readOnlyReason(source) as string }
          : {}),
        tags: Array.isArray(test['tags'])
          ? test['tags'].filter((t): t is string => typeof t === 'string')
          : [],
        requirement: Array.isArray(test['requirement'])
          ? test['requirement'].filter((t): t is string => typeof t === 'string')
          : [],
        ...(typeof generated === 'object' && generated !== null
          ? { generated: generated as Record<string, unknown> }
          : {}),
      },
      document: parsed.document,
      yaml: text,
      etag: sha256Hex(text),
      diagnostics: validateBuilderDocument(parsed.document, ctx.refContext),
      picker: ctx.picker,
    };
  }

  validate(body: BuilderValidateBody): BuilderValidateResponse {
    const ctx = this.#context();
    if (body.yaml !== undefined) {
      const path = body.path ?? 'tests/manual/draft.test.yaml';
      const parsed = parseBuilderDocument(body.yaml, path, body.id);
      if (parsed.document === undefined) {
        // YAML lỗi: không document — UI giữ timeline cuối (không phá nháp).
        return { diagnostics: parsed.diagnostics };
      }
      return {
        diagnostics: validateBuilderDocument(parsed.document, ctx.refContext),
        document: parsed.document,
        yaml: serializeBuilderDocument(parsed.document),
      };
    }
    if (body.document !== undefined) {
      const doc: BuilderDocument = body.document;
      return {
        diagnostics: validateBuilderDocument(doc, ctx.refContext),
        document: body.document,
        yaml: serializeBuilderDocument(doc),
      };
    }
    throw vfError(400, 'VF-E012', 'validate cần document hoặc yaml');
  }

  save(body: BuilderSaveBody): BuilderSaveResponse {
    const { path } = body;
    if (!MANUAL_TEST_RE.test(path)) {
      throw vfError(
        403,
        'VF-E012',
        `builder chỉ ghi tests/manual/**/*.test.yaml (Q1) — '${path}' bị từ chối; copy sang manual để sửa`,
        path,
      );
    }
    const abs = this.#abs(path);
    if (abs === null) {
      throw vfError(400, 'VF-E012', `đường dẫn '${path}' thoát gốc dự án qua symlink — bị chặn`, path);
    }
    const doc: BuilderDocument = { ...body.document, file: path };
    const id = builderTestId(doc);
    if (id === '') {
      throw vfError(422, 'VF-E012', 'test đang lưu thiếu id', path);
    }
    const existing = this.#read(path);
    const existingEtag = existing === undefined ? null : sha256Hex(existing);
    if (existingEtag !== body.etag) {
      throw vfError(
        409,
        'VF-E012',
        existing === undefined
          ? `file '${path}' chưa tồn tại nhưng etag gửi kèm không null — nạp lại rồi lưu`
          : `file '${path}' đã đổi từ lúc mở (etag lệch) — nạp lại, xem diff rồi lưu`,
        path,
      );
    }
    // Trùng id toàn dự án (trừ chính test này trong cùng file).
    const { summaries } = this.#summaries();
    // Cùng file nhưng test khác trùng id: loader TS-E003 bắt; xuyên file: chặn tại đây.
    const crossClash = summaries.find((s) => s.id === id && s.path !== path && s.source !== 'template');
    if (crossClash !== undefined) {
      throw vfError(
        422,
        'VF-E012',
        `trùng id test '${id}' với ${crossClash.path} (${crossClash.source}) — đổi id trước khi lưu`,
        path,
      );
    }
    const ctx = this.#context();
    const diagnostics = validateBuilderDocument(doc, ctx.refContext);
    const errors = diagnostics.filter((d) => d.severity === 'error');
    if (errors.length > 0) {
      throw new BuilderServiceError(422, errors);
    }
    const yaml = serializeBuilderDocument(doc);
    const warnings = diagnostics.filter((d) => d.severity === 'warning');
    if (
      existing !== undefined &&
      existing !== yaml &&
      hasYamlComments(existing) &&
      !body.confirmCommentLoss
    ) {
      throw new BuilderServiceError(
        409,
        [
          diag(
            'VF-W005',
            'warning',
            `lưu '${path}' sẽ mất comment YAML và chuẩn hóa định dạng — xem diff rồi xác nhận`,
            { file: path },
            VF_CATALOG.get('VF-W005')?.hint,
          ),
        ],
        { diff: diffLines(existing, yaml), yaml },
      );
    }
    mkdirSync(dirname(abs), { recursive: true });
    // Kiểm lại realpath sau mkdir (thư mục mới tạo không được là symlink thoát).
    if (this.#abs(path) === null) {
      throw vfError(400, 'VF-E012', `đường dẫn '${path}' thoát gốc dự án qua symlink — bị chặn`, path);
    }
    writeAtomicFile(abs, Buffer.from(yaml, 'utf8'));
    return { path, id, etag: sha256Hex(yaml), yaml, warnings };
  }

  deleteTest(path: string, id: string, etag: string): { path: string; id: string; fileDeleted: boolean } {
    if (!MANUAL_TEST_RE.test(path)) {
      throw vfError(403, 'VF-E012', `builder chỉ xóa test trong tests/manual/** — '${path}' bị từ chối`, path);
    }
    const abs = this.#abs(path);
    if (abs === null) {
      throw vfError(400, 'VF-E012', `đường dẫn '${path}' thoát gốc dự án qua symlink — bị chặn`, path);
    }
    const text = this.#read(path);
    if (text === undefined) throw vfError(404, 'VF-E012', `không tìm thấy file test '${path}'`, path);
    if (sha256Hex(text) !== etag) {
      throw vfError(409, 'VF-E012', `file '${path}' đã đổi từ lúc mở (etag lệch) — nạp lại rồi xóa`, path);
    }
    const parsed = parseBuilderDocument(text, path, id);
    if (parsed.document === undefined) throw new BuilderServiceError(422, parsed.diagnostics);
    const doc = parsed.document;
    if (doc.form === 'single' || parsed.testIds.length <= 1) {
      rmSync(abs);
      return { path, id, fileDeleted: true };
    }
    const raw = structuredClone(doc.raw);
    const tests = [...(raw['tests'] as unknown[])];
    tests.splice(doc.testIndex, 1);
    raw['tests'] = tests;
    const yaml = serializeBuilderDocument({ ...doc, raw });
    writeAtomicFile(abs, Buffer.from(yaml, 'utf8'));
    return { path, id, fileDeleted: false };
  }

  #parameterize(body: BuilderParameterizeBody): {
    result: ReturnType<typeof parameterizeTest>;
    ctx: ProjectContext;
    path: string;
    existingEtag: string | null;
    existingVersion: number;
  } {
    const ctx = this.#context();
    const path = `scenarios/${body.id}.yaml`;
    const existing = this.#read(path);
    let existingVersion = 0;
    if (existing !== undefined) {
      const m = /^version:\s*(\d+)\s*$/m.exec(existing);
      existingVersion = m === null ? 1 : Number(m[1]);
    }
    const result = parameterizeTest({
      test: body.test,
      sourceFile: body.sourceFile,
      id: body.id,
      title: body.title,
      category: body.category,
      severity: body.severity,
      tags: body.tags,
      requirement: body.requirement,
      ...(body.equipmentId !== undefined ? { equipmentId: body.equipmentId } : {}),
      applicability: {
        models: body.applicability.models,
        rolesRequired: body.applicability.rolesRequired,
        faultsRequired: body.applicability.faultsRequired,
        presetsRequired: body.applicability.presetsRequired,
        ...(body.applicability.where !== undefined
          ? { where: body.applicability.where }
          : {}),
      },
      parameters: body.parameters.map((sel) => ({
        name: sel.name,
        type: sel.type,
        occurrences: sel.occurrences,
        ...(sel.default !== undefined ? { default: sel.default } : {}),
        required: sel.required,
        ...(sel.min !== undefined ? { min: sel.min } : {}),
        ...(sel.max !== undefined ? { max: sel.max } : {}),
        ...(sel.enum !== undefined ? { enum: sel.enum } : {}),
        ...(sel.description !== undefined ? { description: sel.description } : {}),
      })),
      version: existing === undefined ? 1 : existingVersion + 1,
    });
    return {
      result,
      ctx,
      path,
      existingEtag: existing === undefined ? null : sha256Hex(existing),
      existingVersion,
    };
  }

  parameterizePreview(body: BuilderParameterizeBody): BuilderParameterizePreview {
    const { result, ctx, path, existingEtag } = this.#parameterize(body);
    if (result.template === undefined || result.yaml === undefined) {
      throw new BuilderServiceError(422, result.diagnostics);
    }
    const template = result.template;
    const sourceTest: RawRecord = body.test;
    const sourceSteps: unknown[] = Array.isArray(sourceTest['steps']) ? (sourceTest['steps'] as unknown[]).slice() : [];
    const rootExpect = sourceTest['expect'];
    if (Array.isArray(rootExpect) && rootExpect.length > 0) {
      sourceSteps.push({ expect: rootExpect });
    }
    // So chữ ký steps+teardown: engine expand chèn setup bindings toàn
    // cục (ESTOP/STOP…) không thuộc test nguồn nên setup không so.
    const sourceSignature = testSignature({
      setup: [],
      steps: sourceSteps,
      teardown: Array.isArray(sourceTest['teardown']) ? sourceTest['teardown'] : [],
    });
    const models = new Set(body.applicability.models);
    const candidates = ctx.equipment
      .filter((eq) => eq.id === body.equipmentId || models.has(eq.model))
      .sort((a, b) =>
        a.id === body.equipmentId ? -1 : b.id === body.equipmentId ? 1 : a.id < b.id ? -1 : 1,
      )
      .slice(0, 8);
    const expansions = candidates.map((eq) => {
      const expanded = expandScenarioTemplate(template, eq, {
        tags: ctx.tags,
        equipment: ctx.equipment,
        bindings: ctx.bindings,
      });
      const first = expanded.tests[0];
      return {
        equipmentId: eq.id,
        testIds: expanded.tests.map((t) => t.id),
        signatureMatchesSource:
          first === undefined
            ? null
            : testSignature({
                setup: [],
                steps: first.steps,
                teardown: first.teardown,
              }) === sourceSignature,
        unbound: expanded.unbound,
      };
    });
    const diagnostics: Diagnostic[] = [...result.diagnostics];
    if (body.equipmentId !== undefined && !candidates.some((c) => c.id === body.equipmentId)) {
      diagnostics.push(
        diag(
          'VF-E013',
          'warning',
          `thiết bị gốc '${body.equipmentId}' không có trong dự án — preview expand không gồm thiết bị gốc`,
          undefined,
          VF_CATALOG.get('VF-E013')?.hint,
        ),
      );
    }
    return {
      templateId: body.id,
      path,
      yaml: result.yaml,
      etag: existingEtag,
      sourceHash: result.sourceHash,
      expansions,
      diagnostics,
    };
  }

  parameterizeApply(body: BuilderParameterizeBody): BuilderParameterizeApplyResponse {
    const preview = this.parameterizePreview(body);
    if (preview.etag !== body.etag) {
      throw vfError(
        409,
        'VF-E013',
        preview.etag === null
          ? `template '${body.id}' chưa tồn tại nhưng etag gửi kèm không null — preview lại rồi lưu`
          : `template '${body.id}' đã tồn tại/đã đổi (etag lệch) — preview lại, xem diff rồi ghi đè tường minh`,
        preview.path,
      );
    }
    const abs = this.#abs(preview.path);
    if (abs === null) {
      throw vfError(400, 'VF-E013', `đường dẫn '${preview.path}' thoát gốc dự án qua symlink — bị chặn`, preview.path);
    }
    mkdirSync(dirname(abs), { recursive: true });
    if (this.#abs(preview.path) === null) {
      throw vfError(400, 'VF-E013', `đường dẫn '${preview.path}' thoát gốc dự án qua symlink — bị chặn`, preview.path);
    }
    writeAtomicFile(abs, Buffer.from(preview.yaml, 'utf8'));
    const versionMatch = /^version:\s*(\d+)\s*$/m.exec(preview.yaml);
    return {
      templateId: body.id,
      path: preview.path,
      etag: sha256Hex(preview.yaml),
      version: versionMatch === null ? 1 : Number(versionMatch[1]),
      sourceHash: preview.sourceHash,
      diagnostics: preview.diagnostics,
    };
  }

  /** Validate mọi test trong một file (CLI parity validate). */
  validateFile(path: string): { path: string; testIds: string[]; diagnostics: Diagnostic[] } {
    if (this.#abs(path) === null) {
      throw vfError(400, 'VF-E012', `đường dẫn '${path}' không hợp lệ hoặc thoát gốc dự án qua symlink`, path);
    }
    const text = this.#read(path);
    if (text === undefined) {
      throw vfError(404, 'VF-E012', `không tìm thấy file test '${path}'`, path);
    }
    const first = parseBuilderDocument(text, path);
    if (first.document === undefined) {
      return { path, testIds: [], diagnostics: first.diagnostics };
    }
    const ctx = this.#context();
    const seen = new Set<string>();
    const diagnostics: Diagnostic[] = [];
    for (const id of first.testIds) {
      const parsed = parseBuilderDocument(text, path, id);
      if (parsed.document === undefined) continue;
      for (const d of validateBuilderDocument(parsed.document, ctx.refContext)) {
        const key = `${d.code}|${d.message}|${String(d.line ?? '')}`;
        if (!seen.has(key)) {
          seen.add(key);
          diagnostics.push(d);
        }
      }
    }
    return { path, testIds: first.testIds, diagnostics };
  }

  /** Ngữ cảnh picker/resolve cho UI + run-draft (commit sau). */
  context(): ProjectContext {
    return this.#context();
  }
}

export type { BuilderDocumentDto };
