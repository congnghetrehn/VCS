// Nạp/serialize template kịch bản — @vcs/testing (M6 §9.1, P6.3.1).
// Hash template = sha256(canonicalJson(template đã điền mặc định)) — đổi
// bất kỳ trường nào (kể cả version) là đổi hash; derivedFrom của bản sao
// trỏ đúng (id, version, hash) này để phát hiện lệch (VF-W002).

import { createHash } from 'node:crypto';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  VF_CATALOG,
  diag,
  scenarioTemplateSchema,
  type Diagnostic,
  type ScenarioDerivedFrom,
  type ScenarioTemplate,
} from '@vcs/schemas';

import { canonicalJson } from '../ce/generate.js';

export function scenarioTemplateHash(template: ScenarioTemplate): string {
  return createHash('sha256').update(canonicalJson(template), 'utf8').digest('hex');
}

export interface LoadedScenarioTemplate {
  template?: ScenarioTemplate;
  hash?: string;
  diagnostics: Diagnostic[];
}

/** Parse YAML template; lỗi cú pháp/schema → VF-E001 kèm vị trí file. */
export function loadScenarioTemplateYaml(text: string, file: string): LoadedScenarioTemplate {
  let raw: unknown;
  try {
    raw = parseYaml(text) as unknown;
  } catch (err) {
    return {
      diagnostics: [
        diag(
          'VF-E001',
          'error',
          `YAML template không parse được: ${err instanceof Error ? err.message : String(err)}`,
          { file, line: 1, col: 1 },
          VF_CATALOG.get('VF-E001')?.hint,
        ),
      ],
    };
  }
  const parsed = scenarioTemplateSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      diagnostics: parsed.error.issues.map((issue) =>
        diag(
          'VF-E001',
          'error',
          `template không hợp lệ tại ${issue.path.join('.') || '(gốc)'}: ${issue.message}`,
          { file, line: 1, col: 1 },
          VF_CATALOG.get('VF-E001')?.hint,
        ),
      ),
    };
  }
  return { template: parsed.data, hash: scenarioTemplateHash(parsed.data), diagnostics: [] };
}

/**
 * Serialize template thành YAML tất định để sao chép vào scenarios/.
 * Thứ tự khóa theo schema; trường mặc định rỗng bị bỏ để file người dùng
 * sửa được gọn. Bản sao mang id mới + derivedFrom của template gốc.
 */
export function serializeScenarioTemplate(
  template: ScenarioTemplate,
  opts?: { newId?: string; derivedFrom?: ScenarioDerivedFrom },
): string {
  const t: Record<string, unknown> = {
    kind: template.kind,
    id: opts?.newId ?? template.id,
    version: template.version,
    title: template.title,
    ...(template.description !== undefined ? { description: template.description } : {}),
    category: template.category,
    severity: template.severity,
    tags: template.tags,
    ...(template.requirement.length > 0 ? { requirement: template.requirement } : {}),
    applicability: {
      models: template.applicability.models,
      ...(template.applicability.rolesRequired.length > 0
        ? { rolesRequired: template.applicability.rolesRequired }
        : {}),
      ...(template.applicability.faultsRequired.length > 0
        ? { faultsRequired: template.applicability.faultsRequired }
        : {}),
      ...(template.applicability.presetsRequired.length > 0
        ? { presetsRequired: template.applicability.presetsRequired }
        : {}),
      ...(template.applicability.where !== undefined
        ? { where: template.applicability.where }
        : {}),
    },
    ...(template.parameters.length > 0 ? { parameters: template.parameters } : {}),
    generates: template.generates,
    ...(opts?.derivedFrom !== undefined
      ? { derivedFrom: opts.derivedFrom }
      : template.derivedFrom !== undefined
        ? { derivedFrom: template.derivedFrom }
        : {}),
    ...(template.unavailable !== undefined ? { unavailable: template.unavailable } : {}),
    ...(template.testTitle !== undefined ? { testTitle: template.testTitle } : {}),
    ...(template.testIdSuffix !== undefined ? { testIdSuffix: template.testIdSuffix } : {}),
    ...(template.setup.length > 0 ? { setup: template.setup } : {}),
    ...(template.steps.length > 0 ? { steps: template.steps } : {}),
    ...(template.expect.length > 0 ? { expect: template.expect } : {}),
    ...(template.teardown.length > 0 ? { teardown: template.teardown } : {}),
    ...(template.variants !== undefined ? { variants: template.variants } : {}),
  };
  return stringifyYaml(t, { lineWidth: 0 });
}

/** Id mặc định của bản sao: core.<cat>.<name> → project.<cat>.<name>. */
export function defaultCopyId(templateId: string): string {
  return templateId.startsWith('core.') ? `project.${templateId.slice('core.'.length)}` : templateId;
}

/** Tên file scenarios/ cho một id template (dấu chấm giữ nguyên). */
export function scenarioFileName(templateId: string): string {
  return `${templateId}.yaml`;
}
