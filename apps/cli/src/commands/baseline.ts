// Lệnh `vcs baseline create|list|show|compare|dirty` — @vcs/cli
// (M6 §9.9, P6.3.6 Q1–Q3=A). Parity API /api/v1/baselines: cùng
// BaselineService qua RunStoreService. Exit create: 0 khóa xong,
// 2 gate chưa đạt/stale/nhãn trùng (VF-E018/E019), 3 tham số;
// dirty: 0 sạch, 2 dirty/chưa baseline, 3 lỗi.

import { statSync } from 'node:fs';
import { formatDiagnostic } from '@vcs/schemas';
import { VerifyServiceError } from '@vcs/server';
import { openCliRunStore } from './verify.js';

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

async function withBaseline<T>(
  dir: string,
  command: string,
  fn: (baseline: Awaited<ReturnType<typeof openCliRunStore>>['runStore']['baseline']) => Promise<T> | T,
): Promise<T | number> {
  let opened: Awaited<ReturnType<typeof openCliRunStore>>;
  try {
    opened = await openCliRunStore(dir);
  } catch (err) {
    console.error(
      `vcs baseline ${command}: không mở được RunStore: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  }
  try {
    return await fn(opened.runStore.baseline);
  } catch (err) {
    if (err instanceof VerifyServiceError) {
      for (const d of err.diagnostics) console.error(formatDiagnostic(d));
      return 2;
    }
    console.error(
      `vcs baseline ${command}: lỗi chạy: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  } finally {
    opened.close();
  }
}

export interface BaselineCreateOptions {
  label?: string;
  notes?: string;
  programCode?: string;
  cpu?: string;
  firmware?: string;
  manifestHash?: string;
  json?: boolean;
}

export async function baselineCreateCommand(
  dir: string | undefined,
  opts: BaselineCreateOptions = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir) || opts.label === undefined || opts.label.trim() === '') {
    console.error(
      'vcs baseline create: dùng: vcs baseline create <dir> --label <nhãn> [--notes <ghi chú>] [--program-code <mã khai>] [--json]',
    );
    return 3;
  }
  const result = await withBaseline(dir, 'create', async (baseline) => {
    const created = await baseline.create(
      {
        label: opts.label as string,
        ...(opts.notes !== undefined ? { notes: opts.notes } : {}),
        ...(opts.programCode !== undefined ? { programCode: opts.programCode } : {}),
        ...(opts.cpu !== undefined ? { cpu: opts.cpu } : {}),
        ...(opts.firmware !== undefined ? { firmware: opts.firmware } : {}),
        ...(opts.manifestHash !== undefined ? { manifestHash: opts.manifestHash } : {}),
      },
      { actor: 'cli', role: 'engineer' },
    );
    if (opts.json === true) {
      console.log(JSON.stringify(created, null, 2));
    } else {
      console.log(
        `baseline ${created.label} đã tạo+khóa · gate ${created.gateVerdict ?? '-'} · ` +
          `${String(created.fileCount)} tệp · definition ${(created.definitionHash ?? '').slice(0, 16)}… · id ${created.id}`,
      );
      if (created.gateVerdict === 'warn') {
        console.error('VF-W008: baseline tạo với gate verdict warn (mode warn) — ghi rõ trên baseline/audit.');
      }
    }
    return 0;
  });
  return result;
}

export interface BaselineListOptions {
  json?: boolean;
}

export async function baselineListCommand(
  dir: string | undefined,
  opts: BaselineListOptions = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir)) {
    console.error('vcs baseline list: dùng: vcs baseline list <dir> [--json]');
    return 3;
  }
  return withBaseline(dir, 'list', (baseline) => {
    const items = baseline.list();
    const dirty = baseline.dirty();
    if (opts.json === true) {
      console.log(JSON.stringify({ items, dirty }, null, 2));
    } else {
      for (const b of items) {
        console.log(
          `${b.label} ${b.created} ${b.actor ?? '-'} gate=${b.gateVerdict ?? 'thiếu liên kết'} ` +
            `hash=${(b.definitionHash ?? '-').slice(0, 12)} git=${(b.gitCommit ?? '-').slice(0, 8)}${b.gitDirty === true ? '+dirty' : ''} ` +
            `${b.locked ? 'khóa' : 'chưa khóa'}${b.current ? ' [hiện hành]' : ''} id=${b.id}`,
        );
      }
      console.log(`dirty: ${dirty.state}${dirty.baselineLabel !== undefined ? ` (baseline ${dirty.baselineLabel})` : ''}`);
    }
    return 0;
  });
}

