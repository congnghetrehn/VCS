// Nội dung Help vi khai báo có cấu trúc — @vcs/web (P6.7.0).
// Nạp lười qua content.ts; không chôn chuỗi dài trong component.
// Ba lớp: overview/workflow/contextual (bổ sung anh Tiến 16:40 22/12).
import type { HelpContent } from './help-core.js';

export const HELP_CONTENT_VI: HelpContent = {
  "shell": {
    "title": "Khung ứng dụng, giao diện và vai trò",
    "purpose": "Khung chung quanh mọi màn: menu 6 nhóm theo workflow (Tổng quan → Thiết kế & dữ liệu → Điều khiển & mô phỏng → Kiểm chứng & nghiệm thu → Huấn luyện → Hệ thống), thanh mô phỏng, dock Problems/Events/Jobs, chọn giao diện sáng/tối/HMI-calm, ngôn ngữ và vai trò.",
    "when": "Mọi lúc làm việc; đổi giao diện khi chuyển giữa văn phòng (sáng/tối) và phòng vận hành (HMI-calm theo ISA-101).",
    "steps": [
      "Chọn module ở menu trái theo nhóm workflow: Thư viện nằm ở Thiết kế & dữ liệu, 3D Twin ở Điều khiển & mô phỏng; màn chi tiết mở trong vùng chính, mục đang mở được tô nền + vạch màu nhóm. Nhóm không có module nào vào được theo vai trò sẽ ẩn hẳn. Trên tablet/màn hẹp menu thu vào ngăn kéo, bấm nút menu để mở và bấm vùng mờ hoặc Esc để đóng.",
      "Đổi giao diện/ngôn ngữ ở thanh trên; lựa chọn được ghi nhớ trên máy này.",
      "Xem dock cuối màn để biết lỗi (Problems), sự kiện (Events) và việc nền (Jobs). Event log chỉ ghi sự kiện thật: nhịp tim trạng thái gateway comms mỗi giây không vào log, chỉ chuyển trạng thái gateway/endpoint mới ghi một dòng (vd comms mb1: running → stopped); dòng trùng liên tiếp gộp thành một dòng ×N và số trên tab đếm theo dòng đã gộp.",
      "Ở dock Problems, bấm Tới nguồn để nhảy đúng màn của file diagnostic (kèm ngữ cảnh file/dòng); mục không map được màn đích thì không có nút này.",
      "Bấm Trợ giúp hoặc phím ? để mở trợ giúp của màn hiện tại."
    ],
    "statuses": [
      "Màu nhóm ở ô biểu tượng menu, tiêu đề nhỏ trên đầu màn (eyebrow) và thẻ nhóm ở Bảng điều khiển chỉ để định hướng vị trí trong workflow — không phải trạng thái hay alarm. Màu không bao giờ là tín hiệu duy nhất: trạng thái luôn kèm biểu tượng và chữ; đỏ/vàng chỉ dành cho alarm/bất thường thật.",
      "HMI-calm: nền trung tính, trạng thái thường xám; màu mạnh chỉ cho bất thường (lỗi, chặn, bẩn, miễn trừ).",
      "Nhãn vai trò cho biết quyền hiện tại; nút bị khóa kèm lý do khi vai trò không đủ quyền."
    ],
    "errors": [
      "AUTH-E001: chưa xác thực hoặc token vai trò không hợp lệ — đăng nhập lại bằng token vai trò.",
      "AUTH-E002: vai trò hiện tại không có quyền — đổi vai trò hoặc nhờ engineer thực hiện.",
      "JOB-E001: việc nền lỗi — mở dock Jobs xem mã chẩn đoán và nhật ký."
    ],
    "limits": [
      "Giao diện là bản web chạy trên máy chủ VCS; chưa có vỏ desktop Electron (spike đóng gói đang hoãn theo waiver OQ-690, chờ quyết định).",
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
      "Nội dung trợ giúp là tài liệu tĩnh đi kèm bản cài, dùng được ngoại tuyến; chưa có tour tương tác/video trong webapp — lộ trình tự học nằm ở Tutorial/kit training offline (chủ đề Tutorial)."
    ]
  },
  "tutorial": {
    "title": "Tutorial cầm tay chỉ việc và bộ kit training offline",
    "purpose": "Lộ trình tự học trọn workflow virtual commissioning trên dự án mẫu crusher-sequence: 22 chương (0–21) + phụ lục A–G, mỗi chương một hành động một bước đúng nhãn giao diện, ảnh thật, số kỳ vọng đã kiểm chạy thật, checkpoint và đáp án bài tập. Tutorial là tài liệu đi kèm bộ kit training offline (webapp + tutorial Markdown/PDF + project mẫu + training-data), không nằm trong webapp này.",
    "when": "Người mới lần đầu dùng VCS, chuẩn bị buổi đào tạo, hoặc cần tra nhanh chương nào dạy màn/chức năng nào trước khi mở PDF.",
    "steps": [
      "Đi nhanh cho người mới: chương 0 (VCS và workflow) → 1 (cài/chạy/mở crusher) → 3 (dữ liệu/import IO) → 8 (chạy mô phỏng) → 12 (đọc ma trận C&E) → 13 (sinh/soạn test) → 16–18 (chuẩn bị FAT, phiên FAT, gói FAT + verify không cần cơ sở dữ liệu).",
      "Bản đồ chương: 2 project/baseline, 4 equipment/topology/process/packs, 5 nhất quán/truy vết, 6 controller/comms, 7 nạp archive rung, 9 scope/trend, 10 tiêm lỗi/alarm, 11 HMI, 14 kiểm chứng nâng cao (equivalence/mutation/coverage), 15 capstone trọn workflow, 19 twin 3D read-only, 20 đào tạo instructor/trainee, 21 vận hành/quản trị.",
      "Phụ lục tra cứu: A ma trận bao phủ (mọi route/Help/CLI thuộc chương nào, waiver có lý do), B tra mã diagnostic theo nhóm, C thuật ngữ/phím tắt, D checklist dự án thật, E tra lệnh CLI, F đáp án + số kỳ vọng, G changelog + tương thích phiên bản và luật cập nhật tutorial sau mỗi cổng Gx.",
      "Mở tài liệu: trong bộ kit training, đọc tutorial/vcs-tutorial.pdf (bản in chính thức, mục lục/anchor theo chương) hoặc tutorial/README.md (Markdown cùng nguồn); file thực hành nằm ở training-data/ theo chương, khai trong tutorial/training-data.md. Trong repo mã nguồn, cùng nội dung ở docs/tutorial/.",
      "Chạy thực hành: giải nén kit ra ổ local không dấu cách, double-click chay-crusher.bat (cổng 4170) rồi làm theo chương 1; chương nào bảo mở/import file thì lấy đúng file training-data/ của chương đó, không tự chế dữ liệu. Lệnh CLI trong kit: mở Command Prompt tại thư mục kit gõ vcs <lệnh> qua shim vcs.bat (ví dụ vcs version); workspace trống chương 2 chạy chay-workspace.bat (thư mục workspace/ trong kit)."
    ],
    "statuses": [
      "Số kỳ vọng trong tutorial khớp app 0.1.0 tại commit đóng băng ghi ở phụ lục G; chạy bản khác thì đối chiếu phụ lục G + ma trận bao phủ trước khi kết luận tutorial sai.",
      "Checkpoint đạt nghĩa là trạng thái máy bạn khớp tuyến học; checkpoint không đạt thì dừng ở mục Nếu không giống hình của chương, đừng đi tiếp với trạng thái sai."
    ],
    "errors": [
      "Không thấy thư mục tutorial/ hoặc training-data/: bạn đang dùng kit webapp cũ (chỉ có webapp, không phải bộ training) — dùng bộ kit training đầy đủ hoặc đọc docs/tutorial/ trong repo.",
      "Số Problems/số cell khác tutorial: kiểm dự án đang mở có phải bản sao sạch của crusher-sequence không và bản app có đúng commit đóng băng ở phụ lục G không; bản sao đã sửa/import/tạo phiên thì số đổi là đúng hành vi.",
      "File thực hành không khớp manifest: đối chiếu MANIFEST.yaml của kit (phiên bản/commit/SHA256 từng phần) — kit giải nén thiếu hoặc lẫn kit cũ thì giải nén lại bản mới vào thư mục trống."
    ],
    "limits": [
      "Webapp không phục vụ Markdown/PDF tutorial trực tiếp: chủ đề Help này là bản đồ + đường tới tài liệu trong kit/repo, dùng được ngoại tuyến; deep-link chương là anchor trong PDF/Markdown của kit.",
      "Dữ liệu thực hành là synthetic/mẫu, không phải dữ liệu khách hay manual hãng; mô phỏng nội bộ không phải PLC thật, training/practice không phải bằng chứng FAT hay chứng chỉ official — giới hạn bằng chứng nêu tại chỗ từng chương (witness tự xác nhận, ký lite không PKI, twin read-only).",
      "Bản tiếng Việt là chuẩn; bản tiếng Anh của tutorial chưa dịch, chờ brief riêng (G6.9/M6 đã ký)."
    ]
  },
  "projects": {
    "title": "Workspace và dự án",
    "purpose": "Mở, tạo và chuyển dự án trong workspace; mỗi dự án là một thư mục định nghĩa trên đĩa, kết quả chạy lưu ở cơ sở dữ liệu và gói bằng chứng.",
    "when": "Đầu phiên làm việc, hoặc khi bắt đầu dự án commissioning mới.",
    "steps": [
      "Chọn dự án trong danh sách để mở bảng điều khiển của dự án.",
      "Tạo dự án mới bằng trình hướng dẫn: tên, mẫu khởi đầu, xác nhận.",
      "Kiểm tra trạng thái bẩn (dirty) trước khi chuyển dự án.",
      "Xuất zip: khi job done, hộp hiện tên file, kích thước, số file, SHA-256 gói zip và SHA-256 manifest để đối chiếu sau khi tải."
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
    "purpose": "Tổng quan một dự án: trạng thái dữ liệu, kiểm chứng, FAT, việc đang chờ và thẻ 6 nhóm workflow để đi thẳng tới bước tiếp theo.",
    "when": "Sau khi mở dự án và trước mỗi buổi FAT/commissioning.",
    "steps": [
      "Đọc các thẻ trạng thái theo module.",
      "Bấm thẻ nhóm workflow (Tổng quan, Thiết kế & dữ liệu, Điều khiển & mô phỏng, Kiểm chứng & nghiệm thu, Huấn luyện, Hệ thống) để tới module đầu tiên vào được của nhóm theo vai trò; màu thẻ là màu định hướng của nhóm, không phải trạng thái.",
      "Bấm vào thẻ trạng thái để tới màn chi tiết tương ứng.",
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
  },
  "data-sources": {
    "title": "Nguồn dữ liệu và nhập dữ liệu",
    "purpose": "Khai báo và nhập IO list, tag list, bảng thiết bị từ Excel/CSV/export TIA vào dự án.",
    "when": "Khi nhận dữ liệu mới hoặc cập nhật danh sách tín hiệu.",
    "steps": [
      "Chọn loại nguồn và tải file mẫu nếu cần.",
      "Tải file lên, xem staging và ánh xạ cột.",
      "Xác nhận nhập; đọc chẩn đoán từng dòng lỗi.",
      "Chạy kiểm nhất quán sau khi nhập."
    ],
    "statuses": [
      "Dòng lỗi hiển thị mã và vị trí; nhập một phần không âm thầm bỏ dòng."
    ],
    "errors": [
      "SRC-E001/IO-E001: file hoặc cột không đúng định dạng — sửa file nguồn rồi nhập lại."
    ],
    "limits": [
      "Import SCADA chưa có mẫu thật; kiểm tra kỹ ánh xạ cột với dữ liệu công ty."
    ]
  },
  "data-consistency": {
    "title": "Kiểm tra nhất quán dữ liệu",
    "purpose": "Kiểm chéo giữa các nguồn: tag thiếu/thừa, địa chỉ trùng, kiểu lệch, thiết bị không khớp.",
    "when": "Sau mỗi lần nhập dữ liệu và trước khi sinh test/FAT.",
    "steps": [
      "Chạy kiểm nhất quán.",
      "Lọc theo mức error/warning.",
      "Mở chi tiết từng lệch, sửa ở nguồn gốc.",
      "Chạy lại tới khi hết error."
    ],
    "statuses": [
      "Error chặn bước sau; warning là điểm cần rà soát."
    ],
    "errors": [
      "CON-E001: lệch cấu trúc nguồn — xem gợi ý trong chẩn đoán.",
      "CON-W001: cảnh báo nhất quán — ghi nhận hoặc sửa trước FAT."
    ],
    "limits": [
      "Kiểm nhất quán không chứng minh dữ liệu đúng với hiện trường; vẫn cần loop check."
    ]
  },
  "data-topology": {
    "title": "Topology thiết bị",
    "purpose": "Sơ đồ thiết bị và liên kết vật liệu/tín hiệu/interlock để rà soát cấu trúc nhà máy.",
    "when": "Khi rà soát thiết kế hoặc truy vết ảnh hưởng của một thiết bị.",
    "steps": [
      "Chọn thiết bị trên sơ đồ.",
      "Xem liên kết vào/ra và interlock.",
      "Lọc theo khu vực/loại thiết bị."
    ],
    "statuses": [
      "Cạnh vật liệu/tín hiệu/interlock phân biệt bằng màu kèm nhãn; interlock đỏ là an toàn."
    ],
    "errors": [
      "TOP-E001: liên kết topology không hợp lệ — kiểm tra khai báo thiết bị."
    ],
    "limits": [
      "Sơ đồ là bản khai báo, không phải P&ID chính thức."
    ]
  },
  "data-design-review": {
    "title": "Rà soát thiết kế",
    "purpose": "Danh sách finding rà soát thiết kế sinh từ dữ liệu và quy tắc, để xử lý trước FAT.",
    "when": "Sau kiểm nhất quán, trong buổi review thiết kế.",
    "steps": [
      "Mở danh sách finding theo mức.",
      "Gán xử lý: sửa, chấp nhận có lý do, hoặc hoãn.",
      "Chạy lại rà soát để xác nhận đã hết."
    ],
    "statuses": [
      "Finding mở/đã xử lý kèm chữ; chấp nhận phải có lý do."
    ],
    "errors": [
      "DR-001: cause không có effect trong ma trận C&E — bổ sung hoặc xóa cause thừa."
    ],
    "limits": [
      "Quy tắc rà soát chưa phủ mọi tiêu chuẩn công ty; bổ sung theo dự án."
    ]
  },
  "data-refs": {
    "title": "Tham chiếu và truy vết",
    "purpose": "Xem một đối tượng được tham chiếu ở đâu để đổi tên/xóa an toàn.",
    "when": "Trước khi đổi tên tag/thiết bị hoặc xóa định nghĩa.",
    "steps": [
      "Tìm đối tượng.",
      "Xem mọi nơi tham chiếu.",
      "Đổi tên qua chức năng rename để cập nhật đồng bộ.",
      "Nhảy từ Problems (file comms/) tới đây sẽ lọc sẵn entity thuộc file nguồn và hiện banner ngữ cảnh; bấm Hiện mọi entity để bỏ lọc."
    ],
    "statuses": [
      "Tham chiếu hỏng hiển thị mức error kèm vị trí."
    ],
    "errors": [
      "REF-E001: tham chiếu tới đối tượng không tồn tại."
    ],
    "limits": [
      "Tham chiếu trong chương trình PLC ngoài VCS không truy vết được."
    ]
  },
  "data-legacy": {
    "title": "Màn legacy IO và C&E",
    "purpose": "Màn cũ cho IO list và ma trận Cause & Effect trong lúc module dữ liệu mới hoàn thiện.",
    "when": "Khi cần xem/sửa ma trận C&E theo cách cũ hoặc đối chiếu dữ liệu.",
    "steps": [
      "Mở màn legacy tương ứng từ menu dữ liệu.",
      "Kiểm tra ma trận và xuất kết quả nếu cần.",
      "Ưu tiên nhập dữ liệu qua Nguồn dữ liệu mới."
    ],
    "statuses": [
      "Banner legacy nhắc đây là màn chuyển tiếp."
    ],
    "errors": [
      "CE-E001: trùng id cause trong ma trận."
    ],
    "limits": [
      "Màn legacy sẽ bị thay khi module mới đủ tính năng; không thêm tính năng mới ở đây."
    ]
  },
  "model-equipment": {
    "title": "Mô hình thiết bị",
    "purpose": "Khai báo mô hình thiết bị (motor, van…) dùng cho mô phỏng và sinh test.",
    "when": "Khi thiết lập dự án hoặc bổ sung loại thiết bị.",
    "steps": [
      "Chọn loại thiết bị từ thư viện.",
      "Đặt tham số và gắn tag.",
      "Kiểm tra trạng thái mô hình khi chạy."
    ],
    "statuses": [
      "Tham số ngoài khoảng hiển thị cảnh báo kèm giá trị."
    ],
    "errors": [
      "Thiếu gắn tag: thiết bị hiện UNBOUND, không tự đoán."
    ],
    "limits": [
      "Mô hình quá trình đầy đủ nằm ở Quá trình — Process Kit + Equipment DSL/Model Studio trong nhóm Mô hình; màn này là mô hình thiết bị cơ bản."
    ]
  },
  "controller-setup": {
    "title": "Thiết lập bộ điều khiển",
    "purpose": "Khai báo adapter PLC/PLCSIM, nhập chương trình và kiểm tra kết nối bridge.",
    "when": "Khi nối VCS với PLCSIM/TIA hoặc đổi instance.",
    "steps": [
      "Chọn adapter và phiên bản API.",
      "Nhập chương trình/export từ TIA.",
      "Kiểm tra kết nối và tag list.",
      "Chạy thử ở Tổng quan chạy."
    ],
    "statuses": [
      "Kết nối đạt/lỗi kèm mã BRG và gợi ý sửa."
    ],
    "errors": [
      "BRG-E020: API PLCSIM không tương thích — kiểm tra phiên bản và probe.",
      "BRG-E022: thiếu quyền Windows PlcSimUsers/TIA Openness."
    ],
    "limits": [
      "Rig thật cần TIA V21.0 base + PLCSIM Advanced V8.0 Update 1 theo pin dự án."
    ]
  },
  "run-overview": {
    "title": "Tổng quan chạy mô phỏng",
    "purpose": "Khởi động/dừng/tạm dừng mô phỏng, chọn bộ điều khiển và xem trạng thái tổng.",
    "when": "Mỗi phiên kiểm tra logic hoặc trình diễn.",
    "steps": [
      "Chọn bộ điều khiển (SoftPlc/PLCSIM).",
      "Bấm Chạy; theo dõi thời gian mô phỏng.",
      "Tạm dừng/bước từng chu kỳ khi gỡ lỗi.",
      "Dừng và lưu ghi hình nếu cần bằng chứng."
    ],
    "statuses": [
      "Running xanh kèm biểu tượng chạy; Paused vàng kèm biểu tượng dừng tạm."
    ],
    "errors": [
      "RUN-E001: không khởi động được — xem chẩn đoán kèm theo."
    ],
    "limits": [
      "SoftPlc là mô phỏng logic, không thay thế kiểm chứng trên PLC thật."
    ]
  },
  "run-watch": {
    "title": "Watch tag và force giá trị",
    "purpose": "Theo dõi giá trị tag trực tiếp và ghi/force giá trị để kiểm tra logic.",
    "when": "Khi gỡ lỗi logic hoặc chuẩn bị điều kiện test.",
    "steps": [
      "Thêm tag vào bảng watch.",
      "Đọc giá trị và chất lượng tín hiệu.",
      "Ghi giá trị; force khi cần giữ cố định.",
      "Bỏ force sau khi xong."
    ],
    "statuses": [
      "Giá trị force hiển thị nhãn rõ; tag stale có cảnh báo."
    ],
    "errors": [
      "RUN-E002: ghi tag thất bại — kiểm tra kiểu và quyền."
    ],
    "limits": [
      "Force trên PLCSIM thật ảnh hưởng instance đang chạy; chỉ dùng khi đã thống nhất."
    ]
  },
  "run-scope": {
    "title": "Scope biểu đồ",
    "purpose": "Ghi và xem biểu đồ tín hiệu theo thời gian, trigger và con trỏ đo.",
    "when": "Khi phân tích đáp ứng, dao động hoặc trình tự khởi động.",
    "steps": [
      "Chọn tín hiệu và thang đo.",
      "Đặt trigger nếu cần bắt sự kiện.",
      "Chạy mô phỏng, dùng con trỏ A/B đo khoảng.",
      "Xuất dữ liệu biểu đồ khi cần báo cáo."
    ],
    "statuses": [
      "Màu chuỗi phân biệt, không dùng đỏ alarm cho dữ liệu thường; trigger đỏ là mốc bất thường."
    ],
    "errors": [
      "Không có dữ liệu: kiểm tra mô phỏng đang chạy và tín hiệu đã chọn."
    ],
    "limits": [
      "Hiệu năng biểu đồ 20k điểm đã kiểm trên máy thật; dự án lớn hơn cần đo lại."
    ]
  },
  "run-faults": {
    "title": "Tiêm lỗi",
    "purpose": "Tiêm lỗi cảm biến/thiết bị để kiểm tra phản ứng bảo vệ và alarm.",
    "when": "Khi kiểm chứng interlock và xử lý sự cố.",
    "steps": [
      "Chọn điểm tiêm lỗi và kiểu lỗi.",
      "Kích hoạt lỗi trong lúc chạy.",
      "Quan sát alarm/interlock ở Events và Watch.",
      "Gỡ lỗi và xác nhận phục hồi."
    ],
    "statuses": [
      "Lỗi đang tiêm hiển thị nhãn đỏ kèm chữ; gỡ lỗi phải xác nhận."
    ],
    "errors": [
      "Không tiêm được: điểm lỗi chưa gắn mô hình thiết bị."
    ],
    "limits": [
      "Tiêm lỗi trên rig thật cần quy trình an toàn riêng của nhà máy."
    ]
  },
  "run-events": {
    "title": "Sự kiện và alarm",
    "purpose": "Nhật ký sự kiện/alarm theo thời gian mô phỏng để truy vết diễn biến.",
    "when": "Sau mỗi phiên chạy hoặc khi alarm xuất hiện.",
    "steps": [
      "Lọc sự kiện theo mức/loại.",
      "Bấm sự kiện để xem ngữ cảnh tag.",
      "Xuất nhật ký cho báo cáo."
    ],
    "statuses": [
      "Alarm chưa xác nhận nổi bật kèm biểu tượng; đã xác nhận vẫn lưu vết."
    ],
    "errors": [
      "Thiếu sự kiện mong đợi: kiểm tra điều kiện sinh alarm và thời gian mô phỏng."
    ],
    "limits": [
      "Nhật ký là bằng chứng mô phỏng, không phải historian nhà máy."
    ]
  },
  "run-recordings": {
    "title": "Ghi hình và phát lại",
    "purpose": "Ghi phiên chạy (input journal) để phát lại tất định và dựng test từ ghi hình.",
    "when": "Khi cần bằng chứng tái lập hoặc biến phiên chạy tay thành kiểm thử.",
    "steps": [
      "Bật ghi trước khi chạy.",
      "Thực hiện thao tác; dừng ghi.",
      "Phát lại và so hash kết quả.",
      "Dựng test từ ghi hình trong Builder."
    ],
    "statuses": [
      "Phát lại SoftPlc phải trùng hash; controller ngoài là best-effort kèm cảnh báo."
    ],
    "errors": [
      "REC-E001: ghi hình hỏng/không phát lại được — xem chẩn đoán."
    ],
    "limits": [
      "Recording giữ vô hạn tới khi engineer xóa tường minh; quản lý dung lượng thủ công."
    ]
  },
  "run-snapshots": {
    "title": "Snapshot trạng thái",
    "purpose": "Chụp trạng thái mô phỏng để khôi phục nhanh một điều kiện kiểm tra.",
    "when": "Trước chuỗi thao tác dài hoặc khi cần lặp lại điều kiện hiếm.",
    "steps": [
      "Tạo snapshot tại trạng thái mong muốn.",
      "Đặt tên và ghi chú điều kiện.",
      "Khôi phục khi cần; xác nhận mất trạng thái hiện tại."
    ],
    "statuses": [
      "Khôi phục bị chặn khi điều kiện không khớp, kèm lý do."
    ],
    "errors": [
      "Snapshot không tương thích phiên bản: tạo lại từ phiên hiện tại."
    ],
    "limits": [
      "Snapshot không thay thế baseline kiểm chứng đã khóa."
    ]
  },
  "run-controller": {
    "title": "Điều khiển PLC/PLCSIM",
    "purpose": "Xem trạng thái bộ điều khiển và lệnh run/stop/mode qua bridge.",
    "when": "Khi vận hành instance PLCSIM trong phiên kiểm tra.",
    "steps": [
      "Kiểm tra instance và chế độ hiện tại.",
      "Gửi lệnh run/stop khi đủ quyền.",
      "Xác nhận trạng thái sau lệnh."
    ],
    "statuses": [
      "Lệnh không khả dụng hiển thị lý do; trạng thái CPU kèm chữ."
    ],
    "errors": [
      "BRG-E011: instance PLCSIM chưa chạy — power-on/run trước."
    ],
    "limits": [
      "SingleStep qua bridge chưa chứng minh đầy đủ trên rig (OQ-473)."
    ]
  },
  "verify-library": {
    "title": "Thư viện kịch bản",
    "purpose": "Thư viện mẫu kịch bản kiểm chứng theo model, có mẫu PASS và FAIL thật để học và tái dùng.",
    "when": "Khi bắt đầu bộ test cho thiết bị/trình tự mới.",
    "steps": [
      "Lọc mẫu theo model.",
      "Xem điều kiện trước và kết quả mong đợi.",
      "Áp mẫu vào dự án và gắn binding lệnh PLC thật.",
      "Chạy thử để xác nhận PASS/FAIL như khai báo."
    ],
    "statuses": [
      "UNBOUND: mẫu chưa gắn lệnh PLC thật, không tính là đạt."
    ],
    "errors": [
      "VF-E001: kịch bản không hợp lệ — xem chẩn đoán schema."
    ],
    "limits": [
      "29 mẫu/9 model hiện tại là fixture; bổ sung mẫu công ty khi có dữ liệu thật."
    ]
  },
  "verify-sequences": {
    "title": "Trình tự kiểm chứng (sequence)",
    "purpose": "Soạn trình tự bước start/stop, permissive và NA cho thiết bị/trình tự công nghệ.",
    "when": "Khi kiểm chứng trình tự khởi động/dừng như máy nghiền.",
    "steps": [
      "Chọn nhóm thiết bị và lệnh.",
      "Soạn bước start/stop theo thứ tự.",
      "Khai permissive và mục NA có lý do.",
      "Lưu và chạy qua lượt kiểm chứng."
    ],
    "statuses": [
      "Bước chưa gắn binding hiện UNBOUND rõ ràng."
    ],
    "errors": [
      "SEQ-E001: trình tự không hợp lệ — kiểm tra bước và binding."
    ],
    "limits": [
      "Crusher mẫu còn UNBOUND do thiếu group command thật."
    ]
  },
  "verify-generate": {
    "title": "Sinh kiểm thử tự động",
    "purpose": "Sinh test từ dữ liệu/thiết bị theo trình hướng dẫn, xem trước trước khi lưu.",
    "when": "Khi cần phủ nhanh nhiều thiết bị cùng loại.",
    "steps": [
      "Chọn phạm vi sinh test.",
      "Xem trước danh sách test sinh ra.",
      "Bỏ chọn mục không cần, xác nhận lưu.",
      "Chạy bộ test vừa sinh."
    ],
    "statuses": [
      "Test sinh ra ghi rõ nguồn sinh để truy vết."
    ],
    "errors": [
      "VF-E002: không sinh được test — thiếu dữ liệu đầu vào nêu trong chẩn đoán."
    ],
    "limits": [
      "Test sinh tự động vẫn cần rà soát kỹ thuật trước FAT."
    ]
  },
  "verify-builder": {
    "title": "Builder dựng kiểm thử",
    "purpose": "Dựng test thủ công hoặc từ ghi hình, với nháp cô lập không phải bằng chứng cho tới khi lưu chính thức.",
    "when": "Khi kịch bản đặc thù không có mẫu sẵn.",
    "steps": [
      "Tạo nháp, thêm bước và kỳ vọng.",
      "Chạy thử nháp.",
      "Lưu chính thức vào tests/manual.",
      "Chạy qua gate để thành bằng chứng."
    ],
    "statuses": [
      "Draft (nháp) có nhãn riêng, không tính vào gate."
    ],
    "errors": [
      "VF-E003: test dựng không hợp lệ — xem vị trí lỗi trong chẩn đoán."
    ],
    "limits": [
      "Builder chỉ ghi tests/manual/**; project.* không được shadow core."
    ]
  },
  "verify-tests": {
    "title": "Danh sách kiểm thử và Test Center",
    "purpose": "Xem, chạy và theo dõi flaky của toàn bộ kiểm thử trong dự án.",
    "when": "Hàng ngày khi phát triển logic và trước gate.",
    "steps": [
      "Lọc test theo trạng thái/model.",
      "Chạy chọn lọc hoặc toàn bộ.",
      "Mở test hỏng xem chi tiết và lịch sử flaky."
    ],
    "statuses": [
      "Flaky có nhãn riêng; PASS/FAIL giữ chữ hệ thống kèm biểu tượng."
    ],
    "errors": [
      "VF-E004: chạy test lỗi hạ tầng — phân biệt với test FAIL nghiệp vụ."
    ],
    "limits": [
      "Flaky đỏ lại sau khi đã sửa gốc là lỗi thật, không bỏ qua."
    ]
  },
  "verify-runs": {
    "title": "Lượt chạy kiểm chứng và gate",
    "purpose": "Lịch sử lượt chạy chỉ-thêm, kết luận gate, waiver có hạn và chặn CLI khi gate đỏ.",
    "when": "Mỗi lần chạy bộ test chính thức và trước khi khóa baseline/FAT.",
    "steps": [
      "Chạy bộ test, chờ lượt chạy hoàn tất.",
      "Đọc kết luận gate và test hỏng.",
      "Xin waiver có lý do/hạn nếu chấp nhận rủi ro.",
      "Khóa baseline khi gate đạt hoặc waiver còn hạn."
    ],
    "statuses": [
      "Cancelled không tính bằng chứng; waiver hết hạn gate đỏ lại."
    ],
    "errors": [
      "VF-E005: lượt chạy/gate không hợp lệ — xem chẩn đoán."
    ],
    "limits": [
      "Runs giữ vô hạn, xóa tường minh có audit."
    ]
  },
  "verify-compare": {
    "title": "So sánh lượt chạy/baseline",
    "purpose": "So sánh hai lượt chạy hoặc baseline để thấy khác biệt kết quả và định nghĩa.",
    "when": "Khi điều tra hồi quy sau đổi logic.",
    "steps": [
      "Chọn hai đối tượng so sánh.",
      "Xem khác biệt theo test/trạng thái.",
      "Mở chi tiết mục lệch."
    ],
    "statuses": [
      "Khác biệt phân loại kèm chữ, không chỉ màu."
    ],
    "errors": [
      "Không so được: hai đối tượng khác loại/phiên bản schema."
    ],
    "limits": [
      "So sánh không tự kết luận bản nào đúng; cần rà soát kỹ thuật."
    ]
  },
  "verify-coverage": {
    "title": "Độ phủ kiểm chứng",
    "purpose": "Độ phủ dự kiến và đã chứng minh theo thiết bị/yêu cầu, tách bạch hai khái niệm.",
    "when": "Khi lập kế hoạch test và trước FAT.",
    "steps": [
      "Xem độ phủ theo module/thiết bị.",
      "Mở mục chưa phủ để sinh/dựng test bổ sung.",
      "Chạy lại để chuyển dự kiến thành đã chứng minh."
    ],
    "statuses": [
      "Dự kiến và đã chứng minh hiển thị riêng; không gộp số đẹp."
    ],
    "errors": [
      "Độ phủ thấp bất thường: kiểm tra binding UNBOUND."
    ],
    "limits": [
      "Độ phủ cao không bảo đảm chất lượng test; xem thêm mutation."
    ]
  },
  "verify-dashboard": {
    "title": "Bảng kiểm chứng",
    "purpose": "Tổng quan gate, waiver, flaky và xu hướng chất lượng kiểm chứng của dự án.",
    "when": "Đầu buổi review và trước FAT.",
    "steps": [
      "Đọc kết luận gate hiện tại và pass-rate run gần nhất (phần trăm 0–100).",
      "Xem waiver còn hạn và test flaky.",
      "Đi tới lượt chạy chi tiết khi cần."
    ],
    "statuses": [
      "Gate verdict kèm biểu tượng/chữ; waiver sắp hết hạn cảnh báo."
    ],
    "errors": [
      "Số liệu trống: chưa có lượt chạy chính thức."
    ],
    "limits": [
      "Bảng là ảnh chụp dữ liệu; chạy lại gate để cập nhật."
    ]
  },
  "verify-baselines": {
    "title": "Baseline kiểm chứng",
    "purpose": "Khóa tập định nghĩa và kết quả đạt gate thành baseline bất biến cho FAT.",
    "when": "Khi gate đạt và chuẩn bị FAT hoặc phát hành bản kiểm chứng.",
    "steps": [
      "Kiểm tra gate đạt/waiver còn hạn và hash khớp.",
      "Tạo baseline; baseline khóa ngay khi đủ điều kiện.",
      "Mọi đổi định nghĩa sau đó hiện Dirty so với baseline."
    ],
    "statuses": [
      "Locked bất biến; Dirty nghĩa là định nghĩa đã lệch baseline."
    ],
    "errors": [
      "VF-E006: không khóa được baseline — điều kiện thiếu nêu trong chẩn đoán."
    ],
    "limits": [
      "Baseline dirty không gắn được phiên FAT ký."
    ]
  },
  "verify-equivalence": {
    "title": "Kiểm chứng tương đương",
    "purpose": "So hành vi hai bản chương trình/cấu hình trên cùng kích thích để phát hiện lệch.",
    "when": "Khi refactor logic hoặc đổi phiên bản chương trình.",
    "steps": [
      "Chọn hai bản và bộ kích thích.",
      "Chạy equivalence.",
      "Xem điểm lệch đầu tiên và ngữ cảnh."
    ],
    "statuses": [
      "Lệch hiển thị thời điểm và tín hiệu; đạt kèm phạm vi đã so."
    ],
    "errors": [
      "EQ-E001: không chạy được equivalence.",
      "EQ-W001: cảnh báo phạm vi so sánh chưa đầy đủ.",
      "EQ-W006/EQ-W007: pattern compare.tags/ignore không khớp tag I/Q số/bool nào — cảnh báo phạm vi so hẹp hơn khai báo, không chặn chạy; sửa chính tả glob hoặc bỏ pattern ở bản sao dự án này.",
      "EQ-E004: compare.tags khớp 0 tag hoặc ignore nuốt hết — không còn tag để so, hiện cả trong Problems."
    ],
    "limits": [
      "Tương đương chỉ trong phạm vi kích thích đã chạy, không phải chứng minh hình thức."
    ]
  },
  "verify-mutation": {
    "title": "Mutation testing",
    "purpose": "Đo chất lượng bộ test bằng mutant: test tốt phải giết mutant, mutant sống cần phân loại.",
    "when": "Định kỳ hoặc khi nghi bộ test yếu dù độ phủ cao.",
    "steps": [
      "Liệt kê mutant theo phạm vi.",
      "Chạy mẫu/toàn bộ với seed ghi rõ.",
      "Phân loại mutant sống: equivalent hoặc thiếu test.",
      "Bổ sung test và xem trend score."
    ],
    "statuses": [
      "Killed/Survived kèm chữ; score luôn kèm mẫu số."
    ],
    "errors": [
      "MUT-E001: chạy mutation lỗi — xem chẩn đoán và seed."
    ],
    "limits": [
      "Score mutation là chỉ số chất lượng test, không phải bằng chứng FAT hãng."
    ]
  },
  "fat-procedures": {
    "title": "Quy trình FAT",
    "purpose": "Soạn quy trình nghiệm thu: mục kiểm tra thủ công/tự động, bằng chứng yêu cầu, nhập từ Excel qua staging.",
    "when": "Trước buổi FAT, khi chuẩn bị hồ sơ nghiệm thu.",
    "steps": [
      "Tạo quy trình từ mẫu hoặc nhập Excel.",
      "Soạn mục, kỳ vọng và bằng chứng yêu cầu.",
      "Rà soát và gắn baseline khóa.",
      "Mở phiên FAT từ quy trình."
    ],
    "statuses": [
      "Mục yêu cầu bằng chứng không đạt bằng artifact bất kỳ; phải đúng loại."
    ],
    "errors": [
      "FAT-E001: quy trình không hợp lệ — xem chẩn đoán schema."
    ],
    "limits": [
      "Chưa có mẫu FAT công ty (X-009); quy trình mẫu là fixture crusher."
    ]
  },
  "fat-sessions": {
    "title": "Phiên FAT",
    "purpose": "Thực hiện quy trình trên snapshot bất biến gắn baseline khóa; kết quả chỉ-thêm, bản mới supersedes bản cũ.",
    "when": "Trong buổi FAT/SAT chính thức.",
    "steps": [
      "Mở phiên từ quy trình và baseline khóa.",
      "Thực hiện từng mục, ghi kết quả và bằng chứng.",
      "Ghi punch/deviation cho điểm chưa đạt.",
      "Hoàn tất khi đủ mục; chuyển chứng kiến/ký.",
      "Tiến độ hiện tổng mọi bước kèm số bắt buộc tính cổng (vd 6/6 bước · bắt buộc 5/5 khi có bước note); tên hiển thị có dấu tiếng Việt dùng được."
    ],
    "statuses": [
      "Dirty làm phiên mất hiệu lực và chặn ghi/ký.",
      "Kết quả superseded vẫn xem được trong lịch sử."
    ],
    "errors": [
      "FAT-E002: thao tác phiên không hợp lệ — điều kiện thiếu nêu rõ."
    ],
    "limits": [
      "Phiên gắn baseline dirty không dùng làm bằng chứng ký."
    ]
  },
  "fat-punch": {
    "title": "Punch và deviation",
    "purpose": "Quản lý điểm tồn A/B/C, waiver và deviation duyệt riêng trong nghiệm thu.",
    "when": "Khi phát hiện khiếm khuyết hoặc sai lệch so với quy trình.",
    "steps": [
      "Tạo punch với mức A/B/C và mô tả.",
      "Theo dõi xử lý và kiểm tra lại.",
      "Waiver punch: engineer điền Lý do waiver + Hạn waiver rồi bấm Chuyển: waived; thiếu lý do/hạn hoặc hạn quá khứ bị chặn PUN-E003.",
      "Đóng punch khi đã khắc phục và retest."
    ],
    "statuses": [
      "Punch A mở chặn ký; waiver hết hạn chặn lại."
    ],
    "errors": [
      "PUN-E001: punch không hợp lệ hoặc chuyển trạng thái sai."
    ],
    "limits": [
      "Đóng punch không xóa lịch sử; mọi thay đổi có audit."
    ]
  },
  "fat-witness": {
    "title": "Chứng kiến FAT",
    "purpose": "Chứng kiến tự xác nhận kết quả hiện hành; engineer không thay chứng kiến được.",
    "when": "Cuối phiên FAT trước khi ký.",
    "steps": [
      "Chứng kiến đăng nhập vai trò witness.",
      "Rà soát kết quả hiện hành và punch.",
      "Xác nhận; xác nhận gắn với kết quả hiện hành."
    ],
    "statuses": [
      "Thiếu xác nhận chứng kiến chặn ký; kết quả đổi sau xác nhận phải xác nhận lại."
    ],
    "errors": [
      "FAT-E003: xác nhận chứng kiến không hợp lệ."
    ],
    "limits": [
      "Xác nhận trong app chưa thay biên bản giấy nếu hợp đồng yêu cầu."
    ]
  },
  "fat-signing": {
    "title": "Ký lite FAT",
    "purpose": "Engineer và witness ký lite trên content hash của phiên khi punch A sạch/waiver còn hạn; bản ký bất biến.",
    "when": "Khi phiên hoàn tất, chứng kiến đã xác nhận và đủ điều kiện ký.",
    "steps": [
      "Kiểm tra điều kiện ký hiển thị trên màn phiên.",
      "Engineer ký, witness ký.",
      "Xuất gói FAT kèm bản ghi chữ ký và hash."
    ],
    "statuses": [
      "Signed bất biến; sửa nội dung làm hash lệch và lộ rõ."
    ],
    "errors": [
      "FAT-E004: không ký được — điều kiện thiếu nêu trong thông báo."
    ],
    "limits": [
      "Ký lite chưa phải PKI/OTP pháp lý (D-018)."
    ]
  },
  "fat-loopcheck": {
    "title": "Loop check / SAT",
    "purpose": "Sinh checklist kiểm tra vòng từ tag và equipment, dung sai analog 1% span cấu hình được, hệ thống tự kết luận, không tự force DO/AO.",
    "when": "Khi kiểm tra vòng tín hiệu tại hiện trường/SAT.",
    "steps": [
      "Sinh checklist từ tag/thiết bị; mục thiếu schema hiện rõ.",
      "Nhập giá trị đo hoặc nhập Excel qua staging.",
      "Hệ thống kết luận đạt/không theo dung sai.",
      "Xuất HTML/XLSX và gói ZIP verify."
    ],
    "statuses": [
      "Analog ngoài dung sai hiện Failed kèm giá trị đo và giới hạn."
    ],
    "errors": [
      "LOOP-E001: loop check không hợp lệ.",
      "PKG-E001: gói xuất/verify lỗi."
    ],
    "limits": [
      "Không tự force DO/AO; thao tác hiện trường theo quy trình an toàn nhà máy."
    ]
  },
  "reports": {
    "title": "Báo cáo và gói FAT",
    "purpose": "Xuất báo cáo HTML tự chứa tất định, XLSX/JSON/JUnit, PDF khi có Chromium; gói ZIP có manifest và SHA256SUMS verify không cần DB.",
    "when": "Sau FAT/kiểm chứng, khi bàn giao hồ sơ.",
    "steps": [
      "Chọn phiên/lượt chạy và định dạng báo cáo.",
      "Xem trước; phiên chưa complete chỉ xuất DRAFT.",
      "Xuất gói ZIP.",
      "Verify gói độc lập trước bàn giao."
    ],
    "statuses": [
      "DRAFT đóng dấu rõ; bản chính thức chỉ khi phiên complete/signed."
    ],
    "errors": [
      "RPT-E001: sinh báo cáo lỗi.",
      "PKG-E002: verify gói thất bại — file lệch nêu trong kết quả."
    ],
    "limits": [
      "PDF phụ thuộc Chromium có sẵn; không có thì HTML in được, không tạo PDF giả.",
      "Verify trong gói không phân biệt sửa cả manifest lẫn SHA256SUMS (chưa mỏ neo hash ngoài gói)."
    ]
  },
  "audit": {
    "title": "Kiểm toán (audit)",
    "purpose": "Nhật ký chỉ-thêm mọi thay đổi quan trọng: ai, khi nào, đối tượng nào; witness xem chỉ-đọc.",
    "when": "Khi truy vết thay đổi hoặc rà soát hồ sơ nghiệm thu.",
    "steps": [
      "Lọc theo đối tượng/người/thời gian.",
      "Mở chi tiết bản ghi.",
      "Đối chiếu với baseline/phiên liên quan."
    ],
    "statuses": [
      "Bản ghi audit không sửa/xóa qua giao diện."
    ],
    "errors": [
      "Không thấy bản ghi: kiểm tra bộ lọc và khoảng thời gian."
    ],
    "limits": [
      "Audit trong DB dự án; sao lưu DB theo quy trình dự án."
    ]
  },
  "overview": {
    "title": "Tổng quan tính năng VCS",
    "purpose": "Bản đồ tính năng VCS theo 6 nhóm workflow của menu: Tổng quan, Thiết kế & dữ liệu, Điều khiển & mô phỏng, Kiểm chứng & nghiệm thu, Huấn luyện, Hệ thống. Mỗi mục dẫn tới hướng dẫn từng bước và màn hình thật.",
    "when": "Lần đầu dùng VCS, hoặc cần biết tính năng nào nằm ở module nào.",
    "steps": [
      "Tổng quan: danh sách dự án và bảng điều khiển dự án với thẻ 6 nhóm workflow.",
      "Thiết kế & dữ liệu: nhập IO/tag list, kiểm nhất quán, topology, mô hình quá trình và Thư viện data pack built-in/workspace/dự án (bật theo dự án bằng lock ghim hash, nâng cấp có preview diff/tác động).",
      "Điều khiển & mô phỏng: controller/PLCSIM, chạy mô phỏng watch/scope/faults/events, ghi hình/snapshot, HMI và 3D Twin chỉ-đọc.",
      "Kiểm chứng & nghiệm thu: thư viện kịch bản, sequence, builder, chạy test, gate/baseline, equivalence, mutation, kiểm toán, FAT (quy trình, phiên, punch, chứng kiến, ký lite, loop check/SAT) và báo cáo/gói FAT.",
      "Huấn luyện: kịch bản, phiên giảng viên/học viên, checkpoint và debrief so hash.",
      "Hệ thống: môi trường, cài đặt, màn legacy và Trợ giúp. Nhóm không có module vào được theo vai trò sẽ ẩn khỏi menu."
    ],
    "statuses": [
      "Passed/Failed/Blocked/Dirty/Locked/Waived/Unbound kèm biểu tượng và chữ ở mọi màn.",
      "Màu nhóm menu/thẻ chỉ định hướng workflow, không phải trạng thái/alarm; màu mạnh (đỏ/vàng) dành cho bất thường thật, HMI-calm giữ nền trung tính theo ISA-101."
    ],
    "errors": [
      "Không thấy tính năng: tìm trong Trợ giúp theo từ khóa hoặc mã chẩn đoán.",
      "Màn placeholder ghi rõ phase dự kiến — tính năng chưa ra, không phải lỗi."
    ],
    "limits": [
      "Mô hình quá trình chưa modelApproved và twin fixture synthetic không phải bằng chứng FAT/hiện trường; pack chưa có chữ ký PKI, hash là mỏ neo duy nhất.",
      "Chưa kiểm chứng trên PLC/SCADA thật của công ty; dữ liệu mẫu là fixture tổng hợp."
    ]
  },
  "overview-data": {
    "title": "Tổng quan module Dữ liệu",
    "purpose": "Nơi dữ liệu dự án vào VCS và được kiểm chéo: nguồn dữ liệu/import, nhất quán, topology, rà soát thiết kế, tham chiếu.",
    "when": "Đầu dự án, khi nhận IO list/tag list mới, hoặc trước khi chạy kiểm chứng.",
    "steps": [
      "Nhập nguồn dữ liệu (Excel/CSV/tag list) ở Nguồn dữ liệu.",
      "Kiểm nhất quán giữa các nguồn.",
      "Xem topology thiết bị và liên kết.",
      "Rà soát thiết kế, xử lý finding.",
      "Truy vết tham chiếu khi đổi tên/xóa."
    ],
    "statuses": [
      "Lỗi nhất quán mức error chặn bước sau; warning cần rà soát nhưng không chặn."
    ],
    "errors": [
      "Import lỗi định dạng: xem mã SRC/IO trong thông báo và sửa file nguồn."
    ],
    "limits": [
      "Chưa có mẫu SCADA thật (X-012) nên import SCADA dựa trên fixture."
    ]
  },
  "overview-run": {
    "title": "Tổng quan module Chạy mô phỏng",
    "purpose": "Chạy chương trình điều khiển trên SoftPlc hoặc PLCSIM qua bridge, quan sát tag/biểu đồ/sự kiện, tiêm lỗi, ghi hình để phát lại.",
    "when": "Khi kiểm tra logic trước FAT, tái hiện lỗi, hoặc trình diễn nghiệm thu.",
    "steps": [
      "Mở Tổng quan chạy, chọn bộ điều khiển và khởi động.",
      "Watch tag, force giá trị khi cần.",
      "Scope ghi biểu đồ theo trigger.",
      "Tiêm lỗi ở Faults, xem Events.",
      "Ghi hình phiên chạy để phát lại hoặc dựng test."
    ],
    "statuses": [
      "Running/Paused kèm biểu tượng; ghi từ SCADA hiệu lực ở bước kế tiếp."
    ],
    "errors": [
      "Controller không kết nối: kiểm tra bridge/instance PLCSIM và mã BRG."
    ],
    "limits": [
      "VM phát triển không có PLCSIM runtime; hành vi PLC thật chỉ chứng minh trên rig."
    ]
  },
  "overview-verify": {
    "title": "Tổng quan module Kiểm chứng",
    "purpose": "Biến yêu cầu thành kiểm thử chạy được: thư viện kịch bản, sequence, sinh test, builder, lượt chạy/gate, baseline, equivalence và mutation.",
    "when": "Sau khi dữ liệu ổn định và trước FAT; mỗi lần đổi logic phải chạy lại gate.",
    "steps": [
      "Chọn/soạn kịch bản trong thư viện hoặc sequence.",
      "Sinh test tự động hoặc dựng tay bằng builder.",
      "Chạy test, xem lượt chạy và kết luận gate.",
      "Khóa baseline khi gate đạt.",
      "Equivalence so hành vi hai bản; mutation đo chất lượng bộ test."
    ],
    "statuses": [
      "PASS/FAIL giữ nguyên chữ hệ thống kèm biểu tượng; UNBOUND nghĩa là chưa gắn lệnh PLC thật.",
      "Waived: miễn trừ có lý do và hạn, vẫn hiển thị rõ."
    ],
    "errors": [
      "Gate đỏ: mở lượt chạy xem test hỏng và mã VF tương ứng."
    ],
    "limits": [
      "Kịch bản mẫu là fixture; chưa có dữ liệu FAT thật của công ty (X-009)."
    ]
  },
  "overview-fat": {
    "title": "Tổng quan module FAT / nghiệm thu",
    "purpose": "Tổ chức nghiệm thu nhà máy: quy trình FAT, phiên chạy gắn baseline khóa, punch/deviation, chứng kiến, ký lite, loop check/SAT và gói bằng chứng.",
    "when": "Khi chuẩn bị và thực hiện FAT/SAT với khách hàng/chứng kiến.",
    "steps": [
      "Soạn quy trình FAT từ mẫu hoặc nhập Excel.",
      "Mở phiên gắn baseline đã khóa, thực hiện từng mục.",
      "Ghi punch/deviation cho điểm tồn.",
      "Chứng kiến xác nhận, ký lite khi đủ điều kiện.",
      "Xuất gói FAT và kiểm tra gói độc lập."
    ],
    "statuses": [
      "Dirty làm phiên mất hiệu lực ký; punch A chưa sạch chặn ký.",
      "Signed là bất biến: sửa phải tạo phiên/bản ghi mới."
    ],
    "errors": [
      "Không ký được: thông báo nêu điều kiện thiếu (punch A, chứng kiến, dirty)."
    ],
    "limits": [
      "Ký lite chưa phải chữ ký số pháp lý PKI/OTP (D-018 đang mở).",
      "Gói FAT chưa có mỏ neo hash ngoài gói; sửa cả manifest lẫn SHA256SUMS thì verify trong gói không phân biệt được."
    ]
  },
  "hmi-screens": {
      "title": "HMI workspace, runtime và designer",
      "purpose": "Lưới màn hình với thumbnail, symbol dùng, màn đi tới từ đâu, mẫu màn hình và mở runtime/designer/kiosk.",
      "when": "Khi tạo màn hình mới, kiểm tra màn nào chưa có đường tới, hoặc vận hành/thiết kế một màn.",
      "steps": [
          "Tìm màn hình theo id/tiêu đề; đọc badge màn bắt đầu và nhãn chưa có đường tới.",
          "Bấm Chạy để vận hành, Thiết kế để sửa, Kiosk để ẩn khung phụ của trang.",
          "Tạo màn từ mẫu trống/tổng quan/động cơ; mẫu động cơ chỉ sinh nút START/STOP khi bạn khai tag.",
          "Trong runtime, nút momentary giữ khi nhấn và nhả khi thả/đóng kết nối; ghi thành công vào operator log."
      ],
      "statuses": [
          "Thumbnail là hình rút gọn widget; trạng thái runtime hiện chữ/biểu tượng, không chỉ màu.",
          "Mất kết nối: banner dữ liệu có thể cũ và widget hiện dấu ?."
      ],
      "errors": [
          "HMI-E003: không có màn hình id đã chọn.",
          "HMI-E001/HMI-E007: màn hình/mẫu không hợp lệ — đọc diagnostic kèm vị trí."
      ],
      "limits": [
          "Mẫu không bịa tag/equipment; chưa khai tag thì không có nút START/STOP.",
          "Kiosk chưa khóa trainee khỏi shell; khóa cứng thuộc training phase sau."
      ]
  },
    "overview-intake": {
      "title": "Đọc archive PLC không cần TIA",
      "purpose": "Kiểm tra nhanh file archive PLC (.zap21/.zip) bằng sidecar rung đóng gói kèm VCS: counts chương trình/tag/routine, diagnostic, block protected opaque và fingerprint, không cần mở TIA Portal.",
      "when": "Khi nhận archive từ nhà cung cấp/đồng nghiệp, trước khi import chính thức, hoặc cần xác nhận archive chứa gì và có đọc được không.",
      "steps": [
        "Chạy vcs intake doctor để kiểm sidecar rung sẵn sàng (manifest, SHA-256, doctor).",
        "Chạy vcs intake inspect <file> để đọc archive và xem counts/diagnostic/fingerprint.",
        "Đọc diagnostic INTAKE-* nếu file bị từ chối hoặc có block protected/saved-state.",
        "Dùng exporter Openness cho dữ liệu chuẩn FAT; rung chỉ intake/tư vấn."
      ],
      "statuses": [
        "Exit 0: đọc được. Exit 2: file bị từ chối/hỏng/vượt giới hạn. Exit 3: sidecar không khả dụng.",
        "Màn Data → Intake (/p/:p/data/intake) upload archive, xem viewer/xref/coverage, tag staging và diff/baseline tư vấn snapshot-vs-snapshot; API health cho biết sidecar sẵn sàng hay không."
      ],
      "errors": [
        "INTAKE-E001/E002: thiếu binary hoặc sai checksum — đặt binary đúng version vào kit, không dùng PATH mặc định.",
        "INTAKE-W001: block know-how protected chỉ hiện tên/kind, không đọc logic."
      ],
      "limits": [
        "Viewer chỉ hiện nội dung model rung giữ lại; opaque/protected không vẽ logic, exporter Openness vẫn chuẩn FAT.",
        "Fingerprint chỉ so trong cùng đường đọc rung; không so chéo với export Openness.",
        "VCS không tự tải rung và không vượt bảo vệ know-how."
      ]
    },
    "intake-viewer": {
          "title": "Upload archive, xem viewer và tag staging",
          "purpose": "Màn Data → Intake: upload archive PLC (.zap*/.zip), xem inventory/tag/routine/xref/coverage, block protected chỉ tên/kind/số, rồi preview diff và tick chọn tag đưa vào tags.yaml.",
          "when": "Khi nhận archive PLC và cần biết bên trong có gì, tag nào dùng ở đâu, và đưa tag controller-scope vào dự án có kiểm soát.",
          "steps": [
                "Engineer chọn file archive, tick xác nhận lưu vào .vcs/ rồi Upload + inspect; file lớn chạy job nền lane io.",
                "Xem counts/coverage đếm thật, inventory program/data type/add-on/task/module, bảng tag và tìm theo tên/địa chỉ.",
                "Mở routine/network: ladder/text hiện nội dung model giữ lại; opaque/protected chỉ kind/reason, không lộ logic.",
                "Đọc xref: operand ladder read/write/read_write, dòng text gán := là write còn lại unknown; conditionFor cho biết tag điều kiện cho lệnh nào.",
                "Bấm Preview diff ở Tag staging: add/unchanged/conflict/skipped kèm lý do, tag cũ vắng mặt được giữ nguyên.",
                "Tick phần add muốn lấy rồi Commit; xung đột chờ quyết thủ công, hash tags.yaml đổi từ preview sẽ chặn toàn bộ.",
                "Xuất tag CSV/XLSX khi cần bảng ngoài; witness/instructor xem/xuất/preview, trainee bị 403."
          ],
          "statuses": [
                "Health sidecar unavailable: intake tắt rõ ràng, server còn lại chạy bình thường.",
                "Artifact thiếu (máy khác chưa có .vcs/): mục sổ hiện lỗi trung thực INTAKE-E016, khôi phục .vcs/ hoặc upload lại."
          ],
          "errors": [
                "INTAKE-E015: upload vượt trần stream — kiểm đúng file gốc, không nới trần lặng lẽ.",
                "INTAKE-E017: chọn xung đột/skipped hoặc tags.yaml đã đổi — preview lại, chỉ commit nhóm add.",
                "INTAKE-W005: tag program-scope/thiếu địa chỉ/UDT bị bỏ qua kèm lý do, không tự đổi tên/kiểu."
          ],
          "limits": [
                "File gốc + snapshot ở .vcs/artifacts/ ngoài git; xóa mục sổ giữ artifact cho gc dry-run.",
                "Rung chỉ intake/tư vấn; exporter Openness vẫn là nguồn chuẩn FAT, fingerprint không so chéo export.",
                "Binary Windows rung chưa verify (OQ-619) sẽ bị từ chối thực thi cho tới khi đo SHA-256 thật."
          ]
    },
    "intake-diff": {
          "title": "Đặt baseline tư vấn, diff archive và xuất change report",
          "purpose": "So hai snapshot archive PLC cùng đường đọc rung (program/routine/rung/tag/interface/protected/xref), đặt baseline tư vấn từ archive đã intake, đọc nhãn evidence-grade và xuất change report HTML/XLSX/JSON/ZIP verify được.",
          "when": "Khi nhận archive mới và cần biết chương trình khác bản trước ở đâu ở mức tư vấn, trước khi export Openness/FAT chính thức.",
          "steps": [
                "Upload cả hai archive ở màn Data → Intake; engineer chọn archive gốc rồi đặt baseline tư vấn (tham chiếu sổ nguồn + audit, không khóa FAT).",
                "Chọn phía trái là archive hoặc baseline, phía phải là archive so sánh, rồi Chạy diff tư vấn.",
                "Đọc bảng added/removed/changed/unknown-protected: logic là thay đổi chương trình, documentation chỉ comment/description/title; tên quoted được chuẩn hóa nên không sinh diff giả.",
                "Đọc nhãn evidence-grade và lý do chặn từng mục (protected/opaque/diagnostic/pendingEdits/version rung lệch).",
                "Xuất change report HTML/XLSX/JSON hoặc ZIP; verify gói bằng vcs intake diff-verify <gói.zip> (exit 0 đạt, 2 lệch, 3 hỏng).",
                "CLI parity: vcs intake diff <snapshotA.json> <snapshotB.json> cho cùng tóm tắt như API."
          ],
          "statuses": [
                "evidence-grade-advisory: cả hai phía đọc đủ theo ngưỡng độ phủ; advisory-insufficient-coverage: nhãn bị chặn kèm lý do INTAKE-W006.",
                "unknown-protected: block protected không đọc được logic, không kết luận bằng nhau kể cả fingerprint giống.",
                "Witness/instructor xem diff và xuất được; engineer mới tạo/xóa baseline; trainee bị 403."
          ],
          "errors": [
                "INTAKE-E018: snapshot khác modelVersion/convention hoặc baseline treo/lệch ghim fingerprint — intake lại cùng version rung hoặc đặt baseline mới.",
                "INTAKE-W006: nhãn evidence-grade bị chặn độ phủ — đọc lý do từng mục, đối chiếu exporter Openness trước khi kết luận."
          ],
          "limits": [
                "Diff chỉ là tư vấn trên model rung đọc được, không phải bằng chứng/kết luận FAT; exporter Openness vẫn là nguồn chuẩn FAT.",
                "Diff thật trên bản _mod.zap21 từ rig CHƯA CHẠY (X-013) — chưa khẳng định diff bắt đúng thay đổi PLC thật.",
                "Baseline tư vấn xóa được và không khóa archive; archive nguồn bị xóa thì baseline treo hiện rõ."
          ]
    },
    "intake-cli": {
      "title": "Kiểm tra archive PLC bằng CLI",
      "purpose": "Quy trình kiểm một archive PLC bằng vcs intake doctor/inspect, đọc counts, diagnostic và fingerprint để quyết định bước import tiếp theo.",
      "when": "Mỗi lần nhận archive mới hoặc nghi archive hỏng/không đúng phiên bản.",
      "steps": [
        "Chạy vcs intake doctor; nếu exit 3, sửa binary/manifest theo diagnostic rồi chạy lại.",
        "Chạy vcs intake inspect <file> (thêm --json khi cần máy đọc, --timeout-ms khi file lớn).",
        "Đối chiếu counts chương trình/data type/tag/routine/rung/text line với kỳ vọng.",
        "Đọc diagnostic: protected opaque và saved-state-only là cảnh báo, không phải lỗi đọc.",
        "Lưu fingerprint cùng hồ sơ intake để so archive sau trong cùng đường đọc; diff hai snapshot bằng vcs intake diff, verify gói change report bằng vcs intake diff-verify."
      ],
      "statuses": [
        "Exit 0 đọc được; exit 2 file bị từ chối/hỏng/vượt giới hạn; exit 3 sidecar không khả dụng/sai checksum/doctor fail.",
        "Archive độc (traversal, symlink, zip bomb, mã hóa) bị chặn trước khi sidecar chạy."
      ],
      "errors": [
        "INTAKE-E005/E006/E007: archive hỏng, entry không an toàn hoặc vượt giới hạn — xin lại file gốc, không tự sửa zip.",
        "INTAKE-E008: rung từ chối file (không phải project PLC đọc được) — kiểm đúng file/định dạng."
      ],
      "limits": [
        "Giới hạn mặc định: file ≤1 GiB, ≤100.000 entry, giải nén khai báo ≤4 GiB, tỉ lệ nén ≤100:1, timeout 120 giây.",
        "Kết quả inspect không in logic protected và không thay exporter Openness cho FAT."
      ]
    },
    "intake-diagnostics": {
      "title": "Mã chẩn đoán INTAKE-*",
      "purpose": "Giải thích các mã INTAKE-* khi sidecar rung thiếu/sai, archive bị từ chối, hoặc archive có block protected/trạng thái đã lưu.",
      "when": "Khi CLI/API trả diagnostic INTAKE-* hoặc health available=false.",
      "steps": [
        "Đọc mã và hint trong thông báo; mã E là lỗi chặn, W là cảnh báo vẫn đọc được.",
        "Thiếu/sai binary: đặt đúng binary rung 0.1.0 vào kit hoặc env VCS_RUNG_BIN tường minh.",
        "Archive bị từ chối: xin lại file gốc từ TIA, không sửa tay cấu trúc zip.",
        "Protected/saved-state: ghi nhận giới hạn, dùng exporter Openness khi cần interface đầy đủ."
      ],
      "statuses": [
        "INTAKE-E001 thiếu binary, E002 sai checksum/chưa verify, E003 doctor fail hoặc lệch version.",
        "INTAKE-W001 protected opaque, W002 saved-state-only, W003 đang dùng env override."
      ],
      "errors": [
        "Sai checksum nghĩa là binary không khớp manifest đã ghim — không chạy tiếp, thay binary đúng nguồn.",
        "Archive vượt giới hạn/zip bomb bị chặn trước spawn để bảo vệ máy."
      ],
      "limits": [
        "Health unavailable không làm sập VCS; chỉ tính năng intake tắt rõ ràng.",
        "Binary Windows chưa verify trong manifest sẽ bị từ chối thực thi cho tới khi đo SHA-256 thật."
      ]
    },
  "overview-alarm": {
  "title": "Tổng quan Alarm: định nghĩa, máy trạng thái, ack và lịch sử",
  "purpose": "Bản đồ tính năng alarm P6.4.1–P6.4.2: định nghĩa alarms/alarms.yaml strict, engine tất định theo sim time ở pha gateways, AlarmList + banner, ack/shelve theo vai kể cả hàng loạt, lịch sử append-only, thống kê chattering/standing/flood và gợi ý preview từ tag/C&E.",
  "when": "Khi cần cảnh báo vận hành trong mô phỏng/FAT: nhiệt độ cao, quạt lỗi, mức thấp — và cần vết ack ai, lúc nào (sim + wall).",
  "steps": [
    "Khai alarms/alarms.yaml (classes + alarms) hoặc xem gợi ý preview từ tag/C&E rồi tick commit (chỉ engineer).",
    "Kiểm định nghĩa bằng vcs alarms validate <dự án> trước khi mở dự án; file hỏng chặn mở, không chạy alarm sai lặng.",
    "Chạy mô phỏng và mở HMI → Danh sách alarm (banner báo active-unack toàn shell) hoặc panel Alarm trong Run → Sự kiện.",
    "Ack alarm active-unack/cleared-unack (engineer/witness/instructor; trainee chỉ xem), shelve có hạn nếu alarm khai shelvable.",
    "Đọc lịch sử ở cùng màn Sự kiện (nguồn alarm) hoặc GET /api/v1/alarms/history — append-only, không sửa/xóa được."
  ],
  "statuses": [
    "normal → active-unack → active-ack → normal; xóa trước ack thành cleared-unack, ack lúc đó là returned.",
    "ack: none kích hoạt thẳng active-ack và xóa thẳng normal; suppressed/shelved hiện kèm chữ, không chỉ màu."
  ],
  "errors": [
    "ALM-E001/E002: alarms.yaml sai schema strict/trùng id/lớp không tồn tại — sửa theo dòng/cột đã báo.",
    "ALM-E006: ack khi alarm không chờ ack; ALM-E005: shelve alarm không khai shelvable."
  ],
  "limits": [
    "AlarmList nằm trong HMI hiện có (Q1=A); HMI workspace riêng chưa làm. Ngưỡng thống kê mặc định chưa hợp lý hóa trên dữ liệu thật.",
    "Ngưỡng gợi ý 90/10% dải là mặc định preview, kỹ sư phải rà theo vận hành thật trước khi commit."
  ]
},
  "alarm-list": {
  "title": "Danh sách alarm: lọc, ack hàng loạt, cấu hình, thống kê",
  "purpose": "Màn AlarmList đầy đủ tại HMI → Danh sách alarm (P6.4.2): banner active-unack toàn shell, lọc trạng thái/lớp/chữ, ack/shelve/unshelve hàng loạt, lịch sử lọc + xuất CSV/JSON, thống kê chattering/standing/flood, cấu hình sửa trực tiếp etag atomic và gợi ý tick commit.",
  "when": "Khi vận hành/FAT cần xử lý nhiều alarm cùng lúc, rà alarm chattering/standing, sửa limit/message trực tiếp, hoặc xuất lịch sử làm bằng chứng.",
  "steps": [
    "Mở HMI → Danh sách alarm (hoặc banner alarm, hoặc panel Alarm trong Run → Sự kiện); lọc theo trạng thái/lớp/chữ rồi tick chọn alarm cần xử lý.",
    "Ack/Shelve 15 phút/Unshelve hàng loạt: kết quả hiện từng mục đạt/lỗi kèm mã; mục lỗi không hủy mục đạt, id trùng bị từ chối toàn yêu cầu (ALM-E009).",
    "Lịch sử: lọc theo alarm/loại sự kiện, tải bảng rồi xuất CSV/JSON đúng bộ lọc; chạm trần xuất thì cờ truncated hiện rõ, thu hẹp bộ lọc.",
    "Thống kê: tải chattering/standing/flood tính từ lịch sử theo ngưỡng statistics trong alarms.yaml (mặc định chattering >3 chuyển/10m, standing >24h, flood >10 kích hoạt/10m); ngưỡng mặc định chưa hợp lý hóa trên dữ liệu thật.",
    "Cấu hình (chỉ engineer): tải cấu hình, sửa source/type/limit/deadband/onDelay/class/ack/shelvable/message và statistics, thêm/xóa alarm rồi Lưu — ghi atomic kèm etag, file đã đổi từ lúc tải thì 409 không ghi đè, tải lại rồi sửa lại.",
    "Gợi ý: xem preview bằng chứng tag/C&E, tick mục muốn nhận (conflict trùng id không tick được) rồi commit kèm etag; chỉ engineer commit.",
    "Biểu thức test/HMI/run đọc trạng thái alarm bằng @ALM:<id>.state/.active/.unack/.condition/.suppressed/.shelved; id/trường lạ là lỗi biên dịch, alarm tự tham chiếu bị chặn."
  ],
  "statuses": [
    "Banner chỉ hiện khi có active-unack, đóng tạm theo tập alarm hiện tại — alarm mới kích hoạt banner hiện lại; trên chính màn AlarmList banner ẩn.",
    "Trainee xem/lọc/xuất được nhưng ack/shelve bị 403; witness/instructor ack/shelve được; chỉ engineer sửa cấu hình và commit gợi ý.",
    "Ack/shelve/unshelve thành công khi đang ghi recording vào journal (alarm.ack/shelve/unshelve) nên replay tái tạo đúng trạng thái; lỗi không vào journal."
  ],
  "errors": [
    "ALM-E009: yêu cầu hàng loạt/cấu hình không hợp lệ (rỗng, id trùng, etag lệch) — không áp dụng gì cho phần bị từ chối toàn yêu cầu.",
    "ALM-E001 khi lưu cấu hình: khóa lạ/sai schema strict nêu đường dẫn trường; ALM-E008 gợi ý conflict/etag — preview/tải lại rồi thử lại."
  ],
  "limits": [
    "Thống kê tính từ lịch sử đã ghi và trần đọc lịch sử: chạm trần thì kết luận là giới hạn dưới, màn hình nêu rõ.",
    "Ngưỡng thống kê và gợi ý là mặc định chưa đo dữ liệu alarm hãng thật; hợp lý hóa cần dữ liệu hiện trường (OQ-637)."
  ]
},
  "alarm-engine": {
  "title": "Vận hành alarm: kích hoạt, ack, shelve và gợi ý preview",
  "purpose": "Quy trình đầy đủ với alarm engine lõi: khai báo loại high/low/deviation/rate/discrete/expr, deadband, on/offDelay, suppressWhen, ack theo vai và commit gợi ý có etag.",
  "when": "Khi thêm alarm mới, khi alarm kích hoạt trong chạy mô phỏng/FAT, hoặc khi cần shelve tạm một alarm đã biết nguyên nhân.",
  "steps": [
    "Khai alarm trong alarms/alarms.yaml: id, source (tag, eng(TAG) hoặc biểu thức), type, limit, deadband, onDelay/offDelay, class, message vi/en.",
    "Chạy vcs alarms validate để kiểm schema + source biên dịch được; vcs alarms suggest chỉ in preview, không ghi file.",
    "Muốn nhận gợi ý: GET /api/v1/alarms/suggest xem bằng chứng từng mục, tick chọn rồi POST commit kèm etag (chỉ engineer); conflict trùng id không commit được.",
    "Chạy mô phỏng: điều kiện phải đúng liên tục đủ onDelay mới kích hoạt; trong deadband alarm giữ trạng thái, không nhấp nháy.",
    "Ack tại panel Alarm trong Run → Sự kiện; shelve 15 phút (hoặc thời hạn khác qua API) chỉ với alarm shelvable, hết hạn tự unshelve và kích hoạt lại nếu điều kiện còn đúng.",
    "Đối chiếu lịch sử alarm trong Sự kiện: activated/cleared/acknowledged/returned/shelved kèm sim ms, wall time, actor và vai."
  ],
  "statuses": [
    "active-unack cần ack; active-ack đã xác nhận còn điều kiện; cleared-unack điều kiện đã hết nhưng chưa ack.",
    "suppressed khi suppressWhen đúng: không kích hoạt mới, hết suppress đếm delay lại từ đầu.",
    "Trainee xem được alarm/lịch sử nhưng ack bị 403; witness/instructor ack/shelve được; chỉ engineer commit gợi ý."
  ],
  "errors": [
    "ALM-E003: source/suppressWhen sai kiểu hoặc tag không tồn tại; ALM-E004: ackWriteTag không phải Bool/tên lạ.",
    "ALM-E008: commit gợi ý khi file đã đổi từ preview (etag lệch) hoặc mục conflict — preview lại rồi tick lại, không ghi đè lặng.",
    "ALM-W002: ack đã ghi lịch sử nhưng ghi ackWriteTag cho PLC lỗi — kiểm quyền ghi/owner của tag."
  ],
  "limits": [
    "Engine theo sim time, không wall clock: cùng chuỗi giá trị cho cùng chuỗi sự kiện, replay trùng hash.",
    "@ALM:<id>.state/.active/.unack/.condition/.suppressed/.shelved đã nối vào biểu thức test/HMI/run (P6.4.2); id/trường lạ lỗi biên dịch, tự tham chiếu bị chặn.",
    "Thống kê chattering/standing/flood ở màn AlarmList; hợp lý hóa ngưỡng cần dữ liệu alarm thật (OQ-637)."
  ]
},
  "alarm-diagnostics": {
  "title": "Mã chẩn đoán ALM-*",
  "purpose": "Giải thích mã ALM-* khi alarms.yaml hỏng, ack/shelve không hợp lệ hoặc commit gợi ý xung đột.",
  "when": "Khi mở dự án bị chặn vì alarms.yaml, panel Alarm hiện diagnostic, hoặc API/CLI trả mã ALM-*.",
  "steps": [
    "Đọc mã + dòng/cột + hint; ALM-E001/E002 sửa file định nghĩa, ALM-E003/E004 sửa source/ackWriteTag.",
    "Ack/shelve lỗi: kiểm trạng thái hiện tại trong panel trước khi thao tác lại.",
    "Commit gợi ý lỗi: preview lại để lấy etag mới và bỏ tick mục conflict."
  ],
  "statuses": [
    "ALM-E001 schema strict (kể cả khóa lạ sai chính tả), E002 trùng id/lớp lạ, E003 source sai, E004 ackWriteTag sai.",
    "ALM-E005 shelve không hợp lệ, E006 ack sai trạng thái, E007 alarm không tồn tại, E008 commit conflict/etag, E009 yêu cầu hàng loạt/cấu hình không hợp lệ.",
    "ALM-W001 gợi ý trùng id (conflict), W002 ghi ackWriteTag thất bại sau ack."
  ],
  "errors": [
    "Sửa alarms.yaml khi dự án đang mở mà file hỏng: engine giữ bản cũ và hiện diagnostic trong Problems/panel, không sập mô phỏng.",
    "Đừng sửa tay lịch sử alarm trong DB: trigger chặn UPDATE/DELETE (STO-E002), lịch sử là bằng chứng append-only."
  ],
  "limits": [
    "Diagnostic alarm không thay kết luận FAT; alarm là cảnh báo vận hành trong mô phỏng, ngưỡng thật cần dữ liệu hiện trường."
  ]
},
  "overview-hmi": {
      "title": "Tổng quan HMI workspace, symbol, trend và operator log",
      "purpose": "Bản đồ HMI M6.4: workspace màn hình, symbol manager, runtime/designer/kiosk, trend/lịch sử tag, AlarmList và operator log append-only.",
      "when": "Khi bắt đầu vận hành/thiết kế HMI hoặc cần biết ai đã ghi tag nào.",
      "steps": [
          "Mở HMI workspace để xem màn hình, thumbnail, màn bắt đầu và dùng-ở-đâu.",
          "Mở Symbol manager để import SVG/sửa metadata symbol dự án.",
          "Chạy runtime để vận hành; mọi ghi tag thành công vào operator log.",
          "Xem Trend để đọc lịch sử tag theo sim time, xuất CSV/PNG theo vai.",
          "Đọc operator log (engineer/witness/instructor) hoặc AlarmList khi có alarm."
      ],
      "statuses": [
          "Màn bắt đầu có badge chữ; màn chưa có đường tới hiện nhãn riêng.",
          "Symbol chuẩn/dự án/ghi đè chuẩn hiện nhãn chữ kèm preview."
      ],
      "errors": [
          "HMI-E005: SVG không qua sanitizer strict — sửa SVG, không bỏ qua.",
          "HMI-E007: yêu cầu HMI workspace/symbol/operator log không hợp lệ hoặc xung đột etag."
      ],
      "limits": [
          "Trend HM-03 P6.4.4 và faceplate HM-04 P6.4.5 đã có; training engine P6.4.6 đã có (panel tối thiểu), instructor/trainee P6.4.7.",
          "Kiosk hiện chỉ ẩn khung phụ của trang, chưa khóa trainee khỏi shell."
      ]
  },
  "hmi-symbols": {
      "title": "Symbol manager và import SVG",
      "purpose": "Xem symbol chuẩn + dự án, dùng-ở-đâu, import SVG qua sanitizer strict, sửa metadata và xóa symbol dự án theo etag.",
      "when": "Khi cần biểu tượng riêng của dự án hoặc ghi đè symbol chuẩn bằng bản dự án.",
      "steps": [
          "Lọc theo danh mục/tìm kiếm; chọn symbol để xem dùng-ở-đâu.",
          "Import: nhập id/tiêu đề/danh mục, chọn file .svg hoặc dán SVG, bấm Import.",
          "Nếu trùng symbol dự án, server trả 409 kèm etag; chỉ ghi đè khi bạn bấm nút ghi đè tường minh.",
          "Sửa metadata/xóa chỉ với symbol dự án; symbol chuẩn import cùng id để ghi đè."
      ],
      "statuses": [
          "Chuẩn/Dự án/Ghi đè symbol chuẩn là nhãn chữ; preview chỉ render SVG đã qua sanitizer.",
          "Import đạt hiện thông báo kèm id; ghi đè chuẩn được nêu rõ."
      ],
      "errors": [
          "HMI-E005: script/event handler/external ref/data URI/DOCTYPE bị từ chối, không ghi file.",
          "HMI-E007: id sai dạng, trùng không ghi đè, hoặc etag lệch — tải lại rồi thử lại."
      ],
      "limits": [
          "Không import PNG; SVG trần 512 KB, 2000 phần tử, sâu 64.",
          "Xóa symbol đang dùng khiến màn hình báo thiếu symbol; kiểm dùng-ở-đâu trước."
      ]
  },
  "operator-log": {
      "title": "Operator log — nhật ký vận hành append-only",
      "purpose": "Ghi ai (actor/vai) đã ghi tag nào, giá trị gì, ở màn hình nào, sim ms và thời gian thật; không sửa được qua API thường.",
      "when": "Khi truy vết thao tác vận hành, đối chiếu FAT, hoặc đối chiếu chấm điểm training.",
      "steps": [
          "Vận hành ở runtime: ghi tag thành công tự vào log; ghi từ Watch không vào log này.",
          "Lọc theo actor/vai/loại/tag; xuất CSV/JSON khi cần lưu bằng chứng.",
          "Xóa tường minh chỉ engineer: nhập mốc trước id + lý do và xác nhận; audit vẫn giữ."
      ],
      "statuses": [
          "Kind gồm tag.write, momentary press/release, pulse và release khi đóng kết nối/hết xung.",
          "Trainee chỉ ghi, không đọc kể cả log của mình; witness/instructor đọc, engineer đọc + xóa."
      ],
      "errors": [
          "HMI-E007: xóa thiếu mốc/lý do/xác nhận bị từ chối, không mất hàng.",
          "Xuất bị cắt ở trần 5000 hàng hiện cảnh báo truncated — thu hẹp bộ lọc."
      ],
      "limits": [
          "Ack alarm, navigate, force/inject chưa vào operator log ở P6.4.3.",
          "Giữ vô hạn tới khi engineer xóa tường minh có audit."
      ]
  },
  "hmi-trends": {
      "title": "Trend và lịch sử tag",
      "purpose": "Xem lịch sử tag theo sim time dạng pen (đường cong), live/lịch sử/ghim, con trỏ đọc giá trị, limit lines, xuất CSV/PNG và quản lý retention.",
      "when": "Khi cần xem tín hiệu đã biến thiên ra sao trong lúc chạy, đối chiếu alarm/FAT, hoặc lưu bằng chứng xu hướng.",
      "steps": [
          "Live: cửa sổ cuộn theo mẫu mới nhất; chọn cửa sổ 30s–24h và epoch nếu cần xem trục cũ.",
          "Lịch sử: nhập từ/tới sim ms rồi Truy vấn; Ghim: đóng băng cửa sổ đang xem để đọc con trỏ.",
          "Di chuột trên biểu đồ để đọc giá trị từng pen tại con trỏ (step-fill).",
          "Sửa pen/retention chỉ engineer: thêm pen tag, nhãn/màu/kiểu đường/trục/limit line, đặt id + tiêu đề rồi Lưu trend vào hmi/trends.json.",
          "Xuất CSV/PNG chỉ engineer/witness/instructor; xóa lịch sử chỉ engineer kèm lý do + xác nhận, audit vẫn giữ."
      ],
      "statuses": [
          "Epoch là một trục sim time: reset/restore/replay mở epoch mới, mẫu cũ không bị ghi đè hay trộn trục.",
          "Downsample LTTB giữ hình dạng, min-max giữ cực trị; đã downsample hiện ghi chú dưới biểu đồ.",
          "Limit line là đường đứt kèm nhãn chữ; màu pen luôn kèm nhãn pen trong legend."
      ],
      "errors": [
          "HMI-E008: pen/truy vấn/xóa không hợp lệ (tag chuỗi, khoảng sai, thiếu xác nhận/lý do, retention chưa cấu hình) — sửa theo thông điệp, chưa ghi/xóa gì.",
          "HMI-E002: pen tag không tồn tại — kiểm tên tag phân biệt hoa/thường.",
          "CSV bị cắt ở trần 50.000 hàng hiện cảnh báo — thu hẹp khoảng thời gian."
      ],
      "limits": [
          "Mẫu theo chu kỳ sampleMs cấu hình (mặc định 1s sim), chỉ điểm đổi; tag chuỗi và pen biểu thức không có lịch sử bền (pen biểu thức chỉ live trên màn hình HMI).",
          "Retention không tự xóa ngầm: giữ vô hạn tới khi engineer xóa tường minh có audit.",
          "Trend là bằng chứng mô phỏng theo sim time, không thay historian/SCADA thật của nhà máy."
      ]
  },
  "hmi-faceplates": {
        "title": "Faceplate thiết bị và role MEM",
        "purpose": "Popup vận hành theo thiết bị cho bộ lõi motor, motor VFD, van đóng/mở, van điều khiển, analog, PID và nhóm/sequence: trạng thái, giá trị role, lệnh MEM, mini trend.",
        "when": "Khi vận hành một thiết bị cụ thể từ màn hình HMI, Watch, hoặc trang Faceplate; khi kiểm tra vì sao lệnh bị khóa chỉ-đọc.",
        "steps": [
              "Mở faceplate: click symbol có onClick openFaceplate trên runtime, chuột phải hàng Watch có equipment (hoặc nút Faceplate), hoặc trang HMI → Faceplate.",
              "Đọc trạng thái icon+chữ và bảng role; role chưa gán hiện rõ 'Chưa gán role …', không có giá trị giả.",
              "Ra lệnh (engineer/trainee): Start/Open/Start nhóm và setpoint VFD/van là lệnh nguy hiểm — bấm một lần để arm, chờ nút đổi 'Chắc chắn?' rồi bấm lại; Stop/Close/Auto/Man/Reset gửi ngay.",
              "Setpoint: nhập số trong dải hiện cạnh ô rồi Áp dụng (nguy hiểm thì confirm hai bước như trên).",
              "Xem mini trend 5 phút trong popup hoặc bấm Mở Trend đầy đủ; lệnh đã gửi kiểm ở Operator log."
        ],
        "statuses": [
              "Chạy/dừng, mở/đóng/di chuyển, lỗi/trip, vượt giới hạn HH/LL, Auto/Man đều là icon + chữ, màu không là tín hiệu duy nhất.",
              "Nút khóa luôn kèm lý do chữ dưới nút: thiếu role MEM, tag MEM không tồn tại/không ghi được/sai kiểu, hoặc vai chỉ xem."
        ],
        "errors": [
              "HMI-E009: thiết bị/model không có template lõi, lệnh không thuộc template, tag đích/giá trị/pulse lệch binding MEM, hoặc lệnh nguy hiểm thiếu confirm — server không ghi gì.",
              "Thiếu MEM không phải lỗi hệ thống: gán signals hmiStart/hmiStop/hmiAuto/hmiMan/hmiReset/hmiSetpoint tới tag M/DB free đúng kiểu trong plant/equipment.yaml."
        ],
        "limits": [
              "Lệnh chỉ ghi tag MEM cho PLC tự đọc; chương trình PLC khách chưa nối hmiStart/hmiSetpoint thì máy không phản ứng — VCS không tự sinh SCL nối MEM.",
              "Không có file faceplates tùy biến/template hãng ở P6.4.5; model lạ hiện HMI-E009 thay vì đoán template.",
              "Witness/instructor chỉ xem; trainee/engineer ra lệnh qua journal + operator log + audit."
        ]
  },
  "hmi-diagnostics": {
      "title": "Mã chẩn đoán HMI",
      "purpose": "Ý nghĩa mã HMI-E001…E009 và HMI-W001/W002, cách xử lý từng mã.",
      "when": "Khi màn hình/symbol/import/trend/operator log báo lỗi có mã HMI.",
      "steps": [
          "Đọc mã + thông điệp + vị trí trong diagnostic.",
          "Sửa đúng đối tượng được nêu (màn hình, symbol, SVG, etag) rồi thử lại.",
          "Không bỏ qua sanitizer: SVG độc bị từ chối là hành vi đúng."
      ],
      "statuses": [
          "E là lỗi chặn thao tác; W là cảnh báo cần rà soát trước FAT."
      ],
      "errors": [
          "HMI-E005: SVG không qua sanitizer strict.",
          "HMI-E007: yêu cầu workspace/symbol/operator log không hợp lệ, xung đột etag hoặc thiếu xác nhận xóa.",
          "HMI-E008: yêu cầu trend/history không hợp lệ (pen, khoảng truy vấn, retention, xóa lịch sử).",
          "HMI-E009: yêu cầu faceplate không hợp lệ (template/MEM/confirm/quyền vai).",
          "HMI-E003: không tìm thấy màn hình/symbol."
      ],
      "limits": [
          "Diagnostic không thay kiểm chứng trên rig thật; symbol hãng thật cần dữ liệu thật."
      ]
  },
  "overview-training": {
      "title": "Tổng quan huấn luyện (training)",
      "purpose": "Bản đồ training M6.4: kịch bản YAML strict, action map, chấm điểm sim time, cổng modelApproved và phiên practice/official, trạm giảng viên, kiosk học viên ẩn đáp án, checkpoint và debrief verify được.",
      "when": "Khi chuẩn bị kịch bản huấn luyện, duyệt mô hình, hoặc xem điểm một phiên.",
      "steps": [
            "Mở Huấn luyện trong dự án để xem kịch bản, banner modelApproved và các phiên.",
            "Đọc workflow Training engine để khai kịch bản/action map và hiểu 4 loại rule.",
            "Tạo phiên practice khi mô hình chưa duyệt; chỉ tạo official sau khi engineer duyệt model.",
            "Chạy buổi học theo workflow Trạm giảng viên: điều khiển timeline/lỗi/freeze, học viên thao tác HMI thô, tổng kết bằng debrief."
      ],
      "statuses": [
            "Banner chữ nêu rõ mô hình đã/chưa được phê duyệt; phiên ghi nhãn practice/official.",
            "Điểm/verdict/critical hiện chữ kèm số, màu không là tín hiệu duy nhất."
      ],
      "errors": [
            "TRN-E005: chưa modelApproved mà đòi phiên official — tạo practice hoặc engineer duyệt model trước."
      ],
      "limits": [
            "Timeline chưa tự tiêm đúng mốc due khi không ai bấm; gương là trạng thái API, không phải stream màn hình; PLCSIM realtime/lớp thật chưa chạy."
      ]
},
  "training-engine": {
      "title": "Training engine — kịch bản, action map, chấm điểm",
      "purpose": "Chấm điểm tất định theo sim time cho kịch bản training/scenarios/*.yaml với action map training/actions.yaml: response (phản ứng trong hạn), sequence (đúng trình tự), avoid (tránh hành động/alarm), critical (vi phạm là fail bất kể điểm).",
      "when": "Khi viết kịch bản huấn luyện, tạo/chấm phiên, kiểm replay, hoặc trainee xem điểm của mình.",
      "steps": [
            "Khai action map trước: mỗi action verb(arg) ánh xạ ghi tag (tag+equals), ack alarm (ackAlarm) hoặc lệnh faceplate (equipment+command) — chấm theo tên action, không theo tên tag.",
            "Viết kịch bản strict: title vi/en, passScore, timeline (at hoặc when+after, inject/source/message/end), scoring với weight từng rule; khóa lạ/sai chính tả là lỗi TRN-E001, action chưa khai là TRN-E002.",
            "Kiểm bằng CLI vcs training validate <dự-án> hoặc panel Huấn luyện; diagnostics nêu file/rule/action cần sửa.",
            "Engineer duyệt mô hình trong training/model.yaml (modelApproved: true kèm approvedBy/approvedAt) trước khi chấm official; chưa duyệt thì banner cảnh báo và chỉ tạo được phiên practice ghi rõ không chính thức.",
            "Tạo phiên (instructor/engineer cho trainee, hoặc trainee tự tạo phiên của mình), học viên thao tác HMI/Alarm thô, hệ thống tự nối operator log/journal/alarm history thành sự kiện (instructor/system vẫn ghi chuẩn hóa qua API); sự kiện trùng eventId bị khử trùng nên replay không nhân đôi và học viên ghi sự kiện trực tiếp qua API (kể cả kind thô) bị TRN-E007.",
            "Kết thúc + chấm để đóng dấu kết quả append-only; bấm Replay kiểm hash để chấm lại từ sự kiện đã lưu và so hash, không ghi kết quả mới."
      ],
      "statuses": [
            "Rule: passed/failed/violated/pending kèm lý do máy đọc được (response-late, sequence-out-of-order, avoid-violated…) và thời gian phản ứng sim ms.",
            "Critical vi phạm: verdict fail bất kể tổng điểm, ví dụ 90/100 vẫn fail và nêu rule + simMs vi phạm.",
            "Phiên: running/finished/aborted, nhãn practice/official đóng dấu lúc tạo — duyệt model sau không nâng cấp phiên cũ."
      ],
      "errors": [
            "TRN-E001: YAML training sai schema strict (khóa lạ, response thiếu within, sequence dưới 2 bước…).",
            "TRN-E002: trùng id kịch bản/rule/tên action hoặc tham chiếu action chưa khai trong actions.yaml.",
            "TRN-E003: phiên không tồn tại/đã đóng, hoặc trainee đụng phiên người khác/witness cố ghi.",
            "TRN-E004: sự kiện sai dạng, simMs không nguyên, hoặc tagWrite/ack/faceplate không khớp action map — cả lô không ghi mục nào.",
            "TRN-E005: đòi phiên official khi modelApproved=false, hoặc duyệt model thiếu approvedBy/approvedAt.",
            "TRN-E006: etag lệch khi ghi file training hoặc đường dẫn symlink/traversal thoát dự án — không ghi đè lặng.",
            "TRN-E007: học viên ghi sự kiện trực tiếp qua API bị từ chối — chỉ thao tác HMI/ack thật, hệ thống tự nối; TRN-E008: lệnh giảng viên không chạy được trên sim; TRN-E009: checkpoint/debrief lệch hash hoặc xóa thiếu lý do."
      ],
      "limits": [
            "Chấm điểm dùng sim time tất định (SoftPlc/lockstep); PLCSIM realtime, kịch bản khách thật và tablet/rig thật chưa chạy ở phase này.",
            "Timeline tính mốc due/trạng thái và giảng viên kích/hoãn/bỏ thủ công; chưa tự tiêm đúng due khi không ai bấm (xem workflow Trạm giảng viên).",
            "Official là cờ modelApproved + audit, không phải chứng chỉ/chữ ký pháp lý; kết quả giữ vô hạn tới khi engineer xóa tường minh kèm lý do + audit.",
            "Quyền: engineer/instructor quản trị kịch bản + chấm, chỉ engineer duyệt model/xóa phiên, trainee chỉ phiên/điểm của mình, witness xem."
      ]
},
  "training-instructor": {
      "title": "Trạm giảng viên, kiosk học viên và debrief",
      "purpose": "Giảng viên điều khiển phiên đang chạy (timeline, tiêm lỗi, freeze, tin nhắn, checkpoint, gương HMI chỉ xem); học viên chỉ thao tác HMI/Alarm thô trong shell khóa kiosk và không bao giờ thấy đáp án expect/forbid/critical; debrief HTML sinh từ kết quả đóng dấu kèm nhận xét append-only và kiểm chứng được bằng hash.",
      "when": "Khi chạy một buổi huấn luyện có giảng viên, khi học viên đang trong phiên, hoặc khi tổng kết/verify debrief sau bài.",
      "steps": [
            "Tạo phiên cho học viên rồi mở chi tiết phiên: điểm trực tiếp cập nhật từ sự kiện hệ thống tự nối (operator log, journal, alarm history) theo sim time.",
            "Ở trạm giảng viên: kích/hoãn 60s/bỏ từng mốc timeline, tiêm lỗi equipment/fault hoặc xóa lỗi theo faultId, đặt tag nguồn, freeze/unfreeze sim, gửi tin nhắn cho học viên — mọi lệnh qua journal + audit và khử trùng theo commandId.",
            "Tải gương HMI để xem màn gần nhất, thao tác gần đây và trạng thái sim/tag/alarm của học viên (chỉ xem, không ghi từ gương).",
            "Tạo checkpoint khi muốn giữ mốc: snapshot sim + kịch bản + sự kiện có hash, append-only; khôi phục tạo phiên nhánh mới liên kết phiên gốc, không sửa lịch sử; kiểm hash trước khi tin checkpoint.",
            "Học viên thao tác trên màn HMI/Alarm list như vận hành thật (ack được trong phiên của mình); shell khóa ở Huấn luyện/HMI/Alarm/Help của dự án và tự mở khi phiên kết thúc hoặc bị hủy.",
            "Kết thúc phiên để đóng dấu điểm, thêm nhận xét giảng viên (append-only), sinh debrief HTML, xem/tải file và bấm kiểm chứng để tính lại điểm/hash từ sự kiện đã lưu."
      ],
      "statuses": [
            "Timeline từng mốc: pending/due/deferred/triggered/skipped kèm mốc sim ms hiệu lực sau hoãn.",
            "Sim đóng băng hiện chữ rõ; unfreeze khi chưa freeze bị từ chối thay vì tự chạy sim.",
            "Debrief của học viên là bản rút gọn không critical/đáp án nhưng vẫn có nhận xét; bản đầy đủ chỉ engineer/instructor/witness.",
            "Xóa checkpoint/debrief chỉ engineer kèm lý do bắt buộc + audit; nhận xét không sửa/xóa được."
      ],
      "errors": [
            "TRN-E007: học viên cố ghi sự kiện trực tiếp qua API — chỉ thao tác HMI/faceplate/ack alarm thật, hệ thống tự nối sự kiện.",
            "TRN-E008: lệnh giảng viên không thực thi được trên sim (thiết bị/lỗi/tag sai, mốc timeline đã quyết, commandId trùng khác nội dung) — không ghi lệnh ma.",
            "TRN-E009: checkpoint/debrief lệch hash, sinh debrief khi phiên chưa kết thúc, hoặc xóa thiếu lý do — kiểm chứng lại từ sự kiện/kết quả đóng dấu."
      ],
      "limits": [
            "Timeline chưa tự tiêm đúng mốc due khi không ai bấm: giảng viên kích thủ công (mốc due vẫn tính và hiện trạng thái).",
            "Gương là trạng thái API + màn/thao tác gần nhất, không phải stream hình ảnh màn hình học viên; nhiều học viên chung một sim thì alarm nối mọi phiên đang chạy.",
            "PLCSIM realtime, cooler và lớp học/rig thật chưa chạy; debrief không phải chứng chỉ pháp lý."
      ]
},
  "training-diagnostics": {
      "title": "Mã chẩn đoán training (TRN)",
      "purpose": "Ý nghĩa mã TRN-E001…E009 và cách xử lý từng mã khi khai kịch bản, tạo phiên hoặc chấm điểm.",
      "when": "Khi panel/CLI/API training báo lỗi có mã TRN.",
      "steps": [
            "Đọc mã + thông điệp + file/rule/action được nêu.",
            "Sửa đúng định nghĩa trong training/ rồi validate lại (vcs training validate).",
            "Etag lệch thì tải lại snapshot để lấy etag mới, không ghi đè lặng."
      ],
      "statuses": [
            "Mọi mã TRN-E đều chặn thao tác và không ghi gì một phần (lô sự kiện lỗi là không ghi mục nào)."
      ],
      "errors": [
            "TRN-E001 schema strict; TRN-E002 tham chiếu/trùng; TRN-E003 phiên/quyền phiên; TRN-E004 sự kiện/action map; TRN-E005 modelApproved; TRN-E006 etag/đường dẫn; TRN-E007 học viên ghi sự kiện trực tiếp; TRN-E008 lệnh giảng viên/sim; TRN-E009 checkpoint/debrief hash/xóa."
      ],
      "limits": [
            "Diagnostic không thay duyệt mô hình của kỹ sư quá trình hay kiểm chứng kịch bản trên rig thật."
      ]
},
  "overview-libraries": {
    "title": "Tổng quan Thư viện — data pack dùng lại giữa dự án",
    "purpose": "Bản đồ Library Manager: 8 pack built-in (equipment, scenarios, sequences, HMI, reports, training, process-kit, core-twin synthetic), pack workspace dùng chung và pack riêng dự án; bật theo dự án bằng packs.lock.yaml ghim version + hash.",
    "when": "Khi muốn dùng lại template/symbol/faceplate/kịch bản giữa các dự án thay vì chép tay, hoặc kiểm dự án đang ghim pack nào.",
    "steps": [
      "Mở Thư viện của dự án ở nhóm Thiết kế & dữ liệu trong menu trái: tab Có sẵn (built-in) xem 8 pack lõi gồm core-twin@1.0.0 (scene twin synthetic 2 GLB pin sha256 + 8 behavior read-only), tab Đã cài xem pack workspace/dự án và built-in đã ghim.",
      "Bấm Chi tiết để xem manifest, file + checksum, nguồn, ưu tiên và bản cùng id ở nguồn khác.",
      "Engineer bật pack cho dự án; packs.lock.yaml ghi ghim source + version + hash để tái lập đúng bản.",
      "Cài pack mới từ zip/thư mục, tạo pack từ dự án, hoặc nâng cấp có preview diff/tác động theo workflow riêng."
    ],
    "statuses": [
      "Ưu tiên dự án > workspace > built-in; trùng id khác nguồn hiện PCK-W002 và bản nguồn thấp bị che (shadowed), không dùng lặng.",
      "Đã bật/đã tắt theo ghim lock; hash lệch lock là trạng thái riêng, bản đã ghim mất là thiếu bản đã ghim — hệ thống không tự rơi xuống nguồn khác."
    ],
    "errors": [
      "PCK-W002: trùng id pack giữa các nguồn — kiểm bản hiệu lực ở cột trạng thái và mục bản cùng id trong chi tiết.",
      "PCK-W003/PCK-E007: bản đã ghim mất hoặc hash lệch — khôi phục đúng bản, bật lại tường minh, hoặc gỡ khỏi lock."
    ],
    "limits": [
      "Chưa có chữ ký PKI: SHA256SUMS + hash trong lock là mỏ neo toàn vẹn duy nhất (PCK-W001) — chỉ cài pack từ nguồn tin cậy, sửa đồng bộ cả pack lẫn lock thì không phân biệt được.",
      "Không marketplace online/tải mạng; consumer từng miền (scenario/faceplate/report/training) vẫn dùng định nghĩa core hiện tại, nối đọc nội dung pack là việc phase miền sau."
    ]
  },
  "libraries": {
    "title": "Library Manager — cài, bật/tắt và kiểm pack theo dự án",
    "purpose": "Màn quản trị pack của dự án: danh sách 3 nguồn kèm trạng thái/ưu tiên, chi tiết manifest/file/checksum, cài từ zip hoặc thư mục tương đối workspace, bật/tắt/gỡ khỏi lock.",
    "when": "Khi cài pack mới cho workspace/dự án, bật pack cho dự án hiện tại, hoặc xử lý cảnh báo trùng id/hash lệch/thiếu bản đã ghim.",
    "steps": [
      "Chọn tab Đã cài hoặc Có sẵn (built-in), tìm theo id/tên/loại nội dung nếu danh sách dài.",
      "Bấm Chi tiết: kiểm manifest, provides/requires, file + SHA-256 từng file, hash pack.yaml/SHA256SUMS và ghim lock hiện tại.",
      "Cài pack (engineer): chọn file zip hoặc nhập thư mục tương đối workspace/dự án, chọn đích workspace libraries (dùng chung) hay dự án packs/ (riêng), rồi bấm Cài.",
      "Bật pack bản hiệu lực cho dự án; tắt giữ ghim với trạng thái đã tắt; gỡ khỏi lock chỉ bỏ ghim, không xóa vật lý pack workspace.",
      "Xem trước nội dung text (YAML/JSON/SVG/MD) trong chi tiết để kiểm template trước khi bật."
    ],
    "statuses": [
      "Có sẵn: chưa ghim; Đã bật/Đã tắt: theo packs.lock.yaml; Bị che: bản nguồn thấp hơn khi trùng id; Không hợp lệ: pack trên đĩa không qua validate, kèm mã PCK trong chi tiết.",
      "Hash lệch lock: nội dung pack khác ghim — không dùng lặng; bật lại tường minh mới cập nhật ghim. Thiếu bản đã ghim: đúng nguồn/version đã ghim không còn.",
      "Trainee chỉ thấy pack đã bật dạng rút gọn; witness/instructor xem đầy đủ nhưng không ghi được; engineer quản trị. Server ép quyền, ẩn nút chỉ là hỗ trợ.",
      "core-twin chưa bật không tự khả dụng cho twin: model ref pack:core-twin/... bị TWN-E006 và trainee không thấy pack; bật cho dự án mới dùng được, tắt là chặn lại. Tag SAMPLE_* trong mẫu phải mapping lại theo dự án, fixture synthetic không phải mô hình hiện trường X-011."
    ],
    "errors": [
      "PCK-E001/E002: pack.yaml/lock sai schema strict hoặc nội dung không khớp provides — sửa manifest/glob rồi cài lại.",
      "PCK-E003: SHA256SUMS thiếu/thừa/lệch checksum — đóng gói lại từ nguồn sạch, không sửa tay checksum cho khớp file lạ.",
      "PCK-E004/E005: executable/đuôi lạ hoặc magic/SVG không đạt (script/handler/tham chiếu ngoài bị từ chối) — chỉ data pack YAML/JSON/SVG/ảnh/GLB/tài liệu.",
      "PCK-E008: đích cài đã tồn tại với nội dung khác — đổi version hoặc nâng cấp có preview, hệ thống không ghi đè lặng.",
      "PCK-E009: pack phụ thuộc trong requires chưa có/không đúng khoảng version — cài pack phụ thuộc trước rồi bật lại.",
      "PCK-E010: zip/thư mục không đọc được, path traversal/ADS/tên dành riêng Windows, duplicate entry, zip-bomb hoặc thao tác không thực thi được — xem thông điệp nêu đối tượng cụ thể.",
      "SIG-E001…E015/SIG-W002: signal contract/role registry/binding/scaling — tra phụ lục B tutorial, không clamp im lặng.",
      "LIB-E001…E010: element schema/role/pivot/coupling/GLB/provenance — tra phụ lục B tutorial, element chỉ chứa role."
    ],
    "limits": [
      "Trần an toàn: zip ≤64 MiB, tổng nội dung ≤256 MiB, một file ≤64 MiB, ≤2000 file, tỉ lệ nén ≤100:1; SVG ≤512 KiB qua sanitizer strict.",
      "Chưa PKI (PCK-W001) và không marketplace: hash chỉ chứng minh file khớp SHA256SUMS/lock, không chứng minh người đóng gói.",
      "Không gỡ vật lý pack workspace qua UI để tránh xóa bản dự án khác đang ghim; dọn thư mục libraries là việc quản trị đĩa ngoài app."
    ]
  },
  "libraries-workflow": {
    "title": "Workflow tạo pack từ dự án và nâng cấp pack có preview",
    "purpose": "Đóng gói định nghĩa dự án thành zip pack dùng lại (pack.yaml + SHA256SUMS) và nâng cấp pack đang dùng qua preview diff manifest/file + phân tích tác động trước khi áp atomic.",
    "when": "Khi một dự án có template/symbol/kịch bản đáng dùng lại cho dự án khác, hoặc khi nhận bản pack mới cần thay bản đang ghim.",
    "steps": [
      "Tạo pack (engineer): nhập id, version x.y.z, tiêu đề vi/en; nạp danh sách file dự án và tick file định nghĩa muốn đóng gói.",
      "Bấm Tạo + tải zip: server loại cứng secret/.vcs/.git/fixtures-real/node_modules, quét mẫu secret trong text và từ chối kèm tên file + loại mẫu (không in giá trị secret).",
      "Kiểm zip vừa tạo bằng vcs packs validate <zip> hoặc cài thử vào workspace rồi xem chi tiết/checksum trước khi phát hành nội bộ.",
      "Nâng cấp: mở Chi tiết pack đang dùng, chọn zip bản mới, bấm Xem preview nâng cấp để xem diff manifest, file thêm/xóa/đổi và định nghĩa dự án nào tham chiếu id pack/nội dung pack.",
      "Chỉ bấm Áp nâng cấp khi diff/tác động đúng kỳ vọng; áp bị khóa theo hash bản đã preview, tráo file sau preview sẽ bị chặn và phải preview lại.",
      "Sau khi áp, kiểm trạng thái đã bật + ghim lock version/hash mới; bản cũ trong workspace vẫn giữ cho dự án khác đang ghim."
    ],
    "statuses": [
      "Preview chưa thay đổi gì trên đĩa; áp thành công mới cập nhật thư mục pack + packs.lock.yaml và ghi audit packs.upgrade.",
      "Nâng cấp pack built-in sẽ cài bản mới vào workspace libraries để che bản built-in theo ưu tiên; gỡ khỏi lock + xóa bản workspace ngoài app mới quay về built-in."
    ],
    "errors": [
      "PCK-E006: file chọn chứa secret hoặc thuộc đường cấm — bỏ file đó khỏi lựa chọn, không cố đóng gói kèm khóa/token.",
      "PCK-E008: version đích đã tồn tại trong libraries với nội dung khác bản preview — tăng version pack thay vì ghi đè.",
      "PCK-E010: chưa preview hoặc hash bản áp lệch bản đã preview — preview lại đúng file sẽ áp.",
      "PCK-E003: zip bản mới checksum lệch — đóng gói lại từ nguồn, không áp bản đã bị sửa tay."
    ],
    "limits": [
      "Tạo pack suy provides từ thư mục/đuôi file; pack phát hành chính thức nên rà manifest trong zip và validate lại bằng CLI.",
      "Phân tích tác động khớp tham chiếu id dạng token trong file text định nghĩa dự án; tham chiếu gián tiếp qua biến/macro có thể không hiện — vẫn phải chạy test/gate của dự án sau nâng cấp.",
      "Chưa PKI: preview/diff là cổng kiểm của người duyệt, không thay chữ ký người đóng gói."
    ]
  },
  "overview-process": {
      "title": "Tổng quan Model Studio + Process Kit + Equipment DSL",
      "purpose": "Bản đồ tính năng mô hình quá trình P6.5.3: Model Studio canvas sửa đồ thị khối tất định plant/process.yaml (23 khối catalog process-kit), shadow chỉ-đọc cạnh sim, historian CSV đối chiếu RMSE, step-test/probe, và equipment model DSL data thuần trong pack có golden timeline kiểm khi cài/bật.",
      "when": "Khi cần mô phỏng đáp ứng quá trình (lớp vật liệu, áp suất âm, nhiệt độ trộn, trễ vận chuyển…) để kiểm logic điều khiển trước commissioning, hoặc đóng gói model thiết bị dùng lại giữa dự án.",
      "steps": [
          "Mở Mô hình → Quá trình (/p/:p/model/process): banner chưa modelApproved, Model Studio canvas, panel shadow/historian, bảng khối/cổng/params/đơn vị, outputs/links và diagnostics PRC-*.",
          "Chưa có plant/process.yaml thì mô phỏng hiện tại giữ nguyên; engineer tạo đồ thị khởi đầu ngay trên canvas rồi lưu etag, hoặc viết file/API/CLI. Instructor/witness chỉ xem canvas, trainee không vào màn/API.",
          "Canvas: kéo/thả hoặc bấm khối từ catalog, bấm cổng ra rồi cổng vào để nối (lệch đơn vị biết chắc bị từ chối ngay), sửa params/đơn vị/output/input, xóa/nhân bản, undo/redo, auto-layout; Validate rồi Lưu để server kiểm PRC-E010/E011/E012 và ghi atomic theo etag.",
          "Shadow: khai shadow.inputs binding ← tag/observable thiết bị, alarms/trend và links gợi ý trong process.yaml; chạy sim để xem probe/output/link gợi ý/trend/alarm gợi ý — shadow tuyệt đối không ghi ngược thiết bị/tag/journal.",
          "Historian: dán/tải CSV, map cột thời gian (s/ms/ISO kèm offset) + cột→đầu vào + cột→probe/output kèm đơn vị, đối chiếu để xem RMSE/MAE/lệch lớn nhất/bias, biểu đồ chồng CSV–mô hình, tải HTML/JSON/CSV và duyệt tay engineer ghi audit.",
          "Chạy step-test với đầu vào hằng/bước nhảy + probe; panel Equipment DSL bấm Chạy golden để kiểm timeline + hash. Mọi kết quả đều chưa modelApproved."
      ],
      "statuses": [
          "Chưa modelApproved (PRC-W001) là trạng thái mặc định của mọi đồ thị/shadow/historian/DSL ở P6.5.3 — kết quả chỉ tham khảo/practice, không là bằng chứng FAT/training official.",
          "Khối có trạng thái (lag, integrator, DeadTime…) phá vòng đại số; vòng thuần đại số bị PRC-E010 chặn kèm chu trình.",
          "Engineer sửa/lưu canvas và duyệt tay historian; instructor/witness xem canvas/shadow/historian, chạy step-test/compare/golden nhưng không sửa/lưu/duyệt và không thấy kỳ vọng golden; trainee 403, không menu/API.",
          "Shadow absent/disabled/running/isolated tách khỏi snapshot sim; lỗi/NaN/DoS shadow bị cô lập PRC-W004, sim chính vẫn chạy và baseline vắng shadow không đổi."
      ],
      "errors": [
          "PRC-E010: vòng đại số — chèn khối có trạng thái (FirstOrderLag/DeadTime/Integrator) vào vòng hoặc bỏ liên kết ngược.",
          "PRC-E011: đơn vị thiếu/lệch — khai unit cho output và kiểm cặp đơn vị Sum/Mixer/Switch/TemperatureMix.",
          "PRC-W002: đầu vào ngoài @EQ.obs cần cấp giá trị khi chạy step-test/CLI; khi bật shadow/historian phải có binding/mapping cho đầu vào ngoài, không mặc định 0 lặng.",
          "PRC-E012: binding shadow/link đích EQ.role/nguồn tag-observable không tồn tại hoặc sai loại — sửa tên thiết bị/role/tag/observable theo catalog dự án.",
          "PRC-E013: historian CSV/mapping hỏng — kiểm header trùng, thời gian tăng nghiêm ngặt, ô đã map là số hữu hạn, mapping không trùng cột/đích và trần 8 MiB/200.000 hàng/64 cột/4.096 ký tự ô.",
          "PRC-W004: shadow bị cô lập do binding/NaN/thiếu giá trị/quá trần công việc — sim chính không sập; sửa đồ thị/binding để etag mới hoặc reset sim."
      ],
      "limits": [
          "Shadow chạy cạnh sim nhưng links chỉ là gợi ý đọc; chưa có links ghi thiết bị/tag thật, chưa modelApproved và chưa dùng làm bằng chứng FAT/training official.",
          "Tham số khối (k, tau, hiệu suất…) cần hiệu chỉnh hiện trường + kỹ sư quá trình duyệt modelApproved ở phase sau.",
          "Historian fixture tổng hợp chỉ kiểm cơ chế; dữ liệu historian hiện trường thật còn chờ X-010 nên RMSE đẹp trên fixture không chứng minh mô hình đúng hiện trường. Calibration tự sửa params thuộc phase sau."
      ]
  },
  "process": {
      "title": "Màn Quá trình: Model Studio, shadow, historian, step-test và golden",
      "purpose": "Sửa plant/process.yaml bằng Model Studio canvas (engineer; instructor/witness read-only), xem shadow chỉ-đọc cạnh sim, đối chiếu historian CSV, rà bảng khối/outputs/links/đầu vào, chạy step-test tất định và golden equipment DSL trong pack.",
      "when": "Khi dựng/sửa đồ thị quá trình, quan sát mô hình shadow cạnh sim mà không ghi ngược, đối chiếu CSV historian, thử step-test, hoặc kiểm equipment DSL còn khớp golden timeline đã khóa.",
      "steps": [
          "Đọc banner cảnh báo chưa modelApproved và diagnostics PRC-* trước khi tin bất kỳ con số nào.",
          "Canvas: kéo/thả hoặc bấm khối trong palette process-kit; kéo đầu khối để xếp layout; bấm cổng ra rồi cổng vào để nối — lệch đơn vị biết chắc hiện lỗi và không nối, chưa biết đơn vị thì server chốt khi Validate/Lưu.",
          "Inspector khối đang chọn: sửa params theo catalog ($param toàn cục, duration 4s, bảng Lookup1D/states JSON, Expr), đơn vị đầu ra, nguồn cổng block.output/input:name/@EQ.obs/hằng số hoặc gỡ nối; thêm/xóa output (unit bắt buộc) và declared input; xóa/nhân bản khối, undo/redo, auto-layout phân lớp.",
          "Validate không ghi đĩa; Lưu gửi YAML serialize tất định kèm etag — server validate-trước-ghi atomic, 409 khi file đã đổi nơi khác, 422 khi PRC-E010 vòng đại số/PRC-E011 đơn vị/PRC-E012 binding. Chưa có file thì engineer lưu đồ thị khởi đầu để tạo process.yaml.",
          "Shadow: chạy/bước sim rồi xem trạng thái absent/disabled/running/isolated, probe/output, link gợi ý đã scale/offset, alarm gợi ý có hysteresis, trend SVG và diagnostics. Giá trị link không bao giờ được ghi vào thiết bị/tag/journal.",
          "Historian: dán/tải CSV (tối đa 8 MiB phía lõi), chọn cột thời gian + s/ms/ISO, map từng cột→đầu vào và cột→probe/output kèm đơn vị (UI gợi ý theo tên cột), bấm Đối chiếu; xem RMSE/MAE/max/bias/n, biểu đồ chồng, tải báo cáo HTML/JSON/CSV chống injection. Engineer nhập ghi chú duyệt tay để ghi audit; duyệt không modelApproved, không sửa params.",
          "Step-test: nhập thời lượng, bước ms, seed; đầu vào mỗi dòng name=value (đầu vào ngoài viết EQ.obs không có @); tùy chọn bước nhảy tại ms + giá trị sau nhảy cho đầu vào đã có giá trị ban đầu.",
          "Tick khối probe cần xem, bấm Chạy step-test: bảng mẫu (tối đa 50 dòng đầu), biểu đồ đầu ra/probe và diagnostics chạy (PRC-W001 luôn có).",
          "Equipment DSL: bấm Chạy golden từng model; kết quả PASS/FAIL kèm số điểm kiểm/điểm lệch (witness không thấy kỳ vọng/thực tế chi tiết)."
      ],
      "statuses": [
          "Cùng đồ thị + đầu vào + seed cho cùng kết quả (noise tất định theo seed + blockId); đổi seed là đổi chuỗi noise.",
          "Mẫu trả về có stride khi downsample — bước mẫu hiển thị = stride × stepMs, khai ngay trên kết quả.",
          "Vắng process.yaml/shadow không phải lỗi: canvas khởi đầu chỉ là bản nháp chưa lưu, shadow absent, sim cũ nguyên vẹn, baseline hash 3/3 không đổi.",
          "Shadow trạng thái tách snapshot: restore/reset mở trục shadow mới; trend là vòng đệm theo sim time, bước bị bỏ vì trần bắt kịp được đếm droppedSteps chứ không đuổi làm chậm sim.",
          "Historian replay bằng engine đồ thị đã lưu, mô hình nội suy tuyến tính tại mốc CSV; mẫu DTO downsample tối đa 2.000/probe kèm stride, chỉ số tính trên toàn bộ mốc hợp lệ."
      ],
      "errors": [
          "PRC-E002: tham chiếu treo/thiếu đầu vào khi chạy — cấp đủ đầu vào khai + @EQ.obs, không có mặc định 0 lặng.",
          "PRC-E005: NaN/Infinity/overflow khi chạy nêu khối/bước và dừng — kiểm params (chia, lũy thừa, tích phân) và đầu vào cực trị.",
          "PRC-E006: vượt trần DoS khối/bước/thời lượng — giảm thời lượng hoặc tăng stepMs; trần bảo vệ server dùng chung.",
          "PRC-E007/PRC-E009: golden DSL lệch hash/timeline hoặc thiếu golden — pack bị chặn cài/bật, đóng gói lại từ nguồn đã rà.",
          "PRC-E012/PRC-W004: shadow binding/link sai hoặc shadow bị cô lập — đọc diagnostic nêu binding/đích, sửa process.yaml/catalog rồi lưu etag mới; không tắt cảnh báo bằng cách ghi tay giá trị gợi ý vào tag.",
          "PRC-E013: CSV historian/mapping không hợp lệ — sửa header/thời gian tăng/trùng cột/NaN/đơn vị/trần; cột chưa map không bị parse số, ô công thức không được thực thi và báo cáo xuất chống CSV injection."
      ],
      "limits": [
          "Chỉ engineer sửa/lưu canvas và duyệt tay historian; instructor/witness read-only trên canvas nhưng vẫn validate/step-test/historian compare/golden theo quyền server. Trainee không thấy màn/shadow/historian và API trả 403.",
          "Step-test/shadow/historian không ghi thiết bị/tag/journal/FAT/training; links chỉ xuất gợi ý, modelApproved luôn false. Fixture historian tổng hợp không thay dữ liệu hiện trường X-010.",
          "HeatExchanger giả thiết suất nhiệt hai phía bằng nhau, PowerLawResistance bed là hệ số cản không thứ nguyên — mô hình đơn giản cần hiệu chỉnh."
      ]
  },
  "process-workflow": {
      "title": "Workflow Model Studio, shadow, historian, equipment DSL và hiệu chỉnh",
      "purpose": "Quy trình tạo đồ thị quá trình dùng lại được: dựng bằng canvas hoặc YAML strict, validate/lưu etag, tính tay một điểm, bật shadow chỉ-đọc, đối chiếu historian CSV và duyệt tay, đóng gói equipment DSL + golden, hiệu chỉnh hiện trường trước modelApproved.",
      "when": "Khi bắt đầu mô hình quá trình cho dự án mới, thêm model thiết bị vào pack dùng chung, hoặc chuẩn bị số liệu hiệu chỉnh với kỹ sư quá trình.",
      "steps": [
          "Dựng đồ thị trên Model Studio canvas hoặc viết plant/process.yaml: kind processGraph, stepMs/seed, inputs khai đơn vị/default, blocks nối cổng, outputs khai unit, links EQ.role nếu cần, layout.blocks tọa độ canvas; tham số toàn cục $name và duration 500ms|4s|2m dùng được cho param thời gian. Canvas serialize giữ $param/duration/shadow/layout và thứ tự trường cố định.",
          "Bấm Validate trên canvas hoặc kiểm bằng vcs process validate <dự án> (exit 0/2/3) / POST /api/v1/process/validate; sửa hết PRC-E010 vòng đại số, PRC-E011 đơn vị và PRC-E012 binding trước khi Lưu. Lưu etag atomic — gặp 409 thì nạp lại, rà diff thủ công rồi sửa trên bản mới, không ghi đè mù.",
          "Tính tay một điểm kiểm (vd lag bậc một sau 1 tau đạt 63,2% bước nhảy) rồi đối chiếu vcs process run --until 5s --input name=value / step-test trên UI.",
          "Equipment DSL: viết equipment-models/<model>.yaml kind equipmentModelDsl (roles/params/state/faults/observables/transitions/equations) kèm golden timeline tính tay/đối chiếu model code + hash canonical; kiểm vcs process golden <file|pack>.",
          "Đóng gói DSL vào pack (provides equipmentModels) qua Library Manager/CLI packs; validator chạy golden khi cài/bật — fail là chặn, không sửa expect cho xanh.",
          "Bật shadow: thêm shadow.enabled/stepMs, shadow.inputs binding đầu vào khai/@EQ.obs ← tag hoặc equipment observable kèm unit/scale/offset, alarms target/op/threshold/hysteresis và trend.probe/maxPoints. Mọi đầu vào không default phải có binding; links đích EQ.role phải tồn tại và khớp đơn vị role khi biết chắc. Chạy sim, kiểm probe/trend/alarm/link gợi ý và chứng minh tag đích không đổi bởi shadow.",
          "Đối chiếu historian: chuẩn bị CSV thời gian tăng nghiêm ngặt (s/ms hoặc ISO bắt buộc offset/Z), map cột→đầu vào/probe kèm đơn vị, không dùng trùng cột; đọc RMSE/MAE/max tại mốc/bias và biểu đồ chồng, tải HTML/JSON/CSV. Engineer duyệt tay ghi audit hash CSV + ghi chú + tóm tắt; không tự modelApproved, không tự sửa params.",
          "Hiệu chỉnh: ghi nguồn tham số (datasheet/đo hiện trường/ước lượng), so đáp ứng mô hình với dữ liệu thật, chỉ đề xuất modelApproved khi kỹ sư quá trình duyệt ở phase/cổng riêng."
      ],
      "statuses": [
          "Golden hash khóa cả model + expect: sửa tay một trong hai mà không cập nhật hash sẽ PRC-E007 khi cài/bật/chạy golden.",
          "File mô tả catalog kind equipmentModel (P6.5.1) không thực thi và không bắt golden; chỉ kind equipmentModelDsl mới chạy được.",
          "DSL mẫu motor/valve đối chiếu model code bằng test timeline nhưng chưa thay 9 model plant trong sim.",
          "Shadow là component transient pha gateways, engine riêng tích lũy dt sim theo shadow.stepMs; trần bắt kịp/công việc và cô lập PRC-W004 bảo vệ sim chính, trạng thái không vào snapshot.",
          "Historian là lõi thuần replay đồ thị đã lưu; báo cáo HTML tự chứa escape đầy đủ, CSV xuất chống formula injection, JSON giữ chỉ số/hash/modelApproved=false."
      ],
      "errors": [
          "PRC-E001: YAML/schema strict — khóa lạ, alias/anchor/custom tag, trùng khóa, .nan/.inf đều bị từ chối; kiểm chính tả trường.",
          "PRC-E003/PRC-E004: params ngoài miền hoặc biểu thức Expr/StateMachine không thuần (history/eng/@ALM bị cấm) — đưa logic trạng thái vào khối StateMachine/DSL transitions.",
          "PRC-E008: DSL sai ngữ nghĩa (role đầu ra thiếu expr, trùng biến, set không phải state, expr sai kiểu) — sửa định nghĩa, không nới validator.",
          "PRC-E012: shadow binding/link đích không tồn tại/sai loại/lệch đơn vị — kiểm tag, equipment observable/role và unit trong catalog dự án; đồ thị cũ chỉ có links mà không có shadow vẫn giữ hành vi P6.5.2.",
          "PRC-E013: historian CSV vượt trần, header trùng/rỗng, lệch cột, hàng trống giữa file, quote hỏng, thời gian trùng/lùi/ISO thiếu offset, ô map NaN hoặc mapping trùng/thiếu — sửa dữ liệu/mapping, không nới parser."
      ],
      "limits": [
          "Chưa PKI cho pack: golden hash + SHA256SUMS + lock sửa đồng bộ vẫn qua được — chỉ cài pack từ nguồn tin cậy (PCK-W001).",
          "Fault có tham số lúc tiêm của model code (stuckAtPos pct, slowTravel factor) biểu diễn bằng param DSL hoặc đóng băng tại vị trí hiện tại — ghi giới hạn trong README pack.",
          "Mô hình chưa hiệu chỉnh không dùng FAT/training official dù golden PASS/shadow chạy/historian RMSE thấp; golden chỉ chứng minh DSL khớp timeline, shadow/historian chỉ là bằng chứng cơ chế + đối chiếu. Historian hiện trường thật X-010, plant/cooler thật và tải đồ thị lớn trên rig còn CHƯA CHẠY; calibration tự động sửa params và modelApproved thuộc phase sau."
      ]
  },
  "overview-twin": {
    "title": "Tổng quan 3D Twin read-only",
    "purpose": "Bản đồ tính năng twin P6.6.1–P6.6.4: scene nhiều model instance GLB tự chứa (dự án twin/models/ hoặc pack đã bật, transform + pin sha256 từng instance), mapping editor gán node↔thiết bị/tag/alarm có gợi ý theo tên nhưng người dùng xác nhận mới lưu, đồng bộ chọn twin↔Watch/faceplate-HMI, isolate/ẩn node-instance, bookmark camera theo dự án, đo khoảng cách 2 điểm theo tỉ lệ scene, 8 behaviors read-only rotate/valve/tankLevel/alarmBlink/translate/visibility/label/hotspot tính tất định từ sim time/tag/alarm (rotate tag tích phân lịch sử tốc độ hiệu dụng; P6.6.4 thêm enableTag Bool cổng rotate hằng/tag và scaleDegPerSecPerUnit nhân giá trị tag — vd % × 3,6), gợi ý behavior rotate draft theo vai thiết bị (runFb/speedFb, user duyệt mới ghi), model dây chuyền nghiền crusher-sequence dựng Blender synthetic, pack mẫu core-twin synthetic. Twin tuyệt đối read-only (TWN-W001): không điều khiển thiết bị, không ghi tag/journal/operator-log từ màn/API twin/behavior/mapping/selection/isolate/bookmark/đo.",
    "when": "Khi cần quan sát không gian trạng thái thiết bị cạnh HMI 2D, đào tạo định hướng vị trí thiết bị, hoặc rà binding thiết bị/tag trên mô hình trước commissioning.",
    "steps": [
      "Mở 3D Twin ở nhóm Điều khiển & mô phỏng trong menu trái (/p/:p/twin/viewer, /mapping, /behaviors cùng màn): banner read-only/synthetic, canvas nhiều instance + danh sách node + panel thông tin/mapping/behaviors + chẩn đoán TWN-* + editor twin.yaml cho engineer.",
      "Chưa có twin/twin.yaml thì mô phỏng giữ nguyên, chunk Three.js không được tải, màn báo vắng tường minh; engineer tạo twin.yaml + đặt GLB tự chứa vào twin/models/ hoặc tham chiếu pack:<id>/<path>.glb rồi Validate/Lưu etag.",
      "Kéo xoay, lăn chuột zoom, chuột phải pan; rê chuột xem tooltip giá trị, bấm node trên canvas/danh sách để chọn, bấm Mở faceplate để dùng cơ chế HMI hiện có (confirm + audit riêng của faceplate).",
      "Panel Tương tác xem: selection dùng chung hiện nguồn twin/watch/faceplate + node/thiết bị/tag; Isolate node/instance, Ẩn node, Hiện tất cả chỉ đổi hiển thị; engineer lưu bookmark camera + chọn/isolate/ẩn (etag atomic + audit), mọi vai áp bookmark đọc được; đo nhập điểm x,y,z, dùng vị trí node đang chọn hoặc bật click đo trên canvas, kết quả theo scene.measure.metersPerUnit.",
      "Muốn thử nhanh: bật pack core-twin trong Thư viện, trỏ instance tới pack:core-twin/twin/models/sample-motor.glb hoặc sample-pump.glb kèm pin sha256 trong README/twin.yaml của pack, rồi mapping lại tag/thiết bị SAMPLE_* theo catalog dự án — chưa bật pack thì TWN-E006, không dùng lặng.",
      "Không WebGL/context lost/model lỗi: fallback danh sách 2D (TWN-W003) vẫn đủ trạng thái/giá trị/click mở faceplate; nút Xem danh sách/Xem 3D chuyển tay bất cứ lúc nào."
    ],
    "statuses": [
      "Màu node: run xanh, stop xám, fault đỏ (alarm active), warn vàng (cleared-unack), unknown xanh dương nhạt (chưa giá trị/tag số không stateRule), unbound xám nhạt kèm chữ trạng thái — không chỉ dựa màu.",
      "Mọi vai xem được twin; node/ghi chú internal chỉ engineer/instructor nhận qua DTO server, witness/trainee bị lọc ở server và Problems. Hình học GLB là asset chung: internal ẩn binding/ghi chú, không giấu hình/tên node trong file — muốn giấu hẳn phải tách model.",
      "FPS đo + chất lượng tự động hiện trên màn: FPS thấp hạ pixelRatio/tắt shadow theo bậc high/medium/low (hysteresis), máy yếu vẫn quan sát được.",
      "Fixture motor-interlock là GLB synthetic/procedural 96 tam giác/instance, scene 2 instance tổng 192 tam giác vẽ; mô hình hiện trường thật X-011 chưa có nên không tuyên bố độ trung thực hình học/vị trí.",
      "Mapping: gợi ý theo tên chỉ điền nháp, Validate kiểm đích/đơn vị/loại (TWN-E005), xem trước màu/tooltip, tích xác nhận + lưu etag mới ghi twin.yaml (audit twin.mapping.write); engineer sửa, instructor/witness xem, trainee không thấy catalog/mapping internal.",
      "Behaviors đủ 8 loại: rotate (hằng hoặc tag °/s tích phân từng đoạn lịch sử, panel hiện góc + tổng tích lũy), valve theo khoảng số, tankLevel scaleY, alarmBlink theo alarm/tag Bool, translate offset mét theo trục/khoảng tag, visibility ẩn/hiện theo tag Bool/alarm (ẩn behavior thắng isolate), label template đúng một {value} text thuần, hotspot text/màu khi alarm/tag active — cùng lịch sử + sim time + tag cho cùng transform/màu/nhãn; xung đột cùng node+property bị từ chối TWN-E008, đầu vào runtime hỏng cô lập TWN-W004 không sập scene.",
      "Rotate P6.6.4: enableTag (tag Bool) cổng cả rotate hằng số lẫn theo tag — tắt thì tốc độ hiệu dụng 0 và góc giữ nguyên, enableTag hỏng/thiếu/sai kiểu cô lập TWN-W004 không quay đoán; scaleDegPerSecPerUnit chỉ đi với tag, khác 0, |scale| ≤ 3600 (âm đảo chiều), trần ±3600 °/s áp sau scale; giá trị tag cấp cho behavior là eng theo unit khai (raw→eng theo scaling tag tại biên hiển thị). Lịch sử mẫu ghi tốc độ hiệu dụng (đã scale + cổng enable) nên bật/tắt cắt mẫu đúng thời điểm; hằng số có enableTag cũng tích phân lịch sử, thiếu lịch sử góc = phase + TWN-W005.",
      "Bookmark internal hoặc chứa ref internal bị lọc hẳn phía server cho witness/trainee (tên/camera/ref không lộ); bookmark hỏng vai thấp chỉ nhận chẩn đoán chung TWN-E009. Selection/isolate/đo suy từ DTO đã lọc vai nên không có endpoint riêng chứa node internal."
    ],
    "errors": [
      "TWN-E005: binding đích thiết bị/tag/alarm không tồn tại, lệch đơn vị, hoặc modelNode vắng/trùng tên trong GLB — sửa twin.yaml theo catalog dự án, lỗi hiện ở Problems không im lặng.",
      "TWN-W002: node không binding mà không khai decorative — gắn equipment/tag/alarm hoặc khai decorative: true.",
      "TWN-E002/E003/E004: GLB có external ref/data URI độc, cấu trúc/accessor/đỉnh NaN/index vượt count/min-max khai lệch, extension chưa decoder (Draco/meshopt/KTX2), hoặc vượt ngân sách cứng — xuất lại GLB tự chứa trong trần.",
      "TWN-E006: model ref thoát phạm vi twin/pack hoặc file không tồn tại — kiểm đường twin/models/*.glb hoặc pack:<id>/<path>.glb của pack đã bật.",
      "TWN-E007: scene nhiều model sai (khai cả model+models, instance trùng, node thiếu modelInstance khi nhiều instance, pin sha256 lệch hash/winner pack đổi) — sửa khai báo hoặc cập nhật pin có chủ đích, byte lệch pin không được phục vụ.",
      "TWN-E008/W004: behavior khai báo/đích/loại/đơn vị/xung đột sai bị chặn khi lưu; tag runtime thiếu/NaN/vượt trần tốc độ bị cô lập từng behavior, scene còn lại vẫn chạy.",
      "TWN-E009: bookmark/đo không hợp lệ — bookmark ref node/instance không tồn tại, chứa ref internal mà không khai internal: true, etag/file bookmarks.yaml hỏng, hoặc điểm đo NaN/Infinity/vượt trần/tỉ lệ scene.measure ≤0/vượt trần; sửa theo thông điệp, không hiện số đo/bookmark giả.",
      "TWN-W005: rotate theo tag thiếu lịch sử trước mẫu tốc độ đầu tiên — đoạn trước mẫu đầu tính tốc độ 0 và góc chỉ tích phân từ mẫu đầu, không đoán quá khứ; mở màn giữa chừng chạy sẽ thấy cảnh báo này."
    ],
    "limits": [
      "Twin là quan sát mô phỏng, không phải bằng chứng FAT; màu đúng không chứng minh mô hình/vị trí/binding hiện trường đúng — vẫn cần kiểm chứng thiết bị/tag thật.",
      "Ngân sách cứng TỔNG toàn scene (mọi instance + clone + procedural): byte GLB ≤50 MiB, tam giác vẽ ≤1.000.000, primitive ≤5000, texture ≤64, accessor byte ≤50 MiB, instance ≤256, node twin ≤2000, behavior ≤500; 1000 instance bị trần chặn tường minh. Mục tiêu ≥30 FPS ở ≤1M tam giác trên laptop GPU tích hợp chưa đo GPU thật (headless swiftshader không thay thế).",
      "Chưa có gizmo kéo-thả sửa transform/pivot 3D, mặt cắt, animation GLB hay đồng bộ chọn đa người dùng; mapping bằng panel chọn/tìm/gợi ý + xác nhận. Rotate tích phân từ lịch sử tốc độ quan sát phía web: journal/recording server chưa tự cấp lịch sử đầy đủ khi mở màn muộn (TWN-W005), đoạn tag hỏng tính tốc độ 0 + TWN-W004."
    ]
  },
  "twin": {
    "title": "Màn 3D Twin: canvas nhiều model, đồng bộ chọn/isolate/bookmark/đo, mapping editor, 8 behaviors, faceplate, editor twin.yaml",
    "purpose": "Quan sát scene nhiều instance tô màu theo tag (WS tags, coalesce 100 ms) và alarm snapshot (poll 2 s), chọn node đồng bộ với Watch/faceplate-HMI, isolate/ẩn node-instance, lưu/áp bookmark camera, đo 2 điểm theo tỉ lệ scene, gán mapping bằng tìm kiếm/gợi ý + preview + Validate + xác nhận + lưu etag, xem 8 behaviors rotate/valve/tankLevel/alarmBlink/translate/visibility/label/hotspot (rotate tag tích phân lịch sử + tổng tích lũy), mở faceplate, và engineer sửa twin.yaml/bookmark bằng etag atomic + audit.",
    "when": "Khi vận hành/đào tạo cần nhìn trạng thái theo vị trí thiết bị, kiểm binding node sau khi sửa twin.yaml, hoặc máy không WebGL vẫn cần danh sách trạng thái.",
    "steps": [
      "Đọc banner TWN-W001/synthetic và chẩn đoán TWN-* trước khi tin màu node; thống kê model hiện tam giác/texture/draw call ước lượng/FPS/chất lượng.",
      "Canvas: kéo xoay, zoom, pan; hover tooltip hiện tên node + trạng thái + tag = giá trị + ghi chú (text thuần, escape XSS); click node chọn và khoanh cam, panel thông tin cập nhật.",
      "Danh sách node luôn hiện cạnh/dưới canvas: chấm màu + chữ trạng thái + tag = giá trị + binding; bấm tên node để chọn kể cả khi fallback, bấm Mở faceplate trong panel để thao tác thiết bị qua HMI hiện có.",
      "Engineer: sửa YAML trong editor, Validate để xem chẩn đoán không ghi đĩa, Lưu etag để server kiểm schema + GLB + binding rồi ghi atomic; 409 nghĩa là file đã đổi nơi khác — nạp lại rà diff, 422 nghĩa là còn lỗi TWN-* và file cũ giữ nguyên.",
      "Mapping editor: chọn node canvas/danh sách, bấm gợi ý theo tên chỉ điền nháp (không tự gán), tìm/chọn thiết bị/tag/alarm, xem preview màu/tooltip, Validate kiểm đơn vị/loại ngay (TWN-E005), tích xác nhận rồi Lưu mapping (etag) — 409 xung đột, 422 chưa hợp lệ, file cũ giữ nguyên; comment YAML ngoài node được giữ.",
      "Panel gợi ý behavior draft (dưới panel behaviors, node đang chọn): máy gợi ý rotate từ model + role thiết bị đã gắn — motor_dol/conveyor có runFb → quay hằng số tốc độ hiển thị (conveyor 360, motor 540 °/s) + enableTag=runFb; motor_vfd có speedFb → quay theo tag + scale theo đơn vị (% → 3,6; đơn vị khác/không rõ scale 1 kèm ghi chú). Sửa tốc độ/scale, tích xác nhận, Áp dụng mới ghi twin.yaml etag + audit twin.behavior.write; instructor/witness chỉ xem gợi ý, trainee không thấy panel. Gợi ý không bao giờ tự ghi.",
      "Panel behaviors hiện simTime + từng behavior (góc + tổng tích lũy rotate, offset mét translate, hiện/ẩn visibility, text label/hotspot dạng chữ thuần, scaleY/blink/TWN-W004/TWN-W005); transform/nhãn áp lên canvas và vẫn đọc được ở fallback list.",
      "Panel Tương tác xem: dòng Đồng bộ chọn cho biết nguồn twin/watch/faceplate; chọn node twin tô sáng hàng tag Watch, chọn tag Watch hoặc mở faceplate thì twin chọn node khớp tag trước, thiết bị sau. Isolate node đang chọn/Ẩn node đang chọn/Hiện tất cả và select Isolate instance chỉ đổi canvas + badge danh sách, fallback vẫn khôi phục được; node behavior đang ẩn không hiện lại nhờ isolate.",
      "Bookmark: engineer nhập tên, tick nội bộ nếu cần (node internal đang chọn tự buộc internal), Lưu bookmark hiện tại ghi twin/bookmarks.yaml etag atomic + audit; Áp dụng khôi phục camera + chọn/isolate/ẩn/instance, ref vắng trong DTO vai hiện hành bị bỏ qua; Xóa chỉ engineer. Etag lệch 409 thì nạp lại danh sách server, không ghi đè lặng; witness/trainee không nhận bookmark internal từ server.",
      "Đo: nhập Điểm A/B dạng x, y, z, bấm Node đang chọn → A/B, hoặc tick Chế độ click đo rồi bấm hai điểm trên canvas; đọc tỉ lệ 1 = metersPerUnit + unit và kết quả mét + đơn vị scene. Điểm/tỉ lệ hỏng hiện TWN-E009 tại chỗ, không số giả. Vai: engineer sửa mapping/YAML/bookmark, instructor xem/áp cả internal nhưng không sửa, witness/trainee xem/áp phần không internal và không thấy catalog/mapping internal."
    ],
    "statuses": [
      "Alarm active thắng màu tag thành fault, cleared-unack thành warn; tag Bool TRUE=run/FALSE=stop; tag số cần stateRule mới run/stop, không rule là unknown trung thực.",
      "Node lặp cùng (instance, modelNode)/procedural được instancing/clone đúng instance (tên node trùng giữa model không lẫn); thống kê hiện từng instance + tổng tam giác/primitive/draw call/FPS. Node/instance/behavior internal lọc server cho witness/trainee kể cả diagnostic/Problems.",
      "Đổi dự án/đóng màn: renderer dispose geometry/material/texture/context; context lost tự chuyển fallback list kèm lý do, không màn trắng.",
      "Alarm snapshot nạp lỗi: banner cảnh báo màu alarm có thể cũ, tag vẫn live qua WS — không đóng băng lặng toàn màn.",
      "Label/hotspot là text thuần ở danh sách/panel/sprite canvas (fillText): markup như <script> hiện nguyên văn dạng chữ, không chạy HTML; hotspot thắng label trên sprite cùng node, panel hiện cả hai. Node ẩn/isolate/behavior-ẩn không pick/hover được trên canvas nhưng vẫn có hàng + badge trong danh sách để khôi phục."
    ],
    "errors": [
      "TWN-E001: twin.yaml sai schema strict/YAML độc (alias, trùng khóa, __proto__, NaN/Infinity, node id trùng) — sửa theo diagnostic nêu vị trí/trường.",
      "TWN-E005/TWN-W002: binding sai đích/đơn vị/modelNode hoặc node unbound — hiện ở chẩn đoán màn + Problems; node lỗi vẫn liệt kê, không biến mất lặng.",
      "TWN-W003: fallback list do không WebGL/context lost/model render lỗi/ép danh sách — đọc lý do kèm theo, thử Xem 3D sau khi đổi máy/trình duyệt.",
      "Lưu etag/mapping 409/422: không ghi đè mù; nạp lại bản mới hoặc sửa hết lỗi TWN-* rồi lưu lại. Chưa tích xác nhận thì nút Lưu mapping khóa và API trả 422 — gợi ý không bao giờ tự lưu.",
      "TWN-E007/E008/W004: scene instance/pin sai, behavior xung đột/sai đích, hoặc đầu vào behavior runtime hỏng bị cô lập — đọc panel behaviors/chẩn đoán, sửa khai báo trong twin.yaml.",
      "TWN-E009: bookmark ref ghost/internal chưa khai internal, file bookmarks.yaml hỏng, etag lệch, điểm đo NaN/Infinity/vượt trần hoặc tỉ lệ đo sai — vai thấp chỉ thấy chẩn đoán chung không chi tiết internal; engineer sửa file/ref rồi lưu lại bằng etag mới.",
      "TWN-W005: rotate tag chưa có lịch sử trước mẫu đầu (mở màn giữa chừng) — góc bắt đầu từ phase tại quan sát đầu, đoạn trước mẫu đầu tốc độ 0; muốn replay trùng góc phải dùng cùng lịch sử mẫu, scrub trong cùng phiên quan sát cho cùng góc."
    ],
    "limits": [
      "Twin không gửi lệnh/ghi tag/journal/operator-log; mọi thao tác thiết bị đi qua faceplate/HMI với confirm/audit riêng — đừng coi click node là lệnh.",
      "Màu/trạng thái theo mô phỏng hiện tại (sim time/tag mô phỏng), không nối PLC/thiết bị thật qua twin; SCADA thật là đường comms riêng.",
      "Model GLB phục vụ cho mọi vai xem được twin: đừng nhúng bí mật vào hình học/tên node GLB nếu trainee được xem; internal chỉ ẩn binding/ghi chú/bookmark ở DTO/API, không giấu hộp hình học trong asset chung.",
      "Không gizmo sửa transform/mặt cắt trong màn này: isolate/ẩn/bookmark/đo là trạng thái xem, không sửa twin.yaml (trừ bookmark engineer lưu riêng) và không phải bằng chứng vị trí hiện trường; tỉ lệ đo do scene.measure khai, sai tỉ lệ là số đo sai có hệ thống."
    ]
  },
  "twin-workflow": {
    "title": "Workflow tạo twin: core-twin mẫu, xuất GLB, viết twin.yaml/behaviors/đo, bookmark, đóng gói pack, ngân sách",
    "purpose": "Quy trình dựng twin dùng lại được: bắt đầu từ pack core-twin synthetic hoặc xuất GLB tự chứa trong ngân sách tổng, đặt tên node ổn định, viết twin/twin.yaml scene một/nhiều instance + binding/mapping + đủ 8 behaviors read-only + scene.measure, validate/lưu etag, tạo bookmark camera theo dự án, tùy chọn đóng gói GLB + twin/*.yaml vào data pack để validator chặn scene/behavior/mapping sai khi cài/bật/nâng cấp/tạo pack.",
    "when": "Khi thêm twin cho dự án mới, nhận mô hình từ CAD/E3D, đóng gói twin mẫu vào pack dùng chung, hoặc chuẩn bị mô hình hiện trường thật X-011.",
    "steps": [
      "Thử nhanh bằng core-twin: Thư viện → bật core-twin@1.0.0 cho dự án (chưa bật model ref bị TWN-E006, trainee không thấy pack), chép twin/twin.yaml trong pack làm điểm khởi đầu hoặc trỏ instance tới pack:core-twin/twin/models/sample-motor.glb/sample-pump.glb kèm pin sha256 của pack, rồi mapping lại equipment/tag/alarm SAMPLE_* theo catalog dự án và kiểm node/behavior INTERNAL_DEMO lọc vai. Đây là fixture synthetic hộp đặt tên, X-011 chưa có — không dùng làm bằng chứng hình học/FAT.",
      "Xuất GLB (glTF 2.0 binary) tự chứa: buffer/image nhúng BIN hoặc data URI ảnh png/jpeg/webp nhỏ; cấm URI ngoài http/file/đường dẫn, cấm Draco/meshopt/KTX2/sparse/morph ở nền này — validator từ chối tường minh TWN-E002/E003 thay vì render gần đúng.",
      "Giữ ngân sách cứng TỔNG scene: cộng mọi instance (cùng model đếm đủ từng lần vẽ) + clone subtree + procedural — byte ≤50 MiB, tam giác vẽ ≤1.000.000, primitive ≤5000, texture ≤64/≤32M pixel, accessor byte ≤50 MiB, instance ≤256; decimate/LOD/atlas ở pipeline ngoài, đừng nhân instance để lách trần một GLB.",
      "Đặt tên node GLB ổn định, duy nhất cho node sẽ binding (vd M01_Body); tên trùng khiến binding theo tên đó bị TWN-E005.",
      "Viết twin/twin.yaml strict: kind twinScene, version 1, synthetic khai thật; scene.model cũ (instance main) HOẶC scene.models[] {id, model, sha256 pin có quote, transform position/rotationDeg/scale hữu hạn, internal} — không khai cả hai. nodes[] id duy nhất toàn cục + modelInstance (bắt buộc khi nhiều instance) + modelNode/equipment/tag/alarmId/unit/stateRule/colors/decorative/internal. behaviors[] tối đa 500: rotate/valve/tankLevel/alarmBlink/translate/visibility/label/hotspot strict, không xung đột cùng node+property (rotation/position theo trục, scaleY, color, visibility, label, hotspot). scene.measure {metersPerUnit (0, 1.000.000], unit} khai tỉ lệ đo tường minh, mặc định 1 đơn vị = 1 m. Không trường lệnh/ghi tag — schema không có.",
      "Mapping thường ngày dùng panel Mapping editor thay vì sửa tay: gợi ý theo tên chỉ đề xuất, Validate/preview, xác nhận tường minh, lưu etag giữ comment YAML; sửa tay twin.yaml vẫn qua Validate/Lưu etag như cũ.",
      "Pin sha256 từng instance khi cần khóa model: viết sha256: \"abc…\" có quote (không quote toàn chữ số bị YAML hiểu là số); pack winner/hash đổi lệch pin vào Problems TWN-E007 và byte không phục vụ — cập nhật pin là quyết định có chủ đích, DTO hiện sha/source hiện hành để thấy winner đổi.",
      "Validate trên màn (engineer) hoặc lưu etag: server kiểm schema + GLB (cấu trúc, accessor/bufferView tràn, đỉnh hữu hạn, min/max khớp, index trong count, texture header/pixel) + binding catalog trước khi ghi atomic; sửa hết TWN-E* , rà TWN-W002 unbound.",
      "Đóng gói pack: đặt *.glb + twin/*.yaml trong pack, khai provides/assets đúng manifest; validator pack kiểm mọi instance GLB + twin yaml scene/behaviors + model ref tương đối + pin + modelNode đúng instance + ngân sách tổng khi cài/bật/nâng cấp/tạo pack — fail là chặn, không sửa kỳ vọng cho xanh. Đích tag/alarm behavior kiểm khi mở dự án (pack không có catalog).",
      "Crusher-sequence có sẵn twin dây chuyền nghiền (examples/crusher-sequence/twin/, model Blender synthetic pin sha256, nguồn dựng scripts/blender-crusher/ ngoài CI): AF01 con lăn quay theo AF01_SPEED_FB % × scale 3,6 (tag giữ raw S7 0..27648 trong TagDB/PLC, scaling khai eng 0..100 % và twin chuyển raw→eng trước khi tính behavior/label như Watch — label AF01 luôn trong thang %, không hiện raw), CR01 rotor 540/BC 360/FN01 720 °/s hiển thị cổng enableTag RUN_FB từng máy, label AF01/CT01, hotspot LSHH01, BIN01 mức tĩnh minh họa 80% chưa nối tag. Tốc độ là tốc độ hiển thị, không phải tốc độ trục thật/bằng chứng FAT; X-011 mô hình thật vẫn mở.",
      "Khai behavior mới đúng ngữ nghĩa: translate axis + tag số + inputMin<inputMax + min/maxOffsetM (|offset|≤1000 m, clamp fraction 0..1); visibility/hotspot đúng một alarmId/tag Bool, visibility visibleWhen active|inactive; label template đúng một {value}, text thuần cắt/định dạng tất định; hotspot text chuỗi hoặc vi/en + màu tùy chọn. Rotate: enableTag Bool cổng hằng/tag, scaleDegPerSecPerUnit chỉ với tag khác 0 |scale|≤3600, trần ±3600 sau scale; tích phân piecewise-constant lịch sử mẫu tốc độ hiệu dụng, trước mẫu đầu tốc độ 0 + TWN-W005, giữa/sau mẫu giữ tốc độ cuối, đoạn hỏng tốc độ 0 + TWN-W004, tổng tích lũy trần 1e12 độ.",
      "Bookmark vận hành: engineer lưu góc camera chuẩn + chọn/isolate/ẩn vào twin/bookmarks.yaml qua UI (etag atomic validate-trước-ghi + audit, tối đa 100); bookmark chứa ref internal bắt buộc internal: true nếu không TWN-E009, vai thấp bị lọc hẳn phía server. Không sửa tay bookmarks.yaml khi app đang ghi; etag lệch thì nạp lại.",
      "Kiểm vai: đăng nhập trainee/witness xác nhận không thấy node/behavior/bookmark/ghi chú internal và pack chưa bật; kiểm selection Watch↔twin, isolate/hide/show-all, đo 3-4-5 theo tỉ lệ khai, fallback Xem danh sách và máy không WebGL; ghi rõ synthetic hay mô hình thật X-011 trong note/Help dự án."
    ],
    "statuses": [
      "Vắng twin.yaml là trạng thái hợp lệ: sim/baseline hash không đổi, chunk 3D không tải; có twin.yaml nhưng model hỏng thì chẩn đoán TWN-* + fallback, sim vẫn chạy.",
      "Cùng GLB + twin.yaml + tag/alarm cho cùng màu/trạng thái (suy thuần, coalesce 100 ms giá trị cuối thắng); FPS/chất lượng tự động chỉ đổi độ phân giải/shadow, không đổi ngữ nghĩa trạng thái.",
      "Pack twin qua validator không chứng minh mô hình đúng hiện trường; SHA256SUMS/lock là neo toàn vẹn, chưa PKI — chỉ cài pack nguồn tin cậy.",
      "Cùng lịch sử mẫu tốc độ + simTime cho cùng góc rotate tích phân (replay/scrub/snapshot lịch sử trùng); lịch sử quan sát web bắt đầu khi mở màn nên mở muộn kèm TWN-W005, journal server đầy đủ là giới hạn còn mở."
    ],
    "errors": [
      "TWN-E004 vượt ngân sách: giảm tam giác/texture/file ở pipeline xuất, tách scene, hoặc dùng instancing cho thiết bị lặp — không nới trần trong code để qua.",
      "TWN-E002 external ref: nhúng buffer/image vào GLB hoặc đưa asset vào pack/dự án rồi tham chiếu twin/models/ hay pack: — twin không tải mạng ngoài.",
      "TWN-E006 model ref thoát: đường phải ở twin/**/*.glb trong dự án hoặc tương đối trong pack; backslash/tuyệt đối/../ bị từ chối.",
      "Binding lệch đơn vị (TWN-E005): khai unit khớp chặt scaling tag, không đổi đơn vị lặng; tag số thêm stateRule, tag Bool không cần rule.",
      "TWN-E009 bookmark/đo: ref bookmark ghost, internal chưa khai, file/etag hỏng, điểm đo không hữu hạn/vượt trần, metersPerUnit ≤0/vượt trần — sửa ref/tỉ lệ/điểm, không nới validator.",
      "TWN-W005 rotate thiếu lịch sử: không phải lỗi khai báo; ghi nhận góc chỉ tích phân từ mẫu quan sát đầu, đừng so góc tuyệt đối với phiên mở màn sớm hơn nếu chưa có journal lịch sử chung."
    ],
    "limits": [
      "Mô hình hiện trường thật X-011 (pipeline CAD/E3D, vị trí/tọa độ thật, LOD theo máy đích) chưa có; fixture synthetic chỉ chứng minh cơ chế binding/render/fallback.",
      "Chưa decoder Draco/meshopt/KTX2, chưa gizmo kéo-thả sửa transform/pivot, mặt cắt, animation GLB hay đồng bộ đa người dùng; behaviors là transform/màu/nhãn read-only tính từ sim time/tag/alarm, rotate tag tích phân lịch sử quan sát nhưng journal server tự cấp lịch sử đầy đủ còn mở.",
      "Đo FPS/ngân sách trên GPU/tablet/rig thật còn CHƯA CHẠY; số headless swiftshader/validate CPU chỉ ghi môi trường, không thay nghiệm thu máy đích."
    ]
  },
};
