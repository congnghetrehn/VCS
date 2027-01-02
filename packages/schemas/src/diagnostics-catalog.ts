// DiagnosticCatalog — sổ đăng ký mã chẩn đoán (M0 §4.1, AMENDMENTS A8).
// Mọi mã chẩn đoán phát ra đều phải đăng ký ở đây; script
// `scripts/gen-diagnostics.ts` quét mã trong source và thất bại nếu có mã
// chưa đăng ký; `pnpm docs:diagnostics` sinh `docs/diagnostics.md`.
// Các milestone sau đăng ký thêm (IO-*, PL-*, TS-*, CE-*...).

import type { Diagnostic } from './common.js';

export interface DiagnosticInfo {
  severity: Diagnostic['severity'];
  title: string;
  hint?: string;
}

export interface DiagnosticCatalog {
  get(code: string): DiagnosticInfo | undefined;
  has(code: string): boolean;
  codes(): string[];
  entries(): [string, DiagnosticInfo][];
}

export function defineDiagnostics(entries: Record<string, DiagnosticInfo>): DiagnosticCatalog {
  const map = new Map<string, DiagnosticInfo>(Object.entries(entries));
  return {
    get: (code) => map.get(code),
    has: (code) => map.has(code),
    codes: () => [...map.keys()].sort(),
    entries: () => [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)),
  };
}

/** Danh mục mã M0 (M0 §4.5). */
export const PRJ_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'PRJ-E001': {
    severity: 'error',
    title: 'Thiếu file bắt buộc',
    hint: 'Tạo vcs.project.yaml ở thư mục gốc của dự án.',
  },
  'PRJ-E002': {
    severity: 'error',
    title: 'Cú pháp YAML sai',
    hint: 'Sửa cú pháp YAML tại dòng/cột đã báo (chú ý thụt đầu dòng bằng khoảng trắng, không dùng tab).',
  },
  'PRJ-E003': {
    severity: 'error',
    title: 'Vi phạm schema',
    hint: 'Sửa giá trị theo schema tại vị trí đã báo.',
  },
  'PRJ-E004': {
    severity: 'error',
    title: 'Trùng tên tag (không phân biệt hoa/thường)',
    hint: 'Đổi tên một trong hai tag trùng.',
  },
  'PRJ-E005': {
    severity: 'error',
    title: 'Controller không tồn tại',
    hint: 'Khai báo controller trong vcs.project.yaml, hoặc sửa trường controller của tag.',
  },
  'PRJ-E006': {
    severity: 'error',
    title: 'schemaVersion không hỗ trợ',
    hint: 'Chạy migrate (migrateProject) hoặc sửa schemaVersion về 1.',
  },
  'PRJ-E007': {
    severity: 'error',
    title: 'stepMs/plcScanMs không hợp lệ',
    hint: 'stepMs là số nguyên ≥ 1; plcScanMs là số nguyên ≥ stepMs.',
  },
  'PRJ-E010': {
    severity: 'error',
    title: 'signal.kind không khớp area',
    hint: 'DI/AI phải ở area I; DO/AO phải ở area Q.',
  },
  'PRJ-E011': {
    severity: 'error',
    title: 'scaling chỉ hợp lệ với AI/AO',
    hint: 'Bỏ scaling, hoặc đổi signal.kind thành AI/AO.',
  },
  'PRJ-E012': {
    severity: 'error',
    title: 'Khoảng scaling suy biến',
    hint: 'rawMin phải khác rawMax và engMin phải khác engMax.',
  },
  'PRJ-E013': {
    severity: 'error',
    title: 'signal.kind không khớp kiểu dữ liệu',
    hint: 'DI/DO phải là Bool; AI/AO phải là kiểu số.',
  },
  'PRJ-E014': {
    severity: 'error',
    title: 'Giá trị khởi tạo không đúng kiểu/khoảng',
    hint: 'Bool nhận boolean; kiểu số nhận number trong khoảng của kiểu đó.',
  },
  'PRJ-W001': {
    severity: 'warning',
    title: 'Khóa lạ trong YAML',
    hint: 'Kiểm tra chính tả khóa; khóa lạ bị bỏ qua.',
  },
  'PRJ-W002': {
    severity: 'warning',
    title: 'Không có tags.yaml',
    hint: 'Tạo file tags (mặc định tags/tags.yaml) hoặc chấp nhận dự án không có tag.',
  },
  'SIM-W001': {
    severity: 'warning',
    title: 'Không có runtime đăng ký cho controller',
    hint: 'Đăng ký runtime/adapter cho controller đó, hoặc đổi mode của controller.',
  },
  'SIM-E001': {
    severity: 'error',
    title: 'Component lỗi khi chạy',
    hint: 'Xem diagnostics của component và sửa logic của nó.',
  },
  'SIM-E002': {
    severity: 'error',
    title: 'Component bất đồng bộ trong đường đồng bộ',
    hint: 'Chuyển component sang đường async (asyncStep), hoặc viết lại thành đồng bộ.',
  },
  'SIM-E003': {
    severity: 'error',
    title: 'Snapshot không tương thích',
    hint: 'Snapshot được tạo bởi phiên bản khác; chạy lại từ đầu hoặc migrate snapshot.',
  },
  'TAG-E001': {
    severity: 'error',
    title: 'Ghi tag sai kiểu/ngoài khoảng',
    hint: 'Ghi giá trị đúng kiểu và trong khoảng của tag.',
  },
  'TAG-E002': {
    severity: 'error',
    title: 'Vi phạm quyền sở hữu tag',
    hint: 'Chỉ owner của tag mới được ghi; ghi từ bên ngoài phải qua checkWrite + post().',
  },
  'TAG-E003': {
    severity: 'error',
    title: 'Tag không tồn tại',
    hint: 'Kiểm tra tên tag trong TagCatalog.',
  },
  'WS-E001': {
    severity: 'error',
    title: 'Phiên bản giao thức không khớp',
    hint: 'Nâng cấp client lên WS protocol 2 (M6 §3.3); WS v1 đã bị xóa ở P6.1.1.',
  },
  'WS-E002': {
    severity: 'error',
    title: 'Lệnh step bị bỏ qua khi đang RUNNING',
    hint: 'Pause trước khi step, hoặc dùng run.',
  },
  'WS-E003': {
    severity: 'error',
    title: 'Thông điệp WebSocket không hợp lệ',
    hint: "Gửi đúng schema WS v2 (M6 §3.3): hello {protocol:2} trước, rồi mới subscribe/lệnh.",
  },
});

/** Danh mục mã COM (M4 §15 — P4.1 đăng ký W020/W030 dùng ở broker/service;
 * P4.2 đăng ký E001/E002/E011/E012/W002 dùng ở codec/mapping/server/CLI;
 * P4.3 đăng ký W010/W011/I001 dùng ở adapter/client và W021 (mã mới, ngoài
 * bảng §15 — cảnh báo reset/restore không chạm PLC ngoài, xem OQ-413);
 * P4.4 đăng ký E003/E004/E010/W003 dùng ở OPC UA server/PKI;
 * các mã COM khác đăng ký ở phase dùng tới). */
export const COM_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'COM-E001': {
    severity: 'error',
    title: 'Cấu hình/mapping/file khóa Modbus không hợp lệ',
    hint: 'Kiểm tra comms.yaml (id/controller/port/map:), file khóa comms/modbus-<id>.lock.yaml, hoặc tag tham chiếu trong map: có tồn tại và đúng kiểu bảng không. Xem M4 §5.2, §6.3.',
  },
  'COM-E002': {
    severity: 'error',
    title: 'Không mở được cổng Modbus TCP',
    hint: 'Đổi port trong comms.yaml (modbusServers[].port) hoặc dừng tiến trình đang chiếm cổng.',
  },
  'COM-E003': {
    severity: 'error',
    title: 'Lỗi chứng chỉ/PKI OPC UA',
    hint: 'Kiểm tra thư mục PKI .vcs/pki/<serverId>/ (quyền ghi, chứng chỉ tự sinh, private key); xóa chứng chỉ hỏng để server tự sinh lại. Xem M4 §7.3.',
  },
  'COM-E004': {
    severity: 'error',
    title: 'Thiếu biến môi trường mật khẩu OPC UA',
    hint: 'Đặt biến môi trường trong users[].passwordEnv trước khi khởi động server (mật khẩu không lưu trong YAML). Xem M4 §7.3.',
  },
  'COM-E010': {
    severity: 'error',
    title: 'Trùng NodeId OPC UA',
    hint: 'Hai tag (ghi đè opcua.nodeId, file comms/opcua-overrides.yaml, hoặc nodeId tự sinh) trùng nhau — đổi nodeId của một tag. Xem M4 §7.1.',
  },
  'COM-E011': {
    severity: 'error',
    title: 'Địa chỉ Modbus bị trùng/chồng',
    hint: 'Hai tag (map:, file khóa, hoặc autoMap) chiếm chung địa chỉ trong một bảng — đổi address của một tag sang vùng trống. Xem M4 §6.3.',
  },
  'COM-E012': {
    severity: 'error',
    title: 'Kiểu dữ liệu không ánh xạ được sang Modbus',
    hint: "Tag kiểu 'String' không có bảng Modbus (M4 §6.2) — bỏ tag khỏi map:/autoMap hoặc đổi kiểu.",
  },
  'COM-W002': {
    severity: 'warning',
    title: 'Modbus server bind ngoài localhost',
    hint: 'Chỉ bind ngoài localhost khi SCADA ở máy khác thực sự cần; kiểm tra firewall (M4 §5.2).',
  },
  'COM-W003': {
    severity: 'warning',
    title: 'autoTrustClients đang bật (chỉ cho dev)',
    hint: 'Server tự tin mọi chứng chỉ client lạ — tắt autoTrustClients khi dùng với SCADA thật, dùng quy trình Trust ở Communications. Xem M4 §7.3.',
  },
  'COM-W010': {
    severity: 'warning',
    title: 'Tag không có mapping Modbus',
    hint: 'Tag không có entry trong mapping (map:/autoMap) nên không trao đổi qua Modbus; tag giữ quality \'bad\'. Thêm tag vào map: trong comms.yaml hoặc bật autoMap (M4 §6.6).',
  },
  'COM-W011': {
    severity: 'warning',
    title: 'Giá trị Modbus không tương thích kiểu tag',
    hint: 'Giá trị đọc từ PLC không giải mã được theo kiểu tag (vd số ngoài miền Int) — kiểm tra kiểu node/tag và byteOrder. Tag giữ giá trị cũ, quality \'bad\' (M4 §6.6).',
  },
  'COM-W020': {
    severity: 'warning',
    title: 'Có controller ngoài — timeScale bị khóa 1×',
    hint: 'Mô phỏng có controller ngoài (chế độ B) nên timeScale phải là 1; đổi timeScale khác 1 bị từ chối. Xem M4 §9.',
  },
  'COM-W021': {
    severity: 'warning',
    title: 'Reset/khôi phục không đặt lại PLC ngoài',
    hint: 'Reset mô phỏng hoặc khôi phục checkpoint chỉ đặt lại trạng thái trong sim; PLC ngoài giữ nguyên trạng thái — chạy lại từ đầu nếu cần trạng thái PLC xác định. Xem M4 §9, OQ-413.',
  },
  'COM-W030': {
    severity: 'warning',
    title: 'Ghi xếp hàng thất bại lúc thực thi',
    hint: 'Lệnh ghi đã xếp hàng nhưng thất bại khi drain (quyền/kiểu đổi sau khi xếp hàng, hoặc controller không nhận); kiểm tra lại tag và controller.',
  },
  'COM-I001': {
    severity: 'info',
    title: 'Kết nối/ngắt kết nối comms',
    hint: 'Thông tin kết nối/ngắt của adapter client (Modbus/OPC UA/S7/PLCSIM) tới PLC, hoặc client tới OPC UA server. Ngắt bất ngờ → adapter tự nối lại (M4 §6.6).',
  },
});

/** Danh mục mã SCL (M1 §4.4, OQ-095). */
export const SCL_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'SCL-L001': {
    severity: 'error',
    title: 'Lỗi từ vựng SCL',
    hint: 'Kiểm tra ký tự tại vị trí đã báo; đóng comment (* *) và dấu nháy "...".',
  },
  'SCL-P001': {
    severity: 'error',
    title: "Thiếu ';' cuối statement",
    hint: "Thêm ';' cuối statement tại vị trí đã báo.",
  },
  'SCL-P002': {
    severity: 'error',
    title: 'Lỗi cú pháp SCL',
    hint: 'Sửa theo "expected ..." tại vị trí đã báo.',
  },
  'SCL-P003': {
    severity: 'error',
    title: 'Quá nhiều lỗi cú pháp (tối đa 100)',
    hint: 'Sửa 100 lỗi đầu đã báo rồi biên dịch lại.',
  },
  'SCL-U001': {
    severity: 'error',
    title: 'Cấu trúc SCL chưa hỗ trợ',
    hint: 'Dùng cấu trúc trong phạm vi M1 (xem M1 §4.2 và Phụ lục A); String không hỗ trợ.',
  },
  'SCL-T001': {
    severity: 'error',
    title: 'Tên chưa khai báo',
    hint: 'Khai báo biến/kiểu/block trước khi dùng, kiểm tra chính tả.',
  },
  'SCL-T002': {
    severity: 'error',
    title: 'Kiểu không khớp',
    hint: 'Đổi kiểu biến hoặc giá trị cho khớp; thu hẹp phải dùng hàm chuyển đổi tường minh.',
  },
  'SCL-T003': {
    severity: 'error',
    title: 'Toán tử không áp dụng cho kiểu',
    hint: 'Phép số học chỉ dùng cho số nguyên/số thực/Time; AND/OR/XOR/NOT dùng cho Bool hoặc Byte/Word/DWord.',
  },
  'SCL-T004': {
    severity: 'error',
    title: 'Lỗi gọi block/hàm',
    hint: 'Gọi FB cần instance (#fb hoặc "DB"); kiểm tra tên và kiểu tham số trong khai báo block.',
  },
  'SCL-T005': {
    severity: 'error',
    title: 'Truy cập member/index sai',
    hint: 'Kiểm tra tên field, kiểu index và khoảng chỉ số hằng của mảng.',
  },
  'SCL-T006': {
    severity: 'error',
    title: 'Gán không hợp lệ',
    hint: 'VAR_INPUT chỉ đọc trong FB/FC; VAR_CONSTANT không được gán.',
  },
  'SCL-T007': {
    severity: 'error',
    title: 'EXIT/CONTINUE ngoài vòng lặp',
    hint: 'EXIT/CONTINUE chỉ dùng trong FOR/WHILE/REPEAT.',
  },
  'SCL-T008': {
    severity: 'error',
    title: 'Biểu thức không hằng',
    hint: 'Giá trị khởi tạo, label CASE và init DB phải là hằng (literal, phép tính trên hằng, VAR_CONSTANT).',
  },
  'SCL-T009': {
    severity: 'error',
    title: 'Khai báo trùng tên',
    hint: 'Đổi tên một trong hai khai báo trong cùng scope.',
  },
  'SCL-T010': {
    severity: 'error',
    title: 'Thu hẹp ngầm định',
    hint: 'Dùng REAL_TO_INT(...)/TRUNC(...) hoặc hàm X_TO_Y tường minh.',
  },
  'SCL-T011': {
    severity: 'error',
    title: 'Định nghĩa kiểu đệ quy',
    hint: 'UDT không được chứa chính nó (trực tiếp hay gián tiếp).',
  },
  'SCL-S020': {
    severity: 'error',
    title: 'Đệ quy gọi block',
    hint: 'FC/FB không được gọi chính nó (trực tiếp hay gián tiếp) — tách thành block khác.',
  },
  'SCL-W001': {
    severity: 'warning',
    title: 'Đọc TEMP trước khi ghi',
    hint: 'TEMP không khởi tạo trên PLC thật; gán giá trị trước khi đọc.',
  },
});

/** Danh mục mã LAD (M1 §5, P1.6). */
export const LAD_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'LAD-S001': {
    severity: 'error',
    title: 'Schema/cấu trúc LAD không hợp lệ',
    hint: 'Kiểm tra JSON theo M1 §5.1: rung/parallel không rỗng, key đúng tên, FC/OB không có VAR (static).',
  },
  'LAD-T001': {
    severity: 'error',
    title: 'Tên chưa khai báo',
    hint: 'Khai báo tag/biến/DB trước khi dùng, kiểm tra chính tả.',
  },
  'LAD-T002': {
    severity: 'error',
    title: 'Kiểu không khớp',
    hint: 'Đổi kiểu operand hoặc giá trị cho khớp; thu hẹp phải dùng box CONVERT.',
  },
  'LAD-T003': {
    severity: 'error',
    title: 'Toán tử không áp dụng cho kiểu',
    hint: 'Phép số học chỉ dùng cho số; so sánh không dùng cho Bool/struct.',
  },
  'LAD-T004': {
    severity: 'error',
    title: 'Lỗi gọi box',
    hint: 'Kiểm tra instance, tên và kiểu input/output của box theo bảng chữ ký (STATE §21).',
  },
  'LAD-T005': {
    severity: 'error',
    title: 'Truy cập member/index sai',
    hint: 'Kiểm tra tên field; field ẩn (hidden) không truy cập được.',
  },
  'LAD-T006': {
    severity: 'error',
    title: 'Gán không hợp lệ',
    hint: 'VAR_INPUT chỉ đọc; không ghi vào VAR_INPUT.',
  },
  'LAD-T009': {
    severity: 'error',
    title: 'Trùng tên',
    hint: 'Đổi tên một trong các khai báo trùng (biến, network, temp __lad_*).',
  },
  'LAD-U001': {
    severity: 'error',
    title: 'Box/kiểu chưa hỗ trợ',
    hint: 'Dùng box/kiểu trong phạm vi M1 §5; String và mảng lồng nhau chưa hỗ trợ.',
  },
});

/** Danh mục mã plant (M2 §2.5, P2.1). */
export const PL_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'PL-E001': {
    severity: 'error',
    title: 'Model không tồn tại trong registry',
    hint: 'Kiểm tra tên model trong cấu hình; model phải được đăng ký trước khi dùng.',
  },
  'PL-E002': {
    severity: 'error',
    title: 'Tag không khớp kind của role',
    hint: 'Gán tag có signal.kind khớp role (DI/DO/AI/AO).',
  },
  'PL-E003': {
    severity: 'error',
    title: 'Thiếu tag bắt buộc cho role',
    hint: 'Gán tag cho role bắt buộc, hoặc khai báo role là optional trong model.',
  },
  'PL-E012': {
    severity: 'error',
    title: 'Không xác định được dải đo cho role analog',
    hint: 'Khai báo engMin/engMax trong params, hoặc scaling trong tag, hoặc unit "%" cho role.',
  },
  'PL-E020': {
    severity: 'error',
    title: 'Chu trình link giữa các thiết bị',
    hint: 'Bỏ một liên kết link để phá chu trình (thứ tự topo phải không có chu trình).',
  },
  'PL-W001': {
    severity: 'warning',
    title: 'Cảnh báo cấu hình plant',
    hint: 'Kiểm tra cấu hình plant: gán tag cho role; plcScanMs (nếu có) phải là số nguyên ≥ stepMs.',
  },
  'PL-W010': {
    severity: 'warning',
    title: 'Tham chiếu treo sau khi re-import I/O list',
    hint: 'Tag đã gán thiết bị bị xóa/đổi tên — cập nhật equipment.yaml.',
  },
  'PL-W020': {
    severity: 'warning',
    title: 'Hành vi chưa kiểm chứng',
    hint: 'Hành vi này chưa được kiểm chứng với PLC thật; xem docs/semantics.md.',
  },
});

/** Danh mục mã import I/O list (M2 §8.7, P2.6). */
export const IO_CODES = [
  'IO-E001',
  'IO-E002',
  'IO-E003',
  'IO-E010',
  'IO-E011',
  'IO-E012',
  'IO-E013',
  'IO-W001',
  'IO-W002',
  'IO-W003',
  'IO-W010',
  'IO-W020',
  'IO-W030',
  'IO-W040',
  'IO-I001',
] as const;
export type IoCode = (typeof IO_CODES)[number];

export const IO_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'IO-E001': {
    severity: 'error',
    title: 'Trùng tag (không phân biệt hoa/thường)',
    hint: 'Đổi tên một trong các tag trùng.',
  },
  'IO-E002': {
    severity: 'error',
    title: 'Tag trống hoặc quá dài',
    hint: 'Đặt tên tag khác rỗng, ≤ 128 ký tự, bắt đầu bằng chữ hoặc _.',
  },
  'IO-E003': {
    severity: 'error',
    title: 'Thiếu signalType và không suy ra được từ địa chỉ',
    hint: 'Ghi signalType (DI/DO/AI/AO) hoặc dùng địa chỉ I/Q để suy kind.',
  },
  'IO-E010': {
    severity: 'error',
    title: 'Địa chỉ không hợp lệ',
    hint: 'Sửa địa chỉ theo dạng %I0.0 / %IW64 / DB1.DBX0.0 (xem M2 §8.5).',
  },
  'IO-E011': {
    severity: 'error',
    title: 'Trùng/chồng địa chỉ trong cùng controller',
    hint: 'Đổi địa chỉ của một trong hai tín hiệu chồng lấn.',
  },
  'IO-E012': {
    severity: 'error',
    title: 'Hướng sai (DI/AI ở vùng Q, DO/AO ở vùng I)',
    hint: 'DI/AI phải ở area I; DO/AO phải ở area Q.',
  },
  'IO-E013': {
    severity: 'error',
    title: 'Kiểu dữ liệu không khớp độ rộng địa chỉ',
    hint: 'DI/DO cần địa chỉ bit; AI/AO cần Word/DWord.',
  },
  'IO-W001': {
    severity: 'warning',
    title: 'Tín hiệu analog thiếu engMin/engMax',
    hint: 'Ghi Range Lo/Hi cho tín hiệu AI/AO.',
  },
  'IO-W002': {
    severity: 'warning',
    title: 'Tên tag có ký tự không chuẩn',
    hint: 'Dùng tên đã làm sạch trong báo cáo import.',
  },
  'IO-W003': {
    severity: 'warning',
    title: 'Địa chỉ Word/DWord ở offset lẻ',
    hint: 'Word cần byte chẵn; DWord cần byte chia hết cho 4.',
  },
  'IO-W010': {
    severity: 'warning',
    title: 'Địa chỉ nằm ngoài vùng khai báo của controller',
    hint: 'Kiểm tra vùng địa chỉ của controller (mặc định I/Q 1024 byte).',
  },
  'IO-W020': {
    severity: 'warning',
    title: 'Controller chưa khai báo trong vcs.project.yaml',
    hint: 'Khai báo controller trong vcs.project.yaml.',
  },
  'IO-W030': {
    severity: 'warning',
    title: 'Có tiền tố peripheral (P/:P)',
    hint: 'Địa chỉ peripheral đã được strip về dạng chuẩn; M1 chưa mô phỏng khác biệt.',
  },
  'IO-W040': {
    severity: 'warning',
    title: 'engMin ≥ engMax hoặc giá trị không phải số',
    hint: 'Kiểm tra Range Lo/Hi: phải là số và Lo < Hi (trừ range đảo có chủ đích).',
  },
  'IO-I001': {
    severity: 'info',
    title: 'Dòng bị bỏ qua (dòng trống/tiêu đề phụ)',
    hint: 'Dòng trống trong vùng dữ liệu được bỏ qua.',
  },
});

