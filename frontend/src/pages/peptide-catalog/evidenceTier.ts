/**
 * 证据档的等级刻度。
 *
 * 四档（临床已证实 / 有临床试验支持 / 临床证据有限 / 仅临床前研究）是**有序等级**，
 * 不是四个并列类别。此前界面用 success / warning / info / neutral 四个语义色区分，
 * 读起来像「通过 / 警告 / 提示」，容易被误当成可标功效的强弱结论，也不利于扫读排序。
 *
 * 这里改成单一刻度：4 档位 = 4 段刻度条，填充段数 = 等级，色相统一走品牌墨绿。
 * 颜色只作辅助，等级本身由「段数 + 序号 + 文字」三重冗余表达，
 * 因此在色盲、灰度打印与强制颜色模式下仍然可读。
 */

export type EvidenceTierRank = 1 | 2 | 3 | 4;

/** 最高等级是 4（临床已证实），最低是 1（仅临床前研究）。 */
export const EVIDENCE_TIER_MAX: EvidenceTierRank = 4;

/**
 * 数据里的 catalogTagTone 是既有契约字段（多肽与中药材共用），不改数据；
 * 只在多肽页把 tone 映射成刻度。tone 与档位的对应关系来自数据集本身：
 * info=临床已证实、success=有临床试验支持、warning=临床证据有限、neutral=仅临床前研究。
 */
const TONE_TO_RANK: Record<string, EvidenceTierRank> = {
  info: 4,
  success: 3,
  warning: 2,
  neutral: 1,
};

/** 未知 tone 返回 null：宁可只显示文字，也不猜一个等级出来。 */
export function evidenceTierRank(tone: string | undefined): EvidenceTierRank | null {
  if (!tone) return null;
  return TONE_TO_RANK[tone] ?? null;
}

/** 刻度条的段位序列，渲染时直接遍历。 */
export const EVIDENCE_TIER_SEGMENTS: readonly EvidenceTierRank[] = [1, 2, 3, 4];
