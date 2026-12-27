# Rhein Molekül 旧站勘误与合规修正表（errata）

> 角色：内容治理组 · 勘误与合规小组。工作目录 `D:\RMFOODFP`。
> 输入事实源：`docs/legacy-site/rhein-molekul/content-inventory.json`（`originalTextErrors[25]`、`pages[8]`、`certifications[8]`、`company`、`contacts[8]`）与同目录 `content-inventory.md`。
> 新站口径参照：`frontend/src/pages/public/AboutPage.tsx`（01/02/03 节正文与页首文案纪律注释）、`frontend/src/pages/landing/sections/PeptideMaterials.tsx:1-10`（「不写功效承诺」）。
> 性质：**只写 docs，不改前端源码**。本表只做勘误与合规改写建议，不新增旧站没有的事实；涉及需业务确认的项一律标注，不擅自拍板。

---

## 1. 勘误总表（25 条，逐条不漏）

错误类型取值：`错位` / `拼写` / `语法` / `编码` / `标准过期` / `主体不一致` / `格式`。

| # | 位置（页面/段落） | 原文（逐字） | 修正后 | 错误类型 | 依据 |
|---|---|---|---|---|---|
| E-01 | 首页 H-14 `SEA CUCUMBER PEPTIDE`（标题下整段） | `Oyster, commonly known as "oyster" or "sea oyster," belongs to the mollusk category and is the largest cultivated bivalve mollusk worldwide. Oysters contain abundant proteins (40% ~ 60%), glycogen (10% ~ 40%), vitamins, taurine, and trace elements.` | **整段作废，按海参肽重写**（见 §2.1）。修正要点：原料改为「海参（sea cucumber，棘皮动物门）」；保留原段可用事实（低分子量、易吸收、溶解性好、稳定性与流动性好，取自 Slides 海参肽特性列）；删去牡蛎专属数据（蛋白 40%–60%、糖原 10%–40%、牛磺酸、软体动物、双壳类、「海之乳」）。 | 错位 | inventory `originalTextErrors` E-01；`pages.home.sections[H-14]`；`products[sea-cucumber-peptide]`（Slides #11 为独立 SKU）。结论：把 Oyster Peptide 文案误贴到 Sea Cucumber 标题下 |
| E-02 | 首页 H-14（同上段末句） | `lt has earned the moniker of"Sea Milk" due to its rich nutritional content` | 整句随 E-01 删除。若保留「海之乳」这一俗称，须改为**牡蛎肽**（Oyster Peptide）条目下的表述，写作 `It has earned the moniker of "Sea Milk" due to its rich nutritional content.`（`lt`→`It`；`of"`→`of "` 补空格；句末补句号） | 拼写 | inventory E-02：`lt` 系 `It` 的 I→l 误识别；`"Sea Milk"` 前缺空格；整段缺句末标点 |
| E-03 | 首页 H-15 `SOY PEPTIDE` 第 3 句 | `t can completely dissolve under acidic or alkaline conditions within the pH range of 2 to 10` | `It can dissolve under acidic or alkaline conditions within the pH range of 2 to 10` | 拼写（丢首字母） | inventory E-03：`t` 应为 `It`。另：原句中 `completely`（溶解程度到顶）属绝对化表述，一并弱化为 `dissolve` |
| E-04 | 首页 H-13 `COLLAGEN TRIPEPTIDE` 第 1 句 | `is a type of low. molecular-weight peptide` | `is a type of low-molecular-weight peptide`（低分子量肽） | 拼写（多余句点/断词） | inventory E-04：`low.` 中多了一个句点 |
| E-05 | 首页 H-13 段末 | `Collagen Tripeptides hold the potential to enhance skin health and elasticity` | 段末补句号，并按合规口径改写为 `...and are composed of essential amino acids such as proline and hydroxyproline.`（原文句仅补标点则写成 `...enhance skin health and elasticity.`，但**不建议保留该功效句**，见 §5 映射表） | 格式（缺句末标点） | inventory E-05：段落结尾缺句号 |
| E-06 | 首页 H-17 `PEA PEPTIDE` 第 2 句 | `Pea protein content follows next. containing all eight essential amino acids for human health.` | `Pea protein content follows next, containing all the essential amino acids required by the human body.`（分号/逗号连接，删除断裂句号；氨基酸数量改为不写具体数字） | 语法 | inventory E-06：句号后接 `containing` 导致句法断裂；`eight essential amino acids` 与营养学常识（成人 9 种）不一致，数量无法自证，故不写具体数目 |
| E-07 | 首页 H-04 `WHY RHEIN MOLEKÜL? (2)` | `or business visionar y` | `or business visionary`（有远见的商业决策者） | 拼写（断行拆词） | inventory E-07：`visionary` 被空格/断行拆成 `visionar y` |
| E-08 | 首页 H-12 `BOVINE COLLAGEN PEPTIDE` 第 3 句 | `It is rich in 18 essential amino acids` | `It is rich in amino acids such as glycine, proline and hydroxyproline`（或按事实写作「含胶原蛋白、硫酸软骨素（chondroitin）、B 族维生素及钙、磷、铁等矿物元素」） | 语法（表述不严谨） | inventory E-08：胶原蛋白以非必需氨基酸（甘氨酸/脯氨酸/羟脯氨酸）为主，「18 种必需氨基酸」不成立 |
| E-09 | Slides #4 `Oyster Peptide` 建议用量 | `500-3000g/day` | `500–3000 mg/day`（保留原数值量级，仅修正单位；**数值本身需业务确认**） | 格式（数量级/单位异常） | inventory E-09：同类肽为 0.5–6 g/day，500–3000 g/day 数量级异常，疑漏小数点或单位；属业务数据，勘误只改单位不改数值 |
| E-10 | Slides #11/#12/#13/#14/#15 建议用量 | `0.5-6g/天`、`3-10g/天` | 统一为 `0.5–6 g/day`、`3–10 g/day`（全表 `g/day`；数字区间用 en dash） | 格式（中英单位混用） | inventory E-10：同一表内 `g/天` 与 `g/day` 混用 |
| E-11 | Slides #13 产品名 | `Red Jujube Peptie` | `Red Jujube Peptide`（红枣肽） | 拼写 | inventory E-11：`Peptie`→`Peptide` |
| E-12 | Slides #7 `Bird's Nest Peptide` 研究列句首 | `oint research with the Institute of Process Engineering` | `Joint research with the Institute of Process Engineering`（与中国科学院过程工程研究所合作研究） | 拼写（丢首字母） | inventory E-12：`oint`→`Joint` |
| E-13 | Slides #11 `Sea Cucumber Peptide` 研究列 | `Stability and Mobility of Li Yong, Faculty of Medicine, Peking University` | **整句删除**，研究列置「待补」（不可引用的研究条目） | 语法（语义不成立） | inventory E-13：语义不成立（疑似作者/机构串行），不能作为研究引用 |
| E-14 | Slides #16 `Flower Gum Protein Peptide` 功效列 | `onifying Kidney, Nourishing Essence...` | 句首改 `Tonifying Kidney, Nourishing Essence` 仅解决拼写；**整条功效列按合规口径删除改写**（见 §5） | 拼写（丢首字母） | inventory E-14：`onifying`→`Tonifying` |
| E-15 | Slides #1 等产品名行 | `鱼胶原蛋白肽�Fish Collagen Peptides` | `鱼胶原蛋白肽（Fish Collagen Peptides）` | 编码 | inventory E-15：中英文之间出现替换字符 U+FFFD `�`，PPT 导出编码损坏，需从原始 PPT 重新导出 |
| E-16 | Slides 页脚 | `Web：www.aomgr.com / store.amoge.com` | `Web: www.amogr.com / store.amogr.com`（**域名需业务确认**） | 主体不一致 | inventory E-16 / openQuestions Q-04：与邮箱域名 `amogr.com` 不一致；`Web：` 为全角冒号，英文语境应为半角 `Web:` |
| E-17 | `/marketplace` M-02 小标题 | `B2B AMOGR MARKETPLACE` | 若 AMOGR 为母品牌则保留并加中文括注「B2B AMOGR 市场（AMOGR Marketplace）」；若为笔误则改 `B2B AMOGR MARKETPLACE` 对应品牌名。**需业务确认母品牌关系** | 主体不一致 | inventory E-17：AMOGR 与 Rhein Molekül 关系未说明（母品牌/子品牌/笔误） |
| E-18 | `/marketplace` 认证清单第 8 项 | `SGS (Swiss General Society of Surveillance) – Product and System Certification` | `SGS（Société Générale de Surveillance，瑞士通用公证行）– Product and System Certification` | 拼写（错译）/ 标准过期（全称） | inventory E-18；migration-plan §8：SGS 全称应为 `Société Générale de Surveillance`，`Swiss General Society` 属意译错译 |
| E-19 | `/marketplace` 认证清单第 3/4/6 项 | `ISO 22000:2005 – Food Safety Management System` / `ISO 9001:2008 – Quality Management System` / `OHSAS 18001 – Occupational Health and Safety Management System` | `ISO 22000:2018 – Food Safety Management System` / `ISO 9001:2015 – Quality Management System` / `ISO 45001 – Occupational Health and Safety Management System` | 标准过期 | 见 §3 认证版本对照表；**企业是否实际持有现行版证书需业务确认** |
| E-20 | 全站页脚 G-07 地址 | `Xiamen Torch Hi-tech Industrial Development ZoneHuli District, Xiamen` | `Xiamen Torch Hi-tech Industrial Development Zone, Huli District, Xiamen, China`（厦门火炬高技术产业开发区湖里区，中国厦门） | 格式（缺空格） | inventory E-20：`Zone` 与 `Huli` 之间缺空格；`China` 按 privacyPolicy 版补全 |
| E-21 | 全站页脚 G-06 邮箱 | `INFO@AMOGR.COM，LAMBERT@AMOGR.COM` | `info@amogr.com, lambert@amogr.com`（统一小写，半角逗号 + 空格） | 格式（全角逗号）/ 格式（大小写） | inventory E-21：两个邮箱之间用中文全角逗号；邮箱大小写需归一（openQuestions：`Info@amogr.com` 与 `INFO@AMOGR.COM` 并存） |
| E-22 | `/bolg` 页面标题 | `BOLG` | `BLOG`（博客）；旧路径 `/bolg` 保留 301 重定向到 `/blog` | 拼写 | inventory E-22：应为 `BLOG`，线上 URL 已固化 |
| E-23 | `/service` S-03 `CONSULTATION` 与 S-04 `IDEAS` | `No more guessing, give us a call.`×2 | 两处改为不同 CTA：S-03 → `Tell us the material you need, and we will reply with options.`（告知所需原料，我们回以方案）；S-04 → `Bring us your idea, and we will map it to available qualities.`（带着想法来，我们对应到现有品质档） | 格式（重复文案） | inventory E-23：同一句 CTA 在 CONSULTATION 与 IDEAS 下完全重复 |
| E-24 | `/about` A-04 公司总述主标题 | `RHEIN MOLEKÜL 丨YOUR TRUSTED NATURAL SUPPLIER FOR INNOVATIVE BIOTECHNOLOGY` | `RHEIN MOLEKÜL \| YOUR TRUSTED NATURAL SUPPLIER FOR INNOVATIVE BIOTECHNOLOGY`（竖线为半角 `\|`；正文书写不带反斜杠） | 编码（全角字符） | inventory E-24：分隔符用了汉字「丨」（U+4E28）而非竖线 `\|` |
| E-25 | `/pricing-strategy` P-02 vs 首页 H-07 | `Our streamlined organizational structure enables us to offer raw materials at exceptionally fair rates` vs `Our streamlined operations and optimized supply chain enable us to offer high-quality products at competitive prices` | 统一为一套措辞：`Our streamlined operations and optimized supply chain enable us to offer natural ingredients at competitive prices`（精简运营与优化供应链，使我们能以有竞争力的价格供应天然原料） | 主体不一致（同一卖点两套措辞） | inventory E-25：同一卖点两种写法，迁移需统一 |

