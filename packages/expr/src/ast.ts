// AST của ngôn ngữ biểu thức M3 (docs/specs/M3-test-automation-spec.md/§5.1).
// AST là dữ liệu thuần, serializable JSON. Mọi node mang vị trí (1-based)
// để lỗi biên dịch chỉ đúng chỗ.

import type { TokenPos } from './lexer.js';

export type ExprType = 'bool' | 'number' | 'string';

export type BinaryOp =
  | 'or'
  | 'and'
  | '=='
  | '!='
  | '<'
  | '<='
  | '>'
  | '>='
  | '+'
  | '-'
  | '*'
  | '/'
  | '%';

export type ExprNode =
  | { kind: 'num'; value: number; pos: TokenPos }
  | { kind: 'bool'; value: boolean; pos: TokenPos }
  | { kind: 'str'; value: string; pos: TokenPos }
  | { kind: 'quoted'; value: string; pos: TokenPos }
  | { kind: 'tag'; name: string; pos: TokenPos }
  | { kind: 'role'; equip: string; role: string; pos: TokenPos }
  | { kind: 'obs'; equip: string; obs: string; pos: TokenPos }
  | { kind: 'alarm'; id: string; field: string; pos: TokenPos }
  | { kind: 'call'; name: string; args: ExprNode[]; pos: TokenPos }
  | { kind: 'unary'; op: '-' | 'not' | '!'; arg: ExprNode; pos: TokenPos }
  | { kind: 'binary'; op: BinaryOp; left: ExprNode; right: ExprNode; pos: TokenPos };

/** Độ ưu tiên (cao = bám chặt hơn), theo EBNF §5.1. */
function precedence(node: ExprNode): number {
  if (node.kind === 'binary') {
    if (node.op === 'or') return 1;
    if (node.op === 'and') return 2;
    if (node.op === '==' || node.op === '!=' || node.op === '<' || node.op === '<=' || node.op === '>' || node.op === '>=') return 3;
    if (node.op === '+' || node.op === '-') return 4;
    return 5; // * / %
  }
  if (node.kind === 'unary') {
    // 'not' liên kết LỎNG HƠN so sánh trong văn phạm (not := 'not' not | cmp),
    // nên khi làm toán hạng của cmp/add/mul nó cần ngoặc; cho prec 2.5
    // (giữa and=2 và cmp=3) để printChild thêm ngoặc đúng chỗ, còn làm
    // toán hạng của and/or thì không cần ngoặc ('a and not b' phân tích đúng).
    return node.op === 'not' ? 2.5 : 6;
  }
  return 7; // primary
}

function escapeSingle(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
}

function escapeDouble(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
}

/** Tên tag có cần dạng quoted "..." khi in không? */
function needsQuoting(name: string): boolean {
  return !/^[A-Za-z_][A-Za-z0-9_-]*(\.[A-Za-z_][A-Za-z0-9_-]*)*$/.test(name);
}

/**
 * In AST thành biểu thức chuẩn (canonical). Đảm bảo `parse(print(x))` cho
 * AST tương đương (tính chất kiểm bằng property test): ngoặc được thêm theo
 * độ ưu tiên + tính kết hợp trái; string literal in bằng nháy đơn, tên tag
 * dạng quoted in bằng nháy kép.
 */
export function printExpr(node: ExprNode): string {
  switch (node.kind) {
    case 'num':
      return String(node.value);
    case 'bool':
      return node.value ? 'true' : 'false';
    case 'str':
      return `'${escapeSingle(node.value)}'`;
    case 'quoted':
      return `"${escapeDouble(node.value)}"`;
    case 'tag':
      return needsQuoting(node.name) ? `"${escapeDouble(node.name)}"` : node.name;
    case 'role':
      return `$${node.equip}.${node.role}`;
    case 'obs':
      return `@${node.equip}.${node.obs}`;
    case 'alarm':
      return `@ALM:${node.id}.${node.field}`;
    case 'call':
      return `${node.name}(${node.args.map((a) => printExpr(a)).join(', ')})`;
    case 'unary': {
      const inner = precedence(node.arg) < precedence(node) ? `(${printExpr(node.arg)})` : printExpr(node.arg);
      return node.op === '-' ? `-${inner}` : node.op === '!' ? `!${inner}` : `not ${inner}`;
    }
    case 'binary': {
      const p = precedence(node);
      const left =
        precedence(node.left) < p ? `(${printExpr(node.left)})` : printExpr(node.left);
      // Toán tử bên phải: ngoặc khi độ ưu tiên <= (kết hợp trái; a - (b - c) khác (a - b) - c).
      const right =
        precedence(node.right) <= p ? `(${printExpr(node.right)})` : printExpr(node.right);
      return `${left} ${node.op} ${right}`;
    }
  }
}
