# -*- coding: utf-8 -*-
"""source_protein 规范化归并：只合并语义完全相同的拼写/命名变体（默认 dry-run）。

背景（实测，见脚本 dry-run 自证）：
    bioactive_peptides 共 8451 行；source_protein 非空 7826 行、NULL/空 625 行。
    **非空 distinct = 145**（`count(distinct source_protein)`=145；
    `select distinct` 行数=146 是**额外计入 NULL 这一行**——本脚本为覆盖口径
    同时报告两个数字，凡 "146" 处皆指含 NULL 的口径）。
    本表该列类型 varchar(200)、nullable，无受控词表/FK（自由文本），故存在同物异名。

任务：对 145 个非空 distinct 值逐一给出规范化建议，分三级——
    SAFE_MERGE            纯拼写/大小写/希腊字母↔拉丁转写/学名更新变体，语义完全相同。
                          合并方向 = 保留更规范/更高频写法，且**取"少改行"一侧**：
                          方向选择同时受"不对大行集新增未声明的语义断言"约束（见 M7）。
    UNIFY_SPELLING_ONLY   仅大小写/空格/连字符差异（同字母表、无字形替换）。实测 0 个。
    DO_NOT_MERGE          泛称 vs 具体、基质 vs 分离物、类别 vs 成员、片段/衍生物 vs 母体、
                          加工形态、跨物种/跨组织、非蛋白实体、同源类似物 —— **一律不动**，
                          只记录理由。

铁律：信息损失 > 整洁。
    - 只更新 source_protein 一列；不碰 peptide_type_code / measure_* / potency_direction /
      provenance / sequence / needs_review 等任何其它列；不改表结构。
    - 不碰并行流的 backfill_peptide_type_code.py / peptide_type_mapping_sidecar.json。
    - 凡合并会丢掉"泛称/具体"、"物种/组织"、"基质/蛋白"、"片段/母体"任一层信息的，不合并。
    - 合并方向刻意偏向"改行更少"的一侧，避免对大行集凭空断言更细的分子身份。

非破坏 / 幂等 / 可回滚：
    - --apply 前把将改动行 (id, 旧值) 备份到 normalize_source_protein_backup.json。
    - --apply 将全部 UPDATE 放在单事务里；逐别名先 re-check 现存行，已不存在则跳过
      （重跑 0 变化 = 幂等）。
    - --rollback 读本备份按 id 精确还原，并要求"当前值 == 备份新值"才还原，
      已漂移的行跳过并告警（不覆盖他人改动）。

同时产出 sidecar（规范化方案，供审阅/复用）：
    source_protein_canonical_sidecar.json —— 每个 distinct 值 → canonical + action +
    basis（归类依据）+ reason + rows + applied。

用法:
  python scripts/normalize_source_protein.py                          # dry-run（默认）
  python scripts/normalize_source_protein.py --apply --yes-i-know     # 写库（先备份）
  python scripts/normalize_source_protein.py --rollback --yes-i-know  # 按备份还原本批
"""
import argparse
import asyncio
import json
import sys
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

import asyncpg

_HERE = Path(__file__).resolve().parent

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
TABLE = "bioactive_peptides"
COLUMN = "source_protein"  # 本脚本唯一写列

SIDECAR = _HERE / "source_protein_canonical_sidecar.json"
BACKUP = _HERE / "normalize_source_protein_backup.json"

ACTION_SAFE = "SAFE_MERGE"
ACTION_UNIFY = "UNIFY_SPELLING_ONLY"
ACTION_KEEP = "DO_NOT_MERGE"
ACTION_ORDER = (ACTION_SAFE, ACTION_UNIFY, ACTION_KEEP)

# ---------------------------------------------------------------------------
# 一、SAFE_MERGE：语义完全相同的拼写/希腊字母/学名变体（可自动应用）
#
#     reason      = 别名侧（被改写值）的理由
#     target_reason = 合并目标侧（保留写法）的理由
#     basis       = 归类依据短标签（写入 sidecar）
#
#     方向原则：canonical 取「更规范 且/或 更高频」的写法；当两者冲突时，取
#     **改动行数更少**的一侧——即不对大行集新增未声明的语义断言（M7 即此情形）。
# ---------------------------------------------------------------------------
MERGE_GROUPS = (
    {
        "canonical": "β-Lactoglobulin",
        "aliases": ("Beta-lactoglobulin",),
        "basis": "greek_letter_transliteration",
        "reason": (
            "同物异名：'Beta-' 是希腊字母 β 的拉丁字母转写。β-Lactoglobulin = "
            "Beta-lactoglobulin，同为牛乳清主要蛋白 β-乳球蛋白（BLG，UniProt P02754），"
            "仅字形转写差异、蛋白本体与物种均不变。保留库内高频且用标准希腊字母的写法"
            "（106 vs 4 行）。"
        ),
        "target_reason": "本组保留写法（合并目标）：标准希腊字母 β 形式，库内 106 行，作为 BLG 规范键。",
    },
    {
        "canonical": "β-Casein",
        "aliases": ("Beta-casein",),
        "basis": "greek_letter_transliteration",
        "reason": (
            "同物异名：'Beta-casein' 为 'β-Casein' 的拉丁字母转写，同为牛奶酪蛋白 β 亚型"
            "（CSN2 / β-CN，UniProt P02666），亚型归属与物种均不变。保留高频希腊形式"
            "（107 vs 4 行）。"
        ),
        "target_reason": "本组保留写法（合并目标）：希腊字母 β 形式，库内 107 行，作为 β-CN 规范键。",
    },
    {
        "canonical": "α-Lactalbumin",
        "aliases": ("Alpha-lactalbumin",),
        "basis": "greek_letter_transliteration",
        "reason": (
            "同物异名：'Alpha-lactalbumin' 为 'α-Lactalbumin' 的拉丁字母转写，同为牛乳清"
            "钙结合乳白蛋白（α-LA / LALBA，UniProt P00711）。保留高频希腊形式（93 vs 2 行）。"
        ),
        "target_reason": "本组保留写法（合并目标）：希腊字母 α 形式，库内 93 行，作为 α-LA 规范键。",
    },
    {
        "canonical": "Spirulina protein",
        "aliases": ("Spirulina",),
        "basis": "biomass_equals_protein_ingredient",
        "reason": (
            "同物：'Spirulina' 是蓝细菌（节旋藻）生物质名，在「蛋白来源」字段中即指其蛋白。"
            "微藻/蓝细菌以生物质整体作蛋白原料商品（干重粗蛋白约 55-70%），不存在"
            "「基质 vs 蛋白分离物」的层级差与氮折算系数分叉，故与 'Spirulina protein' 同物。"
            "保留更明确的高频写法（54 vs 6 行）。"
        ),
        "target_reason": "本组保留写法（合并目标）：'X protein' 显式表述，库内 54 行。",
    },
    {
        "canonical": "Chlorella protein",
        "aliases": ("Chlorella",),
        "basis": "biomass_equals_protein_ingredient",
        "reason": (
            "同物：'Chlorella'（小球藻）生物质在「蛋白来源」字段中即指其蛋白；单细胞藻类以"
            "生物质整体作蛋白原料（干重粗蛋白约 50-60%），无基质/分离物层级差。"
            "保留更明确的高频写法（48 vs 4 行）。"
        ),
        "target_reason": "本组保留写法（合并目标）：'X protein' 显式表述，库内 48 行。",
    },
    {
        "canonical": "Limnospira (Arthrospira) platensis protein",
        "aliases": ("Arthrospira platensis protein",),
        "basis": "taxonomic_synonym_update",
        "reason": (
            "同物异名（学名更新）：Arthrospira platensis 已按蓝细菌分类修订归入 Limnospira"
            "（Limnospira platensis），为同一物种的同一蛋白，非不同生物。规范写法同时保留旧名"
            " Arthrospira 以便检索与向后兼容。保留更规范且更高频的写法（3 vs 2 行）。"
        ),
        "target_reason": (
            "本组保留写法（合并目标）：学名更新后的规范双名写法，同时保留 Arthrospira 旧名，"
            "库内 3 行，检索友好。"
        ),
    },
    {
        "canonical": "Egg white (Ovalbumin)",
        "aliases": ("Ovalbumin",),
        "basis": "same_protein_free_text_variant",
        "reason": (
            "同物：Ovalbumin 即卵清蛋白（蛋清主要蛋白，SERPINB14 / OVAL_CHICK，UniProt P01012），"
            "'Egg white (Ovalbumin)' 是该蛋白的历史自由文本写法（基质+括号分子混写）。"
            "合并方向刻意取「改动行更少」的一侧：把 10 行 'Ovalbumin' 并入 171 行的既有写法，"
            "**不对 171 行新增任何『确为卵清蛋白单体』的断言**；若反向合并（171→Ovalbumin），"
            "等于凭空为 171 行断言更细的分子身份，属信息发明而非整理，故不取。"
        ),
        "target_reason": (
            "本组保留写法（合并目标）：库内 171 行既有的、显式消歧于泛称 'Egg white'"
            "（71 行）/'Egg white protein'（23 行）的写法；保留它可避免对 171 行新增分子级断言。"
        ),
    },
)

