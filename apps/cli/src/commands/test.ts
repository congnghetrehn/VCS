// Lệnh `vcs test [globs…]` — @vcs/cli (M3 §11.1, P3.4).
// Chạy suite test trên project thật: loadProject → createSimulation +
// OrchestratorTestHost (factory ở đây — `@vcs/testing` không được phụ
// thuộc `@vcs/project`/`@vcs/server`, AGENTS.md §3) → TestRunner → ghi
// báo cáo (`--report`).
//
// Exit (§10.6): 0 tất cả PASS (SKIP/UNBOUND ok trừ `--strict-unbound`),
// 1 có FAIL, 2 có ERROR, 3 sai tham số / không load được dự án.
//
// Quyết định tier B (P3.4, xem packages/testing/AGENTS.md):
// - Project dir = thư mục làm việc hiện tại (spec §11.1 không có đối số
//   dir cho `vcs test`); hàm `testCommand` nhận `dir` để test được.
// - File test không nạp được → kết quả ERROR tổng hợp (`load:<file>`,
//   TS-E006) để báo cáo thấy, thay vì dừng cả lần chạy.
// - Không tìm thấy file test nào → exit 3 (không có gì để chạy).
// - `--timescale` chỉ nhận `max` ở M3 (runner đồng bộ — AMENDMENTS C4/D4,
//   async thật ở P5.2); giá trị khác → exit 3 + hướng dẫn.
// - ERROR thắng FAIL khi cả hai cùng có (2 > 1).
// - `--operator` lấy từ cờ, nếu không có thì từ biến môi trường VCS_OPERATOR.
// - UNVERIFIED: tìm `docs/semantics.md` đi lên tối đa 8 cấp từ project
//   dir (như `resolveTemplatesDir`); vắng → "không có danh sách" (B6).

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { ExternalAdapterBase } from '@vcs/comms';
import { createSimulation, type SimulationBundle } from '@vcs/kernel';
import { defaultRegistry } from '@vcs/plant';
import { globToRegExp, loadProject, nodeFS } from '@vcs/project';
import { formatDiagnostic, hasErrors } from '@vcs/schemas';
import { attachAlarmEngine, loadPlcProgram, plcExtension, startPlcControllers } from '@vcs/server';
import { openCliRunStore } from './verify.js';
import {
  buildCeResultMatrix,
  buildReportHtml,
  ceMatrixSchema,
  computeProjectHash,
  createHostResolver,
  HTML_SIZE_WARN_BYTES,
  loadTestFile,
  normalizeTextForHash,
  OrchestratorTestHost,
  parseRequirementsYaml,
  parseUnboundYaml,
  readUnverifiedList,
  runResultJsonSchema,
  syntheticTestResult,
  TestRunner,
  toJUnitXml,
  type CeMatrix,
  type ExprType,
  type GeneratedUnbound,
  type RunResult,
  type SimulationFactory,
  type TestHost,
  type TestProgram,
  type TestResult,
} from '@vcs/testing';
import { CLI_EXTENSIONS } from '../extensions.js';
import { VERSION } from './version.js';

export interface TestCommandOptions {
  tag?: string;
  grep?: string;
  ids?: string;
  requirement?: string;
  onlyGenerated?: boolean;
  onlyManual?: boolean;
  failFast?: boolean;
  ci?: boolean;
  seed?: string;
  lang?: string;
  operator?: string;
  report?: string;
  format?: string;
  timescale?: string;
  strictUnbound?: boolean;
}

const DEFAULT_PATTERNS = ['tests/**/*.test.yaml', 'tests/**/*.test.yml'];

/** Kiểu observable theo tên (§10.4): `state` là string, các cờ bool, còn lại số. */
function obsTypeOfKey(key: string): ExprType {
  if (key === 'state') return 'string';
  if (key === 'active' || key === 'di' || key === 'energized' || key === 'moving' || key === 'running') {
    return 'bool';
  }
  return 'number';
}