export async function baselineShowCommand(
  dir: string | undefined,
  idOrLabel: string | undefined,
  opts: BaselineListOptions = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir) || idOrLabel === undefined) {
    console.error('vcs baseline show: dùng: vcs baseline show <dir> <id|nhãn> [--json]');
    return 3;
  }
  return withBaseline(dir, 'show', (baseline) => {
    const detail = baseline.detail(idOrLabel);
    if (detail === undefined) {
      console.error(`VF-E020: baseline '${idOrLabel}' không tìm thấy`);
      return 2;
    }
    if (opts.json === true) {
      console.log(JSON.stringify(detail, null, 2));
    } else {
      console.log(
        `${detail.label} ${detail.created} ${detail.actor ?? '-'} gate=${detail.gateVerdict ?? 'thiếu liên kết'} ` +
          `definition=${detail.definitionHash ?? '-'} project=${detail.projectHash} ` +
          `${detail.locked ? 'khóa' : 'chưa khóa'}${detail.current ? ' [hiện hành]' : ''}`,
      );
      console.log(`  ${String(detail.fileCount)} tệp · ${String(detail.runs.length)} run gắn · dirty so cây: ${detail.dirtyVsCurrent.state}`);
      for (const f of detail.files) console.log(`  ${f.path} ${f.sha256.slice(0, 12)} ${String(f.size)}B`);
    }
    return 0;
  });
}

export async function baselineCompareCommand(
  dir: string | undefined,
  a: string | undefined,
  b: string | undefined,
  opts: BaselineListOptions = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir) || a === undefined || b === undefined) {
    console.error('vcs baseline compare: dùng: vcs baseline compare <dir> <a> <b> [--json]');
    return 3;
  }
  return withBaseline(dir, 'compare', async (baseline) => {
    const cmp = await baseline.compare(a, b);
    if (opts.json === true) {
      console.log(JSON.stringify(cmp, null, 2));
    } else {
      console.log(
        `compare ${cmp.a.label} → ${cmp.b.label}: +${String(cmp.files.added.length)} -${String(cmp.files.removed.length)} ~${String(cmp.files.changed.length)} tệp · gate ${cmp.gate.a ?? '-'}→${cmp.gate.b ?? '-'}`,
      );
      for (const f of cmp.files.added) console.log(`  + ${f.path}`);
      for (const f of cmp.files.removed) console.log(`  - ${f.path}`);
      for (const c of cmp.files.changed) {
        console.log(`  ~ ${c.path}`);
        if (c.diff !== undefined) console.log(c.diff);
      }
      if (cmp.affectedTests.length > 0) {
        console.log(`  test bị ảnh hưởng: ${cmp.affectedTests.join(', ')}`);
      }
      for (const cov of cmp.coverage) {
        console.log(`  coverage ${cov.kind}: ${String(cov.a)} → ${String(cov.b)}`);
      }
    }
    return 0;
  });
}

export async function baselineDirtyCommand(
  dir: string | undefined,
  opts: BaselineListOptions = {},
): Promise<number> {
  if (dir === undefined || !isDirectory(dir)) {
    console.error('vcs baseline dirty: dùng: vcs baseline dirty <dir> [--json]');
    return 3;
  }
  return withBaseline(dir, 'dirty', (baseline) => {
    const dirty = baseline.dirty();
    if (opts.json === true) {
      console.log(JSON.stringify(dirty, null, 2));
    } else if (dirty.state === 'clean') {
      console.log(`sạch: khớp baseline ${dirty.baselineLabel ?? ''} (${dirty.definitionHash.slice(0, 16)}…)`);
    } else if (dirty.state === 'noBaseline') {
      console.error('VF-W008: chưa có baseline hiện hành — chạy Run gate rồi vcs baseline create.');
    } else {
      console.error(
        `VF-E021: dirty so baseline ${dirty.baselineLabel ?? ''}: ` +
          `+${String(dirty.added.length)} -${String(dirty.removed.length)} ~${String(dirty.changed.length)} tệp`,
      );
      for (const p of dirty.added) console.error(`  + ${p}`);
      for (const p of dirty.removed) console.error(`  - ${p}`);
      for (const p of dirty.changed) console.error(`  ~ ${p}`);
    }
    return dirty.state === 'clean' ? 0 : 2;
  });
}
