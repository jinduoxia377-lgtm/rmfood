# 莱茵分子 `/landing` 落地页 · 专业级升级方案

> **版本**：v1.0（分析方案） ｜ **日期**：2026-11-01 ｜ **负责人**：团队 Lead
> **输入**：三份并行审计报告 —— `data-audit-report.md`（数据真实性/科学性）、`design-audit-report.md`（视觉/UX）、`quality-audit-report.md`（SEO/性能/可访问性/内容）
> **目标**：将现有落地页升级为「数据真实可信 + 视觉专业统一 + SEO/性能/可访问性达标」的专业级产品落地页。

---

## 一、现状与总体评估

### 1.1 当前构成（已核验）
- **技术栈**：React 18 + Vite + TypeScript，SPA；`/landing` 路由在 `App.tsx:309`。
- **架构**：`LandingPage.tsx` 编排层 + `sections/`（10 个区块）+ `data/`（纯数据）+ `shared/`（hook/工具）+ 单文件 `LandingPage.css`（37KB）。
- **布局顺序**：Hero → Features → Algorithms → SocialProof → UseCases → DataSources → Pricing → FAQ → CTA，外加 Navbar/Footer/CountdownBanner。
- **设计语言**：v6 学术风格（去渐变/发光，强调排版节奏与信息密度），已接入设计系统 token（`--color-*`、`--space-*`、`--radius-*`）。
- **数据来源**：全部为 **`data/*.ts` 硬编码**，未对接后端统计接口（`apiClient.ts` 仅用于演示对话/预约）。

### 1.2 三份审计交叉评估（专业级差距）

| 维度 | 评分 | 一句话结论 |
|:--|:--:|:--|
| 数据真实性/科学性 | **2.5 / 10** | **最严重**：20 组主张中仅 4 组准确，8 组虚构/严重失实，6 组夸大，含多项法律/合规风险 |
| 视觉设计与 UX | 6.0 / 10 | 亮色 ~7.5 较强，**暗色仅 ~3.5**（表单 1:1 不可见、白底割裂、反转色承载白字） |
| SEO/性能/可访问性 | 5.5 / 10 | 无 canonical、无预渲染、FAQ JSON-LD 不一致、懒加载名不副实、表单/图谱可访问性缺失 |

**总体判断**：页面在「技术架构、设计语言、动效克制、安全（无 dangerouslySetInnerHTML、无重型图表库）」上已达到良好水平；但**「数据」是系统性失真的重灾区**，且**暗色模式与 SEO 存在功能性故障**。离「专业级」的核心差距是**数据可信度**与**暗色/SEO 完整性**，而非样式美观度。

---

## 二、核心发现（按风险与影响排序）

### 🔴 A. 数据真实性与科学性（最高优先 —— 用户核心诉求）

**核验 20 组主张：准确 4 ｜ 夸大/口径不当 6 ｜ 虚构/严重失实 8 ｜ 无法验证 2 ｜ 口径不一 1。**

#### A-1 虚构 / 严重失实（8 组，须立即整改）
| 主张 | 页面显示 | 后端真实值 | 说明 |
|:--|:--|:--|:--|
| TCMSP 中药材 | **29,361 味** | `tcm_herbs`=**612** 味；`tcm_compounds`=13,728 | **把「化合物数量级」误当「药材味数」，高估约 48 倍**（TCMSP 官方 ~29k 为成分数，药材 ~500 味） |
| 配伍规则 | **1,240 条** | `PROHIBITED_COMBINATIONS`=**28 对**（十八反 17 + 十九畏 11）；`compatibility_rules` 表=0 | 无任何依据，真实禁忌对仅 28 对 |
| 社会证明 | **200+ 机构 / 12,000+ 日均请求 / 3,800+ 配方 / 72h 周期** | `organizations`=9、`users`=102、`ai_bot_usage`=41、`formula_generation_history`=0、`formulas`=12 | 全部虚构，差 1~2 个数量级；「+18% 月增长」「缩短 60%」亦无支撑 |
| SEO 评分 | **4.9 / 200** | 无任何评分表/数据 | 虚构 aggregateRating，误导搜索引擎 |
| 倒计时 | **限量 500 / 已开放 327**；锚点 2026-11-01 | `pre_register_requests`=13（approved 8）；**锚点已过期** | 「已开放 327」与真实 8 严重不符 |
| 合作机构 | **同仁堂健康、云南白药、华润三九、广东中医药大学、北京中医药大学、中国食品药品检定研究院、上海医药工业研究院、华佗国医馆** | `organizations` 9 条全为内部/测试组织，**无一为所述机构** | **未授权背书**：冒用真实知名机构名义宣传，涉嫌《反不正当竞争法》虚假宣传与名称权/名誉权侵权 |
| 用户评价 | **张明远「3 篇 SCI」、李思涵「年省 80 万」、陈静怡「依从性 +35%」、王浩然「94%」** | 无合作/评价/评分记录 | **冒名量化承诺**，无可核验来源 |
| 场景指标 | 29,361/1,240/860；94.2%；50+ 机构 | 见上各条 | 多数虚构，无法验证 |