async function walkFiles(dir: string, out: string[] = []): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name === '.git' || e.name === 'dist') continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) await walkFiles(p, out);
    else if (e.isFile()) out.push(p);
  }
  return out;
}

async function collectTestFiles(dir: string, patterns: string[]): Promise<string[]> {
  const out = new Set<string>();
  for (const pattern of patterns) {
    if (!/[?*]/.test(pattern)) {
      const abs = resolve(dir, pattern);
      try {
        if ((await stat(abs)).isFile()) out.add(abs);
      } catch {
        // Không có file → bỏ qua (báo ở cuối nếu rỗng).
      }
      continue;
    }
    const re = globToRegExp(pattern);
    for (const f of await walkFiles(dir)) {
      if (re.test(relative(dir, f).split(sep).join('/'))) out.add(f);
    }
  }
  return [...out].sort();
}

function gitInfo(dir: string): { commit?: string; dirty?: boolean } {
  try {
    const commit = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const status = execFileSync('git', ['-C', dir, 'status', '--porcelain'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return { commit, dirty: status !== '' };
  } catch {
    return {};
  }
}

async function findSemanticsFile(startDir: string): Promise<string | undefined> {
  let dir = resolve(startDir);
  for (let i = 0; i < 8; i += 1) {
    const candidate = join(dir, 'docs', 'semantics.md');
    try {
      if ((await stat(candidate)).isFile()) return candidate;
    } catch {
      // Không có ở cấp này → đi lên.
    }
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
  return undefined;
}

async function collectProjectHashFiles(
  dir: string,
  model: Awaited<ReturnType<typeof loadProject>>,
  testFiles: string[],
): Promise<{ path: string; content: string }[]> {
  const rels = new Set<string>();
  rels.add('vcs.project.yaml');
  rels.add(model.config.files.tags);
  rels.add(model.config.files.plant);
  rels.add('tests/bindings.yaml');
  const plcDir = join(dir, 'plc');
  for (const f of await walkFiles(plcDir)) {
    if (f.endsWith('.scl')) rels.add(relative(dir, f).split(sep).join('/'));
  }
  for (const f of testFiles) rels.add(relative(dir, f).split(sep).join('/'));
  const out: { path: string; content: string }[] = [];
  for (const rel of [...rels].sort()) {
    try {
      out.push({ path: rel, content: await readFile(join(dir, rel), 'utf8') });
    } catch {
      // File không có → bỏ qua.
    }
  }
  return out;
}

export function createProjectSimulationFactory(
  dir: string,
  model: Awaited<ReturnType<typeof loadProject>>,
): SimulationFactory {
  let bundlePromise: Promise<SimulationBundle> | undefined;
  let bundle: SimulationBundle | undefined;
  let host: TestHost | undefined;
  return {
    name: `project:${dir}`,
    // OQ-413 điểm 14: dừng adapter ngoài sau lần chạy (như `vcs run`)
    // để vòng nền timer thật không giữ event loop làm CLI treo.
    dispose: async () => {
      if (bundle === undefined) return;
      for (const c of bundle.controllers) {
        if (c instanceof ExternalAdapterBase) await c.stop();
      }
    },
    createHost: async ({ seed }) => {
      if (host !== undefined) return host;
      if (bundlePromise === undefined) {
        bundlePromise = (async () => {
          const project = model;
          project.config.seed = seed;
          const plc = await loadPlcProgram(dir, project.catalog.all());
          if (plc !== null && hasErrors(plc.diagnostics)) {
            throw new Error(
              `không nạp được chương trình PLC: ${plc.diagnostics.map((d) => formatDiagnostic(d)).join('; ')}`,
            );
          }
          const created = await createSimulation(project, {
            extensions:
              plc !== null ? [...CLI_EXTENSIONS, plcExtension(plc.program)] : [...CLI_EXTENSIONS],
          });
          bundle = created;
          // Alarm engine như phiên live để @ALM chạy trong test (P6.4.2).
          await attachAlarmEngine(created, dir, project.catalog.all(), project.plant ?? []);
          startPlcControllers(created);
          return created;
        })();
      }
      const loadedBundle = await bundlePromise;
      const obsTypes: Record<string, ExprType> = {};
      for (const eq of loadedBundle.project.plant ?? []) {
        const def = defaultRegistry.get(eq.model);
        if (def === undefined) continue;
        for (const o of def.observables) {
          obsTypes[`${eq.id}.${o.key}`] = obsTypeOfKey(o.key);
        }
      }
      const resolver = createHostResolver(loadedBundle, obsTypes);
      host = new OrchestratorTestHost(loadedBundle, { resolver });
      return host;
    },
  };
}

export async function testCommand(
  dir: string,
  globs: string[],
  opts: TestCommandOptions = {},
): Promise<number> {
  // --- Sai tham số (exit 3) ---
  let seed: number | undefined;
  if (opts.seed !== undefined) {
    seed = Number.parseInt(opts.seed, 10);
    if (!Number.isInteger(seed)) {
      console.error(`vcs test: --seed phải là số nguyên (nhận '${opts.seed}')`);
      return 3;
    }
  }
  let lang: 'vi' | 'en' | undefined;
  if (opts.lang !== undefined) {
    if (opts.lang !== 'vi' && opts.lang !== 'en') {
      console.error(`vcs test: --lang chỉ nhận vi|en (nhận '${opts.lang}')`);
      return 3;
    }
    lang = opts.lang;
  }
  if (opts.timescale !== undefined && opts.timescale !== 'max') {
    console.error(
      `vcs test: --timescale chỉ nhận 'max' ở M3 (runner đồng bộ — AMENDMENTS C4/D4); chạy realtime cần runner async (P5.2)`,
    );
    return 3;
  }
  const formats = opts.format === undefined ? ['html', 'json', 'junit'] : opts.format.split(',').map((f) => f.trim());
  for (const f of formats) {
    if (f !== 'html' && f !== 'json' && f !== 'junit') {
      console.error(`vcs test: --format chỉ nhận html,json,junit (nhận '${f}')`);
      return 3;
    }
  }
  if (opts.onlyGenerated === true && opts.onlyManual === true) {
    console.error('vcs test: --only-generated và --only-manual loại nhau');
    return 3;
  }

  // --- Nạp project (exit 3 khi không load được, §10.6) ---
  const model = await loadProject(nodeFS(dir));
  if (hasErrors(model.diagnostics)) {
    for (const d of model.diagnostics) console.log(formatDiagnostic(d));
    return 3;
  }
  const stepMs = model.config.simulation.stepMs;
  const plcScanMs = model.config.simulation.plcScanMs;

  // --- Tìm file test ---
  const patterns = globs.length > 0 ? globs : DEFAULT_PATTERNS;
  const files = await collectTestFiles(dir, patterns);
  if (files.length === 0) {
    console.error(`vcs test: không tìm thấy file test nào (${patterns.join(', ')}) trong '${dir}'`);
    return 3;
  }

  // --- Requirements (nếu có) ---
  let requirements: { id: string; title?: string; source?: string }[] | undefined;
  const reqPath = join(dir, 'tests', 'requirements.yaml');
  try {
    const reqText = await readFile(reqPath, 'utf8');
    const parsed = parseRequirementsYaml(reqText, reqPath);
    if (parsed.errors.length > 0) {
      for (const e of parsed.errors) console.error(`tests/requirements.yaml: ${e}`);
      return 3;
    }
    requirements = parsed.requirements;
  } catch {
    // Không có file → không truy vết.
  }

  // --- Nạp từng file test ---
  const programs: TestProgram[] = [];
  const preMade: TestResult[] = [];
  for (const file of files) {
    const rel = relative(dir, file).split(sep).join('/');
    let text: string;
    try {
      text = await readFile(file, 'utf8');
    } catch {
      preMade.push(
        syntheticTestResult({
          id: `load:${rel}`,
          suite: 'load',
          status: 'ERROR',
          seed: seed ?? model.config.seed,
          error: { code: 'TS-E006', message: `không đọc được file '${rel}'` },
        }),
      );
      continue;
    }
    const loaded = loadTestFile(text, rel, { ci: opts.ci ?? false, stepMs });
    if (loaded.program === undefined) {
      const first = loaded.diagnostics[0];
      preMade.push(
        syntheticTestResult({
          id: `load:${rel}`,
          suite: 'load',
          status: 'ERROR',
          seed: seed ?? model.config.seed,
          error: {
            code: first?.code ?? 'TS-E006',
            message: first?.message ?? `không nạp được file '${rel}'`,
          },
        }),
      );
      for (const d of loaded.diagnostics) console.log(formatDiagnostic(d));
      continue;
    }
    programs.push(loaded.program);
  }

  // --- Chạy ---
  const git = gitInfo(dir);
  const hashFiles = await collectProjectHashFiles(dir, model, files);
  const factory = createProjectSimulationFactory(dir, model);
  const controller = model.config.controllers[0];
  const operator = opts.operator ?? process.env['VCS_OPERATOR'];
  const runner = new TestRunner({
    factory,
    meta: {
      project: model.config.name,
      ...(controller !== undefined
        ? {
            controller: {
              id: controller.id,
              mode: controller.mode,
              ...(controller.mode === 'builtin'
                ? {
                    vendor: controller.vendor,
                    ...(controller.model !== undefined ? { model: controller.model } : {}),
                  }
                : {}),
            },
          }
        : {}),
      vcsVersion: VERSION,
      projectHash: computeProjectHash(hashFiles),
      ...(git.commit !== undefined ? { gitCommit: git.commit } : {}),
      ...(git.dirty !== undefined ? { gitDirty: git.dirty } : {}),
      ...(operator !== undefined ? { operator } : {}),
      seed: seed ?? model.config.seed,
      sim: { stepMs, plcScanMs, timeScale: 'max' },
      lang: lang ?? model.config.language,
    },
    requirements,
  });
  let run: RunResult;
  try {
    run = await runner.runSuiteAsync(programs, {
      ...(opts.tag !== undefined ? { tag: opts.tag } : {}),
      ...(opts.grep !== undefined ? { grep: opts.grep } : {}),
      ...(opts.ids !== undefined
        ? {
            testIds: opts.ids
              .split(',')
              .map((x) => x.trim())
              .filter((x) => x !== ''),
          }
        : {}),
      ...(opts.requirement !== undefined ? { requirement: opts.requirement } : {}),
      ...(opts.onlyGenerated === true ? { onlyGenerated: true } : {}),
      ...(opts.onlyManual === true ? { onlyManual: true } : {}),
      ...(opts.failFast === true ? { failFast: true } : {}),
      ...(seed !== undefined ? { seed } : {}),
    }, preMade);
  } catch (err) {
    // Factory không tạo được simulation (project/PLC không load được) →
    // exit 3 theo §10.6 ("không load được dự án").
    console.error(`vcs test: không chạy được: ${err instanceof Error ? err.message : String(err)}`);
    return 3;
  }

  // B36: ma trận kết quả C&E — CLI xây từ kết quả chạy + file .unbound.yaml
  // (runner không nhận bindings). Không có ma trận → không có run.ce.
  try {
    const ceText = await readFile(join(dir, 'tests', 'ce-matrix.normalized.yaml'), 'utf8');
    const ceData: unknown = parseYaml(ceText);
    const ceParsed = ceMatrixSchema.safeParse(ceData);
    if (ceParsed.success) {
      let unbound: GeneratedUnbound[] = [];
      try {
        const unboundText = await readFile(join(dir, 'tests', 'generated', 'ce.unbound.yaml'), 'utf8');
        unbound = parseUnboundYaml(unboundText);
      } catch {
        // Không có file unbound → coi như không có cell UNBOUND.
      }
      run.ce = buildCeResultMatrix(ceParsed.data as CeMatrix, unbound, run.tests);
    }
  } catch {
    // Không có file normalized → bỏ qua.
  }

  // P6.3.5: persist run chính thức vào RunStore (source=cli). Lỗi ghi
  // là lỗi ồn ào exit 3 — không để run biến mất im lặng.
  try {
    const opened = await openCliRunStore(dir);
    try {
      const persisted = await opened.runStore.persistResult(run, {
        actor: operator ?? 'cli',
        role: 'engineer',
        source: 'cli',
        selection: { files: files.map((f) => relative(dir, f).split(sep).join('/')) },
      });
      console.log(`run: ${persisted.id} (RunStore)`);
    } finally {
      opened.close();
    }
  } catch (err) {
    console.error(
      `VF-E014: không persist được run vào RunStore: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  }

  // --- In tóm tắt ---
  const s = run.summary;
  console.log(
    `test: ${String(s.total)} test — PASS ${String(s.pass)}, FAIL ${String(s.fail)}, ` +
      `ERROR ${String(s.error)}, SKIP ${String(s.skip)}, UNBOUND ${String(s.unbound)}, ` +
      `NOT_RUN ${String(s.notRun)} (sim ${String(s.simMs)} ms, wall ${String(s.wallMs)} ms)`,
  );
  console.log(`resultsHash: ${run.resultsHash}`);
  if (run.ce !== undefined) {
    const counts = new Map<string, number>();
    for (const c of run.ce.cells) counts.set(c.status, (counts.get(c.status) ?? 0) + 1);
    console.log(
      `C&E: ${String(run.ce.cells.length)} cell — ${['PASS', 'FAIL', 'ERROR', 'UNBOUND', 'NOT_RUN', 'SKIP'].map((st) => `${st} ${String(counts.get(st) ?? 0)}`).join(', ')}`,
    );
  }
  for (const w of run.warnings) console.log(`${w.code}: ${w.message}`);
  for (const test of run.tests) {
    if (test.status === 'FAIL' || test.status === 'ERROR') {
      console.log(
        `${test.status} ${test.id}: ${test.error?.message ?? test.expectations.find((e) => e.status === 'fail')?.expr ?? ''}`,
      );
    }
  }

  // --- Ghi báo cáo ---
  if (opts.report !== undefined) {
    const outDir = resolve(dir, opts.report);
    await mkdir(outDir, { recursive: true });
    const semanticsPath = await findSemanticsFile(dir);
    const unverified =
      semanticsPath !== undefined ? readUnverifiedList(semanticsPath) : [];
    const sourceFiles = hashFiles.map((f) => ({
      path: f.path,
      hash: createHash('sha256').update(normalizeTextForHash(f.content), 'utf8').digest('hex'),
    }));
    if (formats.includes('json')) {
      await writeFile(join(outDir, 'results.json'), `${JSON.stringify(run, null, 2)}\n`, 'utf8');
      await writeFile(
        join(outDir, 'results.schema.json'),
        `${JSON.stringify(runResultJsonSchema, null, 2)}\n`,
        'utf8',
      );
    }
    if (formats.includes('junit')) {
      await writeFile(join(outDir, 'junit.xml'), toJUnitXml(run), 'utf8');
    }
    if (formats.includes('html')) {
      const html = buildReportHtml(run, { unverified, sourceFiles });
      await writeFile(join(outDir, 'report.html'), html, 'utf8');
      if (html.length > HTML_SIZE_WARN_BYTES) {
        console.error(
          `cảnh báo: report.html ${(html.length / 1024 / 1024).toFixed(1)} MB vượt 15 MB (giới hạn 25 MB, M3 §13)`,
        );
      }
    }
    console.log(`báo cáo: ${outDir}`);
  }

  // --- Exit code (§10.6) ---
  if (s.error > 0) return 2;
  if (s.fail > 0) return 1;
  if (opts.strictUnbound === true && s.unbound > 0) return 1;
  return 0;
}