> 说明：E-01～E-25 与 `originalTextErrors[25]` 一一对应，编号沿用 inventory，便于追溯。
> E-09、E-13、E-15、E-16、E-17 属**需业务/资产确认**项：勘误给出处理方向，不代替业务拍板数值、域名与品牌关系。

---

## 2. 三条结构性问题（重点标注）

### 2.1 ① Sea Cucumber 段落整段写成 Oyster —— 需整段重写

**问题**：首页 H-14 标题为 `SEA CUCUMBER PEPTIDE`（海参肽），标题下整段正文却在描述牡蛎（Oyster），且段内自我重复（`oyster` 与 `sea oyster` 同义）。Slides 中 `Sea Cucumber Peptide`（#11）与 `Oyster Peptide`（#4）是两个独立 SKU，故判定为**文案错位**，不是真卖牡蛎。

**原文（逐字）**：
`Oyster, commonly known as "oyster" or "sea oyster," belongs to the mollusk category and is the largest cultivated bivalve mollusk worldwide. Oysters contain abundant proteins (40% ~ 60%), glycogen (10% ~ 40%), vitamins, taurine, and trace elements. lt has earned the moniker of"Sea Milk" due to its rich nutritional content`

**重写后的海参肽段落（建议稿，仅用旧站已有事实）**：
`Sea cucumber peptide is derived from sea cucumber (Holothuroidea, an echinoderm) through hydrolysis, yielding a low-molecular-weight peptide that is easy to absorb and readily soluble. The peptide shows good stability and flowability in powder form.`

