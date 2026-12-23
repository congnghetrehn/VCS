// Lệnh `vcs run <dir>` — @vcs/cli (M0 §8.1).
// Headless bằng `orchestrator.runSteps/runUntil`; in giá trị cuối các tag,
// `--csv` ghi chuỗi thay đổi theo bước (qua subscriber), `--hash` in
// `TraceHasher.hash()`. Không có controller đăng ký → cảnh báo `SIM-W001`
// nhưng vẫn chạy (đồng hồ tăng). Exit: 0 ok, 2 project không hợp lệ,
// 3 sai tham số/thiếu thư mục (OQ-027).

import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import {
  RecordingCapture,
  ReplayError,
  TraceHasher,
  createSimulation,
  isIntrospectable,
  recordingProjectHash,
  replayRecording,
  type JournalReplayApplier,
  type SimulationBundle,
} from '@vcs/kernel';
import type { TagChange } from '@vcs/kernel';
import { ExternalAdapterBase, modbusAdapterExtension, plcsimAdapterExtension, s7AdapterExtension } from '@vcs/comms';
import { loadProject, nodeFS } from '@vcs/project';
import {
  RecordingFormatError,
  formatDiagnostic,
  hasErrors,
  parseDuration,
  parseRecording,
  parseRecordingTrace,
  serializeRecording,
  serializeRecordingTrace,
  type TagValue,
} from '@vcs/schemas';
import type { PlantEngine } from '@vcs/plant';
import { convertRecordingToTest } from '@vcs/testing';
import { attachAlarmEngine, loadPlcProgram, plcExtension, startPlcControllers } from '@vcs/server';
import { CLI_EXTENSIONS } from '../extensions.js';

export interface RunOptions {
  steps?: string;
  until?: string;
  stepMs?: string;
  watch?: string;
  csv?: string;
  hash?: boolean;
  json?: boolean;
  /** P1.7 (OQ-203): chạy tới khi SoftPlc đủ N scan (đếm scanCount). */
  scans?: string;
}

export async function runCommand(dir: string | undefined, opts?: RunOptions): Promise<number> {
  if (dir === undefined || dir === '') {
    console.error('vcs run: thiếu <dir> — dùng: vcs run <dir> [--steps N | --until 5s] [...]');
    return 3;
  }
  if (!(await isDirectory(dir))) {
    console.error(`vcs run: không tìm thấy thư mục '${dir}'`);
    return 3;
  }
  const parsed = parseRunOptions(opts);
  if (parsed === undefined) return 3;
  const loaded = await loadBundle(dir, parsed.stepMs);
  if (loaded === undefined) return 2;
  const { model, bundle } = loaded;
  // P1.7: PLC nạp ở STOP — start trước khi chạy (no-op nếu không có PLC).
  startPlcControllers(bundle);
  const hasher = new TraceHasher(bundle.sim.tags);
  const csvRows: TagChange[] = [];
  if (parsed.csv !== undefined) {
    bundle.sim.tags.subscribe('*', (batch) => {
      csvRows.push(...batch);
    });
  }
  let scanCount: number | undefined;
  if (parsed.scans !== undefined) {
    const r = await runUntilScans(bundle, parsed.scans);
    if (r.error !== undefined) return r.error === 'no-plc' ? 3 : 2;
    scanCount = r.scans;
  } else if (parsed.steps !== undefined) {
    // C1 (M5): sim async (adapter lockstep) → đường runStepsAsync.
    if (bundle.sim.requiresAsync()) await bundle.sim.runStepsAsync(parsed.steps);
    else bundle.sim.runSteps(parsed.steps);
  } else {
    if (bundle.sim.requiresAsync()) await bundle.sim.runUntilAsync(parsed.until as number);
    else bundle.sim.runUntil(parsed.until as number);
  }
  // P4.3: adapter ngoài tự start vòng nền (timer thật) ở bước đầu — dừng
  // sau khi chạy xong để CLI thoát (không thì setInterval giữ event loop).
  for (const c of bundle.controllers) {
    if (c instanceof ExternalAdapterBase) await c.stop();
  }
  const hash = hasher.hash();
  if (parsed.csv !== undefined) {
    await writeCsv(parsed.csv, csvRows);
  }
  const selected = selectTags(bundle, parsed.watch);
  if (selected === undefined) return 3;
  if (opts?.json === true) {
    const tags: Record<string, TagValue> = {};
    for (const name of selected) tags[name] = bundle.sim.tags.read(name).value;
    console.log(
      JSON.stringify(
        {
          name: model.config.name,
          simTimeMs: bundle.sim.simTimeMs,
          stepCount: bundle.sim.stepCount,
          ...(scanCount !== undefined ? { scans: scanCount } : {}),
          ...(parsed.hash === true ? { hash } : {}),
          tags,
        },
        null,
        2,
      ),
    );
  } else {
    if (selected.length <= 50) {
      for (const name of selected) {
        console.log(`${name} = ${formatTagValue(bundle.sim.tags.read(name).value)}`);
      }
    } else {
      console.log(
        `${String(selected.length)} tags — dùng --watch TAG,... để xem giá trị (mặc định chỉ in khi ≤ 50 tag).`,
      );
    }
    if (parsed.hash === true) console.log(`hash: ${hash}`);
    if (scanCount !== undefined) console.log(`scans: ${String(scanCount)}`);
  }
  return 0;
}

