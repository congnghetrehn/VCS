// Biên dịch biểu thức M3 (docs/specs/M3-test-automation-spec.md/§5.2).
// Compile → closure `(ctx) => value`; tag/observable resolve thành chỉ số
// (slot) lúc compile; không cấp phát trong lúc đánh giá. Lỗi trả
// Diagnostic[] (không throw): TS-E001/E002/E005, TS-E006 do parser.
//
// History (prev/rose/fell/changed/since): mỗi lời gọi cấp 1 history slot.
// `evaluate()` thuần — đọc history, ghi pending; `commit(nowMs)` cuối bước
// mới cập nhật prev/changedAtMs; `reset()` xóa history. Executor (P3.3)
// gọi evaluate 1 lần/bước rồi commit 1 lần — tất định.
//
// Quyết định tier B (P3.1, ghi ở packages/testing/AGENTS.md + STATE §36):
// - `"X"` (nháy kép): trùng tên tag đã biết → ref; ngược lại → string literal.
//   `'...'` (nháy đơn) luôn là string literal.
// - `eng(tag)`: đổi raw → eng theo TagDef.signal.scaling; tag không có
//   scaling → identity; @obs đã là eng → identity.
// - Chia/modulo cho 0 → 0 (như SCL, M1 §7.2).
// - Lần đánh giá đầu tiên: prev = giá trị hiện tại (rose/fell/changed = false,
//   since = 0).

import { diag, type Diagnostic, type Scaling, type TagValue } from '@vcs/schemas';
import type { BinaryOp, ExprNode, ExprType } from './ast.js';
import { evalMathFunction, EXPR_FUNCTIONS } from './functions.js';
import type { TokenPos } from './lexer.js';
import { parseExpr } from './parser.js';
import {
  ALARM_EXPR_FIELDS,
  routeOfArea,
  suggestClosest,
  type ExprResolver,
  type RefRoute,
  type ResolvedTagInfo,
} from './resolver.js';

export interface ExprRef {
  index: number;
  /** Tên hiển thị: tag / $EQ.role / @EQ.obs. */
  name: string;
  type: ExprType;
  /** Định tuyến B1: fast = I/Q (TagDB), slow = M/DB (introspection), plant = @obs. */
  route: RefRoute;
  scaling?: Scaling;
}

export interface ExprEvalContext {
  nowMs: number;
  /** Giá trị hiện tại theo slot index của refs[]. */
  values: readonly TagValue[];
}

export interface CompiledExpr {
  readonly type: ExprType;
  readonly refs: readonly ExprRef[];
  evaluate(ctx: ExprEvalContext): TagValue;
  /** Cập nhật history sau khi đánh giá xong một bước (gọi đúng 1 lần/bước). */
  commit(nowMs: number): void;
  /** Xóa toàn bộ history (prev = giá trị hiện tại ở lần đánh giá kế). */
  reset(): void;
}

export type CompileResult =
  | { ok: true; compiled: CompiledExpr }
  | { ok: false; diagnostics: Diagnostic[] };

/** raw → eng theo scaling của tag (cùng công thức với plant adapter, không clamp). */
export function rawToEng(raw: number, scaling: Scaling): number {
  const span = scaling.rawMax - scaling.rawMin;
  if (span === 0) return scaling.engMin;
  return scaling.engMin + ((raw - scaling.rawMin) / span) * (scaling.engMax - scaling.engMin);
}

type Evaluator = (ctx: ExprEvalContext) => TagValue;

/** Ép TagValue về boolean (đúng kiểu sau khi check; sai kiểu → false, phòng thủ). */
function asBool(v: TagValue): boolean {
  return v === true;
}

/** Ép TagValue về number (đúng kiểu sau khi check; sai kiểu → 0, phòng thủ). */
function asNum(v: TagValue): number {
  return typeof v === 'number' ? v : 0;
}

interface HistoryState {
  prev: (TagValue | undefined)[];
  hasPrev: boolean[];
  changedAtMs: number[];
  pending: (TagValue | undefined)[];
  dirty: boolean[];
}

function newHistory(size: number): HistoryState {
  return {
    prev: new Array<TagValue | undefined>(size).fill(undefined),
    hasPrev: new Array<boolean>(size).fill(false),
    changedAtMs: new Array<number>(size).fill(0),
    pending: new Array<TagValue | undefined>(size).fill(undefined),
    dirty: new Array<boolean>(size).fill(false),
  };
}

