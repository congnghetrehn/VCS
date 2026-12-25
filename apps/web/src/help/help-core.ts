// Help registry — @vcs/web (P6.7.0, Q3).
// Meta khai báo ở đây (nhẹ, vào shell bundle); nội dung vi/en ở
// content-vi.ts/content-en.ts nạp lười. Mỗi chủ đề đủ 7 mục nội dung +
// liên kết màn liên quan; coverage test (help-core.test.ts) bắt route thật
// thiếu Help, liên kết hỏng, mã chẩn đoán không có trong catalog.

export type HelpLayer = 'overview' | 'workflow' | 'contextual';

export interface HelpTopicMeta {
  id: string;
  /** Lớp Help (bổ sung anh Tiến 16:40 22/12): overview bản đồ tính năng,
   * workflow hướng dẫn từng bước, contextual theo màn/trạng thái. */
  layer: HelpLayer;
  /** Module hiển thị nhóm: shell|data|run|verify|fat|reports. */
  module: string;
  /** Route pattern áp dụng (khớp registry, :p/:id là tham số). */
  routes: string[];
  /** Từ khóa tìm kiếm vi+en (gồm thuật ngữ Anh–Việt). */
  keywords: string[];
  /** Mã chẩn đoán liên quan — phải tồn tại trong diagnostics catalog. */
  codes: string[];
  /** Chủ đề liên quan (id) — phải tồn tại. */
  related: string[];
  /** Màn liên quan (route pattern) — phải tồn tại trong registry. */
  relatedRoutes: string[];
}

export interface HelpTopicContent {
  title: string;
  purpose: string;
  when: string;
  steps: string[];
  statuses: string[];
  errors: string[];
  limits: string[];
}

export type HelpContent = Record<string, HelpTopicContent>;

function topic(
  id: string,
  module: string,
  routes: string[],
  keywords: string[],
  codes: string[],
  related: string[],
  relatedRoutes: string[],
): HelpTopicMeta {
  const layer: HelpLayer = id.startsWith('overview')
    ? 'overview'
    : id === 'shell' || id === 'shortcuts' || id === 'help' || id === 'intake-diagnostics' || id === 'alarm-diagnostics' || id === 'hmi-diagnostics' || id === 'libraries' || id === 'process' || id === 'twin'
      ? 'contextual'
      : 'workflow';
  return { id, layer, module, routes, keywords, codes, related, relatedRoutes };
}

