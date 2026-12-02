# RMFOODFP 适配 MCP 服务器选型清单

> 调研日期：2026-11-09 ｜ 调研人：mcp-research（MCP 生态研究员）
> 硬约束：RMFOODFP MCP 模块**仅支持 stdio / sse / plain-http**，**不支持 streamable-http**。
> 因此传输形态直接决定"能否直接接入"。标注：✅=可直接接（stdio/sse/http）；⚠️=需改造才能接（仅 streamable-http）。

## 核实方法与诚实声明
- **搜索基础设施**：web_search / read_page 因 firecrawl 免费额度耗尽（429）全程不可用；web_fetch 因多 provider 冲突不可用。
- **实际核实通道**：GitHub REST API（仓库/README）、raw.githubusercontent.com（README 全文）、npm registry（package.json / bin / 依赖）、PyPI JSON API。
- **核实等级标注**：
  - 🟢 **已核实**：README/registry 原文确认了传输形态、运行命令、API key 要求。
  - 🟡 **部分核实**：仓库存在且描述/README 已读，但某细节（如确切数据版本）未逐项确认。
  - 🔴 **推测未验证**：仅由搜索结果描述推断，未打开仓库核实。

---

## 一、快速对比表（按接入价值排序）

| # | 名称 | 方向 | 传输形态 | 运行方式 | API Key | 对 RMFOODFP 价值 | 接入 |
|---|------|------|----------|----------|---------|------------------|------|
| 1 | cn-food-mcp | 营养(中国) | 🟢 stdio | `npx -y cn-food-mcp` | 无 | **高** | ✅ |
| 2 | @pipeworx/mcp-symmap | 中医药(网络药理) | 🟢 stdio 桥接 | `npx -y @pipeworx/mcp-symmap` | 免费额度后需 | **高** | ✅ |
| 3 | @pipeworx/mcp-herb-tcm | 中医药(网络药理) | 🟢 stdio 桥接 | `npx -y @pipeworx/mcp-herb-tcm` | 免费额度后需 | **高** | ✅ |
| 4 | @cyanheads/pubmed-mcp-server | 文献(PubMed) | 🟢 stdio / ⚠️streamable-http | `npx -y @cyanheads/pubmed-mcp-server` | 可选(NCBI) | **高** | ✅(用stdio) |
| 5 | @cyanheads/usda-mcp-server | 营养(USDA) | 🟢 stdio / ⚠️streamable-http | `npx -y @cyanheads/usda-mcp-server` | **必需**(USDA FDC) | 中高 | ✅(用stdio) |
| 6 | paper-search-mcp | 文献(多库) | 🟢 stdio/sse / ⚠️streamable-http | `uvx paper-search-mcp` | 可选 | 中高 | ✅(stdio/sse) |
| 7 | 官方 Fetch / Filesystem / Memory | 通用 | 🟢 stdio | `npx` | 无 | 中 | ✅ |
| 8 | mcp-alchemy / dbhub | 通用(DB) | 🟢 stdio | `uvx` | 视DB | 中 | ✅ |
| 9 | biomcp | 生物医学(多源) | 🟢 stdio / ⚠️streamable-http | `pip install biomcp-cli`→`biomcp serve` | 可选(多源) | 中 | ✅(stdio) |
| 10 | mcp-simple-pubmed | 文献(PubMed) | 🟡 stdio | `uvx mcp-simple-pubmed` | 无 | 中 | ✅ |
| 11 | Augmented-Nature-UniProt / plant-genomics-mcp | 蛋白/通路 | 🟡 stdio+⚠️ | 需逐仓核实 | 视源 | 中低 | 部分✅ |
| 12 | mcp-opennutrition | 营养(全球) | 🔴 仅 streamable-http | `docker run … -p 9113:3000` | 无 | 高(数据) | ⚠️需改造 |

---

## 二、中医药 / 网络药理学类（最高优先级）

