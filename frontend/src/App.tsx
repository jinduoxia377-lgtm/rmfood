/**
 * RMFOOD 应用根组件
 * 路由配置、认证守卫、QueryProvider
 *
 * 使用 react-router-dom v7 的 createBrowserRouter + RouterProvider
 *
 * 🔒 P3-1: lazyWithPreload 懒加载策略：
 * - 首屏关键页面（登录、仪表盘）同步加载
 * - 其他页面使用懒加载 + 空闲预加载
 * - 大体积模块（图表/导出）延迟加载
 */
import { createBrowserRouter, RouterProvider, Navigate } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/utils/queryClient';
import { useEffect, Suspense, type ReactNode } from 'react';

import { useAuthStore } from '@/stores/auth';
import { usePlan, type PlanFeature } from '@/utils/plan';
import LandingPage from '@/pages/landing/LandingPage';
import HomePage from '@/pages/home/HomePage';
import InvitationAcceptPage from '@/pages/invitations/InvitationAcceptPage';
import { UserRole } from '@/types/index';
import { ThemeProvider } from '@/stores/ThemeProvider';
// T-R1 / D-41：原此处 import { RadixThemeProvider } from '@/theme/RadixThemeProvider'。
// 该 Provider 依赖 @radix-ui/themes，但后者的 styles.css 从未被导入（全仓 0 引用），
// 导致 <Theme> 只渲染出一个没有令牌定义的 wrapper，其内联 --accent-* 覆盖也无效。
// 已移除该依赖与 Provider（仅 2 个消费点，均为非必要包装），令牌体系统一由
// styles/tokens/{base,dark}.css + .dark 类负责。
import MainLayout from '@/components/layout/MainLayout';
import BillingPage from '@/pages/billing/BillingPage';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ModuleErrorBoundary } from '@/components/ai/features';
import { ToastProvider } from '@/components/ui/Toast';
import { ToastContainer } from '@/components/ui/ToastContainer';
import { ShortcutHelpProvider } from '@/hooks/useKeyboardShortcuts.tsx';
import { AiQuotaNotice } from '@/components/ai/AiQuotaNotice';

// 🔒 P3-1: 可预加载懒加载（空闲时预加载）
import { lazyWithPreload } from '@/components/LazyLoad.tsx';

// 🔒 P3-1: 关键页面直接导入，确保首屏加载速度
// 这些文件体积小，同步加载无影响首屏性能
import LoginPage from '@/pages/auth/LoginPage';
import ForgotPasswordPage from '@/pages/auth/ForgotPasswordPage';
import ResetPasswordPage from '@/pages/auth/ResetPasswordPage';
import DashboardPage from '@/pages/dashboard/DashboardPage';
import RadixDemoPage from '@/pages/radix-demo/RadixDemoPage';


// 🔒 P3-1: 公开信息页面（无需认证）
const DocsPage = lazyWithPreload(() => import('@/pages/public/DocsPage'));
const ApiDocsPage = lazyWithPreload(() => import('@/pages/public/ApiDocsPage'));
const FaqsPage = lazyWithPreload(() => import('@/pages/public/FaqsPage'));
const AboutPage = lazyWithPreload(() => import('@/pages/public/AboutPage'));
const CareersPage = lazyWithPreload(() => import('@/pages/public/CareersPage'));
const PrivacyPage = lazyWithPreload(() => import('@/pages/public/PrivacyPage'));
const TermsPage = lazyWithPreload(() => import('@/pages/public/TermsPage'));
const WhitelistApplyPage = lazyWithPreload(() => import('@/pages/whitelist/WhitelistApplyPage'));

// 企业首页拆分出的 section 独立路由页（公开、多语言 URL）。
// 懒加载对齐上方公开信息页风格；HomePage 仍同步加载（首屏根入口）。
const PlatformPage = lazyWithPreload(() => import('@/pages/PlatformPage'));
const InnovationPage = lazyWithPreload(() => import('@/pages/InnovationPage'));
const DataPage = lazyWithPreload(() => import('@/pages/DataPage'));
const StoriesPage = lazyWithPreload(() => import('@/pages/StoriesPage'));
const AboutPlatformPage = lazyWithPreload(() => import('@/pages/AboutPlatformPage'));

