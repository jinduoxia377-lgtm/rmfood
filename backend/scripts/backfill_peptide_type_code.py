# -*- coding: utf-8 -*-
"""D1 来源蛋白分类补全：source_protein → peptide_type_code 确定性映射回填（v2, mapping_v1）。

背景（实测，见 dry-run / lead 现场探查）：
    bioactive_peptides 共 8451 行。peptide_type_code（D1 来源蛋白分类）仅 290 行有值
    （3.43%），其余 8161 行 NULL；而 source_protein 7826 行有值（92.6%，146 个 distinct
    全称）。词表 peptide_type_categories（dimension='peptide_type'，18 个码）已就绪，
    FK: bioactive_peptides.peptide_type_code → peptide_type_categories.code。

本脚本做什么：
    把 source_protein 的**全部 146 个 distinct 精确全称**逐一对齐到 18 码之一（或显式
    判定为不可归类），只对 peptide_type_code IS NULL 的行写入判定结果。

为什么这是「定义性分类」而不是「猜」：
    D1 是**来源蛋白类别**（不是功效、不是序列、不是活性值）。source_protein 字段本身
    就是对来源蛋白的声明；把 Collagen → COL、β-Casein → MILK-CAS 是把同一个已知蛋白
    归入词表已定义的同名蛋白家族，属**定义性映射**：每条映射都能逐字引用
    peptide_type_categories.name_cn / definition。它不新增任何事实断言，也不推断
    肽的活性/结构/证据等级。判不清的一律 NULL（见下）。

三级判定（confidence）：
    CERTAIN      —— 定义性确定，可应用。source_protein 明确点名某蛋白家族，且该家族被
                    词表 definition 逐字命名（或为同一家族的无歧义同义全称）。
    AMBIGUOUS    —— 食源可判但**无法确定性落到唯一 code**，留 NULL。三种情形：
                    (a) 只给到物种/组织泛称，无法确定蛋白家族（如 Salmon 可能是鱼肉
                        也可能是鱼皮胶原）；
                    (b) 18 码中无对应语义（如 Histone/Laminin/Fibronectin/Elastin/
                        Fibrinogen 等核蛋白/细胞外基质/血浆蛋白）；
                    (c) 跨码冲突（如 Prolamin —— 玉米醇溶蛋白与小麦麦醇溶蛋白都叫
                        prolamin）。
    OUT_OF_SCOPE —— **非食源性肽**，out_of_scope=true，留 NULL 并作为数据质量发现上报：
                    合成/人工设计肽（Synthetic / Synthetic analog / Artificial construct
                    / Modified peptide）、载体/细胞穿透肽（Diatos / Transportan /
                    Penetratin / Antennapedia / HIV Tat / Tat）、非食用生物来源
                    （Hirudin 水蛭 / Maurocalcine 蝎毒 / Cecropin 昆虫 / Silk fibroin 蚕丝）。
                    这约 107 行混在食源肽库里，**绝不**塞成食源码。

词表口径说明（重要，已核实）：
    definition 以 HEAD 侧车 backend/scripts/peptide_type_code_whitelist.json（commit
    6127ebec「D1 词表修正」）为准——该版 ALB 定义逐字点名"食品级血浆/血液蛋白水解物
    （含血红蛋白 hemoglobin 等血液源蛋白）"，MEAT 定义已拓宽为"肌源性蛋白，含肌浆蛋白
    （肌红蛋白 myoglobin 等）及各类肌肉组织来源"。**live DB 的 definition 文本落后该提交
    一个版本**（ALB 未含 hemoglobin、MEAT 未含 myoglobin），属 seed 需重跑的口径滞后，
    本脚本**不改词表**，只按已审定的定义做映射并在 sidecar 标注。

非破坏 / 幂等 / 可回滚 / 控范围（照 backfill_synthetic_measures.py 范式）：
    - 只 UPDATE **peptide_type_code 一列**，且 WHERE 恒带 `peptide_type_code IS NULL`：
      已有值的 290 行**物理不可达、绝不回退/覆盖**；不碰 source_protein、不碰词表、
      不碰 measure_*/potency_direction。**刻意不写 updated_at**（严守"只写一列"）。
    - 幂等：目标值只由 source_protein 决定，写入条件恒为 IS NULL → 重跑 0 变化。
    - --apply 前把将改动行（id + 旧值 + 新 code）备份到 backfill_type_code_backup.json。
    - --rollback：仅按备份 id 集合、且当前值仍等于本脚本写入值的行，精确还原旧值（NULL）。
    - --dry-run（默认）不写库、不落备份；仅生成/刷新审计 sidecar。
    - FK 预检：写入前校验全部目标 code ⊆ 词表 18 码，越界即拒绝执行。

覆盖完整性守卫：
    - 若 DB 出现映射表未覆盖的 distinct source_protein → 打印 [MAPPING GAP] 并退出码 5
      （不允许"未分类"悄悄混成默认值）。--allow-gaps 可降级为警告。
    - 映射表中 DB 已不存在的 key → 打印 [STALE] 提示（无害，防错拼写）。

用法:
  python scripts/backfill_peptide_type_code.py                          # dry-run（默认）
  python scripts/backfill_peptide_type_code.py --print-mapping          # dry-run + 全表
  python scripts/backfill_peptide_type_code.py --apply --yes-i-know     # 写库（先备份）
  python scripts/backfill_peptide_type_code.py --rollback --yes-i-know  # 按备份还原本批
"""
import argparse
import asyncio
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

_HERE = Path(__file__).resolve().parent
DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
SIDECAR = _HERE / "peptide_type_mapping_sidecar.json"
BACKUP = _HERE / "backfill_type_code_backup.json"
TABLE = "bioactive_peptides"
VOCAB_TABLE = "peptide_type_categories"
DIMENSION = "peptide_type"
MAPPING_VERSION = "source_protein_mapping_v1"
CODE_COLUMN = "peptide_type_code"

CERTAIN = "CERTAIN"
AMBIGUOUS = "AMBIGUOUS"
OUT_OF_SCOPE = "OUT_OF_SCOPE"