/** Danh mục mã M3 test (docs/specs/M3-test-automation-spec.md/§14). P3.1 đăng ký
 * 4 mã do expr phát ra; P3.2 đăng ký 5 mã do DSL/loader phát ra (E003/E004/E020/
 * E021/W010); P3.3 đăng ký 6 mã do executor/host phát ra (E010/E011/F001/R001/
 * R002/W030); P3.4 đăng ký 2 mã: TS-W020 (runner phát khi requirement lạ) và
 * TS-E030 (runner NHẬN để hạ generated test xuống UNBOUND theo §6.2 — bộ
 * phát là resolver bindings ở P3.6, chưa có ở M3 này); P4.3 đăng ký TS-E040
 * (executor phát khi test dùng baseline/checkpoint với controller ngoài).
 * Lưu ý: TS-F001 là "fail" của test (không phải ERROR) nhưng severity trong
 * catalog chỉ có error/warning/info — executor ánh xạ mã này thành FAIL. */
export const TS_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'TS-E001': {
    severity: 'error',
    title: 'Tag/equipment/observable không tồn tại',
    hint: 'Kiểm tra tên tag/thiết bị/observable; xem gợi ý gần nhất trong thông báo.',
  },
  'TS-E002': {
    severity: 'error',
    title: 'Role chưa gán cho thiết bị',
    hint: "Gán tag cho role trong equipment.yaml (ví dụ role 'runCmd' của motor).",
  },
  'TS-E003': {
    severity: 'error',
    title: 'Trùng id test',
    hint: 'Mỗi id test duy nhất toàn dự án; đổi id của test trùng (xem vị trí liên quan là lần dùng đầu).',
  },
  'TS-E004': {
    severity: 'error',
    title: '`only` trong chế độ CI',
    hint: "Bỏ `only: true` khỏi file test hoặc chạy không có cờ --ci; `only` chỉ dùng khi chạy cục bộ.",
  },
  'TS-E005': {
    severity: 'error',
    title: 'Kiểu không khớp trong biểu thức',
    hint: 'So sánh bool với số không được phép; kiểm tra kiểu hai phía của toán tử.',
  },
  'TS-E006': {
    severity: 'error',
    title: 'Lỗi cú pháp biểu thức/YAML',
    hint: 'Sửa biểu thức/YAML tại dòng/cột đã báo (xem EBNF §5.1 và mẫu §3.1).',
  },
  'TS-E010': {
    severity: 'error',
    title: '`set` vào tag do plant sở hữu',
    hint: "Ghi từ test chỉ được vào tag virtual input (owner free). Tag do plant sở hữu: dùng `inject`/`source` để tác động thiết bị thay vì `set`.",
  },
  'TS-E011': {
    severity: 'error',
    title: '`set` vào tag do PLC sở hữu',
    hint: "Tag do PLC sở hữu (DO/AO): dùng `force` để ghi đè từ test, hoặc sửa logic PLC.",
  },
  'TS-F001': {
    severity: 'error',
    title: '`wait until` hết thời gian',
    hint: 'Tăng `timeout` của `wait until`, hoặc kiểm tra điều kiện chờ có bao giờ đúng không (xem trace).',
  },
  'TS-R001': {
    severity: 'error',
    title: 'Vượt `maxSimTimeMs`',
    hint: 'Tăng `maxSimTimeMs` trong config, hoặc rút ngắn test (giảm `wait`/timeout).',
  },
  'TS-R002': {
    severity: 'error',
    title: 'Vượt `maxWallTimeMs`',
    hint: 'Tăng `maxWallTimeMs` trong config, hoặc chạy ở `timeScale max`.',
  },
  'TS-E020': {
    severity: 'error',
    title: 'Thiếu tham số macro',
    hint: 'Truyền đủ tham số của macro (xem `params` trong định nghĩa macro) hoặc khai báo giá trị mặc định trong `defaults`.',
  },
  'TS-E021': {
    severity: 'error',
    title: 'Macro đệ quy/quá sâu',
    hint: 'Macro không được gọi lại chính nó (trực tiếp hay gián tiếp); độ sâu expand tối đa 8 — tách macro thành các bước nhỏ hơn.',
  },
  'TS-E030': {
    severity: 'error',
    title: 'Binding bắt buộc bị thiếu',
    hint: 'Bổ sung binding bắt buộc trong tests/bindings.yaml (xem M3 §8); test sinh tự động thiếu binding trở thành UNBOUND thay vì ERROR.',
  },
  /** P5.1a thu hẹp (AMENDMENTS C4): chỉ adapter ngoài KHÔNG tất định
   * (`capabilities.deterministic !== true`); adapter tất định (vd lockstep
   * PLCSIM) chạy baseline/checkpoint bình thường. Adapter tất định nhưng
   * không snapshot + isolation baseline → TS-W031 (hạ về reset). */
  'TS-E040': {
    severity: 'error',
    title: 'Baseline/checkpoint không dùng được với controller ngoài không tất định',
    hint: 'Adapter ngoài không tất định (vd OPC UA/Modbus realtime) không khôi phục được trạng thái PLC nên test dùng isolation baseline hoặc bước checkpoint/restore không chạy (M4 §9, M5 §6.8); đổi isolation sang reset/none và bỏ checkpoint/restore, hoặc chạy test ở chế độ A (controller builtin/tất định).',
  },
  'TS-W010': {
    severity: 'warning',
    title: 'Thời lượng không chia hết cho stepMs',
    hint: 'Chọn thời lượng là bội của stepMs (mặc định 10 ms), ví dụ 500ms thay cho 505ms; giá trị sẽ bị làm tròn lên.',
  },
  'TS-W020': {
    severity: 'warning',
    title: 'Requirement không tồn tại trong `requirements.yaml`',
    hint: 'Khai báo requirement trong `tests/requirements.yaml` (hoặc `vcs req import`) hay bỏ `requirement` khỏi test.',
  },
  'TS-W030': {
    severity: 'warning',
    title: 'Trace bị cắt do vượt giới hạn',
    hint: 'Giảm số tag trong `config.trace.tags` hoặc tăng `sampleObservablesMs`; trace đã cắt phần giữa, giữ đầu + cuối.',
  },
  /** P5.1a (AMENDMENTS C4): adapter tất định nhưng không snapshot +
   * isolation baseline → hạ về reset (chỉ cảnh báo, không chặn). */
  'TS-W031': {
    severity: 'warning',
    title: 'Isolation baseline hạ về reset (adapter không snapshot)',
    hint: 'Adapter ngoài tất định nhưng không khôi phục được snapshot nên isolation baseline hạ về reset; test vẫn chạy nhưng trạng thái PLC ngoài không quay về baseline — dùng adapter có snapshot (capabilities.snapshot: true) nếu cần baseline.',
  },
});

/** Danh mục mã import C&E matrix (M3 §7.7, P3.5). Parser phát E002/E003/E004,
 * W002/W004/W005/W006/I001; validate phát E001/W001/W003. */
export const CE_CODES = [
  'CE-E001',
  'CE-E002',
  'CE-E003',
  'CE-E004',
  'CE-W001',
  'CE-W002',
  'CE-W003',
  'CE-W004',
  'CE-W005',
  'CE-W006',
  'CE-I001',
] as const;
export type CeCode = (typeof CE_CODES)[number];

export const CE_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'CE-E001': {
    severity: 'error',
    title: 'Trùng id cause',
    hint: 'Mỗi id cause duy nhất trong ma trận; đổi id của cause trùng.',
  },
  'CE-E002': {
    severity: 'error',
    title: 'Không đọc được vùng ma trận C&E',
    hint: 'Kiểm tra ce-profile.yaml: vị trí header và vùng ma trận.',
  },
  'CE-E003': {
    severity: 'error',
    title: 'Ký hiệu cell không có trong bảng symbols',
    hint: 'Kiểm tra ký hiệu trong ô; bổ sung vào symbols của ce-profile.yaml nếu là ký hiệu mới.',
  },
  'CE-E004': {
    severity: 'error',
    title: 'Delay trong ô không parse được',
    hint: 'Kiểm tra delayPattern trong ce-profile.yaml.',
  },
  'CE-W001': {
    severity: 'warning',
    title: 'Cause không có effect nào',
    hint: 'Cause không liên kết effect nào sẽ không sinh test; kiểm tra ma trận.',
  },
  'CE-W002': {
    severity: 'warning',
    title: 'Effect không khớp equipment nào',
    hint: 'Gán equipmentId tay trong file normalized.',
  },
  'CE-W003': {
    severity: 'warning',
    title: 'Effect không có cause nào',
    hint: 'Effect không được cause nào tham chiếu; kiểm tra ma trận.',
  },
  'CE-W004': {
    severity: 'warning',
    title: 'Ô chỉ có delay, không có ký hiệu',
    hint: 'Dùng action mặc định stop; ghi ký hiệu rõ nếu không phải stop.',
  },
  'CE-W005': {
    severity: 'warning',
    title: 'Tag của cause không có trong tags.yaml',
    hint: 'Khai báo tag trong tags.yaml hoặc sửa tag trong ma trận.',
  },
  'CE-W006': {
    severity: 'warning',
    title: 'Delay vượt maxSimTimeMs',
    hint: 'Giảm delay hoặc tăng maxSimTimeMs trong ce-profile.yaml.',
  },
  'CE-I001': {
    severity: 'info',
    title: 'Dòng/cột bị bỏ qua (trống)',
    hint: 'Dòng/cột trống trong vùng ma trận được bỏ qua.',
  },
});

/** Danh mục mã HMI (M4 §15, P4.7). P4.7 đăng ký đủ 8 mã dùng ở schema/
 * validate/compile/sanitizer của `@vcs/hmi` (§11.2, §11.5, §11.8). */
export const HMI_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'HMI-E001': {
    severity: 'error',
    title: 'JSON màn hình/symbol không hợp lệ',
    hint: 'Sửa JSON theo schema docs/specs/M4-comms-and-hmi-spec.md/§11.1–§11.2 (id, kích thước, khóa lạ bị từ chối).',
  },
  'HMI-E002': {
    severity: 'error',
    title: 'Tag không tồn tại',
    hint: 'Kiểm tra tên tag của button/numeric trong tags.yaml (phân biệt hoa/thường).',
  },
  'HMI-E003': {
    severity: 'error',
    title: 'Symbol không tồn tại',
    hint: 'Kiểm tra tên symbol trong thư viện chuẩn (Phụ lục B) hoặc hmi/symbols/*.json của dự án.',
  },
  'HMI-E004': {
    severity: 'error',
    title: 'Biểu thức lỗi (cú pháp/role/equipment)',
    hint: 'Sửa biểu thức theo docs/specs/M4-comms-and-hmi-spec.md/§11.3 (tập con: không @EQ.obs, không prev/rose/fell/changed/since); $EQ.role phải gán trong equipment.',
  },
  'HMI-E005': {
    severity: 'error',
    title: 'Symbol vi phạm sanitizer',
    hint: 'Bỏ phần tử/thuộc tính cấm khỏi SVG (script, foreignObject, style, on*, href ngoài #id, javascript:/data:) — xem docs/specs/M4-comms-and-hmi-spec.md/§11.8.',
  },
  'HMI-E006': {
    severity: 'error',
    title: 'Trùng widget id',
    hint: 'Mỗi widget id duy nhất trong một màn hình (kể cả widget trong group); đổi id của widget trùng.',
  },
  'HMI-E007': {
    severity: 'error',
    title: 'Yêu cầu HMI workspace/symbol/operator log không hợp lệ',
    hint: 'Sửa yêu cầu: id a-z0-9_- (≤64, không đường dẫn), title/category không rỗng, SVG ≤512 KB qua sanitizer strict; trùng id phải overwrite kèm etag hiện tại; xóa operator log cần confirm + lý do + mốc xóa.',
  },
  'HMI-E008': {
    severity: 'error',
    title: 'Yêu cầu trend/history không hợp lệ',
    hint: 'Sửa yêu cầu trend: pen đúng một tag (bool/số tồn tại) hoặc expr, ≤8 pen, windowMs 30.000–86.400.000, trục fixed min<max; truy vấn history tối đa 8 tag, maxPoints 10–5.000, khoảng from≤to; xóa lịch sử cần confirm + lý do + mốc/retention đã cấu hình.',
  },
  'HMI-E009': {
    severity: 'error',
    title: 'Yêu cầu faceplate không hợp lệ',
    hint: 'Kiểm tra thiết bị/model có template lõi (motor/motor_vfd/valve_onoff/valve_ctrl/analog/pid/group), role MEM hmiStart/hmiStop/hmiAuto/hmiMan/hmiReset/hmiSetpoint đã gán tag M/DB free đúng kiểu trong signals, vai engineer/trainee mới ra lệnh, lệnh nguy hiểm kèm confirm:true.',
  },
  'HMI-W001': {
    severity: 'warning',
    title: 'Widget ngoài khung màn hình',
    hint: 'Kéo widget vào trong khung (x ≥ 0, y ≥ 0, x+w ≤ chiều rộng, y+h ≤ chiều cao màn hình).',
  },
  'HMI-W002': {
    severity: 'warning',
    title: 'Điều khiển gắn với tag không writable',
    hint: 'Tag đích do controller/plant sở hữu nên nút/ô nhập bị vô hiệu; ghi từ HMI chỉ được vào tag free (xem docs/specs/M4-comms-and-hmi-spec.md/§11.6).',
  },
  /** Mã import/export của designer (P4.8, brief: HMI-EXPORT-*). Spec §15
   * không liệt kê các mã này — tier B, ghi docs/open-questions.md/OQ-418:
   * import/export file màn hình/symbol ở client cần mã riêng để báo lỗi
   * đúng chỗ (quá lớn / JSON hỏng / sai schema / lệch id đích). */
  'HMI-EXPORT-001': {
    severity: 'error',
    title: 'File import màn hình/symbol vượt giới hạn 2 MB',
    hint: 'File màn hình/symbol HMI tối đa 2 MB (docs/specs/M4-comms-and-hmi-spec.md/§11.8); chia nhỏ màn hình hoặc bỏ trường thừa.',
  },
  'HMI-EXPORT-002': {
    severity: 'error',
    title: 'File import không phải JSON hợp lệ',
    hint: 'File import phải là JSON hợp lệ do designer/API xuất ra; kiểm tra lại nội dung file.',
  },
  'HMI-EXPORT-003': {
    severity: 'error',
    title: 'File import không đúng schema màn hình/symbol',
    hint: 'Sửa file theo schema docs/specs/M4-comms-and-hmi-spec.md/§11.1–§11.2 (id, kích thước, khóa lạ bị từ chối).',
  },
  'HMI-EXPORT-004': {
    severity: 'error',
    title: 'Id trong file import khác id đích',
    hint: 'File import phải có cùng id với màn hình/symbol đích; đổi id trong file hoặc chọn đích khác.',
  },
});

/** Danh mục mã bridge (giao thức VBP/1 giữa VCS và Bridge Agent, M5 §6.2,
 * P5.1a). BRG-E020/E021/E022 của backend PlcSim đăng ký ở P5.4. */
export const BRG_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'BRG-E001': {
    severity: 'error',
    title: 'Frame VBP/1 hỏng hoặc lệnh không hợp lệ',
    hint: 'Frame phải đúng định dạng VBP/1 (u32 length BE | u8 type | u32 requestId | u8 flags | payload, tối đa 4 MB); lệnh JSON sai schema hoặc auth hello (HMAC) sai → kiểm tra phía Bridge Agent.',
  },
  'BRG-E002': {
    severity: 'error',
    title: 'Lệch phiên bản giao thức VBP/1',
    hint: 'Bridge Agent báo phiên bản giao thức khác VBP/1; cập nhật Bridge Agent hoặc VCS về cùng phiên bản giao thức.',
  },
  'BRG-E010': {
    severity: 'error',
    title: 'Lệnh VBP/1 quá thời gian chờ',
    hint: 'Bridge Agent không trả lời trong thời gian chờ; kiểm tra Bridge Agent còn chạy và instance PLCSIM còn sống.',
  },
  'BRG-E011': {
    severity: 'error',
    title: 'Instance PLCSIM chưa chạy',
    hint: 'Instance chưa power-on/run; gọi instance.power-on / run trước khi gửi lệnh.',
  },
  'BRG-E012': {
    severity: 'error',
    title: 'Instance PLCSIM không tồn tại',
    hint: 'Instance id không có trong registry; tạo instance (instance.create) hoặc kiểm tra id.',
  },
  'BRG-E013': {
    severity: 'error',
    title: 'Tag không tồn tại trong instance',
    hint: 'Tag không có trong tagMap của instance; kiểm tra tên tag hoặc tải lại tag list (tags.update).',
  },
  'BRG-E014': {
    severity: 'error',
    title: 'Kiểu tag không khớp',
    hint: 'Giá trị ghi không khớp kiểu tag (Bool/Int/Real/String); kiểm tra kiểu trong tagMap.',
  },
  'BRG-E015': {
    severity: 'error',
    title: 'Tag list đã cũ (stale)',
    hint: 'Tag list của instance đã thay đổi sau download; gọi tags.update để tải lại trước khi đọc/ghi tag.',
  },
  'BRG-E020': {
    severity: 'error',
    title: 'API PLCSIM không tương thích hoặc thiếu member',
    hint: 'Bridge Agent không nạp/bind được API PLCSIM Advanced (thiếu DLL, sai plcsimApiVersion, chạy bản net8.0 thay vì net48 x64, hoặc member API chưa chứng minh); chạy Bridge Agent với --backend plcsim --probe để xem báo cáo bind và kiểm tra cấu hình.',
  },
  'BRG-E021': {
    severity: 'error',
    title: 'Giấy phép PLCSIM hoặc vượt hạn mức instance',
    hint: 'Runtime PLCSIM Advanced từ chối vì giấy phép/hạn mức instance; thông báo gốc của runtime được giữ nguyên văn trong lỗi — kiểm tra giấy phép và số instance đang chạy.',
  },
  'BRG-E022': {
    severity: 'error',
    title: 'Thiếu quyền Windows cho PLCSIM Advanced',
    hint: 'Tài khoản chạy Bridge Agent cần thuộc nhóm PlcSimUsers (và Siemens TIA Openness khi dùng tia-export); thêm vào nhóm rồi đăng nhập lại.',
  },
  'BRG-E023': {
    severity: 'error',
    title: 'Tag list PLCSIM rỗng sau khi chờ UpdateTagList',
    hint: 'UpdateTagList của PLCSIM Advanced bất đồng bộ; Bridge Agent đã chờ hết thời gian cấu hình mà tag list vẫn rỗng — kiểm tra chương trình đã download vào instance chưa, CPU có đang RUN không, rồi gọi tags.update lại.',
  },
});

/** Danh mục mã PLCSIM adapter (M5 §6, P5.2). */
export const PSA_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'PSA-E003': {
    severity: 'error',
    title: 'Tag I/Q vượt khỏi ảnh I/O',
    hint: 'Địa chỉ tuyệt đối của tag nằm ngoài inputBytes/outputBytes đã khai báo (hoặc ngoài kích thước vùng nhớ PLCSIM báo qua io.layout); tăng inputBytes/outputBytes hoặc sửa địa chỉ tag.',
  },
  'PSA-W010': {
    severity: 'warning',
    title: 'Tag M/DB không có trong tag list của PLCSIM',
    hint: 'Tag M/DB không tồn tại trong tag list của instance; tag đọc/ghi qua symbolic sẽ báo quality bad. Kiểm tra tên tag hoặc tải lại chương trình rồi gọi tags.update.',
  },
  'PSA-W030': {
    severity: 'warning',
    title: 'Trôi thời gian ở chế độ scaled',
    hint: 'Chênh lệch giữa virtualTime của PLCSIM và simTime vượt 200 ms; kiểm tra tải CPU hoặc giảm hệ số scale.',
  },
  'PSA-W031': {
    severity: 'warning',
    title: 'Chu kỳ PLC vượt quá plcScanMs ở chế độ lockstep',
    hint: 'virtualTime tăng nhiều hơn plcScanMs trong một chu kỳ (chương trình nặng hơn chu kỳ ghi đè); adapter không tự bù — xem thống kê kèm theo.',
  },
  'PSA-I010': {
    severity: 'info',
    title: 'Đã tải lại tag list sau download',
    hint: 'Adapter nhận event tagListUpdated hoặc trạng thái Stop→Run nên đã gọi tags.update và xóa cache introspection.',
  },
});

/** Danh mục mã S7 (M5 §15, P5.5). */
export const S7_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'S7-E010': {
    severity: 'error',
    title: "Tag sym: không hỗ trợ qua S7 classic",
    hint: "S7 classic chỉ đọc/ghi theo địa chỉ tuyệt đối; đổi tag sang địa chỉ tuyệt đối (%I/%Q/%M/DBx.DB...) trong tags.yaml, hoặc chờ P5.7 (SimaticML importer) để dùng tên symbolic.",
  },
  'S7-E011': {
    severity: 'error',
    title: 'CPU từ chối kết nối S7 (PUT/GET chưa bật)',
    hint: 'Bật PUT/GET trong TIA Portal (CPU → Protection & Security → Connection mechanisms → Permit access with PUT/GET communication from remote partner), kiểm tra rack/slot, và tắt optimized block access cho DB cần đọc/ghi (hoặc dùng DB chuẩn).',
  },
  'S7-W020': {
    severity: 'warning',
    title: 'Ghi input I trên CPU thật (không phải PLCSIM)',
    hint: 'Ghi I chỉ có nghĩa khi CPU là PLCSIM (writeInputsTo: image); trên CPU thật, chuyển ghi sang DB bằng writeInputsTo: db:<n> trong mapping file, hoặc ghi tag M/DB thay cho I.',
  },
});

/** Danh mục mã TIA export (M5 §8/§15, P5.6). TIA-E010 do exporter
 * phát khi phát hiện TIA đang online (probe IsOnline chưa chứng minh
 * — docs/facts/simaticml-v21.md/O-001, tài liệu bắt buộc Offline thủ
 * công); TIA-W010 khi một đối tượng bị bỏ qua (know-how protected
 * hoặc Export ném lỗi) và ghi vào manifest skipped[]. */
