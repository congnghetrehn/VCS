// Test API client workspace web (P6.0.5): lỗi Diagnostic giữ mã,
// import gửi raw octet-stream, export/download đúng đường.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  WorkspaceApiError,
  deleteProject,
  fetchDashboard,
  importPackage,
  startExport,
} from './workspace.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch(handler: (url: string, init?: RequestInit) => Response): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => Promise.resolve(handler(url, init))),
  );
}

describe('workspace api client', () => {
  it('lỗi server → WorkspaceApiError giữ status + code PJ-', async () => {
    stubFetch(
      () =>
        new Response(JSON.stringify({ error: { code: 'PJ-E017', message: 'chưa archive' } }), {
          status: 409,
          headers: { 'content-type': 'application/json' },
        }),
    );
    await expect(deleteProject('a', 'a')).rejects.toMatchObject({
      status: 409,
      code: 'PJ-E017',
    });
    await expect(deleteProject('a', 'a')).rejects.toBeInstanceOf(WorkspaceApiError);
  });
  it('import gửi raw octet-stream + ?id=, không FormData', async () => {
    const seen: { url: string; init: RequestInit | undefined } = { url: '', init: undefined };
    stubFetch((url, init) => {
      seen.url = url;
      seen.init = init;
      return new Response(
        JSON.stringify({
          id: 'moi',
          name: 'Mới',
          status: 'ok',
          pinned: false,
          archived: false,
          open: false,
        }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      );
    });
    const file = new File(['zip'], 'p.zip', { type: 'application/zip' });
    const created = await importPackage('moi', file);
    expect(created.id).toBe('moi');
    expect(seen.url).toContain('/api/v1/workspace/import?id=moi');
    const headers = (seen.init?.headers ?? {}) as Record<string, string>;
    expect(headers['content-type']).toBe('application/octet-stream');
    expect(seen.init?.body).toBe(file);
  });
  it('export POST includeResults, trả PackageJob parse schema', async () => {
    stubFetch(
      () =>
        new Response(
          JSON.stringify({
            id: 'job1',
            kind: 'project.export',
            projectId: 'a',
            state: 'queued',
            progress: 0,
            includeResults: true,
            createdAt: '2026-12-19T00:00:00.000Z',
          }),
          { status: 202, headers: { 'content-type': 'application/json' } },
        ),
    );
    const job = await startExport('a', true);
    expect(job.state).toBe('queued');
    expect(job.includeResults).toBe(true);
  });
  it('dashboard response sai schema → ném lỗi, không giả dữ liệu', async () => {
    stubFetch(
      () =>
        new Response(JSON.stringify({ sai: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    );
    await expect(fetchDashboard('a')).rejects.toThrow();
  });
});
