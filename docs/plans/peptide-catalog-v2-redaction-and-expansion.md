# 食源活性多肽目录 V2：机密脱敏 + 数据库扩容方案

> 状态：**待拍板**（未实施）
> 作者：数据安全小组（`plan-sec`）+ 数据库小组（`plan-db`）+ 收口（lead）
> 日期：2026-12-16
> 适用范围：公开页 `/peptide-dictionary`（食源活性多肽目录）与其详情页
>
> ⚠️ **本文档为内部方案，且已对示例打码**：正文所有工艺示例均以「`[酶A]` / `[参数]` / `[截留值]`」形式呈现，不含任何真实酶名、商品型号、加酶量、温度/pH/时间、膜截留分子量与投资比例。未打码的逐条证据（238 处）只存在于 `temp_files/plan-sec.md`（gitignored），**不进入本仓库**。拍板后对外只发布 `docs/security/peptide-catalog-sanitization-rules.md`（只含规则，不含原文与示例值）。

---

## 一、结论先行

| # | 结论 |
|:--:|:--|
| 1 | **页面确实在泄漏核心工艺**：24 条 × 工艺/质量 8 字段中，命中机密要素 **240 处**（对外 L2 必须隐藏 **199** 处、L1 可概括 41 处），命中条目 24/24。`hydrolysisRoute` 一字段占 23%，工艺组 5 字段合计 **191 处（80%）**。 |
| 2 | **只藏「酶解路线」不够**：酶种同时出现在 `processRoute`（5 条）与 `scaleConstraint`（2 条）；膜截留序列在 `separationRefining`（22 条）。 |
| 3 | **脱敏必须在生成器做，不能靠前端**。实测已构建产物 `frontend/dist/assets/peptide-catalog-BMFmvsAm.js`（236 KB）含商品酶名 3 种共 **50** 次、通用蛋白酶名 1 种 7 次、`E:S` 5 次、`pH 8` 20 次、`kDa` 37 次——数据层打标记对已下发产物完全无效。 |
| 4 | **已存在两个现网泄漏点，与本需求同一根因**：① `GET /api/v1/databases/peptides/export` **匿名可下 2.86 MB CSV（2,860,974 B，22 列，列名「水解酶」）**（已由 lead 独立复核：该列出现 9 种酶名，商品酶与通用蛋白酶各半）；② `GET /api/v1/databases/peptides` 列表与 `/peptides/{id}` 匿名响应同样带 `hydrolysis_enzyme`（另含 `food_material_id`、`needs_review`）。**必须先收口再谈扩容**，否则等于给泄漏点导流。 |
| 5 | **数据库能补的「种类」比想象少**：库总 **11,660** 行，但合成未验证 7,560（64.8%）、文献确证 3,595（30.8%）中又有 **3,036 行（84.5%）来源蛋白是 APD 占位串**。真正「有来源蛋白 + 有类型 + 有活性 + 有 DOI」的可公开序列级条目 = **291 条 / 16 个食源家族**，其中 266 条待人工审核、**仅 25 条可立即公开**。 |
| 6 | **「种类」应补「家族层 + 确证序列层」，不是把 12k 铺上去**。12k 全量化 5.96 MB / 533 KB gzip，解析与内存都不可接受；291 条精简契约 168 KB / 17.3 KB gzip，可进异步 chunk。 |
| 7 | **接入方式：L1（24 条）保留静态 JSON，L2（291 条）走新增公开投影接口 + 现有 React Query**（页面已是 React Query + `staleTime: Infinity`，换 `queryFn` 即可，无新依赖）。SEO 与静态/接口无关（纯 SPA 无 SSR），真正的问题是 prerender，属独立议题。 |

---

## 二、目标与非目标

**目标**
1. 公开页不再出现：酶种（含商品名/型号）、加酶量、pH/温度/时间/E:S 精确值、膜截留分子量序列、脱臭/灭酶等差异化窗口参数、供应商议价与投资成本口径。
2. 保留页面专业价值：工艺**类型**（酶解/提取/合成）、单元操作框架（膜分离、层析、脱盐、喷雾/冻干）、成品质量指标、合规边界、证据等级。
3. 用后端活性肽库把目录从 **5 类 24 条**扩到 **4 分区 22 食源家族 + 291 条文献确证序列**，并如实标注证据等级与未公开部分。
4. 同一套「公开发布数据必须脱敏」的纪律覆盖后端公开接口。

**非目标（本轮不做）**
- 不做 SSR/prerender（291 条详情页的 SEO 另立议题）。
- **不新增业务表、不改既有表结构**；发布快照以「只读物化视图」或「构建期 JSON 产物」实现，若确需新增 `peptide_catalog_snapshot` 表，须单独批准。
- 不公开 L3 合成/未验证序列（7,560 条）。
- 不重写工艺文案（人工定稿，不由模型生成）。

---

## 三、第一部分：机密分级与脱敏

