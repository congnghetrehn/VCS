#!/usr/bin/env node
/**
 * check-md-tables: kiểm tra bảng Markdown (.md) bị gãy render theo GitHub
 * Flavored Markdown (GFM) — KHÔNG sửa file, chỉ báo cáo.
 *
 * Chạy:  node scripts/check-md-tables.mjs [--json] [dir]
 *   mặc định quét docs/ (đệ quy). Exit 0 khi không có vấn đề, 1 khi có.
 *
 * Các loại vấn đề (mã):
 *   blank-in-table     (a) dòng trống NẰM TRONG bảng — GFM kết thúc bảng tại
 *                        dòng trống, các hàng sau render thành văn bản thô.
 *   split-row          (b) hàng bảng bị tách thành nhiều dòng vật lý — dòng
 *                        tiếp theo không bắt đầu bằng `|` nhưng dòng sau nữa
 *                        lại là hàng bảng.
 *   cell-count         (c) số ô của hàng khác số ô của header.
 *   missing-delimiter  (d) hai hàng `|` liên tiếp mà không có dòng separator
 *                        `|---|---|` ở giữa — GFM không nhận là bảng.
 *   bad-delimiter      (d) dòng separator sai (ô không chứa `-`, hoặc số ô
 *                        khác header).
 *
 * Quy ước đếm ô: tách theo `|` KHÔNG nằm trong code span (`...`) và không
 * bị escape (`\|`); bỏ ô rỗng đầu/cuối do pipe mở/đóng hàng. Khối code
 * fenced (``` / ~~~) được bỏ qua. Bảng trong blockquote (`> | ...`) được
 * xử lý sau khi bỏ tiền tố `> `.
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

/** Tách một dòng bảng thành các ô (bỏ qua `|` trong code span / `\|`). */
function splitCells(line) {
  let s = line.trim();
  // Bỏ pipe mở/đóng hàng (không nằm trong code span ở đầu/cuối — đủ tốt
  // cho các bảng trong repo: pipe đầu/cuối luôn là delimiter của hàng).
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  let inCode = false;
  let codeTicks = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && s[i + 1] === '|') {
      cur += '|';
      i++;
      continue;
    }
    if (ch === '`') {
      // Đếm độ dài run backtick. Chỉ mở code span khi có run đóng CÙNG
      // độ dài ở phía sau — run không có đối tác (vd `` `` `` rỗng trong
      // "`42 | `` (rỗng...)") là ký tự thường, không được nuốt `|` sau nó.
      // Run đóng phải dài đúng bằng run mở (run dài hơn không đóng được).
      let j = i;
      while (s[j] === '`') j++;
      const run = j - i;
      if (!inCode) {
        let closer = -1;
        for (let k = j; k < s.length; k++) {
          if (s[k] !== '`') continue;
          let m = k;
          while (s[m] === '`') m++;
          if (m - k === run) {
            closer = k;
            break;
          }
          k = m - 1;
        }
        if (closer === -1) {
          cur += s.slice(i, j);
          i = j - 1;
          continue;
        }
        inCode = true;
        codeTicks = run;
      } else if (run === codeTicks) {
        inCode = false;
        codeTicks = 0;
      }
      cur += s.slice(i, j);
      i = j - 1;
      continue;
    }
    if (ch === '|' && !inCode) {
      cells.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur);
  return cells;
}

function isTableLine(line) {
  const s = line.replace(/^\s*(>\s*)+/, '').trimStart();
  return s.startsWith('|');
}

function stripQuote(line) {
  return line.replace(/^\s*(>\s*)+/, '');
}

/** Dòng separator GFM? Trả về số ô, hoặc 0 nếu không phải. */
function delimiterCells(line) {
  const cells = splitCells(stripQuote(line).trim());
  if (cells.length === 0) return 0;
  for (const c of cells) {
    if (!/^\s*:?-{1,}:?\s*$/.test(c)) return 0;
  }
  return cells.length;
}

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

