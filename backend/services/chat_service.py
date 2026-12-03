"""Chat Service — Quản lý vòng đời phiên chat, lịch sử tin nhắn và tích hợp AI Agent."""
import uuid
from datetime import datetime, timezone, timedelta
from typing import Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from fastapi import HTTPException, status

from models.chat import ChatSession, ChatMessage
from models.profile import EQUIPMENT_LABELS, MEDICAL_CONDITION_LABELS, UserProfile
from services import agent_actions
from services.agent_actions import log_workout_for_user
from services.ai_agents.fitness_advisor import AgentToolContext, ChatAgentException, fitness_agent
from services.foods.lookup import search_foods
from services.intent_classifier import try_fast_route
from services.meals import daily_summary
from services.health_rules import declared_conditions
from services.progress import progress_summary_for_agent
from services.training.personalization import personalize_training_for_user
from services.training.progress import training_summary_for_agent
from services.training.recommend import recommendation_for_user


class ChatService:
    """Quản lý các thao tác lưu trữ và tương tác chatbot của người dùng."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def handle_chat(
        self,
        user_id: uuid.UUID,
        message: str,
        session_id: Optional[uuid.UUID] = None,
    ) -> tuple[uuid.UUID, str, list[dict], list[dict[str, str]]]:
        """Xử lý luồng chat chuẩn:

        1. Kiểm tra quyền session (nếu có); nếu mới tạo UUID mới.
        2. Lấy 10 tin nhắn gần nhất TRƯỚC tin hiện tại làm ngữ cảnh.
        3. Đọc hồ sơ (chỉ thông tin cơ bản; con số chỉ số do công cụ calc_body_metrics tính).
        4. Gọi agent AI. Công cụ ghi (log_meal, log_body_metric) ghi trong SAVEPOINT, chưa commit.
        5. Chỉ khi gọi AI thành công mới lưu cả tin user và tin AI (kèm sources) trong 1 transaction.
        """
        is_new_session = False
        target_session_id = session_id

        # ── Bước 1: Kiểm tra quyền sở hữu session ──────────────────────────────
        if target_session_id is not None:
            stmt = select(ChatSession).where(
                ChatSession.id == target_session_id,
                ChatSession.user_id == user_id,
            )
            res = await self.db.execute(stmt)
            existing_session = res.scalar_one_or_none()
            if existing_session is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Phiên trò chuyện không tồn tại hoặc không thuộc quyền sở hữu của bạn.",
                )
        else:
            is_new_session = True
            target_session_id = uuid.uuid4()

        # ── Bước 2: Lấy 10 tin nhắn gần nhất TRƯỚC tin hiện tại ────────────────
        history: list[dict] = []
        if not is_new_session:
            history_stmt = (
                select(ChatMessage)
                .where(ChatMessage.session_id == target_session_id)
                .order_by(ChatMessage.created_at.desc())
                .limit(10)
            )
            history_res = await self.db.execute(history_stmt)
            recent_msgs = history_res.scalars().all()
            # Đảo ngược lại để đúng thứ tự thời gian tăng dần
            for m in reversed(recent_msgs):
                history.append({"role": m.role, "content": m.content})

        # ── Bước 3: Lấy hồ sơ của user (KHÔNG đưa chỉ số tính toán vào prompt) ──
        profile = await self._load_profile(user_id)
        profile_data = None
        if profile is not None:
            profile_data = {
                "age": profile.age,
                "gender": profile.gender,
                "height_cm": profile.height_cm,
                "weight_kg": profile.weight_kg,
                "activity_level": profile.activity_level,
                "fitness_goal": profile.fitness_goal,
                "dietary_restrictions": profile.dietary_restrictions,
                # Bệnh lý tự khai báo: TÊN tiếng Việt (không phải mã); ghi chú là dữ liệu người dùng nhập
                "medical_conditions": [MEDICAL_CONDITION_LABELS[c]
                                       for c in declared_conditions(profile.medical_conditions)],
                "medical_notes": profile.medical_notes,
                "available_equipment": [EQUIPMENT_LABELS.get(c, c)
                                        for c in (getattr(profile, "available_equipment", None) or ())],
            }

        # ── Bước 4: Intent Classifier Fast-Path & FitnessAdvisorAgent ──
        tool_context = AgentToolContext(
            load_profile=lambda: self._load_profile(user_id),
            lookup_food=lambda query: search_foods(self.db, query),
            load_daily_summary=lambda day: self._load_daily_summary(user_id, day),
            load_progress_summary=lambda days: self._load_progress_summary(user_id, days),
            load_recommendation=lambda experience: self._load_recommendation(user_id, experience),
            load_training_summary=lambda: self._load_training_summary(user_id),
            log_meal=lambda query, grams, meal_type, ref: agent_actions.log_meal(
                self.db, user_id, query, grams, meal_type, ref),
            log_body_metric=lambda weight, waist, replace: agent_actions.log_body_metric(
                self.db, user_id, weight, waist, replace),
            log_workout=lambda act, mins, inten, cat, notes: log_workout_for_user(
                self.db, user_id, act, mins, inten, cat, notes
            ),
            personalize_training=lambda eq, fb, exp: personalize_training_for_user(
                self.db, user_id, equipment_text=eq, feedback_text=fb, experience=exp
            ),
        )
        writes: list[dict[str, str]] = []
        fast_result = await try_fast_route(self.db, message)
        if fast_result is not None:
            ai_reply, sources = fast_result
        else:
            try:
                ai_reply = await fitness_agent.chat(
                    history=history,
                    user_message=message,
                    profile_data=profile_data,
                    tool_context=tool_context,
                )
            except ChatAgentException as e:
                raise HTTPException(status_code=e.status_code, detail=e.message)
            sources = tool_context.sources
            writes = list(tool_context.writes)

        # ── Bước 5: Lưu cả tin user và tin AI trong 1 transaction an toàn ──────
        try:
            now = datetime.now(timezone.utc)
            if is_new_session:
                title = message[:50].strip() if len(message) > 50 else message.strip()
                new_session = ChatSession(
                    id=target_session_id,
                    user_id=user_id,
                    title=title,
                    created_at=now,
                )
                self.db.add(new_session)

            user_msg = ChatMessage(
                session_id=target_session_id,
                role="user",
                content=message,
                created_at=now,
            )
            ai_msg = ChatMessage(
                session_id=target_session_id,
                role="assistant",
                content=ai_reply,
                sources=sources or None,
                created_at=now + timedelta(microseconds=50),
            )
            self.db.add(user_msg)
            self.db.add(ai_msg)

            await self.db.commit()
        except Exception as e:
            await self.db.rollback()
            import logging
            logging.getLogger(__name__).exception("Failed to save chat: %s", type(e).__name__)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Không thể lưu lịch sử cuộc trò chuyện. Vui lòng thử lại sau.",
            )

        # writes: {"kind", "summary"} của các lần agent ghi thành công (giao diện hiện "Đã ghi … · Mở …")
        return target_session_id, ai_reply, sources, list(writes)

    async def _load_daily_summary(self, user_id: uuid.UUID, day) -> dict:
        # SAVEPOINT: lỗi DB ở đây không làm hỏng transaction lưu tin nhắn của lượt chat
        async with self.db.begin_nested():
            return await daily_summary(self.db, user_id, day)

    async def _load_progress_summary(self, user_id: uuid.UUID, days: int) -> dict:
        async with self.db.begin_nested():
            return await progress_summary_for_agent(self.db, user_id, days)

    async def _load_recommendation(self, user_id: uuid.UUID, experience) -> dict:
        async with self.db.begin_nested():
            return await recommendation_for_user(self.db, user_id, experience)

    async def _load_training_summary(self, user_id: uuid.UUID) -> dict:
        async with self.db.begin_nested():
            return await training_summary_for_agent(self.db, user_id)

    async def _load_profile(self, user_id: uuid.UUID) -> Optional[UserProfile]:
        res = await self.db.execute(select(UserProfile).where(UserProfile.user_id == user_id))
        return res.scalar_one_or_none()

    async def get_user_sessions(self, user_id: uuid.UUID) -> list[ChatSession]:
        """Lấy danh sách các phiên chat của user, mới nhất xếp trước."""
        stmt = (
            select(ChatSession)
            .where(ChatSession.user_id == user_id)
            .order_by(ChatSession.created_at.desc())
        )
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    async def get_session_messages(
        self, user_id: uuid.UUID, session_id: uuid.UUID
    ) -> list[ChatMessage]:
        """Lấy danh sách tin nhắn của một phiên chat theo thứ tự thời gian.

        Bảo vệ quyền riêng tư: Trả 404 nếu session không tồn tại hoặc không thuộc user.
        """
        # Kiểm tra session thuộc user
        session_stmt = select(ChatSession).where(
            ChatSession.id == session_id,
            ChatSession.user_id == user_id,
        )
        session_res = await self.db.execute(session_stmt)
        session = session_res.scalar_one_or_none()
        if session is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Phiên trò chuyện không tồn tại hoặc không thuộc quyền sở hữu của bạn.",
            )

        msg_stmt = (
            select(ChatMessage)
            .where(ChatMessage.session_id == session_id)
            .order_by(ChatMessage.created_at.asc())
        )
        msg_res = await self.db.execute(msg_stmt)
        return list(msg_res.scalars().all())

    async def delete_session(self, user_id: uuid.UUID, session_id: uuid.UUID) -> None:
        """Xoá phiên của user (tin nhắn bị xoá theo FK ON DELETE CASCADE). Không thuộc user → 404."""
        session = (await self.db.execute(select(ChatSession).where(
            ChatSession.id == session_id, ChatSession.user_id == user_id))).scalar_one_or_none()
        if session is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Phiên trò chuyện không tồn tại hoặc không thuộc quyền sở hữu của bạn.",
            )
        await self.db.delete(session)
        await self.db.commit()
