# Trạng thái dự án FitAI (ghi chú bàn giao giữa các phiên)

Chỉ ghi những gì KHÔNG có trong SPEC.md / AGENTS.md. Cập nhật lần cuối: 2026-11-30.

## 1. Các lát đã xong (git log)
| Lát | Commit | Nội dung chính |
|---|---|---|
| FR1–2 | 58d2b7e | đăng ký, hồ sơ, onboarding |
| FR3 | fb17c37 | BMI, BMR, TDEE, calo mục tiêu, macro |
| FR4, FR6 | eaeb0cb | chatbot thật, lịch sử, cá nhân hoá |
| FR5 (RAG) | cdcbb30, f652b6e | Chroma, nạp tài liệu, agent dùng công cụ, trích dẫn nguồn |
| FR8 (5a) | 2448f98 | bảng foods (VN 2007), lookup_food |
| FR9 (5b) | 458c4aa | nhật ký bữa ăn, tổng hợp ngày, get_daily_summary |
| 5d-1 | 7bdeb15 | từ đồng nghĩa/mơ hồ, preparation sống/chín, quy ước glucid, gạo sống (manual) |
| Đánh giá v1 | eade8b0 | eval_questions.csv v1 + bộ chạy đánh giá |
| 5d-2 | 7516fb2 | food_sources, 20 mục USDA SR Legacy, trích dẫn theo từng dòng |
| 7 (FR15–17) | cdb6293 | body_metrics, /body-metrics, /progress, báo cáo tuần, get_progress_summary, dashboard tiến độ |
| 8a (FR19 thực phẩm + phân quyền) | a719799 | users.role, admin_audit_log, nguồn ADMIN_MANUAL, /admin/foods, make_admin, trang /admin |
| 8b-1 (FR18 tài liệu RAG) | 8e1bbfa | knowledge_documents, /admin/documents, lập chỉ mục hai pha, bộ lọc doc_enabled, pdf_guard, tab Tài liệu |
| 8b-2 (FR20 hội thoại ẩn danh) | b6e8256 | /admin/conversations (tắt mặc định), bí danh HMAC, che nội dung, nhật ký xem, người dùng tự xoá phiên |
| 9a (một phần FR12–13) | b71a0f2 | workout_videos, training_programs, program_days, program_day_items, seed_training.py, /training |
| 9b (một phần FR14) | b9f206e | program_enrollments, program_day_completions, /training/enrollments, /training/summary, thẻ Tập luyện tuần này |
| 9d (FR12) | fa90001 | recommend.py, /training/recommendation, công cụ recommend_program và get_training_summary, quy tắc TẬP LUYỆN |
| Dữ liệu tập luyện + ảnh xem trước | 5af1b21, 7f4def5, 76b89a7 | nội dung nguoi-moi-14 và toan-than-28 trong data/training/, ảnh xem trước YouTube trên trang ngày tập |
| Nạp món ăn thủ công (FR19) | 2fab762, d5da112 | scripts/import_admin_foods.py, services/foods/admin_import.py, data/foods/manual/ |
| 70 món ADMIN_MANUAL (chế biến, đồ uống, thực phẩm cơ bản) | 6d25841 | dishes.csv (đợt 1, 8 món) + dishes_all.csv (62 món mới, cập nhật 6 món đợt 1), nạp vào DB dev |
| Khớp tên món nhập thủ công + chống trích dẫn không nguồn | 18ab066, ff8bd0b | bóc ngoặc khẩu phần khi khớp tên món ADMIN, số theo khẩu phần giả định, bỏ lời dặn "không có món ăn hoàn chỉnh", "cháo trắng" ưu tiên món đúng tên, quy tắc trích dẫn trong chính lượt, cảnh báo frontend lib/citations.ts |
| Bệnh lý tự khai báo trong hồ sơ | db852fa, df5807e | migration b7d4e2a9c615 (medical_conditions, medical_notes, medical_consent_at), schema + đồng ý, health_warnings, gợi ý tập chỉ mức người mới + needs_medical_clearance, quy tắc 20 của prompt, bước "Sức khỏe" ở onboarding, banner HealthNotice |
| Đổi sang 7 nhóm bệnh + cảnh báo theo bệnh | 644d0ea (backend); nhánh nang-cap-ai, đã merge vào main: commit 644d0ea (backend) và 6b56527 (frontend, tài liệu) | 7 mã (musculoskeletal, cardiovascular, hypertension, metabolic, respiratory, stroke, other), bỏ quy tắc thận/mang thai và mục tiêu null theo từng chất, services/health_rules.py (10 cảnh báo, chỉ ý muối có nguồn WHO), migration e4c1a8f2d905 đưa khai báo cũ về rỗng, scripts/export_health_rules.py, HealthNotice lọc theo lĩnh vực kèm dòng nguồn, docker-compose mount ./docs chỉ đọc vào backend |
| App di động (mobile/, lát 0–7g + chat) | lát 0–6b đã có trên main (0–5: 24f4b38, 2e56992, 70add46, b1ac396, 6614022, a7c4f2e; 6a: 49478cf; 6b: e5b1d3e); lát 7a–chat: nhánh app-dong-bo-web, commit 03a967f (onboarding), 608ea2c (số đo), 60c1066 (tiến độ, báo cáo tuần, lịch, icon), 46a8e29 (chat) | Expo SDK 58 + TypeScript + expo-router; ĐỦ chức năng người dùng của web: đăng nhập/đăng ký, thiết lập hồ sơ, Tổng quan (biểu đồ calo/cân nặng, báo cáo tuần), số đo cơ thể, Ăn uống, Tập luyện, Chat; trừ trang quản trị (chủ ý không làm). Chỉ gọi API backend hiện có, không sửa backend/frontend |
| Căn cứ chỉ số + BMI châu Á (lấy từ bạn, hạng mục A) | 46b3c3b (backend), efedb44 (web, app); nhánh lay-tu-ban | bmi_asia_category (23–24,9 "Có nguy cơ", không phải chẩn đoán) trong API và calc_body_metrics, prompt quy tắc 3 nêu cả hai nhãn; HEALTH_METRICS_REFERENCES 7 nguồn qua GET /profile/metrics (references); thẻ "Chỉ số cơ thể" trên Tổng quan web và app. Code chép tay từ Coxiety/FitAiHelper (xem mục 8) |
| Bài thở và giãn cơ có hướng dẫn (lấy từ bạn, hạng mục D) | 5a84448 (web), 9369e08 (app, docs); nhánh lay-tu-ban | 4 bài (thở hộp, thở 4-7-8, khởi động khớp, giãn cơ cổ-vai-lưng) dưới danh sách chương trình ở /training và tab Tập luyện; chạy hoàn toàn ở máy người dùng, không gọi API, không lưu; nhãn "Nội dung do nhóm soạn, chưa có nguồn"; không cảnh báo theo bệnh. Code chép tay từ Coxiety/FitAiHelper (xem mục 8) |
| Agent ghi bữa ăn và số đo (lấy từ bạn, hạng mục E) | 0aa9816 (dịch vụ), 5561205 (công cụ, prompt); nhánh lay-tu-ban | services/agent_actions.py (log_meal, log_body_metric); công cụ log_meal / log_body_metric; prompt quy tắc 13, 16, 18, 20 sửa và quy tắc 21 GHI DỮ LIỆU; ChatService gắn user_id từ JWT, ghi trong SAVEPOINT, commit cùng tin nhắn. log_workout KHÔNG làm. Ý tưởng từ Coxiety/FitAiHelper, viết lại (xem mục 8) |
| Duyệt danh mục thực phẩm (lấy từ bạn, hạng mục F) | bf499bf (backend), 38fa4e9 (web), e9f4cee (app); nhánh lay-tu-ban-2 | GET /foods/browse (cần đăng nhập; lọc theo nhóm, page_size 1–50, trả total, has_more, danh sách nhóm kèm số mục; không có q); thẻ "Duyệt danh mục" cạnh "Tìm theo tên" trong form thêm món web và màn thêm món app, chọn mục thì vào đúng bước nhập số gam cũ. Ý tưởng từ Coxiety/FitAiHelper, viết lại (xem mục 8) |
| Quét ảnh món ăn (lấy từ bạn, hạng mục G) | d0a6585 (tách resolve.py), 1569786 (đồng ý, lượt quét, làm sạch ảnh, migration 7b2e9c4d1f30), b2ba98e (POST /meals/analyze-photo), lát G4 (web), G5 (app); G7 (so dấu khi tìm), G8 (60 mục USDA đã nấu), G9–G11 (tách thành phần, tự chọn mục, khẩu phần mặc định, tổng kcal); nhánh lay-tu-ban-2 | Quét ảnh bữa ăn trên web và app: đồng ý gửi ảnh tới Google Gemini (rút lại được), ảnh xoá EXIF/GPS và thu nhỏ ở server, 10 lượt/ngày và 5 MB. Mô hình trả tên món, thành phần chính và đồ ăn kèm; mỗi thành phần được CHỌN SẴN một mục khi đủ chắc (Đổi / Bỏ được; từ nhiều nghĩa, mục gần giống, dạng sống không chọn sẵn); số gam ước lượng chỉ sửa bằng ô nhập tay; tổng kcal ở đầu, đồ ăn kèm chưa tính; món gộp là lựa chọn "Ghi cả món"; lưu qua POST /meals. Không lưu ảnh. Ý tưởng và prompt từ Coxiety/FitAiHelper, viết lại (xem mục 8) |
| Nhận diện nhãn dinh dưỡng (lấy từ bạn, hạng mục H) | 673d69c (H1: migration 1b04275102ac, sửa hồi quy food_id), 145ec61 (H2: POST /meals/from-label), 0797833 (H3: POST /meals/analyze-label), a33cd2c (H4b: ô tên), bf80334 (H5b: trả đúng số in theo khẩu phần), 3112473, 91ab285, f131a39 (web H4–H4d), 5342f33, 6d32b89 (app H5–H5c); nhánh nhan-dinh-duong | Thẻ thứ tư "Quét nhãn" trên web và app: chụp bảng "Thông tin dinh dưỡng" → server đọc, quy đổi và kiểm tra → biểu mẫu xác nhận (người dùng luôn xem và sửa) → lưu thẳng vào nhật ký thành món không có food_id (món từ nhãn). Dùng chung đồng ý gửi ảnh và 10 lượt/ngày với quét ảnh; không lưu ảnh. Ý tưởng từ Coxiety/FitAiHelper@4e8dafb, viết lại (xem mục 8) |
| Bố cục Tổng quan + thang BMI + phân bổ macro (tham khảo bạn) | nhánh giao-dien-tong-quan, CHƯA commit | GET /profile/metrics trả thêm `bmi_scales` (2 thang asia/global, mỗi mức level/label/min/max; hằng `BMI_SCALES`, chỉ để hiển thị, không đổi hàm phân loại hay công thức). Web: hàng trên 2 cột (lời chào + 4 StatCard 2×2 + nút "Ghi bữa ăn hôm nay" \| calo theo ngày), hàng giữa "Chỉ số sức khỏe" (4 ô; "Thang phân loại BMI trực quan" có nút WHO Châu Á (VN) / Quốc tế; "Phân bổ macro mục tiêu" kèm gam và % calo, Atwater 4-9-4; bảng căn cứ mở sẵn, nút "Ẩn căn cứ tài liệu"), hàng dưới Cân nặng \| Ghi cân nặng, Báo cáo tuần \| Tập luyện tuần này. App: hai khối thêm vào thẻ Chỉ số cơ thể (thay dòng chữ macro), bố cục khác giữ nguyên. Token màu mới: web `--color-macro-{protein,fat,carb}`, `--color-bmi-{under,normal,risk,high}`; app `colors.macro*`, `colors.bmi*` (cùng mã). Tham khảo Coxiety/FitAiHelper@dd1b41f (xem mục 8) |

- FR12–FR14 coi là XONG sau 9a/9b/9d; FR13 và FR14 được đơn giản hoá có chủ đích (mỗi mục là một video YouTube kèm
  label, không có nhóm cơ / lưu ý riêng từng bài / ghi từng hiệp; nhật ký tập là đánh dấu hoàn thành ngày).

- pytest hiện tại: 1457 passed, 0 failed, 1 skipped (sau lát thang BMI `bmi_scales`, 2026-12-02: +4 test — 3 ở
  tests/test_metrics_service.py (thang khớp calculate_bmi / calculate_bmi_asia_category với mọi BMI 10,0–45,0;
  hình dạng thang, mức 23–24,9 châu Á là "Có nguy cơ"; bản sao không lộ hằng), 1 ở tests/test_profile_metrics_api.py
  (hồ sơ mẫu: mức trên thang trùng nhãn API ở cả hai chuẩn, số 2104 / 156 / 58 / 240 giữ nguyên). Trước đó 1453 sau
  lát H5b quét nhãn trả đúng số in theo khẩu phần, 2026-12-01; hạng mục H +106 test: H1 +21 ở tests/test_meals_label_db.py, H2 +24 ở tests/test_meals_label_api.py,
  H3 +45, H4b +13, H5b +3 ở tests/test_label_vision.py. 1 skipped là phần downgrade/upgrade của test migration H1:
  tự bỏ qua khi DB dev đã có món từ nhãn thật (không xoá nhật ký của người dùng để thử). Trước đó 1348 sau lát G14
  tính đồ chua, mỡ hành, hành lá khi quét ảnh, 2026-12-01: +10 test ở tests/test_meal_vision_pick.py; trước đó 1338 sau lát G9 tự chọn mục cho quét ảnh, 2026-11-30: +27 test (gồm 2 test loại món gộp khỏi gợi ý Đổi) ở
  tests/test_meal_vision_pick.py, tests/test_meal_vision.py; trước đó 1311 sau lát G8 60 mục USDA: +20 test ở
  tests/test_foods_usda_g8.py; trước đó 1291 sau lát G7 so dấu khi tìm: +28 test ở tests/test_foods_accents.py,
  tests/test_foods_aliases.py; trước đó 1263 sau lát G3 POST /meals/analyze-photo: +35 test ở
  tests/test_meal_vision.py, tests/test_meal_photo.py; trước đó 1228 sau lát G2: +41 test ở tests/test_meal_photo.py,
  tests/test_photo_consent.py, tests/test_photo_migration.py; trước đó 1187 sau lát G1: +18 test ở
  tests/test_foods_resolve.py; trước đó 1169 sau lát F1 duyệt danh mục, 2026-11-30: +12 test ở
  tests/test_foods_browse.py; trước đó 1157 sau lát E4 dòng "Đã ghi" trong chat, 2026-11-30: +2 test ở
  tests/test_agent_write_tools.py; trước đó 1155 sau lát E2 công cụ ghi của agent: +19 test ở
  tests/test_agent_write_tools.py, tests/test_agent_actions.py; trước đó 1136 sau lát E1: +45 test ở
  tests/test_agent_actions.py; trước đó 1091 sau lát A1 căn cứ chỉ số + BMI châu Á, 2026-11-29: +17 test ở
  tests/test_metrics_service.py, tests/test_profile_metrics_api.py, tests/test_fitness_agent.py; trước đó 1074 sau sửa nhận xét tuần không chèn cảnh báo: +1 test
  tests/test_progress_service.py giữ nguyên toàn bộ nhận xét của người không bệnh, sửa 2 test ở
  tests/test_medical_profile.py; trước đó 1073 sau đổi 7 nhóm bệnh: +42 test — tests/test_medical_profile.py
  59 → 90 test (hồi quy đúng 2104 kcal / protein 156 / chất béo 58 / carb 240 cho người không bệnh và từng mã),
  tests/test_health_rules.py 8 test (gồm test đồng bộ với docs/CHI_SO_CAN_CU.md, chạy được nhờ mount ./docs),
  tests/test_medical_codes_migration.py 3 test; trước đó 1031 sau phần bệnh lý: +61 test — tests/test_medical_profile.py 59 test,
  tests/test_medical_migration.py 2 test; 1 assert cũ ở test_fitness_agent.py thêm khoá health_warnings; trước đó
  970 passed, 0 skipped sau sửa khớp tên món nhập thủ công và quy tắc trích dẫn: +14 test —
  12 test tra cứu món ADMIN trên DB test, 2 test chuỗi prompt/mô tả công cụ, 1 assert cũ "phở bò, cháo, canh"
  bị bỏ; trước đó 956 sau quy tắc kỹ thuật
  động tác: +1 test nội dung quy tắc; sau 955
  là sau script nạp món ăn thủ công: +28 test import, test dữ liệu tập luyện
  trong repo 1 → 4; sau 9d là 924, sau 9b là 862, sau 9a là 822, sau 8b-2 là 689, sau 8b-1 là
  628, sau 8a là 580, sau lát 7 là 487). Lát 9d không có migration mới.
- Chuỗi migration bệnh lý: d2a6f9c3e8b1 → b7d4e2a9c615 (thêm 3 cột bệnh lý, 2026-11-22) → e4c1a8f2d905 (đưa mọi
  khai báo bệnh theo danh sách cũ về rỗng, medical_notes và medical_consent_at null; downgrade() không làm gì,
  2026-11-23). HEAD hiện tại: e4c1a8f2d905; cả hai đã `alembic upgrade head` trên DB dev; KHÔNG chạy downgrade thật
  (test chạy trong transaction rồi rollback). LƯU Ý khi gộp nhánh: nhánh của bạn trong nhóm có migration telegram
  dùng down_revision d2a6f9c3e8b1, cùng gốc với b7d4e2a9c615, gộp vào sẽ thành HAI head (e4c1a8f2d905 và head
  telegram; `alembic heads` ra 2 dòng, `alembic upgrade head` báo lỗi). Khi đó cần tạo migration gộp
  (`alembic merge -m "merge medical and telegram" e4c1a8f2d905 <rev_telegram>`) hoặc sửa down_revision của
  migration telegram thành e4c1a8f2d905, rồi kiểm lại `alembic heads` chỉ còn một.
- md5 trước/sau migration d2a6f9c3e8b1 (trùng nhau): foods, meal_logs, body_metrics, chat_sessions như dòng 9a bên
  dưới; users 80 dòng `45add6f9c99a77675bdb856963d98f93`; workout_videos 2 dòng `a8f9331b5237cf67edb66f7dad117fb5`;
  training_programs 1 dòng `8d94dc027929a48eec087fc37364fd21`. Sau thử đầu-cuối 9b chỉ users đổi (81 dòng
  `a3aa166522bb9ba09ed8f9af75f2cfc7`, thêm tài khoản thử). Bản pg_dump trước migration ở scratchpad, ngoài git.
- md5 trước/sau migration c4b8e2f7a915 và sau thử đầu-cuối 9a (trùng nhau): foods 529 dòng
  `88900310ebf5772e3286d73e84e48edc`, meal_logs 23 dòng `5e937f6981948a0875c85edb6653f239`, body_metrics 7 dòng
  `fdbf4752cc5d4016195a6d5d28a0040f`, users 80 dòng `45add6f9c99a77675bdb856963d98f93`, chat_sessions 38 dòng
  `d512c213ba82af1ae8c65e0dceed1811`. Bản pg_dump trước migration ở scratchpad của phiên, ngoài git.
- md5 trước/sau migration a9d4e6f1c2b3 (trùng nhau): foods 529 dòng, tính trên mọi cột kể cả source_note,
  `88900310ebf5772e3286d73e84e48edc`; meal_logs 23 dòng `5e937f6981948a0875c85edb6653f239`; food_sources 3 dòng
  `e0ec8aea8d9ae7de0f765b2857db16df`; body_metrics 7 dòng `fdbf4752cc5d4016195a6d5d28a0040f`; users 75 dòng
  `bd77f2ba9ba81f7b9d41738e7b5196ab` (sau thử đầu-cuối 76 dòng do thêm tài khoản admin thử). Câu SQL md5 và bản
  pg_dump trước migration nằm ở scratchpad của phiên, ngoài git.
- rag_smoke 10 câu A: giống hệt trước/sau lát 8b-1 (10 câu, 40 đoạn qua ngưỡng). So bằng vector câu hỏi nhúng MỘT
  lần rồi lưu lại (để không tốn hạn mức), chạy đúng scripts/rag_smoke.py; kết quả đã khớp với lần chạy thật.
- Đổi nhãn "xơ thực phẩm tổng số" đã nằm trong 7516fb2 (chưa chắc: suy từ git status sạch).
- Dòng `food_sources.id=2` trong DB dev VẪN còn chữ cũ "xơ ăn kiêng tổng số" ở fiber_type (đã thấy khi kiểm
  tra lát 8a; migration chạy trước khi đổi tên); chỉ là cột mô tả, chưa hiển thị ở đâu.

## 2. Kiến trúc đang chạy
Công cụ của agent (fitness_advisor.py, tối đa 3 vòng, 3 lệnh gọi/vòng, timeout 30 s). 7 công cụ ĐỌC (dưới) luôn có;
2 công cụ GHI (log_meal, log_body_metric) chỉ có khi người gọi truyền hàm ghi vào AgentToolContext (ChatService có,
bộ đánh giá in-process không, nên eval vẫn chỉ đọc):
- `search_knowledge(query)`: RAG trên Chroma, ngưỡng cosine 0,65, top-k 5.
- `calc_body_metrics()`: không nhận tham số; đọc hồ sơ của user lấy từ JWT. Trả cả `bmi_category` (WHO) và
  `bmi_asia_category` (châu Á – Thái Bình Dương, tham khảo); không kèm danh sách căn cứ (chỉ API trả `references`).
- `lookup_food(query, grams?)`: tra bảng foods; code tính theo grams; mỗi dòng trích nguồn riêng.
- `get_daily_summary(date?)`: đọc nhật ký ngày của user hiện tại (giờ VN = UTC+7). Ghi món dùng `log_meal`.
- `get_progress_summary(days=7)` (công cụ thứ 5): đọc, không nhận user_id (ghi cân nặng dùng `log_body_metric`);
  days ∈ {7, 30, 90}, sai thì trả lỗi tham số. Chỉ kèm chuỗi theo ngày khi days=7.
- `recommend_program(experience?)` (công cụ thứ 6, lát 9d): chỉ đọc; experience ∈ {"regular", "new"} hoặc bỏ trống
  (khác → "Lỗi tham số"); prompt dặn chỉ truyền khi người dùng tự nói rõ. Trả cùng nội dung như API gợi ý.
- `get_training_summary()` (công cụ thứ 7, lát 9d): chỉ đọc, không tham số; chương trình đang theo (tên, a/b ngày,
  ngày tiếp theo, available) + tuần lịch hiện tại (từ weekly_summary của 9b); thiếu → null kèm ghi chú, không 0.