class Compiler {
  private readonly resolver: ExprResolver;
  private readonly file: string | undefined;
  private readonly diagnostics: Diagnostic[] = [];
  private readonly refs: ExprRef[] = [];
  private readonly refIndexByKey = new Map<string, number>();
  /** Node quoted → đã quyết là ref (chỉ số slot) hay string literal. */
  private readonly quotedResolution = new Map<ExprNode, { kind: 'ref'; index: number } | { kind: 'string' }>();
  /** Node quoted đã rơi về string literal (tên không trùng tag nào). */
  private readonly quotedFallback = new Set<ExprNode>();
  /** Số history slot đã cấp. */
  private historySize = 0;
  /** Counter cấp slot ở phase build (cùng thứ tự duyệt với phase check). */
  private buildHistoryNext = 0;

  constructor(resolver: ExprResolver, file: string | undefined) {
    this.resolver = resolver;
    this.file = file;
  }

  compile(ast: ExprNode): CompileResult {
    const type = this.check(ast);
    if (this.diagnostics.length > 0) return { ok: false, diagnostics: this.diagnostics };
    const hist = newHistory(this.historySize);
    const root = this.build(ast, hist);
    const refs = this.refs;
    const compiled: CompiledExpr = {
      type,
      refs,
      evaluate: (ctx) => {
        hist.pending.fill(undefined);
        hist.dirty.fill(false);
        return root(ctx);
      },
      commit: (nowMs) => {
        for (let i = 0; i < hist.dirty.length; i += 1) {
          if (hist.dirty[i] !== true) continue;
          const pending = hist.pending[i];
          if (hist.hasPrev[i] !== true) {
            hist.prev[i] = pending;
            hist.changedAtMs[i] = nowMs;
            hist.hasPrev[i] = true;
          } else if (pending !== hist.prev[i]) {
            hist.prev[i] = pending;
            hist.changedAtMs[i] = nowMs;
          }
          hist.dirty[i] = false;
        }
      },
      reset: () => {
        hist.prev.fill(undefined);
        hist.hasPrev.fill(false);
        hist.changedAtMs.fill(0);
        hist.pending.fill(undefined);
        hist.dirty.fill(false);
      },
    };
    return { ok: true, compiled };
  }

  private loc(pos: TokenPos): { file?: string; line: number; col: number } {
    return this.file === undefined
      ? { line: pos.line, col: pos.col }
      : { file: this.file, line: pos.line, col: pos.col };
  }

  private err(code: string, pos: TokenPos, message: string, hint?: string): void {
    this.diagnostics.push(diag(code, 'error', message, this.loc(pos), hint));
  }

  private addRef(key: string, name: string, type: ExprType, route: RefRoute, scaling?: Scaling): number {
    const existing = this.refIndexByKey.get(key);
    if (existing !== undefined) return existing;
    const index = this.refs.length;
    const ref: ExprRef =
      scaling === undefined
        ? { index, name, type, route }
        : { index, name, type, route, scaling };
    this.refs.push(ref);
    this.refIndexByKey.set(key, index);
    return index;
  }

  private resolveTagRef(name: string, pos: TokenPos): { index: number; type: ExprType } | undefined {
    const info = this.resolver.resolveTag(name);
    if (info === undefined) {
      const suggestion = suggestClosest(name, this.resolver.tagNames());
      this.err(
        'TS-E001',
        pos,
        `tag '${name}' không tồn tại`,
        suggestion === undefined
          ? 'Kiểm tra tên tag trong tags.yaml (phân biệt hoa/thường).'
          : `Ý bạn là '${suggestion}'?`,
      );
      return undefined;
    }
    return { index: this.addRef(`tag:${name}`, name, info.type, routeOfArea(info.area), info.scaling), type: info.type };
  }

