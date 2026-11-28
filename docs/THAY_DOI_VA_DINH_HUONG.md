# FitAI — Tổng hợp Thay đổi, Tài liệu Sử dụng & Hướng phát triển

> **Tên đề tài:** *Xây dựng ứng dụng tư vấn về thể dục và dinh dưỡng*  
> **Định hướng cốt lõi:** Chuyển từ trọng tâm chatbot sang **Ứng dụng tư vấn trực quan (*App-first*, không phụ thuộc chat, không dùng video) + Hệ thống Retrieval dữ liệu hỗn hợp có căn cứ khoa học**.

---

## 1. Những thay đổi chính (Giai đoạn 1 → Giai đoạn 2)

- **Chuyển dịch kiến trúc sản phẩm sang App trực quan:**
  - Giảm phụ thuộc vào khung hội thoại chat; toàn bộ tác vụ chính (xem chỉ số sức khỏe, tra cứu món ăn, ghi bữa ăn/cân nặng, tập luyện cơ bản) thao tác trực tiếp trên giao diện Web `Next.js 15`.
  - Cập nhật sơ đồ kiến trúc tổng quát 3 tầng + Dual Retrieval tại `docs/images/fitai_overall_architecture.png` (thay thế 2 sơ đồ định tuyến chatbot cũ).
- **Minh bạch hóa căn cứ khoa học cho toàn bộ chỉ số cơ thể:**
  - Bổ sung hệ thống trích dẫn nguồn y – dinh dưỡng chuẩn hóa vào `backend/services/metrics_service.py` và `data/knowledge/health_metrics_references.md`.
  - Nâng cấp giao diện `HealthMetricsCard.tsx` trên Dashboard hiển thị **BMI chuẩn châu Á–TBD** song song **WHO Quốc tế**, **BMR**, **TDEE**, mục tiêu calo, phân bổ macro kèm công thức và nguồn tham chiếu cụ thể.
- **Xây dựng hướng dẫn tập thở & giãn cơ từng bước không dùng video:**
  - Thêm dữ liệu và giao diện trực quan tại `frontend/src/data/guidedRoutines.ts`, `PoseIllustration.tsx` và `GuidedRoutinesSection.tsx`.
  - Hướng dẫn **Thở 4-7-8**, **Box Breathing (4-4-4-4)** và các động tác giãn cơ/mobility theo từng bước bằng **đồ họa vector (`SVG`) + bộ đếm nhịp thời gian thực**, cho phép lưu ngay thành buổi tập (`workout_logs`).
- **Chuẩn hóa độ chính xác Retrieval thực phẩm (`8,372` món):**
  - Tinh chỉnh pipeline `lookup.py` tách rõ trạng thái `RAW` / `COOKED` / `DRIED`, khắc phục lỗi hồi quy `"300g tôm hùm"` (từ nhầm `"Tôm khô" 1,041 kcal` về món nấu chín `267.0 kcal`).
  - Áp dụng cổng tin cậy dịch máy cục bộ `OPUS-MT` (`FOOD_NMT_MIN_CONFIDENCE = 0.55`) để chặn các bản dịch nhiễu.
- **Mở rộng nhận diện bữa ăn 2D & Dual LLM Provider:**
  - Cấu hình linh hoạt `LLM_PROVIDER` (hỗ trợ OpenRouter `qwen/qwen3.7-flash` và Gemini), kết hợp `meal_vision.py` luôn đối chiếu lại `lookup_food` trên DB và đính kèm cảnh báo sai số ảnh 2D.

---

## 2. Tài liệu & Nguồn dữ liệu sử dụng

