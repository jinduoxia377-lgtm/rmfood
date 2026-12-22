"""
对齐守护测试：食品原料「详情嵌套 ↔ 搜索扁平 extra」两种序列化的契约同步。

防的漂移（the drift risk）
--------------------------
详情形态（FoodMaterial.to_dict / food_material_serializer.detail_dict，嵌套
{safety, regulatory}）与搜索形态（hybrid_search extra，全扁平）此前在两个模块各自
声明：详情侧用规范映射 food_material_fields.FOOD_MATERIAL_NESTED_FIELDS 的 flat_attr，
搜索侧用 food_material_extra_whitelist.FOOD_MATERIAL_EXTRA_ALLOWLIST 的扁平键名。
若有人往一侧新增 safety/regulatory 字段而忘了另一侧，今天没有任何东西强制二者一致。

本测试是漂移守护（drift guard），三条断言：

1. **concept→allowlist 对齐**：规范映射里每个概念的 flat_attr 都在搜索白名单里，
   即「详情里嵌套的 safety/regulatory 概念」在搜索侧总能以扁平形式表示。
2. **序列化器↔白名单对齐**：flat_extra_keys(row) 对一条**全列填满**的样本行，
   产出的键集恰好等于白名单允许的食品展示列（不多吐一个白名单外键 → 不泄漏内部列；
   不少吐一个白名单内、且是模型真实列的键 → 不漏字段）。
3. **detail 形态逐字节不回归**：detail_dict(row) 对富行 / 全空行，与重构前的
   FoodMaterial.to_dict() 输出（冻结基线 BASELINE_DETAIL）键序、值、null/[] 兜底
   完全一致 —— 委托到共享序列化器没有改变任何对外 JSON 形态。
"""
import json
from datetime import datetime, timezone

from app.models.food_material import FoodMaterial
from app.models.food_material_fields import (
    FOOD_MATERIAL_NESTED_FIELDS,
)
from app.models.food_material_serializer import (
    CONCEPT_FLAT_KEYS,
    concept_flat_dict,
    detail_dict,
    flat_extra_keys,
)
from app.services.food_material_citations import (
    parse_active_ingredient_citations,
)
from app.services.search.food_material_extra_whitelist import (
    FOOD_MATERIAL_EXTRA_ALLOWLIST,
)
from app.services.search.hybrid_search import (
    K_RRF,
    MIN_FUSED_SCORE,
    RRFFusion,
    filter_extra_fields,
)

# ── 冻结基线：重构前 FoodMaterial.to_dict() 的真实输出（Stream C 重构前捕获）──
# 用于第 3 条断言：证明委托到共享序列化器后对外 detail JSON 逐字节不变。
# 富行 (id=173) 与全空行 (id=999) 两份，覆盖正常值 + null/[] 兜底两条路径。
BASELINE_DETAIL = {
    "rich": {
        "id": 173,
        "external_id": "fooddb_000173",
        "gb_code": "GB-T-173",
        "name_cn": "茯苓",
        "name_latin": "Poria cocos",
        "name_en": "Poria",
        "aliases": ["茯灵", "云苓"],
        "category": "中药材",
        "sub_category": "药食同源",
        "food_homology": True,
        "toxicity_class": "无毒",
        "active_ingredients": ["茯苓多糖", "茯苓酸"],
        # ADDITIVE 结构化引用视图：派生自上一行的 active_ingredients（此样本两条均无 PMID → pmids: []）。
        "active_ingredient_citations": [
            {"name": "茯苓多糖", "pmids": [], "raw": "茯苓多糖"},
            {"name": "茯苓酸", "pmids": [], "raw": "茯苓酸"},
        ],
        "effects": ["健脾", "利水", "安神"],
        "indications": "脾虚食少，水肿尿少，心神不安",
        "ob_percent": 32.5,
        "dl_value": 0.18,
        "bioavailability_score": 0.42,
        "safety": {
            "safe_dose_min": 3.0,
            "safe_dose_max": 15.0,
            "contraindications": ["阴虚火旺者慎用"],
            "interactions": ["与醋同服降低药效"],
        },
        "regulatory": {
            "status": "已批准",
            "approved_regions": ["中国"],
            "max_daily_intake": "15g/天",
        },
        "suppliers": {"main": "安徽亳州"},
        "origin_countries": ["中国", "越南"],
        "description": "利水渗湿，健脾宁心。",
        "image_url": "https://example.com/fuling.png",
        "msds_url": "https://example.com/fuling.msds",
        "coa_url": "https://example.com/fuling.coa",
        "source_db": "manual",
        "data_quality": 0.95,
        "review_status": "approved",
        "created_at": "2026-11-22T03:24:33+00:00",
        "updated_at": "2026-11-22T03:24:33+00:00",
    },
    "null": {
        "id": 999,
        "external_id": None,
        "gb_code": None,
        "name_cn": "空行",
        "name_latin": None,
        "name_en": None,
        "aliases": [],
        "category": None,
        "sub_category": None,
        "food_homology": None,
        "toxicity_class": None,
        "active_ingredients": [],
        # ADDITIVE：null 行 active_ingredients=None → 解析器返回 []（与 legacy [] 兄弟）。
        "active_ingredient_citations": [],
        "effects": [],
        "indications": None,
        "ob_percent": None,
        "dl_value": None,
        "bioavailability_score": None,
        "safety": {
            "safe_dose_min": None,
            "safe_dose_max": None,
            "contraindications": [],
            "interactions": [],
        },
        "regulatory": {
            "status": None,
            "approved_regions": [],
            "max_daily_intake": None,
        },
        "suppliers": {},
        "origin_countries": [],
        "description": None,
        "image_url": None,
        "msds_url": None,
        "coa_url": None,
        "source_db": None,
        "data_quality": None,
        "review_status": None,
        "created_at": None,
        "updated_at": None,
    },
}


