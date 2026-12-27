# 莱茵分子旧官网 → 新前端：内容与资产迁移方案 v1

> 对象：旧站 `https://sites.google.com/view/rhein-molekul`（Google Sites）
> 落点：`D:\RMFOODFP\frontend`（Vite + React 19 + 三语 i18n）
> 编制：项目组（内容考古 / 资产 / 路由 / 规范 四组并行勘察后汇总）
> 状态：**决策已锁定（2026-12-25）**。D1 保留事实 + 重写文案；D2 并入现有体系 + 新增 4 页；D5 旧站图本地化救急、认证与伙伴图必须换新。D3 按三语一次到位、D4 按「展示 + 规格/MOQ/COA」执行（如有异议请提出）。前端代码尚未改动。

---

## 0. 一句话结论

旧站不是"一张白纸"：**企业叙事、8 项代表产品、4 张车间实拍、资质墙、联系方式，已经在 `/about` 页落地了约七成**。
真正缺的是 **24 项商品口径的肽产品矩阵、工厂与质量独立页、真实合作伙伴、询盘入口、旧 URL 301、以及 en/de 镜像**。
所以本次不该"整体搬运"，而应做 **补齐 + 重构 + 资产替换** 三件事，总投入约 **10 人日**。

---

## 1. 现状勘察（事实，均带证据）

### 1.1 旧站盘点

| 维度 | 实测 | 说明 |
|---|---|---|
| 页面 | **8 个** | `/`、`/home`（与根路径逐字重复）、`/about`、`/service`、`/pricing-strategy`、`/marketplace`、`/bolg`、`/privacy-policy` |
| 产品 | **24 条** | 21 条来自 `/service` 内嵌的 Google Slides 原料目录 + 3 条站内专属（Collagen / Wheat Oligopeptide / Marine Collagen） |
| 认证 | **8 项 / 6 个徽标** | 见 §8 合规红线：其中 3 项是**已废止标准版本** |
| 合作伙伴 | **10 个 logo** | 无 alt、无名称、无链接，**无法自动识别主体** |
| 图片 | **58 张原图**已本地化 | 经绑定域名 `office.rmfood.cn` 取 `=s0` 原图，最高 2048×1152，15 张 ≥1920；剩 10 张待补 |
| 原文错误 | **25 处** | 含文案错位、语法断裂、编码损坏、标准版本过期 |
| 价格 | **全空** | Slides 价格列无数据，旧站实际不具备报价能力 |

**三个结构性缺陷（必须修，不能照搬）**

1. **文案错位**：`Sea Cucumber Peptide` 标题下的整段正文写的是 Oyster（还自我重复 "oyster"/"sea oyster"）。
2. **`/service` 页名不副实**：正文只有 4 个文字块，主体是德国公共假日日历 iframe + Slides + Google Form，不是"服务介绍页"。
3. **产品信息无规格**：24 条产品没有 CAS/INCI、规格书、MOQ（仅个别）、COA 链接、检测方法，**不具备 B2B 询盘转化条件**。

### 1.2 新站盘点

| 维度 | 实测 |
|---|---|
| 路由 | **124 条记录**（公开 69 / 受保护 55），`/en` `/de` 前缀由 `i18n.ts` 的 `langFromPath()` 解析 |
| 企业展示页面 | **35 个文件**（23 个页面级 + 12 个 landing section） |
| 可复用 UI 组件 | **43 个**，统一从 `@/components/ui` 导入 |
| 语言 | **强制三语** zh-CN / en-US / de-DE；缺 key 会**静默回落中文且不报错** |
| SEO | head（canonical/hreflang/OG/JSON-LD）**自动**；`sitemap.xml` / `llms.txt` 是 `public/` 下**手工维护**，无生成脚本 |
| 构建 | `npm run build` = `tsc -b && vite build && node scripts/home-snapshot.mjs`（在 `frontend/` 下执行） |
| 质量棘轮 | `.ui-guard-baseline.json` 当前为 `{}`，即 **0 容忍**：任何新增 UI/无障碍违规直接阻塞提交 |

