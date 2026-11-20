"""MILP 剂量精算器（君臣佐使梯度 + 总剂量 + 单味上下限）

★ 定位 ★
在 GA 产出「药材组合 + 君臣佐使角色 + 初始剂量」后，用混合整数线性规划（MILP）
在**安全硬约束**下精算各味剂量，产出满足以下约束的最优分配：
  1. 单味上下限：0 ≤ dose ≤ min(目录 max, 总剂量封顶)；目录 max 用 canonical 正名查
     FOOD_HERB_MAX_DOSAGE（mg → g 除 1000），查不到用保守默认 5g。
  2. 总剂量：Σdose ≈ total_dosage_g（±容差，默认 ±1%）。
  3. 君臣佐使梯度：君 ≥ 臣 ≥ 佐 ≥ 使（**层级总量 tier-sum 口径**：
     Σdose[君] ≥ Σdose[臣] ≥ Σdose[佐] ≥ Σdose[使]，即君药整体剂量最大）。
  4. 君至少 1 味且剂量 > 0（二元选择变量 y_j + 最小君剂量下限实现）。

★ 目标函数 ★
objective="jun_chen_zuo_shi"（默认）：
  最大化「功效加权剂量利用 + 角色梯度奖励 − 小权重偏离 GA 初值罚项」，
  即 Σ(eff_j + 0.1·role_w_j − 0.01·init_j)·dose_j + 0.5·Σy[君]。
  角色梯度奖励与层级总量约束同向，稳定产出 君>臣>佐≥使。
objective="min_deviation"：
  最小化偏离 GA 初始剂量（线性近似），在满足全部硬约束前提下最贴近 GA 初值。

★ 两段求解 + 降级 ★
  1) 严格梯度（hard tier-sum）：目录余量充足时可解，产出最优梯度。
  2) 软梯度（slack-penalized）：严格不可行时（君药目录上限偏小，无法承载
     gradient），引入松弛变量允许低阶层略微超出，目标里重罚松弛，产出
     "尽量满足梯度"的次优解；残余梯度违反记入 violations。
  3) scipy.optimize.milp / linprog 均不可用或求解失败 → 启发式（层级配额 +
     clamp 到目录限量 + 回填 + 梯度修复），status="fallback"，solver="heuristic"。
**绝不抛异常**：任何异常都被捕获并降级。

@version 1.1.0
"""
from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

# ── 保守默认：目录查不到的单味上限（克）──
DEFAULT_MAX_G = 5.0

# ── 君臣佐使角色梯度系数（越大剂量越高）──
ROLE_PRIORITY: Dict[str, float] = {"君": 1.0, "臣": 0.7, "佐": 0.4, "使": 0.2}
# 角色默认层级配额（启发式用：君40%/臣30%/佐20%/使10%）
_ROLE_QUOTA: Dict[int, float] = {0: 0.40, 1: 0.30, 2: 0.20, 3: 0.10}

# ── 角色默认功效权重（无 efficacy_score 时的兜底）──
_ROLE_DEFAULT_EFF: Dict[str, float] = {"君": 1.0, "臣": 0.8, "佐": 0.6, "使": 0.5}

# ── 总剂量容差（比例）──
TOTAL_TOL_RATIO = 0.01

# ── 君最少 1 味：君剂量下限（乘在 total 上）──
JUN_MIN_RATIO = 0.01

_INF = 1e9  # 线性约束无界侧（避免 np.inf 影响 scipy 密集矩阵）
_ROLE_NAMES = ["君", "臣", "佐", "使"]


def _tier_aware_capacity(ranks: List[int], maxes: List[float]) -> float:
    """梯度感知可达上限：在层级总量排序 君≥臣≥佐≥使 下的最大 Σdose。

    ★ 关键 ★：容量不只是 Σ目录max。层级排序下，高阶层（君）的目录上限
    会限制整体——低阶层累计不可超过高阶层累计。逐层累计：
      cap_r = min(本层目录余量, 前面各层累计和)
    返回各层 cap 之和（= 严格梯度下的可达总剂量上限）。

    ★ 实证结论 ★：君臣佐使排序约束（无论 tier-sum 还是逐味）都数学封顶总剂量
    （≈层数×君max）。这是约束的固有性质，非低效；系统已诚实封顶到该可达上限并
    报告容量违规，"目标100g利用率35%"是因食材目录限量下100g本不可行，属正确行为。
    """
    order = sorted(set(ranks))
    total_cap = 0.0
    prev_cum = _INF  # 前面各层累计和的上界
    for r in order:
        room = sum(maxes[j] for j in range(len(maxes)) if ranks[j] == r)
        cap_r = min(room, prev_cum)
        total_cap += cap_r
        prev_cum = cap_r
    return total_cap