def _make_rich_row() -> FoodMaterial:
    """内存构造富行（id=173），字段值与 BASELINE_DETAIL["rich"] 一一对应。"""
    ts = datetime(2026, 11, 22, 3, 24, 33, tzinfo=timezone.utc)
    return FoodMaterial(
        id=173,
        external_id="fooddb_000173",
        gb_code="GB-T-173",
        name_cn="茯苓",
        name_latin="Poria cocos",
        name_en="Poria",
        aliases=["茯灵", "云苓"],
        category="中药材",
        sub_category="药食同源",
        food_homology=True,
        toxicity_class="无毒",
        active_ingredients=["茯苓多糖", "茯苓酸"],
        compound_refs=[11, 22],
        effects=["健脾", "利水", "安神"],
        indications="脾虚食少，水肿尿少，心神不安",
        ob_percent=32.5,
        dl_value=0.18,
        bioavailability_score=0.42,
        safe_dose_min=3.0,
        safe_dose_max=15.0,
        contraindications=["阴虚火旺者慎用"],
        interactions=["与醋同服降低药效"],
        regulatory_status="已批准",
        approved_regions=["中国"],
        max_daily_intake="15g/天",
        suppliers={"main": "安徽亳州"},
        origin_countries=["中国", "越南"],
        description="利水渗湿，健脾宁心。",
        image_url="https://example.com/fuling.png",
        msds_url="https://example.com/fuling.msds",
        coa_url="https://example.com/fuling.coa",
        source_db="manual",
        data_quality=0.95,
        review_status="approved",
        created_at=ts,
        updated_at=ts,
    )


def _make_null_row() -> FoodMaterial:
    """内存构造全空行（id=999），覆盖 None / 空列表的兜底路径。"""
    return FoodMaterial(
        id=999,
        name_cn="空行",
        aliases=None,
        active_ingredients=None,
        effects=None,
        safe_dose_min=None,
        safe_dose_max=None,
        contraindications=None,
        interactions=None,
        regulatory_status=None,
        approved_regions=None,
        max_daily_intake=None,
        suppliers=None,
        origin_countries=None,
        created_at=None,
        updated_at=None,
    )


# ─────────────────────────────────────────────────────────────────────────────
# 断言 1：concept → allowlist 对齐（漂移守护的核心）
# ─────────────────────────────────────────────────────────────────────────────
def test_nested_concepts_are_flat_representable_in_allowlist():
    """详情里嵌套的每个 safety/regulatory 概念，其扁平键都必须在搜索白名单里。

    否则会出现：详情新增了一个嵌套 safety/regulatory 字段，但搜索 extra 白名单
    没有对应扁平键 → 搜索结果里该概念凭空消失（两侧漂移）。
    """
    missing = []
    for concept, (_group, _nested_key, flat_attr) in FOOD_MATERIAL_NESTED_FIELDS.items():
        if flat_attr not in FOOD_MATERIAL_EXTRA_ALLOWLIST:
            missing.append((concept, flat_attr))
    assert not missing, (
        "FOOD_MATERIAL_NESTED_FIELDS 中以下概念的扁平键不在 "
        f"FOOD_MATERIAL_EXTRA_ALLOWLIST 白名单内（详情↔搜索漂移）：{missing}。"
        "请同时把扁平键加入白名单，或在规范映射中修正 flat_attr。"
    )


