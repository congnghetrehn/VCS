#!/usr/bin/env node
// Đóng gói bộ kit training offline VCS (P6.9.4, spec docs/plans/P6.9.2.md
// mục 7): webapp offline (node.exe portable + .bat + app dist + runtime
// node_modules) + tutorial Markdown/PDF/assets + project mẫu +
// training-data đầy đủ mọi file tutorial tham chiếu + README checklist +
// MANIFEST.yaml (version/commit/ngày/SHA256 từng phần chính).
//
// Đóng gói (chạy ở gốc repo, sau `pnpm build`):
//   node scripts/package-training-kit.mjs \
//     --node-exe <node.exe|kit-tien-than.zip> --node-version v22.14.0 \
//     [--runtime-from <kit-tien-than.zip>] \
//     [--out <zip>] [--staging <dir>] [--commit <sha>] [--date YYYY-MM-DD]
//   Thiếu --runtime-from thì `npm install --omit=dev` trong staging
//   (npm_config_platform=win32/arch=x64 để lấy prebuild Windows);
//   có --runtime-from thì tái dùng app/node_modules của kit tiền thân
//   CHỈ khi deps ghim khớp tuyệt đối package.json hiện hành — lệch là
//   dừng lỗi, không đóng kit lẫn version. Thiếu đầu vào (dist, node.exe,
//   Chromium cho PDF, unzip/zip) → lỗi rõ ràng, không đóng kit giả.
//
// Kiểm chứng độc lập một zip đã đóng (giải nén bản sạch tạm):
//   node scripts/package-training-kit.mjs --verify <zip>
//   Kiểm cấu trúc spec, checksum MANIFEST từng phần, mọi tham chiếu
//   training-data/… trong tutorial tồn tại trong zip, PDF thật, .bat
//   đúng tên file/cổng 4170, không lộ đường dẫn cá nhân /home/…
//
// Windows thật (node.exe/.bat) KHÔNG chạy được trên VM Linux: script chỉ
// kiểm cấu trúc/checksum/text; README kit ghi rõ CHƯA CHẠY Windows thật.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync,
  rmSync, statSync, writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const KIT_NAME = 'vcs-training-kit';
const FROZEN_COMMIT = '14d227ddb1fb26ffdccab29b4554e168539e6f58';
const EXAMPLES = ['crusher-sequence', 'hello-tags', 'motor-interlock', 'pid-loop'];
const BATS = ['chay-crusher.bat', 'chay-workspace.bat', 'chay-pid-loop.bat', 'cap-nhat-va-chay.bat', 'vcs.bat'];

const args = process.argv.slice(2);
function opt(name, fallback = null) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}
function fail(msg) {
  console.error(`package-training-kit: LỖI — ${msg}`);
  process.exit(2);
}
function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}
function walkFiles(dir, base = dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, base, out);
    else if (entry.isFile()) out.push(relative(base, full).split(sep).join('/'));
  }
  return out;
}
/** SHA256 một phần kit: hash của danh sách "đường-dẫn sha256-file" đã sắp. */
function sectionHash(dir) {
  const files = walkFiles(dir);
  const h = createHash('sha256');
  let bytes = 0;
  for (const rel of files) {
    const full = join(dir, rel);
    bytes += statSync(full).size;
    h.update(`${rel} ${sha256File(full)}\n`);
  }
  return { files: files.length, bytes, sha256: h.digest('hex') };
}
function run(cmd, cmdArgs, options = {}) {
  return execFileSync(cmd, cmdArgs, { encoding: 'utf8', ...options });
}
function unzipEntries(zipPath, patterns, destDir) {
  mkdirSync(destDir, { recursive: true });
  try {
    run('unzip', ['-o', '-q', zipPath, ...patterns, '-d', destDir]);
  } catch (e) {
    fail(`không giải nén được ${zipPath} (cần lệnh unzip): ${e.message}`);
  }
}
function findFile(dir, suffix) {
  for (const rel of walkFiles(dir)) if (rel.endsWith(suffix)) return join(dir, rel);
  return null;
}

/** Deps runtime ghim version: hợp deps không-workspace của server + cli. */
function runtimeDeps() {
  const deps = {};
  for (const app of ['apps/server/package.json', 'apps/cli/package.json']) {
    const pkg = JSON.parse(readFileSync(join(ROOT, app), 'utf8'));
    for (const [name, version] of Object.entries(pkg.dependencies ?? {})) {
      if (version.startsWith('workspace:')) continue;
      if (deps[name] && deps[name] !== version) {
        fail(`deps runtime lệch version giữa server/cli: ${name} ${deps[name]} vs ${version}`);
      }
      deps[name] = version;
    }
  }
  return Object.fromEntries(Object.entries(deps).sort(([a], [b]) => a.localeCompare(b)));
}

