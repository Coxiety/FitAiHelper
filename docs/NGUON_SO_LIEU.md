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
| j | Ngưỡng BMI ≥ 30 | BMI ≥ 30 → chế độ thận trọng | `personalization.py:688`; `backend/services/training/recommend.py:36` | BMI ≥ 30: béo phì | WHO TRS 894 (đã ghi trong `backend/services/metrics_service.py:88-95`) |
| k | Danh mục 34 bài tập & dụng cụ (`CURATED_EXERCISES`) | 34 bài tập, 8 mã dụng cụ, `impact`, `spine_load`, `cardio_caution`, `video_url` | `personalization.py:127-406`; `backend/models/profile.py:55-74` | Phân loại bodyweight, tạ tự do, dây kháng lực, máy tập & cường độ 2.3–11.0 METs tương ứng bài tập | 2024 Adult Compendium (`pacompendium.com`); ACSM 2026 (`PMC12965823`); UK NHS (`nhs.uk`); 34 link YouTube minh họa kỹ thuật |
| l | Lọc vùng chấn thương (`upper_limb`, `lower_limb`, `lower_back`) | Chặn bài dùng tay/vai, chân/gối hoặc tải cột sống khi ghi chú/chat có chấn thương | `personalization.py:432-542`, `:668`, `:686` | — | Lựa chọn thiết kế an toàn (`DESIGN_RULE`), chưa có nguồn lâm sàng; luôn kèm nhắc hỏi bác sĩ |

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

- **Trong app:** BMI ≥ 30 làm `is_caution` đúng trong kế hoạch hôm nay (`personalization.py:688`) và là
  `HIGH_BMI` khi gợi ý chương trình (`recommend.py:36`).
- **Nguồn:** WHO Technical Report Series 894, đã ghi đầy đủ trong `backend/services/metrics_service.py:88-95`
  (phân loại BMI ở `:197`).

### k) Đối chiếu 34 bài tập & dụng cụ (`CURATED_EXERCISES`)

- **Ghi chú trung thực:** 34 bài trong `CURATED_EXERCISES` (`backend/services/training/personalization.py:127-406`) và 8 mã dụng cụ (`EQUIPMENT_CODES` ở `backend/models/profile.py:55-74`) được nhóm biên soạn ban đầu để tạo danh mục đóng an toàn (kèm 34 link YouTube minh họa trong `video_url`), **không** sao chép nguyên văn từ một CSDL bên ngoài duy nhất. Bảng dưới đây là kết quả đối chiếu trực tiếp với các tài liệu mở đã kiểm chứng HTTP 200:
  - **2024 Adult Compendium of Physical Activities** (Herrmann et al., *J Sport Health Sci* 2024): phân loại mã hoạt động và mức MET cho bài bodyweight, calisthenics, tập tạ, kettlebell, HIIT, đi bộ tại chỗ, yoga/giãn cơ.
    - `https://pacompendium.com/conditioning-exercise`
    - `https://pacompendium.com/walking`
  - **ACSM Position Stand 2026** (Currier et al.): xác nhận tập tại nhà (`home-based`), dây kháng lực (`elastic band`), máy tập (`machine`) hay tạ tự do đều hiệu quả nếu chọn đúng tải; chọn bài đa khớp & đơn khớp (bổ sung cho mục `a`, `b`).
    - `https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823/`
  - **UK NHS — Strength & Flexibility Exercises:** hướng dẫn chuẩn các bài nền tảng thân thiện người mới (`Sit-to-stand`, `Mini-squats`, `Wall press-up`, `Calf raises`, `Biceps curls`, `Hip marching`).
    - `https://www.nhs.uk/live-well/exercise/strength-exercises/`
    - `https://www.nhs.uk/live-well/exercise/sitting-exercises/`

