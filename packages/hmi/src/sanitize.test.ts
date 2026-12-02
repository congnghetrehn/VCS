// Test sanitizer SVG (M4 §11.8): mỗi phần tử/thuộc tính cấm có ≥ 1 test.
import { describe, expect, it } from 'vitest';
import { parseSvgFragment, sanitizeSymbolSvg } from './sanitize.js';

describe('sanitizeSymbolSvg — cho phép', () => {
  it('SVG chuẩn của symbol motor qua được, chuẩn hóa tất định', () => {
    const input = '<g><circle cx="24" cy="24" r="20" fill="token:bg" stroke="token:border" stroke-width="2"/><text x="24" y="28" text-anchor="middle">M</text></g>';
    const first = sanitizeSymbolSvg(input);
    const second = sanitizeSymbolSvg(input);
    expect(first.ok).toBe(true);
    expect(first).toEqual(second);
    if (first.ok) expect(first.svg).toBe(input);
  });

  it('bỏ comment + PI, text chỉ khoảng trắng; phần tử rỗng viết tự đóng', () => {
    const result = sanitizeSymbolSvg('<!-- ghi chú --><?xml version="1.0"?><g>  <rect x="0" y="0" width="10" height="10"></rect>  </g>');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.svg).toBe('<g><rect x="0" y="0" width="10" height="10"/></g>');
  });

  it('use href="#id" + xlink:href="#id" được phép; defs/linearGradient/stop được phép', () => {
    const svg = '<g><defs><linearGradient id="g1"><stop offset="0" stop-color="token:run"/></linearGradient></defs><use href="#g1"/><use xlink:href="#g1"/></g>';
    expect(sanitizeSymbolSvg(svg).ok).toBe(true);
  });

  it('data-* hợp lệ: data-show/data-fill-state/data-level/data-rotate/data-blink-state', () => {
    const svg =
      '<g><circle data-show="running|fault" data-fill-state=\'{"running":"token:run","fault":"token:fault"}\' data-blink-state="fault"/><rect data-level="speed" data-level-min="0" data-level-max="100"/><g data-rotate="speed"/></g>';
    const result = sanitizeSymbolSvg(svg);
    expect(result.ok).toBe(true);
  });

  it('CDATA thành text; thực thể &amp; &lt; &#65; giải mã đúng', () => {
    const result = sanitizeSymbolSvg('<text><![CDATA[A & B]]></text>');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.svg).toBe('<text>A &amp; B</text>');
    expect(sanitizeSymbolSvg('<text>&#65;&lt;x&gt;</text>').ok).toBe(true);
  });
});

describe('sanitizeSymbolSvg — phần tử cấm (§11.8)', () => {
  it.each(['script', 'foreignObject', 'style', 'a', 'iframe', 'image', 'animate'])(
    'phần tử <%s> bị chặn → HMI-E005',
    (tag) => {
      const result = sanitizeSymbolSvg(`<g><${tag}>x</${tag}></g>`);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.diagnostics).toHaveLength(1);
        expect(result.diagnostics[0]?.code).toBe('HMI-E005');
        expect(result.diagnostics[0]?.message).toContain(tag);
      }
    },
  );

  it('phần tử cấm lồng sâu vẫn bị chặn; nhiều vi phạm báo đủ', () => {
    const result = sanitizeSymbolSvg('<g><g><script>alert(1)</script><foreignObject/></g></g>');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.diagnostics.length).toBeGreaterThanOrEqual(2);
  });
});

