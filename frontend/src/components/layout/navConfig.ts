/**
 * navConfig.ts — 共享导航配置
 *
 * 单一数据源：MainLayout（MobileSidebarContent）/ MobileBottomNav
 * 均从此文件导入，修改只需一处。
 *
 * 规范：所有导航项标签统一为 4 个汉字
 */
import type { ComponentType } from 'react';
import {
  LayoutDashboard,
  FlaskConical,
  TestTubes,
  Brain,
  BarChart3,
  Building2,
  Plug,
  Bell,
  Inbox,
  Users,
  Shield,
  Settings,
  Database,
  BookOpen,
  FileText,
  Workflow,
  ShieldCheck,
  Package,
  Beaker,
  Clock,
  FileCheck,
  Scale,
  ScanLine,
  ScanText,
  Barcode,
  Dna,
  Bot,
  Microscope,
  Leaf,
  Newspaper,
  Globe,
} from 'lucide-react';

// ── 类型定义 ──
export interface NavItem {
  to: string;
  /** i18n key 后缀（完整 key 为 nav.items.<key>），供多语言渲染 */
  key: string;
  /** 中文标签（默认语言兜底，规范：统一为 4 个汉字） */
  label: string;
  icon: ComponentType<any>;
  adminOnly?: boolean;
  /** 额外角色白名单（大写，如 ['EDITOR','REVIEWER','ADMIN']）；ADMIN 始终可见 */
  roles?: string[];
  badge?: number;
}

export interface NavGroup {
  /** i18n key 后缀（完整 key 为 nav.groups.<key>） */
  key: string;
  title: string;
  items: NavItem[];
}

// ── 完整导航配置（单一来源） ──
// 规范：所有 label 统一为 4 个汉字
export const NAV_GROUPS: NavGroup[] = [
  {
    key: 'core',
    title: '核心工作',
    items: [
      { to: '/dashboard',       key: 'dashboard',       label: '系统概览', icon: LayoutDashboard },
      { to: '/formulas',        key: 'formulas',        label: '配方管理', icon: FlaskConical },
      { to: '/formulas/cases',  key: 'caseLibrary',     label: '案例库',   icon: BookOpen },
      { to: '/batches',         key: 'batches',         label: '生产批次', icon: Package },
      // 2026-12：登录后回公开官网首页的唯一可发现入口。
      // 背景：`/` 曾对登录用户强制重定向到 /dashboard，应用壳又没有任何指向 / 的链接，
      // 登录用户只能手输 URL 才能看到企业官网。现在 `/` 对任何身份都渲染 HomePage，
      // 这一项让「从工作台回官网」成为一次点击。
      // 放在 core 组而非 system 组：system 组在侧栏「更多功能」折叠区内，默认不可见。
      { to: '/',                key: 'home',            label: '官网首页', icon: Globe },
      // 莱茵新闻撰写端：EDITOR 写稿、REVIEWER 审核发布、ADMIN 兜底。
      // 放在 core 组而非 system 组：system 组在「更多功能」折叠区内，默认不可见。
      { to: '/content/news',    key: 'newsManage',      label: '新闻管理', icon: Newspaper, roles: ['EDITOR', 'REVIEWER'] },
    ],
  },
  {
    key: 'lab',
    title: '实验中心',
    items: [
      { to: '/experiments',     key: 'experiments',     label: '实验管理', icon: TestTubes },
      { to: '/doe',             key: 'doe',             label: '实验设计', icon: Beaker },
      { to: '/stability',       key: 'stability',       label: '稳定分析',   icon: Clock },
      { to: '/documents',       key: 'documents',       label: '智能提取', icon: FileCheck },
    ],
  },
  {
    key: 'compliance',
    title: '合规质量',
    items: [
      { to: '/compliance',      key: 'compliance',      label: '合规核验', icon: Scale },
      { to: '/label-check',     key: 'labelCheck',     label: '配料核查', icon: ScanText },
      { to: '/ingredient-analysis', key: 'ingredientAnalysis', label: '配料分析', icon: ScanLine },
      { to: '/labels',          key: 'labels',          label: '标签生成', icon: Barcode },
    ],
  },
  {
    key: 'intelligence',
    title: '智能工具',
    items: [
      { to: '/ai',              key: 'ai',              label: '智能助手',   icon: Brain },
      { to: '/agent',           key: 'agent',           label: '智能协作',   icon: Bot },
      { to: '/academic-report', key: 'academicReport', label: '学术报告',   icon: FileText },
      { to: '/databases',       key: 'databases',       label: '数据检索',   icon: Database },
      { to: '/peptide-structure', key: 'peptideStructure', label: '肽链结构', icon: Dna },
      { to: '/regulations',     key: 'regulations',     label: '法规标准',   icon: ShieldCheck },
      { to: '/terminology',     key: 'terminology',     label: '术语辞典',   icon: BookOpen },
      // 公开原料目录页（无需登录）：登录用户从侧边栏进入后仍留在应用壳内
      { to: '/peptide-dictionary', key: 'peptideDictionary', label: '食源多肽', icon: Microscope },
      { to: '/herb-dictionary',    key: 'herbDictionary',    label: '中药材库', icon: Leaf },
      { to: '/workflows',       key: 'workflows',       label: '流程管理',   icon: Workflow },
    ],
  },
  {
    key: 'enterprise',
    title: '企业管理',
    items: [
      { to: '/analytics',       key: 'analytics',       label: '数据分析', icon: BarChart3 },
      { to: '/organizations', key: 'organizations', label: '组织架构', icon: Building2 },
      { to: '/integrations',  key: 'integrations',  label: '系统集成', icon: Plug },
    ],
  },
  {
    key: 'system',
    title: '系统设置',
    items: [
      { to: '/notifications', key: 'notifications', label: '消息通知', icon: Bell },
      { to: '/users',         key: 'users',         label: '用户管理', icon: Users, adminOnly: true },
      { to: '/audit-logs',    key: 'auditLogs',    label: '审计日志', icon: Shield, adminOnly: true },
      { to: '/collaboration-inquiries', key: 'collaborationInquiries', label: '合作意向', icon: Inbox, adminOnly: true },
      { to: '/settings',      key: 'settings',      label: '系统设置', icon: Settings },
    ],
  },
];

