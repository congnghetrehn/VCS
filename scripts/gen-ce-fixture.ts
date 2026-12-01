// Sinh fixture C&E tổng hợp (M3 §7, P3.5) — dùng làm ground truth cho
// import C&E (parser/validate/diff/commit/CLI).
// Chạy: `pnpm gen:ce-fixture` (ghi fixtures/ce-matrix-synth/...) hoặc
// `pnpm gen:ce-fixture --out <dir>`.
// Hàm thuần `buildExpectedCeMatrix()` là nguồn sự thật cho test: ma trận
// kỳ vọng được TÍNH TAY từ dữ liệu dưới đây (không qua parser — tránh
// vòng tròn); test đối chiếu parser với file đã commit.
// Tính định (OQ-330): cùng nội dung parse được (không so byte XLSX, vì
// ExcelJS zip có thể nhúng timestamp); YAML normalized so byte.
//
// Bố cục file chính (sheet "C&E", theo §12.2 demo matrix):
// - Dòng 1: tiêu đề (gộp A1:N1); dòng 2–3: phụ đề; dòng 4: trống.
// - Dòng 5: header equipment (F..N); dòng 6: header action + tên cột cause.
// - Dòng 7–20: 14 cause (CE-001..CE-014); cột E là cột đệm trống.
// - 9 effect: F=AF01 stop, G=CR01 stop, H=BC01 stop, I=BC02 stop,
//   J=BC03 stop, K=OP01 stop, L=FN01 stop, M=CR01 inhibit, N=BC99 stop
//   (BC99 không tồn tại → CE-W002 + CE-W003).
// - Tổng 39 cell; diagnostics kỳ vọng: CE-W001×1, CE-W002×1, CE-W003×1,
//   CE-W004×1, CE-W005×1, 0 lỗi.
// File lỗi (CE_matrix_errors.xlsx): 3 lỗi (CE-E001/E003/E004) + 6 cảnh báo
// (CE-W001×2, CE-W002, CE-W003, CE-W005, CE-W006) + 1 info (CE-I001 cột
// trống G) — xem EXPECTED_ERRORS_DIAGNOSTICS. (Ghi chú: plan §36 ghi
// "4 lỗi + 3 cảnh báo" là đếm nhầm — đếm lại theo từng dòng trong file
// này + luật validate (cause mồ côi do ô lỗi → CE-W001; cột trống giữa
// 2 cột effect → CE-I001): 3 lỗi + 6 cảnh báo + 1 info.)

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ExcelJS from 'exceljs';
import {
  applyCeCommit,
  diffCeMatrices,
  serializeCeMatrix,
  type CeAction,
  type CeAnalogOp,
  type CeMatrix,
} from '@vcs/testing';

/** Đường dẫn file XLSX chính (repo-relative) — dùng cho `src.file` trong
 *  ground truth (parser lấy đúng đường dẫn được truyền vào). */
export const FIXTURE_XLSX_REL = 'fixtures/ce-matrix-synth/io/CE_matrix.xlsx';

/** Một cause trong fixture: dữ liệu gốc trong file + giá trị kỳ vọng
 *  (tính tay theo §7.3/§7.4 + B15/B19). */
export interface FixtureCauseSpec {
  /** Số thứ tự trong file (cột A — số nguyên, XLSX) / chuỗi (CSV). */
  no: number;
  tag: string | null;
  description: string;
  /** Chuỗi condition trong file. */
  conditionRaw: string;
  /** Condition đã cấu trúc kỳ vọng. */
  condition: { kind: 'analog' | 'state'; op?: CeAnalogOp; value?: number; unit?: string; state?: string };
  /** equipmentId kỳ vọng (undefined khi tag lạ/không có tag). */
  equipmentId?: string;
  /** Role kỳ vọng. */
  role?: string;
  /** Confidence kỳ vọng (B19). */
  confidence: number;
  /** Reasons kỳ vọng. */
  reasons: string[];
  /** Cell: effect (E-01..E-09) → nội dung ô gốc. */
  cells: Record<string, string>;
}

/** Một effect trong fixture. */
export interface FixtureEffectSpec {
  id: string;
  /** Equipment trong header dòng 5 (null = không có — không dùng ở fixture chính). */
  equipment: string;
  /** Từ header action dòng 6. */
  actionWord: string;
  verb: CeAction;
  /** Confidence kỳ vọng (1.0 khi equipment tồn tại, 0 khi lạ). */
  confidence: number;
}

export const FIXTURE_EFFECTS: readonly FixtureEffectSpec[] = [
  { id: 'E-01', equipment: 'AF01', actionWord: 'Stop', verb: 'stop', confidence: 1 },
  { id: 'E-02', equipment: 'CR01', actionWord: 'Stop', verb: 'stop', confidence: 1 },
  { id: 'E-03', equipment: 'BC01', actionWord: 'Stop', verb: 'stop', confidence: 1 },
  { id: 'E-04', equipment: 'BC02', actionWord: 'Stop', verb: 'stop', confidence: 1 },
  { id: 'E-05', equipment: 'BC03', actionWord: 'Stop', verb: 'stop', confidence: 1 },
  { id: 'E-06', equipment: 'OP01', actionWord: 'Stop', verb: 'stop', confidence: 1 },
  { id: 'E-07', equipment: 'FN01', actionWord: 'Stop', verb: 'stop', confidence: 1 },
  { id: 'E-08', equipment: 'CR01', actionWord: 'Inhibit', verb: 'inhibit', confidence: 1 },
  { id: 'E-09', equipment: 'BC99', actionWord: 'Stop', verb: 'stop', confidence: 0 },
];

