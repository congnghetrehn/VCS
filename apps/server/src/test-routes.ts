// REST chạy test + lấy kết quả + biểu đồ bằng chứng (P3.8, M3 §11.2).
// Chạy in-process qua TestJobStore (B68); một job tại một thời điểm
// (B69: job thứ hai → 409); kết quả lưu `.vcs/test-runs/<jobId>/` (B70).

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  expectationChartSvg,
  readStdMacros,
  buildReportHtml,
  validateRunResult,
  type RunResult,
  type SimulationFactory,
  type TestStatus,
} from '@vcs/testing';
import { createServerSimulationFactory } from './test-factory.js';
import { TestJobStore, type TestJobInput } from './test-jobs.js';
import type { WsHub } from './ws.js';
import type { JobService } from './jobs.js';

const runBodySchema = z.object({
  files: z.array(z.string().min(1)).min(1).max(50),
  seed: z.number().int().min(0).max(2 ** 31 - 1).optional(),
  grep: z.string().min(1).max(200).optional(),
  tag: z.string().min(1).max(100).optional(),
  failFast: z.boolean().optional(),
});

/** File test phải là đường dẫn tương đối trong project (không `..`, không tuyệt đối). */
function isSafeRelPath(p: string): boolean {
  if (p.startsWith('/') || p.startsWith('\\') || /^[A-Za-z]:/.test(p)) return false;
  const parts = p.split(/[\\/]/);
  return parts.every((seg) => seg !== '..' && seg !== '' && seg !== '.');
}

export interface TestRoutesOptions {
  hub?: WsHub;
  /** P6.0.2: test job chạy qua JobService lane sim khi có. */
  jobService?: JobService;
  /** Tạo factory cho mỗi job (mặc định nạp project từ đĩa mỗi job). */
  createFactory?: () => SimulationFactory;
}

