"""extend peptide_type_categories: D1 parent_code + D7 activity_type 受控词表 (食源性多肽类型规范 v1.0)

Revision ID: 20261124_000001
Revises: 20261123_000001
Create Date: 2026-11-24

背景:
    前序迁移 20261123_000001 建了受控词表 peptide_type_categories 与主表 FK 列，seed 播种了
    D1 来源蛋白分类 18 个 code(dimension='peptide_type', parent_code 全 NULL)。本迁移**只动词表表
    peptide_type_categories，绝不碰 bioactive_peptides 的任何列**（避免与并行 API 流冲突），做两件事：

    1) D1 补层级：给现有 18 个 peptide_type 行 UPDATE parent_code（软层级大类标签 ANIMAL/PLANT/
       ALGAE/MILK，其中 MILK-CAS/MILK-WHEY 共父 MILK）。parent_code 列已存在（前序迁移建），此处
       **不改列结构**，只 UPDATE 现有 18 行数据；parent_code 表上无 FK，纯分类学标注、非独立行。

    2) D7 纳入受控词表：向**同一张词表表**插入 dimension='activity_type' 的 16 个规范功能 code
       （复用 peptide_type_categories，靠 dimension 区分维度；code 列全局唯一，16 个 activity code
       与 18 个 peptide code 无冲突）。把现状 bioactive_peptides.activity_type 自由文本 28 个 distinct
       值归并到这 16 个规范 code（ACE 三合一、DPP-IV 二合一、Antitumor/Anticancer 合并等；泛化噪声
       Bioactive 单列 OTHER-BIOACTIVE），归并映射的权威锚点在
       backend/scripts/activity_type_synonyms.json，供并行 API 流回填/过滤。

    词表内容=分类学设计（code/中英名/parent/定义），**不含任何『某 code 有 N 条肽』统计**——
    那由 API 流实测，本迁移绝不编造。

幂等性（照抄 20261123_000001 的 _has_table/_has_column 守卫 + CREATE INDEX IF NOT EXISTS 范式，ADR-007）:
    - 表：_has_table 判定，无表则跳过（正常路径表已存在）。
    - parent_code 数据：UPDATE ... SET parent_code=<固定值> WHERE code=<固定 code>，重跑覆盖同值 0 变化。
    - activity_type 行：INSERT ... ON CONFLICT (code) DO NOTHING（code 有 unique 约束），重跑 0 新增。
    - 索引：CREATE INDEX IF NOT EXISTS。
    全流程可重入：重复 upgrade 不报错、不重复写数据。

可回滚:
    downgrade 逆向：DELETE 本迁移插入的 16 个 activity_type 行（按 code IN 固定清单 + dimension 守卫，
    不误删任何 peptide_type 行）→ 把 18 个 peptide_type 行 parent_code 重置 NULL（回到前序迁移后的状态）。
    不触 bioactive_peptides 任何列，不删任何索引/表。

锁表风险:
    全部为词表小表（18 行）的 UPDATE/INSERT + 一条新对象部分索引，毫秒级，不重写主表，不影响常驻后端。
    建议低峰执行。
"""
import sqlalchemy as sa

from alembic import op

revision = "20261124_000001"
down_revision = "20261123_000001"
branch_labels = None
depends_on = None

# D1 来源蛋白分类 18 个 code -> 软层级大类 parent_code（不插入为独立行，仅 UPDATE 现有行）
PEPTIDE_PARENT = {
    "COL": "ANIMAL",
    "SOY": "PLANT",
    "MILK-CAS": "MILK",
    "MILK-WHEY": "MILK",
    "EGG-W": "ANIMAL",
    "EGG-Y": "ANIMAL",
    "ALB": "ANIMAL",
    "PEA": "PLANT",
    "WHT": "PLANT",
    "ZEIN": "PLANT",
    "CORN": "PLANT",
    "RICE": "PLANT",
    "MEAT": "ANIMAL",
    "ALG": "ALGAE",
    "OAT": "PLANT",
    "SES": "PLANT",
    "MUNG": "PLANT",
    "LENTIL": "PLANT",
}