export const FIXTURE_CAUSES: readonly FixtureCauseSpec[] = [
  {
    no: 1, tag: 'PS01', description: 'PS low', conditionRaw: 'low',
    condition: { kind: 'state', state: 'low' }, equipmentId: 'PS01', role: 'di',
    confidence: 1, reasons: ['tag khớp tags.yaml', "condition keyword 'low'"],
    cells: { 'E-01': '●5', 'E-02': '●5' },
  },
  {
    no: 2, tag: 'CT01', description: 'CT high', conditionRaw: '> 110%',
    condition: { kind: 'analog', op: '>', value: 110, unit: '%' }, equipmentId: 'CT01', role: 'raw',
    confidence: 1, reasons: ['tag khớp tags.yaml', "condition so sánh '> 110%'"],
    cells: { 'E-01': '●10', 'E-02': '●10' },
  },
  {
    no: 3, tag: 'TT01', description: 'TT high', conditionRaw: '> 95 °C',
    condition: { kind: 'analog', op: '>', value: 95, unit: '°C' }, equipmentId: 'TT01', role: 'raw',
    confidence: 1, reasons: ['tag khớp tags.yaml', "condition so sánh '> 95 °C'"],
    cells: { 'E-01': '●5', 'E-02': '●5' },
  },
  {
    no: 4, tag: 'BC01', description: 'BC01 low speed', conditionRaw: 'low',
    condition: { kind: 'state', state: 'low' }, equipmentId: 'BC01', role: 'zeroSpeed',
    confidence: 1, reasons: ['tag khớp tags.yaml', "condition keyword 'low'"],
    cells: { 'E-01': '●10', 'E-02': '●10', 'E-03': '●10' },
  },
  {
    no: 5, tag: 'ESTOP_OK', description: 'E-Stop', conditionRaw: '0',
    condition: { kind: 'state', state: 'false' },
    confidence: 1, reasons: ['tag khớp tags.yaml', "condition keyword '0'"],
    cells: { 'E-01': '●', 'E-02': '●', 'E-03': '●', 'E-04': '●', 'E-05': '●', 'E-06': '●', 'E-07': '●' },
  },
  {
    no: 6, tag: 'AF01', description: 'AF01 fault', conditionRaw: 'fault',
    condition: { kind: 'state', state: 'fault' }, equipmentId: 'AF01', role: 'vfdFaultOk',
    confidence: 1, reasons: ['tag khớp tags.yaml', "condition keyword 'fault'"],
    cells: { 'E-01': 'T' },
  },
  {
    no: 7, tag: 'BC03', description: 'BC03 pull cord', conditionRaw: 'pressed',
    condition: { kind: 'state', state: 'active' }, equipmentId: 'BC03', role: 'pullCord',
    confidence: 1, reasons: ['tag khớp tags.yaml', "condition keyword 'pressed'"],
    cells: { 'E-01': '●', 'E-02': '●', 'E-03': '●', 'E-04': '●', 'E-05': '●' },
  },
  {
    no: 8, tag: 'OP01', description: 'OP01 lost feedback', conditionRaw: 'mất feedback',
    condition: { kind: 'state', state: 'lostFeedback' }, equipmentId: 'OP01', role: 'runFb',
    confidence: 1, reasons: ['tag khớp tags.yaml', "condition keyword 'mất feedback'"],
    cells: { 'E-01': '●', 'E-02': '●', 'E-06': 'T' },
  },
  {
    no: 9, tag: 'LSH01', description: 'LSH01 high', conditionRaw: 'high',
    condition: { kind: 'state', state: 'active' }, equipmentId: 'LSH01', role: 'di',
    confidence: 1, reasons: ['tag khớp tags.yaml', "condition keyword 'high'"],
    cells: { 'E-01': '●', 'E-02': '5s' },
  },
  {
    no: 10, tag: 'LSHH01', description: 'LSHH01 high', conditionRaw: 'high',
    condition: { kind: 'state', state: 'active' }, equipmentId: 'LSHH01', role: 'di',
    confidence: 1, reasons: ['tag khớp tags.yaml', "condition keyword 'high'"],
    cells: { 'E-01': '●', 'E-02': '●', 'E-03': '●', 'E-04': '●', 'E-05': '●' },
  },
  {
    no: 11, tag: 'FN01', description: 'FN01 overload', conditionRaw: 'overload',
    condition: { kind: 'state', state: 'fault' }, equipmentId: 'FN01', role: 'overloadOk',
    confidence: 1, reasons: ['tag khớp tags.yaml', "condition keyword 'overload'"],
    cells: { 'E-01': '●', 'E-02': '●', 'E-07': 'T' },
  },
  {
    no: 12, tag: 'OP01', description: 'OP01 overload', conditionRaw: 'overload',
    condition: { kind: 'state', state: 'fault' }, equipmentId: 'OP01', role: 'runFb',
    confidence: 1, reasons: ['tag khớp tags.yaml', "condition keyword 'overload'"],
    cells: { 'E-01': '●', 'E-02': '●', 'E-06': 'T' },
  },
  {
    no: 13, tag: 'PS01', description: 'PS low', conditionRaw: 'low',
    condition: { kind: 'state', state: 'low' }, equipmentId: 'PS01', role: 'di',
    confidence: 1, reasons: ['tag khớp tags.yaml', "condition keyword 'low'"],
    cells: { 'E-08': 'I' },
  },
  {
    no: 14, tag: 'UNKNOWN_TAG', description: 'Unknown', conditionRaw: 'low',
    condition: { kind: 'state', state: 'low' },
    confidence: 0.5, reasons: ['tag không có trong tags.yaml', "condition keyword 'low'"],
    cells: {},
  },
];

/** Số cell kỳ vọng (tính tay: 2+2+2+3+7+1+5+3+2+5+3+3+1+0 = 39). */
export const EXPECTED_CELL_COUNT = 39;

