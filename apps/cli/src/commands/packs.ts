// Lệnh `vcs packs list|validate|install|create` — @vcs/cli
// (M6 §11.4/Phụ lục A, P6.5.1 Q1–Q3=A). Parity API /api/v1/packs +
// UI Library Manager. Exit: 0 đạt, 2 pack/lock không hợp lệ hoặc xung
// đột, 3 tham số/không đọc được. SVG qua sanitizer strict @vcs/hmi
// tiêm vào @vcs/packs như server. Chưa PKI: hash SHA256SUMS là mỏ neo
// duy nhất (PCK-W001 in kèm mọi validate đạt).

import { lstat, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { sanitizeSymbolSvg } from '@vcs/hmi';
import {
  PACK_COMPAT_VERSION,
  PackError,
  createPackPathProblem,
  createPackZip,
  entryToSummary,
  installPackFiles,
  loadPackDir,
  loadPackZipFile,
  scanPackRegistry,
  type ValidatedPack,
} from '@vcs/packs';
import { formatDiagnostic, type Diagnostic } from '@vcs/schemas';

const VALIDATE_OPTS = { sanitizeSvg: sanitizeSymbolSvg, vcsVersion: PACK_COMPAT_VERSION };

function printDiagnostics(diagnostics: Diagnostic[]): void {
  for (const d of diagnostics) console.error(formatDiagnostic(d));
}

async function loadPackPath(
  pathArg: string,
): Promise<{ pack: ValidatedPack } | { diagnostics: Diagnostic[] } | { unreadable: string }> {
  const path = resolve(pathArg);
  const st = await lstat(path).catch(() => null);
  if (st === null) return { unreadable: `không thấy '${pathArg}'` };
  if (st.isSymbolicLink()) return { unreadable: `'${pathArg}' là symlink bị từ chối` };
  const loaded = st.isDirectory()
    ? await loadPackDir(path, VALIDATE_OPTS)
    : await loadPackZipFile(path, VALIDATE_OPTS);
  return loaded.ok ? { pack: loaded.pack } : { diagnostics: loaded.diagnostics };
}

export async function packsValidateCommand(
  pathArg: string | undefined,
  opts: { json?: boolean } = {},
): Promise<number> {
  if (pathArg === undefined) {
    console.error('vcs packs validate: thiếu đường dẫn zip/thư mục pack');
    return 3;
  }
  const loaded = await loadPackPath(pathArg);
  if ('unreadable' in loaded) {
    console.error(`vcs packs validate: ${loaded.unreadable}`);
    return 3;
  }
  if ('diagnostics' in loaded) {
    if (opts.json === true) {
      console.log(JSON.stringify({ ok: false, diagnostics: loaded.diagnostics }, null, 2));
    } else {
      printDiagnostics(loaded.diagnostics);
    }
    return 2;
  }
  const { pack } = loaded;
  if (opts.json === true) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          id: pack.manifest.id,
          version: pack.manifest.version,
          files: pack.files.length,
          manifestHash: pack.manifestHash,
          sumsHash: pack.sumsHash,
          diagnostics: pack.diagnostics,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(
      `pack ${pack.manifest.id}@${pack.manifest.version} đạt: ${String(pack.files.length)} file, manifest sha256 ${pack.manifestHash.slice(0, 12)}…, SHA256SUMS sha256 ${pack.sumsHash.slice(0, 12)}…`,
    );
    printDiagnostics(pack.diagnostics);
  }
  return 0;
}

export async function packsListCommand(
  projectArg: string | undefined,
  opts: { workspace?: string; libraries?: string; json?: boolean } = {},
): Promise<number> {
  const projectDir = resolve(projectArg ?? '.');
  const st = await lstat(projectDir).catch(() => null);
  if (st === null || !st.isDirectory()) {
    console.error(`vcs packs list: '${projectArg ?? '.'}' không phải thư mục dự án đọc được`);
    return 3;
  }
  const librariesDir =
    opts.libraries !== undefined
      ? resolve(opts.libraries)
      : opts.workspace !== undefined
        ? join(resolve(opts.workspace), 'libraries')
        : join(dirname(projectDir), 'libraries');
  const registry = await scanPackRegistry({
    projectDir,
    librariesDir,
    ...VALIDATE_OPTS,
  });
  const summaries = registry.entries.map(entryToSummary);
  if (opts.json === true) {
    console.log(
      JSON.stringify({ packs: summaries, diagnostics: registry.diagnostics }, null, 2),
    );
  } else {
    for (const p of summaries) {
      console.log(
        `${p.winner ? '*' : ' '} ${p.id}@${p.version} [${p.source}] ${p.status} — ${p.title.vi}`,
      );
    }
    console.log(
      `${String(summaries.length)} pack (dự án ${projectDir}, libraries ${librariesDir}); * = bản hiệu lực theo ưu tiên dự án > workspace > built-in`,
    );
    printDiagnostics(registry.diagnostics);
  }
  return registry.diagnostics.some((d) => d.severity === 'error') ? 2 : 0;
}

