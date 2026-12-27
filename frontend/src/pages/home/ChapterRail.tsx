/**
 * ChapterRail — 章回轨（据 / 术 / 合）
 *
 * 为什么要有：首页正文 7,800px 高，只有一条 2px 的顶部进度条（ScrollProgress）
 * 说明「读到哪了」，却不说明「读到哪一章了」。读者滚到 4,500px 处时，
 * 顶栏还是那五个站内导航，页面上没有任何东西告诉他「现在在『术』里」。
 *
 * 与 ScrollProgress 的分工（不是重复）：
 *   · ScrollProgress —— 页面总进度，纯视觉、aria-hidden（百分比对读屏是噪音）；
 *   · ChapterRail   —— 章回位置 + **可跳转**，是真正的 <nav>，读屏可用。
 *
 * 只在 ≥1360px 显示：正文最大宽度 72rem（1152px）居中，1440 下左右各 144px 留白，
 * 1360 下 104px —— 轨宽 80px 落在留白里不压正文。1280 及以下留白只剩 64px，
 * 硬塞进来会盖住内容；那两档由顶部进度条承担同样的信息。
 *
 * 当前位置判定：IntersectionObserver + 一条很窄的「中带」
 * （rootMargin -45% / -45%，即视口中间 10% 那条带）。
 * 三幕首尾相接，同一条带只可能落在一幕里 → 天然单值，不需要比较高度。
 * Hero 阶段三幕都不相交，current 为 null，轨上无激活项。
 *
 * 「术」层子锚（2026-12 增补）：
 *   轨只有 3 项，而「术」跨 4 节 3019px（能力 / 链路 / 引擎 / 工作台）。
 *   读者进入「术」后，轨始终停在「术 方法」一项，3019px 内没有任何细分信号。
 *   这里给「术」挂一组子锚，把这一层补上。
 *   两条设计取舍：
 *     ① 子锚**常显**，不做「进入才展开」—— 展开会让轨高度变化，
 *        下方「合」在滚动时上下跳；常显的代价只是多 4 行，收益是位置稳定。
 *     ② 子锚用 **id → key 映射**定位，不给各 section 加 data-* 属性：
 *        4 个 id 本来就要加（锚点跳转需要），复用它们，组件间不新增契约。
 *
 * 纪律：不用 !important、不写裸 font-size、reduced-motion 下取消过渡。
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './chapter-rail.css';

const ACT_KEYS = ['evidence', 'craft', 'together'] as const;
type ActKey = (typeof ACT_KEYS)[number];

/* 「术」层四节的锚点 id。id 由各 section 的 <SectionShell sectionId> 输出，
   必须与 SectionShell 上写的值保持一致 —— 改一处就要改另一处。 */
const CRAFT_SUBS = [
  { id: 'hp-capability-pillars', key: 'pillars' },
  { id: 'hp-research-pipeline', key: 'pipeline' },
  { id: 'hp-algorithm-engines', key: 'engines' },
  { id: 'hp-interface', key: 'workbench' },
] as const;
type SubKey = (typeof CRAFT_SUBS)[number]['key'];

const SUB_KEY_BY_ID = new Map<string, SubKey>(CRAFT_SUBS.map((s) => [s.id, s.key]));

