# 食源活性多肽详情页 · 信息架构与去重规范 v1

> 适用：`/peptide-dictionary/:code`（LP-01～LP-24 共 24 条）详情页。
> 依据：`frontend/src/knowledge/peptide-catalog.json` 实测（2026-12-17，SAN-V1.1），以及详情页、词典区块、Shell/FieldGroup/FieldValue 组件与 `catalog.css`。
> 本规范只决定「哪个键在哪个区块、以什么形态出现」，不改写任何数据值。
> 制定：信息架构 / 数据契约 / 前端规范 / 质量门禁四路专家并行产出，lead 按实测数字仲裁（差异见附录 B）。

---

## 1. 问题诊断

用户反馈「存在很多重合的内容」。实测后归因为三条，按影响排序：

| # | 根因 | 表现 | 证据 |
|:--|:--|:--|:--|
| R1 | **同一主题被拆到两个区块**，读者要读两遍才拼得出一张图 | 「法规与定位」（词典 compliance 4 键）与「合规与宣称」（compliance 字段组 8 键）讲同一件事；「安全性与注意事项」与「证据与合规」的过敏原各讲一遍 | 见 §5 主题 19、6、7 |
| R2 | **派生字段与源字段同时上屏** | `claimDetail` 是「可写段＋禁写段」的拼接串，与两份清单同屏；`originNote` 与摘要 24/24 同文；`evidenceRaw` 24/24 以证据档 chip 开头 | §2 实测表 |
| R3 | **15 个同级 h2，没有层级** | 12 个正文区块 + 侧栏 2 块 + 免责声明，全部 1.375rem，区块之间没有章节归属，视觉上「一长串」 | 浏览器实测 LP-06 的 h2 共 15 个；`.catalog-group__title` 与 `.catalog-dict__subtitle` 同字号 |

**结论**：R1 是内容问题（合并），R2 是取键问题（抑制派生字段），R3 是版式问题（两级标题 + 锚点目录）。三者互不替代，必须同时解决。

---

## 2. 实测证据

全部数字由 `temp_files/verify_expert_claims.py` 对公开 JSON 复算，可重跑。

| 指标 | 实测值 |
|:--|:--|
| 条目数 | 24 |
| `catalogFieldKey` 总数 | **31**（28 个 24/24 恒定 + 3 个条件键） |
| 条件键 | `processConstraintNote` 14/24、`importExportGate` 8/24、`productLine` 2/24（表格，LP-13 / LP-24） |
| `catalogItemDictionary` 点路径 | 13（`definition` `actions` `evidenceQuality` `claimNote` `claimWritable` `claimForbidden` `registration` + `compliance`×6 + `processNotes`×3） |
| `claimDetail` 与双清单的关系 | **22/24 = 可写段 + 禁写段拼接**（两段均为子串）；LP-18、LP-23 只有禁写段；无一条逐字相等（分隔符不同） |
| `claimDetail` 体积 | 12,849 字节 / 469,796 字节 = **2.7%** |
| `originNote` == `catalogItemSummary` | **24/24 逐字相同** |
| `releaseMarker` ⊂ `marker` | **19/24** |
| `evidenceRaw` 以某证据档标签开头 | **24/24**；与标签完全同文 7/24；长度 6–43 字 |
| `layerDefinition` 取值 | **6 个**（分布 11 / 6 / 3 / 2 / 1 / 1） |
| `compliance.allergen` ⊂ `allergenLabel` | 0/24（无字面包含，但两者都点明过敏原名称，属语义重复） |
| `economics` 非空 | 4/24 |
| `claimWritable` / `claimNote` | 22/24 / 2/24 |
| 词典区块覆盖 | 24/24；作用表 116 行；法规卡 6 键 ×24；工艺卡 3 键 ×24；可标清单 46 条 |

> 关键修正：`claimDetail` 不是「24/24 逐字复制」，而是拼接串（LP-06 为「可写：①…④…；禁写：①…③…」）。因此处置是**停渲染**而非「删掉重复文本」——它承载的结构信息已被两份清单完全覆盖。

---

## 3. 区块分类法

**5 个 h2 章节 + 10 个 h3 区块 + hero + 侧栏 + 页脚免责声明。** 章节承载阅读主题，区块承载具体数据键；每个键只归属一个区块。

| 章 | h2 章节（三语） | h3 区块 | 拥有键 | 形态 |
|:--|:--|:--|:--|:--|
| — | hero（h1，非章节） | 首屏定位 | `catalogItemCode` `catalogItemName` `catalogItemNameEn` `catalogItemTags` `catalogItemSummary` + 判定 chip（`layerVerdict`） | 标题 + 副标题 + chips + 2 行摘要 |
| 01 | 本篇要点 / Key points / Kernpunkte | 要点与判断 | `dictionary.definition` `dictionary.claimNote` | 长段落（lead） |
| 02 | 作用与证据 / Effects and evidence / Wirkungen und Evidenz | 主要作用与证据等级 | `dictionary.actions` | 三列表（作用｜已知内容｜阶段） |
| 02 | 同上 | 人体证据评述 | `evidenceDesign` `dictionary.evidenceQuality` | 定义列表 + 评述段落 |
| 03 | 可标边界 / Labelling boundary / Kennzeichnungsgrenze | 可写与禁写 | `chinaClaimable` `dictionary.claimWritable` `dictionary.claimForbidden` | chip + 两份清单 |
| 03 | 同上 | 注册路径 | `dictionary.registration` `registrationFeasibility` | chip + 段落 |
| 04 | 工艺与质量 / Process and quality / Verfahren und Qualität | 莱茵工艺 | `processOverview` `processConstraintNote` `confidentialityNote` `processFit` | 定义列表 |
| 04 | 同上 | 工艺与检测要点 | `dictionary.processNotes.marker` `dictionary.processNotes.mwDistribution` | 定义列表 |
| 04 | 同上 | 质量与放行 | `releaseMarker` `qualityAttributes` `releaseSpec` | 定义列表 + spec 两列表 |
| 05 | 安全与法规 / Safety and regulation / Sicherheit und Recht | 安全性与注意事项 | `dictionary.compliance.allergen` `dictionary.compliance.additives` `dictionary.processNotes.stability` | 定义列表 |
| 05 | 同上 | 法规与定位 | `chinaFoodUse` `dictionary.compliance.legality` `dictionary.compliance.naming` `targetStandard` `importExportGate` `dictionary.compliance.trade` `economics` | chip + 定义列表 |
| — | 侧栏（aside） | 关键事实 | `source` `sequence` `molecularWeight` `categoryCn` `productLine` | 定义列表 + 表格 |
| — | 侧栏（aside） | 相似条目 | 无数据键（`getRelatedCatalogItems` 现算） | 链接列表 |
| — | 页脚 | 数据来源与免责声明 | 无数据键（i18n） | 段落 |

**层级职责（硬约束）**

- `h1` 全局唯一，只出现在 hero 的条目名。
- `h2` = 章节（5 个 + 免责声明），带 01–05 序号与底部细线。
- `h3` = 区块（10 个），无分隔线。
- `h4` 及以下不使用；侧栏标题用 `h2`（`aside aria-labelledby`）。

**阅读顺序**：hero → 01 → 02（作用表 → 证据评述）→ 03（可标 → 注册）→ 04（工艺 → 检测 → 放行）→ 05（安全 → 法规）→ 免责声明。

**首屏必须看到的 5 件事**：编号与来源分类、中文名 + 英文名、证据档 chip、判定 chip、2 行摘要。可标档 chip 允许落在首屏底部或 03 章首行，二者择一（见 §11 决策 D2）。

---

## 4. 唯一归属规则

1. **单键单归属**：每个 `catalogFieldKey` 或词典点路径只归属一个区块；其他区块不得复述其值，包括改写、摘要、同义句。
2. **派生只在其归属区块内完成**：`originNote` 回落到摘要、`releaseMarker` 回落 `marker` 之类，只在该键的归属区块内做，结果不得在第二个区块再渲染。
3. **同主题分深度必须同区块**：如过敏原判定（`compliance.allergen`）与过敏原标签强制项（`allergenLabel`）若都保留，必须同块相邻；跨块即违规。本规范选择「只留判定」，见 §5 主题 6。
4. **hero 只做识别与判定**：编号、分类、名称、标签、2 行摘要、判定 chip；任何需要两句以上论证的内容下沉正文。
5. **停渲染不等于删数据**：被抑制的键仍留在 `peptide-catalog.json` 供校验与后续复用；禁止为了去重改数据文件。
6. **数据值原文保留**：区块只决定放哪里、什么形态；不得改写数值，不得合并 `【建议值】/【待核】/【待实测】` 标记，不得把「是/否/【待核】」压平成布尔。
7. **空值与条件键不占位**：`economics`（4/24）、`importExportGate`（8/24）、`productLine`（2/24）、`processConstraintNote`（14/24）、`claimNote`（2/24）、`claimWritable`（22/24）为空或缺省时整行不渲染，也不显示空标签。
8. **跨区块只允许指针式引用**：需要互指时写「见 04 工艺与质量」，不得整段搬运；同一段文本一页内只出现一次。
9. **侧栏只放导航与速览**：关键事实卡与相似条目不参与正文编号，不承载需要顺序阅读的论证；相似条目恒 5 条，只给名称与编号。
10. **三语一致**：章节与区块标题进 `pages.peptideCatalog`（`section*Title` / `dict*Title`），zh/en/de 同步；数据值仍为中文原文并标 `lang="zh-CN"`。
11. **区块键数上限 9**：超过说明该区块还在承担两个主题。当前「法规与定位」7 键已接近上限，不得再加。
12. **免责声明与工艺披露分工**：`confidentialityNote` 只在 04 章出现一次；免责声明只讲数据来源、脱敏版本与「不构成法律/注册/投资意见」，不得再写工艺披露细节。

---

## 5. 去重裁决

18 个重复主题逐条裁决。`停渲染` = 数据保留、界面不渲染；`合并` = 两键进同一区块；`保留` = 分工明确，不动。

| # | 主题 | 重复处 | 裁决 | 依据 |
|:--|:--|:--|:--|:--|
| 1 | 一句话概括 | hero 摘要 / `dictionary.definition` | **保留**（两层分工） | 实测 8-gram 重合 0.00：摘要是事实概述，definition 是判断与易错点（LP-06「它最响的那条数据不属于它」） |
| 2 | 原辞条要点 | `originNote` / `catalogItemSummary` | **停渲染** `originNote` | 24/24 逐字相同；现状靠「hero 已渲染故 conclusion 组不渲染」的隐式约定，需写成显式规则 |
| 3 | 英文名 | `fact.nameEn` / `catalogItemNameEn` | **停渲染** `nameEn` | 24/24 同值，hero 已承载（现由 `withoutKeys` 过滤，改为分类法约束） |
| 4 | 证据档位 | hero chip / `evidenceRaw` | **停渲染** `evidenceRaw` | 24/24 以 chip 文案开头，7/24 完全同文，最长 43 字；chip 已承载，正文再写一遍属重复 |
| 5 | 证据三处回答 | `actions` 阶段列 / `evidenceDesign` / `evidenceQuality` | **合并**到「人体证据评述」 | 阶段列在 02 章作用表，`evidenceDesign` 给人数与效应量，`evidenceQuality` 给判断，三者同章相邻；不合并文本，只合并区块 |
| 6 | 过敏原 | `allergenLabel` / `compliance.allergen` | **停渲染** `allergenLabel` | 无字面包含（0/24），但都点明过敏原名称；`allergenLabel` 的另三段（标签强制项、转基因、目标标准）分别由安全区块与 `targetStandard` 覆盖 |
| 7 | 可写与禁写 | `claimDetail` / `claimWritable` / `claimForbidden` | **停渲染** `claimDetail` | 22/24 是两清单的拼接，LP-18/23 只剩禁写段；零信息增量 |
| 8 | 可标档位 | `chinaClaimable` / `claimBoundary` 首段 | **停渲染** `claimBoundary` | 首段是 `chinaClaimable` 的超集，后两段分别是 `claimForbidden` 与注册建议，整体被覆盖 |
| 9 | 宣称红线 | `compliance.claimRedline` / `claimForbidden` / `claimWritable` | **停渲染** `claimRedline` | LP-06 实测：禁写条文与 `claimForbidden` 同义，「合规替代」与 `claimWritable` 的①②③逐条重合；LP-18 只有「合规替代：无」，已由 `claimNote` 承载 |
| 10 | 注册 | `dictionary.registration` / `registrationFeasibility` / `claimBoundary` 注册建议 | **合并**到「注册路径」 | `registration` 全文、`registrationFeasibility` 作 chip、`claimBoundary` 已停渲染 |
| 11 | 类别 | `categoryCn` / `materialCategory` / `chinaFoodUse` | **停渲染** `materialCategory` | 24/24 是 `categoryCn` 的子串（LP-06「普通食品原料」对「普通食品原料（大豆）」）；`chinaFoodUse` 作三值 chip 保留 |
| 12 | 能否作食品原料 | `regulatoryFeasibility` / `compliance.legality` / `chinaFoodUse` | **停渲染** `regulatoryFeasibility` | 是 `legality` 的一句话缩写；且 LP-09/16/18 三条值是同一条跨条目文本，在 LP-18 单页上会把别条结论读成本条结论 |
| 13 | 目标标准 | `targetStandard` / `allergenLabel` 尾段 | **保留** `targetStandard` | `allergenLabel` 停渲染后唯一承载 |
| 14 | 进出口 | `importExportGate` / `compliance.trade` | **合并**同区块，两级 | `importExportGate` 是一句话门槛（8/24），`trade` 是三地规则全文；同块用「门槛 / 规则」两行，不互抄 |
| 15 | 标志物 | `fact.marker` / `releaseMarker` / `processNotes.marker` | **停渲染** `fact.marker`；保留 `releaseMarker` + `processNotes.marker` | 19/24 `releaseMarker` ⊂ `marker`（LP-06「肽含量」对「肽含量（TCA 可溶氮）；分子量分布」），`releaseMarker` 更精确；`processNotes.marker` 讲「为什么选它」，是第三层，不重复 |
| 16 | 分子量 | `molecularWeight` / `processNotes.mwDistribution` / `qualityAttributes` / `releaseSpec` | **保留**四处但分工固定 | 关键事实=代表分子量；`mwDistribution`=方法；限值只在 `releaseSpec` 出现（见 §11 决策 D3） |
| 17 | 分层判定 | `layerVerdict` / `layerDefinition` / `processFit` / `economics` | **重排**：`layerVerdict`+`layerDefinition` 合为 hero 判定 chip；`processFit` 并入 04 章；`economics` 并入 05 章 | `layerDefinition` 只有 6 个取值（同档条目完全同文），本质是图例而非本条内容；`economics` 仅 4/24 非空，与法规内容混排读者分不清归属 |
| 18 | 相似条目 | 侧栏「同类条目」/ 参考页「相似的肽」 | **保留，改名「相似条目」** | 参考页按内容相似度，本页按同分类且恒 5 条；语义不同，须在标题与提示里说清，否则读者误当相似推荐 |
| 19 | **合规两区块（R1 主因）** | 「法规与定位」（`compliance.legality/naming/claimRedline/trade`）与「合规与宣称」（`materialCategory` `chinaFoodUse` `confidenceLevel` `targetStandard` `importExportGate` `chinaClaimable` `registrationFeasibility` `claimDetail`） | **合并为一章两块**：`legality`/`naming`/`targetStandard`/`trade`/`importExportGate`/`chinaFoodUse`/`economics` 进「法规与定位」；`chinaClaimable` 进「可写与禁写」；`registrationFeasibility` 进「注册路径」；`confidenceLevel` 作判定 chip；`materialCategory`/`claimDetail`/`claimRedline` 停渲染 | 两个区块回答的是同一个问题（能不能卖、能写什么），读者必须读两遍再自己拼图；合并后「法规与定位」7 键、「可写与禁写」4 键、「注册路径」2 键，均在上限内 |

**停渲染键汇总（10 个）**：`originNote` `nameEn` `evidenceRaw` `allergenLabel` `claimDetail` `claimBoundary` `materialCategory` `regulatoryFeasibility` `fact.marker` `compliance.claimRedline`。其中 `originNote` / `nameEn` 现状已由 `withoutKeys` 抑制，本轮新增 8 个；数据层一律保留。

---

## 6. 视觉规范

### 6.1 权重

| 元素 | 权重 | 实现 |
|:--|:--|:--|
| `h1` 条目名 | 重 | 2rem / 600，仅 hero |
| 侧栏事实卡 | 重 | `h2` + 边框底 |
| `h2` 章节 | 中 | 1.125rem / 600 + 序号 01–05（`tabular-nums`）+ 底部 1px `--border-subtle` |
| `h3` 区块 | 中 | 1.125rem / 600，无分隔线 |
| 表格 | 中 | 行线 `--border-subtle`，表头 0.75rem `--text-muted` |
| `dt` / 正文 / 提示 | 轻 | 0.875rem/600、0.9375rem/1.7、0.75rem `--text-muted` |

**降权三件事**：h2 缩到 1.125rem 并加序号与细线；h3 保持 1.125rem 但去掉分隔线；锚点目录常驻侧栏。这样 10 个 h3 不再与 5 个 h2 争视觉权重。

### 6.2 间距与形态

- 间距：章节 32px、区块 20px、行 10px；标题上方留白（24px）必须大于下方（10px），否则标题会读成上一块的尾巴。
- 形态选择：≥2 列且 ≥3 行用表格；标签-值一一对应用定义列表；同质短句无第二维用清单；单段 >120 字用长段落。

### 6.3 响应式（≤1024 / ≤767 / 390）

- ≤1024px：右栏置底，但**关键事实卡必须移到正文之前**（DOM 顺序或 `order`），否则要滑过 10 个区块才看到规格。
- ≤767px：定义列表改单列（`dt` 上、`dd` 下），标签不再占 168px 固定列。
- 表格：外层 `overflow-x:auto` + `min-width`，横向滚动只允许发生在 `.catalog-dict__scroll` / `.catalog-value__scroll` 内部；页面 `scrollWidth` 不得超 `clientWidth + 1`。
- 长词：区块标题与正文加 `overflow-wrap:anywhere`（德语 `Registrierungsweg`、`Kennzeichnungsgrenze` 会撑破 390px）；禁 `break-all`。
- 锚点：`scroll-margin-top: 80px` 避吸顶导航。

### 6.4 组件

- **复用**：`CatalogDetailShell`（不改）、`CatalogFieldValue`、`Badge`。
- **扩参**：`CatalogFieldGroup` 增 `id?: string`（锚点 + `aria-labelledby`）、`headingLevel?: 2 | 3`（默认 2）、`sectionId: string`（写 `data-section`）。三个参数可选，中药材页不受影响。
- **新增** `CatalogSection`：章节容器，渲染 `h2` + 序号 + 锚点，`id` 同时用于 `aria-labelledby`。
- **新增** `CatalogToc`：侧栏 `<nav><ol>`，当前区块 `aria-current="location"`，≤1024px 折叠为 `<details>`。
- **新增** `CatalogProse`：长文本统一排版，`variant?: 'lead' | 'body' | 'note'`，`lang?: string`（数据原文传 `'zh-CN'`），替代散落的 lead/body/note 类。
- 每个区块渲染时带 `data-section`（稳定英文名）与 `data-key`（`field.<group>.<key>` / `dict.<section>.<key>`），供 §9 门禁断言。

---

## 7. 文案规范

- 章节与区块标题统一**名词短语、无句号**；中文 ≤8 字，英文 ≤28 字符，德文 ≤32 字符。超限改名（现状 `Reported effects and evidence level` 35 字符、`Beschriebene Wirkungen und Evidenzstufe` 超限，需缩短）。
- 表头：名词、无标点、≤6 字（作用 / 已知内容 / 阶段；项目 / 定义 / 标注）。
- 空值统一「—」（em dash，无空格）；字段组空值整行不渲染，不得出现空 `td` 或 `N/A`。
- 数据原文不译、不改写、不改标点，恒标 `lang="zh-CN"`；en/de 界面标题不标。
- 新增 i18n 键：`tocTitle`、`sectionOverview` `sectionEvidence` `sectionClaims` `sectionProcess` `sectionSafety`，以及改名后的区块标题。三语必须同时加，`i18n-key-guard` 会校验键集同构。

---

## 8. 无障碍规范

- 层级 `h1 → h2 → h3` 不跳级；右栏整块 `<aside aria-labelledby>`，其标题为 `h2`，与主栏章节平级。
- 表格统一 `<caption class="sr-only">`，删除 `aria-label`（现状 actions 用 caption、productLine 用 aria-label，不一致）；`th scope`：列头 `col`、行头 `row`；productLine 首列现为 `td`，改 `th`。
- 数据原文恒标 `lang="zh-CN"`；hero 显示英文名时不标（现状正确）。词典区块的 `<section>` 也要标，否则读屏按界面语言读中文。
- 锚点目标加 `tabindex="-1"`，跳转后焦点落到容器。
- 现状缺口：`h3` 与字段组标题均无 `id`，TOC 无法实现。

---

## 9. 门禁设计

三层拦截，防「换皮重复」回归。

### 9.1 数据层（毫秒级）

`peptideCatalogData.test.ts` 增一例：24 条字段 + 词典两两比对，8-gram `contained` 双向取 max。**≥0.80 失败；0.60–0.80 告警进月报；<0.60 放行**。跳过 <40 字短块、纯表格单元格、i18n 固定文案与免责声明。

> 阈值说明：同主题不同深度天然会重合（如 `qualityAttributes` 与 `releaseSpec` 的限值），因此不能一刀切；0.80 以上不受理白名单，只能删块或删数据。

### 9.2 DOM 层（vitest）

新增 `detailSectionOwnership.test.tsx`：