export const TIA_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'TIA-E010': {
    severity: 'error',
    title: 'TIA đang online, không xuất được',
    hint: 'Chuyển TIA Portal sang Offline (ngắt kết nối online với PLC/PLCSIM) rồi chạy lại vcs-tia-export; exporter chỉ đọc và không bao giờ xuất khi đang online.',
  },
  'TIA-W010': {
    severity: 'warning',
    title: 'Đối tượng bị bỏ qua khi xuất (know-how protected / không xuất được)',
    hint: 'Block/UDT/bảng tag bị bỏ qua và ghi vào manifest.json skipped[] kèm lý do nguyên văn; exporter không bao giờ cố vượt bảo vệ know-how. Nếu không phải block protected, gửi log [BIND]/[WARN] kèm manifest để kiểm tra.',
  },
});

/** Danh mục mã version (docs/specs/version-framework-spec.md/§8, P5.1b).
 * Mã chốt 2026-12-05 (docs/open-questions.md/OQ-424 ĐÃ ĐÓNG, owner
 * "Duyệt spec + chốt VER-* theo đề xuất"). VER-E001/E002 do VersionSelector
 * phát (P5.1b); VER-W001 do importer phát khi gặp file mới hơn version đã
 * biết (P5.7/P5.8) — đăng ký trước theo docs/AMENDMENTS.md/D6. */
export const VER_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'VER-E001': {
    severity: 'error',
    title: 'Version yêu cầu không có adapter / không được hỗ trợ',
    hint: 'Đặt tiaVersion thành một version có sẵn trong docs/compat-matrix.md (19 hoặc 21), hoặc thêm adapter cho version mới theo docs/specs/version-framework-spec.md/§9 (thêm hàng matrix + adapter + đo T-002/T-003).',
  },
  'VER-E002': {
    severity: 'error',
    title: 'Mismatch version giữa các thành phần',
    hint: 'Đổi các thành phần về cùng một version theo docs/compat-matrix.md (vd TIA V21 đi với PLCSIM V8.0; exporter V21 đi với TIA V21); không tự sửa cấu hình cho khớp runtime.',
  },
  'VER-W001': {
    severity: 'warning',
    title: 'Version mới hơn version đã biết',
    hint: 'Importer thử đọc version-tolerant; kết quả có thể thiếu phần tử mới của version đó. Cập nhật registry (docs/compat-matrix.yaml) + đo T-002/T-003 nhánh version mới khi có thể.',
  },
});

/** Danh mục mã SimaticML importer (M5 §9, P5.7 mode `symbols` + P5.8 mode `logic`).
 * SML-U001/U002/U010 là mã "chưa hỗ trợ" (M5 §9.1/§9.6): symbols vẫn
 * import được (interface không phụ thuộc ngôn ngữ logic — OQ-440),
 * chỉ logic/block-type/datatype đó bị bỏ hoặc làm stub theo
 * `--on-unsupported`. Ở mode `logic`, U001/U002/U010 bỏ CẢ BLOCK
 * (không có interface để import riêng — OQ-440 bổ sung P5.8).
 * SML-E010 là lỗi cấu trúc mạng FlgNet (P5.8); SML-U003 là lệnh
 * (Part/Call) chưa hỗ trợ trong logic (P5.8). */
export const SML_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'SML-W001': {
    severity: 'warning',
    title: 'Phần tử/thuộc tính SimaticML không nhận diện được',
    hint: 'Importer bỏ qua phần tử đó (không đoán cấu trúc — VF-§6.1/§6.4). Kiểm tra version file (Engineering version) và mẫu thật ở docs/facts/simaticml-v21.md; nếu là phần tử mới của TIA, ghi open-question để bổ sung parser.',
  },
  'SML-W020': {
    severity: 'warning',
    title: 'Xung đột tag khi import/merge',
    hint: 'Importer không tự sửa xung đột: tag I/O list (hoặc tag manual / tag đã có) được giữ, tag import bị loại và ghi vào Compatibility Report. Đổi tên hoặc địa chỉ ở phía TIA / I/O list rồi import lại.',
  },
  'SML-E010': {
    severity: 'error',
    title: 'Mạng FlgNet không hợp lệ',
    hint: 'Mạng LAD/FBD có cấu trúc không hạ được thành IR: chu trình trong đồ thị pin, pin bắt buộc chưa nối, wire có nhiều nguồn, hoặc instance DB của hộp/call thiếu. Sửa mạng trong TIA (xóa chu trình, nối đủ pin, khai instance DB) rồi export lại.',
  },
  'SML-E020': {
    severity: 'error',
    title: 'Trùng tên block trong đợt import',
    hint: 'Hai block khác file có cùng tên (không phân biệt hoa/thường); chỉ block đầu tiên được giữ. Đổi tên block trong TIA rồi export lại.',
  },
  'SML-U001': {
    severity: 'warning',
    title: 'Ngôn ngữ lập trình chưa hỗ trợ',
    hint: 'Chỉ SCL/ST, LAD, FBD (và DB) được hỗ trợ; ST được coi như SCL. Ở symbols mode, symbols (interface) vẫn import được, logic của block để P5.8. Ở logic mode, block bị bỏ theo --on-unsupported. Đổi ngôn ngữ block trong TIA hoặc chờ phiên bản sau.',
  },
  'SML-U002': {
    severity: 'warning',
    title: 'Loại block chưa hỗ trợ',
    hint: 'Loại block này chưa có trong danh mục (M5 §9.4). Ở symbols mode block bị bỏ qua; ở logic mode block bị bỏ theo --on-unsupported. Ghi open-question nếu cần hỗ trợ loại block này.',
  },
  'SML-U003': {
    severity: 'warning',
    title: 'Lệnh chưa hỗ trợ trong logic',
    hint: 'Part (hộp/lệnh LAD/FBD) hoặc Call trong mạng FlgNet, hoặc lời gọi trong SCL, chưa có trong bảng lệnh P5.8 (M1 §3 + §5.1 BoxFn + std lib — xem docs/open-questions.md/OQ-445). Với --on-unsupported skip: bỏ block; stub: thay bằng callSys __SML_UNSUPPORTED__ (phát RuntimeFault SYS_UNSUPPORTED mỗi scan, output bool = false, Coil không ghi); fail: dừng import.',
  },
  'SML-U010': {
    severity: 'warning',
    title: 'Kiểu dữ liệu chưa hỗ trợ',
    hint: 'Kiểu (String/Variant/DTL/…) chưa hỗ trợ ở P5.7 — xem M5 §9.4. Với --on-unsupported skip/stub, DB chuẩn chứa member này bị bỏ cả DB (offset sau member đó không tính được); DB optimized + stub chỉ bỏ member đó; fail dừng import. Ở logic mode, block chứa kiểu này bị bỏ cả block.',
  },
});

/** Danh mục mã store M6 (docs/specs/M6-webapp-spec.md/§17, P6.0.2):
 * DB/artifact của RunStore + ArtifactStore (docs/STATE.md/§43 Q1/Q2). */
export const STO_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'STO-E001': {
    severity: 'error',
    title: 'Migration DB không an toàn (checksum lệch / DB mới hơn code)',
    hint: 'Không sửa tay .vcs/vcs.db hay schema_migrations. Nâng cấp VCS lên bản hiểu schema này, hoặc khôi phục DB từ .vcs/backup/ rồi chạy lại; migration là forward-only.',
  },
  'STO-E002': {
    severity: 'error',
    title: 'Vi phạm bất biến chỉ-thêm (append-only)',
    hint: 'Kết quả FAT/chữ ký/baseline đã khóa/audit/punch history không sửa/xóa được. Tạo bản ghi mới với supersedes_id trỏ bản cũ (hoặc deviation/waiver) thay vì UPDATE/DELETE.',
  },
  'STO-E003': {
    severity: 'error',
    title: 'Artifact thiếu hoặc hash không khớp',
    hint: 'File trong .vcs/artifacts/ bị thiếu/hỏng/sửa tay. Khôi phục từ gói FAT/gói dự án hoặc chạy lại job sinh artifact; không sửa tay file artifact.',
  },
  'STO-E004': {
    severity: 'error',
    title: 'Không mở/ghi được store của dự án',
    hint: 'Kiểm tra quyền ghi thư mục .vcs/ của dự án và dung lượng đĩa; đóng tiến trình VCS khác đang giữ DB rồi chạy lại.',
  },
  'STO-W001': {
    severity: 'warning',
    title: 'Dự án nằm trên ổ mạng — SQLite/WAL có thể không an toàn',
    hint: 'Chuyển dự án về ổ đĩa local của máy chạy server; ổ mạng (vd Z:) có thể làm hỏng WAL/khóa file của SQLite.',
  },
});

/** Danh mục mã job M6 (docs/specs/M6-webapp-spec.md/§3.2, §16, P6.0.2). */
export const JOB_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'JOB-E001': {
    severity: 'error',
    title: 'Job không tồn tại hoặc không ở trạng thái cho phép thao tác',
    hint: 'Làm mới danh sách job (GET /api/v1/jobs) và kiểm tra trạng thái; chỉ job queued/running mới hủy được.',
  },
  'JOB-E002': {
    severity: 'error',
    title: 'Job bị ngắt do server khởi động lại',
    hint: 'Job đang chạy khi server dừng nên bị đánh dấu error, không tự chạy lại. Kiểm tra log artifact rồi chạy lại job nếu cần.',
  },
  'JOB-E003': {
    severity: 'error',
    title: 'Job chạy thất bại',
    hint: 'Xem log đầy đủ của job (log artifact) để biết nguyên nhân gốc; sửa đầu vào rồi chạy lại.',
  },
});

/** Danh mục mã auth roles-lite M6 (docs/specs/M6-webapp-spec.md/§3.4,
 * P6.0.2 Q3). Không phải xác thực doanh nghiệp. */
export const AUTH_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'AUTH-E001': {
    severity: 'error',
    title: 'Chưa xác thực hoặc token vai trò không hợp lệ',
    hint: 'Gửi Bearer token vai trò (vcs_<role>_…) hợp lệ, hoặc kết nối từ localhost. Token tạo ở workspace.yaml (chỉ lưu băm scrypt).',
  },
  'AUTH-E002': {
    severity: 'error',
    title: 'Vai trò hiện tại không có quyền cho thao tác này',
    hint: 'Đăng nhập bằng vai trò có quyền theo ma trận docs/specs/M6-webapp-spec.md/§3.4 (vd sửa định nghĩa cần engineer).',
  },
  'AUTH-E003': {
    severity: 'error',
    title: 'Bind ngoài loopback nhưng chưa cấu hình token vai trò nào',
    hint: 'Cấu hình ít nhất một token vai trò trong workspace.yaml (auth.tokens) trước khi bind ngoài 127.0.0.1, hoặc bind lại localhost.',
  },
  'AUTH-E004': {
    severity: 'error',
    title: 'workspace.yaml (cấu hình token) không hợp lệ',
    hint: 'Sửa workspace.yaml theo schema: schemaVersion 1, auth.tokens.<role> là băm scrypt$N$r$p$salt$hash — không dán token thô vào file.',
  },
  'AUTH-W001': {
    severity: 'warning',
    title: 'VCS_ADMIN_TOKEN đã deprecated — ánh xạ sang vai engineer',
    hint: 'Chuyển sang token vai trò trong workspace.yaml (auth.tokens.engineer); VCS_ADMIN_TOKEN sẽ bị bỏ ở bản sau.',
  },
});

/** Danh mục mã webapp/API M6 (docs/specs/M6-webapp-spec.md/§14, §17). */
export const WA_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'WA-E001': {
    severity: 'error',
    title: 'Yêu cầu API/WS v2 không hợp lệ',
    hint: 'Gửi đúng schema dùng chung @vcs/schemas (api/protocol-v2): kiểm tra trường bắt buộc, kiểu và giới hạn kích thước.',
  },
  'WA-E002': {
    severity: 'error',
    title: 'Lệnh/topic WS v2 không được hỗ trợ',
    hint: 'Chỉ dùng cmd/topic đã khai trong protocol v2 của bản này; fat/run/training/alarms/history đến ở phase sau.',
  },
  'WA-W001': {
    severity: 'warning',
    title: 'Resync vượt buffer — server gửi snapshot thay vì phát lại',
    hint: 'Client thay trạng thái topic bằng snapshot nhận được và tiếp tục từ seq của snapshot.',
  },
});

/** Danh mục mã dự án/file M6 (FileService, docs/specs/M6-webapp-spec.md/§3.2). */
export const PJ_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'PJ-E001': {
    severity: 'error',
    title: 'Đường dẫn file ngoài whitelist hoặc thoát gốc dự án',
    hint: 'Chỉ thao tác file trong whitelist dự án (tags/, plant/, plc/, tests/, fat/, hmi/, twin/, sequences/, alarms/, training/, io/, comms/, sources/, scenarios/, vcs.project.yaml); không dùng .., đường tuyệt đối, ổ đĩa, symlink thoát gốc hay .vcs/.',
  },
  'PJ-E002': {
    severity: 'error',
    title: 'Etag không khớp (file đã đổi từ lần đọc)',
    hint: 'Đọc lại file để lấy etag mới, hợp nhất thay đổi rồi ghi lại với If-Match là etag mới (412).',
  },
  'PJ-E003': {
    severity: 'error',
    title: 'File vượt giới hạn kích thước',
    hint: 'Giới hạn mặc định 5 MB text / 50 MB binary trong io/; chia nhỏ file hoặc đặt file lớn ngoài dự án rồi tham chiếu.',
  },
  'PJ-E004': {
    severity: 'error',
    title: 'File/thư mục dự án không tồn tại',
    hint: 'Kiểm tra lại đường dẫn tương đối gốc dự án; làm mới danh sách file (GET /api/v1/files).',
  },
  'PJ-E005': {
    severity: 'error',
    title: 'Chưa mở dự án nào trong workspace',
    hint: 'Mở một dự án trước (POST /api/v1/workspace/projects/:id/open) hoặc serve trực tiếp thư mục dự án; route dự án trả 409 khi chưa mở.',
  },
  'PJ-E006': {
    severity: 'error',
    title: 'Id dự án không hợp lệ hoặc thoát khỏi gốc workspace',
    hint: 'Id là tên thư mục một cấp (chữ/số/./_/- , không .., không đường tuyệt đối/ổ đĩa); symlink thoát gốc workspace bị từ chối.',
  },
  'PJ-E007': {
    severity: 'error',
    title: 'Dự án đã lưu trữ hoặc đang mở nên không thao tác được',
    hint: 'Bỏ lưu trữ trước khi mở (POST .../unarchive); dự án đang mở phải đóng trước khi lưu trữ.',
  },
  'PJ-E008': {
    severity: 'error',
    title: 'Thao tác workspace không dùng được khi serve một dự án trực tiếp',
    hint: 'Serve thư mục workspace (thư mục cha chứa các dự án) để tạo/nhân bản/lưu trữ; serve project chỉ mở đúng dự án đó.',
  },
  'PJ-E009': {
    severity: 'error',
    title: 'workspace.yaml không hợp lệ (chỉ mục dự án)',
    hint: 'Sửa workspace.yaml theo schema: schemaVersion 1, projects.<id>.{pinned,archived,lastOpenedAt}, lastOpenedProjectId; không xóa auth.tokens.',
  },
  'PJ-E010': {
    severity: 'error',
    title: 'Dự án đích đã tồn tại — không ghi đè',
    hint: 'Chọn id khác cho dự án tạo/nhân bản; thao tác tạo không bao giờ ghi đè thư mục đã có.',
  },
  'PJ-E011': {
    severity: 'error',
    title: 'Dự án đang đóng/chuyển — yêu cầu mới bị từ chối',
    hint: 'Chờ chuyển dự án xong rồi thử lại; job/lệnh WS mới không nhận trong lúc đóng để không ghi nhầm dự án.',
  },
  'PJ-W001': {
    severity: 'warning',
    title: 'Đóng dự án quá trần chờ (job/adapter không dừng)',
    hint: 'Job/adapter phớt lờ tín hiệu hủy đã bị đánh dấu lỗi và việc đóng vẫn tiếp tục; kiểm tra log job/adapter rồi mở lại dự án nếu cần.',
  },
  'PJ-E012': {
    severity: 'error',
    title: 'Gói dự án zip không hợp lệ hoặc thiếu manifest',
    hint: 'Chỉ nhập gói do VCS xuất (có vcs-package.json schemaVersion 1, kind project ở gốc zip và vcs.project.yaml hợp lệ); xuất lại gói từ dự án nguồn rồi nhập lại.',
  },
  'PJ-E013': {
    severity: 'error',
    title: 'Nội dung gói dự án lệch manifest (hash/size/danh sách file)',
    hint: 'Gói đã bị sửa/hỏng sau khi xuất. Không sửa tay manifest để cho qua; xuất lại gói từ dự án nguồn và kiểm tra kênh truyền file.',
  },
  'PJ-E014': {
    severity: 'error',
    title: 'Entry zip nguy hiểm (zip-slip/symlink/hardlink/đường tuyệt đối)',
    hint: 'Gói chứa đường dẫn thoát thư mục đích hoặc liên kết file. Từ chối toàn bộ gói; chỉ nhập gói VCS xuất từ nguồn tin cậy.',
  },
  'PJ-E015': {
    severity: 'error',
    title: 'Gói dự án vượt giới hạn kích thước/số entry/tỉ lệ nén',
    hint: 'Giới hạn: zip ≤512 MB, giải nén ≤2 GB, ≤20000 entry, tỉ lệ nén trần chống zip-bomb. Chia nhỏ dự án hoặc loại artifact lớn rồi xuất lại.',
  },
  'PJ-E016': {
    severity: 'error',
    title: 'Zip dùng mã hóa hoặc phương pháp nén không hỗ trợ',
    hint: 'Chỉ hỗ trợ entry không mã hóa, nén store/deflate. Xuất lại gói bằng VCS (không đặt mật khẩu zip).',
  },
  'PJ-E017': {
    severity: 'error',
    title: 'Xóa cứng dự án không đủ điều kiện',
    hint: 'Chỉ engineer xóa được dự án đã lưu trữ, không đang mở, và phải gõ đúng id xác nhận. Lưu trữ dự án trước, đóng dự án, xuất zip dự phòng rồi thử lại.',
  },
  'PJ-E018': {
    severity: 'error',
    title: 'Mẫu dự án không tồn tại hoặc không sao chép được',
    hint: 'Mẫu hợp lệ: hello-tags, motor-interlock, crusher-sequence (thư mục examples/ cạnh bản cài hoặc VCS_EXAMPLES_DIR). Kiểm tra bản cài rồi tạo lại.',
  },
  'PJ-W002': {
    severity: 'warning',
    title: 'Xuất gói dự án đã loại trừ file bí mật/không được đóng gói',
    hint: 'File *.env*, *token*, *secret*, khóa *.pem/*.key, .git/, node_modules/, fixtures-real/ và workspace.yaml không bao giờ vào gói; chuyển bí mật qua kênh riêng nếu cần.',
  },
});

/** Danh mục mã reference graph/rename M6 (docs/specs/M6-webapp-spec.md/§7.4, §17; P6.1.1). */
export const REF_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'REF-E001': {
    severity: 'error',
    title: 'Tham chiếu treo trong reference graph',
    hint: 'Khai báo entity đích (tag/equipment/controller/screen/test) hoặc sửa tham chiếu tại file:dòng đã báo.',
  },
  'REF-E002': {
    severity: 'error',
    title: 'Rename tag thuộc nguồn I/O list bị chặn',
    hint: 'Đổi tên trong I/O list rồi import lại, hoặc xác nhận tường minh confirmIoSource để rename tại chỗ và ghi nhận lệch nguồn.',
  },
  'REF-E003': {
    severity: 'error',
    title: 'Tên mới khi rename không hợp lệ, đã tồn tại hoặc entity có định nghĩa trùng',
    hint: 'Chọn tên đúng quy ước của loại entity và chưa được dùng; xóa/đổi tên định nghĩa trùng trước khi rename.',
  },
  'REF-E004': {
    severity: 'error',
    title: 'Không tìm thấy entity trong reference graph',
    hint: 'Kiểm tra lại kind/id; xem danh sách entity ở GET /api/v1/data/refs.',
  },
  'REF-E005': {
    severity: 'error',
    title: 'Undo rename không khả dụng hoặc xung đột',
    hint: 'Undo chỉ trong phiên và chỉ khi file còn nguyên trạng thái sau rename; đọc lại file, hợp nhất thay đổi rồi sửa tay nếu cần.',
  },
  'REF-E006': {
    severity: 'error',
    title: 'Rename chạm file sinh tự động',
    hint: 'Rename ở nguồn (bindings/C&E/template/sequence) rồi sinh lại bằng wizard Sinh test hoặc vcs verify generate; không sửa tay tests/generated/**.',
  },
  'REF-W001': {
    severity: 'warning',
    title: 'Symbol PLC không khớp tag/block đã biết (không chắc chắn)',
    hint: 'Kiểm tra symbol trong TIA/PLCSIM; nếu là tag thì khai báo trong tags/, nếu là DB/FB thì định nghĩa block trong plc/.',
  },
  'REF-W002': {
    severity: 'warning',
    title: 'Vị trí tham chiếu không sửa tự động được khi rename',
    hint: 'Viết lại scalar dạng plain/quoted một dòng rồi rename lại, hoặc sửa tay vị trí đã báo sau rename.',
  },
  'REF-W003': {
    severity: 'warning',
    title: 'Graph bỏ qua định nghĩa trùng hoặc file không parse được',
    hint: 'Xóa/đổi tên định nghĩa trùng, hoặc sửa cú pháp YAML/JSON của file đã báo.',
  },
  'REF-W004': {
    severity: 'warning',
    title: 'Rename tag có địa chỉ/nguồn I/O list — nguy cơ lệch nguồn ngoài',
    hint: 'Cập nhật I/O list/SCADA/tài liệu ngoài nếu tên tag là hợp đồng giao tiếp.',
  },
});

