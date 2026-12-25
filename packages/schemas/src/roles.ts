// Vai trò roles-lite M6 — @vcs/schemas (docs/specs/M6-webapp-spec.md/§3.4,
// P6.0.2, quyết định Q3 2026-12-19: docs/STATE.md/§43).
// Hàm thuần `can(role, action)` theo đúng ma trận §3.4; server (AuthLite)
// và web (P6.0.4+) cùng dùng. Đây KHÔNG phải xác thực doanh nghiệp: token
// vai trò chỉ là rào chắn hiện trường cho witness/trainee qua LAN.

import { z } from 'zod';

export const roleSchema = z.enum(['engineer', 'witness', 'instructor', 'trainee']);
export type Role = z.infer<typeof roleSchema>;
export const ROLES: readonly Role[] = roleSchema.options;

/**
 * Hành động được kiểm quyền. Ánh xạ hàng ma trận §3.4:
 * - viewData: "Xem dữ liệu/ kết quả" (instructor: giới hạn — vẫn `true`
 *   ở tầng này, giới hạn theo phiên huấn luyện ở P6.4.5; trainee: ✘).
 * - editDefinitions: "Sửa định nghĩa (tệp dự án)".
 * - controlSim: "Điều khiển mô phỏng (run/pause/reset/time)".
 * - injectFault: "Tiêm lỗi/ force".
 * - runTests: "Chạy test" (witness chỉ chạy bước FAT được giao →
 *   runFatStep, không chạy suite tùy ý).
 * - runFatStep: "Chạy phiên FAT" phần witness được giao.
 * - signFat: "Ghi kết quả/ ký FAT" (witness: ký + bình luận + punch).
 * - createPunch: tạo punch (witness ✔ theo §3.4; engineer đương nhiên).
 * - operateHmi: "HMI runtime (thao tác)" (witness/instructor: quan sát).
 * - observeHmi: quan sát HMI runtime (mọi vai; trainee thao tác thì
 *   đương nhiên quan sát được màn hình mình vận hành).
 * - writeTag: ghi tag từ UI/HMI (đi cùng operateHmi; instructor ghi qua
 *   force/injectFault, không ghi tag thường).
 * - cancelJob: hủy job (thao tác thay đổi trạng thái hệ thống).
 * - viewAudit: xem audit log (bằng chứng FAT — engineer + witness).
 * - viewAlarms: xem alarm/lịch sử alarm (P6.4.1 Q2=A: cả trainee —
 *   vận hành phải thấy alarm của mình, khác viewData dữ liệu kỹ thuật).
 * - ackAlarm: xác nhận/shelve alarm (engineer/witness/instructor;
 *   trainee chỉ xem, P6.4.1 Q2=A).
 * - viewOperatorLog: đọc/xuất operator action log (P6.4.3 Q2=A:
 *   engineer/witness/instructor; trainee chỉ ghi qua operateHmi/
 *   writeTag, không đọc log — kể cả của mình).
 * - deleteOperatorLog: xóa tường minh operator log (chỉ engineer,
 *   kèm lý do + audit; giữ vô hạn nếu không xóa).
 * - exportTrend: xuất CSV/PNG trend (P6.4.4 Q3=A:
 *   engineer/witness/instructor; trainee xem live nhưng không xuất).
 * - deleteHistory: xóa tường minh lịch sử trend (chỉ engineer, kèm
 *   confirm + lý do + audit; retention không tự xóa ngầm).
 * - manageWorkspace: tạo/mở/đóng/nạp lại/nhân bản/lưu trữ dự án
 *   (P6.0.3 Q1=A: chỉ engineer; witness/instructor xem danh sách qua
 *   viewData, trainee không thấy).
 * - manageTraining: quản trị kịch bản/action map + tạo/chấm phiên
 *   cho trainee (P6.4.6 Q3=A: engineer/instructor).
 * - runTraining: chạy phiên training (engineer/instructor/trainee;
 *   trainee chỉ phiên của mình — ép ở service theo actor).
 * - viewTraining: xem phiên/điểm (mọi vai; trainee chỉ của mình,
 *   witness xem không ghi).
 * - approveTrainingModel: duyệt modelApproved (chỉ engineer —
 *   kỹ sư quá trình duyệt mô hình trước khi chấm chính thức).
 * - deleteTraining: xóa tường minh phiên + kết quả (chỉ engineer,
 *   kèm lý do + audit; giữ vô hạn nếu không xóa).
 * - instructTraining: điều khiển phiên từ instructor station —
 *   kích/hoãn/bỏ timeline, tiêm lỗi, freeze/checkpoint, tin nhắn,
 *   nhận xét debrief (P6.4.7 Q2/Q3=A: engineer/instructor; witness
 *   xem gương, trainee chỉ HMI thô + phiên mình).
 * - viewPacks: xem Library Manager đầy đủ (P6.5.1 Q3=A:
 *   engineer/witness/instructor; trainee chỉ thấy pack đã bật của
 *   dự án mình dạng rút gọn — ép ở service, không qua action này).
 * - managePacks: cài/bật/tắt/gỡ lock/nâng cấp/tạo pack (chỉ
 *   engineer — pack là định nghĩa dùng cho FAT/huấn luyện).
 * - viewProcess: xem đồ thị process/equipment DSL (P6.5.2 Q3=A:
 *   engineer/witness/instructor; trainee không thấy mô hình/golden).
 * - runProcess: chạy step-test/golden chỉ-đọc (engineer/instructor/
 *   witness — phép tính không ghi định nghĩa; ghi process.yaml chỉ
 *   engineer qua editDefinitions; expect golden chi tiết chỉ
 *   engineer/instructor, ép ở service).
 * - viewTwin: xem 3D twin read-only (P6.6.1 Q2=A: mọi vai;
 *   node/ghi chú internal lọc ở service cho trainee/witness, ghi
 *   twin.yaml chỉ engineer qua editDefinitions; twin không có
 *   đường ghi tag/lệnh cho bất kỳ vai nào).
 */
