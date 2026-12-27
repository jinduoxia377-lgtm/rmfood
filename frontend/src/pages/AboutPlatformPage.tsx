/**
 * AboutPlatformPage — 关于平台独立路由页（/about-platform）
 *
 * 信息架构 v4：从「功能清单」重排为「五幕叙事弧线」（起承转合 + 展）。
 * 不删任何功能，只重排 section 顺序 / 分组 / 加幕引，把「可操作的数据库工具」
 * 从主角降为「可计算的能力」一章内的代表性切片。
 *
 * 五幕（Act）：
 *   起·我们从哪来   → AboutSection（Hero 典籍宣言；自身即开篇，不加幕引）
 *   承·凭什么可信   → 证据分级 + 数据来源 + 关系深度（信任根基，前置）
 *   转·我们怎么做   → 药材—化合物网络药理（君臣佐使 × 网络药理方法论，视觉高潮）
 *   展·看得见的能力 → 原料检索（常显）+ [活性排行 + 肽浏览器]（默认折叠，点击展开挂载，工具真正降体量）
 *   合·与谁同行     → 适用对象 + CTA
 *
 * 导航轴（P11 精简：4 套 → 2 套）：本页只保留 ① 幕引 marker（承/转/展/合，见 about-acts.css）
 *   与 ② 发丝线分隔（.hp-about-divider，见 about.css）。原第三/四套「竖排数字脊 counter 01-09」
 *   （.hp-about-bignum 竖排本体 + #hp-main counter）已整条删除——语义与幕引重复，且编号有洞
 *   （折叠工具占号不渲染）。曾包住每个 section 的 .hp-about-node 只是 counter 钩子、无任何样式，
 *   已随计数一并移除，section 现在直接平铺在幕容器内。
 *
 * 真实交互功能（公开轻量预览 + 登录引导，均实测 200 有真数据，与受保护 /databases 页去重）：
 *   - IngredientSearchSection：药食同源原料实时检索 + 详情(关联确证活性肽+DOI)，接 food-materials
 *   - NetworkPharmacologySection：药材→化合物两跳链路(OB/DL/MW)，接 cross-search(KG 全谱需鉴权故用此替代)
 *   - RankingBrowserSection：高活性肽/药食同源热度排行，接 ranking/*
 *   - PeptideExplorerSection：活性肽分面下钻(27 肽型/链长/溯源/活性)
 * 独有数据模块：EvidenceGradingSection(证据分级)、DataProvenanceSection(数据来源时点)、
 *   GraphDepthSection(图谱关系类型)。
 * SEO：canonical https://rmfood.cn/about-platform，独立 pages.about.seo.* + AboutPage JSON-LD。
 */
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { SectionLayout } from './home/SectionLayout';
import { AboutRail } from './home/AboutRail';
import { AboutSection } from './home/sections/AboutSection';
import { IngredientSearchSection } from './home/sections/IngredientSearchSection';
import { EvidenceGradingSection } from './home/sections/EvidenceGradingSection';
import { DataProvenanceSection } from './home/sections/DataProvenanceSection';
import { NetworkPharmacologySection } from './home/sections/NetworkPharmacologySection';
import { RankingBrowserSection } from './home/sections/RankingBrowserSection';
import { PeptideExplorerSection } from './home/sections/PeptideExplorerSection';
import { GraphDepthSection } from './home/sections/GraphDepthSection';
import { UseCasesSection } from './home/sections/UseCasesSection';
import { AboutCTA } from './home/sections/AboutCTA';
import HomeSEO from './home/HomeSEO';
// hp-* 基础类兜底：HomePage.css 仅被 HomePage.tsx import，直链 /about-platform 刷新时
// 若不引入，hp-section/hp-card/hp-cta-* 等全部失效。Vite 对同一 CSS 去重，不重复注入。
import './home/HomePage.css';
/* 设计方向 v1.0 修复：此前本页只引入 HomePage.css，**漏了 type-scale.css**。
   后果：/ 与 /about-platform 各自取到一套 --fs-* —— 首页走 type-scale.css（权威），
   about 页走 about.css 里那份旧阶梯的同值副本，两页排版从此分叉（且改一处不会同步）。
   现在补上引入，about.css 的同名声明同步退役（见该文件 TYPE SCALE 注释）。 */
import '@/styles/tokens/type-scale.css';
// 微交互/动效工艺层（轨道 C）：reveal spring、stagger、按压、focus 光晕、链路连通描线。
// 独立于 about.css（静态美学层），只加动效与视觉反馈。
import './home/about-motion.css';
// 五幕叙事分组层（信息架构轨）：幕容器 + 幕引 + 工具降权（可计算能力一章紧凑化）。
// 独立于 about.css，只用 hp-about-act* / hp-about-capability* 命名空间。
import './home/about-acts.css';
// 「展·可计算的能力」章的工具收拢壳（本轨专属）：排行 + 肽浏览器默认折叠，
// 只用 hp-capability* 命名空间，零新色零依赖。
import './home/about-capability.css';

/** 五幕标识（不含「起」——Hero 自身即开篇，避免幕引与宣言重复）。 */
type ActName = 'trust' | 'method' | 'capability' | 'audience';

/**
 * 幕引（章回标记）：起承转合的大字 marker + label + 一句幕引。
 * 文案走 i18n（pages.about.acts.*），三语言同步；label 一律 t()。
 */
