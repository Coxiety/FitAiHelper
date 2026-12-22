# Nguồn số liệu huấn luyện

Tài liệu này ghi nguồn cho các hằng số dùng khi gợi ý buổi tập, ghi nhật ký tập và bài thở. Mỗi mục có một chữ cái
(a, b, …); comment trong code trỏ về đúng chữ cái đó, ví dụ `# Nguồn: xem docs/NGUON_SO_LIEU.md mục a`.

Quy ước:

- **Có nguồn**: giá trị trong app nằm trong khoảng khuyến nghị của tài liệu được trích.
- **Lựa chọn thiết kế của nhóm, chưa có nguồn**: con số do nhóm đặt để ước lượng hoặc cho tiện dùng; không được trình
  bày như khuyến nghị chuyên môn.
- Số dòng ghi theo mã nguồn tại thời điểm soạn tài liệu này; sửa code thì cập nhật lại.
- Các trích dẫn bên dưới do nhóm cung cấp; khi soạn tài liệu này chưa đối chiếu lại nguyên văn từng tài liệu gốc.

Viết tắt: ACSM (American College of Sports Medicine), NSCA (National Strength and Conditioning Association),
WHO (Tổ chức Y tế Thế giới), RM (repetition maximum, mức tạ nâng được tối đa đúng số lần đó).

## Bảng tổng hợp

| Mục | Hằng số | Giá trị trong app | Vị trí trong code | Khoảng khuyến nghị | Nguồn |
|---|---|---|---|---|---|
| a | Số hiệp mỗi bài | Mặc định 3; từng bài 2–4 | `backend/services/training/personalization.py:104`, `:129-405`; kẹp 2–4 ở `backend/services/training/ai_planner.py:229` | 2–4 hiệp (người lớn), 1 hiệp (người mới, người lớn tuổi); 2–3 hiệp mỗi bài để tăng sức mạnh | ACSM 2011 (Garber); ACSM 2026 (Currier et al.) |
| b | Số lần mỗi hiệp | Mặc định "10–12 lần"; từng bài từ "6–8 lần" tới "15–20 lần" (một số bài tính theo giây/phút) | `personalization.py:105`, `:129-405` | 8–12 RM cho người mới; 8–12 lần cho hầu hết người lớn, 10–15 lần cho người mới/trung niên/lớn tuổi | ACSM 2009 (Ratamess et al.); ACSM 2011 |
| c | Số buổi mỗi tuần | Không có hằng số trong code; nằm trong dữ liệu chương trình | `data/training/schedule.csv` (cột `is_rest`) | 2–3 ngày/tuần (người mới), 3–4 (trung cấp), 4–5 (nâng cao); tăng cơ ≥ 2 ngày/tuần | ACSM 2009; WHO 2020 |
| d | Mục tiêu vận động mỗi tuần | 150–300 phút (chỉ là câu hiển thị) | `frontend/src/components/dashboard/TrainingWeekCard.tsx:56` | 150–300 phút hoạt động thể lực mức vừa mỗi tuần cho người lớn | WHO 2020 (Bull et al.) |
| e | Giảm khối lượng từ 60 tuổi | Tuổi ≥ 60 → 3 bài × 2 hiệp, chỉ bài mức người mới | `personalization.py:600`, `:609-611`; kẹp 2–3 hiệp ở `ai_planner.py:229` | Từ 65 tuổi: 2–3 hiệp mỗi nhóm cơ lớn, nghỉ 2 phút, 10–15 lần cho người mới | NSCA 2019 (Fragala et al.) |
| f | Thời gian nghỉ giữa hiệp | **App hiện không có trường này** | — | 1–2 phút cho vùng 6–12 RM; bài nhiều khớp nghỉ tối thiểu 2 phút, bài đơn khớp 1–2 phút | ACSM 2009; NSCA (Mortara, PTQ 2023) |
| g | Các ước lượng thời gian và số bài | Xem bảng chi tiết mục g | Xem bảng chi tiết mục g | — | Lựa chọn thiết kế của nhóm, chưa có nguồn |
| h | Số chu kỳ bài thở | Thở hộp 8 chu kỳ (~2 phút); thở 4-7-8 4 chu kỳ (~1 phút 15 giây) | `frontend/src/data/guidedRoutines.ts:53`, `:65`, `:102`, `:114` (và 3 bản sao, xem mục h) | Thở hộp: từ 3 chu kỳ đến 3–5 phút; 4-7-8: 4 chu kỳ khi mới tập, tối đa 8 | NJ Dept of Education; Dana-Farber Zakim Center; Science of People; Dr. Andrew Weil; WebMD |
| i | Khởi động và giãn cơ | Khởi động khớp 5 bước, 170 giây (~3 phút); giãn cơ cổ – vai – lưng 4 bước, 135 giây (~2 phút 15 giây) | `frontend/src/data/guidedRoutines.ts:153-236`, `:237-312` (và 3 bản sao, xem mục i) | Khởi động 5–10 phút; giữ giãn tĩnh 10–30 giây (30–60 giây với người lớn tuổi) | ACSM (qua University of Houston, Applied Exercise); Mayo Clinic; ACSM stretching guidelines; Healthline; Vanderbilt Health |
| j | Ngưỡng BMI ≥ 30 | BMI ≥ 30 → chế độ thận trọng | `personalization.py:601`; `backend/services/training/recommend.py:36` | BMI ≥ 30: béo phì | WHO TRS 894 (đã ghi trong `backend/services/metrics_service.py:88-95`) |

