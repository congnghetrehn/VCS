// Schema training — @vcs/schemas (M6 §10.5, P6.4.6 Q1–Q3=A,
// docs/plans/P6.4.6.md). Định nghĩa nằm ở file YAML/git:
// training/scenarios/*.yaml + training/actions.yaml +
// training/model.yaml (modelApproved). Strict: khóa lạ là lỗi
// TRN-E001 (sai chính tả trường scoring mà bị bỏ qua sẽ chấm sai im
// lặng — nguy hiểm hơn lỗi ồn ào). Thời lượng nhận chuỗi `30s`/`2m`
// hoặc số ms, chuẩn hóa về ms nguyên; scoring chỉ dùng sim time.

import { z } from 'zod';
import { durationSchema } from './duration.js';
import { parseYamlWithSchema } from './yaml.js';
import { TRN_CATALOG } from './diagnostics-catalog.js';
import { diag, type Diagnostic } from './common.js';

export const TRAINING_ID_RE = /^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/;
/** Tên action `verb(arg)` hoặc `verb(arg,value)` — độc lập tên tag. */
export const TRAINING_ACTION_RE =
  /^[A-Za-z][A-Za-z0-9_]*\([A-Za-z0-9_.-]+(?:,[^(),\s][^(),]*)?\)$/;

const localized = z.strictObject({
  vi: z.string().min(1).max(500),
  en: z.string().min(1).max(500),
});
export type TrainingLocalizedText = z.output<typeof localized>;

const nonNegDuration = durationSchema.refine((v) => v >= 0, {
  message: 'thời lượng không được âm',
});
const posDuration = durationSchema.refine((v) => v > 0, {
  message: 'thời lượng phải dương',
});

const triggerSchema = z
  .strictObject({
    alarm: z.string().regex(TRAINING_ID_RE, 'id alarm không hợp lệ').optional(),
    action: z.string().regex(TRAINING_ACTION_RE, 'tên action phải dạng verb(arg)').optional(),
    at: nonNegDuration.optional(),
  })
  .superRefine((t, ctx) => {
    const n = [t.alarm, t.action, t.at].filter((v) => v !== undefined).length;
    if (n !== 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'trigger phải khai đúng một trong alarm/action/at',
      });
    }
  });
export type TrainingTrigger = z.output<typeof triggerSchema>;

const forbidSchema = z
  .strictObject({
    alarm: z.string().regex(TRAINING_ID_RE, 'id alarm không hợp lệ').optional(),
    action: z.string().regex(TRAINING_ACTION_RE, 'tên action phải dạng verb(arg)').optional(),
  })
  .superRefine((t, ctx) => {
    const n = [t.alarm, t.action].filter((v) => v !== undefined).length;
    if (n !== 1) {
      ctx.addIssue({ code: 'custom', message: 'forbid phải khai đúng một trong alarm/action' });
    }
  });

