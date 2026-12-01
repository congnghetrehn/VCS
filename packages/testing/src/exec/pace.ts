// Pacing — @vcs/testing (M3 §6.4, P3.3; AMENDMENTS A11).
// Tái dùng kernel `Pacer` (A11): logic mô phỏng KHÔNG phụ thuộc pacer
// (cùng kết quả mọi tốc độ). `TestPacer` chỉ quyết định số bước chạy mỗi
// lát; việc ngủ theo đồng hồ thật thuộc về runner (P3.4) — file này không
// chạm đồng hồ wall (đồng hồ `now` do caller tiêm vào, như Pacer của kernel).
//
// Chế độ: `max` (không ngủ; mặc định CLI) hoặc `realtime(timeScale)` (UI).
// Controller ngoài (chế độ B, M5) pacer bị khóa 1× — runner kiểm tra qua
// `ControllerAdapter.kind` và báo lỗi E040 (P3.4, không phải P3.3).

import { Pacer, type PacerOptions } from '@vcs/kernel';

export type PaceMode = { kind: 'max' } | { kind: 'realtime'; timeScale: number };

export interface TestPacerOptions {
  mode: PaceMode;
  /** Đồng hồ wall (ms) do caller tiêm — mặc định của runner là performance.now. */
  now: () => number;
  sliceBudgetMs?: number | undefined;
  maxLagMs?: number | undefined;
}

/**
 * Bộ điều nhịp cho vòng chạy của executor: `plan(simNowMs, stepMs)` trả số
 * bước nên chạy ngay trong lát này. `max` → Infinity (runner tự cắt lát
 * theo sliceBudgetMs). `realtime` → bám timeScale.
 */
export class TestPacer {
  readonly mode: PaceMode;
  readonly #pacer: Pacer;

  constructor(opts: TestPacerOptions) {
    this.mode = opts.mode;
    const timeScale = opts.mode.kind === 'max' ? 'max' : opts.mode.timeScale;
    const pacerOpts: PacerOptions = { timeScale };
    if (opts.sliceBudgetMs !== undefined) pacerOpts.sliceBudgetMs = opts.sliceBudgetMs;
    if (opts.maxLagMs !== undefined) pacerOpts.maxLagMs = opts.maxLagMs;
    this.#pacer = new Pacer(opts.now, pacerOpts);
  }

  get timeScale(): number | 'max' {
    return this.#pacer.timeScale;
  }

  setTimeScale(x: number | 'max'): void {
    this.#pacer.setTimeScale(x);
  }

  start(simNowMs: number): void {
    this.#pacer.start(simNowMs);
  }

  pause(): void {
    this.#pacer.pause();
  }

  plan(simNowMs: number, stepMs: number): { steps: number; lagging: boolean; achievedScale: number } {
    return this.#pacer.plan(simNowMs, stepMs);
  }
}