### 1. @pipeworx/mcp-symmap 🟢已核实 ✅直接接
- **仓库**：https://github.com/pipeworx-io/mcp-symmap
- **能力**：对接 **SymMap v2**（北京中医药大学 symmap.org）中医药关联图：698 味中药 ↔ ~26k 成分 ↔ ~21k 蛋白靶点 ↔ 中医症状/证候 ↔ 现代医学症状 ↔ ~14k 疾病。**这正是 RMFOODFP 网络药理学（TCMSP 同类）的核心数据。**
- **传输**：本地 **stdio 桥接**（`npx -y @pipeworx/mcp-symmap`），转发到官方网关 `https://gateway.pipeworx.io/symmap/mcp`（plain https，也可直接当 http MCP 接）。
- **风险/权威性**：⚠️ 数据源自学术库（北中医 SymMap），权威性较好；但**这是非官方第三方代理**（README 自述 "independent, unofficial integration"），免费额度 200 次/天，超出需 `PIPEWORX_API_KEY`。README 明确强调 SymMap 记录的是"关联而非疗效"，每个关系带 `evidence_tier`（traditional_use/human_clinical/laboratory/computational_prediction）——**这点反而利于合规**，可避免把统计预测当疗效断言。上游 symmap.org 仅 plain HTTP，稳定性依赖第三方。

### 2. @pipeworx/mcp-herb-tcm 🟢已核实 ✅直接接
- **仓库**：https://github.com/pipeworx-io/mcp-herb-tcm
- **能力**：对接 **HERB 2.0**（herb.ac.cn）中医药知识库：中药/成分/基因靶点/疾病/**PubMed 收录论文**/GEO 转录组实验，逐关系带 `evidence_tier`。
- **传输**：本地 **stdio 桥接**（`npx -y @pipeworx/mcp-herb-tcm`），转发 `https://gateway.pipeworx.io/herb-tcm/mcp`；上游 herb.ac.cn 为 plain HTTP、中国托管（延迟 200ms–1.5s）。
- **风险/权威性**：同上——非官方代理、额度限制、依赖第三方网关与国内站点可用性。但"中药成分→靶点→疾病→文献"链路对配方机理阐释（方解与机理）价值极高。

> ⚠️ **未找到 TCMSP 官方 MCP**。GitHub/npm 检索 "tcmsp mcp" 无专门服务器。SymMap/HERB 是当前最接近 TCMSP 网络药理学的可用 MCP。

### 3. @pipeworx/mcp-tcm-products 🟢部分核实 ✅直接接
- **仓库**：https://github.com/pipeworx-io/mcp-tcm-products
- **能力**：新加坡 HSA 已注册中成药列表（~12,000 产品，源自 data.gov.sg），可按汉字/拼音/英文名检索。
- **价值**：**中低**——对合规参考（已上市中成药配方对照）有一定价值，但非中国大陆 GB 体系，且与核心配方设计链路关联较弱。stdio 桥接，同 Pipeworx 额度限制。

---

## 三、营养 / 食品成分类

### 4. cn-food-mcp 🟢已核实 ✅直接接（**营养类首选**）
- **仓库**：https://github.com/ruffood/cn-food-mcp
- **能力**：**中国食物营养成分**，~1725 种食物 × 25 项营养素/100g。工具：`search_food`（如"豆腐"）、`get_nutrition`、`compare_foods`（2–5 种对比）、`filter_by_nutrient`（按营养素区间筛选/排序）、`list_nutrients`。字段全中文+英文双语、带单位（能量/蛋白/脂肪/碳水/维生素A/B1/B2/C/E/烟酸/钾钠钙镁铁锰锌铜磷硒/胡萝卜素等）。
- **传输**：🟢 **stdio**，`npx -y cn-food-mcp`，**无需 API key**，MIT。
- **价值**：**高**。最贴合"营养成分计算"业务——食物名中文、含硒/锌/钠等微量元素（药食同源矿物质核算必需），可直接喂给配方的营养成分/氮折算环节。
- **权威性**：🟡 数据规模（~1725 食物）与中国食物成分表（CFCT）量级一致，**但 README 未标注确切数据来源版本**（推测取自中国食物成分表，未逐项核实）——**上线前需人工核对数据出处与版本**，避免营养数值偏差。

