# diagnostics — Danh mục mã chẩn đoán

> File sinh tự động bởi `pnpm docs:diagnostics` (`scripts/gen-diagnostics.ts`). Không sửa tay.

| Mã | Mức | Tiêu đề | Gợi ý |
| --- | --- | --- | --- |
| `ALM-E001` | error | Định nghĩa alarms.yaml không hợp lệ (schema strict) | Sửa alarms/alarms.yaml theo schema: khóa lạ là lỗi (kiểm chính tả trường), loại analog bắt buộc limit, deviation bắt buộc setpoint, deadband không lớn hơn limit với deviation/rate. Xem docs/plans/P6.4.1.md mục 4. |
| `ALM-E002` | error | Trùng id alarm hoặc lớp alarm không tồn tại | Đổi id trùng (so không phân biệt hoa/thường) hoặc khai lớp trong classes trước khi tham chiếu. |
| `ALM-E003` | error | Biểu thức nguồn/suppressWhen của alarm không biên dịch được hoặc sai kiểu | source loại analog/rate/deviation phải ra số, discrete/expr/suppressWhen phải ra boolean; kiểm tên tag/$EQ.role trong source. |
| `ALM-E004` | error | ackWriteTag không tồn tại hoặc không phải Bool | ackWriteTag phải là tag Bool có trong catalog; sửa tên hoặc bỏ trường này. |
| `ALM-E005` | error | Shelve không hợp lệ (alarm không shelvable hoặc thời hạn sai) | Chỉ shelve alarm khai shelvable: true với thời hạn dương; muốn shelve thì sửa định nghĩa alarms.yaml (engineer). |
| `ALM-E006` | error | Ack không hợp lệ ở trạng thái hiện tại | Chỉ ack được alarm active-unack hoặc cleared-unack; alarm normal/active-ack không có gì để xác nhận. |
| `ALM-E007` | error | Alarm không tồn tại | Kiểm id alarm trong alarms/alarms.yaml; danh sách hiện hành qua GET /api/v1/alarms. |
| `ALM-E008` | error | Commit gợi ý alarm xung đột hoặc file đã đổi từ preview | Chỉ commit mục preview không conflict và etag alarms.yaml khớp lúc preview; preview lại rồi tick lại, không ghi đè lặng. |
| `ALM-E009` | error | Yêu cầu hàng loạt hoặc cấu hình alarm không hợp lệ | Bulk ack/shelve: bỏ id trùng/rỗng rồi gửi lại (chưa áp dụng mục nào khi yêu cầu sai dạng); sửa cấu hình: kiểm định nghĩa alarms.yaml strict và etag hiện tại. |
| `ALM-W001` | warning | Gợi ý alarm trùng id hiện có (conflict, không commit được) | Đổi id trong alarms.yaml hoặc bỏ mục gợi ý này; preview không tự ghi đè định nghĩa đang chạy. |
| `ALM-W002` | warning | Ghi ackWriteTag thất bại | Ack đã ghi lịch sử nhưng ghi tag xác nhận cho PLC lỗi; kiểm quyền ghi/owner của tag và trạng thái controller. |
| `AUTH-E001` | error | Chưa xác thực hoặc token vai trò không hợp lệ | Gửi Bearer token vai trò (vcs_<role>_…) hợp lệ, hoặc kết nối từ localhost. Token tạo ở workspace.yaml (chỉ lưu băm scrypt). |
| `AUTH-E002` | error | Vai trò hiện tại không có quyền cho thao tác này | Đăng nhập bằng vai trò có quyền theo ma trận docs/specs/M6-webapp-spec.md/§3.4 (vd sửa định nghĩa cần engineer). |
| `AUTH-E003` | error | Bind ngoài loopback nhưng chưa cấu hình token vai trò nào | Cấu hình ít nhất một token vai trò trong workspace.yaml (auth.tokens) trước khi bind ngoài 127.0.0.1, hoặc bind lại localhost. |
| `AUTH-E004` | error | workspace.yaml (cấu hình token) không hợp lệ | Sửa workspace.yaml theo schema: schemaVersion 1, auth.tokens.<role> là băm scrypt$N$r$p$salt$hash — không dán token thô vào file. |
| `AUTH-W001` | warning | VCS_ADMIN_TOKEN đã deprecated — ánh xạ sang vai engineer | Chuyển sang token vai trò trong workspace.yaml (auth.tokens.engineer); VCS_ADMIN_TOKEN sẽ bị bỏ ở bản sau. |
| `BRG-E001` | error | Frame VBP/1 hỏng hoặc lệnh không hợp lệ | Frame phải đúng định dạng VBP/1 (u32 length BE | u8 type | u32 requestId | u8 flags | payload, tối đa 4 MB); lệnh JSON sai schema hoặc auth hello (HMAC) sai → kiểm tra phía Bridge Agent. |
| `BRG-E002` | error | Lệch phiên bản giao thức VBP/1 | Bridge Agent báo phiên bản giao thức khác VBP/1; cập nhật Bridge Agent hoặc VCS về cùng phiên bản giao thức. |
| `BRG-E010` | error | Lệnh VBP/1 quá thời gian chờ | Bridge Agent không trả lời trong thời gian chờ; kiểm tra Bridge Agent còn chạy và instance PLCSIM còn sống. |
| `BRG-E011` | error | Instance PLCSIM chưa chạy | Instance chưa power-on/run; gọi instance.power-on / run trước khi gửi lệnh. |
| `BRG-E012` | error | Instance PLCSIM không tồn tại | Instance id không có trong registry; tạo instance (instance.create) hoặc kiểm tra id. |
| `BRG-E013` | error | Tag không tồn tại trong instance | Tag không có trong tagMap của instance; kiểm tra tên tag hoặc tải lại tag list (tags.update). |
| `BRG-E014` | error | Kiểu tag không khớp | Giá trị ghi không khớp kiểu tag (Bool/Int/Real/String); kiểm tra kiểu trong tagMap. |
| `BRG-E015` | error | Tag list đã cũ (stale) | Tag list của instance đã thay đổi sau download; gọi tags.update để tải lại trước khi đọc/ghi tag. |
| `BRG-E020` | error | API PLCSIM không tương thích hoặc thiếu member | Bridge Agent không nạp/bind được API PLCSIM Advanced (thiếu DLL, sai plcsimApiVersion, chạy bản net8.0 thay vì net48 x64, hoặc member API chưa chứng minh); chạy Bridge Agent với --backend plcsim --probe để xem báo cáo bind và kiểm tra cấu hình. |
| `BRG-E021` | error | Giấy phép PLCSIM hoặc vượt hạn mức instance | Runtime PLCSIM Advanced từ chối vì giấy phép/hạn mức instance; thông báo gốc của runtime được giữ nguyên văn trong lỗi — kiểm tra giấy phép và số instance đang chạy. |
| `BRG-E022` | error | Thiếu quyền Windows cho PLCSIM Advanced | Tài khoản chạy Bridge Agent cần thuộc nhóm PlcSimUsers (và Siemens TIA Openness khi dùng tia-export); thêm vào nhóm rồi đăng nhập lại. |
| `BRG-E023` | error | Tag list PLCSIM rỗng sau khi chờ UpdateTagList | UpdateTagList của PLCSIM Advanced bất đồng bộ; Bridge Agent đã chờ hết thời gian cấu hình mà tag list vẫn rỗng — kiểm tra chương trình đã download vào instance chưa, CPU có đang RUN không, rồi gọi tags.update lại. |
| `CE-E001` | error | Trùng id cause | Mỗi id cause duy nhất trong ma trận; đổi id của cause trùng. |
| `CE-E002` | error | Không đọc được vùng ma trận C&E | Kiểm tra ce-profile.yaml: vị trí header và vùng ma trận. |
| `CE-E003` | error | Ký hiệu cell không có trong bảng symbols | Kiểm tra ký hiệu trong ô; bổ sung vào symbols của ce-profile.yaml nếu là ký hiệu mới. |
| `CE-E004` | error | Delay trong ô không parse được | Kiểm tra delayPattern trong ce-profile.yaml. |
| `CE-I001` | info | Dòng/cột bị bỏ qua (trống) | Dòng/cột trống trong vùng ma trận được bỏ qua. |
| `CE-W001` | warning | Cause không có effect nào | Cause không liên kết effect nào sẽ không sinh test; kiểm tra ma trận. |
| `CE-W002` | warning | Effect không khớp equipment nào | Gán equipmentId tay trong file normalized. |
| `CE-W003` | warning | Effect không có cause nào | Effect không được cause nào tham chiếu; kiểm tra ma trận. |
| `CE-W004` | warning | Ô chỉ có delay, không có ký hiệu | Dùng action mặc định stop; ghi ký hiệu rõ nếu không phải stop. |
| `CE-W005` | warning | Tag của cause không có trong tags.yaml | Khai báo tag trong tags.yaml hoặc sửa tag trong ma trận. |
| `CE-W006` | warning | Delay vượt maxSimTimeMs | Giảm delay hoặc tăng maxSimTimeMs trong ce-profile.yaml. |
| `COM-E001` | error | Cấu hình/mapping/file khóa Modbus không hợp lệ | Kiểm tra comms.yaml (id/controller/port/map:), file khóa comms/modbus-<id>.lock.yaml, hoặc tag tham chiếu trong map: có tồn tại và đúng kiểu bảng không. Xem M4 §5.2, §6.3. |
| `COM-E002` | error | Không mở được cổng Modbus TCP | Đổi port trong comms.yaml (modbusServers[].port) hoặc dừng tiến trình đang chiếm cổng. |
| `COM-E003` | error | Lỗi chứng chỉ/PKI OPC UA | Kiểm tra thư mục PKI .vcs/pki/<serverId>/ (quyền ghi, chứng chỉ tự sinh, private key); xóa chứng chỉ hỏng để server tự sinh lại. Xem M4 §7.3. |
| `COM-E004` | error | Thiếu biến môi trường mật khẩu OPC UA | Đặt biến môi trường trong users[].passwordEnv trước khi khởi động server (mật khẩu không lưu trong YAML). Xem M4 §7.3. |
| `COM-E010` | error | Trùng NodeId OPC UA | Hai tag (ghi đè opcua.nodeId, file comms/opcua-overrides.yaml, hoặc nodeId tự sinh) trùng nhau — đổi nodeId của một tag. Xem M4 §7.1. |
| `COM-E011` | error | Địa chỉ Modbus bị trùng/chồng | Hai tag (map:, file khóa, hoặc autoMap) chiếm chung địa chỉ trong một bảng — đổi address của một tag sang vùng trống. Xem M4 §6.3. |
| `COM-E012` | error | Kiểu dữ liệu không ánh xạ được sang Modbus | Tag kiểu 'String' không có bảng Modbus (M4 §6.2) — bỏ tag khỏi map:/autoMap hoặc đổi kiểu. |
| `COM-I001` | info | Kết nối/ngắt kết nối comms | Thông tin kết nối/ngắt của adapter client (Modbus/OPC UA/S7/PLCSIM) tới PLC, hoặc client tới OPC UA server. Ngắt bất ngờ → adapter tự nối lại (M4 §6.6). |
| `COM-W002` | warning | Modbus server bind ngoài localhost | Chỉ bind ngoài localhost khi SCADA ở máy khác thực sự cần; kiểm tra firewall (M4 §5.2). |
| `COM-W003` | warning | autoTrustClients đang bật (chỉ cho dev) | Server tự tin mọi chứng chỉ client lạ — tắt autoTrustClients khi dùng với SCADA thật, dùng quy trình Trust ở Communications. Xem M4 §7.3. |
| `COM-W010` | warning | Tag không có mapping Modbus | Tag không có entry trong mapping (map:/autoMap) nên không trao đổi qua Modbus; tag giữ quality 'bad'. Thêm tag vào map: trong comms.yaml hoặc bật autoMap (M4 §6.6). |
| `COM-W011` | warning | Giá trị Modbus không tương thích kiểu tag | Giá trị đọc từ PLC không giải mã được theo kiểu tag (vd số ngoài miền Int) — kiểm tra kiểu node/tag và byteOrder. Tag giữ giá trị cũ, quality 'bad' (M4 §6.6). |
| `COM-W020` | warning | Có controller ngoài — timeScale bị khóa 1× | Mô phỏng có controller ngoài (chế độ B) nên timeScale phải là 1; đổi timeScale khác 1 bị từ chối. Xem M4 §9. |
| `COM-W021` | warning | Reset/khôi phục không đặt lại PLC ngoài | Reset mô phỏng hoặc khôi phục checkpoint chỉ đặt lại trạng thái trong sim; PLC ngoài giữ nguyên trạng thái — chạy lại từ đầu nếu cần trạng thái PLC xác định. Xem M4 §9, OQ-413. |
| `COM-W030` | warning | Ghi xếp hàng thất bại lúc thực thi | Lệnh ghi đã xếp hàng nhưng thất bại khi drain (quyền/kiểu đổi sau khi xếp hàng, hoặc controller không nhận); kiểm tra lại tag và controller. |
| `CON-E001` | error | Thực thể thiếu ở một tập A/B/C (hiện diện chéo) | Bổ sung thực thể vào tập còn thiếu (I/O list/PLC/SCADA) hoặc xóa khỏi tập thừa; công cụ không tự sửa nguồn ngoài. |
| `CON-E002` | error | Địa chỉ khác nhau giữa các tập A/B/C | Thống nhất địa chỉ tuyệt đối ở I/O list, chương trình PLC và SCADA rồi import lại nguồn đã sửa. |
| `CON-E003` | error | Kiểu khác độ rộng giữa các tập A/B/C | Thống nhất kiểu/độ rộng (vd Int 16-bit với DInt 32-bit là lỗi) ở các nguồn rồi import lại. |
| `CON-E004` | error | Trùng khóa khớp chuẩn hóa trong một tập (kể cả trùng tên giữa các nguồn SCADA) | Đổi tên một trong các thực thể trùng khóa (khóa: trim, gộp khoảng trắng, không phân biệt hoa/thường). |
| `CON-E005` | error | Range kỹ thuật đảo (engMin > engMax) | Sửa engMin/engMax cho engMin ≤ engMax ở nguồn đã báo rồi import lại. |
| `CON-W001` | warning | Kiểu cùng độ rộng nhưng khác dấu/loại (vd Int với Word) | Kiểm tra diễn giải dấu: cùng 16-bit nhưng Int có dấu, Word không dấu — thống nhất nếu không chủ đích. |
| `CON-W002` | warning | Đơn vị kỹ thuật lệch giữa các tập (không tự quy đổi) | Thống nhất đơn vị (alias tường minh degC→°C, m3/h→m³/h; kPa khác bar, không tự quy đổi). |
| `CON-W003` | warning | Range kỹ thuật lệch hoặc thiếu range khi đối chiếu A/C | Thống nhất engMin/engMax giữa I/O list và SCADA (dung sai 1e-9), hoặc bổ sung range còn thiếu. |
| `CON-W004` | warning | Mô tả lệch (độ giống Jaccard < 0,5 sau bỏ dấu) | Kiểm tra hai mô tả có cùng một tín hiệu không; thống nhất mô tả ở các nguồn. |
| `CON-W005` | warning | Thiếu địa chỉ/kiểu, địa chỉ symbolic hoặc kiểu/địa chỉ lạ — không so được | Bổ sung địa chỉ/kiểu chuẩn; địa chỉ sym: (DB optimized) không so địa chỉ tuyệt đối được. |
| `CON-W006` | warning | Tín hiệu chưa gán thiết bị hoặc thiết bị không có tín hiệu | Gán equipment cho tag trong tags.yaml/signals, hoặc bổ sung tín hiệu cho thiết bị trong equipment.yaml. |
| `DR-001` | warning | Cause không có effect nào trong ma trận C&E | Thêm cell effect cho cause, hoặc xóa cause thừa khỏi ma trận C&E rồi import lại. |
| `DR-002` | warning | Effect không có cause nào tham chiếu trong ma trận C&E | Thêm cause/cell kích hoạt effect, hoặc xóa cột effect thừa khỏi ma trận C&E. |
| `DR-003` | warning | Thiết bị chỉ bị dừng bởi E-stop (thiếu bảo vệ riêng) | Bổ sung cause bảo vệ riêng cho thiết bị (quá tải, pull-cord, zero-speed…) ngoài E-stop. |
| `DR-004` | error | Mâu thuẫn C&E: một cause vừa dừng vừa khởi động cùng thiết bị | Tách cause hoặc sửa cell: cùng một điều kiện không được vừa start vừa stop/trip một thiết bị. |
| `DR-005` | warning | Trip lan truyền sai hướng so với topology (dừng hạ nguồn thay vì thượng nguồn) | Trip thiết bị phải dừng thượng nguồn cấp liệu; kiểm tra cell C&E và chiều cạnh material trong topology. |
| `DR-006` | error | Chu trình trip/khóa lẫn nhau giữa các thiết bị | Phá chu trình khóa: một thiết bị trong vòng phải khởi động được độc lập, hoặc ghi nhận chấp nhận rủi ro kèm lý do. |
| `DR-007` | warning | Thiết bị có start nhưng thiếu permissive/inhibit | Bổ sung effect inhibit/permissive cho thiết bị trước khi cho phép start. |
| `DR-008` | warning | Thiếu đường reset cho lỗi chốt (trip không có reset trong C&E) | Bổ sung effect/cell reset cho thiết bị bị trip chốt trong ma trận C&E, hoặc chấp nhận rủi ro kèm lý do. |
| `DR-009` | warning | Delay C&E bất thường (rất lớn hoặc 0 so với nhóm) | Kiểm tra đơn vị delay trong ma trận (giây/ms) và so với các cell cùng nhóm trước khi chốt. |
| `DR-010` | warning | Sequence tham chiếu thiết bị không có trong C&E | Bổ sung thiết bị vào ma trận C&E hoặc sửa sequence trong sequences/*.yaml. |
| `DR-011` | warning | Thứ tự start/stop của sequence vi phạm topology | Start ngược dòng vật liệu (hạ nguồn trước), stop xuôi dòng (thượng nguồn trước); sửa thứ tự trong sequences/*.yaml. |
| `DR-012` | error | Cause tham chiếu tag không tồn tại hoặc chưa gán tag | Gán tag cho cause và khai báo tag trong tags.yaml, hoặc sửa tên tag trong ma trận C&E. |
| `EQ-E001` | error | Định nghĩa equivalence không hợp lệ (YAML/schema strict) | Sửa verify/equivalence/*.yaml theo vị trí đã báo: schemaVersion 1, reference recording-trace|controller, candidate controller, inputs mode openLoop|closedLoop + source recording|testSet, compare glob/dung sai, acceptance.minScorePercent 0–100; khóa lạ bị từ chối. |
| `EQ-E002` | error | Định nghĩa equivalence không hợp lệ về ngữ nghĩa (mode/nguồn/glob) | Reference recording-trace đi với nguồn recording cùng bản ghi (openLoop hoặc closedLoop candidate replay plant sống); testSet cần reference controller; durationMs chỉ closedLoop; glob chỉ dùng * và ? — sửa tổ hợp mode/reference/source trong định nghĩa. |
| `EQ-E003` | error | Reference trùng candidate (tự so với chính mình) | Reference và candidate phải là hai phía khác nhau: chọn controller reference khác candidate, hoặc reference recording-trace của bản ghi logic cũ. Tự so luôn identical giả nên bị chặn. |
| `EQ-E004` | error | Glob compare không khớp tag nào hoặc ignore nuốt hết | compare.tags phải khớp ít nhất một tag I/Q số/bool của dự án và sau khi trừ ignore còn ít nhất một tag so sánh; kiểm tra pattern glob và danh sách ignore. |
| `EQ-E005` | error | Tham chiếu equivalence treo (controller/recording/testSet) | Controller phải khai trong vcs.project.yaml, recording phải có trong store dự án và đã dừng, testSet phải có trong verify/sets.yaml và resolve ra test; sửa id hoặc tạo nguồn trước. |
| `EQ-E006` | error | Chạy equivalence thất bại (trace/replay/controller) | Xem chi tiết kèm theo: recording chưa có trace thì derive-trace trước, replay lệch projectHash/stepMs (REC-E005) thì mở đúng dự án, controller ngoài không nối được thì kiểm tra endpoint — VCS không sinh kết quả giả khi một phía không chạy được. |
| `EQ-E007` | error | Lane sim đang bận — equivalence không xếp hàng | Đang có job mô phỏng chạy/xếp hàng trong lane sim; chờ job đó xong hoặc hủy rồi chạy equivalence lại (409, không xếp hàng lặng). |
| `EQ-E008` | error | Chấp nhận khác biệt không hợp lệ | Chỉ chấp nhận tag value-diff của run đã đóng, kèm lý do; khoảng thời gian (nếu khai) phải fromMs ≤ toMs và phủ hết khoảng lệch của tag mới tính đạt. Số gốc không bị sửa. |
| `EQ-E009` | error | Không tìm thấy định nghĩa/run/tag equivalence | Kiểm tra id trong verify/equivalence/*.yaml và lịch sử run kind=equivalence của dự án đang mở (phân biệt hoa/thường). |
| `EQ-E010` | error | Không đủ quyền vai cho equivalence | Engineer chạy/tạo định nghĩa/chấp nhận khác biệt/đóng gói; witness/instructor xem; trainee 403. Kiểm tra vai của token hiện tại. |
| `EQ-W001` | warning | Kết quả equivalence best-effort (controller không tất định) | Một phía là controller ngoài không tất định hoặc trace derived-replay best-effort/mismatch: so theo cửa sổ sự kiện, kết quả mang tính tham khảo — chỉ SoftPlc/lockstep cho tất định (spec §9.7). |
| `EQ-W002` | warning | Tag so sánh thiếu ở một phía (missing/coverage) | Trace chỉ capture tag I/Q số/bool; tag chuỗi/M-DB hoặc tag không có điểm ở một phía hiện missing và không tính đạt — kiểm tra coverage của trace hai phía. |
| `EQ-W003` | warning | Giá trị NaN/infinite trong trace so sánh | NaN/inf hai phía giống hệt được ghi identical kèm cảnh báo này; khác nhau là value-diff. Kiểm tra logic sinh giá trị không hữu hạn trước khi nghiệm thu. |
| `EQ-W004` | warning | Chạy equivalence lúc cây định nghĩa dirty/chưa baseline | Run không gắn baseline_id và ghi rõ selection.baseline; tạo baseline (gate xanh) rồi chạy lại nếu cần bằng chứng gắn baseline khóa. |
| `EQ-W005` | warning | Lưới thời gian hai phía lệch — zero-order hold/warmup | stepMs hai phía khác nhau nên phía thưa được giữ giá trị (zero-order hold) lên lưới mịn; warmup bỏ điểm đầu được ghi số điểm — xem compare trong kết quả/báo cáo. |
| `FAT-E001` | error | Procedure FAT không hợp lệ (YAML/schema strict/trùng id) | Sửa fat/procedures/*.yaml theo vị trí đã báo: kind fat|sat|loopcheck, version nguyên ≥1, id section/bước duy nhất, khóa lạ bị từ chối không bỏ qua im lặng. |
| `FAT-E002` | error | Bước auto tham chiếu test không tồn tại | Test id phải có trong tests/**/*.test.yaml của dự án; sửa id hoặc sinh/tạo test trước khi lưu procedure. |
| `FAT-E003` | error | Bước auto tham chiếu set không tồn tại hoặc set rỗng | Set khai trong verify/sets.yaml và phải chọn được ít nhất một test; kiểm tra id set và truy vấn tag của set. |
| `FAT-E004` | error | Requirement treo trong procedure | Requirement id (hoặc pattern CE-*) phải khớp tests/requirements.yaml; bổ sung requirement hoặc sửa id trong bước. |
| `FAT-E005` | error | Gate rule ngoài tập luật đóng | Gate chỉ nhận luật đếm punch dạng punch.openA == 0 (severity A|B|C, trạng thái open|in-progress|fixed|verified|closed|waived, so sánh ==/!=/</<=/>/>= số nguyên); VCS không eval biểu thức tùy ý từ YAML. |
| `FAT-E006` | error | Import Excel procedure không hợp lệ (mapping/cột/dòng) | Wizard mapping phải khai cột số mục + tiêu đề; dòng thiếu số mục/tiêu đề hoặc trùng số mục bị liệt kê rõ trong preview, commit bị chặn tới khi sửa mapping/tệp. |
| `FAT-E007` | error | Không tìm thấy procedure hoặc lưu/xóa bị chặn (etag/version) | Đọc lại procedure lấy etag hiện tại rồi lưu với If-Match đó; version không được giảm khi nội dung đổi; tạo mới dùng id chưa có file. |
| `FAT-E008` | error | Bước measure không hợp lệ (min/max/đơn vị) | Measure cần quantity, unit và min ≤ max (ít nhất một biên); sửa khai báo trong procedure. |
| `FAT-E009` | error | Phiên FAT không tìm thấy hoặc snapshot hỏng | Kiểm tra session id; snapshot artifact của phiên phải đọc được và hash khớp procedure_hash — hỏng thì phiên không ghi kết quả được, tạo phiên mới từ procedure hiện tại. |
| `FAT-E010` | error | Phiên chưa ready được: thiếu baseline khóa hoặc cây dirty | Gắn baseline đã khóa và đưa cây định nghĩa về sạch so baseline (definition hash khớp) rồi mới ready; xem danh sách tệp lệch ở banner dirty. |
| `FAT-E011` | error | Cây lệch baseline khi đang chạy — phiên vô hiệu, chặn ghi kết quả | Khôi phục tệp định nghĩa về baseline của phiên (hoặc đóng phiên và tạo phiên delta trên baseline mới); kết quả không ghi tạm khi dirty. |
| `FAT-E012` | error | Kết quả auto không hợp lệ (ghi tay/run sai baseline/run chưa đóng) | Bước auto chỉ nhận kết quả hệ thống suy từ run đã đóng thuộc đúng baseline của phiên; chạy test trên baseline đó rồi ghi từ run id. |
| `FAT-E013` | error | Kết quả manual/measure thiếu dữ kiện bắt buộc | Manual na bắt buộc lý do; measure bắt buộc giá trị số hữu hạn đúng đơn vị khai báo — hệ thống kết luận pass/fail, người không chọn trạng thái cho measure. |
| `FAT-E014` | error | Thiếu evidence bắt buộc cho kết quả pass | Bước evidenceRequired cần ít nhất một evidence artifact gắn kèm kết quả; đính kèm ảnh/tệp rồi ghi lại. |
| `FAT-E015` | error | Kết quả Fail bắt buộc punch | Ghi fail kèm tạo punch mới (title/severity) hoặc liên kết punch có sẵn trong cùng yêu cầu; fail mồ côi không được lưu. |
| `FAT-E016` | error | Chuyển trạng thái phiên không hợp lệ hoặc cổng chưa đạt | FSM draft→ready→running→completed→signed→closed; completed cần mọi bước bắt buộc có kết quả và fail đã có punch, signed cần không còn punch A mở chưa waived còn hạn. |
| `FAT-E017` | error | Deviation không hợp lệ (trùng/duyệt lại/tự duyệt) | Deviation tạo trên kết quả hiện hành kèm lý do; duyệt/từ chối một lần bởi engineer khác người tạo; trạng thái gốc không đổi. |
| `FAT-E018` | error | Evidence không hợp lệ (kích thước/mime/rỗng) | Evidence phải là tệp không rỗng trong trần kích thước và mime cho phép (ảnh/PDF/text/JSON/CSV); nén/chia nhỏ hoặc đổi định dạng rồi đính lại. |
| `FAT-E019` | error | Tham số FAT không hợp lệ hoặc không đủ quyền vai | Engineer quản procedure/session/punch/deviation; witness tạo punch/bình luận/chứng kiến, instructor chỉ xem, trainee không vào FAT (403). Kiểm tra vai và tham số đã báo. |
| `FAT-E020` | error | Bước không thuộc snapshot phiên hoặc phiên không ở trạng thái ghi được | Chỉ ghi kết quả cho bước trong snapshot của phiên khi phiên đang running; bước ngoài snapshot thuộc procedure bản khác — tạo phiên mới. |
| `FAT-E021` | error | Chạy bước auto không hợp lệ hoặc run không suy được kết quả | Chỉ bước auto có testId trong snapshot mới chạy được từ F2; run hủy/lỗi/SKIP/UNBOUND không sinh kết quả FAT — xem log job/run rồi chạy lại, không ghi tay thay thế. |
| `FAT-E022` | error | Xác nhận chứng kiến không hợp lệ | Chỉ tài khoản vai witness tự xác nhận/rút xác nhận của mình trên kết quả hiện hành của bước witnessRequired; engineer không xác nhận thay, rút lại bắt buộc lý do và tạo bản supersedes. |
| `FAT-E023` | error | Thiếu xác nhận chứng kiến cho bước witnessRequired | Bước witnessRequired cần confirmation của witness gắn đúng result hiện hành; kết quả bị supersede thì confirmation cũ hết phủ — witness xác nhận lại trên kết quả mới trước khi ký. |
| `FAT-E024` | error | Ký lite không hợp lệ (vai/chữ ký trùng/thiếu tuyên bố) | Ký lite cần đủ một engineer và một witness, mỗi người tự ký bằng vai của mình kèm tên và tuyên bố statement_version hiện hành; không ký thay vai khác. |
| `FAT-E025` | error | Content hash lệch giữa hai chữ ký hoặc nội dung đổi sau ký | Nội dung phiên (snapshot/baseline/kết quả/punch/witness) đã đổi kể từ chữ ký trước nên hash không khớp — kiểm tra thay đổi rồi ký lại từ đầu trên hash mới, bản cũ supersedes không xóa. |
| `FAT-E026` | error | Phiên đã ký/đóng là bất biến | Phiên signed/closed không ghi kết quả, không witness/deviation/ký thêm được; muốn thay đổi thì tạo phiên delta từ phiên này trên baseline mới. |
| `FAT-E027` | error | Phiên delta không hợp lệ | Delta tạo từ phiên cha completed/signed/closed, gồm bước fail/deferred/punch chưa verified + bước impact thuộc snapshot cha; danh sách rỗng hoặc bước lạ bị chặn. |
| `FAT-E028` | error | Retest punch không hợp lệ | Retest gắn punch vào bước tương ứng trong phiên delta đang chạy; punch verified chỉ khi bước retest có kết quả pass hiện hành làm bằng chứng. |
| `FAT-E029` | error | Capture evidence không hợp lệ | Capture chỉ nhận screenshot PNG thật hoặc trace/bảng tag sinh từ run gắn đúng bước của phiên; kiểm tra kind, run id và bước rồi chụp lại. |
| `FAT-E030` | error | Cổng complete/sign chưa đạt (checklist chi tiết) | Xem từng mục checklist cổng: trạng thái phiên, cây sạch, kết quả bước bắt buộc, punch A, witness — sửa mục đỏ rồi kiểm lại cổng. |
| `FAT-W001` | warning | Procedure dùng fixture/mẫu tổng hợp — chưa đối chiếu mẫu FAT công ty thật | docs/OWNER-INBOX.md/X-009 chưa có mẫu thật: cấu trúc cột/đánh số/tiêu chí có thể khác mẫu công ty; gửi mẫu ẩn danh để chốt mapping. |
| `FAT-W002` | warning | Ký lite không phải chữ ký PKI pháp lý | docs/OWNER-INBOX.md/D-018 chưa chốt PKI/OTP: chữ ký lite chỉ là xác nhận vai + content hash trong VCS, hiển thị kèm tuyên bố, không thay chữ ký pháp lý/OTP doanh nghiệp. |
| `HMI-E001` | error | JSON màn hình/symbol không hợp lệ | Sửa JSON theo schema docs/specs/M4-comms-and-hmi-spec.md/§11.1–§11.2 (id, kích thước, khóa lạ bị từ chối). |
| `HMI-E002` | error | Tag không tồn tại | Kiểm tra tên tag của button/numeric trong tags.yaml (phân biệt hoa/thường). |
| `HMI-E003` | error | Symbol không tồn tại | Kiểm tra tên symbol trong thư viện chuẩn (Phụ lục B) hoặc hmi/symbols/*.json của dự án. |
| `HMI-E004` | error | Biểu thức lỗi (cú pháp/role/equipment) | Sửa biểu thức theo docs/specs/M4-comms-and-hmi-spec.md/§11.3 (tập con: không @EQ.obs, không prev/rose/fell/changed/since); $EQ.role phải gán trong equipment. |
| `HMI-E005` | error | Symbol vi phạm sanitizer | Bỏ phần tử/thuộc tính cấm khỏi SVG (script, foreignObject, style, on*, href ngoài #id, javascript:/data:) — xem docs/specs/M4-comms-and-hmi-spec.md/§11.8. |
| `HMI-E006` | error | Trùng widget id | Mỗi widget id duy nhất trong một màn hình (kể cả widget trong group); đổi id của widget trùng. |
| `HMI-E007` | error | Yêu cầu HMI workspace/symbol/operator log không hợp lệ | Sửa yêu cầu: id a-z0-9_- (≤64, không đường dẫn), title/category không rỗng, SVG ≤512 KB qua sanitizer strict; trùng id phải overwrite kèm etag hiện tại; xóa operator log cần confirm + lý do + mốc xóa. |
| `HMI-E008` | error | Yêu cầu trend/history không hợp lệ | Sửa yêu cầu trend: pen đúng một tag (bool/số tồn tại) hoặc expr, ≤8 pen, windowMs 30.000–86.400.000, trục fixed min<max; truy vấn history tối đa 8 tag, maxPoints 10–5.000, khoảng from≤to; xóa lịch sử cần confirm + lý do + mốc/retention đã cấu hình. |
| `HMI-E009` | error | Yêu cầu faceplate không hợp lệ | Kiểm tra thiết bị/model có template lõi (motor/motor_vfd/valve_onoff/valve_ctrl/analog/pid/group), role MEM hmiStart/hmiStop/hmiAuto/hmiMan/hmiReset/hmiSetpoint đã gán tag M/DB free đúng kiểu trong signals, vai engineer/trainee mới ra lệnh, lệnh nguy hiểm kèm confirm:true. |
| `HMI-EXPORT-001` | error | File import màn hình/symbol vượt giới hạn 2 MB | File màn hình/symbol HMI tối đa 2 MB (docs/specs/M4-comms-and-hmi-spec.md/§11.8); chia nhỏ màn hình hoặc bỏ trường thừa. |
| `HMI-EXPORT-002` | error | File import không phải JSON hợp lệ | File import phải là JSON hợp lệ do designer/API xuất ra; kiểm tra lại nội dung file. |
| `HMI-EXPORT-003` | error | File import không đúng schema màn hình/symbol | Sửa file theo schema docs/specs/M4-comms-and-hmi-spec.md/§11.1–§11.2 (id, kích thước, khóa lạ bị từ chối). |
| `HMI-EXPORT-004` | error | Id trong file import khác id đích | File import phải có cùng id với màn hình/symbol đích; đổi id trong file hoặc chọn đích khác. |
| `HMI-W001` | warning | Widget ngoài khung màn hình | Kéo widget vào trong khung (x ≥ 0, y ≥ 0, x+w ≤ chiều rộng, y+h ≤ chiều cao màn hình). |
| `HMI-W002` | warning | Điều khiển gắn với tag không writable | Tag đích do controller/plant sở hữu nên nút/ô nhập bị vô hiệu; ghi từ HMI chỉ được vào tag free (xem docs/specs/M4-comms-and-hmi-spec.md/§11.6). |
| `INTAKE-E001` | error | Sidecar rung không khả dụng (thiếu binary/nền tảng chưa đóng gói) | Đặt binary rung đúng version vào sidecars/rung cạnh bản phát hành/kit, cấu hình nội bộ server/Electron resources, hoặc env VCS_RUNG_BIN tường minh. VCS không dùng PATH mặc định và không tự tải; phần còn lại của VCS vẫn chạy. |
| `INTAKE-E002` | error | Binary rung sai checksum/kích thước hoặc entry manifest chưa verify | Không thực thi binary lạ. Thay bằng binary release chính thức khớp SHA-256 + kích thước trong sidecars/rung/manifest.json; entry chưa verify phải đo thật rồi mới cập nhật manifest. |
| `INTAKE-E003` | error | rung doctor thất bại hoặc version/model/canonical lệch kỳ vọng | Kiểm tra binary rung đúng version ghim trong manifest (model/canonical version kỳ vọng); nâng version rung là quyết định riêng kèm fixture hồi quy S10. |
| `INTAKE-E004` | error | Manifest sidecar rung không hợp lệ | Sửa sidecars/rung/manifest.json theo schema strict: version, platform/arch, đường dẫn tương đối, kích thước, SHA-256, model/canonical kỳ vọng, nguồn release, license/notice. |
| `INTAKE-E005` | error | Archive hỏng hoặc không phải zip theo nội dung | File không có magic zip, central directory hỏng/cắt ngắn, hoặc cấu trúc zip không nhất quán. Chọn đúng file archive gốc; VCS nhận diện theo nội dung, không theo đuôi .zap21/.zip. |
| `INTAKE-E006` | error | Archive chứa entry không an toàn | Entry traversal/tuyệt đối/ổ Windows/backslash thoát, trùng tên hoặc trùng chuẩn hóa hoa-thường/Unicode, symlink/hardlink/device, hoặc entry mã hóa đều bị từ chối trước khi sidecar chạy. Archive lại từ TIA và kiểm tra nguồn file. |
| `INTAKE-E007` | error | Archive vượt giới hạn intake | File/entry/tổng giải nén khai báo/tỉ lệ nén vượt trần cấu hình (mặc định 1 GiB, 100.000 entry, 4 GiB giải nén, 100:1) — dấu hiệu zip bomb hoặc archive quá lớn cho intake. Kiểm tra file gốc, không nới trần lặng lẽ. |
| `INTAKE-E008` | error | Sidecar rung từ chối file archive | Rung báo file không đọc được/không hỗ trợ (message gốc giữ trong chi tiết). Kiểm tra định dạng/version TIA của archive; exporter Openness vẫn là đường chuẩn dự phòng. |
| `INTAKE-E009` | error | Chạy sidecar rung thất bại (spawn/timeout/hủy/vượt trần output/exit lạ) | Xem chi tiết kèm theo: timeout mặc định 120 s, stdout ≤ 64 MiB, stderr ≤ 1 MiB. Thử lại với file nhỏ hơn hoặc kiểm tra binary/quyền thực thi; VCS không sinh kết quả giả. |
| `INTAKE-E010` | error | JSON stdout của sidecar rung sai schema | Output sidecar là dữ liệu ngoài và phải qua zod schema chặt; trường lạ/thiếu/sai kiểu không vào model. Kiểm tra version rung khớp manifest, ghi lại stdout để đối chiếu. |
| `INTAKE-E011` | error | File gốc thay đổi trong lúc intake hoặc bản sao tạm lệch hash | Hash gốc trước/sau không khớp nên kết quả bị hủy. Đóng chương trình đang sửa file, archive lại rồi inspect lại. |
| `INTAKE-E012` | error | File đầu vào intake không tồn tại/không phải file thường/không đọc được | Kiểm tra đường dẫn file archive; thư mục, symlink tới ngoài phạm vi, FIFO/device không được inspect trực tiếp. |
| `INTAKE-E013` | error | Nền tảng/arch không có entry sidecar rung trong manifest | Đóng gói binary rung cho đúng platform/arch kèm SHA-256 đã verify vào manifest, hoặc chạy intake trên nền tảng đã đóng gói. |
| `INTAKE-E014` | error | Rung báo diagnostic mức error khi đọc archive | Message + mã gốc của rung giữ nguyên trong chi tiết; phần liên quan không được coi là đã đọc. Đối chiếu exporter Openness trước khi kết luận. |
| `INTAKE-E015` | error | Upload archive vượt trần stream intake | File tải lên vượt trần byte riêng của route intake (cấu hình được, mặc định theo giới hạn intake). Kiểm tra đúng file archive gốc; không nới trần lặng lẽ, file tạm đã bị xóa và chưa ghi sổ. |
| `INTAKE-E016` | error | Artifact intake thiếu hoặc hỏng (file gốc/snapshot) | Mục sổ plc-archive trỏ artifact trong .vcs/artifacts/ nhưng file thiếu hoặc hash không khớp. Khôi phục thư mục .vcs/ từ bản sao của máy đã intake, hoặc upload lại archive; mục sổ giữ nguyên để truy vết. |
| `INTAKE-E017` | error | Tag staging xung đột hoặc tags.yaml đã đổi từ preview | Chỉ commit được tag nhóm add đã tick; xung đột tên/địa chỉ/kiểu chờ quyết thủ công và hash tags.yaml đổi giữa preview/commit đều chặn toàn bộ, không ghi file nào. Preview lại rồi chọn lại phần không xung đột. |
| `INTAKE-E018` | error | Diff tư vấn không hợp lệ (snapshot không so được/baseline treo) | Chỉ so hai snapshot cùng đường đọc rung (cùng modelVersion/convention); baseline tư vấn trỏ archive đã xóa hoặc fingerprint/hash lệch ghim cũng bị chặn. Intake lại cả hai bằng cùng version rung, hoặc đặt baseline mới từ archive còn trong sổ. Diff chéo định dạng có false diff đã biết, không kết luận tự động. |
| `INTAKE-I001` | info | Rung báo diagnostic mức info khi đọc archive | Message + mã gốc của rung giữ nguyên trong chi tiết. |
| `INTAKE-W001` | warning | Block know-how-protected là opaque, logic không được đọc | Block protected chỉ hiện tên/kind/number + diagnostic; interface đầy đủ chỉ có qua exporter Openness. Không suy đoán logic/hằng số protected. |
| `INTAKE-W002` | warning | Archive chỉ hiện trạng thái đã lưu (saved-state-only) | File archive giữ các phiên bản cũ của đối tượng; rung chỉ hiện trạng thái đã lưu. Save project trong TIA trước khi archive nếu cần trạng thái mới nhất. |
| `INTAKE-W003` | warning | Binary rung lấy từ env VCS_RUNG_BIN tường minh (override) | Health hiện override để truy vết; binary override vẫn phải khớp SHA-256/kích thước manifest và qua rung doctor. Bỏ env để quay về binary đóng gói. |
| `INTAKE-W004` | warning | Rung báo diagnostic mức warning khi đọc archive | Message + mã gốc của rung giữ nguyên trong chi tiết; đọc kỹ phần không đọc/best-effort trước khi dùng counts/fingerprint. |
| `INTAKE-W005` | warning | Tag intake không ánh xạ được vào tags.yaml (staging bỏ qua) | Tag program-scope/interface, thiếu địa chỉ, kiểu UDT/array/struct hoặc tên không hợp lệ không tự đổi tên/kiểu im lặng. Xem lý do từng tag trong preview staging; cần thì khai tay trong tags.yaml hoặc qua exporter Openness. |
| `INTAKE-W006` | warning | Nhãn evidence-grade tư vấn bị chặn vì độ phủ chưa đủ | Protected/opaque, diagnostic error/warning, pendingEdits, export không full hoặc version rung lệch đều chặn nhãn evidence-grade; lý do từng mục nằm trong báo cáo diff. Nhãn này chỉ là tư vấn theo độ phủ model rung, không thay baseline/chữ ký FAT và không kết luận FAT. |
| `IO-E001` | error | Trùng tag (không phân biệt hoa/thường) | Đổi tên một trong các tag trùng. |
| `IO-E002` | error | Tag trống hoặc quá dài | Đặt tên tag khác rỗng, ≤ 128 ký tự, bắt đầu bằng chữ hoặc _. |
| `IO-E003` | error | Thiếu signalType và không suy ra được từ địa chỉ | Ghi signalType (DI/DO/AI/AO) hoặc dùng địa chỉ I/Q để suy kind. |
| `IO-E010` | error | Địa chỉ không hợp lệ | Sửa địa chỉ theo dạng %I0.0 / %IW64 / DB1.DBX0.0 (xem M2 §8.5). |
| `IO-E011` | error | Trùng/chồng địa chỉ trong cùng controller | Đổi địa chỉ của một trong hai tín hiệu chồng lấn. |
| `IO-E012` | error | Hướng sai (DI/AI ở vùng Q, DO/AO ở vùng I) | DI/AI phải ở area I; DO/AO phải ở area Q. |
| `IO-E013` | error | Kiểu dữ liệu không khớp độ rộng địa chỉ | DI/DO cần địa chỉ bit; AI/AO cần Word/DWord. |
| `IO-I001` | info | Dòng bị bỏ qua (dòng trống/tiêu đề phụ) | Dòng trống trong vùng dữ liệu được bỏ qua. |
| `IO-W001` | warning | Tín hiệu analog thiếu engMin/engMax | Ghi Range Lo/Hi cho tín hiệu AI/AO. |
| `IO-W002` | warning | Tên tag có ký tự không chuẩn | Dùng tên đã làm sạch trong báo cáo import. |
| `IO-W003` | warning | Địa chỉ Word/DWord ở offset lẻ | Word cần byte chẵn; DWord cần byte chia hết cho 4. |
| `IO-W010` | warning | Địa chỉ nằm ngoài vùng khai báo của controller | Kiểm tra vùng địa chỉ của controller (mặc định I/Q 1024 byte). |
| `IO-W020` | warning | Controller chưa khai báo trong vcs.project.yaml | Khai báo controller trong vcs.project.yaml. |
| `IO-W030` | warning | Có tiền tố peripheral (P/:P) | Địa chỉ peripheral đã được strip về dạng chuẩn; M1 chưa mô phỏng khác biệt. |
| `IO-W040` | warning | engMin ≥ engMax hoặc giá trị không phải số | Kiểm tra Range Lo/Hi: phải là số và Lo < Hi (trừ range đảo có chủ đích). |
| `JOB-E001` | error | Job không tồn tại hoặc không ở trạng thái cho phép thao tác | Làm mới danh sách job (GET /api/v1/jobs) và kiểm tra trạng thái; chỉ job queued/running mới hủy được. |
| `JOB-E002` | error | Job bị ngắt do server khởi động lại | Job đang chạy khi server dừng nên bị đánh dấu error, không tự chạy lại. Kiểm tra log artifact rồi chạy lại job nếu cần. |
| `JOB-E003` | error | Job chạy thất bại | Xem log đầy đủ của job (log artifact) để biết nguyên nhân gốc; sửa đầu vào rồi chạy lại. |
| `LAD-S001` | error | Schema/cấu trúc LAD không hợp lệ | Kiểm tra JSON theo M1 §5.1: rung/parallel không rỗng, key đúng tên, FC/OB không có VAR (static). |
| `LAD-T001` | error | Tên chưa khai báo | Khai báo tag/biến/DB trước khi dùng, kiểm tra chính tả. |
| `LAD-T002` | error | Kiểu không khớp | Đổi kiểu operand hoặc giá trị cho khớp; thu hẹp phải dùng box CONVERT. |
| `LAD-T003` | error | Toán tử không áp dụng cho kiểu | Phép số học chỉ dùng cho số; so sánh không dùng cho Bool/struct. |
| `LAD-T004` | error | Lỗi gọi box | Kiểm tra instance, tên và kiểu input/output của box theo bảng chữ ký (STATE §21). |
| `LAD-T005` | error | Truy cập member/index sai | Kiểm tra tên field; field ẩn (hidden) không truy cập được. |
| `LAD-T006` | error | Gán không hợp lệ | VAR_INPUT chỉ đọc; không ghi vào VAR_INPUT. |
| `LAD-T009` | error | Trùng tên | Đổi tên một trong các khai báo trùng (biến, network, temp __lad_*). |
| `LAD-U001` | error | Box/kiểu chưa hỗ trợ | Dùng box/kiểu trong phạm vi M1 §5; String và mảng lồng nhau chưa hỗ trợ. |
| `LOOP-E001` | error | Bước loop không hợp lệ (schema/điểm kiểm không khớp scaling/polarity) | Bước kind:loop chỉ trong procedure loopcheck|sat; điểm kiểm AI/AO 0/50/100% kỳ vọng raw+eng phải khớp scaling, DI/DO OFF/ON phải khớp polarity (NC đảo) — sinh lại checklist thay vì sửa tay kỳ vọng. |
| `LOOP-E002` | error | Sinh checklist loopcheck không được (đầu vào tag/equipment) | Cần ít nhất một tag có signal.kind DI/DO/AI/AO và tên tag không trùng; bổ sung signal.kind trong tags hoặc kiểm tra equipment.yaml rồi sinh lại. |
| `LOOP-E003` | error | Kết quả điểm kiểm loop không hợp lệ (giá trị/đơn vị/provenance) | Mỗi điểm kiểm cần giá trị đo hữu hạn đúng đơn vị kỳ vọng và provenance manual-entry|live-tag|imported (live-tag cần tham chiếu tag khớp dòng + thời điểm chụp, imported cần tham chiếu nguồn); NaN/inf/sai unit/thiếu điểm bị chặn, hệ thống không kết luận thay. |
| `LOOP-E004` | error | Đánh dấu hàng loạt loop không hợp lệ (tick/xác nhận) | Bulk chỉ áp dụng dòng đã tick và bắt buộc confirm tường minh; danh sách rỗng/trùng bước bị chặn — tick lại đúng dòng rồi xác nhận. |
| `LOOP-E005` | error | Import Excel loopcheck không hợp lệ (mapping/cột/dòng) | Mapping phải khai cột tag; dòng tag không tồn tại/trùng dòng/giá trị tủ-module-kênh-terminal-polarity-scaling sai được liệt kê từng dòng trong preview, commit bị chặn tới khi sửa mapping/tệp. |
| `LOOP-E006` | error | Cấu hình dung sai fat/loopcheck.yaml không hợp lệ | Sửa fat/loopcheck.yaml theo schema strict: tolerance.defaultPctSpan/bySignalKind/byEquipment/byStep là % span trong (0,100]; config sai bị chặn dùng, VCS không lặng lẽ quay về mặc định 1%. |
| `LOOP-E007` | error | Không đủ quyền vai cho loopcheck | Engineer sinh/import/ghi kết quả/đóng gói; witness xem/xác nhận chứng kiến/tạo punch không ghi kết quả; instructor xem; trainee 403. Kiểm tra vai của token hiện tại. |
| `LOOP-W001` | warning | Dòng loop thiếu tủ/module/kênh/terminal | Trường vị trí để trống tường minh, không bịa; bổ sung bằng import Excel loopcheck (cột tủ/module/kênh/terminal) hoặc sửa procedure rồi sinh phiên mới. |
| `LOOP-W002` | warning | Dòng loop UNBOUND: AI/AO thiếu scaling | Không tính được kỳ vọng raw/eng 0/50/100% nên dòng không kết luận pass được; bổ sung signal.scaling cho tag rồi sinh lại, hoặc ghi na kèm lý do trong phiên. |
| `LOOP-W003` | warning | Dòng DI/DO thiếu polarity — kỳ vọng tính theo NO (giả định lộ rõ) | Xác nhận polarity NO/NC của tín hiệu hiện trường; NC đảo kỳ vọng PLC so kích thích. Bổ sung signal.polarity hoặc import cột polarity rồi sinh lại trước khi nghiệm thu. |
| `LOOP-W004` | warning | Trùng địa chỉ tín hiệu — dòng loop không chắc | Nhiều tag cùng controller+address: kiểm tra I/O list địa chỉ nào đúng; VCS giữ mọi dòng kèm cảnh báo, không tự chọn tag thắng. |
| `LOOP-W005` | warning | Tag không có signal.kind — không sinh dòng loop | Gán signal.kind DI/DO/AI/AO cho tag trong tags nếu đây là tín hiệu hiện trường cần loop-check; tag nội bộ M/DB không sinh dòng. |
| `LOOP-W006` | warning | Dòng loop thiếu/không khớp equipment | Gán equipment cho tag hoặc khai thiết bị trong plant/equipment.yaml (signals role→tag); dòng vẫn sinh với equipment trống tường minh. |
| `LOOP-W007` | warning | Id bước loop đã làm sạch/trùng sau làm sạch | Tên tag chứa ký tự ngoài id bước hoặc hai tag cho cùng id sau làm sạch: id bước được hậu tố tất định, tên tag gốc giữ nguyên trong trường loop.tag. |
| `MUT-E001` | error | Tham số mutation không hợp lệ (mẫu/seed/toán tử/set/worker/timeout) | sample 1–1000, seed nguyên không âm, operators thuộc 7 toán tử M-NEG/M-ANDOR/M-DEL/M-CONST/M-EDGE/M-NC/M-ORD, setId có trong verify/sets.yaml và resolve ra test, workers 1–16, timeoutMs 1000–600000 — sửa cấu hình rồi chạy lại. |
| `MUT-E002` | error | Không liệt kê được mutant (thiếu SCL SoftPlc/mutant) | Mutation chỉ áp dụng SCL của controller builtin siemens; dự án không có file .scl hoặc không sinh mutant nào theo toán tử đã chọn. Controller external không mutate được (hiện rõ trong danh sách controller). |
| `MUT-E003` | error | Baseline gốc không 100% PASS — không chạy mutant | Suite gốc (chưa mutant, cùng set) phải PASS toàn bộ mới đo mutation được; sửa test/logic cho baseline xanh rồi chạy lại, VCS không tính score trên nền đỏ. |
| `MUT-E004` | error | Chạy mutation thất bại (worker/lane/store) | Xem chi tiết kèm theo: lane cpu đang bận thì chờ/hủy job khác, worker lỗi/timeout ghi error từng mutant, store hỏng thì khôi phục .vcs/ — không sinh score giả khi lượt chạy hỏng. |
| `MUT-E005` | error | Phân loại mutant không hợp lệ | Chỉ phân loại mutant alive của run mutation đã đóng, kind equivalent/missing-test/missing-binding/accepted-risk kèm lý do; killed/invalid/error không phân loại được. Bản mới supersedes bản cũ, không sửa số gốc. |
| `MUT-E006` | error | Không tìm thấy run/mutant mutation | Kiểm tra run id kind=mutation và mutant id trong run đó của dự án đang mở (phân biệt hoa/thường). |
| `MUT-E007` | error | Không đủ quyền vai cho mutation | Engineer chạy/hủy/phân loại/đóng gói; witness/instructor xem; trainee 403. Kiểm tra vai của token hiện tại. |
| `MUT-W001` | warning | Controller external không mutate được | Chỉ SCL SoftPlc (builtin siemens) sinh mutant; controller external/PLC thật hiện mutatable=false kèm lý do và không vào pool mutant — score chỉ nói về logic SoftPlc. |
| `MUT-W002` | warning | Chạy mutation lúc cây định nghĩa dirty/chưa baseline | Run không gắn baseline_id và ghi rõ selection.baseline; tạo baseline (gate xanh) rồi chạy lại nếu cần bằng chứng gắn baseline khóa. |
| `MUT-W003` | warning | Mutant error/timeout vào mẫu số score | Mutant error (worker exit lạ/timeout sau thử lại) không tính killed và vẫn nằm trong mẫu số thô + đã phân loại; xem lý do từng mutant, tăng timeoutMs hoặc sửa môi trường worker rồi chạy lại. |
| `MUT-W004` | warning | Score mutation dưới ngưỡng gate mutation.minScore | Score đã phân loại của run mutation done gần nhất dưới mutation.minScore trong verify/verify.yaml (hoặc chưa có run/mẫu số 0); thêm test giết mutant sống, phân loại equivalent có lý do, hoặc hạ ngưỡng tường minh trong verify.yaml. |
| `PCK-E001` | error | pack.yaml/packs.lock.yaml không hợp lệ (schema strict) | Sửa pack.yaml theo schema: id a-z0-9-, version semver x.y.z, title vi/en, provides ít nhất một loại glob tương đối, checksums {algorithm: sha256, file: SHA256SUMS}; khóa lạ là lỗi (kiểm chính tả trường). packs.lock.yaml hỏng cũng mã này — không sửa tay hash, bật lại pack để ghi lock đúng. Xem docs/plans/P6.5.1.md Q1/Q2. |
| `PCK-E002` | error | Nội dung pack không khớp provides khai báo | Mọi glob provides phải khớp ít nhất một file thật và mọi file nội dung phải thuộc ít nhất một glob (trừ pack.yaml/SHA256SUMS/README.md/CHANGELOG.md/LICENSE ở gốc). Thêm glob đúng loại hoặc bỏ file lạ khỏi pack. |
| `PCK-E003` | error | Checksum pack lệch/thiếu/thừa (SHA256SUMS) | SHA256SUMS bắt buộc liệt kê mọi file trừ chính nó, dạng "<sha256>  <đường tương đối>". Lệch nghĩa file đã bị sửa sau khi đóng gói — đóng gói lại từ nguồn tin cậy, không sửa SHA256SUMS cho khớp file lạ. Chưa PKI nên sửa đồng bộ cả file+SHA256SUMS+lock thì hash vẫn khớp (OQ-662). |
| `PCK-E004` | error | File không được phép trong data pack (executable/đuôi lạ) | Chỉ data pack YAML/JSON/SVG/PNG/JPEG/WebP/GIF/GLB/MD/TXT/CSV. Mã thực thi (.exe/.dll/.sh/.js/.ts/.ps1/.bat/.node/.wasm…) và file không đuôi bị từ chối — pack mã chỉ là built-in của VCS. |
| `PCK-E005` | error | Nội dung file pack không khớp định dạng khai theo đuôi | Ảnh/GLB kiểm magic bytes (GLB thêm version 2 + length khớp file), YAML/JSON phải parse được, SVG phải qua sanitizer strict (script/handler/external ref/CSS-escape bị từ chối). Đổi đuôi cho khớp nội dung thật hoặc thay file đúng định dạng. |
| `PCK-E006` | error | Tạo pack từ dự án bị từ chối vì nguy cơ rò secret/file cấm | Loại .vcs/.git/fixtures-real/node_modules/*.env*/*secret*/*.pem/*.key và file chứa mẫu token/khóa riêng/mật khẩu khỏi lựa chọn. Lỗi chỉ nêu file + loại mẫu, không in giá trị secret. Kiểm lại file trước khi chia sẻ pack. |
| `PCK-E007` | error | Hash pack lệch ghim packs.lock.yaml | Pack trên đĩa khác bản đã ghim (sửa tay lock, thay file, sửa SHA256SUMS). Pack không được dùng lặng: kiểm nguồn thay đổi, rồi bật lại tường minh để ghi ghim mới kèm audit, hoặc khôi phục đúng bản đã ghim. |
| `PCK-E008` | error | Registry pack xung đột không giải quyết được | Cùng id+version+nguồn nhưng khác hash, hoặc thư mục libraries/packs sai cấu trúc <id>/<version>. Đổi version cho bản khác nội dung hoặc dọn thư mục trùng; VCS không chọn bừa một bản. |
| `PCK-E009` | error | Pack phụ thuộc/yêu cầu version không thỏa | requires.vcs phải thỏa version VCS hiện tại và requires.packs phải có mặt đúng khoảng version trong registry trước khi bật. Cài/bật pack phụ thuộc trước, hoặc dùng bản pack tương thích. |
| `PCK-E010` | error | Thao tác pack không thực thi được/không atomic | Kiểm pack còn tồn tại, preview nâng cấp còn khớp hash bản mới (tráo bản sau preview bị chặn — preview lại), đĩa còn chỗ và không symlink chặn đường ghi. Thao tác lỗi không để lại partial-write: trạng thái cũ giữ nguyên. |
| `PCK-W001` | warning | Pack chưa có chữ ký PKI — hash là mỏ neo duy nhất | Checksum/lock phát hiện sửa lệch một phía nhưng không chứng minh nguồn gốc: ai sửa đồng bộ pack+SHA256SUMS+lock thì vẫn khớp. Chỉ cài pack từ nguồn tin cậy; PKI chờ quyết định D-018 (OQ-662). |
| `PCK-W002` | warning | Trùng id pack giữa các nguồn — chọn theo ưu tiên dự án > workspace > built-in | Bản thắng ưu tiên là bản dùng khi bật; bản thua hiện trạng thái shadowed, không dùng lặng. Muốn dùng bản nguồn thấp hơn: gỡ/đổi tên bản nguồn cao hơn hoặc nâng cấp tường minh. |
| `PCK-W003` | warning | Pack đã ghim trong lock không còn ở nguồn đã ghim | VCS không tự rơi xuống bản nguồn khác (version/hash khác ghim). Khôi phục pack vào đúng nguồn, hoặc bật lại tường minh bản còn lại để cập nhật lock kèm audit, hoặc gỡ khỏi lock. |
| `PID-E001` | error | Tham số PID_SIM không hợp lệ (ParamError, giữ Out cũ) | Kiểm tra Kp/Ti/Td/Tf ≥ 0, SPmin ≤ SPmax, OUTmin ≤ OUTmax, Mode ∈ {0,1,2} và mọi Real hữu hạn; sửa tham số rồi PID chạy tiếp, Reset nếu muốn xóa lịch sử tích phân. |
| `PID-W001` | warning | PID_Compact chạy bằng PID_SIM mô phỏng đơn giản hóa (UNVERIFIED so với hãng) | Khác biệt ghi ở docs/semantics.md/§25: không autotune/lọc/ramp/deadband, layout DB của VCS không khớp byte PID_Compact; PLCSIM/PLC thật dùng PID thật. |
| `PJ-E001` | error | Đường dẫn file ngoài whitelist hoặc thoát gốc dự án | Chỉ thao tác file trong whitelist dự án (tags/, plant/, plc/, tests/, fat/, hmi/, twin/, sequences/, alarms/, training/, io/, comms/, sources/, scenarios/, vcs.project.yaml); không dùng .., đường tuyệt đối, ổ đĩa, symlink thoát gốc hay .vcs/. |
| `PJ-E002` | error | Etag không khớp (file đã đổi từ lần đọc) | Đọc lại file để lấy etag mới, hợp nhất thay đổi rồi ghi lại với If-Match là etag mới (412). |
| `PJ-E003` | error | File vượt giới hạn kích thước | Giới hạn mặc định 5 MB text / 50 MB binary trong io/; chia nhỏ file hoặc đặt file lớn ngoài dự án rồi tham chiếu. |
| `PJ-E004` | error | File/thư mục dự án không tồn tại | Kiểm tra lại đường dẫn tương đối gốc dự án; làm mới danh sách file (GET /api/v1/files). |
| `PJ-E005` | error | Chưa mở dự án nào trong workspace | Mở một dự án trước (POST /api/v1/workspace/projects/:id/open) hoặc serve trực tiếp thư mục dự án; route dự án trả 409 khi chưa mở. |
| `PJ-E006` | error | Id dự án không hợp lệ hoặc thoát khỏi gốc workspace | Id là tên thư mục một cấp (chữ/số/./_/- , không .., không đường tuyệt đối/ổ đĩa); symlink thoát gốc workspace bị từ chối. |
| `PJ-E007` | error | Dự án đã lưu trữ hoặc đang mở nên không thao tác được | Bỏ lưu trữ trước khi mở (POST .../unarchive); dự án đang mở phải đóng trước khi lưu trữ. |
| `PJ-E008` | error | Thao tác workspace không dùng được khi serve một dự án trực tiếp | Serve thư mục workspace (thư mục cha chứa các dự án) để tạo/nhân bản/lưu trữ; serve project chỉ mở đúng dự án đó. |
| `PJ-E009` | error | workspace.yaml không hợp lệ (chỉ mục dự án) | Sửa workspace.yaml theo schema: schemaVersion 1, projects.<id>.{pinned,archived,lastOpenedAt}, lastOpenedProjectId; không xóa auth.tokens. |
| `PJ-E010` | error | Dự án đích đã tồn tại — không ghi đè | Chọn id khác cho dự án tạo/nhân bản; thao tác tạo không bao giờ ghi đè thư mục đã có. |
| `PJ-E011` | error | Dự án đang đóng/chuyển — yêu cầu mới bị từ chối | Chờ chuyển dự án xong rồi thử lại; job/lệnh WS mới không nhận trong lúc đóng để không ghi nhầm dự án. |
| `PJ-E012` | error | Gói dự án zip không hợp lệ hoặc thiếu manifest | Chỉ nhập gói do VCS xuất (có vcs-package.json schemaVersion 1, kind project ở gốc zip và vcs.project.yaml hợp lệ); xuất lại gói từ dự án nguồn rồi nhập lại. |
| `PJ-E013` | error | Nội dung gói dự án lệch manifest (hash/size/danh sách file) | Gói đã bị sửa/hỏng sau khi xuất. Không sửa tay manifest để cho qua; xuất lại gói từ dự án nguồn và kiểm tra kênh truyền file. |
| `PJ-E014` | error | Entry zip nguy hiểm (zip-slip/symlink/hardlink/đường tuyệt đối) | Gói chứa đường dẫn thoát thư mục đích hoặc liên kết file. Từ chối toàn bộ gói; chỉ nhập gói VCS xuất từ nguồn tin cậy. |
| `PJ-E015` | error | Gói dự án vượt giới hạn kích thước/số entry/tỉ lệ nén | Giới hạn: zip ≤512 MB, giải nén ≤2 GB, ≤20000 entry, tỉ lệ nén trần chống zip-bomb. Chia nhỏ dự án hoặc loại artifact lớn rồi xuất lại. |
| `PJ-E016` | error | Zip dùng mã hóa hoặc phương pháp nén không hỗ trợ | Chỉ hỗ trợ entry không mã hóa, nén store/deflate. Xuất lại gói bằng VCS (không đặt mật khẩu zip). |
| `PJ-E017` | error | Xóa cứng dự án không đủ điều kiện | Chỉ engineer xóa được dự án đã lưu trữ, không đang mở, và phải gõ đúng id xác nhận. Lưu trữ dự án trước, đóng dự án, xuất zip dự phòng rồi thử lại. |
| `PJ-E018` | error | Mẫu dự án không tồn tại hoặc không sao chép được | Mẫu hợp lệ: hello-tags, motor-interlock, crusher-sequence (thư mục examples/ cạnh bản cài hoặc VCS_EXAMPLES_DIR). Kiểm tra bản cài rồi tạo lại. |
| `PJ-W001` | warning | Đóng dự án quá trần chờ (job/adapter không dừng) | Job/adapter phớt lờ tín hiệu hủy đã bị đánh dấu lỗi và việc đóng vẫn tiếp tục; kiểm tra log job/adapter rồi mở lại dự án nếu cần. |
| `PJ-W002` | warning | Xuất gói dự án đã loại trừ file bí mật/không được đóng gói | File *.env*, *token*, *secret*, khóa *.pem/*.key, .git/, node_modules/, fixtures-real/ và workspace.yaml không bao giờ vào gói; chuyển bí mật qua kênh riêng nếu cần. |
| `PKG-E001` | error | Đóng gói FAT không hợp lệ (phiên/nguồn) | Kiểm tra session id; gói chỉ đóng từ phiên FAT có snapshot + baseline gắn, evidence đọc được nguyên byte. |
| `PKG-E002` | error | Phiên chưa complete — chỉ đóng gói DRAFT | Bản chính chỉ cho phiên completed|signed|closed. Phiên chưa complete đóng gói DRAFT đóng dấu report/manifest bằng lựa chọn draft tường minh. |
| `PKG-E003` | error | Tệp giống bí mật bị chặn khỏi gói FAT | Tên tệp .env*/token/secret/password/credential/api-key/*.pem/*.key/*.p12/*.pfx/khóa riêng không bao giờ vào gói (hàng rào như baseline P6.3.6); đổi tên evidence hoặc chuyển bí mật qua kênh riêng. |
| `PKG-E004` | error | Gói vượt trần kích thước/số entry khi verify | Zip tải lên vượt trần nén/số entry/tổng giải nén chống zip-bomb; chia nhỏ evidence hoặc kiểm tra lại tệp đã chọn. |
| `PKG-E005` | error | Verify gói FAT lệch (hash/thừa/thiếu/đổi tên/content_hash) | Từng tệp/mục lệch được liệt kê: sha256 không khớp manifest/SHA256SUMS, tệp thừa/thiếu/đổi tên, hoặc content_hash/definition hash/snapshot hash không khớp — gói đã bị sửa sau đóng gói, đóng gói lại từ phiên gốc. |
| `PKG-E006` | error | Gói FAT hỏng (không phải zip/manifest không đọc được) | Tệp không mở được như zip v1, thiếu manifest.json/SHA256SUMS hoặc manifest sai schema — chọn đúng tệp gói .zip do VCS đóng. |
| `PKG-W001` | warning | Gói FAT DRAFT — phiên chưa complete | Gói đóng dấu DRAFT trên report + manifest vì phiên chưa completed|signed|closed; không dùng làm bằng chứng nghiệm thu chính thức. |
| `PL-E001` | error | Model không tồn tại trong registry | Kiểm tra tên model trong cấu hình; model phải được đăng ký trước khi dùng. |
| `PL-E002` | error | Tag không khớp kind của role | Gán tag có signal.kind khớp role (DI/DO/AI/AO). |
| `PL-E003` | error | Thiếu tag bắt buộc cho role | Gán tag cho role bắt buộc, hoặc khai báo role là optional trong model. |
| `PL-E012` | error | Không xác định được dải đo cho role analog | Khai báo engMin/engMax trong params, hoặc scaling trong tag, hoặc unit "%" cho role. |
| `PL-E020` | error | Chu trình link giữa các thiết bị | Bỏ một liên kết link để phá chu trình (thứ tự topo phải không có chu trình). |
| `PL-W001` | warning | Cảnh báo cấu hình plant | Kiểm tra cấu hình plant: gán tag cho role; plcScanMs (nếu có) phải là số nguyên ≥ stepMs. |
| `PL-W010` | warning | Tham chiếu treo sau khi re-import I/O list | Tag đã gán thiết bị bị xóa/đổi tên — cập nhật equipment.yaml. |
| `PL-W020` | warning | Hành vi chưa kiểm chứng | Hành vi này chưa được kiểm chứng với PLC thật; xem docs/semantics.md. |
| `PRC-E001` | error | process.yaml/equipment DSL không hợp lệ (YAML/schema strict) | Sửa theo schema strict: khóa lạ là lỗi (kiểm chính tả trường), alias/anchor/custom tag/trùng khóa bị từ chối, số phải hữu hạn (.nan/.inf không hợp lệ). Xem docs/plans/P6.5.2.md mục 3 + docs/skills/SKILL-process-modeling.md. |
| `PRC-E002` | error | Tham chiếu process treo/trùng hoặc khối ngoài catalog | Kiểm id khối/output/input không trùng, tham chiếu block.output/@EQ.obs/input:name tồn tại, cổng đầu vào đúng tên catalog, type thuộc 23 khối process-kit. Khối mới phải vào engine + catalog có test, không chế trong YAML. |
| `PRC-E003` | error | Tham số khối/model không hợp lệ (thiếu/thừa/kiểu/range) | Params lạ là lỗi; kiểm kiểu + range từng khối (tau/delay > 0, lo <= hi, on > off, ratio/effectiveness 0..1, bảng Lookup1D x tăng nghiêm ngặt). $param phải khai ở params toàn cục; duration dạng 500ms/4s/2m. |
| `PRC-E004` | error | Biểu thức process/DSL không biên dịch được hoặc không thuần | Expr/DSL chỉ dùng @vcs/expr thuần: biến đã khai (cổng/params/state/role/fault), cấm hàm history prev/rose/fell/changed/since trong đồ thị (đánh giá hai pha) và hàm lạ. Chia cho 0 cho 0 theo ngữ nghĩa SCL của expr — muốn chặn thì kiểm mẫu số trong biểu thức. |
| `PRC-E005` | error | Giá trị process không hữu hạn khi chạy (NaN/Infinity/overflow) | Run dừng tại khối/bước nêu trong thông báo, không lan giá trị hỏng. Kiểm hệ số khuếch đại vòng phản hồi, PowerLaw với flow lớn, Product/Expr tràn số, đầu vào ngoài quá lớn. |
| `PRC-E006` | error | Vượt trần process chống DoS (khối/bước/thời gian/bảng) | Trần: 500 khối, 100.000 bước, công việc chạy (khối + biểu thức) 5.000.000, tổng ký tự biểu thức 100.000, series 200.000 điểm, Lookup1D 1.000 điểm, StateMachine 64 trạng thái, YAML 1 MiB; golden DSL cùng trần công việc 5.000.000. Giảm duration/tăng stepMs/chia đồ thị; vượt trần không bị cắt cụt lặng. |
| `PRC-E007` | error | Golden equipment DSL lệch timeline hoặc hash | Timeline chạy thật khác expect hoặc hash canonical không khớp (sửa tay model/expect mà không cập nhật hash). Tính tay lại kỳ vọng hoặc sửa model rồi đóng gói lại kèm hash mới; không sửa expect cho xanh không lý do. |
| `PRC-E008` | error | Equipment Model DSL sai ngữ nghĩa (role/state/observable/gán kiểu) | Role DI/AI bắt buộc output expr, role đầu vào cấm output; tên role/param/state/observable/fault không trùng và không đè biến hệ thống; set chỉ gán state đã khai đúng kiểu; preset chỉ trỏ fault đã khai. |
| `PRC-E009` | error | Pack chứa equipment DSL thiếu golden — chặn cài/bật | Mỗi equipment-models/*.yaml kind equipmentModelDsl phải kèm golden timeline + hash và validator chạy đạt khi cài/bật/nâng cấp pack. Bổ sung golden tính tay/đối chiếu độc lập rồi đóng gói lại. |
| `PRC-E010` | error | Vòng đại số trong đồ thị process | Chu trình chỉ gồm khối không trạng thái không giải được tất định. Chèn khối trạng thái có ý nghĩa vật lý vào vòng (FirstOrderLag/DeadTime/Integrator/MassBalance…) hoặc cắt vòng bằng đầu vào ngoài. |
| `PRC-E011` | error | Đơn vị process thiếu hoặc lệch | outputs[].unit bắt buộc; hai đầu vào Sum/Mixer/Switch/TemperatureMix/HeatExchanger phải cùng đơn vị khi biết; đơn vị khai phải khớp đơn vị suy được. Engine không đổi đơn vị lặng và Gain giữ nguyên đơn vị — đổi đơn vị bằng Expr/Product/Lookup1D hệ số tường minh + khai unit đích ở khối đó (mbar/bar, t/h/kg/s); MassBalance suy khối lượng từ inflow t/h→t, kg/h→kg. |
| `PRC-W001` | warning | Mô hình quá trình chưa modelApproved — không dùng FAT/training official | Kết quả step-test/golden chỉ tham khảo/practice cho tới khi kỹ sư quá trình duyệt mô hình + dải hiệu chỉnh. Không ghi kết quả process vào bằng chứng FAT hay chấm huấn luyện chính thức. |
| `PRC-W002` | warning | Đầu vào ngoài @EQ.obs cần cấp giá trị khi chạy, đơn vị chưa kiểm tĩnh | Validate tĩnh không có giá trị/đơn vị observable thiết bị; cấp giá trị qua step-test/API/CLI --input và đối chiếu đơn vị bằng review. Chạy thiếu giá trị là lỗi, không mặc định 0 lặng. |
| `PRC-W003` | warning | MassBalance chạm kẹp capacity/0 — khối lượng thừa/thiếu bị cắt | Mức chạm trần/sàn nên phần dòng vượt bị cắt khỏi mô hình. Kiểm capacity/dòng vào-ra; nếu tràn thật là hiện tượng cần mô hình, thêm khối/đầu ra tràn tường minh thay vì để kẹp lặng. |
| `PRJ-E001` | error | Thiếu file bắt buộc | Tạo vcs.project.yaml ở thư mục gốc của dự án. |
| `PRJ-E002` | error | Cú pháp YAML sai | Sửa cú pháp YAML tại dòng/cột đã báo (chú ý thụt đầu dòng bằng khoảng trắng, không dùng tab). |
| `PRJ-E003` | error | Vi phạm schema | Sửa giá trị theo schema tại vị trí đã báo. |
| `PRJ-E004` | error | Trùng tên tag (không phân biệt hoa/thường) | Đổi tên một trong hai tag trùng. |
| `PRJ-E005` | error | Controller không tồn tại | Khai báo controller trong vcs.project.yaml, hoặc sửa trường controller của tag. |
| `PRJ-E006` | error | schemaVersion không hỗ trợ | Chạy migrate (migrateProject) hoặc sửa schemaVersion về 1. |
| `PRJ-E007` | error | stepMs/plcScanMs không hợp lệ | stepMs là số nguyên ≥ 1; plcScanMs là số nguyên ≥ stepMs. |
| `PRJ-E010` | error | signal.kind không khớp area | DI/AI phải ở area I; DO/AO phải ở area Q. |
| `PRJ-E011` | error | scaling chỉ hợp lệ với AI/AO | Bỏ scaling, hoặc đổi signal.kind thành AI/AO. |
| `PRJ-E012` | error | Khoảng scaling suy biến | rawMin phải khác rawMax và engMin phải khác engMax. |
| `PRJ-E013` | error | signal.kind không khớp kiểu dữ liệu | DI/DO phải là Bool; AI/AO phải là kiểu số. |
| `PRJ-E014` | error | Giá trị khởi tạo không đúng kiểu/khoảng | Bool nhận boolean; kiểu số nhận number trong khoảng của kiểu đó. |
| `PRJ-W001` | warning | Khóa lạ trong YAML | Kiểm tra chính tả khóa; khóa lạ bị bỏ qua. |
| `PRJ-W002` | warning | Không có tags.yaml | Tạo file tags (mặc định tags/tags.yaml) hoặc chấp nhận dự án không có tag. |
| `PSA-E003` | error | Tag I/Q vượt khỏi ảnh I/O | Địa chỉ tuyệt đối của tag nằm ngoài inputBytes/outputBytes đã khai báo (hoặc ngoài kích thước vùng nhớ PLCSIM báo qua io.layout); tăng inputBytes/outputBytes hoặc sửa địa chỉ tag. |
| `PSA-I010` | info | Đã tải lại tag list sau download | Adapter nhận event tagListUpdated hoặc trạng thái Stop→Run nên đã gọi tags.update và xóa cache introspection. |
| `PSA-W010` | warning | Tag M/DB không có trong tag list của PLCSIM | Tag M/DB không tồn tại trong tag list của instance; tag đọc/ghi qua symbolic sẽ báo quality bad. Kiểm tra tên tag hoặc tải lại chương trình rồi gọi tags.update. |
| `PSA-W030` | warning | Trôi thời gian ở chế độ scaled | Chênh lệch giữa virtualTime của PLCSIM và simTime vượt 200 ms; kiểm tra tải CPU hoặc giảm hệ số scale. |
| `PSA-W031` | warning | Chu kỳ PLC vượt quá plcScanMs ở chế độ lockstep | virtualTime tăng nhiều hơn plcScanMs trong một chu kỳ (chương trình nặng hơn chu kỳ ghi đè); adapter không tự bù — xem thống kê kèm theo. |
| `PUN-E001` | error | Cấu hình punch fat/punch.yaml không hợp lệ | Sửa fat/punch.yaml theo schema strict (severity A|B|C, nhãn/thứ tự duy nhất); config sai bị chặn dùng, VCS không lặng lẽ quay về mặc định. |
| `PUN-E002` | error | Chuyển trạng thái punch không hợp lệ | FSM open→in-progress→fixed→verified→closed; waived chỉ từ open/in-progress/fixed. Đi đúng thứ tự hoặc ghi lý do ở comment. |
| `PUN-E003` | error | Waiver punch không hợp lệ (lý do/vai/hạn) | Waived bắt buộc lý do, vai engineer và hạn tương lai; witness/instructor không waiver. |
| `PUN-E004` | error | Punch không tìm thấy hoặc tham số punch không hợp lệ | Kiểm tra punch id, title không rỗng, severity thuộc cấu hình hiện hành, due là ngày hợp lệ. |
| `PUN-E005` | error | Không đủ quyền thao tác punch theo vai | Engineer quản punch; witness tạo punch + bình luận; instructor chỉ xem; trainee 403. |
| `PUN-E006` | error | Evidence/comment punch không hợp lệ | Comment không rỗng; evidence trong trần kích thước/mime cho phép như evidence FAT. |
| `PUN-W001` | warning | Waiver punch đã hết hạn | Waiver hết hạn không tự đổi trạng thái: engineer gia hạn waiver mới có lý do hoặc đưa punch về luồng sửa/retest. |
| `REC-E001` | error | Trạng thái ghi không hợp lệ (đã đang ghi hoặc chưa ghi) | Dừng bản ghi hiện tại trước khi bắt đầu bản mới, hoặc bắt đầu ghi trước khi dừng. |
| `REC-E002` | error | Không tìm thấy bản ghi | Kiểm tra id bản ghi trong danh sách recordings của dự án đang mở. |
| `REC-E003` | error | Artifact/file recording hỏng hoặc sai định dạng | File phải là JSON-lines gzip (header/sự kiện/footer) do VCS ghi; kiểm tra file có bị cắt/sửa tay không. |
| `REC-E004` | error | Replay tất định cho hash trace khác bản ghi | SoftPlc/lockstep phải trùng hash: kiểm tra project/seed/stepMs có đổi sau khi ghi không và báo lỗi kèm hai hash. |
| `REC-E005` | error | Recording không khớp dự án hiện tại (projectHash/stepMs/seed) | Replay trên đúng dự án và cấu hình lúc ghi, hoặc ghi lại bản mới. |
| `REC-E006` | error | Áp dụng sự kiện journal khi replay thất bại | Kiểm tra sự kiện nêu trong thông báo (tag/thiết bị/controller có còn tồn tại không). |
| `REC-E007` | error | Recording không chuyển thành test được (reset/restore hoặc fault.clear nhập nhằng) | Recording chứa reset/snapshot.restore không có DSL tương đương, hoặc fault.clear không rõ thiết bị: chọn thiết bị trong wizard hoặc ghi lại đoạn không có reset/restore. |
| `REC-W001` | warning | Controller ngoài không tất định: replay chỉ best-effort | Hash replay không được khẳng định trùng; dùng SoftPlc/lockstep khi cần bằng chứng tất định. |
| `REC-W002` | warning | TraceStore chạm trần bộ nhớ, mẫu cũ nhất đã bị cắt | Tăng trần trace hoặc thu hẹp tag đăng ký; phần bị cắt không khôi phục được từ RAM. |
| `REC-W003` | warning | Hash replay best-effort khác bản ghi (không khẳng định trùng) | Controller ngoài không tất định nên lệch hash là dự kiến; không dùng làm bằng chứng FAT tất định. |
| `REC-W004` | warning | Còn lệnh đầu vào đang chờ khi dừng ghi (chưa áp dụng, không vào journal) | Chạy thêm một bước hoặc áp dụng lệnh chờ trước khi dừng ghi nếu muốn lệnh đó nằm trong bản ghi. |
| `REC-W005` | warning | Trace recording bị cắt trần điểm (droppedTotal > 0) | Trace thiếu điểm sau mốc cắt: scrub/state ở đoạn sau không đầy đủ; ghi ngắn hơn hoặc giảm tag đổi nhanh. |
| `REC-W006` | warning | Sự kiện journal không có DSL tương đương đã bị bỏ kèm cảnh báo (timeScale/lệch lịch) | timeScale không đổi ngữ nghĩa test (chạy max) nên bị bỏ; lịch preset chèn wait có thể lệch mốc sự kiện sau — kiểm preview trước khi lưu. |
| `REC-W007` | warning | Test sinh từ recording có thể lệch trạng thái đầu (isolation baseline/best-effort) | Recording bắt đầu giữa trạng thái: isolation baseline của test có thể khác snapshot gốc; preview chạy thật là cổng quyết định, expectation best-effort không tick mặc định. |
| `REF-E001` | error | Tham chiếu treo trong reference graph | Khai báo entity đích (tag/equipment/controller/screen/test) hoặc sửa tham chiếu tại file:dòng đã báo. |
| `REF-E002` | error | Rename tag thuộc nguồn I/O list bị chặn | Đổi tên trong I/O list rồi import lại, hoặc xác nhận tường minh confirmIoSource để rename tại chỗ và ghi nhận lệch nguồn. |
| `REF-E003` | error | Tên mới khi rename không hợp lệ, đã tồn tại hoặc entity có định nghĩa trùng | Chọn tên đúng quy ước của loại entity và chưa được dùng; xóa/đổi tên định nghĩa trùng trước khi rename. |
| `REF-E004` | error | Không tìm thấy entity trong reference graph | Kiểm tra lại kind/id; xem danh sách entity ở GET /api/v1/data/refs. |
| `REF-E005` | error | Undo rename không khả dụng hoặc xung đột | Undo chỉ trong phiên và chỉ khi file còn nguyên trạng thái sau rename; đọc lại file, hợp nhất thay đổi rồi sửa tay nếu cần. |
| `REF-E006` | error | Rename chạm file sinh tự động | Rename ở nguồn (bindings/C&E/template/sequence) rồi sinh lại bằng wizard Sinh test hoặc vcs verify generate; không sửa tay tests/generated/**. |
| `REF-W001` | warning | Symbol PLC không khớp tag/block đã biết (không chắc chắn) | Kiểm tra symbol trong TIA/PLCSIM; nếu là tag thì khai báo trong tags/, nếu là DB/FB thì định nghĩa block trong plc/. |
| `REF-W002` | warning | Vị trí tham chiếu không sửa tự động được khi rename | Viết lại scalar dạng plain/quoted một dòng rồi rename lại, hoặc sửa tay vị trí đã báo sau rename. |
| `REF-W003` | warning | Graph bỏ qua định nghĩa trùng hoặc file không parse được | Xóa/đổi tên định nghĩa trùng, hoặc sửa cú pháp YAML/JSON của file đã báo. |
| `REF-W004` | warning | Rename tag có địa chỉ/nguồn I/O list — nguy cơ lệch nguồn ngoài | Cập nhật I/O list/SCADA/tài liệu ngoài nếu tên tag là hợp đồng giao tiếp. |
| `RPT-E001` | error | Mẫu báo cáo reports/template.yaml không hợp lệ | Mẫu core-reports là cấu hình khai báo strict (logo/số tài liệu/revision/mục bật-tắt/ngôn ngữ vi|en|bilingual/khổ giấy); trường lạ, script hoặc HTML tùy ý bị chặn — sửa theo vị trí đã báo, VCS không lặng lẽ quay về mặc định. |
| `RPT-E002` | error | Loại báo cáo/nguồn không hợp lệ hoặc không tìm thấy | kind fat cần sourceId là phiên FAT, kind run cần sourceId là run; kiểm tra id nguồn và loại báo cáo đã chọn. |
| `RPT-E003` | error | Sinh báo cáo thất bại (dữ liệu/evidence thiếu hoặc hỏng) | Evidence/baseline/snapshot thiếu hoặc hash lệch được nêu rõ trong thông báo; khôi phục dữ liệu gốc rồi sinh lại, báo cáo không điền số giả thay chỗ thiếu. |
| `RPT-E004` | error | PDF không sinh được: môi trường không có Chromium headless | VCS không sinh PDF giả. Tải bản HTML tự chứa rồi mở trình duyệt, Ctrl+P → Save as PDF; hoặc cài Chromium và đặt VCS_CHROMIUM_PATH trỏ tới binary. |
| `RPT-E005` | error | Không đủ quyền vai cho báo cáo/gói FAT | Engineer sinh báo cáo/đóng gói/verify; witness xem/tải/verify; instructor xem/tải; trainee 403. Kiểm tra vai của token hiện tại. |
| `RPT-W001` | warning | Loại báo cáo chưa có dữ liệu — phase mở | SAT/loop-check/equivalence/calibration/training chưa có dữ liệu-phase tương ứng nên VCS hiện chưa có tường minh, không sinh báo cáo rỗng giả. |
| `RPT-W002` | warning | Evidence vượt trần nhúng data-URI trong HTML | Evidence lớn không nhúng vào HTML tự chứa; báo cáo liên kết tên tệp + artifact id kèm ghi chú, bản nguyên byte nằm trong gói FAT evidence/. |
| `RUN-E001` | error | Không tìm thấy snapshot | Kiểm tra id snapshot trong .vcs/snapshots/index.json của dự án đang mở. |
| `RUN-E002` | error | Snapshot bị khóa bởi controller ngoài không hỗ trợ snapshot | capabilities.snapshot=false (vd PLCSIM/S7/OPC UA): trạng thái PLC ngoài không khôi phục được nên VCS chặn tạo/khôi phục thay vì snapshot một phần. Dùng SoftPlc/lockstep có snapshot, hoặc ghi recording best-effort. |
| `RUN-E003` | error | Index snapshot hỏng hoặc sai schema | Kiểm tra .vcs/snapshots/index.json (JSON schema vcs-snapshot-index v1); artifact gzip còn trong .vcs/artifacts, xóa index hỏng để bắt đầu lại sẽ mất danh mục tên. |
| `RUN-E004` | error | Artifact snapshot hỏng, sai định dạng hoặc không tương thích | Artifact phải là gzip JSON snapshot do VCS ghi cho cùng tập component/tag; kiểm tra hash content-addressed và project có đổi cấu trúc sau khi chụp không. |
| `RUN-E005` | error | Thao tác controller/snapshot không khả dụng ở trạng thái hiện tại | Tạm dừng mô phỏng trước khi chụp/khôi phục snapshot hoặc reset controller; lệnh CPU chỉ áp dụng cho controller hỗ trợ (SoftPlc/PLCSIM). |
| `RUN-W001` | warning | Source series CSV chưa được engine hỗ trợ | Spec §8.2 liệt kê series CSV nhưng SourceSpec/engine hiện chỉ có manual/const/ramp/sine/link; dùng ramp/sine/link hoặc ghi recording — VCS không giả lập series im lặng. |
| `RUN-W002` | warning | Reset/restore làm mất lịch lỗi đang chờ/đang active | Lịch lỗi là trạng thái phiên FaultManager (journal ghi inject/clear khi đang ghi); reset xóa lịch, restore quay về lịch trong snapshot. Tiêm lại lịch cần thiết sau reset. |
| `S7-E010` | error | Tag sym: không hỗ trợ qua S7 classic | S7 classic chỉ đọc/ghi theo địa chỉ tuyệt đối; đổi tag sang địa chỉ tuyệt đối (%I/%Q/%M/DBx.DB...) trong tags.yaml, hoặc chờ P5.7 (SimaticML importer) để dùng tên symbolic. |
| `S7-E011` | error | CPU từ chối kết nối S7 (PUT/GET chưa bật) | Bật PUT/GET trong TIA Portal (CPU → Protection & Security → Connection mechanisms → Permit access with PUT/GET communication from remote partner), kiểm tra rack/slot, và tắt optimized block access cho DB cần đọc/ghi (hoặc dùng DB chuẩn). |
| `S7-W020` | warning | Ghi input I trên CPU thật (không phải PLCSIM) | Ghi I chỉ có nghĩa khi CPU là PLCSIM (writeInputsTo: image); trên CPU thật, chuyển ghi sang DB bằng writeInputsTo: db:<n> trong mapping file, hoặc ghi tag M/DB thay cho I. |
| `SCL-L001` | error | Lỗi từ vựng SCL | Kiểm tra ký tự tại vị trí đã báo; đóng comment (* *) và dấu nháy "...". |
| `SCL-P001` | error | Thiếu ';' cuối statement | Thêm ';' cuối statement tại vị trí đã báo. |
| `SCL-P002` | error | Lỗi cú pháp SCL | Sửa theo "expected ..." tại vị trí đã báo. |
| `SCL-P003` | error | Quá nhiều lỗi cú pháp (tối đa 100) | Sửa 100 lỗi đầu đã báo rồi biên dịch lại. |
| `SCL-S020` | error | Đệ quy gọi block | FC/FB không được gọi chính nó (trực tiếp hay gián tiếp) — tách thành block khác. |
| `SCL-T001` | error | Tên chưa khai báo | Khai báo biến/kiểu/block trước khi dùng, kiểm tra chính tả. |
| `SCL-T002` | error | Kiểu không khớp | Đổi kiểu biến hoặc giá trị cho khớp; thu hẹp phải dùng hàm chuyển đổi tường minh. |
| `SCL-T003` | error | Toán tử không áp dụng cho kiểu | Phép số học chỉ dùng cho số nguyên/số thực/Time; AND/OR/XOR/NOT dùng cho Bool hoặc Byte/Word/DWord. |
| `SCL-T004` | error | Lỗi gọi block/hàm | Gọi FB cần instance (#fb hoặc "DB"); kiểm tra tên và kiểu tham số trong khai báo block. |
| `SCL-T005` | error | Truy cập member/index sai | Kiểm tra tên field, kiểu index và khoảng chỉ số hằng của mảng. |
| `SCL-T006` | error | Gán không hợp lệ | VAR_INPUT chỉ đọc trong FB/FC; VAR_CONSTANT không được gán. |
| `SCL-T007` | error | EXIT/CONTINUE ngoài vòng lặp | EXIT/CONTINUE chỉ dùng trong FOR/WHILE/REPEAT. |
| `SCL-T008` | error | Biểu thức không hằng | Giá trị khởi tạo, label CASE và init DB phải là hằng (literal, phép tính trên hằng, VAR_CONSTANT). |
| `SCL-T009` | error | Khai báo trùng tên | Đổi tên một trong hai khai báo trong cùng scope. |
| `SCL-T010` | error | Thu hẹp ngầm định | Dùng REAL_TO_INT(...)/TRUNC(...) hoặc hàm X_TO_Y tường minh. |
| `SCL-T011` | error | Định nghĩa kiểu đệ quy | UDT không được chứa chính nó (trực tiếp hay gián tiếp). |
| `SCL-U001` | error | Cấu trúc SCL chưa hỗ trợ | Dùng cấu trúc trong phạm vi M1 (xem M1 §4.2 và Phụ lục A); String không hỗ trợ. |
| `SCL-W001` | warning | Đọc TEMP trước khi ghi | TEMP không khởi tạo trên PLC thật; gán giá trị trước khi đọc. |
| `SEQ-E001` | error | File sequence không hợp lệ (YAML/schema strict) | Sửa sequences/*.yaml theo vị trí đã báo: schemaVersion 1, group ≥2 không trùng, start/stop phủ đúng group mỗi thiết bị một lần, command khớp section, timeout > 0, delay ≥ 0, khóa lạ bị từ chối. |
| `SEQ-E002` | error | Trùng id sequence hoặc id không khớp tên file | Mỗi sequence một id duy nhất và file sequences/<id>.yaml; đổi id hoặc xóa file trùng. |
| `SEQ-E003` | error | Sequence tham chiếu thiết bị không tồn tại | Thiết bị trong group/materialPath/trip.explicit phải có trong plant/equipment.yaml; sửa id hoặc khai báo thiết bị. |
| `SEQ-E004` | error | Biểu thức sequence/bindings nhóm không compile hoặc tham chiếu treo | waitFor/permissive/running/stopped/faultExpr phải là biểu thức @vcs/expr hợp lệ, tag và $EQ.role/@EQ.obs phải tồn tại trong dự án. |
| `SEQ-E005` | error | Bindings nhóm không hợp lệ hoặc tham chiếu treo | tests/bindings.yaml mục groups: khóa phải là sequence id có thật, tag lệnh/E-stop/block/restore phải tồn tại, permissive id phải khớp khai báo trong sequence. |
| `SEQ-E006` | error | Không tìm thấy sequence | Kiểm tra id trong danh sách sequences/*.yaml của dự án đang mở (phân biệt hoa/thường). |
| `SEQ-E007` | error | Lưu/xóa sequence bị chặn (etag lệch hoặc file đã có) | Đọc lại sequence để lấy etag hiện tại rồi lưu/xóa với etag đó; tạo mới dùng etag null và id chưa có file. |
| `SEQ-E008` | error | Test GS sinh ra không qua loader DSL M3 | Xem diagnostic TS-* kèm theo; sửa sequence/bindings nhóm rồi preview lại — test không hợp lệ không được trả như thể dùng được. |
| `SEQ-W001` | warning | Ca GS chưa sinh được test (UNBOUND) | Bổ sung đúng mục còn thiếu trong lý do UNBOUND (lệnh nhóm thật trong tests/bindings.yaml groups, waitFor, faultExpr, topology/materialPath…); generator không suy lệnh nhóm từ lệnh từng máy. |
| `SEQ-W002` | warning | Sequence lệch topology vật liệu hiện tại | materialPath của sequence khác cạnh material trong plant/topology.yaml; cập nhật một trong hai cho khớp dòng vật liệu thật. |
| `SIM-E001` | error | Component lỗi khi chạy | Xem diagnostics của component và sửa logic của nó. |
| `SIM-E002` | error | Component bất đồng bộ trong đường đồng bộ | Chuyển component sang đường async (asyncStep), hoặc viết lại thành đồng bộ. |
| `SIM-E003` | error | Snapshot không tương thích | Snapshot được tạo bởi phiên bản khác; chạy lại từ đầu hoặc migrate snapshot. |
| `SIM-W001` | warning | Không có runtime đăng ký cho controller | Đăng ký runtime/adapter cho controller đó, hoặc đổi mode của controller. |
| `SML-E010` | error | Mạng FlgNet không hợp lệ | Mạng LAD/FBD có cấu trúc không hạ được thành IR: chu trình trong đồ thị pin, pin bắt buộc chưa nối, wire có nhiều nguồn, hoặc instance DB của hộp/call thiếu. Sửa mạng trong TIA (xóa chu trình, nối đủ pin, khai instance DB) rồi export lại. |
| `SML-E020` | error | Trùng tên block trong đợt import | Hai block khác file có cùng tên (không phân biệt hoa/thường); chỉ block đầu tiên được giữ. Đổi tên block trong TIA rồi export lại. |
| `SML-U001` | warning | Ngôn ngữ lập trình chưa hỗ trợ | Chỉ SCL/ST, LAD, FBD (và DB) được hỗ trợ; ST được coi như SCL. Ở symbols mode, symbols (interface) vẫn import được, logic của block để P5.8. Ở logic mode, block bị bỏ theo --on-unsupported. Đổi ngôn ngữ block trong TIA hoặc chờ phiên bản sau. |
| `SML-U002` | warning | Loại block chưa hỗ trợ | Loại block này chưa có trong danh mục (M5 §9.4). Ở symbols mode block bị bỏ qua; ở logic mode block bị bỏ theo --on-unsupported. Ghi open-question nếu cần hỗ trợ loại block này. |
| `SML-U003` | warning | Lệnh chưa hỗ trợ trong logic | Part (hộp/lệnh LAD/FBD) hoặc Call trong mạng FlgNet, hoặc lời gọi trong SCL, chưa có trong bảng lệnh P5.8 (M1 §3 + §5.1 BoxFn + std lib — xem docs/open-questions.md/OQ-445). Với --on-unsupported skip: bỏ block; stub: thay bằng callSys __SML_UNSUPPORTED__ (phát RuntimeFault SYS_UNSUPPORTED mỗi scan, output bool = false, Coil không ghi); fail: dừng import. |
| `SML-U010` | warning | Kiểu dữ liệu chưa hỗ trợ | Kiểu (String/Variant/DTL/…) chưa hỗ trợ ở P5.7 — xem M5 §9.4. Với --on-unsupported skip/stub, DB chuẩn chứa member này bị bỏ cả DB (offset sau member đó không tính được); DB optimized + stub chỉ bỏ member đó; fail dừng import. Ở logic mode, block chứa kiểu này bị bỏ cả block. |
| `SML-W001` | warning | Phần tử/thuộc tính SimaticML không nhận diện được | Importer bỏ qua phần tử đó (không đoán cấu trúc — VF-§6.1/§6.4). Kiểm tra version file (Engineering version) và mẫu thật ở docs/facts/simaticml-v21.md; nếu là phần tử mới của TIA, ghi open-question để bổ sung parser. |
| `SML-W020` | warning | Xung đột tag khi import/merge | Importer không tự sửa xung đột: tag I/O list (hoặc tag manual / tag đã có) được giữ, tag import bị loại và ghi vào Compatibility Report. Đổi tên hoặc địa chỉ ở phía TIA / I/O list rồi import lại. |
| `SRC-E001` | error | File nguồn trong sổ không tồn tại | Khôi phục file tại path đã ghi trong sources/sources.yaml hoặc xóa mục sổ (dữ liệu đã import không tự xóa). |
| `SRC-E002` | error | Hash file nguồn đã đổi giữa preview và commit | Preview lại để xem diff mới rồi commit; không ghi đè bằng diff cũ. |
| `SRC-E003` | error | Sổ nguồn không hợp lệ, trùng id hoặc không tìm thấy nguồn | Sửa sources/sources.yaml theo schema v1; id nguồn là slug duy nhất. |
| `SRC-E004` | error | Header file không khớp profile mapping đã lưu | Mapping lại cột trong wizard rồi lưu profile mới; profile cũ không được dùng lén. |
| `SRC-E005` | error | File nguồn vượt giới hạn 50MB | Chia nhỏ file nguồn hoặc xuất lại phạm vi hẹp hơn rồi thêm lại. |
| `SRC-E006` | error | Loại nguồn hoặc định dạng file không hỗ trợ | Dùng kind io-list/ce-matrix/tia-export/motor-list/instrument-list/scada-tags với file csv/xlsx (tia-export: xml). |
| `SRC-E007` | error | Import bị chặn bởi chẩn đoán lỗi | Sửa các chẩn đoán lỗi trong preview rồi commit lại; chưa file đích nào bị ghi. |
| `SRC-W001` | warning | Giá trị sửa tay được giữ, không ghi đè khi import | Tick tường minh từng giá trị trong preview nếu muốn ghi đè giá trị sửa tay. |
| `SRC-W002` | warning | Định dạng SCADA chưa kiểm chứng với mẫu thật WinCC/Ignition | X-012 chưa có mẫu thật: kiểm mapping từng cột; không coi profile gợi ý là mặc định hãng. |
| `SRC-W003` | warning | Nguồn legacy gợi ý đăng ký chưa có hash quá khứ | Đăng ký một bấm sẽ băm file hiện tại; VCS không bịa hash/lần import trong quá khứ. |
| `SRC-W004` | warning | Nguồn đã stale (hash hiện tại khác lần import gần nhất) | Preview diff/tác động rồi re-import, hoặc giữ nguyên và ghi nhận lệch nguồn. |
| `STO-E001` | error | Migration DB không an toàn (checksum lệch / DB mới hơn code) | Không sửa tay .vcs/vcs.db hay schema_migrations. Nâng cấp VCS lên bản hiểu schema này, hoặc khôi phục DB từ .vcs/backup/ rồi chạy lại; migration là forward-only. |
| `STO-E002` | error | Vi phạm bất biến chỉ-thêm (append-only) | Kết quả FAT/chữ ký/baseline đã khóa/audit/punch history không sửa/xóa được. Tạo bản ghi mới với supersedes_id trỏ bản cũ (hoặc deviation/waiver) thay vì UPDATE/DELETE. |
| `STO-E003` | error | Artifact thiếu hoặc hash không khớp | File trong .vcs/artifacts/ bị thiếu/hỏng/sửa tay. Khôi phục từ gói FAT/gói dự án hoặc chạy lại job sinh artifact; không sửa tay file artifact. |
| `STO-E004` | error | Không mở/ghi được store của dự án | Kiểm tra quyền ghi thư mục .vcs/ của dự án và dung lượng đĩa; đóng tiến trình VCS khác đang giữ DB rồi chạy lại. |
| `STO-W001` | warning | Dự án nằm trên ổ mạng — SQLite/WAL có thể không an toàn | Chuyển dự án về ổ đĩa local của máy chạy server; ổ mạng (vd Z:) có thể làm hỏng WAL/khóa file của SQLite. |
| `TAG-E001` | error | Ghi tag sai kiểu/ngoài khoảng | Ghi giá trị đúng kiểu và trong khoảng của tag. |
| `TAG-E002` | error | Vi phạm quyền sở hữu tag | Chỉ owner của tag mới được ghi; ghi từ bên ngoài phải qua checkWrite + post(). |
| `TAG-E003` | error | Tag không tồn tại | Kiểm tra tên tag trong TagCatalog. |
| `TIA-E010` | error | TIA đang online, không xuất được | Chuyển TIA Portal sang Offline (ngắt kết nối online với PLC/PLCSIM) rồi chạy lại vcs-tia-export; exporter chỉ đọc và không bao giờ xuất khi đang online. |
| `TIA-W010` | warning | Đối tượng bị bỏ qua khi xuất (know-how protected / không xuất được) | Block/UDT/bảng tag bị bỏ qua và ghi vào manifest.json skipped[] kèm lý do nguyên văn; exporter không bao giờ cố vượt bảo vệ know-how. Nếu không phải block protected, gửi log [BIND]/[WARN] kèm manifest để kiểm tra. |
| `TOP-E001` | error | Node/cạnh topology trỏ tới thiết bị hoặc node không tồn tại | Khai báo thiết bị trong plant/equipment.yaml, thêm node cho đầu cạnh, hoặc xóa node/cạnh mồ côi trong plant/topology.yaml. |
| `TOP-E002` | error | Cạnh topology trùng (cùng from/to/kind/viaTag) | Xóa cạnh trùng; cạnh signal song song phải khác viaTag mới phân biệt được. |
| `TOP-E003` | error | Cạnh topology tự nối thiết bị với chính nó | Xóa cạnh tự nối; khóa liên động nội bộ thiết bị khai ở C&E/bindings, không ở topology. |
| `TOP-E004` | error | Node thiết bị hoặc id cạnh topology bị trùng | Mỗi thiết bị một node, mỗi cạnh một id duy nhất trong plant/topology.yaml. |
| `TOP-E005` | error | plant/topology.yaml không parse được hoặc sai schema v1 | Sửa YAML theo schema v1: schemaVersion 1, nodes[].equipment, edges[].id/from/to/kind (material|signal|interlock). |
| `TOP-E006` | error | viaTag của cạnh topology không tồn tại trong tags.yaml | Khai báo tag trong tags.yaml hoặc sửa/xóa viaTag của cạnh. |
| `TOP-W001` | warning | Chu trình dòng vật liệu (material) trong topology | Dòng vật liệu vòng tròn thường là lỗi hướng cạnh — kiểm tra chiều from→to; lưu vẫn được, design review (P6.1.5) sẽ xét tiếp. |
| `TOP-W002` | warning | Thiết bị chưa có node trong topology | Thêm node cho thiết bị vào plant/topology.yaml, hoặc ghi nhận thiết bị ngoài phạm vi topology. |
| `TOP-W003` | warning | Chu trình khóa liên động (interlock) trong topology | Khóa lẫn nhau có thể chủ đích; kiểm tra không khóa chết khi khởi động (design review DR-006 ở P6.1.5). |
| `TRN-E001` | error | Định nghĩa training YAML không hợp lệ (schema strict) | Sửa training/scenarios/*.yaml, training/actions.yaml hoặc training/model.yaml theo schema: khóa lạ là lỗi (kiểm chính tả trường), response bắt buộc trigger+expect+within, sequence expect ≥2 action không lặp, avoid bắt buộc forbid. Xem docs/plans/P6.4.6.md mục 4. |
| `TRN-E002` | error | Tham chiếu training không tồn tại hoặc trùng id/tên | Khai action trong training/actions.yaml trước khi kịch bản tham chiếu, hoặc đổi id rule/kịch bản/tên action trùng. Không chấm lặng theo tên tag. |
| `TRN-E003` | error | Phiên training không tồn tại hoặc đã đóng | Kiểm id phiên; phiên đã finish/aborted là append-only, không ghi thêm sự kiện — tạo phiên mới nếu cần chạy lại. |
| `TRN-E004` | error | Sự kiện training không hợp lệ hoặc không khớp action map | Sự kiện cần simMs nguyên ≥0 và đúng dạng action/alarm/tag, hoặc tagWrite/ackAlarm/faceplate khớp một action đã khai trong training/actions.yaml. |
| `TRN-E005` | error | Mô hình chưa được phê duyệt cho huấn luyện chính thức (modelApproved) | Engineer duyệt training/model.yaml (modelApproved: true kèm approvedBy/approvedAt) trước khi tạo phiên official; phiên practice vẫn chạy được và ghi rõ official=false, không phải bằng chứng chính thức. |
| `TRN-E006` | error | Ghi file training xung đột etag hoặc đường dẫn không an toàn | Nạp lại file để lấy etag hiện tại rồi ghi lại; chỉ ghi trong training/ của dự án, không symlink/traversal/.vcs. Không ghi đè lặng. |
| `TRN-E007` | error | Trainee ghi sự kiện trực tiếp qua API bị từ chối (nguồn sự kiện tin cậy) | Trainee không ghi sự kiện trực tiếp qua API kể cả kind thô tagWrite/ackAlarm/faceplate (khai báo không phải thao tác thật, simMs backdate được); hãy thao tác HMI/faceplate/ack alarm thật, hệ thống tự nối operator log/alarm history/journal. Instructor/engineer ghi hộ/replay vẫn qua API. Xem docs/plans/P6.4.7.md Q1. |
| `TRN-E008` | error | Lệnh instructor không thực thi được trên mô phỏng hiện tại | Kiểm phiên còn running, commandId không trùng payload khác, project có plant/sim hook cho tiêm lỗi/freeze/checkpoint và controller hỗ trợ snapshot; lệnh chưa áp dụng gì khi báo lỗi này. Xem docs/plans/P6.4.7.md Q2. |
| `TRN-E009` | error | Checkpoint/debrief training lệch hash hoặc không xóa được | Verify tính lại điểm/events/hash: lệch nghĩa dữ liệu DB đã bị sửa ngoài đường append-only — giữ nguyên bằng chứng, kiểm backup/audit, không sinh đè lặng. Xóa checkpoint/debrief chỉ engineer kèm lý do. Xem docs/plans/P6.4.7.md Q3. |
| `TS-E001` | error | Tag/equipment/observable không tồn tại | Kiểm tra tên tag/thiết bị/observable; xem gợi ý gần nhất trong thông báo. |
| `TS-E002` | error | Role chưa gán cho thiết bị | Gán tag cho role trong equipment.yaml (ví dụ role 'runCmd' của motor). |
| `TS-E003` | error | Trùng id test | Mỗi id test duy nhất toàn dự án; đổi id của test trùng (xem vị trí liên quan là lần dùng đầu). |
| `TS-E004` | error | `only` trong chế độ CI | Bỏ `only: true` khỏi file test hoặc chạy không có cờ --ci; `only` chỉ dùng khi chạy cục bộ. |
| `TS-E005` | error | Kiểu không khớp trong biểu thức | So sánh bool với số không được phép; kiểm tra kiểu hai phía của toán tử. |
| `TS-E006` | error | Lỗi cú pháp biểu thức/YAML | Sửa biểu thức/YAML tại dòng/cột đã báo (xem EBNF §5.1 và mẫu §3.1). |
| `TS-E010` | error | `set` vào tag do plant sở hữu | Ghi từ test chỉ được vào tag virtual input (owner free). Tag do plant sở hữu: dùng `inject`/`source` để tác động thiết bị thay vì `set`. |
| `TS-E011` | error | `set` vào tag do PLC sở hữu | Tag do PLC sở hữu (DO/AO): dùng `force` để ghi đè từ test, hoặc sửa logic PLC. |
| `TS-E020` | error | Thiếu tham số macro | Truyền đủ tham số của macro (xem `params` trong định nghĩa macro) hoặc khai báo giá trị mặc định trong `defaults`. |
| `TS-E021` | error | Macro đệ quy/quá sâu | Macro không được gọi lại chính nó (trực tiếp hay gián tiếp); độ sâu expand tối đa 8 — tách macro thành các bước nhỏ hơn. |
| `TS-E030` | error | Binding bắt buộc bị thiếu | Bổ sung binding bắt buộc trong tests/bindings.yaml (xem M3 §8); test sinh tự động thiếu binding trở thành UNBOUND thay vì ERROR. |
| `TS-E040` | error | Baseline/checkpoint không dùng được với controller ngoài không tất định | Adapter ngoài không tất định (vd OPC UA/Modbus realtime) không khôi phục được trạng thái PLC nên test dùng isolation baseline hoặc bước checkpoint/restore không chạy (M4 §9, M5 §6.8); đổi isolation sang reset/none và bỏ checkpoint/restore, hoặc chạy test ở chế độ A (controller builtin/tất định). |
| `TS-F001` | error | `wait until` hết thời gian | Tăng `timeout` của `wait until`, hoặc kiểm tra điều kiện chờ có bao giờ đúng không (xem trace). |
| `TS-R001` | error | Vượt `maxSimTimeMs` | Tăng `maxSimTimeMs` trong config, hoặc rút ngắn test (giảm `wait`/timeout). |
| `TS-R002` | error | Vượt `maxWallTimeMs` | Tăng `maxWallTimeMs` trong config, hoặc chạy ở `timeScale max`. |
| `TS-W010` | warning | Thời lượng không chia hết cho stepMs | Chọn thời lượng là bội của stepMs (mặc định 10 ms), ví dụ 500ms thay cho 505ms; giá trị sẽ bị làm tròn lên. |
| `TS-W020` | warning | Requirement không tồn tại trong `requirements.yaml` | Khai báo requirement trong `tests/requirements.yaml` (hoặc `vcs req import`) hay bỏ `requirement` khỏi test. |
| `TS-W030` | warning | Trace bị cắt do vượt giới hạn | Giảm số tag trong `config.trace.tags` hoặc tăng `sampleObservablesMs`; trace đã cắt phần giữa, giữ đầu + cuối. |
| `TS-W031` | warning | Isolation baseline hạ về reset (adapter không snapshot) | Adapter ngoài tất định nhưng không khôi phục được snapshot nên isolation baseline hạ về reset; test vẫn chạy nhưng trạng thái PLC ngoài không quay về baseline — dùng adapter có snapshot (capabilities.snapshot: true) nếu cần baseline. |
| `VER-E001` | error | Version yêu cầu không có adapter / không được hỗ trợ | Đặt tiaVersion thành một version có sẵn trong docs/compat-matrix.md (19 hoặc 21), hoặc thêm adapter cho version mới theo docs/specs/version-framework-spec.md/§9 (thêm hàng matrix + adapter + đo T-002/T-003). |
| `VER-E002` | error | Mismatch version giữa các thành phần | Đổi các thành phần về cùng một version theo docs/compat-matrix.md (vd TIA V21 đi với PLCSIM V8.0; exporter V21 đi với TIA V21); không tự sửa cấu hình cho khớp runtime. |
| `VER-W001` | warning | Version mới hơn version đã biết | Importer thử đọc version-tolerant; kết quả có thể thiếu phần tử mới của version đó. Cập nhật registry (docs/compat-matrix.yaml) + đo T-002/T-003 nhánh version mới khi có thể. |
| `VF-E001` | error | Template/set kịch bản không hợp lệ (YAML/schema) | Sửa file template (scenarios/*.yaml) hoặc verify/sets.yaml theo vị trí đã báo; khóa lạ bị từ chối, không bỏ qua im lặng. |
| `VF-E002` | error | Template dự án shadow id lõi hoặc trùng id template | Id core.<category>.<name> thuộc pack core-scenarios: đổi id bản sao sang tiền tố dự án (vd project.<category>.<name>) và giữ derivedFrom trỏ template gốc. |
| `VF-E003` | error | Placeholder/tham số template không hợp lệ | Placeholder ${...} phải trỏ tham số đã khai (đúng kiểu) hoặc biến builtin của engine (eq/model/signal.<role>/binding...); tham số required phải có giá trị, duration/number phải trong khoảng min/max/enum. |
| `VF-E004` | error | Template không áp dụng được cho thiết bị (UNBOUND) | Thiết bị phải khớp applicability (model/role/fault/preset/where) và có bindings cần thiết trong tests/bindings.yaml; xem lý do UNBOUND kèm theo, không sinh test giả. |
| `VF-E005` | error | Không tìm thấy template kịch bản | Kiểm tra id trong thư viện (pack core-scenarios + scenarios/*.yaml của dự án); id phân biệt hoa/thường và phải đủ dạng <ns>.<category>.<name>. |
| `VF-E006` | error | Sao chép template bị chặn (file đích đã có/etag lệch) | Chọn id đích khác, hoặc ghi đè tường minh bằng etag hiện tại của file scenarios/<id>.yaml sau khi xem diff. |
| `VF-E007` | error | Action nguyên thủy không resolve được qua bindings | Action startEquipment/pressStart/stopEquipment/resetEquipment/blockPermissive cần binding start/stop/reset/permissives tương ứng trong tests/bindings.yaml; bổ sung binding hoặc chọn thiết bị khác. |
| `VF-E008` | error | Test expand từ template không qua loader DSL M3 | Xem diagnostic TS-* kèm theo (biểu thức/thời lượng/bước expand); sửa template hoặc bindings rồi preview lại — test không hợp lệ không được lưu/chạy. |
| `VF-E009` | error | Set kịch bản không hợp lệ hoặc không tìm thấy | Set khai trong verify/sets.yaml (truy vấn tag); kiểm tra id set và cú pháp tagsAny/tagsAll/severity/categories/templates. |
| `VF-E010` | error | Cấu hình verify/manifest sinh test không hợp lệ hoặc token preview lệch | Sửa verify/verify.yaml hoặc tests/generated/manifest.yaml theo vị trí đã báo (schema strict, khóa lạ bị từ chối); token lệch nghĩa trạng thái đã đổi từ lúc preview — preview lại rồi apply. |
| `VF-E011` | error | Trùng id test khác nội dung khi sinh (chặn apply) | Hai test cùng id nhưng chữ ký setup+steps+teardown khác nhau: đổi id/template/thiết bị hoặc xóa test cũ tường minh; VCS không ghi đè im lặng. |
| `VF-E012` | error | Builder không lưu/mở được test (đường dẫn, chỉ-đọc, trùng id, tham chiếu) | Builder chỉ ghi tests/manual/**/*.test.yaml (Q1 P6.3.4); test generated/recorded mở chỉ-đọc — copy sang manual để sửa. Trùng id test toàn dự án bị chặn; kiểm tra tag/thiết bị/fault/binding được tham chiếu. |
| `VF-E013` | error | Tham số hóa test thành template không hợp lệ | Id đích phải dạng project.<category>.<name> (cấm shadow core.*), tham số có kiểu hợp lệ (min/max/enum/default/required), tick ít nhất một lần xuất hiện, bước controller/plcWrite/checkpoint/restore/run macro không biểu diễn được trong template phải gỡ hoặc giữ test thủ công. |
| `VF-E014` | error | Import/persist run không hợp lệ (results.json cũ hỏng hoặc ghi RunStore lỗi) | File .vcs/test-runs/*/results.json hỏng được liệt kê rõ và bỏ qua khi import, không xóa thư mục cũ; sửa/xóa tay file hỏng hoặc chạy lại set để tạo run mới. |
| `VF-E015` | error | Cổng hồi quy chặn (gate mode block, FR-510) | Xem lý do từng mục gate (set thiếu/FAIL, coverage dưới ngưỡng, generated stale); sửa logic/test rồi chạy lại Run gate, hoặc engineer tạo waiver có lý do + hạn (VF-E016). CLI vcs verify gate exit 2 khi chặn. |
| `VF-E016` | error | Waiver gate không hợp lệ hoặc không đủ quyền | Chỉ engineer tạo/thu hồi waiver; scope coverage/set/test + scopeKey + lý do + hạn tương lai là bắt buộc. Witness/instructor không waiver (Q3 P6.3.5). |
| `VF-E017` | error | Run không tìm thấy hoặc xóa run bị chặn | Kiểm tra run id; run có FAT result hoặc baseline đã khóa/ký tham chiếu không xóa được (Q2 P6.3.5). Xóa chỉ engineer confirm + audit. |
| `VF-E018` | error | Chưa tạo được baseline: gate chưa đạt hoặc definition hash gate run lệch cây hiện tại | Chạy Run gate trên cây hiện tại rồi tạo baseline ngay: chỉ verdict pass/waived (mode warn được warn ghi rõ) và definition hash của gate run khớp cây hiện tại mới tạo+khóa được (Q1 P6.3.6). Gate fail block/sửa tệp sau gate đều chặn. |
| `VF-E019` | error | Nhãn/tham số baseline không hợp lệ (thiếu, trùng nhãn, program code khai sai) | Nhãn baseline bắt buộc và duy nhất toàn dự án; đổi nhãn khác. Program code controller ngoài là khai báo của kỹ sư (declared), VCS không tự verified nội dung PLC thật. |
| `VF-E020` | error | Baseline không tìm thấy hoặc compare không hợp lệ | Kiểm tra baseline id/nhãn trong danh sách V10; compare cần hai baseline khác nhau. Baseline cũ trước v4 thiếu definition hash/gate liên kết được hiện rõ, không backfill giả. |
| `VF-E021` | error | Cây định nghĩa dirty so baseline hiện hành | Xem danh sách tệp thêm/xóa/đổi ở banner dirty/V10; run lúc dirty không gắn baseline_id và ghi lý do selection_json.baseline. Tạo baseline mới (gate xanh trước) hoặc khôi phục tệp về baseline. |
| `VF-W001` | warning | Template chưa khả dụng (chờ phase mở tính năng) | Sequence/alarm/PID/comms mở ở phase ghi trong template; thư viện hiện rõ chưa khả dụng và không sinh test giả cho tới phase đó. |
| `VF-W002` | warning | Bản sao template lệch phiên bản/hash template gốc | derivedFrom của bản sao trong scenarios/ khác version/hash hiện tại của template gốc: xem diff và sao chép lại hoặc ghi nhận giữ bản tùy biến. |
| `VF-W003` | warning | Coverage chứng minh dưới ngưỡng verify.yaml | Ngưỡng xét lớp chứng minh (chỉ PASS thật §9.5), không xét dự kiến tĩnh; sinh/chạy thêm test để phủ. Gate mode block (P6.3.5) chặn thật với mã VF-E015; mode warn chỉ cảnh báo. |
| `VF-W004` | warning | File generated lệch manifest (stale/hand-edit/missing/orphan/superseded) | Mở trình sinh test hoặc chạy vcs verify generate --check để xem phân loại; ghi đè/xóa chỉ khi tick xác nhận đúng danh sách, mặc định không xóa. |
| `VF-W005` | warning | Cảnh báo khi lưu builder (mất comment YAML / only: true) | Serialize từ builder mất comment và chuẩn hóa định dạng YAML — xem diff trước khi lưu. only: true chỉ chạy cục bộ, CI sẽ báo TS-E004. |
| `VF-W006` | warning | Chạy draft builder với controller ngoài — best-effort, không bằng chứng | Draft cô lập (Q2 P6.3.4) không ghi test-runs/coverage/FAT; controller ngoài không tất định nên kết quả chỉ để xem nhanh, không dùng làm bằng chứng FAT. |
| `VF-W007` | warning | Gate mode warn có mục chưa đạt / UNBOUND-SKIP được liệt kê | Mode warn không chặn (exit 0) nhưng mục fail vẫn hiện rõ; chuyển coverage.gate.mode sang block trong verify.yaml để chặn thật, hoặc allowUnbound=false để UNBOUND cũng chặn. |
| `VF-W008` | warning | Baseline tạo với gate verdict warn / cây chưa có baseline | Mode warn cho tạo baseline nhưng verdict warn ghi rõ trên baseline và audit; chuyển gate sang block để chặn thật. Chưa có baseline thì run không gắn baseline_id. |
| `WA-E001` | error | Yêu cầu API/WS v2 không hợp lệ | Gửi đúng schema dùng chung @vcs/schemas (api/protocol-v2): kiểm tra trường bắt buộc, kiểu và giới hạn kích thước. |
| `WA-E002` | error | Lệnh/topic WS v2 không được hỗ trợ | Chỉ dùng cmd/topic đã khai trong protocol v2 của bản này; fat/run/training/alarms/history đến ở phase sau. |
| `WA-W001` | warning | Resync vượt buffer — server gửi snapshot thay vì phát lại | Client thay trạng thái topic bằng snapshot nhận được và tiếp tục từ seq của snapshot. |
| `WS-E001` | error | Phiên bản giao thức không khớp | Nâng cấp client lên WS protocol 2 (M6 §3.3); WS v1 đã bị xóa ở P6.1.1. |
| `WS-E002` | error | Lệnh step bị bỏ qua khi đang RUNNING | Pause trước khi step, hoặc dùng run. |
| `WS-E003` | error | Thông điệp WebSocket không hợp lệ | Gửi đúng schema WS v2 (M6 §3.3): hello {protocol:2} trước, rồi mới subscribe/lệnh. |
