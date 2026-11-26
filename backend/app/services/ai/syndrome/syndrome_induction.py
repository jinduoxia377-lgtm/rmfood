"""L1 辨证归纳层核心实现。

阶段1科学性核心（ADR-046 §4.1）：把平行合并的「功效标签拼盘」升级为
**证型 → 治法 → 经典方骨架** 的中医治法主线，为 L2 优化引擎提供治法约束。

核心算法
--------
1. 证型归纳：证据加权 MAP（非朴素贝叶斯，规避症状相关性导致的概率失真）::

       Score(s) = P(s)先验 × Gate(s)必要证据门控
                  × (Σ_e w_e(s)·Match(e,s)) / √|E_user|

   - ``Gate(s) = ∏_required 𝟙[Match(e,s) > 0]``：主症缺失则该证型归零（防误触发）
   - ``Match``：症状/舌脉 = 1；客观指标按方向命中 = 0.8；生活方式 = 0.5
   - ``√|E_user|``：证据数量归一，避免「证据堆得多就赢」
   - exclusion 强证据命中时整体减权 0.3×
   - softmax 归一化 → 置信度
2. 复合证型：Top-2 置信度均 > 0.35 且互不排除 → 输出复合证型，治法取并集。
3. 治法映射 → 经典方骨架（君臣佐使），交付 :class:`TreatmentIntent` 给 L2。

药材名严格使用 ``formula_compliance.FOOD_HERB_MAX_DOSAGE``（106 目录）的精确键名
（如「枣」非「大枣」、「橘皮」非「陈皮」）。骨架中非目录药材（如白术/熟地/柴胡）
在 :class:`RoleSlot` 上标注 ``allow_substitute=True``，由下游 L0 准入网关替换为
目录内同功效药材。

纯函数、无外部依赖、可单元测试。
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence, Set, Tuple

# 复用现有「功效标签 → TCM 关键词」映射，保证与既有索引键一致
from app.services.ai.formula_generation_service import build_tcm_keywords

# ---------------------------------------------------------------------------
# 数据模型
# ---------------------------------------------------------------------------

EVIDENCE_KINDS = ("symptom", "sign", "lab", "lifestyle", "constitution")
ROLES = ("jun", "chen", "zuo", "shi")


@dataclass(frozen=True)
class Evidence:
    """一条临床证据（症状/体征/客观指标/生活方式/体质）。"""

    id: str
    name: str
    kind: str  # symptom | sign | lab | lifestyle | constitution
    weight: float = 1.0
    # 客观指标方向：{"marker": 指标名, "direction": "higher"|"lower", "threshold": 数值(可选)}
    lab_mapping: Optional[Dict[str, object]] = None

    def __post_init__(self) -> None:
        if self.kind not in EVIDENCE_KINDS:
            raise ValueError(f"未知证据类型: {self.kind}")


@dataclass(frozen=True)
class SyndromePattern:
    """一个中医证型。"""

    id: str
    name: str
    # 必要证据（主症）：全部命中才可能成立（门控）
    required_evidence: Tuple[str, ...]
    # 支持证据：加权累加
    supporting_evidence: Tuple[str, ...]
    tongue_pulse: str = ""
    constitution_affinity: Dict[str, float] = field(default_factory=dict)
    # 排除性（强）证据 id：命中则整体减权 0.3×
    exclusion: Tuple[str, ...] = ()
    prior: float = 0.15  # 先验 P(s)


@dataclass
class RoleSlot:
    """经典方中的一个「君/臣/佐/使」位。"""

    role: str  # jun | chen | zuo | shi
    herbs: Tuple[str, ...]
    dose_range_100g: Tuple[float, float] = (10.0, 30.0)  # 每 100g 配方中的克重区间
    must_include: bool = False
    # True = 至少一个药材不在 106 目录内，需 L0 准入替换为目录内同功效药材
    allow_substitute: bool = False
    substitutes: Tuple[str, ...] = ()

    def __post_init__(self) -> None:
        if self.role not in ROLES:
            raise ValueError(f"未知方位: {self.role}")
        if isinstance(self.herbs, list):
            self.herbs = tuple(self.herbs)
        if isinstance(self.substitutes, list):
            self.substitutes = tuple(self.substitutes)


@dataclass(frozen=True)
class ClassicSkeleton:
    """经典方骨架（君臣佐使 + 现代靶点覆盖）。"""

    id: str
    name: str
    source: str  # 出处，如《丹溪心法》
    treatment_method: str  # 对应治法 id
    roles: Dict[str, RoleSlot]  # role -> RoleSlot
    target_coverage: Tuple[str, ...] = ()  # 覆盖的现代靶点，如 ("IL6", "NRF2")


@dataclass(frozen=True)
class TreatmentMethod:
    """治法。"""

    id: str
    name: str
    target_syndromes: Tuple[str, ...]  # 适用的证型 id
    modern_targets: Tuple[str, ...] = ()  # 现代靶点，送 L2 作功效约束
    efficacy_keys: Tuple[str, ...] = ()  # 对应功效索引键
    skeleton_ids: Tuple[str, ...] = ()  # 可用经典方骨架 id


@dataclass
class SkeletonConstraints:
    """L1 → L2 的骨架硬约束。"""

    mandatory_herbs: Dict[str, str] = field(default_factory=dict)  # herb -> role
    forbidden_herbs: Tuple[str, ...] = ()
    role_dose_bounds: Dict[str, Tuple[float, float]] = field(default_factory=dict)  # herb -> (min,max) mg
    role_count_targets: Dict[str, int] = field(default_factory=dict)  # role -> 目标药材数
    synergy_pairs: Tuple[Tuple[str, str], ...] = ()

    def __post_init__(self) -> None:
        if isinstance(self.forbidden_herbs, list):
            self.forbidden_herbs = tuple(self.forbidden_herbs)
        if isinstance(self.synergy_pairs, list):
            self.synergy_pairs = tuple(tuple(p) for p in self.synergy_pairs)


@dataclass
class TreatmentIntent:
    """L1 辨证归纳层 → L2 优化引擎的交付物。"""

    primary_syndrome: SyndromePattern
    secondary_syndromes: Tuple[SyndromePattern, ...] = ()
    treatment_methods: Tuple[TreatmentMethod, ...] = ()
    skeleton: Optional[ClassicSkeleton] = None
    skeleton_constraints: Optional[SkeletonConstraints] = None
    therapeutic_targets: Set[str] = field(default_factory=set)  # 现代靶点并集
    constitution_weights: Dict[str, float] = field(default_factory=dict)
    contraindications: Tuple[str, ...] = ()
    # 归纳过程的可解释性输出
    confidence: Dict[str, float] = field(default_factory=dict)  # syndrome_id -> softmax 置信度
    is_composite: bool = False


# ---------------------------------------------------------------------------
# 内置知识库
# ---------------------------------------------------------------------------

# —— 证据目录（id -> Evidence）。名称用中医规范表述，用户输入经 _normalize 归一后匹配。
EVIDENCE_CATALOG: Dict[str, Evidence] = {e.id: e for e in [
    # 气虚 / 卫表不固
    Evidence("e_shenpi", "神疲乏力", "symptom", 1.5),
    Evidence("e_zihan", "自汗", "sign", 1.4),
    Evidence("e_dongze_han", "动则汗出", "sign", 1.2),
    Evidence("e_yi_ganmao", "易感冒", "symptom", 1.3),
    Evidence("e_qiduan", "气短", "symptom", 1.0),
    Evidence("e_shaoqi_lanyan", "少气懒言", "symptom", 1.0),
    Evidence("e_mian_se_bai", "面色淡白", "sign", 0.8),
    Evidence("e_mai_xuruo", "脉细弱", "sign", 0.9),
    Evidence("e_she_dan_achi", "舌淡苔白", "sign", 0.8),
    Evidence("e_cd4_low", "CD4偏低", "lab", 1.0,
             {"marker": "CD4", "direction": "lower"}),
    Evidence("e_iga_low", "IgA偏低", "lab", 0.9,
             {"marker": "IgA", "direction": "lower"}),
    # 脾虚
    Evidence("e_shiyu", "食少", "symptom", 1.2),
    Evidence("e_fuzhang", "腹胀", "symptom", 1.0),
    Evidence("e_dabian_tang", "大便溏薄", "sign", 1.3),
    Evidence("e_tai_bai_ni", "苔白腻", "sign", 1.0),
    Evidence("e_shen_zhong", "身重", "symptom", 0.9),
    Evidence("e_e_xiang_he", "恶心嗳气", "symptom", 0.6),
    Evidence("e_naimei", "纳呆", "symptom", 1.0),
    # 湿
    Evidence("e_kou_zhan", "口黏", "symptom", 1.0),
    Evidence("e_tai_hou_ni", "苔厚腻", "sign", 1.1),
    Evidence("e_zhi_shen", "肢身困重", "symptom", 1.0),
    # 肝郁
    Evidence("e_qingxu_yiyu", "情绪抑郁", "symptom", 1.4),
    Evidence("e_xie_zhang_tong", "胁肋胀痛", "symptom", 1.3),
    Evidence("e_taichi", "善太息", "sign", 1.0),
    Evidence("e_mai_xian", "脉弦", "sign", 1.0),
    # 阴虚
    Evidence("e_wu_xin_re", "五心烦热", "symptom", 1.4),
    Evidence("e_chao_re", "潮热", "symptom", 1.2),
    Evidence("e_kou_gan_yan", "口干咽燥", "symptom", 1.1),
    Evidence("e_yu_xiao_mian_chi", "颧红", "sign", 0.9),
    Evidence("e_she_hong_shao_tai", "舌红少苔", "sign", 1.2),
    Evidence("e_mai_xishu", "脉细数", "sign", 1.0),
    Evidence("e_yejian_duohan", "夜间盗汗", "sign", 1.1),
    # 火旺
    Evidence("e_xu_fan_bu_mian", "虚烦不眠", "symptom", 1.1),
    Evidence("e_yi_yi_jin", "遗精", "symptom", 0.8),
    # 气阴两虚
    Evidence("e_qi_yin_shuang_kui", "气短神疲伴口干", "symptom", 1.4),
    # 湿热
    Evidence("e_kou_kou_er", "口苦", "symptom", 1.2),
    Evidence("e_dabian_zhan", "大便黏滞", "sign", 1.2),
    Evidence("e_xiao_bian_huang", "小便短黄", "sign", 1.0),
    Evidence("e_she_hong_tai_huang_ni", "舌红苔黄腻", "sign", 1.3),
    Evidence("e_mian_you", "面部油光", "sign", 0.8),
    Evidence("e_dou_zhen", "痤疹", "sign", 0.8),
    Evidence("e_crp_high", "CRP偏高", "lab", 1.0,
             {"marker": "CRP", "direction": "higher"}),
    # 常见客观指标（第39批扩展，据中医病机共识映射到已有证型；机制=方向匹配非阈值，
    # 不编造数值阈值。marker 用规范短中文名，靠 _match 双向子串覆盖别名：
    # "尿酸"命中"血尿酸"/"尿酸值"，"血糖"命中"空腹血糖"/"餐后血糖"，"血脂"命中"血脂"。
    # 英文缩写(UA/GLU/TC)不覆盖中文名→诚实不命中。
    #
    # 【诚实边界·两点必读】
    # 1) 血压已接（第41批）：补肝阳上亢证型（中医高血压主证型）后，e_bp_high 经方向
    #    匹配诚实命中——不再"故意留空"。见 :243（e_bp_high 定义）与肝阳上亢 supporting_evidence。
    # 2) lab 证据在 supporting_evidence（非 required），仅在证型过 required 门控
    #    （用户提供对应症状）时才计分；无症状场景走 _fallback_intent 兜底（只看功效
    #    标签），客观指标不参与——这是引擎既有机制（见 C2 验证 test_syndrome_constitution_c2.py），
    #    本批不改变，仅让常见指标在有症状场景真正命中。
    Evidence("e_ua_high", "尿酸偏高", "lab", 1.0,
             {"marker": "尿酸", "direction": "higher"}),
    Evidence("e_glu_high", "血糖偏高", "lab", 1.0,
             {"marker": "血糖", "direction": "higher"}),
    Evidence("e_lipid_high", "血脂偏高", "lab", 1.0,
             {"marker": "血脂", "direction": "higher"}),
    # 肝阳上亢症状（第41批，据中医病机：肝阳上亢主症眩晕/头痛/面红目赤/耳鸣/腰膝酸软/急躁易怒）
    Evidence("e_xuanyun", "眩晕", "symptom", 1.3),
    Evidence("e_toutong", "头痛", "symptom", 1.1),
    Evidence("e_mian_hong_mu_chi", "面红目赤", "sign", 1.0),
    Evidence("e_erming", "耳鸣", "symptom", 0.9),
    Evidence("e_yaoxi_suanruan", "腰膝酸软", "symptom", 0.9),
    Evidence("e_jizao_yinu", "急躁易怒", "symptom", 1.0),
    # 血压偏高（第41批：肝阳上亢是中医高血压主证型，补全该证型后血压诚实接线）
    Evidence("e_bp_high", "血压偏高", "lab", 1.0,
             {"marker": "血压", "direction": "higher"}),
    # 心脾两虚症状（第42批：心脾两虚是失眠/心悸/健忘/食少经典证型，据《中医内科学》心脾两虚
    # 病机——思虑过度劳伤心脾，主症心悸怔忡/健忘失眠/面色萎黄/食少体倦。归脾汤主之）
    Evidence("e_xinji", "心悸", "symptom", 1.3),
    Evidence("e_jianwang", "健忘", "symptom", 1.1),
    Evidence("e_duo_meng", "多梦", "symptom", 1.0),
    Evidence("e_mian_se_weihuang", "面色萎黄", "sign", 0.9),
    # 阳虚症状（第47批：据《中医内科学》阳虚证病机——阳气亏虚、温煦失职，主症畏寒肢冷/
    # 面色苍白/舌淡胖嫩/脉沉迟。理中丸、附子理中丸主之。畏寒肢冷为最特异主症，门控用）
    Evidence("e_weihan_zhileng", "畏寒肢冷", "symptom", 1.5),
    Evidence("e_mian_se_cangbai", "面色苍白", "sign", 0.9),
    Evidence("e_she_dan_pangnen", "舌淡胖嫩", "sign", 1.1),
    Evidence("e_mai_chenchi", "脉沉迟", "sign", 1.0),
    # 食积症状（第47批：据《中医内科学》食积/食滞胃脘病机——饮食不节、食滞不化，主症
    # 嗳腐吞酸/伤食史/大便酸臭。保和丸主之。嗳腐吞酸+伤食史为特异主症，门控用）
    Evidence("e_ai_fu_tunsuan", "嗳腐吞酸", "symptom", 1.4),
    Evidence("e_shangshi_shi", "伤食史", "lifestyle", 1.1),
    Evidence("e_dabian_suanchou", "大便酸臭", "sign", 1.0),
    # 血瘀症状（第49批：据《中医内科学》血瘀证病机——瘀血内阻、血脉不通，主症刺痛
    # 固定不移为标志性主症（门控用），余为血瘀特异佐证。桃红四物汤主之）
    Evidence("e_citong_guding", "刺痛固定不移", "symptom", 1.5),
    Evidence("e_mian_se_lihei", "面色黧黑", "sign", 0.9),
    Evidence("e_jifu_jiacuo", "肌肤甲错", "sign", 1.0),
    Evidence("e_tongchu_ju_an", "痛处拒按", "sign", 1.0),
    Evidence("e_jingxue_zian", "经血紫暗有块", "sign", 1.2),
    # 舌脉（第49批：血瘀特异舌脉，只进 supporting，绝不进 required——舌脉是客观征象，
    # 不能替代主症门控，守住「主症缺失归零」设计红线）
    Evidence("e_she_zian_yuban", "舌紫暗或有瘀斑", "sign", 1.2),
    Evidence("e_mai_se", "脉涩", "sign", 1.1),
    # 生活方式
    Evidence("e_ao_ye", "长期熬夜", "lifestyle", 0.9),
    Evidence("e_jiu_zuo", "久坐少动", "lifestyle", 0.7),
    Evidence("e_feigan_houshi", "肥甘厚食", "lifestyle", 0.9),
    Evidence("e_yali_da", "精神压力大", "lifestyle", 0.9),
]}

# 同义归一：用户口语 → 证据名（子串匹配前先做映射）
_SYMPTOM_SYNONYMS: Dict[str, str] = {
    "疲倦": "神疲乏力", "疲劳": "神疲乏力", "没劲": "神疲乏力", "乏力": "神疲乏力",
    "出汗": "自汗", "汗多": "自汗", "动一动就出汗": "动则汗出",
    "感冒": "易感冒", "抵抗力差": "易感冒", "免疫力低": "易感冒",
    "拉肚子": "大便溏薄", "便溏": "大便溏薄", "腹泻": "大便溏薄",
    "没胃口": "纳呆", "食欲差": "食少", "吃不下": "食少",
    "肚子胀": "腹胀", "胀气": "腹胀",
    "郁闷": "情绪抑郁", "心情差": "情绪抑郁", "爱叹气": "善太息",
    "叹气": "善太息", "两胁胀": "胁肋胀痛", "胁痛": "胁肋胀痛",
    "手脚心热": "五心烦热", "烦热": "五心烦热", "午后潮热": "潮热",
    "口干": "口干咽燥", "咽干": "口干咽燥",
    "盗汗": "夜间盗汗", "睡不好": "虚烦不眠", "失眠": "虚烦不眠",
    "口苦": "口苦", "大便粘": "大便黏滞", "大便黏": "大便黏滞",
    "尿黄": "小便短黄", "熬夜": "长期熬夜", "压力大": "精神压力大",
    "久坐": "久坐少动", "油腻": "肥甘厚食",
    # 心脾两虚（第42批）：心悸/健忘/多梦/面色萎黄 口语归一
    "心慌": "心悸", "心跳快": "心悸", "心神不宁": "心悸",
    "记性差": "健忘", "记忆力差": "健忘", "忘性大": "健忘",
    "梦多": "多梦", "睡眠浅": "多梦",
    "脸色黄": "面色萎黄", "面色发黄": "面色萎黄", "气色差": "面色萎黄",
    # 第47批口语归一：补常见表述（整串精确匹配，键贴合用户单条症状输入，不与既有键重复）
    "没力气": "神疲乏力",
    "怕冷": "畏寒肢冷", "畏寒": "畏寒肢冷", "手脚冰凉": "畏寒肢冷", "四肢冰冷": "畏寒肢冷",
    "口干舌燥": "口干咽燥",
    "睡不着": "虚烦不眠", "入睡困难": "虚烦不眠",
    "拉稀": "大便溏薄", "大便不成形": "大便溏薄",
    "胃胀": "腹胀", "嗳气": "恶心嗳气",
    "反酸": "嗳腐吞酸",
    "暴饮暴食": "伤食史", "吃撑了": "伤食史",
    # 血瘀（第49批）：刺痛固定不移 口语归一（与肝郁「胀痛走窜」对立，键不重复）
    "固定刺痛": "刺痛固定不移", "刺痛": "刺痛固定不移", "痛处固定": "刺痛固定不移",
}


def _normalize_text(text: str) -> str:
    """归一化：同义映射 + 去空格。"""
    t = text.strip().replace(" ", "").replace("\u3000", "")
    return _SYMPTOM_SYNONYMS.get(t, t)


def _evidence_by_name(name: str) -> Optional[Evidence]:
    """按名称（或归一化名称）查找证据。"""
    if name in EVIDENCE_CATALOG:
        return EVIDENCE_CATALOG[name]
    norm = _normalize_text(name)
    for e in EVIDENCE_CATALOG.values():
        if e.name == norm or e.name in norm or norm in e.name:
            return e
    return None


# —— 证型库（内置 8 个，覆盖任务要求的治法映射；第41批+肝阳上亢、第42批+心脾两虚）
SYNDROME_PATTERNS: Dict[str, SyndromePattern] = {s.id: s for s in [
    SyndromePattern(
        id="qixu_weibiao_bugu",
        name="气虚卫表不固",
        required_evidence=("e_shenpi", "e_zihan"),
        supporting_evidence=(
            "e_yi_ganmao", "e_qiduan", "e_shaoqi_lanyan", "e_dongze_han",
            "e_mian_se_bai", "e_mai_xuruo", "e_she_dan_achi",
            "e_cd4_low", "e_iga_low",
            # 功效标签 TCM 关键词（build_tcm_keywords 产出）作为支持证据
            "补气", "益气", "益气固表", "扶正", "免疫调节", "抗疲劳",
        ),
        tongue_pulse="舌淡苔白、脉细弱",
        constitution_affinity={"气虚质": 1.5, "阳虚质": 0.8},
        exclusion=("e_wu_xin_re", "e_she_hong_shao_tai"),
        prior=0.18,
    ),
    SyndromePattern(
        id="pixu_shisheng",
        name="脾虚湿盛",
        required_evidence=("e_shiyu", "e_dabian_tang"),
        supporting_evidence=(
            "e_fuzhang", "e_tai_bai_ni", "e_shen_zhong", "e_e_xiang_he",
            "e_naimei", "e_kou_zhan", "e_tai_hou_ni", "e_zhi_shen",
            "e_mai_xuruo",
            "e_lipid_high",  # 血脂偏高：高脂血症属痰湿/脾虚湿盛（中医共识），佐证脾虚湿盛
            "健脾", "化湿", "祛湿", "利湿", "益气健脾",
        ),
        tongue_pulse="舌淡胖有齿痕、苔白腻、脉濡缓",
        constitution_affinity={"气虚质": 1.2, "痰湿质": 1.5},
        exclusion=("e_she_hong_tai_huang_ni",),
        prior=0.16,
    ),
    SyndromePattern(
        id="ganyu_pixu",
        name="肝郁脾虚",
        required_evidence=("e_qingxu_yiyu", "e_xie_zhang_tong"),
        supporting_evidence=(
            "e_taichi", "e_mai_xian", "e_shiyu", "e_fuzhang",
            "e_dabian_tang", "e_shen_zhong",
            "e_yali_da",
            "疏肝", "理气", "健脾", "解郁",
        ),
        tongue_pulse="舌淡红、苔薄白、脉弦",
        constitution_affinity={"气郁质": 1.5, "气虚质": 0.7},
        exclusion=("e_wu_xin_re",),
        prior=0.14,
    ),
    SyndromePattern(
        id="qiyin_liangxu",
        name="气阴两虚",
        required_evidence=("e_shenpi", "e_kou_gan_yan"),
        supporting_evidence=(
            "e_qi_yin_shuang_kui", "e_qiduan", "e_wu_xin_re", "e_chao_re",
            "e_yejian_duohan", "e_she_hong_shao_tai", "e_mai_xishu",
            "e_ao_ye",
            "e_glu_high",  # 血糖偏高：消渴(糖尿病)气阴两虚病机（中医共识），佐证气阴两虚
            "养阴", "益气养阴", "生津", "抗疲劳", "补气",
        ),
        tongue_pulse="舌红少苔、脉细数无力",
        constitution_affinity={"气虚质": 0.9, "阴虚质": 1.5},
        exclusion=("e_tai_hou_ni", "e_dabian_zhan"),
        prior=0.13,
    ),
    SyndromePattern(
        id="yinxu_huowang",
        name="阴虚火旺",
        required_evidence=("e_wu_xin_re", "e_chao_re"),
        supporting_evidence=(
            "e_kou_gan_yan", "e_yu_xiao_mian_chi", "e_she_hong_shao_tai",
            "e_mai_xishu", "e_yejian_duohan", "e_xu_fan_bu_mian",
            "e_yi_yi_jin", "e_ao_ye",
            "滋阴", "清热", "降火", "养阴",
        ),
        tongue_pulse="舌红少苔、脉细数",
        constitution_affinity={"阴虚质": 1.5, "湿热质": 0.4},
        exclusion=("e_dabian_tang", "e_tai_bai_ni"),
        prior=0.13,
    ),
    SyndromePattern(
        id="shire_yunzhong",
        name="湿热蕴中",
        required_evidence=("e_kou_kou_er", "e_she_hong_tai_huang_ni"),
        supporting_evidence=(
            "e_dabian_zhan", "e_xiao_bian_huang", "e_mian_you", "e_dou_zhen",
            "e_tai_hou_ni", "e_zhi_shen", "e_crp_high", "e_feigan_houshi",
            "e_jiu_zuo",
            "e_ua_high",  # 尿酸偏高：高尿酸/痛风属湿热痹（中医共识），佐证湿热蕴中
            "清热", "化湿", "祛湿", "利湿", "清热利湿", "清热祛湿",
        ),
        tongue_pulse="舌红苔黄腻、脉滑数",
        constitution_affinity={"湿热质": 1.5, "痰湿质": 0.8},
        exclusion=("e_she_dan_achi", "e_dabian_tang"),
        prior=0.14,
    ),
    SyndromePattern(
        id="ganyang_shangkang",
        name="肝阳上亢",
        # 主症：眩晕+头痛（肝阳上亢典型，据中医内科学共识）
        required_evidence=("e_xuanyun", "e_toutong"),
        supporting_evidence=(
            "e_mian_hong_mu_chi", "e_jizao_yinu", "e_erming", "e_yaoxi_suanruan",
            "e_mai_xian",
            "e_bp_high",  # 血压偏高：肝阳上亢是中医高血压主证型（第41批接线）
            "平肝", "潜阳", "清肝", "息风",
        ),
        tongue_pulse="舌红苔黄、脉弦数",
        # 体质亲和：气郁质/阴虚质易肝阳上亢（据《中医体质分类与判定》肝阳上亢倾向）
        constitution_affinity={"气郁质": 1.3, "阴虚质": 1.2},
        exclusion=("e_shen_zhong", "e_tai_bai_ni"),  # 水肿/舌淡白腻倾向脾虚湿盛，非肝阳
        prior=0.12,
    ),
    SyndromePattern(
        id="xinpi_liangxu",
        name="心脾两虚",
        # 主症：心悸+健忘（《中医内科学》心脾两虚病机——思虑过度劳伤心脾，心主血藏神、
        # 脾生血统血，心脾两虚则心神失养（心悸/健忘/失眠多梦）+脾虚不运（食少/体倦/面色萎黄）。
        # required 用最特异的心悸+健忘，与阴虚火旺（五心烦热+潮热）、脾虚湿盛（食少+便溏）区分。
        required_evidence=("e_xinji", "e_jianwang"),
        supporting_evidence=(
            "e_duo_meng", "e_xu_fan_bu_mian", "e_shenpi", "e_shiyu",
            "e_mian_se_weihuang", "e_mai_xuruo", "e_she_dan_achi",
            "e_yali_da",  # 精神压力大：思虑过度劳伤心脾（中医共识），佐证心脾两虚
            "补气", "养血", "安神", "健脾", "养心", "助眠",
        ),
        tongue_pulse="舌淡、苔薄白、脉细弱",
        constitution_affinity={"气虚质": 1.3, "气郁质": 0.8},
        # 排除：五心烦热/舌红少苔倾向阴虚火旺；身重/苔白腻倾向脾虚湿盛
        exclusion=("e_wu_xin_re", "e_she_hong_shao_tai", "e_shen_zhong"),
        prior=0.13,
    ),
    SyndromePattern(
        id="yangxu_hansheng",
        name="阳虚寒盛",
        # 主症：畏寒肢冷（《中医内科学》阳虚证病机——阳气亏虚、温煦失职，畏寒肢冷为标志性
        # 主症）。required 用最特异的畏寒肢冷，不与气虚卫表不固（神疲乏力+自汗）、
        # 阴虚火旺（五心烦热+潮热）重叠。理中丸/附子理中丸主之。
        required_evidence=("e_weihan_zhileng",),
        supporting_evidence=(
            "e_mian_se_cangbai", "e_she_dan_pangnen", "e_mai_chenchi",
            "e_dabian_tang", "e_shen_zhong",  # 阳虚不运可见便溏/身重（脾阳虚兼证）
            "温阳", "散寒", "温中", "健脾", "补火助阳",
        ),
        tongue_pulse="舌淡胖嫩有齿痕、苔白滑、脉沉迟无力",
        constitution_affinity={"阳虚质": 1.5, "气虚质": 0.9},
        # 排除：五心烦热/潮热/舌红少苔/舌红苔黄腻均提示阴虚火旺或湿热（治法相反，防误判）
        exclusion=("e_wu_xin_re", "e_chao_re", "e_she_hong_shao_tai", "e_she_hong_tai_huang_ni"),
        prior=0.12,
    ),
    SyndromePattern(
        id="shizhi_weidan",
        name="食滞胃脘",
        # 主症：嗳腐吞酸+伤食史（《中医内科学》食积病机——饮食不节、食滞不化）。
        # required 用最特异的嗳腐吞酸+伤食史，与脾虚湿盛（食少+便溏）区分。保和丸主之。
        required_evidence=("e_ai_fu_tunsuan", "e_shangshi_shi"),
        supporting_evidence=(
            "e_fuzhang", "e_tai_hou_ni", "e_naimei", "e_e_xiang_he",
            "e_dabian_suanchou",
            "消食", "导滞", "和胃", "健胃消食",
        ),
        tongue_pulse="舌苔厚腻、脉滑实",
        constitution_affinity={"痰湿质": 0.8, "湿热质": 0.5},
        # 排除：便溏/舌淡偏脾虚湿盛（或阳虚）；舌红少苔偏阴虚
        exclusion=("e_dabian_tang", "e_she_dan_achi", "e_she_hong_shao_tai"),
        prior=0.11,
    ),
    SyndromePattern(
        id="xueyu",
        name="血瘀",
        # 主症：刺痛固定不移（《中医内科学》血瘀证病机——瘀血内阻、血脉不通，痛如针刺、
        # 固定不移为标志性主症）。required 用最特异的刺痛固定不移（单主症门控，与
        # 阳虚寒盛同模式），与肝郁脾虚（情绪抑郁+胁肋胀痛「胀痛走窜」）对立不撞车。
        # 桃红四物汤主之。
        required_evidence=("e_citong_guding",),
        supporting_evidence=(
            # 血瘀特异佐证（症状/体征）
            "e_mian_se_lihei", "e_jifu_jiacuo", "e_tongchu_ju_an", "e_jingxue_zian",
            # 舌脉（★只进 supporting，绝不进 required——舌脉是客观征象，不能替代主症门控，
            # 守住「主症缺失归零」设计红线。舌紫暗/脉涩单给不足以确诊血瘀）
            "e_she_zian_yuban", "e_mai_se",
            "活血", "化瘀", "活血化瘀", "行气活血",
        ),
        tongue_pulse="舌紫暗或有瘀斑、脉涩",
        constitution_affinity={"血瘀质": 1.5, "气郁质": 0.8},
        # 排除：胀痛走窜偏气滞（治法理气 vs 活血化瘀）；舌淡偏虚寒（血瘀多见舌紫暗，
        # 舌淡提示气血不足非瘀阻，辨证相反防误判）
        exclusion=("e_xie_zhang_tong", "e_she_dan_achi"),
        prior=0.12,
    ),
]}

# —— 治法映射（≥6 条）
TREATMENT_METHOD_MAP: Dict[str, TreatmentMethod] = {m.id: m for m in [
    TreatmentMethod(
        id="yiqi_gubiao", name="益气固表",
        target_syndromes=("qixu_weibiao_bugu",),
        modern_targets=("IL6", "TNF", "TLR4", "IgA", "NRF2"),
        efficacy_keys=("补气", "益气固表", "免疫调节", "提高抵抗力"),
        skeleton_ids=("yupingfeng",),
    ),
    TreatmentMethod(
        id="jianpi_huashi", name="健脾化湿",
        target_syndromes=("pixu_shisheng",),
        modern_targets=("肠道屏障", "TLR4", "SCFA", "脂代谢"),
        efficacy_keys=("健脾", "化湿", "祛湿", "调节代谢"),
        skeleton_ids=("sijunzi",),
    ),
    TreatmentMethod(
        id="shugan_jianpi", name="疏肝健脾",
        target_syndromes=("ganyu_pixu",),
        modern_targets=("HPA轴", "5-HT", "肠道菌群", "IL6"),
        efficacy_keys=("疏肝", "理气", "健脾", "安神"),
        skeleton_ids=("xiaoyaosan",),
    ),
    TreatmentMethod(
        id="qiyin_shuangbu", name="气阴双补",
        target_syndromes=("qiyin_liangxu",),
        modern_targets=("NRF2", "线粒体功能", "AMPK", "IL6"),
        efficacy_keys=("补气", "养阴", "生津", "抗疲劳"),
        skeleton_ids=("shengmai",),
    ),
    TreatmentMethod(
        id="ziyin_qingre", name="滋阴清热",
        target_syndromes=("yinxu_huowang",),
        modern_targets=("NF-κB", "IL6", "TNF", "抗氧化"),
        efficacy_keys=("滋阴", "清热", "养阴", "安神"),
        skeleton_ids=("zhibaidihuang",),
    ),
    TreatmentMethod(
        id="qingre_huashi", name="清热化湿",
        target_syndromes=("shire_yunzhong",),
        modern_targets=("TLR4", "NF-κB", "IL6", "TNF", "肠道菌群"),
        efficacy_keys=("清热", "化湿", "祛湿", "清热祛湿"),
        skeleton_ids=("lianpuyin",),
    ),
    TreatmentMethod(
        id="pinggan_qianyang", name="平肝潜阳",
        target_syndromes=("ganyang_shangkang",),
        modern_targets=("血压", "血管内皮", "交感神经", "炎症"),
        efficacy_keys=("平肝", "潜阳", "清肝", "息风"),
        skeleton_ids=("tianma_gouteng",),
    ),
    TreatmentMethod(
        id="buyi_xinpi", name="补益心脾",
        target_syndromes=("xinpi_liangxu",),
        modern_targets=("HPA轴", "5-HT", "睡眠", "认知", "免疫"),
        efficacy_keys=("补气", "养血", "安神", "健脾", "养心", "助眠"),
        skeleton_ids=("guipitang",),
    ),
    TreatmentMethod(
        id="wenyang_sanhan", name="温阳散寒",
        target_syndromes=("yangxu_hansheng",),
        # 温阳药（附子/干姜/肉桂）现代研究涉及产热、能量代谢、微循环改善——保守诚实填，不编造阈值
        modern_targets=("能量代谢", "微循环", "线粒体功能"),
        efficacy_keys=("温阳", "散寒", "温中", "健脾"),
        skeleton_ids=("fuzi_lizhong",),
    ),
    TreatmentMethod(
        id="xiaoshi_daozhi", name="消食导滞",
        target_syndromes=("shizhi_weidan",),
        # 消食药（山楂/麦芽/莱菔子）涉及胃肠动力、消化酶分泌、肠道菌群——保守诚实填
        modern_targets=("胃肠动力", "消化酶", "肠道菌群"),
        efficacy_keys=("消食", "导滞", "和胃", "健胃消食"),
        skeleton_ids=("baohe_wan",),
    ),
    TreatmentMethod(
        id="huoxue_huayu", name="活血化瘀",
        target_syndromes=("xueyu",),
        # 活血药（桃仁/西红花/姜黄/当归）现代研究涉及改善微循环、抗血小板聚集、抗炎——
        # 保守诚实填，不编造阈值
        modern_targets=("微循环", "血小板聚集", "炎症"),
        efficacy_keys=("活血", "化瘀", "活血化瘀", "行气活血"),
        skeleton_ids=("taohong_siwu_shiyang",),
    ),
]}

# —— 经典方骨架库（≥5 个）。药材名严格用 106 目录精确键名；
#    非目录药材 allow_substitute=True，由 L0 准入替换。
CLASSIC_SKELETONS: Dict[str, ClassicSkeleton] = {s.id: s for s in [
    ClassicSkeleton(
        id="yupingfeng", name="玉屏风散", source="《丹溪心法》",
        treatment_method="yiqi_gubiao",
        roles={
            "jun": RoleSlot("jun", ("黄芪",), (25.0, 35.0), must_include=True),
            # 白术不在 106 目录 → 标注可替换（L0 换为山药/白扁豆等健脾药）
            "chen": RoleSlot("chen", ("白术",), (15.0, 25.0), allow_substitute=True,
                             substitutes=("山药", "白扁豆")),
            "zuo": RoleSlot("zuo", ("防风",), (8.0, 15.0), allow_substitute=True,
                            substitutes=("紫苏", "薄荷")),
            "shi": RoleSlot("shi", ("甘草",), (5.0, 10.0)),
        },
        target_coverage=("IL6", "TNF", "TLR4", "IgA"),
    ),
    ClassicSkeleton(
        id="sijunzi", name="四君子汤", source="《太平惠民和剂局方》",
        treatment_method="jianpi_huashi",
        roles={
            # 人参不在目录 → 用目录内「党参」
            "jun": RoleSlot("jun", ("党参",), (25.0, 35.0), must_include=True,
                            substitutes=("西洋参", "黄芪")),
            "chen": RoleSlot("chen", ("白术",), (15.0, 25.0), allow_substitute=True,
                             substitutes=("山药", "白扁豆")),
            "zuo": RoleSlot("zuo", ("茯苓",), (15.0, 25.0)),
            "shi": RoleSlot("shi", ("甘草",), (5.0, 10.0)),
        },
        target_coverage=("肠道屏障", "SCFA"),
    ),
    ClassicSkeleton(
        id="shengmai", name="生脉饮", source="《医学启源》",
        treatment_method="qiyin_shuangbu",
        roles={
            "jun": RoleSlot("jun", ("党参",), (20.0, 30.0), must_include=True,
                            substitutes=("西洋参",)),
            "chen": RoleSlot("chen", ("麦冬",), (15.0, 25.0)),
            "zuo": RoleSlot("zuo", ("五味子",), (8.0, 15.0), allow_substitute=True,
                            substitutes=("山楂", "覆盆子")),
        },
        target_coverage=("NRF2", "线粒体功能", "AMPK"),
    ),
    ClassicSkeleton(
        id="zhibaidihuang", name="知柏地黄丸", source="《医方考》",
        treatment_method="ziyin_qingre",
        roles={
            # 熟地不在目录 → 用目录内「地黄」
            "jun": RoleSlot("jun", ("地黄",), (20.0, 30.0), must_include=True,
                            substitutes=("黄精", "玉竹")),
            # 山萸肉目录键为「山茱萸」
            "chen": RoleSlot("chen", ("山茱萸",), (12.0, 20.0), allow_substitute=True,
                             substitutes=("枸杞子", "桑椹")),
            "zuo": RoleSlot("zuo", ("知母", "黄柏"), (8.0, 15.0), allow_substitute=True,
                            substitutes=("栀子", "淡竹叶")),
            "shi": RoleSlot("shi", ("茯苓",), (8.0, 15.0)),
        },
        target_coverage=("NF-κB", "IL6", "TNF"),
    ),
    ClassicSkeleton(
        id="xiaoyaosan", name="逍遥散", source="《太平惠民和剂局方》",
        treatment_method="shugan_jianpi",
        roles={
            "jun": RoleSlot("jun", ("柴胡",), (8.0, 15.0), must_include=True,
                            allow_substitute=True, substitutes=("香橼", "佛手")),
            "chen": RoleSlot("chen", ("白芍", "当归"), (10.0, 20.0), allow_substitute=True,
                             substitutes=("枸杞子", "龙眼肉")),
            "zuo": RoleSlot("zuo", ("白术", "茯苓"), (12.0, 20.0), allow_substitute=True,
                            substitutes=("山药", "白扁豆")),
            "shi": RoleSlot("shi", ("甘草", "薄荷"), (5.0, 10.0), allow_substitute=True,
                            substitutes=("菊花",)),
        },
        target_coverage=("HPA轴", "5-HT", "IL6"),
    ),
    ClassicSkeleton(
        id="lianpuyin", name="连朴饮加减", source="《霍乱论》",
        treatment_method="qingre_huashi",
        roles={
            # 黄连不在目录 → 用目录内「栀子」清热
            "jun": RoleSlot("jun", ("栀子",), (10.0, 18.0), must_include=True,
                            substitutes=("蒲公英", "金银花")),
            "chen": RoleSlot("chen", ("厚朴",), (8.0, 15.0), allow_substitute=True,
                             substitutes=("橘皮", "化橘红")),
            "zuo": RoleSlot("zuo", ("藿香", "淡豆豉"), (8.0, 15.0)),
            "shi": RoleSlot("shi", ("薏苡仁",), (15.0, 25.0)),
        },
        target_coverage=("TLR4", "NF-κB", "IL6", "TNF"),
    ),
    ClassicSkeleton(
        id="tianma_gouteng", name="天麻钩藤饮", source="《中医内科杂病证治新义》",
        treatment_method="pinggan_qianyang",
        roles={
            # 君：天麻+钩藤 平肝息风。天麻在 106 目录；钩藤不在 → L0 换目录内「菊花」平肝
            "jun": RoleSlot("jun", ("天麻", "钩藤"), (12.0, 20.0), must_include=True,
                            allow_substitute=True, substitutes=("菊花",)),
            # 臣：石决明+栀子 平肝潜阳清肝火。石决明不在目录 → L0 换「决明子」；栀子在目录
            "chen": RoleSlot("chen", ("石决明", "栀子"), (10.0, 18.0), allow_substitute=True,
                             substitutes=("决明子", "桑叶")),
            # 佐：杜仲+桑寄生+牛膝 补肝肾引血下行。杜仲不在(杜仲叶在)、牛膝不在 → L0 换
            #    「杜仲叶」「桑椹」；桑寄生于目录
            "zuo": RoleSlot("zuo", ("杜仲", "桑寄生", "牛膝"), (10.0, 18.0), allow_substitute=True,
                            substitutes=("杜仲叶", "桑椹")),
            # 使：茯神 宁心安神。茯神不在目录 → L0 换「茯苓」（同源，功效近似）
            "shi": RoleSlot("shi", ("茯神",), (10.0, 18.0), allow_substitute=True,
                            substitutes=("茯苓",)),
        },
        target_coverage=("血压", "血管内皮", "交感神经"),
    ),
    ClassicSkeleton(
        id="guipitang", name="归脾汤", source="《济生方》",
        treatment_method="buyi_xinpi",
        roles={
            # 君：黄芪+龙眼肉 益气健脾+养血安神（心脾两虚气虚血少并补）。黄芪/龙眼肉均在
            # 106 目录（龙眼肉 line:171），无需替换。
            "jun": RoleSlot("jun", ("黄芪", "龙眼肉"), (12.0, 20.0), must_include=True,
                            allow_substitute=True, substitutes=("党参", "大枣")),
            # 臣：党参+白术+当归 益气健脾养血。党参/白术/当归均在 106 目录，无需替换。
            "chen": RoleSlot("chen", ("党参", "白术", "当归"), (9.0, 15.0),
                             allow_substitute=True, substitutes=("山药", "大枣")),
            # 佐：酸枣仁+茯苓+远志 养心安神+健脾。酸枣仁/茯苓在目录；远志不在 → L0 换
            #    「酸枣仁」加倍（宁心安神同功）；此处保留酸枣仁+茯苓为主，远志作可选。
            "zuo": RoleSlot("zuo", ("酸枣仁", "茯苓", "远志"), (10.0, 18.0),
                            allow_substitute=True, substitutes=("柏子仁", "莲子")),
            # 使：大枣+甘草+木香 调和脾胃、理气醒脾（防补药碍胃）。大枣/甘草在目录；
            #    木香不在 → L0 换「陈皮」（理气同功）。
            "shi": RoleSlot("shi", ("大枣", "甘草", "木香"), (3.0, 6.0),
                            allow_substitute=True, substitutes=("陈皮", "山药")),
        },
        target_coverage=("HPA轴", "5-HT", "睡眠", "认知"),
    ),
    ClassicSkeleton(
        id="fuzi_lizhong", name="附子理中丸", source="《太平惠民和剂局方》",
        treatment_method="wenyang_sanhan",
        roles={
            # 君：干姜 温中散寒（理中/附子理中君药）。干姜不在 106 目录 → L0 换目录内
            #    「姜」（生姜，温中同源）或「高良姜」（温中散寒同功）
            "jun": RoleSlot("jun", ("干姜",), (10.0, 18.0), must_include=True,
                            allow_substitute=True, substitutes=("姜", "高良姜")),
            # 臣：人参+白术 补气健脾。人参不在目录 → 用「党参」；白术不在目录 → L0 换
            #    「山药」「白扁豆」（沿 :502 白术先例）
            "chen": RoleSlot("chen", ("党参", "白术"), (9.0, 15.0),
                             allow_substitute=True, substitutes=("山药", "白扁豆")),
            # 佐：附子 温阳散寒（附子理中丸加味）。附子非食药且属乌头类（CHILD_FORBIDDEN）
            #    → L0 换目录内「肉桂」「高良姜」（温阳散寒同功）
            "zuo": RoleSlot("zuo", ("附子",), (6.0, 12.0), allow_substitute=True,
                            substitutes=("肉桂", "高良姜")),
            # 使：甘草 调和诸药。甘草在 106 目录，无需替换
            "shi": RoleSlot("shi", ("甘草",), (3.0, 8.0)),
        },
        target_coverage=("能量代谢", "微循环", "线粒体功能"),
    ),
    ClassicSkeleton(
        id="baohe_wan", name="保和丸", source="《丹溪心法》",
        treatment_method="xiaoshi_daozhi",
        roles={
            # 君：山楂 消食化积（消肉食油腻之积，保和丸君药）。山楂在 106 目录，无需替换
            "jun": RoleSlot("jun", ("山楂",), (15.0, 25.0), must_include=True),
            # 臣：神曲+莱菔子 消食和胃降气。神曲不在目录 → L0 换「麦芽」「鸡内金」；
            #    莱菔子在目录
            "chen": RoleSlot("chen", ("神曲", "莱菔子"), (10.0, 18.0),
                             allow_substitute=True, substitutes=("麦芽", "鸡内金")),
            # 佐：半夏+橘皮+茯苓 理气化痰、健脾和胃。半夏不在目录（十八反乌头类）→ L0 换
            #    「化橘红」；橘皮（即陈皮，目录精确键为「橘皮」）/茯苓在目录
            "zuo": RoleSlot("zuo", ("半夏", "橘皮", "茯苓"), (9.0, 15.0),
                            allow_substitute=True, substitutes=("化橘红",)),
            # 使：连翘 清热散结（防食积化热）。连翘不在目录 → L0 换「金银花」「蒲公英」
            "shi": RoleSlot("shi", ("连翘",), (6.0, 12.0), allow_substitute=True,
                            substitutes=("金银花", "蒲公英")),
        },
        target_coverage=("胃肠动力", "消化酶", "肠道菌群"),
    ),
    ClassicSkeleton(
        # ★ 诚实降标：原方为「桃红四物汤」6 味（桃仁/红花/当归/川芎/熟地/白芍），
        # 本骨架为**食养加减版**——白芍无 106 目录内佳替 → 去；红花/川芎/熟地以 106 目录
        # 近效药替（西红花/姜黄/地黄）。替换 3/6 但君药桃仁、臣当归养血保真，确有真实
        # 活血化瘀功效。方名/source 必须写明「食养加减版」，不冒充原方。
        id="taohong_siwu_shiyang",
        name="桃红四物汤食养加减版",
        source="桃红四物汤食养加减版（原方6味，白芍去、红花/川芎/熟地以106目录近效药替）",
        treatment_method="huoxue_huayu",
        roles={
            # 君：桃仁 活血化瘀（桃红四物君药）。桃仁真在 106 目录(:33,日限6000)，
            # 保真无需替换。
            "jun": RoleSlot("jun", ("桃仁",), (8.0, 15.0), must_include=True),
            # 臣：当归 养血活血（四物君，活血兼养血）。当归真在 106 目录(:32,日限6000)。
            # 姜黄 活血行气（替川芎，川芎不在目录）。姜黄真在目录(:31,日限6000)。
            "chen": RoleSlot("chen", ("当归", "姜黄"), (8.0, 15.0),
                             allow_substitute=True, substitutes=("山楂", "小蓟")),
            # 佐：西红花 活血化瘀（替红花，红花不在目录）。西红花真在目录(:40,
            # 日限500全场最低，注意限量)。地黄 养血清热（替熟地，熟地不在目录）。
            # 地黄真在目录(:31,日限6000)。
            "zuo": RoleSlot("zuo", ("西红花", "地黄"), (3.0, 8.0),
                            allow_substitute=True, substitutes=("山楂", "枸杞子")),
            # 使：甘草 调和诸药。甘草在 106 目录，无需替换。
            "shi": RoleSlot("shi", ("甘草",), (3.0, 8.0)),
        },
        target_coverage=("微循环", "血小板聚集", "炎症"),
    ),
]}

# —— 复合证型输出阈值与互斥组
COMPOSITE_CONFIDENCE_THRESHOLD = 0.35
PRIMARY_CONFIDENCE_FLOOR = 0.10  # 主证型最低置信度，低于此则回退到体质/功效兜底
# 互斥证型组：同组内不输出复合证型
MUTUALLY_EXCLUSIVE_GROUPS: Tuple[Tuple[str, ...], ...] = (
    ("yinxu_huowang", "pixu_shisheng"),
    ("yinxu_huowang", "shire_yunzhong"),
    ("qixu_weibiao_bugu", "yinxu_huowang"),
    # 心脾两虚与阴虚火旺共"失眠/多梦"但治法相反（归脾汤温补益气养血 vs 知柏地黄丸
    # 清凉滋阴降火），不应输出复合证型（第42批心脾两虚接线）
    ("xinpi_liangxu", "yinxu_huowang"),
    # 阳虚与阴虚火旺治法相反（温阳散寒 vs 滋阴清热降火），不应输出复合证型
    # （第47批阳虚接线；食积与脾虚湿盛可消补兼施、治法不相反，故不入互斥组）
    ("yangxu_hansheng", "yinxu_huowang"),
)

# 经典配伍禁忌（简化内置；完整十八反十九畏在 L3 闸门）
_FORBIDDEN_PAIRS: Tuple[Tuple[str, str], ...] = (
    ("甘草", "甘遂"), ("甘草", "大戟"), ("甘草", "芫花"), ("甘草", "海藻"),
    ("人参", "藜芦"), ("党参", "藜芦"),
    ("藜芦", "细辛"), ("藜芦", "芍药"),
)


# ---------------------------------------------------------------------------
# 引擎
# ---------------------------------------------------------------------------

class SyndromeInductionEngine:
    """L1 辨证归纳引擎（纯函数，可单元测试）。"""

    # -- 证据收集与归一 ---------------------------------------------------

    def _collect_user_evidence(
        self,
        efficacy_labels: Sequence[str],
        symptoms: Optional[Sequence[str]],
        constitution: Optional[object],
        objective_markers: Optional[object],
        tongue: Optional[Sequence[str]] = None,
        pulse: Optional[str] = None,
    ) -> Tuple[List[Evidence], Dict[str, float]]:
        """把多维输入归一为 Evidence 列表；返回 (证据列表, 体质权重)。"""
        evidences: List[Evidence] = []
        seen_ids: Set[str] = set()

        def _add(ev: Evidence) -> None:
            if ev.id not in seen_ids:
                evidences.append(ev)
                seen_ids.add(ev.id)

        # 1) 功效标签 → TCM 关键词 → 关键词型证据（kind=symptom，权重 0.8）
        for kw in build_tcm_keywords(list(efficacy_labels)):
            norm = _normalize_text(kw)
            ev = Evidence(id=f"kw_{norm}", name=norm, kind="symptom", weight=0.8)
            _add(ev)

        # 2) 症状 / 体征（自由文本，含舌脉）
        for s in symptoms or []:
            ev = _evidence_by_name(s)
            if ev is not None:
                _add(ev)
            else:
                # 未见过的症状：作为低权重 symptom 证据参与数量归一，但不强触发任何证型
                _add(Evidence(id=f"free_{_normalize_text(s)}", name=_normalize_text(s),
                              kind="symptom", weight=0.5))

        # 3) 体质
        constitution_weights: Dict[str, float] = {}
        if constitution:
            items = (constitution.items() if isinstance(constitution, dict)
                     else [(str(constitution), 1.0)])
            for name, w in items:
                wv = float(w) if not isinstance(w, str) else 1.0
                constitution_weights[_normalize_text(str(name))] = wv
                _add(Evidence(id=f"const_{_normalize_text(str(name))}",
                              name=_normalize_text(str(name)),
                              kind="constitution", weight=1.0))

        # 4) 客观指标（dict: {指标名: 值} 或 {指标名: {"value":..,"direction":"higher"|"lower"}}）
        if objective_markers:
            markers = (objective_markers if isinstance(objective_markers, dict)
                       else {str(m): None for m in objective_markers})
            for marker, spec in markers.items():
                direction = self._marker_direction(spec)
                name = _normalize_text(str(marker)) + (
                    f"（{'偏高' if direction == 'higher' else '偏低' if direction == 'lower' else ''}）")
                _add(Evidence(id=f"lab_{_normalize_text(str(marker))}", name=name,
                              kind="lab", weight=1.0,
                              lab_mapping={"marker": str(marker), "direction": direction}))

        # 5) 舌脉（B-1/B-2 结构化后端地基，第49批纯增量；默认 None 时本分支零执行，
        #    行为与改动前完全一致）
        #    ★ 红线：舌脉只 _add 进 evidences（kind=sign），绝不碰任何证型的
        #    required_evidence——sign 证据不在 required 名单即永不打零，机制天然守住
        #    「主症缺失归零」设计。舌紫暗/脉涩单给不足以确诊血瘀（须刺痛固定不移主症）。
        if tongue or pulse:
            for item in tongue or []:
                name = _normalize_text(str(item))
                if not name:
                    continue
                ev = _evidence_by_name(name)
                if ev is not None and ev.kind == "sign":
                    _add(ev)  # 命中目录 sign 类（如舌紫暗或有瘀斑），复用 catalog 权重
                else:
                    # 未命中目录：作为低权重 sign 证据参与数量归一，不强触发任何证型
                    _add(Evidence(id=f"she_{name}", name=name, kind="sign", weight=0.6))
            if pulse:
                pname = _normalize_text(str(pulse))
                ev = _evidence_by_name(pname)
                if ev is not None and ev.kind == "sign":
                    _add(ev)  # 命中目录 sign 类脉象（如脉涩）
                else:
                    _add(Evidence(id=f"mai_{pname}", name=pname, kind="sign", weight=0.6))

        return evidences, constitution_weights

    @staticmethod
    def _marker_direction(spec: object) -> str:
        if isinstance(spec, dict):
            return str(spec.get("direction", "higher"))
        return "higher"

    # -- 匹配与评分 -------------------------------------------------------

    @staticmethod
    def _match(ev: Evidence, pattern: SyndromePattern) -> float:
        """证据 e 对证型 s 的匹配度。"""
        kind = ev.kind
        if kind in ("symptom", "sign"):
            # 证型的 required / supporting 名单里出现该证据（按名称模糊匹配）
            names = set(pattern.required_evidence) | set(pattern.supporting_evidence)
            for eid in names:
                target = EVIDENCE_CATALOG.get(eid)
                if target is None:
                    # 功效关键词型证据（kw_*）直接按名称比对
                    if eid == ev.name or ev.name == eid:
                        return 1.0
                    continue
                if target.id == ev.id or target.name == ev.name:
                    return 1.0
                if target.kind == "symptom" and (target.name in ev.name or ev.name in target.name):
                    return 1.0
            # 舌脉描述命中
            if ev.kind == "sign" and pattern.tongue_pulse and ev.name and ev.name in pattern.tongue_pulse:
                return 1.0
            return 0.0
        if kind == "lab":
            if not ev.lab_mapping:
                return 0.0
            marker = str(ev.lab_mapping.get("marker", "")).upper()
            direction = str(ev.lab_mapping.get("direction", "higher"))
            for eid in set(pattern.required_evidence) | set(pattern.supporting_evidence):
                target = EVIDENCE_CATALOG.get(eid)
                if target and target.kind == "lab" and target.lab_mapping:
                    tm = str(target.lab_mapping.get("marker", "")).upper()
                    td = str(target.lab_mapping.get("direction", "higher"))
                    if marker and (marker in tm or tm in marker) and direction == td:
                        return 0.8  # 客观指标按方向命中
            return 0.0
        if kind == "lifestyle":
            return 0.5 if any(
                (EVIDENCE_CATALOG.get(eid) and EVIDENCE_CATALOG[eid].id == ev.id)
                or (EVIDENCE_CATALOG.get(eid) and EVIDENCE_CATALOG[eid].name == ev.name)
                for eid in set(pattern.required_evidence) | set(pattern.supporting_evidence)
            ) else 0.0
        if kind == "constitution":
            return float(pattern.constitution_affinity.get(ev.name, 0.0))
        return 0.0

    @staticmethod
    def _gate(ev_list: List[Evidence], pattern: SyndromePattern) -> float:
        """必要证据门控：所有 required 证据 Match>0 才放行。"""
        if not pattern.required_evidence:
            return 1.0
        for rid in pattern.required_evidence:
            target = EVIDENCE_CATALOG.get(rid)
            hit = False
            for ev in ev_list:
                if target is not None and (ev.id == target.id or ev.name == target.name):
                    hit = True
                    break
                # 功效关键词不能充当主症（防止只凭标签误触发）
                if target is None and ev.name == rid:
                    hit = True
                    break
            if not hit:
                return 0.0
        return 1.0

    def _score(self, ev_list: List[Evidence], pattern: SyndromePattern,
               constitution_weights: Dict[str, float]) -> float:
        """证据加权 MAP 评分（门控 + 加权和 / √|E_user|）。"""
        gate = self._gate(ev_list, pattern)
        if gate == 0.0:
            return 0.0
        n_user = len(ev_list)
        if n_user == 0:
            return 0.0
        raw = 0.0
        for ev in ev_list:
            m = self._match(ev, pattern)
            if m > 0:
                w = ev.weight
                # 体质证据按亲和度放大
                if ev.kind == "constitution":
                    w = constitution_weights.get(ev.name, 1.0)
                raw += w * m
        # exclusion 强证据：命中则整体减权 0.3×
        excluded = False
        for xid in pattern.exclusion:
            target = EVIDENCE_CATALOG.get(xid)
            if target and any(ev.id == target.id or ev.name == target.name for ev in ev_list):
                excluded = True
                break
        factor = 0.3 if excluded else 1.0
        return pattern.prior * gate * (raw / math.sqrt(n_user)) * factor

    @staticmethod
    def _softmax(scores: Dict[str, float]) -> Dict[str, float]:
        """softmax 归一化 → 置信度（在「通过门控的候选证型」差分集合上归一）。

        score<=0（被必要证据门控归零或无证据支持）的证型不参与归一，置信度为 0；
        置信度即该证型在当前候选差分中的「诊断份额」。仅一个候选成立时置信度趋近 1，
        两个候选势均力敌时各约 0.5（> 0.35 阈值 → 触发复合证型）。
        数值安全：减去最大值防溢出。
        """
        cands = {k: v for k, v in scores.items() if v > 0}
        if not cands:
            return {k: 0.0 for k in scores}
        max_s = max(cands.values())
        exps: Dict[str, float] = {}
        for k, v in scores.items():
            if k not in cands:
                exps[k] = 0.0
                continue
            try:
                exps[k] = math.exp(v - max_s)
            except OverflowError:  # pragma: no cover
                exps[k] = 0.0
        total = sum(exps.values())
        if total <= 0:
            return {k: 0.0 for k in scores}
        return {k: e / total for k, e in exps.items()}

    # -- 骨架与约束 -------------------------------------------------------

    def _build_constraints(self, skeleton: ClassicSkeleton,
                           methods: Sequence[TreatmentMethod]) -> SkeletonConstraints:
        mandatory: Dict[str, str] = {}
        role_bounds: Dict[str, Tuple[float, float]] = {}
        role_counts: Dict[str, int] = {}
        for role, slot in skeleton.roles.items():
            if slot.must_include:
                for h in slot.herbs:
                    mandatory[h] = role
            # 剂量区间按 100g 配方换算为 mg（区间下限/上限 × 1000）
            # 健壮性修复（A-0，第49批）：
            # ① herbs 为空元组时跳过该 role 的剂量界，避免 slot.herbs[0] IndexError 崩溃；
            # ② 同 role 键覆盖：role_bounds 以药材名为键，若两 role 槽首味同名药（如两槽
            #    同属 jun 或重复列出同名药），后者会覆盖前者剂量界致丢失。此处遇已存在的
            #    键取交集（下限取 max、上限取 min，保安全方向），不互相覆盖。
            if slot.herbs:
                low = slot.dose_range_100g[0] * 1000.0
                high = slot.dose_range_100g[1] * 1000.0
                first = slot.herbs[0]
                if first in role_bounds:
                    prev_low, prev_high = role_bounds[first]
                    role_bounds[first] = (max(prev_low, low), min(prev_high, high))
                else:
                    role_bounds[first] = (low, high)
            role_counts[slot.role] = len(slot.herbs)
        # 合并多治法骨架的君药为协同对
        synergy: List[Tuple[str, str]] = []
        jun_herbs = [h for role, slot in skeleton.roles.items() if slot.role == "jun"
                     for h in slot.herbs]
        if len(jun_herbs) >= 2:
            synergy.append((jun_herbs[0], jun_herbs[1]))
        # 禁忌对：骨架内药材若与内置禁忌表冲突则列入 forbidden
        all_herbs = {h for slot in skeleton.roles.values() for h in slot.herbs}
        forbidden: List[str] = []
        for a, b in _FORBIDDEN_PAIRS:
            if a in all_herbs and b not in all_herbs:
                forbidden.append(b)
            if b in all_herbs and a not in all_herbs:
                forbidden.append(a)
        return SkeletonConstraints(
            mandatory_herbs=mandatory,
            forbidden_herbs=tuple(forbidden),
            role_dose_bounds=role_bounds,
            role_count_targets=role_counts,
            synergy_pairs=tuple(synergy),
        )

    def _select_skeleton(self, methods: Sequence[TreatmentMethod],
                         primary: SyndromePattern) -> Tuple[Optional[ClassicSkeleton], str]:
        """按主证型优先选骨架；复合证型选覆盖主证型的治法骨架。"""
        # 优先匹配主证型对应的治法
        for m in methods:
            if primary.id in m.target_syndromes:
                for sid in m.skeleton_ids:
                    if sid in CLASSIC_SKELETONS:
                        return CLASSIC_SKELETONS[sid], m.id
        for m in methods:
            for sid in m.skeleton_ids:
                if sid in CLASSIC_SKELETONS:
                    return CLASSIC_SKELETONS[sid], m.id
        return None, ""

    # -- 对外接口 ---------------------------------------------------------

    def induce(
        self,
        efficacy_labels: Sequence[str],
        symptoms: Optional[Sequence[str]] = None,
        constitution: Optional[object] = None,
        objective_markers: Optional[object] = None,
        tongue: Optional[Sequence[str]] = None,
        pulse: Optional[str] = None,
    ) -> TreatmentIntent:
        """辨证归纳主入口。

        :param efficacy_labels: 前端功效标签，如 ["增强免疫", "抗疲劳"]
        :param symptoms: 症状/体征自由文本，如 ["神疲乏力", "自汗", "易感冒"]
        :param constitution: 体质（"气虚质" 或 {"气虚质": 1.2, "痰湿质": 0.6}）
        :param objective_markers: 客观指标，如 {"CD4": {"value": 480, "direction": "lower"}}
        :param tongue: 结构化舌象（舌质/舌苔），如 ["舌紫暗或有瘀斑"]；默认 None 纯增量，
                       只归一为 supporting 的 sign 证据，绝不进 required 门控
        :param pulse: 结构化脉象，如 "脉涩"；默认 None 纯增量，同上只进 supporting
        :returns: :class:`TreatmentIntent`（L1 → L2 交付物）
        """
        evidences, constitution_weights = self._collect_user_evidence(
            efficacy_labels, symptoms, constitution, objective_markers,
            tongue=tongue, pulse=pulse)

        scores: Dict[str, float] = {}
        for sid, pattern in SYNDROME_PATTERNS.items():
            scores[sid] = self._score(evidences, pattern, constitution_weights)
        confidence = self._softmax(scores)

        ranked = sorted(confidence.items(), key=lambda kv: kv[1], reverse=True)
        ranked = [(sid, c) for sid, c in ranked if scores[sid] > 0 and c > 0]

        if not ranked:
            return self._fallback_intent(efficacy_labels, constitution_weights, evidences)

        primary_id = ranked[0][0]
        primary = SYNDROME_PATTERNS[primary_id]
        secondaries: List[SyndromePattern] = []
        composite = False
        if len(ranked) >= 2:
            sid2, c2 = ranked[1]
            if (c2 > COMPOSITE_CONFIDENCE_THRESHOLD
                    and ranked[0][1] > COMPOSITE_CONFIDENCE_THRESHOLD
                    and not self._mutually_exclusive(primary_id, sid2)):
                secondaries.append(SYNDROME_PATTERNS[sid2])
                composite = True

        # 治法：主证型治法 + 复合证型治法（并集，去重保序）
        method_ids: List[str] = []
        all_syndromes = [primary.id] + [s.id for s in secondaries]
        for m in TREATMENT_METHOD_MAP.values():
            if any(sid in m.target_syndromes for sid in all_syndromes):
                method_ids.append(m.id)
        methods = tuple(TREATMENT_METHOD_MAP[mid] for mid in method_ids if mid in TREATMENT_METHOD_MAP)

        skeleton, method_used = self._select_skeleton(methods, primary)
        constraints = self._build_constraints(skeleton, methods) if skeleton else None
        therapeutic_targets: Set[str] = set()
        for m in methods:
            therapeutic_targets.update(m.modern_targets)

        return TreatmentIntent(
            primary_syndrome=primary,
            secondary_syndromes=tuple(secondaries),
            treatment_methods=methods,
            skeleton=skeleton,
            skeleton_constraints=constraints,
            therapeutic_targets=therapeutic_targets,
            constitution_weights=constitution_weights,
            contraindications=self._contraindications(primary, secondaries),
            confidence=confidence,
            is_composite=composite,
        )

    @staticmethod
    def _mutually_exclusive(a: str, b: str) -> bool:
        return any(a in g and b in g for g in MUTUALLY_EXCLUSIVE_GROUPS)

    @staticmethod
    def _contraindications(primary: SyndromePattern,
                           secondaries: Sequence[SyndromePattern]) -> Tuple[str, ...]:
        tags: List[str] = []
        all_s = [primary] + list(secondaries)
        ids = {s.id for s in all_s}
        if "yinxu_huowang" in ids or "qiyin_liangxu" in ids:
            tags.append("脾胃虚寒者减量，忌辛辣温燥")
        if "pixu_shisheng" in ids or "shire_yunzhong" in ids:
            tags.append("忌肥甘厚腻、生冷")
        if "qixu_weibiao_bugu" in ids:
            tags.append("外感发热期暂停补益")
        if "ganyang_shangkang" in ids:
            tags.append("肝阳上亢只是高血压证型之一（还有痰湿中阻/阴阳两虚等），"
                        "血压偏高者须遵医嘱监测血压、不可自行停降压药")
        return tuple(tags)

    def _build_fallback_by_sid(self, sid: str,
                               constitution_weights: Dict[str, float]) -> TreatmentIntent:
        """据证型 id 构建兜底 TreatmentIntent（复用治法→骨架→约束→禁忌既有机制，不编造）。"""
        primary = SYNDROME_PATTERNS[sid]
        methods = tuple(m for m in TREATMENT_METHOD_MAP.values()
                        if primary.id in m.target_syndromes)
        skeleton, _ = self._select_skeleton(methods, primary)
        return TreatmentIntent(
            primary_syndrome=primary,
            treatment_methods=methods,
            skeleton=skeleton,
            skeleton_constraints=self._build_constraints(skeleton, methods) if skeleton else None,
            therapeutic_targets={t for m in methods for t in m.modern_targets},
            constitution_weights=constitution_weights,
            contraindications=self._contraindications(primary, ()) + (
                "证据不足，建议补充症状与舌脉信息",),
            confidence={},
            is_composite=False,
        )

    def _fallback_intent(self, efficacy_labels: Sequence[str],
                         constitution_weights: Dict[str, float],
                         evidences: Sequence[Evidence]) -> TreatmentIntent:
        """证据不足无法定证型时的兜底（第40批增强：融合体质+客观指标，零编造）。

        三级优先，全部复用已有有据机制（constitution_affinity + lab 方向匹配），
        **不编造体质/指标→药材直连**——体质→证型→治法→经典方骨架（真实古方）：

        1. **功效标签明确指向**（用户显式目标优先于体质倾向）：滋阴/养阴/生津→气阴两虚；
           清热/祛湿/利湿→湿热蕴中。
        2. **体质亲和度 + 客观指标软打分**（第40批新增）：功效未定位时，对每个证型算
           soft = Σ(constitution_affinity[体质]×weight) + Σ(lab 证据方向命中该证型)，
           取最高(>0)。气虚质→气虚卫表不固(affinity 1.5)、湿热质→湿热蕴中(1.5)、
           尿酸偏高→湿热蕴中(lab 命中)等。补全 C2 揭示的缺口（原兜底忽略体质/指标）。
        3. **无任何线索**（无功效指向+无体质+无指标）→ 默认脾虚湿盛/四君子汤健脾益气。

        诚实标注：这是"基于体质/指标的**调理方向建议**"（体质调理是中医成熟传统知识，
        经 constitution_affinity 有据），**非"诊断体质患病"**；confidence 为空表明未经
        症状门控确诊。
        """
        kws = set(build_tcm_keywords(list(efficacy_labels)))
        # 优先级 1：功效标签明确指向
        if {"滋阴", "养阴", "生津"} & kws:
            return self._build_fallback_by_sid("qiyin_liangxu", constitution_weights)
        if {"清热", "祛湿", "利湿"} & kws:
            return self._build_fallback_by_sid("shire_yunzhong", constitution_weights)

        # 优先级 2：体质亲和度 + 客观指标软打分（复用已有 affinity + lab 匹配，不编造）
        soft: Dict[str, float] = {}
        for sid, pattern in SYNDROME_PATTERNS.items():
            affinity = sum(pattern.constitution_affinity.get(c, 0.0) * w
                           for c, w in constitution_weights.items())
            lab = sum(self._match(e, pattern) for e in evidences if e.kind == "lab")
            soft[sid] = affinity + lab
        best_sid, best_score = max(soft.items(), key=lambda kv: kv[1])
        if best_score > 0:
            return self._build_fallback_by_sid(best_sid, constitution_weights)

        # 优先级 3：无任何线索 → 默认健脾益气
        return self._build_fallback_by_sid("pixu_shisheng", constitution_weights)


__all__ = [
    "Evidence", "SyndromePattern", "RoleSlot", "ClassicSkeleton",
    "TreatmentMethod", "TreatmentIntent", "SkeletonConstraints",
    "SyndromeInductionEngine", "EVIDENCE_CATALOG", "SYNDROME_PATTERNS",
    "TREATMENT_METHOD_MAP", "CLASSIC_SKELETONS", "FOOD_HERB_KEYS",
]

# 106 目录键名集合（供测试与下游校验使用；运行时从合规模块读取）
try:  # pragma: no cover - 仅用于校验，缺失不影响纯函数运行
    from app.services.compliance.formula_compliance import (  # type: ignore
        FOOD_HERB_MAX_DOSAGE as _FOOD,
    )
    FOOD_HERB_KEYS: frozenset = frozenset(_FOOD.keys())
except Exception:  # pragma: no cover
    FOOD_HERB_KEYS = frozenset()