### 1.3 关键发现：`/about` 已经是旧站的"高级版"

`frontend/src/pages/public/AboutPage.tsx` 现有信息架构与旧站高度同构：

| 旧站模块 | `/about` 现状 | 判定 |
|---|---|---|
| 品牌叙事（Why Rhein Molekül / 愿景） | 01 企业介绍 + 愿景段 | ✅ 已承接 |
| 6 个首页产品卡 | 8 项代表产品（29 项中的 8 项） | 🟡 部分 |
| 实验室 / 样品调试间 / 检测室实拍 | 研发/酶解/UHT/喷雾干燥 4 张实拍 | 🟡 需核对是否同一批图 |
| 认证徽标墙 | 资质墙 10 项（FDA/ISO/SGS/CNAS/MSC/FSSC22000/HACCP/Kosher/Halal/IAF） | 🟡 只有文字，无证书原图与编号 |
| 联系方式 | 公司全称 / 地址 / 电话 / 手机 / 邮箱 | ✅ 已承接 |
| 地图 | 无 | ❌ 缺 |

**但 `/about` 目前仅中文，且关闭了语言切换器** —— 这是旧站迁移最大的"半成品"。

---

## 2. 团队编制（6 组）

| 组 | 职责 | 关键交付 | 人日 |
|---|---|---|---|
| **A 总控 / 架构** | 口径裁决、排期、跨组接口、验收签字 | 本方案、任务看板、验收记录 | 1.5 |
| **B 内容治理** | 24 产品结构化重写、25 处原文错误修正、三语文案 | `products.json` 产品主数据、三语文案包 | 3.0 |
| **C 资产** | 55 张图采集/清洗/去重/命名、证书原图、伙伴 logo 授权核验 | `assets-manifest.json` + 本地化资产目录 | 2.0 |
| **D 前端** | 5 个新页面 + 2 处改造 + i18n 注册 + SEO + 301 表 | 可合并的 PR 集 | 3.5 |
| **E 质量 / 合规** | 功效宣称审查、认证版本核对、a11y/性能/lint/测试门槛 | 合规意见书 + 门槛报告 | 1.5 |
| **F 业务验收** | 销售/研发确认参数、图片授权、伙伴关系真实性 | 签字确认单 | 0.5 |

> 总计 **12 人日**（含 20% 缓冲）。并行后日历工期约 **6–7 个工作日**。

---

## 3. 差距分析（Gap）

| # | 旧站资产 | 新站现状 | 差距 | 处理方式 | 优先级 |
|---|---|---|---|---|---|
| G1 | 24 项肽产品（含 Slides 21 SKU） | `/about` 只有 8 项代表产品，无商品页 | **无商品口径的产品页** | 新建 `/products` + `/products/:slug`，产品主数据落 `frontend/src/knowledge/products.json` | P0 |
| G2 | 认证 6 徽标 + 8 项 | 资质墙仅文字 | 缺证书原图/编号/有效期 | 补证书图 + 编号 + 发证机构；**废止版本必须换** | P0 |
| G3 | 工厂实拍（实验室/调试间/检测室） | `/about` 内嵌 4 张 | 无独立 URL、无参观预约 | 新建 `/quality` 工厂与质量页 | P1 |
| G4 | 10 个伙伴 logo | landing 是 8 个**匿名示例**且带"不构成背书"免责 | 不能直接上线 | 新建 `/partners`，**仅放已获书面授权的主体** | P1 |
| G5 | `/service` 询盘表单 | landing `CTABanner` 是 demo 预约（语义不符） | 无 B2B 询盘入口 | 新建 `/contact`，接 `CollaborationInquiriesPage` 后台队列 | P0 |
| G6 | `bolg` 博客（1 篇） | `/news` 三语体系完整 | 内容未迁 | 迁 1 篇 + 建立旧 slug 映射 | P2 |
| G7 | 旧站 6 个 URL | 无重定向 | 外链与 Google 收录断链 | 301 表（含 `/en` `/de` 变体） | P1 |
| G8 | 全站英文正文 | `/about` 仅中文 | 三语不齐 | `/about` 补 en/de 镜像 + `LOCALE_CAPABLE` 登记 | P0 |
| G9 | 地图（厦门/法兰克福） | 无 | 缺 | `/contact` 嵌静态地图（**不引 Google Maps JS**，避免 GDPR/性能问题） | P2 |
| G10 | 25 处原文错误 | — | 直接上线即带病 | 全部修正并留 `errata` 记录 | P0 |