**处理规则**：
1. 牡蛎专属事实（蛋白 40%–60%、糖原 10%–40%、牛磺酸、软体动物、双壳类、「海之乳」）**全部移出**海参段落，如仍需展示，回填到 Oyster Peptide（Slides #4）条目下。
2. 海参段落只保留 Slides 海参肽特性列可核的事实：低分子量、易吸收、溶解性好、稳定性与流动性好。
3. 原文的牡蛎段落中的「功效」句（抗疲劳、增强免疫）**不得迁入**海参段落（见 §5）。
4. 原文该段的 `lt`、`of"`、句末缺标点（E-02）随整段重写一并消除。

### 2.2 ② `/service` 页名不副实 —— 需改名或重定位

**问题**：`/service` 页面真实文字只有 4 个区块（`CUSTOMER SERVICE` / `CONSULTATION` / `IDEAS` / `DIRECTORY LISTING`），页面主体是三个第三方嵌入：德国公共假日日历（模板噪声，已判定丢弃）、Google Slides 原料目录、Google 询盘表单。名称为「服务」，实质是「客服与询盘入口 + 原料目录」。

**处理规则**：
1. **不迁移** `SERVICE` / `RHEIN MOLEKÜL SERVICE` 这一对页名（S-01）。
2. 德国公共假日日历**整块丢弃**（inventory §0.3 已判定模板噪声，与业务无关）。
3. 页面功能拆分落点（沿用 migration-plan §7 的既有决定，不在本文档新增决策）：询盘表单 → `/contact`；原料目录 → 产品/规格页；客服承诺与咨询话术 → 服务区块。
4. 若仍保留「服务」语义，页面名称建议改为「客户服务与合作咨询」（或「服务与询盘」），避免以「服务」命名却只呈现客服话术 + 嵌入件。

