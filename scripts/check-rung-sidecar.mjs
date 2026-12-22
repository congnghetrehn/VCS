#!/usr/bin/env node
// check-rung-sidecar — kiểm manifest đóng gói sidecar rung (P6.8.1,
// docs/plans/P6.8.1.md mục 3 commit 2).
//
// Kiểm: cấu trúc manifest (version/model/canonical kỳ vọng, nguồn release,
// license/notice), entry verified phải có SHA-256 64 hex + kích thước > 0 +
// đường dẫn tương đối an toàn; entry chưa verify phải để sha256/sizeBytes null
// tường minh (cấm số bịa/một nửa). Binary có mặt cạnh manifest (hoặc qua
// --binary) thì kiểm kích thước + SHA-256 thật và LICENSE/licenses/ đi kèm;
// binary vắng chỉ báo rõ, trừ khi --require-binary thì đỏ.
//
// Chạy: node scripts/check-rung-sidecar.mjs [--root <dir>]
//       [--binary <path> --platform <p> --arch <a>] [--require-binary]
// Exit 0 khớp; exit 1 + danh sách lệch (đối tượng/vị trí/hướng sửa).

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
function argValue(name) {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : undefined;
}
const ROOT = resolve(argValue('--root') ?? join(scriptDir, '..'));
const SIDECAR_DIR = join(ROOT, 'sidecars', 'rung');
const REQUIRE_BINARY = args.includes('--require-binary');
const BINARY_OVERRIDE = argValue('--binary');
const PLATFORM = argValue('--platform') ?? process.platform;
const ARCH = argValue('--arch') ?? process.arch;

const errors = [];
const notes = [];
function fail(object, location, fix) {
  errors.push(`LỆCH: ${object} | vị trí: ${location} | hướng sửa: ${fix}`);
}

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function isSafeRelativePath(p) {
  return (
    typeof p === 'string' &&
    p.length > 0 &&
    !p.startsWith('/') &&
    !p.startsWith('\\') &&
    !/^[A-Za-z]:/.test(p) &&
    !p.split(/[\\/]/).includes('..')
  );
}

const manifestPath = join(SIDECAR_DIR, 'manifest.json');
let manifest = null;
if (!existsSync(manifestPath)) {
  fail('manifest rung', manifestPath, 'tạo sidecars/rung/manifest.json theo docs/plans/P6.8.1.md');
} else {
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    fail('manifest rung', manifestPath, `JSON hỏng: ${err instanceof Error ? err.message : String(err)}`);
  }
}

