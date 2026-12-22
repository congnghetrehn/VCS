// Lệnh `vcs intake doctor|inspect` — @vcs/cli (M6.8, P6.8.1
// docs/plans/P6.8.1.md). Parity API: chỉ GET /api/v1/intake/rung/health
// (upload/inspect HTTP là P6.8.2). Exit 0 đọc được/doctor đạt, 2 file bị
// từ chối/hỏng/vượt giới hạn, 3 sidecar không khả dụng/sai checksum/
// doctor fail/tham số sai. Rung chỉ intake/tư vấn.

import {
  getRungHealth,
  inspectArchive,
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
