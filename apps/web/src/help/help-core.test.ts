// Test Help registry/coverage/search — @vcs/web (P6.7.0, bổ sung 3 lớp 16:40).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as schemas from '@vcs/schemas';
import { createModuleRegistry } from '../modules/index.js';
import { HELP_CONTENT_EN } from './content-en.js';
import { HELP_CONTENT_VI } from './content-vi.js';
import {
  HELP_ROUTE_EXEMPTIONS,
  HELP_TOPICS,
  checkHelpContent,
  checkHelpCoverage,
  checkHelpScreenshots,
  helpFocusRestore,
  normalizeSearchText,
  shellShortcutAction,
  resolveHelpRoute,
  searchHelp,
  topicForPath,
  type HelpScreenshot,
} from './help-core.js';
import { HELP_SCREENSHOTS } from './screenshots.js';

function diagnosticCodes(): Set<string> {
  const codes = new Set<string>();
  for (const value of Object.values(schemas)) {
    if (typeof value === 'object' && 'entries' in value) {
      const entries = (value as { entries: () => [string, unknown][] }).entries;
      if (typeof entries === 'function') {
        try {
          for (const [code] of entries()) {
            if (/^[A-Z]+-[A-Z0-9]+$/.test(code)) codes.add(code);
          }
        } catch {
          // Export khác có entries() không phải catalog — bỏ qua.
        }
      }
    }
  }
  return codes;
}

describe('Help coverage (P6.7.0)', () => {
  it('mọi route thật có Help hoặc ngoại lệ; link/mã chẩn đoán/3 lớp đạt', () => {
    const routes = createModuleRegistry().routes();
    const errors = checkHelpCoverage({
      realRoutes: routes.filter((r) => r.load !== undefined).map((r) => r.path),
      allRoutes: routes.map((r) => r.path),
      topics: HELP_TOPICS,
      exemptions: HELP_ROUTE_EXEMPTIONS,
      diagnosticCodes: diagnosticCodes(),
    });
    expect(errors).toEqual([]);
  });

  it('fixture thiếu Help/hỏng link/mã lạ → đỏ (chứng minh cơ chế)', () => {
    const errors = checkHelpCoverage({
      realRoutes: ['/p/:p/khong-co-help'],
      allRoutes: ['/p/:p/khong-co-help'],
      topics: [
        {
          id: 'x',
          layer: 'workflow',
          module: 'verify',
          routes: ['/p/:p/route-khong-ton-tai'],
          keywords: ['x'],
          codes: ['ZZZ-E999'],
          related: ['khong-co'],
          relatedRoutes: ['/p/:p/hong'],
        },
      ],
      exemptions: {},
      diagnosticCodes: new Set(['VF-E001']),
    });
    expect(errors.length).toBeGreaterThanOrEqual(5);
    expect(errors.join('\n')).toContain('thiếu Help');
    expect(errors.join('\n')).toContain('liên kết màn hỏng');
    expect(errors.join('\n')).toContain('mã chẩn đoán không có trong catalog');
    expect(errors.join('\n')).toContain('thiếu chủ đề overview');
  });

  it('screenshot fixture thiếu file/alt/caption → đỏ; registry thật kiểm ở commit nội dung', () => {
    const bad: HelpScreenshot[] = [
      {
        id: 'bad',
        topicId: 'overview',
        src: '/help/khong-co.png',
        theme: 'light',
        altVi: '',
        altEn: 'x',
        captionsVi: [],
        captionsEn: ['x'],
      },
    ];
    const errors = checkHelpScreenshots(HELP_TOPICS, bad, () => false);
    expect(errors.join('\n')).toContain('file ảnh không tồn tại');
    expect(errors.join('\n')).toContain('alt text vi/en rỗng');
    expect(errors.join('\n')).toContain('caption');
    // Registry thật: file ảnh có thật trong public/help, alt/caption đầy đủ,
    // overview nào cũng có ảnh (bổ sung 16:40).
    expect(HELP_SCREENSHOTS.length).toBeGreaterThanOrEqual(18);
    const realErrors = checkHelpScreenshots(HELP_TOPICS, HELP_SCREENSHOTS, (src) =>
      existsSync(join(process.cwd(), 'apps/web/public', src)),
    );
    expect(realErrors).toEqual([]);
  });
});

