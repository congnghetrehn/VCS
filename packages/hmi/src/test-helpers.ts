// Helper dùng chung cho test hmi (không phải API công khai của package).
import type { HmiSymbol } from './schemas.js';
import { resolveSymbol } from './symbols.js';

export function mustSymbol(id: string): HmiSymbol {
  const symbol = resolveSymbol(id);
  if (symbol === undefined) throw new Error(`symbol chuẩn '${id}' thiếu`);
  return symbol;
}
