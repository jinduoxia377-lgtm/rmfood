"""
P0-1 租户隔离回归测试：不同用户不能互见/互改对方租户数据。

背景（reports/agent-page-backend-review.md P0-1）：
平台当前 JWT 仅在 user.organization_id 非空时携带 org_id；对 organization_id
为 None 的用户，JWT 无 org_id → require_tenant 返回 global → 各路由
`_tenant_id(tenant.org_id)` / `tenant.org_id or 1` 全部坍缩到租户 1，导致所有
无 org 用户共享租户 1（多租户形同虚设）。

修复后：各 /agent 页路由改为 `resolve_effective_tenant_id(user)`（从已认证 User
的 organization_id 解析，权威来源为 DB）。本测试验证：
1. 有 org 关联的不同用户：Bot 落在各自租户，跨租户不可见（404）。
2. 无 org 关联（单租户）的不同用户：private Bot 依赖属主校验不可越权（403）。
3. 群聊：非属主/非成员不可访问（403）。
"""
import asyncio

from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db_session
from app.main import app
from app.models import User
from app.utils.auth import create_access_token
from tests._clean_test_users import create_test_user as _shared_create_test_user

client = TestClient(app)

from app.api import register_lazy_routers  # noqa: E402

register_lazy_routers()

client.cookies.set("csrf_token", "test_csrf_token_for_tenant_isolation")
client.headers["X-CSRF-Token"] = "test_csrf_token_for_tenant_isolation"


async def create_test_user(db: AsyncSession, org_id: int | None = None) -> User:
    user = await _shared_create_test_user(
        db,
        email_prefix="tisol",
        username_prefix="tisoluser",
    )
    if org_id is not None:
        user.organization_id = org_id
        await db.commit()
        await db.refresh(user)
    return user


def get_auth_headers(user_id: int) -> dict:
    token = create_access_token(data={"sub": str(user_id)})
    return {"Authorization": f"Bearer {token}"}


