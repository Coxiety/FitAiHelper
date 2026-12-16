"""Tests quét ảnh món ăn (lát G3): services/meal_vision.py và POST /meals/analyze-photo.

KHÔNG gọi Gemini: mô hình được thay bằng FakeVision (app.dependency_overrides). Phần đọc JSON là test thuần; phần API
dùng PostgreSQL thật trong transaction tự rollback (không kết nối được → SKIP).
"""
import asyncio
import io
import logging
import uuid

import pytest
from httpx import AsyncClient
from PIL import Image
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from core.config import settings
from main import app
from models.food import Food
from models.meal_log import MealLog
from services import meal_vision as mv
from services import photo_quota as pq

URL = "/api/v1/meals/analyze-photo"
CONSENT_URL = "/api/v1/meals/photo-consent"
SECRET_LIKE = "GOOGLE_API_KEY=zq-not-a-real-key-123"


# ── Mô hình giả ──────────────────────────────────────────────────────────────
class FakeVision:
    def __init__(self, reply: str | None = None, exc: Exception | None = None, delay: float = 0.0):
        self.reply, self.exc, self.delay = reply, exc, delay
        self.calls: list[tuple[bytes, str, str]] = []

    async def describe(self, image: bytes, mime_type: str, prompt: str) -> str:
        self.calls.append((image, mime_type, prompt))
        if self.delay:
            await asyncio.sleep(self.delay)
        if self.exc is not None:
            raise self.exc
        return self.reply or ""


def dish_reply(*items) -> str:
    import json
    return "```json\n" + json.dumps({"photo_type": "dish", "items": [
        {"query_vi": q, "display_name": d, "estimated_grams": g} for q, d, g in items]}, ensure_ascii=False) + "\n```"


def jpeg_with_gps(size=(2400, 1600)) -> bytes:
    exif = Image.Exif()
    exif[0x010F] = "ZqCameraMake"
    exif[0x8825] = {1: "N", 2: (10.0, 46.0, 30.0), 3: "E", 4: (106.0, 40.0, 15.0)}
    buf = io.BytesIO()
    Image.new("RGB", size, (180, 120, 60)).save(buf, format="JPEG", exif=exif)
    return buf.getvalue()


def png_bytes(fmt="PNG") -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (40, 30), "green").save(buf, format=fmt)
    return buf.getvalue()


# ── Đọc JSON của mô hình (thuần) ─────────────────────────────────────────────
def test_parse_reply_reads_fenced_json_and_clamps_grams():
    out = mv.parse_reply(dish_reply(("cơm trắng", "1 bát cơm", 150), ("thịt kho", "", 99999), ("rau", "đĩa rau", 3)))
    assert out.photo_type == "dish"
    assert [(i.query, i.display_name, i.estimated_grams) for i in out.items] == [
        ("cơm trắng", "1 bát cơm", 150), ("thịt kho", "thịt kho", 5000), ("rau", "đĩa rau", 10)]


@pytest.mark.parametrize("bad", [
    {"query_vi": "", "estimated_grams": 100}, {"query_vi": "1234", "estimated_grams": 100},
    {"query_vi": ["cơm"], "estimated_grams": 100}, "cơm", {"name_vi": None, "estimated_grams": 100},
])
def test_parse_reply_drops_items_without_name(bad):
    import json
    raw = json.dumps({"photo_type": "dish", "items": [bad, {"query_vi": "phở", "estimated_grams": 400}]})
    assert [i.query for i in mv.parse_reply(raw).items] == ["phở"]


@pytest.mark.parametrize("grams", [0, -5, True, "nhiều", None, float("nan")])
def test_parse_reply_invalid_grams_use_default_portion(grams):
    import json
    raw = json.dumps({"photo_type": "dish", "items": [{"name_vi": "cơm trắng", "estimated_grams": grams}]})
    [item] = mv.parse_reply(raw).items
    assert (item.estimated_grams, item.grams_source, item.display_name) == (150, "default", "1 bát")


def test_parse_reply_caps_items_and_text_length():
    import json
    raw = json.dumps({"photo_type": "dish", "items": [
        {"query_vi": f"món {i} " + "x" * 200, "display_name": "y" * 300, "estimated_grams": 50} for i in range(20)]})
    items = mv.parse_reply(raw).items
    assert len(items) == mv.MAX_ITEMS
    assert all(len(i.query) <= mv.MAX_QUERY_CHARS and len(i.display_name) <= mv.MAX_DISPLAY_CHARS for i in items)


def test_parse_reply_non_food_and_dish_without_valid_items():
    assert mv.parse_reply('{"photo_type": "non_food", "items": []}').photo_type == "non_food"
    assert mv.parse_reply('{"photo_type": "dish", "items": [{"query_vi": ""}]}').photo_type == "non_food"


