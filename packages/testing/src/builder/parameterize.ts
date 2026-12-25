// Lõi tham số hóa test → template — @vcs/testing (M6 §9.3, P6.3.4 Q3=A).
// Literal trong test thành tham số có kiểu, tick từng lần xuất hiện
// (đường dẫn), thiết bị gốc tổng quát hóa thành ${eq}/$${eq}.role,
// id project.<category>.<name> cấm shadow core.*, preview expand +
// so chữ ký ở server trước khi lưu. Bước không biểu diễn được trong
// schema template (controller/plcWrite/checkpoint/restore/run macro,
// ceCell) chặn VF-E013 liệt kê rõ — không bỏ im lặng.

import { createHash } from 'node:crypto';
import {
  VF_CATALOG,
  diag,
  isCoreTemplateId,
  scenarioTemplateSchema,
  type Diagnostic,
  type ScenarioParameter,
  type ScenarioParamType,
  type ScenarioTemplate,
} from '@vcs/schemas';
import { canonicalJson } from '../ce/generate.js';
import { serializeScenarioTemplate } from '../scenario/template.js';
import {
  collectBuilderRefs,
  stepKind,
  type BuilderEquipmentRef,
  type RawRecord,
} from './document.js';

export type Scalar = boolean | number | string;

export interface LiteralOccurrence {
  /** Đường dẫn trong test, vd steps[1].inject.fault, steps[0].set.ESTOP_OK. */
  path: string;
  value: Scalar;
  suggestedType: ScenarioParamType;
  /** Ngữ cảnh ngắn cho UI (loại bước/trường). */
  context: string;
}

export interface ParameterizeSelection {
  name: string;
  type: ScenarioParamType;
  /** Đường dẫn lần xuất hiện được tick thay bằng ${name}. */
  occurrences: string[];
  default?: Scalar;
  required?: boolean;
  min?: number;
  max?: number;
  enum?: Scalar[];
  description?: { vi: string; en: string };
}

export interface ParameterizeInput {
  test: RawRecord;
  sourceFile: string;
  id: string;
  title: { vi: string; en: string };
  category: string;
  severity: 'major' | 'minor';
  tags?: string[];
  requirement?: string[];
  /** Thiết bị gốc tổng quát hóa thành ${eq} (perEquipment). */
  equipmentId?: string;
  applicability: {
    models: string[];
    rolesRequired: string[];
    faultsRequired: string[];
    presetsRequired?: string[];
    where?: string;
  };
  parameters: ParameterizeSelection[];
  version?: number;
}

export interface ParameterizeResult {
  template?: ScenarioTemplate;
  yaml?: string;
  /** sha256 canonical của test nguồn (provenance/audit). */
  sourceHash: string;
  diagnostics: Diagnostic[];
}

const DURATION_KEYS = new Set([
  'within',
  'for',
  'duration',
  'timeout',
  'ms',
  'at',
  'notBefore',
]);

