// Lexer cho ngôn ngữ biểu thức M3 (docs/specs/M3-test-automation-spec.md/§5.1).
// Thuần, không I/O. Lỗi trả Diagnostic TS-E006 có vị trí chính xác (không throw).

import { diag, type Diagnostic } from '@vcs/schemas';

export interface TokenPos {
  offset: number;
  line: number;
  col: number;
}

export type TokenKind =
  | 'num'
  | 'bool'
  | 'str'
  | 'quoted'
  | 'duration'
  | 'ident'
  | 'at'
  | 'dollar'
  | 'dot'
  | 'colon'
  | 'lparen'
  | 'rparen'
  | 'comma'
  | 'op'
  | 'eof';

export interface Token {
  kind: TokenKind;
  /** Văn bản gốc của token (để báo lỗi). */
  text: string;
  /** Giá trị đã giải mã: num/duration → number (duration tính bằng ms); bool → boolean; str/quoted → string; ident/op → tên/toán tử. */
  value: number | boolean | string | undefined;
  pos: TokenPos;
}

export type LexResult =
  | { ok: true; tokens: Token[] }
  | { ok: false; diagnostics: Diagnostic[] };

const DURATION_MS: Record<string, number> = { ms: 1, s: 1000, m: 60000, h: 3600000 };

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isIdentStart(ch: string): boolean {
  return (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_';
}

function isIdentChar(ch: string): boolean {
  return isIdentStart(ch) || isDigit(ch) || ch === '-';
}

/** Chuyển offset (0-based) thành dòng/cột 1-based. */
export function offsetToPos(source: string, offset: number): TokenPos {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < offset && i < source.length; i += 1) {
    if (source[i] === '\n') {
      line += 1;
      lineStart = i + 1;
    }
  }
  return { offset, line, col: offset - lineStart + 1 };
}

export function lexExpr(source: string, file?: string): LexResult {
  const tokens: Token[] = [];
  const diagnostics: Diagnostic[] = [];
  const err = (offset: number, message: string, hint?: string): void => {
    const pos = offsetToPos(source, offset);
    const loc: { file?: string; line: number; col: number } =
      file === undefined ? { line: pos.line, col: pos.col } : { file, line: pos.line, col: pos.col };
    diagnostics.push(diag('TS-E006', 'error', message, loc, hint));
  };
  const push = (kind: TokenKind, text: string, value: number | boolean | string | undefined, start: number): void => {
    tokens.push({ kind, text, value, pos: offsetToPos(source, start) });
  };

  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i] ?? '';
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i += 1;
      continue;
    }
    const start = i;
    if (isDigit(ch)) {
      let j = i;
      while (j < n && isDigit(source[j] ?? '')) j += 1;
      if (source[j] === '.' && isDigit(source[j + 1] ?? '')) {
        j += 1;
        while (j < n && isDigit(source[j] ?? '')) j += 1;
      }
      if (source[j] === 'e' || source[j] === 'E') {
        let k = j + 1;
        if (source[k] === '+' || source[k] === '-') k += 1;
        if (isDigit(source[k] ?? '')) {
          j = k;
          while (j < n && isDigit(source[j] ?? '')) j += 1;
        }
      }
      const numText = source.slice(i, j);
      const numValue = Number(numText);
      // Duration: đơn vị ms/s/m/h dính liền ngay sau số (500ms, 3s, 2m, 1h).
      let unit: string | undefined;
      if (source.startsWith('ms', j)) unit = 'ms';
      else if (source[j] === 's' || source[j] === 'm' || source[j] === 'h') unit = source[j];
      if (unit !== undefined) {
        const after = source[j + unit.length] ?? '';
        if (!isIdentChar(after) && after !== '.') {
          const mult = DURATION_MS[unit] ?? 1;
          push('duration', source.slice(i, j + unit.length), numValue * mult, start);
          i = j + unit.length;
          continue;
        }
      }
      push('num', numText, numValue, start);
      i = j;
      continue;
    }
    if (isIdentStart(ch)) {
      let j = i;
      while (j < n && isIdentChar(source[j] ?? '')) j += 1;
      const name = source.slice(i, j);
      if (name === 'true' || name === 'false') {
        push('bool', name, name === 'true', start);
      } else {
        push('ident', name, name, start);
      }
      i = j;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      let value = '';
      let closed = false;
      while (j < n) {
        const c = source[j] ?? '';
        if (c === '\\') {
          const next = source[j + 1] ?? '';
          if (next === quote || next === '\\') {
            value += next;
            j += 2;
            continue;
          }
          err(j, `escape '\\${next}' không hỗ trợ trong chuỗi`, 'Trong chuỗi chỉ escape dấu nháy và dấu \\.');
          j += 2;
          continue;
        }
        if (c === quote) {
          closed = true;
          j += 1;
          break;
        }
        if (c === '\n') break;
        value += c;
        j += 1;
      }
      if (!closed) {
        err(start, `chuỗi ${quote}...${quote} không đóng`, 'Thêm dấu nháy đóng ở cuối chuỗi.');
        return { ok: false, diagnostics };
      }
      push(quote === '"' ? 'quoted' : 'str', source.slice(i, j), value, start);
      i = j;
      continue;
    }
    if (ch === '@') {
      push('at', ch, undefined, start);
      i += 1;
      continue;
    }
    if (ch === '$') {
      push('dollar', ch, undefined, start);
      i += 1;
      continue;
    }
    if (ch === '.') {
      push('dot', ch, undefined, start);
      i += 1;
      continue;
    }
    if (ch === ':') {
      push('colon', ch, undefined, start);
      i += 1;
      continue;
    }
    if (ch === '(') {
      push('lparen', ch, undefined, start);
      i += 1;
      continue;
    }
    if (ch === ')') {
      push('rparen', ch, undefined, start);
      i += 1;
      continue;
    }
    if (ch === ',') {
      push('comma', ch, undefined, start);
      i += 1;
      continue;
    }
    const two = source.slice(i, i + 2);
    if (two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '&&' || two === '||') {
      push('op', two, two, start);
      i += 2;
      continue;
    }
    if (ch === '<' || ch === '>' || ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%' || ch === '!') {
      push('op', ch, ch, start);
      i += 1;
      continue;
    }
    if (ch === '=') {
      err(start, "ký tự '=' đơn không hợp lệ", "Dùng '==' để so sánh bằng.");
      return { ok: false, diagnostics };
    }
    if (ch === '&' || ch === '|') {
      err(start, `ký tự '${ch}' đơn không hợp lệ`, `Dùng '${ch}${ch}' cho toán tử logic.`);
      return { ok: false, diagnostics };
    }
    err(start, `ký tự '${ch}' không hợp lệ trong biểu thức`, 'Xóa ký tự này hoặc kiểm tra cú pháp (§5.1).');
    return { ok: false, diagnostics };
  }
  push('eof', '', undefined, n);
  return diagnostics.length > 0 ? { ok: false, diagnostics } : { ok: true, tokens };
}