# ---------------------------------------------------------------------------
# 词表依据（name_cn / definition 逐字引用，仅用于 reason 与 sidecar.basis）
#   注：definition 文本取自 HEAD sidecar（6127ebec）；live DB 落后一版（见模块 docstring）。
# ---------------------------------------------------------------------------
VOCAB_BASIS = {
    "COL": "COL『胶原/明胶类』：来自胶原（I/II/III 型）或明胶的蛋白家族，富 Gly-Pro-Hyp 并含羟脯氨酸（Hyp）",
    "SOY": "SOY『大豆蛋白』：来自大豆储藏蛋白（7S/11S 球蛋白及 2S 白蛋白）",
    "MILK-CAS": "MILK-CAS『酪蛋白』：来自乳磷蛋白（αs1/αs2/β/κ 酪蛋白），β-Casein 属其亚组分不单列",
    "MILK-WHEY": "MILK-WHEY『乳清蛋白』：来自乳清蛋白（β-乳球蛋白/α-乳白蛋白/乳铁蛋白）",
    "EGG-W": "EGG-W『蛋清蛋白』：来自蛋清蛋白（卵白蛋白/溶菌酶/卵转铁蛋白），且注 ovalbumin 与 ALB 互斥",
    "EGG-Y": "EGG-Y『蛋黄蛋白』：来自蛋黄蛋白（卵黄蛋白/卵黄高磷蛋白 phosvitin）",
    "ALB": "ALB『血清白蛋白』：来自血浆/血清白蛋白的球状蛋白家族，无 Hyp、含二硫键；注覆盖食品级血浆/血液蛋白水解物（含血红蛋白 hemoglobin 等血液源蛋白）",
    "PEA": "PEA『豌豆蛋白』：来自豌豆储藏蛋白（legumin/vicilin 球蛋白 + 白蛋白）",
    "WHT": "WHT『小麦蛋白』：来自小麦储藏蛋白（麦谷蛋白 glutenin + 麦醇溶蛋白 gliadin）",
    "ZEIN": "ZEIN『玉米醇溶蛋白』：来自玉米醇溶蛋白（prolamin），溶于含水乙醇",
    "CORN": "CORN『玉米蛋白(非醇溶)』：来自玉米非醇溶蛋白（玉米谷蛋白/球蛋白），用于记为 Corn protein 而非 Zein 的情形",
    "RICE": "RICE『大米蛋白』：来自大米储藏蛋白，以谷蛋白（glutelin）为主",
    "MEAT": "MEAT『肌原纤维蛋白/肌源性蛋白』：来自畜/禽/鱼肉肌源性蛋白，含肌原纤维（肌球蛋白/肌动蛋白/原肌球蛋白）与肌浆蛋白（肌红蛋白）及肌肉组织来源",
    "ALG": "ALG『藻类蛋白』：来自藻类（螺旋藻/小球藻等）蛋白，含藻胆蛋白",
    "OAT": "OAT『燕麦蛋白』：来自燕麦种子储藏蛋白",
    "SES": "SES『芝麻蛋白』：来自芝麻种子储藏蛋白",
    "MUNG": "MUNG『绿豆蛋白』：来自绿豆种子储藏蛋白",
    "LENTIL": "LENTIL『扁豆蛋白』：来自扁豆种子储藏蛋白",
}

