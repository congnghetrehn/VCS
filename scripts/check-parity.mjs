#!/usr/bin/env node
// check-parity — đối chiếu docs/parity-matrix.md với code thật (P6.0.1,
// docs/specs/M6-webapp-spec.md/§15.1 + §19 mục 2).
//
// Kiểm chứng chéo (không hard-code kết quả):
//   - Lệnh CLI lá: quét apps/cli/src/commands/index.ts (cây .command()).
//   - Route API: quét fastify.<method>('<path>') đệ quy trong
//     apps/server/src/**/*.ts (trừ *.test.ts; gồm routes/v1/ P6.0.2).
//   - Loại thông điệp WS: quét type: z.literal('...') trong
//     packages/schemas/src/protocol.ts (payload topic) + protocol-v2.ts.
//   - P6.1.1: quét cấm REST cũ (/api/ không phải /api/v1/) + WS v1
//     (protocolVersion, clientMessageSchema/serverMessageSchema) trong
//     code sản phẩm (apps/*/src, packages/*/src, trừ *.test.*) — còn
//     tham chiếu là đỏ, kể cả client ẩn CLI/test/e2e phải chuyển v1/v2.
//   - View UI: union LegacyView trong apps/web/src/LegacyApp.tsx (P6.0.4:
//     view cũ mount ở /legacy/*, khung M6 route ở modules/index.ts).
// Ma trận phải khai đủ mọi token trên đúng một lần, không khai token
// không có trong code, trạng thái thuộc tập cho phép, hàng "có UI"/
// "một phần" phải trỏ view/file UI thật, hàng "chưa có UI"/"ngoại lệ"
// phải ghi việc M6 (ngoại lệ phải ghi lý do).
//
// Chạy: node scripts/check-parity.mjs [--root <dir>] [--matrix <file>]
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
const MATRIX = resolve(argValue('--matrix') ?? join(ROOT, 'docs/parity-matrix.md'));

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

/** Lệnh CLI lá từ cây .command() trong apps/cli/src/commands/index.ts. */
function discoverCli() {
  const text = read('apps/cli/src/commands/index.ts');
  const vars = new Map([['program', '']]);
  const nodes = [];
  const re = /(?:const\s+(\w+)\s*=\s*)?(\w+)\s*\.command\('([^']+)'\)/g;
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
    // Node vừa là lệnh chạy được vừa có lệnh con (vd `test` + `test gen`):
    // đoạn khai báo của nó (tới lần dùng biến làm receiver kế tiếp) có .action(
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

/** Route REST/WS từ fastify.<method>('<path>') đệ quy trong apps/server/src. */
function discoverApi() {
  const dir = join(ROOT, 'apps/server/src');
  const routes = [];
  if (!existsSync(dir)) {
    fail('apps/server/src', dir, 'thư mục server phải tồn tại');
    return routes;
  }
  const walk = (absDir) => {
    for (const entry of readdirSync(absDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const abs = join(absDir, entry.name);
      if (entry.isDirectory()) {
        walk(abs);
        continue;
      }
      if (!entry.name.endsWith('.ts') || entry.name.endsWith('.test.ts')) continue;
      const text = readFileSync(abs, 'utf8');
      const re = /fastify\.(get|post|put|delete|patch)\('([^']+)'/g;
      let m;
      while ((m = re.exec(text)) !== null) {
        routes.push(`${m[1].toUpperCase()} ${m[2]}`);
      }
    }
  };
  walk(dir);
  return routes;
}

/** Loại thông điệp WS từ protocol.ts + protocol-v2.ts (khử trùng). */
function discoverWs() {
  const types = new Set();
  for (const rel of [
    'packages/schemas/src/protocol.ts',
    'packages/schemas/src/protocol-v2.ts',
  ]) {
    const text = read(rel);
    const re = /type:\s*z\.literal\('([^']+)'\)/g;
    let m;
    while ((m = re.exec(text)) !== null) types.add(`WS ${m[1]}`);
  }
  return [...types];
}

