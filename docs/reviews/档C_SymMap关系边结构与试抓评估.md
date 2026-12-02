# 档C 评估：SymMap 关系边结构 + 小样试抓（compound→target→disease）

> 评估日期：2026-11-12 ｜ 评估人：mcp-research
> 任务：摸清 SymMap 关系边结构 + 小样试抓 1–2 个验证，交 mcp-backend 实现。**只读结构 + 试抓 1 个化合物（Luteolin）+ 1 个靶点（AHR）**，未启动全量、未写 DB/边表、未导入。

---

## 一、结论先行

### ✅ SymMap 关系边真实可抓，档C 可落地
已用 Luteolin **实抓验证**：`POST /related_components/` 端点返回结构化 JSON 关系边，**compound→target（43 条，带 score+文献依据）**、**target→disease（59 条直接边）**、**compound→disease（956 条统计富集）** 三种边都能拿到。ID 可经 `TCMSP_id`/`UniProt_id` 锚回项目维度表。响应快（0.2–0.56s/请求）。**比已判死的 TCMSP（档B）务实得多。**

### ⚠️ 一个诚实纠正（合规相关）
SymMap **原始 API 没有"结构化 evidence_tier 字段"**——关系可靠性是 **`score`（IES/关联强度）+ `evidence`（自由文本文献依据）**。我早前记的"evidence_tier 含 computational_prediction"来自 **Pipeworx 第三方封装**，非 SymMap 原生。导入时须**自己基于 evidence 文本 + score 做证据分级**，不能假设有现成 tier 字段。

---

## 二、现有 scrape_symmap_function.py（🟢读源码）

- 路径：`backend/scripts/scrape_symmap_function.py`
- **只抓维度，不抓关系边**：对每味 herb 请求 `http://www.symmap.org/detail/SMHB{id:05d}`，正则抠 `<b>Function</b>` 功效文本，回填 `symmap_herbs.function_cn/en`。
- **无关系边能力、无显式限速**（仅顺序循环）。→ 档C 需**新写关系边抓取器**，复用其 UA/编码/顺序模式。

## 三、本地 SymMap 维度表与 ID 锚

`data/SymMap/`：
| 文件 | 行数 | 关键列（锚） |
|------|------|-------------|
| symmap_ingredients.json | 26035 | `Mol_id`(SymMap) ↔ **`TCMSP_id`(MOL…)**、Molecule_name |
| symmap_targets.json | 20965 | `Gene_id`(SMTT…)、`UniProt_id`、`Gene_symbol`、`Protein_name` |
| symmap_diseases.json | 14086 | `Disease_id`(SMDE…)、`MeSH_id`、`OMIM_id`、`UMLS_id`、Disease_Name |

**锚定到项目**：`symmap_ingredients.TCMSP_id` → 项目 `tcm_compounds.tcmsp_compound_id`（已验证 Luteolin Mol_id=2→MOL000006）；靶点经 `UniProt_id`→`tcm_targets.uniprot_id`；疾病经 `MeSH_id/OMIM_id`→`tcm_diseases`（需按项目表实际唯一键核对）。

## 四、SymMap 关系边端点 + 结构（🟢实抓，最关键）

### 端点
`POST http://www.symmap.org/related_components/`（需 `X-Requested-With: XMLHttpRequest`），表单参数：
- `rrid`：源实体 ID（如 `SMIT00002`=Luteolin 成分、`SMTT00129`=AHR 靶点）
- `table_name`：关系目标类型 `Gene`(靶点) / `Disease`(疾病) / `Mol`(成分) / `Herb`
- `filter`：成分关系传 `''`、疾病关系传 `'0'`（实测定）

实体类型码：`SMHB`herb / `SMIT`ingredient(Mol) / `SMTT`target(Gene) / `SMDE`disease / `SMMS`MM symptom / `SMTS`TCM symptom / `SMSY`syndrome。

### 试抓结果（贴实测）
**compound→target（SMIT00002 Luteolin → Gene）：43 条**
```
row keys: Ensembl_id, Protein_name, UniProt_id, Gene_id, evidence, Gene_symbol, score, Chromosome, Gene_name
样例: {Gene_id:"SMTT00129", Gene_symbol:"AHR", Protein_name:"Aryl Hydrocarbon Receptor",
       UniProt_id:"P35869", score:"1.0",
       evidence:"It was predicted that these compounds could be well-matched in aryl hydrocarbon receptor (3H82) active site, but based on the in-vitro assay, the IC50..."}
score 分布样例: [1.0, 15.4091, 5.0, 4.0, 18.5, ...]   ← IES/关联强度，非概率
```

**target→disease（SMTT00129 AHR → Disease）：59 条直接边**
```
样例: {Disease_id:"SMDE00172", Disease_name:"Lung Cancer", Relationship:null, evidence:""(空)}
```

