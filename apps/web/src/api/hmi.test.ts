// Test client fetch HMI + helper designer — @vcs/web (P4.8, M4 §11.9).
import { describe, expect, it } from 'vitest';
import { stringifyScreen, type HmiScreen } from '@vcs/hmi';
import { HmiApiError, createHmiClient } from './hmi.js';
import {
  clearDraft,
  exportHmiScreen,
  loadDraft,
  parseHmiImport,
  saveDraft,
  type DraftStorage,
} from './hmi-designer.js';
import type { FetchFn } from './test.js';

function mockFetch(routes: Record<string, { status: number; body: unknown }>): FetchFn {
  return (url: string) => {
    const hit = routes[url];
    if (hit === undefined) {
      return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({ error: { code: 'HMI-E001', message: 'not found' } }) } as Response);
    }
    return Promise.resolve({
      ok: hit.status >= 200 && hit.status < 300,
      status: hit.status,
      json: () => Promise.resolve(hit.body),
    } as Response);
  };
}

const SCREEN: HmiScreen = {
  schemaVersion: 1,
  id: 'main',
  title: 'Chính',
  size: { w: 1280, h: 720 },
  widgets: [{ id: 'l1', type: 'lamp', x: 0, y: 0, w: 40, h: 40, on: 'RUN_FB', onColor: 'token:run', offColor: 'token:stop', shape: 'circle' }],
};

function mapStorage(): DraftStorage & { size: number } {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => { m.set(k, v); },
    removeItem: (k) => { m.delete(k); },
    get size() { return m.size; },
  };
}

describe('createHmiClient', () => {
  it('list/get/put/delete/symbols/validate đúng URL + body', async () => {
    const seen: string[] = [];
    const fetchFn: FetchFn = (url, init) => {
      const method = init?.method ?? 'GET';
      seen.push(`${method} ${url}`);
      const key = `${method} ${url}`;
      const routes: Record<string, { status: number; body: unknown }> = {
        'GET /api/hmi': { status: 200, body: { screens: [{ id: 'main', title: 'Chính', etag: 'abc' }], errors: [] } },
        'GET /api/hmi/config': { status: 200, body: { config: { schemaVersion: 1, startScreen: 'main', theme: 'dark', standard: 'isa101' }, errors: [] } },
        'GET /api/hmi/screens/main': { status: 200, body: { screen: SCREEN, etag: 'abc' } },
        'PUT /api/hmi/screens/main': { status: 200, body: { id: 'main', etag: 'abc', created: true } },
        'DELETE /api/hmi/screens/main': { status: 200, body: { ok: true, id: 'main' } },
        'GET /api/hmi/symbols': { status: 200, body: { symbols: [], errors: [] } },
        'POST /api/hmi/validate': { status: 200, body: { ok: true, diagnostics: [] } },
      };
      const hit = routes[key];
      if (hit === undefined) throw new Error(`URL lạ ${key}`);
      return Promise.resolve({ ok: true, status: hit.status, json: () => Promise.resolve(hit.body) } as Response);
    };
    const client = createHmiClient(fetchFn);
    expect(await client.listScreens()).toEqual({ screens: [{ id: 'main', title: 'Chính', etag: 'abc' }], errors: [] });
    expect(await client.getConfig()).toEqual({ config: { schemaVersion: 1, startScreen: 'main', theme: 'dark', standard: 'isa101' }, errors: [] });
    expect(await client.getScreen('main')).toEqual({ screen: SCREEN, etag: 'abc' });
    expect(await client.putScreen(SCREEN, 'abc')).toEqual({ id: 'main', etag: 'abc', created: true });
    expect(await client.deleteScreen('main')).toEqual({ ok: true, id: 'main' });
    expect(await client.listSymbols()).toEqual({ symbols: [], errors: [] });
    expect(await client.validate(SCREEN)).toEqual({ ok: true, diagnostics: [] });
    expect(seen).toEqual([
      'GET /api/hmi',
      'GET /api/hmi/config',
      'GET /api/hmi/screens/main',
      'PUT /api/hmi/screens/main',
      'DELETE /api/hmi/screens/main',
      'GET /api/hmi/symbols',
      'POST /api/hmi/validate',
    ]);
  });

  it('lỗi HTTP → HmiApiError giữ status/code/diagnostics (412, 400)', async () => {
    const client = createHmiClient(mockFetch({
      '/api/hmi/screens/main': {
        status: 412,
        body: { error: { code: 'HMI-E001', message: 'etag không khớp' }, etag: 'moi' },
      },
    }));
    const err = await client.putScreen(SCREEN, 'cu').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HmiApiError);
    if (err instanceof HmiApiError) {
      expect(err.status).toBe(412);
      expect(err.code).toBe('HMI-E001');
      expect(err.message).toBe('etag không khớp');
    }
    const client400 = createHmiClient(mockFetch({
      '/api/hmi/validate': {
        status: 400,
        body: { error: { code: 'HMI-E001', message: 'sai' }, diagnostics: [{ code: 'HMI-E002', severity: 'error', message: 'tag lạ' }] },
      },
    }));
    const err2 = await client400.validate({}).catch((e: unknown) => e);
    expect(err2).toBeInstanceOf(HmiApiError);
    if (err2 instanceof HmiApiError) {
      expect(err2.status).toBe(400);
      expect(err2.diagnostics[0]?.code).toBe('HMI-E002');
    }
  });
});