### 2.3 ③ 三套法定主体名并存 —— 需业务裁定后全站统一

**问题**：站内并存三套（及以上）主体名，且新旧站之间也有差异：

| 出现位置 | 原文写法 | 性质 |
|---|---|---|
| 首页 H-06 / About A-01 / 页脚 G-05 | `RHEIN (XIAMEN) MOLEKÜL BIOTECH INC` | 全大写版 |
| About A-03 / 页脚 G-08 版权 | `Rhein (Xiamen) Molekül Biotech Inc` | 首字母大写版（`legalNameVariants` 另含带句点 `Inc.`） |
| Slides §6.1 | `RHEIN MOLEKÜL BIOTECH INC` | 无 Xiamen 版 |
| Slides §6.1（中文） | `莱茵（厦门）分子生物科技有限公司` | 中文法定名 |
| 新站 `AboutPage.tsx:512`（既有口径，非旧站） | `RHEIN (XIAMEN) MOLEKÜL BIOTECH CO., LTD.` | 新站英文名与旧站 `INC` 不同 |

**处理规则**：
1. 中文对外一律用「莱茵（厦门）分子生物科技有限公司」（与 migration-plan §8 的裁定方向一致）。
2. 英文法定名以营业执照登记为准，**`INC` / `CO., LTD.` 二者只能留一个**，需业务提供证照确认；确认前文档中标注「待核」，不得自行选一。
3. 品牌名与法定名分离：品牌 `Rhein Molekül`（莱茵分子）用于叙事，法定名只用于页脚、联系卡、版权行等法务位。
4. 德国法兰克福（Alte Falterstraße 24, 65933 Frankfurt am Main）为另一主体/办公地，需业务说明其法律角色（分公司/代表处/合作方），再决定是否作为「德国主体」并列展示；未确认前文案只说「德国与厦门两地团队」，不说「总部在德国」（旧站 A-05 的 `Based in Germany` 与页脚中国法定主体冲突）。

