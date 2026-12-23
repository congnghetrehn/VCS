// Giá trị `@ALM:<id>.<field>` sống cho biểu thức run/watch + builder
// (gate P6.4.2): poll snapshot alarm 2s như banner/HMI runtime.
// Chưa nạp được lần nào → undefined để compile @ALM lỗi rõ thay vì
// giá trị giả; nạp rồi (kể cả rỗng) → map thật, id lạ lỗi biên dịch.
import { useEffect, useState } from 'react';
import type { TagValue } from '@vcs/schemas';
import { alarmExprValues, fetchAlarms } from '../api/alarms.js';

export function useAlarmExprValues(): ReadonlyMap<string, TagValue> | undefined {
  const [values, setValues] = useState<ReadonlyMap<string, TagValue> | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const load = async (): Promise<void> => {
      try {
        const snap = await fetchAlarms();
        if (alive) setValues(alarmExprValues(snap));
      } catch {
        // Giữ giá trị cũ; chưa có lần nào thì @ALM vẫn lỗi rõ.
      }
    };
    void load();
    const timer = setInterval(() => { void load(); }, 2000);
    return () => { alive = false; clearInterval(timer); };
  }, []);
  return values;
}
