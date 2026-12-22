// Test change report P6.8.3: HTML escape, XLSX formula injection,
// JSON content hash, ZIP verify đạt/lệch/hỏng.
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import type { IntakeDiff } from './diff.js';
import {
  buildIntakeDiffPackage,
  intakeDiffContentHash,
  renderIntakeDiffHtml,
  renderIntakeDiffJson,
  renderIntakeDiffXlsx,
  verifyIntakeDiffPackage,
} from './diff-report.js';

const counts = {
  programs: 1, dataTypes: 0, tags: 2, routines: 1, rungs: 1, textLines: 0,
  modules: 0, tasks: 0, addOns: 0, diagnostics: { error: 0, warning: 0, info: 0 },
};

function makeDiff(): IntakeDiff {
  const side = (fingerprint: string) => ({
    fileName: '<script>alert(1)</script>.zap21',
    fileSha256: 'a'.repeat(64),
    fingerprint,
    rungVersion: '0.1.0',
    modelVersion: 1,
    counts,
    diagnostics: [],
    protectedBlocks: [],
    opaqueByReason: {},
    sourceFormat: 'TIA Portal project',
    exportKind: 'full',
  });
  return {
    schemaVersion: 1,
    left: side('a'.repeat(64)),
    right: side('b'.repeat(64)),
    fingerprintEqual: false,
    conclusion: 'changes-found',
    label: { grade: 'evidence-grade-advisory', reasons: [] },
    summary: {
      added: 0, removed: 0, changed: 1, unknownProtected: 0,
      logic: 1, documentation: 0, byCategory: { rung: 1 },
    },
    items: [{
      category: 'rung', state: 'changed', kind: 'logic', key: 'main/main#2',
      leftName: '=HYPERLINK("x")', rightName: 'Main.Main rung 2',
      detail: 'đổi hằng T#100ms -> T#120ms',
      fields: [{ field: 'content', kind: 'logic', left: 'T#100ms', right: 'T#120ms' }],
    }],
    diagnostics: [],
    limitations: ['Diff tư vấn, không kết luận FAT. CHƯA CHẠY _mod.'],
  };
}

const meta = { leftId: 's3', rightId: 's3-mod', generatedAt: '2026-12-23T00:00:00.000Z' };

describe('change report diff P6.8.3', () => {
  it('HTML escape text archive + ghi tư vấn/CHƯA CHẠY _mod + fingerprint', () => {
    const html = renderIntakeDiffHtml(makeDiff(), meta);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('không phải bằng chứng/kết luận FAT');
    expect(html).toContain('CHƯA CHẠY');
    expect(html).toContain('a'.repeat(64));
    expect(html).toContain('T#120ms');
  });

  it('JSON tất định + content hash không phụ thuộc generatedAt', () => {
    const diff = makeDiff();
    const a = renderIntakeDiffJson(diff, meta);
    const b = renderIntakeDiffJson(diff, { ...meta, generatedAt: '2027-01-01T00:00:00.000Z' });
    expect((JSON.parse(a) as { contentHash: string }).contentHash).toBe(
      (JSON.parse(b) as { contentHash: string }).contentHash,
    );
    expect((JSON.parse(a) as { contentHash: string }).contentHash).toBe(intakeDiffContentHash(diff, meta));
    expect(renderIntakeDiffJson(diff, meta)).toBe(a);
  });

  it('XLSX sinh được, ô formula bị tiền tố nháy đơn', async () => {
    const bytes = await renderIntakeDiffXlsx(makeDiff(), meta);
    expect(bytes.subarray(0, 2).toString()).toBe('PK');
    const zip = await JSZip.loadAsync(bytes);
    const sheet = await zip.file('xl/sharedStrings.xml')?.async('string');
    expect(sheet).toContain('&apos;=HYPERLINK');
  });

  it('ZIP verify đạt; sửa JSON trong gói → lệch; zip hỏng → corrupt', async () => {
    const { zip, manifest } = await buildIntakeDiffPackage(makeDiff(), meta);
    expect(manifest.format).toBe('vcs-intake-diff-package');
    const ok = await verifyIntakeDiffPackage(zip);
    expect(ok.ok).toBe(true);
    expect(ok.outcome).toBe('ok');

    const tampered = await JSZip.loadAsync(zip);
    const json = await tampered.file('change-report.json')?.async('string');
    tampered.file('change-report.json', (json ?? '').replace('T#120ms', 'T#999ms'));
    const tamperedBytes = await tampered.generateAsync({ type: 'nodebuffer' });
    const bad = await verifyIntakeDiffPackage(tamperedBytes);
    expect(bad.ok).toBe(false);
    expect(bad.outcome).toBe('mismatch');
    expect(bad.problems.join(' ')).toContain('change-report.json');

    const corrupt = await verifyIntakeDiffPackage(Buffer.from('khong phai zip'));
    expect(corrupt.ok).toBe(false);
    expect(corrupt.outcome).toBe('corrupt');
  });
});
