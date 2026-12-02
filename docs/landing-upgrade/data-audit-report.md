# 莱茵分子落地页数据主张审计报告

- **审计对象**：`frontend/src/pages/landing/`（数据层 `data/*.ts` + `SEO.tsx`）
- **审计方式**：只读核验，未修改任何源码。逐条对照后端真实数据（PostgreSQL `rmfood` 库 + `backend/app` 常量与服务实现）。
- **审计时间**：2026-11-01
- **数据库连接**：`postgresql://postgres:password@localhost:5432/rmfood`（`backend\venv\Scripts\python.exe` + asyncpg）
- **审计人**：数据审计员（data-auditor）

> **核验方法说明**：本报告所有"真实值"均来自对 `rmfood` 数据库 142 张表的实际查询、对 `backend/app` 下后端常量模块的 `import` 计数、以及对后端算法/合规/协同/计费模块源码的直接阅读。所有计数均为本次审计独立重查所得，非转引既有线索。

---

## 一、摘要（总体判定）

落地页共核验 **20 组数据主张**。总体判定如下：

| 判定 | 数量 | 条目 |
|:--|:--:|:--|
| **准确** | 4 | 安全阈值 61 类；算法 7 种引擎（部分）；协同 5 种机制（部分）；DFBP 5,200+（偏保守） |
| **夸大（含口径/权重/定价偏差）** | 6 | 卫健委 130+；知识图谱 128K；预测准确率 94.2%；协同权重 30/20/20/15/15；专业版定价；数据源 status |
| **虚构 / 严重失实** | 8 | TCMSP 29,361 味；配伍规则 1,240 条；社会证明 200+/12,000+/3,800+/72h；SEO 评分 4.9/200；launchCountdown 500/327；机构合作与用户评价；useCases 场景指标 |
| **无法验证** | 2 | 国际法规源 50+；性能 P50/P95/P99/SLA（无对应基准） |
| **口径不一（建议标注）** | 1 | 食品安全国标 380+（后端两模块分别为 1,724 与 8 条） |

### 关键结论

1. **最严重的失实是"TCMSP 29,361 味中药材"**：数据库实际 `tcm_herbs = 612` 味。该数字并非药材数——TCMSP 官方的约 2.9 万量级是**化合物/成分**数（本库 `tcm_compounds = 13,728`），落地页把"化合物数量级"当成了"中药材味数"，属于数量级/单位张冠李戴。`useCases.ts`、`dataSources.ts`、`SEO.tsx` 三处均引用。

2. **"配伍规则 1,240 条"无任何依据**：后端真实禁忌对仅 **28 对**（十八反 17 + 十九畏 11，`formula_compliance.PROHIBITED_COMBINATIONS`），内置约束 `_BUILTIN_CONSTRAINTS = 83` 条，`compatibility_rules` 表为 **0 行**。1,240 疑似为无中生有。

3. **"预测准确率 94.2%" 属误导性表述**：后端肽活性预测的真实模型为 `balanced_accuracy ≈ 0.77`（77%，`peptide_scorer.py` / `real_ml_trainer.py`）。而 **94.2 这一数值恰好是 `analytics_engine.py:389` 的 `cache_hit_rate_percent`（系统缓存命中率）**，与"预测准确率"是两码事——落地页疑似把缓存命中率冒充预测准确率，且与真实 77% 相差 17 个百分点。

4. **社会证明指标全部虚构**：`organizations = 9`、`users = 102`、`ai_bot_usage = 41`、`formula_generation_history = 0`、`formulas = 12`。页面宣称"200+ 研发机构 / 12,000+ 日均 AI 请求 / 3,800+ 配方方案 / 72h 平均研发周期"，与真实数据完全对不上（差 1~2 个数量级）。

5. **定价与真实账单不符**：`billing_orders` 实际发生金额为 **专业版月付 ¥199 / 年付 ¥1,999 / 企业版年付 ¥19,990**。页面写"专业版 ¥299/月、¥2,899/年、企业版联系销售"——专业版**多报约 45%**，企业版"联系销售"掩盖了后端已存在的固定价。

6. **法律 / 合规风险点（最高优先级）**：
   - **未授权背书**：`socialProof.ts` 以"合作机构"名义列出 **同仁堂健康、云南白药集团、华润三九医药、广东中医药大学、北京中医药大学、中国食品药品检定研究院、上海医药工业研究院** 等真实、知名机构。数据库 `organizations` 仅 9 条（均为内部/测试组织，无一为上述机构），无任何合作或授权记录。冒用真实机构名义对外宣传，涉嫌违反《反不正当竞争法》虚假宣传及名誉权/名称权侵权。
   - **冒名量化承诺**：用户评价（张明远"3 篇 SCI 论文"、李思涵"年节约合规成本超 80 万元"、陈静怡"依从性提高 35%"、王浩然"预测准确率超过 94%"）均无任何可核验来源，且附会真实机构（广东中医药大学、同仁堂健康、上海医药工业研究院、深圳市中医院）。
   - **虚构认证**：`trustSignals.ts` 宣称"等保三级 / ISO 27001 / SOC 2 Type II / PIPL 合规"。后端仅在代码注释中提及 ISO 27001 / SOC2 / PIPL 作为**设计原则参考**（`permission_lifecycle.py:22`、`data_masking.py:15-16`），无任何认证证书、备案或第三方签发记录。SOC 2 Type II 与等保三级须经正式审计/测评，无法以注释自证。
   - **ICP 备案号不可核验**：`闽ICP备2025001号-1` 与"闽公网安备 35020302000XXX 号"（号段含 `XXX` 占位符，本身即非合法编号）在后端无任何备案记录，无法验证真伪。未核实备案即展示，涉嫌违反《互联网信息服务管理办法》。

