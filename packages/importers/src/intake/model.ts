// Model intake trung lập hãng — @vcs/importers (M6.8, P6.8.1
// docs/plans/P6.8.1.md). Khái niệm chung program/data type/tag/routine/
// diagnostic/fingerprint; tên riêng hãng chỉ nằm ở facts/diagnostic chi
// tiết. Rung chỉ intake/tư vấn, exporter Openness vẫn nguồn chuẩn FAT.

import { z } from 'zod';
import { INTAKE_CATALOG, diagnosticSchema, type Diagnostic } from '@vcs/schemas';

/** Giới hạn mặc định archive + sidecar (cấu hình được, plan mục 5). */
export interface IntakeLimits {
  /** Kích thước file archive tối đa, byte (mặc định 1 GiB). */
  maxFileBytes: number;
  /** Số entry zip tối đa (mặc định 100.000). */
  maxEntries: number;
  /** Tổng kích thước giải nén khai báo tối đa, byte (mặc định 4 GiB). */
  maxUncompressedBytes: number;
  /** Tỉ lệ nén tối đa giải nén/nén (mặc định 100:1). */
  maxCompressionRatio: number;
  /** Timeout một lệnh sidecar, ms (mặc định 120 s). */
  timeoutMs: number;
  /** Trần stdout sidecar, byte (mặc định 64 MiB). */
  maxStdoutBytes: number;
  /** Trần stderr sidecar, byte (mặc định 1 MiB). */
  maxStderrBytes: number;
}

export const DEFAULT_INTAKE_LIMITS: IntakeLimits = {
  maxFileBytes: 1024 * 1024 * 1024,
  maxEntries: 100_000,
  maxUncompressedBytes: 4 * 1024 * 1024 * 1024,
  maxCompressionRatio: 100,
  timeoutMs: 120_000,
  maxStdoutBytes: 64 * 1024 * 1024,
  maxStderrBytes: 1024 * 1024,
};

/** Kiểm giới hạn cấu hình: mọi trần phải hữu hạn và > 0. */
export function resolveIntakeLimits(partial?: Partial<IntakeLimits>): IntakeLimits {
  const limits: IntakeLimits = { ...DEFAULT_INTAKE_LIMITS, ...(partial ?? {}) };
  for (const [key, value] of Object.entries(limits)) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error(`giới hạn intake ${key} phải là số hữu hạn > 0, nhận ${String(value)}`);
    }
  }
  return limits;
}

/** Tạo Diagnostic intake từ catalog (severity/hint một nguồn). */
export function intakeDiag(code: string, message: string, file?: string): Diagnostic {
  const info = INTAKE_CATALOG.get(code);
  const d: Diagnostic = {
    code,
    severity: info?.severity ?? 'error',
    message,
  };
  if (file !== undefined) d.file = file;
  if (info?.hint !== undefined) d.hint = info.hint;
  return d;
}

/** Nguồn binary sidecar theo thứ tự resolver (plan mục 4). */
export type RungBinarySource = 'configured' | 'packaged' | 'env-override';

export interface RungHealth {
  /** true khi binary khớp manifest + doctor đạt version/model/canonical. */
  available: boolean;
  /** Version rung kỳ vọng theo manifest (ghim), vd "0.1.0". */
  expectedVersion: string;
  expectedModelVersion: number;
  expectedCanonicalVersion: number;
  platform: string;
  arch: string;
  /** Nguồn binary đã chọn; vắng khi không tìm thấy binary nào. */
  source?: RungBinarySource;
  /** Đường dẫn binary đã chọn (hiện override tường minh khi env). */
  binaryPath?: string;
  /** SHA-256 đo thật của binary; vắng khi chưa/không đo được. */
  binarySha256?: string;
  /** Version rung doctor báo; vắng khi doctor chưa chạy/đạt. */
  doctorVersion?: string;
  doctorModelVersion?: number;
  doctorCanonicalVersion?: number;
  /** Định dạng doctor báo đọc được (id), khi doctor đạt. */
  formats?: string[];
  diagnostics: Diagnostic[];
}

export interface IntakeCounts {
  programs: number;
  dataTypes: number;
  tags: number;
  routines: number;
  rungs: number;
  textLines: number;
  modules: number;
  tasks: number;
  addOns: number;
  diagnostics: { error: number; warning: number; info: number };
}

