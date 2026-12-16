"""has_llm_credentials() của bộ lập lịch tập AI và phân tích an toàn bữa ăn xét khoá theo settings.LLM_PROVIDER."""
import pytest

from core.config import settings
from services import meal_safety_ai
from services.training import ai_planner

CHECKS = [ai_planner.has_llm_credentials, meal_safety_ai.has_llm_credentials]


def _set(monkeypatch, provider: str, openrouter_key: str, google_key: str) -> None:
    monkeypatch.setattr(settings, "LLM_PROVIDER", provider)
    monkeypatch.setattr(settings, "OPENROUTER_API_KEY", openrouter_key)
    monkeypatch.setattr(settings, "GOOGLE_API_KEY", google_key)


@pytest.mark.parametrize("check", CHECKS)
@pytest.mark.parametrize("provider", ["openrouter", " OpenRouter "])
def test_openrouter_key_without_google_key(monkeypatch, check, provider):
    _set(monkeypatch, provider, "or-test-key", "")
    assert check() is True


@pytest.mark.parametrize("check", CHECKS)
def test_openrouter_without_openrouter_key(monkeypatch, check):
    _set(monkeypatch, "openrouter", "  ", "google-test-key")
    assert check() is False


@pytest.mark.parametrize("check", CHECKS)
def test_gemini_without_google_key(monkeypatch, check):
    _set(monkeypatch, "gemini", "or-test-key", "")
    assert check() is False


@pytest.mark.parametrize("check", CHECKS)
def test_gemini_with_google_key(monkeypatch, check):
    _set(monkeypatch, "gemini", "", "google-test-key")
    assert check() is True
