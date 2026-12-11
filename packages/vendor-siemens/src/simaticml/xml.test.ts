// Test XML reader an toàn (M5 §9.3) — @vcs/vendor-siemens (P5.7).
import { describe, expect, it } from 'vitest';
import {
  localNameOf,
  MAX_SIMATICML_DEPTH,
  parseSimaticXml,
  walkDescendants,
} from './xml.js';

const MINIMAL = `<?xml version="1.0" encoding="utf-8"?>
<Document>
  <Engineering version="V21" />
  <SW.Blocks.FB ID="0">
    <AttributeList>
      <Name>FB_Test</Name>
      <Number>1</Number>
    </AttributeList>
  </SW.Blocks.FB>
</Document>`;

describe('parseSimaticXml', () => {
  it('parse file toi thieu: root Document, Engineering V21, block FB_Test', () => {
    const doc = parseSimaticXml(MINIMAL, 'FB_Test.xml');
    expect(doc.root.localName).toBe('Document');
    expect(doc.source).toBe('FB_Test.xml');
    const fb = doc.root.children.find((c) => c.localName === 'SW.Blocks.FB');
    expect(fb).toBeDefined();
    expect(fb?.attrs['ID']).toBe('0');
  });

  it('BOM o dau file duoc loai (file that co BOM)', () => {
    const doc = parseSimaticXml(`\uFEFF${MINIMAL}`, 'FB_Test.xml');
    expect(doc.root.localName).toBe('Document');
  });

  it('khai bao <?xml?> duoc bo qua', () => {
    const doc = parseSimaticXml(MINIMAL, 'x.xml');
    expect(doc.root.children.some((c) => c.name.startsWith('?'))).toBe(false);
  });

  it('processing instruction bi bo qua', () => {
    const text = MINIMAL.replace('<Document>', '<Document>\n  <?pi-test data?>');
    const doc = parseSimaticXml(text, 'x.xml');
    expect(doc.root.localName).toBe('Document');
  });

  it('DOCTYPE bi tu choi (XXE)', () => {
    const text = `<?xml version="1.0"?><!DOCTYPE Document [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><Document><Engineering version="V21" /></Document>`;
    expect(() => parseSimaticXml(text, 'x.xml')).toThrow(/DOCTYPE/);
  });

  it('DOCTYPE viet thuong cung bi tu choi', () => {
    const text = `<?xml version="1.0"?><!doctype html><Document />`;
    expect(() => parseSimaticXml(text, 'x.xml')).toThrow(/DOCTYPE/i);
  });

  it('XML khong hop le bi tu choi kem dong/cot', () => {
    const text = `<Document><Engineering version="V21"></Document>`;
    expect(() => parseSimaticXml(text, 'x.xml')).toThrow(/dòng \d+, cột \d+/);
  });

  it('root khong phai Document bi tu choi', () => {
    expect(() => parseSimaticXml(`<Foo><Bar /></Foo>`, 'x.xml')).toThrow(/<Document>/);
  });

  it('XML rong bi tu choi', () => {
    expect(() => parseSimaticXml('', 'x.xml')).toThrow(/rỗng/);
  });

  it('qua gioi han kich thuoc bi tu choi', () => {
    const big = `<Document>${'x'.repeat(100)}</Document>`;
    expect(() => parseSimaticXml(big, 'x.xml', { maxBytes: 10 })).toThrow(/quá lớn/);
  });

  it('long nhau qua sau bi tu choi (gioi han cua lib hoac cua toNode)', () => {
    const deep = '<Document>' + '<A>'.repeat(MAX_SIMATICML_DEPTH + 1) + 'x' + '</A>'.repeat(MAX_SIMATICML_DEPTH + 1) + '</Document>';
    expect(() => parseSimaticXml(deep, 'x.xml')).toThrow();
  });

  it('entity chuan duoc giai (&amp; &lt; &quot;)', () => {
    const text = `<Document><SW.Blocks.GlobalDB ID="0"><AttributeList><Interface><Sections><Section Name="Static"><Member Name="M" Datatype="&quot;UDT_X&quot;" /></Section></Sections></Interface><Name>DB_X</Name></AttributeList></SW.Blocks.GlobalDB></Document>`;
    const doc = parseSimaticXml(text, 'x.xml');
    const member = walkDescendants(doc.root).find((n) => n.localName === 'Member');
    expect(member?.attrs['Datatype']).toBe('"UDT_X"');
  });

  it('ten __proto__ bi chinh lib tu choi (SECURITY) — khong tao node, khong pollution', () => {
    const text = `<Document><__proto__><polluted>yes</polluted></__proto__><Engineering version="V21" /></Document>`;
    expect(() => parseSimaticXml(text, 'x.xml')).toThrow(/__proto__/);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('vi tri line/col duoc ghi (node thu 2 o dong 3)', () => {
    const text = `<Document>\n  <Engineering version="V21" />\n  <SW.Blocks.FB ID="0">\n    <AttributeList><Name>FB_Test</Name></AttributeList>\n  </SW.Blocks.FB>\n</Document>`;
    const doc = parseSimaticXml(text, 'x.xml');
    const fb = doc.root.children.find((c) => c.localName === 'SW.Blocks.FB');
    expect(fb?.line).toBe(3);
    expect(fb?.col).toBe(3);
  });

  it('localName bo namespace prefix (foo:Member -> Member)', () => {
    const text = `<Document><foo:Member Name="M" Datatype="Bool" /></Document>`;
    const doc = parseSimaticXml(text, 'x.xml');
    const member = doc.root.children.find((c) => c.localName === 'Member');
    expect(member?.name).toBe('foo:Member');
    expect(member?.localName).toBe('Member');
  });

  it('localNameOf: nhieu dau : chi lay phan sau dau cuoi', () => {
    expect(localNameOf('a:b:c')).toBe('c');
    expect(localNameOf('SW.Blocks.FB')).toBe('SW.Blocks.FB');
  });

  it('nhieu element cung ten thanh mang theo thu tu file', () => {
    const text = `<Document><List><Item>A</Item><Item>B</Item><Item>C</Item></List></Document>`;
    const doc = parseSimaticXml(text, 'x.xml');
    const list = doc.root.children[0] as { children: { text?: string }[] };
    expect(list.children.map((c) => c.text)).toEqual(['A', 'B', 'C']);
  });

  it('thu tu file duoc giu giua cac tag khac nhau (P5.8 — token StructuredText)', () => {
    // fast-xml-parser (không preserveOrder) nhóm con theo tên tag; toNode
    // phải khôi phục thứ tự file bằng line/col (không thì dựng SCL sai).
    const text = `<Document><Seq><Access UId="1" /><Blank UId="2" /><Token UId="3" /><Blank UId="4" /><Access UId="5" /><Token UId="6" /></Seq></Document>`;
    const doc = parseSimaticXml(text, 'x.xml');
    const seq = doc.root.children[0];
    expect(seq?.children.map((c) => c.attrs['UId'])).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(seq?.children.map((c) => c.localName)).toEqual([
      'Access',
      'Blank',
      'Token',
      'Blank',
      'Access',
      'Token',
    ]);
  });
});
