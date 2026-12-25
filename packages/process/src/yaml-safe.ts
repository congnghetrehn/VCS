// Parser YAML an toàn cho process/equipment DSL — @vcs/process
// (P6.5.2 Q1/Q2, docs/plans/P6.5.2.md mục 3.4). Đầu vào pack/upload là
// không tin cậy: chặn alias/anchor (alias bomb), custom tag, trùng
// khóa, khóa __proto__/constructor/prototype, NaN/Infinity, trần kích
// thước/độ sâu — trước khi vào zod schema strict. Mọi lỗi là
// Diagnostic PRC-E001/E006, không ném.

import { isAlias, isMap, isScalar, isSeq, parseDocument, visit } from 'yaml';
import type { ZodType } from 'zod';
import { processDiag, type Diagnostic } from '@vcs/schemas';

export const MAX_PROCESS_YAML_BYTES = 1024 * 1024;
export const MAX_PROCESS_YAML_DEPTH = 32;

const STANDARD_TAGS = new Set([
  'tag:yaml.org,2002:str',
  'tag:yaml.org,2002:int',
  'tag:yaml.org,2002:float',
  'tag:yaml.org,2002:bool',
  'tag:yaml.org,2002:null',
  'tag:yaml.org,2002:seq',
  'tag:yaml.org,2002:map',
]);

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface SafeYamlResult {
  value?: unknown;
  diagnostics: Diagnostic[];
}

/** Parse YAML -> dữ liệu thuần đã qua hàng rào an toàn. */
export function parseSafeYaml(text: string, file: string): SafeYamlResult {
  const diagnostics: Diagnostic[] = [];
  if (Buffer.byteLength(text, 'utf8') > MAX_PROCESS_YAML_BYTES) {
    diagnostics.push(
      processDiag(
        'PRC-E006',
        `'${file}' lớn hơn trần YAML process ${String(MAX_PROCESS_YAML_BYTES)} byte`,
        file,
      ),
    );
    return { diagnostics };
  }
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const doc = parseDocument(normalized, { strict: true, uniqueKeys: true });
  for (const err of doc.errors) {
    const pos = err.linePos?.[0];
    diagnostics.push(
      processDiag(
        'PRC-E001',
        `'${file}' YAML sai${pos !== undefined ? ` tại dòng ${String(pos.line)} cột ${String(pos.col)}` : ''}: ${err.message}`,
        file,
      ),
    );
  }
  if (diagnostics.length > 0) return { diagnostics };

  // Hàng rào AST: alias/anchor/custom tag. Anchor không alias cũng bị
  // chặn — DSL data thuần không cần anchor, và anchor là tiền điều kiện
  // của alias bomb khi file được sửa tiếp.
  let astProblem: string | undefined;
  visit(doc, (_key, node) => {
    if (astProblem !== undefined) return visit.BREAK;
    if (isAlias(node)) {
      astProblem = `alias YAML '*${node.source}' bị từ chối (chống alias bomb; viết giá trị tường minh)`;
      return visit.BREAK;
    }
    if (isMap(node) || isSeq(node) || isScalar(node)) {
      if (node.anchor !== undefined) {
        astProblem = `anchor YAML '&${node.anchor}' bị từ chối (DSL data thuần không dùng anchor/alias)`;
        return visit.BREAK;
      }
      if (node.tag !== undefined && !STANDARD_TAGS.has(node.tag)) {
        astProblem = `custom tag YAML '${node.tag}' bị từ chối (type lạ không vào DSL)`;
        return visit.BREAK;
      }
    }
    return undefined;
  });
  if (astProblem !== undefined) {
    diagnostics.push(processDiag('PRC-E001', `'${file}': ${astProblem}`, file));
    return { diagnostics };
  }

  let plain: unknown;
  try {
    plain = doc.toJS() as unknown;
  } catch (err) {
    diagnostics.push(
      processDiag(
        'PRC-E001',
        `'${file}' không phân tích được YAML: ${err instanceof Error ? err.message : 'lỗi không rõ'}`,
        file,
      ),
    );
    return { diagnostics };
  }

  const walk = (value: unknown, path: string, depth: number): void => {
    if (diagnostics.length >= 20) return;
    if (depth > MAX_PROCESS_YAML_DEPTH) {
      diagnostics.push(
        processDiag(
          'PRC-E006',
          `'${file}' YAML sâu hơn trần ${String(MAX_PROCESS_YAML_DEPTH)} cấp tại '${path}'`,
          file,
        ),
      );
      return;
    }
    if (typeof value === 'number' && !Number.isFinite(value)) {
      diagnostics.push(
        processDiag(
          'PRC-E001',
          `'${file}' giá trị không hữu hạn tại '${path}' (.nan/.inf không hợp lệ trong DSL)`,
          file,
        ),
      );
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, i) => { walk(item, `${path}[${String(i)}]`, depth + 1); });
      return;
    }
    if (typeof value === 'object' && value !== null) {
      for (const [key, item] of Object.entries(value)) {
        if (FORBIDDEN_KEYS.has(key)) {
          diagnostics.push(
            processDiag(
              'PRC-E001',
              `'${file}' khóa cấm '${key}' tại '${path}' (chống prototype pollution)`,
              file,
            ),
          );
          continue;
        }
        walk(item, path === '' ? key : `${path}.${key}`, depth + 1);
      }
    }
  };
  walk(plain, '', 0);
  if (diagnostics.length > 0) return { diagnostics };
  return { value: plain, diagnostics };
}

export interface SafeYamlSchemaResult<T> {
  value?: T;
  diagnostics: Diagnostic[];
}

/** Parse YAML an toàn + zod schema strict; lỗi schema -> PRC-E001 có đường dẫn. */
export function parseSafeYamlWithSchema<T>(
  text: string,
  file: string,
  schema: ZodType<T>,
): SafeYamlSchemaResult<T> {
  const parsed = parseSafeYaml(text, file);
  if (parsed.value === undefined) return { diagnostics: parsed.diagnostics };
  const result = schema.safeParse(parsed.value);
  if (!result.success) {
    const diagnostics = result.error.issues.slice(0, 20).map((issue) => {
      const path = issue.path.map(String).join('.');
      return processDiag(
        'PRC-E001',
        `'${file}'${path !== '' ? ` ${path}` : ''}: ${issue.message}`,
        file,
      );
    });
    return { diagnostics };
  }
  return { value: result.data, diagnostics: [] };
}
