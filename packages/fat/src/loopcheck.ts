// Lõi loop-check/SAT — @vcs/fat (M6 §9.8, P6.3.10 Q1–Q2=A
// docs/plans/P6.3.10.md): schema bước kind:loop strict, sinh
// checklist tất định từ tag signal.kind DI/DO/AI/AO + equipment,
// dung sai analog % span (fat/loopcheck.yaml), kết luận điểm/dòng
// theo provenance. Thuần: biên cấp tag/equipment/config/kết quả đo;
// không I/O/đồng hồ, không tự force DO/AO.

import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import { LOOP_CATALOG, diag, type Diagnostic } from '@vcs/schemas';
import type { FatProcedure } from './procedure.js';

export function loopDiag(code: string, message: string, file?: string): Diagnostic {
  const info = LOOP_CATALOG.get(code);
  return diag(
    code,
    info?.severity ?? 'error',
    message,
    file !== undefined ? { file } : undefined,
    info?.hint,
  );
}

export const signalKindSchema = z.enum(['DI', 'DO', 'AI', 'AO']);
export type SignalKind = z.infer<typeof signalKindSchema>;

const finiteNumber = z.number().refine((n) => Number.isFinite(n), 'phải là số hữu hạn');
export const loopScalingSchema = z
  .object({
    rawMin: finiteNumber,
    rawMax: finiteNumber,
    engMin: finiteNumber,
    engMax: finiteNumber,
    unit: z.string().min(1).max(32).optional(),
  })
  .strict();
export type LoopScaling = z.infer<typeof loopScalingSchema>;

export const loopPointSchema = z
  .object({
    id: z.enum(['off', 'on', 'pct0', 'pct50', 'pct100']),
    label: z.string().min(1).max(100),
    /** Kích thích hiện trường: bool (DI/DO) hoặc % span (AI/AO). */
    stimulus: z.union([z.boolean(), finiteNumber]),
    expectedPlc: z.union([z.boolean(), finiteNumber]).nullable(),
    expectedHmi: z.union([z.boolean(), finiteNumber]).nullable(),
    expectedRaw: finiteNumber.nullable().optional(),
    unit: z.string().min(1).max(32).optional(),
  })
  .strict();
export type LoopPoint = z.infer<typeof loopPointSchema>;

export const loopDataSchema = z
  .object({
    tag: z.string().min(1).max(256),
    controller: z.string().min(1).max(128),
    signalKind: signalKindSchema,
    address: z.string().min(1).max(128),
    equipment: z.string().min(1).max(128).optional(),
    role: z.string().min(1).max(128).optional(),
    description: z.string().max(1000).optional(),
    cabinet: z.string().min(1).max(128).optional(),
    module: z.string().min(1).max(128).optional(),
    channel: z.string().min(1).max(128).optional(),
    terminal: z.string().min(1).max(128).optional(),
    polarity: z.enum(['NO', 'NC']).optional(),
    /** true = thiếu polarity, kỳ vọng tính theo NO (LOOP-W003). */
    polarityAssumed: z.boolean().optional(),
    scaling: loopScalingSchema.optional(),
    /** Dung sai đã resolve lúc sinh (% span eng), chỉ AI/AO có scaling. */
    tolerancePctSpan: z.number().gt(0).max(100).optional(),
    toleranceSource: z.enum(['step', 'equipment', 'signal-kind', 'default']).optional(),
    /** AI/AO thiếu scaling: không kết luận pass được (LOOP-W002). */
    unbound: z.boolean().optional(),
    warnings: z.array(z.string().regex(/^LOOP-W\d{3}$/)).max(20).optional(),
    points: z.array(loopPointSchema).min(2).max(3),
  })
  .strict();
export type LoopData = z.infer<typeof loopDataSchema>;

export const loopProvenanceSchema = z.enum(['manual-entry', 'live-tag', 'imported']);
export type LoopProvenance = z.infer<typeof loopProvenanceSchema>;

// --- Cấu hình dung sai fat/loopcheck.yaml (Q2=A) -------------------------------

