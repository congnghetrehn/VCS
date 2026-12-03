// Lệnh `vcs s7 probe <host>` — @vcs/cli (M5 §7.4, P5.5).
// Chẩn đoán kết nối S7 classic (CHỈ ĐỌC, không ghi): nối COTP + Setup, đọc
// SZL (order code 0x0011, CPU info 0x001C, trạng thái 0x0424) rồi đọc thử
// DB<db> offset..len + M 0..3 + I 0..3 (mặc định B6). Lỗi nào cũng in
// checklist PUT/GET / rack-slot / optimized block access (B6).
// Exit 0 ok (chẩn đoán xong — kể cả khi một mục đọc trả 0x0A, in cảnh báo),
// 2 lỗi kết nối/CPU từ chối/giao thức, 3 sai tham số.
import { S7TcpClient, s7ReadItemBytes, type S7ClientError } from '@vcs/comms';

export interface S7ProbeOptions {
  rack?: string;
  slot?: string;
  port?: string;
  timeout?: string;
  db?: string;
  offset?: string;
  len?: string;
  json?: boolean;
}

interface ProbeParams {
  rack: number;
  slot: number;
  port: number;
  timeoutMs: number;
  db: number;
  offset: number;
  len: number;
}

function parseIntOpt(raw: string | undefined, name: string, fallback: number): number | undefined {
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n)) {
    console.error(`vcs s7 probe: --${name} phải là số nguyên (nhận '${raw}')`);
    return undefined;
  }
  return n;
}

function checkList(): string[] {
  return [
    'Kiểm tra:',
    '- PUT/GET đã bật trên CPU chưa (TIA: Protection & Security → Connection mechanisms → Permit access with PUT/GET communication from remote partner)',
    '- rack/slot đúng chưa (mặc định rack 0 slot 1 cho S7-1200/1500; CPU S7-300/400 thường ở slot 2)',
    '- optimized block access đã tắt cho DB cần đọc chưa (DB → Properties → Optimized block access, bỏ chọn)',
    '- CPU có hỗ trợ S7comm classic không (S7-1200/1500 cần PUT/GET; S7CommPlus không hỗ trợ)',
  ];
}

function hex(data: Uint8Array): string {
  return [...data].map((b) => b.toString(16).padStart(2, '0')).join(' ');
}