# ════════════════════════════════════════════════════════════════
# 目录限量查询（canonical 正名 → 目录 max_g）
# ════════════════════════════════════════════════════════════════
def _catalog_max_g(name: str) -> Tuple[float, Optional[str]]:
    """查单味目录上限（克）。返回 (max_g, canonical_name)。

    canonical 正名优先，其次原名（防御），都查不到用 DEFAULT_MAX_G。
    """
    canonical = name
    try:
        from app.services.ai.safety.canonical_names import canonicalize_herb_name
        canonical = canonicalize_herb_name(name) or name
    except Exception as e:  # pragma: no cover - 防御性降级
        logger.debug(f"[milp_dose] canonicalize 不可用，用原名: {e}")

    try:
        from app.services.compliance.formula_compliance import FOOD_HERB_MAX_DOSAGE
        max_mg = FOOD_HERB_MAX_DOSAGE.get(canonical)
        if max_mg is None and canonical != name:
            max_mg = FOOD_HERB_MAX_DOSAGE.get(name)  # 防御：原名兜底
        if max_mg is not None:
            return float(max_mg) / 1000.0, canonical
    except Exception as e:  # pragma: no cover - 防御性降级
        logger.debug(f"[milp_dose] FOOD_HERB_MAX_DOSAGE 不可用: {e}")

    return DEFAULT_MAX_G, canonical


def _role_rank(role: str) -> int:
    """角色 → 排序序号（君=0 … 使=3）。未知角色归为「佐」级。"""
    r = str(role or "").strip()
    return _ROLE_NAMES.index(r) if r in _ROLE_NAMES else 2


def _role_weight(role: str) -> float:
    """角色 → 梯度系数。未知角色归为「佐」权重。"""
    r = str(role or "").strip()
    return ROLE_PRIORITY.get(r, ROLE_PRIORITY["佐"])


# ════════════════════════════════════════════════════════════════
# 违规检测（MILP / 启发式共用）
# ════════════════════════════════════════════════════════════════
def _detect_violations(
    herbs: List[Dict[str, Any]],
    doses: List[float],
    maxes: List[float],
    total_target: float,
    total_tol: float,
) -> List[str]:
    """检测精算结果违反了哪些硬约束，返回人类可读违规串。"""
    violations: List[str] = []
    for h, d, mx in zip(herbs, doses, maxes):
        nm = h.get("name", "?")
        if d < -1e-6:
            violations.append(f"{nm}: 负剂量 {d:.2f}g")
        if d > mx + 0.01:
            violations.append(f"{nm}: 超目录限量 {d:.2f}g > {mx:.2f}g")
    total = sum(doses)
    if abs(total - total_target) > total_tol + 1e-6:
        violations.append(
            f"总剂量偏离 {total:.2f}g vs 目标 {total_target:.2f}g (±{total_tol:.2f})"
        )
    # 梯度：相邻角色层级总量 君≥臣≥佐≥使（tier-sum 口径，与 MILP C_role 一致）
    rank_sums: Dict[int, float] = {}
    for h, d in zip(herbs, doses):
        r = _role_rank(h.get("role", ""))
        rank_sums[r] = rank_sums.get(r, 0.0) + d
    order = sorted(rank_sums.keys())
    for i in range(len(order) - 1):
        hi = rank_sums[order[i]]
        lo = rank_sums[order[i + 1]]
        if hi + 1e-6 < lo:
            role_hi = _ROLE_NAMES[order[i]] if order[i] < 4 else f"rank{order[i]}"
            role_lo = (_ROLE_NAMES[order[i + 1]] if order[i + 1] < 4
                       else f"rank{order[i + 1]}")
            violations.append(f"梯度违反 {role_hi}({hi:.2f}) < {role_lo}({lo:.2f})")
    return violations


