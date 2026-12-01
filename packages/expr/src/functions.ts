// Các hàm của ngôn ngữ biểu thức M3 (docs/specs/M3-test-automation-spec.md/§5.1).
// - Toán học thuần: abs/min/max/round (+ eng, xử lý riêng ở compile vì cần
//   scaling của ref) — đánh giá không trạng thái.
// - Lịch sử: prev/rose/fell/changed/since — cần history slot, compile.ts cấp
//   slot và cài đặt đánh giá (không ở đây, vì phụ thuộc trạng thái từng bước).

import type { ExprType } from './ast.js';

export interface FunctionDef {
  name: string;
  minArgs: number;
  maxArgs: number;
  /** true = cần history slot cho đối số (prev/rose/fell/changed/since). */
  needsHistory: boolean;
  /** Kiểu trả về theo kiểu đối số (đã kiểm tra số lượng trước). */
  resultType(argTypes: readonly ExprType[]): ExprType;
  /** Kiểm tra kiểu đối số; trả thông báo lỗi khi sai, undefined khi đúng. */
  checkArgTypes(argTypes: readonly ExprType[]): string | undefined;
}

function allNumber(argTypes: readonly ExprType[]): string | undefined {
  return argTypes.every((t) => t === 'number') ? undefined : 'đối số phải là số';
}

function oneBool(argTypes: readonly ExprType[]): string | undefined {
  return argTypes[0] === 'bool' ? undefined : 'đối số phải là bool';
}

export const EXPR_FUNCTIONS: Readonly<Record<string, FunctionDef>> = {
  abs: {
    name: 'abs',
    minArgs: 1,
    maxArgs: 1,
    needsHistory: false,
    resultType: () => 'number',
    checkArgTypes: allNumber,
  },
  min: {
    name: 'min',
    minArgs: 1,
    maxArgs: 10,
    needsHistory: false,
    resultType: () => 'number',
    checkArgTypes: allNumber,
  },
  max: {
    name: 'max',
    minArgs: 1,
    maxArgs: 10,
    needsHistory: false,
    resultType: () => 'number',
    checkArgTypes: allNumber,
  },
  round: {
    name: 'round',
    minArgs: 1,
    maxArgs: 1,
    needsHistory: false,
    resultType: () => 'number',
    checkArgTypes: allNumber,
  },
  eng: {
    name: 'eng',
    minArgs: 1,
    maxArgs: 1,
    needsHistory: false,
    resultType: () => 'number',
    checkArgTypes: allNumber,
  },
  prev: {
    name: 'prev',
    minArgs: 1,
    maxArgs: 1,
    needsHistory: true,
    resultType: (argTypes) => argTypes[0] ?? 'number',
    checkArgTypes: () => undefined,
  },
  rose: {
    name: 'rose',
    minArgs: 1,
    maxArgs: 1,
    needsHistory: true,
    resultType: () => 'bool',
    checkArgTypes: oneBool,
  },
  fell: {
    name: 'fell',
    minArgs: 1,
    maxArgs: 1,
    needsHistory: true,
    resultType: () => 'bool',
    checkArgTypes: oneBool,
  },
  changed: {
    name: 'changed',
    minArgs: 1,
    maxArgs: 1,
    needsHistory: true,
    resultType: () => 'bool',
    checkArgTypes: () => undefined,
  },
  since: {
    name: 'since',
    minArgs: 1,
    maxArgs: 1,
    needsHistory: true,
    resultType: () => 'number',
    checkArgTypes: oneBool,
  },
};

/** Đánh giá hàm toán học thuần (đối số đã là giá trị số). Chia cho 0 không xảy ra ở đây. */
export function evalMathFunction(name: string, args: readonly number[]): number {
  switch (name) {
    case 'abs':
      return Math.abs(args[0] ?? 0);
    case 'min':
      return Math.min(...args);
    case 'max':
      return Math.max(...args);
    case 'round':
      return Math.round(args[0] ?? 0);
    default:
      return args[0] ?? 0;
  }
}
