#!/usr/bin/env node
/**
 * check-md-citations: kiểm tra dẫn chứng TRẦN (không có tên file) trong docs/.
 *
 * Quy tắc dẫn chứng (chủ sản phẩm, 2026-11-27, mở rộng 2026-11-30): mọi mục
 * đánh số phải ghi dạng đầy đủ `<đường dẫn file .md>/<mục>`, vd
 * `docs/OWNER-INBOX.md/T-002`, `docs/specs/M1-soft-plc-spec.md/§16.5`,
 * `docs/STATE.md/P1.4`.
 *
 * Chạy:  node scripts/check-md-citations.mjs [--json] [dir]
 *   mặc định quét docs/ (đệ quy). Exit 0 khi không còn vấn đề KHẮC PHỤC
 *   ĐƯỢC, 1 khi còn (kể cả khi chỉ còn trường hợp mơ hồ — xem báo cáo).
 *
 * Phân loại:
 *   safe      — có đúng 1 file chính tắc, sửa cơ học được:
 *                 OQ-xxx -> docs/open-questions.md/OQ-xxx
 *                 R-xxx, T-xxx, X-xxx, D-xxx -> docs/OWNER-INBOX.md/<mục>
 *                 S1-S9  -> docs/SPIKES.md/Sx
 *                 A20+   -> docs/AMENDMENTS.md/Axx
 *   context   — § / P\d.\d: cần ngữ cảnh. Checker gợi ý file theo quy tắc
 *               trong suggestFile() (tiền tố `M1 §16.5` / `PRD §9` trên cùng
 *               dòng, § trong chính spec đó, § nguyên trong STATE.md /
 *               verify-owner-guide.md, § trong acceptance/M{n}.md -> spec
 *               của milestone đó, P\d.\d trong STATE.md). Fixer chỉ sửa
 *               khi gợi ý chắc chắn; còn lại là ambiguous.
 *   ambiguous — không xác định được file bằng ngữ cảnh, KHÔNG đoán.
 *               Bao gồm: M\d / G\d (tên khái niệm, không phải dẫn chứng),
 *               § có dấu chấm ngoài spec, tiêu đề (không sửa — đổi anchor TOC).
 *
 * BỎ QUA: dạng đầy đủ (đứng sau `.md/`), khối `## Mục lục` + link neo,
 * code fence, code span (backtick), URL, tên file/path (M2-plant-...,
 * M2.md, ...), tiêu đề (`## ` — báo riêng, không sửa vì đổi anchor TOC).
 */
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, relative } from 'node:path';

const ROOT = process.cwd();
const args = process.argv.slice(2);
const asJson = args.includes('--json');
const dirArg = args.find((a) => !a.startsWith('--')) ?? 'docs';
const SCAN_DIR = join(ROOT, dirArg);

const SKIP_DIRS = new Set([
  'node_modules', 'dist', 'build', '.turbo', 'coverage', 'bin', 'obj',
  '.vcs', 'fixtures-real', '.git', '.next', 'user-chat',
]);

export const CANONICAL = {
  OQ: (t) => `docs/open-questions.md/${t}`,
  R: (t) => `docs/OWNER-INBOX.md/${t}`,
  T: (t) => `docs/OWNER-INBOX.md/${t}`,
  X: (t) => `docs/OWNER-INBOX.md/${t}`,
  D: (t) => `docs/OWNER-INBOX.md/${t}`,
  S: (t) => `docs/SPIKES.md/${t}`,
  A: (t) => `docs/AMENDMENTS.md/${t}`,
};

/** Gợi ý file cho dẫn chứng cần ngữ cảnh; null = mơ hồ.
 *  Quy tắc (chỉ dùng gợi ý CHẮC CHẮN; còn lại là ambiguous):
 *   - `PREFIX §N` trên cùng dòng (M0–M5, PRD, STATE, ...) -> file của PREFIX.
 *   - § trong chính spec đó -> spec đó.
 *   - § nguyên (không dấu chấm) trong STATE.md / verify-owner-guide.md -> file đó.
 *   - § trong docs/acceptance/M{n}.md -> spec của milestone đó.
 *   - P\d.\d trong STATE.md -> docs/STATE.md/Px.y (vd của chủ sản phẩm).
 *  Dạng §N.M (có dấu chấm) ngoài spec thì mơ hồ: đó là mục của 1 spec nào
 *  đó, không xác định được bằng tên file hiện tại. */