1. **键唯一**：扫描 `[data-section][data-key]`，同一 `data-key` 出现两次即失败，提示 `重复归属 dict.claimWritable：claims / complianceFields（LP-06）`。
2. **同文唯一**：归一化（去空白与标点）后，长度 ≥40 的文本重复出现即失败，提示两块键名与文本前 60 字。
3. **清单完备**：`SECTION_OWNERSHIP` 表列出每个公开键的宿主或显式抑制（附理由），键集合多一个少一个都失败——这能防「悄悄把块搬两处」。
4. **无空块**：每个 `[data-section]` 至少 1 个非空 `[data-key]`；无空 `dt/dd`、0 行表格、`undefined|null|NaN|pages.peptideCatalog.` 残留。
5. **锚点**：`section id` 唯一、每个 `h2` 有 `id`、标题不重复。

### 9.3 浏览器层（Playwright）

- 三语：`h1`、章节标题、`dt`、表头本地化；界面无 CJK，数据值必须 `lang="zh-CN"`。
- 390px：`scrollWidth ≤ clientWidth + 1`。
- 锚点：`#section-claims` 直达且标题不被吸顶头遮挡。
- 表格：每张表有非空可访问名（`caption` 或 `aria-label`），表头非空。
- 禁词：复用 `findConfidentialHits`，扫可见文本 + `aria-label` / `title`。
- 空块：无空区块、空行、原始 i18n 键。

### 9.4 人工评审清单

1. 归属表逐键签字（宿主 / 抑制）；2. 停渲染决策复核；3. 阈值与白名单复核；4. 8-gram 报告抽样 5 对；5. 三语标题与标签；6. 390 截图；7. 表格滚动提示；8. 锚点命名；9. 数据原文未改写；10. 门禁结果贴入 PR。

---

## 10. 分阶段实施

### P1 止血（只改 UI，不动数据）— 已完成，见 §12

1. `PeptideCatalogDetailPage.tsx` 加 `HIDDEN_KEYS` 抑制 8 个键（`evidenceRaw` `allergenLabel` `claimDetail` `claimBoundary` `materialCategory` `regulatoryFeasibility` `marker` + 词典 `compliance.claimRedline`），`withoutKeys` 统一过滤。
2. 合并区块：`dictionary.compliance` 与 `compliance` 字段组并入同一章「法规与定位」；安全区块只留 `allergen`/`additives`/`stability`。
3. 章节化：新增 `CatalogSection`，把 15 个同级 h2 收成 5 章 10 块 + 侧栏 + 免责，区块标题降为 `h3`。
4. 验证：`vitest run src/pages/peptide-catalog src/knowledge` 全绿；LP-06 / LP-18 / LP-01 目检无重复句。

### P2 版式收口 — 已完成，见 §12

1. 新增 `CatalogToc` 与区块 `id`；侧栏加「本页目录」。
2. 关键事实卡在 ≤1024px 移到正文前。
3. 表格语义统一（caption / scope / 首列 th）；词典区块补 `lang`。
4. 验证：三语 + 390px 浏览器验收通过。

### P3 门禁固化 — 已完成，见 §12

1. 写 `detailSectionOwnership.test.tsx` 与 8-gram 门禁。
2. 扩 Playwright：锚点、表格可访问名、无空块。
3. 验证：故意把 `claimWritable` 渲染两处，门禁必须失败；恢复后通过。

**不做**：不改 `peptide-catalog.json`；不动生成器；不提交 git；不重建 `frontend/dist`。

---

## 11. 待确认决策

| # | 决策点 | 选项 | 建议 |
|:--|:--|:--|:--|
| D1 | 「本汇编判定」（主战场 / 第二梯队 / 供应链与复配 / 不参与竞争 / 待认定）是否留在公开页 | A 留（hero chip + 一句定义）｜B 只留 `layerVerdict` 文字、不要定义｜C 整块下移 05 章 | **A**；若涉战略口径不宜公开则 C |
| D2 | 可标档 chip（普通食品可说 / 不可说）位置 | A 首屏｜B 03 章首行 | **A**，它是「能不能说」的结论，与证据档 chip 并列最易读 |
| D3 | `qualityAttributes` 与 `releaseSpec` 的限值重复（灰分/水分/肽含量/货架期） | A 保持两处｜B `releaseSpec` 为唯一数值来源，`qualityAttributes` 只留【建议值】/【待实测】标注项 | **B**，但需解析 `项目：限值` 并加单测；先做 A 也可接受 |
| D4 | 停渲染键是否最终从公开 JSON 删除 | A 只 UI 抑制（数据保留）｜B 生成器 `PUBLIC_DROP_KEYS` 删键 | **A**；`claimDetail` 仅占 2.7% 体积，删键会改 `catalogSourceHashes` 并波及 3 个测试，收益不抵风险 |

---

## 12. 实施记录（P1 + P2 + P3 已完成）

### 12.1 改动文件

| 文件 | 改动 |
|:--|:--|
| `frontend/src/pages/peptide-catalog/PeptideCatalogDetailPage.tsx` | 重写：hero 三 chip + 5 章 10 块装配 + `HIDDEN_FIELD_KEYS`（9 个字段键） |
| `frontend/src/pages/peptide-catalog/PeptideDictionarySections.tsx` | 重写：`PeptideChapter` / `PeptideToc` / 5 个词典区块组件（只导出组件，保 HMR） |
| `frontend/src/pages/peptide-catalog/peptideDictionaryLabels.ts` | 新增：`pickFields` / `pickDictEntries` / `dictToFields` / 标签解析等纯函数 |
| `frontend/src/components/catalog/CatalogDetailShell.tsx` | 侧栏拆 `facts` / `toc` / `related` 三槽位（旧 `sidebar` 保留兼容，中药材页不受影响） |
| `frontend/src/components/catalog/CatalogFieldGroup.tsx` | 新增 `id` / `headingLevel` / `sectionId` / `keyPrefix` / `valueLang` / `bare`，`title` 变可选，行加 `data-key` |
| `frontend/src/components/catalog/CatalogFieldValue.tsx` | 表格改 `sr-only caption` 作可访问名 + 首列 `th scope="row"` |
| `frontend/src/styles/components/catalog.css` | 追加 3.2 KB：章节 / 区块 / 目录 / hero chip / 右栏三槽位 / ≤1024px 重排 |
| `frontend/src/i18n/{zh-CN,en-US,de-DE}/pages/peptideCatalog.ts` | 新增 10 键；`dictActionsTitle` / `dictClaimTitle` 按 §7 字数上限缩短 |
| `frontend/src/pages/peptide-catalog/__tests__/detailSectionOwnership.test.tsx` | 新增：§9.2 五条门禁，跑 4 个代表条目（LP-06 / LP-13 / LP-18 / LP-24） |
| `frontend/src/components/catalog/__tests__/CatalogDetailShell.test.tsx` | 新增：锁骨架两种调用方式（旧 `sidebar` / 新 `facts`+`toc`+`related`）与 DOM 顺序 |

### 12.2 与规范的两处偏离（均为实现层面的等价替换）

1. **8-gram 门禁放在 DOM 层而不是数据层**（§9.1 原写 `peptideCatalogData.test.ts`）。理由：真正要防的是「同一段文本在页面上出现两次」，数据层的键两两比对算不出渲染后的拼接文本，也覆盖不到「字段 + 词典键混排」的区块。现改为对渲染后的 10 个 `[data-section]` 文本两两算 8-gram Jaccard，阈值与告警带完全沿用 §9.1（≥0.80 失败，0.60–0.80 打 warn）。实测 4 个条目全部 <0.60，无告警。
2. **§9.2 第 3 条「`SECTION_OWNERSHIP` 完备性表」改为两道等价断言**：`EXPECTED_SECTIONS`（区块集合白名单，新增区块必须显式登记）+ 页面里的 `HIDDEN_FIELD_KEYS` 与各区块 `pickFields` 白名单（未登记的键天然不上屏）。理由：一张静态归属表会与页面白名单形成第二份真相，反而更难保持同步。

### 12.3 门禁验证

故意把 `<PeptideBlockClaims />` 渲染两次后跑 `detailSectionOwnership.test.tsx`：

```
Tests  16 failed (16)   ← 区块重复、键重复、同文复现、8-gram 超标全部命中
```

恢复后 16/16 通过。说明门禁真的会失败，而不是恒真。

### 12.4 实测结果

| 项 | 结果 |
|:--|:--|
| 主栏 `h2` | 5 个（01 本篇要点 / 02 作用与证据 / 03 可标边界 / 04 工艺与质量 / 05 安全与法规），改造前 15 个 |
| `h3` 区块 | 10 个，标题与 §3 分类法逐字一致 |
| 侧栏 `h2` | 3 个（关键事实 / 本页目录 / 相似条目） |
| `data-key` | 33 个，0 重复 |
| 页内目录 | 15 条链接（5 章 + 10 块），每个锚点命中且只命中一次 |
| 横向溢出 | 1440 / 1024 / 390 三档均 0px |
| ≤1024px 视觉顺序 | 关键事实 → 本页目录 → 正文 → 相似条目（`display:contents` + `order`，DOM 顺序不变、文本不重复） |
| 浏览器验收 | `temp_files/_verify_ia.cjs`：3 语言 × 5 条目（LP-01/06/13/18/24）全通过——5 个 h2 / 10 个 h3、无空区块、`data-key` 与 `data-section` 无重复、目录锚点唯一命中、每张表有可访问名、en/de 标题无 CJK 且数据值带 `lang="zh-CN"`、390px 无溢出且关键事实在正文前 |
| 门禁 | tsc 0 error；eslint 0 error；ui-guard 0 违规；i18n-key-guard 同步；catalog 相关 vitest 148/148 |

> 表格语义的补充：`releaseSpec` 是键值表，没有列头，因此补 `sr-only caption` + 首列 `th scope="row"`，浏览器层门禁按「有列头 **或** 有行表头」判定，而不是硬要求 `thead th`。
>
> 验证期遇到的环境问题（已恢复）：并行会话正在改 `frontend/src/pages/home/sections/research-pipeline.css`，期间 dev server 对该模块返回 500，`/peptide-dictionary/*` 一度打不开；恢复后重跑上面的浏览器验收，全部通过。

### 12.5 未做（明确超出本次范围）

- `qualityAttributes` / `releaseSpec` 的限值重复（决策 D3 选 A，保持两处，留待下一轮）。
- 「同上」脚注的 LP-01 超链接（附录 C 低优先级项）。
- 不提交 git、不重建 `frontend/dist`、不改 `peptide-catalog.json` 与生成器。

---

## 13. 第二轮：01 改为「简介」与对外口径清理

第一轮把 15 个同级 h2 收成 5 章 10 块，结构对了，但 01「本篇要点」的**内容**没对：
它渲染的是 `dict.definition`——一句编者裁决，不是介绍。以 LP-01 为例：

> 日本证据最厚的一条，在中国恰好是"一个字都不能说"的一条——它的问题不是证据不够，而是功能赛道与注册主体都不在莱茵手上。

读者读完仍不知道"乳三肽是什么"，且这句里有公司内部判断。LP-13 更直接：

> 全卷唯一"证据够、原料在、路径通"的条目，莱茵的注册资源应当绝大部分压在这一条上。

24 条 definition 全部是这种写法（判断句，不是定义句）。所以不是改标题，是**换内容源**。

### 13.1 01 简介的内容模型

| 序 | 来源 | 说明 |
|:--|:--|:--|
| 1 | `catalogItemSummary` | 导语段，辞条摘要原文。原来在 hero，现在移到简介——hero 只留标题与三个结论 chip |
| 2 | `fact.source` | 原料来源 |
| 3 | `fact.sequence` | 代表序列 / 组成 |
| 4 | `fact.molecularWeight` | 分子量 |
| 5 | `fact.categoryCn` | 中国类别 |

`dict.definition` 停渲染 24/24。`fact.productLine` 不进简介：只有 2/24 有值，且其中一条带工艺段与膜分级参数，属工艺章节。

**侧栏「关键事实」卡取消**——它的 5 个键与简介同源，留着就是同一段文本出现两次。侧栏改为纯导航：本页目录 + 相似条目。

### 13.2 注册路径整块撤下

`dict.registration` 24/24 含商业与内部信息，例如 LP-01：

> 需补试验：动物功能试验……预估周期 30–36 个月；费用量级【估算，待询价】200–350 万元。

费用量级与内部基线编号（「基线 §4 已批方向」）不属于公开辞条。该字段无法局部保留（不可改写数据），故整块撤下，`block-registration` 与目录项一并删除。

### 13.3 按条停渲染（ITEM_HIDDEN_KEYS）

全站通用停渲染键（`HIDDEN_FIELD_KEYS`）解决的是"这段信息别处已有"；本轮新增的按条清单解决的是"这一段对外不能说"。16 条命中，逐键如下：

| 条目 | 停渲染键 | 原因 |
|:--|:--|:--|
| LP-01 / 05 / 10 / 14 / 16 / 18 / 19 / 23 | `processOverview` | 含「本司定位：外购或贸易」，暴露自产/外购决策 |
| LP-02 | `compliance.legality`、`compliance.naming` | 「若莱茵以…名义销售」「若莱茵坚持差异化」，写给内部的建议 |
| LP-12 / 14 / 21 | `compliance.trade` | 「莱茵无日本特保许可」，自曝资质缺失 |
| LP-13 | `compliance.legality`、`layerDefinition`、`processNotes.mwDistribution`、`processNotes.stability`、`qualityAttributes` | 《基线》GAP-11 编号、现有牛骨产线、双柱串联、报告 R1.0 §7.2、莱茵文件目标值 |
| LP-17 | `compliance.legality`、`layerDefinition` | 产线与排产判断 |
| LP-18 | `processOverview` | 本司定位 |
| LP-20 | `processConstraintNote` | 内部工段编号 |
| LP-24 | `compliance.additives`、`compliance.legality`、`dict.claimWritable`、`layerDefinition`、`processNotes.mwDistribution`、`processNotes.stability`、`source` | 侧线占比 20–30%、「内部技术代号」写作指令、产线 |

### 13.4 明确取舍：引注保留，实质保留

`《基线》GAP-11`、`基线 §3` 这类**内部文档引注**不触发停渲染。

理由：触发词一旦包含它们，就要连带删掉 LP-13 的 `compliance.legality`（内含 GB 31645 全文要点）、`processNotes.marker`（三级标志物体系），以及 LP-18 的硬性判定「人胎盘及其制品禁止作为食品原料」——**引注是小瑕疵，删掉法规实质是大损失**。

反过来，`万元`、`侧线`、`本司`、`内部技术代号` 这类**商业条款与内部指令**一律停渲染，不设例外。

### 13.5 新增门禁

`detailSectionOwnership.test.tsx` 增加一条 24 条全量断言：渲染后的 `.catalog-detail` 文本不得命中 `INTERNAL_MARKER_RE`（本司 / 莱茵文件 / 莱茵无 / 若莱茵 / 莱茵坚持 / 报告 R1.0 / 内部技术代号 / 万元 / 侧线 / 封存 / 选题 / 产线 / 排产）。

这条门禁是 `ITEM_HIDDEN_KEYS` 的兜底：漏配一条就会被抓住并指出命中词。**开发过程实测**：首跑 5 条失败（LP-02 若莱茵、LP-13/18 《基线》、LP-17 产线、LP-24 内部技术代号），补配后 24/24 通过。

### 13.6 可写与禁写拆条

数据层把每条可写/禁写写成「①…；②…；③…」的一整串，塞进 `<li>` 就是几百字一个块。新增 `splitClaims()`：只按圈码切分、去掉末尾「；」，**不增删一个字**。单测断言「切分后按「；」拼回等于原文」。

### 13.7 结果

| 项 | 第一轮 | 第二轮 |
|:--|:--|:--|
| 章节 / 区块 | 5 / 10 | **5 / 9** |
| 01 标题 | 本篇要点 | **简介** |
| 01 内容源 | `dict.definition`（编者裁决） | **`catalogItemSummary` + 4 个身份字段** |
| 侧栏卡片 | 关键事实 + 目录 + 相似条目 | **目录 + 相似条目** |
| 注册路径 | 有 | **撤下** |
| 对外口径门禁 | 无 | **24 条全量扫内部触发词** |
| vitest（catalog 范围） | 148 | **97**（本页 25 + 门禁 40 + 其他） |

> vitest 数量下降不是覆盖率下降：`detailSectionOwnership` 从 16 条增加到 40 条（新增 24 条全量扫描），详情页用例替换了 3 条已失效的 productLine 断言。

---

## 14. 第三轮：LP-06 审查问题的分层处置

以 LP-06（大豆肽）为样本做了一轮完整审查，四路专家（信息架构 / 内容一致性 / 读者任务 / 仲裁）提出问题后，按**问题性质分层**处置，而不是一律在渲染层打补丁。

### 14.1 分层原则

| 层 | 适用 | 本轮的处置 |
|:--|:--|:--|
| 数据层 | 悬空引用、内部编号、内部批注、字段错位 | 69 处修订，逐条留痕 |
| 渲染层 | 归属错位、语义歧义、层级冗余 | 6 项改动 |
| 源文档方裁定 | 需要原始 docx 才能判断的口径冲突 | 4 项挂起，不在渲染层硬改 |

关键判断：**渲染层修不了"数据本身自相矛盾"**。例如 `releaseMarker` 写「肽含量」而 `marker` 写「VAWWMY」，两个值都在数据里、都逐字来自源文档，页面无权择一。这类只能挂起。

### 14.2 数据修订（69 处）

| 类别 | 处数 | 处理方式 | 例子 |
|:--|:--|:--|:--|
| 自引「辞条 NN」 | 24 | 删号保留引证内容 | 「依据：辞条 02 给出 BCM-7＝789.93」→「依据：原文给出 BCM-7＝789.93」 |
| 内部方法编号 M-01/M-02 | 19 | 删除编号，方法名已自明 | 「HPSEC（M-01），双柱串联」→「HPSEC，双柱串联」 |
| 内部批注「（已有）」 | 15 | 删除批注 | 「水分 ≤6%（已有）」→「水分 ≤6%」 |
| 孤立圈码「②」 | 8 | 删除（原列表缺①） | 「② 刻意富集在合规上无收益」→「刻意富集在合规上无收益」 |
| 内部文档引用「R3 卷」 | 1 | 删整子句，句子仍完整 | 「…有摄入上限参考值，复配剂量须与 R3 卷对齐」→「…有摄入上限参考值」 |
| 字段归位（LP-06） | 2 | 区间从序列槽搬到分子量槽 | sequence「混合物（约 200–5,000 Da）」+ mw「混合物」→ sequence「混合物」+ mw「混合物（约 200–5,000 Da）」 |

执行方式：先 dry-run 出计数与抽样，再落盘到候选文件，用**结构级 diff**（4822 个字符串叶子逐个比对）确认差异恰为预期，最后覆盖。修订摘要写入 `_meta.catalogCurationNote`，原始转录仍在 `temp_files/internal/peptide-catalog.full.json`，可回溯。

**没有一处新增事实**：所有"新值"都是原文本的删除、截取或搬移。

### 14.3 渲染层（6 项）

| 项 | 改动 | 理由 |
|:--|:--|:--|
| 首屏附注 | 加标签前缀「工艺判定：」 | 该值 11/24 逐字相同，是分层图例不是本条工艺链；LP-06 的「提胶」并不在其酶解—膜分级链上 |
| 03 章 | 「可标边界」→「可标与验收」，并纳入「质量与放行」 | 原 03 只剩 1 块 197 字，撤注册路径后成独苗章；可写/禁写与放行规格都是"对外承诺" |
| 页内目录 | 单块章折叠成一条 | 「简介 / 身份概览」1 对 1，两级层级不成立 |
| 披露说明 | 从键值行降为区块尾注 | 免责声明不是工艺属性；唯一例外：若该条工艺组只剩披露说明，则留在组内，避免整块消失（LP-01） |
| 05 章序 | 法规与定位 → 安全性与注意事项 | 末屏落在可执行清单（过敏原/添加剂/稳定性），而不是域外规则 |
| 作用表 | 非本品数据行加「外源汇总」标记 + 表下说明 | LP-06 第 1 行是食物蛋白来源肽 12 项试验汇总（无一使用大豆肽），不加标记会被读成大豆肽的降压证据 |

「外源汇总」标注不落数据，走 `peptideCurationNotes.ts` 的 `EXTERNAL_ACTION_INDEXES`，每条必须能指向审查记录里的具体事实。

### 14.4 门禁扩展

`INTERNAL_MARKER_RE` 增加四种形态：`M-0\d`、`R\d 卷`、`（已有）`、`(?<!源)辞条\s?\d{2}`。加完立刻对 24 条全量生效——这正是数据修订的验收标准：**修订前 24/24 命中，修订后 0 命中**。

### 14.5 交源文档方裁定（不在本轮硬改）

| 项 | 冲突 | 为什么不能由前端决定 |
|:--|:--|:--|
| 证据称谓 | 「12 项试验」/「12 项 RCT」/「12 项荟萃分析」 | 三种叫法对应不同证据等级，改哪个都是替源文档下结论 |
| 人体证据计数 | 称「只有两项」，页内只列得出 1 项 | 缺的那一项需要原始证据卡 |
| 过敏原口径 | 04 写「建议标示」、05 写「须强制标示」 | 需现行 GB 7718 版本判定 |
| 放行标志物 | `releaseMarker`「肽含量」vs `marker`「VAWWMY」 | 两个值都在数据里，无法判断哪个是笔误 |

### 14.6 结果

| 项 | 修订前 | 修订后 |
|:--|:--|:--|
| 内部编号/批注命中 | 24/24 条，65 处 | **0** |
| 05 章末屏 | 欧美日规则 | 可执行清单 |
| 03 章 | 1 块 197 字 | 2 块 ~497 字 |
| 目录 | 14 条（含 1 对 1 父子） | 13 条 |
| 作用表数据归属 | 无标注 | 非本品行带「外源汇总」 |
| 门禁 | tsc 0 / eslint 0 / ui-guard 0 / i18n 同步 / vitest 139 | 同 |
| 浏览器验收 | 3 语言 × 5 条目 | **全部通过**（新增目录折叠、附注前缀、外源标注三项断言） |

---

## 15. 第四轮：列表页把家族与序列并入主列表

### 15.1 问题定性

