"""创建管理员账户"""
import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from sqlalchemy import text

from app.core.database.session import get_engine
from app.utils.auth import get_password_hash


async def create_admin():
    engine = get_engine()

    async with engine.connect() as conn:
        # Check if admin exists
        result = await conn.execute(text("SELECT id FROM users WHERE username = 'admin'"))
        admin = result.fetchone()

        if admin:
            print(f"Admin user already exists (ID: {admin[0]})")
            return

        # Create admin user
        # NOTE: users.role 是 varchar，存的是**大写的枚举名**（'GUEST'/'RESEARCHER'/
        #       'FORMULATOR'/'REVIEWER'/'EDITOR'/'ADMIN'），不是 UserRole 的小写 value。
        #       写小写 'admin' 时 INSERT 能成功，但模型里的 Enum(UserRole, native_enum=False)
        #       在读回该行时校验失败并抛
        #         LookupError: 'admin' is not among the defined enum values
        #       —— 也就是「建号成功、之后每次加载这个用户都 500」（登录、用户列表全挂）。
        #       User.role 的 @validates 只对赋值生效，管不到从库里读出来的值。
        password_hash = get_password_hash('admin123')
        await conn.execute(text("""
            INSERT INTO users (username, email, hashed_password, role, is_active)
            VALUES (:username, :email, :hashed_password, :role, :is_active)
        """), {
            'username': 'admin',
            'email': 'admin@rmfood.com',
            'hashed_password': password_hash,
            'role': 'ADMIN',
            'is_active': True
        })
        await conn.commit()
        print("[OK] Admin user created: admin / admin123")


if __name__ == '__main__':
    asyncio.run(create_admin())
