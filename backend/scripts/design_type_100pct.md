# 设计方案：把 `bioactive_peptides.peptide_type_code` 从 89.35% 推到 100%（诚实语义桶扩词表）

> 分支 `deploy-20261121`。**本文档为只读调研 + 设计产出，未写库、未改任何业务代码。**
> 所有数字均由只读探查脚本（`backend/_design_probe.py`，探完即删）对 `rmfood` 库实测得出，探查全程仅 SELECT，结束即 close、无任何写入。

---

## 0. 现状基线（实测）

| 指标 | 值 |
|---|---|
| `bioactive_peptides` 总行数 | **8451** |
| `peptide_type_code` 已填 | **7551（89.35%）** |
| `peptide_type_code` NULL | **900** |
| 词表 `peptide_type_categories`（dimension='peptide_type'）现有码 | **22** 个（ALB ALG COL CORN EGG-W EGG-Y FISH-ROE LENTIL MEAT MILK-CAS MILK-WHEY MOLLUSK MUNG OAT PEA RICE SEED-OTHER SES SOY WHT YEAST ZEIN） |

900 NULL 行**全部** `food_material_id IS NULL`；按 provenance 分：`pubmed_audited` 505 + 其余 `synthetic_unverified`；按 `origin_kingdom` 分：NULL 725 / ANIMALIA 174 / VIRUS 1。

---

## 1. 调研五问结论

### Q1 词表表结构（`peptide_type_categories` 完整 DDL）

实测列（`information_schema.columns`）：

| 列 | 类型 | 可空 | 默认 | 说明 |
|---|---|---|---|---|
| `id` | bigint | NO | `nextval(seq)` | PK |
| `code` | varchar | **NO** | — | 业务码 |
| `name_cn` | varchar | **NO** | — | 中文名 |
| `name_en` | varchar | YES | — | |
| `parent_code` | varchar | YES | — | **软标签**，无 FK |
| `dimension` | varchar | **NO** | `'peptide_type'` | 正交维度标识 |
| `definition` | text | YES | — | |
| `examples` | text | YES | — | |
| `sort_order` | int | NO | `0` | |
| `is_active` | bool | NO | `true` | 软停用 |
| `source` | varchar | NO | `'curated'` | |
| `created_at`/`updated_at` | timestamptz | NO | `now()` | |

**关键结论（决定能否安全 INSERT）：**
- `dimension` 是 **NOT NULL，默认 `'peptide_type'`** —— 新增食源/非食源码都可直接 INSERT，无需显式给 dimension（但建议显式写 `'peptide_type'`）。
- **唯一约束是 `uq_peptide_type_categories_code` = `UNIQUE(code)`，是 code 单列全局唯一，不是 `UNIQUE(code, dimension)`。** 即：同一个 code 字符串在整个表里只能出现一次，**跨 dimension 也不能重名**（activity_type 的 `ACE-INH/CPP`、origin_kingdom 的 `VIRUS/ANIMALIA` 等已占用其字符串）。
- 表内**存在非 peptide_type 维度的行**（实测 `GROUP BY dimension`）：`activity_type` 16 行、`origin_kingdom` 5 行、`peptide_type` 22 行。已占用 code 字符串示例：`ACE-INH, ANTI-AGING, ANTI-INFLAM, ANTICOAG, ANTIDIABETIC, ANTIMICROB, ANTIOX, ANTITUMOR, BONE-STIM, CHOL-LOWER, CPP, DPP4-INH, IMMUNOMOD, NEUROPROT, OTHER-BIOACTIVE, SKIN`（activity_type）；`ANIMALIA, BACTERIA, FUNGI, PLANTAE, VIRUS`（origin_kingdom）。
- **→ 新非食源码必须挂 `dimension='peptide_type'`（不是新维度），且 code 字符串不得与上述任一已占用串冲突。** 本方案 5 个新码（SYNTHETIC / NON-FOOD-PROTEIN / NON-FOOD-SPECIES / FOOD-UNRESOLVED / UNRESOLVED）经核对与全部 43 个既有 code 无冲突。

### Q2 FK 约束（`peptide_type_code` 指向哪里）

