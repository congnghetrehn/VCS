// E2E P6.8.2 + P6.8.3: intake trọn UI trên bản sao tạm crusher-sequence với fake
// sidecar rung đóng gói trong thư mục tạm của test (manifest SHA/size
// đúng fake binary, open JSON tổng hợp counts nhất quán, 1 protected
// opaque). Upload UI → viewer counts/protected/xref → staging tick →
// commit → kiểm tags.yaml; axe 0 serious/critical; ảnh Help/acceptance.
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmod, cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const PORT = 4201;
const BASE = `http://127.0.0.1:${String(PORT)}`;

let server: ChildProcess | undefined;
let projectDir = '';

function tag(name: string, address: string | null, dataType = 'Bool'): Record<string, unknown> {
  return {
    address, alias_for: null, comments: [], config: {}, constant: false,
    data_type: dataType, description: null, dimensions: null, external_access: null,
    initial_value: null, kind: 'base', members: [], name, safety: false, usage: 'global',
  };
}

function operand(text: string, access: string): Record<string, unknown> {
  return {
    access, direction: 'unknown', kind: 'tag', label: null, negated: false,
    pin: null, shown: null, value: { text },
  };
}

const OPEN_JSON = {
  command: 'open',
  counts: {
    add_ons: 0, data_types: 0, diagnostics: { error: 0, info: 0, warning: 1 },
    modules: 0, programs: 2, routines: 2, rungs: 1, tags: 3, tasks: 0, text_lines: 0,
  },
  facts: [{ label: 'Format', origin: null, source: null, value: 'TIA Portal project' }],
  fingerprint: 'b'.repeat(64),
  project: {
    controller: {
      add_ons: [], config: {}, data_types: [], description: null, modules: [],
      name: 'PLC_1', processor: '6ES7 511-1AL03-0AB0',
      programs: [
        {
          children: [], config: { Number: '1' }, declaration: null, description: null,
          disabled: false, fault_routine: null, folder: null, kind: 'organization_block',
          main_routine: null, name: 'Main',
          routines: [{
            body: {
              rungs: [{
                comment: null,
                content: {
                  ladder: {
                    series: [
                      { instruction: { attrs: {}, canonical: null, instance: null, mnemonic: 'Contact', operands: [operand('Start_PB', 'read')], role: 'condition', symbol: { contact: { edge: 'none', negated: false } } } },
                      { instruction: { attrs: {}, canonical: null, instance: null, mnemonic: 'Coil', operands: [operand('Intake_Motor_Run', 'write')], role: 'action', symbol: { coil: { edge: 'none', latch: 'none', negated: false } } } },
                    ],
                  },
                },
                edit_state: null, label: null, number: 1, source_id: null, title: null,
              }],
            },
            config: {}, declaration: null, description: null, folder: null, kind: 'routine',
            language: 'ladder', name: 'Main', pending_edits: false, safety: false,
            signature: null, source_language: 'LAD',
          }],
          safety: false, signature: null, tags: [],
        },
        {
          children: [], config: { Number: '6' }, declaration: 'VAR_INPUT Secret : Bool; END_VAR',
          description: null, disabled: false, fault_routine: null, folder: null,
          kind: 'function_block', main_routine: null, name: 'FB_Protected',
          routines: [{
            body: { opaque: { kind: 'KnowHowProtected', reason: 'protected', text: 'SECRET-LOGIC' } },
            config: {}, declaration: null, description: null, folder: null, kind: 'routine',
            language: { other: 'SCL' }, name: 'FB_Protected', pending_edits: false,
            safety: false, signature: null, source_language: 'SCL',
          }],
          safety: false, signature: null, tags: [],
        },
      ],
      revision: 'V4.1', safety_signature: null,
      tags: [
        tag('Intake_Motor_Run', '%Q8.0'),
        tag('Start_PB', '%I8.0'),
        tag('Intake_Speed', '%ID80', 'Real'),
      ],
      tasks: [],
    },
    diagnostics: [{
      code: 'protected-opaque', severity: 'warning',
      message: 'FB_Protected: know-how protected, chỉ tên/kind',
      location: { detail: null, file: null, line: null, program: 'FB_Protected', routine: 'FB_Protected', rung: null },
    }],
    model_version: 1,
    source: {
      convention: 'siemens', dates: [], export: 'full', file_name: 'synthetic.zap21',
      format: { other: 'TIA Portal project' }, omitted: { tag_values: 0, timestamps: 0 },
      properties: {}, reader: 'tia', schema_version: null, software: 'TIA Portal',
      software_version: 'V21',
    },
  },
  version: 1,
};