describe('Help search', () => {
  it('không dấu khớp có dấu; mã chẩn đoán tìm đúng chủ đề; 3 lớp đều ra', () => {
    expect(normalizeSearchText('Kiểm chứng đường')).toBe('kiem chung duong');
    const byKeyword = searchHelp(HELP_TOPICS, HELP_CONTENT_VI, 'kiem chung');
    expect(byKeyword.some((h) => h.topic.module === 'verify')).toBe(true);
    const byCode = searchHelp(HELP_TOPICS, HELP_CONTENT_VI, 'FAT-E001');
    expect(byCode[0]?.topic.id).toBe('fat-procedures');
    const overview = searchHelp(HELP_TOPICS, HELP_CONTENT_VI, 'tong quan');
    expect(overview.some((h) => h.topic.layer === 'overview')).toBe(true);
    const en = searchHelp(HELP_TOPICS, HELP_CONTENT_EN, 'mutation');
    expect(en.some((h) => h.topic.id === 'verify-mutation')).toBe(true);
  });

  it('topicForPath khớp pattern tham số', () => {
    expect(topicForPath(HELP_TOPICS, '/p/abc/verify/runs/123')?.id).toBe('verify-runs');
    expect(topicForPath(HELP_TOPICS, '/help')?.id).toBe('help');
    expect(topicForPath(HELP_TOPICS, '/khong-co')).toBeNull();
  });

  it('nội dung vi/en đủ mọi chủ đề, đủ 7 mục không rỗng', () => {
    expect(checkHelpContent(HELP_TOPICS, HELP_CONTENT_VI, HELP_CONTENT_EN)).toEqual([]);
  });

  it('gate độc lập: steps đánh số sẵn/caption en rỗng/src traversal → đỏ', () => {
    const vi = structuredClone(HELP_CONTENT_VI);
    const first = vi['overview'];
    if (first !== undefined) first.steps = ['1. Bước đã đánh số'];
    expect(checkHelpContent(HELP_TOPICS, vi, HELP_CONTENT_EN).join('\n')).toContain(
      'đánh số sẵn',
    );
    const badShots: HelpScreenshot[] = [
      {
        id: 'bad2',
        topicId: 'overview',
        src: '/help/../secret.png',
        theme: 'light',
        altVi: 'x',
        altEn: 'x',
        captionsVi: ['x'],
        captionsEn: [''],
      },
    ];
    const errs = checkHelpScreenshots(HELP_TOPICS, badShots, () => true).join('\n');
    expect(errs).toContain('asset local');
    expect(errs).toContain('caption');
  });

  it('resolveHelpRoute: :p thiếu dự án về danh sách, :id giữ chủ đề', () => {
    expect(resolveHelpRoute('/p/:p/dashboard', null)).toBe('/');
    expect(resolveHelpRoute('/p/:p/dashboard', '')).toBe('/');
    expect(resolveHelpRoute('/p/:p/dashboard', 'crusher')).toBe('/p/crusher/dashboard');
    expect(resolveHelpRoute('/p/:p/fat/sessions/:id', 'crusher')).toBeNull();
    expect(resolveHelpRoute('/help', null)).toBe('/help');
  });
});


describe('phím tắt shell + trả tiêu điểm Help (OQ-691)', () => {
  it('phím ? ngoài ô nhập → mở Help (App preventDefault theo action này, ô tìm không nhận dấu ?)', () => {
    expect(shellShortcutAction({ key: '?', targetTagName: 'BODY' })).toBe('help');
    expect(shellShortcutAction({ key: '?', targetTagName: 'BUTTON' })).toBe('help');
    expect(shellShortcutAction({ key: '?', targetTagName: null })).toBe('help');
  });

  it('phím ? khi đang gõ / có modifier / trong HMI designer → không mở HelpPanel', () => {
    for (const tag of ['INPUT', 'TEXTAREA', 'SELECT']) {
      expect(shellShortcutAction({ key: '?', targetTagName: tag })).toBeNull();
    }
    expect(
      shellShortcutAction({ key: '?', targetTagName: 'DIV', targetContentEditable: true }),
    ).toBeNull();
    expect(shellShortcutAction({ key: '?', ctrlKey: true, targetTagName: 'BODY' })).toBeNull();
    expect(shellShortcutAction({ key: '?', metaKey: true, targetTagName: 'BODY' })).toBeNull();
    expect(shellShortcutAction({ key: '?', altKey: true, targetTagName: 'BODY' })).toBeNull();
    // HMI designer có trợ giúp ? riêng (tự preventDefault + toggle dialog).
    expect(
      shellShortcutAction({ key: '?', targetTagName: 'DIV', targetInHmiDesigner: true }),
    ).toBeNull();
  });

  it('Ctrl/Cmd+K → palette kể cả khi đang gõ (hành vi hiện hành giữ nguyên)', () => {
    expect(shellShortcutAction({ key: 'k', ctrlKey: true, targetTagName: 'INPUT' })).toBe('palette');
    expect(shellShortcutAction({ key: 'K', metaKey: true, targetTagName: 'BODY' })).toBe('palette');
    expect(shellShortcutAction({ key: 'k', targetTagName: 'BODY' })).toBeNull();
  });

  it('Esc đóng Help: opener thật → trả opener; opener body/rỗng/đã rời DOM → nút Trợ giúp', () => {
    expect(helpFocusRestore({ tagName: 'BUTTON', isConnected: true })).toBe('opener');
    expect(helpFocusRestore({ tagName: 'A', isConnected: true })).toBe('opener');
    expect(helpFocusRestore({ tagName: 'BODY', isConnected: true })).toBe('help-button');
    expect(helpFocusRestore({ tagName: 'HTML', isConnected: true })).toBe('help-button');
    expect(helpFocusRestore({ tagName: 'BUTTON', isConnected: false })).toBe('help-button');
    expect(helpFocusRestore(null)).toBe('help-button');
  });
});