def test_concept_flat_keys_subset_of_allowlist():
    """序列化器导出的 CONCEPT_FLAT_KEYS（7 个概念的扁平名）⊆ 白名单。"""
    assert CONCEPT_FLAT_KEYS <= FOOD_MATERIAL_EXTRA_ALLOWLIST
    # 且与规范映射的 flat_attr 集合完全一致（序列化器确实消费规范映射）
    assert CONCEPT_FLAT_KEYS == {
        flat_attr for (_g, _nk, flat_attr) in FOOD_MATERIAL_NESTED_FIELDS.values()
    }


def test_concept_flat_dict_covers_all_concepts():
    """concept_flat_dict(row) 对富行产出全部 7 个概念的扁平键。"""
    row = _make_rich_row()
    flat = concept_flat_dict(row)
    assert set(flat) == CONCEPT_FLAT_KEYS
    assert set(flat) <= set(flat_extra_keys(row))


# ─────────────────────────────────────────────────────────────────────────────
# 断言 2：序列化器 ↔ 白名单对齐（全列填满的样本行）
# ─────────────────────────────────────────────────────────────────────────────
def test_flat_extra_keys_matches_allowlist_for_fully_populated_row():
    """flat_extra_keys(全列行) 的键集 == 白名单 ∩ FoodMaterial 真实列。

    - 不多吐：任何不在白名单里的键（embedding/similarity/rank/created_at 等
      内部列、零售专有列）都不出现 → 搜索 extra 不泄漏。
    - 不少吐：白名单里、且是 FoodMaterial 真实列的展示键全部出现 → 不漏字段。
    期望集合由模型列集合独立推导（不经过 flat_extra_keys），构成真实交叉校验。
    """
    row = _make_rich_row()
    model_columns = set(FoodMaterial.__table__.columns.keys())
    expected = FOOD_MATERIAL_EXTRA_ALLOWLIST & model_columns

    produced = set(flat_extra_keys(row))

    # 零售专有键（product_name/brand/price/...）不是食品原料列，天然不在期望里
    leaked_non_allowlist = produced - FOOD_MATERIAL_EXTRA_ALLOWLIST
    assert not leaked_non_allowlist, (
        f"flat_extra_keys 吐出了白名单外的键（会泄漏内部/未知列）："
        f"{sorted(leaked_non_allowlist)}"
    )
    assert produced == expected, (
        "flat_extra_keys 键集与「白名单 ∩ 模型列」不一致：\n"
        f"  多吐: {sorted(produced - expected)}\n"
        f"  少吐: {sorted(expected - produced)}"
    )


def test_flat_extra_keys_never_leaks_internal_columns():
    """即便白名单将来手误，序列化器也绝不把内部列写进 extra。"""
    row = _make_rich_row()
    for k in ("embedding", "similarity", "rank", "created_at"):
        assert k not in flat_extra_keys(row)


def test_flat_extra_keys_suppresses_retail_only_keys():
    """零售专有键不是食品原料属性，flat_extra_keys 不应为其产出（hasattr 天然排除）。"""
    row = _make_rich_row()
    for k in ("product_name", "brand", "price", "sku", "barcode"):
        assert k not in flat_extra_keys(row)


# ─────────────────────────────────────────────────────────────────────────────
# 断言 2b：LIVE 出口 —— filter_extra_fields / fuse() 的零泄漏 + 列表兜底（Defect 1 & 2）
# ─────────────────────────────────────────────────────────────────────────────
# 背景：上面的断言 2 守的是 flat_extra_keys（详情侧序列化器），但搜索 extra 的
# LIVE 出口是 hybrid_search.filter_extra_fields（fuse() BM25/向量两路共用）。
# 白名单模块的 import-time assert 只挡 embedding/similarity/rank/created_at 这
# 4 个已知内部列；对**未来新增**的内部列（不在 _FORBIDDEN 元组里），assert 不会
# 报错，只有 filter_extra_fields 的"默认拒绝"白名单能在运行时真正挡住。本组测试
# 直接打这条 LIVE 路径，让安全网测的是真正在跑的代码。

