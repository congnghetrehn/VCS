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
  type ReplayResult,
  type SourceSpec,
  type TagValue,
} from '@vcs/schemas';
import { TagBroker } from './broker.js';
import type { SimulationBundle } from './builder.js';
import { isIntrospectable } from './component.js';
import { TraceHasher } from './hasher.js';
import { recordingProjectHash } from './recording.js';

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
  try {
    let cursor = 0;
    for (let offset = 0; offset < footer.totalSteps; offset += 1) {
      if (opts.signal?.aborted === true) {
        throw new ReplayError('REC-E006', `replay bị hủy ở offset ${String(offset)}`);
      }
      while (cursor < events.length && (events[cursor] as JournalEvent).offset === offset) {
        await applyEvent(events[cursor] as JournalEvent);
        cursor += 1;
      }
      if (sim.requiresAsync()) await sim.runStepsAsync(1);
      else sim.stepOnce();
      if (offset % 100 === 0 || offset === footer.totalSteps - 1) {
        opts.onProgress?.(offset + 1, footer.totalSteps);
      }
    }
    while (cursor < events.length) {
      await applyEvent(events[cursor] as JournalEvent);
      cursor += 1;
    }
    // Lệnh step còn chờ sau bước cuối không có trong bản ghi hợp lệ
    // (stop đã cảnh báo REC-W004); flush để trạng thái cuối xác định.
    if (sim.pendingCount > 0) {
      sim.applyInbox();
      bundle.tags.flush();
    }
    const actualHash = hasher.hash();
    const matched = actualHash === footer.traceHash;
    if (!matched && header.deterministic) {
      warnings.push(
        `REC-E004: hash replay ${actualHash.slice(0, 12)}… lệch hash bản ghi ${footer.traceHash.slice(0, 12)}… ` +
          'dù controller tất định — có đầu vào chưa qua journal hoặc định nghĩa đã đổi',
      );
    } else if (!matched) {
      warnings.push(
        `REC-W003: hash replay ${actualHash.slice(0, 12)}… lệch hash bản ghi ${footer.traceHash.slice(0, 12)}… ` +
          '(best-effort controller ngoài — không khẳng định trùng)',
      );
    }
    return {
      recordingId: header.id,
      // Q3: 'matched' chỉ khi tất định + trùng thật; ngoài tất định luôn
      // 'best-effort' kể cả hash tình cờ trùng — không ✔ giả.
      status: !header.deterministic ? 'best-effort' : matched ? 'matched' : 'mismatch',
      deterministic: header.deterministic,
      expectedHash: footer.traceHash,
      actualHash,
      totalSteps: footer.totalSteps,
      eventCount: events.length,
      warnings,
    };
  } finally {
    hasher.dispose();
    broker.stop();
  }
}