7. **倒计时锚点已过期**：`launchCountdown.ts` 锚点 `2026-11-01T00:00:00+08:00` 在本次审计时间（2026-11-01 21:00 +08:00）**已经过去**，"正式版即将上线"倒计时已失效。且"已开放 327"与真实 `pre_register_requests`（共 13 条：approved 8 / rejected 4 / pending 1）完全不符。

---

## 二、逐条核验表

> 判定口径：**准确** = 与后端/DB 一致或为保守下限；**夸大** = 与真实值同量级但显著偏高/口径不当；**虚构** = 无任何后端/DB 依据或数量级错误；**无法验证** = 后端存在相关机制但无对应实测/存储数据。

| # | 主张（来源） | 页面显示值 | 后端/DB 真实值 | 判定 | 关键证据 |
|:--|:--|:--|:--|:--|:--|
| 1 | TCMSP 中药材（dataSources.ts / useCases.ts / SEO.tsx） | 29,361 味 | `tcm_herbs = 612`；`tcm_compounds = 13,728`（TCMSP 官方 ~29k 为化合物而非药材） | **虚构（数量级错误）** | DB COUNT `tcm_herbs`=612；`tcm_compounds`=13,728 |
| 2 | TCMSP 化学成分/靶点/16 版本（dataSources.ts:27） | "覆盖化学成分、靶点及药理作用，16 个 Alembic 迁移版本" | 化合物 13,728 / 靶点 3,339；Alembic 迁移**脚本 81 个**（`alembic/versions`），当前 revision `20261028_030000` | **部分准确 / "16" 不准确** | DB COUNT `tcm_compounds`=13,728、`tcm_targets`=3,339；`alembic\versions` 共 81 个 .py |
| 3 | DFBP 活性肽（dataSources.ts / features.ts / useCases.ts） | 5,200+ | `bioactive_peptides = 7,660`（含 `dfbp_id`/`dfbp_version` 字段，确为 DFBP 库） | **准确（偏保守）** | DB COUNT `bioactive_peptides`=7,660 |
| 4 | 知识图谱（dataSources.ts / features.ts） | 128K 实体节点 | `knowledge_graph_nodes = 14,728`；`knowledge_graph_edges = 240,143`；另有小型图 `kg_nodes`=301 | **夸大（约 8.7 倍）** | DB COUNT `knowledge_graph_nodes`=14,728 |
| 5 | 卫健委药食同源目录（dataSources.ts / SEO.tsx） | 130+ 法定条目 | `FOOD_HERB_MAX_DOSAGE`=106 种；`compliance_router.FOOD_HOMOLOGY_MATERIALS`=106 | **夸大（+23%）** | 常量导入 `len(FOOD_HERB_MAX_DOSAGE)`=106 |
| 6 | 食品安全国标（dataSources.ts:90） | 380+ 国标条款 | `compliance_router.FOOD_SAFETY_STANDARDS`=**1,724** 条（每条一个 GB 编号）；`data_sources.china_food_regulations.FOOD_SAFETY_STANDARDS`=**8** 条顶层标准 | **口径不一（建议标注）** | 常量计数：compliance_router 1,724 vs data_sources 8 |
| 7 | 国际法规源（dataSources.ts:111） | 50+ | 无 50+ 国际源数据集；仅 FDA/EFSA **模拟**适配器（`collection_pipeline.py`）+ 61 阈值内 EFSA/FDA GRAS/JECFA 来源标注 | **夸大 / 无法验证** | `collection_pipeline.py:66,91`（simulated for dev）；`thresholds.py` 来源字段 |
| 8 | 配伍规则（useCases.ts:86） | 1,240 条 | `PROHIBITED_COMBINATIONS`=28 对（十八反 17 + 十九畏 11）；`_BUILTIN_CONSTRAINTS`=83；`compatibility_rules` 表=0 | **虚构** | 常量计数：28 对/83 条；DB `compatibility_rules`=0 |
| 9 | 安全阈值（features.ts / SEO.tsx） | 61 类 | `BUILT_IN_THRESHOLDS`=61 | **准确** | 常量导入 `len(BUILT_IN_THRESHOLDS)`=61 |
| 10 | 社会证明（socialProof.ts:21-26） | 200+ 机构 / 12,000+ 日均 AI 请求 / 3,800+ 配方方案 / 72h 周期 | `organizations`=9、`users`=102、`ai_bot_usage`=41、`formula_generation_history`=0、`formulas`=12 | **虚构（严重夸大）** | DB COUNT 多项 |
| 11 | 预测准确率（useCases.ts / algorithms.ts neural） | 94.2% | 肽 ML `balanced_accuracy ≈ 0.77`；**94.2 = 系统缓存命中率**（`analytics_engine.py:389`） | **夸大 / 误导** | `peptide_scorer.py` 头注（≈0.77）；`analytics_engine.py:389` |
| 12 | 算法 7 引擎 / 5 协同 / 权重 | 7 引擎；5 机制；权重 30/20/20/15/15 | 7 个引擎文件均在；5 个 `MechanismType` 均在；**实际权重 25/20/15/25/15**（`synergy_models.py:110-116`） | **引擎/机制 准确；权重 错误** | `algorithms/` 目录 7 文件；`synergy_models.py` |
| 13 | 性能 P50/P95/P99/SLA（algorithms.ts:192-198） | 45ms…5500ms 等 | 无对应实测/存储基准；仅存在通用基准服务（`rag/benchmark.py`、`test_benchmark_ga.py`、`performance_optimizer.py`） | **无法验证（疑营销值）** | 无对应常量；仅监控阈值 P95>2s（`monitoring.py:693`） |
| 14 | 定价（pricing.ts:31-83） | 科研版免费 / 专业版 ¥299/月 ¥2,899/年 / 企业版联系销售 | `billing_orders` 实际：pro 月 ¥199 / pro 年 ¥1,999 / enterprise 年 ¥19,990；后端 `PLANS` 无价格字段 | **夸大 / 不符** | `billing_orders` 15 条金额查询 |
| 15 | SEO aggregateRating（SEO.tsx:84-88） | 4.9 / 200 评分 | 无评分/评价表（`reviews` 等均不存在），无真实评分数据 | **虚构 / 无法验证** | DB 142 表清单无评分表 |
| 16 | 信任标识（trustSignals.ts:24-64） | 等保三级 / ISO 27001 / SOC 2 Type II / PIPL / 闽ICP备2025001号-1 | 仅代码注释提及 ISO 27001/SOC2/PIPL 作设计参考；无证书、无备案记录；备案号号段含 `XXX` 占位符 | **无法验证 / 疑似虚构** | `permission_lifecycle.py:22`；`data_masking.py:15-16`；`trustSignals.ts:63` |
| 17 | 合作机构 & 用户评价（socialProof.ts:34-98） | 8 家机构；5 位评价（含 3 篇 SCI、省 80 万、依从性 +35%、94% 等） | `organizations`=9 条均为内部/测试组织，无一为所宣称机构；无合作/评价/评分数据 | **虚构 / 未授权背书** | DB `organizations`；无评价表 |
| 18 | 倒计时（launchCountdown.ts:15,30） | 限量 500 / 已开放 327；锚点 2026-11-01 | `pre_register_requests`=13（approved 8 / rejected 4 / pending 1）；锚点已过（审计时 21:00 > 00:00） | **虚构；锚点已过期** | DB `pre_register_requests`；`launchCountdown.ts:15` |
| 19 | useCases 场景指标（useCases.ts:84-126） | 29,361/1,240/860；5,200+/94.2%/3-5 轮；100%/全量/50+ | 29,361→612；1,240→28；860→`formula_generation_history`=0；94.2%→77%；50+→9；100%/全量 为产品能力声明 | **多数虚构 / 部分无法验证** | DB 多项 COUNT |
| 20 | 数据源 status（dataSources.ts:16） | online / syncing / update | `data_source_health` 表=**0 行**，无真实健康/同步数据 | **无法验证（静态硬编码）** | DB `data_source_health`=0 |

