// Lệnh `vcs intake doctor|inspect` — @vcs/cli (M6.8, P6.8.1
// docs/plans/P6.8.1.md). Parity API: chỉ GET /api/v1/intake/rung/health
// (upload/inspect HTTP là P6.8.2). Exit 0 đọc được/doctor đạt, 2 file bị
// từ chối/hỏng/vượt giới hạn, 3 sidecar không khả dụng/sai checksum/
// doctor fail/tham số sai. Rung chỉ intake/tư vấn.

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  diffIntakeSnapshots,
  getRungHealth,
  inspectArchive,
  parseIntakeSnapshot,
  verifyIntakeDiffPackage,
  type InspectArchiveOptions,
  type RungHealthOptions,
} from '@vcs/importers';
import { formatDiagnostic } from '@vcs/schemas';

export interface IntakeDoctorOptions {
  json?: boolean;
}

export async function intakeDoctorCommand(
  opts: IntakeDoctorOptions = {},
  healthOptions: RungHealthOptions = {},
): Promise<number> {
  const health = await getRungHealth(healthOptions);
  if (opts.json === true) {
    console.log(JSON.stringify(health, null, 2));
  } else if (health.available) {
    console.log(
      `rung ${health.doctorVersion ?? health.expectedVersion} sẵn sàng ` +
        `(model v${String(health.doctorModelVersion ?? health.expectedModelVersion)}, ` +
        `canonical v${String(health.doctorCanonicalVersion ?? health.expectedCanonicalVersion)}, ` +
        `nguồn ${health.source ?? '?'}, ${health.binaryPath ?? ''})`,
    );
    if (health.formats !== undefined) {
      console.log(`Định dạng đọc được: ${health.formats.join(', ')}`);
    }
    for (const d of health.diagnostics) console.error(formatDiagnostic(d));
  } else {
    console.error(
      `rung ${health.expectedVersion} không khả dụng trên ${health.platform}-${health.arch}:`,
    );
    for (const d of health.diagnostics) console.error(formatDiagnostic(d));
  }
  return health.available ? 0 : 3;
}

export interface IntakeInspectOptions {
  json?: boolean;
  timeoutMs?: string;
}

export async function intakeInspectCommand(
  file: string | undefined,
  opts: IntakeInspectOptions = {},
  inspectOptions: InspectArchiveOptions = {},
): Promise<number> {
  const timeoutMs = opts.timeoutMs !== undefined ? Number(opts.timeoutMs) : undefined;
  if (
    file === undefined ||
    file.trim() === '' ||
    (timeoutMs !== undefined && (!Number.isInteger(timeoutMs) || timeoutMs <= 0))
  ) {
    console.error(
      'vcs intake inspect: dùng: vcs intake inspect <file> [--json] [--timeout-ms <n>] ' +
        '(exit 0 đọc được, 2 file bị từ chối/hỏng/vượt giới hạn, 3 sidecar không khả dụng)',
    );
    return 3;
  }
  const result = await inspectArchive(file, {
    ...inspectOptions,
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
  });
  if (opts.json === true) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.ok && result.counts !== undefined) {
    for (const fact of result.facts ?? []) {
      console.log(`${fact.label}: ${fact.value}`);
    }
    const c = result.counts;
    console.log(
      `Counts: programs ${String(c.programs)}, data types ${String(c.dataTypes)}, ` +
        `tags ${String(c.tags)}, routines ${String(c.routines)}, rungs ${String(c.rungs)}, ` +
        `text lines ${String(c.textLines)}`,
    );
    console.log(
      `Diagnostics: error ${String(c.diagnostics.error)}, warning ${String(c.diagnostics.warning)}, ` +
        `info ${String(c.diagnostics.info)}; protected opaque ${String(result.protectedBlocks ?? 0)}`,
    );
    console.log(`Fingerprint: ${result.fingerprint ?? ''}`);
    console.log(`SHA-256 file gốc: ${result.fileSha256}`);
    for (const d of result.diagnostics) console.error(formatDiagnostic(d));
  } else {
    console.error(`Không inspect được ${result.fileName} (${result.outcome}):`);
    for (const d of result.diagnostics) console.error(formatDiagnostic(d));
  }
  return result.outcome === 'readable' ? 0 : result.outcome === 'rejected' ? 2 : 3;
}

// ---------------------------------------------------------- diff P6.8.3

export interface IntakeDiffOptions {
  json?: boolean;
}

