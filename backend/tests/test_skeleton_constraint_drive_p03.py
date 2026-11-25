"""第42批 P0-3：君臣佐使剂量约束真正驱动 GA——骨架命中加分项契约测试。

═══ 背景与诚实红线 ═══
此前权威 GA 路径 run_ga_generation 中，辨证归纳（SyndromeInductionEngine.induce）算出的
经典方骨架约束 skeleton_constraints（mandatory 君药/role_dose_bounds 剂量界/synergy_pairs）
**从未传入 GA**——optimizer.optimize() 只传 include_herbs（软白名单）。角色是 GA 出候选后
**按剂量降序事后贴标签**（role_labels=["君","臣","臣","佐","佐","使"] 索引），与药理结构无关。
即"君臣佐使"是剂量排序装饰，非古方结构驱动——机制空转。

═══ 修复（P0-3）═══
复用优化器**已有**的君臣佐使结构合规机制（_apply_structural_compliance →
_evaluate_structural_compliance → structural_compliance 乘子 base*(0.5+0.5*sc)），
**绝不触碰核心评分维度**（efficacy/safety/taste/cost 权重，#28/29 证伪区）：
1. optimize() 新增 skeleton_constraints 参数，预计算 mandatory 君药 name→id 映射 +
   role_dose_bounds 剂量界（mg→克，genes 单位克）。防御式：解析失败降级为无骨架约束。
2. _evaluate_structural_compliance 末尾追加"骨架君药命中"加分项：
   命中率（命中君药数/骨架君药数）×0.6 + 剂量合规率×0.4。无骨架约束时零贡献（行为不变）。
3. 调用点 formula_generation_service 捕获 intent.skeleton_constraints 传入两处 optimize()。

═══ 测试范围说明（诚实）═══
本测试**复刻** _evaluate_structural_compliance 的骨架命中加分项 + optimize 的骨架约束
预计算契约。真实函数因 genetic_formula_optimizer 顶层 import 链重（algorithms/__init__
拉入 numpy），bare venv（仅 pytest+stdlib，缺 numpy/sqlalchemy）无法直导，故以等价契约
锁定回归。若优化器骨架逻辑变更，须同步更新本测试。
"""

import pytest

# ═══ 复刻 optimize() 的骨架约束预计算契约 ═══

def _precompute_skel_jun_bounds(skeleton_constraints, herbs):
    """复刻 optimize() 骨架约束预计算：mandatory 君药 name→id + role_dose_bounds mg→克。

    herbs: {herb_id: obj(name_cn=...)}；skeleton_constraints.mandatory_herbs: {name: role}；
    role_dose_bounds: {name: (lo_mg, hi_mg)}。只取 role=='jun' 且有剂量界的君药。
    返回 {herb_id: (lo_g, hi_g)}（mg/1000=克）。防御式：下限/上限倒置或非正则跳过。
    """
    name_to_id = {}
    for hid, h in herbs.items():
        cn = getattr(h, "name_cn", "")
        if cn and cn not in name_to_id:
            name_to_id[cn] = hid
    mandatory = getattr(skeleton_constraints, "mandatory_herbs", {}) or {}
    role_bounds = getattr(skeleton_constraints, "role_dose_bounds", {}) or {}
    out = {}
    for herb_name, role in mandatory.items():
        if role != "jun":
            continue
        # role_dose_bounds 按药材名键，故按 herb_name 查剂量界，再映射到 herb_id。
        if herb_name not in role_bounds:
            continue
        hid = name_to_id.get(herb_name)
        if not hid:
            continue
        lo_mg, hi_mg = role_bounds[herb_name]
        lo_g, hi_g = lo_mg / 1000.0, hi_mg / 1000.0
        if 0 < lo_g <= hi_g:
            out[hid] = (lo_g, hi_g)
    return out


class _Herb:
    def __init__(self, name_cn):
        self.name_cn = name_cn


class _Skel:
    def __init__(self, mandatory, bounds):
        self.mandatory_herbs = mandatory
        self.role_dose_bounds = bounds


