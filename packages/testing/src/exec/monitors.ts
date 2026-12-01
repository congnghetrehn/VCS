// Monitor kỳ vọng — @vcs/testing (M3 §4, P3.3).
// Máy trạng thái thuần trên (T, giá trị biểu thức): không biết sim, không
// I/O. Executor gọi `evaluateEndOfStep(T, host)` ở afterStep; monitor đọc
// biểu thức qua host (đọc tag chậm được cache theo pha, M3 §6.2).
//
// Lỗi đọc/đánh giá (TestHostError) được ném lên executor → kỳ vọng ERROR,
// test ERROR (không FAIL). Giá trị biểu thức không phải bool → lỗi E005
// (pha compile của executor đã kiểm kiểu nên không xảy ra ở test đúng).
//
// Quyết định tier B (P3.3, xem packages/testing/AGENTS.md):
// - `never` + `until`: tại bước mà cả hai cùng đúng, `until` thắng (cửa sổ
//   kết thúc tại bước đó, không fail).
// - `stableFor` không `within`: biểu thức phải đúng ngay ở lần đánh giá đầu
//   (cuối bước arm); sai → fail ngay. `timeToMs` = resolvedAt − armedAt.
// - `ordered`: mọi sự kiện chưa ghi nhận được đánh giá mỗi bước (để bắt
//   sai thứ tự ngay khi sự kiện sau đúng trước sự kiện trước); vi phạm
//   thứ tự → fail ngay tại bước vi phạm.
// - `within` có notBefore > within: không bao giờ pass được (đúng sớm →
//   fail, không đúng → hết hạn fail) — lỗi của người viết test, fail đã đủ
//   ồn nên không có mã chẩn đoán riêng.
// - `never` + `until` mà `until` không bao giờ đúng: test chạy tới
//   maxSimTimeMs (cửa sổ nền chưa dừng) → ERROR R001.

import type { CompiledExpr } from '../expr/compile.js';
import { TestHostError, type TestHost } from './host.js';
import type { ExpectKind, ExpectationResult, ExpStatus } from './types.js';

/** Kết quả một lần đánh giá cuối bước (undefined = chưa quyết định). */
export interface MonitorOutcome {
  status: ExpStatus;
  resolvedAtMs?: number;
  timeToMs?: number;
}

export interface ExpectationMonitor {
  readonly id: string;
  readonly kind: ExpectKind;
  readonly expr: string;
  readonly message: string | undefined;
  readonly requirement: readonly string[] | undefined;
  readonly ceCell: { cause: string; effect: string } | undefined;
  readonly armedAtMs: number;
  readonly deadlineMs: number | undefined;
  /** Chặn: test chưa kết thúc khi monitor này còn chạy. */
  readonly blocking: boolean;
  /** Nền (never): không chặn test, nhưng có thể kéo dài test khi còn cửa sổ. */
  readonly background: boolean;
  /** Monitor nền còn kéo dài test tại T không (cửa sổ for/until chưa hết). */
  extendsTest(T: number): boolean;
  evaluateEndOfStep(T: number, host: TestHost): MonitorOutcome | undefined;
  finishAtEndOfTest(endMs: number, host: TestHost): MonitorOutcome;
  /** Kết quả đầy đủ từ một outcome (executor gọi khi monitor quyết định). */
  toResult(outcome: MonitorOutcome): ExpectationResult;
  /** Giá trị các ref tại lúc quyết định (bằng chứng observed). */
  observed(): { ref: string; value: unknown; atMs: number }[];
  /** Mọi biểu thức đã biên dịch monitor này đánh giá (executor commit
   * history của chúng một lần mỗi bước). */
  compiledExprs(): readonly CompiledExpr[];
}

export interface MonitorDef {
  id: string;
  kind: ExpectKind;
  /** Chuỗi biểu thức hiển thị (ordered: các sự kiện nối ' → '). */
  expr: string;
  message?: string | undefined;
  requirement?: readonly string[] | undefined;
  /** Ô C&E mà kỳ vọng này chứng minh (M3 §9.1, P3.6). */
  ceCell?: { cause: string; effect: string } | undefined;
  /** Biểu thức chính (assert/within/never/stableFor); ordered: undefined. */
  compiled?: CompiledExpr | undefined;
  /** Ordered: các biểu thức sự kiện theo thứ tự. */
  events?: readonly CompiledExpr[] | undefined;
  withinMs?: number | undefined;
  notBeforeMs?: number | undefined;
  stableForDurationMs?: number | undefined;
  stableForWithinMs?: number | undefined;
  neverForMs?: number | undefined;
  neverUntil?: CompiledExpr | undefined;
  orderedStrict?: boolean | undefined;
}

