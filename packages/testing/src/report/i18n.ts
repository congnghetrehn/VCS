// i18n cho báo cáo HTML (M3 §10.5, P3.4).
// Từ điển JSON tĩnh (`i18n/vi.json`, `i18n/en.json`); tên thiết bị/tag
// không dịch. Ngôn ngữ mặc định theo `project.language`, dự phòng `en`.

import { readFileSync } from 'node:fs';

export type ReportLang = 'vi' | 'en';

export type ReportStrings = Record<string, string>;

const cache = new Map<ReportLang, ReportStrings>();

function loadStrings(lang: ReportLang): ReportStrings {
  const cached = cache.get(lang);
  if (cached !== undefined) return cached;
  const raw = readFileSync(new URL(`./i18n/${lang}.json`, import.meta.url), 'utf8');
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`i18n báo cáo không hợp lệ: ${lang}.json`);
  }
  const strings: ReportStrings = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (typeof v === 'string') strings[k] = v;
  }
  cache.set(lang, strings);
  return strings;
}

/** Chuỗi i18n cho một ngôn ngữ (`en` khi lang lạ — dự phòng §10.5). */
export function getReportStrings(lang: string): ReportStrings {
  if (lang === 'vi' || lang === 'en') return loadStrings(lang);
  return loadStrings('en');
}