  private resolveRoleRef(equip: string, role: string, pos: TokenPos): { index: number; type: ExprType } | undefined {
    if (!this.resolver.hasEquipment(equip)) {
      const suggestion = suggestClosest(equip, this.resolver.equipmentNames());
      this.err(
        'TS-E001',
        pos,
        `thiết bị '${equip}' không tồn tại`,
        suggestion === undefined
          ? 'Kiểm tra tên thiết bị trong equipment.yaml.'
          : `Ý bạn là '${suggestion}'?`,
      );
      return undefined;
    }
    const info: ResolvedTagInfo | undefined = this.resolver.resolveRole(equip, role);
    if (info === undefined) {
      const suggestion = suggestClosest(role, this.resolver.roleNames(equip));
      this.err(
        'TS-E002',
        pos,
        `role '${role}' chưa gán cho thiết bị '${equip}'`,
        suggestion === undefined
          ? `Gán tag cho role '${role}' của '${equip}' trong equipment.yaml.`
          : `Ý bạn là role '${suggestion}'?`,
      );
      return undefined;
    }
    return {
      index: this.addRef(`role:${equip}.${role}`, `$${equip}.${role}`, info.type, routeOfArea(info.area), info.scaling),
      type: info.type,
    };
  }

  private resolveObsRef(equip: string, obs: string, pos: TokenPos): { index: number; type: ExprType } | undefined {
    if (!this.resolver.hasEquipment(equip)) {
      const suggestion = suggestClosest(equip, this.resolver.equipmentNames());
      this.err(
        'TS-E001',
        pos,
        `thiết bị '${equip}' không tồn tại`,
        suggestion === undefined
          ? 'Kiểm tra tên thiết bị trong equipment.yaml.'
          : `Ý bạn là '${suggestion}'?`,
      );
      return undefined;
    }
    const info = this.resolver.resolveObs(equip, obs);
    if (info === undefined) {
      const suggestion = suggestClosest(obs, this.resolver.obsNames(equip));
      this.err(
        'TS-E001',
        pos,
        `observable '${obs}' không tồn tại trên thiết bị '${equip}'`,
        suggestion === undefined
          ? `Kiểm tra tên observable của model thiết bị '${equip}'.`
          : `Ý bạn là '${suggestion}'?`,
      );
      return undefined;
    }
    return {
      index: this.addRef(`obs:${equip}.${obs}`, `@${equip}.${obs}`, info.type, 'plant'),
      type: info.type,
    };
  }

  private resolveAlarmRef(id: string, field: string, pos: TokenPos): { index: number; type: ExprType } | undefined {
    if (this.resolver.resolveAlarm === undefined) {
      this.err(
        'TS-E001',
        pos,
        `biểu thức @ALM:${id}.${field} nhưng host chưa cấp danh sách alarm`,
        'Chạy trong phiên dự án có alarms/alarms.yaml (test/HMI/run), hoặc bỏ @ALM khỏi biểu thức này.',
      );
      return undefined;
    }
    if (ALARM_EXPR_FIELDS[field] === undefined) {
      const suggestion = suggestClosest(field, Object.keys(ALARM_EXPR_FIELDS));
      this.err(
        'TS-E001',
        pos,
        `trường alarm '${field}' không tồn tại (@ALM:${id}.${field})`,
        suggestion === undefined
          ? 'Trường dùng được: state, active, unack, condition, suppressed, shelved.'
          : `Ý bạn là '${suggestion}'?`,
      );
      return undefined;
    }
    const info = this.resolver.resolveAlarm(id, field);
    if (info === undefined) {
      const suggestion = suggestClosest(id, this.resolver.alarmNames?.() ?? []);
      this.err(
        'TS-E001',
        pos,
        `alarm '${id}' không tồn tại (@ALM:${id}.${field})`,
        suggestion === undefined
          ? 'Kiểm tra id trong alarms/alarms.yaml.'
          : `Ý bạn là '${suggestion}'?`,
      );
      return undefined;
    }
    return {
      index: this.addRef(`alarm:${id}.${field}`, `@ALM:${id}.${field}`, info.type, 'alarm'),
      type: info.type,
    };
  }

