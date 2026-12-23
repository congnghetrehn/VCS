// Chạy một phía equivalence trên bundle tươi — @vcs/server
// (M6 §9.7, P6.3.11 Q1/Q2=A): open-loop recording ép tag I từ
// trace reference (cùng chuỗi plant→PLC, plant không phản hồi
// ngược), closed-loop replay journal với plant sống, testSet chạy
// suite thật capture trace. Chỉ controller của phía chạy; phía
// kia dừng giữ output. Bundle tươi mỗi phía, đóng adapter ngoài
// sau khi chạy.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  ExternalAdapterBase,
  modbusAdapterExtension,
  plcsimAdapterExtension,
  s7AdapterExtension,
} from '@vcs/comms';
import {
  RecordingTraceCapture,
  TagBroker,
  createSimulation,
  isIntrospectable,
  recordingProjectHash,
  replayRecordingWithTrace,
  type JournalReplayApplier,
  type SimSnapshot,
  type SimulationBundle,
} from '@vcs/kernel';
import { demoExtension } from '@vcs/kernel/demo';
import { plantExtension, defaultRegistry, type PlantEngine } from '@vcs/plant';
import { loadProject, nodeFS, type ProjectModel } from '@vcs/project';
import {
  formatDiagnostic,
  hasErrors,
  type EquivalenceSideInfo,
  type JournalEvent,
  type RecordingFile,
  type RecordingTraceFile,
} from '@vcs/schemas';
import {
  OrchestratorTestHost,
  TestRunner,
  createHostResolver,
  loadTestFile,
  syntheticTestResult,
  type ExprType,
  type TestProgram,
  type TestResult,
} from '@vcs/testing';
import { attachAlarmEngine } from './alarm-service.js';
import { loadPlcProgram, plcExtension } from './plc.js';

export interface EquivalenceSideRun {
  trace: RecordingTraceFile;
  info: EquivalenceSideInfo;
  /** Cảnh báo chạy (skipped journal plant events, replay warnings...). */
  warnings: string[];
  testSummary?: { total: number; pass: number; fail: number; error: number };
}

export interface FreshBundle {
  bundle: SimulationBundle;
  model: ProjectModel;
  controllerId: string;
  deterministic: boolean;
  dispose: () => Promise<void>;
}

function controllerDeterministic(bundle: SimulationBundle, controllerId: string): boolean {
  const c = bundle.controllers.find((x) => x.id === controllerId);
  if (c === undefined) return false;
  return c.kind === 'builtin' || c.capabilities?.deterministic === true;
}

/** Dừng mọi controller trừ phía được chọn (giữ output), start phía chọn. */
export async function isolateController(
  bundle: SimulationBundle,
  controllerId: string,
): Promise<void> {
  for (const c of bundle.controllers) {
    if (c.id === controllerId) continue;
    if (isIntrospectable(c)) {
      if (c.stopHoldOutputs !== undefined) c.stopHoldOutputs();
      else await c.stop();
    } else if (c instanceof ExternalAdapterBase) {
      await c.stop();
    }
  }
  const selected = bundle.controllers.find((c) => c.id === controllerId);
  if (selected !== undefined && isIntrospectable(selected)) selected.start();
}

/**
 * Bundle tươi từ đĩa (logic hiện tại). `plant:false` cho open-loop
 * recording (I ép từ trace reference, không phản hồi plant).
 */
export async function createEquivalenceBundle(
  dir: string,
  controllerId: string,
  opts: { plant: boolean },
): Promise<FreshBundle> {
  const model = await loadProject(nodeFS(dir));
  if (!model.config.controllers.some((c) => c.id === controllerId)) {
    throw new Error(`controller '${controllerId}' không khai trong vcs.project.yaml`);
  }
  const plc = await loadPlcProgram(dir, model.catalog.all());
  if (plc !== null && hasErrors(plc.diagnostics)) {
    throw new Error(
      `không nạp được chương trình PLC: ${plc.diagnostics.map((d) => formatDiagnostic(d)).join('; ')}`,
    );
  }
  const bundle = await createSimulation(model, {
    extensions: [
      demoExtension,
      ...(opts.plant ? [plantExtension()] : []),
      modbusAdapterExtension({ projectDir: dir }),
      plcsimAdapterExtension(),
      s7AdapterExtension({ projectDir: dir }),
      ...(plc !== null ? [plcExtension(plc.program)] : []),
    ],
    errorPolicy: 'isolate',
  });
  // Alarm engine như phiên live (attachAlarmEngine, P6.4.2 @ALM).
  await attachAlarmEngine(bundle, dir, model.catalog.all(), model.plant ?? []);
  await isolateController(bundle, controllerId);
  return {
    bundle,
    model,
    controllerId,
    deterministic: controllerDeterministic(bundle, controllerId),
    dispose: async () => {
      for (const c of bundle.controllers) {
        if (c instanceof ExternalAdapterBase) {
          try {
            await c.stop();
          } catch {
            // Đóng adapter lỗi phụ không che kết quả chạy.
          }
        }
      }
    },
  };
}

