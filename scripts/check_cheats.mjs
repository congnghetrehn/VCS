#!/usr/bin/env node
/**
 * check-cheats: phát hiện "mùi lách luật" trong mã nguồn (KHÔNG thay thế review của người).
 *
 * Chạy:  node scripts/check-cheats.mjs [--json] [--strict]
 * Cấu hình: scripts/check-cheats.config.json
 *   { "scanDirs": [...], "extensions": [...], "skipDirs": [...],
 *     "deterministicCore": ["^src/core/"],      // regex (đường dẫn posix tương đối) nơi cấm thời gian/ngẫu nhiên thật
 *     "deterministicAllow": ["^src/core/clock\\.ts$"],
 *     "consoleDirs": ["^src/"],                   // nơi cảnh báo console.log
 *     "disableRules": [] }
 * Allow-list: scripts/check-cheats.allow.json  { "<rule>": [ { "file": "đường/dẫn", "max": 1, "reason": "≥10 ký tự" } ] }
 */
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, relative } from 'node:path';

const ROOT = process.cwd();
const args = new Set(process.argv.slice(2));
const asJson = args.has('--json');
const strict = args.has('--strict');
const toPosix = (p) => p.split('\\').join('/');

const defaults = {
  scanDirs: ['src', 'app', 'apps', 'packages', 'lib', 'server', 'client', 'scripts', 'tools', 'tests', 'test'],
  extensions: ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.py', '.cs', '.java', '.go', '.rs', '.kt'],
  skipDirs: ['node_modules', 'dist', 'build', '.turbo', 'coverage', 'bin', 'obj', '.venv', '__pycache__', '.git', '.next', 'target', 'fixtures-real', '_incoming'],
  deterministicCore: [], deterministicAllow: [], consoleDirs: [], disableRules: [],
};
const cfgPath = join(ROOT, 'scripts', 'check-cheats.config.json');
const cfg = { ...defaults, ...(existsSync(cfgPath) ? JSON.parse(readFileSync(cfgPath, 'utf8')) : {}) };
const coreRe = cfg.deterministicCore.map((s) => new RegExp(s));
const allowRe = cfg.deterministicAllow.map((s) => new RegExp(s));
const consoleRe = cfg.consoleDirs.map((s) => new RegExp(s));
const EXT = new Set(cfg.extensions);
const SKIP = new Set(cfg.skipDirs);
const SKIP_FILES = new Set(['scripts/check-cheats.mjs']);

