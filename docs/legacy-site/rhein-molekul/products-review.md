# Rhein Molekül 旧站 24 项产品 → 新站商品主数据：评审说明

- 产出物 1（数据）：`frontend/src/knowledge/products.json`（数组根，24 条，UTF-8）
- 产出物 2（本文）：`docs/legacy-site/rhein-molekul/products-review.md`
- 唯一事实源：`docs/legacy-site/rhein-molekul/content-inventory.json`（`products[24]` / `company` / `certifications` / `originalTextErrors` / `openQuestions`）与 `content-inventory.md` §6.2、§6.3
- 交叉核对：`frontend/src/pages/landing/data/peptideMaterials.ts`（15 类 L1 原料）、`frontend/src/pages/public/AboutPage.tsx`（8 项代表产品）
- 只读约定：未修改任何前端源码；仅新增上述两个文件

## 0. 结论摘要

| 项 | 结果 |
|---|---|
| 产品条数 | 24（旧站 24 条全部保留，未合并） |
| JSON 可解析 | 是，`ConvertFrom-Json` 通过 |
| 含价格字段 | 0 条（按规则不生成价格字段） |
| 含认证条目 | 0 条（现行版本无法确认，全部落入 dataGaps，见 §1.2） |
| 带 `claimStatus` 的宣称 | 65 条，全部 `pending-compliance-review` |
| dataGaps 总条数 | 360 条，平均 15.0 条/项 |
| 完整度打分 | 0 分 2 项 / 2 分 4 项 / 3 分 17 项 / 4 分 1 项 / 5 分 0 项 |
| 与 /about 对照 | 7 项可对应，1 项（桑叶肽）旧站无 |
| 与 peptideMaterials 对照 | 6 类直接对应 + 1 类间接（鱼胶原）+ 9 类新站独有 |

一句话结论：24 项可支撑 `/products` 的**骨架（名称/来源/工艺/成分/宣称/剂量/MOQ/规格）**，但**不能直接上线**——缺全部规格书、COA、CAS/INCI、检测方法、序列与产品级认证；65 条旧站功效宣称必须逐条合规改写；另有 4 项口径问题（Marine/Fish、Sea Cucumber 错贴、Oyster 剂量、29 项计数）需业务方裁定。

## 1. 数据口径与硬规则执行

### 1.1 字段取值原则

| 字段 | 取值方式 |
|---|---|
| `slug` | kebab-case，全部唯一；沿用旧站 id 以保证可追溯 |
| `nameZh` | 旧站 `rawName` 自带中文则逐字沿用；否则借用新站 `/about` 或 `peptideMaterials.ts` 已有中文名；再否则为英文标题直译——**三种来源均在 `dataGaps` 写明 `nameZh:` 说明**，共 9 项为派生命名 |
| `nameEn` | 规范化英文（首字母大写、单数、拼写修正），不照抄旧站全大写与错拼 |
| `legacyName` | 旧站 `rawName` 原文（含错拼/复数/替换字符），仅作追溯 |
| `source` / `process` | 逐字取旧站 `rawMaterial` / `process`，旧站未写即 `null` |
| `keyComponents` | 只放**成分/氨基酸**；旧站把理化特性写在 keyComponents 字段的，按内容拆到 `specs` |
| `claims` | 旧站英文宣称原文逐条照抄（每项含 `claimStatus: "pending-compliance-review"`） |
| `dosage` / `moq` | 有则填并统一为 `X–Y g/day` / `<N kg`；旧站无则 `null` |
| `specs` | 分子量/外观/溶解性/稳定性/口感/颜色等，键名英文；旧站无量化值就只写定性描述 |
| `certifications` | 见 §1.2，24 项均为 `[]` |
| `imageRef` | 统一占位 `legacy/rhein-molekul/products/<slug>/image-placeholder.jpg`，待资产组按 `imageRegistry` 对齐；15 项 Slides-only 产品旧站无任何产品图 |

### 1.2 认证：为什么 24 项的 `certifications` 都是空数组