@pytest.mark.parametrize("raw", ["", "không có json", "{not json}", "[1, 2]", '{"photo_type": "dish"}',
                                 '{"photo_type": "nutrition_label", "items": []}', '{"items": []}'])
def test_parse_reply_rejects_unexpected_shapes(raw):
    with pytest.raises(mv.VisionUnreadable) as exc:
        mv.parse_reply(raw)
    assert str(exc.value) == mv.UNREADABLE_TEXT


def test_prompt_has_no_user_text_and_no_label_mode():
    assert "{" in mv.VISION_PROMPT and "Ghi chú" not in mv.VISION_PROMPT and "caption" not in mv.VISION_PROMPT
    assert '"non_food"' in mv.VISION_PROMPT and "nutrition_label" not in mv.VISION_PROMPT


async def test_gemini_model_without_key_is_unavailable_without_network(monkeypatch):
    monkeypatch.setattr(settings, "GOOGLE_API_KEY", "")
    with pytest.raises(mv.VisionUnavailable):
        await mv.GeminiVisionModel().describe(b"x", "image/jpeg", "p")


async def test_openrouter_model_without_key_is_unavailable_without_network(monkeypatch):
    monkeypatch.setattr(settings, "OPENROUTER_API_KEY", "")
    with pytest.raises(mv.VisionUnavailable):
        await mv.OpenRouterVisionModel().describe(b"x", "image/jpeg", "p")


def test_get_vision_model_follows_llm_provider(monkeypatch):
    monkeypatch.setattr(settings, "LLM_PROVIDER", "openrouter")
    assert isinstance(mv.get_vision_model(), mv.OpenRouterVisionModel)
    monkeypatch.setattr(settings, "LLM_PROVIDER", "gemini")
    assert isinstance(mv.get_vision_model(), mv.GeminiVisionModel)


async def test_openrouter_vision_model_sends_image_url_object(monkeypatch):
    captured = {}

    class _FakeOpenRouter:
        def __init__(self, **kwargs):
            captured["kwargs"] = kwargs

        async def ainvoke(self, messages):
            captured["messages"] = messages
            return type("Reply", (), {"content": [{"type": "text", "text": '{"photo_type":"non_food"}'}]})()

    monkeypatch.setattr(settings, "OPENROUTER_API_KEY", "or-test-key")
    monkeypatch.setattr(mv, "OpenRouterChatModel", _FakeOpenRouter)
    out = await mv.OpenRouterVisionModel().describe(b"abc", "image/png", "hello")
    assert out == '{"photo_type":"non_food"}'
    assert captured["kwargs"]["temperature"] == 0
    assert captured["kwargs"]["timeout"] == float(mv.MODEL_TIMEOUT_S)
    content = captured["messages"][0].content
    assert content[0] == {"type": "text", "text": "hello"}
    assert content[1]["type"] == "image_url"
    assert content[1]["image_url"]["url"].startswith("data:image/png;base64,")


# ── API ──────────────────────────────────────────────────────────────────────
@pytest.fixture
async def client(async_client: AsyncClient) -> AsyncClient:
    engine = create_async_engine(settings.DATABASE_URL, poolclass=NullPool)
    try:
        async with engine.connect():
            pass
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"Không kết nối được PostgreSQL ({type(exc).__name__}) — bỏ qua test quét ảnh")
    finally:
        await engine.dispose()
    return async_client


@pytest.fixture
def fake():
    model = FakeVision()
    app.dependency_overrides[mv.get_vision_model] = lambda: model
    yield model
    app.dependency_overrides.pop(mv.get_vision_model, None)


@pytest.fixture
async def zq_food(db_session) -> Food:
    food = Food(code=99851, stt=99851, name_vi="Zqcanh chua thử", name_search="zqcanh chua thu", group_code=1,
                group_name="Ngũ cốc và sản phẩm chế biến", refuse_pct=0.0, source_page=1, energy_kcal=40.0,
                protein_g=2.0, fat_g=1.0, carb_g=5.0, fiber_g=0.5, preparation="cooked")
    db_session.add(food)
    await db_session.flush()
    return food


async def login(client: AsyncClient, consent: bool = True) -> tuple[dict, uuid.UUID]:
    email = f"vision_{uuid.uuid4().hex[:8]}@fitai.vn"
    await client.post("/api/v1/auth/register", json={"email": email, "password": "Password@123"})
    res = await client.post("/api/v1/auth/login", data={"username": email, "password": "Password@123"},
                            headers={"Content-Type": "application/x-www-form-urlencoded"})
    headers = {"Authorization": f"Bearer {res.json()['access_token']}"}
    if consent:
        assert (await client.put(CONSENT_URL, json={"consent": True}, headers=headers)).status_code == 200
    me = (await client.get("/api/v1/users/me", headers=headers)).json()
    return headers, uuid.UUID(me["id"])