export const HELP_TOPICS: HelpTopicMeta[] = [
  topic('shell', 'shell', [], ['shell', 'giao diện', 'theme', 'giao diện sáng tối', 'hmi-calm', 'vai trò', 'role', 'kiosk', 'tablet', 'dock', 'problems', 'jobs'],
    ['AUTH-E001', 'AUTH-E002', 'JOB-E001'], ['shortcuts', 'projects', 'help'], ['/', '/help']),
  topic('shortcuts', 'shell', [], ['phím tắt', 'keyboard', 'shortcut', 'ctrl k', 'command palette', 'bảng lệnh'],
    [], ['shell', 'help'], ['/help']),
  topic('help', 'shell', ['/help'], ['trợ giúp', 'help', 'tìm kiếm', 'search', 'mã chẩn đoán', 'diagnostic code'],
    [], ['shell', 'shortcuts', 'tutorial'], ['/']),
  topic('tutorial', 'shell', ['/help'], ['tutorial', 'hướng dẫn học', 'học vcs', 'đào tạo', 'training kit', 'bộ kit training', 'pdf tutorial', 'chương 0', 'chương 1', 'crusher tutorial', 'walkthrough', 'tự học', 'onboarding', 'training-data', 'số kỳ vọng', 'checkpoint'],
    [], ['help', 'overview', 'projects', 'overview-fat'], ['/help', '/', '/p/:p/dashboard']),
  topic('projects', 'shell', ['/', '/projects/new'], ['dự án', 'project', 'workspace', 'tạo dự án', 'wizard', 'mở dự án'],
    ['PJ-E001', 'WA-E001'], ['dashboard', 'shell'], ['/p/:p/dashboard']),
  topic('dashboard', 'shell', ['/p/:p/dashboard'], ['bảng điều khiển', 'dashboard', 'tổng quan', 'overview', 'trạng thái dự án'],
    [], ['projects', 'verify-dashboard', 'audit'], ['/p/:p/verify/dashboard', '/p/:p/audit']),
  topic('data-sources', 'data', ['/p/:p/data/sources', '/p/:p/data/import'], ['nguồn dữ liệu', 'data source', 'import', 'nhập dữ liệu', 'io list', 'tag list', 'excel', 'csv'],
    ['SRC-E001', 'IO-E001'], ['data-consistency', 'data-topology'], ['/p/:p/data/consistency', '/p/:p/data/topology']),
  topic('data-consistency', 'data', ['/p/:p/data/consistency'], ['nhất quán', 'consistency', 'kiểm tra chéo', 'cross-check', 'lệch dữ liệu'],
    ['CON-E001', 'CON-W001'], ['data-sources', 'data-refs'], ['/p/:p/data/sources', '/p/:p/data/refs']),
  topic('data-topology', 'data', ['/p/:p/data/topology'], ['topology', 'sơ đồ', 'kết nối', 'equipment', 'thiết bị', 'interlock'],
    ['TOP-E001'], ['data-sources', 'data-design-review'], ['/p/:p/data/sources', '/p/:p/data/design-review']),
  topic('data-design-review', 'data', ['/p/:p/data/design-review'], ['rà soát thiết kế', 'design review', 'review', 'finding'],
    ['DR-001'], ['data-topology', 'data-consistency'], ['/p/:p/data/topology', '/p/:p/data/consistency']),
  topic('data-refs', 'data', ['/p/:p/data/refs'], ['tham chiếu', 'reference', 'refs', 'truy vết', 'traceability'],
    ['REF-E001'], ['data-consistency'], ['/p/:p/data/consistency']),
  topic('data-legacy', 'data', ['/p/:p/data/io', '/p/:p/data/ce'], ['legacy', 'io', 'cause effect', 'c&e', 'ma trận'],
    ['CE-E001'], ['data-sources'], ['/p/:p/data/sources']),
  topic('model-equipment', 'data', ['/p/:p/model/equipment'], ['mô hình thiết bị', 'equipment model', 'motor', 'van', 'valve'],
    [], ['data-topology'], ['/p/:p/data/topology']),
  topic('controller-setup', 'run', ['/p/:p/controller/adapters', '/p/:p/controller/code', '/p/:p/controller/import'],
    ['bộ điều khiển', 'controller', 'adapter', 'plc', 'plcsim', 'openness', 'import code'],
    ['BRG-E020', 'BRG-E022'], ['run-controller', 'run-overview'], ['/p/:p/run/controller', '/p/:p/run/overview']),
  topic('run-overview', 'run', ['/p/:p/run/overview'], ['chạy mô phỏng', 'run', 'simulation', 'start', 'stop', 'pause', 'step'],
    ['RUN-E001'], ['run-watch', 'run-scope', 'run-controller'], ['/p/:p/run/watch', '/p/:p/run/scope']),
  topic('run-watch', 'run', ['/p/:p/run/watch'], ['watch', 'theo dõi tag', 'force', 'ghi giá trị', 'tag value'],
    ['RUN-E002'], ['run-overview', 'run-scope'], ['/p/:p/run/overview', '/p/:p/run/scope']),
  topic('run-scope', 'run', ['/p/:p/run/scope'], ['scope', 'biểu đồ', 'trend', 'trace', 'trigger', 'cursor'],
    [], ['run-watch', 'run-events'], ['/p/:p/run/watch', '/p/:p/run/events']),
  topic('run-faults', 'run', ['/p/:p/run/faults'], ['lỗi tiêm', 'fault injection', 'tiêm lỗi', 'fault'],
    [], ['run-overview', 'run-events'], ['/p/:p/run/overview', '/p/:p/run/events']),
  topic('run-events', 'run', ['/p/:p/run/events'], ['sự kiện', 'event', 'alarm', 'journal', 'nhật ký'],
    [], ['run-scope', 'run-recordings'], ['/p/:p/run/scope', '/p/:p/run/recordings']),
  topic('run-recordings', 'run', ['/p/:p/run/recordings'], ['ghi hình', 'recording', 'replay', 'phát lại', 'journal'],
    ['REC-E001'], ['run-events', 'verify-builder'], ['/p/:p/run/events', '/p/:p/verify/builder']),
  topic('run-snapshots', 'run', ['/p/:p/run/snapshots'], ['snapshot', 'ảnh chụp trạng thái', 'khôi phục', 'restore'],
    [], ['run-overview'], ['/p/:p/run/overview']),
  topic('run-controller', 'run', ['/p/:p/run/controller'], ['controller', 'plc', 'run stop', 'chế độ', 'mode'],
    ['BRG-E011'], ['controller-setup', 'run-overview'], ['/p/:p/controller/adapters', '/p/:p/run/overview']),
  topic('verify-library', 'verify', ['/p/:p/verify/library'], ['thư viện kịch bản', 'scenario library', 'kịch bản', 'scenario', 'template'],
    ['VF-E001'], ['verify-sequences', 'verify-generate'], ['/p/:p/verify/sequences', '/p/:p/verify/generate']),
  topic('verify-sequences', 'verify', ['/p/:p/verify/sequences'], ['trình tự', 'sequence', 'bước', 'step', 'permissive', 'na'],
    ['SEQ-E001'], ['verify-library', 'verify-runs'], ['/p/:p/verify/library', '/p/:p/verify/runs']),
  topic('verify-generate', 'verify', ['/p/:p/verify/generate'], ['sinh test', 'generate', 'tạo kiểm thử', 'wizard'],
    ['VF-E002'], ['verify-library', 'verify-tests'], ['/p/:p/verify/library', '/p/:p/verify/tests']),
  topic('verify-builder', 'verify', ['/p/:p/verify/builder', '/p/:p/verify/builder/:id'], ['builder', 'dựng test', 'soạn kiểm thử', 'draft', 'nháp'],
    ['VF-E003'], ['verify-tests', 'verify-runs'], ['/p/:p/verify/tests', '/p/:p/verify/runs']),
  topic('verify-tests', 'verify', ['/p/:p/verify/tests', '/p/:p/verify/test-center'], ['kiểm thử', 'test', 'test center', 'flaky', 'chạy test'],
    ['VF-E004'], ['verify-runs', 'verify-coverage'], ['/p/:p/verify/runs', '/p/:p/verify/coverage']),
  topic('verify-runs', 'verify', ['/p/:p/verify/runs', '/p/:p/verify/runs/:id'], ['lượt chạy', 'run', 'gate', 'cổng', 'waiver', 'miễn trừ'],
    ['VF-E005'], ['verify-dashboard', 'verify-baselines'], ['/p/:p/verify/dashboard', '/p/:p/verify/baselines']),
  topic('verify-compare', 'verify', ['/p/:p/verify/compare'], ['so sánh', 'compare', 'diff', 'khác biệt', 'baseline compare'],
    [], ['verify-baselines', 'verify-equivalence'], ['/p/:p/verify/baselines', '/p/:p/verify/equivalence']),
  topic('verify-coverage', 'verify', ['/p/:p/verify/coverage'], ['độ phủ', 'coverage', 'chưa phủ', 'uncovered'],
    [], ['verify-tests', 'verify-generate'], ['/p/:p/verify/tests', '/p/:p/verify/generate']),
  topic('verify-dashboard', 'verify', ['/p/:p/verify/dashboard'], ['bảng kiểm chứng', 'verify dashboard', 'gate verdict', 'kết luận cổng'],
    [], ['verify-runs', 'audit'], ['/p/:p/verify/runs', '/p/:p/audit']),
  topic('verify-baselines', 'verify', ['/p/:p/verify/baselines'], ['baseline', 'đường cơ sở', 'khóa', 'locked', 'dirty', 'hash'],
    ['VF-E006'], ['fat-procedures', 'verify-runs'], ['/p/:p/fat/procedures', '/p/:p/verify/runs']),
  topic('verify-equivalence', 'verify', ['/p/:p/verify/equivalence'], ['tương đương', 'equivalence', 'so sánh hành vi', 'behavior compare'],
    ['EQ-E001', 'EQ-W001'], ['verify-compare', 'verify-mutation'], ['/p/:p/verify/compare', '/p/:p/verify/mutation']),
  topic('verify-mutation', 'verify', ['/p/:p/verify/mutation'], ['đột biến', 'mutation', 'mutant', 'killed', 'survived'],
    ['MUT-E001'], ['verify-tests', 'verify-equivalence'], ['/p/:p/verify/tests', '/p/:p/verify/equivalence']),
  topic('fat-procedures', 'fat', ['/p/:p/fat/procedures', '/p/:p/fat/procedures/:id'], ['fat', 'quy trình', 'procedure', 'nghiệm thu', 'acceptance'],
    ['FAT-E001'], ['fat-sessions', 'verify-baselines'], ['/p/:p/fat/sessions', '/p/:p/verify/baselines']),
  topic('fat-sessions', 'fat', ['/p/:p/fat/sessions', '/p/:p/fat/sessions/:id'], ['phiên fat', 'session', 'kết quả', 'result', 'bằng chứng', 'evidence'],
    ['FAT-E002'], ['fat-punch', 'fat-witness', 'fat-signing'], ['/p/:p/fat/punch', '/p/:p/fat/sessions/:id/witness']),
  topic('fat-punch', 'fat', ['/p/:p/fat/punch'], ['punch', 'điểm tồn', 'khiếm khuyết', 'defect', 'deviation', 'sai lệch'],
    ['PUN-E001'], ['fat-sessions', 'fat-signing'], ['/p/:p/fat/sessions']),
  topic('fat-witness', 'fat', ['/p/:p/fat/sessions/:id/witness', '/p/:p/fat/witness/:id'], ['chứng kiến', 'witness', 'xác nhận', 'confirm'],
    ['FAT-E003'], ['fat-sessions', 'fat-signing'], ['/p/:p/fat/sessions']),
  topic('fat-signing', 'fat', [], ['ký', 'signing', 'chữ ký', 'signature', 'ký lite', 'hash nội dung'],
    ['FAT-E004'], ['fat-sessions', 'reports'], ['/p/:p/fat/sessions', '/p/:p/reports']),
  topic('fat-loopcheck', 'fat', ['/p/:p/fat/loopcheck', '/p/:p/fat/packages'], ['loop check', 'kiểm tra vòng', 'sat', 'checklist', 'gói fat', 'package'],
    ['LOOP-E001', 'PKG-E001'], ['fat-sessions', 'reports'], ['/p/:p/fat/sessions', '/p/:p/reports']),
  topic('reports', 'reports', ['/p/:p/reports'], ['báo cáo', 'report', 'gói fat', 'package', 'verify package', 'pdf', 'xlsx'],
    ['RPT-E001', 'PKG-E002'], ['fat-signing', 'audit'], ['/p/:p/audit']),
  topic('audit', 'reports', ['/p/:p/audit'], ['kiểm toán', 'audit', 'nhật ký thay đổi', 'chỉ thêm', 'append only'],
    [], ['reports', 'verify-dashboard'], ['/p/:p/reports', '/p/:p/verify/dashboard']),
  topic('overview', 'shell', [], ['tổng quan', 'overview', 'bản đồ tính năng', 'feature map', 'vcs làm được gì'],
    [], ['overview-data', 'overview-run', 'overview-verify', 'overview-fat', 'overview-intake', 'overview-alarm', 'overview-hmi', 'overview-training', 'overview-libraries', 'overview-process', 'overview-twin', 'projects'], ['/', '/help']),
  topic('overview-data', 'data', [], ['tổng quan dữ liệu', 'data overview', 'bản đồ dữ liệu'],
    [], ['data-sources', 'data-consistency', 'data-topology', 'data-design-review', 'data-refs'], ['/p/:p/data/sources']),
  topic('overview-run', 'run', [], ['tổng quan chạy', 'run overview map', 'bản đồ mô phỏng'],
    [], ['run-overview', 'run-watch', 'run-scope', 'run-faults', 'run-recordings', 'run-controller'], ['/p/:p/run/overview']),
  topic('overview-verify', 'verify', [], ['tổng quan kiểm chứng', 'verify overview', 'bản đồ kiểm chứng'],
    [], ['verify-library', 'verify-sequences', 'verify-builder', 'verify-runs', 'verify-baselines', 'verify-equivalence', 'verify-mutation'], ['/p/:p/verify/dashboard']),
  topic('overview-fat', 'fat', [], ['tổng quan fat', 'fat overview', 'bản đồ nghiệm thu'],
    [], ['fat-procedures', 'fat-sessions', 'fat-punch', 'fat-witness', 'fat-signing', 'fat-loopcheck', 'reports'], ['/p/:p/fat/sessions']),
  topic('overview-intake', 'intake', [], ['đọc archive plc', 'intake', 'rung', 'zap21', 'không cần tia', 'archive plc', 'sidecar'],
    ['INTAKE-E001', 'INTAKE-W001'], ['intake-viewer', 'intake-diff', 'intake-cli', 'intake-diagnostics', 'controller-setup'], ['/p/:p/data/intake', '/help', '/p/:p/controller/import']),
  topic('intake-viewer', 'intake', ['/p/:p/data/intake'], ['upload archive', 'viewer archive', 'tag staging', 'xref plc', 'protected opaque', 'coverage archive', 'zap21 viewer'],
    ['INTAKE-E015', 'INTAKE-E016', 'INTAKE-E017', 'INTAKE-W001', 'INTAKE-W005'], ['overview-intake', 'intake-diff', 'intake-cli', 'intake-diagnostics', 'data-sources'], ['/p/:p/data/sources', '/help']),
  topic('intake-diff', 'intake', [], ['diff archive', 'baseline tư vấn', 'change report', 'evidence-grade', 'unknown-protected', 'so sánh archive', 'intake diff'],
    ['INTAKE-E018', 'INTAKE-W006', 'INTAKE-W001'], ['overview-intake', 'intake-viewer', 'intake-cli', 'intake-diagnostics'], ['/p/:p/data/intake', '/help']),
  topic('intake-cli', 'intake', [], ['kiểm tra archive', 'intake doctor', 'intake inspect', 'cli archive', 'fingerprint', 'protected opaque'],
    ['INTAKE-E002', 'INTAKE-E005', 'INTAKE-E008', 'INTAKE-E018', 'INTAKE-W002', 'INTAKE-W006'], ['overview-intake', 'intake-diff', 'intake-diagnostics'], ['/help']),
  topic('intake-diagnostics', 'intake', [], ['mã intake', 'intake diagnostics', 'sai checksum', 'thiếu binary', 'doctor fail', 'archive bị từ chối', 'saved state'],
    ['INTAKE-E001', 'INTAKE-E002', 'INTAKE-E003', 'INTAKE-E005', 'INTAKE-E006', 'INTAKE-E007', 'INTAKE-E008', 'INTAKE-E015', 'INTAKE-E016', 'INTAKE-E017', 'INTAKE-E018', 'INTAKE-W001', 'INTAKE-W002', 'INTAKE-W003', 'INTAKE-W005', 'INTAKE-W006'], ['intake-viewer', 'intake-diff', 'intake-cli', 'overview-intake'], ['/p/:p/data/intake', '/help']),
  topic('overview-hmi', 'hmi', [], ['tổng quan hmi', 'hmi overview', 'workspace hmi', 'symbol manager', 'operator log', 'trend', 'faceplate', 'kiosk'],
    ['HMI-E005', 'HMI-E007', 'HMI-E008', 'HMI-E009'], ['hmi-screens', 'hmi-symbols', 'operator-log', 'hmi-trends', 'hmi-faceplates', 'hmi-diagnostics', 'alarm-list'],
    ['/p/:p/hmi/screens', '/p/:p/hmi/symbols', '/p/:p/hmi/operator-log', '/p/:p/hmi/trends', '/p/:p/hmi/faceplates', '/p/:p/hmi/alarms', '/help']),
  topic('hmi-screens', 'hmi', ['/p/:p/hmi/screens', '/p/:p/hmi/runtime/:id', '/p/:p/hmi/designer/:id'],
    ['hmi workspace', 'màn hình vận hành', 'screen', 'thumbnail', 'dùng ở đâu', 'used where', 'mẫu màn hình', 'template', 'kiosk', 'runtime', 'designer'],
    ['HMI-E001', 'HMI-E003', 'HMI-E007'], ['overview-hmi', 'hmi-symbols', 'operator-log', 'hmi-diagnostics'],
    ['/p/:p/hmi/symbols', '/p/:p/hmi/operator-log', '/help']),
  topic('hmi-symbols', 'hmi', ['/p/:p/hmi/symbols'],
    ['symbol manager', 'quản lý symbol', 'import svg', 'sanitizer', 'symbol chuẩn', 'ghi đè symbol', 'etag symbol'],
    ['HMI-E003', 'HMI-E005', 'HMI-E007'], ['overview-hmi', 'hmi-screens', 'hmi-diagnostics'],
    ['/p/:p/hmi/screens', '/help']),
  topic('operator-log', 'hmi', ['/p/:p/hmi/operator-log'],
    ['operator log', 'nhật ký vận hành', 'ai ghi tag', 'append only', 'trainee chỉ ghi', 'xóa tường minh', 'xuất csv operator'],
    ['HMI-E007'], ['overview-hmi', 'hmi-screens', 'audit'],
    ['/p/:p/hmi/screens', '/p/:p/audit', '/help']),
  topic('hmi-trends', 'hmi', ['/p/:p/hmi/trends'],
    ['trend', 'lịch sử tag', 'history', 'pen', 'epoch', 'downsample', 'lttb', 'min-max', 'limit line', 'retention', 'xuất csv trend', 'xuất png trend'],
    ['HMI-E002', 'HMI-E008'], ['overview-hmi', 'hmi-screens', 'operator-log', 'hmi-diagnostics'],
    ['/p/:p/hmi/screens', '/p/:p/hmi/operator-log', '/help']),
  topic('hmi-faceplates', 'hmi', ['/p/:p/hmi/faceplates'],
    ['faceplate', 'motor faceplate', 'van', 'valve', 'pid faceplate', 'analog faceplate', 'group faceplate', 'mem', 'hmiStart', 'hmiStop', 'hmiSetpoint', 'chỉ đọc faceplate', 'popup trend'],
    ['HMI-E009'], ['overview-hmi', 'hmi-screens', 'hmi-trends', 'operator-log', 'hmi-diagnostics'],
    ['/p/:p/hmi/screens', '/p/:p/hmi/trends', '/p/:p/hmi/operator-log', '/help']),
  topic('hmi-diagnostics', 'hmi', [],
    ['mã hmi', 'hmi diagnostics', 'HMI-E005', 'HMI-E007', 'HMI-E008', 'HMI-E009', 'svg bị từ chối', 'symbol lỗi', 'màn hình lỗi', 'trend lỗi', 'faceplate lỗi'],
    ['HMI-E001', 'HMI-E002', 'HMI-E003', 'HMI-E004', 'HMI-E005', 'HMI-E006', 'HMI-E007', 'HMI-E008', 'HMI-E009', 'HMI-W001', 'HMI-W002'],
    ['overview-hmi', 'hmi-screens', 'hmi-symbols', 'operator-log', 'hmi-trends', 'hmi-faceplates'],
    ['/p/:p/hmi/screens', '/p/:p/hmi/symbols', '/p/:p/hmi/trends', '/p/:p/hmi/faceplates', '/help']),
  topic('overview-alarm', 'alarm', [], ['tổng quan alarm', 'alarm overview', 'cảnh báo', 'ack', 'shelve', 'alarms.yaml', 'alarmlist', 'banner alarm'],
    ['ALM-E001', 'ALM-E006', 'ALM-E009'], ['alarm-list', 'alarm-engine', 'alarm-diagnostics', 'run-events'], ['/p/:p/hmi/alarms', '/p/:p/run/events', '/help']),
  topic('alarm-list', 'alarm', ['/p/:p/hmi/alarms'], ['danh sách alarm', 'alarm list', 'ack hàng loạt', 'bulk ack', 'cấu hình alarm', 'chattering', 'standing alarm', 'flood', 'xuất lịch sử alarm', '@ALM'],
    ['ALM-E001', 'ALM-E005', 'ALM-E006', 'ALM-E008', 'ALM-E009'], ['overview-alarm', 'alarm-engine', 'alarm-diagnostics'], ['/p/:p/run/events', '/help']),
  topic('alarm-engine', 'alarm', [], ['alarm engine', 'kích hoạt alarm', 'xác nhận alarm', 'deadband', 'onDelay', 'shelving', 'suppress', 'gợi ý alarm', 'alarms validate', '@ALM'],
    ['ALM-E001', 'ALM-E002', 'ALM-E003', 'ALM-E005', 'ALM-E006', 'ALM-E008'], ['overview-alarm', 'alarm-list', 'alarm-diagnostics', 'run-events'], ['/p/:p/hmi/alarms', '/p/:p/run/events', '/help']),
  topic('alarm-diagnostics', 'alarm', [], ['mã alarm', 'alarm diagnostics', 'ALM-E001', 'ack không hợp lệ', 'shelve lỗi'],
    ['ALM-E001', 'ALM-E002', 'ALM-E003', 'ALM-E004', 'ALM-E005', 'ALM-E006', 'ALM-E007', 'ALM-E008', 'ALM-E009', 'ALM-W001', 'ALM-W002'],
    ['overview-alarm', 'alarm-list', 'alarm-engine'], ['/p/:p/hmi/alarms', '/p/:p/run/events', '/help']),
  topic('overview-training', 'train', [], ['tổng quan huấn luyện', 'training overview', 'kịch bản huấn luyện', 'modelApproved', 'chấm điểm', 'scoring'],
    ['TRN-E005'], ['training-engine', 'training-instructor', 'training-diagnostics', 'overview-hmi', 'alarm-list'], ['/p/:p/training', '/p/:p/hmi/faceplates', '/help']),
  topic('training-engine', 'train', ['/p/:p/training'],
    ['training engine', 'huấn luyện', 'kịch bản', 'scenario', 'action map', 'chấm điểm', 'scoring', 'response', 'sequence', 'avoid', 'critical', 'modelApproved', 'practice', 'official', 'replay', 'trainee', 'instructor', 'vcs training validate', 'vcs training score'],
    ['TRN-E001', 'TRN-E002', 'TRN-E003', 'TRN-E004', 'TRN-E005', 'TRN-E006', 'TRN-E007', 'TRN-E008', 'TRN-E009'],
    ['overview-training', 'training-instructor', 'training-diagnostics', 'hmi-faceplates', 'alarm-list', 'operator-log'],
    ['/p/:p/hmi/faceplates', '/p/:p/hmi/alarms', '/p/:p/hmi/operator-log', '/help']),
  topic('training-instructor', 'train', [],
    ['instructor station', 'trạm giảng viên', 'giảng viên', 'học viên', 'trainee kiosk', 'kiosk khóa shell', 'gương HMI', 'HMI mirror', 'tiêm lỗi huấn luyện', 'freeze checkpoint', 'debrief', 'tin nhắn giảng viên', 'ẩn đáp án'],
    ['TRN-E003', 'TRN-E007', 'TRN-E008', 'TRN-E009'],
    ['overview-training', 'training-engine', 'training-diagnostics', 'alarm-list', 'operator-log'],
    ['/p/:p/training', '/p/:p/hmi/alarms', '/p/:p/hmi/screens', '/help']),
  topic('training-diagnostics', 'train', [],
    ['mã training', 'training diagnostics', 'TRN-E001', 'TRN-E005', 'modelApproved lỗi', 'kịch bản lỗi', 'action chưa khai'],
    ['TRN-E001', 'TRN-E002', 'TRN-E003', 'TRN-E004', 'TRN-E005', 'TRN-E006', 'TRN-E007', 'TRN-E008', 'TRN-E009'],
    ['overview-training', 'training-engine', 'training-instructor'],
    ['/p/:p/training', '/help']),
  topic('overview-libraries', 'libraries', [], ['tổng quan thư viện', 'libraries overview', 'data pack', 'library manager', 'pack dùng lại', 'built-in pack'],
    ['PCK-W001', 'PCK-W002'], ['libraries', 'libraries-workflow', 'verify-library', 'overview-training'], ['/p/:p/libraries', '/help']),
  topic('libraries', 'libraries', ['/p/:p/libraries'],
    ['library manager', 'thư viện pack', 'data pack', 'cài pack', 'install pack', 'bật pack', 'enable pack', 'packs.lock.yaml', 'sha256sums', 'pack.yaml', 'trùng id pack', 'shadowed', 'hash lệch lock', 'trainee pack'],
    ['PCK-E001', 'PCK-E002', 'PCK-E003', 'PCK-E004', 'PCK-E005', 'PCK-E006', 'PCK-E007', 'PCK-E008', 'PCK-E009', 'PCK-E010', 'PCK-W001', 'PCK-W002', 'PCK-W003'],
    ['overview-libraries', 'libraries-workflow', 'verify-library', 'hmi-symbols'],
    ['/p/:p/verify/library', '/p/:p/hmi/symbols', '/help']),
  topic('libraries-workflow', 'libraries', [],
    ['tạo pack', 'create pack', 'nâng cấp pack', 'upgrade pack', 'preview diff pack', 'impact pack', 'xuất zip pack', 'vcs packs', 'loại secret pack'],
    ['PCK-E003', 'PCK-E006', 'PCK-E008', 'PCK-E010', 'PCK-W001'],
    ['overview-libraries', 'libraries', 'overview-training'],
    ['/p/:p/libraries', '/p/:p/training', '/help']),
  topic('overview-process', 'model', [], ['tổng quan quá trình', 'process overview', 'model studio', 'canvas quá trình', 'process shadow', 'historian csv', 'process kit', 'equipment dsl', 'mô hình quá trình', 'khối quá trình', 'modelApproved'],
    ['PRC-W001', 'PRC-E012', 'PRC-E013', 'PRC-W004'], ['process', 'process-workflow', 'overview-libraries', 'model-equipment'], ['/p/:p/model/process', '/p/:p/libraries', '/help']),
  topic('process', 'model', ['/p/:p/model/process'],
    ['model studio', 'canvas kéo thả', 'nối cổng kiểm đơn vị', 'undo redo đồ thị', 'lưu etag process', 'process shadow', 'shadow chỉ đọc', 'link gợi ý', 'historian csv', 'mapping cột probe', 'rmse historian', 'duyệt tay historian', 'process kit', 'đồ thị khối', 'process.yaml', 'step-test', 'probe khối', 'vòng đại số', 'algebraic loop', 'đơn vị khối', 'seed noise', 'equipment dsl', 'golden timeline', 'motor_dol_dsl', 'valve_onoff_dsl', 'chưa modelApproved'],
    ['PRC-E001', 'PRC-E002', 'PRC-E003', 'PRC-E004', 'PRC-E005', 'PRC-E006', 'PRC-E007', 'PRC-E008', 'PRC-E009', 'PRC-E010', 'PRC-E011', 'PRC-E012', 'PRC-E013', 'PRC-W001', 'PRC-W002', 'PRC-W003', 'PRC-W004'],
    ['overview-process', 'process-workflow', 'libraries', 'model-equipment'],
    ['/p/:p/libraries', '/p/:p/model/equipment', '/help']),
  topic('process-workflow', 'model', [],
    ['viết process.yaml', 'model studio workflow', 'shadow binding', 'bật shadow chỉ đọc', 'historian mapping', 'csv rmse', 'duyệt tay historian', 'thêm khối quá trình', 'hiệu chỉnh mô hình', 'calibration process', 'vcs process validate', 'vcs process run', 'vcs process golden', 'đóng gói equipment dsl', 'golden hash'],
    ['PRC-E007', 'PRC-E009', 'PRC-E010', 'PRC-E011', 'PRC-E012', 'PRC-E013', 'PRC-W001', 'PRC-W002', 'PRC-W004'],
    ['overview-process', 'process', 'libraries-workflow'],
    ['/p/:p/model/process', '/p/:p/libraries', '/help']),
  topic('overview-twin', 'twin', [], ['tổng quan 3d twin', '3d twin overview', 'digital twin', 'mô hình 3d', 'glb', 'quan sát 3d', 'twin read-only'],
    ['TWN-W001', 'TWN-W002', 'TWN-W003', 'TWN-E007', 'TWN-E008', 'TWN-W004', 'TWN-E009', 'TWN-W005'], ['twin', 'twin-workflow', 'overview-hmi', 'overview-libraries'], ['/p/:p/twin/viewer', '/p/:p/twin/mapping', '/p/:p/twin/behaviors', '/help']),
  topic('twin', 'twin', ['/p/:p/twin/viewer', '/p/:p/twin/mapping', '/p/:p/twin/behaviors'],
    ['3d twin', 'twin viewer', 'mapping editor', 'gán node thiết bị tag', 'gợi ý mapping', 'scene nhiều model', 'model instance', 'behaviors twin', 'quay trục van tank nhấp nháy alarm', 'translate visibility label hotspot', 'rotate tích phân lịch sử', 'đồng bộ chọn watch faceplate', 'isolate ẩn node instance', 'bookmark camera twin', 'đo khoảng cách twin', 'core-twin pack mẫu', 'mô hình glb', 'node twin', 'binding thiết bị 3d', 'màu trạng thái 3d', 'fallback danh sách', 'không webgl', 'context lost', 'twin.yaml', 'node nội bộ', 'faceplate từ 3d', 'fps twin', 'chất lượng tự động'],
    ['TWN-E001', 'TWN-E002', 'TWN-E003', 'TWN-E004', 'TWN-E005', 'TWN-E006', 'TWN-E007', 'TWN-E008', 'TWN-E009', 'TWN-W001', 'TWN-W002', 'TWN-W003', 'TWN-W004', 'TWN-W005'],
    ['overview-twin', 'twin-workflow', 'libraries', 'hmi-faceplates'],
    ['/p/:p/libraries', '/p/:p/hmi/faceplates', '/help']),
  topic('twin-workflow', 'twin', [],
    ['viết twin.yaml', 'tạo twin', 'xuất glb', 'binding node', 'mapping editor workflow', 'scene.models transform pin sha256', 'behaviors rotate valve tank alarmblink translate visibility label hotspot', 'scene.measure đo khoảng cách', 'bookmark twin bookmarks.yaml', 'core-twin synthetic sample', 'đóng gói twin pack', 'validate twin', 'ngân sách tổng scene', 'instancing', 'mô hình hiện trường x-011', 'synthetic fixture twin'],
    ['TWN-E001', 'TWN-E002', 'TWN-E003', 'TWN-E004', 'TWN-E005', 'TWN-E006', 'TWN-E007', 'TWN-E008', 'TWN-E009', 'TWN-W001', 'TWN-W002', 'TWN-W004', 'TWN-W005'],
    ['overview-twin', 'twin', 'libraries-workflow'],
    ['/p/:p/twin/viewer', '/p/:p/twin/mapping', '/p/:p/twin/behaviors', '/p/:p/libraries', '/help']),
];

