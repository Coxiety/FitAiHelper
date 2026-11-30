# FitAI Mobile

Ứng dụng di động của FitAI, viết bằng **Expo SDK 58** (React Native 0.88, TypeScript, expo-router). App chỉ gọi API backend hiện có, không có logic riêng.

## Cần có

- Node.js và npm. Không cần cài Expo CLI toàn cục, vì mọi lệnh đều chạy bằng `npx expo …`.
- Ứng dụng **Expo Go** trên điện thoại, bản hỗ trợ SDK 58 (tải từ App Store hoặc Google Play).
- Backend đang chạy bằng Docker ở thư mục gốc repo (`docker compose up -d`), mở cổng 8000.
- Điện thoại và máy Mac kết nối **cùng một mạng Wi-Fi**.

## Chạy thử

1. Lấy IP của máy Mac:

   ```bash
   ipconfig getifaddr en0
   ```

2. Tạo `mobile/.env` từ file mẫu, rồi điền IP vừa lấy (phải có `/api/v1` ở cuối):

   ```bash
   cd mobile
   cp .env.example .env
   # sửa dòng: EXPO_PUBLIC_API_URL=http://<IP-máy-Mac>:8000/api/v1
   ```

   File `.env` đã bị `.gitignore` chặn. Mọi biến `EXPO_PUBLIC_*` đều bị đóng vào bundle của app, nên chỉ đặt địa chỉ API ở đây, không bao giờ đặt khoá hay token.

3. Cài thư viện (lần đầu, hoặc khi `package.json` đổi) và chạy:

   ```bash
   npm install --legacy-peer-deps
   npx expo start
   ```

   **Phải có `--legacy-peer-deps`** (xem mục "Cài thư viện"). Nếu vừa đổi `.env` hoặc vừa cài thêm gói, chạy `npx expo start --clear` để Metro đọc lại.

4. Mở Expo Go trên điện thoại và đăng nhập tài khoản Expo.

5. Quét mã QR trên terminal. Trên iOS quét bằng app Camera; trên Android quét trong Expo Go.

6. Trên iOS, khi được hỏi quyền "Mạng cục bộ", chọn cho phép.

Nếu app báo không kết nối được, mở màn **"Kiểm tra kết nối máy chủ"** từ màn đăng nhập (màn này gọi `GET /health`). Có thể thử mở `http://<IP>:8000/health` bằng trình duyệt trên điện thoại. Nếu vẫn lỗi, kiểm tra tường lửa macOS và IP của máy (IP có thể đổi khi đổi mạng).

## Kiểm tra

```bash
npx tsc --noEmit    # kiểm kiểu
npx expo-doctor     # kiểm thư viện có khớp SDK không (hiện 19/20, xem "Giới hạn đã biết")
```

## Cài thư viện

Luôn cài gói mới bằng `npx expo install` (để có phiên bản khớp SDK 58), kèm cờ `--legacy-peer-deps` cho npm:

```bash
npx expo install <tên-gói> -- --legacy-peer-deps
```

**Lý do:** expo-router kéo theo một phụ thuộc tuỳ chọn là `react-dom@19.3.1`, gói này đòi `react ^19.3.1`, trong khi SDK 58 ghim `react 19.3.0`. Không có cờ thì `npm install` và `npx expo install` dừng với lỗi `ERESOLVE`. Cờ này chỉ bỏ qua các phụ thuộc ngang hàng tuỳ chọn, không đổi phiên bản `react`. App không dùng `react-dom` hay các gói tuỳ chọn bị bỏ qua (reanimated, gesture-handler…), và `npx expo export` cho iOS lẫn Android vẫn chạy được.

Gói đã thêm sau bộ khung ban đầu (đều cài bằng lệnh trên):

| Gói | Dùng cho |
|---|---|
| `react-native-svg` | Biểu đồ calo theo ngày và biểu đồ cân nặng ở Tổng quan |
| `@react-native-community/datetimepicker` | Lịch chọn ngày ở tab Ăn uống |
| `@expo/vector-icons` | Icon cho các tab |
| `expo-font` | Phụ thuộc bắt buộc của `@expo/vector-icons` (thiếu thì expo-doctor báo lỗi) |
| `expo-image-picker` (~58.0.10) | Chụp hoặc chọn ảnh bữa ăn / nhãn dinh dưỡng để quét (thẻ "Quét ảnh" và "Quét nhãn" ở màn thêm món) |

`datetimepicker`, `expo-font` và `expo-image-picker` có thêm plugin trong `app.json`. Cả năm gói đều có sẵn trong Expo Go SDK 58, không cần bản build riêng.

