// Parser YAML an toàn cho twin.yaml — @vcs/twin (P6.6.1 Q1, cùng
// mẫu packages/process/src/yaml-safe.ts nhưng mã TWN-E001/E004).
// Đầu vào pack/upload không tin cậy: chặn alias/anchor (alias
// bomb), custom tag, trùng khóa, khóa __proto__/constructor/
// prototype, NaN/Infinity, trần kích thước/độ sâu — trước zod strict.

import { isAlias, isMap, isScalar, isSeq, parseDocument, visit } from 'yaml';
import type { ZodType } from 'zod';
import { twinDiag, type Diagnostic } from '@vcs/schemas';

export const MAX_TWIN_YAML_BYTES = 1024 * 1024;
export const MAX_TWIN_YAML_DEPTH = 32;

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

export interface TwinYamlResult {
  value?: unknown;
  diagnostics: Diagnostic[];
}

export function parseTwinYaml(text: string, file: string): TwinYamlResult {
  const diagnostics: Diagnostic[] = [];
  if (Buffer.byteLength(text, 'utf8') > MAX_TWIN_YAML_BYTES) {
    diagnostics.push(
      twinDiag(
        'TWN-E004',
        `'${file}' lớn hơn trần twin.yaml ${String(MAX_TWIN_YAML_BYTES)} byte`,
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
      twinDiag(
        'TWN-E001',
        `'${file}' YAML sai${pos !== undefined ? ` tại dòng ${String(pos.line)} cột ${String(pos.col)}` : ''}: ${err.message}`,
        file,
      ),
    );
  }
  if (diagnostics.length > 0) return { diagnostics };

  let astProblem: string | undefined;
  visit(doc, (_key, node) => {
    if (astProblem !== undefined) return visit.BREAK;
    if (isAlias(node)) {
      astProblem = `alias YAML '*${node.source}' bị từ chối (chống alias bomb; viết giá trị tường minh)`;
      return visit.BREAK;
    }
    if (isMap(node) || isSeq(node) || isScalar(node)) {
      if (node.anchor !== undefined) {
        astProblem = `anchor YAML '&${node.anchor}' bị từ chối (twin.yaml data thuần không dùng anchor/alias)`;
        return visit.BREAK;
      }
      if (node.tag !== undefined && !STANDARD_TAGS.has(node.tag)) {
        astProblem = `custom tag YAML '${node.tag}' bị từ chối (type lạ không vào twin.yaml)`;
        return visit.BREAK;
      }
    }
    return undefined;
  });
  if (astProblem !== undefined) {
    diagnostics.push(twinDiag('TWN-E001', `'${file}': ${astProblem}`, file));
    return { diagnostics };
  }

  let plain: unknown;
  try {
    plain = doc.toJS() as unknown;
  } catch (err) {
    diagnostics.push(
      twinDiag(
        'TWN-E001',
        `'${file}' không phân tích được YAML: ${err instanceof Error ? err.message : 'lỗi không rõ'}`,
        file,
      ),
    );
    return { diagnostics };
  }

  const walk = (value: unknown, path: string, depth: number): void => {
    if (diagnostics.length >= 20) return;
    if (depth > MAX_TWIN_YAML_DEPTH) {
      diagnostics.push(
        twinDiag(
          'TWN-E004',
          `'${file}' YAML sâu hơn trần ${String(MAX_TWIN_YAML_DEPTH)} cấp tại '${path}'`,
          file,
        ),
      );
      return;
    }
    if (typeof value === 'number' && !Number.isFinite(value)) {
      diagnostics.push(
        twinDiag(
          'TWN-E001',
          `'${file}' giá trị không hữu hạn tại '${path}' (.nan/.inf không hợp lệ trong twin.yaml)`,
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
            twinDiag(
              'TWN-E001',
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

export interface TwinYamlSchemaResult<T> {
  value?: T;
  diagnostics: Diagnostic[];
}

export function parseTwinYamlWithSchema<T>(
  text: string,
  file: string,
  schema: ZodType<T>,
): TwinYamlSchemaResult<T> {
  const parsed = parseTwinYaml(text, file);
  if (parsed.value === undefined) return { diagnostics: parsed.diagnostics };
  const result = schema.safeParse(parsed.value);
  if (!result.success) {
    const diagnostics = result.error.issues.slice(0, 20).map((issue) => {
      const path = issue.path.map(String).join('.');
      return twinDiag(
        'TWN-E001',
        `'${file}'${path !== '' ? ` ${path}` : ''}: ${issue.message}`,
        file,
      );
    });
    return { diagnostics };
  }
  return { value: result.data, diagnostics: [] };
}