| # | `id` trong code | Tên bài | Dụng cụ (`equipment`) | Mã / Phân loại đối chiếu đã kiểm chứng | Nguồn đối chiếu |
|---|---|---|---|---|---|
| 1 | `wall_pushup` | Chống đẩy tựa tường / chống gối | `bodyweight` | Compendium `02056` (3.0 METs); NHS *Wall press-up* | `pacompendium.com/conditioning-exercise`; `nhs.uk/.../strength-exercises/` |
| 2 | `pushup` | Push-up (Chống đẩy tiêu chuẩn) | `bodyweight` | Compendium `02022` (3.8 METs, *Calisthenics: pushups, moderate*) / `02056` (3.0 METs) | `pacompendium.com/conditioning-exercise` |
| 3 | `band_pullup_row` | Kéo lưng dây kháng lực / Inverted Row | `resistance_bands` | Compendium `02054` (3.5 METs, *Resistance training, 8–15 reps*); ACSM 2026 (*Elastic band RT*) | `pacompendium.com/conditioning-exercise`; `PMC12965823` |
| 4 | `pull_up` | Pull-up / Chin-up (Kéo xà đơn) | `pullup_bar` | Compendium `02022` (3.8 METs, *Calisthenics: pushups, pull-ups, moderate*) | `pacompendium.com/conditioning-exercise` |
| 5 | `chair_squat` | Chair Squat (Đứng lên ngồi xuống ghế) | `bodyweight` | Compendium `02340` (2.8 METs, *Sit to stand, 6–12/min*); NHS *Sit-to-stand* | `pacompendium.com/conditioning-exercise`; `nhs.uk/.../strength-exercises/` |
| 6 | `bw_squat` | Bodyweight Squat | `bodyweight` | Compendium `02056` (3.0 METs, *Body weight resistance: squat...*); NHS *Mini-squats* | `pacompendium.com/conditioning-exercise`; `nhs.uk/.../strength-exercises/` |
| 7 | `lunge` | Lunge (Chùng chân) | `bodyweight` | Compendium `02022` (3.8 METs) / `02056` (3.0 METs, *squat, lunge, push-up*) | `pacompendium.com/conditioning-exercise` |
| 8 | `bench_dip` | Chair / Bench Dip (Đẩy tay sau với ghế) | `bodyweight` | Compendium `02056` (3.0 METs, *Body weight resistance exercises, general*) | `pacompendium.com/conditioning-exercise` |
| 9 | `dip` | Parallel Bar Dip (Đẩy xà kép) | `pullup_bar` | Compendium `02022` (3.8 METs, *Calisthenics, moderate effort*) | `pacompendium.com/conditioning-exercise` |
| 10 | `plank` | Plank (Giữ tấm ván) | `mat` | Compendium `02024` (2.8 METs, *Calisthenics: abdominal crunches, plank, light*) | `pacompendium.com/conditioning-exercise` |
| 11 | `bird_dog` | Bird-Dog (Duỗi tay chân chéo) | `mat` | Compendium `02030` (3.5 METs, *Calisthenics, floor/back exercises*) / `02024` (2.8 METs) | `pacompendium.com/conditioning-exercise` |
| 12 | `dead_bug` | Dead Bug (Nằm ngửa hạ tay chân chéo) | `mat` | Compendium `02024` (2.8 METs) / `02030` (3.5 METs, *floor/back exercises*) | `pacompendium.com/conditioning-exercise` |
| 13 | `glute_bridge` | Glute Bridge (Nâng hông trên thảm) | `mat` | Compendium `02030` (3.5 METs, *floor/back exercises*) / `02056` (3.0 METs) | `pacompendium.com/conditioning-exercise` |
| 14 | `calf_raise` | Standing Calf Raise (Nhón bắp chân) | `bodyweight` | Compendium `02056` (3.0 METs); NHS *Calf raises* | `pacompendium.com/conditioning-exercise`; `nhs.uk/.../strength-exercises/` |
| 15 | `barbell_bench_press` | Barbell Bench Press (Đẩy ngực tạ đòn) | `gym_full` | Compendium `02050` (6.0 METs, *free weight, vigorous*) / `02054` (3.5 METs); ACSM 2009/2026 | `pacompendium.com/conditioning-exercise`; `PMC12965823` |
| 16 | `db_floor_press` | Dumbbell Floor Press | `dumbbells` | Compendium `02054` (3.5 METs, *Resistance training, 8–15 reps*); ACSM 2026 | `pacompendium.com/conditioning-exercise`; `PMC12965823` |
| 17 | `bench_db_press` | Dumbbell Bench Press | `bench` | Compendium `02054` (3.5 METs) / `02050` (6.0 METs); ACSM 2026 | `pacompendium.com/conditioning-exercise`; `PMC12965823` |
| 18 | `deadlift` | Barbell Deadlift (Nâng tạ đòn) | `gym_full` | Compendium `02052` (5.0 METs, *Resistance training, squats, deadlift*) / `02050` (6.0 METs) | `pacompendium.com/conditioning-exercise` |
| 19 | `db_rdl` | Dumbbell Romanian Deadlift | `dumbbells` | Compendium `02052` (5.0 METs) / `02054` (3.5 METs) | `pacompendium.com/conditioning-exercise` |
| 20 | `lat_pulldown` | Lat Pulldown (Kéo cáp lưng rộng) | `gym_full` | Compendium `02054` (3.5 METs, *Resistance training, 8–15 reps*); ACSM 2026 | `pacompendium.com/conditioning-exercise`; `PMC12965823` |
| 21 | `db_row_supported` | One-Arm Dumbbell Row | `dumbbells` | Compendium `02054` (3.5 METs, *Resistance training, 8–15 reps*) | `pacompendium.com/conditioning-exercise` |
| 22 | `db_curl` | Dumbbell Curl (Cuốn tạ bắp tay trước) | `dumbbells` | Compendium `02054` (3.5 METs); NHS *Biceps curls* | `pacompendium.com/conditioning-exercise`; `nhs.uk/.../strength-exercises/` |
| 23 | `overhead_triceps_ext` | Overhead Triceps Extension | `dumbbells` | Compendium `02054` (3.5 METs, *Resistance training, 8–15 reps*) | `pacompendium.com/conditioning-exercise` |
| 24 | `goblet_squat` | Goblet Squat (Squat ôm tạ) | `dumbbells` | Compendium `02052` (5.0 METs, *squats, deadlift*) / `02054` (3.5 METs) | `pacompendium.com/conditioning-exercise` |
| 25 | `band_squat` | Resistance Band Squat | `resistance_bands` | Compendium `02054` (3.5 METs); ACSM 2026 (*Elastic band RT*) | `pacompendium.com/conditioning-exercise`; `PMC12965823` |
| 26 | `band_chest_press` | Resistance Band Chest Press | `resistance_bands` | Compendium `02054` (3.5 METs); ACSM 2026 (*Elastic band RT*) | `pacompendium.com/conditioning-exercise`; `PMC12965823` |
| 27 | `band_row` | Resistance Band Row | `resistance_bands` | Compendium `02054` (3.5 METs); ACSM 2026 (*Elastic band RT*) | `pacompendium.com/conditioning-exercise`; `PMC12965823` |
| 28 | `leg_press` | Leg Press Machine | `gym_full` | Compendium `02054` (3.5 METs) / `02050` (6.0 METs); ACSM 2026 (*Machine RT*) | `pacompendium.com/conditioning-exercise`; `PMC12965823` |
| 29 | `seated_leg_curl` | Seated Leg Curl Machine | `gym_full` | Compendium `02054` (3.5 METs); ACSM 2026 (*Machine RT*) | `pacompendium.com/conditioning-exercise`; `PMC12965823` |
| 30 | `kb_swing` | Kettlebell Swing (Vung tạ ấm) | `kettlebell` | Compendium `02058` (9.8 METs, *Kettlebell swings* — mức rất nặng → bật `cardio_caution`) | `pacompendium.com/conditioning-exercise` |
| 31 | `march_in_place` | Cardio đi bộ tại chỗ / Step Touch không nhảy | `bodyweight` | Compendium `17150`–`17152` (2.3–2.8 METs, *Walking*); NHS *Hip marching* | `pacompendium.com/walking`; `nhs.uk/.../sitting-exercises/` |
| 32 | `jump_squat` | Jump Squat (Bật nhảy Squat) | `bodyweight` | Compendium `02214` (11.0 METs, *HIIE: burpees, squat jumps, vigorous*) → bật `impact=high`, `cardio_caution` | `pacompendium.com/conditioning-exercise` |
| 33 | `burpee` | Burpee (Bật nhảy toàn thân) | `bodyweight` | Compendium `02214` (11.0 METs) & `02020` (7.5 METs) → bật `impact=high`, `cardio_caution` | `pacompendium.com/conditioning-exercise` |
| 34 | `cat_cow` | Cat-Cow & Thở chậm giãn cột sống | `mat` | Compendium `02150` / `02175` (2.3 METs, *Yoga Hatha / General*) & `02101` (2.3 METs, *Stretching*) | `pacompendium.com/conditioning-exercise` |

