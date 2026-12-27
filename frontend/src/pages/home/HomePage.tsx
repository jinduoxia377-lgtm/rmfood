/**
 * HomePage — 莱茵分子 企业门户首页（精简为 Hero + 合作 CTA）
 *
 * 定位：可信科研机构官网的「前门」，独立于促销落地页（/landing）。
 * 结构纪律（本次拆分后）：
 *   - 共用外壳（HomeNav / HomeLanguageSwitcher）→ HomeChrome.tsx；统一页脚 → SiteFooter
 *   - 共用布局壳（skip-link + nav + main reveal + footer）→ SectionLayout.tsx
 *   - reveal-on-scroll hook → useReveal.ts
 *   - 各内容 section（About/Pillars/Innovation/DataAssets/Stories）→ sections/*.tsx
 *     （它们将由另一路编排为独立路由页；本精简首页仅保留 Hero + Collaborate）
 *
 * 设计纪律：
 *   - 前缀 hp-，不复用 lp-，避免与落地页冲突
 *   - 纯净白底、克制留白、排版驱动；实底强调色一律 --color-primary-surface
 *   - 不出现定价表/倒计时/强推销 CTA（那些属于促销落地页）
 *   - 全部数字来自已核验事实（dataSources.ts / algorithms.ts / pipeline.ts）
 *
 * i18n：全部可见文案经 react-i18next t('pages.home.*') 组装。
 * 路由：公开访问（站点根入口，对任何身份可见）。2026-12 起已登录用户访问 /
 * 也渲染本页（此前被 App.tsx 重定向到 /dashboard，导致登录后看不到官网首页）；
 * 进入工作台由首页导航 CTA、应用壳侧边栏「官网首页」与登录动作承担。
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
/* 阶段 3-6：表单拆出后，useRef/useState/FormEvent 与 4 个表单图标
   （CheckCircle2/AlertCircle/Loader2 及 Mail 的提交态用法）全部随之下移。
   这里只留页面编排真正用到的：箭头（CTA）、Mail（CTA 的邮件入口）、ChevronRight（导航卡）。 */
import { ArrowRight, Mail } from 'lucide-react';
import HomeSEO from './HomeSEO';
import { useReveal } from './useReveal';
import { useHomeKpis, formatKpiValue, type HomeKpisState } from './useHomeKpis';
import { KpiSnapshotNote } from './KpiSnapshotNote';
import { ScrollProgress } from './ScrollProgress';
/* Sprint 2：章回轨（据/术/合）。与 ScrollProgress 分工：
   前者是总进度（视觉、aria-hidden），后者是「现在在哪一章」且可跳转（真 <nav>）。 */
import { ChapterRail } from './ChapterRail';
import { HomeNav } from './HomeChrome';
import SiteFooter from '@/components/layout/SiteFooter';
import './HomePage.css';
/* 阶段 3-10：中文衬线标题的唯一一处定义（原 11 条规则各抄 5 行 → 1 处）。
   必须在本文件引入，因为 A 组选择器挂在 #hp-main.hp-home 上。 */
import './sections/cjk-title.css';
/* 九档字号阶梯提到首屏根入口的加载路径上：HomePage 在 App.tsx 里同步 import，
   必然加载，于是 / 与 /about-platform 拿到同一套 --fs-* / --lh-*（此前直链 /
   时这些令牌全是 UNDEFINED，首页才另起了一套 56/32/16/15/14/12）。 */
import '@/styles/tokens/type-scale.css';

/* ── 首页内容区块（每个区块自带独立 CSS，全部限定 #hp-main.hp-home）──────────
   此前首页只有 Hero + 5 张导航卡 + 合作表单，全页正文约 1,000 字；平台的
   真实内容资产（6 类数据源、4 大能力、5 环节链路、7 种算法）全被抽到子页，
   首页什么都不留。以下四个区块把可验证的内容拉回首页，子页仍保留细节与深链。
   数据口径：全部复用已有三语文案与后端实测值，不新增任何编造数字。 */
