// Test tính tay alarm FSM — @vcs/alarms (P6.4.1, plan mục 4).
// Timeline tính tay trước: high limit 95 deadband 2 onDelay 5s step 1s:
// T=0..4000 value 90 normal; T=5000 value 96 bắt đầu đếm; T=10000 đủ
// 5s → activated; T=11000 value 94 (trong deadband >93) vẫn active;
// T=12000 value 93 → cleared-unack; ack → returned/normal.
import { describe, expect, it } from 'vitest';
import { parseAlarmsYaml, type TagDef, type TagValue } from '@vcs/schemas';
import { AlarmEngine, AlarmError } from './engine.js';
import { suggestAlarms } from './suggest.js';
import { serializeAlarmsYaml } from './serialize.js';

const TAGS: TagDef[] = [
  { name: 'TEMP', type: 'Real', area: 'I', address: '%IW0', controller: 'plc1', signal: { kind: 'AI', scaling: { rawMin: 0, rawMax: 1000, engMin: 0, engMax: 200, unit: '°C' } }, equipment: 'CR01' },
  { name: 'FN01_FAULT', type: 'Bool', area: 'I', address: '%I0.0', controller: 'plc1', signal: { kind: 'DI' }, equipment: 'FN01' },
  { name: 'ACK_PLC', type: 'Bool', area: 'Q', address: '%Q0.0', controller: 'plc1', signal: { kind: 'DO' } },
  { name: 'MAINT', type: 'Bool', area: 'I', address: '%I0.1', controller: 'plc1', signal: { kind: 'DI' } },
];

function engine(yaml: string, values: Record<string, TagValue>) {
  const parsed = parseAlarmsYaml(yaml);
  if (parsed.file === undefined) throw new Error(JSON.stringify(parsed.diagnostics));
  const writes: [string, TagValue][] = [];
  const eng = new AlarmEngine(parsed.file, {
    tags: TAGS,
    host: {
      readTag: (n) => values[n],
      writeTag: (n, v) => { writes.push([n, v]); },
    },
  });
  return { eng, values, writes };
}

const HEAD = `classes: { critical: { priority: 1, color: token:fault }, warning: { priority: 3, color: token:warn } }\n`;

describe('schema strict alarms.yaml', () => {
  it('parse ví dụ spec §10.2, delay chuẩn hóa ms', () => {
    const r = parseAlarmsYaml(`${HEAD}alarms:
  - { id: ALM_CR01_TEMP_HH, source: "eng(TEMP)", type: highHigh, limit: 95, deadband: 2, onDelay: 5s, class: critical, message: { vi: "Nhiệt độ cao", en: "Temp HH" }, ack: required }
`);
    expect(r.diagnostics).toEqual([]);
    expect(r.file?.alarms[0]?.onDelayMs).toBe(5000);
  });

  it('khóa lạ limt là lỗi ALM-E001, không bỏ qua lặng', () => {
    const r = parseAlarmsYaml(`${HEAD}alarms:
  - { id: A1, source: TEMP, type: high, limt: 95, class: warning, message: { vi: x, en: y } }
`);
    expect(r.file).toBeUndefined();
    expect(r.diagnostics.some((d) => d.code === 'ALM-E001')).toBe(true);
  });

  it('trùng id + lớp không tồn tại ALM-E002', () => {
    const r = parseAlarmsYaml(`${HEAD}alarms:
  - { id: A1, source: FN01_FAULT, type: discrete, class: warning, message: { vi: x, en: y } }
  - { id: a1, source: FN01_FAULT, type: discrete, class: nope, message: { vi: x, en: y } }
`);
    expect(r.diagnostics.filter((d) => d.code === 'ALM-E002').length).toBeGreaterThanOrEqual(2);
  });

  it('serialize round-trip giữ model', () => {
    const r = parseAlarmsYaml(`${HEAD}alarms:
  - { id: A1, source: "eng(TEMP)", type: high, limit: 95, deadband: 2, onDelay: 5s, offDelay: 1s, class: critical, message: { vi: x, en: y }, shelvable: true }
`);
    const again = parseAlarmsYaml(serializeAlarmsYaml(r.file as NonNullable<typeof r.file>));
    expect(again.file).toEqual(r.file);
  });
});

