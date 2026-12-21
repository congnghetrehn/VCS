// Schema thư viện kịch bản — @vcs/schemas (M6 §9.1, P6.3.1, VF-01).
// Template YAML (pack `core-scenarios` + `scenarios/*.yaml` của dự án):
// placeholder có kiểu `${...}` + action nguyên thủy đóng; engine ở
// @vcs/testing resolve bindings rồi expand thành test DSL M3 và kiểm bằng
// loader M3. Schema ở đây chỉ kiểm hình dạng (strictObject — khóa lạ là
// lỗi VF-E001, không nuốt im lặng); ngữ nghĩa placeholder/điều kiện do
// engine kiểm (VF-E003/VF-E007).
//
// Quy ước id: pack lõi `core.<category>.<name>`; template dự án KHÔNG được
// dùng tiền tố `core.` (cấm shadow — VF-E002), bản sao chép mang
// `derivedFrom {id, version, hash}` của template gốc.
// Set là truy vấn tag trong `verify/sets.yaml` (không phải danh sách test
// cứng): khớp theo tagsAny/tagsAll/severity/categories/templates.

import { z } from 'zod';

import type { Diagnostic } from './common.js';

/** Id template: các đoạn chữ thường/số/gạch dưới ngăn bằng dấu chấm. */
export const SCENARIO_TEMPLATE_ID_RE = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/;
/** Id lõi đúng dạng core.<category>.<name>. */
export const CORE_TEMPLATE_ID_RE = /^core\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;

export function isCoreTemplateId(id: string): boolean {
  return id.startsWith('core.');
}

const localizedTextSchema = z.strictObject({
  vi: z.string().min(1),
  en: z.string().min(1),
});
export type LocalizedText = z.infer<typeof localizedTextSchema>;

/** Kiểu tham số template (placeholder có kiểu — Q1=A P6.3.1). */
export const scenarioParamTypeSchema = z.enum([
  'duration',
  'number',
  'integer',
  'boolean',
  'string',
  'tag',
  'equipment',
]);
export type ScenarioParamType = z.infer<typeof scenarioParamTypeSchema>;

const paramValueSchema = z.union([z.boolean(), z.number(), z.string()]);

export const scenarioParameterSchema = z
  .strictObject({
    name: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'tên tham số chỉ gồm chữ/số/_'),
    type: scenarioParamTypeSchema,
    default: paramValueSchema.optional(),
    required: z.boolean().default(false),
    min: z.number().optional(),
    max: z.number().optional(),
    enum: z.array(paramValueSchema).min(1).optional(),
    description: localizedTextSchema.optional(),
  })
  .superRefine((p, ctx) => {
    if (p.required && p.default !== undefined) {
      ctx.addIssue({
        code: 'custom',
        message: `tham số '${p.name}' vừa required vừa có default — chọn một`,
        path: ['default'],
      });
    }
    if (p.min !== undefined && p.max !== undefined && p.min > p.max) {
      ctx.addIssue({ code: 'custom', message: `tham số '${p.name}': min > max`, path: ['min'] });
    }
  });
export type ScenarioParameter = z.infer<typeof scenarioParameterSchema>;

/** Điều kiện áp dụng: model + role/fault/preset bắt buộc + `where` đóng
 *  (ngữ pháp điều kiện của engine, vd `params.ratedCurrentA >= 0`). */
export const scenarioApplicabilitySchema = z.strictObject({
  models: z.array(z.string().min(1)).min(1),
  rolesRequired: z.array(z.string().min(1)).default([]),
  faultsRequired: z.array(z.string().min(1)).default([]),
  presetsRequired: z.array(z.string().min(1)).default([]),
  where: z.string().min(1).optional(),
});
export type ScenarioApplicability = z.infer<typeof scenarioApplicabilitySchema>;

/** Thời lượng trong template: số ms, chuỗi duration ('2s') hoặc placeholder. */
const durationLikeSchema = z.union([z.number(), z.string().min(1)]);
const scalarLikeSchema = z.union([z.boolean(), z.number(), z.string()]);

