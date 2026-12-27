/**
 * PlatformPage — 平台能力（/platform）
 *
 * 此前本页只有一行装配：把首页的 PillarsSection（4 张卡）塞进 SectionLayout。
 * 结果是一页 1305px、**没有 h1**、没有章节结构、也没有导航锚点的「半成品」。
 *
 * 现在按首页的章节语法重排为四幕：
 *   支 · 能力支柱 —— CapabilityPillarsSection（账本式四支柱，首页「术」幕同一件）
 *   管 · 研发管线 —— ResearchPipelineSection
 *   擎 · 算法引擎 —— AlgorithmEnginesSection
 *   界 · 产品界面 —— InterfaceSection
 * 四个 section 都是首页在用的、无参自包含组件，所以本页没有新增业务逻辑，
 * 只是把它们按能力页的叙事重排，并补上首屏与章回轨。
 *
 * ⚠️ className 里必须有 hp-home：
 *   这四节的样式（capability-pillars / research-pipeline / algorithm-engines /
 *   interface / layout-composition）全部作用域在 `#hp-main.hp-home` 之下。
 *   只挂 hp-subpage 的话，选择器一条都不命中 —— 卡片会退化成无样式纵向堆叠。
 *   这里的 hp-home 语义是「复用首页的 section 设计系统」，不是「这是首页」。
 *
 * 幕容器 id/data-act 是章回轨的锚点与判定依据，须与 PLATFORM_ACTS 一一对应。
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { SectionLayout } from './home/SectionLayout';
import { SubpageRail } from './home/SubpageRail';
import { PlatformHeroSection } from './home/sections/PlatformHeroSection';
import { CapabilityPillarsSection } from './home/sections/CapabilityPillarsSection';
import { ResearchPipelineSection } from './home/sections/ResearchPipelineSection';
import { AlgorithmEnginesSection } from './home/sections/AlgorithmEnginesSection';
import { InterfaceSection } from './home/sections/InterfaceSection';
/* 收尾 CTA 直接复用关于页那条深色渐变带：
   它的样式类 .hp-about-cta-band 在 about.css 里只限定到 `#hp-main`（不带 .hp-about），
   文案走 pages.home.collaborate.*（全站通用的「合作/准入」话术），所以本页可以直接用。
   组件名里的 about 是历史命名，实际是「子页收尾带」。 */
import { AboutCTA } from './home/sections/AboutCTA';
import HomeSEO from './home/HomeSEO';

const PLATFORM_ACTS = ['pillars', 'pipeline', 'engines', 'interface'] as const;
type ActName = (typeof PLATFORM_ACTS)[number];

/** 幕容器：只负责锚点与轨的判定依据，不另加幕引（这四节各自已有 eyebrow + 标题）。 */
function Act({ name, children }: { name: ActName; children: ReactNode }) {
  return (
    <div className="hp-platform-act" id={`hp-platform-act-${name}`} data-act={name}>
      {children}
    </div>
  );
}

export default function PlatformPage() {
  const { t } = useTranslation();
  return (
    <>
      <HomeSEO seoPath="/platform" />
      <SectionLayout className="hp-subpage hp-home">
        {/* 轨放进 <main> 内部：令牌作用域是 :is(#hp-main, .lp-root, .sf-root) */}
        <SubpageRail
          acts={PLATFORM_ACTS}
          idPrefix="hp-platform-act-"
          baseKey="pages.platform.acts"
          navLabel={t('pages.platform.acts.railLabel')}
        />
        <PlatformHeroSection />
        <Act name="pillars">
          <CapabilityPillarsSection />
        </Act>
        <Act name="pipeline">
          <ResearchPipelineSection />
        </Act>
        <Act name="engines">
          <AlgorithmEnginesSection />
        </Act>
        <Act name="interface">
          <InterfaceSection />
        </Act>
        {/* 收尾：此前页面在「产品界面」之后直接进页脚，没有落点。 */}
        <AboutCTA />
      </SectionLayout>
    </>
  );
}