`/peptide-dictionary` 原来在 24 条辞条之后，又挂了「数据说明」「食源活性肽家族」「公开序列条目」三个平级 h2 区块。代码里写着这就是后期加装：

```
{/* P3：L2 公开序列库。两块都在原有 5 分区 24 条与数据说明之后，
    不改动 L1 的检索、分类与脱敏披露。 */}
```

结果是一个列表页里并存 4 套数据集、8 个 h2、3 处版本号（`V1.0` 与构建戳 `2026-12-17.291.04ac268d` 出现两次），以及两个同名不同义的「家族」：来源分类 5 类 vs 蛋白家族 22 个（乳源 5 条辞条 vs 乳源 2 个家族）。

### 15.2 数据关系：零外键，只能人工编排

| 数据源 | 主键 | 指向辞条 | 指向家族 |
|:--|:--|:--|:--|
| 辞条 24 条 | `LP-01…LP-24` | — | 无 |
| 蛋白家族 27 个（展示 22） | `COL / SOY / MILK-CAS` | 无 | parentCode 自指 |
| 序列 291 条 | `PT-xxx` | 无 | `peptideTypeCode` |

序列 → 家族 100% 自动；辞条 → 家族 0%。仓库里那份按代表序列精确匹配的 `peptide-family-map.json` 实测只有 4/24 命中，且 LP-24 是误配（把统称条目的示例序列 VPP 当成本身序列），不能用于生产。

因此新建 `peptideFamilyLinks.ts`，按三条判据人工编排：

1. 依据必须是辞条已写明的原料来源（`fact.source` 原文）；物种级描述不足时允许引用 `catalogItemSummary` 的「肌肉/蛋白」表述并注明出处。
2. 依据必须指向家族定义里的来源蛋白。
3. 混合物、统称、合成肽、序列未确定、完整糖蛋白一律不挂家族。

编排结果 **18/24**，未归入的 6 条各自带原因（蚕丝蛋白、弹性蛋白不在 27 个家族内；胎盘提取物、蜂王浆来源蛋白未确定；合成二肽无来源蛋白；统称条目不限定来源）。

### 15.3 改动

| 项 | 改动 |
|:--|:--|
| 视图 | 工具栏新增「按来源分类 / 按蛋白家族」，状态写入 `?view=family`，刷新保持 |
| 家族 | 22 个食源家族成为主列表分组标题，组内先列人工编排关联的辞条（带「人工编排的关联，不是数据集自带」标注），再列该家族文献确证序列（默认收起，展开后 10 条一页增长） |
| 序列 | 不再是独立大表；行内序列链接到 `/peptide-dictionary/sequence/:code` 详情页 |
| 未归入 | 单列一节「未归入家族」，附 6 条原因 |
| 数据说明 | 整块折进 `<details>`，默认收起，不再横在列表与家族视图之间 |
| 版本 | 页面只保留辞条数据集版本一处；构建戳 `2026-12-17.291.04ac268d` 不再上屏 |

### 15.4 验收

新增 `temp_files/_verify_list.cjs`，三语言各跑一遍：

- 按来源视图 24 张卡、无「食源活性肽家族 / 公开序列条目」独立 h2、数据说明默认收起、无内部编号与构建戳
- 切到按蛋白家族：`?view=family` 生效、≥20 个家族分组、辞条总数仍为 24、有人工编排标注与序列展开入口
- 展开一个家族：序列行渲染、氨基酸序列可读、行内链接指向序列详情页
- 390px 无横向溢出

结果：**全部通过**。

### 15.5 遗留

- 全局序列检索（按活性 / 链长 / 关键词）不再有独立入口，只能从家族内展开。若要保留，应在家族视图顶部加一条筛选栏，而不是恢复独立区块。
- `PublicPeptideFamilies.tsx` / `PublicPeptideSequences.tsx` 已不在列表页挂载，但仍被各自的组件测试引用；清理时需连同 `PublicPeptideCatalog.test.tsx` 一并处理。

---

## 16. 第五轮：辞条扩容（24 → 31）

### 16.1 诉求与口径

用户要的是**辞条数量增加**（例：牛骨胶原蛋白肽、胶原三肽、豌豆肽），不是调整页面结构。内部文档只有 24 条，因此扩容只能来自公开序列库，新增条目为**文献级**，与莱茵专用数据条目分层。

### 16.2 数据来源与编排

- 来源：`/api/v1/public/peptide-catalog`，291 条文献确证序列、27 个蛋白家族；DOI / 来源蛋白 / 活性 / 分子量填充率均为 100%。
- 生成方式：`temp_files/_add_entries.py` 实时取数，序列、链长、分子量、活性、DOI、计数逐条照抄，不做改写。
- 无法回溯的字段一律写「【待核】」；莱茵工艺、放行规格、可标边界、经济性、注册可行性**整键不出现**，避免把内部条目的结论搬到新条目上。

### 16.3 新增清单（7 条）

| 编号 | 名称 | 家族 | 唯一序列 | 说明 |
|:--|:--|:--|:--|:--|
| LP-25 | 豌豆肽 | PEA | 18 | 抗氧化 7 / ACE 8，未见人体试验 |
| LP-26 | 绿豆肽 | MUNG | 12 | 抗氧化 11，7 条有 EC50 |
| LP-27 | 玉米蛋白肽（非醇溶） | CORN | 20 | 与 LP-11 醇溶蛋白分属不同来源 |
| LP-28 | 燕麦肽 | OAT | 10 | 全部 ACE 方向，无定量值 |
| LP-29 | 螺旋藻肽 | ALG | 7 | ACE 4 / DPP-IV 3，6 条有 IC50 |
| LP-30 | 牛骨胶原蛋白肽 | COL（Bos taurus） | 24 | 22 条带 DOI；与 LP-13 同源不同层 |
| LP-31 | 胶原三肽 | COL（链长≤3 且带 DOI） | 8 | GPO/OG 无 DOI，未列为代表序列 |

**未采纳**：扁豆肽（仅 4 条）、其它种子/坚果（1 条）——确证数太少，不足以支撑辞条；牛骨胶原蛋白肽与胶原三肽最初被团队判为「与 LP-13 重复」而否决，复核 COL 子集后按用户点名恢复。

### 16.4 字段契约

- 15 个字段：`nameEn`、`source`、`sequence`、`molecularWeight`、`categoryCn`、`confidentialityNote`、`evidenceRaw`、`evidenceDesign`、`sequenceTable`、`allergenLabel`、`materialCategory`、`chinaFoodUse`、`confidenceLevel`、`regulatoryFeasibility`、`chinaClaimable`。
- `sequenceTable` 为该条目**自身口径**的文献确证序列表（序列 / 长度 / 分子量 / 活性方向 / DOI），行数等于该条目的唯一序列数：LP-25 18、LP-26 12、LP-27 20、LP-28 10、LP-29 7、LP-30 24（Bos taurus）、LP-31 8（链长≤3 且带 DOI）。表数据随辞条落盘，不依赖前端再查接口，避免把「家族全部序列」误当成「该条目序列」。
- 证据档位锁定「仅临床前研究」；`chinaClaimable` 为「不可说（文献级；未作中国法规判定）」。
- `catalogFieldLabel` / `catalogFieldGroup` 从内部条目同名键复制，保证详情页分组与中文兜底。
- 词典只保留 `definition`（家族定义原文）、`actions`（活性方向）、`evidenceQuality`（数据库结构）；无法规卡与工艺卡。

### 16.5 渲染适配

- 第 3 章（可标与验收）与第 4 章（工艺与质量）改为**有内容才渲染**，避免文献级条目出现只剩标题的空章。
- 第 2 章新增「文献确证序列」区块（`PeptideBlockSequences`），表格首列用行表头，横向可滚动，长序列不撑破版心。
- 没有工艺字段时，披露声明改挂到第 1 章尾注（`orphanDisclosure`），不再单独撑起一章。
- 列表页副标题不再写死「24 种」，改为说明 LP-01～LP-24 为莱茵数据、LP-25 起为文献级。

### 16.6 验收

`tsc 0` / `eslint 0 error` / `ui-guard 0` / `i18n-key-guard 同步` / `vitest 129 通过`；浏览器验收（`temp_files/_verify_expansion.cjs`）：列表 31 张卡、植物源 12 / 动物源 9、LP-25/30/31 无空章、家族视图出现豌豆与燕麦分组、页面无构建戳。

---

## 17. 第六轮：跨家族统称类（31 → 34）与扩容天花板

### 17.1 扩容方向的三次筛选

用户要求继续增加辞条数量。团队先做数据审计，再决定加什么：

1. **来源轴（家族 / 物种）**：27 个家族中有确证序列的 16 个全部已有辞条；`sourceProtein` 维度显示每个家族基本只有一种主导来源蛋白，拆分后最大子集仅 7 条（绿豆籽粕），不足以立条。
2. **活性轴（跨家族）**：数据库活性标签为 ANTIOX 80 条、ACE-INH 108 条、DPP4-INH 14 条、ANTIMICROB 10 条等。LP-24「ACE 抑制肽（统称）」已为此类辞条确立体例。
3. **链长轴**：chainClass「二/三肽」75 条——经评审判定与 LP-31 胶原三肽同属链长维度，**放弃**。

### 17.2 采纳与放弃（经独立审计）

| 候选 | 唯一序列 | 与来源辞条重叠 | 结论 |
|:--|:--|:--|:--|
| DPP-IV 抑制肽（统称）LP-33 | 14 | 14/14 | 采纳：功能维度正交，机制表述不含功效断言 |
| 抗氧化肽（统称）LP-32 | 76 | 75/76 | 采纳但标注为索引：几乎全部已收录于来源辞条 |
| 抗微生物肽（统称）LP-34 | 10 | 10/10 | 采纳但标注为索引：证据最薄（仅 1 条有定量值） |
| 二/三肽（链长类） | 73 | 73/73 | **放弃**：纯链长投影，且与 LP-32/33/34 造成 33 条重复计数 |

### 17.3 三条统称类辞条的契约

- 命名不用功效词：「抗氧化肽（统称）」「DPP-IV 抑制肽（统称）」「抗微生物肽（统称）」，与 LP-24 体例一致；不写「降糖」「抗菌防腐」等可被认定为功能宣称的表述。
- 每条辞条**必须自带重叠披露**，且数字按实际序列算出：`confidentialityNote` 末尾写明「本条与来源辞条的重叠按序列实测为 75/76 条，属功能索引，不构成新增原料」，`definition` 写明「不新增序列，统计时不得与来源辞条重复计数」。
- 合规限定语固定：「仅按数据库活性标签归类，所述活性均为文献报道的体外或模型结果，不代表任何原料或终产物具有该功效，不得用于食品标签、广告或功效宣称。」

### 17.4 扩容天花板（结论）

在 287 条唯一序列（291 条记录）的公开序列库上，辞条数量上限约为 **34 条**：再增加任何条目都只能是既有序列的重新归类，不产生新信息。突破上限只有两条路——补充序列库本身，或由莱茵提供工艺与规格数据把文献级辞条升级为正式辞条。

### 17.5 本轮验收

`tsc 0` / `eslint 0 error` / `ui-guard 0` / `i18n-key-guard 同步` / `vitest 130 通过`；浏览器验收（`temp_files/_verify_aggregate.cjs`）：列表 34 张卡、其他与统称 5 条、LP-32/33/34 序列表 76/14/10 行、无空章、重叠披露可见。

---

## 18. 第七轮：计算生成层（34 → 38）与六类原料的真实存量

### 18.1 用户点名六类，先查数据库分层

用户要求补入血红蛋白肽（牛血）、水仙茶多肽、牛皮胶原蛋白肽、鱼胶原蛋白肽、鲍鱼肽、海参肽。核查 `bioactive_peptides`（11,660 行）后，三个证据层的构成如下：

| 层 | 行数 | 带 DOI | 家族码 | 说明 |
|:--|:--|:--|:--|:--|
| `literature_confirmed` | 3,595 | 有 | 291 条有码 + 3,036/268 条 APD | 公开辞条只取有家族码的 291 条 |
| `pubmed_audited` | 505 | 503 | 全部 UNRESOLVED | 无来源蛋白、无物种，不可用 |
| `synthetic_unverified` | 7,560 | **0** | MEAT/COL/ALB/MOLLUSK 等 | 由蛋白序列推导生成，无文献、无实测 |

结论：用户说的「数据库都有基本数据」成立，但落在 `synthetic_unverified` 层——**有序列、无证据**。

### 18.2 六类的实际结果

| 用户点名 | 库内存量 | 处理 |
|:--|:--|:--|
| 血红蛋白肽（牛血） | 血红蛋白 155 条（猪 154、牛 1） | 建 LP-35，命名不含「牛血」，牛源 1 条在正文披露 |
| 鱼胶原蛋白肽 | 鱼类胶原 581 条（9 个物种） | 建 LP-36 |
| 海参肽 | 仿刺参胶原 170 条 | 建 LP-37 |
| 牛皮胶原蛋白肽 | 牛源胶原+明胶 214 条，**无「皮」标注** | 建 LP-38，命名「牛源胶原蛋白肽」，正文写明不得称牛皮 |
| 鲍鱼肽 | **0 条**（abalone / haliotis 查无） | 不建条，列入数据缺口 |
| 水仙茶多肽 | **0 条**（tea / camellia / narcissus 查无） | 不建条，列入数据缺口 |

另有可用但未建条的：贝类（贻贝 48、牡蛎 44）、猪源胶原/明胶（321）、肌原纤维蛋白（842）。

### 18.3 计算生成层的契约（与文献级相反）

- 标签固定 `计算生成（未验证）`、色调 `warning`；`evidenceRaw` 同文字，**不得写「仅临床前研究」**。
- 每条必须声明：序列由来源蛋白推导生成、无 DOI、无文献确证、无实验测定、未经莱茵复核。
- 序列表表头为「序列 / 长度 / 分子量 / 活性方向 / **来源物种**」——**不得出现酶种**（酶种属企业机密，本轮曾误带「水解酶」列，被脱敏门禁拦下 1,263 处）。
- 章节渲染同文献级：无工艺卡 → 不出「可标与验收」章；`chinaClaimable` 固定「不可说」。
- 编号 LP-35～LP-38，`_meta.catalogSyntheticEntryCount=4`，与文献级 10 条分开计数。

### 18.4 扩容天花板修正

上一轮结论「34 条是 287 条序列的上限」只对**文献确证**层成立。计算生成层还有 7,560 条序列，可继续建条，但每一条都只能标「计算生成（未验证）」，价值低于文献级。真正提升辞条质量的路径仍是：莱茵补工艺与规格数据 → 升级为正式辞条。

### 18.5 本轮验收

`tsc 0` / `eslint 0 error`（1 处既有 warning）/ `ui-guard 0` / `i18n-key-guard 同步` / 目录相关 `vitest 125 通过`；浏览器验收（`temp_files/_verify_synthetic.cjs`）：列表 38 卡、分类 5/12/11/5/5、LP-35 序列表 155 行且标题为「计算生成序列（155 条）」、不出现「文献确证序列」与酶种、LP-38 为 214 条且不称牛皮、家族视图含 LP-35～LP-38。

---

## 19. 第八轮：数据盘点、原料轴与扩容（38 → 47）

### 19.1 盘点成果

新增 `docs/data/peptide-data-inventory-v1.md`，由只读脚本 `temp_files/_build_inventory.py` 生成，覆盖：

1. 三层证据口径（文献确证 3,595 / PubMed 复核 505 / 计算生成 7,560）；
2. 27 个蛋白家族 × 三层交叉表（行数、DOI、物种数、现有辞条）；
3. 15 类食源肽原料（food_materials 161–175）× 三层交叉表；
4. 8 条数据质量问题 Q-01～Q-08；
5. 扩容优先级表（含拒绝项）；
6. 外部产品目录的命名参考。

### 19.2 原料轴：把「原料」和「辞条」接起来

此前两条轴互不相通：landing 的 15 类食源肽原料（283 条文献确证 / 279 条唯一序列）与 47 条辞条没有任何映射。本轮新增：

- `peptideMaterials.ts` 每个原料加 `catalogCodes: string[]`；
- `_meta.catalogIngredientAxis`（15 项，含 dbId、家族、辞条编号、文献/计算生成实查计数）；
- 列表页数据说明区新增第 4 张表「食源肽原料与辞条对照」；
- 测试双向校验：原料码必须存在于目录、每个原料至少 1 条辞条。

映射是**人工编排的编辑索引**，不是数据库外键；计数为数据库实查值。

### 19.3 扩容（9 条）

| 编号 | 名称 | 家族 | 证据层 | 行数 |
|:--|:--|:--|:--|--:|
| LP-39 | 扁豆肽 | LENTIL | 文献确证 | 4（2 个 DOI） |
| LP-40 | 鱼肉蛋白肽 | MEAT | 计算生成 | 1,649 |
| LP-41 | 畜禽肉蛋白肽 | MEAT | 计算生成 | 324 |
| LP-42 | 蛋黄肽 | EGG-Y | 计算生成 | 170 |
| LP-43 | 鱼卵肽 | FISH-ROE | 计算生成 | 51 |
| LP-44 | 贻贝肽 | MOLLUSK | 计算生成 | 52 |
| LP-45 | 血清白蛋白肽 | ALB | 计算生成 | 265 |
| LP-46 | 大豆球蛋白肽 | SOY | 计算生成 | 141 |
| LP-47 | β-伴大豆球蛋白肽 | SOY | 计算生成 | 173 |

终值：乳源 5 / 植物源 15 / 动物源 14 / 水产源 8 / 其他与统称 5 = **47**；文献级 11、计算生成 12。

**建条门槛（本轮确立）**：文献级 ≥4 条唯一序列；计算生成 ≥50 条。低于门槛不建条，写入数据缺口（酵母肽 1、其它种子 2、核桃 1、燕窝 1）。

### 19.4 命名规则

参考外部胶原蛋白肽企业的 27 个产品名，采用其**通用名规则**（原料名 + 肽 / 胶原蛋白肽），**不采用任何第三方商标**（SEMPEP、SEMFLEX-II、SemTRI、Deepep、萃尔美、萃宜行、菩精等）。据此把 LP-38 由「牛源胶原蛋白肽」更名为「牛胶原蛋白肽」——与商品名一致，且仍不涉及「皮 / 骨」部位表述。

该企业产品线中 11 个原料（花生、核桃、燕窝、阿胶、牛脾、菠萝蜜、人参、西洋参、黄精、蛋壳膜、软骨）在数据库内 0–1 条，按门槛不建条，已在盘点文档第 6 节逐条列出。

### 19.5 验收

`tsc 0` / `eslint 0 error`（12 处既有 warning）/ `ui-guard 0` / `i18n 三语同步` / `vitest 134 通过`；浏览器验收（`temp_files/_verify_v8.cjs`）：列表 47 卡、分类 5/15/14/8/5、数据说明区 4 张表（原料对照 15 行）、LP-39 文献级含 DOI、LP-40 序列表 1,649 行且无酶种、LP-38 显示「牛胶原蛋白肽」。

---

## 20. 第九轮：待补数据层（58 条）

### 20.1 背景

外部企业产品目录中的 11 个品类，莱茵有产品但数据库尚未建立活性肽记录。本轮不是补数据，而是**补登记**：把这些品类纳入目录，如实标注「数据库 0 条」，作为后续补文献与序列的台账。

### 20.2 新证据层

新增标签「待补数据」（tone `info`），与「仅临床前研究」（neutral）、「计算生成（未验证）」（warning）并列，`_meta.catalogPendingEntryCount = 11`。

| 编号 | 品类 | 原料（food_materials） | 活性肽记录 |
|:--|:--|:--|--:|
| LP-48 | 花生肽 | 花生（id 155） | 0 |
| LP-49 | 核桃肽 | 核桃仁（id 27） | 1（低于门槛） |
| LP-50 | 菠萝蜜肽 | 无记录 | 0 |
| LP-51 | 人参低聚肽 | 人参（id 19） | 0 |
| LP-52 | 西洋参肽 | 西洋参（id 112） | 0 |
| LP-53 | 黄精肽 | 黄精（id 65） | 0 |
| LP-54 | 燕窝肽 | 无记录 | 0 |
| LP-55 | 阿胶肽 | 阿胶（id 29） | 0 |
| LP-56 | 牛脾肽 | 无记录 | 0 |
| LP-57 | 蛋壳膜肽 | 无记录 | 0 |
| LP-58 | 软骨肽 | 无记录 | 0 |

终值：乳源 5 / 植物源 21 / 动物源 19 / 水产源 8 / 其他与统称 5 = **58**；文献级 11、计算生成 12、待补数据 11。

### 20.3 契约

- 原料身份字段（学名、分类、法规状态、每日用量、毒性分级）**原文照抄 `food_materials`**，缺记录写【待核】；
- 无数据条目的序列表为「检查项 / 结果」状态表，明确 0 条，**不生成任何序列与 DOI**；
- 核桃肽有 1 条真实文献记录（EPNGLLLPQY，IC50 233.178 µM，DOI 10.3390/ijms19041156），如实展示并注明低于门槛 4 条；
- 数据缺口新增 G-25（11 个品类无活性肽记录，P1）。

### 20.4 缺陷修复：字段分组缺失

本轮验收发现 LP-35～LP-58 共 24 个条目、336 个字段缺少 `catalogFieldGroup`，导致详情页「身份概览」整块空白（`pickFields(group('fact'))` 取不到字段）。已按既有分组补齐（fact / process / evidence / compliance / layer），并新增回归测试「每个外部条目 15 个字段都带合法分组」。

### 20.5 验收

`tsc 0` / `eslint 0 error` / `ui-guard 0` / `i18n 三语同步` / `vitest 138 通过`；浏览器验收（`temp_files/_verify_v9.cjs`）：列表 58 卡、分类 5/21/19/8/5、LP-48 标注待补数据且无 DOI、LP-49 展示真实序列与 DOI、LP-54 原料标【待核】、LP-35/38/39/40/58 身份概览均有内容。

---

## 附录 A · 交付物

