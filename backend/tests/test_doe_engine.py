"""
DOE 引擎层单元测试（纯计算，无 DB 依赖）。

覆盖：
- CCD 生成：运行数 2^k + 2k + n_c、α 正确、编码水平在 ±α 内
- BBD 生成：3 因子 = 12 因子点 + 中心点（n_c=6 → 18）回归；4/5 因子 = 24/40 因子点
- 混料：lattice / centroid 生成的点均为有效单纯形点（分量和=1，且在 [lower, upper]）
- 响应面拟合：非退化（r2>0、rmse 有限、p_values/t_values/anova、显著项 p<0.05）
                 退化（零方差 / 奇异：degenerate、warning、无 NaN/inf）
- 逆向搜索：简单二次模型收敛到可行点、尊重 factor_bounds
- 主动学习：variance_based / gap_based / initial_design 均返回非空推荐
"""
import math

import pytest

from app.services.doe import (
    DOERun,
    Factor,
    ResponseSurfaceModel,
    get_doe_engine,
)
from app.services.doe.engine import CCDGenerator


# ═══════════════════════════════════════════
# 辅助
# ═══════════════════════════════════════════

@pytest.fixture(scope="module")
def engine():
    """模块级 DOE 引擎单例（纯计算，无 DB）"""
    return get_doe_engine()


def make_factors(names, low=0.0, high=1.0):
    return [Factor(name=n, low=low, high=high) for n in names]


def _quadratic_ccd_runs(engine):
    """构造 2 因子 CCD + 已知二次响应（含确定性微扰，保证非退化、有限 F）。"""
    runs = []
    for i, r in enumerate(engine.generate_ccd(make_factors(["A", "B"]), n_center_points=6).runs):
        x1 = r.coded_levels["A"]
        x2 = r.coded_levels["B"]
        y = 10 + 2 * x1 - 3 * x2 + 1.5 * x1 * x2 + 0.5 * x1 ** 2 - 0.4 * x2 ** 2 + 0.05 * (i % 7)
        r.response_values = {"y": y}
        runs.append(r)
    return runs


def _no_nan_inf(container):
    """递归检查容器内无 NaN / inf（None 视为合法占位）。"""
    if isinstance(container, dict):
        return all(_no_nan_inf(v) for v in container.values())
    if isinstance(container, (list, tuple, set)):
        return all(_no_nan_inf(v) for v in container)
    if container is None:
        return True
    if isinstance(container, float):
        return math.isfinite(container)
    return True


# ═══════════════════════════════════════════
# CCD
# ═══════════════════════════════════════════

def test_ccd_run_count_and_alpha(engine):
    for k, nc in [(2, 6), (3, 6), (2, 0), (3, 4)]:
        names = [chr(ord("A") + i) for i in range(k)]
        resp = engine.generate_ccd(make_factors(names), n_center_points=nc)
        expected = 2 ** k + 2 * k + nc
        assert resp.total_runs == expected, f"k={k}, nc={nc}"
        assert len(resp.runs) == expected

    # α = (2^k)^0.25（可旋转），k=2 → sqrt(2)
    gen2 = CCDGenerator(make_factors(["A", "B"]), 6)
    assert abs(gen2.alpha - (2 ** 2) ** 0.25) < 1e-9
    assert abs(gen2.alpha - math.sqrt(2.0)) < 1e-9
    gen3 = CCDGenerator(make_factors(["A", "B", "C"]), 6)
    assert abs(gen3.alpha - (2 ** 3) ** 0.25) < 1e-9


def test_ccd_coded_levels_within_alpha(engine):
    k, nc = 3, 6
    resp = engine.generate_ccd(make_factors(["A", "B", "C"]), n_center_points=nc)
    alpha = max(1.0, (2 ** k) ** 0.25)
    for run in resp.runs:
        for v in run.coded_levels.values():
            assert -alpha - 1e-9 <= v <= alpha + 1e-9, f"coded {v} 超出 ±α"
        # 每个 run 的因子名与设计因子一致
        assert set(run.coded_levels.keys()) == {"A", "B", "C"}