### 5. @cyanheads/usda-mcp-server 🟢已核实 ✅直接接（用 stdio）
- **仓库**：https://github.com/cyanheads/usda-mcp-server ｜ npm: `@cyanheads/usda-mcp-server`
- **能力**：USDA **FoodData Central** 全库检索、营养素对比、批量查询（5 工具）。
- **传输**：🟢 **stdio**（`npx -y @cyanheads/usda-mcp-server`）/ ⚠️ streamable-http；也有公共托管 `https://usda.caseyjhand.com/mcp`（http）。
- **API Key**：**必需** `USDA_FDC_API_KEY`（api.data.gov 免费申请）；静态营养参考无需 key。
- **价值**：**中高**。国际权威（USDA）食物成分，适合国际化食材/进口食材营养核算，与中国食物成分表互补。维护活跃（cyanheads 系列）。
- **权威性**：🟢 USDA 官方数据，权威性高。

### 6. mcp-opennutrition 🔴仅 streamable-http ⚠️需改造
- **仓库**：https://github.com/deadletterq/mcp-opennutrition（★209）
- **能力**：OpenNutrition 数据库 300,000+ 食物，聚合 USDA/CNF/FRIDA/AUSNUT 权威源，含条码查询。**数据量与权威源最全面。**
- **传输**：🔴 **仅 streamable-http**（`docker run --rm -p 9113:3000 deadletterq/mcp-opennutrition`，客户端连 `http://localhost:9113`，type `streamable-http`）。
- **价值**：数据**高**，但 **RMFOODFP 当前无法直接接**——需在平台补 streamable-http 传输支持，或前面加一层 stdio/sse 适配代理。建议列为"待平台支持后接入"。

---

## 四、生物医学 / 文献类

### 7. @cyanheads/pubmed-mcp-server 🟢已核实 ✅直接接（用 stdio）（**文献类首选**）
- **仓库**：https://github.com/cyanheads/pubmed-mcp-server ｜ npm: `@cyanheads/pubmed-mcp-server`
- **能力**：PubMed / Europe PMC / PMC 检索、抓取**全文**（PMC/EPMC/Unpaywall）、引文、MeSH 词表定位，12 工具；单次可处理 200 个 PMID；引用计数（NIH iCite）；附 `pubmed-guide` 技能。
- **传输**：🟢 **stdio**（`npx -y @cyanheads/pubmed-mcp-server`）/ ⚠️ streamable-http；公共托管 `https://pubmed.caseyjhand.com/mcp`。
- **API Key**：可选 `NCBI_API_KEY`（限流 3→10 req/s）；`UNPAYWALL_EMAIL` 用于全文。
- **价值**：**高**。直接对接"PubMed 文献"业务，为配方机理提供文献支撑（循证），是最成熟的 PubMed MCP 之一。
- **权威性**：🟢 NCBI 官方数据，权威。注意：文献≠临床建议，平台仍须标注证据等级。

### 8. paper-search-mcp 🟢已核实 ✅直接接（stdio/sse）
- **仓库**：https://github.com/openags/paper-search-mcp（★3034）
- **能力**：跨 arXiv/PubMed/bioRxiv/OpenAlex/Europe PMC/CrossRef 等多源检索+下载学术论文。
- **传输**：🟢 **stdio（默认）/ sse** / ⚠️ streamable-http。运行 `uvx paper-search-mcp`（PyPI，MIT）。**sse 形态 RMFOODFP 可直接接。**
- **API Key**：多源免 key 可用；可选增强（Unpaywall 需 email、Semantic Scholar/OpenAlex/CORE 可选 key）。
- **价值**：**中高**。文献覆盖比单 PubMed 更广（含预印本），跨源去重利于综述式机理调研。
- **权威性**：🟢 聚合权威学术库；预印本未经同行评审需标注。

