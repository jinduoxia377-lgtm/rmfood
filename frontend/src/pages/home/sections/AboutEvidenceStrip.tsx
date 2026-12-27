/**
 * AboutEvidenceStrip — /about-platform 首屏证据条
 *
 * 为什么要有：本页首屏原本是「居中单列：眉标 + 96px 大标 + 装饰分子图 + 一行副标 + 单个 CTA」，
 * **一个数字都没有**。而「凭什么可信」那一整幕（1686px，全页最大）排在 932px 之后，
 * 读者要滚两屏才第一次看到 3,595 / 612 / 11,730。
 * 首页首屏的招牌恰恰是「大标之下立刻给三个可核数字」，本页缺的正是这一层。
 *
 * 版式与纪律完全沿用首页 `.hp-hero-evidence`：
 *   - 无圆角、无投影、无数值装饰，只用 1px 发丝线与留白分隔；
 *   - 数字走 --fs-figure 档，标签走 caption 档，层级靠字号而非颜色；
 *   - 每项可点，跳到页内讲它的那一节（首页是跳到账本对应行，同一个心智）。
 *
 * 数据：复用 aboutData 的两个模块级缓存 hook（与「承」幕三节共享同一次请求，
 * 不会因为首屏多一条带子就多发接口）。取不到数就显示「—」，绝不显示 0 当卖点。
 *
 * 高度纪律：空态与满态**同一套 DOM**（只有文本从「—」变成数字），
 * 所以这条带子不产生 CLS；容器另有 min-block-size 兜底（见 about-evidence.css）。
 */
import { useTranslation } from 'react-i18next';
import { formatKpiNumber, useSyncStats, useTypeStats } from '../aboutData';
import '../about-evidence.css';

/** 缺 0/缺失时返回 null → 显示「—」，不拿 0 当卖点。（纯函数） */
function fmt(n: number | undefined): string | null {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? formatKpiNumber(n) : null;
}

export function AboutEvidenceStrip() {
  const { t } = useTranslation();
  const type = useTypeStats();
  const sync = useSyncStats();

  /* 三项对应「承」幕里的三处出处，点过去即落到讲它的那一节。 */
  const rows = [
    {
      key: 'lit',
      value: fmt(type?.totals?.lit_confirmed),
      unit: t('pages.about.hero.evidence.unitEntries'),
      label: t('pages.about.hero.evidence.litLabel'),
      href: '#about-evidence',
    },
    {
      key: 'tcmsp',
      value: fmt(sync?.tcmsp?.total_herbs),
      unit: t('pages.about.hero.evidence.unitHerbs'),
      label: t('pages.about.hero.evidence.tcmspLabel'),
      href: '#about-provenance',
    },
    {
      key: 'dfbp',
      value: fmt(sync?.dfbp?.total_peptides),
      unit: t('pages.about.hero.evidence.unitEntries'),
      label: t('pages.about.hero.evidence.dfbpLabel'),
      href: '#about-provenance',
    },
  ];

  return (
    <div className="hp-about-evidence">
      <ul>
        {rows.map((row) => (
          <li key={row.key}>
            <a href={row.href}>
              <span className="hp-about-evidence__label">{row.label}</span>
              <span className="hp-about-evidence__value">
                {/* 空态用破折号占位：字号与行盒不变 → 数据到达时高度不跳 */}
                {row.value ?? '—'}
                <span className="hp-about-evidence__unit">{row.unit}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