旧站 `/marketplace` 是唯一文字版认证清单（8 项），但**全部是公司级、没有一项对应到具体产品**，且含 3 个已废止版本。按「只填现行有效版本；无法确认企业是否持有时写入 dataGaps」的规则，处理如下：

| 旧站写法 | 标准状态 | 本 JSON 处理 |
|---|---|---|
| `ISO 22000:2005 – Food Safety Management System` | 已废止（现行 ISO 22000:2018） | 不得写入 2005 版；2018 版是否持有未确认 → dataGaps |
| `ISO 9001:2008 – Quality Management System` | 已废止（现行 ISO 9001:2015） | 同上 → dataGaps（只能写 ISO 9001:2015） |
| `OHSAS 18001 – Occupational Health and Safety` | 已废止（现行 ISO 45001） | 同上 → dataGaps |
| `ISO 14001 – Environmental Management System` | 现行（未标版本，应为 ISO 14001:2015） | 版本与持有均未确认 → dataGaps |
| `HACCP` | 现行方法论 | 无证书编号/范围 → dataGaps |
| `Halal Certification` | 现行 | 无认证机构/编号 → dataGaps |
| `U.S. Food and Drug Administration (FDA)` | FDA 是监管机构，不是认证 | 措辞需改，不写入 certifications |
| `SGS (Swiss General Society of Surveillance)` | SGS 是第三方机构，且全称错译（应为 Société Générale de Surveillance） | 不写入 certifications |

每项产品的 `dataGaps` 均含：
`certifications: 旧站无产品级证书，现行 ISO 版本未确认（见 products-review.md）`。

> 待业务方确认证书编号、有效期与适用范围后，可按产品逐个回填 `certifications`（只允许 `ISO 22000:2018` / `ISO 9001:2015` / `ISO 45001` / `ISO 14001:2015` / `HACCP` / `Halal` 等现行表述）。

### 1.3 价格

Slides 的 `Price (Unit: $/kg)` 列 24 行**全部为空**，且 `pricing-strategy` 页无任何数字。因此：
- 不生成 `price` 字段（JSON 中 0 处 `price`）；
- 24 项统一追加 `price: not-published-by-legacy-site`。

### 1.4 原文错误修正记录（只改 `nameEn`/`process`/`claims` 等派生字段，`legacyName` 保留原文）

| 错误 ID | 旧站原文 | 本 JSON 写法 | 影响产品 |
|---|---|---|---|
| E-11 | `Red Jujube Peptie` | `Red Jujube Peptide` | red-jujube-peptide |
| E-12 | `oint research with the Institute of Process Engineering` | `Joint research…`（研究原文未入库，已在 dataGaps 注明） | birds-nest-peptide |
| E-14 | `onifying Kidney, Nourishing Essence…` | `Tonifying Kidney, Nourishing Essence…`（claims 已修正） | flower-gum-protein-peptide |
| E-09 | `500-3000g/day` | **不写入 dosage**（数量级异常，疑为 0.5–3 g/day）；`dosage` 置 `null` + dataGaps | oyster-peptide |
| E-10 | `g/天` 与 `g/day` 混用 | 统一 `g/day`（`0.5–6 g/day` 等） | collagen-tripeptide / sea-cucumber / pea / red-jujube / albumin |
| E-15 | `鱼胶原蛋白肽�Fish Collagen Peptides`（U+FFFD） | 去掉替换字符，`nameEn` = `Fish Collagen Peptide` | fish-collagen-peptide |
| （清单外） | `undernatured type II collagen` | `undenatured type II collagen`（按规范英文修正，已在 dataGaps 标注为清单外修正） | uc2-uc-ii |

同时保留未改写的原文疑点：E-01（海参肽标题 vs 牡蛎正文）、E-06（豌豆「八种必需氨基酸」）、E-08（牛胶原「18 种必需氨基酸」）、E-13（海参研究引用语义不成立）、Q-13（Marine/Fish 是否同一 SKU）——均只进 dataGaps，不改数据。

### 1.5 数据完整度打分规则（0–5）