const isTest = (f) => /\.(test|spec)\.[cm]?[tj]sx?$/.test(f) || /(^|\/)(test|tests|__tests__)\//.test(f) || /(^|\/)test_[^/]+\.py$/.test(f) || /_test\.(go|py)$/.test(f);
const isTs = (f) => /\.[cm]?tsx?$/.test(f);
const isPy = (f) => f.endsWith('.py');
const isCore = (f) => coreRe.some((r) => r.test(f)) && !allowRe.some((r) => r.test(f)) && !isTest(f);
const isConsoleDir = (f) => consoleRe.some((r) => r.test(f)) && !isTest(f);
const commentLine = (l) => /^\s*(?:\/\/|\/\*|\*|#)/.test(l);

const RULES = [
  { id: 'test-only', sev: 'error', re: /\b(?:it|test|describe)\.only\s*\(/, when: () => true, hint: 'Bỏ .only — làm các test khác bị bỏ qua im lặng.' },
  { id: 'test-skip', sev: 'error', re: /\b(?:it|test|describe)\.(?:skip|todo)\s*\(|\bx(?:it|describe)\s*\(|@pytest\.mark\.skip\b|@Disabled\b|\bt\.Skip\(/, when: () => true, hint: 'Không skip/todo test; nếu bắt buộc: allow-list kèm lý do.' },
  { id: 'ts-suppress', sev: 'error', re: /@ts-(?:ignore|nocheck|expect-error)|#\s*type:\s*ignore|#\s*noqa\b|#\s*nosec\b/, when: (f) => isTs(f) || isPy(f), hint: 'Sửa kiểu/ lỗi lint cho đúng thay vì tắt kiểm tra.' },
  { id: 'lint-disable', sev: 'error', re: /eslint-disable|pylint:\s*disable|rubocop:disable/, when: () => true, hint: 'Không tắt lint; nếu bắt buộc: ADR + allow-list.' },
  { id: 'explicit-any', sev: 'error', re: /:\s*any\b|\bas\s+any\b|<any>/, when: isTs, skipComments: true, hint: 'Chỉ ở ranh giới I/O đã validate (ghi `// boundary:`) và phải allow-list.' },
  { id: 'time-random', sev: 'error', re: /\bDate\.now\s*\(|\bperformance\.now\s*\(|\bMath\.random\s*\(|\bnew\s+Date\s*\(\s*\)|\btime\.time\s*\(|\brandom\.random\s*\(|\bdatetime\.now\s*\(/, when: isCore, skipComments: true, hint: 'Lõi tất định: dùng đồng hồ mô phỏng/ PRNG có seed.' },
  { id: 'console', sev: 'warn', re: /\bconsole\.(?:log|debug)\s*\(|\bprint\s*\(/, when: isConsoleDir, skipComments: true, hint: 'Dùng logger/ diagnostic.' },
  { id: 'todo-no-ref', sev: 'warn', re: /\b(?:TODO|FIXME|HACK|XXX)\b(?!\s*\((?:#\d+|OQ-\d+)\))/, when: () => true, hint: 'Gắn tham chiếu: TODO(OQ-12) hoặc TODO(#34).' },
  { id: 'empty-catch', sev: 'error', re: /catch\s*(?:\([^)]*\))?\s*\{\s*\}|except[^:\n]*:\s*pass\b/, when: () => true, hint: 'Không nuốt lỗi: xử lý, ghi nhận hoặc ném lại.' },
  { id: 'trivial-assert', sev: 'error', re: /expect\(\s*true\s*\)\.toBe\(\s*true\s*\)|expect\(\s*(\d+)\s*\)\.toBe\(\s*\1\s*\)|assert\s+True\s*$|assertTrue\(\s*true\s*\)/, when: isTest, hint: 'Assert tầm thường không chứng minh gì.' },
].filter((r) => !cfg.disableRules.includes(r.id));

function walk(dir, out) {
  let names; try { names = readdirSync(dir); } catch { return; }
  for (const n of names) {
    if (SKIP.has(n)) continue;
    const p = join(dir, n); let st; try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) walk(p, out); else if (EXT.has(extname(n))) out.push(p);
  }
}
const files = [];
for (const d of cfg.scanDirs) { const abs = join(ROOT, d); if (existsSync(abs)) walk(abs, files); }

const findings = [];
for (const abs of files) {
  const rel = toPosix(relative(ROOT, abs));
  if (SKIP_FILES.has(rel)) continue;
  let text; try { text = readFileSync(abs, 'utf8'); } catch { continue; }
  const lines = text.split(/\r?\n/);
  for (const rule of RULES) {
    if (!rule.when(rel)) continue;
    for (let i = 0; i < lines.length; i += 1) {
      if (rule.skipComments && commentLine(lines[i])) continue;
      if (rule.re.test(lines[i])) findings.push({ rule: rule.id, sev: rule.sev, file: rel, line: i + 1, text: lines[i].trim().slice(0, 160), hint: rule.hint });
    }
  }
}

const allowPath = join(ROOT, 'scripts', 'check-cheats.allow.json');
let allow = {}; const allowProblems = [];
if (existsSync(allowPath)) { try { allow = JSON.parse(readFileSync(allowPath, 'utf8')); } catch (e) { allowProblems.push('allow.json không hợp lệ: ' + (e instanceof Error ? e.message : String(e))); } }
for (const [rule, entries] of Object.entries(allow)) {
  if (!Array.isArray(entries)) continue;
  for (const e of entries) if (!e || typeof e.file !== 'string' || typeof e.reason !== 'string' || e.reason.trim().length < 10) allowProblems.push(`allow-list "${rule}": thiếu file/reason (≥10 ký tự): ${JSON.stringify(e)}`);
}
const counts = new Map();
for (const f of findings) counts.set(`${f.rule}|${f.file}`, (counts.get(`${f.rule}|${f.file}`) ?? 0) + 1);
const remaining = findings.filter((f) => {
  const entries = allow[f.rule]; if (!Array.isArray(entries)) return true;
  const e = entries.find((x) => x && x.file === f.file && typeof x.reason === 'string' && x.reason.trim().length >= 10);
  if (!e) return true;
  return (counts.get(`${f.rule}|${f.file}`) ?? 0) > (Number.isInteger(e.max) ? e.max : 1);
});
const errors = remaining.filter((f) => f.sev === 'error');
const warns = remaining.filter((f) => f.sev === 'warn');
const failed = errors.length > 0 || allowProblems.length > 0 || (strict && warns.length > 0);

if (asJson) {
  process.stdout.write(JSON.stringify({ scannedFiles: files.length, errors, warns, allowProblems, failed }, null, 2) + '\n');
} else {
  process.stdout.write(`check-cheats: quét ${files.length} file\n`);
  for (const p of allowProblems) process.stdout.write(`  [allow-list] ${p}\n`);
  for (const [label, list] of [['LỖI', errors], ['CẢNH BÁO', warns]]) {
    if (!list.length) continue;
    process.stdout.write(`\n${label} (${list.length})\n`);
    for (const f of list.slice(0, 60)) process.stdout.write(`  [${f.rule}] ${f.file}:${f.line}  ${f.text}\n      → ${f.hint}\n`);
    if (list.length > 60) process.stdout.write(`  … và ${list.length - 60} mục nữa\n`);
  }
  process.stdout.write(failed ? '\nKẾT QUẢ: KHÔNG ĐẠT\n' : '\nKẾT QUẢ: SẠCH\n');
}
process.exit(failed ? 1 : 0);