# ---------------------------------------------------------------------------
# 二、DO_NOT_MERGE：保留原值，仅记录依据（133 个非合并值中的每一个都必须在此或 MERGE_GROUPS）
#
#     结构：值 -> (category, reason)
#     未命中任何规则的值 → 兜底 DO_NOT_MERGE 并告警（保守不动，绝不猜）。
# ---------------------------------------------------------------------------
CATEGORY_LABEL = {
    "unique_canonical": "唯一且语义明确，库内无同物异名变体",
    "generic_matrix": "泛称/基质名，与具体蛋白或分离物层级不同",
    "species_qualified": "含物种/组织限定，抹去后不可恢复",
    "specificity_split": "类别vs成员 / 亚组分vs总蛋白 / 片段vs母体 等语义层级差",
    "form_process": "特定加工形态或商品剂型（分离物/水解物/粕/提取物）",
    "distinct_entity": "明确不同的物质实体",
    "homolog": "同源类似物（sequence-like），非同一分子",
    "non_protein": "非蛋白实体名/不可解析，建议人工核查",
}

KEEP_RULES = {
    # ---- 胶原/明胶家族：泛称与具体、不同物质实体 ----
    "Collagen": ("generic_matrix",
                 "胶原家族泛称（932 行）；库内另有 type I / Fish / Porcine / Marine / "
                 "Sea cucumber / Fish skin 等具体限定值，泛称不得下推到具体、具体也不上卷为泛称。"),
    "Gelatin": ("distinct_entity",
                "明胶是胶原经热/酸碱处理后的部分水解且三螺旋解旋产物，分子量分布与功能性质"
                "（胶凝/乳化）均不同于天然胶原，二者非同一物质，不可归并。"),
    "Collagen type I": ("specificity_split",
                        "指定胶原亚型（type I, COL1A1/COL1A2），与泛称 Collagen 层级不同；下推/上卷均丢信息。"),
    "Fish collagen": ("species_qualified",
                      "限定了鱼源；与泛称 Collagen、Marine collagen（涵盖更多海洋门类）、"
                      "Sea cucumber collagen（棘皮动物）均不同来源，不合并。"),
    "Marine collagen": ("generic_matrix",
                        "海洋胶原泛称，可含鱼类、软体、棘皮等多门类；与 Fish collagen（仅鱼）"
                        "及 Sea cucumber collagen 属不同特异性层级，不互并。"),
    "Porcine collagen": ("species_qualified", "限定了猪源，与泛称 Collagen 非同一特异性层级，抹去物种信息不可恢复。"),
    "Sea cucumber collagen": ("species_qualified",
                              "明确为海参胶原；与泛称 Sea cucumber（基质）不同层级——前者是分离出的特定"
                              "结构蛋白，后者是生物体/基质名，合并会丢掉「已分离为胶原」这一事实。"),
    "Fish bone collagen": ("species_qualified", "限定鱼骨组织来源，与 Fish collagen/Marine collagen 组织层级不同。"),
    "Fish scale collagen": ("species_qualified", "限定鱼鳞组织来源，与泛称 Fish scale（基质）及 Scale protein（未指明胶原）层级不同。"),
    "Fish skin collagen": ("species_qualified", "限定鱼皮组织来源，与泛称 Fish skin（基质）层级不同，不合并。"),

    # ---- 肌肉/肌原纤维：物种与组织分层 ----
    "Muscle protein": ("generic_matrix",
                       "肌肉蛋白泛称（无物种/组织限定，692 行）；与 Muscle（基质）、Sardine muscle/"
                       "Turkey muscle/Tuna muscle/Fish muscle（物种+组织）、Beef myofibrillar protein"
                       "（特定蛋白组分）均不同层级，上卷会抹掉物种与组织信息。"),
    "Muscle": ("generic_matrix",
               "『肌肉』为组织/基质名，而本列为蛋白来源；与 Muscle protein 存在基质 vs 蛋白层级差"
               "（肌肉含大量水分与非蛋白组分，氮折算按基质区分），仅 1 行，合并无收益且引入层级断言。"),
    "Sardine muscle": ("species_qualified", "限定了物种（沙丁鱼）与组织（肌肉）；与 Muscle protein 泛称、与 Sardinelle（不同属 Sardinella）均不同。"),
    "Turkey muscle": ("species_qualified", "限定火鸡肌肉组织，与 Turkey（生物体泛称）、Turkey breast（特定部位）层级不同。"),
    "Turkey": ("generic_matrix", "火鸡生物体泛称，未指明组织；与 Turkey muscle / Turkey breast 为泛称 vs 具体，不合并。"),
    "Turkey breast": ("species_qualified", "限定胸肉部位，虽属肌肉组织但为特定解剖部位（且可能含非肌肉组分），与泛称 Turkey muscle 不互并。"),
    "Tuna muscle": ("species_qualified", "限定金枪鱼肌肉组织，与泛称 Tuna（生物体）层级不同。"),
    "Tuna": ("generic_matrix", "金枪鱼属泛称（可含多个种），与 Tuna muscle（物种+组织）层级不同，不合并。"),
    "Fish muscle": ("generic_matrix", "鱼肌肉泛称（未指物种），与 Muscle protein 更泛、与各物种 muscle 更具体，均不同层级。"),
    "Beef myofibrillar protein": ("species_qualified", "限定牛源且仅肌原纤维组分（肌动/肌球等），与 Muscle protein 泛称层级不同。"),
    "Chicken breast": ("species_qualified", "限定鸡胸部位；与 Turkey breast 跨物种、与 Chicken egg 跨组织，均不合并。"),

    # ---- 蛋：基质 vs 蛋白 vs 具体分子 ----
    "Egg white": ("generic_matrix", "蛋清基质名（71 行），含多种蛋白；与 Egg white protein、Egg white (Ovalbumin) 层级不同，不合并。"),
    "Egg white protein": ("generic_matrix", "蛋清总蛋白泛称（23 行），与具体分子（Ovalbumin/Ovotransferrin/lysozyme）层级不同，不合并。"),
    "Egg yolk": ("generic_matrix", "蛋黄基质名（170 行，含大量脂质）；与 Egg yolk protein（蛋白组分）、Chicken egg（全蛋）层级不同。"),
    "Egg yolk protein": ("generic_matrix", "蛋黄总蛋白泛称，与 Egg yolk（基质）以及全蛋 Chicken egg 层级不同，仅 1 行不合并。"),
    "Chicken egg": ("generic_matrix", "全蛋（含蛋清+蛋黄）泛称，与 Egg white/Egg yolk 及其蛋白值均为整体 vs 部分，合并会抹掉部分归属。"),
    "Egg white lysozyme": ("species_qualified", "限定蛋清来源的溶菌酶（鸡溶菌酶）；与泛称 Lysozyme（可来自其它来源）不同特异性层级，不合并。"),
    "Lysozyme": ("generic_matrix", "溶菌酶泛称，未指明来源；与 Egg white lysozyme 为泛称 vs 具体，合并会丢掉蛋清来源这一信息。"),
    "Ovotransferrin": ("unique_canonical", "卵转铁蛋白（蛋清伴白蛋白，UniProt P02789），单一明确分子；与 Lactoferrin 为不同蛋白，不合并。"),

    # ---- 乳蛋白：泛称/亚型/形态 ----
    "Casein": ("generic_matrix", "酪蛋白家族泛称（51 行，含 αs1/αs2/β/κ 四类聚合），与各亚型值为类别 vs 成员，不可互并。"),
    "Whey protein": ("generic_matrix", "乳清蛋白泛称（154 行，含 β-LG/α-LA/BSA/免疫球蛋白等），与具体分子及 Whey protein isolate 层级不同。"),
    "Milk whey": ("generic_matrix", "『乳清』为乳中液相基质（含乳糖、矿物质），与 Whey protein（蛋白组分）存在基质 vs 蛋白层级差，不合并。"),
    "Milk casein": ("specificity_split", "『Milk』对 casein 语义冗余（酪蛋白定义即乳源），但 Casein(51) 为四亚型聚合家族名；仅 1 行，收益为零，列为残留候选交人工确认。"),
    "Whey protein isolate": ("form_process", "WPI 是特定商品分离物（蛋白干基≥90%，低乳糖低脂），与泛称 Whey protein 在加工形态上不同，合并会丢加工信息。"),
    "Serum Albumin": ("generic_matrix", "血清白蛋白泛称（266 行，未声明物种）；与 Bovine serum albumin（物种明确）为泛称 vs 具体，合并会丢物种标注。"),
    "Bovine serum albumin": ("species_qualified", "明确牛源 BSA，与泛称 Serum Albumin 不同特异性层级；抹去物种不可恢复。"),
    "Lactoferrin": ("unique_canonical", "乳铁蛋白，单一明确分子（LF，UniProt P02788）；与 Ovotransferrin 为不同蛋白、与 Lactoferricin B 为母体 vs 片段，均不合并。"),
    "Lactoferricin B": ("specificity_split", "乳铁蛋白经胃蛋白酶水解产生的抗菌片段（LfcinB），与母体 Lactoferrin 非同一分子实体，合并会丢掉片段/活性形式信息。"),
    "αs1-Casein": ("specificity_split", "指定 αs1 亚型（CSN1S1），与泛称 Casein（家族）为成员 vs 类别；与 αs2/β/κ 亚型互为不同分子。"),
    "αs2-Casein": ("specificity_split", "指定 αs2 亚型（CSN1S2），与泛称 Casein 及 αs1 亚型均不同，不合并。"),
    "κ-Casein": ("specificity_split", "指定 κ 亚型（CSN3，乳凝集关键蛋白），与泛称 Casein 及 αs/β 亚型不同，不合并。"),
    "Alpha-casein": ("specificity_split", "『α-casein』在乳品化学中通常指 αs 家族（αs1+αs2 混合），库内无精确对应规范值；下推到 αs1-Casein 或 αs2-Casein 任一方都会凭空断言亚型归属，故不动。"),
    "Casein phosphopeptide": ("specificity_split", "酪蛋白磷酸肽（CPP）为酶解获得的含磷酸丝氨酸簇片段，非酪蛋白本体；合并会丢掉「已水解为活性肽」这一关键信息。"),
    "αs1-Casein f(66-70)": ("specificity_split", "明确为 αs1-酪蛋白 66-70 残基片段（活性五肽母体区间），与全长 αs1-Casein 分子粒度不同，合并会丢掉序列区间。"),

    # ---- 乳清具体分子（含片段） ----
    "Beta-lactoglobulin (f142-148)": ("specificity_split", "明确为 β-乳球蛋白 142-148 残基片段（活性肽区间），与全长 β-Lactoglobulin 分子粒度不同，合并会丢掉序列区间。"),

    # ---- 大豆/豆类：总蛋白 vs 亚组分 vs 类似物 ----
    "Soy protein": ("generic_matrix", "大豆总蛋白泛称（217 行）；与 Glycinin/β-Conglycinin（7S/11S 亚组分）、Lunasin（特定活性肽）为总 vs 分，不可互并。"),
    "Glycinin": ("specificity_split", "大豆 11S 种子贮藏球蛋白（亚组分），与 Soy protein（总蛋白）层级不同，不合并。"),
    "β-Conglycinin": ("specificity_split", "大豆 7S 种子贮藏球蛋白（亚组分），与 Soy protein 及 Glycinin 互为不同组分，不合并。"),
    "Soy glycinin": ("specificity_split", "『Soy』对 glycinin 语义冗余（glycinin 定义即大豆 11S 球蛋白），等价于 Glycinin；但非纯拼写变体、仅 1 行，列为残留候选交人工确认。"),
    "Soy β-conglycinin": ("specificity_split", "『Soy』对 β-conglycinin 语义冗余（定义即大豆 7S 球蛋白），等价于 β-Conglycinin；非纯拼写变体、仅 1 行，列为残留候选。"),
    "Lunasin": ("unique_canonical", "大豆来源 43 肽（含 Arg-Gly-Asp 基序），单一明确分子；与 Soy protein（总蛋白）及 Soy lunasin-like peptide（类似物）均不同。"),
    "Soy lunasin-like peptide": ("homolog", "『lunasin-like』表明为序列类似/同源肽而非 lunasin 本体，合并到 Lunasin 会抹掉『类似物』这一事实。"),
    "Soybean 2S albumin (Gm2S1)": ("specificity_split", "指明大豆 2S 清蛋白特定基因产物 Gm2S1，属具体亚组分，与 Soy protein 泛称层级不同。"),
    "Pea protein": ("generic_matrix", "豌豆总蛋白泛称（108 行）；与 Legumin（11S）/Vicilin（7S）亚组分为总 vs 分，不合并。"),
    "Legumin": ("specificity_split", "11S 豆科贮藏球蛋白（豌豆等），类别级亚组分；与 Vicilin 互为不同组分、与 Pea protein 为分 vs 总。"),
    "Vicilin": ("specificity_split", "7S 豆科贮藏球蛋白（豌豆等），与 Legumin 及 Pea protein 层级不同，不合并。"),
    "Mung bean protein": ("unique_canonical", "绿豆蛋白（6 行），库内无纯拼写变体；与 Mung bean meal protein（粕来源）加工形态不同，不合并。"),
    "Mung bean meal protein": ("form_process", "明确来自绿豆粕（脱脂粉碎副产物）而非全豆，加工来源不同；与 Mung bean protein 不合并（列残留候选）。"),
    "Red lentil protein isolate": ("form_process", "既是特定品种（红扁豆）又是商品分离物（isolate），与 Lentil protein hydrolysate 形态与品种均不同，不合并。"),
    "Lentil protein hydrolysate": ("form_process", "水解物（肽段混合物）而非分离蛋白，与 Red lentil protein isolate 加工形态不同，合并会丢加工信息。"),

    # ---- 谷物：小麦/玉米/大米/燕麦 ----
    "Wheat protein": ("generic_matrix", "小麦总蛋白泛称（22 行）；与 Wheat gluten（面筋组分）、Gliadin/Glutenin（亚组分）为总 vs 分，不合并。"),
    "Wheat gluten": ("generic_matrix", "小麦面筋（gliadin+glutenin 复合物，80 行）；与泛称 Gluten（小麦/大麦/黑麦共有）、与亚组分 Gliadin/Glutenin 层级不同。"),
    "Gluten": ("generic_matrix", "面筋泛称（72 行），可源自小麦、大麦、黑麦、小黑麦等多谷物；与 Wheat gluten（仅小麦）属泛称 vs 具体，合并会凭空断言小麦来源。"),
    "Gliadin": ("specificity_split", "醇溶蛋白组分（小麦等谷物），是 Prolamin（类别）的成员、是 Gluten 的组成之一；类别/成员层级不同，不合并。"),
    "Glutenin": ("specificity_split", "小麦面筋的谷蛋白组分，是 Glutelin（类别）成员、是 Gluten 的组成之一；层级不同，不合并。"),
    "Glutelin": ("specificity_split", "碱溶性谷蛋白类别名（跨物种），与 Glutenin（小麦具体成员）为类别 vs 成员，不合并。"),
    "Prolamin": ("specificity_split", "醇溶蛋白类别名（玉米 zein、小麦 gliadin 等均属之），与各成员为类别 vs 成员，合并会混淆聚合统计。"),
    "Zein": ("specificity_split", "玉米醇溶蛋白（86 行，玉米主贮藏蛋白），是 Prolamin 的成员；与 Corn zein（限定词冗余）、Corn protein（总蛋白）层级不同。"),
    "Corn zein": ("specificity_split", "『Corn』对 zein 语义冗余（zein 定义即玉米醇溶蛋白），等价于 Zein；非纯拼写变体、仅 1 行，列为残留候选交人工确认。"),
    "Corn protein": ("generic_matrix", "玉米总蛋白泛称（20 行）；与 Zein（亚组分）、Corn gluten（玉米黄粉商品名）层级不同，不合并。"),
    "Corn gluten": ("distinct_entity", "玉米黄粉/玉米蛋白粉（corn gluten meal）是玉米淀粉副产物，**与小麦面筋 Gluten 是不同物种的不同物质**；并入 Gluten/Wheat gluten 属跨物种错误，绝对不合并。"),
    "Rice protein": ("generic_matrix", "大米总蛋白泛称（102 行）；与 Rice bran protein（米糠来源）、Prolamin/Glutelin（亚组分）层级不同。"),
    "Rice bran protein": ("generic_matrix", "米糠来源蛋白（77 行），是谷物特定组织/副产物来源；与 Rice protein（全米）及 Rice bran（基质）层级不同，不合并。"),
    "Rice bran": ("generic_matrix", "米糠为基质/副产物名（含纤维、油脂、植酸），与 Rice bran protein（蛋白组分）存在基质 vs 蛋白层级差，不合并。"),
    "Rice peptide": ("specificity_split", "已水解/提取的肽，与 Rice protein（蛋白本体）分子粒度不同，合并会丢加工信息。"),
    "Oat": ("unique_canonical", "燕麦生物质名（9 行），库内无 'Oat protein' 变体；与 Oat kernel protein（籽实组织）粒度不同，不合并。"),
    "Oat kernel protein": ("species_qualified", "限定燕麦籽实（kernel）组织来源，与泛称 Oat（生物质）粒度不同；仅 1 行不合并。"),
    "Wheat germ": ("generic_matrix", "小麦胚芽为组织/基质名（8 行，富含油脂与酶），与 Wheat protein/Wheat gluten（蛋白组分）存在基质 vs 蛋白层级差，不合并。"),
    "Wheat gluten hydrolysate": ("form_process", "面筋水解物（肽/小分子混合物），与 Wheat gluten 本体加工形态不同，合并会丢加工信息。"),
    "Sesame protein": ("generic_matrix", "芝麻总蛋白泛称（67 行）；与 Sesame globulin（球蛋白组分）、Black sesame protein（种皮色品种限定）层级不同。"),
    "Sesame globulin": ("specificity_split", "芝麻球蛋白组分（11S/7S 类），与 Sesame protein（总蛋白）为分 vs 总，不合并。"),
    "Black sesame protein": ("species_qualified", "限定黑芝麻（种皮色品种/栽培变种），与 Sesame protein（泛称）为具体 vs 泛称，合并会丢品种标注。"),

    # ---- 藻类/微生物 ----
    "Amaranth protein": ("unique_canonical", "苋菜籽蛋白，单一来源名，库内无变体。"),
    "Chia seed protein": ("unique_canonical", "奇亚籽蛋白，单一来源名，库内无变体。"),
    "Walnut protein": ("unique_canonical", "核桃蛋白，单一来源名，库内无变体。"),
    "Hemp seed": ("unique_canonical", "火麻仁（大麻籽）来源名，库内无 'Hemp seed protein' 变体，保留。"),
    "Yeast extract": ("non_protein", "『酵母提取物』是提取物/混合物概念（含核苷酸、氨基酸、多糖），非某一蛋白；不映射到具体蛋白，保留原值。"),

    # ---- 水产/动物组织 ----
    "Roe protein": ("unique_canonical", "鱼卵蛋白（51 行），单一来源名；与 Egg 类为不同物种，库内无变体。"),
    "Mussel protein": ("generic_matrix", "贻贝蛋白泛称（48 行，属级）；与 Blue mussel（紫贻贝 Mytilus edulis，种级）为泛称 vs 具体，不合并。"),
    "Blue mussel": ("species_qualified", "限定紫贻贝（Mytilus edulis）种级，与泛称 Mussel protein 不同特异性层级。"),
    "Oyster protein": ("generic_matrix", "牡蛎总蛋白泛称（44 行）；与 Oyster（基质/生物体）层级不同，不合并。"),
    "Oyster": ("generic_matrix", "牡蛎为生物体/基质名（1 行，含糖原、锌等非蛋白组分），与 Oyster protein 存在基质 vs 蛋白层级差，不合并。"),
    "Sea cucumber": ("generic_matrix", "海参为生物体/基质名（12 行）；与 Sea cucumber collagen（已分离的特定结构蛋白）层级不同，合并会丢掉『已明确为胶原』。"),
    "Scale protein": ("generic_matrix", "鱼鳞蛋白泛称（49 行，未指明胶原）；与 Fish scale（基质）、Fish scale collagen（明确胶原）层级不同，不合并。"),
    "Fish scale": ("generic_matrix", "鱼鳞为基质名（4 行，含羟基磷灰石、非胶原蛋白），与 Fish scale collagen/Scale protein 层级不同，不合并。"),
    "Fish skin": ("generic_matrix", "鱼皮为基质/组织名，与 Fish skin collagen（已分离胶原）层级不同，不合并。"),
    "Jellyfish": ("unique_canonical", "水母生物体名（2 行），库内无变体；与 Fish/Jellyfish collagen 类不同门类，不合并。"),
    "Alaska pollock": ("unique_canonical", "狭鳕（Gadus chalcogrammus）生物体名（20 行），库内无变体、无同物种别名。"),
    "Salmon": ("generic_matrix", "鲑属泛称（20 行，可含大西洋鲑/多种太平洋鲑）；与 Chum salmon（大马哈鱼 Oncorhynchus keta，种级）为泛称 vs 具体，不合并。"),
    "Chum salmon": ("species_qualified", "限定大马哈鱼（Oncorhynchus keta）种级，与泛称 Salmon 不同特异性层级。"),
    "Sardinelle": ("species_qualified", "小沙丁鱼属（Sardinella）与沙丁鱼属（Sardina）为不同属/不同种，与 Sardine muscle 跨物种，绝对不合并。"),
    "Bovine blood": ("species_qualified", "限定牛血这一组织/基质来源，与具体蛋白（Hemoglobin/Serum Albumin）为基质 vs 蛋白层级，不合并。"),
    "Bovine brain": ("species_qualified", "限定牛脑组织来源，与其它牛源蛋白/组织不构成同物异名，不合并。"),
    "Porcine hemoglobin": ("species_qualified", "限定猪源血红蛋白；与泛称 Hemoglobin（未声明物种）为具体 vs 泛称，合并会丢物种标注。"),
    "Hemoglobin": ("generic_matrix", "血红蛋白泛称（155 行，未声明物种）；与 Porcine hemoglobin 为泛称 vs 具体，不合并。"),

    # ---- 单一明确蛋白/多肽（无变体） ----
    "Myoglobin": ("unique_canonical", "肌红蛋白（MB），单一明确分子，库内无拼写/命名变体。"),
    "Actin": ("unique_canonical", "肌动蛋白（ACTB/ACTG 家族），库内无变体；与 Tropomyosin/Myosin 类不同分子。"),
    "Tropomyosin": ("unique_canonical", "原肌球蛋白（88 行），单一明确分子（主要过敏原），库内无变体。"),
    "Fibrinogen": ("unique_canonical", "纤维蛋白原（18 行），单一明确分子，库内无变体。"),
    "Fibronectin": ("unique_canonical", "纤连蛋白，单一明确分子，库内无变体。"),
    "Laminin": ("unique_canonical", "层粘连蛋白，单一明确分子，库内无变体。"),
    "Elastin": ("unique_canonical", "弹性蛋白，与 Collagen 为不同结构蛋白，库内无变体。"),
    "Keratin": ("unique_canonical", "角蛋白，单一明确分子家族名，库内无变体。"),
    "Keratin-derived peptide": ("specificity_split", "角蛋白衍生肽（水解/片段产物），与 Keratin 本体分子粒度不同，合并会丢加工/片段信息。"),
    "Silk fibroin": ("unique_canonical", "丝素蛋白（家蚕 Fibroin），与 Keratin 为不同蛋白，库内无变体。"),
    "Hirudin": ("unique_canonical", "水蛭素（65 aa 抗凝肽），单一明确分子，库内无变体。"),
    "Maurocalcine": ("unique_canonical", "蝎毒肽，单一明确分子，库内无变体。"),
    "Histone H2A": ("unique_canonical", "组蛋白 H2A，与 H4 为不同亚型（不同分子），库内无变体。"),
    "Histone H4": ("unique_canonical", "组蛋白 H4，与 H2A 为不同亚型（不同分子），库内无变体。"),
    "Transportan": ("unique_canonical", "嵌合穿膜肽（galanin 与 mastoparan 融合，非天然蛋白），单一明确实体，库内无变体。"),
    "Antennapedia": ("specificity_split", "触角足蛋白（Antennapedia 同源域蛋白），是 Penetratin 的母体；与 Penetratin（其 43-58 同源域肽）为母体 vs 片段，不合并。"),
    "Penetratin": ("specificity_split", "Antennapedia 同源域 43-58 残基穿膜肽，与母体蛋白 Antennapedia 分子粒度不同。"),
    "HIV Tat": ("specificity_split", "『HIV Tat』可能指 HIV-1 Tat 全长蛋白（86 aa），而 'Tat' 常指其 11 aa 转导肽段；粒度可能不同，各 1 行且无收益，不合并。"),
    "Tat": ("unique_canonical", "Tat 转导肽（YGRKKRRQRRR），库内 1 行；与 'HIV Tat' 的粒度关系需人工确认，列为残留候选。"),
    "Cecropin precursor": ("specificity_split", "抗菌肽前体（含信号肽/前序列），与成熟 cecropin 非同一形态；合并会丢加工信息。"),
    "Defensin-like peptide": ("homolog", "『defensin-like』为防御素类似序列（非确切防御素），属同源类似物，不映射到防御素本类。"),
    "Diatos": ("non_protein", "『Diatos』为生物技术公司名（Diatos SA），不能解析为蛋白/来源实体；保留原值并列入治理欠账，禁止猜测映射。"),

    # ---- 非蛋白实体：构造/来源/加工描述 ----
    "Synthetic": ("non_protein", "『Synthetic』描述的是合成来源属性而非蛋白实体；与 Synthetic analog、Artificial construct 语义不同，均不合并，建议归入 provenance 维度治理。"),
    "Synthetic analog": ("non_protein", "『合成类似物』描述构造属性（可指任意母体的类似物），与 Synthetic（合成来源）、Artificial construct 语义不同，不合并。"),
    "Artificial construct": ("non_protein", "『人工构建体』为工程化构造描述，与 Synthetic/Synthetic analog 语义不同，不合并；宜迁移至 provenance 维度。"),
    "Modified peptide": ("non_protein", "『修饰肽』描述的是化学修饰状态（非来源蛋白），与本列语义不匹配；不映射到任何具体蛋白。"),
}

