// Regression HOTFIX 2026-12-24 (Problems triage §2.1): io/ce-profile.yaml
// + io/import-profile.yaml là hồ sơ import — giá trị tag/condition/
// equipment/controller trong đó là tên header cột / số hàng-cột Excel,
// KHÔNG phải tham chiếu tag/equipment. Graph không được quét generic hai
// file này (báo REF-E001 sai + rename sửa nhầm header). Ngược lại file
// generic khác và twin/twin.yaml khóa tag/equipment là tham chiếu thật,
// treo vẫn REF-E001.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildReferenceGraph, type ProjectFile } from './graph.js';
import { previewRename } from './rename.js';

const CRUSHER = fileURLToPath(new URL('../../../examples/crusher-sequence', import.meta.url));

// Whitelist như readProjectSnapshot (apps/server/src/data-service.ts +
// FILE_WHITELIST_DIRS ở files.ts) — analysis không import server nên
// chép danh sách tại đây; lệch whitelist thì test này phải cập nhật theo.
const WHITELIST_DIRS = [
  'tags',
  'plant',
  'plc',
  'tests',
  'fat',
  'hmi',
  'twin',
  'sequences',
  'alarms',
  'training',
  'io',
  'comms',
  'sources',
  'scenarios',
  'verify',
  'run',
];
const TEXT_EXTS = ['.yaml', '.yml', '.json', '.scl'];

function readSnapshot(dir: string): ProjectFile[] {
  const out: ProjectFile[] = [];
  const addFile = (rel: string): void => {
    if (!TEXT_EXTS.some((ext) => rel.toLowerCase().endsWith(ext))) return;
    const abs = join(dir, ...rel.split('/'));
    if (!statSync(abs).isFile()) return;
    const data = readFileSync(abs);
    if (data.includes(0)) return;
    out.push({ path: rel, text: data.toString('utf8') });
  };
  addFile('vcs.project.yaml');
  const walk = (relDir: string): void => {
    let names: string[];
    try {
      names = readdirSync(join(dir, ...relDir.split('/'))).sort();
    } catch {
      return;
    }
    for (const name of names) {
      if (name === '.vcs' || name === 'node_modules' || name === 'fixtures-real') continue;
      const rel = `${relDir}/${name}`;
      if (statSync(join(dir, ...rel.split('/'))).isDirectory()) walk(rel);
      else addFile(rel);
    }
  };
  for (const d of WHITELIST_DIRS) walk(d);
  return out.sort((a, b) => (a.path < b.path ? -1 : 1));
}

function danglingFrom(files: ProjectFile[], file: string) {
  return buildReferenceGraph(files).diagnostics.filter(
    (d) => d.code === 'REF-E001' && d.file === file,
  );
}