# ═══════════════════════════════════════════
# BBD
# ═══════════════════════════════════════════

def test_bbd_3factor_18_runs_regression(engine):
    """回归：3 因子 BBD 应为 12 因子点 + 6 中心点 = 18（修复前误为 13 + n_c）。"""
    resp = engine.generate_bbd(make_factors(["A", "B", "C"]), n_center_points=6)
    assert resp.total_runs == 18
    assert len(resp.runs) == 18

    centers = [r for r in resp.runs
               if all(abs(v) < 1e-9 for v in r.coded_levels.values())]
    assert len(centers) == 6, "应恰好 6 个中心点"
    non_center = [r for r in resp.runs if r not in centers]
    assert len(non_center) == 12, "应恰好 12 个因子点"


def test_bbd_4factor_24_factorial(engine):
    resp = engine.generate_bbd(make_factors(["A", "B", "C", "D"]), n_center_points=0)
    assert resp.total_runs == 24
    assert len(resp.runs) == 24


def test_bbd_5factor_40_factorial(engine):
    resp = engine.generate_bbd(make_factors(["A", "B", "C", "D", "E"]), n_center_points=0)
    assert resp.total_runs == 40
    assert len(resp.runs) == 40


def test_bbd_coded_keys_match_factor_names(engine):
    """回归：3 因子 BBD 用非 A/B/C 因子名时，coded_levels 键应为实际因子名（修复硬编码缺陷）。"""
    resp = engine.generate_bbd(make_factors(["temp", "time", "pH"]), n_center_points=0)
    for run in resp.runs:
        assert set(run.coded_levels.keys()) == {"temp", "time", "pH"}, run.coded_levels
    # 设计不应塌缩：因子水平应有多个互异组合
    distinct = {tuple(round(v, 4) for v in run.factor_levels.values()) for run in resp.runs}
    assert len(distinct) > 6, f"设计塌缩，仅 {len(distinct)} 组互异因子水平"


# ═══════════════════════════════════════════
# 混料设计
# ═══════════════════════════════════════════

def test_mixture_lattice_valid_simplex(engine):
    resp = engine.generate_mixture(make_factors(["C1", "C2", "C3"]), degree=2)
    assert resp.design_type == "mixture"
    assert resp.total_runs > 0
    for run in resp.runs:
        vals = list(run.factor_levels.values())
        assert abs(sum(vals) - 1.0) < 1e-3, f"分量和={sum(vals)}"
        for v in vals:
            assert -1e-9 <= v <= 1.0 + 1e-9, f"分量 {v} 超出 [0,1]"


def test_mixture_centroid_valid_simplex(engine):
    resp = engine.generate_mixture(make_factors(["C1", "C2", "C3"]), degree=3)
    assert resp.design_type == "mixture_centroid"
    assert resp.total_runs > 0
    for run in resp.runs:
        vals = list(run.factor_levels.values())
        assert abs(sum(vals) - 1.0) < 1e-3, f"分量和={sum(vals)}"
        for v in vals:
            assert -1e-9 <= v <= 1.0 + 1e-9, f"分量 {v} 超出 [0,1]"


# ═══════════════════════════════════════════
# 响应面拟合
# ═══════════════════════════════════════════

def test_fit_response_surface_non_degenerate(engine):
    runs = _quadratic_ccd_runs(engine)
    models = engine.fit_response_surface(runs, ["y"])
    assert len(models) == 1
    m = models[0]

    assert m.degenerate is False
    assert m.r_squared["y"] > 0.0
    assert m.adjusted_r_squared["y"] > 0.0
    assert math.isfinite(m.rmse["y"]) and m.rmse["y"] >= 0.0

    # 真实显著性检验：p_values / t_values / anova
    assert m.p_values.get("y"), "p_values 不应为空"
    assert m.t_values.get("y"), "t_values 不应为空"
    an = m.anova["y"]
    assert an is not None
    assert an["F"] is not None and math.isfinite(an["F"]) and an["F"] > 0
    assert an["p_value"] is not None and 0.0 <= an["p_value"] <= 1.0

    # 显著项（p<0.05）非空，且每一项的 p 值确实 <0.05
    assert len(m.significant_terms) > 0
    for term in m.significant_terms:
        assert m.p_values["y"].get(term, 1.0) < 0.05

    # 无 NaN/inf
    assert _no_nan_inf(m.r_squared)
    assert _no_nan_inf(m.rmse)
    assert _no_nan_inf(m.p_values)
    assert _no_nan_inf(m.t_values)
    assert _no_nan_inf(m.anova)
    assert _no_nan_inf(m.coefficients)


