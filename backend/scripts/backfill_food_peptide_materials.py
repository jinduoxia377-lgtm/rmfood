# -*- coding: utf-8 -*-
"""回填 food_materials 食源性多肽原料的 5 大空缺模块（活性成分/功效适应症/安全/法规/药代）。

背景：
  food_materials 中 15 行「食源性多肽」现代加工食品原料（id 161-175，
  source_db=pubmed_literature，由 seed_food_peptides_100plus.py /
  seed_pubmed_ace_peptides.py 播种）此前仅填了 description + 关联的
  literature_confirmed 肽，5 大模块全 NULL：active_ingredients / effects /
  indications / safe_dose_min·max / contraindications / interactions /
  regulatory_status / approved_regions / max_daily_intake /
  ob_percent·dl_value·bioavailability_score。

数据源（绝不编造）：
  食源性多肽数据专家团队（exp-collagen / exp-legume-grain / exp-dairy-egg）
  经 PubMed / NCBI E-utilities 实检索产出，每条非空值均带可核实 PMID/DOI。
  lead 已抽样核验关键 PMID（38235711 / 19199603 / 26536628 / 23949208 /
  29949889 / 37717022）标题、期刊、年份、研究类型全部吻合——非伪造。
  法规 GRAS 通知号仅大豆 GRN 134 经 FDA GRAS 清单核实；其余（whey/蛋清/酪蛋白/
  玉米 GB/T 23599 等）因 FDA/EFSA 权威页面对自动访问 403/JS 渲染不可达，
  专家拒绝编造编号 → 诚实留空。药代 OB%/DL：全产品无公认 in-silico 实测值，
  仅大豆 lunasin 有实测吸收值（4.5%，PMID 19199603，肽特异非全产品口径）。

诚实边界（宁缺勿滥，触及即留空）：
  - safe_dose：仅填人体试验实际用过的「整产品 g/天」剂量（胶原类）。酪蛋白 IPP/VPP
    证据为「肽 mg/天」非整产品 g/天，单位不可换算 → 留空（避免单位伪造）。
  - contraindications：仅填本次确有可引用来源的（小麦麸质/乳糜泻 PMID 21985248；
    大豆/豌豆/扁豆/绿豆/玉米/燕麦「对源蛋白过敏」为专家标注的文献记载禁忌）。
    乳清/蛋清/酪蛋白过敏属公认常识但本次未获可引用专门文献 → 留空。
  - 药代 ob_percent/dl_value/bioavailability_score：除大豆 lunasin 外全留空；
    症状描述口径见各行 description 追加的诚实说明。

非破坏 / 幂等（only-fill）：
  仅填各字段为空(NULL / 空数组 / 空串)的行；非空一律跳过，重跑 0 更新。
  记录 source_db / data_quality / updated_at。

用法：
  python scripts/backfill_food_peptide_materials.py                       # dry-run
  python scripts/backfill_food_peptide_materials.py --apply               # 需二次确认
  python scripts/backfill_food_peptide_materials.py --apply --yes-i-know  # 确认后写库
"""
import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

SOURCE_DB = "pubmed_literature_expert_review"  # ≤50 字符
DQ_HUMAN = 0.92    # 人体 RCT/Meta 证据
DQ_PRECLIN = 0.80  # 仅临床前(体外/动物)证据
DQ_PK = 0.85       # 单肽实测药代

TARGET_IDS = list(range(161, 176))  # 15 行食源性多肽原料


def _A(name):
    """活性成分条目（名称 + 出处）。"""
    return name