async def post_photo(client, headers, data: bytes, name="anh.jpg", ctype="image/jpeg"):
    return await client.post(URL, files={"file": (name, data, ctype)}, headers=headers)


async def meal_count(db, user_id) -> int:
    return (await db.execute(select(func.count()).select_from(MealLog).where(MealLog.user_id == user_id))).scalar()


async def test_requires_login(client, fake):
    assert (await post_photo(client, {}, png_bytes())).status_code == 401
    assert fake.calls == []


async def test_without_consent_is_refused_before_anything(client, fake, db_session):
    headers, uid = await login(client, consent=False)
    res = await post_photo(client, headers, jpeg_with_gps())
    assert res.status_code == 403 and "đồng ý gửi ảnh" in res.json()["detail"]
    assert fake.calls == [] and await pq.used_today(db_session, uid) == 0


async def test_happy_path_sends_clean_photo_and_resolves_each_item(client, fake, db_session, zq_food):
    fake.reply = dish_reply(("Zqcanh chua thử", "1 bát canh chua", 250), ("bơ", "miếng bơ", 20),
                            ("cháo", "1 bát cháo", 300), ("zqxqzv", "món lạ", 100))
    headers, uid = await login(client)
    res = await post_photo(client, headers, jpeg_with_gps())
    assert res.status_code == 200, res.text
    body = res.json()

    # Ảnh gửi cho mô hình: JPEG mới, không EXIF/GPS, đã thu nhỏ; prompt không chứa gì của người dùng
    [(image, mime, prompt)] = fake.calls
    assert mime == "image/jpeg" and prompt == mv.VISION_PROMPT
    assert b"Exif" not in image and b"ZqCameraMake" not in image
    with Image.open(io.BytesIO(image)) as img:
        assert max(img.size) == 1280 and len(img.getexif()) == 0

    items = body["items"]
    assert [i["status"] for i in items] == ["match", "choose", "raw_only", "not_found"]
    match, choose, raw, missing = items
    assert match["food"]["id"] == zq_food.id and match["note"] is None and match["pick_reason"] == "exact"
    assert match["grams_source"] == "model" and match["approximate"] is False
    assert match["estimated_grams"] == 250 and match["display_name"] == "1 bát canh chua"
    assert match["food"]["source"]["label"] == "VN 2007" and match["food"]["per_100g"]["energy_kcal"] == 40.0
    assert choose["food"] is None and len(choose["options"]) >= 2 and "nhiều nghĩa" in choose["note"]
    assert all(isinstance(o["id"], int) for o in choose["options"])
    assert raw["food"] is None and raw["options"] and "SỐNG" in raw["note"]
    assert missing["food"] is None and missing["options"] == [] and missing["note"] == mv.NOT_IN_DATA_NOTE
    assert all(i["pick_reason"] is None for i in (choose, raw, missing))
    assert body["extras"] == [] and body["extras_note"] == mv.EXTRAS_NOTE and "ƯỚC LƯỢNG" in body["portion_note"]
    assert body["disclaimer"] == mv.PHOTO_ACCURACY_DISCLAIMER and "2D" in body["disclaimer"]
    assert body["remaining_today"] == settings.MEAL_PHOTO_DAILY_LIMIT - 1
    # Không ghi nhật ký: người dùng tự lưu qua POST /meals
    assert await meal_count(db_session, uid) == 0


async def test_saving_a_matched_item_uses_existing_meal_endpoint(client, fake, db_session, zq_food):
    fake.reply = dish_reply(("Zqcanh chua thử", "1 bát", 250))
    headers, uid = await login(client)
    item = (await post_photo(client, headers, png_bytes())).json()["items"][0]
    res = await client.post("/api/v1/meals", headers=headers, json={
        "food_id": item["food"]["id"], "grams": 200, "meal_type": "trua"})   # người dùng sửa 250 → 200
    assert res.status_code == 201 and res.json()["energy_kcal"] == 80.0      # server tự tính 40 × 2
    assert await meal_count(db_session, uid) == 1