export async function packsInstallCommand(
  pathArg: string | undefined,
  opts: { workspace?: string; libraries?: string; project?: string; json?: boolean } = {},
): Promise<number> {
  if (pathArg === undefined) {
    console.error('vcs packs install: thiếu đường dẫn zip/thư mục pack');
    return 3;
  }
  const targets = [opts.workspace, opts.libraries, opts.project].filter(
    (t) => t !== undefined,
  ).length;
  if (targets !== 1) {
    console.error(
      'vcs packs install: cần đúng một đích --workspace <dir> | --libraries <dir> | --project <dir>',
    );
    return 3;
  }
  const loaded = await loadPackPath(pathArg);
  if ('unreadable' in loaded) {
    console.error(`vcs packs install: ${loaded.unreadable}`);
    return 3;
  }
  if ('diagnostics' in loaded) {
    printDiagnostics(loaded.diagnostics);
    return 2;
  }
  const { pack } = loaded;
  const base =
    opts.project !== undefined
      ? join(resolve(opts.project), 'packs')
      : opts.libraries !== undefined
        ? resolve(opts.libraries)
        : join(resolve(opts.workspace ?? '.'), 'libraries');
  const dest =
    opts.project !== undefined
      ? join(base, pack.manifest.id)
      : join(base, pack.manifest.id, pack.manifest.version);
  const existing = await lstat(dest).catch(() => null);
  if (existing !== null) {
    const current = await loadPackDir(dest, VALIDATE_OPTS);
    if (
      current.ok &&
      current.pack.manifestHash === pack.manifestHash &&
      current.pack.sumsHash === pack.sumsHash
    ) {
      console.log(`pack ${pack.manifest.id}@${pack.manifest.version} đã có đúng bản ở ${dest}`);
      return 0;
    }
    console.error(
      formatDiagnostic({
        code: 'PCK-E008',
        severity: 'error',
        message: `đích ${dest} đã tồn tại với nội dung khác — không ghi đè lặng, đổi version hoặc nâng cấp qua Library Manager có preview`,
      }),
    );
    return 2;
  }
  try {
    await installPackFiles(pack.files, base, dest);
  } catch (err) {
    if (err instanceof PackError) {
      console.error(formatDiagnostic(err.diagnostic));
      return 2;
    }
    console.error(`vcs packs install: ${err instanceof Error ? err.message : String(err)}`);
    return 3;
  }
  if (opts.json === true) {
    console.log(
      JSON.stringify({ id: pack.manifest.id, version: pack.manifest.version, dest }, null, 2),
    );
  } else {
    console.log(`đã cài ${pack.manifest.id}@${pack.manifest.version} → ${dest}`);
    printDiagnostics(pack.diagnostics);
  }
  return 0;
}

export interface PacksCreateOptions {
  id?: string;
  version?: string;
  titleVi?: string;
  titleEn?: string;
  files?: string;
  out?: string;
  force?: boolean;
  json?: boolean;
}

export async function packsCreateCommand(
  projectArg: string | undefined,
  opts: PacksCreateOptions = {},
): Promise<number> {
  const projectDir = resolve(projectArg ?? '.');
  const missing = (
    [
      ['--id', opts.id],
      ['--version', opts.version],
      ['--title-vi', opts.titleVi],
      ['--title-en', opts.titleEn],
      ['--files', opts.files],
      ['--out', opts.out],
    ] as const
  )
    .filter(([, v]) => v === undefined || v === '')
    .map(([name]) => name);
  if (missing.length > 0) {
    console.error(`vcs packs create: thiếu ${missing.join(', ')}`);
    return 3;
  }
  const paths = (opts.files ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p !== '');
  if (paths.length === 0) {
    console.error('vcs packs create: --files rỗng');
    return 3;
  }
  const files = [];
  for (const path of paths) {
    const problem = createPackPathProblem(path);
    if (problem !== null) {
      console.error(
        formatDiagnostic({ code: 'PCK-E006', severity: 'error', message: problem }),
      );
      return 2;
    }
    const abs = resolve(projectDir, ...path.split('/'));
    if (!abs.startsWith(projectDir + sep)) {
      console.error(`vcs packs create: file '${path}' nằm ngoài dự án`);
      return 2;
    }
    const st = await lstat(abs).catch(() => null);
    if (st === null || !st.isFile() || st.isSymbolicLink() || st.nlink > 1) {
      console.error(
        `vcs packs create: file '${path}' không đọc được hoặc là symlink/hardlink`,
      );
      return 3;
    }
    files.push({ path, data: await readFile(abs) });
  }
  let created;
  try {
    created = createPackZip(
      {
        id: opts.id ?? '',
        version: opts.version ?? '',
        title: { vi: opts.titleVi ?? '', en: opts.titleEn ?? '' },
        files,
      },
      VALIDATE_OPTS,
    );
  } catch (err) {
    if (err instanceof PackError) {
      console.error(formatDiagnostic(err.diagnostic));
      return 2;
    }
    throw err;
  }
  const out = resolve(opts.out ?? '');
  const existingOut = await lstat(out).catch(() => null);
  if (existingOut !== null && opts.force !== true) {
    console.error(`vcs packs create: '${opts.out ?? ''}' đã tồn tại — thêm --force để ghi đè tường minh`);
    return 3;
  }
  await writeFile(out, created.zip);
  if (opts.json === true) {
    console.log(
      JSON.stringify(
        { id: opts.id, version: opts.version, out, size: created.zip.length },
        null,
        2,
      ),
    );
  } else {
    console.log(
      `đã tạo pack ${opts.id ?? ''}@${opts.version ?? ''} → ${out} (${String(created.zip.length)} byte, kèm pack.yaml + SHA256SUMS)`,
    );
  }
  return 0;
}
