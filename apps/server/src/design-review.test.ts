// Test design review server (P6.1.5 commit 2): mẫu crusher thật tính
// tay đúng 7 finding DR-008 (trip chốt AF01/CR01/BC01/BC02/BC03/FN01/
// OP01, C&E không effect reset), 9 rule còn lại 0, DR-010/011 not-run;
// API vai OQ-487, accept/revoke file+audit, xuất CSV/XLSX/JSON, Problems.
import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRoleToken } from './auth.js';
import { createServer, type RunningServer } from './server.js';
import {
  DesignReviewService,
  designReviewToCsv,
  designReviewToJson,
  designReviewToXlsx,
  type DesignReviewReport,
} from './design-review-service.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const CRUSHER = join(ROOT, 'examples', 'crusher-sequence');
const servers: RunningServer[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) await s.stop();
});

async function copyCrusher(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-design-review-'));
  await cp(CRUSHER, dir, { recursive: true });
  return dir;
}

async function start() {
  const dir = await copyCrusher();
  const witness = generateRoleToken('witness');
  const instructor = generateRoleToken('instructor');
  const trainee = generateRoleToken('trainee');
  const server = await createServer(dir, {
    config: { port: 0, host: '0.0.0.0' },
    silent: true,
    auth: {
      tokenHashes: { witness: witness.hash, instructor: instructor.hash, trainee: trainee.hash },
    },
  });
  servers.push(server);
  const inject = (opts: {
    method: 'GET' | 'POST';
    url: string;
    headers?: Record<string, string>;
    payload?: Record<string, unknown>;
  }) => server.fastify.inject(opts);
  return { dir, server, inject, witness, instructor, trainee };
}

describe('DesignReviewService trên mẫu crusher thật', () => {
  it('đúng 7 finding DR-008 tính tay, 9 rule còn lại 0, DR-010/011 not-run', () => {
    const svc = new DesignReviewService(CRUSHER);
    const report = svc.report();
    expect(report.loadDiagnostics).toEqual([]);
    expect(report.summary).toMatchObject({ total: 7, open: 7, accepted: 0, errors: 0, warnings: 7 });
    expect(report.summary.byRule).toEqual({ 'DR-008': 7 });
    expect(report.findings.map((f) => f.subject.equipment).sort()).toEqual([
      'AF01', 'BC01', 'BC02', 'BC03', 'CR01', 'FN01', 'OP01',
    ]);
    const ran = report.rules.filter((r) => r.status === 'ran');
    expect(ran).toHaveLength(10);
    expect(ran.filter((r) => r.rule !== 'DR-008').every((r) => r.findings === 0)).toBe(true);
    const notRun = report.rules.filter((r) => r.status === 'not-run');
    expect(notRun.map((r) => r.rule)).toEqual(['DR-010', 'DR-011']);
    expect(report.sequenceNote).toContain('chưa chạy — M6.3');
    // Bằng chứng hàng/cột C&E thật (cell trip BC03 ở hàng 11 cột 10).
    const bc03 = report.findings.find((f) => f.subject.equipment === 'BC03');
    expect(bc03?.evidence.some((e) => e.row === 11 && e.col === 10)).toBe(true);
    expect(report.generatedFrom.ce).toMatchObject({ exists: true, causes: 20, effects: 9 });
    expect(report.generatedFrom.topology).toMatchObject({ exists: true, nodes: 13, edges: 13 });
  });

  it('accept → file tests/design-review.yaml + hết Problems; revoke → mở lại', async () => {
    const dir = await copyCrusher();
    const svc = new DesignReviewService(dir);
    const key = svc.report().findings.find((f) => f.subject.equipment === 'AF01')?.key as string;
    const accepted = svc.accept(key, 'reset bằng nút cứng, đã review', 'engineer-1', '2026-12-20T10:00:00.000Z');
    expect(accepted.finding.status).toBe('accepted');
    const text = await readFile(join(dir, 'tests', 'design-review.yaml'), 'utf8');
    expect(text).toContain('rule: DR-008');
    expect(text).toContain('equipment: AF01');
    expect(svc.report().summary).toMatchObject({ open: 6, accepted: 1 });
    expect(svc.diagnostics().filter((d) => d.code === 'DR-008')).toHaveLength(6);
    // Accept lại cùng khóa → 409.
    expect(() => svc.accept(key, 'lại', 'engineer-1', '2026-12-20T11:00:00.000Z')).toThrow(/409|đã được chấp nhận/);
    const revoked = svc.revoke(key);
    expect(revoked.removed.equipment).toBe('AF01');
    expect(svc.report().summary).toMatchObject({ open: 7, accepted: 0 });
    expect(() => svc.revoke(key)).toThrow(/không có mục chấp nhận/);
    expect(() => svc.accept('DR-008|equipment=XX', 'x', 'eng', '2026-12-20')).toThrow(/không có finding/);
  });

  it('file acceptance hỏng → loadDiagnostics lộ lỗi, accept từ chối 422 không ghi đè', async () => {
    const dir = await copyCrusher();
    await writeFile(join(dir, 'tests', 'design-review.yaml'), 'schemaVersion: 1\nacceptances:\n  - rule: DR-008\n', 'utf8');
    const svc = new DesignReviewService(dir);
    expect(svc.report().loadDiagnostics.map((d) => d.code)).toContain('PRJ-E003');
    const key = svc.report().findings[0]?.key as string;
    expect(() => svc.accept(key, 'x', 'eng', '2026-12-20')).toThrow();
    const text = await readFile(join(dir, 'tests', 'design-review.yaml'), 'utf8');
    expect(text).toContain('rule: DR-008');
    expect(text).not.toContain('note:');
  });

  it('xuất CSV/XLSX/JSON tất định, đủ 7 hàng DR-008', async () => {
    const report = new DesignReviewService(CRUSHER).report();
    const csv = designReviewToCsv(report);
    expect(csv.startsWith('\uFEFFrule,severity,status')).toBe(true);
    expect(csv.trim().split('\r\n')).toHaveLength(8); // header + 7 finding
    expect(designReviewToCsv(report)).toBe(csv);
    const json = designReviewToJson(report);
    expect(designReviewToJson(report)).toBe(json);
    const parsed = JSON.parse(json) as { summary: { total: number }; rules: unknown[] };
    expect(parsed.summary.total).toBe(7);
    expect(parsed.rules).toHaveLength(12);
    const xlsx = await designReviewToXlsx(report);
    expect(xlsx.subarray(0, 2).toString()).toBe('PK');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsx as never);
    const sheet = wb.getWorksheet('Finding');
    expect(sheet?.rowCount).toBe(8); // header + 7 finding
    expect(wb.getWorksheet('Tóm tắt')?.getCell('A1').value).toContain('Design review');
  });
});

