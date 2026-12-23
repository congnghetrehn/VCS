// Replay journal — @vcs/kernel (M6 §8.3, P6.2.1 Q2/Q3).
// Khôi phục snapshot gốc rồi áp lại từng sự kiện đúng offset bước và so
// TraceHasher với footer. SoftPlc/lockstep (deterministic): lệch hash là
// REC-E004, không ✔ giả. Controller ngoài không tất định: best-effort +
// REC-W001/W003. Phần áp fault/source/manual/plc.write/force nằm ngoài
// kernel (plant/runtime-iec) nên tiêm qua JournalReplayApplier.

import {
  REC_CATALOG,
  diag,
  type Diagnostic,
  type FaultRequest,
  type FaultTiming,
  type JournalEvent,
  type RecordingFile,
  type RecordingTraceFile,
  type ReplayResult,
  type SourceSpec,
  type TagValue,
} from '@vcs/schemas';
import { TagBroker } from './broker.js';
import type { SimulationBundle } from './builder.js';
import { isIntrospectable } from './component.js';
import { TraceHasher } from './hasher.js';
import { recordingProjectHash } from './recording.js';
import { RecordingTraceCapture } from './recording-trace.js';

export class ReplayError extends Error {
  readonly code: string;
  readonly diagnostic: Diagnostic;
  constructor(code: string, message: string) {
    super(`${code}: ${message}`);
    this.name = 'ReplayError';
    this.code = code;
    this.diagnostic = diag(
      code, REC_CATALOG.get(code)?.severity ?? 'error', message,
      undefined, REC_CATALOG.get(code)?.hint,
    );
  }
}

/** Áp các kind kernel không sở hữu (fault/source/manual/plc/force/cpu). */
export interface JournalReplayApplier {
  plcWrite(ref: string, value: TagValue): void | Promise<void>;
  force(ref: string, value: TagValue): void | Promise<void>;
  unforce(ref: string): void | Promise<void>;
  faultInject(request: FaultRequest): void | Promise<void>;
  faultClear(id: string, source: JournalEvent['source']): void | Promise<void>;
  faultClearAll(): void | Promise<void>;
  faultPreset(equipment: string, preset: string, when?: FaultTiming): void | Promise<void>;
  sourceSet(equipment: string, spec: SourceSpec, name?: string): void | Promise<void>;
  manualSet(equipment: string, value: number | boolean, name?: string): void | Promise<void>;
  cpuCommand(controller: string | undefined, action: 'run' | 'stop' | 'reset'): void | Promise<void>;
  setTimeScale?(scale: number | 'max'): void | Promise<void>;
  /** Ack/shelve alarm lúc ghi (P6.4.2 journal); vắng = REC-E006 ồn ào. */
  alarmAck?(alarmId: string, actor: string, role: string): void | Promise<void>;
  alarmShelve?(alarmId: string, actor: string, role: string, durationMs: number): void | Promise<void>;
  alarmUnshelve?(alarmId: string, actor: string, role: string): void | Promise<void>;
}

function unsupported(kind: string): never {
  throw new Error(`replay chưa có applier cho sự kiện '${kind}' trong môi trường này`);
}

/** Applier mặc định: mọi kind ngoài kernel đều lỗi ồn ào (REC-E006). */
export const NOOP_REPLAY_APPLIER: JournalReplayApplier = {
  plcWrite: () => unsupported('plc.write'),
  force: () => unsupported('force'),
  unforce: () => unsupported('unforce'),
  faultInject: () => unsupported('fault.inject'),
  faultClear: () => unsupported('fault.clear'),
  faultClearAll: () => unsupported('fault.clearAll'),
  faultPreset: () => unsupported('fault.preset'),
  sourceSet: () => unsupported('source.set'),
  manualSet: () => unsupported('manual.set'),
  cpuCommand: () => unsupported('controller.runstop'),
};

export interface ReplayOptions {
  applier?: JournalReplayApplier;
  signal?: AbortSignal;
  onProgress?: (stepsDone: number, totalSteps: number) => void;
  /** P6.2.5 seek: chỉ chạy tới offset này (số bước replay); mặc định toàn bộ. */
  untilOffset?: number;
  /** P6.2.5 derive-trace: capture trace trong lúc replay. */
  captureTrace?: boolean;
  /**
   * P6.3.11 equivalence: chỉ controller này chạy; controller khác
   * dừng giữ output sau restore snapshot, sự kiện runstop 'run'
   * của chúng trong journal bị bỏ (không bật lại giữa replay).
   */
  isolateControllerId?: string;
  createdAt?: string;
}

export interface ReplayWithTraceResult {
  result: ReplayResult;
  trace?: RecordingTraceFile;
  /** Số bước đã replay thật (seek một phần < totalSteps). */
  stepsReplayed: number;
}