---

## 三、逐条详细说明与证据

### 1. TCMSP 中药材 "29,361 味"

- **页面值**：`dataSources.ts:27` `收录 29,361 味中药材`；`:28` `stat: '29,361'`；`useCases.ts:79` `TCMSP 16版 · 29,361味药材`；`:85` `value: '29,361'`；`SEO.tsx` 未直接写 29,361 但引用 TCMSP 数据源。
- **真实值**：`tcm_herbs = 612`（实际查询）。`tcm_compounds = 13,728`，`tcm_targets = 3,339`。
- **判定**：**虚构（数量级错误）**。TCMSP（Traditional Chinese Medicine Systems Pharmacology）官方数据库以约 2.9 万量级著称，但那是**化合物/成分数**（约 29,384 个成分），药材仅约 499 味；本库 `tcm_herbs` 仅 612 味。页面将"化合物数量级"误作"中药材味数"，高估约 **48 倍**。
- **证据**：`SELECT count(*) FROM tcm_herbs` → 612；`tcm_compounds` → 13,728；`tcm_targets` → 3,339。TCMSP 官方口径（化合物 ~29k，药材 ~500）与本库一致（药材数百、化合物上万）。
- **修正建议**：改为 **"612 味中药材"** 或 "**收录 612 味药食同源相关中药材、13,728 个化学成分、3,339 个靶点**"。如需体现数据规模，应表述为化合物数而非药材数。

### 2. TCMSP 化学成分 / 靶点 / 16 版本

- **页面值**：`dataSources.ts:27` `覆盖化学成分、靶点及药理作用，16 个 Alembic 迁移版本持续增强`；`useCases.ts:79` `TCMSP 16版`。
- **真实值**：化学成分 13,728、靶点 3,339（见上）。Alembic 迁移脚本 **81 个**（`backend\alembic\versions` 目录下 .py 文件数），当前 head revision = `20261028_030000`（`alembic_version` 表 1 行）。
- **判定**：化学成分/靶点本身**有据**（页面未给具体数，仅定性描述，可接受）；但 **"16 个 Alembic 迁移版本"不准确**——实际迁移脚本 81 个，且当前库处于单一 head `20261028_030000`，无"16 版本"依据。若"16 版本"指 TCMSP 数据批次则无对应字段可证。
- **证据**：`alembic\versions` 目录 81 个 `*.py`；`alembic_version` 表 `version_num='20261028_030000'`。
- **修正建议**：改为 **"81 个数据库迁移版本（当前 head 20261028_030000）"**，或删除具体版本数，改述为"持续版本化增强"。

