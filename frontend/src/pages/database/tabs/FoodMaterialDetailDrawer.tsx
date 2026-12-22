/**
 * 食品原料详情抽屉
 *
 * 右侧滑出面板，分区展示食品原料全字段：
 * 身份 / 分类 / 功效 / 安全 / 法规 / 药代 / 成分 / 描述。
 *
 * 设计：项目无现成 Drawer/Sheet，这里用 React Portal + 固定定位实现右侧抽屉，
 * 遵循 Apple 设计规范间距/圆角令牌（--space-apple-* / --radius-Apple-*）。
 * 合规徽章：regulatory.status 有值按值显示；空 → 「状态未知·待评估」中性徽章。
 */
import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Badge, Button,
} from '@/components/ui';
import {
  X, Star, AlertTriangle, ShieldCheck, FlaskConical, Leaf, Pill,
  Scale, Info, ClipboardCheck, Dna, ExternalLink, ChevronDown, ChevronRight, Copy, Check,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { getFoodMaterial, type FoodMaterialDetail, type BioactivePeptide } from '../../../api/searchNew';
import { useAuthStore } from '@/stores/auth';
import { resolveMediaUrl } from '@/utils/mediaUrl';
import FoodMaterialReviewPanel from './FoodMaterialReviewPanel';

interface FoodMaterialDetailDrawerProps {
  open: boolean;
  materialId: number | null;
  onClose: () => void;
  /** 当前原料是否已收藏（由父组件的 Pantry 状态驱动） */
  isFavorited: boolean;
  /** 收藏/取消收藏（乐观更新由父组件处理） */
  onToggleFavorite: (id: number) => void;
  favoriteLoading?: boolean;
}

/** 把后端可能为 string / string[] / object[] / null 的字段归一为字符串数组 */
function asArray(value: unknown): string[] {
  if (value == null) return [];
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (typeof item === 'string') return item;
      if (typeof item === 'number') return String(item);
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        const label = obj.name ?? obj.text ?? obj.title ?? obj.value;
        return label != null ? String(label) : '';
      }
      return String(item);
    }).filter((s) => s !== '');
  }
  if (typeof value === 'string') {
    // 长字符串按常见分隔符拆分
    return value
      .split(/[;；,，、\n]+/)
      .map((s) => s.trim())
      .filter((s) => s !== '');
  }
  return [String(value)];
}

/** 单值文本：null/undefined/空串 → '—' */
function text(value: unknown): string {
  if (value == null) return '—';
  const s = String(value).trim();
  return s === '' ? '—' : s;
}

/** 数组字段：空数组 → '无' */
function arrayText(value: unknown): string {
  const arr = asArray(value);
  return arr.length === 0 ? '无' : arr.join('、');
}

/**
 * 安全字段（禁忌/相互作用）专用：空数组 → 中性「暂无记录·尚未系统评估」。
 * 不复用 arrayText 的肯定式「无」——空数组只代表「未记录/尚未系统评估」，
 * 不等于「确认无相互作用」。其余字段（别名/批准地区）仍用 arrayText。
 */
function safetyArrayNode(value: unknown): React.ReactNode {
  const arr = asArray(value);
  if (arr.length === 0) {
    return <span className="text-muted-foreground font-normal">暂无记录·尚未系统评估</span>;
  }
  return arr.join('、');
}

/**
 * 拆分成分字符串末尾的引用方括号：名称 + "[...]" 引用部分。
 * 例："牛源...胶原蛋白肽（...）[PMID 38235711]" → name="牛源...胶原蛋白肽（...）", citation="PMID 38235711"
 * 无末尾方括号时整串作为名称，citation 为 null。
 */
function splitCitation(ing: string): { name: string; citation: string | null } {
  const m = ing.match(/^(.*?)\s*\[(.+)\]$/);
  if (m) return { name: m[1], citation: m[2] };
  return { name: ing, citation: null };
}

/**
 * 拆分单条功效为「核心名 + 证据限定语」。
 * 后端 effects 为文献级长句，常带括号证据限定（如
 * 「膝关节骨关节炎疼痛/功能改善（单项五臂人体RCT·特定牛源胶原肽产品·需重复验证）」）。
 * 抽屉需完整保留证据限定语（承载证据等级信息），仅做布局拆分：
 * 核心名突出显示，括号限定语作弱化子行自然换行，避免整句挤成一行溢出。
 * 纯展示层拆分，不改动/编造功效内容；无括号时 qualifier 为空串。
 */
function splitEffectDetail(effect: string): { core: string; qualifier: string } {
  const s = effect.trim();
  const parenIdx = s.search(/[（(]/);
  if (parenIdx < 0) return { core: s, qualifier: '' };
  const core = s.slice(0, parenIdx).trim();
  const qualifier = s.slice(parenIdx).trim();
  return { core, qualifier };
}

/** 分区容器 */
const Section: React.FC<{
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, icon, children }) => (
  <div className="mb-[var(--space-apple-md)]">
    <div className="flex items-center gap-1.5 mb-[var(--space-apple-sm)]">
      {icon}
      <span className="text-sm font-semibold">{title}</span>
    </div>
    <div className="rounded-[var(--radius-Apple-sm)] border border-border p-[var(--space-apple-md)] bg-background/50">
      {children}
    </div>
  </div>
);

/** 信息行 */
const InfoRow: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div className="flex justify-between gap-4 py-1.5 border-b border-border/50 text-sm last:border-b-0">
    <span className="text-muted-foreground shrink-0">{label}</span>
    <span className="font-medium text-right break-words">{value}</span>
  </div>
);

/** 字段非空（排除 null/undefined/空串） */
function hasValue(v: unknown): boolean {
  return v !== null && v !== undefined && String(v).trim() !== '';
}

/**
 * 单条已确证活性肽卡片。诚实展示：字段为 None 就不渲染那一项，不臆造。
 * name 多为 NULL（后端已回退为 sequence）；序列为三字母码原样显示；
 * DOI 渲染为可点链接 https://doi.org/<doi>。
 */
