// Schema journal/record-replay — @vcs/schemas (M6 §8.3, P6.2.1 Q1–Q3).
// Recording là JSON-lines: dòng header (snapshot gốc + seed/stepMs/
// projectHash) → từng sự kiện đầu vào ngoài kèm bước hiệu lực → dòng
// footer (hash trace). Artifact lưu gzip ở ArtifactStore; schema ở đây
// là hợp đồng duy nhất giữa server/CLI/UI, validate strict ở biên đọc.

import { z } from 'zod';
import { tagValueSchema } from './common.js';
import { sourceSpecSchema } from './equipment.js';
import { faultRequestSchema, faultTimingSchema } from './fault.js';

/** Nguồn đầu vào ngoài (kiểm kê P6.2.1: hmi/watch/gateway/test/api/cli). */
export const journalSourceSchema = z.enum(['hmi', 'watch', 'gateway', 'test', 'api', 'cli']);
export type JournalSource = z.infer<typeof journalSourceSchema>;

/**
 * `applied`: 'step' = xếp hàng, hiệu lực trong drain đầu bước `offset`
 * (ghi tag khi đang chạy, test set); 'immediate' = áp ngay tại điểm
 * `offset` bước đã chạy (ghi khi tạm dừng, fault/source/force…).
 * Phân biệt này quyết định thứ tự flush khi replay → hash trùng (Q3).
 */
export const journalAppliedSchema = z.enum(['step', 'immediate']);
export type JournalApplied = z.infer<typeof journalAppliedSchema>;

const eventBase = {
  seq: z.number().int().min(0),
  /** stepCount tuyệt đối của orchestrator lúc áp dụng (reset đưa về 0). */
  step: z.number().int().min(0),
  /** Số bước đã chạy kể từ khi bắt đầu ghi — trục replay (không reset). */
  offset: z.number().int().min(0),
  simTimeMs: z.number().int().min(0),
  source: journalSourceSchema,
  applied: journalAppliedSchema,
};

export const journalEventSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...eventBase,
    kind: z.literal('tag.write'),
    name: z.string().min(1),
    value: tagValueSchema,
  }),
  z.strictObject({
    ...eventBase,
    kind: z.literal('plc.write'),
    ref: z.string().min(1),
    value: tagValueSchema,
  }),
  z.strictObject({
    ...eventBase,
    kind: z.literal('force'),
    ref: z.string().min(1),
    value: tagValueSchema,
  }),
  z.strictObject({ ...eventBase, kind: z.literal('unforce'), ref: z.string().min(1) }),
  z.strictObject({
    ...eventBase,
    kind: z.literal('fault.inject'),
    request: faultRequestSchema,
  }),
  z.strictObject({ ...eventBase, kind: z.literal('fault.clear'), id: z.string().min(1) }),
  z.strictObject({ ...eventBase, kind: z.literal('fault.clearAll') }),
  z.strictObject({
    ...eventBase,
    kind: z.literal('fault.preset'),
    equipment: z.string().min(1),
    preset: z.string().min(1),
    when: faultTimingSchema.optional(),
  }),
  z.strictObject({
    ...eventBase,
    kind: z.literal('source.set'),
    equipment: z.string().min(1),
    spec: sourceSpecSchema,
    name: z.string().min(1).optional(),
  }),
  z.strictObject({
    ...eventBase,
    kind: z.literal('manual.set'),
    equipment: z.string().min(1),
    value: z.union([z.number(), z.boolean()]),
    name: z.string().min(1).optional(),
  }),
  z.strictObject({
    ...eventBase,
    kind: z.literal('controller.runstop'),
    controller: z.string().min(1).optional(),
    action: z.enum(['run', 'stop', 'reset']),
  }),
  z.strictObject({
    ...eventBase,
    kind: z.literal('timeScale'),
    value: z.union([z.number().positive(), z.literal('max')]),
  }),
  z.strictObject({ ...eventBase, kind: z.literal('reset') }),
  z.strictObject({
    ...eventBase,
    kind: z.literal('alarm.ack'),
    alarmId: z.string().min(1),
    actor: z.string().min(1),
    role: z.enum(['engineer', 'witness', 'instructor', 'trainee']),
  }),
  z.strictObject({
    ...eventBase,
    kind: z.literal('alarm.shelve'),
    alarmId: z.string().min(1),
    actor: z.string().min(1),
    role: z.enum(['engineer', 'witness', 'instructor', 'trainee']),
    durationMs: z.number().int().positive(),
  }),
  z.strictObject({
    ...eventBase,
    kind: z.literal('alarm.unshelve'),
    alarmId: z.string().min(1),
    actor: z.string().min(1),
    role: z.enum(['engineer', 'witness', 'instructor', 'trainee']),
  }),
  z.strictObject({
    ...eventBase,
    kind: z.literal('snapshot.restore'),
    // SimSnapshot (kernel) — hình dạng kiểm ở orchestrator.restoreAll,
    // schema chỉ giữ JSON nguyên trạng để không nhân đôi hợp đồng.
    snapshot: z.unknown(),
  }),
]);
export type JournalEvent = z.infer<typeof journalEventSchema>;
export type JournalEventKind = JournalEvent['kind'];