function batRun({ title, banner, projectArg, projectCheck, openNote, mkdirWorkspace = false }) {
  const lines = [
    '@echo off',
    'chcp 65001 >nul',
    'setlocal EnableExtensions',
    'cd /d "%~dp0"',
    `title VCS Training Kit - ${title}`,
    'echo ============================================================',
    'echo  VCS Training Kit offline (webapp + tutorial + training-data)',
    `echo  ${banner}`,
    'echo  Dia chi: http://127.0.0.1:4170',
    'echo  Tutorial: mo tutorial\\vcs-tutorial.pdf hoac tutorial\\README.md',
    'echo ============================================================',
    'echo.',
    'set "KITDIR=%CD%"',
    'if /I "%KITDIR:~0,2%"=="Z:" echo CANH BAO: dang chay kit tu o Z: (o mang). Nen giai nen kit o C:\\vcs-training-kit roi chay tu do.',
    'if not "%KITDIR: =%"=="%KITDIR%" echo CANH BAO: duong dan kit co dau cach: "%KITDIR%". Nen giai nen kit o C:\\vcs-training-kit (khong dau cach).',
    'if not exist "%~dp0node.exe" goto :thieu_node',
    'if not exist "%~dp0app\\apps\\server\\dist\\main.js" goto :thieu_app',
    ...(projectCheck ? [`if not exist "%~dp0${projectCheck}" goto :thieu_app`] : []),
    ...(mkdirWorkspace ? ['if not exist "%~dp0workspace" mkdir "%~dp0workspace"'] : []),
    'echo Kiem tra Node di kem kit:',
    '"%~dp0node.exe" --version',
    'if errorlevel 1 goto :loi_node',
    'netstat -ano | findstr /C:":4170 " | findstr /C:"LISTENING" >nul',
    'if not errorlevel 1 goto :cong_ban',
    'if not exist "%~dp0logs" mkdir "%~dp0logs"',
    'set "TS="',
    'for /f %%i in (\'powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"\') do set "TS=%%i"',
    'if not defined TS set "TS=khong-ro-gio"',
    'set "LOGFILE=%~dp0logs\\server-%TS%.log"',
    'echo.',
    `echo ${openNote}`,
    'echo Server dang khoi dong, trinh duyet se tu mo http://127.0.0.1:4170',
    'echo khi server san sang (thuong vai giay). Neu trinh duyet khong tu mo,',
    'echo mo tay dia chi tren. Log: %LOGFILE%',
    'echo Dung server: nhan Ctrl+C trong cua so nay, hoac dong cua so.',
    'echo ============================================================',
    'start "" /min powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 60;$i++){try{Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://127.0.0.1:4170/ | Out-Null; Start-Process \'http://127.0.0.1:4170\'; break}catch{Start-Sleep -Milliseconds 500}}"',
    `powershell -NoProfile -Command "& '%~dp0node.exe' '%~dp0app\\apps\\server\\dist\\main.js' ${projectArg} --port 4170 --host 127.0.0.1 2>&1 | Tee-Object -FilePath '%LOGFILE%'"`,
    'echo.',
    'echo ============================================================',
    'echo Server da dung. Log nam o: %LOGFILE%',
    'echo Neu server dung vi loi, chup man hinh cua so nay va gui kem',
    'echo file log tren cho nguoi phu trach kit.',
    'pause',
    'exit /b 0',
    '',
    ':thieu_node',
    'echo LOI: khong thay node.exe canh file .bat nay.',
    'echo Kit giai nen thieu file, hoac dang chay .bat tu trong file zip.',
    'echo Giai nen toan bo zip ra C:\\vcs-training-kit roi double-click lai.',
    'pause',
    'exit /b 1',
    '',
    ':thieu_app',
    'echo LOI: khong thay app\\apps\\server\\dist\\main.js (hoac du an mau) trong kit.',
    'echo Kit giai nen thieu file. Xoa thu muc kit nay, giai nen lai toan bo',
    'echo zip ra C:\\vcs-training-kit (khong giai nen de len kit cu).',
    'pause',
    'exit /b 1',
    '',
    ':loi_node',
    'echo LOI: node.exe di kem kit khong chay duoc tren may nay.',
    'echo Chup man hinh cua so nay gui nguoi phu trach, dung tu cai Node khac de thay.',
    'pause',
    'exit /b 1',
    '',
    ':cong_ban',
    'echo LOI: cong 4170 dang ban - nhieu kha nang mot cua so server VCS',
    'echo khac dang chay. Dong cua so server cu (hoac nhan Ctrl+C o do)',
    'echo roi chay lai file nay. Neu khong thay cua so nao, mo Task Manager,',
    'echo tim node.exe cua kit va End task, roi chay lai.',
    'pause',
    'exit /b 1',
    '',
  ];
  return lines.join('\r\n');
}