| 文件 | 说明 |
|:--|:--|
| `docs/design/peptide-dictionary-ia-spec-v1.md` | 本文件，权威规范 |
| `docs/design/peptide-catalog-detail-spec.md` | 前端规范专家产出（版式/组件/响应式细节，数字以本文件为准） |
| `docs/design/peptide-catalog-field-contract.md` | 数据契约专家产出（字段处置表，数字以本文件为准） |
| `temp_files/measure_overlap.py` | 8-gram 重合度体检脚本 |
| `temp_files/verify_expert_claims.py` | 专家结论复核脚本（本文件所有数字由它产出） |
| `frontend/src/pages/peptide-catalog/__tests__/detailSectionOwnership.test.tsx` | 门禁实现：键唯一 / 同文唯一 / 区块集合 / 无空块 / 8-gram / 锚点 |
| `temp_files/_verify_ia.cjs` | 浏览器验收脚本（3 语言 × 5 条目，§9.3 全套） |
| `temp_files/_shot_ia.cjs` | 三语 + 390px 截图脚本 |

## 附录 B · 专家意见差异与仲裁

| 议题 | 信息架构专家 | 数据契约专家 | 前端专家 | 仲裁 |
|:--|:--|:--|:--|:--|
| `claimDetail` 处置 | UI 停渲染，数据保留 | 从公开 JSON 删除，声称减 40.6 KB | UI 停渲染，称「24/24 逐字一致」 | **UI 停渲染**；实测 22/24 为拼接、12,849 字节（2.7%），删除收益被高估 3 倍，且会改哈希与 3 个测试 |
| `fact.marker` | 保留（关键事实） | 保留 | 删除，归 `processNotes.marker` | **停渲染**：`releaseMarker` 更精确且 19/24 为其子集，`processNotes.marker` 讲选择理由，三层不重复 |
| `allergenLabel` | 保留并派生到安全区块 | 合并进安全区块 | 删除该行 | **停渲染**：其四段分别由 `compliance.allergen`、安全区块、`targetStandard` 覆盖 |
| `evidenceRaw` | 合并进证据区块 | 整键删除 | 压成 Badge | **停渲染**：24/24 以 chip 开头、7/24 完全同文，Badge 会与 hero chip 形成第三个重复点 |
| `layerDefinition` | 降级到 hero | 停渲染（内部口径） | 未表态 | **合为 hero 一句定义**（6 个取值，同档同文）；是否公开由 D1 决定 |
| 章节数 | 9 个平级区块 | 11 块 | 5 章 9 块 | **5 章 10 块**（在 9 块基础上把注册路径独立成块，避免「可标」块 5 键过载） |
| `qualityAttributes`/`releaseSpec` 限值重复 | 建议只留一处 | 保持两处 | 未表态 | **D3 交产品定**；默认先保持两处，P2 后再收 |

## 附录 C · 现状问题清单（按严重度）

| 问题 | 改法 | 严重度 |
|:--|:--|:--|
| 15 个 h2 同字号并列，无章节归属 | 5 h2 + 10 h3，h2 降权加序号 | 高 |
| `claimDetail` 与双清单同屏 | 停渲染 `claimDetail` | 高 |
| 「法规与定位」与「合规与宣称」两区块讲同一件事 | 合并为一章两块 | 高 |
| 过敏原在两个区块各讲一遍 | 停渲染 `allergenLabel` | 高 |
| 无锚点、无页内目录 | 新增 `CatalogToc` + 区块 `id` | 中 |
| 右栏 DOM 在主栏之后，移动端事实卡沉底 | 调 DOM 顺序或 `order` | 中 |
| 表格语义不一致（caption / aria-label / 首列 td） | 统一 sr-only caption + `th scope="row"` | 中 |
| 词典区块 `<section>` 未标 `lang` | 统一 `zh-CN` | 中 |
| 德语长标题可能溢出 390px | `overflow-wrap:anywhere` + 缩短标题 | 中 |
| `economics` 20/24 为空仅靠过滤 | 保持过滤，移入 05 章 | 低 |
| 「同上」脚注无链接 | 脚注加 LP-01 链接 | 低 |
| CSS 硬值 28px / 999px 散落 | 换 `--space-apple-xl` / `--radius-full` | 低 |

---


## 21. 第 10 轮：文献数据补全（2026-12-18）

### 21.1 检索与核验流程

1. 按品类向 Europe PMC 检索（PubMed + PMC 全文），关键词为品类名 + peptide/oligopeptide。
2. 每条候选序列记录：序列、活性方向、定量值与单位、来源蛋白、物种、DOI、原文引句。
3. 自动核验（`temp_files/_verify_literature.py`）：
   - DOI 经 doi.org handle API 解析，`responseCode != 1` 直接丢弃；
   - 序列须在对应 DOI 的摘要或全文中**逐字命中**（单字母加词边界；三字母串转单字母后再核）；
   - 长度 3–30 个残基，超出范围丢弃（如含二硫键缺口的微蛋白、39 肽抗菌肽）；
   - 分子量按单同位素残基质量计算，与数据库既有口径一致。
4. 抓取结果落盘缓存（`temp_files/internal/epmc-cache/`），核验可离线复现。
5. 未通过核验的记录一律不进目录，只在 §7 表中计入「丢弃」。

### 21.2 证据分级与升层门槛

| 层级 | 门槛 | 标签 |
|:--|:--|:--|
| 文献级 | 通过核验的**实测**序列 ≥ 4 条 | 仅临床前研究 |
| 仅计算预测 | 实测 0 条、分子对接 ≥ 4 条 | 仅计算预测 |
| 待补数据 | 实测 < 4 条且未达计算预测门槛 | 待补数据 |

分子对接（docking / binding affinity / CDOCKER）单独识别并标注，不与体外实测混计；序列表的活性方向列对这类记录追加「（分子对接预测）」。

### 21.3 本轮结果

- 检索 11 个品类，提交 115 条候选，通过核验 107 条，丢弃 8 条（DOI 不解析或序列未逐字命中）。
- 升为文献级 5 条：LP-48 花生肽（23）、LP-49 核桃肽（22）、LP-51 人参低聚肽（6）、LP-57 蛋壳膜肽（19）、LP-58 软骨肽（21）。
- 仅计算预测 1 条：LP-53 黄精肽（10 条分子对接，无体外实测）。
- 仍待补数据 5 条：LP-50 菠萝蜜肽（1）、LP-52 西洋参肽（0）、LP-54 燕窝肽（5，实测 1）、LP-55 阿胶肽（0）、LP-56 牛脾肽（0）。
- 目录结构：58 条 = 内部 24 + 文献级 16 + 计算生成 12 + 仅计算预测 1 + 待补数据 5。

### 21.4 脱敏

文献来源字段含酶种、分子量截留与酶解时长，属机密工艺信息。生成时统一脱敏：酶名替换为「酶解」，`x kDa` 替换为「超滤分级」，时长表达式删除。脱敏门禁测试覆盖全量字符串。

### 21.5 已知限制

- LP-52 西洋参只检出一条微蛋白（含二硫键缺口），不属食源寡肽，已丢弃。
- LP-56 牛脾肽检出的是抗菌肽长序列（>30 残基），不属食源肽，已丢弃。
- LP-51 人参 13 条候选中 7 条出自需订阅的正文表格，摘要未含序列，未能核验。
- LP-55 阿胶肽本轮检索未完成（执行代理超时），维持待补数据。


## 22. 第 11 轮：计算生成层升级与品类扩充（2026-12-18）

### 22.1 本轮目标

第 10 轮补全了外部产品目录引入的 11 个品类，但留下两个结构性问题：
12 条「计算生成（未验证）」辞条有序列无文献确证；2 个品类仍无任何序列。
本轮同时处理这两件事，并按可得性扫描结果扩充品类。

### 22.2 核验通道扩展

| 通道 | 触发条件 | 做法 |
|:--|:--|:--|
| Europe PMC | 默认 | DOI 检索取摘要 + PMC 全文 |
| PubMed E-utilities | EPMC 失败或未命中 | `esearch?term=<DOI>[doi]` → `efetch` 摘要 |
| Crossref | 前两者均无正文 | `works/<DOI>` 摘要（JATS 去标签） |
| Google Patents | doi 字段为专利号（CN/US/EP/WO…） | 抓 `/patent/<号>/en` 去标签后全文匹配 |

单条 DOI 设 120 秒总预算，避免被单点阻塞拖死整轮；抓取结果落盘缓存，核验可离线复现。
专利通道救回牛脾肽 3 条序列（CN118725032A），使该品类从 3 条升到 6 条。

### 22.3 结果

- 提交候选 156 条，通过核验 122 条，丢弃 34 条（序列未在原文逐字命中或来源不可解析）。
- 计算生成层 12 条中 11 条升为文献级：LP-35 血红蛋白肽(4)、LP-36 鱼胶原蛋白肽(5)、
  LP-37 海参肽(15)、LP-38 牛胶原蛋白肽(7)、LP-40 鱼肉蛋白肽(7)、LP-41 畜禽肉蛋白肽(11)、
  LP-42 蛋黄肽(9)、LP-43 鱼卵肽(6)、LP-44 贻贝肽(8)、LP-45 血清白蛋白肽(4)、LP-47 β-伴大豆球蛋白肽(9)。
- 待补数据补齐：LP-55 阿胶肽(7)、LP-56 牛脾肽(6)、LP-54 燕窝肽(4)。
- 新增品类：LP-59 山药肽(7)、LP-60 桑叶肽(10)，均入植物源分类。
- 目录结构：60 条 = 内部 24 + 文献级 32 + 计算生成 1 + 仅计算预测 1 + 待补数据 2。

### 22.4 未采纳的候选品类

可得性扫描覆盖 15 个候选，仅 4 个疑似达标。其中：
- 鳕鱼肽、鸡胸肉肽与既有 LP-40（鱼肉蛋白肽）、LP-41（畜禽肉蛋白肽）重叠，不另建辞条，避免同义重复。
- 其余 11 个（鹿肽、猪皮肽、三文鱼肽、海藻肽、枸杞肽、葛根肽、茯苓肽、红枣肽、桂圆肽、菊花肽、鹿茸血肽）
  疑似含序列文献均 <5 篇，证据不足，不建条目。

### 22.5 西洋参肽的取证结论

两轮期刊检索 + 一轮专利检索（CN114032273B、CN108936692A、CN108753894A 全文核查）均未找到
3–20 残基的西洋参来源活性肽序列。唯一命中的 ginsentide 是含二硫键缺口的微蛋白，不属食源寡肽。
该品类保持待补数据层，并登记为 G-25 的遗留项。

### 22.6 脱敏规则扩充

本轮数据带入了新的工艺信息：µm 孔径、中文酶名（胃蛋白酶、中性蛋白酶、羧肽酶等）。
生成器统一替换为「超滤分级」「酶解」；同时修正脱敏守卫的一处误判——
`µm` 模式加上 `(?!ol)` 负向断言，避免把 µmol（摩尔浓度）当成膜孔径拦下。
脱敏守卫保持区分大小写，因此 µM（微摩尔浓度）不受影响。

### 22.7 门禁

tsc 0 错、eslint 0 错（1 条既有警告与本轮无关）、ui-guard 0 违规、i18n 三语同步、
vitest 全量仅 3 项既有失败（PersonalizedRecommendations、FormulaNewPage×2，与辞条无关）、
浏览器验收 21/21 通过。


## 23. 第 12 轮：人体研究溯源（2026-12-19）

### 23.1 本轮要解决的问题

辞条里的临床数字此前**没有可追溯的出处**。例如 LP-01 乳三肽写着
「日本 18 项 RCT／1194 人，收缩压 −5.63 mmHg」，但没有任何 DOI 或试验注册号，
外部无法复核，内部也无法确认这个数字是否被正确引用。本轮把每条临床声明钉到源头上。

### 23.2 核验口径（三条同时满足）

| 规则 | 判定方式 |
|:--|:--|
| DOI 可解析 | Crossref → doi.org handle → Europe PMC 三路任一返回存在 |
| 引句逐字命中 | 提交的 quote 必须能在抓到的摘要/全文中找到（忽略大小写与空白） |
| 人体研究 | RCT、交叉、队列、病例系列或人体药代；细胞与动物不收 |

注册号在 ClinicalTrials.gov API v2 能查到才记录；查不到不写。
分子对接、体外 IC50、动物实验属于前一层证据，不在本轮范围。

### 23.3 结果

- 核验通过：**37 条辞条 / 95 条人体研究声明**（截至 2026-12-19 第二轮补扫后，60 条全部检索完毕）。
- 检索后确认无该品类肽的人体健康结局试验：22 条；另有 1 条（LP-26 绿豆肽）仅见感官研究、无健康结局。
- 引句未逐字命中、待人工复核：6 条，多为付费墙无全文。
- 未做人体研究检索：0 条。

典型溯源结果：
- LP-01 乳三肽：日本 18 项 RCT／1194 人／−5.63 mmHg → PLoS One 2015（DOI 10.1371/journal.pone.0142235）；
  欧洲 14 项／1306 人／−1.28 mmHg → Am J Hypertens 2013（DOI 10.1093/ajh/hps044）。
- LP-55 阿胶肽：210 人 8 周 RCT，头晕分级 P=0.0043（DOI 10.3389/fphar.2021.718154，ChiCTR-TRC-1900021651）。
- LP-58 软骨肽：33 人 3 个月，KOOS 总分 45.24→63.76（DOI 10.1186/s12891-023-06800-4，NCT04420091）。

### 23.4 阴性结果照录

本轮刻意保留阴性结论，不做粉饰：
- LP-13 胶原蛋白肽：生物活性肽试验中真皮密度改善，但洗脱期后部分指标回落。
- LP-14 肌肽：认知终点全部阴性（49 人 14 周，p > 0.05）。
- LP-15 蛋清肽：两项 NWT-03 试验汇总对收缩压无显著影响（+0.5 mmHg）。
- LP-04 酪蛋白磷酸肽：分数钙吸收率未见提高，仅吸收总量提高；另两项试验为阴性。
- LP-11 玉米肽：降压声明查无人体证据，唯一人体 RCT 终点是肝损伤，已按实际终点记录。
- LP-10 Lunasin：总胆固醇 −0.1 mmol/L，无统计学意义。

### 23.5 写回方式与边界

溯源信息追加到辞条的 `evidenceDesign` 末尾，格式为
「人体研究溯源（2026-12-19 核验）：DOI …、n=…；逐条明细见 docs/data/peptide-clinical-evidence-v1.md」。

**本轮不改证据档位**。8 条辞条（LP-35/36/38/40/43/55/57/58）已有经核验人体试验，
但档位仍是「仅临床前研究」——升级需要先把每项试验映射到辞条内的具体作用，
逐条判断后才改，不做批量套用。该事项登记为数据缺口 G-29，另新增 G-28 记录未覆盖范围。

### 23.6 第二轮：全球全覆盖补扫

第一轮只覆盖 32 条，剩 28 条未检索。第二轮按「每批 3 个品类、查一个写一个」的方式补齐，
避免单批任务过重导致超时丢失（第一轮有 4 批因此失败）。

补扫新增有证据的品类 11 条：
LP-25 豌豆肽、LP-27 玉米肽、LP-29 螺旋藻肽、LP-30 牛骨胶原蛋白肽、LP-31 胶原三肽、
LP-41 畜禽肉蛋白肽、LP-42 蛋黄肽、LP-47 β-伴大豆球蛋白肽、LP-49 核桃肽、LP-17 弹性蛋白肽、LP-56 牛脾肽。

补扫确认无人体试验 16 条：LP-19 蜂王浆肽、LP-22 牡蛎肽、LP-28 燕麦肽、LP-32 抗氧化肽、
LP-33 DPP-IV 抑制肽、LP-34 抗微生物肽、LP-39 扁豆肽、LP-45 血清白蛋白肽、LP-46 大豆球蛋白肽、
LP-48 花生肽、LP-50 菠萝蜜肽、LP-51 人参低聚肽、LP-52 西洋参肽、LP-53 黄精肽、LP-59 山药肽、LP-60 桑叶肽。

排除口径的典型例子（写进文档供复核）：
- 人参/西洋参：人体试验用的是皂苷提取物，不是肽，排除。
- 燕麦：人体研究都是 β-葡聚糖或未水解燕麦蛋白，排除。
- DPP-IV 抑制肽：人体试验用的是完整乳清/豌豆蛋白且未测 DPP-IV，排除。
- 牡蛎：只有发酵提取物研究，结局为身高，排除。
- 抗微生物肽：几乎全是体外 MIC 与注射用合成肽，无食源肽人体试验。

### 23.7 门禁

vitest 129 passed；eslint 0 错（1 条既有警告）；i18n 三语同步；浏览器验收 9/10 通过
（未通过项为列表页数据说明区文案匹配，页面测试已覆盖该区域）。
tsc 与 ui-guard 的报错全部位于另一会话正在编写的 `src/pages/content/news/**`，与本轮无关。


## 24. 第 13 轮：只收实验测定数据，计算层下线（2026-12-19）

### 24.1 规则

目录的证据必须来自实验：临床、细胞、动物、体外酶测定都算。
由蛋白序列推导、分子对接预测、虚拟筛选打分得到的序列与活性，**一律不进公开目录**。

保留的例外：由真实序列换算的分子量（单同位素质量）。它是标准换算值，不是生成数据。

### 24.2 下线范围

| 位置 | 内容 | 处置 |
|:--|:--|:--|
| LP-46 大豆球蛋白肽 | 141 条推导序列 | 改为待补数据登记 |
| LP-53 黄精肽 | 10 条分子对接序列 | 改为待补数据登记 |
| LP-48 花生肽 | 7 行 | 删行，保留 16 条实验序列 |
| LP-49 核桃肽 | 2 行 | 删行，保留 20 条实验序列 |
| LP-57 蛋壳膜肽 | 2 行 | 删行，保留 17 条实验序列 |

### 24.3 待补数据的写法

LP-46、LP-53 重建为与 LP-50、LP-52 同形的待补数据登记：

- 档位「待补数据」（info 色）；
- 序列表改为「数据库登记状态（实查）」，四行：活性肽记录 / 实验证据 / 文献 DOI / 原料身份 / 待补内容；
- `evidenceRaw` 写明「原有 N 条预测序列已下线；无实测数据」；
- `evidenceDesign` 写明「序列证据：0 条实测、0 个 DOI；细胞与动物实验：未见可核验记录」；
- `chinaClaimable` 为「不可说（待补数据；无实测活性肽记录）」。

这样页面显示的是「这里暂时没有数据」，而不是「这里有过预测结果」。

### 24.4 档位与计数

- 计算生成（未验证）1 → 0；仅计算预测 1 → 0；待补数据 2 → 4。
- 数据库里 7,560 条 `synthetic_unverified` 记录仍在库内，只是不再进入公开目录。

### 24.5 测试契约

- 不存在「计算生成」「仅计算预测」档位；
- 任何序列表不含「对接」行；
- `evidenceDesign` / `evidenceRaw` 不以对接为证据；
- `catalogSyntheticEntryCount` 与 `catalogInSilicoEntryCount` 均为 0。

### 24.6 与第 11 轮的关系

§22 记录的「计算生成层升级为文献级」是按旧口径做的，升级后的辞条数据本身仍是文献确证的真实序列，予以保留；
本轮只是把**尚未取得实验证据**的那部分（LP-46、LP-53）从目录中撤下。


## 25. 第 14 轮：全文本补入，两个空位填上实验数据（2026-12-20）

### 25.1 做法

上一轮把 LP-46、LP-53 下线为待补数据后，本轮按「先取全文、再认序列」的顺序补数据。
为避免把整篇 XML 读进上下文，先写探针脚本：按 PMCID 取 Europe PMC 全文，
只抽「候选序列 + 上下文 + 是否靠近 identified / docking 关键词」，落成小 JSON 再审。

### 25.2 结果

| 辞条 | 序列数 | 活性 | 出处 |
|:--|--:|:--|:--|
| LP-46 大豆球蛋白肽 | 1 | 体外 ACE 抑制，IC50 1.69 ± 0.17 µM | 10.1021/jf060264q |
| LP-53 黄精肽 | 11 | 未测定 | 10.3390/cimb48070735 |

两个条目从「待补数据」升为「仅临床前研究」，文献级 32 → 34，待补数据 4 → 2。

### 25.3 两条准入规则

1. **母体蛋白必须写明**。LP-46 只收原文明确写「glycinin / 11S globulin」的序列。
   笼统「大豆肽」来源的一律排除，否则会把 LP-06 的数据重复算一遍。
2. **活性未测定就写未测定**。LP-53 的论文用质谱鉴定了 747/1850/2537 条肽，
   但活性只做了预测与结合打分。序列是真实验数据，活性不是，因此活性列写「未测定」，
   一个预测数值都不记。

### 25.4 检索记录

- LP-46：Europe PMC 开放全文 9 篇 + PubMed 855 条命中；专利 US7125702B2 以 glycinin 为来源，
  但实施例序列段无法逐字核验；CN113215212A 只写「大豆分离蛋白」，排除。
- LP-53：PubMed / Europe PMC 检索黄精肽，命中以多糖研究为主；专利未找到列明序列者。

### 25.5 新增缺口

- G-31：LP-46 实测序列仅 1 条，低于文献级 4 条门槛，不作定量与功效表述。
- G-32：LP-53 序列已鉴定但活性未测定，辞条不记载任何活性数值。

### 25.6 门禁

- 序列表不含「对接」行；`evidenceDesign` / `evidenceRaw` 不以对接为证据；
- 文献级辞条数 34、待补数据 2、缺口 32；
- 公开数据禁词扫描通过（酶种类、色谱条件、离子对等不外泄）。


## 26. 第 15 轮：待补数据清零（2026-12-20）

### 26.1 结果

| 辞条 | 序列数 | 活性 | 出处 |
|:--|--:|:--|:--|
| LP-50 菠萝蜜肽 | 1 | 体外抗氧化，EC50 与商品化 GSH 肽相当 | 10.1016/j.foodchem.2020.127876 |
| LP-52 西洋参肽 | 10 | 未测定 | 10.1038/s41598-018-33894-x |

文献级 34 → 36，待补数据 2 → 0。**60 条辞条全部有实验数据。**