/** Diagnostics kỳ vọng của file chính (đã sort theo file → dòng → cột → mã). */
export interface ExpectedDiagnostic {
  code: string;
  severity: 'error' | 'warning' | 'info';
  line: number;
  col: number;
}

export const EXPECTED_DIAGNOSTICS: readonly ExpectedDiagnostic[] = [
  { code: 'CE-W002', severity: 'warning', line: 5, col: 14 },
  { code: 'CE-W003', severity: 'warning', line: 5, col: 14 },
  { code: 'CE-W004', severity: 'warning', line: 15, col: 7 },
  { code: 'CE-W001', severity: 'warning', line: 20, col: 2 },
  { code: 'CE-W005', severity: 'warning', line: 20, col: 2 },
];

/** Diagnostics kỳ vọng của file lỗi (3 lỗi + 6 cảnh báo + 1 info). */
export const EXPECTED_ERRORS_DIAGNOSTICS: readonly ExpectedDiagnostic[] = [
  { code: 'CE-I001', severity: 'info', line: 5, col: 7 },
  { code: 'CE-W002', severity: 'warning', line: 5, col: 8 },
  { code: 'CE-W003', severity: 'warning', line: 5, col: 8 },
  { code: 'CE-E001', severity: 'error', line: 8, col: 2 },
  { code: 'CE-W001', severity: 'warning', line: 9, col: 2 },
  { code: 'CE-W005', severity: 'warning', line: 9, col: 2 },
  { code: 'CE-E003', severity: 'error', line: 9, col: 6 },
  { code: 'CE-W001', severity: 'warning', line: 10, col: 2 },
  { code: 'CE-E004', severity: 'error', line: 10, col: 6 },
  { code: 'CE-W006', severity: 'warning', line: 11, col: 6 },
];

/** Delay (ms) kỳ vọng cho từng symbol trong fixture (tính tay). */
export function cellDelayMs(symbol: string): number | undefined {
  const m = /^[^0-9]*(\d+(?:[.,]\d+)?)\s*(ms|s|sec|m|min)?$/i.exec(symbol);
  if (m === null || m[1] === undefined) return undefined;
  const n = Number.parseFloat(m[1].replace(',', '.'));
  const unit = (m[2] ?? '').toLowerCase();
  if (unit === 'ms') return Math.round(n);
  if (unit === 'm' || unit === 'min') return Math.round(n * 60000);
  return Math.round(n * 1000);
}

export function cellAction(symbol: string): CeAction {
  if (symbol.startsWith('T')) return 'trip';
  if (symbol.startsWith('I')) return 'inhibit';
  return 'stop';
}

/** Ma trận kỳ vọng — tính tay từ FIXTURE_CAUSES/FIXTURE_EFFECTS (KHÔNG qua
 *  parser). `xlsxRel` là đường dẫn file dùng cho `src.file`. */
export function buildExpectedCeMatrix(xlsxRel: string = FIXTURE_XLSX_REL): CeMatrix {
  const causes: CeMatrix['causes'] = FIXTURE_CAUSES.map((spec, i) => {
    const line = 7 + i;
    const id = `CE-${String(spec.no).padStart(3, '0')}`;
    const cause: CeMatrix['causes'][number] = {
      id,
      description: spec.description,
      condition: { ...spec.condition },
      confidence: spec.confidence,
      reasons: [...spec.reasons],
      src: { file: xlsxRel, line, col: 2 },
    };
    if (spec.tag !== null) cause.tag = spec.tag;
    if (spec.equipmentId !== undefined) cause.equipmentId = spec.equipmentId;
    if (spec.role !== undefined) cause.role = spec.role;
    return cause;
  });
  const effects: CeMatrix['effects'] = FIXTURE_EFFECTS.map((spec, j) => {
    const col = 6 + j;
    const verbLabel = spec.verb.charAt(0).toUpperCase() + spec.verb.slice(1);
    const effect: CeMatrix['effects'][number] = {
      id: spec.id,
      verb: spec.verb,
      // Equipment giữ nguyên giá trị trong header kể cả khi lạ (BC99) —
      // parser giữ + CE-W002, confidence 0 (không bỏ dữ liệu người dùng).
      equipmentId: spec.equipment,
      description: `${verbLabel} ${spec.equipment}`,
      confidence: spec.confidence,
      reasons: ['header 2 hàng'],
      src: { file: xlsxRel, line: 5, col },
    };
    return effect;
  });
  const cells: CeMatrix['cells'] = [];
  FIXTURE_CAUSES.forEach((spec, i) => {
    const causeId = `CE-${String(spec.no).padStart(3, '0')}`;
    for (const [effectId, symbol] of Object.entries(spec.cells)) {
      const j = FIXTURE_EFFECTS.findIndex((e) => e.id === effectId);
      const delayMs = cellDelayMs(symbol);
      const cell: CeMatrix['cells'][number] = {
        cause: causeId,
        effect: effectId,
        action: cellAction(symbol),
        symbol,
        src: { file: xlsxRel, line: 7 + i, col: 6 + j },
      };
      if (delayMs !== undefined) cell.delayMs = delayMs;
      cells.push(cell);
    }
  });
  cells.sort((a, b) => (a.cause < b.cause ? -1 : a.cause > b.cause ? 1 : a.effect < b.effect ? -1 : 1));
  return { causes, effects, cells };
}

// --- Nội dung file project ---

const PROJECT_YAML = `# vcs.project.yaml — fixtures/ce-matrix-synth (M3 §7, P3.5).
# Project tối thiểu cho fixture C&E: controller loopback + tags/equipment
# của dây chuyền nghiền (theo §12.2 demo matrix).
schemaVersion: 1
name: CE Matrix Synth
language: vi
seed: 1
simulation: { stepMs: 10, plcScanMs: 10 }
controllers:
  - id: PLC1
    mode: builtin
    vendor: demo
    model: loopback
    config:
      loopback: [ { in: ESTOP_OK, out: AF01 } ]
`;