async def test_too_large_and_unsupported_do_not_use_quota(client, fake, db_session, monkeypatch):
    headers, uid = await login(client)
    monkeypatch.setattr(settings, "MEAL_PHOTO_MAX_BYTES", 2048)
    res = await post_photo(client, headers, b"\xff\xd8" + b"0" * 4096)
    assert res.status_code == 413 and "Ảnh quá lớn" in res.json()["detail"]
    monkeypatch.setattr(settings, "MEAL_PHOTO_MAX_BYTES", 5 * 1024 * 1024)
    for data, ctype in ((png_bytes("GIF"), "image/gif"), (b"%PDF-1.7 zq", "application/pdf"), (b"", "image/png")):
        res = await post_photo(client, headers, data, ctype=ctype)
        assert res.status_code == 415 and res.json()["detail"] == "Chỉ nhận ảnh JPEG, PNG hoặc WebP còn đọc được."
    assert fake.calls == [] and await pq.used_today(db_session, uid) == 0


async def test_daily_limit_is_enforced_with_clear_message(client, fake, db_session, monkeypatch):
    monkeypatch.setattr(settings, "MEAL_PHOTO_DAILY_LIMIT", 2)
    fake.reply = dish_reply(("bơ", "bơ", 20))
    headers, uid = await login(client)
    assert [(await post_photo(client, headers, png_bytes())).json()["remaining_today"] for _ in range(2)] == [1, 0]
    res = await post_photo(client, headers, png_bytes())
    assert res.status_code == 429
    assert "hết 2 lượt quét ảnh hôm nay" in res.json()["detail"] and "0 giờ (giờ Việt Nam)" in res.json()["detail"]
    assert len(fake.calls) == 2


async def test_limit_zero_disables_scanning(client, fake, monkeypatch):
    monkeypatch.setattr(settings, "MEAL_PHOTO_DAILY_LIMIT", 0)
    headers, _ = await login(client)
    res = await post_photo(client, headers, png_bytes())
    assert res.status_code == 429 and res.json()["detail"] == pq.DISABLED_TEXT and fake.calls == []


async def test_model_error_returns_generic_text_only_and_still_uses_a_scan(client, fake, db_session, caplog):
    fake.exc = RuntimeError(f"Missing or invalid {SECRET_LIKE} at https://generativelanguage.googleapis.com")
    headers, uid = await login(client)
    with caplog.at_level(logging.DEBUG):
        res = await post_photo(client, headers, png_bytes())
    assert res.status_code == 503 and res.json() == {"detail": mv.UNAVAILABLE_TEXT}
    for leaked in ("GOOGLE_API_KEY", "zq-not-a-real-key", "googleapis", "RuntimeError"):
        assert leaked not in res.text
    assert "zq-not-a-real-key" not in caplog.text and "googleapis" not in caplog.text
    assert await pq.used_today(db_session, uid) == 1 and await meal_count(db_session, uid) == 0


async def test_model_timeout_is_generic_503(client, fake, monkeypatch):
    monkeypatch.setattr(mv, "MODEL_TIMEOUT_S", 0.01)
    fake.delay, fake.reply = 1.0, dish_reply(("bơ", "bơ", 20))
    headers, _ = await login(client)
    res = await post_photo(client, headers, png_bytes())
    assert res.status_code == 503 and res.json()["detail"] == mv.UNAVAILABLE_TEXT


@pytest.mark.parametrize("reply,code,text", [
    ('{"photo_type": "non_food", "items": []}', 422, mv.NOT_RECOGNIZED_TEXT),
    ("Xin lỗi, tôi không chắc.", 422, mv.UNREADABLE_TEXT),
    ('{"photo_type": "dish", "items": [{"query_vi": "", "estimated_grams": 0}]}', 422, mv.NOT_RECOGNIZED_TEXT),
])
async def test_non_food_or_unreadable_reply_writes_nothing(client, fake, db_session, reply, code, text):
    fake.reply = reply
    headers, uid = await login(client)
    res = await post_photo(client, headers, png_bytes())
    assert res.status_code == code and res.json()["detail"] == text
    assert await meal_count(db_session, uid) == 0


async def test_no_photo_content_or_food_names_in_logs(client, fake, zq_food, caplog):
    fake.reply = dish_reply(("Zqcanh chua thử", "Zqmô tả riêng tư", 250))
    headers, _ = await login(client)
    photo = jpeg_with_gps((300, 200))
    caplog.clear()
    with caplog.at_level(logging.DEBUG):
        assert (await post_photo(client, headers, photo)).status_code == 200
    # Pillow ghi thẻ EXIF (gồm GPS) ở mức DEBUG khi đọc ảnh: meal_photo.py nâng logger "PIL" lên INFO
    assert "Zqcanh" not in caplog.text and "Zqmô tả" not in caplog.text and "ZqCameraMake" not in caplog.text
    assert "GPSInfo" not in caplog.text