/** Route placeholder (chưa có màn thật) được miễn Help kèm lý do phase. */
export const HELP_ROUTE_EXEMPTIONS: Record<string, string> = {
  '/p/:p/data/equipment': 'placeholder P6.1.2 — Help khi màn thật ra',
  '/p/:p/data/requirements': 'placeholder P6.1.2 — Help khi màn thật ra',
  '/p/:p/data/*': 'placeholder catch-all M6.1',
  '/p/:p/model/studio': 'placeholder P6.5.3 (M6.5)',
  '/p/:p/model/calibration': 'placeholder P6.5.4 (M6.5)',
  '/p/:p/model/tuning': 'placeholder P6.5.5 (M6.5)',
  '/p/:p/model/*': 'placeholder catch-all M6.5',
  '/p/:p/controller/capabilities': 'placeholder P6.5.7 (M6.5)',
  '/p/:p/controller/*': 'placeholder catch-all M6.5',
  '/p/:p/run/*': 'placeholder catch-all M6.2',
  '/p/:p/hmi/*': 'placeholder catch-all M6.4',
  '/p/:p/verify/*': 'placeholder catch-all M6.3',
  '/p/:p/fat/*': 'placeholder catch-all M6.3',
  '/p/:p/twin/*': 'placeholder catch-all M6.6',
  '/train/instructor/:session': 'placeholder P6.4.7 (M6.4) — panel engine P6.4.6 ở /p/:p/training',
  '/train/trainee/:session': 'placeholder P6.4.7 (M6.4) — panel engine P6.4.6 ở /p/:p/training',
  '/env': 'placeholder P6.5.6 (M6.5)',
  '/settings': 'placeholder P6.5.6 (M6.5)',
  '/legacy/:view': 'màn legacy chuyển tiếp — Help ở chủ đề shell/data-legacy',
};