### 3. DFBP 活性肽 "5,200+"

- **页面值**：`dataSources.ts:43` `5,200+`；`features.ts:89` `5,200+ 结构`；`useCases.ts:104` `5,200+`。
- **真实值**：`bioactive_peptides = 7,660`。该表含 `dfbp_id`、`dfbp_version`、`source_version`、`sequence`、`activity_type` 等字段，确认即 DFBP 活性肽库。
- **判定**：**准确（偏保守）**。7,660 ≥ 5,200，主张成立且低于真实值，无虚高。
- **证据**：`SELECT count(*) FROM bioactive_peptides` → 7,660；列结构含 DFBP 专属字段。
- **修正建议**：可上修至 **"7,660+"** 以更准确，或保持 5,200+ 作为保守下限（合规安全）。建议上修。

### 4. 知识图谱 "128K 实体节点"

- **页面值**：`dataSources.ts:57` `128K 实体节点`；`:58` `128K`；`features.ts:75` `128K 实体节点多维关联`；`:78` `128K 节点`；`useCases.ts:80` `128K节点`。
- **真实值**：`knowledge_graph_nodes = 14,728`；`knowledge_graph_edges = 240,143`。另有 `kg_nodes = 301`、`kg_edges = 160`（小型演示图）。
- **判定**：**夸大（约 8.7 倍）**。宣称 128K（128,000），实际 14,728，仅为宣称值的约 11.5%。
- **证据**：`SELECT count(*) FROM knowledge_graph_nodes` → 14,728；`knowledge_graph_edges` → 240,143。
- **修正建议**：改为 **"14.7K 实体节点 / 240K 关联边"** 或 "**约 14,700 节点、24 万关联边**"。

### 5. 卫健委药食同源目录 "130+ 法定条目"

- **页面值**：`dataSources.ts:72` `130+ 法定条目`；`:73` `130+`；`features.ts:69` `130+ 条目`；`SEO.tsx:156` `（130+ 条目）`。
- **真实值**：`FOOD_HERB_MAX_DOSAGE` = 106 种（`formula_compliance.py:29-44`，注释"药食同源目录（2025版）硬约束 - 共106种"）；`compliance_router.FOOD_HOMOLOGY_MATERIALS` = 106。
- **判定**：**夸大（+23%）**。实际 106 种，页面宣称 130+。
- **证据**：`len(FOOD_HERB_MAX_DOSAGE)` → 106；`len(compliance_router.FOOD_HOMOLOGY_MATERIALS)` → 106。
- **修正建议**：改为 **"106 种法定药食同源物质"**。

### 6. 食品安全国标 "380+ 国标条款"

- **页面值**：`dataSources.ts:90` `覆盖 GB 2760 / GB 14880 / GB 28050 等核心标准全文检索，380+ 国标条款`；`:91` `380+`。
- **真实值**：后端存在**两套口径**——`api/v1/compliance_router.py:156` `FOOD_SAFETY_STANDARDS` = **1,724** 条（每条含独立 `standard_code`，如 `GB 11676-2012`、`GB 5009.288-2023` 等，属逐条国标）；`services/data_sources/china_food_regulations.py:17` `FOOD_SAFETY_STANDARDS` = **8** 条（顶层标准：GB 2760、GB 2762 等）。
- **判定**：**口径不一，建议标注**。若按 compliance_router 的 1,724 条逐条国标计，"380+" 偏保守（实际 1,724）；若按 data_sources 模块的 8 条顶层标准计，则"380+" 严重夸大。页面未注明口径，无法判定"准确"。
- **证据**：常量计数——`len(compliance_router.FOOD_SAFETY_STANDARDS)`=1,724；`len(data_sources.china_food_regulations.FOOD_SAFETY_STANDARDS)`=8。
- **修正建议**：注明口径并改用真实值。建议表述：**"收录 1,724 项食品安全国家标准（含 GB 2760 / GB 14880 / GB 28050 全文）"**；若指顶层标准则写"8 项核心标准，覆盖 GB 2760/2762/14880/28050 等"。

### 7. 国际法规源 "50+"

- **页面值**：`dataSources.ts:111` `覆盖美国 FDA GRAS、欧盟 EFSA 认证、日本厚生省等国际标准数据库`；`:112` `50+`。
- **真实值**：后端无"50+ 国际法规源"数据集。相关国际数据仅：`collection_pipeline.py:66,91` 的 `FDAAdapter`/`EFSAAdapter`（源码注释明确 **simulated for dev**，即开发用模拟）；61 类阈值的 `source` 字段引用了 EFSA / FDA GRAS / JECFA / WHO 等来源标注（`thresholds.py`）。无日本 JFSA 数据。
- **判定**：**夸大 / 无法验证**。无 50+ 数量级国际源，且 FDA/EFSA 为模拟实现、非真实对接；日本厚生省无数据。
- **证据**：`collection_pipeline.py:5,66,91`（simulated）；`thresholds.py` 各 `source` 字段；全库无国际法规表。
- **修正建议**：改为 **"对接 FDA GRAS / EFSA / JECFA 等国际权威来源（开发中）"**，删除"50+"具体数字；如需保留数量，须先落地真实国际法规数据集再核数。

### 8. 配伍规则 "1,240 条"