function plantOf(bundle: SimulationBundle): PlantEngine | undefined {
  return bundle.sim.getComponent('plant') as PlantEngine | undefined;
}

/** Applier journal cho bundle tươi: plant trực tiếp + PLC phía chọn. */
export function equivalenceApplier(fresh: FreshBundle): JournalReplayApplier {
  const { bundle, controllerId } = fresh;
  const plc = () => {
    const found = bundle.controllers.find((c) => c.id === controllerId);
    if (found === undefined || !isIntrospectable(found)) {
      throw new Error(`controller '${controllerId}' không introspectable cho plc.write/force`);
    }
    return found;
  };
  const plant = (): PlantEngine => {
    const engine = plantOf(bundle);
    if (engine === undefined) throw new Error('dự án không có plant cho sự kiện fault/source/manual');
    return engine;
  };
  return {
    plcWrite: (ref, value) => {
      plc().write(ref, value);
    },
    force: (ref, value) => {
      plc().force(ref, value);
    },
    unforce: (ref) => {
      plc().unforce(ref);
    },
    faultInject: (request) => {
      plant().injectFault(request);
    },
    faultClear: (id, source) => {
      const engine = plant();
      const cleared =
        source === 'test' ? engine.clearFault(id) : engine.clearFault(id, bundle.sim.simTimeMs);
      if (!cleared) throw new Error(`fault.clear: lỗi '${id}' không tồn tại hoặc đã clear`);
    },
    faultClearAll: () => {
      const engine = plant();
      for (const f of engine.listFaults()) {
        if (f.state !== 'cleared') engine.clearFault(f.id, bundle.sim.simTimeMs);
      }
    },
    faultPreset: (equipment, preset, when) => {
      plant().applyPreset(equipment, preset, when);
    },
    sourceSet: (equipment, spec, name) => {
      plant().setSource(equipment, spec, name);
    },
    manualSet: (equipment, value, name) => {
      plant().setManual(equipment, value, name);
    },
    cpuCommand: async (controller, action) => {
      if (controller !== undefined && controller !== controllerId) return;
      const found = bundle.controllers.find((c) => c.id === controllerId);
      if (found !== undefined && isIntrospectable(found)) {
        if (action === 'run') found.start();
        else if (action === 'stop') await found.stop();
        else {
          await found.reset();
          found.start();
        }
        return;
      }
      throw new Error(
        `controller.runstop '${controller ?? controllerId}': adapter ngoài không điều khiển CPU qua equivalence`,
      );
    },
    setTimeScale: () => undefined,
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
}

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
    throw new Error('bundle equivalence không có alarm engine cho journal alarm.*');
  }
  return comp as ReturnType<typeof alarmEngineOf>;
}

function sideInfo(
  fresh: FreshBundle,
  trace: RecordingTraceFile,
  provenance: string,
  status?: string,
): EquivalenceSideInfo {
  return {
    label: fresh.controllerId,
    kind: 'controller',
    provenance,
    deterministic: fresh.deterministic,
    ...(status !== undefined ? { status } : {}),
    stepMs: trace.header.stepMs,
    totalSteps: trace.header.totalSteps,
    coverage: trace.header.coverage,
  };
}

/**
 * Open-loop recording: khôi phục snapshot (lọc component theo
 * bundle không plant), ép tag I từ trace reference từng bước,
 * áp sự kiện journal không-plant (plc.write/force/runstop/reset/
 * tag.write ngoài vùng I), capture trace phía. Sự kiện plant
 * (fault/source/manual) đã phản ánh trong trace I nên bỏ qua có
 * đếm cảnh báo — không áp hai lần.
 */
