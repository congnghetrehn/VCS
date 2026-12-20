// Test client fetch comms — @vcs/web (P4.6, M4 §10.1).
// Mock fetch: URL → canned JSON; lỗi HTTP → CommsApiError đúng message.
import { describe, expect, it } from 'vitest';
import {
  CommsApiError,
  createCommsClient,
  exportUrl,
  type CommsGatewaysWire,
} from './comms.js';
import type { FetchFn } from './test.js';

function mockFetch(routes: Record<string, { status: number; body: unknown }>): FetchFn {
  return (url: string) => {
    const hit = routes[url];
    if (hit === undefined) {
      return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({ error: { code: 'COM-E001', message: 'not found' } }) } as Response);
    }
    return Promise.resolve({
      ok: hit.status >= 200 && hit.status < 300,
      status: hit.status,
      json: () => Promise.resolve(hit.body),
    } as Response);
  };
}

const GATEWAYS: CommsGatewaysWire = {
  gateways: [
    {
      id: 'mb1',
      kind: 'modbus-server',
      state: 'running',
      stats: { state: 'running', clients: 1, reads: 10, writes: 2, errors: 0 },
      endpoints: ['tcp://127.0.0.1:1502'],
      warnings: [],
      configSummary: { kind: 'modbus-server', unitIds: [1], byteOrder: 'ABCD', controller: 'PLC1' },
    },
    {
      id: 'ua1',
      kind: 'opcua-server',
      state: 'error',
      stats: { state: 'error', clients: 0, reads: 0, writes: 0, errors: 1, lastError: 'cổng bị chiếm' },
      endpoints: ['opc.tcp://127.0.0.1:4840'],
      warnings: [{ code: 'COM-W010', severity: 'warning', message: 'cảnh báo mẫu' }],
      configSummary: {
        kind: 'opcua-server',
        policies: ['Basic256Sha256'],
        modes: ['SignAndEncrypt'],
        allowAnonymous: false,
        applicationUri: 'urn:vcs:ua1',
        controller: 'PLC1',
      },
    },
  ],
  adapters: [
    {
      id: 'ad1',
      kind: 'modbus-adapter',
      state: 'CONNECTED',
      diagnostics: { state: 'CONNECTED', scanCount: 42, lastScanSimMs: 10, faults: [] },
    },
  ],
};

describe('createCommsClient', () => {
  it('getGateways: trả đúng 2 gateway + 1 adapter', async () => {
    const client = createCommsClient(mockFetch({ '/api/v1/comms/gateways': { status: 200, body: GATEWAYS } }));
    const out = await client.getGateways();
    expect(out.gateways).toHaveLength(2);
    expect(out.adapters).toHaveLength(1);
    expect(out.gateways[1]?.stats.lastError).toBe('cổng bị chiếm');
  });

  it('start/stop: POST đúng URL, trả GatewayResult', async () => {
    const calls: string[] = [];
    const fetchFn: FetchFn = (url: string) => {
      calls.push(url);
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ id: 'mb1', ok: true }) } as Response);
    };
    const client = createCommsClient(fetchFn);
    expect(await client.stopGateway('mb1')).toEqual({ id: 'mb1', ok: true });
    expect(await client.startGateway('mb1')).toEqual({ id: 'mb1', ok: true });
    expect(calls).toEqual(['/api/v1/comms/gateways/mb1/stop', '/api/v1/comms/gateways/mb1/start']);
  });

  it('lỗi HTTP → CommsApiError với message từ server', async () => {
    const client = createCommsClient(
      mockFetch({
        '/api/v1/comms/mapping/khong-co': {
          status: 404,
          body: { error: { code: 'COM-E001', message: `không có gateway id 'khong-co'` } },
        },
      }),
    );
    await expect(client.getMapping('khong-co')).rejects.toThrow(CommsApiError);
    await expect(client.getMapping('khong-co')).rejects.toThrow(`không có gateway id 'khong-co'`);
  });

  it('getLog: query string chỉ gồm tham số đã cho', async () => {
    const seen: string[] = [];
    const fetchFn: FetchFn = (url: string) => {
      seen.push(url);
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ entries: [], dropped: 0 }) } as Response);
    };
    const client = createCommsClient(fetchFn);
    await client.getLog({ gateway: 'mb1', level: 'error' });
    await client.getLog();
    expect(seen).toEqual(['/api/v1/comms/log?gateway=mb1&level=error', '/api/v1/comms/log']);
  });

  it('updateMapping + pki + reconnect: POST đúng body', async () => {
    const seen: Array<{ url: string; body: unknown }> = [];
    const fetchFn: FetchFn = (url: string, init?: RequestInit) => {
      seen.push({ url, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) } as Response);
    };
    const client = createCommsClient(fetchFn);
    await client.updateMapping('mb1', { tag: 'PT01', table: 'input', address: 5 });
    await client.trustCertificate('ua1', 'abc.pem');
    await client.deleteCertificate('ua1', 'rejected', 'xyz.pem');
    await client.reconnectAdapter('ad1');
    expect(seen).toEqual([
      { url: '/api/v1/comms/mapping/mb1', body: { tag: 'PT01', table: 'input', address: 5 } },
      { url: '/api/v1/comms/pki/ua1/trust', body: { file: 'abc.pem' } },
      { url: '/api/v1/comms/pki/ua1/delete', body: { folder: 'rejected', file: 'xyz.pem' } },
      { url: '/api/v1/comms/adapters/ad1/reconnect', body: {} },
    ]);
  });

  it('exportUrl: encode id', () => {
    expect(exportUrl('mb1')).toBe('/api/v1/comms/export/mb1.csv');
    expect(exportUrl('a/b')).toBe('/api/v1/comms/export/a%2Fb.csv');
  });
});
