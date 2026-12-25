// Test CLI vcs alarms validate|suggest (P6.4.1): exit code + preview
// không ghi file.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { alarmsSuggestCommand, alarmsValidateCommand } from './alarms.js';

const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function project(alarmsYaml?: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'vcs-cli-alarms-'));
  dirs.push(dir);
  writeFileSync(
    join(dir, 'vcs.project.yaml'),
    'schemaVersion: 1\nname: Alarm Demo\nlanguage: vi\nseed: 1\nsimulation: { stepMs: 100, plcScanMs: 100 }\ncontrollers:\n  - id: PLC1\n    mode: builtin\n    vendor: siemens\n',
  );
  mkdirSync(join(dir, 'tags'), { recursive: true });
  writeFileSync(
    join(dir, 'tags', 'tags.yaml'),
    `tags:
  - name: TEMP
    type: Real
    area: I
    address: "%IW0"
    controller: PLC1
    signal: { kind: AI, scaling: { rawMin: 0, rawMax: 1000, engMin: 0, engMax: 200, unit: "°C" } }
  - name: FN01_FAULT
    type: Bool
    area: I
    address: "%I0.0"
    controller: PLC1
    signal: { kind: DI }
`,
  );
  if (alarmsYaml !== undefined) {
    mkdirSync(join(dir, 'alarms'), { recursive: true });
    writeFileSync(join(dir, 'alarms', 'alarms.yaml'), alarmsYaml);
  }
  return dir;
}

describe('vcs alarms', () => {
  it('validate chưa có file exit 0; file đạt exit 0; khóa lạ exit 2', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await alarmsValidateCommand(project())).toBe(0);
    expect(
      await alarmsValidateCommand(
        project(`classes: { warning: { priority: 3, color: token:warn } }
alarms:
  - { id: ALM_FN, source: FN01_FAULT, type: discrete, class: warning, message: { vi: x, en: y } }
`),
      ),
    ).toBe(0);
    expect(
      await alarmsValidateCommand(
        project(`classes: { warning: { priority: 3, color: token:warn } }
alarms:
  - { id: ALM_FN, source: FN01_FAULT, type: discrete, limt: 1, class: warning, message: { vi: x, en: y } }
`),
      ),
    ).toBe(2);
  });

  it('suggest preview exit 0 và không tạo alarms.yaml', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const dir = project();
    expect(await alarmsSuggestCommand(dir)).toBe(0);
    expect(existsSync(join(dir, 'alarms', 'alarms.yaml'))).toBe(false);
    const out = log.mock.calls.map((c) => String(c[0])).join('\n');
    expect(out).toContain('ALM_TEMP_H');
    expect(out).toContain('ALM_FN01_FAULT');
  });
});
