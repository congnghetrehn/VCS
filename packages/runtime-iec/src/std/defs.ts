// Định nghĩa system block — @vcs/runtime-iec (M1 §9, P1.5; layout sửa ở
// P5.0 theo probe FB_Probe 2026-11-30, docs/open-questions.md/OQ-400).
// MỘT NGUỒN SỰ THẬT duy nhất cho cả hai phía (OQ-162): typecheck/lower
// lấy interface (tên + kiểu + tham số bắt buộc) và layout instance DB;
// handler lấy offsets các field (cả ẩn). Layout tính bằng `layoutStruct`
// (§3.4) MỘT LẦN lúc nạp module, không tính lại lúc chạy scan.
//
// Thứ tự layout (P5.0) KHÔNG còn là input + output + hidden: timer/
// counter theo đúng layout TIA (xem `layoutOrder` từng block):
// - TON/TOF/TP (`TON_TIME`, 16 byte): `_start` DInt @+0, PT @+4, ET @+8,
//   `_running` @+12.0, IN @+12.1, Q @+12.2, `_prevIn` @+12.3, 3 byte
//   dự trữ @+13..15 (nội dung chưa biết — probe chỉ chốt field kế @+16;
//   OQ-425). TOF/TP cùng layout 16 byte (cùng bộ field theo M1 §9.3).
// - TONR (`TONR_TIME`, 16 byte — đo rig TIA V21 2026-12-18, T-OQ-021):
//   như TON, KHÔNG có `_accum` riêng (ET đóng vai accum, handler đặt
//   `_start = now - ET` khi bắt đầu đoạn chạy). R @+12.3 là vị trí giả
//   định — DB rig không hiện member R, bit R/accum trong 16 byte chưa
//   đo (OQ-425 còn mở một phần).
// - PID_SIM (M6 §8.5, P6.2.2): layout VCS tự định (92 byte, input +
//   output + hidden theo thứ tự interface) — KHÔNG tuyên bố khớp byte
//   PID_Compact (docs/facts/ không có tài liệu hãng, UNVERIFIED); đọc/ghi
//   DB PID qua offset hãng (S7/bridge) không hỗ trợ. Mọi input có init
//   mặc định nên đều tùy chọn khi gọi (luật hasInit OQ-181 mở rộng từ
//   Bool sang số); handler ghi giá trị hiệu dụng ngược instance DB.
// - CTU/CTD/CTUD (`*_INT`, 6 byte): 6 bit CU/CD/R/LD/QU/QD gói chung
//   byte +0 (thứ tự theo probe CTU_INT), `_prevCU`/`_prevCD` gói chung
//   byte +0 (@+0.6/@+0.7), PV @+2, CV @+4. CD/LD/QD của CTU và CU/R/QU
//   của CTD là field CÓ
//   trong kiểu dữ liệu TIA nhưng KHÔNG phải tham số của lệnh (M1 §9.4)
//   nên để `hidden` — không gọi được từ SCL, chỉ chiếm bit đúng vị trí
//   để PV/CV rơi đúng offset. Counter chỉ biến thể Int ở P1.5 (OQ-168
//   — không có cú pháp chọn DInt).

import type { IrField, IrInterface, IrVar, PrimitiveType } from '../ir.js';
import { layoutStruct, type FieldDecl } from '../layout.js';

export type StdBlockName =
  | 'TON'
  | 'TOF'
  | 'TP'
  | 'TONR'
  | 'CTU'
  | 'CTD'
  | 'CTUD'
  | 'SR'
  | 'RS'
  | 'R_TRIG'
  | 'F_TRIG'
  | 'PID_SIM';

export type StdBlockKind = 'edge' | 'bistable' | 'timer' | 'counter' | 'pid';

