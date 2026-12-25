#!/usr/bin/env node
// check-tutorial-coverage — đối chiếu docs/tutorial/coverage-matrix.md
// với code thật (P6.9.1, plan docs/plans/P6.9.1.md mục 3).
//
// Kiểm chứng chéo (không hard-code kết quả):
//   - Route: quét path:/legacyRoute()/ph() trong
//     apps/web/src/modules/index.ts.
//   - Help topic: quét topic('<id>', ...) trong
//     apps/web/src/help/help-core.ts.
//   - Lệnh CLI lá: quét cây .command() trong
//     apps/cli/src/commands/index.ts (cùng cách check-parity.mjs).
//   - Hàng shell trong ma trận là kiểm kê tay (menu/dock/phím tắt/
//     theme/ngôn ngữ/kiosk): không parse nguồn, nhưng vẫn kiểm chương
//     đích + loại bao phủ + waiver có lý do như mọi hàng khác.
// Ma trận phải khai đủ mọi route/topic/CLI đúng một lần (hàng shell
// kiểm kê tay cũng không được trùng định danh), không khai định danh
// không có trong code, chương đích thuộc 0–21 hoặc phụ lục A–G, loại
// bao phủ thuộc tập cho phép, hàng waiver phải có lý do thật (không
// rỗng, không "-" / "—") và loại/trạng thái waiver phải nhất quán.
// Trạng thái phải khớp phase-chương (gate P6.9.2): đã viết P6.9.1 =
// chương 0/1/12, đã viết P6.9.2 = chương chính 2–11 (tham chiếu phụ
// tới chương đã viết 0–12 được phép), dự kiến P6.9.3 = chương chính
// 13–21/phụ lục A–G; đã viết một phần bắt buộc ghi phần chưa viết ở
// cột cuối; waiver miễn quy tắc chương nhưng bắt buộc lý do.
// Hàng bảng bắt đầu bằng loại hợp lệ mà sai số cột (≠6) là lệch nêu
// dòng, không bỏ qua lặng. Kèm kiểm link/ảnh trong docs/tutorial/:
// link tương đối phải trỏ file tồn tại, anchor #... phải khớp tiêu đề
// trong file đích (slug kiểu GitHub), ảnh phải tồn tại và alt text
// không rỗng; link chứa % không hợp lệ báo lệch có tên, không crash.
// LƯU Ý ngữ nghĩa: script chỉ kiểm định danh/chương đích thuộc cấu
// trúc, KHÔNG kiểm gán chương có đúng nội dung không (vd twin→chương
// 19, operator-log→chương 10) — phần đó là review tay theo plan P6.9
// ở mỗi cổng, ghi rõ trong docs/tutorial/coverage-matrix.md.
//
// Chạy: node scripts/check-tutorial-coverage.mjs
//       [--root <dir>] [--matrix <file>] [--tutorial-dir <dir>]
// Exit 0 khi khớp; exit 1 + danh sách lệch (đối tượng/vị trí/hướng sửa).

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
function argValue(name) {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : undefined;
}
const ROOT = resolve(argValue('--root') ?? join(scriptDir, '..'));
const MATRIX = resolve(argValue('--matrix') ?? join(ROOT, 'docs/tutorial/coverage-matrix.md'));
const TUTORIAL_DIR = resolve(argValue('--tutorial-dir') ?? join(ROOT, 'docs/tutorial'));

const errors = [];
function fail(object, location, fix) {
  errors.push(`LỆCH: ${object} | vị trí: ${location} | hướng sửa: ${fix}`);
}

function read(rel) {
  const abs = join(ROOT, rel);
  if (!existsSync(abs)) {
    fail(rel, abs, 'file nguồn phải tồn tại; kiểm lại đường dẫn hoặc khôi phục file');
    return '';
  }
  return readFileSync(abs, 'utf8');
}