/** View UI từ union useState<...> trong App.tsx. */
function discoverViews() {
  const text = read('apps/web/src/LegacyApp.tsx');
  const m = /export type LegacyView =\s*((?:'[^']+'\s*\|\s*)+'[^']+');/.exec(text);
  if (m === null) {
    fail('view union', 'apps/web/src/LegacyApp.tsx', "khai view bằng export type LegacyView = 'tags' | ...");
    return [];
  }
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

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

function codeTokens(cell) {
  return [...cell.matchAll(/`([^`]+)`/g)].map((x) => x[1].trim());
}

const STATUSES = new Set(['có UI', 'một phần', 'chưa có UI', 'ngoại lệ']);

function parseMatrix() {
  if (!existsSync(MATRIX)) {
    fail('docs/parity-matrix.md', MATRIX, 'tạo ma trận parity (P6.0.1)');
    return [];
  }
  const lines = readFileSync(MATRIX, 'utf8').split('\n');
  const rows = [];
  let inTable = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('| Năng lực |')) {
      inTable = true;
      continue;
    }
    if (!inTable) continue;
    if (!line.startsWith('|')) {
      if (rows.length > 0) break;
      continue;
    }
    if (/^\|[\s:|-]+\|$/.test(line)) continue;
    const cells = splitRow(line);
    if (cells.length !== 7) {
      fail(`hàng ma trận ${i + 1}`, `${MATRIX}:${i + 1}`, `hàng phải có đúng 7 cột, đang có ${cells.length}`);
      continue;
    }
    rows.push({
      line: i + 1,
      capability: cells[0],
      cli: codeTokens(cells[1]).filter((t) => t.startsWith('vcs ')),
      api: codeTokens(cells[2]).filter((t) => /^(GET|POST|PUT|DELETE|PATCH|WS) /.test(t)),
      ui: cells[3],
      status: cells[4],
      evidence: cells[5],
      work: cells[6],
    });
  }
  if (rows.length === 0) {
    fail('bảng parity', MATRIX, 'thêm bảng bắt đầu bằng "| Năng lực | CLI | API | UI | Trạng thái | Bằng chứng | Việc M6 |"');
  }
  return rows;
}

function checkCoverage(label, discovered, declared, fixHint) {
  const declaredSet = new Set(declared);
  const discoveredSet = new Set(discovered);
  for (const token of discovered) {
    if (!declaredSet.has(token)) {
      fail(`${label} chưa khai trong ma trận: \`${token}\``, MATRIX, fixHint);
    }
  }
  for (const token of declared) {
    if (!discoveredSet.has(token)) {
      fail(`${label} khai trong ma trận nhưng không có trong code: \`${token}\``, MATRIX, 'xóa/sửa token cho khớp code thật, hoặc bổ sung code tương ứng');
    }
  }
  const seen = new Map();
  for (const token of declared) seen.set(token, (seen.get(token) ?? 0) + 1);
  for (const [token, count] of seen) {
    if (count > 1) {
      fail(`${label} khai trùng ${count} lần: \`${token}\``, MATRIX, 'mỗi token chỉ khai ở đúng một hàng năng lực');
    }
  }
}