const TAGS_YAML = `# tags/tags.yaml — fixtures/ce-matrix-synth (M3 §7, P3.5).
tags:
  - name: PS01
    type: Bool
    area: I
    address: "%I0.0"
    controller: PLC1
    equipment: PS01
    role: di
    signal: { kind: DI }
  - name: CT01
    type: Int
    area: I
    address: "%IW2"
    controller: PLC1
    equipment: CT01
    role: raw
    signal:
      kind: AI
      scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 200, unit: A }
  - name: TT01
    type: Int
    area: I
    address: "%IW4"
    controller: PLC1
    equipment: TT01
    role: raw
    signal:
      kind: AI
      scaling: { rawMin: 0, rawMax: 27648, engMin: 0, engMax: 150, unit: °C }
  - name: BC01
    type: Bool
    area: I
    address: "%I0.1"
    controller: PLC1
    equipment: BC01
    role: zeroSpeed
    signal: { kind: DI }
  - name: BC03
    type: Bool
    area: I
    address: "%I0.2"
    controller: PLC1
    equipment: BC03
    role: pullCord
    signal: { kind: DI }
  - name: ESTOP_OK
    type: Bool
    area: I
    address: "%I0.3"
    controller: PLC1
    signal: { kind: DI }
  - name: AF01
    type: Bool
    area: I
    address: "%I0.4"
    controller: PLC1
    equipment: AF01
    role: vfdFaultOk
    signal: { kind: DI }
  - name: OP01
    type: Bool
    area: I
    address: "%I0.5"
    controller: PLC1
    equipment: OP01
    role: runFb
    signal: { kind: DI }
  - name: LSH01
    type: Bool
    area: I
    address: "%I0.6"
    controller: PLC1
    equipment: LSH01
    role: di
    signal: { kind: DI }
  - name: LSHH01
    type: Bool
    area: I
    address: "%I0.7"
    controller: PLC1
    equipment: LSHH01
    role: di
    signal: { kind: DI }
  - name: FN01
    type: Bool
    area: I
    address: "%I1.0"
    controller: PLC1
    equipment: FN01
    role: overloadOk
    signal: { kind: DI }
  # Tag lệnh START_/STOP_/RESET_ (M3 §12.2, P3.6): virtual input, không gán
  # thiết bị — bindings start/stop/reset pulse cần tag tồn tại (TS-E001).
  # Địa chỉ %I1.1…%I3.5 (không trùng tag trên).
  - name: START_AF01
    type: Bool
    area: I
    address: "%I1.1"
    controller: PLC1
    signal: { kind: DI }
  - name: STOP_AF01
    type: Bool
    area: I
    address: "%I1.2"
    controller: PLC1
    signal: { kind: DI }
  - name: RESET_AF01
    type: Bool
    area: I
    address: "%I1.3"
    controller: PLC1
    signal: { kind: DI }
  - name: START_CR01
    type: Bool
    area: I
    address: "%I1.4"
    controller: PLC1
    signal: { kind: DI }
  - name: STOP_CR01
    type: Bool
    area: I
    address: "%I1.5"
    controller: PLC1
    signal: { kind: DI }
  - name: RESET_CR01
    type: Bool
    area: I
    address: "%I1.6"
    controller: PLC1
    signal: { kind: DI }
  - name: START_OP01
    type: Bool
    area: I
    address: "%I1.7"
    controller: PLC1
    signal: { kind: DI }
  - name: STOP_OP01
    type: Bool
    area: I
    address: "%I2.0"
    controller: PLC1
    signal: { kind: DI }
  - name: RESET_OP01
    type: Bool
    area: I
    address: "%I2.1"
    controller: PLC1
    signal: { kind: DI }
  - name: START_FN01
    type: Bool
    area: I
    address: "%I2.2"
    controller: PLC1
    signal: { kind: DI }
  - name: STOP_FN01
    type: Bool
    area: I
    address: "%I2.3"
    controller: PLC1
    signal: { kind: DI }
  - name: RESET_FN01
    type: Bool
    area: I
    address: "%I2.4"
    controller: PLC1
    signal: { kind: DI }
  - name: START_BC01
    type: Bool
    area: I
    address: "%I2.5"
    controller: PLC1
    signal: { kind: DI }
  - name: STOP_BC01
    type: Bool
    area: I
    address: "%I2.6"
    controller: PLC1
    signal: { kind: DI }
  - name: RESET_BC01
    type: Bool
    area: I
    address: "%I2.7"
    controller: PLC1
    signal: { kind: DI }
  - name: START_BC02
    type: Bool
    area: I
    address: "%I3.0"
    controller: PLC1
    signal: { kind: DI }
  - name: STOP_BC02
    type: Bool
    area: I
    address: "%I3.1"
    controller: PLC1
    signal: { kind: DI }
  - name: RESET_BC02
    type: Bool
    area: I
    address: "%I3.2"
    controller: PLC1
    signal: { kind: DI }
  - name: START_BC03
    type: Bool
    area: I
    address: "%I3.3"
    controller: PLC1
    signal: { kind: DI }
  - name: STOP_BC03
    type: Bool
    area: I
    address: "%I3.4"
    controller: PLC1
    signal: { kind: DI }
  - name: RESET_BC03
    type: Bool
    area: I
    address: "%I3.5"
    controller: PLC1
    signal: { kind: DI }
`;

