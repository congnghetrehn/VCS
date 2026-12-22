// Nội dung Help vi khai báo có cấu trúc — @vcs/web (P6.7.0).
// Nạp lười qua content.ts; không chôn chuỗi dài trong component.
import type { HelpContent } from './help-core.js';

export const HELP_CONTENT_VI: HelpContent = {
  "shell": {
    "title": "Khung ứng dụng, giao diện và vai trò",
    "purpose": "Khung chung quanh mọi màn: menu module, thanh mô phỏng, dock Problems/Events/Jobs, chọn giao diện sáng/tối/HMI-calm, ngôn ngữ và vai trò.",
    "when": "Mọi lúc làm việc; đổi giao diện khi chuyển giữa văn phòng (sáng/tối) và phòng vận hành (HMI-calm theo ISA-101).",
    "steps": [
      "Chọn module ở menu trái; màn chi tiết mở trong vùng chính.",
      "Đổi giao diện/ngôn ngữ ở thanh trên; lựa chọn được ghi nhớ trên máy này.",
      "Xem dock cuối màn để biết lỗi (Problems), sự kiện (Events) và việc nền (Jobs).",
      "Bấm Trợ giúp hoặc phím ? để mở trợ giúp của màn hiện tại."
    ],
    "statuses": [
      "Màu không bao giờ là tín hiệu duy nhất: trạng thái luôn kèm biểu tượng và chữ.",
      "HMI-calm: nền trung tính, trạng thái thường xám; màu mạnh chỉ cho bất thường (lỗi, chặn, bẩn, miễn trừ).",
      "Nhãn vai trò cho biết quyền hiện tại; nút bị khóa kèm lý do khi vai trò không đủ quyền."
    ],
    "errors": [
      "AUTH-E001: chưa xác thực hoặc token vai trò không hợp lệ — đăng nhập lại bằng token vai trò.",
      "AUTH-E002: vai trò hiện tại không có quyền — đổi vai trò hoặc nhờ engineer thực hiện.",
      "JOB-E001: việc nền lỗi — mở dock Jobs xem mã chẩn đoán và nhật ký."
    ],
    "limits": [
      "Giao diện là bản web chạy trên máy chủ VCS; chưa có vỏ desktop Electron (spike đóng gói ở M6.7).",
      "Token vai trò lưu phía máy chủ dạng băm; trình duyệt không giữ mật khẩu."
    ]
  },
  "shortcuts": {
    "title": "Phím tắt và bảng lệnh",
    "purpose": "Thao tác nhanh bằng bàn phím: mở bảng lệnh, trợ giúp, điều hướng module mà không cần chuột.",
    "when": "Khi làm việc lâu trên desktop; trên tablet dùng nút chạm (mục tiêu chạm tối thiểu 44px).",
    "steps": [
      "Ctrl+K (hoặc Cmd+K): mở bảng lệnh, gõ tên màn/chủ đề rồi Enter.",
      "Phím ?: mở panel Trợ giúp của màn hiện tại.",
      "Esc: đóng panel/hộp thoại và trả tiêu điểm về nút đã mở.",
      "Tab/Shift+Tab: di chuyển tiêu điểm; vòng tiêu điểm luôn nhìn thấy."
    ],
    "statuses": [
      "Tiêu điểm bàn phím có viền rõ ở mọi giao diện.",
      "Chuyển động giảm theo cài đặt prefers-reduced-motion của hệ điều hành."
    ],
    "errors": [
      "Phím ? không mở trợ giúp khi đang gõ trong ô nhập — bấm nút Trợ giúp ở thanh trên."
    ],
    "limits": [
      "Phím tắt không hoạt động trong màn legacy nhúng."
    ]
  },
  "help": {
    "title": "Trợ giúp và tìm kiếm",
    "purpose": "Tìm hướng dẫn theo từ khóa, module hoặc mã chẩn đoán; mỗi chủ đề gồm mục đích, bước làm, ý nghĩa trạng thái, lỗi thường gặp và giới hạn.",
    "when": "Khi gặp mã chẩn đoán lạ, trạng thái không rõ, hoặc lần đầu dùng một màn.",
    "steps": [
      "Bấm Trợ giúp hoặc phím ? để xem chủ đề của màn hiện tại mà không mất ngữ cảnh.",
      "Gõ từ khóa (có dấu hoặc không dấu) hoặc mã chẩn đoán như FAT-E001 để tìm.",
      "Mở trang Trợ giúp đầy đủ để xem mọi chủ đề theo module.",
      "Từ thông báo lỗi có mã chẩn đoán, bấm liên kết trợ giúp để tới đúng chủ đề."
    ],
    "statuses": [
      "Kết quả tìm xếp theo độ khớp: mã chẩn đoán và tiêu đề nặng hơn nội dung."
    ],
    "errors": [
      "Không thấy chủ đề: thử từ khóa ngắn hơn hoặc thuật ngữ tiếng Anh tương đương."
    ],
    "limits": [
      "Nội dung trợ giúp là tài liệu tĩnh đi kèm bản cài, dùng được ngoại tuyến; chưa có tour hướng dẫn/video (P6.7.3)."
    ]
  },
  "projects": {
    "title": "Workspace và dự án",
    "purpose": "Mở, tạo và chuyển dự án trong workspace; mỗi dự án là một thư mục định nghĩa trên đĩa, kết quả chạy lưu ở cơ sở dữ liệu và gói bằng chứng.",
    "when": "Đầu phiên làm việc, hoặc khi bắt đầu dự án commissioning mới.",
    "steps": [
      "Chọn dự án trong danh sách để mở bảng điều khiển của dự án.",
      "Tạo dự án mới bằng trình hướng dẫn: tên, mẫu khởi đầu, xác nhận.",
      "Kiểm tra trạng thái bẩn (dirty) trước khi chuyển dự án."
    ],
    "statuses": [
      "Dirty (bẩn): định nghĩa đã đổi so với baseline đã khóa — kèm biểu tượng và chữ, không chỉ màu.",
      "Locked (đã khóa): baseline/FAT đã khóa, không sửa trực tiếp."
    ],
    "errors": [
      "PJ-E001: dự án không hợp lệ — xem chi tiết chẩn đoán trong thông báo.",
      "WA-E001: workspace không hợp lệ — kiểm tra workspace.yaml."
    ],
    "limits": [
      "Chưa hỗ trợ nhiều người sửa cùng lúc trên cùng dự án."
    ]
  },
  "dashboard": {
    "title": "Bảng điều khiển dự án",
    "purpose": "Tổng quan một dự án: trạng thái dữ liệu, kiểm chứng, FAT và việc đang chờ, để biết bước tiếp theo.",
    "when": "Sau khi mở dự án và trước mỗi buổi FAT/commissioning.",
    "steps": [
      "Đọc các thẻ trạng thái theo module.",
      "Bấm vào thẻ để tới màn chi tiết tương ứng.",
      "Kiểm tra mục việc chờ và lỗi gần nhất ở dock Problems."
    ],
    "statuses": [
      "Passed/Failed/Blocked kèm biểu tượng và chữ; Blocked nghĩa là thiếu điều kiện tiên quyết, không phải lỗi chương trình."
    ],
    "errors": [
      "Thẻ trống nghĩa là chưa có dữ liệu chạy — chạy kiểm chứng hoặc tạo phiên FAT trước."
    ],
    "limits": [
      "Số liệu là ảnh chụp từ cơ sở dữ liệu tại thời điểm tải; tải lại trang để cập nhật."
    ]
  }
};
