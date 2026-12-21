// Mutation check cho demo crusher-sequence (M3 §12.3, P3.7).
// Sinh mutant của chương trình SCL demo bằng cách splice text tại SrcLoc
// của AST (không có AST→SCL printer nên không in lại từ AST), parse +
// compile lại để kiểm, chạy suite thật trên bản sao project bằng CLI thật.
//
//   pnpm mutate-scl list [--project <dir>]
//   pnpm mutate-scl run [--project <dir>] [--sample N] [--seed N]
//                        [--workers N] [--out <file>]
//   pnpm mutate-scl report [--project <dir>] [--run <file>]
//                          [--notes <file>] [--out <dir>]
//
// Toán tử (§12.3): M-NEG (đảo điều kiện IF), M-ANDOR (AND↔OR), M-DEL
// (xóa một gán), M-CONST (đổi hằng: T#Xs→T#1s/T#10s, int +1), M-EDGE
// (bỏ phát hiện cạnh: <R_TRIG>.Q → mức CLK), M-NC (đảo cực tính đầu vào
// tag trong biểu thức bool), M-ORD (đảo thứ tự hai câu lệnh liền kề).
// Mutant id: M-<OP>-<file-stem>-<line>-<seq> (B55). Liệt kê tất định:
// file tăng dần, offset tăng dần. Lấy mẫu: xáo trộn có seed (mulberry32),
// lấy N đầu. Score = killed / (sample − invalid − equivalent) (B56);
// equivalent đánh dấu bằng tay trong docs/mutation-notes.md.
// Worker = process riêng chạy CLI thật (cwd = bản sao tạm của project),
// exit 0 = sống, 1/2 = chết, 3 = lỗi worker (thử lại 1 lần rồi ghi
// `error`). Baseline (chưa mutant) phải 100% PASS (B57).

import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { compileProject, parseScl } from '@vcs/vendor-siemens';
import { loadProject, nodeFS } from '@vcs/project';
import { toPosixPath, validateRunResult, type RunResult } from '@vcs/testing';
import type { TagDef } from '@vcs/schemas';

const execFileAsync = promisify(execFile);

export type MutantOperator = 'M-NEG' | 'M-ANDOR' | 'M-DEL' | 'M-CONST' | 'M-EDGE' | 'M-NC' | 'M-ORD';

/** Một mutant: splice text duy nhất trên một file SCL. */
export interface Mutant {
  id: string;
  operator: MutantOperator;
  /** Đường dẫn repo-relative của file SCL (vd `plc/OB1.scl`). */
  file: string;
  line: number;
  col: number;
  description: string;
  /** Vị trí splice (offset tuyệt đối trong file). */
  offset: number;
  /** Độ dài text gốc bị thay. */
  length: number;
  /** Text thay vào. */
  replacement: string;
}

export type MutantStatus = 'killed' | 'alive' | 'invalid' | 'error' | 'equivalent';

export interface MutantRunResult {
  id: string;
  operator: MutantOperator;
  file: string;
  line: number;
  description: string;
  /** Kết quả worker: killed / alive / invalid / error. */
  status: Exclude<MutantStatus, 'equivalent'>;
  /** Exit code CLI thật (0 sống, 1/2 chết, 3 lỗi worker). */
  exitCode?: number | undefined;
  /** Lý do invalid/error (vd diagnostic compile). */
  reason?: string | undefined;
  /** Số test FAIL/ERROR (khi killed). */
  failedTests?: number | undefined;
  /** Wall ms của worker. */
  wallMs?: number | undefined;
}

export interface MutationRunFile {
  schema: 'mutation-run/v1';
  project: string;
  sample: number;
  seed: number;
  totalMutants: number;
  baseline: { exitCode: number; passed: number; total: number };
  results: MutantRunResult[];
}

export interface MutationReport {
  schema: 'mutation-report/v1';
  project: string;
  sample: number;
  seed: number;
  totalMutants: number;
  invalid: number;
  equivalent: number;
  killed: number;
  alive: number;
  error: number;
  /** Score = killed / (sample − invalid − equivalent), null khi mẫu số 0. */
  score: number | null;
  threshold: number;
  passed: boolean;
  living: { id: string; operator: MutantOperator; file: string; line: number; description: string; classification: string }[];
}

/** Trễ lan truyền không dùng ở đây — hằng số cho M-CONST (theo §12.3). */
export const MUTATION_TIMEOUT_MS = 120_000;
export const MUTATION_THRESHOLD = 0.9;

const SCL_EXT = '.scl';

/** PRNG có seed (mulberry32) — tất định, không phụ thuộc Math.random. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Xáo trộn Fisher–Yates có seed — cùng seed + cùng đầu vào → cùng thứ tự. */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  const rand = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

/** Áp một splice vào text: thay [offset, offset+length) bằng replacement. */
export function applySplice(text: string, offset: number, length: number, replacement: string): string {
  return text.slice(0, offset) + replacement + text.slice(offset + length);
}

/** Áp một mutant vào nội dung file. */
export function applyMutant(text: string, mutant: Mutant): string {
  return applySplice(text, mutant.offset, mutant.length, mutant.replacement);
}

// --- AST (kiểu suy ra từ ParseResult — không import tên type từ package) ---

type AstNode = Record<string, unknown> & { kind: string; loc: { offset: number; length: number; line: number; col: number; endLine: number; endCol: number } };

function isNode(v: unknown): v is AstNode {
  return v !== null && typeof v === 'object' && 'kind' in v && 'loc' in v;
}

