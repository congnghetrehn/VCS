# Hồ sơ nghiệm thu cổng — G7 (ký đóng M7)

**Loại tài liệu:** Quy trình + tiêu chí nghiệm thu cổng, dùng cho **AI nghiệm thu (verifier)**  
**Phiên bản:** rev 2 (2026-12-31) — bốn điểm mở của rev 1 đã chốt (§11)  
**Nguồn:** M7 spec **v1.5** §15.2 (G7 ký đóng M7), §15.1 bước 11–12, §15.3, §18 (tiêu chí nghiệm thu M7), §20; M8 spec v1.2 §15 (phần M8 dùng lại M7); `GATES-G7.0-G7.2_G8.0a-G8.2.md` rev 2, `GATES-G7.3_G8.3.md` rev 1, `GATES-G7.4.md` rev 1, `GATES-G-C0_G-C1.md` rev 1; checklist `P7.9-checklist-nghiem-thu.xlsx` (sheet "G7 - P7.C1 builder").  
**Đi cùng:** dùng lại **§0 (chỉ dẫn verifier), §1 (C-01…C-13), §10 (mẫu báo cáo + luật kết luận)** của GATES rev 2; **C-14…C-17** của GATES-G7.3_G8.3; **CC-01…CC-06** của GATES-G-C0_G-C1.  
**Người ký:** anh Tiến (owner). **Verifier không ký, không tự đánh WAIVER.**

**Thay đổi rev 2:** chốt bốn điểm mở (§11, mã DG7-1…DG7-4) theo đề xuất rev 1: giữ tiền tố **G7M-**; G7 **không cần G8.3**; G7M-22 xử lý **"chưa đủ điều kiện đóng, chỉ owner ký có waiver kèm OQ"**; quy tắc **rà bổ sung khi có commit sau chữ ký** (E-05) thành quy tắc chính thức. DG7-2 và DG7-4 là quy tắc ngoài spec → đề xuất đưa vào M7 spec §15.2 (`M7-spec-v1.5-delta-G7-rules.md`).

---

## 1. Bản chất của cổng G7

G7 **không phải cổng của một phase**. Đây là cổng **tổng hợp**: xác nhận các cổng thành phần đã ký, kiểm hồi quy trên một HEAD duy nhất, kiểm các tiêu chí nghiệm thu M7 (§18 spec) và **một điều kiện riêng** — dựng lại P7.C1 bằng builder A2 (PD-87).

**Điều kiện đóng M7 (spec §15.2):**
1. P7.0–P7.9 đạt (G7.0, G7.1, G7.2, G7.3, G7.4).
2. P7.C0 + P7.C1 đạt (G-C0, G-C1).
3. **P7.C1 dựng lại bằng builder A2 từ dự án thực tế tương đương bản thủ công** (PD-103; khác biệt khai rõ; probe chống rò = 0).
4. Mọi phase gate FULL xanh, CI xanh, ma trận bao phủ xanh.
5. Waiver tường minh cho mọi phần chưa làm.
6. STATE ghi trạng thái đóng.

**Không là điều kiện đóng M7:** P7.C2…P7.C10 và P7.10 (chạy tiếp như track Content, mỗi phase một cổng G-Cn, không chặn M8/M9); các sub-phase mà cổng thành phần đã ghi "không chặn" (P7.3c, P7.6c…); G7.5 (P7.10); **G8.3** (DG7-2).

**Vai trò của verifier:** (a) kiểm tính **toàn vẹn chuỗi chữ ký**; (b) **chạy lại** hồi quy và các kiểm chéo trên HEAD đóng; (c) **tổng hợp** bằng chứng; không lặp lại toàn bộ từng cổng thành phần.

## 2. Điều kiện vào