export async function s7ProbeCommand(host: string | undefined, opts: S7ProbeOptions): Promise<number> {
  if (host === undefined || host.trim() === '') {
    console.error('vcs s7 probe: thiếu <host> — dùng: vcs s7 probe <host> [--rack 0 --slot 1]');
    return 3;
  }
  const rack = parseIntOpt(opts.rack, 'rack', 0);
  const slot = parseIntOpt(opts.slot, 'slot', 1);
  const port = parseIntOpt(opts.port, 'port', 102);
  const timeoutMs = parseIntOpt(opts.timeout, 'timeout', 1000);
  const db = parseIntOpt(opts.db, 'db', 1);
  const offset = parseIntOpt(opts.offset, 'offset', 0);
  const len = parseIntOpt(opts.len, 'len', 4);
  if (
    rack === undefined ||
    slot === undefined ||
    port === undefined ||
    timeoutMs === undefined ||
    db === undefined ||
    offset === undefined ||
    len === undefined
  ) {
    return 3;
  }
  const params: ProbeParams = { rack, slot, port, timeoutMs, db, offset, len };
  if (rack < 0 || rack > 7) {
    console.error('vcs s7 probe: --rack phải trong 0..7');
    return 3;
  }
  if (slot < 0 || slot > 31) {
    console.error('vcs s7 probe: --slot phải trong 0..31');
    return 3;
  }
  if (port < 0 || port > 65535) {
    console.error('vcs s7 probe: --port phải trong 0..65535');
    return 3;
  }
  if (timeoutMs <= 0) {
    console.error('vcs s7 probe: --timeout phải > 0 (ms)');
    return 3;
  }
  if (db < 1) {
    console.error('vcs s7 probe: --db phải ≥ 1 (DB0 không tồn tại)');
    return 3;
  }
  if (offset < 0) {
    console.error('vcs s7 probe: --offset phải ≥ 0');
    return 3;
  }
  if (len < 1 || len > 240) {
    console.error('vcs s7 probe: --len phải trong 1..240 (vừa PDU mặc định)');
    return 3;
  }

  const client = new S7TcpClient({
    host,
    port: params.port,
    rack: params.rack,
    slot: params.slot,
    timeoutMs: params.timeoutMs,
    retries: 0, // Probe chẩn đoán: lỗi ngay, không thử lại.
  });
  try {
    await client.connect();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`vcs s7 probe: không kết nối được tới ${host}:${String(params.port)} (rack ${String(params.rack)} slot ${String(params.slot)}): ${msg}`);
    const kind = (err as Partial<S7ClientError>).kind;
    if (kind === 'REFUSED') {
      console.error('CPU từ chối kết nối (0x81 0x04) — thường do PUT/GET chưa bật hoặc rack/slot sai.');
    }
    for (const line of checkList()) console.error(line);
    return 2;
  }

  const result: Record<string, unknown> = {
    host,
    port: params.port,
    rack: params.rack,
    slot: params.slot,
    reads: {} as Record<string, unknown>,
  };
  const lines: string[] = [`S7 probe ${host}:${String(params.port)} (rack ${String(params.rack)}, slot ${String(params.slot)})`];
  try {
    try {
      const order = await client.getOrderCode();
      const orderText = `${order.orderCode} V${String(order.v1)}.${String(order.v2)}.${String(order.v3)}`;
      result.orderCode = orderText;
      lines.push(`  order code: ${orderText}`);
    } catch {
      result.orderCode = null;
      lines.push('  order code: không đọc được (SZL 0x0011)');
    }
    try {
      const info = await client.getCpuInfo();
      result.cpuInfo = info;
      lines.push(`  CPU: ${info.moduleTypeName} / ${info.moduleName} (S/N ${info.serialNumber})`);
    } catch {
      result.cpuInfo = null;
      lines.push('  CPU info: không đọc được (SZL 0x001C)');
    }
    try {
      const state = await client.getCpuState();
      result.cpuState = state;
      lines.push(`  trạng thái: ${state}`);
    } catch {
      result.cpuState = null;
      lines.push('  trạng thái: không đọc được (SZL 0x0424)');
    }
    // Đọc thử (chỉ đọc): DB + M + I.
    const items = [
      s7ReadItemBytes('DB', params.db, params.offset, params.len),
      s7ReadItemBytes('M', 0, 0, 4),
      s7ReadItemBytes('I', 0, 0, 4),
    ];
    const labels = [
      `DB${String(params.db)} [${String(params.offset)}..${String(params.offset + params.len)}]`,
      'M [0..4]',
      'I [0..4]',
    ];
    const reads = (result.reads as Record<string, unknown>);
    let readResults;
    try {
      readResults = await client.readVar(items);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`vcs s7 probe: đọc thử thất bại: ${msg}`);
      for (const line of checkList()) console.error(line);
      return 2;
    }
    readResults.forEach((r, i) => {
      const label = labels[i] as string;
      if (r.returnCode === 0xff) {
        reads[label] = hex(r.data);
        lines.push(`  ${label}: ${hex(r.data)}`);
      } else {
        reads[label] = { returnCode: `0x${r.returnCode.toString(16).padStart(2, '0')}`, note: 'không đọc được' };
        lines.push(`  ${label}: mã 0x${r.returnCode.toString(16).padStart(2, '0')} (không tồn tại / không có quyền — kiểm tra optimized block access)`);
      }
    });
  } finally {
    await client.disconnect();
  }
  if (opts.json === true) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const line of lines) console.log(line);
    console.log('OK — kết nối S7 thành công (chỉ đọc, không ghi).');
  }
  return 0;
}