describe('draft localStorage', () => {
  it('save → load đúng; clear → null; JSON hỏng → null', () => {
    const storage = mapStorage();
    expect(loadDraft(storage, 'main')).toBeNull();
    expect(saveDraft(storage, 'main', { etag: 'e1', screen: SCREEN, savedAtWallMs: 1000 })).toBe(true);
    expect(loadDraft(storage, 'main')).toEqual({ etag: 'e1', screen: SCREEN, savedAtWallMs: 1000 });
    clearDraft(storage, 'main');
    expect(loadDraft(storage, 'main')).toBeNull();
    storage.setItem('vcs.hmi.draft.main', '{hong');
    expect(loadDraft(storage, 'main')).toBeNull();
    storage.setItem('vcs.hmi.draft.main', JSON.stringify({ etag: 'e1', screen: { id: 'x' }, savedAtWallMs: 1 }));
    expect(loadDraft(storage, 'main')).toBeNull(); // screen sai schema
  });

  it('storage ném lỗi → load null, save false, clear không ném', () => {
    const bad: DraftStorage = {
      getItem: () => { throw new Error('no storage'); },
      setItem: () => { throw new Error('no storage'); },
      removeItem: () => { throw new Error('no storage'); },
    };
    expect(loadDraft(bad, 'main')).toBeNull();
    expect(saveDraft(bad, 'main', { etag: 'e', screen: SCREEN, savedAtWallMs: 0 })).toBe(false);
    expect(() => { clearDraft(bad, 'main'); }).not.toThrow();
  });
});

describe('parseHmiImport / exportHmiScreen', () => {
  it('JSON hợp lệ → ok; export ra JSON tất định + tên file theo id', () => {
    const text = stringifyScreen(SCREEN);
    expect(parseHmiImport(text)).toEqual({ ok: true, screen: SCREEN });
    expect(exportHmiScreen(SCREEN)).toEqual({ filename: 'main.json', text });
  });

  it('JSON hỏng → HMI-EXPORT-002; schema sai → HMI-EXPORT-003; id lệch đích → HMI-EXPORT-004', () => {
    expect(parseHmiImport('{hong')).toMatchObject({ ok: false, code: 'HMI-EXPORT-002' });
    expect(parseHmiImport('{"id":1}')).toMatchObject({ ok: false, code: 'HMI-EXPORT-003' });
    expect(parseHmiImport(stringifyScreen(SCREEN), 'other')).toMatchObject({ ok: false, code: 'HMI-EXPORT-004' });
    expect(parseHmiImport(stringifyScreen(SCREEN), 'main')).toMatchObject({ ok: true });
  });

  it('vượt 2 MB → HMI-EXPORT-001', () => {
    const big = `{"schemaVersion":1,"id":"main","title":"${'x'.repeat(2 * 1024 * 1024)}","size":{"w":1,"h":1},"widgets":[]}`;
    expect(parseHmiImport(big)).toMatchObject({ ok: false, code: 'HMI-EXPORT-001' });
  });
});