# ---------------------------------------------------------------------------
# 映射表：source_protein（exact string，与 DB 逐字一致）→ (code|None, confidence, reason)
#   code=None 表示显式判定为不可归类（AMBIGUOUS 或 OUT_OF_SCOPE），留 NULL。
#   覆盖全部 146 个 distinct 值；行数见 dry-run / sidecar（脚本运行时会补 rows）。
# ---------------------------------------------------------------------------
MAPPING = {
    # ===================== 胶原/明胶 COL =====================
    "Collagen": ("COL", CERTAIN, "胶原本体，与 COL 定义同指（I/II/III 型胶原家族）"),
    "Gelatin": ("COL", CERTAIN, "明胶为胶原部分水解产物，COL 定义明列『胶原…或明胶』"),
    "Collagen type I": ("COL", CERTAIN, "I 型胶原，COL 定义逐字列举 I/II/III 型"),
    "Fish collagen": ("COL", CERTAIN, "鱼源胶原，COL 定义的物种变体（定义未限定物种）"),
    "Fish bone collagen": ("COL", CERTAIN, "鱼骨胶原，同上（组织变体不改蛋白家族）"),
    "Fish scale collagen": ("COL", CERTAIN, "鱼鳞胶原，同上"),
    "Fish skin collagen": ("COL", CERTAIN, "鱼皮胶原，同上"),
    "Marine collagen": ("COL", CERTAIN, "海洋胶原，同上"),
    "Porcine collagen": ("COL", CERTAIN, "猪皮/猪骨胶原，同上"),
    "Sea cucumber collagen": ("COL", CERTAIN, "海参体壁胶原，同上（明确 collagen 语境）"),

    # ===================== 大豆 SOY =====================
    "Soy protein": ("SOY", CERTAIN, "大豆蛋白本体，SOY 定义同指"),
    "Glycinin": ("SOY", CERTAIN, "大豆 11S 球蛋白即 glycinin，属 SOY 定义的 7S/11S 球蛋白"),
    "Soy glycinin": ("SOY", CERTAIN, "同上（显式 Soy 前缀）"),
    "β-Conglycinin": ("SOY", CERTAIN, "大豆 7S 球蛋白即 β-conglycinin，属 SOY 定义 7S 球蛋白"),
    "Soy β-conglycinin": ("SOY", CERTAIN, "同上"),
    "Lunasin": ("SOY", CERTAIN, "Lunasin 为大豆 2S 白蛋白源肽，SOY 定义含『2S 白蛋白』"),
    "Soy lunasin-like peptide": ("SOY", CERTAIN, "同上（大豆 lunasin 类似肽）"),
    "Soybean 2S albumin (Gm2S1)": ("SOY", CERTAIN, "大豆 2S 白蛋白 Gm2S1，SOY 定义逐字含『2S 白蛋白』"),

    # ===================== 乳酪蛋白 MILK-CAS =====================
    "Casein": ("MILK-CAS", CERTAIN, "酪蛋白本体，MILK-CAS 定义同指"),
    "Milk casein": ("MILK-CAS", CERTAIN, "同上（显式 Milk 前缀）"),
    "αs1-Casein": ("MILK-CAS", CERTAIN, "MILK-CAS 定义逐字列举 αs1/αs2/β/κ 酪蛋白"),
    "αs2-Casein": ("MILK-CAS", CERTAIN, "同上"),
    "β-Casein": ("MILK-CAS", CERTAIN, "定义逐字注明『β-Casein 属其亚组分，不单列』"),
    "Beta-casein": ("MILK-CAS", CERTAIN, "同上（ASCII 拼写变体）"),
    "κ-Casein": ("MILK-CAS", CERTAIN, "定义逐字列举 κ 酪蛋白"),
    "Alpha-casein": ("MILK-CAS", CERTAIN, "α-酪蛋白（αs1/αs2 统称），属定义列举的酪蛋白家族"),
    "αs1-Casein f(66-70)": ("MILK-CAS", CERTAIN, "αs1-酪蛋白片段 f(66-70)，母体蛋白属 MILK-CAS"),
    "Casein phosphopeptide": ("MILK-CAS", CERTAIN, "酪蛋白磷酸肽源自乳磷蛋白（含磷酸化 Ser），定义同指"),

    # ===================== 乳清 MILK-WHEY =====================
    "Whey protein": ("MILK-WHEY", CERTAIN, "乳清蛋白本体，MILK-WHEY 定义同指"),
    "Whey protein isolate": ("MILK-WHEY", CERTAIN, "乳清蛋白分离物，同一蛋白家族"),
    "Milk whey": ("MILK-WHEY", CERTAIN, "同上"),
    "β-Lactoglobulin": ("MILK-WHEY", CERTAIN, "MILK-WHEY 定义逐字列举 β-乳球蛋白"),
    "Beta-lactoglobulin": ("MILK-WHEY", CERTAIN, "同上（ASCII 拼写变体）"),
    "Beta-lactoglobulin (f142-148)": ("MILK-WHEY", CERTAIN, "β-乳球蛋白片段 f142-148，母体蛋白属 MILK-WHEY"),
    "α-Lactalbumin": ("MILK-WHEY", CERTAIN, "MILK-WHEY 定义逐字列举 α-乳白蛋白"),
    "Alpha-lactalbumin": ("MILK-WHEY", CERTAIN, "同上（ASCII 拼写变体）"),
    "Lactoferrin": ("MILK-WHEY", CERTAIN, "MILK-WHEY 定义逐字列举乳铁蛋白"),
    "Lactoferricin B": ("MILK-WHEY", CERTAIN, "乳铁蛋白来源抗菌肽（lactoferrin f17-41），母体蛋白属 MILK-WHEY"),

    # ===================== 蛋清 EGG-W / 蛋黄 EGG-Y =====================
    "Egg white protein": ("EGG-W", CERTAIN, "蛋清蛋白本体，EGG-W 定义同指"),
    "Egg white": ("EGG-W", CERTAIN, "蛋清（组织即定义材料）"),
    "Egg white (Ovalbumin)": ("EGG-W", CERTAIN, "蛋清卵白蛋白，EGG-W 定义逐字列举卵白蛋白"),
    "Ovalbumin": ("EGG-W", CERTAIN, "卵白蛋白，定义注明『ovalbumin 属此类，与 ALB 互斥』"),
    "Egg white lysozyme": ("EGG-W", CERTAIN, "蛋清溶菌酶，定义逐字列举溶菌酶"),
    "Lysozyme": ("EGG-W", CERTAIN, "食品级溶菌酶即蛋清溶菌酶（E1105），定义列举溶菌酶"),
    "Ovotransferrin": ("EGG-W", CERTAIN, "卵转铁蛋白，定义逐字列举卵转铁蛋白"),
    "Egg yolk": ("EGG-Y", CERTAIN, "蛋黄（组织即定义材料）"),
    "Egg yolk protein": ("EGG-Y", CERTAIN, "蛋黄蛋白本体，EGG-Y 定义同指"),

    # ===================== 血清/血液 ALB =====================
    "Serum Albumin": ("ALB", CERTAIN, "血清白蛋白本体，ALB 定义同指（BSA 球状、无 Hyp、含二硫键）"),
    "Bovine serum albumin": ("ALB", CERTAIN, "定义逐字点名 BSA"),
    "Hemoglobin": ("ALB", CERTAIN,
                   "血红蛋白为血液源蛋白；ALB 定义注『覆盖食品级血浆/血液蛋白水解物（含血红蛋白 "
                   "hemoglobin 等血液源蛋白）』。注意 protein 化学上血红蛋白属血液、myoglobin 才属肌肉"
                   "（MEAT 定义点名的是 myoglobin）"),
    "Porcine hemoglobin": ("ALB", CERTAIN, "猪血红蛋白，同上血液源蛋白"),
    "Bovine blood": ("ALB", CERTAIN, "牛血（血液蛋白水解物），ALB 定义注覆盖血液源蛋白"),

    # ===================== 肌源 MEAT =====================
    "Muscle protein": ("MEAT", CERTAIN, "肌肉蛋白本体，MEAT 定义同指"),
    "Muscle": ("MEAT", CERTAIN, "肌肉（组织即定义材料）"),
    "Myoglobin": ("MEAT", CERTAIN, "肌红蛋白为肌肉特有肌浆蛋白，MEAT 定义注『含肌浆蛋白（肌红蛋白 myoglobin 等）』"),
    "Actin": ("MEAT", CERTAIN, "肌动蛋白，MEAT 定义逐字列举肌动蛋白 actin"),
    "Tropomyosin": ("MEAT", CERTAIN, "原肌球蛋白为肌原纤维细肌丝组分，定义注含原肌球蛋白 tropomyosin"),
    "Beef myofibrillar protein": ("MEAT", CERTAIN, "牛肌原纤维蛋白，定义注示例含 Beef myofibrillar protein"),
    "Turkey muscle": ("MEAT", CERTAIN, "火鸡肌肉（组织即定义材料）"),
    "Turkey breast": ("MEAT", CERTAIN, "火鸡胸肉（肌肉组织）"),
    "Sardine muscle": ("MEAT", CERTAIN, "沙丁鱼肌肉（组织即定义材料）"),
    "Tuna muscle": ("MEAT", CERTAIN, "金枪鱼肌肉（组织即定义材料）"),
    "Fish muscle": ("MEAT", CERTAIN, "鱼肉（组织即定义材料，定义注示例含 Fish muscle）"),
    "Chicken breast": ("MEAT", CERTAIN, "鸡胸肉（肌肉组织，定义注示例含 Chicken breast）"),

    # ===================== 豌豆 PEA =====================
    "Pea protein": ("PEA", CERTAIN, "豌豆蛋白本体，PEA 定义同指"),
    "Legumin": ("PEA", CERTAIN,
                "legumin 即豆科 11S 球蛋白的经典名，PEA 定义逐字列举『legumin/vicilin 球蛋白』；"
                "大豆的 11S 球蛋白在库中以专名 Glycinin 单列（已映射 SOY），二者不混"),
    "Vicilin": ("PEA", CERTAIN,
                "vicilin 即豆科 7S 球蛋白的经典名，PEA 定义逐字列举『legumin/vicilin 球蛋白』；"
                "大豆 7S 球蛋白以专名 β-Conglycinin 单列（已映射 SOY）"),

    # ===================== 小麦 WHT =====================
    "Wheat protein": ("WHT", CERTAIN, "小麦蛋白本体，WHT 定义同指"),
    "Wheat gluten": ("WHT", CERTAIN, "小麦面筋即麦谷蛋白+麦醇溶蛋白复合体，定义同指"),
    "Wheat gluten hydrolysate": ("WHT", CERTAIN, "小麦面筋水解物，同一蛋白家族"),
    "Gluten": ("WHT", CERTAIN, "面筋（gluten）在小麦语境即麦谷蛋白+麦醇溶蛋白，定义同指"),
    "Glutenin": ("WHT", CERTAIN, "麦谷蛋白（glutenin），定义逐字列举『麦谷蛋白』"),
    "Gliadin": ("WHT", CERTAIN, "麦醇溶蛋白（gliadin），定义逐字列举『麦醇溶蛋白』"),
    "Wheat germ": ("WHT", CERTAIN, "小麦胚芽为小麦籽粒组织，按 code 名『小麦蛋白』归小麦源；注：定义限『储藏蛋白』，胚芽以球蛋白/白蛋白为主（组织级归类，非跨物种）"),

    # ===================== 玉米 ZEIN / CORN =====================
    "Zein": ("ZEIN", CERTAIN, "玉米醇溶蛋白本体，ZEIN 定义同指（溶于含水乙醇）"),
    "Corn zein": ("ZEIN", CERTAIN, "同上（显式 Corn 前缀）"),
    "Corn protein": ("CORN", CERTAIN, "CORN 定义明定『用于记为 Corn protein 而非 Zein 的情形』"),
    "Corn gluten": ("CORN", CERTAIN, "玉米黄粉/玉米面筋（非醇溶蛋白为主），属 CORN『玉米蛋白(非醇溶)』"),

    # ===================== 大米 RICE =====================
    "Rice protein": ("RICE", CERTAIN, "大米蛋白本体，RICE 定义同指"),
    "Rice peptide": ("RICE", CERTAIN, "大米肽，同一蛋白家族"),
    "Rice bran protein": ("RICE", CERTAIN, "米糠蛋白，RICE 定义的物种/组织变体"),
    "Rice bran": ("RICE", CERTAIN, "米糠（大米籽粒组织，定义材料级）"),
    "Glutelin": ("RICE", CERTAIN,
                 "谷蛋白（glutelin）是 RICE 定义逐字点名的『以谷蛋白为主』；小麦对应的麦谷蛋白"
                 "为 glutenin（库中 Glutenin 单列→WHT），二者非同物，故不归 WHT"),

    # ===================== 藻类 ALG =====================
    "Spirulina protein": ("ALG", CERTAIN, "螺旋藻蛋白，ALG 定义逐字列举螺旋藻"),
    "Spirulina": ("ALG", CERTAIN, "螺旋藻（定义列举的藻属）"),
    "Arthrospira platensis protein": ("ALG", CERTAIN, "钝顶节旋藻（螺旋藻的现用学名）蛋白"),
    "Limnospira (Arthrospira) platensis protein": ("ALG", CERTAIN, "同上（Limnospira 为新属名）"),
    "Chlorella protein": ("ALG", CERTAIN, "小球藻蛋白，ALG 定义逐字列举小球藻"),
    "Chlorella": ("ALG", CERTAIN, "小球藻（定义列举的藻属）"),

    # ===================== 燕麦/芝麻/绿豆/扁豆 =====================
    "Oat": ("OAT", CERTAIN, "燕麦（定义材料级，OAT『燕麦种子储藏蛋白』）"),
    "Oat kernel protein": ("OAT", CERTAIN, "燕麦籽粒蛋白，OAT 定义同指"),
    "Sesame protein": ("SES", CERTAIN, "芝麻蛋白本体，SES 定义同指"),
    "Black sesame protein": ("SES", CERTAIN, "黑芝麻蛋白，SES 的品种变体（同物种 Sesamum indicum）"),
    "Sesame globulin": ("SES", CERTAIN, "芝麻球蛋白为芝麻种子储藏蛋白主要组分，SES 定义同指"),
    "Mung bean protein": ("MUNG", CERTAIN, "绿豆蛋白本体，MUNG 定义同指"),
    "Mung bean meal protein": ("MUNG", CERTAIN, "绿豆粉/豆粕蛋白，MUNG 定义同指"),
    "Red lentil protein isolate": ("LENTIL", CERTAIN, "红扁豆蛋白分离物，LENTIL 定义同指"),
    "Lentil protein hydrolysate": ("LENTIL", CERTAIN, "扁豆蛋白酶解物，同一蛋白家族"),

    # ===================== AMBIGUOUS：物种/组织泛称，蛋白家族不可判定 =====================
    "Salmon": (None, AMBIGUOUS, "仅物种名。鱼肉→MEAT，鱼皮/鱼骨→COL 皆常见，蛋白家族不可判定"),
    "Chum salmon": (None, AMBIGUOUS, "同上（大麻哈鱼物种名，未指明组织/蛋白家族）"),
    "Alaska pollock": (None, AMBIGUOUS, "同上（狭鳕物种名；鱼糜/鱼皮胶原均常见）"),
    "Tuna": (None, AMBIGUOUS, "同上（金枪鱼物种名，未指明组织）"),
    "Sardinelle": (None, AMBIGUOUS, "同上（沙丁鱼属物种名，未指明组织）"),
    "Turkey": (None, AMBIGUOUS, "同上（仅物种名，未指明肌肉组织；Turkey breast/muscle 已单列→MEAT）"),
    "Sea cucumber": (None, AMBIGUOUS, "仅『海参』泛称；体壁胶原→COL 与海参蛋白水解物→其它均可能，"
                                      "库中另有 Sea cucumber collagen 已明确→COL"),
    "Roe protein": (None, AMBIGUOUS, "鱼卵蛋白（卵黄蛋白/卵膜蛋白为主），非鸡卵，18 码无对应；"
                                    "EGG-Y 限蛋黄蛋白（禽蛋），不可外推"),
    "Scale protein": (None, AMBIGUOUS, "仅『鳞片蛋白』；鱼鳞以 I 型胶原为主但也含其它基质蛋白，"
                                      "未点名 collagen 故不归 COL"),
    "Fish scale": (None, AMBIGUOUS, "同上（组织名，非 collagen 明确语境；Fish scale collagen 已单列→COL）"),
    "Fish skin": (None, AMBIGUOUS, "同上（组织名；Fish skin collagen 已单列→COL）"),
    "Mussel protein": (None, AMBIGUOUS, "贻贝（软体动物）蛋白；MEAT 定义限畜/禽/鱼肉肌源性，"
                                       "软体动物无对应码"),
    "Blue mussel": (None, AMBIGUOUS, "同上（紫贻贝物种名）"),
    "Oyster protein": (None, AMBIGUOUS, "牡蛎（软体动物）蛋白；18 码无软体动物对应"),
    "Oyster": (None, AMBIGUOUS, "同上（物种名）"),
    "Jellyfish": (None, AMBIGUOUS, "水母（刺胞动物）蛋白；18 码无对应"),
    "Prolamin": (None, AMBIGUOUS, "醇溶蛋白泛称：玉米（ZEIN 定义括注 prolamin）与小麦（WHT 的 gliadin）"
                                 "皆属醇溶蛋白，仅此值无法判定作物，跨码冲突故留 NULL"),

    # ===================== AMBIGUOUS：18 码无语义对应（核蛋白/ECM/血浆/其它食源蛋白）==========
    "Histone H2A": (None, AMBIGUOUS, "组蛋白（核蛋白），非 18 码任何蛋白家族；留 NULL 记词表缺口"),
    "Histone H4": (None, AMBIGUOUS, "同上（组蛋白 H4）"),
    "Laminin": (None, AMBIGUOUS, "层粘连蛋白（基底膜 ECM 糖蛋白），18 码无语义对应"),
    "Fibronectin": (None, AMBIGUOUS, "纤连蛋白（ECM/血浆糖蛋白），18 码无语义对应"),
    "Elastin": (None, AMBIGUOUS, "弹性蛋白（ECM 结构蛋白），18 码无语义对应；不属 COL（无 Gly-Pro-Hyp 三螺旋）"),
    "Fibrinogen": (None, AMBIGUOUS, "纤维蛋白原（血浆凝血蛋白）；ALB 定义限『白蛋白』家族，不可外推"),
    "Keratin": (None, AMBIGUOUS, "角蛋白（毛发/羽/表皮结构蛋白），非食源蛋白家族，18 码无对应"),
    "Keratin-derived peptide": (None, AMBIGUOUS, "同上（角蛋白源肽）"),
    "Yeast extract": (None, AMBIGUOUS, "酵母抽提物（真菌源，非 18 码：ALG 限藻类），留 NULL 记词表缺口"),
    "Amaranth protein": (None, AMBIGUOUS, "苋菜籽蛋白，18 码无对应（食源种子蛋白的词表缺口）"),
    "Chia seed protein": (None, AMBIGUOUS, "奇亚籽蛋白，18 码无对应（食源种子蛋白的词表缺口）"),
    "Hemp seed": (None, AMBIGUOUS, "火麻仁籽蛋白，18 码无对应（食源种子蛋白的词表缺口）"),
    "Walnut protein": (None, AMBIGUOUS, "核桃蛋白，18 码无对应（食源坚果蛋白的词表缺口）"),
    "Bovine brain": (None, AMBIGUOUS, "牛脑组织（非肌肉/血液/乳/蛋），18 码无对应组织大类"),
    "Chicken egg": (None, AMBIGUOUS, "整蛋泛称，未区分蛋清（EGG-W）与蛋黄（EGG-Y），跨码冲突"),
    "Defensin-like peptide": (None, AMBIGUOUS, "防御素类抗菌肽泛称（植物/昆虫来源皆可），非 18 码所列食品蛋白家族"),

    # ===================== OUT_OF_SCOPE：非食源性（合成/设计/非食用生物来源）=====================
    "Synthetic": (None, OUT_OF_SCOPE, "合成肽，非食源性来源蛋白——无可归类的 source protein"),
    "Synthetic analog": (None, OUT_OF_SCOPE, "合成类似物，非食源性"),
    "Artificial construct": (None, OUT_OF_SCOPE, "人工构建序列，非食源性"),
    "Modified peptide": (None, OUT_OF_SCOPE, "修饰肽（描述化学修饰而非来源蛋白），非食源性来源信息"),
    "Diatos": (None, OUT_OF_SCOPE, "Diatos 载体肽（生物技术公司递送载体），非食源性"),
    "Transportan": (None, OUT_OF_SCOPE, "Transportan 设计型细胞穿透肽（galanin-mastoparan 杂合），非食源性"),
    "Penetratin": (None, OUT_OF_SCOPE, "Penetratin 设计型 CPP（源自 Antennapedia 同源域），非食源性"),
    "Antennapedia": (None, OUT_OF_SCOPE, "果蝇 Antennapedia 同源域肽（CPP 原型），非食源性"),
    "HIV Tat": (None, OUT_OF_SCOPE, "HIV Tat 蛋白转导域，病毒来源，非食源性"),
    "Tat": (None, OUT_OF_SCOPE, "同上（Tat 缩写）"),
    "Maurocalcine": (None, OUT_OF_SCOPE, "蝎毒肽（Scorpio maurus），非食源性"),
    "Hirudin": (None, OUT_OF_SCOPE, "水蛭素（医蛭唾液抗凝肽），非食源性"),
    "Cecropin precursor": (None, OUT_OF_SCOPE, "天蚕素前体（昆虫抗菌肽），非食源性"),
    "Silk fibroin": (None, OUT_OF_SCOPE, "丝素蛋白（蚕丝，纺织材料），非食源性"),
}

