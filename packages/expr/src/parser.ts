// Parser recursive descent cho ngôn ngữ biểu thức M3
// (docs/specs/M3-test-automation-spec.md/§5.1, EBNF).
// Lỗi trả Diagnostic TS-E006 có vị trí chính xác (không throw).

import { diag, type Diagnostic } from '@vcs/schemas';
import type { BinaryOp, ExprNode } from './ast.js';
import { lexExpr, type Token, type TokenPos } from './lexer.js';

export type ParseResult =
  | { ok: true; ast: ExprNode }
  | { ok: false; diagnostics: Diagnostic[] };

/** Vị trí giả cho node tổng hợp (không có trong source). */
export const SYNTH_POS: TokenPos = { offset: -1, line: 1, col: 1 };

class Parser {
  private readonly tokens: Token[];
  private readonly source: string;
  private readonly file: string | undefined;
  private readonly diagnostics: Diagnostic[] = [];
  private pos = 0;

  constructor(tokens: Token[], source: string, file: string | undefined) {
    this.tokens = tokens;
    this.source = source;
    this.file = file;
  }

  parse(): ParseResult {
    if (this.peek().kind === 'eof') {
      this.error(this.peek(), 'biểu thức rỗng', 'Viết một biểu thức, ví dụ `$M1.runFb == true`.');
      return { ok: false, diagnostics: this.diagnostics };
    }
    const ast = this.parseOr();
    if (this.diagnostics.length > 0) return { ok: false, diagnostics: this.diagnostics };
    const tail = this.peek();
    if (tail.kind !== 'eof') {
      this.error(tail, `token '${tail.text}' thừa sau biểu thức`, 'Xóa phần thừa hoặc thêm toán tử nối.');
      return { ok: false, diagnostics: this.diagnostics };
    }
    return { ok: true, ast };
  }

  private peek(): Token {
    return this.tokens[this.pos] ?? this.tokens[this.tokens.length - 1] as Token;
  }

  private next(): Token {
    const t = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos += 1;
    return t;
  }

  private error(token: Token, message: string, hint?: string): void {
    const loc: { file?: string; line: number; col: number } =
      this.file === undefined
        ? { line: token.pos.line, col: token.pos.col }
        : { file: this.file, line: token.pos.line, col: token.pos.col };
    this.diagnostics.push(diag('TS-E006', 'error', message, loc, hint));
  }

  private isKeyword(token: Token, word: string): boolean {
    return token.kind === 'ident' && token.value === word;
  }

  private isOp(token: Token, op: string): boolean {
    return token.kind === 'op' && token.value === op;
  }

  // or = and { ("or" | "||") and }
  private parseOr(): ExprNode {
    let left = this.parseAnd();
    for (;;) {
      const t = this.peek();
      if (this.isKeyword(t, 'or') || this.isOp(t, '||')) {
        this.next();
        const right = this.parseAnd();
        left = { kind: 'binary', op: 'or', left, right, pos: t.pos };
      } else {
        return left;
      }
    }
  }

  // and = not { ("and" | "&&") not }
  private parseAnd(): ExprNode {
    let left = this.parseNot();
    for (;;) {
      const t = this.peek();
      if (this.isKeyword(t, 'and') || this.isOp(t, '&&')) {
        this.next();
        const right = this.parseNot();
        left = { kind: 'binary', op: 'and', left, right, pos: t.pos };
      } else {
        return left;
      }
    }
  }

  // not = ("not" | "!") not | cmp
  private parseNot(): ExprNode {
    const t = this.peek();
    if (this.isKeyword(t, 'not')) {
      this.next();
      return { kind: 'unary', op: 'not', arg: this.parseNot(), pos: t.pos };
    }
    if (this.isOp(t, '!')) {
      this.next();
      return { kind: 'unary', op: '!', arg: this.parseNot(), pos: t.pos };
    }
    return this.parseCmp();
  }