- **页面值**：`useCases.ts:86` `配伍规则 1,240 条`。
- **真实值**：`PROHIBITED_COMBINATIONS` = **28 对**（十八反 17 + 十九畏 11，`formula_compliance.py:49-61`）；`_BUILTIN_CONSTRAINTS` = **83 条**（`preset_constraints.py:31`）；`compatibility_rules` 表 = **0 行**。
- **判定**：**虚构**。1,240 无任何后端/DB 依据。真实禁忌对仅 28 对，即使含全部内置约束也仅 83 条。
- **证据**：`len(PROHIBITED_COMBINATIONS)`=28（其中 18 反 17、19 畏 11）；`len(_BUILTIN_CONSTRAINTS)`=83；DB `SELECT count(*) FROM compatibility_rules`=0。
- **修正建议**：改为 **"28 对配伍禁忌（十八反 17 + 十九畏 11）"**，或注明"内置约束 83 条"。

### 9. 安全阈值 "61 类"

- **页面值**：`features.ts:64` `61 类内置安全阈值`；`:67` `61 类阈值`；`SEO.tsx:156` `61 类内置安全阈值`。
- **真实值**：`BUILT_IN_THRESHOLDS` = **61**（`thresholds.py:58`，含多肽/多糖/皂苷/黄酮/生物碱等类）。
- **判定**：**准确**。
- **证据**：`len(BUILT_IN_THRESHOLDS)`=61。注意：`safety_thresholds` 数据库表为 0 行，阈值以**代码内置常量**形式存在，页面表述"内置"正确。
- **修正建议**：无需修改（可注明"内置常量实现，`safety_thresholds` 表当前为空"）。

### 10. 社会证明指标（socialProof.ts）

- **页面值**：`socialProof.ts:22` `200+ 研发机构`；`:23` `12,000+ 日均 AI 请求（+18% 月增长）`；`:24` `3,800+ 配方方案生成`；`:25` `72h 平均研发周期（较传统缩短 60%）`。
- **真实值**：`organizations = 9`；`users = 102`；`ai_bot_usage = 41`（累计使用记录，非日均）；`formula_generation_history = 0`；`formulas = 12`。
- **判定**：**虚构（严重夸大）**。200+ 机构 vs 9 机构；12,000+ 日均请求 vs 41 条累计记录；3,800+ 配方 vs 12 个公式；72h 周期无任何计时/统计依据。"+18% 月增长""缩短 60%"亦无数据支撑。
- **证据**：DB COUNT：`organizations`=9、`users`=102、`ai_bot_usage`=41、`formula_generation_history`=0、`formulas`=12。
- **修正建议**：改为 **"9 家机构 / 102 名用户 / 累计 41 次 AI 调用 / 12 个配方方案"**，或直接标注"示例数据 / 实验室内部数据"，删除虚构的"3,800+""72h""12,000+""200+"。

### 11. 预测准确率 "94.2%"

- **页面值**：`useCases.ts:105` `预测准确率 94.2%`；`algorithms.ts:146` `94.2% 预测准确率`（神经配方网络 metric）。
- **真实值**：肽活性预测模型 `balanced_accuracy ≈ 0.77`（`peptide_scorer.py` 头注"序列级 5 折泛化 balanced_accuracy ≈ 0.77"；`real_ml_trainer.py` 训练与 5 折验证）。而 **94.2 恰好是 `analytics_engine.py:389` 的 `cache_hit_rate_percent`（降级兜底缓存命中率）**，与预测准确率无关。
- **判定**：**夸大 / 误导**。真实预测判别力约 77%，页面 94.2% 高估 17 个百分点，且疑似把"缓存命中率"冒充"预测准确率"。
- **证据**：`peptide_scorer.py:6`（≈0.77）；`real_ml_trainer.py:322-394`（balanced_accuracy 门槛 ≥0.65，诚实口径）；`analytics_engine.py:389`（cache_hit_rate_percent=94.2）。
- **修正建议**：改为 **"约 77%（balanced_accuracy）"** 并注明为肽活性预测模型 5 折验证值；删除"94.2%"，严禁用缓存命中率指代预测准确率。

### 12. 算法 7 种引擎 / 5 种协同 / 权重（30/20/20/15/15）

- **页面值**：`features.ts:53` `7 种算法引擎`；`algorithms.ts:65-150` 列出 7 引擎；`SEO.tsx:138` `Bliss（30%）、药代动力学（20%）、Gibbs 自由能（20%）、网络药理学 Jaccard（15%）、味觉矩阵（15%）`。
- **真实值**：
  - 7 引擎文件均存在：`genetic_formula_optimizer.py`（GeneticFormulaOptimizer）、`nsga3_optimizer.py`（NSGAIIIOptimizer，`nsga3_optimizer.py:4` 明确"专为 8+ 维目标设计"）、`binary_ga_optimizer.py`、`bayesian_formula_optimizer.py`、`moead_cmaes_strategies.py`、`auto_solver.py`+`unified_optimizer.py`（UCB1 Bandit）、`neural_formula_network.py`。**7 引擎 = 准确**。
  - 5 协同机制均在：`synergy_models.py` `MechanismType`（BLISS_INDEPENDENCE / PK_INTERACTION / GIBBS_STABILITY / NETWORK_PHARMACOLOGY / TASTE_MATRIX）。**5 机制 = 准确**。
  - **权重不匹配**：`synergy_models.py:110-116` `SyngineConfig.weights` 实际为 **Bliss 0.25 / PK 0.20 / Gibbs 0.15 / Network 0.25 / Taste 0.15**。页面写 30/20/20/15/15，与实际（25/20/15/25/15）不一致——Bliss 实际 25% 非 30%，Gibbs 实际 15% 非 20%，Network 实际 25% 非 15%。
