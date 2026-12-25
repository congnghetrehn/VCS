#!/usr/bin/env node
// check-i18n — kiểm khóa i18n vi/en đầy đủ (P6.0.4 §5.3/§15.1, chạy CI).
// Kiểm chứng chéo từ code thật:
//   - I18N_KEYS trong apps/web/src/i18n/index.ts;
//   - khóa trong vi.ts/en.ts phải khớp đúng tập I18N_KEYS (thiếu/thừa đỏ);
//   - mọi khóa literal dùng trong apps/web/src qua t(lang, 'key'),
//     i18nText('key'), titleKey: 'key' phải nằm trong I18N_KEYS;
//   - placeholder nội suy {ten} khớp vi/en từng khóa + giá trị không
//     rỗng (P6.7.2 kiểm toán i18n: lệch placeholder làm mất biến khi
//     đổi ngôn ngữ mà parité khóa không bắt được).
// Chạy: node scripts/check-i18n.mjs [--root <dir>]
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
const WEB_SRC = join(ROOT, 'apps', 'web', 'src');

const errors = [];
function fail(object, location, fix) {
  errors.push(`LỆCH: ${object} | vị trí: ${location} | hướng sửa: ${fix}`);
}

function read(rel) {
  const abs = join(ROOT, rel);
  if (!existsSync(abs)) {
    fail(rel, abs, 'file nguồn phải tồn tại');
    return '';
  }
  return readFileSync(abs, 'utf8');
}

/** Khóa khai trong I18N_KEYS (mảng literal trong i18n/index.ts). */
function declaredKeys() {
  const text = read('apps/web/src/i18n/index.ts');
  const m = /export const I18N_KEYS = \[([\s\S]*?)\] as const;/.exec(text);
  if (m === null) {
    fail('I18N_KEYS', 'apps/web/src/i18n/index.ts', 'khai export const I18N_KEYS = [...] as const');
    return [];
  }
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

/** Khóa trong một từ điển vi.ts/en.ts (dòng `'key':`). */
function dictKeys(lang) {
  const text = read(`apps/web/src/i18n/${lang}.ts`);
  return [...text.matchAll(/^\s*'([^']+)':/gm)].map((x) => x[1]);
}

function checkSet(label, expected, actual, location) {
  const expectedSet = new Set(expected);
  const actualSet = new Set(actual);
  for (const key of expected) {
    if (!actualSet.has(key)) {
      fail(`${label} thiếu khóa '${key}'`, location, `thêm '${key}' vào ${location}`);
    }
  }
  for (const key of actual) {
    if (!expectedSet.has(key)) {
      fail(
        `${label} thừa khóa '${key}'`,
        location,
        `xóa '${key}' khỏi ${location} hoặc khai vào I18N_KEYS`,
      );
    }
  }
  const seen = new Map();
  for (const key of actual) seen.set(key, (seen.get(key) ?? 0) + 1);
  for (const [key, count] of seen) {
    if (count > 1) fail(`${label} trùng khóa '${key}' ${count} lần`, location, 'giữ một bản');
  }
}

/** Khóa literal dùng trong code web (t/i18nText/titleKey/labelKey...). */
function usedKeys() {
  const used = new Map();
  const patterns = [
    /\bt\(\s*lang\s*,\s*'([^']+)'/g,
    /\bi18nText\(\s*'([^']+)'/g,
    /\btitleKey:\s*'([^']+)'/g,
    /\blabelKey:\s*'([^']+)'/g,
    /\bdisabledReasonKey:\s*'([^']+)'/g,
    /\bph\(\s*'[^']+'\s*,\s*'([^']+)'\s*,\s*'[^']+'\s*,\s*'([^']+)'/g,
  ];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(abs);
        continue;
      }
      if (!/\.(ts|tsx)$/.test(entry.name) || entry.name.endsWith('.test.ts')) continue;
      if (abs.includes(`${join('src', 'i18n')}`)) continue;
      const text = readFileSync(abs, 'utf8');
      for (const pattern of patterns) {
        for (const m of text.matchAll(pattern)) {
          for (const group of m.slice(1)) {
            if (group !== undefined && !used.has(group)) {
              used.set(group, abs.slice(ROOT.length + 1));
            }
          }
        }
      }
    }
  };
  walk(WEB_SRC);
  return used;
}

/** Giá trị chuỗi từng khóa trong vi.ts/en.ts (dòng `'key': "..."`). */
function dictValues(lang) {
  const text = read(`apps/web/src/i18n/${lang}.ts`);
  const values = new Map();
  const pattern = /^\s*'([^']+)':\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/gm;
  for (const m of text.matchAll(pattern)) values.set(m[1], m[2].slice(1, -1));
  return values;
}

function placeholders(value) {
  return [...value.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1]).sort();
}

const declared = declaredKeys();
checkSet('vi', declared, dictKeys('vi'), 'apps/web/src/i18n/vi.ts');
checkSet('en', declared, dictKeys('en'), 'apps/web/src/i18n/en.ts');

const viValues = dictValues('vi');
const enValues = dictValues('en');
for (const key of declared) {
  const vi = viValues.get(key);
  const en = enValues.get(key);
  if (vi !== undefined && vi.trim() === '') {
    fail(`vi giá trị rỗng '${key}'`, 'apps/web/src/i18n/vi.ts', 'điền chuỗi vi cho khóa');
  }
  if (en !== undefined && en.trim() === '') {
    fail(`en giá trị rỗng '${key}'`, 'apps/web/src/i18n/en.ts', 'điền chuỗi en cho khóa');
  }
  if (vi !== undefined && en !== undefined) {
    const viPh = placeholders(vi);
    const enPh = placeholders(en);
    if (viPh.join(',') !== enPh.join(',')) {
      fail(
        `placeholder lệch vi/en '${key}' (vi {${viPh.join('},{')}} vs en {${enPh.join('},{')}})`,
        'apps/web/src/i18n/vi.ts + en.ts',
        'đồng bộ tên placeholder nội suy hai ngôn ngữ',
      );
    }
  }
}

const declaredSet = new Set(declared);
for (const [key, location] of usedKeys()) {
  if (!declaredSet.has(key)) {
    fail(
      `khóa dùng trong code chưa khai '${key}'`,
      location,
      `thêm '${key}' vào I18N_KEYS + vi.ts + en.ts`,
    );
  }
}

if (errors.length > 0) {
  for (const e of errors) console.error(e);
  console.error(`check-i18n: ${errors.length} lệch — sửa các mục trên rồi chạy lại.`);
  process.exit(1);
}
console.log(
  `check-i18n: KHỚP — ${declared.length} khóa vi/en đầy đủ, placeholder khớp, mọi khóa literal trong code đã khai.`,
);