/** SclLValue ({base, path, loc}) không có field `kind` nên isNode() sai —
 *  kiểm tra riêng: có `base`, `path`, `loc`. */
type LValueLike = { base: unknown; path: unknown; loc: AstNode['loc'] };
function isLValue(v: unknown): v is LValueLike {
  return (
    v !== null &&
    typeof v === 'object' &&
    'base' in v &&
    'path' in v &&
    'loc' in v &&
    (v as { loc: unknown }).loc !== null &&
    typeof (v as { loc: unknown }).loc === 'object' &&
    'offset' in ((v as { loc: unknown }).loc as Record<string, unknown>)
  );
}

function nodeText(src: string, node: { loc: AstNode['loc'] }): string {
  return src.slice(node.loc.offset, node.loc.offset + node.loc.length);
}

/** Duyệt cây AST theo chiều sâu, gọi fn cho mọi node (kèm node cha). */
function walkAst(node: unknown, parent: AstNode | undefined, fn: (node: AstNode, parent: AstNode | undefined) => void): void {
  if (Array.isArray(node)) {
    for (const item of node) walkAst(item, parent, fn);
    return;
  }
  if (!isNode(node)) return;
  fn(node, parent);
  for (const [key, value] of Object.entries(node)) {
    if (key === 'loc' || key === 'kind') continue;
    walkAst(value, node, fn);
  }
}

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z0-9_]/.test(ch);
}

/** Tìm từ khóa/ toán tử (whole word) trong [from, to). Trả offset hoặc -1. */
function findWord(src: string, word: string, from: number, to: number): number {
  let i = src.indexOf(word, from);
  while (i >= 0 && i + word.length <= to) {
    const before = src[i - 1];
    const after = src[i + word.length];
    if (!isWordChar(before) && !isWordChar(after)) return i;
    i = src.indexOf(word, i + 1);
  }
  return -1;
}

/** Vị trí của `;` kết thúc một câu lệnh: từ end, bỏ qua `)`/khoảng trắng. */
function semicolonAfter(src: string, end: number): number {
  let i = end;
  while (i < src.length && (src[i] === ')' || src[i] === ' ' || src[i] === '\t' || src[i] === '\r' || src[i] === '\n')) {
    if (src[i] === ';') return i;
    i++;
  }
  // `;` có thể ngay sau end (không có `)` chen giữa).
  if (src[i] === ';') return i;
  return -1;
}

/** Span đầy đủ của một điều kiện IF: từ sau `IF` tới `THEN` (whole word,
 *  ở độ sâu ngoặc 0). AST loc có thể thiếu dấu `)` cuối khi toán hạng cuối
 *  có ngoặc — quét text thật mới lấy đủ span. */
function ifConditionSpan(src: string, ifNode: AstNode): { offset: number; length: number } {
  let i = ifNode.loc.offset + 2; // sau `IF`
  while (i < src.length && /\s/.test(src[i]!)) i++;
  const condStart = i;
  let depth = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (depth === 0 && src.slice(i, i + 4) === 'THEN' && !isWordChar(src[i - 1]) && !isWordChar(src[i + 4])) {
      let end = i;
      while (end > condStart && /\s/.test(src[end - 1]!)) end--;
      return { offset: condStart, length: end - condStart };
    }
    i++;
  }
  throw new Error(`mutate-scl: không tìm thấy THEN cho IF tại offset ${String(ifNode.loc.offset)}`);
}

/** Span đầy đủ của điều kiện ELSIF: từ sau `ELSIF` tới `THEN`. */
function elsifConditionSpan(src: string, elsifLoc: { offset: number }): { offset: number; length: number } {
  let i = elsifLoc.offset + 5; // sau `ELSIF`
  while (i < src.length && /\s/.test(src[i]!)) i++;
  const condStart = i;
  let depth = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (depth === 0 && src.slice(i, i + 4) === 'THEN' && !isWordChar(src[i - 1]) && !isWordChar(src[i + 4])) {
      let end = i;
      while (end > condStart && /\s/.test(src[end - 1]!)) end--;
      return { offset: condStart, length: end - condStart };
    }
    i++;
  }
  throw new Error(`mutate-scl: không tìm thấy THEN cho ELSIF tại offset ${String(elsifLoc.offset)}`);
}

// --- Liệt kê mutant ---

/** Đổi hằng thời gian: T#Xs → T#1s (X>1) hoặc T#10s (X=1), giữ đơn vị. */
export function mutateTimeLiteral(raw: string): string | undefined {
  const m = /^T#(\d+(?:\.\d+)?)(ms|s|m|h|d)$/.exec(raw);
  if (!m) return undefined;
  const value = Number(m[1]);
  const unit = m[2]!;
  return value > 1 ? `T#1${unit}` : `T#10${unit}`;
}

/** Đổi hằng số nguyên: n → n+1 (±1 bước, §12.3). */
export function mutateIntLiteral(raw: string): string | undefined {
  if (!/^-?\d+$/.test(raw)) return undefined;
  return String(Number(raw) + 1);
}

interface ListCtx {
  src: string;
  stem: string;
  relPath: string;
  mutants: Mutant[];
  seq: Map<string, number>;
  /** Tên instance R_TRIG trong block hiện tại (M-EDGE). */
  edgeInstances: Map<string, string>;
}