const expectCommon = {
  message: z.string().optional(),
  requirement: z.array(z.string()).optional(),
};

/** Kỳ vọng template — mirror DSL M3 §4, thời lượng nhận placeholder. */
export const scenarioExpectSchema = z.union([
  z.strictObject({
    ...expectCommon,
    within: durationLikeSchema,
    assert: z.string().min(1),
    notBefore: durationLikeSchema.optional(),
  }),
  z.strictObject({
    ...expectCommon,
    stableFor: z.strictObject({
      assert: z.string().min(1),
      duration: durationLikeSchema,
      within: durationLikeSchema.optional(),
    }),
  }),
  z.strictObject({
    ...expectCommon,
    never: z.string().min(1),
    for: durationLikeSchema.optional(),
    until: z.string().min(1).optional(),
  }),
  z.strictObject({
    ...expectCommon,
    ordered: z.strictObject({
      events: z.array(z.string().min(1)).min(1),
      within: durationLikeSchema,
      strict: z.boolean().optional(),
    }),
  }),
  z.strictObject({ ...expectCommon, assert: z.string().min(1) }),
]);
export type ScenarioExpect =
  | z.infer<typeof scenarioExpectSchema>
  | { if: string; expect: ScenarioExpect[] };

/** Kỳ vọng có điều kiện trong một bước expect (khối if lồng kỳ vọng). */
export const scenarioExpectItemSchema: z.ZodType<ScenarioExpect> = z.lazy(() =>
  z.union([
    scenarioExpectSchema,
    z.strictObject({ if: z.string().min(1), expect: z.array(scenarioExpectItemSchema) }),
  ]),
);

/** Action nguyên thủy đóng (engine resolve qua bindings — Q1=A). */
export const SCENARIO_ACTIONS = [
  'startEquipment',
  'pressStart',
  'pressStartOnly',
  'stopEquipment',
  'resetEquipment',
  'blockPermissive',
] as const;
export const scenarioActionSchema = z.enum(SCENARIO_ACTIONS);
export type ScenarioAction = z.infer<typeof scenarioActionSchema>;

/**
 * Một bước template — tập đóng: bước DSL M3 (set/pulse/inject/clearFault/
 * source/force/unforce/wait/expect/log) với placeholder, action nguyên
 * thủy, hoặc khối điều kiện `{if, steps}`. Không có bước tự do/script.
 */
export type ScenarioStep =
  | { set: Record<string, boolean | number | string> }
  | { pulse: { tag: string; ms: number | string; value?: boolean | undefined } }
  | {
      inject: {
        equipment: string;
        fault?: string | undefined;
        preset?: string | undefined;
        signal?: string | undefined;
        type?: string | undefined;
        params?: Record<string, unknown> | undefined;
        at?: number | string | undefined;
        duration?: number | string | undefined;
      };
    }
  | { clearFault: 'all' | { equipment?: string | undefined; id?: string | undefined } }
  | {
      source: {
        equipment: string;
        value?: unknown;
        spec?: Record<string, unknown> | undefined;
        name?: string | undefined;
      };
    }
  | { force: Record<string, boolean | number | string> }
  | { unforce: string[] }
  | {
      wait:
        | number
        | string
        | { until: string; timeout: number | string; onTimeout?: 'fail' | 'continue' | undefined };
    }
  | { expect: ScenarioExpect[] }
  | { log: string }
  | { action: ScenarioAction; equipment: string; permissive?: string | undefined }
  | { if: string; steps: ScenarioStep[] };

