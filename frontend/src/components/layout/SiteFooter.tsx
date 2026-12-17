/**
 * SiteFooter — 全站统一页脚（单一组件，3 variant × tone）
 *
 * 单一数据源：品牌名/全称/slogan/描述走 app.config.ts（RHINE_BRAND_CONFIG / BRAND_CONFIG）；
 * ICP 备案号走 ICP_CONFIG.icp（修掉此前散落的硬编码/占位错值）；
 * 导航列走 constants/footerNav.ts（FOOTER_NAV）。
 * 全 i18n：所有可见 UI 文案 t()（config 提供的品牌名/全称/邮箱/地址除外）。
 *
 * variant:
 *   - marketing：完整多列。tone="dark" 深底含社交+认证带+免责（对齐 /landing）；
 *                tone="light"（默认）浅底简洁，无社交/认证带（对齐首页 HomeFooter）。
 *   - info：完整多列浅底，无社交/认证带（对齐公开信息页 PublicLayout，全 i18n）。
 *   - bare：窄条 contentinfo，单行左品牌+版本徽章 / 右版权+ICP（对齐 MainLayout，移动端精简）。
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Beaker,
  Mail,
  MapPin,
  Globe,
  Github,
  ShieldCheck,
  Award,
  FileCheck,
  UserCheck,
  type LucideIcon,
} from 'lucide-react';
import { BRAND_CONFIG, ICP_CONFIG } from '@/config';
import { envConfig } from '@/config/env';
import { FOOTER_NAV, FOOTER_NAV_COLUMNS, FOOTER_LEGAL } from '@/constants/footerNav';
import { localePath } from '@/i18n/localePath';
import { useCopyrightText } from '@/i18n/useCopyrightText';
import './site-footer.css';

export interface SiteFooterProps {
  /** marketing=完整多列；info=完整多列浅底（无社交/认证）；bare=窄条 */
  variant: 'marketing' | 'info' | 'bare';
  /** 仅 variant='marketing' 有效，默认 'light' */
  tone?: 'light' | 'dark';
}

/* ── 认证标识带（设计口径，非"已认证"承诺；内容全 i18n）── */
const CERT_SIGNALS: { icon: LucideIcon; nameKey: string; descKey: string }[] = [
  { icon: ShieldCheck, nameKey: 'common.footer.certifications.iso27001.name', descKey: 'common.footer.certifications.iso27001.desc' },
  { icon: Award, nameKey: 'common.footer.certifications.soc2.name', descKey: 'common.footer.certifications.soc2.desc' },
  { icon: FileCheck, nameKey: 'common.footer.certifications.class3.name', descKey: 'common.footer.certifications.class3.desc' },
  { icon: UserCheck, nameKey: 'common.footer.certifications.pipl.name', descKey: 'common.footer.certifications.pipl.desc' },
];

/* ── 社交图标 ──
   2026-12：移除「微信」项。它的 href 是 `"#"`，实测点击后 URL 变成
   /landing# 且 scrollY 不变（4137 → 4137）—— 一个什么都不做的链接。
   页脚里宁可少一个入口，也不要留一个假装能点的洞；
   真要放微信，应该是二维码浮层，而不是一个锚点到空。
   SOCIAL_LINKS 保留数组形态，等微信入口（公众号/二维码）确定后加回。 */
const SOCIAL_LINKS: { icon: LucideIcon; labelKey: string; href: string; external: boolean }[] = [
  { icon: Github, labelKey: 'common.footer.social.github', href: 'https://github.com/rmfood', external: true },
];

/* ── 联系列（邮箱/官网走锚点外链；地址为 i18n 文案）── */
const CONTACT_ITEMS: { icon: LucideIcon; text: string; href?: string }[] = [
  { icon: Mail, text: 'contact@rmfood.cn', href: 'mailto:contact@rmfood.cn' },
  { icon: Globe, text: 'rmfood.cn', href: 'https://rmfood.cn' },
];

/* ── 底部合规区（受众声明 + 免责声明，共享于 marketing/info）──
   2026-12 回滚：用户要求「本网站的内容仅供全球地区的医疗卫生专业人士参考。」
   以下全部恢复原样。此前我把它改成左对齐 + 34em 限宽，属于未经请求的改动，
   已逐字还原（居中 / max-w-3xl / mt-3 / pt-6）。
   ⚠️ 本区段不要再动。 */