function checkFile(absPath) {
  const rel = relative(ROOT, absPath).split('\\').join('/');
  const text = readFileSync(absPath, 'utf8');
  const lines = text.split('\n');
  const issues = [];
  let inFence = false;
  let fenceChar = '';
  let i = 0;
  while (i < lines.length) {
    const raw = lines[i];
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
      i++;
      continue;
    }
    if (inFence) {
      i++;
      continue;
    }
    if (!isTableLine(raw)) {
      i++;
      continue;
    }
    // Dòng `|` — có phải header của bảng không? Dòng sau phải là separator.
    const next = lines[i + 1];
    if (next === undefined || delimiterCells(next) === 0) {
      // Không có separator sau: có thể là 2 hàng `|` liên tiếp (thiếu
      // separator) hoặc chỉ là dòng chứa `|` lẻ — chỉ báo khi dòng sau
      // cũng là hàng `|` có cùng số ô (>= 2 ô) để tránh nhiễu.
      if (
        next !== undefined &&
        isTableLine(next) &&
        splitCells(stripQuote(raw).trim()).length >= 2 &&
        splitCells(stripQuote(raw).trim()).length ===
          splitCells(stripQuote(next).trim()).length
      ) {
        issues.push({
          line: i + 1,
          type: 'missing-delimiter',
          detail: `hàng ${splitCells(stripQuote(raw).trim()).length} ô nhưng dòng sau không phải separator`,
        });
      }
      i++;
      continue;
    }
    const headerCells = splitCells(stripQuote(raw).trim()).length;
    const delimCells = delimiterCells(next);
    const tableStart = i;
    if (delimCells !== headerCells) {
      issues.push({
        line: i + 2,
        type: 'bad-delimiter',
        detail: `separator có ${delimCells} ô, header có ${headerCells} ô`,
      });
    }
    i += 2; // qua header + separator
    // Thân bảng: các hàng `|` liên tiếp; dòng trống / dòng không-`|` xen giữa.
    let bodyRow = 0;
    while (i < lines.length) {
      const cur = lines[i];
      if (cur.trim() === '') {
        // Dòng trống: bảng có tiếp tục sau đó không?
        let j = i + 1;
        while (j < lines.length && lines[j].trim() === '') j++;
        if (j < lines.length && isTableLine(lines[j]) && bodyRow > 0) {
          issues.push({
            line: i + 1,
            type: 'blank-in-table',
            detail: `dòng trống trong bảng (bắt đầu dòng ${tableStart + 1}, hàng R-... sau đó render thô)`,
          });
          i = j; // tiếp tục quét từ hàng sau dòng trống
          continue;
        }
        break; // bảng kết thúc thật
      }
      if (isTableLine(cur)) {
        bodyRow++;
        const n = splitCells(stripQuote(cur).trim()).length;
        if (n !== headerCells) {
          issues.push({
            line: i + 1,
            type: 'cell-count',
            detail: `hàng có ${n} ô, header có ${headerCells} ô`,
          });
        }
        i++;
        continue;
      }
      // Dòng không trống, không bắt đầu bằng `|`: hàng bị tách hay bảng hết?
      const after = lines[i + 1];
      if (after !== undefined && isTableLine(after) && bodyRow > 0) {
        issues.push({
          line: i + 1,
          type: 'split-row',
          detail: `dòng không bắt đầu bằng '|' xen giữa các hàng bảng (hàng trước là dòng ${i})`,
        });
        i++;
        continue;
      }
      break; // bảng kết thúc thật
    }
  }
  return { file: rel, issues };
}

if (!existsSync(SCAN_DIR)) {
  console.error(`Không tìm thấy thư mục: ${SCAN_DIR}`);
  process.exit(2);
}

const files = listMd(SCAN_DIR);
let total = 0;
const byType = {};
const results = [];
for (const f of files) {
  const r = checkFile(f);
  if (r.issues.length > 0) {
    results.push(r);
    total += r.issues.length;
    for (const it of r.issues) byType[it.type] = (byType[it.type] ?? 0) + 1;
  }
}

if (asJson) {
  console.log(JSON.stringify({ files: files.length, total, byType, results }, null, 2));
} else {
  console.log(`Quét ${files.length} file .md trong ${dirArg}/`);
  console.log(`Tổng vấn đề: ${total}`);
  for (const [t, n] of Object.entries(byType).sort()) {
    console.log(`  ${t}: ${n}`);
  }
  for (const r of results) {
    console.log(`\n${r.file} (${r.issues.length}):`);
    for (const it of r.issues) {
      console.log(`  dòng ${it.line} [${it.type}] ${it.detail}`);
    }
  }
  if (total === 0) console.log('OK: không có bảng gãy render.');
}
process.exit(total === 0 ? 0 : 1);