def test_fit_response_surface_degenerate_zero_variance(engine):
    runs = []
    for r in engine.generate_ccd(make_factors(["A", "B"]), n_center_points=6).runs:
        r.response_values = {"y": 5.0}
        runs.append(r)
    m = engine.fit_response_surface(runs, ["y"])[0]

    assert m.degenerate is True
    assert m.warning, "退化时应返回非空 warning"
    assert m.r_squared["y"] == 0.0
    assert m.rmse["y"] == 0.0
    # 关键：无 NaN / inf（p_values/t_values/anova 中只允许 None 或有限值）
    assert _no_nan_inf(m.p_values)
    assert _no_nan_inf(m.t_values)
    assert _no_nan_inf(m.anova)
    assert _no_nan_inf(m.r_squared)
    assert _no_nan_inf(m.rmse)


def test_fit_response_surface_degenerate_singular(engine):
    runs = [
        DOERun(
            run_id=i + 1,
            coded_levels={"A": 0.0, "B": 0.0},
            factor_levels={"A": 0.5, "B": 0.5},
            response_values={"y": float(i)},
        )
        for i in range(6)
    ]
    m = engine.fit_response_surface(runs, ["y"])[0]

    assert m.degenerate is True
    assert m.warning
    assert m.r_squared["y"] == 0.0
    assert m.rmse["y"] == 0.0
    assert _no_nan_inf(m.anova)


def test_fit_df_uses_valid_response_count(engine):
    """回归（修复 1）：自由度必须基于有效响应样本数 n=len(y)，而非总运行数。

    修复前 `n = len(runs)`（含无响应值的运行）被用于 df_tot/df_res/adj-R²，
    当部分运行 response_values 缺失/None 时 df_res = len(all_runs) - n_params 偏大。
    修复后 n 在 y 构建循环后取 len(y)，故 df_res = len(valid) - n_params。
    """
    runs = []
    centers = []
    noncenters = []
    for i, r in enumerate(engine.generate_ccd(make_factors(["A", "B"]), n_center_points=6).runs):
        x1, x2 = r.coded_levels["A"], r.coded_levels["B"]
        y = 10 + 2 * x1 - 3 * x2 + 1.5 * x1 * x2 + 0.5 * x1 ** 2 - 0.4 * x2 ** 2 + 0.05 * (i % 7)
        (centers if (abs(x1) < 1e-9 and abs(x2) < 1e-9) else noncenters).append((r, x1, x2, y))
        runs.append(r)

    # CCD(2 因子, 6 中心点) = 4 因子点 + 4 轴点 + 6 中心点 = 14 运行
    assert len(noncenters) == 8 and len(centers) == 6

    # 只给 8 个非中心点 + 2 个中心点赋响应 → 有效响应数 = 10；其余 4 个中心点无响应
    for r, _x1, _x2, y in noncenters + centers[:2]:
        r.response_values = {"y": y}

    n_valid = len(noncenters) + 2  # 10
    n_params = 6  # X0, X_A, X_B, X_AX_B, X_A², X_B²（2 因子二次+交互）

    m = engine.fit_response_surface(runs, ["y"])[0]
    an = m.anova["y"]

    assert m.degenerate is False, f"应非退化：{m.warning}"
    # 自由度基于有效响应数（10），而非总运行数（14）
    assert an["df_tot"] == n_valid - 1, f"df_tot 应为有效数-1={n_valid - 1}，实际 {an['df_tot']}"
    assert an["df_res"] == n_valid - n_params, f"df_res 应为有效数-n_params={n_valid - n_params}，实际 {an['df_res']}"
    # 修复前会用 len(runs)=14 → df_res=8；修复后应为 10-6=4
    assert an["df_res"] != len(runs) - n_params, "df_res 不应再基于总运行数计算"

    # 拟合返回有限、JSON 安全数值
    assert math.isfinite(m.rmse["y"]) and m.rmse["y"] >= 0.0
    assert _no_nan_inf(m.r_squared)
    assert _no_nan_inf(m.anova)
    assert _no_nan_inf(m.t_values)
    assert _no_nan_inf(m.coefficients)


