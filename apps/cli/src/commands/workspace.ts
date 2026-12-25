// Lệnh `vcs workspace export|import` — @vcs/cli (M6 Phụ lục B, P6.0.5).
// Parity với UI danh sách dự án: cùng lõi gói zip của @vcs/server
// (manifest/hash, loại bí mật, chống zip-slip/bomb). Exit: 0 ok,
// 2 gói/dự án không hợp lệ (in Diagnostic), 3 sai tham số.

import { existsSync } from 'node:fs';
import { formatDiagnostic } from '@vcs/schemas';
import { StoreRepo, openStore } from '@vcs/store';
import {
  WorkspaceError,
  WorkspaceService,
  exportProjectPackage,
  importProjectPackage,
} from '@vcs/server';

export interface WorkspaceExportOptions {
  out?: string;
  includeResults?: boolean;
}

export async function workspaceExportCommand(
  workspaceDir: string | undefined,
  projectId: string | undefined,
  opts?: WorkspaceExportOptions,
): Promise<number> {
  if (workspaceDir === undefined || projectId === undefined || opts?.out === undefined) {
    console.error(
      'vcs workspace export: dùng: vcs workspace export <workspace> <projectId> --out <file.zip> [--include-results]',
    );
    return 3;
  }
  try {
    const workspace = new WorkspaceService(workspaceDir);
    const dir = workspace.resolveProjectDir(projectId);
    const summary = workspace.get(projectId);
    const result = await exportProjectPackage({
      projectDir: dir,
      projectId,
      projectName: summary.name,
      includeResults: opts.includeResults === true,
      outPath: opts.out,
    });
    console.log(
      `Đã xuất dự án '${projectId}' (${summary.name}) → ${opts.out}: ` +
        `${String(result.fileCount)} file, ${String(result.size)} byte` +
        (opts.includeResults === true ? ', kèm .vcs (DB snapshot + artifacts)' : ', chỉ định nghĩa'),
    );
    if (result.excludedCount > 0) {
      console.log(
        formatDiagnostic({
          code: 'PJ-W002',
          severity: 'warning',
          message: `đã loại trừ ${String(result.excludedCount)} file bí mật/không đóng gói (vd ${result.excludedSample.join(', ')})`,
        }),
      );
    }
    return 0;
  } catch (err) {
    if (err instanceof WorkspaceError) {
      console.error(formatDiagnostic(err.diagnostic));
      return err.status === 400 || err.status === 404 ? 3 : 2;
    }
    console.error(err instanceof Error ? err.message : String(err));
    return 2;
  }
}

export interface WorkspaceImportOptions {
  id?: string;
}

export async function workspaceImportCommand(
  workspaceDir: string | undefined,
  zipPath: string | undefined,
  opts?: WorkspaceImportOptions,
): Promise<number> {
  if (workspaceDir === undefined || zipPath === undefined || opts?.id === undefined) {
    console.error(
      'vcs workspace import: dùng: vcs workspace import <workspace> <file.zip> --id <projectId>',
    );
    return 3;
  }
  if (!existsSync(zipPath)) {
    console.error(`vcs workspace import: không tìm thấy file zip '${zipPath}'`);
    return 3;
  }
  try {
    const workspace = new WorkspaceService(workspaceDir);
    if (workspace.kind === 'project') {
      console.error(
        'vcs workspace import: thư mục đích là một dự án, không phải workspace — chỉ thư mục workspace chứa nhiều dự án',
      );
      return 3;
    }
    const result = await importProjectPackage({
      zipPath,
      workspaceRoot: workspace.root,
      id: opts.id,
    });
    const summary = workspace.registerImported(opts.id);
    const store = openStore(workspace.resolveProjectDir(opts.id));
    try {
      new StoreRepo(store.driver).appendAudit({
        actor: 'cli',
        role: 'engineer',
        action: 'project.imported',
        entity: opts.id,
        detail: {
          fromProjectId: result.manifest.projectId,
          includeResults: result.manifest.includeResults,
          fileCount: result.fileCount,
          via: 'cli',
        },
      });
    } finally {
      store.close();
    }
    console.log(
      `Đã nhập gói '${result.manifest.projectId}' (${result.manifest.projectName}) thành dự án '${summary.id}' (${summary.name}): ${String(result.fileCount)} file`,
    );
    return 0;
  } catch (err) {
    if (err instanceof WorkspaceError) {
      console.error(formatDiagnostic(err.diagnostic));
      return err.status === 400 || err.status === 404 ? 3 : 2;
    }
    console.error(err instanceof Error ? err.message : String(err));
    return 2;
  }
}
