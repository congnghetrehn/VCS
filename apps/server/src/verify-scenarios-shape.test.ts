// Regression HOTFIX 2026-12-24 (Problems triage §2.4): namespace
// scenarios/ chứa hai định dạng — plant scenario M2 legacy
// (name/simulation/steps/expects, CLI `vcs plant` chạy) và verify
// template P6.3 (kind: template). VerifyService không được parse plant
// scenario thành template (52 VF-E001 báo sai ở motor-interlock);
// BuilderService không liệt kê plant scenario như template. File có
// kind, file lai, file không khớp hình nào vẫn báo VF-E001 như cũ —
// không im lặng nuốt file hỏng.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ScenarioProjectLibrary } from '@vcs/testing';
import { BuilderService } from './builder-service.js';
import { VerifyService } from './verify-service.js';

const dirs: string[] = [];

afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function projectWithScenarios(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'vcs-scenarios-shape-'));
  dirs.push(dir);
  await mkdir(join(dir, 'scenarios'), { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    await writeFile(join(dir, 'scenarios', name), text, 'utf8');
  }
  return dir;
}

function vfE001(dir: string) {
  return new VerifyService(dir)
    .diagnostics()
    .filter((d) => d.code === 'VF-E001');
}

const LEGACY_PLANT = [
  'name: a-normal-overload',
  'simulation: { stepMs: 10, plcScanMs: 10 }',
  'steps:',
  '  - { at: 0, set: { STOP_OK: true } }',
  'expects:',
  '  - { at: 0, tags: { RUN_CMD: false } }',
  '',
].join('\n');

describe('verify-service — phân biệt hình dạng scenarios/*.yaml', () => {
  it('plant scenario legacy (name+simulation+steps+expects) không VF-E001', async () => {
    const dir = await projectWithScenarios({ 'a-normal.yaml': LEGACY_PLANT });
    expect(vfE001(dir)).toEqual([]);
  });

  it('plant scenario legacy thiếu simulation (name+steps+expects) không VF-E001', async () => {
    const dir = await projectWithScenarios({
      'b.yaml': 'name: b\nsteps:\n  - { at: 0, set: { A: true } }\nexpects:\n  - { at: 0, tags: { A: true } }\n',
    });
    expect(vfE001(dir)).toEqual([]);
  });

  it('plant scenario legacy thiếu expects (name+steps+simulation) không VF-E001', async () => {
    const dir = await projectWithScenarios({
      'c.yaml': 'name: c\nsimulation: { stepMs: 10 }\nsteps:\n  - { at: 0, set: { A: true } }\n',
    });
    expect(vfE001(dir)).toEqual([]);
  });

  it('kind: template hỏng vẫn VF-E001', async () => {
    const dir = await projectWithScenarios({
      'broken.yaml': 'kind: template\nid: project.broken\n',
    });
    const diags = vfE001(dir);
    expect(diags.length).toBeGreaterThan(0);
    expect(diags.every((d) => d.file === 'scenarios/broken.yaml')).toBe(true);
  });

  it('file lai kind: template + hình plant vẫn parse template và báo VF-E001', async () => {
    const dir = await projectWithScenarios({
      'hybrid.yaml': `kind: template\n${LEGACY_PLANT}`,
    });
    expect(vfE001(dir).length).toBeGreaterThan(0);
  });

  it('file không khớp hình nào vẫn VF-E001 (không nuốt im lặng)', async () => {
    const dir = await projectWithScenarios({
      'junk.yaml': 'foo: bar\nbaz: 1\n',
      // name+steps nhưng thiếu cả expects lẫn simulation: chưa đủ hình legacy.
      'half.yaml': 'name: half\nsteps:\n  - { at: 0, set: { A: true } }\n',
      'scalar.yaml': 'chỉ là một chuỗi\n',
    });
    const files = new Set(vfE001(dir).map((d) => d.file));
    expect(files).toEqual(
      new Set(['scenarios/junk.yaml', 'scenarios/half.yaml', 'scenarios/scalar.yaml']),
    );
  });

  it('YAML hỏng cú pháp trong scenarios/ vẫn VF-E001', async () => {
    const dir = await projectWithScenarios({ 'bad.yaml': 'name: [hỏng\n' });
    expect(vfE001(dir).length).toBeGreaterThan(0);
  });
});

describe('ScenarioProjectLibrary — nguồn Problems thứ hai cùng lớp', () => {
  it('legacy plant scenario không VF-E001, template hỏng vẫn VF-E001', async () => {
    const dir = await projectWithScenarios({
      'a-normal.yaml': LEGACY_PLANT,
      'broken.yaml': 'kind: template\nid: project.broken\n',
    });
    const diags = new ScenarioProjectLibrary(dir)
      .diagnostics()
      .filter((d) => d.code === 'VF-E001');
    expect(diags.length).toBeGreaterThan(0);
    expect(new Set(diags.map((d) => d.file))).toEqual(new Set(['scenarios/broken.yaml']));
  });
});

describe('builder-service — summaries không nhận plant scenario là template', () => {
  it('legacy plant scenario bị loại khỏi summaries, template thật vẫn liệt kê', async () => {
    const dir = await projectWithScenarios({
      'a-normal.yaml': LEGACY_PLANT,
      'project.demo.yaml': 'kind: template\nid: project.demo\nversion: 1\n',
    });
    const { tests: summaries } = new BuilderService(dir).listTests();
    const scenarioSummaries = summaries.filter((s) => s.path.startsWith('scenarios/'));
    expect(scenarioSummaries.map((s) => s.path)).toEqual(['scenarios/project.demo.yaml']);
    expect(scenarioSummaries[0]?.source).toBe('template');
  });
});