export const trainingRuleSchema = z
  .strictObject({
    id: z.string().regex(TRAINING_ID_RE, 'id rule không hợp lệ'),
    title: localized,
    weight: z.number().positive().max(1000),
    kind: z.enum(['response', 'sequence', 'avoid']),
    critical: z.boolean().default(false),
    trigger: triggerSchema.optional(),
    /** response: một action; sequence: danh sách action đúng thứ tự. */
    expect: z
      .union([
        z.string().regex(TRAINING_ACTION_RE, 'tên action phải dạng verb(arg)'),
        z
          .array(z.string().regex(TRAINING_ACTION_RE, 'tên action phải dạng verb(arg)'))
          .min(1)
          .max(50),
      ])
      .optional(),
    within: posDuration.optional(),
    forbid: forbidSchema.optional(),
    /** avoid: chỉ kết tội khi tag đang bằng giá trị này (giá trị gần nhất). */
    whileTag: z
      .strictObject({
        tag: z.string().min(1).max(256),
        equals: z.union([z.boolean(), z.number(), z.string().max(256)]),
      })
      .optional(),
  })
  .superRefine((r, ctx) => {
    const issue = (path: string, message: string): void => {
      ctx.addIssue({ code: 'custom', path: [path], message });
    };
    if (r.kind === 'response') {
      if (typeof r.expect !== 'string') issue('expect', 'rule response bắt buộc expect là một action');
      if (r.trigger === undefined) issue('trigger', 'rule response bắt buộc trigger');
      if (r.within === undefined) issue('within', 'rule response bắt buộc within (hạn phản ứng sim time)');
      if (r.forbid !== undefined) issue('forbid', 'rule response không dùng forbid');
      if (r.whileTag !== undefined) issue('whileTag', 'rule response không dùng whileTag');
    } else if (r.kind === 'sequence') {
      if (!Array.isArray(r.expect) || r.expect.length < 2) {
        issue('expect', 'rule sequence bắt buộc expect là danh sách ≥2 action đúng thứ tự');
      } else if (new Set(r.expect).size !== r.expect.length) {
        issue('expect', 'rule sequence không được lặp cùng một action (thứ tự sẽ mơ hồ)');
      }
      if (r.forbid !== undefined) issue('forbid', 'rule sequence không dùng forbid');
      if (r.whileTag !== undefined) issue('whileTag', 'rule sequence không dùng whileTag');
    } else {
      if (r.forbid === undefined) issue('forbid', 'rule avoid bắt buộc forbid');
      if (r.expect !== undefined) issue('expect', 'rule avoid không dùng expect');
      if (r.within !== undefined) issue('within', 'rule avoid áp dụng cả phiên, không dùng within');
      if (r.trigger !== undefined) issue('trigger', 'rule avoid áp dụng cả phiên, không dùng trigger');
      if (r.whileTag !== undefined && r.forbid?.action === undefined) {
        issue('whileTag', 'whileTag chỉ đi với forbid.action');
      }
    }
  });
export type TrainingRule = z.output<typeof trainingRuleSchema>;

export const trainingTimelineItemSchema = z
  .strictObject({
    at: nonNegDuration.optional(),
    when: z
      .strictObject({
        alarm: z.string().regex(TRAINING_ID_RE).optional(),
        action: z.string().regex(TRAINING_ACTION_RE).optional(),
      })
      .superRefine((w, ctx) => {
        const n = [w.alarm, w.action].filter((v) => v !== undefined).length;
        if (n !== 1) ctx.addIssue({ code: 'custom', message: 'when phải khai đúng một trong alarm/action' });
      })
      .optional(),
    after: nonNegDuration.default(0),
    inject: z
      .strictObject({
        equipment: z.string().min(1).max(128),
        fault: z.string().min(1).max(128),
      })
      .optional(),
    source: z
      .strictObject({
        tag: z.string().min(1).max(256),
        value: z.union([z.boolean(), z.number(), z.string().max(256)]),
      })
      .optional(),
    message: localized.optional(),
    end: z.boolean().default(false),
    instructorNote: z.string().max(1000).optional(),
  })
  .superRefine((t, ctx) => {
    if ((t.at === undefined) === (t.when === undefined)) {
      ctx.addIssue({ code: 'custom', message: 'timeline item phải khai đúng một trong at/when' });
    }
    if (t.at !== undefined && t.after !== 0) {
      ctx.addIssue({ code: 'custom', path: ['after'], message: 'after chỉ đi với when' });
    }
    if (t.inject === undefined && t.source === undefined && t.message === undefined && !t.end) {
      ctx.addIssue({
        code: 'custom',
        message: 'timeline item phải có ít nhất một trong inject/source/message/end',
      });
    }
  });
export type TrainingTimelineItem = z.output<typeof trainingTimelineItemSchema>;

export const trainingScenarioSchema = z
  .strictObject({
    id: z.string().regex(TRAINING_ID_RE, 'id kịch bản không hợp lệ'),
    title: localized,
    level: z.enum(['basic', 'intermediate', 'advanced']).default('basic'),
    /** % tối thiểu để pass khi không vi phạm critical. */
    passScore: z.number().min(0).max(100).default(70),
    start: z
      .strictObject({
        snapshot: z.string().min(1).max(128).optional(),
        procedure: z.string().min(1).max(128).optional(),
      })
      .superRefine((s, ctx) => {
        const n = [s.snapshot, s.procedure].filter((v) => v !== undefined).length;
        if (n > 1) ctx.addIssue({ code: 'custom', message: 'start chỉ khai snapshot hoặc procedure' });
      })
      .optional(),
    timeline: z.array(trainingTimelineItemSchema).max(500).default([]),
    objectives: z.array(localized).max(50).default([]),
    scoring: z.array(trainingRuleSchema).min(1).max(200),
  })
  .superRefine((s, ctx) => {
    const seen = new Map<string, number>();
    s.scoring.forEach((r, i) => {
      const prev = seen.get(r.id.toLowerCase());
      if (prev !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['scoring', i, 'id'],
          message: `trùng id rule '${r.id}' (đã khai ở scoring[${String(prev)}])`,
          params: { diagnosticCode: 'TRN-E002' },
        });
      } else {
        seen.set(r.id.toLowerCase(), i);
      }
    });
  });