# AMBIGUOUS 值的候选 code（供 lead 一键裁决；本脚本**不**据此写入）
CANDIDATES = {
    "Salmon": ["MEAT"],
    "Chum salmon": ["MEAT"],
    "Alaska pollock": ["MEAT"],
    "Tuna": ["MEAT"],
    "Sardinelle": ["MEAT"],
    "Turkey": ["MEAT"],
    "Sea cucumber": ["COL"],
    "Scale protein": ["COL"],
    "Fish scale": ["COL"],
    "Fish skin": ["COL"],
    "Prolamin": ["ZEIN", "WHT"],
    "Chicken egg": ["EGG-W", "EGG-Y"],
}

# 与 lead 简报字面不一致、但按词表定义取值的项（写入正确按定义，同时挂旗交 lead 复核）
REVIEW_FLAGS = {
    "Hemoglobin": "简报列 MEAT；词表 ALB 定义逐字点名 hemoglobin（血液源），MEAT 定义点名的是 "
                  "myoglobin（肌肉源）→ 按定义取 ALB。若 lead 要求随简报，改此一行即可。",
    "Glutelin": "简报列 WHT；RICE 定义逐字『以谷蛋白为主』（glutelin=谷蛋白），WHT 定义的是"
                "『麦谷蛋白 glutenin』且库中 Glutenin 已单列→WHT → 按定义取 RICE。",
    "Legumin": "简报列 SOY；PEA 定义逐字列举『legumin/vicilin 球蛋白』，大豆对应物为专名 "
               "Glycinin/β-Conglycinin（已→SOY）→ 按定义取 PEA。",
    "Vicilin": "同上（vicilin 为豆科 7S 球蛋白经典名，PEA 定义逐字列举）→ 按定义取 PEA。",
}