/** Route pattern từ registry module (path:/legacyRoute()/ph()). */
function discoverRoutes() {
  const text = read('apps/web/src/modules/index.ts');
  const routes = [];
  const re = /(?:path:\s*|legacyRoute\(\s*|ph\(\s*)['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(text)) !== null) routes.push(m[1]);
  return routes;
}

/** Help topic id từ topic('<id>', ...) trong help-core. */
function discoverHelpTopics() {
  const text = read('apps/web/src/help/help-core.ts');
  const topics = [];
  const re = /\btopic\(['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(text)) !== null) topics.push(m[1]);
  return topics;
}

/** Lệnh CLI lá từ cây .command() (cùng thuật toán check-parity.mjs). */
function discoverCli() {
  const text = read('apps/cli/src/commands/index.ts');
  const vars = new Map([['program', '']]);
  const nodes = [];
  const re = /(?:const\s+(\w+)\s*=\s*)?(\w+)\s*\.command\(['"]([^'"]+)['"]\)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const [, varName, receiver, name] = m;
    if (!vars.has(receiver)) continue;
    const parent = vars.get(receiver);
    const path = parent === '' ? name : `${parent} ${name}`;
    if (varName !== undefined) vars.set(varName, path);
    nodes.push({ path, varName, parent, end: re.lastIndex });
  }
  const parents = new Set(nodes.map((n) => n.parent).filter((p) => p !== ''));
  const leaves = [];
  for (const node of nodes) {
    if (!parents.has(node.path)) {
      leaves.push(node.path);
      continue;
    }
    if (node.varName !== undefined) {
      const nextUseMatch = new RegExp(`\\b${node.varName}\\s*\\.command\\(`).exec(
        text.slice(node.end),
      );
      const segment =
        nextUseMatch === null
          ? text.slice(node.end)
          : text.slice(node.end, node.end + nextUseMatch.index);
      if (segment.includes('.action(')) leaves.push(node.path);
    }
  }
  return leaves.map((p) => `vcs ${p}`);
}

const KINDS = new Set(['route', 'help', 'cli', 'shell']);
const COVERAGE_TYPES = new Set(['làm theo', 'bài phụ', 'tra cứu', 'giới hạn đã biết', 'waiver']);
const STATUSES = new Set([
  'đã viết (P6.9.1)',
  'đã viết một phần (P6.9.1)',
  'đã viết (P6.9.2)',
  'đã viết một phần (P6.9.2)',
  'đã viết (P6.9.3)',
  'đã viết một phần (P6.9.3)',
  'đã viết (P6.9.4)',
  'đã viết một phần (P6.9.4)',
  'dự kiến P6.9.2',
  'dự kiến P6.9.3',
  'waiver',
]);

/** Tách hàng bảng Markdown theo | không nằm trong code span. */
function splitRow(line) {
  const cells = [];
  let cur = '';
  let inCode = false;
  for (const ch of line.trim().replace(/^\||\|$/g, '')) {
    if (ch === '`') inCode = !inCode;
    if (ch === '|' && !inCode) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function parseMatrix() {
  if (!existsSync(MATRIX)) {
    fail('coverage-matrix.md', MATRIX, 'tạo ma trận bao phủ tutorial (P6.9.1)');
    return [];
  }
  const rows = [];
  const lines = readFileSync(MATRIX, 'utf8').split('\n');
  lines.forEach((line, idx) => {
    if (!line.startsWith('|')) return;
    const cells = splitRow(line);
    if (!KINDS.has(cells[0])) return; // tiêu đề/separator/bảng khác
    if (cells.length !== 6) {
      fail(
        `hàng ${cells[0]} dòng ${String(idx + 1)}`,
        `${MATRIX}:${String(idx + 1)}`,
        `hàng ma trận phải đủ 6 cột (Loại | Định danh | Chương | Loại bao phủ | Trạng thái | Lý do), đang có ${String(cells.length)} cột: ${line.trim()}`,
      );
      return;
    }
    const [kind, idCell, chapterCell, type, status, reason] = cells;
    const idMatch = /^`([^`]+)`$/.exec(idCell);
    if (idMatch === null) {
      fail(
        `hàng ${kind} dòng ${String(idx + 1)}`,
        MATRIX,
        'định danh phải nằm trong một code span, vd `/p/:p/dashboard`',
      );
      return;
    }
    rows.push({ kind, id: idMatch[1], chapterCell, type, status, reason, line: idx + 1 });
  });
  return rows;
}

function checkChapterCell(row) {
  const refs = [
    ...row.chapterCell.matchAll(/Chương\s+(\d+)/g),
    ...row.chapterCell.matchAll(/Phụ lục\s+([A-Z])/g),
  ];
  if (refs.length === 0) {
    fail(
      `${row.kind} \`${row.id}\``,
      `${MATRIX}:${String(row.line)}`,
      'cột chương phải trỏ "Chương 0–21" hoặc "Phụ lục A–G"',
    );
    return;
  }
  for (const m of row.chapterCell.matchAll(/Chương\s+(\d+)/g)) {
    const n = Number(m[1]);
    if (n < 0 || n > 21) {
      fail(
        `${row.kind} \`${row.id}\``,
        `${MATRIX}:${String(row.line)}`,
        `chương ${String(n)} không tồn tại trong cấu trúc 0–21; sửa cột chương`,
      );
    }
  }
  for (const m of row.chapterCell.matchAll(/Phụ lục\s+([A-Z])/g)) {
    if (!'ABCDEFG'.includes(m[1])) {
      fail(
        `${row.kind} \`${row.id}\``,
        `${MATRIX}:${String(row.line)}`,
        `phụ lục ${m[1]} không tồn tại trong cấu trúc A–G; sửa cột chương`,
      );
    }
  }
}

/**
 * Nhất quán trạng thái ↔ phase-chương (gate độc lập P6.9.2):
 * chương chính là tham chiếu đầu tiên trong cột chương. Đã viết
 * P6.9.1 = {0,1,12}; đã viết/dự kiến P6.9.2 = {2..11}; dự kiến
 * P6.9.3 = {13..21} hoặc phụ lục A–G (chương 12 đã viết ở P6.9.1
 * nên không là chương chính của dòng dự kiến, chỉ được là tham
 * chiếu phụ). Dòng đã viết được tham chiếu phụ tới chương đã viết
 * tính tới phase đó (vd data-legacy: chính chương 3 P6.9.2, phụ
 * chương 12 P6.9.1). Đã viết một phần: chương chính thuộc phase
 * đã viết một phần, tham chiếu phụ là phần chưa viết nên chương/
 * phụ lục nào cũng được, nhưng cột cuối bắt buộc ghi rõ phần chưa
 * viết. Waiver miễn quy tắc chương (lý do kiểm riêng).
 */
const PHASE_CHAPTERS = new Map([
  ['P6.9.1', new Set([0, 1, 12])],
  ['P6.9.2', new Set([2, 3, 4, 5, 6, 7, 8, 9, 10, 11])],
  ['P6.9.3', new Set([13, 14, 15, 16, 17, 18, 19, 20, 21])],
  // P6.9.4 = PDF/Help Tutorial/kit/walkthrough chạm toàn tuyến 0–21.
  ['P6.9.4', new Set(Array.from({ length: 22 }, (_, i) => i))],
]);
const WRITTEN_UP_TO = new Map([
  ['P6.9.1', new Set([0, 1, 12])],
  ['P6.9.2', new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])],
  ['P6.9.3', new Set(Array.from({ length: 22 }, (_, i) => i))],
  ['P6.9.4', new Set(Array.from({ length: 22 }, (_, i) => i))],
]);

function chapterRefs(chapterCell) {
  const refs = [];
  for (const m of chapterCell.matchAll(/Chương\s+(\d+)|Phụ lục\s+([A-Z])/g)) {
    refs.push(
      m[1] !== undefined
        ? { label: `Chương ${m[1]}`, chapter: Number(m[1]) }
        : { label: `Phụ lục ${m[2]}`, chapter: null },
    );
  }
  return refs;
}

function checkStatusChapter(row) {
  if (row.status === 'waiver') return;
  const written = /^đã viết( một phần)? \((P6\.9\.\d)\)$/.exec(row.status);
  const planned = /^dự kiến (P6\.9\.\d)$/.exec(row.status);
  const phase = written?.[2] ?? planned?.[1];
  if (phase === undefined || !PHASE_CHAPTERS.has(phase)) return; // trạng thái lạ đã báo ở kiểm tập trạng thái
  const partial = written?.[1] !== undefined;
  const refs = chapterRefs(row.chapterCell);
  if (refs.length === 0) return; // thiếu chương đã báo ở checkChapterCell
  const primary = refs[0];
  const phaseChapters = PHASE_CHAPTERS.get(phase);
  const primaryOk =
    primary.chapter !== null
      ? phaseChapters.has(primary.chapter)
      : phase === 'P6.9.3' || phase === 'P6.9.4';
  if (!primaryOk) {
    fail(
      `${row.kind} \`${row.id}\``,
      `${MATRIX}:${String(row.line)}`,
      `trạng thái "${row.status}" không khớp chương chính ${primary.label}; ${phase} chỉ gồm ${phase === 'P6.9.3' ? 'chương 13–21/phụ lục A–G' : phase === 'P6.9.4' ? 'chương 0–21/phụ lục A–G (PDF/Help/kit/walkthrough)' : `chương ${[...phaseChapters].join('/')}`} — sửa trạng thái hoặc gán lại chương đúng phase`,
    );
    return;
  }
  const reason = row.reason.trim();
  if (partial && (reason === '' || reason === '—' || reason === '-')) {
    fail(
      `${row.kind} \`${row.id}\``,
      `${MATRIX}:${String(row.line)}`,
      'trạng thái đã viết một phần nhưng cột cuối không ghi phần chưa viết; ghi rõ phần nào thuộc chương/phụ lục chưa viết',
    );
  }
  for (const ref of refs.slice(1)) {
    if (partial) continue; // tham chiếu phụ = phần chưa viết, chương nào cũng được
    if (ref.chapter === null) {
      if (phase !== 'P6.9.3' && phase !== 'P6.9.4') {
        fail(
          `${row.kind} \`${row.id}\``,
          `${MATRIX}:${String(row.line)}`,
          `trạng thái "${row.status}" nhưng tham chiếu phụ ${ref.label} chưa viết ở phase này; hạ xuống đã viết một phần kèm ghi chú phần chưa viết, hoặc bỏ tham chiếu phụ`,
        );
      }
      continue;
    }
    const allowed =
      planned !== null
        ? phaseChapters.has(ref.chapter) || ref.chapter === 12
        : WRITTEN_UP_TO.get(phase).has(ref.chapter);
    if (!allowed) {
      fail(
        `${row.kind} \`${row.id}\``,
        `${MATRIX}:${String(row.line)}`,
        `trạng thái "${row.status}" nhưng tham chiếu phụ ${ref.label} không thuộc phase/chương đã viết tính tới ${phase}; sửa trạng thái/gán chương hoặc ghi đã viết một phần kèm phần chưa viết`,
      );
    }
  }
}

function checkKind(kind, discovered, rows, sourceLabel) {
  const inMatrix = new Map();
  for (const row of rows.filter((r) => r.kind === kind)) {
    if (inMatrix.has(row.id)) {
      fail(
        `${kind} \`${row.id}\``,
        `${MATRIX}:${String(row.line)}`,
        'định danh trùng dòng trong ma trận; giữ đúng một dòng',
      );
    }
    inMatrix.set(row.id, row);
  }
  const discoveredSet = new Set(discovered);
  for (const id of discovered) {
    if (!inMatrix.has(id)) {
      fail(
        `${kind} \`${id}\``,
        sourceLabel,
        'chưa khai trong ma trận: thêm dòng với chương/bước + loại bao phủ, hoặc waiver kèm lý do',
      );
    }
  }
  for (const id of inMatrix.keys()) {
    if (!discoveredSet.has(id)) {
      fail(
        `${kind} \`${id}\``,
        MATRIX,
        'ma trận khai định danh không có trong code (đã gỡ/đổi tên?); sửa hoặc xóa dòng kèm changelog tutorial',
      );
    }
  }
  return inMatrix.size;
}

/** Kiểm link/ảnh Markdown trong thư mục tutorial (đệ quy .md). */
function checkTutorialLinks() {
  if (!existsSync(TUTORIAL_DIR)) {
    fail('docs/tutorial', TUTORIAL_DIR, 'thư mục tutorial phải tồn tại');
    return { files: 0, links: 0, images: 0 };
  }
  const mdFiles = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const abs = join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      // File _*.md là khuôn/template chứa ví dụ cú pháp, không phải
      // chương học — không kiểm link/ảnh trong đó.
      else if (entry.name.endsWith('.md') && !entry.name.startsWith('_')) mdFiles.push(abs);
    }
  };
  walk(TUTORIAL_DIR);
  let links = 0;
  let images = 0;
  for (const file of mdFiles) {
    const text = readFileSync(file, 'utf8');
    // Ảnh ![alt](src) trước, rồi link [text](href) không phải ảnh.
    for (const m of text.matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)) {
      images += 1;
      const [, alt, src] = m;
      if (alt.trim() === '') {
        fail(`ảnh ${src}`, file, 'alt text rỗng; mô tả nội dung chính của ảnh');
      }
      checkRelativeTarget(file, src, 'ảnh');
    }
    for (const m of text.matchAll(/(?<!!)\[[^\]]*\]\(([^)\s]+)\)/g)) {
      links += 1;
      checkRelativeTarget(file, m[1], 'link');
    }
  }
  return { files: mdFiles.length, links, images };
}

