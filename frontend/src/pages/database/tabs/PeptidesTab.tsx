/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * 活性肽 Tab — Phase 3 深度完善版
 * - 序列长度范围筛选
 * - 活性值排序（支持升序/降序）
 * - 氨基酸组成统计可视化
 * - 搜索高亮
 * - 骨架屏加载
 * - 导出 CSV
 */
import { useState, useMemo, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { databaseApi } from '@/api/database';
import type { BioactivePeptide } from '@/types';
import { Input, Button, Badge, Modal, Pagination, Card } from '@/components/ui';
import { Download, ChevronUp, ChevronDown, Filter, Dna, Microscope, AlertCircle, Tag, Ruler, Info, FlaskConical } from 'lucide-react';
import { resolveActivity } from '@/services/activityMetrics';
import { PeptideDetailContent } from '../PeptideDetailContent';
import PeptideStructureAnalyzer from './PeptideStructureAnalyzer';

// ─── 活性类型颜色映射 ───
const ACTIVITY_COLORS: Record<string, 'primary' | 'info' | 'danger' | 'warning' | 'neutral' | 'success'> = {
  'ACE inhibitory': 'info',
  Antioxidant: 'warning',
  Antimicrobial: 'danger',
  'DPP-IV inhibitory': 'primary',
  Immunomodulatory: 'success',
  'Bone-stimulating': 'info',
};

// ─── D4 肽链长度分级中文标签（与筛选项/详情一致） ───
const CHAIN_LEN_LABEL: Record<string, string> = {
  DI_TRI_PEPTIDE: '二三肽',
  SHORT_PEPTIDE: '短肽',
  MEDIUM_PEPTIDE: '中肽',
  LONG_PEPTIDE: '长肽',
};

// ─── D2 来源界中文标签 ───
const KINGDOM_LABEL: Record<string, string> = {
  ANIMALIA: '动物界',
  PLANTAE: '植物界',
  FUNGI: '真菌界',
  BACTERIA: '细菌域',
  VIRUS: '病毒',
};

// 机理证据等级三档中文标签（诚实标注，不把 FUNCTION_ONLY 说成「机理已解析」）。
// LIT_MECHANISM=机理已有文献记载 / FUNCTION_ONLY=仅确认功能类别(机理待验证) / UNKNOWN=功能与机理均未记录。
const MECH_EVIDENCE_LABEL: Record<string, string> = {
  LIT_MECHANISM: '机理已记载',
  FUNCTION_ONLY: '仅确认功能',
  UNKNOWN: '未记录',
};

// ─── 搜索高亮 ───
function Highlight({ text, keyword }: { text: string; keyword: string }) {
  if (!keyword || !text) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(keyword.toLowerCase());
  if (idx < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-[var(--color-warning-container)] dark:bg-[var(--color-warning-container)] rounded px-0.5">{text.slice(idx, idx + keyword.length)}</mark>
      {text.slice(idx + keyword.length)}
    </>
  );
}

// ─── 骨架屏 ───
function TableSkeleton() {
  return (
    <div className="space-y-[var(--space-apple-sm)] p-[var(--space-apple-md)]">
      {[...Array(8)].map((_, i) => (
        <div key={i} className="flex gap-4 animate-pulse">
          <div className="h-5 w-24 bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded" />
          <div className="h-5 w-32 bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded" />
          <div className="h-5 w-20 bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded" />
          <div className="h-5 w-20 bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded" />
          <div className="h-5 w-24 bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded" />
          <div className="h-5 w-16 bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded" />
          <div className="h-5 w-20 bg-[var(--border-color)] dark:bg-[var(--bg-secondary)] rounded" />
        </div>
      ))}
    </div>
  );
}
type SortField =
  | 'activity_value'
  | 'molecular_weight'
  | 'sequence'
  // 理化排序（后端同名 sort 参数已支持；本页沿用客户端表头点击排序，NULL 恒沉底）
  | 'net_charge'
  | 'isoelectric_point'
  | 'hydrophobicity';
type SortDir = 'asc' | 'desc';

// 理化数值安全读取：null/undefined/非有限数 → null（诚实表示「未知」，绝不当 0）
function physicoNum(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
// 理化数值格式化：null → '—'（未知），否则按指定小数位输出
function fmtPhysico(v: unknown, digits: number): string {
  const n = physicoNum(v);
  return n == null ? '—' : n.toFixed(digits);
}

interface PeptidesTabProps {
  initKeyword?: string;
  initialSelectedSequence?: string | null;
  onSequenceConsumed?: () => void;
}

export default function PeptidesTab({
  initKeyword = '',
  initialSelectedSequence,
  onSequenceConsumed,
}: PeptidesTabProps) {
  const [keyword, setKeyword] = useState(initKeyword);
  const [activityType, setActivityType] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [selectedPeptide, setSelectedPeptide] = useState<BioactivePeptide | null>(null);
  const [exportLoading, setExportLoading] = useState(false);
  const [showStructureAnalyzer, setShowStructureAnalyzer] = useState(false);
  // 默认只看「文献确证」真食源肽，避免 7887 条合成/未溯源行淹没 232 条真肽
  const [confirmedOnly, setConfirmedOnly] = useState(true);
  // 类型筛选（维度=多肽类型受控词表 code peptide_type，服务端精确过滤；'' = 全部）
  const [selectedPeptideType, setSelectedPeptideType] = useState('');
  // 肽链长度分级筛选（后端派生字段 chain_length_class，四选一；'' = 全部）
  const [chainLengthClass, setChainLengthClass] = useState('');
  // D7 受控功能码筛选（function_type，16 码受控词表；'' = 全部）
  const [functionType, setFunctionType] = useState('');
  // P0 效价方向筛选（potency_direction；'' = 全部）
  const [potencyDirection, setPotencyDirection] = useState('');
  // D2 来源界筛选（origin_kingdom 受控词表；'' = 全部）
  const [originKingdom, setOriginKingdom] = useState('');
  // 机理证据等级筛选（mechanism_evidence_level 三档；'' = 全部）
  const [mechEvidenceLevel, setMechEvidenceLevel] = useState('');
  // 理化属性范围筛选（8 个可选范围参数，服务端过滤；'' = 不过滤，空串不传参、不当 0）
  const [mwMin, setMwMin] = useState('');
  const [mwMax, setMwMax] = useState('');
  const [chargeMin, setChargeMin] = useState('');
  const [chargeMax, setChargeMax] = useState('');
  const [piMin, setPiMin] = useState('');
  const [piMax, setPiMax] = useState('');
  const [hydroMin, setHydroMin] = useState('');
  const [hydroMax, setHydroMax] = useState('');

  // 理化范围输入（字符串）→ 传给后端的 number | undefined。
  // 空串/纯空白/非法数值 = 不过滤（返回 undefined，axios 不序列化该 param），绝不把空串当 0 传后端。
  const toRangeNum = (v: string): number | undefined => {
    const t = v.trim();
    if (t === '') return undefined;
    const n = Number(t);
    return Number.isFinite(n) ? n : undefined;
  };
  // 是否有任一理化范围输入（用于空结果文案判定）
  const hasPhysicoFilter =
    [mwMin, mwMax, chargeMin, chargeMax, piMin, piMax, hydroMin, hydroMax].some((v) => v.trim() !== '');

  // 排序：默认按「长度(aa)」(field='sequence'，按 sequence.length 排)——确证肽 activity_value 大多为空，
  // 用它做默认排序前 20 行全 null、点表头无反馈；长度列确证肽恒有值，默认视图排序即有反馈。
  const [sortField, setSortField] = useState<SortField>('sequence');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  // 序列长度筛选
  const [lenMin, setLenMin] = useState('');
  const [lenMax, setLenMax] = useState('');

  const activityTypesQuery = useQuery({
    queryKey: ['db-peptide-types'],
    queryFn: () => databaseApi.getActivityTypes(),
  });

  // 多肽类型下拉（数据源=type-stats 全表 count_all 双口径，见 §5.6 / 第七批交付）。
  // 旧 getPeptideTypes() 的 count=lit_confirmed 窄口径会让 lit=0 但全表有数据的码被置灰「暂无数据」，
  // 而 ?peptide_type 过滤实际能命中全表行 → 「置灰却可过滤」不一致。改用 count_all 消除该缺陷。
  const peptideTypesQuery = useQuery({
    queryKey: ['db-peptide-type-stats'],
    queryFn: () => databaseApi.getPeptideTypeStats(),
  });

  // 构建 type_en → type_cn 映射表，用于表格和导出
  const activityTypeMap = useMemo(() => {
    const map: Record<string, string> = {};
    activityTypesQuery.data?.activity_types?.forEach((t) => {
      map[t.type_en] = t.type_cn || t.type_en;
    });
    return map;
  }, [activityTypesQuery.data]);

  // 构建 peptide_type_code → name_cn 映射表，用于表格「来源类型」列和导出。
  // 数据源换 type-stats 后仍按 code→name_cn 构建，映射关系不变（表格回显逻辑零改动）。
  const peptideTypeMap = useMemo(() => {
    const map: Record<string, string> = {};
    peptideTypesQuery.data?.peptide_types?.forEach((t) => {
      map[t.code] = t.name_cn || t.code;
    });
    return map;
  }, [peptideTypesQuery.data]);

  // 类型下拉按 is_food_derived 三态分区（界面驱动，**无硬编码 code**）：
  //   true  → 食源蛋白（22 码 + FOOD-UNRESOLVED）
  //   false → 非食源/合成（SYNTHETIC / NON-FOOD-*，由字段判定，不写死 code）
  //   null  → 来源不可判定（UNRESOLVED，诚实三态，不强行归食源或非食源）
  // 组内按后端 sort_order 稳定排序。三组均可选（仅 count_all===0 才置灰）。
  const peptideTypeGroups = useMemo(() => {
    const types = peptideTypesQuery.data?.peptide_types ?? [];
    const bySort = (a: { sort_order: number; name_cn: string }, b: { sort_order: number; name_cn: string }) =>
      a.sort_order - b.sort_order || a.name_cn.localeCompare(b.name_cn, 'zh');
    const foodDerived = types.filter((t) => t.is_food_derived === true).sort(bySort);
    const nonFood = types.filter((t) => t.is_food_derived === false).sort(bySort);
    const undetermined = types.filter((t) => t.is_food_derived == null).sort(bySort);
    return [
      { key: 'food', label: '食源蛋白', types: foodDerived },
      { key: 'non-food', label: '非食源/合成', types: nonFood },
      { key: 'undetermined', label: '来源不可判定', types: undetermined },
    ];
  }, [peptideTypesQuery.data]);

  const peptideQuery = useQuery({
    // 排序改为服务端全库排序：sortField/sortDir 进 queryKey，表头点击即触发服务端重查（排全库而非当前页）
    queryKey: ['db-peptides', keyword, activityType, page, confirmedOnly, selectedPeptideType, chainLengthClass, functionType, potencyDirection, originKingdom, mechEvidenceLevel, mwMin, mwMax, chargeMin, chargeMax, piMin, piMax, hydroMin, hydroMax, lenMin, lenMax, sortField, sortDir],
    queryFn: () =>
      databaseApi.searchPeptides({
        keyword,
        activity_type: activityType || undefined,
        page,
        page_size: 20,
        // 默认只拉「文献确证」真食源肽；关掉开关则传 undefined（后端默认 all 向后兼容）。
        // C1：真肽含两类可溯源 provenance——literature_confirmed(DOI) + pubmed_audited(PMID)，
        // 后端支持逗号分隔多值；此前只传 DOI 类，漏掉 ~505 条 PubMed 真肽（开关 tooltip 本就写 PMID/DOI）。
        provenance: confirmedOnly ? 'literature_confirmed,pubmed_audited' : undefined,
        // 类型=多肽类型受控词表 code，服务端精确过滤一次拉全（非当前页子集）
        peptide_type: selectedPeptideType || undefined,
        // 肽链长度分级（后端派生字段，四选一）
        chain_length_class: chainLengthClass || undefined,
        // D7 受控功能码（16 码词表；非法值后端 400）
        function_type: functionType || undefined,
        // P0 效价方向（只看方向已知、可横向比较的活性值）
        potency_direction: potencyDirection || undefined,
        // D2 来源界（动物界/植物界/真菌界/细菌域/病毒）
        origin_kingdom: originKingdom || undefined,
        // 机理证据等级（三档：机理已记载/仅确认功能/未记录）
        mechanism_evidence_level: mechEvidenceLevel || undefined,
        // 理化属性范围过滤（8 个可选范围参数；空串→undefined=不传参不过滤）
        min_molecular_weight: toRangeNum(mwMin),
        max_molecular_weight: toRangeNum(mwMax),
        min_net_charge: toRangeNum(chargeMin),
        max_net_charge: toRangeNum(chargeMax),
        min_isoelectric_point: toRangeNum(piMin),
        max_isoelectric_point: toRangeNum(piMax),
        min_hydrophobicity: toRangeNum(hydroMin),
        max_hydrophobicity: toRangeNum(hydroMax),
        // 残基数范围过滤（服务端，对应 length 列；空串→undefined=不传参不过滤）
        min_length: toRangeNum(lenMin),
        max_length: toRangeNum(lenMax),
        // 服务端全库排序：sortField → sort、sortDir → order（默认 sequence，与默认 UI 排序列一致）。
        // activity_value 走效力归一化特殊排序，方向由 potency_direction 决定，故不传 order（后端 order 不作用）。
        ...(sortField === 'activity_value'
          ? { sort: 'activity_value' as string }
          : { sort: sortField as string, order: sortDir as string }),
      }),
  });

  const doSearch = () => {
    setPage(1);
    setSelectedPeptide(null);
  };

  // 处理初始选中的肽序列（从热门排行点击过来时）
  useEffect(() => {
    if (initialSelectedSequence && peptideQuery.data?.items && !selectedPeptide) {
      const target = (peptideQuery.data.items.find((p: any) => p.sequence === initialSelectedSequence));
      if (target) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSelectedPeptide(target);
        onSequenceConsumed?.();
      }
    }
  }, [initialSelectedSequence, peptideQuery.data?.items, selectedPeptide, onSequenceConsumed]);

  // 数据顺序：表头排序已改为服务端全库排序（sortField/sortDir 透传 → 后端排全库），
  // 前端不再对当前页 items 二次排序，避免「服务端全库排序 + 客户端当前页重排」双重排序冲突。
  // 长度筛选也已改为服务端过滤（min_length/max_length 透传 → 后端按 length 列过滤全库），
  // 前端不再对当前页做客户端长度过滤（那只会滤当前页 20 行，与服务端 total 不一致）。
  // 直接采用服务端返回的 items 顺序。
  const items = useMemo(() => peptideQuery.data?.items ?? [], [peptideQuery.data?.items]);

  // 类型下拉选项：见上方 peptideTypesQuery（受控词表动态拉取）


  const total = peptideQuery.data?.total ?? 0;

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const SortIcon = ({ field }: { field: SortField }) => {
    // 非当前排序列：淡色小箭头（提示可排序）；当前列：放大 + 主色 + 高不透明度，方向一眼可辨
    if (sortField !== field) return <ChevronUp className="w-3 h-3 opacity-30" />;
    return sortDir === 'asc'
      ? <ChevronUp className="w-3.5 h-3.5 text-[var(--text-primary,#1D1D1F)] dark:text-white" />
      : <ChevronDown className="w-3.5 h-3.5 text-[var(--text-primary,#1D1D1F)] dark:text-white" />;
  };

  // 导出 CSV — 按当前筛选导出**全库**匹配行（调后端 /databases/peptides/export，无分页）。
  // 不再用前端 items.map 只拼当前页 20 行。走 axios 实例（withCredentials + HttpOnly Cookie
  // 自动带 token），responseType:'blob' 拿二进制再 URL.createObjectURL 触发下载，避免裸 href 丢认证 401。
  const exportCSV = async () => {
    setExportLoading(true);
    try {
      const { blob, filename } = await databaseApi.exportPeptidesCsv({
        keyword: keyword || undefined,
        activity_type: activityType || undefined,
        // 默认只导「文献确证」真食源肽，与列表视角一致；关掉开关则导全部
        provenance: confirmedOnly ? 'literature_confirmed' : undefined,
        peptide_type: selectedPeptideType || undefined,
        chain_length_class: chainLengthClass || undefined,
        function_type: functionType || undefined,
        potency_direction: potencyDirection || undefined,
        origin_kingdom: originKingdom || undefined,
        mechanism_evidence_level: mechEvidenceLevel || undefined,
        min_molecular_weight: toRangeNum(mwMin),
        max_molecular_weight: toRangeNum(mwMax),
        min_net_charge: toRangeNum(chargeMin),
        max_net_charge: toRangeNum(chargeMax),
        min_isoelectric_point: toRangeNum(piMin),
        max_isoelectric_point: toRangeNum(piMax),
        min_hydrophobicity: toRangeNum(hydroMin),
        max_hydrophobicity: toRangeNum(hydroMax),
        // 残基数范围过滤（与列表同一服务端参数，保证「列表所见=导出所得」；空串→undefined）
        min_length: toRangeNum(lenMin),
        max_length: toRangeNum(lenMax),
        // 服务端全库排序：sortField → sort、sortDir → order（activity_value 走效力归一化，不传 order）
        ...(sortField === 'activity_value'
          ? { sort: 'activity_value' as string }
          : { sort: sortField as string, order: sortDir as string }),
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || `peptides_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      // 导出失败：提示用户，保留 loading 复位（finally）。后端 400=非法筛选值，401=认证过期。
      const detail = (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      window.alert(`导出失败${detail ? `：${detail}` : ''}`);
    } finally {
      setExportLoading(false);
    }
  };

  return (
    <div className="space-y-[var(--space-apple-md)]">
      {/* C2 库构成占比总览：用 type-stats 全表 totals 诚实展示「多少真肽 / 多少合成」，
          让用户对库构成有全局认知（合成占多数却此前不可见）。数据已在后端，纯展示零编造。 */}
      {peptideTypesQuery.data?.totals && (() => {
        const t = peptideTypesQuery.data.totals;
        const realCount = t.lit_confirmed + t.pubmed_audited;
        const total = t.all;
        const pct = (n: number) => (total > 0 ? ((n / total) * 100).toFixed(1) : '0.0');
        return (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-[var(--space-apple-sm)] py-2 rounded-[var(--radius-Apple-sm)] bg-[var(--bg-secondary)] text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)]">
            <span className="font-medium text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))]">
              库构成（全表 {total.toLocaleString()} 条）
            </span>
            <span>
              <span className="inline-block w-2 h-2 rounded-full bg-[var(--color-success,#2E7D32)] mr-1" aria-hidden="true" />
              文献确证真肽 {realCount.toLocaleString()}（{pct(realCount)}%）
              <span className="text-[var(--text-muted,#9A9A9F)] ml-1">
                （DOI {t.lit_confirmed.toLocaleString()} + PMID {t.pubmed_audited.toLocaleString()}）
              </span>
            </span>
            <span>
              <span className="inline-block w-2 h-2 rounded-full bg-[var(--color-warning,#B26A00)] mr-1" aria-hidden="true" />
              合成未确证 {t.synthetic_unverified.toLocaleString()}（{pct(t.synthetic_unverified)}%）
            </span>
          </div>
        );
      })()}
      {/* 搜索 + 筛选栏 */}
      <div className="flex flex-wrap gap-[var(--space-apple-sm)] items-end">
        <div className="flex-1 min-w-[200px]">
          <Input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && doSearch()}
            placeholder="搜索肽序列、来源蛋白、活性类型..."
            aria-label="搜索活性肽"
          />
        </div>
        <select
          value={activityType || ''}
          onChange={(e) => {
            setActivityType(e.target.value || null);
            setPage(1);
          }}
          className="input w-auto min-w-[160px]"
        >
          <option value="">全部活性类型</option>
          {activityTypesQuery.data?.activity_types.map((t) => (
            <option key={t.type_en} value={t.type_en}>
              {t.type_cn} ({t.count})
            </option>
          ))}
        </select>
        {/* 仅看已确证食源肽（provenance=literature_confirmed） */}
        <button
          type="button"
          onClick={() => { setConfirmedOnly(!confirmedOnly); setPage(1); }}
          aria-pressed={confirmedOnly}
          className={`px-2.5 py-1.5 min-h-[44px] inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] text-xs font-medium transition-all border ${
            confirmedOnly
              ? 'bg-secondary-container text-secondary-main border-[var(--color-secondary)]'
              : 'bg-[var(--bg-secondary)] text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] border-[var(--border-subtle,rgba(0,0,0,0.06))] hover:border-[var(--color-secondary-border)] dark:hover:border-[var(--color-secondary)]'
          }`}
          title="只显示有 PMID/DOI 文献溯源的真食源肽"
        >
          <Dna className="w-3.5 h-3.5" />
          仅看已确证食源肽
        </button>
        {/* 类型筛选（多肽类型受控词表 code peptide_type，服务端精确过滤一次拉全）
            数据源=type-stats 全表 count_all 口径：判空与显示均用 count_all，仅 count_all===0 才置灰，
            文案称「N 条（全部口径）」避免误称「文献确证」。
            按 is_food_derived 三态 <optgroup> 分区（界面驱动，**无硬编码 code**）。
            unclassified（peptide_type_code IS NULL）是独立字段不在 peptide_types 内，count_all>0 时单独拼一组。 */}
        <div className="flex items-center gap-1">
          <Tag className="w-4 h-4 text-[var(--text-muted,#9A9A9F)]" aria-hidden="true" />
          <select
            value={selectedPeptideType}
            onChange={(e) => { setSelectedPeptideType(e.target.value); setPage(1); }}
            className="input w-auto min-w-[160px]"
            aria-label="按类型筛选"
          >
            <option value="">全部类型</option>
            {peptideTypeGroups.map((group) =>
              group.types.length > 0 ? (
                <optgroup key={group.key} label={group.label}>
                  {group.types.map((t) => {
                    const label = t.name_cn;
                    const empty = (t.count_all ?? 0) === 0;
                    return (
                      <option
                        key={t.code}
                        value={t.code}
                        disabled={empty}
                        title={empty ? `${label}：暂无数据` : `${label}：${t.count_all} 条（全部口径）`}
                      >
                        {label}（{empty ? '暂无数据' : t.count_all}）
                      </option>
                    );
                  })}
                </optgroup>
              ) : null
            )}
            {(() => {
              // 未分类哨兵：type-stats 不把 __unclassified__ 放进 peptide_types，按独立字段 count_all>0 才渲染
              const uncl = peptideTypesQuery.data?.unclassified;
              if (!uncl || (uncl.count_all ?? 0) === 0) return null;
              return (
                <optgroup label="未分类">
                  <option
                    value="__unclassified__"
                    title={`未分类：${uncl.count_all} 条（全部口径）`}
                  >
                    未分类（{uncl.count_all}）
                  </option>
                </optgroup>
              );
            })()}
          </select>
        </div>
        {/* D4 肽链长度分级筛选（后端派生字段 chain_length_class，四选一） */}
        <div className="flex items-center gap-1">
          <Ruler className="w-4 h-4 text-[var(--text-muted,#9A9A9F)]" aria-hidden="true" />
          <select
            value={chainLengthClass}
            onChange={(e) => { setChainLengthClass(e.target.value); setPage(1); }}
            className="input w-auto min-w-[120px]"
            aria-label="按肽链长度分级筛选"
          >
            <option value="">全部链长</option>
            <option value="DI_TRI_PEPTIDE">二三肽</option>
            <option value="SHORT_PEPTIDE">短肽</option>
            <option value="MEDIUM_PEPTIDE">中肽</option>
            <option value="LONG_PEPTIDE">长肽</option>
          </select>
        </div>
        {/* D7 受控功能码筛选（function_type，16 码受控词表，服务端精确过滤） */}
        <div className="flex items-center gap-1">
          <Microscope className="w-4 h-4 text-[var(--text-muted,#9A9A9F)]" aria-hidden="true" />
          <select
            value={functionType}
            onChange={(e) => { setFunctionType(e.target.value); setPage(1); }}
            className="input w-auto min-w-[150px]"
            aria-label="按功能码筛选"
            title="D7 受控功能码（由活性类型归一化映射）"
          >
            <option value="">全部功能</option>
            <option value="ACE-INH">降血压（ACE 抑制）</option>
            <option value="ANTIOX">抗氧化</option>
            <option value="DPP4-INH">降血糖（DPP-IV 抑制）</option>
            <option value="ANTI-INFLAM">抗炎</option>
            <option value="ANTIMICROB">抗菌</option>
            <option value="ANTITUMOR">抗肿瘤</option>
            <option value="IMMUNOMOD">免疫调节</option>
            <option value="CHOL-LOWER">降胆固醇</option>
            <option value="ANTI-AGING">延缓衰老</option>
            <option value="ANTICOAG">抗凝血</option>
            <option value="NEUROPROT">神经保护</option>
            <option value="BONE-STIM">促骨形成</option>
            <option value="SKIN">皮肤护理</option>
            <option value="CPP">细胞穿膜</option>
            <option value="OTHER-BIOACTIVE">其他生物活性</option>
            <option value="ANTIDIABETIC">抗糖尿病</option>
          </select>
        </div>
        {/* P0 效价方向筛选（potency_direction：只看方向已知、活性值可横向比较的肽） */}
        <div className="flex items-center gap-1">
          <Info className="w-4 h-4 text-[var(--text-muted,#9A9A9F)]" aria-hidden="true" />
          <select
            value={potencyDirection}
            onChange={(e) => { setPotencyDirection(e.target.value); setPage(1); }}
            className="input w-auto min-w-[140px]"
            aria-label="按效价方向筛选"
            title="按功效方向筛选：值越小越强（IC50 类）／值越大越强（百分比类）"
          >
            <option value="">全部方向</option>
            <option value="LOWER_IS_STRONGER">值越小越强</option>
            <option value="HIGHER_IS_STRONGER">值越大越强</option>
            <option value="UNSPECIFIED">方向未定</option>
          </select>
        </div>
        {/* D2 来源界筛选（origin_kingdom 受控词表，由 source_organism 学名派生） */}
        <div className="flex items-center gap-1">
          <Microscope className="w-4 h-4 text-[var(--text-muted,#9A9A9F)]" aria-hidden="true" />
          <select
            value={originKingdom}
            onChange={(e) => { setOriginKingdom(e.target.value); setPage(1); }}
            className="input w-auto min-w-[120px]"
            aria-label="按来源界筛选"
            title="D2 来源界：由拉丁学名确定性判定，未知/合成来源为「未标注」"
          >
            <option value="">全部界别</option>
            <option value="ANIMALIA">动物界</option>
            <option value="PLANTAE">植物界</option>
            <option value="BACTERIA">细菌域（含蓝细菌）</option>
            <option value="FUNGI">真菌界</option>
            <option value="VIRUS">病毒</option>
          </select>
        </div>
        {/* 机理证据等级筛选（mechanism_evidence_level 三档，服务端精确过滤） */}
        <div className="flex items-center gap-1">
          <Info className="w-4 h-4 text-[var(--text-muted,#9A9A9F)]" aria-hidden="true" />
          <select
            value={mechEvidenceLevel}
            onChange={(e) => { setMechEvidenceLevel(e.target.value); setPage(1); }}
            className="input w-auto min-w-[130px]"
            aria-label="按机理证据等级筛选"
            title="机理证据等级：机理已有文献记载 / 仅确认功能类别(机理待验证) / 未记录"
          >
            <option value="">全部证据等级</option>
            <option value="LIT_MECHANISM">机理已记载</option>
            <option value="FUNCTION_ONLY">仅确认功能</option>
            <option value="UNKNOWN">未记录</option>
          </select>
        </div>
        {/* 长度筛选 */}
        <div className="flex items-center gap-1">
          <Filter className="w-4 h-4 text-[var(--text-muted,#9A9A9F)]" />
          <input
            type="number"
            value={lenMin}
            onChange={(e) => setLenMin(e.target.value)}
            min={1}
            placeholder="最小残基数"
            aria-label="最小残基数"
            title="按残基数（length 列）过滤，服务端全库生效"
            className="input w-16 text-center text-xs py-1.5"
          />
          <span className="text-[var(--text-muted,#9A9A9F)] text-xs">-</span>
          <input
            type="number"
            value={lenMax}
            onChange={(e) => setLenMax(e.target.value)}
            min={1}
            placeholder="最大残基数"
            aria-label="最大残基数"
            title="按残基数（length 列）过滤，服务端全库生效"
            className="input w-16 text-center text-xs py-1.5"
          />
          <span className="text-xs text-[var(--text-muted,#9A9A9F)]">aa</span>
        </div>
        <Button variant="primary" onClick={doSearch}>
          搜索
        </Button>
        <Button
          variant="secondary"
          onClick={exportCSV}
          disabled={exportLoading}
          className="gap-1.5"
        >
          <Download className="w-4 h-4" />
          {exportLoading ? '导出中…' : '导出'}
        </Button>
        <Button
          variant="outline"
          onClick={() => setShowStructureAnalyzer(!showStructureAnalyzer)}
          className="gap-1.5"
        >
          <Microscope className="w-4 h-4" />
          结构分析
        </Button>
      </div>

      {/* 理化属性范围筛选（8 个可选范围参数，服务端过滤；界面驱动、无硬编码业务逻辑，仅透传用户输入）
          每组两个 number input（min/max）；空串=不过滤（不传该参数），绝不把空串当 0 传后端。
          placeholder 提示后端实测合理范围，仅作提示不强制校验。 */}
      <div className="flex flex-wrap items-center gap-[var(--space-apple-sm)] border border-[var(--border-subtle,rgba(0,0,0,0.06))] rounded-[var(--radius-md,8px)] px-3 py-2.5 bg-[var(--bg-secondary)]">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)]">
          <FlaskConical className="w-4 h-4 text-[var(--text-muted,#9A9A9F)]" aria-hidden="true" />
          理化属性范围
        </span>
        <div className="flex flex-wrap gap-x-5 gap-y-2 items-center">
          {(
            [
              { label: '分子量', unit: 'Da', min: mwMin, max: mwMax, setMin: setMwMin, setMax: setMwMax, ph: '132–5025' },
              { label: '净电荷', unit: '', min: chargeMin, max: chargeMax, setMin: setChargeMin, setMax: setChargeMax, ph: '-6.2–8.0' },
              { label: '等电点', unit: 'pI', min: piMin, max: piMax, setMin: setPiMin, setMax: setPiMax, ph: '2.7–13.2' },
              { label: '疏水性', unit: 'KD', min: hydroMin, max: hydroMax, setMin: setHydroMin, setMax: setHydroMax, ph: '-4.5–4.5' },
            ] as const
          ).map((g) => (
            <div key={g.label} className="flex items-center gap-1">
              <span className="text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] whitespace-nowrap">
                {g.label}
                {g.unit && <span className="opacity-60">({g.unit})</span>}
              </span>
              <input
                type="number"
                value={g.min}
                onChange={(e) => { g.setMin(e.target.value); setPage(1); }}
                placeholder={g.ph}
                aria-label={`${g.label}最小值`}
                className="input w-[74px] text-center text-xs py-1.5"
              />
              <span className="text-[var(--text-muted,#9A9A9F)] text-xs">-</span>
              <input
                type="number"
                value={g.max}
                onChange={(e) => { g.setMax(e.target.value); setPage(1); }}
                placeholder={g.ph}
                aria-label={`${g.label}最大值`}
                className="input w-[74px] text-center text-xs py-1.5"
              />
            </div>
          ))}
        </div>
      </div>

      {/* A2 诚实提示：类型维度仅覆盖文献确证肽，合成肽不分类。
          provenance=all（看全部）时选类型会因合成肽 type 全 NULL 被隐式限成确证肽，需明示。 */}
      {!confirmedOnly && (
        <div className="flex items-start gap-1.5 text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] bg-[var(--bg-secondary)] border border-[var(--border-subtle,rgba(0,0,0,0.06))] rounded-[var(--radius-md,8px)] px-3 py-2">
          <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 opacity-70" aria-hidden="true" />
          <span>
            当前为「看全部」视角：类型维度仅覆盖文献确证肽，合成肽不做类型标注（peptide_type 为空）。
            {selectedPeptideType ? '已选类型，结果将只含该类型的文献确证肽，不含合成肽。' : '选择具体类型后，结果将隐式限定为文献确证肽。'}
          </span>
        </div>
      )}

      {/* 活性类型快速筛选标签 */}
      <div className="flex flex-wrap gap-1.5">
        {activityTypesQuery.data?.activity_types?.slice(0, 8).map((t) => (
          <button
            key={t.type_en}
            onClick={() => {
              setActivityType(activityType === t.type_en ? null : t.type_en);
              setPage(1);
            }}
            className={`px-2.5 py-1 min-h-[44px] inline-flex items-center rounded-[var(--radius-pill)] text-xs font-medium transition-all border ${
              activityType === t.type_en
                ? 'bg-secondary-container text-secondary-main border-[var(--color-secondary)]'
                : 'bg-[var(--bg-secondary)] text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] border-[var(--border-subtle,rgba(0,0,0,0.06))] hover:border-[var(--color-secondary-border)] dark:hover:border-[var(--color-secondary)]'
            }`}
          >
            {t.type_cn} <span className="opacity-60">{t.count}</span>
          </button>
        ))}
      </div>

      {showStructureAnalyzer && (
        <PeptideStructureAnalyzer />
      )}

      <Card className="overflow-hidden">
        {peptideQuery.isError ? (
          <div className="p-16 text-center">
            <div className="flex flex-col items-center gap-2 text-sm text-[var(--color-error-text)]">
              <AlertCircle className="w-6 h-6" aria-hidden="true" />
              <span>数据加载失败，请刷新页面重试</span>
            </div>
          </div>
        ) : peptideQuery.isLoading ? (
          <TableSkeleton />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle,rgba(0,0,0,0.06))]">
                  {[
                    { label: '序列', field: null as SortField | null },
                    { label: '来源蛋白', field: null },
                    { label: '来源类型', field: null },
                    { label: '来源界', field: null },
                    { label: '机理证据', field: null },
                    { label: '活性类型', field: null },
                    { label: '活性值', field: 'activity_value' as SortField },
                    { label: '分子量(Da)', field: 'molecular_weight' as SortField },
                    { label: '净电荷', field: 'net_charge' as SortField },
                    { label: '等电点(pI)', field: 'isoelectric_point' as SortField },
                    { label: '疏水性(KD)', field: 'hydrophobicity' as SortField },
                    { label: '长度(aa)', field: 'sequence' as SortField },
                  ].map(({ label, field }) => (
                    <th
                      key={label}
                      className={`px-3 py-[var(--space-apple-md)] whitespace-nowrap text-left text-xs font-semibold uppercase tracking-wider select-none ${field
                        ? 'cursor-pointer text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-muted,#9A9A9F)] hover:text-[var(--text-primary,#1D1D1F)] dark:hover:text-white'
                        : 'cursor-default text-[var(--text-muted,#9A9A9F)] dark:text-[var(--text-muted,#9A9A9F)] opacity-70'}`}
                      onClick={() => field && toggleSort(field)}
                    >
                      <span className="flex items-center gap-1">
                        {label}
                        {field && <SortIcon field={field} />}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgba(148,163,184,0.08)]">
                {items.map((item: any) => (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedPeptide(item)}
                    className="cursor-pointer hover:bg-[var(--color-secondary-container)]/60 dark:hover:bg-[var(--color-secondary-container)]/20 transition-colors duration-150 group"
                  >
                    <td className="px-3 py-[var(--space-apple-md)] whitespace-nowrap">
                      {/* 序列列：mono 长串是表格被撑到 1891px 的主因之一（实测 410px）。
                          inline-block + max-w + truncate 才能在 auto 表格布局下真正截断
                          （max-w 直接写在 td 上无效）；title 悬停看全文，点击行进详情看完整。 */}
                      <span
                        className="inline-block max-w-[132px] truncate align-bottom font-mono font-medium text-[var(--color-secondary-text)] dark:text-[var(--color-secondary-text)] group-hover:text-[var(--color-secondary-text)] transition-colors"
                        title={item.sequence}
                      >
                        <Highlight text={item.sequence} keyword={keyword} />
                      </span>
                      {/* C1+P1-2：按 traceability 细分证据强度徽章。
                          'doi'=逐条 DOI 确证（最强）/ 'database'=数据库级 APD 背书 /
                          pubmed=PMID 审计。此前 lit+pubmed 同显「文献确证」，
                          无法区分 APD 与逐条 DOI。向后兼容：字段缺失时回退旧 provenance 判定。 */}
                      {(() => {
                        // TODO(i18n): 徽章文案待接入 react-i18next（本组件未接 i18n，先中文）。
                        const prov = item.provenance;
                        let label: string | null = null;
                        if (item.traceability === 'doi') label = '逐条 DOI 确证';
                        else if (item.traceability === 'database') label = '数据库级(APD)';
                        else if (prov === 'pubmed_audited') label = 'PMID 审计';
                        else if (prov === 'literature_confirmed') label = '文献确证';
                        return label
                          ? <Badge variant="success" size="sm" className="ml-1.5">{label}</Badge>
                          : null;
                      })()}
                    </td>
                    <td className="px-3 py-[var(--space-apple-md)] whitespace-nowrap text-[var(--text-primary,#1D1D1F)] dark:text-[var(--text-primary,var(--bg-canvas))]">
                      {/* 来源蛋白列：长蛋白名是表格被撑到 1891px 的另一主因（实测 445px，全表最宽）。
                          同样用 inline-block + max-w + truncate 截断，title 悬停看全称。 */}
                      <span
                        className="inline-block max-w-[150px] truncate align-bottom"
                        title={item.source_protein || '-'}
                      >
                        <Highlight text={item.source_protein || '-'} keyword={keyword} />
                      </span>
                    </td>
                    {/* A4 来源类型列：peptide_type_code → name_cn（types 词表映射）；NULL = 未分类 */}
                    <td className="px-3 py-[var(--space-apple-md)] whitespace-nowrap">
                      <Badge variant="neutral" size="sm">
                        {item.peptide_type_code ? (peptideTypeMap[item.peptide_type_code] || item.peptide_type_code) : '未分类'}
                      </Badge>
                    </td>
                    {/* D2 来源界列：origin_kingdom 受控码 → 中文；NULL = 未标注（未知/非生物，不猜） */}
                    <td className="px-3 py-[var(--space-apple-md)] whitespace-nowrap">
                      {item.origin_kingdom ? (
                        <Badge variant="info" size="sm">
                          {KINGDOM_LABEL[item.origin_kingdom] || item.origin_kingdom}
                        </Badge>
                      ) : (
                        <span className="text-xs text-[var(--text-muted,#9A9A9F)]">未标注</span>
                      )}
                    </td>
                    {/* 机理证据等级列：三档诚实标注；NULL 不猜（显示「未标注」）。
                        LIT_MECHANISM=机理已记载(success) / FUNCTION_ONLY=仅确认功能(neutral) / UNKNOWN=未记录 */}
                    <td className="px-3 py-[var(--space-apple-md)] whitespace-nowrap">
                      {item.mechanism_evidence_level ? (
                        <Badge
                          variant={
                            item.mechanism_evidence_level === 'LIT_MECHANISM'
                              ? 'success'
                              : item.mechanism_evidence_level === 'FUNCTION_ONLY'
                                ? 'neutral'
                                : 'neutral'
                          }
                          size="sm"
                        >
                          {MECH_EVIDENCE_LABEL[item.mechanism_evidence_level] || item.mechanism_evidence_level}
                        </Badge>
                      ) : (
                        <span className="text-xs text-[var(--text-muted,#9A9A9F)]">未标注</span>
                      )}
                    </td>
                    <td className="px-3 py-[var(--space-apple-md)] whitespace-nowrap">
                      {/* 活性类型列：长中文标签（如「降血糖（DPP-IV 抑制）」）实测 187px，
                          用 max-w + truncate 截断徽章，title 悬停看全称。 */}
                      <span
                        className="inline-block max-w-[118px] truncate align-bottom"
                        title={activityTypeMap[item.activity_type || ''] || item.activity_type || '-'}
                      >
                        <Badge variant={ACTIVITY_COLORS[item.activity_type || ''] || 'neutral'} size="sm">
                          {activityTypeMap[item.activity_type || ''] || item.activity_type || '-'}
                        </Badge>
                      </span>
                    </td>
                    <td className="px-3 py-[var(--space-apple-md)] whitespace-nowrap text-center">
                      {(() => {
                        // 诚实展示：优先 activity_display；measure_type 非 UNSPECIFIED/null 才显示 label 前缀；
                        // needs_review 标「待复核」。绝不把 UNSPECIFIED 显示成 IC50。
                        const ra = resolveActivity(item);
                        const valueText = item.activity_value != null ? ra.display : '-';
                        return (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="font-mono text-xs">{valueText}</span>
                            {ra.needsReview && (
                              <Badge variant="warning" size="sm" className="ml-0.5">待复核</Badge>
                            )}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="px-3 py-[var(--space-apple-md)] whitespace-nowrap text-center">
                      <span className="font-mono text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)]">
                        {item.molecular_weight?.toFixed(1) || '-'}
                      </span>
                    </td>
                    {/* 理化三列：净电荷(2位)/等电点(2位)/疏水性(3位)；NULL→「—」诚实表示未知，绝不渲染成 0 */}
                    <td className="px-3 py-[var(--space-apple-md)] whitespace-nowrap text-center">
                      <span className="font-mono text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)]">
                        {fmtPhysico(item.net_charge, 2)}
                      </span>
                    </td>
                    <td className="px-3 py-[var(--space-apple-md)] whitespace-nowrap text-center">
                      <span className="font-mono text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)]">
                        {fmtPhysico(item.isoelectric_point, 2)}
                      </span>
                    </td>
                    <td className="px-3 py-[var(--space-apple-md)] whitespace-nowrap text-center">
                      <span className="font-mono text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)]">
                        {fmtPhysico(item.hydrophobicity, 3)}
                      </span>
                    </td>
                    <td className="px-3 py-[var(--space-apple-md)] whitespace-nowrap text-center">
                      <span className="font-mono text-xs text-[var(--text-secondary,#6E6E73)] dark:text-[var(--text-secondary,#A1A1A6)]">
                        {item.sequence?.length ?? '-'}
                      </span>
                      {/* D4 链长分级徽章（后端派生 chain_length_class；NULL=未知残基数不显示） */}
                      {item.chain_length_class && (
                        <Badge variant="neutral" size="sm" className="ml-1.5">
                          {CHAIN_LEN_LABEL[item.chain_length_class] || item.chain_length_class}
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {items.length === 0 && !peptideQuery.isLoading && (
          <div className="p-16 text-center">
            <Dna className="w-10 h-10 mx-auto mb-[var(--space-apple-sm)] opacity-30" />
            <div className="text-[var(--text-muted,#9A9A9F)] text-sm">
              {keyword || activityType || lenMin || lenMax || selectedPeptideType || chainLengthClass || hasPhysicoFilter ? '未找到匹配结果' : '请输入关键词搜索活性肽数据'}
            </div>
          </div>
        )}
      </Card>

      {Math.ceil(total / 20) > 1 && (
        <Pagination currentPage={page} totalPages={Math.ceil(total / 20)} onPageChange={setPage} />
      )}

      <Modal
        open={!!selectedPeptide}
        onClose={() => setSelectedPeptide(null)}
        title={selectedPeptide?.sequence ?? ''}
        size="lg"
      >
        {selectedPeptide && <PeptideDetailContent peptide={selectedPeptide} />}
      </Modal>
    </div>
  );
}