| Mục | Kiểm | Bằng chứng |
|---|---|---|
| E-01 | **Cả bảy cổng thành phần đã ký** và báo cáo cổng nằm trong repo/`0-VCS`: G7.0, G7.1, G7.2, G7.3, G7.4, G-C0, G-C1 | Bản ghi `Ký: <tên>, <ngày>, <ĐẠT / ĐẠT CÓ WAIVER [ds]>` của từng cổng |
| E-02 | **Cổng M8 mà M7 dựa vào đã ký:** G8.1 (overlay + governance M7 được M8 dùng lại không đổi schema — §18) và G8.2 (điều kiện mở Content, đã gồm G8.1). **G8.3 không bắt buộc** (DG7-2) | Biên bản G8.1, G8.2 |
| E-03 | `P7.C0.md`, `P7.C1.md` (plan) và checklist tương ứng tồn tại, đã owner duyệt (CC-03 của hồ sơ G-C0/G-C1) | Danh sách file + hash |
| E-04 | `reference-project.yaml` của dự án P7.C1 có `selection` đã **owner ký** theo §15.6 | File (dự án nguồn offline, customer — verifier chỉ đọc trường ký + hash) |
| E-05 | **Không có thay đổi chưa qua cổng sau chữ ký** (DG7-4): HEAD đóng là hậu duệ của mọi commit đã ký ở E-01; với từng cổng, các commit từ commit ký → HEAD đóng đã được phân loại theo bảng §7a | `git merge-base --is-ancestor` từng commit ký → HEAD; `git log <sha ký>..HEAD` từng cổng |
| E-06 | Mỗi checklist phase/cổng chỉ còn **một file**, mẫu chuẩn PASS/FAIL/NOT RUN/WAIVER/N/A (C-13) | Danh sách file + hash |

Thiếu E-01…E-04 → **BLOCKED**. E-05 phát hiện thay đổi chưa qua cổng → xử lý theo §7a (rà bổ sung), không BLOCKED nếu owner đã duyệt rà bổ sung.

## 3. Chuỗi chữ ký — bảng tổng hợp (verifier điền)

| Cổng | Hồ sơ | Ngày ký | HEAD lúc ký | Waiver đã ký (số + nội dung) | Finding còn mở | Ancestor của HEAD đóng? | Commit sau ký chạm vùng cổng (số / đã rà bổ sung) |
|---|---|---|---|---|---|---|---|
| G7.0 | GATES-G7.0-G7.2… §3 | | | | | | |
| G7.1 | §5 cùng file | | | | | | |
| G7.2 | §9 cùng file | | | | | | |
| G7.3 | GATES-G7.3_G8.3 §3 | | | | | | |
| G7.4 | GATES-G7.4 | | | | | | |
| G-C0 | GATES-G-C0_G-C1 §3 | | | | | | |
| G-C1 | GATES-G-C0_G-C1 §4 | | | | | | |
| G8.1 (tham chiếu) | GATES-G7.0-G7.2… §7 | | | | | | |
| G8.2 (tham chiếu) | §8 cùng file | | | | | | |

Bảng này là **trang 1 của báo cáo G7**. Ô trống hoặc "ĐẠT CÓ WAIVER" không có danh sách → BLOCKED.

## 4. Tiêu chí riêng cổng

**Quy ước mã (DG7-1):** tiêu chí của cổng tổng hợp dùng tiền tố **G7M-** (G7 Main/đóng M7). Không dùng `G7-n` trần (đã dùng cho mục cổng P7.7 trước khi đổi thành G77-n) và không trùng `G7C1-` (sheet P7.9). Hồ sơ **G8 đóng M8** sẽ dùng tiền tố **G8M-**.

Cột "NOT RUN/WAIVER?": **Cấm** = chỉ PASS mới qua; **Không** = phải PASS, waiver chỉ khi owner ký kèm lý do + Finding + ghi vào spec §20; **Có** = ghi rõ trong ô.

### 4.1 Toàn vẹn và hồi quy trên HEAD đóng