function batUpdate() {
  const lines = [
    '@echo off',
    'chcp 65001 >nul',
    'setlocal EnableExtensions',
    'cd /d "%~dp0"',
    'title VCS - Cap nhat ban moi nhat va chay webapp',
    'echo ============================================================',
    'echo  VCS: cap nhat develop moi nhat roi chay webapp (Crusher)',
    'echo  File nay dung tren may CO internet + da clone repo VCS.',
    'echo  KHONG dung tren rig offline, KHONG chay trong thu muc kit.',
    'echo ============================================================',
    'echo.',
    'if not exist ".git" goto :khong_phai_repo',
    'where git >nul 2>nul',
    'if errorlevel 1 goto :thieu_git',
    'where node >nul 2>nul',
    'if errorlevel 1 goto :thieu_node',
    'where pnpm >nul 2>nul',
    'if errorlevel 1 goto :thieu_pnpm',
    'echo [1/5] Chuyen sang nhanh develop...',
    'git checkout develop',
    'if errorlevel 1 goto :loi',
    'echo [2/5] Keo code moi nhat (git pull --ff-only)...',
    'git pull --ff-only',
    'if errorlevel 1 goto :loi',
    'git log --oneline -1',
    'echo [3/5] Cai thu vien theo lockfile...',
    'call pnpm install --frozen-lockfile',
    'if errorlevel 1 goto :loi',
    'echo [4/5] Build toan bo (khong build la xem UI cu)...',
    'call pnpm build',
    'if errorlevel 1 goto :loi',
    'echo [5/5] Chay server Crusher, trinh duyet se mo http://127.0.0.1:4170',
    'echo Dung server: nhan Ctrl+C trong cua so nay, hoac dong cua so.',
    'call pnpm vcs serve examples/crusher-sequence --open',
    'echo Server da dung.',
    'pause',
    'exit /b 0',
    '',
    ':khong_phai_repo',
    'echo LOI: thu muc nay khong phai goc repo VCS (khong thay .git).',
    'echo Copy file nay vao goc clone repo tren may co internet roi chay.',
    'echo Trong thu muc kit offline thi dung chay-crusher.bat.',
    'pause',
    'exit /b 1',
    ':thieu_git',
    'echo LOI: may chua co git tren PATH. Cai Git for Windows roi chay lai.',
    'pause',
    'exit /b 1',
    ':thieu_node',
    'echo LOI: may chua co Node tren PATH. Cai Node 22 roi chay lai.',
    'pause',
    'exit /b 1',
    ':thieu_pnpm',
    'echo LOI: may chua co pnpm tren PATH.',
    'echo Neu da co Node 22: corepack enable ^&^& corepack prepare pnpm@10.15.0 --activate',
    'pause',
    'exit /b 1',
    ':loi',
    'echo LOI o buoc tren. Script KHONG tu stash/reset thay ban.',
    'echo Xem thong bao loi o tren, xu ly xong roi chay lai.',
    'pause',
    'exit /b 1',
    '',
  ];
  return lines.join('\r\n');
}

function batVcs() {
  const lines = [
    '@echo off',
    'chcp 65001 >nul',
    'setlocal EnableExtensions',
    'rem Shim CLI cua kit: go "vcs <lenh>" tu thu muc kit (phu luc E).',
    'rem Vi du: vcs version | vcs validate app\\examples\\crusher-sequence',
    'if not exist "%~dp0node.exe" goto :thieu_node',
    'if not exist "%~dp0app\\apps\\cli\\dist\\index.js" goto :thieu_app',
    '"%~dp0node.exe" "%~dp0app\\apps\\cli\\dist\\index.js" %*',
    'exit /b %ERRORLEVEL%',
    ':thieu_node',
    'echo LOI: khong thay node.exe canh vcs.bat. Giai nen toan bo kit ra C:\\vcs-training-kit roi chay lai.',
    'exit /b 1',
    ':thieu_app',
    'echo LOI: khong thay app\\apps\\cli\\dist\\index.js trong kit. Giai nen lai toan bo zip vao thu muc trong.',
    'exit /b 1',
    '',
  ];
  return lines.join('\r\n');
}