function pushMutant(ctx: ListCtx, op: MutantOperator, node: AstNode, offset: number, length: number, replacement: string, description: string): void {
  const key = `${op}:${String(node.loc.line)}`;
  const n = (ctx.seq.get(key) ?? 0) + 1;
  ctx.seq.set(key, n);
  ctx.mutants.push({
    id: `${op}-${ctx.stem}-${String(node.loc.line)}-${String(n)}`,
    operator: op,
    file: ctx.relPath,
    line: node.loc.line,
    col: node.loc.col,
    description,
    offset,
    length,
    replacement,
  });
}

/** Thu thập tên instance R_TRIG từ các VAR section của block (M-EDGE). */
function collectEdgeInstances(block: AstNode): Map<string, string> {
  const out = new Map<string, string>();
  const sections = block['varSections'];
  if (!Array.isArray(sections)) return out;
  for (const section of sections) {
    if (!isNode(section)) continue;
    const decls = section['decls'];
    if (!Array.isArray(decls)) continue;
    for (const decl of decls) {
      // VarDecl ({name, type, init?, loc}) không có field `kind` — kiểm tra
      // trực tiếp, không dùng isNode().
      if (decl === null || typeof decl !== 'object') continue;
      const d = decl as Record<string, unknown>;
      const type = d['type'];
      if (isNode(type) && type.kind === 'named' && typeof type['name'] === 'string' && type['name'] === 'R_TRIG' && typeof d['name'] === 'string') {
        out.set(d['name'], '');
      }
    }
  }
  return out;
}

/** Tìm lời gọi R_TRIG (CallStmt) và ghi lại text nguồn của CLK (M-EDGE). */
function collectEdgeClk(ctx: ListCtx, block: AstNode): void {
  walkAst(block['body'], undefined, (node) => {
    if (node.kind !== 'call') return;
    const callee = node['callee'];
    if (!isNode(callee) || callee.kind !== 'local' || typeof callee['name'] !== 'string') return;
    const inst = callee['name'];
    if (!ctx.edgeInstances.has(inst)) return;
    const args = node['args'];
    if (!Array.isArray(args)) return;
    for (const arg of args) {
      if (!isNode(arg) || arg.kind !== 'named' || arg['name'] !== 'CLK') continue;
      const value = arg['value'];
      if (isNode(value)) ctx.edgeInstances.set(inst, nodeText(ctx.src, value));
    }
  });
}

/** Liệt kê các cặp câu lệnh liền kề trong một danh sách (M-ORD). */
function listOrdInList(ctx: ListCtx, stmts: AstNode[]): void {
  for (let i = 0; i + 1 < stmts.length; i++) {
    const a = stmts[i]!;
    const b = stmts[i + 1]!;
    const aSemi = semicolonAfter(ctx.src, a.loc.offset + a.loc.length);
    const bSemi = semicolonAfter(ctx.src, b.loc.offset + b.loc.length);
    if (aSemi < 0 || bSemi < 0) continue;
    const aText = ctx.src.slice(a.loc.offset, aSemi + 1);
    const bText = ctx.src.slice(b.loc.offset, bSemi + 1);
    const inter = ctx.src.slice(aSemi + 1, b.loc.offset);
    pushMutant(
      ctx,
      'M-ORD',
      a,
      a.loc.offset,
      bSemi + 1 - a.loc.offset,
      bText + inter + aText,
      `đảo thứ tự 2 câu lệnh (dòng ${String(a.loc.line)}/${String(b.loc.line)})`,
    );
  }
}

/** Duyệt các câu lệnh trong body (đệ quy vào IF/FOR/WHILE/REPEAT/CASE). */
function visitStmts(ctx: ListCtx, stmts: unknown): void {
  if (!Array.isArray(stmts)) return;
  const nodes = stmts.filter(isNode);
  listOrdInList(ctx, nodes);
  for (const stmt of nodes) visitStmt(ctx, stmt);
}

