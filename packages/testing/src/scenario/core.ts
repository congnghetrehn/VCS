// Pack lõi core-scenarios — @vcs/testing (M6 §9.1, P6.3.1).
// 29 template perEquipment khả dụng cho 9 model plant + sequence
// perSequence (GS-01…07, P6.3.2) + 3 template chưa khả dụng
// (alarm/PID/comms hiện rõ phase mở, không sinh test giả).
// YAML nguồn ở core/*.yaml, nhúng qua core-pack.ts (sinh tự động).

import { CORE_SCENARIO_YAMLS } from './core-pack.js';
import { entryFromYaml, type ScenarioTemplateEntry } from './library.js';

let cached: ScenarioTemplateEntry[] | undefined;

/** Entry pack lõi đã parse (lỗi parse là lỗi lập trình — throw ồn). */
export function coreScenarioEntries(): ScenarioTemplateEntry[] {
  if (cached !== undefined) return cached;
  const entries: ScenarioTemplateEntry[] = [];
  for (const { file, text } of CORE_SCENARIO_YAMLS) {
    const { entry, diagnostics } = entryFromYaml(text, 'core');
    if (entry === undefined) {
      throw new Error(
        `pack core-scenarios hỏng tại ${file}: ${diagnostics.map((d) => `${d.code}: ${d.message}`).join('; ')}`,
      );
    }
    entries.push(entry);
  }
  cached = entries;
  return entries;
}