---

## 4. 内容映射表（旧站 → 新前端）

| 旧站模块 | 目标落点 | 目标文件 | 改动类型 |
|---|---|---|---|
| Home「WHY RHEIN MOLEKÜL」品牌叙事 | `/about` 01 企业介绍 | `pages/public/AboutPage.tsx` | 改写现有 |
| Home 6 个产品卡 + Marketplace 21 SKU | `/products` 产品矩阵 | **新建** `pages/products/ProductsPage.tsx` + `knowledge/products.json` | 新建 |
| 单产品详情（来源/工艺/成分/功效/用量） | `/products/:slug` | **新建** `pages/products/ProductDetailPage.tsx` | 新建 |
| Pricing-strategy「Best Price / Collagen Portfolio」 | `/products` 顶部价值主张 + `/contact` 报价说明 | 同上 | 并入 |
| About 实验室 / 调试间 / 检测室 | `/quality` 工厂与质量 | **新建** `pages/public/QualityPage.tsx` | 新建 |
| About 认证徽标墙 | `/quality` 证书区 + `/about` 资质墙 | 同上 + `AboutPage` | 改造 |
| About 合作伙伴 logo 墙 | `/partners` | **新建** `pages/public/PartnersPage.tsx` | 新建（**待授权**） |
| About / Home 联系方式 + 地图 | `/contact` | **新建** `pages/public/ContactPage.tsx` | 新建 |
| `/service` 询盘表单 | `/contact` 表单 | 同上 + 复用 `CollaborationInquiriesPage` 后台 | 新建 |
| `bolg` 博客 | `/news/:slug` | 现有 `pages/news/*` | 内容迁移 |
| 旧站 6 个 URL | 301 映射 | `App.tsx` 路由层 + `frontend/public/_redirects`（按部署环境） | 新建 |
| 全站英文正文 | 三语文案 | `src/i18n/{zh-CN,en-US,de-DE}/` | 新增 key |

**设计口径（统一遵守，来自 `standards-checklist.md`）**

- 只用 `@/components/ui` 的 43 个既有组件，不新造基础原语。
- 颜色一律用 `var(--color-*)`；**注意文档与代码不一致**：规范写主色 `#10b981`，`base.css` 实测 `--color-primary-500: #518F77`，**以代码为准**。
- 间距 `--space-*` 未进 `@theme`，只能用 `var()` 消费。
- 新页面必须：三语 key 齐全 → 登记 `localePath.ts` 的 `LOCALE_CAPABLE` → `PageSEO` 传齐 props → 图片走 `public/` 绝对路径。

---

## 5. 实施路线（S0–S5）