#### A-2 夸大 / 误导（6 组，须修正）
| 主张 | 页面显示 | 真实值 | 说明 |
|:--|:--|:--|:--|
| 知识图谱 | **128K 节点** | `knowledge_graph_nodes`=**14,728**（边 240,143） | 夸大约 **8.7 倍** |
| 卫健委目录 | **130+ 条目** | `FOOD_HERB_MAX_DOSAGE`=**106** 种 | +23% |
| 预测准确率 | **94.2%** | 肽 ML `balanced_accuracy`≈**0.77**（77%） | 94.2 实为 `analytics_engine.py:389` 的**缓存命中率**，被误当预测准确率 |
| 协同权重 | **30/20/20/15/15** | `synergy_models.py` 实际 **25/20/15/25/15** | Bliss 实际 25%、Gibbs 15%、Network 25% |
| 定价 | **专业版 ¥299/月、¥2,899/年；企业版联系销售** | `billing_orders`：专业版 **¥199/月、¥1,999/年**、企业版 **¥19,990/年** | 多报约 45%；企业版有固定价却被「联系销售」掩盖 |
| 食品安全国标 | **380+ 条款** | `compliance_router`=1,724 条（逐条）；`data_sources`=8 条（顶层） | **口径不一**，须注明口径 |

#### A-3 无法验证 / 疑似虚构（2 组，须弱化或删除）
- **国际法规源「50+」**：无 50+ 数据集，FDA/EFSA 仅为**模拟适配器**（`collection_pipeline.py:66,91` simulated for dev）；无日本 JFSA 数据。
- **信任标识**：宣称「等保三级 / ISO 27001 / SOC 2 Type II / PIPL 合规」，后端**仅代码注释**作设计参考（`permission_lifecycle.py:22`、`data_masking.py:15-16`），无证书；**ICP 备案号「闽ICP备2025001号-1」与「闽公网安备 35020302000XXX 号」（含 `XXX` 占位符）不可核验**。

#### A-4 准确（4 组，保留）
安全阈值 61 类（`BUILT_IN_THRESHOLDS`=61）｜算法 7 引擎（7 文件均在）｜协同 5 机制（`MechanismType` 5 种）｜DFBP 5,200+（实际 7,660，**保守**，可上修）。

> **法律/合规风险（最高）**：① 未授权背书（真实机构）；② 冒名量化承诺；③ 虚构认证与不可核验备案号；④ 虚假结构化评分 4.9/200；⑤ 误导性数字（29,361/128K/1,240/94.2%/¥299）——均存在《广告法》《反不正当竞争法》《互联网信息服务管理办法》风险。

### 🔴 B. 视觉与 UX（6.0/10，暗色 3.5/10）
- **阻断**：暗色下 Pricing/CTABanner 表单输入框 `#0f172a` 文字压 `#0f172a` 背景（≈1:1），**表单不可用**。
- **高**：聊天用户气泡白字压浅绿（≈1.3:1）；Algorithms/UseCases 硬编码 `#fff` 白底（暗色 3.2:1 不达标、与暗画布割裂）；数据底座横幅暗色数值 ≈1.7:1 不可见；**无效 CSS**（`var()` 字符串拼接 alpha 产生非法颜色，装饰色条/悬停边框从不渲染）；移动端汉堡菜单 `max-height:300px` 裁切底部 CTA。
- **中**：section padding / grid gap / 卡片 padding / 圆角（4/6/8px 并存）/ 阴影不统一；正文 15px 低于 16px 基准；排版 24→15px 断崖、`.lp-h2/.lp-h3` 与 token 级别错位；Pricing/FAQ/倒计时暗色白底；Footer 11px 小字 3.1:1；Suspense 骨架与真实高度差异大（布局跳动）。
- **低**：`.lp-mono` 未定义、算法卡 4 列尾行不齐、Reveal 无 JS 兜底、导航间距、CTA 图标 13/14px 不一、暗色 Navbar 未滚动态白底。

