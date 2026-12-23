/**
 * InnovationPage — 研发创新独立路由页（/innovation）
 *
 * 复用企业首页的 InnovationSection，由 SectionLayout 提供导航/页脚/显现引擎/主页背景。
 * SEO：canonical https://rmfood.cn/innovation，hreflang 互指 /en/innovation、/de/innovation。
 */
import { SectionLayout } from './home/SectionLayout';
import { InnovationSection } from './home/sections/InnovationSection';
import HomeSEO from './home/HomeSEO';

export default function InnovationPage() {
  return (
    <>
      <HomeSEO seoPath="/innovation" />
      <SectionLayout className="hp-subpage">
        <InnovationSection />
      </SectionLayout>
    </>
  );
}