| 阶段 | 内容 | 产出 | 工期 |
|---|---|---|---|
| **S0 决策与冻结** | 拍板 §9 的 5 个决策；冻结旧站快照；确定产品主数据字段表 | 决策纪要、`products.schema.json` | 0.5d |
| **S1 内容治理** | 24 产品结构化（原料/工艺/成分/功效/用量/MOQ/规格/COA）；25 处原文错误修正；三语文案 | `products.json`、三语文案包、`errata.md` | 2d |
| **S2 资产** | ✅ 58 张原图已本地化到 `public/legacy/rhein-molekul/`（16.9 MB，最高 2048px）；剩 10 张待补；证书图需换现行版 | `assets-manifest.json`、资产目录 | 2d |
| **S3 前端开发** | 🟡 进行中：`/products`（列表 + 24 项详情，三语）已落地并过门槛；`/quality`、`/partners`、`/contact`、`/about` 英德镜像、301 表待做 | PR 集 | 3d |
| **S4 质量与合规** | 12 条门槛全跑、合规意见书、视觉走查（1440/1024/390 三档）、Lighthouse | 门槛报告、合规意见书 | 1d |
| **S5 灰度发布** | 预览环境验收 → 正式环境；旧 URL 301 回归 | 上线清单 | 0.5d |

**关键依赖链**：S1 产品主数据 → S3 产品页；S2 证书图 → S3 质量页；S0 授权结论 → S3 伙伴页（**无授权则不做该页**）。

### 5.1 实施进度（2026-12-27）

S3 全部完成：四页新建 + `/about` 扩写三语 + 旧站重定向。

| 项 | 状态 | 证据 |
|:--|:--|:--|
| 数据层 `src/knowledge/products.ts` | ✅ | 24 项，族归类显式登记，缺字段保持 `null` |
| 列表页 `/products` | ✅ | 搜索 + 四族筛选 + 状态徽标（「资料待补」/「有工艺说明」） |
| 详情页 `/products/:slug` | ✅ | 只渲染已发布字段；缺失项进「资料待补」折叠区 |
| 数据层 `src/knowledge/quality.ts` | ✅ | 10 条资质（旧站原话 + 现行版本 + 可信状态）+ 2 张实景 |
| 质量页 `/quality` | ✅ | 资质表格（需换证 / 需核实 / 非认证）+ 检测文件 + 工厂实景 |
| 数据层 `src/knowledge/partners.ts` | ✅ | 9 家具名机构，按科研 / 园区 / 产业分组 |
| 伙伴页 `/partners` | ✅ | 只列名录，不贴标志，不写合作形式 |
| 联系页 `/contact` | ✅ | 联系信息 + 询盘表单（本地拼 mailto，不收集数据） |
| 文案层 `src/content/aboutCompany/` | ✅ | `AboutCompanyCopy` 13 个顶层字段 / 156 条文案，三语同形 |
| 公司简介 `/about` | ✅ | 582 → 481 行，文案全部外置；抽取前后截图 SHA256 完全一致 |
| `/about` 英德镜像 | ✅ | 移除「强制归位中文 + 关闭语言切换器」，页脚 `zhOnly` 已去掉 |
| 旧站重定向 | ✅ | 6 条（`/home` `/service` `/pricing-strategy` `/marketplace` `/bolg` `/privacy-policy`） |
| 三语 | ✅ | i18n 命名空间 46+39+17+34 键；about 走 content 模块，另有 7 条结构测试 |
| SEO | ✅ | `PageSEO` + `routeTitles` + `sitemap.xml`（共 49 个 URL，新增页四组 hreflang） |
| 门槛 | ✅ | typecheck / ui:guard / i18n:guard / theme / landing:guard / lint / build 全通过，新增单测 32 条 |

**质量页的取舍**：旧站 6 张证书徽标**一张都没上墙**。逐张目视核对后确认——
HACCP 无证书编号、BRC 已更名 BRCGS、FSSC 未标版本、FDA 根本不是认证、
GME 是协会会员、HALAL 无发证机构；其中 FDA 那张还有截图白块。
改为「标准 / 旧站表述 / 现行版本 / 状态」表格，逐条说明为何不能直接引用。
详见 `errata.md` 的「证书与伙伴标志的目视复核」。