function visitStmt(ctx: ListCtx, stmt: AstNode): void {
  switch (stmt.kind) {
    case 'if': {
      // M-NEG: điều kiện IF (span thật qua quét THEN).
      const span = ifConditionSpan(ctx.src, stmt);
      const condText = ctx.src.slice(span.offset, span.offset + span.length);
      const notAt = findWord(condText, 'NOT', 0, condText.length);
      if (notAt === 0 || (notAt > 0 && condText.slice(0, notAt).trim() === '')) {
        // Điều kiện đã phủ định → xóa NOT.
        const notStart = span.offset + notAt;
        let notEnd = notStart + 3;
        while (notEnd < ctx.src.length && /\s/.test(ctx.src[notEnd]!)) notEnd++;
        pushMutant(ctx, 'M-NEG', stmt, notStart, notEnd - notStart, '', `xóa NOT trong điều kiện IF (dòng ${String(stmt.loc.line)})`);
      } else {
        pushMutant(ctx, 'M-NEG', stmt, span.offset, span.length, `NOT (${condText})`, `phủ định điều kiện IF (dòng ${String(stmt.loc.line)})`);
      }
      // Đệ quy vào các nhánh.
      visitStmts(ctx, stmt['then']);
      const elsif = stmt['elsif'];
      if (Array.isArray(elsif)) {
        for (const arm of elsif) {
          if (!isNode(arm)) continue;
          const armSpan = elsifConditionSpan(ctx.src, arm['loc']);
          const armText = ctx.src.slice(armSpan.offset, armSpan.offset + armSpan.length);
          const armNot = findWord(armText, 'NOT', 0, armText.length);
          if (armNot === 0 || (armNot > 0 && armText.slice(0, armNot).trim() === '')) {
            const notStart = armSpan.offset + armNot;
            let notEnd = notStart + 3;
            while (notEnd < ctx.src.length && /\s/.test(ctx.src[notEnd]!)) notEnd++;
            pushMutant(ctx, 'M-NEG', arm, notStart, notEnd - notStart, '', `xóa NOT trong điều kiện ELSIF (dòng ${String(stmt.loc.line)})`);
          } else {
            pushMutant(ctx, 'M-NEG', arm, armSpan.offset, armSpan.length, `NOT (${armText})`, `phủ định điều kiện ELSIF (dòng ${String(stmt.loc.line)})`);
          }
          visitStmts(ctx, arm['body']);
        }
      }
      visitStmts(ctx, stmt['else']);
      // Duyệt biểu thức trong điều kiện (M-ANDOR / M-NC / M-CONST).
      visitExpr(ctx, stmt['cond'], stmt);
      break;
    }
    case 'assign': {
      // M-DEL: xóa cả câu gán (tới hết `;`).
      const end = stmt.loc.offset + stmt.loc.length;
      const semi = semicolonAfter(ctx.src, end);
      if (semi >= 0) {
        const target = stmt['target'];
        const targetText = isLValue(target) ? nodeText(ctx.src, target) : '';
        pushMutant(ctx, 'M-DEL', stmt, stmt.loc.offset, semi + 1 - stmt.loc.offset, '', `xóa gán ${targetText}`);
      }
      visitExpr(ctx, stmt['value'], stmt);
      break;
    }
    case 'call': {
      // Lời gọi FB/FC — duyệt các arg (M-CONST trong arg, M-NC không áp
      // cho arg trực tiếp vì parent là named-arg, không phải binary).
      const args = stmt['args'];
      if (Array.isArray(args)) {
        for (const arg of args) {
          if (!isNode(arg)) continue;
          visitExpr(ctx, arg['value'], arg);
        }
      }
      break;
    }
    case 'for':
    case 'while':
    case 'repeat': {
      visitExpr(ctx, stmt['cond'] ?? stmt['from'], stmt);
      visitStmts(ctx, stmt['body']);
      break;
    }
    case 'case': {
      visitExpr(ctx, stmt['sel'], stmt);
      const arms = stmt['arms'];
      if (Array.isArray(arms)) {
        for (const arm of arms) {
          if (isNode(arm)) visitStmts(ctx, arm['body']);
        }
      }
      visitStmts(ctx, stmt['else']);
      break;
    }
    default: {
      // exit/continue/return/empty: không có biểu thức.
      break;
    }
  }
}

function visitExpr(ctx: ListCtx, expr: unknown, parent: AstNode | undefined): void {
  if (!isNode(expr)) return;
  switch (expr.kind) {
    case 'binary': {
      const op = typeof expr['op'] === 'string' ? expr['op'] : '';
      const left = expr['left'];
      const right = expr['right'];
      if ((op === 'AND' || op === 'OR') && isNode(left) && isNode(right)) {
        // M-ANDOR: thay đúng từ toán tử nằm giữa left và right.
        const betweenStart = left.loc.offset + left.loc.length;
        const betweenEnd = right.loc.offset;
        const at = findWord(ctx.src, op, betweenStart, betweenEnd);
        if (at >= 0) {
          pushMutant(ctx, 'M-ANDOR', expr, at, op.length, op === 'AND' ? 'OR' : 'AND', `${op} → ${op === 'AND' ? 'OR' : 'AND'} (dòng ${String(expr.loc.line)})`);
        }
      }
      visitExpr(ctx, left, expr);
      visitExpr(ctx, right, expr);
      break;
    }
    case 'unary': {
      visitExpr(ctx, expr['operand'], expr);
      break;
    }
    case 'literal': {
      const lit = expr['literal'];
      if (isNode(lit)) {
        const litKind = typeof lit['kind'] === 'string' ? lit['kind'] : '';
        const raw = typeof lit['raw'] === 'string' ? lit['raw'] : '';
        if (litKind === 'time') {
          const rep = mutateTimeLiteral(raw);
          if (rep !== undefined) {
            pushMutant(ctx, 'M-CONST', expr, lit.loc.offset, lit.loc.length, rep, `đổi hằng thời gian ${raw} → ${rep}`);
          }
        } else if (litKind === 'int') {
          const rep = mutateIntLiteral(raw);
          if (rep !== undefined) {
            pushMutant(ctx, 'M-CONST', expr, lit.loc.offset, lit.loc.length, rep, `đổi hằng số ${raw} → ${rep}`);
          }
        }
      }
      break;
    }
    case 'ref': {
      // M-EDGE: <R_TRIG>.Q → mức CLK.
      // M-NC: đảo cực tính đầu vào tag trong biểu thức bool.
      const lvalue = expr['ref'];
      if (isLValue(lvalue)) {
        const base = lvalue['base'];
        const path = lvalue['path'];
        if (isNode(base) && base.kind === 'local' && typeof base['name'] === 'string') {
          const inst = base['name'];
          if (ctx.edgeInstances.has(inst) && Array.isArray(path) && path.length === 1 && isNode(path[0]) && path[0]['kind'] === 'member' && path[0]['name'] === 'Q') {
            const clk = ctx.edgeInstances.get(inst) ?? '';
            if (clk !== '') {
              pushMutant(ctx, 'M-EDGE', expr, expr.loc.offset, expr.loc.length, clk, `bỏ phát hiện cạnh ${inst}.Q → mức ${clk}`);
            }
          }
        }
        if (isNode(base) && base.kind === 'global' && typeof base['name'] === 'string') {
          // Chỉ khi ref là toán hạng bool trực tiếp (parent là AND/OR/NOT
          // hoặc điều kiện IF) — không đụng arg lời gọi FB hay so sánh.
          const inBoolCtx =
            parent !== undefined &&
            ((parent.kind === 'binary' && (parent['op'] === 'AND' || parent['op'] === 'OR')) ||
              parent.kind === 'unary' ||
              parent.kind === 'if');
          if (inBoolCtx) {
            const refText = nodeText(ctx.src, expr);
            pushMutant(ctx, 'M-NC', expr, expr.loc.offset, expr.loc.length, `NOT (${refText})`, `đảo cực tính đầu vào "${base['name']}"`);
          }
        }
      }
      break;
    }
    case 'call': {
      const args = expr['args'];
      if (Array.isArray(args)) {
        for (const arg of args) {
          if (isNode(arg)) visitExpr(ctx, arg['value'], arg);
        }
      }
      break;
    }
    default:
      break;
  }
}

