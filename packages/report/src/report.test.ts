// Unit @vcs/report P6.3.9 commit 2: mẫu strict + HTML tất định.
import { describe, expect, it } from 'vitest';
import { renderReportHtml } from './html.js';
import { lt, reportContentHash, reportKindInfo, type ReportDocument } from './model.js';
import { DEFAULT_REPORT_TEMPLATE, parseReportTemplate, resolveTemplate } from './template.js';

function doc(overrides: Partial<ReportDocument> = {}): ReportDocument {
  return {
    kind: 'fat',
    title: lt('Báo cáo FAT', 'FAT report'),
    projectName: 'crusher-sequence',
    sourceId: 'fat_1',
    sourceState: 'signed',
    draft: false,
    generatedAt: '2026-12-22T00:00:00.000Z',
    summary: [{ label: lt('Bước pass', 'Steps passed'), value: 3 }],
    sections: [
      {
        id: 'steps',
        title: lt('Bước', 'Steps'),
        tables: [
          {
            id: 'steps',
            title: lt('Kết quả', 'Results'),
            columns: [
              { key: 'step', label: lt('Bước', 'Step') },
              { key: 'value', label: lt('Giá trị', 'Value'), numeric: true },
              { key: 'note', label: lt('Ghi chú', 'Note') },
            ],
            rows: [
              { step: '1.1', value: 24.1, note: '<script>alert(1)</script>' },
              { step: '1.2', value: null, note: null },
            ],
          },
        ],
        missing: [lt('run hash bước 1.2', 'run hash of step 1.2')],
      },
      { id: 'punch', title: lt('Punch', 'Punch'), paragraphs: [lt('Không punch A mở', 'No open A punch')] },
    ],
    evidence: [
      {
        artifactId: 'a'.repeat(64),
        name: 'shot.png',
        mime: 'image/png',
        size: 100,
        sha256: 'a'.repeat(64),
        stepId: '1.1',
      },
      {
        artifactId: 'b'.repeat(64),
        name: 'big.png',
        mime: 'image/png',
        size: 999_999,
        sha256: 'b'.repeat(64),
        stepId: '1.2',
      },
    ],
    signatures: [
      {
        name: 'Eng',
        role: 'engineer',
        at: '2026-12-22T01:00:00.000Z',
        contentHash: 'c'.repeat(64),
        statementVersion: 1,
        current: true,
      },
    ],
    limitations: [lt('Ký lite không phải PKI pháp lý', 'Lite signature is not legal PKI')],
    ...overrides,
  };
}

describe('mẫu core-reports strict (Q1)', () => {
  it('mặc định bilingual/A4/mọi mục bật', () => {
    expect(DEFAULT_REPORT_TEMPLATE.language).toBe('bilingual');
    expect(DEFAULT_REPORT_TEMPLATE.paper).toBe('A4');
    expect(Object.values(DEFAULT_REPORT_TEMPLATE.sections).every(Boolean)).toBe(true);
  });

  it('parse YAML hợp lệ + mục tắt', () => {
    const r = parseReportTemplate(
      'documentNumber: FAT-001\nrevision: "2"\nlanguage: vi\npaper: A3\nsections:\n  punch: false\n',
    );
    expect(r.diagnostics).toEqual([]);
    expect(r.template?.documentNumber).toBe('FAT-001');
    expect(r.template?.sections.punch).toBe(false);
    expect(r.template?.sections.steps).toBe(true);
  });

  it('trường lạ/script/HTML bị chặn RPT-E001, không mặc định lặng', () => {
    for (const text of [
      'script: "alert(1)"\n',
      'header: "<b>x</b>"\n',
      'language: fr\n',
      'logoPath: ../secret.pem\n',
      'logoPath: config/token.txt\n',
      'sections:\n  hack: true\n',
    ]) {
      const r = parseReportTemplate(text);
      expect(r.template, text).toBeUndefined();
      expect(r.diagnostics[0]?.code, text).toBe('RPT-E001');
    }
  });

  it('loại chưa có dữ liệu hiện phase mở, không giả available', () => {
    expect(reportKindInfo('fat').available).toBe(true);
    expect(reportKindInfo('loopcheck')).toMatchObject({ available: true, needsSource: 'fat-session' });
    expect(reportKindInfo('sat')).toMatchObject({ available: true, needsSource: 'fat-session' });
    expect(reportKindInfo('training').available).toBe(false);
  });
});