### 2.1. Tài liệu khoa học căn cứ cho chỉ số sức khỏe (`health_metrics_references.md`)
- **BMI Quốc tế:** WHO (2000), *Obesity: Preventing and Managing the Global Epidemic*, Technical Report Series No. 894 (`<18.5 / 18.5–24.9 / 25.0–29.9 / ≥30.0`).
- **BMI Châu Á – Thái Bình Dương:** WHO WPRO / IASO / IOTF (2000), *The Asia-Pacific Perspective: Redefining Obesity and Its Treatment*, ISBN `978-0957708211` (`<18.5 / 18.5–22.9 / 23.0–24.9 / ≥25.0`).
- **BMR (Chuyển hóa cơ bản):** Mifflin M.D. et al. (1990), *"A new predictive equation for resting energy expenditure in healthy individuals"*, *Am J Clin Nutr* 51(2):241–247, DOI `10.1093/ajcn/51.2.241`.
- **TDEE & PAL (Nhu cầu năng lượng):** Joint FAO/WHO/UNU Expert Consultation (2004), *Human Energy Requirements*, FAO Food & Nutrition Technical Report Series No. 1, ISBN `978-92-5-105212-9`.
- **Ngưỡng sàn calo an toàn (`1,200 kcal` nữ / `1,500 kcal` nam):** Harvard Health Publishing (*Calorie counting made easy*) & NIH / NIDDK.
- **Khuyến nghị Protein (`1.6–2.0 g/kg`):** Aragon A.A. et al. (2017), *ISSN Position Stand: Diets and Body Composition*, *J Int Soc Sports Nutr* 14:16, DOI `10.1186/s12970-017-0174-y`.
- **Phân bổ Fat/Carb & Quy đổi năng lượng Atwater (`4 / 9 / 4 kcal/g`):** National Academies / Institute of Medicine (IOM), *Dietary Reference Intakes (AMDR)* (`20–35%` fat, `45–65%` carb).
- **Khuyến nghị vận động (`150–300 phút/tuần` vừa, `≥2 ngày` sức mạnh):** WHO (2020), *WHO Guidelines on Physical Activity and Sedentary Behaviour*, ISBN `978-92-4-001512-8`.

### 2.2. Kho dữ liệu thực phẩm (`PostgreSQL` — `8,372` món)
- **Dữ liệu Quốc tế:** `USDA_SR_LEGACY_2018` (`7,793` món — nguyên liệu và món đã qua chế biến nhiệt).
- **Dữ liệu Việt Nam:** *Bảng thành phần thực phẩm Việt Nam 2007* — Viện Dinh dưỡng / Bộ Y tế (`VN2007`, `509` món, file gốc `data/knowledge/raw/vn_food_composition_2007_vi.pdf`).
- **Dữ liệu bổ sung:** `ADMIN_MANUAL` (`70` món Việt hỗn hợp và đồ uống do quản trị viên chuẩn hóa).

### 2.3. Kho tri thức Vector RAG (`ChromaDB` — `134` chunks nền)
- `data/knowledge/raw/who_physical_activity_sedentary_2020_en.pdf` (`100` chunks).
- `data/knowledge/raw/issn_diets_body_composition_2017_en.pdf` (`34` chunks).
- Hỗ trợ Admin tải thêm tài liệu PDF qua `pdf_guard.py` sandbox và quản lý bật/tắt `doc_enabled`.

---

## 3. Hướng phát triển tiếp theo

- **Đồng bộ triệt để giao diện không Chat trên Web App:**
  - Ẩn hoặc gỡ bỏ hẳn route `/chat` và mục *"Cố vấn AI"* trên thanh điều hướng (`AppHeader.tsx`) khi chốt bỏ chatbot hoàn toàn.
  - Mở thanh tìm kiếm **"Tra cứu khuyến cáo khoa học"** kết nối trực tiếp tới `rag_service.py` để hiển thị đoạn trích nguyên văn + số trang PDF *WHO / ISSN* ngay trên UI mà không qua hội thoại LLM.
- **Khắc phục ca biên từ điển thực phẩm:**
  - Bổ sung ánh xạ trực tiếp vào `FOOD_ALIASES` cho các ca dịch ngắn dễ nhầm sau `OPUS-MT` (điển hình ca `"hạt hướng dương" → "sunflower"` đang khớp sang `"Oil, sunflower"` thay vì hạt hướng dương).
  - Tiếp tục mở rộng nhóm món Việt chế biến sẵn qua `/admin` (`ADMIN_MANUAL`).
- **Mở rộng trải nghiệm thực hành trực quan & nhận diện ảnh 2D:**
  - Bổ sung thêm các chuỗi bài tập giãn cơ văn phòng, khởi động và phục hồi cơ bản dạng `SVG` từng bước không video.
  - Bổ sung hướng dẫn đặt vật đối chiếu kích thước khi chụp ảnh bữa ăn 2D để giảm sai số ước lượng khẩu phần.
- **Đóng gói đa nền tảng:**
  - Đóng gói Frontend thành *Progressive Web App (PWA)* hoặc ứng dụng di động để sử dụng bộ đếm nhịp tập thở và theo dõi bữa ăn tiện lợi trên điện thoại.