- **Ghi chú kỹ thuật về đơn giản hóa trong code:**
  - Nhãn `primary_muscles` và `secondary_muscles` được nhóm rút gọn cho bản đồ cơ 2D trên giao diện (ví dụ Squat đưa cả `quads` và `glutes` vào `primary_muscles`; `dip` gộp biến thể ngực và tay sau).
  - Trong `CURATED_EXERCISES`, bài `bench_db_press` hiện chỉ kiểm tra `equipment="bench"` mà chưa yêu cầu kèm `dumbbells` (trong khi `gym_full` tự mở khóa cả hai).

### l) Lọc vùng chấn thương (`upper_limb`, `lower_limb`, `lower_back`): lựa chọn thiết kế an toàn, chưa có nguồn lâm sàng

- **Trong app:** hàm `detect_injury_regions` và `_exercise_loads_injury_region` (`personalization.py:432-502`) đọc trường tự do `medical_notes` (hồ sơ) và `feedback_text` (chat) để nhận diện 3 vùng chấn thương:
  - `upper_limb` (ví dụ *"gãy tay"*, *"đau vai"*, *"bong gân cổ tay"*): loại bỏ bài `push`/`pull`/`arm`, bài dùng thiết bị cầm/nắm (`dumbbells`, `kettlebell`, `bench`, `pullup_bar`, `resistance_bands`) và nhóm bodyweight chống/gánh tay (`plank`, `bird_dog`, `dead_bug`, `cat_cow`, `burpee`, `deadlift`).
  - `lower_limb` (ví dụ *"gãy chân"*, *"bong gân cổ chân"*): loại bỏ bài `squat`/`hinge`/`cardio`, bài sàn tải gối/chân và bài tác động vào `quads`/`hamstrings`/`glutes`/`calves`.
  - `lower_back` (ví dụ *"đau lưng"*, *"thoát vị đĩa đệm"*): loại bỏ bài có `spine_load` mức `high` hoặc `moderate`.
- **Trạng thái nguồn:** Đây là **quy tắc thiết kế an toàn kỹ thuật (`DESIGN_RULE`), chưa có nguồn lâm sàng**, nhằm ngăn AI/luật gợi ý nhầm động tác gây hại cho vùng đang tổn thương. Hệ thống luôn đặt mức thận trọng (`is_caution=True`) và hiển thị khuyến cáo yêu cầu người dùng **hỏi ý kiến bác sĩ trước khi tập**, không thay thế chỉ định y khoa hay vật lý trị liệu.