export async function runOpenLoopRecordingSide(
  dir: string,
  controllerId: string,
  recording: RecordingFile,
  referenceTrace: RecordingTraceFile,
  opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<EquivalenceSideRun> {
  const fresh = await createEquivalenceBundle(dir, controllerId, { plant: false });
  try {
    const { bundle } = fresh;
    const actualHash = recordingProjectHash(bundle);
    if (actualHash !== recording.header.projectHash) {
      throw new Error(
        `REC-E005: bản ghi '${recording.header.id}' projectHash ${recording.header.projectHash.slice(0, 12)}… không khớp dự án hiện tại ${actualHash.slice(0, 12)}… (tag/controller/stepMs đã đổi)`,
      );
    }
    if (recording.header.stepMs !== bundle.sim.stepMs) {
      throw new Error(
        `REC-E005: stepMs bản ghi ${String(recording.header.stepMs)} khác dự án ${String(bundle.sim.stepMs)}`,
      );
    }
    // Snapshot lọc component: bundle open-loop không có plant.
    const snapshot = recording.header.snapshot as SimSnapshot;
    const known = new Set(bundle.sim.components().map((c) => c.id));
    const filtered: SimSnapshot = {
      ...snapshot,
      components: Object.fromEntries(
        Object.entries(snapshot.components).filter(([id]) => known.has(id)),
      ),
      faulted: snapshot.faulted.filter((id) => known.has(id)),
    };
    if (bundle.sim.pendingCount > 0) {
      bundle.sim.applyInbox();
      bundle.tags.flush();
    }
    bundle.sim.restoreAll(filtered);
    await isolateController(bundle, controllerId);

    // Giá trị I reference theo offset (ZOH trên điểm đổi trace).
    const catalog = bundle.project.catalog.all();
    const inputTags = catalog.filter((t) => t.area === 'I').map((t) => t.name);
    const refByTag = new Map<string, Array<{ offset: number; value: boolean | number }>>();
    for (const name of inputTags) refByTag.set(name, []);
    for (const p of referenceTrace.points) {
      refByTag.get(p.tag)?.push({ offset: p.offset, value: p.value });
    }
    const refValueAt = (tag: string, offset: number): boolean | number | undefined => {
      const points = refByTag.get(tag) ?? [];
      let found: boolean | number | undefined;
      for (const p of points) {
        if (p.offset <= offset) found = p.value;
        else break;
      }
      return found;
    };

    const applier = equivalenceApplier(fresh);
    const broker = new TagBroker(bundle, { now: () => 0 });
    broker.attach({
      post: (cmd) => {
        bundle.sim.post(cmd);
      },
      applyIfIdle: () => undefined,
      isRunning: () => true,
    });
    let currentOffset = 0;
    const capture = new RecordingTraceCapture(bundle.tags, catalog, () => currentOffset, {
      recordingId: recording.header.id,
      provenance: 'derived-replay',
      deterministic: fresh.deterministic && recording.header.deterministic,
      stepMs: recording.header.stepMs,
      startSimTimeMs: recording.header.startSimTimeMs,
    });
    capture.begin();
    const warnings: string[] = [];
    let skippedPlantEvents = 0;
    const total = recording.footer.totalSteps;
    const events = recording.events;
    let cursor = 0;
    const applyEvent = async (event: JournalEvent): Promise<void> => {
      switch (event.kind) {
        case 'tag.write': {
          // Tag I đã ép từ trace reference; chỉ áp tag ngoài vùng I.
          const def = catalog.find((t) => t.name === event.name);
          if (def?.area === 'I') return;
          const source = event.source === 'gateway' ? 'gateway' : 'hmi';
          const result = broker.write(event.name, event.value, source);
          if (!result.ok) throw new Error(result.message);
          if (event.applied === 'immediate') {
            bundle.sim.applyInbox();
            bundle.tags.flush();
          }
          return;
        }
        case 'plc.write':
          await applier.plcWrite(event.ref, event.value);
          return;
        case 'force':
          await applier.force(event.ref, event.value);
          return;
        case 'unforce':
          await applier.unforce(event.ref);
          return;
        case 'fault.inject':
        case 'fault.clear':
        case 'fault.clearAll':
        case 'fault.preset':
        case 'source.set':
        case 'manual.set':
          skippedPlantEvents += 1;
          return;
        case 'controller.runstop':
          if (event.controller === undefined || event.controller === controllerId) {
            await applier.cpuCommand(event.controller, event.action);
          }
          return;
        case 'timeScale':
          return;
        case 'alarm.ack':
          await applier.alarmAck?.(event.alarmId, event.actor, event.role);
          return;
        case 'alarm.shelve':
          await applier.alarmShelve?.(event.alarmId, event.actor, event.role, event.durationMs);
          return;
        case 'alarm.unshelve':
          await applier.alarmUnshelve?.(event.alarmId, event.actor, event.role);
          return;
        case 'reset':
          await bundle.sim.resetAllAsync();
          await isolateController(bundle, controllerId);
          return;
        case 'snapshot.restore': {
          const snap = event.snapshot as SimSnapshot;
          bundle.sim.restoreAll({
            ...snap,
            components: Object.fromEntries(
              Object.entries(snap.components).filter(([id]) => known.has(id)),
            ),
            faulted: snap.faulted.filter((id) => known.has(id)),
          });
          await isolateController(bundle, controllerId);
          return;
        }
      }
    };
    try {
      for (let offset = 0; offset < total; offset += 1) {
        currentOffset = offset;
        if (opts.signal?.aborted === true) {
          throw new Error(`equivalence open-loop bị hủy ở offset ${String(offset)}`);
        }
        while (cursor < events.length && (events[cursor] as JournalEvent).offset === offset) {
          await applyEvent(events[cursor] as JournalEvent);
          cursor += 1;
        }
        // Ép I từ reference trước bước: cùng chuỗi plant→PLC.
        const writes: Array<{ name: string; value: boolean | number }> = [];
        for (const name of inputTags) {
          const value = refValueAt(name, offset);
          if (value !== undefined) writes.push({ name, value });
        }
        if (writes.length > 0) {
          bundle.sim.post({
            label: 'equivalence-open-loop-inputs',
            run: ({ tags }) => {
              for (const w of writes) {
                const handle = tags.handle(w.name);
                if (handle !== undefined) tags.set(handle, w.value, 'system');
              }
            },
          });
        }
        if (bundle.sim.requiresAsync()) await bundle.sim.runStepsAsync(1);
        else bundle.sim.stepOnce();
        if (offset % 100 === 0 || offset === total - 1) opts.onProgress?.(offset + 1, total);
      }
      currentOffset = total;
      while (cursor < events.length) {
        await applyEvent(events[cursor] as JournalEvent);
        cursor += 1;
      }
      if (bundle.sim.pendingCount > 0) {
        bundle.sim.applyInbox();
        bundle.tags.flush();
      }
    } finally {
      broker.stop();
    }
    if (skippedPlantEvents > 0) {
      warnings.push(
        `open-loop: bỏ qua ${String(skippedPlantEvents)} sự kiện plant trong journal (fault/source/manual đã phản ánh trong trace I reference, không áp hai lần)`,
      );
    }
    const trace = capture.finish(total);
    return {
      trace,
      info: sideInfo(fresh, trace, 'derived-replay'),
      warnings,
    };
  } finally {
    await fresh.dispose();
  }
}

/**
 * Closed-loop recording: replay journal trên bundle có plant sống
 * (phản hồi plant theo output phía), cô lập controller, trần
 * durationMs tùy chọn. Hash lệch do logic đổi là kỳ vọng — status
 * mismatch không chặn, chỉ nhãn.
 */
export async function runClosedLoopRecordingSide(
  dir: string,
  controllerId: string,
  recording: RecordingFile,
  opts: {
    durationMs?: number;
    signal?: AbortSignal;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<EquivalenceSideRun> {
  const fresh = await createEquivalenceBundle(dir, controllerId, { plant: true });
  try {
    const until =
      opts.durationMs !== undefined
        ? Math.min(
            recording.footer.totalSteps,
            Math.ceil(opts.durationMs / recording.header.stepMs),
          )
        : undefined;
    const { result, trace, stepsReplayed } = await replayRecordingWithTrace(
      fresh.bundle,
      recording,
      {
        applier: equivalenceApplier(fresh),
        captureTrace: true,
        isolateControllerId: controllerId,
        ...(until !== undefined ? { untilOffset: until } : {}),
        ...(opts.signal !== undefined ? { signal: opts.signal } : {}),
        ...(opts.onProgress !== undefined ? { onProgress: opts.onProgress } : {}),
      },
    );
    if (trace === undefined) throw new Error('closed-loop replay không sinh trace');
    trace.header.totalSteps = stepsReplayed;
    const capped = stepsReplayed < recording.footer.totalSteps;
    return {
      trace,
      info: sideInfo(
        fresh,
        trace,
        'derived-replay',
        capped ? undefined : result.status,
      ),
      warnings: result.warnings.filter((w) => !w.startsWith('REC-E004')),
    };
  } finally {
    await fresh.dispose();
  }
}

function obsTypeOfKey(key: string): ExprType {
  if (key === 'state') return 'string';
  if (['active', 'di', 'energized', 'moving', 'running'].includes(key)) return 'bool';
  return 'number';
}

/**
 * TestSet: chạy suite thật trên bundle tươi phía chọn, capture
 * trace toàn lượt (offset = bước kể từ bắt đầu). Test FAIL không
 * chặn equivalence — trace vẫn là bằng chứng so sánh, summary ghi
 * kèm run.
 */
export async function runTestSetSide(
  dir: string,
  controllerId: string,
  input: { files: string[]; testIds: string[]; seed?: number },
  opts: {
    signal?: AbortSignal;
    onProgress?: (done: number, total: number) => void;
    runId: string;
    side: 'reference' | 'candidate';
  },
): Promise<EquivalenceSideRun> {
  const fresh = await createEquivalenceBundle(dir, controllerId, { plant: true });
  try {
    const { bundle, model } = fresh;
    const seed = input.seed ?? model.config.seed;
    model.config.seed = seed;
    const programs: TestProgram[] = [];
    const preMade: TestResult[] = [];
    for (const file of input.files) {
      const text = await readFile(join(dir, file), 'utf8');
      const loaded = loadTestFile(text, file);
      if (loaded.program === undefined) {
        for (const d of loaded.diagnostics) {
          preMade.push(
            syntheticTestResult({
              id: `load:${file}`,
              suite: 'load',
              status: 'ERROR',
              seed,
              error: { code: d.code, message: d.message },
            }),
          );
        }
        continue;
      }
      programs.push(loaded.program);
    }
    const obsTypes: Record<string, ExprType> = {};
    for (const eq of bundle.project.plant ?? []) {
      const def = defaultRegistry.get(eq.model);
      if (def === undefined) continue;
      for (const o of def.observables) obsTypes[`${eq.id}.${o.key}`] = obsTypeOfKey(o.key);
    }
    const host = new OrchestratorTestHost(bundle, {
      resolver: createHostResolver(bundle, obsTypes),
      isolateControllerId: controllerId,
    });
    const startStep = bundle.sim.stepCount;
    const capture = new RecordingTraceCapture(
      bundle.tags,
      bundle.project.catalog.all(),
      () => bundle.sim.stepCount - startStep,
      {
        recordingId: `eq-${opts.runId}-${opts.side}`,
        provenance: 'recorded',
        deterministic: fresh.deterministic,
        stepMs: bundle.sim.stepMs,
        startSimTimeMs: bundle.sim.simTimeMs,
      },
    );
    capture.begin();
    let results;
    try {
      const runner = new TestRunner({
        factory: {
          name: `equivalence:${controllerId}`,
          createHost: () => Promise.resolve(host),
          dispose: () => Promise.resolve(),
        },
        meta: {
          project: model.config.name,
          vcsVersion: '0.1.0',
          seed,
          sim: {
            stepMs: model.config.simulation.stepMs,
            plcScanMs: model.config.simulation.plcScanMs,
            timeScale: 'max',
          },
          lang: model.config.language,
        },
        ...(opts.signal !== undefined ? { signal: opts.signal } : {}),
        onProgress: (p) => {
          opts.onProgress?.(p.done, p.total);
        },
      });
      results = await runner.runSuiteAsync(
        programs,
        { testIds: input.testIds, seed },
        preMade,
      );
    } finally {
      // Capture đóng ở finish dưới; dispose chỉ gỡ subscribe khi lỗi.
    }
    const totalSteps = bundle.sim.stepCount - startStep;
    const trace = capture.finish(totalSteps);
    return {
      trace,
      info: sideInfo(fresh, trace, 'live-run'),
      warnings: [],
      testSummary: {
        total: results.summary.total,
        pass: results.summary.pass,
        fail: results.summary.fail,
        error: results.summary.error,
      },
    };
  } finally {
    await fresh.dispose();
  }
}
