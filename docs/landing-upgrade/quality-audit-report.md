# 莱茵分子着陆页质量审计报告

- **审计对象**：`frontend/src/pages/landing/`（全部文件，只读，未修改任何源码）
- **审计范围**：SEO / 性能 / 可访问性 / 响应式 / 内容质量 / 倒计时逻辑 / i18n / 安全
- **审计时间**：2026-11-01 21:00–21:30（Asia/Shanghai）
- **参考基线**：`frontend/package.json`、`frontend/vite.config.ts`、`frontend/index.html`、`src/App.tsx` L309（`/landing` 路由）
- **路由**：`/landing` → `<LandingPage />`，React SPA，`SEO.tsx` 用 `useEffect` 写 `document.head`（非 SSR）

---

## 一、摘要

**综合质量评分：5.5 / 10**

### 最主要问题（按优先级）

1. **倒计时锚点已过期，导致整块 CountdownBanner 消失，并引发 Hero 顶部被固定导航栏遮挡的回归**。锚点 `2026-11-01T00:00:00+08:00` 相对当前 `2026-11-01 21:10+08:00` 已为负值（-21h）。`calcTimeLeft` 对 `diff<=0` 返回 `null`，组件正确地在 `if (!timeLeft) return null` 隐藏（**没有显示负数/NaN**，边界处理正确），但 banner 内嵌的 `mt-[64px]` 顶部偏移随之消失，而 Navbar 是 `fixed` 定位（高 64px），Hero 首行内容被导航栏遮挡约 16px。同时"免费注册体验 / 限量 500 / 已开放 327"的稀缺性 CTA 整体不再渲染。

2. **SEO 是纯客户端注入（无预渲染），且缺少 canonical**。`SEO.tsx` 全部通过 `useEffect + document` 写入 head，静态 `index.html` 只含一份与 JS 不一致的 `<title>` 和 `<meta name="description">`。不执行 JS 的爬虫/社交/微信分享抓取器只能读到静态壳（无 OG、无 Twitter、无 JSON-LD、无 canonical），导致分享卡片与收录信息缺失。

3. **FAQ JSON-LD 与页面上可见 FAQ 不同步**。`SEO.tsx` 的 `FAQPage` 只含 7 个问题，且文案与页面 `faqs.ts`（8 条）不一致（如"AI 引擎使用哪些算法？"vs"AI 配方生成使用了什么算法？"），违反 Google 对 FAQPage 与页面内容一致的要求。

4. **GB 14880-2012 与 GB 28050-2011 两个不同标准链接指向同一个 PDF URL**（`dataSources.ts` L102–103 完全相同），明显是复制粘贴错误。

5. **8 个懒加载 section 并未真正按需加载**。全部 8 个 `React.lazy` 组件被包在**同一个** `<Suspense>` 边界内（`LandingPage.tsx` L60–69），挂载时 `import()` 全部同时发起，只做了"网络分包"，没有按视口延迟；同时 Hero 内的 `ProductPreview`（含 4 个 Tab + 本地 Markdown 渲染器）全部 **eager** 打进首屏关键路径（约 70KB 源码），首屏并不轻。

### 各维度评分

| 维度 | 评分 | 一句话结论 |
|:--|:--:|:--|
| SEO | 4/10 | 有结构化数据但无 canonical、无预渲染、FAQ JSON-LD 与页面不同步 |
| 性能 | 6/10 | 无重型图表库进首屏、GPU 友好动画，但懒加载名不副实、长页面无 content-visibility |
| 可访问性 | 6/10 | 语义骨架好、focus-visible 存在但有缺陷、个别表单标签未关联、图谱节点不可键盘操作 |
| 响应式/视口 | 6/10 | viewport/scroll-margin 齐全，但 19047px 移动端超长页 + 倒计时过期导致的导航遮挡 |
| 内容质量 | 6/10 | GB URL 重复、Footer 两个死链路由、DFBP 拼写错误、示例评价真实性存疑 |
| 倒计时逻辑 | 7/10 | 过期/非法日期处理正确（无负数/NaN），但整体已失效并引发布局回归 |
| i18n | 3/10 | 全部文案硬编码中文，未走 i18next，未来国际化需大面积抽取 |
| 安全 | 8/10 | 无 `dangerouslySetInnerHTML`，Markdown 用 React 元素构建；仅 href 协议未白名单，风险低 |

---

## 二、问题清单（按严重度分组）

### 🔴 阻断（Blocker）