/** Liệt kê mutant của một file SCL (tất định: theo offset tăng dần). */
export function listMutantsInFile(relPath: string, src: string): Mutant[] {
  const stem = basename(relPath, SCL_EXT);
  const parsed = parseScl(src, relPath);
  const ctx: ListCtx = {
    src,
    stem,
    relPath,
    mutants: [],
    seq: new Map(),
    edgeInstances: new Map(),
  };
  const blocks = parsed.ast.blocks;
  for (const block of blocks) {
    ctx.edgeInstances = collectEdgeInstances(block as unknown as AstNode);
    collectEdgeClk(ctx, block as unknown as AstNode);
    const body = (block as unknown as AstNode)['body'];
    visitStmts(ctx, body);
  }
  ctx.mutants.sort((a, b) => a.offset - b.offset || a.id.localeCompare(b.id));
  return ctx.mutants;
}

/** Liệt kê tất cả file .scl trong project (đệ quy, sắp xếp theo path). */
export async function listSclFiles(projectDir: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
        await walk(full);
      } else if (entry.isFile() && entry.name.endsWith(SCL_EXT)) {
        // Chuẩn hóa về POSIX: `relative` trả `\` trên Windows — `rel`
        // nhúng vào Mutant.file / sclFiles[].path rồi so `===` với
        // literal `/` (`plc/FB_Delay.scl`) nên `find` trượt (winfix PR #70).
        out.push(toPosixPath(relative(projectDir, full)));
      }
    }
  };
  await walk(projectDir);
  out.sort();
  return out;
}

/** Liệt kê mutant của toàn bộ project (file tăng dần, offset tăng dần). */
export async function listMutants(projectDir: string): Promise<Mutant[]> {
  const files = await listSclFiles(projectDir);
  const all: Mutant[] = [];
  for (const rel of files) {
    const src = await readFile(join(projectDir, rel), 'utf8');
    all.push(...listMutantsInFile(rel, src));
  }
  return all;
}

// --- Kiểm tra tính hợp lệ (parse + compile lại) ---

export interface ProjectCtx {
  projectDir: string;
  tags: readonly TagDef[];
  sclFiles: { path: string; text: string }[];
}

/** Nạp project 1 lần: tags + nội dung các file .scl (cho check + worker). */
export async function loadProjectCtx(projectDir: string): Promise<ProjectCtx> {
  const model = await loadProject(nodeFS(projectDir));
  const files = await listSclFiles(projectDir);
  const sclFiles: { path: string; text: string }[] = [];
  for (const rel of files) {
    sclFiles.push({ path: rel, text: await readFile(join(projectDir, rel), 'utf8') });
  }
  return { projectDir, tags: model.tags, sclFiles };
}

/** Kiểm tra một mutant có compile được không (parse + compile toàn project).
 *  Trả `undefined` khi hợp lệ, hoặc lý do invalid khi có diagnostic lỗi. */
export function checkMutantValid(ctx: ProjectCtx, mutant: Mutant): string | undefined {
  const files = ctx.sclFiles.map((f) =>
    f.path === mutant.file ? { path: f.path, text: applyMutant(f.text, mutant) } : { path: f.path, text: f.text },
  );
  const parsed = parseScl(
    files.find((f) => f.path === mutant.file)?.text ?? '',
    mutant.file,
  );
  const parseErrors = parsed.diagnostics.filter((d) => d.severity === 'error');
  if (parseErrors.length > 0) {
    return `parse: ${parseErrors.map((d) => d.message).join('; ')}`;
  }
  const compiled = compileProject(files, { tags: ctx.tags });
  const errors = compiled.diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0) {
    return `compile: ${errors.map((d) => `${d.code}: ${d.message}`).join('; ')}`;
  }
  return undefined;
}

// --- Runner (baseline + worker) ---

export interface CliRunOutcome {
  exitCode: number;
  passed: number;
  failed: number;
  errored: number;
  total: number;
  wallMs: number;
  stdout: string;
}

function repoRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..');
}

/** Chạy CLI thật (`vcs test --report <tmp> --format json`) trên một thư mục
 *  project, cwd = thư mục đó. Đọc kết quả từ <reportDir>/results.json.
 *  Trả exit code + số liệu summary (pass/fail/error/total). */
