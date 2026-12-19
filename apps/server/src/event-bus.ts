// EventBus nội bộ → WS v2 topics — @vcs/server (M6 §3.2/§3.3, P6.0.2).
// Phong bì {topic,type,seq,data}, seq tăng đơn điệu theo topic, ring
// 500 sự kiện/topic cho resync; quá buffer → snapshot provider theo
// topic nền (sim/tags/files/jobs/problems/comms ngay; fat/run/training/
// alarms/history phase sau đăng ký provider + publish topic riêng).

import type { EventV2 } from '@vcs/schemas';

export const EVENT_RING_SIZE = 500;

export type EventHandler = (event: EventV2) => void;
export type SnapshotProvider = (topic: string) => unknown;

export interface ResyncResult {
  /** Sự kiện thiếu theo thứ tự seq (rỗng khi snapshotRequired). */
  events: EventV2[];
  /** true khi sinceSeq cũ hơn ring — client phải lấy snapshot. */
  snapshotRequired: boolean;
  latestSeq: number;
}

interface TopicState {
  seq: number;
  ring: EventV2[];
  subscribers: Set<EventHandler>;
}

/** Topic nền trước dấu ':' (tags:* → tags, fat:s1 → fat). */
export function baseTopic(topic: string): string {
  const i = topic.indexOf(':');
  return i === -1 ? topic : topic.slice(0, i);
}

export class EventBus {
  readonly #topics = new Map<string, TopicState>();
  readonly #snapshotProviders = new Map<string, SnapshotProvider>();

  #state(topic: string): TopicState {
    let s = this.#topics.get(topic);
    if (s === undefined) {
      s = { seq: 0, ring: [], subscribers: new Set() };
      this.#topics.set(topic, s);
    }
    return s;
  }

  /** Đăng ký snapshot provider cho topic nền (vd 'sim', 'tags'). */
  setSnapshotProvider(base: string, provider: SnapshotProvider): void {
    this.#snapshotProviders.set(base, provider);
  }

  hasSnapshotProvider(topic: string): boolean {
    return this.#snapshotProviders.has(baseTopic(topic));
  }

  /** Snapshot hiện tại của topic; undefined khi chưa có provider. */
  snapshot(topic: string): unknown {
    const provider = this.#snapshotProviders.get(baseTopic(topic));
    return provider === undefined ? undefined : provider(topic);
  }

  latestSeq(topic: string): number {
    return this.#topics.get(topic)?.seq ?? 0;
  }

  publish(topic: string, type: string, data: unknown): EventV2 {
    const s = this.#state(topic);
    s.seq += 1;
    const event: EventV2 = { topic, type, seq: s.seq, data };
    s.ring.push(event);
    if (s.ring.length > EVENT_RING_SIZE) {
      s.ring.splice(0, s.ring.length - EVENT_RING_SIZE);
    }
    for (const handler of [...s.subscribers]) {
      try {
        handler(event);
      } catch {
        // Subscriber lỗi không được làm sập publisher/subscriber khác.
      }
    }
    return event;
  }

  subscribe(topic: string, handler: EventHandler): () => void {
    const s = this.#state(topic);
    s.subscribers.add(handler);
    return () => {
      s.subscribers.delete(handler);
    };
  }

  /**
   * Phát lại sự kiện seq > sinceSeq. sinceSeq >= latest → không thiếu.
   * Sự kiện thiếu đã rơi khỏi ring → snapshotRequired (WA-W001 phía WS).
   */
  resync(topic: string, sinceSeq: number): ResyncResult {
    const s = this.#topics.get(topic);
    const latestSeq = s?.seq ?? 0;
    if (s === undefined || sinceSeq >= latestSeq) {
      return { events: [], snapshotRequired: false, latestSeq };
    }
    const oldest = s.ring[0]?.seq ?? latestSeq + 1;
    if (oldest > sinceSeq + 1) {
      return { events: [], snapshotRequired: true, latestSeq };
    }
    return {
      events: s.ring.filter((e) => e.seq > sinceSeq),
      snapshotRequired: false,
      latestSeq,
    };
  }
}