class TestTenantIsolation:
    """P0-1：不同用户/租户间数据不可互见、不可越权。"""

    def test_different_org_users_cannot_see_each_others_bot(self):
        """有 org 关联的不同用户：Bot 落在各自租户，跨租户查询返回 404。"""
        async def _run():
            async for db in get_db_session():
                user_a = await create_test_user(db, org_id=11)
                user_b = await create_test_user(db, org_id=22)
                hdr_a = get_auth_headers(user_a.id)
                hdr_b = get_auth_headers(user_b.id)

                created = client.post(
                    "/api/v1/bots",
                    json={"name": "租户A的Bot", "persona_prompt": "A 的私有 Bot", "visibility": "private"},
                    headers=hdr_a,
                )
                assert created.status_code == 200, f"创建失败: {created.text}"
                bot = created.json()["data"]
                # Bot 应落在 user_a 的租户（org 11）
                assert bot["tenant_id"] == 11, f"Bot 租户应为 11，实际 {bot.get('tenant_id')}"

                # user_b（org 22）读取 user_a 的 Bot → 跨租户不可见
                other = client.get(f"/api/v1/bots/{bot['id']}", headers=hdr_b)
                assert other.status_code == 404, f"跨租户应 404，实际 {other.status_code}: {other.text}"
                # user_b 更新 user_a 的 Bot → 404（跨租户不可见）
                upd = client.put(f"/api/v1/bots/{bot['id']}", json={"name": "越权改"}, headers=hdr_b)
                assert upd.status_code == 404, f"跨租户更新应 404，实际 {upd.status_code}: {upd.text}"
        asyncio.run(_run())

    def test_same_tenant_different_users_cannot_access_private_bot(self):
        """无 org 关联（共享租户 1）的不同用户：private Bot 依赖属主校验 → 403。"""
        async def _run():
            async for db in get_db_session():
                user_a = await create_test_user(db)  # org=None → 租户 1
                user_b = await create_test_user(db)  # org=None → 租户 1
                hdr_a = get_auth_headers(user_a.id)
                hdr_b = get_auth_headers(user_b.id)

                created = client.post(
                    "/api/v1/bots",
                    json={"name": "私有Bot", "persona_prompt": "仅本人可见", "visibility": "private"},
                    headers=hdr_a,
                )
                assert created.status_code == 200, f"创建失败: {created.text}"
                bot = created.json()["data"]
                assert bot["tenant_id"] == 1, f"无 org 用户 Bot 应在租户 1，实际 {bot.get('tenant_id')}"

                # 同租户但非属主：读取/修改/删除均 403（属主校验，而非租户桶）
                for method, kwargs in [
                    ("get", {"headers": hdr_b}),
                    ("put", {"json": {"name": "越权"}, "headers": hdr_b}),
                    ("delete", {"headers": hdr_b}),
                ]:
                    resp = getattr(client, method)(f"/api/v1/bots/{bot['id']}", **kwargs)
                    assert resp.status_code == 403, \
                        f"{method} 应 403，实际 {resp.status_code}: {resp.text}"

                # 非属主读记忆 → 403
                mem = client.get(f"/api/v1/bots/{bot['id']}/memories", headers=hdr_b)
                assert mem.status_code == 403, f"跨用户读记忆应 403，实际 {mem.status_code}"
        asyncio.run(_run())

    def test_non_member_cannot_access_group(self):
        """群聊：非属主/非成员访问 → 403。"""
        async def _run():
            async for db in get_db_session():
                user_a = await create_test_user(db)
                user_b = await create_test_user(db)
                hdr_a = get_auth_headers(user_a.id)
                hdr_b = get_auth_headers(user_b.id)

                # A 创建 Chief 与群聊
                chief = client.post(
                    "/api/v1/bots",
                    json={"name": "Chief群", "persona_prompt": "Chief", "visibility": "org"},
                    headers=hdr_a,
                ).json()["data"]
                grp = client.post(
                    "/api/v1/groups",
                    json={"name": "A的群", "chief_bot_id": chief["id"], "member_bot_ids": []},
                    headers=hdr_a,
                )
                assert grp.status_code == 200, f"建群失败: {grp.text}"
                gid = grp.json()["data"]["id"]

                # B 非属主/非成员 → 403
                detail = client.get(f"/api/v1/groups/{gid}", headers=hdr_b)
                assert detail.status_code == 403, f"跨用户读群应 403，实际 {detail.status_code}: {detail.text}"
                msg = client.get(f"/api/v1/groups/{gid}/messages", headers=hdr_b)
                assert msg.status_code == 403, f"跨用户读群消息应 403，实际 {msg.status_code}: {msg.text}"
        asyncio.run(_run())

    def test_oauth2_login_jwt_contains_org_id_when_user_has_org(self):
        """P0-1 全局租户契约：OAuth2 密码流登录签发的 JWT 必须携带 org_id（用户有 org 时）。

        修复前 oauth2_auth.py 以 dict 调用 create_access_token 且未传 org_id
        → OAuth2 登录 JWT 恒无 org_id → TenantMiddleware/require_tenant 对
        OAuth2 登录用户解析为 global。修复后与主登录（services/auth.py）一致：
        仅当 user.organization_id 非空时写入 org_id（无 org 用户不写，保持单租户）。
        """
        from app.utils.auth import decode_token, get_password_hash

        async def _run():
            async for db in get_db_session():
                # /api/v1/auth/oauth2/login 与 /refresh 不在 CSRF skip_paths 中，
                # 无 Bearer 头需走 CSRF 双提交；header 必须与 cookie 同值。
                # 先清理历史 csrf_token（前序 GET 可能以不同 domain 写入多个），
                # 再重建单一 cookie + header 同值，供双提交校验。
                client.cookies.clear()
                client.cookies.set("csrf_token", "oauth2_test_csrf")
                client.headers["X-CSRF-Token"] = "oauth2_test_csrf"

                # 有 org 的用户：登录 + 刷新后的 JWT 都必须含 org_id
                user = await create_test_user(db, org_id=11)
                # create_test_user 的 hashed_password 是占位值，需真实 bcrypt 哈希才能登录
                user.hashed_password = get_password_hash("testpass123")
                await db.commit()
                await db.refresh(user)

                resp = client.post(
                    "/api/v1/auth/oauth2/login",
                    json={"username": user.username, "password": "testpass123"},
                )
                assert resp.status_code == 200, \
                    f"OAuth2 登录失败: {resp.status_code}: {resp.text}"
                body = resp.json()
                access_payload = decode_token(body["access_token"])
                assert access_payload.get("org_id") == 11, \
                    f"OAuth2 登录 JWT 应含 org_id=11，实际 org_id={access_payload.get('org_id')}"

                # 刷新路径同步：新 access_token 同样含 org_id
                refresh_resp = client.post(
                    "/api/v1/auth/oauth2/refresh",
                    json={"refresh_token": body["refresh_token"]},
                )
                assert refresh_resp.status_code == 200, \
                    f"OAuth2 刷新失败: {refresh_resp.status_code}: {refresh_resp.text}"
                refreshed_payload = decode_token(refresh_resp.json()["access_token"])
                assert refreshed_payload.get("org_id") == 11, \
                    f"OAuth2 刷新 JWT 应含 org_id=11，实际 org_id={refreshed_payload.get('org_id')}"

                # 无 org 的用户：JWT 不写 org_id（保持单租户语义，与主登录一致）
                noorg = await create_test_user(db)  # organization_id=None
                noorg.hashed_password = get_password_hash("testpass123")
                await db.commit()
                await db.refresh(noorg)
                noorg_resp = client.post(
                    "/api/v1/auth/oauth2/login",
                    json={"username": noorg.username, "password": "testpass123"},
                )
                assert noorg_resp.status_code == 200, \
                    f"无 org 用户 OAuth2 登录失败: {noorg_resp.status_code}: {noorg_resp.text}"
                noorg_payload = decode_token(noorg_resp.json()["access_token"])
                assert noorg_payload.get("org_id") is None, \
                    f"无 org 用户 JWT 不应含 org_id，实际 {noorg_payload.get('org_id')}"
        asyncio.run(_run())

    def test_org_visibility_bot_not_visible_to_cross_tenant_user(self):
        """org 用户（tenant=org）的 org-visibility Bot 对无 org 用户（tenant=1）不可见。

        验证 org 可见性不跨租户：org 用户的数据落在其真实租户桶，无 org 用户
        （租户 1）经 tenant 过滤看不到；只有同租户（同 org）用户共享 org 可见性。
        """
        async def _run():
            async for db in get_db_session():
                org_user = await create_test_user(db, org_id=11)
                noorg_user = await create_test_user(db)  # organization_id=None → 租户 1
                hdr_org = get_auth_headers(org_user.id)
                hdr_noorg = get_auth_headers(noorg_user.id)

                created = client.post(
                    "/api/v1/bots",
                    json={"name": "org可见Bot", "persona_prompt": "org 共享", "visibility": "org"},
                    headers=hdr_org,
                )
                assert created.status_code == 200, f"创建失败: {created.text}"
                bot = created.json()["data"]
                assert bot["tenant_id"] == 11, f"org 用户 Bot 应在租户 11，实际 {bot.get('tenant_id')}"

                # 无 org 用户（租户 1）跨租户读取 org 可见性 Bot → 404（tenant 过滤）
                other = client.get(f"/api/v1/bots/{bot['id']}", headers=hdr_noorg)
                assert other.status_code == 404, \
                    f"org 可见性 Bot 不应被无 org 用户看到，实际 {other.status_code}: {other.text}"

                # 无 org 用户列表也不含该 Bot
                listing = client.get("/api/v1/bots", headers=hdr_noorg)
                assert listing.status_code == 200, f"列表失败: {listing.text}"
                ids = [b["id"] for b in listing.json().get("data", [])]
                assert bot["id"] not in ids, "无 org 用户列表不应包含 org 用户租户的 Bot"
        asyncio.run(_run())
