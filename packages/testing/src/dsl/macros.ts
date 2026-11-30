// Expand macro — @vcs/testing (M3 §3.3, P3.2).
// Thuần (không I/O): thay thế văn bản `${param}` trong thân macro trước khi
// parse bước; mọi macro expand lúc load, độ sâu tối đa 8 (TS-E021), thiếu
// tham số bắt buộc → TS-E020. `std.*` = thư viện chuẩn (std/macros.yaml).
//
// Quy tắc (tier B, ghi ở docs/STATE.md/§36 + packages/testing/AGENTS.md):
// - Tên trần tìm ở macros của file trước, rồi tới std; tiền tố `std.` bắt
//   buộc dùng std.
// - `${param}` thay trong mọi chuỗi (cả khóa map). Chuỗi đúng bằng `${name}`
//   và giá trị arg không phải chuỗi → giữ nguyên kiểu (số/bool/danh sách).
// - Tham số danh sách → nhân bản bước (fan-out): một bước dùng đúng 1 tham
//   số danh sách (vd `startAll{order}`); 2 tham số danh sách khác nhau trong
//   một bước → TS-E020. Đây là cơ chế tối thiểu để `startAll` nhận `order`
//   là danh sách (spec không định nghĩa cách truyền danh sách).
// - `${...}` còn sót sau khi thay (sai tên/không khai báo) → TS-E020.
// - Dạng chuỗi của `run`: `"macro arg1 arg2"` — tách theo khoảng trắng, gán
//   theo thứ tự params; giá trị có khoảng trắng dùng dạng object.
// - `$${eq}` → `$` + giá trị (như ví dụ §3.3: `$${eq}.runFb` → `$M1.runFb`).

import { diag, type Diagnostic, type SrcRef } from '@vcs/schemas';
import { suggestClosest } from '../expr/resolver.js';
import type { MacroDef } from './schema.js';

/** Độ sâu expand macro tối đa (M3 §3.3). */
export const MAX_MACRO_DEPTH = 8;

export interface MacroExpandContext {
  file: string;
  /** Định vị một đường dẫn trong tài liệu YAML gốc. */
  locate: (path: readonly (string | number)[]) => SrcRef | undefined;
}

export interface MacroExpandResult {
  steps: unknown[];
  diagnostics: Diagnostic[];
}

const PARAM_RE = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Tên tham số `${...}` xuất hiện trong một giá trị (quét sâu). */
function referencedParams(v: unknown, out = new Set<string>()): Set<string> {
  if (typeof v === 'string') {
    for (const m of v.matchAll(PARAM_RE)) {
      if (m[1] !== undefined) out.add(m[1]);
    }
  } else if (Array.isArray(v)) {
    for (const item of v) referencedParams(item, out);
  } else if (isRecord(v)) {
    for (const [k, val] of Object.entries(v)) {
      referencedParams(k, out);
      referencedParams(val, out);
    }
  }
  return out;
}

function hasLeftoverParam(v: unknown): string | undefined {
  if (typeof v === 'string') {
    const m = /\$\{([^}]*)\}/.exec(v);
    return m?.[0];
  }
  if (Array.isArray(v)) {
    for (const item of v) {
      const found = hasLeftoverParam(item);
      if (found !== undefined) return found;
    }
  } else if (isRecord(v)) {
    for (const [k, val] of Object.entries(v)) {
      const found = hasLeftoverParam(k) ?? hasLeftoverParam(val);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

/** Thay `${name}` bằng giá trị arg. Chuỗi đúng bằng một placeholder và arg
 * không phải chuỗi → giữ nguyên kiểu của arg. */
function substitute(value: unknown, args: ReadonlyMap<string, unknown>): unknown {
  if (typeof value === 'string') {
    const exact = /^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(value);
    if (exact !== null && exact[1] !== undefined && args.has(exact[1])) {
      return args.get(exact[1]);
    }
    return value.replace(PARAM_RE, (_m, name: string) => {
      const v = args.get(name);
      if (v === undefined) return _m;
      if (typeof v === 'string') return v;
      // Chỉ nội suy kiểu vô hướng; object/array để nguyên placeholder để
      // bước kiểm `${...}` còn sót báo TS-E020 (không `String()` ra
      // "[object Object]").
      if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint') {
        return String(v);
      }
      return _m;
    });
  }
  if (Array.isArray(value)) return value.map((item) => substitute(item, args));
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(value)) {
      const newKey = substitute(k, args);
      out[typeof newKey === 'string' ? newKey : String(newKey)] = substitute(val, args);
    }
    return out;
  }
  return value;
}