### 3.1 实测：风险分布

| 要素类别 | 建议等级 | 命中条目 | 命中次数 | 主要字段 |
|:--|:--:|:--:|:--:|:--|
| 酶种/酶系（含商品名、型号） | L2 | 22 | 30 | hydrolysisRoute / preTreatment / processRoute / scaleConstraint |
| 酶解条件（pH/温度/时间/E:S/DH） | L2 | 20 | 41 | hydrolysisRoute / preTreatment / qualityAttributes |
| 工艺路线拓扑（膜截留/层析/脱臭/灭酶） | L2 | 21 | 70 | 全工艺组 |
| 供应商与采购口径 | L2 | 14 | 25 | hydrolysisRoute / scaleConstraint |
| 商业判断（成本/投资/盈利性） | L2 | 20 | 29 | scaleConstraint / conclusion |
| 菌株/发酵 | L2 | 1 | 4 | LP-01 相关 |
| 检测方法与标志物组合 | L1 | 23 | 41 | qualityAttributes / releaseSpec |
| **合计** | — | — | **240** | — |

> 口径：1 处 = 某条目某字段命中某类别；同字段同类多次只计 1 处；脚本 `temp_files/_sec_inv.py` 可复跑（240 处 / L2 199 / L1 41）。
> ⚠️ **「工艺路线拓扑」一类的计数含「同句连坐」**：单元操作名与膜截留值同句出现时整句计入 L2。实施时按 §3.4 只隐藏数值与序列、保留单元操作名（L0/L1），故 199 处 L2 中约 40 处不需删除字段，只是改写句子。真实删除面小于计数面。
> 独立复核（lead，按「含酶种 / 含精确参数」二值计）：工艺 4 字段共 96 个值中 **27 处含酶种或「酶库」引用、38 处含精确参数**，与上表同向。

**字段命中排行**：`hydrolysisRoute` 55（23%）> `processRoute` 36 = `scaleConstraint` 36 > `preTreatment` 33 > `separationRefining` 31 > `qualityAttributes` 25 > `releaseSpec` 24 > `releaseMarker` 0。

### 3.2 分级定义（对外发布口径）

| 等级 | 判定 | 处置 | 示例 |
|:--:|:--|:--|:--|
| **L0 公开** | 已见公开文献/法规；单条不能缩短对手试错 | 原样保留 | `LC-MS/MS`、`HPLC`、`GB 2762`、`VPP、IPP`、`pI 约 8–9`、`<500 Da 占 ≥70%` |
| **L1 概括** | 单点不致命，但「点+点+点」可反推路线 | 抽象化/上卷 + 脚注 | `DH 8–15%`、`膜分离分级`、`食品级蛋白酶两步水解`、`肽含量 ≥90%` |
| **L2 隐藏** | 可被直接复刻，或暴露成本/采购/内部判断 | 删除或并入 L1 概述 | 酶种+商品型号+加酶量、`E:S` 精确区间、多级膜截留序列、灭酶/脱臭的温度与介质用量、采购议价口径、单项投资占比 |

> 与 ADR-003 的 L1–L4（内部数据分级）是两套编号，**不混用**；本方案一律写「对外 L0/L1/L2」。

### 3.3 边界判定（7 条关键取舍）

| 问题 | 结论 | 理由 |
|:--|:--|:--|
| 酶种是否一律隐藏 | **一律 L2** | 酶种+底物+DH 组合≈路线。**待拍板例外**：仅写「食品级蛋白酶」（无属名/商品名）可 L1 |
| 「酶解」二字能否保留 | **保留（L0）** | 品类通名，删掉反失去检索价值；隐藏的是「用哪种酶、什么条件」 |
| 膜截留分子量 | **L2**；分子量**分布指标** L0/L1 | 截留序列是「双规格一次分出」的工艺定义；成品 `<500 Da 占 ≥70%` 是客户必须知道的质量指标 |
| 检测方法（HPLC/LC-MS/MS/SEC） | **L0** | 行业通用，公开不损失壁垒 |
| 精确离子对 / m/z | **L1**（掩码到百位） | 方法开发成果，保留「目标肽+方法」即可 |
| 放行标志物 | **L0 名称 / L1 组合口径** | 客户选型必须看到；「哪几个+什么限值组合放行」属 L1 |
| 温度/pH/时间 | **L2 精确值**；定性（常温/中性/短时）可 L1 | 精确参数=配方 |

### 3.4 字段级处置（39 个字段）

