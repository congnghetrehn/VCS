// Procedure FAT/SAT/loop-check — @vcs/fat (M6 §9.8, P6.3.7 Q1=A
// docs/plans/P6.3.7.md): schema strict fat/procedures/*.yaml, parse/
// serialize tất định, validate tham chiếu treo (test/set/requirement
// chặn lưu), expand auto→bước con cho snapshot phiên. Lõi thuần:
// biên server/CLI cấp index test/set/requirement.

import { createHash } from 'node:crypto';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { z } from 'zod';
import { FAT_CATALOG, LOOP_CATALOG, PUN_CATALOG, diag, type Diagnostic } from '@vcs/schemas';
import { loopDataSchema, validateLoopData, type LoopData } from './loopcheck.js';

export const fatKindSchema = z.enum(['fat', 'sat', 'loopcheck']);
export type FatKind = z.infer<typeof fatKindSchema>;

export const stepKindSchema = z.enum(['manual', 'measure', 'auto', 'note', 'gate', 'loop']);
export type StepKind = z.infer<typeof stepKindSchema>;

// Không '/' trong id: procedure id là tên file fat/procedures/<id>.yaml
// (id lồng thư mục sẽ thoát danh sách), step id '/' trùng dạng id bước
// con auto `<stepId>/<testId>` của snapshot (gate P6.3.7).
const idSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'id chỉ gồm chữ/số và . _ - (không /)');

const stepBase = {
  id: idSchema,
  title: z.string().min(1).max(500),
  instruction: z.string().max(10000).optional(),
  acceptance: z.string().max(5000).optional(),
  requirement: z.array(z.string().min(1).max(128)).max(100).optional(),
  witnessRequired: z.boolean().optional(),
  evidenceRequired: z.boolean().optional(),
  criticality: z.enum(['major', 'minor']).optional(),
  optional: z.boolean().optional(),
};

export const fatStepSchema = z.discriminatedUnion('kind', [
  z.object({ ...stepBase, kind: z.literal('manual') }).strict(),
  z.object({ ...stepBase, kind: z.literal('note') }).strict(),
  z
    .object({
      ...stepBase,
      kind: z.literal('measure'),
      quantity: z.string().min(1).max(100),
      unit: z.string().min(1).max(32),
      min: z.number().optional(),
      max: z.number().optional(),
    })
    .strict(),
  z
    .object({
      ...stepBase,
      kind: z.literal('auto'),
      test: z.string().min(1).max(256).optional(),
      select: z
        .object({
          set: z.string().min(1).max(128).optional(),
          tags: z.array(z.string().min(1).max(128)).max(50).optional(),
        })
        .strict()
        .optional(),
    })
    .strict(),
  z
    .object({
      ...stepBase,
      kind: z.literal('gate'),
      rule: z.string().min(1).max(200),
    })
    .strict(),
  z
    .object({
      ...stepBase,
      kind: z.literal('loop'),
      loop: loopDataSchema,
    })
    .strict(),
]);
export type FatStep = z.infer<typeof fatStepSchema>;

export const fatSectionSchema = z
  .object({
    id: idSchema,
    title: z.string().min(1).max(500),
    steps: z.array(fatStepSchema).min(1).max(2000),
  })
  .strict();
export type FatSection = z.infer<typeof fatSectionSchema>;

export const fatProcedureSchema = z
  .object({
    kind: fatKindSchema,
    id: idSchema,
    version: z.number().int().min(1).max(100000),
    title: z.string().min(1).max(500),
    references: z
      .object({
        project: z.string().max(500).optional(),
        contract: z.string().max(500).optional(),
      })
      .strict()
      .optional(),
    sections: z.array(fatSectionSchema).min(1).max(500),
  })
  .strict();
export type FatProcedure = z.infer<typeof fatProcedureSchema>;

/** Cấu hình punch tùy chọn fat/punch.yaml (Q3=A): nhãn/thứ tự severity. */
export const punchConfigSchema = z
  .object({
    severities: z
      .array(
        z
          .object({
            id: z.enum(['A', 'B', 'C']),
            label: z.string().min(1).max(100),
            order: z.number().int().min(0).max(100),
          })
          .strict(),
      )
      .min(1)
      .max(3),
  })
  .strict();