  /** Kiểm tra kiểu + resolve ref; trả kiểu của node (fallback 'number' khi lỗi để thu thêm lỗi khác). */
  private check(node: ExprNode): ExprType {
    switch (node.kind) {
      case 'num':
        return 'number';
      case 'bool':
        return 'bool';
      case 'str':
        return 'string';
      case 'quoted': {
        // Tier B (P3.1): "..." trùng tên tag đã biết → ref; ngược lại →
        // string literal, KHÔNG báo lỗi (dạng "..." còn dùng làm chuỗi,
        // ví dụ @M.state == "RUNNING"). Nếu dùng sai chỗ (so sánh chuỗi
        // với bool/số), checkBinary báo TS-E005 kèm gợi ý kiểm tra tên tag.
        const info = this.resolver.resolveTag(node.value);
        if (info !== undefined) {
          const index = this.addRef(
            `tag:${node.value}`,
            node.value,
            info.type,
            routeOfArea(info.area),
            info.scaling,
          );
          this.quotedResolution.set(node, { kind: 'ref', index });
          return info.type;
        }
        this.quotedResolution.set(node, { kind: 'string' });
        this.quotedFallback.add(node);
        return 'string';
      }
      case 'tag': {
        const resolved = this.resolveTagRef(node.name, node.pos);
        return resolved === undefined ? 'number' : resolved.type;
      }
      case 'role': {
        const resolved = this.resolveRoleRef(node.equip, node.role, node.pos);
        return resolved === undefined ? 'number' : resolved.type;
      }
      case 'obs': {
        const resolved = this.resolveObsRef(node.equip, node.obs, node.pos);
        return resolved === undefined ? 'number' : resolved.type;
      }
      case 'alarm': {
        const resolved = this.resolveAlarmRef(node.id, node.field, node.pos);
        return resolved === undefined ? 'string' : resolved.type;
      }
      case 'unary': {
        const argType = this.check(node.arg);
        if (node.op === '-') {
          if (argType !== 'number') {
            this.err('TS-E005', node.pos, `toán tử '-' cần số, đang là '${argType}'`, "Dùng '-' cho biểu thức số, hoặc bỏ dấu trừ.");
          }
          return 'number';
        }
        if (argType !== 'bool') {
          this.err('TS-E005', node.pos, `toán tử '${node.op}' cần bool, đang là '${argType}'`, "Dùng 'not' cho biểu thức bool.");
        }
        return 'bool';
      }
      case 'binary':
        return this.checkBinary(node);
      case 'call':
        return this.checkCall(node);
    }
  }

  private checkBinary(node: Extract<ExprNode, { kind: 'binary' }>): ExprType {
    const leftType = this.check(node.left);
    const rightType = this.check(node.right);
    const op: BinaryOp = node.op;
    if (op === 'and' || op === 'or') {
      if (leftType !== 'bool' || rightType !== 'bool') {
        this.err('TS-E005', node.pos, `toán tử '${op}' cần hai phía bool, đang là '${leftType}' và '${rightType}'`, 'So sánh từng phía về bool trước khi nối bằng and/or.');
      }
      return 'bool';
    }
    if (op === '==' || op === '!=') {
      if (leftType !== rightType) {
        const quotedSide =
          this.quotedFallback.has(node.left) || this.quotedFallback.has(node.right)
            ? (this.quotedFallback.has(node.left) ? node.left : node.right)
            : undefined;
        this.err(
          'TS-E005',
          node.pos,
          `so sánh '${op}' cần hai phía cùng kiểu, đang là '${leftType}' và '${rightType}'`,
          quotedSide !== undefined && quotedSide.kind === 'quoted'
            ? `"${quotedSide.value}" không trùng tên tag nào nên được hiểu là chuỗi — nếu đây là tên tag, kiểm tra chính tả.`
            : 'So sánh bool với số không được phép — đổi một phía về cùng kiểu.',
        );
      }
      return 'bool';
    }
    if (op === '<' || op === '<=' || op === '>' || op === '>=') {
      if (leftType !== 'number' || rightType !== 'number') {
        this.err('TS-E005', node.pos, `toán tử '${op}' cần hai phía số, đang là '${leftType}' và '${rightType}'`, "Dùng '<'/'>' cho biểu thức số.");
      }
      return 'bool';
    }
    if (leftType !== 'number' || rightType !== 'number') {
      this.err('TS-E005', node.pos, `toán tử '${op}' cần hai phía số, đang là '${leftType}' và '${rightType}'`, "Dùng '+','-','*','/','%' cho biểu thức số.");
    }
    return 'number';
  }

