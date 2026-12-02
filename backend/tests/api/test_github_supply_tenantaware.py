"""回归：GitHub 供给「Chief」消息路径 sender_bot_id 必须租户感知，禁止引用迁移后跨桶 bot 1。

背景：迁移后默认系统 bot（id=1）迁至每用户专属 org；group_chat_service.py 与
delegate_tool.py 的 GitHub 供给消息硬编码 `sender_bot_id=1` → 跨桶引用。
本组用例验证 `_resolve_tenant_sender_bot_id` 契约（不返回 bot 1、返回当前租户合法 bot 或 None）
与 delegate_tool GitHub 供给消息实际写入的 sender_bot_id ≠ 1。
"""
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db_session
from app.models import User
from app.models.bot import BotGroupMessage
from app.services.ai.agent.bot_manager import BotManager
from app.services.ai.agent.group_chat_service import _resolve_tenant_sender_bot_id
from app.services.ai.agent.tools.delegate_tool import DelegateTool
from tests.conftest_clean_users import make_test_user_id, track_test_bot, track_test_user


async def _create_user(db: AsyncSession, uid: int = None) -> User:
    if uid is None:
        uid = make_test_user_id()
    user = User(
        id=uid, email=f"gs{uid}@example.com", username=f"gsuser{uid}",
        hashed_password="hashed_password", is_active=True, role="researcher",
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    track_test_user(user.id)
    return user


async def _create_bot(db: AsyncSession, user_id: int, name: str, capabilities=None, is_chief: bool = False) -> int:
    from app.models.bot import AIBot
    bot = AIBot(
        tenant_id=1, created_by=user_id, name=name,
        persona_prompt="测试 Bot", visibility="private", status="active",
        capabilities=capabilities or [], is_chief=is_chief,
    )
    db.add(bot)
    await db.commit()
    await db.refresh(bot)
    track_test_bot(bot.id)
    return bot.id


class TestResolveTenantSenderBotId:
    """_resolve_tenant_sender_bot_id：绝不返回跨桶 bot 1。"""

    @pytest.mark.asyncio
    async def test_prefers_user_own_chief(self):
        async for db in get_db_session():
            user = await _create_user(db)
            chief_id = await _create_bot(db, user.id, "主控", ["delegate"], is_chief=True)
            rid = await _resolve_tenant_sender_bot_id(db, 1, user.id, chief_id)
            assert rid == chief_id  # 用户自有 Chief 优先

    @pytest.mark.asyncio
    async def test_skips_migrated_bot1(self):
        async for db in get_db_session():
            user = await _create_user(db)
            bid = await _create_bot(db, user.id, "配方专家", ["generate_formula", "rag_retrieve"])
            # preferred=1：bot 1 已迁至 org 1601，tenant=1 查询 get_bot(1,1) 返回 None → 回退租户 bot
            rid = await _resolve_tenant_sender_bot_id(db, 1, user.id, 1)
            assert rid != 1
            assert rid == bid  # 回退到用户自有可见 bot

    @pytest.mark.asyncio
    async def test_no_chief_returns_tenant_bot_not_bot1(self):
        async for db in get_db_session():
            user = await _create_user(db)
            bid = await _create_bot(db, user.id, "安全专家", ["safety_assess", "rag_retrieve"])
            rid = await _resolve_tenant_sender_bot_id(db, 1, user.id, None)
            assert rid != 1
            assert rid == bid

    @pytest.mark.asyncio
    async def test_never_returns_bot1_for_any_preferred(self):
        async for db in get_db_session():
            user = await _create_user(db)
            await _create_bot(db, user.id, "配方专家", ["generate_formula"])
            # 即使 preferred=1（跨桶 bot），也不得返回 1
            for preferred in (1, None, 999999):
                rid = await _resolve_tenant_sender_bot_id(db, 1, user.id, preferred)
                assert rid != 1


class TestDelegateGithubSupplyMessage:
    """delegate_tool GitHub 供给消息：sender_bot_id 不得引用 bot 1。"""

    @pytest.mark.asyncio
    async def test_github_supply_message_not_bot1(self):
        from unittest.mock import AsyncMock, MagicMock, patch

        from app.infrastructure.bots_impl import SQLAlchemyGroupChatRepository
        from app.models.bot import AIBot

        async for db in get_db_session():
            user = await _create_user(db)
            chief_id = await _create_bot(db, user.id, "主控", ["delegate"], is_chief=True)
            repo = SQLAlchemyGroupChatRepository(db)
            group = await repo.create_group(1, "gs-群", chief_id, user.id, [chief_id])

            # 供给 bot（GitHub 供给创建的专家）
            supply_bot = AIBot(
                tenant_id=1, created_by=user.id, name="配方专家",
                persona_prompt="测试", visibility="org", status="active",
                capabilities=["generate_formula"], is_chief=False,
            )
            db.add(supply_bot)
            await db.commit()
            await db.refresh(supply_bot)

            exec_mock = MagicMock()
            exec_mock.final_response = "ok"
            exec_mock.execution_id = "exec-gh"
            with patch.object(BotManager, "find_bot_by_capability", new=AsyncMock(return_value=None)):
                with patch.object(BotManager, "find_or_create_temporary_expert", new=AsyncMock(return_value=None)):
                    with patch.object(BotManager, "execute_agent_task", new=AsyncMock(return_value=exec_mock)):
                        with patch(
                            "app.services.ai.agent.github_supply_service.recruit_expert_from_github",
                            new=AsyncMock(return_value=(supply_bot, True, "github")),
                        ):
                            tool = DelegateTool()
                            ctx = {
                                "db": db, "user_id": user.id, "tenant_id": 1,
                                "group_id": group.id, "chief_bot_id": chief_id,
                            }
                            await tool.execute({"capability": "配方设计", "task": "设计配方"}, ctx)

            msgs = (await db.execute(
                select(BotGroupMessage).where(BotGroupMessage.group_id == group.id)
            )).scalars().all()
            gh = [m for m in msgs if "GitHub供给" in (m.content or "")]
            assert gh, "GitHub 供给消息应已写入"
            # 不得引用迁移后的 bot 1
            assert all(m.sender_bot_id != 1 for m in gh)
            # 群 Chief 有效（is_chief=True）时应使用用户自有 Chief
            assert gh[0].sender_bot_id == chief_id
