"""Lấy text từ `content` của phản hồi LLM (chuỗi hoặc danh sách khối).

langchain-google-genai 4.x có thể trả `content` dạng danh sách khối (khối text kèm chữ ký của
Gemini 2.5, khối thinking). meal_safety_ai và smart_vision phải đọc được cả hai dạng.
Dùng LLM giả, không cần mạng hay DB.
"""
from types import SimpleNamespace

import pytest

from services import meal_safety_ai
from services.ai_agents.llm_factory import message_text

PAYLOAD = '{"allergen_suspects": [{"food": "Lẩu Thái", "reason": "thường có tôm"}], "habit_suspects": []}'

# Dạng danh sách khối giống bản 4.x trả về khi phần text có chữ ký
BLOCKS = [
    {"type": "thinking", "thinking": "suy nghĩ nội bộ {không phải JSON}", "signature": "c2ln"},
    {"type": "text", "text": PAYLOAD, "extras": {"signature": "c2lnMg=="}},
]


@pytest.mark.parametrize("content, expected", [
    ("xin chào", "xin chào"),
    ("", ""),
    (None, ""),
    (["a", "b"], "ab"),
    ([{"type": "text", "text": "a"}, {"type": "text", "text": "b"}], "ab"),
    ([{"text": "không có type"}], "không có type"),
    (BLOCKS, PAYLOAD),
    ([{"type": "image_url", "image_url": {"url": "data:..."}}, {"type": "text", "text": "x"}], "x"),
])
def test_message_text(content, expected):
    assert message_text(content) == expected


@pytest.fixture
def fake_llm(monkeypatch):
    meal_safety_ai.clear_ai_safety_cache()
    monkeypatch.setattr(meal_safety_ai, "has_llm_credentials", lambda: True)

    def install(content):
        class _LLM:
            async def ainvoke(self, _messages):
                return SimpleNamespace(content=content)
        monkeypatch.setattr(meal_safety_ai, "build_chat_llm", lambda **_: _LLM())

    yield install
    meal_safety_ai.clear_ai_safety_cache()


@pytest.mark.parametrize("content", [PAYLOAD, BLOCKS], ids=["chuoi", "danh_sach_khoi"])
async def test_meal_safety_ai_reads_string_and_block_content(fake_llm, content):
    fake_llm(content)
    out = await meal_safety_ai.analyze_hidden_meal_risks("Dị ứng hải sản", [], ["Lẩu Thái"])
    assert [w["id"] for w in out] == ["ai_allergy_suspect"]
    assert "Lẩu Thái" in out[0]["message"]
    assert len(meal_safety_ai._RISK_CACHE) == 1


SCALE_JSON = '{"photo_type": "weight_scale", "scale_reading": {"value": 65.4, "unit": "kg"}, "notes": "cân"}'


@pytest.mark.parametrize("content", [
    SCALE_JSON,
    [{"type": "text", "text": SCALE_JSON, "extras": {"signature": "c2ln"}}],
], ids=["chuoi", "danh_sach_khoi"])
async def test_smart_vision_reads_string_and_block_content(monkeypatch, content):
    from core.config import settings
    from services import meal_vision, smart_vision

    class _VisionLLM:
        def __init__(self, **_kwargs):
            pass

        async def ainvoke(self, _messages):
            return SimpleNamespace(content=content)

    monkeypatch.setattr(settings, "LLM_PROVIDER", "gemini")
    monkeypatch.setattr(settings, "GOOGLE_API_KEY", "fake-key-for-test")
    monkeypatch.setattr(meal_vision, "ChatGoogleGenerativeAI", _VisionLLM)
    monkeypatch.setattr(smart_vision, "ChatGoogleGenerativeAI", _VisionLLM)

    result = await smart_vision.analyze_meal_photo(None, b"\xff\xd8fake", "image/jpeg")
    assert result.photo_type == "weight_scale"
    assert result.scale_reading is not None and result.scale_reading.weight_kg == 65.4


def test_provider_error_detail_redacts_and_truncates(monkeypatch):
    from core.config import settings
    from services.ai_agents import fitness_advisor as fa

    monkeypatch.setattr(settings, "GOOGLE_API_KEY", "SECRETKEY123")
    ProviderError = type("ChatGoogleGenerativeAIError", (Exception,), {"__module__": "langchain_google_genai.chat_models"})
    detail = fa._provider_error_detail(ProviderError("400 bad key=SECRETKEY123 " + "x" * 1000))
    assert detail is not None
    assert "SECRETKEY123" not in detail and "***" in detail
    assert len(detail) == fa._PROVIDER_ERROR_DETAIL_MAX


def test_provider_error_detail_ignores_non_provider_errors():
    from services.ai_agents import fitness_advisor as fa

    assert fa._provider_error_detail(ValueError("tin nhắn người dùng: tôi bị tiểu đường")) is None
    assert fa._provider_error_detail(RuntimeError("x")) is None
