/**
 * PlatformPage — 平台能力支柱独立路由页（/platform）
 *
 * 复用企业首页的 PillarsSection，由 SectionLayout 提供导航/页脚/显现引擎/主页背景。
 * SEO：canonical https://rmfood.cn/platform，hreflang 互指 /en/platform、/de/platform。
 */
import { SectionLayout } from './home/SectionLayout';
import { PillarsSection } from './home/sections/PillarsSection';
import HomeSEO from './home/HomeSEO';

export default function PlatformPage() {
  return (
    <>
      <HomeSEO seoPath="/platform" />
      <SectionLayout className="hp-subpage">
        <PillarsSection />
      </SectionLayout>
    </>
  );
}