实测（`information_schema` + `referential_constraints`）：

```
constraint_name : fk_bioactive_peptides_peptide_type
child_col       : bioactive_peptides.peptide_type_code
parent_table    : peptide_type_categories
parent_col      : code
ON DELETE       : SET NULL
ON UPDATE       : NO ACTION
```

- **是 `FOREIGN KEY (peptide_type_code) REFERENCES peptide_type_categories(code)`**，`ON DELETE SET NULL`（删词表码会把引用它的肽置回 NULL，不会删肽行）。
- **FK 隐含「只能指向 dimension='peptide_type' 的行」吗？——FK 本身不强制。** 因为 `REFERENCES code` 而 `code` 是全局唯一，FK 在数据库层**会接受任意 dimension 的 code**（比如理论上能填 `VIRUS`）。**但是**：
  - 应用层三处都显式 `WHERE dimension='peptide_type' AND is_active` 做白名单（见 Q3），所以只有 dimension='peptide_type' 的码能被「类型下拉」「type-stats」「`?peptide_type=` 合法性校验」识别。
  - **→ 结论：非食源码必须与食源码同处 `dimension='peptide_type'`，否则 FK 虽不报错，但应用层不认、下拉不显示、过滤返回 400。** 本方案据此把全部 5 个新码插到 `dimension='peptide_type'`。

### Q3 下游消费方清单（grep 全仓）

| 消费方 | 位置 | 读取内容 | 受新码影响 |
|---|---|---|---|
| 类型下拉（窄口径） | `backend/app/api/db_modules/peptides.py:620 get_peptide_types` | 词表 dimension='peptide_type' + is_active；每码 count = **仅 provenance='literature_confirmed'**；末尾追加 `__unclassified__` 哨兵 | 新码会进列表，但 lit_confirmed count=0 → 前端置灰「暂无数据」 |
| `?peptide_type=` 过滤 | `peptides.py:181,267,384` | 白名单 = dimension='peptide_type' + is_active；非法码返回 400；`__unclassified__`→`IS NULL` | 新码校验通过、可过滤（返回全 provenance 行） |
| 类型四口径计数 | `backend/app/api/db_modules/peptide_type_stats.py:63 get_peptide_type_stats` | 一次 `GROUP BY(peptide_type_code, provenance)`；返回 count_all / lit_confirmed / pubmed_audited / synthetic_unverified；`unclassified`=IS NULL 聚合 | 新码进入列表并带真实 count_all；`unclassified` 由 900→0 |
| 列表/详情返回字段 | `peptides.py:462,546,698,733` | 直接回传 `peptide_type_code` | 无 |
| 注册 | `backend/app/api/databases.py:26` | include `peptide_type_stats` | 无 |
| 前端类型映射/下拉 | `frontend/src/api/database.ts:132`；`frontend/src/pages/database/tabs/PeptidesTab.tsx:135,150,348,585` | 拉 `/peptides/types`；`peptideTypeMap[code]→name_cn`；表格「来源类型」列；下拉 `<option>` **平铺、未按 parent_code 分组**，count=0 置灰 | 新码以 name_cn 显示；count=0 置灰 |
| ORM 模型 | `backend/app/models/dfbp_schema.py:264`、`external_data.py:197` | `peptide_type_code` FK 注释、`dimension` 注释 | 无 |
| 图谱服务 | `backend/app/services/data_sources/graph_service.py:1503` | 用的是 `activity_type`（**非** `peptide_type_code`） | 不受影响 |
| COA 统计 | `coa_routes.py:373`（`peptide_batches_coa`） | 另一张表的 peptide 统计 | 不受影响 |
| 历史脚本 | `backfill_peptide_type_code.py`、`backfill_type_from_evidence.py`、`remap_ambiguous_types.py`、`audit_type_gaps.py`、`seed_peptide_type_categories.py` | 已完成的回填/审计，均「只 UPDATE IS NULL 行、只动词表」 | 本方案沿用同一写入范式 |