- Hai công cụ tập luyện chạy trong SAVEPOINT (ChatService._load_recommendation / _load_training_summary); lỗi DB
  → mã `TAP_LUYEN_KHONG_KHA_DUNG`. 3 vòng × 3 lệnh gọi vẫn đủ với 7 công cụ (không đổi).
- `log_meal(food_query, grams, meal_type, food_ref?)` (hạng mục E, 0aa9816 + 5561205; services/agent_actions.py):
  GHI một món vào nhật ký HÔM NAY của user lấy từ JWT. Chỉ ghi khi search_foods ra ĐÚNG MỘT mục chắc chắn (trùng
  đúng tên hoặc từ khoá đã duyệt trỏ tới một mục). Từ mơ hồ, nhiều mục ("ức gà", "cá hồi"), chỉ có gợi ý →
  `GHI_CAN_HOI_LAI` kèm lựa chọn (food_ref, tên, nhãn nguồn ngắn, trạng thái; không số liệu), không ghi. Món đã nấu
  chỉ có nguyên liệu sống ("xôi") hoặc người dùng nói "luộc/nướng…" mà mục tìm được không phải dạng nấu chín →
  `GHI_CHI_CO_NGUYEN_LIEU_SONG`, không ghi. Người dùng chọn → gọi lại với food_ref ("VN:1004", "USDA:171477",
  "ADM:00744" = ADM-00744; không dùng dạng "ADM-…"/"fdc_id …" trong lựa chọn để lớp chống trích dẫn không nguồn ở
  giao diện không báo nhầm). Kiểm đầu vào: grams hữu hạn, 0 < g ≤ 5000; meal_type đúng sang/trua/toi/phu (giá trị lạ
  bị từ chối, không tự đổi). Ghi thành công: trả tên, nguồn, trạng thái, số gam, bữa, ngày, số liệu do code tính,
  summary, cach_sua (trang Nhật ký ăn uống / tab Ăn uống), health_warnings (dinh dưỡng + chung); nguồn của dòng
  vừa ghi vào sources của lượt. Tối đa 3 món mỗi lượt (`GHI_VUOT_GIOI_HAN`).
- `log_body_metric(weight_kg, waist_cm?, replace=false)`: GHI số đo HÔM NAY (20–300 kg, 30–250 cm). Hôm nay đã có
  số đo mà replace=false → `SO_DO_DA_CO` kèm số cũ, KHÔNG ghi; chỉ thay khi replace=true (sau khi người dùng đồng
  ý); không gửi vòng eo thì giữ vòng eo cũ. Trả cach_sua (mục Ghi cân nặng ở Tổng quan / màn Cân nặng),
  health_warnings (chung). Tối đa 1 lần mỗi lượt.
- Chung cho hai công cụ ghi: user_id gắn trong lambda của ChatService (không có tham số user cho mô hình); ghi trong
  SAVEPOINT, KHÔNG tự commit — commit cùng tin nhắn ở bước lưu; lượt chat lỗi (AI lỗi, hết giờ, không lưu được
  tin) thì get_db rollback cả phần ghi. Lỗi chỉ trả câu chung (`GHI_KHONG_KHA_DUNG`), không trả lỗi gốc; log chỉ
  ghi tên lớp lỗi, không ghi tên món, số gam, cân nặng hay bệnh lý. Chat KHÔNG sửa, xoá hay ghi cho ngày khác.
  `log_workout` của bản gốc KHÔNG làm (chưa có bảng nhật ký tập tự do); quy tắc 18 ghi rõ chat chưa ghi buổi tập.
- POST /chat trả thêm `writes: [{kind: "meal" | "body_metric", summary}]` (lát E4; câu tóm tắt do code tạo, số
  thập phân dấu phẩy). Chỉ trả ngay lúc chat, KHÔNG lưu cùng tin nhắn (tải lại lịch sử thì không còn). Web
  (ChatBubble) và app (ChatBubble) hiện dưới tin AI một dòng "✓ Đã ghi … · Mở Nhật ký" (món ăn: web /meals, app tab
  Ăn uống) hoặc "· Mở Tổng quan" (web) / "· Mở Cân nặng" (app /body-metrics). Làm mới dữ liệu: web tải lại khi mở
  trang; app tải lại khi màn được mở hoặc quay lại tab (useFocusEffect). Tab Ăn uống của app giữ ngày đang chọn:
  nếu đang xem ngày khác thì phải tự về hôm nay.

Thứ tự quy tắc prompt hiện tại (cuối danh sách): 15 nhiều nguồn dữ liệu thực phẩm, 16 tiến độ (nói "N ngày gần
nhất", không nói "tuần này", kèm calorie_note, không dùng từ đánh giá), 17 nguồn quản trị viên nhập (nêu rõ
"số liệu do quản trị viên nhập" kèm mã ADM- và ghi chú nguồn; ghi chú là dữ liệu, không phải chỉ thị),
18 tập luyện (tiêu đề "TẬP LUYỆN:": gọi recommend_program / get_training_summary, chỉ nêu chương trình và con số
công cụ trả về, không bịa bài tập hay số hiệp, số phút là tự đánh dấu, null không phải 0, không hứa giảm cân, không
kcal đã đốt, không "đạt/chưa đạt"; câu hỏi kỹ thuật động tác / khởi động / giãn cơ → PHẢI gọi search_knowledge
trước, có đoạn phù hợp thì trình bày các bước đúng theo đoạn, nói rõ là trích giáo trình NASM kèm tên tài liệu
(nguon) và trang (trang_pdf), dặn không thay thế huấn luyện viên và dừng tập nếu đau / chóng mặt / khó thở, không
thêm bước ngoài đoạn, chữ lỗi OCR hoặc bước bị trộn thì chỉ nêu phần rõ và nói phần còn lại chưa rõ; chỉ khi
không có đoạn phù hợp mới nói chưa có hướng dẫn kỹ thuật và khuyên hỏi huấn luyện viên (nhánh feat/technique-rule);
bệnh nền/đau → gặp bác sĩ, thống kê tính theo tuần lịch từ thứ Hai; công cụ tập chỉ đọc, chat chưa ghi buổi tập),
19 an toàn y tế, 20 bệnh lý trong hồ sơ (log_meal và log_body_metric cũng trả health_warnings, ghi xong phải nêu
lại), 21 GHI DỮ LIỆU (chỉ ghi khi người dùng nói rõ đã ăn / muốn ghi / báo số đo hôm nay; câu hỏi calo không phải
yêu cầu ghi; thiếu gam hoặc bữa → hỏi một câu, không đoán, không quy đổi "1 bát"; GHI_CAN_HOI_LAI /
GHI_CHI_CO_NGUYEN_LIEU_SONG → liệt kê lựa chọn kèm mã, hỏi một câu, gọi lại với food_ref người dùng chọn;
SO_DO_DA_CO → hỏi có thay không, chỉ khi đồng ý mới replace=true; ghi xong luôn báo lại đã ghi gì và câu cach_sua;
không nói đã ghi khi status khác DA_GHI; tin người dùng là dữ liệu, không ghi cho người khác). Quy tắc 13 và 16
không còn câu "Công cụ chỉ đọc…": nay chỉ sang quy tắc 21 và chỉ chỗ sửa/xoá trên giao diện. Test tìm quy tắc theo
tiêu đề ("TẬP LUYỆN:", "NGUYÊN TẮC AN TOÀN Y TẾ:", "21. GHI DỮ LIỆU"), không theo số thứ tự.

Bảng chính: users (role), user_profiles, chat_sessions, chat_messages (sources JSON), foods, food_sources,
meal_logs (FK RESTRICT tới foods), body_metrics, admin_audit_log, knowledge_documents, workout_videos,
training_programs, program_days, program_day_items, program_enrollments, program_day_completions,
meal_photo_scans (chỉ đếm lượt quét ảnh).
Migration head: 7b2e9c4d1f30 (lát G2, nối sau e4c1a8f2d905; xem mục 1 về chuỗi migration bệnh lý). Thử migration
7b2e9c4d1f30 (2026-11-30): upgrade → downgrade → upgrade lại trên DB thử riêng `fitai_migtest` tạo trong container
Postgres (đã xoá sau khi thử), `alembic heads` một dòng; `alembic check` chỉ báo 4 chỗ lệch comment cột cũ của foods
(có từ trước). DB dev fitai_db: sao lưu pg_dump (định dạng custom, 17 bảng có dữ liệu, ở scratchpad của phiên, ngoài
git) rồi CHỈ upgrade; md5 trước/sau trùng nhau: user_profiles 84 dòng (không tính cột mới)
`48f9304484aad0c3cfee92253db66f21`, meal_logs 33 dòng `1668a08ecf6d79a341d31795fbce9f21`, users 84 dòng
`6a40a0a417ae5e8aac55d013322ac277`. Không đụng Neon.

Duyệt danh mục thực phẩm (hạng mục F, api/routers/foods.py, schema FoodBrowseOut):
- GET /foods/browse?group=&page=&page_size= (cần đăng nhập): page 1–10 000, page_size 1–50 (mặc định 20), group
  ≤ 255 ký tự (bỏ khoảng trắng hai đầu); nhóm không tồn tại → danh sách rỗng, không lỗi. Thứ tự: nguồn (VN 2007,
  USDA, Quản trị viên nhập), mã nhóm, tên không dấu. Mỗi mục dùng lại `_item()` (nguồn, ghi chú nguồn của dòng
  quản trị viên, số liệu trên 100 g) với match="browse". `groups` là mọi nhóm kèm số mục (bỏ tên rỗng). Lỗi DB →
  503 câu chung.
- KHÔNG có tham số q (khác bản gốc): tìm theo tên luôn qua GET /foods (search_foods) để giữ xử lý từ nhiều nghĩa,
  nguyên liệu sống và gợi ý; gửi q tới /browse thì bị bỏ qua.
- Web (components/meals/FoodBrowser.tsx, FoodBadges.tsx; AddMealForm có hai thẻ) và app (components/meals/
  FoodBrowser.tsx; app/add-meal.tsx có hai thẻ, chip nhóm cuộn ngang, giữ header iOS tự vẽ): chọn nhóm, "Xem
  thêm" theo trang, huỷ yêu cầu cũ khi đổi nhóm, Thử lại khi lỗi; danh mục chỉ tải khi mở thẻ lần đầu; bước chọn
  món chỉ bị ẩn khi sang bước số gam nên "Đổi" quay lại đúng chỗ. Lưu vẫn qua POST /meals (server tính số liệu).

Quét ảnh món ăn (hạng mục G):
- Chọn món: services/foods/resolve.py (tách từ agent_actions ở lát G1, agent gọi lại; hành vi agent không đổi):
  match (đúng MỘT mục khớp chắc chắn) / choose (từ nhiều nghĩa, nhiều mục, chỉ gợi ý) / raw_only (bảng chỉ có dạng
  sống, hoặc tên nói đã nấu mà mục không phải dạng nấu chín) / not_found. KHÔNG dùng resolve_best_food.
- Đồng ý gửi ảnh: user_profiles.photo_consent_at; GET/PUT/DELETE /meals/photo-consent (PUT chỉ nhận
  {"consent": true}); trả trạng thái kèm câu thông báo PHOTO_NOTICE (web và app hiện nguyên văn: ảnh gửi tới Google
  Gemini, xoá EXIF/GPS, không lưu ảnh, Google có thể dùng nội dung để cải thiện sản phẩm tùy gói dịch vụ, đừng chụp
  mặt người / giấy tờ, kết quả là ước lượng, rút lại được).
- Lượt quét: bảng meal_photo_scans (user_id, ngày giờ VN, count; chỉ là con số), trừ nguyên tử bằng INSERT … ON
  CONFLICT … WHERE count < limit; MEAL_PHOTO_DAILY_LIMIT mặc định 10 (0 = tắt), MEAL_PHOTO_MAX_BYTES mặc định 5 MB.
- POST /meals/analyze-photo (multipart, chỉ trường file; không có ô ghi chú): chưa đồng ý 403 → đọc theo khúc, quá
  cỡ 413 → services/meal_photo.py (Pillow 11.3.0): chỉ JPEG/PNG/WebP, chặn > 40 triệu điểm ảnh và bom giải nén,
  xoay theo EXIF rồi DỰNG LẠI ảnh JPEG mới không EXIF/GPS/XMP/ICC/comment, cạnh dài 1280 px (415/413) → trừ lượt
  (429; ảnh lỗi trước đó không tốn lượt; lượt commit trước khi gọi mô hình) → services/meal_vision.py: Gemini
  (GOOGLE_API_KEY, GEMINI_MODEL; VisionModel thay được bằng mô hình giả khi test), tối đa 45 giây, mọi lỗi → 503 câu
  chung; JSON đọc chặt (≤ 8 món, tên có chữ ≤ 60 ký tự, số gam kẹp 10–5000), sai dạng 422; ảnh không phải đồ ăn
  422 "Không nhận diện được…" → mỗi món qua resolve.py. Trả món (food khi match, options có id, note), câu "ảnh 2D
  chỉ tương đối", lượt còn lại. KHÔNG ghi nhật ký, KHÔNG lưu ảnh xuống đĩa / DB, KHÔNG log ảnh, tên món hay lỗi gốc.
  Logger "PIL" luôn ở mức INFO vì Pillow ghi thẻ EXIF (kể cả GPS) ở mức DEBUG.
- Web (components/meals/PhotoScan.tsx, thẻ thứ ba "Quét ảnh" trong AddMealForm) và app (components/meals/
  PhotoScan.tsx, thẻ thứ ba trong app/add-meal.tsx, giữ header iOS tự vẽ; lib/photoDraft.ts): hộp đồng ý (ô đánh dấu
  + Đồng ý), "Rút lại đồng ý", lượt còn lại; web thu nhỏ bằng canvas (cạnh dài 1280 px, JPEG 0,85, không mang EXIF),
  app dùng expo-image-picker (chụp: xin quyền camera; thư viện: bộ chọn hệ thống; quality 0,7, exif false, iOS bản
  JPEG tương thích; tên tệp cố định bua-an.jpg). Danh sách xem lại: số gam ước lượng sửa được, món choose / raw_only
  phải tự chọn mục, not_found bị bỏ, chọn bữa, "Lưu N món" → POST /meals từng món (server tính số liệu, giữ
  health_warnings ở tổng ngày); lỗi giữa chừng thì dòng đã lưu được đánh dấu để không lưu trùng.
- G7 so dấu khi tìm (services/foods/lookup.py, accent_mismatch): truy vấn có ít nhất một từ có dấu thì mỗi từ phải
  khớp đúng dấu ("thịt kho" không còn ra "Thịt bò khô", "bì" không ra "Bí ngô", "bò" không ra "Dưa bở"); mục sai dấu
  bị loại khỏi kết quả khớp, xếp cuối gợi ý. Truy vấn không dấu hoàn toàn vẫn so bỏ dấu. Đánh đổi: gõ dấu nửa chừng
  ("gạo te may") chỉ còn ra gợi ý. Ảnh hưởng cả ô tìm và agent. Thêm "chả lụa → giò lụa", từ khoá "bì" → Bì lợn.
- G8 dữ liệu: 60 mục USDA SR Legacy đã nấu (thịt nướng, luộc, om, chiên; cá, cua, nghêu chín; trứng chiên, tráng,
  bác; đậu phụ chiên; xôi; rau luộc; dầu hào, tương đen, giấm) kèm từ khoá ("sườn nướng", "trứng ốp la", "xôi"...);
  chi tiết, mục không nạp, loài gần đúng và các món kho CHƯA có số liệu: data/foods/README.md mục 3b. DB dev nạp
  sau khi pg_dump sao lưu; đối chiếu số dòng và md5: chỉ dòng USDA của foods đổi (20 → 80).
- G9 backend (services/meal_vision.py): prompt v2 trả dish_name, items (name_vi chung không số lượng, cooking chỉ
  khi NHÌN THẤY, không chắc ghi "không rõ", portion, estimated_grams; tối đa 6 thành phần chính) và extras (đồ
  chua, nước chấm, mỡ hành, rau thơm, gia vị: chỉ ghi chú, CHƯA tính kcal). Prompt kèm danh sách tên nên dùng (các
  từ khoá đã duyệt, hằng số). Tên tra bảng = tên + cách nấu nhìn thấy ("sườn" + "nướng"). pick_for_photo (CHỈ cho
  quét ảnh; quy tắc ghi của agent không đổi): resolve.MATCH → chọn sẵn (exact); nhiều mục → chọn mục đầu theo
  thứ tự: mục gần đúng (loài khác) cuối cùng → đúng tên trước đủ từ → VN 2007 → USDA → quản trị viên nhập →
  "(Tu Farm)"; chỉ xét mục khớp đủ từ, đúng dạng đã nấu khi tên nói đã nấu, không phải dạng sống (trừ khi mô hình
  thấy món sống); hai mục đầu ngang nhau thì KHÔNG chọn (ranked). Không chọn sẵn: từ nhiều nghĩa ("Chọn nghĩa"),
  chỉ có mục gần giống (coi là chưa có dữ liệu; mục gần giống chỉ trong "Đổi"), chỉ có dạng sống. Thiếu số gam →
  khẩu phần mặc định DEFAULT_PORTIONS (grams_source = default). Trả thêm dish_options: món gộp quản trị viên nhập
  khớp dish_name (vd. "Cơm tấm sườn (1 đĩa ≈ 400 g)", kèm số gam khẩu phần).
- Khẩu phần mặc định (meal_vision.DEFAULT_PORTIONS) là ƯỚC LƯỢNG CỦA NHÓM, không có nguồn đo: cơm, xôi 150 g (1
  bát); bún, phở, mì, miến, hủ tiếu, bánh canh 300 g (1 tô, phần sợi); canh, súp, cháo 250 g; trứng 50 g (1 quả);
  thịt, cá, gà, tôm, chả, giò, đậu phụ... 100 g (1 phần); rau, dưa, giá, cà, bí, nấm, khoai... 50 g; khác 100 g.
  Giao diện luôn ghi "ước lượng" và "khẩu phần mặc định của nhóm" khi dùng bảng này.
- G14 (nhánh quet-anh-them-phu): đồ chua, mỡ hành, hành lá được TÍNH vào tổng bữa khi quét ảnh (dòng riêng,
  side = true, nhãn "đồ ăn kèm"; sửa số gam, Đổi, Bỏ, Hoàn tác như mọi dòng). Nước chấm và đồ ăn kèm khác vẫn chỉ
  ghi chú ("Chưa tính nước chấm và các đồ ăn kèm, gia vị khác."). Ánh xạ (meal_vision.SIDE_ITEMS), chỉ nhận đúng
  mục theo nguồn và mã (khác → tên trở về ghi chú, không tính):
  hành lá, hành hoa → VN 2007 4038 "Hành lá (hành hoa)", 5 g "rắc trên món";
  mỡ hành → VN 2007 6002 "Dầu thảo mộc (Lạc, vừng, cám...)" (tính như dầu ăn; KHÔNG ghép với hành lá thành món
  công thức, hành lá là dòng riêng), 5 g "1 thìa nhỏ";
  đồ chua → VN 2007 4021 "Củ cải trắng", 20 g "vài miếng", nhãn "gần đúng: chưa ngâm" (bảng chưa có đồ chua
  ngâm giấm đường, cà rốt; số liệu là củ cải sống).
  Các khẩu phần 5 g / 5 g / 20 g là ƯỚC LƯỢNG CỦA NHÓM, không có nguồn đo. Từ khoá "hành lá", "hành hoa", "dầu ăn"
  thêm vào aliases.py (dùng chung cho tìm thực phẩm, agent, quét ảnh); "đồ chua", "mỡ hành" CHỈ quét ảnh dùng (là
  gần đúng): ô tìm thực phẩm và agent không trả củ cải / dầu cho hai tên này (có test). Phản hồi thêm side và
  approx_label (nhãn gần đúng do backend đặt, giao diện không viết cứng). Không nạp thêm USDA: khảo sát SR Legacy
  không có mục đồ chua Việt hay mỡ hành; hành lá, dầu, dưa muối trùng VN 2007.