| ID | Tiêu chí | Bằng chứng | NOT RUN/WAIVER? |
|---|---|---|---|
| G7M-01 | **Chuỗi chữ ký đủ** (E-01, E-02) và mọi waiver đã ký được liệt kê vào **sổ waiver hợp nhất** (§6); không waiver nào "mồ côi" (có trong hồ sơ cổng mà không có chữ ký owner) | Bảng §3 + sổ §6 | Cấm |
| G7M-02 | **Không trôi sau chữ ký**: từ commit ký của từng cổng tới HEAD đóng, **schema đóng băng không đổi** (signal-contract v1, registry r1.x, element v1/v1.1, template v1/v1.1/v1.2, và schema v2 nếu G-C1 sinh ra) trừ thay đổi additive có test + migration; snapshot test xanh | `git diff <sha ký>..HEAD` trên thư mục schema + snapshot test | Cấm |
| G7M-03 | **Gate FULL xanh trên HEAD đóng**: lint, typecheck, depcheck, unit, integration, e2e, build; CI xanh gồm Windows nếu pipeline có | Lệnh + exit + link CI (C-01…C-03) | Cấm |
| G7M-04 | **Hash baseline M6 không đổi**: hello-tags, motor-interlock, crusher-sequence; Problems golden crusher; training replay cũ không đổi điểm (C-04); tutorial M6 | Output baseline so STATE | Cấm |
| G7M-05 | **Hồi quy fixture khung**: FX-1, FX-1R, FX-2, FX-3, FX-4 validate strict 0 diagnostic; twin khối thô FX-2/FX-3 vẫn chạy; behavior đúng tính tay | Test | Cấm |
| G7M-06 | **Package thuần tất định** (C-06) và **một nguồn** cho role registry/converter/state vocabulary/overlay/governance (C-07): depcheck + review import, không bản sao | depcheck + grep | Cấm |

### 4.2 Tiêu chí nghiệm thu M7 (§18 spec) — kiểm trực tiếp ở HEAD đóng

| ID | Tiêu chí (§18) | Cách kiểm | Bằng chứng | NOT RUN/WAIVER? |
|---|---|---|---|---|
| G7M-07 | Một role registry + một converter + một state vocabulary dùng chung twin, gợi ý, checklist; không bản sao trong package khác | depcheck + test import + tìm định nghĩa trùng | Log | Cấm |
| G7M-08 | **Không đường ghi tag/lệnh từ twin/preview/gợi ý/builder preview** | Probe API: mọi route twin, preview thư viện, gợi ý, preview builder → không có đường ghi | Probe log | Cấm |
| G7M-09 | **AF01-like scaling** không thể tạo label sai im lặng ở bất kỳ consumer nào (twin, label, gợi ý, builder preview, native overlay) | Probe: SPEED_FB raw 0..27648 khai % không scaling → bị từ chối ở mọi consumer | Probe log | Cấm |
| G7M-10 | **FX-1 trọn vòng + FX-2…FX-4 mức schema** ở G7.1; công cụ đo cho ra số (số thật thuộc G-C1) | Xác nhận từ báo cáo G7.1 + G-C1 (GC1-07) | Báo cáo | Không |
| G7M-11 | **Element chuẩn 100 % qua gate**; FPS GPU thật có số hoặc waiver tường minh | Báo cáo gate P7.1/P7.4/P7.8/G-C0 + số đo/waiver G7.0 (G70-07), G7.2 (G72-02), G7.3 (G73-14/15) | Danh sách + biên bản | Có → waiver FPS đã ký ở cổng thành phần (không cần waiver mới) |
| G7M-12 | **Overlay + governance được M8 dùng lại không sửa schema** | Biên bản G8.1 + `git diff` schema overlay/governance từ G7.1 → G8.1; test M8 dùng `@vcs/overlay`, artifact M8 qua P7.6 không sửa lõi | Biên bản G8.1 + diff | Cấm |
| G7M-13 | **Builder không sửa YAML tay; 0 dữ liệu nguồn lọt vào template**; builder tương đương thủ công (xem §4.3) | G7.4 + G7C1 | Báo cáo | Cấm |
| G7M-14 | **Tutorial/Help/kit cập nhật** theo ma trận bao phủ M7 đủ P7.0–P7.9 + P7.C0 + P7.C1; CI kiểm link xanh; kit chung M7+M8 đã cài thử Windows sạch (G7.3) | Ma trận + CI | Ma trận | Ô trống chỉ có waiver đã ký |
| G7M-15 | **Mọi CHƯA CHẠY/NOT RUN có waiver** hoặc OQ theo C-17; không mục nào "im lặng" | Sổ waiver §6 đối chiếu mọi NOT RUN trong các checklist | Sổ §6 | Cấm |

