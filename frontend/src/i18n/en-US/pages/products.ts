/**
 * Products page copy (en-US) — the bioactive peptide product matrix shown at
 * /products and /products/:slug.
 *
 * The key set must match zh-CN and de-DE exactly (asserted by
 * src/i18n/__tests__/productsI18nParity.test.ts).
 * Editorial rule: describe raw materials and processes only. No efficacy
 * claims, no disease claims, no dosage advice, no absolute wording.
 */
export default {
  products: {
    title: 'Bioactive Peptide Product Matrix',
    eyebrow: 'PRODUCTS',
    lead: 'Bioactive peptide directions across four material families: collagen, marine, plant and animal. Each direction lists its raw material source and process; spec sheets (TDS) and test reports are available per project on request.',
    statTotal: 'Product directions',
    statDetail: 'With source or process notes',
    statCategories: 'Material families',
    statNote: 'About the data',
    searchPlaceholder: 'Search product names',
    filterAll: 'All',
    filterCollagen: 'Collagen',
    filterMarine: 'Marine',
    filterPlant: 'Plant',
    filterAnimal: 'Animal',
    countLabel: '{{count}} items',
    empty: 'No matching products',
    emptyHint: 'Try another keyword, or return to all products.',
    clearFilters: 'Clear filters',
    cardPending: 'Data pending',
    cardReady: 'Process notes available',
    cardView: 'View details',
    seoDescription:
      'Bioactive peptide matrix: 24 directions in collagen, marine, plant and animal material families, with source and process notes. Spec sheets (TDS) on request.',
    detailBack: 'Back to the product matrix',
    detailOverview: 'Overview',
    detailSource: 'Raw material source',
    detailProcess: 'Process',
    detailComponents: 'Key components',
    detailApplications: 'Application areas',
    detailDosage: 'Dosage',
    detailMoq: 'Minimum order quantity',
    detailSpecs: 'Specifications',
    detailClaims: 'Claims on the legacy site',
    detailClaimsNote:
      'The text below is reproduced from the legacy site and has not been through compliance review. It is not a basis for external claims.',
    detailGaps: 'Data pending',
    detailGapsNote:
      'The legacy site did not publish these items; they have to be supplied by the business side before they go live.',
    detailLegacyName: 'Name on the legacy site',
    detailNotPublished: 'Not published on the legacy site',
    detailCategory: 'Material family',
    detailType: 'Product',
    ctaTitle: 'Request samples and spec sheets',
    ctaDesc:
      'State the product direction, target application and required quantity, and we will reply with the spec sheets (TDS), test reports and sample arrangements we can provide.',
    ctaEmail: 'Request by email',
    ctaNote: 'This page describes raw materials and processes only. It is not a health or medical efficacy claim.',
    catCollagen: 'Collagen',
    catMarine: 'Marine',
    catPlant: 'Plant',
    catAnimal: 'Animal',
  },
};