| 处置 | 数量 | 字段 |
|:--|:--:|:--|
| 保留（L0） | 26 | nameEn、source、sequence、molecularWeight、categoryCn、evidenceRaw、evidenceDesign、allergenLabel、claimBoundary、originNote、basis、materialCategory、chinaFoodUse、confidenceLevel、targetStandard、importExportGate、regulatoryFeasibility、layerVerdict、layerDefinition、basisSource、chinaClaimable、registrationFeasibility、claimDetail、releaseMarker、processFit（档位化后）、economics（chips） |
| 概括（L1） | 10 | preTreatment、hydrolysisRoute、separationRefining、processRoute、qualityAttributes、releaseSpec、scaleConstraint（仅留合规约束）、marker（去 m/z）、conclusion（去内部实验计划）、productLine（去产能/投资口径） |
| **合并** | 5→1 | 上述 4 个工艺长字段 + 合规约束 → **新增 `processOverview`**（≤120 字） |
| **删除（L2）** | 3 | `priorityRank`（内部优先级）、`layerRuling` / `layerRulingReason`（内部专家异议裁决） |
| 新增 | 1 | `confidentialityNote`（固定披露文案） |

合并后条目字段数 35–39 → **约 35–36**，`catalogFieldKey` 集合变化，需同步三语 i18n `fields`、`peptideCatalogData.test.ts` 的 key 清单、`catalogI18nParity.test.ts` 的「数据字段 ⊆ 界面标签」断言。

**LP-13 工艺组合并示例（现状 5 字段 708 字 → 目标约 110 字；现状列已按 L2 打码）**

| 现状（结构示意，非原值） | 目标 |
|:--|:--|
| `[酶A] + [型号] + [加酶量]；[pH] / [温度] / [时长] → [酶B] …，DH [区间]` | `采用两段酶解，DH 控制在 12–15%；酶种、加酶量与温度/pH/时间属企业机密。` |
| `[膜1 孔径] 陶瓷膜澄清 → [膜2 截留值] → [膜3 截留值] + [膜4 截留值]，一次分出双规格` | `经膜分离分级得速吸型与长效型双规格；各级截留分子量属企业机密。` |
| `[灭酶温度]`、`[脱臭介质] 为主 + [助剂用量]`、`[投资占比]` | `后段为树脂脱臭与喷雾干燥；脱臭为本司差异化窗口，具体介质与用量不公开。` |

### 3.5 落地层级（三选一，结论）

| 方案 | 原文可追溯 | 被绕过风险 | 评价 |
|:--|:--:|:--:|:--|
| **A. 生成器脱敏**（源→JSON 时脱敏） | 是（内部全量另存+哈希） | 低 | **推荐** |
| B. 数据层标记（JSON 留原文，页面隐藏） | 是 | **高**（`curl` 一次即泄） | 公开数据不可用 |
| C. 前端渲染层 | 否 | **极高** | 仅作兜底 |

**发布纪律（写入 ADR）：公开发布的数据必须是脱敏后的数据；脱敏不能只靠前端。**

实现要点：
1. 生成器拆两步：`build_internal()` → 全量（`temp_files/internal/`，gitignored）→ `sanitize()` → 公开 JSON。
2. 公开 JSON `_meta` 增加：`catalogSanitizationVersion`（`SAN-V1.0`）、`catalogSanitizedAt`、`catalogSanitizationRulesRef`、`catalogDisclosureNotice`。
3. 可追溯：内部全量每条字段留 `sourceHash`（SHA-256 前 12 位），公开版 `_meta.catalogSourceHashes` 存条目级哈希（不含原文），可证明「公开版来自该原文」。
4. 数据层标记 `catalogFieldConfidentiality` 仍保留，但只用于**渲染角标与构建期断言**，不承担保密职责。
5. 前端兜底：字段白名单 + 未知 key 不渲染 + 禁词测试。

### 3.6 披露机制（防止「误以为信息完整」）

三处必须同时出现：
| 位置 | 做法 |
|:--|:--|
| 详情页「莱茵工艺」组脚注 | 复用已有 `footnote` 机制，传 `t('processConfidentialityNote')` |
| 列表页「数据说明」区 | 新增「工艺信息披露范围」小节，展示脱敏版本号 |
| 详情页页脚免责声明 | 追加一句「工艺为概括表述，详细参数属企业机密」 |

文案要点：**必须逐项列出被去掉的维度**（酶种/加酶量/温度/pH/时间/膜截留/商业条款），而非笼统写「部分未公开」。
三语文案见 `temp_files/plan-sec.md` §3.3（zh/en/de 各 2 条，可直接采用）。

### 3.7 门禁：守住「酶种不外泄」

在 `peptideCatalogData.test.ts` 增加**禁词表全量断言**（基线实测）：酶种 64 个 token、菌株 4、商业词 8、`m-z` 15、`kDa` 37。规则：
- 扫描公开 JSON 全部字段值，命中任一 token 即测试失败；
- 白名单仅允许「食品级蛋白酶」「蛋白酶」「酶解」等通名（避免误报）；
- 词表放 `frontend/src/knowledge/__tests__/confidentialTerms.ts`，与规则表同 commit；
- 目标：脱敏后命中数归零。

### 3.8 残余风险（诚实交代）