# D7 功能维度 16 个规范 code（dimension='activity_type'）
# (code, name_cn, name_en, parent_code, definition, examples, sort_order)
ACTIVITY_TYPES = [
    ("ACE-INH", "ACE 抑制", "ACE inhibitory", "CARDIOVASCULAR",
     "抑制血管紧张素转换酶（ACE）的活性，与降压相关。归并自由文本 ACE inhibitory / "
     "ACE inhibitory (PubMed-audited) / ACE inhibition 三名同义。",
     "ACE 抑制肽（描述性，不含具体活性值）", 10),
    ("DPP4-INH", "DPP-IV 抑制", "DPP-IV inhibitory", "METABOLIC",
     "抑制二肽基肽酶-IV（DPP-IV）的活性，与降糖相关。归并自由文本 DPP-IV inhibitory / "
     "DPP-IV inhibition 二名同义。",
     "DPP-IV 抑制肽（描述性，不含具体活性值）", 20),
    ("ANTIOX", "抗氧化", "Antioxidant", "ANTIOXIDANT",
     "清除自由基/抑制氧化反应的活性。",
     "抗氧化肽（描述性，不含具体活性值）", 30),
    ("ANTI-INFLAM", "抗炎", "Anti-inflammatory", "IMMUNE_INFLAMMATION",
     "抑制炎症反应/炎症介质通路的活性。",
     "抗炎肽（描述性，不含具体活性值）", 40),
    ("ANTIMICROB", "抗菌", "Antimicrobial", "DEFENSE",
     "抑制细菌/真菌/微生物生长的活性。",
     "抗菌肽（描述性，不含具体活性值）", 50),
    ("ANTITUMOR", "抗肿瘤", "Antitumor", "DEFENSE",
     "抑制肿瘤细胞增殖/诱导凋亡的活性。归并自由文本 Antitumor / Anticancer / "
     "Anticancer/Cholesterol-lowering（斜杠复合值按主义归此）。",
     "抗肿瘤肽（描述性，不含具体活性值）", 60),
    ("IMMUNOMOD", "免疫调节", "Immunomodulatory", "IMMUNE_INFLAMMATION",
     "调节免疫细胞/免疫因子活性的作用。",
     "免疫调节肽（描述性，不含具体活性值）", 70),
    ("CHOL-LOWER", "降胆固醇", "Cholesterol-lowering", "CARDIOVASCULAR",
     "降低胆固醇/调节脂代谢的活性。",
     "降胆固醇肽（描述性，不含具体活性值）", 80),
    ("ANTIDIABETIC", "抗糖尿病", "Antidiabetic", "METABOLIC",
     "改善血糖/胰岛素相关的抗糖尿病活性（区别于 DPP-IV 抑制这一具体机制）。",
     "抗糖尿病肽（描述性，不含具体活性值）", 90),
    ("ANTI-AGING", "抗衰老", "Anti-aging", "ANTIOXIDANT",
     "延缓衰老相关表型/通路的活性。",
     "抗衰老肽（描述性，不含具体活性值）", 100),
    ("ANTICOAG", "抗凝血", "Anticoagulant", "CARDIOVASCULAR",
     "抑制血液凝固/血小板聚集的活性。",
     "抗凝血肽（描述性，不含具体活性值）", 110),
    ("NEUROPROT", "神经保护", "Neuroprotective", "NEURAL",
     "保护神经细胞/神经通路的活性。归并自由文本 Neuroprotective / Sleep-promoting"
     "（均属中枢神经系统范畴）。",
     "神经保护肽（描述性，不含具体活性值）", 120),
    ("BONE-STIM", "促骨/矿物质结合", "Bone-stimulating / Mineral-binding", "TISSUE",
     "促进骨形成/骨密度，或结合钙等矿物质促吸收的活性。归并自由文本 Bone-stimulating / "
     "Mineral-binding。",
     "促骨/矿物质结合肽（描述性，不含具体活性值）", 130),
    ("SKIN", "皮肤/美容", "Skin-related", "TISSUE",
     "皮肤相关活性：抗皱/保湿/抑黑素生成/促胶原合成。归并自由文本 Anti-wrinkle / "
     "Skin-moisturizing / Melanogenesis-inhibiting / Pro-collagen synthesis。",
     "皮肤/美容肽（描述性，不含具体活性值）", 140),
    ("CPP", "细胞穿透", "Cell-penetrating", "PHYSICOCHEMICAL",
     "细胞穿透肽（CPP）的跨膜转运特性——属理化/转运性质而非特定生理功效，单列保留。",
     "细胞穿透肽（描述性，不含具体活性值）", 150),
    ("OTHER-BIOACTIVE", "其他/泛化生物活性", "Other / generic bioactive", "OTHER",
     "泛化或无法归入上述功能大类的生物活性。收纳泛化噪声值 Bioactive，及样本极少的 "
     "Muscle-recovery / Mu-opioid receptor agonist 等，避免为单条记录强造品类。",
     "泛化/其他生物活性肽（描述性，不含具体活性值）", 160),
]