export async function runCliTest(projectDir: string, reportDir: string, timeoutMs: number): Promise<CliRunOutcome> {
  const root = repoRoot();
  const tsx = join(root, 'node_modules', '.bin', 'tsx');
  const cli = join(root, 'apps', 'cli', 'src', 'index.ts');
  const started = Date.now();
  let exitCode = 0;
  let stdout = '';
  try {
    const { stdout: out } = await execFileAsync(tsx, [cli, 'test', '--report', reportDir, '--format', 'json'], {
      cwd: projectDir,
      timeout: timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
      shell: true,
    });
    stdout = out;
  } catch (err) {
    const e = err as { code?: number | string; stdout?: string; killed?: boolean };
    stdout = typeof e.stdout === 'string' ? e.stdout : '';
    // Timeout: execFile đặt code = 'ETIMEDOUT' hoặc killed = true.
    if (e.killed === true || e.code === 'ETIMEDOUT') {
      return { exitCode: -2, passed: 0, failed: 0, errored: 0, total: 0, wallMs: Date.now() - started, stdout };
    }
    exitCode = typeof e.code === 'number' ? e.code : -1;
  }
  const wallMs = Date.now() - started;
  const counts = await readResultsJson(reportDir);
  return { ...counts, exitCode, wallMs, stdout };
}

/** Đọc summary từ <reportDir>/results.json (đã validate bằng schema). */
async function readResultsJson(reportDir: string): Promise<{ passed: number; failed: number; errored: number; total: number }> {
  const empty = { passed: 0, failed: 0, errored: 0, total: 0 };
  try {
    const text = await readFile(join(reportDir, 'results.json'), 'utf8');
    const validated = validateRunResult(JSON.parse(text) as unknown);
    if (!validated.ok) return empty;
    const s = (validated.value as RunResult).summary;
    return { passed: s.pass, failed: s.fail, errored: s.error, total: s.total };
  } catch {
    return empty;
  }
}

/** Sao chép project sang thư mục tạm (cho worker). */
export async function copyProjectToTemp(projectDir: string): Promise<string> {
  const tmp = await mkdtemp(join(tmpdir(), 'vcs-mutant-'));
  await cp(projectDir, tmp, { recursive: true, filter: (src) => !src.includes('node_modules') });
  return tmp;
}

