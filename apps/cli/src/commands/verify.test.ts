// Test CLI `vcs verify library|preview|copy` (M6 §9.1, P6.3.1) trên
// bản sao crusher thật: exit code 0/2/3, copy + audit store, parity API.

import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  verifyBuilderValidateCommand,
  verifyCopyCommand,
  verifyCoverageCommand,
  verifyGenerateCommand,
  verifyLibraryCommand,
  verifyPreviewCommand,
  verifySequencesListCommand,
  verifySequencesPreviewCommand,
  verifySequencesValidateCommand,
} from './verify.js';

const ROOT = fileURLToPath(new URL('../../../..', import.meta.url));
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'vcs-cli-verify-'));
  cpSync(join(ROOT, 'examples', 'crusher-sequence'), dir, { recursive: true });
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe('vcs verify', () => {
  it('library exit 0, sai dir exit 3', () => {
    expect(verifyLibraryCommand(dir)).toBe(0);
    expect(verifyLibraryCommand(undefined)).toBe(3);
    expect(verifyLibraryCommand(join(dir, 'khong-co'))).toBe(3);
  });

  it('preview có test exit 0; unavailable/unbound exit 2; thiếu tham số exit 3', () => {
    expect(verifyPreviewCommand(dir, 'core.motor.start_stop', { equipment: 'CR01' })).toBe(0);
    expect(verifyPreviewCommand(dir, 'core.sequence.group_start')).toBe(2);
    expect(verifyPreviewCommand(dir, 'core.motor.start_stop', { equipment: 'BIN01' })).toBe(2);
    expect(verifyPreviewCommand(dir, undefined)).toBe(3);
    expect(
      verifyPreviewCommand(dir, 'core.analog.high_value', {
        equipment: 'CT01',
        param: ['sourceValue=abc'],
      }),
    ).toBe(3);
  });

  it('copy ghi scenarios/ + derivedFrom; copy lại exit 2; core.* đích exit 2', () => {
    expect(verifyCopyCommand(dir, 'core.motor.start_stop')).toBe(0);
    const path = join(dir, 'scenarios', 'project.motor.start_stop.yaml');
    expect(existsSync(path)).toBe(true);
    expect(readFileSync(path, 'utf8')).toContain('derivedFrom:');
    expect(verifyCopyCommand(dir, 'core.motor.start_stop')).toBe(2);
    expect(verifyCopyCommand(dir, 'core.motor.start_stop', { id: 'core.motor.evil' })).toBe(2);
    expect(verifyCopyCommand(dir, 'core.comms.smoke')).toBe(2);
    // Id đích sai dạng qua CLI (không qua schema API) cũng bị chặn.
    expect(verifyCopyCommand(dir, 'core.motor.start_stop', { id: 'a/b.c' })).toBe(2);
    expect(existsSync(join(dir, 'scenarios', 'a'))).toBe(false);
  });

  it('preview template không kỳ vọng → exit 2 (VF-E008), không PASS giả', () => {
    mkdirSync(join(dir, 'scenarios'), { recursive: true });
    writeFileSync(
      join(dir, 'scenarios', 'project.probe.log_only.yaml'),
      [
        'kind: template',
        'id: project.probe.log_only',
        'version: 1',
        'title: { vi: "Probe", en: "Probe" }',
        'category: equipment/motor',
        'severity: minor',
        'applicability: { models: [motor_dol] }',
        'steps: [{ log: "hello" }]',
        '',
      ].join('\n'),
    );
    expect(verifyPreviewCommand(dir, 'project.probe.log_only', { equipment: 'CR01' })).toBe(2);
  });

  it('sequences list/validate/preview crusher UNBOUND exit 2, sai tham số exit 3 (P6.3.2)', () => {
    expect(verifySequencesListCommand(dir)).toBe(0);
    expect(verifySequencesListCommand(dir, { json: true })).toBe(0);
    expect(verifySequencesListCommand(undefined)).toBe(3);
    expect(verifySequencesValidateCommand(dir, undefined)).toBe(0);
    expect(verifySequencesValidateCommand(dir, 'crusher')).toBe(0);
    expect(verifySequencesValidateCommand(dir, 'khong-co')).toBe(2);
    // Crusher chưa bindings groups → GS UNBOUND exit 2 (không sinh giả).
    expect(verifySequencesPreviewCommand(dir, 'crusher')).toBe(2);
    expect(verifySequencesPreviewCommand(dir, 'crusher', { case: 'GS-01', json: true })).toBe(2);
    expect(verifySequencesPreviewCommand(dir, 'crusher', { case: 'GS-99' })).toBe(3);
    expect(verifySequencesPreviewCommand(dir, undefined)).toBe(3);
    // Library preview perSequence parity: thiếu sequenceId exit 2,
    // có sequenceId crusher UNBOUND exit 2.
    expect(verifyPreviewCommand(dir, 'core.sequence.group_start', { sequence: 'crusher' })).toBe(2);
  });

  it('sequences validate sequence hỏng exit 2 SEQ-E001', () => {
    writeFileSync(join(dir, 'sequences', 'broken.yaml'), 'id: [hong\n');
    expect(verifySequencesValidateCommand(dir, undefined)).toBe(2);
    expect(verifySequencesListCommand(dir)).toBe(2);
  });
});

