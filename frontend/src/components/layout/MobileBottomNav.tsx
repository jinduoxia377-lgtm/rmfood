/**
 * MobileBottomNav — 移动端底部导航栏（v3 层级统一版）
 *
 * v3 变更（对应 Apple HIG 审查 + 层级统一）：
 * - "更多"面板 z-600→z-450：低于命令面板（z-500），避免压住全局浮层
 *   （原 600 会与命令面板及未来的 z-500+ 浮层冲突，层级语义错乱）
 * - 面板内 NavLink 去除全量 end：与 Rail/抽屉同用 startsWith 高亮逻辑
 * - 激活指示点 4px→6px + 主色描边光圈（触控环境可感知）
 * - 条目与"更多"按钮加 active:scale-95 press-down 反馈
 * - 标签去西文 letter-spacing（中文不需 0.05em）
 */
import { useState, useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import {
  MoreHorizontal,
  X,
} from 'lucide-react';
import {
  filterNavByRole,
  isActive as isNavActive,
  NAV_GROUPS,
} from '@/components/layout/navConfig';
import { useAuthStore } from '@/stores/auth';

interface BottomNavItem {
  to: string;
  key: string;
  label: string;
  icon: React.ComponentType<any>;
  badge?: number;
}

// 默认显示的项数（留 1 个给"更多"）
const VISIBLE_COUNT = 4;

export default function MobileBottomNav() {
  const { user } = useAuthStore();
  const { t } = useTranslation();
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const morePanelRef = useRef<HTMLDivElement>(null);
  // 2026-12 a11y 审计（缺陷 3，WCAG 2.4.3）：「更多」触发按钮与面板关闭按钮的 ref，
  // 用于面板开/关时的焦点管理（开→聚焦关闭按钮，关→焦点还给触发按钮）。
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const moreCloseRef = useRef<HTMLButtonElement>(null);

  // 根据用户角色过滤底部导航项
  const filteredItems = filterNavByRole(NAV_GROUPS, user?.role as string)
    .flatMap((g) => g.items)
    .filter((item) => [
      '/dashboard', '/formulas', '/experiments', '/ai',
      '/analytics', '/notifications', '/settings',
    ].includes(item.to));

  const visibleItems: BottomNavItem[] = filteredItems.slice(0, VISIBLE_COUNT).map((i) => ({
    to: i.to,
    key: i.key,
    label: i.label,
    icon: i.icon,
    badge: i.badge,
  }));

  const moreItems: BottomNavItem[] = filteredItems.slice(VISIBLE_COUNT).map((i) => ({
    to: i.to,
    key: i.key,
    label: i.label,
    icon: i.icon,
    badge: i.badge,
  }));

  // Escape 键关闭"更多"面板
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && moreOpen) setMoreOpen(false);
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [moreOpen]);

  // 面板打开时锁定 body 滚动
  useEffect(() => {
    if (moreOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [moreOpen]);

  // 焦点管理（2026-12 a11y 审计缺陷 3，WCAG 2.4.3）：
  // aria-modal 对话框须管理焦点 —— 打开时初始焦点进面板，Tab/Shift+Tab 在面板内
  // 循环（关闭按钮 + 菜单链接），关闭时焦点回到「更多」触发按钮。
  // Esc 关闭仍由上方 document 级 handler 负责，此处不重复监听。
  useEffect(() => {
    if (!moreOpen) return;
    // 初始焦点：面板内关闭按钮（比焦点到容器更稳；容器 tabIndex=-1 时读屏易空报）
    moreCloseRef.current?.focus({ preventScroll: true });

    const panel = morePanelRef.current;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !panel) return;
      // 可聚焦元素：关闭按钮 + 面板内全部链接（当前 5 个）
      const focusables: HTMLElement[] = [
        moreCloseRef.current,
        ...Array.from(panel.querySelectorAll<HTMLElement>('a')),
      ].filter((el): el is HTMLElement => el !== null && !el.hasAttribute('disabled'));
      if (focusables.length === 0) return;
      const idx = focusables.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey) {
        if (idx <= 0) {
          // 首个上 Shift+Tab → 跳回末个
          e.preventDefault();
          focusables[focusables.length - 1].focus();
        }
      } else if (idx === focusables.length - 1) {
        // 末个上 Tab → 跳回首个
        e.preventDefault();
        focusables[0].focus();
      }
    };
    panel?.addEventListener('keydown', handleKeyDown);
    return () => {
      panel?.removeEventListener('keydown', handleKeyDown);
      // 面板已卸载（本 effect 随 moreOpen=false 清理）：焦点还给「更多」触发按钮
      // （若布局组件随路由卸载，触发按钮可能已不存在，用 ?. 防御）
      document.querySelector<HTMLElement>('[data-more-trigger]')?.focus();
    };
  }, [moreOpen]);

  return (
    <>
      {/* 底部导航栏 */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-[150]"
        style={{
          /* A-11：原 56px 装不下「44px 图标 + 2px 间距 + 12px 标签(≈17px 行高)」
             = 63px，标签被挤压。抬到 64px（仍在 iOS 底部栏 56~64 的常规范畴），
             图标容器同步 40→44 以满足 WCAG 2.5.5。
             2026-12：改取 --bottom-nav-height 令牌（值仍为 64px），
             与 SiteFooter 的让位量同源 —— 此前两处各自硬编码 64px。
             2026-12 壳层修复：height 必须把安全区**加在高度上**。原来
             height:64px + paddingBottom:env(safe-area) 在 border-box 下会把
             34px 安全区从 64px 里扣掉，iOS 上内容盒只剩 30px（44px 图标直接溢出）。
             现在盒子 = 64 + 安全区，内容盒恒为 64，与页脚让位量一致。 */
          height:
            'calc(var(--bottom-nav-height, 64px) + var(--safe-area-inset-bottom, 0px))',
          background: 'var(--bg-surface, #ffffff)',
          borderTop: '1px solid var(--border-color, #e2e8f0)',
          backdropFilter: 'blur(16px) saturate(180%)',
          WebkitBackdropFilter: 'blur(16px) saturate(180%)',
          boxShadow: 'var(--shadow-sm, 0 1px 3px rgba(0,0,0,0.06))',
          paddingBottom: 'var(--safe-area-inset-bottom, 0px)',
        }}
        aria-label={t('nav.mobileBottomNav')}
      >
        <div className="flex items-stretch h-full">
          {/* 常驻导航项 */}
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.to, location.pathname);
            const label = t(`nav.items.${item.key}`);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/dashboard'}
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 flex-1 transition-all duration-200 active:scale-95',
                  'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500',
                )}
                aria-label={label}
                aria-current={active ? 'page' : undefined}
              >
                {/* 图标容器 — 44×44（A-11：40→44，WCAG 2.5.5 最小触控尺寸）, radius-xl */}
                <div
                  className="relative flex items-center justify-center transition-all duration-200"
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: active ? 'var(--radius-xl, 16px)' : '0',
                    background: active ? 'var(--color-primary-container, #ecfdf5)' : 'transparent',
                  }}
                >
                  <Icon size={22} strokeWidth={active ? 2 : 1.75} />
                  {/* 激活指示点 — 强化：4px→6px，加主色描边光圈，触控环境可感知 */}
                  {active && (
                    <div
                      className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full"
                      style={{ background: 'var(--color-primary, #10b981)', boxShadow: '0 0 0 2px var(--bg-surface, #ffffff)' }}
                    />
                  )}
                </div>
                {/* 标签 — text-overline 12px（A-11 由 11px 抬级），去西文 tracking（中文不需 0.05em） */}
                <span
                  className="truncate px-1"
                  style={{
                    fontSize: 'var(--text-overline, 12px)',
                    fontWeight: active ? 600 : 400,
                    color: active ? 'var(--color-primary, #10b981)' : 'var(--text-secondary, #64748b)',
                    lineHeight: '1.45',
                    letterSpacing: '0',
                  }}
                >
                  {label}
                </span>
                {/* 徽章 */}
                {item.badge && !active && (
                  <div
                    className="absolute top-1 right-1 w-4 h-4 flex items-center justify-center rounded-full text-xs font-bold text-white"
                    style={{ background: 'var(--color-error, #ef4444)' }}
                  >
                    {item.badge}
                  </div>
                )}
              </NavLink>
            );
          })}

          {/* 更多按钮 */}
          <button
            ref={moreTriggerRef}
            data-more-trigger=""
            onClick={() => setMoreOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 flex-1 transition-all duration-200 focus:outline-none"
            style={{ color: 'var(--text-secondary, #64748b)' }}
            aria-label={t('nav.moreNav')}
          >
            <div
              className="flex items-center justify-center w-11 h-11 rounded-xl transition-all duration-200 active:scale-95"
              style={{ background: 'var(--bg-surface-hover, #f1f5f9)', borderRadius: 'var(--radius-xl, 16px)' }}
            >
              <MoreHorizontal size={20} strokeWidth={1.75} />
            </div>
            <span
              className="truncate px-1"
              style={{
                fontSize: 'var(--text-overline, 12px)',
                fontWeight: 500,
                lineHeight: '1.45',
              }}
            >
              {t('common.more')}
            </span>
          </button>
        </div>
      </nav>

      {/* "更多"面板 — z-[450]，低于命令面板 z-500，高于底部导航 150 与抽屉 400，层级统一 */}
      {moreOpen && (
        <div className="fixed inset-0 z-[450] flex items-end justify-center">
          {/* 遮罩 — 覆盖全页（含底部导航），阻止主内容点击。
              2026-12 a11y 审计（缺陷 2）：移除原 role="button" + tabIndex={0}。
              aria-hidden 已把遮罩移出辅助技术/键盘焦点的语义树，但 tabIndex 仍留
              键盘焦点 → 读屏用户 Tab 到此听到空白（焦点与读屏内容脱节的"幻影停点"）。
              裁决：遮罩点击仅为触屏用户关闭面板的便利通道，键盘用户走关闭按钮/Esc，
              故保留 aria-hidden="true" 与 onClick，去掉 role 与 tabIndex。 */}
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity duration-300"
            onClick={() => setMoreOpen(false)}
            aria-hidden="true"
          />

          {/* 面板内容 */}
          <div
            ref={morePanelRef}
            className="relative w-full max-w-lg animate-slide-up"
            style={{
              background: 'var(--bg-surface, #ffffff)',
              borderTopLeftRadius: 'var(--radius-2xl, 24px)',
              borderTopRightRadius: 'var(--radius-2xl, 24px)',
              boxShadow: 'var(--shadow-modal, 0 20px 60px rgba(0,0,0,0.2))',
              paddingBottom: 'var(--safe-area-inset-bottom, 0px)',
            }}
            role="dialog"
            aria-modal="true"
            aria-label={t('nav.moreNav')}
          >
            {/* 拖拽手柄 */}
            <div className="flex justify-center pt-3 pb-2">
              <div
                className="w-10 h-1 rounded-full"
                style={{ background: 'var(--border-color, #e2e8f0)' }}
              />
            </div>

            {/* 标题栏 */}
            <div
              className="flex items-center justify-between px-5 pb-3 border-b"
              style={{ borderColor: 'var(--border-color, #e2e8f0)' }}
            >
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary, #0f172a)', fontSize: '16px' }}>
                {t('nav.moreFunctions')}
              </h2>
              {/* 2026-12 a11y 审计：
                  缺陷 1（WCAG 2.5.8）：关闭按钮触控目标原 36×36（p-2 + 20px 图标）< 44×44，
                  改 w-11 h-11（44px）grid 居中，观感不变（仅扩热区）。
                  缺陷 3（WCAG 2.4.3）：挂 moreCloseRef —— 面板打开时（上方焦点 effect）
                  初始焦点落到本按钮，Tab/Shift+Tab 循环也包含本按钮；aria-modal 对话框
                  由此形成完整焦点管理。 */}
              <button
                ref={moreCloseRef}
                onClick={() => setMoreOpen(false)}
                className="w-11 h-11 shrink-0 grid place-items-center rounded-xl transition-all duration-200 hover:bg-[var(--bg-surface-hover)] focus:outline-none focus:ring-2 focus:ring-primary-500"
                aria-label={t('common.close')}
                style={{ color: 'var(--text-secondary, #64748b)', borderRadius: 'var(--radius-xl, 16px)' }}
              >
                <X size={20} strokeWidth={2} />
              </button>
            </div>

            {/* 菜单项 */}
            <div
              className="px-5 py-3 space-y-1 overflow-y-auto"
              style={{ maxHeight: 'calc(60vh - 80px)' }}
            >
              {moreItems.length > 0 ? moreItems.map((item) => {
                const Icon = item.icon;
                const itemActive = isNavActive(item.to, location.pathname);
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/dashboard'}
                    onClick={() => setMoreOpen(false)}
                    className={cn(
                      'flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200',
                      itemActive ? 'bg-[var(--color-primary-container)]' : 'hover:bg-[var(--bg-surface-hover)]',
                    )}
                    style={{ color: itemActive ? 'var(--color-primary)' : 'var(--text-primary)' }}
                    aria-current={itemActive ? 'page' : undefined}
                  >
                    <div
                      className="flex items-center justify-center w-10 h-10 rounded-xl shrink-0 transition-all duration-200"
                      style={{
                        borderRadius: 'var(--radius-xl, 16px)',
                        background: itemActive ? 'var(--color-primary)' : 'var(--bg-surface-elevated, #f1f5f9)',
                        color: itemActive ? 'white' : 'var(--text-secondary)',
                      }}
                    >
                      <Icon size={20} strokeWidth={1.75} />
                    </div>
                    <span className="flex-1 font-medium" style={{ fontSize: '14px', fontFamily: 'var(--font-sans)' }}>
                      {t(`nav.items.${item.key}`)}
                    </span>
                    {item.badge && (
                      <span
                        className="flex items-center justify-center font-semibold min-w-[20px] h-5 px-1.5 rounded-full text-xs text-white"
                        style={{ background: 'var(--color-error, #ef4444)' }}
                      >
                        {item.badge}
                      </span>
                    )}
                    {itemActive && (
                      <div className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--color-primary)' }} />
                    )}
                  </NavLink>
                );
              }) : (
                <div className="px-4 py-6 text-center text-sm" style={{ color: 'var(--text-muted, #94a3b8)' }}>
                  {t('nav.noMoreFunctions')}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