const SPEC_OF_MILESTONE = {
  M0: 'docs/specs/M0-skeleton-spec.md',
  M1: 'docs/specs/M1-soft-plc-spec.md',
  M2: 'docs/specs/M2-plant-and-io-import-spec.md',
  M3: 'docs/specs/M3-test-automation-spec.md',
  M4: 'docs/specs/M4-comms-and-hmi-spec.md',
  M5: 'docs/specs/M5-plcsim-s7-simaticml-spec.md',
};
const DOC_KEY_FILE = {
  ...SPEC_OF_MILESTONE,
  PRD: 'docs/PRD.md',
  STATE: 'docs/STATE.md',
  AMENDMENTS: 'docs/AMENDMENTS.md',
  'OWNER-INBOX': 'docs/OWNER-INBOX.md',
  SPIKES: 'docs/SPIKES.md',
  SOUL: 'docs/agent/SOUL.md',
  AGENTS: 'AGENTS.md', // file ở gốc repo, không nằm dưới docs/
};

function suggestSection(rel, token, prefixKey) {
  if (prefixKey && DOC_KEY_FILE[prefixKey]) return DOC_KEY_FILE[prefixKey];
  const spec = /^docs\/specs\/[^/]+\.md$/.test(rel);
  if (spec) return rel;
  const m = /^docs\/acceptance\/(M[0-5])\.md$/.exec(rel);
  if (m) return SPEC_OF_MILESTONE[m[1]];
  const dotted = token.includes('.');
  if (!dotted && (rel === 'docs/STATE.md' || rel === 'docs/verify-owner-guide.md')) return rel;
  return null;
}

function suggestFile(rel, kind, token, prefixKey) {
  if (kind === 'section') return suggestSection(rel, token, prefixKey);
  if (kind === 'phase') {
    if (rel === 'docs/STATE.md') return 'docs/STATE.md';
    return null;
  }
  return null; // milestone, gate: tên khái niệm, không phải dẫn chứng -> mơ hồ
}

const PATTERNS = [
  { kind: 'OQ', re: /\bOQ-\d+\b/g },
  { kind: 'R', re: /\bR-\d+\b/g },
  { kind: 'T', re: /\bT-\d+\b/g },
  { kind: 'X', re: /\bX-\d+\b/g },
  { kind: 'D', re: /\bD-\d+\b/g },
  { kind: 'S', re: /\bS[1-6]\b/g }, // chỉ S1–S6 tồn tại trong SPIKES.md; S7 = giao thức Siemens, KHÔNG phải spike
  { kind: 'A', re: /\bA\d{2,}\b/g },
  { kind: 'section', re: /§\s*\d+(?:\.\d+)*/g },
  { kind: 'phase', re: /\bP\d+\.\d+\b/g },
  { kind: 'milestone', re: /\bM[0-9]\b(?!\.md)/g },
  { kind: 'gate', re: /\bG[0-9]\b(?!\.md)/g },
];

function listMd(dir, out = []) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    const st = statSync(p);
    if (st.isDirectory()) {
      if (!SKIP_DIRS.has(e)) listMd(p, out);
    } else if (st.isFile() && extname(e) === '.md') {
      out.push(p);
    }
  }
  return out;
}

/** Che code span (chỉ khi có run đóng cùng độ dài) và URL bằng khoảng trắng. */
function maskLine(line) {
  const chars = line.split('');
  const blank = (a, b) => {
    for (let k = a; k < b; k++) chars[k] = ' ';
  };
  // URL
  for (const m of line.matchAll(/https?:\/\/\S+|www\.\S+/g)) {
    blank(m.index, m.index + m[0].length);
  }
  // code span
  let i = 0;
  while (i < chars.length) {
    if (chars[i] !== '`') {
      i++;
      continue;
    }
    let j = i;
    while (j < chars.length && chars[j] === '`') j++;
    const run = j - i;
    let closer = -1;
    for (let k = j; k < chars.length; k++) {
      if (chars[k] !== '`') continue;
      let m = k;
      while (m < chars.length && chars[m] === '`') m++;
      if (m - k === run) {
        closer = k;
        break;
      }
      k = m - 1;
    }
    if (closer === -1) {
      i = j;
      continue;
    }
    let m = closer;
    while (m < chars.length && chars[m] === '`') m++;
    blank(i, m);
    i = m;
  }
  return chars.join('');
}