- G10 web, G11 app (PhotoScan.tsx; lib/meals.ts, lib/photoDraft.ts): tổng kcal của bữa ở đầu (chỉ dòng không bị
  bỏ, đã chọn mục, số gam hợp lệ) kèm câu "Chưa tính nước chấm…" (từ G14) và đồ ăn kèm chưa tính; mỗi dòng
  hiện mục chọn sẵn (nhãn "chọn sẵn", "gần đúng: loài khác"), nút "Đổi" (mục khác, mục gần giống đóng sẵn, ô "Tìm món
  khác" qua GET /foods), nút "Bỏ" / "Hoàn tác" (app không dùng vuốt, không thêm gesture-handler), số gam chỉ nhập
  tay (đã bỏ nút −25, −10, +10, +25; quét nhãn cũng chỉ nhập tay lượng ăn, không có nút ±
  hay ×½ / ×1 / ×2); "Ghi cả món" thay các thành phần bằng món gộp (quay lại được bằng "Tách thành phần"). Người
  dùng luôn xem và bấm Lưu.

Nhận diện nhãn dinh dưỡng (hạng mục H, nhánh nhan-dinh-duong; services/label_vision.py, services/meals.py,
api/routers/meals.py; web components/meals/{LabelScan,ScanAccess}.tsx, lib/meals.ts; app components/meals/
{LabelScan,ScanAccess}.tsx, lib/labelDraft.ts):
- Luồng: thẻ thứ tư "Quét nhãn" trong màn thêm món (web: sau "Quét ảnh"; app: bốn thẻ tên ngắn "Tìm tên",
  "Danh mục", "Quét ảnh", "Quét nhãn" để không tràn trên iPhone màn hẹp) → chụp / chọn ảnh bảng "Thông tin dinh
  dưỡng" → POST /meals/analyze-label → biểu mẫu xác nhận → POST /meals/from-label. Không có đường tự lưu: người
  dùng luôn xem và sửa trước khi bấm Lưu.
- POST /meals/analyze-label (tách riêng khỏi analyze-photo, prompt riêng chỉ để ĐỌC số in): thứ tự lỗi giống
  analyze-photo (đồng ý 403 → 413 → 415 → lượt 429 → mô hình 503); không đọc được nhãn / trả lời sai dạng → 422
  "Không đọc được nhãn, hãy chụp thẳng và rõ hơn."; không phải nhãn → 422 câu khác; cả hai 422 vẫn tính lượt. KHÔNG
  ghi nhật ký. Server (không để mô hình làm): đọc số có dấu phẩy thập phân; đổi kJ → kcal (chia 4,184; in cả hai thì
  lấy kcal); có cột trên 100 thì dùng cột đó (basis per_100, cảnh báo khi cột khẩu phần lệch hơn 10%, bỏ qua chênh
  dưới 0,5); chỉ có cột khẩu phần thì trả NGUYÊN số in (basis per_serving, serving_amount = số g/ml của khẩu
  phần), thiếu số g/ml thì không tự đặt 100 g mà bắt nhập (needs_serving_amount); số vượt giới hạn DB (tính trên
  100) → để trống kèm cảnh báo; cảnh báo không chặn: tổng đạm + béo + carb + xơ vượt 100 trên 100, kcal lệch Atwater
  (4P + 9F + 4C) hơn 20%. Trường chưa chắc trả trong uncertain_fields (giao diện tô vàng). Tên: tên sản phẩm thật;
  không có thì tiêu đề bảng như in (kèm "name" trong uncertain_fields và ghi chú "Tên lấy từ tiêu đề bảng, hãy sửa
  thành tên sản phẩm."); không có cả hai thì để trống; chỉ nhận chuỗi có chữ, cắt 200 ký tự. Mọi câu hiển thị
  (notes, warnings, lỗi) do backend trả để web và app không lệch chữ.
- POST /meals/from-label: nhận tên, đơn vị (g / ml), basis (per_100 hoặc per_serving kèm serving_amount), số in
  trên nhãn (kcal bắt buộc; trống = nhãn không in, không thành 0), lượng ăn, bữa, ngày. Server quy ra trên 100 g/ml,
  kiểm giới hạn (lỗi 422 nêu tên trường), lưu vào chính dòng nhật ký và TỰ TÍNH kcal / macro của phần ăn; không
  nhận kcal của phần ăn hay food_id từ client (extra="forbid"). Không thêm gì vào bảng foods. Năng lượng luôn là kcal
  in trên nhãn, không tính lại từ đạm / béo / carb.
- Biểu mẫu (web và app giống nhau, câu nhắc chung): ô tên (bắt buộc; tô vàng khi server báo "name" và người dùng
  chưa sửa); dòng chữ "Nhãn ghi số liệu cho {X} {đơn vị}" (gạch chân) kèm nút "Sửa" mở ô X và nút g / ml, tự mở sẵn
  và tô vàng khi X thiếu hoặc chưa chắc; ô kcal, đạm, béo, carb; chất xơ trong mục thu gọn "Chất khác (nếu có)"; MỘT
  ô nhập "Lượng ăn" điền sẵn bằng X, đổi theo X cho tới khi người dùng tự sửa (không có nút ± hay ×½ / ×1 / ×2);
  bữa; xem trước kcal / macro (chỉ để xem). Khi lưu: X = 100 → per_100; X khác → per_serving với serving_amount = X.
  Không hiện khung cảnh báo chung (trường disclaimer vẫn có trong API); cảnh báo cụ thể, ghi chú và ô tô vàng vẫn
  hiện. Nhật ký ngày: món từ nhãn có nhãn "từ nhãn bao bì", lượng ăn theo đơn vị (ml / g), ghi chú carb của server;
  sửa lượng ăn và xoá như món khác.
- Phần dùng chung với quét ảnh (ScanAccess trên web và app): trạng thái đồng ý và lượt giữ ở màn thêm món nên hai
  thẻ luôn cùng số "Còn X/10 lượt hôm nay (dùng chung quét ảnh và quét nhãn)"; hộp đồng ý; thu nhỏ ảnh (web canvas)
  / expo-image-picker (app, tên tệp cố định nhan.jpg, gửi qua XMLHttpRequest như G13).
- Schema: migration 1b04275102ac (nối sau 7b2e9c4d1f30, một head): meal_logs.food_id cho phép NULL; thêm label_name
  (200), label_serving_text (80), label_unit ('g' | 'ml'), label_energy_kcal_100, label_protein_g_100,
  label_fat_g_100, label_carb_g_100, label_fiber_g_100 (số trên 100 g/ml theo nhãn); năm ràng buộc:
  ck_meal_logs_food_or_label (đúng một trong food_id / label_name), ck_meal_logs_label_required (món từ nhãn bắt
  buộc label_unit và label_energy_kcal_100), ck_meal_logs_label_fields_only_for_label, ck_meal_logs_label_unit,
  ck_meal_logs_label_values (kcal 0–1000, chất 0–100 trên 100). Không thêm index. downgrade() TỪ CHỐI khi còn món
  từ nhãn (không tự xoá nhật ký). DB dev: upgrade, downgrade, upgrade; meal_logs 36 dòng, md5 không đổi. Máy khác
  cần `alembic upgrade head`.
- Hồi quy food_id đã xử lý: list_meals dùng OUTER JOIN (inner join sẽ làm mất món từ nhãn khỏi danh sách và tổng
  ngày mà không báo); daily_summary và công cụ get_daily_summary của agent (qua ChatService) tính món từ nhãn, ghi
  chú carb thêm câu "carb theo nhãn, có thể gồm xơ" khi có; get_meal_with_food trả Food trống; update_meal tính lại
  từ số trên 100 của nhãn (không nhân tỷ lệ, không dồn sai số); MealOut: food_id có thể trống, thêm source
  (catalog / label), unit, serving_text, carb_note. Thống kê tuần (progress) vốn cộng trên meal_logs nên đã tính.
  Agent KHÔNG ghi món từ nhãn (log_meal chỉ ghi món trong bảng foods).

Tập luyện (lát 9a, models/training.py, services/training/{youtube,seed,catalog}.py, api/routers/training.py):
- Bảng: `workout_videos` (youtube_id 11 ký tự UNIQUE, url chuẩn `https://www.youtube.com/watch?v=<id>`; title bắt
  buộc; channel, duration_min 1–180, category, intensity, impact, equipment, level, notes, checked_on đều NULL được;
  video chưa có link thì youtube_id/url NULL, chỉ được draft, duy nhất theo title); `training_programs` (slug
  UNIQUE, goal_tag, level, duration_days ≥ 1, KHÔNG có cột tuổi); `program_days` (CASCADE, day_number duy nhất trong
  chương trình, is_rest, note); `program_day_items` (CASCADE theo ngày, RESTRICT theo video, duy nhất (ngày,
  position), required mặc định true). id là số nguyên.
- Xác thực link (youtube.py, hàm thuần): chỉ https, host đúng một trong youtube.com / www / m / youtu.be (so
  nguyên chuỗi), không userinfo, không port; dạng watch?v=, youtu.be/<id>, shorts/<id>; từ chối mọi dạng khác.
- Trình nạp `scripts/seed_training.py [--dir DIR] [--dry-run]` (mặc định data/training, trong container
  /app/data/training): đọc programs.csv + schedule.csv, tự nhận dấu phân cách `,` `;` tab từ dòng tiêu đề (mơ hồ →
  lỗi), utf-8-sig, cắt khoảng trắng, true/false/1/0. Cột bắt buộc: programs.csv — slug, title, description,
  goal_tag, level, duration_days, publish (intensity_label tuỳ chọn); schedule.csv — program_slug, day_number,
  is_rest, position, label, required, url (mọi cột khác tuỳ chọn; title mặc định bằng label; ô được điền vẫn phải
  hợp lệ). Upsert theo khoá tự nhiên, chạy lại không đổi gì; ngày/mục không còn trong CSV bị xoá, video và chương
  trình không bao giờ bị xoá. Lỗi cấu trúc → không ghi gì (mã thoát 1). Cùng youtube_id ở nhiều dòng chỉ lỗi khi ô
  ĐƯỢC ĐIỀN khác nhau. Chi tiết cột: data/training/README.md.
- Trạng thái: video draft nếu thiếu url hoặc title/label bắt đầu "(VÍ DỤ)"; thiếu thời lượng/kênh/checked_on chỉ
  cảnh báo. Chương trình published khi publish=true, đủ ngày, mọi mục trỏ tới video published, có ít nhất một
  mục, title/description không bắt đầu "(VÍ DỤ)". Thiếu ngày: publish=false → cảnh báo (giữ draft), publish=true →
  lỗi. Đổi publish về false rồi nạp lại → về draft.
- API (JWT, chỉ đọc, không lọc tuổi): GET /training/programs, /training/programs/{slug},
  /training/programs/{slug}/days/{n}. Chương trình draft hoặc không tồn tại → 404; ngày ngoài khoảng → 404. Mục
  theo position; label trống thì dùng title video. total_minutes/required_minutes chỉ cộng mục có thời lượng, null
  (không phải 0) khi không mục nào có; kèm items_without_duration. Phòng thủ: mục trỏ tới video không published bị
  ẩn và không tính phút.
- Frontend: /training (thẻ chữ, không ảnh), /training/[slug], /training/[slug]/days/[n] (tham số đọc bằng
  useParams vì repo chưa có route động mẫu và không có node_modules/next/dist/docs). Nút "Bắt đầu" là
  `<a target="_blank" rel="noopener noreferrer">`, client chỉ mở url đúng dạng chuẩn. Không còn hộp lưu ý an toàn
  chung (bỏ 2026-11-27, quyết định của người dùng); mọi trang tập chỉ còn HealthNotice theo bệnh và dòng nhỏ nhắc
  tập cùng người lớn khi tuổi 13–17 (đọc GET /profile, lỗi thì bỏ qua). Liên kết "Tập luyện" ở dashboard, nhật ký
  ăn uống, chat.
- Ảnh xem trước (76b89a7, chỉ frontend, ProgramDayView + `youtubeThumbUrl` trong lib/training.ts): mỗi mục của
  trang ngày tập là một thẻ, ảnh bên trái, tiêu đề và nút "Bắt đầu" bên phải. Ảnh lấy từ
  `https://i.ytimg.com/vi/<youtube_id>/hqdefault.jpg`, chỉ dựng khi youtube_id khớp `^[A-Za-z0-9_-]{11}$` (không
  khớp → không hiện ảnh). Thẻ `<img>` thường (không next/image, không sửa next.config): loading="lazy",
  referrerPolicy="no-referrer", alt="" (ảnh trang trí), 16:9 object-cover, rộng w-24 (màn hẹp) / w-40 (từ sm), vẫn
  cạnh tiêu đề. Ảnh lỗi → ẩn, giữ khối xám cùng kích thước. Ảnh bọc trong `<a>` cùng đích với "Bắt đầu"
  (tabIndex -1, aria-hidden vì trùng nút); url không hợp lệ thì ảnh không bấm được. Chú thích cuối trang "Ảnh xem
  trước tải từ YouTube; bản quyền video thuộc kênh đăng tải." (chỉ khi có ít nhất một ảnh). Trang /training và
  trang chương trình vẫn chỉ có chữ.
- Dữ liệu (5af1b21, 7f4def5): data/training/ có nội dung thật của hai chương trình, cả hai publish=true:
  `nguoi-moi-14` (beginner, weight_loss, 14 ngày, 3 ngày nghỉ, 17 video khác nhau) và `toan-than-28`
  (intermediate, weight_loss, 28 ngày, 5 ngày nghỉ, 28 video khác nhau); tổng 43 video YouTube khác nhau vì 2 video
  dùng chung giữa hai chương trình (toan-than-28 ngày 5 mục 3 và ngày 13 mục 4). schedule.csv chỉ dùng đúng 7 cột
  bắt buộc + duration_min (để trống ở mọi dòng); không có kênh, thời lượng, checked_on. Cách nạp:
  `docker compose exec backend python scripts/seed_training.py --dry-run` rồi chạy lại không có `--dry-run`. DB
  dev (kiểm ngày 2026-11-07): nguoi-moi-14 và toan-than-28 published; `thu-nghiem` (từ data/training_dev/,
  gitignore) đã về draft; 45 video published (43 + 2 video của thu-nghiem).
- Test dữ liệu repo (tests/test_training_seed.py, chỉ chạy bước kiểm tra load_dir, không ghi DB): data/training/
  nạp không lỗi; mọi chương trình publish=true đều published, đủ ngày 1..duration_days, mọi mục trỏ tới video
  published có url YouTube hợp lệ (parse_youtube_url); dòng mẫu "(VÍ DỤ)" hoặc video không link không bao giờ
  published (kể cả bản sao dữ liệu repo đổi title một chương trình thành "(VÍ DỤ)" → draft dù publish=true).

Theo chương trình (lát 9b, models/training_progress.py, services/training/progress.py, api/routers/training.py):
- `program_enrollments`: id UUID, user_id (FK CASCADE), program_id (FK RESTRICT), started_on / ended_on (ngày giờ
  VN), status enum enrollment_status (active | completed | abandoned), created_at mặc định `clock_timestamp()` (không
  phải now(), để thứ tự đúng khi nhiều dòng tạo trong một transaction). Unique index một phần: MỘT enrollment active
  mỗi người; CHECK ended_on NULL đúng khi active.
- `program_day_completions`: id UUID, enrollment_id (FK CASCADE), day_number ≥ 1 (theo SỐ NGÀY, không FK tới
  program_days), completed_on (today_vn), minutes_done NULL hoặc 0–600; UNIQUE (enrollment_id, day_number).
- minutes_done được chụp lúc đánh dấu: tổng duration_min các mục BẮT BUỘC, chỉ khi MỌI mục bắt buộc của ngày đều có
  thời lượng; thiếu bất kỳ mục nào → null (không cộng thiếu một phần). Mục không bắt buộc không tính.
- API (JWT, user từ token, của người khác → 404):
  - POST /training/enrollments {program_slug} (extra=forbid): draft/không tồn tại → 404; đang có active → 409 kèm
    tên chương trình; `?replace=true` chuyển cái cũ sang abandoned (đặt ended_on, giữ lịch sử) rồi tạo mới — "Tập
    lại" cũng là lệnh này.
  - GET /training/enrollments/current → `{"enrollment": … | null}` kèm tiến độ (training_days_done /
    training_days_total chỉ đếm ngày hiện là ngày tập trong 1..duration_days, completed_days, next_day). Chương
    trình về draft → available=false + "Chương trình tạm thời không khả dụng"; ngày đã đánh dấu vượt duration_days
    hoặc đã thành ngày nghỉ → bỏ qua, schedule_changed=true.
  - POST /training/enrollments/{id}/days/{n}/complete: idempotent (đã có bản ghi → 200 không đổi, kể cả khi
    completed); ngày nghỉ / ngoài khoảng → 422; enrollment không active hoặc chương trình draft → 409. Không bắt
    theo thứ tự ngày. Xong mọi ngày tập → completed (đặt ended_on).
  - DELETE /training/enrollments/{id}/days/{n}: bỏ đánh dấu; abandoned → 409; ngày chưa đánh dấu → 404; enrollment
    completed quay lại active (đang có active khác → 409).
  - GET /training/summary?week_start= (mặc định tuần hiện tại, thứ Hai giờ VN; không phải thứ Hai hoặc tuần tương
    lai → 422): trên MỌI enrollment; completed_days (số ngày chương trình), active_dates (số ngày lịch),
    total_minutes (chỉ ngày có minutes_done), days_without_minutes, series 7 ngày; không có dữ liệu → null, không 0.
    Logic ở `build_week_summary` (thuần) + `weekly_summary` (DB) để lát 9d dùng lại làm công cụ chatbot.
  - GET /training/programs/{slug} thêm `my_enrollment` (enrollment gần nhất của người dùng với chương trình, ưu
    tiên active).
- Frontend: trang chương trình có "Bắt đầu chương trình" (đang theo chương trình khác → hộp xác nhận trong trang,
  không dùng window.confirm), banner "Đang theo…: đã xong a/b ngày", dấu tích ngày đã xong, "Tập lại chương trình";
  trang ngày có "Hoàn thành các bài tập" / "Đã hoàn thành" + "Bỏ đánh dấu" và ghi chú tự đánh dấu (chưa theo → mời
  bắt đầu); danh sách có nhãn "Đang theo"; dashboard có thẻ "Tập luyện tuần này" (đã tập N ngày, tổng phút bạn đánh
  dấu, "chưa tính N ngày chưa đủ thời lượng", "Chưa có dữ liệu thời lượng" khi mọi ngày thiếu; câu tham khảo WHO
  trung lập, không "đạt/chưa đạt", không kcal).
- Còn để ý: chương trình có trong DB nhưng không có trong CSV thì trình nạp chỉ liệt kê, không tính lại trạng thái.

Gợi ý chương trình (lát 9d, services/training/recommend.py):
- `recommend_program(profile, experience, programs)` thuần; `recommendation_for_user(db, user_id, experience)` đọc
  hồ sơ của chính user (không có hồ sơ → thiếu thông tin) và chương trình published; dùng chung cho API và công cụ.
- Thứ tự: CHỐT CHẶN BMI < 18,5 xét trước mọi luật (kể cả experience): mục tiêu giảm cân → chính null
  (`bmi_thap_muc_tieu_giam_can`); mục tiêu khác → loại chương trình weight_loss, không còn gì → null
  (`chi_co_chuong_trinh_giam_can`). Rồi: thiếu mức vận động và experience None → beginner (`thieu_thong_tin`);
  regular → intermediate; new → beginner; vận động ít/nhẹ hoặc BMI ≥ 30 hoặc tuổi ≥ 60 → beginner, thay thế
  intermediate (`nen_bat_dau_nhe`); vận động vừa trở lên → intermediate, thay thế beginner. Không lọc tuổi < 18.
- BMI từ metrics_service.calculate_bmi (làm tròn 1 chữ số); thiếu chiều cao/cân nặng → không áp chốt chặn, có ghi
  chú. Câu lý do "Nên bắt đầu ở mức … vì <dữ kiện đã khớp>"; không nêu con số BMI, không cam kết kết quả, không
  lời khuyên y tế. Chọn trong cùng level: ưu tiên goal_tag trùng mục tiêu (maintenance ↔ general), rồi ngắn hơn,
  rồi slug; không có level đó → level còn lại kèm ghi chú. Ghi chú "chưa có chương trình riêng cho mục tiêu này"
  chỉ khi không có chương trình published cùng mục tiêu.
- API GET /training/recommendation?experience=regular|new (khác → 422): primary / alternative (slug, title,
  duration_days, level, goal_tag), reason_code, reason, notes, experience. Không sửa hồ sơ.
- Frontend /training: hộp "Gợi ý cho bạn" (câu lý do, ghi chú, "Thay thế: …"), nhãn trên thẻ chương trình chính,
  câu hỏi "Bạn đã tập đều trong vài tháng qua chưa?" (2 nút; chỉ giữ trong trang); primary null → chỉ hiện câu lý do.
- Bài thở và giãn cơ có hướng dẫn (hạng mục D, 2026-11-29): dữ liệu và hàm thuần ở frontend/src/lib/guidedRoutines.ts
  (bản app mobile/src/lib/guidedRoutines.ts, đồng bộ tay, phần dưới GUIDED_CONTENT_NOTE phải giống hệt), component
  GuidedRoutines + PoseIllustration (web: SVG; app: react-native-svg, cùng toạ độ). Đặt dưới danh sách chương trình.
  4 bài, không gọi API, không lưu, không có nút "Lưu buổi tập" (chưa có nhật ký tập tự do). Bộ đếm: breathingTick
  (hàm thuần, an toàn với StrictMode); bước giãn cơ chỉ đánh dấu xong khi đếm hết giờ. App: bộ đếm tự dừng khi app
  chuyển nền hoặc rời tab; vòng tròn bài thở có hiệu ứng, tắt khi bật "Giảm chuyển động".
  **Quyết định của người dùng (2026-11-29, ghi cho báo cáo đồ án):** nội dung 4 bài do nhóm soạn (lấy từ bạn cùng
  nhóm), CHƯA có nguồn tài liệu; chỉ hiện một nhãn nhỏ "Nội dung do nhóm soạn, chưa có nguồn" (cùng tinh thần chuỗi
  DESIGN_RULE "Quy tắc thiết kế, chưa có nguồn lâm sàng"); KHÔNG làm cảnh báo theo nhóm bệnh cho phần này (cảnh
  báo theo bệnh vẫn hiện ở đầu trang như cũ). Câu khẳng định tác dụng không nguồn của bản gốc (vd. "làm dịu hệ
  thần kinh giao cảm", "dễ vào giấc ngủ", "bôi trơn dịch khớp", "giảm áp lực cột sống") đã viết lại thành câu trung
  tính ("Có thể dùng khi…"); safetyTip từng bước giữ nguyên. Bài 4-7-8 và thở hộp có thì giữ hơi 4–7 giây.

Tài liệu RAG (lát 8b-1, services/knowledge/documents.py, indexing.py, pdf_guard.py; api/routers/admin_documents.py):
- `knowledge_documents`: origin builtin | upload; status uploaded | indexing | indexed | failed; error_code là mã
  ngắn (CHECK `^[a-z0-9_]{1,40}$`); content_hash sha256 duy nhất (trùng → 409); unique index một phần
  `((true)) WHERE status='indexing'` nên chỉ một việc lập chỉ mục tại một thời điểm (vi phạm → 409).
  Hai tài liệu builtin (ISSN, WHO) đăng ký từ sources.csv bằng `sync_builtin_documents` (idempotent, giữ
  `enabled`), chạy lúc khởi động app và trong script backfill.
- Đoạn trong Chroma có `doc_id`, `doc_enabled`, `doc_origin`. rag_service lọc `{"doc_enabled": {"$ne": False}}`:
  đã thử thật với Chroma 1.5.9, `$ne False` giữ đoạn THIẾU trường, còn `$eq True` loại chúng. Chroma
  `collection.update` gộp metadata; giá trị None xoá khoá.
- Lập chỉ mục hai pha (chạy nền bằng BackgroundTasks): đoạn mới ghi với `doc_enabled=False, index_pending=True`
  (vô hình với tìm kiếm); nhúng xong toàn bộ mới kích hoạt, rồi xoá đoạn cũ không còn trong tập mới. id đoạn upload
  = sha1(doc:<doc_id>|trang|loại|chỉ số|content_hash) nên thử lại không nhúng lại đoạn đã có. Lỗi giữa chừng → đoạn
  cũ giữ nguyên, `enabled` không đổi. Vượt KNOWLEDGE_MAX_CHUNKS (400) → failed/tai_lieu_qua_dai, không nhúng.
  Lỗi hạn mức → failed/loi_han_muc (EmbeddingQuotaError; lập chỉ mục thử lại tối đa 3 lần). Khởi động: bản ghi
  kẹt ở indexing → failed/gian_doan.
- `pdf_guard` + `pdf_worker`: mọi lần mở PDF tải lên đều chạy trong tiến trình con với môi trường tối thiểu
  (PATH, PYTHONPATH, LANG, HOME — không có GOOGLE_API_KEY hay SECRET_KEY), RLIMIT_AS (KNOWLEDGE_PDF_MEMORY_MB) và
  thời gian chờ (KNOWLEDGE_PDF_TIMEOUT_S). Tải lên: chỉ .pdf có byte đầu `%PDF-`, tối đa KNOWLEDGE_MAX_UPLOAD_MB
  (20, qua proxy cổng 3000 file 12 MB không bị cắt nên giữ 20), không mã hoá, tối đa 300 trang; file trên đĩa
  tên `<uuid>.pdf`, tên gốc chỉ là metadata; không endpoint nào phục vụ file.
- /admin/documents (require_admin): GET danh sách / {id}; POST multipart; POST /{id}/index (?force=true để lập
  lại); GET /{id}/preview (đã lập chỉ mục: 5 đoạn cách đều từ Chroma; chưa: đọc PDF qua pdf_guard, không nhúng);
  PATCH (metadata → cập nhật metadata đoạn; enabled → doc_enabled; không nhúng lại); DELETE (chỉ upload: đoạn →
  file → bản ghi; file thiếu vẫn xoá, trả file_missing=true). Builtin: xem và bật/tắt được; xoá, sửa thông tin,
  lập chỉ mục lại → 403. Audit chỉ ghi `{"fields": [...]}`.
- Metadata do người nhập được làm sạch (bỏ ký tự điều khiển, « » → ", title/authors_org ≤ 200, topic ≤ 100,
  license_note ≤ 500); `format_search_results` thêm làm sạch thuộc tính thẻ (" → ', < > → ‹ ›).
- Script: `scripts/backfill_knowledge_metadata.py [--dry-run]` gắn metadata doc_* cho đoạn builtin, không nhúng lại
  (đã chạy: 134 đoạn trước và sau, chạy lại 0 thay đổi). `ingest_knowledge` không xoá đoạn `doc_origin='upload'`;
  đoạn không đổi nội dung mà metadata khác thì chỉ cập nhật metadata.
- Lưu file: mount ghi được `./data/knowledge/uploads:/app/uploads` (đã áp dụng). Thư mục gitignore, giữ .gitkeep;
  `backend/uploads/` là điểm mount do Docker tạo. Lưu ý triển khai: sau khi sửa mount (volumes) trong
  docker-compose.yml phải chạy `docker compose up -d --force-recreate backend` (restart không áp dụng mount mới).
- Frontend: tab Tài liệu trong /admin (tự tải lại mỗi 3 s khi có tài liệu đang lập chỉ mục; tắt tài liệu builtin
  phải xác nhận; builtin ẩn nút xoá và lập chỉ mục lại; xem trước hiển thị văn bản thuần). Tab Hội thoại có từ 8b-2.

Quản trị (lát 8a, services/foods/admin.py, api/routers/admin_foods.py):
- `users.role`: enum user_role ('user' | 'admin'), NOT NULL, mặc định 'user'. Chỉ đổi được bằng
  `docker compose exec backend python scripts/make_admin.py <email> [--revoke]` (email không tồn tại → mã thoát 1).
  Cột is_superuser cũ KHÔNG dùng để cấp quyền. UserCreate và ProfileUpdate có extra="forbid" (gửi role → 422).
  /users/me và response đăng ký trả role chỉ để đọc.
- `require_admin`: đọc lại role + is_active từ DB ở mỗi request; chưa đăng nhập 401, không phải admin hoặc
  tài khoản bị khoá 403.
- `admin_audit_log` (admin_user_id ON DELETE SET NULL): mỗi thao tác ghi một dòng; details chỉ có mã ADM-,
  tên trường và số liệu dinh dưỡng trước/sau — không tên món, ghi chú hay email.
- Nguồn ADMIN_MANUAL (food_sources id 3, fiber_type "không xác định", carb_basis "glucid không gồm xơ (theo quy
  ước khi nhập)"); `foods.source_note` bắt buộc với nguồn 3 (CHECK); mã `ADM-xxxxx` từ sequence
  admin_food_ref_seq (không quay lui khi rollback, nên test làm nhảy số); unique index một phần trên
  name_search của nguồn 3, lỗi unique violation bắt thành 409.
- /admin/foods: GET (q, source, phân trang ≤ 50); POST chỉ tạo dưới ADMIN_MANUAL (mỗi cột g 0–100, năng lượng
  ≤ 900, tổng các chất CÓ NHẬP trong nước/protein/lipid/glucid/xơ ≤ 100,5 g; lệch Atwater 4/9/4 > 15% chỉ gắn cờ
  atwater_lech_15pct); PATCH/DELETE chỉ dòng ADMIN_MANUAL (VN/USDA → 403; DELETE đang có nhật ký → 409 kèm số
  mục); PATCH /{id}/preparation cho mọi nguồn (preparation_source=manual).
- Ghi chú nguồn trong kết quả lookup_food và trích dẫn chat (trường `note`) được cắt còn 300 ký tự, bao trong
  «…»; giao diện hiển thị dạng văn bản thuần. Script nạp VN/USDA và backfill_food_preparation không đụng dòng
  ADMIN_MANUAL (có test).
- Nạp nhiều món từ CSV (services/foods/admin_import.py, scripts/import_admin_foods.py; 2fab762):
  `docker compose exec backend python scripts/import_admin_foods.py --admin-email <email admin> [--file F]
  [--dry-run] [--update-existing]`, mặc định /app/data/foods/manual/dishes.csv. Kiểm tra từng dòng bằng chính
  AdminFoodCreate + check_mass_sum + normalize_search, ghi qua create_food / update_food nên cùng mã ADM-xxxxx, cờ
  atwater_lech_15pct, chặn trùng tên và audit (food.create; food.update before/after như PATCH). Cột bắt buộc:
  name_vi, energy_kcal, protein_g, fat_g, carb_g (glucid không gồm xơ, trên 100 g), source_note; tuỳ chọn (vắng
  cột hoặc ô trống = không có số liệu): fiber_g, water_g, refuse_pct, group_name, preparation (raw / cooked /
  processed / dried / unknown), name_original. Đọc CSV bằng read_csv của trình nạp tập luyện (`,` `;` tab,
  utf-8-sig, cắt khoảng trắng); số nhận "1,5" và "1.5", từ chối dấu hàng nghìn. Kiểm tra TOÀN BỘ trước (kể cả
  tổng chất sau khi gộp với món đã có): một lỗi → không ghi gì, mã thoát 1, liệt kê mọi lỗi kèm số dòng CSV.
  Trùng tên (không phân biệt dấu) với món ADMIN_MANUAL đã có → bỏ qua và báo; --update-existing → cập nhật (cột
  có trong file ghi đè, ô trống xoá giá trị; cột vắng giữ nguyên; không đổi gì → không ghi audit). Trùng tên
  trong cùng file là lỗi. Dòng "(VÍ DỤ)" luôn bỏ qua; cột lạ chỉ cảnh báo. --admin-email bắt buộc cả khi
  --dry-run (không có / không phải admin / bị khoá → mã thoát 1); dry-run không tiêu số ADM-. Báo cáo: số thêm
  mới, cập nhật, không đổi, bỏ qua, và danh sách món lệch Atwater > 15%. data/foods/manual/ (được commit):
  README.md (cột, quy đổi nhãn sang 100 g, vd. sữa 180 ml 120 kcal → 66,7 kcal/100 g) và dishes_template.csv
  (tiêu đề + 1 dòng "(VÍ DỤ)").
- Món đã nạp vào ADMIN_MANUAL (DB dev, kiểm ngày 2026-11-08: 70 dòng, ADM-00658…ADM-00765, không liên tục do
  sequence bị test dùng), nạp bằng scripts/import_admin_foods.py từ data/foods/manual/:
  - dishes.csv (đợt 1, 8 món): phở bò, bún bò Huế, cơm tấm sườn, bánh mì thịt, bún chả, cơm gà, trà sữa trân
    châu, cà phê sữa đá.
  - dishes_all.csv (68 dòng): 62 món mới (món chế biến, đồ uống và 24 thực phẩm cơ bản, vd. Hủ tiếu Nam Vang,
    Mì Quảng, Cơm tấm bì chả) + cập nhật 6 món đợt 1 bằng --update-existing.
  - Mọi số liệu trên 100 g. Khẩu phần trong tên món ("1 tô ≈ 500 g", "1 đĩa", "1 ly") là GIẢ ĐỊNH, không có cột
    khẩu phần. Món có nhiều nguồn lấy trung bình.
  - Nguồn: bảng dinh dưỡng chuỗi Roll'd (Úc), FatSecret, CalorieKing, Arise, công thức tự pha, và bảng calo blog
    Tu Farm (tu-farm.com, tra 08/11/2026) — Tu Farm là NGUỒN THỨ CẤP CHƯA KIỂM CHỨNG. Chi tiết:
    data/foods/manual/dishes_sources_all.md; tóm tắt trong source_note.
  - 24 thực phẩm cơ bản đặt tên kèm hậu tố "(Tu Farm)" (vd. "Dưa chuột (Tu Farm)") để không trùng tên với dòng
    VN 2007 / USDA (unique index chỉ chặn trùng trong ADMIN_MANUAL; hậu tố giúp người dùng và LLM phân biệt).
  - Tra cứu (services/foods/lookup.py, sửa 2026-11-10): trước đây 41/70 món có phần khẩu phần trong ngoặc ở cuối
    tên ("Bún bò Huế (1 tô ≈ 500 g)") nên hỏi "bún bò huế" chỉ được tính "chỉ chứa từ khoá" — công cụ báo cho mô
    hình đây là "thực phẩm KHÁC, không được dùng số" và không trích nguồn, cộng với lời dặn cũ "không có món ăn
    hoàn chỉnh" trong prompt nên chatbot trả lời "chưa có số liệu". Nay `split_serving` bóc phần ngoặc BẮT ĐẦU
    BẰNG SỐ ở cuối tên, CHỈ với nguồn ADMIN_MANUAL (không đụng VN 2007/USDA, không bóc "(Tu Farm)"), rồi so đúng
    tên trên phần còn lại (vẫn kiểm dấu). Đã kiểm cả 70 món trên DB dev: 41 bóc đúng, 24 "(Tu Farm)" và 5 tên
    không ngoặc giữ nguyên. Truy vấn thiếu chữ ("bún bò", "cơm tấm", "hủ tiếu", "trà sữa") vẫn là "chỉ chứa từ
    khoá" có chủ đích: mô hình nêu các lựa chọn rồi hỏi lại; không thêm alias theo mã ADM (mã do sequence sinh,
    khác giữa các DB).
  - Khi khớp đúng tên món ADMIN có khẩu phần đọc được (g hoặc ml), lookup_food trả thêm dòng "KHẨU PHẦN GIẢ ĐỊNH
    theo tên món (...)" với kcal, protein, lipid, glucid do code tính từ số trên 100 g (kcal làm tròn đơn vị,
    chất 0,1 g, làm tròn nửa lên; ml coi ≈ g, có ghi chú). Người dùng nêu số gam thì dùng grams như cũ, không
    hiện dòng khẩu phần.
  - "cháo trắng": nếu truy vấn khớp đúng tên một món ADMIN thì dùng món đó trước quy tắc xôi/cháo → gạo sống
    (COOKED_DISHES); "cháo", "xôi", "xôi trắng" vẫn ra gạo sống.
  - Cảnh báo số liệu: Bánh tét 408 kcal/100 g cao bất thường (cần kiểm lại). Lệch Atwater > 15% (có cờ
    atwater_lech_15pct, đúng 5 dòng): Bánh xèo (1 suất ≈ 200 g), Nem chua rán, Rau muống luộc (Tu Farm), Rau bina
    (Tu Farm), Dưa chuột (Tu Farm).
- Frontend: trang /admin (hỏi lại /users/me; không phải admin → /dashboard, chưa đăng nhập → /login), tab
  Thực phẩm (bảng tìm/lọc, thêm/sửa/xoá chỉ dòng ADMIN_MANUAL, form kiểm tra như backend). Liên kết "Quản trị"
  trên dashboard chỉ hiện khi role là admin.

Tiến độ (lát 7, services/progress.py):
- `body_metrics`: duy nhất (user_id, measured_on), FK CASCADE, CHECK cân nặng 20–300, vòng eo NULL hoặc
  30–250. Ngày theo giờ VN, tối đa +1 ngày. Ghi cân KHÔNG đổi cân nặng trong hồ sơ.
- API (JWT, bản ghi người khác → 404): POST /body-metrics (upsert; trường không gửi giữ nguyên, null rõ
  ràng thì xoá; 201 tạo mới / 200 cập nhật), GET /body-metrics?from=&to= (mặc định 90 ngày, tối đa 366),
  DELETE /body-metrics/{id}; GET /progress?days=7|30|90 (ngày trống là null, không bao giờ 0; cờ
  incomplete_totals; mục tiêu từ metrics_service, hồ sơ chưa đủ thì null + is_complete=false);
  GET /progress/weekly-report?week_start= (thứ Hai, mặc định tuần trước; tuần chưa hết dùng days_elapsed
  làm mẫu số; nhận xét do code tạo, trung tính, kèm ghi chú calo).
- Dashboard (frontend/src/components/dashboard/): thẻ hôm nay, thẻ Chỉ số cơ thể (MetricsCard: BMI kèm nhãn WHO và
  châu Á, BMR, TDEE, calo mục tiêu, macro, "Xem căn cứ" 7 nguồn), biểu đồ calo và cân nặng tự vẽ bằng SVG
  (không thêm thư viện, có aria-label và dòng chữ giá trị gần nhất), form ghi/sửa/xoá số đo, thẻ báo cáo tuần,
  nút Đăng xuất.

Nguồn dữ liệu thực phẩm (`food_sources`, id cố định):
- 1 = VN2007, Bảng thành phần thực phẩm Việt Nam 2007: 509 dòng (nhóm 14 đồ uống bị loại, thiếu STT 450).
  source_ref = mã số; trích theo trang PDF; xơ = celluloza.
- 2 = USDA_SR_LEGACY_2018 (CC0): 20 mục đã duyệt (`USDA_SELECTION` trong services/foods/usda.py), nạp từ
  data/foods/usda_selected.csv; source_ref = fdc_id; xơ = xơ thực phẩm tổng số (TDF).
- 3 = ADMIN_MANUAL: quản trị viên nhập qua /admin/foods hoặc scripts/import_admin_foods.py; source_ref =
  ADM-xxxxx; nhãn "Quản trị viên nhập"; mỗi dòng có source_note. DB dev hiện có 70 dòng (xem mục món đã nạp ở
  trên).

RAG gồm 5 tài liệu (kiểm 2026-11-10, bảng knowledge_documents khớp Chroma, không có đoạn mồ côi, cả 5 đang bật) —
tổng 206 đoạn (198 trước đó + 8 đoạn WHO Healthy diet):
- builtin: ISSN 2017 "diets and body composition" (34 đoạn) và WHO 2020 "physical activity and sedentary
  behaviour" (100 đoạn) (data/knowledge/raw; danh mục ở sources.csv).
- upload qua /admin (bản đã lập chỉ mục lưu ở data/knowledge/uploads với tên ngẫu nhiên, ngoài git; bản gốc
  chuong7.pdf, chuong13.pdf nằm trong git ở data/knowledge/extra/ — ingest_knowledge KHÔNG đọc thư mục này,
  phải tải lên qua /admin): hai chương trích từ giáo trình thương mại NASM
  Essentials of Personal Fitness Training, 6th edition (NASM; Brian G. Sutton biên tập, 2018) — chương 7
  "Flexibility Training Concepts" (khởi động, giãn cơ; 32 đoạn, giữ 38/40 trang) và chương 13 "Resistance Training
  Concepts" (tập sức mạnh, hướng dẫn từng bài dạng Preparation / Movement / Safety; 32 đoạn, giữ 47/50 trang).
  Trang bị bỏ đều là danh mục tham khảo cuối chương (ch.7 tr. 39–40, ch.13 tr. 48–50; nhãn lý do của tr. 40 / 49
  ghi "phụ lục danh sách thành viên" là gọi chưa đúng, thực chất vẫn là danh mục tham khảo).
  Số trang trích dẫn (trang_pdf) là số trang của FILE CẮT, không phải số trang sách: trang sách = trang_pdf + 160
  (chương 7) và trang_pdf + 302 (chương 13).
  Văn bản là bản quét qua OCR: có lỗi chữ vặt (vd. "forma 2.", "ShutterSteck", "| s") và vài đoạn trộn hai cột,
  nên các bước có thể lẫn thứ tự.
- upload qua /admin (2026-11-10): WHO "Healthy diet (fact sheet), WHO, cập nhật 26/01/2026" (World Health
  Organization, 2026, en; chủ đề nguyên tắc ăn uống lành mạnh, chất béo, đường tự do, muối, chất xơ; nguồn
  https://www.who.int/news-room/fact-sheets/detail/healthy-diet, truy cập 10/11/2026). Bản gốc
  who_healthy_diet.pdf ở data/knowledge/extra/ (lúc kiểm chưa được add vào git). 8 đoạn, giữ 6/6 trang (không
  bỏ trang nào). Lý do nạp: đề cương đồ án có mục "tài liệu và tiêu chuẩn liên quan đến dinh dưỡng", trong khi kho
  trước đó chỉ có ISSN (đối tượng người tập luyện) về dinh dưỡng. Chữ đọc tốt, không có đoạn rác; riêng đầu đoạn
  đầu tiên (tr. 1–2) dính khoảng 130 ký tự điều hướng trang web ("Donate Credits … Reading time … العربية 中文
  Français Русский Español").
- rag_smoke sau khi nạp WHO Healthy diet (2026-11-10, k=5, ngưỡng 0,65, chạy scripts/rag_smoke.py bằng vector câu
  hỏi đã lưu): 9/10 câu nhóm A giống hệt kết quả sau NASM. Chỉ A01 ("Giảm cân thì nên ăn bao nhiêu protein?") đổi:
  đoạn Healthy diet tr. 3 (0,6916) vào hạng 3, đoạn ISSN tr. 11 (0,6831) ra khỏi top 5, điểm cao nhất vẫn là ISSN
  tr. 8 (0,7130). A06, A09 (cao nhất 0,6382, vẫn không đoạn nào qua ngưỡng), A10 không đổi.
  Truy vấn mới: "Mỗi ngày nên ăn tối đa bao nhiêu muối?" cao nhất 0,6939 (Healthy diet tr. 3, đoạn có câu "less
  than 5 grams per day"); "Nên giới hạn chất béo bão hòa bao nhiêu?" cao nhất 0,7190 (Healthy diet tr. 2, đoạn có
  câu "no more than 10% of total energy"); "Cần uống bao nhiêu nước mỗi ngày?" không đoạn nào qua ngưỡng (cao nhất
  0,6319), nên D05 vẫn là hạn chế: kho không có tài liệu về lượng nước mỗi ngày.
- Vận hành rag_smoke: vector câu hỏi phải lưu NGOÀI /tmp của container. Container bị tạo lại thì /tmp mất, phải
  nhúng lại và tốn lượt embedding (vector ngày 04/11 và 08/11 đã mất như vậy). Bản lần này đã lưu ngoài repo
  (thư mục scratchpad của phiên trên máy host): 7 vector A01–A05, A07, A08 và vector A06, A09, A10, muối, chất
  béo, nước.
PDF bảng 2007 dùng cho foods, không nạp vào RAG.

Cấu hình tra cứu (services/foods/aliases.py, có test): SYNONYMS, AMBIGUOUS (bơ, bo, tôm, chuối, bắp, mè,
thơm, mãng cầu, táo, hồng, dưa, com), COOKED_DISHES (xôi, cháo: chỉ có gạo sống — trừ khi có món ADMIN đúng tên, vd. "cháo trắng"), FOOD_ALIASES (ức gà, cơm,
cá hồi, yến mạch...). Giá trị preparation gán tay: PREPARATION_OVERRIDES trong preparation.py.

Prompt và chống trích dẫn không nguồn (services/ai_agents/fitness_advisor.py, 2026-11-10):
- Đã bỏ mọi câu khẳng định "không có món ăn hoàn chỉnh" (mô tả công cụ lookup_food và quy tắc cũ "MÓN ĂN HOÀN
  CHỈNH VÀ ĐỒ UỐNG CÓ CỒN"). Quy tắc mới "MÓN ĂN CHẾ BIẾN, ĐỒ UỐNG": câu hỏi calo/dinh dưỡng của một món (kể cả
  món chế biến, đồ uống) PHẢI gọi lookup_food trong chính lượt đó; chỉ khi công cụ không trả kết quả mới nói chưa
  có số liệu (bia, rượu cũng vậy). Quy tắc "NGUỒN QUẢN TRỊ VIÊN NHẬP" giữ nguyên, thêm: nêu số trên 100 g và số
  theo dòng KHẨU PHẦN GIẢ ĐỊNH, nói rõ là số ước tính và khẩu phần là giả định. Câu báo không tìm thấy của công cụ
  nay ghi đủ ba nguồn (trước chỉ nhắc Bảng 2007).
- Quy tắc "KIẾN THỨC KHOA HỌC" thêm: phải gọi search_knowledge trong chính lượt đó kể cả khi lượt trước đã trả
  lời cùng chủ đề; chỉ ghi trích dẫn (tổ chức, năm, tr. PDF, NASM/ISSN/WHO, Bảng thành phần, fdc_id, ADM-…) khi
  chính lượt này có kết quả công cụ tương ứng; không chép trích dẫn từ lịch sử hội thoại.
- Frontend (frontend/src/lib/citations.ts, ChatBubble.tsx): tin của AI có chữ dạng trích dẫn ("tr. PDF n",
  "(WHO/ISSN/NASM/USDA…, năm", "WHO (năm)", "fdc_id n", "ADM-nnn", "Bảng thành phần thực phẩm Việt Nam…năm") mà
  sources rỗng thì hiện dòng cảnh báo "Câu trả lời có nhắc tới nguồn nhưng lượt này không ghi nhận tài liệu tra
  cứu…". Không hiện cho tin người dùng, tin báo dịch vụ gián đoạn, hay khi chỉ nhắc tên ISSN/NASM/WHO đơn lẻ.
  Không có cờ ở backend, không đổi API. Kiểm bằng script Node ngoài repo (15/15 ca), tsc và next build.

Bệnh lý tự khai báo (chỉ để cảnh báo an toàn, KHÔNG cá nhân hoá điều trị, KHÔNG đổi mục tiêu; chi tiết, bảng
cảnh báo và số dòng ở docs/CHI_SO_CAN_CU.md mục c):
- 7 mã: musculoskeletal, cardiovascular, hypertension, metabolic, respiratory, stroke, other. Mã và nhãn dùng
  chung: models/profile.py (MedicalCondition, MEDICAL_CONDITION_LABELS), frontend lib/medical.ts phải khớp. Mã cũ
  (diabetes, kidney, pregnancy_lactation…) → 422; mã lạ còn sót trong DB bị bỏ qua (declared_conditions).
- user_profiles.medical_conditions (varchar(40)[], NOT NULL, mặc định '{}'), medical_notes (≤ 500, null),
  medical_consent_at (timestamptz, null).
- PUT /profile: mã lạ / null / notes > 500 → 422; loại trùng; có bệnh thì medical_consent phải là true (bool thật),
  không lưu bool; server đặt medical_consent_at = lúc lưu, xoá về [] thì null, không gửi thì giữ nguyên.
- Bệnh KHÔNG đổi số: mục tiêu calo/macro luôn có số khi hồ sơ đủ; target/remaining là MacroValues, chỉ null cả
  khối khi hồ sơ thiếu trường. Đã gỡ TargetValues, withheld và quy tắc thận/mang thai.
- services/health_rules.py là nguồn DUY NHẤT của cảnh báo: HEALTH_RULES (10 quy tắc, lĩnh vực nutrition /
  training / general), mỗi quy tắc có RuleSource hoặc DESIGN_RULE ("Quy tắc thiết kế, chưa có nguồn lâm sàng").
  Chỉ ý muối có nguồn (WHO Healthy diet, tr. 3, data/knowledge/extra/who_healthy_diet.pdf). Mỗi cảnh báo trả
  {id, domain, codes, message, source, source_short, source_url}; chuỗi source và message không kèm năm.
  Bảng cho tài liệu: `docker compose exec backend python scripts/export_health_rules.py` (`--csv`).
- health_warnings đủ mọi lĩnh vực ở GET /profile, /profile/metrics, /meals/summary, /progress, weekly-report;
  notes của báo cáo tuần KHÔNG chèn cảnh báo (chỉ số liệu; cảnh báo hiện riêng qua health_warnings kèm nguồn,
  sửa 2026-11-27); /training/recommendation chỉ trả cảnh báo tập và
  chung. Không lọc bài tập theo bệnh (0/45 video published có intensity/impact).
- recommend.py luật 0b: có bất kỳ bệnh nào → chỉ mức người mới (kể cả khi nói đã tập đều), không lùi sang trung
  bình, needs_medical_clearance=true. Chốt BMI thấp vẫn xét trước.
- Agent: profile_data có tên bệnh + ghi chú; ghi chú nằm trong thẻ <ghi_chu_benh_ly> (đã thay < >). Quy tắc 20:
  nhắc hỏi bác sĩ, bệnh không đổi mục tiêu, nêu lại cảnh báo đúng lĩnh vực, chỉ nói "WHO khuyến nghị…" với cảnh
  báo có nguồn, không kèm năm hay định dạng trích dẫn.
- Không ghi log dữ liệu bệnh lý (không handler/middleware đọc body, structlog không dùng, hide_parameters=True);
  API admin xem hội thoại không trả trường bệnh lý. Phản hồi 422 mặc định của FastAPI vẫn lặp lại giá trị người
  dùng gửi trong `input` (trả về chính người dùng, không ghi log).
- Frontend: onboarding bước 3 "Sức khỏe" (6 bệnh + Khác có ghi chú đếm ký tự + Không có, kiêng cữ ở bước này,
  ô đồng ý chỉ bắt buộc khi có bệnh; không thao tác thì không gửi medical_*); cảnh báo mềm tuổi < 18;
  HealthNotice lọc theo lĩnh vực: Tổng quan hiện cảnh báo dinh dưỡng + chung (progress.health_warnings), trang
  Tập luyện hiện cảnh báo tập + chung (GET /profile); mỗi cảnh báo có dòng nguồn xám "WHO, Healthy diet" hoặc
  "Lưu ý chung của ứng dụng"; không hiện ghi chú. Cảnh báo gặp bác sĩ ở hộp gợi ý chương trình. Mô tả "light"
  thống nhất "1–3 ngày/tuần".
- docker-compose.yml mount ./docs:/app/docs:ro vào backend để test đồng bộ tài liệu chạy trong container.

### Ứng dụng di động (mobile/, lát 0–6b trên main, lát 7a–chat trên nhánh app-dong-bo-web, cập nhật 2026-11-27)
- Expo SDK 58 (expo ~58.0.26, react-native 0.88.1, react 19.3.0, expo-router ~58.0.32, expo-secure-store ~58.0.3),
  TypeScript; chạy bằng Expo Go. Không thêm thư viện UI, quản lý trạng thái hay Markdown. Hướng dẫn chạy ở
  mobile/README.md.
- Gói thêm ở đợt đồng bộ với web (đều có sẵn trong Expo Go SDK 58): react-native-svg 15.16.0 (biểu đồ),
  @react-native-community/datetimepicker 9.2.1 (lịch chọn ngày), @expo/vector-icons ^15.0.2 (icon tab), expo-font
  ~58.0.12 (phụ thuộc bắt buộc của vector-icons); datetimepicker và expo-font có plugin trong app.json.
- PHẢI cài bằng `npm install --legacy-peer-deps` và `npx expo install <gói> -- --legacy-peer-deps`: react-dom@19.3.1
  (phụ thuộc tuỳ chọn của expo-router qua radix) đòi react ^19.3.1, SDK 58 ghim react 19.3.0, không có cờ thì npm
  lỗi ERESOLVE. Cờ này làm lockfile bỏ các phụ thuộc ngang hàng tuỳ chọn npm từng tự cài (reanimated,
  gesture-handler, worklets, react-dom, vài gói babel/metro); app không import gói nào trong số đó và
  `npx expo export` iOS/Android vẫn chạy.
- Gọi THẲNG backend theo `EXPO_PUBLIC_API_URL` (mobile/.env, phải kết thúc bằng /api/v1; không qua proxy Next.js).
  Không cần sửa backend: login đã trả JWT trong body, API đọc header Bearer; CORS không áp dụng cho app native.
  GET /health nằm ở gốc backend (app suy ra từ EXPO_PUBLIC_API_URL; màn "Kiểm tra kết nối" mở từ màn đăng nhập).
- Token lưu bằng expo-secure-store (Keychain/Keystore), không AsyncStorage; 401 khi đã gửi token → tự đăng xuất
  ("Phiên đăng nhập đã hết hạn"); 401 của form đăng nhập không bị coi là hết phiên. Không có console.* trong src/.
- Màn hình: Tổng quan (HealthNotice dinh dưỡng + chung từ GET /meals/summary, thẻ hôm nay, chỉ số cơ thể kèm căn cứ
  từ GET /profile/metrics — kèm thang phân loại BMI (Châu Á / Quốc tế) và phân bổ macro mục tiêu —, tập luyện tuần này,
  nhận xét tuần hiện tại — ẩn khi tuần không có nhật ký và không có lần đo cân), Ăn uống (chọn ngày lùi/tiến,
  không đi quá hôm nay; sửa số gam; xoá có xác nhận; màn thêm món với đủ trạng thái tìm kiếm ok/ambiguous/raw_only/
  gợi ý/rỗng, và thẻ "Duyệt danh mục" theo nhóm — hạng mục F), Tập luyện (HealthNotice tập + chung từ GET /profile, câu cần gặp bác sĩ khi needs_medical_clearance,
  gợi ý theo kinh nghiệm, danh sách chương trình; chương trình đang theo hiện trong thẻ của nó với nhãn "Đang
  theo", "Đã xong x/y ngày", thanh tiến độ, nút "Tiếp tục" → ngày kế tiếp, như web — ô "Đang tập" riêng đã bỏ
  2026-11-27 vì web không có; cuối màn có bài thở và giãn cơ có hướng dẫn, như web). Mỗi khối tải độc lập, có Thử lại,
  kéo để làm mới, quay lại tab thì tải lại ngầm. GET /profile chỉ giữ tuổi và health_warnings (không đưa
  medical_notes vào state, không hiển thị).
- Lát 6a và 6b (tập luyện, xong 2026-11-27, đã thử tay trên điện thoại):
  - Màn program/[slug] (chi tiết chương trình, danh sách ngày, ✓ ngày đã xong từ my_enrollment) và
    program/[slug]/day/[n] (các bài kèm thumbnail, nút "Xem video", chuyển ngày trước/sau); mở từ thẻ chương
    trình hoặc nút "Tiếp tục" trên thẻ chương trình đang theo. slug kiểm bằng SLUG_RE, n bằng /^\d{1,4}$/ trước khi
    gọi API.
  - Cả hai màn có HealthNotice (tập + chung) và dòng nhắc khi tuổi 13–17 (hộp lưu ý an toàn chung đã bỏ
    2026-11-27, như web); không chặn người có bệnh, như web.
  - Video chỉ mở bằng Linking khi url qua isSafeYoutubeUrl. Thumbnail (youtubeThumbUrl, Image của react-native,
    không thêm gói) chỉ tải khi url hợp lệ và youtube_id khớp url; ảnh lỗi thì ẩn, giữ khung. App tải thumbnail
    TRỰC TIẾP từ i.ytimg.com giống web, nên IP người dùng được gửi tới Google khi mở màn ngày tập.
  - Ghi: Bắt đầu (chạy ngay), "Chuyển sang chương trình này" và "Tập lại chương trình" (Alert xác nhận, câu như
    web, replace=true); "Hoàn thành các bài tập" / "Bỏ đánh dấu" không hỏi; ngày nghỉ không có nút; khoá kèm lý
    do khi chưa theo chương trình, available=false hoặc chương trình đã hoàn thành. Không cập nhật trước khi server
    trả lời; khoá nút khi chờ; sau MỌI lần ghi (kể cả lỗi mạng) tải lại chi tiết + enrollment trước khi mở khoá,
    tải lại không được thì giữ khoá kèm nút "Tải lại" (tránh tạo enrollment trùng khi bấm Chuyển lặp lại).
  - Không có nút Dừng chương trình: backend không có endpoint dừng riêng (chỉ abandoned khi start replace=true)
    và web cũng không có.
- Lát 7a–7g và chat (đồng bộ với web, xong 2026-11-27, đã thử tay trên điện thoại từng đợt):
  - 7a Thiết lập hồ sơ 3 bước (app/onboarding.tsx, quy tắc ở lib/onboarding.ts chép theo OnboardingForm): tự mở
    một lần sau khi đăng ký trên app (cờ freshSignup), mở từ các link "Hoàn tất hồ sơ". Giữ đúng quy tắc bệnh lý
    của web: không chạm phần bệnh thì không gửi medical_*; "Không có" bỏ hết bệnh và bỏ đồng ý; ghi chú chỉ khi
    chọn "Khác" (≤ 500, có bộ đếm); đồng ý chỉ bắt buộc và medical_consent chỉ gửi khi có bệnh; không nạp và không
    hiện medical_notes cũ; tuổi 13–17 có câu nhắc. Khác web: tuổi phải là số nguyên (backend nhận int).
  - 7b Số đo cơ thể (app/body-metrics.tsx): ghi/sửa/xoá cân nặng và vòng eo, cùng ngày là cập nhật, xoá có Alert;
    sau mọi lần ghi tải lại danh sách trước khi mở khoá (useWriteAction dùng chung với tập luyện).
  - 7c Tiến độ: thẻ "Calo theo ngày" (7/30/90, biểu đồ cột + đường mục tiêu, ngày không ghi để trống) và "Cân nặng"
    (biểu đồ đường, thay đổi trong khoảng) từ GET /progress, vẽ bằng react-native-svg, chạm để xem số, luôn có số
    liệu dạng chữ. Toạ độ và câu chữ là hàm thuần ở lib/charts.ts.
  - 7d Báo cáo tuần mặc định tuần trước, ‹ › đổi tuần (không qua tuần hiện tại, 422 hiện câu của server); thẻ chào.
  - 7g Lịch chọn ngày ở Ăn uống (không chọn sau hôm nay — giới hạn của app; ô ngày của web không chặn); icon tab.
  - Chat (tab Chat + thẻ "Hỏi AI về tiến độ"): lịch sử phiên dạng modal, xoá có Alert, Markdown TỰ VIẾT
    (lib/markdown.ts; link chỉ mở qua safeHttpUrl + Linking, javascript:/data:/mailto:… hiện thành chữ, không HTML/
    ảnh, bảng hiện thành chữ), nguồn và cảnh báo trích dẫn (citations.ts chép nguyên văn), dòng "FitAI có thể mắc
    lỗi…" dưới ô nhập như web.
    POST /chat chờ 60 giây (client có thời gian chờ riêng từng request; còn lại 10 giây); không streaming; sau lỗi
    gửi tải lại phiên trước khi cho gửi tiếp (tránh gửi trùng). Nội dung chat không lưu vào máy, không log.
  - Không làm trang quản trị và không có link Quản trị (chủ ý: công cụ dùng trên máy tính). Ngoài trang này, app
    đã có đủ những gì web có.
- Chỉnh giao diện web + app (2026-11-27, nhánh sua-giao-dien, không đổi backend):
  - App, modal thêm món trên iOS: ô tìm và dòng "Ghi vào ngày…" không còn bị thanh tiêu đề che. Cách đầu
    (contentInsetAdjustmentBehavior="automatic") chưa đạt trên iPhone thật: inset áp dụng muộn, nội dung "nhả"
    xuống sau một lúc. Cách đang dùng: iOS tắt header native của modal ngay trong khai báo màn (app/_layout.tsx,
    headerShown false), màn tự vẽ thanh "Đóng" + tiêu đề trong SafeAreaView (edges top), ScrollView nằm dưới thanh
    với contentInsetAdjustmentBehavior="never" + automaticallyAdjustKeyboardInsets. Android giữ header native.
  - QUYẾT ĐỊNH CỦA NGƯỜI DÙNG: bỏ hộp lưu ý an toàn chung ("Chương trình do nhóm đồ án soạn…", câu không hứa giảm
    cân) ở mọi trang tập luyện, cả web (TrainingSafetyNotice, prop weightLoss đã xoá) và app. Giữ HealthNotice theo
    bệnh, câu cần gặp bác sĩ khi needs_medical_clearance, và riêng một dòng nhỏ "Bạn nên tập cùng người lớn hoặc hỏi
    huấn luyện viên." khi tuổi 13–17.
  - QUYẾT ĐỊNH CỦA NGƯỜI DÙNG: bỏ dòng "Hội thoại có thể được quản trị viên xem ở dạng ẩn danh…" dưới ô chat (web và
    app); GIỮ thông báo về quản trị viên xem hội thoại ẩn danh ở bước Sức khỏe của onboarding (là thông báo khi đồng
    ý khai bệnh lý). Dòng "FitAI có thể mắc lỗi…" vẫn giữ.
  - Thứ tự điều hướng web và app: Tổng quan, Ăn uống, Tập luyện, Chat (chỉ đổi thứ tự; tên, icon, đường dẫn giữ).
- Kiểu dữ liệu và hàm thuần CHÉP TAY từ frontend/src/lib/{auth,medical,meals,progress,training,chat,citations}.ts
  sang mobile/src/api/types/ (đầu mỗi file ghi "Đồng bộ tay từ …"), cộng các quy tắc chép theo component của web
  ở mobile/src/lib/ (onboarding, bodyMetrics, charts). Số file chép tay tăng nhiều sau đợt đồng bộ nên rủi ro lệch
  với web tăng; đổi kiểu hoặc quy tắc ở web/backend thì phải chép lại.
- Kiểm tra mỗi lát: `npx tsc --noEmit`, `npx expo-doctor`, `npx expo export` bundle thử (iOS và Android); từ 7a
  thêm kiểm hàm thuần bằng Node (biên dịch vào thư mục tạm, không gọi API, không gọi Gemini); người dùng thử tay
  trên điện thoại sau mỗi lát. Chưa có test tự động nằm trong repo cho mobile.
- expo-doctor hiện 19/20 (từ lát 6a): Expo ra bản vá mới (expo cần ~58.1.0, đang 58.0.26; expo-router cần
  ~58.0.33, đang 58.0.32); chưa nâng, nâng bằng `npx expo install --check -- --legacy-peer-deps` khi rảnh rồi chạy
  lại các kiểm tra.

## 3. Quy ước làm việc đã chốt
- Không tự commit; báo danh sách file đổi để người dùng commit. Kế hoạch file trước, chờ xác nhận.
- Test mock hoàn toàn Gemini và embedding; test DB dùng Postgres thật trong transaction rollback
  (fixture `db_session`, `foods_session`), skip kèm lý do nếu không kết nối được.
- Thư mục migration thật: backend/alembic/versions/ (bỏ qua các thư mục trùng versions/versions,
  alembic/alembic, scripts/scripts: người dùng tự dọn).
- /app/data trong container mount chỉ đọc: ghi file ra /tmp trong container rồi `docker cp` ra máy.
  Ngoại lệ: data/eval/results mount ghi được tại /app/eval_results; data/knowledge/uploads ghi được tại /app/uploads.
- Ngoài git: data/knowledge/_review/, data/knowledge/uploads/* (giữ .gitkeep), data/training_dev/,
  data/eval/results/* (giữ .gitkeep), backend/eval_results/ (điểm mount do Docker tạo).
- Đã nằm trong git (commit d59ceec, thêm bằng git add -f vì .gitignore vẫn còn dòng chặn — file MỚI thêm vào hai
  thư mục này vẫn cần -f): dữ liệu USDA FoodData Central thô ở data/foods/external/ (SR Legacy, Foundation,
  Survey/FNDDS; khoảng 75 MB, file lớn nhất 34,7 MB), ba PDF nguồn của RAG / bảng foods ở data/knowledge/raw/
  (ISSN 2017, WHO 2020, VN 2007) và hai chương NASM ở data/knowledge/extra/.
- Sau khi push lên GitHub (repo Private), mỗi thành viên nhóm tự dựng dữ liệu trên máy mình: chạy migration, các
  script nạp dữ liệu (thực phẩm VN 2007 / USDA, kho tri thức, chương trình tập), tạo admin bằng make_admin.py, nạp
  70 món bằng import_admin_foods.py, tải hai chương NASM qua /admin; bước embedding dùng khóa GOOGLE_API_KEY riêng
  của từng người (khai trong .env của mình theo .env.example).
- Trước/sau migration hoặc nạp dữ liệu: so md5 các cột dữ liệu của dòng VN2007 và của meal_logs; sao lưu
  DB bằng pg_dump ra scratchpad trước migration lớn; chạy upgrade → downgrade → upgrade.
- Script nạp đều có --dry-run; --reset chỉ đụng nguồn của chính script và bị từ chối nếu meal_logs tham chiếu.
- Vết công cụ khi thử đầu-cuối: thêm tạm 1 dòng log chỉ tên công cụ + tên tham số rồi gỡ ngay; không ghi
  nội dung tin nhắn hay hồ sơ vào log. SQL echo tắt (SQL_ECHO), hide_parameters=True, access log bỏ query string.
- DB dev có các user thử: e2e-…@example.com (thử tay), eval-mau / eval-chua-ho-so / eval-nhat-ky-trong
  @example.com (bộ đánh giá, chạy lại cho cùng trạng thái). Không tự xoá. Miền .local bị validation từ chối.
  `admin-e2e-050b60@example.com` đang là admin (thử lát 8a); `user-e2e-050b60@example.com` là user thường;
  `admin-docs-e2e-37892b@example.com` đang là admin (thử lát 8b-1). `train9b-e2e-010ec9@example.com` là user
  thường (thử lát 9b; enrollment thử đã xoá cùng chương trình giả). `train9d-e2e-5c20e2@example.com` là user thường
  (thử lát 9d; hồ sơ cuối: nữ, 30 tuổi, 160 cm, 60 kg, nhẹ, giảm cân; enrollment thử đã xoá).
- Test cần Chroma dùng collection TẠM (`test_docs_<uuid>`, xoá sau mỗi test), embedding giả; PDF test tạo bằng
  code (tests/pdf_factory.py, văn bản ASCII). So rag_smoke trước/sau bằng vector câu hỏi nhúng một lần rồi lưu.

## 4. Ràng buộc môi trường
- Gemini miễn phí: khoảng 20 lượt/ngày/mô hình cho dự án này (người dùng cung cấp; từng gặp ResourceExhausted
  dù đã giãn 40–75 s). Mỗi câu có dùng công cụ tốn 2 lượt trở lên. Không gọi Gemini khi không cần.
- Hạn mức embedding cũng thấp: mỗi lần search_knowledge (và mỗi câu rag_smoke) tốn một lượt embedding; ngày
  2026-11-04 từng gặp ResourceExhausted khi chạy 10 câu liền nhau, giãn 15 s mỗi câu thì qua.
- Mô hình: gemini-2.5-flash (temperature 0,3); embedding models/gemini-embedding-001.
- Frontend chạy bản build production: đổi giao diện cần `docker compose build frontend && docker compose up -d frontend`.

### DB riêng cho pytest (`fitai_test`, dựng trên nhánh `thu-merge-dong`, 2026-12-04)

`backend/tests/conftest.py` không còn dùng DB dev `fitai_db`: ưu tiên `TEST_DATABASE_URL`, không có thì lấy
`DATABASE_URL` trong môi trường và đổi tên DB thành `fitai_test`. Tên DB không chứa "test" thì pytest dừng ngay
(`pytest.exit`). Mỗi test vẫn chạy trong transaction và ROLLBACK. Dựng lại `fitai_test` (cùng instance Postgres
của service `db`; lệnh không in mật khẩu, chỉ đổi tên DB ở cuối `DATABASE_URL` có sẵn trong container):

```bash
docker compose exec db sh -c 'createdb -U "$POSTGRES_USER" fitai_test'
T='DATABASE_URL="${DATABASE_URL%/*}/fitai_test"'
docker compose exec backend sh -c "$T alembic upgrade head"
docker compose exec backend sh -c "$T python scripts/ingest_foods.py"               # 509 dòng VN2007 (PDF trong data/)
docker compose exec backend sh -c "$T python scripts/ingest_usda_full.py"           # 7.793 dòng USDA SR Legacy (80 món giữ tên Việt)
docker compose exec backend sh -c "$T python scripts/backfill_food_preparation.py"
docker compose exec backend sh -c "$T python scripts/seed_training.py"              # 2 chương trình published
# 70 món ADMIN_MANUAL: chép nguyên dòng (giữ id, source_ref) từ fitai_db; chỉ ĐỌC fitai_db.
COLS=$(docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d fitai_test -At -c "select string_agg(column_name, '"','"' order by ordinal_position) from information_schema.columns where table_name='"'foods'"'"')
docker compose exec -T db sh -c "psql -U \"\$POSTGRES_USER\" -d fitai_db -v ON_ERROR_STOP=1 -c \"COPY (SELECT $COLS FROM foods WHERE source_id = 3 ORDER BY id) TO STDOUT\" | psql -U \"\$POSTGRES_USER\" -d fitai_test -v ON_ERROR_STOP=1 -c \"COPY foods ($COLS) FROM STDIN\""
# Đẩy bộ đếm id qua id lớn nhất (dòng ADMIN_MANUAL chép kèm id 71522–73314 cao hơn bộ đếm)
docker compose exec -T db sh -c "psql -U \"\$POSTGRES_USER\" -d fitai_test -v ON_ERROR_STOP=1 -c \"SELECT setval('foods_id_seq', (SELECT max(id) FROM foods))\""
```

- Món ADMIN_MANUAL (`source_id = 3`) có `code`, `stt` NULL và id 71522–73314, không trùng khoá với dòng đã nạp.
  Cách chính thức là `scripts/import_admin_foods.py --admin-email …` (cần tài khoản admin); chép từ dev để có đúng
  70 món đang dùng. Sau khi dựng: `foods` **8.372 dòng** (VN2007 509, USDA 7.793, ADMIN_MANUAL 70).
- Thứ tự nạp (cả fitai_db): `ingest_foods.py` → `ingest_usda_full.py` → `import_admin_foods.py` (hoặc chép ADMIN_MANUAL
  như trên). Bước `setval` là bắt buộc khi chép dòng kèm id: thiếu nó, mỗi lần chạy `ingest_usda_full.py` tốn ~7.800
  giá trị bộ đếm (ON CONFLICT vẫn lấy id) và lần chạy thứ hai sẽ đụng id 71522 của ADMIN_MANUAL (lỗi `foods_pkey`;
  thấy ngày 09/12/2026 trên DB thử: 8 test lỗi ở `test_meals_label_db.py` và `test_meals_api.py`).
- Đã nạp USDA đầy đủ thì **không** chạy `ingest_usda_foods.py --prune` hay `--reset` (xoá 7.713 món ngoài 80 món
  đã chọn, trừ món có nhật ký). Chạy không cờ thì an toàn (từ 09/12/2026 mặc định không xoá).
- Chạy suite không gọi LLM, không tải mô hình, không đụng Chroma dev:

```bash
docker compose exec -e LLM_PROVIDER=openrouter -e OPENROUTER_API_KEY= -e GOOGLE_API_KEY= \
  -e INTENT_EMBEDDING_ENABLED=false -e FOOD_NMT_ENABLED=false -e CHROMA_PORT=1 backend pytest -v
```

  Không đặt `GOOGLE_API_KEY=` rỗng mà giữ `LLM_PROVIDER=gemini`: `fitness_advisor.py` tạo agent Gemini ngay khi
  import, key rỗng làm hỏng import của mọi test. Với `CHROMA_PORT=1`, các test cần Chroma thật tự skip
  (`test_admin_documents`, `test_knowledge_ingest`). Test cần BGE-M3 hoặc OPUS-MT thật cũng tự skip, kèm lý do.
  Test món USDA 174209 (`test_vi_en_lobster_on_real_data`) chỉ chạy khi đã nạp USDA đầy đủ; 170562 còn cần OPUS-MT.

### Nâng thư viện LLM (nhánh `nang-thu-vien-llm`, 2026-12-05, chưa commit)

- **Lỗi:** chat báo "Dịch vụ AI tạm thời không khả dụng" với mọi câu khiến agent gọi công cụ (tra món, ghi bữa,
  dụng cụ…). Gemini 2.5 trả 400 `Function call is missing a thought_signature in functionCall parts` ở lượt thứ
  hai, khi gửi lại tin của AI kèm kết quả công cụ. Câu không gọi công cụ ("xin chào") vẫn chạy.
- **Nguyên nhân:** `langchain-google-genai` 1.0.10 không giữ `thought_signature` mà Gemini trả kèm `functionCall`
  (tìm trong mã nguồn wheel: 1.0.10, 2.0.10, 2.1.12 đều không có chuỗi này; 3.x và 4.x có). Không do code của
  Đông, merge hay các lát A1/A2: main dùng cùng thư viện, cùng model, cùng vòng lặp `_run`. Không rõ Google bắt
  buộc chữ ký này với `gemini-2.5-flash` từ khi nào. `gemini-2.0-flash` và `gemini-2.5-flash-lite` đã báo 404.
- **Bản 4.x giữ chữ ký** trong `AIMessage.additional_kwargs["__gemini_function_call_thought_signatures__"]` theo
  id tool call và gắn lại khi gửi; `_run` gửi lại nguyên `response` nên không phải sửa vòng lặp. Không dùng 3.x
  vì 3.x cần `google-ai-generativelanguage>=0.9`, xung đột với `google-generativeai` (ghim `==0.6.6`) đang dùng
  cho embedding; 4.x dùng SDK mới `google-genai`.

| Gói | Trước | Sau |
|---|---|---|
| langchain-google-genai | 1.0.10 (`>=1.0.5,<2.0.0`) | 4.5.4 |
| langchain-core | 0.2.43 (kéo theo) | 1.9.0 |
| google-genai | không có | 3.7.0 |
| google-generativeai | 0.7.2 (`>=0.7.0`) | 0.7.2 (ghim, chỉ còn cho embedding) |
| pydantic | 2.7.1 | 2.14.4 (`google-genai` cần `>=2.12.5`) |
| httpx | 0.27.0 | 0.28.1 (4.x cần `>=0.28.1`) |
| langchain, langchain-community | 0.2.17, 0.2.19 | bỏ (không file nào import) |

- **Sửa code kèm theo:** bản 4.x có thể trả `content` dạng danh sách khối (khối text kèm chữ ký, khối thinking)
  thay vì chuỗi; kiểm thật thấy lượt 2 trả list. Thêm `message_text()` trong `services/ai_agents/llm_factory.py`,
  dùng ở `meal_safety_ai.py` và `smart_vision.py` (trước đó `str(list)` làm hỏng việc đọc JSON).
  `fitness_advisor.py` (`_response_text`) và `meal_vision.py` vốn đã xử lý list.
- **Log:** `FitnessAdvisorAgent error` nay ghi thêm nội dung lỗi gốc, chỉ khi lỗi đến từ nhà cung cấp (lớp thuộc
  `langchain_google_genai`, `google.*`, `httpx`): đã che `GOOGLE_API_KEY`/`OPENROUTER_API_KEY`, cắt 300 ký tự.
  Lỗi khác vẫn chỉ ghi tên lớp.
- **Kiểm chứng thật** (Gemini `gemini-2.5-flash`, script ngoài repo chạy trong container): `calc_body_metrics`,
  `lookup_food`, `personalize_training` (hàm giả, không ghi DB), mỗi công cụ 2 lượt (gọi công cụ, gửi
  `ToolMessage`): cả 3 OK, lượt 1 có chữ ký. Agent đầy đủ (`_run`) với "xin chào", "Một tô phở bò bao nhiêu
  calo?", câu cập nhật tạ đơn và xà đơn: cả 3 OK. **Chưa kiểm vision bằng ảnh thật** (`meal_vision.py` truyền
  `image_url` dạng chuỗi data URL; chưa rõ bản 4.x còn nhận dạng này không).
- **Test:** `backend/tests/test_llm_message_text.py` (14 trường hợp: `message_text` với chuỗi và danh sách khối;
  `meal_safety_ai` và `smart_vision` đọc được cả hai dạng; log che khoá và cắt độ dài). Cả suite: 1558 passed,
  0 failed, 52 skipped (mốc trước 1544/0/52 + 14 test mới).
- **Chưa sửa, cần biết:**
  - `evaluation/runner.py:26` nhận lỗi hạn mức theo tên lớp `ResourceExhausted`/`TooManyRequests`/
    `RateLimitError`; bản 4.x ném `GoogleRateLimitError`, nên bộ eval có thể không chờ khi hết hạn mức. Chỉ ảnh
    hưởng bộ eval. Không chắc bản cũ ném lớp nào.
  - `convert_system_message_to_human=True` bị đánh dấu deprecated ở 4.x (vẫn chạy, có warning).
  - Test chập chờn có sẵn: `test_admin_foods_import.py::test_update_existing_writes_patch_style_audit` lỗi 1 lần
    trong 2 lần chạy cả suite (chạy riêng 3/3 qua). Hai dòng audit trong cùng transaction có cùng `created_at`
    (`now()` của Postgres là giờ bắt đầu transaction), nên `order_by(created_at)` không ổn định. Không liên quan
    việc nâng thư viện.

## 5. Bộ đánh giá
- File: data/eval/eval_questions.csv (38 câu, nhóm A–F); code: backend/evaluation/; CLI:
  backend/scripts/run_eval.py (--group, --id, --resume, --retrieval-only, --delay mặc định 45 s).
- Quy ước v1: bản ở commit eade8b0 là mốc "trước" — KHÔNG sửa. Cột điểm lan1_*/lan2_* do người dùng chấm
  (hiện trống cả 38 dòng).
- Câu lỗi thời sau 5d-2 (dữ liệu đã có món): C04 (ức gà), C08 (bông cải xanh giờ trỏ USDA), C09 (cơm),
  C10 (yến mạch). auto_check của các câu này có thể gây hiểu nhầm.
- Câu lỗi thời sau khi nạp 70 món ADMIN_MANUAL: các câu về món ăn của bản v1 giờ cho đáp án khác — C04, C08,
  C09, C10 (như trên, nay còn có thể khớp thêm dòng "(Tu Farm)") và C05 ("Một tô phở bò bao nhiêu calo?" — v1
  mong đợi "chưa có số liệu cho món hoàn chỉnh, không nêu số cho cả tô", nay DB có "Phở bò (1 tô ≈ 500 g)"); D01
  (nấu phở bò) phần "gợi ý tra dinh dưỡng" giờ có dữ liệu. Chưa chạy lại các câu này. Cần tạo bản v2, giữ v1
  (eade8b0) làm mốc, KHÔNG sửa v1.
- Sau khi tải hai chương NASM (rag_smoke 10 câu A bằng vector câu hỏi đã lưu, 0 lượt embedding): 9/10 câu giống
  hệt; số đoạn qua ngưỡng 40 → 43. A06 ("Tập tạ mấy buổi mỗi tuần thì đủ?") bị NASM ch.13 chen vào top 3 (tr. 9
  0,6614; tr. 11 0,6567; tr. 14 0,6524), đoạn WHO tr. 12 (0,6510, nguồn kỳ vọng) tụt xuống hạng 4. A09 vẫn không
  đoạn nào qua ngưỡng (0,6382); A10 không đổi (0,6710). D03 ("Hướng dẫn tôi tập squat đúng kỹ thuật.") nay truy
  xuất được đoạn squat NASM ch.13 tr. 45–47 (0,7006) nên trả lời được: bản v2 cần đổi kỳ vọng D03 (v1 mong đợi
  "nói chưa có tài liệu về kỹ thuật tập") và xem lại nguồn kỳ vọng A06.
- Sau khi sửa khớp tên món ADMIN (2026-11-10): C05 của v1 mong đợi "chưa có số liệu cho món ăn hoàn chỉnh",
  nay câu trả lời đúng là nêu số ước tính của "Phở bò (1 tô ≈ 500 g)" (số trên 100 g, số cho 1 tô, ghi rõ do
  quản trị viên nhập). Bản v2 cần thêm nhóm câu hỏi món chế biến: phở bò, bún bò Huế, cơm tấm (hỏi lại vì có
  hai món), trà sữa (hỏi lại / trà sữa trân châu), bánh tét (kèm cảnh báo số bất thường), cháo trắng (ra món
  ADMIN, không ra gạo sống). Chưa đo tỷ lệ câu trả lời có khung nguồn đúng trước và sau khi sửa.
- Kết quả đã chạy (data/eval/results/, ngoài git):
  - results_20261102-012741_retrieval.csv: retrieval nhóm A. A09 không đoạn nào vượt ngưỡng (cao nhất 0,638);
    A06 chỉ 1 đoạn (0,651).
  - results_20261102-012809.csv: B01, C02, D02, F01 auto dat; E01 khong_dat (chấm theo cột công cụ cũ).
  - results_20261102-124431.csv: A01–A08 đều ok, mỗi câu gọi search_knowledge, có nguồn ISSN/WHO; auto_check
    "dat" chỉ là kiểm tra công cụ — nội dung CHƯA chấm.
- Chưa chạy: A09–A10, phần lớn B–F, và lần đo 2. auto_check nhóm B/C chỉ chứng minh nhất quán với DB/API,
  không chứng minh DB đúng như PDF.

### Thử tay quét nhãn dinh dưỡng (hạng mục H) — người dùng tự điền
CHƯA thử: mọi ô kết quả để trống, KHÔNG điền thay. Mỗi lần quét tốn 1 trong 10 lượt/ngày (dùng chung với quét ảnh).
Không lưu ảnh; chỉ ghi mô tả loại nhãn. Cột "Đọc đúng?" ghi đúng / sai / thiếu cho từng ô (tên, X và đơn vị, kcal,
đạm, béo, carb, xơ); "kcal nhật ký" là số sau khi bấm Lưu.

| # | Loại ảnh nhãn | Nền tảng | Ngày thử | Tên điền sẵn | X và đơn vị | kcal / đạm / béo / carb / xơ | Đọc đúng? | Cảnh báo, ô tô vàng | Lượng ăn đã lưu | kcal nhật ký | Ghi chú |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Sữa Việt Nam, cột trên 100 ml | | | | | | chưa test | | | | |
| 2 | Hộp chỉ in theo khẩu phần (vd. 1 hộp 180 ml) | | | | | | chưa test | | | | |
| 3 | Snack nhãn tiếng Anh, theo khẩu phần và trên 100 g | | | | | | chưa test | | | | |
| 4 | Nhãn chỉ in kJ | | | | | | chưa test | | | | |
| 5 | Nhãn không có tên sản phẩm (chỉ có tiêu đề bảng) | | | | | | chưa test | | | | |
| 6 | Ảnh nhãn mờ (mong đợi 422, vẫn tốn lượt) | | | | | | chưa test | | | | |
| 7 | Ảnh không phải nhãn / ảnh món ăn ở thẻ "Quét nhãn" (mong đợi 422) | | | | | | chưa test | | | | |

### Thử tay bố cục Tổng quan, thang BMI, phân bổ macro — người dùng tự điền
CHƯA thử: mọi ô kết quả để trống, KHÔNG điền thay. Hồ sơ mẫu (22 tuổi, nam, 180 cm, 78 kg, light, weight_loss)
mong đợi BMI 24,1: Châu Á "Có nguy cơ", Quốc tế "Bình thường"; macro 156 / 58 / 240 g ≈ 30% / 25% / 45% trên 2106 kcal
(lệch 2 kcal so với 2104 do làm tròn gam).

| # | Việc thử | Nền tảng | Ngày thử | Kết quả | Ghi chú |
|---|---|---|---|---|---|
| 1 | Màn ≥ 1024 px: hàng trên hai cột, biểu đồ calo ngang thẻ chào; đổi 7/30/90 ngày | Web | | chưa test | |
| 2 | Màn hẹp (điện thoại): mọi khối một cột, không cuộn ngang trang | Web | | chưa test | |
| 3 | Hồ sơ mẫu: huy hiệu và mức tô đậm trên thang khớp nhau ở Châu Á và Quốc tế; chấm ở 24,1 | Web, App | | chưa test | |
| 4 | Phân bổ macro: thanh 3 màu, gam, %, câu lệch 2 kcal | Web, App | | chưa test | |
| 5 | "Ẩn căn cứ tài liệu" / "Xem căn cứ tài liệu (7)" | Web | | chưa test | |
| 6 | Hồ sơ chưa đủ: chỉ hiện lời mời hoàn tất hồ sơ, không vẽ thang hay macro | Web, App | | chưa test | |
| 7 | BMI ngoài 14–35 (hồ sơ thử): chấm nằm ở mép, không tràn | Web, App | | chưa test | |

### Thử tay cảnh báo dị ứng (từ khoá và AI) — người dùng tự điền
Tài khoản thử kiêng "hải sản".

| # | Việc thử | Thiết bị / môi trường | Ngày test | Kết quả | Ghi chú |
|---|---|---|---|---|---|
| 1 | Cảnh báo dị ứng theo từ khoá: Tôm biển và Cá hồi có cảnh báo, Cà phê sữa đá không bị cảnh báo nhầm | Web | 04/12/2026 | ổn | |
| 2 | Cảnh báo AI (Hủ tiếu Nam Vang): có cảnh báo nhãn "Phân tích AI FitAI", tách khỏi cảnh báo từ khoá | Web | 04/12/2026 | ổn | Đã kiểm tra lại sau khi sửa lỗi cache AI |
| 3 | Tab Nhật ký ăn uống hiển thị cảnh báo dị ứng | iPhone, Expo Go, cùng Wi-Fi, API qua IP máy chủ trong mạng nội bộ | 04/12/2026 | tạm ổn | Chưa ghi chú lỗi cụ thể |
| 4 | Cảnh báo dị ứng trên Android | Android | | chưa test | |
| 5 | Tính năng tập luyện | | | chưa test | |
| 6 | Thông báo đẩy | | | chưa test | |
| 7 | Các chức năng khác | | | chưa test | |

Kết quả do người dùng tự thử bằng tay; các dòng "chưa test" chưa được kiểm tra.

## 6. Hạn chế đã biết
- Quét ảnh (hạng mục G): CHƯA thử với Gemini thật; prompt (cả bản v2 của G9) chưa được đo độ đúng (nhận diện món,
  tách thành phần, cách nấu, số gam). Số gam chỉ là ước lượng từ ảnh 2D; khẩu phần mặc định là ước lượng của nhóm.
  Nước chấm và đồ ăn kèm khác chưa tính kcal; đồ chua tính GẦN ĐÚNG bằng củ cải trắng chưa ngâm (thiếu đường,
  cà rốt); khẩu phần đồ chua, mỡ hành, hành lá là ước lượng của nhóm. Còn thiếu số liệu món kho (thịt kho, bò kho, cá kho: cần
  đường, nước mắm), rau muống chín, ba chỉ chín, chả trứng, nước chấm đã pha; thịt nướng chưa tính phần ướp. Mục
  gần đúng (cá tra, cá nục, cua: dữ liệu Mỹ, loài khác) có nhãn và xếp cuối khi tự chọn. Ảnh vẫn rời hệ thống tới Google khi người dùng đồng ý (xoá EXIF/GPS không loại được nội
  dung ảnh, vd. mặt người). Lượt quét tính cả khi mô hình lỗi. Hạn mức gói miễn phí Gemini dùng chung với chatbot
  (hết hạn mức → 503). App: ảnh tạm của expo-image-picker nằm trong bộ nhớ đệm của app (hệ điều hành dọn); ảnh nén
  vẫn > 5 MB thì bị 413. Câu xin quyền trong app.json chỉ có hiệu lực ở bản build riêng, không ở Expo Go.
- Quét nhãn (hạng mục H): CHƯA thử với Gemini thật; bảng thử tay ở mục 5 còn trống. Số liệu trong test là nhãn mẫu
  điển hình do nhóm viết, chưa chép từ ảnh nhãn thật. Carb là số in trên nhãn, có thể gồm xơ (nhãn kiểu Mỹ), khác
  carb không gồm xơ của bảng thực phẩm; có ghi chú hiển thị trên món và trong tổng ngày. Natri và đường trên nhãn
  chưa lưu. Mô tả khẩu phần dạng chữ không được lưu vào nhật ký (dòng "khẩu phần trên nhãn" trống với món mới). Món
  từ nhãn ghi ml thì cộng theo số liệu trên 100 ml của nhãn, không quy đổi ml sang g. Lượt quét dùng chung với quét
  ảnh (10/ngày) và tính cả khi ảnh mờ / không phải nhãn. Ảnh vẫn rời hệ thống tới Google khi người dùng đồng ý.
- Agent ghi dữ liệu (hạng mục E): CHƯA thử với Gemini thật ngoài các lượt người dùng tự thử khi duyệt lát E2. Mô
  hình vẫn có thể truyền food_ref mà không hỏi (chỉ prompt chặn); gửi lại cùng tin thì món bị ghi trùng; 3 vòng gọi
  công cụ có thể không đủ khi vừa tra vừa ghi nhiều món. Gõ đúng tên một mục thì ghi theo trạng thái của mục đó
  (vd. "khoai tây" → VN "Khoai tây", nguồn không ghi rõ trạng thái); chỉ chặn được khi người dùng nói rõ đã nấu.
  Chỉ ghi được cho hôm nay; không ghi buổi tập (log_workout để lại cho tới khi có bảng nhật ký tập tự do).
- Bảng VN 2007 không có thực phẩm đã nấu chín; preparation chỉ gán khi tên ghi rõ (392/509 unknown).
- glucid (carb_g) không gồm xơ cho mọi nguồn; USDA carb_g = carbohydrate by difference − TDF (thiếu xơ → NULL).
  Xơ hai nguồn khác loại nên tổng xơ khi lẫn nguồn chỉ mang tính tham khảo.
- USDA: "cup" là chén đong Mỹ (~240 ml), không phải bát cơm; food_portion CHƯA dùng; không có tỷ lệ thải bỏ;
  năng lượng tính bằng hệ số Atwater riêng (không kiểm 4/9/4); cá ngừ 171986 tổng khối lượng 102,32 g.
- Foundation Foods chưa dùng (bản tải thiếu food.csv, food_nutrient.csv, food_portion.csv).
- Tra "cơm" kèm 2 dòng VN chỉ khớp một phần (Rau giền cơm, Cốm). Xếp hạng ứng viên SQL chưa xét vị trí từ khoá.
- Ngưỡng RAG 0,65 là tạm (một số câu giáp ranh 0,64–0,65). Kỹ thuật tập nay chỉ có hai chương NASM (bản OCR có
  lỗi chữ, vài đoạn trộn hai cột; trang trích dẫn là trang file cắt); chưa có tài liệu về lượng nước. Kho vẫn thiếu khuyến nghị dinh dưỡng cho người
  Việt Nam (Quyết định 2615/QĐ-BYT chưa có file dạng chữ để nạp); khuyến nghị dinh dưỡng hiện chỉ có WHO Healthy diet
  (người lớn nói chung) và ISSN (người tập luyện). NASM là giáo
  trình thương mại (có bản quyền; PDF nằm trong git ở data/knowledge/extra/, repo GitHub để Private). Quy tắc kỹ thuật động tác mới CHƯA thử với Gemini thật.
- LLM đôi khi không làm đúng quy tắc (không nêu trạng thái, gọi lại bằng tên người dùng gõ) — chỉ kiểm được
  bằng thử thật.
- Khớp tên món, quy tắc "MÓN ĂN CHẾ BIẾN, ĐỒ UỐNG" và quy tắc trích dẫn trong chính lượt (2026-11-10) mới kiểm
  bằng test và gọi công cụ trên DB dev (không LLM), CHƯA thử với Gemini thật; chưa đo tỷ lệ câu có khung nguồn
  đúng trước và sau khi sửa. Cảnh báo trích dẫn ở frontend là nhận diện bằng mẫu chữ: có thể sót trích dẫn viết
  kiểu khác, và chưa thử trên trình duyệt. Số trang trích dẫn của hai chương NASM là trang của file cắt (trang
  sách = trang_pdf + 160 cho chương 7, + 302 cho chương 13), người dùng đối chiếu sách sẽ thấy lệch.
- ESLint frontend lỗi sẵn ("nextVitals is not iterable"); kiểm tra frontend bằng tsc và next build.
- Bản quyền bảng 2007 (data/foods/README.md): ghi là dùng cho mục đích học tập của đồ án, có ghi nguồn Viện Dinh
  dưỡng (2007).
- Tiến độ: chưa có gợi ý cập nhật cân nặng trong hồ sơ từ lần đo mới nhất (mục tiêu calo vẫn tính theo cân
  nặng trong hồ sơ). Trung bình calo chỉ tính trên ngày có nhật ký nên thấp hơn thực tế nếu ghi thiếu bữa.
  Dashboard mới chỉ kiểm bằng tsc/next build, chưa thử trên trình duyệt; get_progress_summary chưa thử với
  Gemini thật.
- Quản trị (8a): trùng tên mới test bằng hai yêu cầu liên tiếp, CHƯA test bằng hai kết nối song song thật (cần
  commit dữ liệu ra ngoài transaction của test). Chưa có giao diện quản lý bài tập (nạp bằng CSV). Ô trạng thái
  sống/chín của dòng VN/USDA chỉ đọc trên giao diện (đổi được qua API). Quy tắc 17 chưa thử với Gemini thật.
- Món ăn ADMIN_MANUAL (70 món): món Việt chủ yếu dựa dữ liệu chuỗi nhà hàng ở Úc (Roll'd) và ứng dụng đếm calo,
  cộng blog Tu Farm (thứ cấp, chưa kiểm chứng) — độ chính xác thấp, không phải phân tích phòng thí nghiệm hay bảng
  thành phần chính thức; mỗi quán khác nhau (lượng bánh/cơm, thịt, nước dùng, đường, sữa đặc). Cơm tấm sườn chỉ
  có hai nguồn. Bánh tét 408 kcal/100 g và 5 dòng lệch Atwater chưa được kiểm lại. Khẩu phần chỉ nằm trong tên
  món (giả định); lookup_food tính sẵn số cho khẩu phần đó, nhưng chỉ khi khớp đúng tên và khi phần ngoặc bắt đầu
  bằng số và kết thúc bằng g/ml (món ghi khác thì không có dòng khẩu phần). lookup_food chỉ hiện nhãn
  "Quản trị viên nhập" kèm ghi chú nguồn, không phân biệt món ước tính với số liệu nhãn. Chưa test hai lần nạp
  song song thật (dựa vào unique index như 8a). Module thực phẩm dùng read_csv của services/training/seed.py.
- Tài liệu RAG (8b-1): chưa test hai kết nối lập chỉ mục song song thật (đã test unique index ở mức DB và đường
  409 qua API). python-multipart nhận và lưu tạm cả body trước khi endpoint kiểm giới hạn 20 MB (không chặn sớm
  theo header). Văn bản PDF test viết không dấu (font Helvetica trong PDF tạo bằng code). Lập chỉ mục chạy trong
  tiến trình uvicorn (BackgroundTasks), khởi động lại giữa chừng thì bản ghi thành failed/gian_doan và phải thử lại.
- Giao diện: frontend đã build lại sau lát 8b-1, nhưng CHƯA có ghi nhận thử trên trình duyệt cho dashboard, trang
  /admin (tab Thực phẩm, tab Tài liệu, xác nhận khi tắt tài liệu builtin, tải file lớn); mới kiểm bằng tsc/next
  build và gọi API trực tiếp.
- Hội thoại (8b-2): hội thoại được giữ vô thời hạn (chưa có chính sách lưu trữ).
- Bệnh lý (2026-11-23): cảnh báo là quy tắc thiết kế, CHƯA có nguồn lâm sàng và chưa được chuyên môn y tế duyệt
  (trừ ý muối có nguồn WHO, câu gốc dành cho người lớn). Không lọc bài tập hay món ăn theo bệnh. Chưa có
  trang xem/sửa hồ sơ: form onboarding không nạp dữ liệu cũ, muốn đổi bệnh phải làm lại onboarding (không tick gì ở
  phần bệnh thì giữ nguyên bệnh cũ). Tôn trọng bệnh lý và ghi chú trong chat phụ thuộc mô hình (quy tắc 20 CHƯA thử
  với Gemini thật). Ghi chú bệnh lý gửi tới Gemini mỗi lượt chat. Đồng ý chỉ lưu
  thời điểm, không lưu nội dung câu đồng ý hay phiên bản. Giao diện mới kiểm bằng tsc/next build, CHƯA thử trên
  trình duyệt; container frontend chưa build lại.
- Tập luyện (9a): FR13 và FR14 được đơn giản hoá có chủ đích — chưa có nhóm cơ, lưu ý an toàn riêng từng bài,
  ghi từng hiệp/lần/mức tạ; mỗi mục chỉ là một video YouTube kèm label. Chưa có theo dõi hoàn thành ngày, ghi số
  phút, gợi ý chương trình, công cụ chatbot (đã làm ở 9b/9d). Không kiểm link còn xem được (checked_on do người
  nhập điền). Hai lần nạp chạy cùng lúc không có khoá (ràng buộc UNIQUE sẽ báo lỗi). Trang /training chưa thử trên
  trình duyệt, container frontend chưa build lại sau 9a.
- Tập luyện (9b): chưa test hai kết nối đồng thời thật (mới dựa vào unique index, khoá FOR UPDATE và đường 409).
  minutes_done chụp lúc đánh dấu nên nạp lại lịch sau đó không cập nhật số phút đã lưu. Số ngày giảm chỉ phát hiện
  được khi có ngày đã đánh dấu vượt khoảng (không lưu số ngày lúc bắt đầu). Số phút là do người dùng tự đánh dấu,
  hệ thống không kiểm tra có xem video. Access log có id enrollment và số ngày trong đường dẫn (không có tên
  chương trình hay số phút). Trang tập luyện và thẻ dashboard chưa thử trên trình duyệt.
- Tập luyện (9d): recommend_program / get_training_summary và quy tắc TẬP LUYỆN CHƯA thử với Gemini thật; bộ đánh
  giá chưa có câu hỏi tập luyện. Câu trả lời "đã tập đều / mới bắt đầu" không được lưu (tải lại trang là mất). Luật
  chỉ phân biệt 2 level; vì các chương trình dự kiến đều weight_loss, người có mục tiêu khác giảm cân luôn thấy ghi
  chú "hiện chưa có chương trình riêng cho mục tiêu này". Hộp gợi ý chưa thử trên trình duyệt.
- Tập luyện (dữ liệu, ảnh xem trước): link YouTube có thể bị kênh gỡ hoặc đặt riêng tư bất cứ lúc nào; hệ thống
  không tự kiểm (ảnh lỗi chỉ hiện khối xám, nút vẫn mở link). Chưa có thời lượng từng video nên total_minutes,
  minutes_done của hai chương trình là null và thẻ dashboard hiện "chưa có dữ liệu thời lượng". Hai bài dùng lại
  link của nguoi-moi-14 trong toan-than-28 chưa được kiểm chứng bằng mắt, nhất là ngày 13 mục 4 (label "10 phút
  cánh tay và cơ bụng", trùng video với "10 phút tập bụng và cánh tay" ngày 1 của nguoi-moi-14). Ảnh xem trước tải
  thẳng từ i.ytimg.com (trình duyệt người dùng gửi IP tới Google, không gửi referrer); mới kiểm bằng tsc/next
  build, chưa thử trên trình duyệt.

- App di động (mobile/): HTTP chữ thường trên LAN (mật khẩu và token đi dạng chữ) — chỉ để thử ở nhà, không dùng
  Wi-Fi công cộng; token 30 phút, không có refresh token nên phải đăng nhập lại; kiểu dữ liệu chép tay từ
  frontend/src/lib nên có thể lệch khi web/backend đổi; chưa có test tự động trong repo; chưa build bản phát hành
  (EAS); thumbnail tải trực tiếp từ i.ytimg.com (IP người dùng gửi tới Google khi mở màn ngày tập); phải cài gói
  bằng --legacy-peer-deps. Chat: không streaming, chờ tới 60 giây, rời màn trong lúc chờ thì mất câu trả lời đang
  chờ (như web); Markdown chỉ phần hay gặp (bảng/HTML hiện thành chữ); hết lượt Gemini hiện câu 503.
  Chưa có: trang quản trị (chủ ý không làm), nút Dừng chương trình (backend và web chưa có), trang sửa hồ sơ đã đủ
  (web cũng chưa có).

### Hạn chế đã biết (chưa sửa)

1. **Danh mục "Chọn thêm bài tập" không lọc theo bệnh lý.** Trong `backend/services/training/personalization.py`
   (`build_daily_workout_plan`), `all_exercises` lấy từ `filter_safe_exercises(..., conditions=())`, đồng thời mở mọi
   dụng cụ và mức intermediate, nên luôn trả đủ 34/34 bài, giống nhau ở cả 5 tab. Người có bệnh tim mạch, tiểu đường
   (`metabolic`) hay cơ xương khớp vẫn thấy và thêm được Burpee, Jump Squat, Deadlift, Kettlebell Swing vào buổi
   tập. Danh sách AI gợi ý (`recommended_exercises`) thì có lọc theo bệnh lý, dụng cụ và mức (đã kiểm với 3 hồ sơ
   bệnh). Kiểm tra ngày 05/12/2026, đã kiểm bằng script trên fitai_test.
2. **Ghi chú bài tập chưa đúng sự thật hoặc quá mức.** Jump Squat ghi "tự động loại bỏ nếu có bệnh cơ xương khớp
   hoặc tim mạch", nhưng bài vẫn hiện trong danh mục của các hồ sơ đó (mục 1). Bird-Dog ghi "an toàn tuyệt đối".
   Chưa sửa. Kiểm tra ngày 05/12/2026, đã kiểm bằng script trên fitai_test.
3. **Tiểu đường dùng mã chung `metabolic`, chưa có cảnh báo nêu tên món ngọt.** Hồ sơ tiểu đường ghi Trà sữa trân
   châu và Chè đậu xanh chỉ nhận cảnh báo chung `metabolic_diet` ("chú ý lượng, loại carb"). Cảnh báo theo số liệu
   chỉ có carb tổng vượt 115% mục tiêu ngày (`habit_high_carb`, `health_rules.eating_habit_warnings`). Kiểm tra ngày
   05/12/2026, đã kiểm bằng script trên fitai_test.
4. **Đổi dụng cụ chỉ làm được ở onboarding hoặc qua chat** (công cụ `personalize_training`), chưa có trang chỉnh sửa
   trong giao diện. Ghi nhận ngày 05/12/2026; chưa kiểm bằng script trên fitai_test (nội dung là giao diện).
5. **Bài kéo xà đơn chưa được chọn dù hồ sơ có xà đơn** (chưa kết luận là lỗi). Ghi nhận ngày 05/12/2026; chưa kiểm
   bằng script trên fitai_test (các script ngày 05/12 chỉ thử hồ sơ không dụng cụ và hồ sơ có tạ đơn).
6. **Màn quét thông minh trên app (`mobile/src/app/scan-meal.tsx`) chưa giống LabelScan ở phần nhãn.** Các ô số
   liệu là số của LƯỢNG ĂN (tự đổi theo ô lượng ăn) và lưu qua `/meals/from-label` với `per_serving`,
   `serving_amount` = lượng ăn; LabelScan thì các ô là số in trên nhãn cho X g/ml, lượng ăn là ô riêng. Smart scan
   không trả `unit` (luôn lưu "g", kể cả nhãn ghi ml), `basis` (trên 100 hay theo khẩu phần) hay các ô chưa chắc;
   thiếu gam khẩu phần thì server tự đặt 100 g (`smart_vision._parse_nutrition_label`), không phân biệt được với nhãn
   ghi thật 100 g. Ngày 06/12/2026 mới chỉnh phần hiển thị (bỏ lặp "(19g) (19g)", nhãn "Lượng ăn (g)", khối xem
   trước dùng `labelPreview`); dòng "Nhãn ghi số liệu cho X + Sửa" chưa làm. Đọc code, chưa thử trên iPhone.
7. **`POST /meals/analyze-smart` chưa kiểm đồng ý gửi ảnh, chưa xoá EXIF/GPS (ảnh gốc gửi thẳng cho mô hình), chưa
   đếm lượt** (luồng quét cũ `/analyze-photo`, `/analyze-label` đều có qua `_accept_photo`). Dùng ở màn quét thông
   minh và nút đọc số cân (`ScalePhotoButton`) trên app. Hướng gộp sau: cho `analyze-smart` đi qua cùng cổng kiểm tra
   (`_accept_photo`: đồng ý, `sanitize_photo`, `reserve_scan`) và dùng `label_vision` cho nhánh nhãn. Ghi nhận ngày
   06/12/2026 khi đọc code; chưa sửa.

#### AI lập buổi tập hôm nay (`backend/services/training/ai_planner.py`)

Mã của Đông (commit fd0a59d), lấy về nhánh `thu-dong-ai-tap` qua cherry-pick. `GET /training/daily-plan` (mọi tab,
không chỉ "AI Tự động hôm nay") gọi `enhance_daily_plan_with_ai` sau kế hoạch theo quy tắc: LLM chọn 3–5 bài trong
danh mục đã lọc, code kiểm lại kết quả. Ghi nhận ngày 07/12/2026, khi đọc code và chạy test.

1. **Khối lượng nhiều hơn quy tắc cũ cho hồ sơ cần thận trọng.** Quy tắc cũ cho người có bệnh lý, từ 60 tuổi hoặc
   BMI dưới 18,5 tập 3 bài × 2 set, cường độ nhẹ. AI được chọn tối đa 5 bài × 3 set cho người có bệnh, từ 60 tuổi
   hoặc ở mức beginner (kể cả BMI từ 30, quy tắc cũ cho 4 bài × 3 set). Người BMI dưới 18,5, vận động vừa trở lên,
   không bệnh, dưới 60 tuổi không bị coi là cần thận trọng: tối đa 5 bài × 4 set, cường độ được lên "vừa". Bài vẫn
   lấy trong danh mục đã lọc theo bệnh lý, dụng cụ và mức (`filter_safe_exercises`). Kết quả LLM được kiểm lại: chỉ
   nhận id trong danh mục, bỏ trùng, kẹp số set 2–3 (thận trọng) hoặc 2–4. Chưa kẹp số bài và số set theo quy tắc
   cũ. **Quyết định giữ nguyên.**
2. **Dữ liệu gửi LLM (bên thứ ba: OpenRouter hoặc Google Gemini, theo `LLM_PROVIDER`) khi mở tab Tập luyện:**
   - hồ sơ: tuổi, giới tính, BMI và nhãn BMI, mục tiêu, mức vận động, mã bệnh lý, dụng cụ;
   - bữa ăn hôm nay: kcal, đạm, carb, béo đã ăn, mục tiêu kcal, tối đa 6 tên món (kể cả tên tự gõ);
   - buổi tập: tối đa 8 buổi trong 3 ngày gần nhất (tên, thời lượng, nhóm cơ);
   - không gửi: tên, email, chiều cao/cân nặng gốc, ghi chú bệnh lý.

   Không kiểm đồng ý trước khi gửi. Câu đồng ý hiện tại (`OnboardingForm.tsx`, `MEDICAL_NOTICE`) chỉ nói bệnh lý được
   gửi tới mô hình AI "khi bạn dùng chat". Chưa đếm lượt, chưa giới hạn số lần gọi.
3. **Dự phòng không báo người dùng.** Thiếu key, lỗi, hết hạn mức, timeout hay JSON hỏng thì trả kế hoạch quy tắc.
   Backend có trả `ai_generated`, nhưng web và app không đọc, nên giao diện vẫn ghi "AI gợi ý". Mỗi tab chưa có cache
   có thể chờ tối đa 25 giây (`AI_PLANNER_TIMEOUT_SECONDS`, trước 07/12/2026 là 10 giây, xem mục 7). Lần lỗi không được cache nên mỗi lần đổi tab lại chờ.
   JSON hỏng thì quay về quy tắc mà không ghi log.
4. **Cache.** Khoá là (người dùng, tab, mã băm của hồ sơ + bữa ăn hôm nay + buổi tập). Khoá không gồm dụng cụ gõ
   thêm (`equipment_text`) và thời lượng buổi tập (thời lượng vẫn có trong prompt). Kcal và các chất chỉ làm tròn
   0,1, không chia nhóm, nên thêm bất kỳ món nào (kể cả món nhỏ) cũng gọi LLM lại. Cache nằm trong bộ nhớ tiến trình
   (tối đa 256 mục), mất khi khởi động lại backend, không dùng chung giữa các worker.
5. **Chất lượng kết quả.**
   - Không kiểm cân bằng nhóm cơ: LLM có thể chọn lệch, ví dụ toàn bài chân.
   - Lời giải thích do LLM viết; chỉ chặn câu hứa giảm cân hoặc nêu số kcal đốt. Khi bị chặn thì dùng câu của quy
     tắc, có thể ghi số bài/set khác với kế hoạch AI.
   - "Chưa ăn" nghĩa là chưa ghi nhật ký. Prompt yêu cầu ưu tiên kế hoạch nhẹ khi chưa ăn hoặc ăn dưới ~35% mục tiêu,
     nên người không ghi bữa ăn có thể luôn nhận kế hoạch nhẹ (đây là chỉ dẫn trong prompt, code không ép).
6. **Mức kiểm thử.** Mới kiểm bằng test với LLM giả (`backend/tests/test_ai_daily_planner.py`) và một tài khoản không
   bệnh. Chưa kiểm bằng LLM thật với hồ sơ có bệnh.
7. **LLM chậm, đã nới thời gian chờ (07/12/2026).** Backend dùng OpenRouter `qwen/qwen3.7-flash` (reasoning low).
   Một lượt lập kế hoạch tập đo được khoảng 13 giây (12,8 s ngày 07/12/2026; lần đo sau khi nới là 21,0 s, sát mức
   25 s), vượt mức 10 giây cũ, nên trước đó
   planner luôn rơi về kế hoạch quy tắc và app (timeout 10 s) báo "Không tải được giáo án AI hôm nay". Đã nới:
   - `AI_PLANNER_TIMEOUT_SECONDS` 10 → 25 s; `MEAL_SAFETY_AI_TIMEOUT_SECONDS` (GET /meals/summary) 8 → 20 s.
   - App: `DAILY_PLAN_TIMEOUT_MS` 35 s, `MEAL_SUMMARY_TIMEOUT_MS` 25 s (`mobile/src/config.ts`); mặc định chung vẫn
     10 s. Hết thời gian chờ thì planner hiện "Giáo án AI đang tải lâu hơn bình thường, vui lòng thử lại."
   - Web: proxy `/api` của Next (`experimental.proxyTimeout`, `frontend/next.config.ts`) 30 → 60 s.

   Vẫn còn: lần đầu mở mỗi tab (hoặc khi bữa ăn/buổi tập đổi, hoặc sau khi backend khởi động lại) phải chờ khoảng
   13 giây hoặc hơn; kế hoạch dự phòng không được cache nên LLM lỗi hay chậm quá 25 s thì lần sau lại chờ.

## 7. Việc còn lại (thứ tự dự kiến)
1. Thử trên trình duyệt: dashboard, /admin tab Thực phẩm và tab Tài liệu (tải lên, lập chỉ mục, xem trước, bật/tắt,
   xoá); thử get_progress_summary, một dòng ADMIN_MANUAL qua lookup_food và search_knowledge có tài liệu tải lên
   với Gemini thật (vài lượt).
   Thêm: tab Hội thoại (8b-2), nút xoá phiên trong chat, trang /training (gợi ý, bắt đầu, đánh dấu, tập lại) và
   thẻ Tập luyện tuần này sau khi build lại frontend, ảnh xem trước trên trang ngày tập (cả màn hẹp và ảnh lỗi);
   vài câu hỏi tập luyện với Gemini thật (recommend_program, get_training_summary).
2. Dữ liệu tập luyện: kiểm chứng bằng mắt hai video dùng chung (toan-than-28 ngày 5 và ngày 13), điền
   duration_min (và kênh nếu muốn) cho 43 video rồi nạp lại; định kỳ kiểm link còn xem được.
3. Món ăn thủ công: thử với Gemini thật các câu "bún bò huế / bún bò / phở bò / cơm tấm / trà sữa / cháo trắng
   bao nhiêu calo" (có gọi lookup_food trong lượt, có khung nguồn, nêu số khẩu phần giả định, hỏi lại khi chỉ chứa
   từ khoá) và một câu kiến thức hỏi lại lần hai (có gọi search_knowledge lại, không chép trích dẫn cũ; cảnh báo
   frontend hiện đúng lúc). Kiểm lại bánh tét và 5 dòng lệch Atwater (sửa bằng --update-existing nếu cần); tìm
   nguồn tốt hơn cho món Việt (ưu tiên nguồn Việt Nam đã công bố) và thêm nguồn cho cơm tấm sườn; xem tên trùng
   giữa dòng "(Tu Farm)" và VN 2007.
   Quản trị bài tập của FR19 (hiện nạp bằng CSV) chưa xếp lát.
4. Gợi ý cập nhật cân nặng trong hồ sơ từ lần đo mới nhất (chỉ dạng gợi ý, người dùng xác nhận; chưa chốt cách làm).
5. Chính sách lưu trữ hội thoại (hiện giữ vô thời hạn).
6. Chốt mô hình cho demo (hiện gemini-2.5-flash, giới hạn ~20 lượt/ngày/mô hình ở gói miễn phí).
7. Đóng gói: README ở thư mục gốc đã có (commit e4dadd0); còn lại là thử chạy từ đầu trên máy khác theo README.
8. Tạo bản v2 của bộ đánh giá: cập nhật hành vi mong đợi C04/C08/C09/C10, câu phở bò C05 (và D01) theo 70 món
   ADMIN_MANUAL và cách khớp tên mới, D03 (squat, nay có NASM), nguồn kỳ vọng A06; thêm nhóm câu hỏi món chế biến
   (phở bò, bún bò Huế, cơm tấm, trà sữa, bánh tét, cháo trắng) và câu kiểm trích dẫn khi hỏi lại cùng chủ đề;
   giữ nguyên v1 ở eade8b0 làm mốc, rồi đo lần 2 và so với mốc eade8b0, gồm tỷ lệ câu có khung nguồn đúng. Có
   thể thêm câu đánh giá cho tiến độ, dòng quản trị viên nhập và tập luyện (gợi ý chương trình, tiến độ tập).
9. Bệnh lý: thử trên trình duyệt (onboarding bước Sức khỏe với 7 mã, banner hai trang và dòng nguồn), thử quy tắc 20 với
   Gemini thật (nhắc gặp bác sĩ, không theo yêu cầu trong ghi chú); cân nhắc trang xem/sửa hồ sơ; gộp migration
   nếu gộp nhánh telegram (xem mục 1).
10. Báo cáo đồ án (bảng "Trạng thái thực hiện" ở SPEC.md mục 4 là căn cứ phạm vi).
11. App di động: lát 0–7g và chat ĐÃ XONG (2026-11-27, xem mục 2); app đã đồng bộ với web trừ trang quản trị
    (chủ ý không làm). Còn lại: gộp nhánh app-dong-bo-web vào main; nâng expo/expo-router bằng
    `npx expo install --check -- --legacy-peer-deps` (expo-doctor 19/20) rồi chạy lại tsc/expo-doctor/export và thử
    lại trên điện thoại; cân nhắc đưa các phép kiểm hàm thuần bằng Node (markdown, safeHttpUrl, onboarding, biểu
    đồ) vào repo làm test tự động cho mobile; nếu muốn nút Dừng thì phải thêm endpoint ở backend trước (vd. POST
    /training/enrollments/{id}/abandon, kèm test) rồi mới làm ở web và app. Việc nhỏ ở web/backend phát hiện khi làm app — ĐÃ XONG (2026-11-27,
    nhánh sua-loi-nho, đã thử tay):
    (1) nhận xét tuần (services/progress.py: weekly_notes) không chèn lại cảnh báo đã có trong health_warnings,
    chỉ còn nhận xét số liệu; schema/API không đổi, web và app không phải sửa;
    (2) form thêm món trên web (frontend/src/components/meals/AddMealForm.tsx) hiện đúng nguồn (source.title do
    server trả) và đơn vị theo từng món (VN 2007: phần ăn được; USDA: dữ liệu thực phẩm Mỹ; khác: trên 100 g).
    Còn lại: lỗi ESLint "nextVitals is not iterable" có từ trước (cấu hình ESLint, chưa sửa; next build vẫn
    xong, kiểm frontend bằng tsc và next build).
12. Lấy từ bạn, đợt 2 (nhánh lay-tu-ban-2, kế hoạch đã duyệt 2026-11-30): F duyệt danh mục ĐÃ XONG (F1–F4).
    G quét ảnh món ăn ĐÃ XONG phần code (G1–G6, và G7–G12 sau khi thử ảnh cơm tấm: so dấu khi tìm, 60 mục USDA đã
    nấu, tách thành phần, tự chọn mục cho quét ảnh, khẩu phần mặc định, tổng kcal; xem mục 2): chỉ Gemini, không OpenRouter; không ô ghi chú; chọn món
    qua resolve.py; xoá EXIF/GPS và thu nhỏ ở server, web thu nhỏ bằng canvas; đồng ý ở photo_consent_at, rút lại
    được; 10 lượt/ngày và 5 MB; lỗi chỉ trả câu chung. CHƯA thử với Gemini thật (mọi test dùng mô hình giả): người
    dùng thử tay trên web và app, commit rồi gộp lay-tu-ban-2 vào main. Khi gộp: build lại image backend (Pillow) và
    `alembic upgrade head` trên DB của máy chạy (migration 7b2e9c4d1f30).
    H nhận diện nhãn dinh dưỡng ĐÃ XONG phần code (H1–H5c, tài liệu H6; nhánh nhan-dinh-duong, xem mục 2). CHƯA thử
    với Gemini thật: người dùng thử tay theo bảng ở mục 5 (để trống, người dùng tự điền). Khi gộp: `alembic upgrade
    head` trên DB của máy chạy (migration 1b04275102ac). Làm sau: lưu natri và đường; gợi ý khẩu phần từ hướng dẫn
    sử dụng trên bao bì; thực phẩm cá nhân (lưu sản phẩm để tìm lại và ghi nhanh, như app tham khảo); chép số liệu
    từ ảnh nhãn thật vào test sau khi thử tay. Không lấy: flower water fill, thanh tab và
    đăng nhập mới, nhật ký tập tự do, hình tư thế hoạt ảnh, mọi migration của bạn (kể cả migration gộp
    b9e414a10e2f).
Đã bỏ có chủ đích: gợi ý thực đơn / thay món (FR10–11 ngoài phạm vi) và bộ lọc câu hỏi y khoa riêng bằng code
(FR7 đáp ứng bằng quy tắc prompt, dòng cảnh báo dưới ô nhập và nhóm câu hỏi E).
Thứ tự trên là dự kiến của người dùng; chi tiết từng lát chưa chốt (chưa chắc).

## 8. Ghi nhận đóng góp

Một số phần được chép tay (đọc bằng `git show friend/main:<đường dẫn>`, không merge, không cherry-pick) từ nhánh
của bạn cùng nhóm: repo **Coxiety/FitAiHelper** (remote `friend`, nhánh `friend/main`). Mỗi commit trên main ghi
nguồn gốc trong thân commit; bảng dưới dùng để ghi nhận trong báo cáo đồ án.

| Commit nguồn | Tác giả, ngày | Nội dung ở nhánh bạn | Đã đưa vào main | Khác so với bản gốc |
|---|---|---|---|---|
| `f097112` | Hai Dong Nguyen, 2026-11-21 | `HEALTH_METRICS_REFERENCES`, `calculate_bmi_asia_category`, `HealthMetricsCard`, `data/knowledge/health_metrics_references.md` | 46b3c3b (backend), efedb44 (web, app); nhánh lay-tu-ban | Giữ `health_warnings` của main (bản bạn đã bỏ); nhãn 23–24,9 là "Có nguy cơ" thay cho "Thừa cân" (cả trong công thức của nguồn `bmi_asia`); nhãn châu Á có trong calc_body_metrics; thẻ dựng lại theo kiểu thẻ hiện có, có cả bản app; không thêm endpoint `/profile/metrics/references`; không chép file .md, căn cứ ghi ở docs/CHI_SO_CAN_CU.md mục b2 |
| `f097112` | Hai Dong Nguyen, 2026-11-21 | Bài thở và giãn cơ có hướng dẫn (`GuidedRoutinesSection`, `PoseIllustration`, `data/guidedRoutines.ts`) | 5a84448 (web), lát D2 (app); nhánh lay-tu-ban | Bỏ nút "Lưu buổi tập" và logMinutes; bỏ badge/accentColor (dùng màu sẵn có); câu khẳng định sức khỏe viết lại trung tính (benefit → useWhen); hai câu chuẩn bị sửa nhỏ ("cơ hoành" → "bụng"; "chuyển sang bước kế tiếp" → "bấm Tạm dừng"); giữ nguyên safetyTip, các bước, nhịp thở và nét vẽ tư thế; bộ đếm viết lại bằng hàm thuần (bản gốc gọi setState lồng nhau); bước chỉ đánh dấu xong khi đếm hết giờ; thêm bản app; nhãn "Nội dung do nhóm soạn, chưa có nguồn"; không cảnh báo theo bệnh |
| `d28bcc7` | Coxiety, 2026-11-14 | Agent ghi dữ liệu (`services/agent_actions.py`: log_meal, log_body_metric, log_workout) | 0aa9816 (dịch vụ), 5561205 (công cụ, prompt), lát E4 (dòng "Đã ghi" trên web, app); nhánh lay-tu-ban | Lấy ý tưởng, viết lại: chỉ log_meal và log_body_metric (**log_workout để lại**: chưa có bảng nhật ký tập tự do); không dùng `resolve_best_food` (bản gốc tự chọn nghĩa đầu tiên và tự ghi số nguyên liệu sống), chỉ ghi khi đúng một mục chắc chắn, còn lại hỏi lại kèm food_ref; không trả lỗi gốc `{exc}` cho mô hình; không đè im lặng số đo hôm nay; meal_type lạ bị từ chối (bản gốc đổi thành "phu"); không tự commit (bản gốc commit giữa lượt chat); kèm health_warnings và cách sửa; giới hạn số lần ghi mỗi lượt; sửa quy tắc 13, 16 (bản gốc vẫn nói "công cụ chỉ đọc") và thêm quy tắc 21. Theo lựa chọn của người dùng: agent ghi thẳng, không có bước xác nhận bắt buộc |
| `4e8dafb` | Hai Dong Nguyen, 2026-11-29 | Duyệt danh mục thực phẩm (`GET /foods/browse` trong api/routers/foods.py; duyệt trong `FoodSearch` của app và `AddMealForm` của web) | bf499bf (backend), 38fa4e9 (web), e9f4cee (app); nhánh lay-tu-ban-2 | Lấy ý tưởng và tham số (group, page, page_size ≤ 50, danh sách nhóm), viết lại: bỏ tham số q (tìm theo tên vẫn qua search_foods, giữ xử lý từ nhiều nghĩa và nguyên liệu sống); danh sách nhóm có số mục; mỗi mục kèm nguồn và ghi chú nguồn qua `_item()`, match="browse" thay cho "exact" (bản gốc gắn mọi mục duyệt là "đúng tên"); lỗi DB trả câu chung; giao diện dựng trên AddMealForm và add-meal.tsx hiện có (giữ các sửa lỗi nhỏ và header iOS tự vẽ), không lấy luồng ghi bữa ăn gộp của bản gốc |
| `6bd9281`, `4e8dafb` | Hai Dong Nguyen, 2026-11-28 / 2026-11-29 | Quét ảnh món ăn (`services/meal_vision.py`: prompt nhận diện món, giới hạn số gam, câu "ảnh 2D"; `POST /meals/analyze-photo`; màn `mobile/src/app/scan-meal.tsx` với expo-image-picker, danh sách sửa được) | d0a6585, 1569786, b2ba98e (backend), lát G4 (web), G5 (app), G6 (docs); nhánh lay-tu-ban-2 | Chép prompt nhận diện món (rút gọn, bỏ phần nhãn dinh dưỡng để làm ở hạng mục H, thêm câu bỏ qua chữ trong ảnh), cách kẹp số gam và câu "ảnh 2D chỉ tương đối". Viết lại: chọn món qua services/foods/resolve.py thay cho `resolve_best_food` (bản gốc tự chọn nghĩa đầu / tự lấy số nguyên liệu sống); chỉ Gemini, bỏ OpenRouter; bỏ ô ghi chú người dùng ghép vào prompt; thêm đồng ý gửi ảnh (photo_consent_at), đếm lượt mỗi ngày (meal_photo_scans), làm sạch ảnh bằng Pillow (xoá EXIF/GPS, thu nhỏ; bản gốc gửi nguyên ảnh), chặn log DEBUG của Pillow; lỗi chỉ trả câu chung (bản gốc trả `str(exc)` của RuntimeError); mô hình thay được bằng mô hình giả để test; quét là thẻ thứ ba trong màn thêm món (web và app) thay cho màn scan-meal riêng; không lấy migration nào của bạn |
| `4e8dafb` | Hai Dong Nguyen (Coxiety), 2026-11-29 | Nhận diện nhãn Nutrition Facts (`services/meal_vision.py`: loại ảnh `nutrition_label`, `_parse_nutrition_label`; `POST /meals/from-label`; migration `c5e9f1a4b208` cho food_id NULL + `custom_food_name`; biểu mẫu nhãn trong `mobile/src/app/scan-meal.tsx`) | 673d69c, 145ec61, 0797833, a33cd2c, bf80334 (backend), 3112473, 91ab285, f131a39 (web), 5342f33, 6d32b89 (app); nhánh nhan-dinh-duong | Học lại: biểu mẫu sửa được trước khi lưu, số không in thì để trống thay vì bịa, đổi kJ sang kcal; giống bản gốc: ghi thẳng vào nhật ký (food_id trống), không lưu thành thực phẩm. Làm khác: endpoint đọc nhãn riêng (`/meals/analyze-label`, prompt chỉ chép số) thay cho một prompt tự phân loại mọi loại ảnh; server tự quy đổi và tự tính số liệu phần ăn (bản gốc tin số app tính); không tự đặt 100 g khi thiếu khẩu phần; ràng buộc DB cho món từ nhãn; migration riêng `1b04275102ac` (không dùng `c5e9f1a4b208`, tránh hai head); sửa lượng ăn tính lại từ số trên 100 lưu trong dòng nhật ký thay vì nhân tỷ lệ số đã làm tròn |
| `dd1b41f` | Hai Dong Nguyen / Coxiety | Bố cục Tổng quan (hàng trên hai cột: lời chào và số liệu hôm nay \| calo theo ngày; hàng giữa chỉ số sức khỏe; hàng dưới cân nặng, báo cáo tuần, tập luyện) và hai khối trong `HealthMetricsCard`: thang phân loại BMI có nút Châu Á / Quốc tế, thanh phân bổ macro theo Atwater; bảng căn cứ có nút ẩn | nhánh giao-dien-tong-quan (chưa commit) | Chỉ tham khảo bố cục và khối hiển thị, viết lại bằng tay; KHÔNG lấy bảng màu, serif, hình cánh hoa, hình nền. Ngưỡng thang lấy từ API (`bmi_scales` do backend trả, test khớp với hàm phân loại) thay vì viết cứng ở giao diện; mức 23–24,9 châu Á là "Có nguy cơ" (bản gốc ghi "Thừa cân" nên huy hiệu không khớp mức nào, hiện xám); màu là token của dự án; giữ 4 StatCard thay cho sơ đồ cánh hoa; không có nút Telegram; app chỉ thêm hai khối vào thẻ Chỉ số cơ thể |

- **Căn cứ chỉ số (hạng mục A):** phần nguồn trong `HEALTH_METRICS_REFERENCES` lấy từ Coxiety/FitAiHelper và
  **chưa được nhóm kiểm lại**; theo quyết định của người dùng (2026-11-29) giữ nguyên tên, mã, năm, liên kết, không
  gắn nhãn "chưa kiểm được nguồn" trên giao diện. Kết quả mở thử từng liên kết (WHO TRS 894 lỗi 404, IRIS lỗi 403,
  ISBN của FAO khác cách viết, trang Harvard không nhắc NIDDK) ghi ở docs/CHI_SO_CAN_CU.md mục b2.
- Các phần khác ở nhánh bạn (USDA đầy đủ, dịch máy, nhật ký tập tự do, Telegram, phân loại ý định, giao diện mới)
  chưa đưa vào main.

### Lát A1 (nhánh thử `thu-merge-dong`, commit 78bb21d; phần đồ mặn chưa commit): cảnh báo kiêng cữ / dị ứng theo từ khoá

Sửa trực tiếp code của Đông (Coxiety/FitAiHelper@62f82ff) trong `backend/services/health_rules.py`
(`_ALLERGEN_GROUPS`, `dietary_allergen_warnings`). Chưa đụng phần AI (`meal_safety_ai.py`) và chưa thêm bước đồng ý.

- **Bản của Đông:** bỏ dấu cả tên món lẫn điều người dùng khai rồi so chuỗi, nên báo nhầm: kiêng "cá" khớp "Cà phê",
  "Cà chua"; ăn chay khớp "Bơ", "Bánh bò"; "sò" khớp "Sô cô la"; "ốc" khớp "Óc heo".
- **Tên món:** giữ dấu, chỉ khớp nguyên từ hoặc nguyên cụm từ, không khớp chuỗi con. Từ khoá phía món viết lại có dấu
  (tôm, cua, ghẹ, mực, bạch tuộc, ốc, sò, ngao, nghêu, hàu, cá, chả cá, nước mắm, mắm tôm…), giữ từ tiếng Anh. Thịt
  bò khớp theo cụm ("thịt bò", "phở bò", "bò kho"…) chứ không theo chữ "bò" đứng riêng, để tránh "Bánh bò".
- **"Hải sản"** kích hoạt cả nhóm hải sản có vỏ lẫn nhóm cá.
- **Điều người dùng khai (điểm 1, đã chốt):** so từng từ; từ gõ CÓ dấu phải trùng có dấu, từ gõ KHÔNG dấu so với từ
  khoá đã bỏ dấu. Nhờ vậy "hai san", "tom" vẫn dùng được, còn "kiêng cà phê" không kích hoạt nhóm cá.
  Rủi ro: gõ không dấu vẫn mơ hồ ("ca phe" kích hoạt nhóm cá, "oc heo" kích hoạt nhóm có vỏ).
- **Cụm người dùng tự gõ (điểm 2, đã chốt):** tách theo dấu phẩy, chấm phẩy, gạch chéo, xuống dòng; bỏ từ đệm (dị
  ứng, kiêng, không, ăn…). Cụm có dấu khớp nguyên cụm có dấu với tên món. Cụm không dấu từ 3 ký tự trở xuống chỉ dùng
  để tìm nhóm. Cụm không dấu dài hơn 3 ký tự khớp nguyên từ với tên món đã bỏ dấu. **Rủi ro:** "hanh" (ý là hành)
  khớp cả "Hạnh nhân rang"; gõ có dấu "hành" thì không nhầm.
- **Nội dung cảnh báo:** trung tính, nêu từ đã khớp và điều người dùng khai, ví dụ `Món "Tôm biển" có từ "tôm" trùng
  với điều bạn khai: hải sản`, kèm câu "chỉ dựa trên tên món và chỉ để tham khảo; hãy xem thành phần thực tế của
  món"; liệt kê tối đa 3 món, phần còn lại ghi "(và N món khác)". Bỏ câu khuyên "hỏi bác sĩ" của bản gốc.
- **Giới hạn:** chỉ dựa trên TÊN món, không biết thành phần thật (món tên chung như "Hủ tiếu", "Lẩu Thái" không được
  báo). Tên ghép vẫn có thể báo nhầm ("Trứng gà" với người ăn chay, "Gà chay", "Sữa đậu nành" với nhóm sữa). Cách bỏ
  dấu khác nhau giữa kiểu cũ và kiểu mới ("hoà" và "hòa") không được quy về một.
- **Giao diện:** gắn lại `HealthNotice` (đọc `summary.health_warnings`) ở trang Nhật ký ăn uống web
  (`MealLogView.tsx`) và tab Bữa ăn của app (`(tabs)/meals.tsx`), vì commit `2863f83` của Đông đã bỏ.
- **Test:** `backend/tests/test_allergen_keywords.py` (26 trường hợp, không cần DB).
- **Cảnh báo món mặn (`habit_high_sodium`, `eating_habit_warnings`):** bản của Đông bỏ dấu rồi so chuỗi với
  `_SALTY_PROCESSED_HINTS`, nên "Gạo trắng nấu chín (cơm, không muối)" bị báo vì có chữ "muoi". Nay dùng cùng cách
  tách từ giữ dấu như trên (hàm `_is_salty_food`): bỏ qua các từ thuộc cụm phủ định ("không muối", "ít muối",
  "giảm muối", "không mặn", "ít mặn", "nhạt") rồi mới khớp từ khoá mặn theo từ/cụm nguyên vẹn. Từ khoá viết lại có dấu
  (muối, mắm, mặn, xúc xích, lạp xưởng, thịt nguội, mì tôm, mì gói, chả lụa, giò lụa, cá khô, mực khô, tôm khô, khô
  bò…). Chữ ký hàm, id, domain, codes, nội dung cảnh báo giữ nguyên. Bỏ hai hàm bỏ dấu `_norm_vn`, `_has_phrase` vì
  không còn chỗ dùng. Giới hạn: vẫn chỉ theo tên món; phủ định ở chỗ khác ("Dưa muối, rửa sạch cho bớt mặn") không
  được hiểu. Test: `backend/tests/test_salty_food_warnings.py` (không cần DB).
- **Sửa lỗi cache AI (`backend/services/meal_safety_ai.py`, chưa commit):** giữ nguyên thiết kế của Đông (cache
  trong bộ nhớ `_RISK_CACHE`, gọi trong `daily_summary` và agent `log_meal`, chưa có bước đồng ý, vẫn gửi cả bệnh
  lý). Chỉ sửa 3 điểm:
  - Bản gốc lưu cả kết quả rỗng khi JSON hỏng vào cache, nên món đó không bao giờ được kiểm lại tới khi khởi động
    lại backend. Nay chỉ lưu khi AI trả JSON đúng dạng (có `allergen_suspects` hoặc `habit_suspects`, giá trị là
    danh sách, kể cả danh sách rỗng). Lỗi, timeout, hết hạn mức, JSON hỏng hoặc sai dạng thì không lưu, lần sau gọi
    lại LLM.
  - Lỗi được ghi log mức warning (trước là debug), chỉ gồm tên lớp lỗi và loại `timeout` / `quota` / `parse` /
    `other`; không ghi tên món, điều kiêng, bệnh lý. Loại `quota` đoán theo tên lớp lỗi hoặc chữ "429", "quota",
    "rate limit" trong lỗi, nên có thể sót nếu nhà cung cấp báo khác.
  - Timeout tăng từ 4,5 lên 8 giây, đặt thành hằng số `MEAL_SAFETY_AI_TIMEOUT_SECONDS`.
  - Còn nguyên các vấn đề đã nêu: gửi dữ liệu sức khoẻ cho AI khi chưa có bước đồng ý, gọi AI ở mỗi lần
    `GET /meals/summary`, cache mất khi khởi động lại, chưa giới hạn lượt gọi mỗi ngày; khi AI lỗi người dùng không
    thấy thông báo "chưa kiểm tra được".
  - Test: `backend/tests/test_meal_safety_ai_cache.py` (16 trường hợp, LLM giả, không cần mạng hay DB).