abstract class BaseMonitor implements ExpectationMonitor {
  readonly id: string;
  readonly kind: ExpectKind;
  readonly expr: string;
  readonly message: string | undefined;
  readonly requirement: readonly string[] | undefined;
  readonly ceCell: { cause: string; effect: string } | undefined;
  readonly armedAtMs: number;
  readonly blocking: boolean;
  readonly background: boolean;
  /** Biểu thức chính (undefined ở ordered — dùng events). */
  protected readonly primary: CompiledExpr | undefined;
  #observed: { ref: string; value: unknown; atMs: number }[] = [];

  constructor(def: MonitorDef, armedAtMs: number, blocking: boolean, background: boolean) {
    this.id = def.id;
    this.kind = def.kind;
    this.expr = def.expr;
    this.message = def.message;
    this.requirement = def.requirement;
    this.ceCell = def.ceCell;
    this.armedAtMs = armedAtMs;
    this.blocking = blocking;
    this.background = background;
    this.primary = def.compiled;
  }

  abstract get deadlineMs(): number | undefined;
  abstract extendsTest(T: number): boolean;
  abstract evaluateEndOfStep(T: number, host: TestHost): MonitorOutcome | undefined;
  abstract finishAtEndOfTest(endMs: number, host: TestHost): MonitorOutcome;

  observed(): { ref: string; value: unknown; atMs: number }[] {
    return [...this.#observed];
  }

  compiledExprs(): readonly CompiledExpr[] {
    return this.primary === undefined ? [] : [this.primary];
  }

  toResult(outcome: MonitorOutcome): ExpectationResult {
    const resolvedAtMs = outcome.resolvedAtMs;
    const result: ExpectationResult = {
      id: this.id,
      kind: this.kind,
      expr: this.expr,
      status: outcome.status,
      armedAtMs: this.armedAtMs,
      observed: this.observed(),
      window: [this.armedAtMs, resolvedAtMs ?? this.deadlineMs ?? this.armedAtMs],
      ...(this.message !== undefined ? { message: this.message } : {}),
      ...(resolvedAtMs !== undefined ? { resolvedAtMs } : {}),
      ...(this.deadlineMs !== undefined ? { deadlineMs: this.deadlineMs } : {}),
      ...(outcome.timeToMs !== undefined ? { timeToMs: outcome.timeToMs } : {}),
      ...(this.requirement !== undefined ? { requirement: [...this.requirement] } : {}),
      ...(this.ceCell !== undefined ? { ceCell: { ...this.ceCell } } : {}),
    };
    return result;
  }

  /** Biểu thức chính (ordered không có → lỗi lập trình, không phải dữ liệu). */
  protected compiledOrThrow(): CompiledExpr {
    if (this.primary === undefined) {
      throw new Error(`monitor '${this.id}': thiếu biểu thức đã biên dịch`);
    }
    return this.primary;
  }

  /** Đánh giá biểu thức thành bool (không bool → lỗi E005). */
  protected evalBool(compiled: CompiledExpr, T: number, host: TestHost): boolean {
    const v = host.evaluate(compiled, T);
    if (typeof v !== 'boolean') {
      throw new TestHostError({
        code: 'TS-E005',
        severity: 'error',
        message: `kỳ vọng '${this.id}': biểu thức phải là bool, đang là ${typeof v}`,
      });
    }
    return v;
  }

  /**
   * Chụp giá trị các ref tại bước T (bằng chứng observed). Đọc lại qua host
   * (tag chậm đã cache theo pha nên không tốn thêm lần đọc controller).
   * Lỗi đọc ở đây được bỏ qua (bằng chứng thiếu còn hơn làm hỏng verdict —
   * verdict đã có từ evalBool, lỗi đọc đã ném ở đó).
   */
  protected capture(T: number, host: TestHost, exprs: readonly CompiledExpr[]): void {
    const seen = new Set<string>();
    const out: { ref: string; value: unknown; atMs: number }[] = [];
    for (const compiled of exprs) {
      for (const ref of compiled.refs) {
        if (seen.has(ref.name)) continue;
        seen.add(ref.name);
        try {
          out.push({ ref: ref.name, value: host.readRef(ref), atMs: T });
        } catch {
          // bỏ qua ref đọc lỗi ở pha chụp bằng chứng
        }
      }
    }
    this.#observed = out;
  }
}

class AssertMonitor extends BaseMonitor {
  constructor(def: MonitorDef, armedAtMs: number) {
    super(def, armedAtMs, false, false);
  }

  get deadlineMs(): number | undefined {
    return undefined;
  }

