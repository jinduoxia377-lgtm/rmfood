# 黄芪案例：化合物—食源活性多肽关系数据（已核验快照）

> 2026-12-23。当前**只有 1 条**带引用的真实关系：黄芪多糖 (APS) × 牛骨胶原肽 (BBCP)。
> 其余 4 个 cross-search 小分子化合物（黄芪甲苷 IV / 毛蕊异黄酮 / 芒柄花素 / 黄芪甲苷 I）的化合物—食源肽直接关系，目前无带引用的核验记录，图上不画候选边。
>
> 生产数据模块：[huangqiCaseRelations.ts](<D:/RMFOODFP/frontend/src/pages/home/hero/huangqiCaseRelations.ts>)；页面图版：[OrvitVisual.tsx](<D:/RMFOODFP/frontend/src/pages/home/hero/OrvitVisual.tsx>)。

## 1. 已核验记录

| 字段 | 值 |
|---|---|
| relation_id | `aps-bbcp-combination-synergy` |
| 化合物 | 黄芪多糖 · **Astragalus polysaccharide (APS)** |
| 食源活性多肽 | 牛骨胶原肽 · **bovine bone collagen peptide (BBCP)** |
| 关系类型 relation_type | **combination_synergy** — 联用协同（BBCP/APS 组合协同）；不是直接结合、无 Kd/IC50 |
| 证据等级 evidence_level | **peer_reviewed_research_article** — 同行评议研究论文（当前仅摘要级；原文实验模型未逐项提取） |
| 来源 source | *Food & Function*，2026，17(4)：2003–2017；Royal Society of Chemistry (RSC) |
| 引用 reference | DOI：**10.1039/d5fo05131b** · https://doi.org/10.1039/d5fo05131b |
| 原文标题 | Ameliorating effect of bovine bone collagen peptide/astragalus polysaccharide combination on bone mineral density and its underlying mechanism |
| 作者 | Xiaozhou Wang; Shikun Suo; Yanli Wang; Daodong Pan; Lihui Du; Juan Wang; Xinchang Gao; Yali Dang |
| 摘要证据句 | “The BBCP/APS combination synergistically promotes osteoblast function and increases bone mineral density by activating the p38 MAPK pathway.” |
| 置信度 / 强度 | 未给分值；不补造 |

**解读边界**：它支持“黄芪多糖与牛骨胶原肽**联用**可协同促成骨细胞功能、提高骨矿密度（p38 MAPK 通路）”这一关系；不支持写成“直接结合”、也不支持把这套结论移植到 4 个小分子化合物上。

## 2. 搜索过但不采用的候选（防止再次混入）

| 候选 | 数据情况 | 为什么不用 |
|---|---|---|
| `/databases/cross-search?herb_name=黄芪` 的 `related_peptides: Hyp-Gly` | 按“可食来源关键词 + 药材功效关键词”匹配的**药材级相关性**（relevance 1；Collagen / Bos taurus / Pro-collagen synthesis） | 不是化合物—肽关系；无化合物→肽映射；无支撑该映射的引文 |
| Astragaloside IV + pPB peptide / cardiac-targeting peptide / Timovial–Epivial peptide complex | Crossref 可检索到同行评议论文（如 DOI 10.1016/j.mtbio.2026.103482、10.1016/j.ijbiomac.2025.145221） | 是**合成靶向肽的递送/载药体系**，不是“食源活性多肽”；不能当作食源肽关系 |
| `PEPTIDE_TARGET_PATHS` 内 PEPTIDE→靶点映射，例如 Pga→Tnf、VppY→NFKB1 | 代码内静态映射，无每条引文；DB 中精确 `PGA` 记录 id 8308 为 `synthetic_unverified`、`Anti-aging`、无 DOI；`VPPY` 无精确记录 | 缺文献支撑、且 DB 记录与映射的活性不一致；不能当已核验靶点桥接关系上屏 |
| 4 个 cross-search 小分子 → 任一食源肽 | 项目数据、接口、Crossref 标题检索均未找到带引用的直接/间接核验记录 | 保留空白；绝不补造候选边 |

## 3. 首页表现

- 图版新增：黄芪 → 黄芪多糖 (APS) 组成线 + **APS → 牛骨胶原肽 (BBCP)** 渐变联用协同线；BBCP 落在母版右上方的紫色锚点。
- 图例：`组成（黄芪 → 化合物 / 多糖）` 与 `联用协同（文献研究）`。
- 图注：`黄芪案例 · 4 化合物 + 黄芪多糖 × 牛骨胶原肽；联用协同（文献）· 研究网络示意`。
- 小型关系标签：`联用协同 · 文献`（窄屏隐藏，图例与文献行保留）。
- 图注/图例/图例标签三语：`pages.home.hero.case.*` 在 `zh-CN / en-US / de-DE` 同步新增；APS / 牛骨胶原肽名不在 SVG 中。
- 图下文献行：`文献： Wang X. et al., Food & Function 2026;17(4):2003–2017. · DOI 10.1039/d5fo05131b`，链接到 DOI。
- 其余 4 个小分子化合物仍只有黄芪→化合物的组成线；不画候选肽边。

## 4. 下一次数据要什么

已核验候选记录的最小 schema（现有 `CaseRelation` 已覆盖）：

- `relation_id`
- `compound_id / compound_name`（或 `compound_name + structure/class`）
- `peptide_id / sequence / name`（若是肽段/肽类，需注明 `material_type`）
- `relation_type`：建议枚举 `direct_binding | functional_modulation | combination_synergy | target_bridge | co_delivery`
- `evidence_level`：建议枚举 `clinical | preclinical_in_vivo | in_vitro | peer_reviewed_research_article | curated_database | computentional`
- `source`：期刊/数据库/版本/记录号
- `reference`：DOI / PMID / URL / 内部记录号（至少一项可核验）
- `evidence_note`（原文证据句/摘要）
- `confidence`（如有；不得自造）

数据到后，只替换/追加 `HUANGQI_CASE_RELATIONS` 并更新图版即可；母版 Orbit 14、轨迹动画与布局不动。