/**
 * `vcs intake diff <snapshotA.json> <snapshotB.json> [--json]` — diff tư
 * vấn hai snapshot viewer JSON (parity POST /api/v1/intake/diff). Exit 0
 * diff xong (có thay đổi không phải lỗi), 2 snapshot không hợp lệ/không
 * so được (INTAKE-E018), 3 tham số sai. Không kết luận FAT.
 */
export async function intakeDiffCommand(
  leftFile: string | undefined,
  rightFile: string | undefined,
  opts: IntakeDiffOptions = {},
): Promise<number> {
  if (leftFile === undefined || rightFile === undefined) {
    console.error(
      'vcs intake diff: dùng: vcs intake diff <snapshotA.json> <snapshotB.json> [--json] ' +
        '(exit 0 diff xong, 2 snapshot không hợp lệ/không so được, 3 tham số sai)',
    );
    return 3;
  }
  if (resolve(leftFile) === resolve(rightFile)) {
    console.error(
      'INTAKE-E018: diff cùng một file snapshot ở cả hai phía không có ý nghĩa — chọn hai snapshot khác nhau',
    );
    return 2;
  }
  let left;
  let right;
  try {
    left = parseIntakeSnapshot(JSON.parse(await readFile(leftFile, 'utf8')) as unknown);
    right = parseIntakeSnapshot(JSON.parse(await readFile(rightFile, 'utf8')) as unknown);
  } catch (err) {
    console.error(
      `INTAKE-E018: không đọc được snapshot viewer JSON (${err instanceof Error ? err.message : String(err)}) — xuất snapshot từ intake P6.8.2 rồi diff lại`,
    );
    return 2;
  }
  const result = diffIntakeSnapshots(left, right);
  if (!result.ok) {
    for (const d of result.diagnostics) console.error(formatDiagnostic(d));
    return 2;
  }
  const diff = result.diff;
  if (opts.json === true) {
    console.log(JSON.stringify(diff, null, 2));
  } else {
    console.log(
      `Diff tư vấn ${diff.left.fileName} -> ${diff.right.fileName} (không kết luận FAT)`,
    );
    console.log(`Fingerprint trái:  ${diff.left.fingerprint}`);
    console.log(`Fingerprint phải:  ${diff.right.fingerprint}`);
    console.log(
      `Nhãn: ${diff.label.grade}; kết luận model đọc được: ${diff.conclusion}`,
    );
    for (const reason of diff.label.reasons) console.log(`  chặn nhãn: ${reason}`);
    console.log(
      `added ${String(diff.summary.added)}, removed ${String(diff.summary.removed)}, ` +
        `changed ${String(diff.summary.changed)}, unknown-protected ${String(diff.summary.unknownProtected)}, ` +
        `logic ${String(diff.summary.logic)}, documentation ${String(diff.summary.documentation)}`,
    );
    for (const item of diff.items) {
      console.log(`  [${item.category}/${item.state}/${item.kind}] ${item.detail}`);
    }
    for (const limit of diff.limitations) console.log(`Giới hạn: ${limit}`);
  }
  return 0;
}

/**
 * `vcs intake diff-verify <gói.zip> [--json]` — verify gói ZIP change
 * report (manifest/SHA256SUMS/content hash) không cần DB. Exit 0 đạt,
 * 2 lệch, 3 hỏng/tham số sai.
 */
export async function intakeDiffVerifyCommand(
  file: string | undefined,
  opts: IntakeDiffOptions = {},
): Promise<number> {
  if (file === undefined || file.trim() === '') {
    console.error('vcs intake diff-verify: dùng: vcs intake diff-verify <gói.zip> [--json]');
    return 3;
  }
  let bytes: Buffer;
  try {
    bytes = await readFile(file);
  } catch (err) {
    console.error(
      `không đọc được ${file}: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 3;
  }
  const result = await verifyIntakeDiffPackage(bytes);
  if (opts.json === true) {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.ok) {
    console.log(
      `Gói change report đạt: ${result.manifest?.leftId ?? '?'} -> ${result.manifest?.rightId ?? '?'}, ` +
        `nhãn ${result.manifest?.label ?? '?'}, content hash ${result.manifest?.contentHash ?? '?'}`,
    );
  } else {
    console.error(`Gói change report ${result.outcome === 'corrupt' ? 'hỏng' : 'lệch'}:`);
    for (const problem of result.problems) console.error(`  ${problem}`);
  }
  return result.ok ? 0 : result.outcome === 'corrupt' ? 3 : 2;
}
