/**
 * Deutsche Navigations-Texte (passend zu navConfig.ts Keys)
 */
export default {
  nav: {
    public: {
      home: 'Startseite',
      freeTrial: 'Kostenlos testen',
      language: 'Sprache',
    },
    groups: {
      core: 'Kernarbeit',
      lab: 'Laborzentrum',
      compliance: 'Compliance & Qualität',
      intelligence: 'Intelligente Tools',
      enterprise: 'Unternehmen',
      system: 'System',
    },
    items: {
      dashboard: 'Übersicht',
      formulas: 'Formeln',
      caseLibrary: 'Fallbibliothek',
      batches: 'Chargen',
      experiments: 'Experimente',
      doe: 'DoE',
      stability: 'Stabilität',
      documents: 'Extraktion',
      compliance: 'Compliance',
      labelCheck: 'Kennzeichnung',
      ingredientAnalysis: 'Inhaltsstoffe',
      labels: 'Etiketten',
      ai: 'KI-Assistent',
      agent: 'KI-Agenten',
      academicReport: 'Berichte',
      databases: 'Datenbanken',
      peptideStructure: 'Peptide',
      regulations: 'Vorschriften',
      terminology: 'Glossar',
      peptideDictionary: 'Bioaktive Peptide',
      herbDictionary: 'Arzneipflanzen',
      workflows: 'Workflows',
      analytics: 'Analysen',
      organizations: 'Organisationen',
      integrations: 'Integrationen',
      notifications: 'Benachrichtigungen',
      newsManage: 'Newsverwaltung',
      users: 'Benutzer',
      auditLogs: 'Auditprotokolle',
      collaborationInquiries: 'Kooperationsanfragen',
      settings: 'Einstellungen',
      home: 'Offizielle Website',
    },
    // Allgemeine Layout-Texte
    moreFunctions: 'Weitere Funktionen',
    noMoreFunctions: 'Keine weiteren Funktionen',
    mainNav: 'Hauptnavigation',
    topNav: 'Obere Navigationsleiste',
    mobileBottomNav: 'Untere Navigation',
    openMenu: 'Menü öffnen',
    closeMenu: 'Menü schließen',
    expandSidebar: 'Sidebar erweitern',
    collapseSidebar: 'Sidebar einklappen',
    moreNav: 'Weitere Navigation',
    skipToContent: 'Zum Hauptinhalt springen',
    // 2026-12 i18n 审计：原 'Medizinische-Lebensmittel-Formelplattform' 有两处缺陷——
    //  1) 正字：以变格形容词（Medizinische-）作连字复合词首段不合德语规范，
    //     连字符复合只允许「名词原形 + 连字符」的并列形式；
    //  2) 术语：与同 locale 品牌术语（"Arznei- und Lebensmittel-Homologie"，
    //     原出自 de-DE/common.ts 的 brandDescription，该段页脚陈述已于 2026-12
    //     按要求删除，术语本身仍沿用）自相矛盾，且 "medizinisch"
    //     指现代医学，未表达「药食同源」。
    // 现改为德语规范的并列复合形式（Arznei- und Lebensmittel-X 是标准写法），
    // 术语与品牌陈述对齐。长度 40 字符（比原值短 1），
    // 页脚 bare 左行在 360px 视口下仍单行。
    platformName: 'Arznei- und Lebensmittel-Formelplattform',
    brandSubtitle: 'Formelplattform',
    newFormula: 'Neue Formel',
    settings: 'Einstellungen',
    keyboardShortcuts: 'Tastenkürzel',
    keyboardShortcutsHint: 'Tastenkürzel (Ctrl+/)',
    // Benutzermenü in der Kopfzeile (UserMenu.tsx) — 2026-12 aus hartkodiertem
    // Chinesisch ausgelagert, da es dieselbe Fläche wie der neue Sprachumschalter teilt.
    userMenu: {
      label: 'Benutzermenü',
      title: 'Kontomenü',
      guestName: 'Nicht angemeldet',
      settings: 'Kontoeinstellungen',
      logout: 'Abmelden',
      roles: {
        admin: 'Administrator',
        reviewer: 'Prüfer',
        formulator: 'Rezepturentwickler',
        researcher: 'Forscher',
        guest: 'Gast',
      },
    },
  },
}