### 4.3 Điều kiện riêng — dựng lại P7.C1 bằng builder A2 (PD-87, PD-103)

Dùng sheet **"G7 - P7.C1 builder"** của `P7.9-checklist-nghiem-thu.xlsx` (mã **G7C1-1…7**). Quy trình theo `P7.9.md` rev 2 §8.2. Điều kiện chạy: **G7.4 và G-C1 đã ký** (E-01).

| ID | Tiêu chí | Dòng sheet | Bằng chứng | NOT RUN/WAIVER? |
|---|---|---|---|---|
| G7M-16 | **Đúng dự án**: nguồn A2 là chính dự án crusher nghiền thô/đập đã dựng thủ công ở P7.C1 (không dự án khác; không polycom®); `reference-project.yaml` `role: source` + `selection` đã ký | G7C1-1 | Hash `reference-project.yaml` + chữ ký | Cấm |
| G7M-17 | **Kiểm gói nguồn §7.3A** đã chạy; báo cáo thiếu K2/B ghi vào hồ sơ G7 (là rủi ro, không chặn) | G7C1-2 | `source-check.md` (không chứa giá trị — probe) | Không |
| G7M-18 | **Builder A2 không sửa YAML tay**: template draft `customer`; CI replay ops-log trùng hash (PD-104) | G7C1-3 | CI log + trailer commit | Cấm |
| G7M-19 | **Tương đương** template thủ công: `canonicalResolvedHash` trùng trên toàn tập kiểm PD-99; mọi khác biệt khai `equivalence-exceptions.yaml` có lý do; chênh option group suy từ kinh nghiệm (PD-94) khai rõ | G7C1-4 | Ma trận tương đương + hash | Cấm |
| G7M-20 | **Probe chống rò = 0** với denylist từ dự án nguồn thật, trên template, overlay, ops-log, preview, golden metadata, pack, báo cáo kiểm gói, báo cáo gate | G7C1-5 | Probe log + hash denylist (không in giá trị) | Cấm |
| G7M-21 | **STATE ghi số đo tham khảo**: thời gian dựng builder vs thủ công, số ngoại lệ pattern, số yêu cầu element phát sinh | G7C1-6 | Diff STATE | Không |
| G7M-22 | **Ngoại lệ không có dự án/không đủ dữ liệu** (G7C1-7) — xử lý theo **DG7-3**: *G7 chưa đủ điều kiện đóng*. **Không thay bằng synthetic.** Verifier ghi Finding **Major** và kết luận KHÔNG ĐỀ NGHỊ KÝ (hoặc ĐỀ NGHỊ KÝ CÓ WAIVER **chỉ khi** có văn bản owner thỏa §7b) | G7C1-7 | Văn bản owner (§7b) + OQ + dòng spec §20 | Chỉ owner, ghi sổ §6 |

*Phân biệt:* G-C1 kiểm "dựng thủ công + đo Q3"; G7M-16…22 kiểm "builder tái tạo được cùng kết quả". Hai bằng chứng độc lập, không thay nhau.

### 4.4 Trạng thái đóng và bàn giao

