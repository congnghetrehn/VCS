// Helper client WS v2 cho test server (P6.1.1: WS v1 đã xóa).
// Test viết lệnh dạng nội bộ {type:'sim.command',cmd} / đọc message dạng
// payload {type:'sim.state',...}; helper dịch sang/từ phong bì v2 thật
// trên dây (hello protocol 2, subscribe topic, {cmd,id,args}, sự kiện
// {topic,type,seq,data}) để assertion hành vi giữ nguyên mà wire là v2.

import {
  serverMessageV2Schema,
  topicPayloadSchema,
  type SimState,
  type TopicPayload,
} from '@vcs/schemas';

export type ViewMessage =
  | {
      type: 'welcome';
      protocol: 2;
      projectId?: string;
      role: string;
      actor: string;
      project: { name: string; language: 'vi' | 'en'; stepMs: number };
      sim: SimState;
    }
  | TopicPayload;

let nextId = 1;

/** Dịch một lệnh nội bộ của test thành các message v2 trên dây. */
export function encodeViewCommand(obj: unknown): unknown[] {
  if (typeof obj !== 'object' || obj === null) return [obj];
  const rec = obj as Record<string, unknown>;
  const type = rec['type'];
  if (type === 'hello') {
    // protocolVersion khác 2 giữ nguyên ý định test lỗi version.
    const version = rec['protocolVersion'];
    if (typeof version === 'number' && version !== 2) {
      return [{ type: 'hello', protocolVersion: version }];
    }
    return [
      {
        type: 'hello',
        protocol: 2,
        ...(typeof rec['token'] === 'string' ? { token: rec['token'] } : {}),
        ...(typeof rec['actor'] === 'string' ? { actor: rec['actor'] } : {}),
      },
      { type: 'subscribe', topic: 'sim' },
      { type: 'subscribe', topic: 'problems' },
      { type: 'subscribe', topic: 'comms' },
      { type: 'subscribe', topic: 'jobs' },
    ];
  }
  if (typeof type !== 'string') return [obj];
  const rest = { ...rec };
  delete rest['type'];
  const args =
    type === 'sim.command'
      ? {
          action: rec['cmd'],
          ...(rec['steps'] !== undefined ? { steps: rec['steps'] } : {}),
        }
      : rest;
  const id = nextId;
  nextId += 1;
  return [{ cmd: type, id, args }];
}

function asRecord(data: unknown): Record<string, unknown> | null {
  return typeof data === 'object' && data !== null && !Array.isArray(data)
    ? (data as Record<string, unknown>)
    : null;
}

/**
 * Dịch message v2 trên dây thành payload nội bộ của test; undefined =
 * message không thuộc view (kết quả lệnh ok, snapshot jobs/files...).
 * Ném lỗi khi message sai schema v2/payload (test coi là invalid).
 */
export function decodeViewMessage(raw: string): ViewMessage | undefined {
  const msg = serverMessageV2Schema.parse(JSON.parse(raw) as unknown);
  if (!('topic' in msg) && 'type' in msg && msg.type === 'welcome') {
    return {
      type: 'welcome',
      protocol: 2,
      ...(msg.projectId !== undefined ? { projectId: msg.projectId } : {}),
      role: msg.role,
      actor: msg.actor,
      project: msg.project,
      sim: msg.sim,
    };
  }
  if (!('topic' in msg) && 'type' in msg) {
    return { type: 'error', code: msg.error.code, message: msg.error.message };
  }
  if ('ok' in msg) {
    return msg.ok
      ? undefined
      : { type: 'error', code: msg.error.code, message: msg.error.message };
  }
  const rec = asRecord(msg.data);
  if (rec === null) return undefined;
  let payload: unknown;
  switch (msg.topic) {
    case 'sim':
      payload = { type: 'sim.state', ...rec };
      break;
    case 'problems':
      payload = { type: 'diagnostics', items: rec['items'] };
      break;
    case 'comms':
      payload =
        msg.type === 'comms.log'
          ? { type: 'comms.log', entries: rec['entries'] }
          : { type: 'comms.status', gateways: rec['gateways'] };
      break;
    case 'jobs':
      if (msg.type !== 'test.progress') return undefined;
      payload = { type: 'test.progress', ...rec };
      break;
    case 'tags':
      if (msg.type !== 'tags.snapshot' && msg.type !== 'tags.delta') return undefined;
      payload = { type: msg.type, ...rec };
      break;
    case 'plc':
      if (msg.type !== 'plc.values') return undefined;
      payload = { type: 'plc.values', ...rec };
      break;
    default:
      return undefined;
  }
  return topicPayloadSchema.parse(payload);
}