**污染判断：**
- **食源语义统计**：现有 22 个食源码的 per-code 计数**完全不变**（新码只吸收原本 IS NULL 的行，不重映射任何已填行）。唯一变化是 `unclassified` 桶 900→0。真正需要防的是「把全部码当食源求和」这类聚合会混入非食源 → 见 §4 缓解。
- **类型过滤下拉**：新码 lit_confirmed=0 → 在当前窄口径下拉里被置灰，**不会污染**默认视图；但会出现「下拉置灰不可选、API 却能过滤」的轻微不一致。
- **type-stats 双口径**：新码 count_lit_confirmed=0、count_all=真实值，无重复计数（每行只有一个 code），`totals` 合计不变（8451）。

### Q4 词表 parent_code 软分层

现有 `dimension='peptide_type'` 的 parent_code 软标签（实测 `GROUP BY parent_code`）：**ANIMAL(7) / PLANT(12) / MILK(2) / ALGAE(1)** —— 全是**食源**大类。parent_code 是**自由文本软标签、无 FK、不要求作为 code 存在**（ANIMAL/PLANT 等本身不是 code 行）。

**→ 新增非食源码引入 4 个新顶层软标签**，与食源 4 大类并列，作为「食源 / 非食源 / 不可判定」分区的依据：

| 新顶层软标签 | 含义 | is_food_derived 推导 |
|---|---|---|
| `SYNTHETIC` | 合成/人工 | false |
| `NON-FOOD` | 非食源（蛋白/物种） | false |
| `FOOD-UNRESOLVED` | 食源物种已证、蛋白型未定 | **true**（食源，但类型未定） |
| `UNRESOLVED` | 无来源证据、不可判定 | unknown / null |

### Q5 alembic 状态

- `alembic heads` → **单 head `20261124_000004` (formula_deep_integration)**；`alembic current` → 同为 `20261124_000004`。**无多 head 漂移。**
- `git status backend/alembic/versions/` → 有**他人正在编辑**的两个迁移（`20261030_000001_sync_herb_schema.py`、`20261111_000002_add_peptide_material_provenance_idx.py`，均 `M`）。**本方案不新建、不碰任何迁移文件。**
- **结论：本批是纯数据操作（INSERT 词表行 + UPDATE 业务码），词表行是数据不是结构，不需要 alembic 迁移。** 与项目既有范式一致（迁移只建结构，回填另跑、绝不猜）。

---

## 2. 新码清单（5 个，全部 dimension='peptide_type'，is_active=true，source='curated'）

覆盖行数已由只读探查逐桶**精确实测并求和验证 = 900 = 全部 NULL 行**（`UNMATCHED=0`，无遗漏、无重叠）。

### ① `SYNTHETIC` — 合成/人工肽
- **name_cn** 合成/人工肽｜**name_en** Synthetic / Artificial peptide｜**parent_code** `SYNTHETIC`｜建议 sort_order 900
- **definition**：`source_organism` 或 `source_protein` 明确标注为 Artificial / Synthetic / Modified / 人工构建 / 细胞穿透合成序列的肽；非自然界食源蛋白来源。
- **examples**：Synthetic analog、Synthetic、Artificial construct、Modified peptide、Penetratin、Diatos、Transportan
- **判定依据**：行内 `source_protein`/`source_organism` 字面即 Artificial/Synthetic，证据明确。
- **覆盖行数：100**（Synthetic analog 29、Synthetic/Synthetic 25、Artificial construct 24、Modified peptide 15、Synthetic/Artificial 4、Penetratin 1、Diatos 1、Transportan 1）

### ② `NON-FOOD-PROTEIN` — 非食源蛋白
- **name_cn** 非食源蛋白｜**name_en** Non-food protein｜**parent_code** `NON-FOOD`｜sort_order 901
- **definition**：来源于非食用组织/非食源蛋白的肽（人体/牛的结构蛋白、血液蛋白、组蛋白、角蛋白、防御素等），不属药食同源食材蛋白。
- **examples**：Fibrinogen、Histone H2A/H4、Laminin、Fibronectin、Elastin、Keratin、Keratin-derived peptide、Defensin-like peptide、Tat
- **判定依据**：`source_protein` 是明确的非食源蛋白名（ECM/血液/细胞核/角蛋白/抗菌防御素），无论 organism 是人、牛、鸡、羊、猪。
- **覆盖行数：44**（Fibrinogen-Homo 15、Histone H2A-Homo 8、Laminin-Homo 7、Fibrinogen-Bos 3、Fibronectin-Homo 2、Elastin-Bos 2、Laminin-Bos 1、Histone H4-Homo 1、Tat-Bos 1、Keratin-Gallus 1、Keratin-derived-Ovis 1、Defensin-like-Sus 1、Histone H2A-Gallus 1）