ACTIVITY_CODES = [a[0] for a in ACTIVITY_TYPES]


def _has_table(bind, table) -> bool:
    insp = sa.inspect(bind)
    return insp.has_table(table)


def upgrade() -> None:
    bind = op.get_bind()

    # 守卫：词表表须已由 20261123_000001 建好；缺失则跳过数据操作（不在此重建结构）
    if not _has_table(bind, "peptide_type_categories"):
        return

    # 1) D1 补层级：UPDATE 现有 18 行的 parent_code（重跑覆盖同值，0 变化）
    for code, parent in PEPTIDE_PARENT.items():
        op.execute(
            sa.text(
                "UPDATE peptide_type_categories SET parent_code = :parent, "
                "updated_at = NOW() WHERE code = :code"
            ).bindparams(parent=parent, code=code)
        )

    # 2) D7 纳入受控词表：插入 dimension='activity_type' 的 16 个规范 code
    #    逐行 INSERT ... ON CONFLICT (code) DO NOTHING 保证幂等（code 全局唯一）
    for (code, name_cn, name_en, parent, definition, examples, sort_order) in ACTIVITY_TYPES:
        op.execute(
            sa.text(
                "INSERT INTO peptide_type_categories "
                "(code, name_cn, name_en, dimension, parent_code, definition, examples, "
                " sort_order, is_active, source) "
                "VALUES (:code, :name_cn, :name_en, 'activity_type', :parent_code, "
                "        :definition, :examples, :sort_order, TRUE, 'curated') "
                "ON CONFLICT (code) DO NOTHING"
            ).bindparams(
                code=code,
                name_cn=name_cn,
                name_en=name_en,
                parent_code=parent,
                definition=definition,
                examples=examples,
                sort_order=sort_order,
            )
        )

    # 3) 维度过滤辅助索引（幂等；部分索引只覆盖 activity_type 行，服务并行 API 流过滤）
    op.execute(
        "CREATE INDEX IF NOT EXISTS idx_peptide_type_categories_activity "
        "ON peptide_type_categories (code) WHERE dimension = 'activity_type'"
    )


def downgrade() -> None:
    bind = op.get_bind()

    if not _has_table(bind, "peptide_type_categories"):
        return

    # 1) 删本迁移插入的 D7 activity_type 行（code 清单 + dimension 双守卫，不误删 peptide 行）
    for code in ACTIVITY_CODES:
        op.execute(
            sa.text(
                "DELETE FROM peptide_type_categories "
                "WHERE dimension = 'activity_type' AND code = :code"
            ).bindparams(code=code)
        )

    # 2) 把 D1 18 行 parent_code 重置 NULL（回到 20261123_000001 后的状态）
    for code in PEPTIDE_PARENT:
        op.execute(
            sa.text(
                "UPDATE peptide_type_categories SET parent_code = NULL, updated_at = NOW() "
                "WHERE dimension = 'peptide_type' AND code = :code"
            ).bindparams(code=code)
        )

    # 3) 删本迁移新增的部分索引（幂等）
    op.execute("DROP INDEX IF EXISTS idx_peptide_type_categories_activity")