  private checkCall(node: Extract<ExprNode, { kind: 'call' }>): ExprType {
    const def = EXPR_FUNCTIONS[node.name];
    if (def === undefined) {
      const suggestion = suggestClosest(node.name, Object.keys(EXPR_FUNCTIONS));
      this.err(
        'TS-E006',
        node.pos,
        `hàm '${node.name}' không tồn tại`,
        suggestion === undefined
          ? 'Hàm dùng được: abs, min, max, round, eng, prev, rose, fell, changed, since.'
          : `Ý bạn là '${suggestion}'?`,
      );
      for (const arg of node.args) this.check(arg);
      return 'number';
    }
    if (node.args.length < def.minArgs || node.args.length > def.maxArgs) {
      this.err(
        'TS-E006',
        node.pos,
        `hàm '${node.name}' cần ${String(def.minArgs)}${def.minArgs === def.maxArgs ? '' : `–${String(def.maxArgs)}`} đối số, đang có ${String(node.args.length)}`,
        `Sửa số đối số của '${node.name}' theo §5.1.`,
      );
    }
    const argTypes = node.args.map((arg) => this.check(arg));
    const typeError = def.checkArgTypes(argTypes);
    if (typeError !== undefined) {
      this.err('TS-E005', node.pos, `hàm '${node.name}': ${typeError}`, `Sửa đối số của '${node.name}' theo §5.1.`);
    }
    if (def.needsHistory) this.historySize += 1;
    return def.resultType(argTypes);
  }

  /** Biên dịch AST đã kiểm kiểu thành evaluator (không cấp phát khi chạy). */
  private build(node: ExprNode, hist: HistoryState): Evaluator {
    switch (node.kind) {
      case 'num':
        return () => node.value;
      case 'bool':
        return () => node.value;
      case 'str':
        return () => node.value;
      case 'quoted': {
        const resolution = this.quotedResolution.get(node);
        if (resolution?.kind === 'ref') {
          const index = resolution.index;
          return (ctx) => ctx.values[index] ?? false;
        }
        return () => node.value;
      }
      case 'tag':
      case 'role':
      case 'obs':
      case 'alarm': {
        const key =
          node.kind === 'tag'
            ? `tag:${node.name}`
            : node.kind === 'role'
              ? `role:${node.equip}.${node.role}`
              : node.kind === 'alarm'
                ? `alarm:${node.id}.${node.field}`
                : `obs:${node.equip}.${node.obs}`;
        const index = this.refIndexByKey.get(key) ?? 0;
        return (ctx) => ctx.values[index] ?? false;
      }
      case 'unary': {
        const arg = this.build(node.arg, hist);
        if (node.op === '-') return (ctx) => -asNum(arg(ctx));
        return (ctx) => !asBool(arg(ctx));
      }
      case 'binary': {
        const left = this.build(node.left, hist);
        const right = this.build(node.right, hist);
        return this.buildBinary(node.op, left, right);
      }
      case 'call':
        return this.buildCall(node, hist);
    }
  }

  private buildBinary(op: BinaryOp, left: Evaluator, right: Evaluator): Evaluator {
    switch (op) {
      case 'and':
        return (ctx) => asBool(left(ctx)) && asBool(right(ctx));
      case 'or':
        return (ctx) => asBool(left(ctx)) || asBool(right(ctx));
      case '==':
        return (ctx) => left(ctx) === right(ctx);
      case '!=':
        return (ctx) => left(ctx) !== right(ctx);
      case '<':
        return (ctx) => asNum(left(ctx)) < asNum(right(ctx));
      case '<=':
        return (ctx) => asNum(left(ctx)) <= asNum(right(ctx));
      case '>':
        return (ctx) => asNum(left(ctx)) > asNum(right(ctx));
      case '>=':
        return (ctx) => asNum(left(ctx)) >= asNum(right(ctx));
      case '+':
        return (ctx) => asNum(left(ctx)) + asNum(right(ctx));
      case '-':
        return (ctx) => asNum(left(ctx)) - asNum(right(ctx));
      case '*':
        return (ctx) => asNum(left(ctx)) * asNum(right(ctx));
      case '/':
        return (ctx) => {
          const d = asNum(right(ctx));
          return d === 0 ? 0 : asNum(left(ctx)) / d;
        };
      case '%':
        return (ctx) => {
          const d = asNum(right(ctx));
          return d === 0 ? 0 : asNum(left(ctx)) % d;
        };
    }
  }