# 一个假设的"未来内部列"：不在白名单，也不在 whitelist 的 _FORBIDDEN 元组里，
# 用以证明 fuse() 靠"默认拒绝"（而非仅靠 4 元组 assert）挡住任意新内部列。
_HYPOTHETICAL_FUTURE_INTERNAL = "internal_debug_vector_v2"
_KNOWN_INTERNAL = ("embedding", "similarity", "rank", "created_at")


def _fake_search_row_with_internal_cols() -> dict:
    """构造一条带全部已知内部列 + 假设未来内部列的召回行（fuse() 吃的是纯 dict）。"""
    return {
        "id": 173,
        "name_cn": "茯苓",
        "category": "中药材",
        "effects": ["健脾", "利水"],
        "interactions": None,       # 列表型 concept，DB 为 null → 应兜底成 []
        "contraindications": None,  # 列表型 concept，null → []
        "approved_regions": None,   # 列表型 concept，null → []
        "safe_dose_min": 3.0,       # 标量，应原样保留
        # ── 内部列：一律不得进 extra ──
        "embedding": [0.1] * 4,
        "similarity": 0.87,
        "rank": 0.0234,
        "created_at": "2026-11-22T03:24:33+00:00",
        _HYPOTHETICAL_FUTURE_INTERNAL: [0.5, 0.6],
    }


def test_filter_extra_fields_never_leaks_internal_columns():
    """LIVE helper：已知 4 内部列 + 假设未来内部列均被默认拒绝白名单挡在 extra 外。"""
    row = _fake_search_row_with_internal_cols()
    extra = filter_extra_fields(row)
    for k in (*_KNOWN_INTERNAL, _HYPOTHETICAL_FUTURE_INTERNAL):
        assert k not in extra, (
            f"LIVE 出口 filter_extra_fields 把内部列 {k!r} 泄漏进 extra —— "
            "默认拒绝白名单失效。"
        )
    # 展示列仍在
    assert extra["id"] == 173 and extra["name_cn"] == "茯苓"


def test_fuse_extra_never_leaks_internal_columns_both_branches():
    """端到端打 fuse()：BM25 路与向量路产出的 extra 均不含任何内部列。

    这是断言 2（守 flat_extra_keys 死路径）的 LIVE 对应物：未来新增内部列即便
    不在 whitelist 的 _FORBIDDEN 元组里（assert 不报错），fuse() 也绝不泄漏。

    同一条行同时放进 bm25_results 与 vector_results：一次 fuse() 里两条 extra
    构造分支都会执行（并让 final_score 跨过 MIN_FUSED_SCORE 地板，不被诚实空态
    过滤掉），任一分支泄漏内部列都会被这里抓到。
    """
    row = _fake_search_row_with_internal_cols()
    internal = (*_KNOWN_INTERNAL, _HYPOTHETICAL_FUTURE_INTERNAL)
    fused = RRFFusion().fuse(
        bm25_results=[dict(row)],
        vector_results=[dict(row)],
        query="茯苓",
    )
    assert len(fused) == 1, "行应跨过分数地板出现在结果里（否则测的是空态）"
    extra = fused[0]["extra"]
    leaked = [k for k in internal if k in extra]
    assert not leaked, (
        f"fuse() 把内部列泄漏进 extra：{leaked} —— 内部列零泄漏红线被击穿。"
    )


def test_fuse_coerces_null_list_concepts_to_empty_arrays():
    """Defect 1：搜索 extra 的列表型 concept 在 DB 为 null 时必须兜底成 []，绝不漏 null。

    与详情侧 detail_dict（LIST_COERCED_CONCEPTS 做 None→[]）对齐：前端列表卡
    `x.interactions.length` / `.map()` 在 null 上会 TypeError 崩溃，在 [] 上正常。
    行同时进两路，BM25 与向量两条 extra 构造分支都被覆盖。
    """
    row = _fake_search_row_with_internal_cols()
    assert row["interactions"] is None  # 前置：样本确实是 null
    extra = RRFFusion().fuse(
        bm25_results=[dict(row)],
        vector_results=[dict(row)],
        query="茯苓",
    )[0]["extra"]
    assert extra["interactions"] == [], "interactions 未兜底成 []"
    assert extra["contraindications"] == [], "contraindications 未兜底成 []"
    assert extra["approved_regions"] == [], "approved_regions 未兜底成 []"
    # 标量语义不变：safe_dose_min 有值原样保留（非列表型，不做兜底）
    assert extra["safe_dose_min"] == 3.0