const PeptideItem: React.FC<{ peptide: BioactivePeptide }> = ({ peptide }) => {
  const displayName = hasValue(peptide.name) ? String(peptide.name) : String(peptide.sequence ?? '未知肽');
  const doi = hasValue(peptide.literature_doi) ? String(peptide.literature_doi) : null;
  const sourceParts = [peptide.source_protein, peptide.source_organism].filter(hasValue).join(' · ');

  return (
    <div className="rounded-[var(--radius-Apple-sm)] border border-border p-[var(--space-apple-sm)] bg-background/40">
      {/* 标题行：肽名 + 证据强度徽章（P1-2：此列表仅 lit_confirmed，按 traceability 细分
          逐条 DOI 确证 vs 数据库级(APD)背书；字段缺失时回退旧「文献确证」，向后兼容） */}
      <div className="flex items-center gap-2 flex-wrap mb-1">
        <span className="text-sm font-semibold">{displayName}</span>
        {(() => {
          // TODO(i18n): 徽章文案待接入 react-i18next（本组件未接 i18n，先中文）。
          let label = '文献确证';
          if (peptide.traceability === 'doi') label = '逐条 DOI 确证';
          else if (peptide.traceability === 'database') label = '数据库级(APD)';
          return <Badge variant="success">{label}</Badge>;
        })()}
      </div>

      {/* 序列（三字母码原样） */}
      {hasValue(peptide.sequence) && (
        <InfoRow label="序列" value={<code className="font-mono text-xs">{String(peptide.sequence)}</code>} />
      )}
      {/* 食源 */}
      {hasValue(sourceParts) && <InfoRow label="食源" value={sourceParts} />}
      {/* 活性 */}
      {(hasValue(peptide.activity_type) || hasValue(peptide.activity_detail)) && (
        <InfoRow
          label="活性"
          value={[peptide.activity_type, peptide.activity_detail].filter(hasValue).join('：')}
        />
      )}
      {/* 机制 */}
      {hasValue(peptide.mechanism_of_action) && (
        <InfoRow label="机制" value={String(peptide.mechanism_of_action)} />
      )}
      {/* DOI 溯源 */}
      {doi && (
        <div className="flex justify-between gap-4 py-1.5 text-sm">
          <span className="text-muted-foreground shrink-0">DOI</span>
          <span className="inline-flex items-center gap-1 text-right">
            <a
              href={`https://doi.org/${encodeURIComponent(doi)}`}
              target="_blank"
              rel="noreferrer"
              className="text-primary hover:underline break-all inline-flex items-center gap-1"
            >
              {doi}
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
            <CopyButton value={doi} label={`DOI ${doi}`} />
          </span>
        </div>
      )}
    </div>
  );
};

/** 原料图片：直接用 detail.image_url，加载失败/缺失时优雅降级为占位图标（不破图） */
const MaterialImage: React.FC<{ src?: string | null; alt: string }> = ({ src, alt }) => {
  const [error, setError] = useState(false);
  if (!src || error) {
    return (
      <div className="w-14 h-14 shrink-0 rounded-[var(--radius-Apple-sm)] border border-border bg-muted/40 flex items-center justify-center text-muted-foreground" title={alt}>
        <Leaf className="h-5 w-5" />
      </div>
    );
  }
  return (
    <img
      src={resolveMediaUrl(src)}
      alt={alt}
      loading="lazy"
      onError={() => setError(true)}
      className="w-14 h-14 shrink-0 rounded-[var(--radius-Apple-sm)] border border-border object-cover"
    />
  );
};

/** PMID 链接：复用 DOI 链接视觉（小号 text-primary 链接 + ExternalLink 图标）+ 复制按钮 */
const PMIDLink: React.FC<{ id: string }> = ({ id }) => (
  <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
    <a
      href={`https://pubmed.ncbi.nlm.nih.gov/${id}/`}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-0.5 text-primary hover:underline text-xs"
    >
      PMID {id}
      <ExternalLink className="h-3 w-3 shrink-0" />
    </a>
    <CopyButton value={id} label={`PMID ${id}`} />
  </span>
);

/**
 * 单条活性成分列表项。诚实展示：名称正常字重自然换行（不做 chip），
 * 末尾 [PMID x; y] 引用拆出为可点 PubMed 外链；非 PMID 引用文本（如 DOI）保留为弱化纯文本。
 */
const IngredientItem: React.FC<{ ing: string }> = ({ ing }) => {
  const { name, citation } = splitCitation(ing);
  const pmids = citation
    ? Array.from(new Set(citation.match(/\b(\d{6,8})\b/g) ?? []))
    : [];
  // 从引用中剔除已渲染为 PMID 链接的编号，剩余（如 DOI）保留为弱化纯文本
  let leftover = citation ?? '';
  for (const id of pmids) {
    leftover = leftover.replace(new RegExp(`(PMID\\s*)?\\b${id}\\b`, 'g'), '');
  }
  leftover = leftover.replace(/[;；,，、]+/g, ' ').replace(/\s+/g, ' ').trim();

  return (
    <li className="text-sm leading-relaxed break-words">
      <span className="font-normal">{name.trim() || ing}</span>
      {(pmids.length > 0 || leftover !== '') && (
        <span className="ml-1.5 inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 align-baseline">
          {pmids.map((id) => (
            <PMIDLink key={id} id={id} />
          ))}
          {leftover !== '' && (
            <span className="text-xs text-muted-foreground">{leftover}</span>
          )}
        </span>
      )}
    </li>
  );
};

/** 法规状态 → 徽章 variant */
function regulatoryBadge(status: string | undefined): { label: string; variant: 'success' | 'warning' | 'destructive' | 'info' | 'neutral' } {
  if (!status || status.trim() === '') {
    return { label: '状态未知·待评估', variant: 'neutral' };
  }
  const s = status.toLowerCase();
  if (s.includes('禁') || s.includes('未批准') || s.includes('banned') || s.includes('prohibited') || s.includes('rejected')) {
    return { label: status, variant: 'destructive' };
  }
  if (s.includes('合规') || s.includes('批准') || s.includes('enabled') || s.includes('approved') || s.includes('legal')) {
    return { label: status, variant: 'success' };
  }
  if (s.includes('评估') || s.includes('pending') || s.includes('review')) {
    return { label: status, variant: 'warning' };
  }
  return { label: status, variant: 'info' };
}

/**
 * 审校状态 → 徽章 variant（镜像 regulatoryBadge 的「状态→variant」映射）。
 * 提升为头部徽章（而非埋在页脚的灰字），让审校状态一眼可见：
 * pending/待 → warning；approved/通过 → success；rejected/驳回 → destructive；其余 → neutral。
 */
function reviewStatusBadge(reviewStatus: string | undefined | null): { label: string; variant: 'success' | 'warning' | 'destructive' | 'neutral' } {
  if (!reviewStatus || reviewStatus.trim() === '') {
    return { label: '未审校', variant: 'neutral' };
  }
  const s = reviewStatus.toLowerCase();
  if (s.includes('驳回') || s.includes('rejected') || s.includes('reject')) {
    return { label: reviewStatus, variant: 'destructive' };
  }
  if (s.includes('通过') || s.includes('approved') || s.includes('approve')) {
    return { label: reviewStatus, variant: 'success' };
  }
  if (s.includes('待') || s.includes('pending')) {
    return { label: reviewStatus, variant: 'warning' };
  }
  return { label: reviewStatus, variant: 'neutral' };
}

/**
 * 毒性等级 → 徽章。诚实化处理：「无毒」多为历史导入的默认值（非真实毒性评估），
 * 渲染为中性灰 + 显式标注「默认值·未评估」，不伪装成绿色「安全通过」；
 * 「小毒」「有毒」是真实评估，保留 warning 警示色以保持视觉区分。
 */
