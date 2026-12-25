// Lõi thuần mutation SCL — @vcs/testing (M6 §9.12 V11, P6.3.12
// Q1=A docs/plans/P6.3.12.md). Port nguyên từ scripts/mutate-scl.ts
// (M3 §12.3, P3.7): 7 toán tử M-NEG/M-ANDOR/M-DEL/M-CONST/M-EDGE/
// M-NC/M-ORD, id M-<OP>-<file-stem>-<line>-<seq>, splice text tại
// SrcLoc của AST (không AST→SCL printer), lấy mẫu mulberry32,
// score killed/(sample-invalid-equivalent). Không I/O, không parse:
// AST blocks tiêm từ biên (server/script dùng @vcs/vendor-siemens
// parseScl) vì @vcs/testing không phụ thuộc vendor-siemens.
// Script scripts/mutate-scl.ts là vỏ mỏng (IO + worker CLI) dùng lõi này.

export const MUTANT_OPERATORS = [
  'M-NEG',
  'M-ANDOR',
  'M-DEL',
  'M-CONST',
  'M-EDGE',
  'M-NC',
  'M-ORD',
] as const;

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
  /** Text gốc bị thay (diff splice); lõi liệt kê luôn điền. */
  original?: string;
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
    original: ctx.src.slice(offset, offset + length),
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
export function listMutantsInFile(
  relPath: string,
  src: string,
  blocks: readonly unknown[],
): Mutant[] {
  const stem = relPath.split('/').pop()?.replace(/\.scl$/, '') ?? relPath;
  const ctx: ListCtx = {
    src,
    stem,
    relPath,
    mutants: [],
    seq: new Map(),
    edgeInstances: new Map(),
  };
  for (const block of blocks) {
    ctx.edgeInstances = collectEdgeInstances(block as AstNode);
    collectEdgeClk(ctx, block as AstNode);
    const body = (block as AstNode)['body'];
    visitStmts(ctx, body);
  }
  ctx.mutants.sort((a, b) => a.offset - b.offset || a.id.localeCompare(b.id));
  return ctx.mutants;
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


// --- Mẫu + hai score (P6.3.12 Q2=A) ------------------------------------------

/** Phân loại mutant sống (engineer, lý do bắt buộc ở biên service). */
export type MutationClassificationKind =
  | 'equivalent'
  | 'missing-test'
  | 'missing-binding'
  | 'accepted-risk';

export const MUTATION_CLASSIFICATION_KINDS: readonly MutationClassificationKind[] = [
  'equivalent',
  'missing-test',
  'missing-binding',
  'accepted-risk',
];

/**
 * Lấy mẫu tất định: lọc toán tử (vắng = mọi toán tử, pool như CLI
 * cũ) rồi xáo trộn mulberry32(seed) lấy `sample` đầu. Cùng pool +
 * cùng seed → cùng mẫu (score khớp CLI cũ cùng seed).
 */
export function sampleMutants(
  mutants: readonly Mutant[],
  opts: { sample: number; seed: number; operators?: readonly MutantOperator[] },
): Mutant[] {
  const pool =
    opts.operators === undefined || opts.operators.length === 0
      ? mutants
      : mutants.filter((m) => opts.operators?.includes(m.operator));
  return seededShuffle(pool, opts.seed).slice(0, opts.sample);
}

export interface MutationScore {
  /** Số mutant trong mẫu đã chạy (kết quả ghi). */
  sample: number;
  killed: number;
  alive: number;
  invalid: number;
  error: number;
  /** Mutant alive phân loại equivalent hiện hành. */
  equivalent: number;
  /** Score thô killed/(sample-invalid); null khi mẫu số 0. Error vào mẫu số. */
  rawScore: number | null;
  rawDenominator: number;
  /** Score đã phân loại killed/(sample-invalid-equivalent); null khi mẫu số 0. */
  classifiedScore: number | null;
  classifiedDenominator: number;
}

/**
 * Hai score Q2=A từ kết quả + phân loại hiện hành (mutantId → kind).
 * Chỉ phân loại equivalent trên mutant alive mới loại khỏi mẫu số
 * đã phân loại; phân loại trên trạng thái khác bị bỏ qua ở lõi
 * (biên service chặn ghi, verify gói báo lệch riêng).
 */
export function computeMutationScore(
  results: readonly { id: string; status: Exclude<MutantStatus, 'equivalent'> }[],
  classifications: ReadonlyMap<string, MutationClassificationKind> = new Map(),
): MutationScore {
  let killed = 0;
  let alive = 0;
  let invalid = 0;
  let error = 0;
  let equivalent = 0;
  for (const r of results) {
    if (r.status === 'killed') killed += 1;
    else if (r.status === 'invalid') invalid += 1;
    else if (r.status === 'error') error += 1;
    else {
      alive += 1;
      if (classifications.get(r.id) === 'equivalent') equivalent += 1;
    }
  }
  const sample = results.length;
  const rawDenominator = sample - invalid;
  const classifiedDenominator = sample - invalid - equivalent;
  return {
    sample,
    killed,
    alive,
    invalid,
    error,
    equivalent,
    rawScore: rawDenominator > 0 ? killed / rawDenominator : null,
    rawDenominator,
    classifiedScore:
      classifiedDenominator > 0 ? killed / classifiedDenominator : null,
    classifiedDenominator,
  };
}