10 项口径各 1 分：`source`、`process`、`keyComponents`、`claims`、`dosage`、`moq`、`specs`、`applications`、`certifications`、`specSheet/COA`。
`score = round(得分 × 5 / 10)`（四舍五入）。

由于 `applications`（旧站从不按产品给应用方向）、`certifications`、`specSheet/COA` 三项对 24 项全缺，**理论上限只有 3.5 分**，故 5 分项数必然为 0——这正说明「没有一项达到可直接上架的资料完整度」。

## 2. 24 项一览表

| # | slug | 中文名 | 英文名 | 来源（旧站） | 打分 | dataGaps |
|---|---|---|---|---|---|---|
| 1 | `collagen-peptide` | 胶原蛋白肽 | Collagen Peptide | home（H-05） | 0 | 18 |
| 2 | `bovine-collagen-peptide` | 牛骨胶原蛋白肽 | Bovine Collagen Peptide | home / marketplace / slides#6 | 4 | 14 |
| 3 | `collagen-tripeptide` | 胶原三肽 | Collagen Tripeptide | home / marketplace / slides#12 | 3 | 15 |
| 4 | `sea-cucumber-peptide` | 海参肽 | Sea Cucumber Peptide | home / slides#11 | 2 | 15 |
| 5 | `soy-peptide` | 大豆肽 | Soy Peptide | home / slides#8 | 3 | 14 |
| 6 | `wheat-oligopeptide` | 小麦低聚肽 | Wheat Oligopeptide | home（H-16） | 2 | 17 |
| 7 | `pea-peptide` | 豌豆肽 | Pea Peptide | home / slides#14 | 3 | 15 |
| 8 | `marine-collagen-peptide` | 海洋胶原蛋白肽 | Marine Collagen Peptide | marketplace（M-07） | 0 | 18 |
| 9 | `fish-collagen-peptide` | 鱼胶原蛋白肽 | Fish Collagen Peptide | marketplace / slides#1 | 3 | 15 |
| 10 | `elastin-peptide` | 弹性蛋白肽 | Elastin Peptide | slides#2 | 2 | 14 |
| 11 | `uc2-uc-ii` | 非变性Ⅱ型胶原蛋白 | UC-II (undenatured type II collagen) | slides#3 | 3 | 15 |
| 12 | `oyster-peptide` | 牡蛎肽 | Oyster Peptide | slides#4 | 2 | 16 |
| 13 | `chicken-sternal-cartilage-hydrolysate` | 鸡胸软骨肽 | Chicken Sternal Cartilage Hydrolysate | slides#5 | 3 | 14 |
| 14 | `birds-nest-peptide` | 燕窝肽 | Bird's Nest Peptide | slides#7 | 3 | 14 |
| 15 | `walnut-peptide` | 核桃肽 | Walnut Peptide | slides#9 | 3 | 14 |
| 16 | `jackfruit-peptide` | 菠萝蜜肽 | Jackfruit Peptide | slides#10 | 3 | 14 |
| 17 | `red-jujube-peptide` | 红枣肽 | Red Jujube Peptide | slides#13 | 3 | 15 |
| 18 | `albumin-peptide` | 白蛋白肽 | Albumin Peptide | slides#15 | 3 | 16 |
| 19 | `flower-gum-protein-peptide` | 花胶肽 | Flower Gum Protein Peptide | slides#16 | 3 | 15 |
| 20 | `ginseng-peptide` | 人参肽 | Ginseng Peptide | slides#17 | 3 | 14 |
| 21 | `donkey-hide-gelatin-peptide` | 阿胶肽 | Donkey Hide Gelatin Peptide | slides#18 | 3 | 14 |
| 22 | `antarctic-krill-peptide` | 南极磷虾肽 | Antarctic Krill Peptide | slides#19 | 3 | 15 |
| 23 | `peanut-peptide` | 花生肽 | Peanut Peptide | slides#20 | 3 | 14 |
| 24 | `blood-protein-peptide` | 血蛋白肽 | Blood Protein Peptide | slides#21 | 3 | 15 |