export interface StdFieldDecl {
  name: string;
  type: PrimitiveType;
  /** Field nội bộ: có trong layout, không truy cập được từ SCL (OQ-163). */
  hidden?: boolean;
  /** Có `init` = tham số tùy chọn theo luật `hasInit` của `checkCallArgs`
   * (OQ-181 — R/LD `init: false`; P6.2.2 mở rộng sang init số/Bool của
   * PID_SIM, handler lấy chính giá trị này làm mặc định khi thiếu arg). */
  init?: number | boolean;
}

export interface StdBlockDef {
  name: StdBlockName;
  kind: StdBlockKind;
  input: StdFieldDecl[];
  output: StdFieldDecl[];
  hidden: StdFieldDecl[];
  /** Toàn bộ field (input + output + hidden) kèm offset đã tính — bảng O
   * (STATE §20). Field ẩn mang `hidden: true`. */
  layout: IrField[];
  size: number;
}

/** Định nghĩa thô (chưa layout) — thứ tự field trong `input`/`output`/
 * `hidden` là thứ tự interface (M1 §9); `layoutOrder` (nếu có) là thứ tự
 * tính layout instance DB theo TIA (OQ-400) — tên phải có đủ trong ba
 * danh sách trên, không thừa không thiếu. */
const DEFS: readonly {
  name: StdBlockName;
  kind: StdBlockKind;
  input: StdFieldDecl[];
  output: StdFieldDecl[];
  hidden: StdFieldDecl[];
  layoutOrder?: readonly string[];
}[] = [
  {
    name: 'R_TRIG',
    kind: 'edge',
    input: [{ name: 'CLK', type: 'Bool' }],
    output: [{ name: 'Q', type: 'Bool' }],
    hidden: [{ name: '_m', type: 'Bool', hidden: true }],
  },
  {
    name: 'F_TRIG',
    kind: 'edge',
    input: [{ name: 'CLK', type: 'Bool' }],
    output: [{ name: 'Q', type: 'Bool' }],
    hidden: [{ name: '_m', type: 'Bool', hidden: true }],
  },
  {
    name: 'SR',
    kind: 'bistable',
    input: [
      { name: 'S1', type: 'Bool' },
      { name: 'R', type: 'Bool' },
    ],
    output: [{ name: 'Q1', type: 'Bool' }],
    hidden: [],
  },
  {
    name: 'RS',
    kind: 'bistable',
    input: [
      { name: 'S', type: 'Bool' },
      { name: 'R1', type: 'Bool' },
    ],
    output: [{ name: 'Q1', type: 'Bool' }],
    hidden: [],
  },
  {
    name: 'TON',
    kind: 'timer',
    input: [
      { name: 'IN', type: 'Bool' },
      { name: 'PT', type: 'Time' },
    ],
    output: [
      { name: 'Q', type: 'Bool' },
      { name: 'ET', type: 'Time' },
    ],
    hidden: [
      { name: '_start', type: 'DInt', hidden: true },
      { name: '_running', type: 'Bool', hidden: true },
      { name: '_prevIn', type: 'Bool', hidden: true },
      // Byte 13..15 của TON_TIME: nội dung chưa biết (probe chỉ chốt
      // field kế @+16) — giữ chỗ để size = 16 (OQ-425).
      { name: '_reserved0', type: 'Byte', hidden: true },
      { name: '_reserved1', type: 'Byte', hidden: true },
      { name: '_reserved2', type: 'Byte', hidden: true },
    ],
    layoutOrder: ['_start', 'PT', 'ET', '_running', 'IN', 'Q', '_prevIn', '_reserved0', '_reserved1', '_reserved2'],
  },
  {
    name: 'TOF',
    kind: 'timer',
    input: [
      { name: 'IN', type: 'Bool' },
      { name: 'PT', type: 'Time' },
    ],
    output: [
      { name: 'Q', type: 'Bool' },
      { name: 'ET', type: 'Time' },
    ],
    hidden: [
      { name: '_start', type: 'DInt', hidden: true },
      { name: '_running', type: 'Bool', hidden: true },
      { name: '_prevIn', type: 'Bool', hidden: true },
      { name: '_reserved0', type: 'Byte', hidden: true },
      { name: '_reserved1', type: 'Byte', hidden: true },
      { name: '_reserved2', type: 'Byte', hidden: true },
    ],
    layoutOrder: ['_start', 'PT', 'ET', '_running', 'IN', 'Q', '_prevIn', '_reserved0', '_reserved1', '_reserved2'],
  },
  {
    name: 'TP',
    kind: 'timer',
    input: [
      { name: 'IN', type: 'Bool' },
      { name: 'PT', type: 'Time' },
    ],
    output: [
      { name: 'Q', type: 'Bool' },
      { name: 'ET', type: 'Time' },
    ],
    hidden: [
      { name: '_start', type: 'DInt', hidden: true },
      { name: '_running', type: 'Bool', hidden: true },
      { name: '_prevIn', type: 'Bool', hidden: true },
      { name: '_reserved0', type: 'Byte', hidden: true },
      { name: '_reserved1', type: 'Byte', hidden: true },
      { name: '_reserved2', type: 'Byte', hidden: true },
    ],
    layoutOrder: ['_start', 'PT', 'ET', '_running', 'IN', 'Q', '_prevIn', '_reserved0', '_reserved1', '_reserved2'],
  },
  {
    name: 'TONR',
    kind: 'timer',
    input: [
      { name: 'IN', type: 'Bool' },
      { name: 'R', type: 'Bool', init: false },
      { name: 'PT', type: 'Time' },
    ],
    output: [
      { name: 'Q', type: 'Bool' },
      { name: 'ET', type: 'Time' },
    ],
    hidden: [
      { name: '_start', type: 'DInt', hidden: true },
      { name: '_running', type: 'Bool', hidden: true },
      { name: '_prevIn', type: 'Bool', hidden: true },
      { name: '_reserved0', type: 'Byte', hidden: true },
      { name: '_reserved1', type: 'Byte', hidden: true },
      { name: '_reserved2', type: 'Byte', hidden: true },
    ],
    // 16 byte như TON (đo rig 2026-12-18: tonr1 @88, ctu1 @104).
    // R @+12.3 chưa đo (DB không hiện member R) — OQ-425 còn mở một phần.
    layoutOrder: ['_start', 'PT', 'ET', '_running', 'IN', 'Q', 'R', '_prevIn', '_reserved0', '_reserved1', '_reserved2'],
  },
  {
    name: 'CTU',
    kind: 'counter',
    input: [
      { name: 'CU', type: 'Bool' },
      { name: 'R', type: 'Bool', init: false },
      { name: 'PV', type: 'Int' },
    ],
    output: [
      { name: 'QU', type: 'Bool' },
      { name: 'CV', type: 'Int' },
    ],
    hidden: [
      // CD/LD/QD: có trong kiểu CTU_INT của TIA (probe OQ-400) nhưng
      // không phải tham số lệnh CTU (M1 §9.4) → hidden, chỉ chiếm bit.
      { name: 'CD', type: 'Bool', hidden: true },
      { name: 'LD', type: 'Bool', hidden: true },
      { name: 'QD', type: 'Bool', hidden: true },
      { name: '_prevCU', type: 'Bool', hidden: true },
    ],
    layoutOrder: ['CU', 'CD', 'R', 'LD', 'QU', 'QD', '_prevCU', 'PV', 'CV'],
  },
  {
    name: 'CTD',
    kind: 'counter',
    input: [
      { name: 'CD', type: 'Bool' },
      { name: 'LD', type: 'Bool', init: false },
      { name: 'PV', type: 'Int' },
    ],
    output: [
      { name: 'QD', type: 'Bool' },
      { name: 'CV', type: 'Int' },
    ],
    hidden: [
      // CU/R/QU: có trong kiểu CTD_INT (giả định cùng thứ tự bit với
      // CTU_INT đã probe — OQ-425) nhưng không phải tham số lệnh CTD.
      { name: 'CU', type: 'Bool', hidden: true },
      { name: 'R', type: 'Bool', hidden: true },
      { name: 'QU', type: 'Bool', hidden: true },
      { name: '_prevCD', type: 'Bool', hidden: true },
    ],
    layoutOrder: ['CU', 'CD', 'R', 'LD', 'QU', 'QD', '_prevCD', 'PV', 'CV'],
  },
  {
    name: 'CTUD',
    kind: 'counter',
    input: [
      { name: 'CU', type: 'Bool' },
      { name: 'CD', type: 'Bool' },
      { name: 'R', type: 'Bool', init: false },
      { name: 'LD', type: 'Bool', init: false },
      { name: 'PV', type: 'Int' },
    ],
    output: [
      { name: 'QU', type: 'Bool' },
      { name: 'QD', type: 'Bool' },
      { name: 'CV', type: 'Int' },
    ],
    hidden: [
      { name: '_prevCU', type: 'Bool', hidden: true },
      { name: '_prevCD', type: 'Bool', hidden: true },
    ],
    layoutOrder: ['CU', 'CD', 'R', 'LD', 'QU', 'QD', '_prevCU', '_prevCD', 'PV', 'CV'],
  },
  {
    name: 'PID_SIM',
    kind: 'pid',
    // Mọi input có init → tùy chọn khi gọi; SPmin/SPmax mặc định ∓3.4e38
    // (gần cực trị Real, không kẹp thực tế), OUT 0..100, Auto, reverse.
    input: [
      { name: 'Setpoint', type: 'Real', init: 0 },
      { name: 'PV', type: 'Real', init: 0 },
      { name: 'Kp', type: 'Real', init: 1 },
      { name: 'Ti', type: 'Real', init: 0 },
      { name: 'Td', type: 'Real', init: 0 },
      { name: 'Tf', type: 'Real', init: 0 },
      { name: 'SPmin', type: 'Real', init: -3.4e38 },
      { name: 'SPmax', type: 'Real', init: 3.4e38 },
      { name: 'OUTmin', type: 'Real', init: 0 },
      { name: 'OUTmax', type: 'Real', init: 100 },
      { name: 'Direction', type: 'Bool', init: false },
      { name: 'Mode', type: 'Int', init: 1 },
      { name: 'ManualValue', type: 'Real', init: 0 },
      { name: 'TrackValue', type: 'Real', init: 0 },
      { name: 'Reset', type: 'Bool', init: false },
    ],
    output: [
      { name: 'Out', type: 'Real' },
      { name: 'Error', type: 'Real' },
      { name: 'SaturatedHigh', type: 'Bool' },
      { name: 'SaturatedLow', type: 'Bool' },
      { name: 'ActiveMode', type: 'Int', init: 1 },
      { name: 'ParamError', type: 'Bool' },
    ],
    hidden: [
      { name: '_integral', type: 'Real', hidden: true },
      { name: '_deriv', type: 'Real', hidden: true },
      { name: '_prevPV', type: 'Real', hidden: true },
      { name: '_prevOut', type: 'Real', hidden: true },
      { name: '_lastCallMs', type: 'DInt', hidden: true },
      { name: '_prevMode', type: 'Int', hidden: true },
      { name: '_initialized', type: 'Bool', hidden: true },
    ],
  },
];