interface ParsedRunOptions {
  steps?: number;
  until?: number;
  stepMs?: number;
  watch?: string;
  csv?: string;
  hash?: boolean;
  scans?: number;
}

/** Sai tham số → in lỗi + trả `undefined` (caller exit 3). */
function parseRunOptions(opts?: RunOptions): ParsedRunOptions | undefined {
  const o: RunOptions = opts ?? {};
  const out: ParsedRunOptions = {};
  if (o.steps !== undefined && o.until !== undefined) {
    console.error('vcs run: chỉ cho một trong --steps và --until');
    return undefined;
  }
  if (o.scans !== undefined && (o.steps !== undefined || o.until !== undefined)) {
    console.error('vcs run: --scans không dùng cùng --steps/--until');
    return undefined;
  }
  if (o.steps === undefined && o.until === undefined && o.scans === undefined) {
    // OQ-027: không có --steps/--until → exit 3, không mặc định ngầm.
    console.error('vcs run: thiếu --steps N hoặc --until <duration> (vd --until 5s)');
    return undefined;
  }
  if (o.scans !== undefined) {
    if (!/^\d+$/.test(o.scans) || Number.parseInt(o.scans, 10) < 1) {
      console.error(`vcs run: --scans phải là số nguyên ≥ 1, nhận '${o.scans}'`);
      return undefined;
    }
    out.scans = Number.parseInt(o.scans, 10);
  }
  if (o.steps !== undefined) {
    if (!/^\d+$/.test(o.steps)) {
      console.error(`vcs run: --steps phải là số nguyên ≥ 0, nhận '${o.steps}'`);
      return undefined;
    }
    out.steps = Number.parseInt(o.steps, 10);
  }
  if (o.until !== undefined) {
    try {
      out.until = parseDuration(o.until);
    } catch {
      console.error(`vcs run: --until không hợp lệ: '${o.until}' (vd 5s, 1m30s)`);
      return undefined;
    }
  }
  if (o.stepMs !== undefined) {
    if (!/^\d+$/.test(o.stepMs) || Number.parseInt(o.stepMs, 10) < 1) {
      console.error(`vcs run: --step-ms phải là số nguyên ≥ 1, nhận '${o.stepMs}'`);
      return undefined;
    }
    out.stepMs = Number.parseInt(o.stepMs, 10);
  }
  if (o.watch !== undefined) out.watch = o.watch;
  if (o.csv !== undefined) out.csv = o.csv;
  if (o.hash === true) out.hash = true;
  return out;
}

/** P1.7 (OQ-203): chạy từng bước cho tới khi SoftPlc đủ N scan.
 * `no-plc` → caller exit 3; `cap` → caller exit 2 (không bao giờ treo).
 * C1 (M5): sim async → từng bước bằng runStepsAsync. */
async function runUntilScans(
  bundle: Awaited<ReturnType<typeof createSimulation>>,
  target: number,
): Promise<{ scans: number; error?: undefined } | { scans?: undefined; error: 'no-plc' | 'cap' }> {
  const plc = bundle.controllers.find((c) => isIntrospectable(c));
  if (plc === undefined) {
    console.error('vcs run: --scans cần project có plc/ (không tìm thấy PLC)');
    return { error: 'no-plc' };
  }
  const maxSteps = target * 1000 + 1000;
  let steps = 0;
  while (plc.getDiagnostics().scanCount < target) {
    if (steps >= maxSteps) {
      console.error(
        `vcs run: --scans ${String(target)} không đạt sau ${String(maxSteps)} bước (scanPeriodMs lớn hơn stepMs quá nhiều?)`,
      );
      return { error: 'cap' };
    }
    if (bundle.sim.requiresAsync()) await bundle.sim.runStepsAsync(1);
    else bundle.sim.runSteps(1);
    steps++;
  }
  return { scans: plc.getDiagnostics().scanCount };
}

