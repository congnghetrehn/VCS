// ScenarioProjectLibrary trên bản sao crusher-sequence thật (P6.3.1):
// library/preview/copy/shadow/sets/unavailable — nguồn chung API+CLI.

import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ScenarioLibraryError, ScenarioProjectLibrary } from './project-library.js';

const ROOT = join(import.meta.dirname, '..', '..', '..', '..');
let dir: string;
let lib: ScenarioProjectLibrary;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'vcs-p631-'));
  cpSync(join(ROOT, 'examples', 'crusher-sequence'), dir, { recursive: true });
  lib = new ScenarioProjectLibrary(dir);
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('ScenarioProjectLibrary (crusher thật)', () => {
  it('library: 33 template lõi, sets mặc định, applicableEquipment thật', () => {
    const r = lib.library();
    expect(r.templates).toHaveLength(33);
    expect(r.setsFromFile).toBe(false);
    expect(r.sets.map((s) => s.id)).toEqual(['smoke', 'regression', 'fat', 'sat']);
    const startStop = r.templates.find((t) => t.id === 'core.motor.start_stop');
    expect(startStop?.applicableEquipment).toContain('CR01');
    expect(startStop?.applicableEquipment).toContain('AF01');
    const seq = r.templates.find((t) => t.id === 'core.sequence.group_start');
    expect(seq?.unavailable).toBeUndefined();
    expect(seq?.generates).toBe('perSequence');
    expect(seq?.applicableEquipment).toEqual([]);
    const fat = r.sets.find((s) => s.id === 'fat');
    expect(fat?.matchedTemplateIds).toContain('core.motor.start_stop');
  });

  it('preview motor CR01 ra YAML DSL + test; params sai VF-E003/400', () => {
    const r = lib.preview({ templateId: 'core.motor.start_stop', equipmentId: 'CR01' });
    expect(r.tests.map((t) => t.id)).toEqual(['CR01_start_stop']);
    expect(r.yaml).toContain('CR01_start_stop');
    expect(r.unbound).toEqual([]);
    expect(() =>
      lib.preview({
        templateId: 'core.motor.start_stop',
        equipmentId: 'CR01',
        params: { khongKhai: 1 },
      }),
    ).toThrow(ScenarioLibraryError);
    try {
      lib.preview({ templateId: 'core.motor.start_stop', equipmentId: 'BIN01' });
    } catch {
      throw new Error('không áp dụng phải là unbound 200, không throw');
    }
    const unbound = lib.preview({ templateId: 'core.motor.start_stop', equipmentId: 'BIN01' });
    expect(unbound.tests).toEqual([]);
    expect(unbound.unbound[0]?.code).toBe('VF-E004');
  });

  it('preview unavailable: VF-W001 + 0 test; template lạ VF-E005/404', () => {
    const r = lib.preview({ templateId: 'core.alarm.trigger_ack' });
    expect(r.tests).toEqual([]);
    expect(r.yaml).toBe('');
    expect(r.diagnostics[0]?.code).toBe('VF-W001');
    try {
      lib.preview({ templateId: 'core.nope.nope', equipmentId: 'CR01' });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ScenarioLibraryError);
      expect((err as ScenarioLibraryError).status).toBe(404);
      expect((err as ScenarioLibraryError).diagnostic.code).toBe('VF-E005');
    }
  });

  it('copy vào scenarios/ kèm derivedFrom; ghi đè cần etag; cấm core.*', () => {
    const r = lib.copy({ templateId: 'core.motor.start_stop' });
    expect(r.id).toBe('project.motor.start_stop');
    expect(r.path).toBe('scenarios/project.motor.start_stop.yaml');
    const text = readFileSync(join(dir, 'scenarios', 'project.motor.start_stop.yaml'), 'utf8');
    expect(text).toContain('derivedFrom:');
    expect(text).toContain('core.motor.start_stop');
    // Library đọc lại thấy bản sao dự án.
    const after = lib.library();
    expect(after.templates).toHaveLength(34);
    expect(after.templates.find((t) => t.id === 'project.motor.start_stop')?.source).toBe('project');
    // Copy lại không etag → 409 VF-E006; có etag đúng → ghi đè được.
    try {
      lib.copy({ templateId: 'core.motor.start_stop' });
      expect.unreachable();
    } catch (err) {
      expect((err as ScenarioLibraryError).status).toBe(409);
      expect((err as ScenarioLibraryError).diagnostic.code).toBe('VF-E006');
    }
    const again = lib.copy({ templateId: 'core.motor.start_stop', etag: r.etag });
    expect(again.etag).toBe(r.etag);
    // Id đích core.* bị cấm; unavailable không copy giả.
    try {
      lib.copy({ templateId: 'core.motor.start_stop', newId: 'core.motor.evil' });
      expect.unreachable();
    } catch (err) {
      expect((err as ScenarioLibraryError).diagnostic.code).toBe('VF-E002');
    }
    try {
      lib.copy({ templateId: 'core.comms.smoke' });
      expect.unreachable();
    } catch (err) {
      expect((err as ScenarioLibraryError).status).toBe(422);
      expect((err as ScenarioLibraryError).diagnostic.code).toBe('VF-W001');
    }
    expect(existsSync(join(dir, 'scenarios', 'project.comms.smoke.yaml'))).toBe(false);
  });

  it('copy id đích sai dạng bị chặn VF-E002, không tạo file (gate P6.3.1)', () => {
    // CLI không qua schema API nên lõi phải tự kiểm: slash tạo thư mục con
    // vô hình, hoa/khoảng trắng tạo template không nạp lại được.
    for (const bad of ['a/b.c', 'UPPER.Case.x', 'has space.x', 'single', 'x..y', '.hidden.x', 'C:/evil.x', '../../evil.x']) {
      try {
        lib.copy({ templateId: 'core.motor.start_stop', newId: bad });
        expect.unreachable(bad);
      } catch (err) {
        expect((err as ScenarioLibraryError).status, bad).toBe(400);
        expect((err as ScenarioLibraryError).diagnostic.code, bad).toBe('VF-E002');
      }
    }
    expect(existsSync(join(dir, 'scenarios'))).toBe(false);
  });

  it('copy trùng id template dự án ở file khác → VF-E002/409, không ok giả', () => {
    mkdirSync(join(dir, 'scenarios'), { recursive: true });
    writeFileSync(
      join(dir, 'scenarios', 'other-name.yaml'),
      [
        'kind: template',
        'id: project.motor.start_stop',
        'version: 3',
        'title: { vi: "Ban tay", en: "Manual" }',
        'category: equipment/motor',
        'severity: minor',
        'applicability: { models: [motor_dol] }',
        'steps:',
        '  - expect:',
        '      - { assert: "true" }',
        '',
      ].join('\n'),
    );
    try {
      lib.copy({ templateId: 'core.motor.start_stop' });
      expect.unreachable();
    } catch (err) {
      expect((err as ScenarioLibraryError).status).toBe(409);
      expect((err as ScenarioLibraryError).diagnostic.code).toBe('VF-E002');
    }
    expect(existsSync(join(dir, 'scenarios', 'project.motor.start_stop.yaml'))).toBe(false);
  });

  it('template dự án shadow id core bị loại VF-E002; verify/sets.yaml đọc thật', () => {
    mkdirSync(join(dir, 'scenarios'), { recursive: true });
    writeFileSync(
      join(dir, 'scenarios', 'shadow.yaml'),
      [
        'kind: template',
        'id: core.motor.start_stop',
        'version: 9',
        'title: { vi: "Shadow", en: "Shadow" }',
        'category: equipment/motor',
        'severity: minor',
        'applicability: { models: [motor_dol] }',
        'steps: [{ log: "x" }]',
        '',
      ].join('\n'),
    );
    mkdirSync(join(dir, 'verify'), { recursive: true });
    writeFileSync(
      join(dir, 'verify', 'sets.yaml'),
      [
        'schemaVersion: 1',
        'sets:',
        '  - id: chi-motor',
        '    categories: [equipment/motor]',
        '',
      ].join('\n'),
    );
    const r = lib.library();
    expect(r.templates).toHaveLength(33);
    expect(r.diagnostics.some((d) => d.code === 'VF-E002')).toBe(true);
    expect(r.setsFromFile).toBe(true);
    expect(r.sets).toHaveLength(1);
    expect(r.sets[0]?.matchedTemplateIds).toHaveLength(7);
  });

  it('perSequence: copy bị chặn VF-E002; preview id lệch tên file SEQ-E002 (gate)', () => {
    try {
      lib.copy({ templateId: 'core.sequence.group_start' });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ScenarioLibraryError);
      expect((err as ScenarioLibraryError).status).toBe(422);
      expect((err as ScenarioLibraryError).diagnostic.code).toBe('VF-E002');
    }
    expect(existsSync(join(dir, 'scenarios', 'project.sequence.group_start.yaml'))).toBe(false);
    // File sequences/other.yaml mang id crusher: preview theo 'other'
    // không được sinh test cho crusher (SEQ-E002).
    const text = readFileSync(join(dir, 'sequences', 'crusher.yaml'), 'utf8');
    writeFileSync(join(dir, 'sequences', 'other.yaml'), text);
    try {
      lib.preview({ templateId: 'core.sequence.group_start', sequenceId: 'other' });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ScenarioLibraryError);
      expect((err as ScenarioLibraryError).diagnostic.code).toBe('SEQ-E002');
    }
    try {
      lib.preview({ templateId: 'core.sequence.group_start', sequenceId: '../tests/bindings' });
      expect.unreachable();
    } catch (err) {
      expect((err as ScenarioLibraryError).diagnostic.code).toBe('SEQ-E006');
    }
  });
});
