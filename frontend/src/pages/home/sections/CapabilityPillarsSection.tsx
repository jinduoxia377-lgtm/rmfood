/**
 * CapabilityPillarsSection — 首页「四大能力支柱」区块
 *
 * 与子页 /platform 的 PillarsSection.tsx 共用同一组 i18n key
 * （pages.home.pillars.*），但版式独立：首页这套走九档刻度令牌与
 * #hp-main.hp-home 作用域，子页那套仍由 HomePage.css 的全局规则渲染。
 * 不 import 子页组件，避免两处版式耦合。
 *
 * CSS 作用域：sections/capability-pillars.css，全部限定 #hp-main.hp-home。
 */
import { useTranslation } from 'react-i18next';
import { CapabilityGlyph } from '../graphics/GraphPlate';
// 阶段 3-5：节骨架收敛到 SectionShell
import { SectionShell } from './SectionShell';

/**
 * 序号与 pages.home.pillars.items 下标一一对应。
 *
 * 用 01–04 编号而非图标：§4 研发链路是 01–05、§5 算法引擎是 01–07，
 * 这里跟上就凑成一套统一的索引语言；而 44px 的图标盒是全页最「SaaS」的
 * 元素，编号才是这套版面的母语。
 */
const PILLARS = [0, 1, 2, 3] as const;

/** 微图形种类：0 多源知识融合 / 1 精准成分核算 / 2 多目标优化 / 3 循证报告 */
const CAP_GLYPHS = ['fuse', 'measure', 'tradeoff', 'evidence'] as const;

export function CapabilityPillarsSection() {
  const { t, i18n } = useTranslation();
  /* en-US 下 title 本身就是英文，拉丁名行不再渲染（否则同一句念两遍）。 */
  const showLatin = !i18n.language.startsWith('en');

  return (
    <SectionShell
      prefix="hp-cp"
      baseClass="hp-capability-pillars"
      sectionId="hp-capability-pillars"
      sectionClass="hp-section-alt"
      eyebrow={t('pages.home.pillars.eyebrow')}
      title={t('pages.home.pillars.title')}
    >
      <div className="hp-cp-grid">
          {PILLARS.map((index) => (
            <article
              key={index}
              className={`hp-cp-card hp-reveal hp-reveal-delay-${(index % 3) + 1}`}
            >
              {/* 44px 轨 = 「微图形 + 图号」。
                  图号仍在（本页索引语言的母语），只是从「行正中」下移到图下。
                  微图形是账本行的语义标记 —— 无容器、1.25/1.5 线重、几何自带拓扑语义，
                  不是被删掉的那种「44px 描边圆 + 通用 lucide 图标」SaaS 图标盒。
                  aria-hidden：图形与序号都是纯视觉，语义由同级 h3 完整承担。 */}
              <div className="hp-cp-mark" aria-hidden="true">
                <CapabilityGlyph kind={CAP_GLYPHS[index]} />
                <p className="hp-cp-index">
                  {String(index + 1).padStart(2, '0')}
                </p>
              </div>
              <h3 className="hp-cp-card-title">
                {t(`pages.home.pillars.items.${index}.title`)}
              </h3>
              {/* 拉丁名 + 八字副标（2026-12 增补）。
                  为什么加：这一节 677px、四列并排，每卡只有「编号 + 中文名 + 一句描述」，
                  信息密度低于全站其它区块，读起来偏空。补一层拉丁名与一行副标，
                  卡片形成「名 / 名(拉丁) / 断语 / 释义」四层，与「据」层账本的四层同构。
                  英文在 en-US 下不渲染 —— 那里 title 本身就是英文，再叠一遍只是重复。
                  lang="en"：中文页里夹的英文串，读屏要按英语念，否则会被按汉语声调读错。 */}
              {showLatin && (
                <p className="hp-cp-card-en" lang="en">
                  {t(`pages.home.pillars.items.${index}.en`)}
                </p>
              )}
              <p className="hp-cp-card-sub">{t(`pages.home.pillars.items.${index}.sub`)}</p>
              <p className="hp-cp-card-desc">{t(`pages.home.pillars.items.${index}.desc`)}</p>
            </article>
          ))}
      </div>
    </SectionShell>
  );
}
