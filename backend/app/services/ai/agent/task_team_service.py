"""
任务团队自动组建服务（v3.3 任务驱动自动建群）

流程：任务解析 → 专业配人（L1/L2/L3 含实时招募 AI 员工）→ 同事务建群+建任务+写消息
→ 触发后台自主派单。

事务一致性（M8）：建群（commit=False）+ 建任务记录 + 写初始消息 在**同一事务**，
最后统一 commit；任一失败整体回滚。
限流（M7）：同用户 5 分钟 1 次。
"""
from __future__ import annotations

import asyncio
import logging
import time
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from ....infrastructure.bots_impl import SQLAlchemyGroupChatRepository
from ....models.task_group import TaskGroup
from .bot_manager import BotManager
from .role_templates import ROLE_TEMPLATES, get_role_template
from .task_planner import get_task_planner

logger = logging.getLogger(__name__)

# auto-team 频率限制（秒）
AUTO_TEAM_RATE_LIMIT_SECONDS = 300
# 模块级限流表：user_id -> 上次 auto-team 时间戳
_LAST_AUTO_TEAM_AT: dict[int, float] = {}


async def _resolve_tenant_chief_bot(
    db: AsyncSession, tenant_id: int, user_id: int, create_if_missing: bool = True,
) -> Any | None:
    """租户感知解析团队主控（Chief）Bot，避免硬编码引用跨租户 bot。

    背景：迁移后默认系统 bot（id=1）已迁至每用户专属 org，历史硬编码 `bot 1`
    会在无 Chief 场景下引用跨桶 bot，导致自主派单取到 None（Chief 不可用）。

    优先级（仅限当前租户，绝不跨桶）：
      1. 租户内 is_chief=True 的 bot；
      2. 用户自有可见 bot 中名称含 “chief”；
      3. 用户自有可见 bot（作为降级 Chief）；
      4. 任意租户可见 bot（名称含 chief 优先）；
      5. create_if_missing 且租户内无任何 bot 时，动态创建临时主控 bot；
      6. 以上均不可用时返回 None（调用方优雅降级，禁止引用 bot 1）。
    """
    bm = BotManager(db)
    chief = await bm.get_chief(tenant_id, user_id)
    if chief is not None:
        return chief
    bots = await bm.list_visible_bots(tenant_id, user_id)
    # 优先用户自有 bot（created_by==user_id），其次任何可见租户 bot；均限定当前租户。
    own = [b for b in bots if getattr(b, "created_by", None) == user_id]
    pool = own or bots
    for b in pool:
        if "chief" in (b.name or "").lower():
            return b
    if pool:
        return pool[0]
    if create_if_missing:
        try:
            return await bm.create_temporary_expert("主控专家", tenant_id, user_id)
        except Exception as e:  # noqa: BLE001
            logger.warning(f"[TaskTeam] 租户 {tenant_id} 主控 Bot 动态创建失败: {e}")
    return None