if (manifest !== null) {
  if (manifest.schemaVersion !== 1) fail('schemaVersion', manifestPath, 'phải là 1');
  if (manifest.name !== 'rung') fail('name', manifestPath, 'phải là "rung"');
  if (typeof manifest.version !== 'string' || manifest.version === '') {
    fail('version', manifestPath, 'ghim version rung tường minh, vd "0.1.0"');
  }
  for (const field of ['expectedModelVersion', 'expectedCanonicalVersion']) {
    if (!Number.isInteger(manifest[field]) || manifest[field] < 1) {
      fail(field, manifestPath, 'số nguyên >= 1 theo rung doctor đã đo (S10: model v1, canonical v1)');
    }
  }
  const source = manifest.source ?? {};
  if (typeof source.url !== 'string' || !source.url.startsWith('https://')) {
    fail('source.url', manifestPath, 'URL release chính thức https');
  }
  const license = manifest.license ?? {};
  if (license.spdx !== 'Apache-2.0') fail('license.spdx', manifestPath, 'rung 0.1.0 là Apache-2.0 (S10)');
  const noticePath = join(SIDECAR_DIR, typeof license.noticeFile === 'string' ? license.noticeFile : 'NOTICE.md');
  if (!existsSync(noticePath)) {
    fail('license/notice', noticePath, 'NOTICE đi kèm manifest, ghi nguồn + Apache-2.0 + LICENSE/licenses của kit');
  } else {
    const notice = readFileSync(noticePath, 'utf8');
    if (!notice.includes('Apache-2.0') || !notice.includes('tractian/rung')) {
      fail('license/notice', noticePath, 'NOTICE phải nêu tractian/rung + Apache-2.0');
    }
  }
  if (!Array.isArray(manifest.binaries) || manifest.binaries.length === 0) {
    fail('binaries', manifestPath, 'ít nhất một entry platform/arch');
  } else {
    const seen = new Set();
    for (const entry of manifest.binaries) {
      const label = `${String(entry.platform)}-${String(entry.arch)}`;
      if (seen.has(label)) fail(`binary ${label}`, manifestPath, 'entry platform/arch trùng');
      seen.add(label);
      if (!isSafeRelativePath(entry.relativePath)) {
        fail(`binary ${label} relativePath`, manifestPath, 'đường dẫn tương đối an toàn trong sidecars/rung');
      }
      if (entry.verified === true) {
        if (typeof entry.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(entry.sha256)) {
          fail(`binary ${label} sha256`, manifestPath, 'entry verified cần SHA-256 64 hex đo từ release chính thức');
        }
        if (!Number.isInteger(entry.sizeBytes) || entry.sizeBytes <= 0) {
          fail(`binary ${label} sizeBytes`, manifestPath, 'entry verified cần kích thước byte đo thật > 0');
        }
      } else if (entry.verified === false) {
        if (entry.sha256 !== null || entry.sizeBytes !== null) {
          fail(
            `binary ${label} chưa verify`,
            manifestPath,
            'chưa verify thì sha256/sizeBytes phải null tường minh; đo thật rồi mới đặt verified=true',
          );
        }
        notes.push(`binary ${label}: CHƯA VERIFY (manifest ghi tường minh, health sẽ từ chối thực thi)`);
      } else {
        fail(`binary ${label} verified`, manifestPath, 'verified phải là boolean tường minh');
      }
    }

    // Kiểm binary thật: --binary tường minh, hoặc file cạnh manifest của
    // platform/arch đang xét. Vắng mặt không đỏ trừ --require-binary.
    const entry = manifest.binaries.find((b) => b.platform === PLATFORM && b.arch === ARCH);
    if (entry === undefined) {
      if (REQUIRE_BINARY) fail(`binary ${PLATFORM}-${ARCH}`, manifestPath, 'manifest thiếu entry cho nền tảng này');
      else notes.push(`binary ${PLATFORM}-${ARCH}: manifest không có entry cho nền tảng này`);
    } else {
      const binaryPath =
        BINARY_OVERRIDE !== undefined ? resolve(BINARY_OVERRIDE) : join(SIDECAR_DIR, entry.relativePath);
      if (!existsSync(binaryPath)) {
        if (REQUIRE_BINARY) {
          fail(`binary ${PLATFORM}-${ARCH}`, binaryPath, 'đặt binary release đã verify vào kit cạnh manifest');
        } else {
          notes.push(`binary ${PLATFORM}-${ARCH}: vắng mặt tại ${binaryPath} (kit offline mới có; chưa kiểm checksum thật)`);
        }
      } else if (entry.verified !== true) {
        fail(
          `binary ${PLATFORM}-${ARCH}`,
          binaryPath,
          'binary có mặt nhưng manifest chưa verify — đo SHA-256/kích thước từ release chính thức rồi cập nhật manifest, không chạy bản chưa verify',
        );
      } else {
        const size = statSync(binaryPath).size;
        if (size !== entry.sizeBytes) {
          fail(`binary ${PLATFORM}-${ARCH} kích thước`, binaryPath, `${size} byte != manifest ${entry.sizeBytes} byte`);
        }
        const hash = sha256File(binaryPath);
        if (hash !== entry.sha256) {
          fail(`binary ${PLATFORM}-${ARCH} SHA-256`, binaryPath, `${hash} != manifest ${entry.sha256}`);
        }
        const dir = dirname(binaryPath);
        if (!existsSync(join(dir, 'LICENSE'))) {
          fail(`binary ${PLATFORM}-${ARCH} LICENSE`, dir, 'kit phải kèm LICENSE của archive release cạnh binary');
        }
        if (!existsSync(join(dir, 'licenses'))) {
          fail(`binary ${PLATFORM}-${ARCH} licenses/`, dir, 'kit phải kèm licenses/ thành phần thứ ba của archive release');
        }
        if (errors.length === 0) notes.push(`binary ${PLATFORM}-${ARCH}: kích thước + SHA-256 + LICENSE/licenses khớp manifest`);
      }
    }
  }
}

for (const note of notes) console.log(`check-rung-sidecar: ${note}`);
if (errors.length > 0) {
  for (const e of errors) console.error(e);
  console.error(`check-rung-sidecar: ${errors.length} lệch.`);
  process.exit(1);
}
console.log('check-rung-sidecar: manifest + license/notice khớp.');
