// Script đếm ma trận C&E cho G3 (bước 4 của plan, không phải test suite).
// Đếm 3 nguồn độc lập và đối chiếu — cả 3 phải bằng 70 (§12.2: 20 cause ×
// 9 effect, 67 stop/trip + 3 inhibit):
//   (1) tests/ce-matrix.normalized.yaml — số dòng `  - cause:` sau `cells:`;
//   (2) results.json của 1 lần chạy demo — `ce.cells` (+ trạng thái từng cell);
//   (3) report.html của lần chạy đó — số ô `<td><span class="badge …">`
//       trong mục "C&E matrix" (mỗi cell render đúng 1 badge).
// Chạy:
//   node node_modules/tsx/dist/cli.mjs scripts/g3-count-matrix.ts \
//     --yaml examples/crusher-sequence/tests/ce-matrix.normalized.yaml \
//     --results <results.json> --html <report.html> [--out <dir>]
// Exit 1 khi 3 số không bằng nhau (không sửa số, không sửa kỳ vọng).

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

function parseArgs(): { yaml: string; results: string; html: string; out: string | undefined } {
  const args = process.argv.slice(2);
  const get = (flag: string): string | undefined => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const yaml = get('--yaml');
  const results = get('--results');
  const html = get('--html');
  if (yaml === undefined || results === undefined || html === undefined) {
    throw new Error('thiếu tham số — dùng: --yaml <file> --results <results.json> --html <report.html> [--out <dir>]');
  }
  return { yaml, results, html, out: get('--out') };
}

async function main(): Promise<void> {
  const { yaml, results, html, out } = parseArgs();

  // (1) YAML đã chuẩn hóa.
  const yamlText = await readFile(resolve(yaml), 'utf8');
  const lines = yamlText.split('\n');
  const cellsIdx = lines.findIndex((l) => l === 'cells:');
  if (cellsIdx < 0) throw new Error('không thấy mục cells: trong YAML');
  let yamlCells = 0;
  const yamlCauses = new Set<string>();
  for (const line of lines.slice(cellsIdx + 1)) {
    const m = /^ {2}- cause: (\S+)$/.exec(line);
    if (m !== null) {
      yamlCells++;
      yamlCauses.add(m[1] as string);
    }
  }

  // (2) results.json.
  const run = JSON.parse(await readFile(resolve(results), 'utf8')) as {
    ce?: { cells: { cause: string; effect: string; status: string; action: string }[] };
  };
  if (run.ce === undefined) throw new Error('results.json không có run.ce');
  const jsonCells = run.ce.cells.length;
  const jsonCauses = new Set(run.ce.cells.map((c) => c.cause));
  const jsonEffects = new Set(run.ce.cells.map((c) => c.effect));
  const byStatus: Record<string, number> = {};
  const byAction: Record<string, number> = {};
  for (const c of run.ce.cells) {
    byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
    byAction[c.action] = (byAction[c.action] ?? 0) + 1;
  }

  // (3) report.html — mục C&E matrix.
  const htmlText = await readFile(resolve(html), 'utf8');
  const matrixStart = htmlText.indexOf('<h2>C&amp;E matrix</h2>');
  if (matrixStart < 0) throw new Error('không thấy mục C&E matrix trong report.html');
  const sectionEnd = htmlText.indexOf('</section>', matrixStart);
  const matrixSection = htmlText.slice(matrixStart, sectionEnd < 0 ? undefined : sectionEnd);
  const htmlCells = (matrixSection.match(/<td><span class="badge/g) ?? []).length;

  const result = {
    yamlCells,
    yamlCauses: yamlCauses.size,
    jsonCells,
    jsonCauses: jsonCauses.size,
    jsonEffects: jsonEffects.size,
    jsonByStatus: byStatus,
    jsonByAction: byAction,
    htmlCells,
    match: yamlCells === jsonCells && jsonCells === htmlCells,
  };
  console.log(
    `ma trận C&E: YAML ${String(yamlCells)} cell (${String(yamlCauses.size)} cause) | results.json ${String(jsonCells)} cell (${String(jsonCauses.size)} cause × ${String(jsonEffects.size)} effect, trạng thái ${JSON.stringify(byStatus)}, hành động ${JSON.stringify(byAction)}) | report.html ${String(htmlCells)} ô`,
  );
  console.log(result.match ? 'KHỚP: cả 3 nguồn đều bằng nhau' : 'LỆCH: 3 nguồn không bằng nhau — DỪNG, không sửa số');
  if (out !== undefined) {
    await mkdir(resolve(out), { recursive: true });
    await writeFile(resolve(out, 'g3-matrix-count.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
  }
  if (!result.match) process.exit(1);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
