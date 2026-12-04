/**
 * AboutPlatformPage — 关于平台独立路由页（/about-platform）
 *
 * 深度开发 v3：从"静态展示"升级为"真实交互功能"。纵向叙事：
 *   定位(Hero) → 原料实时检索(功能) → 证据分级 → 数据来源与新鲜度
 *   → 药材→化合物网络药理(功能) → 活性肽/药食同源排行(功能)
 *   → 图谱关系深度 → 为谁服务 → 下一步(CTA)。
 *
 * 真实交互功能（公开轻量预览 + 登录引导，均实测 200 有真数据，与受保护 /databases 页去重）：
 *   - IngredientSearchSection：药食同源原料实时检索 + 详情(关联确证活性肽+DOI)，接 food-materials
 *   - NetworkPharmacologySection：药材→化合物两跳链路(OB/DL/MW)，接 cross-search(KG 全谱需鉴权故用此替代)
 *   - RankingBrowserSection：高活性肽/药食同源热度排行，接 ranking/*
 * 独有数据模块（不复用首页 KPI 总数）：
 *   - EvidenceGradingSection(证据分级/type-stats)、DataProvenanceSection(数据来源时点/sync-stats)、
 *     GraphDepthSection(图谱关系类型/sync-stats)
 * SEO：canonical http://rmfood.cn/about-platform，独立 pages.about.seo.* + AboutPage JSON-LD。
 */
import { SectionLayout } from './home/SectionLayout';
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
// 微交互/动效工艺层（轨道 C）：reveal spring、stagger、按压、focus 光晕、链路连通描线。
// 独立于 about.css（静态美学层），只加动效与视觉反馈。
import './home/about-motion.css';

export default function AboutPlatformPage() {
  return (
    <>
      <HomeSEO seoPath="/about-platform" />
      <SectionLayout>
        <AboutSection />
        <div className="hp-about-divider" aria-hidden="true" />
        <IngredientSearchSection />
        <div className="hp-about-divider" aria-hidden="true" />
        <NetworkPharmacologySection />
        <div className="hp-about-divider" aria-hidden="true" />
        <RankingBrowserSection />
        <div className="hp-about-divider" aria-hidden="true" />
        <PeptideExplorerSection />
        <div className="hp-about-divider" aria-hidden="true" />
        <EvidenceGradingSection />
        <div className="hp-about-divider" aria-hidden="true" />
        <DataProvenanceSection />
        <div className="hp-about-divider" aria-hidden="true" />
        <GraphDepthSection />
        <div className="hp-about-divider" aria-hidden="true" />
        <UseCasesSection />
        <div className="hp-about-divider" aria-hidden="true" />
        <AboutCTA />
      </SectionLayout>
    </>
  );
}