| ID | Tiêu chí | Bằng chứng | NOT RUN/WAIVER? |
|---|---|---|---|
| G7M-23 | **Quyết định mở đã chốt hoặc có OQ chủ sở hữu + hạn**: mỗi dòng "chốt lại ở G-C1" trong §20 (méo/fork, size, ranh giới gợi ý, cột tối thiểu, fit B 15/20 %, nameplate/dung sai, bảng phân cách tag) có trạng thái giữ/đổi + chữ ký owner (GC1-13) | Bảng §20 cập nhật | Cấm |
| G7M-24 | **Schema bàn giao M8/M9/Content**: danh sách phiên bản đóng băng cuối (contract, registry, element, template; v2 nếu có) + migration đi kèm ghi vào STATE; file v1 cũ vẫn mở | STATE + snapshot | Không |
| G7M-25 | **Spec M7 đóng**: header "SPEC ĐÃ CHỐT HƯỚNG, CHƯA DUYỆT TRIỂN KHAI phase nào ngoài P7.0" thay bằng trạng thái đóng + ngày + HEAD; §15.1 cột Tài liệu cập nhật; Phụ lục C ghi chữ ký G7 | Diff spec | Không |
| G7M-26 | **Track Content tiếp tục**: P7.C2…P7.C8 có khung plan chung (hoặc danh sách việc), P7.C9/P7.C10, P7.10 ghi rõ không chặn đóng; ứng viên dự án theo §15.6 cho loại tiếp theo | Danh sách trong STATE/ROADMAP | Không |
| G7M-27 | **Ranh giới báo cáo**: không tuyên bố khả thi native với dữ liệu thật (chờ P7.C9), không tuyên bố template cooler/prepol/VRM/kiln/polycom/kho/retrofit (thuộc P7.C2…C8), không tuyên bố đóng M8 | Review báo cáo | Cấm |
| G7M-28 | **Owner ký G7** | Biên bản | Không — cần owner |

## 5. Quan hệ với M8 (đã chốt — DG7-2)

| Câu hỏi | Trả lời |
|---|---|
| G7 có cần G8.3 không? | **Không.** Cần G8.1 (bằng chứng M8 dùng lại overlay/governance) và G8.2 (điều kiện mở Content, đã gồm G8.1). |
| G7 có đóng M8 không? | **Không.** G8 đóng M8 là hồ sơ riêng (chưa viết, tiền tố G8M-). |
| Nếu G8.3 chưa ký lúc G7? | Cho phép. Ghi vào STATE. Phần kit chung M7+M8 đã kiểm ở G7.3. |
| Nếu G8.3 ký sau G7 và đổi thứ thuộc M7? | Đó là thay đổi sau đóng: migration + hồi quy theo quy trình thường; G8.3 phải chạy G7M-02/G7M-04 trên HEAD của nó (verifier G8.3 ghi vào báo cáo G8.3). |
| Nếu M8 sau đó đổi schema M7? | Như trên. |

## 6. Sổ waiver hợp nhất (verifier điền)

| # | Cổng nguồn | Dòng/ID | Nội dung waiver | Người ký + ngày | Hạn xử lý | Ảnh hưởng tới M8/M9/Content |
|---|---|---|---|---|---|---|
| | | | | | | |

Quy tắc: mọi NOT RUN trong **bất kỳ** checklist thuộc G7 phải có dòng ở sổ này hoặc là OQ theo C-17. Sổ được chép vào `docs/STATE.md` khi ký. Các waiver dự kiến theo hồ sơ các cổng: FPS GPU thật (G70-07, G72-02, G73-15), kit Windows (G73-14), bench (G71-07), header thật (G71-08).

## 7. Luật kết luận riêng (bổ sung GATES rev 2 §10)

