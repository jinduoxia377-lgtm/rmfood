/**
 * EvidenceGradingSection — /about-platform「证据分级」区块（接 type-stats）
 *
 * 独有内容：用从未公开展示过的 GET /api/v1/databases/peptides/type-stats，
 * 诚实展示活性肽库的三级证据强度（文献确证 / PubMed 审计 / 合成未验证）+ 食源占比。
 * 循证克制正面体现：synthetic_unverified / unresolved 不隐藏、不做卖点，如实标注。
 *
 * 数据纪律（抄 DataAssetsSection 降级语义，绝不 hang）：
 *   - 复用 aboutData.useTypeStats()（AbortController + 3000ms 超时，公开接口、无鉴权副作用）。
 *   - 数据 null / 字段缺失 → 回落 i18n 静态文案（不带伪造数字）。
 *   - 数字字段缺失/0 → 隐藏该数字（不显示 0 当卖点）；食源分区缺项隐藏对应徽标。
 *   - label/unit/desc 一律 t()（项目铁律：后端只回数字）。
 *
 * 品牌化（美术总监 P1）：
 *   - 图标全部换成 components/brand/icons.tsx 定制品牌图标（本草×分子同语言），弃用 lucide。
 *   - 证据强度条从 4.8px「下划线」重做为 5 格「信号强度仪表」（见 data-graphics.css D2）。
 *
 * i18n：消费 pages.about.evidence.*（另一路 about-new-i18n 建键，本组件不建键）。
 * CSS：hp-* 骨架（HomePage.css / about.css 兜底）+ brand-icons.css + data-graphics.css。
 */
import { useTranslation } from 'react-i18next';
import { useReveal } from '../useReveal';
import { useTypeStats, formatKpiNumber } from '../aboutData';
import {
  HexLeafIcon,
  MoleculeRingIcon,
  PeptideChainIcon,
  CrackleIcon,
} from '../../../components/brand/icons';
import '../../../components/brand/brand-icons.css';
import '../data-graphics.css';
import '../about.css';

/** 数字字段缺 0/缺失时不显示 0 当卖点：返回 null 由调用方隐藏。（纯函数，非 hook） */
function fmtLevel(n: number | undefined): string | null {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? formatKpiNumber(n) : null;
}

/** 单枚 5 格强度仪表：filled = 填充格数（1–5），lv = 配色语义档（1/2/3）。（纯组件） */
function StrengthMeter({ filled, lv }: { filled: number; lv: 1 | 2 | 3 }) {
  const grade = lv === 1 ? 'I' : lv === 2 ? 'II' : 'III';
  return (
    <div className="hp-evg-meter" aria-hidden="true">
      <div className="hp-evg-cells">
        {Array.from({ length: 5 }, (_, k) => (
          <span
            key={k}
            className={`hp-evg-cell lv${lv}${k < filled ? ' is-on' : ''}`}
          />
        ))}
      </div>
      <span className={`hp-evg-grade lv${lv}`}>{grade}</span>
    </div>
  );
}