function ComplianceNotice() {
  const { t } = useTranslation();
  return (
    <div className="max-w-6xl mx-auto px-6 lg:px-8 pt-6">
      <p className="sf-disclaimer text-center text-caption max-w-3xl mx-auto">
        {t('common.footer.audienceNotice')}
      </p>
      <p className="sf-disclaimer mt-3 text-center text-caption max-w-3xl mx-auto">
        {t('common.footer.disclaimer')}
      </p>
    </div>
  );
}

/* ── 版权行（共享：受众声明 + 免责 + © year 全称 + ICP + 经营备案）──
   2026-12 i18n 修复：公司全称原为 `RHINE_BRAND_CONFIG.fullName`（app.config.ts 里的
   中文字面量），页脚直接渲染。实测 /dashboard、/about、/login 在 en-US / de-DE 下整行
   仍是「© 2026 莱茵（厦门）分子生物科技有限公司」，而同一行里的平台名、ICP 前缀、
   备案说明都已正确本地化 —— 属单点漏接 i18n，不是语言体系不可用。
   现统一由 `@/i18n/useCopyrightText` 提供（与登录链路共用同一实现）。
   2026-12 回滚：分隔符 / sf-copy-row / sf-icp 全部撤掉，恢复 ml-2 原写法。 */
function CopyrightRow() {
  const { t } = useTranslation();
  const copyrightText = useCopyrightText();
  return (
    <div className="sf-bottom">
      <ComplianceNotice />
      <div className="max-w-6xl mx-auto px-6 lg:px-8 py-4">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2">
          <p className="text-caption">
            {copyrightText}
            <span className="sf-mono ml-2 whitespace-nowrap text-caption">
              {t('common.footer.copyright.icpLabel')} {ICP_CONFIG.icp}
            </span>
          </p>
          <span className="text-caption">{t('common.footer.copyright.businessLicense')}</span>
        </div>
      </div>
    </div>
  );
}

/* ── 品牌区（Beaker + 品牌名 + 品牌陈述 + 联系方式）──
   2026-12 重设计：联系方式并入品牌块。
   依据：原布局把「联系我们」独立成一栏，但只有 2 条内容，占 1/6 栅格
   （173px），实测桌面列高 281px 里 155px 是空白；移动端它与 5 条的
   「公司」列同排，右侧整块空洞。联系方式本质属于品牌区（谁 + 怎么联系）。

   ── 2026-12 二次修正：品牌陈述的「位置」问题 ──
   陈述文案 51 个字符（49 汉字 + 2 个全角逗号）。此前它在本块内，
   而本块占 `lg:col-span-3`（实测 276px），于是每行只排 **17 字**、折 3 行；
   @1024 更差：**13 字/行**。项目规范（type-scale.css 的 --measure-* 注释）
   要求中文正文 25–35 字、最佳 30–34 字。17 是下限的 68%。
   为什么不能在列内解决：版心 1200 / 12 栏 / gap 32 → 单栏 70.67px；
   4 栏 = 378.7px = **23.7 字，仍低于下限**；要 30 字需 ≥480px = 5.07 栏。
   也就是说，在 12 栏体系里，陈述要么低于下限，要么必须从导航三列手里抢栏
   （代价：导航列 −25%，德语 "Nutzungsbedingungen" 177px 在 @1024 会折行）。
   最终裁决：陈述不属于「栏内条目」，它是页脚的**题跋（colophon）** ——
   独占栅格之后的一整行，行宽交给 `--measure-body`（34em）。
   本列因此回到 3 栏，只承载字标 + 联系方式；导航三列宽度也全部还原。 */