const EQUIPMENT_YAML = `# plant/equipment.yaml — fixtures/ce-matrix-synth (M3 §7, P3.5; P3.6 thêm kind).
# switch_di bắt buộc có params.kind (OQ-287) thì project mới load được plant.
- id: PS01
  model: switch_di
  controller: PLC1
  params: { kind: level_low }
  signals: { di: PS01 }
- id: AF01
  model: motor_vfd
  controller: PLC1
  signals: { vfdFaultOk: AF01 }
- id: CR01
  model: motor_dol
  controller: PLC1
  signals: {}
- id: BC01
  model: conveyor_simple
  controller: PLC1
  signals: { zeroSpeed: BC01 }
- id: BC02
  model: conveyor_simple
  controller: PLC1
  signals: {}
- id: BC03
  model: conveyor_simple
  controller: PLC1
  signals: { pullCord: BC03 }
- id: OP01
  model: motor_dol
  controller: PLC1
  signals: { runFb: OP01 }
- id: FN01
  model: motor_dol
  controller: PLC1
  signals: { overloadOk: FN01 }
- id: CT01
  model: analog_sensor
  controller: PLC1
  signals: { raw: CT01 }
- id: TT01
  model: analog_sensor
  controller: PLC1
  signals: { raw: TT01 }
- id: LSH01
  model: switch_di
  controller: PLC1
  params: { kind: level_high }
  signals: { di: LSH01 }
- id: LSHH01
  model: switch_di
  controller: PLC1
  params: { kind: level_high }
  signals: { di: LSHH01 }
`;

const CE_PROFILE_YAML = `# io/ce-profile.yaml — fixtures/ce-matrix-synth (M3 §7.2, P3.5).
name: ce-matrix-synth
file: CE_matrix.xlsx
sheet: C&E
orientation: causesInRows
causeColumns:
  id: "No."
  tag: "Tag"
  description: "Cause"
  condition: "Condition"
  delay: null
effectHeaderRows:
  equipment: 5
  action: 6
firstCauseRow: 7
firstEffectColumn: "F"
`;

const CE_PROFILE_TRANSPOSED_YAML = `# io/ce-profile-transposed.yaml — fixtures/ce-matrix-synth (M3 §7.2, P3.5, B27).
# Hướng transposed: cause theo cột, effect theo hàng. Cùng tên trường,
# đổi trục: causeColumns = số hàng, effectHeaderRows = số cột,
# firstCauseRow = cột cause đầu (G), firstEffectColumn = hàng effect đầu (6).
name: ce-matrix-synth-transposed
file: CE_matrix_transposed.xlsx
sheet: C&E
orientation: causesInColumns
causeColumns:
  id: 1
  tag: 2
  description: 3
  condition: 4
  delay: null
effectHeaderRows:
  equipment: 5
  action: 6
firstCauseRow: 7
firstEffectColumn: "F"
`;

const BINDINGS_YAML = `# tests/bindings.yaml — fixtures/ce-matrix-synth (M3 §8, P3.6).
# Bindings tay cho ma trận tổng hợp (theo Bảng 1 plan P3.6):
# global.setup đóng permissive ESTOP_OK; startOrder theo thứ tự cột effect
# đảo (FN01 trước, AF01 cuối); mỗi motor/conveyor có start/stop/reset
# pulse 200ms theo quy ước tag lệnh M3 §12.2; CR01 có permissive OP01.
global:
  setup:
    - set: { ESTOP_OK: true }
  startOrder: [FN01, OP01, BC03, BC02, BC01, CR01, AF01]
  defaults:
    responseWindowMs: 2000
    toleranceMs: 500
    negativeChecks: scoped
    startTimeout: 15s
equipment:
  AF01:
    start: { pulse: { tag: START_AF01, ms: 200 } }
    stop: { pulse: { tag: STOP_AF01, ms: 200 } }
    reset: { pulse: { tag: RESET_AF01, ms: 200 } }
  CR01:
    start: { pulse: { tag: START_CR01, ms: 200 } }
    stop: { pulse: { tag: STOP_CR01, ms: 200 } }
    reset: { pulse: { tag: RESET_CR01, ms: 200 } }
    permissives:
      - { tag: OP01, blockedValue: false }
  OP01:
    start: { pulse: { tag: START_OP01, ms: 200 } }
    stop: { pulse: { tag: STOP_OP01, ms: 200 } }
    reset: { pulse: { tag: RESET_OP01, ms: 200 } }
  FN01:
    start: { pulse: { tag: START_FN01, ms: 200 } }
    stop: { pulse: { tag: STOP_FN01, ms: 200 } }
    reset: { pulse: { tag: RESET_FN01, ms: 200 } }
  BC01:
    start: { pulse: { tag: START_BC01, ms: 200 } }
    stop: { pulse: { tag: STOP_BC01, ms: 200 } }
    reset: { pulse: { tag: RESET_BC01, ms: 200 } }
  BC02:
    start: { pulse: { tag: START_BC02, ms: 200 } }
    stop: { pulse: { tag: STOP_BC02, ms: 200 } }
    reset: { pulse: { tag: RESET_BC02, ms: 200 } }
  BC03:
    start: { pulse: { tag: START_BC03, ms: 200 } }
    stop: { pulse: { tag: STOP_BC03, ms: 200 } }
    reset: { pulse: { tag: RESET_BC03, ms: 200 } }
`;

