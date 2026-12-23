/**
 * DataPage — 数据资产独立路由页（/data）
 *
 * 复用企业首页的 DataAssetsSection，由 SectionLayout 提供导航/页脚/显现引擎/主页背景。
 * SEO：canonical https://rmfood.cn/data，hreflang 互指 /en/data、/de/data。
 */
import { SectionLayout } from './home/SectionLayout';
import { DataAssetsSection } from './home/sections/DataAssetsSection';
import HomeSEO from './home/HomeSEO';

export default function DataPage() {
  return (
    <>
      <HomeSEO seoPath="/data" />
      <SectionLayout className="hp-subpage">
        <DataAssetsSection />
      </SectionLayout>
    </>
  );
}