def test_fuse_extra_keys_still_subset_of_allowlist():
    """回归确认：列表兜底改动没有扩大 extra 的键集 —— 仍 ⊆ 白名单。"""
    row = _fake_search_row_with_internal_cols()
    fused = RRFFusion().fuse(
        bm25_results=[dict(row)], vector_results=[dict(row)]
    )
    assert len(fused) == 1
    assert set(fused[0]["extra"]) <= FOOD_MATERIAL_EXTRA_ALLOWLIST


# ─────────────────────────────────────────────────────────────────────────────
# 断言 3：detail 形态逐字节不回归（重构前后一致）
# ─────────────────────────────────────────────────────────────────────────────
def test_detail_dict_matches_pre_refactor_baseline_rich():
    """富行：detail_dict 输出与重构前 to_dict 基线逐字节一致（含键序）。"""
    row = _make_rich_row()
    got = detail_dict(row)
    # 键序一致（dict 比较不看序，这里显式比 list(keys) 锁死键序）
    assert list(got.keys()) == list(BASELINE_DETAIL["rich"].keys())
    # 嵌套分组键序也锁死
    assert list(got["safety"].keys()) == list(BASELINE_DETAIL["rich"]["safety"].keys())
    assert list(got["regulatory"].keys()) == list(
        BASELINE_DETAIL["rich"]["regulatory"].keys()
    )
    # 值完全一致；用 JSON 串比对，顺带确认可序列化（对外响应成立）
    assert _json(got) == _json(BASELINE_DETAIL["rich"])


def test_detail_dict_matches_pre_refactor_baseline_null():
    """全空行：null→[] / null 标量保留的兜底路径与重构前基线逐字节一致。"""
    row = _make_null_row()
    got = detail_dict(row)
    assert list(got.keys()) == list(BASELINE_DETAIL["null"].keys())
    assert _json(got) == _json(BASELINE_DETAIL["null"])
    # 显式确认兜底语义
    assert got["safety"]["contraindications"] == []  # None → []
    assert got["safety"]["interactions"] == []
    assert got["regulatory"]["approved_regions"] == []
    assert got["safety"]["safe_dose_min"] is None  # 标量 None 保留
    assert got["regulatory"]["status"] is None
    assert got["aliases"] == [] and got["suppliers"] == {}


def test_to_dict_delegates_to_detail_dict():
    """FoodMaterial.to_dict 现在委托 detail_dict，二者对同一行输出完全相同。"""
    for row in (_make_rich_row(), _make_null_row()):
        assert row.to_dict() == detail_dict(row)
        assert _json(row.to_dict()) == _json(detail_dict(row))


def _json(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, sort_keys=False)


# ─────────────────────────────────────────────────────────────────────────────
# ADDITIVE：parse_active_ingredient_citations 解析器（纯函数）聚焦单测
# ─────────────────────────────────────────────────────────────────────────────
def test_parse_citations_single_pmid():
    """单 PMID：抽取括号前 name + 字面 PMID；raw 原样保留。"""
    got = parse_active_ingredient_citations(["Gly-Pro-Hyp（三肽）[PMID 29949889]"])
    assert got == [
        {"name": "Gly-Pro-Hyp（三肽）", "pmids": [29949889], "raw": "Gly-Pro-Hyp（三肽）[PMID 29949889]"}
    ]


def test_parse_citations_multi_pmid_semicolon():
    """多 PMID（分号分隔）：按出现顺序逐个抽 int，不丢不重。"""
    got = parse_active_ingredient_citations(
        ["Pro-Hyp（脯氨酸-羟脯氨酸二肽）[PMID 36916504; 26840887]"]
    )
    assert got[0]["name"] == "Pro-Hyp（脯氨酸-羟脯氨酸二肽）"
    assert got[0]["pmids"] == [36916504, 26840887]
    assert got[0]["raw"].endswith("[PMID 36916504; 26840887]")


def test_parse_citations_no_pmid_gives_empty():
    """无 PMID（引用待补）：name = 整条字符串，pmids 为 []，绝不伪造。"""
    got = parse_active_ingredient_citations(
        ["ACE 抑制醇溶蛋白衍生肽（体外 LC-MS/MS 定量；引用待补）"]
    )
    assert got[0]["pmids"] == []
    assert got[0]["raw"] == "ACE 抑制醇溶蛋白衍生肽（体外 LC-MS/MS 定量；引用待补）"