# 残留候选：语义很可能等价，但**超出"纯拼写变体"边界或有粒度风险**，不自动应用，
# 仅写入 sidecar / 报告，交 lead 决策（多数为 1 行，收益极小）。
RESIDUAL_CANDIDATES = (
    {"alias": "Corn zein", "proposed": "Zein",
     "why_not_applied": "限定词 Corn 对 zein 语义冗余，理论等价；但属『加限定词』而非纯拼写变体，"
                         "仅 1 行，按铁律不自动应用。"},
    {"alias": "Soy glycinin", "proposed": "Glycinin",
     "why_not_applied": "限定词 Soy 对 glycinin 语义冗余（定义即大豆 11S 球蛋白）；非纯拼写变体，1 行，不自动应用。"},
    {"alias": "Soy β-conglycinin", "proposed": "β-Conglycinin",
     "why_not_applied": "限定词 Soy 对 β-conglycinin 语义冗余（定义即大豆 7S 球蛋白）；非纯拼写变体，1 行，不自动应用。"},
    {"alias": "Milk casein", "proposed": "Casein",
     "why_not_applied": "Milk 对 casein 冗余；但 Casein 为四亚型聚合家族名，并入后语义仍一致、无信息损失，1 行，交 lead 决策。"},
    {"alias": "Mung bean meal protein", "proposed": "Mung bean protein",
     "why_not_applied": "粕（脱脂副产物）与全豆为不同加工来源，存在加工形态信息差，不建议合并。"},
    {"alias": "Turkey breast", "proposed": "Turkey muscle",
     "why_not_applied": "胸肉为特定解剖部位（可能含非肌肉组分），与泛称肌肉存在部位信息差，不建议合并。"},
    {"alias": "Rice bran", "proposed": "Rice bran protein",
     "why_not_applied": "基质 vs 蛋白组分层级差；仅当 lead 认定本列『来源』口径允许基质名上卷时才可合并。"},
    {"alias": "Scale protein", "proposed": "Fish scale collagen",
     "why_not_applied": "『Scale protein』未指明物种与是否为胶原，上卷会凭空断言，禁止。"},
    {"alias": "Gluten", "proposed": "Wheat gluten",
     "why_not_applied": "Gluten 可为大麦/黑麦来源，并入 Wheat gluten 属跨物种断言，禁止。"},
    {"alias": "Tat", "proposed": "HIV Tat",
     "why_not_applied": "全蛋白 vs 11 aa 肽段粒度不确定，需文献侧人工确认后另行处理。"},
    {"alias": "Spirulina protein", "proposed": "Limnospira (Arthrospira) platensis protein",
     "why_not_applied": "商业名(Spirulina)与分类名(Limnospira platensis)实为同一物种，但属跨命名体系归并、"
                         "影响 54 行且会降低检索友好度，留待 lead 决策（当前仅分别合并了拼写变体）。"},
)