**Quyền camera và thư viện ảnh** (plugin `expo-image-picker` trong `app.json`): câu xin quyền tiếng Việt cho camera
(`cameraPermission`) và thư viện ảnh (`photosPermission`); quyền micro tắt (`microphonePermission: false`, app không
quay video). App chỉ xin quyền camera khi bấm "Chụp ảnh"; "Chọn từ thư viện" dùng bộ chọn ảnh của hệ thống nên thường
không cần quyền thư viện. Câu xin quyền trong `app.json` chỉ có hiệu lực ở bản build riêng (development build / EAS);
trong Expo Go, hộp xin quyền là của Expo Go.

## Đã có

- **Đăng nhập và đăng ký.** Phiên đăng nhập được giữ qua expo-secure-store. Token hết hạn thì app tự về màn đăng nhập.
- **Thiết lập hồ sơ (3 bước, như onboarding của web):** tự mở sau khi đăng ký trên app, và mở từ các link "Hoàn tất hồ sơ". Bước Sức khỏe giữ đúng quy tắc bệnh lý của web; không chạm phần bệnh thì không gửi trường bệnh lý nào.
- **Tổng quan:**
  - Thẻ chào: tên, ngày, calo đã ghi hôm nay hoặc nút "Ghi bữa ăn".
  - Cảnh báo bệnh lý về dinh dưỡng và cảnh báo chung, mỗi cảnh báo kèm dòng nguồn.
  - Thẻ hôm nay: đã ăn, mục tiêu, còn lại.
  - Calo theo ngày (7/30/90 ngày): biểu đồ cột kèm đường mục tiêu, chạm cột để xem số, luôn có số liệu dạng chữ.
  - Cân nặng: biểu đồ đường, thay đổi trong khoảng, nút "Ghi cân nặng".
  - Báo cáo tuần: mặc định tuần trước, đổi tuần bằng ‹ ›.
  - Thẻ tập luyện tuần này.
- **Thứ tự tab:** Tổng quan, Ăn uống, Tập luyện, Chat (giống thanh điều hướng web).
- **Chat với AI (tab Chat):**
  - Mở màn thì nạp danh sách phiên và tin của phiên mới nhất. Nút "Lịch sử" mở danh sách phiên: chọn phiên, "Cuộc trò chuyện mới", xoá phiên (có hỏi xác nhận).
  - Tin AI hiện Markdown an toàn (tự viết, không thêm gói): liên kết chỉ mở khi là http/https, giao thức khác hiện thành chữ thường; không hiện HTML hay ảnh.
  - "Tài liệu tham khảo" kèm tin khi AI có tra cứu; cảnh báo khi câu trả lời nhắc tới nguồn mà lượt đó không ghi nhận tài liệu (như web).
  - Gửi tin: 4 câu gợi ý (chỉ điền vào ô nhập), ô nhập đếm tới 2000 ký tự, "FitAI đang suy nghĩ..." trong lúc chờ. Lỗi thì giữ chữ trong ô nhập và tải lại phiên trước khi cho gửi tiếp (tránh gửi trùng).
  - Dòng lưu ý dưới ô nhập như web: "FitAI có thể mắc lỗi. Luôn tham vấn chuyên gia y tế…". (Thông báo về quản trị viên xem hội thoại ẩn danh nằm ở bước Sức khỏe của thiết lập hồ sơ.)
  - Nội dung chat chỉ nằm trong bộ nhớ của màn, không lưu vào máy.
