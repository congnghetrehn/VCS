// Test menu từ registry (P6.0.4 + gom nhóm workflow P6.7.1 Q1=A):
// lọc vai, thứ tự nhóm (libraries→Thiết kế, twin→Điều khiển), nhóm
// rỗng ẩn hẳn, active route lồng đúng một mục, chưa mở dự án.
import { describe, expect, it } from 'vitest';
import { createModuleRegistry } from '../modules/index.js';
import { buildMenu, buildMenuGroupCards, buildMenuGroups, matchRoutePattern } from './menu.js';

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

  it('trainee chỉ thấy libraries/hmi/twin/train/legacy/help theo thứ tự nhóm workflow (P6.7.1: libraries ở Thiết kế trước Điều khiển)', () => {
    const items = buildMenu(registry, 'trainee', caps, 'x', '/p/x/hmi/screens');
    expect(items.map((i) => i.moduleId)).toEqual([
      'libraries',
      'hmi',
      'twin',
      'train',
      'legacy',
      'help',
    ]);
    expect(items.find((i) => i.moduleId === 'hmi')?.active).toBe(true);
    const witness = buildMenu(registry, 'witness', caps, 'x', '/p/x/twin/viewer');
    expect(witness.find((i) => i.moduleId === 'twin')?.active).toBe(true);
  });
});

describe('buildMenuGroups (P6.7.1 Q1=A)', () => {
  it('engineer: đủ 6 nhóm đúng thứ tự workflow, libraries ở design, twin ở control, audit ở verify', () => {
    const groups = buildMenuGroups(registry, 'engineer', caps, 'x', '/p/x/dashboard');
    expect(groups.map((g) => g.group)).toEqual([
      'overview',
      'design',
      'control',
      'verify',
      'training',
      'system',
    ]);
    const ids = (g: string) =>
      groups.find((x) => x.group === g)?.items.map((i) => i.moduleId);
    expect(ids('overview')).toEqual(['projects', 'dashboard']);
    expect(ids('design')).toEqual(['data', 'model', 'libraries']);
    expect(ids('control')).toEqual(['controller', 'run', 'hmi', 'twin']);
    expect(ids('verify')).toEqual(['verify', 'audit', 'fat', 'reports']);
    expect(ids('training')).toEqual(['train']);
    expect(ids('system')).toEqual(['env', 'settings', 'legacy', 'help']);
    expect(groups[1]?.titleKey).toBe('menu.group.design');
  });

  it('trainee: nhóm rỗng (overview/verify) ẩn hẳn cả tiêu đề, không lộ module ẩn', () => {
    const groups = buildMenuGroups(registry, 'trainee', caps, 'x', '/p/x/training');
    expect(groups.map((g) => g.group)).toEqual(['design', 'control', 'training', 'system']);
    const all = groups.flatMap((g) => g.items.map((i) => i.moduleId));
    expect(all).not.toContain('audit');
    expect(all).not.toContain('settings');
    expect(all).not.toContain('verify');
  });

  it('witness thấy audit ở verify nhưng không thấy settings (system còn env/legacy/help)', () => {
    const groups = buildMenuGroups(registry, 'witness', caps, 'x', '/p/x/audit');
    const verify = groups.find((g) => g.group === 'verify');
    expect(verify?.items.map((i) => i.moduleId)).toContain('audit');
    expect(verify?.items.find((i) => i.moduleId === 'audit')?.active).toBe(true);
    const system = groups.find((g) => g.group === 'system');
    expect(system?.items.map((i) => i.moduleId)).toEqual(['env', 'legacy', 'help']);
  });

  it('active route lồng: fat session detail, projects/new, legacy view, help query — đúng một mục', () => {
    const cases: [string, string][] = [
      ['/p/x/fat/sessions/abc-123', 'fat'],
      ['/p/x/fat/sessions/abc-123/witness', 'fat'],
      ['/projects/new', 'projects'],
      ['/', 'projects'],
      ['/legacy/tags', 'legacy'],
      ['/help?topic=overview', 'help'],
      ['/p/x/verify/runs/run-1', 'verify'],
      ['/p/x/hmi/designer/screen-1', 'hmi'],
      ['/p/x/twin/mapping', 'twin'],
      ['/p/x/libraries', 'libraries'],
    ];
    for (const [path, moduleId] of cases) {
      const items = buildMenu(registry, 'engineer', caps, 'x', path);
      const active = items.filter((i) => i.active).map((i) => i.moduleId);
      expect(active, path).toEqual([moduleId]);
    }
  });

  it('matchRoutePattern: param một segment, không khớp thừa segment', () => {
    expect(matchRoutePattern('/p/:p/fat/sessions/:id', '/p/x/fat/sessions/1')).toBe(true);
    expect(matchRoutePattern('/p/:p/fat/sessions/:id', '/p/x/fat/sessions/1/witness')).toBe(false);
    expect(matchRoutePattern('/', '/')).toBe(true);
    expect(matchRoutePattern('/', '/help')).toBe(false);
    expect(matchRoutePattern('/legacy/:view', '/legacy/tags')).toBe(true);
  });

  it('buildMenuGroupCards: engineer đủ 6 thẻ đích module đầu nhóm; trainee ẩn overview/verify', () => {
    const eng = buildMenuGroupCards(registry, 'engineer', caps, 'x');
    expect(eng.map((c) => c.group)).toEqual([
      'overview', 'design', 'control', 'verify', 'training', 'system',
    ]);
    expect(eng.find((c) => c.group === 'design')?.targetUrl).toBe('/p/x/data/io');
    expect(eng.find((c) => c.group === 'verify')?.targetUrl).toBe('/p/x/verify/dashboard');
    const trainee = buildMenuGroupCards(registry, 'trainee', caps, 'x');
    expect(trainee.map((c) => c.group)).toEqual(['design', 'control', 'training', 'system']);
    expect(trainee.find((c) => c.group === 'design')?.targetUrl).toBe('/p/x/libraries');
    expect(trainee.find((c) => c.group === 'control')?.targetUrl).toBe('/p/x/hmi/screens');
  });
});