def test_fit_t_values_are_json_safe(engine):
    """回归（修复 2）：完美拟合（mse==0）时 t_values 不得含 ±Inf。

    修复前 t_values 在 mse==0（或零标准误、非零系数）分支写入
    round(float('inf'))，序列化时抛 ValueError。修复后经 _safe_round → None。
    """
    # 2 因子全因子设计（±1）+ 1 中心点，响应为精确整数线性（模型子空间内），
    # 关闭二次项 → 设计正交、残差严格为 0 → mse == 0.0（走完美拟合分支）。
    combos = [(-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0), (0.0, 0.0)]
    runs = []
    for i, (x1, x2) in enumerate(combos):
        r = DOERun(
            run_id=i + 1,
            coded_levels={"A": x1, "B": x2},
            factor_levels={"A": x1, "B": x2},
        )
        r.response_values = {"y": 5.0 + 2.0 * x1 - 3.0 * x2}
        runs.append(r)

    m = engine.fit_response_surface(runs, ["y"], include_quadratic=False)[0]
    an = m.anova["y"]

    assert m.degenerate is False, f"应非退化：{m.warning}"
    assert an["df_res"] == 1, f"df_res 应为 1（5 有效 - 4 参数），实际 {an['df_res']}"
    assert an["ss_res"] == 0.0, "该设计应严格完美拟合（残差=0）→ 触发 mse==0 分支"

    tv = m.t_values["y"]
    # 核心：无 ±Inf，全部为有限值或 None（JSON 安全）
    assert _no_nan_inf(tv), f"t_values 含非有限值：{tv}"
    for term, v in tv.items():
        if v is not None:
            assert math.isfinite(v), f"t_values[{term}] 非有限：{v}"
    # 非零系数项 → None（修复前为 float('inf')）；零系数项 → 0.0
    assert tv["X0"] is None, "非零系数项应被消毒为 None，而非 ±Inf"
    assert tv["X_A"] is None
    assert tv["X_B"] is None
    assert tv["X_AX_B"] == 0.0, "零系数项应保持 0.0"

    # 整体可 JSON 序列化（无 inf）——修复前此处抛 ValueError
    import json as _json
    _json.dumps(m.t_values)
    _json.dumps(m.anova)


def _multi_response_linear_runs():
    """构造 2 因子线性设计（4 角点 + 1 中心点），y1/y2 为不同已知线性函数。

    y1 = 3 + 2A + B
    y2 = 5 - A + 2B
    每个响应独立拟合线性模型（X0, X_A, X_B [+ X_AX_B]）。
    """
    combos = [(-1.0, -1.0), (1.0, -1.0), (-1.0, 1.0), (1.0, 1.0), (0.0, 0.0)]
    runs = []
    for i, (x1, x2) in enumerate(combos):
        r = DOERun(
            run_id=i + 1,
            coded_levels={"A": x1, "B": x2},
            factor_levels={"A": x1, "B": x2},
        )
        r.response_values = {
            "y1": 3.0 + 2.0 * x1 + x2,
            "y2": 5.0 - x1 + 2.0 * x2,
        }
        runs.append(r)
    return runs


