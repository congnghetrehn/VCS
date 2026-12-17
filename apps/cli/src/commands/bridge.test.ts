// Test lệnh `vcs bridge` (M5 §11.1, OQ-462 B6) — client giả tiêm vào,
// không cần Bridge Agent thật; ca nối thật tới cổng đóng → exit 2.
import { describe, expect, it, vi } from 'vitest';
import { bridgeCommand, type BridgeCliClient } from './bridge.js';

function fakeClient(calls: string[]): BridgeCliClient {
  return {
    connect: () => {
      calls.push('connect');
      return Promise.resolve();
    },
    close: () => {
      calls.push('close');
    },
    managerInfo: () =>
      Promise.resolve({ agentVersion: '1.0.0', backend: 'fake', apiVersion: '8.0' }),
    instanceList: () =>
      Promise.resolve([
        { id: 'VCS_2', state: 'running', adopted: true, scanCount: 42, virtualTimeNs: '0' },
      ]),
    instanceRun: (id) => {
      calls.push(`run:${id}`);
      return Promise.resolve();
    },
    instanceStop: (id) => {
      calls.push(`stop:${id}`);
      return Promise.resolve();
    },
    instanceReset: (id) => {
      calls.push(`reset:${id}`);
      return Promise.resolve();
    },
    instanceState: (id) =>
      Promise.resolve({ id, state: 'running', adopted: true, scanCount: 43, virtualTimeNs: '0' }),
  };
}

describe('vcs bridge (OQ-462 B6)', () => {
  it('ping/info/instances/run gọi đúng client + đóng kết nối', async () => {
    const calls: string[] = [];
    const deps = { createClient: () => fakeClient(calls) };
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      expect(await bridgeCommand('ping', {}, deps)).toBe(0);
      expect(await bridgeCommand('instances', { json: true }, deps)).toBe(0);
      expect(await bridgeCommand('run', { instance: 'VCS_2' }, deps)).toBe(0);
      expect(calls).toEqual(['connect', 'close', 'connect', 'close', 'connect', 'run:VCS_2', 'close']);
    } finally {
      log.mockRestore();
    }
  });

  it('hành động/endpoint sai, thiếu instance → exit 3', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(await bridgeCommand('bogus', {})).toBe(3);
      expect(await bridgeCommand('ping', { endpoint: 'http://x' })).toBe(3);
      expect(await bridgeCommand('stop', {})).toBe(3);
    } finally {
      err.mockRestore();
    }
  });

  it('không nối được agent → exit 2', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      // Cổng 1 trên loopback: không agent nào nghe → ECONNREFUSED.
      expect(await bridgeCommand('ping', { endpoint: 'tcp://127.0.0.1:1' })).toBe(2);
    } finally {
      err.mockRestore();
    }
  });
});