## Chi tiết từng mục

### a) Số hiệp mỗi bài

- **Trong app:** `ExerciseOption.default_sets = 3` (`personalization.py:104`). Mỗi bài trong `CURATED_EXERCISES`
  (`personalization.py:129-405`) có số hiệp riêng: phần lớn là 3, `barbell_bench_press` là 4 (`:248`), `cat_cow`
  là 2 (`:403`). Bộ lập kế hoạch AI kẹp số hiệp do LLM trả về trong khoảng 2–4, hoặc 2–3 khi người dùng thuộc nhóm
  thận trọng (`ai_planner.py:229`).
- **Khuyến nghị:**
  - ACSM 2011, tổng hợp của Garber et al.: 2–4 hiệp để tăng sức mạnh và sức bật ở hầu hết người lớn; 1 hiệp cho
    người mới tập và người lớn tuổi.
  - ACSM 2026 Position Stand (Currier et al.): 2–3 hiệp mỗi bài để tăng sức mạnh; khoảng 10 hiệp mỗi tuần cho mỗi
    nhóm cơ để tăng khối cơ.
- **Nguồn:**
  - https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823
  - https://www.unm.edu/~lkravitz/Article%20folder/ACSMGuidelinesUNM.pdf

### b) Số lần mỗi hiệp

- **Trong app:** `ExerciseOption.default_reps = "10–12 lần"` (`personalization.py:105`). Mỗi bài có chuỗi số lần
  riêng, từ "6–8 lần" (`deadlift`) tới "15–20 lần" (`calf_raise`); `plank` và `march_in_place` tính theo thời gian.
  Đây là chuỗi hiển thị, không dùng để tính toán.
- **Khuyến nghị:**
  - ACSM 2009 Position Stand (Ratamess et al.): người mới tập dùng tải khoảng 8–12 RM.
  - ACSM 2011: 8–12 lần cho hầu hết người lớn; 10–15 lần cho người mới tập, trung niên và lớn tuổi.
- **Nguồn:** https://pubmed.ncbi.nlm.nih.gov/19204579/

### c) Số buổi mỗi tuần

- **Trong app:** không có hằng số trong code. Số buổi nằm trong dữ liệu chương trình (`data/training/schedule.csv`,
  ngày có `is_rest=true` là ngày nghỉ):
  - `nguoi-moi-14`: nghỉ ngày 4, 7, 11 → tuần 1 có 5 ngày tập, tuần 2 có 6 ngày tập.
  - `toan-than-28`: nghỉ ngày 7, 11, 14, 21, 26 → các tuần có 6, 5, 6, 6 ngày tập.
  - Mỗi ngày tập là một chuỗi video (khởi động, cardio, cơ bụng, toàn thân, giãn cơ), không tách theo nhóm cơ.