#### B1. 倒计时过期导致 Hero 顶部被固定导航栏遮挡 + 稀缺性 CTA 消失
- **位置**：`sections/LaunchCountdown.tsx` L26、L78–86、L103、L107；`sections/Hero.tsx` L28、L30；`sections/Navbar.tsx` L80、L88
- **问题**：锚点 `2026-11-01T00:00:00+08:00`（`data/launchCountdown.ts` L15）相对当前 `2026-11-01 21:10+08:00` 已为负。`calcTimeLeft` 在 `diff<=0` 返回 `null`（L80），组件在 `if (!timeLeft) return null`（L103）整块不渲染。但 banner 的 `mt-[64px]`（L107）是 Hero 顶部对 `fixed` 导航栏（64px，`Navbar.tsx` L88）的唯一偏移来源；banner 消失后偏移归零，而 Hero 内层仅 `pt-12`（48px，`Hero.tsx` L30），不足以越过 64px 导航栏，首行"莱茵分子 · 药食同源 AI 配方研发平台"被导航栏遮住约 16px。同时"免费注册体验 / 限量 500 · 已开放 327 · 上线后自动失效"全部不可见。
- **严重度**：阻断
- **建议**：① 上线后应立即把 `anchorDate` 改为未来的下一里程碑，或为模块增加"已上线"态（显示"正式版已上线"并保留 CTA）；② 把顶部偏移从 CountdownBanner 内部移出，改为 Hero/Section 自身 `padding-top: 64px`（或 Navbar 改用 `sticky` + 文档流占位），使 Hero 在 banner 消失时仍不被遮挡。

#### B2. SEO 缺失 canonical + 无预渲染导致社交/部分爬虫读取不到 OG/Twitter/JSON-LD
- **位置**：`SEO.tsx`（全文，无 canonical）；`frontend/index.html` L9–16；`LandingPage.tsx` L56
- **问题**：① `SEO.tsx` 全程无 `<link rel="canonical">`；② 所有 head 内容由 `useEffect`（`SEO.tsx` L208–237）客户端写入，静态 `index.html` 只有一份与 JS **不一致**的 `<title>`（`莱茵分子 - 药食同源配方研发平台`）和 `<meta name="description">`（L11、L16），无 OG/Twitter/JSON-LD。不执行 JS 的抓取器（Bing 部分爬虫、Facebook/Twitter/微信分享、多数 SEO 工具）只能读到静态壳，拿不到 `og:image`、`og:url`、JSON-LD；首屏 title/description 还会在 JS 就绪后"跳变"（不一致）。
- **严重度**：阻断
- **建议**：① 为 `/landing` 增加预渲染/SSG（如 `vite-plugin-prerender` / `react-snap` / 构建时静态导出），或至少在 `index.html` 静态注入与 SEO.tsx 完全一致的 title/description/OG/Twitter/canonical/JSON-LD；② 统一 title 与 description 的"唯一来源"，避免双份值不同；③ 补充 `<link rel="canonical" href="https://www.rmfood.cn/landing">`。

#### B3. FAQ JSON-LD 与可见 FAQ 内容不一致
- **位置**：`SEO.tsx` L100–169（`FAQPage`，7 问）vs `data/faqs.ts` L16–48（8 条）
- **问题**：结构化数据的问题/答案与页面实际渲染的 FAQ 不一致（数量 7 vs 8；且"AI 引擎使用哪些算法？/性能响应速度如何？/安全合规如何保障？"等文案与页面的"AI 配方生成使用了什么算法？/响应速度和性能如何？/安全合规检测覆盖哪些标准？"不同），违反 Google FAQPage 富结果"结构化数据须与页面内容一致"的要求，可能导致富结果不展示。
- **严重度**：阻断
- **建议**：从 `faqs.ts` 单一数据源生成 `FAQPage`（或反之），保证数量与文案 100% 一致；如仅要富结果，删掉与页面不一致的条目。

#### B4. GB 14880-2012 与 GB 28050-2011 指向同一 PDF
- **位置**：`data/dataSources.ts` L102–103
- **问题**：`GB 14880-2012 食品营养强化剂使用标准` 与 `GB 28050-2011 预包装食品营养标签通则` 使用**完全相同**的 URL（`http://www.samr.gov.cn/fldy/zt/zlzd/fgzc/202301/P020230112382973826266.pdf`），为复制粘贴错误，必有一个（或两个）链接无效/指向错误文件。
- **严重度**：阻断
- **建议**：分别替换为正确的标准原文链接（GB 28050 与 GB 14880 是不同的文件）；并从 `http://` 升级为 `https://`（政府站点已支持）。注：本环境 HEAD 请求被沙箱拦截、`web_fetch` 对 samr 需跟随跨域跳转，无法从审计环境验证 HTTP 200，需在可联网主机用 curl/浏览器复核所有外链状态码。

