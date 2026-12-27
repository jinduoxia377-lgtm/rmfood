/**
 * English "About the platform" page (/about-platform) module translations.
 *
 * Only /about-platform-specific keys live here: useCases (who it serves),
 * platform (interactive features: ingredient search / chain exploration /
 * activity ranking) and seo (standalone SEO). Other sections reuse pages.home.* (about / pillars /
 * innovation / dataAssets / stories / collaborate) and are not redefined.
 *
 * Tone: scientific, restrained, evidence-led. Research-support positioning;
 * no medical/treatment claims to consumers; no fabricated client or case numbers.
 */
export default {
  about: {
    // Five-act narrative act intros (II–V; act I = the Hero itself, no separate intro).
    // Mirrors the Act grouping in AboutPlatformPage.tsx; copy lives in i18n, all three locales.
    acts: {
      // Act I = the Hero itself; the in-page act intro renders II–V only.
      // The chapter rail still needs it: 5 items vs 4 is what tells a reader "act 1 of 5".
      origin: {
        marker: 'I',
        label: 'Where we come from',
      },
      railLabel: 'Chapter navigation',
      trust: {
        marker: 'II',
        label: 'Why it can be trusted',
        intro: 'First, how we treat evidence honestly — graded, provenance-tracked and inspectable record by record.',
      },
      method: {
        marker: 'III',
        label: 'How we do it',
        intro: 'We use network-pharmacology methods to translate a single herb\'s active constituents into a computable herb–compound–peptide molecular chain.',
      },
      capability: {
        marker: 'IV',
        label: 'Capabilities you can see',
        intro: 'These capabilities are operable in public preview — search, rankings and drill-down are representative slices of real data.',
      },
      audience: {
        marker: 'V',
        label: 'Who we work with',
        intro: 'This method serves three kinds of R&D teams — from ingredient screening to compliance documentation; different partners, different starting points.',
      },
    },
    // Hero (act I) first-screen action guidance: value subtitle + primary CTA (scrolls to search)
    // + secondary link (scrolls to method act) + scroll hint + figure caption that makes the
    // "translation line" metaphor explicit. Evidence-led, restrained; no medical claims to consumers.
    hero: {
      // Hero evidence strip (AboutEvidenceStrip): each item maps to one place in Act II.
      // Numbers come from the API; only labels and units live here.
      evidence: {
        litLabel: 'Literature-confirmed',
        tcmspLabel: 'Herbs synced',
        dfbpLabel: 'Peptide records',
        unitEntries: 'records',
        unitHerbs: 'herbs',
      },
      valueSubtitle: 'Enter a food-medicine homology ingredient to retrieve its active compounds, related peptides and evidence grades in real time',
      ctaPrimary: 'Start searching ingredients',
      ctaSecondary: 'How it works',
      scrollHint: 'Scroll to learn the method',
      figureCaption: 'Poria · from a codex glyph in the Chinese Materia Medica to a computable molecular map',
    },
    // "Capabilities you can see" act: tool collapse shell. Search stays visible; ranking/explorer collapse by default.
    // Carries only the shell label + one-line summary; the tools' own interaction copy keeps their existing keys.
    // expand is differentiated value copy (ranking → high-activity peptide & ingredient-heat ranking;
    // explorer → peptide-type facet drill-down); collapse is shared; the vague "expand full data" is gone.
    capability: {
      disclosure: {
        expand: 'Expand full data',
        collapse: 'Collapse',
        ranking: {
          label: 'Activity ranking',
          summary: 'Rank high-activity peptides and food-medicine homology ingredient heat into a comparable map; public preview Top 25.',
          expand: 'Expand · high-activity peptide & ingredient-heat ranking',
        },
        explorer: {
          label: 'Bioactive-peptide map',
          summary: 'Drill the full peptide library by type, chain length, provenance and activity; literature-confirmed entries by default.',
          expand: 'Expand · peptide-type facet drill-down',
        },
      },
    },
    useCases: {
      eyebrow: 'Who it serves',
      title: 'Research-support capabilities for three kinds of R&D teams',
      items: [
        {
          title: 'Formula R&D institutions',
          desc: 'End-to-end support from ingredient screening to formula optimization — quantifiable and iterable.',
        },
        {
          title: 'Functional-food companies',
          desc: 'Functional-food product development, with support in compiling the technical documentation needed for compliance.',
        },
        {
          title: 'Research teams',
          desc: 'Mechanistic research on food-medicine homology, backed by a data foundation and interpretable pairing analysis.',
        },
      ],
    },
    dataProvenance: {
      eyebrow: 'Data provenance',
      title: 'Connected to authoritative databases, with traceable sync points',
      lead: 'Core data is continuously synchronized from public authoritative sources, with traceable sync snapshots retained.',
      sources: {
        tcmsp: {
          name: 'TCMSP medicinal-herb database',
          desc: 'Source of herb data with their constituents and targets.',
          countLabel: 'records',
        },
        dfbp: {
          name: 'DFBP bioactive-peptide database',
          desc: 'Source of bioactive-peptide sequences and activity annotations.',
          countLabel: 'records',
        },
      },
      labels: {
        lastSync: 'Last sync',
        ongoing: 'Continuously updated',
        snapshot: 'Traceable snapshot',
      },
      scopeNote: 'Data is continuously synchronized from authoritative sources; the timestamps shown reflect the most recent update and are provided for research reference only.',
    },
    graphDepth: {
      eyebrow: 'Relation depth',
      title: 'Beyond total node counts — the composition of relation types',
      lead: 'Beyond graph scale, break down how synergy, antagonism and pathway relations are distributed.',
      relations: {
        synergy: 'Synergistic pairings',
        antagonism: 'Antagonistic pairings',
        compoundTargetPaths: 'Compound–target–disease pathways',
        herbInteractions: 'Herb–herb interactions',
        diseases: 'Diseases covered',
        foods: 'Ingredients covered',
      },
      noData: 'Relation-composition data currently unavailable',
      scopeNote: 'These figures describe the composition of relation types and differ from total node/edge counts; covered diseases and pathways are neutral descriptions of data scope, with no therapeutic implication.',
    },
    evidence: {
      eyebrow: 'Evidence grading',
      title: 'Every record labeled by its level of evidence',
      lead: 'Records are presented by degree of confirmation, with insufficient evidence stated as such.',
      levels: {
        litConfirmed: {
          label: 'Literature-confirmed',
          desc: 'Records verified against individual literature DOIs.',
        },
        pubmedAudited: {
          label: 'PubMed-audited',
          desc: 'Records cross-audited against the PubMed corpus.',
        },
        syntheticUnverified: {
          label: 'Synthetic, unverified',
          desc: 'Computationally predicted or synthetic in origin, not yet experimentally confirmed.',
        },
      },
      food: {
        foodDerived: 'Food-derived peptides',
        nonFood: 'Non-food-derived',
        unresolved: 'Unclassified',
        scopeNote: 'Food-derived and non-food-derived are partitioned by source; unclassified entries are stated as such.',
      },
      noData: 'No data',
      unitEntries: 'entries',
      scopeNote: 'Where evidence is insufficient, findings are labeled as potential; no medical claims are made to consumers.',
    },
    seo: {
      title: 'About the Platform · RMFOOD',
      description:
        'RMFOOD is an AI-driven food-medicine homology formula R&D platform for R&D institutions, functional-food companies and research teams. It integrates medicinal herbs, bioactive peptides, knowledge graphs and food-safety standards with multi-objective optimization to turn traditional pairing experience into a computable, verifiable research workflow.',
      keywords:
        'food-medicine homology,formula R&D platform,food-medicine homology formulas,functional foods,formula optimization,multi-objective optimization,TCMSP,bioactive peptides,knowledge graph,compliance documentation,research collaboration,RMFOOD',
    },
    platform: {
      search: {
        eyebrow: 'Classics & standards',
        title: 'Search food-medicine homology ingredients — from classics and national standards',
        subtitle: 'Search an ingredient by name for instant access to its category, safety grade and related active constituents.',
        placeholder: 'Search food-medicine homology ingredients, e.g. goji, Chinese yam…',
        searchHint: 'Results update as you type; press Enter to locate precisely',
        resultsEmpty: 'No matching ingredient found',
        viewDetail: 'View detail',
        categoryLabel: 'Category',
        foodHomologyBadge: 'Food-medicine homology',
        safetyLabel: 'Safety grade',
        relatedPeptides: 'Related bioactive peptides',
        peptideTraceability: 'Literature traceability (DOI)',
        effectsNote: 'Traditional efficacy description, for R&D reference only — not a medical claim.',
        loginForFull: 'Sign in to unlock advanced filtering, export and formula integration',
        latinName: 'Latin name',
        englishName: 'English name',
        aliasesLabel: 'Aliases',
        activeIngredientsLabel: 'Active ingredients',
        indicationsLabel: 'Indications',
        gbCodeLabel: 'GB standard',
        effectsLabel: 'Effects',
      },
      explore: {
        eyebrow: 'Network pharmacology × molecular chain',
        title: 'Translating an herb\'s active constituents into a computable molecular chain',
        subtitle: 'Enter an herb to view its chemical constituents and flag candidate active ones by common thresholds, helping you set research priorities.',
        placeholder: 'Enter an herb name, e.g. chrysanthemum, ginger',
        popularLabel: 'Popular herbs',
        herbNode: 'Herb',
        compoundNode: 'Compound',
        obLabel: 'Oral bioavailability (OB)',
        dlLabel: 'Drug-likeness (DL)',
        mwLabel: 'Molecular weight',
        potentialActive: 'Candidate active compounds',
        potentialHint: 'Based on common network-pharmacology thresholds (OB≥30%, DL≥0.18); indicates research priority only, not efficacy.',
        emptyHint: 'Herb not found — try a popular herb',
        defaultHerbHint: 'Sample preview · Poria · enter another ingredient to search instantly',
        compoundsCount: '{{count}} compounds',
        loginForGraph: 'Sign in to view the full graph with centrality and community analysis',
        compoundTotal: '{{count}} compounds',
        relatedPeptidesTitle: 'Related peptides',
        matchedPeptides: '{{count}} matched peptides',
        peptideActivityLabel: 'Activity',
        peptideSource: 'Source',
        peptideRelevance: 'Relevance',
        filterLabel: 'Filter',
        filterAll: 'All',
        filterPotential: 'Potential only',
        sortLabel: 'Sort',
        sortObDesc: 'OB desc',
        sortMwDesc: 'MW desc',
        expandAll: 'Show all',
        collapse: 'Collapse',
        molIdLabel: 'Molecule ID',
        caco2Label: 'Caco-2 permeability',
        alogpLabel: 'ALogP',
        bbbLabel: 'BBB',
        haccLabel: 'H-bond acceptors',
        hdonLabel: 'H-bond donors',
      },
      ranking: {
        eyebrow: 'Computable activity intensity',
        title: 'Ranking activity strength into a comparable map',
        subtitle: 'Browse high-activity peptides and food-medicine homology ingredient heat in a public lightweight preview; the full ranking opens after sign-in.',
        tabPeptides: 'High-activity peptides',
        tabHerbs: 'Food-medicine homology heat',
        sequence: 'Peptide sequence',
        activityLabel: 'Activity',
        sourceProtein: 'Source protein',
        molWeight: 'Molecular weight',
        heatScore: 'Heat',
        rankLabel: 'Rank',
        inVitroNote: 'In vitro / predicted activity — not human efficacy.',
        loginForRanking: 'Sign in to view the full ranking with drill-down',
        previewTop: 'Public preview Top {{count}}',
        sortLabel: 'Sort',
        sortRank: 'Rank',
        sortActivity: 'Activity value',
        sortMw: 'MW',
        sortHeat: 'Heat',
        sortOb: 'OB',
        detailHydrolysis: 'Hydrolysis enzyme',
        detailSeqLength: 'Sequence length',
        detailMeasureType: 'Measure type',
        detailCompoundCount: 'Compounds',
        detailTargetCount: 'Targets',
        detailCategory: 'Category',
        bringToExplore: 'Explore path',
        bringToSearch: 'Material search',
        activityTieNote: 'Ranked by activity value; equal values are tied.',
        obRawNote: 'OB is the database raw predicted value and may exceed the theoretical ceiling; for research reference only.',
      },
    },
    peptideExplorer: {
      eyebrow: 'Facet by facet',
      title: 'Drill the bioactive-peptide map by type, chain length and provenance',
      subtitle: 'Drill down the full bioactive-peptide library by 27 peptide types, chain length, provenance and activity — a public lightweight preview.',
      typeTree: 'Peptide types (by family)',
      typeTreeDegraded: 'Type statistics unavailable; activity-type filter still works.',
      activityDegraded: 'Activity-type list unavailable; other facets still apply.',
      filter: {
        allTypes: 'All types',
        all: 'All',
        chainLength: 'Chain length',
        provenance: 'Provenance',
        kingdom: 'Kingdom',
        activityType: 'Activity type',
        activityPlaceholder: 'Search activity type…',
        clearActivity: 'Clear activity type',
        noActivityMatch: 'No matching activity type',
      },
      provenance: {
        literatureConfirmed: 'Literature-confirmed',
        syntheticUnverified: 'Synthetic-unverified',
        all: 'All provenance',
      },
      chain: {
        DI_TRI_PEPTIDE: 'Di/Tri-peptide',
        SHORT_PEPTIDE: 'Short peptide',
        MEDIUM_PEPTIDE: 'Medium peptide',
        LONG_PEPTIDE: 'Long peptide',
      },
      sort: {
        label: 'Sort by',
        sequence: 'Sequence',
        molecular_weight: 'Molecular weight',
        activity_value: 'Activity value',
        net_charge: 'Net charge',
        hydrophobicity: 'Hydrophobicity',
        toggleOrder: 'Toggle asc/desc',
      },
      col: {
        sequence: 'Sequence',
        source: 'Source protein',
        activity: 'Activity',
        mw: 'MW',
        chainLength: 'Chain length',
        traceability: 'Traceability',
      },
      badge: {
        doi: 'DOI',
        database: 'Database',
        none: 'No traceability',
      },
      synthetic: {
        suppressed: 'Synthetic-unverified · no measured activity',
      },
      detail: {
        activity: 'Activity',
        activityTypes: 'Activity types',
        mechanism: 'Mechanism (as reported)',
        assay: 'Assay dose',
        evidence: 'Evidence note',
        unavailable: 'Details unavailable',
      },
      resultCount: '{{count}} entries',
      loading: 'Loading',
      empty: 'No peptides match current filters',
      unavailable: 'Data unavailable, please retry later',
      pagination: 'Pagination',
      prevPage: 'Previous',
      nextPage: 'Next',
      pageOf: 'Page {{page}} of {{total}}',
      inVitroNote: 'In vitro / predicted activity, not human efficacy; mechanism & evidence as reported — for R&D reference only.',
      export: {
        loginHint: 'Log in to export the full peptide library as CSV',
      },
    },
  },
}