interface RunCall {
  macro: string;
  args: Record<string, unknown>;
}

/** Đọc một bước `run` (dạng object hoặc chuỗi). Trả undefined khi không phải
 * bước `run` hợp lệ — lỗi dạng do caller báo (không ném). */
function parseRunStep(step: unknown): RunCall | 'invalid' | undefined {
  if (!isRecord(step)) return undefined;
  const run = step['run'];
  if (run === undefined) return undefined;
  if (typeof run === 'string') {
    const parts = run.split(/\s+/).filter((p) => p !== '');
    if (parts.length === 0) return 'invalid';
    const macro = parts[0] as string;
    return { macro, args: { __positional: parts.slice(1) } };
  }
  if (isRecord(run) && typeof run['macro'] === 'string') {
    const args = run['args'];
    if (args !== undefined && !isRecord(args)) return 'invalid';
    return { macro: run['macro'], args: args ?? {} };
  }
  return 'invalid';
}

function resolveMacro(
  name: string,
  fileMacros: ReadonlyMap<string, MacroDef>,
  stdMacros: ReadonlyMap<string, MacroDef>,
): { def: MacroDef; fromStd: boolean } | undefined {
  if (name.startsWith('std.')) {
    const def = stdMacros.get(name.slice(4));
    return def === undefined ? undefined : { def, fromStd: true };
  }
  const fileDef = fileMacros.get(name);
  if (fileDef !== undefined) return { def: fileDef, fromStd: false };
  const stdDef = stdMacros.get(name);
  return stdDef === undefined ? undefined : { def: stdDef, fromStd: true };
}

/** Expand một danh sách bước. `basePath` = đường dẫn của danh sách này trong
 * tài liệu gốc (để định vị diagnostic); `depth` = độ sâu lồng macro hiện
 * tại (bước gốc = 0); `stack` = macro đang mở (phát hiện đệ quy). */
