/**
 * partners.ts — 合作伙伴与科研网络（/partners 的数据源）
 *
 * 来源：旧官网 about 页的 9 张伙伴标志，逐张目视核对后转录（见 errata.md）。
 *
 * 两条纪律：
 *   1. **只列机构名，不贴标志**。机构名是事实陈述；使用他人商标需书面授权，
 *      旧站从未提供任何授权文件。
 *   2. **不写合作形式**。旧站只有标志、没有任何说明（联合研究？委托检测？
 *      采购？），在业务确认前一律表述为「合作形式以双方签署文件为准」。
 */

export type PartnerGroup = 'academic' | 'park' | 'industry';

export interface Partner {
  id: string;
  /** 国际通用名称（英/德/日机构均用原名） */
  name: string;
  /** 中文名，仅中文页展示 */
  nameZh: string;
  /** ISO 国家码，用于标注所在地 */
  country: 'DE' | 'JP' | 'CN' | '—';
  group: PartnerGroup;
}

export const PARTNERS: Partner[] = [
  { id: 'tu-clausthal', name: 'TU Clausthal', nameZh: '克劳斯塔尔工业大学', country: 'DE', group: 'academic' },
  { id: 'tum', name: 'Technische Universität München', nameZh: '慕尼黑工业大学', country: 'DE', group: 'academic' },
  { id: 'jlu', name: 'Justus-Liebig-Universität Gießen', nameZh: '吉森大学', country: 'DE', group: 'academic' },
  { id: 'ehime', name: 'Ehime University', nameZh: '爱媛大学', country: 'JP', group: 'academic' },
  { id: 'ehime-hospital', name: 'Ehime University Hospital', nameZh: '爱媛大学医学部附属医院', country: 'JP', group: 'academic' },
  { id: 'cau', name: 'China Agricultural University', nameZh: '中国农业大学', country: 'CN', group: 'academic' },
  { id: 'park', name: 'Xiamen Hi-tech Innovation Center', nameZh: '厦门创新创业园', country: 'CN', group: 'park' },
  { id: 'matsutani', name: 'Matsutani Chemical Industry', nameZh: '松谷化学工業株式会社', country: 'JP', group: 'industry' },
  { id: 'rheinpharma', name: 'RHEINPHARMA', nameZh: 'RHEINPHARMA', country: '—', group: 'industry' },
];

export const PARTNER_GROUPS: PartnerGroup[] = ['academic', 'park', 'industry'];

export function partnersOf(group: PartnerGroup): Partner[] {
  return PARTNERS.filter((p) => p.group === group);
}
