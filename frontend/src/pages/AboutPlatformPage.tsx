/**
 * AboutPlatformPage — 关于平台独立路由页（/about-platform）
 *
 * 深度开发 v2：内容**独有**，不复用首页数据。纵向叙事：
 *   定位(M1 Hero) → 证据分级(新·type-stats) → 数据来源与新鲜度(新·sync/stats)
 *   → 图谱关系深度(新·sync/stats) → 为谁服务(适用对象) → 下一步(CTA)。
 * 与首页去重：本页模块全部基于**从未公开展示**的真实数据源
 *   （/databases/peptides/type-stats 证据分级、/databases/sync/stats 同步时点+关系类型构成），
 *   与首页 homepage/kpis 的"总数"口径零重叠（首页给总数，本页给分布/分级/时点/关系类型）。
 * 已移除复用首页的 DataStatsStrip(KPI总数) 与 AboutPipelineSection(pipeline)，避免内容重复。
 * SEO：canonical http://rmfood.cn/about-platform，独立 pages.about.seo.* + AboutPage JSON-LD。
 */
import { SectionLayout } from './home/SectionLayout';
import { AboutSection } from './home/sections/AboutSection';
import { EvidenceGradingSection } from './home/sections/EvidenceGradingSection';
import { DataProvenanceSection } from './home/sections/DataProvenanceSection';
import { GraphDepthSection } from './home/sections/GraphDepthSection';
import { UseCasesSection } from './home/sections/UseCasesSection';
import { AboutCTA } from './home/sections/AboutCTA';
import HomeSEO from './home/HomeSEO';
// hp-* 基础类兜底：HomePage.css 仅被 HomePage.tsx import，直链 /about-platform 刷新时
// 若不引入，hp-section/hp-card/hp-cta-* 等全部失效。Vite 对同一 CSS 去重，不重复注入。
import './home/HomePage.css';

export default function AboutPlatformPage() {
  return (
    <>
      <HomeSEO seoPath="/about-platform" />
      <SectionLayout>
        <AboutSection />
        <EvidenceGradingSection />
        <DataProvenanceSection />
        <GraphDepthSection />
        <UseCasesSection />
        <AboutCTA />
      </SectionLayout>
    </>
  );
}
