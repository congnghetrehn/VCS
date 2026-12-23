// @vcs/expr — ngôn ngữ biểu thức M3 §5 (public API của expr; tách từ packages/testing/src/expr ở P4.1, AMENDMENTS B6).
export { printExpr } from './ast.js';
export type { BinaryOp, ExprNode, ExprType } from './ast.js';
export { compileAst, compileExpr, rawToEng } from './compile.js';
export type { CompileResult, CompiledExpr, ExprEvalContext, ExprRef } from './compile.js';
export { EXPR_FUNCTIONS, evalMathFunction } from './functions.js';
export type { FunctionDef } from './functions.js';
export { lexExpr, offsetToPos } from './lexer.js';
export type { LexResult, Token, TokenKind, TokenPos } from './lexer.js';
export { parseExpr, SYNTH_POS } from './parser.js';
export type { ParseResult } from './parser.js';
export { ALARM_EXPR_FIELDS, createMapResolver, routeOfArea, suggestClosest } from './resolver.js';
export type {
  ExprResolver,
  MapResolverData,
  RefRoute,
  ResolvedObsInfo,
  ResolvedTagInfo,
} from './resolver.js';
