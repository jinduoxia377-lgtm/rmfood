 
/**
 * 活性肽详情内容组件（增强版）
 * 包含氨基酸序列可视化（彩色编码）、属性指标
 */
import React, { useMemo } from 'react'
import { ExternalLink } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { databaseApi } from '@/api/database'
import type { BioactivePeptide } from '@/types'

// ─── 氨基酸单字母映射 ───
const AA_NAMES: Record<string, string> = {
  A: 'Ala', R: 'Arg', N: 'Asn', D: 'Asp', C: 'Cys', E: 'Glu', Q: 'Gln',
  G: 'Gly', H: 'His', I: 'Ile', L: 'Leu', K: 'Lys', M: 'Met', F: 'Phe',
  P: 'Pro', S: 'Ser', T: 'Thr', W: 'Trp', Y: 'Tyr', V: 'Val',
}

// ─── 氨基酸颜色 ───
const AA_COLORS: Record<string, string> = {
  A: 'var(--text-muted, #9CA3AF)', R: 'var(--color-tertiary, var(--color-accent-500))', N: 'var(--color-secondary, #0A84FF)', D: 'var(--color-danger-600, #B91C1C)', C: 'var(--color-warning-700, #B45309)',
  E: 'var(--color-primary, var(--color-primary-400))', Q: 'var(--color-info-600, #0E7490)', G: 'var(--color-warning, #FF9F0A)', H: 'var(--color-danger-500, #D946EF)', I: 'var(--color-primary-hover, var(--color-primary-500))',
  L: 'var(--color-primary-hover, var(--color-primary-500))', K: 'var(--color-tertiary, var(--color-accent-500))', M: 'var(--color-warning-700, #B45309)', F: 'var(--color-danger-600, #B91C1C)', P: 'var(--color-warning, #FF9F0A)',
  S: 'var(--color-secondary, #0A84FF)', T: 'var(--color-secondary, #0A84FF)', W: 'var(--color-danger-500, #D946EF)', Y: 'var(--color-warning-700, #B45309)', V: 'var(--color-primary-hover, var(--color-primary-500))',
}

// ─── 氨基酸底色（10% 浓度半透明） ───
// 注意：不能写成 `${color}18` —— AA_COLORS 的值是 `var(--color-primary, …)` 引用，
// 拼上 "18" 会得到 `var(--color-primary, …)18`，这是非法 CSS，浏览器会丢弃整条
// backgroundColor 声明（实测氨基酸网格 20 格全部背景透明、无底色）。
// 用 color-mix 对任意颜色值（含 var() 引用）取 10% 浓度，等价于原意的 #RRGGBB18。
const aaBg = (c: string) => `color-mix(in srgb, ${c} 10%, transparent)`

// ─── D4 肽链长度分级中文标签（与列表筛选一致） ───
const CHAIN_LEN_LABEL: Record<string, string> = {
  DI_TRI_PEPTIDE: '二三肽',
  SHORT_PEPTIDE: '短肽',
  MEDIUM_PEPTIDE: '中肽',
  LONG_PEPTIDE: '长肽',
}

// ─── D2 来源界中文标签 ───
const KINGDOM_LABEL: Record<string, string> = {
  ANIMALIA: '动物界',
  PLANTAE: '植物界',
  FUNGI: '真菌界',
  BACTERIA: '细菌域',
  VIRUS: '病毒',
}

// ─── P0 效价方向中文标签 ───
const POTENCY_LABEL: Record<string, string> = {
  LOWER_IS_STRONGER: '值越小越强',
  HIGHER_IS_STRONGER: '值越大越强',
  UNSPECIFIED: '方向未定',
}

// ─── 机理证据等级中文标签（方案A·第C部分：诚实置信标注） ───
const MECH_EVIDENCE_LABEL: Record<string, string> = {
  LIT_MECHANISM: '机理已有文献记载',
  FUNCTION_ONLY: '仅确认功能类别',
  UNKNOWN: '功能与机理均未记录',
}

