// Test @ALM trong source/suppressWhen của alarm (P6.4.2): alarm phụ
// thuộc alarm khác theo thứ tự khai báo, tự tham chiếu/vòng bị chặn
// ALM-E003, alarmExprValue đủ trường.
import { describe, expect, it } from 'vitest';
import { parseAlarmsYaml, type TagDef } from '@vcs/schemas';
import { AlarmEngine, alarmExprValue } from './engine.js';

const TAGS = [
  { name: 'FAULT', type: 'Bool', area: 'I' },
] as unknown as TagDef[];

function file(yaml: string) {
  const r = parseAlarmsYaml(yaml);
  if (r.file === undefined) throw new Error(JSON.stringify(r.diagnostics));
  return r.file;
}

const HEAD = `classes:\n  warning: { priority: 3, color: "token:warn" }\n`;

describe('@ALM trong định nghĩa alarm', () => {
  it('alarm B kích hoạt theo @ALM:A.active (A khai trước)', () => {
    const f = file(`${HEAD}alarms:
  - id: ALM_A
    source: FAULT
    type: discrete
    class: warning
    message: { vi: "A", en: "A" }
  - id: ALM_B
    source: "@ALM:ALM_A.active"
    type: expr
    class: warning
    message: { vi: "B", en: "B" }
`);
    let fault = false;
    const engine = new AlarmEngine(f, { tags: TAGS, host: { readTag: () => fault } });
    engine.step(0, 10);
    expect(engine.stateOf('ALM_B')).toBe('normal');
    fault = true;
    engine.step(10, 10);
    expect(engine.stateOf('ALM_A')).toBe('active-unack');
    expect(engine.stateOf('ALM_B')).toBe('active-unack');
  });

  it('tự tham chiếu và vòng A↔B bị chặn ALM-E003', () => {
    const self = file(`${HEAD}alarms:
  - id: ALM_A
    source: "@ALM:ALM_A.active"
    type: expr
    class: warning
    message: { vi: "A", en: "A" }
`);
    expect(AlarmEngine.validate(self, TAGS).some((d) => d.code === 'ALM-E003')).toBe(true);
    const cycle = file(`${HEAD}alarms:
  - id: ALM_A
    source: "@ALM:ALM_B.active"
    type: expr
    class: warning
    message: { vi: "A", en: "A" }
  - id: ALM_B
    source: "@ALM:ALM_A.active"
    type: expr
    class: warning
    message: { vi: "B", en: "B" }
`);
    expect(AlarmEngine.validate(cycle, TAGS).some((d) => d.code === 'ALM-E003')).toBe(true);
  });

  it('alarmExprValue đủ trường + trường lạ undefined', () => {
    const view = { state: 'cleared-unack' as const, condition: false, suppressed: true, shelvedUntilMs: 100 };
    expect(alarmExprValue(view, 'state')).toBe('cleared-unack');
    expect(alarmExprValue(view, 'active')).toBe(false);
    expect(alarmExprValue(view, 'unack')).toBe(true);
    expect(alarmExprValue(view, 'condition')).toBe(false);
    expect(alarmExprValue(view, 'suppressed')).toBe(true);
    expect(alarmExprValue(view, 'shelved')).toBe(true);
    expect(alarmExprValue(view, 'khongCo')).toBeUndefined();
  });
});
