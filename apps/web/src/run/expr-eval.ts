// Đánh giá biểu thức Watch/trigger phía web — @vcs/web (P6.2.3):
// dùng @vcs/expr compileExpr với resolver dựng từ snapshot defs
// (tag + $EQ.role). @EQ.obs chưa có nguồn trong snapshot tags nên
// compile lỗi TS-E* tường minh, không bịa giá trị observable.

import {
  compileExpr,
  createMapResolver,
  type ExprType,
  type ResolvedTagInfo,
} from '@vcs/expr';
import type { TagValue } from '@vcs/schemas';
import type { RunTagDef } from './run-store.js';

function exprTypeOf(def: RunTagDef): ExprType {
  if (def.type === 'Bool') return 'bool';
  if (def.type === 'String') return 'string';
  return 'number';
}

export interface CompiledWatchExpr {
  ok: true;
  evaluate: (valuesByTag: ReadonlyMap<string, TagValue>, nowMs: number) => TagValue;
}

export type WatchExprResult =
  | CompiledWatchExpr
  | { ok: false; error: string };

export function compileWatchExpr(
  source: string,
  defs: readonly RunTagDef[],
  alarmValues?: ReadonlyMap<string, TagValue>,
): WatchExprResult {
  const tags: Record<string, ResolvedTagInfo> = {};
  const roles: Record<string, string> = {};
  for (const def of defs) {
    tags[def.name] = {
      type: exprTypeOf(def),
      area: def.area,
      ...(def.scaling !== undefined ? { scaling: def.scaling } : {}),
    };
    if (def.equipment !== undefined && def.role !== undefined) {
      roles[`${def.equipment}.${def.role}`] = def.name;
    }
  }
  const alarmIds = alarmValues === undefined
    ? undefined
    : [...new Set([...alarmValues.keys()].map((k) => k.slice('@ALM:'.length, k.lastIndexOf('.'))))];
  const resolver = createMapResolver({
    tags,
    roles,
    obs: {},
    ...(alarmIds !== undefined ? { alarms: alarmIds } : {}),
  });
  const compiled = compileExpr(source, resolver, 'run/layouts.yaml');
  if (!compiled.ok) {
    return {
      ok: false,
      error: compiled.diagnostics.map((d) => `${d.code}: ${d.message}`).join('; '),
    };
  }
  const expr = compiled.compiled;
  return {
    ok: true,
    evaluate(valuesByTag, nowMs) {
      const values = expr.refs.map((ref) => {
        // ref.name: tag | $EQ.role | @EQ.obs (obs không compile được ở trên).
        if (ref.route === 'alarm') return alarmValues?.get(ref.name) ?? false;
        if (ref.name.startsWith('$')) {
          const tagName = roles[ref.name.slice(1)];
          return tagName !== undefined ? (valuesByTag.get(tagName) ?? false) : false;
        }
        return valuesByTag.get(ref.name) ?? false;
      });
      const value = expr.evaluate({ nowMs, values });
      expr.commit(nowMs);
      return value;
    },
  };
}