# ════════════════════════════════════════════════════════════════
# 主入口
# ════════════════════════════════════════════════════════════════
def refine_dosages(
    herbs: List[dict],
    total_dosage_g: float = 100.0,
    objective: str = "jun_chen_zuo_shi",
) -> dict:
    """在安全约束下对药材组合做 MILP 剂量精算。

    Args:
        herbs: [{"name":药名, "role":君/臣/佐/使, "dosage_g":GA初始剂量,
                 "efficacy_score":可选 功效分}]
        total_dosage_g: 配方总剂量目标（默认 100g）
        objective: "jun_chen_zuo_shi"(默认，功效加权剂量利用) |
                   "min_deviation"(最小化偏离 GA 初始剂量)

    Returns:
        {"refined":[{"name","role","dosage_g"}...], "total_g":实际总和,
         "status":"optimal"/"fallback", "objective_value":...,
         "violations":[...], "solver":"milp"/"heuristic"}
    """
    # 归一化输入（防御：缺字段/None/空列表）
    herbs = _normalize_herbs(herbs)
    total_target = max(0.0, float(total_dosage_g or 0.0))

    if not herbs or total_target <= 0:
        return {
            "refined": [],
            "total_g": 0.0,
            "status": "fallback",
            "objective_value": 0.0,
            "violations": ["无药材或总剂量目标非正，无法精算"],
            "solver": "heuristic",
        }

    n = len(herbs)
    # 单味上限（目录 max_g），且受总剂量封顶（单味不该超过整个配方）
    maxes: List[float] = []
    for h in herbs:
        mx, _canon = _catalog_max_g(h["name"])
        maxes.append(min(mx, total_target))

    total_tol = total_target * TOTAL_TOL_RATIO
    init = [float(h.get("dosage_g") or 0.0) for h in herbs]
    eff = [_efficacy(h) for h in herbs]

    # ── 容量可行性预检（梯度感知）──
    # ★ 层级排序下可达上限不是 Σ目录max，而受高阶层（君）上限约束
    #   （低阶层累计不可超过高阶层累计）。用它作「实际目标」，超出则记录
    #   容量不足（绝不抛异常）。
    ranks = [_role_rank(h["role"]) for h in herbs]
    capacity = _tier_aware_capacity(ranks, maxes)
    effective_target = total_target
    capacity_note: Optional[str] = None
    if capacity < total_target - total_tol:
        effective_target = capacity
        catalog_sum = sum(maxes)
        capacity_note = (
            f"目录/梯度可达上限 {capacity:.2f}g（Σ目录max={catalog_sum:.2f}g，"
            f"受君臣佐使排序约束）< 目标总剂量 {total_target:.2f}g，"
            f"按可达上限 {effective_target:.2f}g 精算"
        )
        logger.warning(f"[milp_dose] {capacity_note}")

    # 先尝试 MILP，失败则启发式降级（绝不抛异常）
    solver_used = "milp"
    doses: Optional[List[float]] = None
    obj_val = 0.0
    status = "optimal"
    try:
        doses, obj_val = _solve_milp(
            n, maxes, init, eff, herbs, effective_target, total_tol, objective
        )
        if doses is None:
            raise RuntimeError("MILP 未返回可行解")
    except Exception as e:
        logger.warning(f"[milp_dose] MILP 失败，降级启发式: {e}")
        doses = _heuristic(herbs, maxes, effective_target)
        obj_val = sum(e * d for e, d in zip(eff, doses))
        solver_used = "heuristic"
        status = "fallback"

    doses = [max(0.0, round(d, 2)) for d in doses]
    total_g = round(sum(doses), 2)
    violations = _detect_violations(herbs, doses, maxes, effective_target, total_tol)
    if capacity_note:
        violations.append(capacity_note)

    refined = [
        {"name": h["name"], "role": h["role"], "dosage_g": d}
        for h, d in zip(herbs, doses)
    ]
    return {
        "refined": refined,
        "total_g": total_g,
        "status": status,
        "objective_value": round(obj_val, 4),
        "violations": violations,
        "solver": solver_used,
    }


