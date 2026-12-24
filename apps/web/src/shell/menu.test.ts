// Test menu từ registry (P6.0.4): lọc vai, active, chưa mở dự án.
import { describe, expect, it } from 'vitest';
import { createModuleRegistry } from '../modules/index.js';
import { buildMenu } from './menu.js';

const registry = createModuleRegistry();
const caps = new Set<string>();

describe('buildMenu', () => {
  it('engineer + dự án mở: url theo dự án, active đúng module', () => {
    const items = buildMenu(registry, 'engineer', caps, 'hello-tags', '/p/hello-tags/data/io');
    const data = items.find((i) => i.moduleId === 'data');
    expect(data?.url).toBe('/p/hello-tags/data/io');
    expect(data?.active).toBe(true);
    expect(items.find((i) => i.moduleId === 'dashboard')?.active).toBe(false);
    expect(items.find((i) => i.moduleId === 'projects')?.url).toBe('/');
  });

  it('chưa mở dự án: module theo dự án disabled kèm lý do, env/settings vẫn đi được', () => {
    const items = buildMenu(registry, 'engineer', caps, null, '/');
    const data = items.find((i) => i.moduleId === 'data');
    expect(data?.url).toBeNull();
    expect(data?.disabledReasonKey).toBe('shell.menu.noProject');
    expect(items.find((i) => i.moduleId === 'env')?.url).toBe('/env');
    expect(items.find((i) => i.moduleId === 'legacy')?.url).toBe('/legacy/tags');
  });

  it('trainee chỉ thấy hmi/libraries/twin/train/legacy/help (P6.6.1 twin read-only mọi vai, server lọc internal)', () => {
    const items = buildMenu(registry, 'trainee', caps, 'x', '/p/x/hmi/screens');
    expect(items.map((i) => i.moduleId)).toEqual([
      'hmi',
      'libraries',
      'twin',
      'train',
      'legacy',
      'help',
    ]);
    expect(items[0]?.active).toBe(true);
    const witness = buildMenu(registry, 'witness', caps, 'x', '/p/x/twin/viewer');
    expect(witness.find((i) => i.moduleId === 'twin')?.active).toBe(true);
  });
});