function ActIntro({ name }: { name: ActName }) {
  const { t } = useTranslation();
  return (
    <header className="hp-about-act__intro">
      <span className="hp-about-act__marker" aria-hidden="true">
        {t(`pages.about.acts.${name}.marker`)}
      </span>
      <div>
        <p className="hp-about-act__label">{t(`pages.about.acts.${name}.label`)}</p>
        <p className="hp-about-act__lead">{t(`pages.about.acts.${name}.intro`)}</p>
      </div>
    </header>
  );
}

/** 幕容器：把若干 section 收拢为一幕，附幕引。
 *  id / data-act 是章回轨的锚点与判定依据（AboutRail 按 id 取元素、按 data-act 认领）。
 *  五幕必须与 AboutRail.tsx 的 ACT_KEYS 一一对应，改一处要改另一处。 */
function Act({ name, children }: { name: ActName; children: ReactNode }) {
  return (
    <div
      className={`hp-about-act hp-about-act--${name}`}
      id={`hp-about-act-${name}`}
      data-act={name}
    >
      <ActIntro name={name} />
      {children}
    </div>
  );
}

/** 折叠壳内的一个工具项：默认收起（只渲染摘要条），点击才挂载完整交互工具。 */
type ToolKey = 'ranking' | 'explorer';

/**
 * ToolDisclosure —— 工具「收拢壳」的单条手风琴面板。
 *
 * 关键：工具组件（RankingBrowserSection / PeptideExplorerSection）只在展开时才被
 * React 挂载，因此收起时它们的固有高度（各约 2000px）完全不在文档流里。展开后
 * 组件照常渲染，其内部筛选/分页/展开行等真实交互不受影响（本壳只包一层折叠边框）。
 *
 * a11y：触发为真实 <button>，aria-expanded 反映开合态，aria-controls 指向内容区 id，
 * 键盘 Enter/Space 原生可触发。
 */
function ToolDisclosure({ tool, defaultOpen = false }: { tool: ToolKey; defaultOpen?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(defaultOpen);
  const panelId = `hp-capability__panel--${tool}`;

  return (
    <div className="hp-capability__disclosure">
      <div className="hp-capability__bar">
        <div className="hp-capability__text">
          <p className="hp-capability__label">{t(`pages.about.capability.disclosure.${tool}.label`)}</p>
          <p className="hp-capability__summary">{t(`pages.about.capability.disclosure.${tool}.summary`)}</p>
        </div>
        <button
          type="button"
          className="hp-capability__trigger"
          aria-expanded={open}
          /* 面板是条件渲染的（内部 RankingBrowserSection / PeptideExplorerSection 都会发 API
             请求，不能为了一句 aria-controls 就常驻 DOM），所以折叠态下该 ID 并不存在。
             按 ARIA 规范 aria-controls 必须指向真实存在的元素，悬空引用会被 axe 判为
             aria-valid-attr-value 违规，故仅在展开时输出；折叠态由 aria-expanded=false 表达状态。 */
          aria-controls={open ? panelId : undefined}
          onClick={() => setOpen((v) => !v)}
        >
          {/* 差异化价值文案：每条 trigger 用各自 expand 文案（点出下钻价值），
              收起统一走 collapse；不再共用含糊的「展开查看完整数据」。 */}
          <span>
            {t(
              open
                ? 'pages.about.capability.disclosure.collapse'
                : `pages.about.capability.disclosure.${tool}.expand`,
            )}
          </span>
          <svg
            className="hp-capability__chevron"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>
      {open && (
        <div className="hp-capability__panel" id={panelId}>
          {tool === 'ranking' ? <RankingBrowserSection /> : <PeptideExplorerSection />}
        </div>
      )}
    </div>
  );
}

export default function AboutPlatformPage() {
  return (
    <>
      <HomeSEO seoPath="/about-platform" />
      <SectionLayout className="hp-about">
        {/* 章回轨放在 <main> 内部：字号/颜色令牌的作用域是 :is(#hp-main, .lp-root, .sf-root)，
            挂到 main 外面时 --fs-caption 未定义，标签会退回根字号 16px（首页实测记录）。 */}
        <AboutRail />
        {/* 起·我们从哪来 —— Hero 典籍宣言即开篇，不加幕引 */}
        <div
          className="hp-about-act hp-about-act--origin"
          id="hp-about-act-origin"
          data-act="origin"
        >
          <AboutSection />
        </div>

        <div className="hp-about-divider" aria-hidden="true" />

        {/* 承·凭什么可信 —— 先讲如何诚实对待证据（信任根基前置） */}
        <Act name="trust">
          <EvidenceGradingSection />
          <DataProvenanceSection />
          <GraphDepthSection />
        </Act>

        <div className="hp-about-divider" aria-hidden="true" />

        {/* 转·我们怎么做 —— 君臣佐使 × 网络药理方法论（视觉高潮） */}
        <Act name="method">
          <NetworkPharmacologySection />
        </Act>

        <div className="hp-about-divider" aria-hidden="true" />

        {/* 展·看得见的能力 —— 检索常显 + [排行 + 肽浏览器] 折叠收拢为一章，工具真正降体量 */}
        <Act name="capability">
          <IngredientSearchSection />
          <div className="hp-capability">
            {/* 两个工具的折叠壳默认收起（只渲染摘要条），点击才挂载完整交互工具。
                注：此壳曾是竖排数字脊的 counter 稳定载体，数字脊已移除，此处只承担折叠与发丝线。 */}
            <ToolDisclosure tool="ranking" />
            <ToolDisclosure tool="explorer" />
          </div>
        </Act>

        <div className="hp-about-divider" aria-hidden="true" />

        {/* 合·与谁同行 —— 适用对象 + CTA */}
        <Act name="audience">
          <UseCasesSection />
          <AboutCTA />
        </Act>
      </SectionLayout>
    </>
  );
}