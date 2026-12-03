# FitAI — Tài Liệu Kỹ Thuật Chi Tiết & Chứng Minh Thực Nghiệm

> **Phiên bản tài liệu:** Cập nhật theo trạng thái mã nguồn hiện tại (`Next.js 15` · `FastAPI` · `PostgreSQL / Neon` · `ChromaDB RAG` · `BAAI/bge-m3 Router v3` · `10-Tool AI Agent` · `Telegram Bot + Meal Vision 2D`).
>
> Tài liệu này trình bày chi tiết kiến trúc hệ thống, thiết kế kỹ thuật từng phân hệ, cơ sở khoa học của các chỉ số sức khỏe, hướng phát triển giao diện trực quan (từng bước, không phụ thuộc chat/video), cùng **bộ hình ảnh sơ đồ và biểu đồ thực nghiệm định lượng** chứng minh hiệu năng và độ tin cậy của **FitAI**.

---

## Mục lục

1. [Tổng quan dự án & Bài toán giải quyết](#1-tổng-quan-dự-án--bài-toán-giải-quyết)
2. [Kiến trúc hệ thống tổng thể](#2-kiến-trúc-hệ-thống-tổng-thể)
3. [Cơ sở dữ liệu & Kho tri thức RAG](#3-cơ-sở-dữ-liệu--kho-tri-thức-rag)
4. [Định tuyến Intent & Hai hệ thống Retrieval](#4-định-tuyến-intent--hai-hệ-thống-retrieval)
5. [Chứng minh thực nghiệm: Intent Router v2 → v3 (TF-IDF → BGE-M3)](#5-chứng-minh-thực-nghiệm-intent-router-v2--v3)
6. [Kiểm chứng độ chính xác dinh dưỡng & Dịch máy OPUS-MT](#6-kiểm-chứng-độ-chính-xác-dinh-dưỡng--dịch-máy-opus-mt)
7. [AI Agent Tool Calling & Đánh giá End-to-End (E2E)](#7-ai-agent-tool-calling--đánh-giá-end-to-end-e2e)
8. [Nền tảng khoa học chỉ số sức khỏe & Giao diện hướng dẫn trực quan](#8-nền-tảng-khoa-học-chỉ-số-sức-khỏe--giao-diện-hướng-dẫn-trực-quan)
9. [Telegram Bot & Nhận diện bữa ăn qua ảnh 2D](#9-telegram-bot--nhận-diện-bữa-ăn-qua-ảnh-2d)
10. [Tổng hợp kiểm thử tự động & Hạn chế minh bạch](#10-tổng-hợp-kiểm-thử-tự-động--hạn-chế-minh-bạch)

---

## 1. Tổng quan dự án & Bài toán giải quyết

**FitAI** là nền tảng theo dõi dinh dưỡng, chỉ số cơ thể và vận động cá nhân hóa dành cho người Việt. Hệ thống kết hợp hai hướng tiếp cận song song:

1. **Ứng dụng trực quan độc lập (Web App Dashboard + Hướng dẫn từng bước):** Người dùng hoàn toàn có thể sử dụng ứng dụng qua biểu đồ, thẻ chỉ số BMI/BMR/TDEE có căn cứ khoa học, nhật ký ăn uống/cân nặng/tập luyện, và bài tập thở & mobility hướng dẫn từng bước trực quan (bằng minh họa hình học SVG + bộ đếm nhịp thở real-time, **không cần video nặng** và **không phụ thuộc vào khung chat**).
2. **Trợ lý AI Agent có kiểm soát nguồn (Web Chat & Telegram Bot):** Sử dụng kiến trúc **Hybrid Intent Router + Dual Retrieval (SQL Structured + Vector RAG) + Bounded Tool-Calling Agent** để trả lời câu hỏi dựa trên dữ liệu thực, tuyệt đối không bịa số liệu dinh dưỡng hoặc khuyến cáo y khoa từ trí nhớ tham số của LLM.

| Vấn đề của các chatbot / app dinh dưỡng thông thường | Giải pháp kỹ thuật trong FitAI |
|---|---|
| LLM tự bịa kcal/protein hoặc nhầm món chín với nguyên liệu khô (vd: hỏi `300g tôm hùm` lại lấy `Tôm khô` = `1041 kcal`) | Tách riêng **Structured Food Retrieval** (`lookup.py`) có luật phân biệt `RAW`/`COOKED`/`DRIED`, bảng `FOOD_ALIASES` duyệt tay, dịch máy `OPUS-MT` có ngưỡng tin cậy `>= 0.55`, và cơ chế gợi ý hỏi lại (`_suggestions`) |
| LLM trả lời lan man kiến thức thể hình không có căn cứ | **Semantic Knowledge RAG** (`ChromaDB` + `gemini-embedding-001` bất đối xứng `retrieval_document` / `retrieval_query`, ngưỡng `similarity >= 0.65`) ép Agent trích dẫn tổ chức, năm, số trang |
| Mỗi câu tra cứu đơn giản như `"100g ức gà bao nhiêu calo?"` đều tốn 1–2 vòng gọi LLM chậm (~4.3s) và tốn quota API | **Fast-Path Intent Router (`BAAI/bge-m3` + Softmax LR)** bắt truy vấn tra cứu thực phẩm (`conf >= 0.65`) và trả kết quả trực tiếp từ PostgreSQL với **0 token LLM** (`P50 ≈ 506–524 ms`) |
| Người dùng hỏi ngoài phạm vi (chứng khoán, viết code, lịch sử...) dễ khiến bot mất kiểm soát | **Tầng Out-of-Scope (OOS) Guardrail** kết hợp regex bảo vệ miền y-dinh-dưỡng và bộ phân loại `BGE-M3` (`OOS Block Rate 100%`, `In-Domain FPR 0.0%`) |
| Chỉ hiển thị con số BMI/BMR/TDEE mà không rõ công thức hay nguồn tài liệu | Module `metrics_service.py` + `data/knowledge/health_metrics_references.md` + `HealthMetricsCard.tsx` gắn trực tiếp 7 tài liệu chuẩn (WHO 2000/2004/2020, Mifflin-St Jeor 1990, NASM/USDA, ISSN 2017, Bộ Y tế VN) kèm DOI/URL ngay trên UI |

---

## 2. Kiến trúc hệ thống tổng thể

FitAI được tổ chức theo mô hình 3 tầng tách biệt: **Client Channels**, **Backend & Hybrid AI Router**, và **Retrieval & Storage Layer**.

![Kiến trúc hệ thống tổng thể FitAI](images/fitai_overall_architecture.png)

### 2.1. Thành phần công nghệ (Tech Stack đã xác minh trong mã nguồn)

| Tầng | Thành phần | Phiên bản / Công nghệ thực tế |
|---|---|---|
| **Frontend (`:3000`)** | Framework & UI | `Next.js ^15.3.4`, `React 19.2.8`, `Tailwind CSS ^4`, `Zustand ^5.0.15`, `lucide-react 1.61.0`, `react-markdown 10.1.0` |
| **Client phụ** | Telegram Bot | `scripts/run_telegram_bot.py` (`Long Polling`, hỗ trợ `/link`, `/today`, chat Agent, nhận diện ảnh bữa ăn 2D) |
| **Backend (`:8000`)** | Web API & Bảo mật | `FastAPI`, JWT Auth, Rate Limiting, `SAVEPOINT` bảo vệ transaction cho ghi log từ Agent |
| **Định tuyến & NMT** | Intent Router v3 & Dịch máy | `BAAI/bge-m3` (1024-d CLS L2-normalized) + Softmax Logistic Regression (`scikit-learn`), fallback TF-IDF, `OPUS-MT` local VI↔EN |
| **AI Agent & Vision** | Orchestration & LLM | `FitnessAdvisorAgent` (LangChain tool loop giới hạn `MAX_ROUNDS=3`), Dual Provider: **OpenRouter** (`qwen/qwen3.7-flash` mặc định cho cả chat & vision) hoặc **Google Gemini** (`gemini-2.5-flash` / `gemini-2.0-flash`) |
| **Cơ sở dữ liệu** | Relational DB | **PostgreSQL 16** (Docker port `5433` hoặc **Neon Cloud**), quản lý schema bằng **13 file migration Alembic** và **11 module model SQLAlchemy** |
| **Vector Store (`:8001`)** | RAG Store | **ChromaDB**, collection `fitai_knowledge`, khoảng cách `hnsw:space="cosine"` |

### 2.2. Cấu trúc API Routers, Models & Frontend chính

- **12 API Routers (`backend/api/routers/`, prefix `/api/v1/*`):** `auth`, `users`, `profile_router`, `foods`, `meals`, `body_metrics`, `progress`, `training`, `chat`, `admin_foods`, `admin_documents`, `admin_conversations`.
- **11 SQLAlchemy Model Files (`backend/models/`):** `user.py`, `profile.py`, `food.py`, `food_source.py`, `meal_log.py`, `body_metric.py`, `training.py`, `training_progress.py`, `knowledge_document.py`, `chat.py`, `admin_audit_log.py`.
- **Giao diện Frontend trọng tâm (`frontend/src/components/`):**
  - `dashboard/DashboardView.tsx`, `dashboard/HealthMetricsCard.tsx` (hiển thị BMI chuẩn châu Á-Thái Bình Dương, BMR, TDEE, mục tiêu calo + panel tra cứu công thức & trích dẫn).
  - `dashboard/GuidedRoutinesSection.tsx`, `dashboard/PoseIllustration.tsx`, `data/guidedRoutines.ts` (hướng dẫn tập thở 4-7-8, thở hộp Box Breathing và bài tập Mobility cổ/vai/lưng/hông từng bước trực quan, không dùng video).
  - Quản lý bữa ăn (`meals`), nhật ký cân nặng (`body_metrics`), chương trình tập (`training`), trò chuyện AI (`chat`), và trang quản trị Admin (`admin_foods`, `admin_documents`, `admin_conversations`).

```mermaid
flowchart LR
    U[Người dùng Web / Telegram] --> API[FastAPI Backend :8000]
    API --> Guard{Tầng 1: OOS Guardrail\n& BGE-M3 Router}
    Guard -- "Ngoài phạm vi (OOS)" --> Reject[Từ chối lịch sự\n0 token LLM]
    Guard -- "food_lookup (conf >= 0.65\n+ trích slot món/gram)" --> FastFood[Fast-Path: lookup_food\nPostgreSQL 0 token]
    Guard -- "Fallback cần suy luận /\nRAG / đa công cụ" --> Agent[Tầng 3: FitnessAdvisorAgent\nMAX_ROUNDS = 3]
    Agent -- "7 Read Tools" --> ToolsR[search_knowledge / lookup_food /\ncalc_body_metrics / daily & progress /\nrecommend & training summary]
    Agent -- "3 Write Tools" --> ToolsW[log_meal / log_body_metric /\nlog_workout]
    ToolsR --> PG[(PostgreSQL\n8,372 Foods)]
    ToolsR --> Chroma[(ChromaDB\n134 Chunks)]
    ToolsW --> PG
```

---

## 3. Cơ sở dữ liệu & Kho tri thức RAG

Sức mạnh chống ảo giác của FitAI dựa trên hai nguồn dữ liệu gốc được kiểm soát chặt chẽ, tổng hợp trực tiếp từ cấu hình và snapshot cơ sở dữ liệu thực tế:

![Thống kê dữ liệu nền tảng và kiểm thử FitAI](../backend/evaluation_v3/charts/01_system_data_and_tests_v3.png)

*(Ghi chú: Biểu đồ trên tổng hợp từ kết quả audit dữ liệu thực tế `evaluation_v3/results/eval_v3_summary.json` và tập benchmark 52 truy vấn + test baseline lúc sinh biểu đồ).*

### 3.1. Cơ sở dữ liệu thực phẩm chuẩn hóa (`8,372` món trong PostgreSQL)

| Nguồn dữ liệu (`food_sources`) | Số lượng món | Tỷ trọng | Vai trò trong FitAI |
|---|---:|---:|---|
| **`USDA_SR_LEGACY_2018`** | `7,793` | `93.1%` | Bổ sung đa dạng nguyên liệu quốc tế, thịt, cá, hải sản chế biến (`cooked`, `baked`, `grilled`...) chuẩn USDA |
| **`VN2007`** | `509` | `6.1%` | *Bảng thành phần thực phẩm Việt Nam 2007* (gạo tẻ máy, rau muống, thịt lợn...) với đơn vị chuẩn `/100g` |
| **`ADMIN_MANUAL`** | `70` | `0.8%` | Các món Việt đặc thù, đồ uống, món hỗn hợp do Admin thêm thủ công & ghi nhận `AdminAuditLog` |
| **Tổng cộng** | **`8,372`** | **`100.0%`** | Đầy đủ năng lượng (`kcal`), `protein`, `lipid`, `glucid` (không gồm xơ), `xơ`, `nước`, `tro`, thuộc tính `preparation` (`RAW` / `COOKED` / `DRIED`) |

### 3.2. Kho tri thức khoa học RAG (`fitai_knowledge` — ChromaDB)

- **Collection:** `fitai_knowledge`, dùng metric cosine (`hnsw:space = "cosine"`).
- **Embedding model:** `models/gemini-embedding-001` với khóa kiểm tra mô hình embedding trong metadata ChromaDB để tránh lệch không gian vector.
- **Tài liệu nền cốt lõi (`134` chunks mặc định khi build RAG):**
  - *WHO Guidelines on Physical Activity and Sedentary Behaviour (2020)* — `100 chunks` (`who_physical_activity_sedentary_2020_en.pdf`).
  - *ISSN Position Stand: Diets and Body Composition (2017)* — `34 chunks` (`issn_diets_body_composition_2017_en.pdf`).
  - Hỗ trợ nạp bổ sung qua Admin Dashboard (`admin_documents` + sandbox `pdf_guard.py` giới hạn RAM, timeout, số trang) cho *NASM Ch.7*, *NASM Ch.13*, *WHO Healthy Diet* kèm cờ `doc_enabled`.
- Khi truy vấn, `rag_service.py` luôn lọc `ENABLED_FILTER = {"doc_enabled": {"$ne": False}}` để không bao giờ lấy nhầm đoạn từ tài liệu đang tắt hoặc nạp dở dang.

---

## 4. Định tuyến Intent & Hai hệ thống Retrieval

Một điểm thiết kế quan trọng của FitAI là **không gộp chung mọi thứ vào một vector store**. Dữ liệu con số chính xác (calo/macro theo gram) và dữ liệu tri thức y khoa (đoạn văn hướng dẫn) được tách ra thành **2 hệ thống Retrieval riêng biệt**, điều phối bởi **Hybrid Intent Router v3** (hoặc gọi thẳng trực tiếp từ các màn hình App trực quan; xem tổng thể tại [fitai_overall_architecture.png](images/fitai_overall_architecture.png)).

### 4.1. Định tuyến Intent 4 bước (`backend/services/intent_classifier.py`)

1. **Chuẩn hóa truy vấn (`normalize_search()`):** Loại bỏ nhiễu định dạng, chuẩn hóa chữ thường tiếng Việt.
2. **Tầng OOS Guardrail (`is_out_of_scope()`):**
   - `_IN_DOMAIN_GUARD_RE`: Cho phép đi qua ngay nếu chứa từ khóa y khoa/dinh dưỡng/tập luyện/chỉ số sức khỏe (kể cả câu hỏi ngắn).
   - `_EXPLICIT_OFF_TOPIC_RE`: Chặn ngay các chủ đề rõ ràng ngoài phạm vi (lập trình, chính trị, chứng khoán, giải trí...).
   - **Ngưỡng xác suất embedding:** Nếu độ dài câu `>= 5` token và `BGE-M3` dự đoán lớp `out_of_scope` với xác suất `>= 0.55` (`EMBEDDING_OUT_OF_SCOPE_CONFIDENCE_THRESHOLD`; hoặc `>= 0.48` ở chế độ TF-IDF fallback), hệ thống trả từ chối an toàn không gọi LLM.
3. **Bộ phân loại Intent `BAAI/bge-m3` + Softmax LR:**
   - Mã hóa câu hỏi bằng encoder **đóng băng (frozen)** `BAAI/bge-m3` lấy vector `[CLS]` chuẩn hóa L2 (1024 chiều), cache LRU `256` mục trên CPU, chạy Softmax Logistic Regression.
   - Tự động fallback sang `TF-IDF` nếu thiếu trọng số hoặc thiết bị không khả dụng.
4. **Fast-Path `food_lookup` (0 token LLM):**
   - Nếu nhãn là `food_lookup`, xác suất `>= 0.65` (`FAST_PATH_CONFIDENCE_THRESHOLD`), khớp `_FOOD_LOOKUP_CUE_RE` và `extract_food_lookup_slot()` tách được tên món (+ số gram tuỳ chọn), `try_fast_food_lookup()` gọi thẳng DB trả kết quả định dạng chuẩn ngay lập tức mà **không tốn lượt LLM**.

### 4.2. Hai hệ thống Retrieval chuyên biệt

| Khía cạnh | A. Semantic Knowledge RAG (`rag_service.py`) | B. Structured Food Retrieval (`lookup.py`) |
|---|---|---|
| **Mục tiêu** | Khuyến cáo vận động, nguyên tắc dinh dưỡng, định nghĩa khoa học | Tra cứu calo, macro chính xác theo từng `100g` hoặc `X gram` |
| **Lưu trữ** | ChromaDB (`fitai_knowledge`, `134` chunks) | PostgreSQL (`8,372` món `foods` + `food_sources`) |
| **Cơ chế tìm kiếm** | Embedding bất đối xứng: `retrieval_document` cho PDF, `retrieval_query` cho câu hỏi; `top_k = 5`; cosine `score = 1 - distance >= 0.65` | Đa tầng: (1) Chặn bẫy `COOKED_DISHES` & `AMBIGUOUS_TERMS`; (2) `FOOD_ALIASES`; (3) SQL regex ranh giới từ `\m<token>` (`CANDIDATE_LIMIT=50`); (4) Xếp hạng `MATCH_EXACT > ALL_WORDS > PREFIX` + dấu tiếng Việt; (5) Từ đồng nghĩa không đè exact match; (6) `OPUS-MT` local VI↔EN (`conf >= 0.55`); (7) `_suggestions` tối đa `8` món |
| **Chống sai số** | Không nạp tài liệu tắt (`doc_enabled != False`); quá ngưỡng thấp trả rỗng để Agent không bịa | `MAX_QUERY_LENGTH=100`, `MAX_QUERY_WORDS=6`, `MAX_GRAMS=5000`; hỏi `xôi` không trả `gạo nếp sống`; hỏi `bơ` yêu cầu làm rõ (`bơ quả` hay `bơ động vật`) |

---

## 5. Chứng minh thực nghiệm: Intent Router v2 → v3

Để đánh giá công bằng khả năng tổng quát hóa với ngôn ngữ tự nhiên tiếng Việt (viết tắt, đồng nghĩa, đảo trật tự từ, câu hỏi ngoài miền), toàn bộ benchmark được thực hiện trên tập **`52` câu truy vấn chưa từng thấy (`HELD_OUT`, tách biệt hoàn toàn khỏi tập huấn luyện)**.

### 5.1. So sánh định lượng v2 (`TF-IDF + LR`) vs v3 (`BAAI/bge-m3 + LR`)

| Chỉ số đánh giá (52 mẫu `HELD_OUT`) | v2 (`TF-IDF + Softmax LR`) | v3 (`BAAI/bge-m3 + Softmax LR`) | Mức cải thiện |
|---|---:|---:|---:|
| **Accuracy tổng thể** | `86.5%` (`45/52`) | **`98.1%`** (`51/52`) | **`+11.5%`** (`+6` mẫu đúng) |
| **Macro-F1** | `85.0%` (`0.8503`) | **`97.9%`** (`0.9789`) | **`+12.9%`** |
| **Tỷ lệ chặn Out-of-Scope (TPR)** | `88.9%` (`8/9`) | **`100.0%`** (`9/9`) | **`+11.1%`** |
| **Chặn nhầm In-Domain (FPR)** | `0.0%` (`0/43`) | **`0.0%`** (`0/43`) | An toàn tuyệt đối |
| **Food Slot Extraction Accuracy** | `100.0%` | **`100.0%`** | Giữ vững |
| **Độ trễ suy luận trên CPU (P50)** | ~`0.1 ms` | **`40.0 ms`** | Đạt ngưỡng real-time |

### 5.2. Ma trận nhầm lẫn & F1 từng lớp: Trước và Sau nâng cấp

#### Mô hình nền v2 (`TF-IDF + Softmax LR` — `86.5%` Accuracy)
![Confusion Matrix và F1 Router v2 TF-IDF](../backend/evaluation_v2/charts/02_intent_confusion_and_f1_v2.png)

*Nhận xét từ v2:* TF-IDF gặp khó khăn với các câu diễn đạt mới không trùng n-gram từ điển ở lớp `greeting`, `food_lookup` đồng nghĩa, và để lọt `1/9` câu ngoài phạm vi (`OOS TPR = 88.9%`).

#### Mô hình nâng cấp v3 (`BAAI/bge-m3 CLS+L2 + Softmax LR` — `98.1%` Accuracy)
![Confusion Matrix và F1 Router v3 BGE-M3](../backend/evaluation_v3/charts/02_intent_confusion_and_f1_v3.png)

*Nhận xét từ v3:* Trên tập `52` câu `HELD_OUT`, **7/8 lớp đạt Precision/Recall hoàn hảo gần như tuyệt đối**, `OOS` chặn `9/9` (`100%`). Trường hợp duy nhất lệch nhãn thô là câu `'chào fitai mình mới dùng app'` (`greeting` bị argmax nghiêng nhẹ sang lớp khác với độ tin cậy rất thấp `0.3426`, `oos_blocked=False`), do đó câu vẫn đi an toàn vào Fallback Agent để trả lời thân thiện thay vì bị chặn nhầm.

#### Biểu đồ đối chiếu trực diện v2 vs v3
![So sánh định lượng Router v2 vs v3](../backend/evaluation_v3/charts/02b_v2_vs_v3_comparison.png)

---

## 6. Kiểm chứng độ chính xác dinh dưỡng & Dịch máy OPUS-MT

Hệ thống tra cứu món ăn được kiểm tra bằng hai bài audit độc lập ghi nhận trong `eval_v3_food_checks.csv` và `03_nutrition_accuracy_and_nmt_v3.png`:

![Kiểm chứng độ chính xác dinh dưỡng và lọc nhiễu OPUS-MT](../backend/evaluation_v3/charts/03_nutrition_accuracy_and_nmt_v3.png)

### 6.1. Kiểm tra tính hợp lý năng lượng (Atwater) & Sửa lỗi hồi quy món chín/sống (`14/14` = `100%`)

- **Kiểm tra cân bằng Atwater:** Với `14/14` (`100%`) truy vấn kiểm thử, năng lượng trả về khớp nhất quán với tổng $4 \times \text{Protein} + 9 \times \text{Lipid} + 4 \times \text{Glucid}$ và không chọn nhầm đồ sấy khô (`DRIED`) khi người dùng hỏi món tươi/chín.
- **Ví dụ sửa lỗi hồi quy tiêu biểu (`300g tôm hùm`):**
  - *Trước khi sửa ranking & preparation filter:* Hệ thống chọn nhầm `Tôm khô` (hàm lượng nước mất đi khiến `300g` vọt lên **`1,041 kcal`** và **`226.8g` protein** — sai lệch nghiêm trọng ~3.9 lần).
  - *Sau khi sửa (`evaluation_v3`):* Hệ thống ghép chính xác sang món đã nấu chín `Crustaceans, lobster, northern, cooked, moist heat` (USDA ID `174209`), trả về **`267.0 kcal`**, **`57.0g` protein**, **`2.6g` fat**, **`0.0g` carb** đúng thực tế sinh học.

### 6.2. Cơ chế cổng tin cậy dịch máy cục bộ (`OPUS-MT`, `FOOD_NMT_MIN_CONFIDENCE = 0.55`)

Do bộ dịch `OPUS-MT` chạy offline đôi khi sinh bản dịch vô nghĩa hoặc sai ngữ cảnh ẩm thực Việt Nam cho các từ hiếm, FitAI áp dụng ngưỡng chặn xác suất hậu nghiệm **`>= 0.55`**:
- **Cho qua các cặp dịch chuẩn:** `dầu ô liu → olive oil`, `hạt hướng dương → sunflower`, `grilled salmon → Cá hồi nướng`.
- **Chặn đứng các bản dịch nhiễu:** `nấm rơm → straw.`, `bơ quả → Apple butter.`, `cà rốt → It's a carrot.`, `dragon fruit → Hoa quả rồng`.

---

## 7. AI Agent Tool Calling & Đánh giá End-to-End (E2E)

### 7.1. Kiến trúc `FitnessAdvisorAgent` & 10 Công cụ

Khi truy vấn vượt quá khả năng Fast-Path (cần tính chỉ số cá nhân, truy xuất tài liệu WHO/ISSN, hoặc ghi nhật ký qua ngôn ngữ tự nhiên), Router chuyển yêu cầu vào `FitnessAdvisorAgent` (`backend/services/ai_agents/fitness_advisor.py`) với vòng lặp có chặn **`MAX_TOOL_ROUNDS = 3`**:

| Nhóm công cụ | Tên Tool (`@tool`) | Chức năng & Cơ chế bảo vệ |
|---|---|---|
| **Tri thức & Thực phẩm (Read)** | `search_knowledge` | Truy vấn ChromaDB (`top_k=5`, `score >= 0.65`), trả kèm nguồn trích dẫn; lỗi trả mã `KNOWLEDGE_UNAVAILABLE_CODE` cấm AI tự bịa |
| | `lookup_food` | Tra cứu DB 8,372 món; chỉ trích dẫn (`ctx.add_sources`) khi `m.is_exact` đúng; chặn RAW-only món nấu (`xôi`) & từ đa nghĩa (`bơ`) |
| **Hồ sơ & Tiến độ (Read)** | `calc_body_metrics` | Tính BMI (WHO Asia), BMR (Mifflin-St Jeor), TDEE, macro mục tiêu từ hồ sơ thực |
| | `get_daily_summary` | Đọc tổng kcal/macro đã ăn hôm nay hoặc theo ngày `YYYY-MM-DD` (giờ VN) |
| | `get_progress_summary` | Thống kê trung bình `days` ngày gần nhất & biến thiên cân nặng |
| **Tập luyện (Read)** | `recommend_program` | Gợi ý chương trình tập phù hợp theo trình độ |
| | `get_training_summary` | Đọc lịch sử chương trình & buổi tập hiện tại của user |
| **Ghi nhật ký (Write + SAVEPOINT)** | `log_meal` | Ghi nhận món + gram + bữa (`sang`/`trua`/`toi`/`phu`), dùng kết quả lookup thực tế |
| | `log_body_metric` | Ghi cân nặng (`kg`) và vòng eo (`cm` tùy chọn) hôm nay |
| | `log_workout` | Ghi hoạt động tập luyện, thời lượng (`1–600` phút), cường độ, phân loại (`cardio`/`strength`/`mobility`/`sport`/`other`) |

### 7.2. Cấu hình Dual LLM Provider (`llm_factory.py`)

FitAI hỗ trợ chuyển đổi linh hoạt qua biến môi trường `LLM_PROVIDER`:
- **`openrouter` (mặc định triển khai thực tế hiện tại):** Trỏ qua endpoint OpenAI-compatible của OpenRouter với model mặc định **`qwen/qwen3.7-flash`** dùng chung cho cả Chat Agent (`temperature=0.2`) và Meal Vision 2D.
- **`gemini`:** Kết nối qua `langchain_google_genai` (`gemini-2.5-flash` / `gemini-2.0-flash`) có cơ chế rotate danh sách `GOOGLE_API_KEYS`.

### 7.3. Kết quả đánh giá End-to-End (E2E) trên hai đợt đo

#### Đợt `evaluation_v2` (Fast-Path + Live Gemini 2.5 Flash — `14/14` Pass)
![Kết quả E2E và Độ trễ v2](../backend/evaluation_v2/charts/04_e2e_responses_and_latency_v2.png)

- **Tỷ lệ đạt:** **`14/14` (`100%`)** trên toàn bộ các nhóm kịch bản: `FP01..05` (Fast-Path thực phẩm), `OOS01..02` (Chặn ngoài miền), `RAG01..02` (WHO 2020 & ISSN 2017 có trích dẫn), `BM01` (`calc_body_metrics`), `DM01` (`get_daily_summary`), `FD01` (`lookup_food`), `WL01` (`log_workout` ghi DB thành công), `DP01` (gợi ý an toàn khi món không có trong DB).
- **So sánh độ trễ P50:** Fast-Path đạt **`506.8 ms`** so với Live Gemini Tool-Calling **`4,284.3 ms`** — **nhanh hơn ~8.5 lần** và tiết kiệm hoàn toàn chi phí LLM cho truy vấn tra cứu đơn giản.

#### Đợt `evaluation_v3` (Router `BAAI/bge-m3` Fast-Path + Ghi nhận Quota Gemini)
![Kết quả E2E và Độ trễ v3](../backend/evaluation_v3/charts/04_e2e_responses_and_latency_v3.png)

- **Fast-Path DB & OOS Guard (`7/7` = `100%` Pass):** `FP01..05` và `OOS01..02` chạy hoàn toàn local/DB với độ trễ **`P50 = 523.9 ms`** (bao gồm ~40 ms mã hóa `BGE-M3` trên CPU + truy vấn SQL).
- **Live Gemini trong cùng batch v3 (`0/7` — `SKIPPED_QUOTA`):** Do hết hạn mức `20 RPD` của Gemini Free Tier tại thời điểm chạy script `evaluation_v3`.
- **Kiểm chứng bổ sung Live LLM qua OpenRouter (`qwen/qwen3.7-flash`):** Sau khi cấu hình `LLM_PROVIDER=openrouter`, các luồng Agent trực tiếp đã được chạy xác minh thực tế lại:
  - `HELLO` chào hỏi cơ bản (`14.3 s`), `BM01 calc_body_metrics` (`11.9 s`), `FD01 2x lookup_food sources=5` (`24.1 s`), `WL01 log_workout` (`6.0 s`), cùng `Meal Vision` nhận diện ảnh PNG `32x32` trả `HTTP 200`.

---

## 8. Nền tảng khoa học chỉ số sức khỏe & Giao diện hướng dẫn trực quan

Nhằm đáp ứng định hướng **ứng dụng chăm sóc sức khỏe độc lập, minh bạch căn cứ khoa học và trực quan hóa trải nghiệm (giảm phụ thuộc vào chat và không dùng video nặng)**, FitAI đã triển khai hai nâng cấp trọng tâm ở tầng nghiệp vụ và giao diện Web.

### 8.1. Bộ căn cứ chỉ số sức khỏe tích hợp vào Code & UI

Toàn bộ hằng số và ngưỡng phân loại trong `backend/services/metrics_service.py` được đối chiếu và lưu trữ tường minh tại `data/knowledge/health_metrics_references.md` và trả qua API để hiển thị ngay trên `frontend/src/components/dashboard/HealthMetricsCard.tsx`:

| Chỉ số / Hằng số | Công thức / Ngưỡng áp dụng trong FitAI | Tài liệu khoa học căn cứ (`HEALTH_METRICS_REFERENCES`) |
|---|---|---|
| **BMI (người châu Á trưởng thành)** | $\text{BMI} = \frac{\text{weight (kg)}}{\text{height (m)}^2}$ · Ngưỡng: `<18.5` Thiếu cân · `18.5–22.9` Bình thường · `23.0–24.9` Thừa cân · `25.0–29.9` Béo phì độ I · `>=30.0` Béo phì độ II | **WHO/IASO/IOTF (2000)** *The Asia-Pacific Perspective*; **WHO Expert Consultation (2004)** (*Lancet*, DOI `10.1016/S0140-6736(03)15268-3`) |
| **BMR (Chuyển hóa cơ bản)** | $\text{Mifflin-St Jeor (1990)}$: $10W + 6.25H - 5A + 5$ (Nam) hoặc $- 161$ (Nữ) | **Mifflin et al. (1990)**, *Am J Clin Nutr* (DOI `10.1093/ajcn/51.2.241`) |
| **TDEE (Tổng tiêu hao ngày)** | $\text{BMR} \times k_{\text{activity}}$ với $k \in \{1.2, 1.375, 1.55, 1.725, 1.9\}$ | **NASM / Dietary Guidelines (USDA & HHS)** |
| **Calo mục tiêu & Sàn an toàn** | Giảm mỡ `-400 kcal`, Tăng cơ `+300 kcal`, Duy trì `0`; sàn tối thiểu `1,500 kcal` (Nam) / `1,200 kcal` (Nữ) | **NIH/NHLBI Obesity Education Initiative** & **Dietary Guidelines for Americans** |
| **Nhu cầu Protein & Phân bổ Macro** | Giảm mỡ `2.0 g/kg`, Tăng cơ `1.8 g/kg`, Duy trì `1.6 g/kg`; Chất béo `25%` calo mục tiêu (`9 kcal/g`); Carb phần còn lại (`4 kcal/g`) | **ISSN Position Stand (Jäger et al., 2017)**, *JISSN* (DOI `10.1186/s12970-017-0177-8`) |
| **Vận động & Hướng dẫn Việt Nam** | `150–300 phút/tuần` vừa hoặc `75–150 phút/tuần` mạnh + `>=2 ngày` tăng sức mạnh | **WHO (2020)** & **Viện Dinh dưỡng Quốc gia / Bộ Y tế VN** |

### 8.2. Hướng dẫn tập thở & Mobility từng bước trực quan (Không dùng video)

Thay vì nhúng video nặng hoặc bắt người dùng hỏi chat từng câu, phân hệ `GuidedRoutinesSection.tsx` + `PoseIllustration.tsx` + `guidedRoutines.ts` cung cấp các bài tập **trực quan theo từng bước**:
- **Nhóm tập thở điều hòa:** Thở **4-7-8** (hít 4s – giữ 7s – thở 8s) và **Box Breathing 4-4-4-4** kèm **bộ đếm nhịp thở real-time**, thanh tiến trình và chuyển pha tự động *Hít vào / Giữ hơi / Thở ra*.
- **Nhóm giãn cơ & Mobility tại chỗ:** Chuỗi bước cổ-vai-gáy, xoay mở ngực, giãn lưng-hông với **minh họa hình học SVG trực quan (`PoseIllustration.tsx`)**, mô tả tư thế từng bước và điểm cần lưu ý — tải tức thì, hoạt động hoàn toàn offline trên trình duyệt.

---

## 9. Telegram Bot & Nhận diện bữa ăn qua ảnh 2D

- **Kết nối người dùng (`scripts/run_telegram_bot.py`):** Chạy qua cơ chế Long Polling. Người dùng tạo mã liên kết `/link` trên Web và nhập vào Telegram để đồng bộ hồ sơ cá nhân, dùng lệnh `/today` xem tổng calo/macro trong ngày, hoặc trò chuyện trực tiếp với cùng `FitnessAdvisorAgent`.
- **Phân tích ảnh bữa ăn 2D (`backend/services/ai_agents/meal_vision.py`):**
  - Người dùng gửi ảnh chụp món ăn qua Telegram hoặc API; hệ thống dùng model Vision (hiện qua OpenRouter `qwen/qwen3.7-flash`) để tách danh sách món ăn và ước lượng khối lượng (`g`), sau đó **đối chiếu lại qua `lookup_food` trong PostgreSQL** để lấy số liệu calo/macro chuẩn thay vì tin hoàn toàn con số ước lượng của Vision model.
  - **Cảnh báo minh bạch 2D:** Do ảnh chụp 2D thiếu thông tin độ sâu chén/bát và lượng dầu mỡ ẩn, mọi kết quả đều gắn cảnh báo ước tính 2D và cho phép người dùng xác nhận/chỉnh khối lượng trước khi ghi vào `MealLog`.

---

## 10. Tổng hợp kiểm thử tự động & Hạn chế minh bạch

### 10.1. Kết quả kiểm thử tự động đã chạy và xác minh

| Phạm vi kiểm thử | Lệnh / Môi trường chạy | Kết quả ghi nhận |
|---|---|---|
| **Backend — Baseline toàn bộ test suite (Docker, trước bản vá 2 guard `chat_api`)** | `docker compose exec backend pytest -v` | `1,018 passed, 2 failed` (2 lỗi guard ở `test_chat_api.py`, đã vá ngay sau đó) |
| **Backend — Nhóm AI / Chat / Intent / Health sau vá guard (Docker)** | `docker compose exec backend pytest` (nhóm AI/Chat/Intent/Health) | `107 passed` |
| **Backend — Intent Router & Chat API sau hoàn thiện v3 (Docker)** | `pytest tests/test_intent_classifier.py tests/test_chat_api.py` | **`49 passed`** |
| **Backend — Telegram Bot, Meal Vision, Agent & Chat API sau tích hợp OpenRouter (host `.venv`)** | `pytest tests/test_telegram_and_vision.py tests/test_fitness_agent.py tests/test_chat_api.py` | **`73 passed`** |
| **Backend — Căn cứ chỉ số sức khỏe & Profile API (host `.venv`)** | `pytest tests/test_metrics_service.py tests/test_profile_metrics_api.py` | **`14 passed`** |
| **Frontend — Kiểm tra kiểu & Build Production** | `npx tsc --noEmit && npm run build` | Exit code `0`, build sạch **`12/12` static pages** |

### 10.2. Hạn chế hiện tại & Định hướng mở rộng

1. **Hạn mức API miễn phí & Độ trễ LLM:** Ở đợt chạy `evaluation_v3` với Gemini Free Tier (`20 RPD`), phần Live Gemini bị `SKIPPED_QUOTA (0/7)`; cấu hình OpenRouter `qwen/qwen3.7-flash` khắc phục được quota nhưng các câu gọi đa công cụ vẫn tốn `6.0–24.1s` (trong khi Fast-Path chỉ ~`0.5s`). Hướng cải thiện tiếp theo là mở rộng Fast-Path cho nhóm `daily_summary` và `body_metrics`.
2. **Độ lệch ước lượng ảnh 2D:** Khối lượng thực phẩm từ ảnh chụp đơn lẻ có sai số hình học tự nhiên; hiện được giảm thiểu bằng bước đối chiếu bảng `foods` và cho phép người dùng sửa gram.
3. **Phủ dữ liệu món Việt chế biến sẵn:** `509` món từ `VN2007` chủ yếu là thực phẩm/nguyên liệu cơ bản và `70` món hỗn hợp do Admin thêm; các món phức hợp mới vẫn cần Admin bổ sung định kỳ qua `admin_foods` để tăng tỷ lệ khớp trực tiếp.
4. **Phạm vi y khoa:** FitAI cung cấp công cụ tính toán và tra cứu dựa trên hướng dẫn sức khỏe cộng đồng (WHO, ISSN, Bộ Y tế), **không thay thế chẩn đoán hay chỉ định điều trị y khoa chuyên sâu**.

---

*Tài liệu được tổng hợp trực tiếp từ mã nguồn và dữ liệu thực nghiệm trong repository `fitai`.*
