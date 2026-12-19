/**
 * NewsShareBar — 分享条（04-design §5.9）
 *
 * 只做两件事：复制链接、邮件分享。不接第三方 SDK（隐私 + 体积 + 追踪）。
 * 复制失败（非安全上下文 / 无剪贴板权限）时提示手动复制，不静默失败。
 */
import { useEffect, useState } from 'react';
import { Check, Copy, Mail } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function NewsShareBar({ title, url }: { title: string; url: string }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (status === 'idle') return;
    const timer = window.setTimeout(() => setStatus('idle'), 2400);
    return () => window.clearTimeout(timer);
  }, [status]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  };

  const statusText =
    status === 'copied'
      ? t('pages.news.detail.copied')
      : status === 'failed'
        ? t('pages.news.detail.copyFailed')
        : '';

  return (
    <div className="news-share">
      <span className="news-share__label">{t('pages.news.detail.shareLabel')}</span>
      <button type="button" className="news-share__btn" onClick={copy}>
        {status === 'copied' ? (
          <Check size={16} aria-hidden="true" />
        ) : (
          <Copy size={16} aria-hidden="true" />
        )}
        {t('pages.news.detail.copyLink')}
      </button>
      <a
        className="news-share__btn"
        href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(url)}`}
      >
        <Mail size={16} aria-hidden="true" />
        {t('pages.news.detail.shareEmail')}
      </a>
      {/* 状态用 role="status" 播报，不依赖视觉提示 */}
      <span className="news-share__status" role="status">
        {statusText}
      </span>
    </div>
  );
}
