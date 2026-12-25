// Test không-bypass InputJournal phía server (P6.2.1 commit 2):
// đếm sự kiện từng nguồn hmi (service/WS) / watch (WS plc.*) /
// gateway (broker) / api (REST cpu) qua đường thật, không mock journal.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import websocket from '@fastify/websocket';
import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createSimulation, type SimulationBundle } from '@vcs/kernel';
import { plantExtension } from '@vcs/plant';
import { loadProject, nodeFS } from '@vcs/project';
import { registerCommsRoutes } from './comms-routes.js';
import { loadPlcProgram, plcExtension } from './plc.js';
import { SimulationService } from './sim-service.js';
import { WsHub } from './ws.js';
import type { GatewayManager } from '@vcs/comms';

const CRUSHER = join(
  fileURLToPath(new URL('../../..', import.meta.url)),
  'examples',
  'crusher-sequence',
);

async function makeCrusher(): Promise<{ bundle: SimulationBundle; service: SimulationService }> {
  const model = await loadProject(nodeFS(CRUSHER));
  const plc = await loadPlcProgram(CRUSHER, model.catalog.all());
  const bundle = await createSimulation(model, {
    extensions: [plantExtension(), ...(plc !== null ? [plcExtension(plc.program)] : [])],
    errorPolicy: 'isolate',
  });
  const service = new SimulationService(bundle, { now: () => 0 });
  return { bundle, service };
}

describe('journal phía server — đếm theo nguồn', () => {
  it('hmi: tag.write/fault.inject/clear/preset/manual/source/timeScale/reset đủ kind', async () => {
    const { bundle, service } = await makeCrusher();
    try {
      bundle.sim.journal.begin();
      expect(service.tagWrite('ESTOP_OK', true).ok).toBe(true);
      expect(
        service.plantFaultInject({
          target: { equipment: 'CR01', fault: 'overload' },
          when: { at: 'now' },
        }).ok,
      ).toBe(true);
      const faultId = service.plantSnapshot()?.equipment
        .find((e) => e.id === 'CR01')?.faults[0]?.id as string;
      expect(service.step(1).ok).toBe(true);
      expect(service.plantFaultClear(faultId).ok).toBe(true);
      expect(service.plantFaultPreset('CR01', 'noRunFeedback').ok).toBe(true);
      expect(service.plantManualSet('PS01', true).ok).toBe(true);
      expect(service.plantSourceSet('PS01', { kind: 'manual', value: false }).ok).toBe(true);
      expect(service.setTimeScale(2).ok).toBe(true);
      // Lệnh thất bại không vào journal.
      expect(service.tagWrite('KHONG_CO', true).ok).toBe(false);
      expect(
        service.plantFaultInject({
          target: { equipment: 'CR01', fault: 'khongCo' },
          when: { at: 'now' },
        }).ok,
      ).toBe(false);
      service.reset();
      const { events } = bundle.sim.journal.end();
      expect(events.map((e) => e.kind)).toEqual([
        // step(1) đầu tiên start PLC STOP→RUN nên có controller.runstop.
        'tag.write', 'fault.inject', 'controller.runstop', 'fault.clear', 'fault.preset',
        'manual.set', 'source.set', 'timeScale', 'reset',
      ]);
      expect(events.every((e) => e.source === 'hmi')).toBe(true);
    } finally {
      service.stop();
    }
  });

  it('watch qua WS thật: plc.write/force/unforce + tag.write hmi', async () => {
    const { bundle, service } = await makeCrusher();
    const fastify = Fastify({ logger: false });
    await fastify.register(websocket);
    const hub = new WsHub(fastify, service, {
      tickMs: 1000, maxConnections: 4, maxMessageBytes: 65536,
    });
    hub.registerRoutes();
    try {
      await fastify.listen({ port: 0, host: '127.0.0.1' });
      const addr = fastify.server.address();
      const port = typeof addr === 'object' && addr !== null ? addr.port : 0;
      bundle.sim.journal.begin();
      const ws = new WebSocket(`ws://127.0.0.1:${String(port)}/ws`);
      const replies = new Map<string, { ok: boolean }>();
      let welcomed: (() => void) | undefined;
      const welcomeP = new Promise<void>((r) => { welcomed = r; });
      ws.on('message', (data: Buffer) => {
        const msg = JSON.parse(data.toString()) as {
          type?: string; id?: string; ok?: boolean;
        };
        if (msg.type === 'welcome') welcomed?.();
        if (msg.id !== undefined && msg.ok !== undefined) {
          replies.set(msg.id, { ok: msg.ok });
        }
      });
      await new Promise<void>((r) => { ws.on('open', r); });
      ws.send(JSON.stringify({ type: 'hello', protocol: 2, actor: 'test' }));
      await welcomeP;
      const cmds: Array<[string, string, unknown]> = [
        ['1', 'tag.write', { name: 'ESTOP_OK', value: true }],
        ['2', 'plc.write', { ref: '%I0.7', value: false }],
        ['3', 'plc.force', { ref: '%I0.7', value: true }],
        ['4', 'plc.unforce', { ref: '%I0.7' }],
      ];
      for (const [id, cmd, args] of cmds) {
        ws.send(JSON.stringify({ cmd, id, args }));
      }
      const deadline = Date.now() + 5000;
      while (replies.size < cmds.length && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 20));
      }
      ws.close();
      expect([...replies.values()].every((r) => r.ok)).toBe(true);
      const { events } = bundle.sim.journal.end();
      expect(events.map((e) => [e.source, e.kind])).toEqual([
        ['hmi', 'tag.write'],
        ['watch', 'plc.write'],
        ['watch', 'force'],
        ['watch', 'unforce'],
      ]);
    } finally {
      hub.stop('test xong');
      await fastify.close();
      service.stop();
    }
  });

  it('api: REST cpu thành công mới gọi journal callback, thất bại thì không', async () => {
    const fastify = Fastify({ logger: false });
    const calls: Array<[string, string]> = [];
    const manager = {
      cpuCommand: (id: string) =>
        Promise.resolve(
          id === 'PLC_EXT' ? { ok: true } : { ok: false, code: 'COM-E001', message: 'lỗi' },
        ),
      list: () => ({ gateways: [], adapters: [] }),
    } as unknown as GatewayManager;
    registerCommsRoutes(fastify, {
      manager,
      onCpuCommand: (id, action) => { calls.push([id, action]); },
    });
    try {
      const ok = await fastify.inject({
        method: 'POST', url: '/api/v1/comms/adapters/PLC_EXT/cpu',
        payload: { action: 'stop' },
      });
      expect(ok.statusCode).toBe(200);
      const bad = await fastify.inject({
        method: 'POST', url: '/api/v1/comms/adapters/NOPE/cpu',
        payload: { action: 'run' },
      });
      expect(bad.statusCode).toBe(400);
      expect(calls).toEqual([['PLC_EXT', 'stop']]);
    } finally {
      await fastify.close();
    }
  });

  it('gateway: broker.write nguồn gateway vào journal (đường SCADA)', async () => {
    const { bundle, service } = await makeCrusher();
    try {
      bundle.sim.journal.begin();
      expect(service.broker.write('ESTOP_OK', true, 'gateway').ok).toBe(true);
      const { events } = bundle.sim.journal.end();
      expect(events.map((e) => [e.source, e.kind])).toEqual([['gateway', 'tag.write']]);
    } finally {
      service.stop();
    }
  });
});