// 页面懒加载
const FormulaListPage = lazyWithPreload(() => import('@/pages/formula/FormulaListPage'));
const FormulaNewPage = lazyWithPreload(() => import('@/pages/formula/FormulaNewPage'));
const FormulaDetailPage = lazyWithPreload(() => import('@/pages/formula/FormulaDetailPage'));
const FormulaEditPage = lazyWithPreload(() => import('@/pages/formula/FormulaEditPage'));
const FormulaTemplatesPage = lazyWithPreload(() => import('@/pages/formula/FormulaTemplatesPage'));
const FormulaComparePage = lazyWithPreload(() => import('@/pages/formula/FormulaComparePage'));
const FormulaTestPage = lazyWithPreload(() => import('@/pages/formula/FormulaTestPage'));
const FormulaCasesPage = lazyWithPreload(() => import('@/pages/formula/FormulaCasesPage'));
const FormulaCaseDetailPage = lazyWithPreload(() => import('@/pages/formula/FormulaCaseDetailPage'));

// 🔒 P3-1: 数据管理 - 中等体积
const ExperimentListPage = lazyWithPreload(() => import('@/pages/experiment/ExperimentListPage'));
const ExperimentDetailPage = lazyWithPreload(() => import('@/pages/experiment/ExperimentDetailPage'));
const ExperimentNewPage = lazyWithPreload(() => import('@/pages/experiment/ExperimentNewPage'));
const ExperimentEditPage = lazyWithPreload(() => import('@/pages/experiment/ExperimentEditPage'));
const ExperimentCalendarPage = lazyWithPreload(() => import('@/pages/experiment/ExperimentCalendarPage'));
const ExperimentSharePage = lazyWithPreload(() => import('@/pages/experiment/ExperimentSharePage'));

// 🔒 Phase 3-5: DOE · 稳定性 · 文档提取
const DoePage = lazyWithPreload(() => import('@/pages/experiment/DoePage'));
const StabilityPage = lazyWithPreload(() => import('@/pages/stability/StabilityPage'));
const DocumentExtractPage = lazyWithPreload(() => import('@/pages/documents/DocumentExtractPage'));

// 🔒 Phase 5: 合规检查 · 配料分析 · 标签生成
const ComplianceCheckPage = lazyWithPreload(() => import('@/pages/compliance/ComplianceCheckPage'));
const LabelCheckPage = lazyWithPreload(() => import('@/pages/label/LabelCheckPage'));
const IngredientAnalysisPage = lazyWithPreload(() => import('@/pages/ingredient/IngredientAnalysisPage'));
const LabelGeneratorPage = lazyWithPreload(() => import('@/pages/labels/LabelGeneratorPage'));

// 🔒 P3-1: 批记录管理 - Phase 1 数据底座
const BatchListPage = lazyWithPreload(() => import('@/pages/batch/BatchListPage'));
const BatchCreatePage = lazyWithPreload(() => import('@/pages/batch/BatchCreatePage'));
const BatchDetailPage = lazyWithPreload(() => import('@/pages/batch/BatchDetailPage'));
const TracePage = lazyWithPreload(() => import('@/pages/batch/TracePage'));

// 🔒 P3-1: AI 相关页面 - 大体积，懒加载
const AIAssistantPage = lazyWithPreload(() => import('@/pages/ai/AIAssistantPage'));
const AcademicReportPage = lazyWithPreload(() => import('@/pages/academic/AcademicReportPage'));

// 🔒 P3-1: 数据库页面 - 数据密集型
const DatabasePage = lazyWithPreload(() => import('@/pages/database/DatabasePage'));
// 🔒 P3-1: 肽链结构分析页面
const PeptideStructurePage = lazyWithPreload(() => import('@/pages/peptide-structure/PeptideStructurePage'));
// 🔒 P3-1: 合规标准页面 - 独立页面
const RegulationsPage = lazyWithPreload(() => import('@/pages/regulations/RegulationsPage'));

// 🔒 术语管理页面
const TerminologyPage = lazyWithPreload(() => import('@/pages/terminology/TerminologyPage'));

// 🔒 P3-1: 用户/设置/通知 - 标准懒加载
const UserManagementPage = lazyWithPreload(() => import('@/pages/user/UserManagementPage'));
const SettingsPage = lazyWithPreload(() => import('@/pages/settings/SettingsPage'));
const NotificationPage = lazyWithPreload(() => import('@/pages/notification/NotificationPage'));
const WorkflowPage = lazyWithPreload(() => import('@/pages/workflow/WorkflowPage'));
const AgentPage = lazyWithPreload(() => import('@/pages/agent/AgentPage'));