/** Slug tiêu đề kiểu GitHub: thường hóa, bỏ dấu câu, khoảng trắng → -. */
function headingSlug(text) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[`*_~]/g, '')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/ /g, '-');
}

const anchorCache = new Map();
/** Tập anchor hợp lệ của một file .md (tiêu đề ATX, trùng → -1, -2…). */
function anchorsOf(file) {
  const cached = anchorCache.get(file);
  if (cached !== undefined) return cached;
  const anchors = new Set();
  const seen = new Map();
  let inFence = false;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (/^\s*```/.test(line)) inFence = !inFence;
    if (inFence) continue;
    const m = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (m === null) continue;
    const base = headingSlug(m[1]);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    anchors.add(n === 0 ? base : `${base}-${String(n)}`);
  }
  anchorCache.set(file, anchors);
  return anchors;
}

function checkRelativeTarget(fromFile, target, label) {
  if (/^(https?:|mailto:)/.test(target)) return;
  const hashIdx = target.indexOf('#');
  const pathPart = hashIdx >= 0 ? target.slice(0, hashIdx) : target;
  const anchorPart = hashIdx >= 0 ? target.slice(hashIdx + 1) : '';
  let decodedPath;
  let decodedAnchor;
  try {
    decodedPath = decodeURIComponent(pathPart);
    decodedAnchor = decodeURIComponent(anchorPart);
  } catch {
    fail(
      `${label} ${target}`,
      fromFile,
      'link chứa mã % không hợp lệ (vd %zz); sửa URL-encoding hoặc bỏ % khỏi đường dẫn/anchor',
    );
    return;
  }
  const abs = decodedPath === '' ? fromFile : resolve(dirname(fromFile), decodedPath);
  if (!existsSync(abs)) {
    fail(`${label} ${target}`, fromFile, 'đích link/ảnh nội bộ không tồn tại; sửa đường dẫn hoặc tạo file');
    return;
  }
  if (decodedAnchor !== '' && abs.endsWith('.md')) {
    if (!anchorsOf(abs).has(decodedAnchor)) {
      fail(
        `${label} ${target}`,
        fromFile,
        `anchor #${decodedAnchor} không khớp tiêu đề nào trong ${abs}; sửa anchor theo slug GitHub của tiêu đề đích`,
      );
    }
  }
}

