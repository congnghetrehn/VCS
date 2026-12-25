// Catalog 23 khối process-kit + ngữ nghĩa bước — @vcs/process
// (M6 §11.1, P6.5.2 Q1, docs/plans/P6.5.2.md mục 3.2). Catalog P6.5.1
// chỉ là danh mục tên/inputs/params mặc định; ngữ nghĩa chuẩn ở đây.
// Mở rộng tùy chọn so catalog (ghi rõ trong plan): `init` cho khối
// trạng thái, cổng `reset` của Integrator, đầu ra phụ có tên cạnh
// `out` (Splitter.rest, HeatExchanger.hotOut, MassBalance.pct).

import type { ProcessBlockType } from '@vcs/schemas';

export type ParamKind = 'number' | 'boolean' | 'table' | 'states' | 'expr';

export interface ParamSpec {
  name: string;
  kind: ParamKind;
  /** Mặc định khi vắng (number/boolean/table). */
  default?: number | boolean | ReadonlyArray<readonly [number, number]>;
  required?: boolean;
  min?: number;
  max?: number;
  /** min là biên mở (giá trị phải > min). */
  exclusiveMin?: boolean;
  /** Chấp nhận chuỗi duration `500ms|4s|2m` -> giây. */
  duration?: boolean;
}

export interface BlockSpec {
  type: ProcessBlockType;
  /** Cổng đầu vào bắt buộc theo catalog. */
  inputs: readonly string[];
  /** Cổng tùy chọn (mở rộng ghi rõ). */
  optionalInputs?: readonly string[];
  /** Đầu ra: phần tử đầu là đầu ra chính `out` hoặc tên chính của khối. */
  outputs: readonly string[];
  params: readonly ParamSpec[];
  /** Khối có trạng thái phá vòng đại số (PRC-E010 chỉ vòng đại số thuần). */
  stateful: boolean;
  description: string;
}

const num = (
  name: string,
  def: number,
  extra?: Partial<ParamSpec>,
): ParamSpec => ({ name, kind: 'number', default: def, ...extra });

