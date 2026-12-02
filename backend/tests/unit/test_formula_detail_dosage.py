"""回归测试：task-36 Formula 详情响应展开成分剂量/百分比/角色。

覆盖：
1. FormulaIngredientDetail schema：接受 amount/unit/percentage/role/sort_order；缺省向后兼容。
2. _serialize_formula_response 合并 links（formula_ingredients 关联数据）到成分项。
3. DB 集成：创建含剂量成分的配方 → 详情序列化含 amount/percentage/role（notes=role）。
"""
import pytest
from sqlalchemy import select

from app.api.formulas import _serialize_formula_response
from app.models.enums import UserRole
from app.models.formula import Ingredient, formula_ingredients
from app.schemas.formula import FormulaCreate, FormulaIngredientDetail, FormulaIngredientItem
from app.services.formula.formula_module import FormulaService

# ---- 1. schema（无 DB）----

def test_formula_ingredient_detail_accepts_dosage():
    item = FormulaIngredientDetail.model_validate(
        {"id": 1, "name": "枸杞", "amount": 10.0, "unit": "g",
         "percentage": 66.67, "role": "君", "sort_order": 0}
    )
    assert item.amount == 10.0
    assert item.unit == "g"
    assert item.percentage == 66.67
    assert item.role == "君"
    assert item.sort_order == 0


def test_formula_ingredient_detail_backward_compat_defaults():
    # 旧配方成分项无新字段 → 缺省（向后兼容，不报错）
    item = FormulaIngredientDetail.model_validate({"id": 1, "name": "枸杞"})
    assert item.amount is None
    assert item.unit is None
    assert item.percentage is None
    assert item.role is None
    assert item.sort_order == 0


# ---- 2. 序列化助手（无 DB）----

def _fake_orm(**attrs):
    """构造带 __table__.columns 的假 ORM 对象（供 _to_dict 逐列提取）。"""
    cols = [type("C", (), {"name": k})() for k in attrs]
    tbl = type("T", (), {"columns": cols})()
    obj = type("O", (), {"__table__": tbl})()
    for k, v in attrs.items():
        setattr(obj, k, v)
    return obj


def _fake_result():
    status = type("S", (), {"value": "draft"})()
    r = type("F", (), {})()
    r.id = 10
    r.code = "F-10"
    r.name = "测试配方"
    r.description = None
    r.status = status
    r.version = 1
    r.creator_id = 1
    r.creator = None
    r.reviewer_id = None
    r.reviewed_at = None
    r.review_notes = None
    r.safety_check = None
    r.compliance_status = None
    r.ai_recommendations = None
    r.synergy_analysis = None
    r.ingredients = [_fake_orm(id=1, name="枸杞", name_cn="枸杞子", category="果实",
                               source=None, is_food_homology=True, properties={})]
    r.peptides = []
    r.created_at = None
    r.updated_at = None
    r.target_effects = None
    r.composition = None
    r.processing_method = None
    r.dosage = None
    r.storage_conditions = None
    r.shelf_life = None
    return r


def test_serialize_merges_link_dosage():
    links = {1: {"ingredient_id": 1, "amount": 10.0, "unit": "g",
                 "percentage": 66.67, "sort_order": 0, "notes": "君"}}
    d = _serialize_formula_response(_fake_result(), links)
    ing = d["ingredients"][0]
    assert ing["amount"] == 10.0
    assert ing["unit"] == "g"
    assert ing["percentage"] == 66.67
    assert ing["role"] == "君"      # role 落在 notes 列
    assert ing["sort_order"] == 0


def test_serialize_without_links_no_dosage_keys():
    d = _serialize_formula_response(_fake_result())
    ing = d["ingredients"][0]
    # 无关联数据时不填充新键（schema 缺省为 null/0，向后兼容）
    for key in ("amount", "unit", "percentage", "role", "sort_order"):
        assert key not in ing


# ---- 3. DB 集成：创建含剂量配方 → 详情序列化含剂量 ----

def _create(name: str, ingredients=None) -> FormulaCreate:
    return FormulaCreate(name=name, ingredient_ids=[], ingredients=ingredients or [])


@pytest.mark.asyncio
async def test_detail_response_includes_dosage_from_db():
    """独立会话集成测试：避免 db_session fixture 的既有 FK 清理缺陷
    （删除 _TEST_USERNAMES 用户前未先删除其组织，共享库有残留导致 FK 违规）。
    全程不 commit，结束 rollback 撤销，不污染共享库。"""
    import uuid

    from app.core.database.session import get_db
    from app.models.user_model import User
    from app.utils.auth import get_password_hash

    async for session in get_db():
        username = f"detailuser_{uuid.uuid4().hex[:8]}"
        try:
            user = User(
                username=username, email=f"{username}@test.com",
                hashed_password=get_password_hash("TestPassword123!"),
                full_name="测试用户", role=UserRole.FORMULATOR, is_active=True,
            )
            session.add(user)
            await session.flush()
            ing = Ingredient(name="枸杞", name_cn="枸杞子", properties={"weight_g": 3})
            session.add(ing)
            await session.flush()

            service = FormulaService(session)
            formula = await service.create_formula(
                _create("详情剂量配方", ingredients=[
                    FormulaIngredientItem(
                        ingredient_id=ing.id, amount=8.0, unit="g",
                        percentage=80.0, role="君", sort_order=0,
                    ),
                ]),
                creator_id=user.id,
            )
            await session.flush()

            # 复现 get_formula 逻辑：重载 + 查询关联表 + 序列化
            fresh = await service.get_formula(formula.id)
            link_rows = (
                await session.execute(
                    select(formula_ingredients)
                    .where(formula_ingredients.c.formula_id == formula.id)
                )
            ).mappings().all()
            links = {row["ingredient_id"]: row for row in link_rows}
            d = _serialize_formula_response(fresh, links)

            assert len(d["ingredients"]) == 1
            ing_resp = d["ingredients"][0]
            assert ing_resp["id"] == ing.id
            assert ing_resp["amount"] == 8.0
            assert ing_resp["percentage"] == 80.0
            assert ing_resp["role"] == "君"
            assert ing_resp["unit"] == "g"
            assert ing_resp["sort_order"] == 0
        finally:
            # 撤销全部未提交插入，不污染共享库
            await session.rollback()
        break
