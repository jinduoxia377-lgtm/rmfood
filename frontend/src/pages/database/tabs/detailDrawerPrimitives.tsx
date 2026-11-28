/**
 * 详情抽屉共享展示原语
 *
 * 从 FoodMaterialDetailDrawer 抽出的【纯展示、零业务依赖】原语，供
 * FoodMaterialDetailDrawer 与 RetailProductDetailDrawer 等同构抽屉共同消费，
 * 避免 Section/InfoRow 在多个抽屉里复制出两份漂移实现（DRY）。
 *
 * 设计约束：
 * - 【i18n 中立】：本文件不含任何硬编码业务文案。Section/InfoRow 的标题、label、
 *   空值占位全部由调用方以 props 传入（调用方负责翻译）。这样同一原语可服务
 *   中文/英文/德文三语而无需改动。
 * - 【主题令牌】：间距/圆角全部走 Apple 令牌（--space-apple-* / --radius-Apple-*），
 *   不硬编码 px。
 * - 【诚实渲染】：hasValue/asArray/text 只做归一与判空，绝不臆造内容；
 *   空值占位符由调用方决定（不同域对「无」的措辞不同，如安全字段需区分
 *   「未检测」vs「确认无」）。
 *
 * 抽取自 FoodMaterialDetailDrawer.tsx（hasValue/asArray/text/Section/InfoRow/AnimatedCollapse）。
 * 金标准本轮不切换（避免回归稳定文件），后续单独一轮再接入本文件。
 */
import React from 'react';

/** 字段非空（排除 null/undefined/空串/纯空白） */
export function hasValue(v: unknown): boolean {
  return v !== null && v !== undefined && String(v).trim() !== '';
}

/**
 * 把后端可能为 string / string[] / object[] / null 的字段归一为字符串数组。
 * - string：按常见分隔符（; ，、换行）拆分
 * - object[]：取 name/text/title/value 之一作标签
 * - null/空 → []
 */
export function asArray(value: unknown): string[] {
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
    return value
      .split(/[;；,，、\n]+/)
      .map((s) => s.trim())
      .filter((s) => s !== '');
  }
  return [String(value)];
}

/** 单值文本：null/undefined/空串 → 占位符（默认 '—'，调用方可覆盖） */
export function text(value: unknown, placeholder = '—'): string {
  if (value == null) return placeholder;
  const s = String(value).trim();
  return s === '' ? placeholder : s;
}

/** 分区容器：icon + 标题 + 圆角边框卡（bg-background/50），纵向堆叠的基本单元 */
export const Section: React.FC<{
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  /** 传入则渲染 id 锚点，供顶部横幅 scrollIntoView 跳转 */
  id?: string;
}> = ({ title, icon, children, id }) => (
  <div className="mb-[var(--space-apple-md)]" id={id}>
    <div className="flex items-center gap-1.5 mb-[var(--space-apple-sm)]">
      {icon}
      <span className="text-sm font-semibold">{title}</span>
    </div>
    <div className="rounded-[var(--radius-Apple-sm)] border border-border p-[var(--space-apple-md)] bg-background/50">
      {children}
    </div>
  </div>
);

/** 信息行：label 左 / value 右，底部分隔线（末行自动去除），窄值自然换行 */
export const InfoRow: React.FC<{ label: React.ReactNode; value: React.ReactNode }> = ({ label, value }) => (
  <div className="flex justify-between gap-4 py-1.5 border-b border-border/50 text-sm last:border-b-0">
    <span className="text-muted-foreground shrink-0">{label}</span>
    <span className="font-medium text-right break-words">{value}</span>
  </div>
);

/**
 * 平滑展开/折叠（CSS grid-rows 0fr→1fr 技巧）。
 * 替代 `{open && …}` 的瞬时挂载/卸载，消除高度突变的 reflow 跳动。
 * 关闭时内容用 visibility:hidden 移出 Tab 焦点序与读屏树。
 * reduced-motion：全局 environment.css 归零时长 + motion-reduce:transition-none 双保险。
 */
export const AnimatedCollapse: React.FC<{ open: boolean; children: React.ReactNode }> = ({ open, children }) => (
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
 * 收集抽屉面板内可聚焦元素，用于 Tab 焦点陷阱循环。
 */
export function getDrawerFocusables(panel: HTMLElement): HTMLElement[] {
  const selector =
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(panel.querySelectorAll<HTMLElement>(selector));
}