const BINDINGS_EXPECTED_YAML = `# tests/bindings.expected.yaml — fixtures/ce-matrix-synth (M3 §8, P3.6).
# Ground truth cho \`vcs ce suggest-bindings --check\` (TC-P36-2, ngưỡng 85%).
# TÍNH TAY từ Bảng 1 plan P3.6 + luật §8.2 — không sinh từ output resolver.
# Đếm so khớp (compareBindingsToExpected): 14 cause + 7 effect có observe
# + 7 equipment × 3 action = 42 trường.
# E-08 inhibit là 'blocked' (không có observe trong Bindings) và E-09 BC99
# không tồn tại → cả hai vắng mặt (compare bỏ qua effect không observe).
# CE-005 (ESTOP_OK thiếu polarity) và CE-014 (tag lạ) có mặt nhưng KHÔNG có
# stimulus (UNBOUND) — để --check bắt được nếu resolver bind nhầm.
equipment:
  AF01:
    start: { pulse: { tag: START_AF01, ms: 200 } }
    stop: { pulse: { tag: STOP_AF01, ms: 200 } }
    reset: { pulse: { tag: RESET_AF01, ms: 200 } }
    provenance: suggested
  CR01:
    start: { pulse: { tag: START_CR01, ms: 200 } }
    stop: { pulse: { tag: STOP_CR01, ms: 200 } }
    reset: { pulse: { tag: RESET_CR01, ms: 200 } }
    provenance: suggested
  OP01:
    start: { pulse: { tag: START_OP01, ms: 200 } }
    stop: { pulse: { tag: STOP_OP01, ms: 200 } }
    reset: { pulse: { tag: RESET_OP01, ms: 200 } }
    provenance: suggested
  FN01:
    start: { pulse: { tag: START_FN01, ms: 200 } }
    stop: { pulse: { tag: STOP_FN01, ms: 200 } }
    reset: { pulse: { tag: RESET_FN01, ms: 200 } }
    provenance: suggested
  BC01:
    start: { pulse: { tag: START_BC01, ms: 200 } }
    stop: { pulse: { tag: STOP_BC01, ms: 200 } }
    reset: { pulse: { tag: RESET_BC01, ms: 200 } }
    provenance: suggested
  BC02:
    start: { pulse: { tag: START_BC02, ms: 200 } }
    stop: { pulse: { tag: STOP_BC02, ms: 200 } }
    reset: { pulse: { tag: RESET_BC02, ms: 200 } }
    provenance: suggested
  BC03:
    start: { pulse: { tag: START_BC03, ms: 200 } }
    stop: { pulse: { tag: STOP_BC03, ms: 200 } }
    reset: { pulse: { tag: RESET_BC03, ms: 200 } }
    provenance: suggested
causes:
  CE-001:
    stimulus:
      - source: { equipment: PS01, value: true }
    provenance: suggested
  CE-002:
    stimulus:
      - source: { equipment: CT01, value: 114 }
    provenance: suggested
  CE-003:
    stimulus:
      - source: { equipment: TT01, value: 98 }
    provenance: suggested
  CE-004:
    stimulus:
      - inject: { equipment: BC01, fault: beltSlip }
    provenance: suggested
  CE-005: {}
  CE-006:
    stimulus:
      - inject: { equipment: AF01, fault: vfdTrip }
    provenance: suggested
  CE-007:
    stimulus:
      - inject: { equipment: BC03, fault: pullCordTrip }
    provenance: suggested
  CE-008:
    stimulus:
      - inject: { equipment: OP01, preset: noRunFeedback }
    provenance: suggested
  CE-009:
    stimulus:
      - source: { equipment: LSH01, value: true }
    provenance: suggested
  CE-010:
    stimulus:
      - source: { equipment: LSHH01, value: true }
    provenance: suggested
  CE-011:
    stimulus:
      - inject: { equipment: FN01, fault: overload }
    provenance: suggested
  CE-012:
    stimulus:
      - inject: { equipment: OP01, fault: overload }
    provenance: suggested
  CE-013:
    stimulus:
      - source: { equipment: PS01, value: true }
    provenance: suggested
  CE-014: {}
effects:
  E-01:
    observe: $AF01.runCmd == false
    provenance: suggested
  E-02:
    observe: $CR01.runCmd == false
    provenance: suggested
  E-03:
    observe: $BC01.runCmd == false
    provenance: suggested
  E-04:
    observe: $BC02.runCmd == false
    provenance: suggested
  E-05:
    observe: $BC03.runCmd == false
    provenance: suggested
  E-06:
    observe: $OP01.runCmd == false
    provenance: suggested
  E-07:
    observe: $FN01.runCmd == false
    provenance: suggested
`;

const MOTOR_GOLDEN_BINDINGS_YAML = `# tests/motor-golden/bindings.yaml — fixtures/ce-matrix-synth (M3 §9.5, P3.6).
# Bindings cho M01 theo Bảng 4 plan P3.6, map sang tag testkit
# (examples/motor-interlock + makeMotorInterlockSim).
# LỆCH Bảng 4: global.setup KHÔNG set OVL_OK — OVL_OK là tag plant-owned
# (motor_dol overloadOk), set từ test → TS-E010 (phát hiện bằng test live
# P3.6); plant mặc định OVL_OK true khi không fault.
global:
  setup:
    - set: { STOP_OK: true, PERM: true }
  defaults:
    responseWindowMs: 2000
    toleranceMs: 500
    negativeChecks: scoped
    startTimeout: 15s
equipment:
  M01:
    start: { pulse: { tag: START_PB, ms: 200 } }
    stop: { set: { STOP_OK: false } }
    reset: { pulse: { tag: RESET_PB, ms: 200 } }
    runningExpr: $M01.runFb == true
    stoppedExpr: $M01.runCmd == false
    faultTag: FAULT_LAMP
    feedbackTimeoutMs: 3000
    permissives:
      - { tag: STOP_OK, blockedValue: false }
      - { tag: PERM, blockedValue: false }
`;

// --- Ghi file ---

/** Một ô trong lưới XLSX/CSV (null = trống). */
type GridCell = string | number | null;

