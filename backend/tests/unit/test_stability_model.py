"""Arrhenius 稳定性模型单元测试

覆盖:
- arrhenius_factor: 温度校正因子单调性
- integrate_degradation: 降解曲线积分
- calculate_shelf_life: 货架期阈值插值
- ArrheniusStabilityEngine.predict: 综合预测 & per-ingredient 贡献
- q10_estimate: Q10 成分敏感化（剂量加权）

运行命令:
    pytest tests/unit/test_stability_model.py -v
"""
import pytest

from app.services.ai_models.stability_model import (
    ArrheniusStabilityEngine,
    ArrheniusStabilityModelService,
    INGREDIENT_STABILITY,
    calculate_shelf_life,
    integrate_degradation,
    arrhenius_factor,
)


@pytest.fixture
def engine():
    """Arrhenius 稳定性预测引擎实例"""
    return ArrheniusStabilityEngine()


@pytest.fixture
def vc_formula():
    """全维生素C 配方（高活化能 80000）"""
    return [{"name": "维生素C", "dosage_mg": 100.0}]


@pytest.fixture
def shan_yao_formula():
    """全山药 配方（低活化能 75000）"""
    return [{"name": "山药", "dosage_mg": 100.0}]


# ════════════════════════════════════════════
# 1. arrhenius_factor
# ════════════════════════════════════════════

class TestArrheniusFactor:
    def test_higher_temp_gives_higher_rate(self):
        """温度升高，降解速率单调递增"""
        k_cold = arrhenius_factor(0.005, 70000, 5.0)
        k_room = arrhenius_factor(0.005, 70000, 25.0)
        k_hot = arrhenius_factor(0.005, 70000, 40.0)
        assert k_cold < k_room < k_hot

    def test_reference_temp_equals_k_ref(self):
        """25°C 时校正因子等于参考速率 k_ref"""
        k = arrhenius_factor(0.005, 70000, 25.0)
        assert k == pytest.approx(0.005, rel=1e-9)

    def test_monotonic_series(self):
        """温度 0→60°C 之间速率应严格递增"""
        rates = [arrhenius_factor(0.005, 70000, t) for t in range(0, 61, 5)]
        for a, b in zip(rates, rates[1:]):
            assert b > a


# ════════════════════════════════════════════
# 2. integrate_degradation
# ════════════════════════════════════════════

class TestIntegrateDegradation:
    def test_starts_full_and_decreases(self):
        """曲线从 1.0 起始且严格递减"""
        curve = integrate_degradation(0.01, 1.0, 24)
        assert len(curve) == 24
        assert curve[0].remaining_pct <= 1.0
        for a, b in zip(curve, curve[1:]):
            assert b.remaining_pct < a.remaining_pct
        assert curve[0].remaining_pct < 1.0

    def test_length_matches_months(self):
        """点数为 months_to_predict"""
        for months in (6, 12, 24, 36):
            assert len(integrate_degradation(0.01, 1.0, months)) == months

    def test_higher_rate_degrades_faster(self):
        """更高降解速率 → 更快下降"""
        slow = integrate_degradation(0.005, 1.0, 12)
        fast = integrate_degradation(0.05, 1.0, 12)
        assert fast[-1].remaining_pct < slow[-1].remaining_pct

    def test_cumulative_loss(self):
        """累计损失 = 1 - 剩余"""
        curve = integrate_degradation(0.01, 1.0, 12)
        for p in curve:
            assert p.cumulative_loss_pct == pytest.approx(1.0 - p.remaining_pct, abs=1e-6)


# ════════════════════════════════════════════
# 3. calculate_shelf_life
# ════════════════════════════════════════════

class TestCalculateShelfLife:
    def test_returns_month_values(self):
        """0.9 与 0.8 阈值都应返回正值月份"""
        curve = integrate_degradation(0.03, 1.0, 24)
        s90 = calculate_shelf_life(curve, 0.9)
        s80 = calculate_shelf_life(curve, 0.8)
        assert s90 > 0
        assert s80 > 0

    def test_80_reached_later_than_90(self):
        """0.8 阈值在 0.9 之后到达"""
        curve = integrate_degradation(0.03, 1.0, 24)
        s90 = calculate_shelf_life(curve, 0.9)
        s80 = calculate_shelf_life(curve, 0.8)
        assert s80 > s90

    def test_never_reaches_returns_curve_length(self):
        """未达到阈值时返回曲线长度"""
        curve = integrate_degradation(0.001, 1.0, 12)
        assert calculate_shelf_life(curve, 0.5) == 12


# ════════════════════════════════════════════
# 4. ArrheniusStabilityEngine.predict
# ════════════════════════════════════════════