/**
 * Training-data (P6.9.2, quyết định kit training offline 2026-12-25):
 * mọi tham chiếu `training-data/...` trong chương tutorial phải có
 * dòng khai trong manifest docs/tutorial/training-data.md, và mọi
 * mục manifest khai dưới training-data/ — file hay thư mục, có
 * extension hay không — phải tồn tại thật trong repo (bộ kit
 * P6.9.4 đóng gói từ đây + kiểm checksum). Tham chiếu viết kiểu
 * Windows `training-data\...` cũng bị bắt (chuẩn hóa \ → / rồi
 * đối chiếu manifest): đường dẫn trong tutorial/manifest dùng dấu
 * / thống nhất để checker + đóng kit không lệch theo hệ điều hành.
 * Tham chiếu không khai = học viên học bằng kit sẽ thiếu file — đỏ
 * nêu tên.
 */
function checkTrainingDataRefs() {
  const manifest = join(TUTORIAL_DIR, 'training-data.md');
  const declared = new Set();
  if (existsSync(manifest)) {
    for (const m of readFileSync(manifest, 'utf8').matchAll(/`(training-data\/[A-Za-z0-9._/-]+)`/g)) {
      declared.add(m[1].replace(/\/$/, ''));
    }
  }
  for (const rel of declared) {
    if (!existsSync(join(TUTORIAL_DIR, rel))) {
      fail(rel, manifest, 'mục manifest khai (file hoặc thư mục) không tồn tại trong docs/tutorial/; tạo fixture/thư mục hoặc sửa manifest');
    }
  }
  let refs = 0;
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else if (entry.name.endsWith('.md') && !entry.name.startsWith('_') && abs !== manifest) {
        const text = readFileSync(abs, 'utf8');
        const found = [
          ...text.matchAll(/training-data\/[A-Za-z0-9._/-]+/g),
          // Kiểu Windows training-data\ch99\fake.csv: bắt cả dạng
          // backslash, chuẩn hóa về / để đối chiếu manifest (probe
          // gate P6.9.2 — trước đây dạng này lọt checker).
          ...text.matchAll(/training-data\\[A-Za-z0-9._\\-]+/g),
        ];
        for (const m of found) {
          const ref = m[0]
            .replace(/\\/g, '/')
            .replace(/[.,;:)]+$/, '')
            .replace(/\/$/, '');
          refs += 1;
          if (!declared.has(ref)) {
            fail(ref, abs, 'file tutorial tham chiếu chưa khai trong training-data.md (đường dẫn chuẩn dùng dấu /); thêm dòng manifest (chương/bước, nguồn, synthetic) hoặc sửa tham chiếu');
          }
        }
      }
    }
  };
  walk(TUTORIAL_DIR);
  if (refs > 0 && !existsSync(manifest)) {
    fail('training-data.md', manifest, 'chương tham chiếu training-data nhưng thiếu manifest; tạo docs/tutorial/training-data.md');
  }
  return { declared: declared.size, refs };
}

