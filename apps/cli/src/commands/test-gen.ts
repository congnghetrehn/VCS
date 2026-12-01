// Lệnh `vcs test gen motor` — @vcs/cli (M3 §9.5, P3.6).
// Sinh test motor cho một thiết bị (hoặc --all) từ tests/bindings.yaml →
// tests/generated/motor/<EQ>.test.yaml. Exit 0 kể cả khi có mẫu UNBOUND
// (in lý do — vd motor_vfd không có fault overload); 2 lỗi nạp
// project/bindings; 3 sai tham số / equipment không phải motor.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { defaultRegistry } from '@vcs/plant';
import { loadProject, nodeFS } from '@vcs/project';
import { formatDiagnostic } from '@vcs/schemas';
import {
  buildMotorTestFile,
  generateMotorTests,
  loadBindings,
  serializeGeneratedTestFile,
} from '@vcs/testing';

const MOTOR_MODELS = new Set(['motor_dol', 'motor_vfd', 'conveyor_simple']);

export interface TestGenOptions {
  all?: boolean;
}

export async function testGenCommand(
  dir: string,
  kind: string | undefined,
  target: string | undefined,
  opts: TestGenOptions = {},
): Promise<number> {
  if (kind === undefined || kind !== 'motor') {
    console.error('vcs test gen: chỉ hỗ trợ `vcs test gen motor <EQ>|--all` ở M3');
    return 3;
  }
  if (opts.all !== true && (target === undefined || target === '')) {
    console.error('vcs test gen motor: thiếu <EQ> — dùng: vcs test gen motor <EQ> hoặc --all');
    return 3;
  }
  const projectRoot = resolve(dir);
  let model: Awaited<ReturnType<typeof loadProject>>;
  try {
    model = await loadProject(nodeFS(projectRoot));
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error(`vcs test gen: không nạp được dự án ${projectRoot}: ${detail}`);
    return 2;
  }
  if (!model.valid) {
    console.error(`vcs test gen: dự án không hợp lệ ${projectRoot}:`);
    for (const d of model.diagnostics) console.error(`  ${formatDiagnostic(d)}`);
    return 2;
  }
  const equipment = model.plant ?? [];
  let targets: typeof equipment;
  if (opts.all === true) {
    targets = equipment.filter((e) => MOTOR_MODELS.has(e.model));
    if (targets.length === 0) {
      console.error('vcs test gen motor --all: project không có equipment motor nào');
      return 3;
    }
  } else {
    const eq = equipment.find((e) => e.id === target);
    if (eq === undefined) {
      console.error(`vcs test gen motor: không có equipment '${target ?? ''}' trong project`);
      return 3;
    }
    if (!MOTOR_MODELS.has(eq.model)) {
      console.error(`vcs test gen motor: equipment '${eq.id}' là model ${eq.model}, không phải motor (motor_dol/motor_vfd/conveyor_simple)`);
      return 3;
    }
    targets = [eq];
  }

  const rel = 'tests/bindings.yaml';
  let text: string;
  try {
    text = await readFile(join(projectRoot, rel), 'utf-8');
  } catch {
    console.error(
      `vcs test gen motor: chưa có ${rel} — chạy \`vcs ce suggest-bindings --accept-confident\` hoặc viết tay`,
    );
    return 2;
  }
  const ctx = { tags: model.tags, equipment, registry: defaultRegistry };
  const loaded = loadBindings(text, ctx, rel);
  if (loaded.bindings === undefined) {
    for (const d of loaded.diagnostics) console.error(`  ${formatDiagnostic(d)}`);
    console.error(`vcs test gen motor: file ${rel} không hợp lệ`);
    return 2;
  }
  const bindings = loaded.bindings;
  for (const eq of targets) {
    const { tests, unbound } = generateMotorTests(eq, bindings, ctx);
    const file = buildMotorTestFile(eq.id, tests, bindings);
    const yaml = serializeGeneratedTestFile(file, `${rel}#${eq.id}`);
    const outRel = `tests/generated/motor/${eq.id}.test.yaml`;
    await mkdir(join(projectRoot, 'tests', 'generated', 'motor'), { recursive: true });
    await writeFile(join(projectRoot, outRel), yaml, 'utf8');
    console.log(
      `test gen motor: ${eq.id} — ${String(tests.length)} test · ${String(unbound.length)} mẫu unbound → ${outRel}`,
    );
    for (const u of unbound) console.log(`  unbound ${u.template}: ${u.reason}`);
  }
  return 0;
}