export const scenarioStepSchema: z.ZodType<ScenarioStep> = z.lazy(() =>
  z.union([
    z.strictObject({ set: z.record(z.string(), scalarLikeSchema) }),
    z.strictObject({
      pulse: z.strictObject({
        tag: z.string().min(1),
        ms: durationLikeSchema,
        value: z.boolean().optional(),
      }),
    }),
    z.strictObject({
      inject: z
        .strictObject({
          equipment: z.string().min(1),
          fault: z.string().optional(),
          preset: z.string().optional(),
          signal: z.string().optional(),
          type: z.string().optional(),
          params: z.record(z.string(), z.unknown()).optional(),
          at: durationLikeSchema.optional(),
          duration: durationLikeSchema.optional(),
        })
        .superRefine((v, ctx) => {
          const kinds = [
            v.fault !== undefined,
            v.preset !== undefined,
            v.signal !== undefined || v.type !== undefined,
          ].filter(Boolean).length;
          if (kinds !== 1) {
            ctx.addIssue({
              code: 'custom',
              message: 'inject cần đúng một trong: fault, preset, hoặc signal+type',
            });
          } else if (
            (v.signal !== undefined || v.type !== undefined) &&
            (v.signal === undefined || v.type === undefined)
          ) {
            ctx.addIssue({ code: 'custom', message: 'inject dạng signal cần cả signal và type' });
          }
        }),
    }),
    z.strictObject({
      clearFault: z.union([
        z.literal('all'),
        z.strictObject({ equipment: z.string().optional(), id: z.string().optional() }),
      ]),
    }),
    z.strictObject({
      source: z
        .strictObject({
          equipment: z.string().min(1),
          value: z.unknown().optional(),
          spec: z.record(z.string(), z.unknown()).optional(),
          name: z.string().min(1).optional(),
        })
        .superRefine((v, ctx) => {
          if ((v.value === undefined) === (v.spec === undefined)) {
            ctx.addIssue({ code: 'custom', message: 'source cần đúng một trong value/spec' });
          }
        }),
    }),
    z.strictObject({ force: z.record(z.string(), scalarLikeSchema) }),
    z.strictObject({ unforce: z.array(z.string().min(1)) }),
    z.strictObject({
      wait: z.union([
        durationLikeSchema,
        z.strictObject({
          until: z.string().min(1),
          timeout: durationLikeSchema,
          onTimeout: z.enum(['fail', 'continue']).optional(),
        }),
      ]),
    }),
    z.strictObject({ expect: z.array(scenarioExpectItemSchema) }),
    z.strictObject({ log: z.string() }),
    z.strictObject({
      action: scenarioActionSchema,
      equipment: z.string().min(1),
      permissive: z.string().min(1).optional(),
    }),
    z.strictObject({ if: z.string().min(1), steps: z.array(scenarioStepSchema) }),
  ]),
);

/** Một biến thể test của template (vd cặp test + đối chứng của
 *  start_inhibit). `suffix` nhận placeholder `${perm.tag}` khi
 *  generates=perPermissive. */
export const scenarioVariantSchema = z.strictObject({
  suffix: z.string().min(1),
  title: z.string().min(1).optional(),
  setup: z.array(scenarioStepSchema).optional(),
  steps: z.array(scenarioStepSchema).default([]),
  teardown: z.array(scenarioStepSchema).optional(),
});
export type ScenarioVariant = z.infer<typeof scenarioVariantSchema>;

export const scenarioDerivedFromSchema = z.strictObject({
  id: z.string().regex(SCENARIO_TEMPLATE_ID_RE),
  version: z.number().int().positive(),
  hash: z.string().regex(/^[0-9a-f]{64}$/, 'hash derivedFrom là sha256 hex'),
});
export type ScenarioDerivedFrom = z.infer<typeof scenarioDerivedFromSchema>;

/** Template chưa khả dụng (sequence/alarm/PID/comms — phase mở sau):
 *  hiện trong thư viện kèm phase, engine KHÔNG sinh test giả (VF-W001). */
export const scenarioUnavailableSchema = z.strictObject({
  phase: z.string().min(1),
  reason: localizedTextSchema,
});
export type ScenarioUnavailable = z.infer<typeof scenarioUnavailableSchema>;

