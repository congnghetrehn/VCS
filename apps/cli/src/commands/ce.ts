// Lệnh `vcs ce import` + `vcs ce status` — @vcs/cli (M3 §7, P3.5).
// Import C&E matrix CSV/XLSX theo ce-profile.yaml → validate → diff với
// file normalized cũ → commit (ghi tests/ce-matrix.normalized.yaml) +
// báo cáo JSON/HTML. `status` chỉ in tóm tắt ma trận (B17).
// Exit (mirror import-io): 0 ok, 1 commit bị từ chối (baseline hỏng /
// safety net), 2 lỗi đọc/profile/parse/validate hoặc --commit/--report
// không có project, 3 sai tham số. Mọi diagnostic lỗi → exit 2 ở mọi
// chế độ (A5); không ghi report/commit khi import lỗi.

import { createHash } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { defaultRegistry } from '@vcs/plant';
import { loadProject, nodeFS } from '@vcs/project';
import { formatDiagnostic, hasErrors, sortDiagnostics, type Bindings, type CeProfile, type Diagnostic } from '@vcs/schemas';
import {
  ImportReadError,
  readCsvFile,
  readXlsxFile,
  type RawGrid,
} from '@vcs/importers';
import {
  ACCEPT_CONFIDENCE,
  applyCeCommit,
  applyAcceptedSuggestions,
  buildCeReport,
  buildCeResultMatrix,
  ceMatrixSchema,
  ceReportToHtml,
  ceReportToJson,
  compareBindingsToExpected,
  diffCeMatrices,
  emptyBindings,
  generateCeTests,
  isAcceptedSuggestion,
  loadBindings,
  loadCeProfile,
  parseCeMatrix,
  safetyNetCheck,
  serializeBindings,
  serializeCeMatrix,
  serializeSuggestions,
  suggestBindings,
  SUGGEST_MATCH_THRESHOLD,
  validateCeMatrix,
  type CeDiffResult,
  type CeMatrix,
  type GeneratedUnbound,
  type ResolverContext,
  type TestResult,
} from '@vcs/testing';

export interface CeImportOptions {
  sheet?: string;
  profile?: string;
  json?: boolean;
  /** Ghi tests/ce-matrix.normalized.yaml + report (cần project). */
  commit?: boolean;
  /** Chỉ validate + diff + report, không ghi normalized. */
  report?: boolean;
  /** Ghi đè record provenance manual (chỉ có nghĩa với --commit/--report). */
  overwriteManual?: boolean;
}

