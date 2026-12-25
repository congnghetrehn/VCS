// Lõi equivalence thuần — @vcs/analysis (M6 §9.7, P6.3.11
// Q1–Q3=A docs/plans/P6.3.11.md): parse/chuẩn hóa/serialize/hash
// định nghĩa `verify/equivalence/*.yaml`, validate EQ-* với ngữ
// cảnh dự án do biên cấp, và so sánh hai trace (commit sau).
// Không I/O/đồng hồ/ngẫu nhiên (F12); biên server/CLI cấp
// controllers/recordings/testSets/tags và chạy hai phía.

import { createHash } from 'node:crypto';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  EQ_CATALOG,
  diag,
  equivalenceDefinitionSchema,
  type Diagnostic,
  type EquivalenceDefinition,
} from '@vcs/schemas';

export const EQUIVALENCE_DIR = 'verify/equivalence';

function hint(code: string): string | undefined {
  return EQ_CATALOG.get(code)?.hint;
}

export function eqDiag(
  code: string,
  severity: Diagnostic['severity'],
  message: string,
  file?: string,
): Diagnostic {
  return diag(code, severity, message, file !== undefined ? { file } : undefined, hint(code));
}

// --- Glob tag (`*`/`?` duy nhất, không regex tùy ý từ YAML) -------------------

export function isValidGlob(pattern: string): boolean {
  return pattern !== '' && !/[\\[\]{}()|+^$]/.test(pattern);
}