describe('sanitizeSymbolSvg — thuộc tính cấm (§11.8)', () => {
  it.each(['onclick', 'onload', 'onmouseover', 'onClick'])('thuộc tính %s bị chặn', (attr) => {
    const result = sanitizeSymbolSvg(`<g ${attr}="doEvil()"><circle r="1"/></g>`);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.diagnostics[0]?.code).toBe('HMI-E005');
  });

  it('thuộc tính style bị chặn', () => {
    const result = sanitizeSymbolSvg('<circle r="1" style="fill:red"/>');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.diagnostics[0]?.message).toContain('style');
  });

  it('thuộc tính ngoài allowlist (vd foo) bị chặn', () => {
    const result = sanitizeSymbolSvg('<circle r="1" foo="bar"/>');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.diagnostics[0]?.message).toContain('foo');
  });

  it('href ngoài #id bị chặn (http, //, javascript:)', () => {
    for (const href of ['http://example.com/x.svg', '//example.com/x', 'javascript:alert(1)', 'data:image/svg+xml;base64,xxx']) {
      const result = sanitizeSymbolSvg(`<use href="${href}"/>`);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.diagnostics[0]?.code).toBe('HMI-E005');
    }
  });

  it('javascript:/data: mã hóa bằng thực thể vẫn bị chặn', () => {
    const result = sanitizeSymbolSvg('<use href="&#106;avascript:alert(1)"/>');
    expect(result.ok).toBe(false);
  });

  it('javascript: trong thuộc tính fill cũng bị chặn', () => {
    const result = sanitizeSymbolSvg('<rect width="1" height="1" fill="javascript:alert(1)"/>');
    expect(result.ok).toBe(false);
  });
});

describe('sanitizeSymbolSvg — giá trị data-* sai', () => {
  it('data-fill-state không phải JSON / không phải object / màu sai → HMI-E005', () => {
    expect(sanitizeSymbolSvg('<circle data-fill-state="not-json"/>').ok).toBe(false);
    expect(sanitizeSymbolSvg('<circle data-fill-state="[1,2]"/>').ok).toBe(false);
    expect(sanitizeSymbolSvg('<circle data-fill-state=\'{"running":"red"}\'/>').ok).toBe(false);
    expect(sanitizeSymbolSvg('<circle data-fill-state=\'{"running":"token:run"}\'/>').ok).toBe(true);
  });

  it('data-level-min/max không phải số → HMI-E005', () => {
    expect(sanitizeSymbolSvg('<rect data-level="x" data-level-min="abc"/>').ok).toBe(false);
    expect(sanitizeSymbolSvg('<rect data-level="x" data-level-max=""/>').ok).toBe(false);
  });

  it('data-show chứa tên trạng thái sai / data-level chứa tên input sai → HMI-E005', () => {
    expect(sanitizeSymbolSvg('<g data-show="running bad name"/>').ok).toBe(false);
    expect(sanitizeSymbolSvg('<rect data-level="1speed"/>').ok).toBe(false);
  });
});

describe('sanitizeSymbolSvg — XML lỗi cú pháp', () => {
  it('thẻ không đóng / thẻ đóng không khớp / thẻ đóng thừa → HMI-E005', () => {
    expect(sanitizeSymbolSvg('<g><circle r="1">').ok).toBe(false);
    expect(sanitizeSymbolSvg('<g></rect>').ok).toBe(false);
    expect(sanitizeSymbolSvg('</g>').ok).toBe(false);
  });

  it('giá trị thuộc tính không có dấu ngoặc / thực thể lạ → HMI-E005', () => {
    expect(sanitizeSymbolSvg('<circle r=1/>').ok).toBe(false);
    expect(sanitizeSymbolSvg('<text>&nbsp;x</text>').ok).toBe(false);
  });

  it('DOCTYPE bị cấm; chuỗi rỗng → HMI-E005', () => {
    expect(sanitizeSymbolSvg('<!DOCTYPE svg [<!ENTITY x "y">]><g/>').ok).toBe(false);
    expect(sanitizeSymbolSvg('   ').ok).toBe(false);
  });
});

describe('parseSvgFragment', () => {
  it('trả cây có attrs + children đúng thứ tự', () => {
    const parsed = parseSvgFragment('<g id="a"><circle r="1"/><text>Hi</text></g>');
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.nodes).toHaveLength(1);
      const g = parsed.nodes[0];
      expect(typeof g).not.toBe('string');
      if (typeof g !== 'string' && g !== undefined) {
        expect(g.name).toBe('g');
        expect(g.attrs).toEqual([{ name: 'id', value: 'a' }]);
        expect(g.children).toHaveLength(2);
      }
    }
  });
});
