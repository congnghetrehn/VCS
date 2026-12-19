// Test CLI vcs workspace export|import (P6.0.5 parity UI).
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WorkspaceService } from '@vcs/server';
import { workspaceExportCommand, workspaceImportCommand } from './workspace.js';

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'vcs-cli-ws-'));
}

function makeWorkspace(): string {
  const dir = tmp();
  new WorkspaceService(dir).create({
    id: 'a',
    name: 'A',
    language: 'vi',
    seed: 1,
    stepMs: 10,
    controller: 'demo-loopback',
    template: 'empty',
  });
  return dir;
}

describe('vcs workspace export|import', () => {
  it('export → import id mới exit 0, dự án xuất hiện trong workspace', async () => {
    const dir = makeWorkspace();
    const zip = join(tmp(), 'a.zip');
    expect(await workspaceExportCommand(dir, 'a', { out: zip })).toBe(0);
    expect(existsSync(zip)).toBe(true);
    expect(await workspaceImportCommand(dir, zip, { id: 'b' })).toBe(0);
    expect(new WorkspaceService(dir).list().map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('thiếu tham số → exit 3; dự án không tồn tại → exit 3; id trùng → exit 2', async () => {
    const dir = makeWorkspace();
    expect(await workspaceExportCommand(dir, 'a', {})).toBe(3);
    expect(await workspaceExportCommand(dir, 'zzz', { out: join(tmp(), 'x.zip') })).toBe(3);
    const zip = join(tmp(), 'a.zip');
    expect(await workspaceExportCommand(dir, 'a', { out: zip })).toBe(0);
    expect(await workspaceImportCommand(dir, zip, { id: 'a' })).toBe(2);
    expect(await workspaceImportCommand(dir, join(tmp(), 'khong.zip'), { id: 'b' })).toBe(3);
  });
});
