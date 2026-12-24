// Lệnh `vcs process validate|run|golden` — @vcs/cli (M6 §11.1,
// P6.5.2 Q1–Q3=A). Parity API /api/v1/process + UI Process read-only.
// Exit: 0 đạt, 2 đồ thị/DSL/golden không hợp lệ hoặc chạy lỗi,
// 3 tham số/không đọc được. Chưa modelApproved (PRC-W001): kết quả
// không dùng làm bằng chứng FAT/training official.

import { lstat, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { sanitizeSymbolSvg } from '@vcs/hmi';
import {
  PACK_COMPAT_VERSION,
  loadPackDir,
  loadPackZipFile,
} from '@vcs/packs';
import {
  MAX_PROCESS_YAML_BYTES,
  compileProcessGraph,
  parseSafeYaml,
  parseDurationS,
  parseProcessGraphYaml,
  runProcessGraph,
  validateEquipmentModelYaml,
  validatePackProcessContent,
  type CompiledProcessGraph,
} from '@vcs/process';
import { validatePackTwinContent } from '@vcs/twin';
import { formatDiagnostic, type Diagnostic } from '@vcs/schemas';

const VALIDATE_OPTS = {
  sanitizeSvg: sanitizeSymbolSvg,
  validateContent: (files: readonly { path: string; data: Buffer }[]) => [
    ...validatePackProcessContent(files),
    ...validatePackTwinContent(files),
  ],
  vcsVersion: PACK_COMPAT_VERSION,
};

function printDiagnostics(diagnostics: Diagnostic[]): void {
  for (const d of diagnostics) console.error(formatDiagnostic(d));
}

function hasErrors(diagnostics: Diagnostic[]): boolean {
  return diagnostics.some((d) => d.severity === 'error');
}

type Target =
  | { kind: 'graph'; yaml: string; file: string }
  | { kind: 'pack'; path: string }
  | { kind: 'unreadable'; message: string };

async function resolveTarget(pathArg: string): Promise<Target> {
  const path = resolve(pathArg);
  const st = await lstat(path).catch(() => null);
  if (st === null) return { kind: 'unreadable', message: `không thấy '${pathArg}'` };
  if (st.isSymbolicLink()) {
    return { kind: 'unreadable', message: `'${pathArg}' là symlink bị từ chối` };
  }
  if (st.isFile()) {
    if (path.endsWith('.zip')) return { kind: 'pack', path };
    if (st.size > MAX_PROCESS_YAML_BYTES) {
      return { kind: 'unreadable', message: `'${pathArg}' ${String(st.size)} byte vượt trần YAML process ${String(MAX_PROCESS_YAML_BYTES)} byte` };
    }
    const yaml = await readFile(path, 'utf8').catch(() => null);
    if (yaml === null) return { kind: 'unreadable', message: `không đọc được '${pathArg}'` };
    return { kind: 'graph', yaml, file: pathArg };
  }
  if (st.isDirectory()) {
    const packManifest = await lstat(join(path, 'pack.yaml')).catch(() => null);
    if (packManifest !== null && packManifest.isFile()) return { kind: 'pack', path };
    const plantStat = await lstat(join(path, 'plant')).catch(() => null);
    if (plantStat !== null && plantStat.isSymbolicLink()) {
      return { kind: 'unreadable', message: `'plant/' là symlink bị từ chối (không đọc process.yaml ngoài dự án lặng)` };
    }
    const processPath = join(path, 'plant', 'process.yaml');
    const processStat = await lstat(processPath).catch(() => null);
    if (processStat !== null && processStat.isSymbolicLink()) {
      return { kind: 'unreadable', message: `'plant/process.yaml' là symlink bị từ chối` };
    }
    if (processStat !== null && processStat.isFile() && processStat.size > MAX_PROCESS_YAML_BYTES) {
      return { kind: 'unreadable', message: `'plant/process.yaml' ${String(processStat.size)} byte vượt trần YAML process ${String(MAX_PROCESS_YAML_BYTES)} byte` };
    }
    const yaml = await readFile(processPath, 'utf8').catch(() => null);
    if (yaml === null) {
      return {
        kind: 'unreadable',
        message: `'${pathArg}' không có plant/process.yaml hay pack.yaml`,
      };
    }
    return { kind: 'graph', yaml, file: 'plant/process.yaml' };
  }
  return { kind: 'unreadable', message: `'${pathArg}' không phải file/thư mục thường` };
}

function compileYaml(
  yaml: string,
  file: string,
): { graph?: CompiledProcessGraph; diagnostics: Diagnostic[] } {
  const parsed = parseProcessGraphYaml(yaml, file);
  if (parsed.def === undefined) return { diagnostics: parsed.diagnostics };
  const compiled = compileProcessGraph(parsed.def, file);
  return {
    ...(compiled.graph !== undefined ? { graph: compiled.graph } : {}),
    diagnostics: compiled.diagnostics,
  };
}

export async function processValidateCommand(
  pathArg: string | undefined,
  opts: { json?: boolean } = {},
): Promise<number> {
  if (pathArg === undefined) {
    console.error('vcs process validate: thiếu đường dẫn dự án/process.yaml/pack');
    return 3;
  }
  const target = await resolveTarget(pathArg);
  if (target.kind === 'unreadable') {
    console.error(`vcs process validate: ${target.message}`);
    return 3;
  }
  if (target.kind === 'pack') {
    const st = await lstat(target.path);
    const loaded = st.isDirectory()
      ? await loadPackDir(target.path, VALIDATE_OPTS)
      : await loadPackZipFile(target.path, VALIDATE_OPTS);
    const diagnostics = loaded.ok ? loaded.pack.diagnostics : loaded.diagnostics;
    if (opts.json === true) {
      console.log(
        JSON.stringify(
          {
            ok: loaded.ok,
            ...(loaded.ok
              ? { pack: `${loaded.pack.manifest.id}@${loaded.pack.manifest.version}` }
              : {}),
            diagnostics,
            modelApproved: false,
          },
          null,
          2,
        ),
      );
    } else {
      printDiagnostics(diagnostics);
      if (loaded.ok) {
        console.log(
          `pack ${loaded.pack.manifest.id}@${loaded.pack.manifest.version}: process/equipment content đạt (chưa modelApproved)`,
        );
      }
    }
    return loaded.ok ? 0 : 2;
  }
  const compiled = compileYaml(target.yaml, target.file);
  const ok = compiled.graph !== undefined;
  if (opts.json === true) {
    console.log(
      JSON.stringify(
        {
          ok,
          file: target.file,
          blocks: compiled.graph?.blocks.map((b) => ({ id: b.id, type: b.type })) ?? [],
          outputs: compiled.graph?.outputs.map((o) => o.name) ?? [],
          externalInputs: compiled.graph?.externalInputs ?? [],
          diagnostics: compiled.diagnostics,
          modelApproved: false,
        },
        null,
        2,
      ),
    );
  } else {
    printDiagnostics(compiled.diagnostics);
    if (ok && compiled.graph !== undefined) {
      console.log(
        `${target.file}: ${String(compiled.graph.blocks.length)} khối, ` +
          `${String(compiled.graph.outputs.length)} đầu ra, stepMs=${String(compiled.graph.stepMs)}, ` +
          `seed=${String(compiled.graph.seed)} — đạt (chưa modelApproved)`,
      );
    }
  }
  return ok ? 0 : 2;
}

export interface ProcessRunCliOptions {
  until?: string;
  durationMs?: string;
  stepMs?: string;
  seed?: string;
  input?: string[];
  probe?: string;
  json?: boolean;
}

function parseNonNegativeInt(text: string | undefined, label: string): number | undefined | null {
  if (text === undefined) return undefined;
  if (!/^\d+$/.test(text)) {
    console.error(`vcs process run: ${label} phải là số nguyên >= 0, nhận '${text}'`);
    return null;
  }
  return Number(text);
}

export async function processRunCommand(
  pathArg: string | undefined,
  opts: ProcessRunCliOptions = {},
): Promise<number> {
  if (pathArg === undefined) {
    console.error('vcs process run: thiếu đường dẫn dự án/process.yaml');
    return 3;
  }
  let durationMs = 5000;
  if (opts.until !== undefined) {
    const seconds = parseDurationS(opts.until);
    if (seconds === undefined) {
      console.error(`vcs process run: --until phải là duration 500ms|5s|2m, nhận '${opts.until}'`);
      return 3;
    }
    durationMs = Math.round(seconds * 1000);
  }
  const durationOverride = parseNonNegativeInt(opts.durationMs, '--duration-ms');
  if (durationOverride === null) return 3;
  if (durationOverride !== undefined) durationMs = durationOverride;
  const stepMs = parseNonNegativeInt(opts.stepMs, '--step-ms');
  if (stepMs === null) return 3;
  const seed = parseNonNegativeInt(opts.seed, '--seed');
  if (seed === null) return 3;
  if (seed !== undefined && seed > 4_294_967_295) {
    console.error(`vcs process run: --seed phải <= 4294967295, nhận '${String(opts.seed)}'`);
    return 3;
  }

  const inputMap = new Map<string, number>();
  for (const entry of opts.input ?? []) {
    const eq = entry.indexOf('=');
    const name = eq > 0 ? entry.slice(0, eq) : '';
    const value = eq > 0 ? Number(entry.slice(eq + 1)) : Number.NaN;
    if (name === '' || !Number.isFinite(value)) {
      console.error(`vcs process run: --input phải là name=value số hữu hạn, nhận '${entry}'`);
      return 3;
    }
    inputMap.set(name, value);
  }
  // fromEntries: 'constructor'/'__proto__' thành own property thật.
  const inputs: Record<string, number> = Object.fromEntries(inputMap);
  const probe =
    opts.probe !== undefined
      ? opts.probe.split(',').map((s) => s.trim()).filter((s) => s !== '')
      : undefined;

  const target = await resolveTarget(pathArg);
  if (target.kind === 'unreadable') {
    console.error(`vcs process run: ${target.message}`);
    return 3;
  }
  if (target.kind === 'pack') {
    console.error('vcs process run: đích là pack — dùng vcs process validate|golden cho pack');
    return 3;
  }
  const compiled = compileYaml(target.yaml, target.file);
  if (compiled.graph === undefined) {
    printDiagnostics(compiled.diagnostics);
    return 2;
  }
  const result = runProcessGraph(compiled.graph, {
    durationMs,
    ...(stepMs !== undefined ? { stepMs } : {}),
    ...(seed !== undefined ? { seed } : {}),
    ...(Object.keys(inputs).length > 0 ? { inputs } : {}),
    ...(probe !== undefined && probe.length > 0 ? { probe } : {}),
  });
  if (opts.json === true) {
    console.log(
      JSON.stringify(
        {
          ok: result.ok,
          samples: result.samples,
          stride: result.stride,
          stepMs: result.stepMs,
          seed: result.seed,
          diagnostics: result.diagnostics,
          modelApproved: false,
        },
        null,
        2,
      ),
    );
  } else {
    printDiagnostics(result.diagnostics);
    for (const sample of result.samples) {
      const parts = [
        ...Object.entries(sample.outputs).map(([k, v]) => `${k}=${String(v)}`),
        ...Object.entries(sample.probe).map(([k, v]) => `${k}.out=${String(v)}`),
      ];
      console.log(`t=${String(sample.tMs)}ms ${parts.join(' ')}`);
    }
    console.log(
      `process run: ${String(result.samples.length)} mẫu, stride=${String(result.stride)}, ` +
        `stepMs=${String(result.stepMs)}, seed=${String(result.seed)} (chưa modelApproved)`,
    );
  }
  return result.ok && !hasErrors(result.diagnostics) ? 0 : 2;
}

export async function processGoldenCommand(
  pathArg: string | undefined,
  opts: { json?: boolean } = {},
): Promise<number> {
  if (pathArg === undefined) {
    console.error('vcs process golden: thiếu đường dẫn DSL yaml/pack');
    return 3;
  }
  const target = await resolveTarget(pathArg);
  if (target.kind === 'unreadable') {
    console.error(`vcs process golden: ${target.message}`);
    return 3;
  }
  const models: Array<{ path: string; yaml: string }> = [];
  if (target.kind === 'pack') {
    const st = await lstat(target.path);
    const loaded = st.isDirectory()
      ? await loadPackDir(target.path, VALIDATE_OPTS)
      : await loadPackZipFile(target.path, VALIDATE_OPTS);
    if (!loaded.ok) {
      // Pack không validate được (kể cả golden lệch PRC-E007/E009 do
      // validator nội dung) — in diagnostics, exit 2.
      if (opts.json === true) {
        console.log(
          JSON.stringify({ ok: false, diagnostics: loaded.diagnostics, modelApproved: false }, null, 2),
        );
      } else {
        printDiagnostics(loaded.diagnostics);
      }
      return 2;
    }
    for (const file of loaded.pack.files) {
      if (/^equipment-models\/[^/]+\.ya?ml$/.test(file.path)) {
        models.push({ path: file.path, yaml: file.data.toString('utf8') });
      }
    }
  } else {
    models.push({ path: target.file, yaml: target.yaml });
  }

  const dslModels = models.filter((m) => {
    const parsed = parseSafeYaml(m.yaml, m.path);
    const root = parsed.value;
    return (
      typeof root === 'object' &&
      root !== null &&
      (root as Record<string, unknown>).kind === 'equipmentModelDsl'
    );
  });
  const results = dslModels.map((m) => ({
    path: m.path,
    result: validateEquipmentModelYaml(m.yaml, m.path),
  }));
  if (results.length === 0) {
    console.error('vcs process golden: không thấy equipment model DSL (kind equipmentModelDsl)');
    return 2;
  }
  const ok = results.every((r) => r.result.golden?.pass === true);
  if (opts.json === true) {
    console.log(
      JSON.stringify(
        {
          ok,
          models: results.map((r) => ({
            path: r.path,
            id: r.result.model?.def.id,
            pass: r.result.golden?.pass ?? false,
            checked: r.result.golden?.checked ?? 0,
            mismatches: r.result.golden?.mismatches ?? [],
            diagnostics: r.result.diagnostics,
          })),
          modelApproved: false,
        },
        null,
        2,
      ),
    );
  } else {
    for (const r of results) {
      printDiagnostics(r.result.diagnostics);
      const golden = r.result.golden;
      console.log(
        `${r.path} (${r.result.model?.def.id ?? '?'}): golden ` +
          `${golden?.pass === true ? 'PASS' : 'FAIL'} checked=${String(golden?.checked ?? 0)} ` +
          `mismatches=${String(golden?.mismatches.length ?? 0)} (chưa modelApproved)`,
      );
      for (const m of golden?.mismatches ?? []) {
        console.error(
          `  lệch t=${String(m.atMs)}ms ${m.key}: kỳ vọng ${JSON.stringify(m.expected)}, thực tế ${JSON.stringify(m.actual)}`,
        );
      }
    }
  }
  return ok ? 0 : 2;
}
