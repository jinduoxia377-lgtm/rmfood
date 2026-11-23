/**
 * 食品原料专家审校面板（右侧抽屉 + 可折叠分区卡）
 *
 * 供 admin/formulator 系统录入并审校安全关键字段，并记录 provenance（谁/何时/依据什么来源）。
 *
 * IA 重构（消除「小弹窗内容堆积」）：由居中 640px Dialog 改为**右侧抽屉**（对齐
 * FoodMaterialDetailDrawer 的金标准），并把次要编辑器收进**可折叠分区卡**：
 * - 审校判定（主任务）置顶、常显，突出展示；当前 review_status 徽章随头显示。
 * - 相互作用 / 禁忌 / 溯源信息（可选）/ 审校历史 → 默认折叠的分区卡，头行含
 *   计数徽章 + dirty 圆点 + chevron；点击平滑展开（grid-rows 0fr→1fr）。
 * - 底部**粘性保存条**：左=改动摘要（Badge variant="info"），右=取消 + 保存审校。
 *
 * 提交路径（按字段是否在后端 REVIEWABLE_MATERIAL_FIELDS 白名单内分流）：
 * - interactions / contraindications（白名单内）→ **POST /food-materials/:id/review**
 *   一次一字段：{ field_name, value, source?, review_note? }，服务端写主表 + upsert 审计行，
 *   reviewed_by 由服务端从 current_user 取（客户端传身份字段会被 extra=forbid 拒 422）。
 * - origin_countries / msds_url / coa_url（**不在**白名单，POST 会 400）→ **PUT /food-materials/:id**
 *   纯存值，不留审校痕迹（UI 已标注）。
 *
 * 原则：
 * - **不伪造**：表单/历史严格来自接口返回值，空的就是空的，等专家录入。
 * - **非破坏**：只提交改动字段。
 * - **不丢输入**：关闭（Esc / 遮罩 / X / 取消）在有未保存改动时必须显式确认。
 * - **逐字段结算**：保存用 Promise.allSettled，成功字段清除 dirty，失败字段保持可编辑。
 *
 * ✅ review_status（审校判定）：经 **PATCH /food-materials/:id/review-status** 落库，
 *    载荷仅 { review_status }（approved / needs_revision / rejected；pending 为后端初始态）。
 *    走共享 axios 实例（baseURL 含 /api/v1，withCredentials 自动携带 HttpOnly Cookie + CSRF）。
 *    服务端从 current_user 取 reviewed_by/reviewed_at。错误码：401/403/404/422。
 *    判定随「保存审校」一并提交（verdictDirty 时启用保存按钮），成功后 invalidate
 *    ['foodMaterial', materialId] 刷新抽屉头徽标 + 「已审校」列表徽标。
 *    ✅ 驳回理由（review_note）：驳回时为必填（保存前强校验），随同一 PATCH
 *       /review-status 以 { review_status, review_note } 落库，可复核追溯
 *       （审校历史行会展示该备注）。
 *
 * 嵌套层级：本抽屉由 FoodMaterialDetailDrawer 以 portal 兄弟节点渲染在其之上，
 * z-index 用模态内容层令牌（--z-modal-content=1001 > 抽屉 backdrop=1000）稳定覆盖。
 * 打开期间在 body 上标记 data-review-panel-open，父抽屉的 Tab 陷阱据此让位，
 * 避免父抽屉把焦点强行拉回自身、干扰本抽屉输入框的键盘导航。
 */
import React, { useState, useRef, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Button, Input, Badge,
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
  useToast,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  Plus, Trash2, ShieldCheck, Save, Info, AlertTriangle, History, Check,
  ChevronDown, ChevronRight, X, Lock,
} from 'lucide-react';
import {
  getFoodMaterial,
  updateFoodMaterial,
  reviewMaterialField,
  getMaterialReview,
  updateMaterialReviewStatus,
  extractApiErrorMessage,
  type FoodMaterialDetail,
  type FoodMaterialReviewUpdate,
  type MaterialFieldReviewCreate,
  type MaterialReviewResponse,
  type MaterialFieldReviewItem,
} from '../../../api/searchNew';
import { useAuthStore } from '@/stores/auth';
import { logger } from '@/utils/safeLogger';

interface FoodMaterialReviewPanelProps {
  open: boolean;
  materialId: number | null;
  onClose: () => void;
  /** 保存成功后回调（父组件可据此刷新详情） */
  onSaved?: () => void;
}

/** 来源可选值（作为 POST /review 的 source 参数，字段级 provenance） */
const SOURCES = ['本草', '药典', '文献', '专家经验', '其他'] as const;

/** 判定选项（绑定 review_status 语义；见文件头 review_status 落库限制说明） */
type Verdict = 'approve' | 'request_changes' | 'reject';
const VERDICT_OPTIONS: { value: Verdict; label: string; activeClass: string }[] = [
  { value: 'approve', label: '通过', activeClass: 'bg-[var(--badge-approved-bg)] text-[var(--badge-approved-text)] border-[var(--badge-approved-border)]' },
  { value: 'request_changes', label: '需修改', activeClass: 'bg-[var(--badge-revision-bg)] text-[var(--badge-revision-text)] border-[var(--badge-revision-border)]' },
  { value: 'reject', label: '驳回', activeClass: 'bg-[var(--badge-rejected-bg)] text-[var(--badge-rejected-text)] border-[var(--badge-rejected-border)]' },
];

/** 现有 review_status → 分段控件选中项映射 */
function mapStatusToVerdict(status?: string | null): Verdict | null {
  switch ((status ?? '').toLowerCase()) {
    case 'approved': return 'approve';
    case 'needs_revision':
    case 'request_changes':
    case 'revision': return 'request_changes';
    case 'rejected': return 'reject';
    default: return null; // pending / 未知 → 尚未判定
  }
}

/** 分段控件选中项 → PATCH /review-status 的 review_status 取值 */
const VERDICT_TO_STATUS: Record<Verdict, 'approved' | 'needs_revision' | 'rejected'> = {
  approve: 'approved',
  request_changes: 'needs_revision',
  reject: 'rejected',
};

