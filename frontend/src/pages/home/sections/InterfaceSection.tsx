/**
 * InterfaceSection — 首页「系统界面」图版组（3 格界面实拍）
 *
 * 为什么要有这一节：此前首页只有 1 张孤立的实拍（研发链路那一节），
 * 没有图版系列、没有索引编号、没有统一的框规 —— 读起来是「随手贴的一张截图」
 * 而不是设计过的图版体系。本节把界面实拍做成一组可整齐编号的图版。
 *
 * 裁切分两种（逐像素复核过）：
 *   · settings / theme 有深色应用外壳（y=0–69 #E7E8EA、y=70 分隔线、y=71 起本体）
 *     → 用 aspect-ratio 1525/847 + object-position: 50% 100% 在 CSS 层裁掉
 *   · login **没有**外壳（通体白底，内容自 y≈160 起）
 *     → 不裁，用 1525/918
 *   故 ITEMS 上带 crop 标记，CSS 由 .is-croped 区隔。
 *
 * 纪律：图注写明「示例数据，非实际业务指标」；文字仅描述界面的构成，不含功效暗示。
 * 图版一律 lazy / async / low priority（不在首屏）、方角、无投影、1px 描边。
 */
import { useTranslation } from 'react-i18next';
import { useReveal } from '../useReveal';
import logingShot from '@/assets/product-login.png';
import settingsShot from '@/assets/product-settings.png';
import themeShot from '@/assets/product-theme.png';

const ITEMS = [
  { key: 'loging', shot: logingShot, crop: false },
  { key: 'settings', shot: settingsShot, crop: true },
  { key: 'theme', shot: themeShot, crop: true },
] as const;

export function InterfaceSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();

  return (
    <section ref={ref} className="hp-section hp-interface" aria-labelledby="hp-if-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="hp-if-head hp-reveal">
          <span className="hp-eyebrow">{t('pages.home.interface.eyebrow')}</span>
          <h2 id="hp-if-title" className="hp-if-title">
            {t('pages.home.interface.title')}
          </h2>
          <p className="hp-if-lead">{t('pages.home.interface.lead')}</p>
        </div>

        <div className="hp-if-grid">
          {ITEMS.map((it, i) => (
            <figure
              key={it.key}
              className={`hp-if-cell${it.crop ? ' is-croped' : ''} hp-reveal hp-reveal-delay-${(i % 3) + 1}`}
            >
              <figcaption className="hp-if-cap">
                <span className="hp-if-index" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="hp-if-name">{t(`pages.home.interface.items.${i}.name`)}</span>
              </figcaption>
              <img
                src={it.shot}
                alt={t(`pages.home.interface.items.${i}.alt`)}
                width={1525}
                height={918}
                loading="lazy"
                decoding="async"
                fetchPriority="low"
              />
              <p className="hp-if-desc">{t(`pages.home.interface.items.${i}.desc`)}</p>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
