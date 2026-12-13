@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"
title FitAI - Docker

rem ============================================================================
rem FitAI - Khoi dong tren Windows bang Docker Compose (tuong duong run_mac.command)
rem Chi dung cmd.exe, khong PowerShell. Ban chay khong can Docker: run_windows_native.bat
rem ============================================================================

set "ENV_FILE=backend\.env"
set "HEALTH_TRIES=60"
set "WEB_URL=http://localhost:3000"
set "DOCS_URL=http://localhost:8000/api/v1/docs"
set "HEALTH_URL=http://localhost:8000/health"

echo ==============================================================
echo        FitAI - Khởi động tự động trên Windows (Docker)
echo ==============================================================
echo.

rem ----------------------------------------------------------------------------
rem 1. Kiem tra Docker Desktop
rem ----------------------------------------------------------------------------
where docker >nul 2>&1
if errorlevel 1 (
    echo [LỖI] Không tìm thấy lệnh docker.
    echo        Cài Docker Desktop tại https://www.docker.com/products/docker-desktop/ rồi chạy lại file này.
    goto :fail
)
docker info >nul 2>&1
if errorlevel 1 (
    echo [LỖI] Docker Desktop chưa chạy.
    echo        Mở Docker Desktop, đợi tới khi báo Engine running, rồi chạy lại file này.
    goto :fail
)
docker compose version >nul 2>&1
if errorlevel 1 (
    echo [LỖI] Không có lệnh "docker compose". Cập nhật Docker Desktop bản mới.
    goto :fail
)
echo [OK] Docker đã sẵn sàng.
echo.

rem ----------------------------------------------------------------------------
rem 2. Cau hinh backend\.env
rem    Khong chep nguyen backend\.env.example: moi dong trong do de trong (KEY=), ma dong
rem    trong voi bien kieu so/bool/list (DEBUG=, BACKEND_CORS_ORIGINS=...) lam backend loi khi doc cau hinh.
rem    Vi vay chi ghi cac bien bat buoc, giong run_mac.command. Mau day du: backend\.env.example
rem ----------------------------------------------------------------------------
if exist "%ENV_FILE%" goto :env_exists

echo Chưa có %ENV_FILE%. Đang tạo cấu hình lần đầu...
echo Đang sinh SECRET_KEY ngẫu nhiên - lần đầu có thể phải tải image python:3.11-slim...
set "GEN_SECRET="
for /f "usebackq delims=" %%K in (`docker run --rm python:3.11-slim python -c "import secrets; print(secrets.token_hex(32))" 2^>nul`) do set "GEN_SECRET=%%K"

> "%ENV_FILE%" echo # Tạo bởi run_windows.bat. Danh sách đầy đủ các biến: backend\.env.example
if errorlevel 1 (
    echo [LỖI] Không ghi được %ENV_FILE%.
    goto :fail
)
>> "%ENV_FILE%" echo # Không để dòng biến trống kiểu KEY= cho biến số/bool/list: backend sẽ báo lỗi.
>> "%ENV_FILE%" echo SECRET_KEY=%GEN_SECRET%
>> "%ENV_FILE%" echo LLM_PROVIDER=openrouter
>> "%ENV_FILE%" echo OPENROUTER_API_KEY=
>> "%ENV_FILE%" echo BACKEND_CORS_ORIGINS=["http://localhost:3000"]
if defined GEN_SECRET (
    echo [OK] Đã tạo %ENV_FILE% và tự sinh SECRET_KEY ngẫu nhiên.
) else (
    echo [CHÚ Ý] Không tự sinh được SECRET_KEY. Hãy tự điền một chuỗi ngẫu nhiên dài vào dòng SECRET_KEY=
)

echo.
echo Đang mở %ENV_FILE% bằng Notepad. Điền khóa OpenRouter vào dòng OPENROUTER_API_KEY=
echo Lấy khóa tại https://openrouter.ai/keys . Lưu file rồi quay lại cửa sổ này.
start "" notepad "%ENV_FILE%"

:ask_key
set "ANS="
set /p "ANS=Đã điền và lưu xong? Nhấn Enter để kiểm tra, gõ B để bỏ qua: "
if /i "%ANS%"=="B" (
    echo [CHÚ Ý] Bỏ qua: giao diện vẫn chạy nhưng chat AI, quét ảnh và RAG cần OPENROUTER_API_KEY.
    goto :env_check_secret
)
findstr /R /C:"^OPENROUTER_API_KEY=." "%ENV_FILE%" >nul
if errorlevel 1 (
    echo [CHÚ Ý] Chưa thấy giá trị ở dòng OPENROUTER_API_KEY= trong %ENV_FILE%. Nhớ bấm Lưu trong Notepad.
    goto :ask_key
)
echo [OK] Đã có OPENROUTER_API_KEY.
goto :env_check_secret

