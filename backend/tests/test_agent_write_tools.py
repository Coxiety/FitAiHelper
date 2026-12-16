"""Tests lát E2: công cụ log_meal / log_body_metric của agent, prompt quy tắc 13, 16, 20, 21, và ChatService
gắn hàm ghi với user_id từ JWT. Mô hình là FakeChatModel; không gọi Gemini.
"""
import json
import logging
import uuid
from unittest.mock import AsyncMock, patch

import pytest
from httpx import AsyncClient
from langchain_core.messages import AIMessage, ToolMessage
from sqlalchemy import func, select

from models.meal_log import MealLog
from models.user import User
from services import agent_actions
from services.ai_agents import fitness_advisor
from services.ai_agents.fitness_advisor import (
    MAX_MEAL_WRITES_PER_TURN,
    WRITE_LIMIT_CODE,
    AgentToolContext,
    build_system_prompt,
    build_tools,
    fitness_agent,
)
from tests.fakes import FakeChatModel, tool_call

READ_TOOLS = {"search_knowledge", "calc_body_metrics", "lookup_food", "get_daily_summary", "get_progress_summary",
              "recommend_program", "get_training_summary"}

WRITTEN_MEAL = {
    "status": agent_actions.WRITTEN, "da_ghi": True, "kind": "meal", "ten": "Gạo trắng nấu chín (cơm, không muối)",
    "grams": 150.0, "summary": "Đã ghi 150 g Gạo trắng nấu chín (cơm, không muối) vào bữa trưa ngày 2026-11-30",
    "cach_sua": agent_actions.EDIT_MEAL_HINT, "health_warnings": [],
    "citation": {"source_code": "USDA_SR_LEGACY_2018", "title": "USDA FoodData Central — SR Legacy",
                 "authors_org": "USDA", "year": 2018, "page": None, "ref": "fdc_id 169757"},
}


def tools_of(ctx):
    return {t.name: t for t in build_tools(ctx)}


# ── Có / không có công cụ ghi ────────────────────────────────────────────────
def test_write_tools_only_when_writers_given_and_take_no_user_id():
    assert set(tools_of(AgentToolContext())) == READ_TOOLS
    ctx = AgentToolContext(log_meal=AsyncMock(), log_body_metric=AsyncMock())
    tools = tools_of(ctx)
    assert set(tools) == READ_TOOLS | {"log_meal", "log_body_metric"}
    assert set(tools["log_meal"].args) == {"food_query", "grams", "meal_type", "food_ref"}
    assert set(tools["log_body_metric"].args) == {"weight_kg", "waist_cm", "replace"}
    for t in ("log_meal", "log_body_metric"):
        assert not any("user" in a for a in tools[t].args)


# ── log_meal ─────────────────────────────────────────────────────────────────
async def test_log_meal_tool_passes_args_records_write_and_moves_citation_to_sources():
    fn = AsyncMock(return_value=dict(WRITTEN_MEAL))
    ctx = AgentToolContext(log_meal=fn)
    out = json.loads(await tools_of(ctx)["log_meal"].ainvoke(
        {"food_query": "cơm", "grams": 150, "meal_type": "trua"}))
    fn.assert_awaited_once_with("cơm", 150.0, "trua", None)
    assert out["status"] == agent_actions.WRITTEN and "citation" not in out      # nguồn không gửi cho mô hình
    assert ctx.writes == [{"kind": "meal", "summary": WRITTEN_MEAL["summary"]}]
    assert ctx.sources == [{"title": "USDA FoodData Central — SR Legacy", "authors_org": "USDA", "year": 2018,
                            "page": None, "ref": "fdc_id 169757"}]


async def test_log_meal_ask_again_records_nothing():
    fn = AsyncMock(return_value={"status": agent_actions.ASK_AGAIN, "da_ghi": False,
                                 "lua_chon": [{"food_ref": "USDA:171077"}]})
    ctx = AgentToolContext(log_meal=fn)
    out = json.loads(await tools_of(ctx)["log_meal"].ainvoke(
        {"food_query": "ức gà", "grams": 100, "meal_type": "trua"}))
    assert out["status"] == agent_actions.ASK_AGAIN
    assert ctx.writes == [] and ctx.sources == []


async def test_log_meal_food_ref_is_passed_through():
    fn = AsyncMock(return_value=dict(WRITTEN_MEAL))
    ctx = AgentToolContext(log_meal=fn)
    await tools_of(ctx)["log_meal"].ainvoke(
        {"food_query": "ức gà", "grams": 120, "meal_type": "trua", "food_ref": "USDA:171477"})
    fn.assert_awaited_once_with("ức gà", 120.0, "trua", "USDA:171477")


