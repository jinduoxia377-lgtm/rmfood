/**
 * EvidenceTierGauge — 证据档的等级刻度条
 *
 * 设计要点（为什么不是四个语义色圆点）：
 * 1) 四档是**有序等级**（临床已证实 > 有临床试验支持 > 临床证据有限 > 仅临床前研究），
 *    不是并列类别。用 success / warning / info 四色去区分，会被读成「通过 / 警告 / 提示」，
 *    而档位只描述研究证实程度，不构成可标功效结论——颜色越像结论，误读风险越大。
 * 2) 因此只用单一墨色：4 段刻度，填充段数 = 等级。等级由「段数 + 序号文字」双重表达，
 *    颜色只是辅助，灰度、色盲与强制颜色模式下仍然可读。
 * 3) 图形本身 aria-hidden，语义由调用方的可见文字承担，另用 sr-only 补「第 n 档，共 4 档」。
 */
import '@/styles/components/evidence-tier.css';
import { EVIDENCE_TIER_SEGMENTS, type EvidenceTierRank } from '@/pages/peptide-catalog/evidenceTier';

interface EvidenceTierGaugeProps {
  rank: EvidenceTierRank;
  /** sm：卡片标签内（10px 高）；md：刊头图例与数据说明表格（14px 高） */
  size?: 'sm' | 'md';
  /** 读屏补充文字，如「第 3 档，共 4 档」；不传则完全跳过无障碍树 */
  srLabel?: string;
}

export default function EvidenceTierGauge({ rank, size = 'sm', srLabel }: EvidenceTierGaugeProps) {
  return (
    <span
      className={`evidence-gauge evidence-gauge--${size} evidence-gauge--r${rank}`}
      aria-hidden={srLabel ? undefined : 'true'}
    >
      {srLabel ? <span className="sr-only">{srLabel}</span> : null}
      {EVIDENCE_TIER_SEGMENTS.map((segment) => (
        <span
          key={segment}
          className={`evidence-gauge__seg${segment <= rank ? ' evidence-gauge__seg--on' : ''}`}
          // 段序 1→4 从左到右递增，填满的段数即等级；装饰性图形不单独朗读
          aria-hidden="true"
        />
      ))}
    </span>
  );
}