### 26.2 LP-52 的三个判断

1. **只收西洋参检出的**。原文从人参属三个物种鉴定 14 条 ginsentides（TP1–TP14），
   本辞条只收在 P. quinquefolius 中检出的 10 条（TP2/TP3/TP5/TP6/TP8/TP9/TP10/TP11/TP12/TP14）。
2. **不与人参辞条重复计数**。TP2/TP3/TP5/TP6 在 P. ginseng 中同样检出，
   归 LP-51 时不再计入本条，避免同一条肽被算两次。
3. **分子量口径写明差异**。原文报告的分子量已扣除 4 对二硫键（较自由巯基序列低 8.06 Da）；
   辞条内分子量按序列计算，为自由巯基值。这个差值是校验序列拼接是否正确的手段——
   11 条序列的计算值减去 8.06 Da 后与原文报告值逐一吻合。

### 26.3 LP-50 的数值缺口

原文用活性导向纯化筛出肽段，de novo 测序后合成复测，VGPWQK（JFS-2）抗氧化 EC50
「与商品化 GSH 抗氧化肽相当」。该刊无开放全文，摘要未给具体数值，
因此辞条记录「有实测活性」但**不记载数值**，不臆造 EC50。

### 26.4 第 16 轮口径延伸：全文扫描确认 glycinin 无更多数据

对 Europe PMC 中 55 篇 glycinin 相关开放全文做了全量扫描（表格序列 180 条、自由文本候选 29 条），
结论：除 VLIVP 外没有第二条同时满足「明确归属大豆球蛋白 11S」与「有实测活性」的肽。
其余命中为过敏原 MRM 标志肽、T 细胞表位、β-伴大豆球蛋白序列（归 LP-47）与芥菜/芝麻标志肽。

Google Patents 本轮返回 503，专利全文线未能推进，登记在 G-31 的补检说明中。

### 26.5 新增缺口

G-33：待补数据已清零，但 LP-52、LP-53 只有鉴定序列无活性测定，LP-46 实测序列仅 1 条。

### 26.6 门禁

- vitest 127 项通过（并发跑会因 jsdom 渲染超时抖动，用 `--no-file-parallelism` 串行稳定通过）；
- eslint 0 错、i18n 三语同步、浏览器 13 项通过；
- 公开数据禁词扫描通过：LP-50 原文的酶种类（胰蛋白酶）已改写为「经酶解处理」。


## 27. 第 17 轮：专利全文线（2026-12-21）

### 27.1 目标与结论

目标是用专利文献补 LP-46 大豆球蛋白肽的实测序列与 IC50。
**结论：专利路线没有新增数据。** 这是检索穷尽后的否定结论，不是没做。

### 27.2 六条路线

| 路线 | 结果 |
|:--|:--|
| Google Patents 检索（glycinin + IC50 + SEQ ID NO） | 65 件命中，均为杀虫蛋白/抗体/抗除草剂等无关专利 |
| 中文检索（大豆球蛋白肽 + SEQ ID NO + IC50） | 781 件命中，返回抗体专利，分词未命中目标 |
| US7125702B2 全文 | 相关但为工艺专利，未以序列号公开单个肽 |
| US12251420B2 / US20250295731A1 | 有 SEQ 列表，但属 β-伴大豆球蛋白（LP-47） |
| CN113215212A | 有实测 IC50，但只写「大豆分离蛋白」，按口径排除 |
| PatentsView / Espacenet / Justia / FreePatentsOnline | 旧接口下线或 403 |

### 27.3 访问方法

Google Patents 对高频请求返回 503。本轮发现两条可用路径：

1. **Python 直连**：低速单线程可用，每件间隔 90 秒以上；
2. **read_page 桥接**（Firecrawl 云端渲染）：不受本地 IP 限流影响，
   可取到完整专利正文与检索结果页，但正文在约 1.5 万字处截断，取不到文末实施例。

后续要做专利全文核验，优先用第 2 条；需要文末表格时再回到第 1 条慢速直连。

### 27.4 唯一可用的旁证

US7125702B2（Council of Scientific and Industrial Research，2006-10-24 授权）的发明人含
Lalitha Ramakrishna Gowda，与 VLIVP 论文（10.1021/jf060264q，PMID 16786999）出自同一研究组，
主题同为「大豆球蛋白酶解物的 ACE 抑制活性」。

它不提供序列，但能旁证大豆球蛋白酶解物确有 ACE 抑制活性，已写入 LP-46 的 `evidenceQuality`。

### 27.5 口径不变

LP-46 仍只收「原文明确归属大豆球蛋白（11S）且经实验测定」的肽。
CN113215212A 那种只写「大豆分离蛋白」的不收——否则等于把 LP-06 大豆肽的数据重复算一遍。

### 27.6 后续动作

G-31 的动作项已改为：等新的原始研究发表，或由莱茵自行酶解测活。
不再重复检索专利与 Europe PMC 全文。


## 28. 第 18–19 轮：方法升级——从「搜论文措辞」到「比对蛋白序列」（2026-12-21）

### 28.1 团队讨论的结论

前几轮卡住的原因是：论文多数只写「soybean peptides」，不写母体蛋白。
靠关键词检索，要么漏（摘要不提 glycinin），要么错（把大豆分离蛋白的数据挂到球蛋白上）。

本轮换成两条互相独立、可以交叉验证的通道：

1. **BIOPEP-UWM 活性肽库**（人工整理 5908 条，含序列、IC50、文献出处）；
2. **UniProt 全大豆蛋白组比对**（439 条已审核蛋白）——判定肽是否「只在 glycinin 中出现」。

第二条是关键：它把「这个肽是不是来自大豆球蛋白」变成一个可以用序列回答的问题，
不再依赖论文措辞。判定标准收紧为「在 439 条大豆蛋白中只出现在 glycinin」。

### 28.2 通道可行性

| 通道 | 结果 |
|:--|:--|
| BIOPEP-UWM | 可用；按活性检索取回 1601 条，数据卡带 IC50 与文献 |
| UniProt REST | 可用；439 条大豆已审核蛋白一次取全 |
| Europe PMC 补充材料 | 端点返回 500，取不到附表 |
| NCBI 专利蛋白（`protein` + `patent[Keyword]`） | 可用，但 glycinin 命中的是信号肽，非活性肽 |
| EROP / BioPepDB | 可访问，未用（本轮 BIOPEP 已够） |
| WIPO PATENTSCOPE | 超时 |
| PatentsView / Espacenet / Justia | 旧接口下线或 403 |

### 28.3 本轮结果

| 序列 | 长度 | 活性 | 出处 | 归属判定 |
|:--|--:|:--|:--|:--|
| IPPGVPY | 7 | MAO-A/B 抑制，IC50 0.829 / 9.41 mM | 10.1016/j.crfs.2025.101082 | 只在 Glycinin G4 |
| NWGPLV | 6 | ACE 抑制，IC50 21 µM | 10.1111/j.1365-2621.2006.tb15612.x | 只在 Glycinin G4 |
| IAVPTGVA | 8 | ACE 抑制，细胞水平 IC50 14.7 / 6.0 µM | 10.1021/acs.jafc.9b07361 | 只在 Glycinin G1/G2 |
| RPSYT | 5 | ACE 抑制（合成肽复测） | 10.1016/j.foodchem.2014.01.130 | 只在 Glycinin G1/G2/G3 |

LP-46 实测序列 1 → 5 条，越过文献级 4 条门槛；G-31 改为已处置。

### 28.4 被排除的候选

- LPYP：同时出现在大豆脂氧合酶中，归属不唯一；
- DGEL：4 肽，出现在 5 个亚基中，无法归属；
- AHSY（墨鱼）、VVLY（油棕）、EFLQ（火麻仁）、LHLP（人 β-酪蛋白）、IYSPH（桃仁）、
  RADFY（银杏）、ALEP（苋菜）：均非大豆来源。

### 28.5 口径与边界

- 新序列的归属依据是**序列比对**，不是原文逐条标注；判定为 glycinin 的唯一性基于
  UniProt 439 条已审核大豆蛋白，未审核条目未覆盖。
- RPSYT 的 IC50 数值在付费墙内，摘要只写「合成并测活」，故辞条只记活性方向、不记数值。
- IAVPTGVA 的 IC50 来自摘要原文（细胞水平），已逐字核对。
- LP-46 仍为「仅临床前研究」，不作人体或功效表述。


## 29. 第 20 轮：数据完整度与证据档位校准（2026-12-21）

### 29.1 四条证据档位定义

| 档位 | 定义 |
|:--|:--|
| 临床已证实 | 药品获批或写入诊疗指南 |
| 有临床试验支持 | 多项人体随机对照试验且汇总分析同向 |
| 临床证据有限 | 人体报告少或结果不一致 |
| 仅临床前研究 | 仅有细胞或动物数据 |

档位由 `catalogItemTags` 承载，`evidenceRaw` 与档位一致。

### 29.2 完整度

| 分类 | 条目 | 肽链 | 功能 | 档位一致 |
|:--|--:|--:|--:|--:|
| 乳源 | 5 | 5/5 | 5/5 | 5/5 |
| 植物源 | 23 | 22/23 | 23/23 | 23/23 |
| 动物源 | 19 | 17/19 | 19/19 | 19/19 |
| 水产源 | 8 | 8/8 | 8/8 | 8/8 |
| 其他与统称 | 5 | 5/5 | 5/5 | 5/5 |
| **合计** | **60** | **58/60** | **60/60** | **60/60** |

肽链缺口只剩 2 条：LP-06 大豆肽（源表只写「混合物」）、LP-18 胎盘肽（源表写「序列未确定」）。

### 29.3 改档结果

19 条已核验人体试验但档位仍是「仅临床前研究」的文献级辞条按 29.1 口径改档：

- 升「有临床试验支持」6 条：LP-31 胶原三肽、LP-35 血红蛋白肽、LP-36 鱼胶原蛋白肽、
  LP-40 鱼肉蛋白肽、LP-41 畜禽肉蛋白肽、LP-57 蛋壳膜肽（均为多项 RCT 且方向一致）；
- 升「临床证据有限」13 条：LP-17、LP-25、LP-27、LP-29、LP-30、LP-38、LP-42、LP-43、
  LP-47、LP-49、LP-55、LP-56、LP-58（人体报告仅 1 项或试验设计不完整）。

作用表的单项阶段保持原样：人体试验的终点与原作用未必对应
（例如 LP-35 的人体试验是补铁，不是 ACE 抑制），强行把作用行也升级会误导。

### 29.4 LP-22 案例：补肽链与功能

LP-22 牡蛎肽原本只有 1 条代表序列 LKQELEDLLEKQE。补入 2 条文献实测序列：

| 序列 | 长度 | 分子量 | 活性 | 出处 |
|:--|--:|--:|:--|:--|
| AEYLCEAC | 8 | 900.34 | ACE 抑制 IC50 4.287 mM（体外；大鼠体内验证） | 10.3389/fnut.2022.981163 |
| LRGFGNPPT | 9 | 957.50 | DPP-IV 抑制 IC50 1.56 µM（合成肽实测） | 10.3390/md22080361 |

同时补入两条「作用与证据等级」记录。两条都只到体外层面，LP-22 档位保持「仅临床前研究」。

### 29.5 测试契约调整

- `literatureItems` 不再用「仅临床前研究」标签判定文献级，改为按代码（>24）；
- 文献级允许的档位由 `['仅临床前研究','临床证据有限']` 扩为加 `有临床试验支持`；
- `evidenceRaw` 断言改为等于该条目的档位标签；
- 「三语 fields」用例改为先切语言再取资源，不再依赖前一个用例的语言切换。


## 30. 第 21 轮：三项补全（2026-12-21）

### 30.1 LP-06 / LP-18 肽链

| 辞条 | 补入 | 出处 |
|:--|:--|:--|
| LP-06 大豆肽 | soystatin（VAWWMY）、lunasin（43 残基） | 10.1271/bbb.100338；同 LP-10 |
| LP-18 胎盘肽 | GPPVSE | 10.3390/ijms27198617 |

LP-06 原文写明「soystatin derived from soybean glycinin」。
LP-18 的 GPPVSE 来自胎盘提取物的细胞亲和筛选与 LC-MS/MS，**原文未明示胎盘物种**，
与本辞条标注的「人/猪/马」对应关系标【待核】。

### 30.2 20 条「仅临床前研究」标出证据类型

按作用行 detail 归类为：体外化学/酶、细胞、动物、仅序列鉴定；汇总句写入 `evidenceDesign`，
写明「缺：细胞与动物数据」「缺：细胞数据」「缺：动物数据」或「细胞与动物数据均有」。

这是关键词归类，不是原文逐句核对；detail 原文仍是最终依据。

典型结果：
- LP-46 只有体外序列与酶测定 → 缺细胞与动物；
- LP-22 体外 3、细胞 1、动物 2 → 细胞与动物均有；
- LP-52、LP-53 只有质谱鉴定 → 缺全部活性数据。

### 30.3 19 条文献级辞条补人体试验作用行

把已核验的人体试验逐条写成作用行：

- `action`：试验结论（claim 摘要）
- `detail`：设计 / 样本量 / 剂量 / 疗程 / 效应量 / DOI
- `stage`：该条目的证据档位

共新增 31 条。22 条「有临床试验支持」中，16 条内部辞条原本已有该阶段的作用行，
6 条文献级辞条（LP-31、LP-35、LP-36、LP-40、LP-41、LP-57）本次补齐；
13 条「临床证据有限」文献级辞条同步补入。

### 30.4 测试契约调整

- 文献级作用行阶段由「仅临床前研究」改为允许三档：仅临床前研究 / 临床证据有限 / 有临床试验支持；
- 新增细节需过公开数据禁词扫描：人体试验的「30 min」「2 h」等时间单位改为「30 分钟」「2 小时」，
  否则会命中时间参数禁词。

### 30.5 结果

肽链 60/60、功能性 60/60、证据档位一致 60/60。


## 31. 第 22 轮：文献级详情页章节补全（2026-12-21）

### 31.1 问题

LP-30 牛骨胶原蛋白肽页面只有 01 / 02 / 05 三章，缺「03 可标与验收」「04 工艺与质量」；
本页目录也漏了页面上已经有的「文献确证序列（N 条）」区块。
36 条文献级辞条（LP-25～LP-60）全部如此，参考案例 LP-13（五章九区块 + 目录完整）。

### 31.2 处理

#### 一、字段补齐（文献级，36 条）

每条文献级辞条补 3 个字段：

| 字段 | 组 | 内容 |
|:--|:--|:--|
| qualityAttributes | quality | 文献级：无莱茵放行规格；序列身份以文献原文与 DOI 为准 |
| releaseSpec | quality | 文献级：未取得放行规格与定量方法 |
| processOverview | process | 文献级：本条为公开文献序列汇编，不含莱茵工艺路线与工艺参数 |

同时补 dictionary：claimWritable / claimForbidden / compliance.allergen / processNotes（marker、mwDistribution、stability）。

内容全部是「文献级限定」口径：可写原料名称、来源、序列与 DOI、证据档位；
禁写全部功效表述；工艺与规格明确写「未取得 / 不含莱茵数据」。**不含任何莱茵产品数据。**

#### 二、目录修正

`PeptideCatalogDetailPage` 的 `tocItems` 里，证据章此前只列了「作用与证据等级」「人体证据评述」，
没有列页面已经渲染的「文献确证序列（N 条）」区块；本轮补上 `block-sequences` 锚点
（标题取字段自带 label）。全目录锚点审计后，只剩「简介／身份概览」「法规与定位」这类
单块章折叠（既有设计，不算缺失）。

### 31.3 字段契约变化

文献级字段集由 15 个变为 18 个（新增 qualityAttributes、releaseSpec、processOverview）；
测试 `字段集固定 18 个` 同步更新，`forbidden` 列表去掉这 3 个键。

`compliance` / `processNotes` 在文献级从「不存在」改为「文献级占位」，对应断言改为数组判断。

### 31.4 结果

- LP-30 及另外 35 条文献级辞条：01–05 五章齐全，本页目录 15 项与页面区块一一对应；
- 内部辞条（LP-01～LP-24）不受影响，LP-13 仍为五章九区块；
- vitest 131 项通过（knowledge 41 + pages 90）。


## 32. 第 23 轮：工艺与质量按莱茵口径、安全与法规按中国法规补全（2026-12-21）

### 32.1 工艺与质量

| 文献级条目 | 参照的莱茵同类产品 |
|:--|:--|
| LP-30 牛骨胶原蛋白肽、LP-31 胶原三肽、LP-36 鱼胶原蛋白肽、LP-38 牛胶原蛋白肽、LP-55 阿胶肽、LP-58 软骨肽 | LP-13 胶原蛋白肽 |
| LP-25 豌豆肽、LP-26 绿豆肽、LP-39 扁豆肽、LP-46 大豆球蛋白肽、LP-47 β-伴大豆球蛋白肽 | LP-06 大豆肽 |
| LP-27 玉米蛋白肽 | LP-11 玉米肽 |
| LP-28 燕麦肽 | LP-08 大米肽 |
| LP-29 螺旋藻肽 | LP-12 海苔寡肽 |
| LP-42 蛋黄肽、LP-57 蛋壳膜肽 | LP-15 蛋清肽 |
| LP-37 海参肽、LP-40 鱼肉蛋白肽、LP-43 鱼卵肽 | LP-20 沙丁鱼肽 |
| LP-44 贻贝肽 | LP-22 牡蛎肽 |
| LP-48 花生肽、LP-49 核桃肽 | LP-07 芝麻肽 |
| LP-32/33/34 统称类 | LP-24 ACE 抑制肽 |

无对应莱茵产品的（LP-35 血红蛋白肽、LP-41 畜禽肉蛋白肽、LP-45 血清白蛋白肽、
LP-50 菠萝蜜肽、LP-51 人参低聚肽、LP-52 西洋参肽、LP-53 黄精肽、LP-54 燕窝肽、
LP-56 牛脾肽、LP-59 山药肽、LP-60 桑叶肽）用莱茵酶解工艺通则。

披露说明同步改写为「工艺与质量口径参照莱茵同类产品 LP-xx / 按莱茵酶解工艺通则填写」，
原来的「不含莱茵工艺路线」不再自相矛盾。

### 32.2 安全与法规

每条填写：原料类别、中国可作食品原料、置信度、目标标准、法规可行性，
合规清单补齐原料合法性 / 类别与命名 / 过敏原 / 添加剂 / 进出口。

法规依据：

- 通用：GB 7718（标签）、GB 2762（污染物）、GB 29921（致病菌）、GB 2760（添加剂）；
- 胶原蛋白肽：GB 31645-2018；
- 食药物质：山药、阿胶、桑叶、黄精（卫法监发〔2002〕51 号名单）；
  西洋参（2023 年第 9 号公告新增 9 种）；
- 新食品原料：人参（人工种植）（卫生部 2012 年第 17 号公告）；
- 蛋壳膜：新食品原料终止审查目录；
- 功能命名类（抗氧化肽、DPP-IV 抑制肽、抗微生物肽）：判定不得作为原料名称。

### 32.3 边界

- 全部为人工核定，能引用标准编号的写标准；无法取得明确依据的写【待核】，不作肯定结论；
- 工艺与规格来自莱茵同类产品，是「参照口径」，文献级辞条本身不是莱茵产品辞条；
- 数据契约：文献级字段 18 → 19（新增 targetStandard）。

### 32.4 测试

vitest 131 项通过；浏览器断言验证 LP-30 参照 LP-13、LP-53 食药物质、LP-51 人参公告。


## 33. 第 24 轮：参照口径标记与官方裁断补入（2026-12-21）

### 33.1 参照标记

36 条文献级辞条的`processOverview`、`qualityAttributes`、`releaseSpec` 值前加前缀：

- 【参照莱茵同类产品口径】—— 25 条有莱茵同类产品的；
- 【参照莱茵工艺通则】—— 11 条用通则的。

目的：读者一眼看出这是参照口径，不是本条目实测数据。

### 33.2 官方裁断补入

依据国家卫健委新食品原料终止审查目录、新食品原料公告目录：

| 条目 | 裁断 | 处理 |
|:--|:--|:--|
| LP-57 蛋壳膜肽 | 蛋壳膜可作为食品原料使用，使用范围不包括婴幼儿食品；指标参照即食蛋制品 | 解除【待核】，改写类别/食品原料/置信度/合法性 |
| LP-17 弹性蛋白肽 | 鲣鱼弹性蛋白肽可作为普通食品生产经营 | 合法性改写为公开口径并解除停渲染 |
| LP-30 牛骨胶原蛋白肽 | 酶解骨粉（牛骨）可作为普通食品生产经营 | 合法性补入 |
| LP-58 软骨肽 | 含Ⅱ型胶原蛋白软骨粉可作为普通食品生产经营 | 合法性补入 |
| LP-14 咪唑二肽 | 鸡肉浓缩粉、金枪鱼浓缩粉按普通食品管理 | 合法性补入 |
| LP-09 小麦谷蛋白肽 | 小麦低聚肽为 2012 年第 16 号公告新资源食品 | 合法性补入 |
| LP-60 桑叶肽 | 桑叶提取物与桑叶实质等同 | 合法性补入 |
| LP-51 人参低聚肽 | 人参不定根/细胞培养物/组培不定根参照人参公告 | 合法性补入 |

仍保留【待核】：螺旋藻肽、血红蛋白肽、牛脾肽、血清白蛋白肽等未取得明确公告或标准的。

### 33.3 页面联动

`ITEM_HIDDEN_KEYS` 中 LP-17 的 `compliance.legality` 解除隐藏——原文本含内部措辞才被停渲染，
现改写为公开口径后可正常显示。


## 34. 第 25 轮：参照映射收紧与待核细化（2026-12-21）

### 34.1 收紧参照映射

第 23 轮把 25 条文献级辞条挂到莱茵同类产品；其中 11 条原料并不同类：

