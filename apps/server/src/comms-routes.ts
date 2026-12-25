// REST comms.* — @vcs/server (M4 §10.1, P4.6).
// Gateways / mapping / export / log / pki / status qua GatewayManager.
// GET công khai (chỉ đọc, như các GET /api/v1/* khác); POST yêu cầu Origin
// hợp lệ + Bearer token khi VCS_ADMIN_TOKEN được đặt (không đặt → không
// yêu cầu token, mạng nội bộ tin cậy). Body sai → 400 COM-E001; id lạ → 404.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { GatewayManager } from '@vcs/comms';
import { isOriginAllowed } from './config.js';

export interface CommsRoutesOptions {
  manager: GatewayManager;
  adminToken?: string;
  allowedOrigins?: readonly string[];
  /** Journal đầu vào ngoài (P6.2.1): lệnh CPU qua REST là nguồn 'api'. */
  onCpuCommand?: (id: string, action: 'run' | 'stop' | 'reset') => void;
}

const mappingEditSchema = z.union([
  z.object({ tag: z.string().min(1), table: z.enum(['coil', 'discrete', 'holding', 'input']), address: z.number().int().min(0) }),
  z.object({ tag: z.string().min(1), nodeId: z.string().min(1) }),
  z.object({ tag: z.string().min(1), remove: z.literal(true) }),
]);

const cpuSchema = z.object({ action: z.enum(['run', 'stop', 'reset']) });
const verboseSchema = z.object({ gateway: z.string().min(1), on: z.boolean() });
const pkiFileSchema = z.object({ file: z.string().min(1) });
const pkiDeleteSchema = z.object({ folder: z.enum(['trusted', 'rejected']), file: z.string().min(1) });

const logQuerySchema = z.object({
  since: z.coerce.number().int().min(0).optional(),
  gateway: z.string().min(1).optional(),
  level: z.enum(['debug', 'info', 'warn', 'error']).optional(),
  kind: z.enum(['session', 'request', 'write', 'error', 'info']).optional(),
});

function sendError(reply: FastifyReply, status: number, code: string, message: string): void {
  void reply.status(status).send({ error: { code, message } });
}