---

### 🟠 高（High）

#### H1. 8 个懒加载 section 实际在挂载时全部加载（非按需）
- **位置**：`LandingPage.tsx` L28–35（8 个 `React.lazy`）、L60–69（**同一个** `<Suspense>` 包裹全部 8 个）
- **问题**：`React.lazy` + `Suspense` 在**首次渲染**即对边界内所有 `import()` 同时发起，与"滚动到才加载"无关。8 个 chunk 会在首屏后立刻并行请求，与关键路径争抢带宽，且 Suspense fallback 骨架（`minHeight:60vh` × 8）在长页上逐个闪现。真正的"按需"并未实现。
- **严重度**：高
- **建议**：① 用视口/IntersectionObserver 驱动的动态导入（进入视口才 `import()`），或每 section 单独 Suspense + 滚动阈值；② 给 section 加 `content-visibility: auto` + `contain-intrinsic-size`，让浏览器跳过屏外布局/绘制。

#### H2. Hero 关键路径包含整个产品预览 + 4 个 Tab + 本地 Markdown 渲染器（全部 eager）
- **位置**：`Hero.tsx` L84（`ProductPreview` eager）；`sections/preview/ProductPreview.tsx` L14–17（`ChatPreview/GraphTab/DataTab/ComplianceTab` 全部 eager import）
- **问题**：首屏"关键路径"远不止 Hero 文案——`ProductPreview`（8.2KB）+ `ChatPreview`（26KB，含 340 行 Markdown 渲染器）+ `GraphTab`（11.7KB）+ `DataTab`（9KB）+ `ComplianceTab`（13KB）+ `HeroMetricsBar` 全部同步打进首屏 JS，合计约 70KB 源码，尚未压缩。与"Hero+Navbar 保持 eager"的注释意图一致，但把最重的交互预览放进了关键路径。
- **严重度**：高
- **建议**：① 首屏只挂载当前 active Tab（默认"对话"），其余 3 个 Tab 用 `React.lazy` + 按需（点击才加载）；② `MarkdownRenderer` 与 `GraphTab` 的 SVG 数据可下沉到独立的 `shared/preview` chunk 按需加载；③ 用 `Route-based` 或 `manualChunks` 将 preview 系列拆为独立 chunk。

#### H3. Footer 两个导航链接指向不存在的路由（404）
- **位置**：`sections/Footer.tsx` L31–33（`/changelog`、`/community`）
- **问题**：`App.tsx` 注册了 `/docs /api-docs /about /careers /privacy /terms`（L318–324），但**没有** `/changelog` 和 `/community` 路由，Footer"更新日志""社区论坛"点击即 404。
- **严重度**：高
- **建议**：补齐路由或改为 `#` 占位并标注"即将上线"；上线前用 `npm run build` 后的路由清单核对所有 `<Link>` 目标。

#### H4. 倒计时无 aria-live / 每秒刷新对屏幕阅读器不友好
- **位置**：`sections/LaunchCountdown.tsx` L145–153（数字每秒变）
- **问题**：倒计时数字每秒更新且无 `aria-live` 区域，若屏幕阅读器聚焦将造成持续打扰；反向地，若不加 aria-live 则读屏用户不知道"还差多久"。当前既无 `aria-live` 也无任何替代文本。（当前 banner 已因过期隐藏，但规则仍适用。）
- **严重度**：高（若 banner 恢复显示）
- **建议**：给整块倒计时一个 `role="timer"` + `aria-live="off"`，并在外层提供一个 `aria-live="polite"` 的"距上线约 X 天"摘要（低频更新，如每小时/每天一次），避免每秒播报。

#### H5. 图谱节点不可键盘操作（SVG `<g>` 无 tabIndex）
- **位置**：`sections/preview/GraphTab.tsx` L118–136（`<g onClick>` 无 `tabIndex`/`onKeyDown`）
- **问题**：知识图谱节点仅有点击事件，`<g>` 默认不可聚焦，键盘用户（Tab/Enter/空格）无法选中节点查看详情；而右侧详情面板的关联节点（L168–175）却实现了 `role="button"` + `tabIndex` + 键盘处理，前后不一致。
- **严重度**：高
- **建议**：给节点 `<g>` 加 `tabIndex={0}` + `role="button"` + `onKeyDown`（Enter/空格选中），并补充 `aria-label={node.name + '：' + 类型}`。