| 风险 | 说明 | 缓解 |
|:--|:--|:--|
| **组合推断** | 「两段酶解 + DH 区间 + 膜分级」三类信息同时公开时，专家可缩小路线空间 | 把 DH 也降为定性档（待拍板）；不在同一条目同时给「段数 + DH + 膜级」 |
| 过度脱敏 | 用户来查工艺却看不到工艺，页面价值下降 | 保留单元操作框架 + 质量指标；披露文案说明范围 |
| 旧版本残留 | 浏览器缓存、搜索引擎快照、`dist` 旧 chunk | 清理 `dist/assets` 旧文件；详情页加 `noindex` 直至 prerender |
| 后端口径不一致 | `bioactive_peptides.hydrolysis_enzyme` 未来接入 | 公开投影白名单硬性排除；导出接口收口 |

---

## 四、第二部分：数据库扩容

### 4.1 实测盘点（全部可复现，SQL 见 `temp_files/plan-db.md` 附录 A）

| 项 | 数值 |
|:--|:--|
| `bioactive_peptides` 总行数 | **11,660** |
| `provenance` 分布 | `synthetic_unverified` 7,560（64.8%）/ `literature_confirmed` 3,595（30.8%）/ `pubmed_audited` 505（4.3%） |
| `needs_review = true` | 644 |
| `peptide_type_code` 为 `UNRESOLVED` | 3,661 |
| 文献确证中 `source_protein` 为 APD 占位串 | **3,036 / 3,595（84.5%）** |
| **可公开序列级条目（L2）** | **291 条 / 16 个食源家族**（287 有 DOI、266 待审、29 有定量值、40 缺物种） |
| 可立即公开 | **25 条** |
| 类型目录 | 27 码；`is_food_derived=true` 的 23 个码中 22 个是可直接展示的食源家族，每个有 `definition` + `examples` + 四口径计数（余 1 个为非家族父节点，P2 落地时核对） |
| 活性分布 | Antimicrobial 3,958 / ACE inhibitory 1,937 / Antioxidant 1,325 / DPP-IV 838 / … |

### 4.2 三层模型

| 层 | 定义 | 条数 | 公开 | 形态 |
|:--|:--|--:|:--:|:--|
| **L1 策展** | 产品/原料级，含工艺与合规（现有 24 条） | 24 | 是 | 独立详情页（脱敏后 35–36 字段） |
| **L2 文献确证序列** | 有来源蛋白 + 家族 + 活性 + DOI | **291** | 是（分批） | 序列条目页（12–15 字段） |
| **L2b/L2c 无来源** | APD 背书 3,036 + FOOD-UNRESOLVED 268 + pubmed_audited 505 | 3,809 | **否** | 只出现在「按活性浏览」的计数与分布里 |
| **L3 合成未验证** | `synthetic_unverified` | 7,560 | **否** | 只在家族页脚展示计数 |

**L3 不公开的三条理由**：① 其 `activity_value` 由 `generate_peptides.py` 用 `random` 生成，后端已写 `_suppress_synthetic_quant()` 抑制（`peptides.py:168-181`），公开等于发「看似精确的假 IC50」；② 类型标注系统性错配（`LSP`→`PEA`、`VY`→`EGG-Y`、`VGVAPG`→`NON-FOOD-PROTEIN`）；③ 噪声比 26:1，会把公开页 96% 变成噪声。

### 4.3 「种类」的呈现维度

**主维度 = 来源蛋白家族（27 码 / 22 食源），现有 5 大类降级为「分区」，第三维（活性/链长）只做筛选。**

| 现有分区 | DB `parent_code` | 家族 | L2 条数 |
|:--|:--|:--|--:|
| milk 乳源 | MILK | MILK-CAS、MILK-WHEY | 51 |
| plant 植物源 | PLANT / ALGAE | SOY、PEA、WHT、ZEIN、CORN、RICE、OAT、SES、MUNG、LENTIL、SEED-OTHER、YEAST / ALG | 154（147+7） |
| animal 动物源 | ANIMAL | COL、EGG-W、EGG-Y、ALB、MEAT | 86 |
| **aquatic 水产源** | **无父节点** | MOLLUSK、FISH-ROE | **0（结构性缺口）** |
| other 其他 | SYNTHETIC / NON-FOOD / UNRESOLVED | — | 0 |
| **合计** | | 16 个有数家族 | **291** |

> 水产源在 DB 无对应父节点，且现有 3 条水产 L1（沙丁鱼/鲣鱼/牡蛎）的家族 L2 均为 0 → 需拍板：并入动物源（加 `origin` 子标签）或建人工映射表派生（约 26 个来源蛋白值，工作量 S）。

### 4.4 接入方式与体积

| 方案 | 条数 | raw | gzip | 首屏可行 |
|:--|--:|--:|--:|:--:|
| L1 现状（保留） | 24 | 342 KB | 45.7 KB | 可 |
| L2 精简契约（291×15） | 291 | **168 KB** | **17.3 KB** | 可 |
| 12k 全量 | 11,660 | 5.96 MB | 533 KB | **不可** |