export interface IntakeFact {
  label: string;
  value: string;
}

/** Kết quả inspect một archive qua sidecar (chỉ đếm/facts/fingerprint/
 * diagnostics — không chứa logic chương trình, protected là opaque). */
export interface IntakeInspectResult {
  /** true khi sidecar đọc được archive (exit 0 + JSON đúng schema). */
  ok: boolean;
  /** Phân loại kết quả để CLI map exit code 0/2/3. */
  outcome: 'readable' | 'rejected' | 'sidecar-unavailable';
  fileName: string;
  fileSizeBytes: number;
  /** SHA-256 file gốc (đo trước và sau, phải khớp). */
  fileSha256: string;
  /** Số entry zip qua archive guard; vắng khi guard chặn trước khi đếm xong. */
  archiveEntries?: number;
  counts?: IntakeCounts;
  facts?: IntakeFact[];
  /** Fingerprint logic của rung (chỉ so trong cùng đường đọc). */
  fingerprint?: string;
  /** Số block protected opaque đếm từ model rung. */
  protectedBlocks?: number;
  /** Version rung/model đã đọc (từ health + JSON). */
  rungVersion?: string;
  modelVersion?: number;
  diagnostics: Diagnostic[];
}

// ------------------------------------------------------------------ viewer
// Snapshot viewer trung lập hãng (P6.8.2, docs/plans/P6.8.2.md/mục 5):
// inventory/tag/routine/xref/protected opaque suy từ model rung đã qua zod
// strict. Protected chỉ tên/kind/số — không text opaque, không declaration.

export interface IntakeTag {
  name: string;
  dataType: string;
  dimensions?: string;
  description?: string;
  /** usage model rung: global/local/input/output/in_out/static/temp/… */
  usage: string;
  kind: string;
  aliasFor?: string;
  address?: string;
  constant: boolean;
  initialValue?: string;
  safety: boolean;
  externalAccess?: string;
  /** Phạm vi khai báo: controller/program/data-type/add-on/member. */
  scope: 'controller' | 'program' | 'data-type' | 'add-on' | 'member';
  /** Program/data type/add-on chứa tag (vắng với controller-scope). */
  owner?: string;
  members: IntakeTag[];
  config: Record<string, string>;
}

export interface IntakeOperand {
  pin?: string;
  direction: string;
  negated: boolean;
  /** Text operand; vắng khi empty/power (sub-rung ở `power`). */
  text?: string;
  kind: string;
  access: string;
  label?: string;
  /** Sub-rung cấp cho pin (instruction lồng), dạng node viewer. */
  power?: IntakeNode;
}

export interface IntakeInstruction {
  mnemonic: string;
  canonical?: string;
  role: string;
  /** Symbol vẽ: contact/coil/box/inline/jump/label/return + negated/edge/latch khi có. */
  symbol: string;
  negated?: boolean;
  edge?: string;
  latch?: string;
  instance?: string;
  operands: IntakeOperand[];
  attrs: Record<string, string>;
}

export type IntakeNode =
  | { kind: 'series'; children: IntakeNode[] }
  | { kind: 'parallel'; children: IntakeNode[] }
  | { kind: 'instruction'; instruction: IntakeInstruction };

export type IntakeRungContent =
  | { kind: 'ladder'; node: IntakeNode }
  | { kind: 'text'; language: string; lines: string[] }
  | { kind: 'opaque'; opaqueKind: string; reason: string; protected: boolean; text?: string };

export interface IntakeRung {
  number: number;
  label?: string;
  title?: string;
  comment?: string;
  content: IntakeRungContent;
}

export type IntakeRoutineBody =
  | { kind: 'empty' }
  | { kind: 'rungs'; rungs: IntakeRung[] }
  | { kind: 'text'; lines: string[] }
  | { kind: 'opaque'; opaqueKind: string; reason: string; protected: boolean; text?: string };

export interface IntakeRoutine {
  name: string;
  kind: string;
  language: string;
  sourceLanguage?: string;
  safety: boolean;
  description?: string;
  pendingEdits: boolean;
  folder?: string;
  body: IntakeRoutineBody;
}

export interface IntakeProgram {
  name: string;
  kind: string;
  description?: string;
  folder?: string;
  safety: boolean;
  disabled: boolean;
  mainRoutine?: string;
  faultRoutine?: string;
  children: string[];
  /** Số block (config Number của model) khi khai. */
  number?: string;
  /** Declaration text; vắng khi program chứa routine protected. */
  declaration?: string;
  tags: IntakeTag[];
  routines: IntakeRoutine[];
  config: Record<string, string>;
}