- **Thẻ "Hỏi AI về tiến độ"** ở cuối Tổng quan, mở tab Chat.
- **Cân nặng:** ghi cân nặng (vòng eo tuỳ chọn) theo ngày, ghi lại cùng ngày là cập nhật; sửa, xoá có hỏi xác nhận.
- **Ăn uống:**
  - Xem theo ngày: ‹ ›, "Về hôm nay", hoặc chạm vào ngày để mở lịch. **Lịch không cho chọn sau hôm nay** (giờ Việt Nam), giống nút ›.
  - Sửa số gam (từ 1 đến 5000, chấp nhận dấu phẩy).
  - Xoá món, có hỏi xác nhận.
  - Thêm món, bốn thẻ (tên ngắn để không tràn trên iPhone màn hẹp):
    - "Tìm tên": tìm thực phẩm, chọn bữa, nhập số gam.
    - "Danh mục": chọn nhóm thực phẩm (chip cuộn ngang), "Xem thêm" theo trang, chọn món rồi nhập số gam như trên.
    - "Quét ảnh": lần đầu hiện câu thông báo của server (ảnh gửi tới Google Gemini để nhận diện, FitAI không lưu ảnh,
      xoá EXIF/GPS trước khi gửi) và chỉ quét sau khi bấm Đồng ý (rút lại được). Chụp ảnh hoặc chọn từ thư viện. Kết
      quả: tổng kcal của bữa ở đầu (ước lượng; chưa tính nước chấm, đồ chua, mỡ hành), mỗi thành phần chính một dòng
      với mục đã chọn sẵn khi server đủ chắc (nhãn "chọn sẵn", "gần đúng: loài khác"), nút "Đổi" (mục khác, mục gần
      giống đóng sẵn, ô tìm món khác) và "Bỏ" / "Hoàn tác" (không dùng vuốt); từ nhiều nghĩa, chỉ có dạng sống, chưa có
      trong dữ liệu thì không chọn sẵn. Số gam ước lượng chỉ sửa bằng ô nhập tay, bàn phím số (khẩu phần mặc định
      là ước lượng của nhóm); quét ảnh và quét nhãn đều không có nút −25 / −10 / +10 / +25 hay ×½ / ×1 / ×2.
      Món gộp có trong bảng (vd. "Cơm tấm sườn") là lựa chọn "Ghi cả món". Không món nào
      tự lưu: bấm "Lưu N món" mới ghi (qua `POST /meals`, server tính số liệu). Có số lượt còn lại trong ngày (mặc định
      10, dùng chung với "Quét nhãn") và câu báo khi hết lượt.
    - "Quét nhãn": chụp hoặc chọn ảnh bảng "Thông tin dinh dưỡng" trên bao bì (dùng chung đồng ý gửi ảnh và 10
      lượt/ngày với "Quét ảnh"; ảnh gửi qua `XMLHttpRequest`, tên tệp cố định). Server đọc số in trên nhãn
      (`POST /meals/analyze-label`) rồi hiện biểu mẫu: tên sản phẩm (không có thì tiêu đề bảng, tô vàng cho tới khi
      sửa); dòng "Nhãn ghi số liệu cho {X} {đơn vị}" kèm nút "Sửa" (tự mở và tô vàng khi thiếu hoặc chưa chắc); kcal,
      đạm, béo, carb; chất xơ trong "Chất khác (nếu có)"; MỘT ô "Lượng ăn" điền sẵn bằng X (bàn phím số); bữa; xem
      trước. Cảnh báo cụ thể và ghi chú của server hiện nguyên văn; không có khung cảnh báo chung. Bấm "Lưu" mới ghi
      (`POST /meals/from-label`, server tự quy đổi và tính). Trong nhật ký, món từ nhãn có nhãn "từ nhãn bao bì" và
      lượng ăn theo đơn vị ml / g; sửa và xoá như món khác.
- **Tập luyện:**
  - Cảnh báo bệnh lý về tập luyện và cảnh báo chung trên mọi màn tập luyện, kèm dòng nhắc tập cùng người lớn khi tuổi 13–17. Người có bệnh không bị chặn. (Không có hộp lưu ý an toàn chung: đã bỏ cả ở web.)
  - Gợi ý chương trình theo kinh nghiệm tập.
  - Danh sách chương trình. Bấm vào một thẻ để mở chi tiết chương trình và danh sách ngày (✓ đánh dấu ngày đã xong). Chương trình đang theo hiện ngay trong thẻ của nó (như web): nhãn "Đang theo", "Đã xong x/y ngày", thanh tiến độ và nút "Tiếp tục" mở ngày kế tiếp. Không có ô "Đang tập" riêng.
  - Ngày tập: các bài kèm ảnh xem trước và nút "Xem video". Video chỉ mở (bằng Linking) khi link qua `isSafeYoutubeUrl`.
  - Bắt đầu chương trình. "Chuyển sang chương trình này" và "Tập lại chương trình" có hỏi xác nhận.
  - Đánh dấu hoàn thành một ngày và bỏ đánh dấu.
  - Sau mỗi thao tác ghi, kể cả khi lỗi, app tải lại trạng thái thật trước khi mở khoá nút.

Mỗi khối dữ liệu tải riêng và có nút Thử lại. Kéo xuống để làm mới.

## Chưa có

- Trang xem và sửa hồ sơ đã đủ (web cũng chưa có): khi hồ sơ đã đủ thông tin, link "Hoàn tất hồ sơ" không hiện.
- Nút Dừng chương trình (dừng mà không chuyển sang chương trình khác), vì backend và web chưa có. Hiện chỉ đổi được bằng cách chuyển chương trình hoặc tập lại.
- Refresh token.
- Trang quản trị: chủ ý không làm trên app (công cụ dùng trên máy tính).
- Test tự động và bản build phát hành (EAS).

## Giới hạn đã biết