  private buildCall(node: Extract<ExprNode, { kind: 'call' }>, hist: HistoryState): Evaluator {
    const def = EXPR_FUNCTIONS[node.name];
    if (def === undefined) return () => 0;
    if (def.needsHistory) {
      const arg = node.args[0];
      if (arg === undefined) return () => false;
      // Build đối số TRƯỚC rồi mới cấp slot — cùng thứ tự với phase check
      // (checkCall kiểm tra args trước, tăng historySize sau).
      const argEval = this.build(arg, hist);
      const slot = this.buildHistoryNext;
      this.buildHistoryNext += 1;
      return this.buildHistoryCall(node.name, argEval, hist, slot);
    }
    if (node.name === 'eng') {
      return this.buildEng(node, hist);
    }
    const argEvals = node.args.map((arg) => this.build(arg, hist));
    return (ctx) => evalMathFunction(node.name, argEvals.map((f) => asNum(f(ctx))));
  }

  private buildEng(node: Extract<ExprNode, { kind: 'call' }>, hist: HistoryState): Evaluator {
    const arg = node.args[0];
    if (arg === undefined) return () => 0;
    const argEval = this.build(arg, hist);
    // Chỉ ref (tag/role) có scaling mới đổi đơn vị; @obs đã là eng, expr khác → identity.
    let scaling: Scaling | undefined;
    if (arg.kind === 'tag' || arg.kind === 'role') {
      const key = arg.kind === 'tag' ? `tag:${arg.name}` : `role:${arg.equip}.${arg.role}`;
      const index = this.refIndexByKey.get(key);
      if (index !== undefined) scaling = this.refs[index]?.scaling;
    }
    if (scaling === undefined) return argEval;
    return (ctx) => rawToEng(asNum(argEval(ctx)), scaling);
  }

  private buildHistoryCall(
    name: string,
    argEval: Evaluator,
    hist: HistoryState,
    slot: number,
  ): Evaluator {
    const readPrev = (): TagValue | undefined => (hist.hasPrev[slot] === true ? hist.prev[slot] : undefined);
    switch (name) {
      case 'prev':
        return (ctx) => {
          const v = argEval(ctx);
          hist.pending[slot] = v;
          hist.dirty[slot] = true;
          const p = readPrev();
          return p === undefined ? v : p;
        };
      case 'rose':
        return (ctx) => {
          const v = asBool(argEval(ctx));
          hist.pending[slot] = v;
          hist.dirty[slot] = true;
          const p = readPrev();
          return v && (p === undefined ? false : p === false);
        };
      case 'fell':
        return (ctx) => {
          const v = asBool(argEval(ctx));
          hist.pending[slot] = v;
          hist.dirty[slot] = true;
          const p = readPrev();
          return !v && (p === undefined ? false : p === true);
        };
      case 'changed':
        return (ctx) => {
          const v = argEval(ctx);
          hist.pending[slot] = v;
          hist.dirty[slot] = true;
          const p = readPrev();
          return p === undefined ? false : v !== p;
        };
      case 'since':
        return (ctx) => {
          const v = argEval(ctx);
          hist.pending[slot] = v;
          hist.dirty[slot] = true;
          // Đổi ngay trong bước này → since = 0 (commit() chạy sau evaluate
          // nên changedAtMs vẫn là mốc cũ; so sánh trực tiếp với prev).
          const p = readPrev();
          if (p === undefined || v !== p) return 0;
          return ctx.nowMs - (hist.changedAtMs[slot] ?? 0);
        };
      default:
        return (ctx) => argEval(ctx);
    }
  }
}

/**
 * Biên dịch AST đã parse thành CompiledExpr. Trả diagnostics khi có lỗi
 * (TS-E001/E002/E005); AST lỗi kiểu vẫn thu đủ lỗi trước khi dừng.
 */
export function compileAst(ast: ExprNode, resolver: ExprResolver, file?: string): CompileResult {
  return new Compiler(resolver, file).compile(ast);
}

/** Parse + biên dịch một biểu thức (dạng chuỗi). */
export function compileExpr(source: string, resolver: ExprResolver, file?: string): CompileResult {
  const parsed = parseExpr(source, file);
  if (!parsed.ok) return { ok: false, diagnostics: parsed.diagnostics };
  return compileAst(parsed.ast, resolver, file);
}
