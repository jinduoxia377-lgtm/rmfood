/**
 * AuthBrandPanel — 登录 / 找回密码 / 重置密码页共用的左侧品牌叙事区（≥1024px）
 *
 * Logo + 主张（tagline + headline）+ 三大支柱（基因组学 / 蛋白质组学 / 人工智能）。
 *
 * ── 2026-12 抽取动机 ──
 * 此前三个页面各自复制了一份近乎逐字相同的 BrandPanel，差异只有两处：
 * ① 登录页版权行后追加 ICP 备案号（withIcp）；② 注释措辞。
 * 三份副本的直接代价是「i18n 只修了一份」：版权行迁 i18n 时三页都改了，
 * 但 tagline / headline / pillars 仍是 RHINE_BRAND_CONFIG 的中文字面量，
 * en-US / de-DE 下整块面板仍是中文（ForgotPassword / ResetPassword 的注释里
 * 甚至写着「本页品牌面板其余文案仍为中文，属独立任务」）。
 * 抽取为单一组件后，文案全部走 t('pages.auth.brand.*')，三语在
 * src/i18n/{zh-CN,en-US,de-DE}/pages/auth.ts 一处维护。
 *
 * ── 样式 ──
 * `.rhine-brand-panel` / `.rhine-pillar*` 等类由各页面的 CSS 提供
 * （LoginPage.css / ForgotPasswordPage.css / ResetPasswordPage.css 各含 14–15 条
 * 同名规则），本组件不自带样式表 —— 页面 import 自己的 CSS 即可继续生效。
 *
 * ── 图标 ──
 * 图标属于「设计表达」而非文案，留在组件内按 pillar key 固定映射；
 * 不随语言变化（换语言时支柱的图形身份应当稳定）。
 */
import { useTranslation } from 'react-i18next'
import { Dna, BoxSelect, BrainCircuit, Shield, type LucideIcon } from 'lucide-react'
import { RHINE_BRAND_CONFIG, ICP_CONFIG } from '@/config'
import { BrandLogo } from '@/components/brand/BrandLogo'
import { useCopyrightTextWithRights } from '@/i18n/useCopyrightText'

/** pillar key → 图标（key 与 i18n pages.auth.brand.pillars.<key> 一一对应） */
const PILLAR_ICON_MAP: Record<string, LucideIcon> = {
  Dna,
  BoxSelect,
  BrainCircuit,
  Shield,
}

/**
 * 三支柱的稳定顺序与图标。
 * 用常量数组而非读 config：文案已迁 i18n，config 的 pillars 只剩图标语义，
 * 顺序写死可避免「某语言漏一条导致图标与文案错配」。
 */
const PILLARS: { key: 'genomics' | 'proteomics' | 'ai'; icon: keyof typeof PILLAR_ICON_MAP }[] = [
  { key: 'genomics', icon: 'Dna' },
  { key: 'proteomics', icon: 'BoxSelect' },
  { key: 'ai', icon: 'BrainCircuit' },
]

export interface AuthBrandPanelProps {
  /**
   * 版权行后是否追加 ICP 备案号。
   * 登录页（唯一带备案号的认证入口）为 true；找回 / 重置密码页为 false
   * —— 与抽取前各页的实际行为一致，不在此处扩大合规声明的覆盖面。
   */
  withIcp?: boolean
}

export function AuthBrandPanel({ withIcp = false }: AuthBrandPanelProps) {
  const { t } = useTranslation()
  /* 版权行：common.footer.copyright.lineWithRights，与站点页脚共用同一实现
     （见 @/i18n/useCopyrightText 的注释：三处调用方不要各自拼接）。 */
  const copyrightText = useCopyrightTextWithRights()

  return (
    <aside className="rhine-brand-panel" aria-label={t('pages.auth.brand.ariaLabel')}>
      {/* 背景纹理层 — 点阵网格 + 径向光晕，与 Dashboard bg-grid 同规格 */}
      <div className="rhine-brand-panel-bg" aria-hidden="true" />

      <div className="rhine-brand-panel-inner">
        {/* ── 品牌标识 ──（品牌名/英文名属品牌常量，不走 i18n）
            2026-12：占位 Shield 图标 → 真实标识图形（BrandLogo mark 变体）。
            深底面板用 tone="dark"：白底镂空图形 + 白色前景，避免蓝底在
            深靛蓝渐变上对比度不足。alt 留空 —— 右侧中文名已在同一行，
            重复朗读品牌名对读屏用户是噪音。 */}
        <div className="rhine-brand-id">
          <div className="rhine-brand-logo">
            <BrandLogo variant="mark" height={40} tone="dark" alt="" />
            <div className="rhine-brand-logo-text">
              <span className="rhine-brand-name">{RHINE_BRAND_CONFIG.name}</span>
              <span className="rhine-brand-name-en">{RHINE_BRAND_CONFIG.nameEn}</span>
            </div>
          </div>
        </div>

        {/* ── 主张 ── */}
        <div className="rhine-brand-claim">
          <p className="rhine-brand-tagline">{t('pages.auth.brand.tagline')}</p>
          <h1 className="rhine-brand-headline">{t('pages.auth.brand.headline')}</h1>
        </div>

        {/* ── 三大支柱 ── */}
        <ul className="rhine-brand-pillars">
          {PILLARS.map(({ key, icon }, i) => {
            const Icon = PILLAR_ICON_MAP[icon] ?? Shield
            return (
              <li
                key={key}
                className="rhine-pillar"
                style={{ '--pillar-delay': `${i * 90}ms` } as React.CSSProperties}
              >
                <span className="rhine-pillar-icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <span className="rhine-pillar-body">
                  <span className="rhine-pillar-title">
                    {t(`pages.auth.brand.pillars.${key}.title`)}
                    <span className="rhine-pillar-subtitle">
                      {t(`pages.auth.brand.pillars.${key}.subtitle`)}
                    </span>
                  </span>
                  <span className="rhine-pillar-desc">
                    {t(`pages.auth.brand.pillars.${key}.description`)}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>

        {/* ── 底部版权（登录页备案号紧跟版权文案之后，单一数据源 ICP_CONFIG）── */}
        <p className="rhine-brand-copyright">
          {copyrightText}
          {withIcp && <span className="rhine-footer-icp">{ICP_CONFIG.icp}</span>}
        </p>
      </div>
    </aside>
  )
}

export default AuthBrandPanel