---

## 3. 认证版本对照表（废止 → 现行）

| 旧站原文（逐字） | 状态 | 现行/正确写法 | 备注 |
|---|---|---|---|
| `ISO 22000:2005 – Food Safety Management System` | **已废止版本** | `ISO 22000:2018 – Food Safety Management System`（食品安全管理体系） | 2005 版已被 2018 版替代，证书须换版或重新认证 |
| `ISO 9001:2008 – Quality Management System` | **已废止版本** | `ISO 9001:2015 – Quality Management System`（质量管理体系） | 2008 版已失效 |
| `OHSAS 18001 – Occupational Health and Safety Management System` | **已废止标准** | `ISO 45001 – Occupational Health and Safety Management System`（职业健康安全管理体系） | OHSAS 18001 已撤销，ISO 45001 以其为基础制定；属**标准替换**而非版本升级，原证书不能平移 |
| `ISO 14001 – Environmental Management System` | 未标注版本（表述不完整） | `ISO 14001:2015 – Environmental Management System`（环境管理体系） | 旧站未写年号；若沿用须补现行版本号，**版本待业务确认** |
| `HACCP – Hazard Analysis and Critical Control Points` | 无版本号（HACCP 为体系/原则，不以「年号」表述） | `HACCP – Hazard Analysis and Critical Control Points`（危害分析与关键控制点） | 保留原写法即可；HACCP 通常通过第三方体系认证体现，不宜与 ISO 并列成「证书年号」 |
| `SGS (Swiss General Society of Surveillance) – Product and System Certification` | 全称错译 | `SGS (Société Générale de Surveillance) – Product and System Certification` | SGS 是**认证机构**，不是一项「认证标准」；应表述为「由 SGS 提供的产品与体系认证」 |
| `U.S. Food and Drug Administration (FDA)` | 主体性质错位 | `U.S. Food and Drug Administration (FDA)`（美国食品药品监督管理局） | FDA 是**监管机构**，不颁发「认证」；如需表述应写「FDA 注册/符合 FDA 相关法规」，且须有注册号佐证 |
| `Halal Certification` | 表述过泛 | `Halal Certification`（清真认证） | 需注明认证机构与证书编号，否则不构成可核背书 |

