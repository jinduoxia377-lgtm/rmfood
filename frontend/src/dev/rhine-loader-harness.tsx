import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@/index.css'
import { RhineLoader } from '@/components/ui/RhineLoader'

type Lang = 'zh' | 'de' | 'en'
type SizeKey = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

const LANGS: Array<{ id: Lang; label: string }> = [
  { id: 'zh', label: '中文' },
  { id: 'de', label: 'Deutsch' },
  { id: 'en', label: 'English' },
]

interface SizeItem {
  key: SizeKey
  label: string
  text: string
}

interface Copy {
  htmlLang: string
  title: string
  subtitle: string
  heroBadge: string
  heroEyebrow: string
  heroText: string
  heroHeadline: string
  heroNote: string
  richBadge: string
  standardTitle: string
  standardNote: string
  standardLoading: string
  standardWithEyebrow: string
  sizesTitle: string
  sizesNote: string
  sizeItems: SizeItem[]
  phasesTitle: string
  phasesNote: string
  phaseLabel: string
  colorsTitle: string
  colorsNote: string
  formulaText: string
  graphText: string
  verifyText: string
  saveText: string
  language: string
  footer: string
}

const COPY: Record<Lang, Copy> = {
  zh: {
    htmlLang: 'zh-CN',
    title: '莱茵环形加载',
    subtitle:
      'Material 3 环形进度基线 · 72% 最大圆弧 + 28%「莱茵缺口」· 蓝 → 红 → 黄 → 绿四色矿物序列',
    heroBadge: '标准加载态',
    heroEyebrow: 'RHINE MOLECULAR',
    heroText: '加载中…',
    heroHeadline: '四色矿物环，带仪器刻度',
    heroNote:
      '≥40px 自动启用 12 格刻度、反向点状轨道与青瓷辉光；16–32px 保持干净，不增加噪声。',
    richBadge: 'RICH DETAIL · ≥40px',
    standardTitle: '标准加载态',
    standardNote: '同一组件在 48px 下展示纯文字、眉标与按钮内联三种层级。',
    standardLoading: '加载中…',
    standardWithEyebrow: '正在同步配方库…',
    sizesTitle: '尺寸梯度 / 光学线宽补偿',
    sizesNote: '16 / 20 / 24 / 32 / 48px；描边随尺寸做光学补偿。',
    sizeItems: [
      { key: 'xs', label: 'xs · 16', text: '按钮内联' },
      { key: 'sm', label: 'sm · 20', text: '紧凑列表' },
      { key: 'md', label: 'md · 24', text: '默认' },
      { key: 'lg', label: 'lg · 32', text: '页面状态' },
      { key: 'xl', label: 'xl · 48', text: '全屏 / 空态' },
    ],
    phasesTitle: '四色相位 / 每 375ms 采样',
    phasesNote: '蓝 → 红 → 黄 → 绿，6s 一轮；每个色相停留 1.2s，交叉 300ms。',
    phaseLabel: '相位',
    colorsTitle: '色彩语义 / 品牌锚点与按钮内联',
    colorsNote: '四色在亮/暗底均 ≥3:1；按钮内联使用 currentColor 单色。',
    formulaText: '正在生成配方…',
    graphText: '正在检索知识图谱…',
    verifyText: '正在校验…',
    saveText: '正在保存…',
    language: '语言',
    footer: 'RhineLoader · Material 3 基线 · 中文 / Deutsch / English',
  },
  de: {
    htmlLang: 'de',
    title: 'Ringförmiger Ladeindikator',
    subtitle:
      'Material-3-Basis · max. 72 % Bogen + 28 % Rhein-Lücke · Blau → Rot → Gelb → Grün',
    heroBadge: 'Standard-Ladezustand',
    heroEyebrow: 'RHINE MOLECULAR',
    heroText: 'Wird geladen…',
    heroHeadline: 'Vierfarbiger Mineralring mit Instrumentenskala',
    heroNote:
      'Ab 40 px: 12 Skalenstriche, gegenläufige Punktbahn und Seladon-Glow. 16–32 px bleiben bewusst ruhig.',
    richBadge: 'RICH DETAIL · ab 40 px',
    standardTitle: 'Standard-Ladezustand',
    standardNote: 'Derselbe Baustein bei 48 px: reiner Text, Eyebrow und Inline-Schaltfläche.',
    standardLoading: 'Wird geladen…',
    standardWithEyebrow: 'Rezeptbibliothek wird synchronisiert…',
    sizesTitle: 'Größenstufen / optische Strichstärke',
    sizesNote: '16 / 20 / 24 / 32 / 48 px; die Strichstärke wird optisch kompensiert.',
    sizeItems: [
      { key: 'xs', label: 'xs · 16', text: 'Inline-Schaltfläche' },
      { key: 'sm', label: 'sm · 20', text: 'Kompakte Liste' },
      { key: 'md', label: 'md · 24', text: 'Standard' },
      { key: 'lg', label: 'lg · 32', text: 'Seitenstatus' },
      { key: 'xl', label: 'xl · 48', text: 'Vollbild / Leerzustand' },
    ],
    phasesTitle: 'Vierfarb-Phasen / Abtastung alle 375 ms',
    phasesNote: 'Blau → Rot → Gelb → Grün, 6 s pro Zyklus; 1,2 s Halten, 300 ms Überblenden.',
    phaseLabel: 'Phase',
    colorsTitle: 'Farbsemantik / Markenanker & Inline-Button',
    colorsNote:
      'Alle vier Farben erreichen ≥3:1 auf hell und dunkel; Inline-Buttons nutzen currentColor.',
    formulaText: 'Rezept wird generiert…',
    graphText: 'Wissensgraph wird durchsucht…',
    verifyText: 'Wird geprüft…',
    saveText: 'Wird gespeichert…',
    language: 'Sprache',
    footer: 'RhineLoader · Material-3-Basis · 中文 / Deutsch / English',
  },
  en: {
    htmlLang: 'en',
    title: 'Rhine ring loader',
    subtitle:
      'Material 3 baseline · 72% max arc + 28% Rhine gap · blue → red → yellow → green',
    heroBadge: 'Standard loading',
    heroEyebrow: 'RHINE MOLECULAR',
    heroText: 'Loading…',
    heroHeadline: 'Four-color mineral ring with an instrument dial',
    heroNote:
      'At ≥40 px: 12 dial ticks, a counter-rotating dotted orbit and a celadon glow. 16–32 px stay deliberately clean.',
    richBadge: 'RICH DETAIL · ≥40 px',
    standardTitle: 'Standard loading',
    standardNote: 'The same primitive at 48 px: plain caption, eyebrow, and inline button.',
    standardLoading: 'Loading…',
    standardWithEyebrow: 'Syncing recipe library…',
    sizesTitle: 'Size scale / optical stroke',
    sizesNote: '16 / 20 / 24 / 32 / 48 px; stroke weight is optically compensated.',
    sizeItems: [
      { key: 'xs', label: 'xs · 16', text: 'Inline button' },
      { key: 'sm', label: 'sm · 20', text: 'Compact list' },
      { key: 'md', label: 'md · 24', text: 'Default' },
      { key: 'lg', label: 'lg · 32', text: 'Page state' },
      { key: 'xl', label: 'xl · 48', text: 'Fullscreen / empty' },
    ],
    phasesTitle: 'Four-color phases / 375 ms sampling',
    phasesNote: 'Blue → red → yellow → green, 6 s per cycle; 1.2 s hold, 300 ms crossfade.',
    phaseLabel: 'Phase',
    colorsTitle: 'Color semantics / brand anchor & inline button',
    colorsNote:
      'All four colors reach ≥3:1 on light and dark; inline buttons use currentColor.',
    formulaText: 'Generating formula…',
    graphText: 'Searching knowledge graph…',
    verifyText: 'Verifying…',
    saveText: 'Saving…',
    language: 'Language',
    footer: 'RhineLoader · Material 3 baseline · 中文 / Deutsch / English',
  },
}