const OPEN_JSON_MOD = JSON.parse(JSON.stringify(OPEN_JSON)) as typeof OPEN_JSON;
OPEN_JSON_MOD.fingerprint = 'c'.repeat(64);
{
  const main = OPEN_JSON_MOD.project.controller.programs[0] as unknown as {
    routines: Array<{ body: { rungs: Array<Record<string, unknown>> } }>;
  };
  const rung = main.routines[0]?.body.rungs[0] as {
    comment: string | null;
    content: { ladder: { series: Array<{ instruction: { operands: unknown[] } }> } };
  };
  rung.comment = 'comment moi P6.8.3';
  rung.content.ladder.series[0]?.instruction.operands.push({
    access: 'read', direction: 'input', kind: 'literal', label: null,
    negated: false, pin: 'PT', shown: null, value: { text: 'T#120ms' },
  });
  const rungOrig = (OPEN_JSON.project.controller.programs[0] as unknown as {
    routines: Array<{ body: { rungs: Array<Record<string, unknown>> } }>;
  }).routines[0]?.body.rungs[0] as {
    comment: string | null;
    content: { ladder: { series: Array<{ instruction: { operands: unknown[] } }> } };
  };
  rungOrig.comment = 'comment cu P6.8.3';
  rungOrig.content.ladder.series[0]?.instruction.operands.push({
    access: 'read', direction: 'input', kind: 'literal', label: null,
    negated: false, pin: 'PT', shown: null, value: { text: 'T#100ms' },
  });
}

const DOCTOR_JSON = {
  app: null, canonical_version: 1, command: 'doctor',
  formats: [{ built: true, extensions: ['zap21'], id: 'tia', name: 'TIA Portal project' }],
  model_version: 1, network: false,
  parts: { comparison: true, 'cross-reference': true, drawing: true },
  roles: null, rung: '0.1.0',
  terminal: { color: false, is_terminal: false, unicode: true },
  version: 1,
};

/** Zip tối thiểu 1 entry stored (archive tổng hợp, không .zap21 thật). */
function buildZip(name: string, data: Buffer): Buffer {
  const nameBuf = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE((3 << 8) | 20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + nameBuf.length, 12);
  end.writeUInt32LE(local.length + nameBuf.length + data.length, 16);
  return Buffer.concat([local, nameBuf, data, central, nameBuf, end]);
}