export type PunchConfig = z.infer<typeof punchConfigSchema>;

export const DEFAULT_PUNCH_CONFIG: PunchConfig = {
  severities: [
    { id: 'A', label: 'A — chặn nghiệm thu', order: 0 },
    { id: 'B', label: 'B — sửa trước bàn giao', order: 1 },
    { id: 'C', label: 'C — ghi nhận/cải tiến', order: 2 },
  ],
};

export function fatDiag(code: string, message: string, file?: string): Diagnostic {
  const catalog = code.startsWith('PUN-') ? PUN_CATALOG : code.startsWith('LOOP-') ? LOOP_CATALOG : FAT_CATALOG;
  return diag(
    code,
    catalog.get(code)?.severity ?? 'error',
    message,
    file !== undefined ? { file } : undefined,
    catalog.get(code)?.hint,
  );
}

export interface ParseProcedureResult {
  procedure?: FatProcedure;
  diagnostics: Diagnostic[];
}

/** Parse YAML procedure: lỗi cú pháp/schema → FAT-E001, không ném. */
export function parseProcedure(text: string, file?: string): ParseProcedureResult {
  let raw: unknown;
  try {
    raw = parseYaml(text) as unknown;
  } catch (err) {
    return {
      diagnostics: [
        fatDiag(
          'FAT-E001',
          `YAML procedure sai cú pháp: ${err instanceof Error ? err.message : String(err)}`,
          file,
        ),
      ],
    };
  }
  const parsed = fatProcedureSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      diagnostics: parsed.error.issues.map((i) =>
        fatDiag('FAT-E001', `procedure ${i.path.join('.') || '(gốc)'}: ${i.message}`, file),
      ),
    };
  }
  return { procedure: parsed.data, diagnostics: [] };
}

export function parsePunchConfig(text: string, file?: string): {
  config?: PunchConfig;
  diagnostics: Diagnostic[];
} {
  let raw: unknown;
  try {
    raw = parseYaml(text) as unknown;
  } catch (err) {
    return {
      diagnostics: [
        fatDiag(
          'PUN-E001',
          `YAML punch config sai cú pháp: ${err instanceof Error ? err.message : String(err)}`,
          file,
        ),
      ],
    };
  }
  const parsed = punchConfigSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      diagnostics: parsed.error.issues.map((i) =>
        fatDiag('PUN-E001', `punch config ${i.path.join('.') || '(gốc)'}: ${i.message}`, file),
      ),
    };
  }
  const ids = parsed.data.severities.map((s) => s.id);
  const orders = parsed.data.severities.map((s) => s.order);
  const diagnostics: Diagnostic[] = [];
  if (new Set(ids).size !== ids.length) {
    diagnostics.push(fatDiag('PUN-E001', 'punch config trùng severity id', file));
  }
  if (new Set(orders).size !== orders.length) {
    diagnostics.push(fatDiag('PUN-E001', 'punch config trùng order severity', file));
  }
  return diagnostics.length > 0 ? { diagnostics } : { config: parsed.data, diagnostics };
}

/** Serialize tất định: dựng lại object theo thứ tự khóa cố định để
 * parse→serialize→hash ổn định bất kể thứ tự khóa đầu vào. */
export function serializeProcedure(proc: FatProcedure): string {
  const step = (s: FatStep): Record<string, unknown> => {
    const out: Record<string, unknown> = { id: s.id, kind: s.kind, title: s.title };
    if (s.instruction !== undefined) out['instruction'] = s.instruction;
    if (s.acceptance !== undefined) out['acceptance'] = s.acceptance;
    if (s.requirement !== undefined) out['requirement'] = s.requirement;
    if (s.witnessRequired !== undefined) out['witnessRequired'] = s.witnessRequired;
    if (s.evidenceRequired !== undefined) out['evidenceRequired'] = s.evidenceRequired;
    if (s.criticality !== undefined) out['criticality'] = s.criticality;
    if (s.optional !== undefined) out['optional'] = s.optional;
    if (s.kind === 'measure') {
      out['quantity'] = s.quantity;
      out['unit'] = s.unit;
      if (s.min !== undefined) out['min'] = s.min;
      if (s.max !== undefined) out['max'] = s.max;
    }
    if (s.kind === 'auto') {
      if (s.test !== undefined) out['test'] = s.test;
      if (s.select !== undefined) out['select'] = s.select;
    }
    if (s.kind === 'gate') out['rule'] = s.rule;
    if (s.kind === 'loop') out['loop'] = s.loop;
    return out;
  };
  return stringifyYaml(
    {
      kind: proc.kind,
      id: proc.id,
      version: proc.version,
      title: proc.title,
      ...(proc.references !== undefined ? { references: proc.references } : {}),
      sections: proc.sections.map((sec) => ({
        id: sec.id,
        title: sec.title,
        steps: sec.steps.map(step),
      })),
    },
    { lineWidth: 0 },
  );
}