- **Khuyến nghị:**
  - ACSM 2009: 2–3 ngày/tuần cho người mới, 3–4 ngày cho trung cấp, 4–5 ngày cho nâng cao (tập sức mạnh).
  - WHO 2020: hoạt động tăng cường cơ bắp từ 2 ngày/tuần trở lên.
- **Nguồn:** https://pubmed.ncbi.nlm.nih.gov/19204579/ ; WHO 2020 (xem mục d).

### d) Mục tiêu 150–300 phút mỗi tuần

- **Trong app:** câu hiển thị trên thẻ tuần tập luyện (`TrainingWeekCard.tsx:56`). App không so sánh "đạt / chưa đạt"
  với mốc này. Tài liệu WHO 2020 cũng có trong kho tri thức
  (`data/knowledge/raw/who_physical_activity_sedentary_2020_en.pdf`, khai báo ở `data/knowledge/sources.csv`).
- **Khuyến nghị:** người lớn nên có 150–300 phút hoạt động thể lực mức vừa mỗi tuần.
- **Nguồn:** WHO 2020 Guidelines on physical activity and sedentary behaviour (Bull et al., Br J Sports Med
  2020;54:1451-1462).
  - https://pmc.ncbi.nlm.nih.gov/articles/PMC7719906/
  - https://www.ncbi.nlm.nih.gov/books/NBK566048/

### e) Giảm khối lượng cho người từ 60 tuổi

- **Trong app:** trong `build_daily_workout_plan`:
  - Tuổi ≥ 60 làm `is_caution` đúng (`personalization.py:600`), nên chỉ chọn bài mức người mới.
  - Cùng điều kiện, kế hoạch giảm còn 3 bài × 2 hiệp, cường độ nhẹ (`personalization.py:609-611`).
  - Bộ lập kế hoạch AI kẹp 2–3 hiệp khi thận trọng (`ai_planner.py:229`).
- **Khuyến nghị:** NSCA 2019 Position Statement (Fragala et al.) cho người từ 65 tuổi trở lên: 2–3 hiệp mỗi nhóm
  cơ lớn, nghỉ 2 phút, 10–15 lần cho người mới tập.
- **Ghi chú trung thực:** tài liệu dùng ngưỡng 65 tuổi; app dùng 60 tuổi, là ngưỡng thận trọng hơn do nhóm chọn.
  Mức 3 bài × 2 hiệp là của nhóm; tài liệu chỉ nói số hiệp mỗi nhóm cơ, không nói số bài mỗi buổi.
- **Nguồn:** https://www.unm.edu/~lkravitz/Article%20folder/NSCApositionstand.html

### f) Thời gian nghỉ giữa hiệp

- **Trong app:** **chưa có trường này.** Không có hằng số, cột dữ liệu hay chữ hiển thị nào về thời gian nghỉ giữa
  các hiệp. Ước lượng phút mỗi hiệp ở mục g chỉ là con số gộp, không tách riêng thời gian nghỉ.
- **Khuyến nghị:**
  - ACSM 2009: nghỉ 1–2 phút cho vùng 6–12 RM.
  - NSCA (Mortara, Personal Training Quarterly 2023): bài nhiều khớp nghỉ tối thiểu 2 phút; bài đơn khớp nghỉ
    1–2 phút.
- **Nguồn:**
  - https://pubmed.ncbi.nlm.nih.gov/19204579/
  - https://www.nsca.com/contentassets/fb8a7be6eb174934bb8844703c4de4cc/ptq-10.1.3-how-to-manipulate-rest-intervals-to-maixmize-strength-training-effectiveness.pdf

### g) Ước lượng thời gian và số bài: lựa chọn thiết kế của nhóm, chưa có nguồn

