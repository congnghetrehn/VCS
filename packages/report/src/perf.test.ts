// Perf P6.3.9: 500 bước + 200 evidence — render HTML + đóng gói +
// verify phải xong trong ngưỡng rộng (số đo thật ghi STATE §66).
import { describe, expect, it } from 'vitest';
import { renderReportHtml } from './html.js';
import { sha256Hex, type ReportDocument } from './model.js';
import { buildFatPackage, verifyFatPackage } from './package.js';
import { DEFAULT_REPORT_TEMPLATE } from './template.js';

describe('perf báo cáo/gói 500 bước + 200 evidence', () => {
  it('render + đóng gói + verify trong ngưỡng', async () => {
    const steps = Array.from({ length: 500 }, (_, i) => ({
      id: `1.${String(i + 1)}`,
      sectionId: '1',
      sectionTitle: 'Phần cứng',
      kind: 'manual' as const,
      title: `Bước ${String(i + 1)}`,
      requirement: [],
      witnessRequired: false,
      evidenceRequired: false,
      criticality: 'major' as const,
      optional: false,
    }));
    const evidence = Array.from({ length: 200 }, (_, i) => {
      const bytes = Buffer.alloc(4096, i % 251);
      return {
        artifactId: sha256Hex(bytes),
        name: `evidence-${String(i)}.bin`,
        mime: 'application/octet-stream',
        bytes,
      };
    });
    const doc: ReportDocument = {
      kind: 'fat',
      title: { vi: 'FAT perf', en: 'FAT perf' },
      subtitle: { vi: '500 bước', en: '500 steps' },
      projectName: 'crusher',
      sourceId: 'fat_perf',
      sourceState: 'completed',
      draft: false,
      generatedAt: '2026-12-22T00:00:00.000Z',
      summary: [{ label: { vi: 'Bước', en: 'Steps' }, value: 500 }],
      sections: [
        {
          id: 'steps',
          title: { vi: 'Bước', en: 'Steps' },
          tables: [
            {
              id: 'steps',
              title: { vi: 'Bước', en: 'Steps' },
              columns: [
                { key: 'step', label: { vi: 'Bước', en: 'Step' } },
                { key: 'result', label: { vi: 'Kết quả', en: 'Result' } },
              ],
              rows: steps.map((s) => ({ step: s.id, result: 'pass' })),
            },
          ],
        },
      ],
      evidence: evidence.map((e) => ({
        artifactId: e.artifactId,
        name: e.name,
        mime: e.mime,
        size: e.bytes.length,
        sha256: e.artifactId,
      })),
      signatures: [],
      limitations: [],
      testCases: steps.map((s) => ({ id: s.id, name: s.title, status: 'pass' as const })),
    };

    const t0 = performance.now();
    const rendered = renderReportHtml(doc, DEFAULT_REPORT_TEMPLATE);
    const htmlMs = performance.now() - t0;
    expect(rendered.html.length).toBeGreaterThan(10_000);

    const t1 = performance.now();
    const built = await buildFatPackage({
      results: {
        format: 'vcs-fat-results', version: 1, draft: false,
        session: {
          id: 'fat_perf', procedureId: 'FAT-PERF', kind: 'fat', state: 'completed',
        },
        snapshot: {
          kind: 'fat', id: 'FAT-PERF', version: 1, title: 'FAT perf', steps,
        },
        baseline: null,
        results: steps.map((s, i) => ({
          id: `res_${String(i)}`, stepId: s.id, status: 'pass', current: true,
          byName: 'eng', byRole: 'engineer', at: '2026-12-22T00:00:00.000Z',
          evidence:
            evidence[i] !== undefined
              ? [{
                  artifactId: evidence[i].artifactId,
                  name: evidence[i].name,
                  mime: evidence[i].mime,
                  size: evidence[i].bytes.length,
                }]
              : [],
        })),
        deviations: [], witnessConfirmations: [], signatures: [], punch: [],
        gate: { canComplete: true, canSign: true },
      },
      reportHtml: rendered.html,
      punchXlsx: Buffer.from('PK-punch'),
      evidence,
      timestamp: new Date('2026-12-22T00:00:00.000Z'),
    });
    const packMs = performance.now() - t1;

    const t2 = performance.now();
    const verified = await verifyFatPackage(built.zip);
    const verifyMs = performance.now() - t2;
    expect(verified.exitCode).toBe(0);

    // Số đo thật cho STATE §66 (không ngưỡng cứng sát máy CI).
    process.stdout.write(
      `PERF P6.3.9 html=${htmlMs.toFixed(1)}ms pack=${packMs.toFixed(1)}ms verify=${verifyMs.toFixed(1)}ms zip=${String(built.zip.length)}B\n`,
    );
    expect(htmlMs + packMs + verifyMs).toBeLessThan(30_000);
  }, 60_000);
});