describe('FSM high + deadband + onDelay (tính tay)', () => {
  it('kích hoạt đúng mốc, deadband giữ, xóa rồi ack returned', () => {
    const { eng, values } = engine(`${HEAD}alarms:
  - { id: ALM_TEMP_H, source: TEMP, type: high, limit: 95, deadband: 2, onDelay: 5s, class: critical, message: { vi: x, en: y } }
`, { TEMP: 90 });
    for (let t = 0; t <= 4000; t += 1000) eng.step(t, 1000);
    expect(eng.stateOf('ALM_TEMP_H')).toBe('normal');
    values['TEMP'] = 96;
    for (let t = 5000; t <= 9000; t += 1000) eng.step(t, 1000);
    expect(eng.stateOf('ALM_TEMP_H')).toBe('normal'); // chưa đủ 5s
    eng.step(10000, 1000);
    expect(eng.stateOf('ALM_TEMP_H')).toBe('active-unack');
    values['TEMP'] = 94; // > 95-2: trong deadband, không xóa
    eng.step(11000, 1000);
    expect(eng.stateOf('ALM_TEMP_H')).toBe('active-unack');
    values['TEMP'] = 93;
    eng.step(12000, 1000);
    expect(eng.stateOf('ALM_TEMP_H')).toBe('cleared-unack');
    const ack = eng.ack('ALM_TEMP_H', 'anh Tiến', 'engineer');
    expect(ack.event.kind).toBe('returned');
    expect(eng.stateOf('ALM_TEMP_H')).toBe('normal');
    expect(eng.drainEvents().map((e) => `${e.kind}@${String(e.simMs)}`)).toEqual([
      'activated@10000',
      'cleared@12000',
      'returned@12000',
    ]);
  });

  it('ack khi active → active-ack, xóa → normal; ack sai trạng thái ALM-E006', () => {
    const { eng, values } = engine(`${HEAD}alarms:
  - { id: A1, source: FN01_FAULT, type: discrete, class: warning, message: { vi: x, en: y }, ackWriteTag: ACK_PLC }
`, { FN01_FAULT: true, ACK_PLC: false });
    expect(() => eng.ack('A1', 'w', 'witness')).toThrow(AlarmError);
    eng.step(0, 1000);
    expect(eng.stateOf('A1')).toBe('active-unack');
    const r = eng.ack('A1', 'w', 'witness');
    expect(r.event.kind).toBe('acknowledged');
    expect(eng.stateOf('A1')).toBe('active-ack');
    values['FN01_FAULT'] = false;
    eng.step(1000, 1000);
    expect(eng.stateOf('A1')).toBe('normal');
  });

  it('ack none: active-ack ngay, xóa thẳng normal', () => {
    const { eng, values } = engine(`${HEAD}alarms:
  - { id: A1, source: FN01_FAULT, type: discrete, class: warning, message: { vi: x, en: y }, ack: none }
`, { FN01_FAULT: true });
    eng.step(0, 1000);
    expect(eng.stateOf('A1')).toBe('active-ack');
    values['FN01_FAULT'] = false;
    eng.step(1000, 1000);
    expect(eng.stateOf('A1')).toBe('normal');
    expect(eng.drainEvents().map((e) => e.kind)).toEqual(['activated', 'cleared']);
  });

  it('onDelay hủy khi điều kiện mất trước hạn; offDelay đối xứng', () => {
    const { eng, values } = engine(`${HEAD}alarms:
  - { id: A1, source: TEMP, type: high, limit: 95, onDelay: 3s, offDelay: 2s, class: warning, message: { vi: x, en: y } }
`, { TEMP: 96 });
    eng.step(0, 1000); eng.step(1000, 1000);
    values['TEMP'] = 90; eng.step(2000, 1000); // hủy đếm
    values['TEMP'] = 96;
    eng.step(3000, 1000); eng.step(4000, 1000); eng.step(5000, 1000);
    expect(eng.stateOf('A1')).toBe('normal');
    eng.step(6000, 1000);
    expect(eng.stateOf('A1')).toBe('active-unack');
    values['TEMP'] = 90;
    eng.step(7000, 1000); eng.step(8000, 1000);
    expect(eng.stateOf('A1')).toBe('active-unack'); // offDelay chưa đủ
    eng.step(9000, 1000);
    expect(eng.stateOf('A1')).toBe('cleared-unack');
  });
});