/** Danh mục mã sổ nguồn/importers M6 (docs/specs/M6-webapp-spec.md/§7.1, P6.1.2). */
export const SRC_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'SRC-E001': {
    severity: 'error',
    title: 'File nguồn trong sổ không tồn tại',
    hint: 'Khôi phục file tại path đã ghi trong sources/sources.yaml hoặc xóa mục sổ (dữ liệu đã import không tự xóa).',
  },
  'SRC-E002': {
    severity: 'error',
    title: 'Hash file nguồn đã đổi giữa preview và commit',
    hint: 'Preview lại để xem diff mới rồi commit; không ghi đè bằng diff cũ.',
  },
  'SRC-E003': {
    severity: 'error',
    title: 'Sổ nguồn không hợp lệ, trùng id hoặc không tìm thấy nguồn',
    hint: 'Sửa sources/sources.yaml theo schema v1; id nguồn là slug duy nhất.',
  },
  'SRC-E004': {
    severity: 'error',
    title: 'Header file không khớp profile mapping đã lưu',
    hint: 'Mapping lại cột trong wizard rồi lưu profile mới; profile cũ không được dùng lén.',
  },
  'SRC-E005': {
    severity: 'error',
    title: 'File nguồn vượt giới hạn 50MB',
    hint: 'Chia nhỏ file nguồn hoặc xuất lại phạm vi hẹp hơn rồi thêm lại.',
  },
  'SRC-E006': {
    severity: 'error',
    title: 'Loại nguồn hoặc định dạng file không hỗ trợ',
    hint: 'Dùng kind io-list/ce-matrix/tia-export/motor-list/instrument-list/scada-tags với file csv/xlsx (tia-export: xml).',
  },
  'SRC-E007': {
    severity: 'error',
    title: 'Import bị chặn bởi chẩn đoán lỗi',
    hint: 'Sửa các chẩn đoán lỗi trong preview rồi commit lại; chưa file đích nào bị ghi.',
  },
  'SRC-W001': {
    severity: 'warning',
    title: 'Giá trị sửa tay được giữ, không ghi đè khi import',
    hint: 'Tick tường minh từng giá trị trong preview nếu muốn ghi đè giá trị sửa tay.',
  },
  'SRC-W002': {
    severity: 'warning',
    title: 'Định dạng SCADA chưa kiểm chứng với mẫu thật WinCC/Ignition',
    hint: 'X-012 chưa có mẫu thật: kiểm mapping từng cột; không coi profile gợi ý là mặc định hãng.',
  },
  'SRC-W003': {
    severity: 'warning',
    title: 'Nguồn legacy gợi ý đăng ký chưa có hash quá khứ',
    hint: 'Đăng ký một bấm sẽ băm file hiện tại; VCS không bịa hash/lần import trong quá khứ.',
  },
  'SRC-W004': {
    severity: 'warning',
    title: 'Nguồn đã stale (hash hiện tại khác lần import gần nhất)',
    hint: 'Preview diff/tác động rồi re-import, hoặc giữ nguyên và ghi nhận lệch nguồn.',
  },
});

/** Danh mục mã nhất quán A/B/C M6 (docs/specs/M6-webapp-spec.md/§7.3, P6.1.3). */
export const CON_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'CON-E001': {
    severity: 'error',
    title: 'Thực thể thiếu ở một tập A/B/C (hiện diện chéo)',
    hint: 'Bổ sung thực thể vào tập còn thiếu (I/O list/PLC/SCADA) hoặc xóa khỏi tập thừa; công cụ không tự sửa nguồn ngoài.',
  },
  'CON-E002': {
    severity: 'error',
    title: 'Địa chỉ khác nhau giữa các tập A/B/C',
    hint: 'Thống nhất địa chỉ tuyệt đối ở I/O list, chương trình PLC và SCADA rồi import lại nguồn đã sửa.',
  },
  'CON-E003': {
    severity: 'error',
    title: 'Kiểu khác độ rộng giữa các tập A/B/C',
    hint: 'Thống nhất kiểu/độ rộng (vd Int 16-bit với DInt 32-bit là lỗi) ở các nguồn rồi import lại.',
  },
  'CON-E004': {
    severity: 'error',
    title: 'Trùng khóa khớp chuẩn hóa trong một tập (kể cả trùng tên giữa các nguồn SCADA)',
    hint: 'Đổi tên một trong các thực thể trùng khóa (khóa: trim, gộp khoảng trắng, không phân biệt hoa/thường).',
  },
  'CON-E005': {
    severity: 'error',
    title: 'Range kỹ thuật đảo (engMin > engMax)',
    hint: 'Sửa engMin/engMax cho engMin ≤ engMax ở nguồn đã báo rồi import lại.',
  },
  'CON-W001': {
    severity: 'warning',
    title: 'Kiểu cùng độ rộng nhưng khác dấu/loại (vd Int với Word)',
    hint: 'Kiểm tra diễn giải dấu: cùng 16-bit nhưng Int có dấu, Word không dấu — thống nhất nếu không chủ đích.',
  },
  'CON-W002': {
    severity: 'warning',
    title: 'Đơn vị kỹ thuật lệch giữa các tập (không tự quy đổi)',
    hint: 'Thống nhất đơn vị (alias tường minh degC→°C, m3/h→m³/h; kPa khác bar, không tự quy đổi).',
  },
  'CON-W003': {
    severity: 'warning',
    title: 'Range kỹ thuật lệch hoặc thiếu range khi đối chiếu A/C',
    hint: 'Thống nhất engMin/engMax giữa I/O list và SCADA (dung sai 1e-9), hoặc bổ sung range còn thiếu.',
  },
  'CON-W004': {
    severity: 'warning',
    title: 'Mô tả lệch (độ giống Jaccard < 0,5 sau bỏ dấu)',
    hint: 'Kiểm tra hai mô tả có cùng một tín hiệu không; thống nhất mô tả ở các nguồn.',
  },
  'CON-W005': {
    severity: 'warning',
    title: 'Thiếu địa chỉ/kiểu, địa chỉ symbolic hoặc kiểu/địa chỉ lạ — không so được',
    hint: 'Bổ sung địa chỉ/kiểu chuẩn; địa chỉ sym: (DB optimized) không so địa chỉ tuyệt đối được.',
  },
  'CON-W006': {
    severity: 'warning',
    title: 'Tín hiệu chưa gán thiết bị hoặc thiết bị không có tín hiệu',
    hint: 'Gán equipment cho tag trong tags.yaml/signals, hoặc bổ sung tín hiệu cho thiết bị trong equipment.yaml.',
  },
});

/** Danh mục mã topology thiết bị M6 (docs/specs/M6-webapp-spec.md/§7.2, P6.1.4). */
export const TOP_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'TOP-E001': {
    severity: 'error',
    title: 'Node/cạnh topology trỏ tới thiết bị hoặc node không tồn tại',
    hint: 'Khai báo thiết bị trong plant/equipment.yaml, thêm node cho đầu cạnh, hoặc xóa node/cạnh mồ côi trong plant/topology.yaml.',
  },
  'TOP-E002': {
    severity: 'error',
    title: 'Cạnh topology trùng (cùng from/to/kind/viaTag)',
    hint: 'Xóa cạnh trùng; cạnh signal song song phải khác viaTag mới phân biệt được.',
  },
  'TOP-E003': {
    severity: 'error',
    title: 'Cạnh topology tự nối thiết bị với chính nó',
    hint: 'Xóa cạnh tự nối; khóa liên động nội bộ thiết bị khai ở C&E/bindings, không ở topology.',
  },
  'TOP-E004': {
    severity: 'error',
    title: 'Node thiết bị hoặc id cạnh topology bị trùng',
    hint: 'Mỗi thiết bị một node, mỗi cạnh một id duy nhất trong plant/topology.yaml.',
  },
  'TOP-E005': {
    severity: 'error',
    title: 'plant/topology.yaml không parse được hoặc sai schema v1',
    hint: 'Sửa YAML theo schema v1: schemaVersion 1, nodes[].equipment, edges[].id/from/to/kind (material|signal|interlock).',
  },
  'TOP-E006': {
    severity: 'error',
    title: 'viaTag của cạnh topology không tồn tại trong tags.yaml',
    hint: 'Khai báo tag trong tags.yaml hoặc sửa/xóa viaTag của cạnh.',
  },
  'TOP-W001': {
    severity: 'warning',
    title: 'Chu trình dòng vật liệu (material) trong topology',
    hint: 'Dòng vật liệu vòng tròn thường là lỗi hướng cạnh — kiểm tra chiều from→to; lưu vẫn được, design review (P6.1.5) sẽ xét tiếp.',
  },
  'TOP-W002': {
    severity: 'warning',
    title: 'Thiết bị chưa có node trong topology',
    hint: 'Thêm node cho thiết bị vào plant/topology.yaml, hoặc ghi nhận thiết bị ngoài phạm vi topology.',
  },
  'TOP-W003': {
    severity: 'warning',
    title: 'Chu trình khóa liên động (interlock) trong topology',
    hint: 'Khóa lẫn nhau có thể chủ đích; kiểm tra không khóa chết khi khởi động (design review DR-006 ở P6.1.5).',
  },
});

/** Danh mục mã design review C&E/sequence M6 (docs/specs/M6-webapp-spec.md/§7.5, P6.1.5). */
export const DR_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'DR-001': {
    severity: 'warning',
    title: 'Cause không có effect nào trong ma trận C&E',
    hint: 'Thêm cell effect cho cause, hoặc xóa cause thừa khỏi ma trận C&E rồi import lại.',
  },
  'DR-002': {
    severity: 'warning',
    title: 'Effect không có cause nào tham chiếu trong ma trận C&E',
    hint: 'Thêm cause/cell kích hoạt effect, hoặc xóa cột effect thừa khỏi ma trận C&E.',
  },
  'DR-003': {
    severity: 'warning',
    title: 'Thiết bị chỉ bị dừng bởi E-stop (thiếu bảo vệ riêng)',
    hint: 'Bổ sung cause bảo vệ riêng cho thiết bị (quá tải, pull-cord, zero-speed…) ngoài E-stop.',
  },
  'DR-004': {
    severity: 'error',
    title: 'Mâu thuẫn C&E: một cause vừa dừng vừa khởi động cùng thiết bị',
    hint: 'Tách cause hoặc sửa cell: cùng một điều kiện không được vừa start vừa stop/trip một thiết bị.',
  },
  'DR-005': {
    severity: 'warning',
    title: 'Trip lan truyền sai hướng so với topology (dừng hạ nguồn thay vì thượng nguồn)',
    hint: 'Trip thiết bị phải dừng thượng nguồn cấp liệu; kiểm tra cell C&E và chiều cạnh material trong topology.',
  },
  'DR-006': {
    severity: 'error',
    title: 'Chu trình trip/khóa lẫn nhau giữa các thiết bị',
    hint: 'Phá chu trình khóa: một thiết bị trong vòng phải khởi động được độc lập, hoặc ghi nhận chấp nhận rủi ro kèm lý do.',
  },
  'DR-007': {
    severity: 'warning',
    title: 'Thiết bị có start nhưng thiếu permissive/inhibit',
    hint: 'Bổ sung effect inhibit/permissive cho thiết bị trước khi cho phép start.',
  },
  'DR-008': {
    severity: 'warning',
    title: 'Thiếu đường reset cho lỗi chốt (trip không có reset trong C&E)',
    hint: 'Bổ sung effect/cell reset cho thiết bị bị trip chốt trong ma trận C&E, hoặc chấp nhận rủi ro kèm lý do.',
  },
  'DR-009': {
    severity: 'warning',
    title: 'Delay C&E bất thường (rất lớn hoặc 0 so với nhóm)',
    hint: 'Kiểm tra đơn vị delay trong ma trận (giây/ms) và so với các cell cùng nhóm trước khi chốt.',
  },
  'DR-010': {
    severity: 'warning',
    title: 'Sequence tham chiếu thiết bị không có trong C&E',
    hint: 'Bổ sung thiết bị vào ma trận C&E hoặc sửa sequence trong sequences/*.yaml.',
  },
  'DR-011': {
    severity: 'warning',
    title: 'Thứ tự start/stop của sequence vi phạm topology',
    hint: 'Start ngược dòng vật liệu (hạ nguồn trước), stop xuôi dòng (thượng nguồn trước); sửa thứ tự trong sequences/*.yaml.',
  },
  'DR-012': {
    severity: 'error',
    title: 'Cause tham chiếu tag không tồn tại hoặc chưa gán tag',
    hint: 'Gán tag cho cause và khai báo tag trong tags.yaml, hoặc sửa tên tag trong ma trận C&E.',
  },
});

/** Danh mục mã record/replay M6 (docs/specs/M6-webapp-spec.md/§8.3, P6.2.1). */
export const REC_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'REC-E001': {
    severity: 'error',
    title: 'Trạng thái ghi không hợp lệ (đã đang ghi hoặc chưa ghi)',
    hint: 'Dừng bản ghi hiện tại trước khi bắt đầu bản mới, hoặc bắt đầu ghi trước khi dừng.',
  },
  'REC-E002': {
    severity: 'error',
    title: 'Không tìm thấy bản ghi',
    hint: 'Kiểm tra id bản ghi trong danh sách recordings của dự án đang mở.',
  },
  'REC-E003': {
    severity: 'error',
    title: 'Artifact/file recording hỏng hoặc sai định dạng',
    hint: 'File phải là JSON-lines gzip (header/sự kiện/footer) do VCS ghi; kiểm tra file có bị cắt/sửa tay không.',
  },
  'REC-E004': {
    severity: 'error',
    title: 'Replay tất định cho hash trace khác bản ghi',
    hint: 'SoftPlc/lockstep phải trùng hash: kiểm tra project/seed/stepMs có đổi sau khi ghi không và báo lỗi kèm hai hash.',
  },
  'REC-E005': {
    severity: 'error',
    title: 'Recording không khớp dự án hiện tại (projectHash/stepMs/seed)',
    hint: 'Replay trên đúng dự án và cấu hình lúc ghi, hoặc ghi lại bản mới.',
  },
  'REC-E006': {
    severity: 'error',
    title: 'Áp dụng sự kiện journal khi replay thất bại',
    hint: 'Kiểm tra sự kiện nêu trong thông báo (tag/thiết bị/controller có còn tồn tại không).',
  },
  'REC-W001': {
    severity: 'warning',
    title: 'Controller ngoài không tất định: replay chỉ best-effort',
    hint: 'Hash replay không được khẳng định trùng; dùng SoftPlc/lockstep khi cần bằng chứng tất định.',
  },
  'REC-W002': {
    severity: 'warning',
    title: 'TraceStore chạm trần bộ nhớ, mẫu cũ nhất đã bị cắt',
    hint: 'Tăng trần trace hoặc thu hẹp tag đăng ký; phần bị cắt không khôi phục được từ RAM.',
  },
  'REC-W003': {
    severity: 'warning',
    title: 'Hash replay best-effort khác bản ghi (không khẳng định trùng)',
    hint: 'Controller ngoài không tất định nên lệch hash là dự kiến; không dùng làm bằng chứng FAT tất định.',
  },
  'REC-W004': {
    severity: 'warning',
    title: 'Còn lệnh đầu vào đang chờ khi dừng ghi (chưa áp dụng, không vào journal)',
    hint: 'Chạy thêm một bước hoặc áp dụng lệnh chờ trước khi dừng ghi nếu muốn lệnh đó nằm trong bản ghi.',
  },
  'REC-E007': {
    severity: 'error',
    title: 'Recording không chuyển thành test được (reset/restore hoặc fault.clear nhập nhằng)',
    hint: 'Recording chứa reset/snapshot.restore không có DSL tương đương, hoặc fault.clear không rõ thiết bị: chọn thiết bị trong wizard hoặc ghi lại đoạn không có reset/restore.',
  },
  'REC-W005': {
    severity: 'warning',
    title: 'Trace recording bị cắt trần điểm (droppedTotal > 0)',
    hint: 'Trace thiếu điểm sau mốc cắt: scrub/state ở đoạn sau không đầy đủ; ghi ngắn hơn hoặc giảm tag đổi nhanh.',
  },
  'REC-W006': {
    severity: 'warning',
    title: 'Sự kiện journal không có DSL tương đương đã bị bỏ kèm cảnh báo (timeScale/lệch lịch)',
    hint: 'timeScale không đổi ngữ nghĩa test (chạy max) nên bị bỏ; lịch preset chèn wait có thể lệch mốc sự kiện sau — kiểm preview trước khi lưu.',
  },
  'REC-W007': {
    severity: 'warning',
    title: 'Test sinh từ recording có thể lệch trạng thái đầu (isolation baseline/best-effort)',
    hint: 'Recording bắt đầu giữa trạng thái: isolation baseline của test có thể khác snapshot gốc; preview chạy thật là cổng quyết định, expectation best-effort không tick mặc định.',
  },
});

/** Danh mục mã PID mô phỏng M6 (docs/specs/M6-webapp-spec.md/§8.5, P6.2.2).
 * PID-E001 phát lúc chạy qua RuntimeFault + output ParamError của PID_SIM;
 * PID-W001 phát lúc compile/import khi dùng alias PID_Compact. */
export const PID_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'PID-E001': {
    severity: 'error',
    title: 'Tham số PID_SIM không hợp lệ (ParamError, giữ Out cũ)',
    hint: 'Kiểm tra Kp/Ti/Td/Tf ≥ 0, SPmin ≤ SPmax, OUTmin ≤ OUTmax, Mode ∈ {0,1,2} và mọi Real hữu hạn; sửa tham số rồi PID chạy tiếp, Reset nếu muốn xóa lịch sử tích phân.',
  },
  'PID-W001': {
    severity: 'warning',
    title: 'PID_Compact chạy bằng PID_SIM mô phỏng đơn giản hóa (UNVERIFIED so với hãng)',
    hint: 'Khác biệt ghi ở docs/semantics.md/§25: không autotune/lọc/ramp/deadband, layout DB của VCS không khớp byte PID_Compact; PLCSIM/PLC thật dùng PID thật.',
  },
});

/** Danh mục mã Run console P6.2.4 (faults/events/snapshots/controller). */
export const RUN_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'RUN-E001': {
    severity: 'error',
    title: 'Không tìm thấy snapshot',
    hint: 'Kiểm tra id snapshot trong .vcs/snapshots/index.json của dự án đang mở.',
  },
  'RUN-E002': {
    severity: 'error',
    title: 'Snapshot bị khóa bởi controller ngoài không hỗ trợ snapshot',
    hint: 'capabilities.snapshot=false (vd PLCSIM/S7/OPC UA): trạng thái PLC ngoài không khôi phục được nên VCS chặn tạo/khôi phục thay vì snapshot một phần. Dùng SoftPlc/lockstep có snapshot, hoặc ghi recording best-effort.',
  },
  'RUN-E003': {
    severity: 'error',
    title: 'Index snapshot hỏng hoặc sai schema',
    hint: 'Kiểm tra .vcs/snapshots/index.json (JSON schema vcs-snapshot-index v1); artifact gzip còn trong .vcs/artifacts, xóa index hỏng để bắt đầu lại sẽ mất danh mục tên.',
  },
  'RUN-E004': {
    severity: 'error',
    title: 'Artifact snapshot hỏng, sai định dạng hoặc không tương thích',
    hint: 'Artifact phải là gzip JSON snapshot do VCS ghi cho cùng tập component/tag; kiểm tra hash content-addressed và project có đổi cấu trúc sau khi chụp không.',
  },
  'RUN-E005': {
    severity: 'error',
    title: 'Thao tác controller/snapshot không khả dụng ở trạng thái hiện tại',
    hint: 'Tạm dừng mô phỏng trước khi chụp/khôi phục snapshot hoặc reset controller; lệnh CPU chỉ áp dụng cho controller hỗ trợ (SoftPlc/PLCSIM).',
  },
  'RUN-W001': {
    severity: 'warning',
    title: 'Source series CSV chưa được engine hỗ trợ',
    hint: 'Spec §8.2 liệt kê series CSV nhưng SourceSpec/engine hiện chỉ có manual/const/ramp/sine/link; dùng ramp/sine/link hoặc ghi recording — VCS không giả lập series im lặng.',
  },
  'RUN-W002': {
    severity: 'warning',
    title: 'Reset/restore làm mất lịch lỗi đang chờ/đang active',
    hint: 'Lịch lỗi là trạng thái phiên FaultManager (journal ghi inject/clear khi đang ghi); reset xóa lịch, restore quay về lịch trong snapshot. Tiêm lại lịch cần thiết sau reset.',
  },
});

/** Danh mục mã thư viện kịch bản M6 (docs/specs/M6-webapp-spec.md/§9.1,
 * §17 VF-*, P6.3.1). */
