"""回归测试：FormulaResponse 能序列化含 Ingredient/Peptide ORM 的配方（P0-1 修复）。

P0-1 根因（审计已复现）：FormulaResponse.ingredients 原为 list[dict]，而
create_formula/update_formula 直接返回 SQLAlchemy ORM（ingredients=list[Ingredient ORM]）；
Pydantic v2 对 list[dict] 拒绝非 Mapping 的 ORM 对象 → ResponseValidationError → HTTP 500。
修复：ingredients 改用 list[IngredientResponse]、peptides 改用 list[PeptideResponse]
（均已定义且 from_attributes=True），ORM 对象可被正确转换。

本测试直接针对根因（schema 序列化），无需数据库，可在 CI 快速验证。
"""
from datetime import datetime

from app.models.formula import Ingredient, Peptide
from app.schemas.formula import FormulaResponse


def _ingredient_orm():
    """构造脱离会话的 Ingredient ORM（非 Mapping，正是 P0 的失败输入）。"""
    return Ingredient(
        id=1, name="枸杞", name_cn="枸杞子", category="果实及种子类",
        source="药食同源", is_food_homology=True,
    )


def _peptide_orm():
    return Peptide(
        id=1, sequence="LGG", source_protein="牛乳", source_organism="Bos taurus",
        activity_type="antioxidant",
    )


def _payload(ingredients, peptides):
    now = datetime.utcnow()
    return {
        "id": 1, "code": "F-TEST-001", "name": "回归测试配方", "status": "draft",
        "version": 1, "creator_id": 1, "creator_name": "tester",
        "ingredients": ingredients, "peptides": peptides,
        "created_at": now, "updated_at": now,
    }


def test_formula_response_accepts_ingredient_orm():
    """create/update 返回的 ORM 配方含 Ingredient ORM 时，response_model 不应抛 ValidationError。"""
    resp = FormulaResponse.model_validate(_payload([_ingredient_orm()], []))
    assert resp.ingredients[0].name == "枸杞"
    assert resp.ingredients[0].is_food_homology is True


def test_formula_response_accepts_peptide_orm():
    resp = FormulaResponse.model_validate(_payload([], [_peptide_orm()]))
    assert resp.peptides[0].sequence == "LGG"


def test_formula_response_accepts_ingredient_dict():
    """get_formula 的 _serialize_formula_response 输出为 dict，也应保持兼容。"""
    resp = FormulaResponse.model_validate(
        _payload([{"id": 1, "name": "枸杞", "is_food_homology": True}], [])
    )
    assert resp.ingredients[0].name == "枸杞"


def test_formula_create_accepts_structured_ingredients():
    """P1-1：FormulaCreate 接受结构化 ingredients（含剂量/百分比/角色），并保留 ingredient_ids 兼容。"""
    from app.schemas.formula import FormulaCreate, FormulaIngredientItem

    data = FormulaCreate(
        name="结构化成分配方",
        ingredient_ids=[1, 2],
        ingredients=[
            FormulaIngredientItem(
                ingredient_id=1, amount=5.0, unit="g",
                percentage=25.0, role="君", sort_order=0,
            ),
            FormulaIngredientItem(ingredient_id=2, amount=3.0, unit="mg", percentage=75.0),
        ],
    )
    assert len(data.ingredients) == 2
    assert data.ingredients[0].amount == 5.0
    assert data.ingredients[0].role == "君"
    assert data.ingredients[1].unit == "mg"
    # 兼容旧调用：ingredient_ids 仍在
    assert data.ingredient_ids == [1, 2]


def test_formula_update_accepts_structured_ingredients():
    from app.schemas.formula import FormulaIngredientItem, FormulaUpdate

    u = FormulaUpdate(ingredients=[FormulaIngredientItem(ingredient_id=3, amount=2.0, role="佐")])
    assert u.ingredients[0].role == "佐"
    # 未发送 ingredients 时，exclude_unset 应不含该键（service 回退 ingredient_ids）
    assert "ingredients" not in FormulaUpdate(name="x").model_dump(exclude_unset=True)
