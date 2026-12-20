// Test schema payload topic WS v2 (M6 §3.3; P6.1.1 xóa WS v1).
import { describe, expect, it } from 'vitest';
import { topicPayloadSchema } from './protocol.js';

describe('topicPayloadSchema', () => {
  const sim = {
    state: 'RUNNING',
    simTimeMs: 100,
    stepCount: 10,
    timeScale: 1,
    lagging: false,
    achievedScale: 1,
  };

  it('sim.state hợp lệ; state lạ → lỗi', () => {
    expect(topicPayloadSchema.safeParse({ type: 'sim.state', ...sim }).success).toBe(true);
    expect(
      topicPayloadSchema.safeParse({ type: 'sim.state', ...sim, state: 'FLYING' }).success,
    ).toBe(false);
  });

  it('tags.snapshot / tags.delta hợp lệ', () => {
    expect(
      topicPayloadSchema.safeParse({
        type: 'tags.snapshot',
        defs: [
          {
            name: 'BTN',
            type: 'Bool',
            area: 'I',
            address: '%I0.0',
            controller: 'PLC1',
            owner: 'free',
            writable: true,
          },
        ],
        values: [true],
        simTimeMs: 0,
      }).success,
    ).toBe(true);
    expect(
      topicPayloadSchema.safeParse({
        type: 'tags.delta',
        simTimeMs: 10,
        changes: [[0, true]],
      }).success,
    ).toBe(true);
  });

  it('diagnostics / error hợp lệ', () => {
    expect(
      topicPayloadSchema.safeParse({
        type: 'diagnostics',
        items: [{ code: 'PRJ-E003', severity: 'error', message: 'x' }],
      }).success,
    ).toBe(true);
    expect(
      topicPayloadSchema.safeParse({ type: 'error', code: 'WS-E002', message: 'busy' }).success,
    ).toBe(true);
  });

  it('test.progress (P3.8, B67) hợp lệ; trạng thái lạ → lỗi', () => {
    expect(
      topicPayloadSchema.safeParse({
        type: 'test.progress',
        jobId: 'job-1',
        done: 3,
        total: 114,
        lastId: 'CE-001',
        lastStatus: 'PASS',
      }).success,
    ).toBe(true);
    expect(
      topicPayloadSchema.safeParse({
        type: 'test.progress',
        jobId: 'job-1',
        done: 3,
        total: 114,
        lastId: 'CE-001',
        lastStatus: 'RUNNING',
      }).success,
    ).toBe(false);
    expect(
      topicPayloadSchema.safeParse({
        type: 'test.progress',
        jobId: '',
        done: 0,
        total: 0,
        lastId: '',
        lastStatus: 'PASS',
      }).success,
    ).toBe(false);
  });
});

describe('topicPayloadSchema — sim.state.locked? + comms.* (P0.8, B4)', () => {
  const sim = {
    state: 'RUNNING',
    simTimeMs: 100,
    stepCount: 10,
    timeScale: 1,
    lagging: false,
    achievedScale: 1,
  };

  const stats = {
    state: 'running',
    clients: 1,
    reads: 10,
    writes: 2,
    errors: 0,
  };

  it('sim.state thiếu locked → parse ok; locked true/false → parse ok', () => {
    expect(topicPayloadSchema.safeParse({ type: 'sim.state', ...sim }).success).toBe(true);
    expect(topicPayloadSchema.safeParse({ type: 'sim.state', ...sim, locked: true }).success).toBe(
      true,
    );
    expect(
      topicPayloadSchema.safeParse({ type: 'sim.state', ...sim, locked: false }).success,
    ).toBe(true);
  });

  it("sim.state locked: 'yes' → lỗi", () => {
    expect(
      topicPayloadSchema.safeParse({ type: 'sim.state', ...sim, locked: 'yes' }).success,
    ).toBe(false);
  });

  it('comms.status hợp lệ → parse ok', () => {
    expect(
      topicPayloadSchema.safeParse({
        type: 'comms.status',
        gateways: [
          { id: 'opc1', kind: 'opcua-server', stats, endpoints: ['opc.tcp://127.0.0.1:4840'] },
          // C7 (P5.1a): kind s7-server hợp lệ (ErrorGateway giữ chỗ).
          { id: 's7-1', kind: 's7-server', stats, endpoints: [] },
        ],
      }).success,
    ).toBe(true);
  });

  it('comms.status thiếu stats / state lạ / kind lạ → lỗi', () => {
    const gw = { id: 'opc1', kind: 'opcua-server', stats, endpoints: [] };
    expect(
      topicPayloadSchema.safeParse({
        type: 'comms.status',
        gateways: [{ id: 'opc1', kind: 'opcua-server', endpoints: [] }],
      }).success,
    ).toBe(false);
    expect(
      topicPayloadSchema.safeParse({
        type: 'comms.status',
        gateways: [{ ...gw, stats: { ...stats, state: 'flying' } }],
      }).success,
    ).toBe(false);
    expect(
      topicPayloadSchema.safeParse({
        type: 'comms.status',
        // C7 (P5.1a): 's7-server' giờ là kind hợp lệ nên ví dụ kind lạ
        // phải là kind không tồn tại ('ftp-server').
        gateways: [{ ...gw, kind: 'ftp-server' }],
      }).success,
    ).toBe(false);
  });

  it('comms.log 0 entry + 1 entry đủ trường → parse ok', () => {
    expect(topicPayloadSchema.safeParse({ type: 'comms.log', entries: [] }).success).toBe(true);
    expect(
      topicPayloadSchema.safeParse({
        type: 'comms.log',
        entries: [
          {
            tWallMs: 1000,
            gateway: 'opc1',
            level: 'info',
            kind: 'session',
            summary: 'client connected',
          },
        ],
      }).success,
    ).toBe(true);
  });

  it('comms.log kind lạ / thiếu summary → lỗi', () => {
    const entry = {
      tWallMs: 1000,
      gateway: 'opc1',
      level: 'info',
      kind: 'session',
      summary: 'ok',
    };
    expect(
      topicPayloadSchema.safeParse({
        type: 'comms.log',
        entries: [{ ...entry, kind: 'weird' }],
      }).success,
    ).toBe(false);
    expect(
      topicPayloadSchema.safeParse({
        type: 'comms.log',
        entries: [{ tWallMs: 1000, gateway: 'opc1', level: 'info', kind: 'session' }],
      }).success,
    ).toBe(false);
  });

  it('comms.log level lạ → lỗi (enum debug|info|warn|error, OQ-411)', () => {
    const entry = {
      tWallMs: 1000,
      gateway: 'opc1',
      level: 'info',
      kind: 'session',
      summary: 'ok',
    };
    for (const level of ['debug', 'info', 'warn', 'error']) {
      expect(
        topicPayloadSchema.safeParse({
          type: 'comms.log',
          entries: [{ ...entry, level }],
        }).success,
      ).toBe(true);
    }
    expect(
      topicPayloadSchema.safeParse({
        type: 'comms.log',
        entries: [{ ...entry, level: 'trace' }],
      }).success,
    ).toBe(false);
  });
});