export function registerTestRoutes(
  fastify: FastifyInstance,
  projectDir: string,
  opts: TestRoutesOptions = {},
): TestJobStore {
  const createFactory = opts.createFactory ?? (() => createServerSimulationFactory(projectDir));
  const store = new TestJobStore(
    projectDir,
    createFactory,
    (jobId, done, total, lastId, lastStatus) => {
      opts.hub?.broadcastTestProgress(jobId, done, total, lastId, lastStatus as TestStatus);
    },
    opts.jobService,
  );

  fastify.post('/api/test/run', async (request, reply) => {
    const parsed = runBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'body không hợp lệ', issues: parsed.error.issues });
    }
    const input: TestJobInput = {
      files: parsed.data.files,
      ...(parsed.data.seed !== undefined ? { seed: parsed.data.seed } : {}),
      ...(parsed.data.grep !== undefined ? { grep: parsed.data.grep } : {}),
      ...(parsed.data.tag !== undefined ? { tag: parsed.data.tag } : {}),
      ...(parsed.data.failFast !== undefined ? { failFast: parsed.data.failFast } : {}),
    };
    for (const f of input.files) {
      if (!isSafeRelPath(f)) {
        return reply.status(400).send({ error: `đường dẫn file không hợp lệ: ${f}` });
      }
    }
    if (store.running) {
      return reply
        .status(409)
        .send({ error: 'đang có job test chạy — chờ job hiện tại xong rồi chạy lại (B69)' });
    }
    const job = store.start(input);
    return reply.status(202).send({ jobId: job.id, status: job.status });
  });

  fastify.get('/api/test/jobs/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const job = store.get(id);
    if (job === undefined) return reply.status(404).send({ error: `không có job ${id}` });
    return reply.send({
      jobId: job.id,
      status: job.status,
      startedAt: job.startedAt,
      ...(job.finishedAt !== undefined ? { finishedAt: job.finishedAt } : {}),
      ...(job.error !== undefined ? { error: job.error } : {}),
      ...(job.results !== undefined ? { summary: job.results.summary } : {}),
    });
  });

  fastify.get('/api/test/results/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const job = store.get(id);
    if (job === undefined) return reply.status(404).send({ error: `không có job ${id}` });
    if (job.status === 'running') {
      return reply.status(409).send({ error: 'job chưa chạy xong', status: job.status });
    }
    if (job.status === 'error') {
      return reply.status(500).send({ error: job.error ?? 'job lỗi không rõ nguyên nhân' });
    }
    if (job.status === 'cancelled') {
      // Kết quả một phần (NOT_RUN phần còn lại) vẫn đọc được nếu đã lưu.
      if (job.results === undefined) {
        return reply.status(409).send({ error: 'job đã bị hủy', status: job.status });
      }
      return reply.send(job.results);
    }
    return reply.send(job.results);
  });

  fastify.get('/api/test/chart', async (request, reply) => {
    const { jobId, testId, expId } = request.query as {
      jobId?: string;
      testId?: string;
      expId?: string;
    };
    if (jobId === undefined || testId === undefined || expId === undefined) {
      return reply.status(400).send({ error: 'thiếu jobId/testId/expId' });
    }
    const job = store.get(jobId);
    if (job === undefined || job.results === undefined) {
      return reply.status(404).send({ error: `không có kết quả job ${jobId}` });
    }
    const test = job.results.tests.find((t) => t.id === testId);
    const exp = test?.expectations.find((e) => e.id === expId);
    if (test === undefined || exp === undefined) {
      return reply.status(404).send({ error: `không có kỳ vọng ${testId}/${expId}` });
    }
    const svg = expectationChartSvg(test, exp);
    return reply.header('content-type', 'image/svg+xml').send(svg);
  });

  fastify.get('/api/test/macros', async (_request, reply) => {
    // Tên macro là key của map (tên trần); trả tên gọi đầy đủ `std.*`
    // như trong file test (`run: { macro: std.startEquipment }`).
    // MacroDef chỉ có params/defaults/steps (không có description).
    const macros = [...readStdMacros().entries()].map(([name, m]) => ({
      name: `std.${name}`,
      params: m.params,
    }));
    return reply.send({ macros });
  });

  // --- Report (B76): build lại từ results.json đã lưu, preview serve HTML ---
  fastify.post('/api/test/report', async (request, reply) => {
    const parsed = z.object({ jobId: z.string().min(1) }).safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'body không hợp lệ', issues: parsed.error.issues });
    }
    const jobId = parsed.data.jobId;
    let results: RunResult;
    try {
      results = await readJobResults(projectDir, jobId);
    } catch {
      return reply.status(404).send({ error: `không có kết quả job ${jobId}` });
    }
    const dir = join(projectDir, '.vcs', 'test-runs', jobId);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'report.html'), buildReportHtml(results), 'utf8');
    return reply.send({ url: `/api/test/report/${jobId}` });
  });

  fastify.get('/api/test/report/:jobId', async (request, reply) => {
    const { jobId } = request.params as { jobId: string };
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(jobId)) {
      return reply.status(400).send({ error: `jobId không hợp lệ: ${jobId}` });
    }
    try {
      const html = await readFile(join(projectDir, '.vcs', 'test-runs', jobId, 'report.html'), 'utf8');
      return await reply.header('content-type', 'text/html; charset=utf-8').send(html);
    } catch {
      return reply.status(404).send({ error: `không có báo cáo job ${jobId}` });
    }
  });

  return store;
}

/** Đọc + validate results.json của một job đã lưu (dùng cho report). */
export async function readJobResults(projectDir: string, jobId: string): Promise<RunResult> {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(jobId)) {
    throw new Error(`jobId không hợp lệ: ${jobId}`);
  }
  const text = await readFile(join(projectDir, '.vcs', 'test-runs', jobId, 'results.json'), 'utf8');
  const data: unknown = JSON.parse(text);
  const checked = validateRunResult(data);
  if (!checked.ok) {
    throw new Error(`results.json không hợp lệ: ${checked.errors.join('; ')}`);
  }
  // validateRunResult đã kiểm schema — value là RunResult hợp lệ.
  return checked.value as RunResult;
}
