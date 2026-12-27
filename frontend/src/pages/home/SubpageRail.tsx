/**
 * SubpageRail — 子页章回轨（/about-platform 五幕、/platform 四幕共用）
 *
 * 从 AboutRail 抽出来的通用件：版式复用 chapter-rail.css（该文件只以 .hp-rail* 前缀
 * 作用域，注释写明「轨是 fixed 元素，不加 #hp-main 前缀」），故两个子页共用同一套样式。
 *
 * 为什么子页需要轨：这两个页面都在 6,000–7,000px、多幕长滚动，
 * 页内只有幕引在**经过时**闪一下，滚过去就没了；轨是常驻的那一份。
 *
 * 只出幕标字形（.hp-rail--glyph）不出文字：
 *   子页的幕名是 4–6 字（凭什么可信 / 看得见的能力），88px 轨宽实测会截成「凭什么…」，
 *   半截标签比不给标签更糟；而放宽轨道宽度会在 1360px 档压到正文（留白只剩 104px）。
 *   幕标字形在页内幕引里已经建立，轨沿用同一套不丢信息，全名由 aria-label 补全。
 *
 * 判定逻辑与首页 ChapterRail 一致：IntersectionObserver + 视口中间 10% 的中带。
 * 必须维护集合而非只看当前这批 entry —— 跨幕缝时两幕会同时相交，
 * 单看一批会在上一幕离开时把激活项闪成「无」。
 *
 * 纪律：不用 !important、不写裸 font-size、reduced-motion 由 chapter-rail.css 统一处理。
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './chapter-rail.css';

export interface SubpageRailProps {
  /** 幕 key，顺序即轨上顺序；须与页内幕容器的 data-act 一一对应 */
  acts: readonly string[];
  /** 幕容器 id 前缀，完整 id = `${idPrefix}${act}` */
  idPrefix: string;
  /** i18n 基键，如 'pages.about.acts'；子键为 `${baseKey}.${act}.marker|label` */
  baseKey: string;
  /** <nav> 的无障碍名 */
  navLabel: string;
}

export function SubpageRail({ acts, idPrefix, baseKey, navLabel }: SubpageRailProps) {
  const { t } = useTranslation();
  const [current, setCurrent] = useState<string | null>(null);
  /* 相交集合：见文件头注释。用 ref 而非 state，避免每次增删都触发一次渲染。 */
  const intersectingRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const els = acts
      .map((act) => document.getElementById(`${idPrefix}${act}`))
      .filter((el): el is HTMLElement => el !== null);
    /* 不支持 IntersectionObserver 时轨仍可点（原生锚点跳转），只是没有激活项。 */
    if (els.length === 0 || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const set = intersectingRef.current;
        for (const entry of entries) {
          const act = (entry.target as HTMLElement).dataset.act;
          if (!act) continue;
          if (entry.isIntersecting) set.add(act);
          else set.delete(act);
        }
        setCurrent(acts.find((act) => set.has(act)) ?? null);
      },
      { rootMargin: '-45% 0px -45% 0px', threshold: 0 },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
    // acts / idPrefix 是稳定的模块级常量，无需进依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <nav className="hp-rail hp-rail--glyph" aria-label={navLabel}>
      <ol className="hp-rail__list">
        {acts.map((act) => {
          const isCurrent = current === act;
          return (
            <li key={act}>
              <a
                href={`#${idPrefix}${act}`}
                className={`hp-rail__link${isCurrent ? ' hp-rail__link--current' : ''}`}
                aria-current={isCurrent ? 'true' : undefined}
                aria-label={t(`${baseKey}.${act}.label`)}
              >
                <span className="hp-rail__glyph" aria-hidden="true">
                  {t(`${baseKey}.${act}.marker`)}
                </span>
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
