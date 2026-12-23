// Serialize alarms.yaml tất định — @vcs/alarms (P6.4.1 Q3).
// Thứ tự khóa cố định, lớp sắp theo tên, alarm giữ thứ tự khai báo;
// parse lại phải cho cùng model (round-trip test khóa).

import { stringify } from 'yaml';
import { formatDuration, type AlarmDef, type AlarmsFile } from '@vcs/schemas';

function alarmToYaml(a: AlarmDef): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: a.id,
    source: a.source,
    type: a.type,
  };
  if (a.limit !== undefined) out['limit'] = a.limit;
  if (a.setpoint !== undefined) out['setpoint'] = a.setpoint;
  if (a.deadband !== 0) out['deadband'] = a.deadband;
  if (a.onDelayMs !== 0) out['onDelay'] = formatDuration(a.onDelayMs);
  if (a.offDelayMs !== 0) out['offDelay'] = formatDuration(a.offDelayMs);
  out['class'] = a.class;
  if (a.priority !== undefined) out['priority'] = a.priority;
  out['message'] = { vi: a.message.vi, en: a.message.en };
  if (a.ack !== 'required') out['ack'] = a.ack;
  if (a.shelvable) out['shelvable'] = true;
  if (a.suppressWhen !== undefined) out['suppressWhen'] = a.suppressWhen;
  if (a.ackWriteTag !== undefined) out['ackWriteTag'] = a.ackWriteTag;
  if (a.equipment !== undefined) out['equipment'] = a.equipment;
  if (a.unit !== undefined) out['unit'] = a.unit;
  if (a.discreteValue !== undefined) out['discreteValue'] = a.discreteValue;
  return out;
}

export function serializeAlarmsYaml(file: AlarmsFile): string {
  const classes: Record<string, unknown> = {};
  for (const name of Object.keys(file.classes).sort()) {
    const c = file.classes[name] as NonNullable<AlarmsFile['classes'][string]>;
    classes[name] = {
      priority: c.priority,
      color: c.color,
      ...(c.description !== undefined ? { description: c.description } : {}),
    };
  }
  return stringify(
    { classes, alarms: file.alarms.map(alarmToYaml) },
    { lineWidth: 0 },
  );
}
