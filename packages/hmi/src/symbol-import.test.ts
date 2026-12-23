// Test import SVG symbol strict (P6.4.3 Q3=A): untrusted input probe.
import { describe, expect, it } from 'vitest';
import { importSvgSymbol } from './symbol-import.js';

const base = { id: 'my_pump', title: 'Bơm riêng', category: 'pumps' };

describe('importSvgSymbol — đạt', () => {
  it('fragment <g> đạt, mặc định inputs [] + state normal, báo cáo đúng', () => {
    const r = importSvgSymbol({ ...base, svg: '<g><circle id="c1" cx="24" cy="24" r="10" fill="token:bg"/><use href="#c1"/></g>' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.symbol.inputs).toEqual([]);
      expect(r.symbol.states).toEqual([{ name: 'normal', when: 'true' }]);
      expect(r.symbol.size).toEqual({ w: 48, h: 48 });
      expect(r.report).toMatchObject({ elementCount: 3, internalIds: ['c1'], unwrappedDocument: false });
    }
  });

  it('tài liệu <svg xmlns viewBox> gỡ vỏ, size suy từ viewBox', () => {
    const r = importSvgSymbol({
      ...base,
      svg: '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 96 64"><rect x="1" y="1" width="10" height="10" fill="#fff"/></svg>',
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.symbol.size).toEqual({ w: 96, h: 64 });
      expect(r.symbol.svg).not.toContain('<svg');
      expect(r.report.unwrappedDocument).toBe(true);
      expect(r.report.viewBox).toBe('0 0 96 64');
    }
  });

  it('gradient + fill url(#id) nội bộ tồn tại đạt', () => {
    const r = importSvgSymbol({
      ...base,
      svg: '<g><defs><linearGradient id="g1"><stop offset="0" stop-color="#fff"/></linearGradient></defs><rect width="10" height="10" fill="url(#g1)"/></g>',
    });
    expect(r.ok).toBe(true);
  });

  it('inputs/states khai tường minh được giữ + validate data-*', () => {
    const r = importSvgSymbol({
      ...base,
      svg: '<g data-show="running"><circle r="5"/></g>',
      inputs: [{ name: 'run', type: 'bool', default: false }],
      states: [
        { name: 'running', when: 'run' },
        { name: 'normal', when: 'true' },
      ],
    });
    expect(r.ok).toBe(true);
  });
});

describe('importSvgSymbol — từ chối ồn ào', () => {
  it.each([
    ['script', '<g><script>alert(1)</script></g>'],
    ['foreignObject', '<g><foreignObject><div>x</div></foreignObject></g>'],
    ['image data URI', '<g><image href="data:image/png;base64,xxx"/></g>'],
    ['animate', '<g><circle r="1"><animate attributeName="r" values="1;2"/></circle></g>'],
    ['set', '<g><circle r="1"><set attributeName="fill" to="red"/></circle></g>'],
    ['handler', '<g onclick="evil()"><circle r="1"/></g>'],
    ['style attr url ngoài', '<circle r="1" style="fill:url(http://evil.example/x)"/>'],
    ['fill url ngoài', '<rect width="1" height="1" fill="url(http://evil.example/x.svg#g)"/>'],
    // Gate P6.4.3: CSS escape/comment trong thuộc tính trình bày được
    // trình duyệt giải mã thành external url() thật (đo Chromium).
    ['fill url CSS escape', '<rect width="1" height="1" fill="u\\72l(http://evil.example/x.svg#g)"/>'],
    ['clip-path url CSS escape', '<rect width="1" height="1" clip-path="\\75rl(http://evil.example/x.svg#c)"/>'],
    ['fill url CSS comment', '<rect width="1" height="1" fill="url/*x*/(http://evil.example/x.svg#g)"/>'],
    ['clip-path url data', '<rect width="1" height="1" clip-path="url(data:image/svg+xml,xxx)"/>'],
    ['href ngoài', '<use href="https://evil.example/x.svg#a"/>'],
    ['href treo', '<use href="#khong-co"/>'],
    ['url treo', '<rect width="1" height="1" fill="url(#khong-co)"/>'],
    ['javascript khoảng trắng', '<use href="java\tscript:alert(1)"/>'],
    ['javascript thực thể', '<use href="&#106;avascript:alert(1)"/>'],
    ['DOCTYPE ENTITY XXE', '<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><g><text>&xxe;</text></g>'],
    ['thuộc tính trùng', '<circle r="1" r="2"/>'],
    ['id trùng', '<g><circle id="a" r="1"/><circle id="a" r="2"/></g>'],
    ['xmlns lạ', '<svg xmlns="http://evil.example/svg" viewBox="0 0 10 10"><circle r="1"/></svg>'],
    ['onload trên vỏ svg', '<svg xmlns="http://www.w3.org/2000/svg" onload="evil()" viewBox="0 0 10 10"><circle r="1"/></svg>'],
  ])('%s → HMI-E005, không symbol', (_name, svg) => {
    const r = importSvgSymbol({ ...base, svg });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.diagnostics.some((d) => d.code === 'HMI-E005')).toBe(true);
  });

  it.each(['../evil', 'C:\\evil', 'a/b', 'UPPER', '', 'a'.repeat(65)])('id %s → HMI-E007', (id) => {
    const r = importSvgSymbol({ ...base, id, svg: '<g><circle r="1"/></g>' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.diagnostics[0]?.code).toBe('HMI-E007');
  });

  it('title/category rỗng, svg rỗng, svg quá trần → HMI-E007', () => {
    expect(importSvgSymbol({ ...base, title: ' ', svg: '<g/>' }).ok).toBe(false);
    expect(importSvgSymbol({ ...base, svg: '  ' }).ok).toBe(false);
    const big = `<g>${'<circle r="1"/>'.repeat(40_000)}</g>`;
    const r = importSvgSymbol({ ...base, svg: big });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.diagnostics[0]?.code).toBe('HMI-E007');
  });

  it('data-show trỏ state chưa khai → từ chối (validateSymbol)', () => {
    const r = importSvgSymbol({ ...base, svg: '<g data-show="running"><circle r="1"/></g>' });
    expect(r.ok).toBe(false);
  });
});