// 🔒 P3-1: 管理员页面 - 大体积（含图表/审计功能）
const AuditLogPage = lazyWithPreload(() => import('@/pages/admin/AuditLogPage'));
const CollaborationInquiriesPage = lazyWithPreload(() => import('@/pages/admin/CollaborationInquiriesPage'));

// 🔒 P3-1: 404 页面 - 极小文件同步加载
const NotFoundPage = lazyWithPreload(() => import('@/pages/NotFoundPage'));

// 🔒 P3-1: Token 可视化文档页面
const TokenDocPage = lazyWithPreload(() => import('@/pages/TokenDocPage'));

// 🔒 P3-1: SSS 企业级功能页面 - 大体积，懒加载
const AnalyticsPage = lazyWithPreload(() => import('@/pages/analytics/AnalyticsPage'));
const OrganizationsPage = lazyWithPreload(() => import('@/pages/organizations/OrganizationsPage'));
const OrganizationDetailPage = lazyWithPreload(() => import('@/pages/organizations/components/OrganizationDetail'));
const IntegrationsPage = lazyWithPreload(() => import('@/pages/integrations/IntegrationsPage'));

/**
 * 页面过渡动画 — 已移至 MainLayout 内部，避免双重嵌套
 * App.tsx 不再包裹 PageTransition
 */

/* ═══════════════════════════════════════════
   路由守卫组件
   ═══════════════════════════════════════════ */

/**
 * 认证守卫：未登录跳转到登录页 + 登录后 fetchUser
 * ✅ 修复：添加 isLoading 检查，避免 Zustand persist 异步恢复导致的竞态条件
 */
