"""开发库演示账号：新闻编辑 / 审核（仅本地开发使用）。"""
import asyncio
import sys

sys.path.insert(0, ".")

from sqlalchemy import delete, select

from app.core.database.session import AsyncSessionLocal
from app.models.enums import UserRole
from app.models.user_model import User
from app.utils.auth import get_password_hash

DEMO = [
    ("news_editor", "news.editor@rmfood.com", "莱茵编辑部", UserRole.EDITOR),
    ("news_reviewer", "news.reviewer@rmfood.com", "莱茵审核部", UserRole.REVIEWER),
]


async def main() -> None:
    async with AsyncSessionLocal() as db:
        for username, email, full_name, role in DEMO:
            await db.execute(delete(User).where(User.username == username))
            db.add(
                User(
                    username=username,
                    email=email,
                    hashed_password=get_password_hash("TestPassword123!"),
                    full_name=full_name,
                    role=role,
                    is_active=True,
                )
            )
            print("seeded", username, role)
        await db.commit()
        rows = await db.execute(select(User.username, User.role).where(User.username.in_([d[0] for d in DEMO])))
        for row in rows.fetchall():
            print("check", row.username, row.role)


asyncio.run(main())