### 🔴 C. SEO / 性能 / 可访问性 / 内容（5.5/10）
- **阻断**：① 倒计时锚点过期 → CountdownBanner 隐藏 → 内嵌 `mt-[64px]` 偏移消失 → **Hero 首行被 64px fixed 导航栏遮挡 ~16px**，稀缺性 CTA 一并消失；② SEO 全客户端注入（useEffect）且**无 canonical、无预渲染**，不执行 JS 的爬虫/微信分享读不到 OG/Twitter/JSON-LD；③ FAQ JSON-LD（7 问）与页面 FAQ（8 条）数量及文案不一致；④ **GB 14880 与 GB 28050 指向同一 PDF**（复制粘贴错误）。
- **高**：8 个 lazy section 包在同一 Suspense（挂载即全部加载，非按需）；Hero 内 ProductPreview+4 Tab 全 eager 进首屏（~70KB）；Footer `/changelog`、`/community` 死链（404）；倒计时无 aria-live；图谱节点不可键盘操作；硬编码中文未接入 i18next。
- **中**：OG 缺尺寸/`twitter:image`；静态 `index.html` 与 SEO.tsx title/description 不一致；Pricing/ComplianceTab 表单标签未关联；focus-visible 用 `outline:none`+inset 阴影且覆盖 `border-radius`；JS 平滑滚动/`<animate>` 不尊重 reduced-motion；`#demo-area` 无 scroll-margin；19047px 移动端长页无 content-visibility；CTABanner 内联 `<style>`。
- **安全面（良好）**：无 `dangerouslySetInnerHTML`；无 d3/echarts/recharts/three 进首屏（纯 SVG）；仅 Markdown href 协议未白名单（低风险）。

---

## 三、专业级升级方案（分阶段）

> **原则**：先「数据可信」与「可用性」，再「一致性」，最后「工程护栏」。所有改造**不引入重型依赖**，延续现有 token 体系与 React.lazy 策略。

### 阶段 0 —— 数据真实性与科学合规（P0，立即，最高优先）
**目标**：消除一切失实/虚构/不可验证主张，替换为可验证真实值或合规措辞。

| # | 改造点 | 处理 |
|:--|:--|:--|
| 0.1 | TCMSP 药材 29,361 味（dataSources/useCases/SEO 三处） | 改 **「612 味中药材 / 13,728 化学成分 / 3,339 靶点」** |
| 0.2 | 配伍规则 1,240 条 | 改 **「28 对配伍禁忌（十八反 17 + 十九畏 11）」**；或注明「内置约束 83 条」 |
| 0.3 | 社会证明 200+/12,000+/3,800+/72h | 改 **「9 家机构 / 102 用户 / 12 个配方方案」**，或标注「实验室内部数据」，删除「+18%/缩短 60%」 |
| 0.4 | 预测准确率 94.2% | 改 **「约 77%（balanced_accuracy，5 折验证）」**；**严禁用缓存命中率指代预测准确率** |
| 0.5 | 知识图谱 128K | 改 **「约 14.7K 实体节点 / 24 万关联边」** |
| 0.6 | 卫健委 130+ | 改 **「106 种法定药食同源物质」** |
| 0.7 | 食品安全国标 380+ | 注明口径：**「收录 1,724 项食品安全国标（逐条）」** 或「8 项核心标准」 |
| 0.8 | 国际法规源 50+ | 改 **「对接 FDA GRAS / EFSA / JECFA（开发中）」**，删除数字 |
| 0.9 | 协同权重 30/20/20/15/15 | 改 **「25/20/15/25/15」**（与 `SyngineConfig` 一致） |
| 0.10 | 定价 ¥299/¥2,899/联系销售 | 改 **「专业版 ¥199/月、¥1,999/年；企业版 ¥19,990/年起」**；「科研版」改「免费版」对齐后端 `PLANS` |
| 0.11 | SEO aggregateRating 4.9/200 | **删除**（无评分体系）；仅建真实评分后回填 |
| 0.12 | 合作机构 8 家真实机构 | **匿名化**（「某中医药大学」「某保健食品企业」等），删除未授权机构名；确需展示须有书面授权 |
| 0.13 | 用户评价量化承诺 | 删除/弱化（「3 篇 SCI」「省 80 万」「+35%」「94%」），改「用户反馈/示例案例」 |
| 0.14 | 信任标识 等保三级/ISO27001/SOC2/PIPL | 改 **「已按等保三级 / ISO 27001 / SOC 2 / PIPL 要求进行架构设计与数据治理」**（如实表述为设计/治理，非「已认证」） |
| 0.15 | ICP 备案号 | 备案号段含 `XXX` 占位符 → **删除或待真实备案后填入** |
| 0.16 | 倒计时 500/327 + 过期锚点 | **更新锚点至未来里程碑** 或移除；名额改「已批准 8 / 申请 13」或「名额有限」 |
| 0.17 | 场景指标（useCases） | 按 0.1–0.4 逐项修正；「3-5 轮/100%/全量」标注「产品能力（示例）」 |
| 0.18 | 数据源 status | 删除或改「以实际监测为准」（`data_source_health` 表为空） |
| 0.19 | 性能 P50/P95/P99/SLA | 标注「**实验室内部压测示例**」或实测后回填真实基准 |
| 0.20 | TCMSP「16 版本」 | 改「81 个迁移脚本（head 20261028_030000）」 |
| 0.21 | DFBP 5,200+ | 可上修 **「7,660+ 活性肽结构」**（可选） |

