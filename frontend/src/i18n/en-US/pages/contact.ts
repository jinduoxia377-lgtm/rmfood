/**
 * Contact page copy (en-US) — shown at /contact.
 *
 * The key set must match zh-CN and de-DE exactly (asserted by
 * src/i18n/__tests__/contactI18nParity.test.ts).
 * Editorial rule: never state a response time or a reply promise; the full legal
 * name stays out until it is confirmed (the legacy site carried both INC and
 * CO., LTD. variants). The form submits nothing: it only builds a mailto link
 * locally.
 */
export default {
  contact: {
    title: 'Contact Us',
    eyebrow: 'CONTACT',
    lead: 'Raw material selection, sample requests, specification sheets and test reports, factory audit arrangements: write to us directly. Tell us the product direction and the target market, and we can reply in more detail.',
    seoDescription:
      'Contact Rheinmolekül: active peptide samples, TDS specifications, COA test reports, and raw material supply or distribution cooperation. Xiamen Torch Park.',
    infoTitle: 'Contact details',
    emailLabel: 'Email',
    addressLabel: 'Address',
    address: 'Xiamen Torch Hi-tech Innovation Park, Huli District, Xiamen',
    siteLabel: 'Website',
    siteValue: 'www.amogr.com',
    nameLabel: 'Name',
    companyLabel: 'Company / institution',
    emailFieldLabel: 'Email',
    topicLabel: 'Inquiry type',
    topicPlaceholder: 'Please select',
    topicSample: 'Request a sample',
    topicSpec: 'Specification sheet and test reports',
    topicSupply: 'Raw material supply and distribution',
    topicAudit: 'Factory audit and technical exchange',
    qtyLabel: 'Expected quantity',
    qtyPlaceholder: 'For example 25 kg / 1 batch',
    messageLabel: 'Details',
    messagePlaceholder:
      'Product direction, target application, target market, and anything else we should know',
    submit: 'Generate email and open client',
    submitNote:
      'This site does not collect form data: clicking generates the email content locally and opens your email client, so you can review it before sending.',
    requiredHint: 'Fields marked with * are required.',
    scenariosTitle: 'Common inquiries',
    formTitle: 'Write to us',
    scenario1Title: 'Samples and specification sheets',
    scenario1Desc:
      'Tell us the product direction and the quantity needed; we reply with the specification sheets, test reports and sample arrangements available.',
    scenario2Title: 'Factory audit and technical exchange',
    scenario2Desc:
      'For on-site audits, technical liaison or formulation application support, write to us with the proposed dates and the people involved.',
    scenario3Title: 'Supply and distribution',
    scenario3Desc:
      'For long-term supply, regional distribution and private-label cooperation, please state the target market and the annual volume.',
    legalNote:
      'The legal name and registered address are governed by the business licence; the name and address on this page serve contact purposes only, and formal documents follow the licence information we provide.',
  },
};
