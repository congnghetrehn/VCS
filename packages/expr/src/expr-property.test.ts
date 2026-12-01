// Property test cho ngôn ngữ biểu thức M3 §5 (§12.1: parse(print(x)) = x).
// Sinh AST ngẫu nhiên có kiểu đúng theo cấu trúc (bool/number/string riêng),
// rồi kiểm: parse(print(ast)) cho AST tương đương (bỏ pos), print ổn định
// (idempotent), và compile + đánh giá tất định.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { TagValue } from '@vcs/schemas';
import { printExpr, type ExprNode } from './ast.js';
import { compileAst } from './compile.js';
import { SYNTH_POS } from './parser.js';
import { parseExpr } from './parser.js';
import { makeTestResolver } from './fixtures.js';

const resolver = makeTestResolver();

/** Bỏ pos khỏi AST để so sánh cấu trúc (parse gán pos thật, sinh dùng SYNTH_POS). */
function stripPos(node: ExprNode): unknown {
  switch (node.kind) {
    case 'num':
      return { kind: 'num', value: node.value };
    case 'bool':
      return { kind: 'bool', value: node.value };
    case 'str':
      return { kind: 'str', value: node.value };
    case 'quoted':
      return { kind: 'quoted', value: node.value };
    case 'tag':
      return { kind: 'tag', name: node.name };
    case 'role':
      return { kind: 'role', equip: node.equip, role: node.role };
    case 'obs':
      return { kind: 'obs', equip: node.equip, obs: node.obs };
    case 'call':
      return { kind: 'call', name: node.name, args: node.args.map(stripPos) };
    case 'unary':
      return { kind: 'unary', op: node.op, arg: stripPos(node.arg) };
    case 'binary':
      return { kind: 'binary', op: node.op, left: stripPos(node.left), right: stripPos(node.right) };
  }
}

const BOOL_TAGS = ['START_PB', 'RUN_FB', 'RUN_CMD', 'DB_FLAG'];
const NUM_TAGS = ['TEMP', 'SPEED', 'DB_VAL'];
const BOOL_ROLES = [
  { equip: 'M1', role: 'runFb' },
  { equip: 'M1', role: 'runCmd' },
];
const NUM_ROLES = [{ equip: 'M1', role: 'speed' }];

function numLeaf(): fc.Arbitrary<ExprNode> {
  return fc.oneof(
    // Số literal không âm: parser không bao giờ sinh num âm ('-1' là
    // unary(-, 1)), nên generator chỉ sinh num ≥ 0 để đúng miền parse/print.
    fc.integer({ min: 0, max: 1000 }).map((value): ExprNode => ({ kind: 'num', value, pos: SYNTH_POS })),
    fc
      .double({ min: 0, max: 100, noNaN: true })
      .filter((v) => Number.isFinite(v) && !Object.is(v, -0))
      .map((value): ExprNode => ({ kind: 'num', value, pos: SYNTH_POS })),
    fc.constantFrom(...NUM_TAGS).map((name): ExprNode => ({ kind: 'tag', name, pos: SYNTH_POS })),
    fc.constantFrom(...NUM_ROLES).map(({ equip, role }): ExprNode => ({ kind: 'role', equip, role, pos: SYNTH_POS })),
    fc.constantFrom('speedPct', 'levelPct').map((obs): ExprNode => ({ kind: 'obs', equip: 'M1', obs, pos: SYNTH_POS })),
  );
}

function boolLeaf(): fc.Arbitrary<ExprNode> {
  return fc.oneof(
    fc.boolean().map((value): ExprNode => ({ kind: 'bool', value, pos: SYNTH_POS })),
    fc.constantFrom(...BOOL_TAGS).map((name): ExprNode => ({ kind: 'tag', name, pos: SYNTH_POS })),
    fc.constantFrom(...BOOL_ROLES).map(({ equip, role }): ExprNode => ({ kind: 'role', equip, role, pos: SYNTH_POS })),
  );
}

function strLeaf(): fc.Arbitrary<ExprNode> {
  return fc.oneof(
    fc
      .array(fc.constantFrom('a', 'b', ' ', "'", '\\'), { minLength: 0, maxLength: 5 })
      .map((chars) => chars.join(''))
      .map((value): ExprNode => ({ kind: 'str', value, pos: SYNTH_POS })),
    fc.constantFrom('RUNNING', 'STOPPED').map((value): ExprNode => ({ kind: 'quoted', value, pos: SYNTH_POS })),
  );
}