function isRecord(v: unknown): v is RawRecord {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function vfError(message: string): Diagnostic {
  return diag('VF-E013', 'error', message, undefined, VF_CATALOG.get('VF-E013')?.hint);
}

function suggestType(
  key: string,
  value: Scalar,
  ctx: { equipmentIds: ReadonlySet<string>; tagNames: ReadonlySet<string> },
): ScenarioParamType {
  if (key === 'equipment' || (typeof value === 'string' && ctx.equipmentIds.has(value))) {
    return 'equipment';
  }
  if (key === 'tag' || (typeof value === 'string' && ctx.tagNames.has(value))) return 'tag';
  if (DURATION_KEYS.has(key)) return 'duration';
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  return 'string';
}

/** Quét mọi literal scalar trong setup/steps/expect/teardown. */
export function collectLiteralOccurrences(
  test: RawRecord,
  ctx?: { equipmentIds?: ReadonlySet<string>; tagNames?: ReadonlySet<string> },
): LiteralOccurrence[] {
  const context = {
    equipmentIds: ctx?.equipmentIds ?? new Set<string>(),
    tagNames: ctx?.tagNames ?? new Set<string>(),
  };
  const out: LiteralOccurrence[] = [];
  const walk = (value: unknown, path: string, key: string): void => {
    if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
      if (typeof value === 'string' && value === '') return;
      out.push({
        path,
        value,
        suggestedType: suggestType(key, value, context),
        context: path.replace(/\[\d+\]/g, '[]'),
      });
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, i) => { walk(item, `${path}[${String(i)}]`, key); });
      return;
    }
    if (isRecord(value)) {
      for (const [k, v] of Object.entries(value)) {
        // Khóa của set/force/plcWrite là tên tag — một lần xuất hiện riêng.
        if ((key === 'set' || key === 'force' || key === 'plcWrite') && path.endsWith(`.${key}`)) {
          out.push({
            path: `${path}.${k}#key`,
            value: k,
            suggestedType: 'tag',
            context: `${path.replace(/\[\d+\]/g, '[]')}.<tag>`,
          });
        }
        walk(v, `${path}.${k}`, k);
      }
    }
  };
  for (const section of ['setup', 'steps', 'expect', 'teardown'] as const) {
    const items = test[section];
    if (Array.isArray(items)) {
      items.forEach((item, i) => { walk(item, `${section}[${String(i)}]`, section); });
    }
  }
  return out;
}

/** Gợi ý applicability từ test + thiết bị gốc (người dùng xác nhận/sửa). */
export function suggestApplicability(
  test: RawRecord,
  equipmentId: string,
  equipment: ReadonlyMap<string, BuilderEquipmentRef>,
): ParameterizeInput['applicability'] {
  const info = equipment.get(equipmentId);
  const refs = collectBuilderRefs(test);
  const roles = new Set<string>();
  for (const r of refs.roles) if (r.equipment === equipmentId) roles.add(r.role);
  const faults = new Set<string>();
  for (const f of refs.faults) if (f.equipment === equipmentId) faults.add(f.fault);
  const presets = new Set<string>();
  for (const section of ['setup', 'steps', 'teardown'] as const) {
    const items = test[section];
    if (!Array.isArray(items)) continue;
    for (const step of items) {
      if (!isRecord(step)) continue;
      const inject = step['inject'];
      if (
        isRecord(inject) &&
        inject['equipment'] === equipmentId &&
        typeof inject['preset'] === 'string'
      ) {
        presets.add(inject['preset']);
      }
    }
  }
  return {
    models: info !== undefined ? [info.model] : [],
    rolesRequired: [...roles].sort(),
    faultsRequired: [...faults].sort(),
    presetsRequired: [...presets].sort(),
  };
}

const UNSUPPORTED_STEPS = new Set(['controller', 'plcWrite', 'checkpoint', 'restore', 'run']);

function parsePath(path: string): (string | number)[] {
  const parts: (string | number)[] = [];
  for (const seg of path.split('.')) {
    const m = /^([^[]+)((?:\[\d+\])*)$/.exec(seg);
    if (m === null) return [];
    parts.push(m[1] as string);
    const indexes = (m[2] ?? '').match(/\d+/g) ?? [];
    for (const idx of indexes) parts.push(Number(idx));
  }
  return parts;
}

/** Đặt giá trị tại đường dẫn; khóa tag của set/force đổi tên khóa. */
function setAtPath(root: RawRecord, rawPath: string, value: unknown): boolean {
  const path = rawPath.endsWith('#key') ? rawPath.slice(0, -'#key'.length) : rawPath;
  const parts = parsePath(path);
  if (parts.length === 0) return false;
  let cur: unknown = root;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i] as string | number;
    if (Array.isArray(cur) && typeof part === 'number') cur = cur[part];
    else if (isRecord(cur) && typeof part === 'string') cur = cur[part];
    else return false;
    if (cur === undefined) return false;
  }
  const last = parts[parts.length - 1] as string | number;
  if (Array.isArray(cur) && typeof last === 'number') {
    if (last < 0 || last >= cur.length) return false;
    cur[last] = value;
    return true;
  }
  if (isRecord(cur) && typeof last === 'string') {
    // Đường dẫn khóa tag: steps[0].set.TAG → đổi tên khóa, giữ giá trị.
    const parentKey = parts[parts.length - 2];
    if (
      (parentKey === 'set' || parentKey === 'force' || parentKey === 'plcWrite') &&
      typeof value === 'string' &&
      last in cur
    ) {
      const entries = Object.entries(cur).map(([k, v]) => [k === last ? value : k, v] as const);
      for (const k of Object.keys(cur)) {
        // Xóa để dựng lại đúng thứ tự (không dùng delete khóa động).
        Reflect.deleteProperty(cur, k);
      }
      for (const [k, v] of entries) cur[k] = v;
      return true;
    }
    if (!(last in cur)) return false;
    cur[last] = value;
    return true;
  }
  return false;
}