describe('loại low/deviation/rate/expr + suppress + shelve', () => {
  it('low deadband + deviation + expr', () => {
    const { eng, values } = engine(`${HEAD}alarms:
  - { id: LO, source: TEMP, type: low, limit: 10, deadband: 2, class: warning, message: { vi: x, en: y } }
  - { id: DEV, source: TEMP, type: deviation, setpoint: 50, limit: 5, deadband: 1, class: warning, message: { vi: x, en: y } }
  - { id: EX, source: "FN01_FAULT && !MAINT", type: expr, class: warning, message: { vi: x, en: y } }
`, { TEMP: 9, FN01_FAULT: true, MAINT: false });
    eng.step(0, 1000);
    expect(eng.stateOf('LO')).toBe('active-unack');
    expect(eng.stateOf('DEV')).toBe('active-unack'); // |9-50|=41>5
    expect(eng.stateOf('EX')).toBe('active-unack');
    values['TEMP'] = 11; // low: <10+2 giữ; dev |11-50| vẫn >5
    eng.step(1000, 1000);
    expect(eng.stateOf('LO')).toBe('active-unack');
    values['TEMP'] = 12;
    eng.step(2000, 1000);
    expect(eng.stateOf('LO')).toBe('cleared-unack');
    values['TEMP'] = 54; // dev 4 <= 5-1 xóa
    eng.step(3000, 1000);
    expect(eng.stateOf('DEV')).toBe('cleared-unack');
  });

  it('rate: mẫu đầu không kích hoạt, Δ10/s > limit 5 kích hoạt', () => {
    const { eng, values } = engine(`${HEAD}alarms:
  - { id: R1, source: TEMP, type: rate, limit: 5, deadband: 1, class: warning, message: { vi: x, en: y } }
`, { TEMP: 0 });
    eng.step(0, 1000);
    expect(eng.stateOf('R1')).toBe('normal');
    values['TEMP'] = 10;
    eng.step(1000, 1000);
    expect(eng.stateOf('R1')).toBe('active-unack');
    values['TEMP'] = 11; // rate 1 <= 5-1 xóa
    eng.step(2000, 1000);
    expect(eng.stateOf('R1')).toBe('cleared-unack');
  });

  it('suppressWhen chặn kích hoạt, hết suppress đếm delay lại', () => {
    const { eng, values } = engine(`${HEAD}alarms:
  - { id: A1, source: FN01_FAULT, type: discrete, onDelay: 2s, suppressWhen: MAINT, class: warning, message: { vi: x, en: y } }
`, { FN01_FAULT: true, MAINT: true });
    eng.step(0, 1000); eng.step(5000, 1000);
    expect(eng.stateOf('A1')).toBe('normal');
    values['MAINT'] = false;
    eng.step(6000, 1000); eng.step(7000, 1000);
    expect(eng.stateOf('A1')).toBe('normal');
    eng.step(8000, 1000);
    expect(eng.stateOf('A1')).toBe('active-unack');
    expect(eng.drainEvents().map((e) => e.kind)).toEqual(['suppressed', 'unsuppressed', 'activated']);
  });

  it('shelve trì hoãn activated tới hết hạn; không shelvable ALM-E005', () => {
    const { eng, values } = engine(`${HEAD}alarms:
  - { id: A1, source: FN01_FAULT, type: discrete, shelvable: true, class: warning, message: { vi: x, en: y } }
  - { id: A2, source: FN01_FAULT, type: discrete, class: warning, message: { vi: x, en: y } }
`, { FN01_FAULT: false });
    eng.step(0, 1000);
    expect(() => eng.shelve('A2', 5000, 'e', 'engineer')).toThrow(/ALM|shelvable/);
    eng.shelve('A1', 5000, 'e', 'engineer');
    values['FN01_FAULT'] = true;
    eng.step(1000, 1000); eng.step(4000, 1000);
    expect(eng.stateOf('A1')).toBe('normal'); // deferred khi shelve
    eng.step(5000, 1000); // hết hạn tại 5000
    expect(eng.stateOf('A1')).toBe('active-unack');
    const kinds = eng.drainEvents().filter((e) => e.alarmId === 'A1').map((e) => `${e.kind}@${String(e.simMs)}`);
    expect(kinds).toEqual(['shelved@0', 'unshelved@5000', 'activated@5000']);
  });

  it('snapshot/restore giữa onDelay cho cùng mốc kích hoạt', () => {
    const yaml = `${HEAD}alarms:
  - { id: A1, source: TEMP, type: high, limit: 95, onDelay: 5s, class: warning, message: { vi: x, en: y } }
`;
    const a = engine(yaml, { TEMP: 96 });
    a.eng.step(0, 1000); a.eng.step(2000, 1000);
    const snap = a.eng.snapshot();
    const b = engine(yaml, { TEMP: 96 });
    b.eng.restore(snap);
    b.eng.step(5000, 1000);
    expect(b.eng.stateOf('A1')).toBe('active-unack');
    expect(b.eng.drainEvents().map((e) => e.simMs)).toEqual([5000]);
  });

  it('source sai kiểu/tag lạ ALM-E003, ackWriteTag lạ ALM-E004', () => {
    const bad = parseAlarmsYaml(`${HEAD}alarms:
  - { id: A1, source: FN01_FAULT, type: high, limit: 1, class: warning, message: { vi: x, en: y } }
  - { id: A2, source: NOPE, type: discrete, class: warning, message: { vi: x, en: y } }
  - { id: A3, source: FN01_FAULT, type: discrete, class: warning, message: { vi: x, en: y }, ackWriteTag: TEMP }
`);
    const diags = AlarmEngine.validate(bad.file as NonNullable<typeof bad.file>, TAGS);
    expect(diags.map((d) => d.code)).toEqual(expect.arrayContaining(['ALM-E003', 'ALM-E004']));
  });
});