const routes = discoverRoutes();
const topics = discoverHelpTopics();
const cli = discoverCli();
const rows = parseMatrix();

for (const row of rows) {
  checkChapterCell(row);
  checkStatusChapter(row);
  if (!COVERAGE_TYPES.has(row.type)) {
    fail(
      `${row.kind} \`${row.id}\``,
      `${MATRIX}:${String(row.line)}`,
      `loại bao phủ "${row.type}" không thuộc tập: ${[...COVERAGE_TYPES].join(' / ')}`,
    );
  }
  if (!STATUSES.has(row.status)) {
    fail(
      `${row.kind} \`${row.id}\``,
      `${MATRIX}:${String(row.line)}`,
      `trạng thái "${row.status}" không thuộc tập: ${[...STATUSES].join(' / ')}`,
    );
  }
  const reason = row.reason.trim();
  const hasReason = reason !== '' && reason !== '—' && reason !== '-';
  if ((row.type === 'waiver' || row.status === 'waiver') && !hasReason) {
    fail(
      `${row.kind} \`${row.id}\``,
      `${MATRIX}:${String(row.line)}`,
      'hàng waiver thiếu lý do; ghi lý do không bao phủ thật ở cột cuối (không rỗng, không "-" / "—")',
    );
  }
  if (row.type === 'waiver' && row.status !== 'waiver') {
    fail(
      `${row.kind} \`${row.id}\``,
      `${MATRIX}:${String(row.line)}`,
      `loại bao phủ waiver nhưng trạng thái "${row.status}"; hàng waiver phải có trạng thái waiver`,
    );
  }
  if (row.status === 'waiver' && row.type !== 'waiver') {
    fail(
      `${row.kind} \`${row.id}\``,
      `${MATRIX}:${String(row.line)}`,
      `trạng thái waiver nhưng loại bao phủ "${row.type}"; nhất quán loại/trạng thái waiver hoặc đổi trạng thái thành dự kiến/đã viết`,
    );
  }
}