**结论**：L1 保留静态 JSON（法规文案需人工定稿）；L2 走接口 + React Query（数据每月变、筛选需服务端、页面已是 React Query）；L3 计数走已有 `/type-stats`。

### 4.5 接口设计（草案）

| 端点 | 用途 | 状态 |
|:--|:--|:--|
| `GET /api/v1/public/peptide-catalog/categories` | 22 家族 + 计数 + L3 计数 | 新增 |
| `GET /api/v1/public/peptide-catalog/items` | 分页列表（服务端白名单投影） | 新增 |
| `GET /api/v1/public/peptide-catalog/items/{code}` | 单条详情（公开码 `PT-*`） | 新增 |
| `/api/v1/databases/peptides/type-stats` | 四口径计数 | 复用 |
| `/api/v1/databases/peptides/export` | 全量 CSV 含酶 | **必须收口** |
| `/api/v1/databases/peptides/{id}` | 详情含酶 | 公开页不用；建议剥离字段 |

**公开字段白名单**：序列、来源蛋白（过滤 APD 占位串）、来源物种、家族、`function_type`（唯一活性键，不用中英混杂的 `activity_type`）、理化四件套、`literature_doi`、`provenance`、`traceability`、证据等级；定量活性仅当 `measure_type ≠ UNSPECIFIED` 且 `measure_source ∈ {parsed_regex, derived}`。
**绝对排除**：`hydrolysis_enzyme`、`food_material_id`、`dfbp_id`、DB 主键、批次/版本字段、`needs_review`、`quality_score`。

**前端**：三级契约 `CatalogDataset` 不变，`CatalogCategory` 增 `catalogCategoryPartition`；L2 条目 12 个字段键（序列/残基数/链长分级/分子量/净电荷/pI/疏水性/来源蛋白/来源物种/生物活性/活性测定/DOI）；详情页新增 `source` 分组。
**i18n 硬约束**：`catalogI18nParity.test.ts` 现写死 `fields` 39 键 → 新增 12 键后改 **51**（或拆 L1/L2 两计数）；`peptideCatalogData.test.ts` 的「只允许 compliance/layer 两个新枚举值」断言需放开 `source`。**先改测试再加数据**。

### 4.6 质量门禁（公开前）

| # | 规则 | 累计满足 |
|:--:|:--|--:|
| G1 | `provenance='literature_confirmed'` | 3,595 |
| G2 | 家族非 `UNRESOLVED/FOOD-UNRESOLVED/SYNTHETIC/NON-FOOD-*` | **291** |
| G3 | 序列合法（`^[ACDEFGHIKLMNPQRSTVWYO]{2,}$`） | 291 |
| G4 | 来源蛋白非占位串 | 291 |
| G5 | 有来源物种 | 251 |
| G6 | 有 DOI 或 PMID 出处 | 291（独立口径；累计口径 251） |
| G7 | `needs_review=false` | **25** |
| G8 | 序列去重 | 287 |
| G9 | 理化值域合理（MW 60–20000、pI 0–14） | 291（独立口径） |
| G10 | 定量值可公开 | **27**（实测；`measure_type ≠ UNSPECIFIED` 且 `measure_source ∈ {parsed_regex, derived}`） |

**分批**：B0 = 25 条（立即可发）→ B1 = 266 条按家族分批（每批 20–30）→ B2 = 补物种后再放 40 条。
**治理**：`/api/v1/databases/sync/peptides` 是空壳（只返回 started，无逻辑）；实际更新是离线脚本按 `source_version` 分批导入（8 批，最新 `updated_at` 2026-11-24）。**建议改为「发布快照」而非「同步」**：离线任务跑 G1–G10 → 落 `peptide_catalog_snapshot` → 公开接口只读快照。
**版本**：`catalogVersion = {快照日}.{L2条数}.{序列集 sha256 前8位}`，前端映射到现有 `catalogDatasetVersion`。

---

## 五、实施计划（5 期）