### 9. biomcp 🟡部分核实 ✅直接接（用 stdio）
- **仓库**：https://github.com/genomoncology/biomcp（★675）｜ PyPI: `biomcp-cli`
- **能力**：单一 CLI 覆盖 **72 个生物医学源**（PubMed、ClinVar、ClinicalTrials.gov、OncoKB、PubTator3 等），统一命令语法。
- **传输**：🟢 **stdio**（`biomcp serve`）/ ⚠️ streamable-http（`biomcp serve-http`）。安装 `pip install biomcp-cli`。
- **API Key**：各源可选（NCBI/OpenFDA/DisGeNET/Semantic Scholar 等）。
- **价值**：**中**。偏基因组/变异/临床试验（肿瘤方向），对药食同源食疗的核心链路相关度不如 SymMap/HERB，但文献+疾病基因关联可辅助机理。体积较重。

### 10. mcp-simple-pubmed 🟡部分核实 ✅直接接
- **仓库**：https://github.com/andybrandt/mcp-simple-pubmed ｜ PyPI: `mcp-simple-pubmed` v0.1.16
- **能力**：通过 Entrez API 检索 PubMed 文章（轻量）。
- **传输**：🟡 **stdio**（PyPI，推测 `uvx mcp-simple-pubmed`），**无需 key**。
- **价值**：**中**（备选）。比 cyanheads 版轻量但功能少；若只需基础 PubMed 检索可用它，否则优先 #7。

### 11. UniProt / 植物基因组类 🟡部分核实
- **仓库**：https://github.com/Augmented-Nature/Augmented-Nature-UniProt-MCP-Server（★21）、https://github.com/musharna/plant-genomics-mcp（★8，含 KEGG/STRING/UniProt 等 23 后端）
- **价值**：**中低**。UniProt 蛋白/KEGG/STRING 通路对"成分→靶点→通路"机理阐释有辅助，但偏基础科研、口径重，食疗配方非必需。**plant-genomics-mcp 为 stdio+streamable-http（部分✅）；两者均需逐仓核实运行细节。**

---

## 五、通用能力类（增强 AI 员工通用性）

### 12. 官方参考服务器 🟢已核实 ✅直接接
- **仓库**：https://github.com/modelcontextprotocol/servers
- **能力**：
  - **Fetch**（`src/fetch`）：网页抓取转 LLM 友好格式——可用于抓取 GB 标准页、食材百科、文献页。
  - **Filesystem**（`src/filesystem`）：受控文件读写——可让 AI 员工读写平台配方文件/导出。
  - **Memory**（`src/memory`）：知识图谱持久记忆——可存"用户体质/禁忌/历史配方"上下文。
- **传输**：🟢 全部 **stdio**，`npx` 启动，**无 key**。官方维护（注意官方仓库已转向"参考实现"，生产用需自行评估安全）。
- **价值**：**中**。Fetch 对"实时抓取权威来源"很实用；Filesystem/Memory 视平台架构按需。

### 13. mcp-alchemy 🟢已核实 ✅直接接
- **仓库**：https://github.com/runekaagaard/mcp-alchemy（★422）
- **能力**：让 LLM 查询关系型数据库（SQLite/Postgres/MySQL/Oracle/MSSQL 等），带 schema 知识。
- **传输**：🟢 **stdio**（`uvx`，PyPI）。
- **价值**：**中**。若平台希望 AI 员工直接查询自身业务库（配方/成分/用户档案）可用；**但需严控只读权限，避免越权**。

### 14. dbhub / executeautomation-mcp-database-server 🟡部分核实 ✅直接接
- **仓库**：https://github.com/bytebase/dbhub（★3814）、executeautomation/mcp-database-server（★390）
- **能力**：多数据库 MCP（Postgres/MySQL/SQLite/SQL Server 等）。
- **传输**：🟡 stdio（推测，未逐项确认命令）。
- **价值**：**中**。同 #13，按平台 DB 栈择一。dbhub 主打"token 节俭"。

