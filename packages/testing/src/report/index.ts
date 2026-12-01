// @vcs/testing — báo cáo FAT M3 §10 (P3.4).
export { evidenceChart, expectationChartSvg, valueAt } from './charts.js';
export type { ChartMarker, ChartRegion, EvidenceChartOptions } from './charts.js';
export { buildReportHtml, HTML_SIZE_WARN_BYTES, testAnchorId } from './html.js';
export type { BuildReportHtmlOptions } from './html.js';
export { getReportStrings } from './i18n.js';
export type { ReportLang, ReportStrings } from './i18n.js';
export { toJUnitXml } from './junit.js';
export { parseRequirementsYaml } from './requirements.js';
export { runResultJsonSchema, runResultSchema, validateRunResult } from './results-schema.js';
export { parseUnverifiedList, readUnverifiedList } from './semantics.js';