**compound→disease（SMIT00002 → Disease）：956 条，全部 `Relationship="By_target"`**
```
row keys: P_value, FDR(Bonferroni), FDR(BH), Relationship, Value, Disease_id, Disease_name, OMIM_id
样例: {Disease_id:"SMDE00116", Disease_name:"Squamous Cell Carcinoma Of Esophagus",
       Relationship:"By_target", P_value:1.88e-27, FDR(BH):8.11e-24}
```
> ⚠️ compound→disease 是 **By_target 统计富集**（把 compound 的靶点集映射到疾病做富集，带 P/FDR），**不是逐化合物验证的直接边**。要"忠实"的 compound→疾病，应走 **compound→target→disease 链路**（用 target 边 + target→disease 边拼接），或明确标注富集边为"计算富集预测"。

### 证据分级现状（合规关键）
对 43 条 target 边的 evidence 文本粗分类：`predicted/docking 4 条、in-vitro/in-vivo assay 4 条、clinical 0 条、其他/空 35 条`。
- **evidence 是自由文本 + score，无结构化 tier**。多数边 evidence 为空或泛化描述 → **导入时证据强度普遍偏弱，须标 computational/literature-prediction，绝不可当临床验证疗效**。
- `score` 高低反映关联强度（IES），可作为 confidence 归一化来源。

### 性能
`/related_components/` 顺序 3 次请求：0.20s / 0.20s / 0.56s（Disease 数据量大稍慢）。偶发 **502 Bad Gateway**（Disease 首次 filter='' 时）→ 重试/换 filter='0' 即恢复，**抓取器需重试逻辑**。

## 五、限速 + ToS + 规模估算

- **速率**：SymMap 无公开配额文档；实测单请求 0.2–0.6s。**尊重式节奏建议 1 req/秒 + 1s 间隔抖动**，单进程串行，绝不并发轰炸。
- **ToS**：官网无明确抓取条款；学术惯例引用 SymMap 论文 + 注明数据来源（同 TCMSP）。关系为预测/文献关联，非临床证据。
- **规模估算（药食同源优先）**：
  - 假设药食同源 ~107 味 → 每味均 ~10 个代表成分 → ~1070 成分；每成分 1 次 target 请求（@1s）≈ **18 分钟**拿全部 compound→target 边。
  - target→disease：按去重后靶点数（估 ~2000–5000 SMTT）@1s ≈ **0.6–1.4 小时**。
  - **总体 1–2 小时级**即可覆盖药食同源子集，非常现实。

## 六、给 mcp-backend 的实现方案

1. **抓取端点**：`POST /related_components/`，参数 `rrid/table_name/filter`，带 `X-Requested-With`；逐实体串行 + 1s 抖动 + 502 重试（3 次退避）。
2. **抓什么边**：
   - **compound→target**：对每个锚定成分 `rrid=SMITxxxx, table_name=Gene` → 取 `Gene_id`/`UniProt_id`/`score`/`evidence`。
   - **target→disease**：对去重靶点 `rrid=SMTTxxxx, table_name=Disease` → 取 `Disease_id`/`Disease_name`。
   - compound→disease 富集边（By_target + FDR）：**可选**，若用须过滤 FDR 且标注"计算富集预测"。
3. **ID 锚定**：成分经 `TCMSP_id`→`tcm_compounds`；靶点经 `UniProt_id`→`tcm_targets`（回退 `Gene_symbol`）；疾病经 `MeSH_id/OMIM_id`→`tcm_diseases`。锚不上的边**丢弃并记数**，不硬塞。
4. **导入目标**：**复用 `tcm_compound_targets` / `tcm_target_diseases`**，`evidence_source='SymMap'`；`confidence` 用 score 归一化；evidence 文本存入边表备注列（若无则新增或仅留 source）。**不建 SymMap 专用表**，保持与档A 同构。
5. **覆盖范围建议**：**药食同源优先（107 味 → ~1070 成分）**，先跑 1 味端到端验证（复用档A 工具链路），再扩到 107 味。全库 26035 成分不必要（大量非食用成分）。
6. **忠实性**：只导入 SymMap 真实返回的边，不推断不补全；锚不上的记数丢弃；证据分级自己基于 evidence 文本+score 做，标 computational/literature-prediction。

## 七、可行性判定 + 风险

- **判定：✅ 可行（有条件）**。条件 = ①自己实现关系边抓取器（现有脚本只抓维度）②自建证据分级（无原生 tier）③compound→疾病走链路而非直接信富集边。
- **风险与缓解**：
  - 502 偶发 → 重试退避。
  - 无官方配额 → 1 req/s 串行保守节奏，避开高峰。
  - evidence 多为空/泛化 → confidence 普遍低，对外严格"计算/文献预测关联，非临床验证"。
  - SymMap 改版 → 端点/参数脆弱，抓取器集中封装便于修补。
  - 疾病边噪声大（单成分 956 病）→ 用 FDR 阈值 + 仅作机理参考，不作配方功效依据。

## 八、动作边界
仅探端点 + 试抓 1 化合物（Luteolin）+ 1 靶点（AHR），共 ~8 次请求。**未全量、未写 DB/边表、未导入。**