import { DataFoundationSection, type LedgerFocusRequest } from './sections/DataFoundationSection';
import { CapabilityPillarsSection } from './sections/CapabilityPillarsSection';
import { ResearchPipelineSection } from './sections/ResearchPipelineSection';
import { AlgorithmEnginesSection } from './sections/AlgorithmEnginesSection';
import { InterfaceSection } from './sections/InterfaceSection';
import './sections/data-foundation.css';
import './sections/capability-pillars.css';
import './sections/research-pipeline.css';
import './sections/algorithm-engines.css';
import './sections/interface.css';
/* 构图与垂直节奏必须**最后**加载：它要覆盖 sections/*.css 的栅格声明。 */
import './sections/layout-composition.css';
/* 阶段 2-1：首屏证据条（独立文件，UTF-8 干净，便于守卫测试按文件扫描字号越档） */
import './sections/hero-evidence.css';
/* 产品图版：晚于构图层（它只作用于自己的 .hp-plate，特异性已足够，顺序作保险）。 */
import './sections/plate.css';
/* 图形语言（能力微图形 + 调度拓扑）：同样晚于构图层，它要覆盖 .hp-cp-index 的对齐声明。 */
import './graphics/home-graphics.css';
/* Hero Orbit 14 × 黄芪案例（已核验：黄芪 → 4 化合物；轨迹真实 CSS 动画）。必须晚于构图层。 */
import './hero/hero-orbit.css';

// ── Hero ───────────────────────────────────────────────────────
/* 阶段 3-6：旗舰图形（节点/边数据 + SVG 结构 + 移动端替代带）拆到 hero/HeroIllustration.tsx。
   这里只留编排 —— 改一句首屏文案不该滚过 200 行 SVG。 */
import { OrvitVisual } from './hero/OrvitVisual';
/* ── Hero 旗舰图形：实体—关联结构图 ──────────────────────────────
   三条编码互不重叠，且都不依赖文字（页面是三语的，SVG 里不能写死中文；
   含义由 <figcaption> 承担，那串文案本身已走 i18n）：
     栏位     = 实体类别：药材 / 成分 / 靶点（从左到右，图注已写明顺序）
     圆径     = 关联数（度）：r = 6 + 2·min(deg, 4)
     线型线色 = 关系类型：实线·绿 = 组成；虚线·紫 = 关联
   取色全走令牌（--color-primary / --color-accent / --bg-canvas），
   亮/暗由令牌翻转，SVG 内零写死色值；无渐变、无光晕、无粒子。
   这是「非实际数据」的诚实示意图，不是装饰动画。
   aria-hidden：文本替代由 figcaption 承担，避免同一句话被播报两遍。 */

/* 阶段 2-1：首屏证据条取数据底座的前三项（TCMSP / DFBP / Neo4j）。
   刻意只取三项：首屏的职责是「让人相信可以往下读」，不是把账本搬到首屏。
   完整六项仍在 #hp-data-foundation。 */
const EVIDENCE_INDEXES = [0, 1, 2] as const;