function buildDef(raw: (typeof DEFS)[number]): StdBlockDef {
  const declared: StdFieldDecl[] = [...raw.input, ...raw.output, ...raw.hidden];
  // Thứ tự tính layout: layoutOrder (TIA) nếu có, không thì input +
  // output + hidden như trước. Kiểm tra đủ tên, không tên lạ.
  const all: StdFieldDecl[] =
    raw.layoutOrder !== undefined
      ? raw.layoutOrder.map((name) => {
          const decl = declared.find((f) => f.name === name);
          if (decl === undefined) {
            throw new Error(`std defs: layoutOrder của '${raw.name}' có tên lạ '${name}'`);
          }
          return decl;
        })
      : declared;
  if (raw.layoutOrder !== undefined && all.length !== declared.length) {
    throw new Error(`std defs: layoutOrder của '${raw.name}' thiếu field`);
  }
  const fieldDecls: FieldDecl[] = all.map((f) => ({ name: f.name, type: { kind: 'elem', type: f.type } }));
  const laid = layoutStruct(fieldDecls);
  const byName = new Map(all.map((f) => [f.name.toLowerCase(), f]));
  const layout: IrField[] = laid.fields.map((info) => {
    const decl = byName.get(info.name.toLowerCase());
    if (decl === undefined) throw new Error(`std defs: thiếu decl cho field '${info.name}'`);
    const field: IrField = {
      name: decl.name,
      type: decl.type,
      byteOffset: info.byteOffset,
      size: info.size,
    };
    if (info.bitOffset !== undefined) field.bitOffset = info.bitOffset;
    if (decl.hidden === true) field.hidden = true;
    if (decl.init !== undefined) field.init = decl.init;
    return field;
  });
  return {
    name: raw.name,
    kind: raw.kind,
    input: raw.input,
    output: raw.output,
    hidden: raw.hidden,
    layout,
    size: laid.size,
  };
}