### 15. 网页抓取增强（fetcher-mcp / master-fetch / free-search-mcp）🟡部分核实
- **仓库**：jae-jae/fetcher-mcp（★1088，Playwright 无头）、dondai1234/master-fetch（★901，Cloudflare 绕过）、sweetcornna/free-search-mcp（★177，免 key 多引擎搜索+抓取）
- **传输**：🟡 多为 stdio（未逐项确认），free-search-mcp 自述 stdio。
- **价值**：**中**。官方 Fetch 够用时不必引入；若需 JS 渲染页或免 key 搜索可考虑。master-fetch 免 key、自托管。

---

## 六、推荐首批接入 Top 5（及理由）

> 排序原则：优先"可直接接（stdio/sse/http）+ 数据权威 + 直击核心业务（中医药网络药理 / 中国营养 / PubMed 文献）"。

| 排序 | MCP | 理由 |
|------|-----|------|
| **1** | **@pipeworx/mcp-symmap** | 唯一直击 RMFOODFP **网络药理学核心**（TCMSP 同类）的可用 MCP：中药↔成分↔靶点↔证候↔疾病全链路，且自带 `evidence_tier` 利于合规（防把预测当疗效）。stdio 桥接直接接。**风险**：非官方代理+额度，需评估稳定性。 |
| **2** | **cn-food-mcp** | **中国食物成分**中文双语、25 营养素（含硒锌钠等微量元素）、免 key、stdio 一条 `npx` 即接，最贴合"营养成分计算/矿物质核算"。**待办**：上线前人工核对数据源版本。 |
| **3** | **@cyanheads/pubmed-mcp-server** | 文献类最成熟：PubMed/Europe PMC 检索+**全文**+MeSH，直接支撑"方解与机理"循证。stdio 直接接，维护活跃，NCBI 官方数据。 |
| **4** | **@pipeworx/mcp-herb-tcm** | 与 SymMap 互补（HERB 2.0 含 PubMed 文献+GEO 转录组），强化"成分→靶点→疾病→文献"机理链路。同属 Pipeworx 代理，风险同 #1。 |
| **5** | **@cyanheads/usda-mcp-server** | USDA 官方权威营养库，与中国食物成分表互补（国际/进口食材）。stdio 直接接，**需免费申请 USDA FDC key**。 |

**接入顺序建议**：先 #2（cn-food，最简单、零依赖、零风险、直接增强营养计算）→ #3（PubMed，成熟稳定）→ #1/#4（SymMap/HERB，价值最高但依赖第三方网关，建议先小流量验证稳定性与数据质量）→ #5（USDA，需 key）。

**通用类**（Fetch/Filesystem/Memory/alchemy）作为第二批，按平台架构需要接入，**数据库类务必只读+最小权限**。

---

## 七、需平台侧注意的合规与风险
1. **中医药疗效断言红线**：SymMap/HERB 返回的均为"关联/预测"，`evidence_tier=computational_prediction` 绝不可作为疗效依据展示给用户。平台须沿用现有"证据分级+不替代医师"合规设施（参见配方生成模块审计结论：兜底/无据断言是 P0 红线）。
2. **营养数据源版本**：cn-food-mcp 数据出处版本未标注，接入后须与《中国食物成分表》现行版核对，避免营养计算系统性偏差。
3. **第三方代理依赖**：Pipeworx 三件套为非官方代理，免费额度 200/天，生产用需评估其可用性、限流与数据篡改风险（必要时联系 pipeworx 取 key 或自建直连 SymMap/HERB API 的官方适配器）。
4. **streamable-http 缺口**：mcp-opennutrition（300k 全球食物，数据最优）因仅支持 streamable-http 暂不可接。若业务需要，可评估为 MCP 模块补 streamable-http 传输支持（属平台功能增强，非本次范围）。

---