async def test_meal_write_limit_per_turn():
    fn = AsyncMock(side_effect=lambda *a: dict(WRITTEN_MEAL))
    ctx = AgentToolContext(log_meal=fn)
    tool = tools_of(ctx)["log_meal"]
    for _ in range(MAX_MEAL_WRITES_PER_TURN):
        assert json.loads(await tool.ainvoke({"food_query": "cơm", "grams": 100, "meal_type": "trua"}))["da_ghi"]
    fourth = await tool.ainvoke({"food_query": "cơm", "grams": 100, "meal_type": "trua"})
    assert fourth.startswith(WRITE_LIMIT_CODE)
    assert fn.await_count == MAX_MEAL_WRITES_PER_TURN and len(ctx.writes) == MAX_MEAL_WRITES_PER_TURN


async def test_log_meal_unexpected_error_is_generic_and_not_logged(caplog):
    fn = AsyncMock(side_effect=RuntimeError("chi tiết bí mật 150 g cơm"))
    ctx = AgentToolContext(log_meal=fn)
    with caplog.at_level(logging.INFO):
        out = json.loads(await tools_of(ctx)["log_meal"].ainvoke(
            {"food_query": "cơm", "grams": 150, "meal_type": "trua"}))
    assert out == {"status": agent_actions.UNAVAILABLE, "loi": agent_actions.UNAVAILABLE_MEAL, "da_ghi": False}
    assert "bí mật" not in caplog.text and "cơm" not in caplog.text
    assert ctx.writes == []


async def test_bad_argument_types_from_llm_become_param_error_without_calling_writer():
    fn = AsyncMock()

    def script(messages, i, tool_choice):
        if i == 0:
            return tool_call("log_meal", {"food_query": "cơm", "grams": "nhiều", "meal_type": "trua"})
        return AIMessage(content="Bạn ăn khoảng bao nhiêu gam?")

    fake = FakeChatModel(script)
    ctx = AgentToolContext(log_meal=fn)
    with patch.object(fitness_agent, "llm", fake):
        await fitness_agent.chat(history=[], user_message="ghi cơm", tool_context=ctx)
    msgs = [m for m in fake.calls[-1]["messages"] if isinstance(m, ToolMessage)]
    assert "Lỗi tham số" in msgs[0].content
    fn.assert_not_awaited()


# ── log_body_metric ──────────────────────────────────────────────────────────
async def test_body_metric_tool_defaults_and_limit():
    written = {"status": agent_actions.WRITTEN, "da_ghi": True, "kind": "body_metric",
               "summary": "Đã ghi cân nặng 68.5 kg ngày 2026-11-30"}
    fn = AsyncMock(return_value=written)
    ctx = AgentToolContext(log_body_metric=fn)
    tool = tools_of(ctx)["log_body_metric"]
    json.loads(await tool.ainvoke({"weight_kg": 68.5}))
    fn.assert_awaited_once_with(68.5, None, False)               # replace mặc định False
    assert ctx.writes == [{"kind": "body_metric", "summary": written["summary"]}]
    assert (await tool.ainvoke({"weight_kg": 68.0, "replace": True})).startswith(WRITE_LIMIT_CODE)
    assert fn.await_count == 1


async def test_body_metric_exists_is_not_a_write():
    fn = AsyncMock(return_value={"status": agent_actions.METRIC_EXISTS, "da_ghi": False,
                                 "so_do_cu": {"weight_kg": 70.0, "waist_cm": None}})
    ctx = AgentToolContext(log_body_metric=fn)
    out = json.loads(await tools_of(ctx)["log_body_metric"].ainvoke({"weight_kg": 69}))
    assert out["status"] == agent_actions.METRIC_EXISTS and ctx.writes == []


# ── Prompt ───────────────────────────────────────────────────────────────────
def test_prompt_rules_13_and_16_no_longer_claim_read_only():
    prompt = build_system_prompt(None)
    assert "Công cụ chỉ đọc: không ghi, sửa hay xoá được nhật ký" not in prompt
    assert "Công cụ chỉ đọc: muốn ghi cân nặng" not in prompt
    assert "làm theo quy tắc 21 (log_meal)" in prompt
    assert "làm theo quy tắc 21 (log_body_metric)" in prompt
    assert 'mục "Ghi cân nặng" ở trang Tổng quan' in prompt
    assert "log_workout" in prompt                          # quy tắc 18 hỗ trợ ghi buổi tập tự do