export const scenarioTemplateSchema = z
  .strictObject({
    kind: z.literal('template'),
    id: z.string().regex(SCENARIO_TEMPLATE_ID_RE, 'id dạng <ns>.<category>.<name> chữ thường'),
    version: z.number().int().positive(),
    title: localizedTextSchema,
    description: localizedTextSchema.optional(),
    category: z.string().min(1),
    severity: z.enum(['major', 'minor']),
    tags: z.array(z.string().min(1)).default([]),
    requirement: z.array(z.string()).default([]),
    applicability: scenarioApplicabilitySchema,
    parameters: z.array(scenarioParameterSchema).default([]),
    generates: z.enum(['perEquipment', 'perPermissive', 'single', 'perSequence']).default('perEquipment'),
    derivedFrom: scenarioDerivedFromSchema.optional(),
    unavailable: scenarioUnavailableSchema.optional(),
    /** Tiêu đề test sinh (placeholder; mặc định title.vi + thiết bị). */
    testTitle: z.string().min(1).optional(),
    /** Hậu tố id test sinh (mặc định: đoạn cuối của id template). */
    testIdSuffix: z.string().min(1).optional(),
    setup: z.array(scenarioStepSchema).default([]),
    steps: z.array(scenarioStepSchema).default([]),
    expect: z.array(scenarioExpectItemSchema).default([]),
    teardown: z.array(scenarioStepSchema).default([]),
    variants: z.array(scenarioVariantSchema).optional(),
  })
  .superRefine((t, ctx) => {
    if (isCoreTemplateId(t.id) && !CORE_TEMPLATE_ID_RE.test(t.id)) {
      ctx.addIssue({
        code: 'custom',
        message: `id lõi '${t.id}' phải đúng dạng core.<category>.<name>`,
        path: ['id'],
      });
    }
    const seen = new Set<string>();
    for (const p of t.parameters) {
      if (seen.has(p.name)) {
        ctx.addIssue({
          code: 'custom',
          message: `trùng tên tham số '${p.name}'`,
          path: ['parameters'],
        });
      }
      seen.add(p.name);
    }
    if (
      t.unavailable === undefined &&
      t.variants === undefined &&
      t.steps.length === 0 &&
      t.generates !== 'perSequence'
    ) {
      ctx.addIssue({
        code: 'custom',
        message: `template '${t.id}' không có steps/variants và không khai unavailable — không sinh test rỗng`,
        path: ['steps'],
      });
    }
    if (t.unavailable !== undefined && (t.steps.length > 0 || t.variants !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: `template '${t.id}' khai unavailable thì không được có steps/variants (không sinh test giả)`,
        path: ['unavailable'],
      });
    }
    if (t.generates === 'perPermissive' && t.variants === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: `template '${t.id}' generates=perPermissive cần variants (mỗi permissive sinh các biến thể)`,
        path: ['generates'],
      });
    }
  });
export type ScenarioTemplate = z.infer<typeof scenarioTemplateSchema>;

/** Một set trong verify/sets.yaml — truy vấn tag, không liệt kê test cứng. */
export const scenarioSetSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9_-]*$/, 'id set chữ thường/số/-/_'),
  title: localizedTextSchema.optional(),
  tagsAny: z.array(z.string().min(1)).default([]),
  tagsAll: z.array(z.string().min(1)).default([]),
  severity: z.enum(['major', 'minor']).optional(),
  categories: z.array(z.string().min(1)).default([]),
  /** Id template tường minh cộng thêm vào kết quả truy vấn tag. */
  templates: z.array(z.string().min(1)).default([]),
});
export type ScenarioSet = z.infer<typeof scenarioSetSchema>;

export const scenarioSetsFileSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    sets: z.array(scenarioSetSchema).default([]),
  })
  .superRefine((f, ctx) => {
    const seen = new Set<string>();
    for (const s of f.sets) {
      if (seen.has(s.id)) {
        ctx.addIssue({ code: 'custom', message: `trùng id set '${s.id}'`, path: ['sets'] });
      }
      seen.add(s.id);
    }
  });
export type ScenarioSetsFile = z.infer<typeof scenarioSetsFileSchema>;