打分分布：**0 分 2 项**（`collagen-peptide`、`marine-collagen-peptide`，均只有标题）、**2 分 4 项**、**3 分 17 项**、**4 分 1 项**（`bovine-collagen-peptide`，旧站唯一有正文段落的产品）、**5 分 0 项**。

> 中文名说明：`collagen-tripeptide`（胶原三肽）、`marine-collagen-peptide`（海洋胶原蛋白肽）、`wheat-oligopeptide`（小麦低聚肽）为英文标题直译；`bovine-collagen-peptide`、`soy-peptide`、`pea-peptide`、`sea-cucumber-peptide` 借用新站 `/about` 中文名；`collagen-peptide` 借用 `peptideMaterials.ts` 类目名。共 9 项在 `dataGaps` 标注了 `nameZh:` 来源。

## 3. 三方对照

### 3.1 与 `/about` 8 项代表产品

| /about 代表产品 | 对应 slug | 判定 |
|---|---|---|
| 鱼胶原蛋白肽 | `fish-collagen-peptide` | 重名（一致） |
| 弹性蛋白肽 | `elastin-peptide` | 重名（一致） |
| 大豆肽 | `soy-peptide` | 重名（一致） |
| 豌豆肽 | `pea-peptide` | 重名（一致） |
| 海参肽 | `sea-cucumber-peptide` | 重名，但旧站该项正文写的是牡蛎（E-01/Q-15） |
| 牡蛎肽 | `oyster-peptide` | 重名（一致） |
| 牛骨胶原蛋白肽 | `bovine-collagen-peptide` | 重名（旧站原文 bovine bones，一致） |
| **桑叶肽** | — | **新站新增**，旧站 24 项中无桑叶肽，无任何旧站资料 |

### 3.2 与 `peptideMaterials.ts` 15 类 L1 原料

| peptideMaterials 类目 | 中文名 | 对应 slug | 判定 |
|---|---|---|---|
| `soy` | 大豆肽粉 | `soy-peptide` | 重名（中文名差异：大豆肽粉 / 大豆肽） |
| `collagen` | 胶原蛋白肽（牛/鱼） | `collagen-peptide` + `fish-collagen-peptide` + `marine-collagen-peptide` | **一对三，口径冲突** |
| `pea` | 豌豆肽 | `pea-peptide` | 重名 |
| `whey` | 乳清肽 | — | 新站独有（旧站无） |
| `egg-white` | 蛋清肽 | `albumin-peptide` | **同一来源不同命名，口径冲突** |
| `casein` | 酪蛋白肽 | — | 新站独有 |
| `rice` | 大米肽 | — | 新站独有 |
| `wheat` | 小麦肽 | `wheat-oligopeptide` | 近似重名（小麦肽 / 小麦低聚肽） |
| `corn` | 玉米肽 | — | 新站独有 |
| `oat` | 燕麦肽 | — | 新站独有 |
| `sesame` | 芝麻肽 | — | 新站独有 |
| `lentil` | 扁豆肽 | — | 新站独有 |
| `bovine-bone-collagen` | 牛骨胶原蛋白肽 | `bovine-collagen-peptide` | 重名（完全对应） |
| `spirulina` | 螺旋藻肽 | — | 新站独有 |
| `mung-bean` | 绿豆肽 | — | 新站独有 |

计数核对：15 = 6 类直接对应（soy / collagen / pea / egg-white / wheat / bovine-bone-collagen）+ 9 类新站独有。

### 3.3 新增 / 重名 / 口径冲突汇总

**旧站 24 项相对新站**：7 项 `/about` 已有，17 项 `/about` 未列（胶原三肽、海洋胶原、海参、弹性蛋白、UC-II、牡蛎、鸡胸软骨、燕窝、核桃、菠萝蜜、红枣、花胶、人参、阿胶、南极磷虾、花生、血蛋白）；相对 `peptideMaterials` 只有 6 类有对应，**17 项在原料库里没有对应 L1 类目**。

**新站独有**：`桑叶肽`（/about）、`乳清肽 / 酪蛋白肽 / 大米肽 / 玉米肽 / 燕麦肽 / 芝麻肽 / 扁豆肽 / 螺旋藻肽 / 绿豆肽`（peptideMaterials 9 类）—— 共 10 项新站有、旧站 24 项无，`/products` 若要全量承接，需另外补数据（不在本次 24 条内）。

