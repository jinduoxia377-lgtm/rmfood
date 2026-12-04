/**
 * AboutPlatformPage — 关于平台独立路由页（/about-platform）
 *
 * 复用企业首页的 AboutSection，由 SectionLayout 提供导航/页脚/显现引擎/主页背景。
 * 与既有 /about（AboutPage，公司信息页）区分：本页聚焦平台定位与研发方法论。
 * SEO：canonical http://rmfood.cn/about-platform，hreflang 互指 /en/about-platform、/de/about-platform。
 */
import { SectionLayout } from './home/SectionLayout';
import { AboutSection } from './home/sections/AboutSection';
import HomeSEO from './home/HomeSEO';

export default function AboutPlatformPage() {
  return (
    <>
      <HomeSEO seoPath="/about-platform" />
      <SectionLayout>
        <AboutSection />
      </SectionLayout>
    </>
  );
}