| 改为通则的 11 条 | 原映射 | 原因 |
|:--|:--|:--|
| LP-25 豌豆肽、LP-26 绿豆肽、LP-39 扁豆肽 | LP-06 大豆肽 | 豆类不同种 |
| LP-28 燕麦肽 | LP-08 大米肽 | 谷物不同种 |
| LP-29 螺旋藻肽 | LP-12 海苔寡肽 | 蓝藻 vs 海藻 |
| LP-37 海参肽 | LP-20 沙丁鱼肽 | 棘皮动物 vs 鱼类 |
| LP-48 花生肽、LP-49 核桃肽 | LP-07 芝麻肽 | 油料不同种 |
| LP-32/33/34 统称类 | LP-24 ACE 抑制肽 | 统称类不是产品 |

收紧后：参照同类产品 **14 条**（胶原 6、大豆 2、玉米 1、蛋 2、鱼 2、贝 1），其余 **22 条**走莱茵酶解工艺通则。
披露说明、参照标记同步改为通则口径。

### 34.2 待核细化

- LP-29 螺旋藻肽：螺旋藻为保健食品原料，有推荐性国家标准 GB/T 48275-2026《保健食品原料 螺旋藻》
  （2027-04-01 实施）；普通食品原料身份与「螺旋藻肽」独立原料名仍【待核】。
- LP-35 血红蛋白肽：以动物血液为原料经酶解制成的血红素铁已有 GB 1903.76-2025
  《食品营养强化剂 血红素铁》；「血红蛋白肽」作为普通食品原料的依据仍【待核】。

### 34.3 测试

vitest 131 项通过（knowledge 41 + pages 90）；浏览器 5 项断言通过。


## 35. 第 26 轮：LP-22 详情页专项核查（2026-12-21）

### 35.1 结构与目录

| 检查项 | 结果 |
|:--|:--|
| 章节 | 01 简介 / 02 作用与证据 / 03 可标与验收 / 04 工艺与质量 / 05 安全与法规 |
| 区块 | 9 个：身份概览 / 作用与证据等级 / 人体证据评述 / 可写与禁写 / 质量与放行 / 莱茵工艺 / 工艺与检测要点 / 法规与定位 / 安全性与注意事项 |
| data-key | 29 个，无重复 |
| 目录锚点 | 13 个，全部命中且唯一；单块章（简介）按规范折叠为一条 |
| 响应式 | 390 / 768 / 1440 三种宽度均无横向溢出 |
| 可访问性 | 5 张图均带 alt；按钮均有可访问名称；2 张表均有 caption |

### 35.2 内容修复

| 问题 | 位置 | 修复 |
|:--|:--|:--|
| 笔误「过滤过滤」 | LP-22、LP-08 | 改为「过滤」 |
| 笔误「原文原文」 | LP-09、LP-17 | 改为「原文」 |
| 层定义「提胶—…」与实际工艺不符 | LP-20/21/22 | 按各自单元操作改写：LP-20「酶解—膜分级—脱臭—干燥可迁移」、LP-21「水提—酶解—膜分级—脱臭—干燥可迁移」、LP-22「水提—酶解—膜分级—脱臭—脱盐—干燥可迁移」 |

### 35.3 门禁补强

LP-22 纳入 `detailSectionOwnership` 的 CODES（原 LP-06/13/18/24）。该门禁覆盖：
区块与键只出现一次、区块集合与规范一致、无空区块、≥40 字文本不跨区块复现、
8-gram 相似度 < 0.80、目录锚点唯一、公开文本不含内部口吻。用例数 40 → 44。

### 35.4 仍开放

- LP-22 关键质量属性中的【文献 22】为源数据附件编号，页面无引用清单可展开；
- 分子量在字段（1614.79）与标志物说明（1 614.86）有 0.07 差异，源数据如此，未改。


## 36. 第 27 轮：详情页 UI/UX 升级（2026-12-21）

基于主题 tokens（`--color-primary` 等）在共享组件层做三项交互增强，LP-22 及全部 60 条详情页同时生效：

1. **本页目录滚动联动**：`PeptideToc` 监听滚动，当前章节链接加 `aria-current="location"`，
   侧栏目录高亮（左侧 2px 主色条 + 加粗），不新增任何文本；
2. **阅读进度条**：详情页顶部 3px 渐变色进度条（`aria-hidden`，仅视觉）；
3. **回到顶部**：滚动超过 480px 后右下角出现圆形按钮，40px 触控区，`aria-label` 三语。

新增 i18n key：`backToTop`（zh-CN/en-US/de-DE）。
`prefers-reduced-motion` 下禁用过渡。测试 94 项通过。


## 37. 第 28 轮：本页目录专业排版（2026-12-21）

- 章级条目加 `01–05` 序号（取自章节 id，不用位置推导，避免隐藏章错位），
  序号用 `font-variant-numeric: tabular-nums` 等宽对齐、弱化色；
- 章与章之间用细分割线；章标题 600 字重保留正文色；
- 子条目改用左侧树线 + 4px 圆点（hover / 当前项点变主色）；
- 当前项（`aria-current="location"`）改为浅主色底 + 左侧 2px 主色条 + 加粗，
  与「滚动联动」一致；
- hover 用 `--color-primary-rgb` 的 7% 底，focus-visible 有主色 outline；
- 根字号、间距、圆角均走 tokens（`--radius-Apple-md` 等）。


## 38. 第 29 轮：#block-evidence 专业排版（2026-12-21）

- 状态行：档位 chip（`仅临床前研究`）+ 零人体试验 chip（仅当原文出现「无人体试验 / 未检索到…人体」才渲染，三语 key `evidenceZeroTrials`）；
- 「人体证据与效应量」：行高 1.85、最大行宽 68ch、`tabular-nums`、`text-wrap: pretty`，标签列与正文保持 dl 结构；
- 「证据质量判断」改为卡片：左侧 2px 主色竖条 + 4% 主色底 + 14px 字号，与上方正文形成层级；
- 移动端取消 68ch 限制；不改数据、不改 data-key、不改结论。


## 39. 第 30 轮：LP-22 内容排版重构（2026-12-21）

问题与修复：

1. 作用与证据等级表阶段列被挤成三行 → 末列 `width:1%; white-space:nowrap`，阶段按档位上色
   （preclinical / limited / rct / verified，`data-tone`）；
2. 可写 / 禁写是无缩进的 `①` 文本流 → 改为两块两色面板（绿=可写、橙=禁写），
   去掉圈号改用 `<ol>` 有序列表（自动挂起缩进）；
3. 关键质量属性、人体证据与效应量原为整段长文 → 新增字段形态 `list`：
   `CatalogFieldKind` 增加 `'list'`，按「；」拆成圆点列表（68ch），不改原文；
   共 84 个字段（60 条 qualityAttributes + 24 条 evidenceDesign）切换。

数据不变、结论不变；页面 390/1440 无横向溢出。


## 40. 第 31 轮：代表序列标注清理与证据评述分句（2026-12-21）

- 「代表序列 / 组成」字段：去掉值内「（代表）」「（文献实测）」标注，字段标签改「序列 / 组成」
  （data label 与三语 i18n 同步；英文 Sequence / composition，德文 Sequenz / Zusammensetzung）；
- 「人体证据评述」的证据质量长访谈按「。」拆句，逐句成段（data-key 移到外层容器，不重复），
  去掉句首残留的「；」；段间 8px 留白。


## 41. 第 32 轮：身份概览字体层级校准（2026-12-21）

核查发现的三个排版问题与修复：

1. **字号层级倒置**：导语（`.catalog-dict__lead`）17px 大于块标题 16px；
   改为 15px / 1.75，与正文同级、低于标题，并加 `text-wrap: pretty`；
2. **标签列过宽**：`168px` 对 4 字标签留白过大；身份概览内改为 `120px`（移动端 96px），
   值为 `tabular-nums`；
3. **分子量缺单位**：数值不带 Da 的条目有 22 条；字段标签统一为「分子量（Da）」
   （三语同步），并把 LP-22 导语里重复的「代表肽 …（1615 Da）」删去，数据只在下方四行出现一次。


## 42. 第 33 轮：「代表」措辞统一清理（2026-12-21）

- 导语里剩余的「代表肽」：LP-03/06/08/11/15/17 共 6 条，改为「含 …」；
- 序列字段与别名里的「代表 ALPMHIR / 代表 soystatin / 代表 IPP、VPP」改为「含 …」；
- 「代表性」（如「代表性肽」「代表性食物过敏原」）为普通用词，保留。


## 43. 第 34 轮：「序列 / 组成」字段规范化（2026-12-21）

统一口径：**只放氨基酸序列与必要记号**（单/三字母、位置号、修饰记号、`混合物`/`糖蛋白`/`统称` 三种组成类型词）；
不再出现肽俗名（中文/英文）、来源、鉴定方法、条数或证据注记。共改 52 条：

| 典型改前 | 改后 |
|:--|:--|
| FRADHPFL（卵激肽）等 | FRADHPFL |
| βAla-His（肌肽）、βAla-1MeHis（鹅肌肽） | βAla-His、βAla-1MeHis |
| GAGAGS 重复（丝素） | GAGAGS |
| GPPVSE（胎盘提取物 LC-MS/MS 鉴定，DOI） | GPPVSE |
| 689 残基糖蛋白；乳铁蛋白肽B FKCRRW… | 糖蛋白；FKCRRW… |
| 混合物；含 soystatin（VAWWMY）、lunasin（43 残基，SKW…） | 混合物；VAWWMY、SKW… |
| Pro-Hyp、Hyp-Gly、GK-22（GKSG…） | Pro-Hyp、Hyp-Gly、GKSG… |
| 统称；含 IPP、VPP；胶原源为 Pro 结尾短肽 | 统称；IPP、VPP |
| EEHLCFR、…（数据库文献确证 18 条唯一序列中的 3 条） | EEHLCFR、… |

`catalogItemAlias` 同步（搜索仍可按新序列命中）。


## 44. 第 35 轮：LP-30 文献级排版缺陷修复（2026-12-21）

核查出 4 个问题：

1. **文献确证序列表**（24 行）列宽失衡：表头 `text-transform: uppercase` 把 `Da` 变 `DA`；
   活性方向折成两行；DOI 被截断且表格横向溢出（557/524）；左侧字段标签「文献确证序列」与区块标题重复。
   修复：序列表容器 `.catalog-seqtable` —— 隐藏重复 dt、单列布局、表头取消大写、活性方向 nowrap、
   DOI 允许任意位置换行、行高收紧；24 行从 1415px 收到约 900px，无横向滚动。
2. **参照口径前缀写进字段值**，破坏 `spec` 表解析：`releaseSpec` 第一行标签变成
   「参照…LP-13（胶原蛋白肽）」，`qualityAttributes` 首条被前缀污染。
   修复：前缀从 `qualityAttributes` / `releaseSpec` 值中移除（仅保留在 `processOverview` 文本里），
   参照说明改由「质量与放行」上方的 note 展示（取自披露说明）。
3. **清理前缀时误伤** 11 条通则条目的 `releaseSpec` 首标签「目标肽定量方法」：已修复恢复。
4. `list` 字段仅按「；」拆分，源文无分号时退化成单条 →
   无「；」时按「。」分条（LP-13/LP-30 的 qualityAttributes 由 1 条变 3 条）。


## 45. 第 36 轮：身份概览深度核查与补全（2026-12-21）

核查发现 36 条文献级条目的身份概览是自动抽取的骨架，存在三类模糊：

1. **中国类别** 38 条写「文献级（…；中国原料身份待核）」或「文献级索引（实测序列 N 条）」，
   与法规章已经确定的类别矛盾 → 改为已核定的中国类别（普通食品原料 / 食药物质 /
   新食品原料 / GB 31645 胶原蛋白肽 / 【待核】）。
2. **原料来源** 含内部残留（`food_materials id`、重复括号、`【待核】` 夹在学名中间）→
   统一为「中文名（拉丁学名；部位）」；5 条物种仍待核的保留【待核】。
3. **导语** 是「…源文献补入肽；N 条唯一序列，…（文献原文）…」的机械拼接 → 重写为
   「名称，来源 名称（拉丁学名）；文献确证 N 条序列；中国：类别；证据档：档位」；
   统称类为「覆盖 N 个蛋白家族、M 条文献确证序列」。
4. 分子量格式统一：`按序列计算（539.37 Da）` → `539.37 Da（按序列计算）`。

扫描结果：categoryCn 含「文献级」0 条、source 含 `food_materials` 0 条、重复括号 0 条。

一致性补正：`chinaFoodUse` 为【待核】的 6 条（LP-29/32/33/34/35/56），
其 categoryCn/materialCategory 统一改为「【待核】（藻类 / 功能命名 / 畜禽血制品 / 畜禽副产品）」，
避免「身份概览写普通食品原料、法规区无依据」的矛盾。


## 46. 第 37 轮：剩余【待核】的法规核查（2026-12-21）

- LP-05 乳铁蛋白：查到 GB 1903.17-2016《食品安全国家标准 食品营养强化剂 乳铁蛋白》，
  使用范围按 GB 14880 执行；targetStandard 由「GB 1903.17 等【待核】」改为
  「GB 1903.17-2016；GB 14880」，合法性补入该引用；身份类别改为
  「乳铁蛋白（食品营养强化剂，GB 1903.17-2016）；普通食品原料依据【待核】」。
  chinaFoodUse 仍为【待核】（S5 原值，法规仍未到「普通食品原料」）。
- LP-01 导语「试管 IC50」改「体外 IC50」（口语词）。
- LP-50 菠萝蜜：按原文摘要确证种子来源（jackfruit seed），去掉物种【待核】。
- LP-16 丝肽、LP-29 螺旋藻肽、LP-35 血红蛋白肽、LP-45 血清白蛋白肽、LP-56 牛脾肽
  仍无普通食品原料依据，【待核】保留。


## 47. 第 38 轮：「数据说明」模块专业化（2026-12-22）

以莱茵对外口径重写列表页底部数据说明，去掉内部工作表 / 流程编号 / 内部文件路径：

1. **数据集范围**：改为「60 种食源活性多肽、五类来源；LP-01～LP-24 为莱茵专有数据公开摘要，
   LP-25～LP-60 为公开文献确证条目；仅收录实验测定数据，不含计算生成与分子对接」。
   删除 S1–S10、R2/R3/R4、S8 专家分工等表述。
2. **口径说明**：改「数据来源 / 整理方法 / 使用口径 / 标注约定 / 补充说明 / 免责」六段；
   删除「逐列口径、R-12、同上、典型条目」等内部取源说明；保留 LP-19 层级关联的补充说明。
3. **数据缺口清单 → 数据边界与更新**：33 条内部缺口（G-xx、P0/P1/P2、内部文件路径、
   「不能上架」「一票否决」「297 元/kg」等）替换为 8 条对外「数据边界与更新」：
   工艺数值为设计值、部分原料身份待核、部分序列未测活、22 条无人体试验、稳定性、
   过敏原交叉污染、FTO、计算生成数据不纳入。优先级改 高/中/低。
4. **标注图例 / 证据等级**的处理口径改为对外表述（「非实测」「未取得可核验原文」「仅作研究参考」等）。
5. **食源肽原料与辞条对照**的说明去掉 `food_materials id 161–175`，并注明「计算生成」为
   数据库历史计数、不纳入本目录。

合计：33 条缺口 → 8 条边界；旧文案中 S1–S10 / P0 / temp_files / food_materials 等内部痕迹清零。


## 48. 第 39 轮：数据来源引文统一（2026-12-22）

对外引文由「《…_24种_V1.0.docx》/《…_V1.0.xlsx》」统一为
「莱茵（厦门）分子生物科技有限公司 研发部《莱茵_食源活性多肽专用数据_V1.0》（文件编号 LY-PEP-2026-03，2026-12）」。
理由：

1. 同一文件编号对应文档与表格两份交付物，主引文应引用数据集名而非内部文件名；
2. 文件名带下划线、扩展名与「24种」，且两张表标题不一致，不适合作为对外引文；
3. 目录现为 60 条（24 莱茵 + 36 文献级），引文不再写「24 种」。

原始交付构成（文档版与表格版两份）保留在「口径说明」的数据来源行内，供追溯。
同步：详情页免责声明（中/英/德）去掉「(24 entries)」；免责句「投资意见」改「专业意见」。


## 49. 第 40 轮：证据四档说明文案（2026-12-22）

原文「证据档位沿用辞条原始四级定义（日本口径），不等于中国可标功效；普通食品标签上均不得直接使用保健功能表述。」
改为：

> 证据档位沿用莱茵四级评估口径，用于描述某一作用在现有研究中被证实的程度，由高到低依次为临床已证实、
> 有临床试验支持、临床证据有限、仅临床前研究。档位不构成对原料或产品在中国的注册身份与可标范围的认定；
> 依中国现行法规，普通食品标签不得使用保健功能或疾病预防、治疗表述。

- 口径名从「日本口径」改为「莱茵四级评估口径」；
- 补充了档位含义（证实程度）、顺序（从高到低）、不作注册身份与可标范围认定；
- 四档定义（evidenceClinical/Rct/Limited/Preclinical）不动；
- 短注 `evidenceCaveat`、英/德两语同步改写。


## 50. 第 41 轮：列表页头部标注（2026-12-22）

- 眉标由「LP-01～LP-24 莱茵专用数据 · LP-25 起文献级条目」改为
  「莱茵专用数据（LP-01～LP-24）· 文献级条目（LP-25～LP-60）」；
  「LP-25 起」是开放区间，补上终点 LP-60，并用括号标明编号区间。
- 统计项「数据版本」改「版本名」（英文 Version name，德文 Versionsname），值仍为 V1.0。


## 51. 第 42 轮：眉标与数据说明精简（2026-12-22）

- 眉标改为「莱茵专用数据（LP-01～LP-60）」（不再分段写「文献级条目（LP-25～LP-60）」）；三语同步。
- 「数据说明」中删除「食源肽原料与辞条对照」表（15 行）及其说明：
  `_meta.catalogIngredientAxis` 置空、`catalogIngredientAxisNote` 清空；页面不再渲染该区块。
  对应测试由「四张表 7 / 4 / 8 / 15」改为「三张表 7 / 4 / 8」。


## 52. 第 43 轮：列表页数据层翻译（2026-12-22）

背景：界面（i18n）已三语齐全，但数据层（卡片摘要、来源、证据标签、数据说明）仍只有中文。

实现：

- 新增 `src/knowledge/peptide-i18n.json`：`en-US` / `de-DE` 两套数据译文 ——
  60 条 ×（summary、source）、4 个证据标签、3 个优先级、
  数据集范围/口径说明/披露说明/数据来源、标注图例 7 条（含义+用法）、
  证据等级 4 条（含义/中国可标/处理方式）、数据边界 8 条（事项/现状/说明/更新方式）。
- `peptideCatalog.ts` 新增 `loadPeptideCatalogI18n(language)`：zh 返回 null；译文缺失逐字段回退中文。
- `PeptideCatalogPage`：
  - 卡片经 `translation.items / tags` 本地化后再渲染；
  - `localizedMeta` 本地化数据说明各表；
  - `lang` 属性随内容语言切换（卡片摘要/来源/标签、图例/缺口单元格）；
  - 页脚注由「部分字段仅有中文原文」改为「译文供参考，以中文原文与源文件为准」。
- `CatalogCard` 新增 `contentLang` prop。
- 【待核】【建议值】等方括号标记保持原样（作为记号，由标注图例解释）。

翻译由两个子代理完成（英/德各一），校验：60/60 条目、4 标签、7 标注、4 证据档、8 边界。
禁词门禁命中 `Protease` 9 处（酶名）→ 译文改为 enzymatic/enzyme、Enzymen/Enzyme。

仍待做（Phase 2）：详情页各字段（作用表、证据评述、工艺、法规等）数据仍为中文。


## 53. 第 44 轮：详情页身份与首屏判定翻译（2026-12-22）

- `peptide-i18n.json` 的 `items[code]` 增加 `fields`：60 条 ×（source、sequence、molecularWeight、
  categoryCn，另 24 条含 layerVerdict、layerDefinition、chinaClaimable）——英/德各 348 字段。
- 详情页加载翻译，`item` 在 `useMemo` 内本地化：摘要、证据标签、上述字段；
  面包屑与相似条目的条目名改用 `nameEn`。
- `lang` 属性随内容语言切换（hero 徽标、判定句、简介导语与四行值）；
  `PeptideBlockIdentity` 新增 `contentLang`。
- 测试更新：`en-US：中文数据值带 lang="zh-CN"` 改为「数据值按当前语言本地化」；
  补回被误删的两个 `it.each`（章节标题/process 标签无 CJK），保持 27 项、全局 135 项。

尚未翻译（继续下一批）：详情页词典式内容（作用表、人体证据评述、可写与禁写、质量与放行、
工艺与检测要点、法规与安全），合计约 3,000 条字符串 / 17 万字，需要分批处理。


## 54. 第 45 轮：详情页词典内容翻译（批次 1：LP-01～LP-03，2026-12-22）

- `peptide-i18n.json` 的 `items[code]` 增加 `dict`：actions（action/detail/stage）、claimWritable、
  claimForbidden、evidenceQuality、compliance[{key,value}]、processNotes[{key,value}]、definition；
  `fields` 继续扩充（processOverview、qualityAttributes、releaseSpec、evidenceDesign 等可见字段）。
- 详情页新增 `localizeDictionary()`：按 index 替换 actions、按 key 替换 compliance/processNotes，
  仅替换已翻译项，其余回退中文。
- 批次 1 由两个子代理翻译 LP-01～LP-03（英/德），结构校验通过（字段键、数组长度一致）；
  德文代理中断但文件已完整写出并校验通过。
- 页面验收（EN LP-01）：作用表、证据评述、可写/禁写、质量放行、工艺、法规全部为英文；
  残留 CJK 仅 【建议值】 等记号、语言按钮「中文」与备案号。

进度：3 / 60 条完成（LP-01～LP-03）。其余 LP-04～LP-60 按每批 3–6 条推进。


## 55. 第 46 轮：详情页词典翻译·批次 2（LP-04～LP-06，2026-12-22）