function Hero({
  kpiState,
  onJumpToLedgerRow,
}: {
  kpiState: HomeKpisState;
  onJumpToLedgerRow: (row: number) => void;
}) {
  const { t } = useTranslation();
  /* 2026-12：登录用户也能看到首页后，首屏主 CTA 不能再喊「申请准入」——
     他早已通过准入，点下去会被 GuestGuard 直接弹回 /dashboard（多一次跳转闪屏），
     页脚还写着「提交后由团队审核」，语义上是把老用户当成访客。
     登录态改为「进入平台 → /dashboard」，与导航 CTA 保持一致。 */
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return (
    <section className="hp-section hp-hero" aria-labelledby="hp-hero-title">
      {/* 栅格 7/5 而非 50/50：H1 是 figure 档（--fs-figure，1440 下 96px），
          中文六字 = 576px。50/50 时左栏只有 520px，H1 必然断成 4 行 3+3，
          且断点落在「以分子 / 之精准」——把「分子之精准」这个短语从中间劈开，
          语义破碎。7/5 后左栏 606px（1024 下 532px，而该断点字号 83.2px×6=499px），
          两句宣言各占一行，母题 SVG 仍得 433px（其 max-w-md 为 448px，正常缩放）。 */}
      <div className="max-w-6xl mx-auto px-6 lg:px-8 grid lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] gap-12 lg:items-start">
        <div>
          <span className="hp-eyebrow">{t('pages.home.hero.eyebrow')}</span>
          <h1 id="hp-hero-title" className="hp-hero-title">
            {t('pages.home.hero.titleLine1')}<br />
            <span className="hp-accent">{t('pages.home.hero.titleLine2')}</span>
          </h1>
          <p className="hp-hero-sub mt-6">
            {t('pages.home.hero.subtitle')}
          </p>
          <div className="flex flex-wrap items-center gap-4 mt-8">
            {/* 阶段 2-2：主 CTA 直达白名单申请（GuestGuard 公开路由），不再先进登录页。 */}
            <Link
              to={isAuthenticated ? '/dashboard' : '/whitelist-apply'}
              className="hp-cta-primary"
            >
              {t(isAuthenticated ? 'pages.home.nav.enterPlatform' : 'pages.home.hero.ctaPrimary')} <ArrowRight size={16} />
            </Link>
            {/* 阶段 2-8：次级 CTA 原先跳 /innovation，把读者送出首页；而「研发路径」
                与「优化引擎」两节就在下方两屏内，内容重复。改为页内锚点。
                落点 #hp-rp-title 由 SectionShell 的 `${prefix}-title` 派生，已核实在 DOM 中存在。 */}
            <a href="#hp-rp-title" className="hp-cta-outline">{t('pages.home.hero.ctaSecondary')}</a>
          </div>
          {/* 预期管理：白名单不是走过场，先把「要审核」讲在前面，
              比点进去再被拦下更尊重读者。已登录用户无需此说明（他已在平台内）。 */}
          {!isAuthenticated && <p className="hp-hero-cta-note">{t('pages.home.hero.ctaNote')}</p>}
        </div>
        {/* 图版化：原先是一张没有 caption 的裸 SVG——在编辑设计里，无 caption
            的图就是装饰。包成 <figure> + <figcaption> 后它才成为「图版」。
            图注放在视觉**上方**并与左栏 eyebrow 齐线：这样右栏是以一行标签
            起头的边注（marginalia），而不是一张飘在中间的插图。
            图注必须写明「非实际数据」：本图是抽象示意，节点/连线均为固定坐标，
            与图谱真实规模无关。 */}
        {/* P1-4：移除 `hidden lg:block` —— 图版在移动端不再消失。
            移动端的显隐、羽化、两栏名、图例收口全部在
            sections/layout-composition.css 的 @media (max-width:1023px) 里。 */}
        <figure className="hp-hero-figure">
          {/* 2026-12 排版规范：右栏顶部原本是「96px 的 01 + 图版名」。
              那枚 01 是「章节号 01–06」这套体系的一半（同一次提交引入），
              章节号整批删除后它成了孤儿：全页再没有 02，读者却会把它读成
              「第 1 章」，这正是「01 之后就没有」的来源。
              扉页不占章号 —— 编号改由各节题头行的 01–05 承担（见 SectionShell），
              右栏只保留图版注，且改成真正的 <figcaption>：
              figure 因此不再需要 aria-label，可访问名由图注自动提供。 */}
          <figcaption className="hp-hero-folio">
            {t('pages.home.hero.case.caption')}
          </figcaption>
          <OrvitVisual />
        </figure>
      </div>
      {/* 阶段 2-1：首屏证据条。
         原先图版底边 696 / hero 底边 900，中间 204px 一个元素都没有 —— 首屏
         只交付了宣言，读者要滚过三节才碰到第一个数字。这条把「可核凭据」
          提到首屏，并用锚点把「证据」和「完整账本」连起来。
          <dl> 语义：数值是 name 的定义，读屏会读成「TCMSP 中药材，612 味」。 */}
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <dl className="hp-hero-evidence">
          {EVIDENCE_INDEXES.map((i) => {
            const liveNum = kpiState.isLive && kpiState.kpis
              ? (i === 0 ? kpiState.kpis.tcmHerbs : i === 1 ? kpiState.kpis.peptides : kpiState.kpis.graphNodes)
              : null;
            const valueText = liveNum !== null
              ? formatKpiValue(liveNum)
              : t(`pages.home.hero.evidence.items.${i}.value`);
            return (
              <div key={i} className="hp-hero-evidence__item">
                <dt className="hp-hero-evidence__name">
                  {t(`pages.home.hero.evidence.items.${i}.name`)}
                </dt>
                <dd className="hp-hero-evidence__value">
                  {/* 直达行：点数字落到账本对应行并自动展开口径。
                      原实现只有一个「查看数据底座」文字链，落到节首后读者还要
                      自己找是哪一行、再点一次展开。锚点 href 让键盘/无 JS 也成立。 */}
                  <a
                    href="#hp-data-foundation"
                    className="hp-hero-evidence__jump"
                    onClick={() => onJumpToLedgerRow(i)}
                  >
                    <span className="hp-hero-evidence__num">
                      {valueText}
                    </span>
                    <span className="hp-hero-evidence__unit">
                      {t(`pages.home.hero.evidence.items.${i}.unit`)}
                    </span>
                  </a>
                </dd>
              </div>
            );
          })}
        </dl>
        <p className="hp-hero-evidence__note">
          {t('pages.home.hero.evidence.note')}{' '}
          <a href="#hp-data-foundation" className="hp-hero-evidence__link">
            {t('pages.home.hero.evidence.link')}
          </a>
        </p>
        <KpiSnapshotNote state={kpiState} className="hp-hero-evidence__snapshot" />
      </div>
    </section>
  );
}