export function procedureHash(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** Index ngữ cảnh biên cấp: test id, set id→test ids, requirement ids. */
export interface FatContextIndex {
  testIds: ReadonlySet<string>;
  /** set id → test ids chọn được (đã resolve truy vấn ở biên). */
  sets: ReadonlyMap<string, readonly string[]>;
  /** test id → tags (cho select.tags). */
  testTags: ReadonlyMap<string, readonly string[]>;
  requirementIds: ReadonlySet<string>;
}

export const EMPTY_FAT_INDEX: FatContextIndex = {
  testIds: new Set(),
  sets: new Map(),
  testTags: new Map(),
  requirementIds: new Set(),
};

/** Test ids một bước auto chọn (test đơn / set / tags giao nhau). */
export function selectAutoTests(
  step: Extract<FatStep, { kind: 'auto' }>,
  index: FatContextIndex,
): string[] {
  if (step.test !== undefined) return [step.test];
  const select = step.select;
  if (select === undefined) return [];
  let ids: string[] | undefined;
  if (select.set !== undefined) ids = [...(index.sets.get(select.set) ?? [])];
  if (select.tags !== undefined && select.tags.length > 0) {
    const tagged = [...index.testIds].filter((id) => {
      const tags = index.testTags.get(id) ?? [];
      return select.tags?.every((t) => tags.includes(t)) ?? false;
    });
    ids = ids === undefined ? tagged : ids.filter((id) => tagged.includes(id));
  }
  return [...new Set(ids ?? [])].sort();
}

function requirementMatches(pattern: string, index: FatContextIndex): boolean {
  if (!pattern.includes('*')) return index.requirementIds.has(pattern);
  const re = new RegExp(
    `^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`,
  );
  return [...index.requirementIds].some((id) => re.test(id));
}

/**
 * Validate cấu trúc + ngữ cảnh. Mọi lỗi đều chặn lưu (Q1=A):
 * trùng id section/bước FAT-E001, test treo FAT-E002, set treo/rỗng
 * FAT-E003, requirement treo FAT-E004, gate rule FAT-E005 (kiểm ở
 * core.ts qua parseGateRule — import vòng tránh bằng callback),
 * measure FAT-E008, auto thiếu/thừa nguồn FAT-E001.
 */
export function validateProcedure(
  proc: FatProcedure,
  index: FatContextIndex,
  opts?: { file?: string; gateRuleOk?: (rule: string) => boolean },
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const file = opts?.file;
  const sectionIds = new Set<string>();
  const stepIds = new Set<string>();
  const loopTags = new Map<string, string>();
  const loopAddresses = new Map<string, string>();
  let loopStepCount = 0;
  for (const section of proc.sections) {
    if (sectionIds.has(section.id)) {
      diagnostics.push(fatDiag('FAT-E001', `trùng id section '${section.id}'`, file));
    }
    sectionIds.add(section.id);
    for (const step of section.steps) {
      if (stepIds.has(step.id)) {
        diagnostics.push(
          fatDiag('FAT-E001', `trùng id bước '${step.id}' (section ${section.id})`, file),
        );
      }
      stepIds.add(step.id);
      for (const req of step.requirement ?? []) {
        if (!requirementMatches(req, index)) {
          diagnostics.push(
            fatDiag(
              'FAT-E004',
              `bước ${step.id}: requirement '${req}' không khớp requirement nào trong tests/requirements.yaml`,
              file,
            ),
          );
        }
      }
      if (step.kind === 'measure') {
        if (step.min === undefined && step.max === undefined) {
          diagnostics.push(
            fatDiag('FAT-E008', `bước ${step.id}: measure cần ít nhất một biên min/max`, file),
          );
        } else if (step.min !== undefined && step.max !== undefined && step.min > step.max) {
          diagnostics.push(
            fatDiag(
              'FAT-E008',
              `bước ${step.id}: measure min ${String(step.min)} > max ${String(step.max)}`,
              file,
            ),
          );
        }
      }
      if (step.kind === 'auto') {
        const hasTest = step.test !== undefined;
        const hasSelect =
          step.select !== undefined &&
          (step.select.set !== undefined ||
            (step.select.tags !== undefined && step.select.tags.length > 0));
        if (hasTest === hasSelect) {
          diagnostics.push(
            fatDiag(
              'FAT-E001',
              `bước ${step.id}: auto cần đúng một trong test hoặc select{set|tags}`,
              file,
            ),
          );
        } else if (hasTest && !index.testIds.has(step.test as string)) {
          diagnostics.push(
            fatDiag('FAT-E002', `bước ${step.id}: test '${step.test as string}' không tồn tại`, file),
          );
        } else if (hasSelect) {
          if (step.select?.set !== undefined && !index.sets.has(step.select.set)) {
            diagnostics.push(
              fatDiag(
                'FAT-E003',
                `bước ${step.id}: set '${step.select.set}' không tồn tại trong verify/sets.yaml`,
                file,
              ),
            );
          } else if (selectAutoTests(step, index).length === 0) {
            diagnostics.push(
              fatDiag('FAT-E003', `bước ${step.id}: select không chọn được test nào`, file),
            );
          }
        }
      }
      if (step.kind === 'gate' && opts?.gateRuleOk !== undefined && !opts.gateRuleOk(step.rule)) {
        diagnostics.push(
          fatDiag('FAT-E005', `bước ${step.id}: gate rule '${step.rule}' ngoài tập luật đóng`, file),
        );
      }
      if (step.kind === 'loop') {
        loopStepCount += 1;
        const tagKey = step.loop.tag.toLowerCase();
        const dupTagStep = loopTags.get(tagKey);
        if (dupTagStep !== undefined) {
          diagnostics.push(
            fatDiag('LOOP-E001', `tag loop '${step.loop.tag}' trùng ở bước ${dupTagStep} và ${step.id} — một tag một dòng loop, import/kết quả nhập nhằng`, file),
          );
        } else {
          loopTags.set(tagKey, step.id);
        }
        const addrKey = `${step.loop.controller}\0${step.loop.address.trim().toUpperCase()}`;
        const dupAddrStep = loopAddresses.get(addrKey);
        if (dupAddrStep !== undefined) {
          diagnostics.push(
            fatDiag('LOOP-W004', `bước ${step.id} (${step.loop.tag}): địa chỉ ${step.loop.address} (${step.loop.controller}) trùng bước ${dupAddrStep} — dòng loop không chắc`, file),
          );
        } else {
          loopAddresses.set(addrKey, step.id);
        }
        if (proc.kind === 'fat') {
          diagnostics.push(
            fatDiag('LOOP-E001', `bước ${step.id}: bước loop chỉ thuộc procedure loopcheck|sat, không thuộc fat`, file),
          );
        }
        diagnostics.push(...validateLoopData(step.loop, step.id, file));
      }
      if (proc.kind === 'loopcheck' && step.kind !== 'loop' && step.kind !== 'note') {
        diagnostics.push(
          fatDiag('LOOP-E001', `bước ${step.id}: procedure loopcheck chỉ gồm bước loop/note, đang là ${step.kind}`, file),
        );
      }
    }
  }
  if (proc.kind === 'loopcheck' && loopStepCount === 0) {
    diagnostics.push(
      fatDiag('LOOP-E001', `procedure loopcheck ${proc.id} không có bước loop nào — không nghiệm thu rỗng`, file),
    );
  }
  // Id sau expand phải duy nhất: bước con auto `<stepId>/<testId>` có
  // thể trùng bước khác/test id chứa '/' — snapshot trùng id làm kết
  // quả/gate nhập nhằng (gate P6.3.7).
  const expandedIds = new Set<string>();
  for (const step of expandProcedure(proc, index).steps) {
    // Trùng id gốc đã báo ở trên, không báo lại dạng expanded.
    const originalCount = proc.sections.reduce(
      (n, sec) => n + sec.steps.filter((st) => st.id === step.id).length, 0);
    if (expandedIds.has(step.id) && originalCount <= 1) {
      diagnostics.push(
        fatDiag('FAT-E001', `trùng id bước sau mở rộng auto '${step.id}' trong snapshot`, file),
      );
    }
    expandedIds.add(step.id);
  }
  return diagnostics;
}

/** Bước đã mở rộng cho snapshot phiên (auto select → bước con/test). */
export interface ExpandedStep {
  /** Id trong snapshot: bước gốc hoặc `<stepId>/<testId>`. */
  id: string;
  sectionId: string;
  sectionTitle: string;
  kind: StepKind;
  title: string;
  instruction?: string;
  acceptance?: string;
  requirement: string[];
  witnessRequired: boolean;
  evidenceRequired: boolean;
  criticality: 'major' | 'minor';
  optional: boolean;
  /** Bước auto con: test id + bước cha. */
  testId?: string;
  parentStepId?: string;
  quantity?: string;
  unit?: string;
  min?: number;
  max?: number;
  rule?: string;
  /** Bước loop: dữ liệu điểm kiểm snapshot (P6.3.10). */
  loop?: LoopData;
}

export interface ExpandedProcedure {
  kind: FatKind;
  id: string;
  version: number;
  title: string;
  references?: { project?: string | undefined; contract?: string | undefined };
  steps: ExpandedStep[];
}

/**
 * Mở rộng procedure thành snapshot phẳng tất định. Auto select mở
 * thành bước con sắp xếp theo test id; auto test đơn giữ id gốc.
 * Select rỗng vẫn giữ một bước auto (validate đã chặn trước; expand
 * không tự bỏ bước im lặng).
 */
export function expandProcedure(proc: FatProcedure, index: FatContextIndex): ExpandedProcedure {
  const steps: ExpandedStep[] = [];
  for (const section of proc.sections) {
    for (const step of section.steps) {
      const base: ExpandedStep = {
        id: step.id,
        sectionId: section.id,
        sectionTitle: section.title,
        kind: step.kind,
        title: step.title,
        ...(step.instruction !== undefined ? { instruction: step.instruction } : {}),
        ...(step.acceptance !== undefined ? { acceptance: step.acceptance } : {}),
        requirement: [...(step.requirement ?? [])],
        witnessRequired: step.witnessRequired ?? false,
        evidenceRequired: step.evidenceRequired ?? false,
        criticality: step.criticality ?? 'major',
        optional: step.optional ?? false,
      };
      if (step.kind === 'measure') {
        steps.push({
          ...base,
          quantity: step.quantity,
          unit: step.unit,
          ...(step.min !== undefined ? { min: step.min } : {}),
          ...(step.max !== undefined ? { max: step.max } : {}),
        });
      } else if (step.kind === 'gate') {
        steps.push({ ...base, rule: step.rule });
      } else if (step.kind === 'loop') {
        steps.push({ ...base, loop: step.loop });
      } else if (step.kind === 'auto') {
        const tests = selectAutoTests(step, index);
        if (step.test !== undefined || tests.length <= 1) {
          steps.push({
            ...base,
            ...(tests[0] !== undefined ? { testId: tests[0] } : {}),
          });
        } else {
          for (const testId of tests) {
            steps.push({
              ...base,
              id: `${step.id}/${testId}`,
              title: `${step.title} — ${testId}`,
              testId,
              parentStepId: step.id,
            });
          }
        }
      } else {
        steps.push(base);
      }
    }
  }
  return {
    kind: proc.kind,
    id: proc.id,
    version: proc.version,
    title: proc.title,
    ...(proc.references !== undefined ? { references: proc.references } : {}),
    steps,
  };
}