SEED_MARKERS = ("占位",)  # KEEP_RULES 内的占位键不应出现，构建期即剔除并自检


def nfc(text: str) -> str:
    """Unicode NFC 归一，仅用于匹配键；实际写库一律使用 DB 中的原字符串字面量。"""
    return unicodedata.normalize("NFC", text)


def now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


# ---------------------------------------------------------------------------
# 计划构建
# ---------------------------------------------------------------------------
def build_plan(distinct_rows):
    """把 DB 实况 distinct 值 + 规则表 → 完整 mappings（保证 100% 覆盖）。

    distinct_rows: [(value, rows), ...]（已 btrim 之外的**原值**，非空）
    返回 (mappings, stats, unmatched)
    """
    exact = {nfc(v): v for v, _ in distinct_rows}  # nfc键 -> DB原字符串
    rows_of = dict(distinct_rows)

    mappings = {}
    unmatched = []

    # 1) SAFE_MERGE 组
    for g in MERGE_GROUPS:
        ckey = nfc(g["canonical"])
        if ckey not in exact:
            raise SystemExit(f"[FATAL] 合并目标不在库内 distinct 值中：{g['canonical']!r}"
                             f"（规则表与数据不符，拒绝继续）")
        canonical_exact = exact[ckey]
        mappings[canonical_exact] = {
            "canonical": canonical_exact,
            "action": ACTION_SAFE,
            "basis": g["basis"],
            "reason": g["target_reason"],
            "role": "target",
            "rows": rows_of[canonical_exact],
        }
        for alias in g["aliases"]:
            akey = nfc(alias)
            if akey not in exact:
                raise SystemExit(f"[FATAL] 别名不在库内 distinct 值中：{alias!r}"
                                 f"（规则表与数据不符，拒绝继续）")
            a_exact = exact[akey]
            if a_exact == canonical_exact:
                raise SystemExit(f"[FATAL] 别名与目标同一字符串：{alias!r}")
            mappings[a_exact] = {
                "canonical": canonical_exact,
                "action": ACTION_SAFE,
                "basis": g["basis"],
                "reason": g["reason"],
                "role": "alias",
                "rows": rows_of[a_exact],
            }

    # 2) DO_NOT_MERGE（含兜底）
    keep_nfc = {nfc(k): v for k, v in KEEP_RULES.items()
                if not any(m in k for m in SEED_MARKERS)}
    for value, _n in distinct_rows:
        if value in mappings:
            continue
        hit = keep_nfc.get(nfc(value))
        if hit is None:
            unmatched.append(value)
            mappings[value] = {
                "canonical": value,
                "action": ACTION_KEEP,
                "basis": "unmatched_fallback",
                "reason": "未命中显式规则表：按铁律保守不动（绝不猜），请人工补录归类依据。",
                "role": "keep",
                "rows": rows_of[value],
            }
        else:
            category, reason = hit
            mappings[value] = {
                "canonical": value,
                "action": ACTION_KEEP,
                "basis": category,
                "reason": reason,
                "role": "keep",
                "rows": rows_of[value],
            }

    # 3) 统计
    stats = {
        "distinct": len(distinct_rows),
        "rows_total": sum(rows_of.values()),
        "by_action_values": {a: 0 for a in ACTION_ORDER},
        "by_action_rows": {a: 0 for a in ACTION_ORDER},
        "merge_groups": [],
        "rows_changed": 0,
        "rows_in_merge_groups": 0,
    }
    for m in mappings.values():
        stats["by_action_values"][m["action"]] += 1
        stats["by_action_rows"][m["action"]] += m["rows"]
        if m["action"] == ACTION_SAFE:
            stats["rows_in_merge_groups"] += m["rows"]
            if m["role"] == "alias":
                stats["rows_changed"] += m["rows"]
    for g in MERGE_GROUPS:
        canonical_exact = exact[nfc(g["canonical"])]
        alias_exact = [exact[nfc(a)] for a in g["aliases"]]
        stats["merge_groups"].append({
            "canonical": canonical_exact,
            "aliases": alias_exact,
            "rows_canonical": rows_of[canonical_exact],
            "rows_aliases": sum(rows_of[a] for a in alias_exact),
            "rows_changed": sum(rows_of[a] for a in alias_exact),
        })

    stats["distinct_after"] = stats["distinct"] - sum(
        len(g["aliases"]) for g in MERGE_GROUPS)
    return mappings, stats, unmatched