/* 平台导览节（.hp-overview / PlatformOverview / OVERVIEW_CARDS）—— 已删除。
   设计方向 v1.0 P1-6，依据见 §5.5 与裁决表：
     · 202px 高 / 5 链接 = 每链接 40px，是全页性价比最低的一节；
     · 位置夹在「术」的末节（if）与「合」（cta）之间 —— 读者刚读完方法、
       正要决定是否合作，却被塞回一份站点索引，转化路径被打断；
     · 5 个入口与顶栏导航、页脚导航**三重重复**，删掉不损失可达性；
     · 删后全页 12 → 9 区块（overview 的 5 链接由页脚吸收，见 footerNav.ts）。
   ⚠️ 对应样式 .hp-overview* 同步删除于 HomePage.css，避免留下死规则。 */
// ── 合作 CTA + 合作意向表单（真实 POST，绝不编造提交结果） ────────
/* 阶段 3-6：表单（字段 / 客户端校验 / 真实 POST / 四类错误态）拆到
   collaborate/CollaborateForm.tsx。这里只留 section 编排。 */
import { CollaborateForm } from './collaborate/CollaborateForm';
import { useAuthStore } from '@/stores/auth';
/* v1.1：首页「最新动态」。静态快照只写标题/导语/「查看全部」链接，
   卡片由 useLatestNews 运行时拉取（拿不到就空状态，绝不编造）。 */
import { NewsTeaserSection } from './sections/NewsTeaserSection';