export function expandSteps(
  steps: readonly unknown[],
  fileMacros: ReadonlyMap<string, MacroDef>,
  stdMacros: ReadonlyMap<string, MacroDef>,
  ctx: MacroExpandContext,
  basePath: readonly (string | number)[],
  depth = 0,
  stack: readonly string[] = [],
): MacroExpandResult {
  const out: unknown[] = [];
  const diagnostics: Diagnostic[] = [];
  const err = (code: string, message: string, path: readonly (string | number)[], hint?: string) => {
    const loc = ctx.locate(path);
    diagnostics.push(
      diag(code, 'error', message, loc === undefined ? { file: ctx.file } : loc, hint),
    );
  };

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    const stepPath = [...basePath, i];
    const run = parseRunStep(step);
    if (run === undefined) {
      out.push(step);
      continue;
    }
    if (run === 'invalid') {
      err(
        'TS-E006',
        "bước run sai dạng (cần chuỗi 'macro arg1 arg2' hoặc { macro, args })",
        stepPath,
        "Ví dụ: - run: { macro: std.pressStart, args: { eq: M1 } }.",
      );
      continue;
    }
    const resolved = resolveMacro(run.macro, fileMacros, stdMacros);
    if (resolved === undefined) {
      const names = [
        ...fileMacros.keys(),
        ...[...stdMacros.keys()].map((n) => `std.${n}`),
      ];
      const hint = suggestClosest(run.macro, names);
      err(
        'TS-E006',
        `macro '${run.macro}' không tồn tại${hint !== undefined ? ` (ý bạn là '${hint}'?)` : ''}`,
        stepPath,
        'Khai báo macro trong mục macros: của file hoặc dùng macro chuẩn std.*.',
      );
      continue;
    }
    const { def } = resolved;
    if (stack.includes(run.macro)) {
      err(
        'TS-E021',
        `macro '${run.macro}' đệ quy (chuỗi gọi: ${[...stack, run.macro].join(' → ')})`,
        stepPath,
        'Macro không được gọi lại chính nó (trực tiếp hay gián tiếp).',
      );
      continue;
    }
    if (depth >= MAX_MACRO_DEPTH) {
      err(
        'TS-E021',
        `macro '${run.macro}' vượt độ sâu tối đa ${String(MAX_MACRO_DEPTH)}`,
        stepPath,
        'Tách macro thành các bước nhỏ hơn thay vì lồng sâu.',
      );
      continue;
    }
    // Gán args: positional (dạng chuỗi) theo thứ tự params, rồi object.
    const args = new Map<string, unknown>();
    for (const [k, v] of Object.entries(def.defaults)) args.set(k, v);
    const positional = run.args['__positional'];
    if (Array.isArray(positional)) {
      if (positional.length > def.params.length) {
        err(
          'TS-E020',
          `macro '${run.macro}' nhận ${String(positional.length)} đối số vị trí nhưng chỉ khai báo ${String(def.params.length)} params`,
          stepPath,
          `Params của macro: ${def.params.join(', ') || '(không có)'}.`,
        );
        continue;
      }
      positional.forEach((v, idx) => {
        const name = def.params[idx] as string;
        args.set(name, v);
      });
    }
    for (const [k, v] of Object.entries(run.args)) {
      if (k === '__positional') continue;
      if (!def.params.includes(k)) {
        err(
          'TS-E020',
          `macro '${run.macro}' không có tham số '${k}'`,
          stepPath,
          `Params của macro: ${def.params.join(', ') || '(không có)'}.`,
        );
        continue;
      }
      args.set(k, v);
    }
    let missing: string | undefined;
    for (const p of def.params) {
      if (!args.has(p)) {
        missing = p;
        break;
      }
    }
    if (missing !== undefined) {
      err(
        'TS-E020',
        `macro '${run.macro}' thiếu tham số bắt buộc '${missing}'`,
        stepPath,
        `Truyền '${missing}' trong args hoặc khai báo giá trị mặc định trong defaults.`,
      );
      continue;
    }
    // Fan-out + thay thế theo từng bước thân macro: tham số danh sách được
    // tham chiếu trong một bước sẽ nhân bản bước đó (mỗi phần tử một bước).
    for (const bodyStep of def.steps) {
      const listRefs = [...referencedParams(bodyStep)].filter((p) =>
        Array.isArray(args.get(p)),
      );
      if (listRefs.length > 1) {
        err(
          'TS-E020',
          `macro '${run.macro}' dùng ${String(listRefs.length)} tham số danh sách (${listRefs.join(', ')}) trong một bước — chỉ 1 tham số danh sách được nhân bản mỗi bước`,
          stepPath,
          'Tách thành nhiều bước run, mỗi bước một tham số danh sách.',
        );
        continue;
      }
      const fanParam = listRefs[0];
      const fanItems =
        fanParam === undefined ? [undefined] : (args.get(fanParam) as unknown[]);
      for (const item of fanItems) {
        const stepArgs = new Map(args);
        if (fanParam !== undefined) stepArgs.set(fanParam, item);
        const substituted = substitute(bodyStep, stepArgs);
        const leftover = hasLeftoverParam(substituted);
        if (leftover !== undefined) {
          err(
            'TS-E020',
            `macro '${run.macro}' còn placeholder ${leftover} chưa được thay (tham số không khai báo?)`,
            stepPath,
            `Params của macro: ${def.params.join(', ') || '(không có)'}.`,
          );
          continue;
        }
        const expanded = expandSteps(
          [substituted],
          fileMacros,
          stdMacros,
          ctx,
          stepPath,
          depth + 1,
          [...stack, run.macro],
        );
        diagnostics.push(...expanded.diagnostics);
        out.push(...expanded.steps);
      }
    }
  }
  return { steps: out, diagnostics };
}