- **判定**：引擎数与机制数 **准确**；**权重 错误**。
- **证据**：`algorithms/` 目录 7 个引擎文件；`synergy_models.py:110-116` 权重字典。
- **修正建议**：权重改为 **"Bliss 25% / 药代动力学 20% / Gibbs 15% / 网络药理学 25% / 味觉矩阵 15%"**（与 `SyngineConfig` 一致）。

### 13. 性能指标 P50/P95/P99/SLA

- **页面值**：`algorithms.ts:192-198` `performanceMetrics`：协同分析 P50 45ms/P95 120ms/P99 250ms/SLA<500ms；配比优化 P50 800ms/P95 1800ms/P99 2800ms/SLA<3000ms；完整管线 P50 1500ms/P95 3200ms/P99 5500ms/SLA<6000ms。`SEO.tsx:147` `P50<45ms、P95<1.8s、完整管线 P95<3.2s、SLA<6s`。`features.ts:53` `完整管线 P95 < 3.2s`。
- **真实值**：后端存在通用基准/监控设施（`services/ai/rag/benchmark.py`、`tests/test_benchmark_ga.py`、`services/ai_models/performance_optimizer.py` 计算 P50/P95/P99，`core/observability/metrics_extended.py`），但**未存储/未实测**上述具体数值；监控阈值仅为告警线（如 `monitoring.py:693` "P95 响应时间超过 2 秒"、`:729` "P95 查询时间超过 500ms"），与页面营销数值无对应关系。
- **判定**：**无法验证（疑似营销值）**。有测量框架但无对应基准结果可核，页面数值（尤其 P50 45ms、完整管线 P95 3.2s）无出处。
- **证据**：`rag/benchmark.py`、`performance_optimizer.py:304-306`、`metrics_extended.py:197-222`（存在分位数能力）；无与页面数值一致的存储/报告。
- **修正建议**：在获得真实压测基准前，建议标注"**示例基准 / 实验室内部压测数据**"；或运行现有 `benchmark.py` 实测后回填真实 P50/P95/P99。

### 14. 定价

- **页面值**：`pricing.ts:35-36` 科研版免费；`:52-53` 专业版 ¥299/月、¥2,899/年；`:70-71` 企业版联系销售。
- **真实值**：`billing_orders` 实际发生金额：**专业版月付 ¥199**（19,900 分）、**专业版年付 ¥1,999**（199,900 分）、**企业版年付 ¥19,990**（1,999,000 分）。后端 `multi_tenant.py:704 PLANS` 仅有功能/配额定义（free/basic/pro/enterprise），**无价格字段**；`tenant_quota.py:77-99` 仅配额。方案名后端为"免费版/专业版/企业版"，页面"科研版"无对应。
- **判定**：**夸大 / 不符**。专业版月付 ¥299 高于实际 ¥199（+50%）；年付 ¥2,899 高于实际 ¥1,999（+45%）；企业版"联系销售"与后端固定价 ¥19,990 不符。
- **证据**：`SELECT plan,billing_cycle,amount_cents FROM billing_orders` → pro monthly 19900、pro yearly 199900、enterprise yearly 1999000；`multi_tenant.py:704-729` 无价格。
- **修正建议**：改为 **"专业版 ¥199/月、¥1,999/年；企业版 ¥19,990/年起（定制另议）"**；方案名"科研版"改为"免费版"以与后端 `PLANS` 对齐。

### 15. SEO aggregateRating 4.9 / 200

- **页面值**：`SEO.tsx:84-88` `aggregateRating: ratingValue 4.9, ratingCount 200`。
- **真实值**：数据库 142 张表**无评分/评价表**（无 `reviews`、`ratings`、`feedback` 等），无任何真实评分数据来源。
- **判定**：**虚构 / 无法验证**。结构化数据向搜索引擎声明"4.9 分、200 次评分"，但无任何评分系统或数据支撑，属误导性结构化标记（可能触发 Google 对虚假评价标记的处理）。
- **证据**：DB 表清单（142 表）无评分类表；`formula_feedback`、`case_reports` 等与"评分"无关。
- **修正建议**：**删除 aggregateRating**，或仅在建立真实评分体系后回填。

### 16. 信任标识（等保三级 / ISO 27001 / SOC 2 Type II / PIPL / ICP 备案号）

- **页面值**：`trustSignals.ts:24-53` 等保三级（2025.06）、ISO 27001（2025.09）、SOC 2 Type II（2025.12）、PIPL 合规（2026.01）；`:59-64` `ICP_CONFIG` 闽ICP备2025001号-1、闽公网安备 35020302000XXX 号。
- **真实值**：后端仅在代码注释中将 ISO 27001 / SOC2 / PIPL 作为**设计原则参考**（`core/rbac/permission_lifecycle.py:22` "ISO 27001 (A.9 访问控制)"；`core/database/data_masking.py:15-16` "《个人信息保护法》(PIPL)、ISO 27001 / SOC2"）。无任何认证证书、备案、第三方测评记录。ICP 备案号在代码/DB 中无记录，且"35020302000XXX 号"含 `XXX` 占位符，本身即非合法编号。
- **判定**：**无法验证 / 疑似虚构**。等保三级、SOC 2 Type II 须经正式测评/审计并取得证书，无法以代码注释自证；PIPL 合规非"认证"而属法律义务；ICP 备案号无法核实，展示未核实备案号有合规风险。
- **证据**：`permission_lifecycle.py:22`；`data_masking.py:15-16`（均为设计参考注释，非证书）；`trustSignals.ts:63`（占位符 `XXX`）。
- **修正建议**：删除或改为"**已按等保三级 / ISO 27001 / SOC 2 / PIPL 要求进行架构设计与数据治理**"（如实表述为设计/治理，而非"已获认证"）；ICP 备案号须在真实备案完成后填入真实编号，删除 `XXX` 占位符条目。