# ---------------------------------------------------------------------------
# 报告
# ---------------------------------------------------------------------------
def print_report(mappings, stats, unmatched, ctx, dry_run):
    mode = "dry-run（只读，不写库）" if dry_run else "APPLY"
    print(f"=== source_protein 规范化归并（{mode}）===")
    print(f"[范围] 表 {TABLE} · 唯一写列 {COLUMN} · DSN {DB_DSN.split('@')[-1]}")
    print(f"[现状] 全表 {ctx['total_rows']} 行；{COLUMN} 非空 {ctx['rows_with_value']} 行、"
          f"NULL/空 {ctx['rows_null']} 行。")
    print(f"       非空 distinct = {ctx['distinct_nonnull']}"
          f"（`count(distinct)`；`select distinct` 行数 = {ctx['distinct_incl_null']}，"
          f"差额 1 为 NULL 这一行）")
    print("       口径说明：任务书所述 146 = 含 NULL 的 distinct 行数；本脚本按非空 145 归并，"
          "NULL 不参与（不会把 NULL 改成字符串）。")

    print("\n=== 1. 分级统计（每值必归一级，合计 = distinct）===")
    print(f"  {'action':<22}{'值数':>6}{'行数':>8}   说明")
    note = {
        ACTION_SAFE: "语义完全相同的拼写/希腊字母/学名变体 → 默认应用",
        ACTION_UNIFY: "仅大小写/空格/连字符差异 → 默认应用",
        ACTION_KEEP: "泛称·具体·物种·层级·片段·形态·非蛋白 → 一律不动",
    }
    for a in ACTION_ORDER:
        print(f"  {a:<22}{stats['by_action_values'][a]:>6}{stats['by_action_rows'][a]:>8}   {note[a]}")
    tot_v = sum(stats['by_action_values'].values())
    tot_r = sum(stats['by_action_rows'].values())
    print(f"  {'合计':<22}{tot_v:>6}{tot_r:>8}")
    assert tot_v == stats["distinct"], "分级未覆盖全部 distinct 值"
    assert tot_r == stats["rows_total"], "分级行数合计与总行数不符"
    print(f"  校验：值数 {tot_v} = distinct {stats['distinct']}；行数 {tot_r} = 非空行 {stats['rows_total']} ✓")

    print("\n=== 2. 影响面 ===")
    print(f"  将改写行数            : {stats['rows_changed']} 行"
          f"（仅别名值所在行；保留写法本身 0 改动）")
    print(f"  合并组覆盖行数        : {stats['rows_in_merge_groups']} 行"
          f"（= 保留写法 {stats['rows_in_merge_groups'] - stats['rows_changed']} + 被改写 "
          f"{stats['rows_changed']}）")
    print(f"  不动行数              : {stats['rows_total'] - stats['rows_changed']} 行")
    print(f"  distinct（非空）      : {stats['distinct']} → {stats['distinct_after']}"
          f"（-{stats['distinct'] - stats['distinct_after']}）")
    print(f"  distinct（含 NULL）   : {stats['distinct'] + 1} → {stats['distinct_after'] + 1}")
    print(f"  全表行数不变          : {ctx['total_rows']}（只改写取值，不增删行）")

    print("\n=== 3. SAFE_MERGE 明细（全列）===")
    for i, g in enumerate(stats["merge_groups"], 1):
        print(f"  [{i}] {g['canonical']!r}  ← 合并目标，保留（{g['rows_canonical']} 行，0 改动）")
        for a in g["aliases"]:
            print(f"      ← {a!r}  （{mappings[a]['rows']} 行 → 改写）")
        print(f"      依据: {mappings[g['canonical']]['basis']}")
        print(f"      理由: {mappings[g['aliases'][0]]['reason']}")
        print(f"      小计: 改写 {g['rows_changed']} 行，覆盖 {g['rows_canonical'] + g['rows_aliases']} 行")
    print(f"  SAFE_MERGE 合计：{len(stats['merge_groups'])} 组 / "
          f"{stats['by_action_values'][ACTION_SAFE]} 个值 / 改写 {stats['rows_changed']} 行")

    print("\n=== 4. UNIFY_SPELLING_ONLY ===")
    if stats["by_action_values"][ACTION_UNIFY] == 0:
        print("  0 个。实测本轮所有「仅字形差异」的值对都涉及希腊字母↔拉丁转写（β/Beta、α/Alpha），")
        print("  已按语义等价归入 SAFE_MERGE；不存在「同字母表、仅大小写/空格/连字符」的独立值对，")
        print("  故该类为空（不制造空转类别）。")
    else:
        print(f"  {stats['by_action_values'][ACTION_UNIFY]} 个值，"
              f"{stats['by_action_rows'][ACTION_UNIFY]} 行")

    print("\n=== 5. DO_NOT_MERGE（按类别，全列 131 值）===")
    buckets = {}
    for v, m in mappings.items():
        if m["action"] == ACTION_KEEP:
            buckets.setdefault(m["basis"], []).append((v, m["rows"]))
    for cat in CATEGORY_LABEL:
        items = sorted(buckets.get(cat, []), key=lambda x: (-x[1], x[0]))
        if not items:
            continue
        print(f"\n  ▸ {cat} —— {CATEGORY_LABEL[cat]}（{len(items)} 值 / "
              f"{sum(n for _, n in items)} 行）")
        for v, n in items:
            print(f"      {n:>4}  {v!r}")
    print(f"\n  DO_NOT_MERGE 合计：{stats['by_action_values'][ACTION_KEEP]} 值 / "
          f"{stats['by_action_rows'][ACTION_KEEP]} 行（全部 0 改动）")

    print("\n=== 6. DO_NOT_MERGE 代表性理由（重点复核项）===")
    focus = [
        "Casein", "Egg white", "Egg white protein", "Sea cucumber", "Oyster",
        "Collagen", "Gelatin", "Gluten", "Wheat gluten", "Corn gluten",
        "Sea cucumber collagen", "Scale protein", "Fish scale", "Muscle",
        "Sardinelle", "Chum salmon", "Hemoglobin", "Serum Albumin",
        "Casein phosphopeptide", "Alpha-casein", "Soy lunasin-like peptide", "Diatos",
    ]
    for v in focus:
        m = mappings.get(v)
        if not m:
            continue
        print(f"  • {v!r}（{m['rows']} 行）[{m['basis']}]")
        print(f"    → 不合并：{m['reason']}")

    print("\n=== 7. 残留候选（语义很可能等价，但本次刻意未应用，交 lead 决策）===")
    for r in RESIDUAL_CANDIDATES:
        print(f"  · {r['alias']} → {r['proposed']}：{r['why_not_applied']}")

    if unmatched:
        print("\n=== ⚠ 未匹配规则表的值（兜底 DO_NOT_MERGE，保守不动）===")
        for v in unmatched:
            print(f"  ! {v!r}（{mappings[v]['rows']} 行）")
    else:
        print("\n[覆盖自检] 145 个非空 distinct 值全部命中显式规则，无兜底项 ✓")

    print("\n=== 8. 列保护 / 幂等 / 回滚 ===")
    print(f"  只 UPDATE {COLUMN} 一列；不碰 peptide_type_code / measure_* / potency_direction /")
    print("  provenance / sequence / needs_review 等任何列；不改表结构；不碰并行流文件。")
    print("  幂等：以『别名值当前是否存在』判定；重跑时别名已不存在 → 0 改动。")
    print(f"  回滚：--apply 前备份 {BACKUP.name}（id + 旧值），--rollback 按 id 还原。")
    print("  NULL 625 行不参与、永不写入字符串。")