export type TrainingScenario = z.output<typeof trainingScenarioSchema>;

const actionMatchSchema = z
  .strictObject({
    tag: z.string().min(1).max(256).optional(),
    equals: z.union([z.boolean(), z.number(), z.string().max(256)]).optional(),
    ackAlarm: z.string().regex(TRAINING_ID_RE).optional(),
    faceplate: z
      .strictObject({
        equipment: z.string().min(1).max(128),
        command: z.string().min(1).max(64),
      })
      .optional(),
  })
  .superRefine((m, ctx) => {
    const kinds = [
      m.tag !== undefined,
      m.ackAlarm !== undefined,
      m.faceplate !== undefined,
    ].filter(Boolean).length;
    if (kinds !== 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'match phải khai đúng một trong tag+equals/ackAlarm/faceplate',
      });
    }
    if (m.tag !== undefined && m.equals === undefined) {
      ctx.addIssue({ code: 'custom', path: ['equals'], message: 'match.tag bắt buộc equals' });
    }
    if (m.tag === undefined && m.equals !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['equals'], message: 'equals chỉ đi với match.tag' });
    }
  });

export const trainingActionDefSchema = z.strictObject({
  name: z.string().regex(TRAINING_ACTION_RE, 'tên action phải dạng verb(arg)'),
  match: actionMatchSchema,
});
export type TrainingActionDef = z.output<typeof trainingActionDefSchema>;

export const trainingActionsFileSchema = z
  .strictObject({
    actions: z.array(trainingActionDefSchema).max(2000).default([]),
  })
  .superRefine((f, ctx) => {
    const seen = new Map<string, number>();
    const seenMatch = new Map<string, number>();
    f.actions.forEach((a, i) => {
      const prev = seen.get(a.name);
      if (prev !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['actions', i, 'name'],
          message: `trùng tên action '${a.name}' (đã khai ở actions[${String(prev)}])`,
          params: { diagnosticCode: 'TRN-E002' },
        });
      } else {
        seen.set(a.name, i);
      }
      // Hai tên khác nhau cùng một match: resolve sẽ lặng chọn tên đầu
      // tiên — mơ hồ bằng chứng, chặn ngay khi khai.
      const matchKey = JSON.stringify(a.match);
      const prevMatch = seenMatch.get(matchKey);
      if (prevMatch !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['actions', i, 'match'],
          message: `match của '${a.name}' trùng match của '${f.actions[prevMatch]?.name ?? ''}' (actions[${String(prevMatch)}]) — một đầu vào thô chỉ được ánh xạ tới một action`,
          params: { diagnosticCode: 'TRN-E002' },
        });
      } else {
        seenMatch.set(matchKey, i);
      }
    });
  });
export type TrainingActionsFile = z.output<typeof trainingActionsFileSchema>;
export const EMPTY_TRAINING_ACTIONS: TrainingActionsFile = { actions: [] };

/** training/model.yaml — cổng phê duyệt mô hình (TR-04, Q3=A). */
export const trainingModelFileSchema = z
  .strictObject({
    modelApproved: z.boolean(),
    approvedBy: z.string().trim().min(1).max(200).optional(),
    approvedAt: z
      .string()
      .trim()
      .max(64)
      .refine(
        (v) => {
          const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(v);
          if (m === null) return false;
          const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
          return (
            d.getUTCFullYear() === Number(m[1]) &&
            d.getUTCMonth() === Number(m[2]) - 1 &&
            d.getUTCDate() === Number(m[3]) &&
            !Number.isNaN(Date.parse(v.replace(' ', 'T')))
          );
        },
        { message: 'approvedAt phải là ngày ISO hợp lệ (YYYY-MM-DD hoặc datetime ISO)' },
      )
      .optional(),
    note: z.string().max(1000).optional(),
  })
  .superRefine((m, ctx) => {
    if (m.modelApproved && (m.approvedBy === undefined || m.approvedAt === undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'modelApproved: true bắt buộc approvedBy + approvedAt (ai duyệt, khi nào)',
        params: { diagnosticCode: 'TRN-E005' },
      });
    }
  });