export const BLOCK_SPECS: Readonly<Record<ProcessBlockType, BlockSpec>> = {
  Gain: {
    type: 'Gain', inputs: ['in'], outputs: ['out'], stateful: false,
    params: [num('k', 1)], description: 'y = k*x',
  },
  Bias: {
    type: 'Bias', inputs: ['in'], outputs: ['out'], stateful: false,
    params: [num('b', 0)], description: 'y = x + b',
  },
  Sum: {
    type: 'Sum', inputs: ['a', 'b'], outputs: ['out'], stateful: false,
    params: [], description: 'y = a + b',
  },
  Product: {
    type: 'Product', inputs: ['a', 'b'], outputs: ['out'], stateful: false,
    params: [], description: 'y = a * b',
  },
  Saturation: {
    type: 'Saturation', inputs: ['in'], outputs: ['out'], stateful: false,
    params: [num('lo', 0), num('hi', 100)], description: 'Kẹp y trong [lo, hi]',
  },
  RateLimiter: {
    type: 'RateLimiter', inputs: ['in'], outputs: ['out'], stateful: true,
    params: [num('ratePerS', 10, { min: 0 }), num('init', 0)],
    description: 'Giới hạn tốc độ thay đổi đầu ra (đơn vị/giây)',
  },
  FirstOrderLag: {
    type: 'FirstOrderLag', inputs: ['in'], outputs: ['out'], stateful: true,
    params: [num('tau', 1, { min: 0, exclusiveMin: true, duration: true }), num('init', 0)],
    description: 'Trễ bậc một tau, rời rạc chính xác 1-exp(-dt/tau)',
  },
  SecondOrderLag: {
    type: 'SecondOrderLag', inputs: ['in'], outputs: ['out'], stateful: true,
    params: [
      num('tau', 1, { min: 0, exclusiveMin: true, duration: true }),
      num('zeta', 0.7, { min: 0 }),
      num('init', 0),
    ],
    description: 'Trễ bậc hai tau/zeta, RK4 một bước',
  },
  Integrator: {
    type: 'Integrator', inputs: ['in'], optionalInputs: ['reset'],
    outputs: ['out'], stateful: true,
    params: [num('lo', 0), num('hi', 100), num('init', 0)],
    description: 'Tích phân theo giây có giới hạn; reset>=0.5 về init',
  },
  Derivative: {
    type: 'Derivative', inputs: ['in'], outputs: ['out'], stateful: true,
    params: [num('tau', 0.5, { min: 0, exclusiveMin: true, duration: true }), num('init', 0)],
    description: 'Đạo hàm có lọc bậc một tau; bước đầu đạo hàm thô 0',
  },
  DeadTime: {
    type: 'DeadTime', inputs: ['in'], outputs: ['out'], stateful: true,
    params: [num('delay', 1, { min: 0, max: 3600, duration: true }), num('init', 0)],
    description: 'Trễ chết ring buffer, lượng tử max(1, round(delay/dt)) bước',
  },
  Hysteresis: {
    type: 'Hysteresis', inputs: ['in'], outputs: ['out'], stateful: true,
    params: [
      num('on', 60),
      num('off', 40),
      { name: 'init', kind: 'boolean', default: false },
    ],
    description: 'Ngưỡng bật/tắt có trễ: x>=on -> 1, x<=off -> 0, còn lại giữ',
  },
  Lookup1D: {
    type: 'Lookup1D', inputs: ['in'], outputs: ['out'], stateful: false,
    params: [
      {
        name: 'table', kind: 'table',
        default: [[0, 0], [100, 100]],
      },
    ],
    description: 'Nội suy tuyến tính bảng 1D, kẹp hai đầu',
  },
  PowerLawResistance: {
    type: 'PowerLawResistance', inputs: ['flow', 'bed'], outputs: ['out'],
    stateful: false,
    params: [num('k', 1.2, { min: 0 }), num('n', 1.8, { min: 0, exclusiveMin: true, max: 10 })],
    description: 'Chênh áp dp = k*sign(flow)*|flow|^n*max(0,bed); bed là hệ số cản không thứ nguyên',
  },
  MassBalance: {
    type: 'MassBalance', inputs: ['inflow', 'outflow'], outputs: ['out', 'pct'],
    stateful: true,
    params: [num('capacity', 40, { min: 0, exclusiveMin: true }), num('init', 12, { min: 0 })],
    description: 'Cân bằng khối lượng: dòng t/h, khối lượng t, kẹp [0, capacity] + PRC-W003 khi chạm kẹp',
  },
  Splitter: {
    type: 'Splitter', inputs: ['in'], outputs: ['out', 'rest'], stateful: false,
    params: [num('ratio', 0.5, { min: 0, max: 1 })],
    description: 'Chia lưu lượng: out = ratio*x, rest = (1-ratio)*x',
  },
  Mixer: {
    type: 'Mixer', inputs: ['a', 'b'], outputs: ['out'], stateful: false,
    params: [], description: 'Trộn hai dòng lưu lượng: y = a + b',
  },
  HeatExchangerEffectiveness: {
    type: 'HeatExchangerEffectiveness', inputs: ['hotIn', 'coldIn'],
    outputs: ['out', 'hotOut'], stateful: false,
    params: [num('effectiveness', 0.8, { min: 0, max: 1 })],
    description: 'Hiệu suất trao đổi nhiệt, giả thiết suất nhiệt hai dòng bằng nhau; out = coldOut',
  },
  TemperatureMix: {
    type: 'TemperatureMix', inputs: ['flowA', 'tempA', 'flowB', 'tempB'],
    outputs: ['out'], stateful: false, params: [],
    description: 'Nhiệt độ trộn trọng số lưu lượng; tổng dòng 0 -> trung bình hai nhiệt độ',
  },
  Switch: {
    type: 'Switch', inputs: ['a', 'b', 'sel'], outputs: ['out'], stateful: false,
    params: [], description: 'Chọn a khi sel < 0.5, b khi sel >= 0.5',
  },
  SeededNoise: {
    type: 'SeededNoise', inputs: [], outputs: ['out'], stateful: true,
    params: [num('std', 0.1, { min: 0 }), num('mean', 0)],
    description: 'Nhiễu Gaussian có seed theo hash(seed, blockId)',
  },
  Expr: {
    type: 'Expr', inputs: [], outputs: ['out'], stateful: false,
    params: [{ name: 'expr', kind: 'expr' }],
    description: 'Biểu thức @vcs/expr thuần; cổng in là biến, params số là hằng, @EQ.obs là đầu vào ngoài',
  },
  StateMachine: {
    type: 'StateMachine', inputs: ['in'], outputs: ['out'], stateful: true,
    params: [
      { name: 'states', kind: 'states', required: true },
      { name: 'initState', kind: 'expr' },
    ],
    description: 'Máy trạng thái: một chuyển/bước, biến when là input/stateTimeS/simTimeS',
  },
};

export function blockSpec(type: ProcessBlockType): BlockSpec {
  return BLOCK_SPECS[type];
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Hash chuỗi tất định FNV-1a 32-bit (seed nhiễu theo blockId). */
export function hashString32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** RNG mulberry32 tất định; trạng thái là một số uint32 (snapshot được). */
export function rngNext(state: number): { state: number; value: number } {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { state: next, value };
}
