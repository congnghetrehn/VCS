// Test CLI vcs training validate|score (P6.4.6): exit code, strict
// YAML, critical fail, action map resolve sự kiện thô.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { trainingScoreCommand, trainingValidateCommand } from './training.js';

const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const ACTIONS = `actions:
  - { name: "ackAlarm(ALM_FN)", match: { ackAlarm: ALM_FN } }
  - { name: "stop(AF01)", match: { tag: HMI_STOP, equals: true } }
`;
const SCENARIO = `id: tr_demo
title: { vi: "Demo", en: "Demo" }
passScore: 70
scoring:
  - { id: r1, title: { vi: "Ack", en: "Ack" }, weight: 50, kind: response,
      trigger: { alarm: ALM_FN }, expect: "ackAlarm(ALM_FN)", within: 30s }
  - { id: r2, title: { vi: "Không stop sớm", en: "No early stop" }, weight: 50, kind: avoid,
      critical: true, forbid: { action: "stop(AF01)" },
      whileTag: { tag: RUNNING, equals: true } }
`;

function project(scenario = SCENARIO, actions = ACTIONS): string {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-cli-training-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'training', 'scenarios'), { recursive: true });
  writeFileSync(join(dir, 'training', 'actions.yaml'), actions);
  writeFileSync(join(dir, 'training', 'scenarios', 'tr_demo.yaml'), scenario);
  return dir;
}

describe('vcs training', () => {
  it('validate đạt exit 0; khóa lạ exit 2; action chưa khai exit 2', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await trainingValidateCommand(project())).toBe(0);
    expect(await trainingValidateCommand(project(SCENARIO.replace('passScore', 'passScroe')))).toBe(
      2,
    );
    expect(await trainingValidateCommand(project(SCENARIO, 'actions: []\n'))).toBe(2);
    const empty = mkdtempSync(join(tmpdir(), 'vcs-cli-training-empty-'));
    dirs.push(empty);
    expect(await trainingValidateCommand(empty)).toBe(0);
  });

  it('score pass exit 0; critical vi phạm exit 2 dù đủ điểm còn lại', async () => {
    const logs: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((m?: unknown) => {
      logs.push(String(m));
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const dir = project();
    const scenarioPath = join(dir, 'training', 'scenarios', 'tr_demo.yaml');
    const actionsPath = join(dir, 'training', 'actions.yaml');
    const passEvents = join(dir, 'pass.json');
    writeFileSync(
      passEvents,
      JSON.stringify([
        { kind: 'alarm', id: 'ALM_FN', state: 'active', simMs: 10000 },
        { kind: 'ackAlarm', alarmId: 'ALM_FN', simMs: 20000 },
      ]),
    );
    expect(await trainingScoreCommand(scenarioPath, passEvents, { actions: actionsPath })).toBe(0);
    expect(logs.join('\n')).toContain('PASS');

    const critEvents = join(dir, 'crit.json');
    writeFileSync(
      critEvents,
      JSON.stringify([
        { kind: 'tag', tag: 'RUNNING', value: true, simMs: 0 },
        { kind: 'alarm', id: 'ALM_FN', state: 'active', simMs: 10000 },
        { kind: 'ackAlarm', alarmId: 'ALM_FN', simMs: 20000 },
        { kind: 'tagWrite', tag: 'HMI_STOP', value: true, simMs: 30000 },
      ]),
    );
    expect(await trainingScoreCommand(scenarioPath, critEvents, { actions: actionsPath })).toBe(2);
    expect(logs.join('\n')).toContain('critical');

    expect(await trainingScoreCommand(join(dir, 'khong-co.yaml'), passEvents)).toBe(3);
    expect(await trainingScoreCommand(undefined, undefined)).toBe(3);
  });

  it('gate probe: validate thư mục không tồn tại exit 3; score sự kiện thô thiếu trường exit 2', async () => {
    const errors: string[] = [];
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation((m?: unknown) => {
      errors.push(String(m));
    });
    expect(await trainingValidateCommand(join(tmpdir(), 'vcs-khong-ton-tai-p646'))).toBe(3);
    const dir = project();
    const bad = join(dir, 'bad.json');
    writeFileSync(bad, JSON.stringify([{ kind: 'ackAlarm', simMs: 1000 }]));
    expect(
      await trainingScoreCommand(join(dir, 'training', 'scenarios', 'tr_demo.yaml'), bad, {
        actions: join(dir, 'training', 'actions.yaml'),
      }),
    ).toBe(2);
    expect(errors.join('\n')).toContain('sai trường');
    writeFileSync(
      bad,
      JSON.stringify([{ kind: 'ackAlarm', alarmId: 'ALM_FN', simMs: 1000, khoaLa: 1 }]),
    );
    expect(
      await trainingScoreCommand(join(dir, 'training', 'scenarios', 'tr_demo.yaml'), bad, {
        actions: join(dir, 'training', 'actions.yaml'),
      }),
    ).toBe(2);
    expect(errors.join('\n')).toContain('khóa lạ');
  });
});