/** Chuẩn hóa tìm kiếm: bỏ dấu tiếng Việt, đ→d, thường hóa. */
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export interface HelpSearchHit {
  topic: HelpTopicMeta;
  score: number;
}

/** Tìm chủ đề theo từ khóa/module/mã chẩn đoán; mọi từ phải khớp đâu đó. */
export function searchHelp(
  topics: HelpTopicMeta[],
  content: HelpContent,
  query: string,
): HelpSearchHit[] {
  const terms = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return topics.map((topic) => ({ topic, score: 0 }));
  const hits: HelpSearchHit[] = [];
  for (const topic of topics) {
    const c = content[topic.id];
    const fields: [string, number][] = [
      [topic.id, 6],
      [topic.module, 4],
      [topic.keywords.join(' '), 5],
      [topic.codes.join(' '), 8],
      [c?.title ?? '', 7],
      [c ? `${c.purpose} ${c.when}` : '', 2],
      [c ? [...c.steps, ...c.statuses, ...c.errors, ...c.limits].join(' ') : '', 1],
    ];
    let score = 0;
    let allMatch = true;
    for (const term of terms) {
      let best = 0;
      for (const [text, weight] of fields) {
        if (normalizeSearchText(text).includes(term)) best = Math.max(best, weight);
      }
      if (best === 0) {
        allMatch = false;
        break;
      }
      score += best;
    }
    if (allMatch) hits.push({ topic, score });
  }
  return hits.sort((a, b) => b.score - a.score || a.topic.id.localeCompare(b.topic.id));
}