export const VF_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'VF-E001': {
    severity: 'error',
    title: 'Template/set kịch bản không hợp lệ (YAML/schema)',
    hint: 'Sửa file template (scenarios/*.yaml) hoặc verify/sets.yaml theo vị trí đã báo; khóa lạ bị từ chối, không bỏ qua im lặng.',
  },
  'VF-E002': {
    severity: 'error',
    title: 'Template dự án shadow id lõi hoặc trùng id template',
    hint: 'Id core.<category>.<name> thuộc pack core-scenarios: đổi id bản sao sang tiền tố dự án (vd project.<category>.<name>) và giữ derivedFrom trỏ template gốc.',
  },
  'VF-E003': {
    severity: 'error',
    title: 'Placeholder/tham số template không hợp lệ',
    hint: 'Placeholder ${...} phải trỏ tham số đã khai (đúng kiểu) hoặc biến builtin của engine (eq/model/signal.<role>/binding...); tham số required phải có giá trị, duration/number phải trong khoảng min/max/enum.',
  },
  'VF-E004': {
    severity: 'error',
    title: 'Template không áp dụng được cho thiết bị (UNBOUND)',
    hint: 'Thiết bị phải khớp applicability (model/role/fault/preset/where) và có bindings cần thiết trong tests/bindings.yaml; xem lý do UNBOUND kèm theo, không sinh test giả.',
  },
  'VF-E005': {
    severity: 'error',
    title: 'Không tìm thấy template kịch bản',
    hint: 'Kiểm tra id trong thư viện (pack core-scenarios + scenarios/*.yaml của dự án); id phân biệt hoa/thường và phải đủ dạng <ns>.<category>.<name>.',
  },
  'VF-E006': {
    severity: 'error',
    title: 'Sao chép template bị chặn (file đích đã có/etag lệch)',
    hint: 'Chọn id đích khác, hoặc ghi đè tường minh bằng etag hiện tại của file scenarios/<id>.yaml sau khi xem diff.',
  },
  'VF-E007': {
    severity: 'error',
    title: 'Action nguyên thủy không resolve được qua bindings',
    hint: 'Action startEquipment/pressStart/stopEquipment/resetEquipment/blockPermissive cần binding start/stop/reset/permissives tương ứng trong tests/bindings.yaml; bổ sung binding hoặc chọn thiết bị khác.',
  },
  'VF-E008': {
    severity: 'error',
    title: 'Test expand từ template không qua loader DSL M3',
    hint: 'Xem diagnostic TS-* kèm theo (biểu thức/thời lượng/bước expand); sửa template hoặc bindings rồi preview lại — test không hợp lệ không được lưu/chạy.',
  },
  'VF-E009': {
    severity: 'error',
    title: 'Set kịch bản không hợp lệ hoặc không tìm thấy',
    hint: 'Set khai trong verify/sets.yaml (truy vấn tag); kiểm tra id set và cú pháp tagsAny/tagsAll/severity/categories/templates.',
  },
  'VF-W001': {
    severity: 'warning',
    title: 'Template chưa khả dụng (chờ phase mở tính năng)',
    hint: 'Sequence/alarm/PID/comms mở ở phase ghi trong template; thư viện hiện rõ chưa khả dụng và không sinh test giả cho tới phase đó.',
  },
  'VF-W002': {
    severity: 'warning',
    title: 'Bản sao template lệch phiên bản/hash template gốc',
    hint: 'derivedFrom của bản sao trong scenarios/ khác version/hash hiện tại của template gốc: xem diff và sao chép lại hoặc ghi nhận giữ bản tùy biến.',
  },
  'VF-E010': {
    severity: 'error',
    title: 'Cấu hình verify/manifest sinh test không hợp lệ hoặc token preview lệch',
    hint: 'Sửa verify/verify.yaml hoặc tests/generated/manifest.yaml theo vị trí đã báo (schema strict, khóa lạ bị từ chối); token lệch nghĩa trạng thái đã đổi từ lúc preview — preview lại rồi apply.',
  },
  'VF-E011': {
    severity: 'error',
    title: 'Trùng id test khác nội dung khi sinh (chặn apply)',
    hint: 'Hai test cùng id nhưng chữ ký setup+steps+teardown khác nhau: đổi id/template/thiết bị hoặc xóa test cũ tường minh; VCS không ghi đè im lặng.',
  },
  'VF-W003': {
    severity: 'warning',
    title: 'Coverage chứng minh dưới ngưỡng verify.yaml',
    hint: 'Ngưỡng xét lớp chứng minh (chỉ PASS thật §9.5), không xét dự kiến tĩnh; sinh/chạy thêm test để phủ. Gate mode block (P6.3.5) chặn thật với mã VF-E015; mode warn chỉ cảnh báo.',
  },
  'VF-W004': {
    severity: 'warning',
    title: 'File generated lệch manifest (stale/hand-edit/missing/orphan/superseded)',
    hint: 'Mở trình sinh test hoặc chạy vcs verify generate --check để xem phân loại; ghi đè/xóa chỉ khi tick xác nhận đúng danh sách, mặc định không xóa.',
  },
  'VF-E012': {
    severity: 'error',
    title: 'Builder không lưu/mở được test (đường dẫn, chỉ-đọc, trùng id, tham chiếu)',
    hint: 'Builder chỉ ghi tests/manual/**/*.test.yaml (Q1 P6.3.4); test generated/recorded mở chỉ-đọc — copy sang manual để sửa. Trùng id test toàn dự án bị chặn; kiểm tra tag/thiết bị/fault/binding được tham chiếu.',
  },
  'VF-E013': {
    severity: 'error',
    title: 'Tham số hóa test thành template không hợp lệ',
    hint: 'Id đích phải dạng project.<category>.<name> (cấm shadow core.*), tham số có kiểu hợp lệ (min/max/enum/default/required), tick ít nhất một lần xuất hiện, bước controller/plcWrite/checkpoint/restore/run macro không biểu diễn được trong template phải gỡ hoặc giữ test thủ công.',
  },
  'VF-W005': {
    severity: 'warning',
    title: 'Cảnh báo khi lưu builder (mất comment YAML / only: true)',
    hint: 'Serialize từ builder mất comment và chuẩn hóa định dạng YAML — xem diff trước khi lưu. only: true chỉ chạy cục bộ, CI sẽ báo TS-E004.',
  },
  'VF-W006': {
    severity: 'warning',
    title: 'Chạy draft builder với controller ngoài — best-effort, không bằng chứng',
    hint: 'Draft cô lập (Q2 P6.3.4) không ghi test-runs/coverage/FAT; controller ngoài không tất định nên kết quả chỉ để xem nhanh, không dùng làm bằng chứng FAT.',
  },
  'VF-E014': {
    severity: 'error',
    title: 'Import/persist run không hợp lệ (results.json cũ hỏng hoặc ghi RunStore lỗi)',
    hint: 'File .vcs/test-runs/*/results.json hỏng được liệt kê rõ và bỏ qua khi import, không xóa thư mục cũ; sửa/xóa tay file hỏng hoặc chạy lại set để tạo run mới.',
  },
  'VF-E015': {
    severity: 'error',
    title: 'Cổng hồi quy chặn (gate mode block, FR-510)',
    hint: 'Xem lý do từng mục gate (set thiếu/FAIL, coverage dưới ngưỡng, generated stale); sửa logic/test rồi chạy lại Run gate, hoặc engineer tạo waiver có lý do + hạn (VF-E016). CLI vcs verify gate exit 2 khi chặn.',
  },
  'VF-E016': {
    severity: 'error',
    title: 'Waiver gate không hợp lệ hoặc không đủ quyền',
    hint: 'Chỉ engineer tạo/thu hồi waiver; scope coverage/set/test + scopeKey + lý do + hạn tương lai là bắt buộc. Witness/instructor không waiver (Q3 P6.3.5).',
  },
  'VF-E017': {
    severity: 'error',
    title: 'Run không tìm thấy hoặc xóa run bị chặn',
    hint: 'Kiểm tra run id; run có FAT result hoặc baseline đã khóa/ký tham chiếu không xóa được (Q2 P6.3.5). Xóa chỉ engineer confirm + audit.',
  },
  'VF-W007': {
    severity: 'warning',
    title: 'Gate mode warn có mục chưa đạt / UNBOUND-SKIP được liệt kê',
    hint: 'Mode warn không chặn (exit 0) nhưng mục fail vẫn hiện rõ; chuyển coverage.gate.mode sang block trong verify.yaml để chặn thật, hoặc allowUnbound=false để UNBOUND cũng chặn.',
  },
  'VF-E018': {
    severity: 'error',
    title: 'Chưa tạo được baseline: gate chưa đạt hoặc definition hash gate run lệch cây hiện tại',
    hint: 'Chạy Run gate trên cây hiện tại rồi tạo baseline ngay: chỉ verdict pass/waived (mode warn được warn ghi rõ) và definition hash của gate run khớp cây hiện tại mới tạo+khóa được (Q1 P6.3.6). Gate fail block/sửa tệp sau gate đều chặn.',
  },
  'VF-E019': {
    severity: 'error',
    title: 'Nhãn/tham số baseline không hợp lệ (thiếu, trùng nhãn, program code khai sai)',
    hint: 'Nhãn baseline bắt buộc và duy nhất toàn dự án; đổi nhãn khác. Program code controller ngoài là khai báo của kỹ sư (declared), VCS không tự verified nội dung PLC thật.',
  },
  'VF-E020': {
    severity: 'error',
    title: 'Baseline không tìm thấy hoặc compare không hợp lệ',
    hint: 'Kiểm tra baseline id/nhãn trong danh sách V10; compare cần hai baseline khác nhau. Baseline cũ trước v4 thiếu definition hash/gate liên kết được hiện rõ, không backfill giả.',
  },
  'VF-E021': {
    severity: 'error',
    title: 'Cây định nghĩa dirty so baseline hiện hành',
    hint: 'Xem danh sách tệp thêm/xóa/đổi ở banner dirty/V10; run lúc dirty không gắn baseline_id và ghi lý do selection_json.baseline. Tạo baseline mới (gate xanh trước) hoặc khôi phục tệp về baseline.',
  },
  'VF-W008': {
    severity: 'warning',
    title: 'Baseline tạo với gate verdict warn / cây chưa có baseline',
    hint: 'Mode warn cho tạo baseline nhưng verdict warn ghi rõ trên baseline và audit; chuyển gate sang block để chặn thật. Chưa có baseline thì run không gắn baseline_id.',
  },
});

/** Danh mục mã sequence nhóm M6 (docs/specs/M6-webapp-spec.md/§9.4,
 * §17 SEQ-*, P6.3.2). */
export const SEQ_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'SEQ-E001': {
    severity: 'error',
    title: 'File sequence không hợp lệ (YAML/schema strict)',
    hint: 'Sửa sequences/*.yaml theo vị trí đã báo: schemaVersion 1, group ≥2 không trùng, start/stop phủ đúng group mỗi thiết bị một lần, command khớp section, timeout > 0, delay ≥ 0, khóa lạ bị từ chối.',
  },
  'SEQ-E002': {
    severity: 'error',
    title: 'Trùng id sequence hoặc id không khớp tên file',
    hint: 'Mỗi sequence một id duy nhất và file sequences/<id>.yaml; đổi id hoặc xóa file trùng.',
  },
  'SEQ-E003': {
    severity: 'error',
    title: 'Sequence tham chiếu thiết bị không tồn tại',
    hint: 'Thiết bị trong group/materialPath/trip.explicit phải có trong plant/equipment.yaml; sửa id hoặc khai báo thiết bị.',
  },
  'SEQ-E004': {
    severity: 'error',
    title: 'Biểu thức sequence/bindings nhóm không compile hoặc tham chiếu treo',
    hint: 'waitFor/permissive/running/stopped/faultExpr phải là biểu thức @vcs/expr hợp lệ, tag và $EQ.role/@EQ.obs phải tồn tại trong dự án.',
  },
  'SEQ-E005': {
    severity: 'error',
    title: 'Bindings nhóm không hợp lệ hoặc tham chiếu treo',
    hint: 'tests/bindings.yaml mục groups: khóa phải là sequence id có thật, tag lệnh/E-stop/block/restore phải tồn tại, permissive id phải khớp khai báo trong sequence.',
  },
  'SEQ-E006': {
    severity: 'error',
    title: 'Không tìm thấy sequence',
    hint: 'Kiểm tra id trong danh sách sequences/*.yaml của dự án đang mở (phân biệt hoa/thường).',
  },
  'SEQ-E007': {
    severity: 'error',
    title: 'Lưu/xóa sequence bị chặn (etag lệch hoặc file đã có)',
    hint: 'Đọc lại sequence để lấy etag hiện tại rồi lưu/xóa với etag đó; tạo mới dùng etag null và id chưa có file.',
  },
  'SEQ-E008': {
    severity: 'error',
    title: 'Test GS sinh ra không qua loader DSL M3',
    hint: 'Xem diagnostic TS-* kèm theo; sửa sequence/bindings nhóm rồi preview lại — test không hợp lệ không được trả như thể dùng được.',
  },
  'SEQ-W001': {
    severity: 'warning',
    title: 'Ca GS chưa sinh được test (UNBOUND)',
    hint: 'Bổ sung đúng mục còn thiếu trong lý do UNBOUND (lệnh nhóm thật trong tests/bindings.yaml groups, waitFor, faultExpr, topology/materialPath…); generator không suy lệnh nhóm từ lệnh từng máy.',
  },
  'SEQ-W002': {
    severity: 'warning',
    title: 'Sequence lệch topology vật liệu hiện tại',
    hint: 'materialPath của sequence khác cạnh material trong plant/topology.yaml; cập nhật một trong hai cho khớp dòng vật liệu thật.',
  },
});

/** Danh mục mã FAT procedure/session (docs/specs/M6-webapp-spec.md/§9.8,
 * P6.3.7 Q1–Q2=A docs/plans/P6.3.7.md). */
export const FAT_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'FAT-E001': { severity: 'error', title: 'Procedure FAT không hợp lệ (YAML/schema strict/trùng id)', hint: 'Sửa fat/procedures/*.yaml theo vị trí đã báo: kind fat|sat|loopcheck, version nguyên ≥1, id section/bước duy nhất, khóa lạ bị từ chối không bỏ qua im lặng.' },
  'FAT-E002': { severity: 'error', title: 'Bước auto tham chiếu test không tồn tại', hint: 'Test id phải có trong tests/**/*.test.yaml của dự án; sửa id hoặc sinh/tạo test trước khi lưu procedure.' },
  'FAT-E003': { severity: 'error', title: 'Bước auto tham chiếu set không tồn tại hoặc set rỗng', hint: 'Set khai trong verify/sets.yaml và phải chọn được ít nhất một test; kiểm tra id set và truy vấn tag của set.' },
  'FAT-E004': { severity: 'error', title: 'Requirement treo trong procedure', hint: 'Requirement id (hoặc pattern CE-*) phải khớp tests/requirements.yaml; bổ sung requirement hoặc sửa id trong bước.' },
  'FAT-E005': { severity: 'error', title: 'Gate rule ngoài tập luật đóng', hint: 'Gate chỉ nhận luật đếm punch dạng punch.openA == 0 (severity A|B|C, trạng thái open|in-progress|fixed|verified|closed|waived, so sánh ==/!=/</<=/>/>= số nguyên); VCS không eval biểu thức tùy ý từ YAML.' },
  'FAT-E006': { severity: 'error', title: 'Import Excel procedure không hợp lệ (mapping/cột/dòng)', hint: 'Wizard mapping phải khai cột số mục + tiêu đề; dòng thiếu số mục/tiêu đề hoặc trùng số mục bị liệt kê rõ trong preview, commit bị chặn tới khi sửa mapping/tệp.' },
  'FAT-E007': { severity: 'error', title: 'Không tìm thấy procedure hoặc lưu/xóa bị chặn (etag/version)', hint: 'Đọc lại procedure lấy etag hiện tại rồi lưu với If-Match đó; version không được giảm khi nội dung đổi; tạo mới dùng id chưa có file.' },
  'FAT-E008': { severity: 'error', title: 'Bước measure không hợp lệ (min/max/đơn vị)', hint: 'Measure cần quantity, unit và min ≤ max (ít nhất một biên); sửa khai báo trong procedure.' },
  'FAT-E009': { severity: 'error', title: 'Phiên FAT không tìm thấy hoặc snapshot hỏng', hint: 'Kiểm tra session id; snapshot artifact của phiên phải đọc được và hash khớp procedure_hash — hỏng thì phiên không ghi kết quả được, tạo phiên mới từ procedure hiện tại.' },
  'FAT-E010': { severity: 'error', title: 'Phiên chưa ready được: thiếu baseline khóa hoặc cây dirty', hint: 'Gắn baseline đã khóa và đưa cây định nghĩa về sạch so baseline (definition hash khớp) rồi mới ready; xem danh sách tệp lệch ở banner dirty.' },
  'FAT-E011': { severity: 'error', title: 'Cây lệch baseline khi đang chạy — phiên vô hiệu, chặn ghi kết quả', hint: 'Khôi phục tệp định nghĩa về baseline của phiên (hoặc đóng phiên và tạo phiên delta trên baseline mới); kết quả không ghi tạm khi dirty.' },
  'FAT-E012': { severity: 'error', title: 'Kết quả auto không hợp lệ (ghi tay/run sai baseline/run chưa đóng)', hint: 'Bước auto chỉ nhận kết quả hệ thống suy từ run đã đóng thuộc đúng baseline của phiên; chạy test trên baseline đó rồi ghi từ run id.' },
  'FAT-E013': { severity: 'error', title: 'Kết quả manual/measure thiếu dữ kiện bắt buộc', hint: 'Manual na bắt buộc lý do; measure bắt buộc giá trị số hữu hạn đúng đơn vị khai báo — hệ thống kết luận pass/fail, người không chọn trạng thái cho measure.' },
  'FAT-E014': { severity: 'error', title: 'Thiếu evidence bắt buộc cho kết quả pass', hint: 'Bước evidenceRequired cần ít nhất một evidence artifact gắn kèm kết quả; đính kèm ảnh/tệp rồi ghi lại.' },
  'FAT-E015': { severity: 'error', title: 'Kết quả Fail bắt buộc punch', hint: 'Ghi fail kèm tạo punch mới (title/severity) hoặc liên kết punch có sẵn trong cùng yêu cầu; fail mồ côi không được lưu.' },
  'FAT-E016': { severity: 'error', title: 'Chuyển trạng thái phiên không hợp lệ hoặc cổng chưa đạt', hint: 'FSM draft→ready→running→completed→signed→closed; completed cần mọi bước bắt buộc có kết quả và fail đã có punch, signed cần không còn punch A mở chưa waived còn hạn.' },
  'FAT-E017': { severity: 'error', title: 'Deviation không hợp lệ (trùng/duyệt lại/tự duyệt)', hint: 'Deviation tạo trên kết quả hiện hành kèm lý do; duyệt/từ chối một lần bởi engineer khác người tạo; trạng thái gốc không đổi.' },
  'FAT-E018': { severity: 'error', title: 'Evidence không hợp lệ (kích thước/mime/rỗng)', hint: 'Evidence phải là tệp không rỗng trong trần kích thước và mime cho phép (ảnh/PDF/text/JSON/CSV); nén/chia nhỏ hoặc đổi định dạng rồi đính lại.' },
  'FAT-E019': { severity: 'error', title: 'Tham số FAT không hợp lệ hoặc không đủ quyền vai', hint: 'Engineer quản procedure/session/punch/deviation; witness tạo punch/bình luận/chứng kiến, instructor chỉ xem, trainee không vào FAT (403). Kiểm tra vai và tham số đã báo.' },
  'FAT-E020': { severity: 'error', title: 'Bước không thuộc snapshot phiên hoặc phiên không ở trạng thái ghi được', hint: 'Chỉ ghi kết quả cho bước trong snapshot của phiên khi phiên đang running; bước ngoài snapshot thuộc procedure bản khác — tạo phiên mới.' },
  'FAT-W001': { severity: 'warning', title: 'Procedure dùng fixture/mẫu tổng hợp — chưa đối chiếu mẫu FAT công ty thật', hint: 'docs/OWNER-INBOX.md/X-009 chưa có mẫu thật: cấu trúc cột/đánh số/tiêu chí có thể khác mẫu công ty; gửi mẫu ẩn danh để chốt mapping.' },
  'FAT-E021': { severity: 'error', title: 'Chạy bước auto không hợp lệ hoặc run không suy được kết quả', hint: 'Chỉ bước auto có testId trong snapshot mới chạy được từ F2; run hủy/lỗi/SKIP/UNBOUND không sinh kết quả FAT — xem log job/run rồi chạy lại, không ghi tay thay thế.' },
  'FAT-E022': { severity: 'error', title: 'Xác nhận chứng kiến không hợp lệ', hint: 'Chỉ tài khoản vai witness tự xác nhận/rút xác nhận của mình trên kết quả hiện hành của bước witnessRequired; engineer không xác nhận thay, rút lại bắt buộc lý do và tạo bản supersedes.' },
  'FAT-E023': { severity: 'error', title: 'Thiếu xác nhận chứng kiến cho bước witnessRequired', hint: 'Bước witnessRequired cần confirmation của witness gắn đúng result hiện hành; kết quả bị supersede thì confirmation cũ hết phủ — witness xác nhận lại trên kết quả mới trước khi ký.' },
  'FAT-E024': { severity: 'error', title: 'Ký lite không hợp lệ (vai/chữ ký trùng/thiếu tuyên bố)', hint: 'Ký lite cần đủ một engineer và một witness, mỗi người tự ký bằng vai của mình kèm tên và tuyên bố statement_version hiện hành; không ký thay vai khác.' },
  'FAT-E025': { severity: 'error', title: 'Content hash lệch giữa hai chữ ký hoặc nội dung đổi sau ký', hint: 'Nội dung phiên (snapshot/baseline/kết quả/punch/witness) đã đổi kể từ chữ ký trước nên hash không khớp — kiểm tra thay đổi rồi ký lại từ đầu trên hash mới, bản cũ supersedes không xóa.' },
  'FAT-E026': { severity: 'error', title: 'Phiên đã ký/đóng là bất biến', hint: 'Phiên signed/closed không ghi kết quả, không witness/deviation/ký thêm được; muốn thay đổi thì tạo phiên delta từ phiên này trên baseline mới.' },
  'FAT-E027': { severity: 'error', title: 'Phiên delta không hợp lệ', hint: 'Delta tạo từ phiên cha completed/signed/closed, gồm bước fail/deferred/punch chưa verified + bước impact thuộc snapshot cha; danh sách rỗng hoặc bước lạ bị chặn.' },
  'FAT-E028': { severity: 'error', title: 'Retest punch không hợp lệ', hint: 'Retest gắn punch vào bước tương ứng trong phiên delta đang chạy; punch verified chỉ khi bước retest có kết quả pass hiện hành làm bằng chứng.' },
  'FAT-E029': { severity: 'error', title: 'Capture evidence không hợp lệ', hint: 'Capture chỉ nhận screenshot PNG thật hoặc trace/bảng tag sinh từ run gắn đúng bước của phiên; kiểm tra kind, run id và bước rồi chụp lại.' },
  'FAT-E030': { severity: 'error', title: 'Cổng complete/sign chưa đạt (checklist chi tiết)', hint: 'Xem từng mục checklist cổng: trạng thái phiên, cây sạch, kết quả bước bắt buộc, punch A, witness — sửa mục đỏ rồi kiểm lại cổng.' },
  'FAT-W002': { severity: 'warning', title: 'Ký lite không phải chữ ký PKI pháp lý', hint: 'docs/OWNER-INBOX.md/D-018 chưa chốt PKI/OTP: chữ ký lite chỉ là xác nhận vai + content hash trong VCS, hiển thị kèm tuyên bố, không thay chữ ký pháp lý/OTP doanh nghiệp.' },
});

/** Danh mục mã punch list (docs/specs/M6-webapp-spec.md/§9.10,
 * P6.3.7 Q3=A docs/plans/P6.3.7.md). */
export const PUN_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'PUN-E001': { severity: 'error', title: 'Cấu hình punch fat/punch.yaml không hợp lệ', hint: 'Sửa fat/punch.yaml theo schema strict (severity A|B|C, nhãn/thứ tự duy nhất); config sai bị chặn dùng, VCS không lặng lẽ quay về mặc định.' },
  'PUN-E002': { severity: 'error', title: 'Chuyển trạng thái punch không hợp lệ', hint: 'FSM open→in-progress→fixed→verified→closed; waived chỉ từ open/in-progress/fixed. Đi đúng thứ tự hoặc ghi lý do ở comment.' },
  'PUN-E003': { severity: 'error', title: 'Waiver punch không hợp lệ (lý do/vai/hạn)', hint: 'Waived bắt buộc lý do, vai engineer và hạn tương lai; witness/instructor không waiver.' },
  'PUN-E004': { severity: 'error', title: 'Punch không tìm thấy hoặc tham số punch không hợp lệ', hint: 'Kiểm tra punch id, title không rỗng, severity thuộc cấu hình hiện hành, due là ngày hợp lệ.' },
  'PUN-E005': { severity: 'error', title: 'Không đủ quyền thao tác punch theo vai', hint: 'Engineer quản punch; witness tạo punch + bình luận; instructor chỉ xem; trainee 403.' },
  'PUN-E006': { severity: 'error', title: 'Evidence/comment punch không hợp lệ', hint: 'Comment không rỗng; evidence trong trần kích thước/mime cho phép như evidence FAT.' },
  'PUN-W001': { severity: 'warning', title: 'Waiver punch đã hết hạn', hint: 'Waiver hết hạn không tự đổi trạng thái: engineer gia hạn waiver mới có lý do hoặc đưa punch về luồng sửa/retest.' },
});

/** Danh mục mã báo cáo (docs/specs/M6-webapp-spec.md/§9.11,
 * P6.3.9 Q1–Q2=A docs/plans/P6.3.9.md). */