/**
 * Replay một RecordingFile trên bundle hiện tại. Bundle bị đưa về trạng
 * thái cuối bản ghi (như chạy lại thật) — caller muốn giữ trạng thái cũ
 * thì snapshot trước. Journal phải tắt; đang ghi → REC-E001.
 */
export async function replayRecording(
  bundle: SimulationBundle,
  file: RecordingFile,
  opts: ReplayOptions = {},
): Promise<ReplayResult> {
  return (await replayRecordingWithTrace(bundle, file, opts)).result;
}

/**
 * Replay + (tùy chọn) capture trace / dừng ở untilOffset (P6.2.5 Q2).
 * Hash chỉ khẳng định matched khi replay trọn totalSteps; seek một
 * phần trả status best-effort/mismatch theo hash một phần — caller
 * seek không dùng status này làm bằng chứng.
 */
export async function replayRecordingWithTrace(
  bundle: SimulationBundle,
  file: RecordingFile,
  opts: ReplayOptions = {},
): Promise<ReplayWithTraceResult> {
  const sim = bundle.sim;
  if (sim.journal.enabled) {
    throw new ReplayError('REC-E001', 'đang ghi một bản khác — dừng ghi trước khi replay');
  }
  const { header, events, footer } = file;
  const actualHash = recordingProjectHash(bundle);
  if (actualHash !== header.projectHash) {
    throw new ReplayError(
      'REC-E005',
      `bản ghi '${header.id}' thuộc dự án '${header.projectName}' (projectHash ${header.projectHash.slice(0, 12)}…) ` +
        `không khớp dự án hiện tại (${actualHash.slice(0, 12)}…) — mở đúng dự án/định nghĩa rồi replay lại`,
    );
  }
  if (header.stepMs !== sim.stepMs) {
    throw new ReplayError(
      'REC-E005',
      `stepMs bản ghi ${String(header.stepMs)} khác stepMs dự án hiện tại ${String(sim.stepMs)}`,
    );
  }
  const applier = opts.applier ?? NOOP_REPLAY_APPLIER;
  const warnings: string[] = [];
  if (!header.deterministic) {
    warnings.push('REC-W001: bản ghi có controller ngoài không tất định — replay best-effort, hash chỉ tham khảo');
  }

  // Broker riêng cho replay: post vào inbox, không tự applyIfIdle —
  // vòng replay quyết định flush theo applied của từng sự kiện.
  const broker = new TagBroker(bundle, { now: () => 0 });
  broker.attach({
    post: (cmd) => { sim.post(cmd); },
    applyIfIdle: () => undefined,
    isRunning: () => true,
  });

  const applyEvent = async (event: JournalEvent): Promise<void> => {
    try {
      switch (event.kind) {
        case 'tag.write': {
          const source = event.source === 'gateway' ? 'gateway' : 'hmi';
          const result = broker.write(event.name, event.value, source);
          if (!result.ok) throw new Error(result.message);
          if (event.applied === 'immediate') {
            sim.applyInbox();
            bundle.tags.flush();
          }
          break;
        }
        case 'plc.write':
          await applier.plcWrite(event.ref, event.value);
          break;
        case 'force':
          await applier.force(event.ref, event.value);
          break;
        case 'unforce':
          await applier.unforce(event.ref);
          break;
        case 'fault.inject':
          await applier.faultInject(event.request);
          break;
        case 'fault.clear':
          await applier.faultClear(event.id, event.source);
          break;
        case 'fault.clearAll':
          await applier.faultClearAll();
          break;
        case 'fault.preset':
          await applier.faultPreset(event.equipment, event.preset, event.when);
          break;
        case 'source.set':
          await applier.sourceSet(event.equipment, event.spec, event.name);
          break;
        case 'manual.set':
          await applier.manualSet(event.equipment, event.value, event.name);
          break;
        case 'controller.runstop': {
          if (
            opts.isolateControllerId !== undefined &&
            event.controller !== undefined &&
            event.controller !== opts.isolateControllerId &&
            event.action !== 'stop'
          ) {
            break;
          }
          const controller = bundle.controllers.find((c) => c.id === event.controller);
          if (controller !== undefined && isIntrospectable(controller)) {
            if (event.action === 'run') controller.start();
            else if (event.action === 'stop') await controller.stop();
            else {
              await controller.reset();
              controller.start();
            }
          } else {
            await applier.cpuCommand(event.controller, event.action);
          }
          break;
        }
        case 'timeScale':
          await applier.setTimeScale?.(event.value);
          break;
        case 'alarm.ack':
          if (applier.alarmAck === undefined) unsupported('alarm.ack');
          await applier.alarmAck(event.alarmId, event.actor, event.role);
          break;
        case 'alarm.shelve':
          if (applier.alarmShelve === undefined) unsupported('alarm.shelve');
          await applier.alarmShelve(event.alarmId, event.actor, event.role, event.durationMs);
          break;
        case 'alarm.unshelve':
          if (applier.alarmUnshelve === undefined) unsupported('alarm.unshelve');
          await applier.alarmUnshelve(event.alarmId, event.actor, event.role);
          break;
        case 'reset':
          await sim.resetAllAsync();
          break;
        case 'snapshot.restore':
          sim.restoreAll(event.snapshot as Parameters<typeof sim.restoreAll>[0]);
          break;
      }
    } catch (err) {
      if (err instanceof ReplayError) throw err;
      throw new ReplayError(
        'REC-E006',
        `áp sự kiện seq ${String(event.seq)} (${event.kind}) ở offset ${String(event.offset)} thất bại: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  // Về snapshot gốc trước khi gắn hasher: flush của restore không vào hash.
  if (sim.pendingCount > 0) {
    sim.applyInbox();
    bundle.tags.flush();
  }
  sim.restoreAll(header.snapshot as Parameters<typeof sim.restoreAll>[0]);
  const hasher = new TraceHasher(bundle.tags);
  const until = Math.max(0, Math.min(opts.untilOffset ?? footer.totalSteps, footer.totalSteps));
  let currentOffset = 0;
  const traceCapture = opts.captureTrace === true
    ? new RecordingTraceCapture(
        bundle.tags,
        bundle.project.catalog.all(),
        () => currentOffset,
        {
          recordingId: header.id,
          provenance: 'derived-replay',
          deterministic: header.deterministic,
          stepMs: header.stepMs,
          startSimTimeMs: header.startSimTimeMs,
          ...(opts.createdAt !== undefined ? { createdAt: opts.createdAt } : {}),
        },
      )
    : undefined;
  traceCapture?.begin();
  if (opts.isolateControllerId !== undefined) {
    for (const c of bundle.controllers) {
      if (c.id === opts.isolateControllerId) continue;
      if (isIntrospectable(c)) {
        if (c.stopHoldOutputs !== undefined) c.stopHoldOutputs();
        else await c.stop();
      }
    }
    warnings.push(
      `EQ: replay cô lập controller '${opts.isolateControllerId}' — controller khác dừng giữ output (equivalence)`,
    );
  }
  try {
    let cursor = 0;
    for (let offset = 0; offset < until; offset += 1) {
      currentOffset = offset;
      if (opts.signal?.aborted === true) {
        throw new ReplayError('REC-E006', `replay bị hủy ở offset ${String(offset)}`);
      }
      while (cursor < events.length && (events[cursor] as JournalEvent).offset === offset) {
        await applyEvent(events[cursor] as JournalEvent);
        cursor += 1;
      }
      if (sim.requiresAsync()) await sim.runStepsAsync(1);
      else sim.stepOnce();
      if (offset % 100 === 0 || offset === until - 1) {
        opts.onProgress?.(offset + 1, until);
      }
    }
    currentOffset = until;
    if (until >= footer.totalSteps) {
      while (cursor < events.length) {
        await applyEvent(events[cursor] as JournalEvent);
        cursor += 1;
      }
    }
    // Lệnh step còn chờ sau bước cuối không có trong bản ghi hợp lệ
    // (stop đã cảnh báo REC-W004); flush để trạng thái cuối xác định.
    if (sim.pendingCount > 0) {
      sim.applyInbox();
      bundle.tags.flush();
    }
    const actualHash = hasher.hash();
    const full = until >= footer.totalSteps;
    const matched = full && actualHash === footer.traceHash;
    if (full && !matched && header.deterministic) {
      warnings.push(
        `REC-E004: hash replay ${actualHash.slice(0, 12)}… lệch hash bản ghi ${footer.traceHash.slice(0, 12)}… ` +
          'dù controller tất định — có đầu vào chưa qua journal hoặc định nghĩa đã đổi',
      );
    } else if (full && !matched) {
      warnings.push(
        `REC-W003: hash replay ${actualHash.slice(0, 12)}… lệch hash bản ghi ${footer.traceHash.slice(0, 12)}… ` +
          '(best-effort controller ngoài — không khẳng định trùng)',
      );
    }
    const result: ReplayResult = {
      recordingId: header.id,
      // Q3: 'matched' chỉ khi tất định + trùng thật + trọn bản ghi;
      // ngoài tất định/seek một phần luôn 'best-effort' — không ✔ giả.
      status: !header.deterministic || !full
        ? 'best-effort'
        : matched
          ? 'matched'
          : 'mismatch',
      deterministic: header.deterministic,
      expectedHash: footer.traceHash,
      actualHash,
      totalSteps: footer.totalSteps,
      eventCount: events.length,
      warnings,
    };
    const trace = traceCapture?.finish(footer.totalSteps, {
      expectedHash: footer.traceHash,
      actualHash,
      status: result.status,
    });
    return {
      result,
      ...(trace !== undefined ? { trace } : {}),
      stepsReplayed: until,
    };
  } finally {
    traceCapture?.dispose();
    hasher.dispose();
    broker.stop();
  }
}