def test_precompute_maps_jun_name_to_id_with_gram_bounds():
    """mandatory 君药（名）+ 剂量界（mg）→ {herb_id: (lo_g, hi_g)}，只取君药。"""
    herbs = {"fuling": _Herb("茯苓"), "guizhi": _Herb("桂枝"), "baizhu": _Herb("白术")}
    skel = _Skel(
        mandatory={"茯苓": "jun", "白术": "chen", "桂枝": "jun"},  # 白术是臣药应排除
        bounds={"茯苓": (3000.0, 9000.0), "桂枝": (2000.0, 5000.0)},  # mg
    )
    out = _precompute_skel_jun_bounds(skel, herbs)
    # 只保留君药（茯苓/桂枝），臣药白术排除；mg→克（3000mg=3g）
    assert set(out.keys()) == {"fuling", "guizhi"}
    assert out["fuling"] == (3.0, 9.0)
    assert out["guizhi"] == (2.0, 5.0)


def test_precompute_skips_inverted_or_nonpositive_bounds():
    """剂量界倒置或非正的君药被防御式跳过（不进约束）。"""
    herbs = {"a": _Herb("甲"), "b": _Herb("乙")}
    skel = _Skel(
        mandatory={"甲": "jun", "乙": "jun"},
        bounds={"甲": (9000.0, 3000.0), "乙": (0.0, 5000.0)},  # 甲倒置、乙下限非正
    )
    out = _precompute_skel_jun_bounds(skel, herbs)
    assert out == {}, "倒置/非正剂量界应被跳过"


def test_precompute_unknown_herb_name_dropped():
    """骨架君药名不在药材库（name_to_id 无匹配）→ 诚实丢弃，不编造 id。"""
    herbs = {"fuling": _Herb("茯苓")}
    skel = _Skel(mandatory={"天麻": "jun"}, bounds={"天麻": (3000.0, 9000.0)})
    out = _precompute_skel_jun_bounds(skel, herbs)
    assert out == {}, "药材库无此君药名应丢弃"


# ═══ 复刻 _evaluate_structural_compliance 的骨架命中加分项 ═══

def _skel_hit_component(skel_jun_bounds_g, genes):
    """复刻骨架命中加分项：命中率×0.6 + 剂量合规率×0.4（命中君药数/总数、剂量在界内数/总数）。

    返回 (contribution, parts)：无骨架约束时 (0.0, 0.0)（行为与旧版一致）。
    """
    if not skel_jun_bounds_g:
        return 0.0, 0.0
    hit = 0
    in_bounds = 0
    for jun_hid, (lo_g, hi_g) in skel_jun_bounds_g.items():
        dose_g = genes.get(jun_hid)
        if dose_g is not None and dose_g > 0:
            hit += 1
            if lo_g <= dose_g <= hi_g:
                in_bounds += 1
    total = len(skel_jun_bounds_g)
    if total > 0:
        hit_ratio = hit / total
        bound_ratio = (in_bounds / total) if hit > 0 else 0.0
        return 0.6 * hit_ratio + 0.4 * bound_ratio, 1.0
    return 0.0, 0.0


def test_skel_hit_full_score_when_all_jun_in_bounds():
    """全部骨架君药在方且剂量合规 → 满分贡献 1.0。"""
    bounds = {"fuling": (3.0, 9.0), "guizhi": (2.0, 5.0)}
    genes = {"fuling": 6.0, "guizhi": 3.0, "other": 1.0}  # 两君药均在界内
    contrib, parts = _skel_hit_component(bounds, genes)
    assert parts == 1.0
    assert contrib == pytest.approx(1.0)


def test_skel_hit_partial_when_dose_out_of_bounds():
    """君药在方但剂量越界 → 命中率 1.0×0.6 + 合规率 0×0.4 = 0.6。"""
    bounds = {"fuling": (3.0, 9.0)}
    genes = {"fuling": 15.0}  # 在方但超上限 9g
    contrib, parts = _skel_hit_component(bounds, genes)
    assert parts == 1.0
    assert contrib == pytest.approx(0.6)


def test_skel_hit_zero_when_no_jun_present():
    """骨架君药全不在方 → 命中率 0、合规率 0 → 贡献 0（候选被结构合规度惩罚）。"""
    bounds = {"fuling": (3.0, 9.0), "guizhi": (2.0, 5.0)}
    genes = {"other": 5.0}
    contrib, parts = _skel_hit_component(bounds, genes)
    assert parts == 1.0
    assert contrib == pytest.approx(0.0)


def test_skel_hit_no_contribution_without_skeleton():
    """无骨架约束（空 bounds）→ 零贡献零 parts，行为与旧版完全一致（诚实降级）。"""
    contrib, parts = _skel_hit_component({}, {"fuling": 6.0})
    assert contrib == 0.0 and parts == 0.0
