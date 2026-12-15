/**
 * StoriesSection — 首页「精选故事」区块 + 品牌化「科研母题」插画系统
 * 从 HomePage.tsx 原样搬移：MotifVariant / StoryMotif / STORY_VARIANTS / STORY_ACCENTS / Stories。
 * 实时精选案例来自 useFeaturedStories（此处仅 import，不搬该文件）；
 * 无真实数据时渲染中性空状态，绝不编造卡片。
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { BookOpen } from 'lucide-react';
import { useReveal } from '../useReveal';
import { useFeaturedStories } from '../useFeaturedStories';

// 三张卡片共用同一套抽象几何语言（分子/结构/网络），仅按 variant 变换骨架
// 与强调节点，保持克制、低对比，让卡片文字（tag/title/desc）仍是焦点。
type MotifVariant = 'molecule' | 'lattice' | 'network';

function StoryMotif({ variant }: { variant: MotifVariant }) {
  const accent = `var(--hp-motif-accent, var(--color-primary))`;
  let skeleton: ReactNode = null;
  let accents: React.ReactNode = null;

  if (variant === 'molecule') {
    // 六边形骨架 + 悬挂键（隐喻 分子式 / 结构式）
    const cx = 250, cy = 78, R = 52;
    const hex = Array.from({ length: 6 }, (_, k) => {
      const a = (Math.PI / 180) * (60 * k - 30);
      return { x: +(cx + R * Math.cos(a)).toFixed(2), y: +(cy + R * Math.sin(a)).toFixed(2) };
    });
    const d = hex.map((p, k) => `${k === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ') + ' Z';
    skeleton = (
      <>
        <path d={d} fill="none" />
        <g fill="none">
          <path d={`M${hex[0].x} ${hex[0].y} L${hex[0].x + 40} ${hex[0].y - 34}`} />
          <path d={`M${hex[1].x} ${hex[1].y} L${hex[1].x + 38} ${hex[1].y + 30}`} />
          <path d={`M${hex[3].x} ${hex[3].y} L${hex[3].x - 40} ${hex[3].y + 34}`} />
          <path d={`M${hex[4].x} ${hex[4].y} L${hex[4].x - 38} ${hex[4].y - 30}`} />
        </g>
      </>
    );
    accents = (
      <g>
        <circle cx={hex[0].x} cy={hex[0].y} r={6.5} fill={accent} opacity="0.85" />
        <circle cx={hex[1].x} cy={hex[1].y} r={5.5} fill={accent} opacity="0.7" />
        <circle cx={hex[3].x} cy={hex[3].y} r={5.5} fill={accent} opacity="0.7" />
        <circle cx={hex[0].x + 40} cy={hex[0].y - 34} r={5} fill={accent} opacity="0.55" />
        <circle cx={hex[4].x - 38} cy={hex[4].y - 30} r={5} fill={accent} opacity="0.5" />
        <circle cx={cx} cy={cy} r={13} fill="none" opacity="0.35" />
      </g>
    );
  } else if (variant === 'lattice') {
    // 结构化网格 + 交叉节点（隐喻 数据矩阵 / 结晶格）
    const xs = [50, 110, 170, 230, 290, 350];
    const ys = [22, 62, 102];
    skeleton = (
      <g fill="none">
        {ys.map((y) => <path key={`h${y}`} d={`M40 ${y} L360 ${y}`} />)}
        {xs.map((x) => <path key={`v${x}`} d={`M${x} 12 L${x} 112`} />)}
      </g>
    );
    accents = (
      <g>
        {[[110, 62], [230, 62], [170, 22], [290, 102]].map(([x, y], k) => (
          <rect key={k} x={x - 5} y={y - 5} width="10" height="10" rx="1.5" fill={accent} opacity={0.75 - k * 0.1} />
        ))}
        <rect x={165} y={57} width="10" height="10" rx="1.5" fill={accent} opacity="0.4" />
      </g>
    );
  } else {
    // 节点—连接网络（隐喻 药材–成分–靶点 关联，呼应 Hero 的 MoleculeVisual）
    const nodes = [
      { x: 78, y: 44, r: 11 }, { x: 170, y: 26, r: 8 }, { x: 250, y: 62, r: 12 },
      { x: 132, y: 92, r: 7 }, { x: 216, y: 104, r: 8 }, { x: 320, y: 34, r: 8 },
      { x: 330, y: 96, r: 6 },
    ];
    const edges: Array<[number, number]> = [[0, 1], [0, 3], [1, 2], [2, 4], [3, 4], [2, 5], [5, 6], [4, 6], [1, 4]];
    skeleton = (
      <g fill="none">
        {edges.map(([a, b], k) => (
          <path key={k} d={`M${nodes[a].x} ${nodes[a].y} L${nodes[b].x} ${nodes[b].y}`} />
        ))}
      </g>
    );
    accents = (
      <g>
        {nodes.map((n, k) => (
          <circle key={k} cx={n.x} cy={n.y} r={n.r} fill={accent} opacity={[0.85, 0.6, 0.8, 0.55, 0.65, 0.55, 0.45][k]} />
        ))}
      </g>
    );
  }

  return (
    <svg className="hp-motif" viewBox="0 0 400 125" aria-hidden="true" role="presentation" focusable="false">
      <g className="hp-motif-skeleton">{skeleton}</g>
      {accents}
    </svg>
  );
}

const STORY_VARIANTS: MotifVariant[] = ['molecule', 'lattice', 'network'];
const STORY_ACCENTS = [
  'var(--color-primary, #047857)',
  'var(--color-secondary-500, #0d9488)',
  'var(--color-accent-500, #0891b2)',
];

export function StoriesSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  const { stories, isLive } = useFeaturedStories();
  const hasRows = isLive && Array.isArray(stories) && stories.length > 0;

  return (
    <section ref={ref} id="stories" className="hp-section hp-section-alt" aria-labelledby="hp-stories-title">
      <div className="max-w-6xl mx-auto px-6 lg:px-8">
        <div className="max-w-2xl mb-10">
          <span className="hp-eyebrow">{t('pages.home.stories.eyebrow')}</span>
          <h2 id="hp-stories-title" className="hp-h2">{t('pages.home.stories.title')}</h2>
        </div>
        {/* ⚠️ 3 列时单卡内容宽仅 297px，16px 正文实测每行 18.5 字
            （中文舒适区间是 25–35 字），153 字的长段被断成 9 行，且末行只剩 2 字
            —— text-wrap: balance 对超过 6 行的块不生效（Chrome 上限）。
            2 列时内容宽 ~484px ≈ 30 字/行，落在最优区间。 */}
        {hasRows ? (
          <div className="grid md:grid-cols-2 gap-6">
            {stories!.map((s, i) => {
              const variant = STORY_VARIANTS[i % STORY_VARIANTS.length];
              const accent = STORY_ACCENTS[i % STORY_ACCENTS.length];
              return (
                <Link
                  key={s.id}
                  to={`/formulas/cases/${s.id}`}
                  className={`hp-card overflow-hidden hp-reveal hp-reveal-delay-${(i % 3) + 1} block group`}
                >
                  <div className="hp-story-figure" style={{ ['--hp-motif-accent' as string]: accent }}>
                    {s.cover_image ? (
                      <img
                        src={s.cover_image}
                        alt=""
                        className="hp-story-cover"
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <StoryMotif variant={variant} />
                    )}
                  </div>
                  <div className="p-6">
                    {s.category ? (
                      <span className="text-overline font-mono tracking-widest" style={{ color: 'var(--color-primary)' }}>{s.category}</span>
                    ) : null}
                    <h3 className="text-h5 font-semibold mt-2 mb-2 group-hover:text-[var(--color-primary-text)] transition-colors" style={{ color: 'var(--text-primary)' }}>{s.title}</h3>
                    <p className="text-body-sm leading-[1.7]" style={{ color: 'var(--text-secondary)' }}>{s.summary}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          // 未取到真实精选案例（接口未上线 / 失败 / 0 条）→ 中性空状态，绝不渲染编造卡片
          <div className="hp-empty-state" role="status">
            <BookOpen size={28} aria-hidden="true" style={{ color: 'var(--text-muted, var(--text-secondary))' }} />
            <p className="text-body-sm mt-3" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.home.stories.empty')}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