  // cmp = add [ ("==" | "!=" | "<" | "<=" | ">" | ">=") add ] — không kết hợp
  private parseCmp(): ExprNode {
    const left = this.parseAdd();
    const t = this.peek();
    const ops: BinaryOp[] = ['==', '!=', '<', '<=', '>', '>='];
    if (t.kind === 'op' && typeof t.value === 'string' && (ops as string[]).includes(t.value)) {
      this.next();
      const right = this.parseAdd();
      const node: ExprNode = { kind: 'binary', op: t.value as BinaryOp, left, right, pos: t.pos };
      const after = this.peek();
      if (after.kind === 'op' && typeof after.value === 'string' && (ops as string[]).includes(after.value)) {
        this.error(after, `so sánh '${after.value}' không được nối tiếp`, 'So sánh không kết hợp: dùng ngoặc hoặc tách thành hai so sánh nối bằng and.');
      }
      return node;
    }
    return left;
  }

  // add = mul { ("+" | "-") mul }
  private parseAdd(): ExprNode {
    let left = this.parseMul();
    for (;;) {
      const t = this.peek();
      if (this.isOp(t, '+') || this.isOp(t, '-')) {
        this.next();
        const right = this.parseMul();
        left = { kind: 'binary', op: t.value as '+' | '-', left, right, pos: t.pos };
      } else {
        return left;
      }
    }
  }

  // mul = unary { ("*" | "/" | "%") unary }
  private parseMul(): ExprNode {
    let left = this.parseUnary();
    for (;;) {
      const t = this.peek();
      if (this.isOp(t, '*') || this.isOp(t, '/') || this.isOp(t, '%')) {
        this.next();
        const right = this.parseUnary();
        left = { kind: 'binary', op: t.value as '*' | '/' | '%', left, right, pos: t.pos };
      } else {
        return left;
      }
    }
  }

  // unary = "-" unary | primary
  private parseUnary(): ExprNode {
    const t = this.peek();
    if (this.isOp(t, '-')) {
      this.next();
      return { kind: 'unary', op: '-', arg: this.parseUnary(), pos: t.pos };
    }
    return this.parsePrimary();
  }

  /** Đọc đường dẫn dạng ident (. ident)* — dùng cho TAG, $EQ.role, @EQ.obs. */
  private parseDottedPath(): { parts: string[]; endPos: TokenPos } {
    const parts: string[] = [];
    const first = this.next();
    parts.push(String(first.value ?? ''));
    let endPos = first.pos;
    while (this.peek().kind === 'dot') {
      this.next();
      const seg = this.peek();
      if (seg.kind !== 'ident') {
        this.error(seg, `cần tên sau dấu '.'`, 'Viết tên hợp lệ sau dấu chấm, ví dụ `$M1.runFb`.');
        return { parts, endPos };
      }
      this.next();
      parts.push(String(seg.value ?? ''));
      endPos = seg.pos;
    }
    return { parts, endPos };
  }