function BrandBlock({ withSocial }: { withSocial: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="col-span-2 md:col-span-3 lg:col-span-3">
      <div className="flex items-center gap-2 mb-3">
        <div className="sf-icon w-7 h-7 rounded-[var(--radius-Apple-sm)] flex items-center justify-center shrink-0">
          <Beaker size={14} strokeWidth={2.2} />
        </div>
        <span className="sf-name font-bold text-sm tracking-tight">{BRAND_CONFIG.name}</span>
      </div>
      {/* 2026-12：品牌陈述已移出本列，改为栅格之后的通栏题跋（见 <Colophon>）。
          原因：51 字的陈述放在本列（3 栏 = 276px）里只有 17 字/行，
          而 @1024 更是 13 字/行；把它留在列内无论怎么加宽都受 12 栏算术约束
          （4 栏 = 378px = 23.7 字，仍低于中文下限 25 字）。 */}

      <ul className="sf-contact">
        {CONTACT_ITEMS.map(({ icon: Icon, text, href }, i) => (
          <li key={i} className="sf-contact-item">
            {href ? (
              <a href={href} className="sf-contact-link">
                <Icon size={14} className="sf-contact-icon shrink-0" aria-hidden="true" />
                <span>{text}</span>
              </a>
            ) : (
              <span className="sf-contact-link">
                <Icon size={14} className="sf-contact-icon shrink-0" aria-hidden="true" />
                <span>{text}</span>
              </span>
            )}
          </li>
        ))}
        <li className="sf-contact-item">
          <span className="sf-contact-link sf-contact-addr">
            <MapPin size={14} className="sf-contact-icon shrink-0" aria-hidden="true" />
            <span>{t('common.footer.contact.address')}</span>
          </span>
        </li>
      </ul>

      {withSocial && (
        <div className="flex items-center gap-3 mt-5">
          {SOCIAL_LINKS.map(({ icon: Icon, labelKey, href, external }) => (
            <a
              key={labelKey}
              href={href}
              {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              aria-label={t(labelKey)}
              className="sf-social-link flex items-center justify-center"
            >
              <Icon size={14} />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── 页脚题跋：品牌陈述 ──
   2026-12：从品牌列内搬出，独占栅格之后的一整行。
   为什么是「题跋」而不是「栏内条目」：51 字的连续陈述放在 3 栏（276px）
   里只有 17 字/行、@1024 只有 13 字/行；而 12 栏算术决定它在列内最多
   做到 4 栏 = 23.7 字（仍低于中文下限 25 字）。
   题跋形态是中文编辑传统里的收尾文字（卷末题识），与本站「素笺·釉色·界格」
   的方向一致：1px 界格分隔、左缘落在 A 轴（x=120，与陈述原位完全重合，
   不新增对齐轴）、行宽 34em = 544px = 34 字/行。 */
function Colophon() {
  const { t, i18n } = useTranslation();
  return (
    <div className="sf-colophon">
      <p className="sf-brand-desc">
        {/* 2026-12 审计：三语 common.ts 均有 footer.brandDescription 键，
            defaultValue 永不生效；且 RHINE_BRAND_CONFIG.description 是已分叉的过期中文文案
            （i18n 迁移源），保留构成陷阱 → 改纯 t()。
            2026-12 追加：该 config 字段的其余消费者（Login/Reset/Forgot 三页的 headline）
            也已迁 i18n（pages.auth.brand.headline），字段本身已从 app.config.ts 删除。 */}
        {t('common.footer.brandDescription')}
      </p>
      {/* 法务链接（隐私政策 / 服务条款）自「公司」列移入本带右端。
          本带在底部冻结区（「本网站的内容仅供…」）之上，未触碰该区。 */}
      <ul className="sf-legal-links">
        {FOOTER_LEGAL.map(link => (
          <li key={link.to}>
            <Link
              to={localePath(link.to, i18n.language)}
              className="sf-legal-link"
              {...(link.zhOnly ? { hrefLang: 'zh-CN' } : {})}
            >
              {t(link.labelKey)}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ── 三列导航（FOOTER_NAV 单一数据源，站内 Link）──
   栅格：桌面 12 栏，品牌 3 + 三列各 3 = 12，三列等宽。
   等宽而非按内容分配，是因为列宽不等会让三列的标题基线看起来像
   三种不同的层级；等宽 + 底部参差是页脚的常规形态。

   ⚠️ 标题用 h2 而非 h3（2026-12）：页脚在 <main> 之外，/api-docs 这类页
   最后一个正文标题是 h1，紧接页脚 h3 会跳级（h1→h3）；且 h3 会被读成
   「正文卡片标题的同级」，页脚导航反而没有自己的大纲层级。
   ⚠️ nav 用 aria-labelledby 指向标题，不用 aria-label（2026-12）：
   原来 nav 的 aria-label 与内部 h3 文案完全相同，读屏连报两遍
   「Platform 导航地标」+「Platform 三级标题」。 */
function NavColumns() {
  const { t, i18n } = useTranslation();
  return (
    <>
      {FOOTER_NAV_COLUMNS.map((col, idx) => {
        const isLast = idx === FOOTER_NAV_COLUMNS.length - 1;
        return (
          <nav
            key={col.key}
            /* 断点：<768 两栏（末列跨 2，避免右侧空洞）；
               768–1023 三栏等宽（此前只有 2 栏，第三列被挤到下一行且右侧 377px 全空）；
               ≥1024 十二栏。 */
            className={`${isLast ? 'col-span-2 md:col-span-1' : 'col-span-1'} lg:col-span-3`}
            aria-labelledby={`sf-nav-title-${col.key}`}
          >
            <h2 id={`sf-nav-title-${col.key}`} className="sf-heading mb-2 text-overline">
              {t(col.titleKey)}
            </h2>
            <ul className="sf-list">
              {FOOTER_NAV[col.key].map(link => (
                <li key={link.to}>
                  {/* localePath：/platform 这类有语言变体的营销页补上 /en /de 前缀，
                      /docs /about 这类无变体的原样返回（避免 404）。
                      zhOnly 的 7 条目标页正文硬编码中文，输出 hreflang 告知辅助技术。 */}
                  <Link
                    to={localePath(link.to, i18n.language)}
                    className="sf-link text-body"
                    {...(link.zhOnly ? { hrefLang: 'zh-CN' } : {})}
                  >
                    {t(link.labelKey)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        );
      })}
    </>
  );
}

/* ── 认证标识带 + 免责声明（仅 dark）── */
function CertificationBand() {
  const { t } = useTranslation();
  return (
    <div className="border-t" style={{ borderTopColor: 'var(--sf-border)' }}>
      <div className="max-w-6xl mx-auto px-6 lg:px-8 py-5">
        {/* 2026-12 审计：原 Tailwind `flex items-center justify-center gap-8 flex-wrap`
            在部分宽段把 4 条等宽 item 折成 3+1 不对称 → 改 .sf-cert-band 对称栅格
            （auto-fit minmax(480px,1fr)：768/1024 → 4×1；≥1280（max-w-6xl 封顶 1088）→ 2×2；
            3 列需 1504px > 1088 恒不出现），规则与 gap 取值推导见 site-footer.css 末尾。 */}
        <div className="sf-cert-band">
          {CERT_SIGNALS.map(({ icon: Icon, nameKey, descKey }) => (
            <div key={nameKey} className="sf-cert-item flex items-center gap-2 px-3 py-2 rounded-[var(--radius-Apple-sm)]">
              <div className="sf-cert-icon w-8 h-8 rounded-[var(--radius-Apple-sm)] flex items-center justify-center shrink-0">
                <Icon size={14} />
              </div>
              <div>
                <div className="text-body-sm font-medium sf-name">{t(nameKey)}</div>
                <div className="text-caption sf-disclaimer">{t(descKey)}</div>
              </div>
            </div>
          ))}
        </div>
        <p className="sf-disclaimer mt-4 text-center text-caption max-w-3xl mx-auto">
          {t('common.footer.certifications.disclaimer')}
        </p>
      </div>
    </div>
  );
}

export default function SiteFooter({ variant, tone = 'light' }: SiteFooterProps) {
  const { t } = useTranslation();
  /* 必须在任何 early return 之前调用：bare 分支也要用，hooks 顺序保持一致 */
  const copyrightText = useCopyrightText();

  /* ── bare：窄条 contentinfo（对齐 MainLayout，移动端精简）──
     2026-12：原 className 为 `hidden md:flex`，<768px 整条页脚不渲染 ——
     实测 767/390/360 三档 footerVisible=false，手机端登录后页面上没有任何
     ICP 备案号与合规声明（备案号全站只有本组件与 LoginPage 渲染），属合规风险。
     现改为全档 `flex`，<768px 由 site-footer.css 的媒体查询切为纵向堆叠。
     2026-12 移动端审计：删除内联 fontSize —— 原 `var(--text-caption, 12px)` 是 legacy 12px，
     跌出项目九档阶梯。现统一由 site-footer.css 的 `.sf-root--bare` 消费九档 --fs-caption
     （桌面 12.8 / 移动 13px 地板，type-scale.css:40/92-96）+ --lh-caption；
     行盒 12.8×1.5=19.2px 与旧 12×1.6 等值，≥768 高度与布局不变。
     让位量（仅 <1024 时 64px+safe-area）仍在该 CSS 规则内，未动。
     <768 三行形态（身份行/ICP 行/版权行）与墨色归位见 site-footer.css 的
     `.sf-bare-brand` / `.sf-bare-copy` 规则。 */
  if (variant === 'bare') {
    return (
      <footer
        role="contentinfo"
        aria-label={t('common.footer.ariaLabelBare')}
        className="sf-root sf-root--bare shrink-0 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2"
      >
        {/* 2026-12 合规修复：bare 变体此前在 :329 提前 return，只渲染品牌/版本/ICP/©，
            完全不渲染 ComplianceNotice。而 MainLayout 用的正是 bare，导致 /databases、
            /formulas/cases、/ai 等**含功效内容的页面没有任何页脚合规声明**。
            本组件上方注释原写「全 variant 一致」，与实现不符，现补上。
            ⚠️ 冻结区纪律：直接复用 <ComplianceNotice />，不另写样式、不改文案，
            受众声明与免责声明两个字符串一字未动（仅出现在更多页面）。
            容器 w-full 只为在 flex-wrap 下独占一行；.sf-secondary 仍是 footer 的
            直接子元素，<768 的纵向堆叠规则（site-footer.css .sf-root--bare > .sf-secondary）
            依赖这一层关系，不可再包一层 div。 */}
        <div className="w-full">
          <ComplianceNotice />
        </div>
        {/* 2026-12 审计：bare 变体无导航列/链接，原共用键 common.footer.ariaLabel（「页脚 — 品牌信息与导航」）
            承诺「导航」失实，且读屏会按 contentinfo 地标 + 「页脚」前缀双重播报 → 拆出 ariaLabelBare
            （三语已落盘：品牌与版权信息 / Brand and copyright information / Marken- und Rechthinweise）。
            三语一致性由 i18n/__tests__/footerKeyRegistration.test.ts 断言兜底。 */}
        <span className="inline-flex flex-wrap items-center gap-x-2 sf-secondary">
          <span className="sf-bare-brand">{BRAND_CONFIG.name} · {t('nav.platformName')}</span>
          {/* 2026-12 审计：删除 title={t('common.info')} —— tooltip 渲染「提示/Information」对版本号零信息量；
              非可聚焦 span 上的 title 对键盘用户不可达；版本字符串本身已可读。
              common.info 因此已零消费者，作为通用状态词保留（可能被后续状态映射复用），未删。 */}
          <span className="sf-version rounded px-1.5 py-px font-medium leading-none tracking-wide">
            v{envConfig.app.version}
          </span>
          <span className="sf-mono">{ICP_CONFIG.icp}</span>
        </span>
        <span className="sf-bare-copy">{copyrightText}</span>
      </footer>
    );
  }

  /* ── marketing / info：完整多列 ── */
  const isDark = variant === 'marketing' && tone === 'dark';
  const withSocial = variant === 'marketing' && tone === 'dark';

  return (
    <footer
      role="contentinfo"
      aria-label={t('common.footer.ariaLabel')}
      className={`sf-root${isDark ? ' sf-root--dark' : ''}`}
    >
      {/* 主内容区：品牌（含联系方式）+ 3 导航列 = 4 个块 */}
      <div className="max-w-6xl mx-auto px-6 lg:px-8 py-12">
        {/* 2026-12 重设计：6 栏 → 12 栏。
            原 6 栏分配是「品牌 2 + 平台 1 + 资源 1 + 公司 1 + 联系 1」，
            其中联系列只有 2 条内容却独占 173px，桌面实测列高 281px 里
            155px 是空白；移动端它与 5 条的「公司」列同排，右侧整块空洞。
            现在联系方式并入品牌块，栅格改为 12 栏：品牌 3 + 三列各 3 = 12，
            三列等宽（等宽是刻意的：列宽不等会让三列的标题基线看起来像
            三种层级），底部参差是页脚的常规形态。
            品牌陈述已移出栅格，见下方 <Colophon>。
            断点仍是 lg(1024)：768–1023 下 12 栏会把每栏压到 ~70px，
            "contact@rmfood.cn"(143px) 撑破列宽导致全站横向滚动
            （该缺陷在 6 栏时代实测过：768 视口 scrollWidth 815）。 */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-12 gap-x-8 gap-y-8 lg:gap-y-10">
          <BrandBlock withSocial={withSocial} />
          <NavColumns />
        </div>

        <Colophon />
      </div>

      {/* 认证标识带（仅 marketing dark） */}
      {isDark && <CertificationBand />}

      {/* 受众声明 + 免责声明 + 版权行。
          ⚠️ 原文写「ComplianceNotice 统一渲染，全 variant 一致」——那是错的：
          bare 变体在本函数开头就 return 了，根本走不到这里。2026-12 起 bare 分支
          单独渲染 <ComplianceNotice />，版权行仍用它的紧凑写法。
          因此「一致」只指**文案内容**一致，不是同一段 DOM。 */}
      <CopyrightRow />
    </footer>
  );
}