  extendsTest(): boolean {
    return false;
  }

  evaluateEndOfStep(T: number, host: TestHost): MonitorOutcome | undefined {
    const compiled = this.compiledOrThrow();
    const v = this.evalBool(compiled, T, host);
    this.capture(T, host, [compiled]);
    return v
      ? { status: 'pass', resolvedAtMs: T, timeToMs: 0 }
      : { status: 'fail', resolvedAtMs: T, timeToMs: 0 };
  }

  finishAtEndOfTest(): MonitorOutcome {
    return { status: 'unresolved' };
  }
}

class WithinMonitor extends BaseMonitor {
  readonly #durationMs: number;
  readonly #notBeforeMs: number | undefined;

  constructor(def: MonitorDef, armedAtMs: number) {
    super(def, armedAtMs, true, false);
    this.#durationMs = def.withinMs ?? 0;
    this.#notBeforeMs = def.notBeforeMs;
  }

  get deadlineMs(): number | undefined {
    return this.armedAtMs + this.#durationMs;
  }

  extendsTest(): boolean {
    return false;
  }

  evaluateEndOfStep(T: number, host: TestHost): MonitorOutcome | undefined {
    const compiled = this.compiledOrThrow();
    const v = this.evalBool(compiled, T, host);
    if (v) {
      this.capture(T, host, [compiled]);
      if (this.#notBeforeMs !== undefined && T < this.armedAtMs + this.#notBeforeMs) {
        return { status: 'fail', resolvedAtMs: T };
      }
      return { status: 'pass', resolvedAtMs: T, timeToMs: T - this.armedAtMs };
    }
    if (T >= (this.deadlineMs as number)) {
      this.capture(T, host, [compiled]);
      return { status: 'fail', resolvedAtMs: T };
    }
    return undefined;
  }

  finishAtEndOfTest(endMs: number, host: TestHost): MonitorOutcome {
    const compiled = this.primary;
    if (compiled !== undefined) this.capture(endMs, host, [compiled]);
    return { status: 'fail', resolvedAtMs: endMs };
  }
}

class StableForMonitor extends BaseMonitor {
  readonly #durationMs: number;
  readonly #withinMs: number | undefined;
  #phase: 'waiting' | 'holding' = 'waiting';
  #firstTrueAt: number | undefined;

  constructor(def: MonitorDef, armedAtMs: number) {
    super(def, armedAtMs, true, false);
    this.#durationMs = def.stableForDurationMs ?? 0;
    this.#withinMs = def.stableForWithinMs;
  }

  get deadlineMs(): number | undefined {
    return this.#withinMs !== undefined ? this.armedAtMs + this.#withinMs : undefined;
  }

  extendsTest(): boolean {
    return false;
  }

  evaluateEndOfStep(T: number, host: TestHost): MonitorOutcome | undefined {
    const compiled = this.compiledOrThrow();
    const v = this.evalBool(compiled, T, host);
    if (this.#phase === 'waiting') {
      if (!v) {
        if (this.#withinMs === undefined) {
          this.capture(T, host, [compiled]);
          return { status: 'fail', resolvedAtMs: T };
        }
        if (T >= this.armedAtMs + this.#withinMs) {
          this.capture(T, host, [compiled]);
          return { status: 'fail', resolvedAtMs: T };
        }
        return undefined;
      }
      this.#phase = 'holding';
      this.#firstTrueAt = T;
    }
    // holding: biểu thức phải giữ đúng liên tục.
    if (!v) {
      this.capture(T, host, [compiled]);
      return { status: 'fail', resolvedAtMs: T };
    }
    const first = this.#firstTrueAt as number;
    if (T - first >= this.#durationMs) {
      this.capture(T, host, [compiled]);
      return { status: 'pass', resolvedAtMs: T, timeToMs: T - this.armedAtMs };
    }
    return undefined;
  }

  finishAtEndOfTest(endMs: number, host: TestHost): MonitorOutcome {
    const compiled = this.primary;
    if (compiled !== undefined) this.capture(endMs, host, [compiled]);
    return { status: 'fail', resolvedAtMs: endMs };
  }
}

class NeverMonitor extends BaseMonitor {
  readonly #forMs: number | undefined;
  readonly #until: CompiledExpr | undefined;

  constructor(def: MonitorDef, armedAtMs: number) {
    super(def, armedAtMs, false, true);
    this.#forMs = def.neverForMs;
    this.#until = def.neverUntil;
  }

