/**
 * Quality page copy (en-US) — factory and quality, shown at /quality.
 *
 * The key set must match zh-CN and de-DE exactly (asserted by
 * src/i18n/__tests__/qualityI18nParity.test.ts).
 * Editorial rule: never state that a certification has been obtained. Say only
 * what the legacy site listed and what is required; certificates are provided
 * on request, and the originals prevail.
 */
export default {
  quality: {
    title: 'Factory and Quality',
    eyebrow: 'QUALITY',
    lead: 'Production, quality and release sit on one chain: from incoming raw and auxiliary material checks to finished-goods release, every step has its own control point and document. Certificates are provided on request, per project, and the originals prevail.',
    seoDescription:
      'Factory and quality: status of HACCP, BRCGS Food Safety, FSSC 22000, ISO 22000, ISO 9001, ISO 45001 and GMP, test and release flow. Certificates on request.',
    secStandards: 'Production credentials and standards',
    secStandardsLead:
      'The table lists, one by one, the credential wording that appeared on the legacy website, together with the current version. Where "Renewal required" is marked, the legacy site listed a withdrawn version; the item can be listed publicly only after a new certificate has been issued.',
    colStandard: 'Standard / system',
    colLegacy: 'Wording on the legacy site',
    colCurrent: 'Current version',
    colStatus: 'Status and notes',
    statusRenewal: 'Renewal required',
    statusVerify: 'Verification required',
    statusNotCert: 'Not a certification',
    standardsNote:
      'The legacy website provided no certificate numbers, issuing bodies or validity periods, so this page does not claim that any certification has been obtained. Certificate originals, scope and validity are available on request, per project.',
    noteHaccp:
      'The legacy site gave only a name, without a certificate number or issuing body; HACCP is a system method in itself, and the certificate originals prevail.',
    noteBrcgs: 'The legacy site wrote BRC FOOD; the current standard is BRCGS Food Safety Issue 9.',
    noteFssc: 'The current standard is FSSC 22000 Version 6.',
    noteIso22000:
      'The legacy site listed the 2005 edition; the current version is the 2018 edition, and the earlier edition has been withdrawn.',
    noteIso9001:
      'The legacy site listed the 2008 edition; the current version is the 2015 edition, and the earlier edition has been withdrawn.',
    noteIso45001: 'OHSAS 18001, as listed on the legacy site, has been superseded by ISO 45001:2018.',
    noteGmp:
      'Neither the manufacturing entity nor the certification scope was stated; this must be supplied before the scope can be described.',
    noteHalal: 'HALAL: no issuing body or validity period was given; this must be supplied.',
    noteGme:
      'Membership of GME (Gelatine Manufacturers of Europe) is not a product certification.',
    noteFda:
      'The FDA is a US regulatory authority, and there is no such thing as "FDA certification"; the correct wording is either completed FDA registration or conformity with FDA requirements.',
    secDocs: 'Testing and release documents',
    secDocsLead:
      'The legacy website published no sample documents; all three items below are provided per project. Once a request arrives, we reply with the specific documents and test parameters that can be provided.',
    docCoaTitle: 'COA certificate of analysis',
    docCoaDesc: 'Issued per batch; sent with the shipment or per project.',
    docTdsTitle: 'TDS specification sheet',
    docTdsDesc:
      'Covers physico-chemical parameters and application notes, provided according to the product direction.',
    docThirdPartyTitle: 'Third-party testing',
    docThirdPartyDesc:
      'The testing laboratory and test parameters are agreed per project, and no advance commitment is made.',
    secFacility: 'Inside the factory',
    secFacilityLead:
      'Unretouched photographs taken in the laboratory and the production workshop.',
    photoLab: 'R&D laboratory: extraction and separation benches',
    photoWorkshop: 'Production workshop: equipment set-up and central control operation',
    ctaText:
      'Need certificate originals, test reports or a factory audit arrangement? Write to us with the product direction and target market.',
    ctaLink: 'Request by email',
    contactSoon: 'Contact us',
  },
};
