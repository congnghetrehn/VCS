// Thư viện kịch bản: gộp pack lõi + template dự án, set truy vấn tag —
// @vcs/testing (M6 §9.1, P6.3.1). Cấm shadow id core (VF-E002): template
// dự án dùng id `core.*` hoặc trùng id template khác bị loại kèm diagnostic,
// bản lõi luôn thắng. Bản sao lệch version/hash gốc → VF-W002.

import { parse as parseYaml } from 'yaml';
import {
  DEFAULT_SCENARIO_SETS,
  VF_CATALOG,
  diag,
  isCoreTemplateId,
  scenarioSetsFileSchema,
  type Diagnostic,
  type ScenarioSet,
  type ScenarioSetSummary,
  type ScenarioTemplate,
  type ScenarioTemplateSummary,
} from '@vcs/schemas';

import { applicableEquipment, type ScenarioExpandContext } from './expand.js';
import { loadScenarioTemplateYaml, scenarioTemplateHash } from './template.js';

export interface ScenarioTemplateEntry {
  template: ScenarioTemplate;
  hash: string;
  source: 'core' | 'project';
  /** Đường dẫn tương đối (template dự án: scenarios/<id>.yaml). */
  path?: string;
  yamlText: string;
}

export interface ScenarioLibrary {
  entries: ScenarioTemplateEntry[];
  diagnostics: Diagnostic[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Nhận diện plant scenario M2 legacy trong namespace scenarios/ chung
 * với verify template P6.3 (HOTFIX 2026-12-24, Problems triage §2.4):
 * đúng hình name (chuỗi không rỗng) + steps (mảng) + (expects mảng
 * hoặc simulation object) và KHÔNG có khóa `kind`. Có `kind` (bất kể
 * giá trị), thiếu một phần của hình legacy, YAML hỏng/scalar → false
 * để đường parse template báo VF-E001 như cũ, không nuốt im lặng.
 * Consumer của plant scenario là CLI `vcs plant`; đổi tên thư mục một
 * phía là quyết định riêng (OQ-684).
 */
export function isLegacyPlantScenario(yamlText: string): boolean {
  let root: unknown;
  try {
    root = parseYaml(yamlText) as unknown;
  } catch {
    return false;
  }
  if (!isRecord(root)) return false;
  if ('kind' in root) return false;
  if (typeof root['name'] !== 'string' || root['name'] === '') return false;
  if (!Array.isArray(root['steps'])) return false;
  return Array.isArray(root['expects']) || isRecord(root['simulation']);
}

/** Dựng entry từ YAML (pack lõi hoặc file dự án); lỗi → diagnostic VF-E001. */
export function entryFromYaml(
  yamlText: string,
  source: 'core' | 'project',
  path?: string,
): { entry?: ScenarioTemplateEntry; diagnostics: Diagnostic[] } {
  const loaded = loadScenarioTemplateYaml(yamlText, path ?? `core:${source}`);
  if (loaded.template === undefined || loaded.hash === undefined) {
    return { diagnostics: loaded.diagnostics };
  }
  return {
    entry: {
      template: loaded.template,
      hash: loaded.hash,
      source,
      ...(path !== undefined ? { path } : {}),
      yamlText,
    },
    diagnostics: loaded.diagnostics,
  };
}

/**
 * Gộp thư viện: lõi trước, dự án sau. Template dự án shadow id core hoặc
 * trùng id đã có → VF-E002 + loại (không ghi đè im lặng). derivedFrom lệch
 * version/hash của template gốc hiện có → VF-W002 (vẫn dùng bản sao).
 */
export function buildScenarioLibrary(
  core: readonly ScenarioTemplateEntry[],
  project: readonly ScenarioTemplateEntry[],
): ScenarioLibrary {
  const diagnostics: Diagnostic[] = [];
  const byId = new Map<string, ScenarioTemplateEntry>();
  for (const entry of core) {
    if (byId.has(entry.template.id)) {
      diagnostics.push(
        diag(
          'VF-E002',
          'error',
          `pack core-scenarios trùng id template '${entry.template.id}'`,
          undefined,
          VF_CATALOG.get('VF-E002')?.hint,
        ),
      );
      continue;
    }
    byId.set(entry.template.id, entry);
  }
  for (const entry of project) {
    const id = entry.template.id;
    if (isCoreTemplateId(id)) {
      diagnostics.push(
        diag(
          'VF-E002',
          'error',
          `template dự án '${entry.path ?? id}' dùng id lõi '${id}' — cấm shadow pack core-scenarios; đổi id sang tiền tố dự án và giữ derivedFrom`,
          entry.path !== undefined ? { file: entry.path, line: 1, col: 1 } : undefined,
          VF_CATALOG.get('VF-E002')?.hint,
        ),
      );
      continue;
    }
    if (byId.has(id)) {
      diagnostics.push(
        diag(
          'VF-E002',
          'error',
          `template dự án '${entry.path ?? id}' trùng id '${id}' đã có trong thư viện — bản đầu tiên thắng, bản này bị loại`,
          entry.path !== undefined ? { file: entry.path, line: 1, col: 1 } : undefined,
          VF_CATALOG.get('VF-E002')?.hint,
        ),
      );
      continue;
    }
    byId.set(id, entry);
  }
  for (const entry of byId.values()) {
    const derived = entry.template.derivedFrom;
    if (derived === undefined) continue;
    const origin = byId.get(derived.id);
    if (origin === undefined) {
      diagnostics.push(
        diag(
          'VF-W002',
          'warning',
          `template '${entry.template.id}' derivedFrom '${derived.id}' không còn trong thư viện — không kiểm được lệch phiên bản`,
          entry.path !== undefined ? { file: entry.path, line: 1, col: 1 } : undefined,
          VF_CATALOG.get('VF-W002')?.hint,
        ),
      );
    } else if (origin.template.version !== derived.version || origin.hash !== derived.hash) {
      diagnostics.push(
        diag(
          'VF-W002',
          'warning',
          `template '${entry.template.id}' sao từ '${derived.id}' v${String(derived.version)}#${derived.hash.slice(0, 12)} nhưng bản gốc hiện là v${String(origin.template.version)}#${origin.hash.slice(0, 12)} — xem diff trước khi dùng làm bằng chứng`,
          entry.path !== undefined ? { file: entry.path, line: 1, col: 1 } : undefined,
          VF_CATALOG.get('VF-W002')?.hint,
        ),
      );
    }
  }
  const entries = [...byId.values()].sort((a, b) =>
    a.template.id < b.template.id ? -1 : a.template.id > b.template.id ? 1 : 0,
  );
  return { entries, diagnostics };
}

export function summarizeEntry(
  entry: ScenarioTemplateEntry,
  ctx: ScenarioExpandContext,
): ScenarioTemplateSummary {
  const t = entry.template;
  return {
    id: t.id,
    version: t.version,
    hash: entry.hash,
    title: t.title,
    ...(t.description !== undefined ? { description: t.description } : {}),
    category: t.category,
    severity: t.severity,
    tags: [...t.tags],
    requirement: [...t.requirement],
    source: entry.source,
    ...(entry.path !== undefined ? { path: entry.path } : {}),
    ...(t.derivedFrom !== undefined ? { derivedFrom: t.derivedFrom } : {}),
    applicability: t.applicability,
    parameters: t.parameters,
    generates: t.generates,
    ...(t.unavailable !== undefined ? { unavailable: t.unavailable } : {}),
    applicableEquipment: applicableEquipment(t, ctx),
  };
}

// --- Sets: truy vấn tag trong verify/sets.yaml ---

/** Template khớp set: (tagsAny rỗng hoặc giao nhau) + tagsAll đủ +
 *  severity/category khớp + id tường minh cộng thêm. Unavailable vẫn khớp
 *  truy vấn (hiện rõ chưa khả dụng) nhưng không sinh test. */
export function matchScenarioSet(
  set: ScenarioSet,
  entries: readonly ScenarioTemplateEntry[],
): string[] {
  const matched = new Set<string>();
  for (const entry of entries) {
    const t = entry.template;
    if (set.templates.includes(t.id)) {
      matched.add(t.id);
      continue;
    }
    if (set.tagsAny.length > 0 && !set.tagsAny.some((tag) => t.tags.includes(tag))) continue;
    if (!set.tagsAll.every((tag) => t.tags.includes(tag))) continue;
    if (set.severity !== undefined && t.severity !== set.severity) continue;
    if (set.categories.length > 0 && !set.categories.includes(t.category)) continue;
    // Set không khai tiêu chí nào = không khớp gì (tránh set rỗng nuốt hết).
    if (
      set.tagsAny.length === 0 &&
      set.tagsAll.length === 0 &&
      set.severity === undefined &&
      set.categories.length === 0
    ) {
      continue;
    }
    matched.add(t.id);
  }
  return [...matched].sort();
}

export function summarizeSets(
  sets: readonly ScenarioSet[],
  entries: readonly ScenarioTemplateEntry[],
): ScenarioSetSummary[] {
  return sets.map((set) => ({
    id: set.id,
    ...(set.title !== undefined ? { title: set.title } : {}),
    tagsAny: [...set.tagsAny],
    tagsAll: [...set.tagsAll],
    ...(set.severity !== undefined ? { severity: set.severity } : {}),
    categories: [...set.categories],
    templates: [...set.templates],
    matchedTemplateIds: matchScenarioSet(set, entries),
  }));
}

export interface LoadedScenarioSets {
  sets: ScenarioSet[];
  fromFile: boolean;
  diagnostics: Diagnostic[];
}

/** Parse verify/sets.yaml; vắng file (text undefined) → set mặc định. */
export function loadScenarioSetsYaml(text: string | undefined): LoadedScenarioSets {
  if (text === undefined) {
    return { sets: DEFAULT_SCENARIO_SETS.map((s) => ({ ...s })), fromFile: false, diagnostics: [] };
  }
  let raw: unknown;
  try {
    raw = parseYaml(text) as unknown;
  } catch (err) {
    return {
      sets: [],
      fromFile: true,
      diagnostics: [
        diag(
          'VF-E009',
          'error',
          `verify/sets.yaml không parse được: ${err instanceof Error ? err.message : String(err)}`,
          { file: 'verify/sets.yaml', line: 1, col: 1 },
          VF_CATALOG.get('VF-E009')?.hint,
        ),
      ],
    };
  }
  const parsed = scenarioSetsFileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      sets: [],
      fromFile: true,
      diagnostics: parsed.error.issues.map((issue) =>
        diag(
          'VF-E009',
          'error',
          `verify/sets.yaml không hợp lệ tại ${issue.path.join('.') || '(gốc)'}: ${issue.message}`,
          { file: 'verify/sets.yaml', line: 1, col: 1 },
          VF_CATALOG.get('VF-E009')?.hint,
        ),
      ),
    };
  }
  return { sets: parsed.data.sets, fromFile: true, diagnostics: [] };
}

/** Hash hiện tại của một template (re-export cho caller server/CLI). */
export { scenarioTemplateHash };