const pctSpanSchema = z.number().gt(0).max(100);
export const loopcheckConfigSchema = z
  .object({
    tolerance: z
      .object({
        defaultPctSpan: pctSpanSchema.optional(),
        bySignalKind: z
          .object({ AI: pctSpanSchema.optional(), AO: pctSpanSchema.optional() })
          .strict()
          .optional(),
        byEquipment: z.record(z.string().min(1).max(128), pctSpanSchema).optional(),
        /** Khóa theo tag hoặc id bước loop. */
        byStep: z.record(z.string().min(1).max(256), pctSpanSchema).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type LoopcheckConfig = z.infer<typeof loopcheckConfigSchema>;

export const DEFAULT_LOOP_TOLERANCE_PCT_SPAN = 1;

export function parseLoopcheckConfig(
  text: string,
  file?: string,
): { config?: LoopcheckConfig; diagnostics: Diagnostic[] } {
  let raw: unknown;
  try {
    raw = parseYaml(text) as unknown;
  } catch (err) {
    return {
      diagnostics: [
        loopDiag(
          'LOOP-E006',
          `YAML loopcheck config sai cú pháp: ${err instanceof Error ? err.message : String(err)}`,
          file,
        ),
      ],
    };
  }
  const parsed = loopcheckConfigSchema.safeParse(raw ?? {});
  if (!parsed.success) {
    return {
      diagnostics: parsed.error.issues.map((i) =>
        loopDiag('LOOP-E006', `loopcheck config ${i.path.join('.') || '(gốc)'}: ${i.message}`, file),
      ),
    };
  }
  return { config: parsed.data, diagnostics: [] };
}

export interface ResolvedTolerance {
  pctSpan: number;
  source: 'step' | 'equipment' | 'signal-kind' | 'default';
}

/** Ưu tiên bước (tag/id bước) > thiết bị > loại tín hiệu > mặc định 1%. */
export function resolveLoopTolerance(
  config: LoopcheckConfig | undefined,
  input: { tag: string; stepId?: string; equipment?: string; signalKind: SignalKind },
): ResolvedTolerance {
  const tol = config?.tolerance;
  const byStep = tol?.byStep?.[input.tag] ?? (input.stepId !== undefined ? tol?.byStep?.[input.stepId] : undefined);
  if (byStep !== undefined) return { pctSpan: byStep, source: 'step' };
  const byEquipment = input.equipment !== undefined ? tol?.byEquipment?.[input.equipment] : undefined;
  if (byEquipment !== undefined) return { pctSpan: byEquipment, source: 'equipment' };
  const byKind =
    input.signalKind === 'AI' || input.signalKind === 'AO'
      ? tol?.bySignalKind?.[input.signalKind]
      : undefined;
  if (byKind !== undefined) return { pctSpan: byKind, source: 'signal-kind' };
  return { pctSpan: tol?.defaultPctSpan ?? DEFAULT_LOOP_TOLERANCE_PCT_SPAN, source: 'default' };
}

// --- Điểm kiểm kỳ vọng ---------------------------------------------------------

function scalingValid(s: LoopScaling): boolean {
  // Gate P6.3.10: scaling cực lớn (eng -1e308..1e308) cho span
  // Infinity -> kỳ vọng NaN/Infinity, dung sai Infinity kết luận
  // pass giả ở lõi; scaling không hữu hạn/tràn span = UNBOUND.
  return (
    [s.rawMin, s.rawMax, s.engMin, s.engMax].every((n) => Number.isFinite(n)) &&
    s.rawMin !== s.rawMax &&
    s.engMin !== s.engMax &&
    Number.isFinite(s.rawMax - s.rawMin) &&
    Number.isFinite(s.engMax - s.engMin)
  );
}

/** Điểm kiểm tất định từ signalKind/scaling/polarity (tính tay Q1). */
export function loopPointsFor(input: {
  signalKind: SignalKind;
  scaling?: LoopScaling;
  polarity?: 'NO' | 'NC';
}): { points: LoopPoint[]; unbound: boolean } {
  if (input.signalKind === 'DI' || input.signalKind === 'DO') {
    const nc = input.polarity === 'NC';
    const point = (id: 'off' | 'on', stimulus: boolean): LoopPoint => ({
      id,
      label: stimulus ? 'ON' : 'OFF',
      stimulus,
      expectedPlc: nc ? !stimulus : stimulus,
      expectedHmi: nc ? !stimulus : stimulus,
    });
    return { points: [point('off', false), point('on', true)], unbound: false };
  }
  const scaling = input.scaling;
  if (scaling === undefined || !scalingValid(scaling)) {
    const point = (id: LoopPoint['id'], pct: number): LoopPoint => ({
      id,
      label: `${String(pct)}%`,
      stimulus: pct,
      expectedPlc: null,
      expectedHmi: null,
      expectedRaw: null,
    });
    return { points: [point('pct0', 0), point('pct50', 50), point('pct100', 100)], unbound: true };
  }
  const point = (id: LoopPoint['id'], pct: number): LoopPoint => {
    const frac = pct / 100;
    const eng = scaling.engMin + frac * (scaling.engMax - scaling.engMin);
    const raw = scaling.rawMin + frac * (scaling.rawMax - scaling.rawMin);
    return {
      id,
      label: `${String(pct)}%`,
      stimulus: pct,
      expectedPlc: eng,
      expectedHmi: eng,
      expectedRaw: raw,
      ...(scaling.unit !== undefined ? { unit: scaling.unit } : {}),
    };
  };
  return { points: [point('pct0', 0), point('pct50', 50), point('pct100', 100)], unbound: false };
}

function near(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

/** Kiểm một bước loop tự nhất quán (điểm kiểm khớp scaling/polarity). */
export function validateLoopData(loop: LoopData, stepId: string, file?: string): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const expected = loopPointsFor({
    signalKind: loop.signalKind,
    ...(loop.scaling !== undefined ? { scaling: loop.scaling } : {}),
    ...(loop.polarity !== undefined ? { polarity: loop.polarity } : {}),
  });
  if ((loop.unbound ?? false) !== expected.unbound) {
    diagnostics.push(
      loopDiag(
        'LOOP-E001',
        `bước ${stepId} (${loop.tag}): unbound=${String(loop.unbound ?? false)} không khớp scaling ${loop.scaling === undefined ? 'thiếu' : 'có'} — sinh lại checklist`,
        file,
      ),
    );
  }
  if (loop.points.length !== expected.points.length) {
    diagnostics.push(
      loopDiag(
        'LOOP-E001',
        `bước ${stepId} (${loop.tag}): cần ${String(expected.points.length)} điểm kiểm ${loop.signalKind}, đang ${String(loop.points.length)}`,
        file,
      ),
    );
  } else {
    loop.points.forEach((point, i) => {
      const want = expected.points[i] as LoopPoint;
      const sameValue = (a: boolean | number | null | undefined, b: boolean | number | null | undefined): boolean =>
        typeof a === 'number' && typeof b === 'number' ? near(a, b) : a === b;
      if (
        point.id !== want.id ||
        !sameValue(point.stimulus, want.stimulus) ||
        !sameValue(point.expectedPlc, want.expectedPlc) ||
        !sameValue(point.expectedHmi, want.expectedHmi) ||
        !sameValue(point.expectedRaw ?? null, want.expectedRaw ?? null) ||
        (point.unit ?? undefined) !== (want.unit ?? undefined)
      ) {
        diagnostics.push(
          loopDiag(
            'LOOP-E001',
            `bước ${stepId} (${loop.tag}): điểm ${point.id} kỳ vọng không khớp scaling/polarity đã khai — sinh lại checklist thay vì sửa tay kỳ vọng`,
            file,
          ),
        );
      }
    });
  }
  if (loop.polarityAssumed === true && loop.polarity !== undefined) {
    diagnostics.push(
      loopDiag('LOOP-E001', `bước ${stepId} (${loop.tag}): polarityAssumed nhưng đã khai polarity`, file),
    );
  }
  if ((loop.signalKind === 'AI' || loop.signalKind === 'AO') && !expected.unbound && loop.tolerancePctSpan === undefined) {
    diagnostics.push(
      loopDiag('LOOP-E001', `bước ${stepId} (${loop.tag}): AI/AO có scaling cần tolerancePctSpan đã resolve`, file),
    );
  }
  // Gate P6.3.10: trường không thuộc loại tín hiệu là dữ liệu thừa
  // gây hiểu nhầm báo cáo (DI có scaling/dung sai, AI có polarity).
  const analog = loop.signalKind === 'AI' || loop.signalKind === 'AO';
  if (!analog && (loop.scaling !== undefined || loop.tolerancePctSpan !== undefined || loop.toleranceSource !== undefined)) {
    diagnostics.push(loopDiag('LOOP-E001', `bước ${stepId} (${loop.tag}): DI/DO không khai scaling/dung sai`, file));
  }
  if (analog && (loop.polarity !== undefined || loop.polarityAssumed !== undefined)) {
    diagnostics.push(loopDiag('LOOP-E001', `bước ${stepId} (${loop.tag}): AI/AO không khai polarity`, file));
  }
  if (expected.unbound && loop.tolerancePctSpan !== undefined) {
    diagnostics.push(loopDiag('LOOP-E001', `bước ${stepId} (${loop.tag}): dòng UNBOUND không khai dung sai đã resolve`, file));
  }
  // Warnings là metadata sinh tự động: mã lạ/trùng hoặc thiếu cảnh
  // báo bắt buộc (thiếu tủ/UNBOUND/giả định polarity/thiếu
  // equipment) làm dòng trông sạch giả trong báo cáo.
  const warnings = loop.warnings ?? [];
  const knownWarnings = new Set(['LOOP-W001', 'LOOP-W002', 'LOOP-W003', 'LOOP-W004', 'LOOP-W005', 'LOOP-W006', 'LOOP-W007']);
  for (const w of warnings) {
    if (!knownWarnings.has(w)) {
      diagnostics.push(loopDiag('LOOP-E001', `bước ${stepId} (${loop.tag}): warnings chứa mã lạ '${w}'`, file));
    }
  }
  if (new Set(warnings).size !== warnings.length) {
    diagnostics.push(loopDiag('LOOP-E001', `bước ${stepId} (${loop.tag}): warnings trùng mã`, file));
  }
  const requiredWarnings: string[] = [];
  if (loop.cabinet === undefined || loop.module === undefined || loop.channel === undefined || loop.terminal === undefined) requiredWarnings.push('LOOP-W001');
  if (expected.unbound) requiredWarnings.push('LOOP-W002');
  if (loop.polarityAssumed === true) requiredWarnings.push('LOOP-W003');
  if (loop.equipment === undefined) requiredWarnings.push('LOOP-W006');
  for (const w of requiredWarnings) {
    if (!warnings.includes(w)) {
      diagnostics.push(loopDiag('LOOP-E001', `bước ${stepId} (${loop.tag}): thiếu cảnh báo ${w} cho tình trạng dòng — sinh lại checklist/import bổ sung`, file));
    }
  }
  return diagnostics;
}

// --- Sinh checklist (Q1=A) -------------------------------------------------------

export interface LoopTagInput {
  name: string;
  controller: string;
  address: string;
  description?: string;
  equipment?: string;
  role?: string;
  signal?: {
    kind: SignalKind | null;
    scaling?: LoopScaling;
    polarity?: 'NO' | 'NC';
  };
  /** Bổ sung vị trí (import Excel): tủ/module/kênh/terminal. */
  cabinet?: string;
  module?: string;
  channel?: string;
  terminal?: string;
}

export interface LoopEquipmentInput {
  id: string;
  model?: string;
  controller?: string;
  signals?: Record<string, string>;
}

export interface GenerateLoopcheckInput {
  id: string;
  title: string;
  version: number;
  kind: 'loopcheck' | 'sat';
  tags: readonly LoopTagInput[];
  equipment: readonly LoopEquipmentInput[];
  config?: LoopcheckConfig;
  witnessRequired?: boolean;
  evidenceRequired?: boolean;
}

export interface GenerateLoopcheckResult {
  procedure?: FatProcedure;
  diagnostics: Diagnostic[];
  /** Tag không sinh dòng + lý do (LOOP-W005). */
  skipped: Array<{ tag: string; reason: string }>;
  generated: number;
  unbound: number;
}

const KIND_ORDER: Record<SignalKind, number> = { DI: 0, DO: 1, AI: 2, AO: 3 };

function sanitizeId(raw: string): string {
  const clean = raw.replace(/[^A-Za-z0-9._-]/g, '-').replace(/^[^A-Za-z0-9]+/, '');
  return clean === '' ? 'X' : clean;
}

/** Khóa sắp xếp địa chỉ tự nhiên: %I0.0 < %I0.7 < %I1.0 < %IW10. */
function addressKey(address: string): string {
  return address.replace(/\d+/g, (n) => n.padStart(8, '0'));
}

export function generateLoopcheck(input: GenerateLoopcheckInput): GenerateLoopcheckResult {
  const diagnostics: Diagnostic[] = [];
  const skipped: Array<{ tag: string; reason: string }> = [];

  const equipmentById = new Map<string, LoopEquipmentInput>();
  for (const eq of input.equipment) {
    if (equipmentById.has(eq.id)) {
      diagnostics.push(loopDiag('LOOP-E002', `trùng id equipment '${eq.id}' trong plant/equipment.yaml — không sinh checklist nhập nhằng`));
    }
    equipmentById.set(eq.id, eq);
  }
  // Tag → equipment/role qua equipment.signals khi tag chưa gán.
  const signalOwner = new Map<string, { equipment: string; role: string }>();
  for (const eq of [...input.equipment].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    for (const [role, tag] of Object.entries(eq.signals ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (!signalOwner.has(tag)) signalOwner.set(tag, { equipment: eq.id, role });
    }
  }

  const names = new Set<string>();
  for (const tag of input.tags) {
    const key = tag.name.toLowerCase();
    if (names.has(key)) {
      diagnostics.push(loopDiag('LOOP-E002', `trùng tên tag '${tag.name}' — không sinh checklist nhập nhằng`));
    }
    names.add(key);
  }

  const signalTags: Array<{ tag: LoopTagInput; kind: SignalKind }> = [];
  for (const tag of input.tags) {
    const kind = tag.signal?.kind ?? null;
    if (kind === null) {
      skipped.push({ tag: tag.name, reason: 'không có signal.kind DI/DO/AI/AO' });
      diagnostics.push(
        loopDiag('LOOP-W005', `tag ${tag.name} không có signal.kind — không sinh dòng loop`),
      );
    } else {
      signalTags.push({ tag, kind });
    }
  }
  if (signalTags.length === 0) {
    diagnostics.push(
      loopDiag('LOOP-E002', 'không có tag nào có signal.kind DI/DO/AI/AO để sinh checklist loopcheck'),
    );
  }
  if (diagnostics.some((d) => d.severity === 'error')) {
    return { diagnostics, skipped, generated: 0, unbound: 0 };
  }

  // Trùng địa chỉ cùng controller: cảnh báo mọi dòng liên quan.
  const byAddress = new Map<string, string[]>();
  for (const { tag } of signalTags) {
    const key = `${tag.controller}\0${tag.address.trim().toUpperCase()}`;
    byAddress.set(key, [...(byAddress.get(key) ?? []), tag.name]);
  }

  interface Row {
    controller: string;
    kind: SignalKind;
    equipment: string;
    address: string;
    name: string;
    step: FatProcedure['sections'][number]['steps'][number];
    unbound: boolean;
  }
  const rows: Row[] = [];
  const usedStepIds = new Set<string>();

  const sorted = [...signalTags].sort((a, b) => {
    const ea = a.tag.equipment ?? signalOwner.get(a.tag.name)?.equipment ?? '';
    const eb = b.tag.equipment ?? signalOwner.get(b.tag.name)?.equipment ?? '';
    const keys: Array<[string, string]> = [
      [a.tag.controller, b.tag.controller],
      [String(KIND_ORDER[a.kind]), String(KIND_ORDER[b.kind])],
      [ea === '' ? '￿' : ea, eb === '' ? '￿' : eb],
      [addressKey(a.tag.address), addressKey(b.tag.address)],
      [a.tag.name, b.tag.name],
    ];
    for (const [x, y] of keys) {
      if (x !== y) return x < y ? -1 : 1;
    }
    return 0;
  });

  for (const { tag, kind } of sorted) {
    const owner = signalOwner.get(tag.name);
    const equipment = tag.equipment ?? owner?.equipment;
    const role = tag.role ?? owner?.role;
    const warnings: string[] = [];
    const warn = (code: string, message: string): void => {
      warnings.push(code);
      diagnostics.push(loopDiag(code, message));
    };
    if (tag.cabinet === undefined || tag.module === undefined || tag.channel === undefined || tag.terminal === undefined) {
      const missing = [
        ...(tag.cabinet === undefined ? ['tủ'] : []),
        ...(tag.module === undefined ? ['module'] : []),
        ...(tag.channel === undefined ? ['kênh'] : []),
        ...(tag.terminal === undefined ? ['terminal'] : []),
      ];
      warn('LOOP-W001', `dòng ${tag.name}: thiếu ${missing.join('/')} — để trống tường minh, bổ sung qua import Excel`);
    }
    if (equipment === undefined) {
      warn('LOOP-W006', `dòng ${tag.name}: chưa gán equipment — equipment để trống tường minh`);
    } else if (!equipmentById.has(equipment)) {
      warn('LOOP-W006', `dòng ${tag.name}: equipment '${equipment}' không có trong plant/equipment.yaml`);
    } else {
      const eqController = equipmentById.get(equipment)?.controller;
      if (eqController !== undefined && eqController !== tag.controller) {
        warn('LOOP-W006', `dòng ${tag.name}: equipment '${equipment}' thuộc controller ${eqController} khác controller tag ${tag.controller} — đối chiếu plant/equipment.yaml`);
      }
    }
    const dupAddress = byAddress.get(`${tag.controller}\0${tag.address.trim().toUpperCase()}`) ?? [];
    if (dupAddress.length > 1) {
      warn(
        'LOOP-W004',
        `dòng ${tag.name}: địa chỉ ${tag.address} (${tag.controller}) trùng với ${dupAddress.filter((n) => n !== tag.name).join(', ')} — không chắc, kiểm tra I/O list`,
      );
    }
    const polarity = tag.signal?.polarity;
    const polarityAssumed = (kind === 'DI' || kind === 'DO') && polarity === undefined;
    if (polarityAssumed) {
      warn('LOOP-W003', `dòng ${tag.name}: thiếu polarity — kỳ vọng tính theo NO (giả định lộ rõ, xác nhận NO/NC trước nghiệm thu)`);
    }
    const scalingInput = tag.signal?.scaling;
    const { points, unbound } = loopPointsFor({
      signalKind: kind,
      ...(scalingInput !== undefined ? { scaling: scalingInput } : {}),
      ...(polarity !== undefined ? { polarity } : {}),
    });
    // Scaling suy biến/không hữu hạn không ghi vào procedure (schema
    // finite + kỳ vọng NaN/Infinity): dòng UNBOUND tường minh.
    const scaling = unbound ? undefined : scalingInput;
    if (unbound) {
      warn('LOOP-W002', `dòng ${tag.name}: ${kind} ${scalingInput === undefined ? 'thiếu scaling' : 'scaling suy biến/không hữu hạn'} — UNBOUND, không kết luận pass được tới khi bổ sung scaling hợp lệ`);
    }

    let stepId = `LC-${sanitizeId(tag.name)}`;
    if (stepId !== `LC-${tag.name}` || usedStepIds.has(stepId)) {
      let candidate = stepId;
      let n = 2;
      while (usedStepIds.has(candidate)) {
        candidate = `${stepId}-${String(n)}`;
        n += 1;
      }
      if (candidate !== stepId || stepId !== `LC-${tag.name}`) {
        warn('LOOP-W007', `dòng ${tag.name}: id bước '${candidate}' đã làm sạch từ tên tag`);
      }
      stepId = candidate;
    }
    usedStepIds.add(stepId);

    const tolerance =
      (kind === 'AI' || kind === 'AO') && !unbound
        ? resolveLoopTolerance(input.config, {
            tag: tag.name,
            stepId,
            ...(equipment !== undefined ? { equipment } : {}),
            signalKind: kind,
          })
        : undefined;

    const loop: LoopData = {
      tag: tag.name,
      controller: tag.controller,
      signalKind: kind,
      address: tag.address,
      ...(equipment !== undefined ? { equipment } : {}),
      ...(role !== undefined ? { role } : {}),
      ...(tag.description !== undefined ? { description: tag.description } : {}),
      ...(tag.cabinet !== undefined ? { cabinet: tag.cabinet } : {}),
      ...(tag.module !== undefined ? { module: tag.module } : {}),
      ...(tag.channel !== undefined ? { channel: tag.channel } : {}),
      ...(tag.terminal !== undefined ? { terminal: tag.terminal } : {}),
      ...(polarity !== undefined ? { polarity } : {}),
      ...(polarityAssumed ? { polarityAssumed: true } : {}),
      ...(scaling !== undefined ? { scaling } : {}),
      ...(tolerance !== undefined
        ? { tolerancePctSpan: tolerance.pctSpan, toleranceSource: tolerance.source }
        : {}),
      ...(unbound ? { unbound: true } : {}),
      ...(warnings.length > 0 ? { warnings: [...new Set(warnings)].sort() } : {}),
      points,
    };
    const instruction =
      kind === 'DI' || kind === 'DO'
        ? `Kích thích hiện trường OFF rồi ON cho ${tag.name} (${tag.address}); ghi giá trị PLC/HMI quan sát từng điểm. VCS không tự force ${kind}.`
        : unbound
          ? `${tag.name} (${tag.address}) UNBOUND: bổ sung scaling rồi sinh lại trước khi kiểm 0/50/100%.`
          : `Đặt kích thích 0/50/100% span cho ${tag.name} (${tag.address}); ghi giá trị eng PLC/HMI từng điểm, dung sai ${String(tolerance?.pctSpan)}% span. VCS không tự force ${kind}.`;
    rows.push({
      controller: tag.controller,
      kind,
      equipment: equipment ?? '',
      address: tag.address,
      name: tag.name,
      unbound,
      step: {
        id: stepId,
        kind: 'loop',
        title: `${tag.name} — ${tag.description ?? equipment ?? kind} (${kind} ${tag.address})`,
        instruction,
        acceptance: unbound
          ? 'UNBOUND: chưa kết luận được khi thiếu scaling.'
          : kind === 'DI' || kind === 'DO'
            ? `PLC/HMI khớp kỳ vọng OFF/ON${polarity === 'NC' ? ' (NC đảo)' : ''}.`
            : `Mọi điểm 0/50/100% trong dung sai ${String(tolerance?.pctSpan)}% span (biên inclusive).`,
        ...(input.witnessRequired === true ? { witnessRequired: true } : {}),
        ...(input.evidenceRequired === true ? { evidenceRequired: true } : {}),
        loop,
      },
    });
  }

  const sections: FatProcedure['sections'] = [];
  for (const row of rows) {
    const sectionId = sanitizeId(
      `${row.controller}-${row.kind}-${row.equipment === '' ? 'UNASSIGNED' : row.equipment}`,
    );
    let section = sections.find((s) => s.id === sectionId);
    if (section === undefined) {
      section = {
        id: sectionId,
        title: `${row.controller} · ${row.kind} · ${row.equipment === '' ? 'chưa gán thiết bị' : row.equipment}`,
        steps: [],
      };
      sections.push(section);
    }
    section.steps.push(row.step);
  }

  return {
    procedure: {
      kind: input.kind,
      id: input.id,
      version: input.version,
      title: input.title,
      sections,
    },
    diagnostics,
    skipped: skipped.sort((a, b) => (a.tag < b.tag ? -1 : 1)),
    generated: rows.length,
    unbound: rows.filter((r) => r.unbound).length,
  };
}

// --- Kết luận điểm kiểm (Q2=A) ---------------------------------------------------

export interface LoopPointInput {
  pointId: string;
  measured?: boolean | number | undefined;
  unit?: string | undefined;
  provenance: LoopProvenance;
  sourceRef?: string | undefined;
  capturedAt?: string | undefined;
  runId?: string | undefined;
}

export interface LoopPointConclusion {
  pointId: string;
  label: string;
  expectedPlc: boolean | number | null;
  expectedHmi: boolean | number | null;
  expectedRaw: number | null;
  measured: boolean | number;
  unit?: string;
  deviation?: number;
  toleranceAbs?: number;
  status: 'pass' | 'fail';
  provenance: LoopProvenance;
  sourceRef?: string;
  capturedAt?: string;
  runId?: string;
}

export interface LoopConclusion {
  status?: 'pass' | 'fail';
  points: LoopPointConclusion[];
  diagnostics: Diagnostic[];
}

/**
 * Kết luận một dòng loop từ giá trị đo từng điểm. Biên dung sai
 * inclusive; NaN/inf/sai unit/thiếu điểm/provenance thiếu tham
 * chiếu → LOOP-E003, không kết luận. UNBOUND không pass được.
 */
function isIsoTimestamp(text: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.exec(text);
  if (m === null || Number.isNaN(Date.parse(text))) return false;
  const [, y, mo, d, h, mi, sec] = m;
  const dt = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  return (
    dt.getUTCFullYear() === Number(y) && dt.getUTCMonth() === Number(mo) - 1 && dt.getUTCDate() === Number(d) &&
    Number(h) <= 23 && Number(mi) <= 59 && (sec === undefined || Number(sec) <= 59)
  );
}

export function concludeLoopPoints(loop: LoopData, inputs: readonly LoopPointInput[]): LoopConclusion {
  const diagnostics: Diagnostic[] = [];
  if (loop.unbound === true) {
    diagnostics.push(
      loopDiag('LOOP-E003', `dòng ${loop.tag} UNBOUND (thiếu scaling) — không kết luận pass/fail được; bổ sung scaling sinh lại hoặc ghi na kèm lý do`),
    );
    return { points: [], diagnostics };
  }
  const byPoint = new Map<string, LoopPointInput>();
  for (const input of inputs) {
    if (byPoint.has(input.pointId)) {
      diagnostics.push(loopDiag('LOOP-E003', `dòng ${loop.tag}: trùng điểm kiểm '${input.pointId}'`));
    }
    byPoint.set(input.pointId, input);
    if (!loop.points.some((p) => p.id === input.pointId)) {
      diagnostics.push(loopDiag('LOOP-E003', `dòng ${loop.tag}: điểm kiểm '${input.pointId}' không thuộc dòng`));
    }
  }
  const conclusions: LoopPointConclusion[] = [];
  for (const point of loop.points) {
    const input = byPoint.get(point.id);
    if (input === undefined) {
      diagnostics.push(loopDiag('LOOP-E003', `dòng ${loop.tag}: thiếu giá trị đo điểm ${point.label}`));
      continue;
    }
    if (input.provenance === 'live-tag') {
      if (input.sourceRef !== loop.tag) {
        diagnostics.push(
          loopDiag('LOOP-E003', `dòng ${loop.tag} điểm ${point.label}: provenance live-tag cần sourceRef đúng tag '${loop.tag}'`),
        );
      }
      if (input.capturedAt === undefined || !isIsoTimestamp(input.capturedAt)) {
        diagnostics.push(
          loopDiag('LOOP-E003', `dòng ${loop.tag} điểm ${point.label}: provenance live-tag cần capturedAt ISO hợp lệ`),
        );
      }
    }
    if (input.provenance === 'imported' && (input.sourceRef ?? '').trim() === '') {
      diagnostics.push(
        loopDiag('LOOP-E003', `dòng ${loop.tag} điểm ${point.label}: provenance imported cần sourceRef nguồn import`),
      );
    }
    const analog = loop.signalKind === 'AI' || loop.signalKind === 'AO';
    if (analog) {
      if (typeof input.measured !== 'number' || !Number.isFinite(input.measured)) {
        diagnostics.push(
          loopDiag('LOOP-E003', `dòng ${loop.tag} điểm ${point.label}: giá trị đo analog phải là số hữu hạn (NaN/inf bị chặn)`),
        );
        continue;
      }
      if (input.unit !== point.unit) {
        diagnostics.push(
          loopDiag(
            'LOOP-E003',
            `dòng ${loop.tag} điểm ${point.label}: đơn vị đo '${input.unit ?? '(thiếu)'}' khác kỳ vọng '${point.unit ?? '(không đơn vị)'}'`,
          ),
        );
        continue;
      }
      if (
        loop.scaling === undefined || !scalingValid(loop.scaling) ||
        typeof point.expectedHmi !== 'number' || !Number.isFinite(point.expectedHmi) ||
        loop.tolerancePctSpan === undefined || !Number.isFinite(loop.tolerancePctSpan)
      ) {
        diagnostics.push(
          loopDiag('LOOP-E003', `dòng ${loop.tag} điểm ${point.label}: scaling/kỳ vọng/dung sai không nhất quán — sinh lại checklist, không kết luận`),
        );
        continue;
      }
      const scaling = loop.scaling;
      const span = Math.abs(scaling.engMax - scaling.engMin);
      const toleranceAbs = (loop.tolerancePctSpan / 100) * span;
      const expected = point.expectedHmi;
      const deviation = Math.abs(input.measured - expected);
      conclusions.push({
        pointId: point.id,
        label: point.label,
        expectedPlc: point.expectedPlc,
        expectedHmi: point.expectedHmi,
        expectedRaw: point.expectedRaw ?? null,
        measured: input.measured,
        ...(point.unit !== undefined ? { unit: point.unit } : {}),
        deviation,
        toleranceAbs,
        status: deviation <= toleranceAbs + 1e-9 * Math.max(1, toleranceAbs) ? 'pass' : 'fail',
        provenance: input.provenance,
        ...(input.sourceRef !== undefined ? { sourceRef: input.sourceRef } : {}),
        ...(input.capturedAt !== undefined ? { capturedAt: input.capturedAt } : {}),
        ...(input.runId !== undefined ? { runId: input.runId } : {}),
      });
    } else {
      if (typeof input.measured !== 'boolean' || typeof point.expectedPlc !== 'boolean' || input.unit !== undefined) {
        diagnostics.push(
          loopDiag('LOOP-E003', `dòng ${loop.tag} điểm ${point.label}: giá trị đo DI/DO phải là boolean OFF/ON không đơn vị, kỳ vọng phải là boolean`),
        );
        continue;
      }
      conclusions.push({
        pointId: point.id,
        label: point.label,
        expectedPlc: point.expectedPlc,
        expectedHmi: point.expectedHmi,
        expectedRaw: null,
        measured: input.measured,
        status: input.measured === point.expectedPlc ? 'pass' : 'fail',
        provenance: input.provenance,
        ...(input.sourceRef !== undefined ? { sourceRef: input.sourceRef } : {}),
        ...(input.capturedAt !== undefined ? { capturedAt: input.capturedAt } : {}),
        ...(input.runId !== undefined ? { runId: input.runId } : {}),
      });
    }
  }
  if (diagnostics.length > 0) return { points: [], diagnostics };
  return {
    status: conclusions.every((c) => c.status === 'pass') ? 'pass' : 'fail',
    points: conclusions,
    diagnostics,
  };
}