function toxicityBadge(toxicityClass: unknown): React.ReactNode {
  if (!hasValue(toxicityClass)) return '—';
  const value = String(toxicityClass).trim();
  if (value === '无毒') {
    return (
      <Badge variant="neutral" title="默认值·未经毒性评估（历史导入默认，非毒性评估结论）">
        无毒（默认值·未评估）
      </Badge>
    );
  }
  // 小毒 / 有毒 / 其他真实评估值 → warning 警示色
  return <Badge variant="warning">{value}</Badge>;
}

/* ── 骨架屏（加载态）──
   用 --skeleton-* 令牌绘制与真实布局同构的占位块（头图+标题 / 若干分区），
   保持阅读框架、避免加载完成后布局跳动。纯装饰，对读屏隐藏。 */
const SkeletonBlock: React.FC<{ className?: string }> = ({ className }) => (
  <div aria-hidden="true" className={cn('fm-skeleton rounded-[var(--radius-Apple-sm)]', className)} />
);

const DetailSkeleton: React.FC = () => (
  <div className="space-y-[var(--space-apple-md)]">
    {/* 头部骨架：缩略图 + 标题 + 副标题 */}
    <div className="flex items-start gap-3">
      <SkeletonBlock className="w-14 h-14 shrink-0" />
      <div className="flex-1 space-y-2 pt-1">
        <SkeletonBlock className="h-4 w-2/5" />
        <SkeletonBlock className="h-3 w-1/3" />
      </div>
    </div>
    {/* 若干分区骨架：每区一个小标题 + 两行信息行 */}
    {[0, 1, 2, 3].map((i) => (
      <div key={i} className="rounded-[var(--radius-Apple-sm)] border border-border p-[var(--space-apple-md)] bg-background/50">
        <SkeletonBlock className="h-3 w-24 mb-3" />
        <div className="space-y-2.5">
          <div className="flex justify-between gap-4">
            <SkeletonBlock className="h-3 w-16" />
            <SkeletonBlock className="h-3 flex-1 max-w-[60%]" />
          </div>
          <div className="flex justify-between gap-4">
            <SkeletonBlock className="h-3 w-20" />
            <SkeletonBlock className="h-3 flex-1 max-w-[50%]" />
          </div>
        </div>
      </div>
    ))}
  </div>
);

/* ── 剪贴板复制（溯源标识复用：DOI / PMID）── */
/** 复制文本：优先 Clipboard API，非安全上下文回退到隐藏 textarea（document.execCommand）。 */
async function copyToClipboard(value: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    /* fall through to legacy path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/**
 * 图标式复制按钮 + 瞬态「已复制」确认（约 1.2s 后淡出）。
 * 溯源标识（DOI/PMID）是高复用意图，复制比跳转外链更高频，故并列提供。
 * 24px 视觉高度 + 透明 `before:-inset-2` 命中区扩到 ~44px（对齐搜索面板同一控件的触控目标做法），
 * 贴在紧凑文本旁不撑破行高，但点击/触控范围达到 WCAG 2.5.5 的 44×44。
 */
const CopyButton: React.FC<{ value: string; label: string }> = ({ value, label }) => {
  const [copied, setCopied] = useState(false);
  const timerRef = React.useRef<number | null>(null);
  useEffect(() => () => {
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
  }, []);
  const onCopy = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const ok = await copyToClipboard(value);
    if (!ok) return;
    setCopied(true);
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1200);
  };
  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label={copied ? `已复制${label}` : `复制${label}`}
      title={copied ? '已复制' : `复制${label}`}
      className={cn(
        'relative inline-flex items-center gap-0.5 h-6 px-1 rounded align-middle',
        'before:content-[\'\'] before:absolute before:-inset-2',
        'text-muted-foreground hover:text-foreground hover:bg-muted/60',
        'transition-colors active:scale-[0.97]',
        'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
      )}
    >
      {copied
        ? <Check className="h-3 w-3 text-success" aria-hidden="true" />
        : <Copy className="h-3 w-3" aria-hidden="true" />}
      <span
        aria-live="polite"
        className={cn(
          'text-xs leading-none transition-opacity duration-[var(--duration-apple-normal)]',
          copied ? 'text-success opacity-100' : 'opacity-0 w-0 overflow-hidden',
        )}
      >
        {copied ? '已复制' : ''}
      </span>
    </button>
  );
};

/**
 * 平滑展开/折叠（CSS grid-rows 0fr→1fr 技巧）。
 * 替代 `{open && …}` 的瞬时挂载/卸载，消除高度突变的 reflow 跳动。
 * 关闭时内容用 visibility:hidden 移出 Tab 焦点序与读屏树（避免隐藏可聚焦 DOI 链接）。
 * reduced-motion：由全局 environment.css 归零时长 + 此处 motion-reduce:transition-none 双保险 → 立即展开/折叠。
 *
 * Micro-timing note: duration-[180ms] is a deliberate literal, NOT a missed token. It sits
 * between --duration-apple-fast (100ms) and --duration-apple-normal (200ms), and matches the
 * sibling FoodMaterialReviewPanel's AnimatedCollapse for cross-drawer consistency. No token
 * exists for 180ms and 200ms reads slightly sluggish on a height-collapse, so the literal is
 * kept intentionally aligned across both drawers.
 */
const AnimatedCollapse: React.FC<{ open: boolean; children: React.ReactNode }> = ({ open, children }) => (
  <div
    className="grid transition-[grid-template-rows] duration-[180ms] [transition-timing-function:var(--ease-out)] motion-reduce:transition-none"
    style={{ gridTemplateRows: open ? '1fr' : '0fr' }}
    aria-hidden={!open}
  >
    <div
      className="min-h-0 overflow-hidden"
      style={{ visibility: open ? 'visible' : 'hidden' }}
    >
      {children}
    </div>
  </div>
);

/** 是否为「真实评估」的毒性等级（排除「无毒」这一历史导入默认值·未评估） */
function hasRealToxicity(toxicityClass: unknown): boolean {
  if (!hasValue(toxicityClass)) return false;
  return String(toxicityClass).trim() !== '无毒';
}

/**
 * P1-1 安全优先 IA：置顶安全性摘要横幅（消费类产品安全信息先行）。
 * 仅在有禁忌/相互作用/真实评估毒性时出现；warning 色以锚定「安全性」分区，
 * 点击平滑滚动到该分区。计数口径与下方「安全性」分区逐字一致（不臆造）。
 */