# ════════════════════════════════════════════════════════════════
# 输入归一化 / 功效权重
# ════════════════════════════════════════════════════════════════
def _normalize_herbs(herbs: List[dict]) -> List[Dict[str, Any]]:
    """归一化药材输入：补全 name/role/dosage_g，丢弃无效项。"""
    out: List[Dict[str, Any]] = []
    for h in herbs or []:
        if not isinstance(h, dict):
            continue
        name = str(h.get("name") or h.get("herb_name") or "").strip()
        if not name:
            continue
        role = str(h.get("role") or "").strip() or "佐"
        try:
            dosage = float(h.get("dosage_g") or 0.0)
        except (TypeError, ValueError):
            dosage = 0.0
        item = {"name": name, "role": role, "dosage_g": max(0.0, dosage)}
        if "efficacy_score" in h:
            item["efficacy_score"] = h.get("efficacy_score")
        out.append(item)
    return out


def _efficacy(h: Dict[str, Any]) -> float:
    """取功效权重：显式 efficacy_score 优先，否则按角色默认。"""
    raw = h.get("efficacy_score")
    if raw is not None:
        try:
            v = float(raw)
            if v > 0:
                return v
        except (TypeError, ValueError):
            pass
    return _ROLE_DEFAULT_EFF.get(str(h.get("role") or ""), 0.6)


# ════════════════════════════════════════════════════════════════
# MILP 求解（scipy.optimize.milp，两段：严格梯度 → 软梯度）
# ════════════════════════════════════════════════════════════════
def _solve_milp(
    n: int, maxes: List[float], init: List[float], eff: List[float],
    herbs: List[Dict[str, Any]], total_target: float, total_tol: float,
    objective: str,
) -> Tuple[Optional[List[float]], float]:
    """构建并求解 MILP。返回 (doses, objective_value) 或 (None, 0)。

    ★ 两段策略 ★
      strict：君≥臣≥佐≥使 层级总量硬约束（目录余量充足时可解）。
      soft：严格不可行时引入松弛变量，重罚松弛，产出"尽量满足梯度"次优解。
    决策变量：
      x_j ∈ [0, max_j] 连续 — 剂量(克)；y_j ∈ {0,1} — 是否作为「君」
      （soft 模式额外 n_tier_pairs 个松弛 s_i ≥ 0）
    约束：C_total / C_jun_sel / C_jun_min / C_link / C_role(tier-sum)。
    """
    for mode in ("strict", "soft"):
        try:
            res = _solve_milp_mode(
                n, maxes, init, eff, herbs, total_target, total_tol, objective, mode
            )
        except Exception as e:  # 单段异常不致命，试下一段
            logger.debug(f"[milp_dose] MILP mode={mode} 异常: {e}")
            res = (None, 0.0)
        if res[0] is not None:
            return res
    return None, 0.0