:env_exists
echo [OK] Đã có %ENV_FILE%.
findstr /R /C:"^OPENROUTER_API_KEY=." /C:"^GOOGLE_API_KEY=." "%ENV_FILE%" >nul
if errorlevel 1 (
    echo [CHÚ Ý] %ENV_FILE% chưa có OPENROUTER_API_KEY hoặc GOOGLE_API_KEY: chat AI, quét ảnh và RAG sẽ không chạy.
)

:env_check_secret
findstr /R /C:"^SECRET_KEY=." "%ENV_FILE%" >nul
if errorlevel 1 (
    echo [LỖI] %ENV_FILE% chưa có SECRET_KEY. Backend sẽ không khởi động.
    echo        Điền một chuỗi ngẫu nhiên dài vào dòng SECRET_KEY= rồi chạy lại file này.
    goto :fail
)
echo.

rem ----------------------------------------------------------------------------
rem 3. Dung va chay container
rem ----------------------------------------------------------------------------
echo Đang dựng và chạy các container: frontend, backend, db, chromadb...
docker compose up -d --build
if errorlevel 1 (
    echo [LỖI] "docker compose up -d --build" thất bại. Xem thông báo lỗi phía trên.
    goto :fail
)
echo.

rem ----------------------------------------------------------------------------
rem 4. Cho backend san sang (toi da khoang HEALTH_TRIES x 2 giay)
rem ----------------------------------------------------------------------------
<nul set /p "=Đang đợi backend sẵn sàng"
set /a TRY=0
:wait_health
docker compose exec -T backend python -c "import sys, urllib.request; r = urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=2).read(); sys.exit(0 if b'ok' in r else 1)" >nul 2>&1
if not errorlevel 1 goto :healthy
set /a TRY+=1
if %TRY% GEQ %HEALTH_TRIES% goto :health_timeout
<nul set /p "=."
ping -n 3 127.0.0.1 >nul
goto :wait_health

:health_timeout
echo.
echo [LỖI] Backend chưa sẵn sàng sau khoảng %HEALTH_TRIES% lần thử.
echo        Xem log: docker compose logs --tail 80 backend
goto :fail

:healthy
echo.
echo [OK] Backend đã sẵn sàng.
echo.

rem ----------------------------------------------------------------------------
rem 5. Migration Alembic
rem ----------------------------------------------------------------------------
echo Đang cập nhật cấu trúc bảng dữ liệu bằng Alembic...
docker compose exec -T backend alembic upgrade head
if errorlevel 1 (
    echo [LỖI] alembic upgrade head thất bại.
    goto :fail
)
echo.

rem ----------------------------------------------------------------------------
rem 6. Nap du lieu khoi tao neu bang con trong. Thu tu theo README: ingest_foods, ingest_usda_full, seed_training
rem ----------------------------------------------------------------------------
set "FOOD_COUNT="
set "PROG_COUNT="
for /f "usebackq tokens=1,2" %%A in (`docker compose exec -T backend python -c "import asyncio, sqlalchemy as sa; from core.database import AsyncSessionLocal as S, engine as E; from models.food import Food; from models.training import TrainingProgram as P; exec('async def m():\n async with S() as s:\n  f = (await s.execute(sa.select(sa.func.count()).select_from(Food))).scalar_one()\n  p = (await s.execute(sa.select(sa.func.count()).select_from(P))).scalar_one()\n  print(f, p)\n await E.dispose()'); asyncio.run(m())" 2^>nul`) do (
    set "FOOD_COUNT=%%A"
    set "PROG_COUNT=%%B"
)
if not defined FOOD_COUNT (
    echo [CHÚ Ý] Không đọc được số dòng dữ liệu. Bỏ qua bước nạp; xem README mục 2.4 để nạp tay.
    goto :rag
)

if "%FOOD_COUNT%"=="0" (
    echo Đang nạp bảng thực phẩm Việt Nam 2007 và USDA SR Legacy...
    docker compose exec -T backend python scripts/ingest_foods.py
    if errorlevel 1 echo [CHÚ Ý] ingest_foods.py báo lỗi.
    docker compose exec -T backend python scripts/ingest_usda_full.py
    if errorlevel 1 echo [CHÚ Ý] ingest_usda_full.py báo lỗi.
) else (
    echo [OK] Bảng thực phẩm đã có %FOOD_COUNT% món. Bỏ qua nạp lại.
)