describe('graph — profile import không phải tham chiếu (HOTFIX 2026-12-24)', () => {
  it('cây file thật crusher-sequence: không REF-E001 từ io/ce-profile.yaml, file entity vẫn có', () => {
    const files = readSnapshot(CRUSHER);
    expect(files.some((f) => f.path === 'io/ce-profile.yaml')).toBe(true);
    const g = buildReferenceGraph(files);
    expect(
      g.diagnostics.filter((d) => d.code === 'REF-E001' && d.file === 'io/ce-profile.yaml'),
    ).toEqual([]);
    expect(g.edges.filter((e) => e.file === 'io/ce-profile.yaml')).toEqual([]);
    expect(
      g.entities.some((e) => e.kind === 'file' && e.id === 'io/ce-profile.yaml'),
    ).toBe(true);
  });

  it('io/import-profile.yaml: mapping tên cột không sinh cạnh/REF-E001', () => {
    const files: ProjectFile[] = [
      {
        path: 'io/import-profile.yaml',
        text: [
          'name: io-list',
          'format: xlsx',
          'mapping:',
          "  tag: 'Tag Name'",
          "  equipment: 'Equipment'",
          "  controller: 'Controller'",
          "  description: 'Description'",
          '',
        ].join('\n'),
      },
    ];
    const g = buildReferenceGraph(files);
    expect(g.edges.filter((e) => e.file === 'io/import-profile.yaml')).toEqual([]);
    expect(danglingFrom(files, 'io/import-profile.yaml')).toEqual([]);
    expect(
      g.entities.some((e) => e.kind === 'file' && e.id === 'io/import-profile.yaml'),
    ).toBe(true);
  });

  it('io/import-profile.yaml defaults là giá trị thật: treo báo REF-E001, rename cập nhật defaults không sửa mapping', () => {
    const files: ProjectFile[] = [
      {
        path: 'vcs.project.yaml',
        text: 'schemaVersion: 1\nname: Demo\ncontrollers:\n  - id: PLC1\n    mode: builtin\n',
      },
      {
        path: 'plant/equipment.yaml',
        text: '- id: BC01\n  model: conveyor_simple\n  controller: PLC1\n  signals: {}\n',
      },
      {
        path: 'io/import-profile.yaml',
        text: [
          'name: io-list',
          'mapping:',
          "  tag: 'Tag Name'",
          "  equipment: 'Equipment'",
          'defaults:',
          '  equipment: BC01',
          '  controller: PLC1',
          '',
        ].join('\n'),
      },
    ];
    // defaults.equipment/controller là giá trị áp khi import — cạnh thật,
    // mapping tên cột vẫn không sinh cạnh.
    const g = buildReferenceGraph(files);
    const profileEdges = g.edges.filter((e) => e.file === 'io/import-profile.yaml');
    expect(profileEdges.map((e) => `${e.to.kind}:${e.to.id}`).sort()).toEqual([
      'controller:PLC1',
      'equipment:BC01',
    ]);
    expect(danglingFrom(files, 'io/import-profile.yaml')).toEqual([]);
    const preview = previewRename(files, 'equipment', 'BC01', 'BC09');
    expect(preview.blocked).toBe(false);
    const profileDiff = preview.files.find((f) => f.file === 'io/import-profile.yaml');
    expect(profileDiff).toBeDefined();
    expect(profileDiff?.newText).toContain('equipment: BC09');
    expect(profileDiff?.newText).toContain("equipment: 'Equipment'");
    // defaults treo không im lặng.
    const dangling = files.map((f) =>
      f.path === 'io/import-profile.yaml'
        ? { ...f, text: f.text.replace('equipment: BC01', 'equipment: KHONG_CO') }
        : f,
    );
    const d = danglingFrom(dangling, 'io/import-profile.yaml');
    expect(d).toHaveLength(1);
    expect(d[0]?.message).toContain('KHONG_CO');
  });

  it('io/ce-profile.yml transposed: cột/hàng số + chữ cột không sinh cạnh', () => {
    const files: ProjectFile[] = [
      {
        path: 'io/ce-profile.yml',
        text: [
          'name: transposed',
          'orientation: causesInColumns',
          'causeColumns:',
          '  tag: 2',
          '  condition: 3',
          'effectHeaderRows:',
          '  equipment: "E"',
          '  action: "F"',
          'firstCauseRow: "G"',
          'firstEffectColumn: 8',
          '',
        ].join('\n'),
      },
      {
        path: 'io/import-profile.yml',
        text: "name: x\nmapping: { tag: 'Tag Name', equipment: 'Equipment' }\n",
      },
    ];
    const g = buildReferenceGraph(files);
    expect(g.edges).toEqual([]);
    expect(g.diagnostics.filter((d) => d.code === 'REF-E001')).toEqual([]);
  });

  it('generic yaml khóa tag treo thật vẫn REF-E001', () => {
    const files: ProjectFile[] = [
      { path: 'fat/plan.yaml', text: 'steps:\n  - tag: KHONG_CO_TAG\n' },
    ];
    const d = danglingFrom(files, 'fat/plan.yaml');
    expect(d).toHaveLength(1);
    expect(d[0]?.message).toContain('KHONG_CO_TAG');
  });

  it('twin/twin.yaml tag/equipment treo vẫn REF-E001 (tham chiếu thật)', () => {
    const files: ProjectFile[] = [
      {
        path: 'twin/twin.yaml',
        text: 'nodes:\n  - id: n1\n    tag: KHONG_CO_TAG\n    equipment: ZZ99\n',
      },
    ];
    const d = danglingFrom(files, 'twin/twin.yaml');
    expect(d).toHaveLength(2);
    expect(d.map((x) => x.message).join(' ')).toContain('KHONG_CO_TAG');
    expect(d.map((x) => x.message).join(' ')).toContain('ZZ99');
  });

  it('rename tag trùng tên header "Tag" không sửa io/ce-profile.yaml', () => {
    const files: ProjectFile[] = [
      {
        path: 'tags/tags.yaml',
        text: 'tags:\n  - name: Tag\n    type: Bool\n    area: I\n    controller: PLC1\n',
      },
      {
        path: 'vcs.project.yaml',
        text: 'schemaVersion: 1\nname: Demo\ncontrollers:\n  - id: PLC1\n    mode: builtin\n',
      },
      {
        path: 'io/ce-profile.yaml',
        text: [
          'name: demo',
          'causeColumns:',
          '  tag: "Tag"',
          '  condition: "Condition"',
          'effectHeaderRows:',
          '  equipment: 5',
          '  action: 6',
          'firstCauseRow: 7',
          'firstEffectColumn: "F"',
          '',
        ].join('\n'),
      },
      // Tham chiếu thật tới tag Tag ở file generic — rename phải sửa chỗ này.
      { path: 'training/drill.yaml', text: 'steps:\n  - tag: Tag\n' },
    ];
    const preview = previewRename(files, 'tag', 'Tag', 'TagRenamed');
    expect(preview.blocked).toBe(false);
    expect(preview.files.map((f) => f.file)).not.toContain('io/ce-profile.yaml');
    expect(preview.files.map((f) => f.file)).toContain('training/drill.yaml');
    expect(preview.files.map((f) => f.file)).toContain('tags/tags.yaml');
  });
});