### ③ `NON-FOOD-SPECIES` — 非食源物种
- **name_cn** 非食源物种肽｜**name_en** Non-food-species peptide｜**parent_code** `NON-FOOD`｜sort_order 902
- **definition**：来源于明确非食用物种（病毒、昆虫、蛛形、环节、鳞翅等）的肽。
- **examples**：HIV Tat(病毒)、Antennapedia(果蝇)、Maurocalcine(蝎)、Cecropin precursor(天蚕蛾)、Silk fibroin(家蚕)、Hirudin(水蛭)
- **判定依据**：`source_organism` 为非食源物种（含 VIRUS）。
- **覆盖行数：6**

### ④ `FOOD-UNRESOLVED` — 食源物种未定蛋白型
- **name_cn** 食源物种(蛋白型未定)｜**name_en** Food species, protein type unresolved｜**parent_code** `FOOD-UNRESOLVED`｜sort_order 903
- **definition**：`source_organism`/`source_protein` 已证为**食用物种或食用组织**，但行内**未指明具体蛋白型**（未区分肌原纤维/胶原/卵白…），无法诚实归入任一具体食源码。
- **examples**：Salmon(Salmo salar)、Alaska pollock、Tuna、Chum salmon、Sardinelle、Turkey、Chicken egg、Sea cucumber、Jellyfish、Scale protein、Fish scale、Fish skin、Bovine brain
- **判定依据**：organism 是食源物种，但 source_protein 仅为物种/组织泛称，缺蛋白型证据 → **只标「食源但类型未定」，不猜具体食源码**。
- **覆盖行数：125**（Scale protein 49、Salmon 20、Alaska pollock 20、Sea cucumber 12、Tuna 11、Fish scale 4、Chum salmon 2、Jellyfish 2、Sardinelle 1、Turkey 1、Chicken egg 1、Fish skin 1、Bovine brain 1）

### ⑤ `UNRESOLVED` — 来源不可判定
- **name_cn** 来源不可判定｜**name_en** Unresolved provenance｜**parent_code** `UNRESOLVED`｜sort_order 904
- **definition**：`source_protein` 与 `source_organism` 均为 NULL、无任何来源证据（`food_material_id` NULL、`origin_kingdom` NULL），**无法判定食源与否，更无法判定蛋白型**。
- **examples**：PubMed 单序列肽（IAACE、IWH、GIF、CFH、LLPLPVLK…）+ 无任何来源的 synthetic_unverified 序列（RSFCKS、MVDFF…）
- **判定依据**：两来源列皆 NULL。505 行 pubmed_audited 的 `evidence_note` 虽偶在自由文本 snippet 里出现「chicken skin collagen」「collagen peptide」等词，但**结构化来源字段为空、且大量 snippet 仅描述活性无来源**（如 α-glucosidase 抑制肽、ACE 抑制肽片段），不足以确定性映射 → 一律诚实标 UNRESOLVED。
- **覆盖行数：625**（pubmed_audited 505 + synthetic_unverified 120）

### 覆盖合计校验
`100 + 44 + 6 + 125 + 625 = 900` = 当前全部 NULL 行（探查 `MATCHES_900=true`、`UNMATCHED=0`）。

---

## 3. 「625 行归 UNRESOLVED 是诚实标注、不是编造」的论证