function AuthGuard({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading, fetchUser } = useAuthStore();

  useEffect(() => {
    if (isAuthenticated) {
      fetchUser();
    }
  }, [isAuthenticated, fetchUser, isLoading]);

  // ✅ 关键修复：如果正在加载（persist 还没恢复），显示 loading 而不是立即重定向
  if (isLoading) {
    return <LoadingComponent />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

/**
 * 已登录守卫：登录后跳转到仪表盘
 * P2-2：补 isLoading 检查 —— persist 异步恢复/启动静默检查完成前，
 * 已登录用户刷新 /login 会闪现登录页（isAuthenticated 尚为 false）。
 * 加载中返回 LoadingComponent，避免闪现。
 */
function GuestGuard({ children }: { children: ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isLoading = useAuthStore((s) => s.isLoading);

  if (isLoading) {
    return <LoadingComponent />;
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

/**
 * 管理员权限守卫：非管理员跳转到仪表盘
 * ✅ 修复：添加 isLoading + user=null 检查，避免 persist 异步恢复导致的竞态条件
 * ✅ 修复：角色比较使用 toUpperCase() 兼容 API 返回的小写 'admin'
 */
function AdminGuard({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const isLoading = useAuthStore((s) => s.isLoading);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  if (isLoading) {
    return <LoadingComponent />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (!user) {
    return <LoadingComponent />;
  }

  if ((user.role as string).toLowerCase() !== UserRole.ADMIN) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

/**
 * 专业版守卫：用户 plan 不满足功能所需最低版本时，跳转到升级/套餐页（/billing）。
 * 免费-专业版分割（规格 §4.3）：专业路由加守卫，不满足跳转升级。
 */
function PlanGuard({ feature, children }: { feature: PlanFeature; children: ReactNode }) {
  const isLoading = useAuthStore((s) => s.isLoading);
  const { hasFeature } = usePlan();

  if (isLoading) {
    return <LoadingComponent />;
  }

  if (!hasFeature(feature)) {
    return <Navigate to="/billing" replace />;
  }

  return <>{children}</>;
}

// 加载组件，用于Suspense的fallback
const LoadingComponent = () => (
  /* D-74 配套：显式绑定画布令牌，避免依赖祖先容器的背景色
     （曾因 MainLayout 根容器在暗色下仍是浅底而出现 2.45:1 的「加载中…」）。 */
  <div className="flex items-center justify-center h-screen" style={{ backgroundColor: 'var(--bg-canvas)' }}>
    <div className="text-center">
      <div
        className="inline-block rounded-full h-8 w-8 border-t-2 border-b-2 animate-spin mb-4"
        style={{
          borderColor: 'var(--color-primary-600, var(--color-primary, var(--color-primary-400)))',
          borderTopColor: 'var(--color-primary, var(--color-primary-400))',
        }}
      ></div>
      <p className="text-neutral-600 dark:text-neutral-400">加载中...</p>
    </div>
  </div>
);

/**
 * 白名单申请页预加载：登录页挂载时提前加载该页面资源，
 * 用户点击「申请准入」跳转时无需等待网络加载。
 */
function WhitelistPreload() {
  useEffect(() => {
    WhitelistApplyPage.preload();
  }, []);
  return null;
}

/**
 * 根路径组件 — 未登录展示企业官网首页（HomePage），已登录跳转仪表盘
 *
 * v8：企业官网首页独立于促销落地页。/ 是站点根入口，未登录访客看到的是
 * 企业门户首页（HomePage，含 SEO canonical http://rmfood.cn/），
 * 而非促销落地页（LandingPage 已移至 /landing，canonical http://rmfood.cn/landing）。
 */
// 导出仅供回归测试（src/tests/RootRoute.test.tsx）断言"登录态仍渲染首页"，
// 业务代码请勿从 App.tsx 直接引 RootRoute。
export function RootRoute() {
  /* 2026-12 修复（登录后看不到首页）：
     旧实现是 `if (isAuthenticated) return <Navigate to="/dashboard" replace />`，
     于是同一套路由对游客渲染首页、对登录用户却永远弹去仪表盘 —— 用户登录后
     访问站点根 URL（书签、外链、地址栏直接输入 localhost:3000）就再也回不到
     企业官网首页。这属于明显的可用性倒退，且游客与登录用户看到的站点根入口
     应当一致（企业官网是公开资产，不属于某个身份）。
     现在 / 对任何身份都渲染 HomePage：
       - 登录动作本身仍由 LoginPage 落 /dashboard，进入工作台的路径不变；
       - 首页导航与底部 CTA 在登录态直接指向 /dashboard（见 HomeChrome /
         HomePage），不会再绕 /login 触发 GuestGuard 再弹一次；
       - 不再需要在 isAuthenticated 期间等 /auth/me（原 loading 闸门只为
         "重定向前别闪首页"），匿名与登录用户都能立刻拿到首页，LCP 不再
         被最长 15s 的认证检查拖住。 */
  return <HomePage />;
}

/* ═══════════════════════════════════════════
   路由配置 (react-router-dom v7)
   ═══════════════════════════════════════════ */

// 企业首页 section 独立路由页的 (路径 → 元素) 表，用于生成 /en/* /de/* 多语言前缀路由。
// 与 zh 默认路由共用同一懒加载组件；i18n.ts 依 pathname 首段推导初始语言。
const SECTION_LANG_ROUTES = [
  { path: '/platform', element: <Suspense fallback={<LoadingComponent />}><PlatformPage /></Suspense> },
  { path: '/innovation', element: <Suspense fallback={<LoadingComponent />}><InnovationPage /></Suspense> },
  { path: '/data', element: <Suspense fallback={<LoadingComponent />}><DataPage /></Suspense> },
  { path: '/stories', element: <Suspense fallback={<LoadingComponent />}><StoriesPage /></Suspense> },
  { path: '/about-platform', element: <Suspense fallback={<LoadingComponent />}><AboutPlatformPage /></Suspense> },
];

const router = createBrowserRouter([
  // 公开路由 — 登录页
  {
    path: '/login',
    element: (
      <GuestGuard>
        <WhitelistPreload />
        <LoginPage />
      </GuestGuard>
    ),
  },
  // 公开路由 — 密码找回
  {
    path: '/forgot-password',
    element: (
      <GuestGuard>
        <ForgotPasswordPage />
      </GuestGuard>
    ),
  },
  // 公开路由 — 重置密码 (邮件链接指向 /auth/reset-password?token=...)
  {
    path: '/auth/reset-password',
    element: (
      <GuestGuard>
        <ResetPasswordPage />
      </GuestGuard>
    ),
  },
  // 公开路由 — 白名单申请流程页（含倒计时，未登录访客专用）
  {
    path: '/whitelist-apply',
    element: (
      <GuestGuard>
        <Suspense fallback={<LoadingComponent />}>
          <WhitelistApplyPage />
        </Suspense>
      </GuestGuard>
    ),
  },
  // 公开路由 — 公官网着陆页
  {
    path: '/landing',
    element: <LandingPage />,
  },
  // 公开路由 — 着陆页多语言 URL（/en/landing /de/landing）。
  //
  // 背景：此前这两个 URL 无匹配路由，被兜底守卫弹到 /login —— 英文/德文访客
  // 拿着 /en/landing 链接（外部投放/历史外链）只能看到登录页，是死胡同。
  //
  // 为什么是重定向而不是渲染 LandingPage：
  //   实测 landing 仅 CTABanner / Pricing / FAQ 三个组件接了 t()，
  //   Hero、Algorithms、DataSources、Features、Pipeline、PainPoints、UseCases、
  //   SocialProof、PeptideMaterials、Navbar、ProductPreview 及四个预览 Tab
  //   全部硬编码中文；且内容本身是中国市场专属（Pricing 预算档是 10-50 万人民币、
  //   PainPoints 讲中医药配伍）。直接暴露 /en/landing 会得到一个约 85% 是中文的
  //   页面 —— 比登录墙更伤可信度。
  //
  // 过渡语义：把「想看着陆页」的意图导到已完整三语化的企业首页（/en、/de，
  //   实测 108 组合全绿）。like-for-like 的落地页本地化完成后再改回渲染 LandingPage，
  //   彼时 pages/landing/SEO.tsx 已按语言输出 canonical/hreflang，可直接复用。
  { path: '/en/landing', element: <Navigate to="/en" replace /> },
  { path: '/de/landing', element: <Navigate to="/de" replace /> },
  // 公开路由 — 接受组织邀请
  {
    path: '/invitations/accept',
    element: <InvitationAcceptPage />,
  },
  // 公开路由 — 信息页面
  { path: '/docs',   element: <DocsPage /> },
  { path: '/api-docs', element: <ApiDocsPage /> },
  { path: '/faqs',   element: <FaqsPage /> },
  { path: '/about',  element: <AboutPage /> },
  { path: '/careers', element: <CareersPage /> },
  { path: '/privacy', element: <PrivacyPage /> },
  { path: '/terms',   element: <TermsPage /> },

  // 公开路由 — 企业首页 section 独立路由页（zh 默认路径）。
  // 各页 = SectionLayout 包裹对应 section + 页级 SEO（canonical 自指，hreflang 互指 /en /de）。
  // 需 Suspense 包裹（lazyWithPreload），对齐其它懒加载公开页。
  { path: '/platform',       element: <Suspense fallback={<LoadingComponent />}><PlatformPage /></Suspense> },
  { path: '/innovation',     element: <Suspense fallback={<LoadingComponent />}><InnovationPage /></Suspense> },
  { path: '/data',           element: <Suspense fallback={<LoadingComponent />}><DataPage /></Suspense> },
  { path: '/stories',        element: <Suspense fallback={<LoadingComponent />}><StoriesPage /></Suspense> },
  { path: '/about-platform', element: <Suspense fallback={<LoadingComponent />}><AboutPlatformPage /></Suspense> },

  // 公开路由 — section 页多语言 URL（/en/* /de/*）。
  // i18n.ts 的 langFromPath() 读 pathname 首段（/en/x→en-US、/de/x→de-DE），
  // 因此这些前缀页初始语言自动正确，无需改 i18n.ts。路由本身与 zh 版渲染同一组件。
  ...SECTION_LANG_ROUTES.flatMap(({ path, element }) => [
    { path: `/en${path}`, element },
    { path: `/de${path}`, element },
  ]),

  // 公开路由 — 企业官网首页（站点根入口，对任何身份可见）
  // / 不再被 AuthGuard 包裹：AuthGuard 会把未登录访客弹到 /login，
  // 而企业首页必须对游客可见。
  // 2026-12 修复：RootRoute 不再对已登录用户重定向到 /dashboard —— 那会让登录用户
  // 再也回不到官网首页（游客能看、登录用户看不到）。进入工作台改由首页导航 CTA
  // （HomeChrome）、应用壳侧边栏「官网首页」与登录动作本身承担。
  {
    path: '/',
    element: <RootRoute />,
  },
  // 公开路由 — 多语言首页静态 URL（GEO hreflang：/en /de 为声明给 AI 引擎的独立语言 URL）。
  // 与 / 等价、仅初始语言不同：i18n.ts 初始语言读 URL 路径（/en→en-US、/de→de-DE），
  // RootRoute 对任何身份渲染 HomePage，因此 /en /de 同样对登录用户可见。
  // 构建期 home-snapshot.mjs 为 /en /de 各产出预渲染静态页，AI 爬虫不执行 JS 也能读到对应语言全文。
  {
    path: '/en',
    element: <RootRoute />,
  },
  {
    path: '/de',
    element: <RootRoute />,
  },

  // 受保护路由 — 无 path 的布局路由，仅提供 AuthGuard + MainLayout 外壳
  // 子路由均使用绝对路径（/dashboard、/formulas …），布局本身不占用路径段。
  {
    element: (
      <AuthGuard>
        <MainLayout />
      </AuthGuard>
    ),
    children: [
      { path: 'formula', element: <Navigate to="/formulas" replace /> },
      {
        path: 'dashboard',
        element: <DashboardPage />,
      },
      {
        path: 'billing',
        element: <BillingPage />,
      },
      {
        path: 'radix-demo',
        element: <RadixDemoPage />,
      },

      // 配方管理
      {
        path: 'formulas',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary moduleName="配方列表">
              <FormulaListPage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },
      {
        path: 'formulas/new',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <FormulaNewPage />
          </Suspense>
        ),
      },
      {
        // 案例创建依赖已存在的配方，无独立创建页；将死链重定向到案例库，
        // 避免命中下方 :id 路由按 id="new" 拉详情 → NaN/404。
        path: 'formulas/cases/new',
        element: <Navigate to="/formulas/cases" replace />,
      },
      {
        path: 'formulas/cases',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary moduleName="案例库">
              <FormulaCasesPage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },
      {
        path: 'formulas/cases/:id',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary moduleName="案例详情">
              <FormulaCaseDetailPage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },
      {
        path: 'formulas/:id',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary 
              moduleName="配方详情"
              onError={(error, info) => {
                console.error('[FormulaDetail ERROR]', error, info.componentStack);
                // Also show the error in the page itself for debugging
                if (typeof window !== 'undefined') {
                  (window as unknown as Record<string, unknown>).__lastReactError = { message: error?.message, stack: error?.stack, time: new Date().toISOString() };
                }
              }}
            >
              <FormulaDetailPage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },
      {
        path: 'formulas/:id/edit',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary moduleName="配方编辑">
              <FormulaEditPage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },
      {
        path: 'formulas/templates',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <FormulaTemplatesPage />
          </Suspense>
        ),
      },
      {
        path: 'formulas/compare',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <FormulaComparePage />
          </Suspense>
        ),
      },
      {
        path: 'formulas/test',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <FormulaTestPage />
          </Suspense>
        ),
      },

      // 批记录管理 — Phase 1 数据底座
      {
        path: 'batches',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary moduleName="批记录列表">
              <BatchListPage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },
      // task-33: 注册在 /batches/:id 之前，避免被 :id 捕获（batchId=NaN）
      {
        path: 'batches/new',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary moduleName="新建批记录">
              <BatchCreatePage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },
      {
        path: 'batches/:id',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <BatchDetailPage />
          </Suspense>
        ),
      },
      {
        path: 'trace/:mode',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <TracePage />
          </Suspense>
        ),
      },

      // 实验管理
      {
        path: 'experiments',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ExperimentListPage />
          </Suspense>
        ),
      },
      {
        path: 'experiments/new',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ExperimentNewPage />
          </Suspense>
        ),
      },
      {
        path: 'experiments/:id',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ExperimentDetailPage />
          </Suspense>
        ),
      },
      {
        path: 'experiments/:id/edit',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ExperimentEditPage />
          </Suspense>
        ),
      },
      {
        path: 'experiments/calendar',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary moduleName="实验日历">
              <ExperimentCalendarPage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },
      {
        path: 'experiments/share/:shareId',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary moduleName="实验分享">
              <ExperimentSharePage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },

      // Phase 3-5: DOE · 稳定性 · 文档提取
      {
        path: 'doe',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary moduleName="DOE实验设计">
              <DoePage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },
      {
        path: 'stability',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary moduleName="稳定性分析">
              <StabilityPage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },
      {
        path: 'documents',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary moduleName="文档提取">
              <DocumentExtractPage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },
      {
        path: 'compliance',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary moduleName="合规检查">
              <ComplianceCheckPage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },
      {
        path: 'label-check',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary moduleName="配料表核查">
              <LabelCheckPage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },
      {
        path: 'ingredient-analysis',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary moduleName="配料分析">
              <IngredientAnalysisPage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },
      {
        path: 'labels',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary moduleName="标签生成">
              <LabelGeneratorPage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },

      // 智能工具
      {
        path: 'ai',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <AIAssistantPage />
          </Suspense>
        ),
      },
      {
        path: 'academic-report',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <AcademicReportPage />
          </Suspense>
        ),
      },
      {
        path: 'databases',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <DatabasePage />
          </Suspense>
        ),
      },
      {
        path: 'peptide-structure',
        element: (
          <PlanGuard feature="peptide_analysis">
            <Suspense fallback={<LoadingComponent />}>
              <ModuleErrorBoundary moduleName="肽链结构分析">
                <PeptideStructurePage />
              </ModuleErrorBoundary>
            </Suspense>
          </PlanGuard>
        ),
      },
      {
        path: 'regulations',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <RegulationsPage />
          </Suspense>
        ),
      },
      {
        path: 'terminology',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <TerminologyPage />
          </Suspense>
        ),
      },
      {
        path: 'workflows',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <WorkflowPage />
          </Suspense>
        ),
      },
      {
        path: 'agent',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <AgentPage />
          </Suspense>
        ),
      },

      // ══════════════════════════════════
      // SSS 企业级功能路由
      // ══════════════════════════════════
      {
        path: 'analytics',
        element: (
          <PlanGuard feature="advanced_analytics">
            <Suspense fallback={<LoadingComponent />}>
              <AnalyticsPage />
            </Suspense>
          </PlanGuard>
        ),
      },
      {
        path: 'organizations',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <OrganizationsPage />
          </Suspense>
        ),
      },
      {
        path: 'organizations/:id',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <OrganizationDetailPage />
          </Suspense>
        ),
      },
      {
        path: 'integrations',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <IntegrationsPage />
          </Suspense>
        ),
      },
      {
        path: 'tokens',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <TokenDocPage />
          </Suspense>
        ),
      },

      // 系统
      {
        path: 'notifications',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <NotificationPage />
          </Suspense>
        ),
      },
      {
        path: 'settings',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <ModuleErrorBoundary moduleName="设置">
              <SettingsPage />
            </ModuleErrorBoundary>
          </Suspense>
        ),
      },

      // 管理员路由
      {
        path: 'users',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <AdminGuard>
              <ModuleErrorBoundary moduleName="用户管理">
                <UserManagementPage />
              </ModuleErrorBoundary>
            </AdminGuard>
          </Suspense>
        ),
      },
      {
        path: 'audit-logs',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <AdminGuard>
              <AuditLogPage />
            </AdminGuard>
          </Suspense>
        ),
      },
      {
        // 首页合作表单的入站线索（后台分诊队列）
        path: 'collaboration-inquiries',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <AdminGuard>
              <ModuleErrorBoundary moduleName="合作意向">
                <CollaborationInquiriesPage />
              </ModuleErrorBoundary>
            </AdminGuard>
          </Suspense>
        ),
      },

      // 404
      {
        path: '404',
        element: (
          <Suspense fallback={<LoadingComponent />}>
            <NotFoundPage />
          </Suspense>
        ),
      },
    ],
  },

  // 兜底
  { path: '*', element: <Navigate to="/404" replace /> },
]);

/* ═══════════════════════════════════════════
   应用根组件
   ═══════════════════════════════════════════ */

export default function App() {
  // 🔒 P0: 注册 Service Worker（离线缓存 + 快速重载）
  // 审计修复：开发环境不注册 SW，避免 SW/浏览器缓存干扰 Vite 热更新与最新代码加载
  //（此前用户浏览器长期加载旧版 chatService 模块，导致 422 提示一直是旧格式）。
  useEffect(() => {
    if (import.meta.env.DEV) {
      return;
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          console.log('[SW] 已注册:', reg.scope);
        })
        .catch((err) => {
          console.warn('[SW] 注册失败:', err);
        });
    }
  }, []);

  return (
    <ErrorBoundary
      fallback={<div className="flex items-center justify-center min-h-screen"><p>页面加载失败，请刷新重试</p></div>}
    >
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <ShortcutHelpProvider>
              <RouterProvider router={router} />
              <ToastContainer />
              <AiQuotaNotice />
            </ShortcutHelpProvider>
          </ToastProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