/** Lưới chính (14 dòng × 14 cột A..N) — hàng 0 = dòng Excel 1. */
function buildMainGrid(): GridCell[][] {
  const cols = 14;
  const rows: GridCell[][] = [];
  const emptyRow = (): GridCell[] => Array.from({ length: cols }, () => null);
  rows.push(['C&E Matrix — Crushing Line', ...Array.from({ length: cols - 1 }, () => null)]);
  rows.push(['Project: VCS Demo Plant', ...Array.from({ length: cols - 1 }, () => null)]);
  rows.push(['Revision: 1 | Date: 2026-11-30', ...Array.from({ length: cols - 1 }, () => null)]);
  rows.push(emptyRow());
  const equipRow = emptyRow();
  FIXTURE_EFFECTS.forEach((e, j) => {
    equipRow[5 + j] = e.equipment;
  });
  rows.push(equipRow);
  const actionRow = emptyRow();
  actionRow[0] = 'No.';
  actionRow[1] = 'Tag';
  actionRow[2] = 'Cause';
  actionRow[3] = 'Condition';
  FIXTURE_EFFECTS.forEach((e, j) => {
    actionRow[5 + j] = e.actionWord;
  });
  rows.push(actionRow);
  FIXTURE_CAUSES.forEach((spec) => {
    const row = emptyRow();
    row[0] = spec.no;
    row[1] = spec.tag;
    row[2] = spec.description;
    row[3] = spec.conditionRaw;
    for (const [effectId, symbol] of Object.entries(spec.cells)) {
      const j = FIXTURE_EFFECTS.findIndex((e) => e.id === effectId);
      row[5 + j] = symbol;
    }
    rows.push(row);
  });
  return rows;
}

/** Lưới transposed: hàng 1–4 = thuộc tính cause (nhãn ở cột A),
 *  cột E = equipment header, cột F = action header, cột G..T = cause,
 *  hàng 6–14 = effect. */
function buildTransposedGrid(): GridCell[][] {
  const cols = 20; // A..T
  const rows: GridCell[][] = [];
  const emptyRow = (): GridCell[] => Array.from({ length: cols }, () => null);
  // Hàng thuộc tính cause.
  const idRow = emptyRow();
  const tagRow = emptyRow();
  const descRow = emptyRow();
  const condRow = emptyRow();
  idRow[0] = 'No.';
  tagRow[0] = 'Tag';
  descRow[0] = 'Cause';
  condRow[0] = 'Condition';
  FIXTURE_CAUSES.forEach((spec, i) => {
    idRow[6 + i] = spec.no;
    tagRow[6 + i] = spec.tag;
    descRow[6 + i] = spec.description;
    condRow[6 + i] = spec.conditionRaw;
  });
  rows.push(idRow, tagRow, descRow, condRow);
  rows.push(emptyRow()); // dòng 5 trống
  // Hàng effect 6–14.
  FIXTURE_EFFECTS.forEach((effect) => {
    const row = emptyRow();
    row[4] = effect.equipment;
    row[5] = effect.actionWord;
    FIXTURE_CAUSES.forEach((spec, i) => {
      const symbol = spec.cells[effect.id];
      if (symbol !== undefined) row[6 + i] = symbol;
    });
    rows.push(row);
  });
  return rows;
}

/** Lưới file lỗi: cùng header với file chính, 5 cause (dòng 7–11) + cột H XX99. */
function buildErrorsGrid(): GridCell[][] {
  const cols = 8; // A..H
  const rows: GridCell[][] = [];
  const emptyRow = (): GridCell[] => Array.from({ length: cols }, () => null);
  rows.push(['C&E Matrix — Errors', ...Array.from({ length: cols - 1 }, () => null)]);
  rows.push(emptyRow());
  rows.push(emptyRow());
  rows.push(emptyRow());
  const equipRow = emptyRow();
  equipRow[5] = 'AF01';
  equipRow[7] = 'XX99';
  rows.push(equipRow);
  const actionRow = emptyRow();
  actionRow[0] = 'No.';
  actionRow[1] = 'Tag';
  actionRow[2] = 'Cause';
  actionRow[3] = 'Condition';
  actionRow[5] = 'Stop';
  actionRow[7] = 'Stop';
  rows.push(actionRow);
  const data: [number, string, string, string, string][] = [
    [1, 'PS01', 'PS low', 'low', '●5'],
    [1, 'CT01', 'CT high', '> 110%', '●10'],
    [3, 'NOPE_TAG', 'Unknown', 'low', 'Z'],
    [4, 'TT01', 'TT high', '> 95 °C', 'Xabc'],
    [5, 'LSH01', 'LSH01 high', 'high', '●700s'],
  ];
  for (const [no, tag, desc, cond, symbol] of data) {
    const row = emptyRow();
    row[0] = no;
    row[1] = tag;
    row[2] = desc;
    row[3] = cond;
    row[5] = symbol;
    rows.push(row);
  }
  return rows;
}

function gridToCsv(grid: GridCell[][]): string {
  const esc = (v: GridCell): string => {
    if (v === null) return '';
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return `${grid.map((row) => row.map(esc).join(',')).join('\n')}\n`;
}

async function writeXlsx(path: string, sheetName: string, grid: GridCell[][], merges: string[] = []): Promise<void> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  for (const row of grid) ws.addRow(row);
  for (const m of merges) ws.mergeCells(m);
  await wb.xlsx.writeFile(path);
}

export interface CeFixtureWritten {
  xlsx: string;
  csv: string;
  transposed: string;
  errors: string;
  profile: string;
  profileTransposed: string;
  project: string;
  tags: string;
  equipment: string;
  normalized: string;
  expectedDiagnostics: string;
  expectedErrorsDiagnostics: string;
  /** Bindings tay (Bảng 1 plan P3.6). */
  bindings: string;
  /** Ground truth suggest (TC-P36-2). */
  bindingsExpected: string;
  /** Bindings M01 cho mẫu motor (Bảng 4 plan P3.6). */
  motorGoldenBindings: string;
}