def _now():
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


async def load_vocabulary(conn):
    """读 18 码词表（只读）：code → {name_cn, definition}；并返回允许 code 集合。"""
    rows = await conn.fetch(
        f"SELECT code, name_cn, definition FROM {VOCAB_TABLE} "
        f"WHERE dimension=$1 AND is_active IS NOT FALSE ORDER BY sort_order", DIMENSION)
    vocab = {r["code"]: {"name_cn": r["name_cn"], "definition": r["definition"]} for r in rows}
    return vocab, set(vocab)


async def scan(conn):
    """只读扫描：按 source_protein 汇总（行数、已填数、现有 code、provenance 分布）。"""
    rows = await conn.fetch(
        f"SELECT source_protein, "
        f"       count(*) AS rows_total, "
        f"       count(*) FILTER (WHERE {CODE_COLUMN} IS NULL) AS rows_null, "
        f"       count(*) FILTER (WHERE {CODE_COLUMN} IS NOT NULL) AS rows_filled, "
        f"       array_remove(array_agg(DISTINCT {CODE_COLUMN}), NULL) AS cur_codes, "
        f"       array_remove(array_agg(DISTINCT provenance), NULL) AS provs "
        f"FROM {TABLE} GROUP BY source_protein ORDER BY rows_total DESC, source_protein")
    stats = {}
    for r in rows:
        stats[r["source_protein"]] = {
            "rows_total": r["rows_total"],
            "rows_null": r["rows_null"],
            "rows_filled": r["rows_filled"],
            "cur_codes": r["cur_codes"],
            "provs": r["provs"],
        }
    total = await conn.fetchrow(
        f"SELECT count(*) AS total, "
        f"       count({CODE_COLUMN}) AS filled, "
        f"       count(source_protein) AS sp_nonnull FROM {TABLE}")
    return stats, dict(total)


async def scan_provenance(conn):
    """将写入行的 provenance 分布（用于诚实边界报告）。"""
    rows = await conn.fetch(
        f"SELECT provenance, count(*) AS n FROM {TABLE} "
        f"WHERE {CODE_COLUMN} IS NULL AND source_protein IS NOT NULL GROUP BY 1 ORDER BY 2 DESC")
    return {r["provenance"]: r["n"] for r in rows}