  private parsePrimary(): ExprNode {
    const t = this.peek();
    if (t.kind === 'num' || t.kind === 'duration') {
      this.next();
      return { kind: 'num', value: typeof t.value === 'number' ? t.value : 0, pos: t.pos };
    }
    if (t.kind === 'bool') {
      this.next();
      return { kind: 'bool', value: t.value === true, pos: t.pos };
    }
    if (t.kind === 'str') {
      this.next();
      return { kind: 'str', value: String(t.value ?? ''), pos: t.pos };
    }
    if (t.kind === 'quoted') {
      this.next();
      return { kind: 'quoted', value: String(t.value ?? ''), pos: t.pos };
    }
    if (t.kind === 'lparen') {
      this.next();
      const inner = this.parseOr();
      const close = this.peek();
      if (close.kind !== 'rparen') {
        this.error(close, "thiếu dấu ')' đóng ngoặc", "Thêm ')' sau biểu thức trong ngoặc.");
      } else {
        this.next();
      }
      return inner;
    }
    if (t.kind === 'dollar' || t.kind === 'at') {
      const isRole = t.kind === 'dollar';
      // @ALM:<id>.<field> — trạng thái alarm (M6 §10.2, P6.4.2).
      // Id alarm chứa dấu chấm/gạch: trường là đoạn sau dấu chấm cuối.
      if (
        t.kind === 'at' &&
        this.tokens[this.pos + 1]?.kind === 'ident' &&
        this.tokens[this.pos + 1]?.value === 'ALM' &&
        this.tokens[this.pos + 2]?.kind === 'colon'
      ) {
        this.next();
        this.next();
        this.next();
        const head = this.peek();
        if (head.kind !== 'ident') {
          this.error(head, "cần id alarm sau '@ALM:'", "Viết dạng `@ALM:ALM_CR01_TEMP_HH.state`.");
          return { kind: 'tag', name: '', pos: t.pos };
        }
        const { parts } = this.parseDottedPath();
        if (parts.length < 2) {
          this.error(head, "thiếu trường sau id alarm (dạng `@ALM:<id>.state`)", "Trường dùng được: state, active, unack, condition, suppressed, shelved.");
          return { kind: 'tag', name: parts[0] ?? '', pos: t.pos };
        }
        const field = parts[parts.length - 1] ?? '';
        const id = parts.slice(0, -1).join('.');
        return { kind: 'alarm', id, field, pos: t.pos };
      }
      this.next();
      const head = this.peek();
      if (head.kind !== 'ident') {
        this.error(head, isRole ? "cần tên thiết bị sau '$'" : "cần tên thiết bị sau '@'", isRole ? "Viết dạng `$EQ.role`, ví dụ `$CR01_M01.runCmd`." : "Viết dạng `@EQ.obs`, ví dụ `@CR01_M01.speedPct`.");
        return { kind: 'tag', name: '', pos: t.pos };
      }
      const { parts } = this.parseDottedPath();
      if (parts.length < 2) {
        this.error(head, isRole ? "thiếu role sau tên thiết bị (dạng `$EQ.role`)" : "thiếu observable sau tên thiết bị (dạng `@EQ.obs`)", isRole ? "Viết dạng `$EQ.role`, ví dụ `$CR01_M01.runCmd`." : "Viết dạng `@EQ.obs`, ví dụ `@CR01_M01.speedPct`.");
        return { kind: 'tag', name: parts[0] ?? '', pos: t.pos };
      }
      const role = parts[parts.length - 1] ?? '';
      const equip = parts.slice(0, -1).join('.');
      return isRole
        ? { kind: 'role', equip, role, pos: t.pos }
        : { kind: 'obs', equip, obs: role, pos: t.pos };
    }
    if (t.kind === 'ident') {
      const name = String(t.value ?? '');
      // Lời gọi hàm: ident '(' args ')'
      const after = this.tokens[this.pos + 1];
      if (after !== undefined && after.kind === 'lparen') {
        this.next();
        this.next();
        const args: ExprNode[] = [];
        if (this.peek().kind !== 'rparen') {
          for (;;) {
            args.push(this.parseOr());
            const sep = this.peek();
            if (sep.kind === 'comma') {
              this.next();
              continue;
            }
            break;
          }
        }
        const close = this.peek();
        if (close.kind !== 'rparen') {
          this.error(close, `thiếu dấu ')' sau đối số của hàm '${name}'`, `Thêm ')' sau danh sách đối số.`);
        } else {
          this.next();
        }
        return { kind: 'call', name, args, pos: t.pos };
      }
      const { parts } = this.parseDottedPath();
      return { kind: 'tag', name: parts.join('.'), pos: t.pos };
    }
    this.error(t, t.kind === 'eof' ? 'biểu thức kết thúc đột ngột' : `token '${t.text}' không hợp lệ ở vị trí này`, 'Viết một toán hạng: số, true/false, tên tag, $EQ.role, @EQ.obs, hoặc mở ngoặc.');
    // Khôi phục: bỏ token lỗi để parser không lặp vô hạn.
    if (t.kind !== 'eof') this.next();
    return { kind: 'num', value: 0, pos: t.pos };
  }
}

export function parseExpr(source: string, file?: string): ParseResult {
  const lexed = lexExpr(source, file);
  if (!lexed.ok) return { ok: false, diagnostics: lexed.diagnostics };
  return new Parser(lexed.tokens, source, file).parse();
}