describe('graph — profile sổ nguồn + enum equivalence (OQ-694/OQ-695)', () => {
  const base: ProjectFile[] = [
    {
      path: 'vcs.project.yaml',
      text: 'schemaVersion: 1\nname: Demo\ncontrollers:\n  - id: PLC1\n    mode: builtin\n',
    },
    {
      path: 'plant/equipment.yaml',
      text: '- id: BC01\n  model: conveyor_simple\n  controller: PLC1\n  signals: {}\n',
    },
    {
      path: 'tags/tags.yaml',
      text: 'tags:\n  - name: M_RUN\n    type: Bool\n    area: Q\n    controller: PLC1\n',
    },
  ];

  it('OQ-694 sources/profiles/*.yaml mapping tên cột + headers → 0 REF-E001, không cạnh mapping', () => {
    const files: ProjectFile[] = [
      ...base,
      {
        path: 'sources/profiles/io-list-mau.yaml',
        text: [
          'name: io-list-mau',
          'kind: io-list',
          'format: csv',
          'headerRow: 1',
          'firstDataRow: 2',
          'mapping:',
          '  tag: Tag',
          '  equipment: Equipment',
          '  controller: Controller',
          'headers: [Tag, Equipment, Controller]',
          '',
        ].join('\n'),
      },
    ];
    const g = buildReferenceGraph(files);
    expect(g.edges.filter((e) => e.file === 'sources/profiles/io-list-mau.yaml')).toEqual([]);
    expect(danglingFrom(files, 'sources/profiles/io-list-mau.yaml')).toEqual([]);
    expect(
      g.entities.some((e) => e.kind === 'file' && e.id === 'sources/profiles/io-list-mau.yaml'),
    ).toBe(true);
  });

  it('OQ-694 defaults profile sổ nguồn là giá trị thật: treo REF-E001, rename cập nhật defaults không sửa mapping', () => {
    const profile = [
      'name: io-list-mau',
      'mapping:',
      '  tag: Tag',
      '  equipment: Equipment',
      'defaults:',
      '  equipment: BC01',
      '  controller: PLC1',
      '',
    ].join('\n');
    const files: ProjectFile[] = [
      ...base,
      { path: 'sources/profiles/io-list-mau.yaml', text: profile },
    ];
    const g = buildReferenceGraph(files);
    expect(
      g.edges
        .filter((e) => e.file === 'sources/profiles/io-list-mau.yaml')
        .map((e) => `${e.to.kind}:${e.to.id}`)
        .sort(),
    ).toEqual(['controller:PLC1', 'equipment:BC01']);
    expect(danglingFrom(files, 'sources/profiles/io-list-mau.yaml')).toEqual([]);
    const preview = previewRename(files, 'equipment', 'BC01', 'BC09');
    expect(preview.blocked).toBe(false);
    const diff = preview.files.find((f) => f.file === 'sources/profiles/io-list-mau.yaml');
    expect(diff?.newText).toContain('equipment: BC09');
    expect(diff?.newText).toContain('equipment: Equipment');
    const dangling = files.map((f) =>
      f.path === 'sources/profiles/io-list-mau.yaml'
        ? { ...f, text: f.text.replace('equipment: BC01', 'equipment: KHONG_CO') }
        : f,
    );
    const d = danglingFrom(dangling, 'sources/profiles/io-list-mau.yaml');
    expect(d).toHaveLength(1);
    expect(d[0]?.message).toContain('KHONG_CO');
  });

  it('OQ-694 rename tag trùng tên header "Tag" không sửa profile sổ nguồn', () => {
    const files: ProjectFile[] = [
      ...base,
      {
        path: 'tags/extra.yaml',
        text: 'tags:\n  - name: Tag\n    type: Bool\n    area: I\n    controller: PLC1\n',
      },
      {
        path: 'sources/profiles/io-list-mau.yaml',
        text: 'name: x\nmapping:\n  tag: Tag\n  equipment: Equipment\nheaders: [Tag, Equipment]\n',
      },
      { path: 'training/drill.yaml', text: 'steps:\n  - tag: Tag\n' },
    ];
    const preview = previewRename(files, 'tag', 'Tag', 'TagRenamed');
    expect(preview.blocked).toBe(false);
    expect(preview.files.map((f) => f.file)).not.toContain('sources/profiles/io-list-mau.yaml');
    expect(preview.files.map((f) => f.file)).toContain('training/drill.yaml');
  });

  const equivalence = (mode: string, extraInputs = ''): ProjectFile => ({
    path: 'verify/equivalence/EQ-TUTORIAL.yaml',
    text: [
      'schemaVersion: 1',
      'id: EQ-TUTORIAL',
      'reference: { kind: recording-trace, recording: rec-1 }',
      'candidate: { kind: controller, controller: PLC1 }',
      `inputs: { mode: ${mode}, source: { recording: rec-1 }${extraInputs} }`,
      'compare: { tags: [M_RUN] }',
      'acceptance: { minScorePercent: 100 }',
      '',
    ].join('\n'),
  });

  it('OQ-695 equivalence inputs.mode openLoop/closedLoop/openLoopReplay → 0 REF-E001', () => {
    for (const mode of ['openLoop', 'closedLoop', 'openLoopReplay']) {
      const files = [...base, equivalence(mode)];
      expect(danglingFrom(files, 'verify/equivalence/EQ-TUTORIAL.yaml')).toEqual([]);
    }
  });

  it('OQ-695 tag treo thật trong inputs equivalence vẫn REF-E001 (chỉ miễn enum mode)', () => {
    const files = [...base, equivalence('openLoop', ', guard: KHONG_CO_TAG')];
    const d = danglingFrom(files, 'verify/equivalence/EQ-TUTORIAL.yaml');
    expect(d).toHaveLength(1);
    expect(d[0]?.message).toContain('KHONG_CO_TAG');
    expect(d[0]?.message).not.toContain('openLoop');
  });

  it('OQ-695 inputs widget ngoài equivalence: expr tag treo vẫn REF-E001 kể cả tên openLoop', () => {
    const files: ProjectFile[] = [
      ...base,
      { path: 'scenarios/demo.yaml', text: 'widgets:\n  - inputs: { mode: openLoop }\n' },
    ];
    const d = danglingFrom(files, 'scenarios/demo.yaml');
    expect(d).toHaveLength(1);
    expect(d[0]?.message).toContain('openLoop');
  });
});