export interface IntakeDataType {
  name: string;
  kind: string;
  description?: string;
  baseType?: string;
  safety: boolean;
  declaration?: string;
  members: IntakeTag[];
}

export interface IntakeAddOn {
  name: string;
  description?: string;
  revision?: string;
  vendor?: string;
  safety: boolean;
  protected: boolean;
  parameters: IntakeTag[];
  localTags: IntakeTag[];
  routines: IntakeRoutine[];
}

export interface IntakeTask {
  name: string;
  description?: string;
  kind: string;
  rate?: string;
  priority?: string;
  safety: boolean;
  inhibited: boolean;
  programs: string[];
}

export interface IntakeModule {
  name: string;
  catalogNumber?: string;
  revision?: string;
  parent?: string;
  inhibited: boolean;
  description?: string;
}

export interface IntakeProtectedBlock {
  program: string;
  routine: string;
  kind: string;
  number?: string;
}

/** Báo cáo độ phủ đếm thật (không phần trăm bịa, plan mục 5). */
export interface IntakeCoverage {
  counts: IntakeCounts;
  protectedBlocks: IntakeProtectedBlock[];
  routinesByBody: { rungs: number; text: number; opaque: number; empty: number };
  opaqueByReason: Record<string, number>;
  tagsWithAddress: number;
  tagsWithoutAddress: number;
  controllerTags: number;
  programTags: number;
  diagnosticsByCode: Record<string, number>;
}

export interface IntakeXrefUse {
  program: string;
  routine: string;
  /** 'rung <number>' hoặc 'line <n>' (1-based). */
  location: string;
  instruction?: string;
  operand: string;
  access: 'read' | 'write' | 'read_write' | 'unknown';
  source: 'ladder' | 'text';
}

export interface IntakeXrefEntry {
  tag: string;
  scope: IntakeTag['scope'];
  owner?: string;
  address?: string;
  dataType: string;
  uses: IntakeXrefUse[];
  /** Instruction action/block cùng rung khi tag được đọc làm điều kiện. */
  conditionFor: string[];
}

/** Snapshot viewer lưu ArtifactStore (JSON tất định, schemaVersion 1). */
export interface IntakeViewerSnapshot {
  schemaVersion: 1;
  fileName: string;
  fileSizeBytes: number;
  fileSha256: string;
  archiveEntries?: number;
  fingerprint: string;
  rungVersion?: string;
  modelVersion: number;
  counts: IntakeCounts;
  facts: IntakeFact[];
  diagnostics: Diagnostic[];
  source: {
    format: string;
    convention: string;
    reader: string;
    software?: string;
    softwareVersion?: string;
    exportKind: string;
  };
  controller: {
    name: string;
    description?: string;
    processor?: string;
    revision?: string;
  };
  controllerTags: IntakeTag[];
  programs: IntakeProgram[];
  dataTypes: IntakeDataType[];
  addOns: IntakeAddOn[];
  tasks: IntakeTask[];
  modules: IntakeModule[];
  coverage: IntakeCoverage;
  xref: IntakeXrefEntry[];
}

/** Kết quả inspect kèm snapshot viewer (P6.8.2) — CLI dùng bản không
 * snapshot để không dump dữ liệu lớn; server lưu snapshot artifact. */
export type IntakeInspectWithViewerResult = IntakeInspectResult & {
  snapshot?: IntakeViewerSnapshot;
};

// ---------------------------------------------------------- snapshot schema
// Snapshot artifact đọc lại từ `.vcs/` là dữ liệu ngoài (sổ/artifact có
// thể bị sửa tay): validate zod strict trước khi dùng, sai cấu trúc là
// INTAKE-E016 ở caller — không cast mù rồi crash 500 ở export/viewer.

const nonNegInt = z.number().int().min(0);
const countsSchema = z.strictObject({
  programs: nonNegInt,
  dataTypes: nonNegInt,
  tags: nonNegInt,
  routines: nonNegInt,
  rungs: nonNegInt,
  textLines: nonNegInt,
  modules: nonNegInt,
  tasks: nonNegInt,
  addOns: nonNegInt,
  diagnostics: z.strictObject({ error: nonNegInt, warning: nonNegInt, info: nonNegInt }),
});