/** Payload sự kiện chưa có seq/step/offset/simTimeMs (InputJournal gắn). */
export type JournalEventInput = JournalEvent extends infer E
  ? E extends JournalEvent
    ? Omit<E, 'seq' | 'step' | 'offset' | 'simTimeMs'>
    : never
  : never;

export const recordingControllerModeSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.enum(['builtin', 'external']),
  deterministic: z.boolean(),
});
export type RecordingControllerMode = z.infer<typeof recordingControllerModeSchema>;

export const recordingHeaderSchema = z.strictObject({
  schema: z.literal('vcs-recording'),
  version: z.literal(1),
  id: z.string().min(1),
  label: z.string().optional(),
  projectName: z.string(),
  projectHash: z.string().regex(/^[0-9a-f]{64}$/),
  seed: z.number().int(),
  stepMs: z.number().int().min(1),
  startStep: z.number().int().min(0),
  startSimTimeMs: z.number().int().min(0),
  /** Q3: SoftPlc/lockstep = true (hash trùng bắt buộc khi replay). */
  deterministic: z.boolean(),
  controllers: z.array(recordingControllerModeSchema),
  /** Snapshot gốc (SimSnapshot kernel) tại thời điểm bắt đầu ghi. */
  snapshot: z.unknown(),
  createdAt: z.string().optional(),
});
export type RecordingHeader = z.infer<typeof recordingHeaderSchema>;

export const recordingFooterSchema = z.strictObject({
  schema: z.literal('vcs-recording-footer'),
  version: z.literal(1),
  endStep: z.number().int().min(0),
  endSimTimeMs: z.number().int().min(0),
  /** Tổng số bước đã chạy trong lúc ghi (trục offset của sự kiện). */
  totalSteps: z.number().int().min(0),
  eventCount: z.number().int().min(0),
  traceHash: z.string().regex(/^[0-9a-f]{64}$/),
  warnings: z.array(z.string()),
});
export type RecordingFooter = z.infer<typeof recordingFooterSchema>;

export interface RecordingFile {
  header: RecordingHeader;
  events: JournalEvent[];
  footer: RecordingFooter;
}

/** Lỗi định dạng recording mang mã REC-E003 (biên đọc artifact/file). */
export class RecordingFormatError extends Error {
  readonly code = 'REC-E003';
  constructor(message: string) {
    super(`REC-E003: ${message}`);
    this.name = 'RecordingFormatError';
  }
}

export function serializeRecording(file: RecordingFile): string {
  const lines = [
    JSON.stringify({ type: 'header', header: file.header }),
    ...file.events.map((event) => JSON.stringify({ type: 'event', event })),
    JSON.stringify({ type: 'footer', footer: file.footer }),
  ];
  return `${lines.join('\n')}\n`;
}

function parseLine(text: string, lineNo: number): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new RecordingFormatError(`dòng ${String(lineNo)} không phải JSON hợp lệ`);
  }
}

/**
 * Parse + validate toàn bộ recording JSON-lines. Sai bất kỳ đâu →
 * RecordingFormatError nêu dòng/đối tượng/hướng sửa, không trả một phần.
 */
