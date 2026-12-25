// Khung lệnh CLI — @vcs/cli (M0 §8.1, AMENDMENTS A14).
// Mỗi lệnh một file `commands/*.ts`; milestone sau thêm file vào đây.
// `serve` thuộc P0.5.

import { Command } from 'commander';
import { ceGenerateCommand, ceImportCommand, ceStatusCommand, ceSuggestBindingsCommand } from './ce.js';
import { commsExportCommand, commsLockCommand } from './comms.js';
import { goldenRunCommand } from './golden.js';
import { importIoCommand } from './import-io.js';
import { plantRunCommand, plantValidateCommand } from './plant.js';
import { reportBuildCommand } from './report.js';
import { packageBuildCommand, packageVerifyCommand } from './package.js';
import { reqImportCommand } from './req.js';
import { suggestCommand } from './suggest.js';
import { runCommand, runRecordCommand, runReplayCommand, runToTestCommand } from './run.js';
import { s7ProbeCommand } from './s7.js';
import { tiaImportCommand } from './tia-import.js';
import { bridgeCommand } from './bridge.js';
import { conformanceRunCommand } from './conformance.js';
import { serveCommand } from './serve.js';
import { testCommand } from './test.js';
import { testGenCommand } from './test-gen.js';
import { validateCommand } from './validate.js';
import { workspaceExportCommand, workspaceImportCommand } from './workspace.js';
import {
  dataConsistencyCommand,
  dataDesignReviewCommand,
  dataImpactCommand,
  dataRenameCommand,
  dataSourcesAddCommand,
  dataSourcesImportCommand,
  dataSourcesListCommand,
  dataTopologySuggestCommand,
  dataTopologyValidateCommand,
} from './data.js';
import { irDumpCommand } from './ir.js';
import {
  verifyBuilderValidateCommand,
  verifyCompareCommand,
  verifyCopyCommand,
  verifyGateCommand,
  verifyRunsListCommand,
  verifyRunsShowCommand,
  verifyCoverageCommand,
  verifyGenerateCommand,
  verifyLibraryCommand,
  verifyPreviewCommand,
  verifySequencesListCommand,
  verifySequencesPreviewCommand,
  verifySequencesValidateCommand,
} from './verify.js';
import {
  baselineCompareCommand,
  baselineCreateCommand,
  baselineDirtyCommand,
  baselineListCommand,
  baselineShowCommand,
} from './baseline.js';
import {
  fatProcedureImportCommand,
  fatProcedureValidateCommand,
  fatPunchListCommand,
  fatSessionDeltaCommand,
  fatSessionExportCommand,
  fatSessionGateCommand,
  fatSessionListCommand,
  fatSessionShowCommand,
  fatSessionSignCommand,
} from './fat.js';
import { loopcheckGenerateCommand, loopcheckValidateCommand } from './loopcheck.js';
import { equivalenceRunCommand, equivalenceValidateCommand } from './equivalence.js';
import { mutationListCommand, mutationRunCommand, mutationShowCommand } from './mutation.js';
import { intakeDiffCommand, intakeDiffVerifyCommand, intakeDoctorCommand, intakeInspectCommand } from './intake.js';
import { alarmsSuggestCommand, alarmsValidateCommand } from './alarms.js';
import { trainingScoreCommand, trainingValidateCommand } from './training.js';
import {
  packsCreateCommand,
  packsInstallCommand,
  packsListCommand,
  packsValidateCommand,
} from './packs.js';
import {
  processGoldenCommand,
  processRunCommand,
  processValidateCommand,
} from './process.js';
import { VERSION, versionCommand } from './version.js';
import { tokenGenerateCommand } from './token.js';

