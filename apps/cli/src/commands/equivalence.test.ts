// Test CLI equivalence (P6.3.11): validate/run exit 0/2/3 trên
// bản sao crusher thật + recording thật trong store .vcs/.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthLite, ProjectSession, generateRoleToken, resolveServerConfig } from '@vcs/server';
import { equivalenceRunCommand, equivalenceValidateCommand } from './equivalence.js';

const dirs: string[] = [];
const sessions: ProjectSession[] = [];

afterEach(async () => {
  for (const s of sessions.splice(0)) await s.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function setup(): string {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-eq-cli-'));
  dirs.push(dir);
  cpSync(join(process.cwd(), 'examples', 'crusher-sequence'), dir, { recursive: true });
  rmSync(join(dir, '.vcs'), { recursive: true, force: true });
  return dir;
}

function writeDef(dir: string, recordingId: string): void {
  mkdirSync(join(dir, 'verify', 'equivalence'), { recursive: true });
  writeFileSync(
    join(dir, 'verify', 'equivalence', 'EQ-CLI.yaml'),
    [
      'id: EQ-CLI',
      `reference: { kind: recording-trace, recording: ${recordingId} }`,
      'candidate: { kind: controller, controller: PLC1 }',
      `inputs: { mode: openLoop, source: { recording: ${recordingId} } }`,
      "compare: { tags: ['FN01_RUN_CMD'] }",
      '',
    ].join('\n'),
    'utf8',
  );
}

describe('vcs equivalence validate|run', () => {
  it('recording thật → validate 0, run identical 0, sửa logic run 2', async () => {
    const dir = setup();
    const hashes: Record<string, string> = {};
    for (const role of ['engineer', 'witness', 'instructor', 'trainee'] as const) {
      hashes[role] = generateRoleToken(role).hash;
    }
    const session = await ProjectSession.open('crusher-sequence', dir, {
      auth: new AuthLite({ bindHost: '127.0.0.1', tokenHashes: hashes }),
      config: resolveServerConfig({ port: 0 }),
      noComms: true,
    });
    sessions.push(session);
    const eng = { actor: 'eng', role: 'engineer' as const, via: 'localhost' as const };
    const started = session.recordings.start(eng, 'eq-cli');
    expect(session.service.tagWrite('ESTOP_OK', true).ok).toBe(true);
    expect(session.service.tagWrite('STOP_FN01', true).ok).toBe(true);
    expect(session.service.tagWrite('START_FN01', true).ok).toBe(true);
    expect(session.service.step(30).ok).toBe(true);
    await session.recordings.stop(eng);
    await session.close();
    sessions.splice(sessions.indexOf(session), 1);

    writeDef(dir, started.id);
    expect(await equivalenceValidateCommand(dir, { id: 'EQ-CLI' })).toBe(0);
    expect(await equivalenceValidateCommand(dir, {})).toBe(0);
    expect(await equivalenceRunCommand(dir, { id: 'EQ-CLI' })).toBe(0);

    const ob1 = join(dir, 'plc', 'OB1.scl');
    writeFileSync(
      ob1,
      readFileSync(ob1, 'utf8').replace('#mFn01 := "ESTOP_OK";', '#mFn01 := NOT "ESTOP_OK";'),
      'utf8',
    );
    expect(await equivalenceRunCommand(dir, { id: 'EQ-CLI' })).toBe(2);
  }, 180000);

  it('tham số sai exit 3; định nghĩa treo/không có exit 2', async () => {
    const dir = setup();
    writeDef(dir, 'rec-khong-co');
    expect(await equivalenceValidateCommand(undefined, {})).toBe(3);
    expect(await equivalenceRunCommand(dir, {})).toBe(3);
    expect(await equivalenceRunCommand(undefined, { id: 'EQ-CLI' })).toBe(3);
    expect(await equivalenceValidateCommand(dir, { id: 'EQ-CLI' })).toBe(2);
    expect(await equivalenceValidateCommand(dir, { id: 'KHONG-CO' })).toBe(2);
    expect(await equivalenceRunCommand(dir, { id: 'EQ-CLI' })).toBe(2);
  }, 120000);
});