def _solve_milp_mode(
    n: int, maxes: List[float], init: List[float], eff: List[float],
    herbs: List[Dict[str, Any]], total_target: float, total_tol: float,
    objective: str, mode: str,
) -> Tuple[Optional[List[float]], float]:
    """按 strict / soft 模式求解一次 MILP。"""
    from scipy.optimize import Bounds, LinearConstraint, milp

    # ── 君候选：角色=君 的味（若无显式君，取 rank 最高的一味为候选）──
    jun_idx = [j for j, h in enumerate(herbs) if _role_rank(h["role"]) == 0]
    if not jun_idx:
        top_rank = min(_role_rank(h["role"]) for h in herbs)
        jun_idx = [j for j, h in enumerate(herbs) if _role_rank(h["role"]) == top_rank]

    # 层级分组（rank → 味索引）
    rank_groups: Dict[int, List[int]] = {}
    for j, h in enumerate(herbs):
        rank_groups.setdefault(_role_rank(h["role"]), []).append(j)
    tier_order = sorted(rank_groups.keys())
    n_pairs = max(0, len(tier_order) - 1)

    nv = 2 * n + (n_pairs if mode == "soft" else 0)
    jun_min = total_target * JUN_MIN_RATIO

    # ── 目标系数 ──
    c = [0.0] * nv
    grad_bonus = 0.0 if objective == "min_deviation" else 0.1
    for j in range(n):
        if objective == "min_deviation":
            c[j] = -float(init[j])           # 最小化偏离 GA 初值（线性近似）
        else:
            # 功效加权剂量利用 + 角色梯度奖励 − 小权重偏离罚项 tie-break
            c[j] = (float(eff[j]) + grad_bonus * _role_weight(herbs[j]["role"])
                    - 0.01 * float(init[j]))
    for j in jun_idx:
        c[n + j] = -0.1 if objective == "min_deviation" else 0.5
    maximize = objective != "min_deviation"
    # 软梯度：松弛变量重罚（max 方向用负大系数，min 方向用正大系数）
    if mode == "soft":
        for i in range(n_pairs):
            c[2 * n + i] = -50.0 if maximize else 50.0

    # ── 变量边界 / 整数性 ──
    lb = [0.0] * nv
    ub = [0.0] * nv
    for j in range(n):
        ub[j] = maxes[j]
    for j in range(n):
        ub[n + j] = 1.0 if j in jun_idx else 0.0
    if mode == "soft":
        for i in range(n_pairs):
            ub[2 * n + i] = total_target
    bounds = Bounds(lb, ub)
    integrality = [0] * n + [1] * n + [0] * (nv - 2 * n)

    rows: List[List[float]] = []
    lo_list: List[float] = []
    hi_list: List[float] = []

    # C_total: total-τ ≤ Σx ≤ total+τ
    r = [0.0] * nv
    for j in range(n):
        r[j] = 1.0
    rows.append(r)
    lo_list.append(total_target - total_tol)
    hi_list.append(total_target + total_tol)

    # C_jun_sel: Σy ≥ 1
    r = [0.0] * nv
    for j in jun_idx:
        r[n + j] = 1.0
    rows.append(r)
    lo_list.append(1.0)
    hi_list.append(float(len(jun_idx)))

    # C_jun_min: Σ x[jun] ≥ jun_min（保证至少一味君剂量>0）
    r = [0.0] * nv
    for j in jun_idx:
        r[j] = 1.0
    rows.append(r)
    lo_list.append(jun_min)
    hi_list.append(total_target)

    # C_link: x_j − max_j·y_j ≤ 0（君候选味；y=0 ⇒ x=0）
    for j in jun_idx:
        r = [0.0] * nv
        r[j] = 1.0
        r[n + j] = -maxes[j]
        rows.append(r)
        lo_list.append(-_INF)
        hi_list.append(0.0)

    # C_role: 层级总量 Σdose[hi_tier] ≥ Σdose[lo_tier] + gap
    #   gap 取极小（0.01g），只强制排序 君≥臣≥佐≥使，不强制大幅量级差，
    #   避免层级约束与总剂量 Σ≈total 冲突导致不可行（各层可接近均分到 total）。
    #   ★ 保持 tier-sum 口径 ★：实证表明逐味 pairwise 在每层单味时仍是严格链，
    #   ceiling 相同（≈层数×君max），且会让容量估计偏高致 C_total 不可行，故不采用。
    gap = 0.01
    for i in range(n_pairs):
        hi_r, lo_r = tier_order[i], tier_order[i + 1]
        r = [0.0] * nv
        for j in rank_groups[hi_r]:
            r[j] = 1.0
        for j in rank_groups[lo_r]:
            r[j] = -1.0
        if mode == "soft":
            r[2 * n + i] = -1.0  # Σhi − Σlo + s_i ≥ gap
        rows.append(r)
        lo_list.append(gap)
        hi_list.append(_INF)

    constraints = LinearConstraint(rows, lo_list, hi_list)
    res = milp(
        c=c,
        constraints=constraints,
        integrality=integrality,
        bounds=bounds,
        options={"time_limit": 10.0},
    )
    if res is None or res.x is None:
        return None, 0.0
    # scipy milp: res.status==0 为 optimal；其他视为失败（触发下一段/降级）
    if getattr(res, "status", 0) != 0:
        return None, 0.0
    doses = [float(res.x[j]) for j in range(n)]
    return doses, float(res.fun if not maximize else -res.fun)