const tagSchema: z.ZodType = z.lazy(() =>
  z.strictObject({
    name: z.string(),
    dataType: z.string(),
    dimensions: z.string().optional(),
    description: z.string().optional(),
    usage: z.string(),
    kind: z.string(),
    aliasFor: z.string().optional(),
    address: z.string().optional(),
    constant: z.boolean(),
    initialValue: z.string().optional(),
    safety: z.boolean(),
    externalAccess: z.string().optional(),
    scope: z.enum(['controller', 'program', 'data-type', 'add-on', 'member']),
    owner: z.string().optional(),
    members: z.array(tagSchema),
    config: z.record(z.string(), z.string()),
  }),
);

const nodeSchema: z.ZodType = z.lazy(() =>
  z.union([
    z.strictObject({ kind: z.literal('series'), children: z.array(nodeSchema) }),
    z.strictObject({ kind: z.literal('parallel'), children: z.array(nodeSchema) }),
    z.strictObject({
      kind: z.literal('instruction'),
      instruction: z.strictObject({
        mnemonic: z.string(),
        canonical: z.string().optional(),
        role: z.string(),
        symbol: z.string(),
        negated: z.boolean().optional(),
        edge: z.string().optional(),
        latch: z.string().optional(),
        instance: z.string().optional(),
        operands: z.array(
          z.strictObject({
            pin: z.string().optional(),
            direction: z.string(),
            negated: z.boolean(),
            text: z.string().optional(),
            kind: z.string(),
            access: z.string(),
            label: z.string().optional(),
            power: nodeSchema.optional(),
          }),
        ),
        attrs: z.record(z.string(), z.string()),
      }),
    }),
  ]),
);

const opaqueSchema = {
  opaqueKind: z.string(),
  reason: z.string(),
  protected: z.boolean(),
  text: z.string().optional(),
};

const routineSchema = z.strictObject({
  name: z.string(),
  kind: z.string(),
  language: z.string(),
  sourceLanguage: z.string().optional(),
  safety: z.boolean(),
  description: z.string().optional(),
  pendingEdits: z.boolean(),
  folder: z.string().optional(),
  body: z.union([
    z.strictObject({ kind: z.literal('empty') }),
    z.strictObject({
      kind: z.literal('rungs'),
      rungs: z.array(
        z.strictObject({
          number: z.number().int(),
          label: z.string().optional(),
          title: z.string().optional(),
          comment: z.string().optional(),
          content: z.union([
            z.strictObject({ kind: z.literal('ladder'), node: nodeSchema }),
            z.strictObject({
              kind: z.literal('text'),
              language: z.string(),
              lines: z.array(z.string()),
            }),
            z.strictObject({ kind: z.literal('opaque'), ...opaqueSchema }),
          ]),
        }),
      ),
    }),
    z.strictObject({ kind: z.literal('text'), lines: z.array(z.string()) }),
    z.strictObject({ kind: z.literal('opaque'), ...opaqueSchema }),
  ]),
});