#### H6. 硬编码中文文案遍布组件与数据层，未接入 i18next
- **位置**：全部 `sections/*.tsx`、`data/*.ts`、`shared/*.tsx`（约 40 个文件）
- **问题**：`package.json` 已安装 `i18next`/`react-i18next`（L73、L81），但 landing 全部文案（导航、标题、卡片、表单、footer、JSON-LD、错误提示）硬编码中文，无任何 `t()` 调用。未来国际化需几乎逐字抽取，且 `document.title`/JSON-LD/`faqs` 数据层也无法复用。
- **严重度**：高（面向国际化改造）
- **建议**：① 文案下沉到 `data/*.ts` 并统一导出对象（已是大部分如此），再由 `i18n` 资源文件驱动；② 用 `eslint-plugin-i18next`（已在 devDeps L112）开启硬编码检测；③ `SEO.tsx` 的 title/description/JSON-LD 与 `faqs.ts` 一并纳入资源。

---

### 🟡 中（Medium）

#### M1. description 长度合规（通过，作为审计确认）
- **位置**：`SEO.tsx` L19–23（`SITE_DESCRIPTION`）
- **结论**：实测 **151 个字符**，未超 160 上限 ✅；`document.title` 35 字符 ✅。此项**无问题**，但需在后续改造中与静态 `index.html` L11 的 description（内容不同）统一为同一来源。

#### M2. OG/Twitter 缺尺寸与 twitter:image
- **位置**：`SEO.tsx` L226–227（og:image）、L230–233（twitter 仅 card/title/description/creator）
- **问题**：`og:image` 无 `og:image:width/height/type`；`twitter:card` 为 `summary_large_image` 却**无 `twitter:image`**；`twitter:creator='@rmfood'` 疑似占位（无真实账号佐证）。分享卡片可能裁剪/缺图。
- **严重度**：中
- **建议**：补齐 `og:image:width/height/type`，增加 `twitter:image`，确认 `@rmfood` 真实存在或改为官网域名。

#### M3. 静态 index.html 与 SEO.tsx 的 title/description 双份且不一致
- **位置**：`index.html` L11、L16 vs `SEO.tsx` L19–23、L211
- **问题**：两处 title/description 内容不同（`莱茵分子 - 药食同源配方研发平台` vs `莱茵分子 — 药食同源 AI 配方研发平台 | 从想法到配方，一气呵成`；description 也不同）。首屏会先显示静态值再跳变为 JS 值，且不执行 JS 的抓取器读到的是静态值。
- **严重度**：中（与 B2 强相关）
- **建议**：统一为单一来源；若做预渲染则两者自动一致。

#### M4. Pricing 联系销售表单的 `<label>` 未关联 `<input>`
- **位置**：`sections/Pricing.tsx` L111、L122、L135、L146（`<label>` 无 `htmlFor`），输入无 `id`
- **问题**：`ContactSalesDialog` 的姓名/邮箱/公司/需求描述标签没有 `htmlFor`，输入框没有 `id`，标签与控件未程序化关联（对比：`CTABanner.tsx` 的表单均正确使用 `htmlFor`+`id`+`aria-label`）。读屏用户无法通过标签聚焦输入框。
- **严重度**：中
- **建议**：为每个输入补 `id` 并给 `<label htmlFor>`；或加 `aria-label`。

#### M5. ComplianceTab 文本域无关联标签
- **位置**：`sections/preview/ComplianceTab.tsx` L86–92（`<textarea>` 无 label/aria-label）
- **问题**：成分输入文本域仅靠上方 `<div>` 提示文字，无 `<label>`/`htmlFor`/`aria-label`，读屏不可识别。
- **严重度**：中
- **建议**：加 `aria-label="配方成分输入，每行一个"` 或 `<label htmlFor>`。

#### M6. focus-visible 全局样式存在缺陷
- **位置**：`LandingPage.css` L141–150
- **问题**：`*:focus-visible` 设 `outline:2px`，但随后 `input/button/a:focus-visible` 用 `outline:none` + `box-shadow: inset 0 0 0 2px`。① `outline:none` 移除了默认焦点环，改用 inset box-shadow，在深色/带内联 `boxShadow`（如卡片 hover、按钮 `style={{boxShadow}}`）的元素上会被内联样式覆盖，焦点环不可见；② 选择器同时设置 `border-radius: var(--radius-xs)`，会把被聚焦元素的圆角覆盖为 4px（如 pill/圆形按钮在聚焦瞬间变方角）。
- **严重度**：中
- **建议**：统一用 `outline`（勿 `outline:none`），删除对 `border-radius` 的覆盖；对带内联阴影的交互元素单独加 `:focus-visible { box-shadow: ... ring }` 或改用 `outline-offset` 外描边。