- 这 625 行（505 pubmed_audited + 120 synthetic_unverified）的 `source_protein`、`source_organism`、`food_material_id`、`origin_kingdom` **全部为 NULL**，没有任何结构化来源证据。
- 部分 pubmed_audited 行的 `evidence_note` 自由文本里虽能「读到」疑似食源词（如某条 snippet 提到 chicken skin collagen hydrolysate、collagen peptide FNLRMQ），但：(a) 这是摘要片段而非行级结构化断言；(b) 同批大量 snippet 只描述活性/酶切、**完全不含来源**；(c) 从 snippet 关键词反推一个具体食源码（COL/EGG-W/MEAT…）属于**猜**，正是任务铁律禁止的「把无证据行塞进食源码」。
- **因此：把这 625 行归 `UNRESOLVED`，是把「数据库目前无法判定来源」这一事实如实标注出来，而不是凭空指派一个食源类型码。** 这与项目既有「迁移只建结构、回填绝不猜、无证据→不指派」范式完全一致。后续若人工补齐 `source_protein`/`source_organism`，可再由确定性映射升级到具体食源码。
- 同理，125 行 `FOOD-UNRESOLVED` 虽是食源物种，但缺蛋白型证据，**只标「食源未定」而不塞进 COL/MEAT/EGG-W 等具体码**——同样是不编造。

---

## 4. 污染分析与缓解

**核心非污染保证**：5 个新码只吸收原本 `peptide_type_code IS NULL` 的 900 行，**不重映射任何已填行**。因此现有 22 个食源码的 per-code 计数、`?peptide_type=` 食源过滤、`/types` 窄口径下拉**全部不变**；唯一变化是 `unclassified` 桶 900→0。

残留风险与缓解：

| 风险 | 场景 | 缓解（供后续实施，本批不写代码） |
|---|---|---|
| 食源分布统计混入非食源 | 有分析「按类型求和」且默认所有码都是食源 | 用 `parent_code` 分区推导 `is_food_derived`：食源 = parent ∈ {ANIMAL,PLANT,MILK,ALGAE,FOOD-UNRESOLVED}；非食源 = {SYNTHETIC,NON-FOOD}；不可判定 = {UNRESOLVED}。在 `type-stats` 响应里**新增 `is_food_derived` 字段**（可由 parent_code 派生，无需改表/迁移），食源分析只聚合食源分区 |
| 下拉平铺混杂非食源码 | `PeptidesTab` 下拉当前平铺所有 dimension='peptide_type' 码 | 前端下拉**按 parent_code 分组**（optgroup：食源大类 / 非食源 / 不可判定），或默认只显示食源分区、非食源码收进「更多」 |
| 下拉窄口径与过滤口径不一致 | 下拉 count 用 lit_confirmed（新码=0→置灰不可选），但 `?peptide_type=SYNTHETIC` API 实际返回 100 行 | 下拉改用 `type-stats` 的 `count_all`（已具备）替代 lit_confirmed 计数，使置灰判断与过滤结果一致；非食源码显示真实条数而非「暂无数据」 |
| type-stats 双口径误读 | 以为 count_all 增加代表食源增加 | `totals` 合计不变（8451），只是 900 从 `unclassified` 重分布到 5 个具名桶；文档/前端注明「非食源码已单列」 |

---

## 5. 实施步骤（本批仅设计，不执行）

**是否需要迁移？——不需要。** 词表行是**数据**不是结构；FK 已存在并接受任意 `peptide_type_categories.code`；唯一约束是 code 全局唯一（5 个新串已核对无冲突）。纯数据操作即可，且不碰他人正在编辑的迁移文件。

**Step 1 — 词表 INSERT（纯数据，5 行）**
```sql
INSERT INTO peptide_type_categories
  (code, name_cn, name_en, parent_code, dimension, definition, examples, sort_order, is_active, source)
VALUES
  ('SYNTHETIC',        '合成/人工肽',        'Synthetic / Artificial peptide',        'SYNTHETIC',        'peptide_type', '<def>', '<examples>', 900, true, 'curated'),
  ('NON-FOOD-PROTEIN', '非食源蛋白',         'Non-food protein',                      'NON-FOOD',         'peptide_type', '<def>', '<examples>', 901, true, 'curated'),
  ('NON-FOOD-SPECIES', '非食源物种肽',       'Non-food-species peptide',              'NON-FOOD',         'peptide_type', '<def>', '<examples>', 902, true, 'curated'),
  ('FOOD-UNRESOLVED',  '食源物种(蛋白型未定)','Food species, protein type unresolved', 'FOOD-UNRESOLVED',  'peptide_type', '<def>', '<examples>', 903, true, 'curated'),
  ('UNRESOLVED',       '来源不可判定',        'Unresolved provenance',                 'UNRESOLVED',       'peptide_type', '<def>', '<examples>', 904, true, 'curated');
```
（建议照项目范式做成 dry-run/`--apply --yes-i-know`/`--rollback` 脚本，先备份。）