describe('HTML tự chứa tất định (Q1)', () => {
  it('cùng đầu vào cùng byte; generatedAt ngoài content hash', () => {
    const a = renderReportHtml(doc(), DEFAULT_REPORT_TEMPLATE);
    const b = renderReportHtml(doc(), DEFAULT_REPORT_TEMPLATE);
    expect(a.html).toBe(b.html);
    const later = doc({ generatedAt: '2027-01-01T00:00:00.000Z' });
    expect(reportContentHash(later)).toBe(reportContentHash(doc()));
    expect(renderReportHtml(later, DEFAULT_REPORT_TEMPLATE).html).not.toBe(a.html);
  });

  it('không script/tài nguyên ngoài; dữ liệu người dùng được escape', () => {
    const { html } = renderReportHtml(doc(), DEFAULT_REPORT_TEMPLATE);
    expect(html).not.toContain('<script');
    expect(html).not.toMatch(/src="https?:/);
    expect(html).not.toMatch(/href="https?:/);
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('@page{size:A4');
  });

  it('thiếu hiện thiếu tường minh; bilingual hiện cả hai ngôn ngữ', () => {
    const { html } = renderReportHtml(doc(), DEFAULT_REPORT_TEMPLATE);
    expect(html).toContain('thiếu');
    expect(html).toContain('missing');
    expect(html).toContain('Báo cáo FAT / FAT report');
    const vi = renderReportHtml(doc(), resolveTemplate({ language: 'vi' })).html;
    expect(vi).toContain('<h1>Báo cáo FAT</h1>');
  });

  it('evidence nhỏ nhúng data-URI, vượt trần liên kết + RPT-W002 không cắt lặng', () => {
    const data = new Map([
      ['a'.repeat(64), { mime: 'image/png', base64: 'iVBORw0KGgo=' }],
      ['b'.repeat(64), { mime: 'image/png', base64: 'iVBORw0KGgo=' }],
    ]);
    const { html, diagnostics } = renderReportHtml(doc(), DEFAULT_REPORT_TEMPLATE, {
      evidenceData: data,
      evidenceHref: (ev) => `evidence/${ev.artifactId}-${ev.name}`,
    });
    expect(html).toContain('data:image/png;base64,iVBORw0KGgo=');
    expect(html).toContain(`evidence/${'b'.repeat(64)}-big.png`);
    expect(html).toContain('vượt trần');
    expect(diagnostics.map((d) => d.code)).toEqual(['RPT-W002']);
  });

  it('DRAFT đóng dấu + khung ký tay + tuyên bố giới hạn', () => {
    const { html } = renderReportHtml(
      doc({ draft: true, draftReason: lt('phiên chưa complete', 'session not complete') }),
      DEFAULT_REPORT_TEMPLATE,
    );
    expect(html).toContain('DRAFT');
    expect(html).toContain('phiên chưa complete');
    expect(html).toContain('Ký tay');
    expect(html).toContain('không phải PKI pháp lý');
  });

  it('mục bị mẫu tắt: bỏ khỏi HTML nhưng ghi chú tường minh', () => {
    const { html } = renderReportHtml(doc(), resolveTemplate({ sections: { punch: false } }));
    expect(html).not.toContain('Không punch A mở');
    expect(html).toContain('Mục bị mẫu tắt');
    expect(html).toContain('punch');
  });
});

// Hồi quy gate P6.3.9: trần nhúng theo byte thật + scheme lạ bị bỏ.
describe('HTML evidence cap/scheme (gate P6.3.9)', () => {
  it('size khai nhỏ nhưng bytes thật vượt trần → không nhúng + RPT-W002', () => {
    const big = Buffer.alloc(300 * 1024, 65);
    const { html, diagnostics } = renderReportHtml(
      doc({
        evidence: [
          {
            artifactId: 'c'.repeat(64),
            name: 'big.png',
            mime: 'image/png',
            size: 10,
            sha256: 'c'.repeat(64),
            stepId: '1.1',
          },
        ],
      }),
      resolveTemplate({ evidenceInlineMaxBytes: 1024 }),
      {
        evidenceData: new Map([
          ['c'.repeat(64), { mime: 'image/png', base64: big.toString('base64') }],
        ]),
      },
    );
    expect(html).not.toContain(big.toString('base64').slice(0, 100));
    expect(diagnostics.map((d) => d.code)).toContain('RPT-W002');
  });

  it('evidenceHref javascript: và logoDataUri lạ không lọt HTML', () => {
    const { html } = renderReportHtml(doc(), resolveTemplate({}), {
      evidenceHref: () => 'javascript:alert(1)',
      logoDataUri: 'javascript:alert(1)',
    });
    expect(html).not.toContain('javascript:');
  });
});