#### M7. 平滑滚动忽略 `prefers-reduced-motion`
- **位置**：`sections/CTABanner.tsx` L76（`window.scrollTo({behavior:'smooth'})`）、`sections/preview/ChatPreview.tsx` L372（`scrollIntoView({behavior:'smooth'})`）
- **问题**：CSS 层已正确降级 `prefers-reduced-motion`（`LandingPage.css` L55–66），但 JS 显式 `behavior:'smooth'` 不尊重该偏好。
- **严重度**：中
- **建议**：用 `matchMedia('(prefers-reduced-motion: reduce)')` 判断后改为 `'auto'`；或封装 `scrollToTop`/`scrollIntoView` 工具。

#### M8. SVG `<animate>` 脉冲在 reduced-motion 下仍动画
- **位置**：`sections/preview/GraphTab.tsx` L122–126（`<animate>`）
- **问题**：CSS 全局 `animation-duration:0.01ms`（`LandingPage.css` L57–62）不影响 SVG SMIL `<animate>`，选中节点的脉冲圈在减少动效偏好下仍持续动画。
- **严重度**：中
- **建议**：用 CSS/JS 条件化移除 `<animate>`，或改用 CSS `@keyframes` 以复用 reduced-motion 降级。

#### M9. `#demo-area` 锚点目标无 scroll-margin（且是 div 非标题）
- **位置**：`Hero.tsx` L59、L82；`LandingPage.css` L509–511（仅 `section[id]` 生效）
- **问题**："产品演示"跳到 `#demo-area`（`<div id="demo-area">`），该 id 不在 `section[id]` 选择器内，滚动后其顶部可能被 64px 固定导航栏部分遮挡；且目标是 div 而非标题/区块，跳转后焦点语义不清。
- **严重度**：中
- **建议**：给 `#demo-area` 加 `scroll-margin-top:80px`，或改为带 `aria-label` 的 section。

#### M10. 社交/合作机构评价真实性存疑（示例数据当作真实背书）
- **位置**：`data/socialProof.ts` L55–98（5 条具名评价：张明远/李思涵/王浩然/陈静怡/刘建国）；`data/socialProof.ts` L34–43（8 家机构）
- **问题**：页面以真实姓名+机构+具体数字（"已产出 3 篇 SCI""年节约合规成本超 80 万元"）呈现，但这些未提供可溯源出处，属示例/营销话术；另 `Hero.tsx` L69–73 直接复用前 4 条评价的头像作为"已有 200+ 研发机构入驻"佐证。若为演示数据，存在误导风险；且存在**两份**评价数据（`socialProof.ts` 被使用，`data/testimonials.ts` 无任何 import，为死代码）。
- **严重度**：中
- **建议**：① 明确标注"示例数据/演示环境"或提供可核实的来源链接；② 删除未使用的 `data/testimonials.ts`（或并入 socialProof）。

#### M11. `og:url` / JSON-LD SoftwareApplication 的 URL 与最终 canonical 不一致风险
- **位置**：`SEO.tsx` L17（SITE_URL）、L60–63（SoftwareApplication.url）、L91–99（WebSite.url 用根域）
- **问题**：`og:url` = `https://www.rmfood.cn/landing`，`SoftwareApplication.url` 也指向 `/landing`，但 `WebSite.url` = `https://www.rmfood.cn/`（根域），且**无 canonical** 统一。Google 需要 canonical 指向最终收录 URL；`og:url` 应与 canonical 一致，当前结构下三者语义不一致。
- **严重度**：中
- **建议**：新增 `<link rel="canonical" href="https://www.rmfood.cn/landing">`，并让 `og:url`、`SoftwareApplication.url` 与之保持一致。

#### M12. `role="navigation"` 在 `<nav>` 上冗余
- **位置**：`Navbar.tsx` L91（`<nav role="navigation" aria-label="主导航">`）
- **问题**：`<nav>` 隐式 `navigation` 角色，显式 `role` 冗余（无功能影响，但属可避免的冗余 ARIA）。
- **严重度**：中（低）
- **建议**：移除 `role="navigation"`，保留 `aria-label`。

#### M13. 倒计时过期后模块完全失效，无"已上线"降级态
- **位置**：`data/launchCountdown.ts` L9–31；`sections/LaunchCountdown.tsx` L101–103
- **问题**：`enabled:true` 且锚点已过，组件直接 `return null`，无"已上线/开放注册"的替代 UI。上线期结束后该模块成为死代码路径，需人工改锚点才能恢复。
- **严重度**：中（与 B1 同源）
- **建议**：增加 `status:'pre'|'live'` 状态机，过期后显示"正式版已上线，立即注册"并保留 CTA。