function kitReadme({ date, appVersion, commit, nodeVersion }) {
  return `# Bộ kit training offline VCS — webapp + tutorial + training-data

Kit đóng ngày **${date}**, app **${appVersion}**, tutorial/kit tại commit
\`${commit}\`; số liệu/giao diện tutorial đóng băng tại commit
\`${FROZEN_COMMIT}\` (phụ lục G của tutorial). Kit tự chứa mọi thứ để học
offline: Node portable, webapp đã build, tutorial Markdown + PDF, 4 project
mẫu và toàn bộ file thực hành \`training-data/\` theo chương. **Không cần
internet, không cần cài Node/pnpm** — giải nén xong double-click là chạy.
Kit chỉ nghe \`127.0.0.1:4170\` (chỉ máy này mở được), không nối
PLCSIM/PLC/SCADA thật.

> **Trạng thái kiểm chứng:** cấu trúc, checksum MANIFEST, file tham chiếu
> và server (Node Linux tương đương) đã kiểm tự động khi đóng kit.
> **Windows thật CHƯA CHẠY** tại thời điểm đóng bộ này — lần chạy đầu trên
> Windows, đối chiếu checklist mục 3; lệch checkpoint thì chụp cửa sổ
> console + gửi kèm file trong \`logs/\` cho người phụ trách kit.

## 1. Giải nén (làm một lần)

1. Chuột phải file zip → **Extract All...** → sửa ô đích thành \`C:\\\` →
   **Extract**. Kết quả đúng là thư mục \`C:\\vcs-training-kit\`.
   - Giải nén ở ổ local ngắn, không dấu cách. Đừng giải nén lên ổ mạng
     \`Z:\` hay đường dẫn có dấu cách — file \`.bat\` sẽ cảnh báo.
   - **Đừng giải nén đè lên kit cũ** (đổi tên/xóa kit cũ trước), đừng
     double-click \`.bat\` khi còn ở trong cửa sổ zip.
2. Kiểm nhanh đủ các mục ở gốc kit: \`README.md\` (file này),
   \`MANIFEST.yaml\`, \`node.exe\`, 3 file \`chay-*.bat\`,
   \`cap-nhat-va-chay.bat\`, \`vcs.bat\` (shim CLI),
   \`app/\`, \`tutorial/\`, \`training-data/\`, \`logs/\`.

## 2. Chạy và học

| Việc | Cách làm |
|---|---|
| Học tuyến chính | Mở \`tutorial/vcs-tutorial.pdf\` (hoặc \`tutorial/README.md\`), bắt đầu chương 0 → 1 |
| Chạy dự án mẫu chính | Double-click \`chay-crusher.bat\` → trình duyệt mở http://127.0.0.1:4170 |
| Bài phụ PID | Double-click \`chay-pid-loop.bat\` |
| Workspace trống tự tạo dự án (chương 2) | Double-click \`chay-workspace.bat\` — serve thư mục \`workspace/\` trong kit (tạo lần đầu nếu chưa có), không có thẻ mẫu sẵn; dự án bạn tạo nằm ở đó, không sửa \`app/examples/\` gốc |
| Lệnh CLI của kit (chương 13–18/20, phụ lục E) | Mở Command Prompt tại thư mục kit, gõ \`vcs <lệnh>\` (file \`vcs.bat\` cạnh \`node.exe\`), ví dụ \`vcs version\`, \`vcs validate app\\examples\\crusher-sequence\` |
| File thực hành từng chương | Thư mục \`training-data/\` theo số chương — chương bảo mở/import file nào thì lấy đúng file đó; danh mục + nguồn ở \`tutorial/training-data.md\` |
| Cập nhật từ repo (máy có internet) | Copy \`cap-nhat-va-chay.bat\` vào gốc clone repo rồi chạy ở đó — không chạy trong kit |

Giữ nguyên cửa sổ console khi học (đóng là dừng server); log ghi ở
\`logs/server-<ngày-giờ>.log\`. Dừng server: Ctrl+C trong cửa sổ console.
Nếu SmartScreen/Defender hỏi về \`node.exe\`/\`.bat\`: đây là Node portable
đi kèm kit — chọn **More info → Run anyway** / **Allow**, đừng tắt
Defender/antivirus. Cổng 4170 bận nghĩa là một server VCS khác đang chạy:
đóng cửa sổ cũ rồi chạy lại.

## 3. Checklist checkpoint lần chạy đầu

- [ ] Console in banner VCS Training Kit, kiểm tra Node in đúng phiên bản
      \`${nodeVersion}\` (khớp \`MANIFEST.yaml\` mục nodeExe), log có dòng
      server listening tại \`http://127.0.0.1:4170\`.
- [ ] Trình duyệt mở được webapp, dự án Crusher Sequence hiện ở menu/danh
      sách dự án (chương 1).
- [ ] Dock Problems của crusher sạch: **0 error · 30 warning** (allowlist
      đã biết, chương 1/5 giải thích từng nhóm).
- [ ] Ma trận C&E: 20 cause · 9 effect · 70 cell BOUND (chương 12).
- [ ] Mở được \`tutorial/vcs-tutorial.pdf\`, mục lục tới chương 0–21 +
      phụ lục; \`training-data/\` có thư mục ch03/ch06/ch10/ch11/ch13/
      ch14/ch15/ch16/ch20.
- [ ] \`MANIFEST.yaml\` ghi đúng ngày đóng, commit tutorial và SHA256 từng
      phần; nghi ngờ kit lẫn/hỏng thì đối chiếu checksum trước khi học.

## 4. Giới hạn phải biết trước khi học

- Dữ liệu thực hành là **synthetic/mẫu**, không phải dữ liệu khách hay
  manual hãng. Mô phỏng nội bộ không phải PLC thật; training/practice
  không phải bằng chứng FAT hay chứng chỉ official.
- Cảnh báo bằng chứng nêu tại chỗ từng chương: witness tự xác nhận, ký
  lite không PKI, gói FAT chưa mỏ neo hash ngoài gói (OQ-594), crusher
  GS UNBOUND, twin read-only với mô hình synthetic.
- Số kỳ vọng khớp commit đóng băng ở phụ lục G; sửa project mẫu gốc sẽ
  làm số đổi — chương nào bảo dùng bản sao thì sao chép project ra thư
  mục riêng trước khi sửa.
- Bản tiếng Việt là chuẩn; tutorial tiếng Anh dịch sau cổng G6.9.

## 5. Cấu trúc kit

\`\`\`
vcs-training-kit/
  README.md  MANIFEST.yaml  node.exe  vcs.bat
  chay-crusher.bat  chay-workspace.bat  chay-pid-loop.bat  cap-nhat-va-chay.bat
  workspace/      sinh khi chạy chay-workspace.bat lần đầu (dự án tự tạo chương 2)
  app/            webapp đã build + project mẫu + templates + runtime
  tutorial/       Markdown chương 0–21 + phụ lục A–G + assets + vcs-tutorial.pdf
  training-data/  file thực hành synthetic theo chương (khai ở tutorial/training-data.md)
  logs/           log server từng lần chạy
\`\`\`
`;
}

