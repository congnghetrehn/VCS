// Thư viện symbol chuẩn theo Phụ lục B của M4 (P4.7).
// Chuẩn symbol riêng của công ty (tier C C3) chưa có — dùng Phụ lục B làm
// mặc định, gap ghi ở docs/open-questions.md/OQ-417 (không chặn code).
// Quy ước hình vẽ (tier B, OQ-417):
// - `data-level="input"` trên rect: P4.8 tô chiều cao từ đáy rect theo
//   (value-min)/(max-min), kẹp trong [min,max]; min/max mặc định 0/100.
// - `data-rotate="input"` trên <g>: P4.8 quay nhóm với tốc độ tỉ lệ input
//   (fan quay khi running); P4.7 chỉ ghi nhận thuộc tính.
// - Dấu hiệu phi-màu (§11.5): running = mũi tên/tam giác, fault = "!", trạng
//   thái dừng/moving có hình riêng — không bao giờ chỉ dựa vào màu.
// - Mọi SVG đã qua sanitizeSymbolSvg (test symbols.test.ts kiểm lại).

import type { HmiSymbol } from './schemas.js';

function boolInput(name: string, defaultValue: boolean): HmiSymbol['inputs'][number] {
  return { name, type: 'bool', default: defaultValue };
}
function numberInput(name: string, defaultValue = 0): HmiSymbol['inputs'][number] {
  return { name, type: 'number', default: defaultValue };
}

export const MOTOR_SYMBOL: HmiSymbol = {
  id: 'motor',
  title: 'Động cơ',
  category: 'drives',
  size: { w: 48, h: 48 },
  inputs: [boolInput('run', false), boolInput('fault', false), boolInput('ready', true)],
  states: [
    { name: 'fault', when: 'fault' },
    { name: 'running', when: 'run' },
    { name: 'stopped', when: 'true' },
  ],
  svg: '<g>'
    + '<circle cx="24" cy="24" r="18" fill="token:bg" stroke="token:border" stroke-width="2" data-fill-state=\'{"running":"token:run","fault":"token:fault","stopped":"token:stop"}\'/>'
    + '<g data-show="running"><path d="M19 17 L31 24 L19 31 Z" fill="token:fg"/></g>'
    + '<text x="24" y="30" text-anchor="middle" font-size="16" fill="token:fg" data-show="fault">!</text>'
    + '<circle cx="24" cy="24" r="2" fill="token:fg"/>'
    + '</g>',
};

export const MOTOR_VFD_SYMBOL: HmiSymbol = {
  id: 'motor_vfd',
  title: 'Động cơ biến tần',
  category: 'drives',
  size: { w: 48, h: 48 },
  inputs: [boolInput('run', false), boolInput('fault', false), numberInput('speed', 0)],
  states: [
    { name: 'fault', when: 'fault' },
    { name: 'running', when: 'run' },
    { name: 'stopped', when: 'true' },
  ],
  svg: '<g>'
    + '<circle cx="20" cy="20" r="15" fill="token:bg" stroke="token:border" stroke-width="2" data-fill-state=\'{"running":"token:run","fault":"token:fault","stopped":"token:stop"}\'/>'
    + '<g data-show="running"><path d="M16 14 L27 20 L16 26 Z" fill="token:fg"/></g>'
    + '<text x="20" y="26" text-anchor="middle" font-size="14" fill="token:fg" data-show="fault">!</text>'
    + '<rect x="32" y="28" width="13" height="13" fill="token:bg" stroke="token:border" stroke-width="1"/>'
    + '<rect x="40" y="6" width="4" height="20" fill="token:bg" stroke="token:border" stroke-width="1"/>'
    + '<rect x="40" y="6" width="4" height="20" fill="token:accent" data-level="speed" data-level-min="0" data-level-max="100"/>'
    + '</g>',
};

