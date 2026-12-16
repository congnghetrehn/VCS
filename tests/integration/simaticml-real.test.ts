// Test import SimaticML tren 10 file that T-003 V21 — @vcs/vendor-siemens (P5.7).
// Local-only: `skipIf` khi `fixtures-real/T-003-V21/` vang (CI khong co file that).
// Goldens tinh tay tu file that (M1 §3.4 quy tac 3: Real chi can offset chan).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { importSimaticML, type SimaticFile, type SimaticManifest } from '@vcs/vendor-siemens';

const FIXTURES_DIR = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', 'fixtures-real', 'T-003-V21');
const MANIFEST_PATH = join(FIXTURES_DIR, 'manifest.json');
const HAS_FIXTURES = existsSync(MANIFEST_PATH);

function sha256Normalized(text: string): string {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  return createHash('sha256').update(clean.replace(/\r\n/g, '\n'), 'utf8').digest('hex');
}

describe.skipIf(!HAS_FIXTURES)('simaticml-real — 10 file that T-003 V21', () => {
  it('26 tag; 2x W020 (Speed_SP %MD10 vs Tag_5/Tag_6); 0 loi; organization OB1 Main', () => {
    const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as SimaticManifest;
    const files: SimaticFile[] = manifest.files.map((f) => {
      const base = f.path.split('/').pop() as string;
      return { path: f.path, content: readFileSync(join(FIXTURES_DIR, base), 'utf8') };
    });
    const hashes = new Map(files.map((f) => [f.path, sha256Normalized(f.content)]));
    const result = importSimaticML(files, {
      controller: 'PLC_1',
      manifest,
      hashes,
      verifyHashes: true,
      ...(manifest.exportedAtUtc !== undefined ? { generatedAt: manifest.exportedAtUtc } : {}),
    });
    expect(result.tags).toHaveLength(26);
    // Thứ tự tag = thứ tự file trong manifest (Tags_Default cuối cùng):
    // DB_Config, DB_Alarm, DB_Motor_Inst, DB_Valve_Inst rồi mới bảng tag.
    expect(result.tags.map((t) => t.name)).toEqual([
      'DB_Config.Motor.Cmd_Start', 'DB_Config.Motor.Cmd_Stop', 'DB_Config.Motor.Running', 'DB_Config.Motor.Fault',
      'DB_Config.Motor.Speed', 'DB_Config.Speed_Setpoint', 'DB_Config.Count',
      'DB_Alarm.Alarm_High', 'DB_Alarm.Alarm_Low', 'DB_Alarm.Ack',
      'DB_Motor_Inst.Start', 'DB_Motor_Inst.Stop', 'DB_Motor_Inst.Permissive', 'DB_Motor_Inst.Running', 'DB_Motor_Inst.Seal',
      'DB_Valve_Inst.Open_Cmd', 'DB_Valve_Inst.Close_Cmd', 'DB_Valve_Inst.Opened',
      'Start_PB', 'Stop_PB', 'Perm_OK', 'Motor_Run', 'Tag_5', 'Tag_6', 'Reset_PB', 'Speed_SP',
    ]);
    // DB_Config: Speed @2 (Real chi can chan), Speed_Setpoint @6 (initial 1500), Count @10, size 14.
    const byName = new Map(result.tags.map((t) => [t.name, t]));
    expect(byName.get('DB_Config.Motor.Speed')).toMatchObject({ address: 'DB1.DBD2', type: 'Real' });
    expect(byName.get('DB_Config.Speed_Setpoint')).toMatchObject({ address: 'DB1.DBD6', type: 'Real', initial: 1500 });
    expect(byName.get('DB_Config.Count')).toMatchObject({ address: 'DB1.DBD10', type: 'DInt' });
    expect(byName.get('DB_Config.Motor.Cmd_Start')).toMatchObject({ address: 'DB1.DBX0.0' });
    expect(byName.get('DB_Alarm.Alarm_High')).toMatchObject({ address: 'DB2.DBX0.0' });
    expect(byName.get('DB_Motor_Inst.Start')).toMatchObject({ address: 'sym:"DB_Motor_Inst"."Start"' });
    expect(byName.get('DB_Motor_Inst.Running')).toMatchObject({ address: 'sym:"DB_Motor_Inst"."Running"' });
    expect(byName.get('DB_Valve_Inst.Opened')).toMatchObject({ address: 'sym:"DB_Valve_Inst"."Opened"' });
    expect(byName.get('Speed_SP')).toMatchObject({ address: '%MD10', type: 'Real' });
    expect(result.diagnostics.filter((d) => d.code === 'SML-W020')).toHaveLength(2);
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toHaveLength(0);
    expect(result.organization).toEqual([{ ob: 1, block: 'Main' }]);
    expect(result.dbs.map((d) => [d.name, d.number, d.leaves.length, d.size])).toEqual([
      ['DB_Config', 1, 7, 14],
      ['DB_Alarm', 2, 3, 1],
      ['DB_Motor_Inst', 3, 5, 5],
      ['DB_Valve_Inst', 4, 3, 3],
    ]);
    // Tags_Default mang 2x W020 -> PARTIAL (quy tac import.ts: block co
    // diagnostic nhung van sinh tag => PARTIAL, khong phai OK).
    expect(result.report.metrics).toEqual({
      files: 10, blocks: 10, tags: 26, skipped: 0, partial: 1, warnings: 2, errors: 0,
    });
    expect(result.report.tiaVersion).toBe('V21');
    expect(result.report.exporterVersion).toBe('1.4.0');
  });
});
