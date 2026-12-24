#!/usr/bin/env node
// check-contrast — tương phản WCAG 2.1 AA cho token ngữ nghĩa
// (P6.7.0 Q1 + P6.7.1 Q2 màu nhóm/accent-2/danger-outline, docs/specs/M6-webapp-spec.md/§5.3). Đọc token thật từ
// apps/web/src/index.css (3 theme light/dark/HMI-calm), tính tỷ lệ
// cho mọi cặp chữ/nền + icon/viền/focus/biểu đồ khai báo dưới đây:
// chữ thường ≥ 4.5:1, chữ lớn/icon/viền/focus/series ≥ 3:1. Thiếu
// token hoặc dưới ngưỡng → exit 1 nêu cặp + tỷ lệ + hướng sửa.
// Đồng thời đối chiếu apps/web/src/ui/tokens.ts (chart/marker/edge
// JS/canvas) khớp CSS var từng theme, lệch là đỏ.
// Chạy: node scripts/check-contrast.mjs [--css <file>] [--tokens <file>]

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
function argValue(name) {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : undefined;
}
const CSS = resolve(argValue('--css') ?? join(scriptDir, '..', 'apps', 'web', 'src', 'index.css'));
const TOKENS = resolve(
  argValue('--tokens') ?? join(scriptDir, '..', 'apps', 'web', 'src', 'ui', 'tokens.ts'),
);

const errors = [];
function fail(object, detail, fix) {
  errors.push(`LỆCH: ${object} | ${detail} | hướng sửa: ${fix}`);
}

function read(path, label) {
  if (!existsSync(path)) {
    fail(label, `thiếu file ${path}`, 'khôi phục file token hoặc sửa đường dẫn --css/--tokens');
    return '';
  }
  return readFileSync(path, 'utf8');
}