- **Cấm** không PASS (G7M-01…09, 12, 13, 15, 16, 18…20, 23, 27) → **KHÔNG ĐỀ NGHỊ KÝ**; verifier không nhận đề nghị waiver cho các mục này.
- Có dữ liệu khách chưa ẩn danh/canary ở bất kỳ artefact (C-15) → **Blocker**, không đề nghị ký tới khi gỡ.
- Mục "Có" (G7M-11, G7M-14) chỉ qua bằng waiver **đã ký ở cổng thành phần**, kèm dẫn chiếu số waiver.
- Thiếu E-01…E-04 → BLOCKED.
- **G7M-22** và **E-05**: xử lý theo §7a, §7b dưới đây.

### 7a. Rà bổ sung khi có commit sau chữ ký (DG7-4 — quy tắc chính thức)

Với **mỗi cổng thành phần** (E-01), liệt kê `git log <sha ký>..HEAD đóng` và phân loại từng commit:

| Loại commit | Ví dụ | Xử lý |
|---|---|---|
| **Ngoài vùng** — không chạm file/thư mục thuộc phạm vi cổng đó (kể cả schema đóng băng, gate, fixture, test của cổng) | Content mới (P7.C1), doc | Không cần rà; G7M-03/04/05 vẫn chạy trên HEAD |
| **Trong vùng, an toàn** — chỉ test/doc/fixture bổ sung, hoặc sửa lỗi có test hồi quy, không đổi hành vi nghiệm thu | Thêm test | Verifier **chạy lại tiêu chí của cổng đó** (đúng ID) trên HEAD đóng và ghi kết quả vào cột cuối bảng §3 |
| **Trong vùng, thay đổi hành vi hoặc schema đóng băng** | Đổi schema, đổi gate, sửa hành vi đã nghiệm thu | **Finding Major**. Phải có **rà bổ sung**: chạy lại toàn bộ tiêu chí riêng của cổng đó + checklist phase liên quan, **chữ ký owner trên mục rà bổ sung**; không có chữ ký → KHÔNG ĐỀ NGHỊ KÝ |
| **Schema đóng băng đổi không additive hoặc không có migration** | — | **Blocker** (G7M-02) |

Rà bổ sung do **verifier thực hiện** theo checklist của cổng gốc; chữ ký owner chỉ xác nhận kết quả. Ghi mỗi rà bổ sung thành dòng trong sổ §6 (loại "rà bổ sung", không phải waiver).

### 7b. Không có dự án cho G7C1 (DG7-3)

- Spec §15.2 coi dựng lại P7.C1 bằng builder là **điều kiện đóng**. Checklist cho phép ghi NOT RUN ở G7C1-7 chỉ để **bắt trường hợp bất thường**, không phải đường tắt.
- Vì G-C1 đã dùng đúng dự án này, thiếu dữ liệu ở bước dựng lại nghĩa là có sự cố dữ liệu (mất, bị thu hồi quyền, chưa lưu offline). Xử lý: verifier ghi **Finding Major**; **G7 chưa đủ điều kiện đóng**.
- **Chỉ owner** mới có thể ký "ĐẠT CÓ WAIVER" và chỉ khi có **văn bản** gồm đủ bốn thứ: (1) lý do không có dữ liệu; (2) **OQ** có chủ sở hữu + hạn xử lý; (3) dòng cập nhật **spec §20** (G7C1 chuyển thành điều kiện của G-C2 hoặc phase chỉ định); (4) xác nhận **không dùng synthetic** thay thế. Thiếu một trong bốn → KHÔNG ĐỀ NGHỊ KÝ.
- Waiver này ghi vào sổ §6 với hạn xử lý; quá hạn mà chưa dựng lại → mở lại G7 (Finding Major mới ở cổng G-C kế tiếp).

## 8. Mẫu báo cáo (dùng GATES rev 2 §10, thêm các mục)

