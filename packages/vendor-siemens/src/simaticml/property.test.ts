// Property test cho SimaticML logic (P5.8) — fast-check.
// Nhom property duy nhat theo plan §9: dung lai SCL tat dinh + tokenMap dung vi tri.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseSimaticXml } from './xml.js';
import { reconstructSclText } from './structured-text.js';

const SAFE_TEXT = fc
  .array(fc.constantFrom('a', 'b', 'c', '_', '0', '1', '+', '-', '*', '/', '(', ')', ';', ':', '=', '#', '.'), {
    minLength: 1,
    maxLength: 8,
  })
  .map((chars) => chars.join(''));
const NAME = fc
  .array(fc.constantFrom('a', 'b', 'c', 'x', 'y', '_'), { minLength: 1, maxLength: 6 })
  .map((chars) => chars.join(''));

type Tok =
  | { kind: 'token'; text: string; uid: string }
  | { kind: 'blank'; uid: string }
  | { kind: 'newline'; uid: string }
  | { kind: 'access'; name: string; uid: string };

const tokArb: fc.Arbitrary<Tok[]> = fc.array(
  fc.oneof(
    fc.record({ kind: fc.constant('token' as const), text: SAFE_TEXT, uid: fc.uuid() }),
    fc.record({ kind: fc.constant('blank' as const), uid: fc.uuid() }),
    fc.record({ kind: fc.constant('newline' as const), uid: fc.uuid() }),
    fc.record({ kind: fc.constant('access' as const), name: NAME, uid: fc.uuid() }),
  ),
  { minLength: 1, maxLength: 12 },
);

function toXml(toks: readonly Tok[]): string {
  const inner = toks
    .map((t) => {
      switch (t.kind) {
        case 'token':
          return `<Token Text="${t.text}" UId="${t.uid}" />`;
        case 'blank':
          return `<Blank UId="${t.uid}" />`;
        case 'newline':
          return `<NewLine UId="${t.uid}" />`;
        case 'access':
          return `<Access Scope="LocalVariable" UId="${t.uid}"><Symbol><Component Name="${t.name}" /></Symbol></Access>`;
      }
    })
    .join('');
  return `<Document><StructuredText>${inner}</StructuredText></Document>`;
}

/** Vi tri ky vong cua moi token: (line, col) truoc khi them text vao dong. */
function expected(toks: readonly Tok[]): { text: string; map: Map<string, { line: number; col: number }> } {
  let text = '';
  let line = 1;
  let col = 1;
  const map = new Map<string, { line: number; col: number }>();
  for (const t of toks) {
    switch (t.kind) {
      case 'token':
        map.set(t.uid, { line, col });
        text += t.text;
        col += t.text.length;
        break;
      case 'access': {
        const rendered = `#${t.name}`;
        map.set(t.uid, { line, col });
        text += rendered;
        col += rendered.length;
        break;
      }
      case 'blank':
        map.set(t.uid, { line, col });
        text += ' ';
        col += 1;
        break;
      case 'newline':
        map.set(t.uid, { line, col });
        text += '\n';
        line += 1;
        col = 1;
        break;
    }
  }
  return { text, map };
}

describe('property — reconstructSclText', () => {
  it('text dung lai = noi token + 1 space/Blank + 1 LF/NewLine; tokenMap dung (line, col)', () => {
    fc.assert(
      fc.property(tokArb, (toks) => {
        const doc = parseSimaticXml(toXml(toks), 'prop.xml');
        const st = doc.root.children[0] as NonNullable<typeof doc.root.children[0]>;
        const out = reconstructSclText(st, 'prop.xml');
        expect(out.ok).toBe(true);
        if (!out.ok || out.scl === undefined) throw new Error('reconstruct that bai');
        const { text, map } = expected(toks);
        expect(out.scl.text).toBe(text);
        for (const [uid, pos] of map) {
          const key = `${String(pos.line)}:${String(pos.col)}`;
          expect(out.scl.tokenMap.get(key)).toBe(uid);
        }
        expect(out.scl.tokenMap.size).toBe(map.size);
      }),
      { numRuns: 100 },
    );
  });

  it('tat dinh: cung input -> cung text + tokenMap', () => {
    fc.assert(
      fc.property(tokArb, (toks) => {
        const xml = toXml(toks);
        const run = (): { text: string; map: [string, string][] } => {
          const doc = parseSimaticXml(xml, 'prop.xml');
          const st = doc.root.children[0] as NonNullable<typeof doc.root.children[0]>;
          const out = reconstructSclText(st, 'prop.xml');
          if (!out.ok || out.scl === undefined) throw new Error('reconstruct that bai');
          return { text: out.scl.text, map: [...out.scl.tokenMap.entries()].sort() };
        };
        expect(run()).toEqual(run());
      }),
      { numRuns: 50 },
    );
  });
});