function Collaborate() {
  const { t } = useTranslation();
  /* 2026-12：与 HomeChrome 同一处修正。/ 对登录用户也渲染首页后，
     底部「进入平台」若仍指向 /login，会被 GuestGuard 再弹去 /dashboard；
     登录态直接给 /dashboard，未登录维持 /login。 */
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const enterPlatformTo = isAuthenticated ? '/dashboard' : '/login';
  return (
    <section className="hp-section hp-cta" aria-labelledby="hp-cta-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div
          className="rounded-[var(--radius-Apple-sm)] p-[var(--space-apple-lg)] md:p-[var(--space-apple-xl)]"
          style={{ background: 'var(--color-primary-surface)' }}
        >
          {/* 左右分栏：此前「标题 + 段落 + 表单 + 两个按钮」竖向堆叠，整节高 1244px，
              是全页最高的一节（占文档高 21%），一个表单把版面压成了柱子。
              分栏后文案与表单并置，高度约减半，且文案获得 460px 的可读行宽。 */}
          <div className="hp-cta-panel">
            <div className="hp-cta-copy">
              {/* 全页唯一没有眉标的节：其余 6 节都有 eyebrow，只有 CTA 缺，
                  于是「56px 结论档」在结构上反而比中间节少一层。
                  `collaborate.ctaEyebrow` 三语早已存在（AboutCTA 在用），此处一直没渲染。 */}
              <span className="hp-eyebrow hp-eyebrow--on-primary">
                {t('pages.home.collaborate.ctaEyebrow')}
              </span>
              <h2 id="hp-cta-title" className="text-h2 text-white mb-4">
                {t('pages.home.collaborate.title')}
              </h2>
              <p className="text-body-lg leading-[1.75] text-white/90">
                {t('pages.home.collaborate.paragraph')}
              </p>
              <div className="hp-cta-actions">
                {/* 阶段 2-8：主按钮改「申请准入」。此前这里是「进入平台 → /login」——
                    首屏已在 2-2 改过，底部这一处漏改，于是同一页两处 CTA 意图相反：
                    上面说「平台需白名单准入」，下面却直接把人送进登录页。
                    进入平台降为次级（给已获准入的人），邮件联系降为文字链。 */}
                {!isAuthenticated ? (
                  <Link
                    to="/whitelist-apply"
                    className="inline-flex items-center gap-2 bg-white min-h-[44px] px-6 rounded-[var(--radius-Apple-sm)] font-semibold text-body"
                    style={{ color: 'var(--color-primary-surface)' }}
                  >
                    {t('pages.home.hero.ctaPrimary')} <ArrowRight size={16} />
                  </Link>
                ) : (
                  <Link
                    to={enterPlatformTo}
                    className="inline-flex items-center gap-2 bg-white min-h-[44px] px-6 rounded-[var(--radius-Apple-sm)] font-semibold text-body"
                    style={{ color: 'var(--color-primary-surface)' }}
                  >
                    {t('pages.home.collaborate.enterPlatform')} <ArrowRight size={16} />
                  </Link>
                )}
                {!isAuthenticated && (
                  <Link to={enterPlatformTo} className="hp-cta-secondary-link">
                    {t('pages.home.collaborate.enterPlatformHint')}
                  </Link>
                )}
                <a
                  href="mailto:contact@rmfood.cn"
                  className="inline-flex items-center gap-2 text-white/90 min-h-[44px] font-normal text-body underline underline-offset-4 hover:text-white transition-colors"
                >
                  <Mail size={16} /> {t('pages.home.collaborate.form.secondaryEmail')} contact@rmfood.cn
                </a>
              </div>
            </div>

            <CollaborateForm />
          </div>
        </div>
      </div>
    </section>
  );
}

// ── 幕标：单字章回水印（据 / 术 / 合）──────────────────────────────
type ActKey = 'evidence' | 'craft' | 'together';

/**
 * ActMark — 纯视觉的章回水印，不进无障碍树。
 *
 * 为什么是 <span> 而不是 <h2>：styles/utilities/mobile.css 有
 * `main h2 { font-size: 18px !important }`，若用 h2，≤767 会被压到 18px，
 * 然后不得不加一条 !important 救援 —— about.css 里那批救援规则正是这么来的。
 * 用 span 天然免疫。幕的分组是编辑层的，各 section 已有 h2 + aria-labelledby
 * 承载语义，幕标只是水印，故 aria-hidden。
 */
function ActMark({ act }: { act: ActKey }) {
  const { t } = useTranslation();
  return (
    <span className="hp-act__mark" aria-hidden="true">
      <span className="hp-act__glyph">{t(`pages.home.acts.${act}.mark`)}</span>
    </span>
  );
}

