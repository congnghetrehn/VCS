// Test ma trận quyền roles-lite (M6 §3.4, P6.0.2) — khóa từng ô.
import { describe, expect, it } from 'vitest';
import { ACTIONS, ROLES, can, roleOfToken, type Action, type Role } from './roles.js';

/** Bảng kỳ vọng tính tay từ docs/specs/M6-webapp-spec.md/§3.4. */
const EXPECTED: Record<Role, Record<Action, boolean>> = {
  engineer: {
    viewData: true,
    editDefinitions: true,
    controlSim: true,
    injectFault: true,
    runTests: true,
    runFatStep: true,
    signFat: true,
    createPunch: true,
    operateHmi: true,
    observeHmi: true,
    writeTag: true,
    cancelJob: true,
    viewAudit: true,
    manageWorkspace: true, // P6.0.3 Q1=A
    viewAlarms: true, // P6.4.1 Q2=A
    ackAlarm: true,
    viewOperatorLog: true, // P6.4.3 Q2=A
    deleteOperatorLog: true,
    exportTrend: true, // P6.4.4 Q3=A
    deleteHistory: true,
    manageTraining: true, // P6.4.6 Q3=A
    runTraining: true,
    viewTraining: true,
    approveTrainingModel: true,
    deleteTraining: true,
    instructTraining: true, // P6.4.7 Q2=A
    viewPacks: true, // P6.5.1 Q3=A
    managePacks: true,
    viewProcess: true, // P6.5.2 Q3=A
    runProcess: true,
    viewTwin: true, // P6.6.1 Q2=A: twin read-only mọi vai
  },
  witness: {
    viewData: true, // chỉ-đọc
    editDefinitions: false,
    controlSim: false,
    injectFault: false,
    runTests: false, // chỉ chạy bước được giao
    runFatStep: true,
    signFat: true, // ký + bình luận
    createPunch: true,
    operateHmi: false, // quan sát
    observeHmi: true,
    writeTag: false,
    cancelJob: false,
    viewAudit: true,
    manageWorkspace: false,
    viewAlarms: true, // P6.4.1 Q2=A
    ackAlarm: true,
    viewOperatorLog: true,
    deleteOperatorLog: false,
    exportTrend: true, // P6.4.4 Q3=A
    deleteHistory: false,
    manageTraining: false, // P6.4.6: witness chỉ xem training
    runTraining: false,
    viewTraining: true,
    approveTrainingModel: false,
    deleteTraining: false,
    instructTraining: false, // P6.4.7: witness xem gương, không điều khiển
    viewPacks: true, // P6.5.1 Q3=A: witness xem Library Manager
    managePacks: false,
    viewProcess: true, // P6.5.2 Q3=A: xem + chạy step-test chỉ-đọc
    runProcess: true,
    viewTwin: true, // P6.6.1: witness xem, node internal bị lọc ở service
  },
  instructor: {
    viewData: true, // giới hạn theo phiên (P6.4.5)
    editDefinitions: false,
    controlSim: true, // phiên huấn luyện
    injectFault: true,
    runTests: false,
    runFatStep: false,
    signFat: false,
    createPunch: false,
    operateHmi: false, // quan sát
    observeHmi: true,
    writeTag: false,
    cancelJob: false,
    viewAudit: false,
    manageWorkspace: false,
    viewAlarms: true,
    ackAlarm: true,
    viewOperatorLog: true,
    deleteOperatorLog: false,
    exportTrend: true,
    deleteHistory: false,
    manageTraining: true, // P6.4.6 Q3=A
    runTraining: true,
    viewTraining: true,
    approveTrainingModel: false, // chỉ engineer duyệt model
    deleteTraining: false,
    instructTraining: true, // P6.4.7 Q2=A
    viewPacks: true, // P6.5.1 Q3=A: instructor xem Library Manager
    managePacks: false,
    viewProcess: true, // P6.5.2 Q3=A: xem + chạy step-test chỉ-đọc
    runProcess: true,
    viewTwin: true, // P6.6.1: instructor xem gồm node internal
  },
  trainee: {
    viewData: false,
    editDefinitions: false,
    controlSim: false,
    injectFault: false,
    runTests: false,
    runFatStep: false,
    signFat: false,
    createPunch: false,
    operateHmi: true,
    observeHmi: true,
    writeTag: true, // theo hmi + tag writable
    cancelJob: false,
    viewAudit: false,
    manageWorkspace: false,
    viewAlarms: true, // trainee xem alarm của mình
    ackAlarm: false,
    viewOperatorLog: false, // trainee chỉ ghi operator log
    deleteOperatorLog: false,
    exportTrend: false, // trainee xem live, không xuất
    deleteHistory: false,
    manageTraining: false, // P6.4.6: trainee chỉ phiên của mình
    runTraining: true,
    viewTraining: true,
    approveTrainingModel: false,
    deleteTraining: false,
    instructTraining: false, // P6.4.7: trainee không điều khiển phiên
    viewPacks: false, // P6.5.1 Q3=A: trainee chỉ pack đã bật rút gọn ở service
    managePacks: false,
    viewProcess: false, // P6.5.2 Q3=A: trainee không thấy mô hình/golden
    runProcess: false,
    viewTwin: true, // P6.6.1: trainee xem twin đã lọc internal, không ghi định nghĩa
  },
};

describe('can(role, action) — ma trận §3.4 đầy đủ', () => {
  for (const role of ROLES) {
    for (const action of ACTIONS) {
      it(`${role} / ${action} = ${String(EXPECTED[role][action])}`, () => {
        expect(can(role, action)).toBe(EXPECTED[role][action]);
      });
    }
  }
});

describe('roleOfToken', () => {
  const hex = 'a'.repeat(64);
  it('đọc vai từ tiền tố token hợp lệ', () => {
    expect(roleOfToken(`vcs_witness_${hex}`)).toBe('witness');
    expect(roleOfToken(`vcs_engineer_${hex}`)).toBe('engineer');
  });
  it('token sai định dạng → undefined', () => {
    expect(roleOfToken('vcs_witness_xyz')).toBeUndefined();
    expect(roleOfToken(`vcs_admin_${hex}`)).toBeUndefined();
    expect(roleOfToken(hex)).toBeUndefined();
    expect(roleOfToken('')).toBeUndefined();
  });
});