export const VALVE_ONOFF_SYMBOL: HmiSymbol = {
  id: 'valve_onoff',
  title: 'Van đóng/mở',
  category: 'valves',
  size: { w: 48, h: 48 },
  inputs: [boolInput('open', false), boolInput('closed', false), boolInput('fault', false)],
  states: [
    { name: 'fault', when: 'fault' },
    { name: 'open', when: 'open' },
    { name: 'closed', when: 'closed' },
    { name: 'moving', when: 'true' },
  ],
  svg: '<g>'
    + '<g data-fill-state=\'{"open":"token:run","closed":"token:stop","moving":"token:warn","fault":"token:fault"}\'>'
    + '<path d="M6 16 L24 24 L6 32 Z" fill="token:bg" stroke="token:border" stroke-width="2"/>'
    + '<path d="M42 16 L24 24 L42 32 Z" fill="token:bg" stroke="token:border" stroke-width="2"/>'
    + '</g>'
    + '<line x1="24" y1="24" x2="24" y2="12" stroke="token:fg" stroke-width="2"/>'
    + '<rect x="16" y="9" width="16" height="4" fill="token:fg" data-show="open"/>'
    + '<rect x="22" y="2" width="4" height="16" fill="token:fg" data-show="closed"/>'
    + '<rect x="16" y="9" width="16" height="4" fill="token:fg" transform="rotate(45 24 11)" data-show="moving"/>'
    + '<text x="40" y="12" text-anchor="middle" font-size="14" fill="token:fg" data-show="fault">!</text>'
    + '</g>',
};

export const VALVE_CTRL_SYMBOL: HmiSymbol = {
  id: 'valve_ctrl',
  title: 'Van điều tiết',
  category: 'valves',
  size: { w: 48, h: 48 },
  inputs: [numberInput('pos', 0), boolInput('fault', false)],
  states: [
    { name: 'fault', when: 'fault' },
    { name: 'normal', when: 'true' },
  ],
  svg: '<g>'
    + '<g data-fill-state=\'{"fault":"token:fault","normal":"token:bg"}\'>'
    + '<path d="M4 16 L20 24 L4 32 Z" fill="token:bg" stroke="token:border" stroke-width="2"/>'
    + '<path d="M36 16 L20 24 L36 32 Z" fill="token:bg" stroke="token:border" stroke-width="2"/>'
    + '</g>'
    + '<rect x="40" y="8" width="5" height="24" fill="token:bg" stroke="token:border" stroke-width="1"/>'
    + '<rect x="40" y="8" width="5" height="24" fill="token:accent" data-level="pos" data-level-min="0" data-level-max="100"/>'
    + '<text x="20" y="44" text-anchor="middle" font-size="10" fill="token:fg">%</text>'
    + '<text x="42" y="12" text-anchor="middle" font-size="14" fill="token:fg" data-show="fault">!</text>'
    + '</g>',
};

export const CONVEYOR_SYMBOL: HmiSymbol = {
  id: 'conveyor',
  title: 'Băng tải',
  category: 'drives',
  size: { w: 48, h: 48 },
  inputs: [boolInput('run', false), boolInput('fault', false), boolInput('zeroSpeed', false)],
  states: [
    { name: 'fault', when: 'fault' },
    { name: 'zeroSpeed', when: 'run and zeroSpeed' },
    { name: 'running', when: 'run' },
    { name: 'stopped', when: 'true' },
  ],
  svg: '<g>'
    + '<rect x="2" y="18" width="44" height="12" rx="6" fill="token:bg" stroke="token:border" stroke-width="2" data-fill-state=\'{"running":"token:run","fault":"token:fault","zeroSpeed":"token:warn","stopped":"token:stop"}\'/>'
    + '<circle cx="10" cy="24" r="3" fill="token:fg"/>'
    + '<circle cx="38" cy="24" r="3" fill="token:fg"/>'
    + '<g data-show="running"><path d="M18 20 L26 24 L18 28 Z" fill="token:fg"/></g>'
    + '<g data-show="zeroSpeed"><line x1="30" y1="14" x2="36" y2="20" stroke="token:warn" stroke-width="2"/><line x1="36" y1="14" x2="30" y2="20" stroke="token:warn" stroke-width="2"/></g>'
    + '<text x="24" y="12" text-anchor="middle" font-size="14" fill="token:fg" data-show="fault">!</text>'
    + '</g>',
};