#### M14. 页面滚动高度极大（desktop 10691px / mobile 19047px），移动端性能与可达性压力
- **位置**：全页（8 section + Hero + Footer）；`LandingPage.tsx` L57–72
- **问题**：移动端 19047px 滚动高度意味着约 40+ 个 `Reveal` IntersectionObserver（`shared/useReveal.ts`）与大量 DOM 节点同时存在，低端机滚动/重绘开销大；且无 `content-visibility` 分段渲染。
- **严重度**：中
- **建议**：`content-visibility:auto` + `contain-intrinsic-size` 到各 `section`；`useReveal` 使用单个共享 observer（而非每元素一个）。

#### M15. CTABanner 内联 `<style>` 注入全局 keyframes
- **位置**：`sections/CTABanner.tsx` L143–163（`<style>{...}</style>`）
- **问题**：`lp-fade-in-up/lp-scale-in/lp-shake` 通过组件内 `<style>` 注入，每次渲染重建；与 `LandingPage.css` 中已有的动效 keyframes 重复管理，属架构/性能噪音（懒加载后注入全局样式）。
- **严重度**：中（低）
- **建议**：将 keyframes 迁入 `LandingPage.css`（已有 `@keyframes` 区），组件不再内联 `<style>`。

---

### 🟢 低（Low）

#### L1. 微信社交图标 href="#"（死链占位）
- **位置**：`Footer.tsx` L68（`{ icon: MessageCircle, label:'微信', href:'#' }`）
- **严重度**：低
- **建议**：接入真实公众号二维码/链接，或移除该入口避免误导。

#### L2. 文案拼写错误："DFFP"应为"DFBP"
- **位置**：`data/pricing.ts` L44（`DFFP 活性肽数据库`）
- **问题**：数据库全称 DFBP（`dataSources.ts` L39–52），科研版功能列表误写为 DFFP。
- **严重度**：低
- **建议**：更正为 `DFBP 活性肽数据库`。

#### L3. `og:locale` 为 `zh_CN`（规范为 `zh_CN` 可以，但建议统一 `zh-CN`）
- **位置**：`SEO.tsx` L224
- **严重度**：低
- **建议**：与 `index.html` 的 `lang="zh-CN"` 统一为 `zh_CN`（OG 约定用下划线）——现状可接受，仅提示一致性。

#### L4. 卫健委目录链接均为首页而非具体条目页
- **位置**：`dataSources.ts` L83、L104（`https://www.nhc.gov.cn/` 重复出现两次）
- **问题**：卫健委"药食同源目录"未深链到具体目录页，且同站重复引用。
- **严重度**：低
- **建议**：替换为具体的药食同源目录/公告页面 URL。

#### L5. 图表/可视化库未被打进首屏（审计确认 ✅）
- **结论**：`grep` 确认 landing 下无 `d3|echarts|recharts|three|@react-three|framer-motion` 导入；`GraphTab`/`DataTab`/`ComplianceTab` 均为纯 SVG/React 实现，**无**重型图表库进 bundle。`index.html` 注释（L18–24）也确认 ECharts 已从全局移除并按需注入。此项**无问题**。

#### L6. 图片 CLS / 懒加载（审计确认 ✅）
- **结论**：landing 仅 Navbar 一处 `<img>`（`Navbar.tsx` L100–106），容器已固定 `width/height: logoSize.image`（`data/navbar.ts` L44），且 `alt`、`fetchPriority="high"` 存在——无 CLS 风险、无需 lazy。其余全部为 SVG（lucide）。此项**基本无问题**（无 `loading="lazy"` 的多媒体大图需要处理）。

#### L7. Markdown 链接 URL 协议未白名单
- **位置**：`sections/preview/ChatPreview.tsx` L72–79（`[link](url)` → `<a href={m[6]}>`）
- **问题**：渲染器将 markdown 链接文本直接作为 `href`，未限制协议（`javascript:`/`data:` 理论上可被渲染）。内容源为自有 demo API（`cachedDemoChat`）与静态预设问题（`PRESET_QUESTIONS`），当前**低风险**；但若未来内容来自用户输入则为 XSS 向量。
- **严重度**：低
- **建议**：渲染链接时仅允许 `http/https/mailto` 协议，其余输出纯文本；或复用 DOMPurify（已在 deps L68）。

