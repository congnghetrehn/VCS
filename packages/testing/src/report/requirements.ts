// Nạp `tests/requirements.yaml` (M3 §10.3 mục 6, P3.4).
// Định dạng: `{ requirements: [{ id, title?, source? }] }` — tạo bằng
// `vcs req import` hoặc viết tay. Lỗi → danh sách lỗi (chuỗi), không throw.

import { z } from 'zod';
import { parseYamlWithSchema } from '@vcs/schemas';
import type { RequirementDef } from '../runner/types.js';

const requirementsFileSchema = z.strictObject({
  requirements: z.array(
    z.strictObject({
      id: z.string().min(1),
      title: z.string().optional(),
      source: z.string().optional(),
    }),
  ),
});

export function parseRequirementsYaml(
  text: string,
  file: string,
): { requirements?: RequirementDef[]; errors: string[] } {
  const parsed = parseYamlWithSchema(file, text, requirementsFileSchema);
  if (parsed.value === undefined) {
    return {
      errors: parsed.diagnostics.map((d) => `${d.code}: ${d.message}`),
    };
  }
  const ids = new Set<string>();
  const errors: string[] = [];
  const requirements: RequirementDef[] = [];
  for (const r of parsed.value.requirements) {
    if (ids.has(r.id)) {
      errors.push(`trùng requirement id '${r.id}'`);
      continue;
    }
    ids.add(r.id);
    requirements.push({
      id: r.id,
      ...(r.title !== undefined ? { title: r.title } : {}),
      ...(r.source !== undefined ? { source: r.source } : {}),
    });
  }
  return { requirements, errors };
}
