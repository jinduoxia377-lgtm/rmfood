/**
 * English "About the platform" page (/about-platform) module translations.
 *
 * Only /about-platform-specific keys live here: useCases (who it serves) and
 * seo (standalone SEO). Other sections reuse pages.home.* (about / pillars /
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
  },
}