## 附：未验证/待补充
- 🔴 TCMSP 官方 MCP：**未找到**（"tcmsp mcp" GitHub/npm 均无专门服务器）。SymMap/HERB 为最接近替代。
- 🟡 穴位/经络/中医体质/舌诊脉诊类 MCP：GitHub "acupuncture mcp" 仅 1 个俄语针灸数据集（ilyas-dota/acupuncture-dataset，★0，🔴未打开核实），"tongue/pulse/syndrome mcp" 检索 0 结果。**当前无成熟可用的中医四诊/体质 MCP**。
- 🟡 Augmented-Nature-UniProt / plant-genomics-mcp / dbhub / 网页抓取类：仓库存在但未逐项核实运行命令与传输细节，接入前需打开 README 确认。

---

## 附录 A：cn-food-mcp 本地实测（2026-11-11，Windows 环境）

> 目的：为"营养查询 MCP"这条最高价值缺口定路径。实测环境：node v22.22.0 / npm 10.9.4 / npx 10.9.4。

### A.1 形态（🟢已核实，读 tarball + npm registry 原文）
- **纯 Node ESM stdio MCP 服务器**。npm 包名 `cn-food-mcp` v1.0.0，bin=`dist/index.js`。
- **零外部 API、零 API key**：仅依赖 `@modelcontextprotocol/sdk` + `zod`。营养数据**内嵌打包**在 `dist/data/foods.json`（659.9 KB）。
- 数据：**1725 条食物 × 25 营养素/100g**，id 1–1725，无缺失 energy/protein。

### A.2 工具清单（🟢读 dist/index.js 源码确认，共 5 个）
| 工具 | 入参 | 能力 |
|------|------|------|
| `list_nutrients` | 无 | 列 25 个营养素字段（中英文名+单位） |
| `search_food` | `query` | 按名搜索（子串匹配，≤20 条），返回 id/名/能量/蛋白/脂肪/碳水摘要 |
| `get_nutrition` | `food_id` | 单食物完整 25 项营养（每 100g） |
| `compare_foods` | `food_ids[2-5]` | 2–5 种食物营养对比 |
| `filter_by_nutrient` | `nutrient`,`min/max`,`limit≤50`,`sort` | 按营养素区间筛选+排序（如高蛋白/低脂/高硒） |

### A.3 可达性实测（🟢实测通过，两条部署路径都通）
- **路径① npx**：`Get-Content rpc.jsonl | npx -y cn-food-mcp` 真实拉起 → MCP stdio 握手成功（serverInfo `cn-food-mcp 1.0.0`）→ `tools/list` 返回全 5 工具 → `get_nutrition(579)` 返回"鸡蛋(白皮)"完整 25 项。✅
- **路径② npm 安装后 node 直跑**：`npm install cn-food-mcp`（0 漏洞）→ `node .../dist/index.js`，UTF-8 驱动下 `search_food("鸡蛋")`=11 条、`search_food("豆腐")`=20 条、`filter_by_nutrient(高硒)`=鬼芋粉 350μg 等均正确返回中文。✅
- ⚠️ 测试坑：用 PowerShell 管道喂中文 query 时，PS 默认按 GBK 解码 UTF-8 文件，导致 query 字符串损坏、`search_food` 误返 count:0。**这是测试管道编码假象，非包 bug**——用 node 子进程以 UTF-8 直连即正常。真实 MCP 客户端走 stdio UTF-8 不受影响。

### A.4 数据来源与权威性（🟡部分核实，关键缺口）
- 字段布局（energy/protein/carbohydrate/fat/water/fiber/ash/vitA/carotene/retinol_equivalent/B1/B2/niacin/C/E/K/Na/Ca/Mg/Fe/Mn/Zn/Cu/P/Se）**精确匹配中国食物成分表（CFCT）标准列**；食物名（艾窝窝、鹌鹑蛋(熟)、螯虾…）为典型 CFCT 条目 → **几乎可断定源自中国食物成分表（推测第 6 版标准版，~1725 项量级）**。
- ⚠️ **但包内 foods.json 无任何 source/version 字段，README 也未声明确切数据版本** → 营养数值无法逐项溯源到具体 CFCT 版次。**上线用于营养计算前，需人工与现行版《中国食物成分表》核对**，或向作者确认数据出处。