async def sample_rows(conn, wanted):
    """每 source_protein 取一条最小 id 的 NULL 行，供抽样展示。"""
    if not wanted:
        return {}
    rows = await conn.fetch(
        f"SELECT DISTINCT ON (source_protein) id, source_protein FROM {TABLE} "
        f"WHERE {CODE_COLUMN} IS NULL AND source_protein = ANY($1) "
        f"ORDER BY source_protein, id", list(wanted))
    return {r["source_protein"]: r["id"] for r in rows}


async def apply(conn, row_plan, backup_entries):
    """按 code 分组 UPDATE，恒带 IS NULL 守卫；返回实际写入行数。"""
    applied = 0
    by_code = {}
    for sp, code in row_plan.items():
        by_code.setdefault(code, []).append(sp)
    for code, sps in sorted(by_code.items()):
        res = await conn.fetch(
            f"UPDATE {TABLE} SET {CODE_COLUMN}=$2 "
            f"WHERE {CODE_COLUMN} IS NULL AND source_protein = ANY($1) "
            f"RETURNING id, source_protein", sps, code)
        applied += len(res)
        for r in res:
            backup_entries.append({"id": r["id"], "source_protein": r["source_protein"],
                                   "new_code": code, "old_code": None})
        if res:
            print(f"  [APPLY] {code}: {len(res)} 行 <- {sps if len(sps) <= 4 else sps[:4] + ['…']}")
    return applied


async def rollback(conn):
    """仅按备份 id 集合、且当前值仍等于本脚本写入 code 的行，还原为旧值（NULL）。"""
    if not BACKUP.exists():
        print(f"[ROLLBACK] 未找到备份 {BACKUP.name}，无本批记录可回滚。")
        return
    data = json.loads(BACKUP.read_text(encoding="utf-8"))
    entries = data.get("updated", [])
    if not entries:
        print("[ROLLBACK] 备份为空，无需回滚。")
        return
    by_code = {}
    for e in entries:
        by_code.setdefault(e["new_code"], []).append(e)
    restored = 0
    for code, es in sorted(by_code.items()):
        ids = [e["id"] for e in es]
        res = await conn.fetch(
            f"UPDATE {TABLE} SET {CODE_COLUMN}=NULL "
            f"WHERE id = ANY($1) AND {CODE_COLUMN} = $2 RETURNING id", ids, code)
        restored += len(res)
        skipped = len(ids) - len(res)
        print(f"  [ROLLBACK] {code}: 还原 {len(res)} 行"
              + (f"，跳过 {skipped} 行（当前值已非本脚本写入值/行已变更）" if skipped else ""))
    print(f"[ROLLBACK] 共还原 {restored}/{len(entries)} 行为 NULL"
          f"（仅本批 id，仅 {CODE_COLUMN} 一列）。")


def validate_mapping(mapping, allowed, stats):
    """FK/覆盖校验。返回 (errors, gaps, stale, unknown_conf, vocab_err)。"""
    errors = []
    gaps = []
    stale = []
    unknown_conf = []
    vocab_err = []
    for sp, entry in mapping.items():
        code, conf, _reason = entry
        if conf not in (CERTAIN, AMBIGUOUS, OUT_OF_SCOPE):
            unknown_conf.append(sp)
        if code is not None:
            if conf != CERTAIN:
                errors.append(f"{sp!r}: code={code} 但 confidence={conf}（仅 CERTAIN 可写入 code）")
            if code not in allowed:
                vocab_err.append(f"{sp!r} -> {code}")
        else:
            if conf == CERTAIN:
                errors.append(f"{sp!r}: confidence=CERTAIN 但 code=None")
    for sp in stats:
        if sp is None:
            continue
        if sp not in mapping:
            gaps.append(sp)
    for sp in mapping:
        if sp not in stats:
            stale.append(sp)
    return errors, gaps, stale, unknown_conf, vocab_err