**工程化建议**：新增后端公开统计接口（复用现有 `/api/v1/databases/dashboard/overview`、`/knowledge-graph/stats`、`/databases/*/stats`、`/usage/stats`），让落地页**拉取真实计数**并显示「数据更新于 YYYY-MM-DD」，从根上避免硬编码漂移。

### 阶段 1 —— 视觉专业度（P0/P1）
1. **暗色完整性（P0，先解决不可用/不可读）**：
   - 表单（Pricing/CTABanner）输入框/标签/弹窗统一 `var(--text-primary)` + `var(--bg-surface-container)`，删除 `color:'var(--color-neutral-900)'` 硬编码（**B-1**）。
   - 全站清除硬编码 `#fff`/`#ffffff`（20+ 处），替换为 `var(--bg-surface-container)`/`var(--bg-canvas)`（Algorithms/UseCases/SocialProof/FAQ/LaunchCountdown/GraphTab/Navbar 移动菜单）。
   - **禁令**：凡「实底+白字」用 `--color-*-surface`（不反转）或 `--color-on-*-surface`，禁止用会反转的 `primary-600/700`、`secondary-300`、`accent-300` 承载白字/浅底文字（聊天气泡、数据横幅数值、算法 metric 徽章）。
   - 暗色 Navbar 未滚动态补 `.dark` 覆盖。
2. **一致的间距/圆角/阴影体系（P1）**：引入语义令牌 `--space-section-y`（80/64px）、`--space-card-pad`（24px）、`--space-grid-gap`（20px），统一 section padding / grid gap / 卡片 padding；统一卡片语言（8px 圆角 + 基础阴影 + hover 升级），删除 FAQ 内联 `borderRadius`。
3. **Typography 阶梯（P2）**：正文抬至 16px；补齐 36→28→24→18→16 阶梯，消除 24→15 断崖；修正 `.lp-h2/.lp-h3` 与 token 级别错位；卡标题统一 `--text-h5`(18px)。
4. **对比度护栏（P3）**：修复 UseCases/Algorithms 无效 CSS（改用 `color-mix`）；引入对比度 CI 护栏（正文 ≥4.5:1、大字号 ≥3:1，重点覆盖 12px 标签/徽章）。
5. **动效规范（P4）**：统一 hover 过渡 `--duration-fast/normal`；确保所有 keyframes 被 `prefers-reduced-motion` 覆盖。
6. **响应式/加载态（P5）**：移动端汉堡菜单 `max-height` 修复（480–520px 或 `calc(100vh-64px)`）；Suspense 升级为近似骨架屏（消除布局跳动）；算法卡网格尾行补齐。