**Step 2 — `bioactive_peptides` UPDATE（纯数据，只动 IS NULL 行）**
按 §2 各码的确定性 `source_protein`/`source_organism`/provenance 条件，逐桶：
```sql
-- 例（SYNTHETIC）：WHERE peptide_type_code IS NULL AND (source_protein,source_organism) IN (...) 
-- 例（UNRESOLVED）：WHERE peptide_type_code IS NULL AND source_protein IS NULL AND source_organism IS NULL
UPDATE bioactive_peptides SET peptide_type_code = '<code>' WHERE peptide_type_code IS NULL AND <桶条件>;
```
铁律：每条 UPDATE **恒带 `peptide_type_code IS NULL`**，只写这一列，不碰已填的 7551 行、不写 `updated_at`（沿用既有回填口径）。

**Step 3 — 验证（只读）**：`count(peptide_type_code)=8451`、`count(*)-count(peptide_type_code)=0`；5 新码计数 = 100/44/6/125/625；22 食源码计数与实施前一致；FK 无孤儿。

**回滚方案（精确、可逆）**
```sql
UPDATE bioactive_peptides SET peptide_type_code = NULL
 WHERE peptide_type_code IN ('SYNTHETIC','NON-FOOD-PROTEIN','NON-FOOD-SPECIES','FOOD-UNRESOLVED','UNRESOLVED');
DELETE FROM peptide_type_categories
 WHERE code IN ('SYNTHETIC','NON-FOOD-PROTEIN','NON-FOOD-SPECIES','FOOD-UNRESOLVED','UNRESOLVED') AND dimension='peptide_type';
```
因这 900 行原本全为 NULL，回滚置回 NULL 即精确还原；删词表行前确认无肽仍引用（先跑上面的 UPDATE）。`ON DELETE SET NULL` 也会兜底把残留引用置 NULL，不会删肽行。

---

## 6. 覆盖率推演（能否到 100%）

| 桶 | 行数 | 目标码 |
|---|---|---|
| 原 NULL → SYNTHETIC | 100 | SYNTHETIC |
| 原 NULL → NON-FOOD-PROTEIN | 44 | NON-FOOD-PROTEIN |
| 原 NULL → NON-FOOD-SPECIES | 6 | NON-FOOD-SPECIES |
| 原 NULL → FOOD-UNRESOLVED | 125 | FOOD-UNRESOLVED |
| 原 NULL → UNRESOLVED | 625 | UNRESOLVED |
| **原 NULL 合计** | **900** | — |
| **实施后已填 = 7551 + 900** | **8451** | **= 100%（8451/8451）** |

**结论：能到 100%。** 5 个诚实语义桶精确覆盖全部 900 个 NULL 行（实测 `SUM=900=EXPECTED_NULL`，无未匹配残留 `UNMATCHED=0`）。且全程未把任何无证据/非食源行指派为具体食源类型码——22 个食源码的语义与计数保持纯净。

---

## 附：本次实际动作声明
- 仅对库执行 **SELECT** 只读探查（`backend/_design_probe.py`，结束后删除），**无 INSERT/UPDATE/ALTER，无 commit**。
- 仅新建本文档 `backend/scripts/design_type_100pct.md`；**未改 peptides.py / PeptidesTab.tsx / database.ts / 任何迁移 / 任何脚本**；未碰他人正在编辑的 `20261030_000001`、`20261111_000002` 迁移与 `openfoodfacts.py`。