**认证合计 8 项；其中 3 项标准版本已废止（E-19），另 4 项需换表述（ISO 14001 补版本、HACCP 表述、SGS 全称、FDA 主体性质）。**

> ⚠️ **企业是否实际持有上述现行版证书，需业务确认。** 本表只解决「写法与版本是否正确」，不代表企业已持有 `ISO 22000:2018` / `ISO 9001:2015` / `ISO 45001` 的有效证书。在取得证书原件（编号、有效期、认证范围）之前，新站文案不得出现「已获认证」类断言，只能写「认证范围以证书原件为准」（与 `AboutPage.tsx` 02 节 `ac-qual-note` 的既有口径一致）。
> 另：`/about` 只有 6 个认证徽标图、`/marketplace` 正文列 8 项，数量本身不一致（inventory §2.5-2），迁移时须以证书原件为准重列。

---

## 4. 术语统一表（中英写法）

| 术语 | 统一写法（首次出现） | 后续简写 | 说明 / 旧站问题 |
|---|---|---|---|
| SGS 全称 | `SGS（Société Générale de Surveillance，瑞士通用公证行）` | `SGS` | 旧站误作 `Swiss General Society of Surveillance`（E-18） |
| 法定主体名（中文） | `莱茵（厦门）分子生物科技有限公司` | 莱茵分子（仅作品牌简称，不用于法务位） | 旧站无中文名，Slides 中文名需与执照核对 |
| 法定主体名（英文） | 以营业执照登记为准；文档中暂写 `RHEIN (XIAMEN) MOLEKÜL BIOTECH INC`（待核 `INC` / `CO., LTD.`） | — | 旧站三套写法并存（§2.3）；新站用 `CO., LTD.`，须业务裁定 |
| 品牌名 | `Rhein Molekül（莱茵分子）` | `Rhein Molekül` | 德文变音 `ü` 不可写作 `u`；品牌名不与法定名混用 |
| Company / Legal name 字段 | 中文：`公司名称`；英文：`Legal name` | — | 表单/页脚用 `Legal name`，不写 `Company Name` 与 `Legal name` 混排 |
| MOQ | `MOQ（Minimum Order Quantity，最小起订量）` | `MOQ` | 首次出现加中文括注；数值写法统一 `< 1000 kg`（千分位空格、`kg` 前空格） |
| COA | `COA（Certificate of Analysis，检验报告/分析证书）` | `COA` | 不写「检测报告」与 `COA` 混用；每批次一份 |
| HACCP | `HACCP（Hazard Analysis and Critical Control Points，危害分析与关键控制点）` | `HACCP` | 不写成「HACCP 认证年号」 |
| FDA | `FDA（U.S. Food and Drug Administration，美国食品药品监督管理局）` | `FDA` | 是监管机构，不称「FDA 认证」 |
| ISO | `ISO 22000:2018（食品安全管理体系）` 等 | `ISO 22000` | 引用时**必须带年号**，且年号须为现行版（§3） |
| B2B / ERP | `B2B（Business-to-Business，企业对企业）` / `ERP（Enterprise Resource Planning，企业资源计划）` | `B2B` / `ERP` | 首次出现加中文括注 |
| 原料名 | 中文为主：`海参肽（Sea Cucumber Peptide）`；英文名首字母大写、属名斜体可选 | — | 产品名中英一一对应，不得出现 `Peptie`、`�` 等损坏字符（E-11/E-15） |
| 单位与数字 | `g/day`、`mg/day`、`kg`、`pH 2–10`；区间用 en dash `–` | — | 全表禁 `g/天`（E-10）；数字与单位间留空格 |
| 标点与分隔 | 中文语境全角、英文语境半角；分隔符用半角 `\|` 或 `·` | — | 禁汉字「丨」（E-24）、禁全角逗号分隔英文邮箱（E-21） |
| 地址 | `厦门火炬高新区创业园火炬东路 11-1 号`（中文）/ `No. 11-1, East Torch Road, Torch Hi-tech Zone Entrepreneurship Park, Huli District, Xiamen, China`（英文） | — | 旧站缩写 `Zone Huli District` 不可用于正式位（E-20） |