/** Tag cần in: `--watch` (tên phải tồn tại) hoặc toàn bộ tag I/Q. */
function selectTags(
  bundle: Awaited<ReturnType<typeof createSimulation>>,
  watch: string | undefined,
): string[] | undefined {
  if (watch === undefined) return [...bundle.sim.tags.names()];
  const names = watch
    .split(',')
    .map((n) => n.trim())
    .filter((n) => n !== '');
  for (const name of names) {
    if (!bundle.sim.tags.has(name)) {
      console.error(`vcs run: --watch: tag '${name}' không tồn tại trong dự án`);
      return undefined;
    }
  }
  return names;
}

function formatTagValue(v: TagValue): string {
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number' && Number.isNaN(v)) return 'NaN';
  return String(v);
}

function csvValue(v: TagValue): string {
  const text = formatTagValue(v);
  return text.includes(',') || text.includes('"') || text.includes('\n')
    ? `"${text.replace(/"/g, '""')}"`
    : text;
}

/** Header `T,name,oldValue,newValue,source,writes`, một dòng mỗi TagChange (OQ-027). */
async function writeCsv(path: string, rows: readonly TagChange[]): Promise<void> {
  const lines = ['T,name,oldValue,newValue,source,writes'];
  for (const c of rows) {
    lines.push(
      [
        String(c.ts),
        c.name,
        csvValue(c.oldValue),
        csvValue(c.newValue),
        c.source,
        String(c.writes),
      ].join(','),
    );
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${lines.join('\n')}\n`, 'utf8');
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

/** Nạp project + bundle như `vcs run` (record/replay dùng chung). */
function alarmEngineOf(bundle: SimulationBundle): {
  ack(id: string, actor: string, role: never): unknown;
  shelve(id: string, durationMs: number, actor: string, role: never): unknown;
  unshelve(id: string, actor: string, role: never): unknown;
} {
  const comp = bundle.sim.getComponent('alarms') as
    | {
        ack?: (id: string, actor: string, role: never) => unknown;
        shelve?: (id: string, durationMs: number, actor: string, role: never) => unknown;
        unshelve?: (id: string, actor: string, role: never) => unknown;
      }
    | undefined;
  if (comp?.ack === undefined || comp.shelve === undefined || comp.unshelve === undefined) {
    throw new Error('bundle không có alarm engine cho journal alarm.*');
  }
  return comp as ReturnType<typeof alarmEngineOf>;
}

async function loadBundle(
  dir: string,
  stepMs?: number,
): Promise<{ model: Awaited<ReturnType<typeof loadProject>>; bundle: SimulationBundle } | undefined> {
  const model = await loadProject(nodeFS(dir));
  if (hasErrors(model.diagnostics)) {
    for (const d of model.diagnostics) console.log(formatDiagnostic(d));
    return undefined;
  }
  if (stepMs !== undefined) model.config.simulation.stepMs = stepMs;
  const plc = await loadPlcProgram(dir, model.catalog.all());
  if (plc !== null && hasErrors(plc.diagnostics)) {
    for (const d of plc.diagnostics) console.log(formatDiagnostic(d));
    return undefined;
  }
  const bundle = await createSimulation(model, {
    extensions: [
      ...CLI_EXTENSIONS,
      modbusAdapterExtension({ projectDir: dir }),
      plcsimAdapterExtension(),
      s7AdapterExtension({ projectDir: dir }),
      ...(plc !== null ? [plcExtension(plc.program)] : []),
    ],
  });
  // Alarm engine như phiên live (P6.4.2): snapshot/journal alarm.*
  // replay được qua CLI; dự án không alarms.yaml = engine rỗng,
  // không ghi tag nên baseline hash không đổi.
  try {
    await attachAlarmEngine(bundle, dir, model.catalog.all(), model.plant ?? []);
  } catch (err) {
    console.log(err instanceof Error ? err.message : String(err));
    return undefined;
  }
  for (const d of bundle.diagnostics) console.log(formatDiagnostic(d));
  for (const c of bundle.controllers) {
    if (c instanceof ExternalAdapterBase) {
      c.setDiagnosticSink((d) => {
        console.log(formatDiagnostic(d));
      });
    }
  }
  return { model, bundle };
}

async function stopExternals(bundle: SimulationBundle): Promise<void> {
  for (const c of bundle.controllers) {
    if (c instanceof ExternalAdapterBase) await c.stop();
  }
}

export interface RunRecordOptions {
  out?: string;
  steps?: string;
  until?: string;
  label?: string;
  set?: string[];
  json?: boolean;
}

/**
 * `vcs run record <dir> --out <file> --steps N [--set TAG=value]...`
 * (P6.2.1): ghi journal + snapshot gốc ra file gzip JSON-lines.
 * Exit 0 ok, 2 project lỗi, 3 sai tham số.
 */
export async function runRecordCommand(
  dir: string | undefined,
  opts?: RunRecordOptions,
): Promise<number> {
  if (dir === undefined || dir === '' || !(await isDirectory(dir))) {
    console.error('vcs run record: thiếu/không tìm thấy <dir> — dùng: vcs run record <dir> --out <file> --steps N');
    return 3;
  }
  if (opts?.out === undefined || opts.out === '') {
    console.error('vcs run record: thiếu --out <file>');
    return 3;
  }
  const parsed = parseRunOptions({
    ...(opts.steps !== undefined ? { steps: opts.steps } : {}),
    ...(opts.until !== undefined ? { until: opts.until } : {}),
  });
  if (parsed === undefined) return 3;
  const loaded = await loadBundle(dir);
  if (loaded === undefined) return 2;
  const { bundle } = loaded;
  startPlcControllers(bundle);
  const capture = new RecordingCapture(bundle, {
    id: `rec-cli-${Date.now().toString(36)}`,
    ...(opts.label !== undefined ? { label: opts.label } : {}),
    createdAt: new Date().toISOString(),
  });
  capture.start();
  for (const assignment of opts.set ?? []) {
    const eq = assignment.indexOf('=');
    if (eq <= 0) {
      console.error(`vcs run record: --set phải dạng TAG=value, nhận '${assignment}'`);
      capture.stop();
      await stopExternals(bundle);
      return 3;
    }
    const name = assignment.slice(0, eq);
    const raw = assignment.slice(eq + 1);
    const value: TagValue = raw === 'true' ? true : raw === 'false' ? false
      : raw.trim() !== '' && !Number.isNaN(Number(raw)) ? Number(raw) : raw;
    const handle = bundle.tags.handle(name);
    if (handle === undefined) {
      console.error(`vcs run record: --set tag '${name}' không tồn tại`);
      capture.stop();
      await stopExternals(bundle);
      return 3;
    }
    bundle.sim.post({
      label: `cli:set ${name}`,
      run: ({ tags }) => {
        tags.write(handle, value, 'hmi');
        bundle.sim.journal.record({
          kind: 'tag.write', source: 'cli', applied: 'step', name, value,
        });
      },
    });
  }
  if (parsed.steps !== undefined) {
    if (bundle.sim.requiresAsync()) await bundle.sim.runStepsAsync(parsed.steps);
    else bundle.sim.runSteps(parsed.steps);
  } else {
    if (bundle.sim.requiresAsync()) await bundle.sim.runUntilAsync(parsed.until as number);
    else bundle.sim.runUntil(parsed.until as number);
  }
  const { file, trace } = capture.stopWithTrace();
  await stopExternals(bundle);
  await mkdir(dirname(opts.out), { recursive: true });
  await writeFile(opts.out, gzipSync(Buffer.from(serializeRecording(file), 'utf8')));
  // P6.2.5 Q2: trace sidecar cạnh recording cho scrub/to-test candidate.
  const traceOut = `${opts.out}.trace.gz`;
  await writeFile(traceOut, gzipSync(Buffer.from(serializeRecordingTrace(trace), 'utf8')));
  if (opts.json === true) {
    console.log(JSON.stringify({
      id: file.header.id, out: opts.out, totalSteps: file.footer.totalSteps,
      eventCount: file.footer.eventCount, traceHash: file.footer.traceHash,
      deterministic: file.header.deterministic, warnings: file.footer.warnings,
      traceOut, tracePointCount: trace.footer.pointCount,
    }, null, 2));
  } else {
    console.log(
      `recorded ${file.header.id}: ${String(file.footer.totalSteps)} bước, ` +
      `${String(file.footer.eventCount)} sự kiện, hash ${file.footer.traceHash} → ${opts.out}`,
    );
    for (const w of file.footer.warnings) console.log(w);
  }
  return 0;
}

export interface RunReplayOptions {
  json?: boolean;
}

/**
 * `vcs run replay <dir> <file>` (P6.2.1): áp lại journal, so hash.
 * Exit 0 trùng (hoặc best-effort controller ngoài), 2 lệch hash tất
 * định/không khớp dự án/artifact hỏng, 3 sai tham số/thiếu file.
 */
export async function runReplayCommand(
  dir: string | undefined,
  file: string | undefined,
  opts?: RunReplayOptions,
): Promise<number> {
  if (dir === undefined || dir === '' || !(await isDirectory(dir)) || file === undefined) {
    console.error('vcs run replay: dùng: vcs run replay <dir> <file.recording>');
    return 3;
  }
  let raw: Buffer;
  try {
    raw = await readFile(file);
  } catch {
    console.error(`vcs run replay: không đọc được file '${file}'`);
    return 3;
  }
  let recording;
  try {
    const text = raw[0] === 0x1f && raw[1] === 0x8b
      ? gunzipSync(raw).toString('utf8')
      : raw.toString('utf8');
    recording = parseRecording(text);
  } catch (err) {
    console.error(err instanceof RecordingFormatError ? err.message
      : `REC-E003: artifact '${file}' hỏng: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
  const loaded = await loadBundle(dir);
  if (loaded === undefined) return 2;
  const { bundle } = loaded;
  const plant = bundle.sim.getComponent('plant') as PlantEngine | undefined;
  const needPlant = (): PlantEngine => {
    if (plant === undefined) throw new Error('project không có plant');
    return plant;
  };
  const plc = () => {
    const found = bundle.controllers.find((c) => isIntrospectable(c));
    if (found === undefined || !isIntrospectable(found)) {
      throw new Error('không có controller introspectable (SoftPlc)');
    }
    return found;
  };
  const applier: JournalReplayApplier = {
    plcWrite: (ref, value) => { plc().write(ref, value); },
    force: (ref, value) => { plc().force(ref, value); },
    unforce: (ref) => { plc().unforce(ref); },
    faultInject: (request) => { needPlant().injectFault(request); },
    faultClear: (id, source) => {
      const ok = source === 'test'
        ? needPlant().clearFault(id)
        : needPlant().clearFault(id, bundle.sim.simTimeMs);
      if (!ok) throw new Error(`lỗi '${id}' không tồn tại hoặc đã clear`);
    },
    faultClearAll: () => {
      for (const f of needPlant().listFaults()) needPlant().clearFault(f.id);
    },
    faultPreset: (equipment, preset, when) => { needPlant().applyPreset(equipment, preset, when); },
    sourceSet: (equipment, spec, name) => { needPlant().setSource(equipment, spec, name); },
    manualSet: (equipment, value, name) => { needPlant().setManual(equipment, value, name); },
    cpuCommand: () => {
      throw new Error('controller ngoài: CLI replay không điều khiển cpuCommand — replay qua server');
    },
    alarmAck: (alarmId, actor, role) => {
      alarmEngineOf(bundle).ack(alarmId, actor, role as never);
    },
    alarmShelve: (alarmId, actor, role, durationMs) => {
      alarmEngineOf(bundle).shelve(alarmId, durationMs, actor, role as never);
    },
    alarmUnshelve: (alarmId, actor, role) => {
      alarmEngineOf(bundle).unshelve(alarmId, actor, role as never);
    },
  };
  try {
    const result = await replayRecording(bundle, recording, { applier });
    await stopExternals(bundle);
    if (opts?.json === true) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(
        result.status === 'matched'
          ? `replay ${result.recordingId}: hash trùng ${result.actualHash} (${String(result.totalSteps)} bước, ${String(result.eventCount)} sự kiện)`
          : `replay ${result.recordingId}: ${result.status} replay ${result.actualHash} ≠ bản ghi ${result.expectedHash}` +
            (result.deterministic ? ' (REC-E004)' : ' (best-effort REC-W003)'),
      );
      for (const w of result.warnings) console.log(w);
    }
    return result.status === 'mismatch' ? 2 : 0;
  } catch (err) {
    await stopExternals(bundle);
    console.error(err instanceof ReplayError ? err.message
      : `REC-E006: replay thất bại: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
}

export interface RunToTestOptions {
  slug?: string;
  out?: string;
  json?: boolean;
}

/**
 * `vcs run to-test <dir> <file.recording> [--slug x] [--out path]`
 * (P6.2.5 Q3): journal → tests/recorded/<slug>.test.yaml, chỉ steps +
 * cảnh báo — CLI không có expectation duyệt nên không tự khẳng định.
 * Trace sidecar `<file>.trace.gz` (nếu có) cho candidate liệt kê.
 * Exit 0 ok, 2 blocked/projectHash lệch/file đích đã có, 3 sai tham số.
 */
export async function runToTestCommand(
  dir: string | undefined,
  file: string | undefined,
  opts?: RunToTestOptions,
): Promise<number> {
  if (dir === undefined || dir === '' || !(await isDirectory(dir)) || file === undefined) {
    console.error('vcs run to-test: dùng: vcs run to-test <dir> <file.recording> [--slug x]');
    return 3;
  }
  let raw: Buffer;
  try {
    raw = await readFile(file);
  } catch {
    console.error(`vcs run to-test: không đọc được file '${file}'`);
    return 3;
  }
  let recording;
  try {
    const text = raw[0] === 0x1f && raw[1] === 0x8b
      ? gunzipSync(raw).toString('utf8')
      : raw.toString('utf8');
    recording = parseRecording(text);
  } catch (err) {
    console.error(err instanceof RecordingFormatError ? err.message
      : `REC-E003: artifact '${file}' hỏng: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
  const slug = opts?.slug ?? recording.header.id
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(slug)) {
    console.error(`vcs run to-test: slug '${slug}' không hợp lệ (a-z0-9 và dấu -)`);
    return 3;
  }
  const loaded = await loadBundle(dir);
  if (loaded === undefined) return 2;
  const { bundle } = loaded;
  const actualHash = recordingProjectHash(bundle);
  if (actualHash !== recording.header.projectHash) {
    console.error(
      `REC-E005: recording thuộc dự án '${recording.header.projectName}' ` +
      `(projectHash ${recording.header.projectHash.slice(0, 12)}…) không khớp dự án hiện tại ` +
      `(${actualHash.slice(0, 12)}…)`,
    );
    await stopExternals(bundle);
    return 2;
  }
  await stopExternals(bundle);
  // Trace sidecar tùy chọn cho candidate (không vào YAML khi chưa duyệt).
  // Chưa có sidecar là bình thường; sidecar hỏng/lệch bản ghi phải lộ
  // cảnh báo, không nuốt im lặng (gate P6.2.5). Lệch recordingId do
  // converter chặn + REC-W007 trong warnings.
  let trace;
  try {
    const traceRaw = await readFile(`${file}.trace.gz`);
    trace = parseRecordingTrace(gunzipSync(traceRaw).toString('utf8'));
  } catch (err) {
    trace = undefined;
    const code = (err as { code?: unknown }).code;
    if (code !== 'ENOENT') {
      console.error(
        `REC-W007: trace sidecar '${file}.trace.gz' không đọc được ` +
        `(${err instanceof Error ? err.message : String(err)}) — bỏ qua, không gợi ý expectation`,
      );
    }
  }
  const converted = convertRecordingToTest(recording, {
    slug,
    ...(trace !== undefined ? { trace } : {}),
    provenance: recording.header.deterministic ? 'recorded' : 'best-effort',
  });
  if (converted.blocked.length > 0) {
    for (const b of converted.blocked) console.error(`${b.code}: ${b.message}`);
    if (opts?.json === true) {
      console.log(JSON.stringify({
        slug, blocked: converted.blocked, warnings: converted.warnings,
        candidates: converted.candidates,
      }, null, 2));
    }
    return 2;
  }
  const out = opts?.out ?? join(dir, 'tests', 'recorded', `${slug}.test.yaml`);
  try {
    await stat(out);
    console.error(`vcs run to-test: file đích '${out}' đã tồn tại — không ghi đè, đổi --slug/--out`);
    return 2;
  } catch {
    // chưa có file — ghi mới
  }
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, converted.yaml, 'utf8');
  if (opts?.json === true) {
    console.log(JSON.stringify({
      slug,
      out,
      testId: converted.testId,
      warnings: converted.warnings,
      candidates: converted.candidates,
      setupSuggestions: converted.setupSuggestions,
    }, null, 2));
  } else {
    console.log(
      `to-test ${converted.testId}: ${String(converted.steps.length)} bước → ${out} ` +
      '(chưa expectation duyệt — tick trong wizard rồi preview)',
    );
    for (const w of converted.warnings) console.log(`${w.code}: ${w.message}`);
    if (converted.candidates.length > 0) {
      console.log(
        `${String(converted.candidates.length)} gợi ý expectation kèm bằng chứng ` +
        '(xem --json; không tự vào file)',
      );
    }
  }
  return 0;
}