**伙伴页的取舍**：旧站 9 张伙伴标志全是具名机构（TU Clausthal、TUM、JLU Gießen、
爱媛大学、中国农业大学、松谷化学等）。机构名属事实陈述，可以文字列名录；
但使用他人商标需书面授权，且旧站从未说明合作形式——因此只列名录 +
「合作形式以双方签署文件为准」，不写「战略合作伙伴」。

**联系页的取舍**：不做假提交。表单填完只在本地拼一封 mailto 交给用户邮件客户端，
本站不收集任何数据，因此不需要「提交成功」的假反馈，也不存在丢单。

**公司简介的合规修订**：旧稿 facts 写「生产资质 EU-GMP 认证工厂」、优势项标题写「认证工厂」，
但旧站从未提供证书编号、工厂主体与认证范围，`/quality` 已把 GMP 标为「需核实」。
两页自相矛盾会直接被买方看出来，故三语同步改为「生产体系 EU-GMP 参照执行」并注明以证书原件为准。
这是本轮唯一一处对原文的实质性改写，业务能提供证书即可改回。

**未做的部分（明确记录，不留隐性缺口）**：
1. 四个新页与 `/about` 未进 `home-snapshot.mjs` 的预渲染列表 —— 与 `/peptide-dictionary`、`/news` 同等待遇，靠 SPA 回退外壳 + 运行时 `PageSEO`。若要求爬虫无 JS 也能读到正文，需另立一项给该脚本加 body 生成器。
2. 24 个详情页未进 `sitemap.xml` —— 其中 17 个只有名称、无任何实质正文，收录价值为负，等业务补齐规格后再批量加。
3. en/de 页不加载旧站中文海报（图中已烧入中文标题与二维码），改用排版卡；中文页正常展示海报。
4. `/quality` 的「第三方检测」只写「机构与项目按项目约定」，未点名任何检测机构 —— 旧站没有提供，不臆造。
5. `/contact` 的法定名称与注册地址未写全称 —— 旧站 `INC` 与 `CO., LTD.` 两说并存，待业务确认。
6. 旧域名上的**真 301** 做不到：Google Sites 无自定义重定向能力，当前是客户端重定向，只兜住已落到新域名的旧链接。详见 `redirects.md`。
7. 旧站 `/bolg` 的长文《30-Day Vegan Challenge》正文未迁移，只把入口指向 `/news`。


---

## 6. 交付物清单

**内容类**
- `docs/legacy-site/rhein-molekul/content-inventory.md` / `.json` ✅ 已完成（8 页 / 24 产品 / 8 认证 / 10 伙伴 / 55 图 / 25 错误）
- `frontend/src/knowledge/products.json`（24 项商品主数据）
- 三语文案包（zh-CN / en-US / de-DE）

**资产类**
- `frontend/public/legacy/rhein-molekul/{hero,products,facility,certifications,partners,brand}/`
- `docs/legacy-site/rhein-molekul/assets-manifest.json`

**工程类**
- 5 个新页面 + `AboutPage` 改造 + 301 映射
- `docs/legacy-site/rhein-molekul/standards-checklist.md` ✅ 已完成（12 条验收）
- 合规意见书 `compliance-notes.md`

---

## 7. 质量门槛（合并前必须全绿）

1. `npm run theme:validate` / `theme:gate`
2. `npm run ui:guard`（**0 容忍**，baseline 为空）
3. `npm run i18n:guard`（`ai/common/nav/titles` 四命名空间）
4. 新页面的 `pages.*` key 三语齐全（`__tests__/*KeyRegistration`）
5. `tsc -b` 零错误
6. `vitest` 全绿（新增页面至少 1 个渲染测试 + 1 个 key 注册测试）
7. `geoFiles.test.ts`（sitemap/llms.txt 手工同步）
8. 图片走 `mediaUrl` 规范
9. `LOCALE_CAPABLE` 登记
10. 路由 title 唯一（`routeTitles`）
11. 三档响应式视觉走查（1440 / 1024 / 390）
12. Lighthouse：Perf ≥ 90、A11y ≥ 95、SEO ≥ 95