def print_report(mapping, stats, totals, vocab, allowed, prov_dist, samples,
                 errors, gaps, stale, unknown_conf, vocab_err, dry_run):
    mode = "dry-run" if dry_run else "APPLY"
    total_rows = totals["total"]
    filled = totals["filled"]
    print(f"=== D1 来源蛋白分类补全 peptide_type_code（{mode}，mapping={MAPPING_VERSION}）===")
    print(f"[范围] {TABLE} 共 {total_rows} 行；peptide_type_code 已填 {filled} 行"
          f"（{filled / total_rows * 100:.2f}%）；source_protein 已填 {totals['sp_nonnull']} 行。")
    print(f"[词表] {VOCAB_TABLE} dimension={DIMENSION} 共 {len(allowed)} 码（只读，本脚本不修改）：")
    print("       " + ", ".join(sorted(allowed)))

    # ---- 每个 code 将补多少行 ----
    per_code = {c: {"fill": 0, "already": 0, "sps": []} for c in sorted(allowed)}
    for sp, entry in mapping.items():
        code = entry[0]
        st = stats.get(sp)
        if code is None or st is None:
            continue
        per_code[code]["fill"] += st["rows_null"]
        per_code[code]["already"] += st["rows_filled"]
        if st["rows_null"]:
            per_code[code]["sps"].append(sp)
    will_fill = sum(v["fill"] for v in per_code.values())
    already_total = sum(v["already"] for v in per_code.values())

    print(f"\n[各 code 将补行数]（合计 {will_fill} 行；另已填 {already_total} 行保持不动）")
    print(f"  {'code':10} {'name_cn':14} {'将补':>6} {'已填':>5}  来源 source_protein")
    for code in sorted(per_code, key=lambda c: (-per_code[c]["fill"], c)):
        v = per_code[code]
        if not v["fill"] and not v["already"]:
            print(f"  {code:10} {vocab[code]['name_cn']:14} {0:>6} {0:>5}  （本批无行）")
            continue
        sps = sorted(v["sps"], key=lambda s: -stats[s]["rows_null"])
        tail = ", ".join(sps[:5]) + (" …" if len(sps) > 5 else "")
        print(f"  {code:10} {vocab[code]['name_cn']:14} {v['fill']:>6} {v['already']:>5}  {tail}")
    print(f"  {'合计':10} {'':14} {will_fill:>6} {already_total:>5}")

    # ---- 仍 NULL 行数（分三类）----
    amb_rows = sum(stats[sp]["rows_null"] for sp, e in mapping.items()
                   if e[0] is None and e[1] == AMBIGUOUS and sp in stats)
    oos_rows = sum(stats[sp]["rows_null"] for sp, e in mapping.items()
                   if e[0] is None and e[1] == OUT_OF_SCOPE and sp in stats)
    null_sp_rows = stats.get(None, {}).get("rows_null", 0)
    amb_vals = sum(1 for e in mapping.values() if e[0] is None and e[1] == AMBIGUOUS)
    oos_vals = sum(1 for e in mapping.values() if e[0] is None and e[1] == OUT_OF_SCOPE)
    remaining = total_rows - filled - will_fill
    print(f"\n[仍将 NULL 的行数] {remaining} 行（占全表 {remaining / total_rows * 100:.2f}%）：")
    print(f"  AMBIGUOUS    {amb_rows:>5} 行 / {amb_vals:>3} 个 distinct 值"
          f" —— 食源可判但落不到唯一 code（物种泛称/词表缺口/跨码冲突），宁可 NULL")
    print(f"  OUT_OF_SCOPE {oos_rows:>5} 行 / {oos_vals:>3} 个 distinct 值"
          f" —— 非食源性（合成/设计 CPP/非食用生物来源），绝不塞食源码")
    print(f"  source_protein IS NULL {null_sp_rows:>5} 行 —— 无来源字段，永不推断")
    print(f"  合计 = {amb_rows + oos_rows + null_sp_rows} 行"
          f"（与上表相减核对：{filled} + {will_fill} + {amb_rows + oos_rows + null_sp_rows}"
          f" = {filled + will_fill + amb_rows + oos_rows + null_sp_rows} / {total_rows}）")

    # ---- 覆盖率 ----
    after = filled + will_fill
    print(f"\n[覆盖率] {filled}/{total_rows} = {filled / total_rows * 100:.2f}%"
          f"  →  {after}/{total_rows} = {after / total_rows * 100:.2f}%"
          f"（+{will_fill} 行，{will_fill} 全部为 IS NULL 行）")

    # ---- 映射表分级统计 ----
    n_certain = sum(1 for e in mapping.values() if e[1] == CERTAIN)
    print(f"\n[映射表完整性] distinct source_protein 值 = {len([s for s in stats if s is not None])} 个；"
          f"映射表 {len(mapping)} 条 → CERTAIN {n_certain} / AMBIGUOUS {amb_vals} / "
          f"OUT_OF_SCOPE {oos_vals}（三者之和 {n_certain + amb_vals + oos_vals}）")

    # ---- 抽样 20 条 ----
    print("\n[抽样 20 条] source_protein → peptide_type_code（每 code 优先 1 条 + 补足）：")
    picked = []
    for code in sorted(per_code):
        for sp in per_code[code]["sps"]:
            if sp in samples:
                picked.append((sp, code))
                break
    for sp, entry in mapping.items():
        if len(picked) >= 20:
            break
        if sp in samples and (sp, entry[0]) not in picked:
            picked.append((sp, entry[0]))
    for sp, code in picked[:20]:
        st = stats[sp]
        print(f"  id={samples[sp]:<5} source_protein={sp!r:<44} -> {code:<10} "
              f"(该值共 {st['rows_total']} 行，其中待补 {st['rows_null']} 行)")

    # ---- 现有 290 行保护 + 冲突检查 ----
    conflicts = []
    for sp, entry in mapping.items():
        code = entry[0]
        st = stats.get(sp)
        if not code or not st:
            continue
        bad = [c for c in st["cur_codes"] if c != code]
        if bad:
            conflicts.append((sp, st["cur_codes"], code))
    print(f"\n[已填行保护] 现有 {filled} 行 peptide_type_code **不回退、不覆盖**"
          f"（UPDATE 恒带 IS NULL）。其中落在本映射值上的 {already_total} 行现状：")
    print(f"  与本映射一致的值占多数；现有值与映射不一致的 source_protein: "
          f"{len(conflicts)} 个")
    for sp, cur, code in conflicts:
        print(f"  [CONFLICT-NOCHANGE] {sp!r} 现有 {cur}，本映射 {code} —— 已有值未改，交 lead 复核")

    # ---- FK / 覆盖校验 ----
    print("\n[FK 预检] 目标 code 必须 ⊆ 词表 18 码（FK: "
          f"bioactive_peptides.peptide_type_code → {VOCAB_TABLE}.code）：")
    print(f"  映射表写入 code 去重 = {sorted({e[0] for e in mapping.values() if e[0]})}")
    print(f"  越界 code: {len(vocab_err)} 个" + (f" -> {vocab_err}" if vocab_err else "（全部在词表内）"))
    print(f"  confidence 非法: {len(unknown_conf)} 个" + (f" -> {unknown_conf}" if unknown_conf else ""))
    print(f"  逻辑错误: {len(errors)} 条")
    for e in errors:
        print(f"    [ERR] {e}")
    print(f"  [MAPPING GAP] DB 有值但映射表缺失: {len(gaps)} 个"
          + ("（覆盖完整 146/146）" if not gaps else ""))
    for g in gaps:
        print(f"    [GAP] {g!r} （{stats[g]['rows_total']} 行）")
    if stale:
        print(f"  [STALE] 映射表有、DB 已无此值: {len(stale)} 个 -> {stale}")

    # ---- 写入范围 / 诚实边界 ----
    print("\n[写入范围] 只 UPDATE 一列 peptide_type_code，WHERE 恒含 "
          "peptide_type_code IS NULL AND source_protein = $2；"
          "**不写 updated_at**（严守只写一列）。")
    print("[provenance 分布] 将补行的证据等级（D1 是来源蛋白分类，与证据等级正交；"
          "只记来源声明，不改任何活性/序列/证据列）：")
    for p, n in sorted(prov_dist.items(), key=lambda kv: -kv[1]):
        print(f"    {p}: {n} 行")
    print("[诚实边界] AMBIGUOUS/OUT_OF_SCOPE 一律留 NULL；非食源合成肽 0 行写入；"
          "source_protein IS NULL 的 625 行永不推断。")
    return will_fill