def test_prompt_rule_21_write_rules():
    prompt = build_system_prompt(None)
    for phrase in [
        "21. GHI DỮ LIỆU",
        "Câu HỎI về calo hay dinh dưỡng của một món KHÔNG phải yêu cầu ghi",
        "Chỉ ghi được cho HÔM NAY",
        "KHÔNG tự đoán số gam",
        "KHÔNG tự chọn bữa",
        "GHI_CAN_HOI_LAI",
        "GHI_CHI_CO_NGUYEN_LIEU_SONG",
        "TUYỆT ĐỐI không tự chọn thay người dùng",
        "SO_DO_DA_CO",
        "replace=true",
        "LUÔN báo lại đúng những gì đã ghi",
        "cach_sua",
        "KHÔNG nói đã ghi khi status khác DA_GHI",
        WRITE_LIMIT_CODE,
        "Chat không có cách ghi cho người dùng khác",
    ]:
        assert phrase in prompt, phrase


def test_prompt_rule_20_lists_write_tools_for_warnings():
    prompt = build_system_prompt(None)
    assert 'log_meal (domain "nutrition" và "general") và log_body_metric (domain "general")' in prompt
    assert "Sau khi log_meal hoặc log_body_metric ghi xong, PHẢI nêu lại message" in prompt


# ── ChatService: ghi đúng user lấy từ JWT, commit cùng tin nhắn ─────────────
REGISTER_URL = "/api/v1/auth/register"
LOGIN_URL = "/api/v1/auth/login"
CHAT_URL = "/api/v1/chat"


async def login(client: AsyncClient, suffix: str) -> str:
    email = f"writer{suffix}-{uuid.uuid4().hex[:6]}@fitai.vn"
    await client.post(REGISTER_URL, json={"email": email, "password": "Password@123"})
    res = await client.post(LOGIN_URL, data={"username": email, "password": "Password@123"},
                            headers={"Content-Type": "application/x-www-form-urlencoded"})
    return res.json()["access_token"]


async def user_id_of(db, token_owner_email_prefix: str):
    return (await db.execute(select(User.id).where(User.email.like(f"{token_owner_email_prefix}%")))).scalar_one()


@pytest.mark.asyncio
async def test_chat_service_writes_meal_for_jwt_user_only(async_client: AsyncClient, db_session):
    token_a = await login(async_client, "a")
    token_b = await login(async_client, "b")

    async def fake_chat(history, user_message, profile_data=None, tool_context=None):
        tools = {t.name: t for t in build_tools(tool_context)}
        await tools["log_meal"].ainvoke({"food_query": "cơm", "grams": 150, "meal_type": "trua"})
        return "Đã ghi 150 g cơm vào bữa trưa."

    with patch("services.chat_service.fitness_agent.chat", new=fake_chat):
        res = await async_client.post(CHAT_URL, json={"message": "ghi giúp 150 g cơm bữa trưa"},
                                      headers={"Authorization": f"Bearer {token_a}"})
    assert res.status_code == 200
    # writes: dòng "Đã ghi …" cho giao diện (lát E4)
    writes = res.json()["writes"]
    assert len(writes) == 1 and writes[0]["kind"] == "meal"
    assert writes[0]["summary"].startswith("Đã ghi 150 g Gạo trắng nấu chín")
    # Nguồn của món vừa ghi có trong sources của lượt
    assert any(s.get("ref") == "fdc_id 169757" for s in res.json()["sources"])
    a = await user_id_of(db_session, "writera-")
    b = await user_id_of(db_session, "writerb-")
    count = lambda uid: select(func.count()).select_from(MealLog).where(MealLog.user_id == uid)  # noqa: E731
    assert (await db_session.execute(count(a))).scalar_one() == 1
    assert (await db_session.execute(count(b))).scalar_one() == 0
    assert token_b  # B không gọi gì: không có dòng nào


def test_chat_service_wires_writers_with_server_user_id():
    """Mã nguồn ChatService truyền user_id của request (không có tham số user cho mô hình)."""
    import inspect
    from services import chat_service
    src = inspect.getsource(chat_service.ChatService.handle_chat)
    assert "agent_actions.log_meal(\n                self.db, user_id," in src
    assert "agent_actions.log_body_metric(\n                self.db, user_id," in src


def test_agent_module_exposes_limits():
    assert fitness_advisor.MAX_METRIC_WRITES_PER_TURN == 1 and MAX_MEAL_WRITES_PER_TURN == 3


def test_prompt_and_log_meal_have_no_real_example_food_ref():
    prompt = build_system_prompt(None)
    assert "USDA:171477" not in prompt
    tools = tools_of(AgentToolContext(log_meal=AsyncMock()))
    assert "USDA:171477" not in (tools["log_meal"].description or "")
    assert "VN:1004" not in (tools["log_meal"].description or "")


