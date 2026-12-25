#!/usr/bin/env node
// Sinh PDF tutorial từ cùng nguồn Markdown docs/tutorial/ (P6.9.3 thử,
// P6.9.4 chính thức). Không thêm dependency: chuyển tập con Markdown
// tutorial dùng sang HTML in được, rồi Chromium headless (Playwright
// cache hoặc CHROME_BIN) --print-to-pdf. Thiếu Chromium → lỗi rõ ràng,
// không sinh PDF giả.
//
// Dùng: node scripts/build-tutorial-pdf.mjs [--out <pdf>] [--html <html>]
// Mặc định out: docs/tutorial/vcs-tutorial.pdf (không commit mặc định
// ở 9.3; bộ kit 9.4 đóng kèm).

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TUT = join(ROOT, 'docs', 'tutorial');

const args = process.argv.slice(2);
function opt(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}
const OUT = resolve(opt('--out', join(TUT, 'vcs-tutorial.pdf')));
const HTML_OUT = opt('--html', null);
const HTML_PATH = HTML_OUT ? resolve(HTML_OUT) : OUT.replace(/\.pdf$/, '.html');

/**
 * Src ảnh trong HTML: đường TƯƠNG ĐỐI từ thư mục HTML tới assets khi
 * HTML nằm trong/cạnh cây tutorial (kit: tutorial/vcs-tutorial.html
 * + tutorial/assets/… mở offline đúng, PDF Chromium nhúng đúng).
 * HTML xuất ra ngoài cây (vd /tmp) thì nhúng data URI. Tuyệt đối
 * không ghi đường dẫn tuyệt đối máy build vào HTML/PDF (gate P6.9.4
 * F1: file:///home/… lộ đường dẫn + ảnh hỏng khi chuyển máy).
 */
function imgSrc(abs) {
  // HTML nằm trong cây tutorial có assets/ cạnh bên (docs/tutorial/
  // hoặc kit tutorial/ đã chép assets trước khi sinh PDF): src tương
  // đối theo cây tutorial (assets/…) — mở offline đúng, PDF nhúng đúng.
  const htmlDir = dirname(HTML_PATH);
  if (htmlDir === TUT || existsSync(join(htmlDir, 'assets'))) {
    return relative(TUT, abs).split(sep).join('/');
  }
  const rel = relative(htmlDir, abs).split(sep).join('/');
  if (rel && !rel.startsWith('../') && rel !== '..') return rel;
  const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' }[extname(abs).toLowerCase()] ?? 'application/octet-stream';
  return `data:${mime};base64,${readFileSync(abs).toString('base64')}`;
}

// Thứ tự đọc: README (bìa/giới thiệu) → chương 00–21 → phụ lục B–G →
// ma trận A + manifest training-data cuối (tra cứu).
function tutorialFiles() {
  const all = readdirSync(TUT).filter((f) => f.endsWith('.md'));
  const chapters = all.filter((f) => /^\d\d-/.test(f)).sort();
  const appendices = all.filter((f) => /^phu-luc-[b-g]-/.test(f)).sort();
  const ordered = [
    ...(all.includes('README.md') ? ['README.md'] : []),
    ...chapters,
    ...appendices,
    ...(all.includes('coverage-matrix.md') ? ['coverage-matrix.md'] : []),
    ...(all.includes('training-data.md') ? ['training-data.md'] : []),
  ];
  return ordered;
}

