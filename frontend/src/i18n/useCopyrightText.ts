/**
 * 版权行文案 — 全站唯一实现
 *
 * 背景（2026-12 实测）：
 * 公司法定全称此前散落在 `app.config.ts` 的中文字面量里
 * （`BRAND_CONFIG.copyright` / `RHINE_BRAND_CONFIG.copyright` / `RHINE_BRAND_CONFIG.fullName`），
 * 被 `SiteFooter` 与登录 / 找回密码 / 重置密码三个页面**直接渲染**。
 * 结果：en-US / de-DE 下页脚整行回退成
 * 「© 2026 莱茵（厦门）分子生物科技有限公司」，而同一行的平台名、
 * ICP 前缀、备案说明都已正确本地化 —— 属单点漏接 i18n，不是语言体系不可用。
 *
 * 现统一由 `common.footer.copyright.{line,lineWithRights,companyFullName,allRightsReserved}`
 * 渲染。**新增调用方请复用本文件的 hook，不要再自行拼接**，
 * 否则又会分叉出第二个硬编码来源。
 */
import { useTranslation } from 'react-i18next';

/**
 * `© {year} {company}`
 *
 * 站点页脚使用。历史上页脚不显示「保留所有权利」，故与 lineWithRights 分开，
 * 让本次 i18n 修复不改变中文页脚的既有文案。
 */
export function useCopyrightText(): string {
  const { t } = useTranslation();
  return t('common.footer.copyright.line', {
    year: new Date().getFullYear(),
    company: t('common.footer.copyright.companyFullName'),
  });
}

/**
 * `© {year} {company} {reserved}`
 *
 * 登录 / 找回密码 / 重置密码页左栏品牌面板使用。
 * 同时让 `allRightsReserved` 这个三语齐备、此前零引用的键真正生效。
 */
export function useCopyrightTextWithRights(): string {
  const { t } = useTranslation();
  return t('common.footer.copyright.lineWithRights', {
    year: new Date().getFullYear(),
    company: t('common.footer.copyright.companyFullName'),
    reserved: t('common.footer.copyright.allRightsReserved'),
  });
}