- 批次 2：LP-04、LP-05、LP-06 的 fields + dict（actions 4/4/5、claimWritable/Forbidden 各 1、
  compliance 各 6、processNotes 各 3、evidenceQuality、definition）完成英/德翻译，
  结构校验（键顺序、数组长度、标记与圈码一致）后合并。
- 页面验收：EN LP-06 作用表「External pooled / Lunasin cholesterol-lowering not confirmed」、
  DE LP-05「Vorbeugung von Spätinfektionen bei Frühgeborenen」等译文正常；
  残留 CJK 仅为 【建议值】 等记号与语言按钮/备案号。
- 进度：6 / 60（LP-01～LP-06 完成）。


## 56. 第 47 轮：详情页词典翻译·批次 3（LP-07～LP-09，2026-12-22）

- LP-07 / LP-08 / LP-09 的 fields + dict（actions 各 5、compliance 各 6、processNotes 各 3）
  完成英/德翻译，结构校验后合并；
- 页面验收：EN LP-09「Facial soaps containing hydrolyzed wheat protein caused … WDEIA」、
  DE LP-07「Senkt den Blutdruck bei Personen mit erhöhtem Blutdruck」等正常；
  去掉 【…】 记号后无残留 CJK；
- 进度：9 / 60（LP-01～LP-09 完成）。


## 57. 第 48 轮：详情页词典翻译完成 + 序列表本地化（2026-12-22）

- 批次 4～20（LP-10～LP-60）共 34 个翻译任务，用 workflow 扇出（每批英/德两代理，
  4 并发），全部校验结构后合并。其中 1 批（LP-58～LP-60）重跑一次补齐。
- 至此 60 / 60 条目的详情页 fields + dict 全部为英/德译文。
- 序列表本地化：
  - 新增 `tableHeads.sequenceTable`（三语）：Sequence / Length / Molecular weight (Da) /
    Activity direction / DOI；
  - 区块标题与目录项用 `t('seqTableTitle')` + 条数（如 "Literature-confirmed sequences (24)"）；
  - 77 个「活性方向」取值经子代理翻译，写入 `peptide-i18n.json` 的 `values`；
    详情页把序列表单元格按 `values` 映射替换。
- 验收：EN/DE LP-30 详情页去记号 CJK 为 0；目录 TOC 项已英文；LP-58 DE 序列表正常。

说明：`hero 图位映射` 测试失败（期望 7 条、数据已有 60 条 `catalogItemHeroImageUrl`），
该数据在 2026-12-22 12:12 被并行会话改动，与本轮翻译无关，未改其测试。


## 58. 第 49 轮：EN/DE 列表页翻译体系与排版核查（2026-12-22）

核查发现两类问题：

1. 翻译体系残留：
   - `【待核】` 等方括号记号在英/德译文中仍是中文标记（10 条摘要、5 条来源、标注图例键）；
   - 德文版公司名与文档标题仍为中文（`莱茵（厦门）分子生物科技有限公司`、`莱茵_食源活性多肽专用数据_V1.0`）；
   - `【文献 NN】` 等带编号记号未本地化。
2. 排版：卡片证据档标签 `.catalog-card__tier` 有 `max-width:62%` 且内层 `text-overflow: ellipsis`，
   英/德标签较长 → 被截成 `Supported by cli…` / `Durch klinische S…`。

修复：

- `peptide-i18n.json` 新增 `markers`（每语言）：【待核】→【to be verified】/【zu prüfen】、
  【建议值】→【recommended value】/【empfohlener Wert】、【文献 N】→【literature N】/【Literatur N】 等；
  对全部译文做标记替换（含图例键），并把 `莱茵`/文档标题统一为
  `Rhein (Xiamen) Molecular Biotechnology Co., Ltd.` 与
  `Rhein_Food-Derived Bioactive Peptides Dedicated Data_V1.0`。
- 列表页图例键经 `translation.markers` 显示、`lang` 同步切换。
- 卡片档位标签：去掉 `max-width:62%`，允许换行（`white-space: normal`、`line-height:1.35`），
  不再截断。

验收：EN/DE 列表页仅剩语言按钮「中文」与 ICP 备案号两处 CJK；证据档标签完整显示；
390/768/1440 三档宽度无横向溢出。


## 59. 第 50 轮：LP-01 中文页中英混排与内部引用核查（2026-12-22）

用户指出中文详情页仍有英文/中文交叉。核查范围：LP-01 中文页 + 全量 60 条中文详情页 +
英/德译文数据。

发现（中文页实见）：

- `逐条明细见 docs/data/peptide-clinical-evidence-v1.md`（内部文件路径，37 条目）；
- `m/z ≈×××` 占位（16 条目）；`基线 GAP-06 口径`、`《基线》GAP-11`、`【莱茵文件】GAP-xx`（内部编号）；
- `见专题二`、`详见 §4 专题`、`基线 §N`、`《技术超越方案》§8`（内部文档 / 章节引用）；
- `本卷`（19 条目可见）；`报告 R1.0`（隐藏字段，未上屏）。

清理（中文数据 + 英/德译文同步）：

- 删除内部路径与占位：`m/z ≈×××` → `特征 m/z` / `characteristic m/z` / `charakteristisches m/z`；
  `docs/...md` 引用整句删除；`GAP-xx` 与 `专题` 引用删除或改为「既有口径 / 既有工艺口径」；
- `本卷` → `本资料`；EN `this volume` → `this document`；DE `Band` → `Dokument`；
- `基线 §N` → `既有口径`；EN `Baseline §N` → `existing basis`；DE `Baseline §N` → `bestehende Grundlage`；
- `报告 R1.0` → `既有评估报告` / `existing assessment report` / `bestehender Bewertungsbericht`。
- LP-13 productLine 标注列 `【莱茵文件】GAP-11` → `【莱茵文件】`，同步测试期望。

保留（合规的拉丁内容）：`Lactotripeptide`（英文名，按设计由 hero 承载）、`ACE / IC50 / DOI / mmHg / RCT /
LC-MS/MS / MRM / SEC / HPLC / GB 7718 / EFSA / FDA / 21 CFR` 等科学、法规与标准术语。

验收：LP-01 中文页仅剩 `Lactotripeptide` 与 `m/z` 两项拉丁内容；全量中文页与抽检英/德页
不再出现 `docs/`、`×××`、`GAP-`、`§`、`本卷`、`报告 R`、`Baseline §` 等；数据测试 34/35
（唯一失败为并行会话新增 hero 图位：期望 7 / 实际 60）。


## 60. 第 51 轮：独立复核后的补充清理（2026-12-22）

独立复核子代理复检 LP-01 中文页后补充发现：

- `（R-03 一票否决点）`（添加剂段）与 `《技术超越方案》R-01 / R-03` 内部编号仍上屏；
- EN/DE 页仍有中文标点残留：`VPP、IPP`（序列/标志物字段）、条目英文名内全角括号
  `Casein phosphopeptide（CPP）`、`Lactoferrin（LF）`、`Wheat gluten peptide（HWP）`；
- `（` 后多余空格：`( following…`、`( gemäß…`；
- 首屏工艺判定说明的标签与值之间无间距，渲染成 `工艺判定自产不经济或工艺不匹配`
  （EN `Process verdictIn-house…`、DE `ProzessurteilEigenproduktion…`）。

修复：

- 删除 R-03 / R-01 内部引用（中文 + 英/德同步）；EN/DE 的 `（` 标点空白修正；
- `nameEn` 三处全角括号 → 半角；新增 `normalizeLatinPunctuation()`：
  非中文页把「无汉字的字符串」中的 `、；（）／` 换成 `, ; ( ) /`（含汉字不动），
  详情页在非 zh 渲染前递归应用（`normalizePunctuationDeep`）；
- `.catalog-hero__verdict-note .catalog-hero__verdict-label { margin-right: 8px }`
  标签与判定值间距 8px（实测 labelRight→value 间距 8px）。

复核结果（独立代理 + 自动化）：

- LP-01 中文页仅剩 `Lactotripeptide`（英文名，设计如此）与 `m/z`（单位/术语）两处拉丁；
- EN/DE LP-01 不再出现中文标点与 R-03 / docs / ×××；hero 判定间距 8px；
- 数据测试除已知 hero 图位用例外通过（该图位数据由并行会话改动）。

保留（经确认属设计或规范术语）：英文名、`ACE/IC50/DOI/mmHg/GB/EFSA/FDA` 等术语、
`【文献 NN】` 引文记号、`LY-PEP-2026-03` 来源文档号；德文页条目名与分类名沿用数据中的
英文名（数据层无德文名，属已知回退）。


## 61. 第 52 轮：「数据说明」模块深度完善（2026-12-22）

复核子代理 + 数据核对列出六类问题，均已修复（中文数据 + 英/德译文同步）：

1. 数据集范围（`catalogDatasetScope`）
   - 源文件题名与页首来源行统一为《莱茵_食源活性多肽专用数据_V1.0》（文件编号 LY-PEP-2026-03，2026-12），
     去掉旧题名「（24 种）」；
   - 「60 种」→「60 条食源活性多肽辞条」，并补「其中 LP-32～LP-34 为按功能归并的统称条目」；
   - 「含工艺路线」→「含工艺概述」（具体工艺参数属机密，与披露声明一致）；
   - 原「仅收录实验测定数据，不含计算生成与分子对接」与文献分子量按序列计算、`【计算】` 标记冲突，
     改为「序列与活性取自公开文献；文献条目的分子量为按序列计算的理论值（非实测）；不收录计算生成的序列、
     计算预测的活性与分子对接结果」；
   - 分类名统一为「其他与统称」。
2. 口径说明（`catalogDatasetNote`）
   - 公司/部门全称统一；来源引文与文件编号一致；文献分子量口径补入；
   - 标注约定不再宣称「7 种」；标注说明改为指向「标注图例」；
   - LP-19 说明改为「源文件缺层级字段，按本目录关联条目口径补足」；结尾免责补分子量口径。
3. 标注图例（`catalogAnnotationLegend`）
   - 由 7 条扩为 12 条，覆盖公开页实际出现的全部标注：
     【莱茵实测】【莱茵文件】【参照莱茵工艺通则】【参照莱茵同类产品口径】【计算】【建议值】
     【文献】【待核】【待核原文】【待实测】【待定】【研究用，非放行】；
   - 【文献】使用场景注明「【文献 NN】表示对应文献编号」。
4. 证据等级（`catalogEvidenceLegend`）：「中国可标」四档统一为「否（普通食品）」。
5. 数据边界：D-01 现状补【莱茵文件】；D-08 改为「不作为证据纳入本目录 / 仅以实验测定数据为证据；
   文献分子量为按序列计算值」。英/德页证据档标签统一为卡片用词：
   EN `Clinically proven`（原 `Clinically established`）、DE `Nur präklinische Studien`（原 `Nur präklinisch`）。
6. 版本与去重：`catalogSanitizationVersion` SAN-V1.1 → SAN-V1.2（与 `catalogCurationNote` 记载的
   V1.2 对外口径清理一致）；「脱敏版本」小节内重复的工艺披露句移除，只保留版本行，披露声明单独成段。
7. 术语统一：剩余「本汇编判定 / 本汇编裁决」改为「本目录判定」（hero 标签、24 条字段标签与 1 处取值）。

验收（复核 + 自动化）：三张表 12 / 4 / 8 行；60 / 5-23-19-8-5 / 24+36 与源数据一致；
EN/DE 无旧措辞残留；列表页与数据测试 50/51 通过（唯一失败为已知 hero 图位用例，属并行会话改动）。


## 62. 第 53 轮：隐藏字段残留题名与署名清理（2026-12-22）

- 第 52 轮遗留：LP-24 `registration` 内仍引用旧题名「莱茵食源活性多肽（24 种）·中国法规与合规专家卷」，
  已改为「莱茵食源活性多肽 · 中国法规与合规专家卷」，当前 JSON 中不再出现「（24 种）」；
- 同一字段内「编写人：何志远（法规与合规教授，…）」署名删除（去个人姓名）；
- 上述两处均在隐藏字段（`registration` 不上屏，LP-24 注册路径整块撤下），页面无变化；
- 测试 134/135（唯一失败仍为已知 hero 图位用例）。

待决（未动）：按规范 §12 D4 的既定选择（停渲染键「只做 UI 抑制、数据保留」），
隐藏字段仍随公开 JSON 携带，其中 `registration` 含「费用量级【估算，待询价】… 万元」等商业内容，
另 `claimDetail`、`evidenceRaw` 等含内部口径。若要彻底从公开 JSON 移除需按 B 方案（生成器删键），
会改 `catalogSourceHashes` 并波及若干测试，建议另立任务决策。


## 63. 第 54 轮：公开 JSON 去内部化（2026-12-22）

决定按 B 方案执行（此前 §12 D4 选择 A「只做 UI 抑制、数据保留」；本轮按要求改为彻底移出公开 JSON）。

从 `frontend/src/knowledge/peptide-catalog.json` 移除（原值归档，非删除）：

- 隐藏字段 11 个：nameEn（字段）、marker、evidenceRaw、originNote、allergenLabel、claimDetail、claimBoundary、
  materialCategory、regulatoryFeasibility、registrationFeasibility、productLine；
- 词典键：definition、registration、claimNote；以及逐条停渲染的 compliance/processNotes 键与 LP-24 claimWritable；
- 逐条停渲染字段：processOverview（LP-01/05/10/14/16/18/19/23）、processConstraintNote（LP-20）、
  layerDefinition（LP-13/17/24）、qualityAttributes（LP-13）、source（LP-24）；
- `_meta` 内部键 17 个：catalogSanitizationRulesRef、catalogSourceHashes、catalogCurationNote、catalogExpansionNote、
  catalogLiteratureEntryCount / SourceRef、catalogSyntheticSourceRef / EntryCount、catalogIngredientAxis / Note、
  catalogPendingEntryCount、catalogInSilicoEntryCount、catalogClinicalVerified*、catalogClinicalNoTrialEntryCount、
  catalogClinicalEvidenceDoc / Note。
- 归档：`temp_files/internal/peptide-catalog-hidden-archive.json`（字段/词典/_meta）与
  `temp_files/internal/peptide-i18n-hidden-archive.json`（对应英/德译文）；`peptide-i18n.json` 同步裁剪到公开键。

同时清理（可见内容）：

- LP-24 `catalogItemSource`：`各类食品蛋白（莱茵：牛骨胶原侧线 20–30% 透过液）` → `各类食品蛋白（含牛骨胶原肽）`，
  英/德译文同步（去掉「侧线 / 透过液」等工艺信息）；
- LP-07 / LP-08 / LP-16 可写清单中的内部卷号引用「R3」删除（英/德同步）；
- 公开契约变化：内部条目详情字段 16–20 个、文献级 14 个、词典 6 键；`CatalogMeta` 接口同步精简
  （ingredientAxis 保留可选以兼容页面）。测试相应更新：标注图例 12 条、SAN-V1.2、字段集/词典键集契约。

验证：75 个页面文本快照对比，除上述 LP-24 来源与 R3 子句的有意差异外完全一致；
vitest 129/130（唯一失败为已知 hero 图位用例）；tsc 通过。

说明：生成器 `temp_files/gen_peptide_catalog.py` 未改动（按既有约定）；若日后重跑生成器，
需在生成器侧补 PUBLIC_DROP 规则，否则会重新写出隐藏字段。
另外，本轮中途 `peptide-i18n.json` 被脚本误截断，已从 `frontend/dist/assets` 的构建产物中提取同版本 JSON，
再补回第 51/52 轮及本轮改动后写入；最终状态经上述扫描、快照与测试验证。


## 64. 第 55 轮：收尾清理（2026-12-22）

- 源码树清理：`frontend/src/knowledge/` 下的临时备份（`peptide-catalog.json.bak_zh_clean`、
  `peptide-i18n.json.bak_zh_clean`，含去内部化前的隐藏字段）移出源码，归档到
  `temp_files/internal/peptide-catalog.bak_zh_clean.json` 与 `peptide-i18n.bak_zh_clean.json`；
- 测试收尾：
  - `hero 图位映射` 用例更新为并行会话后的现状：60 条辞条均有 `_4x3.webp` 图位、
    文件名带 `_4x3` 后缀、不与源图重名（原先只期望 7 条）；
  - 新增「公开 JSON 去内部化」两个防回归用例：字段/词典不得含隐藏键（REMOVED_KEYS、definition/registration/claimNote
    等），`_meta` 只保留 10 个公开键；生成器若重跑且未加 PUBLIC_DROP，测试会立即失败；
  - vitest 132/132 通过（此前 129/130），tsc 通过。

仍按既有约定未动：生成器 `temp_files/gen_peptide_catalog.py`（需在生成器侧补 PUBLIC_DROP 并同步已人工修订的公开内容后再考虑重跑）、
`frontend/dist` 未重建（部署时构建）、未做 git 提交。


## 65. 第 56 轮：生成器加 PUBLIC_DROP + 覆盖保护（2026-12-22）

获授权更新 `temp_files/gen_peptide_catalog.py`（此前约定不动）：

- 常量同步：`SAN_VERSION` → SAN-V1.2；`DISCLOSURE_NOTICE` 改为「温度/pH/时间」；docstring 补说明。
- 新增公开版去内部化规则（与前端公开契约一致）：
  - `PUBLIC_DROP_FIELD_KEYS`（11 个隐藏字段）、`PUBLIC_DICT_KEYS`（6 个公开词典键）、
    `PUBLIC_META_KEYS`（10 个公开 `_meta` 键）、`ITEM_HIDDEN_KEYS`（按条目停渲染的字段/词典键）；
  - `strip_internal(payload)` 在 `sanitize()` 末尾调用：删除隐藏字段、非公开词典键、
    按条目停渲染的 compliance/processNotes 项与内部 `_meta` 键。
- `main()` 增加覆盖保护：现有 `PUBLIC_OUT` 条目集合与本次生成不一致时默认不覆盖并打印提示，
  需显式 `--force` 才写入（现行 60 条公开目录由文献条目脚本与人工审校维护）。
- 报告代码适配：processOverview 改为只对公开存在的条目统计（16/24），definition 已移除的断言改为
  `with_def == []`；`main()` 正常 exit 0。
- 验证：运行生成器后 `frontend/src/knowledge/peptide-catalog.json` 的 SHA-256 不变
  （`A025C549…E47B`）；生成 payload 为 24 条 / 字段数分布 16–20 / 20 个公开键；
  输出提示「现有公开版共 60 条…本次生成仅 24 条…默认不覆盖」。
- 说明：生成器仍只覆盖 LP-01～LP-24 的原始转录（不含 36 条文献条目与后续人工审校），
  因此「同步已修订内容」仅能做到常量/去内部化规则/覆盖保护这一层；完整同步需重写文献条目生成，
  本轮未做。重跑请勿加 `--force`。

（过程记录：本脚本在本轮编辑中曾被误截断，已用先前的 dry-run 副本
`temp_files/internal/gen_peptide_catalog.dryrun.py` 恢复，再应用上述改动并验证。）


## 66. 第 57 轮：列表页深度 UI/UX 优化（2026-12-23）

四名独立评审（信息架构 / 视觉 / 交互与无障碍 / 响应式与多语）给出的 P0–P2 结论，及本轮落地：

**刊头（hero）**
- 改为通栏报头（负 margin + 页边距变量 `--catalog-gutter`），标题/说明/来源与卡片左缘同一条线；
- 统计从右侧竖排数据条改到标题下方一行（来源分组 5 · 辞条 60 · 数据版本 V1.0），移动端不再折行；
- 标题 38px、副题 15px 两行截断（移动端 3 行）；来源引文单行省略（完整值在 title）；
- 合规提示（档位≠中国可标功效）常驻；四档只留短名 + 颜色点；长定义移入「数据说明」证据等级表（单一来源）；
  「四档定义 ↓」链接在桌面与移动端都可见，点击自动展开数据说明并滚到表格。

**工具栏**
- 吸顶（`position: sticky; top: 0`），滚动 60 条时可随时换筛选、看计数、进数据说明；
- 结果计数并入工具栏 meta 行（去掉独立 36px 结果行），过滤态显示「乳源 · 5 条（共 60 条）」；
-「数据说明 ↓」入口在所有宽度可见（此前桌面隐藏）；筛选条 chip 计数随检索动态计算；
- 搜索框清除按钮 44px、隐藏原生 search cancel（此前两个 X）；视图切换/筛选 chip/折叠头 44px 触控目标。

**卡片**
- 证据档标签加主语「证据档 · 有临床试验支持」（避免读成产品功效宣称），档位文字按档着色（语义色）；
- 摘要固定三行高度（等高卡片）、来源两行截断、圆角/间距统一；`:active` 按压反馈。

**分区与状态**
- 分区头与描述左缘对齐（描述 padding-left 对齐标题）；标题上边距 24px；
- 空态回显查询词，提供「清除检索 / 清除筛选 / 清除检索条件」；
- 加载态 `role="status" aria-status` 文本 + `aria-busy`，错误态 `role="alert"`；工具栏 `aria-busy` 标注检索中。

**导航与无障碍**
- 新增固定「回到顶部」按钮（44px，滚动 720px 后出现）；修掉与详情页 `.catalog-backtop` 的类名冲突（改名 `catalog-backtop-list`）；
- 移动端筛选条横滑渐变提示 + 细滚动条；数据说明表首列吸顶（sticky）并 14px 字号；
- 平板（768–1023）四档图例改两列；≤360px 视图切换按钮收窄防换行。

**数据与计数**
- 家族视图补齐 LP-48–51、LP-55 的家族边与 LP-51–54、LP-56–60 的未归入原因：60 条全部有归属，
  结果状态从「60 条 / 47 张卡」修正为「共 60 条 · 已归入家族 42 条 · 未归入 18 条」；
- i18n 三语同步新增 14 个键并重命名 zh 标签（来源分组 / 辞条 / 数据版本 / 按来源 / 原料来源 / 共 N 条辞条…）。

**验证**：1440 首屏第一张卡从 743px 提前到 710px（hero 358px，原 396px；de 从 517→358px）；
390 首屏 hero 310px；三语 × 桌面/手机无横向溢出；vitest 132/132；tsc 0；eslint 0；i18n 三语同步。