# ════════════════════════════════════════════════════════════════
# 启发式降级（层级配额 + clamp + 回填 + 梯度修复）
# ════════════════════════════════════════════════════════════════
def _heuristic(
    herbs: List[Dict[str, Any]],
    maxes: List[float],
    total_target: float,
) -> List[float]:
    """无 MILP 时的剂量分配：按层级配额比例 → clamp 到目录限量 → 回填 → 梯度修复。

    ★ 层级配额（tier quota）★：把 total 按角色权重切块（君40%/臣30%/佐20%/使10%），
    层内按 GA 初值比例分摊，clamp 到目录限量，最后梯度修复。
    保证 君≥臣≥佐≥使（层级总量口径）且尽量贴近 total。
    """
    n = len(herbs)
    tol = total_target * 0.015
    ranks = [_role_rank(h["role"]) for h in herbs]
    init = [max(0.0, float(h.get("dosage_g") or 0.0)) for h in herbs]

    # 1. 按层级权重把 total 切成配额，层内按 GA 初值比例分摊
    present = sorted(set(ranks))
    wsum = sum(_ROLE_QUOTA.get(r, 0.2) for r in present) or 1.0
    doses = [0.0] * n
    for r in present:
        idxs = [j for j in range(n) if ranks[j] == r]
        quota = total_target * (_ROLE_QUOTA.get(r, 0.2) / wsum)
        isum = sum(init[j] for j in idxs)
        for j in idxs:
            share = (init[j] / isum) if isum > 1e-9 else (1.0 / len(idxs))
            doses[j] = min(maxes[j], quota * share)

    # 2. 层级配额未用满时回填剩余容量（从高阶层到低阶层）
    doses = _fill(doses, maxes, total_target, tol, ranks)
    # 3. 梯度修复（层级总量口径）
    doses = _fix_gradient(doses, maxes, ranks)
    return [round(d, 2) for d in doses]


def _fill(
    doses: List[float], maxes: List[float], target: float, tol: float,
    ranks: List[int],
) -> List[float]:
    """把总剂量回填到 target±tol，且**回填过程尊重层级总量排序** 君≥臣≥佐≥使。

    从高阶层到低阶层逐层增量；每层增量后，低阶层的累计量不超过高阶层累计量
    （tier-sum 排序）。先缩水（超），再按层回填（不足）。
    """
    doses = list(doses)
    total = sum(doses)
    if total > target + tol:  # 超出 → 按比例缩到 target
        factor = target / total if total > 0 else 0.0
        doses = [d * factor for d in doses]
        total = sum(doses)

    present = sorted(set(ranks))

    def _tier_sum(r: int) -> float:
        return sum(doses[k] for k in range(len(doses)) if ranks[k] == r)

    # 不足 → 从高阶层到低阶层按剩余容量增量，保持 tier-sum 排序
    guard = 0
    while total < target - tol and guard < 500:
        guard += 1
        added = False
        for i, r in enumerate(present):  # 君 → 使 逐层
            # 该层累计不可超过更高层的累计（排序）；无更高层则不受限
            higher = [present[k] for k in range(i)]
            room_order = min((_tier_sum(hr) for hr in higher), default=target)
            cur = _tier_sum(r)
            room_tier = max(0.0, room_order - cur)
            for j in [k for k in range(len(doses)) if ranks[k] == r]:
                if total >= target - tol or room_tier <= 1e-6:
                    break
                room = min(maxes[j] - doses[j], room_tier, target - total)
                if room <= 1e-6:
                    continue
                doses[j] += room
                total += room
                room_tier -= room
                added = True
            if total >= target - tol:
                break
        if not added:
            break
    return doses


def _fix_gradient(
    doses: List[float], maxes: List[float], ranks: List[int],
) -> List[float]:
    """修复梯度（层级总量口径）：低阶层总量超高分阶层则按比例压缩低阶层。"""
    doses = list(doses)
    order = sorted(set(ranks))
    for i in range(len(order) - 1):
        hi_r, lo_r = order[i], order[i + 1]
        hi_idxs = [j for j in range(len(doses)) if ranks[j] == hi_r]
        lo_idxs = [j for j in range(len(doses)) if ranks[j] == lo_r]
        if not hi_idxs or not lo_idxs:
            continue
        hi_sum = sum(doses[j] for j in hi_idxs)
        lo_sum = sum(doses[j] for j in lo_idxs)
        if lo_sum > hi_sum + 1e-6:  # 低阶层总量需 ≤ 高阶层总量，超出按比例压缩
            factor = hi_sum / lo_sum if lo_sum > 0 else 0.0
            for j in lo_idxs:
                doses[j] = max(0.0, doses[j] * factor)
    return doses