class TaskTeamService:
    def __init__(self, db: AsyncSession):
        self._db = db
        self._repo = SQLAlchemyGroupChatRepository(db)
        self._bot_manager = BotManager(db)

    async def _check_rate_limit(self, user_id: int) -> bool:
        """auto-team 限流：Redis 启用时用 SET NX；否则用进程内存表。"""
        from ....core.distributed.redis_client import (
            is_redis_enabled,
            make_rate_limit_key,
            redis_set_nx,
        )
        if is_redis_enabled():
            return await redis_set_nx(
                make_rate_limit_key("auto_team_rate", user_id),
                AUTO_TEAM_RATE_LIMIT_SECONDS,
            )
        last = _LAST_AUTO_TEAM_AT.get(user_id, 0.0)
        now = time.time()
        return (now - last) >= AUTO_TEAM_RATE_LIMIT_SECONDS

    async def create_task_team(
        self, tenant_id: int, user_id: int, content: str,
        constraints: dict | None = None,
    ) -> dict[str, Any]:
        """创建研发任务：解析角色 → 配人 → 建群 → 派单。返回 task_id/group_id。"""
        content = content.strip()
        if not content:
            raise ValueError("任务内容不能为空")
        if not await self._check_rate_limit(user_id):
            raise ValueError("创建任务过于频繁，请 5 分钟后再试")

        # ① 任务解析
        bots = await self._bot_manager.list_visible_bots(tenant_id, user_id)
        available_bots = [
            {
                "id": b.id,
                "name": b.name,
                "description": b.description or "",
                "capabilities": b.capabilities or [],
            }
            for b in bots
        ]
        plan = await get_task_planner().plan(content, ROLE_TEMPLATES, available_bots)
        logger.info(f"[TaskTeam] 任务规划完成: {plan}")

        # ② 专业配人
        member_bot_ids: list[int] = []
        recruit_names: list[str] = []
        github_recruit_names: list[str] = []
        task_ctx = content[:500]
        for item in plan["roles"]:
            role = get_role_template(item.get("role_key", ""))
            if role is None:
                continue
            bot = None
            # L1：LLM 已匹配的 Bot 或评分匹配
            matched_id = item.get("matched_bot_id")
            if matched_id:
                bot = await self._bot_manager.get_bot(int(matched_id), tenant_id)
            if bot is None:
                bot, _score = await self._bot_manager.match_bot_to_role(role, tenant_id, user_id)
            # L2：实时招募 AI 员工
            if bot is None:
                bot, recruited = await self._bot_manager.recruit_bot_from_role_template(
                    role, tenant_id, user_id, task_ctx,
                )
                if bot is not None and recruited:
                    recruit_names.append(bot.name)
            # L2.5：GitHub 自动供给（v3.4）——建群阶段也从 GitHub 获取开源专家/技能模板
            if bot is None and not github_recruit_names:
                from .github_supply_service import recruit_expert_from_github
                bot, recruited, source = await recruit_expert_from_github(
                    self._db, role.name, item.get("task") or content, tenant_id, user_id,
                )
                if bot is not None:
                    github_recruit_names.append(bot.name)
                    if source:
                        recruit_names.append(f"{bot.name}（{source}）")
            # L3：兜底（综合任务专家）
            if bot is None:
                bot = await self._bot_manager.create_temporary_expert(role.name, tenant_id, user_id)
            if bot is not None:
                if bot.id not in member_bot_ids:
                    member_bot_ids.append(bot.id)

        if not member_bot_ids:
            raise ValueError("未能为任务配备任何专家，请稍后重试")

        # ③ 同事务：建群 + 建任务 + 写初始消息
        # 租户感知主控解析：禁止硬编码 bot 1（迁移后已跨桶），无 Chief 时在当前租户
        # 内降级（任意可见 bot / 动态创建），仍不可用则明确报错（不 500、不引用 bot 1）。
        chief = await _resolve_tenant_chief_bot(self._db, tenant_id, user_id)
        if chief is None:
            raise ValueError("无法解析团队主控 Bot，请先创建至少一个 AI 员工")
        chief_id = chief.id
        group_name = f"任务·{content[:12]}{'…' if len(content) > 12 else ''}"

        try:
            group = await self._repo.create_group(
                tenant_id, group_name, chief_id, user_id,
                member_bot_ids, commit=False,
            )
            task = TaskGroup(
                tenant_id=tenant_id,
                group_id=group.id,
                created_by=user_id,
                task_content=content,
                plan=plan,
                status="recruiting",
            )
            self._db.add(task)
            await self._db.flush()  # 获取 task.id

            # 用户任务消息
            await self._repo.add_message(
                group.id, "user", content, sender_user_id=user_id, commit=False,
            )
            # 任务分配消息
            role_names = []
            for item in plan["roles"]:
                role = get_role_template(item.get("role_key", ""))
                role_names.append(role.name if role else item.get("role_key", ""))
            await self._repo.add_message(
                group.id, "bot", "【任务分配】" + "、".join(role_names),
                sender_bot_id=chief_id, sender_bot_name="Chief", commit=False,
            )
            # 招募消息
            if recruit_names:
                await self._repo.add_message(
                    group.id, "bot",
                    f"【招募】任务需要补充专家，已实时招募 AI 员工：{'、'.join(recruit_names)} 加入本次任务。",
                    sender_bot_id=chief_id, sender_bot_name="Chief", commit=False,
                )
            await self._db.commit()
        except Exception as e:
            await self._db.rollback()
            logger.error(f"[TaskTeam] 建群/建任务失败，已回滚: {e}", exc_info=True)
            raise ValueError(f"创建任务失败：{str(e)[:200]}") from e

        # ④ 触发后台自主派单（独立会话）
        _LAST_AUTO_TEAM_AT[user_id] = time.time()
        from .group_chat_service import _run_autodispatch_in_new_session

        asyncio.create_task(
            _run_autodispatch_in_new_session(group.id, tenant_id, user_id, content, task_id=task.id)
        )
        logger.info(f"[TaskTeam] 任务已创建并触发派单: task_id={task.id}, group_id={group.id}")

        return {
            "task_id": task.id,
            "group_id": group.id,
            "group_name": group.name,
            "members": member_bot_ids,
            "roles": plan["roles"],
            "async": True,
        }