  override compiledExprs(): readonly CompiledExpr[] {
    const out = [...super.compiledExprs()];
    if (this.#until !== undefined) out.push(this.#until);
    return out;
  }

  get deadlineMs(): number | undefined {
    return this.#forMs !== undefined ? this.armedAtMs + this.#forMs : undefined;
  }

  extendsTest(T: number): boolean {
    if (this.#forMs !== undefined) return T <= this.armedAtMs + this.#forMs;
    if (this.#until !== undefined) return true;
    return false;
  }

  evaluateEndOfStep(T: number, host: TestHost): MonitorOutcome | undefined {
    const compiled = this.compiledOrThrow();
    // `until` đúng → cửa sổ kết thúc tại bước này (thắng cả khi never-expr cùng đúng).
    if (this.#until !== undefined) {
      const untilValue = this.evalBool(this.#until, T, host);
      if (untilValue) {
        this.capture(T, host, [compiled]);
        return { status: 'pass', resolvedAtMs: T };
      }
    }
    const v = this.evalBool(compiled, T, host);
    if (v) {
      this.capture(T, host, [compiled]);
      return { status: 'fail', resolvedAtMs: T };
    }
    // Hết cửa sổ `for` (biên bao hàm: bước armedAt+for vẫn trong cửa sổ,
    // sai ở đó → pass tại đó) — không đợi thêm một bước.
    if (this.#forMs !== undefined && T >= this.armedAtMs + this.#forMs) {
      this.capture(T, host, [compiled]);
      return { status: 'pass', resolvedAtMs: this.armedAtMs + this.#forMs };
    }
    return undefined;
  }

  finishAtEndOfTest(endMs: number, host: TestHost): MonitorOutcome {
    const compiled = this.primary;
    if (compiled !== undefined) this.capture(endMs, host, [compiled]);
    return { status: 'pass', resolvedAtMs: endMs };
  }
}

class OrderedMonitor extends BaseMonitor {
  readonly #events: readonly CompiledExpr[];
  readonly #withinMs: number;
  readonly #strict: boolean;
  #firstTrueAt: (number | undefined)[];

  constructor(def: MonitorDef, armedAtMs: number) {
    super(def, armedAtMs, true, false);
    this.#events = def.events ?? [];
    this.#withinMs = def.withinMs ?? 0;
    this.#strict = def.orderedStrict ?? false;
    this.#firstTrueAt = this.#events.map(() => undefined);
  }

  get deadlineMs(): number | undefined {
    return this.armedAtMs + this.#withinMs;
  }

  override compiledExprs(): readonly CompiledExpr[] {
    return [...this.#events];
  }

  extendsTest(): boolean {
    return false;
  }

  evaluateEndOfStep(T: number, host: TestHost): MonitorOutcome | undefined {
    for (let i = 0; i < this.#events.length; i += 1) {
      if (this.#firstTrueAt[i] !== undefined) continue;
      const ev = this.#events[i] as CompiledExpr;
      if (this.evalBool(ev, T, host)) this.#firstTrueAt[i] = T;
    }
    for (let i = 0; i < this.#firstTrueAt.length; i += 1) {
      for (let j = i + 1; j < this.#firstTrueAt.length; j += 1) {
        const ti = this.#firstTrueAt[i];
        const tj = this.#firstTrueAt[j];
        if (ti === undefined || tj === undefined) continue;
        const ok = this.#strict ? ti < tj : ti <= tj;
        if (!ok) {
          this.capture(T, host, this.#events);
          return { status: 'fail', resolvedAtMs: T };
        }
      }
    }
    if (this.#firstTrueAt.every((t) => t !== undefined)) {
      this.capture(T, host, this.#events);
      return { status: 'pass', resolvedAtMs: T, timeToMs: T - this.armedAtMs };
    }
    if (T >= (this.deadlineMs as number)) {
      this.capture(T, host, this.#events);
      return { status: 'fail', resolvedAtMs: T };
    }
    return undefined;
  }

  finishAtEndOfTest(endMs: number, host: TestHost): MonitorOutcome {
    this.capture(endMs, host, this.#events);
    return { status: 'fail', resolvedAtMs: endMs };
  }
}

/** Dựng monitor từ định nghĩa đã biên dịch (executor biên dịch trước). */
export function createMonitor(def: MonitorDef, armedAtMs: number): ExpectationMonitor {
  switch (def.kind) {
    case 'assert':
      return new AssertMonitor(def, armedAtMs);
    case 'within':
      return new WithinMonitor(def, armedAtMs);
    case 'stableFor':
      return new StableForMonitor(def, armedAtMs);
    case 'never':
      return new NeverMonitor(def, armedAtMs);
    case 'ordered':
      return new OrderedMonitor(def, armedAtMs);
  }
}
