# TCMSP compound→target→disease 关联边导入合法性评估

> 评估日期：2026-11-12 ｜ 评估人：mcp-research
> 任务：判定 tcm_compound_targets / tcm_target_diseases 两张 0 行关联边表，能否从权威可溯源来源**忠实导入**（vs 编造推断）。铁律门——**只评估，未改 DB / 未导数据 / 未建工具**。
> 结论直接决定是否批准回填。

---

## 一、结论先行（铁律门判定）

### ❌ 不可作为"数据回填"直接导入 —— 项目内无此数据，外部无全库权威下载
**TCMSP 的 compound→target→disease 关联边，本项目从未抓取到，官方也无 bulk 下载。** 当前不具备"忠实导入现成数据"的条件。

### ⚠️ 但技术上可"忠实导入"，前提是**新做一次合规抓取**（不是回填，是新建抓取工程）
已用第三方样例**证明 TCMSP 关联边结构存在、可溯源、且与项目边表 schema 对齐**。若批准，可分两档推进（见第六节）。

### 🚨 最高优先警告（P0 红线）
**`backend/app/services/data_sources/tcmsp_client.py` 内含硬编码的 target 基因符号列表**（TNF/IL6/TP53/AKT1/MAPK3/JUN/CASP3/ESR1…，附 target_count 与 ob/dl）。**绝不可用它回填 tcm_compound_targets** —— 那是教科书级的编造（把 seed/demo 常量当真实逐化合物关联），直接触犯项目"脚本自动补全=高伪造风险"铁律。

---

## 二、项目内数据核查（🟢实读文件，非推测）

### 2.1 维度表数据 ✅ 存在且真实
| 文件 | 行数 | 内容 | 关联边？ |
|------|------|------|----------|
| `data/TCMSP/tcmsp_ingredients.json` | 13729 | 化合物（MOL_ID + OB/Caco2/TPSA 等描述符） | ❌ 无 target/disease 字段 |
| `data/TCMSP/tcmsp_targets.json` | 3339 | 靶点（target_ID/TAR_ID/drugbank_ID/name/kegg） | ❌ 纯维度 |
| `data/TCMSP/tcmsp_diseases.json` | 867 | 疾病（disease_ID/DIS_ID/name/ICD9/ICD10） | ❌ 纯维度 |

抓取脚本 `data/TCMSP/extract_tcmsp_data.py` 自述**只抓 4 张 browse.php 维度表**（herbs/ingredients/targets/diseases），**无任何关联边端点**。

### 2.2 名为"关联表"的 xlsx ❌ 是假数据（首页 HTML 误存）
`34_Molecules_Targets.xlsx`、`45_Targets_Diseases.xlsx`、`23_Herbs_Molecules.xlsx`、`04/05_*.xlsx` **全部 19.9KB 且"File is not a zip file"**——实为 **TCMSP 首页 HTML 被误存成 .xlsx**（内容是 LSP 实验室主页 + baidu 统计 + TCMSP 弹窗脚本）。说明当年有人想抓关联表，**抓回来的是网站首页（关联数据需登录/JS 才取到），关联边从未真正落地**。

### 2.3 药材级内嵌 targets/diseases ❌ 无法用于 compound→target
`data/rmchm/rmchm_merged_herbs_v311.json`（714 药材）：446 味带 `targets`(共 21613 条)、487 味带 `diseases`(共 24251 条)。但：
- 结构是 **herb→targets / herb→diseases（药材级）**，**不是 compound→target（化合物级）**，回答不了"某 MOL 化合物→哪些靶点"。
- target 条目键 `['id','name','drugbank_id']`、disease 键 `['id','name']`，**`id` 与 `drugbank_id` 全部为空字符串** → **无法 join 到 tcm_targets/tcm_diseases 主键**，更接不出 target→disease 边。

### 2.4 自建抓取客户端 ❌ 无取边能力，且含伪造样板
`backend/app/services/data_sources/tcmsp_client.py` 仅有 `get_categories / get_food_homology_list / get_sync_stats`；其 "targets" 全是**硬编码基因符号常量**（见第一节 P0 警告）。**无逐化合物取靶点边的方法。**

### 2.5 边表 schema ✅ 已具备带源能力（利于忠实导入）
`backend/app/models/tcm_schema.py:56-78`：
- `tcm_compound_targets`：PK(compound_id, target_id) + `activity_type/activity_value/activity_unit` + **`evidence_source`(TCMSP/Literature/Prediction)** + `confidence`
- `tcm_target_diseases`：PK(target_id, disease_id) + `evidence_type`(therapeutic/association/genetic) + `confidence`
- 维度表 `tcm_compounds.tcmsp_compound_id`(MOL_ID) 可作映射锚点。

---

## 三、外部权威来源核查（🟢实探 GitHub API + TCMSP 官网）

### 3.1 TCMSP 官方 ❌ 无 bulk 下载
`tcmsp-e.com` 首页/`download.php`/`help.php` 均返回同一 SPA 首页（37226 字节），**无任何 download/dataset 链接**。关联数据只能逐实体/逐分子经 browse 端点取，且关联表需登录/JS。