test.beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'vcs-e2e-intake-'));
  projectDir = join(root, 'crusher-sequence');
  await cp(join(process.cwd(), 'examples', 'crusher-sequence'), projectDir, { recursive: true });

  // Fake sidecar: script Node shebang tuyệt đối + manifest đúng SHA/size.
  const sidecarDir = join(root, 'sidecar');
  const binDir = join(sidecarDir, `${process.platform}-${process.arch}`);
  await mkdir(join(binDir, 'licenses'), { recursive: true });
  const script = [
    `#!${process.execPath}`,
    `const cmd = process.argv[2];`,
    `if (cmd === 'doctor') { process.stdout.write(${JSON.stringify(JSON.stringify(DOCTOR_JSON))}); }`,
    `else if (cmd === 'open') { const fs = require('node:fs'); const data = fs.readFileSync(process.argv[process.argv.length - 1], 'utf8'); process.stdout.write(data.includes('VCS-MOD') ? ${JSON.stringify(JSON.stringify(OPEN_JSON_MOD))} : ${JSON.stringify(JSON.stringify(OPEN_JSON))}); }`,
    `else { process.exit(3); }`,
    '',
  ].join('\n');
  const binaryName = process.platform === 'win32' ? 'rung.exe' : 'rung';
  await writeFile(join(binDir, binaryName), script, 'utf8');
  await chmod(join(binDir, binaryName), 0o755);
  await writeFile(join(binDir, 'LICENSE'), 'Apache License 2.0 (fake e2e)\n', 'utf8');
  await writeFile(join(binDir, 'licenses', 'cli.txt'), 'fake\n', 'utf8');
  const bytes = Buffer.from(script, 'utf8');
  const manifest = {
    schemaVersion: 1, name: 'rung', version: '0.1.0',
    expectedModelVersion: 1, expectedCanonicalVersion: 1,
    source: {
      project: 'tractian/rung', release: '0.1.0',
      url: 'https://github.com/tractian/rung/releases/tag/0.1.0', note: 'fake e2e',
    },
    license: {
      spdx: 'Apache-2.0', noticeFile: 'NOTICE.md', licenseFileInArchive: 'LICENSE',
      thirdPartyLicensesDirInArchive: 'licenses', note: 'fake e2e',
    },
    binaries: [{
      platform: process.platform, arch: process.arch,
      relativePath: `${process.platform}-${process.arch}/${binaryName}`,
      sizeBytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      archiveName: null, archiveSha256: null, verified: true,
      verifiedNote: 'fake e2e verified',
    }],
  };
  await writeFile(join(sidecarDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  await writeFile(join(sidecarDir, 'NOTICE.md'), '# NOTICE\ntractian/rung Apache-2.0\n', 'utf8');

  server = spawn(
    'npx',
    ['-y', 'tsx', 'apps/cli/src/index.ts', 'serve', projectDir, '--port', String(PORT), '--no-comms'],
    {
      cwd: process.cwd(),
      stdio: 'pipe',
      detached: true,
      env: { ...process.env, VCS_RUNG_SIDECAR_DIR: sidecarDir },
    },
  );
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const res = await fetch(`${BASE}/api/v1/env/health`);
      if (res.ok) break;
    } catch {
      // Server chưa lên.
    }
    if (Date.now() > deadline) throw new Error('server e2e intake không lên trong 90s');
    await new Promise((r) => setTimeout(r, 500));
  }
});

test.afterAll(async () => {
  if (server?.pid !== undefined) {
    try {
      process.kill(-server.pid, 'SIGTERM');
    } catch {
      server.kill('SIGTERM');
    }
  }
  await new Promise((r) => setTimeout(r, 500));
  if (server?.pid !== undefined) {
    try {
      process.kill(-server.pid, 'SIGKILL');
    } catch {
      // Nhóm tiến trình đã chết.
    }
  }
});