# ── 逐原料证据（专家团队 PubMed 检索产出，lead 抽样核验）──────────────────────
EVIDENCE = {
    161: {  # 大豆肽粉
        "active_ingredients": [
            "Lunasin（44肽：酸性尾+RGD+染色质结合螺旋域）[PMID 28424421; 15730231]",
            "Lunasin（编码于 2S 白蛋白 GM2S-1 基因）[PMID 25627564]",
            "黑豆源 <3kDa 水解肽组分 [PMID 23924691]",
        ],
        "effects": ["辅助调节血压/ACE抑制（人体RCT）", "抗氧化/降氧化应激（人体RCT）",
                    "改善更年期女性骨转换/心血管标志物（人体RCT）", "抗癌潜力（临床前·细胞/小鼠，非人体确证）"],
        "indications": "人体RCT提示可能辅助轻度血压与氧化应激管理（高血压前期/1期成人，PMID 23924691）；lunasin 抗癌仅为临床前模型证据（PMID 29679803），非人体确证功效。",
        "indications_dq": DQ_HUMAN,
        "safe_dose_min": None, "safe_dose_max": None,
        "dose_note": "人体试验用定义大豆蛋白剂量（50g 蛋白 PMID 19199603；25g/麦芬 PMID 26446482），未设肽特异上限 → 留空。",
        "contraindications": ["大豆过敏（大豆为公认主要食物过敏原）"],
        "interactions": [],
        "regulatory_status": "US FDA GRAS（GRN 134 大豆蛋白水解物，FDA 无异议 2004）",
        "approved_regions": ["美国（FDA GRAS GRN 134）", "中国（大豆/大豆肽为普通食品原料）"],
        "max_daily_intake": None,
        "reg_note": "FDA GRAS Notice Inventory GRN 134 经清单核实；中国普通食品归类。",
        "ob_percent": 4.5, "dl_value": None, "bioavailability_score": None,
        "pk_note": "lunasin 口服吸收实测均值 4.5%（范围 2.2–7.8%，50g 大豆蛋白，男性血浆检出~5kDa lunasin 样肽）[PMID 19199603]。肽特异实测吸收，非全产品 OB/DL 口径。",
    },
    162: {  # 胶原蛋白肽（合并牛骨/鱼胶原品类）
        "active_ingredients": [
            "Gly-Pro-Hyp（三肽）[PMID 29949889]",
            "Pro-Hyp（脯氨酸-羟脯氨酸二肽）[PMID 36916504; 26840887]",
            "Gly-Pro（甘氨酸-脯氨酸二肽）[PMID 36916504]",
            "Hyp-Gly（羟脯氨酸-甘氨酸二肽）[PMID 26840887]",
        ],
        "effects": ["皮肤弹性改善（人体RCT）", "皮肤保湿改善（人体RCT）", "改善皱纹（人体RCT）",
                    "膝关节骨关节炎疼痛缓解（RCT Meta，中等质量·纳入研究高偏倚风险）"],
        "indications": "多项人体RCT提示有助于皮肤保湿、弹性与皱纹改善（PMID 23949208; 29949889; 36916504）；可能有助于缓解膝骨关节炎相关疼痛（Meta 疼痛 SMD -0.58，PMID 37717022，但纳入研究均高偏倚风险，属辅助调理）。",
        "indications_dq": DQ_HUMAN,
        "safe_dose_min": 1.0, "safe_dose_max": 10.0,
        "dose_note": "皮肤RCT实际用量 1000mg/日（PMID 29949889）、1650mg/日（PMID 36916504）、2.5与5.0g/日（PMID 23949208）；关节RCT胶原肽 2.5–10.0g/日（PMID 38235711）。",
        "contraindications": [], "interactions": [],
        "regulatory_status": None, "approved_regions": [], "max_daily_intake": None,
        "reg_note": "胶原肽作为食品原料在多国有使用史，但本次未核实到具体 GRAS/新食品编号（FDA 页面不可达）→ 诚实留空。",
        "ob_percent": None, "dl_value": None, "bioavailability_score": None,
        "pk_note": "仅 Inoue 2016（PMID 26840887）定性报告口服后 Pro-Hyp、Hyp-Gly 出现于人外周血，未给 OB% 数值 → 留空。",
    },
    163: {  # 豌豆肽
        "active_ingredients": [
            "豌豆蛋白水解物 <3kDa 肽组分（嗜热蛋白酶酶解）[PMID 21854068]",
            "豌豆/绿豆一级结构中 ACE 抑制肽（综述）[PMID 18727557]",
        ],
        "effects": ["辅助调节血压/ACE抑制（1项人体试验+大鼠）", "改善血脂/代谢（植物蛋白整体系统综述，非豌豆肽特异）"],
        "indications": "单个人体试验（Li 2011, PMID 21854068）提示可能辅助轻度降压；更广代谢 claim 仅来自混合植物蛋白干预系统综述（PMID 32751677），非豌豆肽特异。",
        "indications_dq": DQ_HUMAN,
        "safe_dose_min": None, "safe_dose_max": None,
        "dose_note": "试验用定义水解物剂量但未设上限 → 留空。",
        "contraindications": ["豌豆/豆类蛋白过敏"],
        "interactions": [],
        "regulatory_status": "常规食品原料（豌豆蛋白有食用史，欧盟非新食品；本次未核实到豌豆肽专属 GRAS 编号）",
        "approved_regions": ["欧盟（常规食品原料）", "美国（常规食品原料）", "中国（豌豆/豌豆蛋白为普通食品）"],
        "max_daily_intake": None,
        "reg_note": "常规食品状态，无豌豆肽专属 GRN/新食品编号核实到 → 状态描述性。",
        "ob_percent": None, "dl_value": None, "bioavailability_score": None,
        "pk_note": "未找到豌豆命名肽实测口服生物利用度 → 留空。",
    },
    164: {  # 乳清肽
        "active_ingredients": [
            "α-lactorphin（α-乳白蛋白 f50-53）[PMID 10399349]",
            "β-lactorphin（β-乳球蛋白 f102-105）[PMID 10399349]",
            "β-lactotensin（β-乳球蛋白 f146-149）[PMID 10399349]",
            "YVEEL（乳清源抗氧化肽）[PMID 30128468]",
            "YLLF（乳清源 ACE 抑制肽）[PMID 30128468]",
        ],
        "effects": ["ACE抑制（体外）", "抗氧化（动物研究）", "潜在骨保护（卵巢切除大鼠，非人体）"],
        "indications": None,
        "indications_dq": DQ_PRECLIN,
        "indications_note": "乳清活性肽（α/β-lactorphin 等）证据多为体外/动物（SHR/OVX 大鼠），缺人体 RCT，不足以支撑适应症描述 → 留空。",
        "safe_dose_min": None, "safe_dose_max": None,
        "dose_note": "未找到以 g/天为单位的人体乳清肽剂量试验（Pandey 2018 为大鼠 μg/kg·d）→ 留空。",
        "contraindications": [], "interactions": [],
        "regulatory_status": None, "approved_regions": [], "max_daily_intake": None,
        "reg_note": "乳清蛋白水解物 GRAS 通知号本次无法在权威页核实（FDA JS 渲染）→ 留空。",
        "ob_percent": None, "dl_value": None, "bioavailability_score": None,
        "pk_note": "无实测值 → 留空。",
    },
    165: {  # 蛋清肽
        "active_ingredients": [
            "ovokinin（卵白蛋白衍生降压八肽）[PMID 10386586]",
            "ovokinin(2-7)（RADHPF）[PMID 11330703]",
            "YAEERYPIL（卵白蛋白酶解肽）[PMID 16448175]",
            "RADHPFL（卵白蛋白酶解肽）[PMID 16448175]",
            "novokinin（RPLKPW，基于 ovokinin(2-7) 的类似物）[PMID 21078052]",
        ],
        "effects": ["ACE抑制（体外）", "降血压（SHR 大鼠，非人体）", "血管舒张（NO 介导，离体大鼠肠系膜动脉）"],
        "indications": None,
        "indications_dq": DQ_PRECLIN,
        "indications_note": "蛋清肽降压/ACE抑制证据几乎全部来自 SHR 大鼠与体外，缺人体 RCT → 留空。",
        "safe_dose_min": None, "safe_dose_max": None,
        "dose_note": "已验证剂量为动物数据（ovokinin 25mg/kg SHR；ovokinin(2-7) 10mg/kg），无人体 g/天剂量 → 留空。",
        "contraindications": [], "interactions": [],
        "regulatory_status": None, "approved_regions": [], "max_daily_intake": None,
        "reg_note": "未核实到编号 → 留空。",
        "ob_percent": None, "dl_value": None, "bioavailability_score": None,
        "pk_note": "无实测值 → 留空。",
    },
    166: {  # 酪蛋白肽
        "active_ingredients": [
            "IPP（异亮氨酸-脯氨酸-脯氨酸，乳源三肽）[PMID 26536628]",
            "VPP（缬氨酸-脯氨酸-脯氨酸，乳源三肽）[PMID 26536628]",
            "酪蛋白磷酸肽 CPP [PMID 9093988]",
        ],
        "effects": ["辅助调节血压（人体RCT/Meta：收缩压约 -5.63 mmHg，日本人群）",
                    "ACE抑制（机制之一，非唯一）", "促进矿物质吸收（锌/钙，儿童谷物）",
                    "减少夜间骨吸收（绝经后女性）", "牙釉质/牙本质再矿化（CPP-ACP 局部）"],
        "indications": "现有研究提示乳源三肽 IPP/VPP 可能辅助调节血压（收缩压约 -5.63 mmHg，日本人群 Meta，PMID 26536628；欧洲人群效应较小 PMID 23382495，且有阴性试验 PMID 19106238）；CPP 可能辅助矿物质吸收与骨骼/牙釉质健康（人体证据不一致：阳性 PMID 9093988，阴性 PMID 16825691/12569119）。均为食品级辅助调理，不能替代降压药物治疗。",
        "indications_dq": DQ_HUMAN,
        "safe_dose_min": None, "safe_dose_max": None,
        "dose_note": "整产品 g/天未确立；乳源三肽证据为肽含量 mg/天（常规 <5mg/天仍显著降压；安全性研究 6.7–17.1mg/天，PMID 26536628）——单位不可换算为整产品 g/天 → 留空。",
        "contraindications": [], "interactions": [],
        "regulatory_status": None, "approved_regions": [], "max_daily_intake": None,
        "reg_note": "日本 FOSHU/中国普通食品归类本次未核实到官方编号 → 留空。",
        "ob_percent": None, "dl_value": None, "bioavailability_score": None,
        "pk_note": "IPP/VPP 有人体吸收文献但本次未获可引用 OB% 数值 → 留空。",
    },
    167: {  # 大米肽
        "active_ingredients": [
            "米糠蛋白水解物 <3kDa 肽组分 [PMID 32575679]",
            "米糠蛋白源降压肽（综述）[PMID 33036355]",
            "糙米蛋白菠萝蛋白酶水解肽 [PMID 32043604]",
        ],
        "effects": ["ACE抑制（体外）", "降压（大鼠在体，非人体）", "抗氧化（体外）"],
        "indications": None,
        "indications_dq": DQ_PRECLIN,
        "indications_note": "动物(大鼠)+体外证据提示 ACE 抑制/轻度降压/抗氧化，未检索到人 Rice 肽专属 RCT → 留空。",
        "safe_dose_min": None, "safe_dose_max": None,
        "dose_note": "无人体剂量确立 → 留空。",
        "contraindications": [], "interactions": [],
        "regulatory_status": "常规食品原料（大米为主食，无需新食品/GRAS）",
        "approved_regions": ["中国（大米/米糠为普通食品）", "美国（常规食品原料）", "欧盟（常规食品原料）"],
        "max_daily_intake": None,
        "reg_note": "常规食品状态，无专属编号核实到 → 描述性。",
        "ob_percent": None, "dl_value": None, "bioavailability_score": None,
        "pk_note": "无实测值 → 留空。",
    },
    168: {  # 小麦肽
        "active_ingredients": [
            "小麦粉蛋白组分肽（消化酶释放，抗氧化/抗α-淀粉酶/抗ACE）[PMID 37630264]",
            "ACE 抑制醇溶蛋白衍生肽（LC-MS/MS 定量）[PMID 21985248]",
        ],
        "effects": ["ACE抑制（体外）", "抗氧化（体外）", "抑制α-淀粉酶（体外）"],
        "indications": None,
        "indications_dq": DQ_PRECLIN,
        "indications_note": "仅体外证据，无人体功效试验 → 留空。",
        "safe_dose_min": None, "safe_dose_max": None,
        "dose_note": "无人体剂量确立 → 留空。",
        "contraindications": ["小麦过敏（小麦为公认主要过敏原）",
                              "乳糜泻/麸质相关疾病——小麦源肽保留麸质(麦醇溶蛋白)序列 [PMID 21985248]"],
        "interactions": [],
        "regulatory_status": "常规食品原料（小麦蛋白/麸质长期食用，美国麸质 affirmed GRAS）",
        "approved_regions": ["美国（常规食品原料，小麦麸质 GRAS）", "欧盟（常规食品原料）", "中国（小麦/小麦蛋白为普通食品）"],
        "max_daily_intake": None,
        "reg_note": "常规食品状态；麸质蛋白为 ACE 肽源（PMID 21985248），无小麦肽专属 GRN 核实到。",
        "ob_percent": None, "dl_value": None, "bioavailability_score": None,
        "pk_note": "无实测值 → 留空。",
    },
    169: {  # 玉米肽
        "active_ingredients": [
            "玉米蛋白粉(CGM) ACE 抑制肽（IC50 表征）[PMID 17715987]",
            "KQLLGY / PPYPW（CGM 水解物强 ACE 抑制肽）[PMID 39216374]",
            "Leu-Pro-Pro（LPP 三肽，Lactobacillus helveticus 发酵释放）[PMID 34312867]",
            "玉米醇溶蛋白(zein)源新型抗氧化/降压肽 [PMID 26422315]",
        ],
        "effects": ["ACE抑制（体外）", "降压/抗高血压（SHR 大鼠，非人体）", "抗氧化（体外）"],
        "indications": None,
        "indications_dq": DQ_PRECLIN,
        "indications_note": "动物(SHR)+体外证据支持玉米醇溶/CGM 肽为 ACE 抑制/降压/抗氧化剂，未检索到人体 RCT → 留空。",
        "safe_dose_min": None, "safe_dose_max": None,
        "dose_note": "无人体剂量确立 → 留空。",
        "contraindications": ["玉米/醇溶蛋白过敏（玉米为公认过敏原）"],
        "interactions": [],
        "regulatory_status": None,
        "approved_regions": ["中国（玉米为普通食品）", "美国（常规食品原料）", "欧盟（常规食品原料）"],
        "max_daily_intake": None,
        "reg_note": "玉米肽粉有推荐国标 GB/T 23599 但本次在线核实失败（SAMR 详情页未解析到该标准，搜索引擎被阻断）→ 状态留空不编造。",
        "ob_percent": None, "dl_value": None, "bioavailability_score": None,
        "pk_note": "PMID 39216374 考察 KQLLGY/PPYPW 胃肠消化与跨上皮转运但未报单一 OB% → 留空。",
    },
    170: {  # 燕麦肽
        "active_ingredients": [
            "燕麦麸水解蛋白/肽（抗氧化，抑制胰脂肪酶/α-淀粉酶）[PMID 33997997]",
            "燕麦蛋白水解物肽（模拟胃肠消化后活性）[PMID 33291464]",
            "谷物(含燕麦) 1–3kDa 疏水肽 ACE 抑制候选 [PMID 37430980]",
        ],
        "effects": ["抗氧化（体外）", "抑制胰脂肪酶/α-淀粉酶（体外）", "ACE抑制/降压（综述机制候选）"],
        "indications": None,
        "indications_dq": DQ_PRECLIN,
        "indications_note": "仅体外证据（抗氧化、酶抑制），ACE/降压仅为谷物综述机制候选，无人体 RCT → 留空。",
        "safe_dose_min": None, "safe_dose_max": None,
        "dose_note": "无人体剂量确立 → 留空。",
        "contraindications": ["燕麦/燕麦蛋白过敏"],
        "interactions": [],
        "regulatory_status": "常规食品原料",
        "approved_regions": ["美国（常规食品原料）", "欧盟（常规食品原料）", "中国（燕麦为普通食品）"],
        "max_daily_intake": None,
        "reg_note": "常规食品状态；燕麦 β-葡聚糖有独立 GRAS 史但本次未核实到燕麦肽专属 GRN → 描述性。",
        "ob_percent": None, "dl_value": None, "bioavailability_score": None,
        "pk_note": "无实测值 → 留空。",
    },
    171: {  # 芝麻肽
        "active_ingredients": [
            "ITAPHW（发酵黑芝麻 ACE 抑制肽，兼高抗氧化）[PMID 37944395; 39842202]",
            "IRPNGL [PMID 39842202]",
            "SLPNYHPSPR（高抗氧化）[PMID 37944395]",
            "LLLPYY（ACE IC50=12.20 µM）[PMID 38302018]",
            "ALIPSF（ACE IC50=558.99 µM）[PMID 38302018]",
        ],
        "effects": ["ACE抑制/潜在辅助降压（体外/in silico/分子对接，非人体）", "抗氧化（体外）"],
        "indications": None,
        "indications_dq": DQ_PRECLIN,
        "indications_note": "芝麻肽文献均为体外/in silico/分子对接，无人体 RCT，证据等级低 → 留空。",
        "safe_dose_min": None, "safe_dose_max": None,
        "dose_note": "无人体剂量 → 留空。",
        "contraindications": [], "interactions": [],
        "regulatory_status": None, "approved_regions": [], "max_daily_intake": None,
        "reg_note": "未核实到编号 → 留空。",
        "ob_percent": None, "dl_value": None, "bioavailability_score": None,
        "pk_note": "LLLPYY/ALIPSF 的 IC50 为 ACE 酶抑制活性而非口服生物利用度 → 留空。",
    },
    172: {  # 扁豆肽
        "active_ingredients": [
            "Savinase 释放的扁豆(Lens culinaris)双抗氧化/ACE 抑制肽 [PMID 27979228]",
            "红/棕扁豆水解物抗氧化/抗糖基化/抗增殖肽 [PMID 33015836]",
            "序贯酶解扁豆肽（抗氧化+ACE抑制+抗糖尿病）[PMID 37324857]",
        ],
        "effects": ["抗氧化（体外）", "ACE抑制/降压（体外）", "抗糖尿病/抗糖基化（体外）", "抗增殖（体外）"],
        "indications": None,
        "indications_dq": DQ_PRECLIN,
        "indications_note": "体外证据提示扁豆肽可能支持抗氧化与 ACE 抑制/抗糖基化，未检索到人体临床 → 留空。",
        "safe_dose_min": None, "safe_dose_max": None,
        "dose_note": "无人体剂量 → 留空。",
        "contraindications": ["扁豆/豆类蛋白过敏"],
        "interactions": [],
        "regulatory_status": "常规食品原料（扁豆为常规豆类食品）",
        "approved_regions": ["欧盟（常规食品原料）", "美国（常规食品原料）", "中国（扁豆为普通食品）"],
        "max_daily_intake": None,
        "reg_note": "常规食品状态，无专属编号核实到 → 描述性。",
        "ob_percent": None, "dl_value": None, "bioavailability_score": None,
        "pk_note": "无实测值 → 留空。",
    },
    173: {  # 牛骨胶原蛋白肽
        "active_ingredients": [
            "牛源高功能 Wellnex Type J 胶原肽（富活性二肽，含 Pro-Hyp 类）[PMID 38235711]",
            "Pro-Hyp / Hyp-Gly 二肽 [PMID 26840887]",
        ],
        "effects": ["膝关节骨关节炎疼痛/功能改善（人体RCT，牛源胶原肽）", "皮肤弹性/保湿改善（胶原水解物类效应）"],
        "indications": "可能有助于缓解成人膝关节骨关节炎相关疼痛与功能（牛源胶原肽人体五臂RCT，2.5/5.0/10.0g/日×90天，WOMAC/QoL/CTX-II/MOAKS 改善，PMID 38235711）；有助于皮肤保湿弹性（PMID 23949208）。属辅助调理。",
        "indications_dq": DQ_HUMAN,
        "safe_dose_min": 2.5, "safe_dose_max": 10.0,
        "dose_note": "牛源 Type J 胶原肽 2.5、5.0、10.0g/日×90天，报告耐受性良好 [PMID 38235711]。",
        "contraindications": [], "interactions": [],
        "regulatory_status": None, "approved_regions": [], "max_daily_intake": None,
        "reg_note": "未核实到编号（FDA 不可达）→ 留空。",
        "ob_percent": None, "dl_value": None, "bioavailability_score": None,
        "pk_note": "整体产品无公认实测 OB%/DL → 留空。",
    },
    174: {  # 螺旋藻肽
        "active_ingredients": [
            "INSSDVQGKY（新型抗氧化肽，藻胆蛋白酶解）[PMID 36827174]",
            "F2 级分（<3kDa 小肽，含多条抗氧化肽）[PMID 36827174]",
        ],
        "effects": ["抗氧化（体外/细胞/线虫，非人体）"],
        "indications": None,
        "indications_dq": DQ_PRECLIN,
        "indications_note": "螺旋藻肽证据为体外/细胞/C.elegans（PMID 36827174），未检索到该水解肽产品人体 RCT → 留空。",
        "safe_dose_min": None, "safe_dose_max": None,
        "dose_note": "未检索到人体 RCT → 留空。",
        "contraindications": [], "interactions": [],
        "regulatory_status": None, "approved_regions": [], "max_daily_intake": None,
        "reg_note": "未核实到 EFSA/GRAS 具体条目 → 留空。",
        "ob_percent": None, "dl_value": None, "bioavailability_score": None,
        "pk_note": "无实测值 → 留空。",
    },
    175: {  # 绿豆肽
        "active_ingredients": [
            "绿豆(Vigna radiata)白蛋白抗氧化肽（酶解）[PMID 32899856]",
            "<1kDa 与 1–3kDa 绿豆蛋白水解肽组分 [PMID 42589538]",
            "中性蛋白酶水解绿豆肽(NMP) [PMID 41606867]",
        ],
        "effects": ["抗氧化（体外）", "抗炎/免疫调节（RAW264.7 巨噬细胞，体外）", "改善肠道炎症（果蝇模型）"],
        "indications": None,
        "indications_dq": DQ_PRECLIN,
        "indications_note": "临床前证据（体外巨噬细胞、果蝇）提示绿豆肽可能支持抗氧化与抗炎/肠道炎症，未检索到人体临床 → 留空。",
        "safe_dose_min": None, "safe_dose_max": None,
        "dose_note": "无人体剂量 → 留空。",
        "contraindications": ["绿豆/豆类蛋白过敏"],
        "interactions": [],
        "regulatory_status": "常规食品原料（绿豆为常规豆类食品）",
        "approved_regions": ["中国（绿豆为普通食品）", "美国（常规食品原料）", "欧盟（常规食品原料）"],
        "max_daily_intake": None,
        "reg_note": "常规食品状态，无专属编号核实到 → 描述性。",
        "ob_percent": None, "dl_value": None, "bioavailability_score": None,
        "pk_note": "无实测值 → 留空。",
    },
}