const BY_NAME = new Map<string, StdBlockDef>();
for (const raw of DEFS) {
  BY_NAME.set(raw.name, buildDef(raw));
}
// Ten kieu TIA SCL (kit VERIFY import that tren rig V21, live 2026-12-16):
// TON_TIME/TP_TIME/TOF_TIME/CTUD_INT la cung block voi TON/TP/TOF/CTUD.
// PID_COMPACT (P6.2.2): alias PID_SIM mo phong don gian hoa — KHONG co
// tai lieu/mau PID_Compact trong docs/facts/ nen tuong duong hang
// UNVERIFIED; moi duong compile/import phai phat PID-W001 khi dung alias.
const TIA_TYPE_ALIASES: Readonly<Record<string, string>> = {
  TON_TIME: 'TON',
  TP_TIME: 'TP',
  TOF_TIME: 'TOF',
  CTUD_INT: 'CTUD',
  PID_COMPACT: 'PID_SIM',
};

/** Thông điệp PID-W001 dùng chung mọi frontend (SCL/LAD/SimaticML). */
export const PID_COMPACT_ALIAS_WARNING =
  'PID_Compact chạy bằng PID_SIM mô phỏng đơn giản hóa (UNVERIFIED so với hãng) — khác biệt docs/semantics.md/§25';