export function registerCommsRoutes(fastify: FastifyInstance, opts: CommsRoutesOptions): void {
  const { manager } = opts;
  const adminToken = opts.adminToken;
  const allowedOrigins = opts.allowedOrigins ?? [];

  /** Guard cho POST: Origin lạ → 403; thiếu/sai Bearer → 401. */
  const requireAdmin = (req: FastifyRequest, reply: FastifyReply): boolean => {
    const origin = req.headers.origin;
    if (!isOriginAllowed(origin, allowedOrigins)) {
      sendError(reply, 403, 'COM-E001', `Origin '${origin ?? ''}' không được phép`);
      return false;
    }
    if (adminToken !== undefined) {
      const auth = req.headers.authorization;
      if (auth !== `Bearer ${adminToken}`) {
        sendError(reply, 401, 'COM-E001', 'thiếu hoặc sai Bearer token quản trị (VCS_ADMIN_TOKEN)');
        return false;
      }
    }
    return true;
  };

  const gatewayExists = (id: string): boolean =>
    manager.list().gateways.some((g) => g.id === id);

  fastify.get('/api/v1/comms/gateways', () => manager.list());

  fastify.post('/api/v1/comms/gateways/:id/start', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const id = (req.params as { id: string }).id;
    if (!gatewayExists(id)) {
      sendError(reply, 404, 'COM-E001', `không có gateway id '${id}'`);
      return;
    }
    const r = await manager.start(id);
    return { id, ...r };
  });

  fastify.post('/api/v1/comms/gateways/:id/stop', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const id = (req.params as { id: string }).id;
    if (!gatewayExists(id)) {
      sendError(reply, 404, 'COM-E001', `không có gateway id '${id}'`);
      return;
    }
    const r = await manager.stop(id);
    return { id, ...r };
  });

  fastify.get('/api/v1/comms/mapping/:id', (req, reply) => {
    const id = (req.params as { id: string }).id;
    const m = manager.mapping(id);
    if (m === undefined) {
      sendError(reply, 404, 'COM-E001', `không có gateway id '${id}'`);
      return;
    }
    return m;
  });

  fastify.post('/api/v1/comms/mapping/:id', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const id = (req.params as { id: string }).id;
    if (!gatewayExists(id)) {
      sendError(reply, 404, 'COM-E001', `không có gateway id '${id}'`);
      return;
    }
    const parsed = mappingEditSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(
        reply,
        400,
        'COM-E001',
        `body sửa mapping sai: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      );
      return;
    }
    const r = await manager.updateMapping(id, parsed.data);
    if (!r.ok) {
      sendError(reply, 400, r.code, r.message);
      return;
    }
    return { id, rows: r.rows };
  });

  fastify.get('/api/v1/comms/export/:id.csv', (req, reply) => {
    const id = (req.params as { id: string }).id;
    const out = manager.exportCsv(id);
    if (out === undefined) {
      sendError(reply, 404, 'COM-E001', `không có gateway id '${id}'`);
      return;
    }
    void reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${out.filename}"`)
      .send(out.csv);
  });

  fastify.get('/api/v1/comms/log', (req, reply) => {
    const parsed = logQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      sendError(
        reply,
        400,
        'COM-E001',
        `query log sai: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      );
      return;
    }
    const q = parsed.data;
    return manager.logEntries({
      ...(q.since !== undefined ? { since: q.since } : {}),
      ...(q.gateway !== undefined ? { gateway: q.gateway } : {}),
      ...(q.level !== undefined ? { level: q.level } : {}),
      ...(q.kind !== undefined ? { kind: q.kind } : {}),
    });
  });

  fastify.post('/api/v1/comms/log/verbose', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const parsed = verboseSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(reply, 400, 'COM-E001', 'body verbose sai: cần {gateway, on}');
      return;
    }
    const ok = manager.setVerbose(parsed.data.gateway, parsed.data.on);
    if (!ok) {
      sendError(reply, 404, 'COM-E001', `không có gateway id '${parsed.data.gateway}'`);
      return;
    }
    return { gateway: parsed.data.gateway, verbose: parsed.data.on };
  });

  fastify.post('/api/v1/comms/log/clear', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    manager.clearLog();
    return { ok: true };
  });

  fastify.get('/api/v1/comms/pki/:id', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const out = await manager.pki(id);
    if (out === undefined) {
      sendError(reply, 404, 'COM-E001', `không có OPC UA server id '${id}'`);
      return;
    }
    return out;
  });

  fastify.post('/api/v1/comms/pki/:id/trust', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const id = (req.params as { id: string }).id;
    const parsed = pkiFileSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(reply, 400, 'COM-E001', 'body trust sai: cần {file}');
      return;
    }
    if ((await manager.pki(id)) === undefined) {
      sendError(reply, 404, 'COM-E001', `không có OPC UA server id '${id}'`);
      return;
    }
    const r = await manager.trustCertificate(id, parsed.data.file);
    if (!r.ok) {
      sendError(reply, 400, r.code ?? 'COM-E003', r.message ?? 'trust chứng chỉ lỗi');
      return;
    }
    return { id, ok: true };
  });

  fastify.post('/api/v1/comms/pki/:id/reject', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const id = (req.params as { id: string }).id;
    const parsed = pkiFileSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(reply, 400, 'COM-E001', 'body reject sai: cần {file}');
      return;
    }
    if ((await manager.pki(id)) === undefined) {
      sendError(reply, 404, 'COM-E001', `không có OPC UA server id '${id}'`);
      return;
    }
    const r = await manager.rejectCertificate(id, parsed.data.file);
    if (!r.ok) {
      sendError(reply, 400, r.code ?? 'COM-E003', r.message ?? 'reject chứng chỉ lỗi');
      return;
    }
    return { id, ok: true };
  });

  fastify.post('/api/v1/comms/pki/:id/delete', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const id = (req.params as { id: string }).id;
    const parsed = pkiDeleteSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(reply, 400, 'COM-E001', 'body delete sai: cần {folder: trusted|rejected, file}');
      return;
    }
    if ((await manager.pki(id)) === undefined) {
      sendError(reply, 404, 'COM-E001', `không có OPC UA server id '${id}'`);
      return;
    }
    const r = await manager.deleteCertificate(id, parsed.data.folder, parsed.data.file);
    if (!r.ok) {
      sendError(reply, 400, r.code ?? 'COM-E003', r.message ?? 'xóa chứng chỉ lỗi');
      return;
    }
    return { id, ok: true };
  });

  // P5.9a (M5 §11.2): thẻ PLCSIM/S7 đọc adapters; lệnh CPU + cập nhật tag list.
  fastify.get('/api/v1/comms/adapters', () => ({ adapters: manager.list().adapters }));

  fastify.post('/api/v1/comms/adapters/:id/cpu', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const id = (req.params as { id: string }).id;
    const parsed = cpuSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(reply, 400, 'COM-E001', 'body lệnh CPU sai: cần {action: run|stop|reset}');
      return;
    }
    const r = await manager.cpuCommand(id, parsed.data.action);
    if (!r.ok) {
      const status = r.message?.includes('không có adapter') === true ? 404 : 400;
      sendError(reply, status, r.code ?? 'COM-E001', r.message ?? 'lệnh CPU lỗi');
      return;
    }
    opts.onCpuCommand?.(id, parsed.data.action);
    return { id, ok: true, action: parsed.data.action };
  });

  fastify.post('/api/v1/comms/adapters/:id/tags/update', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const id = (req.params as { id: string }).id;
    const r = await manager.refreshAdapterTags(id);
    if (!r.ok) {
      const status = r.message?.includes('không có adapter') === true ? 404 : 400;
      sendError(reply, status, r.code ?? 'COM-E001', r.message ?? 'cập nhật tag list lỗi');
      return;
    }
    return { id, ok: true, missingTags: r.missingTags ?? [] };
  });

  fastify.post('/api/v1/comms/adapters/:id/reconnect', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const id = (req.params as { id: string }).id;
    const r = await manager.reconnectAdapter(id);
    if (!r.ok && r.code === 'COM-E001' && r.message?.includes('không có adapter')) {
      sendError(reply, 404, 'COM-E001', r.message);
      return;
    }
    if (!r.ok) {
      sendError(reply, 400, r.code ?? 'COM-E001', r.message ?? 'kết nối lại adapter lỗi');
      return;
    }
    return { id, ok: true };
  });
}