// ── 移动端底部导航（高频项，不区分角色） ──
export const MOBILE_BOTTOM_NAV_ITEMS = [
  { to: '/dashboard', label: '系统概览', icon: LayoutDashboard },
  { to: '/formulas',  label: '配方管理', icon: FlaskConical },
  { to: '/experiments', label: '实验管理', icon: TestTubes },
  { to: '/ai',        label: '智能助手', icon: Brain },
  { to: '/analytics', label: '数据分析', icon: BarChart3 },
  { to: '/notifications', label: '消息通知', icon: Bell },
  { to: '/settings',  label: '系统设置', icon: Settings },
] as const;

// ── 激活状态判断（统一逻辑，三端复用） ──
// 关键：/formulas 与 /formulas/cases 都是 nav 项。若纯用 startsWith，
// 访问 /formulas/cases/20 会同时高亮 /formulas 与 /formulas/cases（双高亮）。
// 修法：最长前缀胜出——仅当没有「更长的 nav 路径」也匹配当前 pathname 时，
// 该路径才视为激活。/dashboard 仍走精确匹配。
export function isActive(to: string, pathname: string): boolean {
  if (to === '/dashboard') return pathname === '/dashboard';
  // '/' 必须精确匹配：pathname.startsWith('/') 恒为真，否则「官网首页」会在每一页都高亮。
  if (to === '/') return pathname === '/';
  if (!pathname.startsWith(to)) return false;
  // 收集所有会匹配当前 pathname 的 nav 路径，若存在比 to 更长的，则 to 不激活
  const allPaths = [
    ...NAV_GROUPS.flatMap((g) => g.items.map((i) => i.to)),
    ...MOBILE_BOTTOM_NAV_ITEMS.map((i) => i.to),
  ];
  const hasLongerMatch = allPaths.some(
    (p) => p !== to && p.length > to.length && pathname.startsWith(p),
  );
  return !hasLongerMatch;
}

// ── 根据角色过滤导航项 ──
export function filterNavByRole(
  groups: NavGroup[],
  userRole?: string,
): NavGroup[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const role = userRole?.toUpperCase();
        if (item.adminOnly && role !== 'ADMIN') return false;
        if (item.roles && role !== 'ADMIN' && !(role && item.roles.includes(role))) return false;
        return true;
      }),
    }))
    .filter((group) => group.items.length > 0);
}