/** Chủ đề cho pathname hiện tại (khớp pattern :param), null nếu không có. */
export function topicForPath(topics: HelpTopicMeta[], pathname: string): HelpTopicMeta | null {
  for (const topic of topics) {
    for (const pattern of topic.routes) {
      if (matchRoutePattern(pattern, pathname)) return topic;
    }
  }
  return null;
}

export function matchRoutePattern(pattern: string, pathname: string): boolean {
  const p = pattern.split('/').filter(Boolean);
  const a = pathname.split('/').filter(Boolean);
  if (p.length !== a.length) return false;
  return p.every((seg, i) => seg.startsWith(':') || seg === a[i]);
}

/**
 * Route pattern liên quan → URL thật. Pattern cần :id (chi tiết cụ thể)
 * trả null (caller giữ nguyên chủ đề, không điều hướng hỏng); pattern
 * cần :p mà chưa mở dự án → về danh sách dự án '/' thay vì '/p//...'.
 */
export function resolveHelpRoute(pattern: string, projectId: string | null): string | null {
  if (pattern.includes(':id')) return null;
  if (pattern.includes(':p')) {
    return projectId === null || projectId === '' ? '/' : pattern.replace(':p', projectId);
  }
  return pattern;
}

export interface HelpCoverageInput {
  /** Route pattern có màn thật (load) trong registry. */
  realRoutes: string[];
  /** Mọi route pattern trong registry (để kiểm relatedRoutes). */
  allRoutes: string[];
  topics: HelpTopicMeta[];
  exemptions: Record<string, string>;
  /** Mã chẩn đoán tồn tại trong catalog. */
  diagnosticCodes: ReadonlySet<string>;
}