### A.5 药食同源食材覆盖度（🟢实测，对平台最关键）
对 44 个药食两用目录常见食材做匹配：
- **精确/前缀命中 21 项**（均为"强食物属性"药食两用食材）：山药(含干)、茯苓、枸杞、莲子(干/糖水)、百合(含干/脱水)、菊花、桂圆(干/鲜)、龙眼、甘草、罗汉果、桑葚(含干)、黑芝麻、核桃(干/鲜)、蜂蜜、大葱、大蒜(含脱水/紫皮)、薄荷、藿香、陈皮、木瓜、乌梅。✅
- **未命中 23 项**，分两类：
  - **命名鸿沟类**（食材常见但库中用别名/未收录，按平台药材名直查会漏）：薏米/薏苡仁、红枣/大枣、生姜、山楂(仅"大山楂/山楂晶/山楂精"近似，无普通山楂)、芡实(仅"芡实米")、佛手(仅"佛手瓜/疙瘩"，非药用佛手)。→ **需一层"药食名称↔食物名"别名映射才能对齐**。
  - **偏药材类**（食物成分表本就不收，属 TCMSP/HERB 成分库范畴）：当归、黄芪、党参、金银花、葛根、决明子、荷叶、芦根、白茅根、淡竹叶、紫苏、薤白、香橼、橘红。

### A.6 营养数据可查 vs 查不到（诚实边界）
- **可查（25 项/100g）**：能量、蛋白、碳水、脂肪、水分、纤维、灰分、VA、胡萝卜素、视黄醇当量、B1、B2、烟酸、VC、VE、K、Na、Ca、Mg、Fe、Mn、Zn、Cu、P、Se。→ 覆盖平台"营养成分/矿物质核算"（含氮折算所需的蛋白、药食同源矿物质如硒锌钠钙铁）。
- **查不到**：糖(sugar)、胆固醇、膳食纤维细分、氨基酸组成、脂肪酸构成、升糖指数、嘌呤；**以及所有"活性/功效成分"**（黄酮、多糖、三萜、生物碱等）——这些不在食物成分表范畴，须靠 TCMSP/HERB/SymMap 类成分库。**不要用 cn-food-mcp 填活性成分坑。**

### A.7 接入建议（接线命令）
RMFOODFP settings 面板加一条 stdio 服务器即可（stdio 已修通）：
- **最省事**：`transport=stdio`，`command=npx`，`args=["-y","cn-food-mcp"]`（无需预装，npx 自动拉包）。
- **更可控**：`npm install cn-food-mcp` 装入项目，`command=node`，`args=["<项目>/node_modules/cn-food-mcp/dist/index.js"]`（锁版本、离线可跑）。
- 数据最可信路径：接入后**先做 A.4 数据版本核对 + A.5 药食名称别名映射**，再对外提供营养查询。

### A.8 备选营养 MCP 对比
| MCP | 传输 | 覆盖 | 权威性 | key | RMFOODFP 可接? |
|-----|------|------|--------|-----|----------------|
| **cn-food-mcp** | 🟢stdio | 中国食物 1725×25 | 🟡源CFCT但无版本标注 | 无 | ✅直接接（首选） |
| @cyanheads/usda-mcp-server | 🟢stdio | USDA FDC 全库 | 🟢USDA官方 | 需免费key | ✅直接接（国际食材补充） |
| mcp-opennutrition | 🔴仅streamable-http | 30万全球食物 | 🟢聚合USDA/CNF/FRIDA/AUSNUT | 无 | ⚠️需改造 |
| ciqual-mcp / tabedata-mcp / fooddb-jp | 🟢stdio | 法/日/日 食物成分 | 🟢各国官方 | 无 | ✅但非中国体系，价值低 |