describe('API /api/v1/data/design-review', () => {
  it('GET crusher 7 DR-008; witness/instructor xem+xuất, trainee 403, witness accept 403', async () => {
    const { inject, witness, instructor, trainee } = await start();
    const res = await inject({ method: 'GET', url: '/api/v1/data/design-review' });
    expect(res.statusCode).toBe(200);
    const report = res.json<DesignReviewReport>();
    expect(report.summary.total).toBe(7);
    expect(report.rules.filter((r) => r.status === 'not-run').map((r) => r.rule)).toEqual([
      'DR-010', 'DR-011',
    ]);
    for (const token of [witness.token, instructor.token]) {
      const view = await inject({
        method: 'GET',
        url: '/api/v1/data/design-review',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(view.statusCode).toBe(200);
      const exp = await inject({
        method: 'GET',
        url: '/api/v1/data/design-review/export?format=json',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(exp.statusCode).toBe(200);
      expect(exp.headers['content-type']).toContain('application/json');
    }
    const traineeView = await inject({
      method: 'GET',
      url: '/api/v1/data/design-review',
      headers: { authorization: `Bearer ${trainee.token}` },
    });
    expect(traineeView.statusCode).toBe(403);
    const key = report.findings[0]?.key as string;
    const witnessAccept = await inject({
      method: 'POST',
      url: '/api/v1/data/design-review/accept',
      headers: { authorization: `Bearer ${witness.token}` },
      payload: { key, note: 'witness không được accept' },
    });
    expect(witnessAccept.statusCode).toBe(403);
  });

  it('engineer accept/revoke + audit append-only + Problems hết DR-008 đã accept', async () => {
    const { dir, inject } = await start();
    const report = (await inject({ method: 'GET', url: '/api/v1/data/design-review' })).json<DesignReviewReport>();
    const key = report.findings.find((f) => f.subject.equipment === 'CR01')?.key as string;
    const accepted = await inject({
      method: 'POST',
      url: '/api/v1/data/design-review/accept',
      payload: { key, note: 'reset cứng ngoài C&E, chấp nhận tại FAT' },
    });
    expect(accepted.statusCode).toBe(200);
    expect(existsSync(join(dir, 'tests', 'design-review.yaml'))).toBe(true);
    const after = (await inject({ method: 'GET', url: '/api/v1/data/design-review' })).json<DesignReviewReport>();
    expect(after.summary).toMatchObject({ open: 6, accepted: 1 });
    const revoked = await inject({
      method: 'POST',
      url: '/api/v1/data/design-review/revoke',
      payload: { key },
    });
    expect(revoked.statusCode).toBe(200);
    const audit = await inject({ method: 'GET', url: '/api/v1/audit?limit=50' });
    const actions = audit.json<{ items: Array<{ action: string }> }>().items.map((i) => i.action);
    expect(actions).toContain('design-review.accepted');
    expect(actions).toContain('design-review.revoked');
    const exp = await inject({ method: 'GET', url: '/api/v1/data/design-review/export?format=csv' });
    expect(exp.statusCode).toBe(200);
    expect(exp.headers['content-disposition']).toContain('design-review.csv');
    const audit2 = await inject({ method: 'GET', url: '/api/v1/audit?limit=50' });
    expect(
      audit2.json<{ items: Array<{ action: string }> }>().items.map((i) => i.action),
    ).toContain('design-review.exported');
  });

  it('accept khóa lạ 404, body thiếu note 400', async () => {
    const { inject } = await start();
    const notFound = await inject({
      method: 'POST',
      url: '/api/v1/data/design-review/accept',
      payload: { key: 'DR-008|equipment=XX', note: 'x' },
    });
    expect(notFound.statusCode).toBe(404);
    const bad = await inject({
      method: 'POST',
      url: '/api/v1/data/design-review/accept',
      payload: { key: 'x' },
    });
    expect(bad.statusCode).toBe(400);
  });
});