# ---------------------------------------------------------------------------
# sidecar / 备份 / apply / rollback
# ---------------------------------------------------------------------------
def write_sidecar(mappings, stats, ctx, unmatched, applied):
    payload = {
        "generated_at": now_iso(),
        "generator": "backend/scripts/normalize_source_protein.py",
        "table": TABLE,
        "column": COLUMN,
        "db_dsn_masked": DB_DSN.replace(":password@", ":***@"),
        "distinct_count": stats["distinct"],
        "distinct_count_including_null": stats["distinct"] + 1,
        "distinct_after": stats["distinct_after"],
        "rows_with_value": ctx["rows_with_value"],
        "rows_total_in_table": ctx["total_rows"],
        "applied": bool(applied),
        "action_vocabulary": {
            ACTION_SAFE: "语义完全相同的拼写/希腊字母转写/学名更新变体；默认应用（仅改 source_protein）。",
            ACTION_UNIFY: "仅大小写/空格/连字符差异（同字母表）；默认应用。",
            ACTION_KEEP: "泛称vs具体、基质vs蛋白、类别vs成员、片段vs母体、加工形态、"
                         "跨物种/跨组织、非蛋白实体、同源类似物；一律不应用。",
        },
        "decision_rules": [
            "只合并语义完全相同的变体；任何『泛称 vs 具体』『物种/组织限定』『基质 vs 分离物』"
            "『片段 vs 母体』『类别 vs 成员』的信息损失一律不合并。",
            "合并方向：canonical 取更规范/更高频写法；两者冲突时取『改动行更少』的一侧，"
            "以免对大行集新增未声明的分子级断言（见 Egg white (Ovalbumin) 组）。",
            "不猜测：无法解析的值（如 'Diatos'）保留原值并标记，不映射到任何蛋白。",
        ],
        "mappings": {
            v: {
                "canonical": m["canonical"],
                "action": m["action"],
                "basis": m["basis"],
                "reason": m["reason"],
                "role": m["role"],
                "rows": m["rows"],
                "changed": (m["action"] == ACTION_SAFE and m["role"] == "alias"),
                "applied": bool(applied and m["action"] == ACTION_SAFE and m["role"] == "alias"),
            }
            for v, m in sorted(mappings.items(), key=lambda kv: (-kv[1]["rows"], kv[0]))
        },
        "summary": {
            "safe_merge_rows": stats["rows_changed"],
            "safe_merge_values": stats["by_action_values"][ACTION_SAFE],
            "safe_merge_groups": len(stats["merge_groups"]),
            "safe_merge_group_rows": stats["rows_in_merge_groups"],
            "unify_spelling_rows": stats["by_action_rows"][ACTION_UNIFY],
            "unify_spelling_values": stats["by_action_values"][ACTION_UNIFY],
            "do_not_merge_rows": stats["by_action_rows"][ACTION_KEEP],
            "do_not_merge_values": stats["by_action_values"][ACTION_KEEP],
            "rows_unchanged": stats["rows_total"] - stats["rows_changed"],
            "distinct_after": stats["distinct_after"],
            "unmatched_fallback_values": len(unmatched),
            "field_notes": {
                "safe_merge_rows": "实际被改写字符串的行数（仅别名侧；保留写法不计）。",
                "safe_merge_group_rows": "合并组覆盖总行数 = 保留写法行 + 被改写行。",
                "unify_spelling_rows": "UNIFY_SPELLING_ONLY 类实际改写行数（本轮为 0）。",
                "do_not_merge_rows": "DO_NOT_MERGE 值所在行数，全部 0 改动。",
            },
        },
        "merge_groups": stats["merge_groups"],
        "residual_candidates_not_applied": list(RESIDUAL_CANDIDATES),
        "unmatched_values": unmatched,
    }
    SIDECAR.write_text(json.dumps(payload, ensure_ascii=False, indent=2, default=str),
                       encoding="utf-8")
    print(f"\n[SIDECAR] 规范化方案 -> {SIDECAR.name}"
          f"（{stats['distinct']} 值全量映射，applied={bool(applied)}）")


