/**
 * StoriesPage — 精选故事独立路由页（/stories）
 *
 * 复用企业首页的 StoriesSection，由 SectionLayout 提供导航/页脚/显现引擎/主页背景。
 * SEO：canonical https://rmfood.cn/stories，hreflang 互指 /en/stories、/de/stories。
 */
import { SectionLayout } from './home/SectionLayout';
import { StoriesSection } from './home/sections/StoriesSection';
import HomeSEO from './home/HomeSEO';

export default function StoriesPage() {
  return (
    <>
      <HomeSEO seoPath="/stories" />
      <SectionLayout className="hp-subpage">
        <StoriesSection />
      </SectionLayout>
    </>
  );
}