### 阶段 2 —— SEO / 性能 / 可访问性 / 内容（P1）
1. **SEO（优先）**：
   - 对 `/landing` 做**预渲染/SSG**（`vite-plugin-prerender`/`react-snap` 或构建期静态导出），使首屏 HTML 即含完整 head（`title/meta/OG/Twitter/canonical/JSON-LD`）。
   - 抽 `data/seo.ts` 单一数据源，消除 `index.html` 与 `SEO.tsx` 双份不一致。
   - 补 `<link rel="canonical" href="https://www.rmfood.cn/landing">`，并让 `og:url`、`SoftwareApplication.url` 对齐。
   - **FAQPage 由 `faqs.ts` 生成**（保证 8 条一致），或删除不可靠的 FAQ 富结果。
   - 补 `og:image:width/height/type`、`twitter:image`；确认 `@rmfood` 真实或改官网域名。
2. **性能**：
   - **真正按需懒加载**：每个下方 section 单独 Suspense + 共享 IntersectionObserver（进入视口才 `import()`），替换「挂载即全部加载」。
   - 预览组件拆分：`ProductPreview` 默认仅挂「对话」Tab，其余 3 Tab 懒加载；`MarkdownRenderer`/图谱数据独立 chunk。
   - 各 section 加 `content-visibility:auto` + `contain-intrinsic-size`，缓解 19047px 长页。
   - `manualChunks` 拆分 `lucide-react`、`preview` 系列。
3. **可访问性**：
   - Pricing/ComplianceTab 表单补 `label htmlFor`/`aria-label`；GraphTab 节点加 `tabIndex/role/onKeyDown`；`#demo-area` 加 `scroll-margin-top`。
   - 修 focus-visible（移除 `outline:none` 与 `border-radius` 覆盖，统一外描边）；JS 平滑滚动与 `<animate>` 尊重 `prefers-reduced-motion`；倒计时 `role="timer"` + 低频 `aria-live`。
   - 去 `<nav role="navigation">` 冗余；星级评分加 `role="img"`/`aria-hidden`。
4. **内容/链接**：修正 GB 14880/GB 28050 重复 URL 并升级 `https://`；处理 `/changelog`、`/community` 死链（补路由或标注「即将上线」）；修正「DFFP」→「DFBP」；删除死代码 `data/testimonials.ts`；外链统一 `https://`。
5. **i18n/安全**：文案下沉数据层 + 接入 i18next（已装），开启 `eslint-plugin-i18next`；Markdown 链接加协议白名单（`http/https/mailto`）。

### 阶段 3 —— 工程化与持续质量护栏（P2）
1. **数据漂移护栏**：CI 脚本校验「落地页硬编码计数 vs 后端真实计数」差异，超阈值即 fail。
2. **对比度护栏**：扫描落地页「文本色+背景」组合断言 WCAG AA。
3. **路由/链接护栏**：校验所有 `<Link to>` 目标存在于路由表；外链 HEAD 200（联网环境）。
4. **结构化校验**：Google Rich Results / schema.org validator 复核 JSON-LD。
5. **SEO 一致性护栏**：`faqs.ts` 与 JSON-LD 单一来源生成，防再次失同步。

---

## 四、团队分工与实施计划

| 阶段 | 范围 | 建议负责人 | 预估工作量 |
|:--|:--|:--|:--|
| 阶段 0 | 数据修正（`data/*.ts`、`SEO.tsx`、`socialProof.ts`、`trustSignals.ts`、`pricing.ts`、`launchCountdown.ts`） | 数据/文案工程师 | 0.5–1 天 |
| 阶段 0+ | 新增后端统计接口 + 前端拉取真实计数 | 后端工程师 + 前端工程师 | 1–1.5 天 |
| 阶段 1 | 暗色完整性（B-1/H-1~H-4/M-8~M-11）+ 间距/圆角/阴影/Typography 统一 | 前端工程师（设计 token 改造） | 1.5–2 天 |
| 阶段 2 | SEO 预渲染 + canonical + FAQ JSON-LD 统一；按需懒加载；content-visibility；可访问性修复；内容/链接修正 | 前端工程师 + SEO 专项 | 2–3 天 |
| 阶段 3 | CI 护栏（数据/对比度/路由/结构化） | 平台/前端工程师 | 0.5–1 天 |
| 验收 | 三份审计报告复核 + 手动回归（桌面/平板/手机、亮/暗、键盘、reduced-motion） | QA + Lead | 0.5 天 |

