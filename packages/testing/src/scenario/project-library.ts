// Thư viện kịch bản phía dự án — @vcs/testing (M6 §9.1, P6.3.1).
// Nguồn dùng chung cho API server và CLI `vcs verify …` (parity): đọc
// tươi từ đĩa mỗi lần gọi (equipment/tags/bindings/scenarios/sets) nên
// không stale sau khi file đổi. Copy ghi scenarios/<id>.yaml atomic,
// không ghi đè khi thiếu etag khớp (VF-E006/409).

import { createHash, randomUUID } from 'node:crypto';
import {
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  closeSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

import { parse as parseYaml } from 'yaml';
import {
  SCENARIO_TEMPLATE_ID_RE,
  SEQ_CATALOG,
  VF_CATALOG,
  diag,
  equipmentFileSchema,
  isCoreTemplateId,
  isProjectRelativePath,
  parseYamlWithSchema,
  projectSchema,
  SEQUENCE_ID_RE,
  sequenceSchema,
  tagsFileSchema,
  topologyFileSchema,
  TAGS_SHAPE,
  type Bindings,
  type Diagnostic,
  type EquipmentInstance,
  type ScenarioCopyBody,
  type ScenarioCopyResponse,
  type ScenarioLibraryResponse,
  type ScenarioPreviewBody,
  type ScenarioPreviewResponse,
  type TagDef,
} from '@vcs/schemas';

import { emptyBindings, loadBindings } from '../ce/bindings.js';
import { coreScenarioEntries } from './core.js';
import { expandScenarioTemplate, type ScenarioExpandContext } from './expand.js';
import {
  buildScenarioLibrary,
  entryFromYaml,
  isLegacyPlantScenario,
  loadScenarioSetsYaml,
  summarizeEntry,
  summarizeSets,
  type ScenarioTemplateEntry,
} from './library.js';
import { defaultCopyId, scenarioFileName, serializeScenarioTemplate } from './template.js';
import { generateSequenceTests } from '../sequence/generate.js';

export class ScenarioLibraryError extends Error {
  readonly status: number;
  readonly diagnostics: Diagnostic[];
  constructor(status: number, diagnostics: Diagnostic[]) {
    const first = diagnostics[0];
    super(first === undefined ? 'lỗi thư viện kịch bản' : `${first.code}: ${first.message}`);
    this.status = status;
    this.diagnostics = diagnostics;
  }
  get diagnostic(): Diagnostic {
    return this.diagnostics[0] as Diagnostic;
  }
}

function vfError(status: number, code: string, message: string): ScenarioLibraryError {
  return new ScenarioLibraryError(status, [
    diag(code, 'error', message, undefined, VF_CATALOG.get(code)?.hint),
  ]);
}

interface ProjectData {
  plantRel: string;
  tags: TagDef[];
  equipment: EquipmentInstance[];
  bindings: Bindings;
  entries: ScenarioTemplateEntry[];
  diagnostics: Diagnostic[];
  setsText: string | undefined;
}

export class ScenarioProjectLibrary {
  readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  #abs(rel: string): string | null {
    if (!isProjectRelativePath(rel)) return null;
    return join(this.dir, ...rel.split('/'));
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

  #load(): ProjectData {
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
    // Bindings vắng → rỗng (template cần action sẽ UNBOUND VF-E007 rõ lý
    // do); bindings hỏng → diagnostic + rỗng, không đoán.
    let bindings: Bindings = emptyBindings();
    const bindingsText = this.#read('tests/bindings.yaml');
    if (bindingsText !== undefined) {
      const loaded = loadBindings(bindingsText, { tags, equipment }, 'tests/bindings.yaml');
      if (loaded.bindings !== undefined) {
        bindings = loaded.bindings;
      } else {
        diagnostics.push(...loaded.diagnostics);
      }
    }
    // Template dự án scenarios/*.yaml (chỉ cấp 1, sắp xếp tất định).
    // Plant scenario M2 legacy cùng namespace không phải template —
    // bỏ qua không diagnostic (HOTFIX 2026-12-24 §2.4); có kind/lai/
    // không khớp hình vẫn parse template và báo VF-E001.
    const projectEntries: ScenarioTemplateEntry[] = [];
    const scenariosAbs = this.#abs('scenarios');
    if (scenariosAbs !== null && existsSync(scenariosAbs)) {
      let files: string[] = [];
      try {
        files = readdirSync(scenariosAbs)
          .filter((f) => f.endsWith('.yaml') || f.endsWith('.yml'))
          .sort();
      } catch {
        files = [];
      }
      for (const file of files) {
        const rel = `scenarios/${file}`;
        const text = this.#read(rel);
        if (text === undefined) continue;
        if (isLegacyPlantScenario(text)) continue;
        const { entry, diagnostics: diags } = entryFromYaml(text, 'project', rel);
        diagnostics.push(...diags);
        if (entry !== undefined) projectEntries.push(entry);
      }
    }
    const lib = buildScenarioLibrary(coreScenarioEntries(), projectEntries);
    diagnostics.push(...lib.diagnostics);
    return {
      plantRel,
      tags,
      equipment,
      bindings,
      entries: lib.entries,
      diagnostics,
      setsText: this.#read('verify/sets.yaml'),
    };
  }

  #ctx(data: ProjectData, params?: Record<string, boolean | number | string>): ScenarioExpandContext {
    return {
      tags: data.tags,
      equipment: data.equipment,
      bindings: data.bindings,
      ...(params !== undefined ? { params } : {}),
    };
  }

  /** GET library: template (lõi + dự án) + sets + diagnostics. */
  library(): ScenarioLibraryResponse {
    const data = this.#load();
    const sets = loadScenarioSetsYaml(data.setsText);
    const ctx = this.#ctx(data);
    return {
      templates: data.entries.map((e) => summarizeEntry(e, ctx)),
      sets: summarizeSets(sets.sets, data.entries),
      setsFromFile: sets.fromFile,
      diagnostics: [...data.diagnostics, ...sets.diagnostics],
    };
  }

  /** Diagnostic thư viện cho Problems (shadow/parse/sets hỏng). */
  diagnostics(): Diagnostic[] {
    const data = this.#load();
    const sets = loadScenarioSetsYaml(data.setsText);
    return [...data.diagnostics, ...sets.diagnostics];
  }

  /**
   * Preview expand một template cho một thiết bị. Template không thấy →
   * VF-E005/404; unavailable → VF-W001 trong diagnostics + 0 test (200,
   * hiện rõ phase); params sai → VF-E003/400; không áp dụng/thiếu
   * binding → unbound có lý do (200).
   */
  preview(body: ScenarioPreviewBody): ScenarioPreviewResponse {
    const data = this.#load();
    const entry = data.entries.find((e) => e.template.id === body.templateId);
    if (entry === undefined) {
      throw vfError(404, 'VF-E005', `không tìm thấy template '${body.templateId}' trong thư viện`);
    }
    const template = entry.template;
    if (template.unavailable !== undefined) {
      const r = expandScenarioTemplate(
        template,
        data.equipment[0] ?? { id: '-', model: template.applicability.models[0] ?? '-' },
        this.#ctx(data, body.params),
      );
      return {
        templateId: template.id,
        version: template.version,
        hash: entry.hash,
        equipmentId: body.equipmentId ?? null,
        tests: [],
        yaml: '',
        unbound: r.unbound,
        diagnostics: r.diagnostics,
      };
    }
    if (template.generates === 'perSequence') {
      return this.#previewSequence(entry, data, body);
    }
    if (template.generates === 'single') {
      // Mẫu single (chưa có trong pack lõi): expand cần một thiết bị đại
      // diện cho placeholder eq; vắng equipmentId thì lấy thiết bị đầu.
      const eq =
        body.equipmentId !== undefined
          ? data.equipment.find((e) => e.id === body.equipmentId)
          : data.equipment[0];
      if (eq === undefined) {
        throw vfError(
          400,
          'VF-E004',
          `template '${template.id}' generates=single cần ít nhất một thiết bị trong dự án để preview`,
        );
      }
      return this.#expandResponse(entry, eq, data, body);
    }
    if (body.equipmentId === undefined) {
      throw vfError(
        400,
        'VF-E004',
        `preview template '${template.id}' cần equipmentId (thiết bị áp dụng: ${summarizeEntry(entry, this.#ctx(data)).applicableEquipment.join(', ') || 'không có'})`,
      );
    }
    const eq = data.equipment.find((e) => e.id === body.equipmentId);
    if (eq === undefined) {
      throw vfError(404, 'VF-E004', `thiết bị '${body.equipmentId}' không có trong dự án`);
    }
    return this.#expandResponse(entry, eq, data, body);
  }

  /**
   * Preview template perSequence (GS-01…07) theo sequenceId: đọc
   * sequences/*.yaml + topology, sinh ma trận qua generator dùng chung
   * với SequenceService/CLI (parity). Thiếu sequenceId → VF-E004/400,
   * sequence không có → SEQ-E006/404, file hỏng → SEQ-E001/422.
   */
  #previewSequence(
    entry: ScenarioTemplateEntry,
    data: ProjectData,
    body: ScenarioPreviewBody,
  ): ScenarioPreviewResponse {
    const template = entry.template;
    const paramSeq = body.params?.['sequenceId'];
    const sequenceId =
      body.sequenceId ?? (typeof paramSeq === 'string' ? paramSeq : undefined);
    if (sequenceId === undefined) {
      throw vfError(
        400,
        'VF-E004',
        `preview template '${template.id}' generates=perSequence cần sequenceId (id trong sequences/*.yaml)`,
      );
    }
    if (!SEQUENCE_ID_RE.test(sequenceId)) {
      throw new ScenarioLibraryError(400, [
        diag(
          'SEQ-E006',
          'error',
          `id sequence '${sequenceId}' sai dạng (chữ thường/số/_/-)`,
          undefined,
          SEQ_CATALOG.get('SEQ-E006')?.hint,
        ),
      ]);
    }
    const rel = `sequences/${sequenceId}.yaml`;
    const text = this.#read(rel) ?? this.#read(`sequences/${sequenceId}.yml`);
    if (text === undefined) {
      throw new ScenarioLibraryError(404, [
        diag(
          'SEQ-E006',
          'error',
          `không tìm thấy sequence '${sequenceId}' (${rel}) trong dự án`,
          { file: rel },
          SEQ_CATALOG.get('SEQ-E006')?.hint,
        ),
      ]);
    }
    let raw: unknown;
    try {
      raw = parseYaml(text) as unknown;
    } catch (err) {
      throw new ScenarioLibraryError(422, [
        diag(
          'SEQ-E001',
          'error',
          `${rel} không parse được: ${err instanceof Error ? err.message : String(err)}`,
          { file: rel },
          SEQ_CATALOG.get('SEQ-E001')?.hint,
        ),
      ]);
    }
    const parsed = sequenceSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ScenarioLibraryError(
        422,
        parsed.error.issues.map((issue) =>
          diag(
            'SEQ-E001',
            'error',
            `${rel} sai schema tại ${issue.path.join('.') || '(gốc)'}: ${issue.message}`,
            { file: rel },
            SEQ_CATALOG.get('SEQ-E001')?.hint,
          ),
        ),
      );
    }
    if (parsed.data.id !== sequenceId) {
      throw new ScenarioLibraryError(422, [
        diag(
          'SEQ-E002',
          'error',
          `id sequence '${parsed.data.id}' không khớp tên file '${sequenceId}' (${rel})`,
          { file: rel },
          SEQ_CATALOG.get('SEQ-E002')?.hint,
        ),
      ]);
    }
    let topology;
    const slash = data.plantRel.lastIndexOf('/');
    const topologyRel =
      slash >= 0 ? `${data.plantRel.slice(0, slash)}/topology.yaml` : 'topology.yaml';
    const topologyText = this.#read(topologyRel);
    if (topologyText !== undefined) {
      try {
        const t = topologyFileSchema.safeParse(parseYaml(topologyText) as unknown);
        if (t.success) topology = t.data;
      } catch {
        topology = undefined;
      }
    }
    const result = generateSequenceTests(parsed.data, {
      equipment: data.equipment,
      bindings: data.bindings,
      tags: data.tags,
      ...(topology !== undefined ? { topology } : {}),
      template: { id: template.id, version: template.version, hash: entry.hash },
    });
    return {
      templateId: template.id,
      version: template.version,
      hash: entry.hash,
      equipmentId: null,
      tests: result.cases.flatMap((c) =>
        c.tests.map((t) => ({ id: t.id, title: t.title, requirement: t.requirement })),
      ),
      yaml: result.yaml,
      unbound: result.cases
        .filter((c) => c.status === 'unbound')
        .map((c) => ({
          template: template.id,
          reason: `${c.case}: ${c.reason ?? ''}`,
          code: c.code ?? 'SEQ-W001',
        })),
      // Lỗi nạp bindings (khóa lạ/tag treo) phải lộ ra cạnh UNBOUND,
      // không để lý do "chưa có bindings" che nguyên nhân thật.
      diagnostics: [
        ...data.diagnostics.filter((d) => d.file === 'tests/bindings.yaml'),
        ...result.diagnostics,
      ],
    };
  }

  #expandResponse(
    entry: ScenarioTemplateEntry,
    eq: EquipmentInstance,
    data: ProjectData,
    body: ScenarioPreviewBody,
  ): ScenarioPreviewResponse {
    const r = expandScenarioTemplate(entry.template, eq, this.#ctx(data, body.params));
    const paramError = r.diagnostics.find((d) => d.code === 'VF-E003');
    if (paramError !== undefined) {
      throw new ScenarioLibraryError(400, r.diagnostics);
    }
    return {
      templateId: entry.template.id,
      version: entry.template.version,
      hash: entry.hash,
      equipmentId: eq.id,
      tests: r.tests.map((t) => ({ id: t.id, title: t.title, requirement: t.requirement })),
      yaml: r.yaml,
      unbound: r.unbound,
      diagnostics: r.diagnostics,
    };
  }

  /**
   * Sao chép template vào scenarios/<newId>.yaml kèm derivedFrom.
   * Cấm id đích core.* (VF-E002/400), template unavailable bị chặn
   * (VF-W001/422 — không tạo file giả), file đích đã có mà etag
   * thiếu/lệch → VF-E006/409.
   */
  copy(body: ScenarioCopyBody): ScenarioCopyResponse {
    const data = this.#load();
    const entry = data.entries.find((e) => e.template.id === body.templateId);
    if (entry === undefined) {
      throw vfError(404, 'VF-E005', `không tìm thấy template '${body.templateId}' trong thư viện`);
    }
    const template = entry.template;
    if (template.unavailable !== undefined) {
      throw new ScenarioLibraryError(422, [
        diag(
          'VF-W001',
          'error',
          `template '${template.id}' chưa khả dụng — mở ở ${template.unavailable.phase}, không sao chép file giả`,
          undefined,
          VF_CATALOG.get('VF-W001')?.hint,
        ),
      ]);
    }
    if (template.generates === 'perSequence') {
      // Template GS lõi sinh test từ sequence + bindings nhóm, không có
      // steps để sao chép/tùy biến — UI đã khóa copy, API/CLI cùng luật
      // (gate P6.3.2; docs/open-questions.md/OQ-549).
      throw vfError(
        422,
        'VF-E002',
        `template '${template.id}' generates=perSequence không sao chép được — preview theo sequenceId hoặc mở màn Sequence nhóm`,
      );
    }
    const newId = body.newId ?? defaultCopyId(template.id);
    // Kiểm id đích ở lõi dùng chung (API đã có schema, CLI không): id sai
    // dạng (slash/hoa/khoảng trắng…) tạo file scenarios/ không nạp lại
    // được hoặc nằm thư mục con vô hình — chặn VF-E002 trước khi ghi.
    if (!SCENARIO_TEMPLATE_ID_RE.test(newId)) {
      throw vfError(
        400,
        'VF-E002',
        `id đích '${newId}' sai dạng <ns>.<category>.<name> chữ thường/số/gạch dưới ngăn bằng dấu chấm — chọn id như ${defaultCopyId(template.id)}`,
      );
    }
    if (isCoreTemplateId(newId)) {
      throw vfError(
        400,
        'VF-E002',
        `id đích '${newId}' thuộc pack lõi — cấm shadow core.*; chọn tiền tố dự án (vd ${defaultCopyId(template.id)})`,
      );
    }
    if (newId === template.id) {
      throw vfError(
        400,
        'VF-E002',
        `id đích trùng template nguồn '${template.id}' — chọn id mới cho bản sao dự án`,
      );
    }
    const rel = `scenarios/${scenarioFileName(newId)}`;
    // Id đích đã thuộc template dự án ở file khác: bản sao mới sẽ bị loại
    // VF-E002 ngay khi đọc lại (bản đầu thắng) — báo trùng thay vì ok giả.
    // Cùng file đích thì luồng etag ở dưới quyết ghi đè tường minh.
    const clash = data.entries.find((e) => e.template.id === newId && e.path !== rel);
    if (clash !== undefined) {
      throw vfError(
        409,
        'VF-E002',
        `id đích '${newId}' đã thuộc template '${clash.path ?? clash.template.id}' trong thư viện — chọn id khác hoặc sửa/xóa template đó trước`,
      );
    }
    const abs = this.#abs(rel);
    if (abs === null) {
      throw vfError(400, 'VF-E006', `đường dẫn đích '${rel}' không hợp lệ`);
    }
    if (existsSync(abs)) {
      const currentEtag = createHash('sha256').update(readFileSync(abs)).digest('hex');
      if (body.etag === undefined || body.etag !== currentEtag) {
        throw vfError(
          409,
          'VF-E006',
          `file đích '${rel}' đã tồn tại (etag ${currentEtag.slice(0, 12)}…) — gửi etag hiện tại để ghi đè tường minh, hoặc chọn id khác`,
        );
      }
    }
    const derivedFrom = { id: template.id, version: template.version, hash: entry.hash };
    const text = serializeScenarioTemplate(template, { newId, derivedFrom });
    mkdirSync(dirname(abs), { recursive: true });
    const tmp = `${abs}.tmp-${randomUUID()}`;
    try {
      const fd = openSync(tmp, 'w');
      try {
        writeFileSync(fd, text, 'utf8');
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      renameSync(tmp, abs);
    } catch (err) {
      try {
        unlinkSync(tmp);
      } catch {
        // tmp có thể chưa tạo — lỗi gốc ở dưới mới là nguyên nhân.
      }
      throw err;
    }
    return {
      ok: true,
      id: newId,
      path: rel,
      etag: createHash('sha256').update(text, 'utf8').digest('hex'),
      derivedFrom,
    };
  }
}

