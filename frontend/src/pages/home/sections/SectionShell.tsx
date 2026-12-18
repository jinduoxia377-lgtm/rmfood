/**
 * SectionShell — 首页各节共用的骨架（阶段 3-5）
 *
 * 改前：每个内容节都把同一套骨架手抄一遍 ——
 *   <section ref id className aria-labelledby>
 *     <div max-w-6xl mx-auto px-6 lg:px-8>
 *       <div className="hp-XX-head hp-reveal">
 *         <span className="hp-eyebrow">{t(...eyebrow)}</span>
 *         <h2 id="hp-XX-title" className="hp-XX-title">{t(...title)}</h2>
 *         <p className="hp-XX-lead">{t(...lead)}</p>
 *       </div>
 *       …children…
 * 五节（df / cp / rp / ae / if）各抄一次，于是：
 *   · 容器宽度 `max-w-6xl` 和左右内边距 `px-6 lg:px-8` 出现 5 次，改一次要改 5 处；
 *   · `hp-reveal` 少写一处，那一节的标题就不参与入场，肉眼极难发现；
 *   · `aria-labelledby` 与 `<h2 id>` 是**一对必须同时正确**的字符串，
 *     分两处手写就有写歪的可能（写歪了读屏就播报不出标题）。
 * 收敛到一处后，上述三件事各只有一种写法。
 *
 * 为什么用 `prefix` 派生类名而不是让调用方逐个传：
 * 本项目的命名是 `<节前缀>-head / -title / -lead`，三者与 `<h2 id>` **必须一致**
 * （CSS 与 aria-labelledby 都依赖它）。派生比传三个字符串更难写错。
 * 例外只有两处，因此留成显式 props：`sectionId`（df 需要 #hp-data-foundation 锚点，
 * 被首屏证据条的「完整账本」链接指向）和 `sectionClass`（cp 要多一个 hp-section-alt 底色）。
 *
 * 无导语的节（cp）不传 `lead`，`<p>` 整段不渲染 —— 不是渲染一个空 `<p>`，
 * 因为空段落在 flex/grid 布局里仍会占行高与间距。
 */
import type { ReactNode, Ref } from 'react';

interface SectionShellProps {
  /** 派生类名与标题 id 的前缀，如 'hp-df' → hp-df-head / hp-df-title / hp-df-lead */
  prefix: string;
  /** 节的基类（用于该节自己的 CSS 作用域），如 'hp-data-foundation' */
  baseClass: string;
  /** 仅需要锚点的节传（df → hp-data-foundation） */
  sectionId?: string;
  /** 仅需要附加修饰类的节传（cp → hp-section-alt） */
  sectionClass?: string;
  eyebrow: string;
  title: string;
  /** 无导语的节不要传；传空串也不会渲染 */
  lead?: string;
  /**
   * 导语类名覆盖。默认 `${prefix}-lead`，但 rp 节用的是共享的 `.hp-lead`
   * （阶段 2-7 归位导语时复用既有 lead 档，没有新增 hp-rp-lead 样式）。
   * 不给覆盖时保持派生 —— 派生的意义是少写一个可能写错的字符串，不是强制统一。
   */
  leadClass?: string;
  /**
   * 显现用 ref。**当前没有调用方传它** —— 阶段 0-21 之后，5 个首页节与 15 个子页节
   * 一律由外层 `<main>`（HomePage / SectionLayout）的 useReveal 统一观察，
   * 本节不再自带 observer。保留该 prop 是因为它是通用的「根元素 ref」出口，
   * 将来若某节需要自己的根引用（测量、锚点、滚动定位）可直接用，不必改接口。
   */
  sectionRef?: Ref<HTMLElement>;
  children: ReactNode;
}

export function SectionShell({
  prefix,
  baseClass,
  sectionId,
  sectionClass,
  eyebrow,
  title,
  lead,
  leadClass,
  sectionRef,
  children,
}: SectionShellProps) {
  const titleId = `${prefix}-title`;
  return (
    <section
      ref={sectionRef}
      id={sectionId}
      className={['hp-section', sectionClass, baseClass].filter(Boolean).join(' ')}
      aria-labelledby={titleId}
    >
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className={`${prefix}-head hp-reveal`}>
          {/* 章节序号：数字本身由 CSS 计数器生成（见 layout-composition.css
              「章节序号」一节），这里只提供挂钩。用计数器而不是把 01/02/03
              写进 TSX，是因为本仓库已经出过一次「序号硬编码与渲染顺序错位」
              的事故（60ac8f1b）；计数器跟着 DOM 走，增删节不会错位。
              aria-hidden：序号是版面秩序，不是内容 —— 读屏用户靠 h2 定位，
              多播一个「01」只是噪音。 */}
          <div className="hp-eyebrow-row">
            <span className="hp-sec-index" aria-hidden="true" />
            <span className="hp-eyebrow">{eyebrow}</span>
          </div>
          <h2 id={titleId} className={`${prefix}-title`}>
            {title}
          </h2>
          {lead ? <p className={leadClass ?? `${prefix}-lead`}>{lead}</p> : null}
        </div>
        {children}
      </div>
    </section>
  );
}
