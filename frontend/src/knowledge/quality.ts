/**
 * quality.ts — 生产资质与质量体系（/quality 的数据源）
 *
 * 全部条目来自旧官网页面的**原文**，这里只做两件事：
 *   1. 补上「现行版本」——旧站列的多是已废止版本（ISO 22000:2005、ISO 9001:2008、
 *      OHSAS 18001），直接沿用等于对外宣称失效证书；
 *   2. 给每条标一个 status，页面按状态渲染不同措辞，不把「注册」「会员」「通用标识」
 *      混进「认证」里。
 *
 * 纪律：不编造证书编号、发证机构与有效期——旧站一个都没有提供。
 */

/** 资质条目的可信状态 */
export type StandardStatus =
  /** 旧站列的是已废止版本，必须换证后才能写 */
  | 'renewal'
  /** 旧站只给了名称，没有证书编号/发证机构/范围，需业务核实 */
  | 'verify'
  /** 根本不是「认证」：监管注册、协会会员或通用体系标识 */
  | 'not-certification';

export interface StandardRow {
  id: string;
  /** 标准或体系名（多为语言中立，不翻译） */
  name: string;
  /** 旧站原表述（照抄，便于业务核对） */
  legacy: string;
  /** 现行版本；无版本概念时为空串 */
  current: string;
  status: StandardStatus;
}

export const STANDARDS: StandardRow[] = [
  { id: 'haccp', name: 'HACCP', legacy: 'Certified HACCP', current: '', status: 'verify' },
  { id: 'brcgs', name: 'BRCGS Food Safety', legacy: 'BRC FOOD', current: 'Issue 9', status: 'renewal' },
  { id: 'fssc', name: 'FSSC 22000', legacy: 'FSSC 22000', current: 'Version 6', status: 'renewal' },
  { id: 'iso22000', name: 'ISO 22000', legacy: 'ISO 22000:2005', current: 'ISO 22000:2018', status: 'renewal' },
  { id: 'iso9001', name: 'ISO 9001', legacy: 'ISO 9001:2008', current: 'ISO 9001:2015', status: 'renewal' },
  { id: 'iso45001', name: 'ISO 45001', legacy: 'OHSAS 18001', current: 'ISO 45001:2018', status: 'renewal' },
  { id: 'gmp', name: 'GMP', legacy: 'EU-GMP certified factory', current: '', status: 'verify' },
  { id: 'halal', name: 'HALAL', legacy: 'HALAL', current: '', status: 'verify' },
  { id: 'gme', name: 'GME', legacy: 'GME member', current: '', status: 'not-certification' },
  { id: 'fda', name: 'FDA', legacy: 'FDA certified', current: '', status: 'not-certification' },
];

/**
 * 工厂实景：只用目视核对过的两张。
 * 目录里另有一张 pricing-01-factory.jpg，是通用楼宇图（非本公司厂房），已排除。
 */
export const FACILITY_PHOTOS = [
  {
    src: '/legacy/rhein-molekul/facility/about-07-lab.jpg',
    width: 2048,
    height: 1152,
    key: 'lab',
  },
  {
    src: '/legacy/rhein-molekul/facility/about-08-debugging-room.jpg',
    width: 2048,
    height: 1152,
    key: 'workshop',
  },
] as const;

/** 交付文件：旧站一律「按项目提供」，没有公开样本 */
export const DOCUMENTS = ['coa', 'tds', 'thirdParty'] as const;
export type DocumentKey = (typeof DOCUMENTS)[number];