| 期 | 内容 | 工作量 | 验收标准 |
|:--:|:--|:--:|:--|
| **P0 紧急收口**（先行，1–2 天） | ① `/databases/peptides/export` 加**严格鉴权**（注意：`get_current_user` 是 `auto_error=False` 的可选认证，直接复用不会 401，须新建 `require_user`）；② `/peptides` 列表与 `/peptides/{id}` 匿名响应剥离 `hydrolysis_enzyme`、`food_material_id`、`needs_review`；③ 清理 `dist/assets` 旧 chunk；④ `frontend/src/knowledge/peptide-catalog.json` 当前**未被 git 跟踪也未被 ignore**，含 240 处原文，P1 前禁止 `git add -A`，P1 后用脱敏版入库 | S（1–2 人日） | 匿名请求 export 返回 401/403；列表与详情响应中**不出现任何酶名值**（按值判定，不按列名——导出 CSV 表头是中文「水解酶」，`grep hydrolysis_enzyme` 修前就是 0 命中，不能作验收依据）；`git status` 中该 JSON 不被误提交 |
| **P1 脱敏落地** | 生成器两步化 + 39 字段处置 + `processOverview`/`confidentialityNote` + 三语披露文案 + 禁词门禁 + i18n/测试同步 | M（3–4 人日） | 禁词命中 0；页面工艺组脚注出现；三语 parity 绿；`catalogSanitizationVersion` 上屏 |
| **P2 公开投影接口** | 3 端点 + 白名单 + G1–G10 + 快照表 | S（2–3 人日） | `items?page_size=50` → `total=291`；响应体 grep 涉密字段 0 命中；不传参 `provenance` 恒为 `literature_confirmed`；P95 < 300 ms |
| **P3 前端接入** | 4 分区 22 家族 + 291 条 + 活性/链长筛选 + 12 键 i18n + 测试放开 | M（4–6 人日） | 22 家族渲染且计数与 `/type-stats` 一致；`ACE-INH` 筛选 = 108 条；链长四档之和 = 291；L1 24 条零回归 |
| **P4 审核分批 + sitemap** | B0 25 条上线 → B1 266 条分批；sitemap 7 → 23 条 | M（3–5 人日 + 人力审核） | 接口 `total` 单调递增、无重复 code；`dist/sitemap.xml` 23 条且无 L3 URL；接口不可用时构建 fail-soft |

> 顺序：P0 立即 → P1 与 P2 可并行 → P3 → P4。P1 不依赖后端，可先独立验收。

### 5.1 「补全种类」的最小可见收益（回答一个关键质疑）

P4 的 266 条人工审核不可压缩，若只等序列条目上线，接口 `total` 会长期停在 25，页面看起来比现在（24 条）几乎没增长。因此**把「种类」的可见增量放在家族层**：

| 阶段 | 访客能看到的增量 |
|:--|:--|
| P1 完成 | 工艺信息变概括表述 + 三处披露说明；条目数不变（24） |
| P3 完成 | **分类从 5 类 → 4 分区 22 个食源家族**（每族带定义、边界、文献确证序列计数、合成未验证计数）+ 25 条可立即公开的序列条目 + 活性/链长筛选 |
| P4 完成 | 序列条目 25 → 291（按家族分批），sitemap 7 → 23 条 |

即：**P3 就已完成用户要的「补全种类」**（5→22 类，含每类定义与计数），P4 是深度补充。

### 5.2 已知随实施项（评审提出，本轮不阻塞）

| 项 | 说明 |
|:--|:--|
| sitemap 缺 `/peptide-dictionary` 本身 | 现有 `public/sitemap.xml` 7 条里没有该页，P4 一并补 |
| `localePath.ts` 未覆盖新路由 | 新家族页/序列页需走统一语言前缀（`localePrefixes.ts` 单一权威） |
| 三语「24 种」文案 | `peptideCatalog.ts` 中「24 种」等硬编码数字需改为读 `_meta`/接口计数 |
| L1 与 L2 重复序列 6 条 | 同一肽既是 L1 条目又是 L2 序列时需去重规则（P3 处理） |
| 结构化数据（JSON-LD） | 公开页无 `Dataset`/`ItemList` 标注，P4 可补 |
| 公开接口限流与缓存 | 新增 `/api/v1/public/*` 需限流 + `Cache-Control`，避免被刷 |
| 数据许可 | APD/PubMed 派生数据的对外展示条款需法务确认（P2 前） |

---

## 六、需要拍板的决策（13 项）

| # | 决策 | 选项 | 建议 |
|:--:|:--|:--|:--|
| S1 | 酶种是否**一律**隐藏（含「食品级蛋白酶」泛称） | 一律隐藏 / 泛称可留 | 一律隐藏，泛称留 |
| S2 | DH 区间是否公开 | 公开区间 / 降为定性 | 公开区间（残余风险见 3.8），若担心组合推断则降定性 |
| S3 | 膜截留分子量 | 隐藏 / 概括 | 隐藏，只留「膜分离分级」 |
| S4 | 检测方法与标志物颗粒度 | 方法 L0+标志物名 / 含 m/z | 方法 L0、标志物名 L0、精确 m/z 隐藏 |
| S5 | 内部原文留存方式 | `temp_files/` / 私有仓库 | 私有仓库 + 双人 ACL |
| D1 | L3（7,560 合成）是否公开 | 只做计数 / 公开标注 / 不展示 | **只做计数** |
| D2 | 「种类」主维度 | 27 码家族 / 维持 5 类 / 两层并列 | **两层并列（4 分区 + 22 家族）** |
| D3 | 水产源分区 | 并入动物源 / 人工映射派生 / 保持 0 条 | **人工映射派生**（S） |
| D4 | 是否保留静态 JSON | L1 静态+L2 接口 / 全静态 / 全接口 | **L1 静态 + L2 接口** |
| D5 | 是否新增 `/api/v1/public/*` 命名空间 | 新增 / 复用内部接口加参数 | **新增**（避免涉密字段混入公开面） |
| D6 | 266 条待审怎么发 | 先发 25 条分批 / 全发标待审 / 全审完再发 | **先 25 条，其余分批** |
| D7 | sitemap 策略 | L1+L2 全进 / 先页面+家族 / 12k 全进 | **先 23 条，prerender 后再加 291** |
| D8 | 导出接口收口方式 | 立即加鉴权 / 另建白名单导出 / 暂不动 | **立即加鉴权 + 终态另建白名单导出** |

