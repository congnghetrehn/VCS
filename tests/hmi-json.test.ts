// Test kiểm JSON màn hình HMI trong repo (M4 §11.1, P4.8).
// JSON màn hình KHÔNG sửa tay — chỉ designer hoặc generator được ghi;
// test này là lớp ràng buộc ở CI (cùng kiểm tra với scripts/check-hmi-json.ts
// và git hook .githooks/pre-commit).
import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProject, nodeFS } from '@vcs/project';
import {
  hmiTagTypeOf,
  mergedSymbols,
  parseScreenJson,
  validateScreen,
  type HmiEquipmentMap,
  type HmiTagInfo,
} from '@vcs/hmi';
import { checkHmiJson, findHmiScreenFiles } from '../scripts/check-hmi-json.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

describe('check-hmi-json (P4.8)', () => {
  it('tìm thấy màn hình mẫu motor-interlock và không có lỗi', () => {
    // findHmiScreenFiles trả đường dẫn tuyệt đối theo OS (dấu `\` trên
    // Windows) nên chuẩn hóa về `/` trước khi so sánh literal — tiền lệ
    // P4.3 (xem check-hmi-json.ts:41); nếu không, endsWith luôn false
    // chỉ trên Windows (dispatch PR #80).
    const files = findHmiScreenFiles(ROOT).map((f) => f.split('\\').join('/'));
    expect(files.some((f) => f.endsWith('examples/motor-interlock/hmi/screens/overview.json'))).toBe(true);
    const result = checkHmiJson(ROOT);
    expect(result.failures).toEqual([]);
  });

  it('phát hiện file sửa tay (không ở dạng tất định)', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'vcs-hmi-'));
    const dir = join(tmp, 'examples', 'x', 'hmi', 'screens');
    mkdirSync(dir, { recursive: true });
    const canonical = readFileSync(join(ROOT, 'examples', 'motor-interlock', 'hmi', 'screens', 'overview.json'), 'utf8');
    // Cùng nội dung nhưng thụt 4 dấu cách → không còn tất định.
    const edited = JSON.stringify(JSON.parse(canonical) as unknown, null, 4);
    writeFileSync(join(dir, 'overview.json'), edited);
    const result = checkHmiJson(tmp);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.file).toContain('overview.json');
    expect(result.failures[0]?.reason).toContain('không ở dạng tất định');
  });

  it('phát hiện JSON hỏng cú pháp', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'vcs-hmi-'));
    const dir = join(tmp, 'examples', 'x', 'hmi', 'screens');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'bad.json'), '{ không phải json');
    const result = checkHmiJson(tmp);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.reason).toContain('HMI-E001');
  });
});

describe('màn hình mẫu motor-interlock (P4.8)', () => {
  it('overview.json hợp lệ với tag/equipment thật của ví dụ, 0 lỗi', async () => {
    const model = await loadProject(nodeFS(join(ROOT, 'examples', 'motor-interlock')));
    expect(model.valid).toBe(true);
    const text = readFileSync(join(ROOT, 'examples', 'motor-interlock', 'hmi', 'screens', 'overview.json'), 'utf8');
    const parsed = parseScreenJson(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const tags: Record<string, HmiTagInfo> = {};
    for (const def of model.tags) {
      tags[def.name] = {
        type: hmiTagTypeOf(def.type),
        area: def.area,
        ...(def.signal?.scaling !== undefined ? { scaling: def.signal.scaling } : {}),
      };
    }
    const equipment: HmiEquipmentMap = Object.fromEntries(
      (model.plant ?? [])
        .filter((inst) => inst.signals !== undefined)
        .map((inst) => [inst.id, inst.signals as Record<string, string>]),
    );
    const validation = validateScreen(parsed.screen, { tags, equipment, symbols: mergedSymbols() });
    const errors = validation.diagnostics.filter((d) => d.severity === 'error');
    expect(errors).toEqual([]);
  });
});
