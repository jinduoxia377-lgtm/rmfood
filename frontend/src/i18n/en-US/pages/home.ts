/**
 * English "Enterprise homepage" module translations.
 *
 * Tone: scientific, restrained, evidence-led (Roche-like). No marketing hype,
 * no medical/treatment claims. The platform is framed as a research-support tool.
 */
export default {
  home: {
    nav: {
      ariaNav: 'Primary navigation',
      ariaBrand: 'RMFOOD — back to homepage',
      links: {
        about: 'About',
        /* 2026-12 nav revision: the two product links were replaced by two data-asset
           entries. /platform and /innovation still exist and remain in the footer column. */
        peptides: 'Active Peptides',
        herbs: 'Medicinal & Edible',
        data: 'Data Resources',
        stories: 'Highlights',
        /* Newsroom: top-nav 6th item + footer reuse the same key (02-frontend §2.2) */
        news: 'News',
        /* Kept for constants/footerNav.ts (footer "Products" column still links
           /platform and /innovation) and for the i18n key-registration tests.
           The top nav no longer uses them after the 2026-12 revision. */
        platform: 'Capabilities',
        innovation: 'R&D Innovation',
      },
      promotion: 'Landing Page',
      enterPlatform: 'Enter Platform',
      menuOpen: 'Open menu',
      menuClose: 'Close menu',
      language: 'Switch language',
    },
    /* Accessible name for the home page's 5-card section + the card CTA.
       Must differ from nav.ariaNav ("Primary navigation"): both used the same name,
       which produced two identically-named landmarks (measured). Card titles reuse
       nav.links.*, so the CTA cannot repeat the same word. */
    overview: {
      title: 'Platform sections',
      more: 'Learn more',
    },
    /* Three acts. The zh marker is a single CJK glyph; translating it would turn a
       "chapter head" into a word and destroy its watermark quality. Mirroring
       /about-platform, Latin locales use Roman numerals (hero = I, unmarked). */
    acts: {
      evidence: { mark: 'II', label: 'Evidence' },
      craft: { mark: 'III', label: 'Method' },
      together: { mark: 'IV', label: 'Peers' },
      railLabel: 'Chapter navigation',
      subs: {
        pillars: 'Capabilities',
        pipeline: 'Pipeline',
        engines: 'Engines',
        workbench: 'Workbench',
      },
    },
    hero: {
      eyebrow: 'RMFOOD · Formula Design Platform',
      titleLine1: 'Molecular precision,',
      titleLine2: 'applied to traditional wisdom',
      subtitle:
        'Combining traditional food-therapy wisdom with modern molecular science, RMFOOD is an AI-driven ' +
        'platform for quantifiable, evidence-based research into food-medicine homology formulas — ' +
        'serving R&D institutions, functional-food companies and research teams.',
      ctaPrimary: 'Request access',
      ctaSecondary: 'Explore the R&D System',
      ctaNote: 'Access is whitelisted; each request is reviewed by our team.',
      /* Hero figure caption. Must state "not measured data": the SVG is an
         abstract schematic with fixed coordinates, unrelated to graph scale. */
      motifCaption: 'Astragalus structure schematic · solid = composition, dashed = association; herb–compound–target (illustrative, not measured data)',
      evidence: {
        label: 'Data foundation · current snapshot',
        link: 'See the data foundation',
        items: [
          { name: 'TCMSP herbs', value: '612', unit: 'entries' },
          { name: 'DFBP peptide records', value: '11,730', unit: 'records' },
          { name: 'Neo4j knowledge graph', value: '1,215', unit: 'nodes' },
        ],
        note: 'Counts are database records, not live metrics; KPI uses an API snapshot/cache. DFBP is the total peptide-record count (including synthetic, unverified records); see the data foundation section for scope.',
      },
    /* Hero plate column names and node ids (HTML text, not in-SVG text —
       in-SVG text would not follow the language switch). */
    motifColumns: ['Herb', 'Compound', 'Target'],
    motifNodes: [
      'Astragalus',
      'Astragaloside IV', 'Calycosin', 'Astragalus polysaccharide', 'Formononetin',
      'NF-κB', 'PI3K/AKT', 'AMPK/mTOR', 'TGF-β/Smad',
    ],
    motifLegend: ['Composition', 'Association'],
    /* Orbit 14 hero — verified case only: Astragalus -> 4 compounds (composition).
       Compound–peptide edges wait for real relation data; no candidate keys here. */
    case: {
      caption: 'Astragalus case · 4 compounds + Astragalus polysaccharide × bovin bone collagen peptide; combinational synergy (literature) · research-network schematic',
      herbName: 'Astragalus',
      herbSub: 'Herb · 4 compounds',
      compound1: 'Astragaloside IV',
      compound2: 'Calycosin',
      compound3: 'Formononetin',
      compound4: 'Astragaloside I',
      apsLabel: 'Astragalus polysaccharide (APS)',
      peptideName: 'bovin bone collagen peptide',
      peptideSub: 'BBCP · food-derived bioactive peptide',
      legendComposition: 'Composition (Astragalus → compounds / polysaccharide)',
      legendSynergy: 'Combinational synergy (literature research)',
      synergyTag: 'Combinational synergy · literature',
      evidanceLabel: 'Literature: ',
      evidenceToggleOpen: 'View evidence',
      evidenceToggleClose: 'Hide evidence',
      evidenceTitle: 'What backs this relation',
      evidenceRelationLabel: 'Relation type',
      evidenceRelationValue: 'Combinational synergy (combination_synergy)',
      evidenceLevelLabel: 'Evidence level',
      evidenceLevelValue: 'Peer-reviewed research article · abstract-level',
      evidenceSourceLabel: 'Source',
      evidenceCompoundsLabel: 'Case compounds (TCMSP cross-search · OB / DL)',
      evidenceNote:
        'The relation is a literature-reported combinational synergy. It does not imply direct binding, ' +
        'efficacy or therapeutic conclusions; this is the only verified relation shown on the home page.',
    },
    },
    about: {
      eyebrow: 'About RMFOOD',
      title: 'A Research Platform for Food-Medicine Homology Functional-Food Formulas',
      /* Hero signature manifesto (two lines, hard break between; line 2 carries the accent colour) */
      manifestoLine1: 'Classical pairing wisdom,',
      manifestoLine2: 'in verifiable modern science.',
      lead:
        'RMFOOD supports R&D institutions, functional-food companies and research teams by translating ' +
        'traditional food-therapy pairing experience into a computable, verifiable digital research workflow. ' +
        'The platform integrates multi-source data assets — medicinal herbs, bioactive peptides, knowledge graphs ' +
        'and national food-safety standards — and combines multi-objective optimization algorithms to provide data ' +
        'and algorithmic support across the full R&D chain, from formula design to compliance documentation.',
      badges: {
        evidence: 'Evidence-based R&D',
        quantified: 'Quantifiable ratios',
        compliant: 'Compliant & traceable',
      },
    },
    pillars: {
      eyebrow: 'Capabilities',
      title: 'Four Capability Pillars Supporting the Full R&D Chain',
      items: [
        {
          title: 'Multi-Source Knowledge Fusion',
          en: 'Multi-source Knowledge Fusion',
          sub: 'Multi-source, unified governance',
          desc: 'Integrates medicinal herbs, bioactive peptides, knowledge graphs and regulatory standards to establish a solid research foundation.',
        },
        {
          title: 'Precise Component Calculation',
          en: 'Precise Composition Accounting',
          sub: 'Nitrogen factors, exact ratios',
          desc: 'Theoretical calculation of nutritional and active components, with precise nitrogen-conversion factors, producing quantifiable ratios.',
        },
        {
          title: 'Multi-Objective Optimization',
          en: 'Multi-objective Optimization',
          sub: 'Trade-offs, explainable',
          desc: 'Searches a multi-objective solution set across formulation targets, safety, cost and palatability, yielding interpretable, iterable plans.',
        },
        {
          title: 'Evidence-Based R&D Reports',
          en: 'Evidence-based Reports',
          sub: 'Rationale, mechanisms, contraindications',
          desc: 'Jun-Chen-Zuo-Shi formula rationale + modern mechanism explanation + suitability and contraindications, yielding interpretable reports.',
        },
      ],
    },
    innovation: {
      eyebrow: 'R&D Innovation',
      title: 'A Drug-Development-Style Pathway Driving Formula Innovation',
      lead:
        'From formula design to the academic report, all five stages share one dataset and one ' +
        'traceable chain — each stage output is the next stage input, with no manual hand-over break.',
      pipeline: {
        design: 'Formula Design',
        safety: 'Safety & Compliance',
        validation: 'Experimental Validation',
        coa: 'COA Issuance',
        report: 'Scientific Report',
      },
      /* One-line description per pipeline stage (`pipeline` only holds the names).
         Compliance: describes process and deliverables only — no efficacy claims. */
      pipelineDesc: [
        'Produces ingredient composition and ratio plans from multi-source data and optimization algorithms, with formula rationale and modern mechanism notes.',
        'Cross-checks against statutory pairing contraindications and 1,724 national food-safety standards, flagging risk items.',
        'Outputs an executable validation plan and test indicators, linking to laboratory measurement; results are written back to the R&D record.',
        'Aggregates test data into the quantified indicators and batch records a Certificate of Analysis (COA) requires.',
        'Assembles the argumentation chain and citations into a structured report suitable for scientific review and patent drafting.',
      ],
      pipelineStepperAria: 'Five R&D pipeline stages',
      artifactsEyebrow: 'Stage deliverable',
      artifactsInput: 'Input',
      artifactsOutput: 'Output',
      artifactsForm: 'Deliverable form',
      artifacts: [
        { input: 'Multi-source data assets and optimization objectives', output: 'Ingredient composition and ratio candidates, with formula rationale and modern mechanism notes', form: 'Formula candidate plan' },
        { input: 'Formula candidate plan', output: 'Risk register and adjustment suggestions from statutory pairing contraindications and 1,724 national food-safety standards', form: 'Compliance check record' },
        { input: 'Adjusted formula and test indicators', output: 'An executable validation plan; laboratory results written back to the R&D record', form: 'Experimental validation record' },
        { input: 'Test data and batch records', output: 'Quantified indicators required for a Certificate of Analysis (COA)', form: 'COA indicator sheet' },
        { input: 'Full-chain data, evidence chain and citations', output: 'A structured report suitable for scientific review and patent drafting', form: 'Structured R&D report' },
      ],
      enginesTitle: 'Six Optimization Engines, Matched Automatically by a Unified Scheduler',
      enginesLead:
        'Six engines compete on the objective function; item 07 is the scheduling layer, not a seventh engine. ' +
        'Every result ships with its mechanistic rationale and cited sources.',
      enginesEyebrow: 'Optimization engine',
      /* Dispatch topology caption. Same pattern as hero.motifCaption:
         what it is → what the marks encode → "(illustrative, not measured data)".
         1→6, not 1→7: item 07 IS the scheduling layer. */
      enginesFigcaption:
        'Dispatch schematic · filled = scheduling layer, hollow = downstream engines (illustrative, not measured data)',
      algorithmsHeading: '6 Optimization Engines + Unified Scheduler',
      algorithms: [
        'Genetic Algorithm (GA)',
        'NSGA-III High-Dimensional',
        'Bayesian Optimization',
        'MOEA/D + CMA-ES',
        'Neural Architecture Search',
        'Hybrid MILP',
        'Unified Scheduler + Bandit',
      ],
      tradeoffLabel: 'Trade-off: ',
      tradeoffs: [
        'Strong global exploration when the space is discontinuous with many local optima; the cost is slow convergence and sensitivity to parameters.',
        'With three or more objectives it returns a front of solutions rather than one optimum; the cost is that a human has to choose within that front.',
        'Highest sample efficiency when each evaluation is expensive (one model run); the cost is marked degradation as dimensionality grows.',
        'Steady convergence and an even spread on continuous variables; the cost is that discrete decisions must first be encoded as continuous ones.',
        'A surrogate model replaces many trial runs and screens the architecture space quickly; the cost is dependence on training budget and data volume.',
        'Hard constraints such as ratio bounds and integer portions go straight into the model with a provably optimal result; the cost is slower solves on large instances.',
      ],
      /* Product plate caption. Same honesty rule as hero.motifCaption. */
      plateCaption:
        'Product workbench · formulas, experiments and R&D trend overview ' +
        '(UI screenshot; figures are illustrative, not actual business data)',
      plateAlt: 'Workbench screenshot: product workbench overview',
    },
    dataAssets: {
      eyebrow: 'Data Assets',
      title: 'A Quantifiable, Authoritative Data Foundation',
      lead: 'Unified governance of multi-source, heterogeneous data provides traceable support for formula design, mechanism explanation and compliance review.',
      groupLabel: 'Filter by source type',
      groupAll: 'All',
      groupStatutory: 'Statutory catalogues & standards',
      groupOwn: 'Platform-owned data',
      gradingNote:
        'Every record is graded by level of confirmation: literature-verified / PubMed-audited / synthetic, unverified (synthetic records are excluded from training).',
      gradingLink: 'See evidence grading and scope',
      detailOpen: 'Scope & snapshot',
      detailClose: 'Close',
      scopeLabel: 'Scope',
      snapLabel: 'Snapshot / cache',
      limitLabel: 'Boundary',
      staticRowSnap: 'Static snapshot: no live feed for this row',
      officialPlatformCount: '{{count}} marked on the platform',
      tableToggleOn: 'Table view',
      tableToggleOff: 'Card view',
      tableCaption: 'Data foundation ledger (table)',
      tableColItem: 'Item',
      tableColValue: 'Value',
      tableColScope: 'Definition',
      scopes: [
        'TCMSP medicinal-herb record count (tcm_herbs), measured at the database-record level.',
        'Total DFBP peptide records (bioactive_peptides); includes literature-confirmed, PubMed-audited and synthetic, unverified records.',
        'Neo4j graph-render scope: {{nodes}} nodes and {{edges}} edges (depth=2); nodes cover herbs, compounds, targets and more.',
        'Official catalogue scope: 106 items (NHC food-medicine homology catalogue); platform-marked: {{count}} (TCMHerb.is_food_homology).',
        'National food-safety standard entries (static scope): GB 2760 / 14880 / 28050 and more.',
        'Read-only reference index: food-derived bioactive peptides, food-medicine homology, FDA GRAS, EFSA and JFSA Japan public materials.',
      ],
      boundaries: [
        'A record count does not mean verified varieties or sellable ingredients; values follow the KPI snapshot, not live monitoring.',
        'The total is not “verified bioactive peptides”; use evidence grading for composition. Synthetic, unverified records are excluded from training.',
        'Not the all-item count (total_nodes is counted separately); a relational schematic is not an efficacy or treatment conclusion.',
        'Official-catalogue count and platform-marked count are different scopes; a platform mark is not a legal status determination.',
        'The standard list is for compliance cross-checking only, not a substitute for legal or regulatory advice; refer to the original standard for versions.',
        'Not used in formula compliance determination; names and nature follow the original issuing bodies; does not imply integration or certification.',
      ],
      items: [
        {
          label: 'TCMSP Medicinal Herbs',
          value: '612',
          unit: 'herbs',
          desc: 'Curated from TCMSP; properties and component–target links traceable',
        },
        {
          label: 'DFBP Peptide Records',
          value: '11,730',
          unit: 'records',
          desc: 'Food-derived peptide records, integrated with PepINVENT; includes literature-confirmed / PubMed-audited / synthetic, unverified records (see evidence grading)',
        },
        {
          label: 'Neo4j Knowledge Graph',
          value: '1,215',
          unit: 'nodes',
          desc: 'Herb–component–target entities and association edges; compatibility mechanisms explorable and traceable',
        },
        {
          label: 'Food-Medicine Homology Items (official catalogue)',
          value: '106',
          unit: 'items',
          desc: 'NHC food-medicine homology catalogue (official scope, 106 items)',
        },
        {
          label: 'National Food-Safety Standards',
          value: '1,724',
          unit: 'standards',
          desc: 'GB 2760 / 14880 / 28050 and more',
        },
        {
          label: 'International Regulatory Materials (reference only)',
          value: '—',
          unit: '',
          desc: 'Read-only reference index: food-derived bioactive peptides · medicinal–food homology · FDA GRAS list · EFSA public assessments · JFSA Japan public materials, viewable under Regulations → Intl. References; not used in compliance determination',
        },
      ],
      /* Data-foundation plate (structural, never encodes magnitude).
         The six figures use different units (herbs/records/nodes/items/entries/sources);
         summing them gives 15,320, which describes nothing. The only dimension the plate
         encodes is the count of holdings: one mark = one holding. */
      figure: {
        caption:
          'Six holdings across four layers. One mark is one holding — marks never encode magnitude.',
        aria:
          'Structural diagram: six data holdings across four layers, one of them a read-only reference ' +
          '(dashed mark). Marks count holdings only and do not encode magnitude; all figures appear in the table below.',
        lanes: [
          'Database holdings',
          'Knowledge graph',
          'Statutory catalogues & standards',
          'International regulatory materials',
        ],
      },
    },
    /* System interface · plate group (three interface screenshots).
       Copy describes the composition of the interface only — no efficacy claim;
       all figures inside are explicitly labelled illustrative. */
    interface: {
      eyebrow: 'System interface',
      title: 'One interface, where data and judgement are both checkable',
      lead: 'Screenshots of the system interface. Each image only shows the shape and composition of the screen; figures shown are illustrative, not actual business data.',
      zoom: 'Enlarge',
      dialogClose: 'Close',
      notesLabel: 'Screen anatomy',
      notesNav: 'Left navigation: the same functional sections in all three screens (overview / formulas / case library / developer tools).',
      notesBar: 'Top bar: global search, notifications, theme and language switch, account menu.',
      items: [
        {
          name: 'AI Assistant · formulation dialogue',
          alt: 'AI Assistant screen: system navigation on the left; a formulation dialogue and input field on the right; figures are sample data.',
          desc: 'Ask follow-ups on ingredients, ratios and process; replies stay in one thread.',
          body: 'Main area: the formulation dialogue thread and input field; formula-generation counters and activity on the right.',
        },
        {
          name: 'Formulas · composition & versions',
          alt: 'Formulas screen: system navigation on the left; a formula list with composition counts, version and status on the right; figures are sample data.',
          desc: 'Search formulas by name and status, then read composition, version and approval progress.',
          body: 'Main area: the formula list with filters; each row carries composition count, version and approval status.',
        },
        {
          name: 'Case Library · reference formulas',
          alt: 'Case Library screen: system navigation on the left; category filters, statistic cards and a grid of case cards on the right; figures are sample data.',
          desc: 'Browse past formula cases, filter by category and open one to read.',
          body: 'Main area: category filters, statistic cards and a grid of case cards.',
        },
      ],
    },
    news: {
      eyebrow: 'Updates',
      title: 'Latest news',
      lead: 'Company milestones, product releases, regulation notes and research collaborations — every item is an article published by our newsroom.',
      viewAll: 'All news',
      empty: 'Our editors are preparing the first stories — please check back soon.',
      loadError: 'News could not be loaded (the API did not respond). This does not mean there are no stories.',
      retry: 'Retry',
      readingMinutes: '{{count}} min read',
    },
    stories: {
      eyebrow: 'Highlights',
      title: 'Explore Core Platform Capabilities',
      items: [
        {
          tag: 'Ingredient Research',
          title: 'Food-Derived Bioactive Peptide Catalogue',
          desc: 'Based on 11,730 DFBP records, systematically organizing peptide sequences and bioactivity to support functional-ingredient screening.',
        },
        {
          tag: 'Compliance Screening',
          title: 'Pairing-Contraindication Compliance Check',
          desc: 'Automated checks against statutory pairing contraindications, combined with allergen annotation and compliance pre-assessment to surface formula risks early.',
        },
        {
          tag: 'Knowledge Graph',
          title: 'Herb–Component–Target Knowledge Graph',
          desc: 'A Neo4j graph visualizing herb–component–target entities and association edges, making pairing mechanisms explorable and traceable.',
        },
      ],
      empty: 'Featured case studies coming soon',
    },
    collaborate: {
      // CTA-dedicated eyebrow: collaboration-oriented; not reused from the About section's about.eyebrow ("About RMFOOD").
      ctaEyebrow: 'Partner with us · Collaborative R&D',
      title: 'Advancing Food-Medicine Homology Formula R&D Together',
      paragraph:
        'We invite R&D institutions, functional-food companies and research teams to pursue joint research and ' +
        'scientific collaboration on the basis of the RMFOOD platform’s data assets and algorithmic capabilities, ' +
        'advancing the scientific rigor and standardization of functional foods.',
      enterPlatform: 'Enter Platform',
      enterPlatformHint: 'Already have access? Enter the platform',
      form: {
        note:
          'This platform is an auxiliary formula-R&D tool. This form is for research and industry collaboration ' +
          'intake; it is not a channel for medical advice and does not provide diagnosis or treatment services.',
        nameLabel: 'Name',
        namePlaceholder: 'Your name',
        emailLabel: 'Email',
        emailPlaceholder: 'name@example.com',
        optionalSummary: 'Additional details (optional)',
        orgLabel: 'Organization / Company (optional)',
        orgPlaceholder: 'Your institution or company',
        phoneLabel: 'Phone (optional)',
        phonePlaceholder: '+1 …',
        inquiryTypeLabel: 'Collaboration Type',
        inquiryTypeOptions: {
          research: 'Research Collaboration',
          partnership: 'Industry Partnership',
          data: 'Data Collaboration',
          other: 'Other',
        },
        messageLabel: 'Collaboration Intent',
        messagePlaceholder: 'Briefly describe your collaboration intent, research focus or needs…',
        consent: 'I agree to be contacted regarding this collaboration inquiry.',
        submit: 'Submit Inquiry',
        submitting: 'Submitting…',
        success: 'We have received your collaboration inquiry. We will contact you at the email address you provided.',
        errorRateLimited: 'Submissions are too frequent. Please try again later.',
        errorRateLimitedRetry: 'You may retry in about {{seconds}} seconds.',
        errorDuplicate: 'You have submitted recently, so there is no need to send it again.',
        errorGeneric: 'Submission failed. Please try again later or contact us by email below.',
        secondaryEmail: 'Or reach us directly by email:',
        validation: {
          nameRequired: 'Please enter your name.',
          emailRequired: 'Please enter your email address.',
          emailInvalid: 'Please enter a valid email address.',
          messageRequired: 'Please describe your collaboration intent.',
          consentRequired: 'Please check the consent box to continue.',
        },
      },
    },
    footer: {
      ariaFooter: 'Footer',
      contactTitle: 'Contact',
      address: 'Huli District, Xiamen',
      disclaimer:
        'This platform is an auxiliary formula-R&D tool. Its content is intended for research and development reference only and does not replace professional medical advice.',
      columns: {
        platform: {
          title: 'Platform',
          links: {
            platform: 'Capabilities',
            innovation: 'R&D Innovation',
            data: 'Data Resources',
            landing: 'Landing Page',
          },
        },
        resources: {
          title: 'Resources',
          links: {
            docs: 'Documentation',
            api: 'API Reference',
            faqs: 'FAQ',
          },
        },
        company: {
          title: 'Company',
          links: {
            about: 'About RMFOOD',
            careers: 'Careers',
            privacy: 'Privacy Policy',
            terms: 'Terms of Service',
          },
        },
      },
    },
    brand: {
      name: 'RMFOOD',
      slogan: 'Food-medicine homology functional foods — a professional formula R&D platform',
      copyrightYear: '{{year}} Rhine (Xiamen) Molecular Biotechnology Co., Ltd. All rights reserved.',
    },
    kpiSnapshot: {
      server: 'KPI snapshot: generated {{time}} · API cache about {{minutes}} min',
      fetched: 'KPI snapshot: fetched at {{time}} · API cache about {{minutes}} min',
      static: 'API unavailable: showing the static snapshot (not live)',
    },
    skipLink: 'Skip to main content',
    seo: {
      title: 'RMFOOD — AI Formula R&D Platform for Food-Medicine Homology',
      description:
        'RMFOOD is an AI-driven, data-powered platform for food-medicine homology formula R&D — precise, quantifiable functional-food formula development.',
      keywords:
        'RMFOOD,food-medicine homology,AI formula R&D,functional foods,TCMSP,bioactive peptides,knowledge graph,formula optimization,compliance screening,research collaboration',
      author: 'RMFOOD R&D Team',
      siteName: 'RMFOOD',
      ogImageAlt: 'RMFOOD — AI formula R&D platform for food-medicine homology',
      orgDescription:
        'RMFOOD is a technology company focused on an AI formula R&D platform for food-medicine homology, integrating traditional Chinese medical wisdom with modern molecular-biology databases.',
      websiteDescription: 'AI formula R&D platform for food-medicine homology',
      appName: 'RMFOOD AI Formula R&D Platform',
      appDescription:
        'An AI formula R&D platform for food-medicine homology, integrating authoritative data sources such as TCMSP, DFBP and knowledge graphs, with 6 optimization engines plus a unified scheduler and 5 synergy mechanisms.',
      featureList: [
        'Multi-source knowledge fusion',
        'AI-assisted formula design',
        'Safety & compliance screening',
        'End-to-end R&D support',
        'Authoritative data assets',
      ],
    },
  },
}
