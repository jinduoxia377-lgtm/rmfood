/**
 * AboutSection — /about-platform 页级 Hero（M1 平台定位）
 *
 * 由「首页『关于』区块」原样搬移后增强为页面级 hero：
 *   - 保留 hp-section/hp-section-alt/hp-eyebrow/hp-h2/hp-lead 语义类与 3 徽章。
 *   - 挂 useReveal（参照 PillarsSection）：显式触发 reveal 引擎，使本 section
 *     作为页面首个 section 时也能可靠进入显现动画（SectionLayout <main> 已有
 *     useReveal，此处为冗余保险，多次 observe 同一节点只会加一次 hp-visible）。
 *   - i18n 全部复用现有 pages.home.about.* 键（不新建、不改 i18n 文件）。
 *
 * CSS：hp-* 基础类定义在 HomePage.css；经 about.css @import 兜底，保证
 * /about-platform 直链刷新时样式不缺失。
 */
import { useTranslation } from 'react-i18next';
import { Microscope, Calculator, ShieldCheck } from 'lucide-react';
import { useReveal } from '../useReveal';
import '../about.css';

/** 3 徽章与其图标绑定（label 用现有 i18n 键；佐证 caption 契约未含，故不臆造键） */
const BADGES = [
  { icon: Microscope, key: 'evidence' },
  { icon: Calculator, key: 'quantified' },
  { icon: ShieldCheck, key: 'compliant' },
] as const;

export function AboutSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  return (
    <section
      ref={ref}
      id="about"
      className="hp-section hp-section-alt hp-about-section--roomy hp-reveal"
      aria-labelledby="hp-about-title"
    >
      <div className="hp-about-shell max-w-6xl mx-auto px-6 lg:px-8">
        <span className="hp-about-bignum" aria-hidden="true">01</span>
        <div className="max-w-3xl">
          <span className="hp-eyebrow">{t('pages.home.about.eyebrow')}</span>
          <h2 id="hp-about-title" className="hp-h2 hp-about-hero-title">
            <span className="hp-about-gradient-text">{t('pages.home.about.title')}</span>
          </h2>
          <p className="hp-lead">{t('pages.home.about.lead')}</p>
          <div className="mt-6 flex flex-wrap gap-x-3 gap-y-3">
            {BADGES.map(({ icon: Icon, key }) => (
              <span key={key} className="hp-about-highlight text-body-sm px-3 py-1.5 gap-2">
                <Icon size={16} />
                {t(`pages.home.about.badges.${key}`)}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