const SafetyBanner: React.FC<{
  contraindications: number;
  interactions: number;
  toxicityClass: unknown;
  onJump: () => void;
}> = ({ contraindications, interactions, toxicityClass, onJump }) => {
  const showToxicity = hasRealToxicity(toxicityClass);
  if (contraindications === 0 && interactions === 0 && !showToxicity) return null;
  return (
    <button
      type="button"
      onClick={onJump}
      className={cn(
        'w-full flex items-start gap-2 text-left mb-[var(--space-apple-md)]',
        'rounded-[var(--radius-Apple-sm)] border border-warning/30 bg-warning/5 px-[var(--space-apple-sm)] py-2.5',
        'transition-colors hover:bg-warning/10',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      )}
    >
      <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
      <span className="flex-1 min-w-0 text-sm text-warning">
        <span className="font-semibold">安全性提示</span>
        <span className="ml-1.5">
          {contraindications > 0 && <>禁忌 {contraindications} 项</>}
          {contraindications > 0 && interactions > 0 && <> · </>}
          {interactions > 0 && <>相互作用 {interactions} 项</>}
          {showToxicity && <> · 毒性：{String(toxicityClass)}</>}
        </span>
      </span>
      <span className="text-xs text-warning shrink-0 mt-0.5">查看 ↓</span>
    </button>
  );
};

/* ── S2 焦点陷阱辅助（依赖无关）── */
/** 收集抽屉面板内可聚焦元素，用于 Tab 循环。不含 visibility 过滤：抽屉打开时内容均可见，
 * 且审校子面板是独立 portal 兄弟节点，不在本面板内。 */
function getDrawerFocusables(panel: HTMLElement): HTMLElement[] {
  const selector =
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(panel.querySelectorAll<HTMLElement>(selector));
}

/* ── M1 代表性效力（IC50 等浓度）解析 ── */
interface PeptidePotency {
  /** 基数（"10.54±1.38" 取 10.54） */
  value: number;
  /** 原始单位串（如 μM / mM / %），取自数据本身 */
  unit: string;
  /** 是否摩尔浓度（仅这类可安全做「越低越强」比较） */
  isMolar: boolean;
  /** 换算到 μM 的数值（仅摩尔浓度，仅用于组内比较；非摩尔为 null） */
  toMicroMolar: number | null;
  /** 展示串：沿用原始基数+单位，不伪造换算后的展示值 */
  display: string;
}

/** 摩尔浓度单位 → μM 换算系数。用 \u 转义 μ 的两种编码（U+03BC 希腊 mu / U+00B5 微符号）
 * 加 ASCII u，避免源码字节编码差异导致漏匹配；大小写不敏感。 */
function molarFactor(unit: string): number | null {
  const u = unit.trim();
  if (/^nM$/i.test(u)) return 0.001;
  if (/^[\u03BC\u00B5u]M$/i.test(u)) return 1;
  if (/^mM$/i.test(u)) return 1000;
  return null;
}

/** 从 activity_detail 文本解析效力值。只取首个数字基数（处理 "10.54±1.38"、"IC50=10.54 μM"），
 * 再识别单位。非摩尔单位（%、mg/mL 等）标记 isMolar=false——其「越低越强」方向不保证
 * （如 % 抑制率越高越强），交由调用方省略摘要，不做跨单位/反向比较。 */
function parsePeptidePotency(detail: unknown): PeptidePotency | null {
  if (!hasValue(detail)) return null;
  const s = String(detail).trim();
  const num = s.match(/-?\d+(?:\.\d+)?/);
  if (!num) return null;
  const value = parseFloat(num[0]);
  if (!Number.isFinite(value)) return null;
  const unitMatch = s.match(/(nM|[\u03BC\u00B5u]M|mM|mg\/mL|[\u03BC\u00B5u]g\/mL|mg\/L|g\/L|ng\/mL|%)/);
  const unit = unitMatch ? unitMatch[1] : '';
  const factor = unit ? molarFactor(unit) : null;
  const isMolar = factor != null;
  return {
    value,
    unit,
    isMolar,
    toMicroMolar: isMolar ? value * (factor as number) : null,
    display: unit ? `${num[0]}${unit}` : num[0],
  };
}

/** 折叠组头代表性效力摘要：仅当组内「所有」可解析效力都是摩尔浓度时，返回最强（最低浓度）值。
 * 归一化策略：μM/mM/nM 同属摩尔浓度，比较时统一换算到 μM（mM×1000、nM×0.001）取最小，
 * 但展示沿用该肽原始基数+单位（不把 mM 伪造显示成 μM）。
 * 只要组内出现非摩尔单位（%、mg/mL 等），或无法解析——返回 null，只显计数，
 * 避免跨单位（% vs μM vs mg/mL）误导性比较。宁可少显示，也不错显示。 */
function summarizePeptidePotency(peptides: BioactivePeptide[]): string | null {
  const potencies = peptides
    .map((p) => parsePeptidePotency(p.activity_detail))
    .filter((x): x is PeptidePotency => x !== null);
  if (potencies.length === 0) return null;
  if (!potencies.every((p) => p.isMolar)) return null;
  let best = potencies[0];
  for (const p of potencies.slice(1)) {
    if ((p.toMicroMolar ?? Infinity) < (best.toMicroMolar ?? Infinity)) best = p;
  }
  return best.display;
}