**口径冲突（需业务裁定）**：

| # | 冲突 | 现状 |
|---|---|---|
| C1 | 产品总数 | `/about` 写「29 项活性肽」；旧站 24 项；`peptideMaterials` 15 类；`/about` 代表产品 8 项 —— 四个数字互不相等（29 − 24 = 5 项未知，仅桑叶肽可识别） |
| C2 | 胶原口径 | 旧站 Collagen / Marine / Fish 三条并存；`peptideMaterials` 把牛/鱼合并为 `collagen` 一类；Marine 是否独立 SKU 未确认（Q-13） |
| C3 | 命名 | 「白蛋白肽」（旧站）vs「蛋清肽」（peptideMaterials）；「小麦低聚肽」vs「小麦肽」；「大豆肽」vs「大豆肽粉」 |
| C4 | 认证清单 | 旧站文字 8 项；`/about` 资质图 alt 含 `FDA、ISO、SGS、CNAS、MSC、FSSC 22000、HACCP、Kosher、Halal、IAF` —— CNAS / MSC / FSSC 22000 / Kosher / IAF 旧站文字清单没有，ISO 版本未写 |
| C5 | 功效表述 | 旧站 65 条直接功效宣称（抗疲劳/降血压/丰胸/改善男性功能/修复肝损伤等）；`peptideMaterials` 用 evidence tier + evidenceNote 限定，且明确「不构成功效承诺」——两套口径不能混用 |
| C6 | 剂量单位 | 旧站 `g/day` 与 `g/天` 混用；`peptideMaterials` 无剂量字段，无法交叉校验 |
| C7 | 过敏原 | 旧站全站无过敏原字段；`peptideMaterials` 有 allergen（乳/蛋/鱼/麸质/坚果/甲壳类/花生等）——旧站 24 项过敏原全缺 |

## 4. 每项 dataGaps 汇总

### 4.1 按缺失类型计数（共 360 条）

| 缺失类型 | 条数 | 说明 |
|---|---|---|
| `specSheet` | 24 | 无任何产品有 TDS/规格书 |
| `coa` | 24 | 无 COA / 检测报告 |
| `cas` | 24 | 无 CAS 号 |
| `inci` | 24 | 无 INCI 名（化妆品用途必需） |
| `testMethod` | 24 | 无检测方法（分子量分布/含量/微生物） |
| `sequence` | 24 | 无肽序列（L2 级数据完全缺失） |
| `certifications` | 24 | 无产品级认证；现行 ISO 版本未确认 |
| `applications` | 24 | 旧站从不按产品给应用方向（只有 `/about` 站级六类） |
| `price` | 24 | Slides 价格列全空 |
| `process` | 23 | 20 项完全无工艺 + 3 项只有工艺名、无参数（酶种/温度/时间） |
| `keyComponents` | 21 | 17 项只有理化特性、无成分/氨基酸；另 4 项有成分但口径待核（牛胶原「18 种氨基酸」、豌豆「8 种必需氨基酸」、UC-II 商标授权、燕窝透明质酸含量） |
| `research` | 20 | 旧站研究原文未入库，需合规审核后使用 |
| `claims` | 16 | 3 项完全无宣称（collagen-peptide / wheat-oligopeptide / marine-collagen-peptide）；13 项宣称本身高风险需改写 |
| `legacy-copy` | 15 | Slides-only，站内无正文段落与产品图 |
| `fixed-legacy-typo` | 11 | 见 §1.4 |
| `nameZh` | 9 | 中文名为派生命名，待业务确认 |
| `source` | 7 | 4 项未说明 + 海参/牛源/血源等 3 项无法确认 |
| `specs` | 7 | 有指标但无量化值（或分子量单位 `Dal` 待核） |
| `allergen` | 6 | 麸质/坚果/蛋/鱼/甲壳类/花生未标注 |
| `dosage` | 4 | 3 项无剂量 + 牡蛎剂量异常未迁移 |
| `moq` | 3 | `collagen-peptide` / `wheat-oligopeptide` / `marine-collagen-peptide` 无 MOQ |
| `scope` | 1 | `collagen-peptide` 是系列总标题而非 SKU（Q-12） |
| `sku-dedup` | 1 | Marine 与 Fish 是否同一 SKU（Q-13） |