export function globToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped.replace(/\*/g, '.*').replace(/\?/g, '.')}$`);
}

export function matchGlob(pattern: string, value: string): boolean {
  return globToRegExp(pattern).test(value);
}

export function matchesAnyGlob(patterns: readonly string[], value: string): boolean {
  return patterns.some((p) => matchGlob(p, value));
}

// --- Parse + chuẩn hóa dạng tắt spec §9.7 --------------------------------------

export interface ParseEquivalenceResult {
  definition?: EquivalenceDefinition;
  diagnostics: Diagnostic[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Chuẩn hóa dạng tắt spec §9.7 trước schema strict:
 * `reference: {controller: PLC_OLD}` → `{kind: controller, ...}`,
 * `candidate: {controller: PLC1}` tương tự,
 * `inputs.mode: openLoopReplay` → `openLoop`.
 * Khóa lạ khác vẫn bị schema strict chối EQ-E001.
 */
function normalizeRaw(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const out: Record<string, unknown> = { ...raw };
  for (const side of ['reference', 'candidate'] as const) {
    const v = out[side];
    if (isRecord(v) && v['kind'] === undefined && typeof v['controller'] === 'string') {
      const keys = Object.keys(v);
      if (keys.length === 1) out[side] = { kind: 'controller', controller: v['controller'] };
    }
  }
  const inputs = out['inputs'];
  if (isRecord(inputs) && inputs['mode'] === 'openLoopReplay') {
    out['inputs'] = { ...inputs, mode: 'openLoop' };
  }
  return out;
}

export function parseEquivalenceYaml(text: string, file: string): ParseEquivalenceResult {
  let raw: unknown;
  try {
    raw = parseYaml(text) as unknown;
  } catch (err) {
    return {
      diagnostics: [
        eqDiag(
          'EQ-E001',
          'error',
          `${file} không parse được: ${err instanceof Error ? err.message : String(err)}`,
          file,
        ),
      ],
    };
  }
  const parsed = equivalenceDefinitionSchema.safeParse(normalizeRaw(raw));
  if (!parsed.success) {
    return {
      diagnostics: parsed.error.issues.map((issue) =>
        eqDiag(
          'EQ-E001',
          'error',
          `${file} sai schema tại ${issue.path.join('.') || '(gốc)'}: ${issue.message}`,
          file,
        ),
      ),
    };
  }
  return { definition: parsed.data, diagnostics: [] };
}

/** Serialize tất định dạng tường minh; parse(serialize(def)) == def. */
export function serializeEquivalence(def: EquivalenceDefinition): string {
  const out: Record<string, unknown> = {
    schemaVersion: 1,
    id: def.id,
  };
  if (def.title !== undefined) out['title'] = def.title;
  out['reference'] =
    def.reference.kind === 'recording-trace'
      ? { kind: 'recording-trace', recording: def.reference.recording }
      : { kind: 'controller', controller: def.reference.controller };
  out['candidate'] = { kind: 'controller', controller: def.candidate.controller };
  out['inputs'] = {
    mode: def.inputs.mode,
    source:
      'recording' in def.inputs.source
        ? { recording: def.inputs.source.recording }
        : { testSet: def.inputs.source.testSet },
    ...(def.inputs.durationMs !== undefined ? { durationMs: def.inputs.durationMs } : {}),
  };
  out['compare'] = {
    tags: [...def.compare.tags],
    ignore: [...def.compare.ignore],
    analogTolerance: { abs: def.compare.analogTolerance.abs, rel: def.compare.analogTolerance.rel },
    timeToleranceMs: def.compare.timeToleranceMs,
    warmupMs: def.compare.warmupMs,
    ...(Object.keys(def.compare.tagMap).length > 0
      ? {
          tagMap: Object.fromEntries(
            Object.entries(def.compare.tagMap).sort(([a], [b]) => (a < b ? -1 : 1)),
          ),
        }
      : {}),
  };
  out['acceptance'] = { minScorePercent: def.acceptance.minScorePercent };
  return stringifyYaml(out, { lineWidth: 0 });
}

/** JSON canonical: key sắp xếp đệ quy, mảng giữ thứ tự khai báo. */
export function canonicalEquivalenceJson(value: unknown): string {
  if (value === undefined) return 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalEquivalenceJson).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalEquivalenceJson(v)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Hash định nghĩa (selection_json/run provenance, gói verify). */
export function equivalenceHash(def: EquivalenceDefinition): string {
  return createHash('sha256').update(canonicalEquivalenceJson(def), 'utf8').digest('hex');
}

// --- Validate ngữ nghĩa + tham chiếu -------------------------------------------

export interface EquivalenceValidateContext {
  /** Controller id khai trong dự án; vắng = không kiểm treo controller. */
  controllers?: readonly string[];
  /** Recording id trong store; vắng = không kiểm treo recording. */
  recordings?: readonly string[];
  /** Test set id verify/sets.yaml; vắng = không kiểm treo testSet. */
  testSets?: readonly string[];
  /** Tag I/Q số/bool so sánh được; vắng = không resolve glob. */
  tags?: readonly string[];
}

export interface EquivalenceValidateResult {
  diagnostics: Diagnostic[];
  /** Tag glob khớp trừ ignore (khi context.tags có mặt). */
  resolvedTags: string[];
  ignoredTags: string[];
}

export function validateEquivalence(
  def: EquivalenceDefinition,
  file: string,
  ctx: EquivalenceValidateContext = {},
): EquivalenceValidateResult {
  const diagnostics: Diagnostic[] = [];
  const err = (code: string, message: string): void => {
    diagnostics.push(eqDiag(code, 'error', message, file));
  };

  // Glob hợp lệ.
  for (const pattern of [...def.compare.tags, ...def.compare.ignore]) {
    if (!isValidGlob(pattern)) {
      err('EQ-E002', `glob '${pattern}' không hợp lệ — chỉ dùng * và ? trong tên tag`);
    }
  }

  // Tự so.
  if (
    def.reference.kind === 'controller' &&
    def.reference.controller === def.candidate.controller
  ) {
    err(
      'EQ-E003',
      `reference và candidate cùng controller '${def.candidate.controller}' — tự so luôn identical giả`,
    );
  }

  // Tổ hợp mode/reference/source.
  const source = def.inputs.source;
  if (def.reference.kind === 'recording-trace') {
    // closedLoop hợp lệ: candidate replay journal với plant sống,
    // reference là trace gốc — hiện điểm khác biệt đầu (§9.7).
    if (!('recording' in source)) {
      err(
        'EQ-E002',
        'reference recording-trace cần inputs.source.recording cùng bản ghi (trace và journal cùng đầu vào)',
      );
    } else if (source.recording !== def.reference.recording) {
      err(
        'EQ-E002',
        `reference recording '${def.reference.recording}' khác inputs.source.recording '${source.recording}' — trace reference và journal candidate phải cùng bản ghi`,
      );
    }
  }
  if ('testSet' in source && def.reference.kind !== 'controller') {
    err('EQ-E002', 'inputs.source.testSet cần reference controller để chạy cùng set ở phía cũ');
  }
  if (def.inputs.durationMs !== undefined && def.inputs.mode !== 'closedLoop') {
    err('EQ-E002', 'inputs.durationMs chỉ dùng cho closedLoop; openLoop chạy trọn nguồn đầu vào');
  }

  // Tham chiếu treo (khi biên cấp ngữ cảnh).
  if (ctx.controllers !== undefined) {
    const known = new Set(ctx.controllers);
    if (def.reference.kind === 'controller' && !known.has(def.reference.controller)) {
      err('EQ-E005', `reference controller '${def.reference.controller}' không khai trong vcs.project.yaml`);
    }
    if (!known.has(def.candidate.controller)) {
      err('EQ-E005', `candidate controller '${def.candidate.controller}' không khai trong vcs.project.yaml`);
    }
  }
  if (ctx.recordings !== undefined) {
    const known = new Set(ctx.recordings);
    const wanted = new Set<string>();
    if (def.reference.kind === 'recording-trace') wanted.add(def.reference.recording);
    if ('recording' in source) wanted.add(source.recording);
    for (const id of wanted) {
      if (!known.has(id)) err('EQ-E005', `recording '${id}' không có trong store dự án`);
    }
  }
  if (ctx.testSets !== undefined && 'testSet' in source && !ctx.testSets.includes(source.testSet)) {
    err('EQ-E005', `testSet '${source.testSet}' không có trong verify/sets.yaml`);
  }

  // tagMap: key = tag candidate, value = tag reference riêng.
  const tagMapEntries = Object.entries(def.compare.tagMap);
  const tagMapValues = new Set(tagMapEntries.map(([, v]) => v));
  if (tagMapValues.size !== tagMapEntries.length) {
    err('EQ-E002', 'compare.tagMap có value trùng — mỗi tag reference chỉ map một tag candidate');
  }
  for (const [key, value] of tagMapEntries) {
    if (key === value) {
      err('EQ-E002', `compare.tagMap '${key}' map vào chính nó — bỏ entry thừa`);
    }
    if (!matchesAnyGlob(def.compare.tags, key) || matchesAnyGlob(def.compare.ignore, key)) {
      err('EQ-E002', `compare.tagMap key '${key}' không nằm trong compare.tags (hoặc bị ignore)`);
    }
  }

  // Resolve glob trên tag dự án.
  let resolvedTags: string[] = [];
  let ignoredTags: string[] = [];
  if (ctx.tags !== undefined) {
    const known = new Set(ctx.tags);
    for (const [key, value] of tagMapEntries) {
      if (!known.has(key)) err('EQ-E005', `compare.tagMap key '${key}' không phải tag I/Q số/bool của dự án`);
      if (!known.has(value)) err('EQ-E005', `compare.tagMap value '${value}' không phải tag I/Q số/bool của dự án`);
    }
    const matched = ctx.tags.filter((t) => matchesAnyGlob(def.compare.tags, t));
    ignoredTags = matched.filter((t) => matchesAnyGlob(def.compare.ignore, t)).sort();
    resolvedTags = matched
      .filter((t) => !matchesAnyGlob(def.compare.ignore, t))
      // Tag chỉ phía reference (value của tagMap, không phải key)
      // không tự thành dòng so candidate-missing.
      .filter((t) => !tagMapValues.has(t) || t in def.compare.tagMap)
      .sort();
    // OQ-697: pattern treo một phần lộ từng pattern (warning, không
    // chặn lưu/chạy, verdict không đổi — định nghĩa dùng chung nhiều
    // dự án vẫn dùng được). Khớp 0 toàn bộ giữ EQ-E004 duy nhất bên
    // dưới (message đã liệt kê mọi pattern). Pattern invalid đã có
    // EQ-E002, pattern trùng chỉ báo một lần. Ignore khớp tag ngoài
    // phạm vi compare không báo (ignore phòng thủ/dùng chung).
    const warn = (code: string, message: string): void => {
      diagnostics.push(eqDiag(code, 'warning', message, file));
    };
    if (matched.length > 0) {
      for (const pattern of new Set(def.compare.tags)) {
        if (isValidGlob(pattern) && !ctx.tags.some((t) => matchGlob(pattern, t))) {
          warn(
            'EQ-W006',
            `compare.tags pattern '${pattern}' không khớp tag I/Q số/bool nào của dự án — pattern này không đóng góp tag so sánh nào`,
          );
        }
      }
    }
    for (const pattern of new Set(def.compare.ignore)) {
      if (isValidGlob(pattern) && !ctx.tags.some((t) => matchGlob(pattern, t))) {
        warn(
          'EQ-W007',
          `compare.ignore pattern '${pattern}' không khớp tag I/Q số/bool nào của dự án — pattern này không loại trừ tag nào`,
        );
      }
    }
    if (matched.length === 0) {
      err(
        'EQ-E004',
        `compare.tags [${def.compare.tags.join(', ')}] không khớp tag I/Q số/bool nào của dự án`,
      );
    } else if (resolvedTags.length === 0) {
      err('EQ-E004', 'compare.ignore nuốt hết tag khớp compare.tags — không còn tag nào để so');
    }
  }

  return { diagnostics, resolvedTags, ignoredTags };
}