export const RPT_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'RPT-E001': { severity: 'error', title: 'Mẫu báo cáo reports/template.yaml không hợp lệ', hint: 'Mẫu core-reports là cấu hình khai báo strict (logo/số tài liệu/revision/mục bật-tắt/ngôn ngữ vi|en|bilingual/khổ giấy); trường lạ, script hoặc HTML tùy ý bị chặn — sửa theo vị trí đã báo, VCS không lặng lẽ quay về mặc định.' },
  'RPT-E002': { severity: 'error', title: 'Loại báo cáo/nguồn không hợp lệ hoặc không tìm thấy', hint: 'kind fat cần sourceId là phiên FAT, kind run cần sourceId là run; kiểm tra id nguồn và loại báo cáo đã chọn.' },
  'RPT-E003': { severity: 'error', title: 'Sinh báo cáo thất bại (dữ liệu/evidence thiếu hoặc hỏng)', hint: 'Evidence/baseline/snapshot thiếu hoặc hash lệch được nêu rõ trong thông báo; khôi phục dữ liệu gốc rồi sinh lại, báo cáo không điền số giả thay chỗ thiếu.' },
  'RPT-E004': { severity: 'error', title: 'PDF không sinh được: môi trường không có Chromium headless', hint: 'VCS không sinh PDF giả. Tải bản HTML tự chứa rồi mở trình duyệt, Ctrl+P → Save as PDF; hoặc cài Chromium và đặt VCS_CHROMIUM_PATH trỏ tới binary.' },
  'RPT-E005': { severity: 'error', title: 'Không đủ quyền vai cho báo cáo/gói FAT', hint: 'Engineer sinh báo cáo/đóng gói/verify; witness xem/tải/verify; instructor xem/tải; trainee 403. Kiểm tra vai của token hiện tại.' },
  'RPT-W001': { severity: 'warning', title: 'Loại báo cáo chưa có dữ liệu — phase mở', hint: 'SAT/loop-check/equivalence/calibration/training chưa có dữ liệu-phase tương ứng nên VCS hiện chưa có tường minh, không sinh báo cáo rỗng giả.' },
  'RPT-W002': { severity: 'warning', title: 'Evidence vượt trần nhúng data-URI trong HTML', hint: 'Evidence lớn không nhúng vào HTML tự chứa; báo cáo liên kết tên tệp + artifact id kèm ghi chú, bản nguyên byte nằm trong gói FAT evidence/.' },
});

/** Danh mục mã gói FAT (docs/specs/M6-webapp-spec.md/§9.11,
 * P6.3.9 Q3=A docs/plans/P6.3.9.md). */
export const PKG_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'PKG-E001': { severity: 'error', title: 'Đóng gói FAT không hợp lệ (phiên/nguồn)', hint: 'Kiểm tra session id; gói chỉ đóng từ phiên FAT có snapshot + baseline gắn, evidence đọc được nguyên byte.' },
  'PKG-E002': { severity: 'error', title: 'Phiên chưa complete — chỉ đóng gói DRAFT', hint: 'Bản chính chỉ cho phiên completed|signed|closed. Phiên chưa complete đóng gói DRAFT đóng dấu report/manifest bằng lựa chọn draft tường minh.' },
  'PKG-E003': { severity: 'error', title: 'Tệp giống bí mật bị chặn khỏi gói FAT', hint: 'Tên tệp .env*/token/secret/password/credential/api-key/*.pem/*.key/*.p12/*.pfx/khóa riêng không bao giờ vào gói (hàng rào như baseline P6.3.6); đổi tên evidence hoặc chuyển bí mật qua kênh riêng.' },
  'PKG-E004': { severity: 'error', title: 'Gói vượt trần kích thước/số entry khi verify', hint: 'Zip tải lên vượt trần nén/số entry/tổng giải nén chống zip-bomb; chia nhỏ evidence hoặc kiểm tra lại tệp đã chọn.' },
  'PKG-E005': { severity: 'error', title: 'Verify gói FAT lệch (hash/thừa/thiếu/đổi tên/content_hash)', hint: 'Từng tệp/mục lệch được liệt kê: sha256 không khớp manifest/SHA256SUMS, tệp thừa/thiếu/đổi tên, hoặc content_hash/definition hash/snapshot hash không khớp — gói đã bị sửa sau đóng gói, đóng gói lại từ phiên gốc.' },
  'PKG-E006': { severity: 'error', title: 'Gói FAT hỏng (không phải zip/manifest không đọc được)', hint: 'Tệp không mở được như zip v1, thiếu manifest.json/SHA256SUMS hoặc manifest sai schema — chọn đúng tệp gói .zip do VCS đóng.' },
  'PKG-W001': { severity: 'warning', title: 'Gói FAT DRAFT — phiên chưa complete', hint: 'Gói đóng dấu DRAFT trên report + manifest vì phiên chưa completed|signed|closed; không dùng làm bằng chứng nghiệm thu chính thức.' },
});

/** Danh mục mã loop-check/SAT (docs/specs/M6-webapp-spec.md/§9.8,
 * P6.3.10 Q1–Q3=A docs/plans/P6.3.10.md). */
export const LOOP_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'LOOP-E001': { severity: 'error', title: 'Bước loop không hợp lệ (schema/điểm kiểm không khớp scaling/polarity)', hint: 'Bước kind:loop chỉ trong procedure loopcheck|sat; điểm kiểm AI/AO 0/50/100% kỳ vọng raw+eng phải khớp scaling, DI/DO OFF/ON phải khớp polarity (NC đảo) — sinh lại checklist thay vì sửa tay kỳ vọng.' },
  'LOOP-E002': { severity: 'error', title: 'Sinh checklist loopcheck không được (đầu vào tag/equipment)', hint: 'Cần ít nhất một tag có signal.kind DI/DO/AI/AO và tên tag không trùng; bổ sung signal.kind trong tags hoặc kiểm tra equipment.yaml rồi sinh lại.' },
  'LOOP-E003': { severity: 'error', title: 'Kết quả điểm kiểm loop không hợp lệ (giá trị/đơn vị/provenance)', hint: 'Mỗi điểm kiểm cần giá trị đo hữu hạn đúng đơn vị kỳ vọng và provenance manual-entry|live-tag|imported (live-tag cần tham chiếu tag khớp dòng + thời điểm chụp, imported cần tham chiếu nguồn); NaN/inf/sai unit/thiếu điểm bị chặn, hệ thống không kết luận thay.' },
  'LOOP-E004': { severity: 'error', title: 'Đánh dấu hàng loạt loop không hợp lệ (tick/xác nhận)', hint: 'Bulk chỉ áp dụng dòng đã tick và bắt buộc confirm tường minh; danh sách rỗng/trùng bước bị chặn — tick lại đúng dòng rồi xác nhận.' },
  'LOOP-E005': { severity: 'error', title: 'Import Excel loopcheck không hợp lệ (mapping/cột/dòng)', hint: 'Mapping phải khai cột tag; dòng tag không tồn tại/trùng dòng/giá trị tủ-module-kênh-terminal-polarity-scaling sai được liệt kê từng dòng trong preview, commit bị chặn tới khi sửa mapping/tệp.' },
  'LOOP-E006': { severity: 'error', title: 'Cấu hình dung sai fat/loopcheck.yaml không hợp lệ', hint: 'Sửa fat/loopcheck.yaml theo schema strict: tolerance.defaultPctSpan/bySignalKind/byEquipment/byStep là % span trong (0,100]; config sai bị chặn dùng, VCS không lặng lẽ quay về mặc định 1%.' },
  'LOOP-E007': { severity: 'error', title: 'Không đủ quyền vai cho loopcheck', hint: 'Engineer sinh/import/ghi kết quả/đóng gói; witness xem/xác nhận chứng kiến/tạo punch không ghi kết quả; instructor xem; trainee 403. Kiểm tra vai của token hiện tại.' },
  'LOOP-W001': { severity: 'warning', title: 'Dòng loop thiếu tủ/module/kênh/terminal', hint: 'Trường vị trí để trống tường minh, không bịa; bổ sung bằng import Excel loopcheck (cột tủ/module/kênh/terminal) hoặc sửa procedure rồi sinh phiên mới.' },
  'LOOP-W002': { severity: 'warning', title: 'Dòng loop UNBOUND: AI/AO thiếu scaling', hint: 'Không tính được kỳ vọng raw/eng 0/50/100% nên dòng không kết luận pass được; bổ sung signal.scaling cho tag rồi sinh lại, hoặc ghi na kèm lý do trong phiên.' },
  'LOOP-W003': { severity: 'warning', title: 'Dòng DI/DO thiếu polarity — kỳ vọng tính theo NO (giả định lộ rõ)', hint: 'Xác nhận polarity NO/NC của tín hiệu hiện trường; NC đảo kỳ vọng PLC so kích thích. Bổ sung signal.polarity hoặc import cột polarity rồi sinh lại trước khi nghiệm thu.' },
  'LOOP-W004': { severity: 'warning', title: 'Trùng địa chỉ tín hiệu — dòng loop không chắc', hint: 'Nhiều tag cùng controller+address: kiểm tra I/O list địa chỉ nào đúng; VCS giữ mọi dòng kèm cảnh báo, không tự chọn tag thắng.' },
  'LOOP-W005': { severity: 'warning', title: 'Tag không có signal.kind — không sinh dòng loop', hint: 'Gán signal.kind DI/DO/AI/AO cho tag trong tags nếu đây là tín hiệu hiện trường cần loop-check; tag nội bộ M/DB không sinh dòng.' },
  'LOOP-W006': { severity: 'warning', title: 'Dòng loop thiếu/không khớp equipment', hint: 'Gán equipment cho tag hoặc khai thiết bị trong plant/equipment.yaml (signals role→tag); dòng vẫn sinh với equipment trống tường minh.' },
  'LOOP-W007': { severity: 'warning', title: 'Id bước loop đã làm sạch/trùng sau làm sạch', hint: 'Tên tag chứa ký tự ngoài id bước hoặc hai tag cho cùng id sau làm sạch: id bước được hậu tố tất định, tên tag gốc giữ nguyên trong trường loop.tag.' },
});

/** Danh mục mã equivalence runner M6 (docs/specs/M6-webapp-spec.md/§9.7,
 * P6.3.11 Q1–Q3=A docs/plans/P6.3.11.md). */
export const EQ_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'EQ-E001': { severity: 'error', title: 'Định nghĩa equivalence không hợp lệ (YAML/schema strict)', hint: 'Sửa verify/equivalence/*.yaml theo vị trí đã báo: schemaVersion 1, reference recording-trace|controller, candidate controller, inputs mode openLoop|closedLoop + source recording|testSet, compare glob/dung sai, acceptance.minScorePercent 0–100; khóa lạ bị từ chối.' },
  'EQ-E002': { severity: 'error', title: 'Định nghĩa equivalence không hợp lệ về ngữ nghĩa (mode/nguồn/glob)', hint: 'Reference recording-trace đi với nguồn recording cùng bản ghi (openLoop hoặc closedLoop candidate replay plant sống); testSet cần reference controller; durationMs chỉ closedLoop; glob chỉ dùng * và ? — sửa tổ hợp mode/reference/source trong định nghĩa.' },
  'EQ-E003': { severity: 'error', title: 'Reference trùng candidate (tự so với chính mình)', hint: 'Reference và candidate phải là hai phía khác nhau: chọn controller reference khác candidate, hoặc reference recording-trace của bản ghi logic cũ. Tự so luôn identical giả nên bị chặn.' },
  'EQ-E004': { severity: 'error', title: 'Glob compare không khớp tag nào hoặc ignore nuốt hết', hint: 'compare.tags phải khớp ít nhất một tag I/Q số/bool của dự án và sau khi trừ ignore còn ít nhất một tag so sánh; kiểm tra pattern glob và danh sách ignore.' },
  'EQ-E005': { severity: 'error', title: 'Tham chiếu equivalence treo (controller/recording/testSet)', hint: 'Controller phải khai trong vcs.project.yaml, recording phải có trong store dự án và đã dừng, testSet phải có trong verify/sets.yaml và resolve ra test; sửa id hoặc tạo nguồn trước.' },
  'EQ-E006': { severity: 'error', title: 'Chạy equivalence thất bại (trace/replay/controller)', hint: 'Xem chi tiết kèm theo: recording chưa có trace thì derive-trace trước, replay lệch projectHash/stepMs (REC-E005) thì mở đúng dự án, controller ngoài không nối được thì kiểm tra endpoint — VCS không sinh kết quả giả khi một phía không chạy được.' },
  'EQ-E007': { severity: 'error', title: 'Lane sim đang bận — equivalence không xếp hàng', hint: 'Đang có job mô phỏng chạy/xếp hàng trong lane sim; chờ job đó xong hoặc hủy rồi chạy equivalence lại (409, không xếp hàng lặng).' },
  'EQ-E008': { severity: 'error', title: 'Chấp nhận khác biệt không hợp lệ', hint: 'Chỉ chấp nhận tag value-diff của run đã đóng, kèm lý do; khoảng thời gian (nếu khai) phải fromMs ≤ toMs và phủ hết khoảng lệch của tag mới tính đạt. Số gốc không bị sửa.' },
  'EQ-E009': { severity: 'error', title: 'Không tìm thấy định nghĩa/run/tag equivalence', hint: 'Kiểm tra id trong verify/equivalence/*.yaml và lịch sử run kind=equivalence của dự án đang mở (phân biệt hoa/thường).' },
  'EQ-E010': { severity: 'error', title: 'Không đủ quyền vai cho equivalence', hint: 'Engineer chạy/tạo định nghĩa/chấp nhận khác biệt/đóng gói; witness/instructor xem; trainee 403. Kiểm tra vai của token hiện tại.' },
  'EQ-W001': { severity: 'warning', title: 'Kết quả equivalence best-effort (controller không tất định)', hint: 'Một phía là controller ngoài không tất định hoặc trace derived-replay best-effort/mismatch: so theo cửa sổ sự kiện, kết quả mang tính tham khảo — chỉ SoftPlc/lockstep cho tất định (spec §9.7).' },
  'EQ-W002': { severity: 'warning', title: 'Tag so sánh thiếu ở một phía (missing/coverage)', hint: 'Trace chỉ capture tag I/Q số/bool; tag chuỗi/M-DB hoặc tag không có điểm ở một phía hiện missing và không tính đạt — kiểm tra coverage của trace hai phía.' },
  'EQ-W003': { severity: 'warning', title: 'Giá trị NaN/infinite trong trace so sánh', hint: 'NaN/inf hai phía giống hệt được ghi identical kèm cảnh báo này; khác nhau là value-diff. Kiểm tra logic sinh giá trị không hữu hạn trước khi nghiệm thu.' },
  'EQ-W004': { severity: 'warning', title: 'Chạy equivalence lúc cây định nghĩa dirty/chưa baseline', hint: 'Run không gắn baseline_id và ghi rõ selection.baseline; tạo baseline (gate xanh) rồi chạy lại nếu cần bằng chứng gắn baseline khóa.' },
  'EQ-W005': { severity: 'warning', title: 'Lưới thời gian hai phía lệch — zero-order hold/warmup', hint: 'stepMs hai phía khác nhau nên phía thưa được giữ giá trị (zero-order hold) lên lưới mịn; warmup bỏ điểm đầu được ghi số điểm — xem compare trong kết quả/báo cáo.' },
  'EQ-W006': { severity: 'warning', title: 'Pattern compare.tags treo một phần — không khớp tag nào', hint: 'Pattern này không khớp tag I/Q số/bool nào của dự án hiện tại nên không tag nào thuộc pattern được so; kiểm tra chính tả glob, hoặc bỏ pattern ở bản sao của dự án này nếu định nghĩa dùng chung nhiều dự án. Tag String/M-DB không so được. Cảnh báo không chặn lưu/chạy và không đổi verdict — phạm vi so thật là các pattern còn khớp.' },
  'EQ-W007': { severity: 'warning', title: 'Pattern compare.ignore treo — không khớp tag nào', hint: 'Pattern ignore này không khớp tag I/Q số/bool nào của dự án hiện tại nên không loại trừ được tag nào; kiểm tra chính tả glob nếu định loại một tag cụ thể, hoặc bỏ pattern ở bản sao của dự án này nếu định nghĩa dùng chung nhiều dự án. Cảnh báo không chặn lưu/chạy và không đổi verdict.' },
});

/** Danh mục mã mutation M6 (docs/specs/M6-webapp-spec.md/§9.12 V11,
 * P6.3.12 Q1–Q3=A docs/plans/P6.3.12.md). */
export const MUT_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'MUT-E001': { severity: 'error', title: 'Tham số mutation không hợp lệ (mẫu/seed/toán tử/set/worker/timeout)', hint: 'sample 1–1000, seed nguyên không âm, operators thuộc 7 toán tử M-NEG/M-ANDOR/M-DEL/M-CONST/M-EDGE/M-NC/M-ORD, setId có trong verify/sets.yaml và resolve ra test, workers 1–16, timeoutMs 1000–600000 — sửa cấu hình rồi chạy lại.' },
  'MUT-E002': { severity: 'error', title: 'Không liệt kê được mutant (thiếu SCL SoftPlc/mutant)', hint: 'Mutation chỉ áp dụng SCL của controller builtin siemens; dự án không có file .scl hoặc không sinh mutant nào theo toán tử đã chọn. Controller external không mutate được (hiện rõ trong danh sách controller).' },
  'MUT-E003': { severity: 'error', title: 'Baseline gốc không 100% PASS — không chạy mutant', hint: 'Suite gốc (chưa mutant, cùng set) phải PASS toàn bộ mới đo mutation được; sửa test/logic cho baseline xanh rồi chạy lại, VCS không tính score trên nền đỏ.' },
  'MUT-E004': { severity: 'error', title: 'Chạy mutation thất bại (worker/lane/store)', hint: 'Xem chi tiết kèm theo: lane cpu đang bận thì chờ/hủy job khác, worker lỗi/timeout ghi error từng mutant, store hỏng thì khôi phục .vcs/ — không sinh score giả khi lượt chạy hỏng.' },
  'MUT-E005': { severity: 'error', title: 'Phân loại mutant không hợp lệ', hint: 'Chỉ phân loại mutant alive của run mutation đã đóng, kind equivalent/missing-test/missing-binding/accepted-risk kèm lý do; killed/invalid/error không phân loại được. Bản mới supersedes bản cũ, không sửa số gốc.' },
  'MUT-E006': { severity: 'error', title: 'Không tìm thấy run/mutant mutation', hint: 'Kiểm tra run id kind=mutation và mutant id trong run đó của dự án đang mở (phân biệt hoa/thường).' },
  'MUT-E007': { severity: 'error', title: 'Không đủ quyền vai cho mutation', hint: 'Engineer chạy/hủy/phân loại/đóng gói; witness/instructor xem; trainee 403. Kiểm tra vai của token hiện tại.' },
  'MUT-W001': { severity: 'warning', title: 'Controller external không mutate được', hint: 'Chỉ SCL SoftPlc (builtin siemens) sinh mutant; controller external/PLC thật hiện mutatable=false kèm lý do và không vào pool mutant — score chỉ nói về logic SoftPlc.' },
  'MUT-W002': { severity: 'warning', title: 'Chạy mutation lúc cây định nghĩa dirty/chưa baseline', hint: 'Run không gắn baseline_id và ghi rõ selection.baseline; tạo baseline (gate xanh) rồi chạy lại nếu cần bằng chứng gắn baseline khóa.' },
  'MUT-W003': { severity: 'warning', title: 'Mutant error/timeout vào mẫu số score', hint: 'Mutant error (worker exit lạ/timeout sau thử lại) không tính killed và vẫn nằm trong mẫu số thô + đã phân loại; xem lý do từng mutant, tăng timeoutMs hoặc sửa môi trường worker rồi chạy lại.' },
  'MUT-W004': { severity: 'warning', title: 'Score mutation dưới ngưỡng gate mutation.minScore', hint: 'Score đã phân loại của run mutation done gần nhất dưới mutation.minScore trong verify/verify.yaml (hoặc chưa có run/mẫu số 0); thêm test giết mutant sống, phân loại equivalent có lý do, hoặc hạ ngưỡng tường minh trong verify.yaml.' },
});

/** Danh mục mã intake archive PLC bằng sidecar rung (M6.8, P6.8.1
 * docs/plans/P6.8.1.md). Rung chỉ intake/tư vấn; exporter Openness vẫn
 * nguồn chuẩn FAT. Mã dài INTAKE-* theo plan phase. */