### 17. 合作机构与用户评价（未授权背书风险）

- **页面值**：`socialProof.ts:34-43` 合作机构 8 家（广东中医药大学、上海医药工业研究院、同仁堂健康、华佗国医馆、云南白药集团、中国食品药品检定研究院、北京中医药大学、华润三九医药）；`:55-98` 用户评价 5 位（张明远-广东中医药大学"已产出 3 篇 SCI"；李思涵-同仁堂健康"年节约合规成本超 80 万元"；王浩然-上海医药工业研究院"ADME 预测准确率超过 94%"；陈静怡-深圳市中医院"依从性提高 35%"；刘建国-本草知味科技）。
- **真实值**：`organizations` 表仅 9 行，均为内部/测试组织（如"Default""RMFOOD研发中心""XXX创新技术中心"等），**无一**为所宣称的同仁堂、云南白药、华润三九、广东中医药大学等。无任何合作伙伴关系、授权协议、评价或评分数据表。
- **判定**：**虚构 / 未授权背书（最高法律风险）**。以真实、知名机构名义宣传"合作机构"，无任何授权与事实依据，违反《反不正当竞争法》第 8 条虚假宣传；冒用机构名称还可能构成名称权/名誉权侵权。5 位评价的量化承诺（3 篇 SCI、省 80 万、+35%、94%）均无可核验来源。
- **证据**：DB `organizations` 9 行（内部/测试名）；无 `partners`、`testimonials`、`reviews` 表。
- **修正建议**：**删除全部 8 家真实机构名义**，改为"某中医药大学""某省级药检院""某保健食品企业"等匿名/示例表述（`testimonials.ts` 已采用此类匿名写法，可参考）；删除或弱化量化承诺，改述为"用户反馈""示例案例"。确需展示真实机构时，须先取得书面授权并提供合作协议作为证据。

### 18. launchCountdown（限量 500 / 已开放 327）

- **页面值**：`launchCountdown.ts:15` 锚点 `2026-11-01T00:00:00+08:00`；`:30` `限量 500 个优先体验名额 · 已开放 327 个 · 上线后自动失效`。
- **真实值**：`pre_register_requests` = 13 条（approved 8 / rejected 4 / pending 1）。锚点在审计时刻（2026-11-01 21:00 +08:00）**已过去 21 小时**。
- **判定**：**虚构；锚点已过期**。"已开放 327"与真实 8 条已批准完全不符；"限量 500"无配额配置依据；锚点已过，倒计时"正式版即将上线"失效。
- **证据**：DB `pre_register_requests` 13 条（8/4/1）；`launchCountdown.ts:15`（锚点已过）。
- **修正建议**：更新锚点至未来日期或移除倒计时；名额改为真实值（**已批准 8 / 申请 13**），或删除具体名额改为"优先体验名额有限"。

### 19. useCases 各场景指标

- **页面值**：`useCases.ts:84-88`（药材库 29,361 味 / 配伍规则 1,240 条 / 日均方案 860 组）；`:103-107`（活性肽库 5,200+ / 预测准确率 94.2% / 优化迭代 3-5 轮）；`:122-126`（GLP 报告 100% 覆盖 / 审计追溯全量留痕 / 协作团队 50+ 机构）。
- **真实值**：29,361→612；1,240→28（禁忌对）；860 组→`formula_generation_history`=0、`formulas`=12；94.2%→约 77%；3-5 轮→无迭代统计数据；100% 覆盖/全量留痕→产品能力声明，无验证数据；50+ 机构→`organizations`=9。
- **判定**：**多数虚构 / 部分无法验证**。29,361、1,240、860、94.2%、50+ 均失实；"3-5 轮""100% 覆盖""全量留痕"为能力性表述，无数据支撑（无法验证）。
- **证据**：DB COUNT `formula_generation_history`=0、`formulas`=12、`organizations`=9、`tcm_herbs`=612、`bioactive_peptides`=7,660。
- **修正建议**：按第 1/8/11/10 条分别修正；"日均方案 860 组"改述为"累计生成 12 个配方方案"或删除；"50+ 机构"改"9 家机构"；"3-5 轮/100%/全量"标注为"产品能力（示例）"。

### 20. 数据源 status 字段

- **页面值**：`dataSources.ts:16` `status: 'online' | 'syncing' | 'update'`。实际值：TCMSP online、DFBP online、Neo4j online、卫健委 syncing、GB update、国际 online。
- **真实值**：`data_source_health` 表 = **0 行**（无任何数据源健康/同步记录）。状态为前端静态硬编码，未对接真实监控。
- **判定**：**无法验证（静态硬编码）**。无真实健康/同步状态可对照，"online/syncing/update"为写死值。
- **证据**：DB `SELECT count(*) FROM data_source_health` = 0；`dataSources.ts` 各 `status` 字段硬编码。
- **修正建议**：删除 status 或改为"数据同步状态以实际监测为准"；待 `data_source_health` 有数据后回填真实状态。

