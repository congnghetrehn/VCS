// Regression P6.7.1 (anh Tiến 2026-12-24 21:55): Event log ngập
// comms.status nhịp tim 1s (badge 200, summary trống). Khóa hành vi:
// nhịp tim không đổi trạng thái → 0 dòng; chuyển trạng thái thật →
// đúng 1 dòng/gateway có summary; trùng liên tiếp gộp ×N, badge theo
// dòng đã gộp.
import { beforeEach, describe, expect, it } from 'vitest';
import type { EventV2 } from '@vcs/schemas';
import { applyShellEvent, resetCommsEventBaseline } from './shell-connection.js';
import { SHELL_EVENT_CAP, useShellStore } from './shell-store.js';

function commsStatus(
  gateways: Array<{
    id: string;
    state: string;
    endpoints?: string[];
    reads?: number;
    clients?: number;
  }>,
  type = 'comms.status',
): EventV2 {
  return {
    topic: 'comms',
    type,
    data: {
      gateways: gateways.map((g) => ({
        id: g.id,
        kind: 'modbus-server',
        stats: {
          state: g.state,
          clients: g.clients ?? 1,
          reads: g.reads ?? 0,
          writes: 0,
          errors: 0,
        },
        endpoints: g.endpoints ?? ['127.0.0.1:502'],
      })),
    },
  } as EventV2;
}

beforeEach(() => {
  resetCommsEventBaseline();
  useShellStore.getState().set({ events: [], commsGatewayCount: null });
});

describe('Event log — comms.status nhịp tim (P6.7.1)', () => {
  it('10 snapshot giống hệt (stats nhịp đổi) → 0 dòng Event log mới', () => {
    for (let i = 0; i < 10; i++) {
      applyShellEvent(
        commsStatus([{ id: 'mb1', state: 'running', reads: i * 100, clients: 1 + (i % 2) }]),
      );
    }
    expect(useShellStore.getState().events).toEqual([]);
    expect(useShellStore.getState().commsGatewayCount).toBe(1);
  });

  it('snapshot đầu/kết nối lại là baseline không ghi; chuyển trạng thái sau đó ghi đúng 1 dòng có summary', () => {
    applyShellEvent(commsStatus([{ id: 'mb1', state: 'running' }], 'snapshot'));
    applyShellEvent(commsStatus([{ id: 'mb1', state: 'running', reads: 500 }]));
    expect(useShellStore.getState().events).toEqual([]);

    applyShellEvent(commsStatus([{ id: 'mb1', state: 'stopped', endpoints: [] }]));
    const events = useShellStore.getState().events;
    expect(events).toHaveLength(1);
    expect(events[0]?.topic).toBe('comms');
    expect(events[0]?.summary).toContain('mb1');
    expect(events[0]?.summary).toContain('running → stopped');

    // Nhịp tim tiếp theo ở trạng thái mới không ghi thêm.
    applyShellEvent(commsStatus([{ id: 'mb1', state: 'stopped', endpoints: [], reads: 900 }]));
    expect(useShellStore.getState().events).toHaveLength(1);
  });

  it('gateway thêm/xóa và endpoint đổi đều ghi 1 dòng/gateway', () => {
    applyShellEvent(commsStatus([{ id: 'mb1', state: 'running' }], 'snapshot'));
    applyShellEvent(
      commsStatus([
        { id: 'mb1', state: 'running', endpoints: ['127.0.0.1:502', '127.0.0.1:1502'] },
        { id: 'opc1', state: 'starting', endpoints: [] },
      ]),
    );
    let events = useShellStore.getState().events;
    expect(events).toHaveLength(2);
    expect(events[0]?.summary).toContain('mb1');
    expect(events[0]?.summary).toContain('127.0.0.1:1502');
    expect(events[1]?.summary).toContain('opc1');
    expect(events[1]?.summary).toContain('starting');

    applyShellEvent(commsStatus([{ id: 'mb1', state: 'running', endpoints: ['127.0.0.1:502', '127.0.0.1:1502'] }]));
    events = useShellStore.getState().events;
    expect(events).toHaveLength(3);
    expect(events[2]?.summary).toContain('opc1');
  });
});

describe('Event log — gộp dòng trùng liên tiếp (P6.7.1)', () => {
  it('trùng liên tiếp gộp ×N + giờ gần nhất; badge (số dòng) không tăng theo nhịp', () => {
    const push = useShellStore.getState().pushEvent;
    push({ atMs: 1000, topic: 'comms', type: 'comms.log', summary: '' });
    push({ atMs: 2000, topic: 'comms', type: 'comms.log', summary: '' });
    push({ atMs: 3000, topic: 'comms', type: 'comms.log', summary: '' });
    const events = useShellStore.getState().events;
    expect(events).toHaveLength(1);
    expect(events[0]?.count).toBe(3);
    expect(events[0]?.atMs).toBe(3000);
  });

  it('không gộp dòng không liên tiếp (giữ trình tự); khác summary không gộp', () => {
    const push = useShellStore.getState().pushEvent;
    push({ atMs: 1, topic: 'jobs', type: 'job.done', summary: 'a' });
    push({ atMs: 2, topic: 'jobs', type: 'job.done', summary: 'b' });
    push({ atMs: 3, topic: 'jobs', type: 'job.done', summary: 'a' });
    const events = useShellStore.getState().events;
    expect(events).toHaveLength(3);
    expect(events.map((e) => e.summary)).toEqual(['a', 'b', 'a']);
    expect(events.every((e) => (e.count ?? 1) === 1)).toBe(true);
  });

  it('cap áp theo dòng đã gộp: 250 nhịp trùng = 1 dòng, không đẩy văng sự kiện thật', () => {
    const push = useShellStore.getState().pushEvent;
    push({ atMs: 0, topic: 'workspace', type: 'project.opened', summary: 'crusher' });
    for (let i = 0; i < 250; i++) {
      push({ atMs: i + 1, topic: 'comms', type: 'comms.log', summary: '' });
    }
    const events = useShellStore.getState().events;
    expect(events).toHaveLength(2);
    expect(events[0]?.summary).toBe('crusher');
    expect(events[1]?.count).toBe(250);
    expect(events.length).toBeLessThanOrEqual(SHELL_EVENT_CAP);
  });
});
