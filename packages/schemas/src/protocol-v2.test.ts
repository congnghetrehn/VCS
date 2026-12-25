// Test protocol v2 + api schemas (M6 §3.3/§14, P6.0.2).
import { describe, expect, it } from 'vitest';
import {
  clientMessageV2Schema,
  commandV2Schema,
  eventV2Schema,
  helloV2Schema,
  resultV2Schema,
  topicSchema,
} from './protocol-v2.js';
import {
  fileWriteBodySchema,
  jobSummarySchema,
  paginationQuerySchema,
  workspaceConfigSchema,
} from './api.js';

describe('protocol v2', () => {
  it('hello {protocol:2, token?, actor?} hợp lệ; protocol 1 bị từ chối', () => {
    expect(helloV2Schema.safeParse({ type: 'hello', protocol: 2 }).success).toBe(true);
    expect(
      helloV2Schema.safeParse({ type: 'hello', protocol: 2, token: 'vcs_witness_x', actor: 'An' })
        .success,
    ).toBe(true);
    expect(helloV2Schema.safeParse({ type: 'hello', protocol: 1 }).success).toBe(false);
    expect(helloV2Schema.safeParse({ type: 'hello', protocolVersion: 2 }).success).toBe(false);
  });

  it('subscribe/unsubscribe/resync + cmd qua union client', () => {
    expect(clientMessageV2Schema.safeParse({ type: 'subscribe', topic: 'jobs' }).success).toBe(
      true,
    );
    expect(
      clientMessageV2Schema.safeParse({ type: 'subscribe', topic: 'tags:*' }).success,
    ).toBe(true);
    expect(
      clientMessageV2Schema.safeParse({ type: 'resync', topic: 'sim', sinceSeq: 41 }).success,
    ).toBe(true);
    expect(
      clientMessageV2Schema.safeParse({ cmd: 'tag.write', id: 'c1', args: { name: 'A' } }).success,
    ).toBe(true);
    expect(clientMessageV2Schema.safeParse({ type: 'sim.command', cmd: 'run' }).success).toBe(
      false,
    );
  });

  it('topic pattern mở cho phase sau, chặn khoảng trắng/chữ hoa', () => {
    for (const t of ['sim', 'tags', 'files', 'jobs', 'problems', 'comms', 'fat:s1', 'run:42', 'training:t-1', 'alarms', 'history:sub1']) {
      expect(topicSchema.safeParse(t).success, t).toBe(true);
    }
    for (const t of ['', 'Sim', 'a b', ':x', 'a:']) {
      expect(topicSchema.safeParse(t).success, t).toBe(false);
    }
  });

  it('event {topic,type,seq,data} + result ok/error Diagnostic', () => {
    expect(
      eventV2Schema.safeParse({ topic: 'jobs', type: 'job.progress', seq: 1, data: {} }).success,
    ).toBe(true);
    expect(eventV2Schema.safeParse({ topic: 'jobs', type: 'x', seq: 0, data: {} }).success).toBe(
      false,
    );
    expect(resultV2Schema.safeParse({ id: 1, ok: true, result: null }).success).toBe(true);
    expect(
      resultV2Schema.safeParse({
        id: 'c1',
        ok: false,
        error: { code: 'AUTH-E002', severity: 'error', message: 'không có quyền' },
      }).success,
    ).toBe(true);
    expect(commandV2Schema.safeParse({ cmd: '', id: 1 }).success).toBe(false);
  });
});

describe('api v1 schemas', () => {
  it('pagination mặc định + giới hạn', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ limit: 50, offset: 0 });
    expect(paginationQuerySchema.parse({ limit: '10', offset: '5' })).toEqual({
      limit: 10,
      offset: 5,
    });
    expect(paginationQuerySchema.safeParse({ limit: 201 }).success).toBe(false);
    expect(paginationQuerySchema.safeParse({ offset: -1 }).success).toBe(false);
  });

  it('file write body đúng một dạng nội dung', () => {
    expect(fileWriteBodySchema.safeParse({ content: 'x' }).success).toBe(true);
    expect(fileWriteBodySchema.safeParse({ contentBase64: 'eA==' }).success).toBe(true);
    expect(fileWriteBodySchema.safeParse({}).success).toBe(false);
    expect(fileWriteBodySchema.safeParse({ content: 'x', contentBase64: 'eA==' }).success).toBe(
      false,
    );
  });

  it('job summary + workspace config (băm scrypt, không token thô)', () => {
    expect(
      jobSummarySchema.safeParse({
        id: 'job-1',
        kind: 'test',
        lane: 'sim',
        state: 'running',
        progress: 40,
        createdAt: '2026-12-19T00:00:00.000Z',
      }).success,
    ).toBe(true);
    const hash = `scrypt$16384$8$1$${Buffer.from('salt').toString('base64')}$${Buffer.from('hash').toString('base64')}`;
    expect(
      workspaceConfigSchema.safeParse({ auth: { tokens: { witness: hash } } }).success,
    ).toBe(true);
    expect(
      workspaceConfigSchema.safeParse({
        auth: { tokens: { witness: `vcs_witness_${'a'.repeat(64)}` } },
      }).success,
    ).toBe(false);
    expect(workspaceConfigSchema.parse({})).toEqual({ schemaVersion: 1 });
  });
});