---

## 5. 与改写稿的接口

本表的 E-01、E-05、E-08、E-14 及全部「功效宣称」项，在 `rewrite-draft.md` 中按「原料描述 + 工艺描述」口径重写；`rewrite-draft.md` 的「合规改写规则」小节给出逐条映射与**禁止出现的表述类型**。两份文档配合使用：本表负责「原文错在哪、怎么改」，改写稿负责「新站怎么写」。

---

## 附：证书与伙伴标志的目视复核（2026-12-27）

上一轮按「最近上方标题」自动打标的结论不可靠，这里逐张看图重新判定。

### 证书徽标（\public/legacy/rhein-molekul/certifications/\，6 张）

**结论：没有一张可以直接作为「有效认证」上墙。**

| 文件 | 画面实际内容 | 问题 |
|:--|:--|:--|
| \bout-09-cert.png\ | HACCP Certified Food Safety 圆标 | 通用体系标识，非第三方证书；旧站未给证书编号与发证机构 |
| \bout-10-cert.png\ | BRC FOOD CERTIFIED 绿标 | 标准已更名 BRCGS Food Safety，现行 Issue 9；旧版标识 |
| \bout-11-cert.png\ | FSSC 22000 标志 | 现行 Version 6；旧站未标版本 |
| \bout-12-cert.png\ | FDA（Food and Drug Administration）徽标 | **FDA 是监管机构，不存在「FDA 认证」**；且图片右侧有白块，是截图残留，不可直接用 |
| \bout-13-cert.png\ | GME（Gelatine Manufacturers of Europe） | 协会会员标志，**不是产品认证** |
| \bout-14-cert.png\ | HALAL 圆标 | 未标注发证机构与有效期，无法核实 |

处置：\/quality\ 页**不展示这 6 张图**，改为「标准 / 旧站表述 / 现行版本 / 状态」表格，
逐条说明需换证或需核实的原因。徽标留作内部核对素材。

### 伙伴标志（\public/legacy/rhein-molekul/partners/\，9 张）

**9 张全是具名机构，不是「匿名 logo」**——这改变了伙伴页的做法：
机构名属事实陈述，可以**文字**列名录；但**贴标志仍需书面授权**。

| 文件 | 机构 | 归类 |
|:--|:--|:--|
| \bout-15-partner.jpg\ | TU Clausthal（克劳斯塔尔工业大学） | 科研 |
| \bout-16-partner.png\ | 厦门创新创业园 Xiamen Hi-tech Innovation Center | 园区 |
| \bout-17-partner.png\ | 爱媛大学医学部附属医院 | 科研（医学） |
| \bout-18-partner.png\ | Technische Universität München | 科研 |
| \bout-19-partner.png\ | RHEINPHARMA® | 产业 |
| \bout-20-partner.png\ | 松谷化学工業株式会社 MATSUTANI | 产业 |
| \bout-21-partner.png\ | 愛媛大学 EHIME UNIVERSITY | 科研 |
| \bout-22-partner.png\ | Justus-Liebig-Universität Gießen | 科研 |
| \bout-23-partner.png\ | 中国农业大学 China Agricultural University | 科研 |

待业务确认：与上述机构的**合作形式与时间范围**（联合研究 / 委托检测 / 采购 / 仅仅认识）。
未确认前，\/partners\ 页只列名录并注明「合作形式以双方文件为准」，不写「战略合作伙伴」。

### 工厂实景（\acility/\，3 张）

- \bout-07-lab.jpg\ ✅ 实验室实拍（色谱柱、玻璃器皿、白大褂操作）
- \bout-08-debugging-room.jpg\ ✅ 车间实拍（设备调试、中控操作）
- \pricing-01-factory.jpg\ ❌ 通用楼宇图，非本公司厂房，**不采用**