def test_fit_multi_response_isolated_per_response(engine):
    """多响应拟合：每个响应独立建模型，系数精确恢复，统计量无跨响应污染。"""
    runs = _multi_response_linear_runs()
    models = engine.fit_response_surface(runs, ["y1", "y2"], include_quadratic=False)

    assert len(models) == 2, f"应返回 2 个模型，实际 {len(models)}"

    # 按响应名定位模型（每个模型只含单一响应名）
    by_resp = {m.responses[0]: m for m in models}
    assert set(by_resp.keys()) == {"y1", "y2"}, f"响应归属错误：{by_resp.keys()}"

    m1 = by_resp["y1"]
    m2 = by_resp["y2"]
    assert m1.responses == ["y1"]
    assert m2.responses == ["y2"]

    # 系数恢复（线性模型精确拟合，系数 round 至 6 位）
    assert m1.coefficients["y1"]["X0"] == pytest.approx(3.0, abs=1e-3)
    assert m1.coefficients["y1"]["X_A"] == pytest.approx(2.0, abs=1e-3)
    assert m1.coefficients["y1"]["X_B"] == pytest.approx(1.0, abs=1e-3)
    # include_interaction 默认 True → 交互项应拟合为 0（真实模型无交互）
    assert m1.coefficients["y1"].get("X_AX_B", 0.0) == pytest.approx(0.0, abs=1e-3)

    assert m2.coefficients["y2"]["X0"] == pytest.approx(5.0, abs=1e-3)
    assert m2.coefficients["y2"]["X_A"] == pytest.approx(-1.0, abs=1e-3)
    assert m2.coefficients["y2"]["X_B"] == pytest.approx(2.0, abs=1e-3)

    # 关键：无跨响应污染 —— y1 模型的统计量只按 "y1" 索引，y2 模型只按 "y2"
    assert "y2" not in m1.r_squared, "y1 模型的 r_squared 不得含 y2"
    assert "y1" not in m2.r_squared, "y2 模型的 r_squared 不得含 y1"
    for d in (m1.r_squared, m1.anova, m1.rmse, m1.p_values, m1.t_values):
        assert set(d.keys()) == {"y1"}, f"y1 模型统计量键错误：{set(d.keys())}"
    for d in (m2.r_squared, m2.anova, m2.rmse, m2.p_values, m2.t_values):
        assert set(d.keys()) == {"y2"}, f"y2 模型统计量键错误：{set(d.keys())}"

    # 非退化且 r_squared 完整（线性精确拟合）
    assert m1.degenerate is False
    assert m2.degenerate is False
    assert m1.r_squared["y1"] == pytest.approx(1.0, abs=1e-3)
    assert m2.r_squared["y2"] == pytest.approx(1.0, abs=1e-3)


# ═══════════════════════════════════════════
# 逆向搜索
# ═══════════════════════════════════════════

def _quadratic_model():
    coef = {
        "X0": 3.0, "X_A": 0.4, "X_B": 0.3,
        "X_AX_B": 0.0, "X_A^2": 0.2, "X_B^2": 0.1,
    }
    return ResponseSurfaceModel(
        factors=["A", "B"],
        responses=["y"],
        equation="",
        coefficients={"y": coef},
        r_squared={"y": 0.99},
        adjusted_r_squared={"y": 0.98},
        rmse={"y": 0.1},
        significant_terms=[],
    )


def test_inverse_search_converges_to_feasible_point(engine):
    model = _quadratic_model()
    target = {"y": 3.5}
    res = engine.inverse_search(model, target)

    # 编码点必须落在 [-1,1] 编码空间内
    for f, v in res.predicted_coded.items():
        assert -1.0 - 1e-6 <= v <= 1.0 + 1e-6, f"{f}={v} 超出编码空间"

    # 预测响应应非常接近目标（实际收敛）
    pred = engine.inverse_searcher._predict(model, res.predicted_coded, ["A", "B"])
    assert abs(pred["y"] - target["y"]) < 0.1, f"预测 {pred['y']} 偏离目标 {target['y']}"

    # 可行性评分高
    assert res.feasibility_score >= 0.9
    assert res.iteration_count > 0
    # 默认因子边界为编码空间
    assert res.factor_bounds["A"] == (-1.0, 1.0)