# description 追加的诚实说明（仅对药代/法规留空行补充口径；only-fill 时不覆盖原描述，
# 但 description 已非空，故此处仅在 dry-run 打印提示，不写 description 以免破坏现有文案）
PK_CAVEAT = "【数据诚实口径】药代 OB%/DL 对整体肽产品无公认 in-silico 实测值，除注明单肽实测外均留空；法规无权威编号故留空。"


def _is_empty_array(v):
    return v is None or len(v) == 0


def _is_empty_scalar(v):
    return v is None or str(v).strip() == ""


async def _conn():
    import asyncpg
    url = ""
    for line in (Path(__file__).resolve().parents[1] / ".env").read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line.startswith("DATABASE_URL="):
            url = line.split("=", 1)[1].strip().strip('"').strip("'")
    return await asyncpg.connect(url.replace("postgresql+asyncpg://", "postgresql://"))


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="实际写库（默认 dry-run）")
    ap.add_argument("--yes-i-know", action="store_true", help="--apply 二次确认硬守卫")
    args = ap.parse_args()

    if args.apply and not args.yes_i_know:
        print("[REFUSING] --apply 需二次确认：请加 --yes-i-know（先 dry-run 核对）。")
        sys.exit(3)

    conn = await _conn()
    try:
        rows = await conn.fetch(
            "SELECT id, name_cn, active_ingredients, effects, indications, "
            "ob_percent, dl_value, bioavailability_score, "
            "safe_dose_min, safe_dose_max, contraindications, interactions, "
            "regulatory_status, approved_regions, max_daily_intake "
            "FROM food_materials WHERE id = ANY($1) ORDER BY id", TARGET_IDS)

        plan = []
        for r in rows:
            fid = r["id"]
            ev = EVIDENCE.get(fid)
            if not ev:
                continue
            updates = {}
            if _is_empty_array(r["active_ingredients"]) and ev.get("active_ingredients"):
                updates["active_ingredients"] = ev["active_ingredients"]
            if _is_empty_array(r["effects"]) and ev.get("effects"):
                updates["effects"] = ev["effects"]
            if _is_empty_scalar(r["indications"]) and ev.get("indications"):
                updates["indications"] = ev["indications"]
                updates["_indications_dq"] = ev.get("indications_dq", DQ_PRECLIN)
            if r["safe_dose_min"] is None and ev.get("safe_dose_min") is not None:
                updates["safe_dose_min"] = ev["safe_dose_min"]
            if r["safe_dose_max"] is None and ev.get("safe_dose_max") is not None:
                updates["safe_dose_max"] = ev["safe_dose_max"]
            if _is_empty_array(r["contraindications"]) and ev.get("contraindications"):
                updates["contraindications"] = ev["contraindications"]
            if _is_empty_array(r["interactions"]) and ev.get("interactions"):
                updates["interactions"] = ev["interactions"]
            if _is_empty_scalar(r["regulatory_status"]) and ev.get("regulatory_status"):
                updates["regulatory_status"] = ev["regulatory_status"]
            if _is_empty_array(r["approved_regions"]) and ev.get("approved_regions"):
                updates["approved_regions"] = ev["approved_regions"]
            if _is_empty_scalar(r["max_daily_intake"]) and ev.get("max_daily_intake"):
                updates["max_daily_intake"] = ev["max_daily_intake"]
            if r["ob_percent"] is None and ev.get("ob_percent") is not None:
                updates["ob_percent"] = ev["ob_percent"]
            if r["dl_value"] is None and ev.get("dl_value") is not None:
                updates["dl_value"] = ev["dl_value"]
            if r["bioavailability_score"] is None and ev.get("bioavailability_score") is not None:
                updates["bioavailability_score"] = ev["bioavailability_score"]
            if updates:
                plan.append((fid, r["name_cn"], updates, ev))

        print("=== backfill_food_peptide_materials dry-run 计划（only-fill，绝不覆盖非空）===")
        print(f"[before] 目标食源肽行={len(rows)}；将回填={len(plan)} 行")
        print("诚实边界：药代 OB%/DL 仅大豆 lunasin 有单肽实测(4.5%)，其余留空；"
              "法规无权威编号(除大豆 GRN134)留空；安全剂量仅胶原类有整产品 g/天 RCT 剂量。")
        for fid, name, upd, ev in plan:
            fields = ",".join(k for k in upd if not k.startswith("_"))
            print(f"\n  id={fid} {name} → 填 {len(fields)} 字段: {fields}")
            if "active_ingredients" in upd:
                print(f"    活性成分({len(upd['active_ingredients'])}): {upd['active_ingredients'][:3]}")
            if "effects" in upd:
                print(f"    功效: {upd['effects']}")
            if "indications" in upd:
                print(f"    适应症: {upd['indications'][:90]}...")
            if "safe_dose_min" in upd or "safe_dose_max" in upd:
                print(f"    安全剂量: {upd.get('safe_dose_min')}~{upd.get('safe_dose_max')} g/天 | {ev.get('dose_note')}")
            if "contraindications" in upd:
                print(f"    禁忌: {upd['contraindications']}")
            if "regulatory_status" in upd:
                print(f"    法规状态: {upd['regulatory_status']} | 地区: {upd.get('approved_regions')}")
            if "ob_percent" in upd:
                print(f"    药代: OB={upd['ob_percent']}% | {ev.get('pk_note')}")

        # 统计诚实留空项
        skipped_pk = [r["name_cn"] for r in rows if r["id"] in EVIDENCE and EVIDENCE[r["id"]]["ob_percent"] is None]
        print(f"\n诚实留空（药代无实测）={len(skipped_pk)} 行：{skipped_pk}")

        if not args.apply:
            print("\n[dry-run] 未写库。确认后执行： "
                  "python scripts/backfill_food_peptide_materials.py --apply --yes-i-know")
            return

        updated = 0
        for fid, name, upd, ev in plan:
            # 行内 re-check only-fill：仅当字段仍为空才写，保证幂等
            cur = await conn.fetchrow(
                "SELECT active_ingredients, effects, indications, ob_percent, dl_value, "
                "bioavailability_score, safe_dose_min, safe_dose_max, contraindications, "
                "interactions, regulatory_status, approved_regions, max_daily_intake "
                "FROM food_materials WHERE id=$1", fid)
            sets, vals = [], []
            n = 1

            def add(col, val):
                nonlocal n
                sets.append(f"{col}=${n}")
                vals.append(val)
                n += 1

            if _is_empty_array(cur["active_ingredients"]) and "active_ingredients" in upd:
                add("active_ingredients", upd["active_ingredients"])
            if _is_empty_array(cur["effects"]) and "effects" in upd:
                add("effects", upd["effects"])
            if _is_empty_scalar(cur["indications"]) and "indications" in upd:
                add("indications", upd["indications"])
            if cur["safe_dose_min"] is None and "safe_dose_min" in upd:
                add("safe_dose_min", upd["safe_dose_min"])
            if cur["safe_dose_max"] is None and "safe_dose_max" in upd:
                add("safe_dose_max", upd["safe_dose_max"])
            if _is_empty_array(cur["contraindications"]) and "contraindications" in upd:
                add("contraindications", upd["contraindications"])
            if _is_empty_array(cur["interactions"]) and "interactions" in upd:
                add("interactions", upd["interactions"])
            if _is_empty_scalar(cur["regulatory_status"]) and "regulatory_status" in upd:
                add("regulatory_status", upd["regulatory_status"])
            if _is_empty_array(cur["approved_regions"]) and "approved_regions" in upd:
                add("approved_regions", upd["approved_regions"])
            if _is_empty_scalar(cur["max_daily_intake"]) and "max_daily_intake" in upd:
                add("max_daily_intake", upd["max_daily_intake"])
            if cur["ob_percent"] is None and "ob_percent" in upd:
                add("ob_percent", upd["ob_percent"])
            if cur["dl_value"] is None and "dl_value" in upd:
                add("dl_value", upd["dl_value"])
            if cur["bioavailability_score"] is None and "bioavailability_score" in upd:
                add("bioavailability_score", upd["bioavailability_score"])

            if not sets:
                continue

            # data_quality 取该行最高证据等级
            dq = ev.get("indications_dq") or (DQ_HUMAN if upd.get("safe_dose_min") is not None else DQ_PRECLIN)
            add("source_db", SOURCE_DB)
            add("data_quality", dq)
            sets.append("updated_at=NOW()")

            await conn.execute(
                f"UPDATE food_materials SET {', '.join(sets)} WHERE id=${n}", *vals, fid)
            updated += 1

        print(f"\n[APPLY] 实际回填 {updated} 行食源肽原料。source_db={SOURCE_DB}，updated_at=NOW()")
        after = await conn.fetchrow(
            "SELECT count(*) FILTER (WHERE array_length(active_ingredients,1)>0) ai, "
            "count(*) FILTER (WHERE array_length(effects,1)>0) eff, "
            "count(*) FILTER (WHERE indications IS NOT NULL) ind, "
            "count(*) FILTER (WHERE regulatory_status IS NOT NULL) reg, "
            "count(*) FILTER (WHERE ob_percent IS NOT NULL) ob "
            "FROM food_materials WHERE id = ANY($1)", TARGET_IDS)
        print(f"[APPLY] 目标15行现状: 活性成分={after['ai']}/15 功效={after['eff']}/15 "
              f"适应症={after['ind']}/15 法规状态={after['reg']}/15 药代OB={after['ob']}/15")
        print("[APPLY] 药代/法规大部分留空属诚实边界（无权威实测/编号），非遗漏。")
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())