function esc(s) {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// Inline: code span trước (không format bên trong), ảnh, link, đậm, nghiêng.
function inline(s, fileSlug) {
  const codes = [];
  let t = esc(s).replace(/`([^`]+)`/g, (_, c) => {
    codes.push(`<code>${c}</code>`);
    return `\uE000${codes.length - 1}\uE001`;
  });
  t = t.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, src) => {
    const abs = resolve(TUT, src);
    return `<img alt="${alt}" src="${imgSrc(abs)}">`;
  });
  t = t.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, text, href) => {
    const md = /^([^#]+\.md)(#.*)?$/.exec(href);
    if (md) {
      const target = md[1].split('/').pop().replace(/\.md$/, '');
      return `<a href="#${target}">${text}</a>`;
    }
    if (href.startsWith('#')) return `<a href="#${fileSlug}">${text}</a>`;
    if (/^https?:/.test(href)) return `<a href="${href}">${text}</a>`;
    return text;
  });
  t = t
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  t = t.replace(/\uE000(\d+)\uE001/g, (_, i) => codes[Number(i)]);
  return t;
}

function slugify(text) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('đ', 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function mdToHtml(md, fileSlug) {
  const lines = md.split('\n');
  const out = [];
  let i = 0;
  let para = [];
  const flushPara = () => {
    if (para.length) {
      out.push(`<p>${inline(para.join(' '), fileSlug)}</p>`);
      para = [];
    }
  };
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      flushPara();
      const buf = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i += 1;
      out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flushPara();
      const level = heading[1].length;
      const text = heading[2].trim();
      // Bỏ mục "Mục lục" tự sinh của từng file — PDF có mục lục chung.
      if (level === 2 && text === 'Mục lục') {
        i += 1;
        while (i < lines.length && (/^\s*-\s+\[/.test(lines[i]) || lines[i].trim() === '')) i += 1;
        continue;
      }
      out.push(
        `<h${level} id="${fileSlug}-${slugify(text)}">${inline(text, fileSlug)}</h${level}>`,
      );
      i += 1;
      continue;
    }
    if (/^\|/.test(line) && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1])) {
      flushPara();
      const cells = (l) =>
        l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push(
        '<table><thead><tr>' +
          head.map((c) => `<th>${inline(c, fileSlug)}</th>`).join('') +
          '</tr></thead><tbody>' +
          rows
            .map(
              (r) =>
                '<tr>' + r.map((c) => `<td>${inline(c, fileSlug)}</td>`).join('') + '</tr>',
            )
            .join('') +
          '</tbody></table>',
      );
      continue;
    }
    if (/^>\s?/.test(line)) {
      flushPara();
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i]))
        buf.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote>${mdToHtml(buf.join('\n'), fileSlug)}</blockquote>`);
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      flushPara();
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items = [];
      while (i < lines.length && (/^\s*([-*]|\d+\.)\s+/.test(lines[i]) || /^\s{2,}\S/.test(lines[i]))) {
        if (/^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, ''));
        } else if (items.length) {
          items[items.length - 1] += ' ' + lines[i].trim();
        }
        i += 1;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(
        `<${tag}>` +
          items
            .map((it) => {
              const check = /^\[([ x])\]\s+(.*)$/.exec(it);
              return check
                ? `<li class="check">${check[1] === 'x' ? '☑' : '☐'} ${inline(check[2], fileSlug)}</li>`
                : `<li>${inline(it, fileSlug)}</li>`;
            })
            .join('') +
          `</${tag}>`,
      );
      continue;
    }
    if (/^---+$/.test(line.trim())) {
      flushPara();
      out.push('<hr>');
      i += 1;
      continue;
    }
    if (line.trim() === '') {
      flushPara();
      i += 1;
      continue;
    }
    para.push(line.trim());
    i += 1;
  }
  flushPara();
  return out.join('\n');
}