const params = new URLSearchParams(window.location.search)
const theme = params.get('theme') === 'dark' ? 'dark' : 'light'
document.documentElement.classList.toggle('dark', theme === 'dark')
document.documentElement.classList.toggle('paused', params.get('paused') === '1')

function isLang(value: string | null): value is Lang {
  return value === 'zh' || value === 'de' || value === 'en'
}

const langParam = params.get('lang')
const initialLang: Lang = isLang(langParam) ? langParam : 'zh'

// eslint-disable-next-line react-refresh/only-export-components -- dev harness entry, no HMR boundary needed
function Gallery() {
  const [lang, setLang] = useState<Lang>(initialLang)
  const c = COPY[lang]

  useEffect(() => {
    document.documentElement.lang = c.htmlLang
    document.title = `${c.title} · RhineLoader`

    const url = new URL(window.location.href)
    url.searchParams.set('lang', lang)
    window.history.replaceState(null, '', url)
  }, [c.htmlLang, c.title, lang])

  return (
    <main
      className="min-h-screen px-5 py-10 sm:px-8 lg:px-12"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      <div className="mx-auto max-w-6xl">
        <header
          className="mb-8 flex flex-col gap-6 border-b pb-8 sm:flex-row sm:items-end sm:justify-between"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <p
              className="text-[10px] font-semibold uppercase"
              style={{ letterSpacing: '0.22em', color: 'var(--color-primary-700)' }}
            >
              RHINE MOLECULAR · LOADING SYSTEM
            </p>
            <h1
              className="mt-3 text-4xl font-semibold"
              style={{ letterSpacing: '-0.025em' }}
            >
              {c.title}{' '}
              <span style={{ color: 'var(--text-muted)' }}>RhineLoader</span>
            </h1>
            <p
              className="mt-3 max-w-2xl text-sm leading-6"
              style={{ color: 'var(--text-muted)' }}
            >
              {c.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span
              className="text-[10px] font-medium uppercase"
              style={{ letterSpacing: '0.16em', color: 'var(--text-muted)' }}
            >
              {c.language}
            </span>
            <div
              role="group"
              aria-label={c.language}
              className="flex rounded-full border p-1"
              style={{
                borderColor: 'var(--border-color)',
                backgroundColor: 'var(--bg-secondary)',
              }}
            >
              {LANGS.map((item) => {
                const active = item.id === lang
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLang(item.id)}
                    className="rounded-full px-3 py-1.5 text-xs font-medium transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--color-primary-surface)' : 'transparent',
                      color: active ? '#fff' : 'var(--text-secondary)',
                    }}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
          </div>
        </header>

        <section className="mb-6 grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <div
            className="relative overflow-hidden rounded-2xl border p-8 sm:p-10"
            style={{
              backgroundColor: 'var(--card-bg-solid)',
              borderColor: 'var(--border-subtle)',
              backgroundImage:
                'linear-gradient(var(--grid-color-light) 1px, transparent 1px), linear-gradient(90deg, var(--grid-color-light) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }}
          >
            <span
              className="absolute right-6 top-5 text-[10px] font-medium"
              style={{ letterSpacing: '0.18em', color: 'var(--text-muted)' }}
            >
              01 / 04
            </span>

            <div
              className="flex items-center gap-2 text-[10px] font-semibold uppercase"
              style={{ letterSpacing: '0.18em', color: 'var(--color-primary-700)' }}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-primary-600)]" />
              {c.heroBadge}
            </div>

            <div className="mt-8 flex flex-col gap-8 sm:flex-row sm:items-center sm:justify-between">
              <RhineLoader
                size={96}
                eyebrow={c.heroEyebrow}
                text={c.heroText}
                label={c.heroText}
              />

              <div className="max-w-xs">
                <h2 className="text-lg font-semibold" style={{ letterSpacing: '-0.01em' }}>
                  {c.heroHeadline}
                </h2>
                <p
                  className="mt-2 text-sm leading-6"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {c.heroNote}
                </p>
                <span
                  className="mt-4 inline-flex rounded-full border px-2.5 py-1 text-[9px] font-semibold uppercase"
                  style={{
                    letterSpacing: '0.16em',
                    color: 'var(--color-primary-700)',
                    borderColor: 'var(--color-primary-200)',
                    backgroundColor: 'var(--color-primary-50)',
                  }}
                >
                  {c.richBadge}
                </span>
              </div>
            </div>
          </div>

          <div
            className="relative rounded-2xl border p-8"
            style={{
              backgroundColor: 'var(--card-bg-solid)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <span
              className="absolute right-6 top-5 text-[10px] font-medium"
              style={{ letterSpacing: '0.18em', color: 'var(--text-muted)' }}
            >
              02 / 04
            </span>
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>
              {c.standardTitle}
            </h2>
            <p className="mt-2 text-xs leading-5" style={{ color: 'var(--text-muted)' }}>
              {c.standardNote}
            </p>

            <div className="mt-7 flex flex-wrap items-end gap-x-10 gap-y-8">
              <RhineLoader size="xl" text={c.standardLoading} label={c.standardLoading} />
              <RhineLoader
                size="xl"
                eyebrow={c.heroEyebrow}
                text={c.standardWithEyebrow}
                label={c.standardWithEyebrow}
              />
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium text-white"
                style={{ backgroundColor: 'var(--color-primary-surface)' }}
              >
                <RhineLoader size="xs" tone="current" decorative />
                {c.verifyText}
              </button>
            </div>
          </div>
        </section>

        <section
          className="relative mb-6 rounded-2xl border p-8"
          style={{
            backgroundColor: 'var(--card-bg-solid)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <span
            className="absolute right-6 top-5 text-[10px] font-medium"
            style={{ letterSpacing: '0.18em', color: 'var(--text-muted)' }}
          >
            03 / 04
          </span>
          <h2 className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>
            {c.sizesTitle}
          </h2>
          <p className="mt-2 text-xs leading-5" style={{ color: 'var(--text-muted)' }}>
            {c.sizesNote}
          </p>

          <div className="mt-8 flex flex-wrap items-end gap-x-12 gap-y-8">
            {c.sizeItems.map((item) => (
              <div key={item.key} className="flex flex-col items-center gap-3">
                <RhineLoader size={item.key} label={`${item.label} · ${c.heroText}`} />
                <div className="text-center">
                  <div className="text-xs font-medium">{item.label}</div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {item.text}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section
          className="relative mb-6 rounded-2xl border p-8"
          style={{
            backgroundColor: 'var(--card-bg-solid)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <span
            className="absolute right-6 top-5 text-[10px] font-medium"
            style={{ letterSpacing: '0.18em', color: 'var(--text-muted)' }}
          >
            04 / 04
          </span>
          <h2 className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>
            {c.phasesTitle}
          </h2>
          <p className="mt-2 text-xs leading-5" style={{ color: 'var(--text-muted)' }}>
            {c.phasesNote}
          </p>

          <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[0, 1, 2, 3].map((phase) => (
              <div
                key={phase}
                className={`phase-${phase} flex flex-col items-center gap-4 rounded-xl border p-6`}
                style={{
                  backgroundColor: 'var(--bg-secondary)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <RhineLoader size={64} label={`${c.phaseLabel} ${phase}`} />
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {c.phaseLabel} {phase} · {phase * 375}ms
                </span>
              </div>
            ))}
          </div>
        </section>

        <section
          className="rounded-2xl border p-8"
          style={{
            backgroundColor: 'var(--card-bg-solid)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <h2 className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>
            {c.colorsTitle}
          </h2>
          <p className="mt-2 text-xs leading-5" style={{ color: 'var(--text-muted)' }}>
            {c.colorsNote}
          </p>

          <div className="mt-8 flex flex-wrap items-end gap-x-10 gap-y-8">
            <RhineLoader
              size="xl"
              eyebrow={c.heroEyebrow}
              text={c.formulaText}
              label={c.formulaText}
            />
            <RhineLoader size="xl" text={c.graphText} label={c.graphText} />
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium text-white"
              style={{ backgroundColor: 'var(--color-primary-surface)' }}
            >
              <RhineLoader size="xs" tone="current" decorative />
              {c.verifyText}
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium text-white"
              style={{ backgroundColor: 'var(--color-accent-surface)' }}
            >
              <RhineLoader size="xs" tone="current" decorative />
              {c.saveText}
            </button>
          </div>
        </section>

        <footer
          className="mt-8 flex flex-col gap-2 border-t pt-6 text-[11px] sm:flex-row sm:items-center sm:justify-between"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
        >
          <span>{c.footer}</span>
          <span className="font-mono" style={{ letterSpacing: '0.08em' }}>
            rhine-loader · v1.1
          </span>
        </footer>
      </div>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Gallery />
  </React.StrictMode>,
)
