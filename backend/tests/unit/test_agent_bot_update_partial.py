"""
P0-2 回归测试：PUT /api/v1/bots/{id} 仅携带 {name} 的部分更新不得清空字段。

背景（reports/agent-page-backend-review.md P0-2）：
旧实现用 `req.avatar if "avatar" in req.model_fields else bot.avatar`，
而 Pydantic v2 的 `model_fields` 恒包含所有已声明字段（含未提供的），
导致仅改 name 的 PUT 会把 avatar / model_config_id / provider / model_id
全部置 None（数据丢失）。修复后改用 `req.model_fields_set`（仅含显式提供的字段），
未提供的字段保留 bot.X。

本测试：创建带 avatar/model_config_id/provider/model_id 的 Bot，
再仅 PUT {name}，断言这 4 个字段不被清空。
"""
import asyncio

from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db_session
from app.main import app
from app.models import User
from app.models.ai_model_config import AIModelConfig
from app.utils.auth import create_access_token
from tests._clean_test_users import create_test_user as _shared_create_test_user

client = TestClient(app)

# 注册延迟路由（TestClient 不启动 lifespan）
from app.api import register_lazy_routers  # noqa: E402

register_lazy_routers()

# CSRF：/bots 写端点对携带 Bearer 头请求豁免；此处仍显式带上以保证兼容。
client.cookies.set("csrf_token", "test_csrf_token_for_partial_update")
client.headers["X-CSRF-Token"] = "test_csrf_token_for_partial_update"


async def create_test_user(db: AsyncSession) -> User:
    return await _shared_create_test_user(
        db,
        email_prefix="botpartial",
        username_prefix="botpartialuser",
    )


def get_auth_headers(user_id: int) -> dict:
    token = create_access_token(data={"sub": str(user_id)})
    return {"Authorization": f"Bearer {token}"}


class TestBotPartialUpdate:
    """P0-2：部分更新（仅 {name}）不得清空 avatar/model_config_id/provider/model_id。"""

    def test_partial_update_preserves_fields(self):
        async def _run():
            async for db in get_db_session():
                user = await create_test_user(db)
                headers = get_auth_headers(user.id)

                # 建一个真实的 ai_model_configs 行，使 model_config_id 指向有效 FK
                from sqlalchemy import delete as sa_delete
                unique_type = f"test_partial_{user.id}"
                await db.execute(sa_delete(AIModelConfig).where(AIModelConfig.model_type == unique_type))
                await db.commit()
                cfg = AIModelConfig(
                    tenant_id=1,
                    model_type=unique_type,
                    provider="deepseek",
                    default_model="deepseek-chat",
                    models=[],
                )
                db.add(cfg)
                await db.commit()
                await db.refresh(cfg)
                config_id = cfg.id

                try:
                    # 创建带 4 个字段的 Bot
                    created = client.post(
                        "/api/v1/bots",
                        json={
                            "name": "部分更新前",
                            "persona_prompt": "你是一个测试 Bot。",
                            "avatar": "🚀",
                            "model_config_id": config_id,
                            "provider": "deepseek",
                            "model_id": "deepseek-chat",
                            "visibility": "private",
                        },
                        headers=headers,
                    )
                    assert created.status_code == 200, f"创建失败: {created.text}"
                    bot = created.json()["data"]
                    assert bot["avatar"] == "🚀"
                    assert bot["model_config_id"] == config_id
                    assert bot["provider"] == "deepseek"
                    assert bot["model_id"] == "deepseek-chat"

                    # 仅 PUT {name} —— 旧实现会把 4 个字段清空
                    resp = client.put(
                        f"/api/v1/bots/{bot['id']}",
                        json={"name": "部分更新后"},
                        headers=headers,
                    )
                    assert resp.status_code == 200, f"更新失败: {resp.text}"
                    assert resp.json()["success"] is True

                    # 重新读取，断言 4 个字段未被清空
                    detail = client.get(f"/api/v1/bots/{bot['id']}", headers=headers)
                    assert detail.status_code == 200, f"读取失败: {detail.text}"
                    data = detail.json()["data"]
                    assert data["name"] == "部分更新后"
                    assert data["avatar"] == "🚀", "avatar 被清空（P0-2 回归）"
                    assert data["model_config_id"] == config_id, "model_config_id 被清空（P0-2 回归）"
                    assert data["provider"] == "deepseek", "provider 被清空（P0-2 回归）"
                    assert data["model_id"] == "deepseek-chat", "model_id 被清空（P0-2 回归）"
                finally:
                    # 清理测试配置行（FK ondelete=SET NULL 会同步置空 bot 引用）
                    await db.execute(sa_delete(AIModelConfig).where(AIModelConfig.id == config_id))
                    await db.commit()

        asyncio.run(_run())