export function EvidenceGradingSection() {
  const { t } = useTranslation();
  const ref = useReveal<HTMLElement>();
  const stats = useTypeStats();

  const totals = stats?.totals;
  const food = stats?.food_partition;

  // 三级证据：lit_confirmed / pubmed_audited / synthetic_unverified
  // 品牌图标映射（本草×分子同语言）：文献=HexLeaf(本草)；PubMed核验=MoleculeRing(现代分子)；
  // 合成未验证=PeptideChain(氨基酸序列，诚实标注)。
  const levels = [
    {
      Icon: HexLeafIcon,
      filled: 5,
      value: fmtLevel(totals?.lit_confirmed),
      label: t('pages.about.evidence.levels.litConfirmed.label'),
      desc: t('pages.about.evidence.levels.litConfirmed.desc'),
    },
    {
      Icon: MoleculeRingIcon,
      filled: 3,
      value: fmtLevel(totals?.pubmed_audited),
      label: t('pages.about.evidence.levels.pubmedAudited.label'),
      desc: t('pages.about.evidence.levels.pubmedAudited.desc'),
    },
    {
      Icon: PeptideChainIcon,
      filled: 1,
      value: fmtLevel(totals?.synthetic_unverified),
      label: t('pages.about.evidence.levels.syntheticUnverified.label'),
      desc: t('pages.about.evidence.levels.syntheticUnverified.desc'),
    },
  ];

  // 食源三分区（缺项隐藏，unresolved 诚实展示）
  // 品牌图标映射：真食源=HexLeaf(本草)；非食源=MoleculeRing(合成/现代)；待归类=Crackle(待定/未知)。
  const partitions = [
    { Icon: HexLeafIcon, value: fmtLevel(food?.food_derived), label: t('pages.about.evidence.food.foodDerived') },
    { Icon: MoleculeRingIcon, value: fmtLevel(food?.non_food), label: t('pages.about.evidence.food.nonFood') },
    { Icon: CrackleIcon, value: fmtLevel(food?.unresolved), label: t('pages.about.evidence.food.unresolved') },
  ].filter((p) => p.value !== null); // 缺 0/缺失 → 隐藏徽标

  return (
    <section ref={ref} id="about-evidence" className="hp-section hp-about-section--compact hp-about-grid-bg" aria-labelledby="hp-about-evidence-title">
      <div className="hp-about-shell max-w-6xl mx-auto px-6 lg:px-8">
        <span className="hp-about-bignum" data-label={t('pages.about.evidence.eyebrow')} aria-hidden="true"></span>
        <div className="max-w-2xl mb-6">
          <span className="hp-eyebrow">{t('pages.about.evidence.eyebrow')}</span>
          <h2 id="hp-about-evidence-title" className="hp-h2">{t('pages.about.evidence.title')}</h2>
          <p className="hp-lead">{t('pages.about.evidence.lead')}</p>
        </div>

        {/* 承·feature-spread 主角（真正 12 栏栅格 7+5 非对称）：本 section 是「承·信任」幕的
            主栏（col 1-7）主角——文献逐条确证 + hp-about-figure-xl 巨数（clamp 64→128px）压住版面。
            次两张（PubMed 审计 / 合成未验证）叠放占右侧 col 8-12 从栏。
            DataProvenance / GraphDepth 下放为幕内后续的窄从栏 band，整体从「三段满宽对账单」
            收成「1 主角 + 2 从 band」的杂志 feature-spread，压缩承幕体量（2668→~1900px）。 */}
        <div className="hp-about-grid" style={{ alignItems: 'start', rowGap: 'var(--space-apple-sm, 0.5rem)' }}>
          {/* 主证据卡（col 1-7）：文献确证，figure-xl 巨数 + 强度仪表压底 */}
          {(() => {
            const lv = levels[0];
            const { Icon } = lv;
            return (
              <div key={lv.label} className="hp-about-col-7 hp-card p-6 hp-reveal flex flex-col justify-between">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="hp-about-figure-xl">
                      {lv.value ?? t('pages.about.evidence.noData')}
                      <span className="text-body-sm font-medium ml-2" style={{ color: 'var(--text-secondary)' }}>
                        {t('pages.about.evidence.unitEntries')}
                      </span>
                    </div>
                    <div className="hp-kpi-label mt-3">{lv.label}</div>
                    <div className="hp-kpi-desc">{lv.desc}</div>
                  </div>
                  {/* 定制品牌图标：尺寸 20 档、opacity 0.7 档（收敛自七档尺寸/六档 opacity） */}
                  <Icon className="bi bi-20 bi-op-70 shrink-0" style={{ color: 'var(--color-primary)' }} />
                </div>
                {/* D2 证据强度 5 格仪表：文献确证填满 5 格 */}
                <StrengthMeter filled={lv.filled} lv={1} />
              </div>
            );
          })()}
          {/* 次证据卡（col 8-12）：两张叠放，紧凑从数 hp-about-kpi-sub */}
          <div className="hp-about-col-5 flex flex-col gap-4">
            {levels.slice(1).map((lv, idx) => {
              const { Icon } = lv;
              const i = idx + 1;
              // A4 紫色语义：现代科学核验(MoleculeRing/PeptideChain)=紫
              return (
                <div key={lv.label} className={`hp-card p-6 hp-reveal hp-reveal-delay-${(i % 3) + 1} flex-1`}>
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="hp-about-kpi-sub">
                        {lv.value ?? t('pages.about.evidence.noData')}
                        <span className="text-body-sm font-medium ml-1.5" style={{ color: 'var(--text-secondary)' }}>
                          {t('pages.about.evidence.unitEntries')}
                        </span>
                      </div>
                      <div className="hp-kpi-label">{lv.label}</div>
                      <div className="hp-kpi-desc">{lv.desc}</div>
                    </div>
                    <Icon className="bi bi-20 bi-op-70 shrink-0" style={{ color: 'var(--color-accent)' }} />
                  </div>
                  {/* D2 证据强度 5 格仪表：填充格数递减(3/1) + 双色语义递进 */}
                  <StrengthMeter filled={lv.filled} lv={(i + 1) as 1 | 2 | 3} />
                </div>
              );
            })}
          </div>
        </div>

        {/* 食源占比：真食源 / 非食源 / 待归类（待归类诚实展示，循证克制） */}
        {partitions.length > 0 && (
          <div className="mt-5 pt-5" style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
            <p className="text-caption mb-2.5" style={{ color: 'var(--text-secondary)' }}>
              {t('pages.about.evidence.food.scopeNote')}
            </p>
            <div className="flex flex-wrap gap-2.5">
              {partitions.map((p) => {
                const { Icon } = p;
                return (
                  <span
                    key={p.label}
                    className="inline-flex items-center gap-1.5 text-body-sm font-medium px-3 py-1.5"
                    style={{
                      color: 'var(--text-primary)',
                      background: 'var(--color-primary-50, #ecfdf5)',
                      border: '1px solid var(--border-color, #e2e8f0)',
                      borderRadius: 'var(--radius-Apple-sm)',
                    }}
                  >
                    <Icon className="bi bi-16 bi-op-70" style={{ color: 'var(--color-primary)' }} />
                    {p.label} · {p.value}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        <p className="text-caption mt-4" style={{ color: 'var(--text-secondary)' }}>
          {t('pages.about.evidence.scopeNote')}
        </p>
      </div>
    </section>
  );
}