/** Đi lên từ thư mục chứa file import để tìm `vcs.project.yaml`. */
async function findProjectRoot(startDir: string): Promise<string | null> {
  let dir = resolve(startDir);
  for (;;) {
    try {
      await access(join(dir, 'vcs.project.yaml'));
      return dir;
    } catch {
      // Không có ở đây — đi lên thư mục cha.
    }
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** Timestamp local `YYYYMMDD-HHmmss` cho tên file report (wall time, cho phép ở apps/*). */
function formatTimestamp(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Đọc profile: --profile > <projectRoot>/io/ce-profile.yaml > lỗi. */
async function resolveProfile(
  file: string,
  profileOpt: string | undefined,
): Promise<{ profile: CeProfile; projectRoot: string | null } | { error: string }> {
  if (profileOpt !== undefined) {
    try {
      const text = await readFile(profileOpt, 'utf-8');
      return { profile: loadCeProfile(text), projectRoot: await findProjectRoot(dirname(resolve(file))) };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return { error: `không đọc được profile ${profileOpt}: ${detail}` };
    }
  }
  const projectRoot = await findProjectRoot(dirname(resolve(file)));
  if (projectRoot === null) {
    return { error: 'không tìm thấy ce-profile.yaml — truyền --profile hoặc chạy trong project có io/ce-profile.yaml' };
  }
  const defaultPath = join(projectRoot, 'io', 'ce-profile.yaml');
  try {
    const text = await readFile(defaultPath, 'utf-8');
    return { profile: loadCeProfile(text), projectRoot };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return { error: `không đọc được profile ${defaultPath}: ${detail}` };
  }
}

function printDiagnostics(diagnostics: Diagnostic[]): void {
  for (const d of diagnostics) console.log(`  ${formatDiagnostic(d)}`);
}

export async function ceImportCommand(file: string | undefined, opts?: CeImportOptions): Promise<number> {
  const o: CeImportOptions = opts ?? {};
  if (file === undefined || file === '') {
    console.error('vcs ce import: thiếu <file> — dùng: vcs ce import <file> [--profile <yaml>] [--json]');
    return 3;
  }
  const lower = file.toLowerCase();
  const isCsv = lower.endsWith('.csv');
  const isXlsx = lower.endsWith('.xlsx');
  if (!isCsv && !isXlsx) {
    if (lower.endsWith('.xls')) {
      console.error('vcs ce import: chỉ hỗ trợ .xlsx (không đọc được .xls cũ) và .csv');
    } else {
      console.error('vcs ce import: chỉ hỗ trợ file .csv/.xlsx');
    }
    return 3;
  }
  if (isCsv && o.sheet !== undefined) {
    console.error('vcs ce import: cảnh báo: --sheet chỉ dùng cho XLSX, bỏ qua với CSV');
  }

  const resolved = await resolveProfile(file, o.profile);
  if ('error' in resolved) {
    console.error(`vcs ce import: ${resolved.error}`);
    return 2;
  }
  const { profile, projectRoot } = resolved;

  let grid: RawGrid;
  try {
    grid = isCsv ? await readCsvFile(file) : await readXlsxFile(file, o.sheet !== undefined ? { sheet: o.sheet } : {});
  } catch (err) {
    if (err instanceof ImportReadError) {
      console.error(`vcs ce import: ${err.message}`);
      return 2;
    }
    throw err;
  }

  // Bối cảnh tra cứu tag/equipment (cần project; không có → rỗng + cảnh báo).
  let tags: Awaited<ReturnType<typeof loadProject>>['tags'] = [];
  let equipment: Awaited<ReturnType<typeof loadProject>>['plant'] = [];
  let projectValid = true;
  if (projectRoot !== null) {
    const model = await loadProject(nodeFS(projectRoot));
    if (!model.valid) {
      console.error('vcs ce import: dự án baseline không hợp lệ:');
      for (const d of model.diagnostics) console.error(`  ${formatDiagnostic(d)}`);
      return 1;
    }
    tags = model.tags;
    equipment = model.plant;
  } else {
    console.error('vcs ce import: cảnh báo: không có vcs.project.yaml — tag/equipment chưa biết, confidence thấp');
    projectValid = false;
  }

  const parsed = parseCeMatrix(grid, profile, { tags, equipment: equipment ?? [] });
  const diagnostics =
    parsed.matrix === null
      ? sortDiagnostics(parsed.diagnostics)
      : sortDiagnostics([...parsed.diagnostics, ...validateCeMatrix(parsed.matrix).diagnostics]);
  if (parsed.matrix === null || hasErrors(diagnostics)) {
    if (o.json === true) {
      console.log(JSON.stringify({ file, sheet: grid.origin.sheet ?? null, format: isCsv ? 'csv' : 'xlsx', diagnostics }, null, 2));
    } else {
      console.log(`Ma trận C&E: import lỗi (${String(diagnostics.filter((d) => d.severity === 'error').length)} lỗi)`);
      printDiagnostics(diagnostics);
    }
    return 2;
  }
  const matrix = parsed.matrix;

  // --commit/--report: diff với normalized cũ + safety net + ghi file.
  if (o.commit === true || o.report === true) {
    return runCeCommitOrReport({ file, isCsv, grid, profile, projectRoot, projectValid, matrix, diagnostics, opts: o });
  }

  if (o.json === true) {
    console.log(
      JSON.stringify(
        {
          file,
          sheet: grid.origin.sheet ?? null,
          format: isCsv ? 'csv' : 'xlsx',
          profile: profile.name,
          causes: matrix.causes.length,
          effects: matrix.effects.length,
          cells: matrix.cells.length,
          diagnostics,
        },
        null,
        2,
      ),
    );
    return 0;
  }
  console.log(
    `Ma trận C&E: ${String(matrix.causes.length)} cause · ${String(matrix.effects.length)} effect · ${String(matrix.cells.length)} cell · ${String(diagnostics.filter((d) => d.severity === 'error').length)} lỗi · ${String(diagnostics.filter((d) => d.severity === 'warning').length)} cảnh báo · ${String(diagnostics.filter((d) => d.severity === 'info').length)} info`,
  );
  printDiagnostics(diagnostics);
  return 0;
}

interface CeCommitFlowInput {
  file: string;
  isCsv: boolean;
  grid: RawGrid;
  profile: CeProfile;
  projectRoot: string | null;
  projectValid: boolean;
  matrix: CeMatrix;
  diagnostics: Diagnostic[];
  opts: CeImportOptions;
}

async function runCeCommitOrReport(input: CeCommitFlowInput): Promise<number> {
  const { file, grid, profile, projectRoot, matrix, diagnostics, opts } = input;
  const doCommit = opts.commit === true;

  if (projectRoot === null || !input.projectValid) {
    console.error('vcs ce import: --commit/--report cần vcs.project.yaml hợp lệ');
    return 2;
  }

  // 1. Baseline: file normalized cũ (nếu có).
  const normalizedRel = 'tests/ce-matrix.normalized.yaml';
  const normalizedAbs = join(projectRoot, normalizedRel);
  let oldMatrix: CeMatrix | null = null;
  try {
    const text = await readFile(normalizedAbs, 'utf-8');
    let data: unknown;
    try {
      data = parseYaml(text);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      console.error(`vcs ce import: file normalized cũ không parse được (${normalizedRel}): ${detail}`);
      return 1;
    }
    const parsedOld = ceMatrixSchema.safeParse(data);
    if (!parsedOld.success) {
      console.error(`vcs ce import: file normalized cũ không hợp lệ (${normalizedRel}) — sửa file rồi chạy lại`);
      return 1;
    }
    oldMatrix = parsedOld.data as CeMatrix;
  } catch {
    // Chưa có file normalized — baseline rỗng (import đầu tiên).
  }

  // 2. Diff + safety net.
  const diffArgs: Parameters<typeof diffCeMatrices>[2] = {};
  if (opts.overwriteManual !== undefined) diffArgs.overwriteManual = opts.overwriteManual;
  const diff: CeDiffResult = diffCeMatrices(oldMatrix, matrix, diffArgs);
  let newMatrix: CeMatrix | null = null;
  let netDiags: Diagnostic[] = [];
  let refusedReason: string | null = null;
  if (doCommit) {
    newMatrix = applyCeCommit(oldMatrix, diff, matrix);
    netDiags = safetyNetCheck(newMatrix, normalizedRel);
    if (hasErrors(netDiags)) {
      refusedReason = 'safety net từ chối ma trận mới (xem diagnostics trong report)';
    }
  }
  const allDiagnostics = sortDiagnostics([...diagnostics, ...netDiags]);

  // 3. Chuẩn bị file ghi.
  const timestamp = formatTimestamp(new Date());
  const reportJsonRel = `reports/ce-import-${timestamp}.json`;
  const reportHtmlRel = `reports/ce-import-${timestamp}.html`;
  const toWrite: { rel: string; content: string }[] = [];
  if (doCommit && refusedReason === null && newMatrix !== null) {
    toWrite.push({ rel: normalizedRel, content: serializeCeMatrix(newMatrix) });
  }
  const filesWritten = [...toWrite.map((w) => w.rel), reportJsonRel, reportHtmlRel];
  const reportArgs: Parameters<typeof buildCeReport>[0] = {
    generatedAt: new Date().toISOString(),
    file,
    matrix,
    diagnostics: allDiagnostics,
    diff,
    filesWritten,
  };
  if (grid.origin.sheet !== undefined) reportArgs.sheet = grid.origin.sheet;
  reportArgs.profile = profile.name;
  const report = buildCeReport(reportArgs);

  // 4. Ghi file.
  for (const w of toWrite) {
    const abs = join(projectRoot, w.rel);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, w.content, 'utf8');
  }
  await mkdir(join(projectRoot, 'reports'), { recursive: true });
  await writeFile(join(projectRoot, reportJsonRel), ceReportToJson(report), 'utf8');
  await writeFile(join(projectRoot, reportHtmlRel), ceReportToHtml(report), 'utf8');

  // 5. In kết quả + exit code.
  if (opts.json === true) {
    console.log(
      JSON.stringify(
        {
          file,
          sheet: grid.origin.sheet ?? null,
          format: input.isCsv ? 'csv' : 'xlsx',
          profile: profile.name,
          causes: matrix.causes.length,
          effects: matrix.effects.length,
          cells: matrix.cells.length,
          diagnostics: allDiagnostics,
          diff: {
            addedCauses: diff.addedCauses,
            removedCauses: diff.removedCauses,
            addedEffects: diff.addedEffects,
            removedEffects: diff.removedEffects,
            addedCells: diff.addedCells,
            removedCells: diff.removedCells,
            changed: diff.changed,
            unchangedCauses: diff.unchangedCauses,
            unchangedEffects: diff.unchangedEffects,
            unchangedCells: diff.unchangedCells,
            skippedManual: diff.skippedManual,
          },
          commit: { applied: doCommit && refusedReason === null, refusedReason, filesWritten },
        },
        null,
        2,
      ),
    );
  } else {
    console.log(
      `Ma trận C&E: ${String(matrix.causes.length)} cause · ${String(matrix.effects.length)} effect · ${String(matrix.cells.length)} cell · ${String(allDiagnostics.filter((d) => d.severity === 'error').length)} lỗi · ${String(allDiagnostics.filter((d) => d.severity === 'warning').length)} cảnh báo · ${String(allDiagnostics.filter((d) => d.severity === 'info').length)} info`,
    );
    printDiagnostics(allDiagnostics);
    console.log(
      `Diff: +${String(diff.addedCauses.length + diff.addedEffects.length + diff.addedCells.length)} thêm · -${String(diff.removedCauses.length + diff.removedEffects.length + diff.removedCells.length)} xóa · ${String(new Set(diff.changed.map((c) => `${c.kind}:${c.id}`)).size)} đổi · ${String(diff.unchangedCauses.length + diff.unchangedEffects.length + diff.unchangedCells.length)} không đổi · ${String(diff.skippedManual.length)} bỏ qua (manual)`,
    );
    if (refusedReason !== null) {
      console.error(`Commit bị từ chối: ${refusedReason}`);
    } else if (doCommit) {
      console.log(`Đã commit: ${toWrite.map((w) => w.rel).join(', ')}`);
    }
    console.log(`Báo cáo: ${reportJsonRel} · ${reportHtmlRel}`);
  }
  return refusedReason !== null ? 1 : 0;
}

// --- `vcs ce suggest-bindings` / `vcs ce generate` (P3.6, M3 §8 + §9) ---

async function loadValidProject(
  dir: string | undefined,
  cmd: string,
): Promise<{ projectRoot: string; model: Awaited<ReturnType<typeof loadProject>> } | null> {
  const projectRoot = resolve(dir ?? process.cwd());
  let model: Awaited<ReturnType<typeof loadProject>>;
  try {
    model = await loadProject(nodeFS(projectRoot));
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error(`vcs ce ${cmd}: không nạp được dự án ${projectRoot}: ${detail}`);
    return null;
  }
  if (!model.valid) {
    console.error(`vcs ce ${cmd}: dự án không hợp lệ ${projectRoot}:`);
    for (const d of model.diagnostics) console.error(`  ${formatDiagnostic(d)}`);
    return null;
  }
  return { projectRoot, model };
}

async function loadNormalizedMatrix(
  projectRoot: string,
): Promise<{ matrix: CeMatrix; text: string } | { error: string }> {
  const rel = 'tests/ce-matrix.normalized.yaml';
  let text: string;
  try {
    text = await readFile(join(projectRoot, rel), 'utf-8');
  } catch {
    return { error: `chưa có ${rel} — chạy \`vcs ce import <file> --commit\` trước` };
  }
  let data: unknown;
  try {
    data = parseYaml(text);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return { error: `file ${rel} không parse được: ${detail}` };
  }
  const parsed = ceMatrixSchema.safeParse(data);
  if (!parsed.success) {
    return { error: `file ${rel} không hợp lệ — chạy lại \`vcs ce import --commit\`` };
  }
  return { matrix: parsed.data as CeMatrix, text };
}

async function loadBindingsFile(
  projectRoot: string,
  ctx: ResolverContext,
): Promise<{ bindings: Bindings } | { missing: true } | { error: string }> {
  const rel = 'tests/bindings.yaml';
  let text: string;
  try {
    text = await readFile(join(projectRoot, rel), 'utf-8');
  } catch {
    return { missing: true };
  }
  const loaded = loadBindings(text, ctx, rel);
  if (loaded.bindings === undefined) {
    for (const d of loaded.diagnostics) console.error(`  ${formatDiagnostic(d)}`);
    return { error: `file ${rel} không hợp lệ` };
  }
  return { bindings: loaded.bindings };
}

export interface CeSuggestBindingsOptions {
  acceptConfident?: boolean;
  json?: boolean;
  /** So suggest (từ đầu) với tests/bindings.expected.yaml (TC-P36-2). */
  check?: boolean;
}

export async function ceSuggestBindingsCommand(
  dir: string | undefined,
  opts?: CeSuggestBindingsOptions,
): Promise<number> {
  const o: CeSuggestBindingsOptions = opts ?? {};
  const loaded = await loadValidProject(dir, 'suggest-bindings');
  if (loaded === null) return 2;
  const { projectRoot, model } = loaded;
  const m = await loadNormalizedMatrix(projectRoot);
  if ('error' in m) {
    console.error(`vcs ce suggest-bindings: ${m.error}`);
    return 2;
  }
  const ctx: ResolverContext = {
    tags: model.tags,
    equipment: model.plant ?? [],
    registry: defaultRegistry,
    matrix: m.matrix,
  };
  const suggestions = suggestBindings(m.matrix, ctx);

  if (o.check === true) {
    // --check: suggest từ đầu (không dùng bindings.yaml hiện có) rồi so với
    // ground truth — đo chất lượng suggest, không đo bindings đã ghi.
    const expectedRel = 'tests/bindings.expected.yaml';
    let expectedText: string;
    try {
      expectedText = await readFile(join(projectRoot, expectedRel), 'utf-8');
    } catch {
      console.error(`vcs ce suggest-bindings --check: chưa có ${expectedRel}`);
      return 2;
    }
    const expected = loadBindings(expectedText, ctx, expectedRel);
    if (expected.bindings === undefined) {
      for (const d of expected.diagnostics) console.error(`  ${formatDiagnostic(d)}`);
      console.error(`vcs ce suggest-bindings --check: file ${expectedRel} không hợp lệ`);
      return 2;
    }
    const applied = applyAcceptedSuggestions(emptyBindings(), suggestions);
    const cmp = compareBindingsToExpected(applied.bindings, expected.bindings);
    const pass = cmp.percent >= SUGGEST_MATCH_THRESHOLD;
    if (o.json === true) {
      console.log(
        JSON.stringify(
          {
            threshold: SUGGEST_MATCH_THRESHOLD,
            total: cmp.total,
            matched: cmp.matched,
            percent: cmp.percent,
            pass,
            mismatches: cmp.mismatches,
          },
          null,
          2,
        ),
      );
    } else {
      console.log(
        `suggest-bindings --check: khớp expected ${String(cmp.matched)}/${String(cmp.total)} (${(cmp.percent * 100).toFixed(1)}%, ngưỡng ${(SUGGEST_MATCH_THRESHOLD * 100).toFixed(0)}%) — ${pass ? 'ĐẠT' : 'CHƯA ĐẠT'}`,
      );
      for (const mm of cmp.mismatches) console.log(`  - ${mm}`);
    }
    return pass ? 0 : 1;
  }

  if (o.acceptConfident === true) {
    const existing = await loadBindingsFile(projectRoot, ctx);
    if ('error' in existing) {
      console.error(`vcs ce suggest-bindings: ${existing.error}`);
      return 2;
    }
    const applied = applyAcceptedSuggestions(
      'bindings' in existing ? existing.bindings : emptyBindings(),
      suggestions,
    );
    const rel = 'tests/bindings.yaml';
    await mkdir(join(projectRoot, 'tests'), { recursive: true });
    await writeFile(join(projectRoot, rel), serializeBindings(applied.bindings), 'utf8');
    console.log(
      `suggest-bindings: đã áp dụng ${String(applied.accepted.length)} gợi ý confident (≥ ${(ACCEPT_CONFIDENCE * 100).toFixed(0)}%) → ${rel}`,
    );
    return 0;
  }

  if (o.json === true) {
    console.log(JSON.stringify(suggestions, null, 2));
    return 0;
  }
  console.log(serializeSuggestions(suggestions));
  const ceList = [...Object.values(suggestions.causes), ...Object.values(suggestions.effects)];
  const accepted = ceList.filter((s) => isAcceptedSuggestion(s)).length;
  const unboundCount = ceList.filter((s) => s.kind === 'unbound').length;
  console.log(
    `suggest-bindings: ${String(accepted)}/${String(ceList.length)} cause/effect confident · ${String(unboundCount)} chưa bind được · ${String(Object.keys(suggestions.equipment).length)} equipment có tag lệnh`,
  );
  return 0;
}

export interface CeGenerateOptions {
  json?: boolean;
}

export async function ceGenerateCommand(
  dir: string | undefined,
  opts?: CeGenerateOptions,
): Promise<number> {
  const o: CeGenerateOptions = opts ?? {};
  const loaded = await loadValidProject(dir, 'generate');
  if (loaded === null) return 2;
  const { projectRoot, model } = loaded;
  const m = await loadNormalizedMatrix(projectRoot);
  if ('error' in m) {
    console.error(`vcs ce generate: ${m.error}`);
    return 2;
  }
  const ctx: ResolverContext = {
    tags: model.tags,
    equipment: model.plant ?? [],
    registry: defaultRegistry,
    matrix: m.matrix,
  };
  const b = await loadBindingsFile(projectRoot, ctx);
  if ('error' in b) {
    console.error(`vcs ce generate: ${b.error}`);
    return 2;
  }
  if ('missing' in b) {
    console.error(
      'vcs ce generate: chưa có tests/bindings.yaml — chạy `vcs ce suggest-bindings --accept-confident` hoặc viết tay',
    );
    return 2;
  }
  const sourceRef = `tests/ce-matrix.normalized.yaml#${createHash('sha256').update(m.text, 'utf8').digest('hex')}`;
  const result = generateCeTests(m.matrix, b.bindings, {
    matrixName: 'ce',
    sourceRef,
    tags: model.tags,
    equipment: model.plant ?? [],
    registry: defaultRegistry,
    bindings: b.bindings,
  });
  const outDir = join(projectRoot, 'tests', 'generated');
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, 'ce.test.yaml'), result.yaml, 'utf8');
  const written = ['tests/generated/ce.test.yaml'];
  if (result.unbound.length > 0) {
    await writeFile(join(outDir, 'ce.unbound.yaml'), result.unboundYaml, 'utf8');
    written.push('tests/generated/ce.unbound.yaml');
  }
  if (o.json === true) {
    console.log(
      JSON.stringify(
        { tests: result.testFile.tests.length, unbound: result.unbound.length, files: written, hash: result.hash },
        null,
        2,
      ),
    );
  } else {
    console.log(
      `ce generate: ${String(result.testFile.tests.length)} test · ${String(result.unbound.length)} unbound → ${written.join(', ')}`,
    );
  }
  // B41: exit 0 ngay cả khi có UNBOUND.
  return 0;
}

// --- `vcs ce status` (B17: chỉ tóm tắt ma trận) ---

export interface CeStatusOptions {
  json?: boolean;
  /** Đọc results.json để in PASS/FAIL từng cell (B37). */
  results?: string;
}

export interface CeCellStatus {
  cause: string;
  effect: string;
  action: string;
  delayMs?: number;
  bound: boolean;
  /** Trạng thái test của cell (chỉ khi có --results). */
  status?: string;
  tests: string[];
}

/** BOUND/UNBOUND từng cell (B37) — cell thuộc hàng UNBOUND cũng UNBOUND. */
async function cellBoundInfo(
  projectRoot: string,
  model: Awaited<ReturnType<typeof loadProject>>,
  matrix: CeMatrix,
  resultsPath: string | undefined,
): Promise<{ cells: CeCellStatus[]; noBindings: boolean } | { error: string }> {
  const ctx: ResolverContext = {
    tags: model.tags,
    equipment: model.plant ?? [],
    registry: defaultRegistry,
    matrix,
  };
  let unbound: GeneratedUnbound[] = [];
  let noBindings = false;
  const b = await loadBindingsFile(projectRoot, ctx);
  if ('error' in b) return { error: b.error };
  if ('missing' in b) {
    noBindings = true;
    unbound = matrix.cells.map((c) => ({
      cause: c.cause,
      effect: c.effect,
      reason: 'chưa có tests/bindings.yaml',
    }));
  } else {
    unbound = generateCeTests(matrix, b.bindings, {
      matrixName: 'ce',
      sourceRef: 'tests/ce-matrix.normalized.yaml',
      tags: model.tags,
      equipment: model.plant ?? [],
      registry: defaultRegistry,
      bindings: b.bindings,
    }).unbound;
  }
  const isUnbound = (cause: string, effect: string): boolean =>
    unbound.some((u) => u.cause === cause && (u.effect === undefined || u.effect === effect));
  let resultByCell: Map<string, { status: string; tests: string[] }> | undefined;
  if (resultsPath !== undefined) {
    let data: unknown;
    try {
      data = JSON.parse(await readFile(resultsPath, 'utf-8')) as unknown;
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return { error: `không đọc được results ${resultsPath}: ${detail}` };
    }
    const rec = data as Record<string, unknown>;
    if (!Array.isArray(rec['tests'])) {
      return { error: `file results ${resultsPath} không có tests[]` };
    }
    const resultMatrix = buildCeResultMatrix(matrix, unbound, rec['tests'] as TestResult[]);
    resultByCell = new Map(
      resultMatrix.cells.map((c) => [`${c.cause}|${c.effect}`, { status: c.status, tests: c.tests }]),
    );
  }
  const cells: CeCellStatus[] = [...matrix.cells]
    .sort((a, b2) =>
      a.cause !== b2.cause ? (a.cause < b2.cause ? -1 : 1) : a.effect < b2.effect ? -1 : a.effect > b2.effect ? 1 : 0,
    )
    .map((cell) => {
      const hit = resultByCell?.get(`${cell.cause}|${cell.effect}`);
      const out: CeCellStatus = {
        cause: cell.cause,
        effect: cell.effect,
        action: cell.action,
        ...(cell.delayMs !== undefined ? { delayMs: cell.delayMs } : {}),
        bound: !isUnbound(cell.cause, cell.effect),
        tests: hit?.tests ?? [],
      };
      if (hit !== undefined) out.status = hit.status;
      return out;
    });
  return { cells, noBindings };
}

export async function ceStatusCommand(dir: string | undefined, opts?: CeStatusOptions): Promise<number> {
  const o: CeStatusOptions = opts ?? {};
  const projectRoot = resolve(dir ?? process.cwd());
  let model: Awaited<ReturnType<typeof loadProject>>;
  try {
    model = await loadProject(nodeFS(projectRoot));
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error(`vcs ce status: không nạp được dự án ${projectRoot}: ${detail}`);
    return 2;
  }
  if (!model.valid) {
    console.error(`vcs ce status: dự án không hợp lệ ${projectRoot}:`);
    for (const d of model.diagnostics) console.error(`  ${formatDiagnostic(d)}`);
    return 2;
  }
  const normalizedRel = 'tests/ce-matrix.normalized.yaml';
  const normalizedAbs = join(projectRoot, normalizedRel);
  let text: string;
  try {
    text = await readFile(normalizedAbs, 'utf-8');
  } catch {
    if (o.json === true) {
      console.log(JSON.stringify({ project: projectRoot, exists: false }, null, 2));
    } else {
      console.log('C&E: chưa import ma trận nào — chạy `vcs ce import <file> --commit`');
    }
    return 0;
  }
  let data: unknown;
  try {
    data = parseYaml(text);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error(`vcs ce status: file ${normalizedRel} không parse được: ${detail}`);
    return 2;
  }
  const parsed = ceMatrixSchema.safeParse(data);
  if (!parsed.success) {
    console.error(`vcs ce status: file ${normalizedRel} không hợp lệ — chạy lại \`vcs ce import --commit\``);
    return 2;
  }
  const matrix = parsed.data as CeMatrix;
  const orphans = validateCeMatrix(matrix).diagnostics;
  const orphanCauses = orphans.filter((d) => d.code === 'CE-W001').length;
  const orphanEffects = orphans.filter((d) => d.code === 'CE-W003').length;
  // B37: BOUND/UNBOUND từng cell (+ PASS/FAIL với --results).
  const cellInfo = await cellBoundInfo(projectRoot, model, matrix, o.results);
  if ('error' in cellInfo) {
    console.error(`vcs ce status: ${cellInfo.error}`);
    return 2;
  }
  const boundCount = cellInfo.cells.filter((c) => c.bound).length;
  if (o.json === true) {
    console.log(
      JSON.stringify(
        {
          project: projectRoot,
          exists: true,
          file: normalizedRel,
          causes: matrix.causes.length,
          effects: matrix.effects.length,
          cells: matrix.cells.length,
          orphanCauses,
          orphanEffects,
          bound: boundCount,
          unbound: matrix.cells.length - boundCount,
          noBindings: cellInfo.noBindings,
          cellStatus: cellInfo.cells,
        },
        null,
        2,
      ),
    );
    return 0;
  }
  console.log(
    `C&E: ${String(matrix.causes.length)} cause · ${String(matrix.effects.length)} effect · ${String(matrix.cells.length)} cell · ${String(orphanCauses)} cause mồ côi · ${String(orphanEffects)} effect mồ côi (${normalizedRel})`,
  );
  for (const c of matrix.causes) {
    console.log(`  ${c.id} ${c.tag ?? '—'} ${c.condition.kind === 'analog' ? `${c.condition.op ?? ''}${String(c.condition.value ?? '')}${c.condition.unit ?? ''}` : (c.condition.state ?? '')} — ${c.description}`);
  }
  for (const e of matrix.effects) {
    console.log(`  ${e.id} ${e.verb} ${e.equipmentId ?? '—'} — ${e.description}`);
  }
  console.log(
    `  Cells: ${String(boundCount)} BOUND · ${String(matrix.cells.length - boundCount)} UNBOUND${cellInfo.noBindings ? ' (chưa có tests/bindings.yaml)' : ''}`,
  );
  for (const c of cellInfo.cells) {
    console.log(
      `  ${c.cause} → ${c.effect} (${c.action}): ${c.bound ? 'BOUND' : 'UNBOUND'}${c.status !== undefined ? ` · ${c.status}` : ''}${c.tests.length > 0 ? ` (${c.tests.join(', ')})` : ''}`,
    );
  }
  return 0;
}