def test_parse_citations_none_and_empty_input():
    """None / 空数组 → 返回 []（detail_dict 据此对 null 行给出 []）。"""
    assert parse_active_ingredient_citations(None) == []
    assert parse_active_ingredient_citations([]) == []


def test_detail_legacy_active_ingredients_array_unchanged():
    """非破坏确认：ADDITIVE 字段加进来后，遗留 active_ingredients 数组逐字节不变。"""
    row = _make_rich_row()
    got = detail_dict(row)
    # 遗留数组仍就是原样（本样本为无 PMID 的普通字符串数组）
    assert got["active_ingredients"] == ["茯苓多糖", "茯苓酸"]
    assert got["active_ingredients"] == BASELINE_DETAIL["rich"]["active_ingredients"]
    # 新增的兄弟字段确实存在且是结构化列表
    assert isinstance(got["active_ingredient_citations"], list)
    assert len(got["active_ingredient_citations"]) == len(got["active_ingredients"])


# ─────────────────────────────────────────────────────────────────────────────
# 融合分数地板：只拦「纯向量弱命中」，不拦 BM25 命中
# ─────────────────────────────────────────────────────────────────────────────
def _row(material_id: int, name: str) -> dict:
    return {"id": material_id, "name_cn": name, "category": "普通食品"}


def test_fuse_keeps_bm25_only_hits_above_nothing():
    """BM25 单独命中必须出现在结果里。

    回归：``MIN_FUSED_SCORE``=0.008 是按「BM25+向量双路都命中」标定的
    （0.4/61 + 0.3/61 ≈ 0.0115），而仅 BM25 命中的上限是 0.4/61 ≈ 0.0066。
    旧实现统一按 0.008 过滤 → 向量路没召回同一条时整批 BM25 命中被静默滤光。
    实测后果：11 个食源多肽产品行在默认权重下全部搜不到，仅 BM25 权重时全部可搜到。
    """
    bm25_only = RRFFusion(bm25_weight=0.4, vector_weight=0.3, rule_weight=0.3).fuse(
        bm25_results=[_row(177, "牡蛎肽粉")],
        vector_results=[],
        query="牡蛎肽粉",
    )
    assert [r["id"] for r in bm25_only] == [177], (
        "BM25 单独命中被分数地板滤掉了 —— 「搜产品全名搜不到」的静默空结果回来了"
    )
    # 顺带钉住标定前提：这条的融合分确实低于地板，所以能通过全靠「有 BM25 贡献」豁免
    assert bm25_only[0]["score"] < MIN_FUSED_SCORE, (
        "分数不再低于地板，说明权重/常数改过了，本测试的前提需重新核对"
    )


def test_fuse_still_drops_weak_vector_only_hits():
    """诚实空态不能退化：没有 BM25 贡献的弱向量命中仍须被地板拦住。

    乱码/无意义词产不出 tsquery，只会有一条弱向量命中（≈0.3/61≈0.0049）。
    """
    weak = RRFFusion(bm25_weight=0.4, vector_weight=0.3, rule_weight=0.3).fuse(
        bm25_results=[],
        vector_results=[{**_row(999, "无关项"), "similarity": 0.42}],
        query="qwrtplk",
    )
    assert weak == [], "弱向量命中未被地板拦住 —— 诚实空态（乱码返回空）被击穿"


def test_fuse_drops_vector_only_but_keeps_same_row_with_bm25():
    """同一条行：有 BM25 贡献 → 留下；没有 → 若分数低于地板则丢弃。"""
    fusion = RRFFusion(bm25_weight=0.4, vector_weight=0.3, rule_weight=0.3)
    row = {**_row(177, "牡蛎肽粉"), "similarity": 0.5}

    with_bm25 = fusion.fuse(bm25_results=[dict(row)], vector_results=[dict(row)], query="牡蛎肽粉")
    assert [r["id"] for r in with_bm25] == [177]

    vector_only = fusion.fuse(bm25_results=[], vector_results=[dict(row)], query="牡蛎肽粉")
    assert vector_only == [], "纯向量路不应绕过地板"


def test_fused_bm25_rank_score_is_weight_limited():
    """把地板标定的数学前提写死，避免有人调权重后本修复静默失效。"""
    worst_bm25_only = 0.4 * (1.0 / (K_RRF + 1))
    assert worst_bm25_only < MIN_FUSED_SCORE
    both_paths = 0.4 * (1.0 / (K_RRF + 1)) + 0.3 * (1.0 / (K_RRF + 1))
    assert both_paths > MIN_FUSED_SCORE