function checkFile(absPath) {
  const rel = relative(ROOT, absPath).split('\\').join('/');
  const lines = readFileSync(absPath, 'utf8').split('\n');
  const issues = [];
  let inFence = false;
  let fenceChar = '';
  let inToc = false;
  lines.forEach((raw, idx) => {
    const lineNo = idx + 1;
    const trimmed = raw.trim();
    const fence = trimmed.match(/^(```|~~~)/);
    if (fence) {
      if (!inFence) {
        inFence = true;
        fenceChar = fence[1];
      } else if (fence[1] === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
      return;
    }
    if (inFence) return;
    if (/^## Mục lục\s*$/.test(raw)) {
      inToc = true;
      return;
    }
    if (inToc) {
      // Khối Mục lục chỉ gồm dòng trống + mục list `- [tên](#neo)`.
      // Dòng khác (blockquote, bảng, đoạn văn) = hết TOC; xử lý tiếp dòng này.
      if (/^\s*$/.test(raw) || /^\s*[-*]\s+\[/.test(raw)) return;
      inToc = false;
    }
    const inHeading = /^#{1,6}\s/.test(raw);
    const masked = maskLine(raw);
    for (const { kind, re } of PATTERNS) {
      re.lastIndex = 0;
      for (const m of masked.matchAll(re)) {
        const token = m[0].replace(/\s+/g, '');
        const start = m.index;
        // Đã là dạng đầy đủ? đứng ngay sau `.md/`.
        const before = masked.slice(0, start);
        if (/[\w./-]+\.md\/$/.test(before)) continue;
        // Tên file/path: đứng sau `/`, hoặc tiếp theo là `-` (M2-plant-...).
        const prevCh = start > 0 ? masked[start - 1] : '';
        const nextCh = masked[start + m[0].length] ?? '';
        if (/[/\w]/.test(prevCh) && kind !== 'section') continue;
        if ((kind === 'milestone' || kind === 'gate') && nextCh === '-') continue;
        const where = inHeading ? 'heading' : 'body';
        // Tiền tố tên tài liệu ngay trước § trên cùng dòng: "M1 §16.5", "PRD §9".
        let prefixKey = null;
        let spanStart = start;
        if (kind === 'section') {
          const pm = before.match(
            /\b(M[0-5]|PRD|STATE|AMENDMENTS|OWNER-INBOX|SPIKES|SOUL|AGENTS)\s*$/,
          );
          if (pm) {
            prefixKey = pm[1];
            spanStart = start - pm[0].length;
          }
        }
        if (kind in CANONICAL) {
          issues.push({
            line: lineNo, type: kind, token, where,
            cls: 'safe', fix: CANONICAL[kind](token),
            spanStart: start, spanEnd: start + m[0].length,
            context: raw.trim().slice(0, 140),
          });
        } else {
          const sug = suggestFile(rel, kind, token, prefixKey);
          issues.push({
            line: lineNo, type: kind, token, where,
            cls: sug && where === 'body' ? 'context' : 'ambiguous',
            fix: sug ? `${sug}/${token}` : null,
            spanStart: prefixKey ? spanStart : start,
            spanEnd: start + m[0].length,
            context: raw.trim().slice(0, 140),
          });
        }
      }
    }
  });
  return { file: rel, issues };
}

if (!existsSync(SCAN_DIR)) {
  console.error(`Không tìm thấy thư mục: ${SCAN_DIR}`);
  process.exit(2);
}

const files = listMd(SCAN_DIR);
const results = [];
let total = 0;
const byType = {};
const byCls = {};
for (const f of files) {
  const r = checkFile(f);
  if (r.issues.length > 0) {
    results.push(r);
    total += r.issues.length;
    for (const it of r.issues) {
      byType[it.type] = (byType[it.type] ?? 0) + 1;
      byCls[it.cls] = (byCls[it.cls] ?? 0) + 1;
    }
  }
}

if (asJson) {
  console.log(JSON.stringify({ files: files.length, total, byType, byCls, results }, null, 2));
} else {
  console.log(`Quét ${files.length} file .md trong ${dirArg}/`);
  console.log(`Tổng dẫn chứng trần: ${total}`);
  console.log('Theo loại:');
  for (const [t, n] of Object.entries(byType).sort()) console.log(`  ${t}: ${n}`);
  console.log('Theo phân loại:');
  for (const [t, n] of Object.entries(byCls).sort()) console.log(`  ${t}: ${n}`);
  for (const r of results) {
    console.log(`\n${r.file} (${r.issues.length}):`);
    for (const it of r.issues) {
      console.log(
        `  dòng ${it.line} [${it.type}/${it.cls}] ${it.token}${it.where === 'heading' ? ' (trong tiêu đề)' : ''}${it.fix ? ` -> ${it.fix}` : ' (mơ hồ)'}`,
      );
    }
  }
  if (total === 0) console.log('OK: không còn dẫn chứng trần.');
}
process.exit(byCls.safe || byCls.context ? 1 : 0);
