# M7 — Thư viện 3D element + Template theo loại dự án: Đặc tả chi tiết

**Phiên bản:** 1.5 (2026-12-31) · **Trạng thái:** SPEC ĐÃ CHỐT HƯỚNG, CHƯA DUYỆT TRIỂN KHAI phase nào ngoài P7.0  
**Thay đổi 1.5 (2026-12-31):** PD-106: **polycom® (HPGR) là thiết bị nghiền chính cho template nghiền xi măng/clinker** — P7.C6 đổi nội dung (mạch finish mặc định, combi/semi-finish có tube mill là option), P7.C1 chỉ nghiền thô/đập; PD-107…PD-110: **tiêu chí chọn dự án thực tế tham chiếu** cho từng loại dự án/máy (§15.6 mới: loại trừ K1–K6, chấm điểm S1–S8 tổng 100, ngưỡng 60, tiêu chí đặc thù B, điểm cộng chéo); khe hở cuộn nổi polycom biểu diễn bằng behavior `translate` sẵn có của element v1 (archetype T1/A), không đổi schema. Sửa §0 (ghi chú D10), §15.1, §15.3, §15.4, §15.6 (mới), §20, §21, Phụ lục A (ghi chú namespace), Phụ lục C, Phụ lục D. **Sửa nhất quán:** §8.2 bổ sung "template con (P7.9, PD-95)" vào danh sách bên dùng overlay — đã chốt ở v1.4 nhưng chưa ghi vào §8.2.  
**Thay đổi 1.4 (2026-12-31):** chốt PD-87…PD-105 cho P7.9 Template Builder (§14A.0 mới): G7.4 chỉ synthetic, dựng lại P7.C1 bằng builder chuyển sang điều kiện **G7**; chia P7.9a/b/c; lõi headless + CLI + UI mỏng; nguồn A tách **A1/A2**, fixture mới FX-1I/FX-1P/FX-4P (không dùng dự án M0–M6); quy tắc tag → pattern; chống rò bằng denylist + canary; template con lưu overlay, phát hành phẳng, kế thừa sâu 1; trần 64 tổ hợp; template schema **v1.2** additive (`rehearsal[]`, `derivedFrom`, placeholder `request:`); **PD-105: template công ty mỗi loại dự án/máy dựng từ dự án thực tế đã làm bằng builder A2**. Sửa §7.1, §14A, §15.1 bước 11–14, §15.2, §15.3, §15.4, §16, §17, §18, §20, §21, Phụ lục C.  
**Thay đổi 1.3 (2026-12-31):** §15.1 bước 10 cập nhật plan P8.8 rev1 (M8 spec v1.2, PD8-117…PD8-133); kit Windows thật của P7.8 (PD-86) là **một kit VCS chung M7+M8** (M8 PD8-129); không đổi quyết định M7.  
**Thay đổi 1.2 (2026-12-31):** chốt PD-73…PD-86 cho P7.8 (§14.0 mới): chia P7.8a/b/c; fixture thứ hai **FX-4** (22 quạt cooling — số lượng theo cấu hình polytrack® tiêu chuẩn, còn lại synthetic); chỉ số tái dùng chính = **dòng code thay đổi + số thay đổi schema**; template schema **v1.1** additive thêm `bookmarks[]` (§7.1); bookmark camera tương đối slot; demo quá trình FX-4 bằng **cấu hình khối có sẵn** Process Model Kit (giữ §2 #14); ma trận bao phủ; kit Windows thật. §15.1 bước 10, §15.2 G7.3, §20, Phụ lục C.  
**Thay đổi 1.1 (2026-12-31):** §15.1 bước 9 cập nhật plan P8.6 rev1 (M8 spec v1.1, PD8-100…PD8-116); không đổi quyết định M7.  
**Thay đổi 1.0 (2026-12-30):** chốt PD-58…PD-72 cho P7.7 (§13.0 mới): chuyển đổi native ngoài runtime trên host kỹ thuật offline (giữ Q2); IFC4 chính / STEP AP242 phụ / **định dạng trung gian chuẩn** (IFC4 hoặc GLB + sidecar thuộc tính) làm đích cho converter tương lai; mức A/B/C **theo idea §12.4**; dùng lại engine P7.3; re-import theo khóa ổn định; công cụ đo cho P7.C9. Thêm **P7.C10** (đề xuất) converter dữ liệu công ty E3D/Inventor/Navisworks (§1.2, §15.1, §15.4, §21). §15.1 cập nhật trạng thái plan P7.7 + P8.5 (M8 spec v1.0, PD8-87…PD8-99). §20, Phụ lục C.  
**Thay đổi 0.9 (2026-12-30):** chốt PD-43…PD-57 cho P7.6 (§12.0 mới): vòng đời theo artifact ở repo thư viện, pack là ảnh chụp bất biến + `index.yaml`, kênh standard/draft, advisory chỉ hạ (phương án **C+**); FAT ký được khi dùng artifact chưa standard nhưng báo cáo liệt kê nổi bật (PD-57); §4.2 lifecycle → channel; §12.6 nghiệm thu bổ sung; §15.1 thêm cột trạng thái tài liệu; §20.  
**Thay đổi 0.8 (2026-12-29):** chốt PD-31…PD-42 cho P7.5 (§11.0 mới; element schema v1.1 additive; OCR/AI dời sang P7.6 — §11.2, §12.5; §20).  
**Thay đổi 0.7 (2026-12-29):** chốt PD-21…PD-30 cho P7.4 (§10.0 mới; §20 máy đích/trần).  
**Thay đổi 0.6 (2026-12-29):** chốt PD-10…PD-20 cho P7.3 (§9.0 mới; §9.3 tầng chắc là luật AND, bỏ ngưỡng điểm tầng chắc; §9.7 chỉ số chắc-sai = 0; G7.1 ký sau P7.3b — §15.2; §20).  
**Thay đổi 0.5 (2026-12-29):** chốt 4 quyết định P7.1 (K1–K4, §20); chốt PD-1…PD-9 cho P7.2 (§7.0 mới, §7.4 mảng slot lưu item tường minh, §20).  
**Thay đổi 0.4 (2026-12-29):** áp CP-1…CP-6 do anh Tiến chốt — CP-1 phạm vi slot `supplied/existing/interface` + điểm giao diện brownfield (§7.1A, nghiệm thu §7.6, role giao diện Phụ lục A) và **P7.C8** template gói retrofit; CP-2 **P7.C9** pilot native đo thật; CP-3 **P7.10** rule pack mapping cấp công ty (§9.8); CP-4 behavior minh họa mở rộng vào P7.4 (§10); CP-5 bookmark góc nhìn vào P7.8 (§14); CP-6 hàng đợi yêu cầu element vào P7.C0 (§15.5). CP-7 (xuất sang nền tảng Digital Twin) không thuộc M7.  
**Thay đổi 0.3 (2026-12-29):** thêm **P7.9 Template Builder** (§14A) và các phase content **P7.C0 Generic equipment library**, **P7.C1…P7.C7 template theo loại dự án** (§15.3–§15.4); cổng G7.4; ranh giới đóng M7 với track Content.  
**Thay đổi 0.2:** D9 tách Framework/Content + track Content và cổng G-C1 (§15.3); D10 phủ đa loại dự án bằng archetype (Phụ lục D) + fixture FX-1…FX-4; element schema mở rộng (§6.1); đợt P7.1 theo archetype synthetic (§6.4); chỉ số phụ thuộc dữ liệu thật → "có công cụ đo" (§9.7, §15.2, §18); P7.7/P7.8 tách phần framework/content; Phụ lục B đã áp vào P7.0 rev2/rev3.  
**Thay thế:** khung phase/nghiệm thu ở `docs/plans/M7-blender-3d-library-idea.md` §7, §11, §17 (giữ file idea làm lịch sử và nguồn lý do).  
**Nền:** M0–M6 đã ký; P6.6.1–P6.6.4 (twin read-only, crusher Blender spike); P7.0 brief (`docs/plans/P7.0.md` rev3).  
**Đi cùng:** `docs/specs/M8-rehearsal-spec.md` v1.2 (dùng chung hợp đồng và cơ chế ở §5, §8, §12 của file này).

Quy ước như các spec trước: spec thắng kiến thức sẵn có của AI; chỗ chưa chắc có giá trị mặc định + `VERIFY`; tình huống ngoài spec → chọn phương án đơn giản, ghi `docs/open-questions.md`, thêm test thể hiện lựa chọn. **Code đang chạy và test hiện hành là bằng chứng triển khai; spec/plan chỉ là ý định.**

## Mục lục
- [0. Quyết định nền đã chốt](#0-quyết-định-nền-đã-chốt)
- [1. Mục tiêu, phạm vi, ưu tiên](#1-mục-tiêu-phạm-vi-ưu-tiên)
- [2. Đối chiếu và điều chỉnh so với M0–M6, idea M7 và P7.0.md](#2-đối-chiếu-và-điều-chỉnh-so-với-m0m6-idea-m7-và-p70md)
- [3. Kiến trúc tổng thể](#3-kiến-trúc-tổng-thể)
- [4. Mô hình dữ liệu và tệp](#4-mô-hình-dữ-liệu-và-tệp)
- [5. Hợp đồng tín hiệu và role registry (P7.0)](#5-hợp-đồng-tín-hiệu-và-role-registry-p70)
- [6. Element: hợp đồng hình học, pipeline Blender, gate (P7.1)](#6-element-hợp-đồng-hình-học-pipeline-blender-gate-p71)
- [7. Template, slot và instance (P7.2)](#7-template-slot-và-instance-p72)
- [8. Cơ chế base + override diff dùng chung (D5)](#8-cơ-chế-base--override-diff-dùng-chung-d5)
- [9. Gợi ý mapping và duyệt theo tầng tin cậy (P7.3)](#9-gợi-ý-mapping-và-duyệt-theo-tầng-tin-cậy-p73)
- [10. Scene, tìm kiếm/preview, LOD, dòng liệu (P7.4)](#10-scene-tìm-kiếmpreview-lod-dòng-liệu-p74)
- [11. An toàn/bảo trì, nameplate, checklist theo slot (P7.5)](#11-an-toànbảo-trì-nameplate-checklist-theo-slot-p75)
- [12. Quản trị thư viện chung M7–M8 (P7.6, D4)](#12-quản-trị-thư-viện-chung-m7m8-p76-d4)
- [13. Nhập native E3D/Inventor (P7.7 = framework; pilot đo thật = Content)](#13-nhập-native-e3dinventor-p77--framework-pilot-đo-thật--content)
- [14. Fixture thứ hai trọn vòng + Help/tutorial/kit (P7.8)](#14-fixture-thứ-hai-trọn-vòng--helptutorialkit-p78)
- [14A. Template Builder (P7.9)](#14a-template-builder-p79)
- [15. Lộ trình xen kẽ M7–M8 (D7) và cổng G7](#15-lộ-trình-xen-kẽ-m7m8-d7-và-cổng-g7)
  - [15.6 Tiêu chí chọn dự án thực tế tham chiếu](#156-tiêu-chí-chọn-dự-án-thực-tế-tham-chiếu-pd-107pd-110-chốt-2026-12-31)
- [16. Mã chẩn đoán](#16-mã-chẩn-đoán)
- [17. Chiến lược test và ngân sách](#17-chiến-lược-test-và-ngân-sách)
- [18. Tiêu chí nghiệm thu M7](#18-tiêu-chí-nghiệm-thu-m7)
- [19. Quyết định mặc định (để AI không dừng hỏi)](#19-quyết-định-mặc-định-để-ai-không-dừng-hỏi)
- [20. Quyết định còn mở trước từng phase](#20-quyết-định-còn-mở-trước-từng-phase)
- [21. Việc của chủ sản phẩm (song song)](#21-việc-của-chủ-sản-phẩm-song-song)
- [Phụ lục A — Role registry r1](#phụ-lục-a--role-registry-r1)
- [Phụ lục B — Sửa đổi bắt buộc cho P7.0.md trước khi giao agent](#phụ-lục-b--sửa-đổi-bắt-buộc-cho-p70md-trước-khi-giao-agent-đã-áp-rev2-2026-12-28-rev3-2026-12-29)
- [Phụ lục C — Truy vết nguồn quyết định](#phụ-lục-c--truy-vết-nguồn-quyết-định)
- [Phụ lục D — Archetype × loại dự án](#phụ-lục-d--archetype--loại-dự-án-mục-tiêu-d10)

## 0. Quyết định nền đã chốt

| ID | Quyết định | Nguồn |
|---|---|---|
| Q1 | Template theo loại dự án là đơn vị tái sử dụng chính; element là vật liệu dựng template | idea §15.1 |
| Q2 | Parametric lai: cấp kích thước rời rạc dựng sẵn trong pack; biến thể mới chỉ sinh phía thư viện; user không cài Blender, runtime không sinh GLB | idea §15.2 |
| Q3 | Duyệt mapping theo tầng tin cậy; tầng chắc duyệt hàng loạt kèm diff; tầng chưa rõ và mọi tag lệnh duyệt từng dòng; ghi qua etag atomic + audit | idea §15.3 |
| Q4 | Schema strict, có version, migration tường minh; không schema mềm — **thực hiện theo D1** | idea §15.5 |
| Q5 | Instance dự án = diff so với template + version; không tự ghi đè override; lệch quá ngưỡng thì fork | idea §15.6 |
| Q6 | Element vào thư viện chuẩn bắt buộc qua gate; element dự án chưa kiểm định không được gọi là chuẩn | idea §15.7 |
| P7.0 | Role có namespace; analog scale tường minh; state có unknown; tách contract tĩnh/runtime; một writer chuẩn theo chiều tín hiệu, scene chỉ khởi tạo, injector qua lớp khai báo, force tường minh + audit, cấm last-write-wins im lặng | P7.0.md §3 |
| **D1** | Đóng băng theo từng schema có version riêng: **signal-contract v1 cuối P7.0**, **element v1 cuối P7.1**, **slot/template v1 cuối P7.2** | chốt 2026-12-28 |
| **D2** | Role registry có version riêng (`registryVersion`) tách khỏi schema version; thêm role = tăng minor, không migration; đổi nghĩa role cấm — bắt buộc ID mới, ID cũ đánh dấu deprecated | chốt 2026-12-28 |
| **D3** | Tín hiệu fail-safe/permissive dùng **role healthy riêng** (`trueMeans: healthy`), không ép về role fault + đảo logic | chốt 2026-12-28 |
| **D4** | **Một hệ governance thư viện/pack** cho mọi loại artifact M7 và M8, xây ở P7.6 trên hệ pack M6.5 | chốt 2026-12-28 |
| **D5** | **Một thư viện base + override diff** dùng chung, xây ở P7.2; M8 scene/kịch bản dùng lại | chốt 2026-12-28 |
| **D6** | Checklist theo slot **mở rộng mô hình FAT procedure/step/punch của M6**, không tạo engine checklist mới | chốt 2026-12-28 |
| **D7** | Lộ trình **xen kẽ M7/M8** theo §15 | chốt 2026-12-28 |
| **D8** | Ma trận khả năng theo controller mode (freeze/rewind/load scene) được spike trong P8.0 — M7 chỉ cung cấp điểm nối | chốt 2026-12-28 |
| **D9** | **Tách Framework / Content.** M7–M8 xây khung (hợp đồng, pipeline, gate, cơ chế) và chứng minh bằng **dữ liệu synthetic**; thiết bị/template theo thiết kế thật của công ty dựng ở **track Content** sau (§15.3) qua đúng pipeline/gate, dữ liệu phân loại `company` | chốt 2026-12-29 |
| **D10** | **Phủ đa loại dự án bằng archetype**: khung phải biểu diễn được crusher, clinker cooler, rotary kiln, preheater/prepol SC, VRM/quadropol, tube mill/separator, kho/vận chuyển (Phụ lục D). *(v1.5: loại nghiền xi măng/clinker lấy **polycom®** làm thiết bị chính, tube mill là option — PD-106)*. Đóng băng element v1 dựa trên đợt archetype; template v1 dựa trên FX-1 trọn vòng + FX-2…FX-4 mức schema + twin khối thô | chốt 2026-12-29 |

Không mở lại các quyết định trên khi triển khai. Phát hiện mâu thuẫn với code → dừng trong phạm vi phase, ghi OQ + phương án, không tự đổi thiết kế.

## 1. Mục tiêu, phạm vi, ưu tiên

### 1.1 Mục tiêu
Từ một dự án mới thuộc loại đã có template (khung chứng minh trên fixture synthetic FX-1…FX-4; template công ty thật ở track Content), kỹ sư **khởi tạo dây chuyền từ template → nhập equipment/consumer/IO list → VCS bật/tắt slot và gợi ý gắn tag → kỹ sư duyệt → twin 3D chuyển động đúng trạng thái và đúng scale**, tính bằng phút/giờ duyệt chứ không phải ngày dựng model; không bao giờ gắn tag im lặng.
Đồng thời, M7 cung cấp cho M8 **hợp đồng tín hiệu, role, slot, element, cơ chế diff và governance** để M8 không định nghĩa lại.

### 1.2 Trong phạm vi
- Role registry + signal contract + state profile (P7.0).
- Pipeline Blender headless phía thư viện, gate element, thư viện đợt archetype synthetic (P7.1).
- Template/slot/instance diff, thư viện overlay dùng chung; FX-1 trọn vòng, FX-2…FX-4 mức schema + twin khối thô; phạm vi slot cấp mới/hiện hữu/giao diện cho dự án dịch vụ/brownfield (P7.2, CP-1).
- Gợi ý mapping từ consumer/equipment/IO list, ba tầng tin cậy, duyệt cộng tác (P7.3).
- Lắp scene, tìm kiếm/preview, LOD ngữ nghĩa, dòng liệu và behavior minh họa mở rộng (P7.4).
- Vùng an toàn/LOTO, nameplate/QR/datasheet, checklist theo slot (P7.5).
- Governance thư viện chung, offline/bảo mật, AI sinh element nháp (P7.6).
- Pipeline nhập native (IFC4/STEP/định dạng trung gian) trên mẫu synthetic (P7.7), FX thứ hai trọn vòng + tutorial/Help/kit trọn (P7.8).
- Template Builder: dựng template mới từ dự án đã làm, từ template khác hoặc từ thư viện (P7.9).
- Rule pack mapping cấp công ty (P7.10) — sau khi có dữ liệu từ nhiều dự án thật.
- Track Content trong M7: generic equipment library + hàng đợi yêu cầu element (P7.C0), template theo từng loại dự án công ty (P7.C1…P7.C7), template gói retrofit (P7.C8), pilot native đo thật (P7.C9), converter dữ liệu công ty E3D/Inventor/Navisworks → định dạng trung gian (P7.C10, đề xuất) — §15.3–§15.6; dữ liệu company, không vào repo core.

### 1.3 Mức ưu tiên (cắt theo đây nếu thiếu thời gian)

| Mức | Nội dung |
|---|---|
| **P0** | P7.0, P7.1, P7.2, P7.3 (G7.0 + G7.1 — giá trị lõi) |
| **P1** | P7.4, P7.5, P7.6 |
| **P2** | P7.7, P7.8; AI sinh element trong P7.6 |
| **Track Content** | P7.9 + P7.C0 + P7.C1 thuộc điều kiện đóng M7 (§15.2); P7.C2…P7.C10 và P7.10 chạy tiếp sau khi đóng M7, không chặn M8/M9 |

### 1.4 Ngoài phạm vi M7
Generator/injector/scene/timeline/campaign/diễn tập (M8); WinCC (M8 P8.5); nội dung cooler-specific ngoài template thứ hai (M9); vendor khác (M10+); sinh GLB trên máy user; Blender/AI trong runtime; điều khiển thiết bị từ 3D; mô phỏng vật lý hạt; coi twin/ảnh 3D là bằng chứng FAT; sửa model native gốc; xuất twin/template sang nền tảng Digital Twin bên ngoài (CP-7, hướng M10+ — P7.0/P7.2 chỉ cần giữ ID ổn định + provenance để sau này xuất được).

## 2. Đối chiếu và điều chỉnh so với M0–M6, idea M7 và P7.0.md
Các điểm dưới **thay thế** nội dung tương ứng ở tài liệu cũ.

| # | Chủ đề | Tài liệu cũ | M7 quyết định |
|---|---|---|---|
| 1 | Quality | P7.0.md §6.3 coi `forced` là quality | M0 §6.2 `Quality = 'good' \| 'bad' \| 'uncertain'`. **`forced` không phải quality**; là trạng thái force (bảng force / nguồn ghi) hiển thị riêng. Không thêm giá trị enum |
| 2 | Tên role | P7.0.md đề xuất `motor.runFeedback` như danh tính mới | M2 §3.1: RoleDef theo model (`runCmd`, `runFb`…) là nguồn sự thật cho engine/importer. M7 **thêm lớp semantic ID có namespace** và ánh xạ `(model, localRole) → semanticRole`; **không đổi** tên role trong `equipment.yaml`, không migration dự án (Phụ lục A) |
| 3 | Polarity | P7.0.md: invert ở project binding | M2 §3.2: polarity xử lý bằng tham số model (`overloadNC`, `faultNC`, `switch_di.invert`). **Giữ nguyên cơ chế M2**, không thêm invert ở binding (tránh hai nơi đảo logic). D3: role healthy riêng khớp sẵn `overloadOk`, `vfdFaultOk`, `pullCord` |
| 4 | Scaling/rounding | P7.0.md: mặc định nearest ties-away-from-zero | **Tái dùng adapter M2** (`round(...)` + ưu tiên nguồn `params.engMin/engMax` → `tag.signal.scaling` → mặc định role). Không thuật toán làm tròn mới. Converter contract (§5.4) là hàm thuần dùng chung, kiểm tương đương adapter M2 bằng test |
| 5 | Kẹp over/under-range | P7.0.md: không clamp | Kẹp `[−4864, 32511]` của adapter M2 là **mô phỏng hành vi module S7** ở plant, giữ nguyên (`VERIFY` M2). Quy tắc "không clamp im lặng" áp cho **phía tiêu thụ** (twin/label/gợi ý): raw ngoài dải khai báo → giá trị không hợp lệ + diagnostic, không hiển thị như số đo |
| 6 | Mặc định % | M2: `speedRef/posRef` mặc định eng = % | Giữ cho tương thích plant. Ở lớp contract, scaling suy từ mặc định mang `provenance: default` và **không được xếp tầng chắc** (Q3, idea §15.4) |
| 7 | Twin file | M6 §12.2 phác thảo `twin/mapping.yaml` | Đã hợp nhất thành **`twin/twin.yaml`** (P6.6.2/OQ-677). M7 mở rộng file này, không tạo file mapping riêng |
| 8 | Pack | idea: "pack M6.5 hay riêng" | Dùng **hệ pack M6.5** (`pack.yaml` + `provides` + `packs.lock.yaml` + ưu tiên dự án > workspace > built-in). Thêm loại `provides` mới (§12). Ba cấp core/company/project của M8 = built-in/workspace/project |
| 9 | Thứ tự phase | idea §7 (M7.0–M7.4), §17 (P7.0–P7.8 tuần tự) | Theo §15 (D7). Nội dung phase giữ theo idea §17 trừ chỗ sửa ở §5–§14 |
| 10 | Schema freeze | idea §15.5: đóng băng slot/element/template ngay M7.0 | Theo D1: ba schema, ba thời điểm (§5.1, §6.1, §7.1) |
| 11 | GPU sớm | idea §15.8: đo GPU từ M7.0 | P7.0 không có GLB mới → đo thật ở **P7.1** (bắt buộc cho G7.0) |
| 12 | Gợi ý gắn tag P7.2 vs P7.3 | idea §17.3–17.4 chồng lấn | P7.2: gắn theo **pattern tên của slot**, xác nhận từng dòng. P7.3: engine chấm điểm đa nguồn + tầng tin cậy + duyệt hàng loạt. Mục tiêu "< 30 phút duyệt" đo ở **G7.1**, không ở P7.2 |
| 13 | Checklist | idea §16.5 "một checklist ba bối cảnh" | D6: là **procedure M6 §9.8** sinh từ template bước theo slot (§11.3) |
| 14 | Model plant ngoài P0 | idea §3, §10.1 coi crusher/kiln/cooler/mill là họ element | M2 chỉ có model P0 (motor, valve, sensor, switch, silo, conveyor); crusher, mill, kiln, cooler… là model P1 ngoài M2. Trong M7 các họ này là **lớp hiển thị**: phần điện dùng model M2 sẵn có (vd `motor_dol` cho động cơ chính — `VERIFY`), lớp quá trình (archetype V) gắn biến của Process Model Kit M6 §11.1 khi có. **Không** tạo plant/process model mới trong M7 |
| 15 | Phạm vi template | idea §13.6: crusher trước, cooler khớp M9 | D9/D10: M7 xây khung đa loại trên fixture synthetic; template công ty thật (crusher, cooler, prepol SC, quadropol, polycom…) ở track Content |

## 3. Kiến trúc tổng thể
```text
Phía dựng thư viện (máy kiểm soát, KHÔNG phải runtime)
  tools/blender-library/  parts → build.py → GLB + build-meta  ──► gate element ──► pack (draft/review/standard)
                                   (Blender pin)                     (Node, chạy được trong CI không cần Blender)
Runtime VCS (server Node + web)
  @vcs/schemas   role registry · signal contract · element/slot/template schema · overlay schema (chỉ kiểu + zod)
  @vcs/library   registry thuần, converter contract, state profile, element/template validate, instance resolve
  @vcs/overlay   base + override diff: apply, diff, 3-way review, fork metric (thuần)        ◄── M8 dùng lại
  @vcs/suggest   gợi ý mapping tất định có bằng chứng (thuần)                                  ◄── P7.3
  @vcs/twin      (M6.6) mở rộng: element instance, LOD ngữ nghĩa, lớp an toàn/flow (thuần, không three.js)
  @vcs/packs     (M6.5) mở rộng: artifact type mới, lifecycle, phân loại dữ liệu              ◄── M8 dùng lại
  @vcs/fat       (M6.3) mở rộng: sinh procedure từ checklist template theo slot                ◄── M8 dùng lại
  apps/web       module `library`, `templates`; mở rộng `twin`, `fat` (module registry M6 §3.5)
```

### 3.1 Đồ thị phụ thuộc (bổ sung M0 §3.5 / M6 §3.1)
`library → schemas, expr`; `overlay → schemas`; `suggest → schemas, library`; `twin → schemas, expr, library`; `packs → schemas` (không đổi); `fat → schemas, testing(types), library(types)`; `apps/web → … + library(types), overlay(types)`; `apps/server → tất cả`. `plant` **không** import `library` (plant giữ RoleDef M2; ánh xạ semantic nằm ở registry, §5.2). Tên package là đề xuất — dùng package hiện có nếu kiểm kê thấy chỗ sở hữu hợp lý; không tạo package rỗng.

### 3.2 Bất biến kiến trúc
- Một nguồn cho mỗi khái niệm: role registry, converter, state vocabulary, overlay, governance — M8 import, không sao chép.
- Twin read-only tuyệt đối (M6.6): không route ghi tag/journal/lệnh từ twin/behavior/gợi ý/preview.
- Element/template là **dữ liệu** (GLB + YAML/JSON), không mã thực thi; script Blender chỉ chạy phía thư viện.
- Lõi tất định: không `Date.now`/`Math.random` ở package thuần (M0 §3.6); thời gian runtime = sim time.
- Không gắn lặng, không ghi đè lặng, không clamp lặng ở phía tiêu thụ.
- Phân biệt nhãn: **đo thật / datasheet / list dự án / mặc định / ước lượng / minh họa / synthetic**.

## 4. Mô hình dữ liệu và tệp

### 4.1 Bố cục dự án bổ sung (định nghĩa = tệp/git)
```text
twin/twin.yaml                 # (M6.6) + scene.instances[] tham chiếu element/template (§7.4)
twin/instance.yaml             # instance template: base {template,version,hash} + overrides (§7.4, §8)
plant/attributes.yaml          # thuộc tính theo equipment + provenance từng dòng (§11.2)
sources/lists/*.yaml           # consumer/equipment/instrument list đã chuẩn hóa từ import (§9.1)
twin/review/*.yaml             # phiên duyệt mapping: trạng thái từng dòng, nhận xét ghim (§9.5)
packs.lock.yaml                # (M6.5) ghim cả pack element/template
```
Kết quả duyệt, audit, thống kê → RunStore/ArtifactStore (M6 §3.2), không vào git.

### 4.2 Pack thư viện (data pack M6.5 mở rộng)
```yaml
# pack.yaml
id: core-twin-archetypes
version: 1.0.0
requires: { vcs: ">=7.0", packs: { core-equipment: "^1.0" } }
provides:
  roleRegistry:     [ roles/*.yaml ]          # chỉ pack core; pack khác KHÔNG được khai role mới (§5.2)
  twinElements:     [ elements/*/element.yaml ]
  twinTemplates:    [ templates/*/template.yaml ]
  checklistTemplates: [ checklists/*.yaml ]   # P7.5
  twinBehaviors:    [ twin/*.yaml ]           # (M6.5 sẵn có)
channel: standard                             # standard | draft (PD-44); state + duyệt theo TỪNG artifact trong index.yaml (§12.0)
classification: core                          # core | company | customer (§12.4)
checksums: { algorithm: sha256, file: SHA256SUMS }
```
Mọi GLB trong pack có sha256 ghim ở `element.yaml` và trong `SHA256SUMS`. Từ v0.9 (PD-44): pack phát hành kèm `index.yaml` liệt kê từng artifact `{type, id, version, contentHash, state, approval, gateReport, classification}`; nhiều version của một artifact được cùng nằm trong pack (`<type-dir>/<id>/<version>/`).

## 5. Hợp đồng tín hiệu và role registry (P7.0)

### 5.1 Phạm vi đóng băng P7.0 (D1)
**Đóng băng signal-contract v1 + roleRegistry r1.0**: role definition, signal contract, binding reference, provenance, state vocabulary + state profile, source/capability vocabulary tối thiểu. **Không** đóng băng element/slot/template ở P7.0 — chỉ khai kiểu tham chiếu `{ id, version }` tối thiểu để compile.

### 5.2 Role registry
- Một registry canonical (dữ liệu YAML trong pack `core-*` built-in + kiểu ở `@vcs/schemas`). Pack không phải core **không** được thêm role; nhu cầu role mới → PR vào core, tăng `registryVersion` minor (D2).
- Trường bắt buộc mỗi role: `id` (namespaced lowerCamel: `motor.runFeedback`), `family`, `valueKind: boolean | analog`, `direction`, `semantic` (vi/en), `trueMeans` (boolean), `quantity` + `acceptedUnits` (analog), `capabilities` (mặc định false hết), `status: active | deprecated`, `replacedBy?`.
- **Ánh xạ M2:** bảng `modelRoleMap: { model, localRole, semanticRole }` cho model cố định nghĩa (`motor_dol.runFb → motor.runFeedback`). Model tổng quát (`analog_sensor.raw`, `switch_di.di`) **không** có semantic mặc định: semantic do **slot/element binding** khai (`sensor.pressurePV`, `conveyor.pullCordHealthy`); không có slot → `semanticRole: unclassified` → không bao giờ tầng chắc.
- **Healthy roles (D3):** `trueMeans` mô tả trạng thái lành; ví dụ `motor.overloadHealthy` ↔ `overloadOk`. Cấm bind đồng thời cặp role fault/healthy cùng nghĩa cho một equipment nếu không khai quan hệ (diagnostic).
- **Đổi nghĩa = ID mới.** Đổi `semantic`, `direction`, `valueKind`, `trueMeans` của ID đã phát hành → `SIG-E0xx` trong test registry (so với snapshot registry phát hành trước).

### 5.3 Signal contract
Như P7.0.md §6.2 với sửa đổi §2: `engineering {type, unit, range}` bắt buộc cho analog; `raw {type, range}` khi có biểu diễn PLC; `conversion.kind: identity | linear` **tường minh** (identity cũng phải ghi); không nonlinear/lookup/unit conversion trong v1; `limits` (alarm/trip/operating) là metadata cùng đơn vị, chỉ validate; `provenance.kind ∈ {datasheet, projectList, measured, default, estimated, derived, synthetic}` + reference; default value chỉ khi khai rõ.

### 5.4 Converter thuần
`decode(contract, raw) → {ok, eng} | {ok:false, diag}` và `encode(contract, eng) → {ok, raw} | {ok:false, diag}`. Công thức + làm tròn **trùng adapter M2** (test tương đương trên lưới giá trị). Ngoài dải khai báo, NaN/±Infinity, sai kiểu, dải độ rộng 0, unit lệch → `ok:false` + diagnostic. Twin/label/HMI/gợi ý **chỉ** dùng converter này (cấm scale riêng trong UI). Fixture bắt buộc: raw 0/13824/27648 → 0/5/10 bar; AF01-like: tag `SPEED_FB` raw 0..27648 khai `%` không scaling → bị từ chối, không hiển thị 9527%.

### 5.5 State vocabulary và profile
`unknown | stopped | starting | running | stopping | fault`. Thứ tự đánh giá: fault usable đã xác nhận → fault; input bắt buộc thiếu/bad/uncertain (theo policy profile) → unknown; rule khai báo tường minh; không rule khớp → unknown; rule chồng lấn không priority → profile invalid. Force: giá trị forced dùng được chỉ khi profile cho phép, badge forced giữ nguyên. Ánh xạ trạng thái model M2 (STOPPED/STARTING/RUNNING/STOPPING/TRIPPED, VFD RAMP_UP/AT_SPEED/…) sang vocabulary chung có bảng test; **profile suy từ tín hiệu** (góc nhìn PLC/twin) và **state nội bộ model** (góc nhìn plant) là hai thứ khác nhau, không thay nhau.

### 5.6 Nguồn và quyền ghi (vocabulary tĩnh)
`direction ∈ {controllerToPlant, plantToController, operatorToController, observeOnly}` ánh xạ owner M0 (`controller`, `plant`, `free` + nguồn `hmi`). Capability tĩnh: `sceneInitializable`, `generatable`, `faultTransformable` (mặc định false). Validator tĩnh bắt: nhiều primary writer, direction/source lệch, scene khai như writer liên tục, capability mâu thuẫn. **Không** dựng arbiter runtime (thuộc P8.0/P8.1).

### 5.7 Nghiệm thu P7.0
Như P7.0.md §10.6, sửa theo Phụ lục B. Fixture: motor DOL, motor VFD, valve on/off, pressure sensor, (tùy) level. Migration: không có định dạng legacy cho registry → test "đọc dự án M6 mẫu (`hello-tags`, `motor-interlock`, `crusher-sequence`) qua lớp semantic không đổi hash baseline". Không claim G7.0.

## 6. Element: hợp đồng hình học, pipeline Blender, gate (P7.1)

### 6.1 Schema element v1 (đóng băng cuối P7.1 — D1)
```yaml
schemaVersion: 1
id: core.conveyor.belt            # namespace.family.variant
version: 1.2.0                    # semver; major = đổi node/anchor/role tham chiếu
family: conveyor
archetypes: [T2, R1]              # Phụ lục D
sizeClass: { id: S, params: { beltWidthMm: 1000 } }   # cấp rời rạc (Q2); synthetic ở giai đoạn khung
glb: { path: glb/conveyor-S.glb, sha256: "…", triangles: 0, bytes: 0 }   # số thật do pipeline ghi
units: m
upAxis: Y                         # theo M6 §12.1
nodes:                            # tên node <EQ>_<Part> thay EQ bằng placeholder slot khi instance
  - { name: "{EQ}_HeadPulley", dynamic: true, pivot: [x,y,z], axis: [1,0,0], direction: cw, baseRotation: [0,0,0] }
  - { name: "{EQ}_TailPulley", dynamic: true, pivot: [x,y,z], axis: [1,0,0], coupling: { to: "{EQ}_HeadPulley", ratio: 1.0 } }
assembly:                         # T2: mô-đun lặp theo đường; chiều dài là tham số instance, không phải size class
  path: { kind: polyline, plane: any }            # ngang/nghiêng/đứng (gầu tải)
  modules: [ { id: head, once: start }, { id: section, repeat: true, lengthM: 3.0 }, { id: filler, fit: true }, { id: tail, once: end } ]
anchors:                          # mặt đế, tâm trục, mặt bích/miệng nhận-xả
  - { id: base, kind: floor, position: […], normal: [0,1,0] }
  - { id: discharge, kind: port, position: […], direction: […], sizeMm: … }
clearances: [ { between: [inlet, discharge], minMm: … } ]
signals:                          # tham chiếu semantic role, không tag dự án
  - { role: motor.runFeedback, required: true }
  - { role: conveyor.zeroSpeedActive, required: false }
behaviors:
  - { node: "{EQ}_HeadPulley", type: rotate, enable: motor.runFeedback, displaySpeedDegS: 360 }
  # R3 quay chậm: { type: rotate, speedFrom: drive.speedFeedback, displayScale: 20, label: "hiển thị ×20" }
  # T1 qua lại:   { type: reciprocate, axis: [..], strokeM: .., enable: <role>, periodS: .. } | { type: translate, valueFrom: <role analog> }
processLayers: []                 # V: [{ kind: temperatureColor|gasFlow|flame|pressure, region: <node>, source: { role: <id> } | { processVar: <block.var> }, legend: {unit, range} }]
ports: []                         # P: [{ id, position, direction, sizeMm, medium: gas|material|air }] — nối element connector (duct/chute/ống)
budgets: { maxTriangles: …, maxBytes: … }
hazards: []                       # bắt buộc từ P7.5 cho family có bộ phận quay (§11.1)
lifecycle: draft | review | standard | deprecated | archived
provenance: { source: blender-pipeline, build: { blender: "…", script: sha256, parts: sha256, host: "…" } }
illustrative: true                # luôn true: minh họa, không phải bản vẽ chế tạo
```
Behavior chỉ tham chiếu semantic role (hoặc `processVar` của Process Model Kit M6 cho lớp V); giá trị đi qua converter §5.4. Tốc độ hiển thị (`°/s`, `displayScale`) ghi rõ là hiển thị, trần 3600 °/s theo twin M6. `coupling` tính góc node con = góc node gốc × ratio (âm = ngược chiều), tất định. `processLayers` không có nguồn → ẩn lớp, không hiển thị số mặc định (idea §14.2). Trường chỉ được giữ trong v1 nếu có ít nhất một element đợt 1 dùng thật (§6.4); trường chưa dùng → để v1.x.

### 6.2 Pipeline Blender (phía thư viện)
- Vị trí `tools/blender-library/` (tách khỏi runtime/CI bắt buộc); kế thừa `scripts/blender-crusher/` P6.6.4.
- Đầu vào: `parts.yaml` (bộ phận, kích thước theo tham số size class, pivot/trục, anchor) + `build.py` một script/họ; đầu ra: GLB + `build-meta.json` (phiên bản Blender/exporter, hash script/parts, tham số chuẩn hóa, số tam giác/byte).
- **Pin:** Blender bản cố định (đề xuất 4.5.14 LTS như spike P6.6.4 — chốt ở §20), exporter mặc định của bản đó, tham số export cố định, không extension nén (validator M6 từ chối extension không hỗ trợ).
- **Tái lập:** cùng parts + script + pin → GLB cùng hash là **mục tiêu**; nếu Blender không cho byte-identical, tiêu chí thay thế là **tương đương cấu trúc** (node, transform, pivot, số tam giác, bbox trong dung sai) — ghi rõ phương án được dùng, không tuyên bố byte-identical khi chưa chứng minh.
- Phân biệt hai bằng chứng: **validate artifact đã commit** (Node, chạy mọi máy/CI) và **rebuild reproducibility** (cần Blender, chạy trên build host).

### 6.3 Gate element (Q6) — máy chấm + người duyệt

| Nhóm | Kiểm tra | Loại |
|---|---|---|
| Cấu trúc | Parse GLB, extension trong danh sách runtime hỗ trợ, node khai đủ và đúng tên, đơn vị m/Y-up | máy |
| Pivot/trục | Node động: pivot lệch ≤ 1 mm so với khai báo; `baseRotation` = 0 nơi yêu cầu; trục là vector đơn vị | máy |
| Khe hở | Theo cặp anchor/port và `clearances` khai báo (không tuyên bố kiểm va chạm toàn hình học) | máy |
| Behavior | Mỗi behavior chạy với giá trị role mẫu + biên (false/true, min/max/ngoài dải/bad quality) cho kết quả tính tay | máy |
| Ngân sách | Tam giác/byte từng variant ≤ ngân sách; tổng cho fixture FX-1 | máy |
| Không tag dự án | Không chuỗi giống tag dự án trong element; không đường ghi | máy |
| Golden render | Ảnh từ camera/góc/ánh sáng/độ phân giải cố định; so tự động **chỉ cảnh báo** (ngưỡng pixel diff), **duyệt bằng mắt bởi owner họ thiết bị** là bắt buộc | máy + người |
| Provenance | build-meta đủ, hash khớp, lifecycle đúng | máy |

Element không qua gate → không vào `standard`; element dự án dựng gấp → pack cấp project, `lifecycle: draft`, nhãn "chưa kiểm định".

### 6.4 Thư viện đợt 1 — archetype synthetic (D9, D10)
Đợt 1 chọn theo **archetype** (Phụ lục D), không theo sản phẩm công ty; low-poly synthetic, tên trung lập, `provenance: synthetic`, `classification: core`. Không dùng ký hiệu/kích thước sản phẩm thật.

| # | Element synthetic | Archetype | Fixture dùng |
|---|---|---|---|
| 1 | `core.motor.generic` | R1, S | tất cả |
| 2 | `core.fan.centrifugal` | R1 | FX-1, FX-3, FX-4 |
| 3 | `core.crusher.singleRotor` (rotor + truyền động đai, vỏ mở thủy lực) | R1, T1 | FX-1 |
| 4 | `core.crusher.rollPair` (hai trục ngược chiều, tốc độ VFD) | R2 | FX-1 (biến thể slot) |
| 5 | `core.mill.tableRollers` (bàn quay + 2–3 con lăn, xi lanh) | R2, T1 | FX-2 |
| 6 | `core.separator.rotor` | R1 | FX-2 |
| 7 | `core.drum.slowRotating` (trống/lò quay chậm) | R3 | FX-4 |
| 8 | `core.grate.reciprocating` (đoạn ghi lặp) | T1, T2 | FX-4 |
| 9 | `core.conveyor.belt` (mô-đun) | T2 | FX-1, FX-2 |
| 10 | `core.conveyor.bucketElevator` (mô-đun đứng) | T2 | FX-2 |
| 11 | `core.feeder.apron` | T2 | FX-1 |
| 12 | `core.bin.cylindrical` | L | FX-1, FX-2 |
| 13 | `core.cyclone.generic` + `core.duct.segment/elbow` | P, V | FX-3 |
| 14 | `core.damper.blade` | A | FX-3, FX-4 |
| 15 | `core.panel.operator` + `core.safety.estop` | S | tất cả |

Mỗi element **1 size class**; riêng #3, #9, #12 có 2 class (S/L) để kiểm cơ chế `sizeClass`. Variant chỉ tách khi khác mesh/build/gate. Thứ tự dựng: #9 và #5 trước (khó nhất cho schema), rồi phần còn lại.

### 6.5 Nghiệm thu P7.1
100% element đợt 1 qua gate máy + có biên bản duyệt render; element v1 đóng băng + migration test (nếu P7.1 đổi schema so với nháp); **mỗi archetype R1, R2, R3, T1, T2, L, P, V, A, S có ít nhất một element qua gate**; twin fixture crusher hiện có (`examples/crusher-sequence`) dựng lại bằng element thư viện qua `scene.models[]` multi-instance M6 (đặt instance tay, chưa có template), binding 0 diagnostic, behavior đúng bảng tính tay, hash baseline M6 không đổi hoặc khác biệt được khai và owner duyệt; ngân sách đo được; **FPS đo trên GPU thật** (máy, driver, độ phân giải, scene, phương pháp) hoặc ghi **NOT RUN** + waiver của owner — không thay bằng SwiftShader.

## 7. Template, slot và instance (P7.2)

### 7.0 Quyết định triển khai P7.2 (PD-1…PD-9, chốt 2026-12-29)

| Mã | Quyết định |
|---|---|
| PD-1 | P7.2 tách **P7.2a** (overlay + schema nháp + resolve headless FX-1…FX-4), **P7.2b** (wizard FX-1 trọn vòng), **P7.2c** (twin khối thô FX-2…FX-4, FX-1R, registry r1.1, nâng version template, **đóng băng v1**); một cổng đóng băng cuối P7.2c |
| PD-2 | Mọi phần tử mảng trong template/scene/kịch bản **bắt buộc có `id`** (kể cả topology, rules, interfaces) |
| PD-3 | Mảng slot lưu **danh sách item tường minh** (`items[id=…]`, mỗi item có `state`); `count` là giá trị suy ra |
| PD-4 | P7.2 chỉ đọc list canonical `sources/lists/*.yaml`; importer Excel/profile ở P7.3 xuất ra cùng định dạng |
| PD-5 | Twin là **view suy ra** từ `instance.yaml` + binding (cache theo hash); không ghi kết quả resolve vào `twin.yaml` |
| PD-6 | Layout theo luật tất định (dọc topology bỏ cạnh cycle, khoảng cách theo bbox + clearance, xếp levels) + override transform theo slot; chồng lấn chỉ cảnh báo |
| PD-7 | Size vượt dải → class gần nhất + nhãn "ngoài dải" + cảnh báo; thành yêu cầu element khi có P7.C0 |
| PD-8 | Role giao diện chiều ra không có model M2 tương ứng → semantic-only (`unclassified` phía plant); không tạo model M2 mới |
| PD-9 | Ngưỡng tạm cho synthetic: fork > 30%, méo ±15%, cấp S/L; chốt lại ở G-C1 |

### 7.1 Schema template/slot v1 (đóng băng cuối P7.2 — D1)
```yaml
schemaVersion: 1
id: fixture.fx1-linear-line        # synthetic; template công ty thật ở track Content
version: 1.0.0
title: { vi: "FX-1 dây chuyền tuyến tính", en: "FX-1 linear line" }
parameters:                         # tham số dự án
  - { id: capacityTph, type: number, unit: t/h, range: [..], required: true }
slots:
  - id: feeder
    role: feeding                    # vai trò công nghệ của slot
    cardinality: { min: 1, max: 1 }
    allowedElements: [ core.feeder.apron@^1 ]
    level: 0                         # cao độ/tầng (FX-3 xếp chồng đứng)
    sizeRule: { by: capacityTph, table: feederClasses }   # chọn cấp gần nhất, không scale méo
    signals:                         # hợp đồng tín hiệu của slot (semantic role + contract)
      - { role: motor.runCommand, required: true }
      - { role: motor.runFeedback, required: true }
      - { role: motor.overloadHealthy, required: false }
    tagPattern: [ "{EQ}_RUN_CMD", "{EQ}_RUN_FB", "{EQ}_OVL_OK" ]    # gợi ý P7.2
    stateProfile: core.motor.dol@1
    scope: supplied                  # CP-1: supplied (mặc định) | existing | interface — §7.1A
  - id: conveyor
    cardinality: { min: 1, max: 3 }
    indexPattern: "BC{n:02}"         # mảng slot có chỉ số: on/off từng phần tử (FX-3 tầng cyclone, FX-4 dãy quạt)
    …
optionGroups:                       # gói tùy chọn đã kiểm chứng, không bật tắt tự do từng món
  - { id: dedusting, slots: [ dustFan, dustDamper ], default: off }
rules:                              # ràng buộc tổ hợp, biểu thức qua engine expr hiện có
  - { when: "capacityTph > 800", require: "count(conveyor) >= 2", code: LIB-E0xx }
topology:                           # port nối; chu trình chỉ hợp lệ khi khai cycle (FX-2 tuần hoàn, FX-4 vòng khí)
  - { from: feeder.discharge, to: crusher.inlet }
  - { from: recirc.discharge, to: mill.inlet, cycle: true }
layout: { origin: …, spacingRule: bySizeAndClearance, levels: [ { id: 0, elevationM: 0 } ] }
checklist: fixture.fx1@1            # P7.5
interfaces:                         # CP-1: điểm giao diện với hệ thống/nhà máy hiện hữu — §7.1A
  - id: upstreamPermissive
    direction: in                    # hiện hữu → hệ thống cấp mới
    role: interface.permissiveHealthy
    attachTo: crusher                # slot cấp mới nhận tín hiệu
    peer: feeder                     # slot existing/interface phía bên kia (tùy chọn)
    required: true
```
**Template schema v1.1 (PD-80, additive, chốt 2026-12-31):** thêm `bookmarks[]` (mỗi phần tử có `id` — PD-2; `target.slot`, `view {azimuthDeg, elevationDeg, distanceBboxFactor}`, `layers`, `lod`, `select`). File v1 vẫn hợp lệ; snapshot v1.1. Bước checklist thêm trường tùy chọn `bookmark`. Bookmark dự án lưu ở `twin/bookmarks.yaml` (overlay).  
**Template schema v1.2 (PD-100, PD-95, PD-98, additive, chốt 2026-12-31):** thêm `rehearsal[]` (tham chiếu artifact M8 khuyến nghị `{id, type, ref: <id>@<version>}`, không chép nội dung; `appliesTo` vẫn là luật nền), `derivedFrom {id, version, sha256}` (template con phát hành phẳng) và giá trị `request:<id>` trong `allowedElements` (chỉ hợp lệ khi artifact ở `draft`). File v1/v1.1 vẫn hợp lệ; snapshot v1.2.

### 7.1A Phạm vi slot và giao diện brownfield (CP-1)
Dự án dịch vụ thường chỉ cấp **một khu vực hoặc gói thiết bị** trong nhà máy đang chạy. Template phải mô tả được ranh giới đó ngay trong schema v1 (không chờ migration v2).

| `scope` | Ý nghĩa | Twin/scene | Tag | Checklist (P7.5) / diễn tập (M8) |
|---|---|---|---|---|
| `supplied` (mặc định) | Thiết bị trong phạm vi cấp | Element đầy đủ + behavior | Theo `signals` | Đầy đủ theo slot |
| `existing` | Thiết bị hiện hữu, ngoài phạm vi, cần hiện để hiểu bối cảnh | Khối thô/ghost, màu nhận diện riêng + nhãn "hiện hữu"; behavior chỉ chạy nếu có tín hiệu giao diện map tới | Không bắt buộc; không Problems thiếu mapping | Không sinh mục kiểm thiết bị; chỉ sinh mục **kiểm giao diện** |
| `interface` | Điểm trao đổi tín hiệu với hệ thống hiện hữu (DCS/PLC cũ, MCC cũ…), có thể không có hình | Marker ranh giới trên scene | Theo `interfaces` | Mục kiểm giao diện (SAT), kịch bản M8 mất/sai tín hiệu giao diện |

- `interfaces[]`: `id`, `direction` (`in` = hiện hữu → cấp mới, `out` = cấp mới → hiện hữu), `role` (role giao diện ở Phụ lục A), `attachTo` (slot supplied), `peer` (tùy chọn), `required`. Tín hiệu giao diện đi qua **cùng signal contract/converter**, không có đường ghi riêng.
- `scope` là thuộc tính template **và** có thể override ở instance (vd cùng template crusher, dự án A cấp trọn, dự án B chỉ thay crusher và giữ feeder cũ). Đổi `supplied → existing` không xóa binding đã có; binding được giữ nhưng hạ thành tùy chọn và ghi lý do.
- Rule kiểm: slot `supplied` có port nối sang slot `existing` mà **không có** `interfaces` khai trên ranh giới đó → cảnh báo `LIB-W0xx` (thiếu giao diện ranh giới); `interfaces.required` chưa map → Problems như tín hiệu bắt buộc.
- Ranh giới trung thực: twin/ghost của thiết bị hiện hữu chỉ để định hướng; trạng thái hiển thị của nó chỉ lấy từ tín hiệu giao diện thật, không suy đoán.

### 7.2 Khởi tạo từ equipment list (on/off)
- Đối chiếu equipment/consumer list: slot có thiết bị tương ứng → on; không có → off. Ghép slot ↔ thiết bị là **gợi ý có bằng chứng**, kỹ sư xác nhận.
- Slot off: ẩn khỏi scene, behavior không chạy, **không đòi tag**, Problems không báo thiếu mapping; trạng thái off được ghi nhận như quyết định hợp lệ.
- Vi phạm cardinality/rule → diagnostic chặn lưu; không tự sửa.

### 7.3 Scale theo công suất
Chọn **size class rời rạc gần nhất** theo bảng của template; scale toàn tuyến chỉ cho bố trí (khoảng cách/elevation/port giữ quan hệ). Vượt dải → yêu cầu sinh variant **phía thư viện** (Q2), không scale méo tại dự án. Ngưỡng méo ±% theo họ: quyết định mở (§20).

### 7.4 Instance = base + overrides
```yaml
# twin/instance.yaml
schemaVersion: 1
base: { template: fixture.fx1-linear-line, version: 1.0.0, sha256: "…" }
parameters: { capacityTph: 600 }
overrides:                          # áp theo cơ chế §8; khóa theo id, không theo chỉ số mảng
  - { op: add, path: slots[id=conveyor].items, value: { id: BC03, eq: BC03, state: on }, reason: "theo equipment list rev B" }   # PD-3
  - { op: set, path: slots[id=conveyor].items[id=BC02].state, value: off, reason: "BC02 không có trong list" }
  - { op: set, path: slots[id=dustFan].state, value: off }
  - { op: set, path: slots[id=feeder].binding.equipment, value: AF01 }
```
Binding role → tag thật lưu ở `twin.yaml`/`equipment.yaml` theo cơ chế M2/M6 hiện có, **chỉ ghi sau xác nhận** (etag atomic + audit).

### 7.5 Framework fixture FX-1…FX-4 (D10)

| Fixture | Dạng mô phỏng | Kiểm cấu trúc | Mức trong P7.2 |
|---|---|---|---|
| FX-1 | Dây chuyền tuyến tính (kiểu crusher line) | chuỗi; R1, R2, T1, T2, L | **Trọn vòng**: list mẫu → on/off → gắn tag theo pattern → twin chạy |
| FX-2 | Vòng nghiền đứng (kiểu VRM) | chu trình `cycle`, R2, T1, T2 đứng | Schema + resolve instance + twin khối thô + behavior |
| FX-3 | Tháp nhiệt (kiểu preheater/calciner) | `levels`, mảng `indexPattern` N tầng × M nhánh, P, V | Schema + resolve + twin khối thô + lớp V từ role synthetic |
| FX-4 | Cooler + trống quay | mảng quạt có chỉ số, T1, R3, vòng khí `cycle` | Schema + resolve + twin khối thô + behavior (trọn vòng ở P7.8, PD-74) |

Mọi fixture synthetic, tên trung lập, dữ liệu list mẫu tự sinh có nhãn synthetic.

### 7.6 Nghiệm thu P7.2
Khởi tạo FX-1 từ template ra twin chạy đúng scale từ dữ liệu mẫu; FX-2…FX-4 validate strict 0 diagnostic, resolve instance (on/off phần tử mảng, chu trình khai báo), twin khối thô chạy behavior đúng tính tay; template v1 đóng băng chỉ sau khi cả bốn fixture đạt; slot off không đòi tag; label/scale qua converter, không label vô nghĩa (AF01 probe); instance diff round-trip; nâng template version → diff để duyệt, override không bị ghi đè; fork khi vượt ngưỡng; thư viện `@vcs/overlay` có test riêng đủ cho M8 tái dùng (§8.4). **CP-1:** instance **FX-1R** (FX-1 với feeder `existing`, chỉ crusher + băng xả `supplied`, 2 giao diện in/out) validate 0 diagnostic; slot `existing` không đòi tag, hiện ghost đúng nhãn; thiếu `interfaces` trên ranh giới → `LIB-W0xx`; override `scope` round-trip qua overlay; checklist sinh mục kiểm giao diện, không sinh mục kiểm thiết bị cho slot `existing`.

## 8. Cơ chế base + override diff dùng chung (D5)

### 8.1 Ngữ nghĩa
- `base = {kind, id, version, sha256}` ghim tuyệt đối; `resolve = apply(base, overrides)` thuần, tất định.
- Đường dẫn theo **khóa id** (`slots[id=x]`), cấm chỉ số mảng; `op: set, unset, add` (phần tử có id mới), `remove` (theo id). Mỗi override có `reason` (bắt buộc với remove/đổi binding).
- Override trỏ tới đường không tồn tại trong base → diagnostic, không bỏ qua.
- **Nâng base:** 3-way (base cũ, base mới, instance) → danh sách: tự áp (không xung đột), xung đột (cần quyết định), override thành thừa (base mới đã có cùng giá trị). Không tự áp gì khi chưa duyệt; kết quả duyệt ghi etag + audit.
- **Fork:** chỉ số lệch = số override cấu trúc / số node cấu trúc của base; vượt ngưỡng → khuyến nghị fork (base con có id/version riêng). Ngưỡng là quyết định mở (§20).

### 8.2 Ai dùng
M7: template instance (P7.2), element project-clone (P7.6), overlay native (P7.7, PD-65), bookmark dự án (P7.8, PD-80), template con (P7.9, PD-95). M8: IO scene ghép/kế thừa, kịch bản con kế thừa cha (P8.2/P8.3), sửa tay HMI chuyển đổi (P8.5, PD8-94). Ba cấp thư viện dùng cùng cơ chế để nâng cấp (§12).

### 8.3 Ngoài phạm vi overlay
Không merge tự động nội dung văn bản tự do; không diff GLB nhị phân (diff element ở mức manifest/node/anchor).

### 8.4 Test tối thiểu (thuộc P7.2)
Property: `apply(b, diff(b, x)) == x`; idempotent apply; thứ tự khóa không ảnh hưởng hash; 3-way trên ≥ 10 ca tính tay (gồm xung đột, xóa ở base, thêm trùng id); probe override path chỉ số mảng bị từ chối.

## 9. Gợi ý mapping và duyệt theo tầng tin cậy (P7.3)

### 9.0 Quyết định triển khai P7.3 (PD-10…PD-20, chốt 2026-12-29)

| Mã | Quyết định |
|---|---|
| PD-10 | P7.3 tách **P7.3a** (importer + profile + template Excel + thiếu/thừa), **P7.3b** (engine chấm điểm + ba tầng + duyệt hàng loạt + công cụ đo), **P7.3c** (duyệt cộng tác + luật local + biên bản); **G7.1 ký sau P7.3b**, P7.3c không chặn G7.1 |
| PD-11 | **Một engine** cho cả ghép slot ↔ thiết bị và role ↔ tag; kết quả ghép slot FX-1 của P7.2 giữ nguyên (test hồi quy) |
| PD-12 | Tầng **chắc** là **luật AND cứng** (§9.3); điểm chỉ xếp hạng và tách gợi ý/chưa rõ; không có ngưỡng điểm tầng chắc |
| PD-13 | Trọng số đặc trưng là **dữ liệu có version trong pack core**; mỗi đặc trưng xuất một dòng bằng chứng; mâu thuẫn nguồn **chặn tầng chắc** |
| PD-14 | Công cụ đo báo 4 số: precision tầng chắc, **số dòng chắc-sai**, độ phủ tầng chắc, thời gian duyệt (trừ nghỉ > 2 phút); `answer-key.yaml`; **chắc-sai = 0 trên bộ bẫy** là tiêu chí bắt buộc |
| PD-15 | Duyệt hàng loạt = một lần ghi atomic (etag), audit từng dòng, diff trước ghi, hoàn tác cả lô một thao tác; tag lệnh bị chặn khỏi lô **ở API** |
| PD-16 | Profile cột là dữ liệu; header thật chỉ thêm profile; thiếu header thật → NOT RUN, không chặn P7.3b; template Excel sinh từ schema list |
| PD-17 | Chỉ seed **từ điển chung** VI/EN/DE trong pack core (có version); thuật ngữ công ty ở track Content/P7.10 |
| PD-18 | Luật local 3 loại (hậu tố/tiền tố → role, thuật ngữ từ điển, alias cột); đề xuất khi sửa cùng kiểu ≥ 2 lần; không tự lên tầng chắc; xóa luật → tính lại tất định |
| PD-19 | File duyệt tách theo khu `twin/review/<zone>.yaml`; ghim nhận xét theo slot/item id + bookmark; witness/khách chỉ đọc + nhận xét; biên bản bằng engine báo cáo M6 |
| PD-20 | Ngân sách: 2 000 dòng IO × 200 slot chấm ≤ 3 s trên laptop văn phòng; vượt → OQ |

### 9.1 Nguồn vào
Consumer list, equipment list, IO list (M2 importer), instrument list; topology/C&E nếu có. Import list mới **tái dùng pipeline import M2** (profile cột, gợi ý header, preview, saved mapping); thêm profile consumer/equipment/instrument + template Excel chuẩn. Dữ liệu thật X-014; trước khi có dùng mẫu tổng hợp **gắn nhãn synthetic**, không báo cáo như dữ liệu thật.

### 9.2 Chấm điểm (tất định, giải thích được)
Không LLM/mạng. Bằng chứng: model khớp, semantic role khớp (từ `synonyms`/`descKeywords` M2 + pattern slot), kiểu/kind khớp, **unit + scaling khai báo đầy đủ**, công suất/kiểu khởi động (consumer list), tên/từ điển VI/EN/DE. Xếp hạng giảm dần; hòa → thứ tự ổn định theo id.

### 9.3 Ba tầng (Q3 + idea §15.4)

| Tầng | Điều kiện | Duyệt |
|---|---|---|
| **Chắc** | Khớp đồng thời tag + semantic role + kind/kiểu + unit + scaling có provenance không phải `default`; không mâu thuẫn nguồn; **không phải tag lệnh** | Hàng loạt một chạm, có diff trước ghi |
| **Gợi ý** | Khớp một phần, có bằng chứng | Từng dòng |
| **Chưa rõ** | Chỉ khớp tên / role `unclassified` / thiếu scaling | Từng dòng, hiển thị cảnh báo |

Mọi tag `controllerToPlant`/`operatorToController` → luôn duyệt từng dòng. **Tầng chắc là luật AND, không dùng ngưỡng điểm (PD-12)**; ngưỡng điểm duy nhất là ranh giới gợi ý/chưa rõ — mặc định synthetic, chốt lại ở G-C1.

### 9.4 Luật học theo dự án
Khi kỹ sư sửa gợi ý, VCS **đề xuất** luật local (vd hậu tố `_FB` = feedback); luật chỉ hiệu lực sau khi được duyệt, lưu trong dự án, xem/xóa được, không gửi ra ngoài.

### 9.5 Duyệt cộng tác
Chia theo khu/slot, hàng đợi từng dòng, ghim nhận xét trên 3D kèm góc nhìn, xung đột etag hiện diff cho người sau quyết, audit người/thời gian/lý do; witness/khách chỉ đọc + nhận xét; biên bản sinh từ nhận xét đã đóng. Dùng roles-lite M6 §3.4.

### 9.6 Phát hiện thiếu/thừa
Consumer không có slot/element; element không có tín hiệu; hai thiết bị cùng node; tag lệnh đã map mà feedback chưa map; slot on thiếu role bắt buộc → danh sách việc, không tự sửa.

### 9.7 Nghiệm thu P7.3
**Công cụ đo hoạt động** (D9, PD-14): báo precision, **số dòng chắc-sai (= 0 trên bộ bẫy — bắt buộc)**, độ phủ tầng chắc và thời gian duyệt; đo được tỉ lệ tầng chắc đúng không cần sửa và thời gian duyệt trên bộ list synthetic FX-1 (có cả ca bẫy: tên đúng sai scaling, polarity healthy, tag lệnh, role unclassified), xuất báo cáo số. Mục tiêu **> 90%** và **< 30 phút** là mục tiêu của track Content trên dữ liệu thật (G-C1), không phải tiêu chí đóng P7.3. Importer profile thiết kế theo **cấu trúc cột thật** (header-only do owner cấp, §21). Probe bắt buộc: không ghi khi chưa xác nhận, tag lệnh không vào hàng loạt, role sai/scaling thiếu không vào tầng chắc, phân quyền vai đúng, xung đột etag hiện diff.

### 9.8 Rule pack mapping cấp công ty (P7.10, CP-3)
Nâng luật local (§9.4) đã được duyệt ở nhiều dự án thành **rule pack** dùng chung (vd hậu tố/tiền tố tag, từ điển VI/EN/DE như LAUF/STOERUNG, quy ước theo khách hàng/nhà máy).
- **Thu thập:** export luật local đã duyệt từ dự án (chỉ luật + thống kê đúng/sai, **không** kèm tag/giá trị dự án); dự án khách cần owner cho phép export.
- **Đề cử:** luật đạt ngưỡng (đề xuất: đúng ở ≥ 3 dự án, 0 phản ví dụ chưa giải quyết) được đề cử; xung đột giữa luật → báo người duyệt, không tự chọn.
- **Phát hành:** rule pack qua governance P7.6 (review → standard), version, `classification: company`; dự án ghim version, nâng version → diff luật để duyệt.
- **Áp dụng:** luật từ rule pack chỉ nâng điểm **trong tầng gợi ý**; không một luật nào tự đưa tag lệnh lên tầng chắc; mọi gợi ý hiện luật nào đã áp + nguồn pack.
- **Nghiệm thu P7.10:** trên dữ liệu ≥ 3 dự án thật đã duyệt, so tỉ lệ tầng chắc đúng/thời gian duyệt có và không có rule pack ở một dự án hold-out; 0 dữ liệu dự án lọt vào pack (probe); tắt pack → kết quả trở về như trước (tất định).
- **Phụ thuộc:** P7.3, P7.6, và ít nhất 2–3 phase content đã xong (dữ liệu thật). Không chạy trên dữ liệu synthetic để kết luận hiệu quả.

## 10. Scene, tìm kiếm/preview, LOD, dòng liệu (P7.4)

### 10.0 Quyết định triển khai P7.4 (PD-21…PD-30, chốt 2026-12-29)

| Mã | Quyết định |
|---|---|
| PD-21 | Tách **P7.4a** (mặt bằng 2D + lắp scene + connector + chồng lấn), **P7.4b** (tìm kiếm/preview/so sánh thư viện), **P7.4c** (LOD ngữ nghĩa + hiệu năng 200 consumer + dòng liệu + CP-4) |
| PD-22 | 2D là **hình chiếu** cùng transform; kéo thả ghi override transform vào `instance.yaml` (overlay, etag/audit); không file layout riêng; **không gizmo 3D**; snap lưới 0,5 m, xoay 90°/15°, nút trả về vị trí theo luật |
| PD-23 | Connector v1 = **đường sơ đồ** vuông góc giữa port (nhãn "sơ đồ") ở 2D và 3D; hình duct/máng thật chỉ khi template có slot element; không auto-route |
| PD-24 | **Không đổi element schema** cho LOD; LOD xa = impostor hộp bao màu trạng thái; gần/trung = GLB + instancing + frustum culling; `lods[]` chỉ mở OQ nếu đo không đạt |
| PD-25 | LOD ngữ nghĩa theo **kích thước trên màn hình** + hysteresis ±15%; ưu tiên alarm/trip > chạy > thường; **nhãn alarm/trip không bao giờ ẩn** — chồng thì gom cụm |
| PD-26 | Máy đích yếu nhất = laptop GPU tích hợp P7.1 (K3) + tablet nếu có; scene chuẩn **200 consumer synthetic**; ngân sách M6; trần instance/tam giác chốt từ số đo P7.1 + P7.4c; tự hạ chất lượng 3 mức, HUD, khóa được |
| PD-27 | CP-4 là **lớp overlay theo role ở runtime twin**: màu nhiệt từ `limits` contract (P7.5 attributes ưu tiên khi có); rung minh họa khi quá tải/dòng vượt alarm; mức silo + vệt max 8 h + tấn ước tính khi có `capacityT` |
| PD-28 | **Giảm chuyển động** tắt rung + hạt; trạng thái luôn **icon + màu**; legend có đơn vị |
| PD-29 | Thumbnail thư viện dùng lại **golden P7.1** |
| PD-30 | **Hành trình người mới** là một E2E cố định và là chương tutorial |

- **Lắp scene** từ topology/port của template; 2D mặt bằng kéo thả trước, 3D dựng theo; kiểm chồng lấn bbox và báo, không tự đẩy.
- **Tìm kiếm/preview:** lọc kỹ thuật (role, công suất, kiểu khởi động, tín hiệu có sẵn, size, lifecycle), preview sống chạy behavior bằng giá trị giả (không ghi tag), so sánh variant cùng tỉ lệ + diff attribute + ngân sách; thumbnail sinh từ chính GLB trong pipeline gate.
- **LOD ngữ nghĩa:** xa = màu trạng thái + lỗi; trung = tên + giá trị chính; gần = tín hiệu sống/nameplate/LOTO; ưu tiên label alarm/trip > chạy > thường; hysteresis khi zoom; LOD hình học + instancing; chất lượng tự hạ có hiển thị mức đang dùng.
- **Dòng liệu minh họa:** hạt theo trạng thái chạy/tín hiệu lưu lượng nếu có; nhãn minh họa; không suy lưu lượng khi không có tag; lớp tách riêng, tắt không ảnh hưởng behavior; ngân sách hạt theo cấp máy.
- **Behavior minh họa mở rộng (CP-4):** (a) **màu theo nhiệt/trạng thái** từ role analog nhiệt (kiln/cooler/bạc đạn) — thang màu có legend + đơn vị, quá ngưỡng đổi màu + hotspot, ngưỡng lấy từ attribute có provenance hoặc mặc định có nhãn; (b) **rung minh họa** khi alarm quá tải/dòng cao — biên độ cố định, nhãn "minh họa", không thể hiện đo rung thật; (c) **mức silo/bin + vệt max trong ca + tấn ước tính** khi có dung tích khai báo (nhãn "ước tính"). Mọi behavior này khai theo role trong behavior template của element, tắt được theo lớp, có nhãn **minh họa** trong Help/twin; không behavior nào là bằng chứng FAT. Dùng cho kịch bản M8 (quá tải, silo đầy, quá nhiệt).
- **Nghiệm thu:** journey người mới import → twin đọc được label ở mọi mức zoom; ba behavior CP-4 chạy đúng theo giá trị tính tay trên FX-1/FX-4, tắt lớp không ảnh hưởng behavior khác, nhãn minh họa hiện đủ; scene **200 consumer** FPS đo trên máy đích yếu nhất thật; label alarm không bị che trong test journey.

## 11. An toàn/bảo trì, nameplate, checklist theo slot (P7.5)

### 11.0 Quyết định triển khai P7.5 (PD-31…PD-42, chốt 2026-12-29)

| Mã | Quyết định |
|---|---|
| PD-31 | Tách **P7.5a** (attributes + nameplate + kiểm chéo + QR), **P7.5b** (element v1.1 hazards/LOTO/bảo trì + chế độ xem an toàn + gate), **P7.5c** (checklist template → procedure M6, mục kiểm giao diện, punch theo slot) |
| PD-32 | **Element schema v1.1 additive** (`hazards`, `isolationPoints`, `maintenance`); file v1 vẫn hợp lệ; snapshot v1.1; 11 element có bộ phận quay tăng minor + qua gate lại; owner duyệt ảnh lớp an toàn |
| PD-33 | LOTO hai lớp: element khai **loại** điểm (điện/thủy lực/khí nén/cơ khí/trọng lực) + anchor + năng lượng tồn dư; dự án (attributes) gán **số hiệu** thật; gate: họ quay ≥ 1 hazard + ≥ 1 điểm cách ly điện; họ thủy lực/khí nén phải khai điểm xả năng lượng tồn dư |
| PD-34 | **Chế độ xem an toàn** riêng, banner "hỗ trợ huấn luyện/rà soát — không thay đánh giá rủi ro, không phải SIL/PL"; vùng hazard là khối tĩnh; không tính va chạm/rủi ro; kích thước synthetic có nhãn |
| PD-35 | `plant/attributes.yaml`: nhóm thuộc tính; mỗi giá trị provenance `{kind, ref, by, at}`; **ưu tiên nguồn theo nhóm là dữ liệu pack**; xung đột vượt dung sai → kỹ sư chọn; lịch sử chỉ ghi thêm; là nguồn ngưỡng ưu tiên cho CP-4 |
| PD-36 | Trường nameplate **bắt buộc tối thiểu theo họ** (motor, biến tần, instrument, van/damper) + **điểm đầy đủ thông tin** theo slot |
| PD-37 | Kiểm chéo (chỉ cảnh báo, dung sai là dữ liệu): FLA vs P/(√3·U·cosφ·η) ±10%; n < n_s = 120f/p và trượt ≤ 8%; công suất consumer vs equipment ±10%; ngưỡng alarm/trip trong dải đo |
| PD-38 | **P7.5 không làm OCR/AI**; chỉ nhập tay + import bảng datasheet có cấu trúc (profile P7.3). OCR/AI nháp dời sang **P7.6** (§12.5) |
| PD-39 | QR = base URL cấu hình + `/p/<project>/eq/<eq>`, trang chỉ đọc (cần quyền VCS); in nhãn PDF bằng engine báo cáo M6; không cloud |
| PD-40 | Checklist template khai bước theo role/family/archetype/interfaces, đúng kiểu bước M6; procedure sinh ra có `generatedFrom {template, version, hash, instanceHash}`; **sinh lại = version procedure mới + diff**, không sửa version đã dùng bởi phiên đã ký; slot off loại, `existing` chỉ mục giao diện |
| PD-41 | P7.5 chứng minh **FAT (ký)** và **SAT/loop-check** M6; kiểu phiên rehearsal ở **P8.4**; punch gắn slot/item, xem từ twin (chỉ đọc) |
| PD-42 | Datasheet/manual hãng ở `docs/vendor/`, `classification: customer`, cờ bản quyền; **không bao giờ vào pack** (probe xuất pack) |

### 11.1 Lớp an toàn/bảo trì
Element khai `hazards` (vùng quanh bộ phận quay, bề mặt nóng, điểm kẹp, khu rơi liệu: hình khối đơn giản + loại + khoảng cách), che chắn tháo được, điểm cách ly LOTO (điện/khí/thủy lực) + năng lượng tích còn lại, khoảng rút motor/bạc đạn, điểm móc cẩu + khối lượng, nhiệm vụ bảo trì. **Gate:** family có bộ phận quay thiếu hazards + điểm cách ly → không vào `standard`. Chế độ xem an toàn tách chế độ vận hành. Ghi rõ: hỗ trợ huấn luyện/rà soát, **không thay đánh giá rủi ro chính thức**.

### 11.2 Thuộc tính, nameplate, datasheet
`plant/attributes.yaml`: thuộc tính theo nhóm (định danh/công nghệ/cơ khí/điện/đo lường/điều khiển/an toàn/hiển thị/tham số behavior) + **provenance từng dòng** + nguồn ưu tiên theo nhóm (vd điện: datasheet > consumer list > mặc định); xung đột vượt dung sai → báo kỹ sư quyết, lịch sử giữ giá trị cũ. Nameplate số theo role (trường bắt buộc chốt trước P7.5). OCR/AI đọc nameplate/datasheet: **dời sang P7.6 (PD-38)** — P7.5 chỉ nhập tay + import bảng có cấu trúc. Kiểm chéo FLA↔kW/điện áp, tốc độ↔số cực. QR thiết bị mở trang thiết bị trong VCS (chỉ đọc). Manual hãng chỉ lưu trong dự án khách.

### 11.3 Checklist theo slot (D6)
- `checklistTemplates` trong pack: bước theo semantic role/family với kind **đúng tập M6 §9.8** (`auto | manual | measure | note | gate`); bước `auto` tham chiếu scenario template M6 §9.1 (vd `core.motor.trip_overload`).
- Template dây chuyền lắp bước theo slot + thứ tự khởi động; **sinh ra `fat/procedures/*.yaml`** chuẩn M6 (cùng engine phiên/punch/baseline/báo cáo). Slot off → bước tự loại, không báo thiếu.
- Ba bối cảnh dùng cùng procedure: diễn tập M8 (phiên **không ký**, nhãn rehearsal), FAT (phiên ký M6), hiện trường/SAT (loop-check M6). Không tạo engine checklist mới; nếu cần kind phiên mới (rehearsal) thì bổ sung ở P8.4 qua migration M6 có test.
- Punch gắn slot/equipment để bấm thiết bị trên twin thấy punch mở.

### 11.4 Nghiệm thu P7.5
Gate chặn element quay thiếu hazards/cách ly; nameplate đối chiếu IO list trên twin; procedure sinh từ template chạy được trong phiên FAT M6 trên dữ liệu mẫu (và kết nối được bởi M8 khi tới P8.4); OCR nháp không ghi khi chưa duyệt (probe).

## 12. Quản trị thư viện chung M7–M8 (P7.6, D4)

### 12.0 Quyết định triển khai P7.6 (PD-43…PD-57, chốt 2026-12-30)

| Mã | Quyết định |
|---|---|
| PD-43 | Tách **P7.6a** (vòng đời + đăng ký loại artifact + gate + duyệt + lệnh release), **P7.6b** (ba cấp, nâng/rollback, tác động ngữ nghĩa, drift/freeze, phân loại, bundle offline, advisory, clone dự án, khung hàng đợi yêu cầu), **P7.6c** (AI element nháp + OCR/AI nameplate nháp — ưu tiên P2, được NOT RUN với AI thật). G7.3 không chờ P7.6c |
| PD-44 | **Phương án C+.** Vòng đời theo **từng artifact**, quản lý ở **repo thư viện**; **pack phát hành là ảnh chụp bất biến** có `index.yaml` (state từng artifact) được bảo vệ bởi `SHA256SUMS`; **hash nội dung tách khỏi state** (thăng draft → standard không đổi hash, instance không drift); hai **kênh** `standard` (chỉ standard/deprecated) và `<id>-draft` (draft/review, nhãn rõ); **advisory chỉ hạ** (deprecated/recalled), không bao giờ nâng; nhiều version một artifact trong một pack; một lệnh release làm trọn |
| PD-45 | **Một interface đăng ký loại artifact** (schema, validate, gate, trích tham chiếu, diff ngữ nghĩa, đầu vào phân loại); đăng ký 4 loại M7 + **một loại fixture giả chỉ trong test** chứng minh M8 cắm được không sửa lõi; loại thật M8 ở P8.7 |
| PD-46 | Gate theo loại là điều kiện review → standard: element §6.3 + golden; template golden template + behavior + ngân sách; checklist validate kiểu bước M6 + sinh thử procedure. Báo cáo gate có hash, gắn vào bản ghi duyệt |
| PD-47 | `reviewers.yaml` là dữ liệu (loại/họ → người duyệt); **người duyệt ≠ tác giả**; owner được miễn có lý do ghi audit. Bản ghi duyệt = người + thời điểm + contentHash + hash báo cáo gate — **không phải chữ ký pháp lý** (OQ-662 giữ) |
| PD-48 | Semver artifact: patch = hình/ảnh, không đổi anchor/port; minor = additive; **major** = xóa/đổi anchor/port/slot. Nâng trong major qua preview; lên major cần migration tường minh hoặc giữ bản cũ |
| PD-49 | Pack giữ bản cũ đang được dùng (deprecated) ít nhất qua một major pack; instance ghim version không còn → **drift** tường minh, chọn **migrate** hoặc **freeze** (chép artifact cũ vào `packs/` dự án, nhãn "frozen") |
| PD-50 | Tác động ngữ nghĩa khi nâng (bổ sung preview M6.5): element → instance/slot/binding/anchor; template → **3-way `@vcs/overlay`**; checklist → procedure cần sinh lại (version mới, PD-40). Không tự áp; rollback = ghim lại, một thao tác |
| PD-51 | **Phân loại lan theo nguồn**: đầu vào `customer` ⇒ artifact `customer`; hạ xuống `company` chỉ khi người duyệt **giải phân loại có lý do** và provenance không còn đầu vào customer. Pack core chỉ core; company ⊇ core + company; pack customer **chỉ cài cấp dự án** |
| PD-52 | Clone element cấp dự án = base + diff overlay trên **trường không phải hình học** (anchor/port/metadata/hazard), trong `packs/` dự án, nhãn "dự án — chưa kiểm định"; đổi hình học → hàng đợi yêu cầu (Q2); đề cử lên company qua hàng đợi + gate + giải phân loại |
| PD-53 | **Bundle offline**: zip nhiều pack + advisories + chỉ mục + preview + `SHA256SUMS` + release note **in hash gốc** để đối chiếu qua kênh khác; nhập qua Library Manager; không mạng |
| PD-54 | Hàng đợi yêu cầu element (§15.5): P7.6 làm **khung** (schema, máy trạng thái, kiểm trùng, API tạo, màn tồn đọng chỉ đọc); P7.C0 vận hành, SLA chốt ở P7.C0 |
| PD-55 | AI: adapter thay được; **mặc định không gọi ra ngoài**; dữ liệu `customer` luôn chặn trừ khi owner cho phép theo dự án (audit); test bằng **AI giả tất định**; element AI ≥ 1 kích thước thật + gate §6.3; OCR chỉ ra nháp có trích dẫn vị trí, kỹ sư duyệt mới ghi |
| PD-56 | `deprecated`: mở được + banner, không gợi ý cho dự án mới; `archived`: ẩn khỏi duyệt nhưng dự án đã ghim vẫn mở; **không xóa vật lý qua UI** (OQ-664 giữ) |
| PD-57 | **Ký FAT được** khi dự án dùng artifact draft/review/deprecated/recalled/clone/frozen; báo cáo FAT có mục **"Trạng thái thư viện"** liệt kê nổi bật ở trang tóm tắt + `library-state.json` trong gói FAT (có hash) |

### 12.1 Một hệ cho mọi artifact
Xây trên pack M6.5. Loại artifact đăng ký qua `provides`: M7 — `roleRegistry`, `twinElements`, `twinTemplates`, `checklistTemplates`; M8 sẽ đăng ký — `signalPrimitives`, `sensorModels`, `injectorProfiles`, `ioScenes`, `scenarioTimelines`, `campaigns`, `environmentProfiles` (tên chốt ở spec M8). **Không** tạo hệ quản trị thứ hai trong M8.

### 12.2 Vòng đời
`draft → review → standard → deprecated → archived`. Chỉ `standard` hiện mặc định khi khởi tạo dự án; `draft` dùng được với nhãn; `deprecated` không xóa — dự án đã ghim mở đúng bản cũ. Chuyển review → standard cần gate của loại artifact (element: §6.3; template: golden template + behavior test + ngân sách; M8: gate kịch bản) + **người duyệt chịu trách nhiệm theo họ/loại**.  
Từ v0.9 (PD-44): trạng thái là của **artifact@version**, ghi ở `lifecycle/` repo thư viện; pack đã cài không đổi trạng thái tại chỗ — đổi trạng thái = phát hành pack mới (patch) hoặc advisory (chỉ hạ). `recalled` là advisory mức nặng của deprecated, không phải state mới.

### 12.3 Ba cấp và nâng cấp
core = built-in, company = workspace `libraries/`, project = `packs/` (ưu tiên dự án > workspace > built-in, M6.5). Dự án ghim version trong `packs.lock.yaml`; bản mới → diff tác động (M6.5 preview diff/impact) + 3-way cho instance (§8) → duyệt mới áp; rollback = ghim lại bản cũ, một thao tác. Tương thích chéo khai trong pack (`requires` schema/registry version; M8 injector × element version) — lệch báo tường minh trước cài.

### 12.4 Phân loại dữ liệu và offline
`classification: core | company | customer`; pack xuất **lọc theo phân loại** (dữ liệu customer không lọt pack company/core — probe tự động). Offline mặc định: pack + chỉ mục + preview trong kit; cập nhật qua file/USB/LAN kiểm hash; không mạng bắt buộc. Element là dữ liệu: validator chặn tham chiếu ngoài, extension lạ, mã thực thi (M6.5 đã có danh sách từ chối).

### 12.5 AI sinh element nháp
Đầu ra là `parts.yaml` + script parametric (không mesh trần), chạy phía thư viện; vòng render → kiểm số → sửa → kỹ sư duyệt; **qua đúng gate §6.3, không ngoại lệ**; bắt buộc ≥ 1 kích thước thật; nhãn nguồn AI + đầu vào + người duyệt; dữ liệu khách không gửi dịch vụ ngoài khi chưa được phép.  
**OCR/AI nameplate/datasheet (PD-38, nhận từ P7.5):** chỉ tạo **nháp thuộc tính** kèm trích dẫn vị trí trong tài liệu; chạy phía thư viện hoặc tùy chọn bật; dữ liệu khách không gửi ra ngoài khi chưa được phép; kỹ sư duyệt mới ghi vào `attributes.yaml`.

### 12.6 Nghiệm thu P7.6
**Bổ sung v0.9:** pack release tất định (cùng đầu vào → cùng byte); thăng draft → standard không làm instance drift; advisory cố nâng state bị từ chối; drift → migrate/freeze chạy được; loại artifact giả cắm được không sửa lõi; probe phân loại (customer không vào company/core, pack customer không cài workspace); bundle nhập offline + đối chiếu hash gốc; báo cáo FAT liệt kê artifact chưa standard (PD-57).  
Cài/nâng/rollback pack trên máy sạch offline; pack sai hash bị từ chối; mapping/instance cũ giữ nguyên hoặc báo lệch tường minh khi nâng; dữ liệu customer không lọt pack xuất; một element AI đi trọn draft → standard qua gate (hoặc ghi NOT RUN nếu không có đầu vào hợp lệ).

## 13. Nhập native E3D/Inventor (P7.7 = framework; pilot đo thật = Content)

### 13.0 Quyết định triển khai P7.7 (PD-58…PD-72, chốt 2026-12-30)

| Mã | Quyết định |
|---|---|
| PD-58 | Tách **P7.7a** (công cụ chuyển đổi + định dạng trung gian + fixture + chỉ số), **P7.7b** (khớp object ↔ equipment + overlay + mức A/B/C + fit), **P7.7c** (re-import + diff + báo cáo đo cho P7.C9) |
| PD-59 | Chuyển đổi **ngoài runtime**, trên **host kỹ thuật offline** (build host P7.1, Blender 4.5.14 LTS), CLI `vcs-native`; đầu ra là pack chỉ dữ liệu; server VCS chỉ đọc. Q2 giữ nguyên: user cuối không cài Blender, không sinh GLB ở runtime |
| PD-60 | Đầu vào: **IFC4 chính**, **STEP AP242 phụ**, **định dạng trung gian chuẩn** = IFC4 **hoặc** GLB + sidecar `vcs.native-attributes/1` (id, tag, loại, bbox, thuộc tính — idea §12.2). Định dạng trung gian là **đích cho converter tương lai** từ dữ liệu công ty (E3D, Inventor, Navisworks → P7.C10). STL khối tổng chỉ cho kịch bản S3. NWD/JT/FBX/Tekla native không là đầu vào trực tiếp của P7.7. Khả năng export thật `VERIFY` ở P7.C9 |
| PD-61 | IfcOpenShell + OpenCascade + Blender, ghim version trên build host; **bảng giấy phép owner duyệt trước khi code** (chưa coi là đã duyệt) |
| PD-62 | Pack `packs/native-<area>/` (GLB + `native-map.yaml` + `build-meta.yaml`), `classification: customer`; không vào core/company (probe PD-51); file nguồn không sửa, chỉ lưu hash |
| PD-63 | Khớp object ↔ equipment **dùng lại `@vcs/suggest`** (P7.3) với đặc trưng tag/vị trí/kích thước/loại; tầng chắc = luật AND; duyệt lô, audit, hoàn tác |
| PD-64 | **Mức thay thế theo idea §12.4**, chọn theo slot, mặc định theo họ (dữ liệu catalog), user đổi khi duyệt: **A — phủ phần chuyển động** (giữ vỏ/khung native, thay rotor/con lăn/cánh quạt bằng node thư viện có pivot + behavior, ẩn hình động native nếu tách được; crusher, conveyor, fan, feeder); **B — thay toàn thiết bị** (ẩn native, đặt element thư viện fit theo bbox + port; motor, pump, valve, consumer chuẩn); **C — native tĩnh + phủ thông tin** (label/hotspot/mức/màu trạng thái; kết cấu, duct, vỏ tank/silo, ống). A không tách được phần động → **hạ B** có báo cáo (idea §12.9) |
| PD-65 | Overlay `twin/native-overlay.yaml` (`vcs.native-overlay/1`) qua `@vcs/overlay`, khóa theo `objectKey`; không sửa nguồn/GLB |
| PD-66 | Khóa re-import: IFC GlobalId → đường dẫn product STEP → id sidecar → tag → hash hình học; diff 6 loại (không đổi, di chuyển, đổi hình, đổi tên/tag, mới, mất); đổi hình = cần kiểm; mất = mồ côi; không áp lặng; giữ pack cũ để quay lại |
| PD-67 | Mức A dùng các node `dynamic: true` (pivot, axis) của element v1 — **không đổi schema**; element không tách dùng riêng được → slot dùng B, ghi OQ |
| PD-68 | Ngân sách K4: ≤ 20k tam giác/object (lớn ≤ 40k), ≤ 2 MB/GLB; scene theo P7.4 (impostor LOD xa); vượt → báo, không cắt lặng |
| PD-69 | Fit B: anchor/port + trục, scale từng trục, méo ≤ **15 %** cho synthetic (PD-9; idea §12.5 đề xuất 15–20 %; chốt cuối ở P7.C9/G-C1); vượt → cảnh báo + yêu cầu element (§15.5); không méo lặng |
| PD-70 | Fixture synthetic tất định: **S1** IFC4 có cấu trúc/tag; **S2** STEP rời vô danh + **S2-G** GLB + sidecar; **S3** khối tổng; **S1′** bản sửa cho re-import; mỗi fixture có answer-key |
| PD-71 | Công cụ đo 8 chỉ số (tên/tag còn lại, khớp tầng chắc + precision, tam giác/dung lượng trước–sau, % phần động tách được, tỉ lệ A→B, thời gian duyệt, kết quả re-import, cảnh báo ngân sách); số đo synthetic **không kết luận khả thi** |
| PD-72 | Dữ liệu khách xử lý offline, không dịch vụ ngoài; nguồn + pack sinh ra `customer`; xóa theo chính sách giữ dự án |

**P7.7 (framework):** pipeline nhập IFC4/STEP/định dạng trung gian (giữ hierarchy) → tessellation/giảm hình → overlay pivot/trục/anchor trong dự án, ghép element thư viện mức A/B/C, re-import giữ mapping theo khóa ổn định (PD-66) — chứng minh trên **mô hình synthetic dựng riêng** (FX-1 xuất ra theo 3 kịch bản: hierarchy + tên, rời vô danh, khối tổng; + bản sửa cho re-import — PD-70). Không kết luận khả thi native từ mẫu này. Plan: `docs/plans/P7.7.md` rev 1.  
**Pilot đo thật (track Content, X-011):** một khu vực thật xuất 2–3 cách (IFC/STEP giữ hierarchy, STEP rời, khối tổng) + equipment/consumer list; đo % object còn tên/tag, % khớp tự động, tam giác/dung lượng trước/sau giảm, bộ phận động tách được hay không, thời gian duyệt; thử ba mức thay thế A/B/C (idea §12.4, PD-64); overlay pivot/trục/anchor lưu trong dự án, **không sửa model gốc**; re-import bản sửa giữ mapping theo khóa ổn định. Đầu ra: báo cáo số đo + **quyết định phạm vi lai native** cho owner. Không có X-011 → phase không bắt đầu; không dùng model tổng hợp để kết luận.  
**Converter dữ liệu công ty (P7.C10, đề xuất):** E3D/Inventor/Navisworks → định dạng trung gian PD-60; plan khi tới lượt sau P7.C9 (§15.4).

## 14. Fixture thứ hai trọn vòng + Help/tutorial/kit (P7.8)

### 14.0 Quyết định triển khai P7.8 (PD-73…PD-86, chốt 2026-12-31)

| Mã | Quyết định |
|---|---|
| PD-73 | Tách **P7.8a** (FX-4 trọn vòng + đo tái dùng), **P7.8b** (bookmark + demo quá trình FX-4 + nội dung M8 FX-4), **P7.8c** (Help/tutorial/kit trọn M7 + ma trận bao phủ + kit Windows thật). G7.3 ký khi P7.6a/b, P7.7, P7.8 đạt (P7.6c không chặn) |
| PD-74 | Fixture thứ hai trọn vòng = **FX-4** (cooler + trống quay): gần M9, M8 cần (PD8-59, PD8-76, E8/E11), phủ mảng `indexPattern`, `cycle`, R3, T1 |
| PD-75 | "Trọn vòng" FX-4 = list mẫu → on/off (cả từng quạt) → gợi ý + duyệt P7.3 → twin element đầy đủ → scene/LOD/CP-4 (P7.4) → attributes/an toàn/checklist → procedure FAT (P7.5) → phát hành qua governance (P7.6) |
| PD-76 | Dữ liệu mẫu: **22 quạt cooling** (số lượng theo cấu hình polytrack® tiêu chuẩn — owner cấp; tên/tag/thông số khác synthetic, tên dự án không vào fixture/pack), **3 quạt off**; bẫy như FX-1 + bẫy mảng (lệch định dạng chỉ số, trùng chỉ số, thiếu consumer); answer-key. Scene FX-4 theo ngân sách **M6 §12.3**, instancing bắt buộc cho mảng quạt |
| PD-77 | Không dựng element mới nếu không bắt buộc; thiếu → element tạm + yêu cầu vào hàng đợi (PD-54); bắt buộc → tối đa **2** element synthetic qua pipeline + gate P7.1 |
| PD-78 | Mục tiêu **0 thay đổi schema** (ngoài PD-80); buộc phải sửa → migration có test + hồi quy FX-1 + ghi phát hiện "tái dùng chưa trọn"; cấm sửa lặng |
| PD-79 | Chỉ số tái dùng **chính**: R1 dòng code thay đổi trong `packages/*`, `apps/*` (trừ test/fixture/dữ liệu pack) từ tag `p7.8-baseline`; R2 số thay đổi schema. Phụ: R3 artifact dữ liệu mới, R4 element mới. Thời gian dựng chỉ ghi tham khảo |
| PD-80 | Bookmark cấp template = `bookmarks[]` trong **template schema v1.1** (additive, §7.1); bookmark dự án ở `twin/bookmarks.yaml` (overlay) |
| PD-81 | Camera **tương đối slot** (target slot + azimuth/elevation + khoảng cách theo bội đường chéo bbox) + lớp + LOD + slot chọn; slot off/xóa → cảnh báo + góc tổng quan; id lạ → diagnostic |
| PD-82 | Tutorial, bước checklist (`bookmark` tùy chọn) và sự kiện `view` M8 tham chiếu bookmark theo id |
| PD-83 | Demo quá trình FX-4 (PD8-59) = block `underGratePressure` **cấu hình từ khối có sẵn** Process Model Kit M6 (nhãn synthetic, `modelApproved: false`); injector tụt áp dưới ghi, đổi chiều dày lớp; Kit thiếu khối → OQ + NOT RUN; **không** viết model mới (§2 #14 giữ nguyên) |
| PD-84 | Nội dung M8 FX-4: scene `normalRun`, `fanTrip-ready`; FX-4 là `gateFixture` (PD8-76); E8/E11 dùng role FX-4; qua governance |
| PD-85 | Ma trận bao phủ tính năng P7.0–P7.8 ↔ Help ↔ tutorial ↔ E2E/probe; ô trống có waiver; CI kiểm link; journey người mới + nhánh FX-4 |
| PD-86 | Kit offline cài trên **Windows sạch** (laptop K3 hoặc tương đương): phiên bản Windows, log, hash, ảnh walkthrough, FPS FX-4; không có máy → NOT RUN + waiver. Kit là **một kit VCS chung M7+M8** (M8 PD8-129) |

Nâng một fixture khác loại (**FX-4** cooler + trống quay — gần M9) lên **trọn vòng** như FX-1, dùng lại contract/pipeline/gate/overlay **không sửa schema** (ngoài PD-80); nếu phải sửa → migration có test, không vá lặng. Đo tái dùng khung bằng R1/R2 (PD-79). **Bookmark góc nhìn (CP-5):** lưu camera + lớp hiển thị + LOD + slot được chọn thành bookmark có ID trong dự án/template; bài tutorial, bước checklist và kịch bản M8 tham chiếu bookmark để học viên mở đúng cảnh; bookmark theo slot id (không theo tọa độ tuyệt đối) nên vẫn đúng khi scale/đổi size class; bookmark trỏ slot off/đã xóa → cảnh báo, không lỗi im. Tutorial/Help/kit trọn M7, ma trận bao phủ, walkthrough người mới, kit chạy trên Windows thật có bằng chứng. Plan: `docs/plans/P7.8.md` rev 1.

## 14A. Template Builder (P7.9)

### 14A.0 Quyết định triển khai P7.9 (PD-87…PD-105, chốt 2026-12-31)

| Mã | Quyết định |
|---|---|
| PD-87 | **G7.4 chỉ dùng synthetic** (D9). Dựng lại P7.C1 bằng builder (nguồn A2 từ dự án crusher thực tế) chuyển thành **điều kiện G7 ký đóng M7**, kiểm sau G-C1 |
| PD-88 | Chia **P7.9a** (lõi headless: lệnh, validate theo bước, liệt kê tổ hợp, diff + semver, lõi chống rò, schema v1.2, CLI), **P7.9b** (UI, nguồn C và B, gắn checklist/M8/bookmark, preview, placeholder), **P7.9c** (nguồn A1/A2, gate golden template, fixture mới, e2e); G7.4 sau P7.9c |
| PD-89 | Kiến trúc: `@vcs/template-builder` thuần + CLI `vcs template …` + UI mỏng; mọi thao tác UI = **lệnh có kiểu** → patch overlay → validate strict → ghi etag + audit + ops-log; undo/redo; nguồn sự thật là YAML trong repo thư viện; **không có model/database thứ hai** |
| PD-90 | Phụ thuộc bổ sung: **P7.8** (FX-4 trọn vòng, bookmark v1.1), **P8.7** (loại artifact M8, `applicableArtifacts()` PD8-84), P7.3 (engine chấm điểm cho A2) |
| PD-91 | Nguồn A tách **A1** (dự án đã khởi tạo từ template: thăng override chọn lọc) và **A2** (dự án chưa có template: tổng quát hóa từ list/binding/twin bằng engine P7.3 chạy ngược). Dự án M0–M6 sinh từ idea, không phản ánh thực tế → **không dùng làm nguồn/fixture**; dựng **fixture synthetic hoàn toàn mới**: FX-1I (A1), FX-1P (gói dự án tham chiếu mô phỏng dự án thực tế, header theo §21), FX-4P (dãy 22 quạt) |
| PD-92 | Tag → pattern tất định: tách token theo bảng phân cách cấu hình được; token trùng equipment ID → `{EQ}`; số chạy liên tiếp trong mảng → `{n:0k}` + `indexPattern`; hậu tố giữ khi cùng role ở ≥ 2 thiết bị; pattern phải **sinh lại 100% tag nguồn** hoặc khai ngoại lệ (lưu ở dự án nguồn); bằng chứng không lưu vào template. Bảng phân cách công ty chốt ở G-C1 |
| PD-93 | Chống rò: denylist tự trích từ dự án nguồn (tag, equipment ID, tên khách/dự án/site, đường dẫn, giá trị số, mã datasheet, văn bản tự do), **chỉ lưu trong dự án nguồn**; văn bản tự do mặc định bỏ, thay text sinh từ role; giá trị số → tham số default synthetic; probe chuẩn hóa trên template/overlay/ops-log/preview/pack/báo cáo gate; test bằng **canary**; 1 canary lọt → gate chặn; đầu ra A mặc định `customer` (PD-51) |
| PD-94 | P7.9 làm **1 dự án nguồn**; gộp ≥ 2 dự án để suy option group là P2 (OQ-P79-4) |
| PD-95 | Template con lưu **overlay** trong repo (base ghim); pack phát hành **bản phẳng + `derivedFrom`** kèm overlay để 3-way; instance ghim hash bản phẳng; **kế thừa sâu tối đa 1**; lệch > ngưỡng fork (PD-9) → khuyến nghị fork |
| PD-96 | Nâng template cha → 3-way → kỹ sư duyệt → **version mới của template con**; không lan tự động xuống instance (instance nâng theo PD-50) |
| PD-97 | UI dạng **form + bảng**; đồ thị topology **chỉ xem**, tự bố trí; preview 3D; canvas kéo thả là P2 sau đóng M7 |
| PD-98 | Thiếu element → `requestElement` (hàng đợi PD-54) + `request:<id>` trong `allowedElements`, **chỉ ở draft**; preview khối bbox "chờ element"; gate chặn lên review; element phát hành → đề xuất thay bằng diff |
| PD-99 | Trần **64 tổ hợp option group hợp lệ sau rule**; tập kiểm = tổ hợp × biên size class × min/max cardinality; resolve + validate toàn bộ; behavior test tổ hợp default/min/max; ngân sách scene + golden render tổ hợp lớn nhất và default; vượt trần → lưu draft được, gate chặn |
| PD-100 | Template schema **v1.2 additive**: `rehearsal[]` tham chiếu artifact M8 có version (chọn qua `applicableArtifacts()`), không chép nội dung; cùng `derivedFrom` (PD-95) và `request:` (PD-98) |
| PD-101 | Diff ngữ nghĩa theo id; builder **đề xuất mức semver** theo PD-48 (xóa/đổi slot, port, role → major; thêm → minor; hình thức → patch); người dùng chỉ được nâng mức |
| PD-102 | Preview sống với list sinh từ `tagPattern` hoặc list nạp; **probe khứ hồi** trong gate: template → list sinh → khởi tạo → mọi slot on, 0 diagnostic |
| PD-103 | Tương đương = **hash đồ thị resolve dạng chuẩn** (slot, role, signals, topology, scope, interfaces) trùng trên toàn tập kiểm PD-99; khác biệt được phép khai `equivalence-exceptions.yaml` |
| PD-104 | Commit builder mang trailer `Authored-By: vcs-builder` + hash ops-log; CI kiểm tệp template nghiệm thu = replay ops-log; một draft/template id tại một thời điểm (etag) |
| PD-105 | **Track Content: template mỗi loại dự án/máy dựng từ dự án thực tế đã làm** — owner chọn ≥ 1 dự án tham chiếu/loại (theo tiêu chí §15.6); nhập vào VCS như dự án `customer` (importer P7.3, native nếu có, element thiếu → hàng đợi) → **builder A2** → probe chống rò + giải phân loại có lý do → template `company`. Dự án thứ hai cùng loại (nếu có) dùng kiểm độc lập; chỉ một dự án → kiểm trên dự án nguồn, ghi "không độc lập". Nguồn B/C bổ sung |

**Mục tiêu:** công cụ để kỹ sư dựng **template dự án mẫu dùng lại** mà không viết YAML tay, theo ba nguồn (nguồn A gồm A1/A2 — PD-91):

| Nguồn | Luồng | Điểm khó phải xử lý |
|---|---|---|
| **A. Từ dự án đã làm** (A1 dự án đã khởi tạo từ template; A2 dự án chưa có template — nguồn chính của track Content, PD-105) | Dự án VCS hoàn chỉnh (twin, equipment/IO, binding, scene, kịch bản, checklist) → **tổng quát hóa**: equipment ID → slot; tag thật → `tagPattern`; thiết bị lặp → mảng `indexPattern`; kích thước → `sizeRule`/tham số; thiết bị tùy dự án → `optionGroups` | Tách dữ liệu dự án/khách khỏi cấu trúc: mọi giá trị đặc thù (tag, tên khách, giá trị đo, datasheet khách) phải bị gỡ hoặc tham số hóa; **probe chống rò dữ liệu customer** bắt buộc |
| **B. Từ template khác** | Chọn template gốc → tạo **template con** bằng `@vcs/overlay` (base ghim + diff) hoặc **fork** khi lệch quá ngưỡng (Q5) | Kế thừa có ghim version; nâng template cha → 3-way diff cho template con, không tự áp |
| **C. Từ thư viện** | Ghép slot từ element/archetype thư viện, nối port/topology, khai level, mảng, option group, rule, checklist, scene/kịch bản M8 | Tổ hợp option phải hữu hạn, kiểm được |

**Chức năng tối thiểu:** editor slot (role công nghệ, cardinality, `indexPattern`, `allowedElements`, signals/semantic role, `tagPattern`, `stateProfile`, level); editor topology/port + cycle; editor option group + rule (engine expr hiện có); bảng size class/tham số; gắn checklist template (P7.5) và nội dung diễn tập M8 (scene/kịch bản khai `appliesTo` theo role); **preview sống** instance với list mẫu; diff giữa hai version template.  
**Kiểm định template (golden template):** validate strict; liệt kê và resolve **mọi tổ hợp option group** trong trần cấu hình (vượt trần → buộc giảm hoặc tách template); behavior test theo role; ngân sách scene cho tổ hợp lớn nhất; render golden; checklist sinh procedure M6 hợp lệ; kiểm lọt dữ liệu customer. Qua gate → lifecycle review → standard qua governance P7.6 (§12).  
**Ranh giới:** builder **không** sinh hình học mới — thiếu element → tạo **yêu cầu thư viện** (hàng đợi cho pipeline Blender phía thư viện, Q2); không chạy Blender/AI trên máy user; không sửa template `standard` tại chỗ (luôn version mới); template từ dự án khách mặc định `classification: customer` cho tới khi owner duyệt chuyển `company`.  
**Nghiệm thu P7.9 (G7.4, synthetic — PD-87):** dựng lại FX-1 theo bốn đường A1 (FX-1I), A2 (FX-1P), B, C — tương đương FX-1 gốc theo PD-103 (khác biệt khai rõ); FX-4P suy `indexPattern` 22 quạt, pattern sinh lại 100% tag trừ ngoại lệ khai; **0 canary** lọt vào template/overlay/ops-log/preview/pack/báo cáo gate; khởi tạo lại dự án từ template A2 không lọt giá trị gốc; template con FX-4 qua overlay, nâng cha → 3-way đúng, con lên version mới; FX-1R dựng bằng builder đúng `scope`/`interfaces`; 65 tổ hợp bị chặn, 64 qua; placeholder `request:` bị gate chặn; e2e UI không sửa YAML tay (PD-104). **Dựng lại P7.C1 bằng builder** kiểm ở G7.  
**Phụ thuộc:** P7.2 (schema/overlay), P7.3 (engine chấm điểm — A2), P7.5 (checklist), P7.6 (governance), **P7.8** (FX-4 trọn vòng, bookmark), P8.3 (scene/kịch bản), **P8.7** (loại artifact M8, `applicableArtifacts()`). Được dùng cho mọi phase content từ P7.C2 và để dựng lại P7.C1 (PD-105). Plan: `docs/plans/P7.9.md` rev 2.

## 15. Lộ trình xen kẽ M7–M8 (D7) và cổng G7

### 15.1 Thứ tự

| Bước | Phase | Phụ thuộc | Cổng sau bước | Tài liệu (2026-12-31) |
|---|---|---|---|---|
| 1 | **P7.0** contract + registry | Q1–Q6, D1–D3 | — | Plan P7.0 rev3 ✓ |
| 2 | **P7.1** pipeline + gate + đợt archetype ∥ **P8.0** primitive/sensor + spike controller-mode (D8) | P7.0 | **G7.0**, G8.0a (primitive) | Plan P7.1 rev1 ✓ · Plan P8.0 rev1 ✓ + checklist (M8 spec v0.4) |
| 3 | **P7.2** template + `@vcs/overlay`; FX-1 trọn vòng, FX-2…FX-4 schema + twin khối thô | P7.0, P7.1 | — | Plan P7.2 rev1 ✓ + checklist |
| 4 | **P7.3** gợi ý mapping ∥ **P8.1** injector theo role | P7.2 | **G7.1** (giá trị lõi M7), G8.0 | Plan P7.3 rev1 ✓ + checklist · Plan P8.1 rev1 ✓ + checklist (M8 spec v0.5) |
| 5 | **P8.2** IO scene → **P8.3** timeline/campaign | P8.1, overlay | G8.1 | Plan P8.2, P8.3 rev1 ✓ + checklist (M8 spec v0.7) |
| 6 | **P8.4 tối thiểu** diễn tập ba cửa sổ (checklist mẫu) | P8.3, P7.2 | G8.2 (tối thiểu) | Plan P8.4 rev1 ✓ + checklist (P8.4a; P8.4b sau P7.5) (M8 spec v0.8) |
| 7 | **P7.4** scene/LOD/flow → **P7.5** an toàn/nameplate/checklist | P7.1–P7.3 | **G7.2**; nâng P8.4 lên checklist đầy đủ | Plan P7.4, P7.5 rev1 ✓ + checklist |
| 8 | **P7.6** governance (+ phần P8.7 hợp nhất) | P7.1, P7.4 | — | Plan P7.6 rev1 ✓ + checklist · Plan P8.7 rev1 ✓ + checklist (M8 spec v0.9) |
| 9 | **P7.7** native (synthetic) · P8.5 WinCC · P8.6 nhiễu/historian | P7.1, P7.4; P8.5a không cần X-015, P8.5b/c cần X-015 (owner xác nhận đủ 2026-12-30); P8.6a/b không cần X-010, P8.6c cần X-010 | — | Plan P7.7 rev1 ✓ + checklist (M7 spec v1.0) · Plan P8.5 rev1 ✓ + checklist (M8 spec v1.0) · Plan P8.6 rev1 ✓ + checklist (M8 spec v1.1) |
| 10 | **P7.8** FX thứ hai trọn vòng · **P8.8** tại site/từ xa + kit | P7.2–P7.6; P8.8: P8.4, P8.7 | **G7.3**, G8.3 | Plan P7.8 rev1 ✓ + checklist (M7 spec v1.2; gồm demo quá trình FX-4 — PD8-59) · Plan P8.8 rev1 ✓ + checklist (M8 spec v1.2) |
| 11 | **P7.C0** generic equipment library ∥ **P7.C1** template content đầu tiên (thủ công qua pipeline, từ dự án crusher thực tế — PD-105, chọn theo §15.6) | G7.1, G8.2 | **G-C0**, **G-C1** | Viết khi tới lượt (Content) |
| 12 | **P7.9** Template Builder (G7.4 synthetic; dựng lại P7.C1 bằng builder A2 thuộc G7 — PD-87) | P7.2, P7.3, P7.5, P7.6, P7.8, P8.3, P8.7 | **G7.4**; sau G-C1 → **G7 ký đóng M7** | Plan P7.9 rev2 ✓ + checklist (M7 spec v1.5) |
| 13+ | **P7.C2…P7.C7** template theo loại dự án, mỗi loại một phase, dựng bằng builder A2 từ dự án thực tế (PD-105, chọn theo §15.6) | P7.9, P7.C0 | G-Cn (sau đóng M7) | Viết khi tới lượt |
| 14 | **P7.C8** template gói retrofit/brownfield (builder A2 từ dự án dịch vụ thực tế) | P7.9, ≥ 1 template loại dự án tương ứng | G-C8 | Viết khi tới lượt |
| 15 | **P7.10** rule pack mapping cấp công ty | P7.3, P7.6, ≥ 2–3 phase content xong | G7.5 (sau đóng M7) | Viết khi tới lượt |
| bất kỳ | **P7.C9** pilot native đo thật | P7.7 + dữ liệu X-011 | G-C9 | Viết khi tới lượt |
| sau P7.C9 | **P7.C10** converter dữ liệu công ty → định dạng trung gian (đề xuất) | P7.7, P7.C9 | G-C10 | Viết khi tới lượt |

*Cột Tài liệu chỉ ghi trạng thái plan/spec; **chưa phase M7/M8 nào được build** (M0–M6 đã build xong). Hồ sơ nghiệm thu cổng G7.0 → G7.2 và G8.0a → G8.2 đã có bản MD (`GATES-G7.0-G7.2_G8.0a-G8.2.md`); các cổng còn lại chưa viết.*  
Điểm chờ dữ liệu không chặn phase trước; phase chờ dữ liệu không được kết luận bằng dữ liệu synthetic. Song song (∥) chỉ khi hai phase không chạm cùng file/schema đang đóng băng; nếu chạm → tuần tự, ưu tiên M7.

### 15.2 Cổng
Mỗi cổng: gate độc lập FULL trên bản sao sạch, exact HEAD, lệnh + exit status, bằng chứng đo được, phần **CHƯA CHẠY / NOT RUN** nêu rõ; owner ký, assistant không tự ký.
- **G7.0** (P7.0–P7.1): signal-contract v1 + registry r1 + element v1 đóng băng; gate element chạy thật; đợt archetype qua gate 100%, đủ 10 archetype; ngân sách + **FPS GPU thật** (phần cứng thật là bắt buộc ở giai đoạn khung) hoặc waiver tường minh.
- **G7.1** (P7.2 + P7.3a + P7.3b; P7.3c không chặn — PD-10): FX-1 template → gợi ý → duyệt → twin đúng scale; FX-2…FX-4 đạt §7.6; template v1 đóng băng; **công cụ đo** thời gian duyệt/tỉ lệ tầng chắc cho ra số trên synthetic (nhãn rõ); không ghi khi chưa xác nhận; chắc-sai = 0 trên bộ bẫy synthetic.
- **G7.2** (P7.4–P7.5): journey người mới; 200 consumer FPS máy đích thật; lớp an toàn/nameplate/checklist dùng được ở diễn tập/FAT/SAT trên dữ liệu mẫu.
- **G7.3** (P7.6–P7.8): pack cài/nâng/rollback offline; pipeline native chạy trên mẫu synthetic 3 kịch bản + re-import (S1/S2/S2-G/S3/S1′, PD-70), bảng giấy phép đã duyệt (PD-61), báo cáo đo sẵn bàn giao P7.C9; FX-4 trọn vòng (PD-75); báo cáo tái dùng R1/R2 (R2 = 0 ngoài PD-80, R1 liệt kê đủ lý do); bookmark; demo quá trình FX-4 (hoặc NOT RUN + OQ); ma trận bao phủ; kit Windows thật (hoặc waiver).
- **G7.5** (P7.10, sau đóng M7): đạt nghiệm thu §9.8; không phải điều kiện đóng M7.
- **G7.4** (P7.9, synthetic — PD-87): builder đạt nghiệm thu §14A; bắt buộc 0 canary, bốn đường tương đương, 3-way template con, trần 64, e2e không YAML tay.
- **G7 ký đóng M7:** P7.0–P7.9 + P7.C0 + P7.C1 (G-C0, G-C1) đạt; **P7.C1 dựng lại bằng builder A2 từ dự án thực tế tương đương bản thủ công** (PD-103, khác biệt khai rõ; probe chống rò = 0); P7.C2…P7.C10 và P7.10 **không** là điều kiện đóng M7 — chạy tiếp như track Content, mỗi phase một cổng G-Cn; mọi phase gate FULL xanh, CI xanh, ma trận bao phủ xanh, waiver tường minh mọi phần chưa làm, STATE ghi trạng thái đóng.

### 15.3 Track Content và cổng G-C (D9)
Bắt đầu sau **G7.1 + G8.2** (có thể sớm hơn cho một loại nếu owner quyết). Mỗi phase content có plan riêng `docs/plans/P7.Cx.md` viết khi tới lượt. Mỗi template công ty (crusher, polytrack® cooler, prepol® SC, quadropol® VRM, kiln/dopol® preheater, nghiền xi măng/clinker polycom®, kho…) là một **gói content** chạy qua đúng pipeline/gate M7, pack `classification: company`, không vào repo core.
- **G-C1 — nội dung thật đầu tiên** (một loại dự án do owner chọn): dựng element từ GA/outline thật + template + consumer/IO list thật (X-014); đo thật mục tiêu Q3 (**> 90%** tầng chắc đúng, **< 30 phút** duyệt); pilot native X-011 nếu có. Thiếu trường schema → **schema v2 qua migration có test** là kết quả dự kiến hợp lệ, không phải sự cố.
- **G-Cn — mỗi loại tiếp theo:** đo thời gian dựng so với loại trước; mọi thay đổi schema qua migration.
- **Phương pháp dựng (PD-105):** mỗi loại dự án/máy dựng từ **≥ 1 dự án thực tế đã làm** qua builder A2 (P7.9); B/C bổ sung. Dữ liệu dự án vào như `customer`, ra `company` chỉ sau probe = 0 + giải phân loại có lý do.
- **Chọn dự án tham chiếu (PD-107…PD-110):** theo §15.6 — loại trừ K1–K6, chấm S1–S8, tiêu chí đặc thù B theo loại; kết quả kèm plan `P7.Cx.md`, owner ký chọn.
- Owner duyệt render/kỹ thuật cho element company; dữ liệu khách theo §12.4.

### 15.4 Danh mục phase Content (thứ tự P7.C2 trở đi đề xuất, owner chốt khi lập plan)

| Phase | Nội dung | Đầu vào chính (owner cấp) | Ghi chú |
|---|---|---|---|
| **P7.C0** | **Generic equipment library** + vận hành **hàng đợi yêu cầu element** (§15.5) — thiết bị rời dùng chung mọi template: motor (dãy frame), quạt, bơm, van, damper, băng tải các khổ, gầu tải, feeder, bin/silo, cyclone/duct/cút, hộp số/khớp nối, tủ/MCC/panel, ESTOP, sensor/switch, xi lanh/trạm thủy lực, trạm bôi trơn | Dãy kích thước theo tiêu chuẩn công khai (vd frame IEC) + chuẩn nội bộ nếu có | Mức `standard` thật (khác P7.1 synthetic); phân loại `core` nếu chỉ dựa tiêu chuẩn công khai, `company` nếu theo chuẩn nội bộ |
| **P7.C1** | Template **Crusher plant — nghiền thô/đập** (đá vôi, đất sét, phụ gia): feeder, crusher hammer/impact/roll crusher theo option, wobbler, băng xả, dedusting. **Không gồm polycom® (HPGR)** — nghiền xi măng/clinker thuộc P7.C6 (PD-106) | GA/outline, equipment + consumer + IO list, C&E/FS của 1–2 dự án đã làm (chọn theo §15.6) | G-C1: đo thật Q3; dựng thủ công qua pipeline để rút yêu cầu cho builder; dựng lại bằng builder A2 ở G7 (PD-87) |
| **P7.C2** | Template **polytrack® clinker cooler** | Như trên cho dự án cooler | Phối hợp **M9** (clinker cooler MVP): P7.C2 cấp cấu trúc template/slot/twin/checklist/scene; M9 cấp process model + nội dung điều khiển. Thứ tự P7.C2 ↔ M9 chốt khi lập plan |
| **P7.C3** | Template **prepol® SC / calciner** (+ tầng preheater liên quan) | Như trên | Dẫn dắt bởi quá trình (archetype V) — cần process block để có hành vi quá trình |
| **P7.C4** | Template **quadropol® VRM** (raw/cement/coal) | Như trên | Vòng tuần hoàn, R2/T1 |
| **P7.C5** | Template **rotary kiln + dopol® preheater** (+ burner) | Như trên | R3, mảng cyclone theo tầng/nhánh |
| **P7.C6** | Template **nghiền xi măng/clinker — polycom® làm chính** (PD-106): cấp liệu (bin trên polycom có cân/mức, cửa cấp), tách kim loại trước polycom (từ/kim loại + cửa rẽ), **polycom®** (cặp cuộn cố định/nổi, truyền động riêng từng cuộn, hệ thủy lực ép + bình tích áp, đo khe hở hai phía, bôi trơn), gầu tải tuần hoàn, **separator** (tĩnh/động theo option), lọc bụi + quạt hệ thống, vận chuyển sản phẩm. Option group mạch: **finish** (polycom + separator, mặc định) · **combi/semi-finish** (thêm **tube mill**) | Dự án nghiền xi măng/clinker dùng polycom® đã commissioning: P&ID/flowsheet, equipment + consumer + IO list, sơ đồ thủy lực + danh sách đo, C&E/FS mạch nghiền, FAT/SAT | R2 (hai cuộn), T1/A (cuộn nổi — khe hở qua `translate` theo role analog, OQ-C6-1), T2 (gầu tải), L (bin), vòng `cycle` qua separator. Tube mill độc lập chỉ là option của P7.C6, không thành phase riêng. polycom cho quặng/khoáng sản **ngoài phạm vi**. Role cần (tạo khi cần — D2): `mill.*`, `hydraulic.*`, `lube.*`, `separator.*` |
| **P7.C7** | Template **kho/đồng nhất/vận chuyển** (stockpile, silo, đóng bao nếu cần) | Như trên | Dùng nhiều T2/L |
| **P7.C8** | Template **gói retrofit/brownfield** — gói thay thế/nâng cấp một khu vực hoặc một thiết bị trong nhà máy đang chạy (vd thay crusher, nâng cấp cooler, thay quạt/drive), dựng bằng builder từ template loại dự án + `scope`/`interfaces` (§7.1A) | 1–2 dự án dịch vụ đã làm: phạm vi cấp, danh sách tín hiệu giao diện với DCS/PLC cũ, list thiết bị hiện hữu liên quan | Nghiệm thu thêm: giao diện in/out đủ, checklist SAT giao diện, kịch bản M8 mất tín hiệu giao diện |
| **P7.C9** | **Pilot native đo thật** (E3D/Inventor, X-011) — nội dung §13 | Model native một khu vực thật xuất 2–3 cách + equipment/consumer list | Không có X-011 → không bắt đầu; đầu ra: báo cáo số đo + quyết định phạm vi lai native |
| **P7.C10** | **Converter dữ liệu công ty** (đề xuất 2026-12-30): E3D (PML/attribute export), Inventor (iProperties/BOM/assembly), Navisworks → **định dạng trung gian chuẩn** P7.7 (IFC4 hoặc GLB + sidecar thuộc tính, PD-60) | Mẫu export thật từng công cụ; quyền dùng API/plugin hãng | Sau P7.C9 có số đo; host offline; dữ liệu `customer`; **không** là điều kiện đóng M7 |

Mỗi phase template (P7.C1…P7.C8) bàn giao: element company còn thiếu (qua pipeline/gate), template + bảng size/tham số + option group + rule, `tagPattern` theo quy ước công ty, checklist commissioning theo slot, **nội dung diễn tập M8** (scene, kịch bản, injector thiết bị/quá trình áp dụng), golden template, Help/tutorial ngắn. **Nghiệm thu G-Cn:** khởi tạo lại ít nhất một dự án đã làm từ template + list thật (ưu tiên dự án **khác** dự án nguồn; chỉ có dự án nguồn → ghi "không độc lập" — PD-105); probe chống rò = 0; đo tỉ lệ tầng chắc đúng, thời gian duyệt, số override; chạy một buổi diễn tập M8 tối thiểu; so thời gian dựng với phase content trước.

### 15.5 Hàng đợi yêu cầu element (CP-6, vận hành trong P7.C0 và liên tục sau đó)
Builder (P7.9), gợi ý mapping (P7.3), nhập native (P7.7, fit B vượt ngưỡng — PD-69), FX-4 (P7.8, PD-77) và phase content tạo **yêu cầu element** khi thiếu element/size class; phía thư viện xử lý qua pipeline + gate (§6), không dựng tại máy user.
- **Bản ghi yêu cầu:** ID, người/nguồn yêu cầu (dự án/template/phase), họ + archetype, size/tham số cần, kích thước thật tối thiểu (bắt buộc ≥ 1 kích thước thật cho element company), tài liệu tham chiếu + phân loại dữ liệu, mức ưu tiên, hạn mong muốn, element tạm thay thế.
- **Trạng thái:** `new → triaged → in-progress → in-gate → released | rejected | duplicate`; từ chối/trùng phải ghi lý do và trỏ element thay thế.
- **Triage:** kiểm trùng với thư viện (cùng họ + size class) trước khi dựng; ưu tiên theo số template/dự án đang chờ.
- **Element tạm:** trong lúc chờ, dự án dùng element archetype/khối thô có nhãn "tạm"; khi element thật phát hành, đề xuất thay qua diff, không tự thay.
- **Vai trò:** owner chỉ định người phụ trách thư viện theo họ thiết bị (§20); SLA đề xuất chốt khi lập plan P7.C0.
- **Lưu trữ:** file/git trong repo thư viện (cùng governance P7.6), không cần hệ ticket ngoài; báo cáo tồn đọng hiển thị trong VCS (chỉ đọc).
- **Nghiệm thu (thuộc G-C0):** builder tạo yêu cầu → triage → dựng → gate → phát hành → template dùng được, trọn vòng trên ít nhất 2 yêu cầu; yêu cầu trùng bị phát hiện; element tạm được đề xuất thay bằng diff.

### 15.6 Tiêu chí chọn dự án thực tế tham chiếu (PD-107…PD-110, chốt 2026-12-31)

| Mã | Quyết định |
|---|---|
| PD-106 | **polycom® (HPGR) là thiết bị nghiền chính** của template nghiền xi măng/clinker (P7.C6); mạch finish mặc định, combi/semi-finish (tube mill) là option; P7.C1 chỉ nghiền thô/đập |
| PD-107 | Tiêu chí chung: **K1–K6 loại trừ** + **S1–S8 có trọng số** (thang 0–3, tổng 100), **ngưỡng 60** |
| PD-108 | Quy trình: 2–3 ứng viên/loại → K → S → **1 dự án nguồn** (hạng 1) + **1 dự án kiểm độc lập** (hạng 2, nếu có) → `content/reference-projects.yaml` + bảng chấm điểm kèm plan P7.Cx → owner ký chọn |
| PD-109 | Tiêu chí đặc thù **B** theo từng loại (§15.6.4); thiếu B → không loại, nhưng S2 tính bằng 0 và ghi rủi ro |
| PD-110 | Điểm cộng chéo: có dự án thứ hai cùng loại đạt K (+5); dự án phục vụ được P7.C9 hoặc M9 (+5); tổng ≤ 100; không bù cho trượt K |

#### 15.6.1 Quy trình (PD-108)
1. Owner đề cử **2–3 ứng viên** cho loại dự án/máy khi lập plan phase Content.
2. Kiểm **K1–K6**: trượt một tiêu chí → loại (ghi lý do).
3. Chấm **S1–S8** (thang 0–3 × trọng số, quy về 100) + điểm cộng PD-110.
4. Chọn **1 dự án nguồn** (điểm cao nhất) + **1 dự án kiểm độc lập** nếu có (PD-105; ưu tiên khác khách hàng/khác năm). Hòa điểm → ưu tiên S1, rồi S3.
5. Ghi kết quả vào `content/reference-projects.yaml` của repo content (`classification: company`; chỉ mã dự án nội bộ, không tên khách đầy đủ) + bảng chấm điểm (`Content-reference-project-selection.xlsx`) kèm plan P7.Cx. Owner ký chọn. Dưới ngưỡng 60 vẫn chọn được khi không có ứng viên khác, nhưng plan ghi rủi ro + owner ký riêng.

#### 15.6.2 Tiêu chí loại trừ chung (K)

| Mã | Tiêu chí | Bằng chứng |
|---|---|---|
| K1 | Đã **commissioning xong** (qua SAT/nghiệm thu nóng); tài liệu bản cuối/as-built. Dự án đang thực hiện → chỉ làm ứng viên kiểm độc lập về sau | Biên bản SAT/PAC, ngày |
| K2 | **Gói dữ liệu tối thiểu**: equipment list, consumer list, IO list (rev cuối), GA/outline thiết bị chính, C&E hoặc FS, FAT/SAT procedure | Danh mục tài liệu + rev |
| K3 | **Quyền dùng dữ liệu** nội bộ: hợp đồng/khách không cấm; có người giải phân loại (PD-51) | Xác nhận owner/pháp chế |
| K4 | **Phạm vi cấp** bao trọn khu vực của loại dự án (P7.C1…P7.C7); với P7.C8: dự án dịch vụ có phạm vi và danh sách tín hiệu giao diện rõ | Scope of supply |
| K5 | Cấu hình **đại diện**, không phải phương án đặc biệt một lần | Đánh giá kỹ sư loại máy |
| K6 | Dữ liệu E&A **nhất quán tối thiểu**: tag IO list khớp equipment/consumer list ≥ 90% (đếm mẫu) | Bảng đối chiếu mẫu |

#### 15.6.3 Tiêu chí chấm điểm chung (S)

| Mã | Tiêu chí | Trọng số | 3 điểm | 0 điểm |
|---|---|---|---|---|
| S1 | Tính đại diện cấu hình chuẩn | 20 | Cấu hình chuẩn hiện hành | Biến thể hiếm |
| S2 | Độ đầy đủ dữ liệu ngoài K2 (P&ID, sơ đồ thủy lực/bôi trơn, datasheet, setting) | 15 | Đủ, rev cuối | Chỉ đạt K2 |
| S3 | Nhất quán tag/quy ước tag công ty (ít ngoại lệ — PD-92) | 15 | ≥ 98% theo quy ước | < 80% |
| S4 | Thế hệ công nghệ/hệ điều khiển hiện hành | 10 | Hiện hành | Đã ngừng |
| S5 | Có model 3D native (E3D/Inventor/Navisworks) dùng được cho P7.C9/P7.C10 | 10 | Có, đủ khu vực | Không |
| S6 | Hồ sơ commissioning/vận hành: punch, NCR, sự cố, lessons learned (nguồn kịch bản M8) | 10 | Đầy đủ | Không |
| S7 | Tiếp cận người hiểu dự án (kỹ sư E&A/công nghệ đã tham gia) | 10 | Có ở Hanoi/Đức | Không còn ai |
| S8 | Giá trị cho service business (retrofit/nâng cấp tương lai) | 10 | Cao | Thấp |

Điểm = Σ(Sᵢ × trọng sốᵢ)/3 + điểm cộng (PD-110), tối đa 100. Trọng số là dữ liệu trong bảng chấm điểm; đổi trọng số cần owner duyệt và ghi ngày.

#### 15.6.4 Tiêu chí đặc thù theo loại (B, PD-109)

| Phase | Ưu tiên cấu hình | Dữ liệu đặc thù bắt buộc (B) | Tránh |
|---|---|---|---|
| **P7.C1** Crusher nghiền thô | Đá vôi: feeder + crusher + băng xả + lọc bụi; loại crusher bán nhiều nhất | Bảo vệ quá tải/kẹt, tốc độ rotor, khe xả, interlock băng/feeder, ESTOP/pull-cord | Trạm di động; crusher bên thứ ba không tài liệu; polycom (thuộc P7.C6) |
| **P7.C2** polytrack® cooler | Cấu hình tiêu chuẩn 22 quạt cooling (PD-76); ứng viên đã nêu: MEDTRACK — kiểm K1–K6 | Bảng quạt + damper, lưu lượng/áp dưới ghi, drive/thủy lực polytrack, nhiệt độ clinker/khí, crusher clinker cuối cooler | Cooler cải tạo dở dang, đời cũ |
| **P7.C3** prepol® SC / calciner | Calciner + tầng preheater liên quan, nhiên liệu chính phổ biến | Đo nhiệt/áp/phân tích khí, cấp nhiên liệu, damper khí cấp 3, tín hiệu với lò | Nhiên liệu thay thế đặc biệt (option sau); dự án đang thực hiện (vd TITAN/THESSTEP) chỉ làm kiểm độc lập khi đạt K1 |
| **P7.C4** quadropol® VRM | Nghiền liệu sống trước; xi măng/than là option hoặc lần sau | Thủy lực con lăn, đo rung, separator, quạt mill, nhiệt/áp vào-ra | Mill than lần đầu (chống nổ/khí trơ — option riêng) |
| **P7.C5** Kiln + dopol® preheater | 1 nhánh × số tầng phổ biến; burner chính | Truyền động lò chính + phụ, quét vỏ lò, quạt ID, cyclone/tầng, burner, O₂/CO | Lò ướt/lò đặc biệt |
| **P7.C6** Nghiền xi măng/clinker — **polycom®** | **Mạch finish** (polycom + separator) làm nguồn chính; combi/semi-finish (có tube mill) là ứng viên thứ hai/option | Sơ đồ thủy lực (xi lanh, bình tích áp, áp làm việc), **đo khe hở hai phía + điều khiển lệch**, cân/mức bin cấp, tách kim loại + cửa rẽ, truyền động hai cuộn (+ VFD nếu có), bôi trơn, separator VFD, C&E mạch nghiền | polycom cho quặng/khoáng sản; HPGR bên thứ ba; thiếu sơ đồ thủy lực |
| **P7.C7** Kho/đồng nhất/vận chuyển | Stacker/reclaimer + silo + băng/gầu | Interlock chuỗi băng, mức silo, cân/định lượng | Đóng bao (option sau) |
| **P7.C8** Gói retrofit | Thay crusher / nâng cấp cooler / thay quạt-drive | **Danh sách tín hiệu giao diện** với DCS/PLC cũ, list thiết bị hiện hữu, phạm vi cấp | Retrofit không có tài liệu hệ cũ |

## 16. Mã chẩn đoán
Đăng ký trong DiagnosticCatalog (M0 §4.1); trước khi thêm, **kiểm namespace hiện có** (không trùng `TWN-`, `PCK-`, `PL-`, `PRJ-`…). Đề xuất tiền tố mới: `SIG-` (role/contract/converter/state profile — P7.0), `LIB-` (element/template/slot/gate — P7.1/P7.2), `OVL-` (overlay — P7.2), `SUG-` (gợi ý/duyệt — P7.3). Builder (P7.9) dùng `LIB-` (template/tổ hợp/placeholder) và `OVL-` (template con); số mã cấp trong P7.9a. Mở rộng mã `TWN-`/`PCK-` sẵn có khi ngữ nghĩa trùng thay vì tạo mã mới. Mỗi mã: đối tượng/đường dẫn, vấn đề, hướng sửa, vi/en, unit test.

## 17. Chiến lược test và ngân sách
- Lớp test như M6 §15.1; mỗi phase có golden tính tay trước khi code cho converter, state profile, overlay 3-way, behavior element.
- Bất biến hồi quy: hash baseline `hello-tags`, `motor-interlock`, `crusher-sequence` không đổi trừ khi phase khai báo và owner duyệt khác biệt.
- Property: converter round-trip trong dải; overlay apply/diff; registry snapshot (không đổi nghĩa ID phát hành).
- E2E (Playwright): khởi tạo từ template (P7.2), duyệt hàng loạt + từng dòng (P7.3), journey người mới (P7.4), nhánh FX-4 (P7.8), builder bốn đường A1/A2/B/C không sửa YAML tay (P7.9).
- Ngân sách twin giữ M6 §12.3 (≥ 30 FPS ≤ 1M tam giác laptop GPU tích hợp; ≤ 500 draw call). Ngân sách tablet (đề xuất ≤ 300k tam giác) **chỉ chốt sau đo thật**. Mọi số FPS kèm phần cứng, driver, độ phân giải, scene, phương pháp.

## 18. Tiêu chí nghiệm thu M7
- Một role registry + một converter + một state vocabulary được twin, gợi ý, checklist dùng chung; không bản sao trong package khác (kiểm bằng depcheck/test).
- Không đường ghi tag/lệnh từ twin/preview/gợi ý (probe).
- AF01-like scaling không thể tạo label sai im lặng ở bất kỳ consumer nào (probe).
- FX-1 trọn vòng + FX-2…FX-4 mức schema ở G7.1; công cụ đo cho ra số (mục tiêu số thật thuộc G-C1).
- Element chuẩn 100% qua gate; FPS GPU thật có số hoặc waiver tường minh.
- Overlay + governance được M8 dùng lại mà không sửa schema (kiểm ở P8.2/P8.3).
- Builder dựng template không sửa YAML tay; 0 dữ liệu dự án nguồn lọt vào template (probe canary); P7.C1 dựng lại bằng builder tương đương bản thủ công (G7).
- Hash baseline M6 giữ nguyên; tutorial/Help/kit cập nhật; mọi CHƯA CHẠY có waiver.

## 19. Quyết định mặc định (để AI không dừng hỏi)

| Chủ đề | Mặc định |
|---|---|
| Nơi đặt kiểu/schema | `@vcs/schemas` (kiểu + zod), logic thuần ở `@vcs/library` |
| Tên role local M2 | Giữ nguyên; semantic qua bảng ánh xạ |
| Polarity | Cơ chế tham số model M2; không invert ở binding |
| Rounding/scaling | Adapter M2; converter tương đương |
| `forced` | Trạng thái force, không phải quality |
| Role mới | Chỉ pack core, tăng registry minor |
| Size | Cấp rời rạc gần nhất; không scale méo tại dự án |
| Tag lệnh | Luôn duyệt từng dòng |
| Scaling mặc định | provenance `default`, không tầng chắc |
| Slot off | Hợp lệ, không đòi tag, không Problems |
| Golden render | Máy cảnh báo, người duyệt bắt buộc |
| Dữ liệu chưa có | Synthetic có nhãn; không kết luận phase phụ thuộc dữ liệu thật |
| Nội dung công ty | Chỉ ở track Content, pack company; không vào core/repo công khai |
| Tên element/template giai đoạn khung | Trung lập theo archetype, không ký hiệu sản phẩm |
| Checklist | Sinh procedure M6 |
| Twin | Read-only tuyệt đối |
| Native | Chuyển đổi ngoài runtime; không sửa model gốc; mức A/B/C theo PD-64 |

## 20. Quyết định còn mở trước từng phase

| Trước | Quyết định | Đề xuất của assistant (chưa chốt) |
|---|---|---|
| P7.1 | Đợt element + size class | **Chốt 2026-12-29:** đợt archetype §6.4, 1 class/element, 2 class cho #3/#9/#12 |
| P7.1 | Owner duyệt golden + quy trình rebaseline | **Chốt 2026-12-29 (K1):** Anh Tiến duyệt đợt 1; rebaseline cần PR riêng ghi lý do + ảnh trước/sau |
| P7.1 | Blender pin + build host + gate có rebuild không | **Chốt (K2):** 4.5.14 LTS (bản spike) trên build host Linux cố định; gate độc lập validate artifact luôn, rebuild khi host có Blender |
| P7.1 | Phần cứng đo GPU/tablet + scene/profile | **Chốt (K3):** Một laptop GPU tích hợp thật (máy văn phòng Hanoi) + tablet nếu có; scene FX-1 + ×5; không có → NOT RUN + waiver |
| P7.1 | Ngân sách | **Chốt (K4):** 20k tam giác/element (crusher/mill 40k), 2 MB/GLB, scene FX-1 ≤ 150k tam giác, ≤ 150 draw call; chốt sau đo |
| P7.2 | Bảng cấp synthetic; ngưỡng fork; ngưỡng méo theo họ | **Chốt (PD-9):** Bảng synthetic S/L; fork khi lệch > 30%; méo ±15% (chốt lại ở G-C1) |
| P7.3 | Ngưỡng điểm tầng chắc; cột tối thiểu consumer list | **Chốt (PD-12, PD-16):** không có ngưỡng điểm tầng chắc (luật AND); ranh giới gợi ý/chưa rõ và cột tối thiểu chốt lại ở G-C1 theo header thật |
| P7.4 | Máy đích yếu nhất; trần instance/tam giác | **Chốt (PD-26):** laptop P7.1 (+ tablet); trần chốt từ số đo P7.1 + P7.4c |
| P7.5 | Trường nameplate bắt buộc theo role; phân loại bản quyền datasheet | **Chốt (PD-36, PD-42):** bộ trường tối thiểu theo họ (P7.5 §6); datasheet customer không vào pack; danh sách trường/dung sai chỉnh lại ở Content theo mẫu datasheet công ty |
| P7.6 | Chính sách đóng góp/bản quyền element khách; người duyệt theo họ | **Chốt (PD-47, PD-51):** phân loại lan theo nguồn + giải phân loại có lý do; `reviewers.yaml` là dữ liệu, mặc định owner duyệt mọi họ + miễn có lý do; danh sách người duyệt thật owner chỉ định trước P7.C0 |
| P7.7 | Định dạng export ưu tiên; ranh giới dữ liệu khách | **Chốt (PD-60, PD-72):** IFC4 chính, STEP AP242 phụ, định dạng trung gian IFC4/GLB + sidecar; dữ liệu khách offline `customer`; chuẩn export khuyến nghị cuối chốt sau P7.C9 |
| P7.7 | Giấy phép thư viện CAD (IfcOpenShell/OpenCascade) | Owner duyệt bảng giấy phép trước khi code (PD-61) |
| P7.7 | Ngưỡng méo fit B cuối (15 % hay 20 %) | Synthetic 15 % (PD-69); chốt ở P7.C9/G-C1 |
| P7.8 | Fixture thứ hai trọn vòng; chỉ số tái dùng | **Chốt (PD-74, PD-76, PD-79):** FX-4, 22 quạt; chỉ số chính = dòng code + thay đổi schema |
| P7.8 | Cách biểu diễn vùng quạt; khối Process Kit thiếu; element mới (≤ 2) | OQ-P78-1…3, chốt trong P7.8 |
| G-C1 | Loại dự án content đầu tiên | Đề xuất crusher nghiền thô (P7.C1); owner chốt khi tới G7.1/G8.2 |
| P7.9 | Trần số tổ hợp option/template; quy tắc tổng quát hóa từ dự án (tag → pattern) | **Chốt (PD-92, PD-99):** trần 64 tổ hợp hợp lệ sau rule; quy tắc tag → pattern tất định, sinh lại 100% hoặc ngoại lệ khai |
| P7.9 | Bảng phân cách/quy ước tag công ty; stack UI; canvas; gộp nhiều dự án; người duyệt giải phân loại | OQ-P79-1…5: G-C1 / đầu P7.9b / sau M7 / khi có ≥ 2 dự án cùng loại / trước P7.C0 |
| G7 | Dự án crusher thực tế dùng làm nguồn A2 cho P7.C1 | Owner chọn khi lập plan P7.C1 **theo §15.6** (cùng dự án dùng dựng thủ công) |
| Mỗi P7.Cx | Tiêu chí chọn dự án tham chiếu | **Chốt (PD-107…PD-110):** K1–K6, S1–S8 (tổng 100, ngưỡng 60), B theo loại, điểm cộng chéo; trọng số là dữ liệu, đổi cần owner duyệt |
| Mỗi P7.Cx | Danh sách ứng viên dự án (2–3/loại) + quyền dùng dữ liệu | Owner đề cử khi lập plan; bảng chấm điểm kèm plan (§15.6.1) |
| P7.C2 | Thứ tự với M9; xác nhận MEDTRACK đạt K1–K6 làm dự án nguồn | Chốt khi lập plan |
| P7.C6 | Biểu diễn khe hở cuộn nổi polycom® (OQ-C6-1) | Đề xuất: behavior `translate` theo role analog khe hở (archetype T1/A, element v1 — không đổi schema); đo lệch hai phía → hai node `translate` (đầu dẫn động/đầu không dẫn động); chỉ mở element schema minor nếu chứng minh không đủ |
| P7.C6 | Mạch nguồn chính và option | **Chốt (PD-106):** finish (polycom® + separator) mặc định; combi/semi-finish (tube mill) là option group; polycom® cho quặng/khoáng sản ngoài phạm vi |
| P7.2 | Danh sách role giao diện (CP-1) chốt vào registry r1 | **Chốt (PD-8):** registry r1.1; chiều ra semantic-only nếu M2 không có model; Bộ tối thiểu Phụ lục A §A.1; bổ sung qua registry minor |
| P7.C0 | Người phụ trách thư viện theo họ; SLA hàng đợi element | Owner chỉ định; SLA chốt khi lập plan |
| P7.C8 | Gói retrofit mẫu đầu tiên | Chốt khi lập plan (gợi ý: thay crusher/nâng cấp cooler); chọn dự án dịch vụ theo §15.6 (K4 biến thể retrofit) |
| P7.10 | Ngưỡng đề cử luật; quyền export luật từ dự án khách | ≥ 3 dự án, 0 phản ví dụ; owner duyệt từng dự án khách |
| P7.C10 | Phạm vi, nguồn ưu tiên, license API (Inventor/Navisworks), cách xuất E3D | Khi lập plan P7.C10, sau số đo P7.C9 |

## 21. Việc của chủ sản phẩm (song song)
- **Trước P7.3:** **header-only** (tên cột, cấu trúc sheet, không giá trị) của consumer list, equipment list, IO list, instrument list theo mẫu công ty — để importer profile đúng cấu trúc thật.
- **Trước P7.1:** phần cứng đo GPU/tablet; **trước P8.0:** rig PLCSIM (spike D8).
- **Trước P7.7:** duyệt bảng giấy phép IfcOpenShell/OpenCascade (PD-61).
- **Track Content (sau G7.1/G8.2):** X-014 đầy đủ, GA/outline và dãy kích thước chuẩn, X-011 native; xác nhận chính sách bảo mật/sở hữu trí tuệ trước khi đưa dữ liệu thật vào repo hoặc công cụ AI.
- Phụ lục B đã áp vào P7.0 rev2; rev3 bổ sung D9/D10.
- **Trước P7.C8:** 1–2 dự án dịch vụ đã làm (phạm vi cấp, tín hiệu giao diện). **Trước P7.10:** quyền export luật mapping từ các dự án đã làm.
- **Trước P7.C10:** mẫu export thật từ E3D/Inventor/Navisworks và quyền dùng API/plugin hãng.
- **Trước P7.9c:** duyệt fixture FX-1P/FX-4P (cấu trúc mô phỏng dự án thực tế; dùng header công ty nếu đã cấp).
- **Mỗi phase Content (PD-105, PD-107…PD-110):** đề cử **2–3 dự án ứng viên** cho loại dự án/máy; cấp bằng chứng K1–K6 (biên bản SAT/PAC, danh mục tài liệu + rev, xác nhận quyền dùng dữ liệu, scope of supply); chỉ định **kỹ sư am hiểu dự án** (S7) và **người giải phân loại**; ký chọn dự án nguồn + dự án kiểm độc lập trên bảng chấm điểm.
- **Trước P7.C1:** ứng viên dự án crusher **nghiền thô/đập** đã commissioning (không gồm polycom®).
- **Trước P7.C2:** xác nhận MEDTRACK (cấu hình polytrack® tiêu chuẩn 22 quạt — PD-76) đạt K1–K6 hoặc đề cử ứng viên khác.
- **Trước P7.C6:** ứng viên dự án **nghiền xi măng/clinker dùng polycom®** (ưu tiên mạch finish) kèm **sơ đồ thủy lực + danh sách đo khe hở/áp** và C&E mạch nghiền; nếu có, một dự án combi/semi-finish (có tube mill) làm ứng viên thứ hai.

## Phụ lục A — Role registry r1
Bảng khởi đầu, xác nhận lại với RoleDef thực tế trên HEAD trước khi đóng băng (r1.0 = phần P7.0 rev3 §7; phần còn lại thêm ở r1.x khi phase cần). Namespace dành sẵn cho các họ đa loại dự án (D10): `kiln.*`, `cooler.*`, `mill.*`, `separator.*`, `preheater.*`, `burner.*`, `hydraulic.*`, `lube.*` — chỉ tạo ID khi có element/fixture dùng thật (role polycom® như khe hở cuộn, áp thủy lực, bình tích áp tạo trong `mill.*`/`hydraulic.*` khi P7.C6 cần — PD-106; tên ID chốt trong plan P7.C6). — = model tổng quát, semantic do slot khai.

| Semantic ID | Kind | Direction | trueMeans / quantity | Ánh xạ M2 (model.localRole) |
|---|---|---|---|---|
| motor.runCommand | bool | controllerToPlant | PLC yêu cầu chạy | motor_dol/motor_vfd/conveyor_simple.runCmd |
| motor.runFeedback | bool | plantToController | đang chạy | *.runFb |
| motor.readyHealthy | bool | plantToController | sẵn sàng (healthy) | *.ready |
| motor.remoteSelected | bool | plantToController | chế độ remote | *.remote |
| motor.overloadHealthy | bool | plantToController | không quá tải (healthy) | motor_dol/conveyor_simple.overloadOk |
| motor.currentFeedback | analog | plantToController | dòng điện, A | *.currentFb |
| drive.speedReference | analog | controllerToPlant | tốc độ đặt (unit khai) | motor_vfd.speedRef |
| drive.speedFeedback | analog | plantToController | tốc độ phản hồi (unit khai) | motor_vfd.speedFb |
| drive.faultHealthy | bool | plantToController | biến tần không lỗi (healthy) | motor_vfd.vfdFaultOk |
| conveyor.zeroSpeedActive | bool | plantToController | băng đứng yên | conveyor_simple.zeroSpeed |
| conveyor.pullCordHealthy | bool | plantToController | pull-cord bình thường (healthy) | conveyor_simple.pullCord |
| valve.openCommand | bool | controllerToPlant | yêu cầu mở | valve_onoff.openCmd |
| valve.closeCommand | bool | controllerToPlant | yêu cầu đóng | valve_onoff.closeCmd |
| valve.openLimit | bool | plantToController | LS mở tác động | valve_onoff/valve_ctrl.openLs |
| valve.closedLimit | bool | plantToController | LS đóng tác động | valve_onoff/valve_ctrl.closedLs |
| valve.faultHealthy | bool | plantToController | không lỗi (healthy) — VERIFY theo faultNC | valve_onoff/valve_ctrl.fault |
| valve.positionReference | analog | controllerToPlant | vị trí đặt | valve_ctrl/damper.posRef |
| valve.positionFeedback | analog | plantToController | vị trí phản hồi | valve_ctrl/damper.posFb |
| bin.levelPV | analog | plantToController | mức | silo_bin.levelRaw |
| bin.levelHighActive / levelHighHighActive / levelLowActive | bool | plantToController | công tắc mức tác động | silo_bin.levelHigh/…HighHigh/…Low |
| sensor.pressurePV / temperaturePV / levelPV / flowPV / currentPV / vibrationPV | analog | plantToController | đại lượng theo tên | — (analog_sensor.raw) |
| switch.levelHighActive / levelLowActive / zeroSpeedActive / limitActive | bool | plantToController | tác động | — (switch_di.di) |
| safety.estopHealthy | bool | plantToController | mạch ESTOP bình thường (healthy) | — (switch_di.di, VERIFY fixture crusher) |
| hmi.* (MEM) | bool/analog | operatorToController | lệnh HMI | M6 §2 #5 RoleDef MEM (hmiStart…) |

Ghi chú: `valve.faultHealthy` — M2 khai `fault` (DI, opt; `faultNC`); nghĩa true của tag phụ thuộc tham số, cần xác nhận trên code trước khi chọn healthy hay fault-positive; nếu là fault-positive thì dùng ID `valve.faultActive`. Không ID nào trong bảng được coi là đã phát hành cho tới khi P7.0 đóng.

### A.1 Role giao diện brownfield (CP-1, thêm vào registry trước khi đóng băng template v1 ở P7.2)
Dùng `direction` có sẵn (không thêm giá trị mới vào vocabulary tĩnh P7.0); nguồn "hệ thống hiện hữu" ghi bằng `scope: interface` của slot/điểm giao diện.

| Semantic ID | Kind | Direction | trueMeans / quantity |
|---|---|---|---|
| interface.permissiveHealthy | bool | plantToController | hệ thống hiện hữu cho phép chạy (healthy, D3) |
| interface.runningActive | bool | plantToController | thiết bị hiện hữu liên quan đang chạy |
| interface.tripHealthy | bool | plantToController | không có trip từ hệ thống hiện hữu (healthy) |
| interface.startRequest | bool | controllerToPlant | hệ cấp mới yêu cầu hệ hiện hữu khởi động/cấp liệu |
| interface.stopRequest | bool | controllerToPlant | hệ cấp mới yêu cầu hệ hiện hữu dừng |
| interface.runningOut | bool | controllerToPlant | báo trạng thái chạy của hệ cấp mới sang hệ hiện hữu |
| interface.analogIn / analogOut | analog | plantToController / controllerToPlant | giá trị trao đổi (unit khai ở điểm giao diện) |

VERIFY với RoleDef M2 trên HEAD: nếu chưa có model local tương ứng, ánh xạ qua `switch_di`/`analog_sensor` cho chiều vào; chiều ra cần xác nhận model local trước khi đóng băng.

## Phụ lục B — Sửa đổi bắt buộc cho P7.0.md trước khi giao agent (ĐÃ ÁP: rev2 2026-12-28, rev3 2026-12-29)
- §2/§3: phạm vi đóng băng = signal-contract v1 + registry r1 (D1); bỏ "đóng băng slot/element/template".
- §3.1, §7: thêm `registryVersion` và luật D2; bảng role thay bằng Phụ lục A (healthy roles theo D3); thêm `modelRoleMap` và `unclassified`.
- §6.2: bỏ invert ở binding; polarity giữ tham số model M2.
- §6.2, §6.6, §10.2: bỏ mặc định ties-away-from-zero; converter tương đương adapter M2; nêu rõ kẹp over/under-range của adapter là hành vi plant, quy tắc không-clamp áp phía tiêu thụ.
- §6.3, §10.3, §13: bỏ `forced` khỏi tập quality (M0 chỉ có good/bad/uncertain); force là trạng thái/nguồn riêng.
- §6.7: thêm bảng ánh xạ state model M2 → vocabulary chung, phân biệt profile tín hiệu với state nội bộ model.
- §10.5: migration test = đọc dự án M6 mẫu qua lớp semantic không đổi hash baseline (không có legacy registry).
- §16 spec này: tiền tố `SIG-` cho mã mới của P7.0.

## Phụ lục C — Truy vết nguồn quyết định
- Q1–Q6: `docs/plans/M7-blender-3d-library-idea.md` §15 (chốt 2026-12-27).
- P7.0 decisions: `docs/plans/P7.0.md` §3.
- D1–D8: thảo luận 2026-12-28, anh Tiến chốt "D1–D8 theo đề xuất".
- P7.9, P7.C0…P7.C7: yêu cầu anh Tiến 2026-12-29 — mỗi template một phase, một phase generic equipment library, một phase template builder (từ dự án đã làm / template khác / thư viện).
- CP-1…CP-6: anh Tiến chốt 2026-12-29 ("chốt CP-1 đến CP-6 như đề xuất"). Nguồn: CP-1 định hướng service business (khu vực/gói thiết bị); CP-2 idea §12.8 + spec §13; CP-3 idea §10.4 + §9.4; CP-4 idea §10.3; CP-5 idea §10.9; CP-6 hệ quả P7.9 + Q2. CP-7 (xuất sang nền tảng Digital Twin) ghi nhận ngoài M7, hướng M10+. Ký hiệu CP (Change Proposal) chỉ dùng trong thảo luận/truy vết.
- K1–K4 (P7.1), PD-1…PD-9 (P7.2), PD-10…PD-20 (P7.3), PD-21…PD-30 (P7.4), PD-31…PD-42 (P7.5): anh Tiến chốt 2026-12-29; PD-43…PD-57 (P7.6): anh Tiến chốt 2026-12-30 ("Chọn C+", "cho phép ký kèm liệt kê nổi bật"; các PD còn lại theo đề xuất) ("chốt theo đề xuất", "duyệt hết theo đề xuất", "chốt hết").
- PD-58…PD-72 (P7.7): anh Tiến chốt 2026-12-30 ("còn lại chốt hết theo đề xuất"); PD-64 sửa theo idea §12.4 (A/B/C đúng định nghĩa gốc); PD-60 bổ sung định dạng trung gian theo ý anh Tiến về converter tương lai E3D/Inventor/Navisworks → IFC4/GLB; P7.C10 ghi nhận là phase đề xuất.
- P8.5 (M8 spec v1.0, PD8-87…PD8-99): anh Tiến chốt 2026-12-30 ("đồng ý hết các đề xuất"; yêu cầu X-015 đã đủ) — ảnh hưởng §15.1 bước 9.
- P8.6 (M8 spec v1.1, PD8-100…PD8-116): anh Tiến chốt 2026-12-31 ("chốt hết theo gợi ý") — ảnh hưởng §15.1 bước 9.
- PD-73…PD-86 (P7.8): anh Tiến chốt 2026-12-31 ("đồng ý dùng số dòng code và thay đổi schema làm chỉ số tái dùng chính"; "PD-76: lấy 22 quạt theo dự án MEDTRACK (cooler polytrack tiêu chuẩn)"; còn lại theo đề xuất).
- P8.8 (M8 spec v1.2, PD8-117…PD8-133): anh Tiến chốt 2026-12-31 — tình huống chính laptop đến site chạy offline + LAN; VPN cần verify; remote desktop chỉ engineer/instructor — ảnh hưởng §15.1 bước 10.
- PD-87…PD-105 (P7.9): anh Tiến chốt 2026-12-31 ("các đề xuất khác anh đồng ý"); PD-91: dự án M0–M6 sinh từ idea, không có ứng dụng thực tế → dựng synthetic hoàn toàn mới; PD-105: "build từ dự án thực tế cho mỗi loại dự án/máy".
- **PD-106…PD-110 (v1.5):** anh Tiến yêu cầu 2026-12-31 "lập tiêu chí chọn dự án thực tế cho từng loại máy, bổ sung thêm Polycom làm chính cho phần máy nghiền xi măng/clinker (không phải crusher làm nghiền thô)" và chốt "OK. Chốt các đề xuất" — PD-106 polycom® chính cho P7.C6; PD-107…PD-110 tiêu chí K/S/B + điểm cộng (§15.6).
- D9–D10: thảo luận 2026-12-29 — tách framework/content, synthetic ở bước build; danh mục loại dự án và FX-2…FX-4 mức "schema + twin khối thô" trong P7.2 được anh Tiến xác nhận.
- Ràng buộc kỹ thuật: M0 §4.1, §6.2 (Quality, ownership); M2 §3.1–3.2, §4.1–4.2, §6.2, §7 (RoleDef, adapter, polarity, signal fault, models); M6 §3, §9.1, §9.8–9.10, §10.5, §11.4, §12 (packs, FAT, training, twin); P6.6.4 §1 (fixture crusher, Blender 4.5.14 LTS spike).

## Phụ lục D — Archetype × loại dự án mục tiêu (D10)
Phân tích phục vụ thiết kế khung; cơ cấu thật của từng máy xác minh ở track Content. Cột "Nghiền xi măng/clinker" đổi ở v1.5 (PD-106): **polycom®** là thiết bị chính, tube mill là option (ký hiệu ◐ = chỉ khi bật option combi/semi-finish).

| Archetype | Ý nghĩa cho khung | Crusher (nghiền thô) | Cooler | Kiln/Preheater/prepol SC | VRM/quadropol | Nghiền xi măng/clinker (polycom®) | Kho/vận chuyển |
|---|---|---|---|---|---|---|---|
| **R1** quay đơn | node quay + pivot/trục | ✔ | ✔ quạt | ✔ ID fan | ✔ separator | ✔ separator, quạt hệ thống | ✔ |
| **R2** quay ghép (ngược chiều, tỉ số, lăn theo) | direction, coupling | ✔ 2 trục | — | — | ✔ bàn + con lăn | ✔ **hai cuộn ngược chiều** (truyền động riêng); ◐ hộp số tube mill | — |
| **R3** quay chậm | displayScale + nhãn | — | — | ✔ lò quay | — | ◐ tube mill | — |
| **T1** tịnh tiến/qua lại/xi lanh | reciprocate, translate | ✔ | ✔ ghi | — | ✔ | ✔ **cuộn nổi + xi lanh thủy lực**; cửa rẽ kim loại | ✔ gate |
| **T2** mô-đun lặp theo đường (kể cả đứng) | assembly.path/modules | ✔ | ✔ | — | ✔ gầu tải | ✔ gầu tải tuần hoàn, băng | ✔ |
| **L** mức/fill | fill theo role analog/switch | ✔ | — | — | ✔ | ✔ **bin cấp trên polycom** (cân/mức) | ✔ |
| **P** tĩnh có port + connector | ports, element connector | ✔ | ✔ | ✔✔ | ✔ | ✔ | ✔ |
| **V** lớp quá trình | processLayers (role / processVar) | — | ✔ | ✔✔ | ✔ | — (vòng tuần hoàn qua separator thể hiện bằng `cycle`) | — |
| **A** vị trí analog | translate/rotate theo role analog | ✔ | ✔ | ✔ | ✔ | ✔ **khe hở cuộn** (`translate`, hai phía — OQ-C6-1) | ✔ |
| **S** chỉ trạng thái | đèn/màu/label | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |

| Cấu trúc template | Trường schema | Fixture |
|---|---|---|
| Chuỗi tuyến tính | topology | FX-1 |
| Mảng slot có chỉ số | cardinality + indexPattern | FX-3, FX-4 |
| Xếp chồng đứng | level, layout.levels | FX-3 |
| Vòng tuần hoàn | `topology[].cycle: true` | FX-2, FX-4 |
| Dẫn dắt bởi quá trình | processLayers + Process Model Kit M6 | FX-3 |

*Ghi chú v1.5:* mạch polycom® (R2 + T1/A + T2 + L + `cycle`) được phủ bởi archetype và cấu trúc sẵn có; không cần fixture framework mới — FX-2 (vòng nghiền đứng, cycle, R2/T1) đã chứng minh các cơ chế tương ứng ở mức synthetic.
