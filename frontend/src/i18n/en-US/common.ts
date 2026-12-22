/**
 * English common UI strings
 */
export default {
  common: {
    loading: 'Loading...',
    graphLoading: 'Loading knowledge graph…',
    forceLayoutComputing: 'Computing force-directed layout',
    loadingTcmData: 'Loading TCM data…',
    loadingTemplate: 'Loading template: {{name}}...',
    remainingTime: 'About {{time}} remaining',
    generatingFormula: 'Generating formula...',
    generatingHint: 'Please wait, this may take a few seconds',
    exportingFile: 'Exporting {{format}} file...',
    pleaseWait: 'Please wait',
    error: 'An error occurred',
    retry: 'Retry',
    cancel: 'Cancel',
    confirm: 'Confirm',
    save: 'Save',
    delete: 'Delete',
    edit: 'Edit',
    close: 'Close',
    search: 'Search',
    searching: 'Searching...',
    loadingMore: 'Loading more data...',
    noData: 'No data available',
    refresh: 'Refresh',
    more: 'More',
    back: 'Back',
    next: 'Next',
    previous: 'Previous',
    submit: 'Submit',
    success: 'Success',
    failed: 'Failed',
    warning: 'Warning',
    info: 'Information',

    // Extended common actions
    create: 'Create',
    export: 'Export',
    import: 'Import',
    download: 'Download',
    upload: 'Upload',
    reset: 'Reset',
    actions: 'Actions',
    view: 'View',
    detail: 'Details',
    name: 'Name',
    type: 'Type',
    status: 'Status',
    createdAt: 'Created At',
    updatedAt: 'Updated At',
    description: 'Description',
    confirmAction: 'Confirm',
    cancelAction: 'Cancel',

    // Status
    statusSuccess: 'Success',
    statusError: 'Error',
    statusWarning: 'Warning',
    statusInfo: 'Information',
    statusPending: 'Pending',
    statusProcessing: 'Processing',
    statusCompleted: 'Completed',
    statusFailed: 'Failed',
    statusEnabled: 'Enabled',
    statusDisabled: 'Disabled',
    statusActive: 'Active',
    statusInactive: 'Inactive',

    // Messages
    msgSaved: 'Saved',
    msgDeleted: 'Deleted',
    msgCreated: 'Created',
    msgUpdated: 'Updated',
    msgConfirmDelete: 'Are you sure you want to delete? This action cannot be undone.',
    msgNoResults: 'No results found',
    msgRequiredField: 'This field is required',
    msgOperationSuccess: 'Operation completed successfully',
    msgOperationFailed: 'Operation failed. Please try again.',

    // Pagination
    paginationShowing: 'Showing {{from}}-{{to}} of {{total}}',
    paginationPage: 'Page {{current}}',
    paginationPerPage: '{{size}} per page',
    paginationFirst: 'First',
    paginationLast: 'Last',
    paginationPrev: 'Previous',
    paginationNext: 'Next',
    paginationLabel: 'Pagination',
    paginationTotal: '{{count}} in total',

    // Business status labels (maps to STATUS_CONFIG.labels)
    statusLabels: {
      draft: 'Draft',
      pending_review: 'Pending Review',
      approved: 'Approved',
      rejected: 'Rejected',
      archived: 'Archived',
      planned: 'Planned',
      in_progress: 'In Progress',
      completed: 'Completed',
      failed: 'Failed',
      cancelled: 'Cancelled',
      closed: 'Closed',
    },

    // Global command palette (Ctrl+K / ⌘K)
    commandPalette: {
      searchPlaceholder: 'Search formulas, experiments, herbs, bioactive peptides...',
      clear: 'Clear',
      emptyTitle: 'Type keywords to start searching',
      emptySubtitle: 'Search formulas, experiments, Chinese herbs, bioactive peptides',
      quickNewFormula: 'New Formula',
      quickNewExperiment: 'New Experiment',
      quickAiAssistant: 'AI Assistant',
      quickDatabase: 'Database',
      typeHerb: 'Herbs',
      typeFormula: 'Formulas',
      typeExperiment: 'Experiments',
      typePeptide: 'Peptides',
      searching: 'Searching...',
      noResults: 'No relevant results found',
      noResultsHint: 'Try different keywords',
      resultCount: '{{count}} results',
      footerSearchHint: 'Type keywords to search',
      navigate: 'Open',
      footerNavigate: 'Navigate',
      footerSelect: 'Select',
      footerClose: 'Close',
      statusFoodHomology: 'Food homology',
      statusTcm: 'TCM herb',
    },

    // Unified site footer (SiteFooter) — brand name/full name/email/site come from app.config, not i18n
    footer: {
      ariaLabel: 'Footer — brand info and navigation',
      // 2026-12 a11y audit: the bare variant (app shell such as /dashboard) holds only
      // brand/version/filing/copyright text — no nav columns, no links. Sharing ariaLabel's
      // "navigation" promise is therefore inaccurate for screen-reader users, and the
      // "Footer —" prefix duplicates the landmark's own announcement. Split by variant:
      // bare uses this key (no prefix, no "navigation"); marketing/info keep ariaLabel.
      ariaLabelBare: 'Brand and copyright information',
      nav: {
        // Column title "Platform" renamed to "Product": it restated the first
        // item ("Capabilities"). product/innovation/data keys removed — the
        // product column now reuses the header keys (pages.home.nav.links.*).
        productTitle: 'Product',
        resourcesTitle: 'Resources',
        companyTitle: 'Company',
        docs: 'Documentation',
        api: 'API Reference',
        faqs: 'FAQs',
        // /about is the company profile (milestones), distinct from
        // /about-platform. "About Us" vs the header's "About" was too close.
        about: 'Company Profile',
        careers: 'Careers',
        privacy: 'Privacy Policy',
        terms: 'Terms of Service',
      },
      contact: {
        // 2026-12: dead keys contact.title / emailLabel / siteLabel removed —
        // the contact column now uses the component constant CONTACT_ITEMS
        // (email/website as anchors, address via the address key); zero refs confirmed.
        address: 'Siming District, Xiamen, Fujian, China',
      },
      social: {
        // 2026-12: dead key wechat removed (SOCIAL_LINKS keeps GitHub only).
        github: 'GitHub',
      },
      certifications: {
        // 2026-12: dead key title removed (the band renders item name/desc + disclaimer only).
        class3: { name: 'MLPS Level 3 Design', desc: 'Architecture and data governance carried out per China MLPS Level 3 requirements; no third-party certification obtained' },
        iso27001: { name: 'ISO 27001 Design', desc: 'Information security management system designed per ISO 27001 requirements; no third-party certification obtained' },
        soc2: { name: 'SOC 2 Design', desc: 'Security and compliance governance designed per SOC 2 Type II requirements; no third-party certification obtained' },
        pipl: { name: 'PIPL Compliance', desc: 'Data governance and compliance designed per China Personal Information Protection Law; no official certification obtained' },
        disclaimer: 'The following reflects architecture and data-governance work designed with reference to the relevant standards and regulations; it does not indicate that the corresponding third-party certification has been obtained. Any certification will be announced separately.',
      },
      disclaimer: 'Disclaimer: This website is intended to present the company\'s goals and vision and to provide visitors with basic corporate information and updates on research progress. Such information is provided for reference only, reflects no intention to promote any product, and constitutes neither promotion of nor recommendation for any drug or therapeutic approach. The company may update this website from time to time in line with its actual business; please refer to the most recent version.',
      audienceNotice: 'The content of this website is intended solely for reference by healthcare professionals worldwide.',
      copyright: {
        /* 2026-12 i18n fix: the legal company name used to be a Chinese literal in
           app.config.ts (RHINE_BRAND_CONFIG.fullName) rendered directly by the footer,
           so EN/DE pages showed a Chinese copyright line. Now resolved via t().
           "Rhine" matches RHINE_BRAND_CONFIG.nameEn ('Rhine Molecular') and
           pages.home.brand.copyrightYear — note ai.report.professional still spells
           it "Rhein", which is a separate inconsistency. */
        companyFullName: 'Rhine (Xiamen) Molecular Biotechnology Co., Ltd.',
        /* Whole-line template; placeholders mirror the previous rendering exactly. */
        line: '© {{year}} {{company}}',
        /* Line including "All rights reserved" — used by the brand panel on the
           login / forgot-password / reset-password pages. Kept separate from `line`
           so the site footer keeps its historical wording, while finally wiring up
           the previously unreferenced allRightsReserved key. */
        lineWithRights: '© {{year}} {{company}} {{reserved}}',
        allRightsReserved: 'All rights reserved',
        businessLicense: 'Public security filing information as published on the official website',
        icpLabel: 'Public security network filing',
      },
    },
  },
}