#### L8. 星级评分的 `aria-label` 挂在不含 role 的 div 上
- **位置**：`SocialProof.tsx` L130（`<div aria-label={...}>`），星级 SVG 未 `aria-hidden`
- **严重度**：低
- **建议**：加 `role="img"`（或 `aria-hidden` + 文本评分），并给星星 SVG 加 `aria-hidden="true"`。

---

## 三、关键文件行号定位

| 文件 | 行号 | 问题 |
|:--|:--:|:--|
| `src/pages/landing/SEO.tsx` | L17 | SITE_URL（无 canonical 全文件缺失） |
| `src/pages/landing/SEO.tsx` | L19–23 | SITE_DESCRIPTION（151 字符，合规） |
| `src/pages/landing/SEO.tsx` | L100–169 | FAQPage JSON-LD（7 问，与页面 8 条不同步） |
| `src/pages/landing/SEO.tsx` | L195–204 | setJsonLd（客户端 DOM 注入） |
| `src/pages/landing/SEO.tsx` | L208–237 | useEffect 写 head（无预渲染） |
| `src/pages/landing/LandingPage.tsx` | L28–35 | 8 个 React.lazy |
| `src/pages/landing/LandingPage.tsx` | L60–69 | 全部 8 个同处一个 Suspense（挂载即加载） |
| `src/pages/landing/LandingPage.tsx` | L22–24 | Hero/Navbar eager |
| `src/pages/landing/sections/LaunchCountdown.tsx` | L78–86 / L103 / L107 | 过期返回 null / 隐藏 / mt-[64px] 偏移随消失 |
| `src/pages/landing/sections/LaunchCountdown.tsx` | L88–99 | 每秒 interval（过期后清除） |
| `src/pages/landing/data/launchCountdown.ts` | L15 / L30 | anchorDate 已过 / 稀缺性文案 |
| `src/pages/landing/sections/Navbar.tsx` | L80 / L88 / L91 | fixed 定位 / 高 64px / role 冗余 |
| `src/pages/landing/sections/Hero.tsx` | L28 / L30 / L59 / L82 / L84 | banner / pt-12 / #demo-area / ProductPreview eager |
| `src/pages/landing/sections/preview/ProductPreview.tsx` | L14–17 | 4 个 Tab eager import |
| `src/pages/landing/sections/preview/GraphTab.tsx` | L118–136 / L122–126 | 节点无 tabIndex / SMIL 脉冲 |
| `src/pages/landing/sections/preview/ComplianceTab.tsx` | L86–92 | 文本域无关联标签 |
| `src/pages/landing/sections/preview/ChatPreview.tsx` | L72–79 / L186–339 / L372 | href 无协议白名单 / 本地 Markdown 渲染器 / smooth 滚动 |
| `src/pages/landing/sections/Pricing.tsx` | L111 / L122 / L135 / L146 | label 无 htmlFor |
| `src/pages/landing/sections/Footer.tsx` | L31–33 / L68 | /changelog、/community 死链 / 微信 # |
| `src/pages/landing/sections/CTABanner.tsx` | L76 / L143–163 | smooth 滚动 / 内联 style keyframes |
| `src/pages/landing/data/dataSources.ts` | L83 / L101–104 / L121–126 | 卫健委首页重复 / GB URL 重复 / 国际外链 |
| `src/pages/landing/data/pricing.ts` | L44 | "DFFP"拼写错误 |
| `src/pages/landing/data/socialProof.ts` | L34–43 / L55–98 | 机构与评价（示例真实性） |
| `src/pages/landing/data/testimonials.ts` | 全文件 | 死代码（无 import） |
| `src/pages/landing/LandingPage.css` | L55–66 / L141–150 / L509–511 | reduced-motion / focus-visible 缺陷 / scroll-margin |
| `frontend/index.html` | L11 / L16 | 静态 title/description（与 JS 不一致） |
| `src/App.tsx` | L309 | `/landing` 路由 |

---

## 四、升级建议（专业级改造方向）