---

## 四、数据修正建议汇总

> 原则：凡无法核实的数字，一律改为可验证表述（真实 DB/常量值），或标注为"实验室内部数据 / 示例数据"，或直接删除。严禁以未证实数值对外宣传。

| # | 主张 | 当前页面值 | 建议准确表述（真实值） | 处理方式 |
|:--|:--|:--|:--|:--|
| 1 | TCMSP 药材数 | 29,361 味 | **612 味中药材；13,728 化学成分；3,339 靶点** | 替换（数量级修正） |
| 2 | TCMSP 迁移版本 | 16 个版本 | **81 个迁移脚本（head 20261028_030000）** | 替换 |
| 3 | DFBP 活性肽 | 5,200+ | **7,660+ 活性肽结构** | 上修（可选） |
| 4 | 知识图谱 | 128K 节点 | **约 14.7K 节点 / 240K 关联边** | 替换（-8.7 倍） |
| 5 | 卫健委目录 | 130+ 条目 | **106 种法定药食同源物质** | 替换 |
| 6 | 食品安全国标 | 380+ 条款 | **1,724 项食品安全国标（逐条）**，或"8 项核心标准"并注明口径 | 替换并注明口径 |
| 7 | 国际法规源 | 50+ | **FDA GRAS / EFSA / JECFA（开发中）**，删除 50+ | 替换并删除数字 |
| 8 | 配伍规则 | 1,240 条 | **28 对配伍禁忌（十八反 17 + 十九畏 11）；内置约束 83 条** | 替换 |
| 9 | 安全阈值 | 61 类 | 61 类（保持不变） | 无需修改 |
| 10 | 社会证明 | 200+/12,000+/3,800+/72h | **9 家机构 / 102 用户 / 41 次调用 / 12 个配方** | 替换（标注示例） |
| 11 | 预测准确率 | 94.2% | **约 77%（balanced_accuracy，5 折验证）** | 替换（禁用缓存命中率） |
| 12 | 协同权重 | 30/20/20/15/15 | **25/20/15/25/15**（与 SyngineConfig 一致） | 修正权重 |
| 13 | 性能指标 | 45ms–5500ms | 标注"**实验室内部压测示例**"或实测后回填 | 标注/删除 |
| 14 | 定价 | ¥299/¥2,899/联系销售 | **专业版 ¥199/月、¥1,999/年；企业版 ¥19,990/年起** | 替换（-45%） |
| 15 | SEO 评分 | 4.9 / 200 | **删除 aggregateRating**（无评分体系） | 删除 |
| 16 | 信任标识 | 等保三级/ISO27001/SOC2/PIPL/ICP | **改为"按等保三级/ISO 27001/SOC 2/PIPL 要求设计与治理"**；ICP 删除或填真实号 | 弱化/删除 |
| 17 | 合作机构/评价 | 8 机构 + 量化承诺 | **匿名化（"某中医药大学"等）**；删除量化承诺；删除未授权机构名 | 删除/匿名化（法律） |
| 18 | 倒计时 | 500/327；2026-11-01 | **13 申请（8 已批准）**；更新锚点或移除 | 替换/移除 |
| 19 | 场景指标 | 29,361/1,240/860/94.2%/50+ | 按 1/8/11/10 条真实值替换；"3-5 轮/100%/全量"标注示例 | 替换/标注 |
| 20 | 数据源 status | online/syncing/update | **删除或改为"以实际监测为准"** | 删除/弱化 |

---

## 五、审计结论与风险提示

### 总体判定
- **准确**：安全阈值 61 类；算法 7 引擎；协同 5 机制；DFBP 5,200+（保守）。
- **夸大/口径不当**：卫健委 130+；知识图谱 128K；预测准确率 94.2%；协同权重；专业版定价；国标 380+（口径）。
- **虚构/严重失实**：TCMSP 29,361 味；配伍规则 1,240 条；社会证明 200+/12,000+/3,800+/72h；SEO 4.9/200；倒计时 500/327；合作机构与用户评价；useCases 多项指标。
- **无法验证**：国际法规源 50+；性能 P50/P95/P99/SLA；数据源 status；信任标识认证（疑似虚构）。

### 最高优先级风险（建议立即处理）
1. **未授权背书（法律）**：socialProof.ts 以同仁堂、云南白药、华润三九、广东中医药大学等真实机构名义宣传合作，无授权依据。
2. **冒名量化承诺（法律）**：评价中的"3 篇 SCI""省 80 万""依从性 +35%""94% 准确率"无来源。
3. **虚构认证与备案（合规）**：等保三级/SOC 2 Type II 无证书；ICP 备案号 `闽ICP备2025001号-1` 与含 `XXX` 占位符的公网安备号未核实。
4. **结构化数据失实（SEO 信誉）**：`aggregateRating 4.9/200` 无评分体系支撑，可能被搜索引擎判定为虚假评价标记。
5. **误导性数字**：29,361 味（实际 612）、128K 节点（实际 14.7K）、1,240 条（实际 28 对）、94.2%（实际 77%）、¥299/¥2,899（实际 ¥199/¥1,999）——均属实质性失实，存在《广告法》/《反不正当竞争法》虚假宣传风险。

---

*本报告为只读审计输出，未修改任何源码；唯一写入文件为本报告 `docs/landing-upgrade/data-audit-report.md`。所有数据库计数、常量计数均于审计时独立查询复核。*