def write_backup(touched):
    payload = {
        "note": "normalize_source_protein.py --apply 前备份（供 --rollback 精确还原 source_protein）",
        "generated_at": now_iso(),
        "table": TABLE,
        "column": COLUMN,
        "row_count": len(touched),
        "rows": touched,
    }
    BACKUP.write_text(json.dumps(payload, ensure_ascii=False, indent=2, default=str),
                      encoding="utf-8")
    print(f"[BACKUP] {len(touched)} 行旧值 -> {BACKUP.name}")


async def collect_distinct(conn):
    total = await conn.fetchval(f"SELECT count(*) FROM {TABLE}")
    rows = await conn.fetch(
        f"SELECT {COLUMN} AS v, count(*) AS n FROM {TABLE} "
        f"WHERE {COLUMN} IS NOT NULL AND btrim({COLUMN}) <> '' "
        f"GROUP BY 1 ORDER BY 2 DESC, 1")
    distinct_incl_null = await conn.fetchval(
        f"SELECT count(*) FROM (SELECT DISTINCT {COLUMN} FROM {TABLE}) t")
    return {
        "total_rows": total,
        "distinct_nonnull": len(rows),
        "distinct_incl_null": distinct_incl_null,
        "rows_with_value": sum(r["n"] for r in rows),
        "rows_null": total - sum(r["n"] for r in rows),
        "distinct_rows": [(r["v"], r["n"]) for r in rows],
    }


