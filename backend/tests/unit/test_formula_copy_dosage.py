"""回归测试：task-37 copy_formula 复制成分关联时保留剂量/百分比/角色。

覆盖：
1. copy_formula 将 formula_ingredients 全列（amount/unit/percentage/sort_order/notes）按原值复制到新配方。
2. 复制响应（_serialize_formula_response + links）含 amount/percentage/role，与原配方一致。
3. 肽段关联（formula_peptides 仅 formula_id+peptide_id 两列）复制不受影响（本测试聚焦成分）。
"""
import uuid

import pytest
from sqlalchemy import delete, select

from app.api.formulas import copy_formula
from app.models.enums import FormulaStatus, UserRole
from app.models.formula import Formula, Ingredient, formula_ingredients
from app.models.user_model import User
from app.utils.auth import get_password_hash

ORG_ID = 424242  # formula.organization_id 无 FK（纯 int 列），可用伪造组织 id


@pytest.mark.asyncio
async def test_copy_preserves_ingredient_dosage():
    """独立会话：copy_formula 内部 commit，结束后显式清理，不污染共享库。
    不使用 db_session fixture（既有 FK 清理缺陷：删除 _TEST_USERNAMES 用户前未删其组织）。"""
    from app.core.database.session import get_db

    async for session in get_db():
        user = User(
            username=f"copyuser_{uuid.uuid4().hex[:8]}",
            email=f"copy_{uuid.uuid4().hex[:8]}@test.com",
            hashed_password=get_password_hash("TestPassword123!"),
            full_name="复制测试员", role=UserRole.ADMIN, is_active=True,
        )
        session.add(user)
        await session.flush()

        ing = Ingredient(name="枸杞", name_cn="枸杞子", properties={"weight_g": 3})
        session.add(ing)
        await session.flush()

        src = Formula(
            code=f"SRC-{uuid.uuid4().hex[:8].upper()}",
            name="源配方", description="源配方描述",
            status=FormulaStatus.DRAFT, version=1,
            target_effects=["补益"],
            composition={"ingredients": [{"name": "枸杞", "percentage": 100}]},
            creator_id=user.id, organization_id=ORG_ID,
        )
        session.add(src)
        await session.flush()

        # 源配方成分关联：含剂量/百分比/角色（task-31 起 role 落 notes 列）
        await session.execute(
            formula_ingredients.insert(),
            [{
                "formula_id": src.id, "ingredient_id": ing.id,
                "amount": 8.0, "unit": "g", "percentage": 80.0,
                "sort_order": 0, "notes": "君",
            }],
        )
        await session.flush()

        new_id = None
        try:
            # 直接调用 copy_formula（绕过 Depends，传伪 tenant + 真实 user + 会话）
            tenant = type("T", (), {"org_id": ORG_ID})()
            resp = await copy_formula(src.id, tenant, user, session)
            new_id = resp["id"]

            # ── 1. 复制响应：新配方详情含与原配方一致的剂量 ──
            assert resp["name"].endswith("(副本)")
            assert len(resp["ingredients"]) == 1
            new_ing = resp["ingredients"][0]
            assert new_ing["id"] == ing.id
            assert new_ing["amount"] == 8.0
            assert new_ing["unit"] == "g"
            assert new_ing["percentage"] == 80.0
            assert new_ing["role"] == "君"
            assert new_ing["sort_order"] == 0

            # ── 2. 新配方 formula_ingredients 行：按原值复制（核心修复） ──
            rows = (
                await session.execute(
                    select(formula_ingredients)
                    .where(formula_ingredients.c.formula_id == new_id)
                )
            ).all()
            assert len(rows) == 1
            row = rows[0]
            assert row.ingredient_id == ing.id
            assert row.amount == 8.0
            assert row.unit == "g"
            assert row.percentage == 80.0
            assert row.sort_order == 0
            assert row.notes == "君"
        finally:
            # copy_formula 已 commit：显式清理源/副本/成分/用户，不残留
            ids = [src.id] + ([new_id] if new_id else [])
            await session.execute(
                delete(formula_ingredients)
                .where(formula_ingredients.c.formula_id.in_(ids))
            )
            await session.execute(
                delete(Formula).where(Formula.id.in_(ids))
            )
            await session.execute(delete(Ingredient).where(Ingredient.id == ing.id))
            await session.execute(delete(User).where(User.id == user.id))
            await session.commit()
        break