/** Kiểm coverage Help; trả danh sách lỗi (rỗng = đạt). */
export function checkHelpCoverage(input: HelpCoverageInput): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const topic of input.topics) {
    if (ids.has(topic.id)) errors.push(`chủ đề trùng id: ${topic.id}`);
    ids.add(topic.id);
  }
  const covered = new Set(input.topics.flatMap((t) => t.routes));
  for (const route of input.realRoutes) {
    if (!covered.has(route) && !(route in input.exemptions)) {
      errors.push(`route thật thiếu Help: ${route}`);
    }
  }
  const allRoutes = new Set(input.allRoutes);
  for (const topic of input.topics) {
    for (const route of topic.routes) {
      if (!allRoutes.has(route)) errors.push(`${topic.id}: route không tồn tại ${route}`);
    }
    for (const route of topic.relatedRoutes) {
      if (!allRoutes.has(route)) errors.push(`${topic.id}: liên kết màn hỏng ${route}`);
    }
    for (const rel of topic.related) {
      if (!ids.has(rel)) errors.push(`${topic.id}: chủ đề liên quan không tồn tại ${rel}`);
    }
    for (const code of topic.codes) {
      if (!input.diagnosticCodes.has(code)) {
        errors.push(`${topic.id}: mã chẩn đoán không có trong catalog ${code}`);
      }
    }
    if (topic.keywords.length === 0) errors.push(`${topic.id}: thiếu từ khóa tìm kiếm`);
  }
  // Ba lớp Help: mỗi module có overview; overview link tới workflow của module.
  const modules = new Set(input.topics.map((t) => t.module));
  for (const mod of modules) {
    const overviewTopic = input.topics.find((t) => t.module === mod && t.layer === 'overview');
    if (mod !== 'reports' && overviewTopic === undefined) {
      errors.push(`module ${mod} thiếu chủ đề overview (lớp 3)`);
    }
    if (overviewTopic !== undefined) {
      const linked = new Set(overviewTopic.related);
      const workflows = input.topics.filter((t) => t.module === mod && t.layer === 'workflow');
      if (!workflows.some((w) => linked.has(w.id))) {
        errors.push(`${overviewTopic.id}: overview không link workflow nào của module ${mod}`);
      }
    }
  }
  if (!input.topics.some((t) => t.layer === 'contextual')) {
    errors.push('thiếu lớp contextual');
  }
  for (const route of Object.keys(input.exemptions)) {
    if (!allRoutes.has(route)) errors.push(`ngoại lệ Help cho route không tồn tại: ${route}`);
  }
  return errors;
}