def test_inverse_search_respects_factor_bounds(engine):
    model = _quadratic_model()
    bounds = {"A": (10.0, 20.0), "B": (5.0, 15.0)}
    res = engine.inverse_search(model, {"y": 3.5}, factor_bounds=bounds)

    assert 10.0 <= res.predicted_factors["A"] <= 20.0, res.predicted_factors
    assert 5.0 <= res.predicted_factors["B"] <= 15.0, res.predicted_factors
    assert res.factor_bounds["A"] == (10.0, 20.0)
    assert res.factor_bounds["B"] == (5.0, 15.0)


def test_inverse_search_converges_for_smooth_quadratic(engine):
    """回归：平滑二次面上梯度下降残差虽高于旧绝对阈值 1e-6，但应判收敛。

    旧逻辑 `converged = best_error < 1e-6` 在平滑二次响应面上会误判：梯度下降
    能达到预测误差 ~3.5e-4（预测≈目标、可行性≈1.0），但该残差并不 < 1e-6，因此
    converged 恒为 False。修复后使用尺度感知容差
    conv_tol = max(1e-6, 1e-4 * max(1.0, |target_ref|))，同一场景应判定收敛。

    这里目标值 3.5 是二次面在内部可达点（编码 ≈ (0.66, 0.43)）真实取到的值，
    最优解位于 [-1,1] 编码空间内部（非边界钳制）。
    """
    model = _quadratic_model()
    target = {"y": 3.5}
    res = engine.inverse_search(model, target)

    # 回归核心：修复前同一场景 converged=False；修复后应收敛
    assert res.converged is True

    # 可行性评分接近 1（预测 ≈ 目标）
    assert res.feasibility_score > 0.99

    # 最优编码点落在 [-1,1] 内部（内部可达最优，而非被钳制到边界）
    for f, v in res.predicted_coded.items():
        assert -1.0 - 1e-6 <= v <= 1.0 + 1e-6, f"{f}={v} 超出编码空间"

    # 回归守卫：残差必须落在旧绝对阈值(1e-6)与新尺度容差之间。
    # 若引擎修复被回退为纯绝对 1e-6 阈值，converged 将变 False，本测试即失败。
    pred = engine.inverse_searcher._predict(model, res.predicted_coded, ["A", "B"])
    residual = abs(pred["y"] - target["y"])
    conv_tol = max(1e-6, 1e-4 * max(1.0, abs(target["y"])))
    assert residual > 1e-6, "残差应高于旧绝对阈值，确保本测试真正覆盖回归场景"
    assert residual < conv_tol, "残差应低于新尺度感知容差（应判定收敛）"


# ═══════════════════════════════════════════
# 主动学习
# ═══════════════════════════════════════════

def test_active_learning_initial_design(engine):
    recs = engine.active_learning_recommend([], None, n_recommend=5)
    assert len(recs) > 0, "无历史数据时应返回初始设计推荐"
    for r in recs:
        assert r.coded_levels, "每个推荐点都应有 coded_levels"
        assert r.factor_levels, "每个推荐点都应有 factor_levels"


def test_active_learning_gap_based(engine):
    runs = _quadratic_ccd_runs(engine)
    recs = engine.active_learning_recommend(runs, None, n_recommend=5)
    assert len(recs) == 5, "无模型时应返回 n_recommend 个空白区采样点"
    for r in recs:
        assert r.coded_levels
        assert r.factor_levels


def test_active_learning_variance_based(engine):
    runs = _quadratic_ccd_runs(engine)
    model = engine.fit_response_surface(runs, ["y"])[0]
    recs = engine.active_learning_recommend(runs, model, n_recommend=5)
    assert len(recs) == 5, "有模型时应返回 n_recommend 个方差基采样点"
    for r in recs:
        assert r.coded_levels
        assert r.factor_levels