export async function writeCeFixture(outDir: string): Promise<CeFixtureWritten> {
  const ioDir = join(outDir, 'io');
  const testsDir = join(outDir, 'tests');
  await mkdir(ioDir, { recursive: true });
  await mkdir(testsDir, { recursive: true });
  await mkdir(join(outDir, 'tags'), { recursive: true });
  await mkdir(join(outDir, 'plant'), { recursive: true });

  const mainGrid = buildMainGrid();
  const xlsxPath = join(ioDir, 'CE_matrix.xlsx');
  await writeXlsx(xlsxPath, 'C&E', mainGrid, ['A1:N1']);
  const csvPath = join(ioDir, 'CE_matrix.csv');
  await writeFile(csvPath, gridToCsv(mainGrid), 'utf8');
  const transposedPath = join(ioDir, 'CE_matrix_transposed.xlsx');
  await writeXlsx(transposedPath, 'C&E', buildTransposedGrid());
  const errorsPath = join(ioDir, 'CE_matrix_errors.xlsx');
  await writeXlsx(errorsPath, 'C&E', buildErrorsGrid());

  const profilePath = join(ioDir, 'ce-profile.yaml');
  await writeFile(profilePath, CE_PROFILE_YAML, 'utf8');
  const profileTransposedPath = join(ioDir, 'ce-profile-transposed.yaml');
  await writeFile(profileTransposedPath, CE_PROFILE_TRANSPOSED_YAML, 'utf8');

  const projectPath = join(outDir, 'vcs.project.yaml');
  await writeFile(projectPath, PROJECT_YAML, 'utf8');
  const tagsPath = join(outDir, 'tags', 'tags.yaml');
  await writeFile(tagsPath, TAGS_YAML, 'utf8');
  const equipmentPath = join(outDir, 'plant', 'equipment.yaml');
  await writeFile(equipmentPath, EQUIPMENT_YAML, 'utf8');

  // Ground truth: ma trận kỳ vọng (tính tay) → commit từ baseline rỗng →
  // serialize (thứ tự key cố định B26).
  const expected = buildExpectedCeMatrix();
  const diff = diffCeMatrices(null, expected);
  const committed = applyCeCommit(null, diff, expected);
  const normalizedPath = join(testsDir, 'ce-matrix.normalized.yaml');
  await writeFile(normalizedPath, serializeCeMatrix(committed), 'utf8');
  const expectedDiagnosticsPath = join(testsDir, 'ce-matrix.expected-diagnostics.json');
  await writeFile(
    expectedDiagnosticsPath,
    `${JSON.stringify(
      { diagnostics: EXPECTED_DIAGNOSTICS.map((d) => ({ code: d.code, severity: d.severity, line: d.line, col: d.col })) },
      null,
      2,
    )}\n`,
    'utf8',
  );
  const expectedErrorsDiagnosticsPath = join(testsDir, 'ce-matrix-errors.expected-diagnostics.json');
  await writeFile(
    expectedErrorsDiagnosticsPath,
    `${JSON.stringify(
      { diagnostics: EXPECTED_ERRORS_DIAGNOSTICS.map((d) => ({ code: d.code, severity: d.severity, line: d.line, col: d.col })) },
      null,
      2,
    )}\n`,
    'utf8',
  );

  // Bindings P3.6 (tay viết trong file này — không sinh từ resolver).
  const bindingsPath = join(testsDir, 'bindings.yaml');
  await writeFile(bindingsPath, BINDINGS_YAML, 'utf8');
  const bindingsExpectedPath = join(testsDir, 'bindings.expected.yaml');
  await writeFile(bindingsExpectedPath, BINDINGS_EXPECTED_YAML, 'utf8');
  const motorGoldenDir = join(testsDir, 'motor-golden');
  await mkdir(motorGoldenDir, { recursive: true });
  const motorGoldenBindingsPath = join(motorGoldenDir, 'bindings.yaml');
  await writeFile(motorGoldenBindingsPath, MOTOR_GOLDEN_BINDINGS_YAML, 'utf8');
  return {
    xlsx: xlsxPath,
    csv: csvPath,
    transposed: transposedPath,
    errors: errorsPath,
    profile: profilePath,
    profileTransposed: profileTransposedPath,
    project: projectPath,
    tags: tagsPath,
    equipment: equipmentPath,
    normalized: normalizedPath,
    expectedDiagnostics: expectedDiagnosticsPath,
    expectedErrorsDiagnostics: expectedErrorsDiagnosticsPath,
    bindings: bindingsPath,
    bindingsExpected: bindingsExpectedPath,
    motorGoldenBindings: motorGoldenBindingsPath,
  };
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  let outDir = 'fixtures/ce-matrix-synth';
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i] as string;
    if (a === '--out') {
      const v = args[i + 1];
      if (v === undefined) throw new Error('gen-ce-fixture: --out cần giá trị');
      outDir = v;
      i += 1;
    } else {
      throw new Error(`gen-ce-fixture: tham số không nhận dạng được: ${a}`);
    }
  }
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const written = await writeCeFixture(join(root, outDir));
  const expected = buildExpectedCeMatrix();
  process.stdout.write(
    `Đã sinh fixture C&E (${String(expected.causes.length)} cause, ${String(expected.effects.length)} effect, ${String(expected.cells.length)} cell):\n` +
      `  ${written.xlsx}\n  ${written.csv}\n  ${written.transposed}\n  ${written.errors}\n  ${written.normalized}\n  ${written.expectedDiagnostics}\n  ${written.expectedErrorsDiagnostics}\n  ${written.bindings}\n  ${written.bindingsExpected}\n  ${written.motorGoldenBindings}\n`,
  );
  return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err: unknown) => {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = 1;
    });
}