export const INTAKE_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'INTAKE-E001': { severity: 'error', title: 'Sidecar rung không khả dụng (thiếu binary/nền tảng chưa đóng gói)', hint: 'Đặt binary rung đúng version vào sidecars/rung cạnh bản phát hành/kit, cấu hình nội bộ server/Electron resources, hoặc env VCS_RUNG_BIN tường minh. VCS không dùng PATH mặc định và không tự tải; phần còn lại của VCS vẫn chạy.' },
  'INTAKE-E002': { severity: 'error', title: 'Binary rung sai checksum/kích thước hoặc entry manifest chưa verify', hint: 'Không thực thi binary lạ. Thay bằng binary release chính thức khớp SHA-256 + kích thước trong sidecars/rung/manifest.json; entry chưa verify phải đo thật rồi mới cập nhật manifest.' },
  'INTAKE-E003': { severity: 'error', title: 'rung doctor thất bại hoặc version/model/canonical lệch kỳ vọng', hint: 'Kiểm tra binary rung đúng version ghim trong manifest (model/canonical version kỳ vọng); nâng version rung là quyết định riêng kèm fixture hồi quy S10.' },
  'INTAKE-E004': { severity: 'error', title: 'Manifest sidecar rung không hợp lệ', hint: 'Sửa sidecars/rung/manifest.json theo schema strict: version, platform/arch, đường dẫn tương đối, kích thước, SHA-256, model/canonical kỳ vọng, nguồn release, license/notice.' },
  'INTAKE-E005': { severity: 'error', title: 'Archive hỏng hoặc không phải zip theo nội dung', hint: 'File không có magic zip, central directory hỏng/cắt ngắn, hoặc cấu trúc zip không nhất quán. Chọn đúng file archive gốc; VCS nhận diện theo nội dung, không theo đuôi .zap21/.zip.' },
  'INTAKE-E006': { severity: 'error', title: 'Archive chứa entry không an toàn', hint: 'Entry traversal/tuyệt đối/ổ Windows/backslash thoát, trùng tên hoặc trùng chuẩn hóa hoa-thường/Unicode, symlink/hardlink/device, hoặc entry mã hóa đều bị từ chối trước khi sidecar chạy. Archive lại từ TIA và kiểm tra nguồn file.' },
  'INTAKE-E007': { severity: 'error', title: 'Archive vượt giới hạn intake', hint: 'File/entry/tổng giải nén khai báo/tỉ lệ nén vượt trần cấu hình (mặc định 1 GiB, 100.000 entry, 4 GiB giải nén, 100:1) — dấu hiệu zip bomb hoặc archive quá lớn cho intake. Kiểm tra file gốc, không nới trần lặng lẽ.' },
  'INTAKE-E008': { severity: 'error', title: 'Sidecar rung từ chối file archive', hint: 'Rung báo file không đọc được/không hỗ trợ (message gốc giữ trong chi tiết). Kiểm tra định dạng/version TIA của archive; exporter Openness vẫn là đường chuẩn dự phòng.' },
  'INTAKE-E009': { severity: 'error', title: 'Chạy sidecar rung thất bại (spawn/timeout/hủy/vượt trần output/exit lạ)', hint: 'Xem chi tiết kèm theo: timeout mặc định 120 s, stdout ≤ 64 MiB, stderr ≤ 1 MiB. Thử lại với file nhỏ hơn hoặc kiểm tra binary/quyền thực thi; VCS không sinh kết quả giả.' },
  'INTAKE-E010': { severity: 'error', title: 'JSON stdout của sidecar rung sai schema', hint: 'Output sidecar là dữ liệu ngoài và phải qua zod schema chặt; trường lạ/thiếu/sai kiểu không vào model. Kiểm tra version rung khớp manifest, ghi lại stdout để đối chiếu.' },
  'INTAKE-E011': { severity: 'error', title: 'File gốc thay đổi trong lúc intake hoặc bản sao tạm lệch hash', hint: 'Hash gốc trước/sau không khớp nên kết quả bị hủy. Đóng chương trình đang sửa file, archive lại rồi inspect lại.' },
  'INTAKE-E012': { severity: 'error', title: 'File đầu vào intake không tồn tại/không phải file thường/không đọc được', hint: 'Kiểm tra đường dẫn file archive; thư mục, symlink tới ngoài phạm vi, FIFO/device không được inspect trực tiếp.' },
  'INTAKE-E013': { severity: 'error', title: 'Nền tảng/arch không có entry sidecar rung trong manifest', hint: 'Đóng gói binary rung cho đúng platform/arch kèm SHA-256 đã verify vào manifest, hoặc chạy intake trên nền tảng đã đóng gói.' },
  'INTAKE-E014': { severity: 'error', title: 'Rung báo diagnostic mức error khi đọc archive', hint: 'Message + mã gốc của rung giữ nguyên trong chi tiết; phần liên quan không được coi là đã đọc. Đối chiếu exporter Openness trước khi kết luận.' },
  'INTAKE-W001': { severity: 'warning', title: 'Block know-how-protected là opaque, logic không được đọc', hint: 'Block protected chỉ hiện tên/kind/number + diagnostic; interface đầy đủ chỉ có qua exporter Openness. Không suy đoán logic/hằng số protected.' },
  'INTAKE-W002': { severity: 'warning', title: 'Archive chỉ hiện trạng thái đã lưu (saved-state-only)', hint: 'File archive giữ các phiên bản cũ của đối tượng; rung chỉ hiện trạng thái đã lưu. Save project trong TIA trước khi archive nếu cần trạng thái mới nhất.' },
  'INTAKE-W003': { severity: 'warning', title: 'Binary rung lấy từ env VCS_RUNG_BIN tường minh (override)', hint: 'Health hiện override để truy vết; binary override vẫn phải khớp SHA-256/kích thước manifest và qua rung doctor. Bỏ env để quay về binary đóng gói.' },
  'INTAKE-W004': { severity: 'warning', title: 'Rung báo diagnostic mức warning khi đọc archive', hint: 'Message + mã gốc của rung giữ nguyên trong chi tiết; đọc kỹ phần không đọc/best-effort trước khi dùng counts/fingerprint.' },
  'INTAKE-E015': {
    severity: 'error',
    title: 'Upload archive vượt trần stream intake',
    hint: 'File tải lên vượt trần byte riêng của route intake (cấu hình được, mặc định theo giới hạn intake). Kiểm tra đúng file archive gốc; không nới trần lặng lẽ, file tạm đã bị xóa và chưa ghi sổ.',
  },
  'INTAKE-E016': {
    severity: 'error',
    title: 'Artifact intake thiếu hoặc hỏng (file gốc/snapshot)',
    hint: 'Mục sổ plc-archive trỏ artifact trong .vcs/artifacts/ nhưng file thiếu hoặc hash không khớp. Khôi phục thư mục .vcs/ từ bản sao của máy đã intake, hoặc upload lại archive; mục sổ giữ nguyên để truy vết.',
  },
  'INTAKE-E017': {
    severity: 'error',
    title: 'Tag staging xung đột hoặc tags.yaml đã đổi từ preview',
    hint: 'Chỉ commit được tag nhóm add đã tick; xung đột tên/địa chỉ/kiểu chờ quyết thủ công và hash tags.yaml đổi giữa preview/commit đều chặn toàn bộ, không ghi file nào. Preview lại rồi chọn lại phần không xung đột.',
  },
  'INTAKE-W005': {
    severity: 'warning',
    title: 'Tag intake không ánh xạ được vào tags.yaml (staging bỏ qua)',
    hint: 'Tag program-scope/interface, thiếu địa chỉ, kiểu UDT/array/struct hoặc tên không hợp lệ không tự đổi tên/kiểu im lặng. Xem lý do từng tag trong preview staging; cần thì khai tay trong tags.yaml hoặc qua exporter Openness.',
  },
  'INTAKE-E018': {
    severity: 'error',
    title: 'Diff tư vấn không hợp lệ (snapshot không so được/baseline treo)',
    hint: 'Chỉ so hai snapshot cùng đường đọc rung (cùng modelVersion/convention); baseline tư vấn trỏ archive đã xóa hoặc fingerprint/hash lệch ghim cũng bị chặn. Intake lại cả hai bằng cùng version rung, hoặc đặt baseline mới từ archive còn trong sổ. Diff chéo định dạng có false diff đã biết, không kết luận tự động.',
  },
  'INTAKE-W006': {
    severity: 'warning',
    title: 'Nhãn evidence-grade tư vấn bị chặn vì độ phủ chưa đủ',
    hint: 'Protected/opaque, diagnostic error/warning, pendingEdits, export không full hoặc version rung lệch đều chặn nhãn evidence-grade; lý do từng mục nằm trong báo cáo diff. Nhãn này chỉ là tư vấn theo độ phủ model rung, không thay baseline/chữ ký FAT và không kết luận FAT.',
  },
  'INTAKE-I001': { severity: 'info', title: 'Rung báo diagnostic mức info khi đọc archive', hint: 'Message + mã gốc của rung giữ nguyên trong chi tiết.' },
});

/** Alarm engine M6 §10.2 (P6.4.1). */
export const ALM_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'ALM-E001': { severity: 'error', title: 'Định nghĩa alarms.yaml không hợp lệ (schema strict)', hint: 'Sửa alarms/alarms.yaml theo schema: khóa lạ là lỗi (kiểm chính tả trường), loại analog bắt buộc limit, deviation bắt buộc setpoint, deadband không lớn hơn limit với deviation/rate. Xem docs/plans/P6.4.1.md mục 4.' },
  'ALM-E002': { severity: 'error', title: 'Trùng id alarm hoặc lớp alarm không tồn tại', hint: 'Đổi id trùng (so không phân biệt hoa/thường) hoặc khai lớp trong classes trước khi tham chiếu.' },
  'ALM-E003': { severity: 'error', title: 'Biểu thức nguồn/suppressWhen của alarm không biên dịch được hoặc sai kiểu', hint: 'source loại analog/rate/deviation phải ra số, discrete/expr/suppressWhen phải ra boolean; kiểm tên tag/$EQ.role trong source.' },
  'ALM-E004': { severity: 'error', title: 'ackWriteTag không tồn tại hoặc không phải Bool', hint: 'ackWriteTag phải là tag Bool có trong catalog; sửa tên hoặc bỏ trường này.' },
  'ALM-E005': { severity: 'error', title: 'Shelve không hợp lệ (alarm không shelvable hoặc thời hạn sai)', hint: 'Chỉ shelve alarm khai shelvable: true với thời hạn dương; muốn shelve thì sửa định nghĩa alarms.yaml (engineer).' },
  'ALM-E006': { severity: 'error', title: 'Ack không hợp lệ ở trạng thái hiện tại', hint: 'Chỉ ack được alarm active-unack hoặc cleared-unack; alarm normal/active-ack không có gì để xác nhận.' },
  'ALM-E007': { severity: 'error', title: 'Alarm không tồn tại', hint: 'Kiểm id alarm trong alarms/alarms.yaml; danh sách hiện hành qua GET /api/v1/alarms.' },
  'ALM-E008': { severity: 'error', title: 'Commit gợi ý alarm xung đột hoặc file đã đổi từ preview', hint: 'Chỉ commit mục preview không conflict và etag alarms.yaml khớp lúc preview; preview lại rồi tick lại, không ghi đè lặng.' },
  'ALM-E009': { severity: 'error', title: 'Yêu cầu hàng loạt hoặc cấu hình alarm không hợp lệ', hint: 'Bulk ack/shelve: bỏ id trùng/rỗng rồi gửi lại (chưa áp dụng mục nào khi yêu cầu sai dạng); sửa cấu hình: kiểm định nghĩa alarms.yaml strict và etag hiện tại.' },
  'ALM-W001': { severity: 'warning', title: 'Gợi ý alarm trùng id hiện có (conflict, không commit được)', hint: 'Đổi id trong alarms.yaml hoặc bỏ mục gợi ý này; preview không tự ghi đè định nghĩa đang chạy.' },
  'ALM-W002': { severity: 'warning', title: 'Ghi ackWriteTag thất bại', hint: 'Ack đã ghi lịch sử nhưng ghi tag xác nhận cho PLC lỗi; kiểm quyền ghi/owner của tag và trạng thái controller.' },
});

/** Training engine M6 §10.5 (P6.4.6). */
export const TRN_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'TRN-E001': { severity: 'error', title: 'Định nghĩa training YAML không hợp lệ (schema strict)', hint: 'Sửa training/scenarios/*.yaml, training/actions.yaml hoặc training/model.yaml theo schema: khóa lạ là lỗi (kiểm chính tả trường), response bắt buộc trigger+expect+within, sequence expect ≥2 action không lặp, avoid bắt buộc forbid. Xem docs/plans/P6.4.6.md mục 4.' },
  'TRN-E002': { severity: 'error', title: 'Tham chiếu training không tồn tại hoặc trùng id/tên', hint: 'Khai action trong training/actions.yaml trước khi kịch bản tham chiếu, hoặc đổi id rule/kịch bản/tên action trùng. Không chấm lặng theo tên tag.' },
  'TRN-E003': { severity: 'error', title: 'Phiên training không tồn tại hoặc đã đóng', hint: 'Kiểm id phiên; phiên đã finish/aborted là append-only, không ghi thêm sự kiện — tạo phiên mới nếu cần chạy lại.' },
  'TRN-E004': { severity: 'error', title: 'Sự kiện training không hợp lệ hoặc không khớp action map', hint: 'Sự kiện cần simMs nguyên ≥0 và đúng dạng action/alarm/tag, hoặc tagWrite/ackAlarm/faceplate khớp một action đã khai trong training/actions.yaml.' },
  'TRN-E005': { severity: 'error', title: 'Mô hình chưa được phê duyệt cho huấn luyện chính thức (modelApproved)', hint: 'Engineer duyệt training/model.yaml (modelApproved: true kèm approvedBy/approvedAt) trước khi tạo phiên official; phiên practice vẫn chạy được và ghi rõ official=false, không phải bằng chứng chính thức.' },
  'TRN-E006': { severity: 'error', title: 'Ghi file training xung đột etag hoặc đường dẫn không an toàn', hint: 'Nạp lại file để lấy etag hiện tại rồi ghi lại; chỉ ghi trong training/ của dự án, không symlink/traversal/.vcs. Không ghi đè lặng.' },
  'TRN-E007': { severity: 'error', title: 'Trainee ghi sự kiện trực tiếp qua API bị từ chối (nguồn sự kiện tin cậy)', hint: 'Trainee không ghi sự kiện trực tiếp qua API kể cả kind thô tagWrite/ackAlarm/faceplate (khai báo không phải thao tác thật, simMs backdate được); hãy thao tác HMI/faceplate/ack alarm thật, hệ thống tự nối operator log/alarm history/journal. Instructor/engineer ghi hộ/replay vẫn qua API. Xem docs/plans/P6.4.7.md Q1.' },
  'TRN-E008': { severity: 'error', title: 'Lệnh instructor không thực thi được trên mô phỏng hiện tại', hint: 'Kiểm phiên còn running, commandId không trùng payload khác, project có plant/sim hook cho tiêm lỗi/freeze/checkpoint và controller hỗ trợ snapshot; lệnh chưa áp dụng gì khi báo lỗi này. Xem docs/plans/P6.4.7.md Q2.' },
  'TRN-E009': { severity: 'error', title: 'Checkpoint/debrief training lệch hash hoặc không xóa được', hint: 'Verify tính lại điểm/events/hash: lệch nghĩa dữ liệu DB đã bị sửa ngoài đường append-only — giữ nguyên bằng chứng, kiểm backup/audit, không sinh đè lặng. Xóa checkpoint/debrief chỉ engineer kèm lý do. Xem docs/plans/P6.4.7.md Q3.' },
});

/** Pack/Library Manager (M6 §11.4, P6.5.1 Q1–Q3=A). PCK-W002 giữ đúng
 * nghĩa spec §11.4: trùng id giữa các nguồn. Chưa PKI — hash là mỏ neo
 * duy nhất (docs/open-questions.md/OQ-662). */
export const PCK_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'PCK-E001': { severity: 'error', title: 'pack.yaml/packs.lock.yaml không hợp lệ (schema strict)', hint: 'Sửa pack.yaml theo schema: id a-z0-9-, version semver x.y.z, title vi/en, provides ít nhất một loại glob tương đối, checksums {algorithm: sha256, file: SHA256SUMS}; khóa lạ là lỗi (kiểm chính tả trường). packs.lock.yaml hỏng cũng mã này — không sửa tay hash, bật lại pack để ghi lock đúng. Xem docs/plans/P6.5.1.md Q1/Q2.' },
  'PCK-E002': { severity: 'error', title: 'Nội dung pack không khớp provides khai báo', hint: 'Mọi glob provides phải khớp ít nhất một file thật và mọi file nội dung phải thuộc ít nhất một glob (trừ pack.yaml/SHA256SUMS/README.md/CHANGELOG.md/LICENSE ở gốc). Thêm glob đúng loại hoặc bỏ file lạ khỏi pack.' },
  'PCK-E003': { severity: 'error', title: 'Checksum pack lệch/thiếu/thừa (SHA256SUMS)', hint: 'SHA256SUMS bắt buộc liệt kê mọi file trừ chính nó, dạng "<sha256>  <đường tương đối>". Lệch nghĩa file đã bị sửa sau khi đóng gói — đóng gói lại từ nguồn tin cậy, không sửa SHA256SUMS cho khớp file lạ. Chưa PKI nên sửa đồng bộ cả file+SHA256SUMS+lock thì hash vẫn khớp (OQ-662).' },
  'PCK-E004': { severity: 'error', title: 'File không được phép trong data pack (executable/đuôi lạ)', hint: 'Chỉ data pack YAML/JSON/SVG/PNG/JPEG/WebP/GIF/GLB/MD/TXT/CSV. Mã thực thi (.exe/.dll/.sh/.js/.ts/.ps1/.bat/.node/.wasm…) và file không đuôi bị từ chối — pack mã chỉ là built-in của VCS.' },
  'PCK-E005': { severity: 'error', title: 'Nội dung file pack không khớp định dạng khai theo đuôi', hint: 'Ảnh/GLB kiểm magic bytes (GLB thêm version 2 + length khớp file), YAML/JSON phải parse được, SVG phải qua sanitizer strict (script/handler/external ref/CSS-escape bị từ chối). Đổi đuôi cho khớp nội dung thật hoặc thay file đúng định dạng.' },
  'PCK-E006': { severity: 'error', title: 'Tạo pack từ dự án bị từ chối vì nguy cơ rò secret/file cấm', hint: 'Loại .vcs/.git/fixtures-real/node_modules/*.env*/*secret*/*.pem/*.key và file chứa mẫu token/khóa riêng/mật khẩu khỏi lựa chọn. Lỗi chỉ nêu file + loại mẫu, không in giá trị secret. Kiểm lại file trước khi chia sẻ pack.' },
  'PCK-E007': { severity: 'error', title: 'Hash pack lệch ghim packs.lock.yaml', hint: 'Pack trên đĩa khác bản đã ghim (sửa tay lock, thay file, sửa SHA256SUMS). Pack không được dùng lặng: kiểm nguồn thay đổi, rồi bật lại tường minh để ghi ghim mới kèm audit, hoặc khôi phục đúng bản đã ghim.' },
  'PCK-E008': { severity: 'error', title: 'Registry pack xung đột không giải quyết được', hint: 'Cùng id+version+nguồn nhưng khác hash, hoặc thư mục libraries/packs sai cấu trúc <id>/<version>. Đổi version cho bản khác nội dung hoặc dọn thư mục trùng; VCS không chọn bừa một bản.' },
  'PCK-E009': { severity: 'error', title: 'Pack phụ thuộc/yêu cầu version không thỏa', hint: 'requires.vcs phải thỏa version VCS hiện tại và requires.packs phải có mặt đúng khoảng version trong registry trước khi bật. Cài/bật pack phụ thuộc trước, hoặc dùng bản pack tương thích.' },
  'PCK-E010': { severity: 'error', title: 'Thao tác pack không thực thi được/không atomic', hint: 'Kiểm pack còn tồn tại, preview nâng cấp còn khớp hash bản mới (tráo bản sau preview bị chặn — preview lại), đĩa còn chỗ và không symlink chặn đường ghi. Thao tác lỗi không để lại partial-write: trạng thái cũ giữ nguyên.' },
  'PCK-W001': { severity: 'warning', title: 'Pack chưa có chữ ký PKI — hash là mỏ neo duy nhất', hint: 'Checksum/lock phát hiện sửa lệch một phía nhưng không chứng minh nguồn gốc: ai sửa đồng bộ pack+SHA256SUMS+lock thì vẫn khớp. Chỉ cài pack từ nguồn tin cậy; PKI chờ quyết định D-018 (OQ-662).' },
  'PCK-W002': { severity: 'warning', title: 'Trùng id pack giữa các nguồn — chọn theo ưu tiên dự án > workspace > built-in', hint: 'Bản thắng ưu tiên là bản dùng khi bật; bản thua hiện trạng thái shadowed, không dùng lặng. Muốn dùng bản nguồn thấp hơn: gỡ/đổi tên bản nguồn cao hơn hoặc nâng cấp tường minh.' },
  'PCK-W003': { severity: 'warning', title: 'Pack đã ghim trong lock không còn ở nguồn đã ghim', hint: 'VCS không tự rơi xuống bản nguồn khác (version/hash khác ghim). Khôi phục pack vào đúng nguồn, hoặc bật lại tường minh bản còn lại để cập nhật lock kèm audit, hoặc gỡ khỏi lock.' },
});

/** Process Model Kit + Equipment Model DSL (M6 §11.1, P6.5.2 Q1–Q3=A;
 * P6.5.3 Q1–Q3=A thêm canvas/shadow/historian E012/E013/W004).
 * PRC-E010/E011 giữ đúng nghĩa spec §11.1/§17: vòng đại số / đơn vị.
 * Chưa modelApproved — PRC-W001 trên mọi lượt chạy/shadow/historian. */