/** Kiểm nội dung: đủ chủ đề, đủ 7 mục không rỗng, vi/en cùng tập. */
export function checkHelpContent(
  topics: HelpTopicMeta[],
  vi: HelpContent,
  en: HelpContent,
): string[] {
  const errors: string[] = [];
  for (const [lang, content] of [['vi', vi], ['en', en]] as const) {
    for (const topic of topics) {
      const c = content[topic.id];
      if (c === undefined) {
        errors.push(`${lang}: thiếu nội dung chủ đề ${topic.id}`);
        continue;
      }
      if (c.title.trim() === '' || c.purpose.trim() === '' || c.when.trim() === '') {
        errors.push(`${lang}/${topic.id}: tiêu đề/mục đích/khi nào dùng rỗng`);
      }
      for (const [field, list] of [
        ['steps', c.steps],
        ['statuses', c.statuses],
        ['errors', c.errors],
        ['limits', c.limits],
      ] as const) {
        if (list.length === 0 || list.some((s) => s.trim() === '')) {
          errors.push(`${lang}/${topic.id}: mục ${field} rỗng`);
        }
        if (field === 'steps' && list.some((s) => /^\d+\.\s/.test(s.trim()))) {
          errors.push(`${lang}/${topic.id}: steps đã đánh số sẵn (render <ol> sẽ trùng "1. 1.")`);
        }
      }
    }
    for (const id of Object.keys(content)) {
      if (!topics.some((t) => t.id === id)) errors.push(`${lang}: nội dung thừa ${id}`);
    }
  }
  return errors;
}

