// Mẫu báo cáo core-reports — @vcs/report (M6 §9.11, P6.3.9 Q1=A):
// cấu hình khai báo strict reports/template.yaml (logo/số tài liệu/
// revision/mục bật-tắt/ngôn ngữ/khổ giấy), KHÔNG script/HTML tùy ý:
// trường lạ bị chặn, text chứa < > bị chặn, logoPath phải tương đối
// trong dự án và không giống bí mật.

import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import type { Diagnostic } from '@vcs/schemas';
import { rptDiag } from './model.js';

const plainText = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((s) => !/[<>]/.test(s), 'text khai báo thuần, không HTML/script (< > bị chặn)');

export const REPORT_SECTION_KEYS = [
  'cover',
  'gate',
  'steps',
  'loopcheck',
  'punch',
  'deviation',
  'witness',
  'signatures',
  'appendix',
] as const;
export type ReportSectionKey = (typeof REPORT_SECTION_KEYS)[number];

const sectionsSchema = z
  .strictObject({
    cover: z.boolean().optional(),
    gate: z.boolean().optional(),
    steps: z.boolean().optional(),
    loopcheck: z.boolean().optional(),
    punch: z.boolean().optional(),
    deviation: z.boolean().optional(),
    witness: z.boolean().optional(),
    signatures: z.boolean().optional(),
    appendix: z.boolean().optional(),
  })
  .optional();

export const reportTemplateSchema = z.strictObject({
  id: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/)
    .optional(),
  logoText: plainText(100).optional(),
  logoPath: z
    .string()
    .min(1)
    .max(512)
    .refine(
      (s) =>
        !s.startsWith('/') &&
        !/^[A-Za-z]:/.test(s) &&
        !s.includes('\\') &&
        !s.split('/').includes('..'),
      'logoPath phải là đường dẫn tương đối trong dự án (không ../tuyệt đối/backslash)',
    )
    .optional(),
  documentNumber: plainText(100).optional(),
  revision: plainText(50).optional(),
  language: z.enum(['vi', 'en', 'bilingual']).optional(),
  paper: z.enum(['A4', 'A3', 'Letter']).optional(),
  header: plainText(300).optional(),
  footer: plainText(300).optional(),
  sections: sectionsSchema,
  /** Trần nhúng evidence data-URI vào HTML (byte/evidence). */
  evidenceInlineMaxBytes: z.number().int().min(0).max(5 * 1024 * 1024).optional(),
});
export type ReportTemplateInput = z.infer<typeof reportTemplateSchema>;

export interface ReportTemplate {
  id: string;
  logoText: string;
  logoPath?: string;
  documentNumber: string;
  revision: string;
  language: 'vi' | 'en' | 'bilingual';
  paper: 'A4' | 'A3' | 'Letter';
  header?: string;
  footer?: string;
  sections: Record<ReportSectionKey, boolean>;
  evidenceInlineMaxBytes: number;
}

/** Mẫu mặc định pack core-reports khi dự án chưa có template.yaml. */
export const DEFAULT_REPORT_TEMPLATE: ReportTemplate = {
  id: 'core-reports',
  logoText: 'VCS',
  documentNumber: 'VCS-RPT',
  revision: '1',
  language: 'bilingual',
  paper: 'A4',
  sections: {
    cover: true,
    gate: true,
    steps: true,
    loopcheck: true,
    punch: true,
    deviation: true,
    witness: true,
    signatures: true,
    appendix: true,
  },
  evidenceInlineMaxBytes: 256 * 1024,
};

export function resolveTemplate(input: ReportTemplateInput): ReportTemplate {
  return {
    id: input.id ?? DEFAULT_REPORT_TEMPLATE.id,
    logoText: input.logoText ?? DEFAULT_REPORT_TEMPLATE.logoText,
    ...(input.logoPath !== undefined ? { logoPath: input.logoPath } : {}),
    documentNumber: input.documentNumber ?? DEFAULT_REPORT_TEMPLATE.documentNumber,
    revision: input.revision ?? DEFAULT_REPORT_TEMPLATE.revision,
    language: input.language ?? DEFAULT_REPORT_TEMPLATE.language,
    paper: input.paper ?? DEFAULT_REPORT_TEMPLATE.paper,
    ...(input.header !== undefined ? { header: input.header } : {}),
    ...(input.footer !== undefined ? { footer: input.footer } : {}),
    sections: Object.fromEntries(
      REPORT_SECTION_KEYS.map((k) => [k, input.sections?.[k] ?? DEFAULT_REPORT_TEMPLATE.sections[k]]),
    ) as Record<ReportSectionKey, boolean>,
    evidenceInlineMaxBytes:
      input.evidenceInlineMaxBytes ?? DEFAULT_REPORT_TEMPLATE.evidenceInlineMaxBytes,
  };
}

/** Tên tệp giống bí mật (hàng rào như baseline P6.3.6/workspace). */
export function isSecretLikeName(name: string): boolean {
  const base = (name.split('/').pop() ?? name).toLowerCase();
  return (
    base.startsWith('.env') ||
    base.includes('.env.') ||
    base.endsWith('.env') ||
    base.includes('token') ||
    base.includes('secret') ||
    base.includes('password') ||
    base.includes('passwd') ||
    base.includes('credential') ||
    base.includes('api-key') ||
    base.includes('apikey') ||
    base.includes('private-key') ||
    base.includes('private_key') ||
    base.endsWith('.pem') ||
    base.endsWith('.key') ||
    base.endsWith('.p12') ||
    base.endsWith('.pfx') ||
    base.endsWith('.keystore') ||
    base.endsWith('.jks') ||
    base === 'id_rsa' ||
    base.startsWith('id_rsa.') ||
    base === 'id_ed25519' ||
    base.startsWith('id_ed25519.')
  );
}

export interface ParseTemplateResult {
  template?: ReportTemplate;
  diagnostics: Diagnostic[];
}

/** Parse reports/template.yaml strict; sai = RPT-E001, không mặc định lặng. */
export function parseReportTemplate(text: string, file = 'reports/template.yaml'): ParseTemplateResult {
  let raw: unknown;
  try {
    raw = parseYaml(text) as unknown;
  } catch (err) {
    return {
      diagnostics: [
        rptDiag('RPT-E001', `mẫu báo cáo ${file} YAML hỏng: ${err instanceof Error ? err.message : String(err)}`, file),
      ],
    };
  }
  if (raw === null || raw === undefined) raw = {};
  const parsed = reportTemplateSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      diagnostics: parsed.error.issues.map((i) =>
        rptDiag('RPT-E001', `mẫu báo cáo ${file} ${i.path.join('.') || '(gốc)'}: ${i.message}`, file),
      ),
    };
  }
  if (parsed.data.logoPath !== undefined && isSecretLikeName(parsed.data.logoPath)) {
    return {
      diagnostics: [
        rptDiag('RPT-E001', `logoPath '${parsed.data.logoPath}' giống tệp bí mật — không dùng làm logo báo cáo`, file),
      ],
    };
  }
  return { template: resolveTemplate(parsed.data), diagnostics: [] };
}