```
# Báo cáo nghiệm thu cổng G7 (đóng M7)
- Ngày … | Verifier … | HEAD đóng: <sha> | Bản sao sạch: có | Môi trường …
## 0. Chuỗi chữ ký (bảng §3) — trang đầu
## 1. Điều kiện vào E-01…E-06 (kèm bảng phân loại commit §7a)
## 2. Tiêu chí chung C-01…C-17, CC-01…CC-06 (nêu mục áp dụng)
## 3. Tiêu chí riêng G7M-01…28
## 4. Sổ waiver hợp nhất (§6) — gồm dòng rà bổ sung
## 5. Bảng quyết định chốt ở G-C1 (G7M-23)
## 6. Finding (Blocker/Major/Minor)
## 7. Yêu cầu owner [REQ-G7-…]
## 8. Kết luận đề nghị: ĐỀ NGHỊ KÝ | ĐỀ NGHỊ KÝ CÓ WAIVER [ds] | KHÔNG ĐỀ NGHỊ KÝ | BLOCKED
## 9. Ký (owner): Ký: …, ngày …, ĐẠT / ĐẠT CÓ WAIVER [ds] / KHÔNG ĐẠT
```

## 9. Sau khi ký G7

1. Verifier cập nhật `docs/STATE.md`: M7 đóng, HEAD, sổ waiver, phiên bản schema bàn giao (G7M-24), danh sách việc Content tiếp theo.
2. Cập nhật spec M7 header + §15.1 + Phụ lục C (G7M-25); đổi số phiên bản spec theo quy ước.
3. Mở đường cho: P7.C2…P7.C8 (mỗi phase một G-Cn), P7.C9/P7.C10, P7.10 (G7.5), M9 (cooler MVP), và hồ sơ G8 đóng M8 khi G8.3 ký.

## 10. Yêu cầu owner có thể được hỏi

| Mục | Loại |
|---|---|
| Ký G7 (G7M-28) | KÝ |
| Quyết định các ngưỡng "chốt lại ở G-C1" nếu chưa có ở GC1-13 (G7M-23) | QUYẾT ĐỊNH |
| Văn bản waiver G7M-22 (đủ bốn thứ §7b) nếu không có dữ liệu cho G7C1 | WAIVER |
| Ký kết quả rà bổ sung (§7a) cho từng cổng có commit trong vùng thay đổi hành vi | DUYỆT |
| Xác nhận sổ waiver hợp nhất trước khi chép vào STATE | DUYỆT |

## 11. Quyết định đã chốt (2026-12-31)

Bốn điểm mở của rev 1 được chốt theo đề xuất của assistant, theo yêu cầu "chốt bốn điểm còn mở" của anh Tiến.

| Mã | Điểm | Quyết định | Nơi áp dụng | Cần sửa spec? |
|---|---|---|---|---|
| **DG7-1** | Mã tiêu chí cổng tổng hợp | Tiền tố **G7M-**; hồ sơ G8 đóng M8 dùng **G8M-**; không dùng `G7-n` trần | §4 | Không (quy ước hồ sơ) |
| **DG7-2** | G7 có cần G8.3 | **Không.** Cần G8.1 + G8.2. G8.3 ký sau → verifier G8.3 chạy G7M-02/04 trên HEAD của nó | §1, E-02, §5 | **Có** — ghi vào M7 §15.2 (delta) |
| **DG7-3** | Không có dự án cho dựng lại P7.C1 | **Chưa đủ điều kiện đóng.** Finding Major; chỉ owner ký waiver kèm văn bản bốn thứ (§7b) | G7M-22, §7b | Một phần — dòng §20 khi xảy ra |
| **DG7-4** | Commit sau chữ ký | **Rà bổ sung chính thức** (§7a): phân loại commit; thay đổi hành vi trong vùng → rà bổ sung + chữ ký owner; schema đổi không additive/không migration → Blocker | E-05, §7a | **Có** — ghi vào M7 §15.2 (delta) |

**Ghi nhận:** DG7-2 và DG7-4 là quy tắc **chưa có trong spec M7 v1.5**; trước khi cập nhật spec, hồ sơ này là nguồn duy nhất. DG7-3 làm rõ cách hiểu giữa spec (§15.2: điều kiện đóng) và checklist (G7C1-7: NOT RUN + waiver).
