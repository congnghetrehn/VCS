// SimComponent / ControllerAdapter — @vcs/kernel (M0 §6.6).
// Chỉ khai báo interface + hàm kiểm; cài đặt thật của ControllerIntrospection
// ở P1.4 (D3). `step()` trả `void | Promise<void>` (AMENDMENTS A1);
// `snapshot()`/`restore()` bắt buộc (A2).

import type { ControllerDef, TagDef, TagValue } from '@vcs/schemas';
import type { IoBus } from './iobus.js';

/** Kết quả một bước: đồng bộ (`void`) hoặc bất đồng bộ (`Promise<void>`). */
export type StepResult = void | Promise<void>;

/** Pha chạy trong một bước mô phỏng (§6.7) — thứ tự cố định. */
export type Phase = 'plant' | 'controllers' | 'gateways';

/** Đơn vị mô phỏng: plant, controller, gateway — chạy theo pha (§6.7). */
export interface SimComponent {
  readonly id: string;
  /**
   * True = quan sát viên ngoài trạng thái mô phỏng (vd sampler lịch
   * sử trend P6.4.4): vẫn step/reset, nhưng không vào snapshot —
   * snapshot cũ (trước khi có component này) restore được, bundle
   * tươi không có component này (equivalence) restore snapshot phiên
   * live được; restoreAll vẫn gọi restore(undefined) để nó mở trục
   * mới. Mặc định false = trạng thái sim, snapshot bắt buộc khớp tập id.
   */
  readonly transient?: boolean | undefined;
  step(simTimeMs: number, dtMs: number): StepResult;
  reset(): StepResult;
  /** JSON-serializable. */
  snapshot(): unknown;
  restore(s: unknown): void;
}

export interface ControllerConfig {
  /** id từ project.controllers[i]. */
  id: string;
  def: ControllerDef;
  stepMs: number;
  /** `def.config.scanPeriodMs ?? simulation.plcScanMs`. */
  scanPeriodMs: number;
  /** `simulation.retentiveMBytes` (OQ-467): byte M retentive từ MB0. */
  retentiveMBytes?: number;
  /** Mọi tag thuộc controller này (I/Q/M/DB), thứ tự như file. */
  tags: readonly TagDef[];
}

export interface ControllerDiagnostics {
  state: 'STOP' | 'RUN' | 'FAULT' | 'DISCONNECTED';
  scanCount: number;
  lastScanSimMs: number;
  faults: { code: string; message: string; count: number }[];
  info?: Record<string, unknown>;
}

export interface ControllerAdapter extends SimComponent {
  readonly kind: 'builtin' | 'external';
  /**
   * C1 (M5 §2 hàng 1): true = bước chạy bất đồng bộ (`step()` trả Promise),
   * caller phải dùng `stepOnceAsync`; vắng hoặc false = đồng bộ.
   */
  readonly asyncStep?: boolean;
  /**
   * C5 (M5 §2 hàng 5, AMENDMENTS C5): dải timeScale adapter cho phép.
   * Vắng = `{ min: 1, max: 1, locked: true }` (luật M4 §9: khóa 1×).
   * `locked: true` đồng nghĩa `min === max` (một điểm duy nhất).
   */
  readonly timeScale?: AdapterTimeScale;
  /**
   * C4 (M5 §2 hàng 4, §6.8): khả năng của adapter ngoài. Vắng =
   * `{ snapshot: false, deterministic: false }` (hành vi M4: trạng thái
   * PLC ngoài không khôi phục được, chạy realtime không tất định).
   */
  readonly capabilities?: AdapterCapabilities;
  init(cfg: ControllerConfig, io: IoBus): Promise<void>;
  getDiagnostics(): ControllerDiagnostics;
}

/**
 * C5 (M5 §2 hàng 5): dải timeScale một adapter ngoài khai báo.
 * `locked` = adapter yêu cầu một tỉ lệ cố định (khi đó `min === max`).
 */
export interface AdapterTimeScale {
  /** Tỉ lệ nhỏ nhất cho phép (> 0). */
  min: number;
  /** Tỉ lệ lớn nhất cho phép (≥ min). */
  max: number;
  /** true = tỉ lệ bị khóa một điểm (min === max). */
  locked: boolean;
}

/**
 * C4 (M5 §2 hàng 4, §6.8): khả năng của adapter ngoài, M3 runner và
 * SimulationService đọc để quyết định cô lập test + khóa timeScale.
 */
export interface AdapterCapabilities {
  /** true = snapshot()/restore() khôi phục được cả trạng thái PLC ngoài. */
  snapshot: boolean;
  /** true = chạy tất định (vd lockstep) — TS-E040 không áp dụng. */
  deterministic: boolean;
}

/**
 * Tùy chọn — M1 cài đặt thật; UI/test dùng để xem/ghi/force tag M/DB và
 * biến nội bộ. Ở M0 chỉ khai báo interface + hàm kiểm `isIntrospectable`.
 */
export interface ControllerIntrospection {
  read(ref: string): TagValue;
  write(ref: string, v: TagValue): void;
  force(ref: string, v: TagValue): void;
  unforce(ref: string): void;
  listForces(): { ref: string; value: TagValue }[];
  /** RUN/STOP. */
  start(): void;
  /**
   * STOP: CPU dừng. Adapter nào cần I/O mạng để dừng/teardown (vd
   * PlcsimAdapter: instanceStop + đọc output cuối + ngắt transport) được
   * trả Promise — caller đồng bộ (M3 host) cứ gọi rồi bỏ qua, caller
   * async (test, GatewayManager.reconnectAdapter) await được.
   */
  stop(): void | Promise<void>;
  /**
   * Dừng scan nhưng GIỮ nguyên output hiện tại (không zero Q) —
   * cô lập một phía equivalence (P6.3.11): controller không được
   * chọn dừng ghi output mà không phá trạng thái đầu trace.
   * Tùy chọn; vắng thì caller dùng stop() thường.
   */
  stopHoldOutputs?(): void;
  /**
   * C6 (M5 §2 hàng 6, §6.5): đăng ký ref để adapter ngoài đọc nền theo lô
   * (cache + watch set). Tùy chọn — SoftPlc không cài (đọc trực tiếp bộ
   * nhớ); adapter ngoài cài (vd PlcsimAdapter ở P5.2).
   */
  watch?(refs: readonly string[]): void;
}

export function isIntrospectable(
  c: ControllerAdapter,
): c is ControllerAdapter & ControllerIntrospection {
  const candidate = c as unknown as Partial<ControllerIntrospection>;
  return (
    typeof candidate.read === 'function' &&
    typeof candidate.write === 'function' &&
    typeof candidate.force === 'function' &&
    typeof candidate.unforce === 'function' &&
    typeof candidate.listForces === 'function' &&
    typeof candidate.start === 'function' &&
    typeof candidate.stop === 'function'
  );
}

/** C6 (M5 §6.5): true khi introspection cài `watch(refs)` (đọc nền theo lô). */
export function isWatchable(
  c: ControllerAdapter & ControllerIntrospection,
): c is ControllerAdapter & ControllerIntrospection & Required<Pick<ControllerIntrospection, 'watch'>> {
  return typeof c.watch === 'function';
}