/** Ảnh chụp thật từ app cho Help (bổ sung 16:40): file local offline,
 * nạp lười ngoài bundle shell; alt vi/en bắt buộc; caption đánh số khớp bước. */
export interface HelpScreenshot {
  id: string;
  topicId: string;
  /** Đường dẫn asset local, vd /help/run-overview-light.png (không CDN). */
  src: string;
  theme: 'light' | 'dark' | 'hmi-calm';
  altVi: string;
  altEn: string;
  /** Chú thích đánh số khớp bước workflow (vi/en cùng số mục). */
  captionsVi: string[];
  captionsEn: string[];
}

export function checkHelpScreenshots(
  topics: HelpTopicMeta[],
  shots: HelpScreenshot[],
  fileExists: (src: string) => boolean,
): string[] {
  const errors: string[] = [];
  const ids = new Set(topics.map((t) => t.id));
  const shotIds = new Set<string>();
  for (const shot of shots) {
    if (shotIds.has(shot.id)) errors.push(`screenshot trùng id: ${shot.id}`);
    shotIds.add(shot.id);
    if (!ids.has(shot.topicId)) errors.push(`${shot.id}: chủ đề không tồn tại ${shot.topicId}`);
    if (
      !shot.src.startsWith('/help/') ||
      shot.src.includes('://') ||
      shot.src.includes('..') ||
      shot.src.includes('\\')
    ) {
      errors.push(`${shot.id}: src phải là asset local /help/... : ${shot.src}`);
    } else if (!fileExists(shot.src)) {
      errors.push(`${shot.id}: file ảnh không tồn tại ${shot.src}`);
    }
    if (shot.altVi.trim() === '' || shot.altEn.trim() === '') {
      errors.push(`${shot.id}: alt text vi/en rỗng`);
    }
    if (
      shot.captionsVi.length === 0 ||
      shot.captionsVi.length !== shot.captionsEn.length ||
      shot.captionsVi.some((c) => c.trim() === '') ||
      shot.captionsEn.some((c) => c.trim() === '')
    ) {
      errors.push(`${shot.id}: caption đánh số vi/en thiếu hoặc lệch số mục`);
    }
  }
  // Overview + workflow chính phải có ảnh thật.
  for (const topic of topics) {
    if (topic.layer === 'overview' && !shots.some((s) => s.topicId === topic.id)) {
      errors.push(`${topic.id}: overview thiếu screenshot thật`);
    }
  }
  return errors;
}

/** Sự kiện phím tối thiểu để quyết định phím tắt shell (thuần, test được). */
export interface ShellShortcutEvent {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  targetTagName?: string | null;
  targetContentEditable?: boolean;
  targetInHmiDesigner?: boolean;
}

export type ShellShortcutAction = 'palette' | 'help' | null;

/**
 * Quyết định phím tắt shell: Ctrl/Cmd+K → palette (kể cả khi đang gõ),
 * `?` ngoài ô nhập → Help. HMI designer có trợ giúp `?` riêng nên
 * không mở chồng HelpPanel. Caller PHẢI preventDefault khi action
 * khác null — thiếu preventDefault ở nhánh `?` là gốc OQ-691 (panel
 * focus ô tìm nên ký tự `?` rơi vào ô, lọc che chủ đề màn hiện tại).
 */
export function shellShortcutAction(e: ShellShortcutEvent): ShellShortcutAction {
  if ((e.ctrlKey === true || e.metaKey === true) && e.key.toLowerCase() === 'k') {
    return 'palette';
  }
  const typing =
    e.targetTagName === 'INPUT' ||
    e.targetTagName === 'TEXTAREA' ||
    e.targetTagName === 'SELECT' ||
    e.targetContentEditable === true;
  if (
    e.key === '?' &&
    !typing &&
    e.ctrlKey !== true &&
    e.metaKey !== true &&
    e.altKey !== true &&
    e.targetInHmiDesigner !== true
  ) {
    return 'help';
  }
  return null;
}

/**
 * Esc đóng HelpPanel trả tiêu điểm về đâu: phần tử trước khi mở nếu là
 * phần tử thật còn trong DOM; mở bằng phím `?` khi focus ở body (hoặc
 * opener đã rời DOM) thì về nút Trợ giúp của shell thay vì body
 * (OQ-691).
 */
export function helpFocusRestore(
  opener: { tagName: string; isConnected: boolean } | null,
): 'opener' | 'help-button' {
  if (
    opener === null ||
    !opener.isConnected ||
    opener.tagName === 'BODY' ||
    opener.tagName === 'HTML'
  ) {
    return 'help-button';
  }
  return 'opener';
}
