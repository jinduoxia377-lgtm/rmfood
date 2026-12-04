/**
 * PublicLayout — 公开页面统一布局
 * 轻量导航栏 + 内容区 + 页脚，适用于 landing 以外的公开页面
 */
import { Link } from 'react-router-dom';
import { Beaker } from 'lucide-react';
import { BRAND_CONFIG } from '@/config';
import SiteFooter from '@/components/layout/SiteFooter';

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-grid" style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}>
      {/* 导航栏 */}
      <nav style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-color)', height: 56, display: 'flex', alignItems: 'center' }}>
        <div className="max-w-6xl mx-auto px-[var(--space-apple-md)] sm:px-6 lg:px-8 w-full flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-[var(--radius-Apple-sm)] flex items-center justify-center shrink-0" style={{ background: '#059669' }}>
              <Beaker size={14} color="white" strokeWidth={2.2} />
            </div>
            <span className="font-bold text-[15px] tracking-tight" style={{ color: 'var(--text-primary)' }}>{BRAND_CONFIG.name}</span>
          </Link>
          <div className="flex items-center gap-4">
            <Link to="/landing" className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}
              onMouseEnter={e => { (e.currentTarget as HTMLAnchorElement).style.color = 'var(--text-primary)'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLAnchorElement).style.color = 'var(--text-muted)'; }}
            >首页</Link>
            <Link to="/login" className="text-sm font-semibold px-[var(--space-apple-md)] py-2 rounded-[var(--radius-Apple-sm)] text-white" style={{ background: 'var(--text-primary)' }}>
              免费试用
            </Link>
          </div>
        </div>
      </nav>

      {/* 内容区 */}
      <main className="flex-1">
        {children}
      </main>

      {/* 页脚 */}
      <SiteFooter variant="info" />
    </div>
  );
}