describe('vcs verify generate|coverage (P6.3.3)', () => {
  const motorTemplates =
    'core.motor.start_stop,core.motor.start_inhibit,core.motor.trip_overload,core.motor.no_feedback,core.motor.local_mode,core.motor.abort_starting,core.motor.contactor_stuck';

  it('generate preview exit 0; --check drift legacy exit 2; sai tham số exit 3', () => {
    expect(
      verifyGenerateCommand(dir, { templates: motorTemplates, sequences: 'none' }),
    ).toBe(0);
    expect(verifyGenerateCommand(dir, { check: true })).toBe(2);
    expect(verifyGenerateCommand(undefined)).toBe(3);
    expect(verifyGenerateCommand(dir, { dedupe: 'sai' })).toBe(3);
    expect(verifyGenerateCommand(dir, { apply: true })).toBe(3);
  });

  it('apply --yes tick xóa superseded → scenario+manifest, check exit 0', () => {
    const legacy = [
      'AF01', 'BC01', 'BC02', 'BC03', 'CR01', 'FN01', 'OP01',
    ].map((eq) => `tests/generated/motor/${eq}.test.yaml`);
    expect(
      verifyGenerateCommand(dir, {
        templates: motorTemplates,
        sequences: 'none',
        apply: true,
        yes: true,
        delete: legacy.join(','),
      }),
    ).toBe(0);
    expect(existsSync(join(dir, 'tests/generated/scenario/CR01.test.yaml'))).toBe(true);
    expect(existsSync(join(dir, 'tests/generated/motor/CR01.test.yaml'))).toBe(false);
    expect(existsSync(join(dir, 'tests/generated/manifest.yaml'))).toBe(true);
    expect(verifyGenerateCommand(dir, { check: true })).toBe(0);
  });

  it('apply không tick xóa → exit 2 skipped, legacy giữ nguyên', () => {
    expect(
      verifyGenerateCommand(dir, {
        templates: motorTemplates,
        sequences: 'none',
        apply: true,
        yes: true,
      }),
    ).toBe(2);
    expect(existsSync(join(dir, 'tests/generated/motor/CR01.test.yaml'))).toBe(true);
  });

  it('coverage exit 0 dưới ngưỡng (chỉ cảnh báo) + export csv/xlsx; sai export exit 3', async () => {
    mkdirSync(join(dir, 'verify'), { recursive: true });
    writeFileSync(
      join(dir, 'verify', 'verify.yaml'),
      'schemaVersion: 1\ncoverage:\n  thresholds:\n    ce: 90\n',
      'utf8',
    );
    expect(await verifyCoverageCommand(dir)).toBe(0);
    const csvOut = join(dir, 'coverage.csv');
    expect(await verifyCoverageCommand(dir, { export: 'csv', out: csvOut })).toBe(0);
    expect(readFileSync(csvOut, 'utf8')).toContain('kind,id,label');
    const xlsxOut = join(dir, 'coverage.xlsx');
    expect(await verifyCoverageCommand(dir, { export: 'xlsx', out: xlsxOut })).toBe(0);
    expect(readFileSync(xlsxOut).subarray(0, 2).toString()).toBe('PK');
    expect(await verifyCoverageCommand(dir, { export: 'pdf', out: 'x' })).toBe(3);
    expect(await verifyCoverageCommand(undefined)).toBe(3);
  });
});

describe('vcs verify builder validate (P6.3.4)', () => {
  it('file hợp lệ exit 0, file lỗi exit 2, sai tham số exit 3', () => {
    mkdirSync(join(dir, 'tests/manual'), { recursive: true });
    writeFileSync(
      join(dir, 'tests/manual/cli-demo.test.yaml'),
      'suite: cli-demo\ntests:\n  - id: CLI-DEMO\n    steps:\n      - log: hi\n',
      'utf8',
    );
    expect(verifyBuilderValidateCommand(dir, 'tests/manual/cli-demo.test.yaml')).toBe(0);
    expect(
      verifyBuilderValidateCommand(dir, join(dir, 'tests/manual/cli-demo.test.yaml'), {
        json: true,
      }),
    ).toBe(0);
    writeFileSync(
      join(dir, 'tests/manual/cli-bad.test.yaml'),
      'suite: cli-bad\ntests:\n  - id: CLI-BAD\n    steps:\n      - inject: { equipment: CR01 }\n',
      'utf8',
    );
    expect(verifyBuilderValidateCommand(dir, 'tests/manual/cli-bad.test.yaml')).toBe(2);
    expect(verifyBuilderValidateCommand(dir, 'tests/manual/khong-co.test.yaml')).toBe(2);
    expect(verifyBuilderValidateCommand(undefined, 'x.test.yaml')).toBe(3);
    expect(verifyBuilderValidateCommand(dir, undefined)).toBe(3);
    expect(verifyBuilderValidateCommand(dir, '../ngoai.test.yaml')).toBe(3);
  });
});
