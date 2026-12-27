/**
 * PlatformHeroSection — /platform 页首屏
 *
 * 本页此前**没有 h1**：整页只有一个 h2（PillarsSection 自带的标题），
 * 既是 SEO/大纲问题（一个页面没有一级标题），也让页面直接从「四张卡」开始、
 * 没有任何定位说明。
 *
 * 首屏克制：眉标 + 一级标题 + 一句导语 + 一个 CTA，不加装饰图。
 * 与 /about-platform 首屏的区别：那边是品牌宣言（满视口签名瞬间），
 * 这边是**功能页入口**——读者来这里是要看能力，不是读宣言，所以不占满屏。
 *
 * 版式与字号纪律：标题走 --fs-display（首页 hero h1 同档），
 * 不自己造 96px；导语走 --fs-lead；眉标走 caption + 字距。
 */
import { useTranslation } from 'react-i18next';
import '../platform-hero.css';

export function PlatformHeroSection() {
  const { t } = useTranslation();
  return (
    <section
      id="platform-hero"
      /* 不带 .hp-section：本页 <main> 挂了 hp-home，首页的
         `#hp-main.hp-home .hp-section:not(.hp-hero):not(.hp-cta)` 会用它自己的
         padding 覆盖这里的竖向节奏。首屏要自己控制留白，故只留 hp-reveal。 */
      className="hp-pf-hero hp-reveal"
      aria-labelledby="hp-pf-title"
    >
      <div className="hp-pf-shell">
        <span className="hp-pf-eyebrow">{t('pages.platform.hero.eyebrow')}</span>
        <h1 id="hp-pf-title" className="hp-pf-title">
          {t('pages.platform.hero.title')}
        </h1>
        <p className="hp-pf-lead">{t('pages.platform.hero.lead')}</p>
      </div>
    </section>
  );
}
