// Lệnh `vcs alarms validate|suggest` — @vcs/cli (M6 §10.2, P6.4.1).
// Parity API GET /api/v1/alarms + /suggest. validate exit 0 đạt /
// 2 định nghĩa lỗi / 3 không đọc được dự án; suggest chỉ in preview,
// không ghi file (Q3: duyệt tick trên UI/API mới commit).

import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { AlarmEngine, suggestAlarms } from '@vcs/alarms';
import { loadProject, nodeFS } from '@vcs/project';
import {
  EMPTY_ALARMS_FILE,
  formatDiagnostic,
  hasErrors,
  parseAlarmsYaml,
  type AlarmsFile,
  type Diagnostic,
} from '@vcs/schemas';
import { ceMatrixSchema, type CeMatrix } from '@vcs/testing';

async function loadAlarms(dir: string): Promise<{
  file: AlarmsFile;
  diagnostics: Diagnostic[];
  exists: boolean;
}> {
  let text: string;
  try {
    text = await readFile(join(dir, 'alarms', 'alarms.yaml'), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { file: EMPTY_ALARMS_FILE, diagnostics: [], exists: false };
    }
    throw err;
  }
  const parsed = parseAlarmsYaml(text, 'alarms/alarms.yaml');
  return {
    file: parsed.file ?? EMPTY_ALARMS_FILE,
    diagnostics: parsed.diagnostics,
    exists: true,
  };
}

export async function alarmsValidateCommand(
  dirArg: string | undefined,
  opts: { json?: boolean } = {},
): Promise<number> {
  const dir = resolve(dirArg ?? '.');
  let model;
  try {
    model = await loadProject(nodeFS(dir));
  } catch (err) {
    console.error(
      `vcs alarms validate: không đọc được dự án '${dir}': ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  }
  if (hasErrors(model.diagnostics)) {
    for (const d of model.diagnostics) console.error(formatDiagnostic(d));
    return 3;
  }
  let loaded;
  try {
    loaded = await loadAlarms(dir);
  } catch (err) {
    console.error(
      `vcs alarms validate: không đọc được alarms/alarms.yaml: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  }
  const diagnostics = [
    ...loaded.diagnostics,
    ...(loaded.diagnostics.length === 0
      ? AlarmEngine.validate(loaded.file, model.catalog.all(), model.plant ?? [])
      : []),
  ];
  if (opts.json === true) {
    console.log(
      JSON.stringify(
        {
          ok: diagnostics.length === 0,
          exists: loaded.exists,
          classes: Object.keys(loaded.file.classes).length,
          alarms: loaded.file.alarms.map((a) => a.id),
          diagnostics,
        },
        null,
        2,
      ),
    );
  } else if (diagnostics.length === 0) {
    console.log(
      loaded.exists
        ? `alarms/alarms.yaml đạt: ${String(loaded.file.alarms.length)} alarm, ${String(Object.keys(loaded.file.classes).length)} lớp`
        : 'chưa có alarms/alarms.yaml (0 alarm) — đạt',
    );
  } else {
    for (const d of diagnostics) console.error(formatDiagnostic(d));
  }
  return diagnostics.length === 0 ? 0 : 2;
}

export async function alarmsSuggestCommand(
  dirArg: string | undefined,
  opts: { json?: boolean } = {},
): Promise<number> {
  const dir = resolve(dirArg ?? '.');
  let model;
  try {
    model = await loadProject(nodeFS(dir));
  } catch (err) {
    console.error(
      `vcs alarms suggest: không đọc được dự án '${dir}': ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  }
  if (hasErrors(model.diagnostics)) {
    for (const d of model.diagnostics) console.error(formatDiagnostic(d));
    return 3;
  }
  let loaded;
  try {
    loaded = await loadAlarms(dir);
  } catch (err) {
    console.error(
      `vcs alarms suggest: không đọc được alarms/alarms.yaml: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  }
  if (loaded.diagnostics.length > 0) {
    for (const d of loaded.diagnostics) console.error(formatDiagnostic(d));
    return 2;
  }
  let ce: CeMatrix | undefined;
  try {
    const text = await readFile(join(dir, 'tests', 'ce-matrix.normalized.yaml'), 'utf8');
    const parsed = ceMatrixSchema.safeParse(parseYaml(text) as unknown);
    if (parsed.success) ce = parsed.data as CeMatrix;
  } catch {
    ce = undefined;
  }
  const preview = suggestAlarms({
    tags: model.catalog.all(),
    existing: loaded.file,
    ...(ce !== undefined ? { ce } : {}),
  });
  if (opts.json === true) {
    console.log(JSON.stringify({ ...preview, ceLoaded: ce !== undefined }, null, 2));
  } else {
    console.log(
      `Preview gợi ý alarm: ${String(preview.suggestions.length)} mục (C&E ${ce !== undefined ? 'đã nạp' : 'chưa có'}) — chỉ xem, không ghi file; duyệt tick trên UI/API mới commit.`,
    );
    for (const s of preview.suggestions) {
      console.log(
        `- ${s.def.id} [${s.sourceKind}] ${s.def.type} source=${s.def.source}` +
          `${s.def.limit !== undefined ? ` limit=${String(s.def.limit)}` : ''} class=${s.def.class}` +
          `${s.conflict !== undefined ? ` CONFLICT: ${s.conflict}` : ''}\n  ${s.evidence}`,
      );
    }
  }
  return 0;
}