export function createProgram(): Command {
  const program = new Command();
  program
    // Positional options: --steps/--until sau `run record` thuộc lệnh con,
    // không bị option cùng tên của lệnh cha `run` nuốt (gate P6.2.2).
    .enablePositionalOptions()
    .name('vcs')
    .description('Virtual Commissioning Studio — mô phỏng điều khiển trước commissioning')
    .version(VERSION);

  program
    .command('version')
    .description('In phiên bản')
    .action(() => {
      process.exitCode = versionCommand();
    });

  program
    .command('validate')
    .description('Nạp dự án và in diagnostics (exit 0 ok, 2 có error, 3 sai tham số)')
    .argument('[dir]', 'thư mục workspace hoặc dự án')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await validateCommand(dir, opts);
    });

  const run = program
    .command('run')
    .description('Chạy mô phỏng headless (exit 0 ok, 2 project lỗi, 3 sai tham số)')
    .argument('[dir]', 'thư mục workspace hoặc dự án')
    .option('--steps <n>', 'số bước chạy')
    .option('--until <duration>', 'chạy tới thời gian mô phỏng (vd 5s)')
    .option('--step-ms <n>', 'ghi đè stepMs của project')
    .option('--watch <tags>', 'tag cần in, ngăn bằng dấu phẩy')
    .option('--csv <file>', 'ghi chuỗi thay đổi ra file CSV')
    .option('--hash', 'in TraceHasher.hash() sau khi chạy')
    .option('--json', 'in JSON thay cho text')
    .option('--scans <n>', 'chạy tới khi PLC đủ N scan (P1.7, OQ-203)')
    .action(
      async (
        dir: string | undefined,
        opts: {
          steps?: string;
          until?: string;
          stepMs?: string;
          watch?: string;
          csv?: string;
          hash?: boolean;
          json?: boolean;
          scans?: string;
        },
      ) => {
        process.exitCode = await runCommand(dir, opts);
      },
    );

  // `vcs run record|replay` — journal/record-replay (P6.2.1, M6 §8.3).
  run
    .command('record')
    .description('Ghi journal đầu vào + snapshot ra file recording gzip (exit 0 ok, 2 project lỗi, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án')
    .option('--out <file>', 'file recording đầu ra (gzip JSON-lines)')
    .option('--steps <n>', 'số bước chạy')
    .option('--until <duration>', 'chạy tới thời gian mô phỏng (vd 5s)')
    .option('--label <text>', 'nhãn bản ghi')
    .option('--set <tag=value>', 'ghi tag đầu vào lúc bắt đầu (lặp được)', (v: string, acc: string[]) => [...acc, v], [] as string[])
    .option('--json', 'in JSON thay cho text')
    .action(async (dir: string | undefined, opts: {
      out?: string; steps?: string; until?: string; label?: string; set?: string[]; json?: boolean;
    }) => {
      process.exitCode = await runRecordCommand(dir, opts);
    });
  run
    .command('to-test')
    .description('Chuyển recording thành tests/recorded/<slug>.test.yaml, chỉ steps+cảnh báo (exit 0 ok, 2 blocked/lệch dự án/đã có file, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[file]', 'file recording (gzip hoặc JSON-lines)')
    .option('--slug <slug>', 'slug file test (mặc định từ id recording)')
    .option('--out <file>', 'file test đầu ra (mặc định tests/recorded/<slug>.test.yaml)')
    .option('--json', 'in JSON thay cho text')
    .action(async (dir: string | undefined, file: string | undefined, opts: {
      slug?: string; out?: string; json?: boolean;
    }) => {
      process.exitCode = await runToTestCommand(dir, file, opts);
    });
  run
    .command('replay')
    .description('Phát lại recording, so hash (exit 0 trùng/best-effort, 2 lệch hash/không khớp, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[file]', 'file recording (gzip hoặc JSON-lines)')
    .option('--json', 'in JSON thay cho text')
    .action(async (dir: string | undefined, file: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await runReplayCommand(dir, file, opts);
    });

  program
    .command('serve')
    .description(
      'Chạy server REST + WebSocket (exit 0 dừng bằng signal, 2 project lỗi, 3 sai tham số)',
    )
    .argument('[dir]', 'thư mục workspace hoặc dự án')
    .option('--port <n>', 'cổng lắng nghe (mặc định 4170, env VCS_PORT)')
    .option('--host <h>', 'host bind (mặc định 127.0.0.1, env VCS_HOST)')
    .option('--open', 'mở trình duyệt sau khi khởi động')
    .option('--no-comms', 'chạy server không khởi động comms (gateway Modbus/OPC UA)')
    .option('--hmi-readonly', 'server chỉ đọc HMI (chặn PUT/DELETE /api/v1/hmi/*)')
    .option('--project <id>', 'mở đích danh dự án trong workspace (P6.0.3)')
    .action(
      async (
        dir: string | undefined,
        opts: { port?: string; host?: string; open?: boolean; noComms?: boolean; hmiReadonly?: boolean; project?: string },
      ) => {
        process.exitCode = await serveCommand(dir, opts);
      },
    );

  const ir = program.command('ir').description('Lệnh liên quan tới IR (M1 §6)');
  ir.command('dump')
    .description('Biên dịch file SCL/thư mục ra IR JSON (exit 0 ok, 2 lỗi biên dịch, 3 sai tham số)')
    .argument('[file]', 'file SCL (.scl) hoặc thư mục project/plc (P1.7, OQ-204)')
    .option('--out <file>', 'ghi JSON ra file thay vì stdout')
    .action(async (file: string | undefined, opts: { out?: string }) => {
      process.exitCode = await irDumpCommand(file, opts);
    });

  const golden = program.command('golden').description('Lệnh liên quan tới golden YAML (M1 §12.1)');
  golden
    .command('run')
    .description('Chạy golden YAML (exit 0 pass, 1 có golden fail, 2 không chạy được)')
    .argument('[path]', 'file .golden.yaml hoặc thư mục chứa golden')
    .action(async (path: string | undefined) => {
      process.exitCode = await goldenRunCommand(path);
    });

  program
    .command('import-io')
    .description('Đọc I/O list CSV/XLSX, xem trước 50 dòng + mapping JSON (M2 §8; exit 0 ok, 1 commit bị từ chối, 2 lỗi đọc/header/profile, 3 sai tham số)')
    .argument('[file]', 'file CSV/XLSX')
    .option('--sheet <name>', 'tên sheet (XLSX)')
    .option('--profile <yaml>', 'file import-profile.yaml')
    .option('--json', 'in JSON thay cho text')
    .option('--commit', 'ghi tags.yaml + normalized CSV + profile + report (cần vcs.project.yaml)')
    .option('--report', 'chỉ validate + diff + report, không ghi tags.yaml')
    .option('--overwrite-manual', 'ghi đè tag provenance manual (với --commit/--report)')
    .action(async (file: string | undefined, opts: { sheet?: string; profile?: string; json?: boolean; commit?: boolean; report?: boolean; overwriteManual?: boolean }) => {
      process.exitCode = await importIoCommand(file, opts);
    });

  program
    .command('suggest')
    .description('Gợi ý thiết bị từ tags.yaml (M2 §10; exit 0 ok, 1 apply bị từ chối, 2 lỗi, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án (mặc định cwd)')
    .option('--accept-confident', 'áp dụng suggestion confident (ghi equipment.yaml + tags.yaml)')
    .option('--json', 'in JSON thay cho text')
    .action(async (dir: string | undefined, opts: { acceptConfident?: boolean; json?: boolean }) => {
      process.exitCode = await suggestCommand(dir, opts);
    });

  const plant = program.command('plant').description('Lệnh liên quan tới plant vòng kín (M2 §11.4)');
  plant
    .command('validate')
    .description('Kiểm tra cấu hình plant (exit 0 ok, 2 có error, 3 sai tham số)')
    .argument('[dir]', 'thư mục workspace hoặc dự án')
    .option('--json', 'in JSON thay cho text')
    .action(async (dir: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await plantValidateCommand(dir, opts);
    });
  plant
    .command('run')
    .description('Chạy kịch bản vòng kín (exit 0 pass, 1 có expect fail, 2 không chạy được, 3 sai tham số)')
    .argument('[dir]', 'thư mục workspace hoặc dự án')
    .option('--scenario <file>', 'file scenario YAML (lặp được)', (v: string, acc: string[]) => [...acc, v], [] as string[])
    .option('--until <duration>', 'chạy tới thời gian mô phỏng (vd 5s)')
    .option('--steps <n>', 'số bước chạy')
    .option('--step-ms <n>', 'ghi đè stepMs của project/scenario')
    .option('--plc-scan-ms <n>', 'ghi đè plcScanMs của project/scenario')
    .option('--watch <tags>', 'tag cần in, ngăn bằng dấu phẩy')
    .option('--csv <file>', 'ghi chuỗi thay đổi ra file CSV')
    .option('--hash', 'in TraceHasher.hash() sau khi chạy')
    .option('--json', 'in JSON thay cho text')
    .action(
      async (
        dir: string | undefined,
        opts: {
          scenario?: string[];
          until?: string;
          steps?: string;
          stepMs?: string;
          plcScanMs?: string;
          watch?: string;
          csv?: string;
          hash?: boolean;
          json?: boolean;
        },
      ) => {
        process.exitCode = await plantRunCommand(dir, opts);
      },
    );

  const test = program
    .command('test')
    .description('Chạy suite test tự động (M3 §11.1; exit 0 pass, 1 có FAIL, 2 có ERROR, 3 sai tham số/không load được dự án)')
    .argument('[globs...]', 'glob file test (mặc định tests/**/*.test.yaml)')
    .option('--tag <t>', 'chỉ chạy test có tag')
    .option('--grep <s>', 'chỉ chạy test có id/tiêu đề chứa chuỗi')
    .option('--ids <list>', 'chỉ chạy test có id trong danh sách, ngăn bằng dấu phẩy (mutation set)')
    .option('--requirement <id>', 'chỉ chạy test của requirement')
    .option('--only-generated', 'chỉ chạy test sinh tự động')
    .option('--only-manual', 'chỉ chạy test viết tay')
    .option('--fail-fast', 'dừng sau FAIL/ERROR đầu tiên')
    .option('--ci', 'chế độ CI (`only: true` trong file → TS-E004)')
    .option('--seed <n>', 'ghi đè seed của project')
    .option('--lang <vi|en>', 'ngôn ngữ báo cáo (mặc định theo project.language)')
    .option('--operator <name>', 'người chạy (mặc định env VCS_OPERATOR)')
    .option('--report <dir>', 'ghi báo cáo ra thư mục (report.html, results.json, junit.xml)')
    .option('--format <list>', 'định dạng báo cáo, ngăn bằng dấu phẩy (mặc định html,json,junit)')
    .option('--timescale <max|N>', 'tốc độ chạy (M3 chỉ hỗ trợ max)')
    .option('--strict-unbound', 'UNBOUND cũng làm fail (exit 1)')
    .action(
      async (
        globs: string[],
        opts: {
          tag?: string;
          grep?: string;
          ids?: string;
          requirement?: string;
          onlyGenerated?: boolean;
          onlyManual?: boolean;
          failFast?: boolean;
          ci?: boolean;
          seed?: string;
          lang?: string;
          operator?: string;
          report?: string;
          format?: string;
          timescale?: string;
          strictUnbound?: boolean;
        },
      ) => {
        process.exitCode = await testCommand(process.cwd(), globs, opts);
      },
    );

  // `vcs test gen motor` — subcommand của `test` (commander ưu tiên tên
  // subcommand trước `[globs...]`; đã kiểm bằng chạy CLI thật, P3.6).
  test
    .command('gen')
    .description('Sinh test tự động (M3 §9; exit 0 ok kể cả mẫu unbound, 2 lỗi nạp, 3 sai tham số)')
    .argument('[kind]', 'loại test sinh (motor)')
    .argument('[target]', 'equipment (vd M01) — dùng --all cho mọi motor')
    .option('--all', 'sinh cho mọi equipment motor')
    .action(
      async (
        kind: string | undefined,
        target: string | undefined,
        opts: { all?: boolean },
      ) => {
        process.exitCode = await testGenCommand(process.cwd(), kind, target, opts);
      },
    );

  const report = program.command('report').description('Lệnh liên quan tới báo cáo FAT (M3 §10, P6.3.9)');
  report
    .command('build')
    .description('Dựng HTML từ results.json, hoặc báo cáo dự án theo --kind (exit 0 ok, 2 không hợp lệ/cổng, 3 sai tham số)')
    .argument('[file]', 'file results.json hoặc thư mục dự án')
    .option('--lang <vi|en|bilingual>', 'ngôn ngữ báo cáo')
    .option('--out <file>', 'file ra (mặc định theo tên báo cáo)')
    .option('--kind <kind>', 'loại báo cáo dự án: fat|run|coverage|design-review|consistency|traceability')
    .option('--source <id>', 'nguồn: sessionId (fat) hoặc runId (run)')
    .option('--format <format>', 'định dạng: html|xlsx|json|junit|pdf')
    .option('--json', 'in JSON')
    .action(async (file: string | undefined, opts: { lang?: string; out?: string; kind?: string; source?: string; format?: string; json?: boolean }) => {
      process.exitCode = await reportBuildCommand(file, opts);
    });

  const pkg = program.command('package').description('Gói FAT ZIP + verify độc lập (P6.3.9)');
  pkg
    .command('build')
    .description('Đóng gói FAT một phiên (exit 0 ok, 2 cổng/không hợp lệ, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[sessionId]', 'id phiên FAT')
    .option('--out <file>', 'file ZIP ra')
    .option('--draft', 'đóng gói DRAFT (phiên chưa complete)')
    .option('--pdf', 'kèm report.pdf (cần Chromium)')
    .option('--lang <vi|en|bilingual>', 'ngôn ngữ báo cáo trong gói')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, sessionId: string | undefined, opts: { out?: string; draft?: boolean; pdf?: boolean; lang?: string; json?: boolean }) => {
      process.exitCode = await packageBuildCommand(dir, sessionId, opts);
    });
  pkg
    .command('verify')
    .description('Verify gói FAT không DB (exit 0 đạt, 2 lệch, 3 hỏng/sai tham số)')
    .argument('[file]', 'file ZIP gói FAT')
    .option('--json', 'in JSON')
    .action(async (file: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await packageVerifyCommand(file, opts);
    });

  const req = program.command('req').description('Lệnh liên quan tới requirements (M3 §10.3)');
  req
    .command('import')
    .description('Tạo/cập nhật tests/requirements.yaml từ CSV (exit 0 ok, 2 CSV không hợp lệ, 3 sai tham số)')
    .argument('[file]', 'file CSV (header id,title[,source])')
    .option('--dir <dir>', 'thư mục dự án (mặc định cwd)')
    .action(async (file: string | undefined, opts: { dir?: string }) => {
      process.exitCode = await reqImportCommand(file, opts);
    });

  const ce = program.command('ce').description('Lệnh liên quan tới C&E matrix (M3 §7)');
  ce.command('import')
    .description('Đọc C&E matrix CSV/XLSX theo ce-profile.yaml, validate + diff + commit (exit 0 ok, 1 commit bị từ chối, 2 lỗi đọc/profile/parse/validate, 3 sai tham số)')
    .argument('[file]', 'file CSV/XLSX')
    .option('--sheet <name>', 'tên sheet (XLSX)')
    .option('--profile <yaml>', 'file ce-profile.yaml')
    .option('--json', 'in JSON thay cho text')
    .option('--commit', 'ghi tests/ce-matrix.normalized.yaml + report (cần vcs.project.yaml)')
    .option('--report', 'chỉ validate + diff + report, không ghi normalized')
    .option('--overwrite-manual', 'ghi đè record provenance manual (với --commit/--report)')
    .action(async (file: string | undefined, opts: { sheet?: string; profile?: string; json?: boolean; commit?: boolean; report?: boolean; overwriteManual?: boolean }) => {
      process.exitCode = await ceImportCommand(file, opts);
    });
  ce.command('status')
    .description('Tóm tắt ma trận C&E đã import (exit 0 ok, 2 dự án/file normalized lỗi, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án (mặc định cwd)')
    .option('--json', 'in JSON thay cho text')
    .option('--results <file>', 'file results.json để in PASS/FAIL từng cell (B37)')
    .action(async (dir: string | undefined, opts: { json?: boolean; results?: string }) => {
      process.exitCode = await ceStatusCommand(dir, opts);
    });
  ce.command('suggest-bindings')
    .description('Gợi ý bindings từ ma trận C&E (M3 §8; exit 0 ok, 1 --check chưa đạt, 2 lỗi nạp, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án (mặc định cwd)')
    .option('--accept-confident', 'áp dụng suggestion confident (ghi tests/bindings.yaml)')
    .option('--json', 'in JSON thay cho text')
    .option('--check', 'so suggest với tests/bindings.expected.yaml (ngưỡng 85%, TC-P36-2)')
    .action(async (dir: string | undefined, opts: { acceptConfident?: boolean; json?: boolean; check?: boolean }) => {
      process.exitCode = await ceSuggestBindingsCommand(dir, opts);
    });
  ce.command('generate')
    .description('Sinh test từ ma trận C&E + bindings (M3 §9; exit 0 ok kể cả UNBOUND, 2 lỗi nạp, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án (mặc định cwd)')
    .option('--json', 'in JSON thay cho text')
    .action(async (dir: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await ceGenerateCommand(dir, opts);
    });

  const comms = program.command('comms').description('Lệnh liên quan tới truyền thông Modbus (M4 §6.3)');
  comms
    .command('export')
    .description(
      'Xuất mapping Modbus ra CSV (exit 0 ok, 2 lỗi dự án/file comms/mapping, 3 sai tham số)',
    )
    .argument('[dir]', 'thư mục workspace hoặc dự án')
    .option('--server <id>', 'chỉ xuất server này (mặc định: mọi server)')
    .option('--out <file>', 'file CSV đích (chỉ với 1 server)')
    .option('--json', 'in JSON thay cho text')
    .action(
      async (
        dir: string | undefined,
        opts: { server?: string; out?: string; json?: boolean },
      ) => {
        process.exitCode = await commsExportCommand(dir, opts);
      },
    );
  comms
    .command('lock')
    .description(
      'Khóa địa chỉ Modbus vào file lock (exit 0 ok, 2 lỗi dự án/file comms/mapping/khóa, 3 sai tham số)',
    )
    .argument('[dir]', 'thư mục workspace hoặc dự án')
    .option('--server <id>', 'chỉ khóa server này (mặc định: mọi server)')
    .option('--json', 'in JSON thay cho text')
    .action(async (dir: string | undefined, opts: { server?: string; json?: boolean }) => {
      process.exitCode = await commsLockCommand(dir, opts);
    });

  const s7 = program.command('s7').description('Lệnh liên quan tới S7 classic (M5 §7.4)');
  s7.command('probe')
    .description(
      'Chẩn đoán kết nối S7 (chỉ đọc): SZL + đọc thử DB/M/I (exit 0 ok, 2 lỗi kết nối/CPU, 3 sai tham số)',
    )
    .argument('<host>', 'địa chỉ CPU (vd 192.168.0.1)')
    .option('--rack <n>', 'rack (mặc định 0)')
    .option('--slot <n>', 'slot (mặc định 1)')
    .option('--port <n>', 'cổng TCP (mặc định 102)')
    .option('--timeout <ms>', 'timeout mỗi yêu cầu (mặc định 1000)')
    .option('--db <n>', 'DB đọc thử (mặc định 1)')
    .option('--offset <n>', 'offset trong DB (mặc định 0)')
    .option('--len <n>', 'số byte đọc thử trong DB (mặc định 4, tối đa 240)')
    .option('--json', 'in JSON thay cho text')
    .action(
      async (
        host: string,
        opts: { rack?: string; slot?: string; port?: string; timeout?: string; db?: string; offset?: string; len?: string; json?: boolean },
      ) => {
        process.exitCode = await s7ProbeCommand(host, opts);
      },
    );

  const tia = program.command('tia').description('Lệnh liên quan tới TIA Portal / SimaticML (M5 §9)');
  tia
    .command('import')
    .description(
      'Import SimaticML mode symbols từ thư mục export TIA (exit 0 ok, 1 commit bị từ chối, 2 lỗi, 3 sai tham số)',
    )
    .requiredOption('--from <dir>', 'thư mục export TIA (chứa *.xml + manifest.json)')
    .option('--mode <mode>', 'mode import: symbols (mặc định) | logic | all (logic/all chưa có, P5.8)', 'symbols')
    .option('--controller <id>', 'controller gán cho tag import (mặc định: controller đầu tiên của project)')
    .option('--merge-io <file>', 'CSV I/O list chuẩn hóa để merge (xung đột địa chỉ/tên → SML-W020, I/O list thắng)')
    .option('--on-unsupported <mode>', 'cách xử lý phần chưa hỗ trợ: skip (mặc định) | stub | fail', 'skip')
    .option('--commit', 'ghi tags.yaml + plc/import/** + organization.yaml (cần vcs.project.yaml)')
    .option('--report', 'chỉ ghi Compatibility Report, không ghi tags.yaml')
    .option('--json', 'in JSON thay cho text')
    .action(
      async (opts: {
        from?: string;
        mode?: string;
        controller?: string;
        mergeIo?: string;
        onUnsupported?: string;
        commit?: boolean;
        report?: boolean;
        json?: boolean;
      }) => {
        process.exitCode = await tiaImportCommand(opts);
      },
    );

  tia
    .command('report')
    .description(
      'Chỉ xuất Compatibility Report từ thư mục export TIA, không ghi tags/logic (exit như tia import)',
    )
    .argument('<dir>', 'thư mục export TIA (chứa *.xml + manifest.json)')
    .option('--mode <mode>', 'mode import: symbols (mặc định) | logic | all', 'symbols')
    .option('--controller <id>', 'controller gán cho tag import (mặc định: controller đầu tiên của project)')
    .option('--on-unsupported <mode>', 'cách xử lý phần chưa hỗ trợ: skip (mặc định) | stub | fail', 'skip')
    .option('--json', 'in JSON thay cho text')
    .action(
      async (
        dir: string,
        opts: { mode?: string; controller?: string; onUnsupported?: string; json?: boolean },
      ) => {
        process.exitCode = await tiaImportCommand({ from: dir, report: true, ...opts });
      },
    );

  const bridge = program
    .command('bridge')
    .description('Bridge Agent PLCSIM Advanced qua VBP/1 (M5 §11.1)');
  bridge
    .argument('<action>', 'ping | info | instances | run | stop | reset')
    .option('--endpoint <url>', 'endpoint Bridge Agent (mặc định tcp://127.0.0.1:4850)')
    .option('--instance <id>', 'instance PLCSIM (bắt buộc với run/stop/reset)')
    .option('--token <token>', 'token HMAC (hoặc env VCS_BRIDGE_TOKEN; không log)')
    .option('--json', 'in JSON thay cho text')
    .action(
      async (
        action: string,
        opts: { endpoint?: string; instance?: string; token?: string; json?: boolean },
      ) => {
        process.exitCode = await bridgeCommand(action, opts);
      },
    );

  const conformance = program
    .command('conformance')
    .description('Conformance E01–E14 SoftPlc ↔ PLCSIM (M5 §10)');
  conformance
    .command('run')
    .description(
      'Chạy thí nghiệm conformance lockstep (exit 0 PASS đủ, 1 có DIFF/ERROR, 2 lỗi tham số/môi trường)',
    )
    .argument('[dir]', 'thư mục experiments (chứa E01…E14)')
    .option('--experiments <list>', 'tập thí nghiệm, ngăn bằng dấu phẩy (vd E01,E05)')
    .option('--target <target>', 'fake (T1, mặc định) | plcsim (live P5.9b)', 'fake')
    .option('--instance <name>', 'tên instance PLCSIM (bắt buộc với --target plcsim)')
    .option('--endpoint <url>', 'endpoint Bridge Agent tcp://host:port (--target plcsim)')
    .option('--compare <mode>', 'builtin: so với trace SoftPlc thay vì kỳ vọng tính tay')
    .option('--out <dir>', 'ghi conformance.json + conformance.html vào thư mục')
    .option('--version <v>', 'nhãn version cho ô matrix (mặc định V21)')
    .option('--write-golden <dir>', 'sinh golden YAML từ trace vào thư mục')
    .option('--matrix <file>', 'cập nhật vùng conformance trong compat-matrix.md (chỉ plcsim)')
    .option('--check-matrix', 'chỉ kiểm matrix khớp, không ghi (với --matrix)')
    .option('--capabilities <list>', 'điều kiện dự án có sẵn, ngăn bằng dấu phẩy (vd OB35)')
    .action(
      async (
        dir: string | undefined,
        opts: {
          experiments?: string;
          target?: string;
          instance?: string;
          endpoint?: string;
          compare?: string;
          out?: string;
          version?: string;
          writeGolden?: string;
          matrix?: string;
          checkMatrix?: boolean;
          capabilities?: string;
        },
      ) => {
        process.exitCode = await conformanceRunCommand(dir, opts);
      },
    );

  const workspace = program
    .command('workspace')
    .description('Gói dự án zip trong workspace (P6.0.5, parity UI danh sách dự án)');
  workspace
    .command('export')
    .description('Xuất dự án thành gói zip có manifest/hash (exit 0 ok, 2 gói lỗi, 3 sai tham số)')
    .argument('[workspace]', 'thư mục workspace')
    .argument('[projectId]', 'id dự án trong workspace')
    .option('--out <file>', 'file zip đích')
    .option('--include-results', 'kèm .vcs (DB snapshot + artifacts); mặc định chỉ định nghĩa')
    .action(
      async (
        workspaceDir: string | undefined,
        projectId: string | undefined,
        opts: { out?: string; includeResults?: boolean },
      ) => {
        process.exitCode = await workspaceExportCommand(workspaceDir, projectId, opts);
      },
    );
  workspace
    .command('import')
    .description('Nhập gói zip thành dự án mới (verify manifest/hash, id trùng bị từ chối)')
    .argument('[workspace]', 'thư mục workspace đích')
    .argument('[zip]', 'file gói zip')
    .option('--id <id>', 'id dự án mới trong workspace')
    .action(
      async (workspaceDir: string | undefined, zip: string | undefined, opts: { id?: string }) => {
        process.exitCode = await workspaceImportCommand(workspaceDir, zip, opts);
      },
    );

  const data = program
    .command('data')
    .description('Reference graph/impact/rename + sổ nguồn (M6 §7.1/§7.4, P6.1.1–P6.1.2; parity API /api/v1/data/*)');
  data
    .command('impact')
    .description('Where-used của entity (exit 0 ok, 2 không tìm thấy, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[kind]', 'tag|equipment|controller|test|hmiScreen|hmiWidget|ceCell|gateway|plcSymbol|sequence')
    .argument('[id]', 'id entity')
    .option('--json', 'in JSON')
    .action(
      (
        dir: string | undefined,
        kind: string | undefined,
        id: string | undefined,
        opts: { json?: boolean },
      ) => {
        process.exitCode = dataImpactCommand(dir, kind, id, opts);
      },
    );
  data
    .command('rename')
    .description(
      'Rename tag/equipment/screen/test id: preview diff, apply giao dịch + audit (exit 0 ok, 2 bị chặn/lỗi dữ liệu, 3 sai tham số/thiếu --yes)',
    )
    .argument('[dir]', 'thư mục dự án')
    .argument('[kind]', 'tag|equipment|hmiScreen|test')
    .argument('[oldId]', 'id cũ')
    .argument('[newId]', 'id mới')
    .option('--dry-run', 'chỉ preview diff, không ghi')
    .option('--yes', 'xác nhận apply')
    .option('--confirm-io-source', 'xác nhận rename tag thuộc nguồn I/O list (REF-E002)')
    .option('--json', 'in JSON')
    .action(
      (
        dir: string | undefined,
        kind: string | undefined,
        oldId: string | undefined,
        newId: string | undefined,
        opts: { dryRun?: boolean; yes?: boolean; confirmIoSource?: boolean; json?: boolean },
      ) => {
        process.exitCode = dataRenameCommand(dir, kind, oldId, newId, opts);
      },
    );

  data
    .command('consistency')
    .description(
      'Nhất quán A/B/C I/O–PLC–SCADA + xuất danh sách thay đổi CSV/XLSX (exit 0 ok, 2 vượt --fail-on, 3 sai tham số)',
    )
    .argument('[dir]', 'thư mục dự án')
    .option('--json', 'in JSON')
    .option('--export <file>', 'xuất danh sách thay đổi .csv (UTF-8 BOM) hoặc .xlsx (sheet tóm tắt)')
    .option('--fail-on <level>', 'error|warning|never (mặc định error)')
    .action(
      async (
        dir: string | undefined,
        opts: { json?: boolean; export?: string; failOn?: string },
      ) => {
        process.exitCode = await dataConsistencyCommand(dir, opts);
      },
    );

  const topology = data
    .command('topology')
    .description('Topology thiết bị plant/topology.yaml (M6 §7.2, P6.1.4; parity API /api/v1/data/topology)');
  topology
    .command('validate')
    .description('Validate topology TOP-* (exit 0 ok, 2 vượt --fail-on, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án')
    .option('--json', 'in JSON')
    .option('--fail-on <level>', 'error|warning|never (mặc định error)')
    .action(
      (dir: string | undefined, opts: { json?: boolean; failOn?: string }) => {
        process.exitCode = dataTopologyValidateCommand(dir, opts);
      },
    );
  topology
    .command('suggest')
    .description('Gợi ý cạnh topology kèm bằng chứng C&E/link/tên, không ghi file (exit 0/2/3 như validate)')
    .argument('[dir]', 'thư mục dự án')
    .option('--json', 'in JSON')
    .option('--fail-on <level>', 'error|warning|never (mặc định error)')
    .action(
      (dir: string | undefined, opts: { json?: boolean; failOn?: string }) => {
        process.exitCode = dataTopologySuggestCommand(dir, opts);
      },
    );

  data
    .command('design-review')
    .description(
      'Design review DR-001…012 trên C&E/topology + accept/revoke rủi ro + xuất CSV/XLSX/JSON (exit 0 ok, 2 vượt --fail-on/lỗi dữ liệu, 3 sai tham số/thiếu --yes)',
    )
    .argument('[dir]', 'thư mục dự án')
    .option('--json', 'in JSON')
    .option('--export <file>', 'xuất báo cáo .csv (UTF-8 BOM), .xlsx hoặc .json tất định')
    .option('--fail-on <level>', 'error|warning|never (mặc định error)')
    .option('--accept <key>', 'chấp nhận rủi ro finding theo key (cần --note + --yes)')
    .option('--revoke <key>', 'thu hồi chấp nhận rủi ro theo key (cần --yes)')
    .option('--note <text>', 'lý do chấp nhận rủi ro')
    .option('--yes', 'xác nhận accept/revoke')
    .action(
      async (
        dir: string | undefined,
        opts: {
          json?: boolean;
          export?: string;
          failOn?: string;
          accept?: string;
          revoke?: string;
          note?: string;
          yes?: boolean;
        },
      ) => {
        process.exitCode = await dataDesignReviewCommand(dir, opts);
      },
    );

  const sources = data
    .command('sources')
    .description('Sổ nguồn dữ liệu + importers (M6 §7.1, P6.1.2; parity API /api/v1/data/sources*)');
  sources
    .command('list')
    .description('Liệt kê nguồn + trạng thái tính lại + gợi ý legacy')
    .argument('[dir]', 'thư mục dự án')
    .option('--json', 'in JSON')
    .action((dir: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = dataSourcesListCommand(dir, opts);
    });
  sources
    .command('add')
    .description('Thêm nguồn: chép file vào sources/files/<id>-<hash8>.<ext> (≤50MB) + audit')
    .argument('[dir]', 'thư mục dự án')
    .argument('[kind]', 'io-list|ce-matrix|tia-export|motor-list|instrument-list|scada-tags')
    .argument('[file]', 'file nguồn')
    .option('--name <name>', 'tên hiển thị')
    .option('--json', 'in JSON')
    .action(
      (dir: string | undefined, kind: string | undefined, file: string | undefined,
       opts: { name?: string; json?: boolean }) => {
        process.exitCode = dataSourcesAddCommand(dir, kind, file, opts);
      },
    );
  sources
    .command('import')
    .description('Preview diff/tác động rồi commit một giao dịch + audit (exit 0 ok, 2 bị chặn, 3 thiếu --yes)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[id]', 'id nguồn trong sổ')
    .option('--dry-run', 'chỉ preview diff, không ghi')
    .option('--yes', 'xác nhận commit')
    .option('--mapping <pairs>', 'mapping field=cột,field2=cột2')
    .option('--overwrite-manual <keys>', 'tick ghi đè sửa tay EQ:param,...')
    .option('--json', 'in JSON')
    .action(
      async (dir: string | undefined, id: string | undefined,
       opts: { dryRun?: boolean; yes?: boolean; mapping?: string; overwriteManual?: string; json?: boolean }) => {
        process.exitCode = await dataSourcesImportCommand(dir, id, opts, false);
      },
    );
  sources
    .command('reimport')
    .description('Re-import nguồn đã import (diff/tác động, giao dịch, audit source.reimported)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[id]', 'id nguồn trong sổ')
    .option('--dry-run', 'chỉ preview diff, không ghi')
    .option('--yes', 'xác nhận commit')
    .option('--mapping <pairs>', 'mapping field=cột,field2=cột2')
    .option('--overwrite-manual <keys>', 'tick ghi đè sửa tay EQ:param,...')
    .option('--json', 'in JSON')
    .action(
      async (dir: string | undefined, id: string | undefined,
       opts: { dryRun?: boolean; yes?: boolean; mapping?: string; overwriteManual?: string; json?: boolean }) => {
        process.exitCode = await dataSourcesImportCommand(dir, id, opts, true);
      },
    );

  const verify = program
    .command('verify')
    .description('Thư viện kịch bản + sequence GS (M6 §9.1/§9.4; parity API /api/v1/verify/*)');
  verify
    .command('library')
    .description('Liệt kê template lõi + dự án, sets, áp dụng được cho N thiết bị (exit 0 ok, 2 diagnostic lỗi, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án')
    .option('--json', 'in JSON')
    .action((dir: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = verifyLibraryCommand(dir, opts);
    });
  verify
    .command('preview')
    .description('Expand template cho một thiết bị thành YAML DSL M3 (exit 0 có test, 2 unbound/unavailable/VF-*, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[templateId]', 'id template, vd core.motor.start_stop')
    .option('--equipment <id>', 'thiết bị áp dụng')
    .option('--sequence <id>', 'sequence áp dụng (template perSequence GS)')
    .option('--param <k=v>', 'tham số template (lặp lại được)', (v: string, acc: string[]) => [...acc, v], [] as string[])
    .option('--json', 'in JSON')
    .action(
      (
        dir: string | undefined,
        templateId: string | undefined,
        opts: { equipment?: string; sequence?: string; param?: string[]; json?: boolean },
      ) => {
        process.exitCode = verifyPreviewCommand(dir, templateId, opts);
      },
    );
  verify
    .command('copy')
    .description('Sao chép template vào scenarios/<id>.yaml kèm derivedFrom + audit (exit 0 ok, 2 bị chặn VF-*, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[templateId]', 'id template nguồn')
    .option('--id <newId>', 'id đích (mặc định project.<category>.<name>)')
    .option('--etag <etag>', 'etag file đích hiện tại khi ghi đè tường minh')
    .option('--json', 'in JSON')
    .action(
      (
        dir: string | undefined,
        templateId: string | undefined,
        opts: { id?: string; etag?: string; json?: boolean },
      ) => {
        process.exitCode = verifyCopyCommand(dir, templateId, opts);
      },
    );

  const sequences = verify
    .command('sequences')
    .description('Sequence nhóm + test GS-01…07 (M6 §9.4, P6.3.2; parity API /api/v1/verify/sequences*)');
  sequences
    .command('list')
    .description('Liệt kê sequences/*.yaml + diagnostic SEQ-* (exit 0 ok, 2 diagnostic lỗi, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án')
    .option('--json', 'in JSON')
    .action((dir: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = verifySequencesListCommand(dir, opts);
    });
  sequences
    .command('validate')
    .description('Validate sequence (toàn bộ hoặc một id) theo SEQ-* (exit 0 sạch, 2 lỗi SEQ-*, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[sequenceId]', 'id sequence (vắng = toàn bộ)')
    .option('--json', 'in JSON')
    .action(
      (dir: string | undefined, sequenceId: string | undefined, opts: { json?: boolean }) => {
        process.exitCode = verifySequencesValidateCommand(dir, sequenceId, opts);
      },
    );
  sequences
    .command('preview')
    .description('Preview ma trận GS-01…07 generated/UNBOUND/N/A (exit 0 generated/N/A, 2 UNBOUND/SEQ-*, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[sequenceId]', 'id sequence')
    .option('--case <GS-xx>', 'lọc một ca GS-01…GS-07')
    .option('--json', 'in JSON')
    .action(
      (
        dir: string | undefined,
        sequenceId: string | undefined,
        opts: { case?: string; json?: boolean },
      ) => {
        process.exitCode = verifySequencesPreviewCommand(dir, sequenceId, opts);
      },
    );

  verify
    .command('generate')
    .description('Sinh test hợp nhất template/sequence/C&E + dedupe + manifest (M6 §9.2, P6.3.3; parity API /api/v1/verify/generate*)')
    .argument('[dir]', 'thư mục dự án')
    .option('--templates <a,b|none>', 'id template (vắng = mọi template khả dụng)')
    .option('--equipment <a,b>', 'lọc thiết bị')
    .option('--sequences <a,b|none>', 'id sequence (vắng = mọi sequence)')
    .option('--no-ce', 'không sinh từ ma trận C&E')
    .option('--sets <a,b>', 'test set gắn tag')
    .option('--dedupe <mode>', 'skipExact (mặc định) | keep')
    .option('--destination <dest>', 'generated (mặc định) | manual')
    .option('--check', 'chỉ kiểm drift manifest (exit 2 khi stale/hand-edit/orphan)')
    .option('--apply', 'áp dụng preview (cần --yes)')
    .option('--yes', 'xác nhận apply')
    .option('--overwrite <p1,p2>', 'tick ghi đè đúng các path stale/hand-edit/conflict')
    .option('--delete <p1,p2>', 'tick xóa đúng các path orphan/superseded')
    .option('--json', 'in JSON')
    .action(
      (
        dir: string | undefined,
        opts: {
          templates?: string;
          equipment?: string;
          sequences?: string;
          ce?: boolean;
          sets?: string;
          dedupe?: string;
          destination?: string;
          check?: boolean;
          apply?: boolean;
          yes?: boolean;
          overwrite?: string;
          delete?: string;
          json?: boolean;
        },
      ) => {
        process.exitCode = verifyGenerateCommand(dir, opts);
      },
    );
  const builder = verify
    .command('builder')
    .description('Scenario builder (M6 §9.3, P6.3.4; parity API /api/v1/verify/builder*)');
  builder
    .command('validate')
    .description('Validate file test bằng loader DSL M3 + resolve tag/role/fault/binding (exit 0 sạch, 2 diagnostic lỗi, 3 sai tham số)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[file]', 'file test tương đối gốc dự án')
    .option('--json', 'in JSON')
    .action((dir: string | undefined, file: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = verifyBuilderValidateCommand(dir, file, opts);
    });

  verify
    .command('gate')
    .description('Cổng hồi quy FR-510: chạy requiredSets rồi đánh giá, hoặc --run đánh giá run cũ (exit 0 pass/warn/waived, 2 block fail, 3 lỗi chạy; P6.3.5)')
    .argument('[dir]', 'thư mục dự án')
    .option('--run <id>', 'đánh giá run đã đóng, không chạy sim')
    .option('--json', 'in JSON')
    .option('--junit <file>', 'ghi JUnit XML của gate')
    .action(
      async (dir: string | undefined, opts: { run?: string; json?: boolean; junit?: string }) => {
        process.exitCode = await verifyGateCommand(dir, opts);
      },
    );
  verify
    .command('compare')
    .description('So hai run đã persist (P6.3.5)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[runA]', 'run gốc')
    .argument('[runB]', 'run so sánh')
    .option('--json', 'in JSON')
    .action(
      async (dir: string | undefined, a: string | undefined, b: string | undefined, opts: { json?: boolean }) => {
        process.exitCode = await verifyCompareCommand(dir, a, b, opts);
      },
    );
  const runs = verify
    .command('runs')
    .description('Run đã persist trong RunStore (P6.3.5)');
  runs
    .command('list')
    .description('Liệt kê run gần nhất')
    .argument('[dir]', 'thư mục dự án')
    .option('--set <id>', 'lọc theo set')
    .option('--limit <n>', 'số run tối đa')
    .option('--json', 'in JSON')
    .action(
      async (dir: string | undefined, opts: { json?: boolean; limit?: string; set?: string }) => {
        process.exitCode = await verifyRunsListCommand(dir, opts);
      },
    );
  runs
    .command('show')
    .description('Chi tiết một run')
    .argument('[dir]', 'thư mục dự án')
    .argument('[runId]', 'id run')
    .option('--json', 'in JSON')
    .action(
      async (dir: string | undefined, id: string | undefined, opts: { json?: boolean }) => {
        process.exitCode = await verifyRunsShowCommand(dir, id, opts);
      },
    );

  verify
    .command('coverage')
    .description('Coverage 7 loại dự kiến/chứng minh + ngưỡng cảnh báo (M6 §9.5, P6.3.3; parity API /api/v1/verify/coverage)')
    .argument('[dir]', 'thư mục dự án')
    .option('--json', 'in JSON')
    .option('--export <format>', 'csv | xlsx (cần --out)')
    .option('--out <file>', 'file xuất coverage')
    .action(
      async (
        dir: string | undefined,
        opts: { json?: boolean; export?: string; out?: string },
      ) => {
        process.exitCode = await verifyCoverageCommand(dir, opts);
      },
    );

  const baseline = program
    .command('baseline')
    .description('Baseline phát hành: tạo+khóa/dirty/compare (M6 §9.9, P6.3.6; parity API /api/v1/baselines)');
  baseline
    .command('create')
    .description('Tạo baseline + khóa ngay + audit (gate pass/waived, warn ghi rõ; exit 0 khóa, 2 gate chưa đạt/stale, 3 tham số)')
    .argument('[dir]', 'thư mục dự án')
    .option('--label <label>', 'nhãn baseline duy nhất (bắt buộc)')
    .option('--notes <text>', 'ghi chú')
    .option('--program-code <code>', 'mã chương trình controller ngoài do kỹ sư khai (declared)')
    .option('--cpu <cpu>', 'CPU khai báo')
    .option('--firmware <fw>', 'firmware khai báo')
    .option('--manifest-hash <hash>', 'hash manifest export TIA khai báo')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, opts: { label?: string; notes?: string; programCode?: string; cpu?: string; firmware?: string; manifestHash?: string; json?: boolean }) => {
      process.exitCode = await baselineCreateCommand(dir, opts);
    });
  baseline
    .command('list')
    .description('Liệt kê baseline + trạng thái dirty')
    .argument('[dir]', 'thư mục dự án')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await baselineListCommand(dir, opts);
    });
  baseline
    .command('show')
    .description('Chi tiết baseline theo id hoặc nhãn')
    .argument('[dir]', 'thư mục dự án')
    .argument('[idOrLabel]', 'baseline id hoặc nhãn')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, id: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await baselineShowCommand(dir, id, opts);
    });
  baseline
    .command('compare')
    .description('So hai baseline: tệp/diff/thực thể/test ảnh hưởng/gate/coverage')
    .argument('[dir]', 'thư mục dự án')
    .argument('[a]', 'baseline gốc (id|nhãn)')
    .argument('[b]', 'baseline so sánh (id|nhãn)')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, a: string | undefined, b: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await baselineCompareCommand(dir, a, b, opts);
    });
  baseline
    .command('dirty')
    .description('Kiểm cây định nghĩa so baseline hiện hành (exit 0 sạch, 2 dirty/chưa baseline, 3 lỗi)')
    .argument('[dir]', 'thư mục dự án')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await baselineDirtyCommand(dir, opts);
    });

  const fat = program
    .command('fat')
    .description('FAT procedure/session/punch (M6 §9.8/§9.10, P6.3.7–P6.3.8; parity API /api/v1/fat/*)');
  const fatProcedure = fat.command('procedure').description('Quy trình FAT fat/procedures/*.yaml');
  fatProcedure
    .command('validate')
    .description('Validate procedure (treo test/set/requirement chặn; exit 0 đạt, 2 lỗi, 3 tham số)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[id]', 'procedure id (vắng = tất cả)')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, id: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await fatProcedureValidateCommand(dir, id, opts);
    });
  fatProcedure
    .command('import')
    .description('Import Excel procedure qua staging preview→commit (tệp gốc vào sổ nguồn)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[file]', 'file .xlsx')
    .option('--id <id>', 'procedure id')
    .option('--title <title>', 'tiêu đề procedure')
    .option('--kind <kind>', 'fat | sat | loopcheck')
    .option('--mapping <mapping>', 'stepId=<cột>,title=<cột>[,instruction=,acceptance=,requirement=,section=]')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, file: string | undefined, opts: { id?: string; title?: string; kind?: string; mapping?: string; json?: boolean }) => {
      process.exitCode = await fatProcedureImportCommand(dir, file, opts);
    });
  const fatSession = fat.command('session').description('Phiên FAT (snapshot/baseline/kết quả)');
  fatSession
    .command('list')
    .description('Liệt kê phiên FAT')
    .argument('[dir]', 'thư mục dự án')
    .option('--state <state>', 'lọc trạng thái')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, opts: { json?: boolean; state?: string }) => {
      process.exitCode = await fatSessionListCommand(dir, opts);
    });
  fatSession
    .command('show')
    .description('Chi tiết phiên FAT + cổng hoàn tất/ký')
    .argument('[dir]', 'thư mục dự án')
    .argument('[id]', 'session id')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, id: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await fatSessionShowCommand(dir, id, opts);
    });
  fatSession
    .command('export')
    .description('Xuất JSON phiên FAT (snapshot/kết quả/punch/baseline)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[id]', 'session id')
    .option('--out <file>', 'file JSON đích')
    .action(async (dir: string | undefined, id: string | undefined, opts: { out?: string }) => {
      process.exitCode = await fatSessionExportCommand(dir, id, opts);
    });
  fatSession
    .command('gate')
    .description('Checklist cổng complete/sign phiên FAT (exit 0 đạt, 2 chưa đạt, 3 tham số)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[id]', 'session id')
    .option('--target <target>', 'complete | sign (mặc định sign)')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, id: string | undefined, opts: { json?: boolean; target?: string }) => {
      process.exitCode = await fatSessionGateCommand(dir, id, opts);
    });
  fatSession
    .command('sign')
    .description('Ký lite phiên FAT (engineer/witness tự ký vai mình; không phải PKI pháp lý)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[id]', 'session id')
    .option('--name <name>', 'tên người ký')
    .option('--role <role>', 'engineer | witness')
    .option('--company <company>', 'công ty')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, id: string | undefined, opts: { json?: boolean; name?: string; role?: string; company?: string }) => {
      process.exitCode = await fatSessionSignCommand(dir, id, opts);
    });
  fatSession
    .command('delta')
    .description('Tạo phiên delta từ phiên completed/signed/closed (fail/punch/impact)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[id]', 'session id cha')
    .option('--baseline <baseline>', 'baseline đích id/label')
    .option('--steps <steps>', 'bước impact, cách nhau dấu phẩy')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, id: string | undefined, opts: { json?: boolean; baseline?: string; steps?: string }) => {
      process.exitCode = await fatSessionDeltaCommand(dir, id, opts);
    });
  fat
    .command('punch')
    .description('Punch list')
    .command('list')
    .description('Liệt kê punch (lọc status/severity)')
    .argument('[dir]', 'thư mục dự án')
    .option('--status <status>', 'open|in-progress|fixed|verified|closed|waived')
    .option('--severity <severity>', 'A|B|C')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, opts: { json?: boolean; status?: string; severity?: string }) => {
      process.exitCode = await fatPunchListCommand(dir, opts);
    });

  const loopcheck = program
    .command('loopcheck')
    .description('Loop-check/SAT sinh checklist + validate (M6 §9.8, P6.3.10; parity API /api/v1/fat/loopcheck/*)');
  loopcheck
    .command('generate')
    .description('Sinh procedure loopcheck|sat từ tag signal.kind + equipment (exit 0 đạt, 2 LOOP-*, 3 tham số)')
    .argument('[dir]', 'thư mục dự án')
    .option('--id <id>', 'procedure id')
    .option('--title <title>', 'tiêu đề procedure')
    .option('--kind <kind>', 'loopcheck | sat')
    .option('--version <version>', 'version procedure')
    .option('--preview', 'chỉ preview, không ghi file')
    .option('--witness-required', 'mọi dòng witnessRequired')
    .option('--evidence-required', 'mọi dòng evidenceRequired')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, opts: { id?: string; title?: string; kind?: string; version?: string; preview?: boolean; witnessRequired?: boolean; evidenceRequired?: boolean; json?: boolean }) => {
      process.exitCode = await loopcheckGenerateCommand(dir, opts);
    });
  loopcheck
    .command('validate')
    .description('Validate procedure loopcheck|sat (exit 0 đạt, 2 lỗi, 3 tham số)')
    .argument('[dir]', 'thư mục dự án')
    .argument('[id]', 'procedure id (vắng = mọi loopcheck/sat)')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, id: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await loopcheckValidateCommand(dir, id, opts);
    });

  const equivalence = program
    .command('equivalence')
    .description('Equivalence runner logic cũ/mới (M6 §9.7, P6.3.11; parity API /api/v1/verify/equivalence/*)');
  equivalence
    .command('validate')
    .description('Validate định nghĩa verify/equivalence/*.yaml (exit 0 hợp lệ, 2 EQ-*, 3 tham số)')
    .argument('[dir]', 'thư mục dự án')
    .option('--id <id>', 'định nghĩa id (vắng = mọi định nghĩa)')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, opts: { id?: string; json?: boolean }) => {
      process.exitCode = await equivalenceValidateCommand(dir, opts);
    });
  equivalence
    .command('run')
    .description('Chạy equivalence, ghi run kind=equivalence (exit 0 đạt, 2 không đạt/validate, 3 lỗi)')
    .argument('[dir]', 'thư mục dự án')
    .option('--id <id>', 'định nghĩa id')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, opts: { id?: string; json?: boolean; report?: string }) => {
      process.exitCode = await equivalenceRunCommand(dir, opts);
    });

  const mutation = program
    .command('mutation')
    .description('Mutation testing SCL SoftPlc (M6 §9.12 V11, P6.3.12; parity API /api/v1/verify/mutation/*)');
  mutation
    .command('list')
    .description('Liệt kê mutant sinh từ SCL (exit 0 ok, 2 MUT-E002, 3 tham số)')
    .argument('[dir]', 'thư mục dự án')
    .option('--operators <list>', 'lọc toán tử, ngăn bằng dấu phẩy (M-NEG,M-ANDOR,M-DEL,M-CONST,M-EDGE,M-NC,M-ORD)')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, opts: { operators?: string; json?: boolean }) => {
      process.exitCode = await mutationListCommand(dir, opts);
    });
  mutation
    .command('run')
    .description('Chạy mutation mẫu/seed, ghi run kind=mutation (exit 0 đạt ngưỡng, 2 dưới ngưỡng/baseline fail, 3 lỗi)')
    .argument('[dir]', 'thư mục dự án')
    .option('--sample <n>', 'số mutant mẫu (mặc định 100)')
    .option('--seed <n>', 'seed mẫu (mặc định 1)')
    .option('--operators <list>', 'lọc toán tử, ngăn bằng dấu phẩy')
    .option('--set <id>', 'chỉ chạy test của set verify/sets.yaml')
    .option('--workers <n>', 'số worker song song (trần cpu/16)')
    .option('--timeout-ms <n>', 'timeout mỗi mutant ms (mặc định 120000)')
    .option('--json', 'in JSON')
    .option('--report <file>', 'ghi báo cáo HTML/XLSX/JSON theo đuôi file')
    .action(async (dir: string | undefined, opts: { sample?: string; seed?: string; operators?: string; set?: string; workers?: string; timeoutMs?: string; json?: boolean; report?: string }) => {
      process.exitCode = await mutationRunCommand(dir, opts);
    });
  mutation
    .command('show')
    .description('Xem lịch sử/trend hoặc chi tiết run mutation (exit 0 ok, 2 không tìm thấy, 3 tham số)')
    .argument('[dir]', 'thư mục dự án')
    .option('--run <id>', 'chi tiết một run')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, opts: { run?: string; json?: boolean }) => {
      process.exitCode = await mutationShowCommand(dir, opts);
    });

  const intake = program
    .command('intake')
    .description('Intake archive PLC bằng sidecar rung (M6.8, P6.8.1; parity API GET /api/v1/intake/rung/health, viewer P6.8.2)');
  intake
    .command('doctor')
    .description('Kiểm sidecar rung: manifest/checksum/doctor (exit 0 sẵn sàng, 3 không khả dụng)')
    .option('--json', 'in JSON')
    .action(async (opts: { json?: boolean }) => {
      process.exitCode = await intakeDoctorCommand(opts);
    });
  intake
    .command('inspect')
    .description('Đọc archive PLC (.zap21/.zip) không cần TIA (exit 0 đọc được, 2 file bị từ chối/hỏng, 3 sidecar không khả dụng)')
    .argument('[file]', 'file archive PLC')
    .option('--timeout-ms <n>', 'timeout sidecar ms (mặc định 120000)')
    .option('--json', 'in JSON')
    .action(async (file: string | undefined, opts: { json?: boolean; timeoutMs?: string }) => {
      process.exitCode = await intakeInspectCommand(file, opts);
    });
  intake
    .command('diff')
    .description('Diff tư vấn hai snapshot viewer JSON (P6.8.3; exit 0 diff xong, 2 không so được, 3 tham số sai; không kết luận FAT)')
    .argument('[left]', 'snapshot viewer JSON phía trái')
    .argument('[right]', 'snapshot viewer JSON phía phải')
    .option('--json', 'in JSON')
    .action(async (left: string | undefined, right: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await intakeDiffCommand(left, right, opts);
    });
  intake
    .command('diff-verify')
    .description('Verify gói ZIP change report diff tư vấn (exit 0 đạt, 2 lệch, 3 hỏng)')
    .argument('[file]', 'gói ZIP change report')
    .option('--json', 'in JSON')
    .action(async (file: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await intakeDiffVerifyCommand(file, opts);
    });

  const alarms = program
    .command('alarms')
    .description('Alarm engine lõi (M6.4, P6.4.1; parity API /api/v1/alarms)');
  alarms
    .command('validate')
    .description('Kiểm alarms/alarms.yaml strict + source (exit 0 đạt, 2 định nghĩa lỗi, 3 không đọc được dự án)')
    .argument('[dir]', 'thư mục dự án')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await alarmsValidateCommand(dir, opts);
    });
  alarms
    .command('suggest')
    .description('Preview gợi ý alarm từ tag/C&E, không ghi file (exit 0 preview, 2 alarms.yaml lỗi, 3 không đọc được dự án)')
    .argument('[dir]', 'thư mục dự án')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await alarmsSuggestCommand(dir, opts);
    });

  const training = program
    .command('training')
    .description('Training engine lõi (M6.4, P6.4.6; parity API /api/v1/training)');
  training
    .command('validate')
    .description('Kiểm training/scenarios/*.yaml + actions.yaml + model.yaml strict (exit 0 đạt, 2 định nghĩa lỗi, 3 không đọc được)')
    .argument('[dir]', 'thư mục dự án')
    .option('--json', 'in JSON')
    .action(async (dir: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await trainingValidateCommand(dir, opts);
    });
  training
    .command('score')
    .description('Chấm tất định kịch bản với sự kiện JSON theo sim time (exit 0 pass, 2 fail/lỗi định nghĩa, 3 không đọc được)')
    .argument('[scenario]', 'file kịch bản YAML')
    .argument('[events]', 'file sự kiện JSON (mảng action/alarm/tag hoặc tagWrite/ackAlarm/faceplate)')
    .option('--actions <file>', 'training/actions.yaml để resolve sự kiện thô + đối chiếu tham chiếu')
    .option('--json', 'in JSON')
    .action(
      async (
        scenario: string | undefined,
        events: string | undefined,
        opts: { actions?: string; json?: boolean },
      ) => {
        process.exitCode = await trainingScoreCommand(scenario, events, opts);
      },
    );

  const processCmd = program
    .command('process')
    .description('Process Kit + Equipment DSL (M6.5, P6.5.2; parity API /api/v1/process; chưa modelApproved)');
  processCmd
    .command('validate')
    .description('Kiểm plant/process.yaml, file đồ thị hoặc pack (equipment DSL golden + process graph) (exit 0 đạt, 2 không hợp lệ, 3 không đọc được)')
    .argument('[path]', 'thư mục dự án, file process.yaml hoặc pack zip/thư mục')
    .option('--json', 'in JSON')
    .action(async (path: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await processValidateCommand(path, opts);
    });
  processCmd
    .command('run')
    .description('Chạy đồ thị process step-test tất định (exit 0 đạt, 2 đồ thị/chạy lỗi, 3 tham số)')
    .argument('[path]', 'thư mục dự án hoặc file process.yaml')
    .option('--until <duration>', 'thời lượng mô phỏng 500ms|5s|2m (mặc định 5s)')
    .option('--duration-ms <n>', 'thời lượng mô phỏng ms (ghi đè --until)')
    .option('--step-ms <n>', 'ghi đè stepMs của đồ thị')
    .option('--seed <n>', 'ghi đè seed (noise tất định theo seed)')
    .option('--input <name=value>', 'giá trị đầu vào hằng (lặp được)', (v: string, acc: string[]) => [...acc, v], [] as string[])
    .option('--probe <ids>', 'khối probe ngăn dấu phẩy (mặc định mọi khối)')
    .option('--json', 'in JSON')
    .action(
      async (
        path: string | undefined,
        opts: {
          until?: string;
          durationMs?: string;
          stepMs?: string;
          seed?: string;
          input?: string[];
          probe?: string;
          json?: boolean;
        },
      ) => {
        process.exitCode = await processRunCommand(path, opts);
      },
    );
  processCmd
    .command('golden')
    .description('Chạy golden timeline equipment DSL trong file/pack, kiểm hash (exit 0 pass, 2 fail/không hợp lệ, 3 không đọc được)')
    .argument('[path]', 'file DSL yaml hoặc pack zip/thư mục')
    .option('--json', 'in JSON')
    .action(async (path: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await processGoldenCommand(path, opts);
    });

  const packs = program
    .command('packs')
    .description('Data pack + Library Manager (M6.5, P6.5.1; parity API /api/v1/packs)');
  packs
    .command('list')
    .description('Liệt kê pack dự án/workspace/built-in + trạng thái lock (exit 0, 2 có lỗi registry, 3 không đọc được)')
    .argument('[dir]', 'thư mục dự án')
    .option('--workspace <dir>', 'gốc workspace (libraries/ bên trong)')
    .option('--libraries <dir>', 'thư mục libraries tường minh')
    .option('--json', 'in JSON')
    .action(
      async (
        dir: string | undefined,
        opts: { workspace?: string; libraries?: string; json?: boolean },
      ) => {
        process.exitCode = await packsListCommand(dir, opts);
      },
    );
  packs
    .command('validate')
    .description('Kiểm pack zip/thư mục strict: manifest, SHA256SUMS, đuôi/magic/SVG, zip an toàn (exit 0 đạt, 2 không hợp lệ, 3 không đọc được)')
    .argument('[path]', 'file zip hoặc thư mục pack')
    .option('--json', 'in JSON')
    .action(async (path: string | undefined, opts: { json?: boolean }) => {
      process.exitCode = await packsValidateCommand(path, opts);
    });
  packs
    .command('install')
    .description('Cài pack zip/thư mục vào workspace libraries hoặc packs/ dự án, không ghi đè lặng (exit 0, 2 xung đột/không hợp lệ, 3 tham số)')
    .argument('[path]', 'file zip hoặc thư mục pack')
    .option('--workspace <dir>', 'cài vào <workspace>/libraries/<id>/<version>')
    .option('--libraries <dir>', 'cài vào <libraries>/<id>/<version>')
    .option('--project <dir>', 'cài vào <project>/packs/<id>')
    .option('--json', 'in JSON')
    .action(
      async (
        path: string | undefined,
        opts: { workspace?: string; libraries?: string; project?: string; json?: boolean },
      ) => {
        process.exitCode = await packsInstallCommand(path, opts);
      },
    );
  packs
    .command('create')
    .description('Tạo pack zip từ file định nghĩa dự án, loại secret/.vcs/.git/fixtures-real (exit 0, 2 rò secret/không hợp lệ, 3 tham số)')
    .argument('[dir]', 'thư mục dự án')
    .option('--id <id>', 'id pack (chữ thường, số, gạch ngang)')
    .option('--version <version>', 'version x.y.z')
    .option('--title-vi <title>', 'tiêu đề tiếng Việt')
    .option('--title-en <title>', 'tiêu đề tiếng Anh')
    .option('--files <list>', 'danh sách file tương đối dự án, cách nhau dấu phẩy')
    .option('--out <file>', 'file zip xuất')
    .option('--force', 'ghi đè file zip xuất đã tồn tại')
    .option('--json', 'in JSON')
    .action(
      async (
        dir: string | undefined,
        opts: {
          id?: string;
          version?: string;
          titleVi?: string;
          titleEn?: string;
          files?: string;
          out?: string;
          force?: boolean;
          json?: boolean;
        },
      ) => {
        process.exitCode = await packsCreateCommand(dir, opts);
      },
    );

  const token = program
    .command('token')
    .description('Token vai trò LAN (OQ-696: CLI cấp token; UI thu hồi/audit chờ phase quản trị)');
  token
    .command('generate')
    .description(
      'Sinh token vai engineer/witness/instructor/trainee: in token một lần + hash scrypt + đoạn workspace.yaml mẫu để admin tự dán, không tự ghi file (exit 0, 3 vai sai)',
    )
    .argument('[role]', 'vai: engineer | witness | instructor | trainee')
    .action((role: string | undefined) => {
      process.exitCode = tokenGenerateCommand(role);
    });

  return program;
}