async def apply_merges(conn, stats):
    """单事务内按别名改写；返回 (touched, changed)。"""
    touched = []
    async with conn.transaction():
        for g in stats["merge_groups"]:
            canonical = g["canonical"]
            for alias in g["aliases"]:
                ids = await conn.fetch(
                    f"SELECT id FROM {TABLE} WHERE {COLUMN} = $1 ORDER BY id", alias)
                if not ids:
                    print(f"  [SKIP-IDEMPOTENT] 别名已不存在（已被合并）：{alias!r}")
                    continue
                await conn.execute(
                    f"UPDATE {TABLE} SET {COLUMN} = $1 WHERE {COLUMN} = $2",
                    canonical, alias)
                print(f"  [APPLY] {alias!r} -> {canonical!r}  （{len(ids)} 行）")
                touched.extend({"id": r["id"], "old": alias, "new": canonical} for r in ids)
    return touched


async def rollback(conn):
    if not BACKUP.exists():
        print(f"[ROLLBACK] 未找到备份 {BACKUP.name}，无本批记录可回滚。")
        return
    data = json.loads(BACKUP.read_text(encoding="utf-8"))
    entries = data.get("rows", [])
    if not entries:
        print("[ROLLBACK] 备份为空，无需回滚。")
        return
    restored = skipped = 0
    async with conn.transaction():
        for e in entries:
            cur = await conn.fetchval(
                f"SELECT {COLUMN} FROM {TABLE} WHERE id = $1 FOR UPDATE", e["id"])
            if cur is None:
                skipped += 1
                continue
            if cur != e["new"]:
                print(f"  [SKIP-DRIFT] id={e['id']} 当前值={cur!r} 非备份新值，跳过（不覆盖他人改动）")
                skipped += 1
                continue
            await conn.execute(f"UPDATE {TABLE} SET {COLUMN} = $1 WHERE id = $2",
                               e["old"], e["id"])
            restored += 1
    print(f"[ROLLBACK] 已还原本批 {restored}/{len(entries)} 行 {COLUMN}；"
          f"跳过 {skipped}（已漂移或行已删除）。")


async def run(do_apply):
    conn = await asyncpg.connect(DB_DSN)
    try:
        ctx = await collect_distinct(conn)
        if ctx["distinct_nonnull"] == 0:
            print("[ABORT] 该列无非空值，无事可做。")
            return
        mappings, stats, unmatched = build_plan(ctx["distinct_rows"])
        print_report(mappings, stats, unmatched, ctx, dry_run=not do_apply)
        write_sidecar(mappings, stats, ctx, unmatched, applied=do_apply)

        if not do_apply:
            print(f"\n[dry-run] 未写库、未生成 {BACKUP.name}。"
                  f"若执行将改写 {stats['rows_changed']} 行 / "
                  f"distinct {stats['distinct']} -> {stats['distinct_after']}。")
            print("确认后执行：")
            print("  python scripts/normalize_source_protein.py --apply --yes-i-know")
            return

        print("\n=== 9. 写入 ===")
        touched = await apply_merges(conn, stats)
        if touched:
            write_backup(touched)
        else:
            print("[APPLY] 别名值均已不存在（库已是目标状态），本轮 0 改动；未覆盖备份。")
        after = await collect_distinct(conn)
        print(f"[VERIFY] 写后非空 distinct = {after['distinct_nonnull']}"
              f"（预期 {stats['distinct_after']}）；非空行 {after['rows_with_value']}"
              f"（预期 {ctx['rows_with_value']}，只改值不增删行）")
        print(f"[VERIFY] 全表行数 {after['total_rows']}（预期 {ctx['total_rows']}）")
        if after["distinct_nonnull"] == stats["distinct_after"]:
            print("[VERIFY] ✓ distinct 收敛与方案一致")
        else:
            print("[VERIFY] ⚠ distinct 与方案不一致，请人工核查")
        print(f"[APPLY] 实际改写 {len(touched)} 行；仅 {COLUMN} 一列；"
              f"回滚：--rollback --yes-i-know")
    finally:
        await conn.close()


async def run_rollback():
    conn = await asyncpg.connect(DB_DSN)
    try:
        await rollback(conn)
    finally:
        await conn.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="实际写库（默认 dry-run）")
    ap.add_argument("--rollback", action="store_true", help="按备份还原本批")
    ap.add_argument("--yes-i-know", action="store_true", help="写/回滚 二次确认硬守卫")
    args = ap.parse_args()
    if args.apply and args.rollback:
        print("[REFUSING] --apply 与 --rollback 不可同时使用。")
        sys.exit(2)
    if (args.apply or args.rollback) and not args.yes_i_know:
        print("[REFUSING] --apply/--rollback 需二次确认：请加 --yes-i-know（先 dry-run 核对）。")
        sys.exit(3)
    if args.rollback:
        asyncio.run(run_rollback())
        return
    asyncio.run(run(do_apply=args.apply))


if __name__ == "__main__":
    main()