// ── 页面编排（Hero + 三层章回 + 合作 CTA）────────────────────────────
export default function HomePage() {
  const { t } = useTranslation();
  const mainRef = useReveal<HTMLElement>();
  const kpiState = useHomeKpis();
  /* 首屏证据条 → 账本对应行：请求对象每次点击都是新引用（含自增 nonce），
     账本消费后回调清空，连点同一项也能重新展开。 */
  const [ledgerFocus, setLedgerFocus] = useState<LedgerFocusRequest | null>(null);
  /* 底色仍由内联样式承载（--bg-canvas）。P2-1 曾改为样式表驱动以铺纸纹，
     用户反馈观感不佳后已撤回，内联写法原样恢复。 */
  return (
    <div className="hp-page min-h-screen" style={{ background: 'var(--bg-canvas)', color: 'var(--text-primary)' }}>
      <HomeSEO />
      {/* P2-2 · 滚动进度指示（设计方向 §6.3「只做 1 条」）。
          aria-hidden：进度是视觉辅助，读屏用户已有文档结构可导航，朗读百分比只是噪音。
          纯 CSS 驱动（animation-timeline: scroll()），**零 JS、零滚动监听**；
          不支持的浏览器整条 display:none（@supports not），不是退化成静止线。
          线性：进度必须线性，任何缓动都是在撒谎。 */}
      <ScrollProgress />
      {/* 跳过链接的位置必须由样式表控制，不能用 inline style。
          此前这里写死 style={{ left: '-9999px' }}，inline 优先级高于
          `.hp-skip-link:focus { left: 16px }`，于是键盘用户 Tab 首击时
          链接虽然拿到了焦点，却仍停在 -9999px 处——跳得对，但看不见。
          （WCAG 2.4.7 Focus Visible） */}
      <a href="#hp-main" className="hp-skip-link">
        {t('pages.home.skipLink')}
      </a>
      <HomeNav />
      <main id="hp-main" className="hp-home" ref={mainRef} tabIndex={-1}>
        {/* 章回轨放在 <main> **内部**：字号/颜色令牌的作用域是
            :is(#hp-main, .lp-root, .sf-root)，挂到 main 外面时 --fs-caption 未定义，
            标签会退回根字号 16px（实测）。它仍是页面级导航，只是渲染位置在 main 里。 */}
        <ChapterRail />
        <Hero
          kpiState={kpiState}
          onJumpToLedgerRow={(row) =>
            setLedgerFocus((prev) => ({ row, nonce: (prev?.nonce ?? 0) + 1 }))
          }
        />
        {/* 三层章回：据（凭据）→ 术（方法）→ 合（同行）。
            幕标必须是 section 的**同级前驱**，才能坐在「上一节 padB」之后的缝里、
            且只用自己的底距；若塞进 section 内部，会被该节 padT 推下去变成偏挂。
            Hero（扉页）刻意不设幕标。
            设计方向 v1.0 P1-6：原此处的 <PlatformOverview />（索引节）已删除。
            它 202px / 5 链接，夹在「术」的末节与「合」之间——读者刚读完方法、
            正要决定行动，却被塞回一份索引；且与顶栏、页脚三重重复。
            5 个入口由页脚吸收（constants/footerNav.ts），故此处不再需要出口。 */}
        <div className="hp-act" id="hp-act-evidence" data-act="evidence">
          <ActMark act="evidence" />
          <DataFoundationSection
            kpiState={kpiState}
            focusRequest={ledgerFocus}
            onFocusHandled={() => setLedgerFocus(null)}
          />
        </div>
        <div className="hp-act" id="hp-act-craft" data-act="craft">
          <ActMark act="craft" />
          <CapabilityPillarsSection />
          <ResearchPipelineSection />
          <AlgorithmEnginesSection />
          <InterfaceSection />
        </div>
        <div className="hp-act" id="hp-act-together" data-act="together">
          <ActMark act="together" />
          <Collaborate />
          <NewsTeaserSection />
        </div>
      </main>
      <SiteFooter variant="marketing" tone="light" />
    </div>
  );
}
