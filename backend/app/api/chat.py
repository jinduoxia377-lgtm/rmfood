"""
RMFOOD 对话管理 API

提供对话会话和消息的完整CRUD操作，支持：
- 会话管理（创建/读取/更新/删除/列表）
- 消息管理（创建/读取/删除/批量删除）
- 导出功能（JSON/CSV格式）
"""
import csv
import json
import logging
from datetime import datetime, timezone
from io import StringIO

from fastapi import APIRouter, Body, Depends, HTTPException, Path, Query
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from ..api.deps import get_current_active_user, get_db_session
from ..models import User
from ..models.chat import ChatMessage, ChatSession

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/chat", tags=["对话管理"])

# ===== P3 修复（2026-11-08）：消息写入长度校验 =====
# 背景（audit P3）：add_message 的 content / metadata 此前无长度上限，超大 content
# 直写 DB 触发超量返回 500。此处对齐 title/tags 的 400 校验口径：超限返回 400，
# 而非让 DB 报错变成 500。上限取值：单条消息内容 32KB，元数据（JSON 序列化后）8KB。
_MESSAGE_CONTENT_MAX_BYTES = 32 * 1024   # 32KB
_MESSAGE_METADATA_MAX_BYTES = 8 * 1024   # 8KB

# ===== 标题长度校验（2026-11-09）：对齐 ChatSession.title String(255) =====
# 背景（audit）：前端 rename input maxLength=50，但后端 title 无统一长度口径，
# 其他端（同步快照白名单含 title）可提交超长标题触发 DB 错误 500。
# 上限取 255（=DB 列宽），对合法长标题不过严；超限由各写入口统一拦截/截断。
_TITLE_MAX_LENGTH = 255


# ===== 会话管理 =====