/** P6.1.1: cấm tham chiếu REST cũ/WS v1 trong code sản phẩm. */
function checkNoLegacyProtocol() {
  const patterns = [
    { re: /(?:['"`]\/api\/|\}api\/)(?!v1(?:\/|['"`])|['"`])/, label: 'REST cũ (chỉ còn /api/v1/*)' },
    { re: /protocolVersion/, label: 'WS v1 protocolVersion (chỉ còn protocol: 2)' },
    {
      re: /\b(clientMessageSchema|serverMessageSchema|PROTOCOL_VERSION)\b/,
      label: 'schema WS v1 (chỉ còn protocol-v2 + topicPayloadSchema)',
    },
  ];
  for (const base of ['apps', 'packages']) {
    const baseDir = join(ROOT, base);
    if (!existsSync(baseDir)) continue;
    const walk = (absDir) => {
      for (const entry of readdirSync(absDir, { withFileTypes: true })) {
        const abs = join(absDir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== 'node_modules' && entry.name !== 'dist') walk(abs);
          continue;
        }
        if (!/\.(ts|tsx)$/.test(entry.name) || /\.test\.(ts|tsx)$/.test(entry.name)) continue;
        if (entry.name === 'ws-test-client.ts') continue; // helper test dịch v2
        if (!abs.includes('/src/')) continue;
        const text = readFileSync(abs, 'utf8');
        for (const { re, label } of patterns) {
          const m = re.exec(text);
          if (m !== null) {
            const line = text.slice(0, m.index).split('\n').length;
            fail(
              `tham chiếu giao thức cũ: ${label}`,
              `${abs.slice(ROOT.length + 1)}:${line}`,
              'chuyển client/route sang REST /api/v1/* + WS v2 rồi xóa tham chiếu cũ (P6.1.1)',
            );
          }
        }
      }
    };
    walk(baseDir);
  }
}

const cli = discoverCli();
const api = discoverApi();
const ws = discoverWs();
const views = discoverViews();
const rows = parseMatrix();

checkNoLegacyProtocol();
checkCoverage('lệnh CLI', cli, rows.flatMap((r) => r.cli), 'thêm hàng/cột CLI cho lệnh này kèm trạng thái parity');
checkCoverage(
  'route API',
  api,
  rows.flatMap((r) => r.api.filter((t) => !t.startsWith('WS '))),
  'thêm hàng/cột API cho route này kèm trạng thái parity',
);
checkCoverage(
  'thông điệp WS',
  ws,
  rows.flatMap((r) => r.api.filter((t) => t.startsWith('WS '))),
  'thêm hàng/cột API cho loại thông điệp WS này kèm trạng thái parity',
);

const declaredViews = new Set();
for (const row of rows) {
  const at = `${MATRIX}:${row.line} (${row.capability})`;
  if (!STATUSES.has(row.status)) {
    fail(`trạng thái không hợp lệ "${row.status}"`, at, `dùng một trong: ${[...STATUSES].join(' / ')}`);
  }
  const viewTokens = [...row.ui.matchAll(/view:([\w-]+)/g)].map((x) => x[1]);
  for (const v of viewTokens) {
    declaredViews.add(v);
    if (!views.includes(v)) {
      fail(`view không tồn tại trong LegacyApp.tsx: view:${v}`, at, 'sửa tên view cho khớp LegacyView trong apps/web/src/LegacyApp.tsx');
    }
  }
  const uiFiles = codeTokens(row.ui).filter((t) => t.startsWith('apps/web/'));
  for (const f of uiFiles) {
    if (!existsSync(join(ROOT, f))) {
      fail(`file UI không tồn tại: ${f}`, at, 'sửa đường dẫn file UI cho khớp code thật');
    }
  }
  if ((row.status === 'có UI' || row.status === 'một phần') && viewTokens.length === 0 && uiFiles.length === 0) {
    fail(`hàng "${row.status}" không trỏ view/file UI nào`, at, 'ghi view:<id> và/hoặc `apps/web/src/...` làm bằng chứng UI');
  }
  if ((row.status === 'chưa có UI' || row.status === 'ngoại lệ') && (row.work === '' || row.work === '—')) {
    fail(`hàng "${row.status}" thiếu việc M6/lý do`, at, 'ghi prompt M6 sẽ làm, hoặc lý do ngoại lệ');
  }
  if (row.status === 'ngoại lệ' && !`${row.work} ${row.evidence}`.includes('ngoại lệ:')) {
    fail('hàng "ngoại lệ" thiếu lý do', at, 'ghi "ngoại lệ: <lý do>" ở cột Việc M6 hoặc Bằng chứng');
  }
  if (row.evidence === '' || row.evidence === '—') {
    fail('hàng thiếu bằng chứng', at, 'ghi file/route/command cụ thể làm bằng chứng');
  }
}
for (const v of views) {
  if (!declaredViews.has(v)) {
    fail(`view UI chưa khai trong ma trận: view:${v}`, 'apps/web/src/App.tsx', 'thêm hàng năng lực trỏ tới view này');
  }
}

const byStatus = {};
for (const row of rows) byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
console.log(
  `check-parity: ${rows.length} hàng năng lực (${Object.entries(byStatus)
    .map(([k, v]) => `${k}: ${v}`)
    .join(', ')}); code thật: ${cli.length} lệnh CLI, ${api.length} route API, ${ws.length} loại WS, ${views.length} view UI.`,
);
if (errors.length > 0) {
  for (const e of errors) console.error(e);
  console.error(`check-parity: ${errors.length} lệch — ma trận KHÔNG khớp code.`);
  process.exit(1);
}
console.log('check-parity: KHỚP — ma trận phủ đủ CLI/API/WS/view trong code, không token thừa/trùng.');