// Hàng shell kiểm kê tay: không có nguồn code đối chiếu, nhưng trùng
// định danh vẫn là lệch (hai dòng cùng id làm tổng số/bao phủ sai lặng).
const shellSeen = new Map();
for (const row of rows.filter((r) => r.kind === 'shell')) {
  const first = shellSeen.get(row.id);
  if (first !== undefined) {
    fail(
      `shell \`${row.id}\``,
      `${MATRIX}:${String(row.line)}`,
      `định danh shell trùng dòng ${String(first)} trong ma trận; giữ đúng một dòng`,
    );
  } else {
    shellSeen.set(row.id, row.line);
  }
}

const routeCount = checkKind('route', routes, rows, 'apps/web/src/modules/index.ts');
const helpCount = checkKind('help', topics, rows, 'apps/web/src/help/help-core.ts');
const cliCount = checkKind('cli', cli, rows, 'apps/cli/src/commands/index.ts');
const shellCount = rows.filter((r) => r.kind === 'shell').length;
const linkStats = checkTutorialLinks();
const trainingStats = checkTrainingDataRefs();

if (errors.length > 0) {
  process.stdout.write(`check-tutorial-coverage: ${String(errors.length)} lệch\n`);
  for (const e of errors) process.stdout.write(`${e}\n`);
  process.exit(1);
}
process.stdout.write(
  `check-tutorial-coverage: KHỚP — ma trận ${String(rows.length)} dòng ` +
    `(route ${String(routeCount)}/${String(routes.length)}, help ${String(helpCount)}/${String(topics.length)}, ` +
    `cli ${String(cliCount)}/${String(cli.length)}, shell ${String(shellCount)}); ` +
    `tutorial ${String(linkStats.files)} file .md, ${String(linkStats.links)} link, ${String(linkStats.images)} ảnh đều tồn tại + alt không rỗng; ` +
    `training-data ${String(trainingStats.refs)} tham chiếu/${String(trainingStats.declared)} mục manifest đều khai + tồn tại\n`,
);
