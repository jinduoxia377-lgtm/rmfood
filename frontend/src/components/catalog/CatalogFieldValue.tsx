/**
 * CatalogFieldValue — 详情字段值渲染
 *
 * 被详情页复用，按 CatalogField.catalogFieldKind 切换形态：
 * - sequence：等宽字体 + 复制按钮（序列/缩写）
 * - spec：把「项目：限值」多行文本渲染成两列规格表（同样提供复制按钮，整段原文一次复制）
 * - chips：按顿号/分号/逗号拆分后渲染成标签流
 * - table：结构化多列数据（表头 + 行矩阵，数据在 catalogFieldTable）
 * - text：普通段落（保留换行）
 *
 * 所有数据值均为数据源原文，统一标 lang="zh-CN" 让屏幕阅读器用中文发音；
 * 数值型与拉丁学名本身语言中性，同样处理不影响可读性。
 */
import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Badge } from '@/components/ui';
import type { CatalogField } from '@/types/catalog';

interface CatalogFieldValueProps {
  field: CatalogField;
  copyLabel: string;
  copiedLabel: string;
  /**
   * text 形态旁的告警标签（由页面注入已翻译文案）。
   * 目前用于「性味含毒性描述」：只做文本提示，不改 is_toxic、不下毒性结论。
   */
  badge?: string;
  /**
   * table 形态的表头覆盖：由页面注入 i18n 文案。
   * 缺省时回退 field.catalogFieldTable.catalogFieldTableHead（数据层给的兜底中文）。
   */
  tableHead?: string[];
  /**
   * table 形态的可访问名称（由 CatalogFieldGroup 用字段标签注入）。
   * 表格是数据值矩阵，没有它屏幕阅读器只会读出一串单元格。
   */
  tableLabel?: string;
}

/** 「项目：限值」→ [项目, 限值]；没有分隔符时整行作为值 */
function splitSpecLine(line: string): [string, string] {
  const index = line.indexOf('：');
  if (index <= 0) return ['', line];
  return [line.slice(0, index), line.slice(index + 1)];
}

/**
 * 复制按钮（sequence 与 spec 共用）。
 *
 * 复制目标始终是字段原文 `catalogFieldValue`：spec 形态上屏的是拆表后的两列，
 * 但用户要粘贴给同事/供应商的是原始「项目：限值」文本，拆表不应改变剪贴板内容。
 */
function CopyButton({
  value,
  copyLabel,
  copiedLabel,
}: {
  value: string;
  copyLabel: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      className="catalog-value__copy"
      aria-label={copied ? copiedLabel : copyLabel}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        } catch {
          // 剪贴板不可用（非安全上下文/权限拒绝）时静默失败，值本身仍可手动选中
        }
      }}
    >
      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
    </button>
  );
}

export default function CatalogFieldValue({
  field,
  copyLabel,
  copiedLabel,
  badge,
  tableHead,
  tableLabel,
}: CatalogFieldValueProps) {
  const value = field.catalogFieldValue;
  const kind = field.catalogFieldKind ?? 'text';

  if (kind === 'sequence') {
    return (
      <div className="catalog-value catalog-value--sequence">
        <code lang="en">{value}</code>
        <CopyButton value={value} copyLabel={copyLabel} copiedLabel={copiedLabel} />
      </div>
    );
  }

  if (kind === 'spec') {
    const rows = value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map(splitSpecLine);
    return (
      // 表格 + 复制按钮并排：规格表是纯文本矩阵，用户常要整段带走（报价/验收单）
      <div className="catalog-value__spec">
        <div className="catalog-value__scroll catalog-value__spec-scroll">
          <table className="catalog-value catalog-value--spec">
            {/* 键值表没有列头，靠 caption 给读屏一个表名（同 table 形态保持一致） */}
            <caption className="sr-only">{tableLabel || field.catalogFieldLabel}</caption>
            <tbody>
              {rows.map(([label, spec], index) => (
                <tr key={`${label}-${index}`}>
                  <th scope="row" lang="zh-CN">
                    {label}
                  </th>
                  <td lang="zh-CN">{spec}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <CopyButton value={value} copyLabel={copyLabel} copiedLabel={copiedLabel} />
      </div>
    );
  }

  if (kind === 'table') {
    const table = field.catalogFieldTable;
    // 没有数据体就整块不渲染：调用方（CatalogFieldGroup）已按「有无行」过滤，
    // 这里再守一道，避免半成品字段把页面渲染崩掉
    if (!table) return null;

    const head =
      tableHead && tableHead.length > 0 ? tableHead : table.catalogFieldTableHead;
    const rows = table.catalogFieldTableRows;
    // 列数以表头和最长行的较大值为准：某行多出几列时宁可多渲染几列（单元格画「—」），
    // 也不能把数据静默丢掉
    const columns = Math.max(head.length, ...rows.map((row) => row.length));
    const captionText =
      tableLabel && tableLabel.trim() !== '' ? tableLabel : head.filter(Boolean).join(' / ');

    return (
      // 外层负责横向滚动：成分表 5 列在窄屏放不下，整表滑动比把长标识挤成竖排可读
      <div className="catalog-value__scroll">
        <table className="catalog-value catalog-value--table">
          {/* 可访问名称走 caption（读屏会先念它）；页面没给标签时用表头拼一个 */}
          <caption className="sr-only">{captionText}</caption>
          <thead>
            <tr>
              {Array.from({ length: columns }, (_, index) => (
                <th key={`head-${index}`} scope="col">
                  {head[index] ?? ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={`row-${rowIndex}`}>
                {Array.from({ length: columns }, (_, cellIndex) => {
                  const cell = row[cellIndex] ?? '';
                  const text = cell === '' ? '—' : cell;
                  // 首列是行标识（项目名），用行表头让读屏按「项目 → 定义 → 标注」顺序播报
                  return cellIndex === 0 ? (
                    <th key={cellIndex} scope="row" lang="zh-CN">
                      {text}
                    </th>
                  ) : (
                    // 空串画成「—」：表示数据源没给这个值，而不是数值为 0
                    <td key={cellIndex} lang="zh-CN">
                      {text}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (kind === 'chips') {
    const chips = value
      .split(/[、；,，]/)
      .map((chip) => chip.trim())
      .filter(Boolean);
    return (
      // 分层/合规类 chips 是「A 自产主攻」「【待核】」这类中文原文，标 zh-CN 让读屏正确发音
      <div className="catalog-value catalog-value--chips" lang="zh-CN">
        {chips.map((chip) => (
          <span key={chip} className="catalog-value__chip">
            {chip}
          </span>
        ))}
      </div>
    );
  }

  if (kind === 'list') {
    const items = (value.includes('；') || value.includes(';'))
      ? value.split(/[；;]/)
      : value.split('。').map((item) => `${item.trim()}。`);
    const cleaned = items.map((item) => item.trim()).filter((item) => item && item !== '。');
    return (
      <ul className="catalog-value catalog-value--list" lang="zh-CN">
        {cleaned.map((item, index) => (
          <li key={`${index}-${item.slice(0, 10)}`}>{item}</li>
        ))}
      </ul>
    );
  }

  const text = (
    <p className="catalog-value catalog-value--text" lang="zh-CN">
      {value}
    </p>
  );
  // 没有标签时保持原 DOM（不额外套一层 div），避免影响其他目录页的排版
  if (!badge) return text;

  return (
    <div className="catalog-value-row">
      {text}
      <Badge variant="warning" className="catalog-value__badge">
        {badge}
      </Badge>
    </div>
  );
}
