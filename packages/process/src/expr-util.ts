// Biên dịch biểu thức thuần cho process/DSL — @vcs/process (P6.5.2).
// Chỉ @vcs/expr thuần: biến đã khai + @EQ.obs đầu vào ngoài (khi cho
// phép). Cấm hàm history (prev/rose/fell/changed/since — đồ thị đánh
// giá hai pha, DSL không có ngữ nghĩa history khai rõ), cấm eng()
// (không scaling trong process), cấm $EQ.role/@ALM (không nối plant/
// alarm trực tiếp ở P6.5.2 — đầu vào ngoài cấp tường minh).

import {
  compileExpr,
  createMapResolver,
  parseExpr,
  type CompiledExpr,
  type ExprNode,
  type ExprType,
} from '@vcs/expr';
import { processDiag, type Diagnostic, type TagValue } from '@vcs/schemas';

const FORBIDDEN_CALLS = new Set(['prev', 'rose', 'fell', 'changed', 'since', 'eng']);

export interface PureExprVar {
  name: string;
  type: ExprType;
}

export interface PureExprResult {
  compiled?: CompiledExpr;
  /** Đầu vào ngoài `@EQ.obs` dạng `EQ.obs` biểu thức cần. */
  externalInputs: string[];
  diagnostics: Diagnostic[];
}

function walk(node: ExprNode, visit: (n: ExprNode) => void): void {
  visit(node);
  if (node.kind === 'binary') {
    walk(node.left, visit);
    walk(node.right, visit);
  } else if (node.kind === 'unary') {
    walk(node.arg, visit);
  } else if (node.kind === 'call') {
    for (const arg of node.args) walk(arg, visit);
  }
}

export function compilePureExpr(
  source: string,
  vars: readonly PureExprVar[],
  opts: { allowExternal: boolean; file: string; context: string },
): PureExprResult {
  try {
    return compilePureExprInner(source, vars, opts);
  } catch (err) {
    // Biểu thức lồng sâu (vd 900 dấu ngoặc trong trần 2.000 ký tự)
    // làm parser/walk đệ quy tràn stack — diagnostic PRC-E004,
    // không ném sập API validate/pack validator.
    return {
      externalInputs: [],
      diagnostics: [
        processDiag(
          'PRC-E004',
          `${opts.context}: biểu thức lồng quá sâu/không phân tích được (${err instanceof Error ? err.message : 'lỗi không rõ'}) — rút gọn biểu thức`,
          opts.file,
        ),
      ],
    };
  }
}

function compilePureExprInner(
  source: string,
  vars: readonly PureExprVar[],
  opts: { allowExternal: boolean; file: string; context: string },
): PureExprResult {
  const diagnostics: Diagnostic[] = [];
  const externalInputs: string[] = [];
  const parsed = parseExpr(source, opts.file);
  if (!parsed.ok) {
    for (const d of parsed.diagnostics) {
      diagnostics.push(
        processDiag('PRC-E004', `${opts.context}: biểu thức '${source}' sai cú pháp: ${d.message}`, opts.file),
      );
    }
    return { externalInputs, diagnostics };
  }
  walk(parsed.ast, (node) => {
    if (node.kind === 'call' && FORBIDDEN_CALLS.has(node.name)) {
      diagnostics.push(
        processDiag(
          'PRC-E004',
          `${opts.context}: hàm '${node.name}()' không được dùng trong process/DSL (biểu thức phải thuần, không history/scaling)`,
          opts.file,
        ),
      );
    } else if (node.kind === 'obs') {
      const name = `${node.equip}.${node.obs}`;
      if (!opts.allowExternal) {
        diagnostics.push(
          processDiag(
            'PRC-E004',
            `${opts.context}: '@${name}' không được dùng ở đây (đầu vào ngoài chỉ qua cổng/biến đã khai)`,
            opts.file,
          ),
        );
      } else if (!externalInputs.includes(name)) {
        externalInputs.push(name);
      }
    } else if (node.kind === 'role') {
      diagnostics.push(
        processDiag(
          'PRC-E004',
          `${opts.context}: '$${node.equip}.${node.role}' không được dùng trong process/DSL (cấp giá trị qua cổng đầu vào/inputs)`,
          opts.file,
        ),
      );
    } else if (node.kind === 'alarm') {
      diagnostics.push(
        processDiag(
          'PRC-E004',
          `${opts.context}: '@ALM:${node.id}.${node.field}' không được dùng trong process/DSL`,
          opts.file,
        ),
      );
    }
  });
  if (diagnostics.length > 0) return { externalInputs, diagnostics };

  const tags: Record<string, { type: ExprType; area: 'M' }> = {};
  for (const v of vars) tags[v.name] = { type: v.type, area: 'M' };
  const obs: Record<string, ExprType> = {};
  for (const name of externalInputs) obs[name] = 'number';
  const resolver = createMapResolver({ tags, roles: {}, obs });
  const result = compileExpr(source, resolver, opts.file);
  if (!result.ok) {
    for (const d of result.diagnostics) {
      diagnostics.push(
        processDiag('PRC-E004', `${opts.context}: biểu thức '${source}': ${d.message}`, opts.file),
      );
    }
    return { externalInputs, diagnostics };
  }
  return { compiled: result.compiled, externalInputs, diagnostics };
}

/**
 * Đánh giá biểu thức đã compile. `vars` theo tên biến, `external` theo
 * `EQ.obs`. Thiếu giá trị -> undefined để caller báo diagnostic, không
 * mặc định 0 lặng.
 */
export function evaluatePureExpr(
  compiled: CompiledExpr,
  vars: Readonly<Record<string, TagValue>>,
  external: Readonly<Record<string, number>>,
  nowMs: number,
): TagValue | undefined {
  const values: TagValue[] = [];
  for (const ref of compiled.refs) {
    if (ref.name.startsWith('@')) {
      const v = external[ref.name.slice(1)];
      if (v === undefined) return undefined;
      values.push(v);
    } else {
      const v = vars[ref.name];
      if (v === undefined) return undefined;
      values.push(v);
    }
  }
  return compiled.evaluate({ nowMs, values });
}