if "%PROG_COUNT%"=="0" (
    echo Đang nạp chương trình tập luyện mẫu...
    docker compose exec -T backend python scripts/seed_training.py
    if errorlevel 1 echo [CHÚ Ý] seed_training.py báo lỗi.
) else (
    echo [OK] Đã có %PROG_COUNT% chương trình tập luyện. Bỏ qua nạp lại.
)
echo.
echo Ghi chú tài khoản Admin và 70 món chế biến sẵn - làm tay, xem README mục 2.4:
echo   1. Đăng ký tài khoản trên web, rồi: docker compose exec backend python scripts/make_admin.py ^<email^>
echo   2. docker compose exec backend python scripts/import_admin_foods.py --admin-email ^<email^>
echo   3. docker compose exec backend python scripts/import_admin_foods.py --admin-email ^<email^> --file /app/data/foods/manual/dishes_all.csv --update-existing
echo.

rem ----------------------------------------------------------------------------
rem 7. Kho tri thuc RAG (ChromaDB)
rem ----------------------------------------------------------------------------
:rag
set "CHROMA_COUNT="
for /f "usebackq delims=" %%C in (`docker compose exec -T backend python -c "from services.knowledge.vector_store import get_client, get_collection; print(get_collection(get_client()).count())" 2^>nul`) do set "CHROMA_COUNT=%%C"
if not defined CHROMA_COUNT set "CHROMA_COUNT=0"

if not "%CHROMA_COUNT%"=="0" (
    echo [OK] Kho tri thức RAG đã có %CHROMA_COUNT% đoạn. Đủ 5 tài liệu là 206 đoạn.
    goto :rag_note
)
echo Kho tri thức RAG đang trống.
echo Nạp tài liệu ISSN 2017 và WHO 2020 - 134 đoạn - sẽ gọi API embedding của OpenRouter và tốn lượt.
set "RAG_ANS="
set /p "RAG_ANS=Nạp ngay bây giờ? (y/N): "
if /i not "%RAG_ANS%"=="y" goto :rag_note
docker compose exec -T backend python scripts/ingest_knowledge.py
if errorlevel 1 echo [CHÚ Ý] ingest_knowledge.py báo lỗi. Chạy lại lệnh sẽ nạp tiếp phần còn thiếu.

:rag_note
echo.
echo Ghi chú RAG: ba tài liệu NASM chương 7, NASM chương 13 và WHO Healthy Diet KHÔNG tự nạp.
echo   Đăng nhập tài khoản admin, mở %WEB_URL%/admin, tab Tài liệu, tải lên từng file trong data\knowledge\extra\
echo   - chuong7.pdf, chuong13.pdf, who_healthy_diet.pdf - điền thông tin theo README mục 3, bấm Xem trước rồi Lập chỉ mục.
echo.

rem ----------------------------------------------------------------------------
rem 8. Hoan tat
rem ----------------------------------------------------------------------------
echo ==============================================================
echo  FitAI đã khởi động.
echo ==============================================================
echo  Giao diện Web:      %WEB_URL%
echo  Tài liệu API:       %DOCS_URL%
echo  Kiểm tra Health:    %HEALTH_URL%
echo.
set "OPEN_ANS="
set /p "OPEN_ANS=Mở trình duyệt tới %WEB_URL%? (Y/n): "
if /i not "%OPEN_ANS%"=="n" start "" "%WEB_URL%"

echo.
echo Tùy chọn nhanh:
echo   - Nhấn Enter để đóng; ứng dụng vẫn chạy trong Docker.
echo   - Gõ admin để cấp quyền Admin cho một email.
echo   - Gõ logs để xem log trực tiếp, Ctrl+C để thoát xem log.
echo   - Gõ stop để tắt toàn bộ container FitAI.
set "ACTION="
set /p "ACTION=Lựa chọn [Enter/admin/logs/stop]: "
if /i "%ACTION%"=="admin" goto :act_admin
if /i "%ACTION%"=="logs" goto :act_logs
if /i "%ACTION%"=="stop" goto :act_stop
goto :done

:act_admin
set "TARGET_EMAIL="
set /p "TARGET_EMAIL=Email cần cấp quyền Admin: "
if not defined TARGET_EMAIL goto :done
docker compose exec -T backend python scripts/make_admin.py "%TARGET_EMAIL%"
if errorlevel 1 echo [CHÚ Ý] make_admin.py báo lỗi. Email phải là tài khoản đã đăng ký.
goto :done

:act_logs
docker compose logs -f
goto :done

:act_stop
echo Đang dừng các container FitAI...
docker compose down
if errorlevel 1 (
    echo [LỖI] docker compose down thất bại.
    goto :fail
)
echo [OK] Đã dừng toàn bộ dịch vụ.
goto :done

:done
echo.
echo Hoàn tất.
pause
endlocal
exit /b 0

:fail
echo.
echo Script dừng do lỗi phía trên.
pause
endlocal
exit /b 1