function generalizeEquipment(value: unknown, equipmentId: string): unknown {
  if (typeof value === 'string') {
    if (value === equipmentId) return '${eq}';
    // Replacer hàm: chuỗi thay thế '$${eq}' bị JS hiểu $$ là $ literal.
    return value
      .replaceAll(`$${equipmentId}.`, () => '$${eq}.')
      .replaceAll(`@${equipmentId}.`, () => '@${eq}.');
  }
  if (Array.isArray(value)) return value.map((v) => generalizeEquipment(v, equipmentId));
  if (isRecord(value)) {
    const out: RawRecord = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = generalizeEquipment(v, equipmentId);
    }
    return out;
  }
  return value;
}

export function parameterizeTest(input: ParameterizeInput): ParameterizeResult {
  const diagnostics: Diagnostic[] = [];
  const sourceHash = createHash('sha256')
    .update(canonicalJson(input.test), 'utf8')
    .digest('hex');
  const testId = typeof input.test['id'] === 'string' ? input.test['id'] : '(không id)';

  if (isCoreTemplateId(input.id)) {
    diagnostics.push(
      diag(
        'VF-E002',
        'error',
        `id template đích '${input.id}' thuộc pack lõi core.* — cấm shadow, dùng project.<category>.<name>`,
        undefined,
        VF_CATALOG.get('VF-E002')?.hint,
      ),
    );
  }
  if (!/^project\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/.test(input.id)) {
    diagnostics.push(
      vfError(`id template đích '${input.id}' phải dạng project.<category>.<name> (chữ thường/số/_)`),
    );
  }
  if (input.applicability.models.length === 0) {
    diagnostics.push(vfError('applicability.models rỗng — chọn ít nhất một model thiết bị'));
  }

  // Bước/kỳ vọng không biểu diễn được → chặn liệt kê.
  for (const section of ['setup', 'steps', 'teardown'] as const) {
    const items = input.test[section];
    if (!Array.isArray(items)) continue;
    items.forEach((step, i) => {
      const kind = stepKind(step);
      if (UNSUPPORTED_STEPS.has(kind)) {
        diagnostics.push(
          vfError(
            `bước ${section}[${String(i)}] loại '${kind}' không biểu diễn được trong template — gỡ bước hoặc giữ test thủ công`,
          ),
        );
      }
      if (kind === 'expect' && isRecord(step) && Array.isArray(step['expect'])) {
        for (const item of step['expect']) {
          if (isRecord(item) && item['ceCell'] !== undefined) {
            diagnostics.push(
              vfError(`kỳ vọng trong ${section}[${String(i)}] có ceCell — template không mang ceCell, gỡ trước khi tham số hóa`),
            );
          }
        }
      }
    });
  }
  const rootExpect = input.test['expect'];
  if (Array.isArray(rootExpect)) {
    rootExpect.forEach((item, i) => {
      if (isRecord(item) && item['ceCell'] !== undefined) {
        diagnostics.push(
          vfError(`kỳ vọng expect[${String(i)}] có ceCell — template không mang ceCell, gỡ trước khi tham số hóa`),
        );
      }
    });
  }

  const seenNames = new Set<string>();
  const tickedPaths = new Set<string>();
  for (const p of input.parameters) {
    if (seenNames.has(p.name)) {
      diagnostics.push(vfError(`trùng tên tham số '${p.name}'`));
    }
    seenNames.add(p.name);
    if (p.occurrences.length === 0) {
      diagnostics.push(
        vfError(`tham số '${p.name}' chưa tick lần xuất hiện nào — tick ít nhất một literal`),
      );
    }
    for (const path of p.occurrences) {
      if (tickedPaths.has(path)) {
        diagnostics.push(vfError(`lần xuất hiện '${path}' bị tick cho hai tham số`));
      }
      tickedPaths.add(path);
    }
    if (p.required === true && p.default !== undefined) {
      diagnostics.push(vfError(`tham số '${p.name}' vừa required vừa có default — chọn một`));
    }
    if (p.min !== undefined && p.max !== undefined && p.min > p.max) {
      diagnostics.push(vfError(`tham số '${p.name}': min > max`));
    }
    if (
      typeof p.default === 'number' &&
      ((p.min !== undefined && p.default < p.min) || (p.max !== undefined && p.default > p.max))
    ) {
      diagnostics.push(vfError(`tham số '${p.name}': default ${String(p.default)} ngoài [min, max]`));
    }
    if (p.enum !== undefined && p.default !== undefined && !p.enum.includes(p.default)) {
      diagnostics.push(vfError(`tham số '${p.name}': default không thuộc enum`));
    }
  }
  if (diagnostics.some((d) => d.severity === 'error')) {
    return { sourceHash, diagnostics };
  }

  // Thân template: clone sections, thay placeholder theo tick, tổng quát eq.
  const body: RawRecord = {};
  for (const section of ['setup', 'steps', 'expect', 'teardown'] as const) {
    const items = input.test[section];
    body[section] = Array.isArray(items) ? structuredClone(items) : [];
  }
  for (const p of input.parameters) {
    for (const path of p.occurrences) {
      if (!setAtPath(body, path, `\${${p.name}}`)) {
        diagnostics.push(vfError(`không tìm thấy lần xuất hiện '${path}' trong test '${testId}'`));
      }
    }
  }
  if (diagnostics.some((d) => d.severity === 'error')) {
    return { sourceHash, diagnostics };
  }
  const generalized =
    input.equipmentId !== undefined && input.equipmentId !== ''
      ? (generalizeEquipment(body, input.equipmentId) as RawRecord)
      : body;

  const parameters: ScenarioParameter[] = input.parameters.map((p) => ({
    name: p.name,
    type: p.type,
    ...(p.default !== undefined ? { default: p.default } : {}),
    required: p.required ?? false,
    ...(p.min !== undefined ? { min: p.min } : {}),
    ...(p.max !== undefined ? { max: p.max } : {}),
    ...(p.enum !== undefined ? { enum: p.enum } : {}),
    ...(p.description !== undefined ? { description: p.description } : {}),
  }));

  const provenance = `Tham số hóa từ test ${testId} (${input.sourceFile}, sha256 ${sourceHash}) bằng scenario builder P6.3.4.`;
  const candidate = {
    kind: 'template',
    id: input.id,
    version: input.version ?? 1,
    title: input.title,
    description: { vi: provenance, en: provenance },
    category: input.category,
    severity: input.severity,
    tags: input.tags ?? [],
    requirement: input.requirement ?? [],
    applicability: {
      models: input.applicability.models,
      rolesRequired: input.applicability.rolesRequired,
      faultsRequired: input.applicability.faultsRequired,
      presetsRequired: input.applicability.presetsRequired ?? [],
      ...(input.applicability.where !== undefined && input.applicability.where !== ''
        ? { where: input.applicability.where }
        : {}),
    },
    parameters,
    generates: 'perEquipment',
    setup: generalized['setup'],
    steps: generalized['steps'],
    expect: generalized['expect'],
    teardown: generalized['teardown'],
  };
  const parsed = scenarioTemplateSchema.safeParse(candidate);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      diagnostics.push(
        vfError(`template không hợp lệ tại ${issue.path.join('.') || '(gốc)'}: ${issue.message}`),
      );
    }
    return { sourceHash, diagnostics };
  }
  return {
    template: parsed.data,
    yaml: serializeScenarioTemplate(parsed.data),
    sourceHash,
    diagnostics,
  };
}
