// Lệnh `vcs training validate|score` — @vcs/cli (M6 §10.5/Phụ lục A,
// P6.4.6). Parity API /api/v1/training. validate: nạp strict
// training/scenarios/*.yaml + actions.yaml + model.yaml + đối chiếu
// tham chiếu action (exit 0 đạt, 2 định nghĩa lỗi, 3 không đọc được).
// score: chấm tất định một kịch bản với sự kiện JSON theo sim time
// (exit 0 pass, 2 fail/định nghĩa lỗi, 3 không đọc được file).

import { readFile, readdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
  EMPTY_TRAINING_ACTIONS,
  UNAPPROVED_TRAINING_MODEL,
  formatDiagnostic,
  parseTrainingActionsYaml,
  parseTrainingModelYaml,
  parseTrainingScenarioYaml,
  trainingEventSchema,
  trainingReferenceDiagnostics,
  type Diagnostic,
  type TrainingActionsFile,
  type TrainingEvent,
} from '@vcs/schemas';
import { resolveTrainingAction, scoreTraining, type TrainingRawInput } from '@vcs/training';

async function readOptional(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

export async function trainingValidateCommand(
  dirArg: string | undefined,
  opts: { json?: boolean } = {},
): Promise<number> {
  const dir = resolve(dirArg ?? '.');
  // Đường dẫn sai/không phải thư mục phải lỗi ồn ào (exit 3), không
  // "đạt 0 kịch bản" lặng (probe gate P6.4.6). Thư mục project thật
  // chưa có training/ vẫn đạt 0 kịch bản như cũ.
  try {
    const st = await stat(dir);
    if (!st.isDirectory()) {
      console.error(`vcs training validate: '${dir}' không phải thư mục project`);
      return 3;
    }
  } catch (err) {
    console.error(
      `vcs training validate: không đọc được thư mục project '${dir}': ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  }
  const diagnostics: Diagnostic[] = [];
  let model = UNAPPROVED_TRAINING_MODEL;
  let actions: TrainingActionsFile = EMPTY_TRAINING_ACTIONS;
  const scenarioIds: string[] = [];
  try {
    const modelText = await readOptional(join(dir, 'training', 'model.yaml'));
    if (modelText !== null) {
      const parsed = parseTrainingModelYaml(modelText);
      if (parsed.value !== undefined) model = parsed.value;
      else diagnostics.push(...parsed.diagnostics);
    }
    const actionsText = await readOptional(join(dir, 'training', 'actions.yaml'));
    if (actionsText !== null) {
      const parsed = parseTrainingActionsYaml(actionsText);
      if (parsed.value !== undefined) actions = parsed.value;
      else diagnostics.push(...parsed.diagnostics);
    }
    let names: string[] = [];
    try {
      names = (await readdir(join(dir, 'training', 'scenarios')))
        .filter((n) => /\.ya?ml$/i.test(n))
        .sort();
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
    const seen = new Set<string>();
    for (const name of names) {
      const rel = `training/scenarios/${name}`;
      const text = await readFile(join(dir, 'training', 'scenarios', name), 'utf8');
      const parsed = parseTrainingScenarioYaml(text, rel);
      if (parsed.value === undefined) {
        diagnostics.push(...parsed.diagnostics);
        continue;
      }
      if (seen.has(parsed.value.id.toLowerCase())) {
        diagnostics.push({
          code: 'TRN-E002',
          severity: 'error',
          message: `trùng id kịch bản '${parsed.value.id}' ở ${rel}`,
          file: rel,
        });
        continue;
      }
      seen.add(parsed.value.id.toLowerCase());
      scenarioIds.push(parsed.value.id);
      diagnostics.push(...trainingReferenceDiagnostics(parsed.value, actions, rel));
    }
  } catch (err) {
    console.error(
      `vcs training validate: không đọc được training/ trong '${dir}': ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  }
  const ok = diagnostics.length === 0;
  if (opts.json === true) {
    console.log(
      JSON.stringify(
        {
          ok,
          modelApproved: model.modelApproved,
          officialAllowed: model.modelApproved,
          actions: actions.actions.map((a) => a.name),
          scenarios: scenarioIds,
          diagnostics,
        },
        null,
        2,
      ),
    );
  } else if (ok) {
    console.log(
      `training đạt: ${String(scenarioIds.length)} kịch bản (${scenarioIds.join(', ') || 'chưa có'}), ` +
        `${String(actions.actions.length)} action, modelApproved=${String(model.modelApproved)}` +
        (model.modelApproved ? '' : ' (chưa duyệt — chỉ practice, không chấm official)'),
    );
  } else {
    for (const d of diagnostics) console.error(formatDiagnostic(d));
  }
  return ok ? 0 : 2;
}

export async function trainingScoreCommand(
  scenarioArg: string | undefined,
  eventsArg: string | undefined,
  opts: { actions?: string; json?: boolean } = {},
): Promise<number> {
  if (scenarioArg === undefined || eventsArg === undefined) {
    console.error(
      'vcs training score: cần <scenario.yaml> <events.json> [--actions <actions.yaml>]',
    );
    return 3;
  }
  let scenarioText: string;
  let eventsText: string;
  let actions: TrainingActionsFile = EMPTY_TRAINING_ACTIONS;
  try {
    scenarioText = await readFile(resolve(scenarioArg), 'utf8');
    eventsText = await readFile(resolve(eventsArg), 'utf8');
    if (opts.actions !== undefined) {
      const parsed = parseTrainingActionsYaml(await readFile(resolve(opts.actions), 'utf8'));
      if (parsed.value === undefined) {
        for (const d of parsed.diagnostics) console.error(formatDiagnostic(d));
        return 2;
      }
      actions = parsed.value;
    }
  } catch (err) {
    console.error(
      `vcs training score: không đọc được file: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  }
  const parsedScenario = parseTrainingScenarioYaml(scenarioText, scenarioArg);
  if (parsedScenario.value === undefined) {
    for (const d of parsedScenario.diagnostics) console.error(formatDiagnostic(d));
    return 2;
  }
  const scenario = parsedScenario.value;
  if (opts.actions !== undefined) {
    const refDiags = trainingReferenceDiagnostics(scenario, actions, scenarioArg);
    if (refDiags.length > 0) {
      for (const d of refDiags) console.error(formatDiagnostic(d));
      return 2;
    }
  }
  let rawEvents: unknown;
  try {
    rawEvents = JSON.parse(eventsText) as unknown;
  } catch (err) {
    console.error(
      `vcs training score: events.json không phải JSON hợp lệ: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 2;
  }
  if (!Array.isArray(rawEvents)) {
    console.error('vcs training score: events.json phải là mảng sự kiện');
    return 2;
  }
  const events: TrainingEvent[] = [];
  for (let i = 0; i < rawEvents.length; i += 1) {
    const item = rawEvents[i] as Record<string, unknown> | null;
    if (item === null || typeof item !== 'object') {
      console.error(`vcs training score: events[${String(i)}] không phải object`);
      return 2;
    }
    if (
      item['kind'] === 'tagWrite' ||
      item['kind'] === 'ackAlarm' ||
      item['kind'] === 'faceplate'
    ) {
      // Sự kiện thô validate strict từng trường + khóa lạ: thiếu
      // alarmId/tag/equipment không được khớp bừa action loại khác
      // qua undefined, eventId sai kiểu không bị bỏ lặng (probe gate).
      const kind = item['kind'];
      const allowed = new Set(
        kind === 'tagWrite'
          ? ['kind', 'simMs', 'eventId', 'actor', 'tag', 'value']
          : kind === 'ackAlarm'
            ? ['kind', 'simMs', 'eventId', 'actor', 'alarmId']
            : ['kind', 'simMs', 'eventId', 'actor', 'equipment', 'command'],
      );
      const unknown = Object.keys(item).filter((k) => !allowed.has(k));
      const simMs = item['simMs'];
      const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
      const fieldsOk =
        kind === 'tagWrite'
          ? nonEmpty(item['tag']) &&
            (typeof item['value'] === 'boolean' ||
              (typeof item['value'] === 'number' && Number.isFinite(item['value'])) ||
              typeof item['value'] === 'string')
          : kind === 'ackAlarm'
            ? nonEmpty(item['alarmId'])
            : nonEmpty(item['equipment']) && nonEmpty(item['command']);
      if (
        unknown.length > 0 ||
        typeof simMs !== 'number' ||
        !Number.isSafeInteger(simMs) ||
        simMs < 0 ||
        !fieldsOk ||
        (item['eventId'] !== undefined && !nonEmpty(item['eventId'])) ||
        (item['actor'] !== undefined && !nonEmpty(item['actor']))
      ) {
        console.error(
          `vcs training score: events[${String(i)}] sự kiện thô ${kind} sai trường${unknown.length > 0 ? ` (khóa lạ: ${unknown.join(', ')})` : ''} — cần đủ trường đúng kiểu, simMs nguyên ≥0`,
        );
        return 2;
      }
      const raw: TrainingRawInput =
        kind === 'tagWrite'
          ? { kind, tag: item['tag'] as string, value: item['value'] as boolean | number | string }
          : kind === 'ackAlarm'
            ? { kind, alarmId: item['alarmId'] as string }
            : { kind, equipment: item['equipment'] as string, command: item['command'] as string };
      const name = resolveTrainingAction(actions, raw);
      if (name === undefined) {
        console.error(
          `vcs training score: events[${String(i)}] không khớp action map (cần --actions khai action tương ứng)`,
        );
        return 2;
      }
      events.push({
        kind: 'action',
        name,
        simMs,
        ...(typeof item['eventId'] === 'string' ? { eventId: item['eventId'] } : {}),
        ...(typeof item['actor'] === 'string' ? { actor: item['actor'] } : {}),
      });
      continue;
    }
    const parsed = trainingEventSchema.safeParse(item);
    if (!parsed.success) {
      console.error(
        `vcs training score: events[${String(i)}] sai schema: ${parsed.error.issues.map((x) => x.message).join('; ')}`,
      );
      return 2;
    }
    events.push(parsed.data);
  }
  const result = scoreTraining(scenario, events, { finished: true });
  if (opts.json === true) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(
      `${scenario.id}: ${result.verdict.toUpperCase()} ${String(result.earned)}/${String(result.totalWeight)} ` +
        `(${String(result.percent)}%, pass ≥${String(result.passScore)}%)` +
        (result.criticalViolations.length > 0
          ? ` — critical vi phạm: ${result.criticalViolations.map((v) => v.ruleId).join(', ')}`
          : ''),
    );
    for (const r of result.rules) {
      console.log(
        `  ${r.id} [${r.kind}${r.critical ? ', critical' : ''}] ${r.status} ${String(r.earned)}/${String(r.weight)} (${r.reason})`,
      );
    }
  }
  return result.verdict === 'pass' ? 0 : 2;
}