**总预估**：6–8 个工作日（不含预渲染方案选型决策）。

### 建议实施顺序（依赖关系）
1. **阶段 0 先行**（数据合规，法律风险最高、用户核心诉求）→ 2. **阶段 1 暗色**（可用性阻断）→ 3. **阶段 2 SEO/性能/可访问性** → 4. **阶段 3 护栏**（固化成果）。

---

## 五、验收标准（DoD）

### 数据真实性
- [ ] 无任何「虚构/严重失实」数字（29,361/1,240/200+/12,000+/3,800+/94.2%/128K/4.9 等全部替换为真实值或合规措辞）。
- [ ] 未授权背书（同仁堂/云南白药/华润三九等）与冒名量化承诺全部匿名化/删除。
- [ ] 信任标识改为「设计/治理」表述；ICP 备案号无占位符 `XXX`。
- [ ] 倒计时锚点未过期或已移除，Hero 顶部不再被导航栏遮挡。
- [ ] （建议）落地页展示真实计数来源与「更新于」时间戳。

### 视觉/UX
- [ ] 暗色模式下所有表单可读（≥4.5:1），无白底割裂，无反转色承载白字。
- [ ] 间距/圆角/阴影/排版阶梯统一；正文 16px；无效 CSS 色条/悬停边框已修复。
- [ ] 移动端汉堡菜单完整显示 CTA；Suspense 骨架接近真实高度（无布局跳动）。

### SEO/性能/可访问性
- [ ] `/landing` 首屏 HTML 含完整 canonical/OG/Twitter/JSON-LD（预渲染）。
- [ ] FAQ JSON-LD 与页面 8 条 100% 一致（单一来源）。
- [ ] 下方 section 真正按需加载（进入视口才请求）；`content-visibility` 生效。
- [ ] 表单标签关联、图谱节点键盘可达、focus-visible 可见、reduced-motion 生效。
- [ ] GB 14880/GB 28050 链接分离且 `https://`；无死链路由。

### 工程质量
- [ ] 数据/对比度/路由 CI 护栏上线。
- [ ] 无新增重型依赖；bundle 首屏无重型图表库；`tsc`/`eslint` 通过。

---

## 六、附：关键文件索引

| 文件 | 主要改造点 |
|:--|:--|
| `src/pages/landing/data/dataSources.ts` | 0.1/0.5/0.6/0.7/0.8/0.20/0.21/0.18、GB URL 修复 |
| `src/pages/landing/data/useCases.ts` | 0.1/0.2/0.4/0.17 |
| `src/pages/landing/data/socialProof.ts` | 0.3/0.12/0.13（匿名化 + 真实计数） |
| `src/pages/landing/data/testimonials.ts` | 删除死代码 |
| `src/pages/landing/data/pricing.ts` | 0.10、DFFP→DFBP |
| `src/pages/landing/data/algorithms.ts` | 0.4/0.9/0.19 |
| `src/pages/landing/data/features.ts` | 0.6/0.9/0.19 |
| `src/pages/landing/data/trustSignals.ts` | 0.14/0.15 |
| `src/pages/landing/data/launchCountdown.ts` | 0.16 |
| `src/pages/landing/SEO.tsx` | 0.1/0.6/0.11、canonical、单一来源、FAQ 由 faqs 生成 |
| `src/pages/landing/LandingPage.css` | 暗色清除、间距/圆角/阴影/token、focus-visible、骨架屏、内容可见性 |
| `src/pages/landing/sections/*.tsx` | 暗色表单/白底清除、汉堡菜单、hover 无效 CSS、标签关联、图谱键盘、懒加载 |
| `src/pages/landing/sections/preview/*.tsx` | 暗色气泡/图谱、eager→lazy、aria |
| `src/pages/landing/LandingPage.tsx` | 按需懒加载（单 Suspense → 逐 section + IO） |
| `frontend/index.html` | 与 SEO 单一来源、canonical |
| `frontend/vite.config.ts` | 预渲染/SSG、manualChunks |
| `backend/app/api/...`（新增统计接口） | 落地页真实计数来源 |

---

*本方案由团队 Lead 基于三份并行审计报告（数据/设计/质量）综合而成；审计为只读，未修改任何源码，仅产出报告。*