| Hằng số | Giá trị | Vị trí | Hằng số làm gì (theo code) |
|---|---|---|---|
| Phút mỗi hiệp (mặc định) | 2,0 | `personalization.py:106` | Giá trị mặc định của `est_min_per_set` khi một bài không khai báo riêng. |
| Phút mỗi hiệp (từng bài) | 1,5 – 3,2 | `personalization.py:129-405` | Mỗi bài khai báo `est_min_per_set` riêng (ví dụ `plank` 1,5; `deadlift` 3,0; `march_in_place` 3,2). Dùng để ước tính thời lượng buổi. |
| Cộng thêm cố định | +4 phút | `personalization.py:684`, `ai_planner.py:260` | Thời lượng buổi = tổng (số hiệp × phút mỗi hiệp) của các bài đã chọn, cộng 4, làm tròn. Code không ghi 4 phút này dùng cho việc gì. |
| Giới hạn thời lượng buổi | 12 – 90 phút | `personalization.py:684`, `ai_planner.py:260` | Kết quả trên được kẹp vào khoảng 12–90 phút trước khi trả về và hiển thị. |
| Số bài mỗi buổi (luật) | 3 / 4 / 5 | `personalization.py:609-623` | `target_count`: 3 khi có bệnh, từ 60 tuổi hoặc BMI < 18,5; 4 khi thận trọng hoặc mặc định; 5 khi mục tiêu tăng cơ. |
| Số hiệp mỗi bài (luật) | 2 / 3 / 3 / 3 | `personalization.py:609-623` | `sets_per_ex` đi cùng `target_count` ở trên, tạo các mức 3×2, 4×3, 5×3, 4×3. Giá trị này ghi đè `default_sets` của từng bài trong kế hoạch hôm nay. |
| Số bài mỗi buổi (AI) | 3 – 5 | `ai_planner.py:58` (lời nhắc), `:235`, `:255` | Lời nhắc yêu cầu LLM chọn 3–5 bài; hậu kiểm lấy tối đa 5 bài hợp lệ (`:235`); dưới 3 bài thì bỏ kết quả AI, dùng kế hoạch luật (`:255`). |
| Ăn ít thì giảm tải (AI) | 3 bài, 2 hiệp, nạp dưới ~35% calo | `ai_planner.py:62` | Chỉ là chỉ dẫn trong lời nhắc cho LLM; code không tự áp các con số này (số hiệp vẫn kẹp theo `:229`). |
| Mẫu ghi nhật ký | 30 / 45 / 35 / 30 / 25 / 60 phút | `frontend/src/components/training/WorkoutLogModal.tsx:19-24` | Bấm một mẫu (Chạy bộ, Tập tạ / Gym, Đạp xe, Đi bộ nhanh, Yoga / Giãn cơ, Cầu lông / Bóng đá) thì điền sẵn tên, loại và số phút vào form; người dùng vẫn sửa được trước khi lưu (`:47-52`). |
| Mặc định khi đánh dấu xong ngày chương trình | 20 phút | `backend/services/training/workouts.py:342` | Trong `get_training_calendar`, ngày chương trình đã hoàn thành mà không có `minutes_done` được tính là 20 phút vào tổng phút của ngày và của kỳ. |

### h) Bài thở

- **Trong app** (đã cập nhật theo nguồn):
  - Thở hộp 4–4–4–4: 8 chu kỳ × 16 giây = 128 giây, nhãn "8 chu kỳ · ~2 phút".
  - Thở 4-7-8: 4 chu kỳ × 19 giây = 76 giây, nhãn "4 chu kỳ · ~1 phút 15 giây".
- **Vị trí** (4 bản dữ liệu đồng bộ tay):
  - `frontend/src/data/guidedRoutines.ts:53`, `:65`, `:102`, `:114` — bản giao diện web đang dùng.
  - `mobile/src/data/guidedRoutines.ts:53`, `:65`, `:102`, `:114` — bản app đang dùng.
  - `frontend/src/lib/guidedRoutines.ts:93`, `:102`, `:135`, `:144` — bản sao.
  - `mobile/src/lib/guidedRoutines.ts:88`, `:97`, `:130`, `:139` — bản sao.