export const SILO_SYMBOL: HmiSymbol = {
  id: 'silo',
  title: 'Silo',
  category: 'vessels',
  size: { w: 48, h: 48 },
  inputs: [numberInput('level', 0), boolInput('high', false), boolInput('low', false)],
  states: [
    { name: 'high', when: 'high' },
    { name: 'low', when: 'low' },
    { name: 'normal', when: 'true' },
  ],
  svg: '<g>'
    + '<path d="M10 14 L24 2 L38 14 Z" fill="token:bg" stroke="token:border" stroke-width="2"/>'
    + '<rect x="10" y="14" width="28" height="30" fill="token:bg" stroke="token:border" stroke-width="2"/>'
    + '<rect x="12" y="16" width="24" height="26" fill="token:accent" data-level="level" data-level-min="0" data-level-max="100"/>'
    + '<rect x="10" y="14" width="28" height="30" fill="none" stroke="token:warn" stroke-width="2" data-show="high|low"/>'
    + '</g>',
};

export const FAN_SYMBOL: HmiSymbol = {
  id: 'fan',
  title: 'Quạt',
  category: 'drives',
  size: { w: 48, h: 48 },
  inputs: [boolInput('run', false), boolInput('fault', false), numberInput('speed', 0)],
  states: [
    { name: 'fault', when: 'fault' },
    { name: 'running', when: 'run' },
    { name: 'stopped', when: 'true' },
  ],
  svg: '<g>'
    + '<circle cx="24" cy="24" r="19" fill="token:bg" stroke="token:border" stroke-width="2" data-fill-state=\'{"running":"token:run","fault":"token:fault","stopped":"token:stop"}\'/>'
    + '<g data-rotate="speed">'
    + '<ellipse cx="24" cy="14" rx="4" ry="9" fill="token:fg"/>'
    + '<ellipse cx="24" cy="14" rx="4" ry="9" fill="token:fg" transform="rotate(120 24 24)"/>'
    + '<ellipse cx="24" cy="14" rx="4" ry="9" fill="token:fg" transform="rotate(240 24 24)"/>'
    + '</g>'
    + '<circle cx="24" cy="24" r="3" fill="token:bg" stroke="token:fg" stroke-width="1"/>'
    + '<text x="24" y="10" text-anchor="middle" font-size="12" fill="token:fg" data-show="fault">!</text>'
    + '</g>',
};

export const PUMP_SYMBOL: HmiSymbol = {
  id: 'pump',
  title: 'Bơm',
  category: 'drives',
  size: { w: 48, h: 48 },
  inputs: [boolInput('run', false), boolInput('fault', false)],
  states: [
    { name: 'fault', when: 'fault' },
    { name: 'running', when: 'run' },
    { name: 'stopped', when: 'true' },
  ],
  svg: '<g>'
    + '<rect x="2" y="20" width="8" height="8" fill="token:bg" stroke="token:border" stroke-width="1"/>'
    + '<rect x="38" y="20" width="8" height="8" fill="token:bg" stroke="token:border" stroke-width="1"/>'
    + '<circle cx="24" cy="24" r="15" fill="token:bg" stroke="token:border" stroke-width="2" data-fill-state=\'{"running":"token:run","fault":"token:fault","stopped":"token:stop"}\'/>'
    + '<path d="M18 17 L30 24 L18 31 Z" fill="token:fg" data-show="running"/>'
    + '<circle cx="24" cy="24" r="3" fill="token:fg" data-show="stopped"/>'
    + '<text x="24" y="29" text-anchor="middle" font-size="14" fill="token:fg" data-show="fault">!</text>'
    + '</g>',
};

export const TANK_SYMBOL: HmiSymbol = {
  id: 'tank',
  title: 'Bồn chứa',
  category: 'vessels',
  size: { w: 48, h: 48 },
  inputs: [numberInput('level', 0), boolInput('high', false), boolInput('low', false)],
  states: [
    { name: 'high', when: 'high' },
    { name: 'low', when: 'low' },
    { name: 'normal', when: 'true' },
  ],
  svg: '<g>'
    + '<rect x="8" y="8" width="32" height="32" fill="token:bg" stroke="token:border" stroke-width="2"/>'
    + '<rect x="10" y="10" width="28" height="28" fill="token:accent" data-level="level" data-level-min="0" data-level-max="100"/>'
    + '<rect x="8" y="8" width="32" height="32" fill="none" stroke="token:warn" stroke-width="2" data-show="high|low"/>'
    + '</g>',
};

