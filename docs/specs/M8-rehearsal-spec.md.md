# M8 — Thư viện tín hiệu/tiêm lỗi + Diễn tập commissioning: Đặc tả chi tiết

**Phiên bản:** 1.3 (2026-12-31) · **Trạng thái:** SPEC ĐÃ CHỐT HƯỚNG, CHƯA DUYỆT TRIỂN KHAI phase nào  
**Thay đổi 1.3 (2026-12-31):** chốt DG8-1…DG8-5 cho cổng G8 đóng M8 (§15.2 mới): gán **P8.4b** vào G8; G8 cần **G7.2 + G7.3** (không cần G7.4/G-C/G7); phân loại "CHƯA CHẠY" còn lại thành (A) waiver có hạn + điều kiện gỡ và (B) bàn giao; §17 #8 làm rõ "baseline M0–M7"; §15.1 đồng bộ M7 v1.5 (P7.C1 crusher nghiền thô/đập, P7.C6 nghiền xi măng/clinker **polycom®** chính). Không đổi PD8.  
**Thay đổi 1.2 (2026-12-31):** chốt PD8-117…PD8-133 cho P8.8 (§14.0 mới): tình huống chính = **kỹ sư mang laptop đến site, chạy offline + LAN**; từ xa qua **VPN (cần VERIFY)** hoặc **remote desktop** vào máy kỹ sư; không mở internet, không cloud/relay; token theo phiên + vai; TLS bắt buộc qua VPN, LAN không TLS chỉ khi bật cờ + banner; hai listener; xử lý mất kết nối theo vai; kiểm sẵn sàng offline trước khi đi site; một kit VCS chung M7+M8. §15, §19, §20 cập nhật.  
**Thay đổi 1.1 (2026-12-31):** chốt PD8-100…PD8-116 cho P8.6 (§12.0 mới): chia P8.6a (profile môi trường synthetic) / P8.6b (khung replay trên historian synthetic) / P8.6c (replay X-010 thật); môi trường là **driver nội bộ**, không thêm role `env.*`; chỉ tác động bước 2 + tham số `scenable`; lớp điều biến `chain(base, envEffect)`; **15 profile** (E1–E15) chia bắt buộc/tùy chọn/Content; `timeScale` có nhãn nén thời gian; scene schema v1.1 thêm `environment` (sửa PD8-36); generator `series` (signalPrimitive v1.1); replay chỉ tín hiệu đo/giao diện, lệnh PLC chỉ để so sánh; CSV dài trung gian; ẩn danh không đổi giá trị đo. §15, §19, §20 cập nhật.  
**Thay đổi 1.0 (2026-12-30):** chốt PD8-87…PD8-99 cho P8.5 (§11.0 mới): chia P8.5a (framework, không cần X-015) / P8.5b (spike X-015 + chốt phạm vi) / P8.5c (converter trong phạm vi + runbook Classic/Pro + màn lai); trích xuất qua TIA Openness V21 → `vcs.hmi-extract/1`; mức exact/approximated/dropped có khung giữ chỗ; script Unified không thực thi; binding qua engine P7.3; faceplate theo role; đầu ra M4 sinh lại + sửa tay qua overlay; Unified synthetic FX-1; tiêu chí phạm vi do owner quyết theo số đo; HMI ngoài không đồng bộ freeze; dữ liệu X-015 `customer`. Owner xác nhận yêu cầu X-015 đã đủ. §19 cập nhật.  
**Thay đổi 0.9 (2026-12-30):** chốt PD8-73…PD8-86 cho P8.7 (§13.0 mới): 8 loại artifact (thêm `peerStubs`, `mutantSets`; `environmentProfiles` đăng ký ở P8.6); gate theo từng loại; fixture tham chiếu bắt buộc để lên `standard`; mọi assertion campaign phải bị mutant làm đỏ; tham chiếu chéo + tương thích; chuyển 3 pack built-in; đề cử qua hàng đợi `m8.promote`; API `applicableArtifacts`; advisory trong phiên. §19 cập nhật.  
**Thay đổi 0.8 (2026-12-30):** chốt PD8-57…PD8-72 cho P8.4 (§10.0 mới): P8.4a tối thiểu (G8.2) / P8.4b đầy đủ; 3D ở P8.4a = twin M6.6 + khối thô P7.2; demo quá trình FX-4 chuyển vào **P7.8** (§6.5, PD8-42 sửa); rewind rẽ nhánh journal; debrief phát lại từ bản ghi; nhiều HMI; phiên `rehearsal` không ký được; chỉ số đội đo được; chính sách dữ liệu khách (nhãn vai, giữ tới đóng dự án). §19 cập nhật.  
**Thay đổi 0.7 (2026-12-30):** chốt PD8-41…PD8-56 cho P8.3 (§9.0 mới): demo injector quá trình chuyển sang FX-1 (§6.5 sửa; FX-4 dời P7.8/P8.4); đối chiếu khối hai fixture + thay thế có OQ; ngữ nghĩa trigger; `operatorScript`; migration đọc nguyên trạng; mutant viết tay — **10 mutant bắt buộc đã duyệt** (§9.3A); trần 64 biến thể; pass/fail chỉ SoftPlc/lockstep; luật `view` trainee. §19 cập nhật.  
**Thay đổi 0.6 (2026-12-30):** chốt PD8-27…PD8-40 cho P8.2 (§8.0 mới): `appliesTo` theo archetype/role (sửa mâu thuẫn D10 ở ví dụ §8.1); `set` chỉ biến `scenable` + `assignSource` tường minh; operator chỉ setpoint qua đường HMI; `interfaces` tham chiếu peer stub; `reached` predicate; chặn load khi có injection; journal ghi giá trị đã resolve; chụp scene. Ví dụ §8.1 viết lại; §19 cập nhật.  
**Thay đổi 0.5 (2026-12-30):** chốt PD8-13…PD8-26 cho P8.1 (§6.0 mới): chia P8.1a/b/c; peer stub là artifact riêng (§6.6 cập nhật — scene P8.2 chỉ tham chiếu); `RehearsalSession` tối thiểu trong P8.1; gỡ injector = bỏ nguyên nhân, trạng thái chốt giữ tới khi reset; limits từ chối không clamp; injector quá trình chỉ schema ở P8.1. §19 cập nhật.  
**Thay đổi 0.4 (2026-12-30):** chốt PD8-1…PD8-12 cho P8.0 (§5.0 mới): chia P8.0a/b/c; một bộ hàm toán dùng chung M2 ↔ `@vcs/signals`; primitive chỉ là nguồn nền; phân loại generator/transform; ngữ nghĩa thời gian rời rạc; noise theo mẫu bước; state primitive trong snapshot; rig chuẩn TIA V21 + PLCSIM Adv V8.0 Upd1 (V19 chỉ tham khảo). §4, §5.4, §19 cập nhật.  
**Thay đổi 0.3 (2026-12-29):** đồng bộ M7 spec v0.4 (CP-1…CP-6): diễn tập brownfield — primitive `follow` + **peer stub** mô phỏng hệ hiện hữu (§5.1, §6.6), injector giao diện (§6.2, §6.6), scene/kịch bản FX-1R (§8.3, §9.2A), ma trận bao phủ gồm điểm giao diện (§9.5); behavior minh họa M7 P7.4 làm đường quan sát `twin` (§6.1); bookmark M7 P7.8 trong timeline/checklist/debrief (§9.1, §10.2, §10.4, §10.5); artifact M8 gắn template qua Template Builder P7.9 và yêu cầu artifact thiếu đi chung hàng đợi M7 §15.5 (§13); nội dung diễn tập theo từng phase content P7.C1…P7.C8 (§15.1).  
**Thay đổi 0.2:** D9/D10 (framework/content, đa loại dự án); injector hai tầng thiết bị + quá trình (§6.5); thư viện kịch bản khóa theo archetype/semantic role (§13); fixture synthetic FX-1 làm nền diễn tập, FX-4 mở rộng (§1.1, §8.3); track Content (§15).  
**Thay thế:** khung phase/nghiệm thu ở `docs/plans/M8-fault-injection-rehearsal-idea.md` §4–§7, §10, §12 (giữ file idea làm lịch sử và nguồn lý do).  
**Phụ thuộc:** `docs/specs/M7-3d-library-templates-spec.md` v0.4 (role registry gồm role giao diện Phụ lục A.1, signal contract, converter, state vocabulary, slot/template + `scope`/`interfaces` §7.1A, `@vcs/overlay`, governance pack, bookmark, hàng đợi yêu cầu §15.5). M8 **không định nghĩa lại** các khái niệm đó.  
Quy ước như các spec trước: spec thắng kiến thức sẵn có của AI; chỗ chưa chắc có mặc định + `VERIFY`; code + test hiện hành là bằng chứng, spec/plan chỉ là ý định.

