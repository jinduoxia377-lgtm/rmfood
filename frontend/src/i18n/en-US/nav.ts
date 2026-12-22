/**
 * English navigation strings (mapped to navConfig.ts keys)
 */
export default {
  nav: {
    public: {
      home: 'Home',
      freeTrial: 'Start free trial',
      language: 'Language',
    },
    groups: {
      core: 'Core Work',
      lab: 'Laboratory',
      compliance: 'Compliance & Quality',
      intelligence: 'Smart Tools',
      enterprise: 'Enterprise',
      system: 'System',
    },
    items: {
      dashboard: 'Overview',
      formulas: 'Formulas',
      caseLibrary: 'Case Library',
      batches: 'Batches',
      experiments: 'Experiments',
      doe: 'DoE',
      stability: 'Stability',
      documents: 'Extraction',
      compliance: 'Compliance',
      labelCheck: 'Label Check',
      ingredientAnalysis: 'Ingredients',
      labels: 'Labels',
      ai: 'AI Assistant',
      agent: 'AI Agents',
      academicReport: 'Reports',
      databases: 'Databases',
      peptideStructure: 'Peptides',
      regulations: 'Regulations',
      terminology: 'Glossary',
      peptideDictionary: 'Bioactive Peptides',
      herbDictionary: 'Herb Library',
      workflows: 'Workflows',
      analytics: 'Analytics',
      organizations: 'Organizations',
      integrations: 'Integrations',
      notifications: 'Notifications',
      newsManage: 'News',
      users: 'Users',
      auditLogs: 'Audit Logs',
      collaborationInquiries: 'Collaboration Inquiries',
      settings: 'Settings',
      home: 'Official Site',
    },
    // Layout common strings
    moreFunctions: 'More Features',
    noMoreFunctions: 'No more features',
    mainNav: 'Main Navigation',
    topNav: 'Top Navigation',
    mobileBottomNav: 'Bottom Navigation',
    openMenu: 'Open menu',
    closeMenu: 'Close menu',
    expandSidebar: 'Expand sidebar',
    collapseSidebar: 'Collapse sidebar',
    moreNav: 'More navigation',
    skipToContent: 'Skip to main content',
    // 2026-12 i18n 审计：原 'Medicinal Food Formula Platform' 丢掉了中文
    // 「药食同源」与「研发」两层语义，且 "Medicinal Food" 并非英语食品科学的
    // 常用表述。现按本 locale 的品牌术语（"food-medicine homology"，
    // 与 About / CTA 的品牌陈述一致；页脚那段 brandDescription 已于 2026-12
    // 按要求删除，术语本身仍在使用）重写，保留 同源 + 研发 + 平台。
    // 不含 "Formula"：该词由 brandSubtitle（'Formula Platform'，同一应用壳的
    // MainLayout.tsx:440 头部渲染）承担，页脚身份行不必重复。
    // 长度预算（实测，非估算）：页脚 bare 左行在 360px 视口下可用 336px
    // （13px 字号）。带 "Formula" 的 43 字符版本实测 349.1px → 折成两行；
    // 本值 33 字符实测单行成立，390px 档同样单行。
    platformName: 'Food-Medicine Homology R&D Platform',
    brandSubtitle: 'Formula Platform',
    newFormula: 'New Formula',
    settings: 'Settings',
    keyboardShortcuts: 'Keyboard shortcuts',
    keyboardShortcutsHint: 'Keyboard shortcuts (Ctrl+/)',
    // Top-bar user menu (UserMenu.tsx) — moved out of hardcoded Chinese in 2026-12,
    // because it shares the same surface as the newly added language switcher.
    userMenu: {
      label: 'User menu',
      title: 'Account menu',
      guestName: 'Not signed in',
      settings: 'Account settings',
      logout: 'Sign out',
      roles: {
        admin: 'Administrator',
        reviewer: 'Reviewer',
        formulator: 'Formulator',
        researcher: 'Researcher',
        guest: 'Guest',
      },
    },
  },
}