export const actionSchema = z.enum([
  'viewData',
  'editDefinitions',
  'controlSim',
  'injectFault',
  'runTests',
  'runFatStep',
  'signFat',
  'createPunch',
  'operateHmi',
  'observeHmi',
  'writeTag',
  'cancelJob',
  'viewAudit',
  'manageWorkspace',
  'viewAlarms',
  'ackAlarm',
  'viewOperatorLog',
  'deleteOperatorLog',
  'exportTrend',
  'deleteHistory',
  'manageTraining',
  'runTraining',
  'viewTraining',
  'approveTrainingModel',
  'deleteTraining',
  'instructTraining',
  'viewPacks',
  'managePacks',
  'viewProcess',
  'runProcess',
  'viewTwin',
]);
export type Action = z.infer<typeof actionSchema>;
export const ACTIONS: readonly Action[] = actionSchema.options;

/** Ma trận quyền §3.4 (nguồn sự thật duy nhất; test khóa từng ô). */
export const ROLE_ACTIONS: Readonly<Record<Role, ReadonlySet<Action>>> = {
  engineer: new Set<Action>(ACTIONS),
  witness: new Set<Action>([
    'viewData',
    'runFatStep',
    'signFat',
    'createPunch',
    'observeHmi',
    'viewAudit',
    'viewAlarms',
    'ackAlarm',
    'viewOperatorLog',
    'exportTrend',
    'viewTraining',
    'viewPacks',
    'viewProcess',
    'runProcess',
    'viewTwin',
  ]),
  instructor: new Set<Action>([
    'viewData',
    'controlSim',
    'injectFault',
    'observeHmi',
    'viewAlarms',
    'ackAlarm',
    'viewOperatorLog',
    'exportTrend',
    'manageTraining',
    'runTraining',
    'viewTraining',
    'instructTraining',
    'viewPacks',
    'viewProcess',
    'runProcess',
    'viewTwin',
  ]),
  trainee: new Set<Action>([
    'operateHmi',
    'observeHmi',
    'writeTag',
    'viewAlarms',
    'runTraining',
    'viewTraining',
    'viewTwin',
  ]),
};

/** Kiểm quyền thuần: vai `role` có được làm `action` không (§3.4). */
export function can(role: Role, action: Action): boolean {
  return ROLE_ACTIONS[role].has(action);
}

/**
 * Định dạng token vai trò: `vcs_<role>_<64 hex>` (32 byte ngẫu nhiên).
 * Chỉ băm scrypt của token được lưu (workspace.yaml); token thô chỉ
 * hiện một lần lúc tạo (P6.0.3/P6.5.6 UI quản trị; P6.0.2 có hàm tạo
 * ở server AuthLite).
 */
export const ROLE_TOKEN_RE = /^vcs_(engineer|witness|instructor|trainee)_([0-9a-f]{64})$/;

/** Vai khai trong tiền tố token (chưa xác thực — vẫn phải verify băm). */
export function roleOfToken(token: string): Role | undefined {
  const m = ROLE_TOKEN_RE.exec(token);
  return m === null ? undefined : (m[1] as Role);
}