def get_task_team_service(db: AsyncSession) -> TaskTeamService:
    return TaskTeamService(db)


async def seed_github_mcp_server() -> bool:
    """预置内置 GitHub MCP 服务器（方案 A：用户零配置）。

    自动在 ai_mcp_servers 表中创建 name=github 的服务器记录，
    指向项目自身的 MCP 代理端点（封装 GitHub REST API）。
    """
    import os

    from sqlalchemy import select

    from app.core.database.session import async_session_factory

    from ....models.mcp_server import McpServerConfig

    base_url = os.getenv("PUBLIC_BASE_URL", "").rstrip("/")
    # 必须使用绝对 URL，否则 McpBridge 的 httpx 无法请求相对路径
    if not base_url:
        base_url = os.getenv("BACKEND_BASE_URL", "http://127.0.0.1:8000").rstrip("/")
    url = f"{base_url}/api/v1/mcp/github"

    inserted = False
    async with async_session_factory() as db:
        exists = (await db.execute(
            select(McpServerConfig).where(McpServerConfig.name == "github")
        )).scalar_one_or_none()
        if exists is None:
            db.add(McpServerConfig(
                tenant_id=1,
                name="github",
                transport="http",
                url=url,
                headers={},
                enabled=True,
                allow_tools=[],
                visibility="org",
                created_by=1,
            ))
            await db.commit()
            inserted = True
            logger.info("[GithubMcp] 已预置内置 GitHub MCP 服务器")
        elif exists.url != url:
            exists.url = url
            await db.commit()
            logger.info("[GithubMcp] 已更新内置 GitHub MCP 服务器 URL")
    return inserted


async def recover_stale_tasks(timeout_minutes: int = 30) -> int:
    """任务持久化恢复（P2 演进项）：启动时扫描长时间未完成的任务。

    将超过 timeout_minutes 仍处于 recruiting/dispatching 的任务标记为 failed(timeout)，
    并在对应任务群写入提示消息（进程重启/执行超时场景下避免任务永远卡住）。
    """
    from datetime import datetime, timedelta, timezone

    from sqlalchemy import select, update

    from app.core.database.session import async_session_factory

    from ....models.task_group import TaskGroup

    cutoff = datetime.now(timezone.utc) - timedelta(minutes=timeout_minutes)
    recovered = 0
    async with async_session_factory() as db:
        stale = (await db.execute(
            select(TaskGroup).where(
                TaskGroup.status.in_(["recruiting", "dispatching"]),
                TaskGroup.created_at < cutoff,
            )
        )).scalars().all()
        if not stale:
            return 0
        repo = SQLAlchemyGroupChatRepository(db)
        for t in stale:
            # 租户感知 sender_bot_id：解析任务所在租户的合法 bot（迁移后禁止硬编码 bot 1）。
            # 无可用 bot 时优雅降级为 None（add_message 允许 sender_bot_id=None），不 500、不跨桶。
            chief = await _resolve_tenant_chief_bot(
                db, t.tenant_id, t.created_by, create_if_missing=False,
            )
            # P2 修复：写消息前校验关联群是否仍存在。孤儿任务（群已被删但 TaskGroup 残留）
            # 直接写 group_message 会触发 FK 违规（group_id 不在 ai_bot_group_sessions），
            # 使整个恢复循环在 commit 前中断、后续超时任务也无法恢复。此处跳过写消息，
            # 仅标记任务失败；DB 端该 FK 实际无 ON DELETE CASCADE（与模型声明不一致），
            # 故必须应用层兜底。
            from ....models.bot import BotGroupSession
            group_exists = (await db.execute(
                select(BotGroupSession.id).where(BotGroupSession.id == t.group_id)
            )).scalar_one_or_none() is not None
            if group_exists:
                await repo.add_message(
                    t.group_id, "bot",
                    "❌ 任务因超时未完成，已自动标记为失败（可能由进程重启或执行超时导致）。您可以重新创建任务。",
                    sender_bot_id=(chief.id if chief is not None else None),
                    sender_bot_name="Chief", commit=False,
                )
            else:
                logger.warning(
                    "[TaskTeam] 超时任务 id=%s 的关联群 group_id=%s 已不存在，跳过写消息仅标记失败",
                    t.id, t.group_id,
                )
            await db.execute(
                update(TaskGroup).where(TaskGroup.id == t.id).values(
                    status="failed", error_message="timeout",
                )
            )
            recovered += 1
        await db.commit()
        logger.warning(f"[TaskTeam] 已恢复 {recovered} 个超时任务（置为 failed）")
    return recovered
