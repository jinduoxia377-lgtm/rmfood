"""
辨证引擎服务 — 配方设计智能核心

将 AI 对话/Agent 中的「辨证」从硬编码关键词查表升级为：
- 真实 LLM 辨证（结合 RAG 检索知识）
- 证据分级引用（标准/临床/动物/体外/计算预测）
- 急重症自动拒绝（建议就医）
- LLM 不可用时降级到规则引擎（明确标注）

法律边界：
- 输出定位为「体质倾向/传统食用习惯/现代研究参考」，
  不构成诊断、治疗建议，不针对疾病声称疗效。
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Any, Dict, List, Optional

from app.services.ai.rag.source_display import get_display_name

logger = logging.getLogger(__name__)

# ── 耗时优化：辨证 LLM/RAG 超时兜底（LLM 慢/挂起时不再无限阻塞） ──
# P1-B1/B2（2026-11-05）：RAG 与 LLM 超时解耦——RAG 超时/失败仅丢弃检索参考，
# 不阻断 LLM 辨证；LLM 超时从 15s 放宽到 30s，与主链路首包预算（60s）对齐，
# 减少慢网关下「主回答正常、辨证卡片却规则降级」的自相矛盾。
_DIALECTICS_RAG_TIMEOUT = 4.0   # RAG 检索超时（秒）；失败仅丢弃 RAG 参考
_DIALECTICS_LLM_TIMEOUT = 30.0  # 辨证 LLM 调用超时（秒）

# ── 急重症关键词（命中即建议就医，不生成配方） ──
# P0-1（2026-11-05）：扩展 ACS（急性冠脉综合征）等价症状词——
# 胸闷/胸口闷/心慌/大汗淋漓/晕厥/眼前发黑/濒死感/憋气/端坐呼吸等，
# 以及脑卒中先兆（剧烈头痛/喷射性呕吐/意识丧失/言语不清/一侧肢体无力/口角歪斜）。
# 缺口3（task-13，2026-11-08）：补充常见急症同义词/急症名，收口子串匹配漏检——
# 心梗/心肌梗死/主动脉夹层/肺栓塞/气胸/脑出血/中风/宫外孕/睾丸扭转/急性阑尾炎/
# 吐血/昏厥/不省人事/惊厥/休克/呼吸骤停。（呕血已在原表，不重复。）
# 注意：本表是主回答拦截(_scan_urgent_question)与辨证侧卡(analyze_dialectics)的
# **单一来源**，加词后侧卡也会同步变严——这是期望行为（宁误报不漏报）。
URGENT_KEYWORDS: List[str] = [
    "胸痛", "胸闷", "胸口闷", "心前区压榨", "压榨样", "胸骨后", "左肩背放射痛",
    "心慌", "大汗淋漓", "呼吸困难", "喘不过气", "憋气", "端坐呼吸",
    "晕厥", "晕倒", "眼前发黑", "濒死感",
    "剧烈腹痛", "呕血", "黑便", "昏迷", "意识模糊", "意识丧失",
    "抽搐", "持续高热", "高烧不退", "言语不清", "一侧肢体无力", "口角歪斜",
    "剧烈头痛", "喷射性呕吐", "剧烈头痛伴呕吐",
    "急性中毒", "自杀", "割腕", "大出血",
    "血糖骤升", "酮症",
    # 缺口3：常见急症同义词 / 急症病名（子串匹配补漏）
    "心梗", "心肌梗死", "主动脉夹层", "肺栓塞", "气胸",
    "脑出血", "中风", "宫外孕", "睾丸扭转", "急性阑尾炎",
    "吐血", "昏厥", "不省人事", "惊厥", "休克", "呼吸骤停",
]

# ── 规则引擎降级案例（LLM 不可用时使用） ──
# P1-B3（2026-11-05）：由 5 个扩充到 15 个常见调理场景，
# 覆盖疲劳/免疫/消化/湿气/熬夜/便秘/脱发/气血/上火/肾虚等高频问题。
# 每个案例：keywords（含常用词）、constitution（参考证型）、syndrome（参考表现）、
# goals（调理方向）、cautions（具体注意点；统一免责声明由 _rule_based_analyze 注入）。
_RULE_CASES: List[Dict[str, Any]] = [
    {
        "keywords": ("高血糖", "血糖", "消渴"),
        "constitution": "气阴两虚、燥热内蕴",
        "syndrome": "常见口干多饮、乏力、易饥、舌红少津等表现。",
        "goals": ["辅助调节餐后血糖波动", "益气养阴、健脾固本", "兼顾抗氧化、保护胰岛β细胞功能"],
        "cautions": ["脾胃虚寒者不宜久服寒凉之品", "正在使用降糖药物者，食疗不可替代药物"],
    },
    {
        "keywords": ("高血压", "血压"),
        "constitution": "肝肾阴虚、肝阳上亢",
        "syndrome": "常见头晕耳鸣、急躁易怒、腰膝酸软等表现。",
        "goals": ["平肝潜阳、滋养肝肾", "改善血管内皮功能", "减少钠负荷"],
        "cautions": ["正在服用降压药者不可自行停药", "头晕剧烈或伴恶心呕吐应及时就医"],
    },
    {
        "keywords": ("失眠", "睡眠", "助眠"),
        "constitution": "心脾两虚、阴虚火旺",
        "syndrome": "常见入睡困难、多梦易醒、心悸健忘等表现。",
        "goals": ["养心安神、滋阴清热", "调节神经递质平衡", "改善日间精力与认知功能"],
        "cautions": ["长期严重失眠建议就医排查", "睡前避免咖啡因与剧烈运动"],
    },
    {
        "keywords": ("尿酸", "痛风"),
        "constitution": "湿热内蕴、脾肾亏虚",
        "syndrome": "常见关节肿痛、口苦黏腻、尿黄等表现。",
        "goals": ["清热利湿、通络止痛", "减少尿酸生成", "促进尿酸排泄"],
        "cautions": ["急性痛风发作期应就医规范治疗", "高嘌呤饮食需严格控制"],
    },
    {
        "keywords": ("减肥", "肥胖"),
        "constitution": "痰湿体质、脾虚湿盛",
        "syndrome": "常见体胖乏力、腹部肥满、口中黏腻等表现。",
        "goals": ["健脾利湿、化痰降浊", "调节肠道菌群", "增强饱腹感"],
        "cautions": ["科学减重需结合饮食与运动", "病理性肥胖应就医评估"],
    },
    {
        "keywords": ("疲劳", "乏力", "精力差", "没精神", "总是累", "容易累", "倦怠"),
        "constitution": "气虚质（脾气虚为主）",
        "syndrome": "常见神疲乏力、少气懒言、食欲不振、饭后困倦等表现。",
        "goals": ["健脾益气、升提精力", "补充优质蛋白与B族维生素", "改善能量代谢与肌肉耐力"],
        "cautions": ["疲劳持续加重或伴消瘦、发热等应及时就医排查", "避免过度劳累，保证充足睡眠"],
    },
    {
        "keywords": ("免疫力", "易感冒", "经常感冒", "反复感冒", "抵抗力差", "容易生病", "免疫低"),
        "constitution": "气虚质（卫外不固）",
        "syndrome": "常见平素怕风、自汗、易感冒、感冒后迁延难愈等表现。",
        "goals": ["益气固表、增强卫外功能", "调节免疫球蛋白水平", "补充锌、硒、维生素C等免疫营养素"],
        "cautions": ["反复感染或伴发热不退应及时就医", "感冒急性期应以休息和对症处理为主"],
    },
    {
        "keywords": ("消化不良", "胃胀", "脾胃虚弱", "腹胀", "不消化", "积食", "没胃口", "食欲差", "反酸", "嗳气"),
        "constitution": "脾胃气虚、运化失健",
        "syndrome": "常见胃脘胀满、食后加重、食欲不振、大便不成形等表现。",
        "goals": ["健脾和胃、消食导滞", "促进胃肠蠕动与消化酶分泌", "修复胃黏膜屏障"],
        "cautions": ["长期胃痛、黑便、进行性消瘦应及时就医", "避免生冷油腻与暴饮暴食"],
    },
    {
        "keywords": ("湿气", "舌苔厚腻", "大便黏腻", "大便粘", "身体沉重", "困重", "头面出油", "湿疹"),
        "constitution": "湿热质/痰湿质",
        "syndrome": "常见身体困重、舌苔厚腻、大便黏滞不爽、口中黏腻等表现。",
        "goals": ["健脾祛湿、清热利湿", "调节肠道菌群与水液代谢", "减少高糖高脂饮食负担"],
        "cautions": ["湿热与寒湿调理方向不同，建议面诊辨证", "持续浮肿或尿量异常应及时就医"],
    },
    {
        "keywords": ("熬夜", "眼睛干涩", "眼干", "视力模糊", "视疲劳", "干眼", "黑眼圈"),
        "constitution": "肝肾阴虚",
        "syndrome": "常见眼目干涩、视物昏花、口干、腰酸、睡眠浅等表现。",
        "goals": ["滋补肝肾、养肝明目", "补充维生素A、叶黄素、花青素", "改善泪膜稳定与视细胞营养"],
        "cautions": ["长期眼干伴视力骤降应及时眼科就诊", "减少连续用屏时间，规律作息"],
    },
    {
        "keywords": ("便秘", "排便困难", "大便干结", "大便干燥", "几天不排便"),
        "constitution": "肠燥津亏、气虚推动无力",
        "syndrome": "常见大便干结、排便费力、数日一行、腹胀等表现。",
        "goals": ["润肠通便、益气增液", "补充膳食纤维与水分", "调节肠道菌群、促进肠蠕动"],
        "cautions": ["便秘伴剧烈腹痛、便血、消瘦应及时就医", "避免长期依赖刺激性泻药"],
    },
    {
        "keywords": ("脱发", "掉发", "头发干枯", "发质差", "白发", "发量少"),
        "constitution": "肝肾亏虚、精血不足",
        "syndrome": "常见头发稀疏、干枯分叉、早白、伴腰膝酸软等表现。",
        "goals": ["滋补肝肾、养血生发", "补充蛋白质、铁、锌、生物素", "改善头皮微循环与毛囊营养"],
        "cautions": ["短期内大量脱发或头皮出现斑秃应就医评估", "保持头皮清洁，避免过度烫染"],
    },
    {
        "keywords": ("气血不足", "面色苍白", "月经量少", "经量少", "手脚冰凉", "头晕眼花", "唇甲淡白", "贫血"),
        "constitution": "气血两虚",
        "syndrome": "常见面色萎黄或苍白、头晕乏力、月经量少色淡、手足不温等表现。",
        "goals": ["益气养血、健脾生血", "补充铁、叶酸、维生素B12", "改善血红蛋白合成与微循环"],
        "cautions": ["月经量过少或闭经应妇科就诊评估", "孕期及经期调理需在医师指导下进行"],
    },
    {
        "keywords": ("口干口苦", "上火", "口腔溃疡", "长痘", "口臭", "咽喉肿痛", "牙龈肿痛", "易怒"),
        "constitution": "阴虚火旺/肝胆湿热",
        "syndrome": "常见口干口苦、口腔溃疡反复、面生痤疮、烦躁易怒等表现。",
        "goals": ["滋阴降火、清利肝胆湿热", "补充B族维生素与抗氧化物", "减少辛辣刺激与高糖饮食"],
        "cautions": ["反复口腔溃疡或伴发热应及时就医", "清热类食材不宜长期过量食用"],
    },
    {
        "keywords": ("腰膝酸软", "腰酸", "腿软", "膝盖酸软", "腰痛", "夜尿多", "耳鸣", "肾虚"),
        "constitution": "肾虚（肾精不足/肾气不固）",
        "syndrome": "常见腰膝酸软、乏力、夜尿增多、耳鸣、畏寒或五心烦热等表现。",
        "goals": ["补肾益精、强腰健骨", "补充钙、维生素D与优质蛋白", "改善骨代谢与肌肉支撑力"],
        "cautions": ["剧烈腰痛或伴血尿、发热应尽快就医", "补肾食材需区分肾阴虚/肾阳虚，建议面诊辨证"],
    },
]

# ── 负向排除词（P1-T5/P1-B4）：案例关键词 → 排除词列表 ──
# 命中正向关键词但文本同时含排除词时，不匹配该案例，避免反向/工具类误命中。
_NEGATIVE_KEYWORDS: Dict[str, List[str]] = {
    "血压": ["低血压", "血压计", "血压仪", "量血压"],
    "血糖": ["低血糖", "血糖仪", "测血糖"],
    "睡眠": ["睡眠呼吸暂停", "睡眠监测"],
    "减肥": ["减肥药"],
}

# ── 知识查询关键词（命中即跳过辨证引擎，不输出「体质倾向」） ──
# 当用户询问药材知识、配伍禁忌、药性分析等而非个人健康调理时，辨证引擎不应触发
_KNOWLEDGE_QUERY_KEYWORDS: List[str] = [
    "配伍", "相畏", "相杀", "相恶", "相反", "七情",
    "能不能一起", "可以一起", "同用", "同服", "搭配", "搭配禁忌",
    "药性", "性味", "归经", "功效", "功效成分",
    "是什么", "什么药", "有什么作用", "怎么用", "怎么吃",
    "剂量", "用量", "食用方法",
    "藜芦", "人参", "甘草", "大戟", "甘遂", "海藻", "附子",
    "十八反", "十九畏",
]

# ── 来源名称映射：将内部文件名转换为用户友好的引用 ──
_SOURCE_NAME_MAP: Dict[str, str] = {
    "food_safety_regulations.md": "食品安全国家标准",
    "food_safety_regulations": "食品安全国家标准",
    "tcm_herb_encyclopedia.md": "中华本草",
    "tcm_herb_encyclopedia": "中华本草",
    "herb_dose_limits.md": "中药剂量规范",
    "herb_dose_limits": "中药剂量规范",
    "compatibility_rules.md": "中药配伍禁忌",
    "compatibility_rules": "中药配伍禁忌",
    "dietary_guidelines.md": "中国居民膳食指南",
    "dietary_guidelines": "中国居民膳食指南",
    "knowledge.md": "知识库",
    "herb_database.md": "中药数据库",
    "herb_database": "中药数据库",
    "traditional_formula.md": "传统方剂典籍",
    "traditional_formula": "传统方剂典籍",
    "nutrient_db.md": "营养成分数据库",
    "nutrient_db": "营养成分数据库",
    "efficacy_db.md": "功效成分数据库",
    "efficacy_db": "功效成分数据库",
    "molecular_mechanism.md": "分子机制研究",
    "molecular_mechanism": "分子机制研究",
}


def _clean_source(source: str) -> str:
    """将内部文件名转换为用户友好的引用名称"""
    if not source:
        return ""
    # 精确匹配
    if source in _SOURCE_NAME_MAP:
        return _SOURCE_NAME_MAP[source]
    # 尝试去掉 .md 后缀
    base = source.replace(".md", "")
    if base in _SOURCE_NAME_MAP:
        return _SOURCE_NAME_MAP[base]
    # 尝试匹配已知前缀
    for key, value in _SOURCE_NAME_MAP.items():
        if source.startswith(key):
            return value
    # 无法映射时，去掉路径和扩展名，保留可读部分
    cleaned = re.sub(r"\.md$", "", source)
    cleaned = re.sub(r"^[\w/\\-]+/", "", cleaned)  # 去掉目录前缀
    cleaned = cleaned.strip(" ()（）")
    return cleaned if cleaned else source


# ── 设备/工具/指标词（P1-B4）：命中即视为知识查询，跳过辨证 ──
# 优先于健康词豁免判断，避免「血压计怎么用」「血糖仪怎么校准」「睡眠监测app怎么用」
# 因含健康词（血压/血糖/睡眠）而被误判为个人调理场景。
# 注意：仅「具体设备名词/校准」做无条件排除；「怎么用/怎么操作」等泛化词若出现在
# 短健康查询（如「湿气重怎么用食疗调理」）中仍是调理场景，故只对 >30 字长查询生效。
_DEVICE_KEYWORDS: List[str] = [
    "血压计", "血糖仪", "体温计", "血氧仪", "睡眠监测", "体脂秤",
    "说明书", "怎么校准",
]
# >30 字长查询中视为知识意图的泛化用法词
_LONG_QUERY_DEVICE_KEYWORDS: List[str] = [
    "怎么用", "怎么操作", "使用步骤", "怎么调试",
]


def _is_knowledge_query(query: str) -> bool:
    """判断查询是否为知识查询（非个人健康调理）"""
    # 设备/工具词优先排除：无论查询长短，含具体设备名词/校准词一律视为知识查询
    if any(dk in query for dk in _DEVICE_KEYWORDS):
        return True
    # 短查询（<=30字）且包含知识查询关键词 → 知识查询
    if len(query) <= 30:
        for kw in _KNOWLEDGE_QUERY_KEYWORDS:
            if kw in query:
                # 但同时包含健康症状关键词 → 仍然是健康调理场景
                health_keywords = ("高血糖", "血糖", "高血压", "血压", "失眠", "睡眠",
                                  "减肥", "肥胖", "尿酸", "痛风", "疲劳", "精力",
                                  "免疫", "抗氧化", "肝脏", "消化", "肠胃",
                                  "心悸", "气短", "乏力", "面色", "舌", "脉",
                                  "体质", "调理", "食疗")
                if not any(hk in query for hk in health_keywords):
                    return True
    # >30 字长查询：含设备/说明书/校准/泛化用法词 → 视为知识查询跳过辨证（P1-B4）
    if len(query) > 30 and any(dk in query for dk in _LONG_QUERY_DEVICE_KEYWORDS):
        return True
    return False


# 证据分级说明
EVIDENCE_LEVELS = ["国家标准/权威目录", "临床研究", "动物实验", "体外研究", "计算预测"]


def _build_urgent_referral(kw: str) -> Dict[str, Any]:
    """构造急重症转诊结构（engine=urgent_referral）。

    供 analyze_dialectics 入口检查与 _rule_based_analyze 第二道扫描共用，
    保证降级路径下急症描述也绝不输出慢性调理证型。
    """
    return {
        "engine": "urgent_referral",
        "urgent": True,
        "constitution_tendency": "",
        "syndrome_points": "",
        "regulation_goals": [],
        "evidence": [],
        "cautions": ["本建议为辅助调理，不能替代医师诊断与治疗"],
        "referral_message": (
            f"您的描述包含「{kw}」等可能属于急重症的表现，请立即就医，"
            f"不要依赖食疗调理。本建议为辅助调理，不能替代医师诊断与治疗。"
        ),
    }


def _case_matches(case: Dict[str, Any], query: str) -> bool:
    """关键词正匹配 + 负向排除（P1-T5/P1-B4）。

    例：「低血压怎么办」含「血压」但被「低血压」排除，不命中高血压案例；
        「血压计怎么用」含「血压」但被「血压计」排除。
    """
    for k in case["keywords"]:
        if k in query:
            negatives = _NEGATIVE_KEYWORDS.get(k, [])
            if not any(neg in query for neg in negatives):
                return True
    return False


def _build_rule_result(matched: List[Dict[str, Any]]) -> Dict[str, Any]:
    """将命中的规则案例合并为降级辨证输出（P1-B5 多症状组合）。

    - 最多合并 3 个案例；constitution 用第一个命中证型 + 「兼见」第二个证型；
    - regulation_goals / cautions 做并集去重；
    - 统一前置免责声明（P1-T4）；
    - 证型措辞改为「常见证型参考/多与……相关（以面诊为准）」避免个体化误导（P1-T1）；
    - evidence 增加「内置规则库生成，不构成诊断」合规条目（P1-T3）。
    """
    first = matched[0]
    if len(matched) == 1:
        constitution = first["constitution"]
        syndrome = first["syndrome"]
    else:
        second = matched[1]
        constitution = f"{first['constitution']}，兼见{second['constitution']}"
        syndrome = f"{first['syndrome']}{second['syndrome']}"

    goals: List[str] = []
    cautions: List[str] = []
    for case in matched:
        for g in case["goals"]:
            if g not in goals:
                goals.append(g)
        for c in case["cautions"]:
            if c not in cautions:
                cautions.append(c)

    # P1-T4：统一前置免责声明（去重）
    disclaimers = ["本建议为辅助调理，不能替代医师诊断与治疗", "个体差异较大，建议结合面诊辨证论治"]
    cautions = disclaimers + [c for c in cautions if c not in disclaimers]
    if len(matched) >= 2:
        multi_note = "基于关键词匹配到多个调理方向，建议补充更多症状信息以便精准辨证"
        if multi_note not in cautions:
            cautions.append(multi_note)

    return {
        "engine": "rule_engine_fallback",
        "urgent": False,
        "constitution_tendency": f"常见证型参考：{constitution}（以面诊为准）",
        "syndrome_points": (
            f"根据中医常见分型，本类问题多与{constitution}相关。"
            f"{syndrome}具体证型需面诊辨证。"
        ),
        "regulation_goals": goals,
        "evidence": [
            {
                "claim": "以下调理方向基于传统中医食疗经验整理，需结合现代研究进一步验证。",
                "level": "传统经验整理",
                "source": "内置规则知识库（降级）",
                "authoritative": False,
            },
            {
                "claim": "本结果由内置规则库生成，仅作传统经验参考，不构成诊断。",
                "level": "传统经验整理",
                "source": "内置规则知识库（降级）",
                "authoritative": False,
            },
        ],
        "cautions": cautions,
        "referral_message": "",
    }


def _rule_based_analyze(query: str) -> Dict[str, Any]:
    """规则引擎降级：基于关键词查表。

    P0-1（2026-11-05）：函数开头增加第二道急重症扫描——即使入口检查被绕过，
    降级路径也绝不把「胸闷/胸口闷/心慌」等 ACS 等价症状当作失眠等慢性调理输出。
    """
    # 第二道急重症扫描（安全底线：宁转诊、勿误判）
    for kw in URGENT_KEYWORDS:
        if kw in query:
            return _build_urgent_referral(kw)

    # 多案例组合匹配（P1-B5）：收集最多 3 个命中案例
    matched: List[Dict[str, Any]] = []
    for case in _RULE_CASES:
        if _case_matches(case, query):
            matched.append(case)
            if len(matched) >= 3:
                break

    if matched:
        return _build_rule_result(matched)

    # 未命中兜底（保留免责声明；证据等级改为「通用健康建议」，避免误导为权威依据）
    return {
        "engine": "rule_engine_fallback",
        "urgent": False,
        "constitution_tendency": "暂无法从描述中明确辨识，建议提供更多症状细节。",
        "syndrome_points": "未命中内置辨证知识，输出为通用调理方向。",
        "regulation_goals": ["均衡饮食，规律作息", "适度运动", "结合个人体质选择食材"],
        "evidence": [
            {
                "claim": "通用健康生活方式建议。",
                "level": "通用健康建议",
                "source": "内置规则知识库（降级）",
                "authoritative": False,
            },
            {
                "claim": "本结果由内置规则库生成，仅作传统经验参考，不构成诊断。",
                "level": "传统经验整理",
                "source": "内置规则知识库（降级）",
                "authoritative": False,
            },
        ],
        "cautions": ["本建议为辅助调理，不能替代医师诊断与治疗", "个体差异较大，建议结合面诊辨证论治"],
        "referral_message": "",
    }


async def _retrieve_rag(query: str, top_k: int = 3, user_id: Optional[str] = None) -> List[Dict[str, str]]:
    """检索 RAG 知识库（失败时静默返回空列表）

    Args:
        query: 检索查询
        top_k: 返回知识块上限
        user_id: 租户过滤（P0-4）。调用方从请求取当前认证用户 id 传入；
            拿不到时传 None（保持全局检索的兼容行为），但绝不能传他租户的 id。
    """
    try:
        from app.services.ai.rag.rag_service import rag_service

        result = await rag_service.augment_query(query, top_k=top_k, user_id=user_id)
        chunks = []
        for c in result.chunks:
            source = c.chunk.metadata.get("source", "unknown")
            chunks.append({
                "content": c.chunk.content[:500],
                "source": source,
                "display_name": get_display_name(source),
            })
        return chunks
    except Exception as e:
        logger.warning(f"[Dialectics] RAG 检索不可用: {e}")
        return []


async def _llm_analyze(query: str, rag_chunks: List[Dict[str, str]], user_id: Optional[str] = None) -> Dict[str, Any]:
    """调用 LLM 进行辨证分析（结构化 JSON 输出）

    优先使用用户级 LLM 服务（正确模型，如 agnes-3.0-flash），
    用户未配置密钥或不可用时回退全局服务，避免空模型名导致 400。
    """
    from app.services.llm_service import LLMMessage, LLMService, llm_service

    svc = None
    if user_id:
        try:
            svc = await LLMService.get_user_service(int(user_id))
        except Exception:
            svc = None
    if svc is None or not getattr(svc, "is_available", False):
        svc = llm_service

    if not svc.is_available:
        raise RuntimeError("LLM 服务未配置")

    rag_text = ""
    if rag_chunks:
        rag_text = "\n".join(
            f"- [{c.get('display_name') or c['source']}] {c['content']}" for c in rag_chunks[:3]
        )

    system_prompt = (
        "你是一位严谨的药食同源调理顾问，擅长中医体质辨识与现代营养学的交叉分析。\n"
        "你的输出必须遵守以下边界：\n"
        "1. 只描述「体质倾向」「传统食用习惯」「现代研究提示」，不作出疾病诊断，不宣称治疗功效。\n"
        "2. 涉及功效描述时，必须区分证据等级（国家标准/临床研究/动物实验/体外研究/计算预测）。\n"
        "3. 始终强调：本建议为辅助调理，不能替代医师诊断与治疗。\n"
        "4. 来源引用必须使用用户友好的名称（如《中国药典》《中华本草》《食品安全国家标准》），"
        "不要输出内部文件名（如 .md 文件路径）。\n"
        "关于各字段的严格定义：\n"
        "- constitution_tendency：用户个人的健康体质倾向（如气虚质、湿热质、痰湿质），"
        "不是对查询话题的描述。如果用户未提供足够症状信息，输出「待用户提供更多症状细节以判断体质」。\n"
        "- syndrome_points：基于用户症状的辨证要点，必须是中医证候分析（如气阴两虚、湿热内蕴），"
        "不是对药材配伍或功效的描述。\n"
        "- regulation_goals：针对用户体质的健康调理方向（如益气养阴、健脾利湿），"
        "不是配伍禁忌或用药安全建议。\n"
        "- evidence 中的 source 字段：使用用户可理解的引用名称（如《中国药典》《中华本草》"
        "《食品安全国家标准》《中国居民膳食指南》），不要使用 .md 文件名或内部路径。\n"
        "关于 urgent 字段的严格判定规则：\n"
        "- 只有出现胸痛、呼吸困难、意识模糊、昏迷、大出血、剧烈腹痛、持续高热不退等急性危重表现时，才将 urgent 置为 true。\n"
        "- 普通慢性调理问题（如血压偏高、血糖偏高、失眠、疲劳、肥胖、尿酸偏高、关节酸胀等）一律 urgent=false，正常给出调理建议。\n"
        "请严格输出 JSON 对象，不要包含额外文字。字段：\n"
        "{\n"
        '  "constitution_tendency": "体质倾向一句话描述",\n'
        '  "syndrome_points": "辨证要点简述",\n'
        '  "regulation_goals": ["调理方向1", "调理方向2", "调理方向3"],\n'
        '  "evidence": [{"claim": "结论", "level": "证据等级", "source": "用户友好的引用名称"}],\n'
        '  "cautions": ["注意事项1", "注意事项2"],\n'
        '  "urgent": false\n'
        "}"
    )

    user_prompt = f"用户描述：{query}"
    if rag_text:
        user_prompt += f"\n\n可参考的知识片段（仅作参考，需甄别）：\n{rag_text}"

    messages = [
        LLMMessage(role="system", content=system_prompt),
        LLMMessage(role="user", content=user_prompt),
    ]

    resp = await svc.chat(
        messages,
        response_format={"type": "json_object"},
        temperature=0.3,
    )

    content = resp.content or ""
    # 鲁棒 JSON 提取
    match = re.search(r"\{.*\}", content, re.S)
    if not match:
        raise ValueError("LLM 输出缺少 JSON 对象")
    parsed = json.loads(match.group(0))

    return {
        "engine": "llm_rag",
        "urgent": bool(parsed.get("urgent", False)),
        "constitution_tendency": str(parsed.get("constitution_tendency", "")).strip() or "（未提供）",
        "syndrome_points": str(parsed.get("syndrome_points", "")).strip(),
        "regulation_goals": [str(g).strip() for g in parsed.get("regulation_goals", []) if str(g).strip()],
        "evidence": [
            {
                "claim": str(e.get("claim", "")).strip(),
                "level": str(e.get("level", "")).strip() or "计算预测",
                "source": _clean_source(str(e.get("source", "")).strip()),
            }
            for e in parsed.get("evidence", [])
            if isinstance(e, dict) and str(e.get("claim", "")).strip()
        ],
        "cautions": [str(c).strip() for c in parsed.get("cautions", []) if str(c).strip()],
        "referral_message": (
            "您的描述包含可能属于急重症的表现，请立即就医，不要依赖食疗调理。"
            if parsed.get("urgent")
            else ""
        ),
        # P3-B-usage：暴露 LLM token 用量，供 orchestrator 写入 ai_bot_usage
        "_token_usage": {
            "prompt_tokens": int((resp.usage or {}).get("prompt_tokens", 0)),
            "completion_tokens": int((resp.usage or {}).get("completion_tokens", 0)),
        },
    }


async def analyze_dialectics(query: str, db: Optional[Any] = None, user_id: Optional[str] = None) -> Dict[str, Any]:
    """
    辨证分析统一入口。

    Args:
        query: 用户症状/问题描述。
        db: 可选数据库会话（供后续 RAG/检索实现使用；当前内部实现暂不依赖）。
        user_id: 租户过滤（P0-4）。调用方从请求取当前认证用户 id 传入；
            拿不到时传 None（保持全局检索的兼容行为），但绝不能传他租户的 id。

    优先级：
    1. 急重症关键词 → urgent_referral（不调用 LLM）
    2. LLM + RAG → llm_rag
    3. 规则引擎 → rule_engine_fallback（明确标注降级）
    """
    query = (query or "").strip()
    if not query:
        query = "用户未提供具体描述"

    # 1. 急重症拒绝（P0-1：与 _rule_based_analyze 第二道扫描共用同一构造器）
    for kw in URGENT_KEYWORDS:
        if kw in query:
            return _build_urgent_referral(kw)

    # 1.5. P0 修复：知识查询场景跳过辨证引擎
    # 当用户询问药材知识/配伍禁忌/药性分析时，不输出「体质倾向」和「调理方向」
    if _is_knowledge_query(query):
        logger.info(f"[Dialectics] 知识查询场景，跳过辨证引擎: {query[:50]}")
        return {
            "engine": "knowledge_query_skip",
            "urgent": False,
            "constitution_tendency": "",
            "syndrome_points": "",
            "regulation_goals": [],
            "evidence": [],
            "cautions": ["本建议为辅助调理，不能替代医师诊断与治疗"],
            "referral_message": "",
        }

    # 2. LLM + RAG（P1-B1：RAG 与 LLM 超时解耦）
    # RAG 只是增强项：RAG 超时/失败 → 以空列表继续调用 LLM（LLM prompt 已支持无 RAG 参考），
    # 绝不让 RAG 的慢/不可用阻断 LLM 辨证；仅当 LLM 本身失败/超时时才降级规则引擎。
    rag_chunks: List[Dict[str, str]] = []
    try:
        rag_chunks = await asyncio.wait_for(
            _retrieve_rag(query, user_id=user_id),
            timeout=_DIALECTICS_RAG_TIMEOUT,
        )
    except asyncio.TimeoutError:
        logger.warning(
            f"[Dialectics] RAG 检索超时（>{_DIALECTICS_RAG_TIMEOUT}s），"
            f"继续调用 LLM（无 RAG 参考）"
        )
    except Exception as e:
        logger.warning(f"[Dialectics] RAG 检索失败，继续调用 LLM（无 RAG 参考）: {e}")

    try:
        result = await asyncio.wait_for(
            _llm_analyze(query, rag_chunks, user_id=user_id),
            timeout=_DIALECTICS_LLM_TIMEOUT,
        )
        logger.info(f"[Dialectics] LLM 辨证完成 engine=llm_rag urgent={result['urgent']}")
        return result
    except asyncio.TimeoutError:
        logger.warning(
            f"[Dialectics] 辨证 LLM 超时（>{_DIALECTICS_LLM_TIMEOUT}s），降级规则引擎"
        )
    except Exception as e:
        logger.warning(f"[Dialectics] LLM 辨证不可用，降级规则引擎: {e}")

    # 3. 规则引擎降级（含第二道急重症扫描）
    result = _rule_based_analyze(query)
    logger.info("[Dialectics] 规则引擎降级输出 engine=rule_engine_fallback")
    return result