export function parseRecording(text: string): RecordingFile {
  const lines = text.split('\n').filter((l) => l.trim() !== '');
  if (lines.length < 2) {
    throw new RecordingFormatError(
      'recording phải có ít nhất dòng header và footer (file rỗng hoặc bị cắt)',
    );
  }
  const first = parseLine(lines[0] as string, 1) as { type?: unknown; header?: unknown };
  if (first.type !== 'header') {
    throw new RecordingFormatError('dòng 1 phải là header của recording');
  }
  const header = recordingHeaderSchema.safeParse(first.header);
  if (!header.success) {
    throw new RecordingFormatError(
      `header recording sai schema: ${header.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  }
  const last = parseLine(lines[lines.length - 1] as string, lines.length) as {
    type?: unknown;
    footer?: unknown;
  };
  if (last.type !== 'footer') {
    throw new RecordingFormatError(
      `dòng cuối (${String(lines.length)}) phải là footer — recording chưa dừng đúng cách hoặc bị cắt`,
    );
  }
  const footer = recordingFooterSchema.safeParse(last.footer);
  if (!footer.success) {
    throw new RecordingFormatError(
      `footer recording sai schema: ${footer.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  }
  const events: JournalEvent[] = [];
  for (let i = 1; i < lines.length - 1; i++) {
    const row = parseLine(lines[i] as string, i + 1) as { type?: unknown; event?: unknown };
    if (row.type !== 'event') {
      throw new RecordingFormatError(`dòng ${String(i + 1)} phải là sự kiện journal`);
    }
    const event = journalEventSchema.safeParse(row.event);
    if (!event.success) {
      throw new RecordingFormatError(
        `sự kiện dòng ${String(i + 1)} sai schema: ${event.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`,
      );
    }
    const prev = events[events.length - 1];
    if (event.data.seq !== events.length) {
      throw new RecordingFormatError(
        `sự kiện dòng ${String(i + 1)} có seq ${String(event.data.seq)}, kỳ vọng ${String(events.length)} — journal thiếu/thừa sự kiện`,
      );
    }
    if (prev !== undefined && event.data.offset < prev.offset) {
      throw new RecordingFormatError(
        `sự kiện seq ${String(event.data.seq)} có offset lùi (${String(event.data.offset)} < ${String(prev.offset)})`,
      );
    }
    if (event.data.offset > footer.data.totalSteps) {
      throw new RecordingFormatError(
        `sự kiện seq ${String(event.data.seq)} có offset ${String(event.data.offset)} vượt totalSteps ${String(footer.data.totalSteps)} của footer`,
      );
    }
    events.push(event.data);
  }
  if (footer.data.eventCount !== events.length) {
    throw new RecordingFormatError(
      `footer khai eventCount ${String(footer.data.eventCount)} nhưng file có ${String(events.length)} sự kiện`,
    );
  }
  return { header: header.data, events, footer: footer.data };
}

// --- API bodies / summaries ------------------------------------------------------

export const recordingStartBodySchema = z.strictObject({
  label: z.string().min(1).max(200).optional(),
});
export type RecordingStartBody = z.infer<typeof recordingStartBodySchema>;

export const recordingSummarySchema = z.strictObject({
  id: z.string(),
  runId: z.string().optional(),
  label: z.string().optional(),
  artifactId: z.string().optional(),
  projectHash: z.string(),
  seed: z.number().int(),
  stepMs: z.number().int(),
  startStep: z.number().int(),
  endStep: z.number().int().optional(),
  totalSteps: z.number().int().optional(),
  eventCount: z.number().int(),
  traceHash: z.string().optional(),
  deterministic: z.boolean(),
  created: z.string(),
  ended: z.string().optional(),
  warnings: z.array(z.string()),
});
export type RecordingSummary = z.infer<typeof recordingSummarySchema>;

export const replayResultSchema = z.strictObject({
  recordingId: z.string(),
  runId: z.string().optional(),
  /** Q3: 'matched' chỉ khi hash trùng thật; best-effort không ✔ giả. */
  status: z.enum(['matched', 'mismatch', 'best-effort']),
  deterministic: z.boolean(),
  expectedHash: z.string(),
  actualHash: z.string(),
  eventCount: z.number().int(),
  totalSteps: z.number().int(),
  warnings: z.array(z.string()),
});
export type ReplayResult = z.infer<typeof replayResultSchema>;

export const historyQuerySchema = z.strictObject({
  tag: z.string().min(1),
  from: z.coerce.number().int().min(0).optional(),
  to: z.coerce.number().int().min(0).optional(),
  maxPoints: z.coerce.number().int().min(2).max(10_000).default(500),
  method: z.enum(['lttb', 'minmax']).default('lttb'),
});
export type HistoryQuery = z.infer<typeof historyQuerySchema>;

// --- P6.2.5 scrub / derive / seek / export / to-test -----------------------------
// Hợp đồng API dùng chung server/web/CLI. Vai trò ép ở server:
// witness xem/xuất (viewData), engineer/instructor scrub/derive/seek/
// preview (controlSim), chỉ engineer lưu test (editDefinitions),
// trainee 403 mọi đường (không viewData).

export const recordingEventsQuerySchema = z.strictObject({
  kind: z.string().min(1).optional(),
  source: journalSourceSchema.optional(),
  offsetFrom: z.coerce.number().int().min(0).optional(),
  offsetTo: z.coerce.number().int().min(0).optional(),
  search: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(200),
  pageOffset: z.coerce.number().int().min(0).default(0),
});
export type RecordingEventsQuery = z.infer<typeof recordingEventsQuerySchema>;

const tagsCsv = z
  .string()
  .max(4000)
  .transform((s) => s.split(',').map((t) => t.trim()).filter((t) => t !== ''))
  .refine((tags) => tags.length <= 16, 'tối đa 16 tín hiệu mỗi lần truy vấn trace/state');

export const recordingTraceQuerySchema = z.strictObject({
  tags: tagsCsv.optional(),
  maxPoints: z.coerce.number().int().min(2).max(10000).default(2000),
});
export type RecordingTraceQuery = z.infer<typeof recordingTraceQuerySchema>;

export const recordingStateQuerySchema = z.strictObject({
  offset: z.coerce.number().int().min(0),
  tags: tagsCsv.optional(),
});
export type RecordingStateQuery = z.infer<typeof recordingStateQuerySchema>;

export const recordingDeriveBodySchema = z.strictObject({
  /** Controller ngoài: derive/seek đụng sim sống phải confirm tường minh. */
  confirmExternal: z.boolean().default(false),
});
export type RecordingDeriveBody = z.infer<typeof recordingDeriveBodySchema>;

export const recordingSeekBodySchema = z.strictObject({
  offset: z.number().int().min(0),
  /** Seek đưa sim sống về mốc recording — bắt buộc confirm riêng (Q2). */
  confirm: z.literal(true),
  confirmExternal: z.boolean().default(false),
});
export type RecordingSeekBody = z.infer<typeof recordingSeekBodySchema>;

export const recordingExportQuerySchema = z.strictObject({
  format: z.enum(['csv', 'recording', 'yaml']).default('csv'),
  tags: tagsCsv.optional(),
});
export type RecordingExportQuery = z.infer<typeof recordingExportQuerySchema>;

/** Expectation người dùng đã tick/sửa trong wizard (không tự khẳng định). */
export const approvedExpectationSchema = z.strictObject({
  id: z.string().min(1).max(200).optional(),
  kind: z.enum(['within', 'never', 'assert']),
  expr: z.string().min(1).max(500),
  withinMs: z.number().int().positive().max(3600000).optional(),
  forMs: z.number().int().positive().max(3600000).optional(),
  message: z.string().max(500).optional(),
  /** Offset mốc bằng chứng (đặt expect step ngay trước mốc này). */
  offset: z.number().int().min(0).optional(),
});
export type ApprovedExpectation = z.infer<typeof approvedExpectationSchema>;

export const recordingToTestBodySchema = z.strictObject({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, 'slug chỉ gồm a-z0-9 và dấu -'),
  title: z.string().min(1).max(200).optional(),
  expectations: z.array(approvedExpectationSchema).max(100).default([]),
  /** Seq tag.write được duyệt chuyển thành pulse (mặc định set+wait). */
  pulseSeqs: z.array(z.number().int().min(0)).max(1000).default([]),
  /** Ánh xạ seq fault.clear → equipment khi nhập nhằng (người dùng chọn). */
  faultClearEquipment: z.record(z.string(), z.string().min(1)).default({}),
  isolation: z.enum(['baseline', 'reset', 'none']).default('baseline'),
});
export type RecordingToTestBody = z.infer<typeof recordingToTestBodySchema>;

export const recordingToTestSaveBodySchema = recordingToTestBodySchema.extend({
  /** Etag file đích hiện tại khi ghi đè tường minh; vắng = không ghi đè. */
  etag: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  /** Preview phải đạt mới lưu (mặc định Q3); tắt là lựa chọn tường minh. */
  requirePreviewPass: z.boolean().default(true),
});
export type RecordingToTestSaveBody = z.infer<typeof recordingToTestSaveBodySchema>;

/** Gợi ý expectation kèm bằng chứng trace (Q1) — tick/sửa từng mục. */
export const expectationCandidateSchema = z.strictObject({
  id: z.string(),
  tag: z.string(),
  kind: z.enum(['within', 'never', 'assert']),
  expr: z.string(),
  withinMs: z.number().int().positive(),
  forMs: z.number().int().positive().optional(),
  offset: z.number().int().min(0),
  simTimeMs: z.number().int().min(0),
  before: z.union([z.boolean(), z.number(), z.null()]),
  after: z.union([z.boolean(), z.number()]),
  relatedSeqs: z.array(z.number().int()),
  evidence: z.string(),
  provenance: z.enum(['recorded', 'replay-matched', 'best-effort', 'mismatch']),
  /** Best-effort/mismatch KHÔNG tick mặc định. */
  defaultSelected: z.boolean(),
  score: z.number(),
});
export type ExpectationCandidate = z.infer<typeof expectationCandidateSchema>;