/** Token --vcs-* trong khối theme theo selector. */
function themeVars(css, selectorPattern, theme) {
  const m = new RegExp(`${selectorPattern}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(css);
  if (m === null) {
    fail(`theme ${theme}`, 'không tìm thấy khối token trong index.css', 'khai khối [data-theme] đủ token');
    return new Map();
  }
  const vars = new Map();
  for (const hit of m[1].matchAll(/(--vcs-[a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    vars.set(hit[1], hit[2].toLowerCase());
  }
  return vars;
}

function luminance(hex) {
  const parts = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = parts.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function contrastRatio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const TEXT = 4.5;
const LARGE = 3;

/** Cặp [fg, bg, ngưỡng, nhãn] theo tên token không tiền tố --vcs-. */
function pairs() {
  const out = [];
  const surfaces = [
    'surface',
    'surface-2',
    'surface-3',
    'app-bg',
    'panel',
    'panel-raised',
    'table-bg',
    'row-hover',
    'row-selected',
    'readonly-bg',
    'danger-zone-bg',
  ];
  for (const bg of surfaces) {
    out.push(['text', bg, TEXT, `chữ chính trên ${bg}`]);
  }
  for (const bg of surfaces) {
    out.push(['muted', bg, TEXT, `chữ phụ trên ${bg}`]);
    out.push(['accent', bg, TEXT, `chữ/liên kết accent trên ${bg}`]);
  }
  out.push(['accent-text', 'accent', TEXT, 'chữ accent']);
  for (const name of ['ok', 'warn', 'err', 'info']) {
    out.push([name, `${name}-bg`, TEXT, `badge ${name}`]);
  }
  for (const name of ['primary', 'secondary', 'danger', 'success', 'ghost']) {
    for (const state of ['bg', 'hover', 'active']) {
      out.push([
        `action-${name}-text`,
        `action-${name}-${state}`,
        TEXT,
        `nút ${name} ${state}`,
      ]);
    }
  }
  // Disabled được WCAG miễn trừ tương phản; vẫn giữ ≥3 để đọc được.
  out.push(['action-disabled-text', 'action-disabled-bg', LARGE, 'nút disabled (miễn trừ WCAG, giữ ≥3)']);
  for (const name of ['info', 'success', 'warning', 'error', 'neutral']) {
    out.push([`notice-${name}-fg`, `notice-${name}-bg`, TEXT, `thông báo ${name}`]);
    out.push([`notice-${name}-icon`, `notice-${name}-bg`, LARGE, `icon thông báo ${name}`]);
    out.push([`notice-${name}-border`, 'surface', LARGE, `viền thông báo ${name}`]);
  }
  for (const name of [
    'running',
    'paused',
    'passed',
    'failed',
    'blocked',
    'dirty',
    'locked',
    'draft',
    'waived',
    'unbound',
    'stale',
    'idle',
    'info',
    'warning',
  ]) {
    out.push([`status-${name}-fg`, `status-${name}-bg`, TEXT, `badge trạng thái ${name}`]);
    out.push([`status-${name}-border`, 'surface', LARGE, `viền badge ${name}`]);
  }
  // P6.7.1 Q2=A: accent-2 (eyebrow/link phụ) chỉ dùng làm chữ trên
  // surface/app-bg/panel — sáng #0e7490 trên surface-3/row-selected
  // chỉ 4.25/4.39 nên không đăng ký/không dùng ở nền chọn.
  for (const bg of ['surface', 'app-bg', 'panel', 'panel-raised', 'table-bg']) {
    out.push(['accent-2', bg, TEXT, `chữ accent-2 trên ${bg}`]);
  }
  // 6 nhóm workflow × 3 theme: icon trên tile + eyebrow nhóm trên
  // surface (chữ, AA 4.5), nhãn mục active (text trên tile), vòng
  // focus trên tile (UI component, ≥3).
  for (const g of ['overview', 'design', 'control', 'verify', 'training', 'system']) {
    out.push([`group-${g}`, `group-${g}-tile`, TEXT, `icon nhóm ${g} trên tile`]);
    out.push([`group-${g}`, 'surface', TEXT, `eyebrow nhóm ${g} trên surface`]);
    out.push(['text', `group-${g}-tile`, TEXT, `nhãn active trên tile nhóm ${g}`]);
    out.push(['focus', `group-${g}-tile`, LARGE, `vòng focus trên tile nhóm ${g}`]);
  }
  // Danger-outline (nút mở vùng nguy hiểm): chữ err trên nền vùng
  // nguy hiểm khi hover + trên surface thường.
  out.push(['err', 'danger-zone-bg', TEXT, 'chữ danger-outline trên danger-zone']);
  out.push(['err', 'surface', TEXT, 'chữ danger-outline trên surface']);
  out.push(['focus', 'surface', LARGE, 'vòng focus trên surface']);
  out.push(['focus', 'app-bg', LARGE, 'vòng focus trên nền app']);
  out.push(['paper-ink', 'paper', TEXT, 'chữ trên giấy báo cáo']);
  for (let i = 1; i <= 16; i += 1) {
    out.push([`chart-${i}`, 'surface', LARGE, `series biểu đồ ${i}`]);
  }
  for (const name of ['chart-trigger', 'chart-cursor-a', 'chart-cursor-b', 'chart-band']) {
    out.push([name, 'surface', LARGE, `dấu biểu đồ ${name}`]);
  }
  for (const name of ['edge-material', 'edge-signal', 'edge-interlock']) {
    out.push([name, 'surface', LARGE, `cạnh topology ${name}`]);
  }
  return out;
}

const css = read(CSS, 'index.css');
const themes = [
  ['light', ":root,\\s*\\[data-theme='light'\\]"],
  ['dark', "\\[data-theme='dark'\\],\\s*\\.dark"],
  ['hmi-calm', "\\[data-theme='hmi-calm'\\]"],
];

let checked = 0;
let worst = { ratio: Infinity, label: '' };
const varsByTheme = new Map();
for (const [theme, selector] of themes) {
  const vars = themeVars(css, selector, theme);
  varsByTheme.set(theme, vars);
  for (const [fgName, bgName, threshold, label] of pairs()) {
    const fg = vars.get(`--vcs-${fgName}`);
    const bg = vars.get(`--vcs-${bgName}`);
    if (fg === undefined || bg === undefined) {
      fail(
        `${theme} ${label}`,
        `thiếu token ${fg === undefined ? `--vcs-${fgName}` : `--vcs-${bgName}`}`,
        'khai đủ token ngữ nghĩa cho cả 3 theme trong index.css',
      );
      continue;
    }
    const ratio = contrastRatio(fg, bg);
    checked += 1;
    if (ratio / threshold < worst.ratio) {
      worst = { ratio: ratio / threshold, label: `${theme} ${label} ${ratio.toFixed(2)}:1/${threshold}:1` };
    }
    if (ratio < threshold) {
      fail(
        `${theme} ${label}`,
        `${fg} trên ${bg} = ${ratio.toFixed(2)}:1 < ${threshold}:1 (WCAG 2.1 AA)`,
        'đổi token fg/bg trong index.css cho đạt ngưỡng, không hạ ngưỡng',
      );
    }
  }
}

// tokens.ts khớp CSS var (chart/marker/edge từng theme).
const tokensText = read(TOKENS, 'ui/tokens.ts');
if (tokensText !== '') {
  const hexes = [...tokensText.matchAll(/#[0-9a-fA-F]{6}/g)].map((m) => m[0].toLowerCase());
  // Thứ tự hex trong tokens.ts: CHART_COLORS (3 theme), CHART_MARKERS
  // (3 theme), EDGE_COLORS (3 theme), rồi EVIDENCE_CANVAS.
  const expected = [];
  for (const [theme] of themes) {
    const vars = varsByTheme.get(theme);
    for (let i = 1; i <= 16; i += 1) expected.push(vars.get(`--vcs-chart-${i}`));
  }
  for (const [theme] of themes) {
    const vars = varsByTheme.get(theme);
    for (const name of ['chart-trigger', 'chart-cursor-a', 'chart-cursor-b', 'chart-band']) {
      expected.push(vars.get(`--vcs-${name}`));
    }
  }
  for (const [theme] of themes) {
    const vars = varsByTheme.get(theme);
    for (const name of ['edge-material', 'edge-signal', 'edge-interlock']) {
      expected.push(vars.get(`--vcs-${name}`));
    }
  }
  // EVIDENCE_CANVAS bg/fg là hằng giấy cố định, không theo theme.
  const actual = hexes.slice(0, expected.length);
  if (actual.length < expected.length || actual.some((v, i) => v !== expected[i])) {
    fail(
      'ui/tokens.ts',
      'giá trị chart/marker/edge không khớp CSS var --vcs-chart-*/--vcs-edge-* theo thứ tự light/dark/hmi-calm',
      'sửa tokens.ts hoặc index.css cho khớp từng theme',
    );
  }
}

if (errors.length > 0) {
  for (const e of errors) console.error(e);
  console.error(`check-contrast: ĐỎ ${errors.length} lệch (${checked} cặp đã kiểm)`);
  process.exit(1);
}
console.log(
  `check-contrast: ĐẠT ${checked} cặp 3 theme WCAG 2.1 AA; sát ngưỡng nhất: ${worst.label}`,
);