describe('suggest preview', () => {
  it('tag AI 90/10% dải + Bool FAULT + C&E alarm, conflict trùng id', () => {
    const existing = parseAlarmsYaml(`${HEAD}alarms:
  - { id: ALM_FN01_FAULT, source: FN01_FAULT, type: discrete, class: critical, message: { vi: x, en: y } }
`).file as NonNullable<ReturnType<typeof parseAlarmsYaml>['file']>;
    const preview = suggestAlarms({
      tags: TAGS,
      existing,
      ce: {
        causes: [{ id: 'CE-1', tag: 'TEMP', description: 'Nhiệt độ cao', condition: { kind: 'analog', op: '>', value: 180, unit: '°C' } }],
        effects: [{ id: 'E1', verb: 'alarm', equipmentId: 'CR01', description: 'Alarm' }],
        cells: [{ cause: 'CE-1', effect: 'E1', action: 'alarm', delayMs: 3000 }],
      },
    });
    const byId = new Map(preview.suggestions.map((s) => [s.def.id, s]));
    expect(byId.get('ALM_TEMP_H')?.def.limit).toBe(180); // 0+90%*200
    expect(byId.get('ALM_TEMP_L')?.def.limit).toBe(20);
    expect(byId.get('ALM_FN01_FAULT')?.conflict).toContain('trùng id');
    const ce = preview.suggestions.find((s) => s.sourceKind === 'ce');
    expect(ce?.def.limit).toBe(180);
    expect(ce?.def.onDelayMs).toBe(3000);
    expect(ce?.conflict).toContain('trùng id'); // trùng ALM_TEMP_H từ tag
    expect(preview.suggestions.every((s) => s.evidence.length > 10)).toBe(true);
  });
});

