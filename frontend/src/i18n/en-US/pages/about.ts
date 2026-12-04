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
    seo: {
      title: 'Food-Medicine Homology Formula R&D Platform — About | RMFOOD',
      description:
        'RMFOOD is an AI-driven food-medicine homology formula R&D platform for R&D institutions, functional-food companies and research teams. It integrates medicinal herbs, bioactive peptides, knowledge graphs and food-safety standards with multi-objective optimization to turn traditional pairing experience into a computable, verifiable research workflow.',
      keywords:
        'food-medicine homology,formula R&D platform,food-medicine homology formulas,functional foods,formula optimization,multi-objective optimization,TCMSP,bioactive peptides,knowledge graph,compliance documentation,research collaboration,RMFOOD',
    },
  },
}