export function ChapterRail() {
  const { t } = useTranslation();
  const [current, setCurrent] = useState<ActKey | null>(null);
  const [currentSub, setCurrentSub] = useState<SubKey | null>(null);
  /* 当前与中带相交的幕集合。必须维护集合，不能「看这一批 entry」：
     三幕虽然首尾相接，但相交/离开发生在**不同的滚动位置** ——
     中带高 10% 视口（900px 下 90px），进入下一幕时上一幕还没离开，
     中间有一段两者同时相交；等上一幕离开时回调里只有它自己（false），
     若据此置空，激活项会在滚过幕缝时闪一下变「无」。 */
  const intersectingRef = useRef<Set<ActKey>>(new Set());

  useEffect(() => {
    const els = ACT_KEYS.map((act) => document.getElementById(`hp-act-${act}`)).filter(
      (el): el is HTMLElement => el !== null,
    );
    /* 浏览器不支持 IntersectionObserver 时轨仍可用（只是没有激活项）——
       不能让它变成「点了没反应」，跳转是原生锚点，不依赖 JS。 */
    if (els.length === 0 || typeof IntersectionObserver === 'undefined') return;

    /* 子锚元素：缺哪个就跳过哪个，不因为某节没渲染就让整条轨失去激活项。 */
    const subEls = CRAFT_SUBS.map((sub) => document.getElementById(sub.id)).filter(
      (el): el is HTMLElement => el !== null,
    );

    /* 判定用 **entry 自己的相交结论**，不要在回调里按 window.scrollY 重算。
       踩过两次，都记在这里：
       ① IO（threshold 0）只在「相交/不相交」翻转时回调，而全站有
          html { scroll-behavior: smooth }，锚点跳转是动画 —— 回调发生在
          「中带刚碰到这一幕上边缘」的那一帧（实测 scrollY=521，目标 923）。
          在那一帧按 live scrollY 重算会得到「还没到这一幕」，之后再没有回调，
          激活项就永久停在上一个状态。entry.isIntersecting 才是那一帧的真结论。
       ② 三幕首尾相接（实测 88..1396 / 1396..4523 / 4523..6279，无缝），
          但中带有 10% 视口高（900px 下 90px），跨幕缝时**两幕同时相交**，
          而且「下一幕进入」比「上一幕离开」早约 90px。若只处理这一批 entry
          （取第一个 isIntersecting），上一幕离开的那一批里没有相交项，
          会把激活项置空 —— 表现为滚过幕缝时闪一下「无」。
          所以要维护一个相交集合，每批 entry 只做增删，再按页面顺序取第一个。 */
    const subSet = new Set<SubKey>();
    const observer = new IntersectionObserver(
      (entries) => {
        const set = intersectingRef.current;
        for (const entry of entries) {
          const el = entry.target as HTMLElement;

          /* 幕：按 data-act 认领。 */
          const act = el.dataset.act;
          if (act === 'evidence' || act === 'craft' || act === 'together') {
            if (entry.isIntersecting) set.add(act);
            else set.delete(act);
            continue;
          }

          /* 子锚：按 id 认领。四节首尾相接，中带同样只会落在其中一节里。 */
          const subKey = SUB_KEY_BY_ID.get(el.id);
          if (subKey !== undefined) {
            if (entry.isIntersecting) subSet.add(subKey);
            else subSet.delete(subKey);
          }
        }
        /* 按页面顺序取第一个仍相交的幕；集合为空 = 中带回到了扉页（Hero）。 */
        setCurrent(ACT_KEYS.find((act) => set.has(act)) ?? null);
        setCurrentSub(CRAFT_SUBS.find((sub) => subSet.has(sub.key))?.key ?? null);
      },
      { rootMargin: '-45% 0px -45% 0px', threshold: 0 },
    );
    els.forEach((el) => observer.observe(el));
    subEls.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <nav className="hp-rail" aria-label={t('pages.home.acts.railLabel')}>
      <ol className="hp-rail__list">
        {ACT_KEYS.map((act) => {
          const isCurrent = current === act;
          return (
            <li key={act}>
              <a
                href={`#hp-act-${act}`}
                className={`hp-rail__link${isCurrent ? ' hp-rail__link--current' : ''}`}
                aria-current={isCurrent ? 'true' : undefined}
              >
                {/* 幕标字形与页内幕标同源（据/术/合；拉丁语区为罗马数字）。
                    字形 aria-hidden：读屏只需要「凭据 / 方法 / 同行」这一层语义，
                    再读一遍「据」只是重复。 */}
                <span className="hp-rail__glyph" aria-hidden="true">
                  {t(`pages.home.acts.${act}.mark`)}
                </span>
                <span className="hp-rail__label">{t(`pages.home.acts.${act}.label`)}</span>
              </a>

              {/* 「术」层子锚：只在「术」这一项下面挂，其它两幕没有子节。
                  嵌在 <li> 内的 <ol>：父列表仍是「据/术/合」三项，
                  子项不参与父层计数，读屏念出来是「方法，含 4 个子节」。 */}
              {act === 'craft' && (
                <ol className="hp-rail__subs">
                  {CRAFT_SUBS.map((sub) => {
                    const isSubCurrent = currentSub === sub.key;
                    return (
                      <li key={sub.key}>
                        <a
                          href={`#${sub.id}`}
                          className={`hp-rail__sub${isSubCurrent ? ' hp-rail__sub--current' : ''}`}
                          aria-current={isSubCurrent ? 'true' : undefined}
                        >
                          {t(`pages.home.acts.subs.${sub.key}`)}
                        </a>
                      </li>
                    );
                  })}
                </ol>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