/** 行内稳定 uid：避免 key={idx} 在删除时打乱值/焦点 */
let uidSeq = 0;
function makeUid(): string {
  uidSeq += 1;
  return `row-${uidSeq}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 审校列表行：携带稳定 uid 供 React key 使用 */
interface ReviewRow {
  uid: string;
  text: string;
}
const toRows = (values: string[]): ReviewRow[] => values.map((text) => ({ uid: makeUid(), text }));
const rowsToValues = (rows: ReviewRow[]): string[] => rows.map((r) => r.text);

/** 提交/比对用的字段键 */
type FieldKey = 'interactions' | 'contraindications' | 'originCountries' | 'msdsUrl' | 'coaUrl';
const FIELD_LABELS: Record<FieldKey, string> = {
  interactions: '相互作用',
  contraindications: '禁忌',
  originCountries: '原产国',
  msdsUrl: 'MSDS',
  coaUrl: 'COA',
};

/** 安全地从 detail 取字符串数组（interactions/contraindications 嵌套在 safety 下） */
function toArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((v) => (typeof v === 'string' ? v : v == null ? '' : String(v)))
      .filter((s) => s.trim() !== '');
  }
  return [];
}

/** 数组是否完全相同（用于 dirty 比对） */
function sameArray(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** 审校状态 → 徽章 variant（镜像详情抽屉 reviewStatusBadge 的「状态→variant」映射） */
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
  if (s.includes('待') || s.includes('pending') || s.includes('修订') || s.includes('revision')) {
    return { label: reviewStatus, variant: 'warning' };
  }
  return { label: reviewStatus, variant: 'neutral' };
}

/* ── 焦点陷阱辅助（依赖无关）：收集抽屉面板内**实际可见**的可聚焦元素，用于 Tab 循环 ── */
/** 元素是否真实可见：offsetParent 非 null（不在 display:none 子树 / 非 fixed 自身）且
 *  computed visibility ≠ hidden。可折叠分区（AnimatedCollapse）折叠时保留挂载但
 *  visibility:hidden，必须排除，否则 Tab 陷阱会把焦点送进看不见的输入框（P1-1）。 */
function isActuallyVisible(el: HTMLElement): boolean {
  if (el.offsetParent === null) return false;
  return getComputedStyle(el).visibility !== 'hidden';
}
function getDrawerFocusables(panel: HTMLElement): HTMLElement[] {
  const selector =
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(panel.querySelectorAll<HTMLElement>(selector)).filter(isActuallyVisible);
}

/* ── 骨架屏 shimmer（使用 --skeleton-start/mid/end 令牌，匹配抽屉真实布局） ─────── */
const SKELETON_STYLE_CSS = `
@keyframes rmfood-skel-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
.rmfood-skel {
  background: linear-gradient(90deg,
    var(--skeleton-start) 25%,
    var(--skeleton-mid) 50%,
    var(--skeleton-end) 75%);
  background-size: 200% 100%;
  animation: rmfood-skel-shimmer 1.4s var(--ease-out, ease-in-out) infinite;
}
@media (prefers-reduced-motion: reduce) {
  .rmfood-skel {
    animation: none;
    /* 静态占位：固定在中点，避免无动画时停留在渐变起点造成色块突兀 */
    background-position: 0 0;
  }
}
`;
const Sk: React.FC<{ className?: string }> = ({ className }) => (
  <div className={cn('rmfood-skel rounded', className)} />
);

/** 骨架屏：匹配「判定卡 + 若干折叠分区卡头」布局（默认折叠 → 只画卡头占位） */
const PanelSkeleton: React.FC = () => (
  <div className="space-y-[var(--space-apple-md)] py-[var(--space-2)]" aria-hidden="true">
    {/* 判定卡（常显）骨架 */}
    <div className="rounded-[var(--radius-Apple-md)] border border-[var(--hairline-light)] p-[var(--space-apple-md)] space-y-[var(--space-2)]">
      <div className="flex items-center justify-between">
        <Sk className="h-4 w-24" />
        <Sk className="h-5 w-16" />
      </div>
      <Sk className="h-11 w-full" />
    </div>
    {/* 折叠分区卡头骨架（含计数徽章 + chevron 位） */}
    {[0, 1, 2, 3].map((i) => (
      <div
        key={i}
        className="rounded-[var(--radius-Apple-md)] border border-[var(--hairline-light)] px-[var(--space-apple-md)] py-[var(--space-apple-sm)] flex items-center justify-between"
      >
        <div className="flex items-center gap-[var(--space-2)]">
          <Sk className="h-4 w-28" />
          <Sk className="h-5 w-10" />
        </div>
        <Sk className="h-4 w-4" />
      </div>
    ))}
  </div>
);

/**
 * 平滑展开/折叠（CSS grid-rows 0fr→1fr 技巧，复用详情抽屉 AnimatedCollapse 模式）。
 * 替代 `{open && …}` 的瞬时挂载/卸载，消除高度突变的 reflow 跳动。
 * 关闭时内容用 visibility:hidden 移出 Tab 焦点序与读屏树（避免隐藏可聚焦输入）。
 * reduced-motion：由全局 environment.css 归零时长 + motion-reduce:transition-none 双保险。
 */
const AnimatedCollapse: React.FC<{ open: boolean; children: React.ReactNode }> = ({ open, children }) => (
  // 注：180ms 为刻意微时序，无精确令牌（介于 --duration-apple-fast(100) 与
  // --duration-apple-normal(200) 之间），与详情抽屉 AnimatedCollapse 的 180ms 对齐，故保留字面量。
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

/**
 * 可折叠分区卡（对齐详情抽屉分区卡 + 折叠组模式）。
 * 头行：标题 + 计数徽章 + dirty 圆点（改动未存时出现）+ chevron；点击整行切换展开。
 * 内容经 AnimatedCollapse 平滑展开/折叠；折叠时不卸载编辑器（编辑态保留在父状态）。
 */
const CollapsibleSection: React.FC<{
  id: string;
  title: string;
  icon: React.ReactNode;
  /** 计数徽章文案（如 "3 条" / "2/3 已填"）；缺省不显示 */
  count?: string;
  /** 该分区是否有未保存改动 → 头行显示 dirty 圆点 */
  dirty?: boolean;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ id, title, icon, count, dirty = false, open, onToggle, children }) => (
  <div
    className={cn(
      'rounded-[var(--radius-Apple-md)] border border-[var(--hairline-light)] bg-background/40',
      // 未保存改动的分区：左侧加一道信息色边，作为除圆点外的第二处可扫读线索（P2-6）
      dirty && 'border-l-[3px] border-l-[var(--color-info)]',
    )}
  >
    <button
      type="button"
      data-sec-toggle={id}
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={`${id}-content`}
      className={cn(
        'w-full flex items-center justify-between gap-[var(--space-2)] text-left',
        'px-[var(--space-apple-md)] py-[var(--space-apple-sm)]',
        'hover:bg-muted/30 transition-colors rounded-[var(--radius-Apple-md)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      )}
    >
      <span className="flex items-center gap-[var(--space-1_5)] min-w-0">
        {open ? (
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
        {icon}
        <span className="text-sm font-semibold truncate">{title}</span>
        {count && (
          <Badge variant="neutral" className="text-xs shrink-0">{count}</Badge>
        )}
        {/* dirty 指示：圆点（视觉锚）+「已修改」文字徽章（可扫读），附 sr-only 文案供读屏 */}
        {dirty && (
          <span className="inline-flex items-center gap-1 shrink-0">
            <span className="h-2 w-2 rounded-full bg-[var(--color-info)]" aria-hidden="true" />
            <span className="text-xs text-[var(--color-info)] font-medium">已修改</span>
            <span className="sr-only">有未保存改动</span>
          </span>
        )}
      </span>
    </button>
    <AnimatedCollapse open={open}>
      <div
        id={`${id}-content`}
        className="px-[var(--space-apple-md)] pb-[var(--space-apple-md)] pt-[var(--space-apple-sm)] border-t border-[var(--hairline-light)]"
      >
        {children}
      </div>
    </AnimatedCollapse>
  </div>
);

/**
 * 可审计列表编辑器（用于白名单字段 interactions/contraindications）
 * - 列表条目（带稳定 uid key、删除二次确认）+ 字段级「来源」下拉（设计系统 Select）+ 「备注」输入。
 * - 显示「当前值（已保存）」参考，便于审校人核对修正再签。
 * - 一并作为 POST /review 的 provenance。
 * 注：外层卡片由 CollapsibleSection 提供，这里只渲染编辑器本体。
 */
const AuditedListEditor: React.FC<{
  label: string;
  fieldName: string;
  hint: string;
  items: ReviewRow[];
  onChange: (next: ReviewRow[]) => void;
  originalItems: string[];
  source: string;
  onSourceChange: (s: string) => void;
  note: string;
  onNoteChange: (s: string) => void;
  /** 该字段当前是否 dirty（决定「来源」是否标记必填 *） */
  sourceRequired: boolean;
}> = ({ label, fieldName, hint, items, onChange, originalItems, source, onSourceChange, note, onNoteChange, sourceRequired }) => {
  const [draft, setDraft] = useState('');
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);

  const originalSet = new Set(originalItems);
  const currentSet = new Set(items.map((r) => r.text));

  const addItem = () => {
    const text = draft.trim();
    if (!text) return;
    onChange([...items, { uid: makeUid(), text }]);
    setDraft('');
  };

  const updateItem = (uid: string, value: string) => {
    onChange(items.map((r) => (r.uid === uid ? { ...r, text: value } : r)));
  };

  /** 删除走二次确认：第一次点标记待删，再点同一条才真正删除（不可误触）。 */
  const requestRemove = (uid: string) => {
    if (confirmDeleteUid === uid) {
      onChange(items.filter((r) => r.uid !== uid));
      setConfirmDeleteUid(null);
    } else {
      setConfirmDeleteUid(uid);
    }
  };

  return (
    <div>
      <div className="text-xs text-muted-foreground mb-[var(--space-2)]" title={hint}>
        {hint}
      </div>

      {/* 当前值（已保存）参考：审校人核对修正再签 */}
      {originalItems.length > 0 && (
        <div className="mb-[var(--space-2)]">
          <div className="text-xs text-muted-foreground mb-[var(--space-1)]">
            当前值（已保存）
          </div>
          <ul className="space-y-[var(--space-1)]">
            {originalItems.map((orig, i) => {
              const removed = !currentSet.has(orig);
              return (
                <li
                  key={`orig-${i}`}
                  className={cn(
                    'flex items-center gap-[var(--space-2)] text-xs',
                    removed ? 'text-muted-foreground line-through' : 'text-foreground/80',
                  )}
                >
                  <span className="flex-1 break-words">{orig}</span>
                  {removed && (
                    <Badge variant="destructive" className="text-xs">已删除</Badge>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* 现有条目（可编辑 / 可删除，key 用稳定 uid） */}
      {items.length === 0 ? (
        <div className="text-xs text-muted-foreground rounded-[var(--radius-Apple-sm)] border border-dashed border-[var(--hairline-light)] p-[var(--space-apple-sm)] mb-[var(--space-2)]">
          暂无内容，等待专家录入
        </div>
      ) : (
        <div className="space-y-[var(--space-2)] mb-[var(--space-2)]">
          {items.map((row) => {
            const added = originalItems.length > 0 && !originalSet.has(row.text);
            const confirming = confirmDeleteUid === row.uid;
            return (
              <div key={row.uid} className="flex items-center gap-[var(--space-2)]">
                <Input
                  value={row.text}
                  onChange={(e) => updateItem(row.uid, e.target.value)}
                  className="flex-1"
                  maxLength={200}
                  aria-label={`${label} 第 ${items.indexOf(row) + 1} 条`}
                />
                {added && (
                  <Badge variant="info" className="text-xs shrink-0">新增</Badge>
                )}
                {confirming ? (
                  // 按钮按压微时序：160ms 无精确令牌（介于 --duration-apple-fast(100) 与
                  // --duration-apple-normal(200) 之间），刻意保留字面量以免按钮反馈变迟钝。
                  <div className="flex items-center gap-[var(--space-1)] shrink-0">
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => requestRemove(row.uid)}
                      className="active:scale-[0.97] transition-transform duration-[160ms] ease-[var(--ease-out)]"
                    >
                      确认删除
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmDeleteUid(null)}
                      className="active:scale-[0.97] transition-transform duration-[160ms] ease-[var(--ease-out)]"
                    >
                      取消
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`删除 ${label}：${row.text}`}
                    onClick={() => requestRemove(row.uid)}
                    className="h-11 w-11 text-destructive shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 添加行 */}
      <div className="flex items-center gap-[var(--space-2)]">
        <div className="flex-1 min-w-0">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="输入新条目（如：不宜与藜芦同用）"
            className="w-full"
            maxLength={200}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addItem(); } }}
            aria-label={`新增 ${label}`}
          />
          {draft.length > 0 && (
            <div className="text-xs font-mono text-muted-foreground text-right mt-[var(--space-0_5)]">
              {draft.length}/200
            </div>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          icon={<Plus className="h-3.5 w-3.5" />}
          onClick={addItem}
          disabled={!draft.trim()}
          className="shrink-0 active:scale-[0.97] transition-transform duration-[160ms] ease-[var(--ease-out)]"
        >
          添加
        </Button>
      </div>

      {/* 字段级 provenance：来源（设计系统 Select）+ 备注 */}
      <div className="flex items-start gap-[var(--space-2)] mt-[var(--space-2)] pt-[var(--space-2)] border-t border-[var(--hairline-light)]">
        <div className="flex items-center gap-[var(--space-0_5)] shrink-0">
          <Select value={source || undefined} onValueChange={onSourceChange}>
            <SelectTrigger
              className="w-[140px]"
              aria-label={`${label} 依据来源`}
              aria-required={sourceRequired || undefined}
            >
              <SelectValue placeholder="依据来源…" />
            </SelectTrigger>
            <SelectContent>
              {SOURCES.map((s) => (
                <SelectItem key={s} value={s}>{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {sourceRequired && (
            <span className="text-xs text-destructive" aria-hidden="true">*</span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <Input
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder="审校备注（可选）"
            className="w-full"
            maxLength={200}
            aria-label={`${label} 审校备注`}
          />
          {note.length > 0 && (
            <div className="text-xs text-muted-foreground text-right mt-[var(--space-0_5)]">
              {note.length}/200
            </div>
          )}
        </div>
      </div>
      <div className="text-xs text-muted-foreground mt-[var(--space-1)]">
        保存时以 <code>{fieldName}</code> 一次 POST /review 提交，记录审校人与依据来源。
      </div>
    </div>
  );
};

const FoodMaterialReviewPanel: React.FC<FoodMaterialReviewPanelProps> = ({
  open,
  materialId,
  onClose,
  onSaved,
}) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const role = (user?.role ?? '').toLowerCase();
  const canReview = role === 'admin' || role === 'formulator';

  const {
    data: detail,
    isLoading,
  } = useQuery<FoodMaterialDetail, Error>({
    queryKey: ['foodMaterial', materialId],
    queryFn: () => getFoodMaterial(materialId as number),
    enabled: open && materialId != null && canReview,
  });

  // 表单本地状态（初值严格来自接口，不预填任何编造内容）
  const [interactions, setInteractions] = useState<ReviewRow[]>([]);
  const [contraindications, setContraindications] = useState<ReviewRow[]>([]);
  const [originCountriesDraft, setOriginCountriesDraft] = useState('');
  const [msdsUrl, setMsdsUrl] = useState('');
  const [coaUrl, setCoaUrl] = useState('');
  // 字段级 provenance（仅对白名单字段 interactions/contraindications 有意义）
  const [interactionsSource, setInteractionsSource] = useState('');
  const [interactionsNote, setInteractionsNote] = useState('');
  const [contraindicationsSource, setContraindicationsSource] = useState('');
  const [contraindicationsNote, setContraindicationsNote] = useState('');
  // 原始快照，用于 dirty 比对 + 保存后逐字段回填
  const [original, setOriginal] = useState<{
    interactions: string[]; contraindications: string[];
    originCountries: string[]; msdsUrl: string; coaUrl: string;
  } | null>(null);
  // 已用接口值播种的原料 id（避免重复播种覆盖用户编辑）
  const [seededFor, setSeededFor] = useState<number | null>(null);

  // 审校判定（绑定 review_status 语义；随「保存审校」经 PATCH /review-status 落库）
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  // 驳回理由必填校验（P1-3）：UI 标了 * + aria-required，保存前必须真正拦截空值，
  // 否则「驳回」会以空理由落库 —— 「必填」成为空头承诺。
  const [rejectNoteError, setRejectNoteError] = useState<string | null>(null);

  // 分区展开状态（默认全折叠；播种时对「已有改动」的分区自动展开，避免审校人丢上下文）
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set());

  // 退出动画：`closing=true` 后面板播放滑出/遮罩淡出，onAnimationEnd 才回调真正 onClose。
  // Esc / 遮罩 / X / 取消 一律走 requestClose → 有未存改动先确认，无改动进入 closing 流程。
  const [closing, setClosing] = useState(false);
  const onCloseRef = React.useRef<() => void>(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  // 关闭守卫 + 保存后内联确认
  const [confirmClose, setConfirmClose] = useState(false);
  const [lastSave, setLastSave] = useState<{
    reviewed: number; optional: number; failed: string[];
    verdictCommitted: boolean; verdictFailed: boolean; verdictError?: string;
  } | null>(null);
  const lastSaveTimer = useRef<number | null>(null);

  // 详情到位后用接口真实值播种表单（render 阶段一次性 setState，React 官方推荐
  // 的「派生/重置状态」范式，替代 setState-in-effect 以满足 lint）。
  // 空字段保持为空，等专家录入，绝不预填。
  // 同时据「播种即改动」的分区初始化展开集合：已有改动的分区自动展开。
  if (detail && materialId != null && seededFor !== materialId) {
    const inter = toArray(detail.safety?.interactions);
    const contra = toArray(detail.safety?.contraindications);
    const origin = toArray(detail.origin_countries);
    const msds = typeof detail.msds_url === 'string' ? detail.msds_url : '';
    const coa = typeof detail.coa_url === 'string' ? detail.coa_url : '';
    setSeededFor(materialId);
    setInteractions(toRows(inter));
    setContraindications(toRows(contra));
    setOriginCountriesDraft(origin.join('、'));
    setMsdsUrl(msds);
    setCoaUrl(coa);
    setOriginal({ interactions: inter, contraindications: contra, originCountries: origin, msdsUrl: msds, coaUrl: coa });
    setVerdict(mapStatusToVerdict(detail.review_status));
    setRejectNote('');
    setRejectNoteError(null);
    // 播种时无任何用户改动 → 默认全折叠（干净总览）。保留扩展点：若有草稿可在此展开。
    setExpandedSections(new Set());
  }

  // 审校历史（provenance）：GET /review，按 reviewed_at desc
  const {
    data: reviewHistory,
    isLoading: historyLoading,
  } = useQuery<MaterialReviewResponse, Error>({
    queryKey: ['materialReview', materialId],
    queryFn: () => getMaterialReview(materialId as number),
    enabled: open && materialId != null && canReview,
  });

  const interactionsValues = rowsToValues(interactions);
  const contraindicationsValues = rowsToValues(contraindications);
  const originNow = originCountriesDraft
    .split(/[、,，;；\n]+/)
    .map((s) => s.trim())
    .filter((s) => s !== '');

  // 逐字段 dirty 判定（不预填，空就是空）
  const interactionsDirty = original ? !sameArray(interactionsValues, original.interactions) : false;
  const contraindicationsDirty = original ? !sameArray(contraindicationsValues, original.contraindications) : false;
  const originDirty = original ? !sameArray(originNow, original.originCountries) : false;
  const msdsDirty = original ? msdsUrl.trim() !== original.msdsUrl : false;
  const coaDirty = original ? coaUrl.trim() !== original.coaUrl : false;
  const isDirty = interactionsDirty || contraindicationsDirty || originDirty || msdsDirty || coaDirty;

  const dirtyKeys: FieldKey[] = [];
  if (interactionsDirty) dirtyKeys.push('interactions');
  if (contraindicationsDirty) dirtyKeys.push('contraindications');
  if (originDirty) dirtyKeys.push('originCountries');
  if (msdsDirty) dirtyKeys.push('msdsUrl');
  if (coaDirty) dirtyKeys.push('coaUrl');

  // 判定是否被改动（判定状态会落库，纳入关闭守卫）
  const initialVerdict = mapStatusToVerdict(detail?.review_status);
  const verdictDirty = verdict !== initialVerdict;

  const hasUnsaved = isDirty || verdictDirty;
  const pendingCount = dirtyKeys.length + (verdictDirty ? 1 : 0);

  /**
   * 保存：白名单字段走 POST /review（存值+留痕，一次一字段），
   * 非白名单可选字段各自走 PUT（纯存值，无 provenance）。
   * 用 Promise.allSettled 逐字段结算：成功字段清 dirty，失败字段保持可编辑。
   */
  const saveMutation = useMutation<
    { succeeded: (FieldKey | 'verdict')[]; reviewed: number; optional: number; failed: string[]; verdictCommitted: boolean; verdictFailed: boolean; verdictError?: string },
    Error
  >({
    mutationFn: async () => {
      if (materialId == null) throw new Error('缺少原料 ID');
      const tasks: { key: FieldKey | 'verdict'; provenance: boolean; run: () => Promise<unknown> }[] = [];

      // ── POST /review：白名单字段（记录 provenance）──
      if (interactionsDirty) {
        const body: MaterialFieldReviewCreate = { field_name: 'interactions', value: interactionsValues };
        if (interactionsSource) body.source = interactionsSource;
        if (interactionsNote.trim()) body.review_note = interactionsNote.trim();
        tasks.push({ key: 'interactions', provenance: true, run: () => reviewMaterialField(materialId, body) });
      }
      if (contraindicationsDirty) {
        const body: MaterialFieldReviewCreate = { field_name: 'contraindications', value: contraindicationsValues };
        if (contraindicationsSource) body.source = contraindicationsSource;
        if (contraindicationsNote.trim()) body.review_note = contraindicationsNote.trim();
        tasks.push({ key: 'contraindications', provenance: true, run: () => reviewMaterialField(materialId, body) });
      }

      // ── PUT：非白名单可选字段（纯存值，无 provenance），逐字段独立提交 ──
      if (originDirty) {
        const payload: FoodMaterialReviewUpdate = { origin_countries: originNow };
        tasks.push({ key: 'originCountries', provenance: false, run: () => updateFoodMaterial(materialId, payload) });
      }
      if (msdsDirty) {
        const payload: FoodMaterialReviewUpdate = { msds_url: msdsUrl.trim() };
        tasks.push({ key: 'msdsUrl', provenance: false, run: () => updateFoodMaterial(materialId, payload) });
      }
      if (coaDirty) {
        const payload: FoodMaterialReviewUpdate = { coa_url: coaUrl.trim() };
        tasks.push({ key: 'coaUrl', provenance: false, run: () => updateFoodMaterial(materialId, payload) });
      }

      // ── PATCH /review-status：审校判定落库（review_status + 驳回理由 review_note）──
      if (verdictDirty && verdict) {
        const status = VERDICT_TO_STATUS[verdict];
        const note = rejectNote.trim();
        tasks.push({
          key: 'verdict',
          provenance: false,
          run: () => updateMaterialReviewStatus(materialId, {
            review_status: status,
            ...(verdict === 'reject' && note ? { review_note: note } : {}),
          }),
        });
      }

      const results = await Promise.allSettled(tasks.map((t) => t.run()));
      const succeeded: (FieldKey | 'verdict')[] = [];
      const failed: (FieldKey | 'verdict')[] = [];
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') succeeded.push(tasks[i].key);
        else failed.push(tasks[i].key);
      });
      const reviewed = tasks.filter((t) => t.provenance && succeeded.includes(t.key)).length;
      const optional = tasks.filter((t) => !t.provenance && t.key !== 'verdict' && succeeded.includes(t.key)).length;
      const verdictCommitted = succeeded.includes('verdict');
      const verdictFailed = failed.includes('verdict');
      let verdictError: string | undefined;
      if (verdictFailed) {
        const idx = tasks.findIndex((t) => t.key === 'verdict');
        const reason = results[idx].status === 'rejected' ? (results[idx] as PromiseRejectedResult).reason : null;
        verdictError = extractApiErrorMessage(reason, '判定提交失败，请重试');
      }
      return {
        succeeded,
        reviewed,
        optional,
        failed: failed.filter((k): k is FieldKey => k !== 'verdict').map((k) => FIELD_LABELS[k]),
        verdictCommitted,
        verdictFailed,
        verdictError,
      };
    },
    onSuccess: ({ succeeded, reviewed, optional, failed, verdictCommitted, verdictFailed, verdictError }) => {
      // 逐字段回填原始快照：成功字段清 dirty，失败字段保持 dirty/可编辑
      setOriginal((prev) => {
        const base = prev ?? { interactions: [], contraindications: [], originCountries: [], msdsUrl: '', coaUrl: '' };
        const next = { ...base };
        if (succeeded.includes('interactions')) next.interactions = interactionsValues;
        if (succeeded.includes('contraindications')) next.contraindications = contraindicationsValues;
        if (succeeded.includes('originCountries')) next.originCountries = originNow;
        if (succeeded.includes('msdsUrl')) next.msdsUrl = msdsUrl.trim();
        if (succeeded.includes('coaUrl')) next.coaUrl = coaUrl.trim();
        return next;
      });
      // 清空本次成功留痕字段的 provenance 备注
      if (succeeded.includes('interactions')) { setInteractionsSource(''); setInteractionsNote(''); }
      if (succeeded.includes('contraindications')) { setContraindicationsSource(''); setContraindicationsNote(''); }

      setLastSave({ reviewed, optional, failed, verdictCommitted, verdictFailed, verdictError });
      if (lastSaveTimer.current != null) window.clearTimeout(lastSaveTimer.current);

      // 诚实反馈：留痕 / 可选 / 判定 / 失败 分开表述，绝不暗示未发生的 provenance
      const verdictBits: string[] = [];
      if (verdictCommitted) verdictBits.push('判定已落库');
      if (verdictFailed) verdictBits.push('判定提交失败');
      const verdictSuffix = verdictBits.length > 0 ? ` · ${verdictBits.join('，')}` : '';

      const anyFailure = failed.length > 0 || verdictFailed;
      if (reviewed === 0 && optional === 0 && !verdictCommitted && !verdictFailed && failed.length === 0) {
        // 理论上不会走到（无任何任务），保守提示
        toast.warning('没有可提交的改动');
      } else if (reviewed === 0 && failed.length === 0 && !verdictFailed) {
        if (verdictCommitted) toast.success(`审校判定已落库${optional > 0 ? `（另存 ${optional} 个可选字段）` : ''}`);
        else toast.success(`已保存（${optional} 个可选字段，未留审校痕迹）`);
      } else if (anyFailure) {
        const failBits: string[] = [];
        if (failed.length > 0) failBits.push(`${failed.join('、')} 保存失败`);
        if (verdictFailed) failBits.push(`判定提交失败（${verdictError ?? '请重试'}）`);
        const okBits: string[] = [];
        if (reviewed > 0) okBits.push(`已留痕 ${reviewed}`);
        if (verdictCommitted) okBits.push('判定已落库');
        toast.warning(`${okBits.length > 0 ? okBits.join(' · ') + '；' : ''}${failBits.join('；')}`);
      } else {
        toast.success(`审校已提交（${reviewed} 已留痕${optional > 0 ? ` · ${optional} 可选已存` : ''}${verdictSuffix}）`);
      }

      // 判定成功后刷新 detail.review_status：抽屉头徽标 + 「已审校」列表徽标同步更新
      queryClient.invalidateQueries({ queryKey: ['foodMaterial', materialId] });
      queryClient.invalidateQueries({ queryKey: ['materialReview', materialId] });
      onSaved?.();
      setConfirmClose(false);
    },
    onError: (err) => {
      toast.error(`保存失败：${err?.message ?? '请重试'}`);
      logger.error('[FoodMaterialReview] 保存失败:', err);
    },
  });

  const handleSave = () => {
    if (materialId == null) return;
    // 驳回理由必填强校验（P1-3）：选了「驳回」但理由为空 → 拦截提交、就地报错，不落库。
    if (verdict === 'reject' && rejectNote.trim() === '') {
      setRejectNoteError('驳回理由为必填项，请填写后再保存。');
      return;
    }
    if (!isDirty && !verdictDirty) return;
    saveMutation.mutate(undefined);
  };

  /** 关闭入口（关闭按钮 / Esc / 遮罩 / 取消）：进入退出动画流程；动画结束回调 onClose。
   * 有未保存改动时先确认（不动画、不关闭）；保存进行中不允许关闭。 */
  const requestClose = React.useCallback(() => {
    if (saveMutation.isPending) return; // 保存进行中不允许关闭，避免半途丢弃
    if (hasUnsaved) {
      setConfirmClose(true);
      return;
    }
    setClosing(true);
  }, [saveMutation.isPending, hasUnsaved]);

  const confirmDiscard = () => {
    setConfirmClose(false);
    setClosing(true);
  };

  /** 面板退出动画结束 → 回调 onClose 真正卸载（父组件把 open 置 false）。 */
  const handlePanelAnimationEnd = React.useCallback((e: React.AnimationEvent<HTMLDivElement>) => {
    if (!closing) return;
    if (e.target !== e.currentTarget) return;
    onCloseRef.current();
  }, [closing]);

  // 重新打开时复位 closing，确保从进入动画开始
  useEffect(() => {
    if (open) setClosing(false);
  }, [open]);

  // 退出动画超时兜底：onAnimationEnd 未触发（极端情况）时强制回调 onClose 卸载。
  // 260ms 略大于面板退出时长（200ms），正常路径 onAnimationEnd 会先触发。
  useEffect(() => {
    if (!closing) return undefined;
    const t = window.setTimeout(() => onCloseRef.current(), 260);
    return () => window.clearTimeout(t);
  }, [closing]);

  // ── 焦点管理（WCAG 2.4.3 / 4.1.2）──
  // 打开：记录触发元素，把焦点移入抽屉（优先关闭按钮，回退首个可聚焦元素）；
  // 关闭或卸载：把焦点还给触发元素。cleanup 成对移除/还原，StrictMode 双挂载安全。
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const previouslyFocusedRef = React.useRef<HTMLElement | null>(null);

  // 分区折叠的焦点回落（P1-2）：收起会把内容置 visibility:hidden，浏览器把焦点甩到
  // <body>，Esc 处理器的 `if (!inPanel) return` 随即失效（死区）。收起时若焦点在该分区
  // 内容里，主动把焦点移回头行切换按钮，保证焦点留在面板内、Esc 继续可用。
  const focusSectionToggle = useCallback((id: string) => {
    panelRef.current?.querySelector<HTMLElement>(`button[data-sec-toggle="${id}"]`)?.focus();
  }, []);
  const toggleSection = useCallback((id: string) => {
    const panel = panelRef.current;
    const content = panel?.querySelector<HTMLElement>(`#${CSS.escape(`${id}-content`)}`);
    const active = document.activeElement as HTMLElement | null;
    const focusInside = !!(content && active && content.contains(active));
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    if (focusInside && active) {
      active.blur(); // 焦点离开即将隐藏的输入，交给头行按钮接管
      focusSectionToggle(id);
    }
  }, [focusSectionToggle]);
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
  // Esc 走 requestClose（→ 关闭守卫），不再瞬时关闭。
  // 仅当焦点已在本抽屉内才拦截 Esc/Tab：避免与父详情抽屉（portal 兄弟）的键盘处理打架。
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      const panel = panelRef.current;
      if (!panel) return;
      const active = document.activeElement as HTMLElement | null;
      const inPanel = active != null && panel.contains(active);
      if (e.key === 'Escape') {
        if (!inPanel) return;
        e.stopPropagation();
        requestClose();
        return;
      }
      if (e.key === 'Tab') {
        const focusables = getDrawerFocusables(panel);
        if (focusables.length === 0) {
          if (inPanel) e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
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
  }, [open, requestClose]);

  // 打开时锁定 body 滚动 + 标记「审校抽屉打开」，供父详情抽屉的 Tab 陷阱让位。
  // 还原「进入前的」overflow 值而非盲目置 ''；属性成对增删，StrictMode 双挂载安全。
  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.setAttribute('data-review-panel-open', 'true');
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.removeAttribute('data-review-panel-open');
    };
  }, [open]);

  if (!open || materialId == null) return null;

  // 注：!canReview 不再另起居中 Dialog，改由下方 drawer 外壳内嵌权限空态渲染（P2-8），
  // 与正常审校态共用同一右侧抽屉（头/遮罩/关闭一致）。

  const reviewBadge = reviewStatusBadge(detail?.review_status);
  const historyCount = reviewHistory?.items.length ?? 0;
  const provenanceFilled = [originCountriesDraft.trim() !== '', msdsUrl.trim() !== '', coaUrl.trim() !== '']
    .filter(Boolean).length;
  const sectionIds = { interactions: 'sec-interactions', contraindications: 'sec-contraindications', provenance: 'sec-provenance', history: 'sec-history' } as const;

  const drawer = (
    <div
      className="fixed inset-0"
      role="dialog"
      aria-modal="true"
      aria-label={`专家审校: ${detail?.name_cn || `原料 #${materialId}`}`}
      /* 模态内容层（1001）> 父详情抽屉 backdrop（1000）：portal 兄弟节点稳定覆盖其上 */
      style={{ zIndex: 'var(--z-modal-content)' }}
    >
      <style>{`
        @keyframes fmReviewDrawerSlideIn {
          from { transform: translateX(100%); }
          to { transform: translateX(0); }
        }
        @keyframes fmReviewDrawerFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes fmReviewDrawerSlideOut {
          from { transform: translateX(0); }
          to { transform: translateX(100%); }
        }
        @keyframes fmReviewDrawerFadeOut {
          from { opacity: 1; }
          to { opacity: 0; }
        }
        .rm-scrim-in { animation: fmReviewDrawerFadeIn 180ms var(--ease-out); }
        .rm-panel-in { animation: fmReviewDrawerSlideIn 240ms var(--ease-drawer); }
        .rm-scrim-out { animation: fmReviewDrawerFadeOut 150ms var(--ease-out) forwards; }
        .rm-panel-out { animation: fmReviewDrawerSlideOut 200ms var(--ease-drawer) forwards; }
        @media (prefers-reduced-motion: reduce) {
          .rm-scrim-in { animation: fmReviewDrawerFadeIn 120ms var(--ease-out); }
          .rm-panel-in { animation: fmReviewDrawerFadeIn 120ms var(--ease-out); }
          .rm-scrim-out { animation: fmReviewDrawerFadeOut 80ms var(--ease-out) forwards; }
          .rm-panel-out { animation: fmReviewDrawerFadeOut 80ms var(--ease-out) forwards; }
        }
      `}</style>
      {/* 遮罩：主题自适应 --overlay-bg 令牌 + backdrop-blur-sm；点击走关闭守卫 */}
      <div
        className={cn('absolute inset-0 bg-[var(--overlay-bg)] backdrop-blur-sm', closing ? 'rm-scrim-out' : 'rm-scrim-in')}
        onClick={requestClose}
      />
      {/* 右侧面板：宽度对齐详情抽屉 560px；小屏（<560px）自动全宽 */}
      <div
        ref={panelRef}
        tabIndex={-1}
        className={cn(
          'absolute right-0 top-0 h-full w-full max-w-[560px] bg-background shadow-[var(--shadow-modal)] flex flex-col border-l border-border',
          closing ? 'rm-panel-out' : 'rm-panel-in',
        )}
        onAnimationEnd={handlePanelAnimationEnd}
      >
        {/* 头部：标题 + 当前审校状态徽章 + 关闭 */}
        <div className="shrink-0 border-b border-border p-[var(--space-apple-md)] flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-[var(--space-2)] flex-wrap">
              <ShieldCheck className="h-5 w-5 text-primary shrink-0" aria-hidden="true" />
              <h2 className="text-lg font-bold truncate">
                专家审校 · {detail?.name_cn || `原料 #${materialId}`}
              </h2>
            </div>
            {/* aria-describedby 目标：一句精简说明（长提示已下放分区/tooltip，降噪） */}
            <div
              id="review-info-text"
              className="flex items-center gap-[var(--space-1_5)] text-xs text-muted-foreground mt-1"
            >
              <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>表单已载入当前值；空字段表示尚未录入，系统不预填。</span>
            </div>
          </div>
          <div className="flex items-center gap-[var(--space-2)] shrink-0">
            <Badge variant={reviewBadge.variant} title={`当前状态：${reviewBadge.label}`}>
              {reviewBadge.label}
            </Badge>
            <Button
              variant="ghost"
              size="icon"
              aria-label="关闭"
              onClick={requestClose}
              className="h-11 w-11 min-w-[44px] min-h-[44px] active:scale-[0.97] transition-transform"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* 权限不足：复用同一抽屉外壳（而非另起居中 Dialog），内嵌权限空态，保持交互一致（P2-8）。
            注：detail/history 查询在 !canReview 时不会发起（enabled 门控），此处 detail 恒为 undefined。 */}
        {!canReview ? (
          <div className="flex-1 overflow-y-auto p-[var(--space-apple-md)] flex items-center justify-center">
            <div className="flex flex-col items-center text-center gap-[var(--space-2)] max-w-[320px]">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-muted/50">
                <Lock className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
              </span>
              <div className="text-sm font-semibold text-foreground">权限不足</div>
              <div className="text-xs text-muted-foreground">
                专家审校需要管理员或配方师权限。如需审校，请联系管理员开通相应角色。
              </div>
              <Button variant="outline" size="sm" onClick={requestClose} className="mt-[var(--space-1)]">
                关闭
              </Button>
            </div>
          </div>
        ) : (
          <>
        {/* 内容（可滚动）：判定卡置顶 + 折叠分区卡 */}
        <div className="flex-1 overflow-y-auto p-[var(--space-apple-md)] space-y-[var(--space-apple-md)]">
          {isLoading ? (
            <>
              <style>{SKELETON_STYLE_CSS}</style>
              <PanelSkeleton />
            </>
          ) : (
            <>
              {/* 审校判定（主任务·置顶常显）：随「保存审校」经 PATCH /review-status 落库 */}
              <section
                className="rounded-[var(--radius-Apple-md)] border border-[var(--hairline-light)] bg-background/50 p-[var(--space-apple-md)]"
                aria-labelledby="verdict-title"
              >
                <div className="flex items-center justify-between gap-[var(--space-2)] mb-[var(--space-2)]">
                  <span id="verdict-title" className="text-sm font-semibold">审校判定</span>
                  <Badge variant={reviewBadge.variant} className="text-xs">
                    当前：{reviewBadge.label}
                  </Badge>
                </div>
                <div
                  className="inline-flex items-center rounded-full border border-[var(--hairline-light)] p-[var(--space-0_5)] gap-[var(--space-0_5)]"
                  role="radiogroup"
                  aria-label="审校判定"
                >
                  {VERDICT_OPTIONS.map((opt) => {
                    const active = verdict === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={saveMutation.isPending}
                        aria-disabled={saveMutation.isPending || undefined}
                        onClick={() => {
                          const nextVerdict = active ? null : opt.value;
                          setVerdict(nextVerdict);
                          // 切离「驳回」时清除驳回理由校验错误，避免残留提示
                          if (nextVerdict !== 'reject' && rejectNoteError) setRejectNoteError(null);
                        }}
                        className={cn(
                          'min-h-[44px] px-[var(--space-4)] rounded-full border text-sm font-medium transition-colors duration-[160ms] ease-[var(--ease-out)] active:scale-[0.97] transition-transform',
                          active
                            ? opt.activeClass
                            : 'border-transparent text-muted-foreground hover:bg-accent/40',
                          // 驳回恒用危险色文字以示区分
                          opt.value === 'reject' && !active && 'text-[var(--badge-rejected-text)]',
                          // 提交中禁用：不可误触，保持可读
                          saveMutation.isPending && 'opacity-50 pointer-events-none',
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {verdict === 'reject' && (
                  <div className="mt-[var(--space-2)]">
                    <label htmlFor="reject-reason-input" className="text-xs text-muted-foreground">
                      驳回理由<span className="text-[var(--color-error)]" aria-hidden="true">*</span>
                    </label>
                    <Input
                      id="reject-reason-input"
                      value={rejectNote}
                      onChange={(e) => {
                        setRejectNote(e.target.value);
                        // 用户开始输入即清除校验错误，避免错误提示滞留
                        if (rejectNoteError) setRejectNoteError(null);
                      }}
                      placeholder="驳回原因（将随判定一并落库，便于复核追溯）"
                      className={cn('mt-[var(--space-1)]', rejectNoteError && 'border-destructive focus-visible:ring-destructive')}
                      maxLength={200}
                      aria-label="驳回理由"
                      aria-required="true"
                      aria-invalid={rejectNoteError ? true : undefined}
                      aria-describedby={rejectNoteError ? 'reject-reason-error' : undefined}
                    />
                    {rejectNoteError ? (
                      <div
                        id="reject-reason-error"
                        role="alert"
                        className="mt-[var(--space-1)] flex items-start gap-[var(--space-1_5)] text-xs text-[var(--color-error)]"
                      >
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-[1px]" aria-hidden="true" />
                        <span>{rejectNoteError}</span>
                      </div>
                    ) : (
                      <div className="text-xs text-muted-foreground mt-[var(--space-0_5)]">
                        驳回状态与理由均随「保存审校」经 PATCH /review-status 落库，可复核追溯。
                      </div>
                    )}
                  </div>
                )}

                {/* 判定提交结果内联反馈（错误保持可编辑以便重试） */}
                {lastSave?.verdictFailed && verdictDirty && (
                  <div
                    role="alert"
                    className="mt-[var(--space-2)] flex items-start gap-[var(--space-1_5)] rounded-[var(--radius-Apple-sm)] border border-[var(--badge-rejected-border)] bg-[var(--badge-rejected-bg)] p-[var(--space-apple-sm)] text-xs text-[var(--badge-rejected-text)]"
                  >
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-[1px]" />
                    <span>判定提交失败：{lastSave.verdictError ?? '请重试'}。判定仍可编辑，调整后重新保存即可。</span>
                  </div>
                )}
                {lastSave?.verdictCommitted && !verdictDirty && (
                  <div className="mt-[var(--space-2)] inline-flex items-center gap-[var(--space-1)] text-xs text-[var(--color-success)]">
                    <Check className="h-3.5 w-3.5" />
                    判定已落库
                  </div>
                )}

                <div className="text-xs text-muted-foreground mt-[var(--space-2)]">
                  选定判定后点底部「保存审校」提交。
                </div>
              </section>

              {/* 相互作用（白名单·留痕）：默认折叠，头行计数 + dirty 圆点 */}
              <CollapsibleSection
                id={sectionIds.interactions}
                title="相互作用"
                icon={<Info className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />}
                count={`${interactions.length} 条`}
                dirty={interactionsDirty}
                open={expandedSections.has(sectionIds.interactions)}
                onToggle={() => toggleSection(sectionIds.interactions)}
              >
                <AuditedListEditor
                  label="相互作用 (interactions)"
                  fieldName="interactions"
                  hint="药物/食材配伍相互作用，每条一项。"
                  items={interactions}
                  onChange={setInteractions}
                  originalItems={original?.interactions ?? []}
                  source={interactionsSource}
                  onSourceChange={setInteractionsSource}
                  note={interactionsNote}
                  onNoteChange={setInteractionsNote}
                  sourceRequired={interactionsDirty}
                />
              </CollapsibleSection>

              {/* 禁忌（白名单·留痕）：默认折叠，头行计数 + dirty 圆点 */}
              <CollapsibleSection
                id={sectionIds.contraindications}
                title="禁忌"
                icon={<AlertTriangle className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />}
                count={`${contraindications.length} 条`}
                dirty={contraindicationsDirty}
                open={expandedSections.has(sectionIds.contraindications)}
                onToggle={() => toggleSection(sectionIds.contraindications)}
              >
                <AuditedListEditor
                  label="禁忌 (contraindications)"
                  fieldName="contraindications"
                  hint="使用禁忌/不适宜人群，每条一项。"
                  items={contraindications}
                  onChange={setContraindications}
                  originalItems={original?.contraindications ?? []}
                  source={contraindicationsSource}
                  onSourceChange={setContraindicationsSource}
                  note={contraindicationsNote}
                  onNoteChange={setContraindicationsNote}
                  sourceRequired={contraindicationsDirty}
                />
              </CollapsibleSection>

              {/* 溯源信息（可选·非白名单·走 PUT 不留痕）：默认折叠，头行已填计数 + dirty 圆点 */}
              <CollapsibleSection
                id={sectionIds.provenance}
                title="溯源信息（可选）"
                icon={<Info className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />}
                count={`${provenanceFilled}/3 已填`}
                dirty={originDirty || msdsDirty || coaDirty}
                open={expandedSections.has(sectionIds.provenance)}
                onToggle={() => toggleSection(sectionIds.provenance)}
              >
                <div className="text-xs text-muted-foreground mb-[var(--space-2)]">
                  以下字段不在审校白名单内，保存走 PUT 纯存值，<b>不记录审校 provenance</b>。
                </div>
                <div className="space-y-[var(--space-2)]">
                  <div>
                    <label className="text-xs text-muted-foreground">原产国 (origin_countries，用、或,分隔)</label>
                    <Input
                      value={originCountriesDraft}
                      onChange={(e) => setOriginCountriesDraft(e.target.value)}
                      placeholder="如：中国、蒙古"
                      className="mt-[var(--space-1)]"
                      maxLength={200}
                      aria-label="原产国"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground">MSDS 链接</label>
                    <Input
                      value={msdsUrl}
                      onChange={(e) => setMsdsUrl(e.target.value)}
                      placeholder="https://..."
                      className="mt-[var(--space-1)]"
                      maxLength={500}
                      aria-label="MSDS 链接"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground">COA 链接</label>
                    <Input
                      value={coaUrl}
                      onChange={(e) => setCoaUrl(e.target.value)}
                      placeholder="https://..."
                      className="mt-[var(--space-1)]"
                      maxLength={500}
                      aria-label="COA 链接"
                    />
                  </div>
                </div>
              </CollapsibleSection>

              {/* 审校历史（provenance）：默认折叠，头行计数；展开看历史卡 */}
              <CollapsibleSection
                id={sectionIds.history}
                title="审校历史"
                icon={<History className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />}
                count={`${historyCount} 条`}
                open={expandedSections.has(sectionIds.history)}
                onToggle={() => toggleSection(sectionIds.history)}
              >
                {historyLoading ? (
                  <div className="text-xs text-muted-foreground py-[var(--space-2)]">加载审校历史...</div>
                ) : historyCount === 0 ? (
                  <div className="text-xs text-muted-foreground rounded-[var(--radius-Apple-sm)] border border-dashed border-[var(--hairline-light)] p-[var(--space-apple-sm)]">
                    暂无审校记录
                  </div>
                ) : (
                  <div className="space-y-[var(--space-2)]">
                    {reviewHistory!.items.map((it: MaterialFieldReviewItem) => (
                      <div
                        key={it.id}
                        className="rounded-[var(--radius-Apple-sm)] border border-[var(--hairline-light)] p-[var(--space-apple-sm)] bg-background/40"
                      >
                        <div className="flex items-center gap-[var(--space-2)] flex-wrap mb-[var(--space-1)]">
                          <Badge variant="info">{it.field_name}</Badge>
                          {it.source && <Badge variant="secondary">来源：{it.source}</Badge>}
                          <span className="text-xs text-muted-foreground">
                            审校人 #{it.reviewed_by}
                            {it.reviewed_at ? ` · ${it.reviewed_at.replace('T', ' ').slice(0, 19)}` : ''}
                          </span>
                        </div>
                        <div className="text-xs break-words text-foreground">
                          值：{Array.isArray(it.value) ? (it.value as unknown[]).join('、') : String(it.value ?? '—')}
                        </div>
                        {it.review_note && (
                          <div className="text-xs text-muted-foreground mt-[var(--space-0_5)]">备注：{it.review_note}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CollapsibleSection>
            </>
          )}
        </div>

        {/* 粘性保存条：左=改动摘要，右=取消 + 保存审校；上方挂关闭守卫确认条 */}
        <div className="shrink-0 border-t border-border bg-background p-[var(--space-apple-md)] space-y-[var(--space-apple-sm)]">
          {confirmClose && (
            <div
              role="alertdialog"
              aria-labelledby="confirm-close-title"
              className="flex items-center justify-between gap-[var(--space-2)] rounded-[var(--radius-Apple-sm)] border border-[var(--badge-rejected-border)] bg-[var(--badge-rejected-bg)] p-[var(--space-apple-sm)]"
            >
              <div id="confirm-close-title" className="text-sm text-foreground">
                放弃 {pendingCount} 处改动？未保存的审校内容将丢失。
              </div>
              <div className="flex items-center gap-[var(--space-2)] shrink-0">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmClose(false)}
                  className="active:scale-[0.97] transition-transform duration-[160ms] ease-[var(--ease-out)]"
                >
                  继续编辑
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={confirmDiscard}
                  className="active:scale-[0.97] transition-transform duration-[160ms] ease-[var(--ease-out)]"
                >
                  放弃并关闭
                </Button>
              </div>
            </div>
          )}
          <div className="flex items-center justify-between gap-[var(--space-3)]">
            <div className="text-sm text-muted-foreground flex items-center gap-[var(--space-1_5)] flex-wrap min-w-0">
              {(isDirty || verdictDirty) ? (
                <>
                  <span className="shrink-0">将提交 {pendingCount} 处改动：</span>
                  {isDirty && dirtyKeys.map((k) => (
                    <Badge key={k} variant="info" className="text-xs">{FIELD_LABELS[k]}</Badge>
                  ))}
                  {verdictDirty && (
                    <Badge variant="info" className="text-xs">审校判定</Badge>
                  )}
                </>
              ) : lastSave && (lastSave.failed.length > 0 || lastSave.verdictFailed) ? (
                <>
                  <AlertTriangle className="h-3 w-3 text-[var(--color-warning)]" />
                  {[
                    ...(lastSave.failed.length > 0 ? [`${lastSave.failed.join('、')} 保存失败`] : []),
                    ...(lastSave.verdictFailed ? ['判定提交失败'] : []),
                  ].join('；')} 仍待提交
                </>
              ) : lastSave ? (
                <span className="inline-flex items-center gap-[var(--space-1)] text-[var(--color-success)]">
                  <Check className="h-3.5 w-3.5" />
                  {[
                    ...(lastSave.reviewed > 0 ? ['已留痕'] : lastSave.optional > 0 ? [`已保存（${lastSave.optional} 个可选字段）`] : []),
                    ...(lastSave.verdictCommitted ? ['判定已落库'] : []),
                  ].join(' · ') || '已保存'} · 刚刚
                </span>
              ) : (
                <><AlertTriangle className="h-3 w-3" /> 无改动</>
              )}
            </div>
            <div className="flex items-center gap-[var(--space-2)] shrink-0">
              <Button
                variant="ghost"
                size="sm"
                onClick={requestClose}
                className="active:scale-[0.97] transition-transform duration-[160ms] ease-[var(--ease-out)]"
              >
                取消
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<Save className="h-3.5 w-3.5" />}
                loading={saveMutation.isPending}
                disabled={!isDirty && !verdictDirty}
                onClick={handleSave}
                className="active:scale-[0.97] transition-transform duration-[160ms] ease-[var(--ease-out)]"
              >
                保存审校
              </Button>
            </div>
          </div>
        </div>
          </>
        )}
      </div>
    </div>
  );

  // Portal 到 body（父详情抽屉之后），避免被父级 overflow 裁剪
  if (typeof document === 'undefined') return null;
  return createPortal(drawer, document.body);
};

export default FoodMaterialReviewPanel;