def test_format_food_results_includes_food_ref():
    from types import SimpleNamespace
    from services.foods.lookup import MATCH_EXACT, FoodMatch
    from services.foods.sources import USDA_SR

    f = SimpleNamespace(
        name_vi="Crustaceans, lobster, northern, cooked, moist heat",
        name_en="Crustaceans, lobster, northern, cooked, moist heat",
        name_original="Crustaceans, lobster, northern, cooked, moist heat",
        group_name="Thuỷ sản",
        refuse_pct=None,
        preparation="cooked",
        source=SimpleNamespace(code=USDA_SR, title="USDA", authors_org="USDA", year=2018),
        source_ref="174209",
        source_page=None,
        energy_kcal=89.0,
        protein_g=19.0,
        fat_g=0.86,
        carb_g=0.0,
        fiber_g=0.0,
        water_g=77.0,
        ash_g=2.0,
    )
    out = fitness_advisor.format_food_results("tôm hùm", [FoodMatch(food=f, level=MATCH_EXACT)], 500.0)
    assert "food_ref: USDA:174209" in out


@pytest.mark.asyncio
async def test_chat_without_writes_returns_empty_writes(async_client: AsyncClient):
    token = await login(async_client, "c")
    with patch("services.chat_service.fitness_agent.chat", new=AsyncMock(return_value="Xin chào")):
        res = await async_client.post(CHAT_URL, json={"message": "100 g cơm bao nhiêu calo?"},
                                      headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200 and res.json()["writes"] == []


@pytest.mark.asyncio
async def test_chat_body_metric_write_is_reported(async_client: AsyncClient):
    token = await login(async_client, "d")

    async def fake_chat(history, user_message, profile_data=None, tool_context=None):
        tools = {t.name: t for t in build_tools(tool_context)}
        await tools["log_body_metric"].ainvoke({"weight_kg": 68.5})
        return "Đã ghi cân nặng 68,5 kg."

    with patch("services.chat_service.fitness_agent.chat", new=fake_chat):
        res = await async_client.post(CHAT_URL, json={"message": "hôm nay mình nặng 68,5 kg"},
                                      headers={"Authorization": f"Bearer {token}"})
    writes = res.json()["writes"]
    assert writes == [{"kind": "body_metric", "summary": writes[0]["summary"]}]
    assert writes[0]["summary"].startswith("Đã ghi cân nặng 68,5 kg")


def test_format_food_results_handles_vi_en_translation_multiple_matches():
    from types import SimpleNamespace
    from services.foods.lookup import MATCH_ALL_WORDS, FoodMatch
    from services.foods.sources import USDA_SR

    def _lobster(ref, name, prep):
        return FoodMatch(
            food=SimpleNamespace(
                name_vi=name,
                name_en=name,
                name_original=name,
                group_name="Thuỷ sản",
                refuse_pct=None,
                preparation=prep,
                source=SimpleNamespace(code=USDA_SR, title="USDA", authors_org="USDA", year=2018),
                source_ref=ref,
                source_page=None,
                energy_kcal=89.0,
                protein_g=19.0,
                fat_g=0.86,
                carb_g=0.0,
                fiber_g=0.0,
                water_g=77.0,
                ash_g=2.0,
            ),
            level=MATCH_ALL_WORDS,
            matched_via="tôm hùm → lobster",
        )

    out = fitness_advisor.format_food_results(
        "tôm hùm",
        [
            _lobster("174208", "Crustaceans, lobster, northern, raw", "raw"),
            _lobster("174209", "Crustaceans, lobster, northern, cooked, moist heat", "cooked"),
        ],
        500.0,
    )
    assert "ĐÂY LÀ CÁC MỤC ĐÚNG MÓN NGƯỜI DÙNG HỎI (bảng USDA dùng tên tiếng Anh, tôm hùm → lobster)" in out
    assert "khớp: đúng món (dịch Việt–Anh)" in out
    assert "Khớp qua dịch Việt–Anh (tôm hùm → lobster)" in out
    assert "khớp: chỉ chứa từ khoá" not in out
    assert "là thực phẩm KHÁC" not in out
    assert "Có NHIỀU dòng khớp" in out
    assert "food_ref: USDA:174208" in out
    assert "food_ref: USDA:174209" in out


def test_system_prompt_requires_lookup_before_asking_or_denying():
    prompt = fitness_advisor.build_system_prompt(None)
    assert "KHÔNG bao giờ nói bảng thực phẩm chưa có món hay liệt kê các mục gần nhất từ trí nhớ" in prompt
    assert "PHẢI gọi `lookup_food` TRƯỚC cho đúng tên món" in prompt
    assert "ĐÂY CHÍNH LÀ món người dùng hỏi" in prompt