@router.get("/sessions", summary="获取用户会话列表")
async def get_sessions(
    page: int = Query(1, ge=1, description="页码"),
    page_size: int = Query(20, ge=1, le=100, description="每页数量"),
    search: str = Query(None, description="搜索关键词（匹配标题）"),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """获取当前用户的对话会话列表，支持分页和搜索"""
    try:
        query = select(ChatSession).filter(
            ChatSession.user_id == current_user.id,
            ChatSession.is_active.is_(True)
        )

        if search:
            query = query.filter(ChatSession.title.ilike(f"%{search}%"))

        query = query.order_by(ChatSession.updated_at.desc())

        # 分页
        offset = (page - 1) * page_size
        query = query.offset(offset).limit(page_size)

        result = await db.execute(query)
        sessions = result.scalars().all()

        # 获取总数
        count_query = select(func.count(ChatSession.id)).filter(
            ChatSession.user_id == current_user.id,
            ChatSession.is_active.is_(True)
        )
        if search:
            count_query = count_query.filter(ChatSession.title.ilike(f"%{search}%"))
        count_result = await db.execute(count_query)
        total = count_result.scalar_one()

        return {
            "items": [s.to_dict() for s in sessions],
            "total": total,
            "page": page,
            "page_size": page_size,
            "total_pages": (total + page_size - 1) // page_size,
        }
    except Exception as e:
        logger.error(f"获取会话列表失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="获取会话列表失败")


@router.get("/sessions/{session_id}", summary="获取会话详情")
async def get_session(
    session_id: str = Path(..., description="会话ID：后端 int 自增 ID，或前端本地 client_session_id（session-<ts>-<rand> 字符串）"),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """获取指定会话的详细信息和消息列表

    兼容两种 ID：
    - 纯数字 → 按后端主键 ChatSession.id 查询（旧行为不变）
    - 非数字 → 按前端本地 client_session_id 精确匹配（P2 统一会话 ID 后前端可直查）
    """
    try:
        # 缺陷1 收口：双ID + 软删校验 + 确定性排序统一走助手，消除与消息层的并行逻辑分叉。
        session = await _resolve_active_session_or_404(
            session_id, db, current_user, load_messages=True
        )

        return {
            "session": session.to_dict(),
            "messages": [m.to_dict() for m in session.messages],
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"获取会话详情失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="获取会话详情失败")


@router.post("/sessions", summary="创建新会话")
async def create_session(
    title: str = Body(..., description="会话标题"),
    tags: list[str] = Body([], description="标签列表"),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """创建一个新的对话会话"""
    # P2 修复：与 PUT /sessions 一致的服务端输入校验（超长 title→DB 错误 500；tags 无上限）
    # i18n 修复（2026-11-09）：默认 title 不再硬编码中文「新对话」。后端兜底为空字符串，
    # 由前端 displayTitle = s.title || t('newConversation') 决定各语言显示文案。
    # 空字符串满足 DB title NOT NULL 约束，且前端 falsy 判断会正确 fallback 到 i18n。
    title = (title or "").strip()
    if len(title) > _TITLE_MAX_LENGTH:
        raise HTTPException(status_code=400, detail=f"标题过长（最多 {_TITLE_MAX_LENGTH} 字符）")
    if len(tags) > 20:
        raise HTTPException(status_code=400, detail="标签数量过多（最多 20 个）")
    if any(not isinstance(t, str) or len(t.strip()) > 50 for t in tags):
        raise HTTPException(status_code=400, detail="单个标签过长（最多 50 字符）")
    tags = [t.strip() for t in tags if isinstance(t, str) and t.strip()]
    try:
        session = ChatSession(
            user_id=current_user.id,
            title=title,
            tags=tags,
            message_count=0,
            is_active=True,
        )

        db.add(session)
        await db.commit()
        await db.refresh(session)

        logger.info(f"用户 {current_user.id} 创建会话: {session.id}")
        return session.to_dict()
    except Exception as e:
        logger.error(f"创建会话失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="创建会话失败")


@router.put("/sessions/{session_id}", summary="更新会话")
async def update_session(
    session_id: str = Path(..., description="会话ID：后端 int 自增 ID，或前端本地 client_session_id（session-<ts>-<rand> 字符串）"),
    title: str = Body(None, description="新标题"),
    tags: list[str] = Body(None, description="新标签列表"),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """更新会话信息（标题、标签）

    兼容两种 ID（与 GET /sessions/{session_id} 一致，支持前端 P2 统一会话 ID 双写）：
    - 纯数字 → 按后端主键 ChatSession.id 查询
    - 非数字 → 按前端本地 client_session_id 精确匹配
    """
    # P2 修复：服务端输入校验（此前超长 title 会触发 DB 错误→丑陋 500；tags 无上限）
    if title is not None:
        title = title.strip()
        if len(title) > _TITLE_MAX_LENGTH:
            raise HTTPException(status_code=400, detail=f"标题过长（最多 {_TITLE_MAX_LENGTH} 字符）")
    if tags is not None:
        if len(tags) > 20:
            raise HTTPException(status_code=400, detail="标签数量过多（最多 20 个）")
        if any(not isinstance(t, str) or len(t.strip()) > 50 for t in tags):
            raise HTTPException(status_code=400, detail="单个标签过长（最多 50 字符）")
        tags = [t.strip() for t in tags if isinstance(t, str) and t.strip()]
    try:
        # 缺陷1 收口：双ID + 软删校验 + 确定性排序（updated_at 最新行）统一走助手，
        # 保证 rename/tags 与消息读写命中同一行。
        session = await _resolve_active_session_or_404(session_id, db, current_user)

        if title is not None:
            session.title = title
        if tags is not None:
            session.tags = tags

        await db.commit()
        await db.refresh(session)

        return session.to_dict()
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"更新会话失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="更新会话失败")


@router.delete("/sessions/{session_id}", summary="删除会话")
async def delete_session(
    session_id: str = Path(..., description="会话ID：后端 int 自增 ID，或前端本地 client_session_id（session-<ts>-<rand> 字符串）"),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """软删除会话（标记为非活跃）

    兼容两种 ID（与 GET /sessions/{session_id} 一致，支持前端 P2 统一会话 ID 双写）：
    - 纯数字 → 按后端主键 ChatSession.id 查询
    - 非数字 → 按前端本地 client_session_id 精确匹配
    """
    try:
        # 缺陷1 收口：双ID + 软删校验 + 确定性排序统一走助手。
        session = await _resolve_active_session_or_404(session_id, db, current_user)

        session.is_active = False
        await db.commit()

        # P1 修复：同时从 /chat/sync 快照（SystemConfig.chat_sync_{user_id}）中剔除该会话，
        # 否则 restoreFromServer 会把已删会话「复活」。快照条目按前端 sessionId（=client_session_id）或后端 id 存储。
        try:
            import json as _json

            from ..models.system import SystemConfig

            config_key = f"chat_sync_{current_user.id}"
            cfg_result = await db.execute(
                select(SystemConfig).where(SystemConfig.config_key == config_key)
            )
            cfg_row = cfg_result.scalar_one_or_none()
            if cfg_row and cfg_row.config_value:
                try:
                    v = cfg_row.config_value
                    snap = _json.loads(v) if isinstance(v, str) else v
                except Exception:
                    snap = None
                if isinstance(snap, list):
                    # 注意：此处访问 session.id 发生在上方 commit(L250) 之后，依赖所有 session factory
                    # 设置 expire_on_commit=False（session.py/database_router.py/infra/database_router.py）。
                    # 若该配置改为 True，此行会触发 MissingGreenlet（需在 commit 前先取 id）。
                    ids_to_drop = {str(session_id), str(session.id)}
                    pruned = [
                        s for s in snap
                        if not (isinstance(s, dict) and str(s.get("id")) in ids_to_drop)
                    ]
                    if len(pruned) != len(snap):
                        cfg_row.config_value = _json.dumps(pruned, ensure_ascii=False)
                        await db.commit()
                        logger.info(
                            f"[ChatSync] 已从快照剔除已删会话: {session_id} "
                            f"({len(snap) - len(pruned)} 条)"
                        )
        except Exception as prune_err:
            # 快照剔除失败不阻塞软删除（主删除已提交）
            logger.warning(f"[ChatSync] 剔除快照失败（不影响软删除）: {prune_err}")

        logger.info(f"用户 {current_user.id} 删除会话: {session_id}")
        return {"success": True, "message": "会话已删除"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"删除会话失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="删除会话失败")


# ===== 消息管理 =====

async def _resolve_active_session_or_404(
    session_id: str, db: AsyncSession, current_user: User, *, load_messages: bool = False
) -> ChatSession:
    """按双 ID（int 主键 / client_session_id 字符串）解析**活跃**会话并校验归属。

    兼容两种 ID：
    - 纯数字 → 按后端主键 ChatSession.id 查询（旧行为不变）
    - 非数字 → 按前端本地 client_session_id 精确匹配（对齐 session 层 get_session 的双兼容）

    仅匹配 ``is_active=True`` 的会话：软删除会话拒绝一切消息读写/导出（404）。
    ``load_messages=True`` 时预加载消息集合（供导出端点使用；joinedload 集合后调用方须 ``unique()``）。

    确定性排序（缺陷1 修复，2026-11-08）：``client_session_id`` 并非唯一（仅
    ``(user_id, client_session_id)`` 应用层唯一），异常重复行下 ``scalar_one_or_none()``
    会抛 ``MultipleResultsFound``（被外层 except 吞成 500），且无排序会任意取行。
    这里统一 ``order_by(updated_at.desc())`` + ``.scalars().first()``，与 session 层
    PUT/DELETE 写路径口径一致——同一 client_session_id 稳定命中 ``updated_at`` 最新行，
    避免「rename/tags 改的是 A 行、消息读写落到 B 行」的错乱。数字 ID 唯一，排序无副作用。

    P1-2 + P2 统一收口：消息/导出端点原先只接受 ``int`` 且各自散落归属校验，
    现统一走本助手——既支持 client_session_id，又保证软删会话被一致拒绝。
    """
    query = select(ChatSession).filter(
        ChatSession.user_id == current_user.id,
        ChatSession.is_active.is_(True),
    )
    if load_messages:
        query = query.options(joinedload(ChatSession.messages))
    if session_id.isdigit():
        query = query.filter(ChatSession.id == int(session_id))
    else:
        query = query.filter(ChatSession.client_session_id == session_id)
    # 确定性排序：client_session_id 非唯一时稳定取 updated_at 最新行（对齐 session 层）
    query = query.order_by(ChatSession.updated_at.desc())
    result = await db.execute(query)
    if load_messages:
        # joinedload 集合（messages）后必须 unique()，否则 first() 前的多行会触发
        # InvalidRequestError；unique() 去重集合后再取首行。
        session = result.unique().scalars().first()
    else:
        session = result.scalars().first()
    if not session:
        raise HTTPException(status_code=404, detail="会话不存在或无权访问")
    return session


@router.get("/sessions/{session_id}/messages", summary="获取会话消息")
async def get_session_messages(
    session_id: str = Path(..., description="会话ID：后端 int 主键，或前端 client_session_id 字符串"),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """获取指定会话的消息列表，支持分页"""
    try:
        # 验证会话归属 + 软删拒绝 + 双 ID 兼容（统一收口）
        session = await _resolve_active_session_or_404(session_id, db, current_user)

        query = select(ChatMessage).filter(
            ChatMessage.session_id == session.id
        ).order_by(ChatMessage.timestamp.asc())

        offset = (page - 1) * page_size
        query = query.offset(offset).limit(page_size)

        result = await db.execute(query)
        messages = result.scalars().all()

        # 获取总数
        count_query = select(func.count(ChatMessage.id)).filter(
            ChatMessage.session_id == session.id
        )
        count_result = await db.execute(count_query)
        total = count_result.scalar_one()

        return {
            "items": [m.to_dict() for m in messages],
            "total": total,
            "page": page,
            "page_size": page_size,
            "total_pages": (total + page_size - 1) // page_size,
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"获取消息列表失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="获取消息列表失败")


@router.get("/sessions/{session_id}/messages/{message_id}", summary="获取单条消息")
async def get_message(
    session_id: str = Path(..., description="会话ID：后端 int 主键，或前端 client_session_id 字符串"),
    message_id: int = Path(..., description="消息ID"),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """获取单条消息详情"""
    try:
        # 验证会话归属 + 软删拒绝 + 双 ID 兼容（统一收口）
        session = await _resolve_active_session_or_404(session_id, db, current_user)

        query = select(ChatMessage).filter(
            ChatMessage.id == message_id,
            ChatMessage.session_id == session.id
        )

        result = await db.execute(query)
        message = result.scalar_one_or_none()

        if not message:
            raise HTTPException(status_code=404, detail="消息不存在")

        return message.to_dict()
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"获取消息失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="获取消息失败")


@router.post("/sessions/{session_id}/messages", summary="添加消息")
async def add_message(
    session_id: str = Path(..., description="会话ID：后端 int 主键，或前端 client_session_id 字符串"),
    role: str = Body(..., description="角色: user, assistant, system"),
    content: str = Body(..., description="消息内容"),
    metadata: dict = Body({}, description="附加元数据"),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """向会话添加一条新消息"""
    try:
        # 验证会话归属 + 软删拒绝 + 双 ID 兼容（统一收口）
        session = await _resolve_active_session_or_404(session_id, db, current_user)

        # 验证角色
        if role not in ['user', 'assistant', 'system']:
            raise HTTPException(status_code=400, detail="无效的角色值")

        # P3 修复：content / metadata 长度校验，超限返回 400（而非直写 DB 触发 500）
        if content is None or len(content.encode("utf-8")) > _MESSAGE_CONTENT_MAX_BYTES:
            raise HTTPException(
                status_code=400,
                detail=f"消息内容过长（上限 {_MESSAGE_CONTENT_MAX_BYTES // 1024}KB）",
            )
        try:
            metadata_bytes = len(json.dumps(metadata, ensure_ascii=False).encode("utf-8"))
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="无效的元数据（无法序列化为 JSON）")
        if metadata_bytes > _MESSAGE_METADATA_MAX_BYTES:
            raise HTTPException(
                status_code=400,
                detail=f"附加元数据过大（上限 {_MESSAGE_METADATA_MAX_BYTES // 1024}KB）",
            )

        message = ChatMessage(
            session_id=session.id,
            role=role,
            content=content,
            timestamp=datetime.now(timezone.utc),
            message_metadata=metadata,
        )

        db.add(message)

        # 更新会话消息计数
        session.message_count += 1
        session.updated_at = datetime.now(timezone.utc)

        await db.commit()
        await db.refresh(message)

        logger.info(f"用户 {current_user.id} 在会话 {session.id} 添加消息: {message.id}")
        return message.to_dict()
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"添加消息失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="添加消息失败")


@router.delete("/sessions/{session_id}/messages/{message_id:int}", summary="删除单条消息")
async def delete_message(
    session_id: str = Path(..., description="会话ID：后端 int 主键，或前端 client_session_id 字符串"),
    message_id: int = Path(..., description="消息ID"),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """删除单条消息"""
    try:
        # 验证会话归属 + 软删拒绝 + 双 ID 兼容（统一收口）
        session = await _resolve_active_session_or_404(session_id, db, current_user)

        query = select(ChatMessage).filter(
            ChatMessage.id == message_id,
            ChatMessage.session_id == session.id
        )

        result = await db.execute(query)
        message = result.scalar_one_or_none()

        if not message:
            raise HTTPException(status_code=404, detail="消息不存在")

        await db.delete(message)

        # 更新会话消息计数
        session.message_count = max(0, session.message_count - 1)
        session.updated_at = datetime.now(timezone.utc)

        await db.commit()

        logger.info(f"用户 {current_user.id} 删除消息: {message_id}")
        return {"success": True, "message": "消息已删除"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"删除消息失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="删除消息失败")


@router.delete("/sessions/{session_id}/messages/batch", summary="批量删除消息")
async def batch_delete_messages(
    session_id: str = Path(..., description="会话ID：后端 int 主键，或前端 client_session_id 字符串"),
    message_ids: list[int] = Body(..., description="要删除的消息ID列表"),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """批量删除多条消息"""
    try:
        # 验证会话归属 + 软删拒绝 + 双 ID 兼容（统一收口）
        session = await _resolve_active_session_or_404(session_id, db, current_user)

        if not message_ids or len(message_ids) == 0:
            raise HTTPException(status_code=400, detail="请提供要删除的消息ID")

        # 执行批量删除
        delete_query = delete(ChatMessage).where(
            ChatMessage.id.in_(message_ids),
            ChatMessage.session_id == session.id
        )

        result = await db.execute(delete_query)

        # 更新会话消息计数
        session.message_count = max(0, session.message_count - result.rowcount)
        session.updated_at = datetime.now(timezone.utc)

        await db.commit()

        logger.info(f"用户 {current_user.id} 批量删除 {result.rowcount} 条消息")
        return {
            "success": True,
            "message": f"成功删除 {result.rowcount} 条消息",
            "deleted_count": result.rowcount,
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"批量删除消息失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="批量删除消息失败")


# ===== 导出功能 =====

@router.get("/sessions/{session_id}/export/json", summary="导出会话为JSON格式")
async def export_session_json(
    session_id: str = Path(..., description="会话ID：后端 int 主键，或前端 client_session_id 字符串"),
    include_metadata: bool = Query(True, description="是否包含所有元数据"),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """导出会话的所有消息为JSON格式，包含完整元数据"""
    try:
        # 验证会话归属 + 软删拒绝 + 双 ID 兼容（统一收口，预加载消息）
        session = await _resolve_active_session_or_404(
            session_id, db, current_user, load_messages=True
        )

        export_data = {
            "session": session.to_dict(),
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "export_format": "json",
            "include_metadata": include_metadata,
            "messages": [m.to_dict(include_metadata) for m in session.messages],
        }

        return JSONResponse(
            content=export_data,
            media_type="application/json",
            headers={
                "Content-Disposition": f"attachment; filename=chat_session_{session.id}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json",
            },
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"导出JSON失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="导出失败")


@router.get("/sessions/{session_id}/export/csv", summary="导出会话为CSV格式")
async def export_session_csv(
    session_id: str = Path(..., description="会话ID：后端 int 主键，或前端 client_session_id 字符串"),
    include_metadata: bool = Query(True, description="是否包含所有元数据"),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """导出会话的所有消息为CSV格式"""
    try:
        # 验证会话归属 + 软删拒绝 + 双 ID 兼容（统一收口，预加载消息）
        session = await _resolve_active_session_or_404(
            session_id, db, current_user, load_messages=True
        )

        # 创建CSV内容
        output = StringIO()
        writer = csv.writer(output)

        # 表头
        headers = ["消息ID", "角色", "内容", "时间戳"]
        if include_metadata:
            headers.extend([
                "是否编辑", "编辑时间", "原始内容", "是否撤回",
                "撤回时间", "撤回原因", "回复目标", "引用内容",
                "评价", "反馈", "是否书签", "书签备注", "标签", "元数据"
            ])
        writer.writerow(headers)

        # 数据行
        for message in session.messages:
            row = [
                message.id,
                message.role,
                message.content.replace("\n", "\\n"),
                message.timestamp.strftime("%Y-%m-%d %H:%M:%S")
            ]

            if include_metadata:
                row.extend([
                    message.is_edited,
                    message.edited_at.strftime("%Y-%m-%d %H:%M:%S") if message.edited_at else "",
                    message.original_content.replace("\n", "\\n") if message.original_content else "",
                    message.is_withdrawn,
                    message.withdrawn_at.strftime("%Y-%m-%d %H:%M:%S") if message.withdrawn_at else "",
                    message.withdraw_reason or "",
                    message.reply_to or "",
                    (message.quote_content or "").replace("\n", "\\n"),
                    message.rating or "",
                    (message.feedback or "").replace("\n", "\\n"),
                    message.is_bookmarked,
                    message.bookmark_note or "",
                    ",".join(message.message_tags or []),
                    str(message.message_metadata or {})
                ])

            writer.writerow(row)

        output.seek(0)
        csv_content = output.getvalue()

        return StreamingResponse(
            iter([csv_content]),
            media_type="text/csv;charset=utf-8",
            headers={
                "Content-Disposition": f"attachment; filename=chat_session_{session.id}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv",
                "Content-Type": "text/csv;charset=utf-8",
            },
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"导出CSV失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="导出失败")


@router.get("/export/all/json", summary="导出所有会话为JSON格式")
async def export_all_sessions_json(
    include_metadata: bool = Query(True, description="是否包含所有元数据"),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """导出当前用户的所有会话为JSON格式"""
    try:
        query = select(ChatSession).options(joinedload(ChatSession.messages)).filter(
            ChatSession.user_id == current_user.id,
            ChatSession.is_active.is_(True)
        ).order_by(ChatSession.updated_at.desc())

        result = await db.execute(query)
        # joinedload 集合（messages）后必须调用 unique()，否则同一会话会按消息数重复返回
        sessions = result.unique().scalars().all()

        export_data = {
            "user_id": current_user.id,
            "username": current_user.username,
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "export_format": "json",
            "include_metadata": include_metadata,
            "total_sessions": len(sessions),
            "sessions": [
                {
                    "session": s.to_dict(),
                    "messages": [m.to_dict(include_metadata) for m in s.messages],
                }
                for s in sessions
            ],
        }

        return JSONResponse(
            content=export_data,
            media_type="application/json",
            headers={
                "Content-Disposition": f"attachment; filename=all_chats_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json",
            },
        )
    except Exception as e:
        logger.error(f"导出所有会话JSON失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="导出失败")


# ===== 会话同步（前端本地会话快照）=====

async def _drop_inactive_sessions_from_snapshot(
    snapshot: list[dict], db: AsyncSession, current_user: User
) -> tuple[list[dict], int]:
    """P0-8：按 ChatSession.is_active 过滤恢复快照，根除跨设备删除复活。

    快照里的每个 session id（兼容双 ID：纯数字→后端主键，非数字→client_session_id）
    反查 ChatSession：若该 id **存在但 is_active=False**（已软删）→ 从恢复结果剔除；
    若 id 在 ChatSession 表**不存在**（如从未落库的纯前端会话）→ 保留，不误删合法会话。

    口径对齐 ``_resolve_active_session_or_404``：同一 (user_id, 双ID) 仅 ``is_active=True``
    才算活会话。这是跨设备防复活的根因修复——前端 localStorage 墓碑换设备即失效，
    必须由数据库 is_active 兜底，否则软删会话在新设备 restore 复活。

    返回 (过滤后的快照, 剔除的软删会话数)。查询异常时保守放行（不阻断恢复）。
    """
    if not snapshot:
        return snapshot, 0

    id_to_entries: dict[str, list[dict]] = {}
    for s in snapshot:
        sid = s.get("id")
        if sid is None:
            continue
        id_to_entries.setdefault(str(sid), []).append(s)
    if not id_to_entries:
        return snapshot, 0

    numeric_ids = [int(k) for k in id_to_entries if k.isdigit()]
    client_ids = [k for k in id_to_entries if not k.isdigit()]

    inactive_ids: set[str] = set()
    try:
        if numeric_ids:
            rows = await db.execute(
                select(ChatSession.id).filter(
                    ChatSession.user_id == current_user.id,
                    ChatSession.id.in_(numeric_ids),
                    ChatSession.is_active.is_(False),
                )
            )
            for (row_id,) in rows.all():
                inactive_ids.add(str(row_id))
        if client_ids:
            rows = await db.execute(
                select(ChatSession.client_session_id).filter(
                    ChatSession.user_id == current_user.id,
                    ChatSession.client_session_id.in_(client_ids),
                    ChatSession.is_active.is_(False),
                )
            )
            for (row_cid,) in rows.all():
                if row_cid is not None:
                    inactive_ids.add(str(row_cid))
    except Exception as e:
        logger.warning(f"[ChatSync] is_active 过滤查询失败，保守放行快照: {e}", exc_info=True)
        return snapshot, 0

    if not inactive_ids:
        return snapshot, 0

    filtered = [s for s in snapshot if str(s.get("id")) not in inactive_ids]
    dropped = len(snapshot) - len(filtered)
    return filtered, dropped


@router.get("/sync/restore", summary="恢复云端会话快照（跨设备）")
async def restore_chat_sessions(
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """返回该用户的全部本地会话快照（含消息），供跨设备恢复。

    与 POST /sync 配对：新设备登录同一账号后调用本端点，
    即可拉回旧设备同步过的会话历史（快照级，非实时同步）。
    """
    import json as _json

    from sqlalchemy import select

    from ..models.system import SystemConfig

    config_key = f"chat_sync_{current_user.id}"
    try:
        result = await db.execute(select(SystemConfig).where(SystemConfig.config_key == config_key))
        row = result.scalar_one_or_none()
        snapshot: list[dict] = []
        if row and row.config_value:
            try:
                v = row.config_value
                if isinstance(v, str):
                    v = _json.loads(v)
                if isinstance(v, list):
                    snapshot = v
            except Exception:
                snapshot = []
        # P1-3 + P0-8：恢复前先做字段白名单+字节上限收敛，再按 ChatSession.is_active
        # 过滤软删会话（跨设备防复活根因修复，口径对齐 _resolve_active_session_or_404）。
        # 两步的丢弃数统一回传 dropped，消除静默数据丢失。
        raw_count = len(snapshot)
        snapshot = _sanitize_sync_snapshot(snapshot)
        oversize_dropped = raw_count - len(snapshot)
        snapshot, inactive_dropped = await _drop_inactive_sessions_from_snapshot(
            snapshot, db, current_user
        )
        total_dropped = oversize_dropped + inactive_dropped
        logger.info(
            f"[ChatSync] 用户 {current_user.id} 恢复 {len(snapshot)} 个会话快照，"
            f"超限丢弃 {oversize_dropped}，剔除软删 {inactive_dropped}"
        )
        return {
            "success": True,
            "sessions": snapshot,
            "total": len(snapshot),
            "dropped": total_dropped,
        }
    except Exception as e:
        logger.error(f"[ChatSync] 快照恢复失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="会话快照恢复失败")


# ===== P1-3 修复（2026-11-08）：同步快照字段白名单 + 字节上限 =====
# 背景（audit P1-3）：/chat/sync 的 sessions:list[dict] 无字段白名单、无单条/整体字节上限，
# 恶意/异常客户端可 POST 超大 payload 撑爆 SystemConfig 存储，restore 亦盲信存量快照。
# 修法：① 会话字段白名单（只保留已知字段，剔除未知/危险键）；② 单条 256KB、整体 5MB 上限；
# 超限单条丢弃、整体截断并 log（截断优于整体 400，保证部分成功优于全部失败）。
_SYNC_SNAPSHOT_MAX_SESSION_BYTES = 256 * 1024      # 单条会话快照上限 256KB
_SYNC_SNAPSHOT_MAX_TOTAL_BYTES = 5 * 1024 * 1024   # 整体快照上限 5MB

# 已知会话快照字段（白名单）：id/双ID/标题/消息/标签/置顶/时间戳/计数/模型等
_SYNC_SESSION_ALLOWED_FIELDS = frozenset({
    "id", "client_session_id", "title", "messages", "tags", "pinned",
    "created_at", "updated_at", "createdAt", "updatedAt", "timestamp",
    "message_count", "messageCount", "lastMessage", "last_message",
    "model", "bot_id", "scenario_mode",
})


def _sanitize_sync_snapshot(raw_sessions) -> list[dict]:
    """对同步/恢复的会话快照做字段白名单 + 字节上限收敛。

    - 非 dict 元素丢弃；未知字段剔除；无法 JSON 序列化的单条丢弃。
    - 单条超过 256KB → 丢弃该条并 log；整体超过 5MB → 截断剩余会话并 log。
    返回收敛后的会话列表（顺序保持）。restore 端点的丢弃计数由
    ``_drop_inactive_sessions_from_snapshot`` 统一核算并回传（见下）。
    """
    sanitized: list[dict] = []
    total_bytes = 0
    dropped = 0
    for s in raw_sessions or []:
        if not isinstance(s, dict):
            dropped += 1
            continue
        # ① 字段白名单：只保留已知字段
        clean = {k: v for k, v in s.items() if k in _SYNC_SESSION_ALLOWED_FIELDS}
        # ①b 标题长度收敛：快照白名单含 title，其他端可提交超长标题。此处按
        # _TITLE_MAX_LENGTH（=DB title 列宽 255）截断，避免 restore 落库触发 DB 错误 500。
        if isinstance(clean.get("title"), str):
            clean["title"] = clean["title"][:_TITLE_MAX_LENGTH]
        # ② 字节上限
        try:
            size = len(json.dumps(clean, ensure_ascii=False).encode("utf-8"))
        except (TypeError, ValueError):
            dropped += 1
            continue
        if size > _SYNC_SNAPSHOT_MAX_SESSION_BYTES:
            dropped += 1
            logger.warning(
                f"[ChatSync] 单条会话快照超限（{size}B > "
                f"{_SYNC_SNAPSHOT_MAX_SESSION_BYTES}B），已丢弃"
            )
            continue
        if total_bytes + size > _SYNC_SNAPSHOT_MAX_TOTAL_BYTES:
            logger.warning(
                f"[ChatSync] 快照整体超限（>{_SYNC_SNAPSHOT_MAX_TOTAL_BYTES}B），"
                f"截断剩余会话（已保留 {len(sanitized)} 条）"
            )
            break
        total_bytes += size
        sanitized.append(clean)
    if dropped:
        logger.warning(f"[ChatSync] 共丢弃 {dropped} 条非法/超限会话快照")
    return sanitized


class ChatSyncRequest(BaseModel):
    """前端本地会话快照同步请求"""
    sessions: list[dict] = Field(default_factory=list, description="本地会话对象列表")


@router.post("/sync", summary="同步本地会话快照到服务器")
async def sync_chat_sessions(
    req: ChatSyncRequest,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """接收前端 IndexedDB/localStorage 中的会话快照并持久化到 SystemConfig。

    说明：这是快照级同步（JSON 存储，按 session id 去重合并），供备份/恢复使用；
    完整的跨设备会话恢复需要 client_id 关联，属结构性改造，暂未实现。
    """
    import json as _json

    from sqlalchemy import select

    from ..models.system import SystemConfig

    config_key = f"chat_sync_{current_user.id}"
    try:
        result = await db.execute(select(SystemConfig).where(SystemConfig.config_key == config_key))
        row = result.scalar_one_or_none()
        snapshot: list[dict] = []
        if row and row.config_value:
            try:
                v = row.config_value
                if isinstance(v, str):
                    v = _json.loads(v)
                if isinstance(v, list):
                    snapshot = v
            except Exception:
                snapshot = []

        by_id: dict[str, dict] = {}
        # P1-3：存量快照与本次上传快照都先做字段白名单 + 字节上限收敛，再按 id 去重合并
        for s in _sanitize_sync_snapshot(snapshot):
            if s.get("id"):
                by_id[str(s["id"])] = s
        for s in _sanitize_sync_snapshot(req.sessions):
            if s.get("id"):
                by_id[str(s["id"])] = s
        merged = list(by_id.values())[-200:]  # 最多保留 200 个会话快照

        if row:
            row.config_value = merged
            row.updated_by = current_user.id
        else:
            db.add(SystemConfig(config_key=config_key, config_value=merged, updated_by=current_user.id))
        await db.commit()
        logger.info(f"[ChatSync] 用户 {current_user.id} 同步 {len(req.sessions)} 个会话快照，累计 {len(merged)} 个")
        return {"success": True, "synced": len(req.sessions), "total": len(merged)}
    except Exception as e:
        logger.error(f"[ChatSync] 同步失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="会话同步失败")