def write_sidecar(mapping, stats, totals, per_code_fill, dry_run, applied_rows,
                  gaps, stale):
    """落盘审计 sidecar：每条映射的 code/confidence/reason/rows/依据/是否应用。"""
    mappings = {}
    for sp, (code, conf, reason) in mapping.items():
        st = stats.get(sp, {"rows_total": 0, "rows_null": 0, "rows_filled": 0,
                            "cur_codes": [], "provs": []})
        entry = {
            "code": code,
            "confidence": conf,
            "reason": reason,
            "basis": VOCAB_BASIS[code] if code else None,
            "rows": st["rows_total"],
            "rows_null": st["rows_null"],
            "rows_filled": st["rows_filled"],
            "rows_applied": applied_rows.get(sp, 0) if not dry_run else 0,
            "applied": bool(not dry_run and applied_rows.get(sp, 0) > 0),
            "existing_codes": st["cur_codes"],
            "provenance": st["provs"],
        }
        if code is None and conf == AMBIGUOUS:
            entry["candidates"] = CANDIDATES.get(sp, [])
            entry["no_matching_code"] = sp not in CANDIDATES
        if conf == OUT_OF_SCOPE:
            entry["out_of_scope"] = True
        if sp in REVIEW_FLAGS:
            entry["review_flag"] = REVIEW_FLAGS[sp]
        mappings[sp] = entry

    n_certain = sum(1 for e in mappings.values() if e["confidence"] == CERTAIN)
    amb = {sp: e for sp, e in mappings.items() if e["confidence"] == AMBIGUOUS}
    oos = {sp: e for sp, e in mappings.items() if e["confidence"] == OUT_OF_SCOPE}
    summary = {
        "mode": "dry-run" if dry_run else "apply",
        "mapping_version": MAPPING_VERSION,
        "table": TABLE,
        "column": CODE_COLUMN,
        "basis": "peptide_type_categories.name_cn/definition",
        "rows_total": totals["total"],
        "rows_filled_before": totals["filled"],
        "rows_to_fill": sum(per_code_fill.values()) if dry_run else sum(applied_rows.values()),
        "rows_filled_after": (totals["filled"] + (sum(per_code_fill.values()) if dry_run
                                                  else sum(applied_rows.values()))),
        "coverage_before_pct": round(totals["filled"] / totals["total"] * 100, 2),
        "coverage_after_pct": round((totals["filled"] + (sum(per_code_fill.values()) if dry_run
                                                         else sum(applied_rows.values())))
                                    / totals["total"] * 100, 2),
        "distinct_source_protein": len([s for s in stats if s is not None]),
        "mapping_entries": len(mappings),
        "certain": n_certain,
        "ambiguous": len(amb),
        "out_of_scope": len(oos),
        "rows_by_code": {c: n for c, n in sorted(per_code_fill.items()) if n},
        "null_breakdown": {
            "ambiguous_rows": sum(e["rows_null"] for e in amb.values()),
            "out_of_scope_rows": sum(e["rows_null"] for e in oos.values()),
            "source_protein_null_rows": stats.get(None, {}).get("rows_null", 0),
        },
        "out_of_scope_values": sorted(oos),
        "ambiguous_values": sorted(amb),
        "mapping_gaps": gaps,
        "stale_mapping_keys": stale,
        "review_flags": sorted(REVIEW_FLAGS),
        "protected_existing_rows": totals["filled"],
        "notes": [
            "D1 为来源蛋白分类（定义性映射），不涉及序列/活性/证据等级判定。",
            "只写 peptide_type_code 一列，且仅 IS NULL 行；不写 updated_at。",
            "AMBIGUOUS/OUT_OF_SCOPE 一律留 NULL，绝不塞错码。",
            "definition 依据取自 HEAD sidecar(6127ebec)；live DB 的 definition 文本落后一版"
            "（ALB 未含 hemoglobin/MEAT 未含 myoglobin），需 seed 重跑对齐，本脚本不改词表。",
        ],
    }
    data = {
        "generated_at": _now(),
        "basis": "peptide_type_categories.name_cn/definition",
        "mapping_version": MAPPING_VERSION,
        "mode": "dry-run" if dry_run else "apply",
        "mappings": mappings,
        "summary": summary,
    }
    SIDECAR.write_text(json.dumps(data, ensure_ascii=False, indent=2, sort_keys=False),
                       encoding="utf-8")
    print(f"\n[SIDECAR] 映射审计 -> {SIDECAR.name}（{len(mappings)} 条映射，"
          f"CERTAIN {n_certain} / AMBIGUOUS {len(amb)} / OUT_OF_SCOPE {len(oos)}）")
    return data


async def _run(dry_run, print_mapping, allow_gaps):
    import asyncpg
    conn = await asyncpg.connect(DB_DSN)
    try:
        vocab, allowed = await load_vocabulary(conn)
        stats, totals = await scan(conn)
        prov_dist = await scan_provenance(conn)
        errors, gaps, stale, unknown_conf, vocab_err = validate_mapping(MAPPING, allowed, stats)

        row_plan = {}
        for sp, (code, conf, _r) in MAPPING.items():
            if code and sp in stats and stats[sp]["rows_null"]:
                row_plan[sp] = code
        per_code_fill = {}
        for sp, code in row_plan.items():
            per_code_fill[code] = per_code_fill.get(code, 0) + stats[sp]["rows_null"]

        samples = await sample_rows(conn, list(row_plan))

        if print_mapping:
            print("=== 映射表全表（146 值；CERTAIN/AMBIGUOUS/OUT_OF_SCOPE）===")
            for sp, (code, conf, reason) in sorted(
                    MAPPING.items(), key=lambda kv: (kv[1][1], kv[1][0] or "", kv[0])):
                st = stats.get(sp)
                n = st["rows_total"] if st else 0
                print(f"  [{conf:12}] {sp!r:<46} -> {str(code):<10} {n:>5} 行  {reason}")

        will_fill = print_report(MAPPING, stats, totals, vocab, allowed, prov_dist, samples,
                                 errors, gaps, stale, unknown_conf, vocab_err, dry_run)

        hard_fail = bool(vocab_err or errors or unknown_conf) or (gaps and not allow_gaps)
        if hard_fail and not dry_run:
            print("\n[REFUSING] 预检未通过（FK 越界/逻辑错误/映射缺口），--apply 已拒绝。")
            sys.exit(4)

        if dry_run:
            write_sidecar(MAPPING, stats, totals, per_code_fill, True, {}, gaps, stale)
            print(f"\n[dry-run] 未写库、未落备份。将改动 {will_fill} 行"
                  f"（{len(row_plan)} 个 source_protein 值）。")
            if hard_fail:
                print("[WARN] 存在预检问题（见上），--apply 会被拒绝；请先处理。")
                sys.exit(5)
            print("确认后执行：")
            print("  python scripts/backfill_peptide_type_code.py --apply --yes-i-know")
            return

        # ---- apply ----
        backup_entries = []
        applied = await apply(conn, row_plan, backup_entries)
        BACKUP.write_text(json.dumps({
            "note": "backfill_peptide_type_code.py apply 前状态备份（供 --rollback 精确还原）",
            "mapping_version": MAPPING_VERSION,
            "generated_at": _now(),
            "column": CODE_COLUMN,
            "updated": backup_entries,
        }, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"\n[BACKUP] {len(backup_entries)} 行 (id + source_protein + new_code, old_code=NULL)"
              f" -> {BACKUP.name}")
        applied_rows = {}
        for e in backup_entries:
            applied_rows[e["source_protein"]] = applied_rows.get(e["source_protein"], 0) + 1
        write_sidecar(MAPPING, stats, totals, per_code_fill, False, applied_rows, gaps, stale)
        print(f"[APPLY] 实际写入 {applied}/{will_fill} 行（只写 {CODE_COLUMN} 一列，"
              f"未写 updated_at）；幂等：重跑将 0 变化。")
    finally:
        await conn.close()


async def _rollback():
    import asyncpg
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
    ap.add_argument("--print-mapping", action="store_true", help="打印 146 值全表")
    ap.add_argument("--allow-gaps", action="store_true",
                    help="允许映射缺口（DB 出现未映射值时不退出 5，仅警告）")
    args = ap.parse_args()
    if (args.apply or args.rollback) and not args.yes_i_know:
        print("[REFUSING] --apply/--rollback 需二次确认：请加 --yes-i-know（先 dry-run 核对）。")
        sys.exit(3)
    if args.rollback:
        asyncio.run(_rollback())
        return
    asyncio.run(_run(dry_run=not args.apply, print_mapping=args.print_mapping,
                     allow_gaps=args.allow_gaps))


if __name__ == "__main__":
    main()