class TestPredict:
    def test_predict_basic_contract(self, engine, vc_formula):
        """predict 返回完整契约"""
        pred = engine.predict(vc_formula, months_to_predict=24)
        assert 0.0 <= pred.stability_score <= 1.0
        assert pred.estimated_shelf_life_months > 0
        assert len(pred.monthly_curve) == 24
        assert isinstance(pred.risk_factors, list)
        assert pred.shelf_life_details is not None
        assert pred.shelf_life_details.confidence > 0

    def test_ingredient_contribution_present(self, engine):
        """per-ingredient 贡献列表与成分一一对应"""
        ingredients = [
            {"name": "维生素C", "dosage_mg": 30.0},
            {"name": "山药", "dosage_mg": 70.0},
        ]
        pred = engine.predict(ingredients, months_to_predict=12)
        contrib = pred.ingredient_contribution
        assert isinstance(contrib, list)
        assert len(contrib) == len(ingredients)
        for entry in contrib:
            assert entry["name"] in ("维生素C", "山药")
            assert "resolved_name" in entry
            assert "k_25_per_month" in entry
            assert "effective_k_per_month" in entry
            assert "weight" in entry
            assert "contribution_pct" in entry
            assert "known" in entry
            assert "risk_type" in entry
            assert entry["risk_type"] in ("normal", "unknown")

    def test_ingredient_contribution_known_flags(self, engine):
        """已知成分 known=True/risk_type=normal；未知成分保守默认"""
        ingredients = [
            {"name": "维生素C", "dosage_mg": 50.0},
            {"name": "神秘未知成分", "dosage_mg": 50.0},
        ]
        pred = engine.predict(ingredients, months_to_predict=12)
        contrib = {c["name"]: c for c in pred.ingredient_contribution}
        assert contrib["维生素C"]["known"] is True
        assert contrib["维生素C"]["risk_type"] == "normal"
        assert contrib["神秘未知成分"]["known"] is False
        assert contrib["神秘未知成分"]["risk_type"] == "unknown"
        # 未知成分应使用保守默认 k25=0.005
        assert contrib["神秘未知成分"]["k_25_per_month"] == 0.005

    def test_unknown_ingredient_no_crash(self, engine):
        """未知成分不崩溃且应用保守默认"""
        pred = engine.predict([{"name": "不存在的成分", "dosage_mg": 100.0}], months_to_predict=12)
        assert pred.estimated_shelf_life_months > 0
        assert any(r["type"] == "unknown_ingredient" for r in pred.risk_factors)

    @pytest.mark.asyncio
    async def test_predict_via_service_returns_contribution(self):
        """服务层 predict 返回 dict 含 ingredient_contribution"""
        svc = ArrheniusStabilityModelService()
        result = await svc.predict([{"name": "维生素C", "dosage_mg": 100.0}])
        assert "ingredient_contribution" in result
        assert len(result["ingredient_contribution"]) == 1


# ════════════════════════════════════════════
# 5. q10_estimate — 成分敏感化
# ════════════════════════════════════════════

class TestQ10Estimate:
    def test_vitamin_c_differs_from_shan_yao(self, engine, vc_formula, shan_yao_formula):
        """不同配方（不同 Ea）应得到不同 Q10"""
        q10_vc = engine.q10_estimate(vc_formula, 25.0, 40.0)
        q10_shan = engine.q10_estimate(shan_yao_formula, 25.0, 40.0)
        assert q10_vc != q10_shan

    def test_higher_ea_gives_higher_q10(self, engine):
        """维生素C（Ea=80000）Q10 应高于山药（Ea=75000）"""
        q10_vc = engine.q10_estimate([{"name": "维生素C", "dosage_mg": 100.0}], 25.0, 40.0)
        q10_shan = engine.q10_estimate([{"name": "山药", "dosage_mg": 100.0}], 25.0, 40.0)
        assert q10_vc > q10_shan

    def test_same_temp_returns_one(self, engine, vc_formula):
        """t1 == t2 返回 1.0"""
        assert engine.q10_estimate(vc_formula, 25.0, 25.0) == 1.0

    def test_typical_range(self, engine):
        """常见化学降解 Q10 应在 2-4 之间"""
        q10 = engine.q10_estimate([{"name": "维生素C", "dosage_mg": 100.0}], 25.0, 40.0)
        assert 2.0 < q10 < 4.0

    def test_unknown_ingredient_defaults(self, engine):
        """未知成分使用保守默认参数（不崩溃）"""
        q10 = engine.q10_estimate([{"name": "神秘成分", "dosage_mg": 100.0}], 25.0, 40.0)
        assert q10 > 0
        # 保守默认 Ea=70000 → Q10 低于山药(75000)与维生素C(80000)（Ea 越低 Q10 越小）
        q10_shan = engine.q10_estimate([{"name": "山药", "dosage_mg": 100.0}], 25.0, 40.0)
        q10_vc = engine.q10_estimate([{"name": "维生素C", "dosage_mg": 100.0}], 25.0, 40.0)
        assert q10 < q10_shan < q10_vc

    def test_known_ingredients_nonempty(self):
        """稳定性数据库非空（保证测试前提）"""
        assert len(INGREDIENT_STABILITY) > 0
        assert "维生素C" in INGREDIENT_STABILITY
        assert "山药" in INGREDIENT_STABILITY