### 3.2 GitHub 第三方 ✅ 证明边结构存在，但❌无全库数据集
| 仓库 | 许可 | 实质 |
|------|------|------|
| shujuecn/TCMSP-Spider(44★, MIT) | MIT | 爬虫 + **单味药材样例**（Mahuang/Chenpi/Baizhu/Mahuanggen）+ UniProt 映射 |
| shujuecn/TCMSP-Exporter(8★, MIT) | MIT | 浏览器 userscript（工具，非数据） |
| peterxiashidage/TCMSP-data-harvest(10★, **CC0-1.0**) | CC0 | **仅爬虫脚本+chromedriver+药材名表，无关联数据** |

### 3.3 Mahuang 样例（🟢实下载解析）——**关键证据**
- `Mahuang_targets.xlsx`(3920 行)：`MOL_ID, molecule_ID, molecule_name, target_name, target_ID, drugbank_ID, validated, SVM_score, RF_score` → **真 compound→target 边，MOL_ID+target_ID 齐全**
- `Mahuang_disease.xlsx`(895 行)：`target_name, target_ID, drugbank_ID, disease_name, disease_ID` → **真 target→disease 边**，target_ID 可关联
- 两表经 `target_ID` 可接出完整 compound→target→disease 链路，schema 与项目边表对齐。
- **但仅覆盖 Mahuang 一味药**（3920 target 边），**非全库**。

---

## 四、数据性质与合规要点（决定"忠实"的标注方式）

1. **TCMSP 靶点关联多为计算预测**：样例带 `SVM_score/RF_score`，`validated` 列多为空 → 这些是**预测关联，非临床验证**。忠实导入必须：
   - `tcm_compound_targets.evidence_source` 标 `TCMSP`（或更精确 `TCMSP_prediction`），`confidence` 用 SVM/RF 归一化；
   - **绝不可**在对外话术里把这些预测当"临床验证的化合物-靶点/疾病疗效"。这与 SymMap 的 `evidence_tier` 纪律一致（预测≠疗效）。
2. **忠实 = 只导入 TCMSP 真实返回的 (MOL_ID, target_ID) / (target_ID, disease_ID) 配对**，不推断、不补全缺失、不合并不同 ID 体系。

---

## 五、可合法获取范围 vs 查不到（诚实边界）

- **可合法忠实获取**：TCMSP 逐化合物靶点边、逐靶点疾病边（结构已证，schema 对齐，evidence_source 可标）。**但需新抓取工程获取全库。**
- **查不到 / 不该碰**：
  - 项目内**现成**的全库关联边（不存在）；
  - herb 内嵌 targets/diseases 因 id 全空，**无法**转成化合物级边；
  - tcmsp_client.py 的硬编码 target 列表，**不可**当数据源（伪造）；
  - SymMap 本地数据同样**只有维度表**（ingredients 26035 / targets 20965 / diseases 14086，**无边**），虽 ingredients 含 `TCMSP_id` 可作跨库锚，但 SymMap 边同样需抓其关系端点。

---

## 六、导入方案概要（若批准，分两档）

### 档 A：小样验证（低风险，可先行）
- 用已验证可下载的单味样例（Mahuang 等，TCMSP-Spider/MIT 或自抓 1–2 味）导入 `tcm_compound_targets` + `tcm_target_diseases`。
- 带 source：`evidence_source='TCMSP'`，`confidence`=SVM/RF 归一化；维度经 `tcmsp_compound_id`(MOL_ID) / `target_ID` / `disease_ID` 锚定到项目内部 id。
- 价值：**打通 get_compound_diseases 工具链路 + 端到端验证忠实导入逻辑**，但不具备生产覆盖。

### 档 B：全库覆盖（需单独立项，非"回填"）
- 重写抓取器：遍历 13729 化合物逐个取 target 边，再取 target→disease 边；处理登录/JS/反爬/限流（TCMSP 关联表需登录，extract 脚本当年的维度表抓法**不适用**关联表）。
- 工作量：数千~数万请求 + 反爬对抗；**这是新建数据采集工程，不是离线回填**。
- 忠实性保证：逐边带 `evidence_source='TCMSP'` + 原始 score；不推断；导入前后与维度表主键强校验。

### 档 C（替代路线）：SymMap 边
- 若要化合物级机理边且不想对抗 TCMSP 登录，可抓 SymMap 的 ingredient↔target↔disease 关系端点（本地已有其维度表 + `TCMSP_id` 锚）。同样属新抓取，但 SymMap 关系含 `evidence_tier`，合规标注更成熟。

---

## 七、给决策的明确建议

1. **不要批准"用现有数据回填"** —— 无现成数据，且 tcmsp_client.py 硬编码列表是伪造陷阱（P0 红线，必须明确禁用）。
2. **可批准档 A（小样验证）**：低风险、能验证链路与忠实导入逻辑，为后续铺路。
3. **全库覆盖（档 B/C）作为独立数据采集任务单独评审**：明确它是"新建抓取工程"（含登录/反爬/限流风险与工作量），不是离线回填；批准前需确认 TCMSP 关联端点的可访问性与合规抓取节奏。
4. **无论哪档**：导入必须逐边带 `evidence_source` + confidence，对外严格标注"计算预测关联，非临床验证"，遵守"预测≠疗效"合规红线。
