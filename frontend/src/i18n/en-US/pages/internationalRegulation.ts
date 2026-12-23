/**
 * English module for the International Regulatory Materials page
 * (pages.internationalRegulation).
 *
 * Positioning: a read-only reference index of FDA GRAS / EFSA / JFSA public
 * materials. Every user-facing string must stay honest: reference only, not a
 * compliance determination, not an overseas certification or registration.
 */
export default {
  internationalRegulation: {
    title: 'International Regulatory Materials',
    subtitle:
      'Read-only index of international regulations and assessments for food-derived bioactive peptides and medicinal–food homology materials, with retrieval details kept per record',
    disclaimer:
      'Reference material only — not a compliance determination, and not an overseas certification or registration.',
    refresh: 'Refresh list',

    // ── KPI ──
    kpiRecords: 'Records ingested',
    kpiRecordsHint: 'Reference records synced into the database',
    kpiSources: 'Sources',
    kpiSourcesHint: 'EU / US / Japan / Codex / EFSA / JFSA',
    kpiLastSync: 'Last sync',
    kpiLastSyncHint: 'Based on the server-side record time',
    kpiStatus: 'Current status',
    statusHint: '{{ok}} / {{total}} sources available',
    neverSynced: 'Never synced',

    // ── Source availability summary (/sources) ──
    statusSummary: {
      ok: 'Available',
      degraded: 'Partly unavailable',
      down: 'Unavailable',
      unknown: 'Unknown',
    },

    // ── Filter & search ──
    topicFilterLabel: 'Filter by product category',
    allTopics: 'All categories',
    sourceFilterLabel: 'Filter by source',
    allSources: 'All',
    searchPlaceholder: 'Search substance, title or source ID…',
    searchLabel: 'Search international regulatory materials',

    // ── Sync (POST /sync, login required) ──
    syncAction: 'Sync materials',
    syncing: 'Syncing…',
    syncRequiresLogin: 'Syncing requires sign-in. Please sign in and try again.',
    syncSuccess: 'Sync complete — {{count}} record(s) written.',
    syncPartial: 'Some sources failed to sync: {{detail}}',
    syncError: 'Sync failed. Please try again later.',

    // ── List ──
    tableAria: 'International regulatory materials list',
    resultsCount: '{{count}} record(s)',
    thType: 'Document type',
    thSubstance: 'Substance',
    thStatus: 'Regulatory status',
    thDecisionDate: 'Decision date',
    thSource: 'Source',
    openDetail: 'View details for “{{title}}”',
    notProvided: '—',
    loading: 'Loading…',
    noMatch: 'No matching international regulatory materials. Try another keyword, category or source.',

    // ── Load error ──
    loadErrorTitle: 'Failed to load international regulatory materials',
    loadErrorDesc: 'The read-only reference API could not be reached. Please try again later.',
    retry: 'Retry',

    // ── Empty state (nothing synced yet) ──
    emptyTitle: 'No international regulatory materials synced yet',
    emptyDesc:
      'No international regulatory materials have been synced yet. Run a sync to view them; they are not currently used in compliance determination.',
    emptySyncCta: 'Sync',
    emptySyncHint: 'Syncing requires sign-in',

    // ── Detail dialog (provenance) ──
    detail: {
      provenanceTitle: 'Source & retrieval information',
      summaryTitle: 'Conclusion summary',
      referenceOnly:
        'This record is reference material only — not a compliance determination, and not an overseas certification or registration.',
      externalId: 'Source ID',
      recordType: 'Document type',
      topic: 'Product category',
      substance: 'Substance',
      synonyms: 'Synonyms',
      casNumber: 'CAS number',
      decisionDate: 'Decision date',
      sourceUrl: 'Source link',
      openSource: 'Open source',
      retrievalMethod: 'Retrieval method',
      retrievedAt: 'Retrieved at',
      sourceVersion: 'Source version',
      licenseNote: 'License / citation note',
      contentHash: 'Content hash (SHA-256)',
    },

    // ── Pagination ──
    paginationPrev: 'Previous page',
    paginationNext: 'Next page',
    paginationInfo: 'Page {{page}} / {{pages}}',

    footerNote:
      'All materials come from public sources and are for R&D reference only — they are not compliance conclusions.',

    // ── Enum labels (source / document type / retrieval method) ──
    sources: {
      fda_gras: 'FDA GRAS',
      us_fda: 'US FDA',
      efsa: 'EFSA',
      jfsa: 'JFSA',
      eu: 'EU',
      codex: 'Codex',
      jp_mhlw: 'Japan MHLW',
    },
    topics: {
      peptide: 'Food-derived peptides',
      homology: 'Medicinal–food homology',
      general: 'General framework',
    },
    recordTypes: {
      gras_notice: 'GRAS notice',
      efsa_opinion: 'EFSA opinion',
      jfsa_risk_assessment: 'JFSA risk assessment',
      regulation_instrument: 'Regulation instrument',
    },
    retrievalMethods: {
      live: 'Live fetch',
      bundled_snapshot: 'Bundled snapshot',
      curated_citation: 'Curated citation',
    },

    // ── View switch: regulation instruments / peptide substances ──
    viewLabel: 'Reference view',
    viewInstruments: 'Regulations',
    viewSubstances: 'Peptide substances',

    // ── Peptide substances view ──
    substances: {
      categoryFilterLabel: 'Filter by substance category',
      allCategories: 'All categories',
      searchPlaceholder: 'Search name / synonym / source protein',
      syncButton: 'Sync citations',
      syncNeedLogin: 'Sign in to sync',
      syncSuccess: 'Wrote {{substances}} substances and {{entries}} regulatory statuses.',
      syncError: 'Sync failed. Please retry later.',
      loadError: 'Failed to load peptide regulatory data',
      noMatch: 'No matching substances. Try another keyword or category.',
      noEntries: 'No verified regulatory status recorded for this substance yet.',
      thSubstance: 'Substance',
      thCategory: 'Category',
      paginationInfo: 'Page {{page}} / {{pages}}',
      paginationPrev: 'Previous',
      paginationNext: 'Next',
      footerNote:
        'All statuses are curated citations from official texts (last verified: {{date}}). For R&D reference only; not a compliance conclusion.',
      categories: {
        collagen: 'Collagen / gelatin',
        plant: 'Plant protein',
        dairy: 'Dairy protein',
        aquatic: 'Aquatic',
        egg: 'Egg',
        medicinal_homology: 'Medicinal–food homology',
        other: 'Other',
      },
      jurisdictions: {
        eu: 'EU',
        us: 'US',
        jp: 'Japan',
        codex: 'Codex',
      },
      routes: {
        novel_food: 'Novel food',
        health_claim: 'Health claim',
        gras: 'GRAS',
        ndi: 'New dietary ingredient (NDI)',
        functional_claims: 'Foods with function claims',
        food_medicinal: 'Food–drug distinction',
      },
      statuses: {
        authorised: 'Authorised',
        not_authorised: 'Not authorised',
        listed: 'Listed',
        notified: 'Notified',
        required: 'Authorisation required',
        framework_only: 'Framework only',
      },
      detail: {
        sourceProtein: 'Source protein',
        typicalMw: 'Typical molecular weight',
        synonyms: 'Synonyms',
        notes: 'Notes',
        officialLink: 'Open official source',
        retrievedAt: 'Verified at',
        sourceVersion: 'Source version',
      },
    },
  },
}
