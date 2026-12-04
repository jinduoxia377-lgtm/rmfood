/**
 * AboutPlatformPage — 关于平台独立路由页（/about-platform）
 *
 * 深度开发版：由极薄（仅复用 AboutSection）升级为完整"关于平台"页，纵向叙事
 *   定位(M1 Hero) → 数据底座(M2 真实KPI) → 方法路径(M3 pipeline) → 为谁服务(M4 适用对象) → 下一步(M5 CTA)。
 * 由 SectionLayout 提供导航/页脚/显现引擎/主页背景。
 * 与既有 /about（AboutPage，公司信息页）区分：本页聚焦平台定位与研发方法论。
 * SEO：canonical http://rmfood.cn/about-platform，hreflang 互指 /en/about-platform、/de/about-platform；
 *      独立 pages.about.seo.* + AboutPage JSON-LD（见 HomeSEO.tsx + home-snapshot.mjs 构建期对齐）。
 * 去重：M2/M3 做摘要+跳转（链向 /data /innovation），不克隆兄弟页全量内容。
 */
import { SectionLayout } from './home/SectionLayout';
import { AboutSection } from './home/sections/AboutSection';
import { DataStatsStrip } from './home/sections/DataStatsStrip';
import { AboutPipelineSection } from './home/sections/AboutPipelineSection';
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
        <DataStatsStrip />
        <AboutPipelineSection />
        <UseCasesSection />
        <AboutCTA />
      </SectionLayout>
    </>
  );
}