export const PRC_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'PRC-E001': { severity: 'error', title: 'process.yaml/equipment DSL không hợp lệ (YAML/schema strict)', hint: 'Sửa theo schema strict: khóa lạ là lỗi (kiểm chính tả trường), alias/anchor/custom tag/trùng khóa bị từ chối, số phải hữu hạn (.nan/.inf không hợp lệ). Xem docs/plans/P6.5.2.md mục 3 + docs/skills/SKILL-process-modeling.md.' },
  'PRC-E002': { severity: 'error', title: 'Tham chiếu process treo/trùng hoặc khối ngoài catalog', hint: 'Kiểm id khối/output/input không trùng, tham chiếu block.output/@EQ.obs/input:name tồn tại, cổng đầu vào đúng tên catalog, type thuộc 23 khối process-kit. Khối mới phải vào engine + catalog có test, không chế trong YAML.' },
  'PRC-E003': { severity: 'error', title: 'Tham số khối/model không hợp lệ (thiếu/thừa/kiểu/range)', hint: 'Params lạ là lỗi; kiểm kiểu + range từng khối (tau/delay > 0, lo <= hi, on > off, ratio/effectiveness 0..1, bảng Lookup1D x tăng nghiêm ngặt). $param phải khai ở params toàn cục; duration dạng 500ms/4s/2m.' },
  'PRC-E004': { severity: 'error', title: 'Biểu thức process/DSL không biên dịch được hoặc không thuần', hint: 'Expr/DSL chỉ dùng @vcs/expr thuần: biến đã khai (cổng/params/state/role/fault), cấm hàm history prev/rose/fell/changed/since trong đồ thị (đánh giá hai pha) và hàm lạ. Chia cho 0 cho 0 theo ngữ nghĩa SCL của expr — muốn chặn thì kiểm mẫu số trong biểu thức.' },
  'PRC-E005': { severity: 'error', title: 'Giá trị process không hữu hạn khi chạy (NaN/Infinity/overflow)', hint: 'Run dừng tại khối/bước nêu trong thông báo, không lan giá trị hỏng. Kiểm hệ số khuếch đại vòng phản hồi, PowerLaw với flow lớn, Product/Expr tràn số, đầu vào ngoài quá lớn.' },
  'PRC-E006': { severity: 'error', title: 'Vượt trần process chống DoS (khối/bước/thời gian/bảng)', hint: 'Trần: 500 khối, 100.000 bước, công việc chạy (khối + biểu thức) 5.000.000, tổng ký tự biểu thức 100.000, series 200.000 điểm, Lookup1D 1.000 điểm, StateMachine 64 trạng thái, YAML 1 MiB; golden DSL cùng trần công việc 5.000.000. Giảm duration/tăng stepMs/chia đồ thị; vượt trần không bị cắt cụt lặng.' },
  'PRC-E007': { severity: 'error', title: 'Golden equipment DSL lệch timeline hoặc hash', hint: 'Timeline chạy thật khác expect hoặc hash canonical không khớp (sửa tay model/expect mà không cập nhật hash). Tính tay lại kỳ vọng hoặc sửa model rồi đóng gói lại kèm hash mới; không sửa expect cho xanh không lý do.' },
  'PRC-E008': { severity: 'error', title: 'Equipment Model DSL sai ngữ nghĩa (role/state/observable/gán kiểu)', hint: 'Role DI/AI bắt buộc output expr, role đầu vào cấm output; tên role/param/state/observable/fault không trùng và không đè biến hệ thống; set chỉ gán state đã khai đúng kiểu; preset chỉ trỏ fault đã khai.' },
  'PRC-E009': { severity: 'error', title: 'Pack chứa equipment DSL thiếu golden — chặn cài/bật', hint: 'Mỗi equipment-models/*.yaml kind equipmentModelDsl phải kèm golden timeline + hash và validator chạy đạt khi cài/bật/nâng cấp pack. Bổ sung golden tính tay/đối chiếu độc lập rồi đóng gói lại.' },
  'PRC-E010': { severity: 'error', title: 'Vòng đại số trong đồ thị process', hint: 'Chu trình chỉ gồm khối không trạng thái không giải được tất định. Chèn khối trạng thái có ý nghĩa vật lý vào vòng (FirstOrderLag/DeadTime/Integrator/MassBalance…) hoặc cắt vòng bằng đầu vào ngoài.' },
  'PRC-E011': { severity: 'error', title: 'Đơn vị process thiếu hoặc lệch', hint: 'outputs[].unit bắt buộc; hai đầu vào Sum/Mixer/Switch/TemperatureMix/HeatExchanger phải cùng đơn vị khi biết; đơn vị khai phải khớp đơn vị suy được. Engine không đổi đơn vị lặng và Gain giữ nguyên đơn vị — đổi đơn vị bằng Expr/Product/Lookup1D hệ số tường minh + khai unit đích ở khối đó (mbar/bar, t/h/kg/s); MassBalance suy khối lượng từ inflow t/h→t, kg/h→kg.' },
  'PRC-W001': { severity: 'warning', title: 'Mô hình quá trình chưa modelApproved — không dùng FAT/training official', hint: 'Kết quả step-test/golden chỉ tham khảo/practice cho tới khi kỹ sư quá trình duyệt mô hình + dải hiệu chỉnh. Không ghi kết quả process vào bằng chứng FAT hay chấm huấn luyện chính thức.' },
  'PRC-W002': { severity: 'warning', title: 'Đầu vào ngoài @EQ.obs cần cấp giá trị khi chạy, đơn vị chưa kiểm tĩnh', hint: 'Validate tĩnh không có giá trị/đơn vị observable thiết bị; cấp giá trị qua step-test/API/CLI --input và đối chiếu đơn vị bằng review. Chạy thiếu giá trị là lỗi, không mặc định 0 lặng.' },
  'PRC-W003': { severity: 'warning', title: 'MassBalance chạm kẹp capacity/0 — khối lượng thừa/thiếu bị cắt', hint: 'Mức chạm trần/sàn nên phần dòng vượt bị cắt khỏi mô hình. Kiểm capacity/dòng vào-ra; nếu tràn thật là hiện tượng cần mô hình, thêm khối/đầu ra tràn tường minh thay vì để kẹp lặng.' },
  'PRC-E012': { severity: 'error', title: 'Shadow binding đích/nguồn không tồn tại hoặc sai loại (P6.5.3)', hint: 'shadow.inputs name phải là đầu vào khai/@EQ.obs của đồ thị, nguồn tag phải tồn tại kiểu số/Bool, nguồn thiết bị + observable phải thuộc plant, links[].to EQ.role phải tồn tại; đầu vào cần giá trị mà thiếu binding/default là lỗi, không mặc định 0 lặng. Shadow chỉ đọc — sửa binding trong process.yaml/canvas, link không bao giờ ghi thiết bị.' },
  'PRC-E013': { severity: 'error', title: 'Historian CSV/mapping không hợp lệ (P6.5.3)', hint: 'Kiểm trần byte/hàng/cột/ô, header không trùng, cột thời gian tăng nghiêm ngặt (trùng/lùi là lỗi nêu hàng), ô cột đã map phải là số hữu hạn, mapping cột→input/probe không trùng và đích tồn tại. CSV là dữ liệu không tin cậy: công thức trong ô không được thực thi, xuất báo cáo chống CSV injection.' },
  'PRC-W004': { severity: 'warning', title: 'Process shadow bị cô lập — sim chính vẫn chạy, kết quả shadow không tin cậy (P6.5.3)', hint: 'Shadow dừng do lỗi/NaN/thiếu giá trị đầu vào/quá trần công việc; mô phỏng chính, tag, journal và snapshot không bị ảnh hưởng. Sửa binding/đồ thị (etag mới) hoặc reset sim để shadow dựng lại; không dùng probe/trend/alarm gợi ý cũ làm bằng chứng FAT (PRC-W001).' },
});

/** 3D twin read-only (M6 §12, P6.6.1 Q1–Q3=A). Twin chỉ quan sát:
 * không mã nào cho phép ghi tag/lệnh từ twin; GLB/twin.yaml là dữ
 * liệu không tin cậy nên validator chặn trước renderer. */
export const TWN_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'TWN-E001': { severity: 'error', title: 'twin.yaml không hợp lệ (YAML/schema strict)', hint: 'Sửa theo schema strict: khóa lạ là lỗi (kiểm chính tả trường), alias/anchor/custom tag/trùng khóa/__proto__ bị từ chối, số phải hữu hạn (.nan/.inf không hợp lệ), node id không trùng. Xem docs/plans/P6.6.1.md + docs/skills/SKILL-3d-twin.md.' },
  'TWN-E002': { severity: 'error', title: 'GLB chứa tham chiếu ngoài hoặc data URI độc/quá lớn', hint: 'Model phải tự chứa để offline + hash kiểm được: buffer chỉ BIN nhúng, image chỉ bufferView hoặc data:image png/jpeg/webp base64 nhỏ magic khớp mime. URI http/file/đường dẫn, buffer data URI, mime lạ bị từ chối — đóng gói lại GLB tự chứa ở pipeline ngoài, không nới validator.' },
  'TWN-E003': { severity: 'error', title: 'GLB cấu trúc/accessor/bufferView/extension không hợp lệ', hint: 'Kiểm chunk JSON/BIN, accessor count/componentType/bufferView nằm trọn trong BIN, chỉ số node/mesh/material/texture trong phạm vi, cây node không chu trình/trùng con. Sparse accessor và extension bắt buộc chưa hỗ trợ (Draco/meshopt/KTX2) bị từ chối tường minh tới khi có decoder + test.' },
  'TWN-E004': { severity: 'error', title: 'Vượt ngân sách cứng 3D twin (file/tam giác/texture/node)', hint: 'Trần tổng toàn scene (gồm clone/instance/nhiều instance cùng model): byte GLB 50 MiB, 1.000.000 tam giác vẽ, 3.000.000 đỉnh vẽ, 5.000 primitive, 64 texture, dimension 4096, tổng 32 Mpx texture, accessor byte 50 MiB, 256 instance, 2.000 node twin, 500 behavior, YAML 1 MiB. Đơn giản hóa model/texture ở pipeline ngoài; vượt trần không bị cắt cụt lặng và không sửa hằng cho qua.' },
  'TWN-E005': { severity: 'error', title: 'Binding twin đích không tồn tại hoặc sai đơn vị', hint: 'equipment/tag/alarmId phải tồn tại trong catalog dự án, modelNode phải có trong GLB, đơn vị khai phải khớp đơn vị catalog khi cả hai biết. Sửa twin.yaml hoặc catalog; twin không đoán đích từ tên node và không tô màu mặc định che binding hỏng.' },
  'TWN-E006': { severity: 'error', title: 'Model ref twin không giải được hoặc thoát phạm vi', hint: 'Model chỉ là asset dự án dưới twin/ (twin/models/*.glb), pack:<pack-id>/<path>.glb từ pack đã bật/built-in, hoặc đường tương đối trong chính pack chứa twin.yaml. Đường tuyệt đối/traversal/symlink thoát gốc/model vắng bị từ chối.' },
  'TWN-W001': { severity: 'warning', title: '3D twin chỉ quan sát read-only — không phải bằng chứng FAT', hint: 'Màu/trạng thái node theo tag/alarm mô phỏng; fixture synthetic không thay mô hình hiện trường thật (X-011), pack/model chưa PKI (hash là mỏ neo duy nhất). Nghiệm thu dựa HMI/faceplate/alarm/FAT procedure, không dựa ảnh/màu 3D.' },
  'TWN-W002': { severity: 'warning', title: 'Node twin không có binding thiết bị/tag/alarm', hint: 'Gán equipment/tag/alarmId cho node, hoặc khai decorative: true nếu node chỉ trang trí. Node unbound hiện màu/trạng thái riêng và vào Problems, không im lặng như thiết bị bình thường.' },
  'TWN-E007': { severity: 'error', title: 'Scene twin nhiều model/instance không hợp lệ', hint: 'Khai đúng một dạng scene.model (một model, tương thích P6.6.1) hoặc scene.models[] instance id duy nhất; node nhiều instance phải khai modelInstance tường minh trỏ instance tồn tại, node id duy nhất toàn cục, transform vị trí/góc/tỉ lệ hữu hạn trong trần (tỉ lệ 0/âm/khổng lồ bị từ chối). Pin sha256 lệch byte GLB/pack winner hiện hành: kiểm pack đã bật đúng bản hoặc cập nhật pin sau khi xác nhận model mới. Xem docs/plans/P6.6.2.md.' },
  'TWN-E008': { severity: 'error', title: 'Behavior twin khai báo không hợp lệ hoặc xung đột', hint: 'Behavior id duy nhất, node đích tồn tại; rotate đúng một trong speedDegPerSec/tag, enableTag (nếu có) là tag Bool tồn tại, scaleDegPerSecPerUnit chỉ đi với tag tốc độ, khác 0 và |scale| ≤ 3600, alarmBlink đúng một trong alarmId/tag; tag/alarm đích tồn tại đúng loại (số cho rotate/valve/tankLevel/translate, Bool cho alarmBlink/visibility/hotspot, mọi loại cho label) và đơn vị khớp catalog; inputMin < inputMax; label template đúng một {value}; hai behavior cùng node+property (rotation/position trục, scaleY, color, visibility, label, hotspot) bị từ chối khai báo — gộp hoặc bỏ một behavior, twin không chọn thắng lặng. Behavior chỉ hiển thị read-only, không ghi tag/lệnh.' },
  'TWN-W004': { severity: 'warning', title: 'Behavior twin đầu vào runtime không hợp lệ — đã cô lập', hint: 'Tag thiếu/NaN/Infinity/sai loại, tốc độ hiệu dụng rotate (tag × scaleDegPerSecPerUnit, cổng enableTag) vượt ±3600 °/s hoặc enableTag hỏng/thiếu/sai kiểu Bool, đoạn lịch sử rotate hỏng (đoạn đó tính tốc độ 0, đoạn hiện tại hỏng thì cô lập rotate) hoặc simTime không hữu hạn: behavior đó không áp transform/màu/nhãn hỏng, scene và behavior khác vẫn chạy, không transform NaN lọt renderer. Kiểm tag binding/giá trị mô phỏng; đây là cảnh báo hiển thị, không phải lệnh điều khiển hay bằng chứng FAT.' },
  'TWN-E009': { severity: 'error', title: 'Trạng thái xem twin (bookmark/đo) không hợp lệ', hint: 'Bookmark twin/bookmarks.yaml: id duy nhất, tên/camera hữu hạn trong trần, ref node/instance phải tồn tại trong twin.yaml, bookmark chứa ref internal phải khai internal: true (vai witness/trainee bị lọc hẳn bookmark internal phía server), trần 100 bookmark. Đo khoảng cách: điểm hữu hạn |tọa độ| ≤ 100000, tỉ lệ scene.measure.metersPerUnit trong (0, 1000000] — tỉ lệ 0/âm/NaN bị chặn, không hiện số đo giả. Bookmark/đo là trạng thái xem read-only, không ghi tag/journal/lệnh. Xem docs/plans/P6.6.3.md.' },
  'TWN-W005': { severity: 'warning', title: 'Rotate twin thiếu lịch sử tốc độ — tích phân từ mẫu đầu', hint: 'Rotate theo tag tích phân từng đoạn từ lịch sử mẫu tốc độ (journal/quan sát): trước mẫu đầu tiên tốc độ tính 0, giữa các mẫu giữ tốc độ mẫu cuối, đoạn hỏng tốc độ 0 kèm TWN-W004. Mở màn twin giữa chừng chạy thì góc bắt đầu từ phase tại lần quan sát đầu — twin không đoán quá khứ; muốn góc tuyệt đối từ đầu run cần lịch sử journal đầy đủ từ simTime 0. Xem docs/plans/P6.6.3.md mục 3.2.' },
  'TWN-W003': { severity: 'warning', title: '3D twin đang giảm chất lượng hoặc fallback 2D/list', hint: 'Máy yếu/không WebGL/context lost: pixelRatio/shadow/hiệu ứng giảm theo FPS đo hoặc danh sách node 2D thay canvas, trạng thái/giá trị/faceplate vẫn dùng được. Kiểm GPU/trình duyệt nếu cần chất lượng đầy đủ; không tắt cảnh báo bằng cách ép render.' },
});

/** Mã P7.0 signal-contract/role registry (M7 §5, §16). */
export const SIG_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'SIG-E001': { severity: 'error', title: 'Role chưa đăng ký / namespace chưa đăng ký / deprecated', hint: 'Đăng ký role trong registry core @vcs/schemas (tăng registryVersion minor) hoặc dùng role thay thế.' },
  'SIG-E002': { severity: 'error', title: 'Role/binding/modelRoleMap khai trùng', hint: 'Mỗi role ID, (equipment, role) và (model, localRole) chỉ khai một lần.' },
  'SIG-E003': { severity: 'error', title: 'Signal contract/registry vi phạm schema strict v1', hint: 'Sửa theo schema v1 strict; thêm trường phải tăng schemaVersion + migration, không invert ở contract/binding.' },
  'SIG-E004': { severity: 'error', title: 'Pack không phải core khai role mới', hint: 'Role mới chỉ vào registry core bằng PR, tăng minor (D2).' },
  'SIG-E005': { severity: 'error', title: 'valueKind/direction/primaryOwner lệch registry', hint: 'Khai đúng valueKind/direction của role; chủ ghi chuẩn suy từ direction.' },
  'SIG-E006': { severity: 'error', title: 'Analog thiếu engineering/unit/provenance hoặc unit lệch role', hint: 'Khai engineering {type,unit,range}, conversion tường minh và provenance; v1 không tự convert unit.' },
  'SIG-E007': { severity: 'error', title: 'Range/limits không finite, min ≥ max hoặc ngoài range', hint: 'Range finite min < max; limits cùng engineering unit, low < high, trong range.' },
  'SIG-E008': { severity: 'error', title: 'Conversion không hỗ trợ / identity lệch range (AF01-like)', hint: 'Khai linear với raw/engineering range đúng; không đọc raw như engineering.' },
  'SIG-E009': { severity: 'error', title: 'Giá trị sai kiểu/không finite/ngoài dải khi decode/encode', hint: 'Không clamp/extrapolate im lặng; kiểm scaling, sensor và giá trị đặt.' },
  'SIG-E010': { severity: 'error', title: 'Binding thiếu/ambiguous/cặp fault-healthy chưa khai quan hệ', hint: 'Binding trỏ equipment/tag/role tồn tại; cặp fault/healthy phải khai relatedRoleIds.' },
  'SIG-E011': { severity: 'error', title: 'Nguồn ghi xung đột: nhiều primary/scene liên tục/capability lệch', hint: 'Một primary writer theo chiều; scene chỉ seed; generator/injector cần capability tường minh.' },
  'SIG-E012': { severity: 'error', title: 'State profile không hợp lệ/mâu thuẫn', hint: 'Required/fault role tồn tại, priority duy nhất, không fallback stopped.' },
  'SIG-E013': { severity: 'error', title: 'schemaVersion/extension mustUnderstand không hỗ trợ, thiếu migration', hint: 'Chỉ v1; thêm trường/extension mustUnderstand:true phải tăng version + migration.' },
  'SIG-E014': { severity: 'error', title: 'Element assembly không hợp lệ (part/sub-slot/mapping)', hint: 'Chỉ identity/machineClass/behavior/mapping/assembly; nameplate/LOTO/checklist thuộc P7.5.' },
  'SIG-E015': { severity: 'error', title: 'Đổi nghĩa role ID đã phát hành', hint: 'Tạo ID mới, ID cũ deprecated + replacedBy (D2).' },
  'SIG-W002': { severity: 'warning', title: 'State suy luận unknown (thiếu/không usable/không rule khớp)', hint: 'Kiểm binding/quality/forced; unknown không phải stopped.' },
});

/** Mã P7.1 element/gate thư viện (M7 §6, §16). */
export const LIB_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'LIB-E001': { severity: 'error', title: 'Element vi phạm schema v1 strict / id lệch family', hint: 'Sửa theo element schema v1; trường lạ bị từ chối, thêm trường phải tăng schemaVersion + migration.' },
  'LIB-E002': { severity: 'error', title: 'Role element không có trong registry r1 / deprecated / khai trùng', hint: 'Dùng role registry r1; role mới qua PR registry minor (D2).' },
  'LIB-E003': { severity: 'error', title: 'Node động thiếu pivot/axis/baseRotation, axis không đơn vị, pivot lệch > 1 mm', hint: 'Pivot tại tâm khớp, axis đơn vị, baseRotationDeg = 0; build lại GLB nếu pivot lệch.' },
  'LIB-E004': { severity: 'error', title: 'Coupling ratio sai / trỏ node lạ / chuỗi vòng', hint: 'Ratio khác 0, |ratio| ≤ 100, coupling là cây về node gốc.' },
  'LIB-E005': { severity: 'error', title: 'Assembly T2 sai cấu trúc modules', hint: 'Đúng một start, một end, ≥1 repeat, ≤1 fit; chiều dài là tham số instance.' },
  'LIB-E006': { severity: 'error', title: 'Anchor/port trùng id, direction không đơn vị, clearance sai', hint: 'Id duy nhất, direction đơn vị, clearance chỉ tham chiếu anchor/port đã khai.' },
  'LIB-E007': { severity: 'error', title: 'GLB vượt ngân sách K4 / extension lạ / số đo thật lệch khai báo', hint: 'Trần 20k tam giác (crusher/mill 40k), ≤2 MB/GLB; pipeline ghi số đo thật.' },
  'LIB-E008': { severity: 'error', title: 'Behavior/processLayer không hợp lệ hoặc đầu vào ngoài dải bị cô lập', hint: 'Behavior chỉ đọc role đã khai; ngoài dải không clamp; R3 cần displayScale + label.' },
  'LIB-E009': { severity: 'error', title: 'Provenance thiếu build-meta / standard chưa duyệt golden owner', hint: 'Khai build-meta pipeline; standard chỉ sau biên bản duyệt K1.' },
  'LIB-E010': { severity: 'error', title: 'Chuỗi giống tag dự án trong element', hint: 'Element chỉ chứa role; tag thuộc binding instance.' },
  'LIB-E011': { severity: 'error', title: 'Template/instance vi phạm schema strict', hint: 'Sửa theo template schema v1; trường lạ bị từ chối.' },
  'LIB-E012': { severity: 'error', title: 'Slot/parameter/item trùng id', hint: 'Mọi phần tử mảng có id duy nhất (PD-2).' },
  'LIB-E013': { severity: 'error', title: 'Slot max>1 thiếu indexPattern', hint: 'Khai indexPattern vd BC{index:02d}.' },
  'LIB-E014': { severity: 'error', title: 'Cardinality vi phạm', hint: 'Số item on trong [min,max]; vi phạm chặn lưu.' },
  'LIB-E015': { severity: 'error', title: 'allowedElements không có trong pack', hint: 'Dùng element đã đăng ký hoặc thêm element qua pipeline.' },
  'LIB-E016': { severity: 'error', title: 'Topology trỏ slot/port lạ', hint: 'from/to dạng <slot>.<port> tồn tại.' },
  'LIB-E017': { severity: 'error', title: 'Topology chu trình không khai cycle', hint: 'Khai cycle:true cho cạnh vòng.' },
  'LIB-E018': { severity: 'error', title: 'Interface attachTo không phải slot supplied / role sai', hint: 'Interface role interface.* gắn slot supplied (CP-1).' },
  'LIB-E019': { severity: 'error', title: 'Rule template vi phạm', hint: 'Sửa tham số/slot theo rule; không tự sửa.' },
  'LIB-W011': { severity: 'warning', title: 'Tổ hợp option > 64', hint: 'Cảnh báo P7.2a; chặn cứng P7.9.' },
  'LIB-W012': { severity: 'warning', title: 'Size ngoài dải, dùng class biên', hint: 'Nearest + nhãn ngoài dải; không scale méo.' },
  'LIB-W013': { severity: 'warning', title: 'Chồng lấn vị trí layout', hint: 'Cảnh báo, không tự đẩy; override transform.' },
});

/** Mã P7.2a overlay (M7 §7, §16). */
export const OVL_CATALOG: DiagnosticCatalog = defineDiagnostics({
  'OVL-E001': { severity: 'error', title: 'Path overlay dùng chỉ số mảng / không hợp lệ', hint: 'Dùng khóa id: slots[id=conveyor].items[id=BC02].state.' },
  'OVL-E002': { severity: 'error', title: 'Path overlay không tồn tại trong base', hint: 'Override trỏ node có thật; thêm mới dùng add.' },
  'OVL-E003': { severity: 'error', title: 'add trùng id / thiếu id', hint: 'Phần tử thêm có id duy nhất trong mảng.' },
  'OVL-E004': { severity: 'error', title: 'remove thiếu reason', hint: 'reason bắt buộc với remove và đổi binding.' },
  'OVL-E005': { severity: 'error', title: 'Base sha256 lệch bản ghim', hint: 'Nạp đúng base đã ghim hoặc nâng version 3-way có duyệt.' },
  'OVL-E006': { severity: 'error', title: 'Version base không tìm thấy', hint: 'Kiểm tra base id/version trong pack lock.' },
  'OVL-W001': { severity: 'warning', title: 'Fork metric > 30%, khuyến nghị fork template', hint: 'Không tự fork; kỹ sư quyết định fork hay giữ overlay.' },
});

/** Regex quét mã chẩn đoán: tiền tố 2–4 chữ hoa, rồi -E/-W/-L/-P/-S/-T/-U/-I, rồi 3 chữ số.
 * Mở rộng cho SCL (L/P/U) để `gen-diagnostics --check` kiểm được mã SCL dùng
 * trong parser (không thì mã lạ lọt qua im lặng); P1.3 thêm T/S cho typecheck
 * (OQ-107); P2.6 thêm I cho mã info IO-I001; P4.8 thêm HMI-EXPORT-NNN
 * (mã import/export của designer, dạng dài hơn mẫu chuẩn); P6.1.5 thêm
 * DR-001…012 (design review §7.5, không có chữ mức); P6.8.1 thêm
 * INTAKE-E/W/I NNN (mã dài theo plan M6.8). */
export const DIAGNOSTIC_CODE_RE = /\b(?:[A-Z]{2,4}-[EILPSTWU]\d{3}|HMI-EXPORT-\d{3}|DR-\d{3}|INTAKE-[EWI]\d{3})\b/g;