未触及：`frontend/dist` 未重建、未 git 提交；`Pages home/**`、`catalogVersion`、生成器内容未改。


## 67. 第 58 轮：证据档四级刻度系统（2026-12-23）

**问题**：四档（临床已证实 / 有临床试验支持 / 临床证据有限 / 仅临床前研究）此前用
success / warning / info / neutral 四个语义色 + 小圆点表示。两点缺陷：
1) 语义色像结论（通过 / 警告 / 提示），而档位只描述研究证实程度，不构成可标功效判断；
2) 四个色点彼此不可比，60 张卡里扫读不出「哪档更强」。

**设计**：四档是有序等级 → 单一墨色的 4 格刻度（pips），填充格数 = 等级（4 = 临床已证实）。

- 刻度用等大 6px（sm）/ 8px（md）方格：10px 高度内只有等大方格能一眼数清 1–4，
  递增竖条的高低差在卡片标签内几乎不可辨。
- 已填充段 `--text-primary`，未填充段 `--text-tertiary` 描边；
  两态明度差约 3.0:1（亮）/ 3.5:1（暗），达到图形对比 3:1；靠「实底 vs 空心」区分而非色相，
  灰度、色盲、forced-colors 下同样可数。
- 颜色只作辅助，等级由「填充格数 + 档名 + 读屏『第 n 档，共 4 档』」三重冗余表达。
- 档位文字不再按档染色，统一 `--text-secondary`；`--tier-dot` 与 `catalog-legend__dot--*` 旧规则删除。

**落点（四处一致）**
- 刊头图例：4 档刻度（md）+ 短名；
- 卡片证据档：刻度（sm）+「证据档 + 档名」；窄卡片允许整段档名换行，中文 `word-break: keep-all` 不拆词；
- 数据说明「证据等级」表：档名列带刻度；
- 详情页首屏「证据档」与「人体证据评述」区块 chip：同一刻度组件。

**代码**
- `frontend/src/pages/peptide-catalog/evidenceTier.ts`：tone→rank 映射（info=4 / success=3 / warning=2 / neutral=1），
  未知 tone 返回 null（宁可只显示文字，不猜等级）；
- `frontend/src/components/catalog/EvidenceTierGauge.tsx`：刻度组件，图形 aria-hidden，语义由调用方文字与 sr-only 承担；
- `frontend/src/styles/components/evidence-tier.css`：刻度样式与 forced-colors 分支（列表页与详情页共用）；
- i18n 新增 `tierRankSr`（zh 第 {{rank}} 档，共 4 档 / en Tier {{rank}} of 4 / de Stufe {{rank}} von 4），三语同步。

**验证**：60 张卡刻度与数据一致（有临床试验支持 22 张=3 格、仅临床前研究 16 张=1 格、
临床证据有限 19 张=2 格、临床已证实 3 张=4 格）；图例四行 1111 / 1110 / 1100 / 1000；
vitest 132/132；tsc 0；eslint 0；i18n 三语同步；三语 1440/390 无溢出。
未触及 dist、未 git 提交。


## 68. 第 59 轮：证据档四色色板（2026-12-23）

**问题**：§67 的刻度用单一墨色，四档在刊头与卡片上彼此难分，用户反馈「颜色太单一」。

**色板**：由强到弱 绿 → 蓝 → 橙 → 紫，每档一个色相，色相只用于认档。

| 档位 | 档名（zh） | 墨色（文字/空心格） | 填充色（实心格） |
|:--|:--|:--|:--|
| 4 | 临床已证实 | `#047857` | `#059669` |
| 3 | 有临床试验支持 | `#1D4ED8` | `#2563EB` |
| 2 | 临床证据有限 | `#92400E` | `#EA580C` |
| 1 | 仅临床前研究 | `#6D28D9` | `#7C3AED` |

**为什么不用纯红**：红色会被读成否定或风险，而最低档只是「尚无人体验证」，不是不安全。
绿色只给最高档，且刊头免责句与档名同时限定其含义为「研究证实程度」，避免读成可宣称。

**色相落地范围（三处，均带浅底 + 同色相描边）**
- 刊头图例：四档各一枚标签（浅底 `fill @6%`、描边 `fill @28%`），档名取墨色；
- 卡片证据档 / 详情页首屏 / 「人体证据评述」chip：同上，另带 4 格刻度；
- 数据说明「证据等级」表：档名列仅染色 + 刻度，不加底色（表格内避免色块堆叠）。

**等级仍不靠颜色**：填充格数 = 等级（4 = 临床已证实），档名文字与读屏「第 n 档，共 4 档」冗余表达；
`forced-colors` 下实底被抹平，改用 CanvasText 边框区分已填充段。

**对比度（WCAG 2.1 相对亮度实算）**

| 项 | 亮色主题 | 暗色主题 |
|:--|:--|:--|
| 档名文字 / 标签浅底 | 4.27–6.59 : 1 | 5.48–6.84 : 1 |
| 档名文字 / 白底 | 5.02–7.10 : 1 | — |
| 档名文字 / 刊头带底 | 4.27–6.04 : 1 | — |
| 实心格 / 标签浅底 | 3.19–5.17 : 1 | 7.61–10.15 : 1 |
| 空心格 / 标签浅底 | 2.9–3.5 : 1 | 3.3–4.1 : 1 |

空心格是刻度轨道的余位，不承载等级信息（等级由实心格数量 + 档名 + 读屏三重表达），
故其对比度不作为可读性前提；文字与实心格全部达到 AA（文字 4.5:1、图形 3:1）。

**代码**
- `frontend/src/styles/components/evidence-tier.css`：每档 `--ev-ink / --ev-fill / --ev-tint / --ev-off / --ev-edge`
  五个变量，亮/暗两套；`.ev-tier[data-tier-rank]` 挂在所有档位标签上，色相随 data 属性自动生效；
- 档名统一 `.ev-tier__name`，「证据档」「等级」等前缀保持中性灰，避免整条被染色；
- 详情页首屏与「人体证据评述」区块同步换成刻度 + 档名（此前是 `Badge` 语义色）。

**验证**：60 张卡档位与数据一致（3/22/19/16 对应 4/3/2/1 格，由新增单测锁定）；
vitest 133/133；tsc 0；eslint 0；i18n 三语同步；zh/en/de × 1440/390 无横向溢出；暗色主题单独验。
未重建 `frontend/dist`、未 git 提交。


## 69. 第 60 轮：刊头底纹升级为科研制图语汇（2026-12-23）

**问题**：刊头是一块纯色带 + 1px 界格，与「生物医药专业目录」的气质不匹配；
但也不能用渐变、投影、光晕等营销视觉——那是消费品落地页的语言。

**取法**：坐标纸 / 实验记录纸 / 文献插图。三件事都是科研工作的真实桌面物件，
所以读者一眼能认出「这是资料，不是广告」。

**三层结构**（全在 `z-index:-1` 的伪元素上，正文对比度不受影响）

1. **底**：`--surface-band` + 右上角一层主色晕（径向渐变，光来自数据条一侧）；
2. **网格**：24px 细网格，主色 4.5%（亮）/ 8%（暗）；
3. **标尺**：顶端双级刻度——次刻度 48px 高 6px、主刻度 192px 高 12px，
   取网格的 2 倍与 8 倍。刻度与网格同源，读起来是一张坐标纸，
   而不是两种图案叠加；单看也像量尺，是仪器面板的通用语汇；
4. **分子纹理**：右侧 330px 宽的六边形蜂窝平铺，主色 5.5%（亮）/ 6%（暗），
   横向渐隐（`mask-image`）。取「滤膜 / 分子筛」的联想，
   不出现任何峰形曲线——数据页背景里出现曲线会被读成数据示意，是合规风险。

**为什么是六边形而不是肽链折线**：折线在数据页背景里会被读成活性曲线或
色谱峰，暗示「这里有数据」；六边形蜂窝只表达「材料/结构」，
与内容语义不冲突，是生物材料、膜、晶体结构通用的图形语汇。

**为什么不用投影/渐变卡片**：本主题系统（`RMFOOD-主题系统设计规范.md`）的
既有约定是「界格代替投影，零装饰阴影」。底纹升级也必须守这条，
否则刊头会变成一张浮起来的卡片，与下面直接落在画布上的白卡脱节。

**可读性实测**（Pillow 采样实际渲染像素，取文字周围 13×13 最差点）

| 元素 | 亮色 | 暗色 |
|:--|:--|:--|
| 标题 | 11.98:1 | 12.03:1 |
| 副标题 | 8.05:1 | 6.21:1 |
| 数据来源 | 8.02:1 | 6.14:1 |
| 右上角数据集构成 | 6.66:1 | 5.01:1 |

过程中实测到两处不达标并已修：右上角构成说明原用 tertiary 只有 4.26:1（亮）/3.81:1（暗），
引文行原用 tertiary 在暗色 4.24:1——两处都是 12px 小字，按 AA 需 ≥4.5:1，
改用二级墨（`--text-secondary`）后分别为 6.66:1 / 6.14:1。
暗色主色晕也从 22% 降到 12%，否则整片背景被提亮，小字对比度被吃掉。

**降级**
- `prefers-contrast: more`：界格改用文字色（沿用既有规则）；
- `forced-colors: active`：两层伪元素 `display:none`，底纹是纯装饰；
- `max-width: 1279px`：分子纹理退出（副标题会铺到标题右侧，没有安全空位）；
- `max-width: 767px`：只留 24px 网格，纹理与标尺都退出，首屏优先给条目。

**代码**：`frontend/src/styles/components/catalog-peptide.css` 刊头段。
纹理是内联 SVG data URI（`--masthead-motif`），亮暗两套颜色，不引入图片素材。
未新增 i18n 文案、未改 DOM 结构、未重建 `frontend/dist`、未 git 提交。

**验证**：vitest 133/133；tsc 0；eslint 0；i18n 三语同步；
zh/en/de × 1440 与 zh 390/1024 均无横向溢出；暗色主题单独验。

## 70. 第 61 轮：辞条详情页排版结构（2026-12-23）

**起因**：LP-01 详情页在移动端存在自适应问题——目录占掉半屏、证据表被压成
逐字竖排、相关条目的编码左右抖动。组织两组只读审计（移动端 360/390/414 + en/de；
桌面 768/1024/1280/1440 + 暗色），共 19 项缺陷，逐项实测修复。

### 70.1 根因：grid 的 `align-items: start` 被 flex 列继承

`.catalog-detail__layout` 在宽屏是 `grid`（`align-items: start`），
≤1024px 切为 `flex; flex-direction: column` 时这条对齐方式仍生效，
把每个子项压成**内容宽**而非整行宽：

| 元素 | 修复前 | 修复后 |
|:--|--:|--:|
| `.catalog-toc` | 178 × 486.8 | 358 × 124 |
| `.catalog-related` | 129.5 × 173.7 | 358 × 100 |

目录占视口 57.7%、正文从 y=858 才开始 → **首屏 0 行正文**。
修复：flex 列显式 `align-items: stretch`。

### 70.2 目录：纵向清单改为横向胶囊条

487px 的纵向目录在单列布局里是首屏最大的浪费。≤1120px 改为可换行的胶囊条：

- `display: contents` 把两层 `<ol>/<li>` 摊平成 flex 子项，13 条链接全部保留、全部可聚焦；
- 章节是描边胶囊，子章节去掉边框只留 `›` 前缀——同排时必须一眼看出层级，
  否则「作用与证据」和「作用与证据等级」会被读成并列的两章；
- 子项**不随滚动显隐**：先按当前章节显隐时，目录高度在过章节边界时
  79 → 117.8px，正文整体下移 38.8px。目录在正文上方，这种跳动直接打断阅读位置。
  现在 641–1120px 子项常显、≤640px 只留 5 个章节胶囊，两种宽度下高度都恒定
  （实测滚动 0→6000px 高度不变：390→124、768→118、1024→118）。

### 70.3 证据表：≤640px 改卡片

三列表格在 360px 下只剩 48/122/120 三列，「作用」列减 padding 后内容宽 28.5px，
「降低血压」被折成 4 行、th 高 231px，整表被拉高约 550px。

≤640px 改卡片形态：`thead` 视觉隐藏（行标题已承担字段名，读屏重复念两遍是噪音）、
`tbody/tr/th/td` 转 `display: block`，阶段徽标另起一行整宽显示。
同一条 `td:last-child { width: 1%; white-space: nowrap }` 必须限定到 `min-width: 641px`，
否则它会把卡片形态下的阶段单元格压到 3.2px 宽（徽标靠溢出才可见）。

### 70.4 断点：两栏从 1024 提到 1120

`1025px` 处表格宽度从 952 掉到 609（首列 134 仅比阶段列 124 宽 10px，
「已知内容」被压缩 267px、表高 +39%），刊头图同时从 200×150 跳到 320×240
并让标题列下方空出 78.8px 带。两处同源，都是 320px 右栏在窄视口下的挤占。
把辞条页四处 `max-width: 1024px` 统一提到 1120px。

刊头图同时改为 `clamp(200px, 24vw, 320px)` + `aspect-ratio: 4/3`，
不再在断点处突跳。

### 70.5 刊头：手机档正文优先

≤480px 时并排的产品图占走 112–128px，把标题列压到 184px（328 的 56%），
「证据档」三字标签被迫折行、徽标内文字也折行。
≤480px 改为正文在前、图片降为整宽 16:9 横幅，正文拿回整行宽；
481–767px 保持并排（图 26vw 约 125–199px，标题列仍有 292–504px），
不把图放大成 342px 高的大横幅。

### 70.6 其余六项

| 项 | 实测 | 修复 |
|:--|:--|:--|
| 阅读进度条 | 3px 绿→紫渐变，顶部一条彩色线像渲染残留；滚动到底只有 76.2% | 改单色主色、2px；实测 0/25/50/100 精确闭环 |
| 相似条目 | 单列整行宽后 `space-between` 把编码推到最右，768 相距 639px、1024 相距 895px | ≤1120px 两列网格，编码紧跟名称列 |
| 德文标签 | `Molekulargewichtsverteilung` 溢出 16px 压到右侧数值上 | `overflow-wrap: anywhere` + `hyphens: auto`（实测最小间距回到 12px） |
| 暗色表行线 | `--border-subtle` 与背景仅 1.17:1，多行表格行边界读不出来 | 行线改 `--border-color`（暗色 3.75:1） |
| 右栏 sticky | 1440×720 下栏高 670px，末尾「相似条目」被裁在视口外 | `max-height: calc(100vh - 96px)` + 栏内滚动 |
| 德文页脚 | 备案号 `nowrap` 把整行撑到 492px，两侧各被裁 51px | 窄屏允许换行；回顶按钮改在接近页面底部时收起（fixed 定位必然与页脚重叠），并抬到底部导航之上 |

### 70.7 验证

vitest 133/133；tsc 0；eslint 0 errors；i18n 三语同步。
zh/en/de × {360, 390, 414, 480, 481, 640, 700, 768, 1024, 1100, 1121, 1280, 1440}
无横向溢出；暗色单独验（正文 6.67:1、表头 6.96:1、表格正文 16.30:1、
徽标最低 5.71:1，12–14px 文本无低于 4.5:1 者）。

**代码**：`frontend/src/styles/components/catalog.css`（主体）、
`site-footer.css`、`PeptideCatalogDetailPage.tsx`（回顶按钮收起条件）、
`SiteFooter.tsx`（备案号换行）。未新增 i18n 文案、未改 DOM 结构、
未重建 `frontend/dist`、未 git 提交。

## 71. 第 62 轮：画册级辞条 LP-61～LP-74 入册（2026-12-23）

**起因**：用户提供莱茵 2025 企业画册，要求据其「产品分类表」补全多肽辞条库。
画册列 28 个产品，其中 14 个与既有辞条不同名（近义但非同一原料/同一口径），
本目录此前完全没有对应条目。目标是把这 14 个补成可查、可核、口径不越界的辞条。

### 71.1 三条前置判定

| 判定 | 结论 | 理由 |
|:--|:--|:--|
| 并入既有近义条目，还是各自立条 | **各自立条**（LP-61～LP-74） | 人参肽 ≠ LP-51 人参低聚肽（原料工艺不同）；乳清蛋白肽 ≠ LP-03 乳清肽；白蛋白肽 ≠ LP-45 血清白蛋白肽；血蛋白肽 ≠ LP-35 血红蛋白肽；酪蛋白肽 ≠ LP-04 酪蛋白磷酸肽。合并会把两个不同原料的宣称混成一条，违反「可核验」 |
| 图片怎么办 | **生成中性铭牌示意图，图上标「示意图」** | 画册内页无可用产品图（转曲版、分辨率不足），且不得暗示有实拍。14 条各出 1x1 与 4x3 两张，共 28 张 |
| 画册宣传语怎么存 | **新增专用字段 `brochureClaim`，档位「待补数据」** | 画册只有功效/特点/功效研究/剂量四项广告语，无序列、无分子量、无文献出处、无规格。塞进既有字段等于把广告语伪装成实验数据 |

### 71.2 三层辞条契约（本轮定型）

| 层 | 编号 | 条数 | 字段集 | 证据档 |
|:--|:--|--:|:--|:--|
| 内部（莱茵） | LP-01～LP-24 | 24 | 16–20 字段 | 四档之一 |
| 文献级 | LP-25～LP-60 | 36 | `LITERATURE_KEYS`（14 键，含 `sequenceTable`） | 四档之一 |
| 画册级 | LP-61～LP-74 | 14 | `BROCHURE_KEYS`（14 键，`sequenceTable` → `brochureClaim`） | 仅「待补数据」 |

画册级的 `actions[].stage` 一律写「待补数据」；标签 tone 为 `danger`。
`evidenceTierRank` 只认 `{info:4, success:3, warning:2, neutral:1}`，
`danger` 返回 `null` → 不渲染证据刻度。这是有意的：画册级没有任何实验证据，
画刻度等于暗示它落在四级证据体系的某一级。

### 71.3 合规处置（本轮最重的部分）

画册是宣传物料，措辞不能直接进公开辞条。三类分开处理：

1. **酶种**（鸡内金肽点名具体酶）→ 整句改等价描述
   「提升消化能力；促进消化液分泌」+「【原文点名具体酶种，按脱敏口径不予披露】」。
   命中 `confidentialTerms.ts` L79/L105。原文只存内部归档。
2. **疾病/治疗表述**（抗肿瘤、抗癌、防癌、痴呆、贫血、骨质疏松、肝损伤等）
   → 按**分句**整段替换为「【涉疾病表述，按合规口径不予转录】」，
   同时把命中的词逐一点名进 `claimForbidden`。
   依据：既有 60 条中这些词只出现在 `claimForbidden`（LP-06、LP-10），
   从无以肯定语气上屏的先例。
3. **功能声称**（抗菌、抗病毒、降血压、免疫调节、补肾等）
   → 公开表格**保留原文**，统一进禁写清单。
   不做内联脱敏：这 14 条每条的「产品功效」都含功能声称，
   全inline脱敏会让整张表只剩标记，反而读不出画册到底写了什么。

两个必须避开的坑（本轮实际踩到并修正）：

- **脱敏标记自身不得含禁词子串**。第一版标记写成「…点名具体酶**活力**…」，
  自身就含「酶活」，把命中数从 12 顶到 14。改为「…不予披露」。
- **脱敏必须按分句边界切**。第一版按整词替换，产生「改善缺铁性【…】」
  「心肌，肝【…】」这类断词；且 summary 被就地脱敏后二次运行会再切一次。
  最终做法：分隔符（；，、：）保留、只在命中的分句整段替换，
  且 summary 一律从内部归档原文重新生成，脱敏只作用一次。

### 71.4 前端改动

- 新增区块 `PeptideBlockBrochureClaim`（锚点 `#block-brochure`，
  `data-section="evidence"`），挂在「02 作用与证据」章内，
  同时登记进 `tocItems`，与「文献确证序列」并列。此前该字段在详情页完全不渲染。
- 三语新增字段标签 `brochureClaim` 与表头 `brochureClaim: [画册项目, 画册原文（逐字转录）]`
  （en：`Corporate brochure claims` / `Brochure item` / `Brochure wording (verbatim)`；
  de：`Angaben im Firmenkatalog` / `Katalogposition` / `Katalogwortlaut (wörtlich)`）。
  三语 `fields` 键数 32 → 33。
- 表格行本地化：`brochureClaim` 的内容在 `catalogFieldTable` 而非 `catalogFieldValue`，
  走不了 `fields` 覆盖。新增 `PeptideCatalogTranslation.items[*].brochureTable`：
  `[行名, 值][]`，长度与中文行数相等时整行替换，否则保留原文（不猜对齐）。
- 标签「待补数据」新增 en `Data pending` / de `Daten ausstehend`。

### 71.5 数据层说明同步

`_meta.catalogDatasetScope` 更新为 74 条与 7/28/23/10/6 分类计数，
并追加画册级段落。注意：**不能整段重写**——该字段被列表页测试按原句
（「本目录以实验测定数据为准」）断言，重写会打掉既有口径表述。
`_meta` 保持 10 个公开键，画册说明并入 `catalogDatasetNote` 而非新增键。

### 71.6 验证

vitest 138/138（知识层 43 + 页面 95）；i18n 三语键同步；
eslint 改动路径 0 errors；tsc 仅 `pages/home/**` 一处既有报错（本轮禁改目录，
来自该目录未提交改动，与本轮无关）。

浏览器实测（zh/en/de × 1440）：
列表页 74 卡、14 条画册条目、60 条有证据刻度（画册级不出刻度）；
LP-71 详情页画册表格 4 行 × 2 列，三语均已本地化；
全页无禁词、无断词脱敏残留、无横向溢出、无页面错误。

**代码**：`peptide-catalog.json`（+14 条）、`peptide-i18n.json`（+14 条 × 2 语）、
`peptideCatalog.ts`（`brochureTable` 类型）、`PeptideDictionarySections.tsx`（新区块）、
`PeptideCatalogDetailPage.tsx`（区块 + 目录 + 行替换）、三语 `peptideCatalog.ts`（标签与表头）。
未重建 `frontend/dist`、未 git 提交。

