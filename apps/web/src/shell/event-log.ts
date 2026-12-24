// Logic thuần Event log shell — @vcs/web (P6.7.1 bổ sung 2026-12-24
// 21:55): comms.status là nhịp tim stats gateway 1 lần/s, KHÔNG phải
// sự kiện. Chỉ chuyển trạng thái thật gateway/endpoint mới thành
// dòng Event log; dòng trùng liên tiếp gộp ×N làm lưới an toàn cho
// topic nhịp cao tương lai. Chọn diff phía client thay vì đổi
// server/protocol: server vẫn phát stats cho màn Communications,
// shell chỉ quyết định cái gì đáng vào Event log của nó.

export interface ShellEvent {
  /** Wall time hiển thị (nhãn, giờ gần nhất khi gộp), không vào logic tất định. */
  atMs: number;
  topic: string;
  type: string;
  summary: string;
  /** Số lần lặp liên tiếp đã gộp vào dòng này (mặc định 1). */
  count?: number;
}

/** Trạng thái gateway đáng ghi log: state + endpoints (bỏ stats nhịp). */
export interface CommsGatewayState {
  state: string;
  endpoints: string[];
}

export type CommsStateSnapshot = ReadonlyMap<string, CommsGatewayState>;

function asRecord(data: unknown): Record<string, unknown> | null {
  return typeof data === 'object' && data !== null
    ? (data as Record<string, unknown>)
    : null;
}

/**
 * Trích trạng thái gateway từ payload comms (snapshot/comms.status).
 * Payload hỏng → null (giữ baseline cũ, không bịa chuyển trạng thái
 * "gateway biến mất" từ dữ liệu không đọc được).
 */
export function parseCommsState(data: unknown): CommsStateSnapshot | null {
  const rec = asRecord(data);
  const gateways = rec?.['gateways'];
  if (!Array.isArray(gateways)) return null;
  const out = new Map<string, CommsGatewayState>();
  for (const item of gateways) {
    const gw = asRecord(item);
    const stats = asRecord(gw?.['stats']);
    const endpoints = gw?.['endpoints'];
    if (
      gw === null ||
      typeof gw['id'] !== 'string' ||
      stats === null ||
      typeof stats['state'] !== 'string' ||
      !Array.isArray(endpoints) ||
      !endpoints.every((e) => typeof e === 'string')
    ) {
      return null;
    }
    out.set(gw['id'], {
      state: stats['state'],
      endpoints: [...endpoints].sort(),
    });
  }
  return out;
}

/**
 * Summary các chuyển trạng thái thật giữa hai snapshot comms.
 * `prev === null` (snapshot đầu/kết nối lại) là baseline: không ghi,
 * tránh spam trạng thái sẵn có; chuyển thật sau đó mới ghi.
 * Stats nhịp (reads/writes/clients/errors/startedAt/lastError) không
 * xét — chúng đổi mỗi giây mà không phải sự kiện.
 */
export function diffCommsState(
  prev: CommsStateSnapshot | null,
  next: CommsStateSnapshot,
): string[] {
  if (prev === null) return [];
  const summaries: string[] = [];
  for (const [id, gw] of next) {
    const before = prev.get(id);
    if (before === undefined) {
      summaries.push(`comms ${id}: — → ${gw.state}`);
      continue;
    }
    const added = gw.endpoints.filter((e) => !before.endpoints.includes(e));
    const removed = before.endpoints.filter((e) => !gw.endpoints.includes(e));
    const parts = [
      ...added.map((e) => `+${e}`),
      ...removed.map((e) => `−${e}`),
    ];
    if (before.state !== gw.state) {
      summaries.push(
        `comms ${id}: ${before.state} → ${gw.state}` +
          (parts.length > 0 ? `, endpoint ${parts.join(' ')}` : ''),
      );
    } else if (parts.length > 0) {
      summaries.push(`comms ${id}: ${gw.state}, endpoint ${parts.join(' ')}`);
    }
  }
  for (const [id, gw] of prev) {
    if (!next.has(id)) summaries.push(`comms ${id}: ${gw.state} → —`);
  }
  return summaries;
}

/**
 * Thêm một dòng Event log: trùng topic/type/summary với dòng cuối
 * (liên tiếp) thì gộp ×N + giờ gần nhất, không thêm dòng — badge đếm
 * dòng đã gộp và cap áp theo dòng đã gộp nên nhịp tim không đẩy
 * văng sự kiện thật. Không gộp dòng không liên tiếp (giữ trình tự).
 */
export function appendShellEvent(
  events: readonly ShellEvent[],
  event: ShellEvent,
  cap: number,
): ShellEvent[] {
  const last = events[events.length - 1];
  if (
    last !== undefined &&
    last.topic === event.topic &&
    last.type === event.type &&
    last.summary === event.summary
  ) {
    const next = [...events];
    next[next.length - 1] = {
      ...last,
      atMs: event.atMs,
      count: (last.count ?? 1) + (event.count ?? 1),
    };
    return next;
  }
  const next = [...events, event];
  if (next.length > cap) next.splice(0, next.length - cap);
  return next;
}