/** Tên này có phải alias PID_Compact của PID_SIM không (không phân biệt hoa/thường). */
export function isPidCompactAlias(name: string): boolean {
  return name.toUpperCase() === 'PID_COMPACT';
}

/** Đủ 12 block, key hoa ('TON', …, 'PID_SIM'). */
export const STD_BLOCKS: ReadonlyMap<string, StdBlockDef> = BY_NAME;

/** Tra cứu không phân biệt hoa/thường; không có → `undefined`. */
export function getStdBlockDef(name: string): StdBlockDef | undefined {
  const upper = name.toUpperCase();
  return BY_NAME.get(TIA_TYPE_ALIASES[upper] ?? upper);
}

/**
 * Interface dùng cho typecheck/lower: input/output theo def (field có
 * `init` → tùy chọn theo luật `hasInit` của `checkCallArgs`, OQ-181 —
 * gồm init số của PID_SIM); không IN_OUT, temp rỗng. Không có →
 * `undefined`.
 */
export function stdBlockInterface(name: string): IrInterface | undefined {
  const def = getStdBlockDef(name);
  if (def === undefined) return undefined;
  const toVar = (f: StdFieldDecl): IrVar => ({
    name: f.name,
    type: f.type,
    ...(f.init !== undefined ? { init: f.init } : {}),
  });
  return {
    input: def.input.map(toVar),
    output: def.output.map(toVar),
    inout: [],
    static: [],
    temp: [],
  };
}