---

## 七、附录与证据

| 文档 | 内容 | 位置 |
|:--|:--|:--|
| 机密分级全案（568 行） | 240 处逐条证据（工艺 104 行 + 质量 42 行）、5 种手法前后对照、39 字段清单、三语文案、门禁基线 | `temp_files/plan-sec.md`（gitignored） |
| 数据盘点全案（826 行） | 全部实测数字 + 可复现 SQL、质量红旗、接口契约草案、分期 | `temp_files/plan-db.md`（gitignored） |
| 上一轮源要素核查 | 源文件 vs 页面的缺口与逐字保真复核 | `temp_files/src-audit-*.md` |

---

## 八、实施记录（2026-12-17 落地）

### 8.1 五期状态

| 期 | 状态 | 关键交付 |
|:--|:--|:--|
| P0 紧急收口 | 完成 | `require_user` 严格依赖；`/databases/peptides/export` 匿名 401、22→21 列、删「水解酶」；列表/详情/ranking/dashboard/cross-search 五个匿名端点投影（`_redaction.py`），登录保留内部字段；匿名 `evidence_note` 酶种打码 |
| P1 脱敏落地 | 完成 | 生成器两段化（`build_internal` + `sanitize`）；公开键集 39→31；`processOverview` 24/24（≤120 字）；`confidentialityNote` 24/24；禁词门禁 176 词 + 白名单 |
| P2 公开投影接口 | 完成 | `/api/v1/public/peptide-catalog/{categories,items,items/{code}}`，L2 实测 **291**，唯一 code 287（4 组同序列重复行如实保留），白名单 18 列，`Cache-Control: max-age=300` |
| P3 前端接入 | 完成 | 家族区 22 张卡 + 序列区（筛选/分页/空态/错误态）+ 序列详情页 `/peptide-dictionary/sequence/:code`；三语；`catalogVersion` 上屏 |
| P4 sitemap | 完成 | 新增 23 条（1 索引 + 22 家族），保留既有 7 条，共 **30** 条 |

### 8.2 实施中对方案的四处修正（均已生效）