/** Chạy 1 mutant bằng worker (process riêng). Trả kết quả (killed/alive/error). */
export async function runMutantWorker(
  ctx: ProjectCtx,
  mutant: Mutant,
  timeoutMs: number,
): Promise<{ status: 'killed' | 'alive' | 'error'; exitCode?: number; failedTests?: number; wallMs?: number; reason?: string }> {
  const tmpDir = await copyProjectToTemp(ctx.projectDir);
  try {
    // Splice mutant vào bản sao.
    const target = join(tmpDir, mutant.file);
    const original = await readFile(target, 'utf8');
    await writeFile(target, applyMutant(original, mutant), 'utf8');
    const reportDir = await mkdtemp(join(tmpdir(), 'vcs-mutant-report-'));
    const outcome = await runCliTest(tmpDir, reportDir, timeoutMs);
    await rm(reportDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    if (outcome.exitCode === 0) {
      return { status: 'alive', exitCode: 0, wallMs: outcome.wallMs };
    }
    if (outcome.exitCode === 1 || outcome.exitCode === 2) {
      return { status: 'killed', exitCode: outcome.exitCode, failedTests: outcome.failed + outcome.errored, wallMs: outcome.wallMs };
    }
    // exit 3 (param/load) hoặc timeout (-2) hoặc lỗi khác → worker error.
    return { status: 'error', exitCode: outcome.exitCode, wallMs: outcome.wallMs, reason: `worker exit ${String(outcome.exitCode)}` };
  } finally {
    // Windows: worker bị kill do timeout còn giữ file → EBUSY khi rmdir;
    // maxRetries/retryDelay chờ handle nhả (gate P6.3.4, đỏ 2 lượt CI).
    await rm(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

/** Chạy toàn bộ mẫu: baseline + từng mutant (song song theo workers).
 *  Trả MutationRunFile (chưa tính equivalent — report làm sau). */
export async function runSample(
  ctx: ProjectCtx,
  mutants: readonly Mutant[],
  opts: { sample: number; seed: number; workers: number; timeoutMs?: number; onProgress?: (done: number, total: number) => void },
): Promise<MutationRunFile> {
  const timeoutMs = opts.timeoutMs ?? MUTATION_TIMEOUT_MS;
  const shuffled = seededShuffle(mutants, opts.seed);
  const sample = shuffled.slice(0, opts.sample);
  // Baseline: project gốc phải 100% PASS (TC-P37-2).
  const baselineTmp = await copyProjectToTemp(ctx.projectDir);
  const baselineReport = await mkdtemp(join(tmpdir(), 'vcs-mutant-baseline-'));
  const baselineOutcome = await runCliTest(baselineTmp, baselineReport, timeoutMs);
  await rm(baselineTmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  await rm(baselineReport, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  const baseline = { exitCode: baselineOutcome.exitCode, passed: baselineOutcome.passed, total: baselineOutcome.total };
  if (baselineOutcome.exitCode !== 0 || baselineOutcome.failed + baselineOutcome.errored > 0) {
    throw new Error(
      `mutate-scl: baseline không 100% PASS (exit ${String(baselineOutcome.exitCode)}, passed ${String(baselineOutcome.passed)}/${String(baselineOutcome.total)}) — dừng theo TC-P37-2`,
    );
  }
  const results: MutantRunResult[] = [];
  const workerCount = Math.max(1, Math.min(opts.workers, cpus().length));
  // Hàng đợi đơn giản: workerCount task chạy song song.
  let next = 0;
  let done = 0;
  const runOne = async (): Promise<void> => {
    while (next < sample.length) {
      const idx = next++;
      const mutant = sample[idx]!;
      const invalidReason = checkMutantValid(ctx, mutant);
      if (invalidReason !== undefined) {
        results.push({
          id: mutant.id,
          operator: mutant.operator,
          file: mutant.file,
          line: mutant.line,
          description: mutant.description,
          status: 'invalid',
          reason: invalidReason,
        });
      } else {
        let r = await runMutantWorker(ctx, mutant, timeoutMs);
        if (r.status === 'error') {
          // Thử lại 1 lần (B54).
          r = await runMutantWorker(ctx, mutant, timeoutMs);
        }
        results.push({
          id: mutant.id,
          operator: mutant.operator,
          file: mutant.file,
          line: mutant.line,
          description: mutant.description,
          status: r.status,
          exitCode: r.exitCode,
          reason: r.reason,
          failedTests: r.failedTests,
          wallMs: r.wallMs,
        });
      }
      done++;
      opts.onProgress?.(done, sample.length);
    }
  };
  await Promise.all(Array.from({ length: workerCount }, () => runOne()));
  // Sắp xếp kết quả theo id cho tất định.
  results.sort((a, b) => a.id.localeCompare(b.id));
  return {
    schema: 'mutation-run/v1',
    project: ctx.projectDir,
    sample: opts.sample,
    seed: opts.seed,
    totalMutants: mutants.length,
    baseline,
    results,
  };
}

// --- Bảng equivalent (docs/mutation-notes.md) ---

/** Phân loại một mutant sống, đọc từ docs/mutation-notes.md. */
export interface EquivalentEntry {
  id: string;
  classification: 'equivalent' | 'thiếu test';
  reason: string;
}

/** Parse bảng trong docs/mutation-notes.md.
 *  Định dạng: bảng Markdown với các cột `| id | phân loại | lý do |`
 *  (phân loại = `equivalent` hoặc `thiếu test`). */
export function parseEquivalentNotes(notesText: string): Map<string, EquivalentEntry> {
  const out = new Map<string, EquivalentEntry>();
  for (const line of notesText.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const cells = trimmed
      .split('|')
      .map((c) => c.trim())
      .filter((c) => c !== '');
    if (cells.length < 3) continue;
    const id = cells[0]!;
    if (!/^M-(NEG|ANDOR|DEL|CONST|EDGE|NC|ORD)-/.test(id)) continue;
    const classification = cells[1]!;
    if (classification !== 'equivalent' && classification !== 'thiếu test') continue;
    out.set(id, { id, classification, reason: cells[2] ?? '' });
  }
  return out;
}

/** Tính báo cáo từ kết quả chạy + bảng equivalent (B56). */
export function buildMutationReport(
  run: MutationRunFile,
  notes: Map<string, EquivalentEntry>,
): MutationReport {
  let invalid = 0;
  let equivalent = 0;
  let killed = 0;
  let alive = 0;
  let error = 0;
  const living: MutationReport['living'] = [];
  for (const r of run.results) {
    if (r.status === 'invalid') invalid++;
    else if (r.status === 'killed') killed++;
    else if (r.status === 'error') error++;
    else {
      const entry = notes.get(r.id);
      if (entry?.classification === 'equivalent') {
        equivalent++;
      } else {
        alive++;
      }
      living.push({
        id: r.id,
        operator: r.operator,
        file: r.file,
        line: r.line,
        description: r.description,
        classification: entry?.classification ?? 'chưa phân loại',
      });
    }
  }
  const denominator = run.sample - invalid - equivalent;
  const score = denominator > 0 ? killed / denominator : null;
  return {
    schema: 'mutation-report/v1',
    project: run.project,
    sample: run.sample,
    seed: run.seed,
    totalMutants: run.totalMutants,
    invalid,
    equivalent,
    killed,
    alive,
    error,
    score,
    threshold: MUTATION_THRESHOLD,
    passed: score !== null && score >= MUTATION_THRESHOLD,
    living,
  };
}

/** Render mutation.html (bảng tĩnh, tất định). */
export function renderMutationHtml(report: MutationReport): string {
  const pct = report.score === null ? '—' : `${(report.score * 100).toFixed(1)}%`;
  const rows = report.living
    .map(
      (m) =>
        `      <tr><td>${m.id}</td><td>${m.operator}</td><td>${m.file}:${String(m.line)}</td><td>${m.description}</td><td>${m.classification}</td></tr>`,
    )
    .join('\n');
  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<title>Mutation report — crusher-sequence</title>
<style>
body { font-family: system-ui, sans-serif; margin: 2rem; }
table { border-collapse: collapse; }
td, th { border: 1px solid #999; padding: 4px 8px; text-align: left; }
</style>
</head>
<body>
<h1>Mutation report — crusher-sequence</h1>
<p>Mẫu: ${String(report.sample)} mutant (seed ${String(report.seed)}) trên tổng ${String(report.totalMutants)} mutant.</p>
<p>Score: <strong>${pct}</strong> (ngưỡng ${(report.threshold * 100).toFixed(0)}%) — ${report.passed ? 'ĐẠT' : 'KHÔNG ĐẠT'}.</p>
<p>Killed: ${String(report.killed)} · Alive: ${String(report.alive)} · Equivalent: ${String(report.equivalent)} · Invalid: ${String(report.invalid)} · Error: ${String(report.error)}.</p>
<h2>Mutant sống</h2>
<table>
<thead><tr><th>ID</th><th>Toán tử</th><th>Vị trí</th><th>Mô tả</th><th>Phân loại</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>
</body>
</html>
`;
}

// --- CLI ---

function parseArgs(argv: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      out.set(key, next);
      i++;
    } else {
      out.set(key, 'true');
    }
  }
  return out;
}

function usage(): string {
  return [
    'mutate-scl — mutation check cho demo crusher-sequence (M3 §12.3, P3.7)',
    '',
    '  pnpm mutate-scl list [--project <dir>]',
    '  pnpm mutate-scl run [--project <dir>] [--sample N] [--seed N] [--workers N] [--out <file>]',
    '  pnpm mutate-scl report [--project <dir>] [--run <file>] [--notes <file>] [--out <dir>]',
    '',
    'Mặc định: --project examples/crusher-sequence, --sample 100, --seed 1,',
    '--workers min(4, cpu), --out examples/crusher-sequence/reports/mutation-run.json,',
    '--notes docs/mutation-notes.md, --out (report) examples/crusher-sequence/reports/.',
  ].join('\n');
}

async function main(): Promise<void> {
  const [cmd, ...rest] = process.argv.slice(2);
  const args = parseArgs(rest);
  const root = repoRoot();
  const projectDir = resolve(root, args.get('project') ?? 'examples/crusher-sequence');
  if (cmd === 'list') {
    const mutants = await listMutants(projectDir);
    for (const m of mutants) {
      console.log(`${m.id}\t${m.operator}\t${m.file}:${String(m.line)}\t${m.description}`);
    }
    const byOp = new Map<string, number>();
    for (const m of mutants) byOp.set(m.operator, (byOp.get(m.operator) ?? 0) + 1);
    console.log(`\nTổng: ${String(mutants.length)} mutant`);
    for (const op of [...byOp.keys()].sort()) {
      console.log(`  ${op}: ${String(byOp.get(op))}`);
    }
    return;
  }
  if (cmd === 'run') {
    const sample = Number(args.get('sample') ?? '100');
    const seed = Number(args.get('seed') ?? '1');
    const workers = Number(args.get('workers') ?? String(Math.min(4, cpus().length)));
    const outFile = resolve(root, args.get('out') ?? 'examples/crusher-sequence/reports/mutation-run.json');
    if (!Number.isInteger(sample) || sample <= 0) throw new Error('--sample phải là số nguyên dương');
    if (!Number.isInteger(seed) || seed < 0) throw new Error('--seed phải là số nguyên không âm');
    const mutants = await listMutants(projectDir);
    console.log(`Tổng mutant: ${String(mutants.length)}; mẫu: ${String(sample)} (seed ${String(seed)}); workers: ${String(workers)}`);
    const ctx = await loadProjectCtx(projectDir);
    const run = await runSample(ctx, mutants, {
      sample,
      seed,
      workers,
      onProgress: (done, total) => {
        console.log(`  [${String(done)}/${String(total)}]`);
      },
    });
    await mkdir(dirname(outFile), { recursive: true });
    await writeFile(outFile, JSON.stringify(run, null, 2) + '\n', 'utf8');
    const killed = run.results.filter((r) => r.status === 'killed').length;
    const alive = run.results.filter((r) => r.status === 'alive').length;
    const invalid = run.results.filter((r) => r.status === 'invalid').length;
    const error = run.results.filter((r) => r.status === 'error').length;
    console.log(`Baseline: ${String(run.baseline.passed)}/${String(run.baseline.total)} PASS (exit ${String(run.baseline.exitCode)})`);
    console.log(`Kết quả: killed ${String(killed)}, alive ${String(alive)}, invalid ${String(invalid)}, error ${String(error)}`);
    console.log(`Đã ghi: ${outFile}`);
    return;
  }
  if (cmd === 'report') {
    const runFile = resolve(root, args.get('run') ?? 'examples/crusher-sequence/reports/mutation-run.json');
    const notesFile = resolve(root, args.get('notes') ?? 'docs/mutation-notes.md');
    const outDir = resolve(root, args.get('out') ?? 'examples/crusher-sequence/reports');
    const runText = await readFile(runFile, 'utf8');
    const run = JSON.parse(runText) as MutationRunFile;
    let notesText = '';
    try {
      notesText = await readFile(notesFile, 'utf8');
    } catch {
      console.log(`Không có file notes (${notesFile}) — mọi mutant sống đều "chưa phân loại".`);
    }
    const notes = parseEquivalentNotes(notesText);
    const report = buildMutationReport(run, notes);
    await mkdir(outDir, { recursive: true });
    await writeFile(join(outDir, 'mutation.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
    await writeFile(join(outDir, 'mutation.html'), renderMutationHtml(report), 'utf8');
    const pct = report.score === null ? '—' : `${(report.score * 100).toFixed(1)}%`;
    console.log(`Score: ${pct} (ngưỡng ${(report.threshold * 100).toFixed(0)}%) — ${report.passed ? 'ĐẠT' : 'KHÔNG ĐẠT'}`);
    console.log(`Killed ${String(report.killed)} · Alive ${String(report.alive)} · Equivalent ${String(report.equivalent)} · Invalid ${String(report.invalid)} · Error ${String(report.error)}`);
    console.log(`Đã ghi: ${join(outDir, 'mutation.json')}, ${join(outDir, 'mutation.html')}`);
    if (!report.passed) process.exitCode = 1;
    return;
  }
  console.log(usage());
  process.exitCode = 2;
}

main().catch((err: unknown) => {
  console.error(`mutate-scl: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