test('intake crusher: upload → viewer/protected/xref → staging tick commit, axe, ảnh', async ({
  page,
}) => {
  await page.goto(`${BASE}/p/crusher-sequence/data/intake`);
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('intake-view')).toBeVisible();
  await expect(page.getByTestId('intake-health')).toContainText('rung 0.1.0');
  await expect(page.getByTestId('intake-empty')).toBeVisible();

  await page.getByTestId('intake-file').setInputFiles({
    name: 'synthetic.zap21',
    mimeType: 'application/octet-stream',
    buffer: buildZip('Program blocks/Main.xml', Buffer.from('<Main/>')),
  });
  await expect(page.getByTestId('intake-upload-button')).toBeDisabled();
  await page.getByTestId('intake-confirm').check();
  await page.getByTestId('intake-upload-button').click();

  await expect(page.getByTestId('intake-snapshot')).toBeVisible();
  await expect(page.getByTestId('intake-counts')).toContainText('programs 2');
  await expect(page.getByTestId('intake-counts')).toContainText('tags 3');
  await expect(page.getByTestId('intake-protected')).toContainText('FB_Protected');
  await expect(page.getByTestId('intake-snapshot')).not.toContainText('SECRET-LOGIC');
  await expect(page.getByTestId('intake-snapshot')).not.toContainText('Secret');
  await expect(page.getByTestId('intake-tags')).toContainText('Intake_Motor_Run');
  await expect(page.getByTestId('intake-xref')).toContainText('Start_PB');
  await expect(page.getByTestId('intake-xref')).toContainText('Coil(Intake_Motor_Run)');

  await page.getByTestId('intake-staging-preview').click();
  await expect(page.getByTestId('intake-staging-summary')).toContainText('add 3');
  await expect(page.getByTestId('intake-staging-diff')).toContainText('Intake_Motor_Run');
  // Bỏ tick Speed: chỉ commit 2 tag còn lại.
  await page.getByTestId('intake-staging-tick-Intake_Speed').uncheck();
  await page.getByTestId('intake-staging-commit').click();
  await expect(page.getByTestId('intake-notice')).toContainText('Intake_Motor_Run');

  const tagsText = await readFile(join(projectDir, 'tags', 'tags.yaml'), 'utf8');
  expect(tagsText).toContain('Intake_Motor_Run');
  expect(tagsText).toContain('Start_PB');
  expect(tagsText).not.toContain('Intake_Speed');
  const ledger = await readFile(join(projectDir, 'sources', 'sources.yaml'), 'utf8');
  expect(ledger).toContain('kind: plc-archive');
  expect(ledger).toContain('tags/tags.yaml');

  // P6.8.3: đặt baseline tư vấn từ archive đầu, upload bản mod tổng hợp
  // (sửa comment + hằng T#100ms -> T#120ms, mô phỏng _mod; diff thật
  // _mod.zap21 CHƯA CHẠY), diff baseline vs mod, xuất JSON.
  await page.getByTestId('intake-baseline-name').fill('Baseline S3');
  await page.getByTestId('intake-baseline-create').click();
  await expect(page.getByTestId('intake-baselines')).toContainText('Baseline S3');
  await page.getByTestId('intake-file').setInputFiles({
    name: 'synthetic-mod.zap21',
    mimeType: 'application/octet-stream',
    buffer: buildZip('Program blocks/Main.xml', Buffer.from('<Main VCS-MOD/>')),
  });
  await page.getByTestId('intake-upload-button').click();
  await expect(page.getByTestId('intake-notice')).toContainText('synthetic-mod.zap21');
  await expect(page.getByTestId('intake-counts')).toContainText('programs 2');
  const leftValues = await page
    .locator('[data-testid="intake-diff-left"] option')
    .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
  const baselineValue = leftValues.find((v) => v.startsWith('baseline:'));
  expect(baselineValue).toBeDefined();
  const rightValues = await page
    .locator('[data-testid="intake-diff-right"] option')
    .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
  const modValue = rightValues.find((v) => v.includes('mod')) ?? rightValues[rightValues.length - 1];
  await page.getByTestId('intake-diff-left').selectOption(baselineValue as string);
  await page.getByTestId('intake-diff-right').selectOption(modValue as string);
  await page.getByTestId('intake-diff-run').click();
  await expect(page.getByTestId('intake-diff-result')).toBeVisible();
  await expect(page.getByTestId('intake-diff-summary')).toContainText('advisory-insufficient-coverage');
  await expect(page.getByTestId('intake-diff-summary')).toContainText('unknown-protected 1');
  await expect(page.getByTestId('intake-diff-items')).toContainText('T#120ms');
  await expect(page.getByTestId('intake-diff-items')).toContainText('comment moi P6.8.3');
  await expect(page.getByTestId('intake-diff-items')).toContainText('unknown-protected');
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('intake-diff-export-json').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain('.json');

  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help} :: ${v.nodes.map((n) => n.html).join(' | ')}`),
  ).toEqual([]);

  const shotDir = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.8.2');
  await mkdir(shotDir, { recursive: true });
  await page.screenshot({ path: join(shotDir, 'data-intake.png'), fullPage: true });
  await page.setViewportSize({ width: 1152, height: 800 });
  await page.evaluate(() => { window.scrollTo(0, 0); });
  await page.screenshot({
    path: join(process.cwd(), 'apps', 'web', 'public', 'help', 'data-intake-light.png'),
  });
  const shotDir683 = join(process.cwd(), 'docs', 'acceptance', 'M6', 'P6.8.3');
  await mkdir(shotDir683, { recursive: true });
  await page.getByTestId('intake-diff').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(shotDir683, 'data-intake-diff.png'), fullPage: true });
  await page.getByTestId('intake-diff').evaluate((el) => {
    el.scrollIntoView({ block: 'start' });
  });
  await page.waitForTimeout(300);
  await page.screenshot({
    path: join(process.cwd(), 'apps', 'web', 'public', 'help', 'data-intake-diff-light.png'),
  });
});