const CSS = `
@page { size: A4; margin: 18mm 16mm 20mm;
  @bottom-center { content: "Tutorial VCS — trang " counter(page); font-size: 9pt; color: #555; } }
body { font-family: "Segoe UI", "Noto Sans", sans-serif; font-size: 10.5pt; line-height: 1.55; color: #17202a; }
h1 { font-size: 20pt; color: #0b5394; border-bottom: 2px solid #0e7490; padding-bottom: 6px; page-break-before: always; }
section:first-of-type h1 { page-break-before: avoid; }
h2 { font-size: 14pt; color: #0b5394; margin-top: 1.2em; }
h3 { font-size: 12pt; color: #0e7490; }
code { font-family: Consolas, "DejaVu Sans Mono", monospace; font-size: 9pt; background: #eef2f7; padding: 0 3px; border-radius: 3px; }
pre { background: #0b1220; color: #e6edf3; padding: 10px 12px; border-radius: 6px; overflow-wrap: anywhere; white-space: pre-wrap; }
pre code { background: none; color: inherit; }
table { border-collapse: collapse; width: 100%; font-size: 9pt; margin: 0.8em 0; }
th, td { border: 1px solid #b8c4d0; padding: 4px 6px; vertical-align: top; overflow-wrap: anywhere; }
th { background: #eef2f7; text-align: left; }
blockquote { border-left: 4px solid #0e7490; background: #f2f7fa; margin: 0.8em 0; padding: 6px 12px; }
img { max-width: 100%; border: 1px solid #b8c4d0; border-radius: 4px; }
a { color: #0b5394; text-decoration: none; }
li.check { list-style: none; margin-left: -1.2em; }
.toc li { margin: 0.25em 0; }
`;

function buildHtml() {
  const files = tutorialFiles();
  const sections = [];
  const toc = [];
  for (const file of files) {
    const slug = file.replace(/\.md$/, '');
    const md = readFileSync(join(TUT, file), 'utf8');
    const title = /^#\s+(.*)$/m.exec(md)?.[1]?.trim() ?? slug;
    toc.push(`<li><a href="#${slug}">${esc(title)}</a></li>`);
    sections.push(`<section id="${slug}">\n${mdToHtml(md, slug)}\n</section>`);
  }
  return {
    files,
    html:
      '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8">' +
      '<title>Tutorial VCS — Virtual Commissioning Studio</title>' +
      `<style>${CSS}</style></head><body>` +
      '<h1 style="page-break-before:avoid">Tutorial VCS</h1>' +
      '<p>Virtual Commissioning Studio — học virtual commissioning bằng dự án crusher-sequence. ' +
      'Bản PDF sinh từ cùng nguồn Markdown <code>docs/tutorial/</code>; số liệu khớp commit đóng băng ghi trong README tutorial.</p>' +
      `<h2>Mục lục</h2><ol class="toc">${toc.join('')}</ol>` +
      sections.join('\n') +
      '</body></html>',
  };
}

function findChromium() {
  if (process.env.CHROME_BIN && existsSync(process.env.CHROME_BIN))
    return process.env.CHROME_BIN;
  const cache = join(homedir(), '.cache', 'ms-playwright');
  if (existsSync(cache)) {
    for (const dir of readdirSync(cache).sort().reverse()) {
      for (const rel of [
        'chrome-headless-shell-linux64/chrome-headless-shell',
        'chrome-linux64/chrome',
        'chrome-linux/chrome',
      ]) {
        const p = join(cache, dir, rel);
        if (existsSync(p)) return p;
      }
    }
  }
  for (const p of ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome']) {
    if (existsSync(p)) return p;
  }
  return null;
}

const { files, html } = buildHtml();
const htmlPath = HTML_PATH;
writeFileSync(htmlPath, html, 'utf8');
const chrome = findChromium();
if (!chrome) {
  console.error(
    `build-tutorial-pdf: đã sinh HTML ${htmlPath} (${files.length} file) nhưng không tìm thấy Chromium (đặt CHROME_BIN hoặc cài playwright chromium) — CHƯA sinh PDF.`,
  );
  process.exit(2);
}
execFileSync(
  chrome,
  [
    '--headless',
    '--disable-gpu',
    '--no-sandbox',
    '--no-pdf-header-footer',
    `--print-to-pdf=${OUT}`,
    `file://${htmlPath}`,
  ],
  { stdio: 'inherit' },
);
console.log(
  `build-tutorial-pdf: OK ${OUT} từ ${files.length} file Markdown (${files.join(', ')}); HTML trung gian ${htmlPath}`,
);