const FoodMaterialDetailDrawer: React.FC<FoodMaterialDetailDrawerProps> = ({
  open,
  materialId,
  onClose,
  isFavorited,
  onToggleFavorite,
  favoriteLoading = false,
}) => {
  // 「展开全部成分」按原料记忆；切换原料时自动回落为折叠（派生值，无需 effect）
  const [expandedState, setExpandedState] = useState<{ id: number | null; expanded: boolean }>({ id: null, expanded: false });
  const showAllIngredients = expandedState.id === materialId ? expandedState.expanded : false;
  const toggleAllIngredients = () => setExpandedState({ id: materialId, expanded: !showAllIngredients });
  const [reviewOpen, setReviewOpen] = useState(false);
  // P0-1 退出动画：`closing=true` 后面板播放滑出/遮罩淡出，onAnimationEnd（或超时兜底）
  // 才回调真正的 onClose → 父组件把 open 置 false → 本组件卸载。Esc / 点击遮罩 / 关闭按钮
  // 一律走 requestClose（进入 closing 流程），不再瞬时卸载。
  const [closing, setClosing] = useState(false);
  // S2 焦点管理 refs：面板根（Tab 陷阱范围）+ 打开抽屉前的触发元素（关闭时还给焦点）
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const previouslyFocusedRef = React.useRef<HTMLElement | null>(null);
  // onClose 可能是父组件每次渲染新建的箭头函数，用 ref 持有最新引用，
  // 让退出动画的超时兜底 / onAnimationEnd 处理器保持稳定，不因依赖变化重置定时器。
  const onCloseRef = React.useRef<() => void>(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  /** 关闭入口（关闭按钮 / Esc / 点击遮罩）：进入 closing 退出动画流程 */
  const requestClose = useCallback(() => {
    setClosing(true);
  }, []);

  // 重新打开时复位 closing（关闭后 open=false 卸载；再次 open=true 时确保从进入动画开始）
  useEffect(() => {
    if (open) setClosing(false);
  }, [open]);

  // 退出动画超时兜底：若 onAnimationEnd 未触发（极端情况），到点强制回调 onClose 卸载。
  // 260ms 略大于面板退出时长（200ms），正常路径 onAnimationEnd 会先触发。
  useEffect(() => {
    if (!closing) return undefined;
    const t = window.setTimeout(() => onCloseRef.current(), 260);
    return () => window.clearTimeout(t);
  }, [closing]);

  // 面板退出动画结束 → 回调 onClose 真正卸载。scrim 淡出更快（150ms < 200ms），
  // 故只以「面板」为卸载触发器；scrim 结束事件不挂卸载，避免提前切断面板滑出。
  // animationend 会从子元素冒泡（如骨架屏 shimmer），故仅当事件目标是面板本身
  // （滑出动画所在元素）时才卸载，且仅在 closing 态（进入动画结束时 closing=false 不触发）。
  // ⚠️ 必须在下方 `if (!open…) return null` 之前声明（hooks 规则）：否则关闭态提前返回
  // 会跳过本 hook，导致"关闭→打开"两次渲染 hook 数量不一致（Rendered more hooks 报错）。
  const handlePanelAnimationEnd = useCallback((e: React.AnimationEvent<HTMLDivElement>) => {
    if (!closing) return;
    if (e.target !== e.currentTarget) return;
    onCloseRef.current();
  }, [closing]);

  // P1-1：安全横幅 → 锚点滚动到「安全性」分区（reduced-motion 下立即跳转）。
  // ⚠️ 同样必须在 `if (!open…) return null` 之前声明（hooks 规则，见上）。
  const safetySectionId = 'fm-drawer-safety';
  const scrollToSafety = useCallback(() => {
    const el = document.getElementById(safetySectionId);
    if (!el) return;
    const reduce = typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, []);
  // 已确证活性肽：按活性类型分组的展开状态（默认全部折叠，仅显示计数）。
  // 用 activity_type 文本作为 key；切换原料时不重置——分组本就随 detail 变化重建。
  const [expandedPeptideGroups, setExpandedPeptideGroups] = useState<Set<string>>(new Set());
  const togglePeptideGroup = (activity: string) => {
    setExpandedPeptideGroups((prev) => {
      const next = new Set(prev);
      if (next.has(activity)) next.delete(activity); else next.add(activity);
      return next;
    });
  };

  // 专家审校入口：仅 admin / formulator 可见（与后端 PUT 权限一致）
  const user = useAuthStore((s) => s.user);
  const reviewRole = (user?.role ?? '').toLowerCase();
  const canReview = reviewRole === 'admin' || reviewRole === 'formulator';

  const {
    data: detail,
    isLoading,
    isError,
    error,
  } = useQuery<FoodMaterialDetail, Error>({
    queryKey: ['foodMaterial', materialId],
    queryFn: () => getFoodMaterial(materialId as number),
    enabled: open && materialId != null,
  });

  // ── S2 焦点管理（WCAG 2.4.3 / 4.1.2）──
  // 打开：记录触发元素，把焦点移入抽屉（优先关闭按钮，回退首个可聚焦元素/面板根）；
  // 关闭或卸载：把焦点还给触发元素。cleanup 成对移除/还原，StrictMode 双挂载安全。
  useEffect(() => {
    if (!open) return undefined;
    previouslyFocusedRef.current = (document.activeElement as HTMLElement) ?? null;
    const panel = panelRef.current;
    if (panel) {
      const closeBtn = panel.querySelector<HTMLElement>('button[aria-label="关闭"]');
      if (closeBtn) {
        closeBtn.focus();
      } else {
        const focusables = getDrawerFocusables(panel);
        (focusables[0] ?? panel).focus();
      }
    }
    return () => {
      const prev = previouslyFocusedRef.current;
      if (prev && typeof prev.focus === 'function') prev.focus();
      previouslyFocusedRef.current = null;
    };
  }, [open]);

  // Esc 关闭 + Tab 焦点陷阱：Tab/Shift+Tab 在抽屉可聚焦元素间循环，不逃逸到背景页。
  // 审校子面板打开时（reviewOpen，它在 body 上置 data-review-panel-open）本抽屉彻底让位：
  // Esc 不误关主抽屉、Tab 不在已被审校遮罩遮挡的本面板内循环焦点——
  // 两个分支都先读 reviewOpen 信号，交由审校子面板自身的焦点管理接管。
  // Esc 走 requestClose → 播放退出动画后再卸载（P0-1），不再瞬时关闭。
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (reviewOpen) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestClose();
        return;
      }
      if (e.key === 'Tab') {
        if (reviewOpen || document.body.hasAttribute('data-review-panel-open')) return;
        const panel = panelRef.current;
        if (!panel) return;
        const focusables = getDrawerFocusables(panel);
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        const inPanel = active != null && panel.contains(active);
        if (e.shiftKey) {
          if (active === first || !inPanel) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !inPanel) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, reviewOpen, requestClose]);

  // 打开时锁定 body 滚动：还原「进入前的」overflow 值而非盲目置 ''，
  // StrictMode 双挂载下每次 mount 记录、cleanup 还原同一值，成对抵消。
  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  if (!open || materialId == null) return null;

  const reg = regulatoryBadge(detail?.regulatory?.status);
  // 审校状态：detail 来自 useQuery（early-return 之前），此处仅为派生 plain const，不含 hook。
  const reviewStatus = detail?.review_status;
  const reviewBadge = reviewStatusBadge(reviewStatus);
  // 已审校 = 审校结论为 approved/通过。verdict-exact：只有 approved 才算「已审校」，
  // needs_revision / rejected 均不算（否则驳回的原料会同时显示绿色「已审校」与头部「驳回」，
  // 自相矛盾且涉及安全信息）。受控词表为 pending/approved/needs_revision/rejected。
  const isReviewed =
    String(reviewStatus).toLowerCase() === 'approved' ||
    /approved|通过/i.test(String(reviewStatus));
  const ingredients = asArray(detail?.active_ingredients);
  const INGREDIENT_PREVIEW = 6;
  // P2-2：始终渲染前 N 条预览，「展开全部」的其余项放入 AnimatedCollapse 平滑展开（消除高度突跳）
  const shownIngredients = ingredients.slice(0, INGREDIENT_PREVIEW);
  const restIngredients = ingredients.slice(INGREDIENT_PREVIEW);

  // 功效 / 适应症：归一为数组，逐条渲染（功效拆核心+证据限定语，适应症整段全宽）。
  const effects = asArray(detail?.effects);
  const indications = asArray(detail?.indications);

  // 已确证活性肽：后端已只返回 literature_confirmed，这里再客户端兜底过滤一次，
  // 绝不展示合成未验证肽（synthetic_unverified）。无关联肽时为 []，区块不渲染。
  const confirmedPeptides = (detail?.bioactive_peptides ?? []).filter(
    (p) => p?.provenance === 'literature_confirmed',
  );

  // 按活性类型分组（保持后端返回顺序）；activity_type 缺失归入「未标注活性类型」，不臆造。
  const peptideGroups = (() => {
    const map = new Map<string, BioactivePeptide[]>();
    for (const p of confirmedPeptides) {
      const key = hasValue(p.activity_type) ? String(p.activity_type).trim() : '未标注活性类型';
      const arr = map.get(key);
      if (arr) arr.push(p); else map.set(key, [p]);
    }
    return Array.from(map.entries()).map(([activity, peptides]) => ({ activity, peptides }));
  })();

  // M1：折叠组头的代表性效力（最强=最低摩尔浓度）。混合/非摩尔单位省略，避免跨单位误比。
  const peptidePotencySummaries = new Map<string, string | null>();
  for (const g of peptideGroups) {
    peptidePotencySummaries.set(g.activity, summarizePeptidePotency(g.peptides));
  }

  const safeDose = (() => {
    const min = detail?.safety?.safe_dose_min;
    const max = detail?.safety?.safe_dose_max;
    if (min == null && max == null) return '—';
    if (min != null && max != null) return `${min} ~ ${max}`;
    return text(min ?? max);
  })();

  const name = text(detail?.name_cn) !== '—' ? String(detail?.name_cn) : text(detail?.name_en);
  const latin = detail?.name_latin;
  const nameEn = detail?.name_en;

  const drawer = (
    <div
      className="fixed inset-0"
      role="dialog"
      aria-modal="true"
      aria-label={`食品原料详情: ${name}`}
      /* P2-4：用模态 z-index 令牌（base.css --z-modal-backdrop=1000），不再硬编码 z-[60]。
         审校子面板用共享 Radix Dialog（overlay 1000 / content = --z-modal-content 1001，
         且在本 portal 之后），仍稳定覆盖在本抽屉之上。 */
      style={{ zIndex: 'var(--z-modal-backdrop)' }}
    >
      <style>{`
        /* 局部 --ease-drawer 定义已删除：该曲线已提升为全局令牌（base.css --ease-drawer），
           .fm-drawer 直接消费 var(--ease-drawer)，与进入/退出关键帧共用同一全局曲线。 */
        @keyframes fmDrawerSlideIn {
          from { transform: translateX(100%); }
          to { transform: translateX(0); }
        }
        @keyframes fmDrawerFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        /* P0-1 退出动画：面板滑出 + 遮罩淡出，均快于 240ms 进入 */
        @keyframes fmDrawerSlideOut {
          from { transform: translateX(0); }
          to { transform: translateX(100%); }
        }
        @keyframes fmDrawerFadeOut {
          from { opacity: 1; }
          to { opacity: 0; }
        }
        /* 骨架屏 shimmer：start→mid→end 三档令牌绘制高光扫过（light 值写死于渐变，
           dark 模式由 dark.css 的 --skeleton-dark-* 同名令牌自动覆盖，无需 JS 判主题）。
           仅动画 background-position，不触发 layout/paint 重排，subtle + 高性能。 */
        .fm-skeleton {
          background-image: linear-gradient(
            90deg,
            var(--skeleton-start) 0%,
            var(--skeleton-mid) 40%,
            var(--skeleton-end) 50%,
            var(--skeleton-mid) 60%,
            var(--skeleton-start) 100%
          );
          background-size: 200% 100%;
          background-repeat: no-repeat;
          animation: fmSkeletonShimmer 1.4s var(--ease-out) infinite;
        }
        @keyframes fmSkeletonShimmer {
          from { background-position: 100% 0; }
          to { background-position: -100% 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .fm-skeleton { animation: none; background-position: 50% 0; }
        }
        /* 进入（保持与原版逐帧一致）；easing 走全局 --ease-out 令牌，时长保持字面量 */
        .fm-scrim-in { animation: fmDrawerFadeIn 180ms var(--ease-out); }
        .fm-panel-in { animation: fmDrawerSlideIn 240ms var(--ease-drawer); }
        /* 退出（更快：面板 200ms 滑出 / 遮罩 150ms 淡出）；forwards 停在结束帧直至卸载 */
        .fm-scrim-out { animation: fmDrawerFadeOut 150ms var(--ease-out) forwards; }
        .fm-panel-out { animation: fmDrawerSlideOut var(--duration-apple-normal) var(--ease-drawer) forwards; }
        /* 显式 reduced-motion：不用滑动，仅更短的透明度淡入淡出（与全局归零兜底叠加） */
        @media (prefers-reduced-motion: reduce) {
          .fm-scrim-in { animation: fmDrawerFadeIn 120ms var(--ease-out); }
          .fm-panel-in { animation: fmDrawerFadeIn 120ms var(--ease-out); }
          .fm-scrim-out { animation: fmDrawerFadeOut 80ms var(--ease-out) forwards; }
          .fm-panel-out { animation: fmDrawerFadeOut 80ms var(--ease-out) forwards; }
        }
      `}</style>
      {/* 遮罩：用主题自适应的 --overlay-bg 令牌（亮 0.4 / 暗 0.6）+ backdrop-blur-sm，
          随亮/暗模式自动切换；点击走 closing 流程。 */}
      <div
        className={cn('absolute inset-0 bg-[var(--overlay-bg)] backdrop-blur-sm', closing ? 'fm-scrim-out' : 'fm-scrim-in')}
        onClick={requestClose}
      />
      {/* 右侧面板：进入 slide-in / 退出 slide-out（P0-1），onAnimationEnd 触发卸载 */}
      <div
        ref={panelRef}
        tabIndex={-1}
        className={cn(
          'fm-drawer absolute right-0 top-0 h-full w-full max-w-[560px] bg-background shadow-[var(--shadow-modal)] flex flex-col border-l border-border',
          closing ? 'fm-panel-out' : 'fm-panel-in',
        )}
        onAnimationEnd={handlePanelAnimationEnd}
      >
        {/* 头部 */}
        <div className="shrink-0 border-b border-border p-[var(--space-apple-md)] flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 flex items-start gap-3">
            <MaterialImage src={detail?.image_url} alt={name} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold truncate">{name}</h2>
                {detail?.food_homology === true && (
                  <Badge variant="success">药食同源</Badge>
                )}
                <Badge variant={reg.variant}>{reg.label}</Badge>
                {/* A2：审校状态提升为头部徽章（原先埋在页脚灰字），与药食同源/法规并列一眼可见 */}
                <Badge variant={reviewBadge.variant} title={`审核状态：${reviewBadge.label}`}>
                  {reviewBadge.label}
                </Badge>
              </div>
              {(latin || nameEn) && (
                <div className="text-xs font-mono italic text-muted-foreground mt-1 truncate">
                  {latin ? String(latin) : ''}{latin && nameEn ? ' · ' : ''}{nameEn ? String(nameEn) : ''}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant={isFavorited ? 'warning' : 'outline'}
              size="sm"
              icon={<Star className={`h-3.5 w-3.5 ${isFavorited ? 'fill-current' : ''}`} />}
              loading={favoriteLoading}
              onClick={() => onToggleFavorite(materialId)}
            >
              {isFavorited ? '已收藏' : '收藏'}
            </Button>
            {canReview && (
              /* A1：审校入口 + 已审校徽章组成一组，审校人一眼看出该原料是否已完成审校 */
              <span className="inline-flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  icon={<ClipboardCheck className="h-3.5 w-3.5" />}
                  onClick={() => setReviewOpen(true)}
                >
                  专家审校
                </Button>
                {isReviewed && (
                  <Badge variant="success" title={`审核状态：${String(reviewStatus)}`}>已审校</Badge>
                )}
              </span>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label="关闭"
              onClick={requestClose}
              /* P2-1：抬到 44×44 触控目标；active 按压缩放反馈 */
              className="h-11 w-11 min-w-[44px] min-h-[44px] active:scale-[0.97] transition-transform"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* 内容 */}
        <div className="flex-1 overflow-y-auto p-[var(--space-apple-md)]">
          {isLoading && (
            /* P1-2：骨架屏替代 spinner——头图+标题 / 若干分区占位，保持阅读框架不跳动 */
            <DetailSkeleton />
          )}

          {isError && (
            <div className="flex flex-col items-center justify-center py-16 gap-2 text-center">
              <AlertTriangle className="h-8 w-8 text-destructive" />
              <div className="text-sm font-medium text-destructive">详情加载失败</div>
              <div className="text-xs text-muted-foreground max-w-[320px] break-words">
                {error?.message || '请稍后重试'}
              </div>
              <Button variant="outline" size="sm" onClick={requestClose}>关闭</Button>
            </div>
          )}

          {!isLoading && !isError && detail && (
            <>
              {/* P1-1 安全优先 IA：安全性摘要横幅，置于内容最顶部（紧贴头部）。
                  有禁忌/相互作用/真实毒性时以 warning 色提示，点击锚点滚动到「安全性」分区。 */}
              <SafetyBanner
                contraindications={asArray(detail.safety?.contraindications).length}
                interactions={asArray(detail.safety?.interactions).length}
                toxicityClass={detail.toxicity_class}
                onJump={scrollToSafety}
              />

              {/* 身份 */}
              <Section title="身份" icon={<Leaf className="h-4 w-4 text-success" />}>
                <InfoRow label="中文名" value={text(detail.name_cn)} />
                <InfoRow label="英文名" value={text(detail.name_en)} />
                <InfoRow label="拉丁名" value={text(detail.name_latin)} />
                <InfoRow label="别名" value={arrayText(detail.aliases)} />
              </Section>

              {/* 分类 */}
              <Section title="分类" icon={<Info className="h-4 w-4 text-info" />}>
                <InfoRow label="类别" value={text(detail.category)} />
                <InfoRow label="子类" value={text(detail.sub_category)} />
                <InfoRow
                  label="药食同源"
                  value={
                    detail.food_homology === true
                      ? <Badge variant="success">是</Badge>
                      : detail.food_homology === false
                        ? <Badge variant="neutral">否</Badge>
                        : '—'
                  }
                />
                <InfoRow label="毒性等级" value={toxicityBadge(detail.toxicity_class)} />
              </Section>

              {/* 功效 */}
              <Section title="功效与适应症" icon={<Pill className="h-4 w-4 text-primary" />}>
                {/* 功效：逐条拆「核心名 + 证据限定语」，核心名突出、限定语作弱化子行
                    自然换行，避免整句挤成一行溢出（审计 P2）。限定语承载证据等级信息，
                    完整保留不截断。空 → 诚实中性「无」。 */}
                {effects.length > 0 ? (
                  <div className="mb-[var(--space-apple-md)]">
                    <div className="text-xs text-muted-foreground mb-1.5">功效</div>
                    <ul className="space-y-2">
                      {effects.map((eff, idx) => {
                        const { core, qualifier } = splitEffectDetail(eff);
                        return (
                          <li key={`${eff}-${idx}`} className="text-sm leading-relaxed break-words">
                            <span className="font-medium">{core || eff}</span>
                            {qualifier && (
                              <span className="block text-xs text-muted-foreground mt-0.5">
                                {qualifier}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : (
                  <div className="mb-[var(--space-apple-md)]">
                    <div className="text-xs text-muted-foreground mb-1.5">功效</div>
                    <div className="text-sm text-muted-foreground">无</div>
                  </div>
                )}

                {/* 适应症：全内容宽（与描述段落一致），长诚实边界句不再被挤进半宽值列
                    （审计 P2）。空 → 诚实中性「无」。 */}
                <div>
                  <div className="text-xs text-muted-foreground mb-1.5">适应症</div>
                  {indications.length > 0 ? (
                    <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                      {indications.join('；')}
                    </p>
                  ) : (
                    <p className="text-sm text-muted-foreground">无</p>
                  )}
                </div>
              </Section>

              {/* 安全：P1-1 加 id 锚点（供置顶安全横幅平滑滚动定位）。
                  scroll-mt-[88px] 让滚动落点清过 sticky 头部（~81px），标题不被遮住。 */}
              <div id={safetySectionId} className="scroll-mt-[88px]">
                <Section title="安全性" icon={<ShieldCheck className="h-4 w-4 text-warning" />}>
                  <InfoRow label="临床试验用剂量（非监管安全上限）" value={safeDose} />
                  {safeDose !== '—' && (
                    <div className="text-xs text-muted-foreground mt-1 flex items-start gap-1">
                      <Info className="h-3 w-3 mt-0.5 shrink-0" />
                      <span>
                        该区间来自人体试验实际用量，非监管安全上限；超过不等同不安全。
                      </span>
                    </div>
                  )}
                  {/* P1-1：安全关键行（禁忌/相互作用）加 warning 左轨 + 值用 text-warning，
                      视觉权重高于 别名/批准地区 等中性信息行，先被读到。 */}
                  <div className="border-l-2 border-warning bg-warning/5 rounded-r-[var(--radius-Apple-sm)] px-2 -mx-0.5 mt-1">
                    <InfoRow label="禁忌" value={<span className="text-warning">{safetyArrayNode(detail.safety?.contraindications)}</span>} />
                    <InfoRow label="相互作用" value={<span className="text-warning">{safetyArrayNode(detail.safety?.interactions)}</span>} />
                  </div>
                </Section>
              </div>

              {/* 法规 */}
              <Section title="法规" icon={<Scale className="h-4 w-4 text-info" />}>
                <InfoRow
                  label="法规状态"
                  value={<Badge variant={reg.variant}>{reg.label}</Badge>}
                />
                <InfoRow label="批准地区" value={arrayText(detail.regulatory?.approved_regions)} />
                <InfoRow label="最大日摄入量" value={text(detail.regulatory?.max_daily_intake)} />
              </Section>

              {/* 药代 */}
              <Section title="药代动力学" icon={<FlaskConical className="h-4 w-4 text-primary" />}>
                {detail.ob_percent == null && detail.dl_value == null && detail.bioavailability_score == null ? (
                  // 诚实空态：三项全空 → 明确说明未做评估，而非三个裸「—」
                  <div className="text-sm text-muted-foreground flex items-start gap-1.5 py-1">
                    <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    <span>暂无药代动力学数据（该原料未做口服生物利用度/类药性评估）</span>
                  </div>
                ) : (
                  <>
                    <InfoRow label="OB% (口服生物利用度)" value={detail.ob_percent != null ? `${Number(detail.ob_percent).toFixed(2)}%` : '—'} />
                    <InfoRow label="DL (类药性)" value={detail.dl_value != null ? Number(detail.dl_value).toFixed(3) : '—'} />
                    <InfoRow label="生物利用度评分" value={detail.bioavailability_score != null ? Number(detail.bioavailability_score).toFixed(2) : '—'} />
                    <div className="text-xs text-muted-foreground mt-2 flex items-start gap-1">
                      <Info className="h-3 w-3 mt-0.5 shrink-0" />
                      {detail.source_db === 'tcm_sp' ? (
                        <span>
                          数据来源：TCMSP（中药系统药理学数据库）。以上为该原料活性化合物的
                          <strong> in-silico 预测值</strong>（非人体实测），按 ADME 阈值
                          （OB≥30% 且 DL≥0.18）筛选后聚合，属原料整体参考口径，非绝对实测。
                        </span>
                      ) : (
                        <span>
                          数据来源：PubMed 文献（专家综述）。以上为文献报道的该肽/化合物的实测或估算值，
                          属<strong>单一肽/化合物口径</strong>，可能不代表整个配方的口服生物利用度，仅供参考。
                        </span>
                      )}
                    </div>
                  </>
                )}
              </Section>

              {/* 成分 */}
              <Section title={`活性成分${ingredients.length > 0 ? `（${ingredients.length}）` : ''}`} icon={<FlaskConical className="h-4 w-4 text-success" />}>
                {ingredients.length === 0 ? (
                  <div className="text-sm text-muted-foreground">无</div>
                ) : (
                  <div>
                    <ul className="space-y-1.5">
                      {shownIngredients.map((ing, idx) => (
                        <IngredientItem key={`${ing}-${idx}`} ing={ing} />
                      ))}
                    </ul>
                    {/* P2-2：「展开全部」的其余项平滑展开/折叠（grid-rows 0fr→1fr），不再瞬时 reflow */}
                    {restIngredients.length > 0 && (
                      <AnimatedCollapse open={showAllIngredients}>
                        <ul className="space-y-1.5 pt-1.5">
                          {restIngredients.map((ing, idx) => (
                            <IngredientItem key={`${ing}-${idx}`} ing={ing} />
                          ))}
                        </ul>
                      </AnimatedCollapse>
                    )}
                    {ingredients.length > INGREDIENT_PREVIEW && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="mt-2 h-7 text-xs"
                        onClick={toggleAllIngredients}
                      >
                        {showAllIngredients ? '收起' : `展开全部 ${ingredients.length} 项`}
                      </Button>
                    )}
                  </div>
                )}
              </Section>

              {/* 已确证活性肽（只展示后端返回的 literature_confirmed 文献确证肽；无则不显示区块）。
                  按活性类型分组 + 折叠（默认收起仅显计数），把无差别序列墙变为可扫描的
                  活性组织证据（审计 P2）。展开后序列仍逐条 monospace 原样展示，不总结掉。 */}
              {confirmedPeptides.length > 0 && (
                <Section title={`已确证活性肽（${confirmedPeptides.length}）`} icon={<Dna className="h-4 w-4 text-success" />}>
                  <div className="text-xs text-muted-foreground mb-2">
                    仅列出来自公开文献、带 DOI 溯源的确证肽（合成未验证肽已排除）。按活性类型分组，点击展开查看序列。
                  </div>
                  <div className="space-y-1.5">
                    {peptideGroups.map((group) => {
                      const open = expandedPeptideGroups.has(group.activity);
                      return (
                        <div
                          key={group.activity}
                          className="rounded-[var(--radius-Apple-sm)] border border-border bg-background/40"
                        >
                          <button
                            type="button"
                            onClick={() => togglePeptideGroup(group.activity)}
                            aria-expanded={open}
                            className="w-full flex items-center justify-between gap-2 px-[var(--space-apple-sm)] py-2 text-left hover:bg-muted/30 transition-colors"
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              {open ? (
                                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              )}
                              <span className="text-sm font-medium truncate">{group.activity}</span>
                            </span>
                            <span className="text-xs font-mono text-muted-foreground shrink-0">
                              {group.peptides.length} 条
                              {/* M1：折叠时即可见代表性效力（最强=最低 IC50 浓度），无需展开。
                                  仅当组内效力统一为摩尔浓度时显示；混合/非摩尔单位由
                                  summarizePeptidePotency 返回 null，只显计数，避免误导。 */}
                              {peptidePotencySummaries.get(group.activity) && (
                                <> · 最强 {peptidePotencySummaries.get(group.activity)}</>
                              )}
                            </span>
                          </button>
                          {/* P2-2：平滑展开/折叠（grid-rows 0fr→1fr），替代瞬时 {open && …} 的 reflow 跳动 */}
                          <AnimatedCollapse open={open}>
                            <div className="space-y-2 px-[var(--space-apple-sm)] pb-[var(--space-apple-sm)] pt-[var(--space-apple-sm)] border-t border-border/50">
                              {group.peptides.map((pep, idx) => (
                                <PeptideItem key={`${pep.sequence ?? 'pep'}-${idx}`} peptide={pep} />
                              ))}
                            </div>
                          </AnimatedCollapse>
                        </div>
                      );
                    })}
                  </div>
                </Section>
              )}

              {/* 描述 */}
              {detail.description && String(detail.description).trim() !== '' && (
                <Section title="描述" icon={<Info className="h-4 w-4 text-muted-foreground" />}>
                  <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                    {String(detail.description)}
                  </p>
                </Section>
              )}

              {/* 元数据：仅来源/数据质量。审校状态已提升为头部徽章（A2），不再在此重复。 */}
              <div className="text-xs text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 pt-[var(--space-apple-sm)] border-t border-border">
                {detail.source_db && <span>来源: {String(detail.source_db)}</span>}
                {detail.data_quality != null && <span>数据质量: {(Number(detail.data_quality) * 100).toFixed(0)}%</span>}
              </div>
            </>
          )}

          {!isLoading && !isError && !detail && (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
              <Info className="h-8 w-8" />
              <div className="text-sm mt-2">暂无详情数据</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // Portal 到 body，避免被父级 overflow 裁剪
  if (typeof document === 'undefined') return null;
  return createPortal(
    <>
      {drawer}
      {/* 专家审校面板（admin/formulator，由 header 入口触发）；key 保证每次打开重新播种 */}
      <FoodMaterialReviewPanel
        key={reviewOpen ? `review-${materialId}` : 'review-closed'}
        open={reviewOpen}
        materialId={materialId}
        onClose={() => setReviewOpen(false)}
      />
    </>,
    document.body,
  );
};

export default FoodMaterialDetailDrawer;
