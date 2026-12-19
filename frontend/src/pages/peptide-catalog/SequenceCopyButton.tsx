/**
 * 序列复制按钮（列表区与序列详情页共用）
 *
 * 只负责复制单条序列；剪贴板不可用（非安全上下文/权限拒绝）时静默失败，
 * 值本身仍可手动选中，不因复制失败打断页面。
 */
import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface SequenceCopyButtonProps {
  value: string;
  label: string;
  copiedLabel: string;
}

export default function SequenceCopyButton({
  value,
  label,
  copiedLabel,
}: SequenceCopyButtonProps) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      className="catalog-value__copy catalog-sequences__copy"
      aria-label={copied ? copiedLabel : label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        } catch {
          // 剪贴板不可用时静默失败
        }
      }}
    >
      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
    </button>
  );
}