function build() {
  const date = opt('--date', new Date().toISOString().slice(0, 10));
  let commit = opt('--commit');
  if (!commit) {
    try { commit = run('git', ['rev-parse', 'HEAD'], { cwd: ROOT }).trim(); }
    catch { fail('không đọc được git HEAD — truyền --commit <sha> tường minh'); }
  }
  const nodeExeArg = opt('--node-exe');
  if (!nodeExeArg) fail('thiếu --node-exe <node.exe|kit-tien-than.zip> (Node portable Windows đi kèm kit)');
  const nodeVersion = opt('--node-version');
  if (!nodeVersion || !/^v\d+\.\d+\.\d+$/.test(nodeVersion)) {
    fail('thiếu/sai --node-version vX.Y.Z (version thật của node.exe đi kèm, ghi vào MANIFEST — spec P6.9.2 mục 7; đo bằng node.exe --version trên Windows hoặc README kit tiền thân)');
  }
  const required = [
    'apps/server/dist/main.js', 'apps/cli/dist', 'apps/web/dist/index.html',
    'templates', 'docs/tutorial/README.md', 'docs/tutorial/training-data',
    ...EXAMPLES.map((e) => `examples/${e}`),
  ];
  const missing = required.filter((p) => !existsSync(join(ROOT, p)));
  if (missing.length) fail(`thiếu đầu vào build: ${missing.join(', ')} — chạy pnpm build trước, không đóng kit giả`);
  const cliDist = readdirSync(join(ROOT, 'apps/cli/dist')).filter((f) => f.endsWith('.js'));
  if (!cliDist.length) fail('apps/cli/dist không có file .js — chạy pnpm build trước');

  // Staging mặc định cạnh thư mục làm việc, KHÔNG os.tmpdir: kit ~300 MB
  // giải nén, /tmp tmpfs nhỏ (512 MB trên VM gate) sẽ đầy giữa chừng.
  const staging = resolve(opt('--staging', join(process.cwd(), `.vcs-kit-staging-${date}`)));
  const kit = join(staging, KIT_NAME);
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(join(kit, 'logs'), { recursive: true });
  writeFileSync(join(kit, 'logs', '.gitkeep'), '');

  // app/: dist + examples + templates + runtime package.json/node_modules
  for (const app of ['server', 'cli', 'web']) {
    cpSync(join(ROOT, 'apps', app, 'dist'), join(kit, 'app', 'apps', app, 'dist'), { recursive: true });
  }
  for (const ex of EXAMPLES) {
    cpSync(join(ROOT, 'examples', ex), join(kit, 'app', 'examples', ex), {
      recursive: true,
      filter: (src) => !/(^|[\\/])(\.vcs|node_modules|dist)([\\/]|$)/.test(relative(join(ROOT, 'examples', ex), src)),
    });
  }
  cpSync(join(ROOT, 'templates'), join(kit, 'app', 'templates'), { recursive: true });
  const appVersion = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
  const deps = runtimeDeps();
  writeFileSync(join(kit, 'app', 'package.json'), `${JSON.stringify({
    name: 'vcs-training-kit-runtime',
    version: appVersion,
    private: true,
    type: 'module',
    description: `Runtime deps kit training offline VCS, ghim version theo apps/server+apps/cli tại commit ${commit}. Không sửa tay; kit mới đóng lại bằng scripts/package-training-kit.mjs. proper-lockfile cố ý vắng mặt (optional peer, xem apps/server/tsup.config.ts).`,
    dependencies: deps,
  }, null, 2)}\n`);

  const runtimeFrom = opt('--runtime-from');
  if (runtimeFrom) {
    if (!existsSync(runtimeFrom)) fail(`--runtime-from không tồn tại: ${runtimeFrom}`);
    const tmp = mkdtempSync(join(dirname(staging), '.vcs-kit-runtime-'));
    unzipEntries(resolve(runtimeFrom), ['*/app/package.json', '*/app/node_modules/*'], tmp);
    const prevPkgPath = findFile(tmp, 'app/package.json');
    if (!prevPkgPath) fail(`kit tiền thân ${runtimeFrom} không có app/package.json`);
    const prevDeps = JSON.parse(readFileSync(prevPkgPath, 'utf8')).dependencies ?? {};
    const drift = [...new Set([...Object.keys(deps), ...Object.keys(prevDeps)])]
      .filter((n) => deps[n] !== prevDeps[n])
      .map((n) => `${n}: kit cũ ${prevDeps[n] ?? '(không có)'} vs hiện hành ${deps[n] ?? '(không có)'}`);
    if (drift.length) {
      fail(`deps runtime kit tiền thân lệch bản hiện hành, không tái dùng node_modules lẫn version:\n  ${drift.join('\n  ')}\nBỏ --runtime-from để npm install mới, hoặc truyền kit tiền thân đúng deps.`);
    }
    const prevModules = join(dirname(prevPkgPath), 'node_modules');
    if (!existsSync(prevModules)) fail(`kit tiền thân ${runtimeFrom} không có app/node_modules`);
    cpSync(prevModules, join(kit, 'app', 'node_modules'), { recursive: true });
    rmSync(tmp, { recursive: true, force: true });
    console.log('runtime: tái dùng node_modules kit tiền thân (deps ghim khớp tuyệt đối)');
  } else {
    console.log('runtime: npm install --omit=dev trong staging (prebuild win32-x64)…');
    try {
      run('npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], {
        cwd: join(kit, 'app'),
        env: { ...process.env, npm_config_platform: 'win32', npm_config_arch: 'x64' },
        stdio: 'inherit',
      });
    } catch (e) {
      fail(`npm install runtime thất bại: ${e.message} — kiểm mạng/npm, hoặc truyền --runtime-from <kit tiền thân đúng deps>`);
    }
    rmSync(join(kit, 'app', 'package-lock.json'), { force: true });
  }
  if (!existsSync(join(kit, 'app', 'node_modules', 'better-sqlite3', 'prebuilds', 'win32-x64.node'))) {
    fail('thiếu better-sqlite3 prebuilds/win32-x64.node trong runtime — kit Windows sẽ không mở được DB, dừng đóng gói');
  }

  // node.exe portable
  const nodeExeSrc = resolve(nodeExeArg);
  if (!existsSync(nodeExeSrc)) fail(`--node-exe không tồn tại: ${nodeExeArg}`);
  if (nodeExeSrc.endsWith('.zip')) {
    const tmp = mkdtempSync(join(dirname(staging), '.vcs-kit-node-'));
    unzipEntries(nodeExeSrc, ['*/node.exe'], tmp);
    const found = findFile(tmp, 'node.exe');
    if (!found) fail(`zip ${nodeExeArg} không chứa node.exe`);
    cpSync(found, join(kit, 'node.exe'));
    rmSync(tmp, { recursive: true, force: true });
  } else {
    cpSync(nodeExeSrc, join(kit, 'node.exe'));
  }

  // tutorial/: Markdown + assets (training-data tách thư mục gốc kit) + PDF
  cpSync(join(ROOT, 'docs', 'tutorial'), join(kit, 'tutorial'), {
    recursive: true,
    filter: (src) => {
      const rel = relative(join(ROOT, 'docs', 'tutorial'), src);
      return rel !== 'training-data' && !rel.startsWith(`training-data${sep}`) && !src.endsWith('.pdf');
    },
  });
  cpSync(join(ROOT, 'docs', 'tutorial', 'training-data'), join(kit, 'training-data'), { recursive: true });
  console.log('pdf: sinh tutorial/vcs-tutorial.pdf cùng nguồn Markdown…');
  try {
    run(process.execPath, [join(ROOT, 'scripts', 'build-tutorial-pdf.mjs'),
      '--out', join(kit, 'tutorial', 'vcs-tutorial.pdf')], { cwd: ROOT, stdio: 'inherit' });
  } catch (e) {
    fail(`sinh PDF tutorial thất bại: ${e.message} — cần Chromium headless (CHROME_BIN hoặc cache Playwright), không đóng kit thiếu PDF`);
  }

  // .bat + README
  writeFileSync(join(kit, 'chay-crusher.bat'), batRun({
    title: 'Crusher Sequence (du an mau chinh)',
    banner: 'Dang mo: Crusher Sequence (tuyen hoc chinh chuong 0-18)',
    projectArg: "'%~dp0app\\examples\\crusher-sequence'",
    projectCheck: 'app\\examples\\crusher-sequence',
    openNote: 'Mo tutorial\\vcs-tutorial.pdf chuong 1 roi lam theo tung buoc.',
  }));
  writeFileSync(join(kit, 'chay-pid-loop.bat'), batRun({
    title: 'PID Loop (bai phu)',
    banner: 'Dang mo: PID Loop (bai phu PID_SIM)',
    projectArg: "'%~dp0app\\examples\\pid-loop'",
    projectCheck: 'app\\examples\\pid-loop',
    openNote: 'Bai phu PID: doi chieu chuong 6/9 cua tutorial.',
  }));
  writeFileSync(join(kit, 'chay-workspace.bat'), batRun({
    title: 'Workspace trong',
    banner: 'Dang mo: Workspace trong (thu muc workspace trong kit, tu tao du an moi chuong 2)',
    projectArg: "'%~dp0workspace'",
    projectCheck: null,
    mkdirWorkspace: true,
    openNote: 'Workspace trong: chua co the du an mau; tao du an moi theo chuong 2, du an nam o workspace\\ trong kit.',
  }));
  writeFileSync(join(kit, 'vcs.bat'), batVcs());
  writeFileSync(join(kit, 'cap-nhat-va-chay.bat'), batUpdate());
  writeFileSync(join(kit, 'README.md'), kitReadme({ date, appVersion, commit, nodeVersion }));

  // MANIFEST.yaml: version/commit/ngày + SHA256 từng phần chính
  const sections = {
    app: sectionHash(join(kit, 'app')),
    tutorial: sectionHash(join(kit, 'tutorial')),
    'training-data': sectionHash(join(kit, 'training-data')),
    root: (() => {
      const h = createHash('sha256');
      let bytes = 0;
      const files = ['README.md', ...BATS];
      for (const rel of files) {
        bytes += statSync(join(kit, rel)).size;
        h.update(`${rel} ${sha256File(join(kit, rel))}\n`);
      }
      return { files: files.length, bytes, sha256: h.digest('hex') };
    })(),
  };
  const nodeExe = { bytes: statSync(join(kit, 'node.exe')).size, sha256: sha256File(join(kit, 'node.exe')) };
  const manifest = [
    '# MANIFEST bộ kit training offline VCS — sinh tự động bởi',
    '# scripts/package-training-kit.mjs, không sửa tay. Kiểm lại:',
    '#   node scripts/package-training-kit.mjs --verify <zip>',
    `kit: ${KIT_NAME}`,
    `date: ${date}`,
    `appVersion: ${appVersion}`,
    `frozenCommit: ${FROZEN_COMMIT}`,
    `tutorialCommit: ${commit}`,
    'windowsVerified: false # Windows thật CHƯA CHẠY khi đóng bộ này; xem README mục trạng thái kiểm chứng',
    'nodeExe:',
    `  version: ${nodeVersion}`,
    `  bytes: ${nodeExe.bytes}`,
    `  sha256: ${nodeExe.sha256}`,
    'sections:',
    ...Object.entries(sections).flatMap(([name, s]) => [
      `  ${name}:`,
      `    files: ${s.files}`,
      `    bytes: ${s.bytes}`,
      `    sha256: ${s.sha256}`,
    ]),
    '',
  ].join('\n');
  writeFileSync(join(kit, 'MANIFEST.yaml'), manifest);

  const out = resolve(opt('--out', join(process.cwd(), `${KIT_NAME}-${date}.zip`)));
  rmSync(out, { force: true });
  try {
    run('zip', ['-r', '-q', out, KIT_NAME], { cwd: staging });
  } catch (e) {
    fail(`không nén được zip (cần lệnh zip): ${e.message}; staging giữ tại ${staging}`);
  }
  const size = statSync(out).size;
  console.log(`package-training-kit: ĐÃ ĐÓNG ${out}`);
  console.log(`  dung lượng ${size} byte · sha256 ${sha256File(out)}`);
  for (const [name, s] of Object.entries(sections)) {
    console.log(`  phần ${name}: ${s.files} file, ${s.bytes} byte, sha256 ${s.sha256}`);
  }
  console.log(`  node.exe: ${nodeExe.bytes} byte, sha256 ${nodeExe.sha256}`);
  console.log(`  staging: ${staging} (xóa tay khi không cần)`);
  console.log('  Windows thật CHƯA CHẠY — kiểm --verify + smoke server Linux trước khi giao.');
}

