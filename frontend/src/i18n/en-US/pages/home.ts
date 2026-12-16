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
        platform: 'Capabilities',
        innovation: 'R&D Innovation',
        data: 'Data Resources',
        stories: 'Highlights',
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
      evidence: { mark: 'II' },
      craft: { mark: 'III' },
      together: { mark: 'IV' },
    },
    hero: {
      eyebrow: 'RMFOOD · Formula Design Platform',
      titleLine1: 'Molecular precision,',
      titleLine2: 'applied to traditional wisdom',
      subtitle:
        'Combining traditional food-therapy wisdom with modern molecular science, RMFOOD is an AI-driven ' +
        'platform for quantifiable, evidence-based research into food-medicine homology formulas — ' +
        'serving R&D institutions, functional-food companies and research teams.',
      ctaPrimary: 'Enter Platform',
      ctaSecondary: 'Explore the R&D System',
      /* Hero figure caption. Must state "not measured data": the SVG is an
         abstract schematic with fixed coordinates, unrelated to graph scale. */
      motifCaption: 'Astragalus structure schematic · solid = composition, dashed = association; herb–compound–target (illustrative, not measured data)',
    /* Hero plate column names and node ids (HTML text, not in-SVG text —
       in-SVG text would not follow the language switch). */
    motifColumns: ['Herb', 'Compound', 'Target'],
    motifNodes: [
      'Astragalus',
      'Astragaloside IV', 'Calycosin', 'Astragalus polysaccharide', 'Formononetin',
      'NF-κB', 'PI3K/AKT', 'AMPK/mTOR', 'TGF-β/Smad',
    ],
    motifLegend: ['Composition', 'Association'],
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
          desc: 'Integrates medicinal herbs, bioactive peptides, knowledge graphs and regulatory standards to establish a solid research foundation.',
        },
        {
          title: 'Precise Component Calculation',
          desc: 'Theoretical calculation of nutritional and active components, with precise nitrogen-conversion factors, producing quantifiable ratios.',
        },
        {
          title: 'Multi-Objective Optimization',
          desc: '7 algorithm engines + 5 synergy mechanisms balance formulation targets, safety, cost and palatability.',
        },
        {
          title: 'Evidence-Based R&D Reports',
          desc: 'Jun-Chen-Zuo-Shi formula rationale + modern mechanism explanation + suitability and contraindications, yielding interpretable reports.',
        },
      ],
    },
    innovation: {
      eyebrow: 'R&D Innovation',
      title: 'A Drug-Development-Style Pathway Driving Formula Innovation',
      lead:
        'RMFOOD integrates 7 optimization algorithm engines and 5 synergy mechanisms. A unified scheduler intelligently ' +
        'matches the optimal solving strategy, combining the traditional Jun-Chen-Zuo-Shi pairing principle with modern ' +
        'network-pharmacology prediction to produce interpretable, iterable formula solutions.',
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
        'Produces ingredient composition and ratio plans from multi-source data and optimization algorithms, with Jun-Chen-Zuo-Shi rationale and modern mechanism notes.',
        'Cross-checks against 106 statutory pairing contraindications and 1,724 national food-safety standards, flagging risk items.',
        'Outputs an executable validation plan and test indicators, linking to laboratory measurement; results are written back to the R&D record.',
        'Aggregates test data into the quantified indicators and batch records a Certificate of Analysis (COA) requires.',
        'Assembles the argumentation chain and citations into a structured report suitable for scientific review and patent drafting.',
      ],
      enginesTitle: 'Seven Optimization Engines, Matched Automatically by a Unified Scheduler',
      enginesEyebrow: 'Optimization engine',
      /* Dispatch topology caption. Same pattern as hero.motifCaption:
         what it is → what the marks encode → "(illustrative, not measured data)".
         1→6, not 1→7: item 07 IS the scheduling layer. */
      enginesFigcaption:
        'Dispatch schematic · filled = scheduling layer, hollow = downstream engines (illustrative, not measured data)',
      algorithmsHeading: '7 Optimization Algorithm Engines',
      algorithms: [
        'Genetic Algorithm (GA)',
        'NSGA-III High-Dimensional',
        'Bayesian Optimization',
        'MOEA/D + CMA-ES',
        'Neural Architecture Search',
        'Hybrid MILP',
        'Unified Scheduler + Bandit',
      ],
      /* Product plate caption. Same honesty rule as hero.motifCaption. */
      plateCaption:
        'Product workbench · formulas, experiments and R&D trend in three columns ' +
        '(UI screenshot; figures are illustrative, not actual business data)',
      plateAlt:
        'Workbench screenshot: formula total on the left, R&D trend line in the middle, ongoing experiments on the right',
    },
    dataAssets: {
      eyebrow: 'Data Assets',
      title: 'A Quantifiable, Authoritative Data Foundation',
      lead: 'Unified governance of multi-source, heterogeneous data provides traceable support for formula design, mechanism explanation and compliance review.',
      items: [
        {
          label: 'TCMSP Medicinal Herbs',
          value: '612',
          unit: 'herbs',
          desc: 'Curated from TCMSP; properties and component–target links traceable',
        },
        {
          label: 'DFBP Bioactive Peptide Records',
          value: '11,660',
          unit: 'records',
          desc: 'Food-derived bioactive peptides, integrated with PepINVENT',
        },
        {
          label: 'Neo4j Knowledge Graph',
          value: '1,215',
          unit: 'nodes',
          desc: 'Herb–component–target entities and association edges; compatibility mechanisms explorable and traceable',
        },
        {
          label: 'Food-Medicine Homology Entries',
          value: '106',
          unit: 'entries',
          desc: 'National food-medicine homology catalogue',
        },
        {
          label: 'National Food-Safety Standards',
          value: '1,724',
          unit: 'standards',
          desc: 'GB 2760 / 14880 / 28050 and more',
        },
        {
          label: 'International Regulations (integration in progress)',
          value: '3',
          unit: 'sources',
          desc: 'FDA GRAS · EFSA · JFSA',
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
          'Structural diagram: six data holdings across four layers, one of them integration in progress ' +
          '(dashed mark). Marks count holdings only and do not encode magnitude; all figures appear in the table below.',
        lanes: [
          'Database holdings',
          'Knowledge graph',
          'Statutory catalogues & standards',
          'International regulations',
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
      items: [
        {
          name: 'Sign-in · unified identity entry',
          alt: 'Sign-in interface screenshot',
          desc: 'Identity, organisation and personal settings enter from one place.',
        },
        {
          name: 'Settings · interface & accessibility',
          alt: 'Settings interface screenshot: interface and accessibility options',
          desc: 'Type size, contrast and reading mode are adjustable in one screen.',
        },
        {
          name: 'Settings · theme & display',
          alt: 'Settings interface screenshot: theme and display options',
          desc: 'Theme, type size and contrast are adjusted here; switching applies instantly.',
        },
      ],
    },
    stories: {
      eyebrow: 'Highlights',
      title: 'Explore Core Platform Capabilities',
      items: [
        {
          tag: 'Ingredient Research',
          title: 'Food-Derived Bioactive Peptide Catalogue',
          desc: 'Based on 11,660 DFBP records, systematically organizing peptide sequences and bioactivity to support functional-ingredient screening.',
        },
        {
          tag: 'Compliance Screening',
          title: 'Pairing-Contraindication Compliance Check',
          desc: 'Automated checks against 106 statutory pairing contraindications, combined with allergen annotation and compliance pre-assessment to surface formula risks early.',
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
      form: {
        note:
          'This platform is an auxiliary formula-R&D tool. This form is for research and industry collaboration ' +
          'intake; it is not a channel for medical advice and does not provide diagnosis or treatment services.',
        nameLabel: 'Name',
        namePlaceholder: 'Your name',
        emailLabel: 'Email',
        emailPlaceholder: 'name@example.com',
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
        success: 'We have received your collaboration inquiry and will get back to you shortly.',
        errorRateLimited: 'Submissions are too frequent. Please try again later.',
        errorRateLimitedRetry: 'You may retry in about {{seconds}} seconds.',
        errorDuplicate: 'You have submitted recently. We will process it shortly.',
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
      address: 'Siming District, Xiamen',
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
        'An AI formula R&D platform for food-medicine homology, integrating authoritative data sources such as TCMSP, DFBP and knowledge graphs, with 7 optimization algorithms and 5 synergy mechanisms under a unified scheduler.',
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
