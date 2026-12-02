"""回归测试：P1-1 配方成分剂量/百分比/角色落库。

验证：
1. create_formula 含结构化 ingredients（含 amount/unit/percentage/role/sort_order）时，
   formula_ingredients 行写入正确的 amount/percentage/notes(=role)/unit/sort_order。
2. update_formula 用结构化 ingredients 更新后，关联行被替换为新的剂量/百分比/角色。
3. TCMHerb 参考库 id 仍能自动落库为本地 Ingredient（id 映射逻辑未破坏）。

说明（task-40）：采用独立会话 + 全程不 commit + 结束 rollback 的方式（参考
tests/unit/test_formula_detail_dosage.py），避免 db_session fixture 的既有 FK 清理
缺陷（删除 _TEST_USERNAMES 用户前未先删除/置空其组织，共享库有残留组织导致 FK 违规），
且不向共享库提交测试数据。
"""
import uuid
from contextlib import asynccontextmanager

import pytest
from sqlalchemy import select

from app.models.enums import UserRole
from app.models.external_data import TCMHerb
from app.models.formula import Ingredient, formula_ingredients
from app.schemas.formula import FormulaCreate, FormulaIngredientItem, FormulaUpdate
from app.services.formula.formula_module import FormulaService


@asynccontextmanager
async def _isolated_session():
    """独立数据库会话；结束 rollback 撤销全部未提交写入，不污染共享库。"""
    from app.core.database.session import get_db
    async for session in get_db():
        try:
            yield session
        finally:
            await session.rollback()
        break


async def _mk_user(session, role=UserRole.FORMULATOR):
    """创建随机用户名测试用户（UUID，不与 _TEST_USERNAMES 冲突）。"""
    from app.models.user_model import User
    from app.utils.auth import get_password_hash
    username = f"dosage_{uuid.uuid4().hex[:8]}"
    user = User(
        username=username,
        email=f"{username}@test.com",
        hashed_password=get_password_hash("TestPassword123!"),
        full_name="测试用户",
        role=role,
        is_active=True,
    )
    session.add(user)
    await session.flush()
    return user


def _create(name: str, ingredient_ids=None, ingredients=None) -> FormulaCreate:
    return FormulaCreate(
        name=name,
        ingredient_ids=ingredient_ids or [],
        ingredients=ingredients or [],
    )


@pytest.mark.asyncio
class TestFormulaIngredientDosagePersistence:
    async def test_create_persists_dosage_fields(self):
        async with _isolated_session() as session:
            user = await _mk_user(session)
            ing1 = Ingredient(name="枸杞", name_cn="枸杞子", properties={"weight_g": 3})
            ing2 = Ingredient(name="茯苓", name_cn="茯苓", properties={"weight_g": 5})
            session.add_all([ing1, ing2])
            await session.flush()

            data = _create(
                "剂量落库配方",
                ingredients=[
                    FormulaIngredientItem(
                        ingredient_id=ing1.id, amount=10.0, unit="g",
                        percentage=66.67, role="君", sort_order=0,
                    ),
                    FormulaIngredientItem(
                        ingredient_id=ing2.id, amount=5.0, unit="g",
                        percentage=33.33, role="臣", sort_order=1,
                    ),
                ],
            )
            service = FormulaService(session)
            formula = await service.create_formula(data, creator_id=user.id)
            await session.flush()

            rows = (
                await session.execute(
                    select(formula_ingredients)
                    .where(formula_ingredients.c.formula_id == formula.id)
                    .order_by(formula_ingredients.c.sort_order)
                )
            ).all()

            assert len(rows) == 2
            assert rows[0].amount == 10.0
            assert rows[0].unit == "g"
            assert rows[0].percentage == 66.67
            assert rows[0].notes == "君"
            assert rows[0].sort_order == 0
            assert rows[1].amount == 5.0
            assert rows[1].notes == "臣"
            assert rows[1].sort_order == 1

    async def test_update_replaces_association_with_dosage(self):
        async with _isolated_session() as session:
            user = await _mk_user(session)
            ing1 = Ingredient(name="山药", name_cn="山药", properties={"weight_g": 3})
            ing2 = Ingredient(name="莲子", name_cn="莲子", properties={"weight_g": 4})
            session.add_all([ing1, ing2])
            await session.flush()

            service = FormulaService(session)
            formula = await service.create_formula(
                _create("更新配方", ingredient_ids=[ing1.id]), creator_id=user.id
            )
            await session.flush()

            update = FormulaUpdate(ingredients=[
                FormulaIngredientItem(
                    ingredient_id=ing1.id, amount=8.0, unit="g",
                    percentage=80.0, role="君", sort_order=0,
                ),
                FormulaIngredientItem(
                    ingredient_id=ing2.id, amount=2.0, unit="g",
                    percentage=20.0, role="臣", sort_order=1,
                ),
            ])
            await service.update_formula(formula.id, update, user_id=user.id)
            await session.flush()

            rows = (
                await session.execute(
                    select(formula_ingredients)
                    .where(formula_ingredients.c.formula_id == formula.id)
                    .order_by(formula_ingredients.c.sort_order)
                )
            ).all()
            assert len(rows) == 2
            assert rows[0].ingredient_id == ing1.id
            assert rows[0].amount == 8.0
            assert rows[0].notes == "君"
            assert rows[1].ingredient_id == ing2.id
            assert rows[1].percentage == 20.0

    async def test_tcmherb_id_still_autocreated(self):
        async with _isolated_session() as session:
            user = await _mk_user(session)
            # 取一个未被本地 ingredients 引用的 TCMHerb 参考库 id
            # （前端成分选择器数据源为 TCMHerb 表，id 与本地 ingredients 自增 id 不一致）
            existing_ing_ids = set(
                (await session.execute(select(Ingredient.id))).scalars().all()
            )
            herb_ids = (
                await session.execute(select(TCMHerb.id).limit(200))
            ).scalars().all()
            herb_id = next((h for h in herb_ids if h not in existing_ing_ids), None)
            if herb_id is None:
                pytest.skip("无可用 TCMHerb 参考数据，跳过自动落库回归")

            service = FormulaService(session)
            formula = await service.create_formula(
                _create("TCMHerb映射配方", ingredient_ids=[herb_id]), creator_id=user.id
            )
            await session.flush()

            # 关联表引用的是本地 Ingredient（id 被映射），而非 TCMHerb id
            row = (
                await session.execute(
                    select(formula_ingredients)
                    .where(formula_ingredients.c.formula_id == formula.id)
                )
            ).first()
            assert row is not None
            assert row.ingredient_id != herb_id

            ing = await session.get(Ingredient, row.ingredient_id)
            assert ing is not None
            assert ing.source == "tcmherb"
            assert (ing.properties or {}).get("tcm_herb_id") == herb_id