function verify(zipPath) {
  const zip = resolve(zipPath);
  if (!existsSync(zip)) fail(`zip không tồn tại: ${zipPath}`);
  // Giải nén verify cạnh file zip (đĩa thật), không os.tmpdir nhỏ.
  const tmp = mkdtempSync(join(dirname(zip), '.vcs-kit-verify-'));
  unzipEntries(zip, ['*'], tmp);
  const kit = join(tmp, KIT_NAME);
  const problems = [];
  const need = [
    'README.md', 'MANIFEST.yaml', 'node.exe', ...BATS,
    'app/apps/server/dist/main.js', 'app/apps/web/dist/index.html',
    'app/package.json', 'app/node_modules/better-sqlite3/prebuilds/win32-x64.node',
    'app/templates', 'tutorial/README.md', 'tutorial/vcs-tutorial.pdf',
    'tutorial/coverage-matrix.md', 'tutorial/training-data.md', 'training-data', 'logs',
    ...EXAMPLES.map((e) => `app/examples/${e}`),
  ];
  for (const rel of need) if (!existsSync(join(kit, rel))) problems.push(`thiếu ${rel}`);
  if (problems.length) {
    console.error(`package-training-kit --verify: HỎNG cấu trúc:\n  ${problems.join('\n  ')}`);
    rmSync(tmp, { recursive: true, force: true });
    process.exit(1);
  }

  const manifest = readFileSync(join(kit, 'MANIFEST.yaml'), 'utf8');
  const field = (name) => new RegExp(`^${name}:\\s*(\\S+)`, 'm').exec(manifest)?.[1];
  for (const name of ['date', 'appVersion', 'frozenCommit', 'tutorialCommit']) {
    if (!field(name)) problems.push(`MANIFEST thiếu trường ${name}`);
  }
  const sectionField = (section, key) =>
    new RegExp(`^  ${section}:\\n(?:.*\\n)*?    ${key}:\\s*(\\S+)`, 'm').exec(manifest)?.[1];
  const actual = {
    app: sectionHash(join(kit, 'app')),
    tutorial: sectionHash(join(kit, 'tutorial')),
    'training-data': sectionHash(join(kit, 'training-data')),
    root: (() => {
      const h = createHash('sha256');
      let bytes = 0;
      const files = ['README.md', ...BATS];
      for (const rel of files) {
        bytes += statSync(join(kit, rel)).size;
        h.update(`${rel} ${sha256File(join(kit, rel))}\n`);
      }
      return { files: files.length, bytes, sha256: h.digest('hex') };
    })(),
  };
  for (const [name, s] of Object.entries(actual)) {
    if (sectionField(name, 'sha256') !== s.sha256) problems.push(`checksum phần ${name} lệch MANIFEST`);
    if (Number(sectionField(name, 'files')) !== s.files) problems.push(`số file phần ${name} lệch MANIFEST`);
    if (Number(sectionField(name, 'bytes')) !== s.bytes) problems.push(`dung lượng phần ${name} lệch MANIFEST`);
  }
  const nodeSha = /nodeExe:\n {2}version: (v\d+\.\d+\.\d+)\n {2}bytes: (\d+)\n {2}sha256: (\S+)/.exec(manifest);
  if (!nodeSha) problems.push('MANIFEST nodeExe thiếu version/bytes/sha256 đúng khuôn');
  else if (nodeSha[3] !== sha256File(join(kit, 'node.exe'))) problems.push('checksum node.exe lệch MANIFEST');
  else if (Number(nodeSha[2]) !== statSync(join(kit, 'node.exe')).size) problems.push('dung lượng node.exe lệch MANIFEST');

  // Mọi tham chiếu training-data/… trong tutorial phải tồn tại trong kit.
  const refs = new Set();
  for (const rel of walkFiles(join(kit, 'tutorial')).filter((f) => f.endsWith('.md'))) {
    const text = readFileSync(join(kit, 'tutorial', rel), 'utf8');
    for (const m of text.matchAll(/training-data\/[A-Za-z0-9._/-]+/g)) {
      refs.add(m[0].replace(/[.,;:)]+$/, '').replace(/\/$/, ''));
    }
    if (text.includes('/home/')) problems.push(`tutorial/${rel} lộ đường dẫn cá nhân /home/`);
  }
  for (const rel of walkFiles(join(kit, 'tutorial')).filter((f) => f.endsWith('.html'))) {
    const text = readFileSync(join(kit, 'tutorial', rel), 'utf8');
    if (text.includes('/home/') || text.includes('file:///')) {
      problems.push(`tutorial/${rel} chứa đường dẫn tuyệt đối máy đóng gói (/home/ hoặc file:///) — ảnh phải tương đối assets/ hoặc data URI`);
    }
  }
  for (const rel of ['README.md', 'MANIFEST.yaml', ...BATS]) {
    if (readFileSync(join(kit, rel), 'utf8').includes('/home/')) problems.push(`${rel} lộ đường dẫn cá nhân /home/`);
  }
  for (const rel of walkFiles(join(kit, 'app', 'examples')).filter((f) => f.endsWith('.json'))) {
    if (readFileSync(join(kit, 'app', 'examples', rel), 'utf8').includes('/home/')) {
      problems.push(`app/examples/${rel} chứa đường dẫn cá nhân /home/ — scrub thành đường tương đối trong repo`);
    }
  }
  for (const ref of refs) {
    if (ref === 'training-data') continue;
    if (!existsSync(join(kit, ref))) problems.push(`tham chiếu ${ref} không tồn tại trong kit`);
  }

  const pdf = readFileSync(join(kit, 'tutorial', 'vcs-tutorial.pdf'));
  if (!pdf.subarray(0, 5).equals(Buffer.from('%PDF-'))) problems.push('tutorial/vcs-tutorial.pdf không phải PDF thật');
  if (pdf.length < 1_000_000) problems.push(`PDF tutorial quá nhỏ (${pdf.length} byte) — nghi thiếu chương/ảnh`);
  const chapters = walkFiles(join(kit, 'tutorial')).filter((f) => /^\d\d-[^/]+\.md$/.test(f));
  if (chapters.length !== 22) problems.push(`tutorial có ${chapters.length} chương .md, kỳ vọng 22 (00–21)`);
  for (const bat of BATS.filter((b) => b !== 'vcs.bat')) {
    const text = readFileSync(join(kit, bat), 'utf8');
    if (!text.includes('4170')) problems.push(`${bat} không nhắc cổng 4170`);
  }
  const vcsBat = readFileSync(join(kit, 'vcs.bat'), 'utf8');
  if (!vcsBat.includes('app\\apps\\cli\\dist\\index.js') || !vcsBat.includes('%*')) {
    problems.push('vcs.bat không shim đúng node.exe + app\\apps\\cli\\dist\\index.js + %*');
  }
  const wsBat = readFileSync(join(kit, 'chay-workspace.bat'), 'utf8');
  if (!wsBat.includes("'%~dp0workspace'") || wsBat.includes('app\\examples')) {
    problems.push('chay-workspace.bat phải serve workspace trống %~dp0workspace, không serve app\\examples (4 mẫu)');
  }
  const readme = readFileSync(join(kit, 'README.md'), 'utf8');
  for (const token of ['chay-crusher.bat', 'chay-workspace.bat', 'vcs.bat', '4170', 'MANIFEST.yaml', 'training-data/', 'CHƯA CHẠY']) {
    if (!readme.includes(token)) problems.push(`README kit thiếu "${token}"`);
  }

  if (problems.length) {
    console.error(`package-training-kit --verify: LỆCH/HỎNG ${problems.length} điểm:\n  ${problems.join('\n  ')}`);
    rmSync(tmp, { recursive: true, force: true });
    process.exit(1);
  }
  const totalFiles = walkFiles(kit).length;
  console.log(`package-training-kit --verify: ĐẠT ${zip}`);
  console.log(`  ${totalFiles} file · app ${actual.app.files} · tutorial ${actual.tutorial.files} (22 chương + PDF ${pdf.length} byte) · training-data ${actual['training-data'].files} file, ${refs.size} tham chiếu đều tồn tại`);
  console.log(`  MANIFEST khớp checksum mọi phần · app ${field('appVersion')} · tutorialCommit ${field('tutorialCommit')} · đóng ${field('date')}`);
  console.log('  Windows thật CHƯA CHẠY (verify này chạy trên Linux: cấu trúc/checksum/text).');
  rmSync(tmp, { recursive: true, force: true });
}

if (opt('--verify')) verify(opt('--verify'));
else build();