## Mục lục
- [0. Quyết định nền](#0-quyết-định-nền)
- [1. Mục tiêu, phạm vi, ưu tiên](#1-mục-tiêu-phạm-vi-ưu-tiên)
- [2. Nền đã có — tái dùng, không làm lại](#2-nền-đã-có--tái-dùng-không-làm-lại)
- [3. Kiến trúc tổng thể](#3-kiến-trúc-tổng-thể)
- [4. Ma trận khả năng theo controller mode (D8)](#4-ma-trận-khả-năng-theo-controller-mode-d8)
- [5. Lớp 1–2: primitive tín hiệu và model sensor/meter (P8.0)](#5-lớp-12-primitive-tín-hiệu-và-model-sensormeter-p80)
- [6. Lớp 3: injector theo role + bàn dẫn (P8.1)](#6-lớp-3-injector-theo-role--bàn-dẫn-p81)
- [7. Luật tổ hợp nguồn tác động](#7-luật-tổ-hợp-nguồn-tác-động)
- [8. Lớp 4: IO scene (P8.2)](#8-lớp-4-io-scene-p82)
- [9. Lớp 5–6: timeline, campaign, assertion (P8.3)](#9-lớp-56-timeline-campaign-assertion-p83)
- [10. Buổi diễn tập ba cửa sổ (P8.4)](#10-buổi-diễn-tập-ba-cửa-sổ-p84)
- [11. HMI giống thiết kế thực — WinCC (P8.5)](#11-hmi-giống-thiết-kế-thực--wincc-p85)
- [12. Nhiễu môi trường + historian replay (P8.6)](#12-nhiễu-môi-trường--historian-replay-p86)
- [13. Thư viện M8 trong governance chung (P8.7)](#13-thư-viện-m8-trong-governance-chung-p87)
- [14. Diễn tập từ xa + kit (P8.8)](#14-diễn-tập-từ-xa--kit-p88)
- [15. Lộ trình và cổng G8](#15-lộ-trình-và-cổng-g8)
- [16. Mã chẩn đoán, test, ngân sách](#16-mã-chẩn-đoán-test-ngân-sách)
- [17. Tiêu chí nghiệm thu M8](#17-tiêu-chí-nghiệm-thu-m8)
- [18. Quyết định mặc định](#18-quyết-định-mặc-định)
- [19. Quyết định còn mở trước từng phase](#19-quyết-định-còn-mở-trước-từng-phase)
- [20. Việc của chủ sản phẩm](#20-việc-của-chủ-sản-phẩm)

---

## 0. Quyết định nền

| ID | Nội dung | Nguồn |
|---|---|---|
| O1 | Mục đích chính: **diễn tập commissioning trước khi ra hiện trường**; test case là sản phẩm kèm | idea §2 (21:47) |
| O2 | Đối tượng gồm **operator phía khách hàng** | idea §2 (21:50) |
| O3 | 3D và HMI giống thiết kế thực; HMI lấy từ design dự án đi kèm code PLC | idea §2 (21:50, 21:54) |
| O4 | **Ba cửa sổ độc lập**: HMI, 3D, VCS (log/thông tin hệ thống) | idea §2 (21:50) |
| O5 | Bối cảnh WinCC: dự án cũ Classic/Pro, dự án mới Unified | idea §2 (21:58) |
| O6 | Thư viện tổ hợp có kế thừa: từ khối IO cơ bản dựng dần thành kịch bản phức hợp, lưu thư viện | idea §2 (21:43) |
| P7.0 | Một writer chuẩn theo chiều tín hiệu; scene chỉ khởi tạo; injector qua lớp khai báo; force tường minh + audit; cấm last-write-wins im lặng | P7.0.md §3.5 |
| D4 | Governance thư viện **chung với M7** (pack M6.5 + lifecycle P7.6) | chốt 2026-12-28 |
| D5 | Kế thừa scene/kịch bản dùng **`@vcs/overlay`** của P7.2 | chốt 2026-12-28 |
| D6 | Checklist diễn tập = **procedure M6** sinh từ checklist template theo slot (P7.5) | chốt 2026-12-28 |
| D7 | Lộ trình xen kẽ M7/M8 (M7 spec §15) | chốt 2026-12-28 |
| D8 | **Ma trận khả năng theo controller mode** spike trong P8.0; mọi tính năng freeze/rewind/load scene tuân ma trận | chốt 2026-12-28 |
| D9 | **Framework/Content**: M8 xây khung và chứng minh trên fixture synthetic (FX-1, FX-4 của M7); kịch bản/scene theo dự án thật của công ty ở track Content | chốt 2026-12-29 |
| CP-1…CP-6 | M7 v0.4: phạm vi slot `supplied/existing/interface` + giao diện brownfield; pilot native; rule pack; behavior minh họa; bookmark; hàng đợi yêu cầu element. M8 tiêu thụ, **không định nghĩa lại** | chốt 2026-12-29 |
| PD8-1…PD8-12 | Quyết định triển khai P8.0 (§5.0) | chốt 2026-12-30 (anh Tiến: "rig V21 làm chuẩn, V19 chỉ tham khảo", "đồng ý PD8-2", "đồng ý" PD8-6, "còn lại chốt hết") |
| PD8-13…PD8-26 | Quyết định triển khai P8.1 (§6.0) | chốt 2026-12-30 (anh Tiến: "chốt PD8-17 và PD8-23 theo đề xuất, các PD còn lại chốt hết") |
| PD8-27…PD8-40 | Quyết định triển khai P8.2 (§8.0) | chốt 2026-12-30 (anh Tiến: "chốt hết theo đề xuất") |
| PD8-41…PD8-56 | Quyết định triển khai P8.3 (§9.0) + 10 mutant bắt buộc (§9.3A) | chốt 2026-12-30 (anh Tiến: "duyệt 5 mutant bắt buộc cho mỗi fixture, chốt hết theo đề xuất") |
| PD8-57…PD8-72 | Quyết định triển khai P8.4 (§10.0) | chốt 2026-12-30 (anh Tiến: "chốt hết theo đề xuất") |
| PD8-73…PD8-86 | Quyết định triển khai P8.7 (§13.0) | chốt 2026-12-30 (anh Tiến: "chốt hết theo đề xuất") |
| PD8-87…PD8-99 | Quyết định triển khai P8.5 (§11.0) | chốt 2026-12-30 (anh Tiến: "đồng ý hết các đề xuất"; yêu cầu X-015 đã đủ) |
| PD8-100…PD8-116 | Quyết định triển khai P8.6 (§12.0) + 15 profile môi trường | chốt 2026-12-31 (anh Tiến: "chốt hết theo gợi ý") |
| PD8-117…PD8-133 | Quyết định triển khai P8.8 (§14.0) | chốt 2026-12-31 (anh Tiến: "chốt các điểm ★ theo đề xuất"; laptop đến site, offline, LAN ưu tiên, VPN cần verify, cho phép remote desktop; còn lại theo đề xuất) |
| DG8-1…DG8-5 | Quyết định cổng G8 đóng M8 (§15.2) | chốt 2026-12-31 (anh Tiến: "chốt năm điểm DG8-1…DG8-5 theo đề xuất") |
| D10 | **Đa loại dự án**: kịch bản, injector, scene khóa theo **archetype + semantic role**, không theo template; một kịch bản (vd quạt trip) dùng được cho mọi template có slot khớp | chốt 2026-12-29 |

Ranh giới trung thực (bất biến): diễn tập **không thay** FAT/SAT; kết quả kịch bản là bằng chứng kiểm thử logic, chỉ thành bằng chứng FAT khi chạy trong phiên FAT M6 có ký; operator khách **không bị chấm thi**; mọi tín hiệu sinh ra mang nhãn đo/datasheet/mặc định/ước lượng/synthetic.

---

## 1. Mục tiêu, phạm vi, ưu tiên

### 1.1 Mục tiêu
Một buổi diễn tập trên một template (khung chứng minh trên **FX-1** synthetic, mở rộng **FX-4**; template công ty thật ở track Content): operator thao tác trên cửa sổ HMI, quan sát cửa sổ 3D, người dẫn trên cửa sổ VCS load scene vận hành, tiêm nhiễu và lỗi (theo kịch bản hoặc trực tiếp), đóng băng/tua lại khi controller mode cho phép, đi theo checklist commissioning, rồi debrief bằng phát lại journal và sinh punch/OQ — **cùng một server, một run, một sim clock**, lặp lại được. Với dự án dịch vụ/brownfield (M7 §7.1A), buổi diễn tập phải tập được cả **giao diện với hệ thống hiện hữu** (mất permissive, trip từ hệ cũ, hệ cũ không đáp ứng lệnh) — chứng minh trên fixture **FX-1R**.

### 1.2 Ưu tiên
| Mức | Nội dung |
|---|---|
| **P0** | P8.0, P8.1, P8.2, P8.3, P8.4 tối thiểu (G8.0–G8.2) |
| **P1** | P8.4 đầy đủ (checklist P7.5), P8.7 (phần đăng ký artifact), P8.6 profile synthetic |
| **P2** | P8.5 (chờ X-015), historian replay (chờ X-010), P8.8 diễn tập từ xa |

### 1.3 Ngoài phạm vi
Mô phỏng vật lý chi tiết (CFD, rời rạc hạt); converter WinCC Classic/Pro; chấm điểm operator khách; xác thực doanh nghiệp/SSO; diễn tập trên hệ thống thật đang vận hành (chỉ môi trường mô phỏng được cấp quyền); cooler-specific (M9); kịch bản/scene theo dự án thật của công ty (track Content); **mô phỏng logic bên trong hệ thống hiện hữu** (DCS/PLC cũ) — chỉ có peer stub hành vi tại điểm giao diện (§6.6).

---

## 2. Nền đã có — tái dùng, không làm lại

Phase đầu của mỗi P8.x bắt buộc **kiểm kê code thực** (như P7.0 Phase A) và lập bảng "đã có / thiếu / tái dùng / bổ sung".

| Nhu cầu M8 | Đã có (theo spec — `VERIFY` trên HEAD) | M8 làm |
|---|---|---|
| Nguồn tín hiệu cơ bản | M2 §3.4 source `manual/const/ramp/sine/link`, PRNG seeded trong `StepCtx.rand()` | Mở rộng thành catalog primitive (§5); không engine nguồn thứ hai |
| Lỗi tín hiệu | M2 §6.2 signal fault (stuck, freeze, invert, offset, gain, drift, noise, spike, delay, wireBreak, outOfRange, chatter, lost, stuckCmd) + thứ tự áp cố định | Injector theo role **ánh xạ** sang signal fault/equipment fault/preset M2 (§6) |
| Lỗi thiết bị | M2 §6.1 equipment fault + preset theo model | Như trên |
| Kịch bản/test | M3 DSL + M6 §9.1 scenario template (`applicability`, `inject`, `expect`) | Campaign sinh test **là scenario M3/M6** (§9.4) |
| Timeline huấn luyện | M6 §10.5 training timeline (`at`, `when … after`, inject, source), instructor station (freeze, kích lỗi tay, checkpoint SoftPlc, gương HMI), trainee kiosk, recordings, debrief, `modelApproved` | Bàn dẫn diễn tập **mở rộng instructor station**; timeline M8 là siêu tập có migration từ training timeline (§9.1) |
| Ghi/phát lại | M6 §8.3 `InputJournal` một cổng ghi nhận, replay tất định với SoftPlc/lockstep | Mọi thao tác bàn dẫn đi qua `InputJournal` |
| Snapshot | M0 `snapshotAll/restoreAll`; M5 §6.8 PLCSIM `snapshot: false` | Tuân ma trận §4 |
| Roles | M6 §3.4 `engineer/witness/instructor/trainee` | Thêm quyền theo cửa sổ (§10.3); không thêm hệ quyền mới |
| HMI | M4 designer/runtime (hmi.yaml, màn JSON, faceplate, kiosk) | Cửa sổ HMI = runtime M4/M6; P8.5 bổ sung converter Unified |
| 3D | Twin read-only M6.6 + M7 | Cửa sổ 3D = twin, không thêm đường ghi |
| FAT/punch | M6 §9.8–9.10 | Punch/OQ từ debrief dùng punch M6 |

---

## 3. Kiến trúc tổng thể

```
           ┌──────── Cửa sổ HMI (operator) ─── lệnh vận hành qua HMI runtime M4/M6
Server ────┼──────── Cửa sổ 3D (observer) ──── twin read-only, chỉ subscribe
(một run,  └──────── Cửa sổ VCS (facilitator) ─ bàn dẫn: scene/inject/timeline/checklist/log
 một clock)
  SimulationBundle (M0–M5) + PlantEngine (M2)
    └ RehearsalEngine (pha 'plant', trước model):  primitive/sensor sources → (model M2) → injector → force
  RehearsalSession: scene, timeline runner, live injections, checklist session, journal tap
  Packages mới (thuần, tất định):
    @vcs/signals    primitive + sensor model (lớp 1–2)                           deps: schemas, library
    @vcs/rehearsal  injector catalog, scene, timeline, campaign, coverage (3–6) deps: schemas, library, overlay, expr, signals
  Tái dùng: @vcs/library, @vcs/overlay, @vcs/packs, @vcs/training, @vcs/fat, @vcs/testing
```
Tên package là đề xuất; nếu kiểm kê thấy `plant`/`training` là chỗ sở hữu hợp lý thì mở rộng tại đó, không tạo package trùng.

Bất biến: (1) server là nguồn sự thật duy nhất, cửa sổ chỉ là mặt hiển thị; (2) mọi đầu vào ngoài qua `InputJournal`; (3) lõi không dùng thời gian/ngẫu nhiên thật; (4) cửa sổ 3D không ghi; cửa sổ HMI chỉ ghi qua đường HMI hiện có; chỉ cửa sổ VCS được tác động lớp mô phỏng.

---

## 4. Ma trận khả năng theo controller mode (D8)

Nguồn: M5 §6.8 (PLCSIM `snapshot: false`, `deterministic` chỉ khi lockstep), Bridge `step.freeze/resume` (M5 §5), M6 §10.5 (PLCSIM bắt đầu bằng procedure khởi động).

| Khả năng | SoftPlc (builtin) | PLCSIM lockstep | PLCSIM scaled | PLCSIM realtime / PLC ngoài |
|---|---|---|---|---|
| Tất định, replay trùng hash | ✔ | ✔ (`VERIFY` P8.0) | ✘ best-effort | ✘ best-effort |
| Freeze toàn hệ | ✔ dừng orchestrator | ✔ không gọi `step.run` | `VERIFY` `step.freeze` | ✘ — chỉ **pause plant** kèm cảnh báo PLC vẫn chạy (watchdog/timeout) |
| Rewind về snapshot | ✔ snapshotAll | ✘ trạng thái PLC không khôi phục | ✘ | ✘ |
| Load scene giữa chừng | ✔ plant + PLC qua snapshot | chỉ phần plant/operator; PLC qua **procedure** | như lockstep | như lockstep, kèm cảnh báo |
| Khởi động từ trạng thái vận hành | snapshot | procedure khởi động (M6 §10.5) | procedure | procedure |
| Tốc độ | tùy ý | ≤ tốc độ bridge | ≤ `maxFactor` | khóa 1× |

**P8.0 spike** đo và xác nhận từng ô `VERIFY` trên PLCSIM Advanced thật (pin theo version framework M5: TIA V21 + PLCSIM Adv V8.0 Upd1) — ghi số liệu, không suy luận. Kết quả cập nhật ma trận này và trở thành `capabilities` của `RehearsalSession`.

Luật UI: nút freeze/rewind/load scene chỉ hiện khi ô = ✔; ô có cảnh báo hiển thị hậu quả trước khi xác nhận; không bao giờ tuyên bố đã "tua lại" khi PLC không được khôi phục. **"Checkpoint diễn tập" với PLCSIM = procedure + scene plant**, ghi rõ không phải snapshot.

---

## 5. Lớp 1–2: primitive tín hiệu và model sensor/meter (P8.0)

### 5.0 Quyết định triển khai P8.0 (PD8-1…PD8-12, chốt 2026-12-30)
| Mã | Quyết định |
|---|---|
| PD8-1 | Tách **P8.0a** (primitive + seed + tổ hợp + `follow`, thuần), **P8.0b** (sensor model + converter M7 + chặn AF01), **P8.0c** (spike D8 trên rig). P8.0c độc lập; thiếu rig → NOT RUN + waiver, không chặn a/b; G8.0a cần a + b |
| PD8-2 | **Một bộ hàm toán**: kiểm kê M2; hàm đã có (sine/ramp/drift/noise/spike/delay…) chuyển vào `@vcs/signals`, **M2 gọi lại**, golden chứng minh hash baseline không đổi; không chuyển được mà giữ hash → giữ M2, primitive gọi hàm M2 + OQ |
| PD8-3 | Primitive **chỉ là nguồn nền** (§7.1 bước 2); biến đổi kiểu lỗi ở bước 4 luôn qua signal fault M2 qua injector (P8.1); validator cấm primitive kiểu lỗi trùng loại injector trên cùng tín hiệu |
| PD8-4 | Phân loại: **generator** `step, ramp, sine, noise, drift, spike`; **transform** `delay, firstOrderLag, rateLimit, quantize, stuckAt, dropout`; `sum/product` chỉ nhận generator; `chain` = generator/tổ hợp → transform…; sai → `SGN-E` |
| PD8-5 | Giá trị tính tại biên bước (`simTimeMs`); `firstOrderLag` rời rạc hóa chính xác α = 1 − e^(−Δt/τ); `delay` làm tròn lên bội `stepMs` + cảnh báo khi không chia hết; `rateLimit` theo Δt |
| PD8-6 | `noise` lấy mẫu theo bước, σ theo đơn vị engineering, Gauss = Box–Muller từ PRNG con; phổ phụ thuộc `stepMs` được ghi rõ; đổi `stepMs` → cảnh báo trong báo cáo phiên; nhiễu giới hạn băng → P8.6 nếu cần |
| PD8-7 | PRNG con = `hash(runSeed, sourceId)` dùng PRNG M0; `sourceId` = `slot.role` hoặc tag; đổi tên → chuỗi đổi (ghi rõ); property test độc lập nguồn |
| PD8-8 | State primitive (lag, delay buffer, drift tích lũy, hàng đợi `follow`) nằm trong `snapshotAll/restoreAll`; rewind SoftPlc + chạy tiếp trùng hash chạy liền |
| PD8-9 | NaN/±∞/tràn → cô lập nguồn, giữ giá trị hợp lệ cuối, quality `bad`, `SGN-W` một lần; nguồn khác chạy tiếp; không clamp lặng |
| PD8-10 | 6 sensor model trên `analog_sensor` M2; đầu ra engineering → **converter M7** → raw; ngoài dải đo bão hòa + cờ quality; đứt dây theo contract; model mới chỉ khi M2 không biểu đạt được + OQ; AF01 bị validator chặn |
| PD8-11 | `follow` bám **bước trước**, trễ làm tròn lên bội `stepMs`; `hold` giữ khi nguồn `bad`; phát hiện vòng kín tĩnh, vòng qua lệnh PLC hợp lệ; `negate` chỉ trong peer stub |
| PD8-12 | Spike D8 trên **TIA V21 + PLCSIM Adv V8.0 Upd1** (chuẩn), ví dụ `motor-interlock` + `crusher-sequence`: freeze/resume lockstep + scaled, lệch timer PLC khi pause plant (1/10/60 s), thời gian procedure khởi động, trôi replay best-effort (3 lần); ra báo cáo + `capabilities.json`; ô chưa đo giữ `VERIFY`. **V19 chỉ đo tham khảo khi cần, không ưu tiên, nhãn "không phải bản ghim", không cập nhật ma trận** |

### 5.1 Primitive (schema `signalPrimitive` v1, đóng băng cuối P8.0)
`step, ramp, sine, noise(seed, gauss|uniform), drift, spike, dropout, stuckAt, quantize, delay, firstOrderLag, rateLimit`. Mỗi primitive: tham số có đơn vị **engineering** của contract đích, miền hợp lệ, hàm thuần `(simTimeMs, state, rng) → value`. Kết hợp bằng `sum | product | chain` có thứ tự khai báo. Không wall-clock, không `Math.random`.

**`follow` (CP-1, dùng cho peer stub §6.6):** `follow { of: <slot.role | interface id>, delayMs, mapping: direct | negate | hold }` — giá trị nguồn bám theo một tín hiệu khác **của bước trước** (giống model M2 dùng lệnh PLC bước trước), trễ khai báo; tất định, journal như primitive khác. `negate` chỉ dùng trong peer stub để mô tả hành vi hệ hiện hữu, **không** phải cơ chế invert polarity ở binding (polarity vẫn qua tham số model M2). Vòng `follow` khép kín không qua PLC → lỗi cấu hình `SGN-E0xx`.

### 5.2 Seed
`seed` run (M0) → PRNG con theo khóa ổn định `hash(runSeed, sourceId)`; thêm/bớt nguồn khác không đổi chuỗi ngẫu nhiên của nguồn còn lại. Test bắt buộc.

### 5.3 Sensor/meter model
`temperature, pressure, flow, level, current, vibration`: bind **semantic role** + **signal contract M7** (unit/range/scaling/provenance); đầu ra engineering → converter M7 → raw qua adapter M2. Không scaling riêng. Có `tau`, `noise`, giới hạn đo, hành vi đứt dây theo contract. Dựng trên `analog_sensor`/source M2 khi đủ; model mới chỉ khi M2 không biểu đạt được.

### 5.4 Spike D8 (trong P8.0)
Đo §4 trên PLCSIM thật với ví dụ repo `motor-interlock` + `crusher-sequence` (rig thật là bắt buộc ở giai đoạn khung — phần cứng, không phải dữ liệu công ty): freeze/resume, độ lệch timer PLC khi pause plant, thời gian procedure khởi động, best-effort replay drift. Không có rig → ô giữ `VERIFY`, ghi NOT RUN, owner waiver.

### 5.5 Nghiệm thu P8.0
Bảng tính tay từng primitive (gồm biên, NaN/overflow cô lập có diagnostic); replay trùng hash với cùng seed; độc lập seed khi thêm nguồn; converter round-trip qua contract M7; AF01-like (raw hiểu như %) bị chặn; `follow` đúng trễ theo bảng tính tay và vòng kín bị báo lỗi; báo cáo spike D8.

---

## 6. Lớp 3: injector theo role + bàn dẫn (P8.1)

### 6.0 Quyết định triển khai P8.1 (PD8-13…PD8-26, chốt 2026-12-30)
| Mã | Quyết định |
|---|---|
| PD8-13 | Tách **P8.1a** (schema injector + resolve slot→tag qua binding đã duyệt + ánh xạ M2 + catalog tầng thiết bị), **P8.1b** (injector giao diện + peer stub FX-1R), **P8.1c** (bàn dẫn + phiên tối thiểu + `capabilities` + probe quyền); G8.0 = P8.0 + P8.1a/b/c |
| PD8-14 | **Peer stub là artifact riêng** `peerStub` v1: mỗi role `interface.*` chiều `in` → một primitive; P8.1 nạp trực tiếp vào phiên; scene P8.2 **tham chiếu**, không chép |
| PD8-15 | **`RehearsalSession` tối thiểu** trong P8.1 trên session training/instructor M6: run, injection đang hoạt động, journal tap, `capabilities` từ `capabilities.json` (thiếu → mặc định an toàn theo §4 + `VERIFY`), `official: false`; ba cửa sổ/scene/timeline/checklist để sau |
| PD8-16 | Mỗi mục catalog **ánh xạ fault/preset M2 có sẵn** (kiểm kê trước code); không biểu đạt được → `unavailable` + OQ, UI xám có lý do, không viết model mới |
| PD8-17 | **Gỡ = bỏ nguyên nhân.** Signal fault: về giá trị nền ở bước sau; equipment fault: trạng thái chốt theo model M2/PLC **giữ tới khi reset** qua đường vận hành bình thường; bàn dẫn hiện "đã gỡ nguyên nhân, còn chốt: …". Không có nút "gỡ + reset model" |
| PD8-18 | Limits = giao (profile ∩ miền contract M7); vượt → **từ chối**, không clamp; mỗi injection có thời lượng bắt buộc ≤ `maxDurationMs`, hết hạn tự gỡ theo PD8-17 + journal |
| PD8-19 | Cùng loại trên cùng tín hiệu → từ chối (đổi = gỡ/tiêm lại hoặc lệnh "chỉnh" có journal); khác loại → theo thứ tự signal fault M2 §7.1; primitive kiểu lỗi trùng → chặn (PD8-3) |
| PD8-20 | Quyền mặc định `[engineer, instructor]`; profile chỉ thu hẹp; witness/trainee không tiêm — **probe API** |
| PD8-21 | Slot `existing` chỉ injector giao diện; thiết bị không slot chỉ signal fault theo role đã bind; ngoài phạm vi slot instance → chặn |
| PD8-22 | Giao diện chiều `out`: biến đổi **giá trị peer stub nhìn thấy** (đầu vào `follow`), không ghi TagDB, PLC output thật không đổi (probe); chiều `in`: signal fault M2 trên nguồn nền peer stub; `peerNoResponse`/`peerSlowResponse` = thay `mapping`/`delayMs` của `follow` trong thời gian tiêm |
| PD8-23 | Mặc định synthetic có nhãn: trễ đáp ứng peer **3 s**, timeout `peerSlowResponse` **10 s**; là dữ liệu profile; thay bằng tài liệu giao diện ở P7.C8 |
| PD8-24 | Injector tầng quá trình: P8.1 chỉ **schema + validator** `target {processBlock, param}`, trạng thái "không khả dụng" khi chưa có process model; thực thi + nghiệm thu ở **P8.3** |
| PD8-25 | `effectiveSource {base, transforms[], forced}` có API, hiện Watch/bàn dẫn/log; lọc khỏi topic trainee phía server (probe) |
| PD8-26 | Injector lỗi/NaN → tự gỡ + `INJ-E/W`, kernel chạy tiếp; **mỗi mục catalog một test tự động trên FX-1** (tiêm → `expectedObservables` không-illustrative trong N bước → gỡ → kiểm PD8-17); replay SoftPlc trùng hash. Catalog synthetic đóng pack built-in `core-injectors` (M6.5); đăng ký loại vào P7.6 ở P8.7 |

### 6.1 Injector profile
```yaml
schemaVersion: 1
id: core.conveyor.pullCordTrip
appliesTo: { family: conveyor, roles: [conveyor.pullCordHealthy] }
effect: { equipmentFault: pullCordTrip }          # hoặc signalFault {role, type, params} / preset M2
expectedObservables: [ "conveyor.pullCordHealthy == false", "motor.runFeedback -> false" ]
visibleOn: [hmi, twin, log]                         # hoặc ghi rõ none
limits: { maxDurationMs: …, maxMagnitude: … }      # giới hạn an toàn diễn tập
permission: [engineer, instructor]
```
Injector gắn vào **slot template M7**: chọn slot → biết tag qua binding đã duyệt, không khai tay tag. `visibleOn: twin` dùng behavior M7 (gồm behavior minh họa P7.4/CP-4: màu nhiệt + hotspot, rung minh họa, mức silo); hiệu ứng chỉ minh họa thì `expectedObservables` ghi nhãn `illustrative` và **không** dùng làm assertion. Slot `scope: existing` không nhận injector thiết bị (không có model) — chỉ injector giao diện §6.6. Thiết bị không có slot → chỉ injector cấp signal (signal fault M2) theo role đã bind.

### 6.2 Catalog đợt đầu (tầng thiết bị, khóa theo archetype/role)
overload, failToStart, contactorStuck, notReady, localMode, vfdTrip, speedDeviation, pullCordTrip, beltSlip, beltBlocked, zero-speed stuck, sensor wireBreak/drift/stuck, mất feedback chạy, van kẹt — khai theo semantic role/family (`motor.*`, `drive.*`, `conveyor.*`, `valve.*`, `sensor.*`), áp được cho mọi template có slot khớp; **mỗi mục ánh xạ fault/preset M2 có sẵn**; mục nào M2 không biểu đạt được → OQ, không tự viết model mới trong P8.1.

**Injector giao diện (CP-1)** khóa theo role `interface.*` (M7 Phụ lục A.1): `permissiveLost`, `tripFromExisting`, `peerNoResponse` (hệ cũ không đáp ứng `startRequest`), `peerSlowResponse` (trễ vượt timeout), `runningLostUnexpected`, cộng signal fault M2 trên tín hiệu giao diện (stuck, chatter, wireBreak, delay). Chiều `in`: biến đổi tín hiệu hệ cũ gửi vào; chiều `out`: chỉ làm peer stub "không thấy" lệnh (giống `lost/stuckCmd` §7.2) — PLC output thật không đổi.

### 6.3 Bàn dẫn (mở rộng instructor station M6)
Tiêm/gỡ trực tiếp, chỉnh cường độ/thời lượng trong `limits`, danh sách lỗi đang hoạt động, **nhãn nguồn hiệu lực** trên tín hiệu (§7.3), ghi chú. Mọi thao tác → `InputJournal` + audit (người, vai, sim time, lý do).

### 6.4 Nghiệm thu P8.1
Mỗi injector có hiệu ứng quan sát được đúng `visibleOn` (hoặc khai none); probe: operator/trainee/witness không tiêm được; tiêm ngoài phạm vi slot bị chặn; injector lỗi bị cô lập không sập kernel; gỡ trả về đúng trạng thái; replay trùng hash (SoftPlc); trên **FX-1R** mỗi injector giao diện cho hiệu ứng đúng tính tay, injector thiết bị bị chặn trên slot `existing`.

### 6.5 Tầng quá trình (process-level injector)
Template dẫn dắt bởi quá trình (cooler, preheater/prepol SC, VRM) cần nhiễu ở mức quá trình, không chỉ lỗi thiết bị: vd tắc cyclone, dao động lưu lượng liệu, tụt áp dưới ghi, đổi độ ẩm liệu.
- Injector tầng quá trình tác động **tham số/khối của Process Model Kit M6 §11.1** (khai `target: { processBlock, param }`), qua `InputJournal`, cùng luật audit/quyền/limits §6.1.
- Template/fixture **chưa có process model** → injector quá trình **không khả dụng**, UI ghi rõ; **cấm** giả lập bằng cách chỉnh trực tiếp tag đầu ra.
- Mô hình quá trình dùng cho diễn tập tuân `modelApproved` (M6 §10.5); chưa duyệt → nhãn "chưa phê duyệt".
- Giai đoạn khung (v0.7 — PD8-42): chứng minh trên một process block synthetic tối thiểu gắn **FX-1** (vd `MassBalance` feeder → bin hoặc tải crusher theo lưu lượng), nhãn synthetic, nghiệm thu ở P8.3. Bản FX-4 (áp dưới ghi theo quạt + damper) thuộc **P7.8** (PD8-59), nghiệm thu ở G7.3.

### 6.6 Peer stub cho hệ thống hiện hữu (CP-1)
Dự án brownfield cần một phía "hệ cũ" để diễn tập giao diện; VCS **không** mô phỏng logic bên trong hệ cũ.
- **Peer stub** = tập nguồn nền cho các tín hiệu giao diện chiều `in` của instance, là **artifact riêng `peerStub`** (PD8-14); scene (§8.1, nhóm `interfaces`) chỉ tham chiếu, dựng **chỉ từ primitive** (`const`, `step`, `follow`…): vd `interface.runningActive` = `follow(startRequest, delayMs: 3000)`, `interface.permissiveHealthy` = `const true`.
- Tín hiệu giao diện chiều `out` do PLC ghi như mọi lệnh; peer stub đọc ở bước sau qua `follow`.
- Một tín hiệu giao diện chỉ có **một** nguồn nền (§7.2); peer stub trùng nguồn với generator → `RHS-E0xx`.
- Slot `existing` hiển thị trên twin theo tín hiệu giao diện liên quan (M7 §7.1A); không có tín hiệu → ghost trung tính, không suy trạng thái.
- Nhãn trên bàn dẫn và log: "peer stub — hành vi giả định của hệ hiện hữu"; thông số trễ/hành vi lấy từ tài liệu giao diện của dự án khi có (track Content), synthetic có nhãn khi chưa có.
- Nghiệm thu thuộc P8.1/P8.2 trên FX-1R.

---

## 7. Luật tổ hợp nguồn tác động

### 7.1 Thứ tự một bước (trong pha `plant`, không đổi M0 §6.7)
1. Áp đầu vào ngoài đã journal (scene seed, lệnh bàn dẫn, ghi HMI) — đầu bước.
2. **Nguồn giá trị nền**: generator/primitive/sensor model hoặc `source` M2 — **một nguồn nền duy nhất** mỗi tín hiệu.
3. Model thiết bị M2 tính (dùng lệnh PLC bước trước, có equipment fault).
4. **Injector** biến đổi theo thứ tự signal fault M2 (`delay → gain → offset → drift → noise → spike → stuck/freeze/invert/chatter/outOfRange/wireBreak`).
5. **Force** (nếu có) thắng cuối cùng, gắn cờ forced.
6. Ghi TagDB bằng source `plant` (owner không đổi).

### 7.2 Luật
- Hai nguồn nền trên cùng tín hiệu → **lỗi cấu hình** (`RHS-E0xx`), không chọn ngầm.
- Scene **không** là nguồn liên tục: chỉ đặt giá trị/trạng thái ban đầu hoặc đổi tham số nguồn nền tại một thời điểm journal.
- Injector chỉ trên tín hiệu có `faultTransformable` (M7 capability) hoặc qua equipment fault của model.
- Lệnh `controllerToPlant` không bị scene/generator ghi; chỉ injector `lost/stuckCmd` (phía plant thấy) — PLC output thật không đổi.

### 7.3 Hiển thị nguồn hiệu lực
Mỗi tín hiệu có `effectiveSource = { base, transforms[], forced }` đọc được ở Watch, bàn dẫn và log (không ở cửa sổ operator nếu lộ đáp án — §10.3).

---

## 8. Lớp 4: IO scene (P8.2)

### 8.0 Quyết định triển khai P8.2 (PD8-27…PD8-40, chốt 2026-12-30)
| Mã | Quyết định |
|---|---|
| PD8-27 | Tách **P8.2a** (schema + resolve + validate + kế thừa/ghép), **P8.2b** (engine load: diff, áp, controller, `reached`, luật load giữa chừng), **P8.2c** (thư viện scene FX-1/FX-1R + chụp scene + UI bàn dẫn); G8.1 cùng P8.3 |
| PD8-28 | `appliesTo` theo **archetype/family + slot role + `scope`**; không khóa id template (D10, §13) |
| PD8-29 | `plant` có hai động từ: **`set`** (đặt một lần lúc load) và **`assignSource`** (gán/thay nguồn nền primitive lúc load, sau đó primitive chạy liên tục); thay nguồn nền đang có cần `replace: true`, không khai → lỗi hai nguồn nền |
| PD8-30 | `set` chỉ trên biến trạng thái model **`scenable`** (mức, nhiệt, vị trí, tải liệu, bộ đếm…) lấy từ kiểm kê M2 (thiếu → OQ); **cấm** đặt trạng thái chạy/dừng/feedback do PLC điều khiển — trạng thái vận hành đi qua controller (snapshot/procedure) |
| PD8-31 | `operator` chỉ ghi setpoint/chế độ role `operatorToController` loại setpoint, **qua đường ghi HMI** (owner operator, limits); **không** ghi lệnh start/stop/reset (thuộc procedure) |
| PD8-32 | `interfaces: [{ peerStub: <id>@<version>, overrides }]`; override chỉ tham số (trễ, timeout, const) — PD8-14 |
| PD8-33 | `controller` theo `capabilities`: SoftPlc snapshot có tên **gắn hash chương trình/baseline** (lệch → từ chối, gợi ý procedure); PLCSIM/PLC → procedure M6 §10.5. Scene khai **`reached`** (predicate DSL M3 + timeout); chỉ "đạt" khi mọi predicate đúng, không đạt → **đạt một phần** + predicate sai; không bao giờ báo đã load khi chưa đạt |
| PD8-34 | Load giữa chừng chỉ khi ô ma trận §4 cho phép; còn injection đang hoạt động → **chặn**, lựa chọn tường minh "gỡ tất cả rồi load" (journal; chốt giữ theo PD8-17, hiện trong diff); ô cảnh báo → hiện hậu quả trước xác nhận; `freeze` ✔ → tự freeze trong lúc áp |
| PD8-35 | Kế thừa = `base` + overlay khóa id; **mọi mục `plant/operator/interfaces` có `id`**; ghép = `compose: [...]` theo thứ tự; chạm cùng mục → lỗi trừ khi scene sau khai `override: true` cho mục đó |
| PD8-36 | *(sửa 1.1 bởi PD8-109: scene v1.1 có khóa `environment`)* Không có nhóm `environment` ở P8.2; môi trường khai bằng `assignSource` trên role `env.*` nếu registry có; environment profile chính thức ở P8.6 |
| PD8-37 | Mục `required` (mặc định) thiếu slot/role → **cả scene không áp dụng** + báo cáo; `optional: true` thiếu → bỏ qua có báo cáo; không áp một phần lặng |
| PD8-38 | Journal ghi **một sự kiện `scene.load` chứa danh sách giá trị đã resolve** + hash scene; replay áp đúng danh sách, không resolve lại |
| PD8-39 | **Chụp scene** (P8.2c) từ trạng thái đang chạy: chỉ biến `scenable` + setpoint + tham chiếu peer stub + predicate `reached` gợi ý; kỹ sư xem diff rồi lưu; không chụp trạng thái PLC |
| PD8-40 | Giá trị có đơn vị, đổi qua contract M7, lệch → lỗi; load chỉ `engineer/instructor` (probe API); lưu `rehearsal/scenes/*.yaml` + pack built-in `core-scenes` (synthetic); vòng đời qua P8.7 |

### 8.1 Định nghĩa
Scene = **điều kiện ban đầu phía plant + setpoint operator + peer stub** tại một thời điểm, khóa theo archetype/slot/semantic role (v0.6 — PD8-28…PD8-33):
```yaml
schemaVersion: 1
id: core.scene.L.fullLoad
base: { scene: core.scene.L.normalRun, version: 1.0.0, sha256: "…" }   # kế thừa qua @vcs/overlay
appliesTo: { archetype: L, slots: [ { role: feeder }, { role: bin } ], scope: [supplied] }
plant:
  - { id: binLevel,  slot: bin,    set: { levelPct: 75 } }                                   # chỉ biến scenable
  - { id: feedRate,  slot: feeder, assignSource: { kind: step, v0: 600, v1: 600, t0: 0, unit: t/h }, replace: true }
operator:
  - { id: feederSp,  slot: feeder, role: hmi.setpoint, value: 80, unit: "%" }               # qua đường ghi HMI
interfaces: []                     # FX-1R: [ { id: upstream, peerStub: fx1r.upstream-crusher@1.0.0, overrides: { responseDelayMs: 3000 } } ]
controller: { softplc: { snapshot: snap_full_load, programHash: "…" }, default: { procedure: std.startLine } }
reached: { all: [ "bin.levelPct >= 70", "feeder.runFeedback == true" ], timeoutMs: 120000 }
```

### 8.2 Load
Diff trước khi load (giá trị hiện tại → giá trị scene); dây chuyền đang chạy → xác nhận; phần controller theo ma trận §4. Scene ghi ngoài nhóm khai báo bị chặn (nhóm hợp lệ: `plant`, `operator`, `interfaces`). Ghép scene con, diff hai scene dùng `@vcs/overlay` (khóa theo id).

### 8.3 Thư viện scene mẫu (synthetic)
FX-1: normalRun, fullLoad, plannedStop, emergencyStop, restartAfterPowerLoss. FX-4 (sau P7.8): normalRun, fanTrip-ready. **FX-1R** (CP-1): normalRun-withPeer (hệ cũ chạy, permissive có), peerStopped (hệ cũ dừng, chờ permissive). Scene khai theo slot/role nên tái dùng được cho template thật cùng cấu trúc ở track Content.

### 8.4 Nghiệm thu P8.2
Load từng scene đưa FX-1 đúng trạng thái khai (SoftPlc: hash trạng thái; PLCSIM: theo ma trận); diff đúng; probe ngoài phạm vi; kế thừa sửa con không đổi cha; xung đột nguồn nền bị báo; scene FX-1R đặt peer stub đúng và load trên instance không có điểm giao diện tương ứng bị báo "không áp dụng".

---

## 9. Lớp 5–6: timeline, campaign, assertion (P8.3)

### 9.0 Quyết định triển khai P8.3 (PD8-41…PD8-56, chốt 2026-12-30)
| Mã | Quyết định |
|---|---|
| PD8-41 | Tách **P8.3a** (engine timeline + trigger + sự kiện + kế thừa + migration), **P8.3b** (assertion + campaign + sinh test + mutant + truy vết + ma trận bao phủ), **P8.3c** (hai fixture G8.1 + demo injector quá trình); G8.1 = P8.2 + P8.3 |
| PD8-42 | Demo injector quá trình trên **FX-1** (process block synthetic Process Kit M6.5); FX-4 dời **P7.8** (sửa bởi PD8-59) (§6.5) |
| PD8-43 | **Đối chiếu khối** từng bước hai fixture → primitive/injector/scene/peer stub trước khi code; thiếu → **thay bằng khối gần nhất có sẵn**, ghi trong fixture + OQ, **owner duyệt từng thay thế**; không viết model mới (PD8-16) |
| PD8-44 | Trigger: `at` sim time phiên; `when` **sườn lên, một lần** (`repeat: true` + `cooldownMs` nếu cần); `after {event, delayMs}` tính từ lúc sự kiện tham chiếu **thực bắn**; cùng bước → **thứ tự khai**; `randomWindow` PRNG con `hash(runSeed, timelineId, eventId)`; sự kiện không bắn → báo cáo, không lỗi |
| PD8-45 | `inject` bắt buộc `durationMs` hoặc `clear` ghép cặp; validator kiểm tĩnh chồng cùng loại (PD8-19); `scene` giữa timeline bắt buộc `clearInjections: true` khi có thể còn injection, không suy được → kiểm runtime theo PD8-34 |
| PD8-46 | Campaign khai **`operatorScript`** (action map M6); `onOperatorAction` không có script → "không kiểm được tự động", không xanh giả; thao tác bàn dẫn chỉ trong phiên diễn tập |
| PD8-47 | Migration: reader đọc **nguyên trạng** `training/scenarios/*.yaml`; "nâng cấp" tạo file mới, giữ file cũ; test mọi file cũ cùng điểm + cùng hash |
| PD8-48 | **Mutant viết tay** là dữ liệu fixture; mỗi fixture ≥ 5 mutant bắt buộc (§9.3A); trên logic đúng test xanh; mỗi mutant làm **≥ 1 test đỏ đúng assertion ghi trong bảng**; không đỏ → tương đương (ghi lý do) hoặc thiếu assertion (bắt buộc sửa) |
| PD8-49 | Biến thể campaign: danh sách hoặc lưới, **trần 64**; test sinh vào `verify/generated/<campaign>/` có khối truy vết; sinh lại = version mới + diff, không ghi đè test đã dùng trong FAT ký |
| PD8-50 | Pass/fail chỉ tính trên SoftPlc/lockstep; PLCSIM scaled/realtime = best-effort + dung sai + flaky M6, không dùng đóng cổng |
| PD8-51 | Ma trận bao phủ từ RunStore, lần chạy gần nhất trên baseline hiện tại; pass/fail/chưa tiêm/**không khả dụng**/không áp dụng; hàng riêng giao diện + tầng quá trình; xuất XLSX |
| PD8-52 | `view` trainee mặc định tắt; khi bật chỉ chuyển tới bookmark `neutral` hoặc slot mà sự cố liên quan **đã bắn**; probe |
| PD8-53 | Assertion vào FAT chỉ khi kỹ sư chọn đưa vào procedure M6, có truy vết; kết quả campaign không phải bằng chứng FAT |
| PD8-54 | Kế thừa timeline qua `@vcs/overlay`; **mọi sự kiện có `id`**; con chỉ thêm/sửa tham số/tắt (`enabled: false`), không xóa lặng |
| PD8-55 | Timeline có **`maxDurationMs` bắt buộc** + sự kiện `end`; hết giờ → kết thúc + báo cáo sự kiện chưa bắn |
| PD8-56 | Lưu `rehearsal/timelines/`, `rehearsal/campaigns/`; pack built-in `core-scenarios-m8` (synthetic, 2 fixture G8.1); vòng đời P8.7; mã `RHS-*` |

### 9.1 Timeline
Siêu tập của training timeline M6 §10.5 (có migration test đọc mọi `training/scenarios/*.yaml` hiện có). Sự kiện: `scene`, `inject/clear`, `source`, `note`, `view`, `end`. `view { bookmark }` (CP-5) gợi ý góc nhìn bookmark M7 cho cửa sổ 3D — cửa sổ của người dẫn chuyển ngay; cửa sổ trainee chỉ chuyển nếu phiên bật "dẫn góc nhìn" và **không** được lộ vị trí lỗi chưa xảy ra (server lọc như §10.3). Trigger: `at` (sim time), `when` (biểu thức engine expr hiện có), `after`, `onOperatorAction` (action map M6), `randomWindow {from,to}` seeded. Kế thừa kịch bản cha qua `@vcs/overlay`. Bàn dẫn được kích ngay/hoãn/bỏ qua sự kiện (như M6) — đều journal.

### 9.2 Ví dụ chuẩn "ca đêm mưa" (idea §4)
fullLoad → môi trường lạnh dần → drift mức BIN01 +8%/20 phút → dòng CR01 dao động → t=15 phút sụt áp 0,5 s → t=18 phút pull-cord BC02. Kỳ vọng: không alarm drift giả quá sớm, CR01 không trip oan vì sụt áp, dừng đúng thứ tự, AF01 hết decel mới mất RUN_FB. Tag CR01/BIN01/BC02/AF01 là tên trong ví dụ repo `crusher-sequence`, chạy trên FX-1 — **toàn bộ synthetic**. Dựng **chỉ từ khối thư viện khóa theo role**, là fixture bắt buộc của G8.1.

### 9.2A Ví dụ brownfield "hệ cũ mất permissive" (CP-1, fixture FX-1R)
normalRun-withPeer → t=5 phút `peerSlowResponse` 8 s trên khởi động lại → t=10 phút `permissiveLost` 2 s → t=14 phút `tripFromExisting`. Kỳ vọng: logic cấp mới chờ đúng timeout rồi báo lỗi giao diện thay vì chạy mù; mất permissive ngắn không làm trip nếu thiết kế có lọc, hoặc dừng đúng thứ tự nếu không; trip từ hệ cũ dừng phần cấp mới theo C&E mẫu. Toàn bộ synthetic; fixture bắt buộc của G8.1 cùng "ca đêm mưa".

### 9.3 Assertion
Dùng DSL M3 (`assert, within, never, stableFor, ordered`). Không DSL mới.

### 9.3A Mutant bắt buộc (PD8-48, duyệt 2026-12-30)
Mỗi mutant là bản vá nhỏ logic SoftPlc mẫu trong fixture; tham số (`filterMs`, `pulseMinMs`, timeout, decel) là synthetic, thay theo FS/C&E ở track Content.

**Ca đêm mưa (FX-1):**
| ID | Mutant | Sự kiện lộ | Assertion phải đỏ |
|---|---|---|---|
| M-N03 | Trip CR01 tức thời khi dòng vượt ngưỡng (không trễ/đặc tính) | Dòng CR01 dao động | `never CR01.trip while I < Iqt for ≥ t_qt` |
| M-N04 | Không ride-through: mất RUN_FB 0,5 s coi là trip, chốt lỗi | Sụt áp 0,5 s | `never line.stopped within 2 s after dip ≤ 0,5 s` |
| M-N06 | Đảo thứ tự dừng (băng xả trước feeder/crusher) | Pull-cord BC02 | `ordered(feeder.stop, CR01.stop, BC02.stop)` |
| M-N07 | Pull-cord BC02 chỉ dừng BC02, không dừng ngược dòng | Pull-cord BC02 | `within 1 s: feeder.stop and CR01.stop` |
| M-N09 | AF01 mất RUN_FB ngay khi stop, không chờ decel | Dừng dây chuyền | `stableFor(AF01.runFb, decelMs) after stop` |

**Hệ cũ mất permissive (FX-1R):**
| ID | Mutant | Sự kiện lộ | Assertion phải đỏ |
|---|---|---|---|
| M-R01 | Không timeout chờ `runningActive` | `peerSlowResponse` | `within timeout + 1 bước: interfaceFault` |
| M-R03 | Khởi động thiết bị mới ngay sau `startRequest`, bỏ qua `runningActive` | `peerSlowResponse` | `never newLine.feeder.run before peer.runningActive` |
| M-R04 | Mất permissive 2 s trip ngay dù thiết kế lọc 3 s | `permissiveLost` 2 s | `never trip while permissiveLost < filterMs` |
| M-R06 | `tripFromExisting` chỉ dừng thiết bị đầu, không theo C&E | `tripFromExisting` | `ordered stop theo C&E` + `within T: all newLine stopped` |
| M-R07 | Tự khởi động lại khi permissive trở lại | Kết thúc `permissiveLost` | `never restart without operator cmd` |

Mutant tùy chọn (không chặn G8.1): M-N01, M-N02, M-N05, M-N08, M-N10, M-N11, M-N12; M-R02, M-R05, M-R08, M-R09, M-R10 (danh sách trong `docs/plans/P8.3.md` §7.3).

### 9.4 Campaign và test
Campaign = kịch bản + assertion + biến thể tham số → **sinh scenario M3/M6** (đi vào thư viện kịch bản, Verify, phiên FAT nếu kỹ sư chọn). Truy vết: test → campaign/version → kịch bản/version → injector/scene/version.

### 9.5 Ma trận bao phủ
fault × equipment(slot) × kết quả (pass/fail/chưa tiêm/không áp dụng), từ catalog injector và instance template; **điểm giao diện** (`interfaces`) là một hàng riêng; slot `existing` hiện "không áp dụng — ngoài phạm vi cấp", không tính là thiếu bao phủ.

### 9.6 Nghiệm thu P8.3
Ca đêm mưa và "hệ cũ mất permissive" chạy trọn, replay trùng hash (SoftPlc/lockstep); test sinh ra xanh trên logic đúng và **đỏ trên mutant chủ động** (assertion không xanh giả); sửa con không phá cha; ma trận đếm đúng; migration training timeline không đổi kết quả phiên cũ.

---

## 10. Buổi diễn tập ba cửa sổ (P8.4)

### 10.0 Quyết định triển khai P8.4 (PD8-57…PD8-72, chốt 2026-12-30)
| Mã | Quyết định |
|---|---|
| PD8-57 | **P8.4a tối thiểu** (bước 6, G8.2): phiên, ba cửa sổ, freeze/rewind, checklist viết tay, debrief, punch/OQ, probe. **P8.4b đầy đủ** (sau P7.5, cần P7.4): procedure sinh từ checklist template + mục giao diện, 3D có LOD/CP-4/lớp an toàn, checklist trỏ bookmark |
| PD8-58 | 3D ở P8.4a = twin M6.6 + twin khối thô P7.2 + bookmark M6.6 + ghost `existing`; LOD/CP-4/an toàn chỉ ở P8.4b |
| PD8-59 | Demo quá trình FX-4 chuyển vào **P7.8** (G7.3), không thuộc P8.4 |
| PD8-60 | Vòng đời `prepare → running ⇄ frozen → debrief → closed`; `closed` chỉ đọc; nút freeze/rewind/load scene chỉ hiện khi ô ma trận ✔; PLCSIM realtime "freeze" = pause plant + cảnh báo PLC vẫn chạy |
| PD8-61 | **Rewind rẽ nhánh**: tạo segment journal mới từ checkpoint, segment cũ giữ; debrief xem mọi segment trên một trục có điểm rẽ; chỉ SoftPlc rewind thật; PLCSIM = checkpoint diễn tập (procedure + scene plant) có nhãn |
| PD8-62 | Debrief **phát lại từ bản ghi** (recordings M6) mọi mode; re-simulate "nếu khác đi" chỉ SoftPlc, tùy chọn |
| PD8-63 | Nhiều cửa sổ HMI; lệnh qua đường HMI + journal người thao tác; giới hạn trainee/phiên cấu hình (mặc định 4) |
| PD8-64 | Cửa sổ nối lại nhận snapshot trạng thái từ server rồi subscribe; e2e: lệch sim time ba cửa sổ ≤ 1 bước sau nối lại |
| PD8-65 | Phiên procedure **`rehearsal`**: ghi kết quả + ghi chú; **API từ chối ký** (probe); báo cáo watermark "Diễn tập — không phải FAT"; P8.4a procedure FX-1 viết tay; P8.4b procedure sinh từ template (PD-40) |
| PD8-66 | Chỉ số đội: (1) thời gian khôi phục = sự cố bắn → predicate `recovered` đúng; (2) bước checklist đúng thứ tự / tổng; (3) bao phủ tình huống = sự cố đã diễn tập / sự cố trong kịch bản; không chỉ số cá nhân |
| PD8-67 | Operator khách: không điểm, không chỉ số cá nhân; bản ghi/báo cáo dùng **nhãn vai** (Operator A/B) trừ khi người dẫn nhập tên; báo cáo cho khách lọc đáp án, nguồn hiệu lực, chỉ số đội |
| PD8-68 | Journal/bản ghi/debrief lưu cùng dự án (RunStore); giữ **tới khi đóng dự án**, xóa theo chính sách giữ M6 §11.5; `classification: customer` |
| PD8-69 | Punch/OQ từ debrief: chỉ engineer/instructor tạo, witness nhận xét; gắn `{slot | interface, simTimeMs, segment, cameraPose, sự kiện}`; punch M6; góc nhìn lưu trong punch |
| PD8-70 | Banner "Diễn tập — không phải FAT" + chỉ báo freeze ở cả ba cửa sổ, không che HMI |
| PD8-71 | Ngân sách: HMI ≤ 200 ms / 1 000 tag khi chạy ba cửa sổ + timeline + 50 injector (máy đích P7.1); 3D theo M6.6 (P8.4a) / P7.4 (P8.4b); không đạt → OQ, không hạ tiêu chí |
| PD8-72 | Bố cục đa màn hình lưu client; không bắt buộc Electron (OQ-690); kiểm vai mỗi route phía server (trainee `/desk` → 403) |

### 10.1 Phiên
`RehearsalSession` mở rộng phiên training M6 (không phiên độc lập thứ ba): `prepare → running ⇄ frozen → debrief → closed`. Gắn baseline, template instance, scene khởi đầu, kịch bản (tùy), procedure checklist (D6), controller mode + `capabilities` (§4). `official: false` luôn; nhãn "Diễn tập — không phải FAT".

### 10.2 Ba cửa sổ
| Cửa sổ | Route đề xuất | Nội dung | Ghi |
|---|---|---|---|
| HMI | `/rehearse/:s/hmi` | HMI runtime kiosk, alarm, trend, faceplate | chỉ qua đường HMI hiện có |
| 3D | `/rehearse/:s/twin` | twin M7, bookmark (M7 P7.8), LOD, behavior minh họa có nhãn, ghost slot `existing` | không |
| VCS | `/rehearse/:s/desk` | bàn dẫn, timeline sắp tới, đáp án kỳ vọng, nguồn hiệu lực, checklist, log | lớp mô phỏng |
Mỗi cửa sổ là tab/cửa sổ trình duyệt riêng, subscribe cùng run qua WS v2; freeze = server dừng, cả ba thấy cùng `simTimeMs`; lưu bố cục đa màn hình theo người dùng (client). Electron (OQ-690) không bắt buộc.

### 10.3 Quyền theo cửa sổ
Vai `trainee` (operator, gồm khách) chỉ mở HMI + 3D; server **lọc** mọi dữ liệu bàn dẫn (sự kiện sắp tới, injector đang hoạt động, nguồn hiệu lực, đáp án) khỏi topic của vai này. `instructor/engineer` mở cả ba. `witness` quan sát. Probe bắt buộc qua API, không chỉ ẩn UI.

### 10.4 Checklist
P8.4 tối thiểu: procedure FX-1 mẫu viết tay theo cấu trúc M6 §9.8. Sau P7.5: procedure sinh từ checklist template theo slot, gồm **mục kiểm giao diện** cho `interfaces` (M7 §7.1A); bước checklist có thể trỏ bookmark để mở đúng cảnh. Bước diễn tập ghi kết quả nhưng **không ký**.

### 10.5 Debrief và chỉ số
Phát lại journal theo sim time, dừng hình tại sự cố, đánh dấu chỗ lúng túng/lỗi logic → **punch M6 hoặc OQ** gắn slot hoặc điểm giao diện; dừng hình lưu kèm bookmark góc nhìn tại thời điểm đó. Chỉ số đội nội bộ: thời gian khôi phục, tỉ lệ xử lý đúng quy trình, bao phủ tình huống. Với operator khách: chỉ ghi quan sát/góp ý, **không điểm số cá nhân**; ai xem số liệu chi tiết và lưu bao lâu là quyết định mở (§19).

### 10.6 Nghiệm thu P8.4
Journey đầu-cuối trên FX-1: operator khởi động từ HMI → người dẫn tiêm lỗi → 3D phản ánh → freeze cả ba (theo ma trận) → debrief tua đúng thời điểm → punch/OQ sinh ra; probe: trainee không nhận dữ liệu bàn dẫn, không tiêm, 3D không ghi; e2e kiểm đồng bộ sim time ba cửa sổ; sự kiện `view` không lộ vị trí lỗi sắp tới cho trainee (probe); chạy được ít nhất SoftPlc, PLCSIM ghi theo ma trận hoặc NOT RUN.

---

## 11. HMI giống thiết kế thực — WinCC (P8.5)
- **Unified (đường 1):** spike trên project thật X-015 qua TIA Openness: đo tỉ lệ object/tag binding/dynamic/script chuyển đổi, phần mất; converter → mô hình HMI M4 **chỉ trong phạm vi đo được**; phần không chuyển liệt kê tường minh trong sản phẩm.
- **Classic/Pro (đường 2):** runbook trạm WinCC runtime thật nối PLCSIM/VCS qua OPC UA/S7 (M4/M5) — không converter.
- **Lai (đường 3):** chỉ fallback từng màn, ghi rõ màn nào.
- Không X-015 → P8.5b/c không bắt đầu; không cam kết phạm vi bằng dữ liệu tổng hợp. Không chặn P8.4. *(1.0: P8.5a framework được làm trước trên rig — PD8-87; owner xác nhận X-015 đã đủ 2026-12-30.)*

### 11.0 Quyết định triển khai P8.5 (PD8-87…PD8-99, chốt 2026-12-30)
| Mã | Quyết định |
|---|---|
| PD8-87 | **P8.5a** framework trên rig (không cần X-015): schema, công cụ trích xuất, Unified synthetic, converter khung + báo cáo; **P8.5b** spike X-015 + owner chốt phạm vi; **P8.5c** converter trong phạm vi chốt + runbook Classic/Pro + màn lai |
| PD8-88 | Trích xuất qua **TIA Openness V21** trên rig Windows offline; không parse file project; project V19/V20 nâng cấp **bản sao**; khả năng Openness với screen item/dynamization/event/faceplate Unified `VERIFY` đầu P8.5a |
| PD8-89 | Định dạng trung gian **`vcs.hmi-extract/1`** (màn, object, thuộc tính, binding, dynamic, event, faceplate instance); converter chỉ đọc file này |
| PD8-90 | Mức object: **exact / approximated** (nhãn xấp xỉ) **/ dropped** — dropped vẫn vẽ **khung giữ chỗ** "không chuyển" + lý do; không bỏ lặng; báo cáo `vcs.hmi-conversion-report/1` |
| PD8-91 | Script Unified (JS) **không thực thi, không dịch tự động**: liệt kê script, nơi gắn, tag liên quan; dynamic đơn giản tag → thuộc tính (màu, ẩn/hiện, dải) được chuyển |
| PD8-92 | Binding: HMI tag → PLC tag → semantic role/slot qua **engine P7.3** có duyệt; khớp chỉ theo tên không vào tầng chắc; binding mồ côi hiển thị rõ |
| PD8-93 | Faceplate type Unified → faceplate M4 nếu khớp role; không khớp → khung giữ chỗ + yêu cầu `m8.*` vào hàng đợi P8.7 |
| PD8-94 | Đầu ra `hmi.yaml` + màn JSON M4 là **sinh lại**; sửa tay qua `@vcs/overlay`; chuyển lại giữ sửa tay + diff duyệt (như PD-66) |
| PD8-95 | Fixture **Unified synthetic FX-1** dựng trên rig V21 (~4 màn: overview, faceplate motor/valve, alarm, trend) có cố ý object khó (script, custom control, dynamic phức tạp); chỉ chứng minh cơ chế, không kết luận phạm vi |
| PD8-96 | Báo cáo spike đo tỉ lệ object/binding/dynamic/script/faceplate; ngưỡng gợi ý binding ≥ 90 % và loại object hỗ trợ ≥ 80 % số object → đường 1; không đạt → đường 3/2. **Owner quyết theo số đo**, ngưỡng không tự áp |
| PD8-97 | Đường 2 Classic/Pro: runbook + smoke test trạm WinCC thật ↔ OPC UA ↔ PLCSIM Adv trên rig; ma trận P8.4 ghi HMI ngoài **"không đồng bộ freeze"**, phiên rehearsal cảnh báo; license trạm là điều kiện vào do owner/IT |
| PD8-98 | Dữ liệu X-015 `customer`, offline; extract/ảnh lưu ngoài repo; chỉ bản ẩn danh vào repo/AI (PD-51, §17) |
| PD8-99 | P8.5a đóng không cần X-015; G8.3 phần HMI đạt khi Unified mẫu render + binding + phần mất tường minh **hoặc** waiver X-015 kèm P8.5a đạt; P8.5 không chặn P8.4/G8.2 |

## 12. Nhiễu môi trường + historian replay (P8.6)
Profile môi trường (nhiệt ngày/đêm, độ ẩm, tải liệu, sụt áp, bụi bám) = tổ hợp primitive §5, tất định theo seed, nhãn ước lượng. Historian replay (X-010): ánh xạ tag cũ → semantic role/slot mới (duyệt như P7.3), dịch thời gian, ẩn danh trước khi vào repo/công cụ AI, kiểm thống kê (trung bình/biên/tần suất sự kiện). Không X-010 → chỉ profile synthetic.

### 12.0 Quyết định triển khai P8.6 (PD8-100…PD8-116, chốt 2026-12-31)
| Mã | Quyết định |
|---|---|
| PD8-100 | **P8.6a** profile môi trường synthetic; **P8.6b** khung historian replay trên historian synthetic; **P8.6c** replay X-010 thật + kiểm thống kê. P8.6a/b không cần X-010 |
| PD8-101 | G8.3 phần nhiễu môi trường đóng bằng P8.6a; phần historian = P8.6b + (P8.6c **hoặc** waiver X-010); P8.6 không chặn P8.8 |
| PD8-102 | Môi trường là **driver nội bộ** (không phải tag, **không thêm role `env.*`** vào registry M7); dự án có cảm biến môi trường thật → nối driver vào slot role đã có (vd `sensor.temperaturePV`) |
| PD8-103 | Driver chỉ tác động **bước 2** §7.1 (đầu vào sensor model/nguồn nền) và **tham số model `scenable`**; không tác động bước 4 (lỗi/injector); hiện trong `effectiveSource` nhãn `env` |
| PD8-104 | Hiệu ứng môi trường là **lớp điều biến** `chain(base, envEffect)` khai tường minh, không phải nguồn nền thứ hai; hai profile điều biến cùng tín hiệu không khai `override` → lỗi |
| PD8-105 | **15 profile** (§12.1): E1–E5 gốc + E6, E7, E9, E12, E14 **bắt buộc P8.6a**; E8, E10, E11 **tùy chọn P8.6a** (role synthetic FX-3/FX-4); E13, E15 **track Content** (hiệu chỉnh bằng X-010). Biên độ là giả định synthetic, nhãn **ước lượng** |
| PD8-106 | `timeScale` khai trong profile, chỉ nén **driver môi trường** (không nén sim time/timer PLC); báo cáo phiên ghi tỉ lệ + nhãn "nén thời gian" |
| PD8-107 | Env drift trùng tín hiệu với injector `drift`/`noise` → cảnh báo validator; assertion campaign phải chỉ nguồn kiểm; biên độ env drift có trần khai báo |
| PD8-108 | Nhiễu giới hạn băng = công thức `chain(noise, firstOrderLag)` (Help), không primitive mới; phổ phụ thuộc `stepMs` cảnh báo như PD8-6 |
| PD8-109 | Scene schema **v1.1** (additive) thêm khóa tùy chọn `environment: { profile, overrides }`; timeline thêm action `environment.set` (journal). Liên kết profile (E9 theo E1, E6 → E7) qua `follow` có trễ; vòng khép kín → lỗi |
| PD8-110 | `environmentProfiles` = loại artifact thứ 9 (PD8-74); gate: golden tính tay, tất định theo seed, biên độ trong trần, `appliesTo` archetype/role, fixture tham chiếu + mutant set (PD8-76/77) |
| PD8-111 | Generator **`series`** trong `signalPrimitive` **v1.1** (additive): analog nội suy tuyến tính, bool giữ; dữ liệu tham chiếu theo hash; khoảng trống → quality `bad`, không lấp lặng |
| PD8-112 | Replay chỉ làm nguồn nền cho **sensor/analog quá trình** và **tín hiệu giao diện slot `existing`/`interface`**; feedback thiết bị vẫn do model M2; **lệnh PLC trong historian không ghi vào plant**, chỉ là vết so sánh; chế độ bỏ qua model theo slot → OQ |
| PD8-113 | Định dạng trung gian **CSV dạng dài** `vcs.historian-csv/1` (`tag, timestampUtc, value, quality`) + metadata; adapter theo loại historian (PI, WinCC archive, IP21…) làm sau |
| PD8-114 | Ghép tag cũ → role/slot bằng engine P7.3 có duyệt; chỉ khớp tên không vào tầng chắc; tag không ghép → loại khỏi replay, liệt kê trong báo cáo |
| PD8-115 | Cửa sổ thời gian, chuẩn hóa UTC (xử lý DST), dịch về t0 sim, lấy mẫu lại theo `stepMs` bằng phương pháp khai báo. Ẩn danh: bỏ tên tag gốc (thay role/slot), thời gian tương đối, bỏ tên khách/nhà máy; **không đổi giá trị đo**; dữ liệu gốc `customer` ngoài repo, chỉ bản ẩn danh vào repo/AI (PD-51) |
| PD8-116 | Kiểm thống kê nguồn ↔ replay: trung bình, min/max, độ lệch chuẩn, tần suất vượt ngưỡng (dung sai là dữ liệu). Fixture P8.6b: chạy FX-1 + profile, xuất CSV theo **quy ước tên tag khác** + `answer-key`. Ngân sách tạm 200 tag × 8 h × 1 s/phiên, đọc theo luồng; chốt sau đo |

### 12.1 Danh mục profile môi trường (PD8-105)
| # | Profile | Driver | Tác động (role/slot) | Hình dạng | Archetype · fixture | Phạm vi |
|---|---|---|---|---|---|---|
| E1 | Nhiệt ngày/đêm | nhiệt môi trường | sensor nhiệt, nhiệt motor | sine 24 h | S, R1 · tất cả | bắt buộc |
| E2 | Độ ẩm | độ ẩm không khí | sensor ẩm/Δp lọc | sine + bước | P · FX-1, FX-3 | bắt buộc |
| E3 | Dao động tải liệu | tải liệu | feeder, dòng motor băng/crusher, mức bin | random walk có trần | T2, L · FX-1, FX-2 | bắt buộc |
| E4 | Sụt áp ngắn | điện áp | dòng motor, ready/VFD | step/ramp sự kiện | R1, S · tất cả | bắt buộc |
| E5 | Bụi bám sensor | mức bám | offset/drift sensor, Δp | drift chậm | P, S · tất cả | bắt buộc |
| E6 | Mưa / liệu ẩm | độ ẩm liệu | tải feeder, dòng crusher/băng, Δp lọc, nguy cơ kẹt máng | step + drift lên | T2, R1, L · FX-1 | bắt buộc |
| E7 | Thành phần/độ cứng liệu | độ khó nghiền | dòng/công suất crusher, mill; rung; Δp mill | random walk có trần + bước | R1, R2 · FX-1, FX-2 | bắt buộc |
| E8 | Nhiệt clinker vào cooler | nhiệt/lưu lượng clinker | nhiệt khí thải, nhiệt ghi, dòng quạt, áp dưới ghi | sine chậm + spike (rush) | V, T1, R1 · FX-4 | tùy chọn |
| E9 | Nhiệt môi trường → quạt/motor | theo E1 | dòng quạt, nhiệt cuộn dây/bạc đạn | `follow` E1 | R1 · FX-3, FX-4 | bắt buộc |
| E10 | Bám dính/tắc cyclone | mức bám 0–1 | Δp cyclone/ống, nhiệt tầng, áp ID fan | drift tích lũy + sụt đột ngột | P, V · FX-3 | tùy chọn |
| E11 | Dao động nhiệt lò/vành lò | trạng thái lò | nhiệt vỏ, dòng truyền động lò, nhiệt khí vào cooler | sine chậm biên độ đổi | R3, V · FX-4 | tùy chọn |
| E12 | Rung nền/thiết bị lân cận | rung nền | sensor rung gần crusher/mill | nhiễu băng hẹp + bậc | R1, R2 · FX-1, FX-2 | bắt buộc |
| E13 | Mòn dần (lót, búa, con lăn) | mức mòn | công suất/dòng tăng, năng suất giảm, rung tăng | drift rất chậm + `timeScale` | R1, R2 · FX-1, FX-2 | Content |
| E14 | Khí nén/thủy lực yếu | áp hệ thống | thời gian hành trình van/damper, xi lanh, áp ép con lăn | step tụt + hồi chậm | A, T1 · FX-1, FX-3 | bắt buộc |
| E15 | Lưới yếu kéo dài/sóng hài | điện áp + méo | dòng motor, nhiệt motor, cảnh báo VFD | ramp xuống giữ lâu | R1, S · tất cả | Content |

E8/E10/E11 cần biến quá trình: trước Process Model Kit chỉ tác động role analog synthetic FX-3/FX-4; hành vi quá trình thật ở P7.8 và Content (P7.C2/P7.C3/P7.C5).

## 13. Thư viện M8 trong governance chung (P8.7)

### 13.0 Quyết định triển khai P8.7 (PD8-73…PD8-86, chốt 2026-12-30)
| Mã | Quyết định |
|---|---|
| PD8-73 | Tách **P8.7a** (đăng ký loại + gate theo loại + fixture tham chiếu) và **P8.7b** (tham chiếu chéo/tác động, tương thích, phân loại + đề cử, chuyển pack built-in, hàng đợi `m8.*`, API áp dụng, advisory trong phiên) |
| PD8-74 | Đăng ký **8 loại** vào interface P7.6: `signalPrimitives`, `sensorModels`, `injectorProfiles`, `peerStubs`, `ioScenes`, `scenarioTimelines`, `campaigns`, `mutantSets`; `environmentProfiles` đăng ký ở P8.6; `capabilities.json` không phải artifact thư viện |
| PD8-75 | **Gate theo loại** (`review → standard`), CI, tất định, báo cáo có hash: primitive (golden, miền, hash ×2); sensor (golden, round-trip converter, đứt dây); injector (ánh xạ M2, test tự động trên fixture, limits ⊂ contract, không ngoài phạm vi); peer stub (golden fixture giao diện, một nguồn nền, `negate` chỉ ở đây); scene (`reached` trên fixture, chỉ `scenable`, hash ×2); timeline (validator, chạy trọn hash ×2 SoftPlc, tham chiếu ghim version); campaign (xanh trên logic gốc, mọi assertion bị mutant làm đỏ, ≤ 64 biến thể); mutantSet (áp được lên logic fixture, mô tả lỗi thực tế, owner duyệt) |
| PD8-76 | Mỗi artifact khai **`gateFixture`** có slot khớp `appliesTo`; không có fixture khớp → **không lên `standard`**, nhãn "chưa có fixture kiểm định"; fixture synthetic: FX-1, FX-1R (FX-4 sau P7.8); fixture `company` từ phase Content |
| PD8-77 | Campaign lên `standard` khi **mọi assertion** bị ≥ 1 mutant trong `mutantSet` làm đỏ; assertion chưa có → `unproven`, **chặn `standard`**, vẫn dùng ở draft có nhãn |
| PD8-78 | `extractRefs`/`semanticDiff` M8 trả **chuỗi tham chiếu** campaign → timeline → scene/injector/peer stub/primitive; preview nâng P7.6 hiện cả chuỗi + test cần sinh lại (PD8-49) |
| PD8-79 | Tương thích khai trong `requires`: injector `elements {family, versionRange}` hoặc `models {m2Model, faults}`; scene `scenableVersion`; mọi artifact `schemaVersion` + `registryVersion`; kiểm khi cài/nâng (chặn + báo) và khi load vào phiên ("không áp dụng" + lý do) |
| PD8-80 | Chuyển `core-injectors`, `core-scenes`, `core-scenarios-m8` vào repo thư viện, chạy gate, phát hành `1.0.0` kênh standard có `index.yaml`; mục không qua gate → kênh `-draft`; dự án ghim bản legacy vẫn mở + nâng có preview |
| PD8-81 | Đề cử artifact từ dự án lên thư viện chỉ qua hàng đợi **`m8.promote`** → giải phân loại PD-51 (bỏ tham chiếu tag/tên khách, về khóa role/slot) → gate → duyệt; không nâng trực tiếp |
| PD8-82 | Loại yêu cầu hàng đợi: `m8.injector`, `m8.sensorModel`, `m8.peerStub`, `m8.scene`, `m8.timeline`, `m8.processBlock`, `m8.fixture`, `m8.promote`; hành vi M2 thiếu vẫn là OQ |
| PD8-83 | `reviewers.yaml` có quy tắc cho từng loại M8; mặc định owner duyệt tất cả; người duyệt thật chỉ định trước P7.C0 |
| PD8-84 | API thuần **`applicableArtifacts(instance, type?)`** → artifact khớp `appliesTo`/`scope` + trạng thái vòng đời + tương thích + lý do không áp dụng; bàn dẫn P8.4 và Template Builder P7.9 dùng chung |
| PD8-85 | Advisory khi phiên đang chạy: không tự gỡ; banner bàn dẫn + journal + báo cáo phiên; artifact `recalled` không chọn được cho phiên mới trừ khi engineer xác nhận có lý do (audit) |
| PD8-86 | "Trạng thái thư viện" trong báo cáo FAT (PD-57) và báo cáo diễn tập liệt kê cả artifact M8 (gồm `unproven`, draft, recalled, frozen) |

Mọi artifact M8 khai `appliesTo` theo **archetype/family/semantic role + cấu trúc slot**, không theo id template cụ thể (D10); áp vào template → resolve theo slot khớp, slot thiếu → không áp dụng có báo cáo.
Đăng ký loại artifact vào hệ P7.6 (v0.9 — PD8-74): `signalPrimitives`, `sensorModels`, `injectorProfiles`, `peerStubs`, `ioScenes`, `scenarioTimelines`, `campaigns`, `mutantSets`; `environmentProfiles` ở P8.6. **Gate kịch bản** cho `review → standard`: tất định (chạy hai lần trùng hash trên SoftPlc), giá trị trong biên contract, không tiêm ngoài phạm vi khai, assertion có mutant đỏ. Tương thích version injector × element/template khai trong `requires`. Không cơ chế cài/nâng/rollback riêng.
- **Gắn vào template qua Template Builder (M7 P7.9):** builder chọn scene/kịch bản/injector áp dụng theo `appliesTo`, preview kết quả resolve theo slot; template chỉ **tham chiếu** artifact M8 có version, không chép nội dung.
- **Artifact còn thiếu** (injector profile, sensor model, scene/kịch bản mẫu, process block cho injector quá trình) → tạo yêu cầu trong **hàng đợi M7 §15.5** với `type: m8.*`; hành vi M2 không biểu đạt được vẫn là OQ (§6.2), không lách qua hàng đợi.
- **`appliesTo` có `scope`:** artifact khai mặc định áp cho slot `supplied`; injector/scene giao diện khai `interfaces` theo role `interface.*`.

## 14. Diễn tập từ xa + kit (P8.8)
Bind ngoài loopback bắt buộc token theo vai (M6 §3.4), HTTPS khi có chứng chỉ; cửa sổ VCS không truy cập được từ phía khách (probe hai máy/hai mạng); đo độ trễ và ghi ngưỡng chấp nhận; mất kết nối → server tiếp tục hoặc tự freeze theo cấu hình, client nối lại đúng trạng thái. Tutorial/Help/kit trọn M8, kit mang thư viện kịch bản mẫu.

### 14.0 Quyết định triển khai P8.8 (PD8-117…PD8-133, chốt 2026-12-31)
| Mã | Quyết định |
|---|---|
| PD8-117 | **P8.8a** truy cập an toàn (topology, token, TLS, hai listener, audit, probe) + **kiểm sẵn sàng offline**; **P8.8b** độ trễ, mất kết nối, nối lại, băng thông 3D; **P8.8c** Help/tutorial/kit trọn M8 + ma trận bao phủ. G8.3 ký khi P8.5–P8.8 đạt hoặc waiver theo PD8-99/PD8-101 |
| PD8-118 | **Tình huống chính: kỹ sư mang laptop đến site**, VCS chạy **offline** trên laptop, operator/witness nối qua **LAN tại site** (ưu tiên). Từ xa: **VPN do IT công ty quản lý — `VERIFY`** (chưa có xác nhận IT → phần VPN NOT RUN + waiver, không chặn LAN) hoặc **remote desktop** vào máy kỹ sư (PD8-133). Không mở internet, không cloud, không relay |
| PD8-119 | Token theo **phiên + vai + thời hạn**, phát qua link/QR một lần, người dẫn thu hồi được; vai roles-lite M6 §3.4 (`operator`, `witness`, `instructor`, `engineer`); không tài khoản/AD trong M8 (OQ) |
| PD8-120 | TLS **bắt buộc qua VPN**; LAN không TLS chỉ khi bật cờ tường minh → banner mọi cửa sổ + ghi journal. Chứng chỉ: CA công ty nếu có (`VERIFY`), mặc định **tự ký sinh theo kit**, fingerprint hiển thị trên trang tham gia để đối chiếu |
| PD8-121 | **Hai listener**: bàn dẫn/engineering chỉ loopback (hoặc interface quản trị); HMI/3D/witness trên interface ngoài; kiểm vai từng route giữ nguyên (PD8-72) — hai lớp chặn; probe hai máy/hai mạng |
| PD8-122 | Audit kết nối (IP, vai, vào/ra, token, lần bị từ chối) vào journal phiên; `customer` (PD8-68) |
| PD8-123 | Client từ xa không lưu journal/bản ghi; trình duyệt chỉ lưu bố cục; báo cáo cho khách qua lọc PD8-67 |
| PD8-124 | Kit **không tự mở cổng firewall**; kèm script + runbook mở/gỡ cổng có chủ ý |
| PD8-125 | Đo cập nhật tag → HMI và lệnh → phản hồi; ngưỡng đề xuất **LAN p95 ≤ 200 ms**, **VPN p95 ≤ 500 ms** (cập nhật) / ≤ 1 s (lệnh); chốt sau đo; client có chỉ báo độ trễ |
| PD8-126 | Mất kết nối theo vai + cấu hình phiên: người dẫn mất > 30 s → tự freeze nếu ma trận D8 ✔, không thì chạy tiếp + banner; operator cuối cùng của vai kịch bản cần → tự freeze (theo ma trận); witness mất → không ảnh hưởng; mọi sự kiện journal |
| PD8-127 | Nối lại = snapshot rồi subscribe (PD8-64) + **resume token** trong thời hạn; lệch sim time ≤ 1 bước |
| PD8-128 | Asset pack phục vụ theo hash có cache; **tải trước + kiểm sẵn sàng** trước phiên; 3D phía trainee từ xa tùy chọn, người dẫn tắt được; ghi dung lượng tải lần đầu FX-1/FX-4 |
| PD8-129 | **Một kit VCS chung M7+M8**, mang pack mẫu `core-injectors`, `core-scenes`, `core-scenarios-m8`, `core-env`, peer stub, fixture FX-1/FX-1R/FX-4; cài thử Windows sạch như PD-86 |
| PD8-130 | Ma trận bao phủ M8 (P8.0–P8.8 ↔ Help ↔ tutorial ↔ E2E/probe) như PD-85; tutorial thêm chương "diễn tập tại site / từ xa" |
| PD8-131 | Edge/Chrome hiện hành trên Windows; tablet cho HMI operator "đo nếu có"; không app native (OQ-690) |
| PD8-132 | **Kiểm sẵn sàng offline** (`vcs preflight`) trước khi đi site: pack/bundle đã ghim có đủ + đúng hash, asset 3D trong cache, Help/tutorial cục bộ, chứng chỉ, cấu hình listener, không tài nguyên nào cần mạng ngoài; báo cáo đạt/thiếu; chạy được khi rút mạng hoàn toàn |
| PD8-133 | **Remote desktop** vào laptop/máy kỹ sư = người điều khiển phiên RDP dùng trình duyệt **trên máy đó** (truy cập loopback = quyền bàn dẫn) → **chỉ cho engineer/instructor**; không dùng RDP cho operator/witness của khách. Chính sách RDP theo IT (`VERIFY`); hiệu năng 3D qua RDP ghi "đo nếu có" |

---

## 15. Lộ trình và cổng G8

Thứ tự theo M7 spec §15 (D7): **P8.0** song song P7.1 → **P8.1** song song P7.3 → **P8.2 → P8.3 → P8.4 tối thiểu** → (sau P7.5) P8.4 đầy đủ → P8.7 cùng P7.6 → P8.5/P8.6 theo dữ liệu → **P8.8**.

| Phase | Phụ thuộc |
|---|---|
| P8.0 | P7.0; rig PLCSIM cho spike D8 |
| P8.1 | P8.0, P7.2 (slot FX-1, `scope`/`interfaces` + FX-1R), role giao diện M7 Phụ lục A.1 |
| P8.2 | P8.1, `@vcs/overlay` (P7.2) |
| P8.3 | P8.2 |
| P8.4 | P8.3; checklist đầy đủ cần P7.5 |
| P8.5 | P8.4 (P8.5a: P8.4a đủ; P8.5b/c: X-015 — owner xác nhận đã đủ 2026-12-30) |
| P8.6 | P8.0, P8.3 (P8.6a/b); X-010 cho P8.6c |
| P8.7 | P7.6, P8.3–P8.4 |
| P8.8 | P8.4, P8.7 |

Cổng (gate FULL bản sao sạch, exact HEAD, CHƯA CHẠY nêu rõ, owner ký):
- **G8.0** (P8.0–P8.1): primitive/sensor tính tay + replay hash; injector theo slot FX-1 có audit; báo cáo ma trận D8 (số đo hoặc NOT RUN + waiver).
- **G8.1** (P8.2–P8.3): scene load/diff/kế thừa; ca đêm mưa + "hệ cũ mất permissive" (FX-1R) trọn từ khối thư viện; test sinh hai chiều; ma trận bao phủ.
- **G8.2** (P8.4): diễn tập ba cửa sổ đầu-cuối + probe quyền; CHƯA CHẠY: WinCC thật, từ xa, historian thật.
- **G8.3** (P8.5–P8.8): Unified mẫu render/binding với phần mất tường minh (hoặc waiver X-015); profile nhiễu tất định; thư viện qua governance chung; từ xa kín quyền; Help/kit trọn.
- **G8 ký đóng M8** (cổng tổng hợp — §15.2): G8.0a, G8.0, G8.1, G8.2, G8.3 đã ký **và P8.4b đạt**; cần cổng M7 **G7.2 + G7.3** (không cần G7.4, G-C0, G-C1, G7); mọi phase FULL xanh; ma trận D8 cuối; mỗi hạng mục "CHƯA CHẠY" loại (A) = PASS hoặc waiver có hạn + điều kiện gỡ, loại (B) bàn giao không waiver; STATE/OQ ghi trạng thái. Hồ sơ: `GATES-G8.md`.

### 15.2 Quyết định cổng G8 đóng M8 (DG8-1…DG8-5, chốt 2026-12-31)
| Mã | Quyết định |
|---|---|
| DG8-1 | G8 cần cổng M7 **G7.2** (P7.4 + P7.5 → P8.4b) và **G7.3** (P7.6 governance → P8.7; kit chung M7+M8, PD8-129). **Không** cần G7.4, G-C0, G-C1, G7 (đóng M7) |
| DG8-2 | **P8.4b** (diễn tập đầy đủ sau P7.5) thuộc **G8 đóng M8** (tiêu chí G8M-15), không thuộc G8.2 và không thuộc G8.3; không có cổng riêng |
| DG8-3 | "CHƯA CHẠY" còn lại chia **(A)** dữ liệu/phần cứng thật (WinCC thật X-015, historian thật X-010, rig PLCSIM, OPC UA trạm Classic/Pro, VPN, RDP, ngân sách HMI/replay, kit Windows, tablet) → **PASS hoặc WAIVER có hạn + điều kiện gỡ**; **(B)** vốn ngoài phạm vi M8 (injector quá trình thật cần process model M9, gói diễn tập theo loại dự án, peer stub theo tài liệu giao diện thật, process block duyệt) → **bàn giao M9/G-Cn, không waiver** |
| DG8-4 | "Hash baseline M0–M7" (§17 #8) = baseline M0–M6 (hello-tags, motor-interlock, crusher-sequence, Problems golden, training replay) **và baseline M7 đã chốt trong STATE** (hash resolve FX-1, crusher-library, ngưỡng đo G7.x) |
| DG8-5 | §15.1 đồng bộ M7 v1.5: P7.C1 = crusher **nghiền thô/đập** (không gồm polycom®); **P7.C6 = nghiền xi măng/clinker, polycom® làm chính** (tube mill chỉ là option combi/semi-finish) |

### 15.1 Nội dung diễn tập theo phase content M7 (M7 spec §15.3–§15.5)
Sau G8.2, mỗi phase template M7 bàn giao **gói diễn tập** dựng bằng đúng thư viện M8, pack `company`, không viết thêm cơ chế: scene chuẩn, kịch bản sự cố hay gặp (theo danh sách owner §20), injector áp dụng, checklist có bookmark, một buổi diễn tập tối thiểu làm nghiệm thu G-Cn.

| Phase M7 | Trọng tâm diễn tập | Ghi chú M8 |
|---|---|---|
| P7.C0 | Injector/sensor model cho thiết bị rời generic | Mỗi element generic có injector thiết bị tương ứng hoặc khai "không áp dụng" |
| P7.C1 crusher (**nghiền thô/đập**) | Kẹt/quá tải, pull-cord, dừng theo thứ tự, khởi động lại sau mất điện | G-C1: đo một buổi diễn tập trên dữ liệu thật; không gồm polycom® (thuộc P7.C6 — DG8-5) |
| P7.C2 cooler | Quạt trip, áp dưới ghi, ghi kẹt | Injector quá trình cần process model **M9**; chưa có → chỉ injector thiết bị (§6.5) |
| P7.C3 prepol SC/calciner | Tắc cyclone, nhiệt độ calciner lệch | Injector quá trình cần process block; chưa có → không khả dụng |
| P7.C4 VRM | Rung cao, mức bàn, chênh áp | Rung minh họa (M7 CP-4) chỉ quan sát, không assertion |
| P7.C5 kiln/preheater | Mất quay lò, nhiệt vỏ cao, burner trip | R3 hiển thị tốc độ minh họa có nhãn |
| P7.C6 **nghiền xi măng/clinker — polycom® chính** | Lệch khe hở cuộn, áp thủy lực/bình tích áp thấp, cuộn nổi kẹt, tách kim loại/cửa rẽ, quá tải cuộn, separator trip, tuần hoàn qua gầu tải; tube mill chỉ khi option combi/semi-finish | Khe hở cuộn qua behavior `translate` M7 (OQ-C6-1): injector khe hở dùng signal fault M2 trên role analog khe hở, không model mới; injector thủy lực quá trình cần process model → chưa có thì không khả dụng (§6.5); sơ đồ thủy lực/đo khe hở là dữ liệu B của dự án tham chiếu (M7 §15.6) |
| P7.C7 kho/vận chuyển | Mức silo cao/thấp, gầu tải trượt | Mức silo + tấn ước tính (CP-4) |
| P7.C8 retrofit | Giao diện hệ cũ: permissive, trip, không đáp ứng | Peer stub theo tài liệu giao diện thật của dự án dịch vụ (§6.6) |
| P7.C9 pilot native | — | Không có nội dung diễn tập riêng |

Không phase content nào được viết injector/model mới ngoài cơ chế §6; thiếu → hàng đợi M7 §15.5 hoặc OQ.

---

## 16. Mã chẩn đoán, test, ngân sách
- Tiền tố đề xuất (kiểm trùng trước): `SGN-` (primitive/sensor), `INJ-` (injector), `RHS-` (scene/timeline/campaign/session). Mở rộng `TRN-`, `PL-`, `TWN-` khi ngữ nghĩa trùng.
- Golden tính tay trước khi code: thứ tự tổ hợp §7.1 (≥ 5 bảng thời gian), primitive, trigger.
- Property: replay hash; độc lập seed; overlay round-trip (dùng test P7.2).
- Bất biến hồi quy: hash baseline `hello-tags`, `motor-interlock`, `crusher-sequence`; phiên training cũ replay không đổi điểm.
- Ngân sách: bước plant với 500 nguồn primitive + 50 injector không làm giảm quá 20% bench kernel hiện có (`VERIFY` số gốc); HMI ≤ 200 ms với 1 000 tag subscribe (PRD) trong lúc diễn tập ba cửa sổ.

## 17. Tiêu chí nghiệm thu M8
1. Không định nghĩa lại role/contract/converter/state/overlay/governance (depcheck + test).
2. Mọi đầu vào diễn tập qua `InputJournal`; SoftPlc replay trùng hash.
3. Không last-write-wins im lặng; nguồn hiệu lực hiển thị đúng.
4. Trainee/khách không nhận dữ liệu bàn dẫn (probe API).
5. Freeze/rewind/load scene không bao giờ vượt ma trận §4.
6. Diễn tập không tạo bằng chứng FAT ký; operator khách không có điểm số.
7. Diễn tập brownfield chỉ dùng peer stub tại điểm giao diện; không mô phỏng logic hệ cũ, không injector thiết bị trên slot `existing` (probe).
8. Hash baseline **M0–M6 (hello-tags, motor-interlock, crusher-sequence, Problems golden, training replay) và baseline M7 đã chốt trong STATE** giữ nguyên (DG8-4); tutorial/Help/kit cập nhật; CHƯA CHẠY: loại (A) có waiver có hạn + điều kiện gỡ, loại (B) bàn giao (DG8-3).

## 18. Quyết định mặc định
| Chủ đề | Mặc định |
|---|---|
| Nguồn nền mỗi tín hiệu | Một; trùng là lỗi |
| Thứ tự biến đổi | Thứ tự signal fault M2, force cuối |
| Scene | Chỉ khởi tạo, journal |
| Controller mode mặc định cho diễn tập | SoftPlc hoặc PLCSIM lockstep; realtime chỉ khi khai rõ |
| Phiên diễn tập | `official: false`, không ký |
| Assertion | DSL M3 |
| Kế thừa | `@vcs/overlay` |
| Checklist | Procedure M6 |
| Quyền | Roles-lite M6, lọc phía server |
| Dữ liệu chưa có | Synthetic có nhãn |
| Hệ hiện hữu | Peer stub từ primitive tại điểm giao diện; không mô phỏng logic bên trong |
| Behavior minh họa | Chỉ quan sát, không dùng làm assertion |
| Artifact M8 thiếu | Hàng đợi M7 §15.5 (`type: m8.*`); hành vi M2 thiếu → OQ |
| CHƯA CHẠY khi đóng M8 | (A) dữ liệu/phần cứng thật: PASS hoặc waiver có hạn + điều kiện gỡ; (B) ngoài phạm vi M8: bàn giao M9/G-Cn (DG8-3) |

## 19. Quyết định còn mở trước từng phase
| Trước | Quyết định | Đề xuất (chưa chốt) |
|---|---|---|
| P8.0 | Catalog primitive cuối; seed namespace | **Chốt (PD8-4, PD8-7)** |
| P8.0 | Rig PLCSIM cho spike D8 | **Chốt (PD8-12):** TIA V21 + PLCSIM Adv V8.0 Upd1; V19 chỉ tham khảo |
| P8.1 | Giới hạn cường độ/thời lượng; vai được tiêm | **Chốt (PD8-18, PD8-20)** |
| P8.1 | Catalog injector giao diện cuối; trễ mặc định peer stub | **Chốt (PD8-16, PD8-23):** 3 s / timeout 10 s synthetic |
| P8.3 | Trainee có theo sự kiện `view` không | **Chốt (PD8-52)** |
| P8.2 | Nhóm tag scene được ghi | **Chốt (PD8-29…PD8-31):** plant `scenable` + `assignSource`; operator setpoint qua HMI; không lệnh PLC |
| P8.3 | Assertion nào được đưa vào FAT, truy vết | **Chốt (PD8-53)** |
| P8.4 | Chỉ số ghi; ai xem dữ liệu khách; thời gian lưu debrief | **Chốt (PD8-66…PD8-68)** |
| P8.5 | Phạm vi converter sau spike; vận hành/license trạm Classic/Pro | **Chốt cơ chế (PD8-96, PD8-97):** owner quyết phạm vi theo báo cáo spike; license trạm là điều kiện vào P8.5c |
| P8.6 | Quy tắc ẩn danh/khớp tag historian | **Chốt (PD8-114, PD8-115):** ghép qua engine P7.3 có duyệt; ẩn danh bỏ tên/thời gian tuyệt đối, không đổi giá trị đo |
| P8.6 | Biên độ profile thật; ngân sách replay; chế độ bỏ qua model theo slot | Hiệu chỉnh bằng X-010 (P8.6c/Content); ngân sách chốt sau đo; bypass model → OQ |
| P8.7 | Người duyệt cấp công ty | **Chốt (PD8-83):** mặc định owner; người duyệt thật chỉ định trước P7.C0 |
| P8.8 | Xác thực khách; ngưỡng độ trễ | **Chốt (PD8-119, PD8-125):** token phiên + vai; ngưỡng LAN/VPN đề xuất, chốt sau đo |
| P8.8 | VPN công ty, CA nội bộ, chính sách RDP | `VERIFY` với IT; chưa có → VPN NOT RUN + waiver, chứng chỉ tự ký |

## 20. Việc của chủ sản phẩm
- Rig PLCSIM Advanced cho spike D8 (P8.0).
- Danh sách tình huống commissioning hay vấp theo **từng loại dự án** (crusher, cooler, kiln/preheater, VRM…) — để ưu tiên catalog injector thiết bị/quá trình; không cần dữ liệu dự án, chỉ tình huống.
- Danh sách **tình huống giao diện hay vấp** ở dự án dịch vụ/brownfield (permissive, trip qua lại, handshake khởi động) — trước P8.1 cho catalog, chi tiết thật trước P7.C8.
- X-015 (TIA + WinCC Unified mẫu), X-010 (historian), X-012 (SCADA tag export) khi có; kiểm chính sách bảo mật/ẩn danh trước khi đưa vào repo/AI.
- Quyết định chính sách dữ liệu diễn tập của khách (§19 P8.4).
- **Trước P8.6c:** X-010 — loại historian, số tag, độ phân giải, khoảng thời gian, quyền dùng; xác nhận cách ẩn danh.
- **Trước G8:** danh sách waiver loại (A) còn mở + chủ sở hữu + hạn + điều kiện gỡ; xác nhận bảng bàn giao Content/M9 (GATES-G8 G8M-21, G8M-22).
- **Trước P8.8:** xác nhận với IT: VPN cho khách/kỹ sư, CA nội bộ, chính sách remote desktop; một laptop đi site để chạy `preflight` + probe hai máy.
