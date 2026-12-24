// Test CLI `vcs process validate|run|golden` (P6.5.2 Q3=A):
// exit 0/2/3, đồ thị tính tay, vòng đại số PRC-E010, golden DSL
// built-in pass + sửa tay fail, pack chứa DSL, tham số sai.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { MOTOR_DOL_DSL_YAML, buildSha256Sums } from '@vcs/packs';
import {
  processGoldenCommand,
  processRunCommand,
  processValidateCommand,
} from './process.js';

const dirs: string[] = [];
let logSpy: MockInstance<typeof console.log>;
let errorSpy: MockInstance<typeof console.error>;

beforeEach(() => {
  logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  logSpy.mockRestore();
  errorSpy.mockRestore();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function projectWithGraph(yaml: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-cli-process-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'plant'), { recursive: true });
  writeFileSync(join(dir, 'plant', 'process.yaml'), yaml);
  return dir;
}

const GRAPH = [
  'kind: processGraph',
  'version: 1',
  'stepMs: 100',
  'inputs:',
  '  - { name: feed, unit: mbar }',
  'blocks:',
  '  - { id: g1, type: Gain, in: "input:feed", params: { k: 2 }, unit: mbar }',
  'outputs:',
  '  - { name: pressure, from: g1.out, unit: mbar }',
  '',
].join('\n');

describe('vcs process CLI', () => {
  it('validate dự án đạt exit 0; vòng đại số exit 2 PRC-E010; thiếu đích/không thấy exit 3', async () => {
    const dir = projectWithGraph(GRAPH);
    expect(await processValidateCommand(dir)).toBe(0);
    expect(await processValidateCommand(join(dir, 'plant', 'process.yaml'))).toBe(0);

    const loopDir = projectWithGraph(
      [
        'kind: processGraph',
        'version: 1',
        'blocks:',
        '  - { id: a, type: Gain, in: b.out, unit: mbar }',
        '  - { id: b, type: Gain, in: a.out, unit: mbar }',
        'outputs:',
        '  - { name: y, from: a.out, unit: mbar }',
        '',
      ].join('\n'),
    );
    expect(await processValidateCommand(loopDir)).toBe(2);
    expect(errorSpy.mock.calls.flat().join('\n')).toContain('PRC-E010');

    expect(await processValidateCommand(undefined)).toBe(3);
    expect(await processValidateCommand(join(dir, 'khong-co'))).toBe(3);
  });

  it('run step-test: feed=21 -> pressure=42 mọi mẫu; thiếu input exit 2; --input sai exit 3', async () => {
    const dir = projectWithGraph(GRAPH);
    expect(
      await processRunCommand(dir, { until: '300ms', input: ['feed=21'], json: true }),
    ).toBe(0);
    const printed = logSpy.mock.calls.flat().join('\n');
    const body = JSON.parse(printed) as {
      samples: Array<{ outputs: Record<string, number> }>;
      diagnostics: Array<{ code: string }>;
      modelApproved: boolean;
    };
    expect(body.samples).toHaveLength(4);
    expect(body.samples.every((s) => s.outputs.pressure === 42)).toBe(true);
    expect(body.diagnostics.map((d) => d.code)).toContain('PRC-W001');
    expect(body.modelApproved).toBe(false);

    expect(await processRunCommand(dir, { until: '100ms' })).toBe(2);
    expect(await processRunCommand(dir, { input: ['feed=abc'] })).toBe(3);
    expect(await processRunCommand(dir, { until: '5x' })).toBe(3);
    expect(await processRunCommand(undefined)).toBe(3);
  });

  it('golden DSL built-in pass exit 0; sửa expect exit 2; pack chứa DSL validate/golden', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vcs-cli-process-golden-'));
    dirs.push(dir);
    const dslPath = join(dir, 'motor-dol.yaml');
    writeFileSync(dslPath, MOTOR_DOL_DSL_YAML);
    expect(await processGoldenCommand(dslPath)).toBe(0);

    writeFileSync(dslPath, MOTOR_DOL_DSL_YAML.replace('speedPct: 40', 'speedPct: 41'));
    expect(await processGoldenCommand(dslPath)).toBe(2);
    expect(errorSpy.mock.calls.flat().join('\n')).toContain('PRC-E007');

    // Pack thư mục chứa DSL nguyên bản + file mô tả catalog.
    const packDir = join(dir, 'acme-dsl');
    mkdirSync(join(packDir, 'equipment-models'), { recursive: true });
    const manifest = [
      'id: acme-dsl',
      'version: 1.0.0',
      'title: { vi: "DSL Acme", en: "Acme DSL" }',
      'provides:',
      '  equipmentModels: ["equipment-models/*.yaml"]',
      'checksums: { algorithm: sha256, file: SHA256SUMS }',
      '',
    ].join('\n');
    const files = [
      { path: 'pack.yaml', data: Buffer.from(manifest) },
      { path: 'equipment-models/motor-dol.yaml', data: Buffer.from(MOTOR_DOL_DSL_YAML) },
      {
        path: 'equipment-models/motor_dol.yaml',
        data: Buffer.from('kind: equipmentModel\nid: motor_dol\nversion: 1.0.0\n'),
      },
    ];
    writeFileSync(join(packDir, 'pack.yaml'), manifest);
    writeFileSync(join(packDir, 'equipment-models', 'motor-dol.yaml'), MOTOR_DOL_DSL_YAML);
    writeFileSync(
      join(packDir, 'equipment-models', 'motor_dol.yaml'),
      'kind: equipmentModel\nid: motor_dol\nversion: 1.0.0\n',
    );
    writeFileSync(join(packDir, 'SHA256SUMS'), buildSha256Sums(files));
    expect(await processValidateCommand(packDir)).toBe(0);
    expect(await processGoldenCommand(packDir)).toBe(0);
    expect(await processGoldenCommand(undefined)).toBe(3);
  });
});

describe('gate độc lập P6.5.2 — regression CLI', () => {
  it('plant/ là symlink -> validate exit 3, không đọc process.yaml ngoài dự án', async () => {
    const outside = mkdtempSync(join(tmpdir(), 'vcs-cli-outside-'));
    dirs.push(outside);
    writeFileSync(join(outside, 'process.yaml'), GRAPH);
    const dir = mkdtempSync(join(tmpdir(), 'vcs-cli-proj-'));
    dirs.push(dir);
    symlinkSync(outside, join(dir, 'plant'), 'junction');
    expect(await processValidateCommand(dir)).toBe(3);
  });

  it('--seed vượt uint32 -> exit 3; --input constructor= cấp đúng đầu vào', async () => {
    const dir = projectWithGraph(
      [
        'kind: processGraph',
        'version: 1',
        'inputs:',
        '  - { name: constructor, unit: mbar }',
        'blocks:',
        '  - { id: g1, type: Gain, in: "input:constructor", params: { k: 2 }, unit: mbar }',
        'outputs:',
        '  - { name: pressure, from: g1.out, unit: mbar }',
        '',
      ].join('\n'),
    );
    expect(await processRunCommand(dir, { seed: '99999999999999999999' })).toBe(3);
    expect(
      await processRunCommand(dir, { durationMs: '0', input: ['constructor=21'], json: true }),
    ).toBe(0);
    const printed = logSpy.mock.calls.map((c) => String(c[0])).join('\n');
    expect(printed).toContain('"pressure": 42');
  });
});
