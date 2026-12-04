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
      title: 'Food-Medicine Homology Formula R&D Platform — About | RMFOOD',
      description:
        'RMFOOD is an AI-driven food-medicine homology formula R&D platform for R&D institutions, functional-food companies and research teams. It integrates medicinal herbs, bioactive peptides, knowledge graphs and food-safety standards with multi-objective optimization to turn traditional pairing experience into a computable, verifiable research workflow.',
      keywords:
        'food-medicine homology,formula R&D platform,food-medicine homology formulas,functional foods,formula optimization,multi-objective optimization,TCMSP,bioactive peptides,knowledge graph,compliance documentation,research collaboration,RMFOOD',
    },
    platform: {
      search: {
        eyebrow: 'Search',
        title: 'Real-time food-medicine homology ingredient search',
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
      },
      explore: {
        eyebrow: 'Explore',
        title: 'Herb–compound network-pharmacology chain explorer',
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
        compoundsCount: '{{count}} compounds',
        loginForGraph: 'Sign in to view the full graph with centrality and community analysis',
      },
      ranking: {
        eyebrow: 'Rankings',
        title: 'Bioactive peptide / food-medicine homology heat browser',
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
      },
    },
  },
}