describe('gate P6.4.1: shelve/suppress/restore biên', () => {
  const SHELVABLE = `${HEAD}alarms:\n  - { id: A1, source: FN01_FAULT, type: discrete, shelvable: true, class: warning, message: { vi: x, en: y } }\n`;

  it('shelve hết hạn đúng bước điều kiện đã mất: không activated+cleared giả', () => {
    const { eng, values } = engine(SHELVABLE, { FN01_FAULT: false });
    eng.step(0, 1000);
    eng.shelve('A1', 5000, 'e', 'engineer');
    values['FN01_FAULT'] = true;
    eng.step(1000, 1000); eng.step(4000, 1000);
    values['FN01_FAULT'] = false;
    eng.step(5000, 1000);
    expect(eng.stateOf('A1')).toBe('normal');
    expect(eng.drainEvents().map((e) => e.kind)).toEqual(['shelved', 'unshelved']);
  });

  it('shelve hết hạn khi đang suppress: không kích hoạt, hết suppress mới phát', () => {
    const yaml = `${HEAD}alarms:\n  - { id: A1, source: FN01_FAULT, type: discrete, shelvable: true, suppressWhen: MAINT, class: warning, message: { vi: x, en: y } }\n`;
    const { eng, values } = engine(yaml, { FN01_FAULT: false, MAINT: false });
    eng.step(0, 1000);
    eng.shelve('A1', 5000, 'e', 'engineer');
    values['FN01_FAULT'] = true;
    eng.step(1000, 1000);
    values['MAINT'] = true;
    eng.step(2000, 1000);
    eng.step(5000, 1000); // hết shelve nhưng còn suppress
    expect(eng.stateOf('A1')).toBe('normal');
    values['MAINT'] = false;
    eng.step(6000, 1000);
    expect(eng.stateOf('A1')).toBe('active-unack');
    expect(eng.drainEvents().map((e) => `${e.kind}@${String(e.simMs)}`)).toEqual([
      'shelved@0', 'suppressed@2000', 'unshelved@5000', 'unsuppressed@6000', 'activated@6000',
    ]);
  });

  it('restore snapshot hỏng bị chặn ALM-E001 và engine giữ nguyên', () => {
    const { eng } = engine(SHELVABLE, { FN01_FAULT: false });
    eng.step(0, 1000);
    expect(() => {
      eng.restore({ version: 1, simMs: -5, alarms: { A1: { state: 'bogus', condition: 'yes', suppressed: false, onSinceMs: null, offSinceMs: null, activeSinceMs: null, shelvedUntilMs: 'soon', deferred: null, lastValue: null, prevRate: null } } });
    }).toThrow(AlarmError);
    expect(eng.stateOf('A1')).toBe('normal');
    expect(eng.simMs).toBe(0);
  });

  it('ackWriteTag mà host không cấp writeTag: ALM-W002, không im lặng', () => {
    const yaml = `${HEAD}alarms:\n  - { id: A1, source: FN01_FAULT, type: discrete, ackWriteTag: ACK_PLC, class: warning, message: { vi: x, en: y } }\n`;
    const file = parseAlarmsYaml(yaml).file as NonNullable<ReturnType<typeof parseAlarmsYaml>['file']>;
    const eng = new AlarmEngine(file, { tags: TAGS, host: { readTag: () => true } });
    eng.step(0, 1000);
    expect(eng.ack('A1', 'e', 'engineer').diagnostics.map((d) => d.code)).toEqual(['ALM-W002']);
  });

  it('validate file dựng trong code: id trùng/lớp lạ/id sai bị chặn', () => {
    const base = parseAlarmsYaml(SHELVABLE).file as NonNullable<ReturnType<typeof parseAlarmsYaml>['file']>;
    const def = base.alarms[0] as NonNullable<(typeof base.alarms)[0]>;
    const dup = { classes: base.classes, alarms: [def, { ...def }] };
    expect(AlarmEngine.validate(dup, TAGS).map((d) => d.code)).toContain('ALM-E002');
    const noClass = { classes: {}, alarms: [def] };
    expect(AlarmEngine.validate(noClass, TAGS).map((d) => d.code)).toContain('ALM-E002');
    const badId = { classes: base.classes, alarms: [{ ...def, id: `A${'x'.repeat(200)}` }] };
    expect(AlarmEngine.validate(badId, TAGS).map((d) => d.code)).toContain('ALM-E001');
  });

  it('suggest tag tên rất dài: id cắt + hash, vẫn hợp lệ và tất định', () => {
    const longTag: TagDef = {
      name: `AI_${'X'.repeat(200)}`, type: 'Real', area: 'I', address: '%IW0', controller: 'plc1',
      signal: { kind: 'AI', scaling: { rawMin: 0, rawMax: 1000, engMin: 0, engMax: 200 } },
    };
    const a = suggestAlarms({ tags: [longTag], existing: { classes: {}, alarms: [] } });
    const b = suggestAlarms({ tags: [longTag], existing: { classes: {}, alarms: [] } });
    expect(a.suggestions.map((s) => s.def.id)).toEqual(b.suggestions.map((s) => s.def.id));
    for (const s of a.suggestions) expect(s.def.id.length).toBeLessThanOrEqual(128);
    expect(AlarmEngine.validate(
      { classes: a.classesToAdd, alarms: a.suggestions.map((s) => s.def) },
      [longTag],
    )).toEqual([]);
  });
});