### 4.2 逐项 gap 数

见 §2 表格最后一列（合计 360）。gap 最多的 5 项：`collagen-peptide` 18、`marine-collagen-peptide` 18、`wheat-oligopeptide` 17、`oyster-peptide` 16、`albumin-peptide` 16。

## 5. 需要业务方确认的 10 个问题

1. **产品总数以哪个为准**：`/about` 写「29 项活性肽」，旧站 24 项，`peptideMaterials` 15 类。缺的 5 项（已知 1 项为桑叶肽）分别是哪些？`/products` 首版是否只上 24 项？
2. **Marine Collagen Peptide 与 Fish Collagen Peptide 是否同一 SKU**（Q-13）？若同一，`/products` 保留哪条、另一条是否 301 或别名？
3. **海参肽的原料与参数从哪来**（Q-15）：首页该区块正文整段写的是牡蛎，是否判定为 Oyster 文案错贴？海参肽是否有独立规格？
4. **牡蛎肽建议用量**：Slides 写 `500-3000g/day`，是否应为 `0.5–3 g/day`（E-09）？请书面确认后回填。
5. **认证现行版本与持有情况**：旧站 ISO 22000:2005 / ISO 9001:2008 / OHSAS 18001 已废止，企业当前持有的是 ISO 22000:2018 / ISO 9001:2015 / ISO 45001 吗？证书编号、有效期、覆盖范围？「FDA 认证」措辞是否改为「FDA 注册/符合性声明」？`/about` 图上的 CNAS / MSC / FSSC 22000 / Kosher / IAF 是否纳入正式清单？
6. **价格与 MOQ 展示**：Slides 价格列全空（Q-07），`/products` 是否公开价格？不公开时前端统一走「询价」CTA？`<50kg / <100kg / <1000kg` 是否为真实起订量（是否含样品量）？
7. **65 条旧站功效宣称的可标边界**：按中国（普通食品/保健食品）、欧盟（Reg. 1924/2006）、美国（DSHEA）分别给出「可保留 / 须改写 / 须删除」清单与替代文案。重点：美白、丰胸、改善男性功能、修复肝损伤、改善骨关节炎、促进脑发育、防护辐射。
8. **规格书与检测资料**：24 项均无 TDS / COA / CAS / INCI / 序列 / 检测方法，能否提供？分子量单位统一为 `Da`（旧站写 `Dal`），「平均约 500 Da」是否有实测报告？
9. **中文商品名定稿**：9 项旧站无中文名（本文件为直译或借用新站口径）；「白蛋白肽」是否统一为「蛋清肽」？「牛骨胶原蛋白肽」与 `Bovine Collagen Peptide` 是否 1:1？
10. **`collagen-peptide` 是否作为独立商品**：首页只有标题无正文（Q-12），它是系列总标题还是可售 SKU？若是系列，`/products` 是否用其承载 3 条胶原子项？

## 6. 验证记录

```powershell
$j = Get-Content frontend/src/knowledge/products.json -Raw -Encoding UTF8 | ConvertFrom-Json
$j.Count          # 24
($j.slug | Sort-Object -Unique).Count   # 24（slug 唯一）
```

附加检查（均通过）：`price` 字段 → 0 处；`certifications` 条目总数 → 0；`claims` 未带 `claimStatus` 的条数 → 0；`nameZh`/`nameEn` 空值 → 0；`ISO 22000:2005` / `ISO 9001:2008` / `OHSAS 18001` / `ISO 45001` / `ISO 22000:2018` / `ISO 9001:2015` 字样在 JSON 中出现 → 0 处（废弃版本名只出现在本文 §1.2 的说明中，避免被误当作现行认证）。