export type TrainingModelFile = z.output<typeof trainingModelFileSchema>;
export const UNAPPROVED_TRAINING_MODEL: TrainingModelFile = { modelApproved: false };

/** Sự kiện chấm điểm đã chuẩn hóa (sim time; wall-clock không vào đây). */
export const trainingEventSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('action'),
    name: z.string().regex(TRAINING_ACTION_RE),
    simMs: z.number().int().min(0),
    eventId: z.string().min(1).max(200).optional(),
    actor: z.string().min(1).max(200).optional(),
  }),
  z.strictObject({
    kind: z.literal('alarm'),
    id: z.string().regex(TRAINING_ID_RE),
    state: z.enum(['active', 'cleared', 'ack']),
    simMs: z.number().int().min(0),
    eventId: z.string().min(1).max(200).optional(),
    actor: z.string().min(1).max(200).optional(),
  }),
  z.strictObject({
    kind: z.literal('tag'),
    tag: z.string().min(1).max(256),
    value: z.union([z.boolean(), z.number(), z.string().max(1000)]),
    simMs: z.number().int().min(0),
    eventId: z.string().min(1).max(200).optional(),
    actor: z.string().min(1).max(200).optional(),
  }),
]);
export type TrainingEvent = z.output<typeof trainingEventSchema>;

export interface ParseTrainingResult<T> {
  value?: T;
  diagnostics: Diagnostic[];
}

function remap<T>(r: { value?: T; diagnostics: Diagnostic[] }): ParseTrainingResult<T> {
  const diagnostics = r.diagnostics.map((d) => {
    const code = d.code === 'PRJ-E003' ? 'TRN-E001' : d.code;
    if (!code.startsWith('TRN-')) return d;
    const hint = TRN_CATALOG.get(code)?.hint;
    const out: Diagnostic = { ...d, code };
    if (hint !== undefined) out.hint = hint;
    else delete out.hint;
    return out;
  });
  const out: ParseTrainingResult<T> = { diagnostics };
  if (r.value !== undefined) out.value = r.value;
  return out;
}

export function parseTrainingScenarioYaml(
  text: string,
  file = 'training/scenarios/scenario.yaml',
): ParseTrainingResult<TrainingScenario> {
  return remap(parseYamlWithSchema(file, text, trainingScenarioSchema));
}

export function parseTrainingActionsYaml(
  text: string,
  file = 'training/actions.yaml',
): ParseTrainingResult<TrainingActionsFile> {
  return remap(parseYamlWithSchema(file, text, trainingActionsFileSchema));
}

export function parseTrainingModelYaml(
  text: string,
  file = 'training/model.yaml',
): ParseTrainingResult<TrainingModelFile> {
  return remap(parseYamlWithSchema(file, text, trainingModelFileSchema));
}

/**
 * Đối chiếu tham chiếu action của kịch bản với actions.yaml: action
 * chưa khai là TRN-E002 nêu tên — không chấm lặng theo tên tag.
 */
export function trainingReferenceDiagnostics(
  scenario: TrainingScenario,
  actions: TrainingActionsFile,
  file = `training/scenarios/${scenario.id}.yaml`,
): Diagnostic[] {
  const known = new Set(actions.actions.map((a) => a.name));
  const out: Diagnostic[] = [];
  const check = (name: string | undefined, where: string): void => {
    if (name !== undefined && !known.has(name)) {
      out.push(
        diag(
          'TRN-E002',
          'error',
          `${where} tham chiếu action '${name}' chưa khai trong training/actions.yaml`,
          { file },
          TRN_CATALOG.get('TRN-E002')?.hint,
        ),
      );
    }
  };
  for (const r of scenario.scoring) {
    check(r.trigger?.action, `rule ${r.id} trigger`);
    if (typeof r.expect === 'string') check(r.expect, `rule ${r.id} expect`);
    else r.expect?.forEach((a) => { check(a, `rule ${r.id} expect`); });
    check(r.forbid?.action, `rule ${r.id} forbid`);
  }
  scenario.timeline.forEach((t, i) => { check(t.when?.action, `timeline[${String(i)}] when`); });
  return out;
}
