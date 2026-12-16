// Test import SimaticML mode logic tren 4 block that T-003 V21 — @vcs/vendor-siemens (P5.8).
// Local-only: `skipIf` khi `fixtures-real/T-003-V21/` vang (CI khong co file that).
// Golden trace chay (Motor_Run=1, Tag_6=13, Opened=1) o logic-real.test.ts
// (can Interpreter — chi import duoc trong vendor-siemens).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { importSimaticML, type SimaticFile, type SimaticManifest } from '@vcs/vendor-siemens';

const FIXTURES_DIR = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', 'fixtures-real', 'T-003-V21');
const MANIFEST_PATH = join(FIXTURES_DIR, 'manifest.json');
const HAS_FIXTURES = existsSync(MANIFEST_PATH);

function sha256Normalized(text: string): string {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  return createHash('sha256').update(clean.replace(/\r\n/g, '\n'), 'utf8').digest('hex');
}

function loadFiles(): { files: SimaticFile[]; manifest: SimaticManifest } {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as SimaticManifest;
  const files: SimaticFile[] = manifest.files.map((f) => {
    const base = f.path.split('/').pop() as string;
    return { path: f.path, content: readFileSync(join(FIXTURES_DIR, base), 'utf8') };
  });
  return { files, manifest };
}

describe.skipIf(!HAS_FIXTURES)('simaticml-logic-real — 4 block logic that T-003 V21', () => {
  it('mode all: 4/4 block converted, 6/7 networks; SCL FB_Motor/FC_Calc dung lai verbatim', () => {
    const { files, manifest } = loadFiles();
    const hashes = new Map(files.map((f) => [f.path, sha256Normalized(f.content)]));
    const result = importSimaticML(files, {
      controller: 'PLC_1',
      mode: 'all',
      manifest,
      hashes,
      verifyHashes: true,
      ...(manifest.exportedAtUtc !== undefined ? { generatedAt: manifest.exportedAtUtc } : {}),
    });
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const logic = result.logic;
    expect(logic).toBeDefined();
    expect(logic?.metrics.blocksTotal).toBe(4);
    expect(logic?.metrics.blocksConverted).toBe(4);
    expect(logic?.metrics.blocksSkipped).toBe(0);
    expect(logic?.metrics.networksTotal).toBe(8);
    expect(logic?.metrics.networksConverted).toBe(6);
    expect(logic?.metrics.unsupported).toEqual([]);
    expect(result.report.metrics.logicBlocks).toBe(4);
    expect(result.report.metrics.logicRate).toBe(1);
    const scl = new Map(logic?.generatedScl.map((g) => [g.block, g.scl]) ?? []);
    expect(scl.get('FB_Motor')).toContain('#Seal := (#Start AND #Permissive) OR (#Seal AND NOT #Stop);');
    expect(scl.get('FB_Motor')).toContain('#Running := #Seal;');
    expect(scl.get('FC_Calc')).toContain('#FC_Calc := #A + #B;');
    // LAD render don gian (C3): OB1 goi FB_Motor, FB_Valve co Opened.
    expect(scl.get('Main')).toContain('FB_Motor');
    expect(scl.get('FB_Valve')).toContain('Opened');
  });
});