/** Biểu thức bool; allowCmp=false thì không sinh node so sánh (tránh chuỗi so sánh — parser cấm). */
function genBool(depth: number, allowCmp: boolean): fc.Arbitrary<ExprNode> {
  if (depth <= 0) return boolLeaf();
  const parts: fc.Arbitrary<ExprNode>[] = [
    boolLeaf(),
    fc.tuple(genBool(depth - 1, true), genBool(depth - 1, true)).map(
      ([left, right]): ExprNode => ({ kind: 'binary', op: 'and', left, right, pos: SYNTH_POS }),
    ),
    fc.tuple(genBool(depth - 1, true), genBool(depth - 1, true)).map(
      ([left, right]): ExprNode => ({ kind: 'binary', op: 'or', left, right, pos: SYNTH_POS }),
    ),
    genBool(depth - 1, true).map((arg): ExprNode => ({ kind: 'unary', op: 'not', arg, pos: SYNTH_POS })),
    genBool(depth - 1, true).map((arg): ExprNode => ({ kind: 'call', name: 'rose', args: [arg], pos: SYNTH_POS })),
    genBool(depth - 1, true).map((arg): ExprNode => ({ kind: 'call', name: 'fell', args: [arg], pos: SYNTH_POS })),
    genBool(depth - 1, true).map((arg): ExprNode => ({ kind: 'call', name: 'changed', args: [arg], pos: SYNTH_POS })),
    genBool(depth - 1, true).map((arg): ExprNode => ({ kind: 'call', name: 'prev', args: [arg], pos: SYNTH_POS })),
  ];
  if (allowCmp) {
    parts.push(
      fc.tuple(genNum(depth - 1), genNum(depth - 1)).map(
        ([left, right]) =>
          ({ kind: 'binary', op: '==', left, right, pos: SYNTH_POS }),
      ),
      fc.tuple(genNum(depth - 1), genNum(depth - 1)).map(
        ([left, right]): ExprNode => ({ kind: 'binary', op: '<', left, right, pos: SYNTH_POS }),
      ),
      fc.tuple(genBool(depth - 1, false), genBool(depth - 1, false)).map(
        ([left, right]) =>
          ({ kind: 'binary', op: '==', left, right, pos: SYNTH_POS }),
      ),
      fc.tuple(genStr(depth - 1), genStr(depth - 1)).map(
        ([left, right]) =>
          ({ kind: 'binary', op: '==', left, right, pos: SYNTH_POS }),
      ),
    );
  }
  return fc.oneof(...parts);
}

function genNum(depth: number): fc.Arbitrary<ExprNode> {
  if (depth <= 0) return numLeaf();
  return fc.oneof(
    numLeaf(),
    fc.tuple(genNum(depth - 1), genNum(depth - 1)).map(
      ([left, right]): ExprNode => ({ kind: 'binary', op: '+', left, right, pos: SYNTH_POS }),
    ),
    fc.tuple(genNum(depth - 1), genNum(depth - 1)).map(
      ([left, right]): ExprNode => ({ kind: 'binary', op: '*', left, right, pos: SYNTH_POS }),
    ),
    genNum(depth - 1).map((arg): ExprNode => ({ kind: 'unary', op: '-', arg, pos: SYNTH_POS })),
    genNum(depth - 1).map((arg): ExprNode => ({ kind: 'call', name: 'abs', args: [arg], pos: SYNTH_POS })),
    fc.tuple(genNum(depth - 1), genNum(depth - 1)).map(
      ([a, b]): ExprNode => ({ kind: 'call', name: 'min', args: [a, b], pos: SYNTH_POS }),
    ),
    genNum(depth - 1).map((arg): ExprNode => ({ kind: 'call', name: 'eng', args: [arg], pos: SYNTH_POS })),
    genBool(depth - 1, true).map((arg): ExprNode => ({ kind: 'call', name: 'since', args: [arg], pos: SYNTH_POS })),
    genNum(depth - 1).map((arg): ExprNode => ({ kind: 'call', name: 'prev', args: [arg], pos: SYNTH_POS })),
  );
}

function genStr(depth: number): fc.Arbitrary<ExprNode> {
  if (depth <= 0) return strLeaf();
  return fc.oneof(
    strLeaf(),
    fc.constantFrom('state').map((obs): ExprNode => ({ kind: 'obs', equip: 'M1', obs, pos: SYNTH_POS })),
  );
}

function genAny(depth: number): fc.Arbitrary<ExprNode> {
  return fc.oneof(genBool(depth, true), genNum(depth), genStr(depth));
}

describe('property: parse(print(x)) = x', () => {
  it('parse(print(ast)) cho AST tương đương (bỏ pos)', () => {
    fc.assert(
      fc.property(genAny(3), (ast) => {
        const printed = printExpr(ast);
        const reparsed = parseExpr(printed);
        expect(reparsed.ok, `parse thất bại cho: ${printed}`).toBe(true);
        if (!reparsed.ok) return;
        expect(stripPos(reparsed.ast)).toEqual(stripPos(ast));
      }),
      { numRuns: 200 },
    );
  });

  it('print ổn định: print(parse(print(ast))) = print(ast)', () => {
    fc.assert(
      fc.property(genAny(3), (ast) => {
        const printed = printExpr(ast);
        const reparsed = parseExpr(printed);
        expect(reparsed.ok).toBe(true);
        if (!reparsed.ok) return;
        expect(printExpr(reparsed.ast)).toBe(printed);
      }),
      { numRuns: 200 },
    );
  });

  it('compile + đánh giá tất định: cùng ctx → cùng kết quả', () => {
    fc.assert(
      fc.property(genBool(3, true), (ast) => {
        const compiled = compileAst(ast, resolver);
        expect(compiled.ok, `compile thất bại cho: ${printExpr(ast)}`).toBe(true);
        if (!compiled.ok) return;
        const values: TagValue[] = compiled.compiled.refs.map((r) =>
          r.type === 'bool' ? true : r.type === 'number' ? 7 : 'RUNNING',
        );
        const ctx = { nowMs: 100, values };
        const first = compiled.compiled.evaluate(ctx);
        const second = compiled.compiled.evaluate(ctx);
        expect(second).toBe(first);
      }),
      { numRuns: 100 },
    );
  });
});