### A. SEO 升级（优先级最高）
1. **预渲染/SSG**：对 `/landing` 做构建期预渲染（`vite-plugin-prerender` 或 `react-snap`，或独立静态落地页），确保首屏 HTML 即含完整 `<title>/meta/OG/Twitter/canonical/JSON-LD`。这是解决"SPA 抓取不到"的根本手段。
2. **单一数据源**：把 title/description/keywords/OG/JSON-LD 全部抽到 `data/seo.ts`，`index.html`（用构建注入或内联）与 `SEO.tsx` 同源，彻底消除双份不一致。
3. **补 canonical**：`<link rel="canonical" href="https://www.rmfood.cn/landing">`，并让 `og:url`、`SoftwareApplication.url` 与其一致。
4. **FAQPage 一致性**：由 `faqs.ts` 生成 JSON-LD；若担心重复，只保留 Organization + WebSite + SoftwareApplication，去掉不可靠的 FAQPage 富结果。
5. **OG 补全**：`og:image:width/height/type`、`twitter:image`；确认 `@rmfood` 真实性或改为官网域名。
6. **robots/sitemap**：确认 `robots.txt` 与 `sitemap.xml` 含 `/landing`（本审计未涉及，建议一并核查）。
7. **结构化校验**：用 Google Rich Results Test / schema.org validator 复核 Organization（含 contactPoint、sameAs）、SoftwareApplication（含 offers、aggregateRating）、WebSite 的合法性与 `@id` 自洽（当前 Organization/WebSite/SoftwareApplication 的 `@id` 均已互相引用，结构合法，仅需与 canonical 对齐）。

### B. 性能升级
1. **真正的按需懒加载**：为每个下方 section 单独 `Suspense` + 进入视口才 `import()`（共享一个 IntersectionObserver，进入视口前不发起请求），替换当前"挂载即全部加载"。
2. **预览组件拆分**：`ProductPreview` 默认只挂载"对话"Tab，其余 3 个 Tab 懒加载；`MarkdownRenderer`/图谱数据下沉为独立 chunk。
3. **`content-visibility: auto` + `contain-intrinsic-size`** 应用于各 section，跳过屏外布局/绘制，缓解 19047px 长页。
4. **手动分包**：`vite.config.ts` 的 `manualChunks` 已把第三方库拆 `vendor-*`，可再把 `lucide-react`、`preview` 系列单独成 chunk，避免首屏 vendor 过载。
5. **动画**：已大量使用 `transform/opacity`（GPU 友好）✅；仅 `.lp-welcome-glow` 用 box-shadow 动画，可改为 opacity/transform 以减重绘。
6. **LCP 关键元素**：Hero H1 与预览窗口为 LCP 候选，确保其不因字体/图片晚到——本页无外链字体（系统字体回退）✅，无大图 ✅。

### C. 可访问性升级
1. **表单关联**：Pricing 联系销售、ComplianceTab 文本域补齐 `label htmlFor`/`aria-label`。
2. **focus-visible**：移除 `outline:none` 与 `border-radius` 覆盖，统一外描边焦点环；对带内联阴影的控件单独处理。
3. **键盘可达**：GraphTab 节点加 `tabIndex/role/onKeyDown`；`#demo-area` 加 scroll-margin 并保证焦点落点。
4. **reduced-motion**：JS 平滑滚动与 SVG `<animate>` 尊重 `prefers-reduced-motion`。
5. **aria-live 倒计时**：`role="timer"` + 低频 `aria-live="polite"` 摘要，避免每秒播报。
6. **语义微调**：去掉 `<nav role="navigation">` 冗余；星级评分加 `role="img"`/`aria-hidden`；确认所有 `<section>` 有 `aria-label`（当前 Hero/Features/Algorithms/SocialProof/UseCases/DataSources/Pricing/FAQ/CTA 均已有 ✅）。
7. **颜色对比**：数据层已用 700 级深色（P0 修复）✅；建议用 axe/Lighthouse 复核 `--text-muted` 等 token 在白底/浅底上的实际对比度（本审计无法取 token 值）。

### D. 内容与链接升级
1. 修正 GB 14880 / GB 28050 的重复 URL；外链统一 `https://`。
2. 处理 `/changelog`、`/community` 死链（补路由或标注"即将上线"）。
3. 修正 "DFFP"→"DFBP"；删除死代码 `data/testimonials.ts`。
4. 明确评价/机构的"示例数据"标注，或提供可核实出处，避免虚假背书。
5. 用脚本在 CI 中校验：所有 `<Link to>` 目标存在于路由表；所有外链 HEAD 200（可联网环境）。

### E. i18n / 安全
1. 文案下沉数据层已部分完成，进一步统一为 `t()` 资源；启用 `eslint-plugin-i18next`。
2. Markdown 链接渲染加协议白名单（`http/https/mailto`）；如引入用户内容再叠加 DOMPurify。
3. 确认无 `dangerouslySetInnerHTML`（本审计 `grep` 无命中 ✅）。

---

*审计为只读，未修改任何源码；仅输出本报告。外链可达性因沙箱网络限制未能逐一 HEAD 验证，需在可联网环境复核。*