| # | 方案原定 | 实施改为 | 理由 |
|:--|:--|:--|:--|
| 1 | §3.4 把 `conclusion` / `basis` / `basisSource` 列为「保留（L0）」 | **删除**（键集再 −3，31 键） | 三者含「做/不做/外购」决策、里程碑（M2/M3）、500 L 中试、第一步实验方案与内部文件编号（辞条/基线/报告 R1.0/GAP-xx），属 L2 而非 L0；公开分层结论已由 `layerVerdict` 承载 |
| 2 | 条目标签原样保留 | **白名单过滤**（只留证据等级，R8） | 标签里的 `A 自产主攻` / `优先级 最高（主线）` 是内部战略口径，与已删的 `priorityRank` 同源 |
| 3 | 4 分区 = 乳源/植物源/动物源/其他 | 4 分区 = 乳源/植物源/动物源/**水产源**；`other` 5 码不渲染 | 实测 DB 有 `MOLLUSK` / `FISH-ROE`（原方案记为「水产无父节点」是错的）；`other` 5 码（SYNTHETIC 等）文献确证数全为 0 |
| 4 | sitemap 7→23 条 | 既有 7 条 + 新增 23 条 = **30** 条 | 「补 23 条」与「既有条目不变」相加为 30；删既有 URL 是 SEO 回归 |

### 8.3 数据事实（与方案 291 一致，但分布需注意）

- 22 个食源家族中**只有 16 个有文献确证序列**：COL 63、SOY 26、MILK-CAS 26、MILK-WHEY 25、EGG-W 23、WHT 22、PEA 21、CORN 20、RICE 17、MUNG 12、OAT 10、SES 9、ALG 7、ZEIN 5、LENTIL 4、SEED-OTHER 1 = 291。
- 6 个家族文献确证为 0（EGG-Y、ALB、MEAT、MOLLUSK、FISH-ROE、YEAST），页面照实显示「0 条文献确证」，不隐藏、不凑数。
- `catalogVersion` 形如 `2026-12-17.291.04ac268d`：日期段取请求当日，**数据指纹是末段 hash**（291 条序列集哈希），判新看 hash 不看日期。

### 8.4 验收证据

| 项 | 结果 |
|:--|:--|
| `vitest run src/knowledge/__tests__ src/i18n/__tests__ src/pages/peptide-catalog` | 9 文件 **95 通过** |
| Playwright（三语 + 家族筛选 + 分页 + 序列详情 + 390px + 禁词） | **19 项全通过**，390px 溢出 0，禁词 0 |
| `tsc -b` / `eslint`（9 个改动文件） | 0 错误 / 0 error（1 warning：`categories` 逻辑表达式） |
| `scripts/ui-guard.mjs` / `scripts/i18n-key-guard.mjs` | 0 违规 / OK |
| 后端 `pytest tests/api/test_peptides_redaction.py tests/api/test_public_peptide_catalog.py` | **28 通过**（红队 12 + 公开接口 16） |
| 现网匿名复验（重启后） | export **401**；列表/详情/ranking/dashboard/cross-search 匿名无 `hydrolysis_enzyme`；`/public/*` 返回 291 条且无内部键 |

### 8.5 遗留

| 项 | 说明 |
|:--|:--|
| `frontend/dist/assets/peptide-catalog-*.js` | 已在 P4 后重建，实测不含 Alcalase/Flavourzyme/Protamex/胰蛋白酶；`dist/assets` 不入库，下次 `build` 会再次覆盖 |
| 266 条 `needs_review` | 需人工审核后才会进入公开集（当前 25 条 ready 已可发，本次随 291 一并放出） |
| 生成器位置 | `temp_files/gen_peptide_catalog.py`（gitignored，源附件不在库内）；规则已入库 `docs/security/peptide-catalog-sanitization-rules.md` |
| `catalogVersion` 日期段 | 取请求当日，若要「数据日」需后端改口径（hash 已能判新） |

### 8.6 P5 词典式条目补全（SAN-V1.1，2026-12-17）

用户提出：参考 GL Biochem「肽合成辞典」的 `soy-peptide` 条目，把 `http://localhost:3000/peptide-dictionary` 下**每一条**详情页的不足内容补齐（LP-06 为样例）。

**交付**：24 个 LP 详情页各新增 7 个词典式区块（`catalogItemDictionary`，SAN-V1.1）

| 区块 | 内容 | 覆盖 |
|:--|:--|:--|
| 本篇要点 | 一句话结论（+ 不可标条目的边界说明） | 24/24 |
| 主要作用与证据等级 | 作用｜已知内容｜阶段 三列表 | 24/24，共 116 行（4–6 行/条） |
| 人体证据评述 | 证据质量评述 + 注册路径建议 | 24/24 |
| 可标边界 | 可写 / 禁写清单（LP-18、LP-23 只有禁写） | 24/24，共 46 条清单项 |
| 安全性与注意事项 | 过敏原 / 添加剂与加工助剂（法规卡）+ 稳定性与货架期（工艺卡） | 24/24 × 3 项 |
| 法规与定位 | 原料合法性 / 类别与命名 / 宣称红线 / 进出口 | 24/24 × 4 项 |
| 工艺与检测要点 | 标志物选择 / 分子量分布 | 24/24 × 2 项 |

数据层仍是法规卡 6 键 + 工艺卡 3 键；「安全性与注意事项」是界面上的**取键拆分**（`allergen`/`additives`/`stability`），不新增数据键，避免同一段文本在两块重复出现。

**数据链路**：`temp_files/extract_dictionary.py`（docx 三类区块解析 → `temp_files/internal/peptide-dictionary.raw.json`）→ `gen_peptide_catalog.py::build_dictionary`（脱敏 + 句级兜底）→ 公开 JSON。源文档仍是那三张卡，未新增外部数据。

**脱敏要点**：全字符串过 `sanitize_text`，再加句级兜底剔除仍命中禁词或含 `[M+H]`/`m/z`/`离子对`/`内标`/`梯度`/`乙腈`/`色谱柱` 的整句（共剔除 4 处作用行、2 处稳定性段，记入 `deleted` 的 `gated-sentence`）；工艺卡「目标肽定量方法」整条不公开。

**一处修正**：`dictProcess.marker` 标签定为「标志物选择」而非「标志物」——后者与既有字段 `marker` 的标签同名，详情页会出现两个同名 `<dt>`，测试与读屏都会歧义。

**验收**：`vitest` 全量通过（9 文件 102 项）；`tsc -b` 0；`eslint` 0 error；`ui-guard` 0；`i18n-key-guard` OK；Playwright 三语（zh/en/de）各 7 个标题齐全、390px 横向溢出 0、禁词 0；LP-01/13/17/24 抽样区块齐全；列表页显示 SAN-V1.1；LP-18 只有「禁写」子块。