export const intakeSnapshotSchema = z.strictObject({
  schemaVersion: z.literal(1),
  fileName: z.string(),
  fileSizeBytes: nonNegInt,
  fileSha256: z.string().regex(/^[0-9a-f]{64}$/),
  archiveEntries: nonNegInt.optional(),
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  rungVersion: z.string().optional(),
  modelVersion: z.number().int().min(1),
  counts: countsSchema,
  facts: z.array(z.strictObject({ label: z.string(), value: z.string() })),
  diagnostics: z.array(diagnosticSchema),
  source: z.strictObject({
    format: z.string(),
    convention: z.string(),
    reader: z.string(),
    software: z.string().optional(),
    softwareVersion: z.string().optional(),
    exportKind: z.string(),
  }),
  controller: z.strictObject({
    name: z.string(),
    description: z.string().optional(),
    processor: z.string().optional(),
    revision: z.string().optional(),
  }),
  controllerTags: z.array(tagSchema),
  programs: z.array(
    z.strictObject({
      name: z.string(),
      kind: z.string(),
      description: z.string().optional(),
      folder: z.string().optional(),
      safety: z.boolean(),
      disabled: z.boolean(),
      mainRoutine: z.string().optional(),
      faultRoutine: z.string().optional(),
      children: z.array(z.string()),
      number: z.string().optional(),
      declaration: z.string().optional(),
      tags: z.array(tagSchema),
      routines: z.array(routineSchema),
      config: z.record(z.string(), z.string()),
    }),
  ),
  dataTypes: z.array(
    z.strictObject({
      name: z.string(),
      kind: z.string(),
      description: z.string().optional(),
      baseType: z.string().optional(),
      safety: z.boolean(),
      declaration: z.string().optional(),
      members: z.array(tagSchema),
    }),
  ),
  addOns: z.array(
    z.strictObject({
      name: z.string(),
      description: z.string().optional(),
      revision: z.string().optional(),
      vendor: z.string().optional(),
      safety: z.boolean(),
      protected: z.boolean(),
      parameters: z.array(tagSchema),
      localTags: z.array(tagSchema),
      routines: z.array(routineSchema),
    }),
  ),
  tasks: z.array(
    z.strictObject({
      name: z.string(),
      description: z.string().optional(),
      kind: z.string(),
      rate: z.string().optional(),
      priority: z.string().optional(),
      safety: z.boolean(),
      inhibited: z.boolean(),
      programs: z.array(z.string()),
    }),
  ),
  modules: z.array(
    z.strictObject({
      name: z.string(),
      catalogNumber: z.string().optional(),
      revision: z.string().optional(),
      parent: z.string().optional(),
      inhibited: z.boolean(),
      description: z.string().optional(),
    }),
  ),
  coverage: z.strictObject({
    counts: countsSchema,
    protectedBlocks: z.array(
      z.strictObject({
        program: z.string(),
        routine: z.string(),
        kind: z.string(),
        number: z.string().optional(),
      }),
    ),
    routinesByBody: z.strictObject({
      rungs: nonNegInt,
      text: nonNegInt,
      opaque: nonNegInt,
      empty: nonNegInt,
    }),
    opaqueByReason: z.record(z.string(), nonNegInt),
    tagsWithAddress: nonNegInt,
    tagsWithoutAddress: nonNegInt,
    controllerTags: nonNegInt,
    programTags: nonNegInt,
    diagnosticsByCode: z.record(z.string(), nonNegInt),
  }),
  xref: z.array(
    z.strictObject({
      tag: z.string(),
      scope: z.enum(['controller', 'program', 'data-type', 'add-on', 'member']),
      owner: z.string().optional(),
      address: z.string().optional(),
      dataType: z.string(),
      uses: z.array(
        z.strictObject({
          program: z.string(),
          routine: z.string(),
          location: z.string(),
          instruction: z.string().optional(),
          operand: z.string(),
          access: z.enum(['read', 'write', 'read_write', 'unknown']),
          source: z.enum(['ladder', 'text']),
        }),
      ),
      conditionFor: z.array(z.string()),
    }),
  ),
});

/** Parse snapshot artifact; sai schema → throw Error nêu trường lệch. */
export function parseIntakeSnapshot(raw: unknown): IntakeViewerSnapshot {
  const parsed = intakeSnapshotSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join('.') || '(gốc)'}: ${i.message}`)
      .join('; ');
    throw new Error(`snapshot sai schema — ${issues}`);
  }
  // Protected không được mang text opaque kể cả khi artifact bị sửa tay
  // chèn vào: snapshot hợp lệ do viewer dựng không bao giờ có text này.
  const checkRoutine = (routine: IntakeRoutine): void => {
    const bodies: Array<{ protected: boolean; text?: string }> = [];
    if (routine.body.kind === 'opaque') bodies.push(routine.body);
    if (routine.body.kind === 'rungs') {
      for (const rung of routine.body.rungs) {
        if (rung.content.kind === 'opaque') bodies.push(rung.content);
      }
    }
    for (const body of bodies) {
      if (body.protected && body.text !== undefined) {
        throw new Error(`snapshot chứa text opaque protected ở routine '${routine.name}'`);
      }
    }
  };
  // boundary: schema strict trên mirror IntakeViewerSnapshot; zod output
  // optional mang `| undefined` nên cast tại biên đã validate này.
  const snapshot = parsed.data as unknown as IntakeViewerSnapshot;
  for (const program of snapshot.programs) program.routines.forEach(checkRoutine);
  for (const addOn of snapshot.addOns) addOn.routines.forEach(checkRoutine);
  return snapshot;
}