- **Mật khẩu và token gửi đi dạng chữ thường.** App gọi backend bằng HTTP trong mạng LAN, nên chỉ dùng để thử ở nhà, không dùng trên Wi-Fi công cộng.
- **Phải đăng nhập lại sau 30 phút.** Token chỉ có hạn 30 phút và không có refresh token.
- **Ảnh xem trước gửi IP tới Google.** App tải ảnh xem trước video trực tiếp từ `i.ytimg.com` (giống web), nên khi mở màn ngày tập, IP của điện thoại được gửi tới Google. Ảnh chỉ được tải khi link video hợp lệ.
- **expo-doctor báo 19/20.** Check lỗi là phiên bản gói: Expo đã ra bản vá mới (`expo` 58.1.x, `expo-router` 58.0.33), app chưa nâng. Khi rảnh, nâng bằng `npx expo install --check -- --legacy-peer-deps`, rồi chạy lại các lệnh kiểm tra.
- **Chat không có dòng chảy (streaming), giống web.** Câu trả lời chỉ hiện khi AI trả lời xong; app chờ tối đa 60 giây cho `POST /chat` (các request khác 10 giây). Rời màn Chat trong lúc chờ thì mất câu trả lời đang chờ (web cũng vậy); server vẫn lưu nếu AI trả lời xong, mở lại phiên là thấy.
- **Markdown chỉ hỗ trợ phần hay gặp:** đoạn văn, xuống dòng, đậm, nghiêng, danh sách, tiêu đề, trích dẫn, code, liên kết. Bảng và Markdown lạ hiện thành chữ thường; HTML và ảnh bị bỏ.
- **Hết lượt Gemini** (gói miễn phí khoảng 20 lượt mỗi ngày, một câu hỏi có thể tốn nhiều lượt khi AI gọi công cụ): server trả 503, app hiện câu "Dịch vụ AI tạm thời không khả dụng…". Lượt dùng chung với web.
- **Quét ảnh gửi ảnh tới Google.** Ảnh chỉ rời máy khi người dùng đã đồng ý và bấm quét. App chọn ảnh với `quality: 0.7`,
  `exif: false` (iOS trả bản JPEG tương thích thay cho HEIC); server mới là nơi xoá EXIF/GPS và thu nhỏ ảnh (cạnh dài
  1280 px) trước khi gửi mô hình. Ảnh tạm do bộ chọn tạo nằm trong bộ nhớ đệm của app (hệ điều hành tự dọn); app
  không lưu ảnh ở nơi khác. Ảnh lớn hơn 5 MB sau khi nén bị từ chối (server trả 413, app hiện câu "Ảnh quá lớn…").
  Mỗi lần quét chờ tối đa 70 giây. Lượt quét (mặc định 10 mỗi ngày) dùng chung với web và giữa "Quét ảnh" với
  "Quét nhãn" (quét nhãn cũng gửi ảnh tới Google theo cùng đồng ý; ảnh mờ hoặc không phải nhãn vẫn tính lượt).
- **Quét nhãn: carb theo nhãn có thể gồm xơ** (app hiện ghi chú của server); natri và đường chưa lưu; mô tả khẩu
  phần dạng chữ không lưu vào nhật ký. Chưa thử với ảnh nhãn thật và Gemini thật.
- **Kiểu dữ liệu có thể lệch với web và backend.** Các kiểu và hàm thuần trong `src/api/types/` (auth, medical, meals, progress, training, chat, citations) và các quy tắc chép theo component của web (onboarding, số đo, biểu đồ trong `src/lib/`) đều được chép tay, đầu mỗi file ghi rõ nguồn. Khi web hoặc backend đổi, phải chép lại bằng tay.

## Cấu trúc

```
src/
  app/              # màn hình (expo-router): login, register, connection, onboarding, add-meal, body-metrics,
                    #   (tabs)/{index,meals,chat,training}, program/[slug], program/[slug]/day/[n]
  api/              # client.ts (fetch + Bearer + ApiError + 401, thời gian chờ riêng từng request, FormData cho
                    #   tải ảnh), các hàm gọi API
  api/types/        # kiểu và hàm thuần chép tay từ frontend/src/lib/ (kể cả chat, citations)
  auth/             # AuthContext, lưu token
  components/       # dùng chung (ui), ăn uống (kèm lịch chọn ngày, FoodBrowser, PhotoScan), tổng quan (kèm biểu đồ), tập luyện, hồ sơ,
                    #   chat (ChatBubble, ChatMarkdown, SessionsModal), HealthNotice
  lib/              # hàm thuần (ngày, số gam, danh sách xem lại sau khi quét ảnh, biểu mẫu quét nhãn, onboarding, số đo, biểu đồ, markdown, chat), useLoader,
                    #   useWriteAction, useScreenReload
  config.ts         # đọc EXPO_PUBLIC_API_URL, thời gian chờ (10 giây; /chat 60 giây; quét ảnh và quét nhãn 70 giây ở api/meals.ts)
```