- **Khuyến nghị:**
  - Thở hộp: các hướng dẫn nêu từ 3 chu kỳ (NJ Department of Education) đến 3 phút (Dana-Farber Zakim Center) và
    5 phút (Science of People). Con số 8 chu kỳ là lựa chọn thiết kế của nhóm, nằm trong khoảng đó.
  - Thở 4-7-8: Dr. Andrew Weil khuyên không quá 4 hơi thở một lần trong tháng đầu, sau đó có thể tăng lên 8;
    WebMD: bắt đầu với 4 chu kỳ, tối đa 8.
- **Nguồn:**
  - https://awcim.arizona.edu/content/CLH00048.html (Dr. Andrew Weil)
  - https://webmd.com/balance/what-to-know-4-7-8-breathing (WebMD)
  - https://nj.gov/education/safety/wellness/mindfulness/docs/BoxBreathing.pdf (NJ Department of Education)
  - https://myzakim.dana-farber.org/videos/box-breathing-3-mins (Dana-Farber Zakim Center)
  - https://www.scienceofpeople.com/how-box-breathing/ (Science of People)

### i) Khởi động và giãn cơ

- **Trong app:** hai bài có hướng dẫn trên trang Tập luyện (đứng riêng, không gắn vào buổi tập do AI hay luật ghép):
  - Khởi động khớp cơ bản toàn thân (`joint-warmup`): 5 bước, 30 + 30 + 30 + 40 + 40 = 170 giây (~3 phút).
  - Giãn cơ cổ – vai – lưng (`desk-stretch`): 4 bước, 30 + 30 + 45 + 30 = 135 giây (~2 phút 15 giây). Bước "Tư thế Em
    bé" đã giảm từ 45 xuống 30 giây để khớp mức giữ giãn tĩnh 10–30 giây của ACSM. Bước "Mèo – Bò" vẫn 45 giây vì là
    chuyển động luân phiên theo nhịp thở, không phải giữ giãn tĩnh.
  - Thời lượng từng bước là lựa chọn của nhóm.
- **Vị trí** (4 bản dữ liệu đồng bộ tay; nguồn và ghi chú hiển thị nằm ở các trường `sources` / `sourceNote` của bản
  `data`):
  - `frontend/src/data/guidedRoutines.ts:153-236` (khởi động), `:237-312` (giãn cơ) — bản giao diện web đang dùng.
  - `mobile/src/data/guidedRoutines.ts`: cùng dòng — bản app đang dùng.
  - `frontend/src/lib/guidedRoutines.ts`, `mobile/src/lib/guidedRoutines.ts`: bản sao, chỉ có comment nguồn.
- **Khuyến nghị:**
  - ACSM khuyến nghị khởi động 5–10 phút. Bài khởi động khớp (~3 phút) chỉ là phần khởi động khớp nhanh, nên kết hợp
    thêm đi bộ hoặc đạp xe nhẹ (câu này hiện ngay dưới dòng "Nguồn" trên giao diện).
  - ACSM khuyến nghị giữ giãn tĩnh 10–30 giây (30–60 giây với người lớn tuổi) (câu này hiện dưới dòng "Nguồn" của bài
    giãn cơ).
- **Nguồn:**
  - Khởi động:
    - https://uhlibraries.pressbooks.pub/appliedexercise/?p=80 (ACSM, qua University of Houston, Applied Exercise)
    - https://mayoclinic.org/healthy-lifestyle/fitness/in-depth/exercise/art-20045517 (Mayo Clinic)
  - Giãn cơ:
    - https://www.acsm.org/blog-detail/acsm-certified-blog/2021/03/18/stretching-and-flexibility-guidelines-update
      (ACSM stretching guidelines)
    - https://www.healthline.com/health/deskercise (Healthline)
    - https://my.vanderbilthealth.com/desk-stretches-for-work-or-home/ (Vanderbilt Health)

### j) Ngưỡng BMI ≥ 30

- **Trong app:** BMI ≥ 30 làm `is_caution` đúng trong kế hoạch hôm nay (`personalization.py:601`) và là
  `HIGH_BMI` khi gợi ý chương trình (`recommend.py:36`).
- **Nguồn:** WHO Technical Report Series 894, đã ghi đầy đủ trong `backend/services/metrics_service.py:88-95`
  (phân loại BMI ở `:197`).