/** Set mặc định khi dự án chưa có verify/sets.yaml (smoke/regression/fat/sat). */
export const DEFAULT_SCENARIO_SETS: readonly ScenarioSet[] = [
  {
    id: 'smoke',
    title: { vi: 'Kiểm tra nhanh', en: 'Smoke' },
    tagsAny: ['smoke'],
    tagsAll: [],
    categories: [],
    templates: [],
  },
  {
    id: 'regression',
    title: { vi: 'Hồi quy', en: 'Regression' },
    tagsAny: ['regression'],
    tagsAll: [],
    categories: [],
    templates: [],
  },
  {
    id: 'fat',
    title: { vi: 'FAT', en: 'FAT' },
    tagsAny: ['fat'],
    tagsAll: [],
    categories: [],
    templates: [],
  },
  {
    id: 'sat',
    title: { vi: 'SAT', en: 'SAT' },
    tagsAny: ['sat'],
    tagsAll: [],
    categories: [],
    templates: [],
  },
];

// --- Kiểu API thư viện (server + web dùng chung; web chỉ import schemas) ---

export interface ScenarioTemplateSummary {
  id: string;
  version: number;
  /** sha256 của nội dung YAML chuẩn hóa (canonical JSON của template). */
  hash: string;
  title: LocalizedText;
  description?: LocalizedText;
  category: string;
  severity: 'major' | 'minor';
  tags: string[];
  requirement: string[];
  source: 'core' | 'project';
  /** Đường dẫn tương đối trong dự án (chỉ template dự án). */
  path?: string;
  derivedFrom?: ScenarioDerivedFrom;
  applicability: ScenarioApplicability;
  parameters: ScenarioParameter[];
  generates: ScenarioTemplate['generates'];
  unavailable?: ScenarioUnavailable;
  /** Thiết bị trong dự án áp dụng được (theo applicability + bindings). */
  applicableEquipment: string[];
}

export interface ScenarioSetSummary {
  id: string;
  title?: LocalizedText;
  tagsAny: string[];
  tagsAll: string[];
  severity?: 'major' | 'minor';
  categories: string[];
  templates: string[];
  /** Id template khớp truy vấn hiện tại. */
  matchedTemplateIds: string[];
}

export interface ScenarioLibraryResponse {
  templates: ScenarioTemplateSummary[];
  sets: ScenarioSetSummary[];
  /** true khi sets lấy từ verify/sets.yaml, false khi dùng mặc định. */
  setsFromFile: boolean;
  diagnostics: Diagnostic[];
}

export interface ScenarioPreviewTest {
  id: string;
  title: string;
  requirement: string[];
}

export interface ScenarioPreviewResponse {
  templateId: string;
  version: number;
  hash: string;
  equipmentId: string | null;
  tests: ScenarioPreviewTest[];
  /** YAML file test DSL M3 đã expand (rỗng khi unbound/unavailable). */
  yaml: string;
  unbound: { template: string; reason: string; code: string }[];
  diagnostics: Diagnostic[];
}

export const scenarioPreviewBodySchema = z.strictObject({
  templateId: z.string().min(1),
  equipmentId: z.string().min(1).optional(),
  /** Template generates=perSequence (GS): sequence cần preview (P6.3.2). */
  sequenceId: z.string().min(1).optional(),
  params: z.record(z.string(), paramValueSchema).optional(),
});
export type ScenarioPreviewBody = z.infer<typeof scenarioPreviewBodySchema>;

export const scenarioCopyBodySchema = z.strictObject({
  templateId: z.string().min(1),
  newId: z.string().regex(SCENARIO_TEMPLATE_ID_RE).optional(),
  /** etag file đích hiện tại khi ghi đè tường minh; vắng = không ghi đè. */
  etag: z.string().min(1).optional(),
});
export type ScenarioCopyBody = z.infer<typeof scenarioCopyBodySchema>;

export interface ScenarioCopyResponse {
  ok: true;
  id: string;
  path: string;
  etag: string;
  derivedFrom: ScenarioDerivedFrom;
}