export const INSTRUMENT_SYMBOL: HmiSymbol = {
  id: 'instrument',
  title: 'Thiết bị đo',
  category: 'instruments',
  size: { w: 48, h: 48 },
  inputs: [numberInput('value', 0), boolInput('alarm', false)],
  states: [
    { name: 'alarm', when: 'alarm' },
    { name: 'normal', when: 'true' },
  ],
  svg: '<g>'
    + '<rect x="8" y="14" width="32" height="20" rx="4" fill="token:bg" stroke="token:border" stroke-width="2"/>'
    + '<rect x="10" y="16" width="28" height="16" fill="token:accent" data-level="value" data-level-min="0" data-level-max="100"/>'
    + '<rect x="8" y="14" width="32" height="20" rx="4" fill="none" stroke="token:fault" stroke-width="2" data-show="alarm"/>'
    + '<text x="40" y="12" text-anchor="middle" font-size="14" fill="token:fg" data-show="alarm">!</text>'
    + '</g>',
};

export const SWITCH_SYMBOL: HmiSymbol = {
  id: 'switch',
  title: 'Công tắc',
  category: 'discrete',
  size: { w: 48, h: 48 },
  inputs: [boolInput('active', false), boolInput('fault', false)],
  states: [
    { name: 'fault', when: 'fault' },
    { name: 'active', when: 'active' },
    { name: 'inactive', when: 'true' },
  ],
  svg: '<g>'
    + '<rect x="10" y="30" width="28" height="10" rx="2" fill="token:bg" stroke="token:border" stroke-width="2" data-fill-state=\'{"active":"token:run","inactive":"token:stop","fault":"token:fault"}\'/>'
    + '<line x1="14" y1="30" x2="24" y2="12" stroke="token:fg" stroke-width="2" data-show="active"/>'
    + '<line x1="14" y1="30" x2="34" y2="18" stroke="token:fg" stroke-width="2" data-show="inactive"/>'
    + '<circle cx="14" cy="30" r="3" fill="token:fg"/>'
    + '<text x="40" y="12" text-anchor="middle" font-size="14" fill="token:fg" data-show="fault">!</text>'
    + '</g>',
};

/** Thư viện symbol chuẩn (Phụ lục B): 11 symbol. `pipe` là polyline, không phải symbol (§11.2). */
export const STANDARD_SYMBOLS: readonly HmiSymbol[] = [
  MOTOR_SYMBOL,
  MOTOR_VFD_SYMBOL,
  VALVE_ONOFF_SYMBOL,
  VALVE_CTRL_SYMBOL,
  CONVEYOR_SYMBOL,
  SILO_SYMBOL,
  FAN_SYMBOL,
  PUMP_SYMBOL,
  TANK_SYMBOL,
  INSTRUMENT_SYMBOL,
  SWITCH_SYMBOL,
];

export const STANDARD_SYMBOL_MAP: Readonly<Record<string, HmiSymbol>> = Object.fromEntries(
  STANDARD_SYMBOLS.map((symbol) => [symbol.id, symbol] as const),
);

/**
 * Tra cứu symbol: symbol của dự án (`hmi/symbols/*.json`) ghi đè symbol
 * chuẩn trùng id (§11.5).
 */
export function resolveSymbol(id: string, projectSymbols: Readonly<Record<string, HmiSymbol>> = {}): HmiSymbol | undefined {
  return projectSymbols[id] ?? STANDARD_SYMBOL_MAP[id];
}

/** Hợp thư viện chuẩn + symbol dự án (dự án ghi đè chuẩn trùng id). */
export function mergedSymbols(projectSymbols: Readonly<Record<string, HmiSymbol>> = {}): Readonly<Record<string, HmiSymbol>> {
  return { ...STANDARD_SYMBOL_MAP, ...projectSymbols };
}