---

## 8. 风险与合规红线

| 风险 | 事实 | 对策 |
|---|---|---|
| **功效宣称** | 旧站写 "enhance skin elasticity"、"support bone health" | 中国站按《广告法》《食品安全法》改写为原料/工艺描述；**禁止**保健功能、疾病预防、治疗表述。交由 E 组逐条过审 |
| **认证版本过期** | 旧站列 `ISO 22000:2005`、`ISO 9001:2008`、`OHSAS 18001` —— 均已废止 | 必须换为现行版本（ISO 22000:2018 / ISO 9001:2015 / ISO 45001），或下线对应徽标 |
| **SGS 全称错译** | 旧站写 "Swiss General Society of Surveillance" | 改为 Société Générale de Surveillance |
| **伙伴 logo 授权** | 10 个 logo 无名称无链接，无法确认合作关系 | **未获书面授权一律不上线**；`/partners` 可延后 |
| **图片版权** | 旧站图片为 Google Sites 托管，未见授权声明 | 迁移前由 F 组确认是否自有；非自有图替换为自有实拍或授权图库 |
| **图床失效** | 全部图片依赖 `sites.google.com` CDN | 必须本地化，禁止线上直接引用 |
| **图片是「成品海报」** | 产品图里烧死了中英文标题、二维码、A MOER / RHEINPHARMA 标志、HACCP 徽标 | 不能直接当多语产品图：中文页可用，en/de 页需重制纯底图，否则等于把中文文案嵌进英文页 |
| **三语静默回落** | 缺 key 不报错，会静默显示中文 | 靠测试硬门槛兜底，不靠人眼 |
| **旧站三套法定主体名** | Home / About / 页脚各一套 | 统一为「莱茵（厦门）分子生物科技有限公司」+ 德国主体说明，交 E 组裁定 |

---

## 9. 需要你拍板的 5 个决策

| # | 决策点 | 选项 | 结论 |
|---|---|---|---|
| D1 | **内容口径** | ① 原文照搬 ② 保留事实、重写文案 ③ 完全重构叙事 | ✅ **②** 24 产品事实保留，文案重写，25 处错误全修 |
| D2 | **页面落点** | ① 并入现有 `/about` 体系 + 新增 4 页 ② 另建独立企业官网路由组 `/corp/*` | ✅ **①** 扩写 `/about`，新建 `/products`、`/quality`、`/partners`、`/contact` |
| D3 | **语言范围** | ① 先中英，德文后补 ② 三语一次到位 | ⏳ **②**（默认执行，如需调整请提出） |
| D4 | **产品数据深度** | ① 只做展示 ② 展示 + 规格/MOQ/COA 下载 | ⏳ **②**（默认执行，旧站无价格，价格字段不生成） |
| D5 | **图片策略** | ① 沿用旧站图 ② 旧站图 + 重拍补充 ③ 全部重制 | ✅ **②** 旧站图本地化救急，认证/伙伴图必须换新 |

---

## 附录：证据文件索引

| 文件 | 内容 |
|---|---|
| `docs/legacy-site/rhein-molekul/content-inventory.md` / `.json` | 8 页正文、24 产品、8 认证、10 伙伴、55 图登记、25 处原文错误、15 个待确认项 |
| `docs/legacy-site/rhein-molekul/routes-inventory.md` | 124 条路由、35 个企业展示页面、可复用 4 项、必须新建 5 项 |
| `docs/legacy-site/rhein-molekul/standards-checklist.md` | 43 个组件、三语机制、SEO 机制、12 条验收门槛、3 处文档与代码不一致 |
| `docs/legacy-site/rhein-molekul/_raw/*.html` | 旧站 6 个页面的原始 HTML 快照（离线复现用） |