export function PeptideDetailContent({ peptide }: { peptide: BioactivePeptide }) {
  const sequence = peptide.sequence || ''
  const aaCount = sequence.length

  const activityTypesQuery = useQuery({
    queryKey: ['db-peptide-types-detail'],
    queryFn: () => databaseApi.getActivityTypes(),
  });
  const activityTypeMap = useMemo(() => {
    const map: Record<string, string> = {};
    activityTypesQuery.data?.activity_types?.forEach((t) => { map[t.type_en] = t.type_cn || t.type_en; });
    return map;
  }, [activityTypesQuery.data]);

  // 诚实活性显示：优先后端 activity_display（含度量前缀/方向语义），
  // 回退原始 activity_value + activity_unit。与列表端点同一读适配，避免
  // 「列表说 4.5 uM、详情说裸值」这种不一致（审计 P4）。
  const activityDisplay = useMemo(() => {
    const p = peptide as {
      activity_display?: string | null
      activity_value?: number | string | null
      activity_unit?: string | null
    }
    if (p.activity_display) return p.activity_display
    if (p.activity_value != null && p.activity_value !== '') {
      return `${p.activity_value} ${p.activity_unit || ''}`.trim()
    }
    return '-'
  }, [peptide])

  // 序列片段渲染（每10个一组）
  const sequenceChunks: string[] = []
  for (let i = 0; i < aaCount; i += 10) {
    sequenceChunks.push(sequence.slice(i, i + 10))
  }

  return (
    <div className="space-y-4">
      {/* 序列可视化 */}
      <div className="bg-[var(--bg-tertiary)]/60 dark:bg-[var(--bg-tertiary)]/40 rounded-xl p-4 border border-[var(--border-subtle,rgba(0,0,0,0.06))]">
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-xs font-semibold text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider">氨基酸序列</h4>
          <span className="text-xs font-mono text-[var(--text-muted,#9A9A9F)]">{aaCount} aa</span>
        </div>
        <div className="space-y-1">
          {sequenceChunks.map((chunk, chunkIdx) => (
            <div key={chunkIdx} className="flex items-center gap-2">
              <span className="text-xs font-mono text-[var(--text-muted,#9A9A9F)] w-6 text-right">{chunkIdx * 10 + 1}</span>
              <div className="flex gap-0.5 flex-wrap">
                {chunk.split('').map((aa, idx) => (
                  <span key={idx} title={`${AA_NAMES[aa] || aa} (${aa})`}
                    className="w-6 h-7 flex items-center justify-center rounded text-xs font-bold transition-all hover:scale-110 cursor-default"
                    style={{ backgroundColor: aaBg(AA_COLORS[aa] || 'var(--text-muted, #9A9A9F)'), color: AA_COLORS[aa] || 'var(--text-muted, #9A9A9F)' }}>
                    {aa}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
        {/* 图例 */}
        <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-[var(--border-subtle,rgba(0,0,0,0.06))]">
          {Object.entries(AA_NAMES).slice(0, 10).map(([letter, name]) => (
            <div key={letter} className="flex items-center gap-1 text-xs">
              <div className="w-5 h-5 rounded flex items-center justify-center text-xs font-bold leading-none"
                style={{ backgroundColor: aaBg(AA_COLORS[letter]), color: AA_COLORS[letter] }}>{letter}</div>
              <span className="text-[var(--text-muted,#9A9A9F)]">{name}</span>
            </div>
          ))}
        </div>
      </div>

      {/* 属性指标 */}
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-3 gap-2">
        {[
          { label: '来源蛋白', value: (peptide as { source_protein?: string }).source_protein || '-', bg: 'bg-[var(--color-primary-container)] dark:bg-[var(--color-primary-container)]/40' },
          { label: '来源生物', value: (peptide as { source_organism?: string }).source_organism || '-', bg: 'bg-[var(--color-secondary-container)] dark:bg-[var(--color-secondary-container)]/40' },
          { label: '活性类型', value: activityTypeMap[(peptide as { activity_type?: string }).activity_type ?? ''] || (peptide as { activity_type?: string }).activity_type || '-', bg: 'bg-[var(--color-accent-container)] dark:bg-[var(--color-accent-container)]/40' },
          // 诚实显示：优先用后端 activity_display（含度量前缀与 needs_review 语义），
          // 回退原始 activity_value；绝不把方向不明的值伪装成 IC50。
          {
            label: '活性值',
            value: activityDisplay,
            bg: 'bg-[var(--color-warning-container)] dark:bg-[var(--color-warning-container)]/40',
          },
          { label: '分子量 (Da)', value: (peptide as { molecular_weight?: number }).molecular_weight?.toFixed(2) || '-', bg: 'bg-info-50 dark:bg-info-950/40' },
          { label: '水解酶', value: (peptide as { hydrolysis_enzyme?: string }).hydrolysis_enzyme || '-', bg: 'bg-danger-50 dark:bg-danger-950/40' },
          {
            label: '肽链长度分级',
            value: peptide.chain_length_class ? (CHAIN_LEN_LABEL[peptide.chain_length_class] || peptide.chain_length_class) : '-',
            bg: 'bg-[var(--bg-tertiary)]/60 dark:bg-[var(--bg-tertiary)]/40',
          },
          {
            label: '效价方向',
            value: peptide.potency_direction ? (POTENCY_LABEL[peptide.potency_direction] || peptide.potency_direction) : '-',
            bg: 'bg-[var(--bg-tertiary)]/60 dark:bg-[var(--bg-tertiary)]/40',
          },
          {
            label: '功能码 (D7)',
            value: peptide.function_type || '-',
            bg: 'bg-[var(--bg-tertiary)]/60 dark:bg-[var(--bg-tertiary)]/40',
          },
          {
            label: '来源界 (D2)',
            value: peptide.origin_kingdom ? (KINGDOM_LABEL[peptide.origin_kingdom] || peptide.origin_kingdom) : '未标注',
            bg: 'bg-[var(--bg-tertiary)]/60 dark:bg-[var(--bg-tertiary)]/40',
          },
          // C3：理化三列——detail 端点早已返回（:1214-1216），此前详情弹窗未渲染（列表有、详情反而无）。
          // 只渲染已有真值，NULL 显示「未记录」，诚实缺省不补 0。
          { label: '净电荷', value: (peptide as { net_charge?: number | null }).net_charge != null ? (peptide as { net_charge?: number }).net_charge!.toFixed(2) : '未记录', bg: 'bg-[var(--bg-tertiary)]/60 dark:bg-[var(--bg-tertiary)]/40' },
          { label: '等电点 (pI)', value: (peptide as { isoelectric_point?: number | null }).isoelectric_point != null ? (peptide as { isoelectric_point?: number }).isoelectric_point!.toFixed(2) : '未记录', bg: 'bg-[var(--bg-tertiary)]/60 dark:bg-[var(--bg-tertiary)]/40' },
          { label: '疏水性', value: (peptide as { hydrophobicity?: number | null }).hydrophobicity != null ? (peptide as { hydrophobicity?: number }).hydrophobicity!.toFixed(2) : '未记录', bg: 'bg-[var(--bg-tertiary)]/60 dark:bg-[var(--bg-tertiary)]/40' },
        ].map(({ label, value, bg }) => (
          <div key={label} className={`p-3 rounded-xl ${bg} dark:bg-opacity-20`}>
            <span className="text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)]">{label}</span>
            <div className="font-medium mt-0.5 text-sm text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))]">{value}</div>
          </div>
        ))}
      </div>

      {/* 待复核提示（needs_review=true 时诚实标注，不隐瞒数据不确定） */}
      {peptide.needs_review && (
        <div className="flex items-start gap-2 p-3 rounded-xl border border-[var(--color-warning)]/30 bg-[var(--color-warning-container)]/40">
          <span className="text-xs text-[var(--color-warning-text,#92400E)] font-medium">
            待复核：该条度量值或分类尚未经专家/文献核对，横向比较时请谨慎。
          </span>
        </div>
      )}

      {/* C3 实验度量上下文（detail 端点早已返回：assay_dose/substrate、uncertainty、measure_source/evidence，
          此前详情弹窗未渲染，审计留痕被埋没）。条件渲染：至少一个字段有值才显示，避免合成肽噪音。
          零幻觉：只渲染已有真值，缺字段显示「未记录」，不推断不补全。 */}
      {(() => {
        const p = peptide as {
          assay_dose?: string | number | null
          assay_dose_unit?: string | null
          assay_substrate?: string | null
          uncertainty?: string | number | null
          uncertainty_type?: string | null
          measure_source?: string | null
          measure_evidence?: string | null
        }
        const rows: Array<{ label: string; value: string }> = []
        if (p.assay_dose != null && p.assay_dose !== '') {
          rows.push({ label: '实验剂量', value: `${p.assay_dose}${p.assay_dose_unit || ''}`.trim() })
        }
        if (p.assay_substrate) rows.push({ label: '实验底物', value: p.assay_substrate })
        if (p.uncertainty != null && p.uncertainty !== '') {
          rows.push({ label: '不确定度', value: `${p.uncertainty}${p.uncertainty_type ? ` (${p.uncertainty_type})` : ''}`.trim() })
        }
        if (p.measure_source) rows.push({ label: '度量来源', value: p.measure_source })
        if (p.measure_evidence) rows.push({ label: '度量依据', value: p.measure_evidence })
        if (rows.length === 0) return null
        return (
          <div className="p-3 rounded-xl border border-[var(--border-subtle,rgba(0,0,0,0.06))] bg-[var(--bg-tertiary)]/40">
            <h4 className="text-xs font-semibold text-[var(--text-muted,#9A9A9F)] uppercase tracking-wider mb-2">实验度量上下文</h4>
            <dl className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-x-4 gap-y-1.5">
              {rows.map(({ label, value }) => (
                <div key={label} className="flex gap-2 text-xs">
                  <dt className="text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] shrink-0">{label}：</dt>
                  <dd className="text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] break-words">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )
      })()}

      {/* 机理证据等级（方案A·第C部分：诚实双段展示，区分"机理已文献记载"vs"仅知功能类别"）
          零幻觉：仅据后端 mechanism_evidence_level 真值分支，不生成任何机理内容。
          FUNCTION_ONLY 明确声明"仅确认功能、分子机理待验证"，绝不伪装成"机理已解析"。 */}
      {(() => {
        const lvl = (peptide as { mechanism_evidence_level?: string | null }).mechanism_evidence_level
        if (lvl === 'LIT_MECHANISM') {
          const mech = (peptide as { mechanism_of_action?: string | null }).mechanism_of_action
          return (
            <div className="p-3 rounded-xl border border-[var(--color-primary)]/25 bg-[var(--color-primary)]/8">
              <div className="flex items-center gap-1.5 mb-1">
                <span className="text-xs font-semibold text-[var(--color-primary,#0A84FF)]">
                  机理证据：{MECH_EVIDENCE_LABEL.LIT_MECHANISM}
                </span>
              </div>
              <span className="text-xs text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] break-words">
                {mech || '该肽机理已有文献记载（详见溯源 DOI）。'}
              </span>
            </div>
          )
        }
        if (lvl === 'FUNCTION_ONLY') {
          const ft = peptide.function_type
          return (
            <div className="p-3 rounded-xl border border-[var(--border-subtle,rgba(0,0,0,0.06))] bg-[var(--bg-tertiary)]/60 dark:bg-[var(--bg-tertiary)]/40">
              <div className="flex items-center gap-1.5 mb-1">
                <span className="text-xs font-semibold text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)]">
                  机理证据：{MECH_EVIDENCE_LABEL.FUNCTION_ONLY}
                </span>
              </div>
              <span className="text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] break-words">
                该肽功能类别已确认{ft ? `（${ft}）` : ''}，但具体分子机理尚待序列特异文献验证。
              </span>
            </div>
          )
        }
        if (lvl === 'UNKNOWN') {
          return (
            <div className="p-3 rounded-xl border border-[var(--border-subtle,rgba(0,0,0,0.06))] bg-[var(--bg-tertiary)]/60 dark:bg-[var(--bg-tertiary)]/40">
              <span className="text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)]">
                机理证据：{MECH_EVIDENCE_LABEL.UNKNOWN}——该肽功能与机理均未记录。
              </span>
            </div>
          )
        }
        return null
      })()}

      {/* 溯源说明（evidence_note：无 DOI 的老文献用 PMID/accession 留痕） */}
      {(peptide as { evidence_note?: string | null }).evidence_note && (
        <div className="flex items-start gap-2 p-3 bg-[var(--bg-tertiary)]/60 dark:bg-[var(--bg-tertiary)]/40 rounded-xl border border-[var(--border-subtle,rgba(0,0,0,0.06))]">
          <span className="text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] shrink-0">溯源说明:</span>
          <span className="text-xs text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))] break-words">
            {(peptide as { evidence_note?: string }).evidence_note}
          </span>
        </div>
      )}

      {/* 文献 DOI */}
      {(peptide.dfbp_id && (
        <div className="flex items-center gap-2 p-3 bg-[var(--bg-tertiary)]/60 dark:bg-[var(--bg-tertiary)]/40 rounded-xl border border-[var(--border-subtle,rgba(0,0,0,0.06))]">
          <ExternalLink className="w-4 h-4 text-[var(--text-muted,#9A9A9F)]" />
          <span className="text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)]">DFBP ID:</span>
          <span className="text-xs font-mono text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))]">{peptide.dfbp_id}</span>
          {peptide.literature_doi && (
            <>
              <span className="text-xs text-[var(--text-muted,#9A9A9F)] ml-2">DOI:</span>
              <span className="text-xs font-mono text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)]">{peptide.literature_doi}</span>
            </>
          )}
        </div>
      ))}
    </div>
  )
}
