"""Cache của services/meal_safety_ai.analyze_hidden_meal_risks.

Chỉ cache câu trả lời hợp lệ (kể cả rỗng). Lỗi, timeout, hết hạn mức, JSON hỏng thì không cache,
lần gọi sau gọi lại LLM. Log lỗi không chứa tên món, điều kiêng, bệnh lý.
Dùng LLM giả, không cần mạng.
"""
import asyncio
import logging
from types import SimpleNamespace

import pytest

from services import meal_safety_ai

DIETARY = "Dị ứng hải sản"
CONDITIONS = ["hypertension"]
FOODS = ["Lẩu Thái", "Bánh xèo"]


class _FakeLLM:
    """Trả lần lượt từng phần tử trong `replies`; phần tử là Exception thì raise, là số thì ngủ."""

    def __init__(self, replies):
        self.replies = list(replies)
        self.calls = 0

    async def ainvoke(self, _messages):
        reply = self.replies[min(self.calls, len(self.replies) - 1)]
        self.calls += 1
        if isinstance(reply, BaseException):
            raise reply
        if isinstance(reply, (int, float)):
            await asyncio.sleep(reply)
            return SimpleNamespace(content='{"allergen_suspects": [], "habit_suspects": []}')
        return SimpleNamespace(content=reply)


@pytest.fixture
def fake_llm(monkeypatch):
    meal_safety_ai.clear_ai_safety_cache()
    monkeypatch.setattr(meal_safety_ai, "has_llm_credentials", lambda: True)
    holder = {}

    def install(replies):
        llm = _FakeLLM(replies)
        holder["llm"] = llm
        monkeypatch.setattr(meal_safety_ai, "build_chat_llm", lambda **_: llm)
        return llm

    yield install
    meal_safety_ai.clear_ai_safety_cache()


async def _run():
    return await meal_safety_ai.analyze_hidden_meal_risks(DIETARY, CONDITIONS, FOODS)


VALID_SUSPECT = (
    '{"allergen_suspects": [{"food": "Lẩu Thái", "reason": "thường có tôm, mực"}], "habit_suspects": []}'
)
VALID_EMPTY = '{"allergen_suspects": [], "habit_suspects": []}'


def test_timeout_constant_is_20_seconds():
    assert meal_safety_ai.MEAL_SAFETY_AI_TIMEOUT_SECONDS == 20.0


async def test_error_not_cached_and_next_call_retries(fake_llm):
    llm = fake_llm([RuntimeError("provider down"), VALID_SUSPECT])
    assert await _run() == []
    assert len(meal_safety_ai._RISK_CACHE) == 0
    out = await _run()
    assert llm.calls == 2
    assert [w["id"] for w in out] == ["ai_allergy_suspect"]


async def test_timeout_not_cached_and_next_call_retries(fake_llm, monkeypatch):
    monkeypatch.setattr(meal_safety_ai, "MEAL_SAFETY_AI_TIMEOUT_SECONDS", 0.01)
    llm = fake_llm([1.0, VALID_EMPTY])
    assert await _run() == []
    assert len(meal_safety_ai._RISK_CACHE) == 0
    assert await _run() == []
    assert llm.calls == 2
    assert len(meal_safety_ai._RISK_CACHE) == 1


async def test_quota_error_not_cached(fake_llm):
    llm = fake_llm([RuntimeError("429 RESOURCE_EXHAUSTED: quota exceeded"), VALID_EMPTY])
    assert await _run() == []
    assert len(meal_safety_ai._RISK_CACHE) == 0
    await _run()
    assert llm.calls == 2


async def test_valid_empty_answer_is_cached(fake_llm):
    llm = fake_llm([VALID_EMPTY, RuntimeError("không được gọi lần hai")])
    assert await _run() == []
    assert len(meal_safety_ai._RISK_CACHE) == 1
    assert await _run() == []
    assert llm.calls == 1


async def test_valid_suspect_answer_is_cached(fake_llm):
    llm = fake_llm([VALID_SUSPECT])
    first = await _run()
    second = await _run()
    assert llm.calls == 1
    assert first == second and first[0]["id"] == "ai_allergy_suspect"


@pytest.mark.parametrize("bad", [
    "xin lỗi, tôi không chắc",                     # không có JSON
    '{"allergen_suspects": [ {"food": ',            # JSON cụt
    "{}",                                           # thiếu cả hai khoá
    '{"allergen_suspects": "Lẩu Thái"}',            # sai kiểu
    '["Lẩu Thái"]',                                 # không phải object
    "",                                             # rỗng
])
async def test_broken_json_not_cached(fake_llm, bad):
    llm = fake_llm([bad, VALID_EMPTY])
    assert await _run() == []
    assert len(meal_safety_ai._RISK_CACHE) == 0
    await _run()
    assert llm.calls == 2
    assert len(meal_safety_ai._RISK_CACHE) == 1


@pytest.mark.parametrize("reply, kind", [
    (RuntimeError("provider down"), "other"),
    (RuntimeError("429 quota exceeded"), "quota"),
    ("không phải JSON", "parse"),
    (1.0, "timeout"),
])
async def test_error_log_is_warning_without_health_data(fake_llm, monkeypatch, caplog, reply, kind):
    monkeypatch.setattr(meal_safety_ai, "MEAL_SAFETY_AI_TIMEOUT_SECONDS", 0.01)
    fake_llm([reply])
    with caplog.at_level(logging.WARNING, logger=meal_safety_ai.logger.name):
        await _run()
    records = [r for r in caplog.records if r.name == meal_safety_ai.logger.name]
    assert len(records) == 1
    rec = records[0]
    assert rec.levelno == logging.WARNING
    text = rec.getMessage()
    assert f"kind={kind}" in text
    assert "error=" in text
    for secret in [*FOODS, DIETARY, "hải sản", "hypertension", "Lẩu", "tôm"]:
        assert secret not in text
