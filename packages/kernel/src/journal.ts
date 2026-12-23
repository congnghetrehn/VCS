// InputJournal — @vcs/kernel (M6 §8.3, P6.2.1 Q2).
// Cổng ghi nhận duy nhất cho mọi đầu vào ngoài của mô phỏng: tag.write
// mọi nguồn, plc.write, force/unforce, fault.*, source.set/manual.set,
// controller.runstop, timeScale, reset, snapshot.restore. Sự kiện ghi
// LÚC ÁP DỤNG kèm bước hiệu lực (step/offset/simTimeMs) để replay áp
// lại đúng bước. Journal tắt = no-op tuyệt đối (baseline hash không đổi):
// record() chỉ kiểm một cờ, không cấp phát, không chạm TagDB.

import { REC_CATALOG } from '@vcs/schemas';
import type { JournalEvent, JournalEventInput, JournalSource } from '@vcs/schemas';

export interface JournalClock {
  step: number;
  simTimeMs: number;
}

export class JournalError extends Error {
  readonly code = 'REC-E001';
  constructor(message: string) {
    const hint = REC_CATALOG.get('REC-E001')?.hint;
    super(`REC-E001: ${message}${hint !== undefined ? ` (${hint})` : ''}`);
    this.name = 'JournalError';
  }
}

export class InputJournal {
  readonly #clock: () => JournalClock;
  #enabled = false;
  /**
   * Tap quan sát đầu vào ngoài (P6.4.7 training nối journal): nhận
   * mọi record() kể cả khi recording tắt, KHÔNG tích lũy sự kiện và
   * không đổi hành vi recording/baseline (không listener = đường cũ
   * nguyên vẹn). Host tự lọc kind + bắt lỗi listener.
   */
  #listener: ((event: JournalEvent) => void) | undefined;
  #events: JournalEvent[] = [];
  /** Bước đã chạy kể từ begin() — trục offset, không reset theo sim. */
  #stepsRun = 0;

  constructor(clock: () => JournalClock) {
    this.#clock = clock;
  }

  get enabled(): boolean {
    return this.#enabled;
  }

  /** Gắn/gỡ tap quan sát (undefined = gỡ). Một listener duy nhất. */
  setListener(listener: ((event: JournalEvent) => void) | undefined): void {
    this.#listener = listener;
  }

  get count(): number {
    return this.#events.length;
  }

  get stepsRun(): number {
    return this.#stepsRun;
  }

  /** Bản sao danh sách sự kiện hiện tại (đang ghi vẫn đọc được). */
  events(): JournalEvent[] {
    return [...this.#events];
  }

  countBySource(): Record<JournalSource, number> {
    const out: Record<JournalSource, number> = {
      hmi: 0, watch: 0, gateway: 0, test: 0, api: 0, cli: 0,
    };
    for (const e of this.#events) out[e.source] += 1;
    return out;
  }

  begin(): void {
    if (this.#enabled) {
      throw new JournalError('InputJournal.begin: đang ghi dở, không bắt đầu chồng được');
    }
    this.#events = [];
    this.#stepsRun = 0;
    this.#enabled = true;
  }

  end(): { events: JournalEvent[]; totalSteps: number } {
    if (!this.#enabled) {
      throw new JournalError('InputJournal.end: chưa bắt đầu ghi');
    }
    this.#enabled = false;
    return { events: [...this.#events], totalSteps: this.#stepsRun };
  }

  /**
   * Ghi một đầu vào ngoài lúc nó được áp dụng. Tắt → undefined, no-op.
   * Caller chỉ gọi SAU khi áp dụng thành công (lệnh thất bại không có
   * hiệu lực nên không vào journal — replay bỏ qua là đúng).
   */
  record(input: JournalEventInput): JournalEvent | undefined {
    if (!this.#enabled && this.#listener === undefined) return undefined;
    const { step, simTimeMs } = this.#clock();
    const event = {
      ...input,
      seq: this.#events.length,
      step,
      offset: this.#stepsRun,
      simTimeMs,
    };
    if (this.#enabled) this.#events.push(event);
    this.#listener?.(event);
    return this.#enabled ? event : undefined;
  }

  /** Orchestrator gọi cuối mỗi bước thành công. */
  onStep(): void {
    if (this.#enabled) this.#stepsRun += 1;
  }
}
